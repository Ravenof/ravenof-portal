// ── Avatarų „pack" duomenys: parašo efektų profiliai (819) ───────────────────
// Kiekvienas naujas avataras turi profilį: paletė + dalelės + įėjimas + pabaiga + žemo HP aura.
// Efektai surenkami iš bendros bibliotekos (components/tutorial/AvatarFx.tsx) – čia tik duomenys.
// Seni generiniai avatarai profilio neturi → lieka bendri efektai (subyrėjimas į šukes ir t. t.).
// Planas: project doc „avataru-emocijos-ir-fx-planas".

export type AvParticle = 'ember' | 'ash' | 'feather' | 'bone' | 'wisp' | 'ray' | 'spark' | 'glyph' | 'coin' | 'bubble' | 'leaf' | 'bird'
export type AvEntrance = 'embers' | 'mist' | 'pillar' | 'assemble' | 'shadow' | 'flash'
export type AvDefeat = 'shatter' | 'ash' | 'mist' | 'birds' | 'melt' | 'light'
export type AvAura = 'flame' | 'cracks' | 'drip' | 'flicker'

export type AvatarFxProfile = {
  /** Pagrindinė ir antrinė paletės spalva (#rrggbb). */
  c1: string; c2: string
  particle: AvParticle
  /** Simboliai 'glyph' dalelėms (runos, natos). */
  glyphs?: string
  entrance: AvEntrance
  defeat: AvDefeat
  aura: AvAura
  /** Legendiniai: platesnis ir ilgesnis įėjimas bei pabaiga. */
  grand?: boolean
}

const P = (c1: string, c2: string, particle: AvParticle, entrance: AvEntrance, defeat: AvDefeat, aura: AvAura, extra: Partial<AvatarFxProfile> = {}): AvatarFxProfile =>
  ({ c1, c2, particle, entrance, defeat, aura, ...extra })

export const AVATAR_FX: Record<string, AvatarFxProfile> = {
  // (850) baziniai (pasirenkami pradžioje) ir 10 lygio atlygis
  av_samdinys:              P('#ff8a3a', '#8a2a22', 'spark',   'flash',    'shatter', 'flame'),
  av_zvalge:                P('#e6d27a', '#5d7a3a', 'leaf',    'mist',     'mist',    'flicker'),
  av_taktike:               P('#d9a05a', '#1d3b40', 'spark',   'pillar',   'shatter', 'cracks'),
  av_nekronautas:           P('#7fd6a0', '#e9e2cf', 'bone',    'assemble', 'mist',    'drip'),
  av_korvas:                P('#9d7bff', '#8f8a9c', 'feather', 'shadow',   'birds',   'cracks'),
  av_zariju_kalvis:         P('#ff8a2a', '#ff3b2f', 'ember',   'embers',   'ash',     'flame'),
  av_sutarciu_ragana:       P('#ff3b4e', '#3a0a14', 'glyph',   'mist',     'melt',    'cracks', { glyphs: 'ᚱᛟᚦᛉᛞ' }),
  av_vyriausiasis_teisejas: P('#f2c45a', '#2a2118', 'spark',   'pillar',   'shatter', 'flicker'),
  av_gelezine_sesuo:        P('#cfd8e6', '#ffffff', 'spark',   'flash',    'shatter', 'flicker'),
  av_kapu_giedotoja:        P('#a9c8ff', '#8a93a8', 'wisp',    'mist',     'mist',    'drip'),
  av_marso_bugnininkas:     P('#9bd66a', '#e9e2cf', 'bone',    'assemble', 'shatter', 'drip'),
  av_stygu_mage:            P('#6fd0ff', '#ff8a3a', 'spark',   'flash',    'light',   'flame'),   // Stichijų magė (id paliktas senas – žaidėjai jį jau gali turėti)
  av_tylos_mokinys:         P('#7fe3ff', '#ffffff', 'ray',     'pillar',   'light',   'flicker'),
  av_kapitone:              P('#4a8dff', '#f2c45a', 'coin',    'mist',     'ash',     'flame'),
  av_seseliu_kisenvagis:    P('#8a5cff', '#1a1026', 'wisp',    'shadow',   'mist',    'cracks'),
  av_ausros_riteris:        P('#ffd66b', '#ffffff', 'ray',     'pillar',   'light',   'flicker'),
  av_varpu_gydytoja:        P('#f2c45a', '#fff3d6', 'spark',   'pillar',   'light',   'flicker'),
  av_gaujos_vadas:          P('#8fe04a', '#8a5a2a', 'ember',   'embers',   'shatter', 'flame'),
  av_pelkiu_ziniuone:       P('#a6e22e', '#e6d84a', 'bubble',  'mist',     'melt',    'drip'),
  av_arenos_cempionas:      P('#ff4a3d', '#d7dbe2', 'leaf',    'flash',    'shatter', 'flame',  { grand: true }),
  av_varnu_pranase:         P('#9d6bff', '#0b0910', 'feather', 'shadow',   'birds',   'cracks', { grand: true }),
}

