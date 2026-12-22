import { t, getLocale } from '@/lib/i18n/core'
import { RANK_NAME_EN } from '@/lib/profile/rankNamesEn'
import { rankDef, rankBadgeSrc, rankFrameSrc } from '@/lib/profile/ranks'
// ── Ravenof Reitingo kova — rangų (rankStep) modelis ─────────────────────────
// 150 žingsnių (rankStep 0–149). 50 rango numerių × 3 medalių pakopos.
//   rankStep 0   = 50 Bronza (žemiausias)
//   rankStep 149 = 1 Auksas  (aukščiausias)
// VIDINIAI laukomi: rankStep + lossCounter. Vartotojui rodoma: rankNumber + medalTier.
// NIEKADA neskaičiuoti rango iš (number,tier) be šių pagalbinių — viskas eina per rankStep.

export const RANK_STEPS = 150
export const MIN_RANK_STEP = 0
export const MAX_RANK_STEP = RANK_STEPS - 1 // 149
export const LOSSES_TO_DROP = 2

export type MedalTier = 'bronze' | 'silver' | 'gold'

export const MEDAL_TIERS: readonly MedalTier[] = ['bronze', 'silver', 'gold'] as const

/** i18n raktai (vidinė reikšmė lieka bronze/silver/gold). */
export const MEDAL_LABEL_KEY: Record<MedalTier, string> = {
  bronze: 'ranked.medal.bronze',
  silver: 'ranked.medal.silver',
  gold: 'ranked.medal.gold',
}
/** Medalio pavadinimas dabartine kalba. */
export function medalLabel(tier: MedalTier): string { return t(MEDAL_LABEL_KEY[tier]) }

export const MEDAL_COLOR: Record<MedalTier, string> = {
  bronze: '#b3793f', // nudilęs bronza
  silver: '#c7d0db', // šaltas poliruotas metalas
  gold: '#f0b429',   // prestižinis auksas
}

/** rankStep → rango numeris (50 → 1). */
export function rankNumberFromStep(step: number): number {
  const s = clampStep(step)
  return 50 - Math.floor(s / 3)
}

/** rankStep → medalio pakopa. */
export function medalTierFromStep(step: number): MedalTier {
  const s = clampStep(step)
  return MEDAL_TIERS[s % 3]
}

/** (numeris, pakopa) → rankStep. Naudoti tik seed'ui / admin įvedimui. */
export function stepFromRank(rankNumber: number, medal: MedalTier): number {
  const n = Math.min(Math.max(Math.round(rankNumber), 1), 50)
  const tierIdx = MEDAL_TIERS.indexOf(medal)
  return clampStep((50 - n) * 3 + (tierIdx < 0 ? 0 : tierIdx))
}

export function clampStep(step: number): number {
  if (!Number.isFinite(step)) return MIN_RANK_STEP
  return Math.min(Math.max(Math.round(step), MIN_RANK_STEP), MAX_RANK_STEP)
}

export const isMaxRank = (step: number): boolean => clampStep(step) >= MAX_RANK_STEP
export const isMinRank = (step: number): boolean => clampStep(step) <= MIN_RANK_STEP

