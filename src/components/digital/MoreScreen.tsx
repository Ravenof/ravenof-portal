'use client'

// ── Ravenof Digital — „Daugiau" (936) ─────────────────────────────────────────
// Ne nuorodų sąrašas, o žaidėjo BŪSENOS skydas: kiekviena plytelė iškart parodo, kas joje
// vyksta (kiek užduočių atlikta, ar dovana paruošta, kuris sezono lygis), o atsiimami
// atlygiai šviečia auksu. Ta pati kalba kaip progreso ekranų (progression/screenStyle.ts).
//
// Nustatymai, kalba ir klaidos pranešimas čia NEKARTOJAMI – jie visada yra rėme
// (viršutinė juosta ir šoninis meniu), tiek telefone, tiek kompiuteryje.
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { LogOut, Lock, Power } from 'lucide-react'
import { playUiClick } from '@/lib/ui-sound'
import { createClient } from '@/lib/supabase/client'
import { exitNativeApp } from '@/lib/digital/native'
import { getPlatform } from '@/lib/digital/platform'
import { useAccount } from '@/lib/digital/accountStore'
import { useUnlocks, featureLock, type UnlockFeature } from '@/lib/digital/unlocks'
import { getDailyQuests, getLoginRewards, getSeasonPathV2, isProgressionError } from '@/lib/progression'
import { getAchievements } from '@/lib/profile/client'
import { getNoviceState } from '@/lib/digital/novice'
import { friendsList } from '@/lib/social'
import { getRankGroupForLevel } from '@/lib/gamification/levels'
import { useT } from '@/lib/i18n/react'
import { useScreenUi } from '@/components/digital/ui/useDesktopUi'
import { LevelEmblem } from '@/components/digital/ui/LevelEmblem'
import { DeskDialog } from '@/components/digital/ui/DeskKit'
import { AchievementBadge } from './profile/AchievementBadge'
import { ART, BODY, C, DISPLAY, ProgressBar, useCountdown } from './progression/kit'
import { boxBtn, DIM, goldBtn, NOTE, TILE_LINE } from './progression/screenStyle'

type Live = {
  quests: { done: number; total: number; claim: number; resetAt: string } | null
  gifts: { day: number; length: number; ready: boolean } | null
  season: { level: number; levels: number; claim: number; pct: number } | null
  ach: { done: number; total: number; badge: string } | null
  friends: { online: number; total: number; invites: number; unread: number } | null
  tut: { done: number; total: number } | null
}
const EMPTY: Live = { quests: null, gifts: null, season: null, ach: null, friends: null, tut: null }

type Tile = {
  key: string; href: string; title: string; feature?: UnlockFeature
  /** Didelis skaičius ir jo priedas („2" „/ 3"); null – dar kraunasi. */
  big: string | null; small?: string
  note: string; pct?: number
  /** Auksinis ženklas: yra ką atsiimti / kas laukia. */
  ready?: string | null
  /** Paveikslas per visą plytelę arba daiktas dešinėje. */
  scene?: { src: string; pos: string }
  object?: (h: number) => ReactNode
}

