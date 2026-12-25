'use client'

// ── Kovos efektų sluoksnis ────────────────────────────────────────────────────
// Vienas <canvas> + vienas requestAnimationFrame ciklas tvarko visus aktyvius
// efektus (projektilai, kirčiai, spinduliai, srautai, bangos, sigilai, irimas,
// skydai, šaltis ...). Efektai PRASIDEDA nuo source kortos ir keliauja į taikinį.
// Plaukiantys skaičiai (-2/+2) ir purtymas (board/korta) – per imperatyvų handle,
// kad nereiktų re-renderinti didžiojo TutorialGame komponento.
//
// Naudojimas (tėve):
//   const fx = useRef<BattleFxHandle>(null)
//   <BattleFxLayer ref={fx} />
//   fx.current?.spawn({ kind:'projectile', from, to, color:'#ff7a1a' })
//   fx.current?.floatNumber(x, y, '-2', '#ff5a4a')
//   fx.current?.shakeBoard('soft'); fx.current?.shakeUnit(uid, 'normal')

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { fxDpr } from '@/lib/digital/graphics'
import type { FxKind, FxIntensity } from '@/lib/game/effectAnimations'
import { drawCurseDemon } from '@/lib/game/curseDemonFx'

export type AoeVariant = 'fire' | 'lightning' | 'ice' | 'poison' | 'arcane' | 'holy' | 'generic' | 'heal' | 'necrotic' | 'curse' | 'arrow'
export type SpawnFx = {
  kind: FxKind
  variant?: AoeVariant
  from?: { x: number; y: number }
  to?: { x: number; y: number }
  /** aoeWave: paveikiama zona (CSS px). Nurodžius – efektas ribojamas ŠIAI zonai (pvz. tik priešo pusė). */
  rect?: { x: number; y: number; w: number; h: number }
  color: string
  color2?: string
  intensity?: FxIntensity
  duration?: number // sekundės
}

export type BattleFxHandle = {
  spawn: (fx: SpawnFx) => void
  /**
   * Žalos/gydymo skaičius. `style` (game-feel fazė 4) ateina iš ImpactProfile —
   * `true` paliktas atgaliniam suderinamumui ir reiškia 'big'.
   */
  floatNumber: (x: number, y: number, text: string, color: string, big?: boolean | DamageNumberStyle) => void
  /**
   * Smūgio kadras (game-feel fazė 5): vizualinis hit-stop + taikinio „punch".
   * NESTABDO variklio — sustabdomas tik FX laikas ir atidedamas HP atvaizdavimas.
   * Grąžina Promise, kuris išsisprendžia hold'ui pasibaigus.
   */
  impactFrame: (severity: ImpactSeverity, uid?: string) => Promise<void>
  shakeBoard: (kind?: 'soft' | 'hard') => void
  shakeUnit: (uid: string, kind?: 'soft' | 'normal' | 'hard') => void
  /**
   * Atakos šuolis (game-feel fazė 2c): korta atsitraukia, šauna į taikinį
   * tempdamasi pagal GREITĮ (ne pagal keyframe'us), o susidūrimo taške
   * išsprogsta žiežirbos.
   *
   * `opts.targetUid` — kad smūgio taškas būtų ant TAIKINIO briaunos, o ne
   * puolančios kortos centre (tas pats principas kaip nusileidimo dulkėse).
   * `opts.severity` — žiežirbų kiekis ateina iš smūgio svorio.
   */
  lungeUnit: (uid: string, target: { x: number; y: number }, opts?: { targetUid?: string; severity?: ImpactSeverity }) => void
  hitFlash: (x: number, y: number, color: string) => void
  /**
   * Smūgio sprogimas pagal žalos svorį (game-feel fazė 10) — tas pats
   * `sparkBurst`, kurį atakos šuolis paleidžia kontakto taške, bet be šuolio:
   * burtams/reakcijoms/statusams. `dir` — smūgio kryptis (nebūtina).
   */
  impactBurst: (x: number, y: number, severity: ImpactSeverity, dir?: { x: number; y: number }) => void
  /**
   * Kortos nusileidimas ant lentos (game-feel fazė 2b): dulkės iš po kortos,
   * kortos suplojimas ir lengvas viso lauko krestelėjimas — vienu kvietimu.
   * `rect` — kortos ribos VIRŠUTINIO-KAIRIO kampo koordinatėmis (kaip DOMRect:
   * left/top/width/height). Ne centras — dulkės turi eiti nuo apatinės briaunos
   * ir nuo abiejų šonų, tad reikia tikslių ribų.
   */
  cardLand: (uid: string, rect: { left: number; top: number; w: number; h: number }) => void
}


import { IMPACT_PROFILES, type ImpactSeverity } from '@/lib/game/impactProfiles'
import { getVfxQuality, prefersReducedMotion as prefersReduced } from '@/lib/game/statusVfx'
import { HIT_STOP, CARD_LANDING, ATTACK_LUNGE, ATTACK_SPARKS, IMPACT_FX } from '@/lib/game/timing'

/**
 * Realus hit-stop pagal prieinamumo/kokybės nustatymus:
 *  • prefers-reduced-motion → 0 ms (jokio sustojimo);
 *  • rvn-vfx-quality = low → apribotas iki HIT_STOP.lowQualityMaxMs;
 *  • kitaip → profilio reikšmė.
 */
/**
 * Kortos elementas pagal uid — padaras ARBA artefaktas.
 * Anksčiau visur buvo tik `[data-unit-uid]`, todėl artefaktai negaudavo nei
 * purtymo, nei smūgio blyksnio, nei šuolio taikinio (žr. commit587).
 */
function cardEl(uid: string): HTMLElement | null {
  return (document.querySelector(`[data-unit-uid="${uid}"]`)
    ?? document.querySelector(`[data-artifact-uid="${uid}"]`)) as HTMLElement | null
}

/**
 * Judesio sluoksnis atakos šuoliui — VIDINIS wrapper'is `[data-lunge]`.
 * Ant paties `[data-unit-uid]` sėdi framer-motion ir nuolat perrašo `transform`,
 * tad rAF valdomas šuolis ten mirksėtų. Jei wrapper'io nėra (artefaktas), imam
 * patį elementą — jis framer-motion nevaldomas.
 */
function lungeEl(host: HTMLElement): HTMLElement {
  return (host.querySelector('[data-lunge]') as HTMLElement | null) ?? host
}

/** Aktyvūs šuoliai: antra ataka tam pačiam padarui nutraukia pirmąją. */
const lungeRaf = new WeakMap<HTMLElement, number>()

/** Spindulio ir stačiakampio sankirta — atstumas iki briaunos ta kryptimi. */
function edgeDist(w: number, h: number, nx: number, ny: number): number {
  const ex = Math.abs(nx) > 1e-4 ? (w / 2) / Math.abs(nx) : Infinity
  const ey = Math.abs(ny) > 1e-4 ? (h / 2) / Math.abs(ny) : Infinity
  return Math.min(ex, ey)
}

function effectiveHitStop(ms: number): number {
  if (prefersReduced()) return 0
  if (getVfxQuality() === 'low') return Math.min(ms, HIT_STOP.lowQualityMaxMs)
  return ms
}

const TAU = Math.PI * 2
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3)
const easeIn = (t: number) => t * t
const rnd = (a: number, b: number) => a + Math.random() * (b - a)
const intMul = (i?: FxIntensity) => (i === 'big' ? 1.5 : i === 'small' ? 0.7 : 1)

/** Žalos skaičiaus stiliai (ImpactProfile.damageNumberStyle). */
export type DamageNumberStyle = 'small' | 'normal' | 'big' | 'critical'
const NUM_SIZE: Record<DamageNumberStyle, number> = { small: 17, normal: 22, big: 30, critical: 40 }

type P = { x: number; y: number; vx: number; vy: number; life: number; max: number; size: number; rot: number; vr: number; hot?: boolean; k?: 's' | 'e' | 'm' | 'd' | 'b' }
type Item = {
  id: number; kind: FxKind; from: { x: number; y: number }; to: { x: number; y: number }
  color: string; color2: string; im: number; dur: number; t0: number; parts: P[]; seeded: boolean; variant?: AoeVariant
  rect?: { x: number; y: number; w: number; h: number }
  bolts?: { pts: { x: number; y: number }[]; t0f: number }[]
  /** sparkBurst: smūgio svoris → IMPACT_FX pakopa; `rays` — spindulių kampai. */
  sev?: ImpactSeverity
  rays?: { a: number; len: number }[]
  /** sparkBurst medium kokybė: be skeveldrų/spindulių/šoko žiedo. */
  lite?: boolean
  /** sparkBurst: kiek smūgių aktyvūs paleidimo metu (dalelių kiekio dalyba). */
  __active?: number
}

function glow(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number) {
  if (r <= 0) return
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, color); g.addColorStop(1, 'transparent')
  ctx.globalAlpha = a; ctx.fillStyle = g
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.globalAlpha = 1
}
/**
 * Sprite'inis glow dalelėms (našumas): radialinis gradientas piešiamas VIENĄ kartą
 * į offscreen canvas pagal spalvą, toliau — drawImage su mastelio keitimu.
 * `createRadialGradient` kiekvienai dalelei kiekviename kadre (70 žiežirbų × 60 fps)
 * buvo pagrindinė smūgio lag'o priežastis; drawImage yra ~10× pigesnis.
 */
const SPRITE_R = 32
const spriteCache = new Map<string, HTMLCanvasElement>()
function glowSprite(color: string): HTMLCanvasElement | null {
  let c = spriteCache.get(color)
  if (c) return c
  if (typeof document === 'undefined') return null
  c = document.createElement('canvas'); c.width = c.height = SPRITE_R * 2
  const g2 = c.getContext('2d'); if (!g2) return null
  const gr = g2.createRadialGradient(SPRITE_R, SPRITE_R, 0, SPRITE_R, SPRITE_R, SPRITE_R)
  gr.addColorStop(0, color); gr.addColorStop(1, 'transparent')
  g2.fillStyle = gr; g2.beginPath(); g2.arc(SPRITE_R, SPRITE_R, SPRITE_R, 0, TAU); g2.fill()
  spriteCache.set(color, c)
  return c
}
function glowFast(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number) {
  if (r <= 0 || a <= 0) return
  const sp = glowSprite(color)
  if (!sp) { glow(ctx, x, y, r, color, a); return }
  ctx.globalAlpha = Math.min(1, a)
  ctx.drawImage(sp, x - r, y - r, r * 2, r * 2)
  ctx.globalAlpha = 1
}

/** Fizinė strėlė: kotas + plieno antgalis + plunksnos (piešiama source-over, kad nešvytėtų). */
function drawArrow(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, len: number, D: number, a: number) {
  const prevOp = ctx.globalCompositeOperation
  ctx.globalCompositeOperation = 'source-over'
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.globalAlpha = Math.max(0, Math.min(1, a))
  ctx.strokeStyle = '#c9a06b'; ctx.lineWidth = 2 * D
  ctx.beginPath(); ctx.moveTo(-len, 0); ctx.lineTo(len * 0.55, 0); ctx.stroke()
  ctx.fillStyle = '#e8eef4'
  ctx.beginPath(); ctx.moveTo(len, 0); ctx.lineTo(len * 0.5, 3.2 * D); ctx.lineTo(len * 0.5, -3.2 * D); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#d9534f'
  ctx.beginPath(); ctx.moveTo(-len, 0); ctx.lineTo(-len + 6 * D, 3.4 * D); ctx.lineTo(-len + 9 * D, 0); ctx.lineTo(-len + 6 * D, -3.4 * D); ctx.closePath(); ctx.fill()
  ctx.globalAlpha = 1; ctx.restore()
  ctx.globalCompositeOperation = prevOp
}

/** Minkštas bangos žiedas be stroke — gradientinis „annulus" (jokių pieštinių linijų) */
function softRing(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, thick: number, color: string, a: number) {
  if (r <= 0) return
  const g = ctx.createRadialGradient(x, y, Math.max(0, r - thick), x, y, r + thick)
  g.addColorStop(0, 'transparent'); g.addColorStop(0.5, color); g.addColorStop(1, 'transparent')
  ctx.globalAlpha = a; ctx.fillStyle = g
  ctx.beginPath(); ctx.arc(x, y, r + thick, 0, TAU); ctx.fill(); ctx.globalAlpha = 1
}

