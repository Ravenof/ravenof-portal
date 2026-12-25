#!/usr/bin/env node
/**
 * ── Kortų balanso pakeitimai → žaidimas ─────────────────────────────────────────
 * Sąrašas: tools/balance/<versija>.json (kaina, ataka, gyvybės, efektų skaičiai, tekstai LT/EN).
 * Eiga: 1) node tools/figma-card-sink.mjs + Figma plugin'o mygtukas „Balanso pakeitimai“ (kortos Figmoje + PNG)
 *       2) node tools/cards-balance.mjs            – patikra, nieko nerašo
 *       3) node tools/cards-balance.mjs --apply    – DB + nauji kortų paveikslėliai (LT ir EN)
 * Keičiamos tik kortos, kurias plugin'as sėkmingai pakeitė (ataskaita balance-<versija>.json), ir tik tada, kai DB
 * reikšmės sutampa su laukiamomis senomis. Prieš rašant išsaugoma kopija: tools/balance/<versija>-atsargine-*.json
 * Atstatyti: node tools/cards-balance.mjs --revert tools/balance/<failas>.json (grąžina ir senus paveikslėlius)
 */
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const env = (n) => { try { const m = readFileSync(resolve(root, '.env.local'), 'utf8').match(new RegExp('^' + n + '=(.*)$', 'm')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : null } catch { return null } }
const URL_BASE = env('NEXT_PUBLIC_SUPABASE_URL'), KEY = env('SUPABASE_SERVICE_ROLE_KEY')
if (!URL_BASE || !KEY) { console.error('KLAIDA: .env.local reikia NEXT_PUBLIC_SUPABASE_URL ir SUPABASE_SERVICE_ROLE_KEY'); process.exit(1) }
const db = createClient(URL_BASE, KEY, { auth: { persistSession: false } })
const args = process.argv.slice(2), APPLY = args.includes('--apply')
const val = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d }
const must = (r, w) => { if (r.error) throw new Error(w + ': ' + r.error.message); return r.data }
const COLS = 'id,card_number,name,gold_cost,attack,health,effect_text,gameplay,image_url'

async function media() {
  const r = spawnSync(process.execPath, [resolve(root, 'tools/build-media.mjs')], { cwd: root, stdio: 'inherit' })
  if (r.status !== 0) console.error('(!) build-media nepavyko – paleisk: npm run media:build')
}

if (args.includes('--revert')) {
  const b = JSON.parse(readFileSync(resolve(root, val('--revert')), 'utf8'))
  for (const c of b.cards) { const { id, card_number, name, ...rest } = c; must(await db.from('cards').update(rest).eq('id', id), name) }
  for (const t of b.translations) must(await db.from('card_translations').update({ effect_text: t.effect_text }).eq('card_id', t.card_id).eq('locale', 'en'), 'vertimas')
  for (const a of b.assets) must(await db.from('card_assets').update({ url: a.url }).eq('card_id', a.card_id).eq('locale', 'en').eq('asset_type', 'image'), 'EN vaizdas')
  console.log(`Atstatyta kortų: ${b.cards.length}`); await media(); process.exit(0)
}

const VER = val('--version', '932'), DIR = resolve(root, 'store-media/cards-figma-export')
const data = JSON.parse(readFileSync(resolve(root, `tools/balance/${VER}.json`), 'utf8'))
const repFile = resolve(DIR, `balance-${VER}.json`)
if (!existsSync(repFile)) { console.error('KLAIDA: nėra Figmos ataskaitos ' + repFile + '\nPirma Figmoje paspausk „Balanso pakeitimai“.'); process.exit(1) }
const rep = JSON.parse(readFileSync(repFile, 'utf8')), done = new Set(rep.ok.map((x) => x.n))
const list = data.cards.filter((c) => done.has(c.n))
const live = []
for (let i = 0; i < list.length; i += 40) live.push(...must(await db.from('cards').select(COLS).in('card_number', list.slice(i, i + 40).map((c) => c.db)), 'cards'))
const ids = live.map((c) => c.id), tr = [], as = []
for (let i = 0; i < ids.length; i += 40) {
  tr.push(...must(await db.from('card_translations').select('card_id,effect_text').eq('locale', 'en').in('card_id', ids.slice(i, i + 40)), 'vertimai'))
  as.push(...must(await db.from('card_assets').select('card_id,url').eq('locale', 'en').eq('asset_type', 'image').in('card_id', ids.slice(i, i + 40)), 'vaizdai'))
}

