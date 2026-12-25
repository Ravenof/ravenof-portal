// ── Grafikos nustatymai (937) ────────────────────────────────────────────────
// VIENAS šaltinis: kiek kainuoja vaizdas ŠIAME įrenginyje. Saugoma tik vietoje (localStorage) –
// silpnas telefonas ir stiprus kompiuteris su ta pačia paskyra turi turėti skirtingus nustatymus,
// todėl į settings-sync NEdedama.
//  • fx     – efektų detalumas: dalelių kiekis, papildomi sluoksniai, sustojimo kadrai
//  • res    – efektų drobių raiška (devicePixelRatio lubos)
//  • blur   – fono suliejimas po langais (backdrop-filter) – brangiausias dalykas telefono GPU
//  • arena  – gyvos arenos kovoje (944): dega ugnys, teka lava, juda rūkas
//  • finish / bg – kortų blizgesys ir gyvi fonai (jungikliai gyvena lib/settings.ts)
// 'auto' = kiekvienas sluoksnis elgiasi taip, kaip iki 937 (savas įrenginio atpažinimas).
import { isBgFxEnabled, isCardFinishFxEnabled, setBgFxEnabled, setCardFinishFxEnabled } from '@/lib/settings'

export type GfxLevel = 'low' | 'medium' | 'high'
export type GfxChoice = 'auto' | GfxLevel
export type GfxState = { fx: GfxChoice; res: GfxChoice; finish: boolean; bg: boolean; blur: boolean; arena: boolean }
export type GfxPreset = GfxChoice

const K_FX = 'rvn-vfx-quality'   // raktą nuo seno skaito fxStage, statusVfx, comicStage, impactProfiles
const K_RES = 'rvn-gfx-res'
const K_BLUR = 'rvn-gfx-blur'
const K_ARENA = 'rvn-gfx-arena'
const K_FPS = 'rvn-show-fps'

export const GFX_PRESETS: Record<GfxPreset, GfxState> = {
  auto: { fx: 'auto', res: 'auto', finish: true, bg: true, blur: true, arena: true },
  low: { fx: 'low', res: 'low', finish: false, bg: false, blur: false, arena: false },
  medium: { fx: 'medium', res: 'medium', finish: true, bg: true, blur: false, arena: true },
  high: { fx: 'high', res: 'high', finish: true, bg: true, blur: true, arena: true },
}

function get(k: string): string | null { if (typeof window === 'undefined') return null; try { return window.localStorage.getItem(k) } catch { return null } }
function put(k: string, v: string | null): void { try { if (v == null) window.localStorage.removeItem(k); else window.localStorage.setItem(k, v) } catch { /* */ } }
const asChoice = (v: string | null): GfxChoice => (v === 'low' || v === 'medium' || v === 'high' ? v : 'auto')

/** Žaidėjo pasirinktas efektų detalumas; null = auto (sluoksnis sprendžia pats). */
export function forcedFx(): GfxLevel | null { const v = asChoice(get(K_FX)); return v === 'auto' ? null : v }

/** Efektų drobės tankis. `autoCap` – riba, kurią sluoksnis naudojo iki šiol (auto režimas). */
export function fxDpr(autoCap: number): number {
  const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1
  const r = asChoice(get(K_RES))
  return Math.min(dpr, r === 'auto' ? autoCap : r === 'low' ? 1 : r === 'medium' ? 1.5 : 2)
}

/** Dalelių biudžetas 0..1 sluoksniams, kurie jį skaičiuoja pagal įrenginį. */
export function fxBudgetOr(auto: () => number): number {
  const f = forcedFx()
  return f == null ? auto() : f === 'low' ? 0.35 : f === 'medium' ? 0.7 : 1
}

/** Gyvos arenos. Kol žaidėjas nepasirinko – kaip „Fono efektai" (kas juos išjungė dėl baterijos, naujų negauna). */
export function isLiveArenaOn(): boolean { const v = get(K_ARENA); return v == null ? isBgFxEnabled() : v === '1' }
export function setLiveArena(v: boolean): void {
  put(K_ARENA, v ? '1' : '0')
  try { window.dispatchEvent(new CustomEvent('rvn:livearena', { detail: v })) } catch { /* */ }
}

export function getGfx(): GfxState {
  return { fx: asChoice(get(K_FX)), res: asChoice(get(K_RES)), finish: isCardFinishFxEnabled(), bg: isBgFxEnabled(), blur: get(K_BLUR) !== '0', arena: isLiveArenaOn() }
}
export function setGfx(p: Partial<GfxState>): void {
  if (p.fx) put(K_FX, p.fx === 'auto' ? null : p.fx)
  if (p.res) put(K_RES, p.res === 'auto' ? null : p.res)
  if (p.finish != null) setCardFinishFxEnabled(p.finish)
  if (p.bg != null) setBgFxEnabled(p.bg)
  if (p.arena != null) setLiveArena(p.arena)
  if (p.blur != null) { put(K_BLUR, p.blur ? null : '0'); applyGraphics() }
}
/** Kuris rinkinys atitinka dabartines reikšmes; null = žaidėjas susidėliojo savo. */
export function currentPreset(s: GfxState = getGfx()): GfxPreset | null {
  for (const k of ['auto', 'low', 'medium', 'high'] as GfxPreset[]) {
    const p = GFX_PRESETS[k]
    if (p.fx === s.fx && p.res === s.res && p.finish === s.finish && p.bg === s.bg && p.blur === s.blur && p.arena === s.arena) return k
  }
  return null
}

/** Pritaiko tai, kas gyvena CSS'e (kviečiama layout'e ir pakeitus). */
export function applyGraphics(): void {
  if (typeof document === 'undefined') return
  if (get(K_BLUR) === '0') document.documentElement.dataset.rvnNoblur = '1'
  else delete document.documentElement.dataset.rvnNoblur
}

export function isFpsShown(): boolean { return get(K_FPS) === '1' }
export function setFpsShown(v: boolean): void {
  put(K_FPS, v ? '1' : null)
  try { window.dispatchEvent(new CustomEvent('rvn:fps', { detail: v })) } catch { /* */ }
}
