'use client'

// ── Kovos žurnalas v2 — vienas komponentas trims vietoms ─────────────────────
// Peržiūra: ravenof-log-preview.html · planas: KOVOS-ZURNALAS-V2-PLANAS.md
//   mode='panel'  – desktop šoninis skydelis (~215 px)
//   mode='drawer' – mobilus platus drawer (~340 px)
//   mode='strip'  – mobilus rail'o strip (paskutiniai 3 veiksmai, be teksto)
// 1 kortelė = 1 veiksmas (groupLog). Rezultatai – žetonai, ŽMK – žymė ant žalos
// (VISADA, ir „+0"), ėjimas – lipnus skirtukas su auksu/traukimais. Bakstelėjus
// kortelę – išsiskleidžia senieji pilni sakiniai (eventText) – nieko neprarandama.
// Filtras „Svarbu" (numatytas) slepia veiksmus be efekto (paprastas iškvietimas).

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { TutCard, GameEvent, Side } from '@/lib/tutorial/engine'
import { STATUS_META, type TutStatus } from '@/lib/tutorial/engine'
import { eventText } from '@/lib/tutorial/logText'
import { groupLog, lastActions, type LogHit, type LogKeyword, type LogRef } from '@/lib/game/logGroups'
import { t as tCore, type TParams } from '@/lib/i18n/core'
import './battle-log.css'

export type LogFilter = 'all' | 'important'
type TFn = (key: string, params?: TParams) => string

export type BattleLogListProps = {
  log: GameEvent[]
  mode: 'panel' | 'drawer' | 'strip'
  t: TFn
  findCard: (name?: string) => TutCard | null
  onInspect: (card: TutCard) => void
  onHover?: (card: TutCard | null, x: number, y: number) => void
  /** Žaidėjo portretas (avataras) – atakoms į patį žaidėją. */
  faceOf?: (s: Side) => string | null
  filter: LogFilter
  onFilter?: (f: LogFilter) => void
  /** 2v2: seat'ų spalvos; 1v1 – you/ai. */
  sideOf?: (s: Side) => 'you' | 'ai'
  /** Kiek kortelių render'inti nuo galo (likusios – „Rodyti senesnius"). */
  limit?: number
  /** Strip'e: kiek veiksmų. */
  stripCount?: number
  onStripTap?: () => void
}

/** Pieštos statusų ikonos (tos pačios kaip ant kortų lentoje). */
const STATUS_IMG: Record<string, string> = {
  frozen: 'frozen', stunned: 'stunned', burning: 'burning', poisoned: 'poison', silenced: 'silenced', blessed: 'light',
  shield: 'shield_magic', stealth: 'stealth', taunt: 'taunt', sprint: 'sprint',
}
const KW_COLOR: Record<LogKeyword, string> = { battlecry: '#d9b45c', lastwish: '#b3a0dd', trigger: '#86b9cf', reaction: '#a99be0', curse: '#c08ad0' }
const img = (src: string, size: number) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img src={src} alt="" aria-hidden draggable={false} style={{ width: size, height: size, objectFit: 'contain', display: 'inline-block', verticalAlign: '-2px', flex: 'none' }} />
)
const Coin = () => img('/ravenof-ui/combat/currency/coin-gold.png', 14)
const signed = (v: number) => (v >= 0 ? '+' : '−') + Math.abs(v)

function zmkText(v: string): string {
  if (v === 'x2') return '×2'
  if (v === 'x0') return '×0'
  return tCore('battle.game.zmk') + ' ' + v.replace('-', '−')
}

