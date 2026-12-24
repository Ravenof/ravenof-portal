// ── Pasiekimų atlygiai: serverio formatas → UI (pasiekimų ekranas ir pranešimai) ──
import type { RewardDefinition } from '@/lib/progression'

/** Serverio RewardSpec (kind) → UI RewardDefinition (type). Nežinomi – praleidžiami. */
export function normalizeRewards(raw: Record<string, unknown>[] | null | undefined): RewardDefinition[] {
  const out: RewardDefinition[] = []
  for (const r of raw ?? []) {
    if (!r || typeof r !== 'object') continue
    if (typeof (r as { type?: unknown }).type === 'string') { out.push(r as unknown as RewardDefinition); continue }
    const kind = String((r as { kind?: unknown }).kind ?? '')
    const amount = Number((r as { amount?: unknown }).amount ?? 0)
    if (kind === 'coins') out.push({ type: 'silver', amount })
    else if (kind === 'gems') out.push({ type: 'rubies', amount })
    else if (kind === 'xp') out.push({ type: 'season_xp', amount })
    else if (kind === 'booster') out.push({ type: 'faction_booster_choice', quantity: Number((r as { count?: unknown }).count ?? 1) })
    else if (kind === 'card_choice') out.push({ type: 'card_choice', rarity: (r as { rarity?: 'rare' | 'epic' | 'legendary' }).rarity ?? 'rare' })
    else if (kind === 'card_back') out.push({ type: 'card_back', cosmeticId: String((r as { back_id?: unknown }).back_id ?? '') })
  }
  return out
}
