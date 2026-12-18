// ── Naujoko kelio vietinės žymės (per paskyrą, šiame įrenginyje) ──────────────
//   avatar  – avataras jau pasirinktas (pirmas onboarding žingsnis atliktas)
//   skipTut – žaidėjas praleido mokymus (režimų nebeužrakinam)
// Tik patogumui: praradus žymes (kitas įrenginys) žaidėjas tiesiog dar kartą pamato tą patį žingsnį.
import { createClient } from '@/lib/supabase/client'

export type ObFlag = 'avatar' | 'skipTut'

export async function obUid(): Promise<string> {
  try { const { data } = await createClient().auth.getUser(); return data.user?.id ?? 'anon' } catch { return 'anon' }
}
export function obGet(uid: string, k: ObFlag): boolean {
  try { return window.localStorage.getItem(`rvn.ob.${k}.${uid}`) === '1' } catch { return false }
}
export function obSet(uid: string, k: ObFlag): void {
  try { window.localStorage.setItem(`rvn.ob.${k}.${uid}`, '1') } catch { /* privatus režimas */ }
}
