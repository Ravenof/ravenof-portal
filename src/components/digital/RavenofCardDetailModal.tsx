'use client'

// ════════════════════════════════════════════════════════════════════════════
// RavenofCardDetailModal — kortos detalių modalas (patvirtintas UI, Fazė 1).
// Vizualas: ravenof-ui-handoff card-detail-modal.png + prototipo CARD DETAIL
// OVERLAY. Logika (craft/disenchant/essence/limitai) — esama, nekeičiama.
// ════════════════════════════════════════════════════════════════════════════
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { playUiClick, playSuccess } from '@/lib/ui-sound'
import { getCraftConfig, disenchantCard, craftCard, type CraftConfig } from '@/lib/gamification/craft'
import { useT, useGameContent } from '@/lib/i18n/react'
import {
  ravenofFactionColor, ravenofFactionIcon, ravenofRarityColor, ravenofRarityGem,
  ravenofCardTypeIcon, RavenofStatTile,
} from './ui/RavenofKit'
import { useDesktopUi } from './ui/useDesktopUi'
import { DT } from './ui/deskTokens'
import { DeskDialog } from './ui/DeskKit'
import { CardFinishFor } from '@/components/ui/CardFinishLayer'
import { CardFinishPicker } from './CardFinishPicker'

export type RavenofCardDetail = {
  id: string; name: string; image: string | null
  faction: string | null; factionSlug: string | null
  type: string | null; rarity: string | null; copyLimit: number; raritySort: number
  gold: number; atk: number | null; hp: number | null; effect: string | null; isChampion: boolean
  owned: number
}

