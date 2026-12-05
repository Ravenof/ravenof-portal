import { AdminPageHeader, CARD_TABS } from '@/components/admin/AdminPage'
import { createClient } from '@/lib/supabase/server'
import { CardForm } from '@/components/admin/CardForm'

export const metadata = { title: 'Nauja korta | Admin' }

export default async function NewCardPage() {
  const supabase = await createClient()
  const [{ data: factions }, { data: cardTypes }, { data: rarities }, { data: cardList }] = await Promise.all([
    supabase.from('factions').select('*').order('sort_order'),
    supabase.from('card_types').select('*').order('sort_order'),
    supabase.from('rarities').select('*').order('sort_order'),
    supabase.from('cards').select('name').eq('status', 'active').order('name').limit(1000),
  ])
  const cardNames = Array.from(new Set(((cardList ?? []) as { name: string }[]).map((c) => c.name))).sort()

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <AdminPageHeader crumbs={[{ label: 'Turinys' }]} title="Kortos" description="Naujos kortos sukūrimas." tabs={CARD_TABS} />
      <div className="max-w-3xl mx-auto px-6 py-8">
        <CardForm
          cardId={null}
          factions={factions ?? []}
          cardTypes={cardTypes ?? []}
          rarities={rarities ?? []}
          cardNames={cardNames}
        />
      </div>
    </div>
  )
}
