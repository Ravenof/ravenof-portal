'use client'

// ── Užblokuota paskyra (profiles.role = 'banned') ────────────────────────────
// Prisijungti užblokuotam neleidžia pats serveris (946 migracija); šitas langas – tam, kas blokavimo metu jau žaidė.
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { useAccount } from '@/lib/digital/accountStore'
import { useT } from '@/lib/i18n/react'

export function BanGate() {
  const t = useT()
  const router = useRouter()
  const banned = useAccount((s) => s.profile?.role === 'banned')
  if (!banned) return null
  const leave = async () => {
    await createClient().auth.signOut({ scope: 'local' })
    useAccount.setState({ profile: null, balances: null, rankStep: null })
    router.replace('/digital/login')
  }
  return createPortal(
    <div role="alertdialog" aria-modal="true" className="ravenof-body" style={{ position: 'fixed', inset: 0, zIndex: 100000, display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center', background: 'radial-gradient(70% 60% at 50% 45%, #2c1a1e 0%, #0a0a0f 72%)', color: 'var(--ravenof-text-primary, #e8e2d4)' }}>
      <div style={{ width: 'min(460px, 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14 }}>
        <h1 style={{ margin: 0, font: '700 22px var(--ravenof-font-display, Cinzel, serif)', color: '#e07a86' }}>{t('auth.banned.title')}</h1>
        <p style={{ margin: 0, font: '400 14px/1.5 var(--ravenof-font-body, Inter, sans-serif)', color: 'var(--ravenof-text-secondary, #b5aea0)' }}>{t('auth.banned.body')}</p>
        <button type="button" onClick={() => { void leave() }} className="ravenof-btn ravenof-btn-secondary">{t('auth.banned.leave')}</button>
      </div>
    </div>, document.body)
}
