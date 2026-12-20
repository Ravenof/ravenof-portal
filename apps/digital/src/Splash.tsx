// ── Paleidimo splash: Kaukas Games intro → Ravenof intro → žaidimas ──────────
// Rodomas vieną kartą per paleidimą (Electron / Android / naršyklė):
//   1. studijos intro – /brand/kaukas-games-intro.mp4 (4,0 s, su garsu), juodas fonas;
//   2. Ravenof intro – /brand/ravenof-intro.mp4 (5,2 s, su garsu);
//   3. visas ekranas išnyksta ir lieka žaidimas.
// Abu klipai groja tame pačiame <video> elemente (vienas dekoderis; iPhone garso leidimas
// galioja elementui): Kaukas išnyksta į juodą, pakeičiamas src, Ravenof prasideda iš tamsos.
// Naršyklėje (web klientas) seka prasideda tik paspaudus „Žaisti" (WebShell vartai
// išsiunčia 'rvn:audio-unlock') – be paspaudimo naršyklė neleidžia garso, o intro
// grotų po vartais. Iki tol Splash nieko nerodo (vartai patys turi Ravenof logo).
// Intro niekada neužrakina paleidimo:
//   • klipas neužsikrauna / nepasileidžia per 2,5 s / klaida → praleidžiamas
//     (vietoj Ravenof klipo tada rodomas statinis logo ~1,8 s, kaip iki 905);
//   • garsas be gesto neleidžiamas → grojama be garso;
//   • bakstelėjimas, pelės paspaudimas ar Esc / Enter / tarpas → praleidžia dabartinį klipą.
// Kol groja intro, meniu muzika nutildyta (setMusicScale 0); grąžinama, kai splash ima nykti.
// Ne 16:9 ekranuose (telefonai 20:9, 16:10) video rodomas visas (be apkarpymo), o laisvos
// juostos nuspalvinamos video krašto spalva: Kaukas – juoda, Ravenof – keičiasi kartu su
// klipu (#010306 → #18151b), kraštai suliejami kauke.
// Nesiremia tinklu: failai bundle'e (public/brand). Android'e prieš tai dar matomas
// natyvus splash (statinis Ravenof logo, ~0,8 s) – jis keičiamas tik su nauju APK/AAB.
import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { getPlatform } from '@/lib/digital/platform'
import { setMusicScale } from '@/lib/game/musicManager'
import { getSfxVolume } from '@/lib/settings'
import { isUiSoundEnabled } from '@/lib/ui-sound'

const CLIPS = {
  kaukas: { src: '/brand/kaukas-games-intro.mp4', maxMs: 6500 }, // klipas 4,0 s
  ravenof: { src: '/brand/ravenof-intro.mp4', maxMs: 8500 }, // klipas 5,2 s
} as const
type Clip = keyof typeof CLIPS
type Phase = 'wait' | Clip | 'logo' | 'out' | 'done'
const isClip = (p: Phase): p is Clip => p === 'kaukas' || p === 'ravenof'

const LOGO_SRC = '/brand/ravenof-logo.png'
// Permatomas 1×1 – kad Android WebView nerodytų savo pilko „play" paveikslėlio, kol video kraunasi.
const BLANK_POSTER = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

const START_TIMEOUT_MS = 2500 // per tiek klipas turi pradėti groti, kitaip praleidžiam
const CLIP_FADE_MS = 300 // Kaukas išnyksta į juodą / Ravenof įsižiebia
const SKIP_GUARD_MS = 400 // klipo pradžioje praleidimas dar neveikia (paleidimo paspaudimas, dvigubas bakstelėjimas)
const MIN_MS = 1800 // statinio logo (atsarginio varianto) trukmė
const FADE_MS = 550 // viso splash išnykimas

// Ravenof klipo fonas: iki ~2,3 s beveik juodas, iki ~4,25 s pereina į žaidimo foną.
const RVN_MS = 5200
const RVN_BG_START = '#010306'
const RVN_BG_END = '#18151b'
const CSS = `@keyframes rvnIntroBg{0%,44%{background-color:${RVN_BG_START}}82%,100%{background-color:${RVN_BG_END}}}
@keyframes rvnSplashIn{0%{opacity:0;transform:scale(.92)}100%{opacity:1;transform:scale(1)}}
@keyframes rvnSplashGlow{0%,100%{opacity:.35}50%{opacity:.7}}`
const fadeEdges = (dir: 'right' | 'bottom') => {
  const g = `linear-gradient(to ${dir}, transparent 0, #000 5%, #000 95%, transparent 100%)`
  return { WebkitMaskImage: g, maskImage: g }
}

/** Kviečiama main.tsx PRIEŠ pirmą render'į – kad meniu muzika nespėtų suskambėti prieš intro. */
export function armSplash(): void { setMusicScale(0) }

