'use client'
// ── Paskyros lygis 1–50 (920) ───────────────────────────────────────────────
//  Ta pati kalba kaip sezono paso ekranas: viršuje kur esu ir kiek liko, centre penki
//  lygiai dideliais atlygiais (paskutinis – nauja pakopa su emblema), apačioje 10 puslapių.
//  Visos reikšmės iš rvn_get_account_level() – UI neskaičiuoja nei XP ribų, nei atlygių, nei
//  būsenų. Atlygiai skiriami automatiškai; pasirinkimai eina per tą patį ChoiceQueue.
//  tiers, prestige, unlocks, xpSources, matchXp neprivalomi (senesnė serverio versija jų neturi).
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { Check, KeyRound } from 'lucide-react'
import { useT } from '@/lib/i18n/react'
import { formatNumber } from '@/lib/i18n/core'
import { playUiClick } from '@/lib/ui-sound'
import { getAccountLevel, type AccountLevelCell, type AccountLevelState } from '@/lib/profile/client'
import { useAccount } from '@/lib/digital/accountStore'
import { useCosmetics } from '@/lib/digital/cosmeticsStore'
import { BODY, C, DISPLAY, ErrorState, isMissingRpc, LoadingState, ProgressBar, RewardIcon } from '../progression/kit'
import { barStyle, boxBtn, DIM, DONE, goldBtn, ICE, ICE_BG, ICE_LINE, NOTE, READY_BG, screenBg, TILE_BG, TILE_LINE } from '../progression/screenStyle'
import { Chevron, RewardArt, useRewardText } from '../progression/RewardArt'
import { ChoiceQueue } from '../progression/ChoiceModals'
import { LevelEmblem } from '../ui/LevelEmblem'
import { useScreenUi } from '../ui/useDesktopUi'

const PER_PAGE = 5

