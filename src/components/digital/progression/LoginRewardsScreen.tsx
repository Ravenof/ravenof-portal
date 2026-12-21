'use client'
// ── Ekranas 1 · Prisijungimo dovanos (relikvijorius) ────────────────────────
//  Patvirtintas dizainas: screens/01, 02, 03, 05, 18.
//  Visos sumos, būsenos ir laikai — iš rvn_get_login_cycle().
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useT } from '@/lib/i18n/react'
import { playUiClick } from '@/lib/ui-sound'
import {
  claimLoginReward, getLoginRewards, isProgressionError,
  type LoginRewardDay, type LoginRewardState,
} from '@/lib/progression'
import { celebrateRewards, rewardItems } from './RewardCelebration'
import {
  ART, BODY, C, Cta, DISPLAY, Divider, ErrorState, isMissingRpc, Kicker, LoadingState,
  ProgressBar, ProgressionModal, ResetChip, RewardIcon, RewardRow, rewardLabel,
  useCompact, useToast,
} from './kit'
import { ChoiceQueue } from './ChoiceModals'
import { rewardRequiresChoice } from '@/lib/rewards/rewardVisuals'
import { useDesktopUi } from '@/components/digital/ui/useDesktopUi'
import { computeLoginStats } from '@/lib/progression/loginStats'

const WEEKS = [
  { roman: 'I', key: 'w1', from: 1, to: 7 },
  { roman: 'II', key: 'w2', from: 8, to: 14 },
  { roman: 'III', key: 'w3', from: 15, to: 21 },
  { roman: 'IV', key: 'w4', from: 22, to: 28 },
]

type DayState = 'claimed' | 'today' | 'future' | 'milestone'

function dayState(d: LoginRewardDay, claimable: number | null): DayState {
  if (d.claimed) return 'claimed'
  if (claimable === d.day) return 'today'
  return d.milestone ? 'milestone' : 'future'
}

const TONE: Record<DayState, { border: string; bg: string; label: string }> = {
  claimed: { border: 'rgba(62,139,109,.45)', bg: 'rgba(62,139,109,.16)', label: 'var(--rvn-green-fg)' },
  today: { border: 'var(--rvn-gold-hi)', bg: 'linear-gradient(180deg, rgba(226,185,88,.2), rgba(21,17,28,.9))', label: 'var(--rvn-gold-hi)' },
  milestone: { border: 'rgba(118,80,164,.5)', bg: 'linear-gradient(180deg, rgba(118,80,164,.18), rgba(21,17,28,.9))', label: 'var(--rvn-violet-fg)' },
  future: { border: 'var(--rvn-line-in)', bg: 'var(--rvn-surface)', label: 'var(--rvn-label)' },
}

