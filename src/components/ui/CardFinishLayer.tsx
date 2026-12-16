'use client'

// ═══════════════════════════════════════════════════════════════════════════
// CardFinishLayer — kortos efekto sluoksnis (silver / gold / reverse / holo / prism).
// Vien CSS virš esamo kortos paveikslėlio – jokių papildomų paveikslėlių.
// Dėti į konteinerį su `position: relative; overflow: hidden` (kortos rėmą).
//
//   mode="lite"  – ranka, kovos laukas, kolekcijos tinklelis: statinis atspalvis +
//                  rėmelis + blizgesio juosta, perbėganti kas ~5 s. Juda tik VIENAS
//                  sluoksnis ir tik transform'u (pigu silpnesniems telefonams).
//   mode="full"  – kortos peržiūra, boosterio atvertimas, parduotuvė: vaivorykštė
//                  seka pelę / pirštą, o kai niekas neliečia – juda pati.
//
// Kortos išdėstymas: paveikslas ≈ viršutiniai 60 %, žemiau – pavadinimas ir tekstas.
//   holo    = žiba paveikslas;  reverse = žiba rėmas + teksto dalis;  prism = visa korta.
// ═══════════════════════════════════════════════════════════════════════════
import React, { useEffect, useRef } from 'react'
import type { CardFinish } from '@/lib/cardFinish'
import { useEquippedFinish } from '@/lib/cardFinish'
import { isCardFinishFxEnabled } from '@/lib/settings'

const CSS = `
.rvn-fin{position:absolute;inset:0;pointer-events:none;border-radius:inherit;overflow:hidden;z-index:0;--mx:50%;--my:50%;--px:.5;contain:layout paint}
.rvn-fin>i{position:absolute;inset:0;display:block;border-radius:inherit}
.rvn-fin-rb{background:repeating-linear-gradient(118deg,#ff3d6e 0%,#ffb13d 8%,#f6ff5a 16%,#4dff9a 24%,#3dd6ff 32%,#7a6bff 40%,#ff4ddb 48%,#ff3d6e 56%);background-size:300% 300%;background-position:var(--mx) var(--my);mix-blend-mode:color-dodge;opacity:.26}
.rvn-fin-sweep{overflow:hidden}
.rvn-fin-sweep::after{content:"";position:absolute;top:-10%;bottom:-10%;left:0;width:55%;background:linear-gradient(105deg,transparent 0%,var(--s2,rgba(255,255,255,.12)) 35%,var(--s1,rgba(255,255,255,.5)) 50%,var(--s2,rgba(255,255,255,.12)) 65%,transparent 100%);transform:translateX(-130%) skewX(-12deg);will-change:transform;animation:rvnFinSweep 5.2s ease-in-out infinite;animation-delay:var(--dl,0s)}
@keyframes rvnFinSweep{0%,76%{transform:translateX(-130%) skewX(-12deg)}100%{transform:translateX(320%) skewX(-12deg)}}
.rvn-fin-glare{background:radial-gradient(circle at var(--mx) var(--my),rgba(255,255,255,.32),transparent 45%);mix-blend-mode:overlay;opacity:0;transition:opacity .2s}
.rvn-fin-live .rvn-fin-glare{opacity:1}
.rvn-fin-live .rvn-fin-sweep::after{animation:none;transform:translateX(calc(var(--px) * 300% - 110%)) skewX(-12deg)}
.rvn-fin-full:not(.rvn-fin-live) .rvn-fin-rb{animation:rvnFinRb 6s linear infinite alternate}
@keyframes rvnFinRb{from{background-position:0% 20%}to{background-position:100% 80%}}
/* sidabrinė */
.rvn-fin-silver .rvn-fin-tint{background:linear-gradient(160deg,#dfe7f2,#8d99ad);mix-blend-mode:soft-light;opacity:.55}
.rvn-fin-silver .rvn-fin-edge{box-shadow:inset 0 0 0 1.5px #cfd8e6,inset 0 0 12px rgba(207,216,230,.55)}
/* auksinė */
.rvn-fin-gold{--s1:rgba(255,226,140,.62);--s2:rgba(255,180,40,.16)}
.rvn-fin-gold .rvn-fin-tint{background:linear-gradient(160deg,#ffe08a,#b07a12);mix-blend-mode:soft-light;opacity:.6}
.rvn-fin-gold .rvn-fin-edge{box-shadow:inset 0 0 0 1.5px #f0c24a,inset 0 0 14px rgba(240,180,41,.7)}
.rvn-fin-gold.rvn-fin-full .rvn-fin-spark{background:radial-gradient(1.5px 1.5px at 20% 30%,#fff8,transparent),radial-gradient(1.5px 1.5px at 70% 18%,#fff9,transparent),radial-gradient(2px 2px at 82% 62%,#ffe9a8,transparent),radial-gradient(1.5px 1.5px at 34% 78%,#fff8,transparent),radial-gradient(1.5px 1.5px at 55% 45%,#ffe9a8,transparent);animation:rvnFinTw 2.6s ease-in-out infinite alternate}
@keyframes rvnFinTw{from{opacity:.25}to{opacity:1}}
/* holo – paveikslas */
.rvn-fin-holo .rvn-fin-rb{-webkit-mask-image:linear-gradient(#000 58%,transparent 64%);mask-image:linear-gradient(#000 58%,transparent 64%)}
.rvn-fin-holo .rvn-fin-edge{box-shadow:inset 0 0 0 1.5px rgba(190,170,255,.8),inset 0 0 14px rgba(120,220,255,.5)}
/* reverse holo – rėmas + tekstas */
.rvn-fin-reverse .rvn-fin-rb{opacity:.34;-webkit-mask-image:linear-gradient(transparent 56%,#000 63%);mask-image:linear-gradient(transparent 56%,#000 63%)}
.rvn-fin-reverse .rvn-fin-edge{box-shadow:inset 0 0 0 2px rgba(150,230,255,.75),inset 0 0 16px rgba(255,120,230,.45)}
/* prizminė – visa korta */
.rvn-fin-prism .rvn-fin-rb{opacity:.3}
.rvn-fin-prism .rvn-fin-shard{background:conic-gradient(from 0deg at 30% 35%,#fff0 0 20deg,#fff5 24deg,#fff0 30deg 100deg,#fff4 106deg,#fff0 112deg 200deg,#fff5 208deg,#fff0 214deg 300deg,#fff4 306deg,#fff0 312deg),conic-gradient(from 40deg at 72% 68%,#fff0 0 30deg,#fff4 36deg,#fff0 42deg 150deg,#fff5 156deg,#fff0 162deg 260deg,#fff4 266deg,#fff0 272deg);mix-blend-mode:overlay;background-size:160% 160%;background-position:var(--mx) var(--my)}
.rvn-fin-prism .rvn-fin-edge{box-shadow:inset 0 0 0 1.5px #fff,inset 0 0 18px rgba(255,255,255,.6)}
@media (prefers-reduced-motion:reduce){.rvn-fin *,.rvn-fin *::after{animation:none!important}}
`

