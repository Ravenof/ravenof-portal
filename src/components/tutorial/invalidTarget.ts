// ── Negalimo taikinio ženklas (935) ───────────────────────────────────────────
// Didelis raudonas „draudžiama" ženklas ANT paspausto taikinio + trumpas paaiškinimas šalia.
// Imperatyvus DOM (kaip kiti tactile efektai) – jokio React perpiešimo. Vienu metu – vienas.
import { invalidPulse } from './CardTactile'

let cur: HTMLElement | null = null
let timer = 0

export function showInvalidTarget(el: Element | null | undefined, text: string): void {
  if (typeof document === 'undefined' || !el) return
  const r = el.getBoundingClientRect()
  if (r.width === 0) return
  hideInvalidTarget()
  invalidPulse(el)
  const x = r.left + r.width / 2, y = r.top + r.height / 2
  const size = Math.round(Math.max(44, Math.min(92, Math.min(r.width, r.height) * 0.8)))
  const root = document.createElement('div')
  root.className = 'rvn-notgt'
  root.setAttribute('role', 'alert')
  const sign = document.createElement('div')
  sign.className = 'rvn-notgt-sign'
  sign.style.cssText = `left:${x}px;top:${y}px;width:${size}px;height:${size}px`
  sign.innerHTML = '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><circle cx="24" cy="24" r="19" fill="rgba(20,4,8,.62)"/><path d="M11 11 37 37" stroke="#1a0508" stroke-width="10"/><circle cx="24" cy="24" r="19" stroke="#1a0508" stroke-width="9"/><path d="M11 11 37 37" stroke="#ff4d4d" stroke-width="6"/><circle cx="24" cy="24" r="19" stroke="#ff4d4d" stroke-width="5.5"/></svg>'
  const label = document.createElement('div')
  label.className = 'rvn-notgt-label'
  label.textContent = text
  root.append(sign, label)
  document.body.appendChild(root)
  // Paaiškinimas po taikiniu; jei netelpa – virš jo. Niekada neišlenda už ekrano.
  const lr = label.getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight
  const below = r.bottom + 8 + lr.height < H - 8
  label.style.left = `${Math.max(8, Math.min(W - lr.width - 8, x - lr.width / 2))}px`
  label.style.top = `${below ? r.bottom + 8 : Math.max(8, r.top - lr.height - 8)}px`
  cur = root
  try { navigator.vibrate?.([12, 40, 12]) } catch { /* nepalaikoma */ }
  timer = window.setTimeout(hideInvalidTarget, 1900)
}

export function hideInvalidTarget(): void {
  window.clearTimeout(timer)
  cur?.remove()
  cur = null
}
