// ── Ravenof: media failų kėlimas į Cloudflare R2 (web klientui) ──────────────
// Įkelia apps/digital/media/** (tools/build-media.mjs rezultatas, su manifest.json)
// į R2 bucket'ą. Web klientas (play.ravenof.lt) juos ima iš RAVENOF_WEB_MEDIA_BASE
// (pvz. https://media.ravenof.lt/) – R2 srautas (egress) nemokamas, Supabase / Vercel neapkraunami.
// Kelia TIK naujus / pakeistus failus (lygina dydį su R2 sąrašu); manifest.json – visada.
//
// Naudojimas (Windows, repo šaknyje; patogiau per media-r2.bat):
//   npm run media:build            # pirma atnaujinti apps/digital/media iš Supabase
//   node tools/publish-media-r2.mjs        # įkelti
//   node tools/publish-media-r2.mjs --dry  # tik parodyti, kas būtų įkelta
//
// .env.publish.local:
//   R2_ACCOUNT_ID=...            (Cloudflare → R2 → Account ID)
//   R2_ACCESS_KEY_ID=...  R2_SECRET_ACCESS_KEY=...   (R2 → Manage API tokens → Object Read & Write)
//   R2_BUCKET=ravenof-media      (nebūtina)
// Be priklausomybių: S3 SigV4 pasirašymas su node:crypto.
import { createHash, createHmac } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()
const SRC = path.resolve(ROOT, 'apps/digital/media')
for (const f of ['.env.publish.local', '.env.local', '.env']) {
  if (!existsSync(f)) continue
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
const DRY = process.argv.includes('--dry')
const die = (m) => { console.error('\n[X] ' + m); process.exit(1) }
const ACC = process.env.R2_ACCOUNT_ID ?? 'e688ee4fa2ad718b960be5cb694381dd', AK = process.env.R2_ACCESS_KEY_ID, SK = process.env.R2_SECRET_ACCESS_KEY
const BUCKET = process.env.R2_BUCKET ?? 'ravenof-media'
if (!AK || !SK) die('Trūksta R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY faile .env.publish.local')
if (!existsSync(path.join(SRC, 'manifest.json'))) die('apps/digital/media/manifest.json nėra – pirma: npm run media:build')
const HOST = `${ACC}.r2.cloudflarestorage.com`

// ── SigV4 ────────────────────────────────────────────────────────────────────
const sha = (d) => createHash('sha256').update(d).digest('hex')
const hmac = (k, d) => createHmac('sha256', k).update(d).digest()
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())
const encKey = (k) => k.split('/').map(enc).join('/')
function sign(method, canonicalPath, query, headers) {
  const now = new Date()
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const day = amzDate.slice(0, 8)
  const h = { ...headers, host: HOST, 'x-amz-date': amzDate, 'x-amz-content-sha256': 'UNSIGNED-PAYLOAD' }
  const names = Object.keys(h).map((k) => k.toLowerCase()).sort()
  const lower = Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), String(v).trim()]))
  const qs = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k])}`).join('&')
  const creq = [method, canonicalPath, qs, names.map((n) => `${n}:${lower[n]}\n`).join(''), names.join(';'), 'UNSIGNED-PAYLOAD'].join('\n')
  const scope = `${day}/auto/s3/aws4_request`
  const sts = ['AWS4-HMAC-SHA256', amzDate, scope, sha(creq)].join('\n')
  const kSign = hmac(hmac(hmac(hmac('AWS4' + SK, day), 'auto'), 's3'), 'aws4_request')
  const sig = createHmac('sha256', kSign).update(sts).digest('hex')
  return { ...lower, authorization: `AWS4-HMAC-SHA256 Credential=${AK}/${scope}, SignedHeaders=${names.join(';')}, Signature=${sig}`, qs }
}
async function s3(method, key, query = {}, headers = {}, body) {
  const p = `/${BUCKET}${key ? '/' + encKey(key) : ''}`
  const { qs, ...hdrs } = sign(method, p, query, headers)
  delete hdrs.host
  const r = await fetch(`https://${HOST}${p}${qs ? '?' + qs : ''}`, { method, headers: hdrs, body })
  if (!r.ok) throw new Error(`${method} ${key || '(list)'}: ${r.status} ${(await r.text()).slice(0, 300)}`)
  return r
}

// ── kas jau yra R2 ──────────────────────────────────────────────────────────
async function listRemote() {
  const out = new Map()
  let token
  do {
    const q = { 'list-type': '2', 'max-keys': '1000', ...(token ? { 'continuation-token': token } : {}) }
    const xml = await (await s3('GET', '', q)).text()
    for (const m of xml.matchAll(/<Contents>[\s\S]*?<Key>([\s\S]*?)<\/Key>[\s\S]*?<Size>(\d+)<\/Size>[\s\S]*?<\/Contents>/g)) {
      out.set(m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"), Number(m[2]))
    }
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (xml.match(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/) || [])[1] : undefined
  } while (token)
  return out
}

const TYPES = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.mp4': 'video/mp4', '.webm': 'video/webm', '.json': 'application/json' }
function walk(dir, rel = '') {
  const out = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name
    if (e.isDirectory()) out.push(...walk(path.join(dir, e.name), r))
    else out.push(r)
  }
  return out
}

const files = walk(SRC)
console.log(`[1/3] Vietinių failų: ${files.length}. Skaitau R2 sąrašą (${BUCKET})…`)
const remote = await listRemote()
const todo = files.filter((f) => f === 'manifest.json' || remote.get(f) !== statSync(path.join(SRC, f)).size)
// manifest.json – PASKUTINIS, kad klientai negautų nuorodų į dar neįkeltus failus
todo.sort((a, b) => (a === 'manifest.json') - (b === 'manifest.json'))
const bytes = todo.reduce((s, f) => s + statSync(path.join(SRC, f)).size, 0)
console.log(`[2/3] Kelsiu ${todo.length} failų (${(bytes / 1048576).toFixed(1)} MB), R2 jau yra ${remote.size}.`)
if (DRY) { for (const f of todo.slice(0, 40)) console.log('   ' + f); if (todo.length > 40) console.log(`   … ir dar ${todo.length - 40}`); process.exit(0) }

let done = 0, failed = 0
const upload = async (f) => {
  const ext = path.extname(f).toLowerCase()
  const body = readFileSync(path.join(SRC, f))
  const headers = {
    'content-type': TYPES[ext] ?? 'application/octet-stream',
    'cache-control': f === 'manifest.json' ? 'public, max-age=300' : 'public, max-age=31536000, immutable',
  }
  for (let i = 0; i < 3; i++) {
    try { await s3('PUT', f, {}, headers, body); done++; return } catch (e) { if (i === 2) { failed++; console.error('   [!] ' + e.message) } }
  }
}
const main = todo.filter((f) => f !== 'manifest.json')
for (let i = 0; i < main.length; i += 6) {
  await Promise.all(main.slice(i, i + 6).map(upload))
  if ((i / 6) % 20 === 0) console.log(`   ${done}/${main.length}`)
}
if (failed) die(`${failed} failų nepavyko įkelti – manifest.json NEatnaujintas. Paleisk dar kartą.`)
if (todo.includes('manifest.json')) await upload('manifest.json')
console.log(`[3/3] OK: įkelta ${done} failų. Web klientas media ima iš R2.`)
