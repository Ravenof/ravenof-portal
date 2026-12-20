'use client'

// ── Admin: beta registracijos + prieigos raktai (CD key) ──────────────────────
// Registracijos ateina iš ravenof.lt/beta (rvn_beta_signup). Čia adminas sukuria raktą
// (rvn_admin_beta_issue_key), išsiunčia jį laišku (mailto – atsidaro pašto programa su
// paruoštu tekstu) ir mato, ar / kas jį aktyvavo. Užraktas: src/components/digital/BetaGate.tsx.
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createClient } from '@/lib/supabase/client'
import { formatBetaKey } from '@/components/digital/BetaGate'

type Signup = { id: number; email: string; name: string | null; platforms: string[]; lang: string | null; status: string; created_at: string }
type Key = { code: string; signup_id: number | null; email: string | null; note: string | null; created_at: string; redeemed_by: string | null; redeemed_at: string | null; revoked_at: string | null }

const PL: Record<string, string> = { android: 'Android', pc: 'PC (Steam)', web: 'Naršyklė' }
const when = (s?: string | null) => (s ? new Date(s).toLocaleString('lt-LT', { dateStyle: 'short', timeStyle: 'short' }) : '—')
const btn: CSSProperties = { padding: '0.3rem 0.65rem', borderRadius: 7, fontSize: 12, fontWeight: 600, cursor: 'pointer', whiteSpace: 'nowrap' }
const bGold: CSSProperties = { ...btn, background: 'rgba(212,163,59,0.18)', border: '1px solid rgba(212,163,59,0.55)', color: '#f2c45a' }
const bGreen: CSSProperties = { ...btn, background: 'rgba(34,197,94,0.18)', border: '1px solid rgba(34,197,94,0.5)', color: '#86efac' }
const bRed: CSSProperties = { ...btn, background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.45)', color: '#fca5a5' }
const bGrey: CSSProperties = { ...btn, background: 'rgba(120,120,140,0.18)', border: '1px solid rgba(255,255,255,0.12)', color: 'var(--text-secondary)' }
const card: CSSProperties = { background: 'rgba(10,8,16,0.6)', border: '1px solid var(--bg-border)', borderRadius: 12, padding: '0.85rem 1rem' }