let cssReady = false
function ensureCss(): void {
  if (cssReady || typeof document === 'undefined') return
  cssReady = true
  if (document.getElementById('rvn-fin-css')) return
  const el = document.createElement('style')
  el.id = 'rvn-fin-css'
  el.textContent = CSS
  document.head.appendChild(el)
}

/** Deterministinis vėlinimas pagal raktą – kad lauke kortos nežibėtų visos vienu metu. */
function delayFor(seed?: string): string {
  if (!seed) return '0s'
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0
  return `${(Math.abs(h) % 40) / 10}s`
}

export function CardFinishLayer({ finish, mode = 'lite', seed, battle = false }: {
  finish: CardFinish | null | undefined
  mode?: 'lite' | 'full'
  /** bet koks stabilus raktas (kortos uid) – blizgesio juostos fazei */
  seed?: string
  /** kovoje paiso nustatymo „Kortų efektai kovoje" */
  battle?: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  ensureCss()

  // Pilnas režimas: vaivorykštė ir blizgesys seka pelę / pirštą virš kortos.
  useEffect(() => {
    if (mode !== 'full' || !finish) return
    const el = ref.current
    const host = el?.parentElement
    if (!el || !host) return
    const move = (e: PointerEvent) => {
      const r = host.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) return
      const x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
      const y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))
      el.classList.add('rvn-fin-live')
      el.style.setProperty('--mx', `${x * 100}%`)
      el.style.setProperty('--my', `${y * 100}%`)
      el.style.setProperty('--px', String(x))
    }
    const leave = () => el.classList.remove('rvn-fin-live')
    host.addEventListener('pointermove', move)
    host.addEventListener('pointerdown', move)
    host.addEventListener('pointerleave', leave)
    host.addEventListener('pointercancel', leave)
    return () => {
      host.removeEventListener('pointermove', move)
      host.removeEventListener('pointerdown', move)
      host.removeEventListener('pointerleave', leave)
      host.removeEventListener('pointercancel', leave)
    }
  }, [mode, finish])

  if (!finish) return null
  if (battle && !isCardFinishFxEnabled()) return null
  const rainbow = finish === 'holo' || finish === 'reverse' || finish === 'prism'
  return (
    <span ref={ref} aria-hidden data-finish={finish} className={`rvn-fin rvn-fin-${finish} rvn-fin-${mode}`} style={{ '--dl': delayFor(seed) } as React.CSSProperties}>
      {(finish === 'silver' || finish === 'gold') && <i className="rvn-fin-tint" />}
      {rainbow && <i className="rvn-fin-rb" />}
      {finish === 'prism' && <i className="rvn-fin-shard" />}
      {finish === 'gold' && mode === 'full' && <i className="rvn-fin-spark" />}
      <i className="rvn-fin-sweep" />
      {mode === 'full' && <i className="rvn-fin-glare" />}
      <i className="rvn-fin-edge" />
    </span>
  )
}

/** Sluoksnis pagal žaidėjo UŽDĖTĄ efektą šiai kortai (kolekcija, kaladžių kūrimas, peržiūra). */
export function CardFinishFor({ cardId, mode = 'lite', show = true }: { cardId: string; mode?: 'lite' | 'full'; show?: boolean }) {
  const finish = useEquippedFinish(cardId)
  if (!show || !finish) return null
  return <CardFinishLayer finish={finish} mode={mode} seed={cardId} />
}
