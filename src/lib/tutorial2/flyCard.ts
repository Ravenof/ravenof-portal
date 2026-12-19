// Mokymų režisūra: korta (pvz. prakeiksmas) atskrenda nuo priešo avataro, sustoja ekrano viduryje,
// kad matytųsi, ir nuskrenda į žaidėjo kaladę, kuri „susimaišo" (siūbteli).
import { playBattleSound } from '@/lib/game/soundManager'

const q = (sels: string[]): HTMLElement | null => {
  for (const s of sels) { const el = document.querySelector(s) as HTMLElement | null; if (el) return el }
  return null
}

export async function flyCardToDeck(image: string | null, fromSels: string[], toSels: string[]): Promise<void> {
  if (typeof document === 'undefined') return
  const fromEl = q(fromSels), toEl = q(toSels)
  if (!fromEl || !toEl) return
  const from = fromEl.getBoundingClientRect(), to = toEl.getBoundingClientRect()
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const w = Math.round(Math.max(96, Math.min(190, window.innerWidth * 0.13))), h = Math.round(w * 4 / 3)
  const el = document.createElement('div')
  el.setAttribute('aria-hidden', 'true')
  el.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px;z-index:345;pointer-events:none;border-radius:10px;`
    + `box-shadow:0 0 0 2px #a855f7,0 0 28px 6px rgba(168,85,247,.65),0 12px 30px rgba(0,0,0,.7);`
    + (image ? `background:#12091c url("${image}") center/cover no-repeat;` : `background:linear-gradient(145deg,#2a1240,#0d0a14);display:grid;place-items:center;font-size:${Math.round(w * 0.4)}px;`)
  if (!image) el.textContent = '☠'
  document.body.appendChild(el)
  const at = (r: DOMRect) => [r.left + r.width / 2 - w / 2, r.top + r.height / 2 - h / 2]
  const [fx, fy] = at(from), [tx, ty] = at(to)
  const cx = window.innerWidth / 2 - w / 2, cy = window.innerHeight * 0.42 - h / 2
  const endScale = Math.max(0.25, Math.min(1, to.width / w))
  try { playBattleSound('curse') } catch { /* garsas neprivalomas */ }
  const anim = el.animate(reduce ? [
    { transform: `translate(${cx}px,${cy}px)`, opacity: 0 }, { transform: `translate(${cx}px,${cy}px)`, opacity: 1, offset: 0.3 },
    { transform: `translate(${tx}px,${ty}px) scale(${endScale})`, opacity: 0 },
  ] : [
    { transform: `translate(${fx}px,${fy}px) scale(0.3) rotate(-12deg)`, opacity: 0 },
    { transform: `translate(${cx}px,${cy}px) scale(1.12) rotate(0deg)`, opacity: 1, offset: 0.28 },
    { transform: `translate(${cx}px,${cy}px) scale(1.12) rotate(0deg)`, opacity: 1, offset: 0.62 },
    { transform: `translate(${tx}px,${ty}px) scale(${endScale}) rotate(10deg)`, opacity: 0.85 },
  ], { duration: reduce ? 1200 : 2400, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' })
  try { await anim.finished } catch { /* nutraukta */ }
  el.remove()
  if (!reduce) toEl.animate([
    { transform: 'none' }, { transform: 'translate(-3px,0) rotate(-4deg) scale(1.08)' },
    { transform: 'translate(3px,0) rotate(4deg) scale(1.08)' }, { transform: 'translate(-2px,0) rotate(-2deg)' }, { transform: 'none' },
  ], { duration: 650, easing: 'ease-in-out' })
}
