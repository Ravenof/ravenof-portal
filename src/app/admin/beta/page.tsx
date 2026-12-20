import { redirect } from 'next/navigation'
import { AdminPageHeader } from '@/components/admin/AdminPage'
import { createClient, getCachedUser } from '@/lib/supabase/server'
import { BetaAdminClient } from './BetaAdminClient'

// ── Admin: uždaros beta registracijos (ravenof.lt/beta) ir prieigos raktai ────
export default async function AdminBetaPage() {
  const supabase = await createClient()
  const user = await getCachedUser()
  if (!user) redirect('/login')
  const { data: me } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (me?.role !== 'admin') redirect('/admin/events')

  return (
    <div className="space-y-4">
      <AdminPageHeader title="Beta registracijos ir raktai" description="Registracijos iš ravenof.lt/beta. „Suteikti raktą“ sukuria raktą ir atidaro paruoštą laišką; žaidėjas jį įveda žaidime." />
      <BetaAdminClient />
    </div>
  )
}
