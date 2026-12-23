'use client'
// ── Kovos šoninis skydelis: Žurnalas | Pokalbis (922) ───────────────────────
// Pokalbis – antras skirtukas šalia žurnalo (vietoj plaukiojančio burbulo).
// Kompiuteryje – kairiajame stulpelyje, telefone – žurnalo stalčiuje.
// Neskaitytos žinutės: skaičius ant skirtuko ir paskutinė eilutė po žurnalu.
import { useEffect, useRef, type ReactNode } from 'react'
import { useT } from '@/lib/i18n/react'
import './battle-log.css'

export type SideTab = 'log' | 'chat'
export type BattleChat = {
  messages: { mine: boolean; text: string }[]
  input: string
  setInput: (v: string) => void
  /** null – žiūrovas, rašyti negali */
  send: (() => void) | null
  unread: number
  foe: string | null
}

export function BattleSidePanel({ mode, tab, onTab, log, chat, extra }: {
  mode: 'panel' | 'drawer'; tab: SideTab; onTab: (t: SideTab) => void
  log: ReactNode; chat: BattleChat | null; extra?: ReactNode
}) {
  const t = useT()
  const cur: SideTab = chat ? tab : 'log'
  const last = chat?.unread ? [...chat.messages].reverse().find((m) => !m.mine) : null
  return (
    <div className="rvn-side" data-mode={mode}>
      <div className="rvn-side-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={cur === 'log'} data-single={chat ? undefined : ''} className="rvn-side-tab" onClick={() => onTab('log')}>{t('battle.side.log')}</button>
        {chat && (
          <button type="button" role="tab" aria-selected={cur === 'chat'} className="rvn-side-tab" data-testid="battle-chat-tab" onClick={() => onTab('chat')}>
            {t('battle.side.chat')}
            {cur !== 'chat' && chat.unread > 0 && <span className="rvn-side-count">{chat.unread}</span>}
          </button>
        )}
        {extra && <div className="rvn-side-extra">{extra}</div>}
      </div>
      <div className="rvn-side-body" role="tabpanel">
        {cur === 'chat' && chat ? <ChatTab chat={chat} /> : log}
      </div>
      {cur === 'log' && last && (
        <button type="button" className="rvn-chat-peek" onClick={() => onTab('chat')}><b>{chat?.foe ?? t('battle.opponentFallback')}:</b> {last.text}</button>
      )}
    </div>
  )
}

function ChatTab({ chat }: { chat: BattleChat }) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { const el = ref.current; if (el) el.scrollTop = el.scrollHeight }, [chat.messages.length])
  return (
    <>
      <div ref={ref} className="rvn-chat-scroll" aria-live="polite">
        {chat.messages.length === 0 && <span className="rvn-log-empty">{t('battle.game.chatEmpty')}</span>}
        {chat.messages.map((m, i) => (
          <p key={i} className="rvn-chat-msg" data-mine={m.mine ? '' : undefined}>
            {chat.messages[i - 1]?.mine !== m.mine && <b>{m.mine ? t('battleLogShort.youShort') : chat.foe ?? t('battle.opponentFallback')}</b>}
            {m.text}
          </p>
        ))}
      </div>
      {chat.send && (
        <form className="rvn-chat-form" onSubmit={(e) => { e.preventDefault(); chat.send?.() }}>
          <input value={chat.input} onChange={(e) => chat.setInput(e.target.value)} onKeyDown={(e) => e.stopPropagation()} maxLength={200}
            placeholder={t('battle.game.chatPlaceholder')} aria-label={t('battle.side.chat')} autoComplete="off" enterKeyHint="send" />
          <button type="submit" className="combat-send" disabled={!chat.input.trim()} aria-label={t('battle.side.send')}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ravenof-ui/combat/icons/icon-send.png" alt="" />
          </button>
        </form>
      )}
    </>
  )
}
