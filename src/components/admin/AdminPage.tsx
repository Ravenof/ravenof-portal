// Bendri admin puslapiu blokai: antraste su kelio nuorodomis, veiksmai, sekcija.
// Be hook'u - tinka ir serverio, ir kliento komponentams.
import Link from 'next/link'
import { AdminTabs, type AdminTab } from './AdminTabs'

export type Crumb = { label: string; href?: string }

export const CARD_TABS: AdminTab[] = [
  { href: '/admin/cards', label: 'Sąrašas', exact: true },
  { href: '/admin/cards/new', label: 'Nauja korta' },
  { href: '/admin/cards/stats', label: 'Greitas statų suvedimas' },
  { href: '/admin/cards/import', label: 'Importas (CSV)' },
]

export const LORE_TABS: AdminTab[] = [
  { href: '/admin/lore', label: 'Apžvalga', exact: true },
  { href: '/admin/lore/factions', label: 'Frakcijos' },
  { href: '/admin/lore/characters', label: 'Veikėjai' },
  { href: '/admin/lore/locations', label: 'Vietovės' },
  { href: '/admin/lore/events', label: 'Įvykiai' },
  { href: '/admin/lore/eras', label: 'Eros' },
  { href: '/admin/lore/periods', label: 'Periodai' },
  { href: '/admin/lore/artifacts', label: 'Artefaktai' },
  { href: '/admin/lore/import', label: 'XML importas' },
]

export function AdminAction({ href, primary, children }: { href: string; primary?: boolean; children: React.ReactNode }) {
  return (
    <Link href={href} style={{
      display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 16px', borderRadius: 8, fontSize: 14, whiteSpace: 'nowrap',
      border: primary ? '0' : '1px solid var(--bg-border)', background: primary ? 'var(--gold)' : 'transparent',
      color: primary ? '#14110a' : 'var(--text-primary)', fontWeight: primary ? 600 : 400,
    }}>{children}</Link>
  )
}

export function AdminPageHeader({ crumbs, title, description, badge, actions, tabs, bare, children }: {
  crumbs?: Crumb[]
  title: React.ReactNode
  description?: React.ReactNode
  badge?: string | null | false
  actions?: React.ReactNode
  tabs?: AdminTab[]
  /** Be isoriniu tarpu ir linijos - kai antraste dedama i jau apribota konteineri. */
  bare?: boolean
  children?: React.ReactNode
}) {
  return (
    <header style={bare
      ? { display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 20 }
      : { display: 'flex', flexDirection: 'column', gap: 14, padding: '22px clamp(16px, 3vw, 32px) 0', borderBottom: tabs ? '0' : '1px solid var(--bg-border)', paddingBottom: tabs ? 0 : 18 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
          {crumbs && crumbs.length > 0 && (
            <nav aria-label="Kelias" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, fontSize: 13, color: 'var(--text-secondary)' }}>
              {crumbs.map((c, i) => (
                <span key={i} style={{ display: 'inline-flex', gap: 6 }}>
                  {c.href ? <Link href={c.href} style={{ color: 'var(--gold)' }}>{c.label}</Link> : <span>{c.label}</span>}
                  <span aria-hidden="true">/</span>
                </span>
              ))}
            </nav>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <h1 style={{ margin: 0, fontFamily: 'var(--rvn-font-display)', fontSize: 26, fontWeight: 700, letterSpacing: '0.04em', color: 'var(--text-primary)' }}>{title}</h1>
            {badge && <span style={{ fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#f0cf7a', border: '1px solid rgba(212,163,59,0.45)', borderRadius: 10, padding: '2px 8px' }}>{badge}</span>}
          </div>
          {description && <div style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--text-secondary)', maxWidth: 760 }}>{description}</div>}
        </div>
        {actions && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>{actions}</div>}
      </div>
      {children}
      {tabs && <AdminTabs tabs={tabs} />}
    </header>
  )
}

export function AdminSection({ title, description, actions, children }: { title?: string; description?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section style={{ background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', borderRadius: 12, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
      {(title || actions) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {title && <h2 style={{ margin: 0, fontSize: 13, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--gold)', fontWeight: 600 }}>{title}</h2>}
            {description && <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{description}</div>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  )
}