/** Romėniškas skaičius rango numeriui (1–50). VIENINTELĖ kopija — nebekopijuoti į komponentus. */
export function toRoman(n: number): string {
  const map: [number, string][] = [[50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]
  let v = Math.max(1, Math.min(50, Math.round(n))), out = ''
  for (const [val, sym] of map) while (v >= val) { out += sym; v -= val }
  return out
}

/** KANONINIS rodomas rango tekstas, pvz. „Bronza XLIX", „Auksas I".
 *  Naudojamas VISUR: Home, Ranked, profilis, kovos rezultatas, lyderių lentelė. */
export function formatRank(step: number): string {
  return `${medalLabel(medalTierFromStep(step))} ${toRoman(rankNumberFromStep(step))}`
}

// ── KANONINIS rango atvaizdavimas — vienas šaltinis visiems ekranams ─────────
export type RankDisplay = {
  step: number
  /** Rango numeris 50 (įėjimas) → 1 (viršūnė). */
  rankNumber: number
  roman: string
  medalTier: MedalTier
  /** Lokalizuotas medalio pavadinimas (Bronza/Sidabras/Auksas). */
  medal: string
  /** Trumpa etiketė: „Sidabras L". */
  label: string
  /** Lokalizuotas rango vardas („Atvykėlis" … „Ravenoro legenda"). */
  name: string
  /** Pilna etiketė: „50 rangas · Atvykėlis · Sidabras". */
  full: string
  badgeSrc: string | null
  frameSrc: string
  isMax: boolean
  isMin: boolean
  /** Kiek pergalių (žingsnių) liko iki KITO rango numerio (49, 48, …). 0 max range. */
  stepsToNextNumber: number
  /** Kito žingsnio etiketė („Sidabras L" → „Auksas L") arba null max range. */
  nextLabel: string | null
}

/** VIENINTELIS rango formatavimo šaltinis. Home, Ranked, profilis, kovos
 *  rezultatas ir lyderių lentelė privalo naudoti šį helperį — ne savo kopijas. */
export function rankDisplay(step: number): RankDisplay {
  const s = clampStep(step)
  const rankNumber = rankNumberFromStep(s)
  const medalTier = medalTierFromStep(s)
  const medal = medalLabel(medalTier)
  const roman = toRoman(rankNumber)
  const def = rankDef(rankNumber)
  const name = (getLocale() === 'en' ? RANK_NAME_EN[rankNumber] : undefined) ?? def?.nameLt ?? ''
  const isMax = isMaxRank(s)
  return {
    step: s,
    rankNumber,
    roman,
    medalTier,
    medal,
    label: `${medal} ${roman}`,
    name,
    full: `${rankNumber} ${t('ranked.rankWord')} · ${name} · ${medal}`,
    badgeSrc: rankBadgeSrc(rankNumber),
    frameSrc: rankFrameSrc(medalTier),
    isMax,
    isMin: isMinRank(s),
    stepsToNextNumber: isMax ? 0 : (3 - (s % 3)),
    nextLabel: isMax ? null : formatRank(s + 1),
  }
}

export type RankView = {
  step: number
  rankNumber: number
  medalTier: MedalTier
  label: string
  isMax: boolean
  isMin: boolean
}

export function rankView(step: number): RankView {
  const s = clampStep(step)
  return {
    step: s,
    rankNumber: rankNumberFromStep(s),
    medalTier: medalTierFromStep(s),
    label: formatRank(s),
    isMax: isMaxRank(s),
    isMin: isMinRank(s),
  }
}

/** Kitas (aukštesnis) žingsnis rodymui „progresas iki…". Maksimaliame rangą grąžina patį save. */
export function nextStepView(step: number): RankView {
  return rankView(Math.min(clampStep(step) + 1, MAX_RANK_STEP))
}

export type RankChangeKind = 'up' | 'down' | 'same'

export type RankUpdateResult = {
  stepBefore: number
  stepAfter: number
  lossCounterBefore: number
  lossCounterAfter: number
  change: RankChangeKind
  hitFloor: boolean // pralaimėjo, bet jau 50 Bronza
  hitCeiling: boolean // laimėjo, bet jau 1 Auksas
}

/** Pergalė: +1 žingsnis, nuo 3-ios iš eilės +2 (iki 10 rango); loss counteris nunulinamas. */
export function applyWin(step: number, lossCounter: number, streak = 1): RankUpdateResult {
  const before = clampStep(step)
  const after = Math.min(before + (streak >= 3 && before < 120 ? 2 : 1), MAX_RANK_STEP)
  return {
    stepBefore: before,
    stepAfter: after,
    lossCounterBefore: lossCounter,
    lossCounterAfter: 0,
    change: after > before ? 'up' : 'same',
    hitFloor: false,
    hitCeiling: before === MAX_RANK_STEP,
  }
}

/** Saugi riba: paskutinis sezone pasiektas 5 rangų slenkstis (45, 40, … 5). */
export function safeFloor(bestStep: number): number { return Math.min(135, Math.floor(clampStep(bestStep) / 15) * 15) }

/** Pralaimėjimas (žemiau saugios ribos nekrentama): 1-as pralaimėjimas tik didina skaitiklį; 2-as nuleidžia 1 žingsnį ir nunulina. */
export function applyLoss(step: number, lossCounter: number, floor = MIN_RANK_STEP): RankUpdateResult {
  const before = clampStep(step)
  if (floor > MIN_RANK_STEP && before <= floor) return { stepBefore: before, stepAfter: before, lossCounterBefore: lossCounter, lossCounterAfter: 0, change: 'same', hitFloor: true, hitCeiling: false }
  const nextCounter = lossCounter + 1
  if (nextCounter >= LOSSES_TO_DROP) {
    const after = Math.max(before - 1, MIN_RANK_STEP)
    return {
      stepBefore: before,
      stepAfter: after,
      lossCounterBefore: lossCounter,
      lossCounterAfter: 0, // nunulinamas ir po kritimo, ir pasiekus dugną
      change: after < before ? 'down' : 'same',
      hitFloor: before === MIN_RANK_STEP,
      hitCeiling: false,
    }
  }
  return {
    stepBefore: before,
    stepAfter: before,
    lossCounterBefore: lossCounter,
    lossCounterAfter: nextCounter,
    change: 'same',
    hitFloor: false,
    hitCeiling: false,
  }
}

/** K/D santykio formatavimas pagal Ravenof taisykles. */
export function formatKD(kills: number, deaths: number): string {
  if (deaths > 0) return (kills / deaths).toFixed(2)
  if (kills > 0) return `${kills}.00`
  return '0.00'
}

export function kdRatio(kills: number, deaths: number): number {
  if (deaths > 0) return kills / deaths
  return kills
}

const SEASON_EN: [RegExp, string][] = [[/^Žiemos sezonas/i, 'Winter Season'], [/^Pavasario sezonas/i, 'Spring Season'], [/^Vasaros sezonas/i, 'Summer Season'], [/^Rudens sezonas/i, 'Autumn Season'], [/^Pirmasis sezonas/i, 'First Season']]
/** Sezono pavadinimas dabartine kalba: „Žiemos sezonas 2027" → „Winter Season 2027"; senasis „Sezonas 2026-06" → „Season 2026-06". */
export function seasonTitle(name: string | null | undefined): string {
  const n = (name ?? '').replace(/\s*·\s*Klasika$/i, '').trim()
  for (const [re, en] of SEASON_EN) if (re.test(n)) return getLocale() === 'en' ? n.replace(re, en) : n
  const rest = n.replace(/^(sezonas|season)\b\s*/i, '').trim()
  return rest ? `${t('home.season')} ${rest}` : t('home.season')
}
