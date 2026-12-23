// ── Ravenof: Stripe prijungimas viena komanda (stripe-setup.bat) ─────────────
//   stripe-setup.bat          klausia Stripe Secret key ir padaro viską:
//     1. Stripe Tax patikra   2. 7 rubinų paketai (Product + Price, EUR su PVM)
//     3. webhook'as           4. Supabase secrets + edge fn create-checkout, stripe-webhook
//     5. kainų ID į DB (iap_products.stripe_price_id)
//   sk_test_… – bandomasis režimas (pirkti gali tik admin / tester), sk_live_… – tikri pinigai.
//   Perėjus į live – ta pati komanda su live raktu.
//   stripe-setup.bat open     atidaryti pirkimus visiems (tik su live raktu nustačius)
//   stripe-setup.bat close    vėl tik admin / tester
//   stripe-setup.bat status
// Raktas laikomas tik atmintyje ir Supabase secrets, į repo ar .env nerašomas.
// Reikia .env.local: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY.
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import readline from 'node:readline'

const ENV = {}
for (const f of ['.env.local', '.env']) {
  if (!existsSync(f)) continue
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !ENV[m[1]]) ENV[m[1]] = m[2].trim().replace(/^["']|["']$/g, '')
  }
}
// Tinklo pertrūkiai: kol dirba Supabase CLI, serveris uždaro nenaudojamą ryšį ir pirma užklausa krenta – kartojam.
async function net(url, opt) {
  for (let i = 1; ; i++) {
    try { return await fetch(url, opt) }
    catch (e) {
      if (i >= 6) die(`Nepavyko susisiekti su ${new URL(url).hostname}: ${e?.cause?.code ?? e?.message}. Patikrink internetą ir paleisk dar kartą.`)
      await new Promise((res) => setTimeout(res, i * 700))
    }
  }
}
const die = (m) => { console.error('\n[X] ' + m); process.exit(1) }
const SB = ENV.NEXT_PUBLIC_SUPABASE_URL, SRK = ENV.SUPABASE_SERVICE_ROLE_KEY
if (!SB || !SRK) die('.env.local trūksta NEXT_PUBLIC_SUPABASE_URL arba SUPABASE_SERVICE_ROLE_KEY')
const REF = new URL(SB).hostname.split('.')[0]
const HOOK_URL = `${SB}/functions/v1/stripe-webhook`
const EVENTS = ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'charge.refunded', 'charge.dispute.created']

// ── Supabase REST (service role) ─────────────────────────────────────────────
async function db(method, path, body, prefer) {
  const r = await net(`${SB}/rest/v1/${path}`, { method, body: body ? JSON.stringify(body) : undefined,
    headers: { apikey: SRK, ...(SRK.startsWith('sb_') ? {} : { authorization: `Bearer ${SRK}` }), 'content-type': 'application/json', ...(prefer ? { prefer } : {}) } })
  const t = await r.text()
  if (!r.ok) throw new Error(`DB ${path.split('?')[0]}: ${r.status} ${t.slice(0, 200)}`)
  return t ? JSON.parse(t) : null
}
const getCfg = async () => (await db('GET', 'economy_config?key=eq.web_pay&select=value'))[0]?.value ?? { enabled: false, live: false }
const setCfg = (value) => db('POST', 'economy_config?on_conflict=key', [{ key: 'web_pay', value }], 'resolution=merge-duplicates')

const cmd = process.argv[2]
if (cmd === 'status' || cmd === 'open' || cmd === 'close') {
  const c = await getCfg()
  if (cmd === 'open' && !c.live) die('Kol kas prijungtas bandomasis režimas. Pirma paleisk stripe-setup.bat su sk_live_ raktu.')
  if (cmd !== 'status') { c.enabled = cmd === 'open'; await setCfg(c) }
  console.log(`Stripe: ${c.live ? 'LIVE (tikri pinigai)' : 'bandomasis režimas'} · pirkti gali ${c.enabled ? 'VISI' : 'tik admin / tester'}`)
  process.exit(0)
}

function ask(q, hidden) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  if (hidden) { let shown = false; rl._writeToOutput = (s) => { if (!shown) { process.stdout.write(q); shown = true } else if (/[\r\n]/.test(s)) process.stdout.write('\n') } }
  return new Promise((res) => rl.question(q, (a) => { rl.close(); res(a.trim()) }))
}
const KEY = await ask('Įklijuok Stripe Secret key (sk_test_… arba sk_live_…, ekrane nesimatys) ir spausk Enter: ', true)
if (!/^(sk|rk)_(test|live)_\w+$/.test(KEY)) die('Tai ne Secret key. Jis prasideda sk_test_ arba sk_live_ (ne pk_).')
const LIVE = /^(sk|rk)_live_/.test(KEY)

// Tas pats sąrašas kaip supabase/migrations/20261123_rubies_iap_packs.sql
const PACKS = [
  ['ravenof.rubies.100', 100, 99], ['ravenof.rubies.200', 200, 199], ['ravenof.rubies.500', 525, 499],
  ['ravenof.rubies.1000', 1100, 999], ['ravenof.rubies.2000', 2300, 1999], ['ravenof.rubies.5000', 6000, 4999],
  ['ravenof.rubies.10000', 12500, 9999],
]

async function api(method, p, params) {
  const r = await net(`https://api.stripe.com/v1/${p}`, {
    method,
    headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/x-www-form-urlencoded', ...(method === 'POST' ? { 'idempotency-key': randomUUID() } : {}) },
    body: params ? new URLSearchParams(params).toString() : undefined,
  })
  const j = await r.json()
  if (!r.ok) throw new Error(`${method} ${p}: ${j?.error?.message ?? r.status}`)
  return j
}

