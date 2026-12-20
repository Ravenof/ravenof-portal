'use client'

// ── Uždaros beta užraktas ─────────────────────────────────────────────────────
// Naršyklėje ir Android'e žaisti gali tik paskyra (ar svečias) su aktyvuotu beta raktu,
// arba admin / tester. Kitiems – pilno ekrano užrakto langas su rakto įvedimu.
// PC / Steam – be užrakto. Prisijungimo / registracijos ekranai neuždengiami.
// Šaltinis – rvn_beta_access() (migr. 20261221b_beta_keys.sql). Jei užklausa nepavyksta
// (nėra ryšio, migracija dar nepaleista) – naudojamas paskutinis žinomas šios paskyros
// atsakymas, o jo nesant – žaidimas neužrakinamas (kad klaida neužblokuotų visų).
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { getPlatform } from '@/lib/digital/platform'
import { useT } from '@/lib/i18n/react'

const SIGNUP_URL = 'https://ravenof.lt/beta'
const AUTH_ROUTES = ['/digital/register', '/digital/login', '/digital/forgot-password', '/digital/auth/callback']
const cacheKey = (uid: string) => `rvn.beta.access.${uid}`
const ls = {
  get(k: string): string | null { try { return window.localStorage.getItem(k) } catch { return null } },
  set(k: string, v: string) { try { window.localStorage.setItem(k, v) } catch { /* privatus režimas */ } },
}

type Status = { uid: string; locked: boolean; guest: boolean; email: string | null } | null

/** Formatas RVN-XXXX-XXXX-XXXX (rodymui / laiškui). */
export function formatBetaKey(code: string): string {
  return `RVN-${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8, 12)}`
}

