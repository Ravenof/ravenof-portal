'use client'

// ── ChampionTribute (934) — čempiono aukojimo scena ───────────────────────────
// Čempionas pakimba virš lauko tarp dviejų aukų vietų, rankos kortos lieka ATVERSTOS.
// Bakstelėjimas (arba tempimas ant čempiono) = auka, dar vienas – atsiimti. Surinkus auką
// CHARGE_S užsipildo žiedas (dar galima persigalvoti), tada aukos sudega ir žarijos
// sulekia į čempioną. Taisyklė ta pati: 2 kortos iš rankos ARBA 1 padaras iš lauko.
//
// Scena yra ATSKIRAS sluoksnis su savo kortų kopijomis, todėl veikia vienodai visuose
// kovos išdėstymuose. Kortų padėtis rašoma TIESIAI į DOM (viena rAF kilpa su spyruoklėmis),
// React perpiešia tik pasikeitus pasirinkimui. Variklis kviečiamas vieną kartą – onDone.
// HTML prototipas: ravenof-cempiono-aukojimas-preview.html (projekto aplankas).

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fxDpr } from '@/lib/digital/graphics'
import { createPortal } from 'react-dom'
import type { TutCard } from '@/lib/tutorial/engine'
import { playBattleSound } from '@/lib/game/soundManager'
import { playCardPick, playCardPlace, playTributeCharge } from '@/lib/ui-sound'
import { isReducedMotionEnabled } from '@/lib/settings'

/** Kiek laiko surinkus auką dar galima persigalvoti. */
const CHARGE_S = 0.8
const BURN_S = 0.52
const FADE_MS = 240
const HOLD_MS = 300
/** Kortos proporcija – kaip MiniCard (3:4). */
const RATIO = 4 / 3

export interface TributePick { handUids?: string[]; unitUid?: string }
export interface TributeState { open: boolean; picked: number }

type Zone = 'champ' | 'hand' | 'unit' | 'sac'
interface Item {
  card: TutCard; uid: string; from: 'champ' | 'hand' | 'unit'; zone: Zone; el: HTMLElement | null
  x: number; y: number; w: number; r: number; vx: number; vy: number; vw: number; vr: number
  hx: number; hy: number; hw: number   // padaro vieta lentoje
  gone?: boolean
}
interface Part { x: number; y: number; vx: number; vy: number; l: number; m: number; s: number; c: string; k: number; home: boolean }
interface Ring { x: number; y: number; r: number; l: number; m: number; t: number; c: string }

export interface ChampionTributeProps {
  champion: TutCard
  hand: TutCard[]
  units: { uid: string; card: TutCard }[]
  /** Iš kur čempionas atskrenda (numetimo taškas). */
  origin: { x: number; y: number } | null
  /** Čempionas numestas tiesiai ant šio padaro – jis iškart tampa auka. */
  presetUnit?: string | null
  /** Ar kortos iš rankos tinka (pilname lauke reikia aukoti padarą, kad atsirastų vieta). */
  handAllowed: boolean
  renderCard: (c: TutCard, w: number) => React.ReactNode
  labels: { pickBoth: string; pickHand: string; pickUnit: string; oneMore: string; charging: string; slot: string; unitWorth: string; cancel: string }
  onInspect: (c: TutCard) => void
  onState?: (s: TributeState) => void
  onDone: (p: TributePick) => void
  onClose: () => void
}

// Kortų plotis DOM'e pastovus, dydis keičiamas scale – jokio layout perskaičiavimo animuojant.
const BASE_W = 200
const NW = 90, NH = 120
let NOISE: Float32Array | null = null
/** Minkštas triukšmas kortos degimo kraštui (skaičiuojamas vieną kartą). */
function noise(): Float32Array {
  if (NOISE) return NOISE
  const a = new Float32Array(NW * NH)
  for (const [s, k] of [[20, 0.5], [8, 0.3], [3, 0.2]] as const) {
    const w = Math.ceil(NW / s) + 2, h = Math.ceil(NH / s) + 2
    const g = Array.from({ length: w * h }, Math.random)
    for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) {
      const X = x / s, Y = y / s, i = X | 0, j = Y | 0, u = X - i, v = Y - j
      a[y * NW + x] += k * ((g[j * w + i] * (1 - u) + g[j * w + i + 1] * u) * (1 - v) + (g[(j + 1) * w + i] * (1 - u) + g[(j + 1) * w + i + 1] * u) * v)
    }
  }
  let mi = 9, ma = 0
  for (const v of a) { mi = Math.min(mi, v); ma = Math.max(ma, v) }
  NOISE = a.map((v) => (v - mi) / (ma - mi))
  return NOISE
}

