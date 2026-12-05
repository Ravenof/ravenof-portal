import { AdminPageHeader, AdminAction } from '@/components/admin/AdminPage'
import { redirect } from 'next/navigation'
import { createClient, getCachedUser } from '@/lib/supabase/server'
import { AvatarVoicesClient } from './AvatarVoicesClient'

export const revalidate = 0
export const metadata = { title: 'Avatarų balsai | Admin' }

export default async function AdminAvatarVoicesPage() {
  const supabase = await createClient()
  const user = await getCachedUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!profile || profile.role !== 'admin') redirect('/cards?error=no_access')

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <AdminPageHeader crumbs={[{ label: 'Garsas' }]} title="Avatarų balsai" description="Kiekvieno avataro replikų įrašai lietuvių ir anglų kalbomis." actions={<AdminAction href="/admin/audio-editor">Audio redaktorius</AdminAction>} />
      <div className="max-w-screen-xl mx-auto px-4 py-6">
        <AvatarVoicesClient />
      </div>
    </div>
  )
}
