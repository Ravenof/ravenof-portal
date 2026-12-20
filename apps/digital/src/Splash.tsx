// ── Paleidimo splash: Kaukas Games intro → Ravenof logo → žaidimas ───────────
// Rodomas vieną kartą per paleidimą (Electron / Android / naršyklė):
//   1. studijos intro – /brand/kaukas-games-intro.mp4 (4 s, su garsu) juodame fone;
//   2. Ravenof logo ~1.8 s: tamsus fonas su švelniu švytėjimu, logotipas įsižiebia;
//   3. visas ekranas išnyksta ir lieka žaidimas.
// Naršyklėje (web klientas) seka prasideda tik paspaudus „Žaisti" (WebShell vartai
// išsiunčia 'rvn:audio-unlock') – be paspaudimo naršyklė neleidžia garso, o intro
// grotų po vartais. Iki tol Splash nieko nerodo (vartai patys turi Ravenof logo).
// Intro niekada neužrakina paleidimo:
//   • video neužsikrauna / nepasileidžia per 2,5 s / klaida → iškart Ravenof logo;
//   • garsas be gesto neleidžiamas → grojama be garso;
//   • bakstelėjimas, pelės paspaudimas ar Esc / Enter / tarpas → intro praleidžiamas.
// Kol groja intro, meniu muzika nutildyta (setMusicScale 0), su Ravenof logo – grąžinama.
// Nesiremia tinklu: abu failai bundle'e (public/brand). Android'e prieš tai dar
// matomas natyvus splash (Ravenof logo, ~0,8 s) – jis keičiamas tik su nauju APK/AAB.
import { useEffect, useRef, useState } from 'react'
import { getPlatform } from '@/lib/digital/platform'
import { setMusicScale } from '@/lib/game/musicManager'
import { getSfxVolume } from '@/lib/settings'
import { isUiSoundEnabled } from '@/lib/ui-sound'

const INTRO_SRC = '/brand/kaukas-games-intro.mp4'
const LOGO_SRC = '/brand/ravenof-logo.png'
// Permatomas 1×1 – kad Android WebView nerodytų savo pilko „play" paveikslėlio, kol video kraunasi.
const BLANK_POSTER = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='

const INTRO_START_TIMEOUT_MS = 2500 // per tiek video turi pradėti groti, kitaip praleidžiam
const INTRO_MAX_MS = 6500 // kietas limitas (pats video – 4 s)
const INTRO_FADE_MS = 350 // intro sluoksnis išnyksta, ir tik tada įsižiebia Ravenof logo (be dviejų logotipų persidengimo)
const SKIP_GUARD_MS = 400 // pirmos akimirkos – praleidimas dar neveikia (kad nesuveiktų paleidimo paspaudimas)
const MIN_MS = 1800
const FADE_MS = 550

type Phase = 'wait' | 'intro' | 'in' | 'out' | 'done'

/** Kviečiama main.tsx PRIEŠ pirmą render'į – kad meniu muzika nespėtų suskambėti prieš intro. */
export function armSplash(): void { setMusicScale(0) }

