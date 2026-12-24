// ── Web: atidaryta sena versija, o serveryje jau nauja (929) ──────────────────
// Išleidus naują web versiją, senų dalių (/assets/page-*.js) serveryje nebelieka. Atidarytas senas langas,
// pereidamas į dar nekrautą ekraną, gauna „Failed to fetch dynamically imported module". Tada vieną kartą
// persikraunam patys. Android / Steam failai yra įrenginyje – ten šitas neveikia ir nereikalingas.
import { getPlatform } from '@/lib/digital/platform'

const KEY = 'rvn.web.staleReload'

export function isStaleChunkError(err: unknown): boolean {
  const m = String((err as Error | null)?.message ?? err)
  return /dynamically imported module|Importing a module script failed|module script|Unable to preload CSS/i.test(m)
}

/** true – persikraunama. Ne dažniau kaip kas 60 s, kad neužsisuktų ratu, jei problema kita (pvz. nėra ryšio). */
export function reloadForNewVersion(): boolean {
  if (getPlatform() !== 'web') return false
  try {
    if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < 60_000) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch { return false }
  location.reload()
  return true
}
