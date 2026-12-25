// ── Ravenof Reitingo kova — kliento RPC apvalkalai ───────────────────────────
// Visa rango/atlygio/sezono logika — serveryje (SECURITY DEFINER RPC). Klientas
// tik kviečia ir rodo. Boto kova paleidžiama per esamą TutorialGame engine.

import { createClient } from '@/lib/supabase/client'
import { t } from '@/lib/i18n/core'
import { getBattleFormat } from '@/lib/game/format'
import { DECKS_VISIBLE_OR } from '@/lib/game/hiddenFactions'
import { botAvatar } from './bots'
import { isMissingFn, PVP_CLIENT } from '@/lib/pvp/link'
import type { GrantedReward, PendingRewardChoice, RewardDefinition } from '@/lib/progression'
import type {
  RankedSeason, RankedProfile, RankedMatchRow, LeaderboardRow,
  MatchReportResult, PlayerMatchStats,
} from './types'

// Visi ranked RPC'ai gauna AKTYVŲ kovos formatą (ŽMK / Klasika): Klasika turi
// atskirą sezoną, tad profilis, eilė, lyderių lentelė ir atlygiai — atskiri.
export async function getActiveSeason(): Promise<RankedSeason | null> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_active_season', { p_format: getBattleFormat() })
  if (error) { console.warn('[ranked] active_season:', error.message); return null }
  return (data as RankedSeason) ?? null
}

export async function ensureProfile(): Promise<RankedProfile | null> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_ensure_ranked_profile', { p_format: getBattleFormat() })
  if (error) { console.warn('[ranked] ensure_profile:', error.message); return null }
  return (data as RankedProfile) ?? null
}

export async function lockDeck(deckId: string): Promise<boolean> {
  const supabase = createClient()
  const { error } = await supabase.rpc('rvn_lock_ranked_deck', { p_deck_id: deckId, p_format: getBattleFormat() })
  if (error) { console.warn('[ranked] lock_deck:', error.message); return false }
  return true
}

export type BotOpponent = {
  slug: string
  name: string
  avatar: string
  faction: string
  faction_slug: string | null
  rank_step: number
  difficulty: 'easy' | 'normal' | 'hard'
}

/** Botas DRAUGIŠKAI kovai (be reitingo profilio; atsitiktinis iš aktyvių). */
export async function pickFriendlyBot(): Promise<BotOpponent | null> {
  const supabase = createClient()
  let { data, error } = await supabase.rpc('rvn_pick_friendly_bot', { p_format: getBattleFormat() })
  // DB dar be 20261223b (funkcija be formato)
  if (error) ({ data, error } = await supabase.rpc('rvn_pick_friendly_bot'))
  if (error) { console.warn('[pvp] pick_friendly_bot:', error.message); return null }
  const bot = (data as BotOpponent) ?? null
  return bot && { ...bot, avatar: botAvatar(bot.slug, bot.avatar) ?? bot.avatar }
}

/** Parenka botą po matchmaking timeout'o (gerbia anti-repeat per last_opponent_ids). */
export async function pickBot(): Promise<BotOpponent | null> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_pick_bot', { p_format: getBattleFormat() })
  if (error) { console.warn('[ranked] pick_bot:', error.message); return null }
  return (data as BotOpponent) ?? null
}

export type ReportMatchInput = {
  opponentKind: 'bot' | 'real'
  opponentId: string | null // bot slug arba real user id
  opponentName: string
  opponentRankStep: number
  result: 'win' | 'loss'
  playerFaction: string | null
  opponentFaction: string | null
  durationSeconds: number
  turnsPlayed: number
  stats: PlayerMatchStats
  /** Idempotencijos raktas (užkerta dvigubą pateikimą). */
  clientMatchId: string
}

/**
 * Reitingo rezultatas (939). Prieš žmogų serveris jį užskaito pagal ABIEJŲ žaidėjų pranešimus:
 *  pending   – laukiam varžovo pranešimo (kviesti dar kartą tais pačiais duomenimis – tai tik patikrinimas);
 *  disputed  – abu tvirtina laimėję, niekam nieko nekeičiama;
 *  limited   – su tuo pačiu varžovu šiandien jau pasiekta pergalių riba;
 *  cancelled – kova atšaukta (varžovas neprisijungė).
 */