export function Splash() {
  const [phase, setPhase] = useState<Phase>(() => (getPlatform() === 'web' ? 'wait' : 'intro'))
  const [introOff, setIntroOff] = useState(false)
  const videoRef = useRef<HTMLVideoElement | null>(null)

  // Naršyklė: laukiam „Žaisti" paspaudimo; video tuo tarpu pasiimamas į HTTP kešą.
  useEffect(() => {
    if (phase !== 'wait') return
    setMusicScale(0)
    void fetch(INTRO_SRC).catch(() => {})
    const on = () => setPhase('intro')
    window.addEventListener('rvn:audio-unlock', on, { once: true })
    return () => window.removeEventListener('rvn:audio-unlock', on)
  }, [phase])

  // Studijos intro
  useEffect(() => {
    if (phase !== 'intro') return
    setMusicScale(0)
    const v = videoRef.current
    const t0 = performance.now()
    let closed = false
    let started = false
    const finish = () => { if (closed) return; closed = true; setPhase('in') }
    const canSkip = () => performance.now() - t0 > SKIP_GUARD_MS
    const onPlaying = () => { started = true }
    const onPointer = () => { if (canSkip()) finish() }
    const onKey = (e: KeyboardEvent) => { if (canSkip() && (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ')) finish() }
    const startTimer = window.setTimeout(() => { if (!started) finish() }, INTRO_START_TIMEOUT_MS)
    const maxTimer = window.setTimeout(finish, INTRO_MAX_MS)
    window.addEventListener('pointerdown', onPointer)
    window.addEventListener('keydown', onKey)
    new Image().src = LOGO_SRC // Ravenof logo – iš anksto, kad po intro pasirodytų be vėlavimo
    if (!v) finish()
    else {
      v.addEventListener('playing', onPlaying)
      v.addEventListener('ended', finish)
      v.addEventListener('error', finish)
      v.muted = !isUiSoundEnabled()
      v.volume = Math.max(0, Math.min(1, getSfxVolume()))
      const retryMuted = () => { if (closed) return; v.muted = true; v.play().catch(finish) }
      try { v.play().catch(retryMuted) } catch { finish() }
    }
    return () => {
      closed = true
      window.clearTimeout(startTimer); window.clearTimeout(maxTimer)
      window.removeEventListener('pointerdown', onPointer)
      window.removeEventListener('keydown', onKey)
      if (v) {
        v.removeEventListener('playing', onPlaying)
        v.removeEventListener('ended', finish)
        v.removeEventListener('error', finish)
        try { v.pause() } catch { /* nieko */ }
      }
    }
  }, [phase])

  // Ravenof logo → išnykimas
  useEffect(() => {
    if (phase === 'in') {
      setMusicScale(1)
      const a = window.setTimeout(() => setIntroOff(true), INTRO_FADE_MS)
      const b = window.setTimeout(() => setPhase('out'), INTRO_FADE_MS + MIN_MS)
      return () => { window.clearTimeout(a); window.clearTimeout(b) }
    }
    if (phase === 'out') {
      const c = window.setTimeout(() => setPhase('done'), FADE_MS)
      return () => window.clearTimeout(c)
    }
  }, [phase])

  if (phase === 'wait' || phase === 'done') return null
  const showIntro = phase === 'intro' || (phase === 'in' && !introOff)
  return (
    <div aria-hidden style={{
      position: 'fixed', inset: 0, zIndex: 9999, background: '#0a0a0f',
      opacity: phase === 'out' ? 0 : 1, transition: `opacity ${FADE_MS}ms ease`, pointerEvents: phase === 'out' ? 'none' : 'auto',
    }}>
      {phase !== 'intro' && (
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'radial-gradient(70% 60% at 50% 50%, #221a2c 0%, #0a0a0f 70%)' }}>
          <style>{`@keyframes rvnSplashIn{0%{opacity:0;transform:scale(.92)}100%{opacity:1;transform:scale(1)}}@keyframes rvnSplashGlow{0%,100%{opacity:.35}50%{opacity:.7}}`}</style>
          <div style={{ position: 'absolute', width: '60vmin', height: '60vmin', borderRadius: '50%', background: 'radial-gradient(circle, rgba(212,163,59,.22), transparent 65%)', animation: 'rvnSplashGlow 2.4s ease-in-out infinite' }} />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={LOGO_SRC} alt="Ravenof" draggable={false}
            style={{ position: 'relative', width: 'min(62vw, 520px)', maxHeight: '48vh', objectFit: 'contain', filter: 'drop-shadow(0 12px 40px rgba(0,0,0,.8))', animation: `rvnSplashIn .9s cubic-bezier(.2,.8,.3,1) ${INTRO_FADE_MS}ms both` }} />
        </div>
      )}
      {showIntro && (
        <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: phase === 'intro' ? 1 : 0, transition: `opacity ${INTRO_FADE_MS}ms ease` }}>
          <video ref={videoRef} src={INTRO_SRC} poster={BLANK_POSTER} playsInline preload="auto"
            style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000', display: 'block' }} />
        </div>
      )}
    </div>
  )
}
