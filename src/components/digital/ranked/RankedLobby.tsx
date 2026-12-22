'use client'
// ── Reitingo kovos pradžia (921): mano rangas · kaladė ir ŽAISTI · kitas atlygis ir topas ──
import type { CSSProperties, ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useT } from '@/lib/i18n/react'
import { playUiClick } from '@/lib/ui-sound'
import type { RankedOverview, TopRow } from '@/lib/ranked/client'
import { MEDAL_COLOR, rankDisplay, rankNumberFromStep, seasonTitle } from '@/lib/ranked/rank'
import { formatTimeLeft, seasonTimer } from '@/lib/ranked/season'
import { BODY, C, DISPLAY, ProgressBar } from '../progression/kit'
import { DIM, goldBtn, ICE, ICE_BG, ICE_LINE, NOTE, offBtn, READY_BG, TILE_BG, TILE_LINE } from '../progression/screenStyle'
import { RewardIcon } from '../progression/kit'
import { RewardArt, useRewardText } from '../progression/RewardArt'
import { RankArt } from '../profile/RankArt'
import { useScreenUi } from '../ui/useDesktopUi'
import { MedalPips } from './RankBadge'
import { TopAvatar } from './RankedTop'

export type LobbyDeck = { name: string; faction: string | null; color: string | null; cards: number; cover: string | null; ok: boolean; problem: string | null }