function patchGameplay(gp, ops) {
  const g = structuredClone(gp), errs = []
  for (const o of ops) {
    const p = o.path, last = p[p.length - 1]
    const par = p.slice(0, -1).reduce((x, k) => (x == null ? x : x[k]), g), cur = par?.[last]
    if (cur === undefined) { errs.push('nėra ' + p.join('.')); continue }
    if (o.effect && cur.effect !== o.effect) { errs.push(p.join('.') + ' efektas ' + cur.effect + ', laukta ' + o.effect); continue }
    if (o.del) par.splice(last, 1)
    else if (o.merge) { Object.assign(cur, o.merge); if (o.rename) { cur[o.rename[1]] = cur[o.rename[0]]; delete cur[o.rename[0]] } }
    else if (cur !== o.from) errs.push(p.join('.') + ' = ' + cur + ', laukta ' + o.from)
    else par[last] = o.to
  }
  return { g, errs }
}
function patchText(t, reps, w, errs) {
  let s = t ?? ''
  for (const [a, b] of reps || []) { if (s.includes(a)) s = s.replace(a, b); else errs.push(w + ': nerasta „' + a + '“') }
  return s
}
async function pngOk(f, since) {
  if (!existsSync(f)) return 'nėra failo'
  if (statSync(f).mtimeMs < since) return 'senas failas'
  const { data: px, info } = await sharp(f).ensureAlpha().resize(40, 54, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true })
  let a = 0; for (let i = 3; i < px.length; i += info.channels) a += px[i]
  return a / (px.length / info.channels) < 235 ? 'be iliustracijos (Figma nespėjo įkelti paveikslo)' : null
}
const first = Date.parse(rep.at) - 2 * 3600e3
const plan = [], bad = [], already = []
for (const c of list) {
  const rows = live.filter((x) => x.card_number === c.db), errs = []
  if (rows.length !== 1) { bad.push([c, ['DB rasta kortų: ' + rows.length]]); continue }
  const r = rows[0], up = {}, t = tr.find((x) => x.card_id === r.id)
  for (const s of ['lt', 'en']) { const e = await pngOk(resolve(DIR, s, String(c.n).padStart(3, '0') + '.png'), first); if (e) errs.push(s.toUpperCase() + ' PNG: ' + e) }
  if (r.name !== c.name) errs.push('DB vardas ' + r.name)
  // efekto reikšmės irgi turi būti naujos – kitaip kortos, kurioms keičiasi tik efektas, būtų palaikytos jau pakeistomis
  const fxDone = (c.gameplay || []).filter((o) => 'to' in o).every((o) => o.path.reduce((x, k) => x?.[k], r.gameplay) === o.to)
  if (fxDone && r.gold_cost === c.gold[1] && (!c.atk || r.attack === c.atk[1]) && (!c.hp || r.health === c.hp[1])) { if (errs.length) bad.push([c, errs]); else already.push(c); continue }
  for (const [col, k] of [['gold_cost', 'gold'], ['attack', 'atk'], ['health', 'hp']]) {
    if (!c[k]) continue
    if (r[col] !== c[k][0]) errs.push(col + ' = ' + r[col] + ', laukta ' + c[k][0]); else up[col] = c[k][1]
  }
  if (c.gameplay?.length) { const { g, errs: e } = patchGameplay(r.gameplay, c.gameplay); errs.push(...e); up.gameplay = g }
  if (c.textLt?.length) up.effect_text = patchText(r.effect_text, c.textLt, 'LT tekstas', errs)
  const en = c.textEn?.length ? patchText(t?.effect_text, c.textEn, 'EN tekstas', errs) : null
  if (errs.length) bad.push([c, errs]); else plan.push({ c, r, up, en })
}
console.log(`Sąraše ${data.cards.length} | Figmoje pakeista ${done.size} | paruošta DB ${plan.length} | DB jau pakeista ${already.length} | netinka ${bad.length}`)
for (const s of rep.skipped) console.log('  FIGMA PRALEIDO', s.n, s.name, '–', s.why.join('; '))
for (const [c, e] of bad) console.log('  NETINKA', c.n, c.name, '–', e.join('; '))
for (const { c, up, en } of plan) console.log(`  ${c.n} ${c.name}: ${c.gold[0]} → ${c.gold[1]}` + (c.atk ? `, ataka ${c.atk.join(' → ')}` : '') + (c.hp ? `, gyvybės ${c.hp.join(' → ')}` : '') + (up.gameplay ? ', efektas' : '') + (up.effect_text || en ? ', tekstas' : ''))
if (!APPLY) { console.log('\nTai buvo patikra, niekas nepakeista. Įrašyti: node tools/cards-balance.mjs --apply'); process.exit(0) }
if (!plan.length && !already.length) process.exit(1)

if (plan.length) {
  const bf = `tools/balance/${VER}-atsargine-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
  writeFileSync(resolve(root, bf), JSON.stringify({ cards: live, translations: tr, assets: as }, null, 1))
  console.log('Atsarginė kopija:', bf)
  for (const { c, r, up, en } of plan) {
    must(await db.from('cards').update(up).eq('id', r.id), c.name)
    if (en !== null) must(await db.from('card_translations').update({ effect_text: en }).eq('card_id', r.id).eq('locale', 'en'), c.name + ' EN')
  }
  console.log('DB pakeista kortų:', plan.length)
}
// Paveikslėliai (LT + EN) ir vietinių failų sąrašas – esamu įrankiu
const only = [...plan.map((p) => p.c.n), ...already.map((c) => c.n)].join(',')
const s = spawnSync(process.execPath, [resolve(root, 'tools/cards-sync-figma.mjs'), '--apply', '--only', only], { cwd: root, stdio: 'inherit' })
process.exit(s.status ?? 1)
