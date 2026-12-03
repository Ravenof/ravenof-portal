'use client'
// ════════════════════════════════════════════════════════════════════════════
// Valdiklio sluoksnis visam /digital.
//
//   MENIU   – erdvinė navigacija per visus pasiekiamus elementus (viršutinis sluoksnis nustatomas
//             hit-testu, todėl langai „užrakina" fokusą patys), fokuso grąžinimas uždarius langą,
//             LB/RB – skiltys / skirtukai, LT/RT – puslapio slinkimas, dešinė svirtis – tolygus slinkimas.
//   KOVA    – per battleBridge kviečiami TIE PATYS veiksmai kaip pele (žaisti kortą, pulti, taikinys,
//             baigti ėjimą…); taikinio režime fokusas vaikšto tik per teisėtus taikinius.
//   UŽUOMINOS – juosta apačioje + ženkliukai ant mygtukų, pagal valdiklį (Xbox / PlayStation) ir
//             pagal tai, ką REALIAI galima daryti šią akimirką.
//
// Ekranai gali deklaruoti savo mygtukus: data-gp-key="x|y|lt|rt|start|select|l3|r3" (+ data-gp-label),
// data-gp-default (pradinis fokusas), data-gp-back / data-gp-close (B), data-gp-nav (LB/RB skiltys),
// data-gp-tab (LB/RB skirtukai), data-gp (padaryti fokusuojamu), data-gp-ignore (nelįsti).
// ════════════════════════════════════════════════════════════════════════════
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { useT } from '@/lib/i18n/react'
import { getPadScroll, getPadState, isPadDir, onPadPress, padRumble, startGamepad, subscribePad, type PadBtn, type PadDir } from '@/lib/gamepad/core'
import { getPadBattle, type PadBattleApi, type PadBattleState } from '@/lib/gamepad/battleBridge'
import { pickInDirection, type Box } from '@/lib/gamepad/spatial'
import {
  boxOf, candidates, centerOf, hitPoint, hitVisible, hover, inOverlay, isBackLike, isBattleEl, isClipped, isCloseLike,
  keyedElements, labelOf, mainScroller, reveal, scrollParent, stepRange, stepSelect,
} from './dom'
import { PadGlyph } from './PadGlyph'

type Hint = { btns: PadBtn[]; label: string }
type Badge = { btn: PadBtn; x: number; y: number }
type Battle = { api: PadBattleApi; st: PadBattleState }
type Lost = 'gone' | 'covered' | 'off'

const TARGET_SELECTS = ['attacker', 'battlecry', 'champ', 'spell', 'spellMulti', 'lastwish']