console.log(`\nStripe ${LIVE ? 'LIVE – tikri pinigai' : 'bandomasis režimas'}`)

// ── 1. Stripe Tax ────────────────────────────────────────────────────────────
console.log('\n[1/5] PVM (Stripe Tax)')
const tax = await api('GET', 'tax/settings')
const regs = tax.status === 'active' ? (await api('GET', 'tax/registrations?status=active&limit=100')).data : []
const taxOk = tax.status === 'active' && regs.length > 0
if (taxOk) console.log(`  = veikia, registracijos: ${regs.map((r) => r.country).join(', ')}`)
else {
  const miss = tax.status !== 'active' ? 'neužpildytas įmonės adresas' : 'nepridėta nė viena registracija (LT ir ES OSS)'
  if (LIVE) die(`Stripe Tax neparuoštas: ${miss}. Stripe → Tax → Settings / Registrations. Be to PVM nebūtų skaičiuojamas.`)
  console.log(`  ! ${miss} – bandymams PVM skaičiavimas išjungtas. Prieš live būtina sutvarkyti (Stripe → Tax).`)
}

// ── 2. Paketai ───────────────────────────────────────────────────────────────
console.log('\n[2/5] Rubinų paketai')
const priceIds = {}
const products = []
for (let after = ''; ;) {
  const page = await api('GET', `products?active=true&limit=100${after && `&starting_after=${after}`}`)
  products.push(...page.data)
  if (!page.has_more) break
  after = page.data.at(-1).id
}
for (const [pid, rubies, cents] of PACKS) {
  let product = products.find((p) => p.metadata?.rvn_product_id === pid)
  if (!product) product = await api('POST', 'products', {
    name: `Ravenof – ${rubies} rubinų / rubies`, description: `${rubies} rubinų žaidime Ravenof (skaitmeninė valiuta)`,
    tax_code: 'txcd_10000000', 'metadata[rvn_product_id]': pid,
  })
  const prices = await api('GET', `prices?product=${product.id}&active=true&limit=20`)
  const price = prices.data.find((p) => p.currency === 'eur' && p.unit_amount === cents && p.tax_behavior === 'inclusive')
    ?? await api('POST', 'prices', { product: product.id, currency: 'eur', unit_amount: String(cents), tax_behavior: 'inclusive', 'metadata[rvn_product_id]': pid })
  priceIds[pid] = price.id
  console.log(`  = ${String(rubies).padStart(5)} rubinų  ${(cents / 100).toFixed(2)} €`)
}

// ── 3. Edge funkcijos (pirma kodas, tada raktai) ─────────────────────────────
console.log('\n[3/5] Supabase funkcijos')
const sb = (args) => spawnSync(`npx --yes supabase@latest ${args}`, { stdio: 'inherit', shell: true }).status === 0
const loggedIn = spawnSync('npx --yes supabase@latest projects list', { stdio: 'ignore', shell: true }).status === 0
if (!loggedIn) { console.log('  Reikia vieną kartą prisijungti prie Supabase – atsidarys naršyklė.'); if (!sb('login')) die('Supabase prisijungimas nepavyko.') }
for (const fn of ['create-checkout', 'stripe-webhook']) if (!sb(`functions deploy ${fn} --no-verify-jwt --use-api --yes --project-ref ${REF}`)) die(`Nepavyko įkelti ${fn}`)

// ── 4. Webhook'as + raktai ───────────────────────────────────────────────────
console.log('\n[4/5] Webhook\'as ir raktai')
const old = (await api('GET', 'webhook_endpoints?limit=100')).data.filter((h) => h.url === HOOK_URL)
const hookParams = { url: HOOK_URL, description: 'Ravenof rubinai' }
EVENTS.forEach((e, i) => { hookParams[`enabled_events[${i}]`] = e })
const hook = await api('POST', 'webhook_endpoints', hookParams)
const TMP = '.env.stripe-setup.local'
let ok = false
try {
  writeFileSync(TMP, `STRIPE_SECRET_KEY=${KEY}\nSTRIPE_WEBHOOK_SECRET=${hook.secret}\nSTRIPE_AUTOMATIC_TAX=${taxOk}\n`, { mode: 0o600 })
  ok = sb(`secrets set --env-file ${TMP} --yes --project-ref ${REF}`)
} finally { try { unlinkSync(TMP) } catch { /* */ } }
if (!ok) { await api('DELETE', `webhook_endpoints/${hook.id}`).catch(() => {}); die('Nepavyko įrašyti Supabase secrets.') }
for (const h of old) await api('DELETE', `webhook_endpoints/${h.id}`)   // seno parašo nebežinom – keičiam nauju

// ── 5. DB ────────────────────────────────────────────────────────────────────
console.log('\n[5/5] Kainos į žaidimą')
for (const [pid, id] of Object.entries(priceIds)) {
  const rows = await db('PATCH', `iap_products?product_id=eq.${pid}`, { stripe_price_id: id }, 'return=representation')
  if (rows.length !== 1) die(`iap_products nėra ${pid}`)
}
await setCfg({ enabled: false, live: LIVE })
const ping = await net(`${SB}/functions/v1/create-checkout`, { method: 'POST', headers: { apikey: ENV.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? ENV.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? '' } })
console.log(`  funkcija atsako: ${ping.status === 401 ? 'gerai' : ping.status}`)
console.log(LIVE
  ? '\nOK. Prijungta LIVE. Nusipirk mažiausią paketą savo paskyra, patikrink, tada: stripe-setup.bat open'
  : '\nOK. Prijungtas bandomasis režimas. Žaidime su admin / tester paskyra: Parduotuvė → Rubinai, kortelė 4242 4242 4242 4242.')
process.exit(0)