export type ReportStatus = { status: 'pending' | 'disputed' | 'limited' | 'cancelled' }
export async function reportMatch(input: ReportMatchInput): Promise<MatchReportResult | ReportStatus | { error: string }> {
  const payload = { ...input, format: getBattleFormat() }
  try { localStorage.setItem(UNSENT_KEY, JSON.stringify(payload)) } catch { /* */ }
  return sendReport(payload)
}
/** Neišsiųstas rezultatas (dingo ryšys ties kovos pabaiga) – kad pergalė netaptų „palikta kova". */
const UNSENT_KEY = 'rvn-ranked-unsent'
async function sendReport(payload: ReportMatchInput & { format: string }): Promise<MatchReportResult | ReportStatus | { error: string }> {
  try {
    const { data, error } = await createClient().rpc('rvn_report_ranked_match', { p_payload: payload })
    // P0001 = serverio atsakymas (raise exception), ne ryšio klaida – kartoti nebėra ko
    if (error && !error.code) return { error: error.message }
    try { localStorage.removeItem(UNSENT_KEY) } catch { /* */ }
    return error ? { error: error.message } : (data as MatchReportResult | ReportStatus)
  } catch (e) { return { error: e instanceof Error ? e.message : 'network' } }
}
/** Prieš rodant reitingą: išsiunčia likusį rezultatą, tada serveris užbaigia laukiančias / paliktas kovas. */
export async function settleRanked(): Promise<void> {
  let raw: string | null = null
  try { raw = localStorage.getItem(UNSENT_KEY) } catch { /* */ }
  if (raw) {
    let sent = false
    try { const r = await sendReport(JSON.parse(raw)); sent = !('error' in r) || localStorage.getItem(UNSENT_KEY) === null } catch { sent = true }
    if (!sent) return      // vis dar nėra ryšio – paliktų kovų neskaičiuojam
  }
  const { error } = await createClient().rpc('rvn_ranked_settle')
  if (error && !isMissingFn(error)) console.warn('[ranked] settle:', error.message)
}

// ── Reitingas v2: visas ekranas vienu kvietimu (supabase/migrations/20261223_ranked_v2.sql) ──
export type RankNode = {
  index: number; step: number; rank: number; medal: 'bronze' | 'silver' | 'gold'
  key: string | null; rewards: RewardDefinition[]; silver: number; safe: boolean
  reached: boolean; claimed: boolean; claimable: boolean
}
export type RankedOverview = {
  season: { id: string; name: string; endsAt: string; format: 'zmk' | 'classic' }
  me: { rankStep: number; bestRankStep: number; lossCounter: number; wins: number; losses: number; winStreak: number; bestWinStreak: number; position: number | null; floorStep: number; resetStep: number }
  rules: { streakFrom: number; streakMaxStep: number; lossesToDrop: number }
  nodes: RankNode[]
  seasonEnd: { min_games: number; leagues: { min_step: number; rewards: RewardDefinition[] }[]; top: { from: number; to: number; rewards: RewardDefinition[] }[] }
  settled: { rewards: GrantedReward[]; seasons: { name: string; finalStep: number; bestStep: number; position: number | null }[] }
  pendingChoices: PendingRewardChoice[]
}
export async function getRankedOverview(): Promise<RankedOverview | { error: string }> {
  const { data, error } = await createClient().rpc('rvn_get_ranked_overview', { p_format: getBattleFormat() })
  if (error || !data) return { error: error?.message ?? 'no_response' }
  return data as RankedOverview
}
/** key = vienas atlygis arba '*' = visi pasiekti. */
export async function claimRankedReward(key: string): Promise<{ grantedRewards: GrantedReward[]; snapshot: RankedOverview } | { error: string }> {
  const { data, error } = await createClient().rpc('rvn_claim_ranked_reward', { p_key: key, p_format: getBattleFormat() })
  if (error || !data) return { error: error?.message ?? 'no_response' }
  return data as { grantedRewards: GrantedReward[]; snapshot: RankedOverview }
}
export type TopRow = { position: number; id: string; name: string; avatar: string | null; rankStep: number; wins: number; losses: number; isMe: boolean }
export type RankedTopData = { myPosition: number | null; rows: TopRow[] }
/** Vienas bendras topas – frakcijos neskirstomos (žaidėjas gali keisti kaladę kas kovą). */
export async function getRankedTop(scope: 'all' | 'friends'): Promise<RankedTopData | null> {
  const { data, error } = await createClient().rpc('rvn_leaderboard_v2', { p_format: getBattleFormat(), p_scope: scope })
  if (error || !data) { console.warn('[ranked] top:', error?.message); return null }
  const top = data as RankedTopData
  return { ...top, rows: top.rows.map((r) => ({ ...r, avatar: botAvatar(r.id, r.avatar) })) }
}

export async function getRecentMatches(limit = 10): Promise<RankedMatchRow[]> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const season = await getActiveSeason()
  let q = supabase.from('ranked_matches').select('*').eq('player_id', user.id)
  if (season) q = q.eq('season_id', season.id)          // Klasika ir ŽMK — atskiri sezonai
  const { data } = await q.order('created_at', { ascending: false }).limit(limit)
  return (data as RankedMatchRow[]) ?? []
}

export async function getLeaderboard(limit = 100, offset = 0): Promise<LeaderboardRow[]> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_leaderboard', { p_limit: limit, p_offset: offset, p_format: getBattleFormat() })
  if (error) { console.warn('[ranked] leaderboard:', error.message); return [] }
  return (data as LeaderboardRow[]) ?? []
}

export type SeasonHistoryRow = {
  season_id: string
  season_name: string
  final_rank_step: number
  best_rank_step: number
  leaderboard_position: number | null
  wins: number
  losses: number
  win_rate: number
  kd_ratio: number
  rewards_earned: string[]
  created_at: string
}

