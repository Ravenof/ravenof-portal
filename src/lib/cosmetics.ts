// ── Kosmetika + dienos kortų pasiūlymas (kliento RPC apvalkalai) ──────────────
import { createClient } from '@/lib/supabase/client'
import { HIDDEN_FACTION_SLUGS } from '@/lib/game/hiddenFactions'

export type CosmeticKind = 'card_back' | 'board' | 'avatar' | 'avatar_frame'

export type Cosmetic = {
  id: string
  kind: CosmeticKind
  name: string
  description: string | null
  priceGold: number
  css: string | null
  emoji: string | null
  imageUrl: string | null
  rarity?: 'common' | 'rare' | 'epic' | 'legendary' | null
  ownedByDefault?: boolean
  videos?: string[]
  portraitFit?: { x: number; y: number; zoom: number } | null
  /** Avataro emocijų portretai (neutral = imageUrl). Kovoje keičiasi pagal įvykius. */
  emotions?: AvatarEmotions | null
}
export type AvatarEmotion = 'neutral' | 'angry' | 'happy' | 'sad' | 'shock' | 'wounded' | 'smug'
export type AvatarEmotions = Partial<Record<Exclude<AvatarEmotion, 'neutral'>, string | null>>

export type CosmeticsState = {
  items: Cosmetic[]
  owned: string[]
  equippedCardBack: string | null
  equippedBoard: string | null
  equippedAvatar: string | null
  /** Serverio VALIDUOTI aktyvūs pasirinkimai (fallback į default DB pusėje) — migr. 20260860 */
  active?: { avatar: string | null; cardBack: string | null }
  defaults?: { avatar: string | null; cardBack: string | null }
}

export async function getCosmetics(): Promise<CosmeticsState | null> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_get_cosmetics')
  if (error) { console.warn('[cosmetics] get:', error.message); return null }
  return (data as CosmeticsState) ?? null
}

// ── Kovos skins: pasirinkta nugarėlė + lentos fonas (sessionStorage cache,
//    kad kova gautų skins iškart be RPC laukimo) ─────────────────────────────
export type SkinVisual = { url: string | null; css: string | null }
export type BattleSkins = { cardBack: SkinVisual | null; board: SkinVisual | null }
const SKINS_KEY = 'rvn-battle-skins'

export function cachedBattleSkins(): BattleSkins | null {
  try { const c = sessionStorage.getItem(SKINS_KEY); return c ? (JSON.parse(c) as BattleSkins) : null } catch { return null }
}

export async function getEquippedBattleSkins(): Promise<BattleSkins> {
  const st = await getCosmetics()
  const find = (id: string | null): SkinVisual | null => {
    if (!id || !st) return null
    const it = st.items.find((i) => i.id === id)
    if (!it || (!it.imageUrl && !it.css)) return null
    return { url: it.imageUrl ?? null, css: it.css ?? null }
  }
  // KANONINĖ nugarėlė: serverio validuotas active.cardBack (su fallback į
  // cb_default) → senas equippedCardBack → statinis default kelias.
  const backId = st?.active?.cardBack ?? st?.equippedCardBack ?? null
  const out: BattleSkins = {
    cardBack: find(backId) ?? { url: '/card-backs/v2/cb-default.webp', css: null },
    board: find(st?.equippedBoard ?? null),
  }
  try { sessionStorage.setItem(SKINS_KEY, JSON.stringify(out)) } catch { /* */ }
  return out
}

export async function buyCosmetic(id: string): Promise<{ ok: true; gold: number } | { error: string }> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_buy_cosmetic', { p_id: id })
  if (error) return { error: error.message }
  return data as { ok: true; gold: number }
}

export async function equipCosmetic(kind: CosmeticKind, id: string | null): Promise<boolean> {
  const supabase = createClient()
  const { error } = await supabase.rpc('rvn_equip_cosmetic', { p_kind: kind, p_id: id })
  if (error) { console.warn('[cosmetics] equip:', error.message); return false }
  return true
}

export type DealCard = {
  id: string
  name: string
  imageUrl: string | null
  rarity: string | null
  rarityColor: string | null
  sortOrder: number | null
  faction: string | null
  priceGold: number
  bought: boolean
}

export type DailyDeal = { date: string; cards: DealCard[] }

export async function getDailyDeal(): Promise<DailyDeal | null> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_get_daily_deal')
  if (error) { console.warn('[deal] get:', error.message); return null }
  return (data as DailyDeal) ?? null
}

export async function buyDailyDealCard(cardId: string): Promise<{ ok: true; gold: number } | { error: string }> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_buy_daily_deal_card', { p_card_id: cardId })
  if (error) return { error: error.message }
  return data as { ok: true; gold: number }
}

// ── Avatar audio (battle balsai) ─────────────────────────────────────────────
export type AvatarAudioEvent = 'fightStart' | 'hit' | 'defeat' | 'victory' | 'spellCast' | 'lowHp' | 'selected'
  // 820: avatarų „pack" balsai (statiniai failai, žr. lib/game/avatarPacks.ts) – DB šių įvykių neturi
  | 'bigHit' | 'attack' | 'kill' | 'timer' | 'idle' | 'emoteHello' | 'emoteWellPlayed' | 'emoteThreat' | 'emoteThanks' | 'emoteOops'
