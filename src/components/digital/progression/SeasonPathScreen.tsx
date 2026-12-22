'use client'
// ── Sezono kelias ir pasas (v920) ───────────────────────────────────────────
//  Vienas puslapis = 5 lygiai: viršuje paso (tik kosmetikos) atlygiai, apačioje nemokami.
//  Lygiai, XP, kainos, claimable — tik iš rvn_get_season_path_v2(); lygių skaičius iš serverio
//  (senas sezonas 20, nuo 2027-01-01 – 50). Naujas sezonas serveryje prasideda pats kas 90 dienų.
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useLocale, useT } from '@/lib/i18n/react'
import { formatNumber } from '@/lib/i18n/core'
import { playUiClick } from '@/lib/ui-sound'
import {
  claimAllSeasonRewards, claimSeasonRewardV2, getSeasonPathV2, isProgressionError,
  unlockSeasonPassV2, type GrantedReward, type RewardDefinition, type SeasonLevelRow, type SeasonPathState,
} from '@/lib/progression'
import { CARD_FINISHES, useCardFinishStore, type CardFinish } from '@/lib/cardFinish'
import { useCosmetics } from '@/lib/digital/cosmeticsStore'
import { useAccount } from '@/lib/digital/accountStore'
import { resolveRewardVisualV2 } from '@/lib/rewards/rewardVisuals'
import { celebrateRewards, rewardItems } from './RewardCelebration'
import { BODY, C, DISPLAY, ErrorState, isMissingRpc, LoadingState, ProgressBar, RewardIcon, useToast } from './kit'
import { barStyle, boxBtn, DIM, DONE, goldBtn, ICE, ICE_BG, ICE_LINE, iceBtn, NOTE, offBtn, READY_BG, screenBg } from './screenStyle'
import { Chevron, RewardArt, useRewardText } from './RewardArt'
import { ChoiceQueue } from './ChoiceModals'
import { useScreenUi } from '@/components/digital/ui/useDesktopUi'

const PER_PAGE = 5
const COSMETIC = new Set(['card_back', 'player_avatar', 'avatar_frame'])

type T = (key: string, params?: Record<string, string | number>) => string

/** Praėjusio sezono paso atlygiai, kuriuos serveris ką tik išdavė pats. */
export function celebrateSettled(settled: GrantedReward[] | undefined, t: T): void {
  if (!settled?.length) return
  celebrateRewards({ kicker: t('progression.season.settledKicker'), title: t('progression.season.settledTitle'), titleAccent: t('progression.season.settledAccent'), items: rewardItems(settled) })
}

