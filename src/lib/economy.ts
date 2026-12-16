// ── Ravenof Digital ekonomika (klientas) — auksas + pakuotės ─────────────────
// Auksas/pirkimas tvarkomi per Supabase RPC (rvn_award_gold / rvn_buy_pack).

import { createClient } from '@/lib/supabase/client'
import { tContent, loadContentTranslations } from '@/lib/i18n/content'
import type { AiDifficulty } from '@/lib/tutorial/ai'
import { isCardFinish, useCardFinishStore, type CardFinish } from '@/lib/cardFinish'

export type GoldReason = 'pve_easy' | 'pve_normal' | 'pve_hard' | 'pve_loss' | 'pvp_unranked' | 'pvp_loss' | 'ranked_win' | 'ranked_loss'

export const PVE_REWARD: Record<AiDifficulty, number> = { easy: 10, normal: 25, hard: 50 }
export const PVE_LOSS_REWARD = 10
export const PVP_REWARD = 60
export const PVP_LOSS_REWARD = 20
export const RANKED_WIN_REWARD = 80
export const RANKED_LOSS_REWARD = 25

export type Wallet = { gold: number; packs: number }

/** Aukso balansas + bendras turimų pakuočių skaičius. */
export async function getWallet(): Promise<Wallet | null> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const [g, inv] = await Promise.all([
    supabase.from('profiles').select('gold').eq('id', user.id).maybeSingle(),
    supabase.from('user_pack_inventory').select('quantity').eq('user_id', user.id),
  ])
  const gold = (g.data as { gold?: number } | null)?.gold ?? 0
  const packs = ((inv.data as { quantity: number }[]) ?? []).reduce((s, r) => s + (r.quantity ?? 0), 0)
  return { gold, packs }
}

/** Skiria auksą (client-trusted; serveris riboja sumą pagal priežastį). */
export async function awardGold(reason: GoldReason, amount: number): Promise<number | null> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_award_gold', { p_reason: reason, p_amount: amount })
  if (error) { console.warn('[economy] awardGold:', error.message); return null }
  return (data as number) ?? null
}


/** Skiria kovos XP (PvE/PvP unranked). Grąžina prieš/po sumas level-up aptikimui. */
// (reportMatchXp pašalintas — pakeistas reportMatchV2 / rvn_report_match_v2)
export type Balances = { silver: number; rubies: number; essence: number }

/** Paskyros valiutų balansai (gold=Sidabras). */
export async function getBalances(): Promise<Balances | null> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase.from('profiles').select('gold, rubies, essence').eq('id', user.id).maybeSingle()
  const pr = data as { gold?: number; rubies?: number; essence?: number } | null
  if (!pr) return null
  return { silver: pr.gold ?? 0, rubies: pr.rubies ?? 0, essence: pr.essence ?? 0 }
}

/** Kovos atlygių KONFIGŪRACIJA iš serverio (economy_config.match_rewards) —
 *  „Numatomas atlygis" rodo tiesą, ne klientines konstantas. sessionStorage cache. */
export type MatchRewardPreview = Partial<Record<'bot' | 'unranked' | 'ranked', { win?: { silver?: number; account_xp?: number; season_xp?: number }; loss?: { silver?: number }; silver_by_level?: Partial<Record<'rookie' | 'veteran', Partial<Record<'easy' | 'normal' | 'hard', number>>>> }>>
export async function getMatchRewardPreview(): Promise<MatchRewardPreview | null> {
  try { const c = sessionStorage.getItem('rvn-match-rewards'); if (c) return JSON.parse(c) as MatchRewardPreview } catch { /* */ }
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_get_match_reward_preview')
  if (error) { console.warn('[economy] rewardPreview:', error.message); return null }
  const v = (data ?? null) as MatchRewardPreview | null
  try { if (v) sessionStorage.setItem('rvn-match-rewards', JSON.stringify(v)) } catch { /* */ }
  return v
}

export type MatchMode = 'bot' | 'unranked' | 'ranked'
export type MatchResult = 'win' | 'loss' | 'draw'
export type ReportMatchArgs = {
  clientMatchId: string; mode: MatchMode; result: MatchResult
  durationSeconds?: number; turns?: number; playerActions?: number; opponentActions?: number
  opponentId?: string | null; opponentType?: 'human' | 'bot'
  /** PvE: DI sudėtingumas ir varžovo kaladė (Naujokas/Patyręs) – atlygiui pagal lygį (bot.silver_by_level). */
  difficulty?: 'easy' | 'normal' | 'hard'; opponentDeck?: 'rookie' | 'veteran'
  /** Kovos formatas: 'zmk' (numatytas) | 'classic' (be ŽMK) – admin statistikai pagal formatą. */
  format?: 'zmk' | 'classic'
}
export type LevelRewardEntry = { level: number; payload: Array<Record<string, unknown>> }
export type MatchRewardResult = {
  valid: boolean; duplicate?: boolean
  rewards?: { account_xp: number; season_xp: number; silver: number }
  streak?: number; rankedDelta?: number
  accountXpBefore?: number; accountXpAfter?: number
  levelRewards?: LevelRewardEntry[]
  /** (848) pirmos dienos pergalės XP premija, jau įskaičiuota į rewards.account_xp */
  firstWinBonus?: number
  balances?: Balances
  /** Gyvo evento daugiklis, pritaikytas šiai kovai (jei buvo) */
  event?: { id: string; titleLt: string; titleEn: string | null; silver: number; account_xp: number; season_xp: number; bonus?: { silver: number; account_xp: number; season_xp: number } } | null
}

