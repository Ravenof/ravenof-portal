// ── create-checkout (Supabase Edge Function, Deno) ───────────────────────────
// POST { productId, origin, lang, waiver } su vartotojo JWT → { url } (Stripe Checkout).
// Web klientui (play.ravenof.lt) ir PC programai (origin 'desktop' → po apmokėjimo rodomas /pay.html).
// TEST raktas (sk_test_/rk_test_) → pirkti gali tik admin / tester: bandomoji kortelė duoda tikrus rubinus. Svečias (anoniminė paskyra) pirkti negali → { error: 'guest' }.
// Rubinus suteikia NE ši funkcija, o stripe-webhook (po apmokėjimo).
// ENV (Supabase secrets):
//   STRIPE_SECRET_KEY            sk_test_… / sk_live_…
//   CHECKOUT_ALLOWED_ORIGINS     (nebūtina) kableliais, numatyta: play.ravenof.lt, beta.play.ravenof.lt, localhost:5173
//   STRIPE_AUTOMATIC_TAX         (nebūtina) 'false' išjungia Stripe Tax (numatyta – įjungta)
//   STRIPE_INVOICES              (nebūtina) 'true' – Stripe sukuria sąskaitą (PDF) kiekvienam pirkimui
import { createClient } from 'npm:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, 'content-type': 'application/json' } })

const DEFAULT_ORIGINS = ['https://play.ravenof.lt', 'https://beta.play.ravenof.lt', 'http://localhost:5173']
const allowedOrigins = () => (Deno.env.get('CHECKOUT_ALLOWED_ORIGINS')?.split(',').map((s) => s.trim()).filter(Boolean)) ?? DEFAULT_ORIGINS

const WAIVER = {
  lt: 'Apmokėdamas sutinki, kad skaitmeninis turinys (rubinai) būtų pateiktas iš karto, ir supranti, kad dėl to prarandi teisę atsisakyti pirkimo per 14 dienų.',
  en: 'By paying you agree that the digital content (rubies) is delivered immediately and you acknowledge that you thereby lose your 14-day right of withdrawal.',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: { user } } = await admin.auth.getUser(token)
  if (!user) return json({ error: 'unauthorized' }, 401)
  if (user.is_anonymous) return json({ error: 'guest' })

  const body = await req.json().catch(() => null) as { productId?: string; origin?: string; lang?: string; waiver?: boolean } | null
  if (!body?.productId) return json({ error: 'bad request' }, 400)
  if (body.waiver !== true) return json({ error: 'waiver required' }, 400)

  const { data: prod } = await admin.from('iap_products').select('product_id, stripe_price_id, active').eq('product_id', body.productId).maybeSingle()
  if (!prod?.active || !prod.stripe_price_id) return json({ error: 'product not available' }, 400)

  const key = Deno.env.get('STRIPE_SECRET_KEY')
  if (!key) return json({ error: 'stripe not configured' }, 500)

  if (!/^(sk|rk)_live_/.test(key)) {
    const { data: me } = await admin.from('profiles').select('role').eq('id', user.id).maybeSingle()
    if (me?.role !== 'admin' && me?.role !== 'tester') return json({ error: 'not available yet' }, 403)
  }

  const desktop = body.origin === 'desktop'
  const origin = allowedOrigins().includes(body.origin ?? '') ? body.origin! : 'https://play.ravenof.lt'
  const lang = body.lang === 'lt' ? 'lt' : 'en'
  const acceptedAt = new Date().toISOString()

  const f = new URLSearchParams()
  f.set('mode', 'payment')
  f.set('line_items[0][price]', prod.stripe_price_id)
  f.set('line_items[0][quantity]', '1')
  f.set('success_url', desktop ? `${origin}/pay.html?s=ok&l=${lang}` : `${origin}/digital?rvn_checkout=ok&session_id={CHECKOUT_SESSION_ID}`)
  f.set('cancel_url', desktop ? `${origin}/pay.html?s=cancel&l=${lang}` : `${origin}/digital?rvn_checkout=cancel`)
  f.set('expires_at', String(Math.floor(Date.now() / 1000) + 31 * 60))   // Stripe minimumas – 30 min
  f.set('metadata[client]', desktop ? 'desktop' : 'web')
  f.set('client_reference_id', user.id)
  if (user.email) f.set('customer_email', user.email)
  f.set('locale', lang)
  f.set('metadata[user_id]', user.id)
  f.set('metadata[product_id]', prod.product_id)
  f.set('metadata[waiver_accepted_at]', acceptedAt)
  f.set('payment_intent_data[metadata][user_id]', user.id)
  f.set('payment_intent_data[metadata][product_id]', prod.product_id)
  f.set('custom_text[submit][message]', WAIVER[lang])
  if (Deno.env.get('STRIPE_AUTOMATIC_TAX') !== 'false') f.set('automatic_tax[enabled]', 'true')
  if (Deno.env.get('STRIPE_INVOICES') === 'true') f.set('invoice_creation[enabled]', 'true')

  const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: f.toString(),
  })
  const j = await r.json()
  if (!r.ok || !j.url) {
    console.error('checkout create failed', r.status, JSON.stringify(j).slice(0, 800))
    return json({ error: j?.error?.message ?? 'stripe error' }, 502)
  }
  return json({ url: j.url, id: j.id })
})
