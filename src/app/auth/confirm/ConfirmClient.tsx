'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

type Kind = 'email' | 'recovery' | 'email_change'
type Phase = 'loading' | 'ready' | 'busy' | 'done' | 'invalid' | 'network'

const KINDS: Record<string, Kind> = { signup: 'email', email: 'email', recovery: 'recovery', email_change: 'email_change' }
const PLAY_URL = 'https://play.ravenof.lt/digital/login'

const TX = {
  lt: {
    title: { email: 'Patvirtink el. paštą', recovery: 'Slaptažodžio keitimas', email_change: 'Patvirtink el. paštą' },
    body: {
      email: 'Paspausk mygtuką ir tavo paskyra bus patvirtinta.',
      recovery: 'Paspausk mygtuką ir galėsi įvesti naują slaptažodį.',
      email_change: 'Paspausk mygtuką ir el. paštas bus priskirtas tavo paskyrai.',
    },
    cta: { email: 'Patvirtinti', recovery: 'Tęsti', email_change: 'Patvirtinti' },
    busy: 'Tikrinama…',
    doneTitle: 'El. paštas patvirtintas',
    doneBody: 'Grįžk į žaidimą. Jei žaidi naršyklėje, spausk mygtuką.',
    play: 'Žaisti naršyklėje',
    badTitle: 'Nuoroda nebegalioja',
    badEmail: 'Ji jau panaudota arba pasibaigė. Pabandyk prisijungti: gal paskyra jau patvirtinta.',
    badRecovery: 'Ji jau panaudota arba pasibaigė. Paprašyk naujos.',
    again: 'Gauti naują nuorodą',
    net: 'Nėra ryšio arba bandyta per dažnai. Palauk minutę ir bandyk dar kartą.',
  },
  en: {
    title: { email: 'Confirm your email', recovery: 'Password reset', email_change: 'Confirm your email' },
    body: {
      email: 'Press the button to confirm your account.',
      recovery: 'Press the button to choose a new password.',
      email_change: 'Press the button to add this email to your account.',
    },
    cta: { email: 'Confirm', recovery: 'Continue', email_change: 'Confirm' },
    busy: 'Checking…',
    doneTitle: 'Email confirmed',
    doneBody: 'Go back to the game. If you play in a browser, press the button.',
    play: 'Play in the browser',
    badTitle: 'This link no longer works',
    badEmail: 'It was already used or has expired. Try signing in, your account may already be confirmed.',
    badRecovery: 'It was already used or has expired. Request a new one.',
    again: 'Get a new link',
    net: 'No connection, or too many tries. Wait a minute and try again.',
  },
}

export function ConfirmClient() {
  const router = useRouter()
  const [phase, setPhase] = useState<Phase>('loading')
  const [kind, setKind] = useState<Kind>('email')
  const [lang, setLang] = useState<'lt' | 'en'>('lt')
  const hash = useRef('')

  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const k = KINDS[q.get('type') ?? '']
    hash.current = q.get('token_hash') ?? ''
    setLang((navigator.language || 'lt').toLowerCase().startsWith('lt') ? 'lt' : 'en')
    if (k) setKind(k)
    setPhase(k && hash.current ? 'ready' : 'invalid')
  }, [])

  // Tik paspaudus: pašto skeneriai nuorodas atidaro patys ir vienkartinį kodą sunaudotų anksčiau už žmogų.
  const verify = async () => {
    if (phase !== 'ready' && phase !== 'network') return
    setPhase('busy')
    try {
      const { error } = await createClient().auth.verifyOtp({ token_hash: hash.current, type: kind })
      if (error) {
        const st = error.status ?? 0
        setPhase(st === 0 || st === 429 || st >= 500 ? 'network' : 'invalid')
        return
      }
    } catch { setPhase('network'); return }
    if (kind === 'recovery') { router.replace('/reset-password?from=mail'); return }
    window.history.replaceState(null, '', '/auth/confirm')
    setPhase('done')
  }

  const t = TX[lang]
  const btn = {
    display: 'inline-block', width: '100%', padding: '0.75rem 1rem', borderRadius: '0.5rem', textAlign: 'center' as const,
    background: 'var(--gold)', color: '#0a0a0f', fontWeight: 600, fontSize: '0.9rem',
  }
  const title = phase === 'done' ? t.doneTitle : phase === 'invalid' ? t.badTitle : t.title[kind]
  const body = phase === 'done' ? t.doneBody
    : phase === 'invalid' ? (kind === 'recovery' ? t.badRecovery : t.badEmail)
    : phase === 'network' ? t.net : t.body[kind]

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bg-base)' }}>
      <div className="w-full max-w-sm rounded-xl p-8 space-y-5 text-center"
        style={{ background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', visibility: phase === 'loading' ? 'hidden' : 'visible' }}>
        <p className="text-2xl font-bold tracking-widest" style={{ fontFamily: 'Cinzel, Georgia, serif', color: 'var(--gold)' }}>RAVENOF</p>
        <h1 className="text-lg font-bold" style={{ color: 'var(--text-primary)' }}>{title}</h1>
        <p role="status" className="text-sm" style={{ color: 'var(--text-secondary)', lineHeight: 1.6 }}>{body}</p>
        {(phase === 'ready' || phase === 'busy' || phase === 'network') && (
          <button type="button" onClick={verify} disabled={phase === 'busy'} className="transition-opacity hover:opacity-90 disabled:opacity-50" style={btn}>
            {phase === 'busy' ? t.busy : t.cta[kind]}
          </button>
        )}
        {(phase === 'done' || (phase === 'invalid' && kind !== 'recovery')) && (
          <a href={PLAY_URL} className="transition-opacity hover:opacity-90" style={btn}>{t.play}</a>
        )}
        {phase === 'invalid' && kind === 'recovery' && (
          <a href="/digital/forgot-password" className="transition-opacity hover:opacity-90" style={btn}>{t.again}</a>
        )}
      </div>
    </div>
  )
}
