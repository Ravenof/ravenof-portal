'use client'

// ── Reitingo kova — pagrindinis orkestratorius (Ranked Home + srautas + panelės) ─
import { useCallback, useEffect, useRef, useState } from 'react'
import { NoviceRankedNotice } from '@/components/digital/NoviceRankedNotice'
import dynamic from 'next/dynamic'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { playUiClick } from '@/lib/ui-sound'
import { awardGold, RANKED_WIN_REWARD, RANKED_LOSS_REWARD } from '@/lib/economy'
import { claimRankedReward, getFactionIdMap, getRankedDecks, getRankedOverview, getRankedTop, lockDeck, reportMatch, settleRanked, type RankedOverview, type ReportMatchInput, type ReportStatus, type TopRow } from '@/lib/ranked/client'
import type { MatchReportResult, PlayerMatchStats } from '@/lib/ranked/types'
import { RANKED_BOT_BY_SLUG } from '@/lib/ranked/bots'
import { strategyWeights } from '@/lib/ranked/aiStrategy'
import { playRanked } from '@/lib/ranked/sound'
import { useAccount } from '@/lib/digital/accountStore'
import { useCardFinishStore } from '@/lib/cardFinish'
import { ActiveDeckSelectorModal } from '@/components/digital/ActiveDeckSelectorModal'
import { useActiveDeck, deckValidity, activeDeckOf } from '@/lib/digital/activeDeck'
import { useCosmetics, preloadActiveCosmetics } from '@/lib/digital/cosmeticsStore'
import { useT } from '@/lib/i18n/react'
import { getStarterDecks } from '@/lib/starterDecks'
import { FormatSwitch } from '@/components/digital/ui/FormatSwitch'
import { useBattleFormat } from '@/lib/game/format'
import { useScreenUi } from '@/components/digital/ui/useDesktopUi'
import { BODY, C, DISPLAY, ErrorState, isMissingRpc, LoadingState } from '../progression/kit'
import { barStyle, boxBtn, NOTE, screenBg } from '../progression/screenStyle'
import { Chevron } from '../progression/RewardArt'
import { ChoiceQueue } from '../progression/ChoiceModals'
import { celebrateRewards, rewardItems } from '../progression/RewardCelebration'
import { RankedQueue, type MatchedOpponent } from './RankedQueue'
import { MatchFound } from './MatchFound'
import { RankedResult } from './RankedResult'
import { RankedLobby } from './RankedLobby'
import { RankPath } from './RankPath'
import { RankedTop } from './RankedTop'
import { RankedLog } from './RankedLog'

const TutorialGame = dynamic(() => import('@/components/tutorial/TutorialGame').then((m) => m.TutorialGame), { ssr: false })

type View = 'battle' | 'path' | 'top' | 'log'
type Flow = 'idle' | 'queue' | 'found' | 'playing' | 'confirm' | 'result'

type Deck = { id: string; name: string; faction: string | null; factionIcon: string | null; factionColor: string | null }


