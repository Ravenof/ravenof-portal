'use client'

// ── Gyvos arenos (944) ───────────────────────────────────────────────────────
// Judina PAČIĄ nupieštą areną: liepsnos iškreipiamos pagal kaukę (fonas už jų nejuda), šviesa mirga
// aplink kiekvieną ugnį, teka lava / vanduo / rūkas, kyla žiežirbos. Kaukės ir liepsnų vietos –
// public/arenas/live + arenaLive.data.ts (tools/arenos/live.py). Lentos vidurys nejuda.
// Kaina: ~30 k/s, riboto dydžio drobė; jei įrenginys nespėja – mažėja raiška, paskui efektas išsijungia pats.
import { useEffect, useRef, useState } from 'react'
import { LIVE_ARENAS, type LiveArena, type LiveFlow } from './arenaLive.data'
import { isLiveArenaOn, fxDpr } from '@/lib/digital/graphics'
import { isReducedMotionEnabled, subscribeSettings } from '@/lib/settings'

const W = 1672, H = 941
/** Judesio stiprumas: „Ramiai" (Donato pasirinkimas; peržiūroje „Ryškiai" buvo 1). */
const L = 0.6
const FRAME_MS = 32

/** Pagal fono adresą (…/arenas/crypt.jpg?v=2, …/arenas/fields/volkano-papede.webp) randa gyvos arenos duomenis. */
export function liveArenaKey(url: string | null | undefined): string | null {
  const m = /\/arenas\/(?:fields\/)?([a-z-]+)\.(?:jpg|webp)(?:\?|$)/.exec(url ?? '')
  return m && LIVE_ARENAS[m[1]] ? m[1] : null
}

// amp x/y, dažnis x/y, greitis x/y, raibulys, pulsas
const FLOW: Record<LiveFlow, [number, number, number, number, number, number, number, number]> = {
  lava: [11, 13, 0.02, 0.014, 0, -0.9, 0, 0.75],
  water: [5, 0, 0.012, 0.11, 0.05, 0.7, 3.4, 0.45],
  mist: [20, 7, 0.007, 0.011, 0.16, 0.05, 0, 0.14],
  smoke: [11, 9, 0.012, 0.011, 0.05, -0.45, 0, 0.3],
  acid: [8, 8, 0.022, 0.02, 0.1, 0.7, 0, 0.45],
  glint: [0, 0, 0.03, 0.03, 0.3, 0.2, 0, 0.7],
  rays: [0, 0, 0.004, 0.004, 0.12, 0.05, 0, 0.5],
  pulse: [0, 0, 0.012, 0.004, 0.9, 0, 0, 0.6],
}

