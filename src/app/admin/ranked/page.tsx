import { RankedAdminClient } from './RankedAdminClient'
import { AdminPageHeader } from '@/components/admin/AdminPage'

export const metadata = { title: 'Reitingo kova — Admin' }

export default function Page() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-6">
      <AdminPageHeader bare crumbs={[{ label: 'Ekonomika' }]} title="Reitingo kova" description="Sezonai, botai ir derinimo įrankiai. Boto tapatybė matoma tik čia." />
      <RankedAdminClient />
    </div>
  )
}
