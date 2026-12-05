import { AdminPageHeader, CARD_TABS } from '@/components/admin/AdminPage'
import { createClient } from '@/lib/supabase/server'
import { ImportClient } from './ImportClient'

export const metadata = { title: 'CSV Import | Admin' }

export default async function ImportPage() {
  const supabase = await createClient()

  const [{ data: factions }, { data: cardTypes }, { data: rarities }] = await Promise.all([
    supabase.from('factions').select('id, name').order('sort_order'),
    supabase.from('card_types').select('id, name').order('sort_order'),
    supabase.from('rarities').select('id, name').order('sort_order'),
  ])

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <AdminPageHeader crumbs={[{ label: 'Turinys' }]} title="Kortos" description="Kortų įkėlimas iš CSV failo." tabs={CARD_TABS} />

      <div className="max-w-screen-lg mx-auto px-6 py-8">
        <ImportClient
          factions={(factions ?? []) as { id: number; name: string }[]}
          cardTypes={(cardTypes ?? []) as { id: number; name: string }[]}
          rarities={(rarities ?? []) as { id: number; name: string }[]}
        />
      </div>
    </div>
  )
}
