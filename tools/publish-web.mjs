// ── Ravenof: web kliento (play.ravenof.lt) publikavimas į Vercel ─────────────
// Tas pats apps/digital kodas kaip APK / EXE, bet WEB režimu (RAVENOF_WEB=1):
//   • build → apps/digital/dist-web (NE dist – OTA bundle'as nepaliečiamas),
//   • media ne dist'e, o Cloudflare R2 (NEXT_PUBLIC_MEDIA_BASE, tools/publish-media-r2.mjs),
//   • Vercel deploy (preview) + alias į domeną.
//
// Naudojimas (Windows, repo šaknyje; patogiau per web-release.bat):
//   node tools/publish-web.mjs beta        # build + deploy → https://beta.play.ravenof.lt (testeriams)
//   node tools/publish-web.mjs prod        # TAS PATS paskutinis beta deploy'us → https://play.ravenof.lt (be naujo build'o)
//   node tools/publish-web.mjs rollback    # play.ravenof.lt grąžinamas į ankstesnį prod deploy'ų
//   node tools/publish-web.mjs status      # kas dabar kur
//   papildomai: --skip-build (beta be build'o), --dry (tik parodyti)
//
// .env.publish.local (gitignored):
//   VERCEL_TOKEN=...                 (vercel.com → Account Settings → Tokens)
//   VERCEL_ORG_ID=team_... | user id (Project → Settings → General → Team/Owner ID)
//   VERCEL_WEB_PROJECT_ID=prj_...    (atskiras projektas „ravenof-play")
//   VERCEL_SCOPE=...                 (nebūtina: komandos slug, jei aliasui reikia --scope)
//   RAVENOF_WEB_MEDIA_BASE=https://media.ravenof.lt/   (R2 viešas domenas)
//   RAVENOF_WEB_BETA_DOMAIN=beta.play.ravenof.lt  RAVENOF_WEB_PROD_DOMAIN=play.ravenof.lt  (nebūtina)
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const DIST = path.resolve(ROOT, 'apps/digital/dist-web')
const STATE = path.resolve(ROOT, 'tools/.web-deploys.json')
const isWin = process.platform === 'win32'

