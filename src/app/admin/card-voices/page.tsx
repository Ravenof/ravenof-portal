import { AdminPageHeader, AdminAction } from '@/components/admin/AdminPage'
import { redirect } from 'next/navigation'
import { createClient, getCachedUser } from '@/lib/supabase/server'
import { CardVoicesClient } from './CardVoicesClient'

export const revalidate = 0
export const metadata = { title: 'Kortų balsai | Admin' }

export default async function AdminCardVoicesPage() {
  const supabase = await createClient()
  const user = await getCachedUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!profile || profile.role !== 'admin') redirect('/cards?error=no_access')

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <AdminPageHeader crumbs={[{ label: 'Garsas' }]} title="Kortų balsai" description="Iškvietimo frazių tikrinimas: paklausyk LT ir EN, pataisyk, patvirtink. Žaidime groja tik patvirtinti įrašai." actions={<AdminAction href="/admin/audio-editor">Audio redaktorius</AdminAction>} />
      <div className="max-w-screen-xl mx-auto px-4 py-6">
        <CardVoicesClient />
      </div>
    </div>
  )
}
