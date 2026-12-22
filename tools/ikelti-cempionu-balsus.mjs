// Naujų čempionų balsų įkėlimas (store-media/cempionu-balsai/<čempionas>-<frazė>_<lt|en>.mp3 + frazes.json).
//   node tools/ikelti-cempionu-balsus.mjs                      -> tik patikra, nieko nekeičia
//   node tools/ikelti-cempionu-balsus.mjs --ikelti             -> atsarginė kopija, įkėlimas, nuorodų pakeitimas DB
//   node tools/ikelti-cempionu-balsus.mjs --atstatyti <failas> -> grąžina ankstesnius balsus iš atsarginės kopijos
// Nauji įrašai – NEPATVIRTINTI (tvirtinama /admin/card-voices); seni failai saugykloje netrinami.
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) { console.error('[X] .env.local trūksta Supabase raktų'); process.exit(1) }
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const DIR = path.join('store-media', 'cempionu-balsai')
const VERSIJA = '2026-12-22'
const LANGS = ['lt', 'en']
const CHAMPS = [['lisarijus', /lisarij/i], ['galdrianas', /galdrian/i], ['zertahulas', /zertahul/i], ['juodasmakris', /juodasmakr/i], ['prazaras', /prazar/i], ['skragas', /skrag/i], ['golemas', /dorianos golem/i]]
const VOICE = ['voiceLines', 'voiceLinesEn', 'voiceApproved', 'voiceApprovedUrls']
const must = ({ data, error }, what) => { if (error) throw new Error(`${what}: ${error.message}`); return data }

const gi = process.argv.indexOf('--atstatyti')
if (gi > 0) {
  const b = JSON.parse(fs.readFileSync(process.argv[gi + 1], 'utf8'))
  for (const c of b.cards) {
    // grąžinam TIK balso laukus – kiti kortos pakeitimai lieka
    const g = must(await sb.from('cards').select('gameplay').eq('id', c.id).single(), c.name).gameplay
    ;(g?.championSkillConfig?.skills ?? []).forEach((s, i) => { for (const k of VOICE) { if (c.skills[i]?.[k] === undefined) delete s[k]; else s[k] = c.skills[i][k] } })
    must(await sb.from('cards').update({ gameplay: g }).eq('id', c.id), c.name)
  }
  must(await sb.from('localized_audio').delete().eq('owner_type', 'card').eq('trigger', 'summon').in('owner_id', b.cards.map((c) => String(c.id))), 'valymas')
  if (b.audio.length) must(await sb.from('localized_audio').insert(b.audio), 'atstatymas')
  console.log(`Atstatyta: kortų ${b.cards.length}, iškvietimo įrašų ${b.audio.length}`); process.exit(0)
}

const text = JSON.parse(fs.readFileSync(path.join(DIR, 'frazes.json'), 'utf8'))
const all = must(await sb.from('cards').select('id, name, is_champion, champion_group, champion_phase, gameplay').or('is_champion.eq.true,champion_group.not.is.null').limit(1000), 'kortos')
const plan = CHAMPS.map(([key, re]) => ({ key, cards: all.filter((c) => re.test(c.name)).sort((a, b) => (a.champion_phase ?? 1) - (b.champion_phase ?? 1)) }))
const ids = plan.flatMap((p) => p.cards.map((c) => String(c.id)))
const audio = must(await sb.from('localized_audio').select('*').eq('owner_type', 'card').eq('trigger', 'summon').in('owner_id', ids), 'localized_audio')
let missing = 0
for (const p of plan) {
  const has = p.cards.filter((c) => audio.some((a) => a.owner_id === String(c.id)))
  p.summonCards = has.length ? has : p.cards.slice(0, 1)
  p.files = ['summon', 'skill1', 'skill2', 'skill3'].flatMap((s) => [1, 2, 3].flatMap((n) => LANGS.map((l) => ({ s, n, l, f: `${p.key}-${s}-${n}_${l}.mp3` }))))
  const no = p.files.filter((x) => !fs.existsSync(path.join(DIR, x.f))); missing += no.length
  console.log(`${p.cards.length ? '  ' : '[X]'} ${p.key}: kortų ${p.cards.length} (${p.cards.map((c) => `${c.name} f${c.champion_phase ?? '?'}, gebėjimų ${c.gameplay?.championSkillConfig?.skills?.length ?? 0}`).join('; ')}), iškvietimo balsas – ${p.summonCards.length} kort., failų ${p.files.length - no.length}/${p.files.length}`)
}
if (missing || plan.some((p) => !p.cards.length)) { console.error('[X] Trūksta failų arba kortų – nieko nekeista.'); process.exit(1) }
if (!process.argv.includes('--ikelti')) { console.log('\nTai tik patikra. Įkelti: node tools\\ikelti-cempionu-balsus.mjs --ikelti'); process.exit(0) }