const HEAD = `precision highp float;uniform sampler2D T,B,M;uniform float t,L;varying vec2 p;varying vec2 q;
float h(vec2 a){a=fract(a*vec2(123.34,456.21));a+=dot(a,a+45.32);return fract(a.x*a.y);}
float n(vec2 a){vec2 i=floor(a),f=fract(a);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
const vec2 Z=vec2(${W}.,${H}.);vec3 tx(vec2 a){return texture2D(T,a/Z).rgb;}`
const VS = `attribute vec2 a;uniform vec4 b;varying vec2 p;varying vec2 q;void main(){q=a;p=b.xy+a*b.zw;gl_Position=vec4(p.x/${W}.*2.-1.,1.-p.y/${H}.*2.,0,1);}`
const FS_BG = `${HEAD}uniform vec4 A,D;uniform float F;void main(){vec3 k=tx(p);if(F>.5){float g=texture2D(M,p/Z).g;if(g>.02){
vec2 c=p*A.zw-D.xy*t;float a=n(c),b=n(c*2.1+vec2(9.,t*.3));vec2 o=vec2(a*.7+b*.3-.5,b*.6+a*.4-.5)*A.xy*2.*L;o.x+=sin(p.y*.55+t*2.2+a*5.)*D.z*L;
vec2 s=p+o*g;float gs=texture2D(M,s/Z).g;k=mix(k,tx(s),g*smoothstep(.15,.6,gs));
k*=1.+g*L*(n(p*A.zw*.55-D.xy*t*.4-t*.17)-.45)*D.w*2.;}}gl_FragColor=vec4(k,1);}`
const FS_FLAME = `${HEAD}uniform float ph;uniform vec4 F;void main(){vec2 u=vec2((p.x-F.x)/F.z,(F.y-p.y)/F.w);
float v=clamp(u.y,0.,1.5),am=smoothstep(.02,.45,v);float a=n(vec2(u.x*.9+ph,v*1.7-t*1.9)),b=n(vec2(u.x*2.4-ph,v*4.2-t*3.6)),sw=n(vec2(ph*3.,t*.9))-.5;
float dx=((a-.5)*1.05+(b-.5)*.5+sw*.55*v)*F.z*am*L;float st=1.+(n(vec2(ph*7.,t*2.6))-.42)*.42*L+(b-.5)*.16*L;
vec2 s=vec2(p.x+dx,F.y-u.y*F.w/mix(1.,st,am));float f=n(vec2(ph*5.,t*5.));
vec3 k=mix(texture2D(B,p/Z).rgb,tx(s)*(1.+(f-.45)*.28*L),texture2D(M,s/Z).r);
float e=smoothstep(.0,.12,u.y)*smoothstep(1.42,1.15,u.y)*smoothstep(1.38,1.05,abs(u.x));gl_FragColor=vec4(k*e,e);}`
const FS_LIGHT = `${HEAD}uniform float ph,K;uniform vec3 C;void main(){float d=length(q*2.-1.);if(d>1.)discard;float f=pow(1.-d,1.7);
float s=n(vec2(ph*5.,t*5.))*.55+n(vec2(ph*9.,t*1.7))*.45;gl_FragColor=vec4(tx(p)*C*f*K*s*1.25*L+C*f*f*K*s*.045*L,0);}`
const VS_PT = `attribute vec4 a;varying float v;uniform float S;void main(){v=a.w;gl_Position=vec4(a.x/${W}.*2.-1.,1.-a.y/${H}.*2.,0,1);gl_PointSize=a.z*S;}`
const FS_PT = `precision mediump float;uniform vec3 C;varying float v;void main(){float f=smoothstep(1.,.0,length(gl_PointCoord-.5)*2.);gl_FragColor=vec4(C*f*v,0);}`

const loadImg = (src: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => no(new Error(src)); i.src = src })
const V = 1   // kaukių versija (pakelk pergeneravus)

type Pt = { x: number; y: number; v: number; l: number; d: number; z: number; p: number; mote: boolean }