/** Kovos atlygis per config-driven serverio RPC (validumas, dienos cap, streak). Idempotentiška per clientMatchId. */
export async function reportMatchV2(a: ReportMatchArgs): Promise<MatchRewardResult | null> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_report_match_v2', {
    p_client_match_id: a.clientMatchId, p_mode: a.mode, p_result: a.result,
    p_duration_seconds: a.durationSeconds ?? 0, p_turns: a.turns ?? 0,
    p_player_actions: a.playerActions ?? 0, p_opponent_actions: a.opponentActions ?? 0,
    p_opponent_id: a.opponentId ?? null, p_opponent_type: a.opponentType ?? 'human',
    p_difficulty: a.difficulty ?? null, p_opponent_deck: a.opponentDeck ?? null, p_format: a.format ?? 'zmk',
  })
  if (error) {
    // Saugiklis: jei DB dar be migracijos 20261001 (nėra p_format signatūros) — kviečiam seną,
    // kad kova ir DIENOS UŽDUOTYS vis tiek užsiskaitytų (formatas tada = 'zmk').
    if (/p_format|Could not find the function|42883|PGRST202/i.test(error.message)) {
      const { data: d2, error: e2 } = await supabase.rpc('rvn_report_match_v2', {
        p_client_match_id: a.clientMatchId, p_mode: a.mode, p_result: a.result,
        p_duration_seconds: a.durationSeconds ?? 0, p_turns: a.turns ?? 0,
        p_player_actions: a.playerActions ?? 0, p_opponent_actions: a.opponentActions ?? 0,
        p_opponent_id: a.opponentId ?? null, p_opponent_type: a.opponentType ?? 'human',
        p_difficulty: a.difficulty ?? null, p_opponent_deck: a.opponentDeck ?? null,
      })
      if (!e2) return (d2 ?? null) as MatchRewardResult | null
      console.warn('[economy] reportMatchV2 (fallback):', e2.message); return null
    }
    console.warn('[economy] reportMatchV2:', error.message); return null
  }
  return (data ?? null) as MatchRewardResult | null
}

/** Įrašo ranked kovą į matches (daily-task progresui). Ranked atlygį tvarko atskira sistema. */
export async function recordRankedMatch(a: { clientMatchId: string; result: MatchResult; durationSeconds?: number; turns?: number; playerActions?: number; opponentActions?: number; opponentId?: string | null }): Promise<void> {
  const supabase = createClient()
  const { error } = await supabase.rpc('rvn_record_ranked_match', {
    p_client_match_id: a.clientMatchId, p_result: a.result,
    p_duration_seconds: a.durationSeconds ?? 0, p_turns: a.turns ?? 0,
    p_player_actions: a.playerActions ?? 0, p_opponent_actions: a.opponentActions ?? 0,
    p_opponent_id: a.opponentId ?? null,
  })
  if (error) console.warn('[economy] recordRankedMatch:', error.message)
}

/** Perka pakuotę už auksą. Grąžina naują balansą arba klaidą. */
export async function buyPack(packId: string): Promise<{ gold: number; packs: number } | { error: string }> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_buy_pack', { p_pack_id: packId })
  if (error) return { error: error.message }
  return data as { gold: number; packs: number }
}

/** Aktyvi (numatytoji) pakuotė parduotuvei. */
export async function getActivePack(): Promise<{ id: string; name: string; price_gold: number } | null> {
  const supabase = createClient()
  const { data } = await supabase.from('card_packs').select('id, name, price_gold').eq('is_active', true).order('sort_order').limit(1).maybeSingle()
  return (data as { id: string; name: string; price_gold: number } | null) ?? null
}

export type Pack = { id: string; name: string; description: string | null; price_gold: number; sort_order: number; image_url: string | null }

/** Visos aktyvios pakuotės (boosteriai) parduotuvei. */
export async function getActivePacks(): Promise<Pack[]> {
  const supabase = createClient()
  const { data } = await supabase.from('card_packs').select('id, name, description, price_gold, sort_order, image_url').eq('is_active', true).order('sort_order')
  // Pakuotės paveikslėlis gali turėti kalbos variantą (content_translations: card_pack / <id> / image_url)
  await loadContentTranslations()
  return ((data as Pack[]) ?? []).map((p) => ({ ...p, image_url: tContent('card_pack', p.id, 'image_url', p.image_url) || null }))
}

/** Vartotojo turimų pakuočių kiekiai pagal pack_id (tik qty>0). */
export async function getPackInventory(): Promise<Record<string, number>> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return {}
  const { data } = await supabase.from('user_pack_inventory').select('pack_id, quantity').eq('user_id', user.id).gt('quantity', 0)
  const out: Record<string, number> = {}
  for (const r of ((data as { pack_id: string; quantity: number }[]) ?? [])) out[r.pack_id] = r.quantity
  return out
}