export function SeasonPathScreen() {
  const t = useT()
  const { nameOf, noteOf, isOwned } = useRewardText()
  const locale = useLocale()
  const { desktop: D, vw, vh, z } = useScreenUi()
  const roomy = vh >= 700                                  // žemame lange – be aprašymų ir su mažesnėmis ikonomis
  const toast = useToast()
  const refreshCosmetics = useCosmetics((s) => s.refresh)
  const refreshAccount = useAccount((s) => s.refresh)
  const [state, setState] = useState<SeasonPathState | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState<string | null | false>(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [page, setPage] = useState<number | null>(null)
  const [offer, setOffer] = useState(false)
  const [later, setLater] = useState(false)            // pasirinkimą galima atidėti iki kito atsiėmimo

  const load = useCallback(async () => {
    setLoading(true)
    const r = await getSeasonPathV2()
    setLoading(false)
    if (!r || isProgressionError(r)) { setFailed(r ? String(r.error) : 'no_response'); return }
    setFailed(false); setState(r)
    // atidarom ten, kur kitas siekiamas lygis
    setPage((p) => p ?? Math.floor((Math.min(r.levels, r.level + 1) - 1) / PER_PAGE))
    celebrateSettled(r.settled, t)
  }, [t])
  // eslint-disable-next-line react-hooks/exhaustive-deps -- kalbos pakeitimas sezono neperkrauna
  useEffect(() => { void load(); void refreshCosmetics() }, [])

  const rows = useMemo(() => state?.rows ?? [], [state?.rows])

  const after = (granted?: GrantedReward[]) => {
    void refreshAccount({ force: true })
    if (granted?.some((g) => COSMETIC.has(g.type))) void refreshCosmetics({ force: true })
    if (granted?.some((g) => g.type === 'card_finish_kit')) void useCardFinishStore.getState().load(true)
  }
  const claim = async (level: number, track: 'free' | 'pass') => {
    if (busy) return
    setBusy(`${level}:${track}`); setLater(false); playUiClick()
    const r = await claimSeasonRewardV2(level, track)
    setBusy(null)
    if (!r || isProgressionError(r)) { toast.show(t('progression.season.claimFailed'), 'err'); return }
    setState(r.snapshot as SeasonPathState); after(r.grantedRewards)
    celebrateRewards({ kicker: t('rewards.celebrate.kickerSeason', { level }), title: t('rewards.celebrate.claimed'), titleAccent: t('rewards.celebrate.claimedAccent'), items: rewardItems(r.grantedRewards) })
  }
  const claimAll = async () => {
    if (busy) return
    setBusy('all'); setLater(false); playUiClick()
    const r = await claimAllSeasonRewards()
    setBusy(null)
    if (!r || isProgressionError(r)) { toast.show(t('progression.season.claimFailed'), 'err'); return }
    setState(r.snapshot as SeasonPathState); after(r.grantedRewards)
    celebrateRewards({ kicker: t('rewards.celebrate.kickerSeasonAll'), title: t('rewards.celebrate.claimed'), titleAccent: t('rewards.celebrate.claimedAccent'), items: rewardItems(r.grantedRewards) })
  }
  const unlock = async () => {
    if (busy) return
    setBusy('pass'); playUiClick()
    const r = await unlockSeasonPassV2('rubies')
    setBusy(null)
    if (!r || isProgressionError(r)) {
      toast.show(r && isProgressionError(r) && r.error === 'not_enough' ? t('progression.season.notEnough') : t('progression.season.passFailed'), 'err')
      return
    }
    setState(r.snapshot as SeasonPathState); after()
    setOffer(false)
    toast.show(t('progression.season.passOk'))
  }

  if (loading && !state) return <LoadingState label={t('progression.season.loading')} />
  if (failed && !state) return (
    <ErrorState title={t('progression.common.errorTitle')} body={t('progression.common.errorBody')}
      retryLabel={t('progression.common.retry')} onRetry={() => void load()}
      hint={isMissingRpc(failed || '') ? t('progression.common.migrationsMissing') : null}
      detail={typeof failed === 'string' && failed !== 'no_response' ? failed : null} />
  )
  if (!state) return null

  const pages = Math.max(1, Math.ceil(state.levels / PER_PAGE))
  const cur = Math.min(pages - 1, page ?? 0)
  const from = cur * PER_PAGE + 1
  const to = Math.min(state.levels, from + PER_PAGE - 1)
  const view = rows.filter((r) => r.level >= from && r.level <= to)
  const passView = view.filter((r) => r.pass.rewards.length > 0)
  const wide = passView.length <= 2                        // du dideli paso atlygiai puslapyje
  const claimables = (rs: SeasonLevelRow[]) => rs.reduce((n, r) => n + (r.free.claimable ? 1 : 0) + (r.pass.claimable ? 1 : 0), 0)
  const total = claimables(rows)
  const daysLeft = state.season.endsAt ? Math.max(0, Math.ceil((new Date(state.season.endsAt).getTime() - Date.now()) / 86_400_000)) : null
  const title = (locale === 'en' && state.season.titleEn) || state.season.title

  // Sezono finalas = paskutinis kosmetinis paso atlygis (paprastai avataras)
  const passAll = rows.flatMap((r) => r.pass.rewards.map((reward) => ({ level: r.level, reward })))
  const finale = [...passAll].reverse().find((p) => p.reward.type === 'player_avatar') ?? null
  const side = D && !!finale && vw >= 1280               // siaurame lange pasas atidaromas iš viršutinės juostos
  const face = finale ? resolveRewardVisualV2(finale.reward).asset : null

  const go = (n: number) => { playUiClick(); setPage(Math.max(0, Math.min(pages - 1, n))) }
  const openOffer = () => { playUiClick(); setOffer(true) }

  // ── Paso atlygis ─────────────────────────────────────────────────────────
  const artH = D ? Math.round(Math.max(96, Math.min(230, (vh - 420) * 0.55))) : Math.max(64, Math.min(130, Math.round(vh * 0.235)))
  const passTile = (row: SeasonLevelRow, i: number) => {
    const s = row.pass, r = s.rewards[0], can = s.claimable
    const status = s.claimed ? t('progression.season.claimed') : can ? t('progression.season.claim')
      : !state.hasPass ? t(row.reached ? 'progression.season.reachedNeedPass' : 'progression.season.withPass')
      : t('progression.season.notReached')
    const big = wide
    return (
      <button key={row.level} type="button" data-pass-level={row.level} disabled={busy != null || s.claimed || (state.hasPass && !can)}
        onClick={() => (can ? void claim(row.level, 'pass') : openOffer())}
        style={{
          gridColumn: big ? `span ${passView.length === 1 ? 5 : i === 0 ? 3 : 2}` : undefined, minWidth: 0, minHeight: 0, overflow: 'hidden',
          display: 'flex', flexDirection: big ? 'row' : 'column', alignItems: 'center', justifyContent: big ? 'flex-start' : 'center',
          gap: D ? (big ? 20 : 6) : big ? 12 : 3, padding: D ? (big ? '12px 18px' : 8) : big ? '6px 10px' : 4, textAlign: big ? 'left' : 'center', color: C.bone,
          background: can ? READY_BG : ICE_BG, border: can ? `2px solid ${C.goldHi}` : `1px solid ${ICE_LINE}`, cursor: can || !state.hasPass ? 'pointer' : 'default',
        }}>
        <RewardArt reward={r} height={big ? artH : Math.round(artH * (D ? 0.78 : 0.5))} face={face} />
        <span style={{ flex: big ? 1 : 'none', minWidth: 0, maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: D ? 6 : 3 }}>
          {big && <span style={{ font: `700 ${D ? 15 : 12}px ${BODY}`, color: ICE }}>{t('progression.season.levelN', { level: row.level })}</span>}
          <span style={{ font: big ? `700 ${D ? 20 : 14}px/1.2 ${DISPLAY}` : `700 ${D ? 15 : 12}px/1.15 ${BODY}` }}>{s.rewards.map(nameOf).join(' · ')}</span>
          {big && D && (roomy || isOwned(r)) && <span className="rvn-clamp2" style={{ font: `400 15px/1.3 ${BODY}`, color: NOTE }}>{!s.claimed && isOwned(r) ? t('progression.season.alreadyOwned') : noteOf(r)}</span>}
          {big && !D && !s.claimed && isOwned(r) && <span style={{ font: `400 12px/1.2 ${BODY}`, color: NOTE }}>{t('progression.season.alreadyOwned')}</span>}
          <span style={{ font: `700 ${D ? 15 : 12}px ${BODY}`, color: s.claimed ? DONE : can ? C.goldHi : '#cfeaff' }}>{status}</span>
        </span>
      </button>
    )
  }

  const freeTile = (row: SeasonLevelRow) => {
    const s = row.free, can = s.claimable
    return (
      <button key={row.level} type="button" data-free-level={row.level} disabled={!can || busy != null} onClick={() => void claim(row.level, 'free')}
        style={{
          minWidth: 0, minHeight: 0, overflow: 'hidden', color: C.bone, cursor: can ? 'pointer' : 'default',
          display: 'flex', flexDirection: D ? 'column' : 'row', alignItems: 'center', justifyContent: D ? 'center' : 'flex-start', gap: D ? (roomy ? 4 : 2) : 6, padding: D ? (roomy ? 8 : 4) : '3px 6px',
          textAlign: D ? 'center' : 'left', background: can ? READY_BG : 'rgba(14,16,26,.9)', border: can ? `2px solid ${C.goldHi}` : '1px solid #343a50',
        }}>
        <span style={{ display: 'flex', gap: 4, flex: 'none' }}>{s.rewards.slice(0, D ? 2 : 1).map((r, i) => (r.type === 'card_finish_kit'
          ? <RewardArt key={i} reward={r} height={D ? 60 : 38} face={null} />
          : <RewardIcon key={i} reward={r} size={D ? roomy ? Math.min(92, Math.round((vh - 420) * 0.2)) : 34 : 32} />))}</span>
        <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ font: `700 ${D ? 16 : 12}px/1.12 ${BODY}` }}>{s.rewards.map(nameOf).join(' · ')}</span>
          <span style={{ font: `700 ${D ? 14 : 12}px/1.1 ${BODY}`, color: can ? C.goldHi : s.claimed ? DONE : DIM }}>
            {can ? t('progression.season.claim') : s.claimed ? t('progression.season.claimed') : t('progression.season.freeStatus')}
          </span>
        </span>
      </button>
    )
  }

  const cols: CSSProperties = { display: 'grid', gridTemplateColumns: `repeat(${PER_PAGE}, minmax(0, 1fr))`, gap: D ? 12 : 7 }
  const railPct = Math.max(0, Math.min(100, (state.level - from + 0.5) * (100 / PER_PAGE) + (state.level >= to ? 100 / PER_PAGE / 2 : 0)))
  const node = D ? 30 : 20
  const rubies = formatNumber(state.passPrice.rubies)
  const rubyIcon = (size: number) => <RewardIcon reward={{ type: 'rubies', amount: 0 }} size={size} />

  return (
    <div className="rvn-prog-in" data-testid="season-screen" style={{ zoom: z, height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', background: screenBg, color: C.bone }}>
      {/* ── Sezonas, lygis, XP ── */}
      <div style={barStyle(D)}>
        <div style={{ minWidth: 0 }}>
          <h1 style={{ margin: 0, font: `700 ${D ? 22 : 14}px/1.2 ${DISPLAY}`, whiteSpace: 'nowrap' }}>{title}</h1>
          {daysLeft != null && <div style={{ font: `400 ${D ? 14 : 12}px ${BODY}`, color: DIM }}>{t('progression.season.daysLeft', { count: daysLeft })}</div>}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, flex: 'none' }}>
          {D && <span style={{ font: `400 14px ${BODY}`, color: DIM }}>{t('progression.season.level')}</span>}
          <span data-testid="season-level" style={{ font: `800 ${D ? 32 : 22}px/1 ${DISPLAY}`, color: C.goldHi }}>{state.level}</span>
          <span style={{ font: `600 ${D ? 16 : 12}px ${DISPLAY}`, color: DIM }}>/ {state.levels}</span>
        </div>
        <div style={{ flex: 1, minWidth: 40 }}>
          <ProgressBar pct={(state.xpIntoLevel / state.xpForNextLevel) * 100} height={D ? 10 : 6} />
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: D ? 5 : 2, font: `400 ${D ? 14 : 12}px ${BODY}`, color: DIM, whiteSpace: 'nowrap' }}>
            <span>{formatNumber(state.xpIntoLevel)} / {formatNumber(state.xpForNextLevel)} XP</span>
            {D && (side || state.hasPass) && <span>{state.level < state.levels ? t('progression.season.xpToNext', { level: state.level + 1, xp: formatNumber(state.xpForNextLevel - state.xpIntoLevel) }) : t('progression.season.maxLevel')}</span>}
          </div>
        </div>
        {!side && (state.hasPass
          ? <span style={{ flex: 'none', font: `700 12px ${BODY}`, color: '#cfeaff' }}>{t('progression.season.passActive')}</span>
          : <button type="button" data-testid="season-pass-open" onClick={openOffer} style={{ ...iceBtn, flex: 'none', height: 40, padding: '0 12px', fontSize: 12, display: 'flex', alignItems: 'center', gap: 5 }}>{t('progression.season.passTrack')}{rubyIcon(16)}{rubies}</button>)}
        <button type="button" data-testid="season-claim-all" onClick={() => void claimAll()} disabled={!total || busy != null}
          style={{ ...(total ? goldBtn : offBtn), flex: 'none', height: D ? 46 : 40, padding: D ? '0 20px' : '0 12px', fontSize: D ? 14 : 12, whiteSpace: 'nowrap' }}>
          {total ? t('progression.season.claimAllN', { n: total }) : t('progression.season.nothingToClaim')}
        </button>
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: D ? 20 : 0, padding: D ? '14px 20px 12px' : '7px 12px 6px' }}>
        {/* ── Sezono finalas ir pasas (tik plačiame ekrane) ── */}
        {side && finale && (
          <div style={{ flex: 'none', width: 300, position: 'relative', overflow: 'hidden', border: `1px solid ${ICE_LINE}`, background: '#0b1120', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {face && <img src={face} alt="" aria-hidden style={{ position: 'absolute', left: '50%', top: 0, width: 'auto', height: '74%', minHeight: 350, aspectRatio: '1', transform: 'translateX(-50%)', objectFit: 'cover', maxWidth: 'none' }} />}
            <div aria-hidden style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(11,17,32,0) 40%, #0b1120 68%)' }} />
            <div style={{ position: 'relative', padding: 16, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ font: `700 14px ${BODY}`, color: ICE }}>{t('progression.season.finale', { level: finale.level })}</div>
              <div style={{ font: `700 22px/1.15 ${DISPLAY}` }}>{nameOf(finale.reward)}</div>
              <div className="rvn-clamp2" style={{ font: `400 15px/1.35 ${BODY}`, color: NOTE }}>{noteOf(finale.reward)}</div>
              {state.hasPass
                ? <div style={{ minHeight: 48, border: `1px solid ${ICE}`, color: '#cfeaff', font: `700 16px ${BODY}`, display: 'grid', placeItems: 'center' }}>{t('progression.season.passActive')}</div>
                : <button type="button" data-testid="season-pass-open" onClick={openOffer} style={{ ...iceBtn, minHeight: 50, fontSize: 15, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>{t('progression.season.unlockFor')}{rubyIcon(22)}{rubies}</button>}
              <button type="button" onClick={openOffer} style={{ background: 'none', border: 0, padding: 6, cursor: 'pointer', color: '#cfeaff', font: `700 15px ${BODY}`, textDecoration: 'underline' }}>{t('progression.season.seeAll')}</button>
            </div>
          </div>
        )}

        {/* ── Penki lygiai ── */}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: D ? 8 : 3 }}>
          {D && (
            <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, font: `700 19px ${DISPLAY}` }}>{t('progression.season.levelRange', { from, to })}</h2>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => go(cur - 1)} disabled={cur === 0} aria-label={t('progression.season.prevChapter')} style={{ ...boxBtn, width: 46, height: 42, opacity: cur === 0 ? 0.4 : 1 }}><Chevron dir="l" /></button>
                <button type="button" onClick={() => go(cur + 1)} disabled={cur === pages - 1} aria-label={t('progression.season.nextChapter')} style={{ ...boxBtn, width: 46, height: 42, opacity: cur === pages - 1 ? 0.4 : 1 }}><Chevron dir="r" /></button>
              </div>
            </div>
          )}
          <div style={{ ...cols, flex: '1.6 1 0', minHeight: 0 }}>{(wide ? passView : view).map((r, i) => (r.pass.rewards.length ? passTile(r, i) : <span key={r.level} />))}</div>
          <div style={{ ...cols, flex: 'none', height: node * 1.45, position: 'relative' }}>
            <div aria-hidden style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: D ? 4 : 3, transform: 'translateY(-50%)', background: '#2b2f40' }}><div style={{ height: '100%', width: `${railPct}%`, background: C.gold }} /></div>
            {view.map((r) => (
              <div key={r.level} style={{ position: 'relative', display: 'grid', placeItems: 'center' }}>
                <span style={{ width: node, height: node, transform: 'rotate(45deg)', display: 'grid', placeItems: 'center', background: r.reached ? '#C6A14F' : '#151826', border: `${D ? 2 : 1}px solid ${r.level === state.level ? '#fff1c9' : r.reached ? '#C6A14F' : '#4a5069'}` }}>
                  <span style={{ transform: 'rotate(-45deg)', font: `800 ${D ? 14 : 12}px ${DISPLAY}`, color: r.reached ? '#14100a' : NOTE }}>{r.level}</span>
                </span>
              </div>
            ))}
          </div>
          <div style={{ ...cols, flex: '1 1 0', minHeight: 0 }}>{view.map(freeTile)}</div>
        </div>
      </div>

      {/* ── Puslapiai ── */}
      <div style={{ flex: 'none', display: 'grid', gridTemplateColumns: `repeat(${pages}, minmax(0, 1fr))`, gap: D ? 6 : 4, padding: D ? '0 20px 12px' : '0 12px 6px' }}>
        {Array.from({ length: pages }, (_, i) => {
          const a = i * PER_PAGE + 1, b = Math.min(state.levels, a + PER_PAGE - 1), n = claimables(rows.slice(a - 1, b)), on = i === cur
          return (
            <button key={i} type="button" onClick={() => go(i)} aria-pressed={on} style={{ position: 'relative', minWidth: 0, height: D ? 52 : 38, cursor: 'pointer', color: C.bone, background: on ? '#2b3042' : 'rgba(14,16,26,.9)', border: `1px solid ${on ? '#cfeaff' : '#343a50'}`, display: 'grid', placeItems: 'center', font: `700 ${D ? 15 : 12}px ${DISPLAY}`, whiteSpace: 'nowrap' }}>
              {a}–{b}
              {n > 0 && <span aria-hidden style={{ position: 'absolute', right: D ? 6 : 3, top: D ? 6 : 3, width: D ? 10 : 7, height: D ? 10 : 7, borderRadius: '50%', background: C.goldHi }} />}
              <span aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, height: D ? 4 : 3, background: C.gold, width: `${Math.max(0, Math.min(1, (state.level - a + 1) / (b - a + 1))) * 100}%` }} />
            </button>
          )
        })}
      </div>

      {offer && (
        <PassOffer t={t} state={state} title={title} items={passAll} finale={finale} face={face} busy={busy === 'pass'} desktop={D}
          nameOf={nameOf} noteOf={noteOf} onBuy={() => void unlock()} onClose={() => { playUiClick(); setOffer(false) }} />
      )}
      <ChoiceQueue choices={later ? [] : state.pendingChoices} onResolved={() => void load()} onClose={() => setLater(true)} />
      {toast.node}
    </div>
  )
}

