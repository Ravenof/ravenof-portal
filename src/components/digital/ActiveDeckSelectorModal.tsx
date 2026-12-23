'use client'

// ══════════════════════════════════════════════════════════════════════════════
// ActiveDeckSelectorModal — aktyvios kaladės pasirinkimas prieš kovą (922).
// Ta pati kalba kaip „Mano kaladės“ (DigitalMyDecks): kaladžių dėžutės su frakcijos
// viršeliu, aukso kaspinas ant aktyvios, dešinėje – informacijos skydelis.
// Pasiekiamas iš: kovos su DI, draugiškos kovos, reitingo, suvestinių.
// Uždarius be patvirtinimo aktyvi kaladė NEKEIČIAMA; pasirinkus – langas užsidaro.
// ══════════════════════════════════════════════════════════════════════════════
import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { X } from 'lucide-react'
import { useActiveDeck, deckValidity, type ActiveDeckInfo } from '@/lib/digital/activeDeck'
import { formatDeckCount } from '@/lib/deck-validation'
import { getCosmetics, type Cosmetic } from '@/lib/cosmetics'
import { getStarterDecks } from '@/lib/starterDecks'
import { SmartImg } from '@/components/ui/SmartImg'
import { ravenofFactionIconByName } from '@/components/digital/ui/RavenofKit'
import { playUiClick, playSuccess, playError } from '@/lib/ui-sound'
import { useT, useGameContent, useContent } from '@/lib/i18n/react'
import { formatDate } from '@/lib/i18n/core'
import { useDialogFocus } from '@/components/digital/ui/DeskKit'
import './active-deck.css'

const GOLD = '240,180,41'
const COVERS_KEY = 'rvn-deck-covers'   // tas pats kešas kaip DigitalMyDecks

/** Starter kaladžių dėžučių viršeliai pagal frakciją. */
function useDeckCovers(): Record<number, string> {
  const [covers, setCovers] = useState<Record<number, string>>({})
  useEffect(() => {
    let alive = true
    try { const c = sessionStorage.getItem(COVERS_KEY); if (c) setCovers(JSON.parse(c)) } catch { /* */ }
    void getStarterDecks().then((sd) => {
      if (!alive || !sd) return
      const m: Record<number, string> = {}
      for (const x of sd) if (x.factionId != null && x.imageUrl) m[x.factionId] = x.imageUrl
      setCovers(m)
      try { sessionStorage.setItem(COVERS_KEY, JSON.stringify(m)) } catch { /* */ }
    })
    return () => { alive = false }
  }, [])
  return covers
}

function DeckBox({ d, cover, active, selected, onSelect, onConfirm }: { d: ActiveDeckInfo; cover: string | null; active: boolean; selected: boolean; onSelect: () => void; onConfirm: () => void }) {
  const t = useT()
  const v = deckValidity(d)
  const icon = ravenofFactionIconByName(d.faction) ?? d.factionIcon
  return (
    <button type="button" className="rvn-ad-box" role="radio" aria-checked={selected} data-bad={v.valid ? undefined : ''} data-testid="deck-box"
      style={{ ['--c' as string]: d.factionColor ?? '#d4a33b' }} onClick={onSelect} onDoubleClick={onConfirm}>
      <span className="rvn-ad-art">
        {cover
          ? <SmartImg src={cover} width={360} alt="" className="rvn-ad-cover" />
          : <span className="rvn-ad-nocover">{icon && <SmartImg src={icon} width={140} alt="" />}</span>}
        {active && <span className="rvn-ad-ribbon">{t('decks.active.badge')}</span>}
      </span>
      <span className="rvn-ad-name">{d.name}</span>
      <span className="rvn-ad-meta">{v.valid ? t('decks.cardsShort', { count: d.cardCount }) : v.reason}</span>
    </button>
  )
}

