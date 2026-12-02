// Valdiklio sluoksnio DOM pagalbininkai: kas yra fokusuojama, kas realiai matoma (viršutiniame
// sluoksnyje), etiketės užuominoms, „atgal / uždaryti" mygtukų paieška, slinkimo konteineriai.
import type { PadBtn, PadDir } from '@/lib/gamepad/core'
import type { Box } from '@/lib/gamepad/spatial'

export const BATTLE_SEL = '[data-hand-uid], [data-unit-uid], [data-player], [data-artifact-uid]'
export const BASE_SEL = 'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="radio"], [role="checkbox"], [role="switch"], [role="menuitem"], [role="option"], [data-gp]'
const ALL_SEL = `${BASE_SEL}, ${BATTLE_SEL}`

export const boxOf = (el: Element): Box => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height } }
export const centerOf = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
export const isBattleEl = (el: Element) => el.matches(BATTLE_SEL)

// Tikrinam kelis taškus: vėduokle sudėtų rankos kortų centrą dažnai dengia kaimyninė korta.
const PTS: [number, number][] = [[0.5, 0.5], [0.15, 0.5], [0.85, 0.5], [0.5, 0.15], [0.5, 0.85]]

/** Taškas, kuriame elementas realiai „pasiekiamas" (jo nedengia kitas sluoksnis), arba null. */
export function hitPoint(el: Element): { x: number; y: number; top: HTMLElement } | null {
  const h = el as HTMLElement
  if ((h as HTMLButtonElement).disabled || h.getAttribute('aria-disabled') === 'true') return null
  const r = h.getBoundingClientRect()
  if (r.width < 6 || r.height < 6) return null
  const vw = window.innerWidth, vh = window.innerHeight
  for (const [px, py] of PTS) {
    const x = r.left + r.width * px, y = r.top + r.height * py
    if (x < 0 || y < 0 || x >= vw || y >= vh) continue
    const top = document.elementFromPoint(x, y) as HTMLElement | null
    if (top && (top === el || el.contains(top))) return { x, y, top }
  }
  return null
}
export const hitVisible = (el: Element | null | undefined): boolean => !!el && el.isConnected && !!hitPoint(el)

/** Visi šiuo metu pasiekiami interaktyvūs elementai (viršutinis sluoksnis – per hit-testą). */
export function candidates(filter?: (el: HTMLElement) => boolean): HTMLElement[] {
  const out: HTMLElement[] = []
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(ALL_SEL))) {
    if (el.closest('[data-gp-ignore]')) continue
    if (el.parentElement?.closest(BATTLE_SEL)) continue      // kortos viduje esantys elementai – valdom pačią kortą
    if (filter && !filter(el)) continue
    if (hitPoint(el)) out.push(el)
  }
  return out
}

const clean = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim()
/** Trumpa elemento etiketė užuominai. */
export function labelOf(el: HTMLElement, max = 20): string {
  const s = clean(el.getAttribute('data-gp-label')) || clean(el.getAttribute('aria-label')) || clean(el.getAttribute('title')) || clean(el.textContent)
  return s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s
}

/** Ar elementas yra perdengiančiame sluoksnyje (langas / pilno ekrano skydas), o ne pagrindiniame puslapyje. */
export function inOverlay(el: Element): boolean {
  const vw = window.innerWidth, vh = window.innerHeight
  for (let p: Element | null = el; p && p !== document.body; p = p.parentElement) {
    if (p.getAttribute('role') === 'dialog' || p.getAttribute('aria-modal') === 'true') return true
    if (getComputedStyle(p).position === 'fixed') {
      const r = p.getBoundingClientRect()
      if (r.width >= vw * 0.6 && r.height >= vh * 0.6) return true
    }
  }
  return false
}

const CLOSE_RE = /uždaryti|close|atšaukti|atsisakyti|cancel|dismiss/i
const BACK_RE = /atgal|grįžti|back/i
const attrText = (e: HTMLElement) => `${e.getAttribute('aria-label') ?? ''} ${e.getAttribute('title') ?? ''}`
export const isCloseLike = (e: HTMLElement) => e.hasAttribute('data-gp-close') || CLOSE_RE.test(attrText(e)) || /^[✕×✖xX]$/.test(clean(e.textContent)) || (clean(e.textContent).length < 22 && CLOSE_RE.test(clean(e.textContent)))
export const isBackLike = (e: HTMLElement) => e.hasAttribute('data-gp-back') || BACK_RE.test(attrText(e)) || /^[‹←<]/.test(clean(e.textContent)) || (clean(e.textContent).length < 16 && BACK_RE.test(clean(e.textContent)))

/**
 * Ekrano deklaruoti mygtukų susiejimai: `data-gp-key="x|y|lt|rt|start|select|l3|r3"` ant mygtuko
 * (arba ant jo apvalkalo). Valdiklio mygtukas tą elementą paspaudžia, o užuominų juosta ir ženkliukas
 * ant paties elemento parodo, ką spausti.
 */
export function keyedElements(): Map<PadBtn, HTMLElement> {
  const map = new Map<PadBtn, HTMLElement>()
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-gp-key]'))) {
    const k = el.getAttribute('data-gp-key') as PadBtn
    if (!k || map.has(k) || el.closest('[data-gp-ignore]')) continue
    const tgt = el.matches(BASE_SEL) ? el : el.querySelector<HTMLElement>(BASE_SEL)
    if (tgt && hitPoint(tgt)) map.set(k, tgt)
  }
  return map
}

