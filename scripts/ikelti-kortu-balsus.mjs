// Įkelia ElevenLabs kortų iškvietimo frazes (../balso-frazes-frakcijos/isvestis) į Supabase:
//   storage: card-audio/cards/<card_number|id>/voice/el-<lt|en>-<failas>.mp3
//   lentelė: localized_audio (owner_type=card, trigger=summon, locale lt|en)
// Paleidimas:  node scripts/ikelti-kortu-balsus.mjs            -> tik patikra (nieko nekeičia)
//              node scripts/ikelti-kortu-balsus.mjs --ikelti   -> įkelia
import fs from 'node:fs'
import path from 'node:path'
import { createClient } from '@supabase/supabase-js'

const DO = process.argv.includes('--ikelti')
const env = Object.fromEntries(fs.readFileSync('.env.local', 'utf8').split(/\r?\n/)
  .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
const sb = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const BASE = path.resolve('..', 'balso-frazes-frakcijos')
const man = JSON.parse(fs.readFileSync(path.join(BASE, 'isvestis', 'manifestas.json'), 'utf8'))

const norm = (s) => (s ?? '').replace(/\s*\((burtas|reakcija|artefaktas)\)\s*$/i, '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’'´`]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const FAK = { 'demonu-orda': 'demon', 'inkvizicijos-legionas': 'inkviz', 'mirties-marsas': 'mirt', 'mistikos-melodija': 'mistik', 'plesiku-naktis': 'plesik', 'sviesos-pulkas': 'sviesos', 'universalus': 'univers', 'vryhioko-gauja': 'vryh' }

const cards = []
for (let from = 0; ; from += 1000) {
  const { data, error } = await sb.from('cards').select('id, card_number, name, image_url, faction_id').range(from, from + 999)
  if (error) throw error
  cards.push(...data); if (data.length < 1000) break
}
const { data: facs } = await sb.from('factions').select('*')
const facName = Object.fromEntries((facs ?? []).map((f) => [f.id, norm(f.name ?? f.slug ?? '')]))
const base = (u) => { try { return decodeURIComponent(String(u).split('?')[0].split('/').pop()).replace(/\.[a-z0-9]+$/i, '') } catch { return '' } }

function find(e) {
  const k = e.korta
  const exact = cards.filter((x) => String(x.card_number ?? "") === `${e.frakcija}/${k}`)
  if (exact.length === 1) return { card: exact[0], how: "numeris" }
  let c = cards.filter((x) => String(x.card_number ?? '') === k || base(x.image_url) === k)
  const fk = FAK[e.frakcija]
  if (c.length > 1) { const f = c.filter((x) => (facName[x.faction_id] ?? '').includes(fk)); if (f.length) c = f }
  if (c.length > 1) { const n = c.filter((x) => norm(x.name) === norm(e.vardas)); if (n.length) c = n }
  if (c.length === 1) return { card: c[0], how: 'kodas' }
  let n = cards.filter((x) => norm(x.name) === norm(e.vardas))
  if (n.length > 1) { const f = n.filter((x) => (facName[x.faction_id] ?? '').includes(fk)); if (f.length) n = f }
  if (n.length === 1) return { card: n[0], how: 'vardas' }
  return { err: c.length > 1 || n.length > 1 ? `keli atitikmenys (${Math.max(c.length, n.length)})` : 'nerasta' }
}

const rows = [], bad = [], byName = []
for (const [file, e] of Object.entries(man)) {
  const r = find(e)
  if (r.err) { bad.push(`${e.frakcija}/${e.kalba} ${e.korta} „${e.vardas}" – ${r.err}`); continue }
  if (r.how === 'vardas') byName.push(`${e.korta} „${e.vardas}" -> ${r.card.name} (#${r.card.card_number ?? '-'})`)
  rows.push({ e, file, card: r.card })
}
console.log(`Failų: ${Object.keys(man).length}, susieta su kortomis: ${rows.length}, nesusieta: ${bad.length}`)
if (byName.length) console.log('\nSusieta pagal vardą (patikrink):\n  ' + byName.join('\n  '))
if (bad.length) console.log('\nNESUSIETA:\n  ' + bad.join('\n  '))
const dup = {}; for (const r of rows) { const k = r.card.id + '|' + r.e.kalba; (dup[k] ??= []).push(r.e.korta) }
const d2 = Object.entries(dup).filter(([, v]) => v.length > 1); if (d2.length) console.log('\nKortai tenka >1 failas:', d2)
if (!DO) { console.log('\nTai tik patikra. Įkelti: node scripts/ikelti-kortu-balsus.mjs --ikelti'); process.exit(0) }

let ok = 0
for (const k of new Set(rows.map((r) => r.card.id + "|" + r.e.kalba))) { const [id, loc] = k.split("|"); await sb.from("localized_audio").delete().eq("owner_type", "card").eq("owner_id", id).eq("locale", loc).eq("trigger", "summon").like("url", "%/voice/el-%") }
for (const { e, file, card } of rows) {
  const p = `cards/${card.card_number || card.id}/voice/el-${e.kalba}-${path.basename(file)}`.replace(/[^A-Za-z0-9/._-]/g, '_')
  const buf = fs.readFileSync(path.join(BASE, file))
  const up = await sb.storage.from('card-audio').upload(p, buf, { contentType: 'audio/mpeg', upsert: true, cacheControl: '31536000' })
  if (up.error) { console.log('KLAIDA upload', p, up.error.message); continue }
  const url = sb.storage.from('card-audio').getPublicUrl(p).data.publicUrl
  const ins = await sb.from('localized_audio').insert({ owner_type: 'card', owner_id: String(card.id), locale: e.kalba, trigger: 'summon', url, transcript: e.tekstas.replace(/\[[^\]]*\]\s*/g, '').trim() || null })
  if (ins.error) { console.log('KLAIDA DB', card.name, ins.error.message); continue }
  ok++; if (ok % 25 === 0) console.log(`  ... ${ok}/${rows.length}`)
}
console.log(`\nĮkelta: ${ok}/${rows.length}`)
