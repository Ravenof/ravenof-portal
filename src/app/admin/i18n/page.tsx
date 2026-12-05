// ── Admin: vertimai (Fazė 8) ─────────────────────────────────────────────────
// Vienoje vietoje: kortų vertimai (card_translations + card_assets + balsai),
// DB turinio vertimai (content_translations) ir pilnumo ataskaita.
import { AdminPageHeader } from '@/components/admin/AdminPage'
import { createClient } from '@/lib/supabase/server'
import { AdminI18nClient } from '@/components/admin/i18n/AdminI18nClient'

export const metadata = { title: 'Vertimai | Admin' }

export default async function AdminI18nPage() {
  const supabase = await createClient()

  const [{ data: cards }, { data: cardTr }, { data: cardAssets }, { data: audio }, { data: content }] = await Promise.all([
    supabase.from('cards').select('id, card_number, name, description, effect_text, image_url, status')
      .neq('status', 'archived').order('card_number').limit(2000),
    supabase.from('card_translations').select('card_id, locale, name, description, effect_text, flavor_text, status'),
    supabase.from('card_assets').select('card_id, locale, asset_type, url').eq('asset_type', 'image'),
    supabase.from('localized_audio').select('id, owner_type, owner_id, locale, trigger, url, transcript, weight'),
    supabase.from('content_translations').select('owner_type, owner_id, locale, field, value'),
  ])

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-primary)' }}>
      <AdminPageHeader crumbs={[{ label: 'Turinys' }]} title="Vertimai" description="Kortų ir žaidimo tekstų vertimai į anglų kalbą ir jų pilnumas." />
      <AdminI18nClient
        cards={(cards ?? []) as never}
        cardTranslations={(cardTr ?? []) as never}
        cardAssets={(cardAssets ?? []) as never}
        audio={(audio ?? []) as never}
        content={(content ?? []) as never}
      />
    </div>
  )
}