export const BattleFxLayer = forwardRef<BattleFxHandle>(function BattleFxLayer(_props, ref) {
  const cvs = useRef<HTMLCanvasElement>(null)
  const items = useRef<Item[]>([])
  const raf = useRef(0)
  const running = useRef(false)
  const idc = useRef(0)
  const dprRef = useRef(1)
  /**
   * Hit-stop (game-feel fazė 5): vizualinis „sustojimas" smūgio kadre.
   * Variklio NESTABDOM — sustabdomas tik FX laikas: `holdMs` kaupiamas į
   * `timeShift`, tad visos animacijos gauna dt = 0 hold'o metu ir po jo tęsiasi
   * nuo tos pačios vietos (o ne šokteli į priekį).
   */
  const holdUntil = useRef(0)
  const holdStart = useRef(0)
  const timeShift = useRef(0)
  const hsQueue = useRef<Promise<void>>(Promise.resolve())
  const [nums, setNums] = useState<{ id: number; x: number; y: number; text: string; color: string; style: DamageNumberStyle }[]>([])

  const ensureLoop = () => { if (!running.current) { running.current = true; raf.current = requestAnimationFrame(loop) } }

  /** sparkBurst pagal žalos svorį (IMPACT_FX). `nx,ny` — smūgio normalė. */
  const pushImpactBurst = (x: number, y: number, sev: ImpactSeverity, nx = 0, ny = -1) => {
    const q = getVfxQuality()
    if (prefersReduced() || q === 'low') return
    const D = dprRef.current
    const S = IMPACT_FX[sev] ?? IMPACT_FX.HIT
    let active = 1
    for (const o of items.current) if (o.kind === 'sparkBurst') active++
    items.current.push({
      id: ++idc.current, kind: 'sparkBurst', __active: active,
      from: { x: x * D, y: y * D },
      // `to` neša tik KRYPTĮ (smūgio normalę) — atskiro lauko Item tipe nereikia.
      to: { x: (x + nx * 100) * D, y: (y + ny * 100) * D },
      color: S.color, color2: S.hotColor,
      im: q === 'medium' ? 0.6 : 1, dur: S.totalMs,
      t0: performance.now() - timeShift.current, parts: [], seeded: false,
      sev, lite: q === 'medium',
    })
    ensureLoop()
  }

  useImperativeHandle(ref, () => ({
    spawn: (fx) => {
      const D = dprRef.current
      const from = fx.from ?? fx.to ?? { x: 0, y: 0 }
      const to = fx.to ?? fx.from ?? { x: 0, y: 0 }
      items.current.push({
        id: ++idc.current, kind: fx.kind,
        from: { x: from.x * D, y: from.y * D }, to: { x: to.x * D, y: to.y * D },
        color: fx.color, color2: fx.color2 ?? fx.color, im: intMul(fx.intensity),
        dur: (fx.duration ?? 1.4) * 1000, t0: performance.now() - timeShift.current, parts: [], seeded: false, variant: fx.variant,
        rect: fx.rect ? { x: fx.rect.x * D, y: fx.rect.y * D, w: fx.rect.w * D, h: fx.rect.h * D } : undefined,
      })
      ensureLoop()
    },
    floatNumber: (x, y, text, color, big) => {
      const id = ++idc.current
      const style: DamageNumberStyle = typeof big === 'string' ? big : big ? 'big' : 'normal'
      setNums((n) => [...n, { id, x, y, text, color, style }])
      window.setTimeout(() => setNums((n) => n.filter((m) => m.id !== id)), 1150)
    },
    shakeBoard: (kind = 'soft') => {
      const el = document.querySelector('[data-fx-root]') as HTMLElement | null
      if (!el) return
      const cls = kind === 'hard' ? 'rvn-shake-hard' : 'rvn-shake-soft'
      el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls)
      window.setTimeout(() => el.classList.remove(cls), kind === 'hard' ? 480 : 360)
    },
    shakeUnit: (uid, kind = 'normal') => {
      const el = cardEl(uid)
      if (!el) return
      const cls = kind === 'hard' ? 'rvn-hit-hard' : kind === 'soft' ? 'rvn-hit-soft' : 'rvn-hit'
      el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls)
      window.setTimeout(() => el.classList.remove(cls), 420)
    },
    lungeUnit: (uid, target, opts) => {
      const host = cardEl(uid)
      if (!host) return
      const L = ATTACK_LUNGE
      const r = host.getBoundingClientRect()
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2
      const dx = target.x - cx, dy = target.y - cy
      const dist = Math.hypot(dx, dy)
      if (dist < 2) return
      const nx = dx / dist, ny = dy / dist

      // Nuskridimo atstumas — iš KORTŲ DYDŽIŲ (briauna prie briaunos + persidengimas),
      // ne kaip fiksuotas % kelio. Todėl artefaktas ir didelis padaras atrodo vienodai.
      const halfA = edgeDist(r.width, r.height, nx, ny)
      const tEl = opts?.targetUid ? cardEl(opts.targetUid) : null
      const tr = tEl?.getBoundingClientRect()
      const halfT = tr ? edgeDist(tr.width, tr.height, nx, ny) : halfA
      const reach = Math.max(0.1, Math.min(0.98, (dist - halfA - halfT + L.contactOverlapPx) / dist))
      // Smūgio taškas — ant TAIKINIO briaunos, ne puolančios kortos centre.
      const ix = target.x - nx * halfT, iy = target.y - ny * halfT

      const prof = IMPACT_PROFILES[opts?.severity ?? 'HIT'] ?? IMPACT_PROFILES.HIT
      const q = getVfxQuality()
      const reduced = prefersReduced()

      const burst = () => {
        if (reduced || q === 'low') return
        pushImpactBurst(ix, iy, prof.severity, nx, ny)
      }

      if (reduced) { burst(); return }

      const el = lungeEl(host)
      const prev = lungeRaf.get(el)
      if (prev) cancelAnimationFrame(prev)

      // Šmėklos kuriamos tik šuolio metu ir iškart pašalinamos — jokio nuolatinio
      // DOM svorio kiekvienam padarui.
      const ghosts: HTMLElement[] = []
      if (q === 'high' && L.ghosts > 0) {
        for (let i = 0; i < L.ghosts; i++) {
          const g = document.createElement('div')
          g.className = 'rvn-lunge-ghost'
          el.appendChild(g)
          ghosts.push(g)
        }
      }

      const W = L.windupMs, T = L.travelMs, R = L.recoverMs
      const t0 = performance.now()
      let hit = false, px = 0, py = 0, pt = t0
      el.style.zIndex = '45'
      el.style.willChange = 'transform, filter'

      const cleanup = () => {
        el.style.transform = ''; el.style.filter = ''
        el.style.zIndex = ''; el.style.willChange = ''
        for (const g of ghosts) g.remove()
        lungeRaf.delete(el)
      }

      const step = (now: number) => {
        const e = now - t0
        let x = 0, y = 0, travelling = false
        if (e < W) {
          const p = easeOut(e / W)
          x = -nx * dist * L.pullback * p; y = -ny * dist * L.pullback * p
        } else if (e < W + T) {
          // Kubinis įsibėgėjimas (ne bendrasis `easeIn`, kuris kvadratinis):
          // smūgis turi ateiti staigiai, o ne tolygiai — taip patvirtinta peržiūroje.
          const u = (e - W) / T
          const p = u * u * u
          const sx = -nx * dist * L.pullback, sy = -ny * dist * L.pullback
          x = sx + (nx * dist * reach - sx) * p
          y = sy + (ny * dist * reach - sy) * p
          travelling = true
        } else {
          const p = Math.min(1, (e - W - T) / R)
          const b = 1 - 2.9 * Math.pow(1 - p, 3) + 1.9 * Math.pow(1 - p, 2)
          x = nx * dist * reach * (1 - b); y = ny * dist * reach * (1 - b)
        }

        // Tempimas ir blur — IŠ TIKRO GREIČIO kadre, ne iš keyframe'ų.
        const dt = Math.max(1, now - pt)
        const v = Math.hypot(x - px, y - py) / dt
        px = x; py = y; pt = now
        const vn = Math.min(1, v / L.maxSpeedPxPerMs)

        const st = 1 + vn * L.stretchK
        const sq = 1 - vn * L.stretchK * L.stretchSquash
        const ang = Math.atan2(ny, nx) * 180 / Math.PI
        const tilt = vn * L.tiltDeg * (nx >= 0 ? 1 : -1)
        el.style.transform =
          `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(${(ang + tilt).toFixed(2)}deg)` +
          ` scale(${st.toFixed(3)},${sq.toFixed(3)}) rotate(${(-ang).toFixed(2)}deg)`
        el.style.filter = vn > 0.06 && L.blurPx > 0 ? `blur(${(vn * L.blurPx).toFixed(2)}px)` : ''

        for (let i = 0; i < ghosts.length; i++) {
          const k = (i + 1) / (ghosts.length + 1)
          // Pėdsakas tik LEKIANT į taikinį — grįžimas turi būti švarus.
          ghosts[i].style.opacity = travelling ? String(vn * L.ghostAlpha * (1 - k) * 0.9) : '0'
          ghosts[i].style.transform = `translate(${(-nx * v * 34 * k).toFixed(1)}px,${(-ny * v * 34 * k).toFixed(1)}px)`
        }

        if (!hit && e >= W + T) { hit = true; burst() }
        if (e < W + T + R) lungeRaf.set(el, requestAnimationFrame(step))
        else cleanup()
      }
      lungeRaf.set(el, requestAnimationFrame(step))
    },
    cardLand: (uid, rect) => {
      const D = dprRef.current
      const q = getVfxQuality()
      const reduced = prefersReduced()
      // Dulkės — ties APATINE kortos briauna, ne centru: tai smūgio į „grindis" taškas.
      if (!reduced && q !== 'low') {
        const mul = q === 'medium' ? 0.6 : 1
        const cx = (rect.left + rect.w / 2) * D, cy = (rect.top + rect.h / 2) * D
        items.current.push({
          id: ++idc.current, kind: 'dustPuff',
          from: { x: cx, y: cy }, to: { x: cx, y: cy },
          color: CARD_LANDING.dustColor, color2: CARD_LANDING.dustColor,
          im: mul, dur: CARD_LANDING.dustMs, t0: performance.now() - timeShift.current,
          parts: [], seeded: false,
          // rect = TOP-LEFT bazė (ta pati konvencija kaip aoeWave zonoje)
          rect: { x: rect.left * D, y: rect.top * D, w: rect.w * D, h: rect.h * D },
        })
        ensureLoop()
      }
      // Kortos suplojimas (squash & stretch) — nepriklausoma `scale`, kad
      // nekonfliktuotų su framer-motion transformomis ant tos pačios plytelės.
      if (!reduced) {
        const el = cardEl(uid)
        if (el) {
          el.classList.remove('rvn-card-land'); void el.offsetWidth; el.classList.add('rvn-card-land')
          window.setTimeout(() => el.classList.remove('rvn-card-land'), CARD_LANDING.squashMs + 40)
        }
      }
    },
    impactFrame: (severity, uid) => {
      const prof = IMPACT_PROFILES[severity] ?? IMPACT_PROFILES.HIT
      // Hit-stop'ai NESIKAUPIA: antras smūgis per hold'ą laukia eilėje.
      const run = async () => {
        // Taikinio „punch" + blyksnis — nepriklausomos scale/filter savybės,
        // kad nekonfliktuotų su framer-motion transformomis.
        if (uid) {
          const el = cardEl(uid)
          if (el && !prefersReduced()) {
            if (prof.flash) { el.classList.remove('rvn-impact-flash'); void el.offsetWidth; el.classList.add('rvn-impact-flash'); window.setTimeout(() => el.classList.remove('rvn-impact-flash'), 260) }
            el.classList.remove('rvn-impact-punch'); void el.offsetWidth; el.classList.add('rvn-impact-punch')
            window.setTimeout(() => el.classList.remove('rvn-impact-punch'), 240)
          }
        }
        const ms = effectiveHitStop(prof.hitStopMs)
        if (ms <= 0) return
        holdStart.current = performance.now()
        holdUntil.current = holdStart.current + ms
        ensureLoop()
        await new Promise<void>((r) => window.setTimeout(r, ms))
      }
      const next = hsQueue.current.then(run, run)
      hsQueue.current = next
      return next
    },
    impactBurst: (x, y, severity, dir) => {
      const l = dir ? Math.hypot(dir.x, dir.y) || 1 : 1
      pushImpactBurst(x, y, severity, dir ? dir.x / l : 0, dir ? dir.y / l : -1)
    },
    hitFlash: (x, y, color) => {
      const D = dprRef.current
      items.current.push({ id: ++idc.current, kind: 'disintegrate', from: { x: x * D, y: y * D }, to: { x: x * D, y: y * D }, color, color2: color, im: 0.6, dur: 600, t0: performance.now() - timeShift.current, parts: [], seeded: false })
      ensureLoop()
    },
  }))

  useEffect(() => {
    const c = cvs.current; if (!c) return
    const resize = () => {
      const D = fxDpr(2); dprRef.current = D
      c.width = Math.floor(window.innerWidth * D); c.height = Math.floor(window.innerHeight * D)
    }
    resize(); window.addEventListener('resize', resize)
    return () => { window.removeEventListener('resize', resize); cancelAnimationFrame(raf.current); running.current = false }
  }, [])

  const loop = (rawNow: number) => {
    const c = cvs.current; const ctx = c?.getContext('2d')
    if (!c || !ctx) { running.current = false; return }
    const D = dprRef.current
    // Hit-stop: kol laikas „sustojęs", visų elementų vidinis laikas nejuda.
    // Po hold'o `timeShift` pastumia visų elementų laiko ašį — animacijos tęsiasi
    // nuo tos pačios vietos, o ne peršoka į priekį (klasikinė hit-stop klaida).
    if (holdUntil.current > 0) {
      if (rawNow < holdUntil.current) {
        // kadras piešiamas, bet laikas nejuda
        const now = rawNow - timeShift.current - (rawNow - holdStart.current)
        drawFrame(ctx, c, D, now, rawNow)
        raf.current = requestAnimationFrame(loop)
        return
      }
      timeShift.current += holdUntil.current - holdStart.current
      holdUntil.current = 0
    }
    const now = rawNow - timeShift.current
    drawFrame(ctx, c, D, now, rawNow)
    if (items.current.length > 0) raf.current = requestAnimationFrame(loop)
    else { running.current = false; ctx.clearRect(0, 0, c.width, c.height) }
  }

  const drawFrame = (ctx: CanvasRenderingContext2D, c: HTMLCanvasElement, D: number, now: number, _raw: number) => {
    ctx.clearRect(0, 0, c.width, c.height)
    const list = items.current
    for (let i = list.length - 1; i >= 0; i--) {
      const it = list[i]
      const p = (now - it.t0) / it.dur
      if (p >= 1) { list.splice(i, 1); continue }
      drawItem(ctx, it, p, D, now)
    }
  }

  return (
    <>
      <style>{CSS}</style>
      <canvas ref={cvs} aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 126, pointerEvents: 'none', width: '100%', height: '100%' }} />
      <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 133, pointerEvents: 'none' }}>
        {nums.map((n) => (
          <span key={n.id} className={'rvn-fnum' + (n.style === 'critical' ? ' rvn-fnum-crit' : '')}
            style={{ left: n.x, top: n.y, color: n.color, fontSize: NUM_SIZE[n.style],
              textShadow: n.style === 'critical'
                ? `0 0 18px ${n.color}, 0 0 6px #fff, 0 2px 4px rgba(0,0,0,0.95)`
                : `0 0 10px ${n.color}, 0 2px 3px rgba(0,0,0,0.9)` }}>{n.text}</span>
        ))}
      </div>
    </>
  )
})