/** Artimiausias protėvis, kurį dar galima slinkti nurodyta kryptimi. */
export function scrollParent(el: Element | null, dir: PadDir): HTMLElement | null {
  const vert = dir === 'up' || dir === 'down'
  for (let p = el?.parentElement ?? null; p && p !== document.documentElement; p = p.parentElement) {
    const st = getComputedStyle(p)
    const ov = vert ? st.overflowY : st.overflowX
    if (ov !== 'auto' && ov !== 'scroll') continue
    const can = vert
      ? (dir === 'down' ? p.scrollTop + p.clientHeight < p.scrollHeight - 2 : p.scrollTop > 1)
      : (dir === 'right' ? p.scrollLeft + p.clientWidth < p.scrollWidth - 2 : p.scrollLeft > 1)
    if (can) return p
  }
  return null
}

/** Didžiausias matomas vertikaliai slenkamas konteineris (LT/RT puslapio slinkimui). */
export function mainScroller(from: Element | null): HTMLElement | null {
  for (let p = from?.parentElement ?? null; p && p !== document.documentElement; p = p.parentElement) {
    const ov = getComputedStyle(p).overflowY
    if ((ov === 'auto' || ov === 'scroll') && p.scrollHeight > p.clientHeight + 8) return p
  }
  let best: HTMLElement | null = null, area = 0
  for (const p of Array.from(document.querySelectorAll<HTMLElement>('main, [class*="overflow-y-auto"], [class*="ravenof-scroll"]'))) {
    if (p.scrollHeight <= p.clientHeight + 8) continue
    const ov = getComputedStyle(p).overflowY
    if (ov !== 'auto' && ov !== 'scroll') continue
    const c = centerOf(p); const top = document.elementFromPoint(c.x, c.y)
    if (!top || !p.contains(top)) continue
    const a = p.clientWidth * p.clientHeight
    if (a > area) { area = a; best = p }
  }
  return best
}

/** Slankiklio (range) žingsnis valdikliu: ~5 % diapazono per paspaudimą. */
export function stepRange(el: HTMLInputElement, dir: 1 | -1): void {
  const step = Number(el.step) || 1, min = Number(el.min || 0), max = Number(el.max || 100)
  const v = Math.min(max, Math.max(min, Number(el.value) + dir * step * Math.max(1, Math.round((max - min) / step / 20))))
  // React kontroliuojamam laukui reikšmę reikia nustatyti per natyvų setter'į – kitaip onChange nesuveiks.
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, String(v))
  el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }))
}

/** <select> reikšmės keitimas valdikliu. */
export function stepSelect(el: HTMLSelectElement, dir: 1 | -1): void {
  const n = el.options.length; if (!n) return
  const i = (el.selectedIndex + dir + n) % n
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')?.set?.call(el, el.options[i].value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

/** Pelės užvedimo imitacija – kad valdikliu fokusuota korta rodytų tą pačią peržiūrą kaip užvedus pelę. */
export function hover(el: HTMLElement, on: boolean): void {
  if (!el.isConnected) return
  const c = centerOf(el)
  const tgt = on ? (hitPoint(el)?.top ?? el) : el
  try { tgt.dispatchEvent(new MouseEvent(on ? 'mouseover' : 'mouseout', { bubbles: true, cancelable: true, clientX: c.x, clientY: c.y, relatedTarget: null })) } catch { /* */ }
}

/** Ar elementas nukirptas (už ekrano arba už slenkamo konteinerio ribų), o ne uždengtas kito sluoksnio. */
export function isClipped(el: Element): boolean {
  const c = centerOf(el)
  if (c.x < 0 || c.y < 0 || c.x >= window.innerWidth || c.y >= window.innerHeight) return true
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const st = getComputedStyle(p)
    if (st.overflowX === 'visible' && st.overflowY === 'visible') continue
    const r = p.getBoundingClientRect()
    if (c.x < r.left || c.x > r.right || c.y < r.top || c.y > r.bottom) return true
  }
  return false
}

/**
 * Paslenka artimiausius SLENKAMUS (auto/scroll) protėvius, kad elementas būtų matomas.
 * Sąmoningai ne scrollIntoView(): jis pajudintų ir overflow:hidden konteinerius (pvz. kovos lentą,
 * kai rankos kortos tyčia kyšo už ekrano krašto).
 */
export function reveal(el: Element): void {
  const m = 14
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const st = getComputedStyle(p)
    const sy = (st.overflowY === 'auto' || st.overflowY === 'scroll') && p.scrollHeight > p.clientHeight + 1
    const sx = (st.overflowX === 'auto' || st.overflowX === 'scroll') && p.scrollWidth > p.clientWidth + 1
    if (!sy && !sx) continue
    const r = el.getBoundingClientRect(), pr = p.getBoundingClientRect()
    if (sy) { if (r.top < pr.top + m) p.scrollTop -= pr.top + m - r.top; else if (r.bottom > pr.bottom - m) p.scrollTop += r.bottom - (pr.bottom - m) }
    if (sx) { if (r.left < pr.left + m) p.scrollLeft -= pr.left + m - r.left; else if (r.right > pr.right - m) p.scrollLeft += r.right - (pr.right - m) }
  }
}
