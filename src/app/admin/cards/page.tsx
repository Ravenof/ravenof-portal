import { redirect } from 'next/navigation'
import { AdminPageHeader, AdminAction, CARD_TABS } from '@/components/admin/AdminPage'
import Link from 'next/link'
import { AdminCardsTable } from '@/components/admin/AdminCardsTable'
import { createClient, getCachedUser } from '@/lib/supabase/server'

type SearchParams = Promise<{ search?: string; faction?: string; type?: string; rarity?: string; status?: string }>

export default async function AdminCardsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  const supabase = await createClient()

  // Only full admins can manage cards; event_moderators are redirected
  const user = await getCachedUser()
  if (user) {
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    if (profile?.role !== 'admin') redirect('/admin/events')
  }

  let q = supabase
    .from('cards')
    .select(`
      id, card_number, name, gold_cost, attack, health, status, is_champion, image_url,
      faction:factions ( id, name, color_hex ),
      card_type:card_types ( id, name ),
      rarity:rarities ( id, name, color_hex )
    `)

  if (params.search?.trim()) {
    q = q.or(`name.ilike.%${params.search}%,card_number.ilike.%${params.search}%,effect_text.ilike.%${params.search}%`)
  }
  if (params.faction) q = q.eq('faction_id', Number(params.faction))
  if (params.type)    q = q.eq('card_type_id', Number(params.type))
  if (params.rarity)  q = q.eq('rarity_id', Number(params.rarity))
  if (params.status)  q = q.eq('status', params.status)

  q = q.order('card_number', { ascending: true, nullsFirst: false }).order('name')

  const { data: cards, error } = await q

  const [{ data: factions }, { data: cardTypes }, { data: rarities }] = await Promise.all([
    supabase.from('factions').select('id, name').order('sort_order'),
    supabase.from('card_types').select('id, name').order('sort_order'),
    supabase.from('rarities').select('id, name').order('sort_order'),
  ])

  const rows = (cards ?? []) as unknown as {
    id: string; card_number: string | null; name: string; gold_cost: number | null
    attack: number | null; health: number | null; status: string; is_champion: boolean; image_url: string | null
    faction: { name: string; color_hex: string } | null
    card_type: { name: string } | null
    rarity: { name: string; color_hex: string } | null
  }[]

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <AdminPageHeader crumbs={[{ label: 'Turinys' }]} title="Kortos" description="Visos kortos, jų būsena ir efektų nustatymai." actions={<><AdminAction href="/cards">Vieša kortų bazė</AdminAction><AdminAction href="/admin/cards/new" primary>+ Nauja korta</AdminAction></>} tabs={CARD_TABS} />

      <div className="max-w-screen-2xl mx-auto px-6 py-6">
        {error && (
          <div className="mb-4 p-3 rounded-lg text-sm" style={{ background: '#ef444420', color: '#ef4444' }}>
            Klaida: {error.message}
          </div>
        )}

        {/* Filters */}
        <form className="flex flex-wrap gap-2 mb-6">
          <input name="search" defaultValue={params.search ?? ''} placeholder="Iesko pagal pavadinima..."
            className="px-3 py-1.5 rounded-lg text-sm flex-1 min-w-48"
            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', outline: 'none' }} />
          <select name="status" defaultValue={params.status ?? ''}
            className="px-3 py-1.5 rounded-lg text-sm"
            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)', color: 'var(--text-secondary)', outline: 'none' }}>
            <option value="">Visi statusai</option>
            <option value="active">Active</option>
            <option value="hidden">Hidden</option>
            <option value="draft">Draft</option>
            <option value="banned">Banned</option>
          </select>
          <select name="faction" defaultValue={params.faction ?? ''}
            className="px-3 py-1.5 rounded-lg text-sm"
            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)', color: 'var(--text-secondary)', outline: 'none' }}>
            <option value="">Visos frakcijos</option>
            {(factions ?? []).map((f: { id: number; name: string }) => (
              <option key={f.id} value={f.id}>{f.name}</option>
            ))}
          </select>
          <select name="type" defaultValue={params.type ?? ''}
            className="px-3 py-1.5 rounded-lg text-sm"
            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)', color: 'var(--text-secondary)', outline: 'none' }}>
            <option value="">Visi tipai</option>
            {(cardTypes ?? []).map((t: { id: number; name: string }) => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          <select name="rarity" defaultValue={params.rarity ?? ''}
            className="px-3 py-1.5 rounded-lg text-sm"
            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)', color: 'var(--text-secondary)', outline: 'none' }}>
            <option value="">Visi retumai</option>
            {(rarities ?? []).map((r: { id: number; name: string }) => (
              <option key={r.id} value={r.id}>{r.name}</option>
            ))}
          </select>
          <button type="submit" className="px-4 py-1.5 rounded-lg text-sm font-semibold"
            style={{ background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)', color: 'var(--text-secondary)' }}>
            Filtruoti
          </button>
          <Link href="/admin/cards" className="px-3 py-1.5 rounded-lg text-sm"
            style={{ color: 'var(--text-muted)', border: '1px solid var(--bg-border)' }}>
            Reset
          </Link>
        </form>

        <div className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>
          {rows.length} kortų
        </div>

        <AdminCardsTable
          rows={rows}
          factions={(factions ?? []) as { id: number; name: string }[]}
          cardTypes={(cardTypes ?? []) as { id: number; name: string }[]}
          rarities={(rarities ?? []) as { id: number; name: string }[]}
        />
      </div>
    </div>
  )
}