export function RankedClient() {
  const t = useT()
  const { desktop: D, vw, z } = useScreenUi()
  const [data, setData] = useState<RankedOverview | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [claiming, setClaiming] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [decks, setDecks] = useState<Deck[] | null>(null)
  const [myName, setMyName] = useState(t('battle.player'))
  const [factionIds, setFactionIds] = useState<Record<string, number>>({})
  const [view, setView] = useState<View>('battle')
  const [flow, setFlow] = useState<Flow>('idle')
  const [opp, setOpp] = useState<MatchedOpponent | null>(null)
  const [result, setResult] = useState<(MatchReportResult & { won: boolean }) | null>(null)
  const [lastStats, setLastStats] = useState<PlayerMatchStats | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [leaders, setLeaders] = useState<TopRow[] | null>(null)
  const [deckSelOpen, setDeckSelOpen] = useState(false)
  const [covers, setCovers] = useState<Record<number, string>>({})
  const router = useRouter()
  const matchIdRef = useRef<string>('')
  const confirmRef = useRef(0)
  useEffect(() => () => { confirmRef.current = -1 }, [])

  const load = useCallback(async () => {
    await settleRanked()
    const r = await getRankedOverview()
    if ('error' in r) { setFailed(r.error); return }
    setFailed(null); setData(r)
    // Praėjusio sezono atlygiai, kuriuos serveris ką tik išdavė pats
    if (r.settled.rewards.length) celebrateRewards({ kicker: t('ranked.v2.settledKicker'), title: t('ranked.v2.settledTitle'), titleAccent: t('ranked.v2.settledAccent'), items: rewardItems(r.settled.rewards) })
    void getRankedTop('all').then((x) => setLeaders(x?.rows.slice(0, 3) ?? []))
  // eslint-disable-next-line react-hooks/exhaustive-deps -- kalbos pakeitimas reitingo neperkrauna
  }, [])
  // Formato perjungimas (ŽMK ⇄ Klasika): Klasika turi atskirą sezoną, rangą ir topą.
  const fmt = useBattleFormat()
  useEffect(() => { setData(null); setLeaders(null); void load() }, [fmt, load])

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) supabase.from('profiles').select('display_name, username').eq('id', user.id).maybeSingle()
        .then(({ data }) => { const d = data as { display_name: string | null; username: string | null } | null; if (d) setMyName(d.display_name ?? d.username ?? t('battle.player')) })
    })
    getRankedDecks().then(setDecks)
    getFactionIdMap().then(setFactionIds)
    void useActiveDeck.getState().refresh()
    // aktyvi nugarėlė + avataras parsiunčiami PRIEŠ kovą (audit Part 6)
    void useCosmetics.getState().refresh().then(() => preloadActiveCosmetics())
    getStarterDecks().then((sd) => {
      const m: Record<number, string> = {}
      for (const st of sd ?? []) if (st.factionId != null && st.imageUrl) m[st.factionId] = st.imageUrl
      setCovers(m)
    })
    // „Lazy cron": jei reikia (≥11 val.), paleidžia botų tarpusavio kovas (K/D gyvas be pg_cron)
    createClient().rpc('rvn_maybe_simulate_bot_matches').then(() => {}, () => {})
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tik atidarius
  }, [])

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2400); return () => clearTimeout(t) }, [toast])

  const adState = useActiveDeck()
  const globalDeck = activeDeckOf(adState)
  const globalOk = deckValidity(globalDeck).valid
  // KOVOS kaladė išvedama TIESIOGIAI iš globalios aktyvios (ne per selDeck state —
  // locked_deck_id/auto-select efektai lenktyniaudavo ir perrašydavo pasirinkimą!)
  const rankedEligible = !!globalDeck && globalOk && !!decks?.some((d) => d.id === globalDeck.id)
  const battleDeck = rankedEligible ? (decks?.find((d) => d.id === globalDeck!.id) ?? null) : null
  const selDeckObj = battleDeck

  const [queueNote, setQueueNote] = useState<string | null>(null)
  const startQueue = async (note: string | null = null) => {
    setQueueNote(note)
    if (!battleDeck) { setToast(t('ranked.deckInvalidChange')); return }
    playUiClick()
    await lockDeck(battleDeck.id)
    matchIdRef.current = `rm-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    setFlow('queue')
  }

  const opponentFactionId = (o: MatchedOpponent): number | null => {
    if (o.factionSlug && factionIds[o.factionSlug] != null) return factionIds[o.factionSlug]
    const vals = Object.values(factionIds)
    return vals.length ? vals[Math.floor(Math.random() * vals.length)] : null
  }

  const handleResult = async (r: { result: 'win' | 'loss'; turns: number; stats: PlayerMatchStats }) => {
    if (!opp) return
    setLastStats(r.stats)
    const input: ReportMatchInput = {
      opponentKind: opp.kind, opponentId: opp.id, opponentName: opp.name, opponentRankStep: opp.rankStep,
      result: r.result, playerFaction: selDeckObj?.faction ?? null, opponentFaction: opp.faction,
      durationSeconds: r.turns * 30, turnsPlayed: r.turns, stats: r.stats, clientMatchId: opp.net?.matchId ?? matchIdRef.current,
    }
    // Fair ekonomika: ranked kova visada duoda aukso (80 pergalė / 25 pralaimėjimas).
    // QA #5: atlygis NEBE tylus — flat auksą sumuojam į goldGained, kad rezultato
    // ekrano chip'ai rodytų visą gautą sumą (flat + RPC bonusas už naują rangą).
    const flatGold = r.result === 'win' ? RANKED_WIN_REWARD : RANKED_LOSS_REWARD
    void awardGold(r.result === 'win' ? 'ranked_win' : 'ranked_loss', flatGold)
    let res = await reportMatch(input)
    // 939: prieš žmogų rezultatas galioja, kai jį patvirtina ir varžovas (arba serveris nustato, kad jis pabėgo)
    if ('status' in res && res.status === 'pending') {
      const token = ++confirmRef.current
      const until = Date.now() + 120_000
      setFlow('confirm')
      while ('status' in res && res.status === 'pending' && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 3000))
        if (confirmRef.current !== token) return               // žaidėjas nebelaukė – serveris užbaigs pats
        const next = await reportMatch(input)
        if (confirmRef.current !== token) return
        if (!('error' in next)) res = next
      }
    }
    if ('status' in res) { setToast(t(`ranked.confirm.${(res as ReportStatus).status}`)); setFlow('idle'); await load(); return }
    if ('error' in res) { setToast(t('ranked.reportFailed', { msg: res.error })); setFlow('idle'); await load(); return }
    setResult({ ...res, goldGained: res.goldGained + flatGold, won: r.result === 'win' })
    setFlow('result')
    await load()
  }

  // ── Srauto overlay'ai ──────────────────────────────────────────────────────
  if (flow === 'queue') {
    return <RankedQueue deckId={battleDeck?.id ?? ''} note={queueNote} onCancel={() => setFlow('idle')}
      onMatch={(o) => { setOpp(o); setFlow('found') }} />
  }
  if (flow === 'found' && opp) {
    return <MatchFound me={{ name: myName, rankStep: data?.me.rankStep ?? 0 }}
      opponent={{ name: opp.name, avatar: opp.avatar, faction: opp.faction, rankStep: opp.rankStep }}
      onReady={() => setFlow('playing')} />
  }
  if (flow === 'playing' && opp && selDeckObj) {
    // Realus žaidėjas → realtime PvP sync (net); botas → praktika prieš AI su strategija.
    if (opp.net) {
      return (
        <TutorialGame
          deckId={selDeckObj.id}
          deckName={selDeckObj.name}
          ranked
          format={fmt}
          net={opp.net}
          opponentDeckId={opp.opponentDeckId ?? null}
          opponentName={opp.name}
          onRankedResult={handleResult}
          onNoShow={() => { void startQueue(t('ranked.confirm.noShow')) }}
          onClose={() => { if (flow === 'playing') { setFlow('idle'); load() } }}
        />
      )
    }
    return (
      <TutorialGame
        deckId={selDeckObj.id}
        deckName={selDeckObj.name}
        ranked
        format={fmt}
        practice
        opponentFaction={opponentFactionId(opp)}
        opponentName={opp.name}
        difficulty={opp.difficulty}
        aiStrategy={opp.kind === 'bot' && opp.id ? (() => { const b = RANKED_BOT_BY_SLUG.get(opp.id!); return b ? strategyWeights(b) : undefined })() : undefined}
        botChat={opp.kind === 'bot' ? { name: opp.name } : undefined}
        opponentAvatar={opp.avatar}
        onRankedResult={handleResult}
        onClose={() => { if (flow === 'playing') { setFlow('idle'); load() } }}
      />
    )
  }
  if (flow === 'confirm') {
    return (
      <div className="ravenof-body fixed inset-0 z-[160] flex items-center justify-center p-4" data-testid="ranked-confirm" style={{ background: 'radial-gradient(120% 100% at 50% 45%, #100c14 0%, #07060A 70%)' }}>
        <div role="status" className="w-[min(420px,94vw)] px-6 py-8 text-center" style={{ background: 'var(--ravenof-bg-surface)', border: '1px solid var(--ravenof-border-strong)' }}>
          <span className="ravenof-spinner" style={{ width: 48, height: 48, display: 'inline-block' }} />
          <p style={{ font: '700 16px var(--ravenof-font-display)', color: 'var(--ravenof-text-primary)', margin: '18px 0 6px' }}>{t('ranked.confirm.title')}</p>
          <p style={{ font: '400 14px/1.5 var(--ravenof-font-body)', color: 'var(--ravenof-text-secondary)', margin: '0 0 20px' }}>{t('ranked.confirm.body')}</p>
          <button type="button" className="ravenof-btn ravenof-btn-secondary mx-auto" style={{ minHeight: 44, minWidth: 160 }} onClick={() => { playUiClick(); confirmRef.current++; setToast(t('ranked.confirm.pending')); setFlow('idle'); void load() }}>{t('ranked.confirm.leave')}</button>
        </div>
      </div>
    )
  }
  if (flow === 'result' && result) {
    return (
      <RankedResult result={result} opponentName={opp?.name ?? ''} stats={lastStats ?? {
        creaturesKilled: 0, creaturesLost: 0, championsKilled: 0, championsLost: 0, totalKills: 0, totalDeaths: 0,
        damageDealtToEnemyPlayer: 0, damageTaken: 0, cardsPlayed: 0, spellsPlayed: 0, effectsTriggered: 0,
      }}
        onAgain={() => { setResult(null); startQueue() }}
        onHome={() => { setResult(null); setFlow('idle'); setView('battle') }}
        onLeaderboard={() => { setResult(null); setFlow('idle'); setView('top') }}
        onRewards={() => { setResult(null); setFlow('idle'); setView('path') }}
      />
    )
  }

  // ── Ekranas (921): viena juosta su skirtukais + lobby / kelias / topas / istorija ──
  const claim = async (key: string) => {
    if (claiming) return
    setClaiming(true); playUiClick()
    const r = await claimRankedReward(key)
    setClaiming(false)
    if ('error' in r) { setToast(t('ranked.v2.claimFailed')); return }
    playRanked('ranked_reward_claim')
    setData(r.snapshot)
    if (r.snapshot.pendingChoices.length) setChoosing(true)
    void useAccount.getState().refresh({ force: true })
    if (r.grantedRewards.some((g) => g.type === 'card_finish_kit')) void useCardFinishStore.getState().load(true)
    if (r.grantedRewards.length) celebrateRewards({ kicker: t('ranked.title'), title: t('rewards.celebrate.claimed'), titleAccent: t('rewards.celebrate.claimedAccent'), items: rewardItems(r.grantedRewards) })
  }
  const go = (v: View) => { playUiClick(); setView(v) }
  const claimables = data?.nodes.filter((n) => n.claimable).length ?? 0

  return (
    <div className="rvn-prog-in" data-testid="ranked-screen" style={{ zoom: z, height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', background: screenBg, color: C.bone, paddingLeft: D ? undefined : 'env(safe-area-inset-left, 0px)' }}>
      <div style={barStyle(D)}>
        <button type="button" onClick={() => { playUiClick(); if (view !== 'battle') setView('battle'); else router.push('/digital') }} aria-label={t('ranked.backHome')} style={{ ...boxBtn, flex: 'none', width: D ? 46 : 40, height: D ? 46 : 40 }}><Chevron dir="l" /></button>
        {D && vw >= 1280 && <h1 style={{ margin: 0, flex: 'none', font: `700 22px/1.2 ${DISPLAY}` }}>{t('ranked.title')}</h1>}
        <nav aria-label={t('ranked.title')} style={{ display: 'flex', flex: 'none' }}>
          {(['battle', 'path', 'top', 'log'] as const).map((v) => {
            const on = view === v
            return (
              <button key={v} type="button" data-testid={`ranked-tab-${v}`} aria-pressed={on} onClick={() => go(v)} style={{ ...boxBtn, position: 'relative', zIndex: on ? 1 : 0, height: D ? 46 : 40, marginLeft: -1, padding: D ? '0 18px' : '0 12px', background: on ? '#2b3042' : '#10131f', borderColor: on ? '#cfeaff' : '#40465e', font: `700 ${D ? 16 : 13}px ${BODY}`, whiteSpace: 'nowrap' }}>
                {t(`ranked.v2.tab.${v}`)}
                {v === 'path' && claimables > 0 && <span aria-hidden style={{ position: 'absolute', right: 4, top: 4, width: 9, height: 9, borderRadius: '50%', background: C.goldHi }} />}
              </button>
            )
          })}
        </nav>
        <div style={{ flex: 1 }} />
        {D && vw >= 1280 && data && <span style={{ font: `400 16px ${BODY}`, color: NOTE, whiteSpace: 'nowrap' }}>{t('ranked.v2.record', { w: data.me.wins, l: data.me.losses })}{data.me.winStreak > 1 ? ` · ${t('ranked.v2.streakNow', { n: data.me.winStreak })}` : ''}</span>}
        <FormatSwitch variant="chip" />
      </div>
      <NoviceRankedNotice />

      {!data ? (failed
        ? <ErrorState title={t('progression.common.errorTitle')} body={t('progression.common.errorBody')} retryLabel={t('progression.common.retry')} onRetry={() => void load()}
            hint={isMissingRpc(failed) ? t('progression.common.migrationsMissing') : null} detail={failed} />
        : <LoadingState label={t('ranked.v2.loading')} />)
        : view === 'battle' ? (
          <RankedLobby data={data} leaders={leaders} deckLoading={!adState.loaded} noDecks={decks?.length === 0}
            deck={globalDeck ? { name: globalDeck.name, faction: globalDeck.faction, color: globalDeck.factionColor, cards: globalDeck.cardCount, cover: globalDeck.factionId != null ? covers[globalDeck.factionId] ?? null : null,
              ok: !!battleDeck || decks === null, problem: !globalOk ? deckValidity(globalDeck).reason ?? null : t('ranked.deckNotEligible') } : null}
            onDeck={() => setDeckSelOpen(true)} onCreateDeck={() => { playUiClick(); router.push('/digital/decks?tab=builder') }} onPlay={() => void startQueue()} onPath={() => go('path')} onTop={() => go('top')} />
        ) : view === 'path' ? <RankPath key={data.season.id} data={data} busy={claiming} onClaim={(k) => void claim(k)} onChoose={() => { playUiClick(); setChoosing(true) }} />
        : view === 'top' ? <RankedTop key={fmt} data={data} /> : <RankedLog key={fmt} />}

      {deckSelOpen && <ActiveDeckSelectorModal onClose={() => setDeckSelOpen(false)} />}
      {data && choosing && <ChoiceQueue choices={data.pendingChoices} onResolved={() => void load()} onClose={() => setChoosing(false)} />}
      {toast && <div role="status" style={{ position: 'fixed', left: '50%', bottom: 24, transform: 'translateX(-50%)', zIndex: 180, padding: '12px 20px', background: '#0b0d16', border: `1px solid ${C.gold}`, color: C.goldHi, font: `700 15px ${BODY}` }}>{toast}</div>}
    </div>
  )
}
