'use client'
// ── Prisijungimo dovanos (v920) ─────────────────────────────────────────────
//  Langelių tiek, kiek tą mėnesį dienų (cycleLength 28–31). Dovanos imamos iš eilės, po vieną
//  per dieną, 1 d. viskas iš naujo – todėl praleidus dieną mėnesio finalas nebepasiekiamas,
//  ir nebepasiekiami langeliai tai parodo. Sumos ir būsenos – iš rvn_get_login_cycle().
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { useLocale, useT } from '@/lib/i18n/react'
import { playUiClick } from '@/lib/ui-sound'
import {
  claimLoginReward, getLoginRewards, isProgressionError,
  type LoginRewardDay, type LoginRewardState,
} from '@/lib/progression'
import { computeLoginStats } from '@/lib/progression/loginStats'
import { useAccount } from '@/lib/digital/accountStore'
import { celebrateRewards, rewardItems } from './RewardCelebration'
import {
  BODY, C, DISPLAY, ErrorState, isMissingRpc, LoadingState, ProgressBar, ProgressionModal,
  RewardIcon, rewardLabel, useCountdown, useToast,
} from './kit'
import { barStyle, DIM, DONE, goldBtn, ICE, ICE_BG, ICE_LINE, NOTE, offBtn, READY_BG, screenBg, TILE_BG, TILE_LINE } from './screenStyle'
import { ChoiceQueue } from './ChoiceModals'
import { useScreenUi } from '@/components/digital/ui/useDesktopUi'

const COLS = 8, ROWS = 4       // 32 vietos: visos dienos po vieną, finalas užima likusias (31 d. → 2, 28 d. → 5)