export function ActiveDeckSelectorModal({ onClose }: { onClose: () => void }) {
  const gc = useGameContent()
  const tc = useContent()
  const t = useT()
  const router = useRouter()
  const st = useActiveDeck()
  const covers = useDeckCovers()
  const [selId, setSelId] = useState<string | null>(null)
  const [avatars, setAvatars] = useState<Cosmetic[]>([])
  const [avatarPick, setAvatarPick] = useState(false)
  const [busy, setBusy] = useState(false)
  const dlgRef = useDialogFocus<HTMLDivElement>(onClose, true)

  useEffect(() => {
    void st.refresh()
    getCosmetics().then((c) => { if (c) setAvatars((c.items ?? []).filter((x) => x.kind === 'avatar' && ((c.owned ?? []).includes(x.id) || x.ownedByDefault))) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const cur = st.decks.find((d) => d.id === (selId ?? st.activeDeckId)) ?? st.decks[0] ?? null
  const v = deckValidity(cur)
  const isActive = !!cur && cur.id === st.activeDeckId
  const bound = useMemo(() => avatars.find((a) => a.id === cur?.boundAvatar) ?? null, [avatars, cur?.boundAvatar])
  const avName = (a: Cosmetic) => tc('cosmetic', a.id, 'name', a.name)

  const confirm = async (d: ActiveDeckInfo) => {
    if (busy) return
    if (d.id === st.activeDeckId) { playUiClick(); onClose(); return }
    if (!deckValidity(d).valid) { playError(); return }        // netinkama kaladė neaktyvuojama
    setBusy(true)
    const r = await st.setActive(d.id)
    setBusy(false)
    if (r.ok) { playSuccess(); onClose() } else playError()
  }
  const setAvatar = async (id: string | null) => {
    if (!cur) return
    playUiClick()
    const r = await st.setDeckAvatar(cur.id, id)
    if (r.ok) setAvatarPick(false); else playError()
  }
  const go = (q: string) => { playUiClick(); onClose(); router.push('/digital/decks?tab=builder' + q) }

  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="rvn-ad-backdrop" onClick={onClose}>
      <div ref={dlgRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t('decks.active.modalAria')} data-testid="active-deck-modal" className="rvn-ad" onClick={(e) => e.stopPropagation()}>
        <div className="rvn-ad-head">
          <h2>{t('decks.active.modalTitle')}</h2>
          <button type="button" data-dlg-close="1" className="rvn-ad-close" onClick={() => { playUiClick(); onClose() }} aria-label={t('common.close')}><X size={20} /></button>
        </div>

        {!st.loaded ? <p className="rvn-ad-empty">{t('common.loading')}</p> : !cur ? (
          <div className="rvn-ad-empty">
            <p>{t('decks.active.noDecks')}</p>
            <button type="button" className="rvn-ad-cta" onClick={() => go('')}>{t('decks.active.createDeck')}</button>
          </div>
        ) : (
          <div className="rvn-ad-body">
            <div className="rvn-ad-grid ravenof-scroll" role="radiogroup" aria-label={t('decks.active.carouselAria')}>
              {st.decks.map((d) => (
                <DeckBox key={d.id} d={d} cover={d.factionId != null ? covers[d.factionId] ?? null : null} active={d.id === st.activeDeckId} selected={d.id === cur.id}
                  onSelect={() => { playUiClick(); setSelId(d.id); setAvatarPick(false) }} onConfirm={() => void confirm(d)} />
              ))}
            </div>

            <div className="rvn-ad-panel">
              <div className="rvn-ad-info ravenof-scroll">
                <h3>{cur.name}</h3>
                <p>{gc.faction(cur.faction) || t('decks.active.noFaction')}</p>
                <p>{formatDeckCount(cur.cardCount)}</p>
                {cur.updatedAt && <p>{t('decks.active.edited', { date: formatDate(cur.updatedAt) })}</p>}
                <p data-testid="deck-validity" className="rvn-ad-valid" data-ok={v.valid ? '' : undefined}>{v.valid ? t('decks.active.readyBattle') : v.reason}</p>

                <div className="rvn-ad-av">
                  <span className="rvn-ad-face">{bound?.imageUrl && <SmartImg src={bound.imageUrl} width={96} alt="" />}</span>
                  <span className="rvn-ad-avname"><small>{t('decks.active.avatarForDeck')}</small>{bound ? avName(bound) : t('decks.active.globalAvatarUsed')}</span>
                  <button type="button" data-testid="avatar-pick" aria-expanded={avatarPick} onClick={() => { playUiClick(); setAvatarPick((x) => !x) }}>{avatarPick ? t('decks.active.collapse') : t('decks.active.change')}</button>
                </div>
                {avatarPick && (
                  <div className="rvn-ad-faces">
                    {avatars.length === 0 && <p>{t('decks.active.noAvatars')}</p>}
                    {avatars.filter((a) => a.imageUrl).map((a) => (
                      <button key={a.id} type="button" aria-label={avName(a)} aria-pressed={cur.boundAvatar === a.id} onClick={() => void setAvatar(a.id)}><SmartImg src={a.imageUrl as string} width={96} alt="" /></button>
                    ))}
                    {cur.boundAvatar && <button type="button" className="rvn-ad-global" onClick={() => void setAvatar(null)}>{t('decks.active.useGlobal')}</button>}
                  </div>
                )}
              </div>
              <div className="rvn-ad-acts">
                <button type="button" data-testid="set-active" className="rvn-ad-cta" disabled={busy || !v.valid} onClick={() => void confirm(cur)}>
                  {busy ? t('common.saving') : isActive ? t('decks.active.keep') : t('decks.active.setActive')}
                </button>
                <button type="button" className="rvn-ad-edit" onClick={() => go('&deck=' + cur.id)}>{t('decks.active.edit')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>, document.body)
}

// ── Kompaktiška aktyvios kaladės santrauka kovos setup ekranams ───────────────
export function ActiveDeckSummary({ accent = GOLD, invalidHint, compact }: { accent?: string; invalidHint?: string; compact?: boolean }) {
  const t = useT()
  const gc = useGameContent()
  const st = useActiveDeck()
  const [open, setOpen] = useState(false)
  useEffect(() => { if (!st.loaded && !st.loading) void st.refresh() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const d = st.decks.find((x) => x.id === st.activeDeckId) ?? null
  const v = deckValidity(d)
  return (
    <>
      <div data-testid="active-deck-summary" className="flex items-center min-w-0" style={{ background: 'rgba(10,8,16,0.6)', border: `1px solid rgba(${accent},0.35)`, borderRadius: compact ? 10 : 12, padding: compact ? '4px 10px' : '8px 12px', gap: compact ? 8 : 10 }}>
        {compact ? (
          <span className="min-w-0 flex-1 flex items-baseline gap-1.5">
            <span className="truncate font-bold shrink-0" style={{ fontSize: 12, color: '#f3ead3', maxWidth: '45%' }} title={d?.name ?? undefined}>
              {!st.loaded ? t('common.loading') : d ? d.name : t('decks.active.noActive')}
            </span>
            <span className="truncate" style={{ fontSize: 10, color: v.valid ? '#4ade80' : '#fbbf24' }}>
              {d ? `${gc.faction(d.faction) || '—'} · ${t('decks.cardsShort', { count: d.cardCount })} · ` : ''}{v.valid ? t('decks.active.ready') : (invalidHint ?? v.reason)}
            </span>
          </span>
        ) : (
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold" style={{ fontSize: 12.5, color: '#f3ead3' }} title={d?.name ?? undefined}>
              {!st.loaded ? t('common.loading') : d ? d.name : t('decks.active.noActive')}
            </span>
            <span className="block truncate" style={{ fontSize: 10, color: v.valid ? '#4ade80' : '#fbbf24' }}>
              {d ? `${gc.faction(d.faction) || '—'} · ${t('decks.cardsShort', { count: d.cardCount })} · ` : ''}{v.valid ? t('decks.active.ready') : (invalidHint ?? v.reason)}
            </span>
          </span>
        )}
        <button data-testid="change-deck" onClick={() => { playUiClick(); setOpen(true) }}
          className="rvn-press shrink-0 rounded-lg font-bold" style={{ fontSize: compact ? 10 : 11, padding: compact ? '3px 10px' : '6px 12px', background: `rgba(${accent},0.14)`, border: `1px solid rgba(${accent},0.5)`, color: `rgb(${accent})` }}>
          {t('decks.active.change')}
        </button>
      </div>
      {open && <ActiveDeckSelectorModal onClose={() => setOpen(false)} />}
    </>
  )
}
