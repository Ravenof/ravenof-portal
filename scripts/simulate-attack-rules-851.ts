// ── 851: atakos efektų taisyklės ─────────────────────────────────────────────
// Paleidimas: node --experimental-strip-types --import ./scripts/alias-loader.mjs scripts/simulate-attack-rules-851.ts
//  A–C. „Atakuodamas apsvaigina / užnuodija…" – TIK atakuotam taikiniui; puolant čempioną ar žaidėją – niekam.
//  D.   Rizikūnas Zoics'as: moneta puolant – žalia ×2; raudona pusė žalos taikiniui, likusi pačiam.
//  E.   Krakeno čiuptuvas: +1/+1, kai priešo padarą sunaikina SAVAS „Krakenas" (ne pats čiuptuvas).
import { createGame, beginTurn, attack, P, setSceneGatesEnabled, type TutCard, type GameState } from '../src/lib/tutorial/engine'
import type { EffectMapping } from '../src/lib/game/types'

let pass = 0, fail = 0
const check = (name: string, cond: boolean, extra = '') => { if (cond) { pass++; console.log('  ✓', name) } else { fail++; console.log('  ✗ FAIL:', name, extra) } }
const ZMK0 = [{ id: 'z', name: '+0', description: null, value: '+0' as const, count: 20, mode: 'auto' as const, image_url: null, active: true, sort_order: 1 }]
function mkCard(over: Partial<TutCard> & { name: string }): TutCard {
  return { id: over.name, uid: over.name, image: null, gold: 0, attack: 1, health: 3, type: 'unit', keywords: [], effectText: '', rarityColor: '#fff', factionColor: '#fff', effect: null, mappings: [], ...over } as TutCard
}
const filler = (n: number, tag = 'F') => Array.from({ length: n }, (_, i) => mkCard({ name: `${tag}${i}`, uid: `${tag}${i}` }))
function freshGame(): GameState { const g = createGame(filler(30, 'X'), filler(30, 'A'), 'you', { zmkDefs: ZMK0 }); beginTurn(g); g.reactionGates = null; return g }
const mkUnit = (c: TutCard, hp = 9, champ = false) => ({ uid: c.uid, card: c, atk: c.attack ?? 1, hp, maxHp: hp, shield: false, stealth: false, statuses: {} as Record<string, unknown>, summonedOnTurn: -1, attacksUsed: 0, isChampion: champ, phase: 0, abilityUsed: false })
const unit = (g: GameState, s: 'you' | 'ai', uid: string) => P(g, s).units.find((u) => u?.uid === uid)
const anyStatus = (g: GameState, s: 'you' | 'ai', st: string) => P(g, s).units.some((u) => !!u && !!(u.statuses as Record<string, unknown>)[st])
setSceneGatesEnabled(false)
const REP = 30
const M = (m: Partial<EffectMapping>) => m as EffectMapping

console.log('\n── A. onAttack stun su allowRandomTarget (be „kovos taikinio" varnelės) → VISADA atakuotam ──')
{
  let ok = 0
  for (let r = 0; r < REP; r++) {
    const g = freshGame()
    P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Svaigintojas', uid: 's1', attack: 1, mappings: [M({ trigger: 'onAttack', effect: 'stun', target: 'enemyUnit', allowRandomTarget: true, requiresSelection: false })] })) as never
    P(g, 'ai').units[0] = mkUnit(mkCard({ name: 'A', uid: 'a1', attack: 0 })) as never
    P(g, 'ai').units[1] = mkUnit(mkCard({ name: 'B', uid: 'b1', attack: 0 })) as never
    P(g, 'ai').units[2] = mkUnit(mkCard({ name: 'C', uid: 'c1', attack: 0 })) as never
    attack(g, 'you', 's1', { kind: 'unit', side: 'ai', uid: 'b1' })
    if (unit(g, 'ai', 'b1')?.statuses.stunned && !unit(g, 'ai', 'a1')?.statuses.stunned && !unit(g, 'ai', 'c1')?.statuses.stunned) ok++
  }
  check(`stun visada ant atakuoto B (${ok}/${REP})`, ok === REP)
}

console.log('\n── B. Puolamas ŽAIDĖJAS → niekas neapsvaiginamas / neužnuodijamas ──')
for (const [label, m] of [
  ['stun + useAttackTarget', M({ trigger: 'onAttack', effect: 'stun', target: 'enemyUnit', useAttackTarget: true, requiresSelection: false })],
  ['stun + useAttackTarget + allowRandomTarget', M({ trigger: 'onAttack', effect: 'stun', target: 'enemyUnit', useAttackTarget: true, allowRandomTarget: true })],
  ['poison be žymų', M({ trigger: 'onAttack', effect: 'poison', target: 'enemyUnit', requiresSelection: false })],
  ['freeze + targetSelect', M({ trigger: 'onAttack', effect: 'freeze', target: 'enemyUnit', targetSelect: 'highestAtk' as never })],
] as [string, EffectMapping][]) {
  let ok = 0
  for (let r = 0; r < REP; r++) {
    const g = freshGame()
    P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Puolikas', uid: 's1', attack: 1, mappings: [m] })) as never
    P(g, 'ai').units[0] = mkUnit(mkCard({ name: 'A', uid: 'a1', attack: 0 })) as never
    P(g, 'ai').units[1] = mkUnit(mkCard({ name: 'B', uid: 'b1', attack: 0 })) as never
    const hp0 = P(g, 'ai').hp
    attack(g, 'you', 's1', { kind: 'player', side: 'ai' })
    if (!anyStatus(g, 'ai', 'stunned') && !anyStatus(g, 'ai', 'poisoned') && !anyStatus(g, 'ai', 'frozen') && P(g, 'ai').hp === hp0 - 1) ok++
  }
  check(`${label}: būsenų nėra, žaidėjas gavo žalą (${ok}/${REP})`, ok === REP)
}