export function avatarFxFor(id: string | null | undefined): AvatarFxProfile | null {
  return id ? AVATAR_FX[id] ?? null : null
}

// ── Balsai (820) ─────────────────────────────────────────────────────────────
// Klipai guli public/avatars/v2/<slug>/vo/<lt|en>/<įvykis>-<nr>.mp3 (po 5 variantus),
// dialogų eilutės – dlg-<kitas>-<nr>-<eil>.mp3. Kas realiai įkelta, sako manifestas
// (tools/gen-avatar-vo-manifest.py) – todėl avatarai be klipų lieka tylūs, be 404.
import voManifest from './avatarVoManifest.json'
import type { AvatarAudioMap, AvatarAudioEvent } from '@/lib/cosmetics'

type VoManifest = { voices: Record<string, Partial<Record<'lt' | 'en', Record<string, number>>>>; dialogs: { a: string; b: string; n: number; langs: string[]; lines: [string, string][] }[] }
const VO = voManifest as unknown as VoManifest

/** 'av_gelezine_sesuo' → 'gelezine-sesuo' */
export const avatarSlug = (id: string) => id.replace(/^av_/, '').replace(/_/g, '-')
const voLang = (locale: string): 'lt' | 'en' => (locale === 'lt' ? 'lt' : 'en')

/** Statinis balsų žemėlapis avatarams, kurių klipai įkelti. Perrašo DB balsus tiems patiems avatarams. */
export function packVoiceMap(ids: (string | null | undefined)[], locale: string): AvatarAudioMap {
  const out: AvatarAudioMap = {}
  const lang = voLang(locale)
  for (const id of ids) {
    if (!id) continue
    const slug = avatarSlug(id)
    const v = VO.voices[slug]
    const evs = v?.[lang] ?? v?.lt ?? v?.en
    if (!evs) continue
    const used = v?.[lang] ? lang : v?.lt ? 'lt' : 'en'
    const m: AvatarAudioMap[string] = {}
    for (const [ev, n] of Object.entries(evs)) {
      m[ev as AvatarAudioEvent] = Array.from({ length: n }, (_, i) => ({ url: `/avatars/v2/${slug}/vo/${used}/${ev}-${i + 1}.mp3`, weight: 1 }))
    }
    out[id] = m
  }
  return out
}

/**
 * Balsų žemėlapis su PATVIRTINIMU (admin → Avatarų balsai). Kiekvienam įvykiui:
 *   patvirtinti pasirinktos kalbos klipai → jie; kitaip patvirtinti kitos kalbos klipai; nieko → įvykis tyli.
 * `rows` – avatar_vo_overrides abiem kalbomis (approved / disabled / file_url; variant null = papildomas klipas).
 */
export function approvedVoiceMap(ids: (string | null | undefined)[], locale: string,
  rows: { avatar_id: string; lang: string; event: string; variant: number | null; disabled: boolean; file_url: string | null; approved?: boolean }[]): AvatarAudioMap {
  const out: AvatarAudioMap = {}
  const lang = voLang(locale), other = lang === 'lt' ? 'en' : 'lt'
  for (const id of ids) {
    if (!id) continue
    const v = VO.voices[avatarSlug(id)]
    if (!v) continue
    const mine = rows.filter((r) => r.avatar_id === id && r.approved && !r.disabled)
    const clipsFor = (lg: 'lt' | 'en', ev: string) => mine.filter((r) => r.lang === lg && r.event === ev)
      .filter((r) => r.variant == null ? !!r.file_url : r.variant <= (v[lg]?.[ev] ?? 0) || !!r.file_url)
      .map((r) => ({ url: r.file_url || `/avatars/v2/${avatarSlug(id)}/vo/${lg}/${ev}-${r.variant}.mp3`, weight: 1 }))
    const m: AvatarAudioMap[string] = {}
    const evs = new Set<string>([...Object.keys(v.lt ?? {}), ...Object.keys(v.en ?? {}), ...mine.map((r) => r.event)])
    for (const ev of evs) {
      const own = clipsFor(lang, ev)
      const pick = own.length ? own : clipsFor(other, ev)
      if (pick.length) m[ev as AvatarAudioEvent] = pick
    }
    out[id] = m     // tuščias = „tikrinta, nieko nepatvirtinta" (neleidžiam grįžti prie senų įrašų)
  }
  return out
}

