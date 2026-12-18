'use client'

// ════════════════════════════════════════════════════════════════════════════
// TutorialHub V3 — „Korvo kursas": 8 data-driven pamokos + graduation kova.
//
//   • PAGRINDAI (L1–L3) — privaloma, atrakinama iš eilės.
//   • EGZAMINAS — tikra kova SAVO starter kalade prieš tikrą kitą starter
//     kaladę (kaip iki šiol; čia jis tapo kurso pabaiga, o ne vienintele kova).
//   • GILESNĖS (L4–L8) — atsirakina baigus pagrindus, žymimos „rekomenduojama".
//
// Pamokos gyvena DB (tutorial_lessons; sėjamos iš admin), jas paleidžia
// TutorialDirector. Jei kaladė dar nepasiimta — rodomas starter pasirinkimas.
// ════════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { playUiClick } from '@/lib/ui-sound'
import { TutorialGame } from '@/components/tutorial/TutorialGame'
import { getStarterDecks, type StarterDeck } from '@/lib/starterDecks'
import { playstyleFor } from '@/components/digital/StarterOnboarding'
import { SmartImg } from '@/components/ui/SmartImg'
import { RavenofBannerButton } from '@/components/digital/ui/RavenofKit'
import { useT, useLocale } from '@/lib/i18n/react'
import { lessonText } from '@/lib/tutorial2/deskText'
import { useDesktopUi } from '@/components/digital/ui/useDesktopUi'
import { loadTutorialState, isLessonUnlocked, type TutorialState } from '@/lib/tutorial2/lessonLoader'
import type { LessonRow } from '@/lib/tutorial2/lessonTypes'
import { CORE_LESSON_KEYS } from '@/data/tutorialLessons/lessonSeeds'
import { V4_FINALE_KEY } from '@/data/tutorialLessons/v4'
import { obGet, obSet, obUid } from '@/lib/digital/obFlags'
import { invalidateNovice } from '@/lib/digital/novice'
import { TutorialDirector } from './TutorialDirector'
import { starterFactionName } from '@/lib/digital/starterMeta'

type Match = { deckId: string; deckName: string; enemyStarterId: string | null; enemyFaction: number | null; enemyName: string }

const isCore = (l: LessonRow) => CORE_LESSON_KEYS.includes(l.seed_key ?? '')

