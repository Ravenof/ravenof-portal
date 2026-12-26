// ── Savo paskyros eilutė ─────────────────────────────────────────────────────
// Balansas, nustatymai ir paskutinis prisijungimas skaitomi per rvn_get_my_profile(), ne iš profiles lentelės:
// po 20270115_profile_privacy.sql šie stulpeliai lentelėje klientui nebematomi (kad jų nematytų kiti žaidėjai).
import { createClient } from '@/lib/supabase/client'

/** Grąžina prašytus savo profilio laukus (null – neprisijungęs arba klaida). */
export async function readMyProfile<T extends Record<string, unknown>>(uid: string, cols: string): Promise<T | null> {
  const sb = createClient()
  const { data, error } = await sb.rpc('rvn_get_my_profile')
  if (!error && data) return data as T
  // DB dar be 946 migracijos – senas kelias
  const { data: old } = await sb.from('profiles').select(cols).eq('id', uid).maybeSingle()
  return (old as unknown as T | null) ?? null
}
