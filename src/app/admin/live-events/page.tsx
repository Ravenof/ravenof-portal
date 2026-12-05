import { AdminPageHeader } from '@/components/admin/AdminPage'
import { LiveEventsAdminClient } from './LiveEventsAdminClient'

export const metadata = { title: 'Eventai | Admin' }

export default function AdminLiveEventsPage() {
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)' }}>
      <div className="max-w-5xl mx-auto px-4 py-6">
        <AdminPageHeader bare crumbs={[{ label: 'Gyvas žaidimas' }]} title="Eventai" description="Žaidimo eventai: paleidimas dabar arba pagal grafiką, baneris, atlygiai ir evento parduotuvė. Pakeitimai įsigalioja iškart." />
        <LiveEventsAdminClient />
      </div>
    </div>
  )
}
