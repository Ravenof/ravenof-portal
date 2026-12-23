// ── stripe-webhook (Supabase Edge Function, Deno) ────────────────────────────
// Stripe → POST (be vartotojo JWT; deploy'inti su --no-verify-jwt). Parašas tikrinamas
// STRIPE_WEBHOOK_SECRET (whsec_…). Įvykiai (Stripe Dashboard → Webhooks):
//   checkout.session.completed, checkout.session.async_payment_succeeded → suteikti rubinus
//   charge.refunded, charge.dispute.created                                → atimti rubinus
// Idempotentiška: rvn_grant_purchase (platform 'web', external_id = session id) ir
// rvn_revoke_purchase (tik status 'granted' → 'refunded').
import { createClient } from 'npm:@supabase/supabase-js@2'

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const enc = new TextEncoder()

async function hmacHex(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(msg)))
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('')
}
function safeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let d = 0
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return d === 0
}
async function verify(raw: string, header: string | null, secret: string): Promise<boolean> {
  if (!header) return false
  const parts = header.split(',').map((p) => p.split('='))
  const t = parts.find(([k]) => k === 't')?.[1]
  const v1s = parts.filter(([k]) => k === 'v1').map(([, v]) => v)
  if (!t || v1s.length === 0) return false
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false
  const expected = await hmacHex(secret, `${t}.${raw}`)
  return v1s.some((v) => safeEq(v, expected))
}

type Session = {
  id: string; payment_status: string; client_reference_id?: string | null; amount_total?: number; currency?: string
  payment_intent?: string | null; metadata?: Record<string, string>; customer_details?: { country?: string | null; email?: string | null } | null
  total_details?: { amount_tax?: number } | null
}

async function grant(s: Session, live: boolean): Promise<Response> {
  if (s.payment_status !== 'paid') return new Response('not paid yet', { status: 200 })
  const userId = s.client_reference_id || s.metadata?.user_id
  const productId = s.metadata?.product_id
  if (!userId || !productId) { console.error('session without user/product', s.id); return new Response('missing metadata', { status: 200 }) }
  if (!live) {   // test mode – tikri rubinai tik testuotojams
    const { data: me } = await admin.from('profiles').select('role').eq('id', userId).maybeSingle()
    if (me?.role !== 'admin' && me?.role !== 'tester') return new Response('test payment ignored', { status: 200 })
  }
  const raw = {
    livemode: live, client: s.metadata?.client ?? 'web',
    session: s.id, payment_intent: s.payment_intent ?? null, amount_total: s.amount_total, currency: s.currency,
    amount_tax: s.total_details?.amount_tax ?? null, country: s.customer_details?.country ?? null,
    waiver_accepted_at: s.metadata?.waiver_accepted_at ?? null,
  }
  const { error } = await admin.rpc('rvn_grant_purchase', { p_user: userId, p_platform: 'web', p_product: productId, p_external: s.id, p_raw: raw })
  if (error) { console.error('grant failed', s.id, error.message); return new Response('grant failed', { status: 500 }) }
  if (s.payment_intent) await admin.from('purchases').update({ payment_ref: s.payment_intent }).eq('platform', 'web').eq('external_id', s.id)
  return new Response('granted', { status: 200 })
}

async function revoke(paymentIntent: string | null | undefined, reason: string): Promise<Response> {
  if (!paymentIntent) return new Response('no payment intent', { status: 200 })
  const { data: p } = await admin.from('purchases').select('external_id').eq('platform', 'web').eq('payment_ref', paymentIntent).maybeSingle()
  if (!p) { console.warn('revoke: purchase not found', paymentIntent); return new Response('not found', { status: 200 }) }
  const { error } = await admin.rpc('rvn_revoke_purchase', { p_platform: 'web', p_external: p.external_id, p_reason: reason })
  if (error) { console.error('revoke failed', paymentIntent, error.message); return new Response('revoke failed', { status: 500 }) }
  return new Response('revoked', { status: 200 })
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 })
  const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET')
  if (!secret) return new Response('webhook secret missing', { status: 500 })
  const raw = await req.text()
  if (!(await verify(raw, req.headers.get('stripe-signature'), secret))) return new Response('bad signature', { status: 400 })
  const evt = JSON.parse(raw) as { type: string; livemode?: boolean; data: { object: Record<string, unknown> } }
  const obj = evt.data.object
  switch (evt.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded':
      return grant(obj as unknown as Session, evt.livemode === true)
    case 'charge.refunded':
      // dalinis grąžinimas (refunded = false) rubinų neatima – sprendžia adminas
      if (obj.refunded !== true) { console.warn('partial refund', obj.payment_intent); return new Response('partial refund', { status: 200 }) }
      return revoke(obj.payment_intent as string | null, 'refund')
    case 'charge.dispute.created':
      return revoke(obj.payment_intent as string | null, 'dispute')
    default:
      return new Response('ignored', { status: 200 })
  }
})