function Hits({ hits, t, short }: { hits: LogHit[]; t: TFn; short?: boolean }) {
  if (hits.length === 0) return null
  const dead = hits.some((h) => h.t === 'death')   // žuvusiam likusios gyvybės nerodom
  return (
    <span className="rvn-log-hits">
      {hits.map((h, i) => {
        const v = h.value ?? 0
        if (h.t === 'dmg') return (
          <span key={i} className="rvn-hit" data-k={v === 0 ? 'zero' : 'dmg'}>
            {v === 0 ? '0' : '−' + v}
            {!short && h.zmk && <small>{zmkText(h.zmk)}</small>}
            {!short && !dead && (h.hpAfter ? <small>{h.hpAfter}</small> : h.left != null ? <small>{h.left} HP</small> : null)}
          </span>
        )
        if (h.t === 'heal') return <span key={i} className="rvn-hit" data-k="heal">+{v} HP</span>
        if (h.t === 'death') return <span key={i} className="rvn-hit" data-k="death">{t('battleLogShort.hit.death')}</span>
        if (h.t === 'block') return <span key={i} className="rvn-hit" data-k="status">{img('/icons/status/shield_magic.webp', 15)}{t('battleLogShort.hit.block')}</span>
        if (h.t === 'buff') return <span key={i} className="rvn-hit" data-k={v >= 0 ? 'buff' : 'debuff'}>{signed(v)}{h.label ? ' ' + h.label : ''}</span>
        if (h.t === 'gold') return <span key={i} className="rvn-hit" data-k="gold">{signed(v)} <Coin /></span>
        if (h.t === 'summon' || h.t === 'return') return <span key={i} className="rvn-hit" data-k="note">{t('battleLogShort.hit.' + h.t)}</span>
        if (h.t === 'status') {
          const id = h.statusId ?? ''
          const name = h.label ?? ((STATUS_META as Record<string, { name: string }>)[id as TutStatus]?.name ?? id)
          const off = h.statusEvt === 'remove' || h.statusEvt === 'destroy'
          return <span key={i} className="rvn-hit" data-k="status" data-off={off ? '' : undefined} title={name}>{STATUS_IMG[id] ? img(`/icons/status/${STATUS_IMG[id]}.webp`, 16) : name}</span>
        }
        return null
      })}
    </span>
  )
}

