'use client'
// ── Pasiekimai (920) ────────────────────────────────────────────────────────
//  Ta pati kalba kaip sezono paso ir lygių ekranuose: viršuje progresas, paieška ir
//  filtras, centre kortelės, apačioje kategorijos kaip puslapiai. Prisegti ženklai –
//  šone (platus ekranas) arba juostele virš kortelių.
//
//  SVARBU: progresas ir prisegti ženklai ateina iš rvn_sync_achievements(); prisegimas
//  rašomas per rvn_set_featured_achievements() (serveris tikrina „tik užbaigti" ir 3 limitą).
//  Atlygiai skiriami automatiškai – „Atsiimti" mygtuko čia NĖRA.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Check } from 'lucide-react'
import { useContent, useT } from '@/lib/i18n/react'
import { playUiClick } from '@/lib/ui-sound'
import type { RewardDefinition } from '@/lib/progression'
import { getAchievements, setFeaturedAchievements, type AchievementRow } from '@/lib/profile/client'
import { ACHIEVEMENT_CATEGORIES, type AchievementCategory } from '@/lib/profile/achievements'
import { AchievementBadge } from './AchievementBadge'
import { BODY, C, DISPLAY, ErrorState, isMissingRpc, LoadingState, ProgressBar, RewardIcon, rewardLabel, useToast } from '../progression/kit'
import { barStyle, boxBtn, DIM, DONE, goldBtn, ICE_LINE, NOTE, screenBg, TILE_BG, TILE_LINE } from '../progression/screenStyle'
import { Chevron } from '../progression/RewardArt'
import { useScreenUi } from '../ui/useDesktopUi'

const MAX_FEATURED = 3
const CAT_KEYS = ACHIEVEMENT_CATEGORIES.map((c) => c.key)
type CatFilter = 'all' | AchievementCategory
type StateFilter = 'all' | 'completed' | 'locked'

/** Paieška be diakritikų ir registro („zingsnis" randa „žingsnis"). */
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Serverio RewardSpec (kind) → UI RewardDefinition (type). Nežinomi – praleidžiami. */
function normalizeRewards(raw: Record<string, unknown>[] | null | undefined): RewardDefinition[] {
  const out: RewardDefinition[] = []
  for (const r of raw ?? []) {
    if (!r || typeof r !== 'object') continue
    if (typeof (r as { type?: unknown }).type === 'string') { out.push(r as unknown as RewardDefinition); continue }
    const kind = String((r as { kind?: unknown }).kind ?? '')
    const amount = Number((r as { amount?: unknown }).amount ?? 0)
    if (kind === 'coins') out.push({ type: 'silver', amount })
    else if (kind === 'gems') out.push({ type: 'rubies', amount })
    else if (kind === 'xp') out.push({ type: 'season_xp', amount })
    else if (kind === 'booster') out.push({ type: 'faction_booster_choice', quantity: Number((r as { count?: unknown }).count ?? 1) })
    else if (kind === 'card_choice') out.push({ type: 'card_choice', rarity: (r as { rarity?: 'rare' | 'epic' | 'legendary' }).rarity ?? 'rare' })
    else if (kind === 'card_back') out.push({ type: 'card_back', cosmeticId: String((r as { back_id?: unknown }).back_id ?? '') })
  }
  return out
}

/** Prisegimo mygtuko rombas (Ravenof ženklas, ne pin ikona). */
function PinDiamond({ active }: { active: boolean }) {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden>
      <path d="M8 1 15 8 8 15 1 8z" fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  )
}