// ── Efektų piešimas ───────────────────────────────────────────────────────────
function drawItem(ctx: CanvasRenderingContext2D, it: Item, p: number, D: number, now: number) {
  if (it.kind === 'curseDemon') { drawCurseDemon(ctx, it, p, D, now); ctx.globalCompositeOperation = 'source-over'; return }
  const { from, to, color, color2, im } = it
  const dx = to.x - from.x, dy = to.y - from.y
  const ang = Math.atan2(dy, dx)
  ctx.globalCompositeOperation = 'lighter'

  switch (it.kind) {
    case 'projectile': case 'curseMark': {
      const tp = 0.62
      const v: AoeVariant = it.variant ?? 'generic'
      if (p < tp) {
        const e = easeIn(p / tp)
        // organiška trajektorija: lengvas lankas (curse — nervingas dreifas)
        const wob = Math.sin(e * Math.PI) * -34 * D
        const wobF = v === 'arrow' ? 0.1 : 0.3
        const jit = v === 'curse' ? rnd(-2.5, 2.5) * D : 0
        const x = lerp(from.x, to.x, e) + Math.cos(ang + Math.PI / 2) * wob * wobF + jit
        const y = lerp(from.y, to.y, e) + Math.sin(ang + Math.PI / 2) * wob * wobF + wob * 0.2 + jit
        // „muzzle flash" šaltinio taške paleidimo akimirką
        if (p < 0.09) { const mf = 1 - p / 0.09; glow(ctx, from.x, from.y, 24 * D * mf * im, color, mf * 0.7); glow(ctx, from.x, from.y, 10 * D * mf * im, '#ffffff', mf * 0.8) }
        // uodegos dalelės pagal elementą
        if (v === 'fire') { if (Math.random() < 0.95) it.parts.push({ x: x - Math.cos(ang) * 6 * D, y: y - Math.sin(ang) * 6 * D, vx: -Math.cos(ang) * rnd(0.6, 1.6) * D + rnd(-0.4, 0.4) * D, vy: -Math.sin(ang) * rnd(0.6, 1.6) * D - rnd(0.2, 0.9) * D, life: now, max: rnd(300, 620), size: rnd(2, 4.5) * D, rot: 3, vr: 0 }) }
        else if (v === 'ice') { if (Math.random() < 0.8) it.parts.push({ x, y, vx: rnd(-0.3, 0.3) * D, vy: rnd(0.1, 0.6) * D, life: now, max: rnd(280, 520), size: rnd(1.2, 2.4) * D, rot: 4, vr: 0 }) }
        else if (v === 'poison') { if (Math.random() < 0.7) it.parts.push({ x, y, vx: rnd(-0.2, 0.2) * D, vy: rnd(0.4, 1.4) * D, life: now, max: rnd(320, 560), size: rnd(1.5, 3) * D, rot: 1, vr: 0 }) }
        else if (v === 'necrotic') { if (Math.random() < 0.8) it.parts.push({ x, y, vx: rnd(-0.3, 0.3) * D, vy: -rnd(0.2, 0.8) * D, life: now, max: rnd(400, 700), size: rnd(2.5, 5) * D, rot: 2, vr: 0 }) }
        else if (v !== 'lightning' && Math.random() < 0.85) it.parts.push({ x, y, vx: rnd(-0.5, 0.5) * D, vy: rnd(-0.5, 0.5) * D - 0.3 * D, life: now, max: rnd(260, 480), size: rnd(1.5, 3.5) * D, rot: 0, vr: 0 })
        for (let k = it.parts.length - 1; k >= 0; k--) {
          const q = it.parts[k]; q.x += q.vx; q.y += q.vy
          const e2 = (now - q.life) / q.max; if (e2 >= 1) { it.parts.splice(k, 1); continue }
          if (q.rot === 2) { ctx.globalCompositeOperation = 'source-over'; glow(ctx, q.x, q.y, q.size * 2.6, 'rgba(10,6,18,1)', (1 - e2) * 0.35); ctx.globalCompositeOperation = 'lighter'; glow(ctx, q.x, q.y, q.size * 1.4, color, (1 - e2) * 0.45) }
          else if (q.rot === 3) glow(ctx, q.x, q.y, q.size * 2.4, `hsla(${18 + (1 - e2) * 34},100%,${55 + (1 - e2) * 20}%,1)`, (1 - e2) * 0.8)
          else if (q.rot === 4) glow(ctx, q.x, q.y, q.size * 2, '#ffffff', (1 - e2) * 0.7)
          else glow(ctx, q.x, q.y, q.size * 2.2, q.rot === 1 ? color2 : color, (1 - e2) * 0.55)
        }
        // GALVA pagal elementą
        if (v === 'fire') {
          // kometa: motion-stretch už galvos + mirganti liepsnos šerdis
          for (let k = 1; k <= 3; k++) glow(ctx, x - Math.cos(ang) * k * 7 * D, y - Math.sin(ang) * k * 7 * D, (16 - k * 3.5) * D * im, color, 0.32 - k * 0.07)
          const fl = 0.9 + Math.sin(now / 45) * 0.16
          glow(ctx, x, y, 21 * D * im * fl, 'rgba(255,110,20,1)', 0.5)
          glow(ctx, x, y, 12 * D * im * fl, 'rgba(255,190,80,1)', 0.85)
          glow(ctx, x, y, 5.5 * D * im, 'rgba(255,250,220,1)', 0.95)
        } else if (v === 'ice') {
          // krištolo strėlė: pasuktas rombas + šaltas švytėjimas
          ctx.save(); ctx.translate(x, y); ctx.rotate(ang)
          ctx.fillStyle = '#dff4ff'; ctx.globalAlpha = 0.95
          ctx.beginPath(); ctx.moveTo(11 * D * im, 0); ctx.lineTo(-6 * D * im, 4.4 * D * im); ctx.lineTo(-3 * D * im, 0); ctx.lineTo(-6 * D * im, -4.4 * D * im); ctx.closePath(); ctx.fill()
          ctx.globalAlpha = 1; ctx.restore()
          glow(ctx, x, y, 14 * D * im, color, 0.55)
          glow(ctx, x, y, 27 * D * im, color, 0.2)
        } else if (v === 'lightning') {
          // gyvas žaibas: dantytas kelias su per-frame jitter + atsitiktinės šakos
          const back = 36 * D, segs = 6
          const sx = x - Math.cos(ang) * back, sy = y - Math.sin(ang) * back
          let lx = sx, ly = sy
          for (let s2 = 1; s2 <= segs; s2++) {
            const tx = lerp(sx, x, s2 / segs) + (s2 === segs ? 0 : rnd(-5, 5) * D)
            const ty = lerp(sy, y, s2 / segs) + (s2 === segs ? 0 : rnd(-5, 5) * D)
            for (let q2 = 0; q2 < 3; q2++) { const bx = lerp(lx, tx, q2 / 3), by = lerp(ly, ty, q2 / 3); glow(ctx, bx, by, 3.4 * D, '#ffffff', 0.85); glow(ctx, bx, by, 7 * D, color, 0.4) }
            lx = tx; ly = ty
          }
          glow(ctx, x, y, 15 * D * im, '#ffffff', 0.85)
          glow(ctx, x, y, 28 * D * im, color, 0.4)
          if (Math.random() < 0.35) { const ba = ang + rnd(-1.5, 1.5); for (let q2 = 1; q2 <= 3; q2++) glow(ctx, x - Math.cos(ba) * q2 * 6 * D, y - Math.sin(ba) * q2 * 6 * D, 2.6 * D, '#ffffff', 0.6 - q2 * 0.16) }
        } else if (v === 'arrow') {
          // fizinė strėlė: whoosh pėdsakas + pasukta pagal trajektoriją
          const tilt = ang + (0.5 - e) * 0.25
          for (let k = 1; k <= 3; k++) glow(ctx, x - Math.cos(tilt) * k * 8 * D, y - Math.sin(tilt) * k * 8 * D, 3 * D, '#efe6d2', 0.28 - k * 0.07)
          drawArrow(ctx, x, y, tilt, 13 * D * im, D, 1)
        } else if (v === 'heal') {
          glow(ctx, x, y, 24 * D * im, color, 0.3); glow(ctx, x, y, 13 * D * im, color, 0.8); glow(ctx, x, y, 6 * D * im, color2, 0.95)
          // šviesos dulkelės orbituoja aplink gydymo žiburį
          const oa2 = now / 110
          for (let k = 0; k < 2; k++) { const a3 = oa2 + k * Math.PI; glow(ctx, x + Math.cos(a3) * 11 * D, y + Math.sin(a3) * 7 * D, 2.6 * D, '#fff3c4', 0.7) }
        }
        else if (v === 'necrotic') {
          glow(ctx, x, y, 28 * D * im, color2, 0.3); glow(ctx, x, y, 14 * D * im, color, 0.75); glow(ctx, x, y, 6 * D * im, '#eafff5', 0.8)
          // sielos vėlės spirale aplink galvą
          for (let k = 0; k < 2; k++) { const a3 = now / 130 + k * Math.PI; glow(ctx, x + Math.cos(a3) * 12 * D, y + Math.sin(a3) * 8 * D, 3 * D, '#9ff5d8', 0.5); glow(ctx, x + Math.cos(a3 - 0.5) * 12 * D, y + Math.sin(a3 - 0.5) * 8 * D, 2 * D, '#9ff5d8', 0.3) }
        }
        else if (v === 'curse') {
          glow(ctx, x, y, 26 * D * im, color, 0.4); glow(ctx, x, y, 13 * D * im, color, 0.9); glow(ctx, x, y, 5 * D * im, '#ffd7d7', 0.85)
          // mirganti prakeiksmo runa
          if (Math.sin(now / 90) > 0.3) drawRune(ctx, x, y, 11 * D, '#ffb3b3', 0.45, now)
        }
        else {
          // arkaninis orbas: šerdis + 2 orbituojančios kibirkštys
          glow(ctx, x, y, 26 * D * im, color, 0.35); glow(ctx, x, y, 15 * D * im, color, 0.85); glow(ctx, x, y, 7 * D * im, '#ffffff', 0.95)
          const oa = now / 85
          for (let k = 0; k < 2; k++) { const a2 = oa + k * Math.PI; glow(ctx, x + Math.cos(a2) * 10 * D, y + Math.sin(a2) * 6 * D, 3 * D, '#ffffff', 0.7) }
        }
        if (it.kind === 'curseMark') { glow(ctx, x, y, (12 + Math.sin(now / 60) * 2) * D * im, color2, 0.5) }
      } else {
        const q = (p - tp) / (1 - tp)
        if (it.kind === 'curseMark') { drawRune(ctx, to.x, to.y, 26 * D * im, color, 1 - q, now); break }
        if (v === 'arrow') {
          // „thunk": dulkių pliūpsnis + medžio skeveldros + įsmigusi virpanti strėlė
          if (!it.seeded) { it.seeded = true; it.parts.length = 0; for (let k = 0; k < 8; k++) { const a = ang + Math.PI + rnd(-0.9, 0.9), sp2 = rnd(1, 3) * D; it.parts.push({ x: to.x, y: to.y, vx: Math.cos(a) * sp2, vy: Math.sin(a) * sp2 - 0.8 * D, life: 0, max: 1, size: rnd(1, 2.2) * D, rot: rnd(0, TAU), vr: rnd(-0.3, 0.3) }) } }
          glow(ctx, to.x, to.y, 14 * D * im * (1 - q), '#d9c9a8', (1 - q) * 0.5)
          ctx.globalCompositeOperation = 'source-over'
          for (const sp of it.parts) { sp.vy += 0.1 * D; sp.x += sp.vx; sp.y += sp.vy; sp.rot += sp.vr; ctx.save(); ctx.translate(sp.x, sp.y); ctx.rotate(sp.rot); ctx.fillStyle = '#c9a06b'; ctx.globalAlpha = (1 - q) * 0.8; ctx.fillRect(-sp.size, -sp.size * 0.3, sp.size * 2, sp.size * 0.6); ctx.restore(); ctx.globalAlpha = 1 }
          ctx.globalCompositeOperation = 'lighter'
          const quiv = Math.sin(q * 40) * 0.1 * (1 - q)
          drawArrow(ctx, to.x - Math.cos(ang) * 4 * D, to.y - Math.sin(ang) * 4 * D, ang + quiv, 12 * D * im, D, 1 - q * 0.6)
        } else if (v === 'heal') {
          // švelnus žydėjimas + kylantis šviesos žiedas + kylančios kibirkštys
          glow(ctx, to.x, to.y, (20 + easeOut(q) * 26) * D * im, color, (1 - q) * 0.6)
          glow(ctx, to.x, to.y, 12 * D * im * (1 - q * 0.4), color2, (1 - q) * 0.85)
          softRing(ctx, to.x, to.y - easeOut(q) * 20 * D, (9 + easeOut(q) * 22) * D * im, 6 * D, '#fff3c4', (1 - q) * 0.5)
          if (!it.seeded) { it.seeded = true; it.parts.length = 0; for (let k = 0; k < 12; k++) it.parts.push({ x: to.x + rnd(-20, 20) * D, y: to.y + rnd(-6, 14) * D, vx: rnd(-0.2, 0.2) * D, vy: -rnd(0.8, 2) * D, life: 0, max: 1, size: rnd(1.5, 3) * D, rot: k % 2, vr: 0 }) }
          for (const sp of it.parts) { sp.x += sp.vx; sp.y += sp.vy; glow(ctx, sp.x, sp.y, sp.size * 2, sp.rot ? color2 : color, (1 - q) * 0.85) }
        } else if (v === 'fire') {
          // ugnies sprogimas: blyksnis + dviguba banga + žarijos su gravitacija + degantis pėdsakas
          if (q < 0.25) { glow(ctx, to.x, to.y, 34 * D * im, '#ffffff', (0.25 - q) / 0.25 * 0.85) }
          softRing(ctx, to.x, to.y, (8 + easeOut(q) * 50) * D * im, 11 * D, color, (1 - q) * 0.7)
          softRing(ctx, to.x, to.y, (4 + easeOut(Math.min(1, q * 1.6)) * 30) * D * im, 8 * D, 'rgba(255,200,90,1)', (1 - q) * 0.5)
          glow(ctx, to.x, to.y, 30 * D * im * (1 - q * 0.4), 'rgba(255,110,20,1)', (1 - q) * 0.8)
          glow(ctx, to.x, to.y + 6 * D, 22 * D * im, 'rgba(255,70,0,1)', (1 - q) * 0.4)
          if (!it.seeded) { it.seeded = true; it.parts.length = 0; for (let k = 0; k < 18; k++) { const a = rnd(0, TAU), sp2 = rnd(1.6, 5) * D; it.parts.push({ x: to.x, y: to.y, vx: Math.cos(a) * sp2, vy: Math.sin(a) * sp2 - 1.4 * D, life: 0, max: 1, size: rnd(1.4, 3.2) * D, rot: 3, vr: 0 }) } }
          for (const sp of it.parts) { sp.vy += 0.11 * D; sp.x += sp.vx; sp.y += sp.vy; glow(ctx, sp.x, sp.y, sp.size * 2.2, `hsla(${18 + (1 - q) * 30},100%,60%,1)`, (1 - q) * 0.85) }
        } else if (v === 'ice') {
          // ledo dūžis: blyksnis + krištolo šukės skrieja su sukimusi + šerkšno žiedas
          if (q < 0.2) glow(ctx, to.x, to.y, 30 * D * im, '#ffffff', (0.2 - q) / 0.2 * 0.8)
          softRing(ctx, to.x, to.y, (6 + easeOut(q) * 40) * D * im, 9 * D, color, (1 - q) * 0.6)
          glow(ctx, to.x, to.y, 22 * D * im * (1 - q * 0.5), color, (1 - q) * 0.6)
          if (!it.seeded) { it.seeded = true; it.parts.length = 0; for (let k = 0; k < 9; k++) { const a = rnd(0, TAU), sp2 = rnd(1.4, 3.8) * D; it.parts.push({ x: to.x, y: to.y, vx: Math.cos(a) * sp2, vy: Math.sin(a) * sp2 - 0.6 * D, life: 0, max: 1, size: rnd(3, 6) * D, rot: rnd(0, TAU), vr: rnd(-0.2, 0.2) }) } }
          for (const sp of it.parts) {
            sp.vy += 0.07 * D; sp.x += sp.vx; sp.y += sp.vy; sp.rot += sp.vr
            ctx.save(); ctx.translate(sp.x, sp.y); ctx.rotate(sp.rot)
            ctx.fillStyle = '#dff4ff'; ctx.globalAlpha = (1 - q) * 0.9
            ctx.beginPath(); ctx.moveTo(sp.size * 0.6, 0); ctx.lineTo(0, sp.size * 0.35); ctx.lineTo(-sp.size * 0.6, 0); ctx.lineTo(0, -sp.size * 0.35); ctx.closePath(); ctx.fill()
            ctx.globalAlpha = 1; ctx.restore()
            glow(ctx, sp.x, sp.y, sp.size * 1.2, color, (1 - q) * 0.5)
          }
        } else if (v === 'lightning') {
          // iškrova: baltas blyksnis + 5 dantyti spinduliai į šalis + liekamasis švytėjimas
          if (q < 0.22) glow(ctx, to.x, to.y, 40 * D * im, '#ffffff', (0.22 - q) / 0.22 * 0.9)
          if (!it.seeded) { it.seeded = true; it.parts.length = 0; for (let k = 0; k < 5; k++) it.parts.push({ x: rnd(0, TAU), y: rnd(24, 44) * D, vx: 0, vy: 0, life: 0, max: 1, size: rnd(2, 3.4) * D, rot: 0, vr: 0 }) }
          for (const sp of it.parts) {
            let lx = to.x, ly = to.y
            for (let s2 = 1; s2 <= 4; s2++) {
              const tx = to.x + Math.cos(sp.x) * sp.y * s2 / 4 + rnd(-3, 3) * D
              const ty = to.y + Math.sin(sp.x) * sp.y * s2 / 4 + rnd(-3, 3) * D
              glow(ctx, (lx + tx) / 2, (ly + ty) / 2, sp.size, '#ffffff', (1 - q) * 0.8)
              glow(ctx, tx, ty, sp.size * 1.8, color, (1 - q) * 0.4)
              lx = tx; ly = ty
            }
          }
          glow(ctx, to.x, to.y, 24 * D * im * (1 - q * 0.5), color, (1 - q) * 0.7)
          softRing(ctx, to.x, to.y, (6 + easeOut(q) * 34) * D * im, 7 * D, color, (1 - q) * 0.4)
        } else if (v === 'poison') {
          softRing(ctx, to.x, to.y, (6 + easeOut(q) * 30) * D * im, 8 * D, color, (1 - q) * 0.5)
          glow(ctx, to.x, to.y, 26 * D * im * (1 - q * 0.5), color, (1 - q) * 0.7)
          if (!it.seeded) { it.seeded = true; it.parts.length = 0; for (let k = 0; k < 14; k++) { const a = rnd(-2.6, -0.5); it.parts.push({ x: to.x, y: to.y, vx: Math.cos(a) * rnd(1, 3.5) * D, vy: Math.sin(a) * rnd(1, 2.5) * D, life: 0, max: 1, size: rnd(1.5, 3.5) * D, rot: 0, vr: 0 }) } }
          for (const sp of it.parts) { sp.vy += 0.14 * D; sp.x += sp.vx; sp.y += sp.vy; glow(ctx, sp.x, sp.y, sp.size * 2, color, (1 - q) * 0.8) }
        } else if (v === 'necrotic') {
          // implozija: banga traukiasi Į VIDŲ + sielos kyla
          softRing(ctx, to.x, to.y, (46 - easeOut(q) * 40) * D * im, 10 * D, color, (1 - q) * 0.6)
          glow(ctx, to.x, to.y, 20 * D * im * (1 - q * 0.3), color, (1 - q) * 0.75)
          if (!it.seeded) { it.seeded = true; it.parts.length = 0; for (let k = 0; k < 8; k++) it.parts.push({ x: to.x + rnd(-18, 18) * D, y: to.y + rnd(-8, 8) * D, vx: rnd(-0.2, 0.2) * D, vy: -rnd(1, 2.2) * D, life: 0, max: 1, size: rnd(2.5, 5) * D, rot: 0, vr: 0 }) }
          for (const sp of it.parts) { sp.x += sp.vx + Math.sin((now + sp.size * 90) / 180) * 0.5 * D; sp.y += sp.vy; ctx.globalCompositeOperation = 'source-over'; glow(ctx, sp.x, sp.y, sp.size * 2.4, 'rgba(10,6,18,1)', (1 - q) * 0.3); ctx.globalCompositeOperation = 'lighter'; glow(ctx, sp.x, sp.y, sp.size * 1.3, color, (1 - q) * 0.6) }
        } else if (v === 'curse') {
          // pulsuojantis tamsus sprogimas: dvi bangos + tamsos dėmė + raudonos žarijos
          const pulse = 0.5 + 0.5 * Math.sin(q * Math.PI * 3)
          softRing(ctx, to.x, to.y, (8 + easeOut(q) * 40) * D * im, 9 * D, color, (1 - q) * 0.65)
          softRing(ctx, to.x, to.y, (4 + easeOut(q) * 24) * D * im, 7 * D, color, (1 - q) * 0.4 * pulse)
          ctx.globalCompositeOperation = 'source-over'; glow(ctx, to.x, to.y, 30 * D * im * (1 - q * 0.4), 'rgba(10,4,8,1)', (1 - q) * 0.4); ctx.globalCompositeOperation = 'lighter'
          glow(ctx, to.x, to.y, 16 * D * im * (1 - q), color, (1 - q) * 0.9)
          if (!it.seeded) { it.seeded = true; it.parts.length = 0; for (let k = 0; k < 14; k++) { const a = rnd(0, TAU), sp2 = rnd(1.2, 4) * D; it.parts.push({ x: to.x, y: to.y, vx: Math.cos(a) * sp2, vy: Math.sin(a) * sp2 - 0.8 * D, life: 0, max: 1, size: rnd(1.2, 3) * D, rot: 0, vr: 0 }) } }
          for (const sp of it.parts) { sp.vy += 0.08 * D; sp.x += sp.vx; sp.y += sp.vy; glow(ctx, sp.x, sp.y, sp.size * 2, color, (1 - q) * 0.8) }
        } else {
          // standartinis: blyksnis + minkšta banga + žarijos su gravitacija
          if (q < 0.2) glow(ctx, to.x, to.y, 26 * D * im, '#ffffff', (0.2 - q) / 0.2 * 0.7)
          softRing(ctx, to.x, to.y, (8 + easeOut(q) * 44) * D * im, 10 * D, color, (1 - q) * 0.7)
          glow(ctx, to.x, to.y, 34 * D * im * (1 - q * 0.5), color, (1 - q) * 0.8)
          glow(ctx, to.x, to.y, 14 * D * im * (1 - q), '#ffffff', (1 - q) * 0.9)
          if (!it.seeded) { it.seeded = true; it.parts.length = 0; for (let k = 0; k < 16; k++) { const a = rnd(0, TAU), sp2 = rnd(1.4, 4.6) * D; it.parts.push({ x: to.x, y: to.y, vx: Math.cos(a) * sp2, vy: Math.sin(a) * sp2 - 1.2 * D, life: 0, max: 1, size: rnd(1.4, 3.2) * D, rot: 0, vr: 0 }) } }
          for (const sp of it.parts) { sp.vy += 0.10 * D; sp.x += sp.vx; sp.y += sp.vy; glow(ctx, sp.x, sp.y, sp.size * 2, color, (1 - q) * 0.8) }
        }
      }
      break
    }
    case 'beam': {
      const env = p < 0.22 ? easeOut(p / 0.22) : 1 - easeIn((p - 0.22) / 0.78)
      const len = Math.hypot(to.x - from.x, to.y - from.y)
      // gradientinis spindulys minkštais kraštais (be stroke) + pulsuojantis plotis
      ctx.save(); ctx.translate(from.x, from.y); ctx.rotate(ang)
      const w = 16 * D * im * (0.8 + Math.sin(now / 70) * 0.12)
      const g = ctx.createLinearGradient(0, -w, 0, w)
      g.addColorStop(0, 'transparent'); g.addColorStop(0.35, color); g.addColorStop(0.5, '#ffffff'); g.addColorStop(0.65, color); g.addColorStop(1, 'transparent')
      ctx.globalAlpha = env * 0.55; ctx.fillStyle = g; ctx.fillRect(0, -w, len, w * 2); ctx.globalAlpha = 1
      ctx.restore()
      // tekanti energija: rutuliukai palei spindulį
      if (Math.random() < 0.9) it.parts.push({ x: Math.random(), y: rnd(-6, 6) * D, vx: 0, vy: 0, life: now, max: rnd(240, 420), size: rnd(2, 5) * D, rot: 0, vr: 0 })
      for (let k = it.parts.length - 1; k >= 0; k--) {
        const q = it.parts[k]; const e = (now - q.life) / q.max
        if (e >= 1) { it.parts.splice(k, 1); continue }
        const t = Math.min(1, q.x + e * 0.6)
        const bx = lerp(from.x, to.x, t) + Math.cos(ang + Math.PI / 2) * q.y
        const by = lerp(from.y, to.y, t) + Math.sin(ang + Math.PI / 2) * q.y
        glow(ctx, bx, by, q.size * 1.8, '#ffffff', env * (1 - e) * 0.7)
      }
      glow(ctx, from.x, from.y, 20 * D * im, color, env * 0.8)
      glow(ctx, to.x, to.y, 30 * D * im, color, env * 0.9); glow(ctx, to.x, to.y, 12 * D * im, '#ffffff', env)
      softRing(ctx, to.x, to.y, (10 + p * 26) * D * im, 8 * D, color, env * 0.35)
      break
    }
    case 'slash': {
      const q = easeOut(Math.min(1, p / 0.5)); const fade = p < 0.5 ? 1 : 1 - (p - 0.5) / 0.5
      const len = 68 * D * im
      // šviesos šuoras lanku: mažėjantys glow taškai su gęstančia uodega (storiausia viduryje)
      const steps = 26
      for (let k = 0; k < steps; k++) {
        const t = k / steps; if (t > q) break
        const taper = Math.sin(t * Math.PI)
        const trail = Math.max(0, 1 - (q - t) * 2.2)
        if (trail <= 0.02) continue
        const a = -0.75 + t * 1.5 + ang
        const x = to.x + Math.cos(a) * len, y = to.y + Math.sin(a) * len
        glow(ctx, x, y, (4 + taper * 11) * D, color, fade * trail * 0.75)
        glow(ctx, x, y, (2 + taper * 4.5) * D, '#ffffff', fade * trail * 0.85)
      }
      // kibirkštys smūgio pabaigoje su gravitacija
      if (q > 0.75) {
        if (!it.seeded) { it.seeded = true; for (let k = 0; k < 10; k++) { const a2 = ang + rnd(-0.8, 0.8), sp = rnd(2, 6) * D; it.parts.push({ x: to.x + Math.cos(ang + 0.75) * len, y: to.y + Math.sin(ang + 0.75) * len, vx: Math.cos(a2) * sp, vy: Math.sin(a2) * sp, life: 0, max: 1, size: rnd(1.2, 2.8) * D, rot: 0, vr: 0 }) } }
        for (const sp of it.parts) { sp.x += sp.vx; sp.y += sp.vy; sp.vy += 0.08 * D; glow(ctx, sp.x, sp.y, sp.size * 2, color, fade * 0.8) }
      }
      break
    }
    case 'disintegrate': case 'graveRise': {
      const up = it.kind === 'graveRise'
      if (!it.seeded) { it.seeded = true; for (let k = 0; k < 26 * im; k++) { const a = rnd(0, TAU), s = rnd(1, 5) * D; it.parts.push({ x: to.x + rnd(-18, 18) * D, y: to.y + rnd(-24, 24) * D, vx: up ? rnd(-0.6, 0.6) * D : Math.cos(a) * s, vy: up ? -rnd(1.5, 4) * D : Math.sin(a) * s - D, life: 0, max: it.dur, size: rnd(2, 5) * D, rot: 0, vr: 0 }) } }
      for (const q of it.parts) { q.x += q.vx; q.y += q.vy; q.vy += (up ? -0.02 : 0.06) * D; const a = 1 - p; glow(ctx, q.x, q.y, q.size * 2.4, color, a * 0.8) }
      break
    }
    case 'healStream': case 'drawStream': case 'goldSteal': {
      if (p < 0.8 && Math.random() < 0.6) it.parts.push({ x: from.x + rnd(-8, 8) * D, y: from.y + rnd(-8, 8) * D, vx: 0, vy: 0, life: now, max: rnd(420, 720), size: rnd(2, 4) * D, rot: rnd(0, TAU), vr: 0 })
      for (let k = it.parts.length - 1; k >= 0; k--) { const q = it.parts[k]; const e = (now - q.life) / q.max; if (e >= 1) { it.parts.splice(k, 1); continue }; const ee = easeOut(e); const x = lerp(from.x, to.x, ee) + Math.sin(e * 8 + q.rot) * 10 * D, y = lerp(from.y, to.y, ee) + Math.cos(e * 7 + q.rot) * 8 * D; glow(ctx, x, y, q.size * 2.6, color, (1 - e) * 0.9) }
      glow(ctx, to.x, to.y, 20 * D * im, color, Math.min(1, p * 2) * (1 - p) * 0.8)
      break
    }
    case 'buffSurge': {
      const r = (10 + easeOut(p) * 40) * D * im; ctx.strokeStyle = color; ctx.globalAlpha = (1 - p) * 0.8; ctx.lineWidth = 3 * D
      ctx.beginPath(); ctx.arc(to.x, to.y, r, 0, TAU); ctx.stroke(); ctx.globalAlpha = 1
      if (Math.random() < 0.8) it.parts.push({ x: to.x + rnd(-24, 24) * D, y: to.y + rnd(0, 20) * D, vx: 0, vy: -rnd(1.5, 3.5) * D, life: now, max: 700, size: rnd(2, 4) * D, rot: 0, vr: 0 })
      for (let k = it.parts.length - 1; k >= 0; k--) { const q = it.parts[k]; q.x += q.vx; q.y += q.vy; const e = (now - q.life) / q.max; if (e >= 1) { it.parts.splice(k, 1); continue }; glow(ctx, q.x, q.y, q.size * 2.4, color, (1 - e) * 0.9) }
      break
    }
    case 'debuffDrain': {
      if (Math.random() < 0.7) it.parts.push({ x: from.x + rnd(-20, 20) * D, y: from.y + rnd(-20, 20) * D, vx: 0, vy: 0, life: now, max: 650, size: rnd(2, 4) * D, rot: 0, vr: 0 })
      for (let k = it.parts.length - 1; k >= 0; k--) { const q = it.parts[k]; const e = (now - q.life) / q.max; if (e >= 1) { it.parts.splice(k, 1); continue }; const ee = easeIn(e); const x = lerp(q.x, to.x, ee), y = lerp(q.y, to.y, ee); glow(ctx, x, y, q.size * 2.2, color, (1 - e) * 0.8) }
      break
    }
    case 'aoeWave': {
      // Zoninis efektas: jei perduotas rect – ribojamas TIK paveikiamai zonai (pvz. priešo
      // lentos pusei); be rect – visas ekranas. Šviesa + dūmai + dalelės + elementinė banga
      // (žaibo trenksmai / ugnies frontas / šalčio plitimas). JOKIŲ projektilų.
      const W = window.innerWidth * D, H = window.innerHeight * D
      const v = it.variant ?? 'generic'
      const zx = it.rect?.x ?? 0, zy = it.rect?.y ?? 0
      const zw = it.rect?.w ?? W, zh = it.rect?.h ?? H
      const zcx = zx + zw / 2, zcy = zy + zh / 2
      const zmax = Math.max(zw, zh)
      // ── STRĖLIŲ LIETUS: dedikuotas variantas (be elementinių dalelių/wash) ──
      if (v === 'arrow') {
        if (!it.bolts) {
          it.bolts = []
          const n = Math.round(9 * im)
          for (let k = 0; k < n; k++) {
            const gx = rnd(zx + zw * 0.06, zx + zw * 0.94)
            const gy = rnd(zy + zh * 0.25, zy + zh * 0.95)
            it.bolts.push({ pts: [{ x: gx + rnd(-10, 10) * D, y: gy - rnd(140, 220) * D }, { x: gx, y: gy }], t0f: rnd(0.02, 0.6) })
          }
        }
        for (const b of it.bolts) {
          const s0 = b.pts[0], s1 = b.pts[1]
          const aAng = Math.atan2(s1.y - s0.y, s1.x - s0.x)
          const q = (p - b.t0f) / 0.1
          if (q > 0 && q < 1) {
            const e2 = easeIn(q)
            const x = lerp(s0.x, s1.x, e2), y = lerp(s0.y, s1.y, e2)
            for (let k2 = 1; k2 <= 3; k2++) glow(ctx, x - Math.cos(aAng) * k2 * 9 * D, y - Math.sin(aAng) * k2 * 9 * D, 3 * D, '#efe6d2', 0.25 - k2 * 0.06)
            drawArrow(ctx, x, y, aAng, 12 * D, D, 0.95)
          } else if (q >= 1) {
            const land = Math.min(1, (p - b.t0f - 0.1) / 0.1)
            if (land < 1) glow(ctx, s1.x, s1.y, 12 * D * land, '#d9c9a8', (1 - land) * 0.5)
            const rest = Math.max(0, 1 - (p - b.t0f - 0.1) * 1.2)
            const quiv = Math.sin((p - b.t0f) * 60) * 0.08 * rest
            drawArrow(ctx, s1.x, s1.y - 2 * D, aAng + quiv, 11 * D, D, Math.min(1, (1 - p) * 3))
          }
        }
        ctx.fillStyle = '#d9c9a8'; ctx.globalAlpha = Math.sin(Math.min(1, p) * Math.PI) * 0.05; ctx.fillRect(zx, zy, zw, zh); ctx.globalAlpha = 1
        ctx.globalCompositeOperation = 'source-over'
        break
      }
      if (!it.seeded) {
        it.seeded = true
        const n = Math.round((it.rect ? 46 : 64) * im)
        for (let k = 0; k < n; k++) {
          const x = rnd(zx, zx + zw)
          if (v === 'fire') it.parts.push({ x, y: rnd(zy + zh * 0.4, zy + zh), vx: rnd(-0.2, 0.2) * D, vy: -rnd(0.8, 2.6) * D, life: now + rnd(0, 300), max: rnd(700, 1300), size: rnd(2, 6) * D, rot: rnd(0, TAU), vr: 0 })
          else if (v === 'ice') it.parts.push({ x, y: rnd(zy - zh * 0.2, zy + zh * 0.4), vx: rnd(-0.3, 0.3) * D, vy: rnd(0.5, 1.6) * D, life: now + rnd(0, 400), max: rnd(900, 1500), size: rnd(2, 5) * D, rot: rnd(0, TAU), vr: 0 })
          else if (v === 'lightning') it.parts.push({ x, y: rnd(zy, zy + zh), vx: 0, vy: 0, life: now + rnd(0, 700), max: rnd(90, 220), size: rnd(2, 7) * D, rot: rnd(0, TAU), vr: 0 })
          else if (v === 'poison') it.parts.push({ x, y: rnd(zy + zh * 0.3, zy + zh), vx: rnd(-0.2, 0.2) * D, vy: -rnd(0.2, 0.9) * D, life: now + rnd(0, 400), max: rnd(1000, 1700), size: rnd(3, 7) * D, rot: rnd(0, TAU), vr: 0 })
          else if (v === 'heal' || v === 'holy') it.parts.push({ x, y: rnd(zy + zh * 0.35, zy + zh), vx: rnd(-0.15, 0.15) * D, vy: -rnd(0.5, 1.6) * D, life: now + rnd(0, 400), max: rnd(900, 1500), size: rnd(1.5, 4) * D, rot: rnd(0, TAU), vr: 0 })
          else if (v === 'necrotic') it.parts.push({ x, y: rnd(zy + zh * 0.3, zy + zh * 0.9), vx: rnd(-0.3, 0.3) * D, vy: -rnd(0.3, 1.0) * D, life: now + rnd(0, 500), max: rnd(1100, 1800), size: rnd(3, 7) * D, rot: rnd(0, TAU), vr: 1 })
          else if (v === 'curse') it.parts.push({ x, y: rnd(zy, zy + zh), vx: rnd(-0.6, 0.6) * D, vy: rnd(-0.4, 0.4) * D, life: now + rnd(0, 400), max: rnd(600, 1100), size: rnd(1.5, 4) * D, rot: rnd(0, TAU), vr: 0 })
          else it.parts.push({ x, y: rnd(zy, zy + zh), vx: rnd(-0.5, 0.5) * D, vy: -rnd(0.2, 1.0) * D, life: now + rnd(0, 350), max: rnd(700, 1300), size: rnd(2, 5) * D, rot: rnd(0, TAU), vr: 0 })
        }
        // dūmų debesys (dideli minkšti, kyla) — zonos ribose
        const sn = Math.round((it.rect ? 7 : 10) * im)
        for (let k = 0; k < sn; k++) it.parts.push({ x: rnd(zx, zx + zw), y: rnd(zy + zh * 0.45, zy + zh * 1.05), vx: rnd(-0.15, 0.15) * D, vy: -rnd(0.2, 0.7) * D, life: now, max: rnd(1100, 1700), size: rnd(40, 90) * D, rot: -1, vr: 0 })
        // žaibo trenksmai: keli klaikūs dantyti smūgiai iš viršaus į zonos taškus
        if (v === 'lightning') {
          it.bolts = []
          const bn = 3 + Math.round(2 * im)
          for (let k = 0; k < bn; k++) {
            const bx = rnd(zx + zw * 0.08, zx + zw * 0.92)
            const endY = rnd(zy + zh * 0.35, zy + zh * 0.95)
            const startY = zy - Math.min(120 * D, zh * 0.5)
            const segs = 7
            const pts: { x: number; y: number }[] = []
            for (let s2 = 0; s2 <= segs; s2++) pts.push({ x: bx + (s2 === 0 || s2 === segs ? 0 : rnd(-zw * 0.045, zw * 0.045)), y: lerp(startY, endY, s2 / segs) })
            it.bolts.push({ pts, t0f: rnd(0.02, 0.55) })
          }
        }
      }
      ctx.globalCompositeOperation = 'lighter'
      // BUILD-UP (0–12%): įkrovos švytėjimas traukiasi į zonos centrą prieš kulminaciją
      if (p < 0.12) {
        const ch2 = p / 0.12
        glow(ctx, zcx, zcy, zmax * 0.55 * (1 - ch2 * 0.55), color, ch2 * 0.3)
        glow(ctx, zcx, zcy, zmax * 0.16, '#ffffff', ch2 * 0.25)
      }
      // zonos šviesos „wash" (ribose) + bendras švytėjimas iš zonos centro
      const wash = Math.sin(Math.min(1, p) * Math.PI)
      ctx.fillStyle = color; ctx.globalAlpha = wash * (v === 'lightning' ? 0.16 : v === 'curse' ? 0.07 + 0.05 * Math.sin(now / 110) : 0.09); ctx.fillRect(zx, zy, zw, zh); ctx.globalAlpha = 1
      if (v === 'necrotic' || v === 'curse') { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = 'rgba(6,3,10,1)'; ctx.globalAlpha = wash * 0.22; ctx.fillRect(zx, zy, zw, zh); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter' }
      glow(ctx, zcx, zcy, zmax * (0.35 + easeOut(p) * 0.4), color, (1 - p) * 0.16)
      softRing(ctx, zcx, zcy, zmax * easeOut(Math.min(1, p * 1.6)) * 0.55, 60 * D, color, (1 - p) * 0.22)
      if (v === 'lightning' && p < 0.18) { ctx.fillStyle = '#ffffff'; ctx.globalAlpha = (0.18 - p) / 0.18 * 0.35; ctx.fillRect(zx, zy, zw, zh); ctx.globalAlpha = 1 }
      // žaibo trenksmai (glow taškų grandinės — be kietų linijų)
      if (v === 'lightning' && it.bolts) {
        for (const b of it.bolts) {
          const q = (p - b.t0f) / 0.18
          if (q < 0 || q > 1) continue
          const a = Math.sin(q * Math.PI)
          for (let s2 = 0; s2 < b.pts.length - 1; s2++) {
            const p1 = b.pts[s2], p2 = b.pts[s2 + 1]
            for (let t2 = 0; t2 < 4; t2++) {
              const xx = lerp(p1.x, p2.x, t2 / 4), yy = lerp(p1.y, p2.y, t2 / 4)
              glow(ctx, xx, yy, 4.5 * D, '#ffffff', a * 0.9)
              glow(ctx, xx, yy, 10 * D, color, a * 0.45)
            }
          }
          const end = b.pts[b.pts.length - 1]
          glow(ctx, end.x, end.y, 26 * D * a, '#ffffff', a * 0.75)
          glow(ctx, end.x, end.y, 44 * D * a, color, a * 0.4)
        }
        // liekamasis smūgio vietos švytėjimas po trenksmo
        for (const b of it.bolts) {
          const qa = (p - b.t0f - 0.18) / 0.4
          if (qa <= 0 || qa >= 1) continue
          const end = b.pts[b.pts.length - 1]
          glow(ctx, end.x, end.y, 20 * D * (1 - qa), color, (1 - qa) * 0.45)
        }
      }
      // ugnies frontas: banga vilnija per zonos paviršių + liekantis degantis grindų švytėjimas
      if (v === 'fire') {
        const fl2 = Math.sin(now / 90) * 0.5 + 0.5
        glow(ctx, zcx, zy + zh * 0.92, zw * 0.5, 'rgba(255,80,10,1)', (1 - p) * (0.18 + fl2 * 0.1))
      }
      if (v === 'fire' && p < 0.75) {
        const bx2 = zx + easeOut(p / 0.75) * zw
        for (let k = 0; k < 9; k++) {
          const yy = zy + (k / 8) * zh
          glow(ctx, bx2 + rnd(-10, 10) * D, yy + rnd(-6, 6) * D, rnd(10, 22) * D, `hsla(${20 + rnd(0, 25)},100%,58%,1)`, (1 - p) * 0.7)
        }
        glow(ctx, bx2, zcy, zh * 0.5, color, (1 - p) * 0.22)
      }
      // gydymo šviesa: suplotas žiedas + auksiniai blyksniai + NUSILEIDŽIANTYS šviesos stulpai
      if (v === 'heal' || v === 'holy') {
        ctx.save(); ctx.translate(zcx, zy + zh * 0.85); ctx.scale(1, 0.3)
        softRing(ctx, 0, 0, zw * 0.5 * easeOut(Math.min(1, p * 1.2)), 22 * D, color, (1 - p) * 0.45)
        ctx.restore()
        for (let k2 = 0; k2 < 3; k2++) {
          const bx2 = zx + ((k2 + 0.5) / 3 + Math.sin(now / 1400 + k2 * 2.1) * 0.05) * zw
          ctx.save(); ctx.translate(bx2, zy + zh * 0.42); ctx.scale(0.2, 1)
          glow(ctx, 0, 0, zh * 0.6, '#fff3c4', wash * 0.2)
          ctx.restore()
        }
        if (p < 0.7 && Math.random() < 0.6) glow(ctx, rnd(zx + zw * 0.1, zx + zw * 0.9), rnd(zy + zh * 0.2, zy + zh * 0.8), rnd(2, 4) * D, '#ffe28c', 0.85)
      }
      // ledo spygliai auga iš zonos apačios
      if (v === 'ice') {
        const gr = easeOut(Math.min(1, p * 1.8))
        for (let k = 0; k < 6; k++) {
          const sx2 = zx + (k + 0.5) / 6 * zw + Math.sin(k * 7.3) * zw * 0.04
          const sh2 = (14 + (k % 3) * 10) * D * gr
          ctx.globalAlpha = (1 - p * 0.7) * 0.75; ctx.fillStyle = '#dff4ff'
          ctx.beginPath(); ctx.moveTo(sx2 - 4 * D, zy + zh); ctx.lineTo(sx2, zy + zh - sh2); ctx.lineTo(sx2 + 4 * D, zy + zh); ctx.closePath(); ctx.fill()
          ctx.globalAlpha = 1
          glow(ctx, sx2, zy + zh - sh2 * 0.6, 6 * D, color, (1 - p) * 0.4)
        }
      }
      // šalčio frontas: suplotas žiedas plinta zonos paviršiumi + blizgios kibirkštys
      if (v === 'ice') {
        ctx.save(); ctx.translate(zcx, zcy); ctx.scale(1, Math.max(0.22, zh / Math.max(1, zw)))
        softRing(ctx, 0, 0, zw * 0.55 * easeOut(Math.min(1, p * 1.3)), 26 * D, color, (1 - p) * 0.5)
        ctx.restore()
        if (p < 0.6 && Math.random() < 0.5) glow(ctx, rnd(zx, zx + zw), rnd(zy, zy + zh), rnd(2, 5) * D, '#ffffff', 0.8)
      }
      // nekro: tamsos bala apačioje + kylančios pailgos sielos
      if (v === 'necrotic') {
        ctx.globalCompositeOperation = 'source-over'
        ctx.save(); ctx.translate(zcx, zy + zh * 0.9); ctx.scale(1, 0.25)
        glow(ctx, 0, 0, zw * 0.5, 'rgba(8,4,14,1)', wash * 0.5)
        ctx.restore(); ctx.globalCompositeOperation = 'lighter'
        for (let k2 = 0; k2 < 3; k2++) {
          const cyc = (now / 1300 + k2 * 0.37) % 1
          const wx = zx + ((k2 + 0.5) / 3 + Math.sin(now / 900 + k2 * 5) * 0.05) * zw
          const wy = zy + zh * (0.95 - cyc * 0.75)
          const wa = Math.sin(cyc * Math.PI)
          ctx.save(); ctx.translate(wx, wy); ctx.scale(0.5, 1.6)
          glow(ctx, 0, 0, 10 * D, color, wa * 0.5); glow(ctx, 0, 0, 4 * D, '#9ff5d8', wa * 0.5)
          ctx.restore()
        }
      }
      // prakeiksmas: pulsuojanti runa zonos centre
      if (v === 'curse') {
        const ra = 0.5 + 0.5 * Math.sin(now / 160)
        drawRune(ctx, zcx, zcy, Math.min(zw, zh) * 0.28, color, wash * (0.3 + ra * 0.25), now)
      }
      // dalelės / dūmai
      for (let k = it.parts.length - 1; k >= 0; k--) {
        const q = it.parts[k]
        if (now < q.life) continue
        q.x += q.vx + Math.sin((now + q.rot * 120) / 320) * 0.25 * D
        q.y += q.vy
        const e = (now - q.life) / q.max
        if (e >= 1) { it.parts.splice(k, 1); continue }
        const a = Math.sin(Math.min(1, e) * Math.PI)
        if (q.rot === -1) { // dūmų debesis
          ctx.globalCompositeOperation = 'source-over'
          glow(ctx, q.x, q.y, q.size * (1 + e * 0.6), color, a * 0.10)
          ctx.globalCompositeOperation = 'lighter'
        } else if (v === 'fire') {
          glow(ctx, q.x, q.y, q.size * 2.6, `hsla(${18 + (1 - e) * 30},100%,60%,1)`, a * 0.9)
        } else if (v === 'lightning') {
          glow(ctx, q.x, q.y, q.size * (1.8 + Math.random() * 1.2), Math.random() < 0.5 ? '#ffffff' : color, a * 0.95)
        } else if (v === 'ice') {
          glow(ctx, q.x, q.y, q.size * 2.2, color, a * 0.85); glow(ctx, q.x, q.y, q.size * 0.7, '#ffffff', a * 0.7)
        } else if (v === 'heal' || v === 'holy') {
          glow(ctx, q.x, q.y, q.size * 2.2, color, a * 0.8); glow(ctx, q.x, q.y, q.size * 0.8, '#ffe28c', a * 0.75)
        } else if (v === 'necrotic' && q.vr === 1) {
          ctx.globalCompositeOperation = 'source-over'; glow(ctx, q.x, q.y, q.size * 2.6, 'rgba(8,5,16,1)', a * 0.35); ctx.globalCompositeOperation = 'lighter'; glow(ctx, q.x, q.y, q.size * 1.2, color, a * 0.6)
        } else if (v === 'curse') {
          const fl = Math.random() < 0.08 ? 1.8 : 1
          glow(ctx, q.x, q.y, q.size * 2.1 * fl, color, a * 0.8)
        } else {
          glow(ctx, q.x, q.y, q.size * 2.4, color, a * 0.85)
        }
      }
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1
      break
    }
    case 'shield': {
      const grow = easeOut(Math.min(1, p / 0.4)); const fade = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4
      drawHex(ctx, to.x, to.y, 40 * D * im * grow, color, fade, now)
      break
    }
    case 'freeze': {
      const grow = easeOut(Math.min(1, p / 0.4)); const fade = p < 0.6 ? 1 : 1 - (p - 0.6) / 0.4
      glow(ctx, to.x, to.y, 36 * D * im * grow, color, fade * 0.5)
      ctx.globalCompositeOperation = 'source-over'
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; ctx.save(); ctx.translate(to.x, to.y); ctx.rotate(a); ctx.fillStyle = color; ctx.globalAlpha = fade * 0.9; const s = 16 * D * im * grow; ctx.beginPath(); ctx.moveTo(0, -s * 2); ctx.lineTo(s * 0.5, -s); ctx.lineTo(-s * 0.5, -s); ctx.closePath(); ctx.fill(); ctx.restore() }
      ctx.globalAlpha = 1
      break
    }
    case 'summonPortal': {
      const grow = easeOut(Math.min(1, p / 0.4)); const fade = p < 0.62 ? 1 : 1 - (p - 0.62) / 0.38
      const R = 42 * D * im * grow
      ctx.save(); ctx.translate(to.x, to.y); ctx.scale(1, 0.42)
      // minkštas portalo žiedas (gradient annulus) + gelmės švytėjimas
      softRing(ctx, 0, 0, R, 14 * D, color, fade * 0.8)
      softRing(ctx, 0, 0, R * 0.62, 9 * D, color2, fade * 0.5)
      glow(ctx, 0, 0, R * 0.75, color, fade * 0.35)
      // orbituojantys šviesos rutuliukai vietoj kontūrų
      for (let k = 0; k < 7; k++) {
        const a = now / 300 + k / 7 * TAU
        const rr = R * (0.82 + Math.sin(now / 240 + k) * 0.08)
        glow(ctx, Math.cos(a) * rr, Math.sin(a) * rr, 5.5 * D, k % 2 ? color2 : '#ffffff', fade * 0.85)
      }
      ctx.restore()
      // šviesos kolona iš portalo (vertikalus gradientas)
      const ch = 90 * D * im * grow
      const cg = ctx.createLinearGradient(0, to.y - ch, 0, to.y)
      cg.addColorStop(0, 'transparent'); cg.addColorStop(1, color)
      ctx.globalAlpha = fade * 0.22; ctx.fillStyle = cg
      ctx.beginPath(); ctx.moveTo(to.x - 26 * D * grow, to.y); ctx.lineTo(to.x - 9 * D * grow, to.y - ch); ctx.lineTo(to.x + 9 * D * grow, to.y - ch); ctx.lineTo(to.x + 26 * D * grow, to.y); ctx.closePath(); ctx.fill(); ctx.globalAlpha = 1
      // kylančios dulkelės
      if (Math.random() < 0.8) it.parts.push({ x: to.x + rnd(-30, 30) * D * grow, y: to.y + rnd(-6, 6) * D, vx: rnd(-0.15, 0.15) * D, vy: -rnd(0.8, 2) * D, life: now, max: rnd(500, 900), size: rnd(1.5, 3.5) * D, rot: 0, vr: 0 })
      for (let k = it.parts.length - 1; k >= 0; k--) {
        const sp = it.parts[k]; sp.x += sp.vx; sp.y += sp.vy
        const e = (now - sp.life) / sp.max; if (e >= 1) { it.parts.splice(k, 1); continue }
        glow(ctx, sp.x, sp.y, sp.size * 2.2, k % 2 ? color2 : color, (1 - e) * fade * 0.8)
      }
      break
    }
    case 'stealthFade': {
      if (Math.random() < 0.6) it.parts.push({ x: to.x + rnd(-26, 26) * D, y: to.y + rnd(-30, 30) * D, vx: rnd(-0.4, 0.4) * D, vy: rnd(-0.4, 0.4) * D, life: now, max: 600, size: rnd(3, 6) * D, rot: 0, vr: 0 })
      ctx.globalCompositeOperation = 'source-over'
      for (let k = it.parts.length - 1; k >= 0; k--) { const q = it.parts[k]; q.x += q.vx; q.y += q.vy; const e = (now - q.life) / q.max; if (e >= 1) { it.parts.splice(k, 1); continue }; ctx.fillStyle = `rgba(20,16,28,${(1 - e) * 0.6})`; ctx.beginPath(); ctx.arc(q.x, q.y, q.size, 0, TAU); ctx.fill() }
      break
    }
    case 'burn': {
      if (Math.random() < 0.9) it.parts.push({ x: to.x + rnd(-22, 22) * D, y: to.y + rnd(-6, 16) * D, vx: rnd(-0.3, 0.3) * D, vy: -rnd(1.5, 3.6) * D, life: now, max: rnd(500, 900), size: rnd(2, 5) * D, rot: 0, vr: 0 })
      glow(ctx, to.x, to.y, 30 * D * im * (1 - p * 0.4), color, (1 - p) * 0.5)
      for (let k = it.parts.length - 1; k >= 0; k--) { const q = it.parts[k]; q.x += q.vx; q.y += q.vy; q.vy *= 0.99; const e = (now - q.life) / q.max; if (e >= 1) { it.parts.splice(k, 1); continue }; glow(ctx, q.x, q.y, q.size * 2.6, `hsla(${20 + (1 - e) * 25},100%,60%,${1 - e})`, (1 - e) * 0.9) }
      break
    }
    case 'poison': {
      if (Math.random() < 0.8) it.parts.push({ x: to.x + rnd(-24, 24) * D, y: to.y + rnd(-18, 18) * D, vx: rnd(-0.2, 0.2) * D, vy: -rnd(0.3, 1.2) * D, life: now, max: rnd(700, 1200), size: rnd(2, 5) * D, rot: rnd(0, TAU), vr: 0 })
      glow(ctx, to.x, to.y, 28 * D * im * (1 - p * 0.4), color, (1 - p) * 0.45)
      for (let k = it.parts.length - 1; k >= 0; k--) { const q = it.parts[k]; q.x += q.vx + Math.sin((now + q.rot * 100) / 300) * 0.3 * D; q.y += q.vy; const e = (now - q.life) / q.max; if (e >= 1) { it.parts.splice(k, 1); continue }; glow(ctx, q.x, q.y, q.size * 2.4, color, (1 - e) * 0.85) }
      break
    }
    // ── Dulkės iš po nusileidusios kortos (game-feel fazė 2b) ───────────────
    // Piešiama `source-over` (dulkės NEŠVYTI — jos slopina šviesą, ne prideda).
    // Dalelės lekia daugiausia Į ŠONUS ir šiek tiek aukštyn, tada nusėda —
    // tai smūgio į „grindis" pėdsakas, ne sprogimas.
    case 'dustPuff': {
      ctx.globalCompositeOperation = 'source-over'
      const rLeft = it.rect?.x ?? to.x - 30 * D
      const rW = it.rect?.w ?? 60 * D
      const rH = it.rect?.h ?? 80 * D
      const rTop = it.rect?.y ?? to.y - rH / 2
      const cx = rLeft + rW / 2
      const cy = rTop + rH / 2
      const halfW = rW / 2, halfH = rH / 2
      if (!it.seeded) {
        it.seeded = true
        const n = Math.round(CARD_LANDING.dustParticles * im)
        const spd = CARD_LANDING.dustSpreadPx / 46      // 1.0 prie numatytos reikšmės
        // Korta guli PLOKŠČIAI ir nusileidžia visa plokštuma, ne atsiremia į vieną
        // briauną. Todėl dulkės išsiveržia radialiai iš VISO perimetro — visos
        // keturios briaunos vienodai. Startas tiksliai ant briaunos (spindulio ir
        // stačiakampio sankirta), greitis — į išorę pagal tą pačią kryptį.
        for (let k = 0; k < n; k++) {
          const a = (k / n) * TAU + rnd(0, TAU / n)     // tolygiai per 360° + jitter
          const dirX = Math.cos(a), dirY = Math.sin(a)
          // spindulio × stačiakampio sankirta → taškas ANT briaunos (be tarpo)
          const tx = Math.abs(dirX) > 1e-4 ? halfW / Math.abs(dirX) : Infinity
          const ty = Math.abs(dirY) > 1e-4 ? halfH / Math.abs(dirY) : Infinity
          const t = Math.min(tx, ty)
          const speed = rnd(1.3, 2.9) * D * spd
          it.parts.push({
            x: cx + dirX * t * rnd(0.94, 1.02),
            y: cy + dirY * t * rnd(0.94, 1.02),
            vx: dirX * speed,
            vy: dirY * speed * 0.82,                    // lengvas vertikalus suplojimas (gulinti plokštuma)
            life: now, max: rnd(CARD_LANDING.dustMs * 0.5, CARD_LANDING.dustMs),
            size: rnd(3, 9) * D, rot: rnd(0, TAU), vr: rnd(-0.02, 0.02),
          })
        }
        // Tankesnis pliūpsnis ties KAMPAIS — ten oras išspaudžiamas stipriausiai.
        const corners = Math.max(1, Math.round(2 * im))
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
          for (let k = 0; k < corners; k++) {
            const speed = rnd(2.0, 3.6) * D * spd
            const a = Math.atan2(sy * halfH, sx * halfW) + rnd(-0.3, 0.3)
            it.parts.push({
              x: cx + sx * halfW, y: cy + sy * halfH,
              vx: Math.cos(a) * speed, vy: Math.sin(a) * speed * 0.82,
              life: now, max: rnd(CARD_LANDING.dustMs * 0.45, CARD_LANDING.dustMs * 0.8),
              size: rnd(2.5, 6) * D, rot: rnd(0, TAU), vr: rnd(-0.03, 0.03),
            })
          }
        }
      }
      // Oro bangos žiedas — elipsė aplink VISĄ kortą, plintanti į išorę nuo perimetro
      const ringP = Math.min(1, p / 0.45)
      if (ringP < 1) {
        ctx.save()
        ctx.globalAlpha = (1 - ringP) * 0.4
        ctx.strokeStyle = color
        ctx.lineWidth = 2.5 * D * (1 - ringP)
        ctx.beginPath()
        ctx.ellipse(cx, cy, halfW * (1 + ringP * 0.95), halfH * (1 + ringP * 0.95), 0, 0, TAU)
        ctx.stroke()
        ctx.restore()
      }
      for (let k = it.parts.length - 1; k >= 0; k--) {
        const q = it.parts[k]
        q.x += q.vx
        q.y += q.vy
        q.vy += 0.012 * D                                          // vos juntamas nusėdimas
        q.vx *= 0.935                                              // dulkės greitai nurimsta
        q.vy *= 0.935
        q.rot += q.vr
        const e = (now - q.life) / q.max
        if (e >= 1) { it.parts.splice(k, 1); continue }
        const grow = 1 + e * 1.4                                   // dulkė išsipučia ir blėsta
        ctx.save()
        ctx.globalAlpha = (1 - e) * 0.34
        ctx.fillStyle = color
        ctx.translate(q.x, q.y)
        ctx.scale(1, 0.8)
        ctx.beginPath(); ctx.arc(0, 0, q.size * grow, 0, TAU); ctx.fill()
        ctx.restore()
      }
      break
    }
    // ── Žiežirbos atakos smūgio taške (game-feel fazė 2c) ───────────────────
    // Priešingai nei dulkės, šitos ŠVYTI (`lighter`) ir turi svorį: lekia į
    // visas puses, krenta, o brūkšnys piešiamas nuo praėjusios pozicijos iki
    // dabartinės — todėl greita žiežirba atrodo kaip linija, ne kaip taškas.
    case 'sparkBurst': {
      // ── Smūgis pagal žalos svorį (IMPACT_FX; game-feel fazė 10) ──────────
      // Vienas item'as, viena dalelių sistema; kas piešiama — sprendžia pakopa.
      ctx.globalCompositeOperation = 'lighter'
      const ux = dx / (Math.hypot(dx, dy) || 1), uy = dy / (Math.hypot(dx, dy) || 1)
      const S = IMPACT_FX[it.sev ?? 'HIT'] ?? IMPACT_FX.HIT
      const A = ATTACK_SPARKS
      const lite = !!it.lite
      const e = now - it.t0
      if (!it.seeded) {
        it.seeded = true
        // Keli smūgiai vienu metu (AoE / grandinė): dalelių kiekis dalinamas, kad
        // 5 taikiniai × 70 žiežirbų netaptų 350 dalelių ir kadras neužstrigtų.
        const active = it.__active ?? 1
        const cm = active > 1 ? Math.max(0.35, 1 / Math.sqrt(active)) : 1
        const n = Math.round(S.sparks * im * cm)
        for (let k = 0; k < n; k++) {
          const a = rnd(0, TAU)
          // Tolygiai per 360°, bet su polinkiu ATGAL nuo smūgio — metalas
          // atsimuša, o ne sprogsta simetriškai.
          let ex = Math.cos(a) - ux * A.backBias
          let ey = Math.sin(a) - uy * A.backBias
          const l = Math.hypot(ex, ey) || 1; ex /= l; ey /= l
          const sp = (A.speedPxPerSec / 60) * D * rnd(0.35, 1.3) * S.speedMul
          it.parts.push({ k: 's', x: from.x, y: from.y, vx: ex * sp, vy: ey * sp, life: now, max: A.lifeMs * rnd(0.55, 1.3), size: rnd(1, 2.8) * D, rot: 0, vr: 0, hot: Math.random() < A.hotChance })
        }
        const m = Math.round(S.embers * im * cm)
        for (let k = 0; k < m; k++) {
          const a = rnd(0, TAU)
          const sp = (A.speedPxPerSec / 60) * D * 0.18 * rnd(0.5, 1.5)
          it.parts.push({ k: 'e', x: from.x, y: from.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: now, max: A.lifeMs * 2.1, size: rnd(1.4, 3) * D, rot: 1, vr: 0 })
        }
        // Dūmai: ZERO — iš karto, pilki; HEAVY+ — po sprogimo (delsa), tamsūs
        const sm = Math.round(S.smoke * (lite ? 0.6 : 1) * cm)
        for (let k = 0; k < sm; k++) {
          const a = rnd(0, TAU), sp = (S.sparks ? 1.6 : 0.9) * D * rnd(0.5, 1.2)
          it.parts.push({ k: 'm', x: from.x + rnd(-8, 8) * D, y: from.y + rnd(-8, 8) * D, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 0.35 * D, life: now + (S.sparks ? 120 : 0), max: rnd(700, 1100), size: rnd(18, 34) * D, rot: 0, vr: 0 })
        }
        for (let k = 0; k < S.dust; k++) {
          const a = rnd(0, TAU), sp = (300 / 60) * D * rnd(0.3, 1)
          it.parts.push({ k: 'd', x: from.x, y: from.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: now, max: rnd(380, 620), size: rnd(1, 2.2) * D, rot: 0, vr: 0 })
        }
        if (!lite) {
          for (let k = 0; k < S.debris; k++) {
            const a = rnd(0, TAU), sp = (480 / 60) * D * rnd(0.5, 1.2)
            it.parts.push({ k: 'b', x: from.x, y: from.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2 * D, life: now, max: rnd(600, 900), size: rnd(3, 7) * D, rot: rnd(0, TAU), vr: rnd(-0.3, 0.3) })
          }
          it.rays = []
          for (let k = 0; k < S.rays; k++) it.rays.push({ a: (k / S.rays) * TAU + rnd(-0.2, 0.2), len: rnd(0.6, 1.3) })
        }
      }
      // Viso ekrano blyksnis (DEVASTATING/LETHAL) — labai trumpas, kad nevargintų
      if (S.coverAlpha > 0 && !lite) {
        const cp = e / 90
        if (cp < 1) {
          ctx.globalCompositeOperation = 'source-over'
          ctx.globalAlpha = S.coverAlpha * (1 - cp); ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); ctx.globalAlpha = 1
          ctx.globalCompositeOperation = 'lighter'
        }
      }
      // Blyksnis smūgio taške
      if (S.flash > 0) {
        const fp = e / S.flashMs
        if (fp < 1) {
          glow(ctx, from.x, from.y, 96 * D * (0.6 + S.flash * 0.5), color, (1 - fp) * 0.75 * S.flash)
          glow(ctx, from.x, from.y, 34 * D * S.flash, '#ffffff', (1 - fp) * 0.6)
        }
      }
      // Ugnies kamuolys (HEAVY+): greitai išauga, lėtai gęsta, centre baltas
      if (S.coreR > 0) {
        const cp = e / (S.flashMs * 1.6)
        if (cp < 1) {
          const grow = 1 - Math.pow(1 - Math.min(1, cp * 2.5), 3)
          const r = S.coreR * D * grow * (1 + cp * 0.35) * (lite ? 0.75 : 1)
          const a = (1 - cp) * (1 - cp)
          glow(ctx, from.x, from.y, r, color, a * 0.9)
          glow(ctx, from.x, from.y, r * 0.55, color2, a * 0.8)
          glow(ctx, from.x, from.y, r * 0.22, '#ffffff', a)
        }
      }
      // Smūgio bangos žiedas (+ vidinis, HEAVY+)
      if (S.ringR > 0) {
        const rp = e / S.ringMs
        if (rp < 1) {
          const q = 1 - Math.pow(1 - rp, 3)
          softRing(ctx, from.x, from.y, (8 + (S.ringR * im - 8) * q) * D, (3 * (1 - rp) + 0.6) * D, color2, (1 - rp) * (S.flash > 0 ? 0.6 : 0.35))
        }
        if (S.ring2) {
          const rp2 = (e - 90) / S.ringMs
          if (rp2 > 0 && rp2 < 1) {
            const q2 = 1 - Math.pow(1 - rp2, 3)
            softRing(ctx, from.x, from.y, (8 + (S.ringR * 0.7 - 8) * q2) * D, (2 * (1 - rp2) + 0.5) * D, color, (1 - rp2) * 0.5)
          }
        }
      }
      // Tamsus šoko žiedas — „oras išstumtas" (source-over, kad tamsintų)
      if (S.shock && !lite) {
        const sp = e / 600
        if (sp < 1) {
          ctx.globalCompositeOperation = 'source-over'
          const q = 1 - Math.pow(1 - sp, 2)
          softRing(ctx, from.x, from.y, (20 + 220 * q) * D, (14 * (1 - sp) + 2) * D, '#000000', (1 - sp) * 0.35)
          ctx.globalCompositeOperation = 'lighter'
        }
      }
      // Šviesos spinduliai iš smūgio taško
      if (it.rays && it.rays.length) {
        const rp = e / 260
        if (rp < 1) {
          // Be shadowBlur (canvas'e tai brangiausia operacija): du stroke'ai —
          // platus blankus (halo) + plonas ryškus (šerdis) duoda tą patį vaizdą.
          ctx.lineCap = 'round'
          const rayLen = it.rays.map((r) => S.ringR * 1.5 * r.len * D * (1 - Math.pow(1 - rp, 2)))
          for (let pass = 0; pass < 2; pass++) {
            ctx.globalAlpha = (1 - rp) * (pass === 0 ? 0.35 : 0.9)
            ctx.strokeStyle = pass === 0 ? color : color2
            ctx.lineWidth = (pass === 0 ? 14 : 4) * (1 - rp) * D + 1 * D
            ctx.beginPath()
            for (let k = 0; k < it.rays.length; k++) {
              const r = it.rays[k], L = rayLen[k]
              ctx.moveTo(from.x + Math.cos(r.a) * 10 * D, from.y + Math.sin(r.a) * 10 * D)
              ctx.lineTo(from.x + Math.cos(r.a) * L, from.y + Math.sin(r.a) * L)
            }
            ctx.stroke()
          }
          ctx.globalAlpha = 1
        }
      }
      const g = (A.gravity / 3600) * D
      for (let k = it.parts.length - 1; k >= 0; k--) {
        const q = it.parts[k]
        if (now < q.life) continue                                 // dūmai po sprogimo — delsa
        const pe = (now - q.life) / q.max
        if (pe >= 1) { it.parts.splice(k, 1); continue }
        const ox = q.x, oy = q.y
        q.x += q.vx; q.y += q.vy
        const a = (1 - pe) * (1 - pe)
        switch (q.k) {
          case 'e':
            q.vy += g * 0.25; q.vx *= 0.985; q.vy *= 0.985
            glowFast(ctx, q.x, q.y, q.size * 5, color, a * 0.85)
            break
          case 'd':
            q.vy += g * 0.5; q.vx *= 0.97; q.vy *= 0.97
            ctx.globalCompositeOperation = 'source-over'
            ctx.globalAlpha = a * 0.7; ctx.fillStyle = '#b9b6c4'
            ctx.beginPath(); ctx.arc(q.x, q.y, q.size, 0, TAU); ctx.fill()
            ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter'
            break
          case 'm': {
            q.vx *= 0.97; q.vy *= 0.97; q.vy -= 0.02 * D
            ctx.globalCompositeOperation = 'source-over'
            glowFast(ctx, q.x, q.y, q.size * (0.6 + pe * 1.1), `rgb(${S.smokeRgb})`, (1 - pe) * 0.55)
            ctx.globalCompositeOperation = 'lighter'
            break
          }
          case 'b':
            q.vy += g * 1.2; q.vx *= 0.99; q.rot += q.vr
            ctx.globalCompositeOperation = 'source-over'
            ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.rot)
            ctx.globalAlpha = Math.min(1, a * 1.5); ctx.fillStyle = '#2a1c14'
            ctx.fillRect(-q.size / 2, -q.size / 3, q.size, q.size * 0.66)
            ctx.fillStyle = color; ctx.globalAlpha = a * 0.9
            ctx.fillRect(-q.size / 2, -q.size / 3, q.size * 0.5, q.size * 0.3)
            ctx.restore(); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'lighter'
            break
          default:                                                   // 's' — streak žiežirba
            q.vy += g; q.vx *= 0.985; q.vy *= 0.985
            ctx.strokeStyle = q.hot ? color2 : color
            ctx.globalAlpha = a
            ctx.lineWidth = q.size * (0.4 + a * 0.9); ctx.lineCap = 'round'
            ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(q.x, q.y); ctx.stroke()
            ctx.globalAlpha = 1
            if (q.hot) glowFast(ctx, q.x, q.y, q.size * 1.6 * a, '#ffffff', a * 0.9)
        }
      }
      break
    }
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
}

