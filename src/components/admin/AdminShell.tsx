'use client'

// Admin remas: nuolatinis soninis meniu su grupemis ir greita paieska (Ctrl+K).
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { ADMIN_NAV, MODERATOR_NAV, type AdminNavItem } from './adminNav'
import { APP_VERSION } from '@/lib/version'

const FULLSCREEN = ['/admin/playground']

function norm(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
}

export function AdminShell({ role, children }: { role: string; children: React.ReactNode }) {
  const pathname = usePathname() ?? '/admin'
  const router = useRouter()
  const groups = role === 'admin' ? ADMIN_NAV : MODERATOR_NAV
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setOpen(true)
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => { setOpen(false) }, [pathname])

  const all = useMemo(() => groups.flatMap((g) => g.items), [groups])
  // Aktyvus punktas = ilgiausias href, kuriuo prasideda kelias.
  const activeHref = useMemo(() => {
    let best = ''
    for (const it of all) {
      if ((pathname === it.href || pathname.startsWith(it.href + '/')) && it.href.length > best.length) best = it.href
    }
    return best
  }, [all, pathname])

  const nq = norm(q.trim())
  const match = (it: AdminNavItem) => !nq || norm(it.label + ' ' + (it.keywords ?? '')).includes(nq)
  const firstHit = nq ? all.find(match) : undefined

  if (FULLSCREEN.some((p) => pathname.startsWith(p))) return <>{children}</>

  const linkStyle = (active: boolean): React.CSSProperties => ({
    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8,
    minHeight: 34, padding: '4px 10px', borderRadius: 8, fontSize: 14,
    color: active ? '#f0cf7a' : 'var(--text-primary)',
    background: active ? 'rgba(212,163,59,0.14)' : 'transparent',
    fontWeight: active ? 600 : 400,
  })

  return (
    <div className="rvn-admin">
      <style>{`
        .rvn-admin{display:flex;min-height:100vh;background:var(--bg-base)}
        .rvn-admin-side{width:252px;flex:none;position:sticky;top:0;height:100vh;overflow-y:auto;box-sizing:border-box;
          background:#0d0b12;border-right:1px solid var(--bg-border);padding:18px 12px;display:flex;flex-direction:column;gap:16px}
        .rvn-admin-main{flex:1;min-width:0}
        .rvn-admin-side a:hover{background:rgba(255,255,255,0.05)}
        .rvn-admin-toggle{display:none}
        @media (max-width: 900px){
          .rvn-admin{flex-direction:column}
          .rvn-admin-side{width:auto;height:auto;position:static;border-right:0;border-bottom:1px solid var(--bg-border)}
          .rvn-admin-side[data-open="false"] .rvn-admin-groups{display:none}
          .rvn-admin-toggle{display:inline-flex}
        }
      `}</style>
      <nav className="rvn-admin-side" aria-label="Admin meniu" data-open={open ? 'true' : 'false'}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 8px' }}>
          <Link href="/admin" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontFamily: 'var(--rvn-font-display)', fontWeight: 700, fontSize: 18, letterSpacing: '0.08em', color: 'var(--gold)' }}>RAVENOF</span>
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Admin panelė · v{APP_VERSION}</span>
          </Link>
          <button type="button" className="rvn-admin-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}
            style={{ height: 40, padding: '0 14px', borderRadius: 8, border: '1px solid var(--bg-border)', background: 'transparent', color: 'var(--text-primary)', fontSize: 13 }}>
            {open ? 'Slėpti meniu' : 'Meniu'}
          </button>
        </div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '0 4px' }}>
          <span style={{ fontSize: 11, letterSpacing: '0.1em', color: 'var(--text-secondary)' }}>GREITA PAIEŠKA · CTRL+K</span>
          <input ref={inputRef} type="search" value={q} placeholder="Puslapis, pvz. „balsai“"
            onChange={(e) => { setQ(e.target.value); setOpen(true) }}
            onKeyDown={(e) => { if (e.key === 'Enter' && firstHit) { router.push(firstHit.href); setQ('') } if (e.key === 'Escape') setQ('') }}
            style={{ height: 36, boxSizing: 'border-box', background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', borderRadius: 8, color: 'var(--text-primary)', padding: '0 10px', fontSize: 13 }} />
        </label>
        <div className="rvn-admin-groups" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {role === 'admin' && !nq && (
            <Link href="/admin" style={linkStyle(pathname === '/admin')} aria-current={pathname === '/admin' ? 'page' : undefined}>Apžvalga</Link>
          )}
          {groups.map((g) => {
            const items = g.items.filter(match)
            if (!items.length) return null
            return (
              <div key={g.name} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                <div style={{ fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-secondary)', padding: '0 10px 4px' }}>{g.name}</div>
                {items.map((it) => (
                  <Link key={it.href} href={it.href} style={linkStyle(it.href === activeHref)} aria-current={it.href === activeHref ? 'page' : undefined}>
                    <span>{it.label}</span>
                    {it.tag && <span style={{ fontSize: 11, color: '#f0cf7a', border: '1px solid rgba(212,163,59,0.45)', borderRadius: 10, padding: '1px 7px' }}>{it.tag}</span>}
                  </Link>
                ))}
              </div>
            )
          })}
          {nq && !firstHit && <div style={{ fontSize: 13, color: 'var(--text-secondary)', padding: '0 10px' }}>Nieko nerasta.</div>}
          <div style={{ borderTop: '1px solid var(--bg-border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <Link href="/digital" style={linkStyle(false)}>Į žaidimą</Link>
            <Link href="/me" style={linkStyle(false)}>Mano profilis</Link>
          </div>
        </div>
      </nav>
      <div className="rvn-admin-main">{children}</div>
    </div>
  )
}
