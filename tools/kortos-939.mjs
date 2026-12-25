#!/usr/bin/env node
// 939: kortų (be čempionų) efektai, raktažodžiai ir gyvybės pagal gyvų kortų paveikslus.
//   node tools/kortos-939.mjs                              – tik patikra, nieko nekeičia
//   node tools/kortos-939.mjs --irasyti                    – atsarginė kopija ir įrašymas
//   node tools/kortos-939.mjs --irasyti --be "A,B"         – praleisti išvardytas kortas
//   node tools/kortos-939.mjs --atstatyti <atsarginės kopijos failas>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { CARDS, apply } from './kortos-939.data.mjs'
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const must = ({ data, error }, w) => { if (error) throw new Error(`${w}: ${error.message}`); return data }
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }
// Raktų tvarka DB (jsonb) kita, todėl lyginama surūšiavus
const sort = (o) => Array.isArray(o) ? o.map(sort) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sort(o[k])])) : o
const eq = (a, b) => JSON.stringify(sort(a)) === JSON.stringify(sort(b))

if (arg('--atstatyti')) {
  const b = JSON.parse(readFileSync(arg('--atstatyti'), 'utf8'))
  for (const c of b) must(await db.from('cards').update({ gameplay: c.gameplay, health: c.health }).eq('id', c.id), c.name)
  console.log(`Atstatyta kortų: ${b.length}`); process.exit(0)
}
const skip = (arg('--be') ?? '').split(',').map((x) => x.trim()).filter(Boolean)
for (const s of skip) if (!CARDS.some((c) => c.name === s)) throw new Error(`--be: tokios kortos sąraše nėra: ${s}`)
const all = must(await db.from('cards').select('id,name,status,is_champion,health,gameplay').eq('status', 'active').limit(2000), 'kortos').filter((c) => !c.is_champion)
const jobs = []
for (const c of CARDS) {
  if (skip.includes(c.name)) { console.log(`- ${c.name}: praleista`); continue }
  const hit = all.filter((x) => x.name === c.name)
  if (hit.length !== 1) throw new Error(`${c.name}: rasta aktyvių kortų ${hit.length}, turi būti 1`)
  const set = { gameplay: apply(c, hit[0].gameplay), health: c.hp ?? hit[0].health }
  const { needsEffectMapping, ...old } = hit[0].gameplay ?? {}
  if (eq(set.gameplay, old) && set.health === hit[0].health) { console.log(`= ${c.name}: jau sutvarkyta`); continue }
  console.log(`* ${c.name}: ${c.why ?? 'pažymėtas burto tipas'}`)
  jobs.push({ card: hit[0], set })
}
console.log(`\nKeičiama kortų: ${jobs.length}`)
if (!process.argv.includes('--irasyti')) { console.log('Tik patikra, niekas nepakeista.'); process.exit(0) }
if (jobs.length) {
  mkdirSync('tools/balance', { recursive: true })
  const bf = `tools/balance/939-kortos-atsargine-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  writeFileSync(bf, JSON.stringify(jobs.map((j) => j.card), null, 1)); console.log('Atsarginė kopija:', bf)
  for (const j of jobs) must(await db.from('cards').update(j.set).eq('id', j.card.id), j.card.name)
}
const now = must(await db.from('cards').select('id,health,gameplay').in('id', jobs.map((j) => j.card.id)), 'patikra')
const bad = jobs.filter((j) => { const c = now.find((x) => x.id === j.card.id); return !c || c.health !== j.set.health || !eq(c.gameplay, j.set.gameplay) })
console.log(bad.length ? 'KLAIDA: nesutampa ' + bad.map((j) => j.card.name).join(', ') : `ĮRAŠYTA: ${jobs.length} kortos.`)
process.exit(bad.length ? 1 : 0)