export async function getSeasonHistory(): Promise<SeasonHistoryRow[]> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { data } = await supabase
    .from('ranked_season_history')
    .select('*, ranked_seasons(name)')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
  type Row = SeasonHistoryRow & { ranked_seasons: { name: string } | null }
  return ((data as unknown as Row[]) ?? []).map((r) => ({ ...r, season_name: r.ranked_seasons?.name ?? r.season_name ?? 'Sezonas' }))
}

/** Vartotojo galiojančios (ranked-tinkamos) kalades deck-lock'ui. */
export async function getRankedDecks(): Promise<{ id: string; name: string; faction: string | null; factionIcon: string | null; factionColor: string | null }[]> {
  const supabase = createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  const { data } = await supabase
    .from('decks')
    .select('id, name, faction:factions ( name, icon_url, color_hex )')
    .eq('user_id', user.id)
    .not('name', 'ilike', '[Kampanija]%')
    .or(DECKS_VISIBLE_OR)
    .order('updated_at', { ascending: false })
  const rows = (data as unknown as { id: string; name: string; faction: { name: string; icon_url: string | null; color_hex: string | null } | null }[]) ?? []
  return rows.map((d) => ({ id: d.id, name: d.name, faction: d.faction?.name ?? null, factionIcon: d.faction?.icon_url ?? null, factionColor: d.faction?.color_hex ?? null }))
}

// ── Matchmaking eilė ──────────────────────────────────────────────────────────
export async function queueJoin(deckId: string): Promise<boolean> {
  const supabase = createClient()
  let { error } = await supabase.rpc('rvn_queue_join', { p_deck_id: deckId, p_format: getBattleFormat(), p_client: PVP_CLIENT })
  if (isMissingFn(error)) ({ error } = await supabase.rpc('rvn_queue_join', { p_deck_id: deckId, p_format: getBattleFormat() }))   // DB dar be 20261225
  if (error) { console.warn('[ranked] queue_join:', error.message); return false }
  return true
}
export async function queueLeave(): Promise<void> {
  const supabase = createClient()
  await supabase.rpc('rvn_queue_leave')
}
export type QueuePoll = {
  status: 'waiting' | 'matched' | 'left' | 'gone' | 'same'; opponent?: string; matchId?: string; isHost?: boolean; format?: 'zmk' | 'classic'
  /** Laukiant: kitame formate laukia žaidėjas (-ai) mano tenykščio rango spindulyje → kryžminis pasiūlymas. */
  otherFormat?: { format: 'zmk' | 'classic'; waiting: number } | null
}
export async function queuePoll(range: number): Promise<QueuePoll> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_queue_poll', { p_range: range })
  if (error) { console.warn('[ranked] queue_poll:', error.message); return { status: 'waiting' } }
  return (data as QueuePoll) ?? { status: 'waiting' }
}

/** Kryžminis perėjimas: atomiškai persikelia į kito formato eilę ir suporuoja su konkrečiu laukiančiuoju. */
export async function queueSwitch(toFormat: 'zmk' | 'classic', range: number): Promise<QueuePoll> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_queue_switch', { p_to_format: toFormat, p_range: range })
  if (error) { console.warn('[ranked] queue_switch:', error.message); return { status: 'gone' } }
  return data as QueuePoll
}

export type OpponentSummary = { name: string; avatar: string | null; rankStep: number; faction: string | null }
export async function getOpponentSummary(userId: string): Promise<OpponentSummary | null> {
  const supabase = createClient()
  const season = await getActiveSeason()
  if (!season) return null
  const [p, rp] = await Promise.all([
    supabase.from('profiles').select('display_name, username, avatar_url').eq('id', userId).maybeSingle(),
    supabase.from('ranked_profiles').select('rank_step, main_faction').eq('user_id', userId).eq('season_id', season.id).maybeSingle(),
  ])
  const pr = p.data as { display_name: string | null; username: string | null; avatar_url: string | null } | null
  const rpr = rp.data as { rank_step: number; main_faction: string | null } | null
  if (!pr) return null
  return { name: pr.display_name ?? pr.username ?? t('ranked.player'), avatar: pr.avatar_url, rankStep: rpr?.rank_step ?? 0, faction: rpr?.main_faction ?? null }
}

/** factions slug → id (kovos paleidimui per engine opponentFaction). */
export async function getFactionIdMap(): Promise<Record<string, number>> {
  const supabase = createClient()
  const { data } = await supabase.from('factions').select('id, slug')
  const out: Record<string, number> = {}
  for (const f of ((data as { id: number; slug: string }[]) ?? [])) out[f.slug] = f.id
  return out
}


export type RankedPvpMatch = {
  id: string
  host_id: string
  host_deck_id: string
  host_name: string | null
  guest_id: string | null
  guest_deck_id: string | null
  guest_name: string | null
}
export async function getRankedPvpMatch(matchId: string): Promise<RankedPvpMatch | null> {
  const supabase = createClient()
  const { data } = await supabase
    .from('pvp_matches')
    .select('id, host_id, host_deck_id, host_name, guest_id, guest_deck_id, guest_name')
    .eq('id', matchId)
    .maybeSingle()
  return (data as RankedPvpMatch) ?? null
}