const sprites = new Map<string, HTMLCanvasElement>()
function sprite(c: string): HTMLCanvasElement {
  const hit = sprites.get(c)
  if (hit) return hit
  const cv = document.createElement('canvas')
  cv.width = cv.height = 32
  const g = cv.getContext('2d')!
  g.globalAlpha = 0.55; g.fillStyle = c; g.fillRect(0, 0, 32, 32); g.globalAlpha = 1
  g.globalCompositeOperation = 'destination-in'
  const m = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  m.addColorStop(0, '#000'); m.addColorStop(0.35, 'rgba(0,0,0,0.75)'); m.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = m; g.fillRect(0, 0, 32, 32)
  g.globalCompositeOperation = 'lighter'
  const q = g.createRadialGradient(16, 16, 0, 16, 16, 8)
  q.addColorStop(0, '#fff'); q.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = q; g.fillRect(0, 0, 32, 32)
  sprites.set(c, cv)
  return cv
}

const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p) } catch { /* nepalaikoma */ } }
const EMBER = '#ff8a3c', GOLD = '#ffc94d', BLOOD = '#ff5d5d'

export function ChampionTribute(props: ChampionTributeProps) {
  const pr = useRef(props)
  pr.current = props
  const { champion, labels } = props
  const color = /^#[0-9a-f]{6}$/i.test(champion.factionColor ?? '') ? champion.factionColor : '#a98bff'

  // Kortų sąrašas fiksuojamas atidarymo metu – scena trunka tik vieną pasirinkimą.
  const [items] = useState<Item[]>(() => {
    const mk = (card: TutCard, uid: string, from: Item['from']): Item => ({ card, uid, from, zone: from, el: null, x: 0, y: 0, w: 80, r: 0, vx: 0, vy: 0, vw: 0, vr: 0, hx: 0, hy: 0, hw: 60 })
    return [mk(champion, champion.uid, 'champ'), ...props.units.map((u) => mk(u.card, u.uid, 'unit')), ...props.hand.map((c) => mk(c, c.uid, 'hand'))]
  })
  const [sac, setSac] = useState<string[]>([])
  const [phase, setPhase] = useState<'pick' | 'charge' | 'burn' | 'out'>('pick')
  const rootRef = useRef<HTMLDivElement | null>(null)
  const underRef = useRef<HTMLCanvasElement | null>(null)
  const overRef = useRef<HTMLCanvasElement | null>(null)
  const ringRef = useRef<SVGSVGElement | null>(null)
  const chargeRef = useRef<SVGCircleElement | null>(null)
  const sockRefs = useRef<(HTMLDivElement | null)[]>([null, null])
  const hintRef = useRef<HTMLDivElement | null>(null)
  const api = useRef<{ offer: (it: Item) => void; cancel: () => void }>({ offer: () => {}, cancel: () => {} })

  const hasUnits = items.some((i) => i.from === 'unit')
  const handOk = props.handAllowed && items.filter((i) => i.from === 'hand').length >= 2
  const unitSac = sac.length > 0 && items.find((i) => i.uid === sac[0])?.from === 'unit'
  const pts = unitSac ? 2 : sac.length

  const onStateRef = useRef(props.onState)
  onStateRef.current = props.onState
  useEffect(() => { onStateRef.current?.({ open: phase === 'pick' || phase === 'charge', picked: pts }) }, [phase, pts])
  useEffect(() => () => onStateRef.current?.({ open: false, picked: 0 }), [])

  useLayoutEffect(() => {
    const root = rootRef.current, under = underRef.current, over = overRef.current
    if (!root || !under || !over) return
    const RM = isReducedMotionEnabled()
    const champ = items[0]
    let W = 0, H = 0, aw = 0, ax = 0, ay = 0, sw = 0, sd = 0, cw = 0, handY = 0
    let order = items.filter((i) => i.from === 'hand')
    let chosen: Item[] = []
    let st: 'pick' | 'charge' | 'burn' | 'out' = 'pick'
    let charge = 0, clock = 0, last = 0, raf = 0, dead = false
    let parts: Part[] = [], rings: Ring[] = []
    let hover: Item | null = null
    let drag: { it: Item; id: number; sx: number; sy: number; x: number; y: number; on: boolean; held: boolean } | null = null
    const timers = new Set<number>()
    const later = (ms: number, fn: () => void) => { const id = window.setTimeout(() => { timers.delete(id); if (!dead) fn() }, ms); timers.add(id) }
    const u = under.getContext('2d')!, o = over.getContext('2d')!

    const rectOf = (sel: string) => {
      const r = document.querySelector(sel)?.getBoundingClientRect()
      return r && r.width > 0 ? r : null
    }
    const layout = () => {
      W = window.innerWidth; H = window.innerHeight
      let top = H, bottom = 0
      for (const it of items) if (it.from === 'unit') {
        const r = rectOf(`[data-unit-uid="${CSS.escape(it.uid)}"]`)
        if (r) { it.hx = r.left + r.width / 2; it.hy = r.top + r.height / 2; it.hw = Math.min(r.width, r.height / RATIO); top = Math.min(top, r.top); bottom = Math.max(bottom, r.bottom) }
      }
      const zone = rectOf('[data-tut="units-you"]')
      if (bottom === 0) { top = zone?.top ?? H * 0.45; bottom = zone?.bottom ?? H * 0.62 }
      const n = Math.max(1, order.length)
      const hh = Math.min(H * 0.44, Math.max(H * 0.31, (H - bottom - 40) / 0.92))
      cw = Math.min(hh / RATIO, W * 0.2, (W * 0.94) / (1 + (Math.min(n, 9) - 1) * 0.42))
      handY = H - cw * RATIO * 0.42
      // Telefone ranka dengia savo padarų eilę – scenoje padarus pakeliam virš kortų, kad būtų pasiekiami.
      const lift = Math.max(0, bottom + 40 - (handY - cw * RATIO * 0.5))
      if (lift > 0) for (const it of items) if (it.from === 'unit') it.hy -= lift
      top = Math.min(Math.max(top - lift, H * 0.34), H * 0.62)
      // Altorius – visa vieta virš savų padarų eilės.
      aw = Math.min(W * 0.24, (top * 0.8) / RATIO); ax = W / 2; ay = top * 0.49
      sw = aw * 0.74; sd = aw * 1.14
      const dpr = fxDpr(1.5)
      for (const [c, g] of [[under, u], [over, o]] as const) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0) }
      const rg = ringRef.current
      if (rg) { rg.style.left = `${ax}px`; rg.style.top = `${ay}px`; rg.style.width = rg.style.height = `${aw * 1.82}px` }
      sockRefs.current.forEach((s, i) => { if (s) { s.style.left = `${ax + (i ? 1 : -1) * sd}px`; s.style.top = `${ay}px`; s.style.width = `${sw}px`; s.style.height = `${sw * RATIO}px`; s.style.fontSize = `${Math.max(10, Math.min(16, sw * 0.17))}px` } })
      if (hintRef.current) hintRef.current.style.top = `${handY - cw * RATIO * 0.5 - 21}px`
    }
    layout()

    // Pradžios padėtys – ten, kur kortos realiai yra ekrane.
    const pileRect = rectOf('[data-tut="hand"]')
    for (const it of items) {
      const r = rectOf(`[data-${it.from === 'unit' ? 'unit' : 'hand'}-uid="${CSS.escape(it.uid)}"]`)
      if (r) { it.x = r.left + r.width / 2; it.y = r.top + r.height / 2; it.w = Math.min(r.width, r.height / RATIO) }
      else { it.x = pileRect ? pileRect.left + pileRect.width / 2 : W / 2; it.y = H; it.w = cw * 0.6 }
    }
    const og = pr.current.origin
    if (og) { champ.x = og.x; champ.y = og.y; champ.w = aw * 0.9 }

    const burst = (x: number, y: number, n: number, sp: number, c: string, s = 9, m = 0.6) => {
      for (let i = 0, k = RM ? n >> 2 : n; i < k; i++) {
        const a = Math.random() * 6.283, v = sp * (0.3 + Math.random())
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 0, m: m * (0.6 + Math.random() * 0.7), s: s * (0.5 + Math.random()), c, k: 0, home: false })
      }
    }
    const ring = (x: number, y: number, r: number, c: string, t = 6, m = 0.45) => rings.push({ x, y, r, c, t, m, l: 0 })
    const setCharge = (v: number) => { charge = v; chargeRef.current?.setAttribute('stroke-dasharray', `${Math.min(1, v) * 100} 100`) }
    const enough = () => chosen.length >= 2 || chosen[0]?.from === 'unit'
    const canOffer = (it: Item) => it.zone === 'sac' || it.from === 'unit' || (it.from === 'hand' && pr.current.handAllowed)
    const sync = () => {
      setCharge(0)
      st = enough() ? 'charge' : 'pick'
      setSac(chosen.map((c) => c.uid)); setPhase(st)
    }
    const back = (it: Item) => {
      chosen = chosen.filter((c) => c !== it)
      it.zone = it.from
      if (it.from === 'hand') order = items.filter((i) => i.zone === 'hand')
    }
    const offer = (it: Item) => {
      if ((st !== 'pick' && st !== 'charge') || it.from === 'champ' || !canOffer(it)) return
      if (it.zone === 'sac') { back(it); playBattleSound('returnHand', 0.4); buzz(8); sync(); return }
      if (it.from === 'unit') for (const c of [...chosen]) back(c)
      else {
        for (const c of [...chosen]) if (c.from === 'unit') back(c)
        if (chosen.length >= 2) back(chosen[0])
      }
      it.zone = 'sac'; chosen.push(it)
      order = items.filter((i) => i.zone === 'hand')
      hover = null
      playCardPick(); buzz(12)
      later(210, () => {
        const i = chosen.indexOf(it)
        if (i < 0) return
        const x = ax + (i ? 1 : -1) * sd
        playCardPlace(); playBattleSound('reactionSet', 0.4); buzz(16)
        ring(x, ay, sw * 1.05, BLOOD, 5); burst(x, ay, 16, sw * 2.2, BLOOD, 8, 0.5)
        if (it.from === 'unit') ring(ax + sd, ay, sw * 1.05, BLOOD, 5)
      })
      sync()
    }

    /** Kortos sudegimas. Kaukė piešiama atskirai, tad veikia ir su kito serverio paveikslais. */
    const burn = (it: Item) => new Promise<void>((res) => {
      const el = it.el, img = el?.querySelector('img') as HTMLImageElement | null
      if (!el || !img || !img.complete || !img.naturalWidth) { if (el) { el.style.transition = 'opacity .3s'; el.style.opacity = '0' } later(300, res); return }
      const N = noise(), dir = it.x < champ.x ? 1 : -1
      const mk = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
      const out = mk(240, 320), mask = mk(NW, NH), edge = mk(NW, NH)
      const go = out.getContext('2d')!, gm = mask.getContext('2d')!, ge = edge.getContext('2d')!
      const dm = gm.createImageData(NW, NH), de = ge.createImageData(NW, NH)
      out.className = 'rvn-trib-burn'
      let t = 0, prev = performance.now()
      const step = () => {
        if (dead) return
        const now = performance.now()
        t += (now - prev) / 1000 / BURN_S; prev = now
        for (let y = 0; y < NH; y++) for (let x = 0; x < NW; x++) {
          const k = y * NW + x, i = k * 4
          const v = N[k] * 0.62 + (dir > 0 ? x / NW : 1 - x / NW) * 0.38 - t * 1.1
          const e = v > 0 && v < 0.09 ? 1 - v / 0.09 : 0
          dm.data[i + 3] = v > 0 ? 255 : 0
          de.data[i] = 255; de.data[i + 1] = 120 + 110 * e; de.data[i + 2] = 60 + 150 * e; de.data[i + 3] = e * 255
          if (e > 0.8 && Math.random() < (RM ? 0.002 : 0.012)) {
            const q = it.w / NW
            parts.push({ x: it.x + (x - NW / 2) * q, y: it.y + (y - NH / 2) * q, vx: (Math.random() - 0.5) * 90, vy: -40 - Math.random() * 110, l: 0, m: 0.5 + Math.random() * 0.35, s: 6 + Math.random() * 7, c: Math.random() < 0.55 ? EMBER : color, k: 0, home: true })
          }
        }
        gm.putImageData(dm, 0, 0); ge.putImageData(de, 0, 0)
        go.globalCompositeOperation = 'source-over'; go.clearRect(0, 0, 240, 320)
        // object-fit: cover – kaip MiniCard
        const s = Math.max(240 / img.naturalWidth, 320 / img.naturalHeight), iw = img.naturalWidth * s, ih = img.naturalHeight * s
        go.drawImage(img, (240 - iw) / 2, (320 - ih) / 2, iw, ih)
        go.globalCompositeOperation = 'destination-in'; go.drawImage(mask, 0, 0, 240, 320)
        go.globalCompositeOperation = 'source-over'; go.drawImage(edge, 0, 0, 240, 320)
        if (!out.isConnected) { el.appendChild(out); (el.firstElementChild as HTMLElement).style.opacity = '0' }
        if (t < 1) requestAnimationFrame(step); else { it.gone = true; el.style.visibility = 'hidden'; res() }
      }
      step()
    })
    const commit = async () => {
      st = 'burn'; setPhase('burn'); drag = null; hover = null
      const pick: TributePick = chosen[0].from === 'unit' ? { unitUid: chosen[0].uid } : { handUids: chosen.map((c) => c.uid) }
      playBattleSound('statusBurn', 0.6); buzz([18, 30, 18])
      const goldAt = rectOf('[data-tut="gold"]')
      if (goldAt) later(260, () => {
        playBattleSound('gold', 0.45)
        for (let i = 0, n = RM ? 4 : 13; i < n; i++) parts.push({ x: goldAt.left + goldAt.width / 2, y: goldAt.top + goldAt.height / 2, vx: (Math.random() - 0.5) * 200, vy: -80 - Math.random() * 160, l: 0, m: 0.5 + Math.random() * 0.2, s: 14, c: GOLD, k: i * 0.012, home: true })
      })
      await Promise.all(chosen.map(burn))
      if (dead) return
      playBattleSound('championSkill', 0.5)
      ring(ax, ay, aw * 1.5, color, 12, 0.5); burst(ax, ay, 30, aw * 2.4, color, 11, 0.6)
      champ.vw += aw * 5
      later(170, () => {
        st = 'out'; setPhase('out')
        pr.current.onDone(pick)
        later(FADE_MS, () => pr.current.onClose())
      })
    }
    const cancel = () => {
      if (st !== 'pick' && st !== 'charge') return
      for (const c of [...chosen]) back(c)
      playBattleSound('returnHand', 0.4)
      pr.current.onClose()
    }
    api.current = { offer, cancel }

    // ── taikinio padėtis ──
    const target = (it: Item): { x: number; y: number; w: number; r: number; z: number } => {
      const sh = st === 'charge' ? charge * 2.4 : 0, j = () => (RM ? 0 : (Math.random() - 0.5) * sh)
      if (it.zone === 'champ') return { x: ax, y: ay + (RM ? 0 : Math.sin(clock * 2) * aw * 0.03), w: aw * (1 + charge * 0.07), r: RM ? 0 : Math.sin(clock * 1.3) * 0.8, z: 60 }
      if (it.zone === 'sac') { const i = chosen.indexOf(it); return { x: ax + (i ? 1 : -1) * sd + j(), y: ay + j(), w: sw, r: (i ? 2 : -2) + j() * 0.6, z: 61 } }
      if (it.zone === 'unit') return { x: it.hx, y: it.hy, w: it.hw * (hover === it ? 1.1 : 1), r: 0, z: 30 }
      const i = order.indexOf(it), n = order.length, m = i - (n - 1) / 2
      const step = Math.min(cw * 0.92, (W * 0.94 - cw) / Math.max(1, n - 1)), hv = hover === it && !drag
      return { x: W / 2 + m * step, y: handY + Math.abs(m) ** 1.6 * cw * 0.02 - (hv ? cw * 0.2 : 0) - (RM ? 0 : Math.sin(clock * 2.6 + i) * cw * 0.018), w: cw * (hv ? 1.14 : 1), r: hv ? 0 : m * 2.4, z: 100 + i + (hv ? 50 : 0) }
    }
    const bolt = (x1: number, x2: number, y: number, amp: number, seed: number) => {
      let r = seed
      const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647 - 0.5 }
      u.beginPath(); u.moveTo(x1, ay)
      for (let i = 1; i < 8; i++) u.lineTo(x1 + ((x2 - x1) * i) / 8 + rnd() * amp, ay + ((y - ay) * i) / 8 + rnd() * amp)
      u.lineTo(x2, y); u.stroke()
    }

    const frame = (now: number) => {
      if (dead) return
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.034, (now - last) / 1000 || 0)
      last = now; clock += dt
      if (st === 'charge' && !drag?.on) {
        const p = charge
        setCharge(p + dt / CHARGE_S)
        if (Math.floor(p * 7) !== Math.floor(charge * 7)) { playTributeCharge(charge); buzz(5) }
        if (charge >= 1) { charge = 1; void commit() }
      }
      for (const it of items) {
        if (!it.el || it.gone) continue
        const dr = drag && drag.on && drag.it === it ? drag : null
        const t = dr ? { x: dr.x, y: dr.y, w: it.from === 'champ' ? aw * 0.92 : cw * 0.95, r: Math.max(-14, Math.min(14, (dr.x - it.x) * 0.22)), z: 300 } : target(it)
        const k = dr ? 900 : 230, d = dr ? 52 : 23, h = dt / 3
        for (let i = 0; i < 3; i++) {
          it.vx += ((t.x - it.x) * k - it.vx * d) * h; it.x += it.vx * h
          it.vy += ((t.y - it.y) * k - it.vy * d) * h; it.y += it.vy * h
          it.vw += ((t.w - it.w) * k - it.vw * d) * h; it.w += it.vw * h
          it.vr += ((t.r - it.r) * k - it.vr * d) * h; it.r += it.vr * h
        }
        it.el.style.transform = `translate3d(${it.x.toFixed(2)}px,${it.y.toFixed(2)}px,0) translate(-50%,-50%) rotate(${it.r.toFixed(2)}deg) scale(${(Math.max(1, it.w) / BASE_W).toFixed(4)})`
        it.el.style.zIndex = String(t.z)
      }
      // ── efektai ──
      u.clearRect(0, 0, W, H); o.clearRect(0, 0, W, H)
      u.globalCompositeOperation = o.globalCompositeOperation = 'lighter'
      if ((st === 'pick' || st === 'charge') && chosen.length) {
        const seed = ((clock * (RM ? 2 : 18)) | 0) * 7919 + 13
        for (let i = 0; i < (enough() ? 2 : 1); i++) {
          const s = i ? 1 : -1
          for (let k = 0; k < 2; k++) {
            const y = ay + (k - 0.5) * aw * 0.2, amp = aw * (0.14 + charge * 0.2)
            u.strokeStyle = color; u.globalAlpha = 0.4; u.lineWidth = 5 + charge * 5; bolt(ax + s * (sd - sw * 0.4), ax + s * aw * 0.42, y, amp, seed + i * 31 + k * 977)
            u.strokeStyle = '#fff'; u.globalAlpha = 0.85; u.lineWidth = 1.3; bolt(ax + s * (sd - sw * 0.4), ax + s * aw * 0.42, y, amp, seed + i * 31 + k * 977)
          }
        }
        u.globalAlpha = 1
      }
      parts = parts.filter((p) => {
        if (p.k > 0) { p.k -= dt; return true }
        p.l += dt
        if (p.l > p.m) return false
        const t = p.l / p.m
        if (p.home) { const q = Math.min(1, t * t * 16 * dt); p.x += (champ.x - p.x) * q; p.y += (champ.y - p.y) * q }
        p.vx *= 1 - 1.6 * dt; p.vy *= 1 - 1.6 * dt; p.x += p.vx * dt; p.y += p.vy * dt
        const s = p.s * (1 - t * 0.6) * 2
        o.globalAlpha = (1 - t) * 0.95; o.drawImage(sprite(p.c), p.x - s / 2, p.y - s / 2, s, s)
        return true
      })
      o.globalAlpha = 1
      rings = rings.filter((r) => {
        r.l += dt
        const t = r.l / r.m
        if (t > 1) return false
        u.strokeStyle = r.c; u.globalAlpha = (1 - t) * 0.9; u.lineWidth = (1 - t) * r.t + 1
        u.beginPath(); u.arc(r.x, r.y, r.r * (1 - (1 - t) ** 3), 0, 6.283); u.stroke(); u.globalAlpha = 1
        return true
      })
    }

    // ── valdymas (pirštas / pelė) ──
    const itemAt = (e: Event) => { const el = (e.target as HTMLElement | null)?.closest?.('[data-trib]') as HTMLElement | null; return el ? items.find((i) => i.uid === el.dataset.trib) ?? null : null }
    let hold = 0
    const down = (e: PointerEvent) => {
      if (drag || (st !== 'pick' && st !== 'charge') || e.button > 0) return
      const it = itemAt(e)
      if (!it) return
      e.preventDefault()
      drag = { it, id: e.pointerId, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, on: false, held: false }
      hover = it
      try { root.setPointerCapture(e.pointerId) } catch { /* pirštas jau pakeltas */ }
      hold = window.setTimeout(() => { if (drag && !drag.on) { drag.held = true; if (st === 'charge') setCharge(0); pr.current.onInspect(it.card) } }, HOLD_MS)
    }
    const move = (e: PointerEvent) => {
      if (!drag) { if (e.pointerType === 'mouse') { const it = itemAt(e); hover = it && canOffer(it) ? it : null } return }
      if (e.pointerId !== drag.id) return
      drag.x = e.clientX; drag.y = e.clientY
      if (!drag.on && !drag.held && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 10 && (drag.it.from === 'champ' || canOffer(drag.it))) { drag.on = true; clearTimeout(hold); setCharge(0); playCardPick() }
    }
    const up = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      clearTimeout(hold)
      const d = drag
      drag = null; hover = null
      if (e.type === 'pointercancel' || (d.held && !d.on)) return
      if (!d.on) { if (d.it.from !== 'champ') offer(d.it); return }
      const nearAltar = Math.hypot(d.x - ax, d.y - ay) < aw * 1.9
      if (d.it.from === 'champ') { if (d.y > handY - cw * RATIO * 0.4) cancel(); return }
      if (d.it.zone === 'sac' ? !nearAltar : nearAltar || d.y < (d.it.from === 'unit' ? d.it.hy - d.it.hw * 0.8 : handY - cw * RATIO * 0.6)) offer(d.it)
    }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); cancel() } }
    root.addEventListener('pointerdown', down)
    root.addEventListener('pointermove', move)
    root.addEventListener('pointerup', up)
    root.addEventListener('pointercancel', up)
    window.addEventListener('keydown', key, true)
    window.addEventListener('resize', layout)
    // Lenta gali dar „sėsti" į vietą (susitraukia ranka) – po akimirkos perskaičiuojam.
    later(260, layout)

    document.body.dataset.rvnTribute = '1'
    playBattleSound('spellCast', 0.35); buzz(14)
    ring(ax, ay, aw * 1.3, color, 6, 0.5); burst(ax, ay, 22, aw * 1.8, color, 9)
    const preset = pr.current.presetUnit ? items.find((i) => i.uid === pr.current.presetUnit && i.from === 'unit') : null
    if (preset) later(120, () => { if (!chosen.length) offer(preset) })
    raf = requestAnimationFrame(frame)

    return () => {
      dead = true
      cancelAnimationFrame(raf); clearTimeout(hold); timers.forEach((t) => clearTimeout(t))
      delete document.body.dataset.rvnTribute
      root.removeEventListener('pointerdown', down)
      root.removeEventListener('pointermove', move)
      root.removeEventListener('pointerup', up)
      root.removeEventListener('pointercancel', up)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('resize', layout)
    }
    // Scena gyvena vieną pasirinkimą: props'ai skaitomi per `pr`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Rankos kortos vėl rodomos tą pačią akimirką, kai scena pradeda blukti.
  useEffect(() => { if (phase === 'out') delete document.body.dataset.rvnTribute }, [phase])

  if (typeof document === 'undefined') return null
  const hint = phase === 'charge' ? labels.charging : phase !== 'pick' ? '' : pts === 1 ? labels.oneMore : handOk && hasUnits ? labels.pickBoth : handOk ? labels.pickHand : labels.pickUnit
  /** Pirma dar nepaaukota korta – mokymų rodyklei. */
  const next = items.find((i) => (handOk ? i.from === 'hand' : i.from === 'unit') && !sac.includes(i.uid))?.uid
  const active = phase === 'pick' || phase === 'charge'

  return createPortal(
    <div ref={rootRef} className="rvn-trib" data-phase={phase} role="dialog" aria-label={labels.pickBoth} style={{ '--trib': color } as React.CSSProperties} onContextMenu={(e) => e.preventDefault()}>
      <style>{CSS_TEXT}</style>
      <canvas ref={underRef} className="rvn-trib-fx" style={{ zIndex: 20 }} />
      <svg ref={ringRef} className="rvn-trib-ring" viewBox="0 0 200 200" fill="none" aria-hidden>
        <g className="a" stroke="var(--trib)" strokeWidth="1.6"><circle cx="100" cy="100" r="92" strokeDasharray="3 7" /><path d="M100 14 174 143H26Z" opacity=".5" /></g>
        <g className="b" stroke="#fff" strokeOpacity=".7" strokeWidth="1.2"><circle cx="100" cy="100" r="80" strokeDasharray="26 9" /><path d="M100 186 26 57H174Z" opacity=".45" /></g>
        <circle ref={chargeRef} cx="100" cy="100" r="96" stroke="#f0bf58" strokeWidth="6" pathLength={100} strokeDasharray="0 100" transform="rotate(-90 100 100)" />
      </svg>
      {[0, 1].map((i) => (
        <div key={i} ref={(el) => { sockRefs.current[i] = el }} className="rvn-trib-sock" data-full={pts > i ? '1' : undefined}>
          {pts > i ? (unitSac && i === 1 ? labels.unitWorth : '') : labels.slot}
        </div>
      ))}
      {items.map((it) => {
        const ok = it.from === 'unit' || (it.from === 'hand' && props.handAllowed)
        return (
          <div key={it.uid} ref={(el) => { it.el = el }} data-trib={it.uid} data-from={it.from}
            data-tribute-next={active && it.uid === next && pts < 2 ? '1' : undefined}
            data-can={active && ok ? '1' : undefined} data-in={active && sac.includes(it.uid) ? '1' : undefined} data-off={it.from === 'hand' && !ok ? '1' : undefined}
            role={ok ? 'button' : undefined} tabIndex={ok ? 0 : undefined} aria-label={it.card.name} aria-pressed={ok ? sac.includes(it.uid) : undefined}
            className="rvn-trib-card"
            onClick={(e) => { if (ok && (e.detail === 0 || !e.isTrusted)) api.current.offer(it) }}
            onKeyDown={(e) => { if (ok && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); api.current.offer(it) } }}>
            <div>{props.renderCard(it.card, BASE_W)}</div>
          </div>
        )
      })}
      <canvas ref={overRef} className="rvn-trib-fx" style={{ zIndex: 400 }} />
      <div ref={hintRef} className="rvn-trib-hint combat-hint-pill" role="status" data-empty={hint ? undefined : '1'}>{hint}</div>
      {active && <button type="button" data-gp-back className="rvn-trib-cancel" onClick={() => api.current.cancel()}>✕ {labels.cancel}</button>}
    </div>,
    document.body)
}

