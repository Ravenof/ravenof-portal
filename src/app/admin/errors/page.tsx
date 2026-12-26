import Link from 'next/link'
import { redirect } from 'next/navigation'
import { AdminPageHeader } from '@/components/admin/AdminPage'
import { createClient, getCachedUser } from '@/lib/supabase/server'
import { setErrorStatus } from './actions'

// ── Admin: automatiškai surinktos žaidimo klaidos (rvn_log_client_error) ─────
export const revalidate = 0
type Row = {
  fp: string; message: string; stack: string | null; route: string | null; platform: string | null; first_version: string | null; last_version: string | null
  hits: number; users: number; status: string; first_seen: string; last_seen: string
}
const TABS: [string, string][] = [['new', 'Naujos'], ['resolved', 'Sutvarkytos'], ['ignored', 'Ignoruojamos']]
const fmt = (d: string) => new Date(d).toLocaleString('lt-LT', { timeZone: 'Europe/Vilnius', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })

export default async function AdminErrorsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const sp = await searchParams
  const status = TABS.some(([k]) => k === sp.status) ? sp.status! : 'new'
  const supabase = await createClient()
  const user = await getCachedUser()
  if (!user) redirect('/login')
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin') redirect('/admin/events')
  const { data, error } = await supabase.from('client_errors').select('*').eq('status', status).order('last_seen', { ascending: false }).limit(200)
  const rows = (data ?? []) as Row[]
  const btn = { background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--bg-border)' }

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <AdminPageHeader crumbs={[{ label: 'Žaidėjai' }]} title="Automatinės klaidos" description="Žaidimo lūžimai, kurių žaidėjai patys nepraneša. Vienodos klaidos sudėtos į vieną eilutę. Sutvarkyta klaida, pasikartojusi naujesnėje versijoje, grįžta į naujas." />
      <div className="max-w-screen-2xl mx-auto px-6 py-6 flex flex-col gap-4">
        <div className="flex gap-2">
          {TABS.map(([k, l]) => <Link key={k} href={`/admin/errors?status=${k}`} className="text-xs px-3 py-1.5 rounded-lg" style={k === status ? { ...btn, background: 'var(--gold)', color: '#0a0a0f' } : btn}>{l}</Link>)}
        </div>
        {error && <p className="text-sm" style={{ color: '#ef4444' }}>Nepavyko nuskaityti: {error.message}</p>}
        {!error && rows.length === 0 && <p className="text-sm" style={{ color: 'var(--text-muted)' }}>Klaidų nėra.</p>}
        {rows.map((r) => (
          <div key={r.fp} className="rounded-xl p-4 flex flex-col gap-2" style={{ background: 'var(--bg-surface)', border: '1px solid var(--bg-border)' }}>
            <div className="flex items-start gap-3">
              <span className="text-sm font-semibold flex-1 min-w-0" style={{ overflowWrap: 'anywhere' }}>{r.message}</span>
              <span className="text-sm whitespace-nowrap" style={{ color: r.users >= 3 ? '#ef4444' : 'var(--gold)' }}>{r.users} žaid. · {r.hits} k.</span>
            </div>
            <div className="text-xs" style={{ color: 'var(--text-muted)' }}>
              {r.platform ?? '?'} · {r.route ?? '?'} · versija {r.first_version ?? '?'}{r.last_version !== r.first_version ? ` → ${r.last_version ?? '?'}` : ''} · pirma {fmt(r.first_seen)} · paskutinė {fmt(r.last_seen)}
            </div>
            {r.stack && <details className="text-xs"><summary className="cursor-pointer" style={{ color: 'var(--text-secondary)' }}>Techninė informacija</summary><pre className="mt-2 p-2 rounded whitespace-pre-wrap" style={{ background: 'var(--bg-elevated)', overflowWrap: 'anywhere', fontSize: 11 }}>{r.stack}</pre></details>}
            <div className="flex gap-2">
              {TABS.filter(([k]) => k !== status).map(([k]) => (
                <form key={k} action={setErrorStatus}>
                  <input type="hidden" name="fp" value={r.fp} /><input type="hidden" name="status" value={k} />
                  <button type="submit" className="text-xs px-3 py-1.5 rounded-lg" style={btn}>{k === 'resolved' ? 'Sutvarkyta' : k === 'ignored' ? 'Ignoruoti' : 'Grąžinti į naujas'}</button>
                </form>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