/** Paleidžia piešimą ant drobės. Grąžina stabdymą. onReady – pirmas kadras, onGiveUp – įrenginys nespėja arba nėra WebGL. */
function run(canvas: HTMLCanvasElement, key: string, src: string, onReady: () => void, onGiveUp: () => void): () => void {
  const A: LiveArena = LIVE_ARENAS[key]
  let dead = false, raf = 0
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' })
  if (!gl) { onGiveUp(); return () => {} }
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  const cap = coarse ? 1100 : W
  let scale = Math.min(cap, Math.max(640, canvas.clientWidth * fxDpr(coarse ? 1.25 : 1))) / W
  const size = () => { canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale) }
  const lost = (e: Event) => { e.preventDefault(); stop(); onGiveUp() }
  canvas.addEventListener('webglcontextlost', lost)
  function stop() { if (dead) return; dead = true; cancelAnimationFrame(raf); canvas.removeEventListener('webglcontextlost', lost); try { gl!.getExtension('WEBGL_lose_context')?.loseContext() } catch { /* */ } }

  const prog = (vs: string, fs: string) => {
    const o = gl.createProgram()!
    for (const [k, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const x = gl.createShader(k)!; gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(o, x)
    }
    gl.bindAttribLocation(o, 0, 'a'); gl.linkProgram(o)
    if (!gl.getProgramParameter(o, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(o) ?? 'webgl')
    const c: Record<string, WebGLUniformLocation | null> = {}
    return { o, u: (n: string) => (n in c ? c[n] : (c[n] = gl.getUniformLocation(o, n))) }
  }
  type P = ReturnType<typeof prog>

  void (async () => {
    const live = `/arenas/live/${key}`
    const imgs = await Promise.all([loadImg(src), A.bg ? loadImg(`${live}-bg.webp?v=${V}`) : null, loadImg(`${live}.webp?v=${V}`)])
    if (dead) return
    size()
    imgs.forEach((im, i) => {
      gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture())
      if (im) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im)
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]))
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    })
    const BG = prog(VS, FS_BG), FL = prog(VS, FS_FLAME), LI = prog(VS, FS_LIGHT), PT = prog(VS_PT, FS_PT)
    const qb = gl.createBuffer(), pb = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    const quad = (P: P, x: number, y: number, w: number, h: number) => { gl.uniform4f(P.u('b'), x, y, w, h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4) }

    // žiežirbos (iš ugnių) ir dulkės / žiedlapiai / jonvabaliai (arenos pakraščiuose)
    const fires = A.f.filter((f) => f[6]), nSpark = fires.length ? (coarse ? 8 : 15) : 0, nMote = A.mote ? (coarse ? 8 : 14) : 0
    const spawn = (mote: boolean, first: boolean): Pt => {
      if (mote) { const left = Math.random() < 0.5; return { x: (left ? 0 : W - 400) + Math.random() * 400, y: Math.random() * H, v: -(6 + Math.random() * 14), l: first ? Math.random() : 1, d: 0.09 + Math.random() * 0.1, z: 4 + Math.random() * 4, p: Math.random() * 9, mote } }
      const f = fires[Math.floor(Math.random() * fires.length)], w = f[2] || f[4] * 0.16, hh = f[3] || f[4] * 0.1
      return { x: f[0] + (Math.random() - 0.5) * w, y: f[1] - hh * (0.5 + Math.random() * 0.4), v: 26 + Math.random() * 46, l: first ? Math.random() : 1, d: 0.35 + Math.random() * 0.45, z: 3.5 + Math.random() * 3.5, p: Math.random() * 9, mote }
    }
    const pts: Pt[] = [...Array.from({ length: nSpark }, () => spawn(false, true)), ...Array.from({ length: nMote }, () => spawn(true, true))]
    const buf = new Float32Array(pts.length * 4)
    const flow = A.flow ? FLOW[A.flow] : null

    let last = 0, seen = 0, slow = 0, downs = 0, ready = false
    const draw = (now: number) => {
      if (dead) return
      raf = requestAnimationFrame(draw)
      if (document.hidden) { last = 0; return }
      if (last && now - last < FRAME_MS) return
      const gap = last ? now - last : FRAME_MS, dt = Math.min(0.1, gap / 1000); last = now
      // Prisitaikymas: ~3 s langas; jei daugiau nei pusė kadrų lėtesni nei 20 k/s – mažinam raišką, trečią kartą – išjungiam
      if (gap < 1000) { seen++; if (gap > 50) slow++ }
      if (seen >= 90) { if (slow > 45) { downs++; if (downs > 2) { stop(); onGiveUp(); return } scale *= 0.7; size() } seen = 0; slow = 0 }
      const t = (now / 1000) % 600
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
      const use = (P: P) => { gl.useProgram(P.o); gl.uniform1f(P.u('t'), t); gl.uniform1f(P.u('L'), L); gl.uniform1i(P.u('B'), 1); gl.uniform1i(P.u('M'), 2) }
      use(BG); gl.uniform1f(BG.u('F'), flow ? 1 : 0)
      if (flow) { gl.uniform4f(BG.u('A'), flow[0], flow[1], flow[2], flow[3]); gl.uniform4f(BG.u('D'), flow[4], flow[5], flow[6], flow[7]) }
      quad(BG, 0, 0, W, H)
      if (A.bg) { use(FL); A.f.forEach(([x, y, w, h], i) => { if (!w) return; gl.uniform1f(FL.u('ph'), i * 1.37 + 0.3); gl.uniform4f(FL.u('F'), x, y, w, h); quad(FL, x - w * 1.4, y - h * 1.45, w * 2.8, h * 1.45) }) }
      if (A.f.length) { use(LI); A.f.forEach(([x, y, , h, r, k, , cr, cg, cb], i) => { gl.uniform1f(LI.u('ph'), i * 1.37 + 0.3); gl.uniform3f(LI.u('C'), cr, cg, cb); gl.uniform1f(LI.u('K'), k); const cy = y - h * 0.35; quad(LI, x - r, cy - r * 0.8, r * 2, r * 1.6) }) }
      if (pts.length) {
        for (let i = 0; i < pts.length; i++) {
          let s = pts[i]; if (s.l <= 0) s = pts[i] = spawn(s.mote, false)
          s.l -= dt * s.d; s.y -= s.v * dt; s.x += Math.sin(t * (s.mote ? 0.7 : 2) + s.p) * (s.mote ? 9 : 13) * dt
          buf[i * 4] = s.x; buf[i * 4 + 1] = s.y; buf[i * 4 + 2] = s.z
          buf[i * 4 + 3] = Math.max(0, s.mote ? Math.min(1, s.l * 3, (1 - s.l) * 3) * 0.45 : Math.min(1, s.l * 2) * 0.85)
        }
        gl.useProgram(PT.o); gl.uniform1f(PT.u('S'), Math.max(0.6, canvas.width / W))
        gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0)
        if (nSpark) { const c = fires[0]; gl.uniform3f(PT.u('C'), c[7], c[8], c[9]); gl.drawArrays(gl.POINTS, 0, nSpark) }
        if (nMote && A.mote) { gl.uniform3f(PT.u('C'), A.mote[0], A.mote[1], A.mote[2]); gl.drawArrays(gl.POINTS, nSpark, nMote) }
      }
      if (!ready) { ready = true; onReady() }
    }
    raf = requestAnimationFrame(draw)
  })().catch(() => { if (!dead) { stop(); onGiveUp() } })
  return stop
}

