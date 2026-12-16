// ── Parduotuvė v2 (multi-valiutė: Sidabras/Rubinai) — kliento RPC apvalkalai ──
import { createClient } from '@/lib/supabase/client'

export type ShopPrices = { silver?: number; rubies?: number; real_money?: number }
export type ShopItem = {
  id: number; slug: string; itemType: string; name: string; description: string | null
  rarity: string | null; payload: Record<string, unknown>[]; sortOrder: number; prices: ShopPrices
}

export async function getShop(): Promise<ShopItem[]> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_get_shop')
  if (error) { console.warn('[shop] get:', error.message); return [] }
  return (data as ShopItem[]) ?? []
}

export type PurchaseResult = { ok: true; quantity?: number; spent?: number; balances?: { silver: number; rubies: number; essence: number } } | { error: string }

export async function purchaseShopItem(id: number, currency: 'silver' | 'rubies'): Promise<PurchaseResult | null> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_purchase_shop_item', { p_item_id: id, p_currency: currency })
  if (error) return { error: error.message }
  return (data ?? null) as PurchaseResult | null
}

/** Prekės, kurias prasminga pirkti po kelias (kosmetika/kaladės – ne). */
export const STACKABLE_TYPES = ['pack', 'rubies_bundle', 'bundle']
export const isStackable = (itemType: string) => STACKABLE_TYPES.includes(itemType)

/**
 * Kiekinis pirkimas (×1/×5/×10). Serveryje – ATOMIŠKAS
 * (`rvn_purchase_shop_item_bulk`, migr 20260849). Jei RPC dar nepritaikytas,
 * gracingai grįžtam prie pavienių pirkimų ciklo, kad UI veiktų ir be migracijos.
 */
export async function purchaseShopItemBulk(id: number, currency: 'silver' | 'rubies', qty: number): Promise<PurchaseResult | null> {
  const n = Math.max(1, Math.min(10, Math.floor(qty)))
  if (n === 1) return purchaseShopItem(id, currency)
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_purchase_shop_item_bulk', { p_item_id: id, p_currency: currency, p_qty: n })
  if (!error) return (data ?? null) as PurchaseResult | null
  const missing = /function .*rvn_purchase_shop_item_bulk|PGRST202|does not exist/i.test(error.message)
  if (!missing) return { error: error.message }
  // fallback: paeiliui (sustojam ties pirma klaida — pvz. pritrūkus valiutos)
  let last: PurchaseResult | null = null
  let done = 0
  for (let i = 0; i < n; i++) {
    const r = await purchaseShopItem(id, currency)
    if (!r || 'error' in r) return done > 0 && last && 'ok' in last ? { ...last, quantity: done } : r
    last = r; done++
  }
  return last && 'ok' in last ? { ...last, quantity: done } : last
}

// label pakeistas labelKey (i18n): tekstas — locales shop.sections.*
// Rubinų paketai už tikrus pinigus (iap_products, Google Play Billing). ĮJUNGTA visiems nuo 835.
// false – rubinų sekciją mato tik adminai. PC/naršyklėje sekcija rodoma, bet pirkti galima tik Android.
export const REAL_MONEY_SHOP_ENABLED = true

/** Ar prekė perkama TIK už tikrus pinigus (nei sidabro, nei rubinų kainos). */
export function isRealMoneyOnly(it: { itemType: string; prices: { silver?: number | null; rubies?: number | null; real_money?: number | null } }): boolean {
  return it.itemType === 'rubies_bundle' || (it.prices.real_money != null && it.prices.silver == null && it.prices.rubies == null)
}

export const SHOP_SECTIONS: { key: string; labelKey: string; types: string[] }[] = [
  { key: 'packs',   labelKey: 'shop.sections.packs',   types: ['pack'] },
  { key: 'backs',   labelKey: 'shop.sections.backs',   types: ['card_back'] },
  { key: 'avatars', labelKey: 'shop.sections.avatars', types: ['player_avatar'] },
  { key: 'frames',  labelKey: 'shop.sections.frames',  types: ['avatar_frame'] },
  { key: 'finishes', labelKey: 'shop.sections.finishes', types: ['card_finish_kit'] },
  { key: 'decks',   labelKey: 'shop.sections.decks',   types: ['faction_deck', 'bundle'] },
  { key: 'rubies',  labelKey: 'shop.sections.rubies',  types: ['rubies_bundle'] },
]
/** Klaidų kodai -> i18n raktai (shop.err.*). */
export const PURCHASE_ERR_KEY: Record<string, string> = {
  not_enough: 'shop.err.not_enough', no_price: 'shop.err.no_price', iap_required: 'shop.err.iap_required',
  not_found: 'shop.err.not_found', bad_currency: 'shop.err.bad_currency',
  not_stackable: 'shop.err.not_stackable',
}
