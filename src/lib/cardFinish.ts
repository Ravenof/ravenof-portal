// ═══════════════════════════════════════════════════════════════════════════
// KORTŲ EFEKTAI (finishes) — vienas kanoninis šaltinis visam /digital (v865).
// Efektas = grynai kosmetinis sluoksnis virš kortos paveikslėlio (CardFinishLayer).
//   • atrakinamas KORTAI (ne kopijai): user_card_finishes (user, card, finish)
//   • viena korta turi ≤1 UŽDĖTĄ efektą; žaidėjas renkasi iš turimų
//   • iškrenta iš boosterių (rvn_open_pack_v4) tik Unikalus+ kortoms arba
//     uždedamas parduotuvės rinkiniu (user_inventory: card_finish_kit)
// Migracija: supabase/migrations/20261216_card_finishes.sql
// ═══════════════════════════════════════════════════════════════════════════
import { useEffect } from 'react'
import { create } from 'zustand'
import { createClient } from '@/lib/supabase/client'
import { rarityLevel } from '@/lib/digital/rarity'

export type CardFinish = 'silver' | 'gold' | 'reverse' | 'holo' | 'prism'
/** Nuo dažniausio iki rečiausio. */
export const CARD_FINISHES: CardFinish[] = ['silver', 'gold', 'reverse', 'holo', 'prism']
export const isCardFinish = (v: unknown): v is CardFinish => typeof v === 'string' && (CARD_FINISHES as string[]).includes(v)

/** Akcento spalva (ženkleliai, mygtukai, parduotuvės plytelės). */
export const FINISH_COLOR: Record<CardFinish, string> = {
  silver: '#cfd8e6', gold: '#f0c24a', reverse: '#7fe3ff', holo: '#c9a6ff', prism: '#ffffff',
}
/** i18n raktas pavadinimui: collection.finish.name.<id> */
export const finishNameKey = (f: CardFinish) => `collection.finish.name.${f}`
export const KIT_ITEM_TYPE = 'card_finish_kit'

/** Efektus gali turėti tik Unikalus / Epiškas / Legendinis (rarityLevel ≥ 2). */
export function finishAllowedForRarity(rarityName?: string | null): boolean {
  return rarityLevel(rarityName) >= 2
}

type State = {
  loaded: boolean
  loading: boolean
  /** cardId → turimi efektai */
  owned: Record<string, CardFinish[]>
  /** cardId → uždėtas efektas */
  equipped: Record<string, CardFinish>
  /** turimi rinkiniai */
  kits: Partial<Record<CardFinish, number>>
  load: (force?: boolean) => Promise<void>
  setEquipped: (cardId: string, finish: CardFinish | null) => Promise<{ ok: true } | { error: string }>
  applyKit: (cardId: string, finish: CardFinish) => Promise<{ ok: true } | { error: string }>
  /** Po boosterio: iškart parodyti naujus efektus be papildomos užklausos. */
  mergeDrops: (drops: { cardId: string; finish: CardFinish }[]) => void
  reset: () => void
}

const LS_KEY = 'rvn-card-finishes-v1'
function readCache(): Pick<State, 'owned' | 'equipped' | 'kits'> | null {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(LS_KEY) : null
    if (!raw) return null
    const j = JSON.parse(raw) as Pick<State, 'owned' | 'equipped' | 'kits'>
    return j && typeof j === 'object' && j.owned && j.equipped ? { owned: j.owned, equipped: j.equipped, kits: j.kits ?? {} } : null
  } catch { return null }
}
function writeCache(s: Pick<State, 'owned' | 'equipped' | 'kits'>) {
  try { window.localStorage.setItem(LS_KEY, JSON.stringify({ owned: s.owned, equipped: s.equipped, kits: s.kits })) } catch { /* */ }
}

let inflight: Promise<void> | null = null

