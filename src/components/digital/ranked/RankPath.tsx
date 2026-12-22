'use client'
// ── Rangų kelias (921): progresas ir atlygiai viename ───────────────────────
//  10 puslapių po 5 rangus, kaip sezono pasas. Penktas langelis – didelis atlygis ir saugi riba.
//  Viskas iš rvn_get_ranked_overview(): UI neskaičiuoja nei sumų, nei ar galima atsiimti.
import { useState, type CSSProperties } from 'react'
import { Check, ShieldCheck } from 'lucide-react'
import { useT } from '@/lib/i18n/react'
import { playUiClick } from '@/lib/ui-sound'
import type { RankedOverview, RankNode } from '@/lib/ranked/client'
import { rankDisplay, rankNumberFromStep } from '@/lib/ranked/rank'
import type { RewardDefinition } from '@/lib/progression'
import { BODY, C, DISPLAY, RewardIcon } from '../progression/kit'
import { boxBtn, DIM, DONE, goldBtn, ICE, ICE_BG, ICE_LINE, NOTE, READY_BG, TILE_BG, TILE_LINE } from '../progression/screenStyle'
import { Chevron, RewardArt, useRewardText } from '../progression/RewardArt'
import { RankArt } from '../profile/RankArt'
import { useScreenUi } from '../ui/useDesktopUi'

const PER_PAGE = 5

