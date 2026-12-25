'use client'
// Kadrų skaitiklis (Nustatymai → Grafika). Kol išjungtas – jokio rAF.
import { useEffect, useRef, useState } from 'react'
import { isFpsShown } from '@/lib/digital/graphics'

export function FpsMeter() {
  const [on, setOn] = useState(false)
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    setOn(isFpsShown())
    const h = (e: Event) => setOn((e as CustomEvent<boolean>).detail)
    window.addEventListener('rvn:fps', h)
    return () => window.removeEventListener('rvn:fps', h)
  }, [])
  useEffect(() => {
    if (!on) return
    let raf = 0, n = 0, t0 = performance.now()
    const tick = (now: number) => {
      n++
      if (now - t0 >= 500) { if (el.current) el.current.textContent = `${Math.round((n * 1000) / (now - t0))} FPS`; n = 0; t0 = now }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [on])
  if (!on) return null
  return <div ref={el} aria-hidden data-gp-ignore data-testid="fps" style={{ position: 'fixed', left: 'max(6px, env(safe-area-inset-left, 0px))', top: 4, zIndex: 9999, pointerEvents: 'none', padding: '2px 7px', background: 'rgba(0,0,0,.72)', color: '#9ff0b4', font: '700 12px/1.3 ui-monospace, monospace' }}>– FPS</div>
}
