// 939: čempionų gebėjimai pagal kortų tekstus (duomenys – tools/cempionai-939.data.mjs)
import { expect, it } from 'vitest'
import { attack, beginTurn, createGame, endTurn, useChampionAbility, type BoardUnit, type TargetRef, type TutCard } from '@/lib/tutorial/engine'
import { PLAN as RAW } from '../../tools/cempionai-939.data.mjs'

const PLAN = RAW as unknown as (f: number) => Record<string, { phases: { skills: Record<number, object> }[] }>
let n = 0
const card = (x: object = {}) => { const id = 'c' + ++n; return { id, uid: id, name: id, image: null, gold: 100, attack: 2, health: 9, type: 'unit', keywords: [], effectText: '', rarityColor: '#fff', factionColor: '#fff', effect: null, mappings: [], factionId: 1, factionName: null, subtype: null, ...x } as unknown as TutCard }
const unit = (c: TutCard, x: object = {}) => ({ uid: c.uid, card: c, atk: c.attack ?? 0, hp: c.health, maxHp: c.health, shield: false, stealth: false, statuses: {}, summonedOnTurn: -5, attacksUsed: 0, isChampion: false, phase: 0, abilityUsed: false, ...x }) as unknown as BoardUnit
function start(champ: string, i: number) {
  const g = createGame(Array.from({ length: 30 }, () => card()), Array.from({ length: 30 }, () => card()), 'you', { format: 'classic' })
  const skills = [0, 1, 2].map((k) => PLAN(1)[champ].phases[2].skills[k] ?? { name: '', mappings: [] })
  g.you.gold = 1000
  g.you.units = [unit(card({ type: 'champion', health: 12, attack: null, gameplay: { championSkillConfig: { skills } } }), { isChampion: true, phase: 3, hp: 5 }), unit(card()), unit(card()), null, null]
  g.ai.units = [unit(card()), unit(card({ attack: 4 })), null, null, null]
  const ref = (s: 'you' | 'ai', k: number) => ({ kind: 'unit', side: s, uid: g[s].units[k]!.uid }) as TargetRef
  return { g, ref, use: (targets?: TargetRef[]) => useChampionAbility(g, 'you', i, { targets }) }
}

it('Galdrianas: +♥ savam, žala ir nutildymas tik priešui', () => {
  const { g, ref, use } = start('galdrianas', 0)
  expect(use([ref('you', 1), ref('ai', 1)]).ok).toBe(true)
  expect(g.you.units[1]!.maxHp).toBe(11); expect(g.you.units[1]!.statuses.silenced).toBeUndefined()
  expect(g.ai.units[1]!.hp).toBe(6); expect(g.ai.units[1]!.statuses.silenced).toBeDefined()
})
it('Juodasmakris: 10 šūvių paskirstomi, tas pats taikinys gali kartotis', () => {
  const { g, ref, use } = start('juodasmakris', 2)
  expect(use([...Array(7).fill(ref('ai', 0)), ...Array(3).fill(ref('ai', 1))]).ok).toBe(true)
  expect([g.ai.units[0]!.hp, g.ai.units[1]!.hp, g.you.gold]).toEqual([2, 6, 600])
})
it('Golemas: gynyba galioja iki kito savo ėjimo pradžios', () => {
  const { g, ref, use } = start('golemas', 1)
  use(); const ch = () => g.you.units[0]!
  expect([ch().shield, ch().card.keywords.includes('taunt')]).toEqual([true, true])
  endTurn(g); expect(attack(g, 'ai', g.ai.units[1]!.uid, ref('you', 0)).ok).toBe(true)
  expect([g.ai.units[1]!.hp, ch().hp]).toEqual([7, 5])   // atsikirto 2, žalą sugėrė skydas
  endTurn(g); beginTurn(g)
  expect([ch().card.keywords.includes('taunt'), ch().guardAtk]).toEqual([false, undefined])
})
it('Golemas: sunaikina po vieną ir atsistato po 3', () => {
  const { g, ref, use } = start('golemas', 2)
  expect(use([ref('you', 1), ref('ai', 1)]).ok).toBe(true)
  expect([g.you.units[1], g.ai.units[1], g.you.units[0]!.hp]).toEqual([null, null, 11])
})
it('Zertahul’as: meta rankos kortas, ne kaladės', () => {
  const { g, use } = start('zertahulas', 2)
  const hand = g.ai.hand.length, deck = g.ai.deck.length
  use(); expect(g.ai.hand.length).toBe(hand - 2); expect(g.ai.deck.length).toBeGreaterThanOrEqual(deck)
})
