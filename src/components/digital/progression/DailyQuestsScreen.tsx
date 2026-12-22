'use client'
// ── Ekranas 3 · Dienos užduotys (sutartys) ──────────────────────────────────
//  (920) Ta pati kalba kaip sezono paso ekranas; viskas telpa be slinkimo.
//  Užduotys, progresas, atlygiai, perrinkimo kaina — iš rvn_get_daily_quests_v2().
import { useCallback, useEffect, useState } from 'react'
import { Check } from 'lucide-react'
import { useT } from '@/lib/i18n/react'
import { playUiClick } from '@/lib/ui-sound'
import {
  claimDailyChestV2, claimDailyQuest, getDailyQuests, isProgressionError,
  rerollDailyQuest, type DailyQuest, type DailyQuestsState,
} from '@/lib/progression'
import { celebrateRewards, rewardItems } from './RewardCelebration'
import { ART, BODY, C, DISPLAY, ErrorState, isMissingRpc, LoadingState, ProgressBar, RewardIcon, rewardLabel, useCountdown, useToast } from './kit'
import { barStyle, boxBtn, DIM, DONE, goldBtn, ICE_LINE, NOTE, offBtn, READY_BG, screenBg, TILE_BG, TILE_LINE } from './screenStyle'
import { ChoiceQueue, RerollConfirmModal } from './ChoiceModals'
import { useScreenUi } from '@/components/digital/ui/useDesktopUi'

/** Ravenof simbolis perrinkimo mygtukui (lankas + smaigalys + rombas). */
function RerollGlyph({ spinning, size = 19 }: { spinning: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden
      style={{ animation: spinning ? 'rvSpin 1s linear infinite' : undefined }}>
      <path d="M20 12a8 8 0 1 1-2.4-5.7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M20 3.6V7.4H16.2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 9.6 14.4 12 12 14.4 9.6 12z" fill="currentColor" />
    </svg>
  )
}

