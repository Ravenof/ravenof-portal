import { AdminPageHeader } from '@/components/admin/AdminPage'
import { redirect } from 'next/navigation'
import { createClient, getCachedUser } from '@/lib/supabase/server'
import { AdminShopClient } from './AdminShopClient'

export const revalidate = 0
export const metadata = { title: 'Parduotuvė | Admin' }

export default async function AdminShopPage() {
  const supabase = await createClient()
  const user = await getCachedUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!profile || profile.role !== 'admin') redirect('/cards?error=no_access')

  const [cosRes, packRes, sdRes, sdcRes, facRes, cardRes] = await Promise.all([
    supabase.from('cosmetics').select('*').order('sort_order'),
    supabase.from('card_packs').select('id,name,description,price_gold,is_active,sort_order,image_url,cards_per_pack').order('sort_order'),
    supabase.from('starter_decks').select('*').order('sort_order'),
    supabase.from('starter_deck_cards').select('starter_deck_id,card_id,quantity,is_side_deck'),
    supabase.from('factions').select('id,name').order('name'),
    supabase.from('cards').select('id,name,card_number,gold_cost,faction_id,rarity_id,card_type_id,attack,health,subtype,image_url,card_type:card_types(name),rarity:rarities(name,sort_order)').eq('status', 'active').order('gold_cost', { nullsFirst: true }),
  ])

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <AdminPageHeader crumbs={[{ label: 'Ekonomika' }]} title="Parduotuvė" description="Prekės, kainos ir pasiūlymai, kuriuos žaidėjai mato parduotuvėje." />
      <div className="max-w-screen-xl mx-auto px-4 py-6">
        <AdminShopClient
          cosmetics={cosRes.data ?? []}
          packs={packRes.data ?? []}
          starterDecks={sdRes.data ?? []}
          starterDeckCards={sdcRes.data ?? []}
          factions={facRes.data ?? []}
          cards={(cardRes.data ?? []).map((c: Record<string, unknown>) => ({
            ...c,
            // PostgREST įdėtinius ryšius grąžina masyvu – suplokštinam į objektą
            card_type: Array.isArray(c.card_type) ? c.card_type[0] ?? null : c.card_type ?? null,
            rarity: Array.isArray(c.rarity) ? c.rarity[0] ?? null : c.rarity ?? null,
          })) as never}
        />
      </div>
    </div>
  )
}