export function TutorialHub() {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const [starters, setStarters] = useState<StarterDeck[] | null>(null)
  const [state, setState] = useState<TutorialState | null>(null)
  const [lesson, setLesson] = useState<LessonRow | null>(null)
  const [match, setMatch] = useState<Match | null>(null)
  const [busy] = useState(false)
  const [msg] = useState('')
  const autoLaunched = useRef(false)
  const chainNext = useRef(false)          // ką tik įveiktas skyrius → iškart kitas (istorija nenutrūksta)
  const [uid, setUid] = useState<string | null>(null)
  const [skipped, setSkipped] = useState(false)
  useEffect(() => { void obUid().then((u) => { setUid(u); setSkipped(obGet(u, 'skipTut')) }) }, [])
  // Desktop: turinys iki 1300 px, du stulpeliai (pagrindai + egzaminas | gilesnės), didesni tekstai/zonos
  const { desktop } = useDesktopUi()

  const load = useCallback(async () => {
    const [s, ts] = await Promise.all([getStarterDecks(), loadTutorialState()])
    setStarters(s); setState(ts)
  }, [])
  useEffect(() => { void load() }, [load])

  const launch = (deckId: string, deckName: string, chosen: StarterDeck) => {
    const pool = (starters ?? []).filter((x) => x.id !== chosen.id)
    const foe = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null
    setMatch({ deckId, deckName, enemyStarterId: foe?.id ?? null, enemyFaction: foe?.factionId ?? null, enemyName: foe ? (starterFactionName(foe.factionId, foe.faction) || foe.name) : t('battle.pve.enemy') })
  }

  const claimedDeck = (starters ?? []).find((d) => d.claimed && d.deckId) ?? null
  const lessons = state?.lessons ?? []
  const progress = state?.progress ?? {}
  const core = lessons.filter(isCore)
  const extra = lessons.filter((l) => !isCore(l))
  const coreDone = core.length > 0 && core.every((l) => progress[l.id]?.completed)
  // Apsauga: jei DB dar neturi V3 pamoku (seed_key ne tut-v3-*), core butu tuscias
  // ir VISOS pamokos liktu uzrakintos (coreDone=false) - net pirmoji. Tada gilesniu
  // sarasas atrakinamas nuosekliai, kaip pagrindai.
  const extraSequential = core.length === 0
  const allDone = lessons.length > 0 && lessons.every((l) => progress[l.id]?.completed)

  // Finalas kovojamas SAVO kalade: jei ji dar nepasirinkta – pirma „atplėšiam skrynią" (kaladės pasirinkimas).
  const openLesson = (l: LessonRow) => {
    if (l.seed_key === V4_FINALE_KEY && !claimedDeck) { router.replace('/digital/onboarding?step=deck'); return }
    setLesson(l)
  }

  // Auto-start atėjus iš onboarding (?auto=1) arba ką tik įveikus skyrių: pirma NEĮVEIKTA pamoka.
  useEffect(() => {
    if (!state || !starters || lesson) return
    const next = core.find((l) => !progress[l.id]?.completed) ?? null
    if (chainNext.current) {
      chainNext.current = false
      invalidateNovice()
      if (next) openLesson(next)
      else router.replace('/digital')       // istorija baigta → žaidimas atrakintas
      return
    }
    if (autoLaunched.current) return
    try {
      if (new URLSearchParams(window.location.search).get('auto') !== '1') return
      if (!next) return
      autoLaunched.current = true
      openLesson(next)
    } catch { /* SSR/urlparse */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, starters])

  // Praleisti visus mokymus: be kaladės – į jos pasirinkimą, su kalade – tiesiog atrakinam žaidimą
  const skipAll = () => {
    playUiClick()
    if (!claimedDeck) { router.replace('/digital/onboarding?step=deck&skip=1'); return }
    if (uid) obSet(uid, 'skipTut')
    setSkipped(true); invalidateNovice()
    router.push('/digital')
  }

  if (lesson) {
    return <TutorialDirector lesson={lesson} starters={starters} onExit={(completed) => { const first = !progress[lesson.id]?.completed; chainNext.current = !!completed && first; setLesson(null); void load() }} />
  }

  if (match) {
    return (
      <TutorialGame
        deckId={match.deckId}
        deckName={match.deckName}
        opponentStarterId={match.enemyStarterId}
        opponentFaction={match.enemyFaction}
        opponentName={match.enemyName}
        onClose={() => { setMatch(null); void load() }}
      />
    )
  }

  const decks = starters ?? []

  const lessonRow = (l: LessonRow, unlocked: boolean) => {
    const done = !!progress[l.id]?.completed
    const lTitle = lessonText(l.title, locale, false)
    const mNum = /^(\d+)\.\s*(.+)$/.exec(lTitle ?? '')
    const num = mNum ? mNum[1] : null
    const titleText = mNum ? mNum[2] : lTitle
    return (
      <button key={l.id} disabled={!unlocked} onClick={() => { if (!unlocked) return; playUiClick(); openLesson(l) }}
        className="ravenof-press text-left flex items-center disabled:opacity-45"
        style={{ gap: desktop ? 18 : 12, padding: desktop ? '18px 20px' : '12px 14px', minHeight: desktop ? 88 : undefined, width: '100%', cursor: unlocked ? 'pointer' : 'default',
          background: 'var(--ravenof-bg-surface)', border: '1px solid ' + (done ? 'var(--ravenof-gold)' : 'var(--ravenof-border-strong)') }}>
        {/* Numerio ženklas vietoj emoji (žaidimo stilius); pavadinime numeris nebekartojamas */}
        <span aria-hidden className="shrink-0 flex items-center justify-center" style={{ width: desktop ? 48 : 32, height: desktop ? 48 : 32, transform: 'rotate(45deg)', border: '1px solid ' + (done ? 'var(--ravenof-gold)' : 'var(--ravenof-border-strong)'), background: 'rgba(0,0,0,0.35)', margin: desktop ? '0 8px' : '0 5px' }}>
          <span style={{ transform: 'rotate(-45deg)', font: `700 ${desktop ? 20 : 14}px var(--ravenof-font-display)`, color: done ? 'var(--ravenof-gold)' : unlocked ? 'var(--ravenof-text-primary)' : 'var(--ravenof-text-secondary)' }}>{num ?? '•'}</span>
        </span>
        <span className="flex-1 min-w-0 flex flex-col" style={{ gap: desktop ? 4 : 2 }}>
          <span style={{ font: `700 ${desktop ? 17 : 13.5}px var(--ravenof-font-display)`, color: 'var(--ravenof-text-primary)', lineHeight: desktop ? 1.25 : undefined }}>{titleText}</span>
          <span style={{ font: `400 ${desktop ? 14.5 : 11}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', lineHeight: 1.35 }}>{lessonText(l.subtitle ?? l.description, locale, false)}</span>
        </span>
        <span className="shrink-0 flex flex-col items-end" style={{ gap: desktop ? 5 : 3 }}>
          <span style={{ font: `400 ${desktop ? 13 : 10}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}>{t('onboarding.tutorial.minutesShort', { n: l.est_minutes ?? 5 })}</span>
          <span style={{ font: `700 ${desktop ? 13.5 : 10.5}px var(--ravenof-font-display)`, letterSpacing: 1, textTransform: 'uppercase', color: done ? 'var(--ravenof-gold)' : unlocked ? 'var(--ravenof-text-primary)' : 'var(--ravenof-text-secondary)' }}>
            {done ? '✓ ' + t('onboarding.tutorial.lessonReplay') : unlocked ? t('onboarding.tutorial.lessonStart') : t('onboarding.tutorial.lessonLocked')}
          </span>
        </span>
      </button>
    )
  }

  return (
    <div className="ravenof-body ravenof-in h-full flex flex-col min-h-0" style={{ padding: desktop ? '12px 0 20px' : '4px 2px 12px' }}>
      {/* Antraštė: atgal + pavadinimas */}
      <div className="flex items-center shrink-0" style={{ gap: desktop ? 14 : 10, paddingBottom: desktop ? 22 : 10 }}>
        {/* Kol istorija nebaigta ir nepraleista, kiti režimai užrakinti – „atgal" nerodom */}
        {(coreDone || skipped) && <button onClick={() => { playUiClick(); router.push('/digital') }} aria-label={t('common.back')} className="ravenof-iconbtn" style={{ fontSize: desktop ? 22 : 16, ...(desktop ? { width: 42, height: 42 } : {}) }}>‹</button>}
        <div className="flex-1 min-w-0">
          <div style={{ font: `700 ${desktop ? 26 : 15}px var(--ravenof-font-display)`, letterSpacing: desktop ? 2 : 1, textTransform: 'uppercase', color: 'var(--ravenof-text-primary)' }}>{t('onboarding.tutorial.title')}</div>
          <div style={{ font: `400 ${desktop ? 15 : 11}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', marginTop: desktop ? 4 : undefined }}>{t('onboarding.tutorial.courseTitle')}</div>
        </div>
        {state && !coreDone && !skipped && (
          <button onClick={skipAll} className="ravenof-press shrink-0" style={{ font: `600 ${desktop ? 13 : 10.5}px var(--ravenof-font-display)`, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--ravenof-text-secondary)', background: 'none', border: '1px solid var(--ravenof-border-strong)', padding: desktop ? '10px 16px' : '7px 11px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
            {t('onboarding.ob.skipTutorial')}
          </button>
        )}
      </div>
      {msg && <p role="alert" className="shrink-0" style={{ font: `500 ${desktop ? 14 : 11.5}px var(--ravenof-font-body)`, color: '#c65563', margin: desktop ? '0 0 12px' : '0 0 8px' }}>{msg}</p>}

      <div className="flex-1 min-h-0 overflow-y-auto ravenof-scroll">
        {(!starters || !state) && <div className="flex items-center justify-center py-12"><span className="ravenof-spinner" style={{ width: 40, height: 40 }} /></div>}

        {state && (
          <div style={desktop ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 32, alignItems: 'start' } : { maxWidth: 720, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
            {lessons.length === 0 && (
              <p className="text-center py-6" style={{ font: `400 ${desktop ? 15 : 12.5}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}>{t('onboarding.tutorial.noLessons')}</p>
            )}

            <div className={desktop ? 'flex flex-col' : 'contents'} style={desktop ? { gap: 24 } : undefined}>
            {/* ── PAGRINDAI ── */}
            {core.length > 0 && (
              <section style={{ display: 'flex', flexDirection: 'column', gap: desktop ? 12 : 8 }}>
                <div>
                  <p style={{ font: `700 ${desktop ? 14 : 11}px var(--ravenof-font-display)`, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--ravenof-gold)', margin: 0 }}>{t('onboarding.tutorial.coreGroup')}</p>
                  <p style={{ font: `400 ${desktop ? 14 : 11}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', margin: '2px 0 0' }}>{t('onboarding.tutorial.coreGroupSub')}</p>
                </div>
                {core.map((l, i) => lessonRow(l, isLessonUnlocked(core, progress, i)))}
              </section>
            )}

            {/* ── EGZAMINAS (graduation) ── */}
            {coreDone && claimedDeck && (
              <section className="flex items-stretch" style={{ background: 'var(--ravenof-bg-surface)', border: '1px solid var(--ravenof-gold)' }}>
                <span className="relative shrink-0 overflow-hidden" style={{ width: desktop ? 190 : 150 }}>
                  {claimedDeck.imageUrl
                    ? <SmartImg src={claimedDeck.imageUrl} width={360} className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: '50% 25%' }} />
                    : <span className="absolute inset-0 flex items-center justify-center text-4xl" style={{ background: 'var(--ravenof-bg-elevated)' }}>🎴</span>}
                  <span aria-hidden className="absolute inset-y-0 right-0" style={{ width: 30, background: 'linear-gradient(90deg, transparent, var(--ravenof-bg-surface))' }} />
                </span>
                <div className="flex-1 min-w-0 flex flex-col" style={{ padding: desktop ? '20px 22px' : '14px 16px' }}>
                  <p style={{ font: `500 ${desktop ? 12 : 9}px var(--ravenof-font-body)`, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--ravenof-gold)', margin: 0 }}>{t('onboarding.tutorial.graduationTitle')}</p>
                  <p style={{ font: `700 ${desktop ? 22 : 17}px var(--ravenof-font-display)`, color: 'var(--ravenof-text-primary)', margin: '3px 0 0' }}>{claimedDeck.faction ?? claimedDeck.name}</p>
                  <p style={{ font: `400 ${desktop ? 15 : 12}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', lineHeight: 1.45, margin: '6px 0 12px' }}>{t('onboarding.tutorial.graduationSub')} {playstyleFor(claimedDeck)}</p>
                  <RavenofBannerButton disabled={busy} onClick={() => { playUiClick(); launch(claimedDeck.deckId!, claimedDeck.name, claimedDeck) }} style={{ width: '100%', marginTop: 'auto', ...(desktop ? { minHeight: 52, fontSize: 16, letterSpacing: 3 } : {}) }}>
                    {t('onboarding.tutorial.startShort')}
                  </RavenofBannerButton>
                </div>
              </section>
            )}
            </div>

            <div className={desktop ? 'flex flex-col' : 'contents'} style={desktop ? { gap: 24 } : undefined}>
            {/* ── GILESNĖS PAMOKOS ── */}
            {extra.length > 0 && (
              <section style={{ display: 'flex', flexDirection: 'column', gap: desktop ? 12 : 8 }}>
                <div>
                  <p style={{ font: `700 ${desktop ? 14 : 11}px var(--ravenof-font-display)`, letterSpacing: 2, textTransform: 'uppercase', color: 'var(--ravenof-gold)', margin: 0 }}>
                    {t('onboarding.tutorial.extraGroup')}
                  </p>
                  <p style={{ font: `400 ${desktop ? 14 : 11}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', margin: '2px 0 0' }}>{t('onboarding.tutorial.extraGroupSub')}</p>
                </div>
                {extra.map((l, i) => lessonRow(l, extraSequential ? isLessonUnlocked(extra, progress, i) : coreDone))}
              </section>
            )}

            {allDone && (
              <p className="text-center" style={{ font: `700 ${desktop ? 15 : 12}px var(--ravenof-font-display)`, color: 'var(--ravenof-gold)', margin: 0 }}>◆ {t('onboarding.tutorial.allLessonsDone')}</p>
            )}

            {/* ── Skrynia: kaladė renkamasi tik įveikus istoriją iki finalo ── */}
            {!claimedDeck && decks.length > 0 && core.length > 0 && core.filter((l) => l.seed_key !== V4_FINALE_KEY).every((l) => progress[l.id]?.completed) && (
              <section className="flex flex-col" style={{ gap: 8, padding: desktop ? '20px 22px' : '14px 16px', background: 'var(--ravenof-bg-surface)', border: '1px solid var(--ravenof-gold)' }}>
                <p style={{ font: `700 ${desktop ? 20 : 15}px var(--ravenof-font-display)`, color: 'var(--ravenof-text-primary)', margin: 0 }}>{t('onboarding.ob.openChest')}</p>
                <p style={{ font: `400 ${desktop ? 15 : 12}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', lineHeight: 1.45, margin: 0 }}>{t('onboarding.ob.openChestSub')}</p>
                <RavenofBannerButton onClick={() => { playUiClick(); router.replace('/digital/onboarding?step=deck') }} style={{ width: '100%', marginTop: 4 }}>{t('onboarding.ob.openChest')}</RavenofBannerButton>
              </section>
            )}
            {starters && decks.length === 0 && (
              <p className="text-center py-4" style={{ font: `400 ${desktop ? 15 : 12.5}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}>{t('onboarding.tutorial.noStarters')}</p>
            )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
