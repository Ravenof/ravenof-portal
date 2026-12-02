// ════════════════════════════════════════════════════════════════════════════
// Valdiklio (gamepad) branduolys – be React ir be DOM navigacijos.
//
//   • apklausa per Gamepad API (standartinis išdėstymas + atsarginis D-pad iš ašių),
//   • aktyvus valdiklis = tas, kuriuo paskutinį kartą kažkas paspausta,
//   • ženklų stilius: Xbox / PlayStation (auto pagal valdiklio ID arba rankinis nustatymas),
//   • paspaudimų įvykiai su krypčių kartojimu (greitėjančiu),
//   • įvesties režimas: valdiklis ↔ pelė / lietimas (užuominos rodomos tik valdiklio režime).
//
// UI sluoksnis: src/components/digital/gamepad/GamepadLayer.tsx
// ════════════════════════════════════════════════════════════════════════════
export type PadType = 'xbox' | 'ps'
export type PadGlyphPref = 'auto' | PadType
export type PadDir = 'up' | 'down' | 'left' | 'right'
export type PadBtn = 'a' | 'b' | 'x' | 'y' | 'lb' | 'rb' | 'lt' | 'rt' | 'select' | 'start' | 'l3' | 'r3' | PadDir
export type PadState = {
  /** Ar prijungtas bent vienas valdiklis. */
  connected: boolean
  /** Rodomų ženklų stilius (jau įvertinus rankinį nustatymą). */
  type: PadType
  /** Ar paskutinė įvestis buvo valdikliu (true → rodom fokusą ir užuominas). */
  active: boolean
  /** Aktyvaus valdiklio pavadinimas (nustatymų ekranui). */
  name: string
}

