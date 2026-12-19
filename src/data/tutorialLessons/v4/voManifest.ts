// ════════════════════════════════════════════════════════════════════════════
// TUTORIAL V4 — balso įrašų sąrašas. Failai: public/tutorial/v4/vo/<eilutė>_<lt|en>.mp3
// Čia surašytos TIK tos eilutės, kurių įrašas jau yra repo (kitos groja tyliai,
// be 404 užklausų). Taisyklė kaip kortų balsams: pasirinkta kalba → ji; jei jos
// nėra, bet yra kita kalba → kita; nėra nė vienos → tyla.
// Pakeitus bent vieną mp3 tuo pačiu vardu – pakelk V4_VO_VER.
// ════════════════════════════════════════════════════════════════════════════
/** Priešai: Urgok’as (Prologas), Mara Juodbangė (1 sk.). */
const ENEMIES = ['c0-e1', 'c0-e2', 'c0-e3', 'c0-e4', 'c0-e5', 'c1-e1', 'c1-e2', 'c1-e3', 'c1-e4', 'c1-e5', 'c1-e6']

/** Kol kas tik EN įrašas (LT žaidėjas girdi EN, kol nėra LT): Bruzga (5 sk.). */
const EN_ONLY = ['c5-e1', 'c5-e2', 'c5-e3', 'c5-e4', 'c5-e5']

export const V4_VO_VER = 1

const NARRATOR = ['c0-n1', 'c0-n2', 'c1-n1', 'c1-n2', 'c2-n1', 'c2-n2', 'c3-n1', 'c3-n2', 'c4-n1', 'c4-n2', 'c5-n1', 'c5-n2', 'c6-n1', 'c6-n2', 'c7-n1', 'c7-n2']

export const V4_VO: Record<'lt' | 'en', ReadonlySet<string>> = {
  lt: new Set<string>([...NARRATOR, ...ENEMIES]),
  en: new Set<string>([...NARRATOR, ...ENEMIES, ...EN_ONLY]),
}

/** Balso ID direktoriui: `v4:<eilutė>:<kalba>` arba undefined, jei įrašo dar nėra. */
export function v4VoiceId(lineId: string | undefined, locale: string): string | undefined {
  if (!lineId) return undefined
  const want: 'lt' | 'en' = locale === 'en' ? 'en' : 'lt'
  const other: 'lt' | 'en' = want === 'lt' ? 'en' : 'lt'
  if (V4_VO[want].has(lineId)) return `v4:${lineId}:${want}`
  if (V4_VO[other].has(lineId)) return `v4:${lineId}:${other}`
  return undefined
}

/** `v4:<eilutė>:<kalba>` → vietinis failo adresas (arba null, jei ID ne V4). */
export function v4VoiceUrl(voiceId: string): string | null {
  const m = /^v4:([a-z0-9-]+):(lt|en)$/.exec(voiceId)
  return m ? `/tutorial/v4/vo/${m[1]}_${m[2]}.mp3?v=${V4_VO_VER}` : null
}