/** Kartą neištempęs įrenginys šioje sesijoje nebebando (kitaip kiekviena kova prasidėtų stringant). */
let gaveUp = false

export function ArenaLive({ src }: { src: string }) {
  const key = liveArenaKey(src)
  const ref = useRef<HTMLCanvasElement | null>(null)
  const [on, setOn] = useState(false)
  const [ready, setReady] = useState(false)
  const [off, setOff] = useState(gaveUp)
  useEffect(() => {
    const sync = () => setOn(isLiveArenaOn() && !isReducedMotionEnabled())
    sync()
    const manual = () => { gaveUp = false; setOff(false); sync() }   // žaidėjas perjungė pats – bandom iš naujo
    window.addEventListener('rvn:livearena', manual)
    window.addEventListener('rvn:bgfx', sync)
    const un = subscribeSettings(sync)
    return () => { window.removeEventListener('rvn:livearena', manual); window.removeEventListener('rvn:bgfx', sync); un() }
  }, [])
  const active = !!key && on && !off
  useEffect(() => {
    setReady(false)
    if (!active || !key || !ref.current) return
    return run(ref.current, key, src, () => setReady(true), () => { gaveUp = true; setOff(true) })
  }, [active, key, src])
  if (!active) return null
  // key: pasikeitus arenai – nauja drobė (senos kontekstas paleistas)
  return <canvas key={src} ref={ref} data-testid="arena-live" data-ready={ready ? '1' : '0'} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: ready ? 1 : 0, transition: 'opacity 0.8s' }} />
}
