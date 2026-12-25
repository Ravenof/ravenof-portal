// ── Ravenof PvP serveris (server-authoritative) ──────────────────────────────
// Tas pats taisyklių variklis kaip kliente (src/lib/tutorial/engine.ts), bet
// autoritetinga būsena gyvena čia. Klientai – „svečiai" (žr. src/lib/pvp/serverChannel.ts).
//
// 939: serveris klientu nebetiki niekuo, kas lemia rezultatą –
//   • kas žaidžia, kuo ir kokiu formatu – iš DB (rvn_server_begin_match), kliento „deck" ignoruojamas;
//   • ėjimo laikmatis – čia; • rezultatą įrašo čia (rvn_server_report_match);
//   • būsena išsaugoma diske, tad perkrovus serverį kovos tęsiasi.
//
// ENV: PORT (8080), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (tik serveryje!),
//      SUPABASE_JWT_SECRET (tik jei projektas dar naudoja seną HS256 raktą; kitaip
//      parašas tikrinamas pagal viešus Supabase raktus), DATA_DIR (/data), GIT_SHA.
// Build: npm run server:build → apps/server/dist/index.mjs ; run: npm run server:start
import http from 'node:http'
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { WebSocketServer, WebSocket } from 'ws'
import { createRemoteJWKSet, decodeProtectedHeader, jwtVerify } from 'jose'
import { setLocale } from '@/lib/i18n/core'
import { seedRng } from '@/lib/game/rng'
import {
  createGame, beginTurn, applyNetAction, swapPerspective, swapAction,
  type GameState, type NetAction, type TutCard, type Side,
} from '@/lib/tutorial/engine'
import type { ZmkCardDef } from '@/lib/game/types'
import type { BattleFormat } from '@/lib/game/format'
import { netActionNotAllowed } from '@/lib/pvp/guard'
import { CARD_SELECT, rowsToDeck, type DbRow } from '@/lib/tutorial/dbCard'
import { redactForSeat } from './redact'

const PORT = Number(process.env.PORT ?? 8080)
const SUPABASE_URL = (process.env.SUPABASE_URL ?? '').replace(/\/$/, '')
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''
const JWT_SECRET = process.env.SUPABASE_JWT_SECRET ?? ''
const DATA_DIR = process.env.DATA_DIR ?? ''
const ROOM_TTL_MS = 10 * 60_000
const DISCONNECT_GRACE_MS = Number(process.env.GRACE_MS ?? 30_000)
const RULES_VERSION = 'engine.ts@' + (process.env.GIT_SHA ?? 'dev')
if (!SUPABASE_URL || !SERVICE_KEY) { console.error('Trūksta SUPABASE_URL arba SUPABASE_SERVICE_ROLE_KEY'); process.exit(1) }

type Seat = 'you' | 'ai'
type Client = { ws: WebSocket; userId: string; seat: Seat; tokens: number; refilledAt: number }
type Room = {
  id: string
  users: Record<Seat, string>
  format: BattleFormat
  turnMs: number
  seats: Partial<Record<Seat, Client>>
  skins: Partial<Record<Seat, unknown>>
  game: GameState
  reported: boolean
  lastActivity: number
  graceTimers: Partial<Record<Seat, NodeJS.Timeout>>
  turnTimer?: NodeJS.Timeout
  turnKey: string
}
const rooms = new Map<string, Room>()
const opening = new Map<string, Promise<Room | null>>()
let zmkDefs: ZmkCardDef[] | null = null

// ── Auth ─────────────────────────────────────────────────────────────────────
const jwks = createRemoteJWKSet(new URL(`${SUPABASE_URL}/auth/v1/.well-known/jwks.json`))
async function verifyToken(token: string): Promise<string | null> {
  try {
    const hs = decodeProtectedHeader(token).alg === 'HS256'
    if (hs && !JWT_SECRET) { console.warn('[auth] HS256 token\'as, bet nėra SUPABASE_JWT_SECRET'); return null }
    const { payload } = hs
      ? await jwtVerify(token, new TextEncoder().encode(JWT_SECRET), { algorithms: ['HS256'] })
      : await jwtVerify(token, jwks, { algorithms: ['ES256', 'RS256'] })
    return typeof payload.sub === 'string' ? payload.sub : null
  } catch { return null }
}

