// 938: čempiono monetos gebėjimas su pasirinktu taikiniu (Skrag'as) – UI turi paklausti taikinio PRIEŠ metimą.
import { expect, it } from 'vitest'
import { mappingNeedsSelection } from '@/lib/game/effectEngine'
import type { EffectMapping } from '@/lib/game/types'

const dmg = { effect: 'damage', value: 2, target: 'enemyUnit', trigger: 'onChampionSkill', requiresSelection: true } as EffectMapping
const coin = (x: Partial<EffectMapping>) => ({ effect: 'coinFlip', value: 1, target: 'enemyUnit', trigger: 'onChampionSkill', requiresSelection: true, ...x }) as EffectMapping

it('monetos gebėjimas renkasi taikinį tik kai jo reikia šakai', () => {
  expect(mappingNeedsSelection(coin({ coinGreen: [dmg] }))).toBe(true)
  expect(mappingNeedsSelection(coin({ coinGreen: [{ ...dmg, target: 'allEnemyUnits' }] }))).toBe(false)
  expect(mappingNeedsSelection(coin({}))).toBe(false)
  expect(mappingNeedsSelection(coin({ trigger: 'onSummon', coinGreen: [{ ...dmg, trigger: 'onSummon' }] }))).toBe(false)
})
