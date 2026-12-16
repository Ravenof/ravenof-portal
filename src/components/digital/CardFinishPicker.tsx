'use client'

// ═══════════════════════════════════════════════════════════════════════════
// CardFinishPicker — kortos efekto pasirinkimas (kolekcijos kortos peržiūra ir
// kaladžių kūrimo peržiūra). Rodo: „Paprasta" + visus šiai kortai TURIMUS efektus
// (bakstelėjus – uždedamas) ir turimus rinkinius, kuriais galima atrakinti naują
// efektą (antras paspaudimas patvirtina – rinkinys sunaudojamas).
// Rodomas tik Unikalus+ kortoms, kurių žaidėjas turi bent vieną kopiją.
// ═══════════════════════════════════════════════════════════════════════════
import { useEffect, useState } from 'react'
import { playUiClick, playSuccess, playError } from '@/lib/ui-sound'
import { useT } from '@/lib/i18n/react'
import { CARD_FINISHES, FINISH_COLOR, finishAllowedForRarity, finishNameKey, useCardFinishStore, type CardFinish } from '@/lib/cardFinish'

const ERR_KEYS = ['no_kit', 'already_owned', 'rarity_too_low', 'card_not_owned', 'not_owned']

export function CardFinishPicker({ cardId, rarity, owned, desktop = false }: {
  cardId: string
  rarity?: string | null
  /** kiek kopijų žaidėjas turi */
  owned: number
  desktop?: boolean
}) {
  const t = useT()
  const loaded = useCardFinishStore((s) => s.loaded)
  const mine = useCardFinishStore((s) => s.owned[cardId])
  const equipped = useCardFinishStore((s) => s.equipped[cardId] ?? null)
  const kits = useCardFinishStore((s) => s.kits)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<CardFinish | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => { void useCardFinishStore.getState().load() }, [])
  useEffect(() => { setConfirm(null); setMsg(null) }, [cardId])

  if (owned <= 0 || !finishAllowedForRarity(rarity)) return null

  const have = mine ?? []
  const kitList = CARD_FINISHES.filter((f) => (kits[f] ?? 0) > 0 && !have.includes(f))
  const fs = desktop ? 13 : 10.5
  const pad = desktop ? '7px 12px' : '5px 9px'

  const errText = (e: string) => (ERR_KEYS.includes(e) ? t(`collection.finish.err.${e}`) : t('collection.finish.err.generic'))

  const pick = async (f: CardFinish | null) => {
    if (busy || f === equipped) return
    playUiClick(); setBusy(true); setMsg(null); setConfirm(null)
    const r = await useCardFinishStore.getState().setEquipped(cardId, f)
    setBusy(false)
    if ('error' in r) { playError(); setMsg(errText(r.error)) }
  }
  const apply = async (f: CardFinish) => {
    if (busy) return
    if (confirm !== f) { playUiClick(); setConfirm(f); setMsg(null); return }
    setBusy(true); setMsg(null)
    const r = await useCardFinishStore.getState().applyKit(cardId, f)
    setBusy(false); setConfirm(null)
    if ('error' in r) { playError(); setMsg(errText(r.error)) } else playSuccess()
  }

  const chip = (key: string, label: string, color: string, active: boolean, onClick: () => void, dashed = false) => (
    <button key={key} type="button" onClick={(e) => { e.stopPropagation(); onClick() }} disabled={busy} aria-pressed={active}
      className="ravenof-press"
      style={{
        font: `700 ${fs}px var(--ravenof-font-body)`, padding: pad, cursor: busy ? 'default' : 'pointer', whiteSpace: 'nowrap',
        color: active ? '#0b0910' : color, background: active ? `linear-gradient(135deg,#ffffff,${color})` : 'rgba(7,6,10,.55)',
        border: `1px ${dashed ? 'dashed' : 'solid'} ${color}${active ? '' : '88'}`, borderRadius: 4, opacity: busy ? 0.6 : 1,
      }}>{label}</button>
  )

  return (
    <div data-testid="card-finish-picker" onClick={(e) => e.stopPropagation()} style={{ display: 'flex', flexDirection: 'column', gap: desktop ? 8 : 5 }}>
      <span style={{ font: `600 ${desktop ? 12 : 9.5}px var(--ravenof-font-body)`, letterSpacing: 1, textTransform: 'uppercase', color: 'var(--ravenof-text-secondary)' }}>{t('collection.finish.title')}</span>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: desktop ? 8 : 5 }}>
        {chip('none', t('collection.finish.none'), '#9ca3af', !equipped, () => { void pick(null) })}
        {have.map((f) => chip(f, t(finishNameKey(f)), FINISH_COLOR[f], equipped === f, () => { void pick(f) }))}
        {kitList.map((f) => chip('kit-' + f,
          confirm === f ? t('collection.finish.confirmCta', { name: t(finishNameKey(f)) }) : t('collection.finish.applyCta', { name: t(finishNameKey(f)), n: kits[f] ?? 0 }),
          FINISH_COLOR[f], confirm === f, () => { void apply(f) }, true))}
      </div>
      {loaded && have.length === 0 && kitList.length === 0 && (
        <span style={{ font: `400 ${desktop ? 12 : 9.5}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', lineHeight: 1.35 }}>{t('collection.finish.hint')}</span>
      )}
      {confirm && <span role="status" style={{ font: `500 ${desktop ? 12 : 10}px var(--ravenof-font-body)`, color: 'var(--ravenof-gold)', lineHeight: 1.35 }}>{t('collection.finish.confirmWarn')}</span>}
      {msg && <span role="alert" style={{ font: `500 ${desktop ? 12 : 10}px var(--ravenof-font-body)`, color: 'var(--ravenof-danger-bright)' }}>{msg}</span>}
    </div>
  )
}
