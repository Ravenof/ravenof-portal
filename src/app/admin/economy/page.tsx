import { AdminPageHeader } from '@/components/admin/AdminPage'
import { EconomyConfigClient } from './EconomyConfigClient'

export const metadata = { title: 'Ekonomika | Admin' }

export default function AdminEconomyPage() {
  return (
    <div className="min-h-screen" style={{ background: 'var(--bg-base)' }}>
      <div className="max-w-3xl mx-auto px-4 py-6">
        <AdminPageHeader bare crumbs={[{ label: 'Ekonomika' }]} title="Ekonomikos nustatymai" description="Atlygiai, valiutos, sezonas ir gamyba. Reikšmės saugomos kaip JSON; pakeitimai įsigalioja iškart." />
        <EconomyConfigClient />
      </div>
    </div>
  )
}