export function AchievementsScreen() {
  const t = useT()
  const tc = useContent()
  const router = useRouter()
  const { desktop: D, vw, vh, z } = useScreenUi()
  const side = D && vw >= 1280
  const toast = useToast()

  const [rows, setRows] = useState<AchievementRow[] | null>(null)
  const [summary, setSummary] = useState<{ completed: number; total: number; categories: Record<string, { total: number; done: number }> }>({ completed: 0, total: 0, categories: {} })
  const [featured, setFeatured] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState<string | null | false>(false)
  const [pinBusy, setPinBusy] = useState(false)

  const [query, setQuery] = useState('')
  const [stateFilter, setStateFilter] = useState<StateFilter>('all')
  const [cat, setCat] = useState<CatFilter>('all')

  const load = useCallback(async () => {
    setLoading(true)
    const snap = await getAchievements()
    setLoading(false)
    if (!snap) { setFailed('rvn_get_achievements'); return }
    setFailed(false)
    // PRODUKCIJOJE nerodome dar nesekamų (target=0) pasiekimų — žaidėjas neturi
    // matyti „Ši sąlyga dar nesekama" kaip įprasto siektino pasiekimo. Dev/preview
    // aplinkoje jie matomi (pažymėti), kad būtų galima tikrinti turinį.
    const hideUntracked = process.env.NODE_ENV === 'production'
    const all = snap.achievements ?? []
    const shown = hideUntracked ? all.filter((a) => a.target > 0 || !!a.completedAt) : all
    setRows(shown)
    // Suvestinė perskaičiuojama pagal MATOMUS pasiekimus, kad „X / Y" neklaidintų
    const cats: Record<string, { total: number; done: number }> = {}
    let done = 0
    for (const a of shown) {
      const c = (cats[a.category] ??= { total: 0, done: 0 })
      c.total += 1
      if (a.completedAt) { c.done += 1; done += 1 }
    }
    setSummary({ completed: done, total: shown.length, categories: cats })
    setFeatured(snap.featured ?? [])
  }, [])
  useEffect(() => { void load() }, [load])

  // ── Gilioji nuoroda iš pranešimo: ?achievementId=<stabilus code> ────────────
  // Pervadinti pasiekimai atsprendžiami pagal code (ne pavadinimą). Jei
  // pasiekimo nebėra — puslapis atsidaro su nedidele neblokuojančia žinute.
  const [highlightCode, setHighlightCode] = useState<string | null>(null)
  useEffect(() => {
    if (!rows) return
    let target: string | null = null
    try { target = new URLSearchParams(window.location.search).get('achievementId') } catch { /* SSR */ }
    if (!target) return
    const row = rows.find((x) => x.code === target)
    if (!row) { toast.show(t('profile.ach.linkMissing'), 'err'); return }
    if (cat !== 'all' && row.category !== cat) setCat('all')
    if (stateFilter !== 'all') setStateFilter('all')
    setHighlightCode(target)
    // scroll į kortelę kai ji jau DOM'e
    const id = target
    const timer = setTimeout(() => {
      document.querySelector(`[data-ach="${id}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    }, 120)
    const off = setTimeout(() => setHighlightCode(null), 3200)
    return () => { clearTimeout(timer); clearTimeout(off) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows === null])

  const label = useCallback((a: AchievementRow) => ({
    name: a.isSecret && !a.completedAt ? t('profile.ach.secret') : tc('achievement', a.code, 'name', a.nameLt),
    req: a.isSecret && !a.completedAt ? t('profile.ach.secretHint') : tc('achievement', a.code, 'requirement', a.requirementLt),
  }), [t, tc])

  const visible = useMemo(() => {
    const q = fold(query.trim())
    const list = (rows ?? []).filter((a) => {
      if (cat !== 'all' && a.category !== cat) return false
      const done = !!a.completedAt
      if (stateFilter === 'completed' && !done) return false
      if (stateFilter === 'locked' && done) return false
      if (!q) return true
      const l = label(a)
      return fold(l.name).includes(q) || fold(l.req).includes(q)
    })
    // Arčiausiai pabaigos – viršuje, užbaigti – gale (sort stabilus, tad likusių tvarka nesikeičia)
    const rank = (a: AchievementRow) => (a.completedAt ? 2 : a.target > 0 ? -a.progress / a.target : 0)
    return [...list].sort((x, y) => rank(x) - rank(y))
  }, [rows, cat, stateFilter, query, label])

  // ── Prisegimas (serveris = tiesos šaltinis; UI tik optimistiškai atvaizduoja) ─
  const togglePin = async (a: AchievementRow) => {
    if (pinBusy) return
    const done = !!a.completedAt
    if (!done) return
    const pinned = featured.includes(a.code)
    if (!pinned && featured.length >= MAX_FEATURED) { toast.show(t('profile.ach.pinFull'), 'err'); return }
    const next = pinned ? featured.filter((c) => c !== a.code) : [...featured, a.code]
    const prev = featured
    setFeatured(next); setPinBusy(true); playUiClick()
    const r = await setFeaturedAchievements(next)
    setPinBusy(false)
    if (!r || 'error' in r) { setFeatured(prev); toast.show(t('profile.ach.pinFailed'), 'err'); return }
    setFeatured(r.featured)
    toast.show(pinned ? t('profile.ach.unpinOk') : t('profile.ach.pinOk'))
  }

  if (loading && !rows) return <LoadingState label={t('profile.ach.loading')} />
  if (failed) return (
    <ErrorState title={t('progression.common.errorTitle')} body={t('progression.common.errorBody')}
      retryLabel={t('progression.common.retry')} onRetry={() => void load()}
      hint={isMissingRpc(failed || '') ? t('progression.common.migrationsMissing') : null}
      detail={typeof failed === 'string' ? failed : null} />
  )
  if (!rows) return null

  const pct = summary.total > 0 ? (summary.completed / summary.total) * 100 : 0

  const catOf = (k: CatFilter) => (k === 'all' ? { done: summary.completed, total: summary.total } : summary.categories[k] ?? { done: 0, total: 0 })

  // ── Kortelė ───────────────────────────────────────────────────────────────
  const card = (a: AchievementRow) => {
    const done = !!a.completedAt
    const l = label(a)
    // target = 0 → serveris dar neturi telemetrijos šiai sąlygai (žr. 20260855)
    const untracked = !done && a.target === 0
    const target = Math.max(1, a.target)
    const cur = Math.min(target, done ? target : a.progress)
    const started = !done && cur > 0
    const pinned = featured.includes(a.code)
    const rewards = normalizeRewards(a.rewards)
    const hot = highlightCode === a.code
    return (
      <article key={a.code} data-ach={a.code} data-state={done ? 'done' : started ? 'progress' : 'locked'} style={{
        position: 'relative', minWidth: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: D ? 10 : 5, padding: D ? '14px 14px 16px' : '7px 8px 9px',
        background: done ? 'rgba(20,34,32,.9)' : TILE_BG,
        border: `${hot ? 2 : 1}px solid ${hot || pinned ? C.goldHi : done ? 'rgba(143,207,179,.4)' : TILE_LINE}`,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: D ? 14 : 8 }}>
          <AchievementBadge code={a.code} completed={done || started} size={D ? 78 : 46} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 className={D && !side ? 'rvn-clamp3' : 'rvn-clamp2'} style={{ margin: 0, font: `700 ${D ? 18 : 13}px/1.2 ${DISPLAY}`, color: C.bone }}>{l.name}</h3>
            <p className={D ? 'rvn-clamp3' : 'rvn-clamp2'} style={{ margin: D ? '4px 0 0' : '1px 0 0', font: `400 ${D ? 15 : 12}px/1.25 ${BODY}`, color: NOTE }}>{l.req}</p>
          </div>
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: D ? 34 : 24 }}>
          <span style={{ minWidth: 0, display: 'flex', flexWrap: 'wrap', gap: D ? 10 : 6 }}>
            {rewards.map((r, i) => (
              <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: D ? 6 : 3, font: `700 ${D ? 15 : 12}px/1.15 ${BODY}`, color: done ? DIM : C.bone }}>
                <RewardIcon reward={r} size={D ? 26 : 17} />{rewardLabel(r)}
              </span>
            ))}
          </span>
          {done
            ? <button type="button" onClick={() => void togglePin(a)} disabled={pinBusy} aria-pressed={pinned} aria-label={pinned ? t('profile.ach.unpin') : t('profile.ach.pin')}
                style={{ ...boxBtn, flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, height: D ? 36 : 30, padding: D ? '0 12px' : '0 7px', color: pinned ? C.goldHi : DONE, borderColor: pinned ? C.goldHi : 'rgba(143,207,179,.4)', font: `700 ${D ? 14 : 12}px ${BODY}` }}>
                {pinned ? <PinDiamond active /> : <Check size={D ? 16 : 13} aria-hidden />}{pinned ? t('profile.ach.unpinShort') : t('profile.ach.pinShort')}
              </button>
            : <span style={{ flex: 'none', font: `700 ${D ? 16 : 12}px ${DISPLAY}`, color: started ? C.goldHi : DIM }}>{untracked ? t('profile.ach.notTracked') : `${cur} / ${target}`}</span>}
        </div>
        {!done && !untracked && <span aria-hidden style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: D ? 5 : 3, background: '#1c2030' }}><span style={{ display: 'block', height: '100%', width: `${(cur / target) * 100}%`, background: C.goldHi }} /></span>}
      </article>
    )
  }

  // ── Prisegti ženklai ──────────────────────────────────────────────────────
  const slots = Array.from({ length: MAX_FEATURED }, (_, i) => rows.find((x) => x.code === featured[i]) ?? null)
  const slot = (row: AchievementRow | null, i: number) => (row
    ? <button key={row.code} type="button" onClick={() => void togglePin(row)} disabled={pinBusy} aria-label={`${t('profile.ach.unpin')}: ${label(row).name}`}
        style={{ ...boxBtn, flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: side ? 12 : 6, padding: side ? 10 : D ? '6px 12px' : '3px 8px', textAlign: 'left', borderColor: 'rgba(226,185,88,.55)' }}>
        <AchievementBadge code={row.code} size={side ? 62 : D ? 44 : 30} />
        <span className="rvn-clamp2" style={{ minWidth: 0, font: `700 ${side ? 16 : D ? 15 : 12}px/1.2 ${side ? DISPLAY : BODY}` }}>{label(row).name}</span>
      </button>
    : <div key={`slot${i}`} style={{ flex: 1, minWidth: 0, minHeight: side ? 88 : D ? 58 : 38, display: 'grid', placeItems: 'center', border: `1px dashed ${ICE_LINE}`, background: 'rgba(11,17,32,.6)', color: DIM, font: `400 ${D ? 15 : 12}px ${BODY}` }}>{t('profile.ach.featuredEmpty')}</div>)

  const cats: CatFilter[] = ['all', ...CAT_KEYS]
  const field = (
    <div style={{ position: 'relative', flex: side ? 'none' : '1 1 90px', minWidth: 0 }}>
      <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('profile.ach.search')} aria-label={t('profile.ach.search')} type="text" inputMode="search"
        style={{ ...boxBtn, display: 'block', cursor: 'text', height: D ? 46 : 40, width: side ? 250 : '100%', padding: D ? '0 40px 0 14px' : '0 28px 0 9px', font: `400 ${D ? 16 : 13}px ${BODY}`, outlineOffset: 2 }} />
      {query && <button type="button" onClick={() => { playUiClick(); setQuery('') }} aria-label={t('profile.ach.searchClear')}
        style={{ position: 'absolute', right: 0, top: 0, width: D ? 40 : 28, height: '100%', border: 0, background: 'transparent', color: NOTE, cursor: 'pointer', font: `400 15px ${BODY}` }}>✕</button>}
    </div>
  )

  return (
    <div className="rvn-prog-in" data-testid="achievements-screen" style={{ zoom: z, height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: screenBg, color: C.bone }}>
      <div style={barStyle(D)}>
        <button type="button" onClick={() => { playUiClick(); router.push('/digital/profile') }} aria-label={t('profile.nav.back')} style={{ ...boxBtn, flex: 'none', width: D ? 46 : 40, height: D ? 46 : 40 }}><Chevron dir="l" /></button>
        <div style={{ flex: 'none' }}>
          <h1 style={{ margin: 0, font: `700 ${D ? 22 : 14}px/1.2 ${DISPLAY}`, whiteSpace: 'nowrap' }}>{t('profile.ach.screenTitle')}</h1>
          {!side && <div style={{ marginTop: 4 }}><ProgressBar pct={pct} height={5} /></div>}
          {side && <div style={{ font: `400 14px ${BODY}`, color: DIM }}>{t('profile.ach.completedLabel')}</div>}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, flex: 'none' }}>
          <span data-testid="ach-done" style={{ font: `800 ${D ? 32 : 22}px/1 ${DISPLAY}`, color: C.goldHi }}>{summary.completed}</span>
          <span style={{ font: `600 ${D ? 16 : 12}px ${DISPLAY}`, color: DIM }}>/ {summary.total}</span>
        </div>
        {side && <div style={{ flex: 1, minWidth: 40 }}><ProgressBar pct={pct} height={10} /></div>}
        {field}
        <div role="group" style={{ display: 'flex', flex: 'none' }}>
          {(['all', 'completed', 'locked'] as const).map((f) => {
            const on = stateFilter === f
            return <button key={f} type="button" onClick={() => { playUiClick(); setStateFilter(f) }} aria-pressed={on}
              style={{ ...boxBtn, height: D ? 46 : 40, marginLeft: -1, padding: D ? '0 16px' : '0 8px', background: on ? '#2b3042' : '#10131f', borderColor: on ? '#cfeaff' : '#40465e', position: 'relative', zIndex: on ? 1 : 0, font: `700 ${D ? 15 : 12}px ${BODY}`, whiteSpace: 'nowrap' }}>{t(`profile.ach.filter.${f}`)}</button>
          })}
        </div>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 20, padding: D ? '14px 20px 12px' : '7px 12px 6px' }}>
        {side && (
          <aside style={{ flex: 'none', width: 300, border: `1px solid ${ICE_LINE}`, background: 'rgba(11,17,32,.94)', padding: 18, display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflow: 'hidden' }}>
            <h2 style={{ margin: 0, font: `700 21px/1.2 ${DISPLAY}` }}>{t('profile.ach.featuredTitle')}</h2>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>{slots.map(slot)}</div>
            <p style={{ margin: 0, font: `400 15px/1.35 ${BODY}`, color: NOTE }}>{t('profile.ach.featuredHint')}</p>
            {vh >= 800 && <p style={{ margin: 0, borderTop: `1px solid ${TILE_LINE}`, paddingTop: 12, font: `400 14px/1.35 ${BODY}`, color: DIM }}>{t('profile.ach.autoNote')}</p>}
          </aside>
        )}
        <div className="rvn-prog-scroll" style={{ flex: 1, minWidth: 0, overflowY: 'auto', paddingRight: D ? 6 : 2 }}>
          {!side && !query && <div aria-label={t('profile.ach.featuredTitle')} style={{ display: 'flex', gap: D ? 10 : 6, marginBottom: D ? 12 : 6 }}>{slots.map(slot)}</div>}
          {visible.length === 0 ? (
            <div style={{ height: side ? '100%' : undefined, padding: 24, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, textAlign: 'center' }}>
              <div style={{ font: `700 ${D ? 22 : 15}px ${DISPLAY}` }}>{t('profile.ach.emptyTitle')}</div>
              <div style={{ font: `400 ${D ? 16 : 13}px ${BODY}`, color: NOTE }}>{t('profile.ach.emptyBody')}</div>
              <button type="button" onClick={() => { playUiClick(); setQuery(''); setCat('all'); setStateFilter('all') }} style={{ ...goldBtn, marginTop: 6, height: D ? 46 : 40, padding: '0 20px', fontSize: D ? 14 : 12 }}>{t('profile.ach.showAll')}</button>
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gridAutoRows: D ? 'minmax(168px, auto)' : 'minmax(96px, auto)', gap: D ? 12 : 6 }}>{visible.map(card)}</div>
          )}
        </div>
      </div>

      <div role="group" aria-label={t('profile.ach.categoriesTitle')} style={{ flex: 'none', display: 'grid', gridTemplateColumns: D ? `repeat(${cats.length}, minmax(0, 1fr))` : '0.7fr 1fr 0.9fr 1fr 1fr 1.15fr 1.1fr 1fr 1.45fr', gap: D ? 6 : 3, padding: D ? '0 20px 12px' : '0 12px 6px' }}>
        {cats.map((k) => {
          const c = catOf(k), on = cat === k, full = c.total > 0 && c.done === c.total
          return (
            <button key={k} type="button" onClick={() => { playUiClick(); setCat(k) }} aria-pressed={on} title={t(`profile.ach.cat.${k}`)}
              style={{ position: 'relative', minWidth: 0, height: D ? 56 : 40, cursor: 'pointer', color: C.bone, background: on ? '#2b3042' : TILE_BG, border: `1px solid ${on ? '#cfeaff' : TILE_LINE}`, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: D ? 3 : 0, whiteSpace: 'nowrap', padding: 0 }}>
              <span style={{ font: `700 ${D ? 15 : 12}px/1.15 ${BODY}` }}>{t(`profile.ach.catShort.${k}`)}</span>
              <span style={{ font: `400 ${D ? 14 : 12}px/1.1 ${BODY}`, color: full ? DONE : DIM }}>{c.done}/{c.total}</span>
              <span aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, height: D ? 4 : 3, background: full ? DONE : C.gold, width: `${c.total ? (c.done / c.total) * 100 : 0}%` }} />
            </button>
          )
        })}
      </div>

      {toast.node}
    </div>
  )
}
