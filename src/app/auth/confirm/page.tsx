import type { Metadata } from 'next'
import { ConfirmClient } from './ConfirmClient'

// Laiškų nuorodos (Supabase šablonai) veda čia, o ne į supabase.co: domenas sutampa su siuntėju,
// ir nuoroda veikia bet kuriame įrenginyje (token_hash, be PKCE slapuko).
export const metadata: Metadata = { title: 'Patvirtinimas', robots: { index: false, follow: false }, referrer: 'no-referrer' }

export default function Page() { return <ConfirmClient /> }
