// ── Ravenof: ar PC (desktop) gali atsisiųsti bundle'ą? ────────────────────────
// Desktop updater'is (apps/desktop/updater.js) siunčia VISUS failus, kurių nėra EXE viduje, ir
// jei bent vienas neatsisiunčia arba nesutampa jo SHA-256 – visas atnaujinimas tyliai atmetamas.
// Šis skriptas patikrina tą patį iš šalies: paima bundle'o manifestą ir kiekvienam failui, kurio
// nėra desktop baseline'e, patikrina, ar jo nuoroda gyva ir ar dydis sutampa su manifestu.
//   node tools/check-desktop-update.mjs 865          (versija; --hash = dar ir pilnas SHA-256 tikrinimas)
// Rezultatas: ekrane ir faile desktop-update-check.log
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
for (const f of ['.env.publish.local', '.env.local', '.env']) {
  if (!existsSync(f)) continue
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
const out = []
const say = (s = '') => { console.log(s); out.push(s) }
const done = (code) => { writeFileSync(path.resolve(ROOT, 'desktop-update-check.log'), out.join('\n') + '\n'); process.exit(code) }

const args = process.argv.slice(2)
const VERSION = args.find((a) => /^\d+$/.test(a))
const FULL_HASH = args.includes('--hash')
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL
if (!VERSION) { say('Nurodyk versija: node tools/check-desktop-update.mjs 865'); done(1) }
if (!SB_URL) { say('Nerandu NEXT_PUBLIC_SUPABASE_URL (.env.local)'); done(1) }

const manifestUrl = `${SB_URL}/storage/v1/object/public/app-bundles/manifests/${VERSION}.json`
say(`Bundle ${VERSION}  (${new Date().toISOString()})`)
say(`Manifestas: ${manifestUrl}`)
let manifest
try {
  const r = await fetch(manifestUrl, { cache: 'no-store' })
  if (!r.ok) { say(`[X] Manifestas neatsisiuncia: HTTP ${r.status}`); done(1) }
  manifest = await r.json()
} catch (e) { say('[X] Manifestas neatsisiuncia: ' + e.message); done(1) }
const files = manifest.files ?? []

const basePath = path.resolve(ROOT, 'apps/digital/baselines/desktop.json')
const base = existsSync(basePath) ? JSON.parse(readFileSync(basePath, 'utf8')) : { version: '-', files: {} }
const need = files.filter((f) => base.files[f.file_name] !== f.file_hash)
const mb = (n) => (n / 1048576).toFixed(1)
say(`Failu manifeste: ${files.length}; desktop baseline (EXE su ${base.version}) turi ${files.length - need.length}; PC turi atsisiusti ${need.length} (${mb(need.reduce((s, f) => s + (f.size || 0), 0))} MB)`)

const bad = []
let checked = 0
const queue = [...need]
const worker = async () => {
  while (queue.length) {
    const f = queue.shift()
    try {
      if (!/^https:\/\//.test(f.download_url)) { bad.push({ f, why: 'ne https nuoroda' }); continue }
      if (FULL_HASH) {
        const r = await fetch(f.download_url, { cache: 'no-store' })
        if (!r.ok) { bad.push({ f, why: `HTTP ${r.status}` }); continue }
        const got = createHash('sha256').update(Buffer.from(await r.arrayBuffer())).digest('hex')
        if (got !== String(f.file_hash).toLowerCase()) bad.push({ f, why: 'SHA-256 nesutampa (failas saugykloje pakeistas)' })
      } else {
        const r = await fetch(f.download_url, { method: 'HEAD', cache: 'no-store' })
        if (!r.ok) { bad.push({ f, why: `HTTP ${r.status}` }); continue }
        const len = Number(r.headers.get('content-length') || 0)
        if (f.size && len && len !== f.size) bad.push({ f, why: `dydis ${len} != manifeste ${f.size} (failas saugykloje pakeistas)` })
      }
    } catch (e) { bad.push({ f, why: 'tinklo klaida: ' + e.message }) }
    finally { checked++; if (checked % 200 === 0) console.log(`  ... ${checked}/${need.length}`) }
  }
}
await Promise.all(Array.from({ length: 8 }, worker))

say('')
if (!bad.length) {
  say(`[OK] Visi ${need.length} failai pasiekiami${FULL_HASH ? ' ir ju SHA-256 sutampa' : ' ir ju dydziai sutampa'}. Bundle'o failai PC atnaujinimo neblokuoja.`)
  done(0)
}
const inBundles = bad.filter((b) => b.f.download_url.includes('/app-bundles/')).length
say(`[X] Blogu failu: ${bad.length} is ${need.length}  (app-bundles saugykloje: ${inBundles}, originalioje media saugykloje: ${bad.length - inBundles})`)
const byWhy = {}
for (const b of bad) { const k = b.why.replace(/\d{3,}/g, 'N'); byWhy[k] = (byWhy[k] || 0) + 1 }
for (const [k, n] of Object.entries(byWhy)) say(`    ${n} x ${k}`)
say('Pirmi 40:')
for (const b of bad.slice(0, 40)) say(`  ${b.f.file_name}  ->  ${b.why}\n      ${b.f.download_url}`)
done(2)
