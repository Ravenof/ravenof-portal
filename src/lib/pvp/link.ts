// ── PvP kovos ryšys su serveriu (supabase/migrations/20261225_pvp_integrity.sql) ──
// Gyvybės ženklas, atšaukimas nepasirodžius varžovui, prisijungimas prie kambario ir
// varžovo kaladė iš DB. Jei DB dar be migracijos – funkcijos grąžina „nežinoma", o
// kova vyksta senu būdu.
import { createClient } from '@/lib/supabase/client'

/** Ką moka ši kliento versija (1 = ping + privatus kanalas + rezultatas pagal abu pranešimus). */
export const PVP_CLIENT = 1

export function isMissingFn(e: { code?: string; message?: string } | null | undefined): boolean {
  return !!e && (e.code === 'PGRST202' || e.code === '42883' || /Could not find the function/i.test(e.message ?? ''))
}

export type PvpPing = { status: string; private?: boolean; oppSeenAgo?: number | null; settled?: boolean }
/** null = serveris nepasiekiamas arba dar neturi šios funkcijos. */
export async function pvpPing(matchId: string): Promise<PvpPing | null> {
  try {
    const { data, error } = await createClient().rpc('rvn_pvp_ping', { p_match: matchId })
    return error ? null : (data as PvpPing | null)
  } catch { return null }
}

/** Varžovas nepasirodė → kova atšaukiama be rezultato. false = jis jau buvo prisijungęs. */
export async function pvpCancel(matchId: string): Promise<boolean> {
  try {
    const { data, error } = await createClient().rpc('rvn_pvp_cancel', { p_match: matchId })
    return !error && data === true
  } catch { return false }
}

export async function pvpChannelFallback(matchId: string): Promise<void> {
  try { await createClient().rpc('rvn_pvp_channel_fallback', { p_match: matchId }) } catch { /* ping'as pakartos */ }
}

/** Atominis prisijungimas prie kambario. false = kambarys jau užimtas arba kaladė netinka. */
export async function pvpJoin(matchId: string, userId: string, deckId: string, name: string): Promise<boolean> {
  const supabase = createClient()
  const { data, error } = await supabase.rpc('rvn_pvp_join', { p_match: matchId, p_deck: deckId, p_name: name, p_client: PVP_CLIENT })
  if (!error) return !!data
  if (!isMissingFn(error)) { console.warn('[pvp] join:', error.message); return false }
  const { data: rows } = await supabase.from('pvp_matches')
    .update({ guest_id: userId, guest_deck_id: deckId, guest_name: name, status: 'ready' })
    .eq('id', matchId).is('guest_id', null).select('id')
  return !!rows && rows.length > 0
}

export async function pvpUnjoin(matchId: string): Promise<void> {
  await createClient().rpc('rvn_pvp_unjoin', { p_match: matchId })
}

export type PvpDeckRow = { card_id: string; quantity: number; is_side_deck: boolean }
/** Host'ui: varžovo kaladės sudėtis iš DB. null = nežinoma (tada laukiam varžovo atsiųstos). */
export async function pvpOpponentDeck(matchId: string): Promise<PvpDeckRow[] | null> {
  try {
    const { data, error } = await createClient().rpc('rvn_pvp_opponent_deck', { p_match: matchId })
    if (error) return null
    const rows = data as PvpDeckRow[] | null
    return rows && rows.length ? rows : null
  } catch { return null }
}
