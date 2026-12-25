// ── DB kortos eilutė → variklio korta ───────────────────────────────────────
// Bendra klientui (TutorialGame) ir PvP serveriui (apps/server): abu kaladę susidaro
// iš tų pačių DB laukų, tad serveriui nereikia tikėti kliento atsiųstomis kortomis.
import { detectKeywords, mapCardType, parseEffect, type TutCard } from '@/lib/tutorial/engine'
import { parseGameplayConfig } from '@/lib/game/types'
import { localizeTutCard } from '@/lib/cards/i18n'

export const CARD_SELECT = `id, name, image_url, gold_cost, attack, health, effect_text, description, is_champion, subtype, champion_group, champion_phase, gameplay, card_type:card_types ( name ), rarity:rarities ( name, color_hex ), faction:factions ( id, name, color_hex ), card_keywords ( keyword:keywords ( name ) )`

export type DbRow = {
  quantity: number
  is_side_deck?: boolean | null
  card: {
    id: string; name: string; image_url: string | null
    gold_cost: number | null; attack: number | null; health: number | null
    effect_text: string | null; description: string | null; is_champion: boolean | null
    subtype?: string | null
    champion_group?: string | null
    champion_phase?: number | null
    gameplay?: unknown
    card_type: { name: string } | null
    rarity: { name?: string | null; color_hex: string | null } | null
    faction: { id?: number | null; name?: string | null; color_hex: string | null } | null
    card_keywords: { keyword: { name: string } | null }[] | null
  } | null
}

export function mapDbCard(c: NonNullable<DbRow['card']>): Omit<TutCard, 'uid'> {
  const kwNames = (c.card_keywords ?? []).map((k) => k.keyword?.name ?? '').filter(Boolean)
  const text = [c.effect_text, c.description].filter(Boolean).join(' ')   // LT – variklio parseriui
  const gameplay = parseGameplayConfig(c.gameplay)
  return localizeTutCard({
    id: c.id,
    name: c.name,
    image: c.image_url,
    gold: c.gold_cost ?? 100,
    attack: c.attack,
    health: c.health,
    type: mapCardType(c.card_type?.name, !!c.is_champion),
    subtype: c.subtype ?? null,
    championGroup: c.champion_group ?? null,
    championPhase: c.champion_phase ?? null,
    keywords: Array.from(new Set([...detectKeywords(kwNames, text), ...((gameplay?.keywords ?? []) as ReturnType<typeof detectKeywords>)])),
    effectText: text,
    rarityColor: c.rarity?.color_hex ?? '#d4af37',
    rarityName: c.rarity?.name ?? null,
    factionColor: c.faction?.color_hex ?? '#d4af37',
    factionId: c.faction?.id ?? null,
    factionName: c.faction?.name ?? null,
    effect: parseEffect(text),
    gameplay,
    // Admin mapping > legacy teksto parseris (mappings tušti = legacy kelias)
    mappings: gameplay?.virtualEnabled === false ? [] : gameplay?.effectMappings ?? [],
    needsMapping: !gameplay?.effectMappings?.length && !!text,
  })
}

export function rowsToDeck(rows: DbRow[], suffix: string): TutCard[] {
  const out: TutCard[] = []
  for (const r of rows) {
    if (!r.card) continue
    const base = mapDbCard(r.card)
    for (let i = 0; i < r.quantity; i++) out.push({ ...base, uid: `${base.id}-${suffix}-${i}` })
  }
  return out
}
