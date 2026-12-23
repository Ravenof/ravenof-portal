// ── Kliento platforma: kur sukasi žaidimas ───────────────────────────────────
// 'android' | 'ios'  – Capacitor shell'as (Google Play / App Store)
// 'steam'            – Electron (PC programa: tiesioginis EXE arba Steam, žr. isDirectDesktop)
// 'web'              – paprasta naršyklė (play.ravenof.lt, beta.play.ravenof.lt, Next /digital)
// Nuo platformos priklauso parduotuvė (Play Billing / Steam Wallet / Stripe),
// pilno ekrano elgsena ir diegimo gidas. Vienintelis šaltinis – ši funkcija.
/* eslint-disable @typescript-eslint/no-explicit-any */

export type ClientPlatform = 'android' | 'ios' | 'steam' | 'web'

export function getPlatform(): ClientPlatform {
  if (typeof window === 'undefined') return 'web'
  const w = window as any
  if (w.ravenofDesktop) return 'steam'
  const cap = w.Capacitor
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
    const p = typeof cap.getPlatform === 'function' ? cap.getPlatform() : ''
    if (p === 'ios') return 'ios'
    return 'android'
  }
  return 'web'
}

/** PC programa iš mūsų installerio (NE iš Steam). Steam build'ą pažymi preload.js (`store: 'steam'`, build-steam.bat);
 *  seni EXE be šio lauko – visi tiesioginiai. Steam versijoje moka tik Steam Wallet. */
export function isDirectDesktop(): boolean {
  if (typeof window === 'undefined') return false
  const d = (window as any).ravenofDesktop
  return !!d && d.store !== 'steam'
}

/** Paprasta naršyklė (ne Capacitor, ne Electron). */
export function isWebClient(): boolean { return getPlatform() === 'web' }

/** iPhone / iPod naršyklė (Safari, Chrome iOS ir kt. – visi WebKit). iPad čia NEįeina. */
export function isIPhone(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPhone|iPod/i.test(navigator.userAgent)
}

/** iPad (naujas iPadOS prisistato kaip Mac su lietimu). */
export function isIPad(): boolean {
  if (typeof navigator === 'undefined') return false
  const ua = navigator.userAgent
  return /iPad/i.test(ua) || (/Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1)
}

export function isAndroidBrowser(): boolean {
  if (typeof navigator === 'undefined') return false
  return /Android/i.test(navigator.userAgent)
}

/** Paleista kaip įdiegta web programėlė (iOS „Add to Home Screen" / Android PWA). */
export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false
  const nav = navigator as Navigator & { standalone?: boolean }
  return nav.standalone === true
    || window.matchMedia?.('(display-mode: standalone)').matches
    || window.matchMedia?.('(display-mode: fullscreen)').matches
}

/** Ar naršyklė moka tikrą pilną ekraną (Fullscreen API). iPhone – NE (tik video). */
export function canFullscreen(): boolean {
  if (typeof document === 'undefined') return false
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }
  return !isIPhone() && (typeof el.requestFullscreen === 'function' || typeof el.webkitRequestFullscreen === 'function')
}

export function isFullscreen(): boolean {
  if (typeof document === 'undefined') return false
  const d = document as Document & { webkitFullscreenElement?: Element | null }
  return !!(document.fullscreenElement || d.webkitFullscreenElement)
}

/** Įjungia pilną ekraną (tik iš vartotojo paspaudimo!) ir bando užrakinti gulsčią orientaciją. */
export async function enterFullscreen(): Promise<boolean> {
  if (!canFullscreen() || isFullscreen()) return isFullscreen()
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void }
  try {
    if (typeof el.requestFullscreen === 'function') await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions)
    else await el.webkitRequestFullscreen?.()
  } catch { return false }
  // Android Chrome leidžia užrakinti orientaciją tik pilname ekrane; kitur – tyliai nepavyksta.
  try { await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape') } catch { /* nepalaikoma */ }
  return true
}
