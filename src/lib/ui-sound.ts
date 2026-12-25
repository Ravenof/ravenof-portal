import { getSharedAudioCtx, isSfxDead, playSfxUrl, sfxExists } from '@/lib/sfxPlayer'
// ── Globalus portalo UI garso variklis ────────────────────────────────────────
// FILE-FIRST: kiekvienas garsas pirmiausia bando paleisti mp3 iš /public/sounds/ui/
// (su atsitiktiniais variantais, pvz. card-place-1.mp3 / -2 / -3). Jei failo nėra –
// fallback į sintezuotą Web Audio garsą (kad veiktų ir be assetų). Įkėlus mp3 failus,
// kodo keisti nereikia. Synth lieka tik kaip atsarga.
//
// Naudojimas: import { playCardPick, isUiSoundEnabled, toggleUiSound } from '@/lib/ui-sound'

const STORAGE_KEY = 'ravenof-sound-enabled'

// ── Būsena ────────────────────────────────────────────────────────────────────
let _enabled: boolean | null = null
const _listeners = new Set<(enabled: boolean) => void>()

function readStored(): boolean {
  if (typeof window === 'undefined') return true
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    return raw === null ? true : raw === '1'
  } catch {
    return true
  }
}

export function isUiSoundEnabled(): boolean {
  if (_enabled === null) _enabled = readStored()
  return _enabled
}

export function setUiSoundEnabled(value: boolean): void {
  _enabled = value
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? '1' : '0')
  } catch { /* tyliai */ }
  _listeners.forEach((cb) => cb(value))
}

export function toggleUiSound(): boolean {
  const next = !isUiSoundEnabled()
  setUiSoundEnabled(next)
  return next
}

/** Prenumerata — grąžina unsubscribe funkciją. */
export function subscribeUiSound(cb: (enabled: boolean) => void): () => void {
  _listeners.add(cb)
  return () => { _listeners.delete(cb) }
}

// ── FILE-FIRST mp3 sluoksnis ──────────────────────────────────────────────────
// Kiekvienam efektui galima padėti kelis variantų failus; grojamas atsitiktinis.
// Failo nesant – iškart pereinama prie synth fallback (ir tas URL pažymimas „dead",
// kad nebebandytume). Vienas HTMLAudio elementas per URL (pakartotinis naudojimas).

const sfxLast = new Map<string, string>()

/** Bando groti random mp3 variantą (tik iš manifeste esančių); jei nėra – sintezuotas fallback. */
function sfx(candidates: string[], volume: number, synth: () => void): void {
  if (typeof window === 'undefined' || !isUiSoundEnabled()) return
  const live = candidates.filter((u) => sfxExists(u) && !isSfxDead(u))
  if (live.length === 0) { synth(); return }

  const setKey = candidates[0]
  let url = live[Math.floor(Math.random() * live.length)]
  if (live.length > 1) {
    const last = sfxLast.get(setKey)
    for (let i = 0; i < 3 && url === last; i++) url = live[Math.floor(Math.random() * live.length)]
  }
  sfxLast.set(setKey, url)
  playSfxUrl(url, volume, { onFail: synth })
}

// Variantų manifestas — įkelk atitinkamus failus į public/sounds/ui/ (žr. README).
const UI = '/sounds/ui'
const RX = '/sounds/reaction'
const BT = '/sounds/battle'

const SFX = {
  hover:     [`${UI}/hover-1.mp3`, `${UI}/hover-2.mp3`],
  cardPick:  [`${UI}/card-pick-1.mp3`, `${UI}/card-pick-2.mp3`, `${UI}/card-pick-3.mp3`],
  cardPlace: [`${UI}/card-place-1.mp3`, `${UI}/card-place-2.mp3`, `${UI}/card-place-3.mp3`],
  cardFlip:  [`${UI}/card-flip-1.mp3`, `${UI}/card-flip-2.mp3`],
  uiClick:   [`${UI}/ui-click-1.mp3`, `${UI}/ui-click-2.mp3`],
  success:   [`${UI}/success.mp3`],
  error:     [`${UI}/error.mp3`],
  mapZoom:   [`${UI}/map-zoom.mp3`],
  panelOpen: [`${UI}/panel-open.mp3`],
  discovery: [`${UI}/discovery.mp3`],
  shuffle:   [`${UI}/shuffle-1.mp3`, `${UI}/shuffle-2.mp3`],
  cardDraw:  [`${UI}/card-draw-1.mp3`, `${UI}/card-draw-2.mp3`, `${UI}/card-draw-3.mp3`],
  // Reakcijų grandinė (game-feel fazė 3) — iki 3 variantų kiekvienam.
  reactionLaunch:  [`${RX}/launch.mp3`, `${RX}/launch-1.mp3`, `${RX}/launch-2.mp3`],
  reactionImpact:  [`${RX}/impact.mp3`, `${RX}/impact-1.mp3`, `${RX}/impact-2.mp3`],
  reactionTighten: [`${RX}/tighten.mp3`, `${RX}/tighten-1.mp3`],
  reactionShatter: [`${RX}/shatter.mp3`, `${RX}/shatter-1.mp3`, `${RX}/shatter-2.mp3`],
  // ŽMK prezentacija (game-feel fazė 7)
  zmkCrit:   [`${BT}/zmk-crit.mp3`, `${BT}/zmk-crit-1.mp3`],
  zmkFizzle: [`${BT}/zmk-fizzle.mp3`],
}

