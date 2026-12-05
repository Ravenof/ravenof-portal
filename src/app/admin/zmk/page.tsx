import { redirect } from 'next/navigation'
import { AdminPageHeader } from '@/components/admin/AdminPage'
import { createClient, getCachedUser } from '@/lib/supabase/server'
import { ZmkAdminClient } from './ZmkAdminClient'

export const metadata = { title: 'ŽMK kortos | Admin' }

export default async function AdminZmkPage() {
  const supabase = await createClient()
  const user = await getCachedUser()
  if (user) {
    const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
    if (profile?.role !== 'admin') redirect('/admin/events')
  }

  const { data: cards, error } = await supabase.from('zmk_cards').select('*').order('sort_order').order('name')

  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <AdminPageHeader bare crumbs={[{ label: 'Turinys' }]} title="ŽMK kortos" description="Žalos modifikatorių kaladė virtualiam žaidimui. Auto – modifikatorius pritaikomas automatiškai; Draw – žaidėjas pats atverčia kortą. Pakeitimai galioja naujoms kovoms." />
      {error ? (
        <p className="text-sm p-4 rounded-lg" style={{ background: '#ef444415', color: '#ef4444' }}>
          Nepavyko užkrauti: {error.message}. Ar paleista supabase/gameplay_v1.sql migracija?
        </p>
      ) : (
        <ZmkAdminClient cards={cards ?? []} />
      )}
    </div>
  )
}