export function BattleLogList(p: BattleLogListProps) {
  const { log, mode, t, findCard, onInspect, onHover, faceOf, filter, onFilter, limit = 60, stripCount = 3 } = p
  const sideOf = p.sideOf ?? ((s: Side) => (s === 'you' || s === 'ally' ? 'you' : 'ai'))
  const actions = useMemo(() => groupLog(log), [log])
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())
  const [showAll, setShowAll] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const atBottomRef = useRef(true)
  const [unseen, setUnseen] = useState(0)
  const lastLenRef = useRef(0)
  const toggle = useCallback((k: number) => setExpanded((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n }), [])

  // ── auto-scroll tik kai žaidėjas apačioje; kitaip – „↓ N nauji" ──
  const onScroll = useCallback(() => {
    const el = scrollRef.current; if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24
    atBottomRef.current = atBottom
    if (atBottom) setUnseen(0)
  }, [])
  useEffect(() => {
    if (mode === 'strip') return
    const el = scrollRef.current; if (!el) return
    const added = actions.length - lastLenRef.current
    lastLenRef.current = actions.length
    if (atBottomRef.current) { el.scrollTop = el.scrollHeight }
    else if (added > 0) setUnseen((n) => n + added)
  }, [actions.length, mode, filter])
  const jumpDown = () => { const el = scrollRef.current; if (el) { el.scrollTop = el.scrollHeight; atBottomRef.current = true; setUnseen(0) } }

  // Miniatiūra rodo kortos PIEŠINĮ (iškarpa), ne visą kortą su neįskaitomu tekstu. Rėmelio spalva – kieno ji.
  const thumb = (r: LogRef, side: Side, w: number, dead?: boolean): ReactNode => {
    const h = Math.round(w * 1.15)
    if (r.player) {
      const face = faceOf?.(r.player)
      return (
        <span className="rvn-log-thumb" data-side={sideOf(r.player)} style={{ width: w, height: h }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {face && <img src={face} alt="" draggable={false} />}
        </span>
      )
    }
    const card = findCard(r.name)
    return (
      <span className="rvn-log-thumb" data-side={sideOf(r.side ?? side)} data-dead={dead ? '' : undefined} style={{ width: w, height: h, cursor: card ? 'pointer' : undefined }}
        onClick={card ? (e) => { e.stopPropagation(); onInspect(card) } : undefined}
        onMouseEnter={card && onHover ? (e) => onHover(card, e.clientX, e.clientY) : undefined}
        onMouseLeave={card && onHover ? () => onHover(null, 0, 0) : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {card?.image && <img className="rvn-log-art" src={card.image} alt="" draggable={false} />}
      </span>
    )
  }
  const nameOf = (r: LogRef) => r.player ? t(sideOf(r.player) === 'you' ? 'battleLogShort.youShort' : 'battleLogShort.foeShort') : (r.name ?? '?')
  const died = (hits: LogHit[]) => hits.some((h) => h.t === 'death')
  const isSrc = (x: LogRef, src?: LogRef) => !!src && !x.player && (src.uid && x.uid ? x.uid === src.uid : x.name === src.name)

  // ── STRIP ──
  if (mode === 'strip') {
    const last = lastActions(actions, stripCount, filter)
    return (
      <div className="rvn-log-strip" onClick={p.onStripTap}>
        {last.map((a) => {
          const tg = a.targets.find((x) => !isSrc(x, a.source))
          const hits = a.targets.flatMap((x) => x.hits).filter((h) => h.t === 'dmg' || h.t === 'heal').slice(0, 2)
          return (
            <div key={a.atLog} className="rvn-log-strip-row">
              {a.source?.name ? thumb(a.source, a.side, 21, a.kind === 'lastwish') : null}
              {tg && a.kind === 'attack' ? thumb(tg, a.side === 'you' ? 'ai' : 'you', 21, died(tg.hits)) : null}
              <Hits hits={hits} t={t} short />
            </div>
          )
        })}
      </div>
    )
  }

  // ── PANEL / DRAWER ──
  const visible = actions.filter((a) => a.kind === 'turn' || filter === 'all' || a.important)
  const start = showAll ? 0 : Math.max(0, visible.length - limit)
  const shown = visible.slice(start)

  return (
    <div className="rvn-side-body">
      {onFilter && (
        <div className="rvn-log-filter">
          {(['all', 'important'] as LogFilter[]).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => onFilter(f)}>{t('battleLogShort.filter.' + f)}</button>
          ))}
        </div>
      )}
      <div ref={scrollRef} onScroll={onScroll} className="rvn-log-scroll">
        {start > 0 && <button type="button" className="rvn-log-older" onClick={() => setShowAll(true)}>{t('battleLogShort.showOlder', { n: start })}</button>}
        {shown.length === 0 && <div className="rvn-log-empty">{t('battleLogShort.empty')}</div>}
        {shown.map((a) => {
          if (a.kind === 'turn' && a.turn) {
            const { n, side, gold, draws } = a.turn
            return (
              <div key={'t' + a.atLog} className="rvn-log-turn" data-side={sideOf(side)}>
                <span>{t('battleLogShort.turn', { n })} · {t(sideOf(side) === 'you' ? 'battleLogShort.you' : 'battleLogShort.foe')}</span>
                <small>{gold > 0 && <>+{gold} <Coin /></>}{draws > 0 && <>{gold > 0 ? ' · ' : ''}{t('battleLogShort.draws', { n: draws })}</>}</small>
              </div>
            )
          }
          const src = a.source?.name ? a.source : undefined
          const own = a.targets.filter((x) => isSrc(x, src)).flatMap((x) => x.hits)
          const rest = a.targets.filter((x) => !isSrc(x, src) && (a.kind === 'attack' || x.hits.length > 0))
          return (
            <div key={a.atLog} className="rvn-log-act" onClick={() => toggle(a.atLog)}>
              {src && thumb(src, a.side, 36, a.kind === 'lastwish' || died(own))}
              <div className="rvn-log-main">
                <div className="rvn-log-row" data-src="">
                  <span className="rvn-log-name">{src ? nameOf(src) : eventText(a.root, t)}</span>
                  {a.cost ? <span className="rvn-hit" data-k="gold">{a.cost} <Coin /></span> : null}
                  <Hits hits={own} t={t} />
                </div>
                {a.keyword && <span className="rvn-log-kw" style={{ color: KW_COLOR[a.keyword] }}>{t('battleLogShort.kw.' + a.keyword)}</span>}
                {rest.map((x, i) => (
                  <div key={i} className="rvn-log-row" data-target="">
                    {thumb(x, a.side === 'you' ? 'ai' : 'you', 22, died(x.hits))}
                    <span className="rvn-log-name">{nameOf(x)}</span>
                    <Hits hits={x.hits} t={t} />
                  </div>
                ))}
                {expanded.has(a.atLog) && (
                  <div className="rvn-log-more">{a.events.filter((e) => !!e.key || !!e.msg).map((e, i) => <p key={i}>{eventText(e, t)}</p>)}</div>
                )}
              </div>
            </div>
          )
        })}
      </div>
      {unseen > 0 && <button type="button" className="rvn-log-new" onClick={jumpDown}>{t('battleLogShort.newItems', { n: unseen })}</button>}
    </div>
  )
}
