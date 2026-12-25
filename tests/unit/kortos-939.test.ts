// 939: kortos (be čempionų) veikia pagal kortų paveikslų tekstus. Duomenys – tools/kortos-939.data.mjs,
// pradinė būsena – tests/fixtures/kortos-939.json (gyvos DB kopija prieš pakeitimą).
import { afterEach, expect, it, vi } from 'vitest'
import * as rngMod from '@/lib/game/rng'
import { attack, beginTurn, canUnitAttack, createGame, effectiveCost, endTurn, legalTargets, mapCardType, playCard, recomputeAuras, resolveChoice, resolvePeekDiscard, resolvePendingLastwish, resolveSummonChoice, type BoardUnit, type GameState, type Side, type TargetRef, type TutCard } from '@/lib/tutorial/engine'
import { CARDS, apply } from '../../tools/kortos-939.data.mjs'
import fixture from '../fixtures/kortos-939.json'

type Row = { name: string; type: string; gold: number; atk: number | null; hp: number | null; faction: number; text: string; gameplay: object }
let n = 0
const card = (x: object = {}) => { const id = 'c' + ++n; return { id, uid: id, name: id, image: null, gold: 100, attack: 2, health: 9, type: 'unit', keywords: [], effectText: '', rarityColor: '#fff', factionColor: '#fff', effect: null, mappings: [], factionId: 1, factionName: null, subtype: null, ...x } as unknown as TutCard }
const real = (name: string, x: object = {}) => {
  const r = (fixture as unknown as Row[]).find((c) => c.name === name)!, def = CARDS.find((c) => c.name === name)! as { hp?: number }
  const gp = apply(def as never, r.gameplay) as { keywords?: string[]; effectMappings?: object[] }
  return card({ name, type: mapCardType(r.type, false), gold: r.gold, attack: r.atk, health: def.hp ?? r.hp, factionId: r.faction, gameplay: gp, keywords: [...(gp.keywords ?? [])], mappings: gp.effectMappings ?? [], ...x })
}
const unit = (c: TutCard, x: object = {}) => ({ uid: c.uid, card: c, atk: c.attack ?? 0, hp: c.health, maxHp: c.health, shield: c.keywords.includes('shield'), stealth: false, statuses: {}, summonedOnTurn: -5, attacksUsed: 0, isChampion: false, phase: 0, abilityUsed: false, ...x }) as unknown as BoardUnit
const art = (c: TutCard) => ({ uid: c.uid, card: c, hp: c.health, maxHp: c.health }) as unknown as GameState['you']['artifacts'][number]
function start(you: (BoardUnit | null)[] = [], ai: (BoardUnit | null)[] = []) {
  const g = createGame(Array.from({ length: 30 }, () => card()), Array.from({ length: 30 }, () => card()), 'you', { format: 'classic' })
  g.pendingMulligan = null
  const pad = (l: (BoardUnit | null)[]) => [...l, null, null, null, null, null].slice(0, 5)
  g.you.units = pad(you); g.ai.units = pad(ai); g.you.gold = g.ai.gold = 5000; g.you.hand = []; g.ai.hand = []
  recomputeAuras(g)
  return g
}
const ref = (g: GameState, s: Side, i: number) => ({ kind: 'unit', side: s, uid: g[s as 'you' | 'ai'].units[i]!.uid }) as TargetRef
const face = (s: Side) => ({ kind: 'player', side: s }) as TargetRef
const play = (g: GameState, c: TutCard, target?: TargetRef) => { g.you.hand.push(c); const r = playCard(g, 'you', c.uid, target ? { target } : undefined); expect(r).toEqual({ ok: true }) }
const u = (x: object = {}, b: object = {}) => unit(card(x), b)
const names = (l: (BoardUnit | null)[]) => l.filter(Boolean).map((x) => x!.card.name)
const flip = (v: number) => vi.spyOn(rngMod, 'rng').mockReturnValue(v)
/** Prakeiksmą „ištraukia“ tavo priešininkas savo ėjimo pradžioje. */
const curse = (g: GameState, c: TutCard) => { g.ai.deck.push(c); endTurn(g); beginTurn(g) }
afterEach(() => vi.restoreAllMocks())

it('visi pakeitimai pritaikomi ir turi paaiškinimą arba tik burto tipą', () => {
  for (const c of CARDS as { name: string; why: string | null }[]) {
    const old = (fixture as unknown as Row[]).find((r) => r.name === c.name)!
    const neu = apply(c as never, old.gameplay) as object
    expect(JSON.stringify(neu) !== JSON.stringify(old.gameplay) || 'hp' in c, c.name).toBe(true)
  }
})

