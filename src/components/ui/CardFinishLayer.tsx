'use client'

// ═══════════════════════════════════════════════════════════════════════════
// CardFinishLayer v2 — kortos efekto sluoksnis (silver / gold / reverse / holo / prism).
// Vien CSS virš esamo kortos paveikslėlio – jokių papildomų paveikslėlių.
// Dėti į kortos rėmą (`position: relative; overflow: hidden`), IŠKART po paveikslėlio.
//
// v2 principai (Donato pastabos 2026-12-17):
//   • JOKIO balkšvo sluoksnio ant visos kortos (v1 „rūkas") ir JOKIO vienspalvio filtro ant piešinio –
//     piešinio spalvos lieka nepaliestos.
//   • sidabras / auksas = storas dvigubas metalinis rėmas + metalu nuspalvinta pavadinimo ir teksto dalis
//     (apatiniai ~40 %) + per paveikslą slenkantis metalo spalvos atspindžio ruožas.
//   • holo = vaivorykštės ruožas iš smulkių linijų ant paveikslo; reverse = rombų raštas ant rėmo ir teksto;
//     prism = įstrižas vaivorykštės raštas per visą kortą + vaivorykštinis rėmas.
//
//   mode="full" – kortos peržiūra, boosterio atvertimas, parduotuvė: atspindžiai seka pelę / pirštą,
//                 o kai niekas neliečia – juda patys; rėmo atspindys sukasi; žybsniai.
//   mode="lite" – ranka, kovos laukas, tinkleliai: ta pati išvaizda, bet SUSTABDYTA – juda tik viena
//                 šviesos juosta (transform), kad telefonui tektų vienas judantis sluoksnis kortai.
//
// SVARBU: šaknis (.rvn-fin) NEGALI kurti stacking context'o (jokio z-index / opacity / transform / filter /
// contain: paint) – kitaip mix-blend-mode sluoksniai nebesimaišo su kortos paveikslėliu ir virsta neskaidria
// plėvele (būtent taip v1 žaidime atrodė kaip rūkas). Ženkliukai lieka viršuje, nes DOM'e eina vėliau.
// Vidinės klasės su prefiksu rf- (kad nesikirstų su Tailwind, pvz. `.ring`).
// ═══════════════════════════════════════════════════════════════════════════
import React, { useEffect, useRef } from 'react'
import type { CardFinish } from '@/lib/cardFinish'
import { useEquippedFinish } from '@/lib/cardFinish'
import { isCardFinishFxEnabled } from '@/lib/settings'