// ── „Ką duoda pasas" – visas paso turinys ir pirkimas ───────────────────────
function PassOffer({ t, state, title, items, finale, face, busy, desktop: D, nameOf, noteOf, onBuy, onClose }: {
  t: T; state: SeasonPathState; title: string; items: { level: number; reward: RewardDefinition }[]
  finale: { level: number; reward: RewardDefinition } | null; face: string | null; busy: boolean; desktop: boolean
  nameOf: (r: RewardDefinition) => string; noteOf: (r: RewardDefinition) => string; onBuy: () => void; onClose: () => void
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose() } }
    document.addEventListener('keydown', k, true)
    return () => document.removeEventListener('keydown', k, true)
  }, [onClose])
  const kits = CARD_FINISHES.map((finish) => ({ finish, n: items.reduce((s, i) => s + (i.reward.type === 'card_finish_kit' && i.reward.finish === finish ? i.reward.quantity : 0), 0) })).filter((k) => k.n > 0)
  const rest = items.filter((i) => i.reward.type !== 'card_finish_kit' && i !== finale)
  const onlyCosmetics = items.every((i) => i.reward.type === 'card_finish_kit' || COSMETIC.has(i.reward.type))   // senas 20 lygių sezonas pase turėjo ir pakuočių
  const short = state.passPrice.rubies - state.balances.rubies
  const artH = D ? 150 : 66
  return (
    <div role="dialog" aria-modal="true" aria-label={t('progression.season.offerTitle')} data-testid="season-pass-offer" className="rvn-prog-in"
      style={{ position: 'absolute', inset: 0, zIndex: 30, display: 'flex', background: '#0a0c15' }}>
      {finale && (
        <div style={{ flex: 'none', width: D ? '30%' : '26%', position: 'relative', overflow: 'hidden', background: '#0b1120' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {face && <img src={face} alt="" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '78%', objectFit: 'cover', objectPosition: 'center top' }} />}
          <div aria-hidden style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(11,17,32,0) 45%, #0b1120 77%)' }} />
          <div style={{ position: 'absolute', left: D ? 24 : 12, right: D ? 24 : 12, bottom: D ? 24 : 10 }}>
            <div style={{ font: `700 ${D ? 15 : 12}px ${BODY}`, color: ICE }}>{t('progression.season.finale', { level: finale.level })}</div>
            <div style={{ font: `700 ${D ? 26 : 15}px/1.15 ${DISPLAY}`, marginTop: 3 }}>{nameOf(finale.reward)}</div>
            {D && <div style={{ font: `400 16px/1.35 ${BODY}`, color: NOTE, marginTop: 6 }}>{noteOf(finale.reward)}</div>}
          </div>
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 'none', display: 'flex', justifyContent: 'space-between', gap: 12, padding: D ? '18px 24px 8px' : '8px 12px 4px' }}>
          <div style={{ minWidth: 0 }}>
            <h2 style={{ margin: 0, font: `700 ${D ? 26 : 16}px/1.2 ${DISPLAY}` }}>{t('progression.season.offerTitle')} · {title}</h2>
            {onlyCosmetics && <div style={{ font: `400 ${D ? 16 : 12.5}px/1.3 ${BODY}`, color: NOTE, marginTop: 2 }}>{t('progression.season.offerSub')}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label={t('progression.season.close')} style={{ ...boxBtn, flex: 'none', width: 44, height: 44 }}>
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="m3 3 12 12M15 3 3 15" /></svg>
          </button>
        </div>
        <div className="rvn-prog-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: D ? '10px 24px' : '4px 12px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(5, Math.max(1, rest.length))}, minmax(0, 1fr))`, gap: D ? 12 : 8 }}>
            {rest.map((i) => (
              <div key={`${i.level}:${i.reward.type}`} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: D ? 4 : 2 }}>
                <RewardArt reward={i.reward} height={artH} face={face} />
                <span style={{ font: `700 ${D ? 14 : 12}px ${BODY}`, color: ICE }}>{t('progression.season.levelN', { level: i.level })}</span>
                <span style={{ font: `700 ${D ? 15 : 12}px/1.2 ${BODY}` }}>{nameOf(i.reward)}</span>
              </div>
            ))}
          </div>
          {kits.length > 0 && <>
            <h3 style={{ margin: D ? '18px 0 10px' : '10px 0 6px', paddingTop: D ? 14 : 8, borderTop: `1px solid ${ICE_LINE}`, font: `700 ${D ? 17 : 13}px ${DISPLAY}` }}>{t('progression.season.kitsTitle')}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${kits.length}, minmax(0, 1fr))`, gap: D ? 12 : 8 }}>
              {kits.map((k: { finish: CardFinish; n: number }) => (
                <div key={k.finish} style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: D ? 10 : 6 }}>
                  <RewardArt reward={{ type: 'card_finish_kit', finish: k.finish, quantity: k.n }} height={D ? 84 : 54} face={null} />
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', font: `800 ${D ? 22 : 15}px ${DISPLAY}`, color: C.goldHi }}>{k.n}×</span>
                    <span style={{ font: `700 ${D ? 14 : 12}px/1.15 ${BODY}` }}>{t(`rewards.finishKit.${k.finish}`)}</span>
                  </span>
                </div>
              ))}
            </div>
          </>}
        </div>
        <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, padding: D ? '12px 24px 18px' : '6px 12px 8px', borderTop: '1px solid #2b2f40' }}>
          <div style={{ font: `400 ${D ? 15 : 12}px/1.3 ${BODY}`, color: NOTE }}>{!state.hasPass && <>{t('progression.season.offerLate')} </>}{t('progression.season.offerDup')}</div>
          {state.hasPass
            ? <span style={{ flex: 'none', font: `700 ${D ? 17 : 13}px ${BODY}`, color: '#cfeaff' }}>{t('progression.season.passActive')}</span>
            : <button type="button" data-testid="season-pass-buy" onClick={onBuy} disabled={busy || short > 0}
                style={{ ...(short > 0 ? offBtn : iceBtn), flex: 'none', minHeight: D ? 54 : 44, padding: D ? '0 28px' : '0 16px', fontSize: D ? 17 : 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                {short > 0 ? t('progression.season.missingRubies', { n: formatNumber(short) }) : <>{t('progression.season.unlockFor')}<RewardIcon reward={{ type: 'rubies', amount: 0 }} size={D ? 24 : 18} />{formatNumber(state.passPrice.rubies)}</>}
              </button>}
        </div>
      </div>
    </div>
  )
}
