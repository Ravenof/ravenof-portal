// ════════════════════════════════════════════════════════════════════════════
// TUTORIAL V4 — balso įrašų sąrašas. Failai: public/tutorial/v4/vo/<eilutė>_<lt|en>.mp3
// Čia surašytos TIK tos eilutės, kurių įrašas jau yra repo (kitos groja tyliai,
// be 404 užklausų). Taisyklė kaip kortų balsams: pasirinkta kalba → ji; jei jos
// nėra, bet yra kita kalba → kita; nėra nė vienos → tyla.
// Pakeitus bent vieną mp3 tuo pačiu vardu – pakelk V4_VO_VER.
// ════════════════════════════════════════════════════════════════════════════
/** Eilutės su LT ir EN įrašu (visos). */
const VOICED = [
  'c0-01', 'c0-e1', 'c0-02', 'c0-03', 'c0-20', 'c0-21', 'c0-04', 'c0-05', 'c0-06', 'c0-07', 'c0-e2', 'c0-08', 'c0-09', 'c0-10', 'c0-11', 'c0-12', 'c0-e3', 'c0-13', 'c0-14', 'c0-15', 'c0-16', 'c0-17', 'c0-e5', 'c0-18', 'c0-e4', 'c0-19', 'c0-n1', 'c0-n2',
  'c1-e1', 'c1-01', 'c1-02', 'c1-03', 'c1-04', 'c1-05', 'c1-06', 'c1-07', 'c1-e2', 'c1-16', 'c1-08', 'c1-e6', 'c1-09', 'c1-10', 'c1-11', 'c1-e3', 'c1-12', 'c1-e5', 'c1-13', 'c1-14', 'c1-e4', 'c1-15', 'c1-n1', 'c1-n2',
  'c2-01', 'c2-e1', 'c2-02', 'c2-03', 'c2-07', 'c2-e5', 'c2-08', 'c2-09', 'c2-e2', 'c2-04', 'c2-05', 'c2-17', 'c2-18', 'c2-06', 'c2-10', 'c2-11', 'c2-e3', 'c2-12', 'c2-e6', 'c2-13', 'c2-e4', 'c2-14', 'c2-15', 'c2-n1', 'c2-n2',
  'c3-e1', 'c3-01', 'c3-02', 'c3-03', 'c3-04', 'c3-e4', 'c3-l1', 'c3-05', 'c3-e2', 'c3-e5', 'c3-07', 'c3-08', 'c3-09', 'c3-10', 'c3-12', 'c3-13', 'c3-e3', 'c3-14', 'c3-n1', 'c3-n2',
  'c4-01', 'c4-e1', 'c4-02', 'c4-03', 'c4-04', 'c4-e2', 'c4-05', 'c4-06', 'c4-08', 'c4-09', 'c4-e5', 'c4-10', 'c4-11', 'c4-12', 'c4-13', 'c4-e3', 'c4-14', 'c4-n1', 'c4-n2',
  'c5-e1', 'c5-01', 'c5-02', 'c5-e4', 'c5-03', 'c5-04', 'c5-05', 'c5-e2', 'c5-06', 'c5-07', 'c5-08', 'c5-09', 'c5-10', 'c5-e5', 'c5-11', 'c5-e3', 'c5-12', 'c5-n1', 'c5-n2',
  'c6-e1', 'c6-01', 'c6-e2', 'c6-02', 'c6-03', 'c6-e5', 'c6-04', 'c6-05', 'c6-06', 'c6-07', 'c6-e3', 'c6-08', 'c6-09', 'c6-e4', 'c6-10', 'c6-n1', 'c6-n2',
  'c7-01', 'c7-02', 'c7-e1', 'c7-03', 'c7-04', 'c7-05', 'c7-06', 'c7-07', 'c7-e5', 'c7-08', 'c7-09', 'c7-e6', 'c7-10', 'c7-n1', 'c7-n2',
]

export const V4_VO_VER = 2

export const V4_VO: Record<'lt' | 'en', ReadonlySet<string>> = {
  lt: new Set<string>(VOICED),
  en: new Set<string>(VOICED),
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