export function MoreScreen() {
  const router = useRouter()
  const t = useT()
  const { desktop: D, z, vh } = useScreenUi()
  const profile = useAccount((s) => s.profile)
  const unlocks = useUnlocks()
  const [live, setLive] = useState<Live>(EMPTY)
  const [confirmExit, setConfirmExit] = useState(false)
  const [exitMsg, setExitMsg] = useState<string | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)
  // Svečias atsijungęs paskyros nebeatgaus – pirmas paspaudimas tik įspėja
  const [isGuest, setIsGuest] = useState(false)
  const [guestOutArm, setGuestOutArm] = useState(false)
  // Naršyklėje ir iPhone programos uždaryti neįmanoma – mygtuko nerodom
  const [canExit, setCanExit] = useState(false)
  const questReset = useCountdown(live.quests?.resetAt)

  useEffect(() => {
    let on = true
    const put = (p: Partial<Live>) => { if (on) setLive((s) => ({ ...s, ...p })) }
    const plat = getPlatform()
    setCanExit(plat === 'android' || plat === 'steam')
    createClient().auth.getUser().then(({ data }) => { if (on) setIsGuest(!!data.user?.is_anonymous) }).catch(() => {})
    // Kiekviena plytelė užsipildo atskirai: viena nepavykusi užklausa kitų nestabdo.
    void getDailyQuests().then((r) => {
      if (!r || isProgressionError(r)) return
      put({ quests: { done: r.quests.filter((q) => q.completed).length, total: r.quests.length || 3, claim: r.quests.filter((q) => q.completed && !q.claimed).length + (r.chest?.claimable ? 1 : 0), resetAt: r.resetAt } })
    }).catch(() => {})
    void getLoginRewards().then((r) => {
      if (!r || isProgressionError(r)) return
      put({ gifts: { day: r.claimableDay ?? r.claimedDays.length, length: r.cycleLength, ready: r.claimableDay != null } })
    }).catch(() => {})
    void getSeasonPathV2().then((r) => {
      if (!r || isProgressionError(r)) return
      put({ season: { level: r.level, levels: r.levels, claim: r.rows.filter((x) => x.reached && (x.free.claimable || (r.hasPass && x.pass.claimable))).length, pct: r.level >= r.levels ? 100 : (r.xpIntoLevel / Math.max(1, r.xpForNextLevel)) * 100 } })
    }).catch(() => {})
    void getAchievements().then((r) => {
      if (!r) return
      const got = r.achievements.filter((a) => a.completedAt).sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)))
      put({ ach: { done: got.length, total: r.total, badge: r.featured?.[0] ?? got[0]?.code ?? 'ach_12' } })
    }).catch(() => {})
    void friendsList().then((r) => put({ friends: { online: r.friends.filter((f) => f.presence ? f.presence !== 'offline' : !!f.online).length, total: r.friends.length, invites: r.pending.length, unread: r.friends.reduce((n, f) => n + (f.unread ?? 0), 0) } })).catch(() => {})
    void getNoviceState().then((n) => { if (n) put({ tut: { done: n.coreCompleted, total: n.coreTotal } }) }).catch(() => {})
    return () => { on = false }
  }, [])

  const doLogout = async () => {
    if (loggingOut) return
    if (isGuest && !guestOutArm) { playUiClick(); setGuestOutArm(true); return }
    setLoggingOut(true); playUiClick()
    try { await createClient().auth.signOut() } catch { /* ignore */ }
    router.push('/digital/login')
  }
  const doExit = async () => {
    playUiClick()
    const ok = await exitNativeApp()
    if (!ok) { setConfirmExit(false); setExitMsg(t('more.exitFailed')) }
  }

  const img = (src: string) => (h: number) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" draggable={false} style={{ height: h, width: h, objectFit: 'contain', display: 'block' }} />
  )
  const { quests, gifts, season, ach, friends, tut } = live
  const level = profile?.level ?? null

  const today: Tile[] = [
    { key: 'quests', href: '/digital/quests', feature: 'daily', title: t('more.quests'), big: quests ? String(quests.done) : null, small: quests ? `/ ${quests.total}` : '',
      note: quests && quests.done >= quests.total && !quests.claim ? t('more.live.questsDone') : questReset ? t('more.live.resetsIn', { time: questReset }) : '', pct: quests ? (quests.done / quests.total) * 100 : 0,
      ready: quests?.claim ? t('more.live.claimN', { n: quests.claim }) : null, object: img(ART.questToken) },
    { key: 'login', href: '/digital/rewards', feature: 'daily', title: t('more.loginRewards'), big: gifts ? String(gifts.day) : null, small: gifts ? t('more.live.dayOf', { n: gifts.length }) : '',
      note: gifts ? (gifts.ready ? t('more.live.giftReady') : t('more.live.giftTomorrow')) : '', pct: gifts ? (gifts.day / gifts.length) * 100 : 0,
      ready: gifts?.ready ? t('more.live.claim') : null, object: img(ART.chest) },
    { key: 'season', href: '/digital/season', feature: 'season', title: t('more.season'), big: season ? String(season.level) : null, small: season ? t('more.live.levelOf', { n: season.levels }) : '',
      note: t('more.live.seasonNote'), pct: season?.pct ?? 0,
      ready: season?.claim ? t('more.live.claimN', { n: season.claim }) : null, scene: { src: '/tutorial/v4/c1-a.webp?v=2', pos: '62% 50%' } },
  ]
  const mine: Tile[] = [
    { key: 'level', href: '/digital/profile/levels', title: t('more.level'), big: level != null ? String(level) : null, small: t('more.live.ofMax', { n: 50 }),
      note: level != null ? t(getRankGroupForLevel(level).name) : '', pct: profile?.pct ?? 0, object: (h) => <LevelEmblem level={level ?? 1} size={Math.round(h / 1.107)} showLevel={level != null} /> },
    { key: 'achievements', href: '/digital/profile/achievements', title: t('more.achievements'), big: ach ? String(ach.done) : null, small: ach ? `/ ${ach.total}` : '',
      note: t('more.live.achNote'), pct: ach ? (ach.done / Math.max(1, ach.total)) * 100 : 0, object: (h) => <AchievementBadge code={ach?.badge ?? 'ach_12'} size={Math.round(h / 1.08)} /> },
  ]
  const others: Tile[] = [
    { key: 'friends', href: '/digital/friends', feature: 'friends', title: t('more.friends'), big: friends ? String(friends.online) : null, small: friends ? t('more.live.online') : '',
      note: friends ? (friends.unread ? t('more.live.unread', { n: friends.unread }) : t('more.live.friendsTotal', { n: friends.total })) : '',
      ready: friends?.invites ? t('more.live.invites', { n: friends.invites }) : null, scene: { src: '/ravenof-ui/modes/mode-friendly-pvp.webp', pos: '50% 26%' } },
    { key: 'tutorial', href: '/digital/tutorial', title: t('more.tutorial'), big: tut ? String(tut.done) : null, small: tut ? `/ ${tut.total}` : '',
      note: t('more.live.tutorialNote'), scene: { src: '/tutorial/v4/c0-b.webp?v=2', pos: '26% 30%' } },
  ]

  const tile = (x: Tile, tall: boolean) => {
    const lock = x.feature ? featureLock(unlocks, x.feature) : null
    const locked = !!lock?.locked
    const ready = !locked && x.ready
    const objH = D ? (tall ? Math.min(230, Math.round(vh * 0.25)) : Math.min(150, Math.round(vh * 0.165))) : tall ? 76 : 62
    return (
      <button key={x.key} type="button" data-more={x.key} data-ready={ready ? '1' : undefined} onClick={() => { playUiClick(); router.push(x.href) }} className="ravenof-press rvn-more-tile"
        style={{ position: 'relative', minWidth: 0, minHeight: 0, overflow: 'hidden', textAlign: 'left', cursor: 'pointer', color: C.bone, padding: 0,
          background: ready ? 'radial-gradient(90% 120% at 82% 55%, rgba(229,184,90,.20), rgba(229,184,90,0) 62%), rgba(14,14,22,.96)' : 'radial-gradient(80% 110% at 82% 55%, rgba(120,132,176,.13), rgba(120,132,176,0) 62%), rgba(12,13,22,.94)', border: ready ? `2px solid ${C.goldHi}` : `1px solid ${TILE_LINE}` }}>
        {/* Paveikslas dešinėje, tekstas kairėje – perėjimas be krašto */}
        {x.scene && <span aria-hidden style={{ position: 'absolute', inset: 0, backgroundImage: `url('${x.scene.src}')`, backgroundSize: 'cover', backgroundPosition: x.scene.pos, opacity: locked ? 0.35 : 0.9, filter: locked ? 'grayscale(1)' : undefined,
          WebkitMaskImage: 'linear-gradient(90deg, transparent 18%, #000 78%)', maskImage: 'linear-gradient(90deg, transparent 18%, #000 78%)' }} />}
        {x.object && <span aria-hidden style={{ position: 'absolute', right: D ? 18 : 6, top: '50%', transform: `translateY(${ready ? '-38%' : '-50%'})`, opacity: locked ? 0.4 : 1, filter: locked ? 'grayscale(1)' : 'drop-shadow(0 10px 18px rgba(0,0,0,.65))' }}>{x.object(objH)}</span>}
        {x.scene && <span style={{ position: 'absolute', inset: 0, background: 'linear-gradient(90deg, rgba(9,9,16,.82) 30%, rgba(9,9,16,0) 80%)' }} aria-hidden />}
        <span style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: D ? 8 : 2, padding: D ? '18px 20px' : '8px 10px' }}>
          <span style={{ display: 'block', maxWidth: D ? '68%' : '76%', font: `700 ${D ? (tall ? 24 : 21) : 13.5}px/1.15 ${DISPLAY}`, textShadow: '0 2px 8px rgba(0,0,0,.9)' }}>{x.title}</span>
          <span style={{ display: 'block' }}>
            {locked ? (
              <span style={{ display: 'flex', alignItems: 'center', gap: D ? 8 : 5, font: `700 ${D ? 17 : 12}px/1.2 ${BODY}`, color: NOTE }}><Lock size={D ? 18 : 13} aria-hidden />{t('more.live.fromLevel', { n: lock!.required })}</span>
            ) : (<>
              <span style={{ display: 'flex', alignItems: 'baseline', gap: D ? 7 : 4, textShadow: '0 2px 8px rgba(0,0,0,.9)' }}>
                <span style={{ font: `800 ${D ? (tall ? 46 : 38) : 22}px/1 ${DISPLAY}`, color: C.goldHi }}>{x.big ?? '–'}</span>
                <span style={{ font: `600 ${D ? 17 : 12}px/1.1 ${DISPLAY}`, color: NOTE }}>{x.small}</span>
              </span>
              <span style={{ display: 'block', maxWidth: '72%', minHeight: '1.25em', marginTop: D ? 5 : 1, font: `500 ${D ? 16 : 12}px/1.25 ${BODY}`, color: NOTE, textShadow: '0 1px 6px #000' }}>{x.note}</span>
              {x.pct != null && <span style={{ display: 'block', maxWidth: D ? '58%' : '62%', marginTop: D ? 10 : 4 }}><ProgressBar pct={x.pct} height={D ? 8 : 5} /></span>}
            </>)}
          </span>
        </span>
        {ready && <span style={{ ...goldBtn, position: 'absolute', top: D ? 14 : 6, right: D ? 14 : 6, padding: D ? '7px 14px' : '3px 8px', font: `800 ${D ? 15 : 11.5}px/1.2 ${DISPLAY}` }}>{x.ready}</span>}
      </button>
    )
  }
  const group = (title: string, tiles: Tile[], tall: boolean) => (
    <section style={{ minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: D ? 10 : 4 }}>
      <h2 style={{ margin: 0, flex: 'none', font: `700 ${D ? 17 : 12}px/1.2 ${DISPLAY}`, color: DIM }}>{title}</h2>
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: `repeat(${tiles.length}, minmax(0,1fr))`, gap: D ? 14 : 7 }}>{tiles.map((x) => tile(x, tall))}</div>
    </section>
  )
  const accBtn = (label: string, icon: ReactNode, onClick: () => void, danger = false) => (
    <button type="button" onClick={onClick} className="ravenof-press"
      style={{ ...boxBtn, display: 'inline-flex', alignItems: 'center', gap: D ? 9 : 6, minHeight: D ? 44 : 36, padding: D ? '0 18px' : '0 11px', font: `700 ${D ? 15 : 12}px/1.15 ${DISPLAY}`, color: danger ? '#e07a86' : C.bone, borderColor: danger ? 'rgba(198,85,99,.55)' : '#40465e' }}>
      {icon}{label}
    </button>
  )

  return (
    <div className="ravenof-body ravenof-in" data-testid="more-screen" style={{ zoom: z, height: '100%', minHeight: 0, maxHeight: D ? 860 : undefined, display: 'flex', flexDirection: 'column', gap: D ? 18 : 6, color: C.bone }}>
      <style>{`.rvn-more-tile{transition:border-color .16s,filter .16s}@media(hover:hover){.rvn-more-tile:hover{border-color:var(--rvn-gold-hi)!important;filter:brightness(1.12)}}.rvn-more-tile:focus-visible{outline:2px solid var(--rvn-gold-hi);outline-offset:2px}`}</style>
      <header style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: D ? 12 : 7 }}>
        <h1 style={{ margin: 0, flex: 1, minWidth: 0, font: `700 ${D ? 28 : 16}px/1.15 ${DISPLAY}` }}>{t('more.title')}</h1>
        {isGuest && guestOutArm && <span role="alert" style={{ maxWidth: D ? 420 : 260, textAlign: 'right', font: `500 ${D ? 15 : 12}px/1.25 ${BODY}`, color: '#f0b7a0' }}>{t('auth.guest.logoutWarn')}</span>}
        {accBtn(guestOutArm ? t('auth.guest.logoutConfirm') : t('more.logout'), <LogOut size={D ? 18 : 14} aria-hidden />, doLogout, guestOutArm)}
        {canExit && accBtn(t('more.exit'), <Power size={D ? 18 : 14} aria-hidden />, () => { playUiClick(); setConfirmExit(true) }, true)}
      </header>
      <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateRows: 'minmax(0,1.18fr) minmax(0,1fr)', gap: D ? 20 : 7 }}>
        {group(t('more.groups.today'), today, true)}
        <div style={{ minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: D ? 28 : 12 }}>
          {group(t('more.groups.progress'), mine, false)}
          {group(t('more.groups.people'), others, false)}
        </div>
      </div>

      {confirmExit && (
        <DeskDialog width={460} onClose={() => setConfirmExit(false)} title={t('more.confirmExitTitle')} closeLabel={t('common.close')}
          footer={<>
            <button onClick={() => { playUiClick(); setConfirmExit(false) }} className={D ? 'rvn-d-btn rvn-d-btn-ghost' : 'ravenof-btn ravenof-btn-secondary'}>{t('common.cancel')}</button>
            <button onClick={doExit} className={D ? 'rvn-d-btn rvn-d-btn-danger' : 'ravenof-btn ravenof-btn-destructive'}>{t('more.exit')}</button>
          </>}>
          <p style={{ margin: 0, font: `400 ${D ? 16 : 13}px/1.4 ${BODY}`, color: NOTE }}>{t('more.confirmExitBody')}</p>
        </DeskDialog>
      )}
      {exitMsg && (
        <DeskDialog width={460} onClose={() => setExitMsg(null)} closeLabel={t('common.close')}
          footer={<button onClick={() => { playUiClick(); setExitMsg(null) }} className={D ? 'rvn-d-btn rvn-d-btn-ghost' : 'ravenof-btn ravenof-btn-secondary'}>{t('more.gotIt')}</button>}>
          <p style={{ margin: 0, font: `400 ${D ? 16 : 13}px/1.4 ${BODY}` }}>{exitMsg}</p>
        </DeskDialog>
      )}
    </div>
  )
}
