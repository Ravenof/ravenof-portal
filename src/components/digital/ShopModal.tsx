'use client'

// ── PARDUOTUVĖ (patvirtintas UI, Fazė 2 — shop-packs.png): pilno ekrano overlay
// (rail lieka matomas), kairė kategorijų juosta · centras dienos pasiūlymas +
// prekių grid · pirkimas per patvirtinimo dialogą (prototipo SHOP CONFIRM).
// DB sekcijos (shop_items: pakuotės/nugarėlės/avatarai/kaladės/rubinai) +
// Dienos kortos (daily deal) + Starter kaladės — viskas VIENOJE vietoje.
// Senas StoreModal (auksinė parduotuvė) išimtas — šis modalas atidaromas ir iš
// tab bar „Parduotuvė", ir iš Hub, ir per requestOpenStore eventą.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { RewardChip } from '@/components/digital/ui/RewardBits'
import { createPortal } from 'react-dom'
import { playUiClick, playSuccess, playError } from '@/lib/ui-sound'
import { useEscClose } from '@/lib/useEscClose'
import { getPackInventory, getActivePacks } from '@/lib/economy'
import { useAccount } from '@/lib/digital/accountStore'
import { useCosmetics } from '@/lib/digital/cosmeticsStore'
import { screenCacheGet, screenCacheSet } from '@/lib/digital/screenCache'
import { formatNumber } from '@/lib/i18n/core'
import { getShop, purchaseShopItem, purchaseShopItemBulk, isStackable, SHOP_SECTIONS, PURCHASE_ERR_KEY, REAL_MONEY_SHOP_ENABLED, isRealMoneyOnly, type ShopItem } from '@/lib/gamification/shop'
import { useT, useContent } from '@/lib/i18n/react'
import { getDailyDeal, buyDailyDealCard, type DealCard } from '@/lib/cosmetics'
import { getStarterDecks, claimStarterDeck, type StarterDeck } from '@/lib/starterDecks'
import { RAVENOF_ASSET, ravenofRarityColor } from './ui/RavenofKit'
import { SmartImg } from '@/components/ui/SmartImg'
import { getStarterDeckCards, getPackFactions, type StarterCard, type PackFaction } from '@/lib/shopDetails'
import { useDesktopUi } from '@/components/digital/ui/useDesktopUi'
import { DT } from '@/components/digital/ui/deskTokens'
import { useDialogFocus } from '@/components/digital/ui/DeskKit'
import { X } from 'lucide-react'
import { PackOpenFlow } from './PackChooser'
import { CardFinishLayer } from '@/components/ui/CardFinishLayer'
import { isCardFinish, useCardFinishStore, type CardFinish } from '@/lib/cardFinish'
import { DEFAULT_CARD_BACK_SRC } from '@/lib/digital/cosmeticsStore'
import { RubyPacks } from './shop/RubyPacks'
import { AvatarPackStage, AvatarPackControls, useAvatarVoicePreview, AVATAR_PREVIEW_IDLE, isAvatarPack, type AvatarPreviewState } from './shop/AvatarPackPreview'

type Sel = { t: 'shop'; id: number } | { t: 'deal'; id: string } | { t: 'starter'; id: string }
type Section = { key: string; labelKey: string }
// 'decks' DB sekcija pašalinta (faction_deck prekių niekada nebuvo — tuščia
// kategorija klaidino; kalades parduoda Starter sekcija žemiau)
const ALL_SECTIONS: Section[] = [
  ...SHOP_SECTIONS.filter((s) => s.key !== 'decks').map((s) => ({ key: s.key, labelKey: s.labelKey })),
  { key: 'daily', labelKey: 'shop.sections.daily' },
  { key: 'starter', labelKey: 'shop.sections.starter' },
]

type ShopMemo = { items: ShopItem[]; deal: DealCard[]; starters: StarterDeck[]; packImgs: Record<string, string | null>; packInv: number }