console.log('\n── C. Puolamas ČEMPIONAS → kiti padarai nepaliečiami ──')
{
  let ok = 0
  for (let r = 0; r < REP; r++) {
    const g = freshGame()
    P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Svaigintojas', uid: 's1', attack: 1, mappings: [M({ trigger: 'onAttack', effect: 'stun', target: 'enemyUnit', useAttackTarget: true, allowRandomTarget: true })] })) as never
    P(g, 'ai').units[0] = mkUnit(mkCard({ name: 'Cempionas', uid: 'ch1', attack: 0, type: 'champion' as never }), 20, true) as never
    P(g, 'ai').units[1] = mkUnit(mkCard({ name: 'B', uid: 'b1', attack: 0 })) as never
    P(g, 'ai').units[2] = mkUnit(mkCard({ name: 'C', uid: 'c1', attack: 0 })) as never
    attack(g, 'you', 's1', { kind: 'unit', side: 'ai', uid: 'ch1' })
    if (!unit(g, 'ai', 'b1')?.statuses.stunned && !unit(g, 'ai', 'c1')?.statuses.stunned) ok++
  }
  check(`kiti padarai neapsvaiginti (${ok}/${REP})`, ok === REP)
}

console.log('\n── D. Rizikūnas Zoics\'as: moneta puolant ──')
const ZOICAS = M({ trigger: 'onAttack', effect: 'coinFlip', target: 'self',
  coinGreen: [M({ trigger: 'onAttack', effect: 'attackDamageMod', target: 'self', attackMult: 2 })],
  coinRed: [M({ trigger: 'onAttack', effect: 'attackDamageMod', target: 'self', attackMult: 0.5, attackSplitSelf: true })] })
for (const atk of [4, 3, 1]) {
  let green = 0, red = 0, bad = 0
  for (let r = 0; r < 80; r++) {
    const g = freshGame()
    P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Zoicas', uid: 'z1', attack: atk, mappings: [ZOICAS] }), 20) as never
    P(g, 'ai').units[0] = mkUnit(mkCard({ name: 'A', uid: 'a1', attack: 0 }), 20) as never
    attack(g, 'you', 'z1', { kind: 'unit', side: 'ai', uid: 'a1' })
    const dT = 20 - unit(g, 'ai', 'a1')!.hp, dS = 20 - unit(g, 'you', 'z1')!.hp
    if (dT === atk * 2 && dS === 0) green++
    else if (dT === Math.ceil(atk / 2) && dS === atk - Math.ceil(atk / 2)) red++
    else bad++
  }
  check(`ATK ${atk} į padarą: žalia ×2 (${green}), raudona ${Math.ceil(atk / 2)}+${atk - Math.ceil(atk / 2)} sau (${red}), kitokių ${bad}`, bad === 0 && green > 0 && red > 0)
}
{
  let green = 0, red = 0, bad = 0
  for (let r = 0; r < 80; r++) {
    const g = freshGame()
    P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Zoicas', uid: 'z1', attack: 4, mappings: [ZOICAS] }), 20) as never
    const hp0 = P(g, 'ai').hp
    attack(g, 'you', 'z1', { kind: 'player', side: 'ai' })
    const dT = hp0 - P(g, 'ai').hp, dS = 20 - unit(g, 'you', 'z1')!.hp
    if (dT === 8 && dS === 0) green++; else if (dT === 2 && dS === 2) red++; else bad++
  }
  check(`ATK 4 į žaidėją: žalia 8 (${green}), raudona 2+2 sau (${red}), kitokių ${bad}`, bad === 0 && green > 0 && red > 0)
}
{
  // raudona, kai pačiam lieka per mažai gyvybių → žūsta nuo savo pusės; kita ataka be monetos – įprasta žala
  let died = 0, redSeen = 0
  for (let r = 0; r < 80; r++) {
    const g = freshGame()
    P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Zoicas', uid: 'z1', attack: 4, mappings: [ZOICAS] }), 2) as never
    P(g, 'ai').units[0] = mkUnit(mkCard({ name: 'A', uid: 'a1', attack: 0 }), 20) as never
    attack(g, 'you', 'z1', { kind: 'unit', side: 'ai', uid: 'a1' })
    if (unit(g, 'ai', 'a1')!.hp === 18) { redSeen++; if (!unit(g, 'you', 'z1')) died++ }
  }
  check(`raudona su 2 HP: Zoicas žūsta nuo savo pusės (${died}/${redSeen})`, redSeen > 0 && died === redSeen)
}
{
  const g = freshGame()
  P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Paprastas', uid: 'n1', attack: 3 }), 9) as never
  P(g, 'ai').units[0] = mkUnit(mkCard({ name: 'A', uid: 'a1', attack: 0 }), 20) as never
  attack(g, 'you', 'n1', { kind: 'unit', side: 'ai', uid: 'a1' })
  check('padaras be monetos: įprasta žala (daugiklis „neprilimpa")', unit(g, 'ai', 'a1')!.hp === 17 && unit(g, 'you', 'n1')!.hp === 9)
}

