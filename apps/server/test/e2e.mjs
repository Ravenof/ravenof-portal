// Dūminis e2e be DB: netikras PostgREST + tikras serveris + du klientai.
// Paleidimas: node apps/server/build.mjs && node apps/server/test/e2e.mjs
import http from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import WebSocket from 'ws'
import { SignJWT } from 'jose'

const PORT = 8091, SECRET = 'testas-testas-testas-testas-testas', MID = '11111111-1111-4111-8111-111111111111'
const DIR = mkdtempSync(path.join(tmpdir(), 'rvn-pvp-'))
const card = (i) => ({ id: `c${i}`, name: `Korta ${i}`, image_url: null, gold_cost: 100, attack: 2, health: 3, effect_text: null, description: null, is_champion: false, gameplay: null, card_type: { name: 'Padaras' }, rarity: null, faction: null, card_keywords: [] })
const cards = Array.from({ length: 60 }, (_, i) => card(i))
const deck = (from) => Array.from({ length: 30 }, (_, i) => ({ card_id: `c${from + i}`, quantity: 1, is_side_deck: false }))
const reports = []; let failReports = 1
const rest = http.createServer((req, res) => {
  let b = ''; req.on('data', (d) => { b += d }).on('end', () => {
    const out = (c, x) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(x === undefined ? '' : JSON.stringify(x)) }
    if (req.url.includes('rvn_server_begin_match')) return out(200, JSON.parse(b).p_match === MID ? { host: 'user-a', guest: 'user-b', format: 'classic', ranked: true, turnSeconds: 1, hostDeck: deck(0), guestDeck: deck(30) } : null)
    if (req.url.includes('rvn_server_report_match')) { if (failReports-- > 0) return out(500, { message: 'laikina' }); reports.push(JSON.parse(b)); return out(204) }
    if (req.url.includes('/cards?')) return out(200, cards)
    out(200, [])
  })
}).listen(8092)
let srv
const start = () => new Promise((ok) => {
  srv = spawn(process.execPath, ['apps/server/dist/index.mjs'], { env: { ...process.env, PORT: String(PORT), SUPABASE_URL: 'http://localhost:8092', SUPABASE_SERVICE_ROLE_KEY: 'x', SUPABASE_JWT_SECRET: SECRET, DATA_DIR: DIR, GRACE_MS: '1500' }, stdio: ['ignore', 'pipe', 'inherit'] })
  srv.stdout.on('data', (d) => { if (String(d).includes('PvP server')) ok() })
})
const jwt = (sub, secret = SECRET) => new SignJWT({}).setProtectedHeader({ alg: 'HS256' }).setSubject(sub).setExpirationTime('1h').sign(new TextEncoder().encode(secret))
async function client(user, { match = MID, secret } = {}) {
  const token = await jwt(user, secret), ws = new WebSocket(`ws://localhost:${PORT}/ws`)
  const c = { ws, states: [], ev: [], err: null }
  ws.on('message', (raw) => { const m = JSON.parse(String(raw)); if (m.t === 'error') c.err = m.code; if (m.t === 'event') { c.ev.push(m); if (m.event === 'state') c.states.push(m.payload) } })
  c.send = (event, payload) => ws.send(JSON.stringify({ t: 'event', event, payload }))
  ws.on('open', () => ws.send(JSON.stringify({ t: 'join', matchId: match, side: 'you', token })))     // visi melagingai prašo „you" pusės
  return c
}
const until = async (f, what, ms = 9000) => { const t0 = Date.now(); while (!f()) { if (Date.now() - t0 > ms) throw new Error('nesulaukta: ' + what); await new Promise((r) => setTimeout(r, 20)) } }
let bad = 0
const ck = (n, ok, x) => { if (!ok) bad++; console.log(ok ? '✓' : '✗', n, ok ? '' : JSON.stringify(x)) }
const last = (c) => c.states.at(-1)
try {
  await start()
  const x = await client('user-c'); await until(() => x.err, 'svetimas'); ck('pašalinis neįleidžiamas', x.err === 'unauthorized')
  const y = await client('user-a', { secret: 'kitas-raktas-kitas-raktas-kitas-raktas' }); await until(() => y.err, 'parašas'); ck('netikras parašas atmestas', y.err === 'unauthorized')
  let [A, B] = await Promise.all([client('user-a'), client('user-b')])
  await until(() => last(A) && last(B), 'būsena')
  // Klientas prieš swap'ą save mato kaip 'ai'
  const mine = (g) => g.ai, opp = (g) => g.you
  ck('savo ranka matoma, varžovo – ne', mine(last(A)).hand.every((c) => c.name) && opp(last(A)).hand.every((c) => !c.name) && opp(last(B)).hand.every((c) => !c.name))
  ck('kaladės iš DB', mine(last(A)).hand.every((c) => Number(c.id.slice(1)) < 30) && mine(last(B)).hand.every((c) => Number(c.id.slice(1)) >= 30))
  ck('formatas iš DB', last(A).format === 'classic')
  A.send('deck', { cards: [{ ...mine(last(A)).hand[0], attack: 999, health: 999 }] })
  A.send('action', { t: 'mulligan', actor: 'you', uids: [] })
  await until(() => A.ev.some((e) => e.event === 'reject'), 'atmetimas'); ck('už varžovą keisti kortų negalima', true)
  A.send('action', { t: 'mulligan', actor: 'ai', uids: [] }); B.send('action', { t: 'mulligan', actor: 'ai', uids: [] })
  await until(() => last(A).globalTurn >= 1, 'pradžia')
  const active = () => (last(A).active === 'ai' ? A : B), turn = last(A).globalTurn
  const idle = active() === A ? B : A, n = idle.ev.filter((e) => e.event === 'reject').length
  idle.send('action', { t: 'endTurn', actor: 'ai' }); idle.send('action', { t: 'endTurn', actor: 'you' })
  await until(() => idle.ev.filter((e) => e.event === 'reject').length >= n + 2, 'svetimas ėjimas'); ck('svetimo ėjimo baigti negalima', last(A).globalTurn === turn)
  for (const a of [{ t: 'nesamone' }, null, 5, { t: 'play', actor: 'ai' }]) active().send('action', a)
  await until(() => last(A).globalTurn > turn, 'laikmatis', 12000); ck('delsiančio ėjimas baigiamas serveryje', true)
  const gt = last(A).globalTurn
  srv.kill('SIGTERM'); await new Promise((r) => srv.on('exit', r)); await start()
  ;[A, B] = await Promise.all([client('user-a'), client('user-b')]); await until(() => last(A) && last(B), 'po perkrovimo')
  ck('po perkrovimo kova tęsiasi', last(A).globalTurn >= gt, [last(A).globalTurn, gt])
  B.ws.close(); await until(() => last(A).winner, 'pergalė')
  ck('dingęs varžovas pralaimi', last(A).winner === 'ai')
  await until(() => reports.length, 'įrašas'); ck('rezultatas įrašytas (po pakartojimo)', reports.length === 1 && reports[0].p_host_won === true, reports)
} catch (e) { bad++; console.log('✗', e.message) }
srv.kill(); rest.close(); console.log(bad ? `BLOGAI: ${bad}` : 'VISKAS GERAI'); process.exit(bad ? 1 : 0)
