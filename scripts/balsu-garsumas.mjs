// Balsų garsumo suvienodinimas Supabase saugykloje esantiems klipams.
//  1) node scripts/balsu-garsumas.mjs --atsisiusti   -> parsisiunčia visus balsų klipus į ../balso-frazes-frakcijos/garsumas/in
//  2) (Claude suvienodina garsumą -> garsumas/out)
//  3) node scripts/balsu-garsumas.mjs --ikelti       -> įkelia suvienodintus kaip naujus failus ir pakeičia nuorodas DB
// Apima: localized_audio (išskyrus el-/el2- kortų frazes), cards.gameplay.voiceLines,
// čempionų gebėjimų voiceLines/voiceLinesEn, avatar_vo_overrides.file_url.
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const DIR = path.resolve('..', 'balso-frazes-frakcijos', 'garsumas')
const MAP = path.join(DIR, 'zemelapis.json')
const all = async (t, cols) => { const out = []; for (let f = 0; ; f += 1000) { const { data, error } = await sb.from(t).select(cols).range(f, f + 999); if (error) { console.log(t, 'KLAIDA', error.message); return out } out.push(...data); if (data.length < 1000) return out } }
const isOurs = (u) => /\/voice\/el2?-/.test(u)

if (process.argv.includes('--atsisiusti')) {
  const urls = new Set()
  for (const r of await all('localized_audio', 'url')) if (r.url && !isOurs(r.url)) urls.add(r.url)
  for (const c of await all('cards', 'gameplay')) {
    const g = c.gameplay ?? {}
    for (const u of g.voiceLines ?? []) urls.add(u)
    for (const s of g.championSkillConfig?.skills ?? []) for (const u of [...(s.voiceLines ?? []), ...(s.voiceLinesEn ?? [])]) urls.add(u)
  }
  for (const r of await all('avatar_vo_overrides', 'file_url')) if (r.file_url) urls.add(r.file_url)
  const list = [...urls].filter((u) => /^https?:\/\//.test(u))
  fs.mkdirSync(path.join(DIR, 'in'), { recursive: true })
  const map = {}; let ok = 0, bad = 0, i = 0
  for (const u of list) {
    const id = String(++i).padStart(4, '0'); const ext = (u.split('?')[0].match(/\.(mp3|ogg|wav|m4a|webm)$/i)?.[1] ?? 'mp3').toLowerCase()
    try { const r = await fetch(u); if (!r.ok) throw new Error('HTTP ' + r.status); fs.writeFileSync(path.join(DIR, 'in', `${id}.${ext}`), Buffer.from(await r.arrayBuffer())); map[id] = { url: u, ext }; ok++ } catch (e) { bad++; console.log('nepavyko', u, e.message) }
    if (i % 50 === 0) console.log(`  ... ${i}/${list.length}`)
  }
  fs.writeFileSync(MAP, JSON.stringify(map, null, 1))
  console.log(`Parsiųsta: ${ok}, nepavyko: ${bad}. Aplankas: ${DIR}`)
} else if (process.argv.includes('--ikelti')) {
  const map = JSON.parse(fs.readFileSync(MAP, 'utf8'))
  const repl = {}
  for (const [id, m] of Object.entries(map)) {
    const f = path.join(DIR, 'out', `${id}.mp3`); if (!fs.existsSync(f)) { console.log('nėra', f); continue }
    const mm = m.url.split('?')[0].match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/); if (!mm) { console.log('ne Supabase URL', m.url); continue }
    const bucket = mm[1], old = decodeURIComponent(mm[2]); const np = path.posix.join(path.posix.dirname(old), 'norm-' + path.posix.basename(old).replace(/\.[a-z0-9]+$/i, '') + '.mp3')
    const up = await sb.storage.from(bucket).upload(np, fs.readFileSync(f), { contentType: 'audio/mpeg', upsert: true, cacheControl: '31536000' })
    if (up.error) { console.log('KLAIDA upload', np, up.error.message); continue }
    repl[m.url] = sb.storage.from(bucket).getPublicUrl(np).data.publicUrl
  }
  console.log('Įkelta failų:', Object.keys(repl).length)
  let n1 = 0; for (const [o, nu] of Object.entries(repl)) { const { data } = await sb.from('localized_audio').update({ url: nu }).eq('url', o).select('id'); n1 += data?.length ?? 0 }
  let n2 = 0; for (const c of await all('cards', 'id, gameplay')) { if (!c.gameplay) continue; let s = JSON.stringify(c.gameplay), s0 = s; for (const [o, nu] of Object.entries(repl)) s = s.split(o).join(nu); if (s !== s0) { const { error } = await sb.from('cards').update({ gameplay: JSON.parse(s) }).eq('id', c.id); if (!error) n2++; else console.log('KLAIDA kortai', c.id, error.message) } }
  let n3 = 0; for (const [o, nu] of Object.entries(repl)) { const { data } = await sb.from('avatar_vo_overrides').update({ file_url: nu }).eq('file_url', o).select('id'); n3 += data?.length ?? 0 }
  console.log(`Atnaujinta: localized_audio ${n1}, kortų ${n2}, avatarų pataisų ${n3}`)
} else console.log('Naudok --atsisiusti arba --ikelti')