export function AccountLevelScreen() {
  const t = useT()
  const router = useRouter()
  const { desktop: D, vw, vh, z } = useScreenUi()
  const roomy = vh >= 700
  const side = D && vw >= 1280
  const { nameOf } = useRewardText()
  const refreshCosmetics = useCosmetics((s) => s.refresh)
  const refreshAccount = useAccount((s) => s.refresh)
  const [state, setState] = useState<AccountLevelState | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState<string | null | false>(false)
  const [page, setPage] = useState<number | null>(null)
  const [choicesOpen, setChoicesOpen] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const r = await getAccountLevel()
    setLoading(false)
    if (!r) { setFailed('no_response'); return }
    if ('error' in r) { setFailed(r.error); return }
    setFailed(false); setState(r)
    // atidarom ten, kur kitas siekiamas lygis
    setPage((p) => p ?? Math.floor((Math.min(r.maxLevel, r.level + 1) - 1) / PER_PAGE))
  }, [])
  useEffect(() => { void load(); void refreshCosmetics() }, [load, refreshCosmetics])

  /** lygis → jame atrakinamos funkcijos */
  const unlocksAt = useMemo(() => {
    const m = new Map<number, string[]>()
    for (const [f, lvl] of Object.entries(state?.unlocks ?? {})) if (lvl > 1) m.set(lvl, [...(m.get(lvl) ?? []), f])
    return m
  }, [state?.unlocks])

  if (loading && !state) return <LoadingState label={t('profile.level.loading')} />
  if (failed && !state) return (
    <ErrorState title={t('progression.common.errorTitle')} body={t('progression.common.errorBody')}
      retryLabel={t('progression.common.retry')} onRetry={() => void load()}
      hint={isMissingRpc(failed || '') ? t('progression.common.migrationsMissing') : null}
      detail={typeof failed === 'string' && failed !== 'no_response' ? failed : null} />
  )
  if (!state) return null

  const tiers = state.tiers ?? []
  const tierOf = (level: number) => tiers.find((x) => level >= x.from && level <= x.to) ?? null
  const tierName = (level: number) => { const x = tierOf(level); return x ? t(`profile.level.tier.${x.key}`) : '' }
  const prestige = state.prestige ?? null
  const inPrestige = !!prestige && prestige.active && state.isMaxLevel
  const into = inPrestige ? prestige.xpIntoLoop : state.xpIntoLevel
  const of = inPrestige ? prestige.everyXp : state.xpForNextLevel
  const pct = of <= 0 ? 100 : Math.min(100, (into / of) * 100)
  const left = Math.max(0, of - into)
  // apytikslis kovų skaičius: reitingo pergalės ir pralaimėjimo vidurkis (serverio skaičiai)
  const rk = state.matchXp?.ranked
  const avg = rk ? (rk.win + rk.loss) / 2 : 0
  const matches = avg > 0 && left > 0 ? Math.ceil(left / avg) : null
  const xpText = state.isMaxLevel && !inPrestige ? t('profile.level.maxed') : `${formatNumber(into)} / ${formatNumber(of)} XP`
  const leftText = inPrestige ? t('profile.level.prestigeLeft', { xp: formatNumber(left), loops: prestige.loops })
    : state.isMaxLevel ? '' : matches ? t('profile.level.leftWithMatches', { level: state.level + 1, xp: formatNumber(left), matches })
    : t('profile.level.leftPlain', { level: state.level + 1, xp: formatNumber(left) })

  const pages = Math.max(1, Math.ceil(state.maxLevel / PER_PAGE))
  const cur = Math.min(pages - 1, page ?? 0)
  const from = cur * PER_PAGE + 1, to = Math.min(state.maxLevel, from + PER_PAGE - 1)
  const view = state.track.filter((c) => c.level >= from && c.level <= to)
  const pending = state.pendingChoices.length
  const nextMilestone = state.track.find((c) => c.milestone && c.level > state.level) ?? null
  const go = (n: number) => { playUiClick(); setPage(Math.max(0, Math.min(pages - 1, n))) }
  const openChoices = () => { playUiClick(); setChoicesOpen(true) }

  const tile = (c: AccountLevelCell) => {
    const pend = c.state === 'pending', done = c.state === 'claimed', next = c.state === 'next', ms = c.milestone
    const unl = unlocksAt.get(c.level) ?? []
    const many = c.rewards.length > 1
    const artH = D ? (roomy ? Math.min(190, Math.round(vw * 0.11), Math.round((vh - 480) * (ms ? (many ? 0.38 : 0.5) : 0.62))) : ms ? 62 : 84) : ms ? 44 : 60
    const status = pend ? t('profile.level.actChoose') : t(`profile.level.state.${c.state}`)
    const Tag = pend ? 'button' : 'div'
    return (
      <Tag key={c.level} {...(pend ? { type: 'button' as const, onClick: openChoices } : {})} data-level={c.level} data-state={c.state}
        style={{
          position: 'relative', minWidth: 0, minHeight: 0, overflow: 'hidden', color: C.bone, textAlign: 'center', cursor: pend ? 'pointer' : undefined,
          display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', gap: D ? 6 : 2, padding: D ? (roomy ? '14px 10px' : '8px') : '5px 5px 6px',
          background: pend ? READY_BG : ms ? ICE_BG : TILE_BG,
          border: pend ? `2px solid ${C.goldHi}` : `1px solid ${next ? '#C6A14F' : ms ? ICE_LINE : TILE_LINE}`,
        }}>
        <span style={{ alignSelf: 'stretch', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
          <span style={{ font: `800 ${D ? 22 : 14}px/1 ${DISPLAY}`, color: next || pend ? C.goldHi : done ? DONE : ms ? ICE : NOTE }}>{c.level}</span>
          {done && <Check size={D ? 20 : 14} color={DONE} aria-hidden />}
          {ms && !done && <span style={{ font: `700 ${D ? 14 : 12}px/1 ${BODY}`, color: ICE }}>{t('profile.level.reachTier')}</span>}
        </span>
        {ms && <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: D ? 4 : 0, opacity: done ? 0.75 : 1 }}>
          <LevelEmblem level={c.level} size={D ? (roomy ? Math.min(170, Math.round((vh - 480) * 0.43)) : 58) : 40} showLevel={false} prestige={tierOf(c.level)?.key === 'prestige'} title={tierName(c.level)} />
          <span style={{ font: `700 ${D ? 20 : 13}px/1.15 ${DISPLAY}` }}>{tierName(c.level)}</span>
        </span>}
        <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: D ? 10 : 4, opacity: done ? 0.55 : 1 }}>
          {c.rewards.length === 0
            ? <LevelEmblem level={c.level} size={Math.round(artH * 0.75)} showLevel={false} title={t('profile.level.start')} />
            : c.rewards.slice(0, 4).map((r, i) => (r.type === 'card_back' || r.type === 'player_avatar'
              ? <RewardArt key={i} reward={r} height={Math.round(artH * (many ? 0.8 : 1))} face={null} />
              : <RewardIcon key={i} reward={r} size={Math.round(artH * (many ? (c.rewards.length > 2 ? 0.5 : 0.62) : 0.8) * ((r.type === 'faction_booster_choice' || r.type === 'card_choice') && artH < 140 ? 1.25 : 1))} />))}
        </span>
        <span style={{ minWidth: 0, maxWidth: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: D ? 4 : 1 }}>
          <span className="rvn-clamp2" style={{ font: `700 ${D ? (many ? 16 : 20) : 13}px/1.2 ${many ? BODY : DISPLAY}` }}>{c.rewards.length ? c.rewards.map(nameOf).join(' · ') : t('profile.level.start')}</span>
          {unl.length > 0 && <span className="rvn-clamp2" style={{ font: `700 ${D ? 14 : 12}px/1.15 ${BODY}`, color: '#cfeaff' }}>
            <KeyRound size={D ? 14 : 11} aria-hidden style={{ display: 'inline', verticalAlign: '-2px', marginRight: 4 }} />{unl.map((f) => t(`profile.unlock.feature.${f}`)).join(' · ')}
          </span>}
          {(D || !unl.length) && <span style={{ font: `700 ${D ? 15 : 12}px/1.1 ${BODY}`, color: pend || next ? C.goldHi : done ? DONE : DIM }}>{status}</span>}
        </span>
        {next && <span aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, height: D ? 5 : 3, width: `${pct}%`, background: C.goldHi }} />}
      </Tag>
    )
  }

  const xpRow = (label: string, value: string, hot = false) => (
    <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, font: `${hot ? 700 : 400} 15px/1.25 ${BODY}`, color: hot ? C.goldHi : NOTE }}>
      <span>{label}</span><span style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{value}</span>
    </div>
  )
  const winLoss = (m?: { win: number; loss: number }) => (m ? `+${m.win} / +${m.loss} XP` : null)
  const src = state.xpSources
  const cols: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr)) minmax(0, 1.45fr)', gap: D ? 12 : 7 }

  return (
    <div className="rvn-prog-in" data-testid="levels-screen" style={{ zoom: z, height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: screenBg, color: C.bone }}>
      <div style={barStyle(D)}>
        <button type="button" onClick={() => { playUiClick(); router.push('/digital/profile') }} aria-label={t('profile.nav.back')} style={{ ...boxBtn, flex: 'none', width: D ? 46 : 40, height: D ? 46 : 40 }}><Chevron dir="l" /></button>
        {!side && <LevelEmblem level={state.level} size={D ? 46 : 36} showLevel={false} prestige={inPrestige} title={tierName(state.level)} />}
        <div style={{ flex: 'none' }}>
          <h1 style={{ margin: 0, font: `700 ${D ? 22 : 14}px/1.2 ${DISPLAY}`, whiteSpace: 'nowrap' }}>{t('profile.level.screenTitle')}</h1>
          <div style={{ font: `400 ${D ? 14 : 12}px ${BODY}`, color: DIM }}>{tierName(state.level)}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, flex: 'none' }}>
          <span data-testid="account-level" style={{ font: `800 ${D ? 32 : 22}px/1 ${DISPLAY}`, color: C.goldHi }}>{state.level}</span>
          <span style={{ font: `600 ${D ? 16 : 12}px ${DISPLAY}`, color: DIM }}>/ {state.maxLevel}</span>
        </div>
        <div style={{ flex: 1, minWidth: 40 }}>
          <ProgressBar pct={pct} height={D ? 10 : 6} />
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: D ? 5 : 2, font: `400 ${D ? 14 : 12}px/1.15 ${BODY}`, color: DIM }}>
            <span style={{ whiteSpace: 'nowrap' }}>{xpText}</span>
            {(side || !pending) && <span style={{ textAlign: 'right' }}>{leftText}</span>}
          </div>
        </div>
        {pending > 0 && <button type="button" data-testid="level-choices" onClick={openChoices} style={{ ...goldBtn, flex: 'none', height: D ? 46 : 40, padding: D ? '0 20px' : '0 12px', fontSize: D ? 14 : 12, whiteSpace: 'nowrap' }}>{t('profile.level.pendingCta', { count: pending })}</button>}
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 20, padding: D ? '14px 20px 12px' : '7px 12px 6px' }}>
        {side && (
          <div style={{ flex: 'none', width: 300, border: `1px solid ${ICE_LINE}`, background: 'rgba(11,17,32,.94)', padding: 18, display: 'flex', flexDirection: 'column', gap: 12, minHeight: 0, overflow: 'hidden' }}>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
              <LevelEmblem level={state.level} size={vh >= 840 ? 170 : roomy ? 104 : 76} prestige={inPrestige} title={tierName(state.level)} />
              <div style={{ font: `700 24px/1.15 ${DISPLAY}` }}>{tierName(state.level)}</div>
              {nextMilestone && <div style={{ font: `400 15px/1.3 ${BODY}`, color: NOTE, textAlign: 'center' }}>{t('profile.level.nextMilestone')} <b style={{ color: C.bone }}>{tierName(nextMilestone.level)}</b>, {t('profile.level.levelN', { level: nextMilestone.level })}</div>}
            </div>
            <div style={{ borderTop: `1px solid ${TILE_LINE}`, paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 7 }}>
              <h2 style={{ margin: 0, font: `700 17px ${DISPLAY}` }}>{t('profile.level.xpTitle')}</h2>
              {src?.firstWinOfDay ? xpRow(t('profile.level.srcFirstWin'), state.firstWinAvailable ? t('profile.level.xpAmount', { xp: src.firstWinOfDay }) : t('profile.level.srcDoneToday'), !!state.firstWinAvailable) : null}
              {([['srcRanked', state.matchXp?.ranked], ['srcUnranked', state.matchXp?.unranked], ['srcBot', state.matchXp?.bot]] as const).map(([k, m]) => { const v = winLoss(m); return v ? xpRow(t(`profile.level.${k}`), v) : null })}
              {src?.lesson ? xpRow(t('profile.level.srcLesson'), t('profile.level.xpAmount', { xp: src.lesson })) : null}
            </div>
            <button type="button" onClick={() => { playUiClick(); router.push('/digital') }} style={{ ...goldBtn, minHeight: 50, fontSize: 15 }}>{t('profile.level.play')}</button>
          </div>
        )}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: D ? 10 : 0 }}>
          {D && roomy && (
            <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 style={{ margin: 0, font: `700 19px ${DISPLAY}` }}>{t('profile.level.pageRange', { from, to })}</h2>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" onClick={() => go(cur - 1)} disabled={cur === 0} aria-label={t('profile.level.prevPage')} style={{ ...boxBtn, width: 46, height: 42, opacity: cur === 0 ? 0.4 : 1 }}><Chevron dir="l" /></button>
                <button type="button" onClick={() => go(cur + 1)} disabled={cur === pages - 1} aria-label={t('profile.level.nextPage')} style={{ ...boxBtn, width: 46, height: 42, opacity: cur === pages - 1 ? 0.4 : 1 }}><Chevron dir="r" /></button>
              </div>
            </div>
          )}
          <div style={{ ...cols, flex: 1, minHeight: 0 }}>{view.map(tile)}</div>
        </div>
      </div>

      <div style={{ flex: 'none', display: 'grid', gridTemplateColumns: `repeat(${pages}, minmax(0, 1fr))`, gap: D ? 6 : 4, padding: D ? '0 20px 12px' : '0 12px 6px' }}>
        {Array.from({ length: pages }, (_, i) => {
          const a = i * PER_PAGE + 1, b = Math.min(state.maxLevel, a + PER_PAGE - 1), on = i === cur
          const dot = state.track.some((c) => c.level >= a && c.level <= b && c.state === 'pending')
          return (
            <button key={i} type="button" onClick={() => go(i)} aria-pressed={on} title={tierName(b)} style={{ position: 'relative', minWidth: 0, height: D ? 56 : 38, cursor: 'pointer', color: C.bone, background: on ? '#2b3042' : TILE_BG, border: `1px solid ${on ? '#cfeaff' : TILE_LINE}`, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: D ? 8 : 3, font: `700 ${D ? 15 : 12}px ${DISPLAY}`, whiteSpace: 'nowrap' }}>
              {side && <LevelEmblem level={b} size={30} showLevel={false} prestige={tierOf(b)?.key === 'prestige'} title="" />}
              {a}–{b}
              {dot && <span aria-hidden style={{ position: 'absolute', right: D ? 6 : 3, top: D ? 6 : 3, width: D ? 10 : 7, height: D ? 10 : 7, borderRadius: '50%', background: C.goldHi }} />}
              <span aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, height: D ? 4 : 3, background: C.gold, width: `${Math.max(0, Math.min(1, (state.level - a + 1) / (b - a + 1))) * 100}%` }} />
            </button>
          )
        })}
      </div>

      {choicesOpen && <ChoiceQueue choices={state.pendingChoices} onResolved={() => { void load(); void refreshAccount({ force: true }) }} onClose={() => { setChoicesOpen(false); void load() }} />}
    </div>
  )
}