/** Nuima „nauja" žymą nuo kortų (null = nuo visų). Grąžina, kiek nuimta. */
export async function markCollectionSeen(cardIds?: string[]): Promise<number> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_mark_collection_seen', { p_card_ids: cardIds ?? null })
  if (error) { console.warn('[collection] mark_seen:', error.message); return 0 }
  return (data as number) ?? 0
}

export type OpenedCard = {
  id: string
  name: string
  image_url: string | null
  rarity: string | null
  rarity_color: string | null
  sort_order: number | null
  faction: string | null
  /** true = šios kortos žaidėjas dar neturėjo (pirma kopija iš šios pakuotės). */
  isNew?: boolean
  /** Kortos efektas (silver/gold/reverse/holo/prism), jei iškrito – tik Unikalus+ kortoms. */
  finish?: CardFinish | null
  /** Šį efektą šiai kortai žaidėjas jau turėjo → vietoj jo gavo esencijos. */
  finishDup?: boolean
  finishEssence?: number
}

/** Atplėšia pakuotę: RPC sunaudoja pakuotę ir grąžina kortų ID; detales paimam atskirai. */
export async function openPack(packId: string): Promise<OpenedCard[] | { error: string }> {
  const supabase = createClient()
  // v4 = v3 (retumo logika nepakeista) + efekto kauliukas Unikalus+ kortoms.
  // Jei migracija 20261216 dar nepaleista – tyliai grįžtam prie v3 (be efektų).
  type Drop = { card_id: string; finish: string | null; dup?: boolean; essence?: number }
  let drops: Drop[] = []
  const v4 = await supabase.rpc('rvn_open_pack_v4', { p_pack_id: packId })
  if (!v4.error) {
    drops = ((v4.data as Drop[] | null) ?? []).filter((d) => d && typeof d.card_id === 'string')
  } else if (/rvn_open_pack_v4|PGRST202|does not exist|schema cache/i.test(v4.error.message)) {
    const { data, error } = await supabase.rpc('rvn_open_pack_v3', { p_pack_id: packId })
    if (error) return { error: error.message }
    drops = ((data as string[]) ?? []).map((id) => ({ card_id: id, finish: null }))
  } else {
    return { error: v4.error.message }
  }
  const ids = drops.map((d) => d.card_id)
  if (ids.length === 0) return []
  const uniq = Array.from(new Set(ids))
  const uid = (await supabase.auth.getUser()).data.user?.id ?? null
  const [{ data: rows, error: e2 }, { data: colRows }] = await Promise.all([
    supabase
      .from('cards')
      .select('id, name, image_url, faction:factions ( name ), rarity:rarities ( name, color_hex, sort_order )')
      .in('id', uniq),
    // Kiek kopijų turim PO atplėšimo: jei tiek pat, kiek iškrito – kortos anksčiau neturėjom.
    uid
      ? supabase.from('user_collections').select('card_id, quantity').eq('user_id', uid).in('card_id', uniq)
      : Promise.resolve({ data: [] as { card_id: string; quantity: number }[] }),
  ])
  if (e2) return { error: e2.message }
  const dropped = new Map<string, number>()
  for (const id of ids) dropped.set(id, (dropped.get(id) ?? 0) + 1)
  const newIds = new Set<string>()
  for (const r of ((colRows as { card_id: string; quantity: number }[]) ?? [])) {
    if (r.quantity <= (dropped.get(r.card_id) ?? 0)) newIds.add(r.card_id)
  }
  type Row = { id: string; name: string; image_url: string | null; faction: { name: string } | null; rarity: { name: string; color_hex: string; sort_order: number } | null }
  const byId = new Map<string, Row>()
  for (const r of ((rows as unknown as Row[]) ?? [])) byId.set(r.id, r)
  const cards: OpenedCard[] = drops.map((d) => {
    const id = d.card_id
    const r = byId.get(id)
    const finish = isCardFinish(d.finish) ? d.finish : null
    return {
      finish, finishDup: !!finish && !!d.dup, finishEssence: finish && d.dup ? Number(d.essence ?? 0) : 0,
      id,
      name: r?.name ?? '?',
      image_url: r?.image_url ?? null,
      rarity: r?.rarity?.name ?? null,
      rarity_color: r?.rarity?.color_hex ?? null,
      sort_order: r?.rarity?.sort_order ?? null,
      faction: r?.faction?.name ?? null,
      isNew: newIds.has(id),
    }
  })
  cards.sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || Number(!!a.finish) - Number(!!b.finish))  // dažnos pirma, rečiausios paskutinės; su efektu – po paprastų
  // nauji efektai iškart matomi kolekcijoje / kovoje (be papildomos užklausos)
  useCardFinishStore.getState().mergeDrops(cards.filter((c) => c.finish && !c.finishDup).map((c) => ({ cardId: c.id, finish: c.finish as CardFinish })))
  return cards
}