const CSS = `
@property --fx{syntax:'<percentage>';inherits:true;initial-value:50%}
@property --fy{syntax:'<percentage>';inherits:true;initial-value:50%}
@property --fa{syntax:'<angle>';inherits:true;initial-value:0deg}
/* ══ EFEKTO SLUOKSNIS ══ */
.rvn-fin{position:absolute;inset:0;border-radius:inherit;pointer-events:none;--fx:50%;--fy:50%;--fa:0deg}
.rvn-fin i{position:absolute;inset:0;border-radius:inherit;display:block}
.rvn-fin .rf-clip{overflow:hidden}
.rvn-fin.rvn-fin-idle{animation:rvnFinDrift 7s ease-in-out infinite,rvnFinSpin 6s linear infinite}
@keyframes rvnFinDrift{0%{--fx:12%;--fy:18%}25%{--fx:82%;--fy:30%}50%{--fx:68%;--fy:84%}75%{--fx:22%;--fy:66%}100%{--fx:12%;--fy:18%}}
@keyframes rvnFinSpin{to{--fa:360deg}}

/* tekstūros */
.rvn-fin{
 --glit:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n' x='0' y='0' width='100%25' height='100%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.35' numOctaves='2' seed='7'/%3E%3CfeColorMatrix values='0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 2.6 2.6 2.6 0 -4.35'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
 --glitc:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='220' height='220'%3E%3Cfilter id='n' x='0' y='0' width='100%25' height='100%25'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='1.1' numOctaves='2' seed='11'/%3E%3CfeColorMatrix values='3 0 0 0 -1 0 3 0 0 -1 0 0 3 0 -1 2.6 2.6 2.6 0 -4.5'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
 --shards:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='n' x='0' y='0' width='100%25' height='100%25'%3E%3CfeTurbulence type='turbulence' baseFrequency='0.035 0.05' numOctaves='1' seed='4'/%3E%3CfeColorMatrix type='saturate' values='0'/%3E%3CfeComponentTransfer%3E%3CfeFuncR type='discrete' tableValues='0 .25 .6 .1 .8 .35 1 .15'/%3E%3CfeFuncG type='discrete' tableValues='0 .25 .6 .1 .8 .35 1 .15'/%3E%3CfeFuncB type='discrete' tableValues='0 .25 .6 .1 .8 .35 1 .15'/%3E%3CfeFuncA type='linear' slope='0' intercept='1'/%3E%3C/feComponentTransfer%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E");
}

/* rėmas: metalinis žiedas su besisukančiu atspindžiu.
   (922) Storis – pagal KORTOS plotį (cqw), ne pastovūs px: telefone 70 px korta su 5 px rėmu + 3 px nuožulna
   prarasdavo ketvirtį paveikslo. Konteineris – tik rf-frame (šakniai jo dėti negalima: sukurtų stacking context). */
.rvn-fin .rf-frame{container-type:inline-size}
@supports not (width:1cqw){.rvn-fin.rvn-fin{--rw:2px}}
.rvn-fin .rf-ring{padding:var(--rw,clamp(1.2px,1.6cqw,3px));background:conic-gradient(from var(--fa),var(--r1),var(--r2) 12%,var(--r1) 25%,var(--r3) 38%,var(--r1) 50%,var(--r2) 62%,var(--r1) 75%,var(--r3) 88%,var(--r1));-webkit-mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0);mask:linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)}
.rvn-fin .rf-glow{box-shadow:0 0 14px 1px var(--gl),0 0 34px 2px var(--gl2);opacity:.9}
/* aštrūs atspindžių ruožai – color-dodge: šviečia tik ten, kur pieš. šviesu (kaip tikra folija) */
.rvn-fin .rf-bands{background:linear-gradient(112deg,transparent 20%,var(--b1) 29%,transparent 36%,transparent 40%,var(--b2) 50%,transparent 60%,transparent 64%,var(--b1) 71%,transparent 80%);background-size:240% 240%;background-position:var(--fx) var(--fy);mix-blend-mode:overlay}
.rvn-fin .rf-core{background:linear-gradient(112deg,transparent 28.6%,rgba(255,255,255,.22) 29%,transparent 29.6%,transparent 48.8%,rgba(255,255,255,.5) 50%,transparent 51.2%,transparent 70.6%,rgba(255,255,255,.22) 71%,transparent 71.6%);background-size:240% 240%;background-position:var(--fx) var(--fy);mix-blend-mode:color-dodge}
.rvn-fin .rf-spec{background:radial-gradient(circle at var(--fx) var(--fy),rgba(255,255,255,.45),rgba(255,255,255,.1) 18%,transparent 38%);mix-blend-mode:overlay}
.rvn-fin .rf-glit{background:var(--glit);background-size:220px;mix-blend-mode:color-dodge;-webkit-mask:radial-gradient(circle at var(--fx) var(--fy),#000 0,rgba(0,0,0,.55) 30%,rgba(0,0,0,.12) 70%);mask:radial-gradient(circle at var(--fx) var(--fy),#000 0,rgba(0,0,0,.55) 30%,rgba(0,0,0,.12) 70%)}
/* žybsniai */
.rvn-fin .rf-tw{inset:auto;width:9%;aspect-ratio:1;border-radius:0;background:radial-gradient(circle,#fff 0 12%,transparent 14%),linear-gradient(90deg,transparent 46%,#fff 50%,transparent 54%),linear-gradient(0deg,transparent 46%,#fff 50%,transparent 54%);-webkit-mask:radial-gradient(circle,#000 0,transparent 62%);mask:radial-gradient(circle,#000 0,transparent 62%);opacity:0;animation:rvnFinTw 3.2s ease-in-out infinite;filter:drop-shadow(0 0 3px var(--gl))}

@keyframes rvnFinTw{0%,62%,100%{opacity:0;transform:scale(.3) rotate(0deg)}74%{opacity:1;transform:scale(1) rotate(35deg)}86%{opacity:0;transform:scale(.3) rotate(70deg)}}

/* metalo spalvos atspindžių ruožai (piešinio spalvos nekeičiamos) */
.rvn-fin .rf-mst{background:
 linear-gradient(112deg,#000 6%,#fff 22%,#141414 36%,#141414 48%,#fff 60%,#000 74%,#000 86%,#bdbdbd 93%,#000 100%),
 linear-gradient(var(--mc),var(--mc));
 background-size:260% 260%,100% 100%;background-position:var(--fx) var(--fy),0 0;background-blend-mode:multiply;mix-blend-mode:color-dodge;opacity:.3}
.rvn-fin-silver .rf-mst,.rvn-fin-gold .rf-mst,.rvn-fin-silver .rf-bands,.rvn-fin-gold .rf-bands,.rvn-fin-silver .rf-core,.rvn-fin-gold .rf-core,.rvn-fin-silver .rf-spec,.rvn-fin-gold .rf-spec{-webkit-mask:linear-gradient(#000 57%,rgba(0,0,0,.18) 63%);mask:linear-gradient(#000 57%,rgba(0,0,0,.18) 63%)}
/* dvigubas rėmas su nuožulna ir metalo atšvaitu į vidų */
.rvn-fin .rf-bevel{inset:var(--rw,clamp(1.2px,1.6cqw,3px));border-radius:3.6% / 2.7%;box-shadow:inset 0 0 0 clamp(.3px,.35cqw,1px) rgba(0,0,0,.6),inset 0 0 0 clamp(.7px,.75cqw,2px) var(--r3),inset 0 0 0 clamp(1px,1.1cqw,3px) rgba(0,0,0,.45),inset 0 0 clamp(4px,6cqw,18px) var(--gl2)}
/* ── SIDABRINĖ ── */
.rvn-fin-silver{--rw:clamp(1.2px,2.2cqw,5px);--mc:#cfe0ff;--r1:#5d6878;--r2:#ffffff;--r3:#aab6c8;--gl:rgba(200,220,255,.55);--gl2:rgba(150,180,230,.22);--b1:rgba(200,220,255,.5);--b2:rgba(255,255,255,.75)}
.rvn-fin-silver .rf-tone{background:#7d8796;mix-blend-mode:saturation;opacity:.9;-webkit-mask:linear-gradient(transparent 56%,#000 62%);mask:linear-gradient(transparent 56%,#000 62%)}
.rvn-fin-silver .rf-tone2{background:linear-gradient(180deg,#b9cdf0,#6f86b3);mix-blend-mode:color;opacity:.3;-webkit-mask:linear-gradient(transparent 56%,#000 62%);mask:linear-gradient(transparent 56%,#000 62%)}
.rvn-fin-silver .rf-brush{opacity:.6;-webkit-mask:linear-gradient(transparent 56%,#000 62%);mask:linear-gradient(transparent 56%,#000 62%);background:repeating-linear-gradient(92deg,rgba(255,255,255,.16) 0 1px,transparent 1px 3px,rgba(0,0,0,.12) 3px 4px,transparent 4px 7px);mix-blend-mode:overlay}
/* ── AUKSINĖ: lietas auksas ── */
.rvn-fin-gold{--rw:clamp(1.2px,2.2cqw,5px);--mc:#ffbf3f;--r1:#7a4d06;--r2:#fff3b8;--r3:#f0b429;--gl:rgba(255,200,70,.65);--gl2:rgba(255,150,20,.28);--b1:rgba(255,200,90,.5);--b2:rgba(255,240,190,.75)}
.rvn-fin-gold .rf-tone{background:linear-gradient(170deg,#ffd45a,#d08a10 55%,#ffcf4a);mix-blend-mode:color;opacity:.85;-webkit-mask:linear-gradient(transparent 56%,#000 62%);mask:linear-gradient(transparent 56%,#000 62%)}

.rvn-fin-gold .rf-glit{background-image:var(--glit);filter:sepia(1) saturate(6) hue-rotate(-12deg) brightness(1.2)}
/* ── vaivorykštės pagrindas ── */
.rvn-fin .rf-rbw{background:
 linear-gradient(112deg,#000 8%,#fff 24%,#1a1a1a 38%,#1a1a1a 46%,#fff 58%,#000 72%,#000 84%,#cfcfcf 92%,#000 100%),
 repeating-linear-gradient(0deg,#000 0 1px,#b5b5b5 1px 3px),
 repeating-linear-gradient(128deg,#ff2a6d 0%,#ff9a2a 7%,#f7ff3c 14%,#39ff9c 21%,#2ad4ff 28%,#6a5cff 35%,#ff3cf0 42%,#ff2a6d 49%);
 background-size:260% 260%,100% 100%,170% 170%;background-position:var(--fx) var(--fy),0 0,var(--fx) var(--fy);background-blend-mode:multiply,multiply;mix-blend-mode:color-dodge;opacity:.85}
/* ── HOLO: žiba paveikslas ── */
.rvn-fin-holo{--r1:#3a2a78;--r2:#9ff5ff;--r3:#ff8af0;--gl:rgba(150,210,255,.55);--gl2:rgba(200,120,255,.28);--b1:rgba(160,220,255,.4);--b2:rgba(255,255,255,.7)}
.rvn-fin-holo .rf-rbw,.rvn-fin-holo .rf-glit,.rvn-fin-holo .rf-bands{-webkit-mask:linear-gradient(#000 57%,transparent 63%);mask:linear-gradient(#000 57%,transparent 63%)}
.rvn-fin-holo .rf-glit{background-image:var(--glitc);mix-blend-mode:color-dodge}
/* ── REVERSE HOLO: žiba rėmas ir tekstas, rombų raštas ── */
.rvn-fin-reverse{--r1:#1d5a78;--r2:#b8fff3;--r3:#ff9be8;--gl:rgba(120,240,255,.5);--gl2:rgba(255,120,220,.25);--b1:rgba(150,240,255,.4);--b2:rgba(255,255,255,.7);--rw:clamp(1.2px,1.9cqw,4px)}
.rvn-fin-reverse .rf-rbw{background:
 linear-gradient(112deg,#000 8%,#fff 24%,#1a1a1a 38%,#1a1a1a 46%,#fff 58%,#000 72%,#000 84%,#cfcfcf 92%,#000 100%),
 repeating-linear-gradient(45deg,#000 0 1px,#c4c4c4 1px 5px),
 repeating-linear-gradient(-45deg,#000 0 1px,#c4c4c4 1px 5px),
 repeating-linear-gradient(128deg,#ff2a6d 0%,#ff9a2a 7%,#f7ff3c 14%,#39ff9c 21%,#2ad4ff 28%,#6a5cff 35%,#ff3cf0 42%,#ff2a6d 49%);
 background-size:260% 260%,100% 100%,100% 100%,170% 170%;background-position:var(--fx) var(--fy),0 0,0 0,var(--fx) var(--fy);background-blend-mode:multiply,multiply,multiply}
.rvn-fin-reverse .rf-rbw,.rvn-fin-reverse .rf-glit,.rvn-fin-reverse .rf-bands{-webkit-mask:linear-gradient(transparent 55%,#000 62%),linear-gradient(90deg,#000 0 7%,transparent 7% 93%,#000 93%);mask:linear-gradient(transparent 55%,#000 62%),linear-gradient(90deg,#000 0 7%,transparent 7% 93%,#000 93%)}
.rvn-fin-reverse .rf-glit{background-image:var(--glitc)}
/* ── PRIZMINĖ: skilusio krištolo skeveldros per visą kortą + aura ── */
.rvn-fin-prism{--r1:#ffffff;--r2:#7af0ff;--r3:#ff7ae6;--gl:rgba(255,255,255,.7);--gl2:rgba(170,130,255,.45);--b1:rgba(255,255,255,.45);--b2:rgba(255,255,255,.85);--rw:clamp(1.2px,1.9cqw,4px)}
.rvn-fin-prism .rf-ring{background:conic-gradient(from var(--fa),#ff2a6d,#ff9a2a,#f7ff3c,#39ff9c,#2ad4ff,#6a5cff,#ff3cf0,#ff2a6d)}
.rvn-fin-prism .rf-rbw{background:
 linear-gradient(112deg,#000 4%,#fff 18%,#2a2a2a 30%,#fff 44%,#1a1a1a 56%,#fff 70%,#2a2a2a 82%,#fff 94%,#000 100%),
 repeating-linear-gradient(62deg,#000 0 1px,#d0d0d0 1px 4px),
 repeating-linear-gradient(128deg,#ff2a6d 0%,#ff9a2a 7%,#f7ff3c 14%,#39ff9c 21%,#2ad4ff 28%,#6a5cff 35%,#ff3cf0 42%,#ff2a6d 49%);
 background-size:260% 260%,100% 100%,170% 170%;background-position:var(--fx) var(--fy),0 0,var(--fx) var(--fy);background-blend-mode:multiply,multiply}
.rvn-fin-prism .rf-rbw{opacity:.8}
.rvn-fin-prism .rf-glit{background-image:var(--glitc)}
.rvn-fin-prism .rf-glow{box-shadow:-7px -7px 20px rgba(42,212,255,.6),7px -7px 20px rgba(255,60,240,.6),7px 7px 20px rgba(247,255,60,.5),-7px 7px 20px rgba(57,255,156,.5);opacity:1}

/* LITE (ranka / laukas): viskas statiška, juda tik viena juosta */
.rvn-fin.rvn-fin-lite{animation:none}
.rvn-fin.rvn-fin-lite .rf-spec,.rvn-fin.rvn-fin-lite .rf-tw{display:none}
.rvn-fin.rvn-fin-lite .rf-glit{-webkit-mask:none;mask:none;opacity:.5}
.rvn-fin.rvn-fin-lite .rf-glow{box-shadow:0 0 8px 1px var(--gl)}
.rvn-fin.rvn-fin-lite.rvn-fin-prism .rf-glow{box-shadow:-3px -3px 9px rgba(42,212,255,.6),3px -3px 9px rgba(255,60,240,.6),3px 3px 9px rgba(247,255,60,.5),-3px 3px 9px rgba(57,255,156,.5)}
.rvn-fin.rvn-fin-lite .rf-sweep{overflow:hidden}
.rvn-fin.rvn-fin-lite .rf-sweep::after{content:"";position:absolute;top:-10%;bottom:-10%;left:0;width:45%;background:linear-gradient(105deg,transparent 0,var(--b1) 40%,#fff 50%,var(--b1) 60%,transparent 100%);opacity:.75;transform:translateX(-140%) skewX(-14deg);animation:rvnFinSweep 4.8s ease-in-out infinite;animation-delay:var(--dl,0s)}
@keyframes rvnFinSweep{0%,74%{transform:translateX(-140%) skewX(-14deg)}100%{transform:translateX(360%) skewX(-14deg)}}

.rvn-fin.rvn-fin-live{animation:rvnFinSpin 6s linear infinite}
@media (prefers-reduced-motion:reduce){.rvn-fin,.rvn-fin *,.rvn-fin *::after{animation:none!important}}
`