function mailto(email: string, code: string, lang: string | null): string {
  const k = formatBetaKey(code)
  const en = lang === 'en'
  const subject = en ? 'Your Ravenof beta key' : 'Tavo Ravenof beta raktas'
  const body = en
    ? `Hi!\n\nThanks for signing up for the Ravenof closed beta. Your access key:\n\n${k}\n\nHow to start:\n1. Open Ravenof (Android app or play.ravenof.lt in your browser).\n2. Sign in, create an account or play as a guest.\n3. Enter the key when asked. It is linked to the account you use, so it works only once.\n\nSee you on the battlefield!\nKaukas Games`
    : `Sveiki!\n\nAčiū, kad užsiregistravote į uždarą Ravenof beta testą. Jūsų prieigos raktas:\n\n${k}\n\nKaip pradėti:\n1. Atsidarykite Ravenof (Android programėlėje arba naršyklėje play.ravenof.lt).\n2. Prisijunkite, susikurkite paskyrą arba žaiskite kaip svečias.\n3. Paprašius įveskite raktą. Jis prisiriša prie tos paskyros, todėl tinka tik vieną kartą.\n\nIki pasimatymo mūšio lauke!\nKaukas Games`
  return `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}

export function BetaAdminClient() {
  const supabase = useMemo(() => createClient(), [])
  const [signups, setSignups] = useState<Signup[]>([])
  const [keys, setKeys] = useState<Key[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [gate, setGate] = useState<boolean | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [filter, setFilter] = useState<'all' | 'new' | 'invited' | 'active'>('all')
  const [note, setNote] = useState('')

  const refresh = useCallback(async () => {
    const [s, k, a] = await Promise.all([
      supabase.from('beta_signups').select('id, email, name, platforms, lang, status, created_at').order('created_at', { ascending: false }).limit(2000),
      supabase.from('beta_keys').select('code, signup_id, email, note, created_at, redeemed_by, redeemed_at, revoked_at').order('created_at', { ascending: false }).limit(5000),
      supabase.rpc('rvn_beta_access'),
    ])
    if (k.error) { setErr(k.error.message.includes('beta_keys') ? 'Migracija 20261221b_beta_keys.sql dar nepaleista.' : k.error.message); return }
    if (s.error) { setErr(s.error.message); return }
    setErr(null)
    const ks = (k.data ?? []) as Key[]
    setSignups((s.data ?? []) as Signup[]); setKeys(ks)
    setGate(a.data ? !!(a.data as { gate?: boolean }).gate : null)
    const ids = [...new Set(ks.map((x) => x.redeemed_by).filter(Boolean))] as string[]
    if (ids.length) {
      const { data: ps } = await supabase.from('profiles').select('id, username').in('id', ids)
      setNames(Object.fromEntries((ps ?? []).map((p: { id: string; username: string | null }) => [p.id, p.username ?? p.id.slice(0, 8)])))
    }
  }, [supabase])
  useEffect(() => { void refresh() }, [refresh])

  const keyBySignup = useMemo(() => {
    const m = new Map<number, Key>()
    for (const k of keys) if (k.signup_id != null && !k.revoked_at && !m.has(k.signup_id)) m.set(k.signup_id, k)
    return m
  }, [keys])

  const issue = async (signupId: number | null, n?: string): Promise<string | null> => {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.rpc('rvn_admin_beta_issue_key', { p_signup_id: signupId, p_note: n ?? null })
    setBusy(false)
    if (error) { setMsg(`KLAIDA: ${error.message}`); return null }
    await refresh()
    return String(data)
  }
  const issueAndMail = async (s: Signup) => {
    const code = keyBySignup.get(s.id)?.code ?? await issue(s.id)
    if (code) { window.location.href = mailto(s.email, code, s.lang); setMsg(`✓ Raktas ${formatBetaKey(code)} – atsidarė laiškas ${s.email}`) }
  }
  const copy = async (code: string) => {
    try { await navigator.clipboard.writeText(formatBetaKey(code)); setMsg(`✓ Nukopijuota: ${formatBetaKey(code)}`) } catch { window.prompt('Raktas:', formatBetaKey(code)) }
  }
  const revoke = async (code: string) => {
    if (!window.confirm(`Atšaukti raktą ${formatBetaKey(code)}? Jį aktyvavęs žaidėjas vėl bus užrakintas.`)) return
    setBusy(true)
    const { error } = await supabase.rpc('rvn_admin_beta_revoke_key', { p_code: code })
    setBusy(false); setMsg(error ? `KLAIDA: ${error.message}` : `✓ Atšauktas ${formatBetaKey(code)}`)
    void refresh()
  }
  const toggleGate = async () => {
    if (gate === null) return
    const next = !gate
    if (!window.confirm(next ? 'ĮJUNGTI beta užraktą? Žaisti galės tik admin, tester ir aktyvavę raktą.' : 'IŠJUNGTI beta užraktą? Naršyklėje ir Android žaisti galės VISI be rakto.')) return
    setBusy(true)
    const { error } = await supabase.rpc('rvn_admin_beta_gate_set', { p_on: next })
    setBusy(false); setMsg(error ? `KLAIDA: ${error.message}` : `✓ Užraktas ${next ? 'įjungtas' : 'išjungtas'}`)
    void refresh()
  }

  const activeCount = keys.filter((k) => k.redeemed_by && !k.revoked_at).length
  const count = (p: string) => signups.filter((r) => r.platforms?.includes(p)).length
  const shown = signups.filter((s) => {
    const k = keyBySignup.get(s.id)
    if (filter === 'new') return !k
    if (filter === 'invited') return !!k && !k.redeemed_by
    if (filter === 'active') return !!k?.redeemed_by
    return true
  })
  const freeKeys = keys.filter((k) => k.signup_id == null)

  if (err) return <div style={{ ...card, color: '#fca5a5' }}>{err}</div>

  return (
    <div className="space-y-4">
      {msg && <div style={{ ...card, padding: '0.55rem 1rem', fontSize: 13, color: msg.startsWith('KLAIDA') ? '#fca5a5' : '#86efac' }}>{msg}</div>}

      <div style={{ ...card, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
        <div className="text-sm" style={{ color: 'var(--text-secondary)' }}>
          Beta užraktas (naršyklė + Android):{' '}
          <b style={{ color: gate ? '#86efac' : '#fca5a5' }}>{gate === null ? '…' : gate ? 'ĮJUNGTAS' : 'IŠJUNGTAS – žaisti gali visi'}</b>
          <span className="block text-xs mt-1">Be rakto gali žaisti tik admin ir tester. PC / Steam užrakto nėra.</span>
        </div>
        <button type="button" disabled={busy || gate === null} onClick={() => { void toggleGate() }} style={gate ? bRed : bGreen}>{gate ? 'Išjungti užraktą' : 'Įjungti užraktą'}</button>
      </div>

      <div className="flex flex-wrap gap-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
        <span>Registracijų: <b style={{ color: 'var(--text-primary)' }}>{signups.length}</b></span>
        {Object.entries(PL).map(([k, v]) => <span key={k}>{v}: <b style={{ color: 'var(--text-primary)' }}>{count(k)}</b></span>)}
        <span>Raktų išduota: <b style={{ color: 'var(--text-primary)' }}>{keys.filter((k) => !k.revoked_at).length}</b></span>
        <span>Aktyvuota: <b style={{ color: '#86efac' }}>{activeCount}</b></span>
      </div>

      <div className="flex flex-wrap gap-2">
        {([['all', 'Visi'], ['new', 'Be rakto'], ['invited', 'Raktas išsiųstas'], ['active', 'Aktyvavo']] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setFilter(k)} style={filter === k ? bGold : bGrey}>{l}</button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left" style={{ color: 'var(--text-secondary)' }}>
            <th className="py-2 pr-3">Laikas</th><th className="pr-3">El. paštas</th><th className="pr-3">Vardas</th><th className="pr-3">Platformos</th><th className="pr-3">Raktas</th><th className="pr-3">Būsena</th><th />
          </tr></thead>
          <tbody>
            {shown.map((s) => {
              const k = keyBySignup.get(s.id)
              return (
                <tr key={s.id} style={{ borderTop: '1px solid var(--bg-border)' }}>
                  <td className="py-1.5 pr-3 whitespace-nowrap">{when(s.created_at)}</td>
                  <td className="pr-3">{s.email}</td>
                  <td className="pr-3">{s.name ?? '—'}</td>
                  <td className="pr-3">{(s.platforms ?? []).map((p) => PL[p] ?? p).join(', ') || '—'}{s.lang === 'en' ? ' · EN' : ''}</td>
                  <td className="pr-3 whitespace-nowrap" style={{ fontFamily: 'ui-monospace, monospace' }}>{k ? formatBetaKey(k.code) : '—'}</td>
                  <td className="pr-3 whitespace-nowrap">
                    {!k ? <span style={{ color: 'var(--text-secondary)' }}>Laukia</span>
                      : k.redeemed_by ? <span style={{ color: '#86efac' }}>Aktyvavo {names[k.redeemed_by] ?? ''} · {when(k.redeemed_at)}</span>
                      : <span style={{ color: '#f2c45a' }}>Išsiųstas {when(k.created_at)}</span>}
                  </td>
                  <td className="py-1.5 whitespace-nowrap" style={{ display: 'flex', gap: 6 }}>
                    <button type="button" disabled={busy} onClick={() => { void issueAndMail(s) }} style={k ? bGrey : bGold}>{k ? 'Laiškas dar kartą' : 'Suteikti raktą'}</button>
                    {k && <button type="button" onClick={() => { void copy(k.code) }} style={bGrey}>Kopijuoti</button>}
                    {k && <button type="button" disabled={busy} onClick={() => { void revoke(k.code) }} style={bRed}>Atšaukti</button>}
                  </td>
                </tr>
              )
            })}
            {shown.length === 0 && <tr><td colSpan={7} className="py-6 text-center" style={{ color: 'var(--text-secondary)' }}>Nieko nerasta.</td></tr>}
          </tbody>
        </table>
      </div>

      <div style={card} className="space-y-3">
        <p className="text-sm m-0" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>Raktai be registracijos (draugams, streameriams ir pan.)</p>
        <div className="flex flex-wrap gap-2 items-center">
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Kam (pastaba)" maxLength={200}
            style={{ padding: '0.35rem 0.55rem', borderRadius: 6, background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)', color: 'var(--text-primary)', fontSize: 13, minWidth: 240 }} />
          <button type="button" disabled={busy} style={bGold} onClick={async () => { const c = await issue(null, note); if (c) { setNote(''); void copy(c) } }}>Sukurti raktą</button>
        </div>
        {freeKeys.length > 0 && (
          <table className="w-full text-sm">
            <tbody>
              {freeKeys.map((k) => (
                <tr key={k.code} style={{ borderTop: '1px solid var(--bg-border)', opacity: k.revoked_at ? 0.5 : 1 }}>
                  <td className="py-1.5 pr-3 whitespace-nowrap" style={{ fontFamily: 'ui-monospace, monospace' }}>{formatBetaKey(k.code)}</td>
                  <td className="pr-3">{k.note ?? '—'}</td>
                  <td className="pr-3 whitespace-nowrap">{k.revoked_at ? 'Atšauktas' : k.redeemed_by ? <span style={{ color: '#86efac' }}>Aktyvavo {names[k.redeemed_by] ?? ''} · {when(k.redeemed_at)}</span> : `Sukurtas ${when(k.created_at)}`}</td>
                  <td className="whitespace-nowrap" style={{ display: 'flex', gap: 6, padding: '0.3rem 0' }}>
                    <button type="button" onClick={() => { void copy(k.code) }} style={bGrey}>Kopijuoti</button>
                    {!k.revoked_at && <button type="button" disabled={busy} onClick={() => { void revoke(k.code) }} style={bRed}>Atšaukti</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