export function LoginRewardsScreen() {
  const t = useT()
  const locale = useLocale()
  const { desktop: D, vw, vh, z } = useScreenUi()
  const roomy = D && vh >= 700
  const side = D && vw >= 1280
  const toast = useToast()
  const refreshAccount = useAccount((s) => s.refresh)
  const [state, setState] = useState<LoginRewardState | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState<string | null | false>(false)
  const [busy, setBusy] = useState(false)
  const [detail, setDetail] = useState<LoginRewardDay | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    const r = await getLoginRewards()
    setLoading(false)
    if (!r || isProgressionError(r)) { setFailed(r ? String(r.error) : 'no_response'); return }
    setFailed(false); setState(r)
  }, [])
  useEffect(() => { void load() }, [load])

  const claim = async () => {
    if (busy || !state?.claimableDay) return
    setBusy(true); playUiClick()
    const day = state.claimableDay
    const r = await claimLoginReward()
    setBusy(false)
    if (!r || isProgressionError(r)) { toast.show(t('progression.login.claimFailed'), 'err'); return }
    setState(r.snapshot as LoginRewardState)
    void refreshAccount({ force: true })
    celebrateRewards({ kicker: t('rewards.celebrate.kickerLogin', { day }), title: t('rewards.celebrate.login'), titleAccent: t('rewards.celebrate.loginAccent'), items: rewardItems(r.grantedRewards) })
  }

  const countdown = useCountdown(state?.claimableDay ? null : state?.nextClaimAt)
  // Atėjus naujai dienai (ar mėnesiui) atidarytas ekranas atsinaujina pats
  useEffect(() => {
    if (!state || state.claimableDay || !state.nextClaimAt) return
    const ms = new Date(state.nextClaimAt).getTime() - Date.now() + 1500
    if (ms > 2_000_000_000) return
    const id = window.setTimeout(() => void load(), Math.max(1500, ms))
    return () => window.clearTimeout(id)
  }, [state, load])

  const byDay = useMemo(() => new Map((state?.rewards ?? []).map((d) => [d.day, d])), [state?.rewards])
  const reach = useMemo(() => (state ? computeLoginStats(state).reachableDay : 0), [state])

  if (loading && !state) return <LoadingState label={t('progression.login.loading')} />
  if (failed && !state) return (
    <ErrorState title={t('progression.common.errorTitle')} body={t('progression.common.errorBody')}
      retryLabel={t('progression.common.retry')} onRetry={() => void load()}
      hint={isMissingRpc(failed || '') ? t('progression.common.migrationsMissing') : null}
      detail={typeof failed === 'string' && failed !== 'no_response' ? failed : null} />
  )
  if (!state) return null

  const last = state.cycleLength
  const canFinish = reach >= last
  const now = new Date(state.serverTime)
  const monthRaw = new Intl.DateTimeFormat(locale === 'en' ? 'en-US' : 'lt-LT', { month: 'long', timeZone: 'UTC' }).format(now)
  const month = monthRaw.charAt(0).toUpperCase() + monthRaw.slice(1)
  const nextMonth = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)
  const daysLeft = Math.max(1, Math.ceil((nextMonth - now.getTime()) / 86_400_000))
  const focusDay = state.claimableDay ?? state.cyclePosition
  const focus = byDay.get(focusDay) ?? null
  const next = byDay.get(focusDay + 1)
  const reachText = state.cycleCompleted ? t('progression.login.statusCycleDone')
    : canFinish ? t('progression.login.reachFinal') : t('progression.login.reachUpTo', { day: reach })

  const claimBtn = (style: CSSProperties, testId: string) => (
    <button type="button" data-testid={testId} onClick={() => void claim()} disabled={!state.claimableDay || busy}
      style={{ ...(state.claimableDay ? goldBtn : offBtn), whiteSpace: 'nowrap', opacity: busy ? 0.7 : 1, ...style }}>
      {state.claimableDay ? t('progression.login.claimBtn') : state.cycleCompleted ? t('progression.login.cycleDoneCta') : t('progression.login.claimedCta')}
    </button>
  )

  // Šiandienos langelis iškart atsiima, kiti atidaro detales
  const tapDay = (d: LoginRewardDay) => {
    if (state.claimableDay === d.day) { void claim(); return }
    playUiClick(); setDetail(d)
  }

  const tile = (d: LoginRewardDay) => {
    const final = d.day === last
    const today = state.claimableDay === d.day
    const lost = !d.claimed && d.day > reach
    const span = COLS * ROWS - last + 1
    const big = final && span > 1
    const col = !big || span <= 3                          // siauras finalas: pavadinimas viršuje, ikonos po juo
    const status = today ? t('progression.login.claimBtn') : d.claimed ? t('progression.login.stClaimed') : lost ? t('progression.login.unreachable') : ''
    const icon = D ? (roomy ? Math.min(76, Math.round(48 + (vh - 720) * 0.2)) : 32) : 25
    return (
      <button key={d.day} type="button" data-day={d.day} data-state={today ? 'today' : d.claimed ? 'claimed' : lost ? 'lost' : 'future'} onClick={() => tapDay(d)} disabled={busy && today}
        aria-label={[t('progression.login.finalKicker', { day: d.day }), d.rewards.map(rewardLabel).join(', '), status].filter(Boolean).join(' · ')}
        style={{
          gridColumn: final ? `span ${span}` : undefined, position: 'relative', minWidth: 0, minHeight: 0, overflow: 'hidden', cursor: 'pointer', color: C.bone,
          display: 'flex', flexDirection: col ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', gap: !col ? (D ? 16 : 8) : D ? 4 : 1, padding: D ? '8px 6px' : '3px 4px',
          background: today ? READY_BG : d.claimed ? 'rgba(20,34,32,.9)' : d.milestone && !lost ? ICE_BG : TILE_BG,
          border: today ? `2px solid ${C.goldHi}` : `1px solid ${d.claimed ? 'rgba(143,207,179,.4)' : d.milestone && !lost ? ICE_LINE : TILE_LINE}`,
        }}>
        <span style={{ position: 'absolute', left: D ? 8 : 5, top: D ? 6 : 3, font: `800 ${D ? 15 : 12}px/1 ${DISPLAY}`, color: today ? C.goldHi : d.claimed ? DONE : d.milestone && !lost ? ICE : DIM }}>{d.day}</span>
        {d.claimed && <svg aria-hidden width={D ? 16 : 12} height={D ? 16 : 12} viewBox="0 0 16 16" fill="none" stroke={DONE} strokeWidth="2.2" style={{ position: 'absolute', right: D ? 8 : 4, top: D ? 6 : 3 }}><path d="m2.5 8.5 3.5 3.5 7.5-8" /></svg>}
        {big && col && <span style={{ font: `700 ${D ? 16 : 12}px/1.15 ${DISPLAY}`, color: lost ? DIM : C.bone, whiteSpace: 'nowrap' }}>{t('progression.login.finalTitle')}</span>}
        <span aria-hidden style={{ display: 'flex', flex: 'none', gap: D ? 6 : 2, opacity: lost ? 0.35 : d.claimed ? 0.6 : 1, filter: lost ? 'grayscale(1)' : undefined }}>
          {d.rewards.slice(0, big ? 4 : d.rewards.length > 1 ? 2 : 1).map((r, i) => <RewardIcon key={i} reward={r} size={big ? Math.round(icon * (icon > 56 ? 0.72 : col ? 0.85 : D ? 1.1 : 1)) : d.rewards.length > 1 ? Math.round(icon * (icon > 56 ? 0.62 : 0.82)) : icon} />)}
        </span>
        <span style={{ minWidth: 0, maxWidth: '100%', textAlign: col ? 'center' : 'left', display: 'flex', flexDirection: 'column', gap: 1 }}>
          {big && !col && <span style={{ font: `700 ${D ? 18 : 12}px/1.15 ${DISPLAY}`, color: lost ? DIM : C.bone }}>{t('progression.login.finalTitle')}</span>}
          {(!big || (D && (roomy || !col))) && <span className={col ? undefined : 'rvn-clamp2'} style={{ font: `700 ${D ? (big && col ? 14 : 15) : 12}px/1.15 ${BODY}`, color: lost ? DIM : big ? NOTE : C.bone, ...(!col ? null : { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }) }}>
            {big ? d.rewards.map(rewardLabel).join(' · ') : rewardLabel(d.rewards[0])}
          </span>}
          {(roomy || (big && !col && lost)) && status && <span style={{ font: `700 ${D ? 13 : 12}px/1.15 ${BODY}`, color: today ? C.goldHi : d.claimed ? DONE : DIM }}>{status}</span>}
        </span>
      </button>
    )
  }

  return (
    <div className="rvn-prog-in" data-testid="login-screen" style={{ zoom: z, height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: screenBg, color: C.bone }}>
      {/* ── Mėnuo ir progresas ── */}
      <div style={barStyle(D)}>
        <div style={{ minWidth: 0, flex: 'none' }}>
          <h1 style={{ margin: 0, font: `700 ${D ? 22 : 14}px/1.2 ${DISPLAY}`, whiteSpace: 'nowrap' }}>{t('progression.login.screenTitle')}</h1>
          <div style={{ font: `400 ${D ? 14 : 12}px ${BODY}`, color: DIM, whiteSpace: 'nowrap' }}>{t('progression.login.monthReset', { month, count: daysLeft })}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, flex: 'none' }}>
          <span data-testid="login-position" style={{ font: `800 ${D ? 32 : 22}px/1 ${DISPLAY}`, color: C.goldHi }}>{state.cyclePosition}</span>
          <span style={{ font: `600 ${D ? 16 : 12}px ${DISPLAY}`, color: DIM }}>/ {last}</span>
        </div>
        <div style={{ flex: 1, minWidth: 40 }}>
          <ProgressBar pct={(state.cyclePosition / last) * 100} height={D ? 10 : 6} />
          <div style={{ marginTop: D ? 5 : 2, font: `400 ${D ? 14 : 12}px/1.15 ${BODY}`, color: canFinish ? DIM : ICE }}>{reachText}</div>
        </div>
        {!side && claimBtn({ flex: 'none', height: D ? 46 : 40, padding: D ? '0 20px' : '0 12px', fontSize: D ? 14 : 12 }, 'login-claim')}
      </div>

      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 20, padding: D ? '14px 20px 18px' : '7px 12px 8px' }}>
        {/* ── Šiandienos dovana (tik plačiame ekrane) ── */}
        {side && focus && (
          <div style={{ flex: 'none', width: 300, border: `1px solid ${state.claimableDay ? C.goldHi : ICE_LINE}`, background: 'rgba(11,17,32,.94)', padding: 18, display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, overflow: 'hidden' }}>
            <div style={{ font: `700 21px/1.2 ${DISPLAY}` }}>{t('progression.login.todayTitle', { day: focusDay })}</div>
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                {focus.rewards.slice(0, 4).map((r, i) => <RewardIcon key={i} reward={r} size={focus.rewards.length > 2 ? 58 : focus.rewards.length > 1 ? 92 : roomy ? 160 : 96} />)}
              </div>
              <div style={{ font: `800 ${focus.rewards.length > 1 ? 19 : 30}px/1.2 ${DISPLAY}`, color: C.goldHi, textAlign: 'center' }}>{focus.rewards.map(rewardLabel).join(' · ')}</div>
            </div>
            {next && !state.cycleCompleted && next.day <= reach && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, borderTop: `1px solid ${TILE_LINE}`, paddingTop: 10 }}>
                <RewardIcon reward={next.rewards[0]} size={34} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', font: `400 14px ${BODY}`, color: DIM }}>{t('progression.login.tomorrow')}</span>
                  <span style={{ font: `700 15px/1.2 ${BODY}` }}>{next.rewards.map(rewardLabel).join(' · ')}</span>
                </span>
              </div>
            )}
            {claimBtn({ minHeight: 52, fontSize: 15 }, 'login-claim')}
            {countdown && !state.cycleCompleted && <div style={{ font: `700 15px ${BODY}`, color: '#cfeaff', textAlign: 'center' }}>{t('progression.login.nextIn', { time: countdown })}</div>}
            {roomy && <div style={{ font: `400 14px/1.35 ${BODY}`, color: NOTE }}>{t('progression.login.rules')}</div>}
          </div>
        )}
        {/* ── Mėnesio dienos ── */}
        <div style={{ flex: 1, minWidth: 0, display: 'grid', gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`, gap: D ? 10 : 5 }}>
          {state.rewards.map(tile)}
        </div>
      </div>

      {detail && (
        <ProgressionModal open onClose={() => setDetail(null)} width={D ? 520 : 420} closeLabel={t('common.close')}
          kicker={t('progression.login.finalKicker', { day: detail.day })}
          title={detail.day === last ? t('progression.login.finalTitle') : detail.milestone ? t('progression.login.milestoneTitle') : t('progression.login.detailTitle')}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {detail.rewards.map((r, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 12, border: `1px solid ${ICE_LINE}`, background: ICE_BG, padding: 12 }}>
                <RewardIcon reward={r} size={D ? 44 : 34} />
                <span style={{ font: `700 ${D ? 17 : 14}px/1.2 ${DISPLAY}` }}>{rewardLabel(r)}</span>
              </div>
            ))}
            <div style={{ font: `400 ${D ? 15 : 13}px/1.4 ${BODY}`, color: NOTE }}>
              {detail.claimed ? t('progression.login.detailClaimed') : detail.day > reach ? t('progression.login.detailUnreachable') : t('progression.login.detailPending')}
            </div>
            <div style={{ font: `400 ${D ? 14 : 12.5}px/1.4 ${BODY}`, color: DIM }}>{t('progression.login.rules')}</div>
          </div>
        </ProgressionModal>
      )}
      <ChoiceQueue choices={state.pendingChoices ?? []} onResolved={() => void load()} onClose={() => void load()} />
      {toast.node}
    </div>
  )
}