console.log('\n── E. Krakeno čiuptuvas: +1/+1, kai žudo SAVAS Krakenas ──')
const TENT: EffectMapping[] = [
  M({ trigger: 'onAnyDeath', triggerSide: 'enemy', triggerKillerName: 'Krakenas', effect: 'buffAttack', target: 'selfUnit', value: 1 }),
  M({ trigger: 'onAnyDeath', triggerSide: 'enemy', triggerKillerName: 'Krakenas', effect: 'buffHealth', target: 'selfUnit', value: 1 }),
]
{
  const g = freshGame()
  P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Krakenas', uid: 'k1', attack: 5 }), 9) as never
  P(g, 'you').units[1] = mkUnit(mkCard({ name: 'Krakeno čiuptuvas', uid: 't1', attack: 1, mappings: TENT }), 2) as never
  P(g, 'you').units[2] = mkUnit(mkCard({ name: 'Krakeno čiuptuvas', uid: 't2', attack: 1, mappings: TENT }), 2) as never
  P(g, 'ai').units[0] = mkUnit(mkCard({ name: 'Auka', uid: 'v1', attack: 0 }), 3) as never
  attack(g, 'you', 'k1', { kind: 'unit', side: 'ai', uid: 'v1' })
  const t1 = unit(g, 'you', 't1')!, t2 = unit(g, 'you', 't2')!
  check('Krakenas sunaikino → abu čiuptuvai 2/3', !unit(g, 'ai', 'v1') && t1.atk === 2 && t1.hp === 3 && t2.atk === 2 && t2.hp === 3, `t1=${t1.atk}/${t1.hp} t2=${t2.atk}/${t2.hp}`)
}
{
  const g = freshGame()
  P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Krakenas', uid: 'k1', attack: 5 }), 9) as never
  P(g, 'you').units[1] = mkUnit(mkCard({ name: 'Krakeno čiuptuvas', uid: 't1', attack: 3, mappings: TENT }), 2) as never
  P(g, 'ai').units[0] = mkUnit(mkCard({ name: 'Auka', uid: 'v1', attack: 0 }), 3) as never
  attack(g, 'you', 't1', { kind: 'unit', side: 'ai', uid: 'v1' })
  const t1 = unit(g, 'you', 't1')!
  check('pats čiuptuvas sunaikino → NEAUGA', !unit(g, 'ai', 'v1') && t1.atk === 3 && t1.hp === 2, `t1=${t1.atk}/${t1.hp}`)
}
{
  const g = freshGame()
  P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Kitas', uid: 'o1', attack: 5 }), 9) as never
  P(g, 'you').units[1] = mkUnit(mkCard({ name: 'Krakeno čiuptuvas', uid: 't1', attack: 1, mappings: TENT }), 2) as never
  P(g, 'ai').units[0] = mkUnit(mkCard({ name: 'Auka', uid: 'v1', attack: 0 }), 3) as never
  attack(g, 'you', 'o1', { kind: 'unit', side: 'ai', uid: 'v1' })
  const t1 = unit(g, 'you', 't1')!
  check('kitas savas padaras sunaikino → NEAUGA', t1.atk === 1 && t1.hp === 2, `t1=${t1.atk}/${t1.hp}`)
}
{
  const g = freshGame()
  P(g, 'you').units[0] = mkUnit(mkCard({ name: 'Krakeno čiuptuvas', uid: 't1', attack: 1, mappings: TENT }), 2) as never
  P(g, 'you').units[1] = mkUnit(mkCard({ name: 'Auka', uid: 'v1', attack: 0 }), 1) as never
  P(g, 'ai').units[0] = mkUnit(mkCard({ name: 'Krakenas', uid: 'ek', attack: 5 }), 9) as never
  g.active = 'ai'
  attack(g, 'ai', 'ek', { kind: 'unit', side: 'you', uid: 'v1' })
  const t1 = unit(g, 'you', 't1')!
  check('PRIEŠO Krakenas sunaikino mano padarą → mano čiuptuvas NEAUGA', t1.atk === 1 && t1.hp === 2, `t1=${t1.atk}/${t1.hp}`)
}

console.log(`\n${fail === 0 ? '✓ VISKAS GERAI' : '✗ YRA KLAIDŲ'} — ${pass} pavyko, ${fail} nepavyko`)
process.exit(fail === 0 ? 0 : 1)
