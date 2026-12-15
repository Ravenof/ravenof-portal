// Diagnostika: kodėl EN režime skamba LT balsai. Nieko nekeičia.
import fs from 'node:fs'
import { createClient } from '@supabase/supabase-js'
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const anon = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false } })

const la = []; for (let f = 0; ; f += 1000) { const { data, error } = await sb.from('localized_audio').select('owner_type, owner_id, locale, trigger, enabled').range(f, f + 999); if (error) { console.log('localized_audio KLAIDA:', error.message); break } la.push(...data); if (data.length < 1000) break }
const cnt = {}; for (const r of la) { const k = `${r.owner_type}/${r.locale}/${r.trigger}${r.enabled ? '' : ' (išjungta)'}`; cnt[k] = (cnt[k] ?? 0) + 1 }
console.log('localized_audio eilutės:', cnt)

const sample = la.find((r) => r.owner_type === 'card' && r.locale === 'en')
if (sample) { const { data, error } = await anon.rpc('rvn_get_localized_audio', { p_owner_type: 'card', p_ids: [sample.owner_id], p_locale: 'en' }); console.log('RPC (kaip žaidėjas) EN:', error ? 'KLAIDA ' + error.message : (JSON.stringify(data).slice(0, 160))) }

const cards = []; for (let f = 0; ; f += 1000) { const { data } = await sb.from('cards').select('id, name, status, gameplay').range(f, f + 999); cards.push(...data); if (data.length < 1000) break }
const enIds = new Set(la.filter((r) => r.owner_type === 'card' && r.locale === 'en' && r.trigger === 'summon').map((r) => r.owner_id))
const ltOnly = cards.filter((c) => c.status === 'active' && (c.gameplay?.voiceLines?.length ?? 0) > 0 && !enIds.has(String(c.id)))
console.log(`\nAktyvios kortos su LT balsu (gameplay.voiceLines), bet BE EN: ${ltOnly.length}`); for (const c of ltOnly) console.log('  ', c.name)
const sk = []; for (const c of cards) for (const s of c.gameplay?.championSkillConfig?.skills ?? []) if ((s.voiceLines?.length ?? 0) > 0 && !(s.voiceLinesEn?.length)) sk.push(`${c.name} – ${s.name ?? '?'}`)
console.log(`\nČempionų gebėjimai su LT balsu, bet BE EN: ${sk.length}`); for (const s of sk) console.log('  ', s)
