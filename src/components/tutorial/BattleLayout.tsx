'use client'
// ── Ravenof horizontal (landscape) combat layout ──
// F1 skeleton: gridas (kairė rail · lenta · dešinė pile'ai) + placeholder'iai naujom funkcijom
// (emote ratas, preview panelė, laikmačio žiedas). VISI render helper'iai lieka TutorialGame'e ir
// perduodami čia render-funkcijomis, kad state nereiktų kilnoti. Engine/state/FX nekeičiami.
import React, { useEffect, useRef, useState } from 'react'
import EmoteWheel from './EmoteWheel'
import type { GameState, Side, TutCard } from '@/lib/tutorial/engine'
import { useT } from '@/lib/i18n/react'

export interface BattleLayoutProps {
  game: GameState
  isTouch: boolean
  /** (871) Planšetės mastelis (1 = telefonas): didina krūveles, mygtukus, rezervus rankai. */
  k?: number
  myTurn: boolean
  lastMsg: string
  railPanel: React.CSSProperties
  // esami helper'iai (lieka TutorialGame'e):
  hpBar: (side: Side, scale?: number) => React.ReactNode
  goldBar: (side: Side) => React.ReactNode
  renderPile: (label: string, count: number, opts?: { tut?: string; faceUp?: boolean; cards?: TutCard[]; pileKey?: string; back?: 'plain' | 'curse' | 'zmk'; big?: boolean; w?: number }) => React.ReactNode
  renderUnitsRow: (side: Side, tut: string) => React.ReactNode
  renderArtifactRow: (side: Side) => React.ReactNode
  renderReactionRow: (side: Side) => React.ReactNode
  dFieldRow: () => React.ReactNode
  renderOppHand: (big?: boolean) => React.ReactNode
  renderHand: () => React.ReactNode
  renderLog: () => React.ReactNode
  renderLogStrip?: () => React.ReactNode
  renderEndTurn: () => React.ReactNode
  renderDiscardGold: () => React.ReactNode
  turnDeadline?: number | null
  renderEmoteBubble?: (side: Side) => React.ReactNode
  onEmote?: (text: string) => void
  /** 823: vardinės emocijos ratui; be jų – senas emoji ratas. */
  emotes?: { k: string; icon: string; label: string }[]
  emoteCdUntil?: number
  emoteMuted?: boolean
  onToggleEmoteMute?: () => void
  emoteMuteTitle?: string
}

// Kompaktiškas šoninis blokas su antrašte
function RailCard({ style, children, className, onClick, title }: { style: React.CSSProperties; children: React.ReactNode; className?: string; onClick?: () => void; title?: string }) {
  return <div className={'rounded-xl ' + (className ?? '')} style={style} onClick={onClick} title={title}>{children}</div>
}

// Ėjimo laikmačio žiedas aplink apvalų BAIGTI ĖJIMĄ (tik kai yra deadline: PvP/ranked; kitur null -> nerodom).
function TurnRing({ deadline, size = 92, total = 120000 }: { deadline?: number | null; size?: number; total?: number }) {
  const [frac, setFrac] = useState(1)
  useEffect(() => {
    if (deadline == null) { setFrac(1); return }
    const tick = () => setFrac(Math.max(0, Math.min(1, (deadline - Date.now()) / total)))
    tick()
    const iv = setInterval(tick, 250)
    return () => clearInterval(iv)
  }, [deadline, total])
  if (deadline == null) return null
  const r = size / 2 - 3
  const circ = 2 * Math.PI * r
  const danger = frac <= 20000 / total
  return (
    <svg width={size} height={size} className="absolute inset-0 pointer-events-none" style={{ transform: 'rotate(-90deg)', transformOrigin: 'center' }}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(0,0,0,0.4)" strokeWidth={3} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={danger ? '#ef4444' : '#f0b429'} strokeWidth={3} strokeLinecap="round"
        strokeDasharray={circ} strokeDashoffset={circ * (1 - frac)}
        style={{ transition: 'stroke-dashoffset 0.25s linear', filter: danger ? 'drop-shadow(0 0 5px rgba(239,68,68,0.8))' : 'drop-shadow(0 0 4px rgba(240,180,41,0.6))' }} />
    </svg>
  )
}

