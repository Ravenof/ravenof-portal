import { redirect } from 'next/navigation'
import { AdminPageHeader } from '@/components/admin/AdminPage'
import { createClient, getCachedUser } from '@/lib/supabase/server'

// ── Admin: pirkimai už tikrus pinigus (Google Play, web / Stripe, Steam) ─────
type SP = Promise<{ platform?: string; status?: string }>
type Row = {
  id: string; user_id: string; platform: string; product_id: string; external_id: string; status: string
  payment_ref: string | null; revoke_reason: string | null; created_at: string; raw: Record<string, unknown> | null
  profiles: { username: string; display_name: string | null } | null
}
const PLAT: Record<string, string> = { google: 'Google Play', web: 'Web (Stripe)', steam: 'Steam', apple: 'App Store' }
const ST_COLOR: Record<string, string> = { granted: '#7bd389', refunded: '#ef4444', pending: '#fbbf24', rejected: '#9ca3af' }
const fmt = (d: string) => new Date(d).toLocaleString('lt-LT', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })

export default async function AdminPurchasesPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams
  const supabase = await createClient()
  const user = await getCachedUser()
  if (!user) redirect('/login')
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin') redirect('/admin/events')

  let q = supabase.from('purchases').select('id, user_id, platform, product_id, external_id, status, payment_ref, revoke_reason, created_at, raw, profiles:user_id(username, display_name)')
    .order('created_at', { ascending: false }).limit(300)
  if (sp.platform) q = q.eq('platform', sp.platform)
  if (sp.status) q = q.eq('status', sp.status)
  const { data, error } = await q
  const rows = (data ?? []) as unknown as Row[]

  const { data: prods } = await supabase.from('iap_products').select('product_id, price_eur')
  const priceOf = new Map(((prods ?? []) as { product_id: string; price_eur: number | null }[]).map((p) => [p.product_id, Number(p.price_eur ?? 0)]))
  const granted = rows.filter((r) => r.status === 'granted')
  const sumBy = (pl: string) => granted.filter((r) => r.platform === pl).reduce((s, r) => s + (priceOf.get(r.product_id) ?? 0), 0)
  const chip = (on: boolean) => ({ background: on ? 'var(--gold)' : 'var(--bg-elevated)', color: on ? '#0a0a0f' : 'var(--text-secondary)', border: '1px solid var(--bg-border)' })
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams()
    for (const [k, v] of Object.entries({ ...sp, ...patch })) if (v) p.set(k, v)
    const s = p.toString(); return `/admin/purchases${s ? `?${s}` : ''}`
  }

  return (
    <div className="space-y-4">
      <AdminPageHeader title="Pirkimai" description="Rubinų pirkimai už tikrus pinigus visose platformose (paskutiniai 300). Sumos – katalogo kainos su PVM, ne išmokos." />
      <div className="flex flex-wrap gap-2 text-sm">
        <a href={href({ platform: undefined })} className="px-3 py-1 rounded" style={chip(!sp.platform)}>Visos</a>
        {Object.entries(PLAT).map(([k, v]) => <a key={k} href={href({ platform: k })} className="px-3 py-1 rounded" style={chip(sp.platform === k)}>{v}</a>)}
        <span className="w-4" />
        {['granted', 'refunded'].map((s) => <a key={s} href={href({ status: sp.status === s ? undefined : s })} className="px-3 py-1 rounded" style={chip(sp.status === s)}>{s === 'granted' ? 'Įskaityti' : 'Grąžinti'}</a>)}
      </div>
      <div className="flex flex-wrap gap-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
        <span>Google Play: <b style={{ color: 'var(--text-primary)' }}>{sumBy('google').toFixed(2)} €</b></span>
        <span>Web: <b style={{ color: 'var(--text-primary)' }}>{sumBy('web').toFixed(2)} €</b></span>
        <span>Steam: <b style={{ color: 'var(--text-primary)' }}>{sumBy('steam').toFixed(2)} €</b></span>
      </div>
      {error && <p style={{ color: '#ef4444' }}>{error.message}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr style={{ color: 'var(--text-secondary)' }} className="text-left">
            <th className="py-2 pr-3">Laikas</th><th className="pr-3">Žaidėjas</th><th className="pr-3">Platforma</th><th className="pr-3">Paketas</th>
            <th className="pr-3">Kaina</th><th className="pr-3">Šalis</th><th className="pr-3">Būsena</th><th className="pr-3">ID</th>
          </tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} style={{ borderTop: '1px solid var(--bg-border)' }}>
                <td className="py-1.5 pr-3 whitespace-nowrap">{fmt(r.created_at)}</td>
                <td className="pr-3"><a href={`/admin/users/${r.user_id}`} style={{ color: 'var(--gold)' }}>{r.profiles?.display_name || r.profiles?.username || r.user_id.slice(0, 8)}</a></td>
                <td className="pr-3">{PLAT[r.platform] ?? r.platform}</td>
                <td className="pr-3">{r.product_id.replace('ravenof.rubies.', '')}</td>
                <td className="pr-3">{(priceOf.get(r.product_id) ?? 0).toFixed(2)} €</td>
                <td className="pr-3">{String((r.raw as { country?: string } | null)?.country ?? '—')}</td>
                <td className="pr-3" style={{ color: ST_COLOR[r.status] ?? 'inherit' }}>{r.status}{r.revoke_reason ? ` (${r.revoke_reason})` : ''}</td>
                <td className="pr-3 font-mono text-xs" style={{ color: 'var(--text-secondary)' }} title={r.payment_ref ?? r.external_id}>{r.external_id.slice(0, 18)}…</td>
              </tr>
            ))}
            {rows.length === 0 && <tr><td colSpan={8} className="py-6 text-center" style={{ color: 'var(--text-secondary)' }}>Pirkimų nėra.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  )
}