export function BetaGate({ pathname }: { pathname: string }) {
  const t = useT()
  const router = useRouter()
  const [status, setStatus] = useState<Status>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(null)
  const gated = getPlatform() !== 'steam'

  const check = useCallback(async () => {
    if (!gated) return
    const supabase = createClient()
    const { data } = await supabase.auth.getUser()
    const u = data.user
    if (!u) { setStatus(null); return }
    const base = { uid: u.id, guest: !!u.is_anonymous, email: u.email ?? null }
    const { data: res, error } = await supabase.rpc('rvn_beta_access')
    if (error || !res) {
      const cached = ls.get(cacheKey(u.id))
      setStatus({ ...base, locked: cached === 'locked' })
      return
    }
    const locked = !(res as { access?: boolean }).access
    ls.set(cacheKey(u.id), locked ? 'locked' : 'open')
    setStatus({ ...base, locked })
  }, [gated])

  useEffect(() => {
    if (!gated) return
    void check()
    const { data: sub } = createClient().auth.onAuthStateChange((ev) => {
      if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT' || ev === 'USER_UPDATED') void check()
    })
    const onFocus = () => void check()
    window.addEventListener('focus', onFocus)
    return () => { sub.subscription.unsubscribe(); window.removeEventListener('focus', onFocus) }
  }, [check, gated])

  if (!gated || !status?.locked || AUTH_ROUTES.includes(pathname)) return null

  const redeem = async () => {
    if (busy || code.trim().length < 6) return
    setBusy(true); setMsg(null)
    const { data, error } = await createClient().rpc('rvn_beta_redeem', { p_code: code })
    setBusy(false)
    if (error) { setMsg({ text: t('common.beta.errNetwork') }); return }
    const r = String(data)
    if (r === 'ok' || r === 'already') {
      ls.set(cacheKey(status.uid), 'open')
      setMsg({ text: t('common.beta.ok'), ok: true })
      window.setTimeout(() => { void check() }, 900)
      return
    }
    const errKey: Record<string, string> = { invalid: 'errInvalid', used: 'errUsed', revoked: 'errRevoked', auth: 'errAuth' }
    setMsg({ text: t(`common.beta.${errKey[r] ?? 'errInvalid'}`) })
  }
  const otherAccount = async () => {
    await createClient().auth.signOut()
    setStatus(null)
    router.replace('/digital/login')
  }

  return (
    <div role="dialog" aria-modal="true" style={{
      position: 'fixed', inset: 0, zIndex: 8900, display: 'grid', placeItems: 'center', overflow: 'auto',
      padding: 'max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))',
      background: 'radial-gradient(70% 60% at 50% 45%, #221a2c 0%, #0a0a0f 72%)', color: 'var(--ravenof-text-primary, #e8e2d4)',
    }}>
      <div style={{ width: 'min(520px, 100%)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/ravenof-logo.png" alt="Ravenof" draggable={false} style={{ width: 'min(46vw, 260px)', maxHeight: '22vh', objectFit: 'contain', filter: 'drop-shadow(0 12px 40px rgba(0,0,0,.8))' }} />
        <h1 style={{ margin: 0, font: '700 22px var(--ravenof-font-display, Cinzel, serif)', color: 'var(--ravenof-gold, #d9b45c)' }}>{t('common.beta.title')}</h1>
        <p style={{ margin: 0, font: '400 14px/1.5 var(--ravenof-font-body, Inter, sans-serif)', color: 'var(--ravenof-text-secondary, #b5aea0)' }}>{t('common.beta.body')}</p>
        <form onSubmit={(e) => { e.preventDefault(); void redeem() }} style={{ display: 'flex', gap: 8, width: '100%', marginTop: 4 }}>
          <input value={code} onChange={(e) => { setCode(e.target.value.toUpperCase()); setMsg(null) }} placeholder="RVN-XXXX-XXXX-XXXX" autoCapitalize="characters" autoCorrect="off" spellCheck={false} maxLength={24} aria-label={t('common.beta.placeholder')}
            style={{ flex: 1, minWidth: 0, padding: '12px 14px', borderRadius: 10, border: '1px solid rgba(212,163,59,.35)', background: 'rgba(255,255,255,.05)', color: 'inherit', font: '700 16px ui-monospace, Menlo, Consolas, monospace', letterSpacing: '.08em', textAlign: 'center' }} />
          <button type="submit" disabled={busy || code.trim().length < 6}
            style={{ flex: 'none', border: 0, borderRadius: 10, padding: '0 20px', font: '800 15px var(--ravenof-font-display, Cinzel, serif)', color: '#1a0f04', cursor: busy ? 'wait' : 'pointer', opacity: busy || code.trim().length < 6 ? 0.55 : 1, background: 'linear-gradient(180deg,#ffe08a,#d4a33b 60%,#b5852a)' }}>
            {busy ? t('common.beta.activating') : t('common.beta.activate')}
          </button>
        </form>
        {msg && <p role="status" style={{ margin: 0, font: '600 14px var(--ravenof-font-body, Inter, sans-serif)', color: msg.ok ? '#86efac' : '#fca5a5' }}>{msg.text}</p>}
        <p style={{ margin: '6px 0 0', font: '400 13px var(--ravenof-font-body, Inter, sans-serif)', color: 'var(--ravenof-text-secondary, #b5aea0)' }}>
          {t('common.beta.noKey')}{' '}
          <a href={SIGNUP_URL} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--ravenof-gold, #d9b45c)', fontWeight: 700 }}>{t('common.beta.signup')}</a>
        </p>
        <p style={{ margin: 0, font: '400 12px var(--ravenof-font-body, Inter, sans-serif)', color: 'rgba(181,174,160,.75)' }}>
          {status.guest ? t('common.beta.guest') : t('common.beta.signedInAs', { email: status.email ?? '—' })}
          {' · '}
          <button type="button" onClick={() => { void otherAccount() }} style={{ border: 0, background: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>{t('common.beta.otherAccount')}</button>
        </p>
      </div>
    </div>
  )
}