export function Splash() {
  const [phase, setPhase] = useState<Phase>(() => (getPlatform() === 'web' ? 'wait' : 'kaukas'))
  const [veil, setVeil] = useState(false) // video paslėptas (perėjimas tarp klipų)
  const [rvnPlaying, setRvnPlaying] = useState(false) // Ravenof klipas groja → fono spalvos animacija
  const [fallback, setFallback] = useState(false) // Ravenof klipas nepasileido → statinis logo
  const videoRef = useRef<HTMLVideoElement | null>(null)

  // Naršyklė: laukiam „Žaisti" paspaudimo; klipai tuo tarpu pasiimami į HTTP kešą.
  useEffect(() => {
    if (phase !== 'wait') return
    setMusicScale(0)
    void fetch(CLIPS.kaukas.src).catch(() => {})
    void fetch(CLIPS.ravenof.src).catch(() => {})
    // flushSync – kad video.play() būtų iškviestas dar to paties paspaudimo metu (iPhone garso taisyklė).
    const on = () => flushSync(() => setPhase('kaukas'))
    window.addEventListener('rvn:audio-unlock', on, { once: true })
    return () => window.removeEventListener('rvn:audio-unlock', on)
  }, [phase])

  // Klipo grojimas (Kaukas, tada Ravenof)
  useEffect(() => {
    if (!isClip(phase)) return
    const clip = phase
    setMusicScale(0)
    const v = videoRef.current
    const t0 = performance.now()
    let closed = false
    let started = false
    let nextTimer: number | undefined
    // ok = klipas parodytas arba žaidėjo praleistas; !ok = nepasileido
    const finish = (ok: boolean) => {
      if (closed) return
      closed = true
      try { v?.pause() } catch { /* nieko */ }
      if (clip === 'kaukas') { setVeil(true); nextTimer = window.setTimeout(() => setPhase('ravenof'), CLIP_FADE_MS) }
      else if (ok) setPhase('out')
      else { setFallback(true); setPhase('logo') }
    }
    const canSkip = () => performance.now() - t0 > SKIP_GUARD_MS
    const onPlaying = () => { started = true; setVeil(false); if (clip === 'ravenof') setRvnPlaying(true) }
    const onEnded = () => finish(true)
    const onError = () => finish(false)
    const onPointer = () => { if (canSkip()) finish(true) }
    const onKey = (e: KeyboardEvent) => { if (canSkip() && (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ')) finish(true) }
    const startTimer = window.setTimeout(() => { if (!started) finish(false) }, START_TIMEOUT_MS)
    const maxTimer = window.setTimeout(() => finish(started), CLIPS[clip].maxMs)
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    if (clip === 'ravenof') new Image().src = LOGO_SRC // atsarginis statinis logo – iš anksto
    if (!v || v.error) finish(false)
    else {
      v.addEventListener('playing', onPlaying)
      v.addEventListener('ended', onEnded)
      v.addEventListener('error', onError)
      v.muted = !isUiSoundEnabled()
      v.volume = Math.max(0, Math.min(1, getSfxVolume()))
      const retryMuted = () => { if (closed) return; v.muted = true; v.play().catch(() => finish(false)) }
      try { v.play().catch(retryMuted) } catch { finish(false) }
    }
    return () => {
      closed = true
      window.clearTimeout(startTimer); window.clearTimeout(maxTimer); window.clearTimeout(nextTimer)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
      if (v) {
        v.removeEventListener('playing', onPlaying)
        v.removeEventListener('ended', onEnded)
        v.removeEventListener('error', onError)
      }
    }
  }, [phase])

  // Atsarginis statinis logo → išnykimas
  useEffect(() => {
    if (phase === 'logo') {
      setMusicScale(1)
      const a = window.setTimeout(() => setPhase('out'), MIN_MS)
      return () => window.clearTimeout(a)
    }
    if (phase === 'out') {
      setMusicScale(1)
      const b = window.setTimeout(() => setPhase('done'), FADE_MS)
      return () => window.clearTimeout(b)
    }
  }, [phase])

  if (phase === 'wait' || phase === 'done') return null
  const clip: Clip = phase === 'kaukas' ? 'kaukas' : 'ravenof'
  const rvn = clip === 'ravenof'
  const showVideo = isClip(phase) || (phase === 'out' && !fallback)
  return (
    <div aria-hidden style={{
      position: 'fixed', inset: 0, zIndex: 9999, display: 'grid', placeItems: 'center', overflow: 'hidden',
      backgroundColor: rvn ? RVN_BG_START : '#000', animation: rvn && rvnPlaying ? `rvnIntroBg ${RVN_MS}ms linear both` : undefined,
      opacity: phase === 'out' ? 0 : 1, transition: `opacity ${FADE_MS}ms ease`, pointerEvents: phase === 'out' ? 'none' : 'auto',
    }}>
      <style>{CSS}</style>
      {showVideo && (
        // Dėžutė lygiai video dydžio (16:9, telpa į ekraną) – kad kaukė lietų tikrus video kraštus.
        <div style={{ width: 'min(100vw, 177.78vh)', aspectRatio: '16 / 9', opacity: veil ? 0 : 1, transition: `opacity ${CLIP_FADE_MS}ms ease`, ...(rvn ? fadeEdges('right') : null) }}>
          <video ref={videoRef} src={CLIPS[clip].src} poster={BLANK_POSTER} playsInline preload="auto"
            style={{ width: '100%', height: '100%', display: 'block', ...(rvn ? fadeEdges('bottom') : null) }} />
        </div>
      )}
      {fallback && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'radial-gradient(70% 60% at 50% 50%, #221a2c 0%, #0a0a0f 70%)' }}>
          <div style={{ position: 'absolute', width: '60vmin', height: '60vmin', borderRadius: '50%', background: 'radial-gradient(circle, rgba(212,163,59,.22), transparent 65%)', animation: 'rvnSplashGlow 2.4s ease-in-out infinite' }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO_SRC} alt="Ravenof" draggable={false}
            style={{ position: 'relative', width: 'min(62vw, 520px)', maxHeight: '48vh', objectFit: 'contain', filter: 'drop-shadow(0 12px 40px rgba(0,0,0,.8))', animation: 'rvnSplashIn .9s cubic-bezier(.2,.8,.3,1) both' }} />
        </div>
      )}
    </div>
  )
}