function drawRune(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number, now: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(now / 700)
  ctx.strokeStyle = color; ctx.globalAlpha = a * 0.9; ctx.lineWidth = 2.4
  ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke()
  ctx.beginPath(); for (let k = 0; k < 5; k++) { const a1 = k / 5 * TAU - Math.PI / 2, a2 = (k + 2) / 5 * TAU - Math.PI / 2; ctx.moveTo(Math.cos(a1) * r, Math.sin(a1) * r); ctx.lineTo(Math.cos(a2) * r, Math.sin(a2) * r) } ctx.stroke()
  ctx.restore(); ctx.globalAlpha = 1
}
function drawHex(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number, now: number) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(now / 2000)
  ctx.strokeStyle = color; ctx.globalAlpha = a * 0.9; ctx.lineWidth = 3
  ctx.beginPath(); for (let k = 0; k <= 6; k++) { const an = k / 6 * TAU; const fx = Math.cos(an) * r, fy = Math.sin(an) * r; if (k === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy) } ctx.stroke()
  ctx.globalAlpha = a * 0.18; ctx.fillStyle = color; ctx.fill(); ctx.restore(); ctx.globalAlpha = 1
}

const CSS = `
.rvn-cursed{animation:rvnCursed 2.4s ease}
/* Atakos įkrovimas: tempiant taikinį nuo padaro – auganti aura + vibracija (translate/rotate – atskiros savybės, nesikerta su framer transform) */
.rvn-charging{--rvn-p:0;z-index:5;box-shadow:0 0 0 1px rgba(255,190,90,calc(.9*var(--rvn-p))),0 0 calc(34px*var(--rvn-p)) calc(4px*var(--rvn-p)) rgba(255,150,60,calc(.65*var(--rvn-p)))!important;filter:brightness(calc(1 + .22*var(--rvn-p))) saturate(calc(1 + .25*var(--rvn-p)))}
.rvn-charging::after{content:"";position:absolute;inset:-8px;border-radius:12px;pointer-events:none;opacity:var(--rvn-p);background:radial-gradient(circle,rgba(242,196,90,0) 30%,rgba(242,196,90,.28) 60%,rgba(255,120,60,0) 76%);filter:blur(6px)}
.rvn-charge-spark{position:absolute;width:4px;height:4px;border-radius:50%;background:#ffd27a;box-shadow:0 0 6px #ffb347;pointer-events:none;z-index:6;animation:rvnChargeSpark .7s ease-out forwards}
@keyframes rvnChargeSpark{to{transform:translate(var(--dx),var(--dy)) scale(0);opacity:0}}
/* Avataro nuotaikos: veidas keičiasi crossfade (img opacity), o čia – purtymas/„punch", tonas ir žemo HP pulsas */
.rvn-av-zoom{transform-origin:50% 45%}
.rvn-av-tint{position:absolute;inset:0;pointer-events:none;opacity:0;mix-blend-mode:screen}
.rvn-avmood-dmg .rvn-av-zoom,.rvn-avmood-bigdmg .rvn-av-zoom{animation:rvnAvShake .55s cubic-bezier(.36,.07,.19,.97)}
.rvn-avmood-dmg .rvn-av-tint,.rvn-avmood-bigdmg .rvn-av-tint{background:radial-gradient(circle,rgba(255,60,60,0) 30%,rgba(255,40,40,.8) 100%);animation:rvnAvTint .7s ease-out}
.rvn-avmood-bigdmg .rvn-av-zoom{animation-duration:.75s}
@keyframes rvnAvShake{10%,90%{transform:translate(-2px,1px)}20%,80%{transform:translate(4px,-2px)}30%,50%,70%{transform:translate(-6px,2px) rotate(-1.5deg)}40%,60%{transform:translate(6px,-1px) rotate(1.5deg)}}
@keyframes rvnAvTint{0%{opacity:0}20%{opacity:1}100%{opacity:0}}
.rvn-avmood-cast .rvn-av-zoom,.rvn-avmood-win .rvn-av-zoom{animation:rvnAvPunch .5s cubic-bezier(.2,1.4,.4,1)}
.rvn-avmood-cast .rvn-av-tint{background:radial-gradient(circle,rgba(139,92,246,.6),rgba(139,92,246,0) 70%);animation:rvnAvTint 1s ease-out}
.rvn-avmood-win .rvn-av-tint{background:radial-gradient(circle,rgba(242,196,90,.5),rgba(242,196,90,0) 70%);animation:rvnAvTint 1.1s ease-out}
@keyframes rvnAvPunch{40%{transform:scale(1.1)}100%{transform:scale(1)}}
.rvn-avmood-attack .rvn-av-zoom{animation:rvnAvLunge .5s cubic-bezier(.2,1.2,.4,1)}
.rvn-avmood-attack .rvn-av-tint{background:radial-gradient(circle,rgba(255,150,50,0) 35%,rgba(255,120,40,.65) 100%);animation:rvnAvTint .9s ease-out}
@keyframes rvnAvLunge{30%{transform:translate(0,-5px) scale(1.12)}100%{transform:none}}
.rvn-avmood-loss .rvn-av-zoom{animation:rvnAvGloom 1.6s ease}
.rvn-avmood-loss .rvn-av-tint{background:linear-gradient(180deg,rgba(40,60,120,0),rgba(40,60,120,.6));animation:rvnAvTint 1.6s ease}
@keyframes rvnAvGloom{20%,80%{filter:saturate(.35) brightness(.75)}100%{filter:none}}
.rvn-avmood-cast::after{content:"";position:absolute;left:12%;top:8%;width:76%;height:66%;border-radius:50%;pointer-events:none;z-index:3;background:conic-gradient(from 0deg,rgba(139,92,246,0),rgba(167,139,250,.95),rgba(139,92,246,0) 40%,rgba(96,165,250,.85) 70%,rgba(139,92,246,0));-webkit-mask:radial-gradient(circle,transparent 60%,#000 64%,#000 74%,transparent 78%);mask:radial-gradient(circle,transparent 60%,#000 64%,#000 74%,transparent 78%);animation:rvnAvSpin 1.1s linear,rvnAvRing 1.1s ease-out forwards}
@keyframes rvnAvSpin{to{transform:rotate(360deg)}}
@keyframes rvnAvRing{0%{opacity:0}20%{opacity:1}100%{opacity:0}}
.rvn-av-lowhp:not(.rvn-avmood){animation:rvnAvHeart 1.1s ease-in-out infinite}
@keyframes rvnAvHeart{0%,100%{filter:drop-shadow(0 0 10px rgba(255,60,60,.45))}50%{filter:drop-shadow(0 0 22px rgba(255,60,60,.95))}}
/* Reakcijos skrydis: nusileidimo žiedas + dulkės */
.rvn-react-ring{position:fixed;border-radius:50%;border:2px solid #F2C45A;pointer-events:none;z-index:131;transform:translate(-50%,-50%) scale(.3);animation:rvnReactRing .6s ease-out forwards}
@keyframes rvnReactRing{from{transform:translate(-50%,-50%) scale(.3);opacity:.9}to{transform:translate(-50%,-50%) scale(1.6);opacity:0}}
.rvn-react-dust{position:fixed;width:5px;height:5px;border-radius:50%;background:#F2C45A;box-shadow:0 0 6px #F2C45A;pointer-events:none;z-index:131;animation:rvnReactDust .55s ease-out forwards}
@keyframes rvnReactDust{to{transform:translate(var(--dx),var(--dy)) scale(0);opacity:0}}
.rvn-react-trail{position:fixed;width:10px;height:10px;border-radius:50%;background:radial-gradient(circle,rgba(242,196,90,.9),rgba(242,196,90,0) 70%);pointer-events:none;z-index:130;animation:rvnReactTrail .5s ease-out forwards}
@keyframes rvnReactTrail{to{transform:scale(.2);opacity:0}}
.rvn-react-slot-target{box-shadow:0 0 0 1px rgba(242,196,90,.4),0 0 22px rgba(242,196,90,.45)!important;border-color:#F2C45A!important;animation:rvnSlotPulse .9s ease-in-out infinite}
@keyframes rvnSlotPulse{50%{box-shadow:0 0 0 2px rgba(242,196,90,.6),0 0 32px rgba(242,196,90,.6)}}
@keyframes rvnCursed{0%{filter:none}20%,72%{filter:brightness(.45) saturate(.4) sepia(.5) hue-rotate(230deg)}100%{filter:none}}

.rvn-fnum { position: absolute; transform: translate(-50%,-50%); font-weight: 800; font-family: Cinzel, Georgia, serif; pointer-events: none; animation: rvnFnum 1.1s cubic-bezier(.2,.8,.2,1) forwards; }
@keyframes hpvCrit { 0%,100%{ box-shadow: 0 0 6px rgba(239,68,68,0.45); } 50%{ box-shadow: 0 0 14px rgba(239,68,68,0.95); } }
.hpv2 { position:absolute; inset:0; background: rgba(16,12,24,0.5); overflow:hidden; }
.hpv2-liquid { position:absolute; left:0; right:0; bottom:0; transition: height .5s cubic-bezier(.3,.8,.3,1), background .5s ease; }
/* HP ghost sluoksnis (game-feel fazė 6): prarasta dalis lieka raudona, tada susitraukia. */
.hpv2-ghost { position:absolute; left:0; right:0; bottom:0; background: linear-gradient(180deg, rgba(239,68,68,0.92), rgba(153,27,27,0.85)); transition: height 200ms ease-in; }
@media (prefers-reduced-motion: reduce){ .hpv2-ghost { transition:none; } }
.hpv2-wave { position:absolute; left:50%; top:-21px; width:280%; height:46px; transform:translateX(-50%); border-radius:42% 46% 43% 45%; opacity:.85; animation: hpvSpin 4.5s linear infinite; }
.hpv2-wave2 { top:-18px; height:42px; opacity:.5; animation-duration: 7s; animation-direction: reverse; }
@keyframes hpvSpin { from{ transform:translateX(-50%) rotate(0deg); } to{ transform:translateX(-50%) rotate(360deg); } }
.hpv2-bub { position:absolute; bottom:4px; width:4px; height:4px; border-radius:50%; background:rgba(255,255,255,0.55); animation: hpvBub linear infinite; }
@keyframes hpvBub { 0%{ transform:translateY(0) scale(.5); opacity:0; } 20%{ opacity:.8; } 100%{ transform:translateY(-46px) scale(1); opacity:0; } }
.hpv2-glass { position:absolute; inset:0; pointer-events:none; background:linear-gradient(125deg, rgba(255,255,255,0.24) 0%, rgba(255,255,255,0.05) 30%, transparent 52%, rgba(0,0,0,0.34) 100%); }
.hpv2-shine { position:absolute; top:14px; left:8px; width:4px; height:52%; border-radius:3px; pointer-events:none; background:linear-gradient(180deg, rgba(255,255,255,0.55), transparent); }
@media (prefers-reduced-motion: reduce){ .hpv2-wave, .hpv2-bub { animation:none !important; } }
/* ── Smūgio kadras (game-feel fazė 5) ────────────────────────────────────────
   Naudojam NEPRIKLAUSOMAS scale/filter savybes, o ne transform — padarų
   plytelės yra framer-motion valdomos ir transform ant jų jau užimtas. */
@keyframes rvnImpactPunch {
  0%   { scale: 1; }
  22%  { scale: 0.94; }
  55%  { scale: 1.03; }
  100% { scale: 1; }
}
@keyframes rvnImpactFlash {
  0%   { filter: none; }
  18%  { filter: brightness(2.1) saturate(0.6); }
  100% { filter: none; }
}
.rvn-impact-punch { animation: rvnImpactPunch 220ms cubic-bezier(.2,.9,.3,1.2); }
.rvn-impact-flash { animation: rvnImpactFlash 120ms ease-out; }
/* ── Kortos nusileidimas: squash & stretch (game-feel fazė 2b) ──────────────
   Nepriklausoma scale savybe (ne transform) - plytele yra framer-motion valdoma. */
@keyframes rvnCardLand {
  0%   { scale: 1 1; }
  28%  { scale: 1.05 0.95; }
  60%  { scale: 0.98 1.01; }
  100% { scale: 1 1; }
}
/* transform-origin: CENTER - korta guli plokscia ir nusileidzia visa plokstuma,
   ne atsiremia i apatine briauna. Prispaudimas eina is visu pusiu vienodai. */
.rvn-card-land { animation: rvnCardLand 260ms cubic-bezier(.2,.9,.3,1.2); transform-origin: center; }
@media (prefers-reduced-motion: reduce){ .rvn-card-land { animation: none !important; } }
/* Kritinis žalos skaičius — papildomas „smūgio" akcentas. */
@keyframes rvnFnumCrit {
  0%   { letter-spacing: 0.14em; }
  25%  { letter-spacing: 0em; }
  100% { letter-spacing: 0.02em; }
}
.rvn-fnum-crit { animation: rvnFnum 1.1s cubic-bezier(.2,.8,.2,1) forwards, rvnFnumCrit 420ms ease-out; -webkit-text-stroke: 1px rgba(255,255,255,0.55); }
/* ── Ėjimo pradžios ritualas (game-feel fazė 10) ───────────────────────────── */
@keyframes rvnTurnGold {
  0%   { scale: 1; filter: none; }
  30%  { scale: 1.12; filter: drop-shadow(0 0 10px rgba(240,180,41,0.95)); }
  100% { scale: 1; filter: none; }
}
@keyframes rvnTurnReady {
  0%, 100% { filter: none; }
  45%      { filter: drop-shadow(0 0 8px rgba(74,222,128,0.65)); }
}
.rvn-turn-gold  { animation: rvnTurnGold 480ms cubic-bezier(.2,.9,.3,1.2); }
.rvn-turn-ready { animation: rvnTurnReady 520ms ease-in-out; }
@media (prefers-reduced-motion: reduce){ .rvn-turn-gold, .rvn-turn-ready { animation: none !important; } }
@media (prefers-reduced-motion: reduce){
  .rvn-impact-punch, .rvn-impact-flash, .rvn-fnum-crit { animation: none !important; }
}

@keyframes rvnFnum { 0%{opacity:0; transform:translate(-50%,-30%) scale(0.4)} 18%{opacity:1; transform:translate(-50%,-55%) scale(1.25)} 32%{transform:translate(-50%,-58%) scale(1)} 100%{opacity:0; transform:translate(-50%,-150%) scale(1)} }
[data-fx-root].rvn-shake-soft { animation: rvnShakeSoft 0.36s ease-in-out; }
[data-fx-root].rvn-shake-hard { animation: rvnShakeHard 0.48s ease-in-out; }
@keyframes rvnShakeSoft { 0%,100%{transform:translate(0,0)} 25%{transform:translate(-3px,2px)} 50%{transform:translate(3px,-2px)} 75%{transform:translate(-2px,1px)} }
@keyframes rvnShakeHard { 0%,100%{transform:translate(0,0)} 12%{transform:translate(-7px,4px)} 28%{transform:translate(6px,-5px)} 44%{transform:translate(-5px,-3px)} 60%{transform:translate(5px,4px)} 76%{transform:translate(-3px,2px)} }
.rvn-hit, .rvn-hit-soft, .rvn-hit-hard { animation: rvnHit 0.42s ease-in-out; }
.rvn-hit-soft { animation-name: rvnHitSoft; }
.rvn-hit-hard { animation-name: rvnHitHard; }
@keyframes rvnHitSoft { 0%,100%{transform:translate(0,0)} 30%{transform:translate(-3px,0)} 60%{transform:translate(2px,0)} }
@keyframes rvnHit { 0%,100%{transform:translate(0,0) rotate(0)} 20%{transform:translate(-5px,1px) rotate(-2deg)} 45%{transform:translate(4px,-1px) rotate(2deg)} 70%{transform:translate(-3px,0) rotate(-1deg)} }
[class~="rvn-doom"] { animation: rvnDoom 0.42s ease-in-out infinite alternate; }
@keyframes rvnDoom { from { filter: drop-shadow(0 0 4px rgba(255,60,60,0.5)); } to { filter: drop-shadow(0 0 13px rgba(255,40,40,0.95)) brightness(1.12); } }
@keyframes rvnHitHard { 0%,100%{transform:translate(0,0) rotate(0)} 15%{transform:translate(-8px,2px) rotate(-3deg)} 40%{transform:translate(7px,-2px) rotate(3deg)} 65%{transform:translate(-5px,1px) rotate(-2deg)} 85%{transform:translate(3px,0) rotate(1deg)} }
/* Atakos šuolis (fazė 2c) valdomas iš JS per rAF — CSS keyframe'ų nebėra, nes
   tempimas ir blur skaičiuojami iš TIKRO greičio kadre. Čia lieka tik judesio
   sluoksnio ir pėdsako stilius.
   isolation: isolate yra būtinas: šmėklos turi z-index -1, kad liktų UŽ kortos,
   bet be atskiro stacking context'o jos nukristų už viso lauko fono. */
[data-lunge] { position: relative; transform-origin: 50% 50%; isolation: isolate; }
.rvn-lunge-ghost {
  position: absolute; inset: 0; z-index: -1; pointer-events: none; border-radius: 10px;
  background: linear-gradient(160deg, rgba(30,22,44,0.9), rgba(18,13,27,0.9));
  border: 1px solid rgba(240,180,41,0.5);
  box-shadow: 0 0 14px rgba(240,180,41,0.22);
  filter: blur(1.5px); opacity: 0; will-change: transform, opacity;
}
@media (prefers-reduced-motion: reduce) { .rvn-lunge-ghost { display: none; } }
`