// ── DB (PostgREST su service_role) ───────────────────────────────────────────
async function db<T>(pathAndQuery: string, body?: unknown): Promise<T> {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${pathAndQuery}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { apikey: SERVICE_KEY, authorization: `Bearer ${SERVICE_KEY}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
  })
  if (!r.ok) throw new Error(`${pathAndQuery.split('?')[0]} → ${r.status} ${(await r.text()).slice(0, 200)}`)
  const txt = await r.text()
  return (txt ? JSON.parse(txt) : null) as T
}
async function loadZmk(): Promise<void> {
  try { zmkDefs = await db<ZmkCardDef[]>('zmk_cards?select=*&order=sort_order') } catch (e) { console.warn('[zmk]', (e as Error).message) }
}

type DeckRow = { card_id: string; quantity: number; is_side_deck: boolean }
type MatchInfo = { host: string; guest: string; format: BattleFormat; ranked: boolean; turnSeconds: number; hostDeck: DeckRow[]; guestDeck: DeckRow[] }

async function openRoom(id: string): Promise<Room | null> {
  const saved = await loadSaved(id)
  if (saved) return saved
  const m = await db<MatchInfo | null>('rpc/rvn_server_begin_match', { p_match: id })
  if (!m) return null
  const ids = [...new Set([...m.hostDeck, ...m.guestDeck].map((r) => r.card_id))]
  const cards = await db<NonNullable<DbRow['card']>[]>(`cards?select=${encodeURIComponent(CARD_SELECT.replace(/\s+/g, ''))}&id=in.(${ids.join(',')})`)
  const byId = new Map(cards.map((c) => [c.id, c]))
  const deck = (rows: DeckRow[], side: boolean, suf: string): TutCard[] =>
    rowsToDeck(rows.filter((r) => r.is_side_deck === side).map((r) => ({ quantity: r.quantity, card: byId.get(r.card_id) ?? null })), suf)
  seedRng((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0)
  const first: Side = Math.random() < 0.5 ? 'you' : 'ai'
  const game = createGame(deck(m.hostDeck, false, 'y'), deck(m.guestDeck, false, 'a'), first, {
    zmkDefs, curseCards: deck(m.hostDeck, true, 'ycu'), curseCardsAi: deck(m.guestDeck, true, 'acu'),
    mulligan: true, mulliganBothManual: true, humanAi: true, format: m.format,
  })
  if (!game.pendingMulligan) beginTurn(game)
  console.log(`[room ${id}] partija sukurta (${m.format}), pirmas: ${first}`)
  return newRoom({ id, users: { you: m.host, ai: m.guest }, format: m.format, turnMs: m.turnSeconds * 1000, game })
}
const newRoom = (b: Pick<Room, 'id' | 'users' | 'format' | 'turnMs' | 'game'>): Room =>
  ({ ...b, seats: {}, skins: {}, reported: false, lastActivity: Date.now(), graceTimers: {}, turnKey: '' })
/** Abu žaidėjai jungiasi vienu metu – kambarys vis tiek sukuriamas vieną kartą. */
async function getRoom(id: string): Promise<Room | null> {
  const r = rooms.get(id)
  if (r) return r
  let p = opening.get(id)
  if (!p) {
    p = openRoom(id).then((x) => { if (x) rooms.set(id, x); return x }).finally(() => opening.delete(id))
    opening.set(id, p)
  }
  return p
}

// ── Išsaugojimas (perkrovus serverį kovos tęsiasi) ────────────────────────────
const saveFile = (id: string) => path.join(DATA_DIR, `room-${id}.json`)
const saving = new Map<string, Promise<void>>()
function save(r: Room) {
  if (!DATA_DIR) return
  const body = JSON.stringify({ id: r.id, users: r.users, format: r.format, turnMs: r.turnMs, game: r.game })
  const next = (saving.get(r.id) ?? Promise.resolve()).then(async () => {
    await writeFile(saveFile(r.id) + '.tmp', body); await rename(saveFile(r.id) + '.tmp', saveFile(r.id))
  }).catch((e) => console.warn('[save]', (e as Error).message))
  saving.set(r.id, next)
}
function forget(id: string) {
  if (!DATA_DIR) return
  void (saving.get(id) ?? Promise.resolve()).then(() => unlink(saveFile(id))).catch(() => { /* nebuvo */ }).finally(() => saving.delete(id))
}
async function loadSaved(id: string): Promise<Room | null> {
  if (!DATA_DIR) return null
  try { return newRoom(JSON.parse(await readFile(saveFile(id), 'utf8'))) } catch { return null }
}

// ── Kambarys ─────────────────────────────────────────────────────────────────
const other = (s: Seat): Seat => (s === 'you' ? 'ai' : 'you')
function send(c: Client | undefined, msg: unknown) {
  if (c && c.ws.readyState === WebSocket.OPEN) c.ws.send(JSON.stringify(msg))
}
function event(c: Client | undefined, ev: string, payload: unknown) { send(c, { t: 'event', event: ev, payload }) }
function presence(r: Room) {
  const sides = (Object.keys(r.seats) as Seat[]).filter((s) => r.seats[s]?.ws.readyState === WebSocket.OPEN)
  for (const s of sides) send(r.seats[s], { t: 'presence', sides })
}
/** Būsena vienam žaidėjui: priešo ranka / kaladė paslėpta, jo perspektyvoje. */
function sendState(r: Room, seat: Seat) {
  const c = r.seats[seat]
  if (!c) return
  // Klientas visada daro swapPerspective → seat 'you' siunčiam jau apverstą, 'ai' – originalą.
  const view = redactForSeat(r.game, seat)
  event(c, 'state', seat === 'you' ? swapPerspective(view) : view)
}
function commit(r: Room) {
  r.lastActivity = Date.now()
  sendState(r, 'you'); sendState(r, 'ai')
  if (r.game.winner) { void finish(r); return }
  armTurnTimer(r)
  save(r)
}

/** Ėjimo (ir kortų keitimo) laikmatis: pasibaigus – ėjimas baigiamas / keitimas patvirtinamas už žaidėją. */
function armTurnTimer(r: Room) {
  const pm = r.game.pendingMulligan
  const key = pm ? 'mulligan' : `${r.game.globalTurn}:${r.game.active}`
  if (key === r.turnKey) return
  r.turnKey = key
  if (r.turnTimer) clearTimeout(r.turnTimer)
  r.turnTimer = setTimeout(() => {
    if (r.game.winner) return
    const p = r.game.pendingMulligan
    if (p) { for (const s of ['you', 'ai'] as Seat[]) if (r.game.pendingMulligan?.[s]) applyNetAction(r.game, { t: 'mulligan', actor: s, uids: [] }) }
    else applyNetAction(r.game, { t: 'endTurn', actor: r.game.active as Seat })
    commit(r)
  }, r.turnMs + 5_000)     // kliento laikmatis suveikia pirmas; čia – atsarga tinklui
}

async function finish(r: Room) {
  if (r.turnTimer) clearTimeout(r.turnTimer)
  if (r.reported) return
  r.reported = true
  save(r)
  for (let i = 0; i < 6; i++) {
    try {
      await db('rpc/rvn_server_report_match', { p_match: r.id, p_host_won: r.game.winner === 'you', p_turns: r.game.globalTurn })
      console.log(`[room ${r.id}] baigta, laimėjo ${r.game.winner}`)
      forget(r.id)
      return
    } catch (e) {
      console.warn(`[room ${r.id}] rezultatas neįrašytas (${i + 1}):`, (e as Error).message)
      await new Promise((ok) => setTimeout(ok, 2000 * 2 ** i))
    }
  }
  // Failas lieka diske – bandys dar kartą kitą kartą paleidus serverį (žr. resumeSaved)
}

/** Ne daugiau ~8 žinučių per sekundę (su 30 atsarga) – kad vienas klientas neužkimštų serverio. */
function allowed(c: Client): boolean {
  const now = Date.now()
  c.tokens = Math.min(30, c.tokens + ((now - c.refilledAt) / 1000) * 8); c.refilledAt = now
  if (c.tokens < 1) return false
  c.tokens -= 1
  return true
}

function handleEvent(r: Room, c: Client, ev: string, payload: unknown) {
  r.lastActivity = Date.now()
  const opp = r.seats[other(c.seat)]
  switch (ev) {
    case 'hello': {
      sendState(r, c.seat)
      if (r.skins[other(c.seat)] !== undefined) event(c, 'skin', { back: r.skins[other(c.seat)] })
      break
    }
    case 'action': {
      if (r.game.winner || !payload || typeof payload !== 'object') break
      // Klientas siunčia svečio koordinatėmis (swapAction). Seat 'ai' = tikras svečias → jau host koordinatės.
      let a: NetAction
      try { a = c.seat === 'you' ? swapAction(payload as NetAction) : (payload as NetAction) } catch { break }
      // Iškvietimų grandinės tick'ą klientas siunčia iš savo UI laikmačio – serveris grandinę užbaigia pats.
      const why = netActionNotAllowed(r.game, c.seat, a)
      if (why) { event(c, 'reject', { reason: why }); break }
      const before = JSON.stringify(r.game)
      try {
        const res = applyNetAction(r.game, a) as { ok: boolean; reason?: string; reasonParams?: Record<string, string | number> }
        if (res && !res.ok) event(c, 'reject', { reason: res.reason, params: res.reasonParams })
        while (r.game.summonChain?.length && !r.game.winner) {
          const n = r.game.summonChain.length
          applyNetAction(r.game, { t: 'advanceSummon' } as NetAction)
          if ((r.game.summonChain?.length ?? 0) >= n) break
        }
      } catch (e) {
        console.error(`[room ${r.id}] variklio klaida (${a.t}):`, e)
        r.game = JSON.parse(before) as GameState
        event(c, 'reject', { reason: 'battle.game.actionNotAllowed' })
      }
      commit(r)
      break
    }
    case 'skin': { r.skins[c.seat] = (payload as { back?: unknown } | null)?.back ?? null; event(opp, 'skin', { back: r.skins[c.seat] }); break }
    case 'chat': {
      const text = String((payload as { text?: unknown } | null)?.text ?? '').slice(0, 200)
      if (text) event(opp, 'chat', { text })
      break
    }
    case 'emote': { event(opp, 'emote', payload); break }
    default: break       // „deck" / „reqdeck": kaladė imama iš DB
  }
}

function onDisconnect(r: Room, c: Client) {
  if (r.seats[c.seat] !== c) return                  // jau prisijungęs iš naujo
  delete r.seats[c.seat]
  presence(r)
  armGrace(r, c.seat)
}
/** Neprisijungęs / dingęs žaidėjas: po 30 s pralaimi, jei varžovas tuo metu yra. */
function armGrace(r: Room, seat: Seat) {
  if (r.game.winner) return
  clearTimeout(r.graceTimers[seat])
  r.graceTimers[seat] = setTimeout(() => {
    if (r.game.winner || r.seats[seat]) return
    if (!r.seats[other(seat)]) return                 // nėra nė vieno – kovą užbaigs ėjimų laikmatis arba TTL
    const winner = other(seat)
    r.game.winner = winner
    r.game.log.push({ t: 'win', side: winner, key: 'battle.game.opponentNoShow' } as GameState['log'][number])
    commit(r)
  }, DISCONNECT_GRACE_MS)
}

// ── HTTP + WS ────────────────────────────────────────────────────────────────
const server = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ ok: true, rules: RULES_VERSION, rooms: rooms.size, players: wss.clients.size, zmk: zmkDefs?.length ?? 'default' }))
    return
  }
  res.writeHead(404); res.end()
})
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 })

wss.on('connection', (ws) => {
  let client: Client | null = null
  let r: Room | null = null
  let joining = false
  const deny = (code: string) => { ws.send(JSON.stringify({ t: 'error', code })); ws.close() }
  const authTimer = setTimeout(() => { if (!client) ws.close() }, 15_000)
  ws.on('error', () => { /* close seka */ })
  ws.on('message', async (raw) => {
    let m: { t: string; matchId?: string; token?: string; event?: string; payload?: unknown }
    try { m = JSON.parse(String(raw)) } catch { return }
    if (m.t === 'join') {
      if (client || joining) return
      joining = true
      const userId = m.token ? await verifyToken(m.token) : null
      if (!userId || !m.matchId || !/^[0-9a-f-]{36}$/.test(m.matchId)) return deny('unauthorized')
      let rm: Room | null
      try { rm = await getRoom(m.matchId) } catch (e) { console.error('[join]', (e as Error).message); return ws.close() }   // klientas bandys dar kartą
      // Pusę nustato DB, ne klientas
      const seat: Seat | null = rm?.users.you === userId ? 'you' : rm?.users.ai === userId ? 'ai' : null
      if (!rm || !seat) return deny('unauthorized')
      if (ws.readyState !== WebSocket.OPEN) return
      clearTimeout(authTimer)
      r = rm
      const prev = rm.seats[seat]
      client = { ws, userId, seat, tokens: 30, refilledAt: Date.now() }
      rm.seats[seat] = client
      if (prev && prev.ws !== ws) { try { prev.ws.close() } catch { /* */ } }
      clearTimeout(rm.graceTimers[seat])
      if (!rm.seats[other(seat)]) armGrace(rm, other(seat))
      send(client, { t: 'joined', seat, rules: RULES_VERSION })
      presence(rm)
      sendState(rm, seat)
      if (rm.game.winner) void finish(rm); else armTurnTimer(rm)
      return
    }
    if (m.t === 'event' && client && r && m.event && allowed(client)) handleEvent(r, client, m.event, m.payload)
  })
  ws.on('close', () => { clearTimeout(authTimer); if (client && r) onDisconnect(r, client) })
})

// Nutrūkęs ryšys be „close" (telefonas be tinklo): ping kas 15 s
const alive = new WeakSet<WebSocket>()
wss.on('connection', (ws) => { alive.add(ws); ws.on('pong', () => alive.add(ws)) })
setInterval(() => { for (const ws of wss.clients) { if (!alive.has(ws)) { ws.terminate(); continue } alive.delete(ws); ws.ping() } }, 15_000)

setInterval(() => {
  const now = Date.now()
  for (const [id, r] of rooms) {
    if (Object.keys(r.seats).length || now - r.lastActivity < ROOM_TTL_MS) continue
    if (r.turnTimer) clearTimeout(r.turnTimer)
    rooms.delete(id)
    if (!r.game.winner) forget(id)
  }
}, 60_000)
setInterval(() => { void loadZmk() }, 10 * 60_000)

/** Po perkrovimo: kovos, kurių rezultato nespėta įrašyti, įrašomos; kitos laukia žaidėjų. */
async function resumeSaved() {
  if (!DATA_DIR) { console.warn('[save] DATA_DIR nenurodytas – perkrovus serverį vykstančios kovos dings'); return }
  await mkdir(DATA_DIR, { recursive: true })
  for (const f of await readdir(DATA_DIR)) {
    const id = /^room-([0-9a-f-]{36})\.json$/.exec(f)?.[1]
    const r = id ? await loadSaved(id) : null
    if (!r) continue
    rooms.set(r.id, r)
    if (r.game.winner) void finish(r)
  }
  console.log(`[save] atkurta kovų: ${rooms.size}`)
}

for (const sig of ['SIGTERM', 'SIGINT'] as const) process.on(sig, () => { void Promise.all(saving.values()).finally(() => process.exit(0)) })
setLocale('lt', { explicit: false })     // kortų tekstai – LT šaltinis; kiekvienas klientas juos išsiverčia pats
await loadZmk()
await resumeSaved()
server.listen(PORT, () => console.log(`Ravenof PvP server :${PORT} (${RULES_VERSION}, ${JWT_SECRET ? 'HS256+JWKS' : 'JWKS'})`))