let cssReady = false
function ensureCss(): void {
  if (cssReady || typeof document === 'undefined') return
  cssReady = true
  const old = document.getElementById('rvn-fin-css')
  if (old) old.remove()   // senos versijos stilius (karštas perkrovimas / senas bundle'as tame pačiame lange)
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

/** Žybsnių vietos (kairė %, viršus %, vėlinimas s, plotis %). */
const TWINKLES: [number, number, number, number][] = [[14, 12, 0, 9], [76, 22, 0.9, 9], [58, 52, 1.7, 7], [8, 70, 2.3, 9], [82, 80, 0.4, 7]]

export function CardFinishLayer({ finish, mode = 'lite', seed, battle = false }: {
  finish: CardFinish | null | undefined
  mode?: 'lite' | 'full'
  /** bet koks stabilus raktas (kortos uid) – šviesos juostos fazei */
  seed?: string
  /** kovoje paiso nustatymo „Kortų efektai kovoje" */
  battle?: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  ensureCss()

  // Pilnas režimas: atspindžiai seka pelę / pirštą virš kortos; paleidus – vėl juda patys.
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
      el.classList.remove('rvn-fin-idle')
      el.classList.add('rvn-fin-live')
      el.style.setProperty('--fx', `${x * 100}%`)
      el.style.setProperty('--fy', `${y * 100}%`)
    }
    const leave = () => {
      el.classList.remove('rvn-fin-live')
      el.style.removeProperty('--fx')
      el.style.removeProperty('--fy')
      el.classList.add('rvn-fin-idle')
    }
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
  const metal = finish === 'silver' || finish === 'gold'
  const lite = mode === 'lite'
  return (
    <span ref={ref} aria-hidden data-finish={finish}
      className={`rvn-fin rvn-fin-${finish} ${lite ? 'rvn-fin-lite' : 'rvn-fin-idle'}`}
      style={{ '--dl': delayFor(seed) } as React.CSSProperties}>
      <i className="rf-glow" />
      <i className="rf-clip">
        {metal && <><i className="rf-tone" /><i className="rf-tone2" /><i className="rf-mst" /></>}
        {finish === 'silver' && <i className="rf-brush" />}
        {!metal && <i className="rf-rbw" />}
        <i className="rf-bands" />
        {!lite && <i className="rf-core" />}
        <i className="rf-glit" />
        {!lite && <i className="rf-spec" />}
        {lite && <i className="rf-sweep" />}
      </i>
      <i className="rf-frame"><i className="rf-bevel" /><i className="rf-ring" /></i>
      {!lite && TWINKLES.map(([l, t, d, w], i) => (
        <i key={i} className="rf-tw" style={{ left: `${l}%`, top: `${t}%`, width: `${w}%`, animationDelay: `${d}s` }} />
      ))}
    </span>
  )
}

/** Sluoksnis pagal žaidėjo UŽDĖTĄ efektą šiai kortai (kolekcija, kaladžių kūrimas, peržiūra). */
export function CardFinishFor({ cardId, mode = 'lite', show = true }: { cardId: string; mode?: 'lite' | 'full'; show?: boolean }) {
  const finish = useEquippedFinish(cardId)
  if (!show || !finish) return null
  return <CardFinishLayer finish={finish} mode={mode} seed={cardId} />
}