/** Mini dialogas šiai avatarų porai (atsitiktinis iš turimų) arba null. Grąžina klipų eilę. */
export function packDialogue(idA: string | null | undefined, idB: string | null | undefined, locale: string): string[] | null {
  if (!idA || !idB) return null
  const a = avatarSlug(idA), b = avatarSlug(idB), lang = voLang(locale)
  const opts = VO.dialogs.filter((d) => ((d.a === a && d.b === b) || (d.a === b && d.b === a)) && d.langs.includes(lang))
  if (!opts.length) return null
  const d = opts[Math.floor(Math.random() * opts.length)]
  return d.lines.map(([slug, file]) => `/avatars/v2/${slug}/vo/${lang}/${file}`)
}

/**
 * Dialogas su PATVIRTINIMU: tinka tik tas, kurio VISOS eilutės patvirtintos (admin → Avatarų balsai → Dialogai).
 * Pasirinkta kalba → ji; kitaip kita kalba; nėra patvirtintų → null (skamba įprasti pasisveikinimai, jei patvirtinti).
 * Eilutės patvirtinimas = avatar_vo_overrides eilutė: avatar_id = kalbančiojo, event = failo vardas be .mp3, variant = 1.
 */
export function packDialogueApproved(idA: string | null | undefined, idB: string | null | undefined, locale: string,
  rows: { avatar_id: string; lang: string; event: string; disabled: boolean; approved?: boolean }[]): string[] | null {
  if (!idA || !idB) return null
  const a = avatarSlug(idA), b = avatarSlug(idB), lang = voLang(locale)
  const ok = (slug: string, file: string, lg: string) => rows.some((r) => r.approved && !r.disabled && r.lang === lg && r.event === file.replace(/\.mp3$/, '') && avatarSlug(r.avatar_id) === slug)
  for (const lg of [lang, lang === 'lt' ? 'en' : 'lt'] as const) {
    const opts = VO.dialogs.filter((d) => ((d.a === a && d.b === b) || (d.a === b && d.b === a)) && d.langs.includes(lg) && d.lines.every(([slug, file]) => ok(slug, file, lg)))
    if (opts.length) { const d = opts[Math.floor(Math.random() * opts.length)]; return d.lines.map(([slug, file]) => `/avatars/v2/${slug}/vo/${lg}/${file}`) }
  }
  return null
}

// ── Emocijų ratas ir frazės kaspinas (823) ───────────────────────────────────
// 5 vardinės emocijos: avataras pats „atlieka" – veidas, jo frazė (kaspinas), efektas, balsas.
// Frazės (emocijos + laikmačio replikos) – avatarSayLines.json (generuoja tools/gen-avatar-vo-manifest.py).
import sayLines from './avatarSayLines.json'

export type EmoteKey = 'hello' | 'wellPlayed' | 'threat' | 'thanks' | 'oops'
export const EMOTE_KEYS: EmoteKey[] = ['hello', 'wellPlayed', 'threat', 'thanks', 'oops']
export const EMOTE_DEF: Record<EmoteKey, { ev: AvatarAudioEvent; icon: string; lt: string; en: string; face: 'happy' | 'smug' | 'shock' }> = {
  hello:      { ev: 'emoteHello',      icon: '👋', lt: 'Sveikas',        en: 'Hello',       face: 'happy' },
  wellPlayed: { ev: 'emoteWellPlayed', icon: '👏', lt: 'Gerai sužaista', en: 'Well played', face: 'happy' },
  threat:     { ev: 'emoteThreat',     icon: '⚔️', lt: 'Grasinimas',     en: 'Threat',      face: 'smug' },
  thanks:     { ev: 'emoteThanks',     icon: '🙏', lt: 'Ačiū',           en: 'Thanks',      face: 'happy' },
  oops:       { ev: 'emoteOops',       icon: '😬', lt: 'Oi',             en: 'Oops',        face: 'shock' },
}
export const isEmoteKey = (k: unknown): k is EmoteKey => typeof k === 'string' && (EMOTE_KEYS as string[]).includes(k)

type SayLines = { names: Record<string, [string, string]>; lines: Record<string, Record<string, [string, string][]>> }
const SAY = sayLines as unknown as SayLines

/** Kiek variantų frazių avataras turi šiam įvykiui (0 – seni avatarai be frazių). */
export function avatarLineCount(id: string | null | undefined, ev: string): number {
  return id ? SAY.lines[avatarSlug(id)]?.[ev]?.length ?? 0 : 0
}
/** Avataro frazė (be žymų) įvykiui ir variantui (1..n) arba null. */
export function avatarLine(id: string | null | undefined, ev: string, variant: number, locale: string): string | null {
  if (!id) return null
  const l = SAY.lines[avatarSlug(id)]?.[ev]
  if (!l?.length) return null
  const row = l[Math.max(0, Math.min(l.length - 1, variant - 1))]
  return (locale === 'lt' ? row[0] : row[1]) || row[0] || null
}
export function avatarPackName(id: string | null | undefined, locale: string): string | null {
  const n = id ? SAY.names[avatarSlug(id)] : null
  return n ? (locale === 'lt' ? n[0] : n[1]) : null
}
