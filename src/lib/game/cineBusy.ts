// Kiek dar truks šiuo metu rodomas komikso intarpas (iškvietimo / gebėjimo).
// TutorialGame pažymi pradžią, mokymų režisierius laukia, kol intarpas baigsis,
// kad replikos, rėmeliai ir kitas žingsnis neatsirastų ant komikso.
let until = 0
export function markCineBusy(ms: number): void {
  if (typeof performance === 'undefined' || ms <= 0) return
  until = Math.max(until, performance.now() + ms)
}
export function cineBusyLeft(): number {
  if (typeof performance === 'undefined') return 0
  return Math.max(0, until - performance.now())
}