export function RavenofCardDetailModal({ c, onClose, onPrev, onNext, onChanged }: {
  c: RavenofCardDetail
  onClose: () => void
  onPrev?: () => void
  onNext?: () => void
  onChanged?: () => void
}) {
  const t = useT()
  const gc = useGameContent()
  const { desktop } = useDesktopUi()
  const [bad, setBad] = useState(false)
  const [cfg, setCfg] = useState<CraftConfig | null>(null)
  const [essence, setEssence] = useState(0)
  const [ownedNow, setOwnedNow] = useState(c.owned)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  // Ne dublikato išardymas (kopijų ≤ limito) – reikia antro paspaudimo
  const [confirmDust, setConfirmDust] = useState(false)

  useEffect(() => { setOwnedNow(c.owned); setMsg(null); setBad(false); setConfirmDust(false) }, [c.id, c.owned])
  useEffect(() => { getCraftConfig().then((r) => { if (r) { setCfg(r.config); setEssence(r.essence) } }) }, [])

  // Esc uždaro; ←/→ naršo (turi atitikti esamą klaviatūros elgseną + patvirtintas rodykles)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // desktop: Escape tvarko DeskDialog (useDialogFocus) – kad nesikviestų du kartus
      if (e.key === 'Escape') { if (!desktop) onClose() }
      else if (e.key === 'ArrowLeft') onPrev?.()
      else if (e.key === 'ArrowRight') onNext?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, onPrev, onNext, desktop])

  // Esama craft/disenchant logika (nekeičiama)
  const tier = String((c.type && /champion|čempion/i.test(c.type)) ? 6 : Math.min(6, Math.max(1, c.raritySort || 1)))
  const dustVal = cfg ? (cfg.disenchant[tier] ?? 0) : 0
  const craftCost = cfg ? (cfg.craft[tier] ?? 0) : 0
  // Išardyti galima bet kurią turimą kopiją (ne tik dublikatus virš limito)
  const canDust = ownedNow > 0
  const dustNeedsConfirm = ownedNow <= c.copyLimit
  const canCraft = ownedNow < c.copyLimit && essence >= craftCost && !!cfg
  const doDust = async () => { if (busy || !canDust) return; if (dustNeedsConfirm && !confirmDust) { playUiClick(); setConfirmDust(true); setMsg(null); return } setConfirmDust(false); setBusy(true); playUiClick(); const r = await disenchantCard(c.id, 1); if (r && 'ok' in r) { playSuccess(); setOwnedNow((n) => n - 1); setEssence(r.essence ?? essence); onChanged?.() } else if (r && 'error' in r) setMsg(t(`collection.craftErr.${r.error}`) === `collection.craftErr.${r.error}` ? t('collection.failed') : t(`collection.craftErr.${r.error}`)); setBusy(false) }
  const doCraft = async () => { if (busy || !canCraft) return; setBusy(true); playUiClick(); const r = await craftCard(c.id); if (r && 'ok' in r) { playSuccess(); setOwnedNow((n) => n + 1); setEssence(r.essence ?? essence); onChanged?.() } else if (r && 'error' in r) setMsg(t(`collection.craftErr.${r.error}`) === `collection.craftErr.${r.error}` ? t('collection.failed') : t(`collection.craftErr.${r.error}`)); setBusy(false) }

  const facColor = ravenofFactionColor(c.factionSlug)
  const rarColor = ravenofRarityColor(c.rarity)
  const typeIcon = ravenofCardTypeIcon(c.type)
  const hasStats = c.atk != null && c.hp != null


  // ══ DESKTOP: centruotas dialogas (DeskDialog: header/body/footer, ×, Escape, fokusas) ══
  //  Kairėje – didelė kortos iliustracija (santykis 1044/1416, contain, niekada nekarpoma),
  //  dešinėje – meta, statistika, aprašas 15px. Footer: naršymas ‹ › · esencija · veiksmai (pagal turinį).
  if (desktop) {
    const metaFont = `600 ${DT.fs.help}px var(--ravenof-font-body)`
    const stat = (value: ReactNode, label: string, color = 'var(--ravenof-text-primary)', suffix?: ReactNode) => (
      <div style={{ flex: '1 1 0', minWidth: 96, background: 'var(--ravenof-bg-surface-2)', border: '1px solid var(--ravenof-border-hairline)', padding: '10px 12px', textAlign: 'center' }}>
        <div style={{ font: `700 ${DT.fs.stat}px/1.1 var(--ravenof-font-display)`, color }}>{value}{suffix}</div>
        <div className="rvn-d-label" style={{ marginTop: 4 }}>{label}</div>
      </div>
    )
    const header = (
      <div className="flex items-center flex-wrap" style={{ gap: 12 }}>
        {c.faction && (
          <span className="inline-flex items-center" style={{ gap: 6, font: metaFont, color: facColor }}>
            <span aria-hidden style={{ width: 18, height: 18, background: facColor, WebkitMask: `url('${ravenofFactionIcon(c.factionSlug)}') center / contain no-repeat`, mask: `url('${ravenofFactionIcon(c.factionSlug)}') center / contain no-repeat`, display: 'inline-block' }} />
            {gc.faction(c.faction)}
          </span>
        )}
        {c.type && (
          <span className="inline-flex items-center" style={{ gap: 6, font: metaFont, color: 'var(--ravenof-text-secondary)' }}>
            {typeIcon && <span aria-hidden style={{ width: 16, height: 16, background: 'var(--ravenof-text-secondary)', WebkitMask: `url('${typeIcon}') center / contain no-repeat`, mask: `url('${typeIcon}') center / contain no-repeat`, display: 'inline-block' }} />}
            {gc.cardType(c.type)}
          </span>
        )}
        {c.rarity && (
          <span className="inline-flex items-center" style={{ gap: 6, font: `700 ${DT.fs.help}px var(--ravenof-font-body)`, color: rarColor, border: `1px solid ${rarColor}55`, padding: '2px 10px' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={ravenofRarityGem(c.rarity)} alt="" style={{ width: 14, height: 18, objectFit: 'contain' }} />
            {gc.rarity(c.rarity)}
          </span>
        )}
      </div>
    )
    const actionFont = `700 13px var(--ravenof-font-display)`
    const footer = (
      <>
        {onPrev && <button onClick={() => { playUiClick(); onPrev() }} className="rvn-d-btn rvn-d-btn-ghost" style={{ minWidth: 0 }} aria-keyshortcuts="ArrowLeft">‹ {t('collection.prevCard')}</button>}
        {onNext && <button onClick={() => { playUiClick(); onNext() }} className="rvn-d-btn rvn-d-btn-ghost" style={{ minWidth: 0 }} aria-keyshortcuts="ArrowRight">{t('collection.nextCard')} ›</button>}
        <span style={{ flex: 1 }} />
        <span className="shrink-0" data-testid="card-essence" style={{ font: `700 ${DT.fs.body}px var(--ravenof-font-body)`, color: 'var(--ravenof-essence)' }}>◈ {essence}</span>
        {!cfg ? (
          <span aria-busy="true" className="rvn-d-help" style={{ padding: '0 12px' }}>{t('common.loading')}</span>
        ) : craftCost > 0 ? (
          <button onClick={doCraft} disabled={busy || !canCraft} data-testid="card-craft" className="rvn-d-btn"
            style={{ font: actionFont, letterSpacing: '.1em', minHeight: DT.cta, padding: '0 26px', color: canCraft ? '#07060A' : '#5e5868', background: canCraft ? 'linear-gradient(180deg,#a98ad6,#7650A4)' : 'var(--ravenof-bg-elevated)', cursor: canCraft ? 'pointer' : 'default', clipPath: 'polygon(8px 0,100% 0,calc(100% - 8px) 100%,0 100%)', filter: 'none' }}>
            {t('collection.craftCta')} · {craftCost} ◈
          </button>
        ) : (
          <span className="rvn-d-help" style={{ maxWidth: 360, textAlign: 'right' }}>{t('collection.notCraftable')}</span>
        )}
        {cfg && dustVal > 0 && (
          <button onClick={doDust} disabled={busy || !canDust} data-testid="card-disenchant" className="rvn-d-btn rvn-d-btn-ghost"
            style={{ font: actionFont, letterSpacing: '.1em', color: canDust ? 'var(--ravenof-text-secondary)' : '#4a4552', borderColor: canDust ? 'var(--ravenof-border-strong)' : '#221e29', filter: 'none' }}>
            {confirmDust ? t('collection.disenchantConfirmCta') : t('collection.disenchantCta')} · +{dustVal} ◈
          </button>
        )}
      </>
    )
    return (
      <DeskDialog onClose={onClose} title={c.name} subtitle={header} ariaLabel={c.name} footer={footer} width={DT.modal.lg} zIndex={91} closeLabel={t('common.close')}
        bodyStyle={{ padding: DT.sp.xl, background: `radial-gradient(circle at 22% 45%, ${facColor}1f, transparent 60%)` }}>
        <div className="flex items-start" style={{ gap: DT.sp.xxl }}>
          {/* Kortos iliustracija: plotis ribojamas ir lango aukščio (header+footer+paddingai ≈ 230px) */}
          <div role="img" aria-label={c.name} className="shrink-0 relative"
            style={{ width: 'min(420px, calc((100vh - 230px) * 1044 / 1416))', minWidth: 240, aspectRatio: '1044 / 1416', borderRadius: 10, overflow: 'hidden', border: '1px solid var(--ravenof-border-strong)', boxShadow: '0 20px 60px rgba(0,0,0,.7)', background: 'linear-gradient(160deg,#1a1325,#0a0810)' }}>
            {c.image && !bad
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={c.image} alt="" onError={() => setBad(true)} draggable={false} className="absolute inset-0 w-full h-full" style={{ objectFit: 'contain' }} />
              : <span className="absolute inset-0 flex items-center justify-center" style={{ fontSize: 56 }}>🎴</span>}
            <CardFinishFor cardId={c.id} mode="full" show={ownedNow > 0} />
          </div>
          <div className="flex-1 min-w-0 flex flex-col" style={{ gap: DT.sp.lg }}>
            <div className="flex flex-wrap" style={{ gap: DT.sp.sm }}>
              {stat(c.gold, t('collection.goldCost'), 'var(--ravenof-gold)')}
              {hasStats && stat(c.atk ?? 0, t('collection.attack'))}
              {hasStats && stat(c.hp ?? 0, t('collection.health'), 'var(--ravenof-danger-bright)')}
              {stat(ownedNow, t('collection.ownedStat'), 'var(--ravenof-text-primary)', <span style={{ font: `400 ${DT.fs.body}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}> / {c.copyLimit}</span>)}
            </div>
            <div data-testid="card-effect" style={{ background: 'var(--ravenof-bg-surface-2)', border: '1px solid var(--ravenof-border-hairline)', padding: '16px 18px', font: `400 ${DT.fs.body}px/1.6 var(--ravenof-font-body)`, color: 'var(--ravenof-text-primary)', whiteSpace: 'pre-line' }}>
              {c.effect || <span style={{ color: 'var(--ravenof-text-secondary)' }}>—</span>}
            </div>
            <CardFinishPicker cardId={c.id} rarity={c.rarity} owned={ownedNow} desktop />
            {confirmDust && <p role="status" data-testid="disenchant-warn" style={{ margin: 0, font: `500 ${DT.fs.help}px var(--ravenof-font-body)`, color: 'var(--ravenof-gold)', lineHeight: 1.45 }}>{t('collection.disenchantWarn', { left: ownedNow - 1, limit: c.copyLimit })}</p>}
            {msg && <p role="alert" style={{ margin: 0, font: `500 ${DT.fs.help}px var(--ravenof-font-body)`, color: 'var(--ravenof-danger-bright)' }}>{msg}</p>}
          </div>
        </div>
      </DeskDialog>
    )
  }

  if (typeof document === 'undefined') return null
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={c.name} className="ravenof-body fixed inset-0 flex" style={{ zIndex: 91, background: 'rgba(4,3,7,.92)', backdropFilter: 'blur(4px)', animation: 'ravenofIn .25s ease' }} onClick={onClose}>
      <div className="absolute inset-0 pointer-events-none" style={{ background: `radial-gradient(circle at 30% 50%, ${facColor}26, transparent 65%)` }} />

      {/* ← ankstesnė */}
      <button onClick={(e) => { e.stopPropagation(); playUiClick(); onPrev?.() }} aria-label={t('collection.prevCard')} className="relative flex items-center justify-center shrink-0 ravenof-press" style={{ width: 52, background: 'none', border: 0, color: 'var(--ravenof-text-secondary)', fontSize: 26, cursor: 'pointer', paddingLeft: 'env(safe-area-inset-left, 0px)' }}>‹</button>

      {/* Kortos vaizdas */}
      <div className="relative flex items-center shrink-0" style={{ padding: '14px 0' }} onClick={(e) => e.stopPropagation()}>
        <div role="img" aria-label={c.name} style={{ position: 'relative', overflow: 'hidden', height: 'min(340px, calc(100dvh - 50px))', aspectRatio: '1044 / 1416', background: c.image && !bad ? `url('${c.image}') no-repeat center / contain` : 'linear-gradient(160deg,#1a1325,#0a0810)', borderRadius: 8, border: '1px solid var(--ravenof-border-strong)', boxShadow: '0 20px 60px rgba(0,0,0,.7)' }}>
          {c.image && !bad && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={c.image} alt="" onError={() => setBad(true)} style={{ display: 'none' }} />
          )}
          <CardFinishFor cardId={c.id} mode="full" show={ownedNow > 0} />
        </div>
      </div>

      {/* Detalės */}
      <div className="relative flex-1 flex flex-col min-w-0" style={{ padding: '18px 16px 14px 18px', paddingRight: 'max(16px, env(safe-area-inset-right, 0px))' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start shrink-0" style={{ gap: 8 }}>
          <div className="flex-1 min-w-0">
            <div style={{ font: '700 17px var(--ravenof-font-display)', letterSpacing: '.5px', color: 'var(--ravenof-text-primary)' }}>{c.name}</div>
            <div className="flex items-center flex-wrap" style={{ gap: 8, marginTop: 3 }}>
              {c.faction && (
                <span className="flex items-center" style={{ gap: 5, font: '600 10.5px var(--ravenof-font-body)', color: facColor }}>
                  <span aria-hidden style={{ width: 14, height: 14, background: facColor, WebkitMask: `url('${ravenofFactionIcon(c.factionSlug)}') center / contain no-repeat`, mask: `url('${ravenofFactionIcon(c.factionSlug)}') center / contain no-repeat`, display: 'inline-block' }} />
                  {gc.faction(c.faction)}
                </span>
              )}
              {c.type && (
                <span className="flex items-center" style={{ gap: 5, font: '600 10.5px var(--ravenof-font-body)', color: 'var(--ravenof-text-secondary)' }}>
                  {typeIcon && <span aria-hidden style={{ width: 13, height: 13, background: 'var(--ravenof-text-secondary)', WebkitMask: `url('${typeIcon}') center / contain no-repeat`, mask: `url('${typeIcon}') center / contain no-repeat`, display: 'inline-block' }} />}
                  {gc.cardType(c.type)}
                </span>
              )}
              {c.rarity && (
                <span className="flex items-center" style={{ gap: 5, font: '700 10.5px var(--ravenof-font-body)', color: rarColor, border: `1px solid ${rarColor}55`, padding: '1px 7px' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ravenofRarityGem(c.rarity)} alt="" style={{ width: 11, height: 14, objectFit: 'contain' }} />
                  {gc.rarity(c.rarity)}
                </span>
              )}
            </div>
          </div>
          <button onClick={() => { playUiClick(); onClose() }} aria-label={t('common.close')} className="ravenof-iconbtn shrink-0">✕</button>
        </div>

        <div className="flex shrink-0" style={{ gap: 8, marginTop: 10 }}>
          <RavenofStatTile value={c.gold} label={t('collection.goldCost')} color="var(--ravenof-gold)" />
          {hasStats && <RavenofStatTile value={c.atk ?? 0} label={t('collection.attack')} />}
          {hasStats && <RavenofStatTile value={c.hp ?? 0} label={t('collection.health')} color="var(--ravenof-danger-bright)" />}
          <RavenofStatTile value={ownedNow} suffix={<span style={{ font: '400 10px var(--ravenof-font-body)', color: 'var(--ravenof-text-secondary)' }}> / {c.copyLimit}</span>} label={t('collection.ownedStat')} />
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto ravenof-scroll" style={{ background: 'var(--ravenof-bg-surface-2)', border: '1px solid var(--ravenof-border-hairline)', padding: '10px 12px', marginTop: 8, font: '400 12.5px var(--ravenof-font-body)', color: 'var(--ravenof-text-primary)', lineHeight: 1.45 }}>
          {c.effect || <span style={{ color: 'var(--ravenof-text-secondary)' }}>—</span>}
          {confirmDust && <p role="status" style={{ marginTop: 8, font: '500 11px var(--ravenof-font-body)', color: 'var(--ravenof-gold)', lineHeight: 1.4 }}>{t('collection.disenchantWarn', { left: ownedNow - 1, limit: c.copyLimit })}</p>}
          {msg && <p style={{ marginTop: 8, font: '500 11px var(--ravenof-font-body)', color: 'var(--ravenof-danger-bright)' }}>{msg}</p>}
        </div>

        <div className="shrink-0" style={{ marginTop: 8 }}><CardFinishPicker cardId={c.id} rarity={c.rarity} owned={ownedNow} /></div>

        <div className="flex items-center shrink-0" style={{ gap: 8, marginTop: 10 }}>
          {/* Audit #18: „SUKURTI · 0" prieštaravimų nebėra — kol konfigas kraunasi,
              rodom neutralų placeholder'į; nekuriamai kortai — kaip ją gauti. */}
          {!cfg ? (
            <span aria-busy="true" style={{ flex: 1, textAlign: 'center', font: '600 11px var(--ravenof-font-body)', color: 'var(--ravenof-text-secondary)', border: '1px solid var(--ravenof-border-hairline)', padding: '11px 6px' }}>{t('common.loading')}</span>
          ) : craftCost > 0 ? (
            <button onClick={doCraft} disabled={busy || !canCraft} style={{ flex: 1, textAlign: 'center', font: '700 11px var(--ravenof-font-display)', letterSpacing: 1, color: canCraft ? '#07060A' : '#5e5868', background: canCraft ? 'linear-gradient(180deg,#a98ad6,#7650A4)' : 'var(--ravenof-bg-elevated)', padding: '11px 6px', border: 0, cursor: canCraft ? 'pointer' : 'default', clipPath: 'polygon(8px 0,100% 0,calc(100% - 8px) 100%,0 100%)', textTransform: 'uppercase', minHeight: 44 }}>
              {t('collection.craftCta')} · {craftCost} ◈
            </button>
          ) : (
            <span style={{ flex: 1, textAlign: 'center', font: '500 10.5px var(--ravenof-font-body)', color: 'var(--ravenof-text-secondary)', border: '1px solid var(--ravenof-border-hairline)', padding: '11px 6px' }}>{t('collection.notCraftable')}</span>
          )}
          {cfg && dustVal > 0 && (
            <button onClick={doDust} disabled={busy || !canDust} style={{ flex: 1, textAlign: 'center', font: '700 11px var(--ravenof-font-display)', letterSpacing: 1, color: canDust ? 'var(--ravenof-text-secondary)' : '#4a4552', background: 'none', border: `1px solid ${canDust ? 'var(--ravenof-border-strong)' : '#221e29'}`, padding: '10px 6px', cursor: canDust ? 'pointer' : 'default', textTransform: 'uppercase', minHeight: 44 }}>
              {confirmDust ? t('collection.disenchantConfirmCta') : t('collection.disenchantCta')} · +{dustVal} ◈
            </button>
          )}
          <span className="shrink-0" style={{ font: '600 11px var(--ravenof-font-body)', color: 'var(--ravenof-essence)' }}>◈ {essence}</span>
        </div>
      </div>

      {/* → kita */}
      <button onClick={(e) => { e.stopPropagation(); playUiClick(); onNext?.() }} aria-label={t('collection.nextCard')} className="relative flex items-center justify-center shrink-0 ravenof-press" style={{ width: 52, background: 'none', border: 0, color: 'var(--ravenof-text-secondary)', fontSize: 26, cursor: 'pointer', paddingRight: 'env(safe-area-inset-right, 0px)' }}>›</button>
    </div>,
    document.body
  )
}