export type AvatarAudioClip = { url: string; weight: number }
/** { [cosmeticId]: { [eventType]: AvatarAudioClip[] } } */
export type AvatarAudioMap = Record<string, Partial<Record<AvatarAudioEvent, AvatarAudioClip[]>>>

/** Battle pradžioje – paimam friendly+enemy avatarų garsus vienu RPC. */
export async function getAvatarAudio(ids: (string | null | undefined)[]): Promise<AvatarAudioMap> {
  const clean = Array.from(new Set(ids.filter((x): x is string => !!x)))
  if (clean.length === 0) return {}
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_get_avatar_audio', { p_ids: clean })
  if (error) { console.warn('[avatar audio] get:', error.message); return {} }
  return (data as AvatarAudioMap) ?? {}
}

// ── Avataro rėmeliai (kovos HP rėmas aplink portretą) — migr. 20261120 ────────
// Numatytasis rėmelis (af_default) = seni statiniai frame-avatar-player/enemy.png,
// todėl jam grąžinam null ir kova piešia rėmą pagal pusę (žalias / raudonas).
export const DEFAULT_AVATAR_FRAME_ID = 'af_default'
export const DEFAULT_AVATAR_FRAME_SRC = '/ravenof-ui/combat/avatars/frame-avatar-player.png'
export type AvatarFrameRef = { id: string; imageUrl: string | null }

/** Serverio validuotas aktyvus rėmelis (savo arba nurodyto žaidėjo). Klaida / nėra migracijos → null. */
export async function getActiveAvatarFrame(userId?: string | null): Promise<AvatarFrameRef | null> {
  try {
    const supabase = createClient()
    const { data, error } = await supabase.rpc('rvn_get_avatar_frame', { p_user: userId ?? null })
    if (error) return null
    const d = data as { id?: string | null; imageUrl?: string | null } | null
    return d && d.id ? { id: d.id, imageUrl: d.imageUrl ?? null } : null
  } catch { return null }
}

/** Kovai: rėmelio paveikslėlio URL arba null (= numatytasis rėmas pagal pusę). */
export async function getAvatarFrame(userId?: string | null): Promise<string | null> {
  const f = await getActiveAvatarFrame(userId)
  if (!f || f.id === DEFAULT_AVATAR_FRAME_ID) return null
  return f.imageUrl ?? null
}

// ── Botų / nežinomo varžovo kortų nugarėlės ──────────────────────────────────
// Botas NETURI naudoti tavo nugarėlės — kiekvienai kovai parenkama atsitiktinė
// iš viešų (public/card-backs) nugarėlių. Sąrašas statinis: jokio RPC kovos
// starte, veikia ir offline.
export const BOT_CARD_BACKS: string[] = [
  '/card-backs/v2/cb-varnagrado-gelezis.webp',
  '/card-backs/v2/cb-salcio-karuna.webp',
  '/card-backs/v2/cb-zariju-kalve.webp',
  '/card-backs/v2/cb-tustumos-ragai.webp',
  '/card-backs/v2/cb-paauksuota-priesaika.webp',
  '/card-backs/v2/cb-arkanos-antspaudas.webp',
  '/card-backs/v2/cb-audros-smaigalys.webp',
  '/card-backs/v2/cb-nuodu-erskeciai.webp',
].filter((u) => !HIDDEN_FACTION_SLUGS.some((sl) => u.includes('cb-' + sl + '.')))

/** Botų avatarų rėmeliai (928). `null` = numatytasis – kaip ir dalis tikrų žaidėjų. */
const BOT_AVATAR_FRAMES: (string | null)[] = [
  null, null,
  ...['varnagrado-gelezis', 'salcio-karuna', 'zariju-kalve', 'audros-smaigalys', 'nuodu-erskeciai', 'tustumos-ragai', 'paauksuota-priesaika', 'arkanos-antspaudas']
    .map((s) => `/ravenof-ui/combat/avatars/frames/af-${s}.webp`),
]
/** Boto rėmelis. Su vardu (reitingo botai) – visada tas pats, lyg tikro žaidėjo; be vardo – atsitiktinis kiekvienai kovai. */
export function botAvatarFrame(name?: string | null): string | null {
  if (!name) return BOT_AVATAR_FRAMES[Math.floor(Math.random() * BOT_AVATAR_FRAMES.length)]
  let h = 2166136261
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619)
  h ^= h >>> 15
  return BOT_AVATAR_FRAMES[(h >>> 0) % BOT_AVATAR_FRAMES.length]
}

/** Atsitiktinė boto nugarėlė (nauja kiekvienai kovai). */
export function randomBotCardBack(): SkinVisual {
  return { url: BOT_CARD_BACKS[Math.floor(Math.random() * BOT_CARD_BACKS.length)], css: null }
}