export function DailyQuestsScreen() {
  const t = useT()
  const { desktop: D, vh, z } = useScreenUi()
  const roomy = vh >= 700
  const toast = useToast()
  const [state, setState] = useState<DailyQuestsState | null>(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState<string | null | false>(false)
  const [busy, setBusy] = useState<string | null>(null)
  const [reroll, setReroll] = useState<DailyQuest | null>(null)
  const countdown = useCountdown(state?.resetAt)

  const load = useCallback(async () => {
    setLoading(true)
    const r = await getDailyQuests()
    setLoading(false)
    if (!r || isProgressionError(r)) { setFailed(r ? String(r.error) : 'no_response'); return }
    setFailed(false); setState(r)
  }, [])
  useEffect(() => { void load() }, [load])

  const claim = async (q: DailyQuest) => {
    if (busy) return
    setBusy(`q${q.id}`); playUiClick()
    const r = await claimDailyQuest(q.id)
    setBusy(null)
    if (!r || isProgressionError(r)) { toast.show(t('progression.quests.claimFailed'), 'err'); return }
    setState(r.snapshot as DailyQuestsState)
    celebrateRewards({ kicker: `${t('rewards.celebrate.kickerQuest')} · ${t(q.titleKey, { target: q.target, count: q.target })}`, title: t('rewards.celebrate.claimed'), titleAccent: t('rewards.celebrate.claimedAccent'), items: rewardItems(r.grantedRewards) })
  }

  const openChest = async () => {
    if (busy) return
    setBusy('chest'); playUiClick()
    const r = await claimDailyChestV2()
    setBusy(null)
    if (!r || isProgressionError(r)) { toast.show(t('progression.quests.chestFailed'), 'err'); return }
    setState(r.snapshot as DailyQuestsState)
    celebrateRewards({ kicker: t('rewards.celebrate.kickerChest'), title: t('rewards.celebrate.chest'), titleAccent: t('rewards.celebrate.chestAccent'), items: rewardItems(r.grantedRewards) })
  }

  const doReroll = async () => {
    if (!reroll || busy) return
    setBusy('reroll'); playUiClick()
    const r = await rerollDailyQuest(reroll.id, true)
    setBusy(null)
    if (!r || isProgressionError(r)) {
      toast.show(r && isProgressionError(r) && r.error === 'not_enough_silver'
        ? t('progression.quests.notEnoughSilver') : t('progression.quests.rerollFailed'), 'err')
      return
    }
    setReroll(null)
    setState(r.snapshot as DailyQuestsState)
    toast.show(t('progression.quests.rerollOk'))
  }

  if (loading && !state) return <LoadingState label={t('progression.quests.loading')} />
  if (failed) return (
    <ErrorState title={t('progression.common.errorTitle')} body={t('progression.common.errorBody')}
      retryLabel={t('progression.common.retry')} onRetry={() => void load()}
      hint={isMissingRpc(failed || '') ? t('progression.common.migrationsMissing') : null}
      detail={typeof failed === 'string' && failed !== 'no_response' ? failed : null} />
  )
  if (!state) return null

  const done = state.quests.filter((q) => q.completed).length
  const rerollsLeft = Math.max(0, state.reroll.max - state.reroll.used)

  const chest = state.chest
  const cta = { width: '100%', minHeight: D ? 50 : 40, fontSize: D ? 15 : 12, padding: '0 8px' }

  const rewardRow = (r: DailyQuest['rewards'][number], i: number, size: number) => (
    <span key={i} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: D ? 6 : 1 }}>
      <RewardIcon reward={r} size={size} />
      <span style={{ font: `700 ${D ? 16 : 12}px/1.15 ${BODY}`, textAlign: 'center' }}>{rewardLabel(r)}</span>
    </span>
  )

  const questCard = (q: DailyQuest) => {
    const pct = q.target > 0 ? Math.min(100, (q.progress / q.target) * 100) : 0
    const ready = q.completed && !q.claimed
    const st = q.claimed ? 'claimed' : ready ? 'ready' : 'active'
    return (
      <article key={q.id} data-quest={q.difficulty} data-state={st} style={{
        minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: D ? 12 : 5, padding: D ? 18 : '7px 9px 9px',
        background: ready ? READY_BG : q.claimed ? 'rgba(20,34,32,.9)' : TILE_BG,
        border: ready ? `2px solid ${C.goldHi}` : `1px solid ${q.claimed ? 'rgba(143,207,179,.4)' : TILE_LINE}`,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, minHeight: D ? 44 : 32 }}>
          <span style={{ font: `700 ${D ? 16 : 12}px/1.15 ${BODY}`, color: q.claimed ? DONE : NOTE }}>{t(`progression.quests.difficulty.${q.difficulty}`)}</span>
          {q.rerollable && (
            <button type="button" onClick={() => { playUiClick(); setReroll(q) }} aria-label={t('progression.quests.rerollAria')}
              title={q.rerollCostSilver === 0 ? t('progression.quests.rerollFree') : t('progression.quests.rerollCost', { cost: q.rerollCostSilver ?? 0 })}
              style={{ ...boxBtn, flex: 'none', width: D ? 44 : 36, height: D ? 44 : 32 }}>
              <RerollGlyph spinning={busy === 'reroll' && reroll?.id === q.id} size={D ? 22 : 17} />
            </button>
          )}
        </div>
        <div>
          <h2 style={{ margin: 0, font: `700 ${D ? 24 : 15}px/1.2 ${DISPLAY}` }}>{t(q.titleKey, { target: q.target, count: q.target })}</h2>
          <p className="rvn-clamp3" style={{ margin: D ? '6px 0 0' : '1px 0 0', font: `400 ${D ? 16 : 12}px/1.3 ${BODY}`, color: NOTE }}>{t(q.descKey, { target: q.target, count: q.target })}</p>
        </div>
        <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-evenly', gap: 6, opacity: q.claimed ? 0.55 : 1 }}>
          {q.rewards.map((r, i) => rewardRow(r, i, D ? (roomy ? Math.min(130, Math.round((vh - 480) * 0.35)) : 58) : 32))}
        </div>
        <div>
          <div style={{ font: `800 ${D ? 20 : 13}px/1.1 ${DISPLAY}`, color: q.completed ? (q.claimed ? DONE : C.goldHi) : C.bone, marginBottom: D ? 7 : 3 }}>{Math.min(q.progress, q.target)} / {q.target}</div>
          <ProgressBar pct={pct} height={D ? 10 : 6} />
        </div>
        <button type="button" data-testid={`quest-claim-${q.difficulty}`} onClick={() => void claim(q)} disabled={!ready || !!busy}
          style={{ ...(ready ? goldBtn : offBtn), ...cta, ...(q.claimed ? { background: 'transparent', color: DONE } : null) }}>
          {q.claimed ? t('progression.quests.claimed') : ready ? t('progression.quests.claim') : t('progression.quests.stActive')}
        </button>
      </article>
    )
  }

  return (
    <div className="rvn-prog-in" data-testid="quests-screen" style={{ zoom: z, height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: screenBg, color: C.bone }}>
      <div style={barStyle(D)}>
        <div style={{ flex: 'none' }}>
          <h1 style={{ margin: 0, font: `700 ${D ? 22 : 14}px/1.2 ${DISPLAY}`, whiteSpace: 'nowrap' }}>{t('progression.quests.screenTitle')}</h1>
          {countdown && <div style={{ font: `400 ${D ? 14 : 12}px ${BODY}`, color: DIM, whiteSpace: 'nowrap' }}>{t('progression.common.resetsIn')} {countdown}</div>}
        </div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, flex: 'none' }}>
          <span data-testid="quests-done" style={{ font: `800 ${D ? 32 : 22}px/1 ${DISPLAY}`, color: C.goldHi }}>{done}</span>
          <span style={{ font: `600 ${D ? 16 : 12}px ${DISPLAY}`, color: DIM }}>/ {state.quests.length || 3}</span>
        </div>
        <div style={{ flex: 1, minWidth: 40 }}><ProgressBar pct={(done / (state.quests.length || 3)) * 100} height={D ? 10 : 6} /></div>
        <div style={{ flex: 'none', font: `400 ${D ? 16 : 12}px ${BODY}`, color: NOTE }}>{t('progression.quests.rerollsLeft')} <b style={{ color: rerollsLeft ? C.goldHi : DIM }}>{rerollsLeft}</b></div>
      </div>

      {state.quests.length === 0 ? (
        <ErrorState title={t('progression.quests.emptyTitle')} body={t('progression.quests.emptyBody')} retryLabel={t('progression.common.retry')} onRetry={() => void load()} />
      ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr)) minmax(0, 1.15fr)', gridTemplateRows: 'minmax(0, 1fr)', gap: D ? 14 : 7, padding: D ? '18px 20px 20px' : '7px 12px 8px' }}>
          {state.quests.map(questCard)}

          {/* Dienos skrynia: atsidaro, kai užpildyti visi trys antspaudai */}
          <section data-testid="quest-chest" data-state={chest.claimed ? 'claimed' : chest.claimable ? 'ready' : 'locked'} style={{
            minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', gap: D ? 12 : 4, padding: D ? 18 : '8px 9px 9px', textAlign: 'center',
            background: chest.claimable ? READY_BG : 'rgba(11,17,32,.94)', border: chest.claimable ? `2px solid ${C.goldHi}` : `1px solid ${ICE_LINE}`,
          }}>
            <h2 style={{ margin: 0, font: `700 ${D ? 24 : 15}px/1.2 ${DISPLAY}` }}>{t('progression.quests.chestTitle')}</h2>
            <div style={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center' }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={ART.chest} alt="" aria-hidden style={{ height: D ? (roomy ? Math.min(290, Math.round((vh - 480) * 0.7)) : 84) : 76, maxWidth: '100%', objectFit: 'contain', opacity: chest.claimed ? 0.5 : 1 }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-evenly', gap: 6, opacity: chest.claimed ? 0.55 : 1 }}>{chest.rewards.map((r, i) => rewardRow(r, i, D ? (roomy ? 56 : 44) : 24))}</div>
            <div style={{ display: 'flex', gap: D ? 8 : 4 }}>
              {(['easy', 'medium', 'hard'] as const).map((d) => {
                const ok = !!state.quests.find((x) => x.difficulty === d)?.completed
                return <span key={d} title={t(`progression.quests.difficulty.${d}`)} style={{ flex: 1, minWidth: 0, height: D ? 34 : 22, display: 'grid', placeItems: 'center', border: `1px solid ${ok ? DONE : '#40465e'}`, background: ok ? 'rgba(143,207,179,.16)' : '#10131f', font: `700 ${D ? 14 : 12}px ${BODY}`, color: ok ? DONE : DIM }}>{ok ? <Check size={D ? 20 : 14} aria-label={t(`progression.quests.difficulty.${d}`)} /> : D ? t(`progression.quests.difficulty.${d}`) : null}</span>
              })}
            </div>
            {D && <p style={{ margin: 0, font: `400 15px/1.35 ${BODY}`, color: NOTE }}>{t('progression.quests.chestNote')}</p>}
            <button type="button" data-testid="chest-claim" onClick={() => void openChest()} disabled={!chest.claimable || !!busy}
              style={{ ...(chest.claimable ? goldBtn : offBtn), ...cta, ...(chest.claimed ? { background: 'transparent', color: DONE } : null) }}>
              {chest.claimed ? t('progression.quests.chestOpened') : chest.claimable ? t('progression.quests.chestOpen') : t('progression.quests.chestSealed')}
            </button>
          </section>
        </div>
      )}

      <RerollConfirmModal
        open={!!reroll}
        costSilver={reroll?.rerollCostSilver ?? 0}
        silverBalance={state.balances.silver}
        progress={reroll?.progress ?? 0}
        target={reroll?.target ?? 0}
        busy={busy === 'reroll'}
        onConfirm={() => void doReroll()}
        onCancel={() => setReroll(null)} />

      <ChoiceQueue choices={state.pendingChoices} onResolved={() => void load()} onClose={() => void load()} />
      {toast.node}
    </div>
  )
}