export function LoginRewardsScreen() {
  const t = useT()
  // Desktop: didesnės dienų plytelės ir tekstai (mobile – kaip buvo). Desktop'e
  // (ir 1024–1239 px lange) visada pilnas 3 kolonų išdėstymas, ne mobilus compact.
  const { desktop, vw } = useDesktopUi()
  const compact = useCompact() && !desktop
  const dk = desktop
  // Desktop < 1600 px: kairė santrauka → juosta virš kalendoriaus (kad dienų plytelės būtų skaitomos)
  const dkNarrow = dk && vw < 1600
  const toast = useToast()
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
    const r = await claimLoginReward()
    setBusy(false)
    if (!r || isProgressionError(r)) { toast.show(t('progression.login.claimFailed'), 'err'); return }
    const day = state.claimableDay
    setState(r.snapshot as LoginRewardState)
    celebrateRewards({ kicker: t('rewards.celebrate.kickerLogin', { day }), title: t('rewards.celebrate.login'), titleAccent: t('rewards.celebrate.loginAccent'), items: rewardItems(r.grantedRewards) })
  }

  const pending = state?.pendingChoices ?? []
  const byDay = useMemo(() => new Map((state?.rewards ?? []).map((d) => [d.day, d])), [state?.rewards])
  // Fokusas: šiandien atsiimama diena; jei jau atsiimta – šiandien gauta dovana (ne tuščia kortelė)
  const focusDay = state?.claimableDay ?? (state?.claimedToday ? state.cyclePosition : null)
  const focus = focusDay ? byDay.get(focusDay) : null
  const tomorrow = focusDay ? byDay.get(focusDay + 1) : null
  const stats = useMemo(() => (state ? computeLoginStats(state) : null), [state])

  if (loading && !state) return <LoadingState label={t('progression.login.loading')} />
  if (failed) return (
    <ErrorState title={t('progression.common.errorTitle')} body={t('progression.common.errorBody')}
      retryLabel={t('progression.common.retry')} onRetry={() => void load()}
      hint={isMissingRpc(failed || '') ? t('progression.common.migrationsMissing') : null}
      detail={typeof failed === 'string' && failed !== 'no_response' ? failed : null} />
  )
  if (!state) return null

  const monthPct = (state.cyclePosition / state.cycleLength) * 100
  const statusLine = state.claimedToday ? t('progression.login.statusClaimed')
    : state.cycleCompleted ? t('progression.login.statusCycleDone')
    : t('progression.login.statusReady')
  const statusColor = state.claimedToday ? C.greenFg : state.cycleCompleted ? C.muted : C.goldHi
  // Ciklas nusinulina kas mėnesį: jei iki finalo šį mėnesį nebespėsi – pasakom atvirai
  const reachNote = stats && !state.cycleCompleted && stats.reachableDay < state.cycleLength
    ? t('progression.login.reachable', { day: stats.reachableDay }) : null

  // Bakstelejus dienos plytele: jei tai SIANDIENOS atsiimama diena — atsiimam iskart
  // (intuityvu: spaudi prizo plytele, o ne atskira mygtuka). Kitos dienos — detales.
  const tapDay = (d: LoginRewardDay) => {
    if (state.claimableDay === d.day && !d.claimed) { void claim(); return }
    playUiClick(); setDetail(d)
  }

  // ── dienos mazgas ─────────────────────────────────────────────────────────
  const dayNode = (d: LoginRewardDay, grow: number) => {
    const st = dayState(d, state.claimableDay)
    const tone = TONE[st]
    const first = d.rewards[0]
    const status = d.claimed ? t('progression.login.stClaimed')
      : st === 'today' ? t('progression.login.stReady')
      : d.rewards.some((r) => rewardRequiresChoice(r)) ? t('progression.login.stChoice')
      : '\u00a0'
    const header = (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
        <span style={{ font: `700 ${dk ? 16 : 10}px ${DISPLAY}`, color: st === 'future' ? C.muted : C.bone, whiteSpace: 'nowrap' }}>
          {d.day} {t('progression.login.dayShort')}
        </span>
        {d.claimed && <span aria-hidden style={{ font: `400 ${dk ? 15 : 10}px ${BODY}`, color: C.greenFg }}>✓</span>}
      </div>
    )
    const btnStyle = {
      flex: grow, minWidth: 0, minHeight: dk ? 140 : 44, cursor: 'pointer',
      border: `1px solid ${tone.border}`, background: tone.bg,
      animation: st === 'today' ? 'rvGlow 2.6s ease-in-out infinite' : undefined,
    } as const

    if (dk) {
      // Desktop: ikona ir suma langelio centre, būsena apačioje per centrą (gali laužtis į 2 eilutes – nebekerpama)
      const labelEl = (
        <div style={{ font: `700 16px ${BODY}`, color: st === 'future' ? C.muted : C.bone, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
          {first ? rewardLabel(first) : '—'}
        </div>
      )
      const subEl = d.rewards.length > 1 ? (
        <div style={{ font: `400 13px ${BODY}`, color: C.label, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
          {rewardLabel(d.rewards[1])}
        </div>
      ) : null
      return (
        <button key={d.day} type="button" onClick={() => tapDay(d)} disabled={busy && st === 'today'}
          className={'rvn-prog-clip' + (st === 'today' ? ' rvn-prog-glow' : '')}
          aria-label={`${d.day} ${t('progression.login.dayShort')}`}
          style={{ ...btnStyle, padding: '10px 10px 9px', display: 'flex', flexDirection: 'column', gap: 4, textAlign: 'center' }}>
          {header}
          {d.milestone ? (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
              {first && <div style={{ flex: 'none' }}><RewardIcon reward={first} size={68} /></div>}
              <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, textAlign: 'left' }}>
                {labelEl}{subEl}
              </div>
            </div>
          ) : (
            <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              {first && <RewardIcon reward={first} size={60} />}
              {labelEl}{subEl}
            </div>
          )}
          <div style={{ font: `600 10.5px/1.2 ${BODY}`, letterSpacing: 0.5, color: tone.label, textTransform: 'uppercase', textAlign: 'center', overflowWrap: 'anywhere' }}>
            {status}
          </div>
        </button>
      )
    }

    return (
      <button key={d.day} type="button" onClick={() => tapDay(d)} disabled={busy && st === 'today'}
        className={'rvn-prog-clip' + (st === 'today' ? ' rvn-prog-glow' : '')}
        aria-label={`${d.day} ${t('progression.login.dayShort')}`}
        style={{ ...btnStyle, textAlign: 'left', padding: '7px 8px', display: 'flex', flexDirection: 'column', gap: 3 }}>
        {header}
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {first && <RewardIcon reward={first} size={d.milestone ? 21 : 15} />}
        </div>
        <div style={{ font: `700 11px ${BODY}`, color: st === 'future' ? C.muted : C.bone, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {first ? rewardLabel(first) : '—'}
        </div>
        {d.rewards.length > 1 && (
          <div style={{ font: `400 9px ${BODY}`, color: C.label, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {rewardLabel(d.rewards[1])}
          </div>
        )}
        <div style={{ font: `500 7px ${BODY}`, letterSpacing: 0.5, color: tone.label, textTransform: 'uppercase', whiteSpace: 'nowrap' }}>
          {status}
        </div>
      </button>
    )
  }

  // Paskutinė mėnesio diena (28–31) = ciklo finalas; savaitės rodo tik iki jos
  const lastDay = state.cycleLength
  const finalDay = byDay.get(lastDay)
  const finalSt = finalDay ? dayState(finalDay, state.claimableDay) : 'future'
  // Finalo eilė: paprastos dienos tokio pat pločio kaip savaičių eilėse (6×1 + 1.65), finalas – likutis
  const finalRowDays = [29, 30].filter((n) => n < lastDay && byDay.has(n)).length
  const finalGrow = 7.65 - finalRowDays

  return (
    <div className="rvn-prog-in" style={{ height: '100%', display: 'flex', gap: dk ? 20 : 14, padding: compact ? '10px 12px' : dk ? '18px 24px' : '14px 16px', minHeight: 0 }}>
      {/* ── Kairė: mėnesio santrauka ── */}
      {!compact && !dkNarrow && (
        <aside style={{ width: dk ? 'clamp(240px, 20vw, 300px)' : 222, flex: 'none', position: 'relative', border: `1px solid ${C.line}`, background: `linear-gradient(180deg, ${C.surface}, #0d0b12)`, padding: dk ? '20px 18px' : '18px 16px', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div aria-hidden style={{ position: 'absolute', inset: 0, background: `url('${ART.cathedral}') center/cover no-repeat`, opacity: 0.1, filter: 'grayscale(.5)' }} />
          <div style={{ position: 'relative' }}>
            <Kicker>{t('progression.login.cycleProgress')}</Kicker>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, marginTop: 6 }}>
              <span style={{ font: `800 ${dk ? 68 : 52}px ${DISPLAY}`, lineHeight: 0.9, color: C.goldHi, textShadow: '0 4px 22px rgba(226,185,88,.28)' }}>{state.cyclePosition}</span>
              <span style={{ font: `600 ${dk ? 22 : 17}px ${DISPLAY}`, color: C.label }}>/ {state.cycleLength}</span>
            </div>
            <div style={{ marginTop: 14 }}><ProgressBar pct={monthPct} /></div>
            <div style={{ font: `600 ${dk ? 15 : 12}px ${DISPLAY}`, letterSpacing: 0.6, color: statusColor, marginTop: 14 }}>{statusLine}</div>
            <div style={{ marginTop: 10 }}><ResetChip at={state.nextClaimAt ?? state.resetAt} /></div>
            {reachNote && <div style={{ font: `400 ${dk ? 13.5 : 10}px ${BODY}`, color: C.label, lineHeight: 1.45, marginTop: 10 }}>{reachNote}</div>}
            <Divider margin={16} />
            <div style={{ display: 'flex', gap: 10 }}>
              <div style={{ flex: 1 }}>
                <Kicker style={dk ? { letterSpacing: 1.6 } : { fontSize: 8, letterSpacing: 1.6 }}>{t('progression.login.streak')}</Kicker>
                <div style={{ font: `700 ${dk ? 24 : 19}px ${DISPLAY}`, color: C.bone }}>
                  {state.streak ?? 0} <span style={{ font: `400 ${dk ? 13.5 : 10}px ${BODY}`, color: C.label }}>{t('progression.login.daysShort')}</span>
                </div>
              </div>
              <div style={{ flex: 1 }}>
                <Kicker style={dk ? { letterSpacing: 1.6 } : { fontSize: 8, letterSpacing: 1.6 }}>{t('progression.login.missed')}</Kicker>
                <div style={{ font: `700 ${dk ? 24 : 19}px ${DISPLAY}`, color: C.muted }}>{state.missedDays ?? 0}</div>
              </div>
            </div>
          </div>
          <div style={{ flex: 1 }} />
          <p style={{ position: 'relative', font: `400 ${dk ? 13.5 : 10}px ${BODY}`, color: C.muted, lineHeight: 1.55, margin: 0 }}>
            {t('progression.login.rules')}
          </p>
        </aside>
      )}

      {/* ── Centras: relikvijoriaus kalendorius ── */}
      <section className="rvn-prog-scroll" style={{ flex: 1, minWidth: 0, position: 'relative', border: `1px solid ${C.line}`, background: C.raised, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        <div aria-hidden style={{ position: 'absolute', inset: 0, background: `url('${ART.fortress}') center/cover no-repeat`, opacity: 0.14 }} />
        <div aria-hidden style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(7,6,10,.55), rgba(7,6,10,.9))' }} />
        {dkNarrow && (
          <div style={{ position: 'relative', flex: 'none', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '12px 24px', padding: '16px 18px', borderBottom: `1px solid ${C.line}`, background: 'rgba(7,6,10,.55)' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
              <span style={{ font: `800 34px ${DISPLAY}`, lineHeight: 0.9, color: C.goldHi }}>{state.cyclePosition}</span>
              <span style={{ font: `600 16px ${DISPLAY}`, color: C.label }}>/ {state.cycleLength}</span>
            </div>
            <div style={{ flex: '1 1 200px', minWidth: 160 }}>
              <Kicker>{t('progression.login.cycleProgress')}</Kicker>
              <div style={{ marginTop: 6 }}><ProgressBar pct={monthPct} height={6} /></div>
              <div style={{ font: `600 14px ${DISPLAY}`, letterSpacing: 0.6, color: statusColor, marginTop: 6 }}>{statusLine}</div>
            </div>
            <div>
              <Kicker style={{ letterSpacing: 1.6 }}>{t('progression.login.streak')}</Kicker>
              <div style={{ font: `700 20px ${DISPLAY}`, color: C.bone }}>{state.streak ?? 0} <span style={{ font: `400 13.5px ${BODY}`, color: C.label }}>{t('progression.login.daysShort')}</span></div>
            </div>
            <div>
              <Kicker style={{ letterSpacing: 1.6 }}>{t('progression.login.missed')}</Kicker>
              <div style={{ font: `700 20px ${DISPLAY}`, color: C.muted }}>{state.missedDays ?? 0}</div>
            </div>
            <ResetChip at={state.nextClaimAt ?? state.resetAt} />
          </div>
        )}
        <div className="rvn-prog-scroll" style={{ position: 'relative', flex: 1, minHeight: 0, overflowY: 'auto', padding: compact ? 10 : dk ? 18 : 14, display: 'flex', flexDirection: 'column', gap: dk ? 12 : 8 }}>
          {WEEKS.map((w) => (
            <div key={w.key} style={{ display: 'flex', alignItems: 'stretch', gap: 8, flex: 1, minHeight: compact ? 74 : dk ? 140 : 0 }}>
              <div style={{ width: dk ? 64 : 44, flex: 'none', display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center' }}>
                <div style={{ font: `700 ${dk ? 22 : 15}px ${DISPLAY}`, color: C.gold }}>{w.roman}</div>
                <div style={{ font: `${dk ? 600 : 500} ${dk ? 12 : 7.5}px ${BODY}`, letterSpacing: 1.2, color: C.label, textTransform: 'uppercase', lineHeight: 1.3 }}>
                  {t(`progression.login.week.${w.key}`)}
                </div>
              </div>
              <div style={{ flex: 1, display: 'flex', gap: dk ? 10 : 6, minWidth: 0 }}>
                {Array.from({ length: 7 }, (_, i) => w.from + i)
                  .filter((n) => n < lastDay)
                  .map((n) => byDay.get(n))
                  .filter((d): d is LoginRewardDay => !!d)
                  .map((d) => dayNode(d, d.milestone ? 1.65 : 1))}
              </div>
            </div>
          ))}

          {/* Finalo juosta: 29, 30 + 31 relikvijorius */}
          <div style={{ display: 'flex', alignItems: 'stretch', gap: 8, flex: 1, minHeight: compact ? 74 : dk ? 140 : 0 }}>
            <div style={{ width: dk ? 64 : 44, flex: 'none', display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center' }}>
              <div style={{ font: `700 ${dk ? 22 : 15}px ${DISPLAY}`, color: C.gold }}>V</div>
              <div style={{ font: `${dk ? 600 : 500} ${dk ? 12 : 7.5}px ${BODY}`, letterSpacing: 1.2, color: C.label, textTransform: 'uppercase' }}>{t('progression.login.week.final')}</div>
            </div>
            <div style={{ flex: 1, display: 'flex', gap: dk ? 10 : 6, minWidth: 0 }}>
              {[29, 30].filter((n) => n < lastDay).map((n) => byDay.get(n)).filter((d): d is LoginRewardDay => !!d).map((d) => dayNode(d, 1))}
              {finalDay && (
                <button type="button" onClick={() => tapDay(finalDay)} disabled={busy && finalSt === 'today'}
                  className="rvn-prog-clip"
                  aria-label={`${lastDay} ${t('progression.login.dayShort')} · ${t('progression.login.finalTitle')}`}
                  style={{
                    flex: finalGrow, minWidth: 0, minHeight: dk ? 140 : 44, cursor: 'pointer', textAlign: 'left',
                    border: `1px solid ${TONE[finalSt].border}`, background: TONE[finalSt].bg,
                    padding: dk ? '12px 18px' : '9px 12px', display: 'flex', alignItems: 'center', gap: dk ? 18 : 12,
                  }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ART.chest} alt="" aria-hidden style={{ width: dk ? 76 : 44, height: dk ? 76 : 44, objectFit: 'contain', flex: 'none' }} />
                  <div style={{ minWidth: 0 }}>
                    <Kicker color={C.gold}>{lastDay} {t('progression.login.dayShort')} · {t('progression.login.finalKicker')}</Kicker>
                    <div style={{ font: `700 ${dk ? 22 : 15}px ${DISPLAY}`, color: C.bone, marginTop: 1 }}>{t('progression.login.finalTitle')}</div>
                    <div style={{ font: `400 ${dk ? 14 : 10}px ${BODY}`, color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {finalDay.rewards.map((r) => rewardLabel(r)).join(' · ')}
                    </div>
                  </div>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* ── Dešinė: šiandienos fokusas ── */}
      <aside style={{ width: compact ? 210 : dk ? 'clamp(280px, 24vw, 340px)' : 274, flex: 'none', border: `1px solid ${C.line}`, background: `linear-gradient(180deg, ${C.surface}, #0c0a11)`, padding: compact ? 12 : 16, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <Kicker color={C.gold}>{t('progression.login.todayKicker')}</Kicker>
        <div style={{ font: `700 ${dk ? 28 : 21}px ${DISPLAY}`, color: C.bone, marginTop: 2 }}>
          {focusDay ? `${focusDay} ${t('progression.login.dayShort')}` : t('progression.login.noRewardToday')}
        </div>

        <div className="rvn-prog-clip" style={{
          marginTop: 12, border: `1px solid ${state.claimableDay ? C.goldHi : focus ? 'rgba(62,139,109,.45)' : C.lineIn}`,
          background: state.claimableDay ? 'linear-gradient(180deg, rgba(226,185,88,.16), rgba(21,17,28,.9))' : focus ? 'linear-gradient(180deg, rgba(62,139,109,.14), rgba(21,17,28,.9))' : C.raised,
          padding: compact ? '14px 12px' : '22px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8,
        }}>
          {focus?.rewards[0]
            ? <RewardIcon reward={focus.rewards[0]} size={compact ? 52 : dk ? 110 : 74} />
            : <img src={ART.chest} alt="" aria-hidden style={{ width: compact ? 52 : dk ? 110 : 74, height: compact ? 52 : dk ? 110 : 74, objectFit: 'contain', opacity: 0.55 }} />}
          <div style={{ font: `800 ${compact ? 20 : dk ? 32 : 26}px ${DISPLAY}`, color: C.goldHi }}>
            {focus?.rewards[0] ? rewardLabel(focus.rewards[0]) : t('progression.login.cycleDoneCta')}
          </div>
          {focus && focus.rewards.length > 1 && <RewardRow rewards={focus.rewards.slice(1)} />}
        </div>

        <div style={{ font: `600 ${dk ? 14 : 11}px ${DISPLAY}`, letterSpacing: 0.8, color: statusColor, marginTop: 12 }}>◆ {statusLine}</div>

        {tomorrow && (
          <>
            <Kicker style={{ marginTop: 14 }}>{t('progression.login.tomorrow')}</Kicker>
            <div style={{ display: 'flex', alignItems: 'center', gap: dk ? 12 : 10, marginTop: dk ? 8 : 7, border: `1px solid ${C.lineIn}`, background: 'rgba(7,6,10,.5)', padding: dk ? 12 : 10 }}>
              {tomorrow.rewards[0] && <RewardIcon reward={tomorrow.rewards[0]} size={dk ? 40 : 26} />}
              <div style={{ minWidth: 0 }}>
                <div style={{ font: `700 ${dk ? 16 : 12}px ${DISPLAY}`, color: C.bone }}>{tomorrow.day} {t('progression.login.dayShort')}</div>
                <div style={{ font: `400 ${dk ? 13 : 10}px ${BODY}`, color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {tomorrow.rewards.map((r) => rewardLabel(r)).join(' · ')}
                </div>
              </div>
            </div>
          </>
        )}

        <div style={{ flex: 1, minHeight: 8 }} />
        {dkNarrow && <p style={{ font: `400 13.5px ${BODY}`, color: C.muted, lineHeight: 1.5, margin: '12px 0' }}>{t('progression.login.rules')}{reachNote ? ` ${reachNote}` : ''}</p>}
        <Cta onClick={claim} busy={busy} disabled={!state.claimableDay} minHeight={compact ? 44 : dk ? 54 : 52}>
          {state.claimableDay
            ? t('progression.login.claimCta', { day: state.claimableDay })
            : state.cycleCompleted ? t('progression.login.cycleDoneCta') : t('progression.login.claimedCta')}
        </Cta>
      </aside>

      {/* ── Dienos detalės ── */}
      {detail && (
        <ProgressionModal open onClose={() => setDetail(null)} width={dk ? 520 : 420}
          closeLabel={t('common.close')}
          kicker={`${detail.day} ${t('progression.login.dayShort')}`}
          title={detail.milestone ? t('progression.login.milestoneTitle') : t('progression.login.detailTitle')}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {detail.rewards.map((r, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: dk ? 14 : 12, border: `1px solid ${C.lineIn}`, background: 'rgba(7,6,10,.5)', padding: dk ? 14 : 12 }}>
                <RewardIcon reward={r} size={dk ? 44 : 34} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ font: `700 ${dk ? 16 : 14}px ${DISPLAY}`, color: C.bone }}>{rewardLabel(r)}</div>
                  <div style={{ font: `400 ${dk ? 13.5 : 10}px ${BODY}`, color: C.muted, marginTop: dk ? 2 : undefined }}>{t(`progression.reward.${r.type}`)}</div>
                </div>
              </div>
            ))}
            <div style={{ font: `400 ${dk ? 14 : 10.5}px ${BODY}`, color: C.muted, lineHeight: 1.55 }}>
              {detail.claimed ? t('progression.login.detailClaimed') : t('progression.login.detailPending')}
            </div>
          </div>
        </ProgressionModal>
      )}

      {/* ── Pasirinkimų eilė ── */}
      <ChoiceQueue choices={pending} onResolved={() => void load()} onClose={() => void load()} />
      {toast.node}
    </div>
  )
}