// ── Audio kontekstas (synth fallback) ─────────────────────────────────────────
let _noiseBuffer: AudioBuffer | null = null

// Vienas AudioContext visam portalui (sintezė + failų buferiai) – žr. sfxPlayer.ts
function getCtx(): AudioContext | null { return getSharedAudioCtx() }

function withCtx(fn: (ctx: AudioContext) => void): void {
  if (!isUiSoundEnabled()) return
  const ctx = getCtx()
  if (!ctx) return
  if (ctx.state === 'running') {
    fn(ctx)
  } else {
    ctx.resume().then(() => fn(ctx)).catch(() => {})
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (!_noiseBuffer) {
    const len = Math.floor(ctx.sampleRate * 0.5)
    _noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = _noiseBuffer.getChannelData(0)
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
  }
  return _noiseBuffer
}

// ── Sintezės primityvai (fallback) ────────────────────────────────────────────

function tone(
  freq: number, endFreq: number, type: OscillatorType,
  duration: number, gainVal: number, startOffset = 0,
): void {
  withCtx((ctx) => {
    try {
      const t0 = ctx.currentTime + startOffset
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.type = type
      osc.frequency.setValueAtTime(freq, t0)
      osc.frequency.exponentialRampToValueAtTime(Math.max(endFreq, 1), t0 + duration)
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(gainVal, t0 + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
      osc.start(t0)
      osc.stop(t0 + duration + 0.02)
    } catch { /* tyliai */ }
  })
}

function swish(
  duration: number, fromFreq: number, toFreq: number, gainVal: number, startOffset = 0,
): void {
  withCtx((ctx) => {
    try {
      const t0 = ctx.currentTime + startOffset
      const src = ctx.createBufferSource()
      src.buffer = getNoiseBuffer(ctx)
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.Q.value = 1.2
      filter.frequency.setValueAtTime(fromFreq, t0)
      filter.frequency.exponentialRampToValueAtTime(toFreq, t0 + duration)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(gainVal, t0 + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
      src.connect(filter)
      filter.connect(gain)
      gain.connect(ctx.destination)
      src.start(t0)
      src.stop(t0 + duration + 0.02)
    } catch { /* tyliai */ }
  })
}

// Synth fallback'ai (privatūs)
function _synthHover(): void { tone(1900, 2100, 'triangle', 0.025, 0.04) }
function _synthPick(): void { swish(0.12, 600, 2600, 0.22) }
function _synthPlace(): void { swish(0.09, 2000, 500, 0.18); tone(150, 90, 'sine', 0.07, 0.22, 0.02) }
function _synthFlip(): void { swish(0.18, 500, 3500, 0.26) }
function _synthClick(): void { tone(900, 700, 'square', 0.035, 0.06) }
function _synthSuccess(): void { tone(523, 659, 'sine', 0.12, 0.14); tone(659, 880, 'sine', 0.14, 0.12, 0.1) }
function _synthError(): void { tone(180, 110, 'sawtooth', 0.16, 0.16) }
function _synthImpact(): void { tone(175, 52, 'sine', 0.15, 0.5); swish(0.08, 2800, 320, 0.34) }
function _synthMapZoom(): void { swish(0.1, 400, 900, 0.06) }
function _synthPanelOpen(): void { swish(0.14, 700, 2200, 0.12) }
function _synthDiscovery(): void { tone(523, 784, 'sine', 0.18, 0.14); tone(784, 1047, 'sine', 0.22, 0.12, 0.14); swish(0.3, 1500, 4000, 0.08, 0.05) }
function _synthShuffle(): void {
  swish(0.07, 900, 2200, 0.14); swish(0.07, 700, 1900, 0.13, 0.08)
  swish(0.07, 1000, 2400, 0.14, 0.16); swish(0.07, 800, 2000, 0.12, 0.24); swish(0.12, 600, 1600, 0.16, 0.34)
}
function _synthDraw(): void { swish(0.13, 800, 3000, 0.2); tone(1200, 1600, 'triangle', 0.04, 0.05, 0.06) }

// ── Viešas API — file-first su synth fallback ─────────────────────────────────

let _lastHover = 0
let _lastZoom = 0

/** Subtilus „tik" užvedus pelę ant kortos (throttled). */
export function playCardHover(): void {
  const now = Date.now()
  if (now - _lastHover < 90) return
  _lastHover = now
  sfx(SFX.hover, 0.3, _synthHover)
}

/** Kortos paėmimas. */
export function playCardPick(): void { sfx(SFX.cardPick, 0.5, _synthPick) }

/** Kortos padėjimas. */
export function playCardPlace(): void { sfx(SFX.cardPlace, 0.55, _synthPlace) }

/** Kortos apvertimas. */
export function playCardFlip(): void { sfx(SFX.cardFlip, 0.5, _synthFlip) }

/** Bendras UI paspaudimas. */
export function playUiClick(): void { sfx(SFX.uiClick, 0.4, _synthClick) }

/** Sėkmė. */
export function playSuccess(): void { sfx(SFX.success, 0.5, _synthSuccess) }

/** Klaida. */
export function playError(): void { sfx(SFX.error, 0.5, _synthError) }
export function playImpact(): void { _synthImpact() }

/** Žemėlapio zoom (throttled). */
export function playMapZoom(): void {
  const now = Date.now()
  if (now - _lastZoom < 160) return
  _lastZoom = now
  sfx(SFX.mapZoom, 0.35, _synthMapZoom)
}

/** Panelės/markerio atidarymas. */
export function playPanelOpen(): void { sfx(SFX.panelOpen, 0.45, _synthPanelOpen) }

/** Lokacijos atradimas. */
export function playDiscovery(): void { sfx(SFX.discovery, 0.5, _synthDiscovery) }

/** Kaladės maišymas. */
export function playShuffle(): void { sfx(SFX.shuffle, 0.5, _synthShuffle) }

/** Kortos traukimas. */
export function playCardDraw(): void { sfx(SFX.cardDraw, 0.5, _synthDraw) }

// ── Reakcijų grandinės + ŽMK garsai (game-feel fazės 3 ir 7) ─────────────────
// File-first: public/sounds/reaction/*.mp3 ir public/sounds/battle/zmk-*.mp3.
// Kol failų nėra – sintezė (žaidimas privalo skambėti ir be assetų).

/** Grandinės paleidimas: platus swoosh su krentančiu tonu. */
function _synthReactionLaunch(): void {
  swish(0.26, 400, 2600, 0.24)
  tone(320, 140, 'sawtooth', 0.18, 0.10, 0.02)
}
/** Metalinis smūgis: trumpas transientas + skambantis obertonas. */
function _synthReactionImpact(): void {
  tone(2100, 900, 'square', 0.05, 0.16)
  tone(430, 210, 'triangle', 0.22, 0.20, 0.01)
  swish(0.07, 3000, 700, 0.30)
}
/** Susiveržimas: kylantis girgždesys (grandinė įsitempia). */
function _synthReactionTighten(): void {
  swish(0.34, 700, 1500, 0.16)
  tone(180, 340, 'sawtooth', 0.32, 0.12)
}
/** Sudužimas: triukšmo burst su ilgesniu gesimu + žemas bumbtelėjimas. */
function _synthReactionShatter(): void {
  swish(0.42, 5200, 500, 0.34)
  tone(150, 44, 'sine', 0.30, 0.34, 0.01)
  swish(0.16, 1800, 4200, 0.14, 0.05)
}
/** ŽMK ×2 (Kritinis smūgis): žemas „slam" + kylantis blyksnis. */
function _synthZmkCrit(): void {
  tone(90, 40, 'sine', 0.34, 0.50)
  swish(0.20, 800, 5200, 0.26, 0.02)
  tone(1046, 1568, 'triangle', 0.16, 0.14, 0.06)
}
/** ŽMK ×0 (Visiška nesėkmė): fizzle – užgesęs, be smūgio. */
function _synthZmkFizzle(): void {
  swish(0.28, 2600, 220, 0.16)
  tone(300, 90, 'sine', 0.24, 0.10, 0.02)
}

/** Čempiono aukos žiedo pildymasis: kylantis tonas (p = 0…1). */
export function playTributeCharge(p: number): void { if (isUiSoundEnabled()) tone(190 + p * 380, 210 + p * 430, 'triangle', 0.12, 0.05) }
export function playReactionLaunch(): void { sfx(SFX.reactionLaunch, 0.45, _synthReactionLaunch) }
export function playReactionImpact(): void { sfx(SFX.reactionImpact, 0.5, _synthReactionImpact) }
export function playReactionTighten(): void { sfx(SFX.reactionTighten, 0.4, _synthReactionTighten) }
export function playReactionShatter(): void { sfx(SFX.reactionShatter, 0.55, _synthReactionShatter) }
export function playZmkCrit(): void { sfx(SFX.zmkCrit, 0.6, _synthZmkCrit) }
export function playZmkFizzle(): void { sfx(SFX.zmkFizzle, 0.45, _synthZmkFizzle) }

// ── Kovos įvykių sintezės atsargos (756+: garsų auditas 2026-09 / 2026-11) ────
// Tylūs, trumpi – skamba tik kol public/sounds/battle/ nėra atitinkamo mp3.
export function synthBuff(): void { tone(520, 780, 'sine', 0.16, 0.07); tone(780, 1040, 'sine', 0.18, 0.05, 0.07) }
export function synthDebuff(): void { tone(420, 210, 'triangle', 0.22, 0.07); swish(0.16, 1400, 300, 0.05) }
export function synthGold(): void { tone(1568, 1568, 'triangle', 0.06, 0.06); tone(2093, 2093, 'triangle', 0.09, 0.05, 0.05) }
export function synthPuff(): void { swish(0.2, 900, 180, 0.12); tone(120, 70, 'sine', 0.12, 0.1) }
export function synthTurnStart(): void { tone(196, 196, 'sine', 0.5, 0.12); tone(392, 392, 'sine', 0.42, 0.06, 0.02); tone(588, 588, 'sine', 0.3, 0.03, 0.03) }
export function synthTurnStartEnemy(): void { tone(147, 139, 'sine', 0.45, 0.09); tone(294, 277, 'sine', 0.36, 0.04, 0.02) }
export function synthTurnEnd(): void { swish(0.2, 1800, 500, 0.08) }
export function synthReturnHand(): void { swish(0.24, 500, 2800, 0.14) }
export function synthShieldUp(): void { tone(330, 660, 'sine', 0.3, 0.08); tone(660, 990, 'sine', 0.3, 0.04, 0.05) }
export function synthShieldBreak(): void { swish(0.14, 5200, 1400, 0.16); tone(1800, 600, 'triangle', 0.12, 0.06) }
export function synthStatusBurn(): void { swish(0.3, 700, 3200, 0.12) }
export function synthStatusPoison(): void { swish(0.34, 2600, 900, 0.09); tone(260, 180, 'sine', 0.2, 0.04, 0.05) }
export function synthStatusStun(): void { tone(900, 300, 'square', 0.12, 0.05); tone(1300, 1300, 'triangle', 0.18, 0.04, 0.1) }
export function synthStatusSilence(): void { swish(0.26, 3000, 250, 0.1) }
export function synthFatigue(): void { tone(110, 60, 'sine', 0.22, 0.2); swish(0.1, 600, 200, 0.08) }
// 761: kovos pabaiga ir žemas HP
export function synthVictory(): void { tone(523, 523, 'triangle', 0.16, 0.1); tone(659, 659, 'triangle', 0.16, 0.1, 0.13); tone(784, 784, 'triangle', 0.18, 0.1, 0.26); tone(1047, 1047, 'triangle', 0.5, 0.12, 0.4); tone(523, 523, 'sine', 0.6, 0.06, 0.4) }
export function synthDefeat(): void { tone(392, 370, 'triangle', 0.3, 0.09); tone(311, 294, 'triangle', 0.34, 0.09, 0.26); tone(196, 147, 'sine', 0.9, 0.12, 0.54) }
export function synthHeartbeat(): void { tone(68, 46, 'sine', 0.13, 0.22); tone(60, 40, 'sine', 0.15, 0.16, 0.2) }
