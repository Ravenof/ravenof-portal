import { ReleasesAdminClient } from './ReleasesAdminClient'
import { AdminPageHeader } from '@/components/admin/AdminPage'

export const metadata = { title: 'Release valdymas — Admin' }

export default function Page() {
  return (
    <div className="max-w-5xl mx-auto px-4 py-6">
      <AdminPageHeader bare crumbs={[{ label: 'Sistema' }]} title="Release" description={<>Naujas bundle&apos;as (release.bat) patenka tik į <b>admin</b> kanalą. Į <b>tester</b> ir <b>stable</b> jis keliamas tik čia, rankiniu patvirtinimu. Rollback – sekundės, be naujo build&apos;o.</>} />
      <ReleasesAdminClient />
    </div>
  )
}
