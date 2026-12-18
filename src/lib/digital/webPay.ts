// ── Web pirkimai per Stripe Checkout (tik naršyklėje) ────────────────────────
// Steam versijoje – tik Steam Wallet, Android – tik Google Play Billing. Šis kelias
// rodomas TIK paprastoje naršyklėje (getPlatform() === 'web').
// Srautas: create-checkout (edge fn) → Stripe Checkout puslapis → grįžimas į
//   /digital?rvn_checkout=ok&session_id=cs_… → stripe-webhook (edge fn) suteikia rubinus
//   per rvn_grant_purchase (platform 'web', external_id = session id). Klientas tik laukia.
// Kainos – tos pačios kaip Steam / Google Play (iap_products.price_eur, su PVM).
import { createClient } from '@/lib/supabase/client'
import { getLocale } from '@/lib/i18n/core'
import { isWebClient } from '@/lib/digital/platform'

/** true = web pirkimai matomi VISIEMS; false = tik admin / tester (testavimas su Stripe test mode). */
export const WEB_PAY_ENABLED = false

export function webPayAvailable(role?: string | null): boolean {
  return isWebClient() && (WEB_PAY_ENABLED || role === 'admin' || role === 'tester')
}

export type WebCheckoutResult = { ok: true } | { ok: false; reason: 'guest' | 'failed'; message?: string }

/** Sukuria Stripe Checkout sesiją ir nukreipia į apmokėjimo puslapį. waiverAccepted – 14 d. atsisakymo teisės varnelė. */
export async function startWebCheckout(productId: string, waiverAccepted: boolean): Promise<WebCheckoutResult> {
  const sb = createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return { ok: false, reason: 'failed', message: 'not signed in' }
  if (user.is_anonymous) return { ok: false, reason: 'guest' }
  const { data, error } = await sb.functions.invoke('create-checkout', {
    body: { productId, origin: window.location.origin, lang: getLocale(), waiver: waiverAccepted },
  })
  if (error) return { ok: false, reason: 'failed', message: error.message }
  const r = data as { url?: string; error?: string }
  if (r?.error === 'guest') return { ok: false, reason: 'guest' }
  if (!r?.url) return { ok: false, reason: 'failed', message: r?.error }
  window.location.assign(r.url)
  return { ok: true }
}

export type CheckoutReturn = { status: 'ok'; sessionId: string } | { status: 'cancel' } | null

/** Ar grįžome iš Stripe? (URL parametrai rvn_checkout / session_id) */
export function readCheckoutReturn(): CheckoutReturn {
  if (typeof window === 'undefined') return null
  const q = new URLSearchParams(window.location.search)
  const st = q.get('rvn_checkout')
  if (st === 'ok' && q.get('session_id')) return { status: 'ok', sessionId: q.get('session_id')! }
  if (st === 'cancel') return { status: 'cancel' }
  return null
}

export function clearCheckoutParams(): void {
  const u = new URL(window.location.href)
  u.searchParams.delete('rvn_checkout'); u.searchParams.delete('session_id')
  window.history.replaceState(window.history.state, '', u.pathname + (u.search ? u.search : '') + u.hash)
}

/** Laukia, kol webhook'as įrašys pirkinį (purchases: own read). Grąžina suteiktų rubinų kiekį arba null. */
export async function waitForWebPurchase(sessionId: string, timeoutMs = 60_000): Promise<number | null> {
  const sb = createClient()
  const until = Date.now() + timeoutMs
  while (Date.now() < until) {
    const { data } = await sb.from('purchases').select('payload, status').eq('platform', 'web').eq('external_id', sessionId).maybeSingle()
    if (data && (data as { status: string }).status === 'granted') {
      const p = (data as { payload: { currency?: string; amount?: number }[] }).payload
      return p?.find((x) => x?.currency === 'rubies')?.amount ?? 0
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
  return null
}