const battleKey = (el: HTMLElement): string => {
  const d = el.dataset
  return d.handUid ? `hand:${d.handUid}` : d.unitUid ? `unit:${d.unitUid}` : d.artifactUid ? `artifact:${d.artifactUid}` : d.player ? `player:${d.player}` : ''
}
const keyId = (k: string) => k.slice(k.indexOf(':') + 1)
/** Kovos elementas pagal raktą (React gali elementą permontuoti – fokusas laikomas pagal raktą, ne pagal DOM mazgą). */
const byKey = (k: string): HTMLElement | null => {
  const id = CSS.escape(keyId(k))
  const sel = k.startsWith('hand:') ? `[data-hand-uid="${id}"]` : k.startsWith('unit:') ? `[data-unit-uid="${id}"]` : k.startsWith('artifact:') ? `[data-artifact-uid="${id}"]` : k.startsWith('player:') ? `[data-player="${id}"]` : ''
  if (!sel) return null
  const all = Array.from(document.querySelectorAll<HTMLElement>(sel))
  return all.find((e) => !!hitPoint(e)) ?? all[0] ?? null
}
const dist = (a: Box, b: Box) => Math.hypot(a.x + a.w / 2 - (b.x + b.w / 2), a.y + a.h / 2 - (b.y + b.h / 2))
const nearest = (list: HTMLElement[], to: Box | null, max = Infinity): HTMLElement | null => {
  if (!to) return list[0] ?? null
  let win: HTMLElement | null = null, best = max
  for (const el of list) { const d = dist(boxOf(el), to); if (d < best) { best = d; win = el } }
  return win
}
// ── Kovos zonos (eilės): ranka → savi padarai → priešo padarai → priešo herbas ──
type Zone = 'hand' | 'mine' | 'foe' | 'foeHero'
const ZONES: Zone[] = ['hand', 'mine', 'foe', 'foeHero']
const zoneOf = (el: HTMLElement, api: PadBattleApi): Zone | null => {
  const k = battleKey(el)
  if (k.startsWith('hand:')) return 'hand'
  if (k.startsWith('unit:')) return api.sideOf(keyId(k)) === 'you' ? 'mine' : 'foe'
  return k === 'player:ai' ? 'foeHero' : null
}
const cx = (el: Element) => centerOf(el).x
const byX = (p: HTMLElement, q: HTMLElement) => cx(p) - cx(q)
const nearestX = (list: HTMLElement[], from: Box | null): HTMLElement | null => {
  if (!from) return list[Math.floor((list.length - 1) / 2)] ?? null
  const fx = from.x + from.w / 2
  return [...list].sort((p, q) => Math.abs(cx(p) - fx) - Math.abs(cx(q) - fx))[0] ?? null
}
const sendKey = (k: string) => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true })) }
const isTextInput = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && !['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'file', 'color'].includes(el.type))
const discardBtn = () => Array.from(document.querySelectorAll<HTMLElement>('[data-pad-discard]')).find((e) => !!hitPoint(e)) ?? null
const isTab = (e: HTMLElement) => e.getAttribute('role') === 'tab' || e.hasAttribute('data-gp-tab')

/** Kovos lenta „gyva" (jos nedengia pilno ekrano scena, peržiūra ar pabaigos langas). */
const boardLive = () => Array.from(document.querySelectorAll('[data-player], [data-tut="end-turn"]')).some((e) => !!hitPoint(e))
const battle = (): Battle | null => {
  const api = getPadBattle()
  if (!api || !boardLive()) return null
  try { return { api, st: api.state() } } catch { return null }
}

/** Taikinio / pasirinkimo režime – tik tie kovos elementai, kuriuos žaidimas realiai priims. */
const allow = (b: Battle | null) => (el: HTMLElement): boolean => {
  if (!b || !b.st.select || !isBattleEl(el)) return true
  const k = battleKey(el)
  const mineUnit = k.startsWith('unit:') && b.api.sideOf(keyId(k)) === 'you'
  switch (b.st.select) {
    case 'discard': return k.startsWith('hand:')
    case 'sacrifice': return k.startsWith('hand:') || mineUnit
    case 'attacker': return b.st.targets.includes(k) || k.startsWith('hand:') || mineUnit
    default: return b.st.targets.includes(k)
  }
}

export function GamepadLayer() {
  const t = useT()
  const tRef = useRef(t)
  const pathname = usePathname()
  const pad = useSyncExternalStore(subscribePad, getPadState, getPadState)

  const cur = useRef<HTMLElement | null>(null)
  const curKey = useRef('')                          // kovos elemento raktas (hand:/unit:/…), jei fokusas kovoje
  const openers = useRef<HTMLElement[]>([])          // elementai, nuo kurių atsidarė viršutiniai sluoksniai
  const lastBox = useRef<Box | null>(null)
  const lastSel = useRef<string>('')
  const selOrigin = useRef<HTMLElement | null>(null)
  const exitRef = useRef(false)

  const [ring, setRing] = useState<Box | null>(null)
  const [pulse, setPulse] = useState(0)
  const [bump, setBump] = useState<{ dir: PadDir; n: number } | null>(null)
  const [hints, setHints] = useState<Hint[]>([])
  const [note, setNote] = useState('')
  const [badges, setBadges] = useState<Badge[]>([])
  const [exitOpen, setExitOpen] = useState(false)
  const [toast, setToast] = useState(false)

  useEffect(() => { tRef.current = t }, [t])
  useEffect(() => { exitRef.current = exitOpen }, [exitOpen])
  useEffect(() => { startGamepad() }, [])
  useEffect(() => { openers.current = []; lastBox.current = null }, [pathname])
  // „Valdiklis prijungtas" pranešimas
  useEffect(() => {
    if (!pad.connected) return
    setToast(true)
    const id = window.setTimeout(() => setToast(false), 3200)
    return () => window.clearTimeout(id)
  }, [pad.connected])

  useEffect(() => {
    const zoneMem: Partial<Record<Zone, string>> = {}   // paskutinė fokusuota korta kiekvienoje eilėje
    const setFocus = (el: HTMLElement | null, scroll = true) => {
      const prev = cur.current
      if (prev === el) return
      if (prev) hover(prev, false)
      cur.current = el
      curKey.current = el && isBattleEl(el) ? battleKey(el) : ''
      if (!el) return
      if (scroll && !isBattleEl(el)) reveal(el)
      lastBox.current = boxOf(el)
      if (isBattleEl(el)) { const api = getPadBattle(); const z = api ? zoneOf(el, api) : null; if (z) zoneMem[z] = battleKey(el) }
      hover(el, true)
    }

    const first = (b: Battle | null): HTMLElement | null => {
      const list = candidates(allow(b))
      if (!list.length) return null
      const def = list.find((e) => e.hasAttribute('data-gp-default'))
      if (def) return def
      if (b) {
        if (b.st.select && TARGET_SELECTS.includes(b.st.select)) {
          const tg = list.filter((e) => isBattleEl(e) && b.st.targets.includes(battleKey(e)))
          if (tg.length) return nearest(tg, lastBox.current)
        }
        const hand = list.filter((e) => !!e.dataset.handUid).sort((x, y) => centerOf(x).x - centerOf(y).x)
        if (hand.length) return hand.find((e) => b.st.playable.includes(keyId(battleKey(e)))) ?? hand[Math.floor((hand.length - 1) / 2)]
        const et = list.find((e) => e.matches('[data-tut="end-turn"]'))
        if (et) return et
      }
      const main = list.filter((e) => !e.closest('[data-gp-nav]') && !isCloseLike(e))
      const pool = main.length ? main : list
      const anchor: Box = { x: window.innerWidth * 0.4, y: window.innerHeight * 0.4, w: 0, h: 0 }
      return nearest(pool, anchor)
    }

    /** Fokusas prarastas: elementas dingo / jį uždengė naujas sluoksnis / jis nuslinko už ekrano. */
    const lost = (kind: Lost) => {
      const old = cur.current
      const oldKey = curKey.current
      if (old) hover(old, false)
      cur.current = null; curKey.current = ''
      const b = battle()
      let next: HTMLElement | null = null
      // Kovoje dingus rankos kortai (sužaista) – lieki RANKOJE: artimiausia korta pagal x, ne artimiausias bet kas.
      if (b && oldKey.startsWith('hand:') && lastBox.current) {
        const lx = lastBox.current.x + lastBox.current.w / 2
        const hand = candidates(allow(b)).filter((e) => !!e.dataset.handUid)
        hand.sort((p, q) => Math.abs(centerOf(p).x - lx) - Math.abs(centerOf(q).x - lx))
        next = hand[0] ?? null
      }
      if (next) { setFocus(next, false); return }
      if (kind === 'covered' && old) { openers.current.push(old); if (openers.current.length > 8) openers.current.shift() }
      if (kind === 'gone') {
        // Langas užsidarė → grįžtam ant elemento, nuo kurio jis buvo atidarytas.
        while (openers.current.length) {
          const o = openers.current.pop()!
          if (hitVisible(o)) { next = o; break }
          if (o.isConnected) { openers.current.push(o); break }
        }
      }
      if (!next && kind !== 'covered' && lastBox.current) next = nearest(candidates(allow(b)), lastBox.current, kind === 'off' ? Infinity : 280)
      setFocus(next ?? first(b), false)
    }

    /**
     * Kovos elementas permontuotas (pvz. užvedus rankos kortą ji pakyla / persipiešia) → tyliai
     * persirišam prie naujo mazgo pagal raktą. Be šito fokusas šokinėdavo tarp rankos ir lentos.
     */
    const rebind = (): boolean => {
      const k = curKey.current
      if (!k) return false
      const re = byKey(k)
      if (!re) return false
      cur.current = re; lastBox.current = boxOf(re)
      return true
    }
    /** Kol lenta gyva, kovos elemento fokuso nenumetam vien dėl hit-testo (pakilusi / iš dalies už ekrano korta). */
    const sticky = (el: HTMLElement) => isBattleEl(el) && boardLive()

    /** Patikrina dabartinį fokusą; jei reikia – parenka naują. Grąžina true, jei fokusas pasikeitė. */
    const ensure = (): boolean => {
      const el = cur.current
      if (!el) { setFocus(first(battle()), false); return true }
      if (!el.isConnected) { if (rebind()) return false; lost('gone'); return true }
      if (!hitPoint(el)) { if (sticky(el)) return false; lost(isClipped(el) ? 'off' : 'covered'); return true }
      return false
    }

    const edge = (dir: PadDir) => setBump((p) => ({ dir, n: (p?.n ?? 0) + 1 }))

    const zoneList = (b: Battle, z: Zone, all?: HTMLElement[]) =>
      (all ?? candidates(allow(b))).filter((e) => isBattleEl(e) && zoneOf(e, b.api) === z).sort(byX)
    /** Įeina į eilę: ant paskutinės ten fokusuotos kortos, kitaip – ant artimiausios pagal x. */
    const enterZone = (b: Battle, z: Zone, from: Box | null, all?: HTMLElement[]): boolean => {
      const row = zoneList(b, z, all)
      if (!row.length) return false
      const mem = zoneMem[z]
      setFocus((mem ? row.find((e) => battleKey(e) === mem) : null) ?? nearestX(row, from))
      return true
    }
    const targetsOf = (b: Battle, all?: HTMLElement[]) =>
      (all ?? candidates(allow(b))).filter((e) => isBattleEl(e) && b.st.targets.includes(battleKey(e))).sort((p, q) => byX(p, q) || centerOf(p).y - centerOf(q).y)
    const cycle = (list: HTMLElement[], el: HTMLElement, d: 1 | -1) => {
      const i = list.indexOf(el)
      const nx = list[((i < 0 ? (d > 0 ? -1 : 0) : i) + d + list.length) % list.length]
      if (nx) setFocus(nx)
    }

    /**
     * Kovos navigacija EILĖMIS (ne laisvu žymekliu): ←→ – per eilės kortas (ranka sukasi ratu),
     * ↑↓ – tarp eilių, grįžtant ant tos kortos, kurioje toje eilėje buvai. Taikinio režime ←→ tiesiog
     * perjungia teisėtus taikinius. Grąžina false → krentam į bendrą erdvinę navigaciją (šoniniai skydeliai).
     */
    const battleMove = (dir: PadDir, el: HTMLElement, b: Battle): boolean => {
      if (!isBattleEl(el)) return false
      const all = candidates(allow(b))
      const horiz = dir === 'left' || dir === 'right'
      const d: 1 | -1 = dir === 'right' || dir === 'up' ? 1 : -1
      if (b.st.select && TARGET_SELECTS.includes(b.st.select)) {
        const tg = targetsOf(b, all)
        if (horiz && tg.includes(el) && tg.length > 1) { cycle(tg, el, d); return true }
        if (horiz && tg.includes(el)) return true
        return false
      }
      const z = zoneOf(el, b.api)
      if (!z) return false
      if (horiz) {
        const row = zoneList(b, z, all)
        if (z === 'hand') { if (row.length > 1) cycle(row, el, d); return true }
        const nx = row[row.indexOf(el) + d]
        if (nx) { setFocus(nx); return true }
        return false
      }
      for (let zi = ZONES.indexOf(z) + d; zi >= 0 && zi < ZONES.length; zi += d) if (enterZone(b, ZONES[zi], boxOf(el), all)) return true
      return false
    }

    const move = (dir: PadDir) => {
      const ae = document.activeElement
      if (isTextInput(ae)) ae.blur()
      const el = cur.current
      if (!el) return
      const horiz = dir === 'left' || dir === 'right'
      if (el instanceof HTMLInputElement && el.type === 'range' && horiz) { stepRange(el, dir === 'right' ? 1 : -1); return }
      if (el instanceof HTMLSelectElement && horiz) { stepSelect(el, dir === 'right' ? 1 : -1); return }
      const b = battle()
      const list = candidates(allow(b)).filter((e) => e !== el)
      if (b && battleMove(dir, el, b)) return
      // Ranka – griežtai iš eilės (vėduoklėje kortos persidengia ir pasisukusios).
      if (el.dataset.handUid && horiz) {
        const hand = [el, ...list.filter((e) => !!e.dataset.handUid)].sort((x, y) => centerOf(x).x - centerOf(y).x)
        const nx = hand[hand.indexOf(el) + (dir === 'right' ? 1 : -1)]
        if (nx) { setFocus(nx); return }
      }
      const i = pickInDirection(boxOf(el), dir, list.map(boxOf))
      if (i >= 0) { setFocus(list[i]); return }
      // Nieko toje pusėje – gal reikia paslinkti sąrašą?
      const sp = isBattleEl(el) ? null : scrollParent(el, dir)
      if (!sp) { edge(dir); return }
      sp.scrollBy({ top: horiz ? 0 : (dir === 'down' ? 1 : -1) * sp.clientHeight * 0.6, left: horiz ? (dir === 'right' ? 1 : -1) * sp.clientWidth * 0.6 : 0 })
      window.setTimeout(() => {
        const e2 = cur.current
        if (!e2 || !e2.isConnected) return
        const l2 = candidates(allow(battle())).filter((e) => e !== e2)
        const j = pickInDirection(boxOf(e2), dir, l2.map(boxOf))
        if (j >= 0) setFocus(l2[j])
        else if (!hitPoint(e2)) lost('off')
      }, 170)
    }

    const activate = () => {
      // Mokymų „Toliau" – visada po ranka.
      const nx = Array.from(document.querySelectorAll<HTMLElement>('button.rvn-tut-next')).find((x) => !!hitPoint(x))
      if (nx) { nx.click(); setPulse((n) => n + 1); return }
      const el = cur.current
      if (!el) return
      setPulse((n) => n + 1)
      if (isBattleEl(el)) {
        const api = getPadBattle()
        const k = battleKey(el)
        if (api && k.startsWith('hand:')) { api.hand(keyId(k)); return }
        if (api && k.startsWith('unit:')) { api.unit(keyId(k)); return }
        el.click(); return                                   // herbas / artefaktas – paprasti mygtukai
      }
      if (isTextInput(el)) { el.focus(); return }
      if (el instanceof HTMLSelectElement) { stepSelect(el, 1); return }
      if (el instanceof HTMLInputElement && el.type === 'range') return
      el.click()
    }

    const back = () => {
      if (exitRef.current) { setExitOpen(false); return }
      const ae = document.activeElement
      if (isTextInput(ae)) { ae.blur(); return }
      const api = getPadBattle()
      const list = candidates()
      if (api) {
        // Kovoje B niekada neišeina iš kovos: uždaro peržiūrą / pasirinkimą / langą – arba nieko.
        if (api.back()) return
        const cl = list.find((e) => !isBattleEl(e) && (isCloseLike(e) || isBackLike(e)) && !e.matches('.combat-round-icon'))
        if (cl) cl.click()
        return
      }
      const over = list.filter((e) => inOverlay(e))
      const hit = over.find(isCloseLike) ?? over.find(isBackLike)
      if (hit) { hit.click(); return }
      if (over.length || document.querySelector('[role="dialog"], [aria-modal="true"]')) { sendKey('Escape'); return }
      const pageBack = list.find((e) => !e.closest('[data-gp-nav]') && isBackLike(e))
      if (pageBack) { pageBack.click(); return }
      if (window.location.pathname.replace(/\/$/, '') !== '/digital') window.history.back()
    }

    const inspect = () => {
      const api = getPadBattle()
      if (api?.state().inspect) { api.back(); return }
      const el = cur.current
      if (!el || !isBattleEl(el)) return
      const p = hitPoint(el); const c = centerOf(el)
      ;(p?.top ?? el).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: c.x, clientY: c.y, button: 2 }))
    }

    /** LB / RB: kovoje – zonos (ranka → savi → priešai → priešo herbas), meniu – skirtukai arba skiltys. */
    const shoulder = (d: 1 | -1) => {
      const b = battle()
      if (b) {
        const el = cur.current
        const from = el ? boxOf(el) : lastBox.current
        const all = candidates(allow(b))
        // Taikinio režime LB / RB – ankstesnis / kitas taikinys.
        if (b.st.select && TARGET_SELECTS.includes(b.st.select)) {
          const tg = targetsOf(b, all)
          if (tg.length) { if (el && tg.includes(el)) cycle(tg, el, d); else setFocus(nearest(tg, from)) }
          return
        }
        const z = el && isBattleEl(el) ? zoneOf(el, b.api) : null
        const idOf = (e: HTMLElement) => keyId(battleKey(e))
        const after = (pool: HTMLElement[], e: HTMLElement) => pool.find((x) => cx(x) > cx(e) + 1) ?? null
        if (d < 0) {
          // LB – RANKA. Iš kitur: grįžta ant paskutinės kortos (arba pirmos sužaidžiamos);
          // jau rankoje: šoka per kortas, kurias dabar gali sužaisti.
          const hand = zoneList(b, 'hand', all)
          if (!hand.length) { edge('down'); return }
          const play = hand.filter((e) => b.st.playable.includes(idOf(e)))
          if (z !== 'hand' || !el) {
            const mem = zoneMem.hand
            setFocus((mem ? hand.find((e) => battleKey(e) === mem) : null) ?? play[0] ?? nearestX(hand, from))
          } else {
            const pool = play.length ? play : hand
            setFocus(after(pool, el) ?? pool[0])
          }
          return
        }
        // RB – LENTA. Šoka per savus padarus, kurie dar gali pulti; kai tokių nebėra – į priešo pusę ir atgal.
        const mine = zoneList(b, 'mine', all)
        const foe = [...zoneList(b, 'foe', all), ...zoneList(b, 'foeHero', all)]
        const ready = mine.filter((e) => b.st.ready.includes(idOf(e)))
        if (z === 'mine' && el) {
          const nx = after(ready, el)
          if (nx) setFocus(nx)
          else if (foe.length) setFocus(nearestX(foe, from))
          else if (ready.length && ready[0] !== el) setFocus(ready[0])
          else edge('up')
        } else if (z === 'foe' || z === 'foeHero') {
          if (mine.length) setFocus(ready[0] ?? nearestX(mine, from))
          else enterZone(b, 'hand', from, all)
        } else {
          if (ready.length) setFocus(ready[0])
          else if (!enterZone(b, 'mine', from, all) && !enterZone(b, 'foe', from, all) && !enterZone(b, 'foeHero', from, all)) edge('up')
        }
        return
      }
      if (getPadBattle()) return
      const list = candidates()
      const pickFrom = (items: HTMLElement[], isOn: (e: HTMLElement) => boolean) => {
        const i = items.findIndex(isOn)
        const nx = items[(Math.max(i, 0) + d + items.length) % items.length]
        nx.click(); setFocus(nx, true)
      }
      const tabs = list.filter(isTab)
      if (tabs.length > 1) { pickFrom(tabs, (e) => e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-current') === 'page' || e.getAttribute('data-active') === 'true'); return }
      const nav = list.filter((e) => e.hasAttribute('data-gp-nav'))
      if (nav.length > 1) { pickFrom(nav, (e) => e.getAttribute('aria-current') === 'page'); setFocus(null) }   // fokusas – į naujos skilties turinį
    }

    const pageScroll = (d: 1 | -1) => {
      const sc = mainScroller(cur.current)
      if (sc) sc.scrollBy({ top: d * sc.clientHeight * 0.85, behavior: 'smooth' })
    }

    const press = (btn: PadBtn, _repeat: boolean, wake: boolean) => {
      // Pirmas paspaudimas po pelės / lietimo tik „pažadina" fokusą – nieko nepaspaudžia aklai.
      if (isPadDir(btn) || btn === 'a') { if (ensure() || wake) return }
      if (isPadDir(btn)) { move(btn); return }
      if (btn === 'a') { activate(); return }
      if (btn === 'b') { back(); return }
      if (exitRef.current) return
      // Ekrano deklaruoti mygtukai (data-gp-key) turi pirmenybę.
      const keyed = keyedElements().get(btn)
      if (keyed) { keyed.click(); return }
      const b = battle()
      switch (btn) {
        case 'lb': shoulder(-1); break
        case 'rb': shoulder(1); break
        case 'y': inspect(); break
        case 'x':
          if (!b) break
          if (b.st.needsConfirm) { if (b.st.canConfirm) b.api.confirm(); break }
          if (b.st.myTurn && !b.st.locked && !b.st.select) { b.api.endTurn(); padRumble(50, 0.3) }
          break
        case 'lt':
          if (b) { const dg = discardBtn(); if (dg && b.st.myTurn && !b.st.locked) dg.click() }
          else if (!getPadBattle()) pageScroll(-1)
          break
        case 'rt':
          if (b) { if (b.st.hasChampion && b.st.myTurn && !b.st.locked && !b.st.select) b.api.champion() }
          else if (!getPadBattle()) pageScroll(1)
          break
        case 'select': if (b) b.api.toggleLog(); break
        case 'r3': if (b && b.st.handToggle) b.api.toggleHand(); break
        case 'start': if (getPadBattle()) setExitOpen(true); break
      }
    }
    const offPress = onPadPress(press)

    // ── kadro ciklas: rėmelis, fokuso priežiūra, kovos režimo pokyčiai, užuominos, slinkimas ──
    let raf = 0, n = 0, strikes = 0, lastRing = '', lastHints = '', lastBadges = ''
    const T = (k: string) => tRef.current(k)

    const computeHints = () => {
      const out: Hint[] = []
      const bd: { btn: PadBtn; el: HTMLElement }[] = []
      let nt = ''
      const el = cur.current
      const add = (btns: PadBtn[], label: string) => { if (label) out.push({ btns, label }) }
      if (exitRef.current) { add(['a'], T('common.gp.select')); add(['b'], T('common.cancel')) }
      else {
        const b = battle()
        const keyed = keyedElements()
        if (b) {
          const { st, api } = b
          const k = el && isBattleEl(el) ? battleKey(el) : ''
          const mineUnit = k.startsWith('unit:') && api.sideOf(keyId(k)) === 'you'
          const free = st.myTurn && !st.locked
          if (st.inspect) add(['b'], T('common.close'))
          else if (st.select) {
            if (k) add(['a'], T(st.select === 'discard' ? 'common.gp.discard' : st.select === 'sacrifice' ? 'common.gp.sacrifice' : 'common.gp.pick'))
            else if (el) add(['a'], T('common.gp.select'))
            if (st.needsConfirm && st.canConfirm) add(['x'], T('common.gp.confirm'))
            if (TARGET_SELECTS.includes(st.select) && st.targets.length > 1) add(['lb', 'rb'], T('common.gp.nextTarget'))
            add(['b'], T('common.cancel'))
            if (k) add(['y'], T('common.gp.inspect'))
          } else {
            if (!st.myTurn) nt = T('common.gp.enemyTurn')
            if (el && !k) add(['a'], T('common.gp.select'))
            else if (free && k.startsWith('hand:')) add(['a'], T('common.gp.play'))
            else if (free && mineUnit) add(['a'], T('common.gp.act'))
            if (k) add(['y'], T('common.gp.inspect'))
            if (free) {
              const et = Array.from(document.querySelectorAll<HTMLElement>('[data-tut="end-turn"]')).find((e) => !!hitPoint(e))
              add(['x'], T('common.gp.endTurn')); if (et) bd.push({ btn: 'x', el: et })
              const dg = discardBtn()
              if (st.canDiscard && dg) { add(['lt'], T('common.gp.sell')); bd.push({ btn: 'lt', el: dg }) }
              if (st.hasChampion) add(['rt'], T('common.gp.skills'))
            }
            add(['lb'], T('common.gp.hand')); add(['rb'], T('common.gp.board'))
            if (st.handToggle) {
              add(['r3'], T(st.handExpanded ? 'common.gp.handCollapse' : 'common.gp.handExpand'))
              const ht = Array.from(document.querySelectorAll<HTMLElement>('.rvn-desk-hand-toggle')).find((e) => !!hitPoint(e))
              if (ht) bd.push({ btn: 'r3', el: ht })
            }
            add(['select'], T('common.gp.log'))
            add(['start'], T('common.gp.exit'))
          }
        } else {
          const battleOn = !!getPadBattle()
          if (el) {
            const lbl = isTextInput(el) ? T('common.gp.type')
              : (el instanceof HTMLSelectElement || (el instanceof HTMLInputElement && el.type === 'range')) ? '' : T('common.gp.select')
            if (lbl) add(['a'], lbl)
            else add(['left', 'right'], T('common.gp.change'))
          }
          // Pigios užklausos (be pilno kandidatų skenavimo) – ši funkcija kviečiama kelis kartus per sekundę.
          const vis = (sel: string) => Array.from(document.querySelectorAll<HTMLElement>(sel)).filter((e) => !e.closest('[data-gp-ignore]') && !!hitPoint(e)).length
          if (!battleOn) add(['b'], el && inOverlay(el) ? T('common.close') : T('common.back'))
          else if (getPadBattle()?.state().inspect) add(['b'], T('common.close'))
          if (!battleOn && (vis('[role="tab"], [data-gp-tab]') > 1 || vis('[data-gp-nav]') > 1)) add(['lb', 'rb'], T('common.gp.tabs'))
          if (!battleOn && !keyed.has('lt') && !keyed.has('rt') && mainScroller(el)) add(['lt', 'rt'], T('common.gp.scroll'))
        }
        for (const [btn, kel] of keyed) { add([btn], labelOf(kel)); bd.push({ btn, el: kel }) }
      }
      const hs = JSON.stringify(out) + nt
      if (hs !== lastHints) { lastHints = hs; setHints(out); setNote(nt) }
      const bl = bd.map(({ btn, el: e }) => { const r = e.getBoundingClientRect(); return { btn, x: Math.round(r.right), y: Math.round(r.top) } })
      const bs = JSON.stringify(bl)
      if (bs !== lastBadges) { lastBadges = bs; setBadges(bl) }
    }

    /** Kovos pasirinkimo režimo pokytis → fokusas pats nušoka ten, kur dabar reikia veikti. */
    const followSelect = () => {
      const b = battle()
      const sel = b?.st.select ?? ''
      if (sel === lastSel.current) return
      const was = lastSel.current
      lastSel.current = sel
      if (!b) return
      if (sel) {
        if (!was) selOrigin.current = cur.current
        const list = candidates(allow(b)).filter(isBattleEl)
        const from = cur.current ? boxOf(cur.current) : lastBox.current
        let pool: HTMLElement[] = []
        if (TARGET_SELECTS.includes(sel)) pool = list.filter((e) => b.st.targets.includes(battleKey(e)))
        else if (sel === 'sacrifice') pool = list.filter((e) => !!e.dataset.unitUid)
        else if (sel === 'discard') pool = cur.current?.dataset.handUid ? [] : list.filter((e) => !!e.dataset.handUid)
        const nx = nearest(pool, from)
        if (nx) setFocus(nx)
      } else {
        const o = selOrigin.current; selOrigin.current = null
        if (o && hitVisible(o)) setFocus(o)
      }
    }

    const loop = () => {
      raf = requestAnimationFrame(loop)
      if (!getPadState().active) return
      n++
      const el = cur.current
      if (el && !el.isConnected) { if (!rebind()) lost('gone') }
      else if (n % 10 === 0) {
        // „Uždengtas" tik po dviejų patikrų iš eilės – praskrendantis efektas ar pranešimas fokuso nenumuša.
        if (el && !hitPoint(el) && !sticky(el)) { if (++strikes >= 2) { strikes = 0; lost(isClipped(el) ? 'off' : 'covered') } }
        else { strikes = 0; if (!el && n % 30 === 0) setFocus(first(battle()), false) }
        followSelect()
      }
      if (n % 15 === 0) computeHints()
      const c = cur.current
      const r = c ? boxOf(c) : null
      if (r) lastBox.current = r
      const key = r ? `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.w)},${Math.round(r.h)}` : ''
      if (key !== lastRing) { lastRing = key; setRing(r) }
      const sc = getPadScroll()
      if (sc.x || sc.y) {
        const base = c ?? document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2)
        const p = scrollParent(base, Math.abs(sc.y) >= Math.abs(sc.x) ? (sc.y > 0 ? 'down' : 'up') : (sc.x > 0 ? 'right' : 'left')) ?? (sc.y ? mainScroller(base) : null)
        if (p) p.scrollBy(sc.x * 20, sc.y * 20)
      }
    }
    raf = requestAnimationFrame(loop)
    // Perėjus prie pelės – nuimam imituotą užvedimą (kad neliktų kabanti kortos peržiūra).
    const offState = subscribePad(() => { if (!getPadState().active && cur.current) hover(cur.current, false) })
    return () => { cancelAnimationFrame(raf); offPress(); offState() }
  }, [])

  if (!pad.connected) return null
  const show = pad.active
  const G = (btn: PadBtn, size = 18) => <PadGlyph key={btn} btn={btn} type={pad.type} size={size} />
  const bumpShift = bump ? { left: [-5, 0], right: [5, 0], up: [0, -5], down: [0, 5] }[bump.dir] : [0, 0]
  const bumpVars = { '--bx': `${bumpShift[0]}px`, '--by': `${bumpShift[1]}px` } as React.CSSProperties

  return createPortal(
    <>
      <div data-gp-ignore aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 9000, pointerEvents: 'none' }}>
        <style>{`
          @keyframes rvnPadPulse { 0% { transform: scale(1); } 40% { transform: scale(.955); } 100% { transform: scale(1); } }
          @keyframes rvnPadBump { 0% { transform: translate(0,0); } 35% { transform: translate(var(--bx), var(--by)); } 100% { transform: translate(0,0); } }
          @keyframes rvnPadGlow { 0%,100% { box-shadow: 0 0 0 1px rgba(0,0,0,.75), 0 0 14px rgba(242,196,90,.65), inset 0 0 10px rgba(242,196,90,.22); } 50% { box-shadow: 0 0 0 1px rgba(0,0,0,.75), 0 0 24px rgba(242,196,90,.95), inset 0 0 14px rgba(242,196,90,.35); } }
          @keyframes rvnPadToast { 0% { opacity: 0; transform: translate(-50%,-8px); } 12%,85% { opacity: 1; transform: translate(-50%,0); } 100% { opacity: 0; transform: translate(-50%,-8px); } }
        `}</style>

        {show && ring && (
          <div style={{ position: 'fixed', left: ring.x - 5, top: ring.y - 5, width: ring.w + 10, height: ring.h + 10,
            transition: 'left 90ms ease-out, top 90ms ease-out, width 90ms ease-out, height 90ms ease-out' }}>
            <div key={`b${bump?.n ?? 0}`} style={{ position: 'absolute', inset: 0, animation: bump ? 'rvnPadBump 160ms ease-out' : undefined, ...bumpVars }}>
              <div key={`p${pulse}`} style={{ position: 'absolute', inset: 0, borderRadius: 8, border: '2.5px solid #F2C45A',
                animation: `${pulse ? 'rvnPadPulse 170ms ease-out, ' : ''}rvnPadGlow 1.6s ease-in-out infinite` }} />
            </div>
          </div>
        )}

        {show && badges.map((bd) => (
          <span key={bd.btn} style={{ position: 'fixed', left: bd.x - 12, top: bd.y - 9, filter: 'drop-shadow(0 1px 3px rgba(0,0,0,.9))', lineHeight: 0 }}>{G(bd.btn, 20)}</span>
        ))}

        {show && (hints.length > 0 || note) && (
          <div style={{ position: 'fixed', left: '50%', bottom: 'calc(3px + env(safe-area-inset-bottom, 0px))', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 14,
            padding: '4px 14px', borderRadius: 14, background: 'rgba(8,6,12,.86)', border: '1px solid rgba(240,180,41,.32)', boxShadow: '0 2px 12px rgba(0,0,0,.6)',
            font: '600 11.5px var(--ravenof-font-body, sans-serif)', color: '#f3ead3', maxWidth: '97vw', overflow: 'hidden', whiteSpace: 'nowrap' }}>
            {note && <span style={{ color: '#e0a3a3', fontWeight: 700 }}>{note}</span>}
            {hints.map((h) => (
              <span key={h.btns.join('+') + h.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                {h.btns.map((bt) => G(bt))}<span style={{ marginLeft: 2 }}>{h.label}</span>
              </span>
            ))}
          </div>
        )}

        {toast && (
          <div style={{ position: 'fixed', left: '50%', top: 'calc(10px + env(safe-area-inset-top, 0px))', display: 'flex', alignItems: 'center', gap: 8, padding: '7px 14px', borderRadius: 12,
            background: 'rgba(8,6,12,.92)', border: '1px solid rgba(240,180,41,.45)', font: '700 12px var(--ravenof-font-body, sans-serif)', color: '#f3ead3', animation: 'rvnPadToast 3.2s ease-out both' }}>
            {G('a', 20)}{G('b', 20)}{G('x', 20)}{G('y', 20)}
            <span style={{ marginLeft: 4 }}>{t('common.gp.connected')} · {pad.type === 'ps' ? 'PlayStation' : 'Xbox'}</span>
          </div>
        )}
      </div>

      {exitOpen && (
        <div role="dialog" aria-modal="true" aria-label={t('common.gp.exitTitle')}
          style={{ position: 'fixed', inset: 0, zIndex: 8990, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(4,3,8,.78)' }}>
          <div style={{ minWidth: 280, maxWidth: '86vw', padding: '20px 22px', borderRadius: 14, background: 'linear-gradient(180deg,#1a1522,#0f0c15)', border: '1px solid rgba(212,163,59,.45)', boxShadow: '0 18px 60px rgba(0,0,0,.8)', textAlign: 'center' }}>
            <div style={{ font: '700 17px var(--ravenof-font-display, serif)', color: '#F2C45A', letterSpacing: 0.6 }}>{t('common.gp.exitTitle')}</div>
            <div style={{ font: '400 12.5px var(--ravenof-font-body, sans-serif)', color: '#c9bfae', margin: '8px 0 16px' }}>{t('common.gp.exitText')}</div>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button data-gp-default onClick={() => setExitOpen(false)}
                style={{ minWidth: 110, minHeight: 38, padding: '0 16px', borderRadius: 8, background: 'rgba(255,255,255,.06)', border: '1px solid rgba(243,234,211,.35)', color: '#f3ead3', font: '700 12.5px var(--ravenof-font-display, serif)', cursor: 'pointer' }}>{t('common.gp.exitNo')}</button>
              <button onClick={() => { setExitOpen(false); getPadBattle()?.exit() }}
                style={{ minWidth: 110, minHeight: 38, padding: '0 16px', borderRadius: 8, background: 'rgba(160,32,40,.35)', border: '1px solid rgba(239,68,68,.6)', color: '#fecaca', font: '700 12.5px var(--ravenof-font-display, serif)', cursor: 'pointer' }}>{t('common.gp.exitYes')}</button>
            </div>
          </div>
        </div>
      )}
    </>,
    document.body,
  )
}