const back = path.join(DIR, `atsargine-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
fs.writeFileSync(back, JSON.stringify({ cards: plan.flatMap((p) => p.cards.map((c) => ({ id: c.id, name: c.name, skills: (c.gameplay?.championSkillConfig?.skills ?? []).map((s) => Object.fromEntries(VOICE.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]))) }))), audio }, null, 1))
console.log('\nAtsarginė kopija:', back)

// 1) visi failai į saugyklą (DB dar neliečiama) → 2) tik tada nuorodos
const url = {}
for (const p of plan) for (const x of p.files) {
  const to = `cards/cempionai/${p.key}/${VERSIJA}/${x.l}/${x.s}-${x.n}.mp3`
  must(await sb.storage.from('card-audio').upload(to, fs.readFileSync(path.join(DIR, x.f)), { upsert: true, contentType: 'audio/mpeg', cacheControl: '31536000' }), x.f)
  url[x.f] = sb.storage.from('card-audio').getPublicUrl(to).data.publicUrl
}
console.log('Įkelta failų:', Object.keys(url).length)
let nSkill = 0, nSummon = 0
for (const p of plan) {
  const U = (s, l) => [1, 2, 3].map((n) => url[`${p.key}-${s}-${n}_${l}.mp3`])
  for (const c of p.cards) {
    const g = must(await sb.from('cards').select('gameplay').eq('id', c.id).single(), c.name).gameplay
    const skills = g?.championSkillConfig?.skills ?? []; let ch = false
    skills.slice(0, 3).forEach((s, i) => {
      if (!s.name?.trim() && !s.mappings?.length && !s.voiceLines?.length && !s.voiceLinesEn?.length) return   // tuščias (dar neatrakintas) gebėjimas
      s.voiceLines = U(`skill${i + 1}`, 'lt'); s.voiceLinesEn = U(`skill${i + 1}`, 'en'); s.voiceApproved = {}; s.voiceApprovedUrls = []; ch = true; nSkill++
    })
    if (ch) must(await sb.from('cards').update({ gameplay: g }).eq('id', c.id), c.name)
  }
  for (const c of p.summonCards) {
    const rows = LANGS.flatMap((l) => U('summon', l).map((u, i) => ({ owner_type: 'card', owner_id: String(c.id), locale: l, trigger: 'summon', url: u, transcript: text[`${p.key}-summon-${i + 1}_${l}.mp3`] ?? null, sort_order: i, approved: false })))
    must(await sb.from('localized_audio').delete().eq('owner_type', 'card').eq('owner_id', String(c.id)).eq('trigger', 'summon'), c.name)
    must(await sb.from('localized_audio').insert(rows), c.name); nSummon += rows.length
  }
}
console.log(`Gebėjimų atnaujinta: ${nSkill}, iškvietimo įrašų: ${nSummon}`)
console.log('Dabar /admin/card-voices → perklausyk ir patvirtink. Iki tol čempionai tyli.')
console.log(`Grąžinti senus: node tools\\ikelti-cempionu-balsus.mjs --atstatyti ${back}`)
