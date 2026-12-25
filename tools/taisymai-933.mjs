#!/usr/bin/env node
// 933: Mirties šauksmo ir Vethagog’o Kalno efektai + nauji iškvietimo balsai (store-media/balsai-933).
//   node tools/taisymai-933.mjs            – tik patikra
//   node tools/taisymai-933.mjs --apply    – atsarginė kopija, įrašymas į DB, balsų įkėlimas (NEPATVIRTINTI – tvirtinama /admin/card-voices)
//   node tools/taisymai-933.mjs --revert <atsarginės kopijos failas>
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createClient } from '@supabase/supabase-js'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), DIR = resolve(root, 'store-media/balsai-933')
const env = Object.fromEntries(readFileSync(resolve(root, '.env.local'), 'utf8').split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => { const i = l.indexOf('='); return [l.slice(0, i), l.slice(i + 1).trim().replace(/^["']|["']$/g, '')] }))
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
const must = ({ data, error }, w) => { if (error) throw new Error(`${w}: ${error.message}`); return data }
const ri = process.argv.indexOf('--revert')
if (ri > 0) {
  const b = JSON.parse(readFileSync(process.argv[ri + 1], 'utf8'))
  for (const c of b.cards) must(await db.from('cards').update({ gameplay: c.gameplay }).eq('id', c.id), c.name)
  console.log('Atstatyti efektai:', b.cards.map((c) => c.name).join(', '), '(balsų įrašai netrinami – juos gali ištrinti admine)'); process.exit(0)
}
const KALNAS = 'demonu-orda/Demonu_Orda_12', SAUKSMAS = 'MIRT-REA-001'
const list = JSON.parse(readFileSync(resolve(DIR, 'sarasas.json'), 'utf8'))
const cards = must(await db.from('cards').select('id,name,card_number,faction_id,status,gameplay').limit(2000), 'kortos')
const one = (k) => { const r = cards.filter((c) => (k.startsWith('NAME:') ? c.name === k.slice(5) && c.status === 'active' : c.card_number === k)); if (r.length !== 1) throw new Error(`${k}: rasta kortų ${r.length}`); return r[0] }

const ka = one(KALNAS), sa = one(SAUKSMAS), upd = []
{
  const g = structuredClone(ka.gameplay), m = g.effectMappings?.[0], t = m?.then?.[0]
  if (!(g.effectMappings.length === 1 && m.effect === 'damage' && m.dynamicValue?.perEach === 2 && t?.effect === 'debuffAttack' && t.dynamicValue?.perEach === 2)) throw new Error('Kalno efektas ne toks, kokio laukta')
  m.dynamicValue.factionId = ka.faction_id; t.dynamicValue.factionId = ka.faction_id
  upd.push([ka, g])
}
{
  const g = structuredClone(sa.gameplay), m = g.effectMappings?.[0], t = m?.then ?? []
  if (!(g.effectMappings.length === 1 && m.effect === 'damage' && m.value === 3 && t.length === 4 && t[0].effect === 'debuffAttack' && t[0].value === 3 && t[1].effect === 'summonFromGraveyard' && t[2].targetSummoned && t[3].targetSummoned)) throw new Error('Mirties šauksmo efektas ne toks, kokio laukta')
  const { targetTypes, applyToAllTypes, ...main } = m
  g.effectMappings[0] = { ...main, target: 'allUnits', then: [
    { trigger: 'onCast', effect: 'debuffAttack', target: 'allUnits', value: 3, requiresSelection: false },
    { trigger: 'onCast', effect: 'summonFromGraveyard', target: 'selfUnit', value: 1, summonCount: 1, summonChoose: true, reviveDestroyedTarget: true, onlyIfTargetDied: true, requiresSelection: false },
    t[2], t[3]] }
  upd.push([sa, g])
}
const audio = Object.entries(list).map(([f, [k, langs, transcript]]) => ({ f, card: one(k), langs, transcript }))
const no = audio.filter((a) => !existsSync(resolve(DIR, a.f))); if (no.length) throw new Error('Trūksta failų: ' + no.map((a) => a.f).join(', '))
const ids = [...new Set(audio.map((a) => a.card.id))]
const old = must(await db.from('localized_audio').select('*').eq('owner_type', 'card').eq('trigger', 'summon').in('owner_id', ids), 'balsai')
const luna = one('NAME:Luna').id, dead = []
for (const r of old.filter((r) => r.owner_id === luna)) if (!(await fetch(r.url, { method: 'HEAD' })).ok) dead.push(r)
console.log('Frakcija Kalnui:', ka.faction_id, '| efektai:', upd.map(([c]) => c.name).join(', '), '| balso failų:', audio.length, '| neveikiančių Lunos įrašų pašalinti:', dead.length)
for (const a of audio) console.log('  ', a.card.name, a.langs.join('+'), '–', a.transcript)
if (!process.argv.includes('--apply')) { console.log('Tik patikra, niekas nepakeista.'); process.exit(0) }

const bf = `tools/balance/933-atsargine-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
writeFileSync(resolve(root, bf), JSON.stringify({ cards: upd.map(([c]) => c), audio: old }, null, 1)); console.log('Atsarginė kopija:', bf)
const rows = []
for (const a of audio) {
  const to = `cards/${a.card.card_number ?? a.card.id}/voice/v933-${a.f}`
  must(await db.storage.from('card-audio').upload(to, readFileSync(resolve(DIR, a.f)), { upsert: true, contentType: 'audio/mpeg', cacheControl: '31536000' }), a.f)
  const url = db.storage.from('card-audio').getPublicUrl(to).data.publicUrl
  if (!(await fetch(url, { method: 'HEAD' })).ok) throw new Error('neatsidaro ' + url)
  for (const locale of a.langs) {
    const n = old.filter((r) => r.owner_id === a.card.id && r.locale === locale).length + rows.filter((r) => r.owner_id === a.card.id && r.locale === locale).length
    rows.push({ owner_type: 'card', owner_id: a.card.id, locale, trigger: 'summon', url, transcript: a.transcript, sort_order: n, approved: false })
  }
}
must(await db.from('localized_audio').upsert(rows, { onConflict: 'owner_type,owner_id,locale,trigger,url', ignoreDuplicates: true }), 'balsų eilutės')
if (dead.length) must(await db.from('localized_audio').delete().in('id', dead.map((r) => r.id)), 'Lunos valymas')
for (const [c, g] of upd) must(await db.from('cards').update({ gameplay: g }).eq('id', c.id), c.name)
console.log(`ĮRAŠYTA: efektai ${upd.length}, balso eilutės ${rows.length} (nepatvirtintos).`)