const BTN_INDEX: [number, PadBtn][] = [
  [0, 'a'], [1, 'b'], [2, 'x'], [3, 'y'], [4, 'lb'], [5, 'rb'], [6, 'lt'], [7, 'rt'],
  [8, 'select'], [9, 'start'], [10, 'l3'], [11, 'r3'], [12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'],
]
const ALL: PadBtn[] = BTN_INDEX.map(([, n]) => n)
const DIRS: PadDir[] = ['up', 'down', 'left', 'right']
export const isPadDir = (b: PadBtn): b is PadDir => (DIRS as PadBtn[]).includes(b)

const STICK_ON = 0.6        // svirtis „įjungia" kryptį
const STICK_OFF = 0.4       // …ir „išjungia" tik nukritus žemiau (histerezė – be drebėjimo ties riba)
const SCROLL_DEAD = 0.22
const REPEAT_FIRST = 360
const REPEAT_NEXT = 120
const REPEAT_FAST = 70      // palaikius ilgiau nei REPEAT_ACCEL
const REPEAT_ACCEL = 1400
const PREF_KEY = 'rvn_pad_glyphs'

let state: PadState = { connected: false, type: 'xbox', active: false, name: '' }
let pref: PadGlyphPref = 'auto'
let detected: PadType = 'xbox'
const subs = new Set<() => void>()
const pressSubs = new Set<(b: PadBtn, repeat: boolean, wake: boolean) => void>()
const held: Partial<Record<PadBtn, { since: number; last: number }>> = {}
let stickDir: PadDir | null = null
let activeIndex = -1
let raf = 0
let started = false
let scroll = { x: 0, y: 0 }
let lastInputAt = 0

const set = (p: Partial<PadState>) => {
  const n = { ...state, ...p }
  if (n.connected === state.connected && n.type === state.type && n.active === state.active && n.name === state.name) return
  state = n; subs.forEach((f) => f())
}

export const getPadState = (): PadState => state
export const subscribePad = (f: () => void): (() => void) => { subs.add(f); return () => { subs.delete(f) } }
/**
 * Mygtuko paspaudimas. `repeat` = automatinis kartojimas laikant kryptį;
 * `wake` = pirmas paspaudimas po pelės / lietimo (valdiklio režimas ką tik įsijungė).
 */
export const onPadPress = (f: (b: PadBtn, repeat: boolean, wake: boolean) => void): (() => void) => { pressSubs.add(f); return () => { pressSubs.delete(f) } }
/** Dešinės svirties vektorius slinkimui (−1…1, su mirties zona). */
export const getPadScroll = (): { x: number; y: number } => scroll
/** Kada (performance.now) paskutinį kartą buvo valdiklio įvestis. */
export const getPadLastInputAt = (): number => lastInputAt

export function detectPadType(id: string): PadType {
  const s = (id || '').toLowerCase()
  // Xbox tikrinam PIRMA: „Xbox Wireless Controller" kitaip atitiktų PlayStation šabloną „wireless controller".
  if (/xbox|xinput|microsoft|045e/.test(s)) return 'xbox'
  if (/playstation|dualsense|dualshock|sony|054c|ps[345]\b|wireless controller/.test(s)) return 'ps'
  return 'xbox'
}

export const getPadGlyphPref = (): PadGlyphPref => pref
/** Rankinis ženklų stilius (pvz. PlayStation valdiklis per Steam Input matomas kaip Xbox). */
export function setPadGlyphPref(p: PadGlyphPref): void {
  pref = p
  try { localStorage.setItem(PREF_KEY, p) } catch { /* */ }
  set({ type: p === 'auto' ? detected : p })
}

/** D-pad iš ašių, kai naršyklė valdiklio nesumapina į standartinį išdėstymą. */
export function dpadFromAxes(axes: readonly number[], buttonCount: number): Partial<Record<PadDir, boolean>> {
  const out: Partial<Record<PadDir, boolean>> = {}
  if (buttonCount >= 16) return out
  if (axes.length === 10) {
    // „hat switch" vienoje ašyje: −1 = aukštyn, toliau pagal laikrodžio rodyklę kas 2/7; ramybėje > 1.
    const v = axes[9]
    if (v <= 1.05) {
      const step = Math.round((v + 1) / (2 / 7))
      if (step === 7 || step === 0 || step === 1) out.up = true
      if (step >= 1 && step <= 3) out.right = true
      if (step >= 3 && step <= 5) out.down = true
      if (step >= 5 && step <= 7) out.left = true
    }
    return out
  }
  if (axes.length >= 8) {
    const x = axes[6] ?? 0, y = axes[7] ?? 0
    if (x < -0.5) out.left = true; else if (x > 0.5) out.right = true
    if (y < -0.5) out.up = true; else if (y > 0.5) out.down = true
  }
  return out
}

function pads(): Gamepad[] {
  const out: Gamepad[] = []
  try { for (const g of navigator.getGamepads?.() ?? []) if (g && g.connected) out.push(g) } catch { /* nepalaikoma */ }
  return out
}
const busy = (g: Gamepad) => g.buttons.some((b) => b.pressed || b.value > 0.5) || g.axes.slice(0, 4).some((a) => Math.abs(a) > STICK_ON)

function pick(): Gamepad | null {
  const list = pads()
  if (!list.length) { activeIndex = -1; return null }
  // Aktyvus = tas, kuriuo dabar spaudžiama; jei niekuo – paliekam ankstesnį.
  const cur = list.find((g) => g.index === activeIndex) ?? null
  if (cur && busy(cur)) return cur
  const other = list.find((g) => busy(g))
  const g = other ?? cur ?? list[0]
  activeIndex = g.index
  return g
}

function emit(b: PadBtn, repeat: boolean) {
  lastInputAt = performance.now()
  const wake = !state.active
  set({ active: true })
  pressSubs.forEach((f) => { try { f(b, repeat, wake) } catch (e) { console.warn('[gamepad]', e) } })
}

function tick() {
  raf = requestAnimationFrame(tick)
  const g = pick()
  if (!g) {
    if (state.connected) set({ connected: false, active: false, name: '' })
    scroll = { x: 0, y: 0 }; stickDir = null
    for (const k of ALL) delete held[k]
    return
  }
  detected = detectPadType(g.id)
  const type = pref === 'auto' ? detected : pref
  if (!state.connected || state.type !== type || state.name !== g.id) set({ connected: true, type, name: g.id })

  const now = performance.now()
  const down: Partial<Record<PadBtn, boolean>> = {}
  for (const [i, name] of BTN_INDEX) { const b = g.buttons[i]; if (b && (b.pressed || b.value > 0.5)) down[name] = true }
  if (g.mapping !== 'standard') Object.assign(down, dpadFromAxes(g.axes, g.buttons.length))

  // Kairė svirtis → viena kryptis (dominuojanti ašis) su histereze.
  const ax = g.axes[0] ?? 0, ay = g.axes[1] ?? 0
  const mag = Math.max(Math.abs(ax), Math.abs(ay))
  if (mag > STICK_ON) stickDir = Math.abs(ax) > Math.abs(ay) ? (ax > 0 ? 'right' : 'left') : (ay > 0 ? 'down' : 'up')
  else if (mag < STICK_OFF) stickDir = null
  if (stickDir) down[stickDir] = true

  const rx = g.axes[2] ?? 0, ry = g.axes[3] ?? 0
  scroll = { x: Math.abs(rx) > SCROLL_DEAD ? rx : 0, y: Math.abs(ry) > SCROLL_DEAD ? ry : 0 }
  if (scroll.x || scroll.y) { lastInputAt = now; set({ active: true }) }

  for (const name of ALL) {
    const h = held[name]
    if (down[name]) {
      if (!h) { held[name] = { since: now, last: now }; emit(name, false) }
      else if (isPadDir(name)) {
        const age = now - h.since
        if (age > REPEAT_FIRST && now - h.last > (age > REPEAT_ACCEL ? REPEAT_FAST : REPEAT_NEXT)) { h.last = now; emit(name, true) }
      }
    } else if (h) delete held[name]
  }
}

const editable = (el: EventTarget | null) => {
  const h = el as HTMLElement | null
  return !!h && (h.tagName === 'INPUT' || h.tagName === 'TEXTAREA' || h.tagName === 'SELECT' || h.isContentEditable)
}

/** Paleidžia apklausą (saugu kviesti kelis kartus). */
export function startGamepad(): void {
  if (started || typeof window === 'undefined') return
  started = true
  try { const p = localStorage.getItem(PREF_KEY); if (p === 'xbox' || p === 'ps' || p === 'auto') pref = p } catch { /* */ }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick) }
  window.addEventListener('gamepadconnected', kick)
  window.addEventListener('gamepaddisconnected', () => { if (!pads().length) set({ connected: false, active: false, name: '' }) })

  // Pelė / lietimas → išjungiam valdiklio režimą (tik TIKRI įvykiai, ne mūsų sintetiniai).
  const off = (e: Event) => { if (e.isTrusted && state.active) set({ active: false }) }
  let mx = 0, my = 0
  window.addEventListener('mousemove', (e) => {
    if (!e.isTrusted) return
    if (Math.abs(e.clientX - mx) + Math.abs(e.clientY - my) > 8) { mx = e.clientX; my = e.clientY; off(e) }
  }, { passive: true })
  window.addEventListener('pointerdown', off, { passive: true, capture: true })
  window.addEventListener('touchstart', off, { passive: true, capture: true })
  window.addEventListener('wheel', off, { passive: true })

  // Android WebView / kai kurios naršyklės valdiklio D-pad ir A papildomai paverčia klaviatūros
  // įvykiais (rodyklės, Enter) → puslapis slinktų ir mygtukai būtų spaudžiami du kartus.
  // Jei ką tik buvo valdiklio įvestis – tokius įvykius sustabdom (teksto laukuose – ne).
  window.addEventListener('keydown', (e) => {
    if (!state.active || performance.now() - lastInputAt > 250) return
    if (editable(e.target)) return
    if (e.key.startsWith('Arrow') || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation() }
  }, { capture: true })

  if (pads().length) kick()
  // Kai kurios naršyklės valdiklį „parodo" tik po pirmo paspaudimo – pasitikrinam retkarčiais.
  window.setInterval(() => { if (!raf && pads().length) kick() }, 1500)
}

/** Trumpas vibracijos impulsas (jei valdiklis ir naršyklė palaiko). */
export function padRumble(ms = 60, strength = 0.4): void {
  try {
    const g = pads().find((p) => p.index === activeIndex) as (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } }) | undefined
    void g?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength })?.catch?.(() => { /* */ })
  } catch { /* */ }
}