const CSS_TEXT = `
body[data-rvn-tribute] [data-tut="hand"] { opacity: 0 !important; }
.rvn-trib { position: fixed; inset: 0; z-index: 165; overflow: hidden; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none;
  background: radial-gradient(ellipse 60% 55% at 50% 22%, color-mix(in srgb, var(--trib) 16%, rgba(10,6,22,0.86)), rgba(5,3,10,0.93)); animation: rvnTribIn .24s ease-out; transition: opacity ${FADE_MS}ms ease-in; }
.rvn-trib[data-phase="out"] { opacity: 0; pointer-events: none; }
@keyframes rvnTribIn { from { background-color: transparent; opacity: 0.35; } to { opacity: 1; } }
.rvn-trib-fx { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
.rvn-trib-card { position: absolute; left: 0; top: 0; width: ${BASE_W}px; cursor: pointer; will-change: transform; touch-action: none; border-radius: 10px; outline: none; }
.rvn-trib-card[data-from="champ"] { cursor: grab; --g: #f0bf58; }
.rvn-trib-card::after { content: ""; position: absolute; inset: -3px; border-radius: 13px; opacity: 0; pointer-events: none; transition: opacity .18s; box-shadow: 0 0 0 5px var(--g, var(--trib)), 0 0 34px 8px var(--g, var(--trib)); }
.rvn-trib-card[data-can]::after { opacity: .5; animation: rvnTribPulse 1.3s ease-in-out infinite; }
.rvn-trib-card[data-can]:hover::after, .rvn-trib-card:focus-visible::after, .rvn-trib-card[data-in]::after { opacity: 1; animation: none; }
.rvn-trib-card[data-in] { --g: ${BLOOD}; }
.rvn-trib-card[data-off] { filter: grayscale(.8) brightness(.45); cursor: default; }
.rvn-trib-burn { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 10px; }
@keyframes rvnTribPulse { 50% { opacity: .16; } }
.rvn-trib-sock { position: absolute; z-index: 22; transform: translate(-50%,-50%); display: grid; place-items: center; text-align: center; padding: 4px; border-radius: 9px; border: 2px dashed rgba(230,220,255,.5); background: rgba(20,12,36,.55); color: #e6dcff; font-weight: 700; line-height: 1.15; pointer-events: none; animation: rvnTribSock .34s cubic-bezier(.2,1.6,.4,1); transition: opacity .2s; }
.rvn-trib-sock[data-full] { border: 2px solid ${BLOOD}; background: rgba(74,16,38,.7); color: #ffd9d2; box-shadow: 0 0 24px rgba(255,93,93,.5); }
.rvn-trib[data-phase="burn"] .rvn-trib-sock { opacity: 0; }
@keyframes rvnTribSock { from { scale: .6; opacity: 0; } }
.rvn-trib-ring { position: absolute; z-index: 21; transform: translate(-50%,-50%); pointer-events: none; overflow: visible; }
.rvn-trib-ring .a, .rvn-trib-ring .b { transform-origin: 100px 100px; animation: rvnTribSpin 16s linear infinite; }
.rvn-trib-ring .b { animation: rvnTribSpin 11s linear infinite reverse; }
@keyframes rvnTribSpin { to { transform: rotate(360deg); } }
.rvn-trib-hint { position: absolute; z-index: 420; left: 50%; transform: translate(-50%,-50%); width: max-content; max-width: 92vw; padding: 3px 14px; font-size: clamp(12px, 1.5vw, 16px); font-weight: 700; color: #f6e8c6; background: rgba(12,7,22,.88); border: 1px solid color-mix(in srgb, var(--trib) 55%, transparent); border-radius: 99px; text-shadow: 0 1px 3px rgba(0,0,0,.8); text-align: center; pointer-events: none; }
.rvn-trib-hint[data-empty] { visibility: hidden; }
.rvn-trib-cancel { position: absolute; z-index: 430; right: max(12px, env(safe-area-inset-right)); top: calc(50% - 22px); min-height: 44px; padding: 6px 16px; border-radius: 12px; font: 700 13px var(--rvn-font-display); color: #fca5a5; background: rgba(20,12,16,.92); border: 1px solid rgba(239,68,68,.55); }
.rvn-trib-cancel:active { scale: .96; }
@media (prefers-reduced-motion: reduce) { .rvn-trib *, .rvn-trib { animation: none !important; } }
`