export function RankedLobby({ data, leaders, deck, deckLoading, noDecks, onDeck, onCreateDeck, onPlay, onPath, onTop }: {
  data: RankedOverview; leaders: TopRow[] | null; deck: LobbyDeck | null; deckLoading: boolean; noDecks: boolean
  onDeck: () => void; onCreateDeck: () => void; onPlay: () => void; onPath: () => void; onTop: () => void
}) {
  const t = useT()
  const { desktop: D, vh } = useScreenUi()
  const roomy = vh >= 700
  const { nameOf } = useRewardText()
  const { me, rules } = data
  const d = rankDisplay(me.rankStep)
  const floor = me.floorStep, atFloor = floor > 0
  const hot = me.winStreak + 1 >= rules.streakFrom && me.rankStep < rules.streakMaxStep
  const nextNode = data.nodes.find((n) => n.rewards.length > 0 && (n.claimable || !n.reached)) ?? null
  const ready = !!nextNode?.claimable
  const panel: CSSProperties = { minWidth: 0, minHeight: 0, overflow: 'hidden', border: `1px solid ${TILE_LINE}`, background: TILE_BG }
  const small = (s: ReactNode, color = NOTE) => <span style={{ font: `400 ${D ? 16 : 12}px/1.25 ${BODY}`, color }}>{s}</span>
  const rule = (label: string, val: string, on: boolean) => (
    <div style={{ minWidth: 0, padding: D ? '12px 8px' : '6px 4px', textAlign: 'center', background: on ? READY_BG : 'rgba(16,19,31,.92)', border: `1px solid ${on ? C.goldHi : TILE_LINE}` }}>
      <div style={{ font: `800 ${D ? 18 : 13}px/1.15 ${DISPLAY}`, color: on ? C.goldHi : C.bone }}>{val}</div>
      <div style={{ font: `400 ${D ? 14 : 12}px/1.15 ${BODY}`, color: NOTE, marginTop: 2 }}>{label}</div>
    </div>
  )
  const emblem = D ? (roomy ? Math.min(300, Math.round((vh - 420) * 0.72)) : 130) : Math.min(150, Math.round(vh * 0.37))

  return (
    <div data-testid="ranked-lobby" style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: D ? 'minmax(0,1.05fr) minmax(0,1.25fr) minmax(0,1.05fr)' : 'minmax(0,1.05fr) minmax(0,1.2fr) minmax(0,1.05fr)', gridTemplateRows: 'minmax(0,1fr)', gap: D ? 18 : 8, padding: D ? '18px 20px 20px' : '7px 12px 8px' }}>
      {/* ── Mano rangas ── */}
      <section style={{ ...panel, background: ICE_BG, borderColor: ICE_LINE, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: D ? 10 : 3, padding: D ? 18 : '6px 10px', textAlign: 'center' }}>
        <RankArt rank={d.rankNumber} tier={d.medalTier} size={emblem} />
        <div>
          <div data-testid="my-rank" style={{ font: `800 ${D ? 32 : 20}px/1.1 ${DISPLAY}`, color: C.goldHi }}>{t('ranked.v2.rankN', { n: d.rankNumber })}</div>
          <div style={{ font: `700 ${D ? 19 : 14}px/1.2 ${DISPLAY}` }}>{d.name}</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><MedalPips step={me.rankStep} size={D ? 14 : 10} /><span style={{ font: `700 ${D ? 16 : 12}px ${BODY}`, color: MEDAL_COLOR[d.medalTier] }}>{d.medal}</span></div>
        {small(d.isMax ? t('ranked.v2.top') : d.rankNumber === 1 ? t('ranked.v2.toGold') : t('ranked.v2.toRank', { rank: d.rankNumber - 1, count: d.stepsToNextNumber }), C.bone)}
        {me.lossCounter > 0 ? small(t('ranked.v2.lossOne'), '#f0b27a')
          : <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><ShieldCheck size={D ? 18 : 14} color={ICE} aria-hidden style={{ flex: 'none' }} />{small(atFloor ? t('ranked.v2.safeAt', { n: rankNumberFromStep(floor) }) : t('ranked.v2.safeNext', { n: 45 }), '#cfeaff')}</span>}
      </section>

      {/* ── Kaladė, taisyklės, ŽAISTI ── */}
      <section style={{ minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: D ? 12 : 6 }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ font: `700 ${D ? 22 : 14}px/1.2 ${DISPLAY}` }}>{seasonTitle(data.season.name)}</div>
          {small(t('ranked.v2.seasonLeft', { time: formatTimeLeft(seasonTimer(data.season.endsAt)) }), DIM)}
        </div>
        <button type="button" onClick={() => { playUiClick(); onDeck() }} data-testid="active-deck-summary" style={{ ...panel, flex: 1, position: 'relative', display: 'flex', alignItems: 'flex-end', padding: 0, textAlign: 'left', color: C.bone, cursor: 'pointer', borderColor: deck && !deck.ok ? '#b35a5a' : ICE_LINE }}>
          {deck?.cover && <span aria-hidden style={{ position: 'absolute', inset: 0, background: `url('${deck.cover}') 50% 22% / cover no-repeat` }} />}
          <span aria-hidden style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(10,12,21,.1) 30%, rgba(10,12,21,.95) 88%)' }} />
          <span style={{ position: 'relative', flex: 1, minWidth: 0, display: 'flex', alignItems: 'flex-end', gap: 10, padding: D ? 16 : '7px 10px' }}>
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="truncate" style={{ display: 'block', font: `700 ${D ? 22 : 15}px/1.2 ${DISPLAY}` }}>{deckLoading ? t('common.loading') : deck ? deck.name : t('ranked.v2.pickDeck')}</span>
              {deck && <span className="truncate" style={{ display: 'block', font: `400 ${D ? 16 : 12}px/1.25 ${BODY}`, color: deck.ok ? NOTE : '#f0a3a3' }}>{deck.ok ? `${deck.faction ?? ''} · ${t('decks.cardsShort', { count: deck.cards })}` : deck.problem}</span>}
            </span>
            <span style={{ flex: 'none', font: `700 ${D ? 15 : 12}px ${BODY}`, color: '#cfeaff', textDecoration: 'underline' }}>{t('ranked.v2.change')}</span>
          </span>
        </button>
        <div style={{ flex: 'none', display: 'grid', gridTemplateColumns: `repeat(${me.rankStep < rules.streakMaxStep ? 3 : 2}, minmax(0, 1fr))`, gap: D ? 8 : 5 }}>
          {rule(t('ranked.v2.winRule'), t('ranked.v2.winVal'), false)}
          {me.rankStep < rules.streakMaxStep && rule(t('ranked.v2.streakRule'), t('ranked.v2.streakVal'), hot)}
          {rule(t('ranked.v2.lossRule'), t('ranked.v2.lossVal'), false)}
        </div>
        {noDecks
          ? <button type="button" onClick={onCreateDeck} style={{ ...goldBtn, flex: 'none', height: D ? 68 : 48, fontSize: D ? 20 : 15 }}>{t('ranked.createDeck')}</button>
          : <button type="button" data-testid="ranked-play" onClick={onPlay} disabled={!deck?.ok} style={{ ...(deck?.ok ? goldBtn : offBtn), flex: 'none', height: D ? 68 : 48, fontSize: D ? 22 : 16 }}>{t('home.play')}</button>}
      </section>

      {/* ── Kitas atlygis ir topas ── */}
      <section style={{ minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: D ? 12 : 6 }}>
        {nextNode && (
          <button type="button" onClick={onPath} style={{ ...panel, flex: '1.15 1 0', cursor: 'pointer', color: C.bone, textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 4, padding: D ? 16 : '7px 10px', ...(ready ? { background: READY_BG, border: `2px solid ${C.goldHi}` } : null) }}>
            <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8, font: `700 ${D ? 17 : 13}px/1.15 ${DISPLAY}` }}>
              <span>{t('ranked.v2.nextReward')}</span><span style={{ color: ready ? C.goldHi : ICE }}>{t('ranked.v2.rankN', { n: nextNode.rank })}</span>
            </span>
            <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-evenly', gap: 8 }}>
              {nextNode.rewards.map((r, i) => (
                <span key={i} style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: D ? 6 : 1 }}>
                  {r.type === 'card_finish_kit' ? <RewardArt reward={r} height={D ? (roomy ? 104 : 62) : 42} face={null} /> : <RewardIcon reward={r} size={D ? (roomy ? 82 : 52) : 36} />}
                  <span style={{ font: `700 ${D ? 16 : 12}px/1.15 ${BODY}`, textAlign: 'center' }}>{nameOf(r)}</span>
                </span>
              ))}
            </span>
            {ready ? <span style={{ font: `700 ${D ? 16 : 13}px ${BODY}`, color: C.goldHi, textAlign: 'center' }}>{t('ranked.v2.claim')}</span>
              : <ProgressBar pct={Math.max(2, ((me.rankStep % 15) / 15) * 100)} height={D ? 8 : 5} />}
          </button>
        )}
        <button type="button" onClick={onTop} style={{ ...panel, flex: '1 1 0', cursor: 'pointer', color: C.bone, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: D ? 8 : 2, padding: D ? 16 : '6px 10px' }}>
          <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, font: `700 ${D ? 17 : 13}px/1.15 ${DISPLAY}` }}>
            <span>{t('ranked.v2.tab.top')}</span>{me.position != null && <span style={{ color: C.goldHi }}>{t('ranked.v2.myPlace', { n: me.position })}</span>}
          </span>
          <span style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-evenly' }}>
            {(leaders ?? []).slice(0, 3).map((l) => (
              <span key={l.id} style={{ display: 'flex', alignItems: 'center', gap: D ? 12 : 7 }}>
                <span style={{ flex: 'none', width: D ? 18 : 12, font: `800 ${D ? 18 : 13}px ${DISPLAY}`, color: [C.goldHi, '#c7d0db', '#d19a5e'][l.position - 1] }}>{l.position}</span>
                <TopAvatar row={l} size={D ? 36 : 22} />
                <span className="truncate" style={{ flex: 1, minWidth: 0, font: `700 ${D ? 17 : 13}px ${BODY}` }}>{l.name}</span>
                <span style={{ flex: 'none', font: `400 ${D ? 15 : 12}px ${BODY}`, color: NOTE }}>{t('ranked.v2.rankN', { n: rankNumberFromStep(l.rankStep) })}</span>
              </span>
            ))}
            {leaders?.length === 0 && small(t('ranked.leaderboardEmpty'))}
          </span>
        </button>
      </section>
    </div>
  )
}