export function ShopModal({ onClose, onPurchased }: { onClose: () => void; onPurchased?: () => void }) {
  const t = useT()
  const tc = useContent()
  // Desktop: semantiniai dydžiai (deskTokens). Mobile reikšmės nekeičiamos.
  const { desktop } = useDesktopUi()
  const D = desktop
  const f = (m: number, d: number) => (D ? d : m)
  // Escape: atidaryta prekės peržiūra → uždaro tik ją (desktop dialogas tai daro pats), kitaip – visą parduotuvę
  const [selOpenForEsc, setSelOpenForEsc] = useState(false)
  // Pakų atplėšimas tiesiai iš parduotuvės (ne per Kolekciją)
  const [packFlow, setPackFlow] = useState(false)
  useEscClose(useCallback(() => { if (!selOpenForEsc && !packFlow) onClose() }, [selOpenForEsc, packFlow, onClose]))
  // (844) paskutinis užkrautas vaizdas – parduotuvė atsidaro iškart, atnaujinama fone
  const [memo] = useState(() => screenCacheGet<ShopMemo>('shop'))
  const [items, setItems] = useState<ShopItem[]>(memo?.items ?? [])
  const [deal, setDeal] = useState<DealCard[]>(memo?.deal ?? [])
  const [starters, setStarters] = useState<StarterDeck[]>(memo?.starters ?? [])
  // Balansai — iš bendro accountStore. Kol balances=null (kraunasi) — pirkimai
  // UŽBLOKUOTI ir rodoma "—", ne 0 (audit: jokiu fake zero / klaidinancio "neuztenka").
  const account = useAccount()
  const balLoaded = account.balances != null
  // Rubinai už tikrus pinigus: kol neįjungta visiems – matoma tik adminams (testavimui)
  const showRubies = REAL_MONEY_SHOP_ENABLED || account.profile?.role === 'admin'
  const sections = useMemo(() => ALL_SECTIONS.filter((sc) => sc.key !== 'rubies' || showRubies), [showRubies])
  const bal = account.balances ?? { silver: 0, rubies: 0, essence: 0 }
  // kosmetikos vizualai + nuosavybė — VIENAS šaltinis su Profiliu (cosmeticsStore).
  // Jokių lokalių kopijų: pirkimas atsinaujina ir Shop'e, ir Profilyje iškart.
  const cosStore = useCosmetics()
  // Avataro „pack" peržiūra (veidai, reakcijos su balsu, emocijos)
  const [avPv, setAvPv] = useState<AvatarPreviewState>(AVATAR_PREVIEW_IDLE)
  const cosVis = useMemo(() => {
    const m: Record<string, { imageUrl: string | null; css: string | null; emoji: string | null; kind: string }> = {}
    for (const it of cosStore.items) m[it.id] = { imageUrl: it.imageUrl ?? null, css: it.css ?? null, emoji: it.emoji ?? null, kind: it.kind }
    return m
  }, [cosStore.items])
  const cosOwned = useMemo(() => {
    const set = new Set(cosStore.owned)
    for (const it of cosStore.items) if (it.ownedByDefault) set.add(it.id)
    return set
  }, [cosStore.items, cosStore.owned])
  const equippedIds = useMemo(() => new Set([cosStore.active.avatar, cosStore.active.cardBack, cosStore.activeFrame].filter(Boolean) as string[]), [cosStore.active, cosStore.activeFrame])
  // tikrų card_packs vaizdai (shop pack prekės su payload item_id = pako uuid)
  const [packImgs, setPackImgs] = useState<Record<string, string | null>>(memo?.packImgs ?? {})
  const [packInv, setPackInv] = useState(memo?.packInv ?? 0)
  useEffect(() => { if (items.length) screenCacheSet('shop', { items, deal, starters, packImgs, packInv } satisfies ShopMemo) }, [items, deal, starters, packImgs, packInv])
  const [section, setSection] = useState('packs')
  const [sel, setSel] = useState<Sel | null>(null)
  useEffect(() => { setSelOpenForEsc(!!sel) }, [sel])
  const dlgRef = useDialogFocus<HTMLDivElement>(sel ? () => { playUiClick(); setSel(null) } : undefined, !!sel)
  const [busy, setBusy] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [countdown, setCountdown] = useState('')
  // detalios peržiūros duomenys (kraunami atidarius prekę)
  const [detailCards, setDetailCards] = useState<StarterCard[] | null>(null)
  const [detailFactions, setDetailFactions] = useState<PackFaction[] | null>(null)
  const [detailBusy, setDetailBusy] = useState(false)
  /** Kiekis kiekinėms prekėms (boosteriai): ×1 / ×5 / ×10. */
  const [qty, setQty] = useState(1)
  useEffect(() => {
    const tick = () => {
      const now = new Date(); const mid = new Date(now); mid.setHours(24, 0, 0, 0)
      const mins = Math.max(0, Math.floor((mid.getTime() - now.getTime()) / 60000))
      setCountdown(`${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`)
    }
    tick(); const i = setInterval(tick, 30_000); return () => clearInterval(i)
  }, [])

  const refresh = useCallback(() => {
    getShop().then(setItems)
    void useAccount.getState().refresh({ force: true })
    getDailyDeal().then((d) => setDeal(d?.cards ?? []))
    getStarterDecks().then((s) => setStarters(s ?? []))
    getPackInventory().then((inv) => setPackInv(Object.values(inv).reduce((a, b) => a + b, 0)))
    getActivePacks().then((ps) => setPackImgs(Object.fromEntries(ps.map((pk) => [pk.id, pk.image_url ?? null]))))
    void useCosmetics.getState().refresh({ force: true })
  }, [])
  useEffect(() => { refresh() }, [refresh])
  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), 2200); return () => clearTimeout(t) }, [toast])

  const flash = (m: string, err = false) => { (err ? playError : playSuccess)(); setToast(m) }

  const buyShop = useCallback(async (it: ShopItem, cur: 'silver' | 'rubies', n = 1) => {
    if (busy) return; setBusy(true); playUiClick()
    const r = n > 1 ? await purchaseShopItemBulk(it.id, cur, n) : await purchaseShopItem(it.id, cur)
    if (r && 'ok' in r) {
      const got = r.quantity ?? n
      flash(got > 1 ? t('shop.purchasedN', { name: shopName(it), count: got }) : t('shop.purchased', { name: shopName(it) }))
      onPurchased?.(); refresh()
      if (it.itemType === 'card_finish_kit') void useCardFinishStore.getState().load(true)   // naujas rinkinys iškart matomas kortos peržiūroje
    }
    else if (r && 'error' in r) flash(PURCHASE_ERR_KEY[r.error] ? t(PURCHASE_ERR_KEY[r.error]) : t('shop.buyFailed'), true)
    setBusy(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, refresh, onPurchased])

  const buyDeal = useCallback(async (c: DealCard) => {
    if (busy) return; setBusy(true); playUiClick()
    const r = await buyDailyDealCard(c.id)
    if ('error' in r) flash(r.error === 'not enough gold' ? t('shop.notEnoughSilver') : t('shop.buyFailed'), true)
    else { flash(t('shop.addedToCollection', { name: tc('cosmetic', c.id, 'name', c.name) })); onPurchased?.(); refresh() }
    setBusy(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, refresh, onPurchased])

  const claimStarter = useCallback(async (s: StarterDeck) => {
    if (busy) return; setBusy(true); playUiClick()
    const r = await claimStarterDeck(s.id)
    if ('error' in r) flash(r.error === 'already claimed' ? t('shop.alreadyClaimed') : t('shop.claimFailed'), true)
    else { flash(t('shop.deckCreated')); onPurchased?.(); refresh() }
    setBusy(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busy, refresh, onPurchased])

  // Detalios peržiūros duomenys: starter kaladės sudėtis / boosterio frakcijos
  useEffect(() => {
    setDetailCards(null); setDetailFactions(null); setQty(1)
    if (!sel) return
    let alive = true
    if (sel.t === 'starter') {
      setDetailBusy(true)
      getStarterDeckCards(sel.id).then((cs) => { if (alive) { setDetailCards(cs); setDetailBusy(false) } })
      return () => { alive = false }
    }
    if (sel.t === 'shop') {
      const it = items.find((i) => i.id === sel.id)
      const pid = it?.itemType === 'pack' ? (it.payload[0] as { item_id?: string } | undefined)?.item_id : null
      if (!pid) return
      setDetailBusy(true)
      getPackFactions(pid).then((fs) => { if (alive) { setDetailFactions(fs); setDetailBusy(false) } })
    }
    return () => { alive = false }
  }, [sel, items])

  const shopShown = useMemo(() => {
    const types = SHOP_SECTIONS.find((s) => s.key === section)?.types ?? []
    // shop_items, kurių vienintelė kaina – tikri pinigai, neturi IAP produkto → nerodomi (rubinai – iš iap_products)
    return items.filter((i) => types.includes(i.itemType) && !isRealMoneyOnly(i))
  }, [items, section])

  const selShop = sel?.t === 'shop' ? items.find((i) => i.id === sel.id) ?? null : null
  const selDeal = sel?.t === 'deal' ? deal.find((c) => c.id === sel.id) ?? null : null
  const selStarter = sel?.t === 'starter' ? starters.find((s) => s.id === sel.id) ?? null : null

  // kosmetikos prekės vizualas pagal payload item_id
  const cosIdOf = (it: ShopItem): string | null => {
    if (it.itemType !== 'card_back' && it.itemType !== 'player_avatar' && it.itemType !== 'avatar_frame') return null
    const pid = (it.payload[0] as { item_id?: string } | undefined)?.item_id
    return pid ?? null
  }
  const finishKits = useCardFinishStore((st) => st.kits)
  useEffect(() => { void useCardFinishStore.getState().load() }, [])
  // Kortų efektų rinkiniai: vizualas = numatytoji nugarėlė + pats efektas (kodu, be paveikslėlių)
  const kitFinishOf = (it: ShopItem): CardFinish | null => {
    if (it.itemType !== 'card_finish_kit') return null
    const pid = (it.payload[0] as { item_id?: string } | undefined)?.item_id
    return isCardFinish(pid) ? pid : null
  }
  const kitArt = (f: CardFinish, mode: 'lite' | 'full') => (
    <span className="absolute inset-0 overflow-hidden" style={{ background: `#0d0a14 url('${DEFAULT_CARD_BACK_SRC}') center / cover no-repeat` }}>
      <CardFinishLayer finish={f} mode={mode} seed={f} />
    </span>
  )
  // Avataro balso peržiūra (tik atidarytam avatarui)
  const avOpen = selShop?.itemType === 'player_avatar' ? cosIdOf(selShop) : null
  const avVoice = useAvatarVoicePreview(avOpen && isAvatarPack(avOpen) ? avOpen : null, setAvPv)
  const visOf = (it: ShopItem) => { const id = cosIdOf(it); return id ? cosVis[id] ?? null : null }
  const packImgOf = (it: ShopItem): string | null => {
    if (it.itemType !== 'pack') return null
    const pid = (it.payload[0] as { item_id?: string } | undefined)?.item_id
    return pid ? packImgs[pid] ?? null : null
  }
  const ownedShopItem = (it: ShopItem) => { const id = cosIdOf(it); return id ? cosOwned.has(id) : false }

  // Vienas vertimų šaltinis: jei prekė = kosmetika, imam KOSMETIKOS įrašą
  // (tas pats, kurį rodo Kosmetikos kolekcija), tik tada shop_item.
  const shopName = (it: ShopItem) => {
    const cid = cosIdOf(it)
    const base = tc('shop_item', it.slug, 'name', it.name)
    return cid ? tc('cosmetic', cid, 'name', base) : base
  }
  const shopDesc = (it: ShopItem) => {
    const cid = cosIdOf(it)
    const base = tc('shop_item', it.slug, 'description', it.description)
    return cid ? tc('cosmetic', cid, 'description', base) : base
  }

  // Kategorijų akcentų spalvos (patvirtintas UI — kairė juosta su border-left)
  const SEC_ACCENT: Record<string, string> = {
    packs: 'var(--ravenof-gold)', backs: 'var(--ravenof-fac-mistikos)', avatars: 'var(--ravenof-success)',
    rubies: 'var(--ravenof-danger)', daily: 'var(--ravenof-gold-bright)', starter: 'var(--ravenof-rar-epic)', decks: 'var(--ravenof-rar-epic)',
  }

  // ── Vaizdai: NIEKADA nekarpom prekės paveikslo (object-contain), o tuščią vietą
  //    užpildo tas pats vaizdas — išblukintas ir patamsintas (letterbox be juodų juostų).
  const artFull = (src: string, w: number, pos = '50% 35%') => (
    <>
      <span className="absolute inset-0" style={{ backgroundImage: `url('${src}')`, backgroundSize: 'cover', backgroundPosition: pos, filter: 'blur(16px) brightness(.4) saturate(.85)', transform: 'scale(1.25)' }} />
      <SmartImg src={src} width={w} className="absolute inset-0 w-full h-full" style={{ objectFit: 'contain' }} />
    </>
  )
  const priceRow = (silver?: number | null, rubies?: number | null, state?: { label: string; color: string } | null) => (
    <div className="relative shrink-0 flex items-center justify-center" style={{ gap: f(5, 8), padding: D ? '0 10px' : '6px 4px', height: D ? 44 : undefined, borderTop: '1px solid var(--ravenof-border-hairline)', background: 'rgba(7,6,10,.6)' }}>
      {state ? <span style={{ font: `700 ${f(11, 14)}px var(--ravenof-font-body)`, color: state.color }}>{state.label}</span> : <>
        {silver != null && <>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`${RAVENOF_ASSET}/currencies/cur-silver.png?v=2`} alt="" style={{ width: f(14, 18), height: f(14, 18), objectFit: 'contain' }} /><span style={{ font: `700 ${f(11, 15)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-primary)', fontVariantNumeric: 'tabular-nums' }}>{D ? formatNumber(silver) : silver}</span></>}
        {silver != null && rubies != null && <span style={{ color: 'var(--ravenof-text-secondary)', fontSize: f(9, 13) }}>/</span>}
        {rubies != null && <>{/* eslint-disable-next-line @next/next/no-img-element */}<img src={`${RAVENOF_ASSET}/currencies/cur-rubies.png?v=2`} alt="" style={{ width: f(13, 16), height: f(14, 18), objectFit: 'contain' }} /><span style={{ font: `700 ${f(11, 15)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-primary)', fontVariantNumeric: 'tabular-nums' }}>{D ? formatNumber(rubies) : rubies}</span></>}
      </>}
    </div>
  )

  const tileFrame = (key: string | number, onOpen: () => void, art: React.ReactNode, name: string, sub: string | null, price: React.ReactNode, dim = false, aspect = '3 / 4') => D ? (
    // Desktop: vaizdas (fiksuota proporcija, nekarpomas) · pavadinimas iki 2 eil. · aprašas · kaina VISADA apačioje
    <button key={key} onClick={onOpen} title={name} className="ravenof-press relative flex flex-col overflow-hidden text-left" style={{ border: '1px solid var(--ravenof-border-hairline)', background: 'var(--ravenof-bg-surface-2)', cursor: 'pointer', opacity: dim ? 0.62 : 1, padding: 0, height: '100%' }}>
      <span className="relative block w-full overflow-hidden" style={{ aspectRatio: aspect }}>{art}</span>
      <span className="flex flex-col flex-1" style={{ padding: '10px 12px 12px', gap: 4, minHeight: 0 }}>
        <span className="rvn-clamp2" style={{ font: '700 15px/1.25 var(--ravenof-font-display)', color: 'var(--ravenof-text-primary)', letterSpacing: '.02em' }}>{name}</span>
        {sub && <span className="rvn-clamp2" style={{ font: '400 13.5px/1.35 var(--ravenof-font-body)', color: 'var(--ravenof-text-secondary)' }}>{sub}</span>}
      </span>
      {price}
    </button>
  ) : (
    <button key={key} onClick={onOpen} className="ravenof-press relative flex flex-col overflow-hidden text-left" style={{ minHeight: 0, border: '1px solid var(--ravenof-border-hairline)', background: 'var(--ravenof-bg-surface-2)', cursor: 'pointer', opacity: dim ? 0.6 : 1, padding: 0 }}>
      {/* overflow-hidden: artFull išblukintas fonas (scale 1.25) kitaip išlenda žemyn ir, būdamas absolute, uždengia kainos juostą */}
      <span className="relative block w-full overflow-hidden" style={{ aspectRatio: '3 / 4', minHeight: 90 }}>
        {art}
        <span className="absolute inset-0 pointer-events-none" style={{ background: 'linear-gradient(180deg, transparent 40%, rgba(7,6,10,.9))' }} />
        <span className="absolute" style={{ left: 8, bottom: 5, right: 6 }}>
          <span className="block truncate" style={{ font: '700 12px var(--ravenof-font-display)', color: 'var(--ravenof-text-primary)', textTransform: 'uppercase', letterSpacing: '.03em' }}>{name}</span>
          {sub && <span className="block truncate" style={{ font: '400 9.5px var(--ravenof-font-body)', color: 'var(--ravenof-text-secondary)' }}>{sub}</span>}
        </span>
      </span>
      {price}
    </button>
  )

  // ── Detali prekės peržiūra (dviejų stulpelių: vaizdas | info + pirkimas) ──
  // Landscape ekrane šonuose buvo daug tuščios vietos, o pirkimo mygtukus
  // reikėdavo pasiekti slenkant. Dabar: kairėje – vaizdas, dešinėje – info
  // (slenkasi TIK vidinis sąrašas), o veiksmų juosta visada matoma apačioje.
  const confirmDialog = (() => {
    if (!sel) return null
    const close = () => { playUiClick(); setSel(null) }
    let name = '', sub: string | null = null
    let heroSrc: string | null = null
    let details: React.ReactNode = null
    let heroNode: React.ReactNode = null
    const actions: React.ReactNode[] = []
    let qtyRow: React.ReactNode = null

    const sectionTitle = (txt: string) => (
      <div style={{ font: `600 ${f(9.5, 12)}px var(--ravenof-font-body)`, letterSpacing: 1.4, textTransform: 'uppercase', color: 'var(--ravenof-gold)', marginBottom: f(5, 8) }}>{txt}</div>
    )
    const buyBtn = (key: string, label: string, enoughRaw: boolean, onClick: () => void, danger = false) => {
      // Kol balansai nepakrauti — pirkti negalima (ne "neuztenka", o "kraunasi")
      const enough = balLoaded && enoughRaw
      return (
      <button key={key} onClick={() => { if (balLoaded) onClick() }} disabled={busy || !enough} aria-busy={!balLoaded || busy}
        style={{ flex: D ? '0 0 auto' : 1, minWidth: f(120, 180), minHeight: D ? DT.cta : undefined, textAlign: 'center', font: `700 ${f(11, 14)}px var(--ravenof-font-display)`, letterSpacing: 1,
          color: enough ? (danger ? 'var(--ravenof-text-primary)' : 'var(--ravenof-on-gold)') : '#5e5868',
          background: enough ? (danger ? 'linear-gradient(180deg,#a53a47,var(--ravenof-danger))' : 'var(--ravenof-grad-gold)') : 'var(--ravenof-bg-elevated)',
          padding: D ? '0 24px' : 11, border: 0, cursor: enough ? 'pointer' : 'default',
          clipPath: 'polygon(7px 0,100% 0,calc(100% - 7px) 100%,0 100%)', textTransform: 'uppercase' }}>
        {busy || !balLoaded ? '…' : label}
      </button>
    ) }
    const stateBox = (key: string, txt: string, color: string, border: string) => (
      <div key={key} style={{ flex: D ? '0 0 auto' : 1, textAlign: 'center', font: `700 ${f(11, 14)}px var(--ravenof-font-display)`, color, border: `1px solid ${border}`, padding: D ? '0 24px' : 11, minHeight: D ? DT.cta : undefined, minWidth: D ? 180 : undefined, display: D ? 'flex' : undefined, alignItems: 'center', justifyContent: 'center' }}>{txt}</div>
    )

    if (selShop) {
      name = shopName(selShop); sub = shopDesc(selShop)
      heroSrc = packImgOf(selShop) ?? visOf(selShop)?.imageUrl ?? null
      const selKit = kitFinishOf(selShop)
      if (selKit) heroNode = kitArt(selKit, 'full')
      const avId = selShop.itemType === 'player_avatar' ? cosIdOf(selShop) : null
      const avPack = avId && isAvatarPack(avId) ? avId : null
      const avEmo = avPack ? cosStore.items.find((c) => c.id === avPack)?.emotions ?? null : null
      if (avPack) heroNode = <AvatarPackStage id={avPack} base={heroSrc} emotions={avEmo} state={avPv} onPoke={avVoice.ready ? avVoice.speak : undefined} />
      const stack = isStackable(selShop.itemType) && !ownedShopItem(selShop)
      details = (
        <>
          <div>
            {sectionTitle(t('shop.detail.contents'))}
            <div className="flex flex-col" style={{ gap: 4 }}>
              {selShop.payload.map((pl, pi) => (
                <span key={pi} className="px-2 py-1" style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid var(--ravenof-border-hairline)', padding: D ? '8px 12px' : undefined }}>{selShop.itemType === 'card_finish_kit' ? <span style={{ font: `500 ${f(10.5, 15)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-primary)' }}>{t('shop.finishKit.contents')}</span> : <RewardChip it={pl} size={f(15, 20)} textSize={f(10.5, 15)} />}</span>
              ))}
            </div>
          </div>
          {selShop.itemType === 'card_finish_kit' && (
            <p style={{ margin: '12px 0 0', font: `400 ${f(10.5, 14)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', lineHeight: 1.6 }}>
              {t('shop.finishKit.howTo')}{' '}
              <strong style={{ color: 'var(--ravenof-text-primary)' }}>{t('shop.finishKit.have', { n: finishKits[kitFinishOf(selShop) ?? 'silver'] ?? 0 })}</strong>
            </p>
          )}
          {selShop.itemType === 'pack' && (
            <div style={{ marginTop: 12 }}>
              {sectionTitle(t('shop.detail.packRules'))}
              <ul style={{ margin: 0, padding: '0 0 0 16px', font: `400 ${f(10.5, 14)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', lineHeight: 1.6 }}>
                <li>{t('progression.choice.rule1')}</li>
                <li>{t('progression.choice.rule2')}</li>
                <li>{t('progression.choice.rule3')}</li>
                <li>{t('shop.detail.dupNote')}</li>
              </ul>
            </div>
          )}
          {selShop.itemType === 'pack' && (
            <div style={{ marginTop: 12 }}>
              {sectionTitle(t('shop.detail.packFactions'))}
              {detailFactions === null
                ? <div style={{ font: `400 ${f(11, 14)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}>{detailBusy ? t('shop.detail.loading') : ''}</div>
                : detailFactions.length === 0
                  ? <div style={{ font: `400 ${f(11, 14)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}>{t('shop.detail.allFactions')}</div>
                  : <div className="flex flex-wrap" style={{ gap: 5 }}>
                      {detailFactions.map((f) => (
                        <span key={f.id} className="px-2 py-1" style={{ font: `600 ${D ? 13.5 : 10.5}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-primary)', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--ravenof-border-hairline)' }}>
                          {tc('faction', String(f.id), 'name', f.name)}
                        </span>
                      ))}
                    </div>}
            </div>
          )}
        </>
      )
      if (stack) {
        qtyRow = (
          <div className="flex items-center" style={{ gap: 6 }}>
            <span style={{ font: `600 ${f(9.5, 12)}px var(--ravenof-font-body)`, letterSpacing: 1.2, textTransform: 'uppercase', color: 'var(--ravenof-text-secondary)', marginRight: D ? 4 : 0 }}>{t('shop.detail.quantity')}</span>
            {[1, 5, 10].map((n) => {
              const on = qty === n
              return (
                <button key={n} onClick={() => { playUiClick(); setQty(n) }} className="ravenof-press"
                  style={{ font: `700 ${f(11, 14)}px var(--ravenof-font-display)`, color: on ? 'var(--ravenof-on-gold)' : 'var(--ravenof-text-secondary)',
                    background: on ? 'var(--ravenof-grad-gold)' : 'transparent', border: `1px solid ${on ? 'transparent' : 'var(--ravenof-border-strong)'}`,
                    padding: D ? '0 16px' : '5px 12px', minHeight: D ? DT.ctlSm : undefined, minWidth: D ? 56 : undefined, cursor: 'pointer' }} aria-pressed={on}>×{n}</button>
              )
            })}
          </div>
        )
      }
      if (ownedShopItem(selShop)) {
        const cid = cosIdOf(selShop)
        const equipped = !!cid && equippedIds.has(cid)
        if (equipped) {
          actions.push(stateBox('own', `★ ${t('profile.cosmetics.selectedBadge')}`, 'var(--ravenof-gold-bright)', 'var(--ravenof-border-gold)'))
        } else if (cid && (selShop.itemType === 'card_back' || selShop.itemType === 'player_avatar' || selShop.itemType === 'avatar_frame')) {
          // TURIMA, bet neaktyvi → „NAUDOTI" — tas pats kanoninis kelias kaip Profilyje
          actions.push(buyBtn('use', t('shop.useCta'), true, () => {
            const st = useCosmetics.getState()
            void (selShop.itemType === 'player_avatar' ? st.setActiveAvatar(cid) : selShop.itemType === 'avatar_frame' ? st.setActiveAvatarFrame(cid) : st.setActiveCardBack(cid))
              .then((r) => { if (r.ok) flash(t('profile.cosmetics.selectedToast', { name: shopName(selShop) })); else flash(t('profile.cosmetics.failedToast'), true) })
          }))
        } else {
          actions.push(stateBox('own', t('shop.ownedEquip'), 'var(--ravenof-success-bright)', '#6F856255'))
        }
      }
      else {
        const n = stack ? qty : 1
        if (selShop.prices.silver != null) {
          const total = selShop.prices.silver * n
          actions.push(buyBtn('s', t('shop.buyGold', { price: total }), bal.silver >= total, () => { if (bal.silver >= total) void buyShop(selShop, 'silver', n).then(() => setSel(null)) }))
        }
        if (selShop.prices.rubies != null) {
          const total = selShop.prices.rubies * n
          actions.push(buyBtn('r', t('shop.buyRubies', { price: total }), bal.rubies >= total, () => { if (bal.rubies >= total) void buyShop(selShop, 'rubies', n).then(() => setSel(null)) }, true))
        }
        if (selShop.prices.real_money != null && selShop.prices.silver == null && selShop.prices.rubies == null) {
          actions.push(stateBox('rm', t('shop.comingSoon', { price: selShop.prices.real_money.toFixed(2) }), 'var(--ravenof-text-secondary)', 'var(--ravenof-border-strong)'))
        }
      }
    } else if (selDeal) {
      name = tc('cosmetic', selDeal.id, 'name', selDeal.name); sub = t('shop.dailyDealInfo')
      heroSrc = selDeal.imageUrl
      details = selDeal.rarity ? (
        <div>
          {sectionTitle(t('shop.detail.rarity'))}
          <span className="px-2 py-1 inline-block" style={{ font: `600 ${f(10.5, 14)}px var(--ravenof-font-body)`, color: ravenofRarityColor(selDeal.rarity), border: `1px solid ${ravenofRarityColor(selDeal.rarity)}55` }}>{selDeal.rarity}</span>
        </div>
      ) : null
      if (selDeal.bought) actions.push(stateBox('b', t('shop.purchasedShort'), 'var(--ravenof-success-bright)', '#6F856255'))
      else actions.push(buyBtn('buy', t('shop.buyGold', { price: selDeal.priceGold }), bal.silver >= selDeal.priceGold, () => { if (bal.silver >= selDeal.priceGold) void buyDeal(selDeal).then(() => setSel(null)) }))
    } else if (selStarter) {
      name = tc('starter_deck', selStarter.id, 'name', selStarter.name)
      sub = selStarter.description ? tc('starter_deck', selStarter.id, 'description', selStarter.description) : t('shop.starterInfo')
      heroSrc = selStarter.imageUrl
      const total = (detailCards ?? []).reduce((n, c) => n + c.quantity, 0) || selStarter.cardCount
      details = (
        <>
          <div className="flex items-center" style={{ gap: 8 }}>
            {sectionTitle(t('shop.detail.deckContents'))}
            <div className="flex-1" />
            <div style={{ font: `400 ${f(10.5, 13.5)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', marginBottom: f(5, 8) }}>{t('shop.detail.cards', { count: total, target: total })}</div>
          </div>
          <div style={{ border: '1px solid var(--ravenof-border-hairline)', background: 'rgba(7,6,10,.5)' }}>
            {detailCards === null
              ? <div className="text-center" style={{ font: `400 ${f(11, 14)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', padding: f(10, 16) }}>{t('shop.detail.loading')}</div>
              : detailCards.length === 0
                ? <div className="text-center" style={{ font: `400 ${f(11, 14)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', padding: f(10, 16) }}>{t('shop.detail.empty')}</div>
                : detailCards.map((c) => (
                    <div key={c.id} className="flex items-center" style={{ gap: 8, padding: D ? '7px 12px' : '4px 8px', borderBottom: '1px solid var(--ravenof-border-hairline)' }}>
                      <span style={{ width: f(22, 30), textAlign: 'right', font: `700 ${f(10.5, 14)}px var(--ravenof-font-body)`, color: 'var(--ravenof-gold)' }}>{c.quantity}×</span>
                      <span className="flex-1 truncate" style={{ font: `500 ${f(11, 14.5)}px var(--ravenof-font-body)`, color: c.rarityColor ?? 'var(--ravenof-text-primary)' }}>{c.name}</span>
                      {c.gold != null && <span className="flex items-center" style={{ gap: 4, font: `600 ${f(10, 13)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={`${RAVENOF_ASSET}/currencies/cur-silver.png?v=2`} alt="" style={{ width: f(11, 14), height: f(11, 14), objectFit: 'contain' }} />{c.gold}
                      </span>}
                    </div>
                  ))}
          </div>
        </>
      )
      const enough = selStarter.priceGold <= 0 || bal.silver >= selStarter.priceGold
      if (selStarter.claimed) actions.push(stateBox('c', t('shop.claimedShort'), 'var(--ravenof-success-bright)', '#6F856255'))
      else actions.push(buyBtn('buy', selStarter.priceGold > 0 ? t('shop.buyGold', { price: selStarter.priceGold }) : t('shop.claimFree'), enough,
        () => { if (enough) void claimStarter(selStarter).then(() => setSel(null)) }))
    }

    const nQty = selShop && isStackable(selShop.itemType) && !ownedShopItem(selShop) ? qty : 1
    const insufficient = balLoaded && ((selShop && !ownedShopItem(selShop) && selShop.prices.silver != null && bal.silver < selShop.prices.silver * nQty && (selShop.prices.rubies == null || bal.rubies < selShop.prices.rubies * nQty))
      || (selDeal && !selDeal.bought && bal.silver < selDeal.priceGold)
      || (selStarter && !selStarter.claimed && selStarter.priceGold > 0 && bal.silver < selStarter.priceGold))

    // Avataras: vietoj sudėties sąrašo – portretas ir viena atsitiktinė frazė
    if (selShop && heroNode && selShop.itemType === 'player_avatar') {
      details = <AvatarPackControls state={avPv} ready={avVoice.ready} mute={avVoice.mute} onSpeak={avVoice.speak} desktop={D} />
    }

    if (D) {
      // Desktop: centruotas dialogas — header (pavadinimas + ×) · body (vaizdas | detalės) · footer (veiksmai pagal turinį)
      const heroAspect = selShop?.itemType === 'player_avatar' ? '1 / 1' : selShop?.itemType === 'avatar_frame' ? '6 / 7' : '3 / 4'
      return (
        <>
          <div className="rvn-dlg-backdrop" style={{ zIndex: 85, position: 'absolute' }} onClick={close} />
          <div ref={dlgRef} role="dialog" aria-modal="true" aria-label={name} tabIndex={-1} className="rvn-dlg" style={{ position: 'absolute', zIndex: 86, width: 'min(920px, calc(100% - 48px))', maxHeight: 'calc(100% - 48px)' }}>
            <div className="rvn-dlg-head">
              <div style={{ flex: 1, minWidth: 0 }}>
                <h2 className="rvn-dlg-title">{name}</h2>
                {sub && <div className="rvn-dlg-sub">{sub}</div>}
              </div>
              <button type="button" data-dlg-close="1" className="rvn-dlg-close" onClick={close} aria-label={t('common.close')}><X size={20} /></button>
            </div>
            <div className="rvn-dlg-body ravenof-scroll" style={{ display: 'flex', gap: 24, alignItems: 'flex-start' }}>
              <div className="relative shrink-0 overflow-hidden" style={{ width: 300, aspectRatio: heroAspect, border: '1px solid var(--ravenof-border-hairline)', background: 'rgba(7,6,10,.7)', borderRadius: heroAspect === '1 / 1' ? '50%' : 0, ...(heroNode ? { position: 'sticky', top: 0 } : null) }}>
                {heroNode ?? (heroSrc ? artFull(heroSrc, 700, '50% 30%') : <span className="absolute inset-0 flex items-center justify-center" style={{ background: 'linear-gradient(160deg,#1a1325,#0a0810)' }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {selShop?.itemType === 'rubies_bundle' ? <img src={`${RAVENOF_ASSET}/currencies/cur-rubies.png?v=2`} alt="" style={{ width: 96, height: 96, objectFit: 'contain' }} /> : <span style={{ fontSize: 56 }}>🛒</span>}
                </span>)}
              </div>
              <div className="flex-1 min-w-0 flex flex-col" style={{ gap: 16 }}>
                {details}
                {qtyRow}
              </div>
            </div>
            <div className="rvn-dlg-foot" style={{ justifyContent: 'space-between' }}>
              <div className="min-w-0" style={{ font: '400 14px var(--ravenof-font-body)', color: insufficient ? 'var(--ravenof-danger-bright)' : 'var(--ravenof-gold)' }} role="status">
                {insufficient ? t('shop.notEnoughSilver') : toast ?? ''}
              </div>
              <div className="flex items-center flex-wrap" style={{ gap: 10, justifyContent: 'flex-end' }}>
                <button onClick={close} className="rvn-d-btn rvn-d-btn-ghost">{t('common.cancel')}</button>
                {actions}
              </div>
            </div>
          </div>
        </>
      )
    }

    return (
      <>
        <div className="absolute inset-0" style={{ zIndex: 85, background: 'rgba(4,3,7,.78)', backdropFilter: 'blur(3px)' }} onClick={close} />
        <div className="ravenof-panel flex" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', zIndex: 86,
          width: 700, maxWidth: '94vw', height: 'min(78vh, 460px)', padding: 18, gap: 16, animation: 'ravenofFound .3s ease' }}>
          {/* KAIRĖ: pilnas prekės vaizdas */}
          <div className="relative shrink-0 overflow-hidden" style={{ width: 236, maxWidth: '38%', border: '1px solid var(--ravenof-border-hairline)', background: 'rgba(7,6,10,.7)' }}>
            {heroNode ?? (heroSrc ? artFull(heroSrc, 700, '50% 30%') : <span className="absolute inset-0 flex items-center justify-center" style={{ fontSize: 40, background: 'linear-gradient(160deg,#1a1325,#0a0810)' }}>🛒</span>)}
          </div>

          {/* DEŠINĖ: info + visada matoma veiksmų juosta */}
          <div className="flex-1 flex flex-col min-w-0">
            <div className="shrink-0">
              <div style={{ font: '700 15px var(--ravenof-font-display)', letterSpacing: '.5px', color: 'var(--ravenof-text-primary)' }}>{name}</div>
              {sub && <div style={{ font: '400 11.5px var(--ravenof-font-body)', color: 'var(--ravenof-text-secondary)', marginTop: 4, maxHeight: 48, overflow: 'hidden' }}>{sub}</div>}
            </div>
            {/* vidinis slinkimas TIK detalėms (mygtukai lieka vietoje) */}
            <div className="flex-1 min-h-0 overflow-y-auto ravenof-scroll" style={{ marginTop: 10, paddingRight: 4 }}>{details}</div>
            {insufficient && <div className="shrink-0" style={{ font: '400 11px var(--ravenof-font-body)', color: 'var(--ravenof-danger)', marginTop: 8 }}>{t('shop.notEnoughSilver')}</div>}
            {toast && <div className="shrink-0" style={{ font: '400 11px var(--ravenof-font-body)', color: 'var(--ravenof-gold)', marginTop: 8 }}>{toast}</div>}
            {qtyRow && <div className="shrink-0" style={{ marginTop: 10 }}>{qtyRow}</div>}
            <div className="shrink-0 flex flex-wrap" style={{ gap: 8, marginTop: 10 }}>
              <button onClick={close} style={{ width: 96, textAlign: 'center', font: '700 11px var(--ravenof-font-display)', letterSpacing: 1, color: 'var(--ravenof-text-secondary)', border: '1px solid var(--ravenof-border-strong)', background: 'none', padding: 11, cursor: 'pointer', textTransform: 'uppercase' }}>{t('common.cancel')}</button>
              {actions}
            </div>
          </div>
        </div>
      </>
    )
  })()

  if (typeof document === 'undefined') return null

  return createPortal(
    <div className="ravenof-body rvn-menu-bg" role={D ? 'dialog' : undefined} aria-label={D ? t('shop.title') : undefined} style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 'var(--rvn-rail-w)', zIndex: 60, display: 'flex', flexDirection: 'column', padding: D ? '0 var(--rvn-page-px) 24px' : '10px 20px 12px 16px', paddingRight: D ? 'var(--rvn-page-px)' : 'max(20px, env(safe-area-inset-right, 0px))', animation: 'ravenofIn .3s ease', borderLeft: '1px solid rgba(212,163,59,0.18)' }}>
      <div className={D ? 'rvn-d-page flex flex-col' : 'contents'} style={D ? { flex: 1, minHeight: 0 } : undefined}>
      {/* ── Antraštė ── */}
      <div className="flex items-center shrink-0" style={{ gap: f(10, 16), paddingBottom: f(8, 0), paddingTop: D ? 0 : 'env(safe-area-inset-top, 0px)', height: D ? 'var(--rvn-header-h)' : undefined }}>
        <div className={D ? 'rvn-d-h1' : undefined} style={D ? { textTransform: 'uppercase' } : { font: '700 15px var(--ravenof-font-display)', letterSpacing: 1, textTransform: 'uppercase', color: 'var(--ravenof-text-primary)' }}>{t('shop.title')}</div>
        <div className="flex-1" />
        <div className={D ? 'ravenof-pill' : 'flex items-center'} style={D ? undefined : { gap: 5, font: '600 11px var(--ravenof-font-body)', color: 'var(--ravenof-text-primary)' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${RAVENOF_ASSET}/currencies/cur-silver.png?v=2`} alt="" style={{ width: 14, height: 14, objectFit: 'contain' }} />{balLoaded ? formatNumber(bal.silver) : '—'}
        </div>
        <div className={D ? 'ravenof-pill' : 'flex items-center'} style={D ? undefined : { gap: 5, font: '600 11px var(--ravenof-font-body)', color: 'var(--ravenof-text-primary)' }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`${RAVENOF_ASSET}/currencies/cur-rubies.png?v=2`} alt="" style={{ width: 13, height: 14, objectFit: 'contain' }} />{balLoaded ? formatNumber(bal.rubies) : '—'}
        </div>
        {D && <button type="button" className="rvn-dlg-close ravenof-press" style={{ width: 42, height: 42 }} onClick={() => { playUiClick(); onClose() }} aria-label={t('common.close')}><X size={20} /></button>}
      </div>

      <div className="flex-1 flex min-h-0" style={{ gap: f(12, 24) }}>
        {/* ── KAIRĖ: kategorijos ── */}
        <div className="flex flex-col shrink-0" style={{ width: f(128, 220), gap: f(4, 8) }}>
          <div className="flex-1 min-h-0 overflow-y-auto ravenof-scroll flex flex-col" style={{ gap: f(4, 6) }}>
            {sections.map((sc) => {
              const active = section === sc.key
              return (
                <button key={sc.key} onClick={() => { playUiClick(); setSection(sc.key); setSel(null); setToast(null) }}
                  aria-pressed={active}
                  className="ravenof-press flex items-center shrink-0 text-left" style={{ gap: 8, padding: D ? '0 14px' : '9px 10px', minHeight: f(36, 46),
                    border: `1px solid ${active ? 'var(--ravenof-border-strong)' : 'var(--ravenof-border-hairline)'}`,
                    borderLeft: `2px solid ${SEC_ACCENT[sc.key] ?? 'var(--ravenof-border-strong)'}`,
                    background: active ? 'var(--ravenof-bg-surface)' : 'transparent', cursor: 'pointer' }}>
                  <span style={{ font: `600 ${f(11, 15)}px var(--ravenof-font-body)`, color: active ? 'var(--ravenof-text-primary)' : 'var(--ravenof-text-secondary)' }}>{t(sc.labelKey).replace(/^[^\p{L}]+\s*/u, '')}</span>
                </button>
              )
            })}
          </div>
          {packInv > 0 && (
            <button type="button" onClick={() => { playUiClick(); setPackFlow(true) }}
              className="ravenof-press shrink-0 block w-full text-center" style={{ font: `700 ${f(10, 13)}px var(--ravenof-font-display)`, letterSpacing: 1, color: 'var(--ravenof-on-gold)', background: 'var(--ravenof-grad-gold)', border: 'none', cursor: 'pointer', padding: D ? '14px 8px' : '8px 6px', clipPath: 'polygon(6px 0,100% 0,calc(100% - 6px) 100%,0 100%)', textTransform: 'uppercase' }}>
              {t('shop.openPacks', { count: packInv })}
            </button>
          )}
        </div>

        {/* ── CENTRAS ── */}
        <div className="flex-1 flex flex-col min-w-0" style={{ gap: f(8, 16) }}>
          {/* Dienos pasiūlymo juosta → Dienos kortos */}
          <button onClick={() => { playUiClick(); setSection('daily'); setSel(null) }} className="ravenof-press relative shrink-0 overflow-hidden text-left" style={{ height: f(56, 76), border: '1px solid rgba(212,163,59,.35)', clipPath: 'polygon(0 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%)', cursor: 'pointer', background: 'none', padding: 0, width: '100%' }}>
            <span className="absolute inset-0" style={{ background: `url('${RAVENOF_ASSET}/modes/mode-ranked.webp') no-repeat 50% 30% / cover` }} />
            <span className="absolute inset-0" style={{ background: 'linear-gradient(90deg,rgba(7,6,10,.94) 30%,rgba(7,6,10,.4))' }} />
            <span className="relative h-full flex items-center" style={{ gap: 12, padding: D ? '0 24px' : '0 14px' }}>
              <span>
                <span className="block" style={{ font: `500 ${f(8.5, 12)}px var(--ravenof-font-body)`, letterSpacing: 2, color: 'var(--ravenof-gold)', textTransform: 'uppercase' }}>{t('shop.dailyOffer')}</span>
                <span className="block" style={{ font: `700 ${f(13, 20)}px var(--ravenof-font-display)`, color: 'var(--ravenof-text-primary)' }}>{t('shop.sections.daily').replace(/^[^\p{L}]+\s*/u, '')}</span>
              </span>
              <span className="flex-1" />
              <span style={{ font: `400 ${f(10.5, 14)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}>{t('shop.endsIn')} {countdown}</span>
            </span>
          </button>

          {/* Prekės */}
          <div className="flex-1 min-h-0 overflow-y-auto ravenof-scroll">
            {section === 'rubies' && showRubies ? (
              <RubyPacks desktop={D} onToast={(m) => setToast(m)} onPurchased={() => { refresh(); onPurchased?.() }} />
            ) : section === 'daily' ? (
              deal.length === 0 ? <p className="text-center py-8" style={{ font: `400 ${f(11, 15)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}>{t('shop.dealLoading')}</p> : (
                <div className={D ? 'rvn-d-grid' : 'grid content-start'} style={D ? { '--min': `${DT.card.collection[0]}px`, '--max': `${DT.card.collection[1]}px`, justifyContent: 'start' } as React.CSSProperties : { gridTemplateColumns: 'repeat(auto-fill, minmax(118px, 1fr))', gap: 8 }}>
                  {deal.map((c) => tileFrame(c.id, () => { playUiClick(); setSel({ t: 'deal', id: c.id }); setToast(null) },
                    c.imageUrl ? artFull(c.imageUrl, 300) : <span className="absolute inset-0 flex items-center justify-center text-3xl" style={{ background: 'var(--ravenof-bg-surface)' }}>🎴</span>,
                    tc('cosmetic', c.id, 'name', c.name), gcRarity(c.rarity),
                    priceRow(c.bought ? null : c.priceGold, null, c.bought ? { label: t('shop.purchasedShort'), color: 'var(--ravenof-success-bright)' } : null), c.bought, '1044 / 1416'))}
                </div>
              )
            ) : section === 'starter' ? (
              <div className={D ? 'rvn-d-grid' : 'grid content-start'} style={D ? { '--min': `${DT.card.product[0]}px`, '--max': `${DT.card.product[1]}px`, justifyContent: 'start' } as React.CSSProperties : { gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
                {starters.map((st) => tileFrame(st.id, () => { playUiClick(); setSel({ t: 'starter', id: st.id }); setToast(null) },
                  st.imageUrl ? artFull(st.imageUrl, 320) : <span className="absolute inset-0 flex items-center justify-center text-3xl" style={{ background: 'var(--ravenof-bg-surface)' }}>🃏</span>,
                  tc('starter_deck', st.id, 'name', st.name), st.faction ?? null,
                  priceRow(st.claimed ? null : (st.priceGold > 0 ? st.priceGold : null), null, st.claimed ? { label: t('shop.claimedShort'), color: 'var(--ravenof-success-bright)' } : st.priceGold <= 0 ? { label: t('shop.free'), color: 'var(--ravenof-success-bright)' } : null), st.claimed))}
              </div>
            ) : (
              <>
                {shopShown.length === 0 && <p className="text-center py-8" style={{ font: `400 ${f(11, 15)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}>{t('shop.categoryEmpty')}</p>}
                <div className={D ? 'rvn-d-grid' : 'grid content-start'} style={D
                  ? { '--min': `${section === 'avatars' ? DT.card.avatar[0] + 30 : section === 'rubies' ? 200 : DT.card.product[0]}px`, '--max': `${section === 'avatars' ? DT.card.avatar[1] + 40 : section === 'rubies' ? 240 : DT.card.product[1]}px`, justifyContent: 'start' } as React.CSSProperties
                  : { gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 8 }}>
                  {shopShown.map((it) => {
                    const vis = visOf(it)
                    const packImg = packImgOf(it)
                    const owned = ownedShopItem(it)
                    const cid = cosIdOf(it)
                    const equipped = !!cid && equippedIds.has(cid)
                    const kitF = kitFinishOf(it)
                    const art = kitF
                      ? kitArt(kitF, 'lite')
                      : packImg
                      ? artFull(packImg, 340)
                      : vis?.imageUrl
                        ? artFull(vis.imageUrl, 340)
                        : vis?.css
                          // CSS kosmetika — NE tuščia panelė: fonas + rėmelis + centrinė emblema
                          ? <span className="absolute inset-0" style={{ background: vis.css }}>
                              <span aria-hidden className="absolute" style={{ inset: 8, border: '1px solid rgba(240,180,41,0.35)', borderRadius: 6 }} />
                              <span aria-hidden className="absolute" style={{ left: '50%', top: '50%', width: '32%', aspectRatio: '1', borderRadius: 999, border: '1.5px solid rgba(240,180,41,0.5)', transform: 'translate(-50%,-50%) rotate(45deg)' }} />
                            </span>
                          : D && it.itemType === 'rubies_bundle'
                            // Desktop rubinų pasiūlymas: kompaktiškas – rubino ženklas vietoj tuščios panelės su krepšeliu
                            ? <span className="absolute inset-0 flex items-center justify-center" style={{ background: 'radial-gradient(circle at 50% 45%, rgba(180,68,79,.28), transparent 62%), linear-gradient(160deg,#1a1325,#0a0810)' }}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={`${RAVENOF_ASSET}/currencies/cur-rubies.png?v=2`} alt="" style={{ width: 64, height: 64, objectFit: 'contain', filter: 'drop-shadow(0 0 14px rgba(180,68,79,.55))' }} />
                              </span>
                            : <span className="absolute inset-0 flex items-center justify-center" style={{ background: 'linear-gradient(160deg,#1a1325,#0a0810)', fontSize: 28 }}>{vis?.emoji ?? '🛒'}</span>
                    const aspect = it.itemType === 'player_avatar' ? '1 / 1' : it.itemType === 'avatar_frame' ? '6 / 7' : it.itemType === 'rubies_bundle' ? '16 / 9' : it.itemType === 'card_back' ? '1044 / 1416' : '3 / 4'
                    return tileFrame(it.id, () => { playUiClick(); setSel({ t: 'shop', id: it.id }); setToast(null) }, art,
                      shopName(it), shopDesc(it),
                      priceRow(owned ? null : it.prices.silver, owned ? null : it.prices.rubies,
                        equipped ? { label: `★ ${t('profile.cosmetics.selectedBadge')}`, color: 'var(--ravenof-gold-bright)' }
                        : owned ? { label: t('shop.owned'), color: 'var(--ravenof-success-bright)' }
                        : (it.prices.silver == null && it.prices.rubies == null && it.prices.real_money != null ? { label: `€${it.prices.real_money.toFixed(2)}`, color: 'var(--ravenof-text-secondary)' } : null)), owned, aspect)
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      </div>
      {confirmDialog}
      {toast && !sel && (
        <div className="ravenof-toast" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: 'calc(18px + env(safe-area-inset-bottom, 0px))', zIndex: 160 }}>{toast}</div>
      )}
      {packFlow && <PackOpenFlow onClose={() => setPackFlow(false)} onChanged={() => { refresh(); onPurchased?.() }} />}
    </div>,
    document.body,
  )
}

/** Retumo etiketė daily kortoms (LT pavadinimas iš DB — rodom kaip yra). */
function gcRarity(r: string | null): string | null { return r }
