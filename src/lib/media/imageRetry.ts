// ── Nepavykusių paveikslų pakartojimas (922) ─────────────────────────────────
// Naršyklė neatsisiųsto <img> pati nebekartoja: vienas ryšio trūktelėjimas ar
// serverio „per daug užklausų“ (r2.dev) palikdavo kortą kovos lauke be paveikslo
// iki kovos pabaigos. Vienas klausytojas visam žaidimui, komponentų keisti nereikia.
//
// 2-as bandymas ima iš pirminio šaltinio (Supabase), jei failas ėjo iš R2 ar
// vietinio aplanko – adresą grąžina mediaShim (__RAVENOF_MEDIA_ORIGIN__).

const DELAYS = [600, 1500, 4000, 10000]
const isMedia = (src: string) => src.includes('/storage/v1/') || src.includes('/card-images/') || /\/(cards|avatars)\//.test(src)

type Try = { url: string; n: number }
const tries = new WeakMap<HTMLImageElement, Try>()
const bare = (u: string) => u.split('#')[0].replace(/\?direct=1$/, '')

function onError(e: Event) {
  const img = e.target
  if (!(img instanceof HTMLImageElement) || !img.src || !isMedia(img.src)) return
  const failed = img.src
  const prev = tries.get(img)
  const origin = (window as unknown as { __RAVENOF_MEDIA_ORIGIN__?: (u: string) => string | null }).__RAVENOF_MEDIA_ORIGIN__
  // tas pats paveikslas (ir per atsarginį šaltinį) – tęsiam skaičiavimą; kitas – iš naujo
  const same = prev && (bare(failed) === prev.url || bare(failed) === origin?.(prev.url))
  const t: Try = same ? prev : { url: bare(failed), n: 0 }
  tries.set(img, t)
  if (t.n >= DELAYS.length) return
  const n = ++t.n
  setTimeout(() => {
    if (!img.isConnected || img.src !== failed) return     // komponentas jau rodo kitą vaizdą
    const direct = n % 2 === 0 ? origin?.(t.url) : null
    // „#“ dalis priverčia naršyklę bandyti iš naujo, bet kešo raktas lieka tas pats
    img.src = direct ? `${direct}?direct=1` : `${t.url}#r${n}`
  }, DELAYS[n - 1])
}

let installed = false
export function installImageRetry(): void {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('error', onError, true)          // <img> klaidos nekyla (bubble), tik capture
}
