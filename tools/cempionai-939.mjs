#!/usr/bin/env node
// 939: visų čempionų kortos pagal paveikslų tekstus (Skrag'o ir golemo 3 fazės įjungiamos).
//   node tools/cempionai-939.mjs                 – tik patikra, nieko nekeičia
//   node tools/cempionai-939.mjs --irasyti       – atsarginė kopija ir įrašymas
//   node tools/cempionai-939.mjs --atstatyti <atsarginės kopijos failas>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { GOLD, HP, PLAN } from './cempionai-939.data.mjs'
const env = Object.fromEntries(readFileSync('.env.local', 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const must = ({ data, error }, w) => { if (error) throw new Error(`${w}: ${error.message}`); return data }
const FIELDS = ['status', 'is_champion', 'champion_group', 'champion_phase', 'gold_cost', 'health', 'effect_text', 'gameplay']
// Šių dviejų fazės iki šiol nepažymėtos visose kortose – randam pagal kortos numerį
const NUM = { skragas: 'vryhioko-gauja/Vryhioko_gauja_23', golemas: 'sviesos-pulkas/Sviesos_Pulkas_27' }, FIRST = { skragas: 0, golemas: 6 }

const ri = process.argv.indexOf('--atstatyti')
if (ri > 0) {
  const b = JSON.parse(readFileSync(process.argv[ri + 1], 'utf8'))
  for (const c of b.cards) must(await db.from('cards').update(Object.fromEntries(FIELDS.map((k) => [k, c[k] ?? null]))).eq('id', c.id), c.name)
  for (const r of b.en) must(await db.from('card_translations').update({ effect_text: r.effect_text }).eq('card_id', r.card_id).eq('locale', 'en'), 'EN')
  console.log(`Atstatyta kortų: ${b.cards.length}`); process.exit(0)
}

const all = must(await db.from('cards').select('*').limit(2000), 'kortos')
const jobs = []
for (const [key, c] of Object.entries(PLAN(0))) {
  let base = null
  for (let i = 0; i < 3; i++) {
    const hit = all.filter((x) => c.re.test(x.name) && (NUM[key] ? x.card_number === NUM[key] + (FIRST[key] + i) : x.champion_group === c.group && x.champion_phase === i + 1))
    if (hit.length !== 1) throw new Error(`${key} ${i + 1} fazė: rasta kortų ${hit.length}, turi būti 1`)
    const card = hit[0], p = PLAN(card.faction_id)[key].phases[i], { needsEffectMapping, ...gp } = card.gameplay ?? {}
    const own = gp.championSkillConfig?.skills ?? []; base ??= own
    const skills = [0, 1, 2].map((k) => ({ name: '', mappings: [], ...(base[k] ? { comic: base[k].comic, voiceLines: base[k].voiceLines, voiceLinesEn: base[k].voiceLinesEn } : {}), ...(own[k] ?? {}), ...(p.skills[k] ?? {}) }))
    for (let k = 0; k <= i; k++) if (!skills[k].mappings.length) throw new Error(`${key} ${i + 1} fazė: ${k + 1} gebėjimas be efektų`)
    jobs.push({ card, changed: Object.keys(p.skills).map((k) => +k + 1), en: p.en, set: { status: 'active', is_champion: true, champion_group: c.group, champion_phase: i + 1, gold_cost: GOLD[i], health: HP[i], effect_text: p.lt, gameplay: { ...gp, championSkillConfig: { ...(gp.championSkillConfig ?? {}), skills } } } })
  }
}
const ids = jobs.map((j) => j.card.id)
const en = must(await db.from('card_translations').select('*').in('card_id', ids).eq('locale', 'en'), 'EN tekstai')
for (const { card: c, set: u, changed } of jobs) {
  const d = [['status', 'būsena'], ['gold_cost', 'auksas'], ['health', 'HP'], ['is_champion', 'čempionas']].filter(([k]) => c[k] !== u[k]).map(([k, t]) => `${t} ${c[k]} -> ${u[k]}`)
  console.log(`${c.name} ${u.champion_phase}: gebėjimai ${changed.length ? changed.join(', ') + ' atnaujinami' : 'be pakeitimų'}${d.length ? ' | ' + d.join(', ') : ''}${en.some((r) => r.card_id === c.id) ? '' : ' | nėra EN teksto'}`)
}
if (!process.argv.includes('--irasyti')) { console.log('\nTik patikra, niekas nepakeista.'); process.exit(0) }

mkdirSync('tools/balance', { recursive: true })
const bf = `tools/balance/939-cempionai-atsargine-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
writeFileSync(bf, JSON.stringify({ cards: jobs.map((j) => j.card), en }, null, 1)); console.log('\nAtsarginė kopija:', bf)
for (const j of jobs) must(await db.from('cards').update(j.set).eq('id', j.card.id), `${j.card.name} ${j.set.champion_phase}`)
for (const r of en) must(await db.from('card_translations').update({ effect_text: jobs.find((j) => j.card.id === r.card_id).en }).eq('card_id', r.card_id).eq('locale', 'en'), 'EN')
const now = must(await db.from('cards').select('id,status,health,gold_cost,champion_phase,gameplay').in('id', ids), 'patikra')
const bad = jobs.filter((j) => { const c = now.find((x) => x.id === j.card.id), s = c?.gameplay?.championSkillConfig?.skills ?? []; return !c || c.status !== 'active' || c.health !== j.set.health || c.gold_cost !== j.set.gold_cost || c.champion_phase !== j.set.champion_phase || s.some((x, k) => (x.mappings ?? []).length !== j.set.gameplay.championSkillConfig.skills[k].mappings.length) })
console.log(bad.length ? 'KLAIDA: nesutampa ' + bad.map((j) => j.card.name + ' ' + j.set.champion_phase).join(', ') : `ĮRAŠYTA: ${jobs.length} čempionų kortos.`)
process.exit(bad.length ? 1 : 0)