/** Sezono pabaigos atlygiai: pagal geriausią rangą ir pagal vietą tope. */
export function SeasonEnd({ data, columns = false }: { data: RankedOverview; columns?: boolean }) {
  const t = useT()
  const { desktop: D, vh } = useScreenUi()
  const { nameOf } = useRewardText()
  const e = data.seasonEnd, me = data.me, games = me.wins + me.losses
  const mine = [...e.leagues].reverse().find((l) => me.bestRankStep >= l.min_step)
  const row = (key: string, label: string, rewards: RewardDefinition[], on: boolean) => (
    <div key={key} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: D && vh >= 800 ? 40 : 34, padding: '2px 10px', background: on ? 'rgba(159,208,245,.14)' : TILE_BG, border: `1px solid ${on ? ICE : TILE_LINE}` }}>
      <span style={{ flex: 1, minWidth: 0, font: `700 ${D ? 15 : 13}px/1.15 ${BODY}`, color: on ? '#cfeaff' : C.bone, whiteSpace: 'nowrap' }}>{label}</span>
      {rewards.map((r, i) => (
        <span key={i} title={nameOf(r)} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, font: `700 ${D ? 14 : 12}px ${BODY}` }}>
          {r.type === 'card_finish_kit' ? <RewardArt reward={r} height={D && vh >= 800 ? 34 : 28} face={null} /> : <RewardIcon reward={r} size={D ? 22 : 18} />}{'amount' in r ? r.amount : null}
        </span>
      ))}
    </div>
  )
  const range = (i: number) => {
    const a = rankNumberFromStep(e.leagues[i].min_step), next = e.leagues[i + 1]
    const b = next ? rankNumberFromStep(next.min_step - 1) : a
    return a === b ? t('ranked.v2.rankN', { n: a }) : t('ranked.v2.rankRange', { a, b })
  }
  const head: CSSProperties = { margin: 0, font: `700 ${D ? 15 : 13}px ${BODY}`, color: ICE }
  const inTop = (x: { from: number; to: number }) => me.position != null && me.position >= x.from && me.position <= x.to
  return (
    <div style={{ display: 'grid', gridTemplateColumns: columns ? '1fr 1fr' : '1fr', gap: columns ? 16 : 10, alignContent: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <h3 style={head}>{t('ranked.v2.endBest')}</h3>
        {e.leagues.map((l, i) => row(`l${i}`, range(i), l.rewards, l === mine))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <h3 style={head}>{t('ranked.v2.endTop')}</h3>
        {e.top.map((x) => row(`t${x.from}`, x.from === x.to ? t('ranked.v2.place', { a: x.from }) : t('ranked.v2.places', { a: x.from, b: x.to }), x.rewards, inTop(x)))}
        <p style={{ margin: '4px 0 0', font: `400 ${D ? 14 : 12}px/1.35 ${BODY}`, color: games < e.min_games ? C.goldHi : NOTE }}>{t('ranked.v2.endGames', { min: e.min_games, n: games })}</p>
        <p style={{ margin: 0, font: `400 ${D ? 14 : 12}px/1.35 ${BODY}`, color: NOTE }}>{t('ranked.v2.endReset', { n: rankNumberFromStep(me.resetStep) })}</p>
      </div>
    </div>
  )
}

export function RankPath({ data, busy, onClaim, onChoose }: { data: RankedOverview; busy: boolean; onClaim: (key: string) => void; onChoose: () => void }) {
  const t = useT()
  const { desktop: D, vw, vh } = useScreenUi()
  const side = D && vw >= 1280, roomy = vh >= 700
  const { nameOf } = useRewardText()
  const [endOpen, setEndOpen] = useState(false)
  const nextIdx = data.nodes.findIndex((n) => n.step > data.me.rankStep)
  const [page, setPage] = useState(() => {
    const c = data.nodes.findIndex((n) => n.claimable)
    return Math.floor((c >= 0 ? c : nextIdx < 0 ? data.nodes.length - 1 : nextIdx) / PER_PAGE)
  })
  const pages = Math.ceil(data.nodes.length / PER_PAGE)
  const view = data.nodes.slice(page * PER_PAGE, page * PER_PAGE + PER_PAGE)
  const total = data.nodes.filter((n) => n.claimable).length
  const go = (n: number) => { playUiClick(); setPage(Math.max(0, Math.min(pages - 1, n))) }
  const label = (i: number) => {
    const s = data.nodes.slice(i * PER_PAGE, i * PER_PAGE + PER_PAGE)
    return `${s[0].rank}–${s[s.length - 1].rank}`
  }

  const tile = (n: RankNode) => {
    const big = n.rewards.length > 0, last = n === view[view.length - 1]
    const next = data.nodes[nextIdx] === n
    const done = big ? n.claimed : n.reached
    const peak = n.medal === 'gold'
    const d = rankDisplay(n.step)
    const badge = D ? Math.min(last ? 210 : 165, Math.round((vh - 440) * (last ? 0.5 : 0.4)), Math.round(vw * (last ? 0.13 : 0.1))) : last ? 88 : 78
    const art = D ? (roomy ? Math.min(100, Math.round((vh - 440) * 0.24)) : 48) : 38
    const status = n.claimable ? t('ranked.v2.claim') : big && n.claimed ? t('ranked.v2.claimed') : big && n.reached ? t('ranked.v2.playFirst') : n.reached ? t('ranked.v2.got') : next ? t('ranked.v2.now') : big ? t('ranked.v2.locked') : t('ranked.v2.auto')
    const Tag = n.claimable ? 'button' : 'div'
    return (
      <Tag key={n.index} {...(n.claimable ? { type: 'button' as const, disabled: busy, onClick: () => n.key && onClaim(n.key) } : {})} data-node={n.index}
        data-state={n.claimable ? 'claimable' : done ? 'done' : next ? 'next' : 'locked'}
        style={{
          position: 'relative', minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'space-between', gap: D ? 6 : 2,
          padding: D ? '12px 10px' : '6px 5px', textAlign: 'center', color: C.bone, cursor: n.claimable ? 'pointer' : undefined,
          background: n.claimable ? READY_BG : last ? ICE_BG : TILE_BG, border: n.claimable ? `2px solid ${C.goldHi}` : `1px solid ${next ? '#C6A14F' : last ? ICE_LINE : TILE_LINE}`,
        }}>
        <span style={{ alignSelf: 'stretch', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
          <span style={{ font: `800 ${D ? 22 : 15}px/1 ${DISPLAY}`, color: next || n.claimable ? C.goldHi : done ? DONE : last ? ICE : NOTE }}>{n.rank}</span>
          {done ? <Check size={D ? 20 : 15} color={DONE} aria-hidden />
            : n.safe && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, font: `700 ${D ? 14 : 12}px/1 ${BODY}`, color: ICE }}><ShieldCheck size={D ? 17 : 13} aria-hidden />{t('ranked.v2.safe')}</span>}
        </span>
        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: D ? 4 : 0, opacity: n.reached ? 1 : 0.8 }}>
          <RankArt rank={n.rank} tier={n.medal} size={badge} />
          <span className="rvn-clamp2" style={{ font: `700 ${D ? 17 : 13}px/1.15 ${DISPLAY}` }}>{peak ? t('ranked.v2.goldPeak') : d.name}</span>
        </span>
        <span style={{ maxWidth: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: D ? 5 : 1 }}>
          <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: D ? 8 : 4, minHeight: big ? art : undefined, opacity: done ? 0.55 : 1 }}>
            {big ? n.rewards.slice(0, 3).map((r, i) => (r.type === 'card_finish_kit' ? <RewardArt key={i} reward={r} height={art} face={null} /> : <RewardIcon key={i} reward={r} size={Math.round(art * (r.type === 'silver' || r.type === 'essence' ? 0.62 : 0.95))} />))
              : <RewardIcon reward={{ type: 'silver', amount: n.silver }} size={D ? 34 : 22} />}
          </span>
          <span className="rvn-clamp2" style={{ font: `700 ${D ? 15 : 12}px/1.15 ${BODY}` }}>{big ? n.rewards.map(nameOf).join(' · ') : t('ranked.v2.silver', { n: n.silver })}</span>
          <span style={{ font: `700 ${D ? 15 : 12}px/1.1 ${BODY}`, color: n.claimable || next ? C.goldHi : done ? DONE : DIM }}>{status}</span>
        </span>
      </Tag>
    )
  }

  const waiting = data.pendingChoices.length
  const claimBtn = !total && waiting > 0 ? (
    <button type="button" data-testid="ranked-choose" onClick={onChoose} style={{ ...goldBtn, flex: 'none', height: D ? 46 : 40, padding: D ? '0 20px' : '0 12px', fontSize: D ? 14 : 12, whiteSpace: 'nowrap' }}>{t('profile.level.pendingCta', { count: waiting })}</button>
  ) : !total ? null : (
    <button type="button" data-testid="ranked-claim-all" disabled={busy} onClick={() => onClaim('*')} style={{ ...goldBtn, flex: 'none', height: D ? 46 : 40, padding: D ? '0 20px' : '0 12px', fontSize: D ? 14 : 12, whiteSpace: 'nowrap' }}>
      {t('ranked.v2.claimAll', { n: total })}
    </button>
  )
  const arrow = (dir: 'l' | 'r', off: boolean) => <button type="button" onClick={() => go(page + (dir === 'l' ? -1 : 1))} disabled={off} aria-label={t(dir === 'l' ? 'ranked.v2.prev' : 'ranked.v2.next')} style={{ ...boxBtn, width: D ? 46 : 40, height: D ? 46 : 40, opacity: off ? 0.4 : 1 }}><Chevron dir={dir} /></button>

  return (
    <div data-testid="rank-path" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      <div style={{ flex: 1, minHeight: 0, display: 'flex', gap: 20, padding: D ? '14px 20px 12px' : '7px 12px 6px' }}>
        {side && (
          <aside style={{ flex: 'none', width: 330, minHeight: 0, border: `1px solid ${ICE_LINE}`, background: 'rgba(11,17,32,.94)', padding: '14px 16px', overflowY: 'auto' }} className="rvn-prog-scroll">
            <h2 style={{ margin: '0 0 10px', font: `700 20px/1.2 ${DISPLAY}` }}>{t('ranked.v2.endTitle')}</h2>
            <SeasonEnd data={data} />
          </aside>
        )}
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: D ? 10 : 6 }}>
          <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8 }}>
            <h2 style={{ margin: 0, flex: 1, minWidth: 0, font: `700 ${D ? 19 : 14}px ${DISPLAY}`, whiteSpace: 'nowrap' }}>{t('ranked.v2.page', { a: view[0].rank, b: view[view.length - 1].rank })}</h2>
            {!side && <button type="button" onClick={() => { playUiClick(); setEndOpen(true) }} style={{ ...boxBtn, height: D ? 46 : 40, padding: '0 12px', font: `700 ${D ? 15 : 12}px ${BODY}`, color: '#cfeaff' }}>{t('ranked.v2.endOpen')}</button>}
            {claimBtn}{arrow('l', page === 0)}{arrow('r', page === pages - 1)}
          </div>
          <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr)) minmax(0, 1.4fr)', gap: D ? 12 : 7 }}>{view.map(tile)}</div>
        </div>
      </div>
      <div style={{ flex: 'none', display: 'grid', gridTemplateColumns: `repeat(${pages}, minmax(0, 1fr))`, gap: D ? 6 : 4, padding: D ? '0 20px 12px' : '0 12px 6px' }}>
        {Array.from({ length: pages }, (_, i) => {
          const s = data.nodes.slice(i * PER_PAGE, i * PER_PAGE + PER_PAGE), on = i === page
          return (
            <button key={i} type="button" onClick={() => go(i)} aria-pressed={on} style={{ position: 'relative', minWidth: 0, height: D ? 48 : 36, cursor: 'pointer', color: C.bone, background: on ? '#2b3042' : TILE_BG, border: `1px solid ${on ? '#cfeaff' : TILE_LINE}`, font: `700 ${D ? 15 : 12}px ${DISPLAY}`, whiteSpace: 'nowrap', padding: 0 }}>
              {label(i)}
              {s.some((n) => n.claimable) && <span aria-hidden style={{ position: 'absolute', right: D ? 6 : 3, top: D ? 6 : 3, width: D ? 10 : 7, height: D ? 10 : 7, borderRadius: '50%', background: C.goldHi }} />}
              <span aria-hidden style={{ position: 'absolute', left: 0, bottom: 0, height: D ? 4 : 3, background: C.gold, width: `${(s.filter((n) => n.reached).length / s.length) * 100}%` }} />
            </button>
          )
        })}
      </div>

      {endOpen && !side && (
        <div role="dialog" aria-modal="true" aria-label={t('ranked.v2.endTitle')} className="rvn-prog-in" style={{ position: 'absolute', inset: 0, zIndex: 30, background: '#0a0c15', padding: D ? 24 : '8px 14px', overflowY: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: D ? 14 : 6 }}>
            <h2 style={{ margin: 0, font: `700 ${D ? 24 : 16}px ${DISPLAY}` }}>{t('ranked.v2.endTitle')}</h2>
            <button type="button" onClick={() => { playUiClick(); setEndOpen(false) }} aria-label={t('progression.season.close')} style={{ ...boxBtn, width: 42, height: 42, fontSize: 18 }}>✕</button>
          </div>
          <SeasonEnd data={data} columns />
        </div>
      )}
    </div>
  )
}
