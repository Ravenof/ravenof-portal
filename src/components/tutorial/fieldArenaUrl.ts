// ── Lauko kortų arenos (926) ─────────────────────────────────────────────────
// Kiekviena lauko korta turi savo foną public/arenas/fields (tas pats stilius kaip frakcijų arenų).
// Prieš 926 į admin įkelti seni fonai nebenaudojami. NAUJESNIS admin įkėlimas (Arenos fonas) yra viršesnis:
// įkėlimo vardas visada prasideda laiko žyma – card-images/fields/<ms>-<vardas>.
const ARENAS: Record<string, string> = {
  'e6f4ffc2-769b-46d2-96c2-2ec212154558': 'aidu-tarpeklis',
  '5b17934e-d5ac-45b1-8bd5-07a71b705bfe': 'aukso-kasykla',
  'a69a2704-e1b9-48dc-b036-ac9e78e67932': 'didzioji-aelotes-mene',
  'cc59e4bd-858c-4117-b06c-8e8768863fae': 'ginklu-sandelis',
  '34bdf14f-b9dc-47f6-96e8-339c6c53197f': 'gynybiniai-itvirtinimai',
  'a2d0725c-ab0b-4f55-9253-42c0159f5626': 'mirties-pelke',
  '94abfbdc-a637-459e-8447-18c21b919be2': 'platusus-laukas',
  '174ad75f-4669-4da0-a0b3-b98118abeb58': 'siauras-skersgatvis',
  '00c34369-dafa-447e-ae4b-526111b32cde': 'temides-miskas',
  '9b4c50fb-59c9-40a3-8a32-3d559e251e2c': 'tylos-katedra',
  'c7b622c4-fe23-478b-a680-8029d2154b4b': 'uzmirstuju-miskas',
  'ce627165-4e0e-4e6f-b3ce-2032e0ab09fa': 'volkano-papede',
}
/** 2026-12-24 00:00 UTC – senesni admin įkėlimai laikomi pasenusiais. */
const CUTOFF_MS = Date.UTC(2026, 11, 24)

export function fieldArenaUrl(cardId?: string | null, configured?: string | null): string | null {
  const slug = cardId ? ARENAS[cardId] : undefined
  if (!slug) return configured || null
  const uploadedAt = Number(/\/fields\/(\d{13})-/.exec(configured ?? '')?.[1] ?? NaN)
  const outdated = !configured || uploadedAt < CUTOFF_MS
  return outdated ? `/arenas/fields/${slug}.webp` : configured
}
