import { AdminPageHeader } from '@/components/admin/AdminPage'
import { createClient, getCachedUser } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { EventForm } from '@/components/admin/EventForm'

export default async function NewEventPage() {
  const supabase = await createClient()
  const user = await getCachedUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!profile || !['admin', 'event_moderator'].includes(profile.role)) redirect('/')

  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)', color: 'var(--text-primary)' }}>
      <AdminPageHeader crumbs={[{ label: 'Gyvas žaidimas' }, { label: 'Renginiai', href: '/admin/events' }]} title="Naujas renginys" />

      <div className="max-w-3xl mx-auto px-6 py-8">
        <h1 className="text-2xl font-bold mb-6" style={{ fontFamily: 'Cinzel, Georgia, serif', color: 'var(--gold)' }}>
          Naujas renginys
        </h1>
        <EventForm eventId={null} />
      </div>
    </div>
  )
}
