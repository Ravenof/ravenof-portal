'use client'

// Puslapio vidaus skirtukai (pvz. Kortos: sarasas / nauja / importas).
import Link from 'next/link'
import { usePathname } from 'next/navigation'

export type AdminTab = { href: string; label: string; exact?: boolean }

export function AdminTabs({ tabs }: { tabs: AdminTab[] }) {
  const pathname = usePathname() ?? ''
  return (
    <nav aria-label="Skyriaus puslapiai" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, borderBottom: '1px solid var(--bg-border)' }}>
      {tabs.map((t) => {
        const on = t.exact ? pathname === t.href : pathname === t.href || pathname.startsWith(t.href + '/')
        return (
          <Link key={t.href} href={t.href} aria-current={on ? 'page' : undefined} style={{
            display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 14px', fontSize: 14, marginBottom: -1,
            color: on ? '#f0cf7a' : 'var(--text-secondary)', fontWeight: on ? 600 : 400,
            borderBottom: '2px solid ' + (on ? 'var(--gold)' : 'transparent'),
          }}>{t.label}</Link>
        )
      })}
    </nav>
  )
}
