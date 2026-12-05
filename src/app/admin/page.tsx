import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient, getCachedUser } from '@/lib/supabase/server'

export const revalidate = 0
export const metadata = { title: 'Administravimas' }

const card: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', borderRadius: 12 }
const h2: React.CSSProperties = { margin: 0, fontSize: 13, letterSpacing: '0.1em', color: 'var(--gold)', fontWeight: 600, textTransform: 'uppercase' }
const sub: React.CSSProperties = { fontSize: 13, color: 'var(--text-secondary)' }

function Stat({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div style={{ ...card, padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--text-secondary)' }}>{label}</span>
      <span style={{ fontSize: 30, fontWeight: 600, color: 'var(--text-primary)' }}>{value}</span>
      {note && <span style={sub}>{note}</span>}
    </div>
  )
}

function Attention({ href, area, title, cta }: { href: string; area: string; title: string; cta: string }) {
  return (
    <Link href={href} style={{ display: 'flex', flexDirection: 'column', gap: 6, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--bg-border)', borderRadius: 10, padding: '14px 16px', color: 'var(--text-primary)' }}>
      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{area}</span>
      <span style={{ fontSize: 15, fontWeight: 600 }}>{title}</span>
      <span style={{ fontSize: 13, color: 'var(--gold)' }}>{cta} →</span>
    </Link>
  )
}

const btn: React.CSSProperties = { display: 'inline-flex', alignItems: 'center', height: 44, padding: '0 16px', borderRadius: 8, border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontSize: 14 }

export default async function AdminDashboard() {
  const supabase = await createClient()
  const user = await getCachedUser()
  if (!user) redirect('/login')

  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!profile || !['admin', 'event_moderator'].includes(profile.role ?? '')) redirect('/cards?error=no_access')
  if (profile.role === 'event_moderator') redirect('/admin/events')

  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()

  const [usersRes, newUsersRes, cardsActiveRes, cardsHiddenRes, decksPublicRes, decksTotalRes, bugsNewRes, matchesRes, topDecksRes, topUsersRes] = await Promise.all([
    supabase.from('profiles').select('id', { count: 'exact', head: true }),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', sevenDaysAgo),
    supabase.from('cards').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    supabase.from('cards').select('id', { count: 'exact', head: true }).eq('status', 'hidden'),
    supabase.from('decks').select('id', { count: 'exact', head: true }).eq('visibility', 'public'),
    supabase.from('decks').select('id', { count: 'exact', head: true }),
    supabase.from('bug_reports').select('id', { count: 'exact', head: true }).eq('status', 'new'),
    supabase.from('matches').select('id', { count: 'exact', head: true }).gte('created_at', sevenDaysAgo),
    supabase.from('decks').select('id, name, score, user_id').eq('visibility', 'public').order('score', { ascending: false }).limit(5),
    supabase.from('profiles').select('id, username, display_name, level, xp_total').order('xp_total', { ascending: false }).limit(5),
  ])

  const num = (r: { count: number | null; error: unknown }) => (r.error || r.count == null ? '–' : r.count)
  const bugsNew = bugsNewRes.error ? null : (bugsNewRes.count ?? 0)

  type DeckRow = { id: string; name: string; score: number; user_id: string }
  type UserRow = { id: string; username: string; display_name: string | null; level: number; xp_total: number }
  const topDecks = (topDecksRes.data ?? []) as DeckRow[]
  const topUsers = (topUsersRes.data ?? []) as UserRow[]

  const deckOwnerIds = [...new Set(topDecks.map((d) => d.user_id))]
  const { data: deckOwners } = deckOwnerIds.length > 0
    ? await supabase.from('profiles').select('id, username, display_name').in('id', deckOwnerIds)
    : { data: [] }
  const ownerMap: Record<string, string> = {}
  for (const o of (deckOwners ?? [])) ownerMap[o.id] = o.display_name ?? o.username

  const row: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, padding: '9px 0', borderBottom: '1px solid var(--bg-border)', color: 'var(--text-primary)' }

  return (
    <div style={{ padding: '28px clamp(16px, 3vw, 36px)', display: 'flex', flexDirection: 'column', gap: 24, maxWidth: 1280 }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h1 style={{ margin: 0, fontFamily: 'var(--rvn-font-display)', fontSize: 28, fontWeight: 700, letterSpacing: '0.04em', color: 'var(--text-primary)' }}>Apžvalga</h1>
          <span style={{ fontSize: 14, color: 'var(--text-secondary)' }}>Kas vyksta žaidime ir ką reikia padaryti šiandien</span>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <Link href="/admin/announcements?action=new" style={btn}>+ Skelbimas</Link>
          <Link href="/admin/live-events" style={btn}>+ Eventas</Link>
          <Link href="/admin/cards/new" style={{ ...btn, background: 'var(--gold)', color: '#14110a', border: 0, fontWeight: 600 }}>+ Nauja korta</Link>
        </div>
      </header>

      <section aria-label="Reikia dėmesio" style={{ ...card, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <h2 style={h2}>Reikia dėmesio</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          <Attention href="/admin/bugs?status=new" area="Klaidų pranešimai"
            title={bugsNew == null ? 'Nepavyko nuskaityti' : bugsNew === 0 ? 'Naujų pranešimų nėra' : `${bugsNew} nauji, neperžiūrėti`} cta="Atidaryti klaidas" />
          <Attention href="/admin/releases" area="Release" title="Patikrink kanalus: admin, tester, stable" cta="Atidaryti Release" />
          <Attention href="/admin/audio-editor" area="Garsas" title="Pataisyk įrašus su prasta tartimi ar kirčiu" cta="Atidaryti audio redaktorių" />
        </div>
      </section>

      <section aria-label="Bendri skaičiai" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <Stat label="Žaidėjai" value={num(usersRes)} note={`+${newUsersRes.count ?? 0} per 7 d.`} />
        <Stat label="Aktyvios kortos" value={num(cardsActiveRes)} note={`${cardsHiddenRes.count ?? 0} paslėptos`} />
        <Stat label="Viešos kaladės" value={num(decksPublicRes)} note={`iš ${decksTotalRes.count ?? 0}`} />
        <Stat label="Kovos per 7 d." value={num(matchesRes)} />
      </section>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 }}>
        <section style={{ ...card, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h2 style={h2}>Aktyviausi žaidėjai</h2>
          {topUsers.length === 0 && <span style={sub}>Nėra duomenų.</span>}
          {topUsers.map((u) => (
            <Link key={u.id} href={`/admin/users/${u.id}`} style={row}>
              <span>{u.display_name ?? u.username}</span>
              <span style={{ color: 'var(--text-secondary)' }}>Lv. {u.level} · {u.xp_total.toLocaleString('lt-LT')} XP</span>
            </Link>
          ))}
          <Link href="/admin/users" style={{ fontSize: 13, color: 'var(--gold)', paddingTop: 6 }}>Visi žaidėjai →</Link>
        </section>
        <section style={{ ...card, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <h2 style={h2}>Populiariausios viešos kaladės</h2>
          {topDecks.length === 0 && <span style={sub}>Viešų kaladžių dar nėra.</span>}
          {topDecks.map((d) => (
            <Link key={d.id} href={`/community-decks/${d.id}`} style={row}>
              <span>{d.name}</span>
              <span style={{ color: 'var(--text-secondary)' }}>{ownerMap[d.user_id] ?? '—'} · {d.score} bals.</span>
            </Link>
          ))}
          <Link href="/community-decks" style={{ fontSize: 13, color: 'var(--gold)', paddingTop: 6 }}>Visos viešos kaladės →</Link>
        </section>
      </div>
    </div>
  )
}
