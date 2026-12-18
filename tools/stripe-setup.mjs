// ── Ravenof: Stripe produktų ir kainų sukūrimas (7 rubinų paketai) ───────────
// Sukuria (arba randa jau sukurtus) Stripe Product + Price kiekvienam iap_products paketui:
//   EUR, kaina SU PVM (tax_behavior=inclusive – Stripe Tax iš jos išskiria PVM pagal šalį),
//   tax_code txcd_10000000 (elektroninės paslaugos), metadata.rvn_product_id = product_id.
// Kainos tos pačios kaip Google Play / Steam (0,99 … 99,99 €).
// Rezultatas: tools/stripe-prices.sql – paleisti Supabase SQL Editor'iuje (įrašo stripe_price_id).
//
// Naudojimas:  node tools/stripe-setup.mjs        (raktas STRIPE_SECRET_KEY iš .env.publish.local)
//   sk_test_… → test mode kainos;  sk_live_… → tikros. Test ir live price_id skiriasi –
//   perjungiant į live paleisti dar kartą su live raktu ir vėl įvykdyti SQL.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

for (const f of ['.env.publish.local', '.env.local', '.env']) {
  if (!existsSync(f)) continue
  for (const line of readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
}
const KEY = process.env.STRIPE_SECRET_KEY
if (!KEY) { console.error('[X] Trūksta STRIPE_SECRET_KEY faile .env.publish.local'); process.exit(1) }
const LIVE = KEY.startsWith('sk_live_')

// Tas pats sąrašas kaip supabase/migrations/20261123_rubies_iap_packs.sql
const PACKS = [
  ['ravenof.rubies.100', 100, 99], ['ravenof.rubies.200', 200, 199], ['ravenof.rubies.500', 525, 499],
  ['ravenof.rubies.1000', 1100, 999], ['ravenof.rubies.2000', 2300, 1999], ['ravenof.rubies.5000', 6000, 4999],
  ['ravenof.rubies.10000', 12500, 9999],
]

async function api(method, p, params) {
  const r = await fetch(`https://api.stripe.com/v1/${p}`, {
    method,
    headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: params ? new URLSearchParams(params).toString() : undefined,
  })
  const j = await r.json()
  if (!r.ok) throw new Error(`${method} ${p}: ${j?.error?.message ?? r.status}`)
  return j
}

console.log(`Stripe ${LIVE ? 'LIVE' : 'TEST'} režimas`)
const sql = [`-- Stripe ${LIVE ? 'LIVE' : 'TEST'} kainos (${new Date().toISOString()}) – paleisti Supabase SQL Editor'iuje`]
for (const [pid, rubies, cents] of PACKS) {
  const found = await api('GET', `products/search?query=${encodeURIComponent(`metadata['rvn_product_id']:'${pid}'`)}`)
  let product = found.data?.[0]
  if (!product) {
    product = await api('POST', 'products', {
      name: `Ravenof – ${rubies} rubinų / rubies`,
      description: `${rubies} rubinų žaidime Ravenof (skaitmeninė valiuta)`,
      tax_code: 'txcd_10000000',
      'metadata[rvn_product_id]': pid,
    })
    console.log(`+ produktas ${pid} → ${product.id}`)
  }
  const prices = await api('GET', `prices?product=${product.id}&active=true&limit=20`)
  let price = prices.data.find((p) => p.currency === 'eur' && p.unit_amount === cents && p.tax_behavior === 'inclusive')
  if (!price) {
    price = await api('POST', 'prices', { product: product.id, currency: 'eur', unit_amount: String(cents), tax_behavior: 'inclusive', 'metadata[rvn_product_id]': pid })
    console.log(`+ kaina ${pid} ${(cents / 100).toFixed(2)} € → ${price.id}`)
  } else console.log(`= ${pid} ${(cents / 100).toFixed(2)} € → ${price.id}`)
  sql.push(`update public.iap_products set stripe_price_id = '${price.id}' where product_id = '${pid}';`)
}
writeFileSync('tools/stripe-prices.sql', sql.join('\n') + '\n')
console.log('\nOK → tools/stripe-prices.sql (atidaryk, nukopijuok ir paleisk Supabase SQL Editor\'iuje)')