export const useCardFinishStore = create<State>((set, get) => ({
  loaded: false, loading: false, owned: {}, equipped: {}, kits: {},

  load: async (force = false) => {
    if (get().loaded && !force) return
    if (inflight) return inflight
    // kešas pirma – kolekcija ir kova nerodo „plikų" kortų, kol atsako serveris
    if (!get().loaded) { const c = readCache(); if (c) set({ ...c }) }
    set({ loading: true })
    inflight = (async () => {
      try {
        const supabase = createClient()
        const { data, error } = await supabase.rpc('rvn_get_card_finishes')
        if (error || !data) { set({ loading: false, loaded: true }); return }   // migracija dar nepaleista / offline – be efektų
        const d = data as { owned?: { card_id: string; finish: string; equipped: boolean }[]; kits?: Record<string, number> }
        const owned: Record<string, CardFinish[]> = {}
        const equipped: Record<string, CardFinish> = {}
        for (const r of d.owned ?? []) {
          if (!isCardFinish(r.finish)) continue
          ;(owned[r.card_id] ??= []).push(r.finish)
          if (r.equipped) equipped[r.card_id] = r.finish
        }
        for (const k of Object.keys(owned)) owned[k].sort((a, b) => CARD_FINISHES.indexOf(a) - CARD_FINISHES.indexOf(b))
        const kits: Partial<Record<CardFinish, number>> = {}
        for (const [k, v] of Object.entries(d.kits ?? {})) if (isCardFinish(k) && Number(v) > 0) kits[k] = Number(v)
        set({ owned, equipped, kits, loaded: true, loading: false })
        writeCache({ owned, equipped, kits })
      } catch { set({ loading: false, loaded: true }) }
      finally { inflight = null }
    })()
    return inflight
  },

  setEquipped: async (cardId, finish) => {
    const prev = get().equipped
    const next = { ...prev }
    if (finish) next[cardId] = finish; else delete next[cardId]
    set({ equipped: next })                                   // optimistiškai
    try {
      const supabase = createClient()
      const { data, error } = await supabase.rpc('rvn_set_card_finish', { p_card_id: cardId, p_finish: finish ?? 'none' })
      const err = error?.message ?? (data as { error?: string } | null)?.error
      if (err) { set({ equipped: prev }); return { error: err } }
      writeCache(get())
      return { ok: true }
    } catch (e) { set({ equipped: prev }); return { error: e instanceof Error ? e.message : 'failed' } }
  },

  applyKit: async (cardId, finish) => {
    try {
      const supabase = createClient()
      const { data, error } = await supabase.rpc('rvn_apply_card_finish_kit', { p_card_id: cardId, p_finish: finish })
      const err = error?.message ?? (data as { error?: string } | null)?.error
      if (err) return { error: err }
      const s = get()
      const owned = { ...s.owned, [cardId]: Array.from(new Set([...(s.owned[cardId] ?? []), finish])).sort((a, b) => CARD_FINISHES.indexOf(a) - CARD_FINISHES.indexOf(b)) }
      const equipped = { ...s.equipped, [cardId]: finish }
      const kits = { ...s.kits, [finish]: Math.max(0, (s.kits[finish] ?? 1) - 1) }
      set({ owned, equipped, kits })
      writeCache({ owned, equipped, kits })
      return { ok: true }
    } catch (e) { return { error: e instanceof Error ? e.message : 'failed' } }
  },

  mergeDrops: (drops) => {
    if (!drops.length) return
    const s = get()
    const owned = { ...s.owned }
    const equipped = { ...s.equipped }
    for (const d of drops) {
      owned[d.cardId] = Array.from(new Set([...(owned[d.cardId] ?? []), d.finish])).sort((a, b) => CARD_FINISHES.indexOf(a) - CARD_FINISHES.indexOf(b))
      if (!equipped[d.cardId]) equipped[d.cardId] = d.finish     // serveris daro tą patį (pirmas efektas uždedamas iškart)
    }
    set({ owned, equipped })
    writeCache({ owned, equipped, kits: s.kits })
  },

  reset: () => { set({ loaded: false, owned: {}, equipped: {}, kits: {} }); try { window.localStorage.removeItem(LS_KEY) } catch { /* */ } },
}))

/** Uždėtas kortos efektas (arba null). Pirmas panaudojimas pats užkrauna būseną. */
export function useEquippedFinish(cardId: string | null | undefined): CardFinish | null {
  const f = useCardFinishStore((s) => (cardId ? s.equipped[cardId] ?? null : null))
  useEffect(() => { if (!useCardFinishStore.getState().loaded) void useCardFinishStore.getState().load() }, [])
  return f
}

/** Mano uždėtų efektų žemėlapis kovai (laukia užkrovimo ne ilgiau kaip maxMs – kova niekada nestringa). */
export async function myEquippedFinishes(maxMs = 1500): Promise<Record<string, CardFinish>> {
  const st = useCardFinishStore.getState()
  if (!st.loaded) {
    await Promise.race([st.load(), new Promise<void>((r) => setTimeout(r, maxMs))])
  }
  return useCardFinishStore.getState().equipped
}

/** Kito žaidėjo uždėti efektai (PvP host'as krauna varžovo kaladę iš DB). */
export async function fetchEquippedFinishesOf(userId: string, maxMs = 1500): Promise<Record<string, CardFinish>> {
  try {
    const supabase = createClient()
    const q = supabase.rpc('rvn_get_equipped_finishes', { p_user: userId }).then(({ data, error }) => {
      if (error || !data) return {}
      const out: Record<string, CardFinish> = {}
      for (const [k, v] of Object.entries(data as Record<string, string>)) if (isCardFinish(v)) out[k] = v
      return out
    })
    return await Promise.race([q, new Promise<Record<string, CardFinish>>((r) => setTimeout(() => r({}), maxMs))])
  } catch { return {} }
}

/** Prisega efektą kortoms pagal kortos DB id (nemutuoja; kortos be efekto – nepaliestos). */
export function stampFinishes<T extends { id: string; finish?: CardFinish }>(cards: T[], map: Record<string, CardFinish> | null | undefined): T[] {
  if (!map) return cards
  let any = false
  const out = cards.map((c) => { const f = map[c.id]; if (!f || c.finish === f) return c; any = true; return { ...c, finish: f } })
  return any ? out : cards
}
