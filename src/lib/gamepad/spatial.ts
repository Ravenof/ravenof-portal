// Erdvinė navigacija: iš stačiakampio `from` kryptimi `dir` parenka geriausią kandidatą.
// Grynas skaičiavimas (be DOM) – testuojama tests/unit/gamepad-spatial.test.ts.
import type { PadDir } from './core'

export type Box = { x: number; y: number; w: number; h: number }

/**
 * Grąžina geriausio kandidato indeksą arba −1.
 *
 * 1) Griežtas praėjimas: atstumas matuojamas tarp KRAŠTŲ (ne centrų) – kitaip dideli skydeliai
 *    atrodo „toli" ir fokusas nušoka įstrižai. Kandidatai, kurie per daug į šoną, atmetami.
 * 2) Atsarginis praėjimas (jei griežtas nieko nerado): bet kas ~75° kūgyje ta kryptimi –
 *    kad fokusas niekada „neįstrigtų", kai elementas yra įstrižai.
 */
export function pickInDirection(from: Box, dir: PadDir, boxes: readonly Box[]): number {
  const horiz = dir === 'left' || dir === 'right'
  const sign = dir === 'right' || dir === 'down' ? 1 : -1
  const fcx = from.x + from.w / 2, fcy = from.y + from.h / 2
  // viskas perskaičiuojama į „pagrindinę" (a) ir „skersinę" (o) ašis
  const fa0 = horiz ? from.x : from.y, fa1 = fa0 + (horiz ? from.w : from.h)
  const fo0 = horiz ? from.y : from.x, fo1 = fo0 + (horiz ? from.h : from.w)
  const fac = horiz ? fcx : fcy, foc = horiz ? fcy : fcx

  let win = -1, score = Infinity
  let win2 = -1, score2 = Infinity
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i]
    const a0 = horiz ? b.x : b.y, a1 = a0 + (horiz ? b.w : b.h)
    const o0 = horiz ? b.y : b.x, o1 = o0 + (horiz ? b.h : b.w)
    const ac = (a0 + a1) / 2, oc = (o0 + o1) / 2
    const dC = (ac - fac) * sign                       // centro poslinkis kryptimi
    if (dC <= 6) continue                              // ne toje pusėje
    const dOc = Math.abs(oc - foc)

    // atsarginis (kūgis)
    if (dOc <= dC * 3.7) { const s2 = dC + dOc * 2; if (s2 < score2) { score2 = s2; win2 = i } }

    // griežtas: tolimasis kandidato kraštas turi būti už mūsų krašto
    const beyond = sign > 0 ? a1 > fa1 + 4 : a0 < fa0 - 4
    if (!beyond) continue
    const gap = Math.max(0, sign > 0 ? a0 - fa1 : fa0 - a1)
    const overlap = o0 < fo1 && o1 > fo0
    const orthGap = overlap ? 0 : Math.min(Math.abs(o0 - fo1), Math.abs(fo0 - o1))
    if (orthGap > gap + 160) continue                  // per daug į šoną – ne ta kryptis
    const s = gap + dC * 0.35 + orthGap * 2.5 + dOc * 0.15
    if (s < score) { score = s; win = i }
  }
  return win >= 0 ? win : win2
}