export default function BattleLayout(props: BattleLayoutProps) {
  const t = useT()
  const {
    game, myTurn, lastMsg, railPanel,
    hpBar, goldBar, renderPile, renderUnitsRow, renderArtifactRow, renderReactionRow,
    dFieldRow, renderOppHand, renderHand, renderLog, renderLogStrip, renderEndTurn, renderDiscardGold, onEmote, turnDeadline, renderEmoteBubble,
  } = props
  // Emocijų ratas: atidaromas arba iš kairės juostos mygtuko, arba bakstelėjus
  // SAVO avatarą (intuityvu) — nuo to priklauso, kurioje vietoje ratas išnyra.
  const [emoteOpen, setEmoteOpen] = useState<null | 'rail' | 'avatar'>(null)
  const avTapRef = useRef(0)
  const [logExpanded, setLogExpanded] = useState(false)
  const logTouchX = useRef<number | null>(null)
  const logScrollRef = useRef<HTMLDivElement>(null)
  // išskleidus (ir augant įrašams) — visada rodyti naujausius (apačioje)
  useEffect(() => {
    if (!logExpanded) return
    const el = logScrollRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [logExpanded, game?.log?.length])
  const EMOTES = ['👋', '😎', '🔥', '😂', '😅', '🤝']
  const k = props.k ?? 1
  const kk = Math.min(k, 1.5)            // šoninių juostų turinys: saikingiau, kad tilptų į juostos plotį
  const px = (n: number) => Math.round(n * k)
  // Krūvelės (3 eilėje) – ne platesnės nei dešinė juosta (16vw, žr. gridTemplateColumns)
  const railR = typeof window === 'undefined' ? 206 : Math.max(140, Math.min(window.innerWidth * 0.16, 206 * k))
  const pileW = k === 1 ? 40 : Math.max(40, Math.min(Math.round(40 * kk), Math.floor((railR - 14) / 3)))

  return (
    <div className="flex-1 min-h-0 w-full" style={{ maxWidth: 1600, margin: '0 auto' }}>
      <div
        style={{
          display: 'grid', height: '100%',
          gridTemplateColumns: `clamp(132px,17vw,${px(178)}px) minmax(0,1fr) clamp(140px,16vw,${px(206)}px)`,
          gridTemplateRows: 'minmax(0,1fr)',
          gap: 'clamp(4px,0.8vw,10px)',
          paddingTop: 'max(clamp(4px,1vw,10px), env(safe-area-inset-top))',
          paddingBottom: 'max(clamp(4px,1vw,10px), env(safe-area-inset-bottom))',
          paddingLeft: 'max(clamp(4px,1vw,10px), env(safe-area-inset-left))',
          paddingRight: 'max(clamp(4px,1vw,10px), env(safe-area-inset-right))',
          position: 'relative',
        }}>

        {/* ── KAIRĖ: emote + AI/tavo artefaktai/reakcijos + suskleidžiamas žurnalas ── */}
        <aside className="flex flex-col gap-1 min-h-0 overflow-hidden">
          <RailCard style={railPanel} className="shrink-0 flex items-center justify-between p-1">
            <button onClick={() => setEmoteOpen((v) => (v ? null : 'rail'))} title="Emote" className="combat-round-icon text-[15px]" style={{ filter: emoteOpen === 'rail' ? 'brightness(1.25)' : undefined }}>😊</button>
            <button onClick={() => setLogExpanded((v) => !v)} title={t('battle.layout.log')} className="combat-round-icon" style={{ filter: logExpanded ? 'brightness(1.25)' : undefined }}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/ravenof-ui/combat/icons/icon-log.png" alt="" /></button>
          </RailCard>
          {/* Priešo artefaktai + reakcijos */}
          <div className="shrink-0 flex flex-col items-center gap-0.5">{renderArtifactRow('ai')}{renderReactionRow('ai')}</div>
          {/* Žurnalas — strip (mini) arba pilnas; braukiama/spaudžiama */}
          <div style={railPanel} className="rounded-xl p-1 flex-1 min-h-0 flex flex-col overflow-hidden"
            onTouchStart={(e) => { logTouchX.current = e.touches[0].clientX }}
            onTouchEnd={(e) => { if (logTouchX.current == null) return; const dx = e.changedTouches[0].clientX - logTouchX.current; logTouchX.current = null; if (dx > 30) setLogExpanded(true); else if (dx < -30) setLogExpanded(false) }}>
            <div className="flex-1 min-h-0 overflow-y-auto flex flex-col items-center gap-1 cursor-pointer" onClick={() => setLogExpanded(true)}>{renderLogStrip?.()}</div>
          </div>
          {/* Tavo reakcijos + artefaktai */}
          <div className="shrink-0 flex flex-col items-center gap-0.5">{renderReactionRow('you')}{renderArtifactRow('you')}</div>
        </aside>

        {/* ── Mūšio žurnalo DRAWER (platus; tap bet kur šalia — susitraukia) ── */}
        {logExpanded && (
          <>
            <div className="absolute inset-0 z-[24]" style={{ background: 'rgba(4,3,8,0.35)' }} onClick={() => setLogExpanded(false)} />
            <div className="absolute left-0 top-0 bottom-0 z-[25] flex flex-col rounded-2xl overflow-hidden"
              style={{ width: 'min(340px, 44vw)', background: 'linear-gradient(160deg, rgba(17,13,26,0.98), rgba(8,6,12,0.99))', border: '1px solid rgba(240,180,41,0.4)', boxShadow: '10px 0 34px rgba(0,0,0,0.65)' }}
              onClick={(e) => e.stopPropagation()}
              onTouchStart={(e) => { logTouchX.current = e.touches[0].clientX }}
              onTouchEnd={(e) => { if (logTouchX.current == null) return; const dx = e.changedTouches[0].clientX - logTouchX.current; logTouchX.current = null; if (dx < -30) setLogExpanded(false) }}>
              <div className="shrink-0 flex items-center justify-between px-3 pt-2 pb-1.5" style={{ borderBottom: '1px solid rgba(240,180,41,0.2)' }}>
                <span className="text-[10px] uppercase tracking-widest font-bold" style={{ color: 'var(--gold)', fontFamily: 'var(--rvn-font-display)' }}>{t('battle.layout.log')}</span>
                <button onClick={() => setLogExpanded(false)} aria-label={t('battle.layout.close')} className="combat-round-icon" style={{ width: 28, height: 28 }}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/ravenof-ui/combat/icons/icon-close.png" alt="" style={{ width: 13, height: 13 }} /></button>
              </div>
              <div ref={logScrollRef} className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-1 px-2.5 py-2">{renderLog()}</div>
              <div className="shrink-0 px-3 pb-1.5 text-center" style={{ fontSize: 8.5, color: 'rgba(150,160,185,0.5)' }}>{t('battle.layout.logHint')}</div>
            </div>
          </>
        )}

        {/* ── CENTRAS: lenta ── */}
        <section data-fx-board className="min-h-0 rounded-2xl relative overflow-hidden">
          <div aria-hidden style={{ position: 'absolute', inset: 0, background: 'radial-gradient(60% 55% at 50% 50%, rgba(240,180,41,0.05), rgba(0,0,0,0.35) 100%)', boxShadow: 'inset 0 0 90px rgba(0,0,0,0.75)', borderRadius: 16, border: '1px solid rgba(240,180,41,0.12)', pointerEvents: 'none' }} />
          {/* lauko korta – DEŠINYSIS lentos kraštas (kad nemaišytų su kairėj esančiais artefaktais/reakcijomis) */}
          <div className="absolute right-1 top-1/2 -translate-y-1/2 z-[8]">{dFieldRow()}</div>

          <div className="relative h-full flex flex-col justify-between" style={{ gap: 'clamp(1px,0.4vh,4px)', padding: `2px clamp(${px(56)}px,7vw,${px(76)}px) clamp(${px(58)}px,10vh,${px(94)}px) clamp(8px,2.5vw,30px)` }}>
            {/* Priešo avataras — viršuje-centre (ai-area = tutorial anchor: hp-ai/deck-ai/discard-ai/enemy-area) */}
            <div data-tut="ai-area" className="relative flex items-center justify-center gap-2 flex-nowrap shrink-0">
              {renderEmoteBubble?.('ai')}
              {renderOppHand(k > 1.3)}
              {hpBar('ai', 0.68 * k)}
              {goldBar('ai')}
            </div>
            {/* Priešo padarai */}
            <div className="shrink-0">{renderUnitsRow('ai', 'units-ai')}</div>
            {/* TAVO ĖJIMAS juosta — Combat UI Asset Pack v1.6 (turn-banner-player/enemy) */}
            <div className="combat-turn-banner gap-2 shrink-0 mx-auto overflow-hidden"
              data-turn={myTurn ? 'you' : 'enemy'} style={{ width: `min(${px(440)}px, 80%)`, ...(k > 1 ? { minHeight: Math.round(30 * kk) } : {}) }}>
              <span className={'shrink-0 text-[10px] font-bold uppercase tracking-[0.24em] ' + (myTurn ? '' : 'animate-pulse')}
                style={{ color: myTurn ? '#c6a14f' : '#b0757d', fontFamily: 'var(--rvn-font-display)', textShadow: '0 1px 4px rgba(0,0,0,0.9)', ...(k > 1 ? { fontSize: Math.round(10 * kk) } : {}) }}>
                {myTurn ? t('battle.layout.yourTurn') : t('battle.layout.enemyTurn')}
              </span>
              <span className="text-[9px] truncate min-w-0" style={{ color: 'var(--text-muted)', ...(k > 1 ? { fontSize: Math.round(9 * kk) } : {}) }}>{lastMsg}</span>
            </div>
            {/* Tavo padarai */}
            <div className="shrink-0">{renderUnitsRow('you', 'units-you')}</div>
          </div>
          {/* Tavo avataras — dešinys apatinis lentos kampas (fieldo pusėj, tuščioj erdvėj prie pile'ų) */}
          <div className="absolute right-2 bottom-1 z-[9] flex items-center gap-1.5"
            onPointerDown={() => { avTapRef.current = Date.now() }}
            onClick={() => { if (Date.now() - avTapRef.current < 400) setEmoteOpen((v) => (v ? null : 'avatar')) }}>
            {renderEmoteBubble?.('you')}
            {hpBar('you', 0.74 * k)}
          </div>

        </section>

        {/* ── DEŠINĖ: pile'ai + apvalus BAIGTI ĖJIMĄ ── */}
        <aside className="flex flex-col gap-2 min-h-0 overflow-hidden items-stretch justify-between">
          {/* AI pile'ai (viršus) */}
          <RailCard style={railPanel} className="px-0.5 py-2 flex justify-center gap-0.5 shrink-0 w-full">
            {renderPile(t('battle.game.deck'), game.ai.deck.length, { pileKey: 'deck-ai', back: 'plain', w: pileW })}
            {renderPile(t('battle.game.zoneGrave'), game.ai.discard.length, { faceUp: true, cards: game.ai.discard, pileKey: 'discard-ai', w: pileW })}
            {renderPile(t('battle.game.zmk'), game.ai.zmk.length, { back: 'zmk', w: pileW, pileKey: 'zmk-ai' })}
          </RailCard>
          {/* apvalus BAIGTI ĖJIMĄ (su mana + laikmačio žiedu) + discard */}
          <div className="flex flex-col items-center gap-1.5">
            <div className="relative flex items-center justify-center" style={{ width: Math.round(92 * kk), height: Math.round(92 * kk) }}>
              <TurnRing deadline={turnDeadline} size={Math.round(92 * kk)} />
              {/* mygtukas pats 92 px (CSS) – planšetėje padidinamas transformacija (išmatavimai FX'ams lieka teisingi) */}
              <div style={kk > 1 ? { transform: `scale(${kk})`, transformOrigin: 'center' } : undefined}>{renderEndTurn()}</div>
            </div>
            {/* auksas (atskirai, su monetos ikona) + parduoti kortą */}
            <div className="flex flex-col items-center gap-1.5" style={kk > 1 ? { zoom: kk } : undefined}>
              {goldBar('you')}
              {renderDiscardGold()}
            </div>
          </div>
          {/* Tavo pile'ai (apačia) */}
          <RailCard style={railPanel} className="px-0.5 py-2 flex justify-center gap-0.5 shrink-0 w-full">
            {renderPile(t('battle.game.deck'), game.you.deck.length, { tut: 'deck', pileKey: 'deck-you', back: 'plain', w: pileW })}
            {renderPile(t('battle.game.zoneGrave'), game.you.discard.length, { tut: 'discard', faceUp: true, cards: game.you.discard, pileKey: 'discard-you', w: pileW })}
            {renderPile(t('battle.game.zmk'), game.you.zmk.length, { tut: 'zmk', back: 'zmk', w: pileW, pileKey: 'zmk-you' })}
          </RailCard>
        </aside>

        {/* ── EMOTE ratas (radialinis) – ne rail'o viduj, kad nekarpytu overflow ── */}
        {emoteOpen && (
          <>
            <div className="absolute inset-0 z-40" onClick={() => setEmoteOpen(null)} />
            <div className="absolute z-50" style={emoteOpen === 'avatar'
              ? { right: 'clamp(30px,4vw,48px)', bottom: 'clamp(84px,17vh,146px)', width: 150, height: 150 }
              : { left: 'clamp(60px,8vw,120px)', bottom: 'clamp(120px,26vh,220px)', width: 150, height: 150 }}>
              <EmoteWheel emotes={props.emotes ?? EMOTES.map((e) => ({ k: e, icon: e, label: '' }))} cdUntil={props.emoteCdUntil} muted={props.emoteMuted} onToggleMute={props.onToggleEmoteMute} muteTitle={props.emoteMuteTitle} onPick={(k) => { onEmote?.(k); setEmoteOpen(null) }} />
            </div>
          </>
        )}

        {/* ── RANKA: apatinis overlay (kompaktiška; tap atidaro didelę handExpanded kortų peržiūrą – Hearthstone stiliaus). ── */}
        <div className="absolute left-0 right-0 bottom-0 z-30 flex items-end justify-center pointer-events-none"
          style={{ height: `clamp(${px(52)}px,9vh,${px(88)}px)` }}>
          <div className="pointer-events-auto w-full h-full flex items-end justify-center">{renderHand()}</div>
        </div>
      </div>
    </div>
  )
}