for (const f of ['.env.publish.local', '.env.local', '.env']) {
  if (!existsSync(f)) continue
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
const argv = process.argv.slice(2)
const cmd = argv.find((a) => !a.startsWith('--')) ?? 'status'
const has = (k) => argv.includes(k)
const DRY = has('--dry')
const die = (m) => { console.error('\n[X] ' + m); process.exit(1) }

// Projektas „ravenof-play" (komanda „ravenof") – ID ne slapti, todėl numatyti čia.
// Prisijungimas: VERCEL_TOKEN (nebūtina) ARBA vienkartinis `npx vercel login`.
const TOKEN = process.env.VERCEL_TOKEN
const ORG = process.env.VERCEL_ORG_ID ?? 'team_fOqdK9sgN4RY2UlHc3exJK4R'
const PROJECT = process.env.VERCEL_WEB_PROJECT_ID ?? 'prj_T12CYfSPIc5aFB3JN900xRh6BRgQ'
const SCOPE = process.env.VERCEL_SCOPE
// 948: savas R2 domenas (ravenof.lt DNS – Cloudflare). Atsarginis: https://pub-4ebf0e4525d549b188591534ac1f248e.r2.dev/
const MEDIA_BASE = process.env.RAVENOF_WEB_MEDIA_BASE ?? 'https://media.ravenof.lt/'
const BETA = process.env.RAVENOF_WEB_BETA_DOMAIN ?? 'beta.play.ravenof.lt'
const PROD = process.env.RAVENOF_WEB_PROD_DOMAIN ?? 'play.ravenof.lt'

const VERSION = (readFileSync(path.resolve(ROOT, 'src/lib/version.ts'), 'utf8').match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1] ?? '?'

const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : { beta: [], prod: [] }
const save = () => { if (!DRY) writeFileSync(STATE, JSON.stringify(state, null, 2) + '\n') }

function run(bin, args, env = {}, capture = false, cwd = undefined) {
  const r = spawnSync(isWin ? `${bin}.cmd` : bin, args, { stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit', shell: isWin, cwd, env: { ...process.env, ...env } })
  return { status: r.status, out: capture ? String(r.stdout ?? '') : '' }
}
// Kelyje yra tarpas ("Ravenof kortų portalas") – su shell:true jis skyla į kelis argumentus,
// todėl deploy'us leidžiamas IŠ dist-web aplanko (cwd), be kelio argumento.
function vercel(args, capture = false, cwd = undefined) {
  const extra = [...(TOKEN ? ['--token', TOKEN] : []), '--scope', SCOPE ?? 'ravenof']
  return run('npx', ['--yes', 'vercel@latest', ...args, ...extra], { VERCEL_ORG_ID: ORG, VERCEL_PROJECT_ID: PROJECT }, capture, cwd)
}
function alias(url, domain) {
  console.log(`→ alias ${url}  →  https://${domain}`)
  if (DRY) return
  const r = vercel(['alias', 'set', url, domain])
  if (r.status !== 0) die(`Nepavyko priskirti ${domain}. Ar domenas pridėtas prie Vercel projekto / paskyros (Settings → Domains)?`)
}

if (cmd === 'status') {
  console.log(`APP_VERSION: ${VERSION}`)
  console.log(`beta (${BETA}):`, state.beta.at(-1) ?? '—')
  console.log(`prod (${PROD}):`, state.prod.at(-1) ?? '—')
  process.exit(0)
}

if (cmd === 'beta') {
  if (!has('--skip-build')) {
    console.log(`[1/3] Web build – versija ${VERSION}, media: ${MEDIA_BASE}`)
    const b = run('npm', ['run', 'app:build'], { RAVENOF_WEB: '1', NEXT_PUBLIC_MEDIA_BASE: MEDIA_BASE })
    if (b.status !== 0) die('Web build nepavyko – nieko nepublikuota.')
  } else console.log('[1/3] Build praleistas (--skip-build)')
  if (!existsSync(path.join(DIST, 'index.html'))) die('apps/digital/dist-web/index.html nėra.')
  if (!existsSync(path.join(DIST, 'vercel.json'))) die('dist-web/vercel.json nėra – build ne WEB režimu?')
  if (existsSync(path.join(DIST, 'media')) && statSync(path.join(DIST, 'media')).isDirectory()) die('dist-web/media neturi būti (media eina į R2).')

  console.log('[2/3] Vercel deploy (preview)…')
  if (DRY) { console.log('   (dry) vercel deploy apps/digital/dist-web'); process.exit(0) }
  const d = vercel(['deploy', '--yes'], true, DIST)
  const url = (d.out.match(/https:\/\/[^\s]+\.vercel\.app/g) ?? []).at(-1)
  if (d.status !== 0 || !url) die('Vercel deploy nepavyko.')
  console.log(`   ${url}`)

  console.log(`[3/3] ${BETA}`)
  alias(url, BETA)
  state.beta.push({ url, version: VERSION, at: new Date().toISOString() })
  state.beta = state.beta.slice(-20)
  save()
  console.log(`\nOK: https://${BETA} = versija ${VERSION}. Patikrinus – node tools/publish-web.mjs prod`)
  process.exit(0)
}

if (cmd === 'prod') {
  const last = state.beta.at(-1)
  if (!last) die('Dar nėra beta deploy\'aus – pirma: node tools/publish-web.mjs beta')
  if (state.prod.at(-1)?.url === last.url) { console.log(`${PROD} jau rodo ${last.url} (versija ${last.version}).`); process.exit(0) }
  alias(last.url, PROD)
  state.prod.push({ ...last, at: new Date().toISOString() })
  state.prod = state.prod.slice(-20)
  save()
  console.log(`\nOK: https://${PROD} = versija ${last.version}`)
  process.exit(0)
}

if (cmd === 'rollback') {
  if (state.prod.length < 2) die('Nėra ankstesnio prod deploy\'aus, į kurį grįžti.')
  const prev = state.prod.at(-2)
  alias(prev.url, PROD)
  state.prod.push({ ...prev, at: new Date().toISOString(), rollback: true })
  save()
  console.log(`\nOK: https://${PROD} grąžintas į versiją ${prev.version}`)
  process.exit(0)
}

die(`Nežinoma komanda: ${cmd} (beta | prod | rollback | status)`)
