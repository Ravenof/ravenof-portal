// ── Nustatymų sinchronizavimas su DB (per vartotoją, kad išliktų kitur) ───────
import { createClient } from '@/lib/supabase/client'
import { readMyProfile } from '@/lib/digital/myProfile'
import { getSettings, hydrateSettings, getVoiceLocale, setVoiceLocale, type DigitalSettings } from '@/lib/settings'
import { subscribeExplicitLocale } from '@/lib/i18n/core'

/** Užkrauna vartotojo nustatymus iš profilio ir pritaiko (jei prisijungęs). */
export async function loadDigitalSettings(): Promise<void> {
  try {
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return
    const s = (await readMyProfile<{ digital_settings?: Partial<DigitalSettings> }>(user.id, 'digital_settings'))?.digital_settings
    if (s && typeof s === 'object') hydrateSettings(s)
  } catch { /* tyliai – localStorage lieka šaltiniu */ }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null
/** Išsaugo dabartinius nustatymus į DB (debounced, fire-and-forget). */
export function saveDigitalSettings(): void {
  if (saveTimer) clearTimeout(saveTimer)
  saveTimer = setTimeout(async () => {
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return
      await supabase.rpc('rvn_save_digital_settings', { p_settings: getSettings() as unknown as Record<string, unknown> })
    } catch { /* tyliai */ }
  }, 600)
}

// 862: žaidėjui pakeitus UI kalbą, balsų kalba grįžta į 'auto' (seka UI kalbą),
// kitaip anksčiau pasirinkta LT/EN likdavo ir balsai „nepersijungdavo".
if (typeof window !== 'undefined') {
  subscribeExplicitLocale(() => {
    if (getVoiceLocale() !== 'auto') { setVoiceLocale('auto'); saveDigitalSettings() }
  })
}