// ── Mirties maršas ──
it('Nekromanto amuletas: žuvę padarai grįžta į savo kaladę', () => {
  const g = start([u({ attack: 9 })], [u({ name: 'auka', health: 1 })]); g.you.artifacts[0] = art(real('Nekromanto amuletas'))
  const d = g.ai.deck.length; attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0))
  expect([g.ai.deck.length, g.ai.discard.length]).toEqual([d + 1, 0])
})
it('Negyvėlių orda: 2 į kapinyną, tada iš 2 ištrauktų iškviečia padarus', () => {
  const g = start(); g.you.deck = [card({ name: 'B' }), card({ name: 'A', type: 'spell' }), card({ name: 'm2' }), card({ name: 'm1' })]
  play(g, real('Negyvėlių orda'))
  expect(g.you.discard.map((c) => c.name)).toEqual(['m1', 'm2', 'Negyvėlių orda']); expect(names(g.you.units)).toEqual(['B']); expect(g.you.hand.map((c) => c.name)).toEqual(['A'])
})
it('Nekromanto žvilgsnis: viena iš trijų ištrauktų nemokama', () => {
  const g = start(); play(g, real('Nekromanto žvilgsnis')); const [a, b] = g.you.hand
  expect([effectiveCost(g, 'you', a), effectiveCost(g, 'you', b)]).toEqual([0, 0])
  playCard(g, 'you', a.uid); expect(effectiveCost(g, 'you', b)).toBe(100)
})
it('Prakeiktųjų šauksmas: mirties padarams +2/+2, kitiems −4', () => {
  const g = start([u({ factionId: 6 }), u()], [u({ factionId: 6, health: 1 })]); play(g, real('Prakeiktųjų šauksmas'))
  expect([g.you.units[0]!.atk, g.you.units[0]!.hp, g.you.units[0]!.maxHp, g.you.units[1]!.hp, g.ai.units[0]!.hp]).toEqual([4, 11, 11, 5, 3])
})
it('Sielų pabudimas: riba – brangiausias savas padaras', () => {
  const g = start([u({ gold: 400 })]); g.you.discard = [card({ name: 'x5', gold: 500 }), card({ name: 'x4', gold: 400 })]; play(g, real('Sielų pabudimas'))
  expect(g.pendingSummon?.options.map((o) => o.card.name)).toEqual(['x4'])
})
it('Malduras: tik puolant žaidėją', () => {
  const g = start([unit(real('Malduras Juodasis'))], [u()]); g.you.discard = [card({ gold: 100 })]
  attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0)); expect(g.pendingSummon ?? null).toBeNull()
  g.you.units[0]!.attacksUsed = 0; attack(g, 'you', g.you.units[0]!.uid, face('ai')); expect(g.pendingSummon).toBeTruthy()
})
it('Maro juokdarys grįžta 2/2', () => {
  const g = start([unit(real('Maro juokdarys'))], [u({ attack: 9, health: 20 })]); attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0))
  const x = g.you.units[0]!; expect([x.atk, x.hp, x.maxHp]).toEqual([2, 2, 2])
})
it('Vėlių šauklė ir Ramturas veikia', () => {
  const g = start([unit(real('Ramturas prakeiktasis')), u({ health: 1 })], [u()]); g.you.discard = [card({ factionId: 6, gold: 200, name: 'M' })]; g.you.deck.push(card({ name: 'Zombis' }))
  play(g, real('Vėlių šauklė')); expect(g.pendingSummon?.options.length).toBe(1); resolveSummonChoice(g, [g.pendingSummon!.options[0].card.uid]); expect(names(g.you.units)).toContain('M')
  attack(g, 'you', g.you.units[1]!.uid, ref(g, 'ai', 0)); expect(g.pendingSummon?.options.map((o) => o.card.name)).toEqual(['Zombis'])
})
// ── Plėšikų naktis ──
it('Teleskopas: savo padarai −100, priešo +100, burtai nesikeičia', () => {
  const g = start(); g.you.artifacts[0] = art(real('Kapitono Teleskopas')); const c = card({ gold: 300 }), b = card({ gold: 300, type: 'spell' })
  expect([effectiveCost(g, 'you', c), effectiveCost(g, 'ai', c), effectiveCost(g, 'you', b), effectiveCost(g, 'ai', b)]).toEqual([200, 400, 300, 300])
})
it('Leisk man!: gauni taikinio ataką', () => {
  const g = start([], [u({ attack: 3 })]); const hp = g.you.hp; play(g, real('Leisk man!'), ref(g, 'ai', 0)); expect([g.ai.units[0]!.hp, g.you.hp]).toEqual([5, hp - 3])
})
it('Krofordo relikvijos: visi piratai, su Krofordu dvigubai', () => {
  const g = start([u({ factionId: 7 }), u()]); play(g, real('Krofordo relikvijos')); expect([g.you.units[0]!.atk, g.you.units[0]!.hp, g.you.units[1]!.atk]).toEqual([3, 10, 2])
  const h = start([u({ factionId: 7, name: 'Krofordas Rūstusis' })]); play(h, real('Krofordo relikvijos')); expect([h.you.units[0]!.atk, h.you.units[0]!.hp]).toEqual([4, 11])
})
it('Prakeiktas auksas: 100 už kiekvieną padarą', () => { const g = start([u()], [u(), u()]); play(g, real('Prakeiktas auksas')); expect([g.you.gold, g.you.units[0]!.hp, g.ai.units[1]!.hp]).toEqual([5000 - 600 + 300, 8, 8]) })
it('Grobio dalybos ir Jūros šmėklos lobis: auksas kito ėjimo pradžioje abiem', () => {
  const g = start([u()], [u()]); play(g, real('Grobio dalybos')); play(g, real('Jūros šmėklos lobis')); expect([g.you.gold, g.you.goldBonusNextTurn, g.ai.goldBonusNextTurn, g.ai.units[0]!.atk]).toEqual([4600, 500, 500, 0])
})
it('Jungos agonija – tik piratui', () => { const g = start([u(), u({ factionId: 7 })]); const c = real('Jungos agonija'); g.you.hand.push(c); expect(playCard(g, 'you', c.uid, { target: ref(g, 'you', 0) }).ok).toBe(false); expect(playCard(g, 'you', c.uid, { target: ref(g, 'you', 1) }).ok).toBe(true); expect(g.you.units[1]!.atk).toBe(7) })
it('Džimis: piratai į kaladės apačią', () => {
  const g = start([unit(real('Prakeiktasis Džimis')), u({ factionId: 7, health: 1, name: 'P' }), u({ health: 1, name: 'Q' })], [u({ health: 30 })])
  attack(g, 'you', g.you.units[1]!.uid, ref(g, 'ai', 0)); attack(g, 'you', g.you.units[2]!.uid, ref(g, 'ai', 0)); expect([g.you.deck[0].name, g.you.discard.map((c) => c.name)]).toEqual(['P', ['Q']])
})
it('Morganas ir Dolgid’as gauna ataką, ne gyvybes', () => {
  const g = start([], [u({ attack: 3, health: 9 })]); play(g, real('Morganas Greivsas'), ref(g, 'ai', 0)); expect(g.you.units[0]!.atk).toBe(9)
  const h = start([], [u({ attack: 1, health: 9 }), u({ attack: 5 })]); play(h, real('Dolgid’as')); expect([h.you.units[0]!.atk, names(h.ai.units).length]).toEqual([4, 1])
})
it('Gylis: kai pavagiamas auksas', () => {
  const g = start([unit(real('Gylis Paslaptingasis'))]); g.ai.goldPenaltyNextTurn = 100; endTurn(g); beginTurn(g); expect([g.you.units[0]!.hp, g.you.units[0]!.card.keywords.includes('taunt')]).toEqual([8, true])
})
it('Kulvinas, Juodragis, Vramaarx’as, Riglek’as, Sargonas: teisingas puolamas taikinys', () => {
  const g = start([unit(real('Kulvinas Kirvarža')), unit(real('Kapitonas Juodragis')), unit(real('Vramaarx’as')), unit(real('Sargonas Kraugerys'))], [u({ attack: 0, health: 90 })])
  const go = (i: number, t: TargetRef) => { g.you.units[i]!.attacksUsed = 0; attack(g, 'you', g.you.units[i]!.uid, t) }
  go(0, ref(g, 'ai', 0)); go(1, face('ai')); go(2, face('ai')); go(3, face('ai')); expect([g.you.gold, g.you.hand.length, g.you.units[2]!.atk, g.you.units[3]!.hp]).toEqual([5000, 0, 1, 5])
  go(0, face('ai')); go(1, ref(g, 'ai', 0)); go(2, ref(g, 'ai', 0)); go(3, ref(g, 'ai', 0)); expect([g.you.gold, g.you.hand.length, g.you.units[2]!.atk, g.you.units[3]!.hp]).toEqual([5100, 1, 2, 7])
})
// ── Vryhioko gauja ──
it('Sprogmenų dėžutė: dviguba žala žaidėjui ir žūtis', () => {
  const g = start([u({ attack: 3 }), u()], [u()]); g.you.artifacts[0] = art(real('Sprogmenų dėžutė')); const hp = g.ai.hp
  attack(g, 'you', g.you.units[0]!.uid, face('ai')); expect([g.ai.hp, g.you.units[0]]).toEqual([hp - 6, null])
  attack(g, 'you', g.you.units[1]!.uid, ref(g, 'ai', 0)); expect([g.ai.units[0]!.hp, !!g.you.units[1]]).toEqual([7, true])
})
it('Vrold’as: tik šalia taikinio esantys', () => {
  const g = start([unit(real('Vrold’as'))], [u(), u(), u(), u()]); attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 1)); expect(g.ai.units.slice(0, 4).map((x) => x!.hp)).toEqual([7, 7, 7, 9])
})
it('Goblinų įniršis ir Gurd’as – tik goblinai', () => {
  const g = start([unit(real('Gurd’as')), u(), u({ factionId: 8 })], [u({ health: 50 })]); play(g, real('Goblinų įniršis')); expect(g.you.units.slice(0, 3).map((x) => x!.atk)).toEqual([8, 2, 4])
  attack(g, 'you', g.you.units[1]!.uid, ref(g, 'ai', 0)); expect(g.you.units[0]!.atk).toBe(8); attack(g, 'you', g.you.units[2]!.uid, ref(g, 'ai', 0)); expect(g.you.units[0]!.atk).toBe(9)
})
it('Lignag’as: kiekvienas goblinas smogia pagal monetą', () => {
  for (const v of [0.1, 0.9]) { const g = start([u({ factionId: 8 }), u()]); const a = g.ai.hp, y = g.you.hp; flip(v); play(g, real("Lignag'as garsusis")); vi.restoreAllMocks(); expect([a - g.ai.hp, y - g.you.hp]).toEqual(v < 0.5 ? [9, 0] : [0, 9]) }
})
it('Guknuk’as: moneta ištrauktam padarui', () => {
  for (const v of [0.1, 0.9]) { const g = start([unit(real("Guknuk'as Baliauninkas"))], [u({ attack: 9 })]); g.you.deck.push(card({ name: 'T' })); flip(v); attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0)); vi.restoreAllMocks(); expect([names(g.you.units).includes('T'), g.you.discard.some((c) => c.name === 'T')]).toEqual([v < 0.5, v > 0.5]) }
})
// ── Demonų orda ──
it('Tamsos Altorius: sustiprinimo burtas vietoj gyvybių žaloja', () => { const g = start([u()]); g.ai.artifacts[0] = art(real('Tamsos Altorius')); play(g, card({ type: 'spell', gameplay: { spellType: 'buff' }, mappings: [{ trigger: 'onCast', effect: 'buffHealth', value: 3, target: 'allOwnUnits' }] })); expect(g.you.units[0]!.hp).toBe(6) })
it('Kančių knyga: žalą gauna burto naudotojas', () => { const g = start(); g.you.artifacts[0] = art(real('Kančių knyga')); const y = g.you.hp, a = g.ai.hp; play(g, card({ type: 'spell' })); expect([y - g.you.hp, a - g.ai.hp]).toEqual([3, 0]) })
it('Demoniška akistata: gyvybės – kiekvieno savininkui', () => { const g = start([u({ health: 2 })], [u({ health: 4 })]); g.you.hp = g.ai.hp = 5; play(g, real('Demoniška akistata')); expect([g.you.hp, g.ai.hp]).toEqual([7, 9]) })
it('Demoniška įžvalga: savo kaladės tvarka', () => { const g = start(); play(g, real('Demoniška įžvalga')); expect([g.pendingArrange?.victim, g.pendingArrange?.cards.length]).toEqual(['you', 5]) })
it('Aelotės menė: burtas grįžta į kaladę', () => { const g = start(); g.field = { card: real('Didžioji Aelotės menė'), owner: 'you' } as never; const d = g.you.deck.length; play(g, card({ type: 'spell', name: 'S' })); expect([g.you.deck.length, g.you.discard.length]).toEqual([d + 1, 0]) })
it('Velnio advokatas: perima žaidėjo žalą', () => { const g = start([u({ attack: 3 })], [unit(real('Velnio advokatas'))]); const hp = g.ai.hp; attack(g, 'you', g.you.units[0]!.uid, face('ai')); expect([g.ai.hp, g.ai.units[0]!.hp]).toEqual([hp, 4]) })
it('Rajūnas: sunaikina prakeiksmą ir gauna +3/+3', () => {
  const g = start([unit(real('Rajūnas Pak-erael’is'))]); g.ai.deck = [card({ type: 'curse', name: 'P' }), ...g.ai.deck]; endTurn(g); beginTurn(g); endTurn(g); beginTurn(g)
  expect(g.pendingChoice?.options.length).toBe(2); resolveChoice(g, 0); expect([g.ai.deck.some((c) => c.type === 'curse'), g.you.units[0]!.atk, g.you.units[0]!.hp]).toEqual([false, 8, 7])
})
it('prakeiksmai: Belzatoro akis, Pragaro sutartis, Kraujo duoklė, Ritualinis paaukojimas, Šnabždėjimas, Siela ant kabliuko', () => {
  let g = start(); g.ai.hand = [card({ name: 'R' })]; curse(g, real('Belzatoro akis')); expect(g.pendingReveal?.cards.map((c) => c.name)).toEqual(['R'])
  g = start(); curse(g, real('Pragaro sutartis')); expect(effectiveCost(g, 'ai', card({ gold: 200 }))).toBe(300)
  g = start(); curse(g, real('Kraujo duoklė')); let hp = g.ai.hp; g.ai.gold = 100; const c = card(); g.ai.hand = [c]; expect(g.ai.hp).toBe(hp); playCard(g, 'ai', c.uid); expect(g.ai.hp).toBe(hp - 2)
  g = start(); hp = g.ai.hp; curse(g, real('Ritualinis paaukojimas')); expect(g.ai.hp).toBe(hp - 3)
  g = start([], [u({ attack: 4 }), u({ attack: 4 }), u()]); curse(g, real('Šnabždėjimas po oda')); expect(g.ai.units.slice(0, 3).map((x) => x!.atk)).toEqual([3, 3, 2])
  g = start(); g.you.deck.push(card({ name: 'Impas', gold: 200 })); curse(g, real('Siela ant kabliuko')); expect(g.pendingSummon?.options.length).toBe(1)
})
it('Juodieji pirštai: DI auka parodo ranką', () => { const g = start(); g.ai.hand = [card({ name: 'R' })]; curse(g, real('Juodieji pirštai')); expect(g.pendingReveal?.cards.length).toBe(1) })
// ── Inkvizicija ──
it('Šventasis raštas: sustiprinimo burtas veikia 2 kartus', () => { const g = start([u()]); g.you.artifacts[0] = art(real('Šventasis raštas')); play(g, card({ type: 'spell', gameplay: { spellType: 'buff' }, mappings: [{ trigger: 'onCast', effect: 'buffAttack', value: 2, target: 'ownUnit', requiresSelection: true }] }), ref(g, 'you', 0)); expect(g.you.units[0]!.atk).toBe(6) })
it('Pranašo kryžius ir Garbės šalmas: žaidėjas renkasi ėjimo pradžioje', () => {
  const g = start([u(), u({ keywords: ['taunt'] })]); g.you.artifacts[0] = art(real('Pranašo kryžius')); g.you.artifacts[1] = art(real('Garbės šalmas')); endTurn(g); beginTurn(g); endTurn(g); beginTurn(g)
  expect(g.pendingLastwish?.mappings.length).toBe(2); expect(resolvePendingLastwish(g, [ref(g, 'you', 0)]).ok).toBe(true); expect(resolvePendingLastwish(g, [ref(g, 'you', 0)]).ok).toBe(false); expect(resolvePendingLastwish(g, [ref(g, 'you', 1)]).ok).toBe(true)
  expect([g.you.units[0]!.hp, g.you.units[1]!.atk, g.you.units[1]!.hp, g.pendingLastwish]).toEqual([12, 3, 10, null])
})
it('Dieviškoji aušra: +1/+1 už atstatytą', () => { const g = start([u({}, { hp: 6 }), u()]); play(g, real('Dieviškoji aušra')); expect([g.you.units[0]!.atk, g.you.units[0]!.hp, g.you.units[1]!.atk]).toEqual([5, 12, 2]) })
it('Atsitraukimas: grįžęs padaras kitą kartą gauna skydą', () => { const g = start([u({ name: 'A' })]); play(g, real('Atsitraukimas'), ref(g, 'you', 0)); const c = g.you.hand[0]; playCard(g, 'you', c.uid); expect([g.you.units[0]!.card.name, g.you.units[0]!.shield, c.nextSummonShield]).toEqual(['A', true, undefined]) })
it('Šventintas vanduo ir Bunikardas: sinergija tik su inkvizicija', () => {
  const run = (f: number, c: string) => { const g = start([u({ factionId: f })]); const hp = g.you.hp; play(g, real(c)); return g.you.hp - hp }
  expect([run(1, 'Šventintas vanduo'), run(10, 'Šventintas vanduo'), run(1, 'Bunikardas Vaga'), run(10, 'Bunikardas Vaga')]).toEqual([5, 10, 0, 5])
})
it('Teodoras: iškviestas gauna skydą', () => { const g = start([unit(real('Teodoras Ateljukas'))], [u({ attack: 9 })]); g.you.hand = [card({ name: 'N' })]; attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0)); resolveSummonChoice(g, [g.you.hand[0].uid]); expect(g.you.units.find((x) => x?.card.name === 'N')!.shield).toBe(true) })
it('Žemigijus, Inkvizicijos riteris: tik kai burtas ant jų', () => {
  const g = start([unit(real('Žemigijus Tolietis')), unit(real('Inkvizicijos riteris'))]); const b = () => card({ type: 'spell', gameplay: { spellType: 'buff' }, mappings: [{ trigger: 'onCast', effect: 'buffHealth', value: 1, target: 'ownUnit', requiresSelection: true }] })
  play(g, b(), ref(g, 'you', 0)); play(g, b(), ref(g, 'you', 0)); expect([g.you.hand.length, g.you.units[1]!.atk]).toEqual([1, 3]); play(g, b(), ref(g, 'you', 1)); expect([g.you.hand.length, g.you.units[1]!.atk]).toEqual([1, 4])
})
it('Tėvas Konstancijus ir Vilijus: Magiškas skydas', () => { const g = start([unit(real('Tėvas Konstancijus')), unit(real('Vilijus Morifadzė')), u()]); play(g, real('Angeliškas švytėjimas'), ref(g, 'you', 2)); expect([g.you.units[0]!.atk, g.you.units[0]!.hp, g.you.units[1]!.shield]).toEqual([5, 7, true]) })
it('Sieloras skaičiuoja tik padarus', () => { const g = start(); g.you.discard = [card(), card(), card({ type: 'spell' })]; play(g, real('Sieloras')); expect(g.you.units[0]!.atk).toBe(2) })
// ── Šviesos pulkas ──
it('Heilderbergo bokštas ir Įšventinimo kalavijas: tik Pasišaipymas', () => {
  const g = start([u({ attack: 9, health: 30 }), u({ attack: 9, health: 30 })], [u({ keywords: ['taunt'] }), u()]); g.ai.artifacts[0] = art(real('Heilderbergo bokštas')); g.ai.artifacts[1] = art(real('Įšventinimo kalavijas')); const hp = g.ai.hp
  attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0)); expect([g.you.units[1]!.hp, g.ai.hp, g.ai.artifacts[0]!.hp]).toEqual([29, hp + 5, 10])
  attack(g, 'you', g.you.units[1]!.uid, ref(g, 'ai', 1)); expect([g.you.units[0]!.hp, g.ai.hp]).toEqual([27, hp + 5])
})
it('Kontrpuolimas: sužeisti padarai antrą kartą puola tik padarus', () => {
  const g = start([u({ attack: 1 }, { hp: 5 }), u()], [u({ attack: 0, health: 50 })]); play(g, real('Kontrpuolimas')); const x = g.you.units[0]!
  attack(g, 'you', x.uid, face('ai')); expect([canUnitAttack(g, 'you', x).ok, legalTargets(g, 'you', x).map((t) => t.kind)]).toEqual([true, ['unit']]); attack(g, 'you', x.uid, ref(g, 'ai', 0)); expect(canUnitAttack(g, 'you', x).ok).toBe(false)
  attack(g, 'you', g.you.units[1]!.uid, face('ai')); expect(canUnitAttack(g, 'you', g.you.units[1]!).ok).toBe(false)
})
it('Riterių mobilizacija ir Matihilda', () => {
  const g = start(); g.you.deck = [card({ name: 'd' }), card({ name: 'U1' }), card({ name: 'S', type: 'spell' }), card({ name: 'U2' })]; play(g, real('Riterių mobilizacija')); expect([names(g.you.units), g.you.hand.length, g.you.deck.map((c) => c.name).sort()]).toEqual([['U2', 'U1'], 0, ['S', 'd']])
  const h = start(); h.you.deck.push(card({ name: 'T', keywords: ['taunt'] })); play(h, real('Matihilda')); expect(names(h.you.units)).toEqual(['Matihilda', 'T']); play(h, real('Matihilda')); expect(h.you.hand.length).toBe(1)
})
it('Strėlių lietus kartojasi, kol kas nors žūsta', () => { const g = start([u({ health: 7 })], [u({ health: 3 })]); play(g, real('Strėlių lietus')); expect([g.you.units[0]!.hp, g.ai.units[0], !!g.you.units[0]!.statuses.poisoned]).toEqual([4, null, true]) })
it('Magnusas: priešo burtas – aklai iš priešo rankos', () => {
  const g = start([unit(real('Magnusas Justinijus'))]); play(g, card({ type: 'spell' })); expect(g.ai.discard.length).toBe(0); endTurn(g); beginTurn(g); const s = card({ type: 'spell' }); g.ai.hand = [s, card(), card()]; g.ai.gold = 900; playCard(g, 'ai', s.uid); expect(g.ai.hand.length).toBe(1)
})
it('Doriana: +3 už kiekvieną, savą renkasi žaidėjas', () => {
  const g = start([u(), u({ name: 'L' })], [u()]); play(g, real('Doriana Ugningoji'), ref(g, 'ai', 0)); const d = () => g.you.units.find((x) => x?.card.name === 'Doriana Ugningoji')!
  expect([d().hp, g.pendingLastwish?.mappings.length]).toEqual([8, 1]); resolvePendingLastwish(g, [ref(g, 'you', 0)]); expect([d().hp, names(g.you.units)]).toEqual([11, ['L', 'Doriana Ugningoji']])
})
it('Goldbergeris: pasirinktas patiria iki 3', () => { const g = start([u({ health: 20 })], [u({ attack: 9, health: 90 })]); play(g, real('Seras Goldbergeris'), ref(g, 'you', 0)); attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0)); expect(g.you.units[0]!.hp).toBe(17); g.you.units[1] = null; g.you.units[0]!.attacksUsed = 0; attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0)); expect(g.you.units[0]!.hp).toBe(8) })
it('Arnulfas: tik žuvus puolančiam priešui, tik pulkui', () => {
  const g = start([unit(real('Kapitonas Arnulfas')), u({ attack: 9, factionId: 11 })], [u({ health: 1 }), u({ health: 1 })]); attack(g, 'you', g.you.units[1]!.uid, ref(g, 'ai', 0)); expect(g.you.units[1]!.atk).toBe(9)
  endTurn(g); beginTurn(g); attack(g, 'ai', g.ai.units[1]!.uid, ref(g, 'you', 1)); expect([g.you.units[1]!.atk, g.you.units[0]!.atk]).toEqual([10, 7])
})
it('Bernardas, Sunkusis riteris: sinergija', () => {
  const g = start([unit(real('Bernardas Gynėjas'))]); const b = g.you.units[0]!; expect([b.atk, b.auraKw]).toEqual([4, []]); play(g, card()); expect([b.atk, b.maxHp, b.auraKw]).toEqual([6, 6, ['taunt']])
  const h = start([unit(real('Sunkusis riteris'))]); expect(h.you.units[0]!.auraKw).toEqual([]); play(h, real('Sunkusis riteris')); expect(h.you.units.slice(0, 2).map((x) => x!.auraKw)).toEqual([['taunt'], ['taunt']])
})
it('Ordino ietininkas be atgalinės, Gisela tik Pasišaipymui, Helga suteikia', () => {
  const g = start([unit(real('Ordino ietininkas')), u({ keywords: ['taunt'] }), u()], [u({ attack: 4 })]); attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0)); expect([g.you.units[0]!.hp, g.you.units[0]!.shield]).toEqual([5, false])
  play(g, real('Gisela'), ref(g, 'you', 1)); play(g, real('Helga'), ref(g, 'you', 2)); expect([g.you.units[1]!.shield, g.you.units[2]!.card.keywords]).toEqual([true, ['taunt']])
})
// ── Mistika ──
it('Kamuolinis žaibas: apsvaigina, o taikiniui žuvus – ir antrą', () => {
  const g = start([], [u({ health: 3 }), u()]); play(g, real('Kamuolinis žaibas'), ref(g, 'ai', 0)); expect([g.ai.units[0], g.ai.units[1]!.hp, !!g.ai.units[1]!.statuses.stunned]).toEqual([null, 6, true])
  const h = start([], [u(), u()]); play(h, real('Kamuolinis žaibas'), ref(h, 'ai', 0)); expect([h.ai.units[0]!.hp, !!h.ai.units[0]!.statuses.stunned, h.ai.units[1]!.hp]).toEqual([6, true, 9])
})
it('Magiški atradimai: 2 pasirinktos į kaladę, 3 ištraukiamos', () => {
  const g = start(); g.you.hand = [card({ name: 'a' }), card({ name: 'b' }), card({ name: 'c' })]; const keep = g.you.hand[2].uid, pick = g.you.hand.slice(0, 2).map((c) => c.uid); play(g, real('Magiški atradimai')); expect(g.pendingPeek?.choose).toBe(2)
  resolvePeekDiscard(g, pick); expect([g.you.hand.length, g.you.hand.some((c) => c.uid === keep), g.you.discard.length, g.you.deck.length]).toEqual([4, true, 1, g.you.deck.length])
})
it('Žaibo iškrova: taikinys ir du šalia', () => { const g = start([], [u(), u({ health: 1 }), null as never, u(), u()]); play(g, real('Žaibo iškrova'), ref(g, 'ai', 1)); expect(g.ai.units.map((x) => x?.hp ?? null)).toEqual([8, null, null, 8, 9]) })
it('Aptikti magiją: traukia iki burto', () => { const g = start(); g.you.deck = [card(), card({ type: 'spell', name: 'S' }), card(), card()]; play(g, real('Aptikti magiją')); expect([g.you.hand.length, g.you.hand[2].name]).toEqual([3, 'S']) })
it('Eustachijus: degina ugnies burto taikinį', () => {
  const g = start([unit(real('Eustachijus Silas'))], [u({ health: 5 }), u()]); const s = (t: string) => card({ type: 'spell', gameplay: { spellType: t }, mappings: [{ trigger: 'onCast', effect: 'damage', value: 1, target: 'enemyUnit', requiresSelection: true }] })
  play(g, s('ice'), ref(g, 'ai', 1)); play(g, s('fire'), ref(g, 'ai', 1)); expect(g.ai.units.slice(0, 2).map((x) => !!x!.statuses.burning)).toEqual([false, true]); expect(g.ai.units[1]!.hp).toBe(7)
})
it('Milva duoda burtą iš kaladės', () => { const g = start(); g.you.deck.push(card({ type: 'spell', name: 'S' })); play(g, real('Milva Sarvilė')); expect(g.you.hand.map((c) => c.name)).toEqual(['S']) })
it('reakcijos: Atgalinis smūgis, Bandos jausmas, Gynybinė aura, Paslėpta galia, Kojos spąstai, Sprogstanti magija', () => {
  const trap = (name: string, ai: BoardUnit[] = [u()]) => { const g = start([u({ attack: 5, health: 20 }), u()], ai); const c = real(name); g.ai.reactions[0] = { uid: c.uid, card: c, paid: 0 } as never; return g }
  let g = trap('Atgalinis smūgis'); const y = g.you.hp, a = g.ai.hp; attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0)); expect(g.ai.reactions[0]).toBeTruthy(); g.you.units[0]!.attacksUsed = 0; attack(g, 'you', g.you.units[0]!.uid, face('ai')); expect([g.you.units[0], y - g.you.hp, a - g.ai.hp]).toEqual([null, 5, 0])
  g = trap('Bandos jausmas'); attack(g, 'you', g.you.units[0]!.uid, face('ai')); expect([names(g.you.units).length, g.you.hand.length, g.ai.hp]).toEqual([0, 2, a])
  g = trap('Gynybinė aura'); attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0)); expect(g.ai.units[0]!.hp).toBe(6)
  g = trap('Paslėpta galia'); attack(g, 'you', g.you.units[0]!.uid, face('ai')); expect(g.ai.reactions[0]).toBeTruthy(); attack(g, 'you', g.you.units[1]!.uid, ref(g, 'ai', 0)); expect(g.you.units[1]!.hp).toBe(4)
  g = trap('Kojos spastai'); play(g, card({ keywords: ['sprint'], name: 'Z' })); expect([!!g.you.units[2]!.statuses.silenced, !!g.you.units[2]!.statuses.stunned]).toEqual([true, false])
  g = trap('Sprogstanti magija'); play(g, card({ type: 'spell' })); expect(g.you.units.slice(0, 2).map((x) => x!.hp)).toEqual([16, 5])
})
// ── Neutralios ──
it('Keistos šviesos: papildomai tik iki 2 padarų', () => { const r = (k: number) => { const g = start(Array.from({ length: k }, () => u())); play(g, real('Keistos šviesos')); return [g.you.units[0]!.atk, g.you.units[0]!.hp] }; expect([r(2), r(3)]).toEqual([[3, 12], [2, 11]]) })
it('Ugninė valia: 2 atakos be atgalinės', () => { const g = start([u()], [u({ attack: 5, health: 50 })]); play(g, real('Ugninė valia'), ref(g, 'you', 0)); const x = g.you.units[0]!; attack(g, 'you', x.uid, ref(g, 'ai', 0)); attack(g, 'you', x.uid, ref(g, 'ai', 0)); expect([x.hp, g.ai.units[0]!.hp, canUnitAttack(g, 'you', x).ok]).toEqual([9, 46, false]) })
it('Grafas Liuteris: prikelia su 1 gyvybe', () => { const g = start([unit(real('Grafas Liuteris'))], [u({ health: 1, name: 'V', attack: 0 })]); attack(g, 'you', g.you.units[0]!.uid, ref(g, 'ai', 0)); const v = g.you.units.find((x) => x?.card.name === 'V')!; expect(v.hp).toBe(1) })
it('Baronas Draganis: tik iš rankos', () => { const g = start(); play(g, real('Baronas Draganis')); expect(g.pendingSummon ?? null).toBeNull(); const h = start(); h.you.hand = [card({ gold: 300 })]; play(h, real('Baronas Draganis')); expect(h.pendingSummon?.options.length).toBe(1) })
it('DI: „ir Sprintas“ tenka tam pačiam padarui', () => {
  const g = start([], [u({ name: 'A' }), u({ name: 'B' })]); endTurn(g); beginTurn(g); g.ai.gold = 900; const c = card({ type: 'spell', mappings: [{ trigger: 'onCast', effect: 'buffAttack', value: 2, target: 'ownUnit', requiresSelection: true, then: [{ trigger: 'onCast', effect: 'sprint', value: 1, target: 'ownUnit', sameTarget: true }] }] }); g.ai.hand = [c]; playCard(g, 'ai', c.uid)
  const x = g.ai.units.filter(Boolean).filter((z) => z!.atk === 4 || z!.card.keywords.includes('sprint')); expect(x.length).toBe(1)
})
