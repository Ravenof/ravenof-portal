// ── Pirkimai per Stripe Checkout: naršyklė ir PC programa (tiesioginis EXE) ──
// Steam versijoje – tik Steam Wallet, Android – tik Google Play Billing (platformų taisyklės).
// Naršyklė: create-checkout (edge fn) → Stripe puslapis tame pačiame lange → grįžimas į
//   /digital?rvn_checkout=ok&session_id=cs_… → laukiam įskaitymo (WebShell).
// PC programa: Stripe puslapis atsidaro sistemos naršyklėje, žaidimas lieka atidarytas ir laukia
//   įskaitymo pagal sesijos id; po apmokėjimo naršyklėje – public/pay.html „grįžk į žaidimą“.
// Rubinus suteikia TIK stripe-webhook (rvn_grant_purchase, platform 'web', external_id = session id).
// Kainos – tos pačios kaip Steam / Google Play (iap_products.price_eur, su PVM).
import { createClient } from '@/lib/supabase/client'
import { getLocale } from '@/lib/i18n/core'
import { isWebClient, isDirectDesktop } from '@/lib/digital/platform'

/** Ar šis klientas apskritai gali mokėti per Stripe. */
export function stripeClient(): boolean { return isWebClient() || isDirectDesktop() }

/** Ar pirkimai atidaryti visiems (economy_config.web_pay.enabled – jungia tools/stripe-setup.mjs arba /admin/economy).
 *  Neatidaryta → mato tik admin / tester. Klientų atnaujinti nereikia. */
export async function webPayOpen(): Promise<boolean> {
  const { data } = await createClient().from('economy_config').select('value').eq('key', 'web_pay').maybeSingle()
  return (data as { value?: { enabled?: boolean } } | null)?.value?.enabled === true
}

export function webPayAvailable(role: string | null | undefined, open: boolean): boolean {
  return stripeClient() && (open || role === 'admin' || role === 'tester')
}

export type WebCheckoutResult = { ok: true; /** PC programa: laukti šios sesijos */ wait?: string } | { ok: false; reason: 'guest' | 'failed'; message?: string }

/** Sukuria Stripe Checkout sesiją ir atidaro apmokėjimo puslapį. waiverAccepted – 14 d. atsisakymo teisės varnelė. */
export async function startWebCheckout(productId: string, waiverAccepted: boolean): Promise<WebCheckoutResult> {
  const sb = createClient()
  const { data: { user } } = await sb.auth.getUser()
  if (!user) return { ok: false, reason: 'failed', message: 'not signed in' }
  if (user.is_anonymous) return { ok: false, reason: 'guest' }
  const desktop = isDirectDesktop()
  const { data, error } = await sb.functions.invoke('create-checkout', {
    body: { productId, origin: desktop ? 'desktop' : window.location.origin, lang: getLocale(), waiver: waiverAccepted },
  })
  if (error) return { ok: false, reason: 'failed', message: error.message }
  const r = data as { url?: string; id?: string; error?: string }
  if (r?.error === 'guest') return { ok: false, reason: 'guest' }
  if (!r?.url) return { ok: false, reason: 'failed', message: r?.error }
  if (desktop) {
    const d = (window as unknown as { ravenofDesktop?: { openExternal?: (u: string) => Promise<unknown> } }).ravenofDesktop
    if (!d?.openExternal || !r.id) return { ok: false, reason: 'failed', message: 'openExternal' }
    await d.openExternal(r.url)
    return { ok: true, wait: r.id }
  }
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
export async function waitForWebPurchase(sessionId: string, timeoutMs = 60_000, signal?: AbortSignal): Promise<number | null> {
  const sb = createClient()
  const until = Date.now() + timeoutMs
  while (Date.now() < until && !signal?.aborted) {
    const { data } = await sb.from('purchases').select('payload, status').eq('platform', 'web').eq('external_id', sessionId).maybeSingle()
    if (data && (data as { status: string }).status === 'granted') {
      const p = (data as { payload: { currency?: string; amount?: number }[] }).payload
      return p?.find((x) => x?.currency === 'rubies')?.amount ?? 0
    }
    await new Promise((r) => setTimeout(r, 2000))
  }
  return null
}
