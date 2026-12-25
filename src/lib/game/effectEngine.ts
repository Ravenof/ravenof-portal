// ── Effect engine ─────────────────────────────────────────────────────────────
// Vykdo admin sumapintus EffectMapping'us. Žaidimo būsenos primityvus gauna
// per GameApi (dependency injection iš engine.ts) – jokių ciklinių importų.
// Nežinomi / nesumapinti efektai praleidžiami su warning log'u (necrashina).

import { AOE_FX_DEFAULT } from './fxCatalog'
import { rng } from '@/lib/game/rng'
import type { EffectMapping, EffectType, ZmkValue } from './types'
import { EFFECT_TYPES } from './types'
import { resolveTargets, resolveMappingTargets, autoPickTarget, isMultiTarget, evalCondition, metric, pickBySelect, pickNBySelect, autoPickN, applyTargetFilters, type ResolvedTarget } from './targetResolver'
import type { GameState, Side, BoardUnit, BoardArtifact, TutCard, TutStatus, GameEvent } from '@/lib/tutorial/engine'
import { t as tGlobal } from '@/lib/i18n/core'

export type GameApi = {
  dealToUnit(g: GameState, target: BoardUnit, owner: Side, base: number, actor: Side, useZmk?: boolean, overflow?: boolean): void
  dealToPlayer(g: GameState, target: Side, base: number, actor: Side, useZmk?: boolean): void
  dealToArtifact(g: GameState, target: BoardArtifact, owner: Side, base: number, actor: Side): void
  healUnit(g: GameState, owner: Side, u: BoardUnit, n: number): void
  healPlayer(g: GameState, s: Side, n: number): void
  buffPlayerHp(g: GameState, s: Side, n: number): void
  destroyActiveField(g: GameState, caster: Side, srcName: string): void
  drawCards(g: GameState, s: Side, n: number): void
  drawAdvanced(g: GameState, s: Side, opts: { count: number; fromGraveyard?: boolean; cardType?: string; keep?: number }): void
  reviveCards(g: GameState, s: Side, cards: TutCard[], stats?: { atk?: number; hp?: number }): void
  reviveChoose(g: GameState, s: Side, cards: TutCard[], count: number): void
  discardCards(g: GameState, s: Side, n: number, chooser?: 'caster' | 'opponent' | 'random'): void
  discardHandAndDraw(g: GameState, s: Side): void
  /** Atstato atakas pusės padarams, kurie šį ėjimą jau puolė; grąžina paveiktų skaičių. */
  refreshAttacks(g: GameState, s: Side): number
  /** (851) Šios atakos žalos daugiklis puolančiam padarui (vykdoma iš onAttack efekto, prieš smūgį). */
  setAttackMod(g: GameState, s: Side, uid: string | undefined, mult: number, splitSelf: boolean, srcName: string): void
  killUnit(g: GameState, owner: Side, u: BoardUnit): void
  destroyArtifact(g: GameState, owner: Side, uid: string): void
  applyStatus(g: GameState, owner: Side, u: BoardUnit, st: TutStatus): void
  buffUnit(g: GameState, owner: Side, u: BoardUnit, atk: number, hp: number, duration?: 'permanent' | 'endOfTurn' | 'untilNextTurn' | 'thisAttack'): void
  gainGold(g: GameState, s: Side, n: number, srcName: string): void
  loseGold(g: GameState, s: Side, n: number, srcName: string): void
  scheduleGoldPenalty(g: GameState, s: Side, n: number, srcName: string): void
  scheduleGoldBonus(g: GameState, s: Side, n: number, srcName: string): void
  setZmkRemap(g: GameState, s: Side, from: ZmkValue, to: ZmkValue, srcName: string): void
  /** Praneša apie ĮGYTĄ būseną/raktažodį (onAnyStatus trigeriui). */
  notifyStatusGained(g: GameState, side: Side, status: string, uid: string, name: string): void
  arrangeDeckTop(g: GameState, caster: Side, victim: Side, n: number): void
  counterCurrentSpell(g: GameState, srcName: string): void
  returnUnitToHand(g: GameState, owner: Side, u: BoardUnit): void
  summonFromZone(g: GameState, s: Side, zone: 'hand' | 'deck' | 'discard', opts?: { costMax?: number; subtype?: string; factionId?: number; count?: number }): void
  activateCurses(g: GameState, target: Side, count: number, srcName: string, depth: number): void
  drawZmkVisual(g: GameState, s: Side): void
  removeZmkCard(g: GameState, s: Side, value: string, count: number): void
  setSpellDiscount(g: GameState, s: Side, n: number): void
  setTurnCostDiscount(g: GameState, s: Side, amount: number, floor: number): void
  addCardCostMod(g: GameState, s: Side, delta: number, cardType: string | null): void
  buffSpellDamage(g: GameState, s: Side, n: number): void
  tutorToHand(g: GameState, s: Side, opts: { zone?: 'deck' | 'discard' | 'both'; spellType?: string; cardType?: string; choose?: boolean }): void
  chooseEffect(g: GameState, caster: Side, sourceName: string, branches: EffectMapping[][], labels: string[], chooser?: Side): void
  millDeck(g: GameState, s: Side, n: number): void
  returnGraveyardToDeck(g: GameState, s: Side, n: number, opts?: { cardType?: string; choose?: boolean }): void
  peekDiscard(g: GameState, victim: Side, peekCount: number, choose: number, caster: Side): void
  revealDeck(g: GameState, whoseDeck: Side, count: number, caster: Side): void
  summonAdvanced(g: GameState, s: Side, opts: { zones?: ('hand' | 'deck' | 'discard')[]; costMin?: number; costMax?: number; subtype?: string; factionId?: number; count?: number; choose?: boolean; names?: string }): void
  copyEffectFromGraveyard(g: GameState, s: Side, sourceUid: string | undefined, sourceName: string, fromSide: 'own' | 'enemy' | 'any'): void
  castEffectFromGraveyard(g: GameState, s: Side, sourceUid: string | undefined, sourceName: string, fromSide: 'own' | 'enemy' | 'any', filter?: 'battlecry' | 'lastwish'): void
  activateGraveyardLastwish(g: GameState, s: Side, sourceUid: string | undefined, sourceName: string, fromSide: 'own' | 'enemy' | 'any', repeatOnDeath: boolean, activateNow?: boolean): void
  takeControlUnit(g: GameState, newOwner: Side, owner: Side, u: BoardUnit, duration: 'permanent' | 'endOfTurn' | 'untilNextTurn', srcName: string): void
  forceCurseActivation(g: GameState, victim: Side, count: number, srcName: string): void
  effectiveAtk(g: GameState, u: BoardUnit): number
  log(g: GameState, e: GameEvent): void
}

export type ApplyCtx = {
  sourceName: string
  sourceUid?: string
  chosenTarget?: ResolvedTarget
  chosenTargets?: ResolvedTarget[]   // rankinis kelių taikinių parinkimas (1/N)
  /** KOVOS KANONAS (onAttack / onAttacked / onAfterAttack): kovos taikinys — atakuotas
   *  padaras (puolėjo mapping'ams) arba atakuotojas (gynėjo). VIENO taikinio efektas be
   *  rankinio pasirinkimo, targetSelect ir allowRandomTarget pirmiausia taikomas JAM, jei
   *  jis priklauso mapping'o taikinių aibei po filtrų — kitaip auto-pick. Anksčiau be
   *  `useAttackTarget`+`requiresSelection` taikinys būdavo parenkamas atsitiktinai
   *  („atakuoju, o nuodai/stun krenta kitam padarui"). */
  combatTarget?: ResolvedTarget
  depth: number          // rekursijos apsauga follow-up trigger'iams
  chainDamage?: number       // #3: padaryta žala ankstesniame grandinės efekte
  chainDestroyedHp?: number  // #4: sunaikintų taikinių HP suma ankstesniame efekte
  chainDestroyedCards?: TutCard[]  // #1: ankstesniame efekte sunaikintos kortos (prikėlimui)
  allMappings?: EffectMapping[]  // pilnas šaltinio kortos mapping sąrašas (onDestroy „kill kreditui")
  /** Reakcijos kontekstas: TIKSLI korta (runtime instancija), kurios veiksmas suaktyvino reakciją.
   *  Naudojamas tik su `m.useTriggerSource`. Saugom nuorodą (uid), o ne kortos vardą/definiciją —
   *  lentoje gali būti kelios tos pačios kortos kopijos. */
  triggerSource?: ResolvedTarget
  /** Reakciją suaktyvinusios kortos vardas (mūšio žurnalui). */
  triggerSourceName?: string
}

// onDestroy kreditas: kol vykdomas šaltinio efektas, jo sukeltos žūtys kredituojamos jam.
// killUnit (engine) pabaigoje iššauna kredituoto šaltinio onDestroy mapping'us.
export type KillCredit = { side: Side; uid?: string; name: string; mappings: EffectMapping[]; depth: number }

// ── Reakcijos taikinių fiksavimas (grandinės animacijai) ────────────────────
// Kol vykdomi reakcijos mapping'ai, čia surenkami REALIAI paveikti taikiniai
// (padarai, artefaktai, žaidėjo avataras) – UI kiekvienam nupiešia atskirą grandinę.
//
// SVARBU: renkami TIK tos pačios kortos (reakcijos) taikiniai. Langas yra globalus
// ir lieka atviras visą rezoliuciją, tad be šio filtro į jį patektų ir efektai,
// kuriuos sukelia KITOS kortos: reakcija nužudo priešo padarą → suveikia jo
// Paskutinis noras → jo taikinys (pvz. TAVO padaras) gaudavo antrą grandinę,
// nors reakcija į jį nesitaikė (commit588).
let targetCapture: ResolvedTarget[] | null = null
let targetCaptureOwner: string | undefined
export function beginTargetCapture(sourceUid?: string) {
  targetCapture = []
  targetCaptureOwner = sourceUid
}
export function endTargetCapture(): ResolvedTarget[] {
  const out = targetCapture ?? []
  targetCapture = null
  targetCaptureOwner = undefined
  return out
}
function noteTargets(list: ResolvedTarget[], sourceUid?: string) {
  if (!targetCapture) return
  // `then` / `coinFlip` / `chooseEffect` šakos paveldi tą patį sourceUid, tad
  // lieka įtrauktos; svetimų kortų kaskados – ne.
  if (targetCaptureOwner !== undefined && sourceUid !== targetCaptureOwner) return
  for (const t of list) {
    if (t.kind === 'field') continue
    const key = t.kind + ':' + ('side' in t ? t.side : '') + ':' + ('uid' in t ? t.uid : '')
    if (!targetCapture.some((x) => x.kind + ':' + ('side' in x ? x.side : '') + ':' + ('uid' in x ? x.uid : '') === key)) {
      targetCapture.push(t)
    }
  }
}

const MAX_DEPTH = 4
// Globali kaskados riba: apsaugo nuo begalinės rekursijos, kai trigger'iai (pvz.
// onDeath/onAnyDeath) iškviečiami su depth=0 (debuff→mirtis→deathrattle→debuff…).
const MAX_CASCADE = 200

const HARM_EFFECTS: EffectType[] = ['damage', 'destroy', 'silence', 'freeze', 'stun', 'poison', 'burn', 'debuffAttack', 'debuffHealth', 'discard', 'loseGold', 'loseGoldNextTurn', 'moveToGraveyard', 'takeControl', 'discardHandAndDraw', 'arrangeEnemyDeckTop']

// Efektai, kuriems NIEKADA nereikia rankinio taikinio (sužaidžiami iškart, be pasirinkimo).
const NO_SELECT_EFFECTS = new Set<EffectType>([
  'drawCards', 'drawUntilHand', 'gainGold', 'loseGold', 'discard', 'triggerCurse', 'triggerZmk', 'removeZmkCard',
  'mill', 'returnGraveyardToDeck', 'peekDiscard', 'revealOwnDeck', 'revealEnemyDeck',
  'selfToEnemyHand', 'selfToOwnHand', 'selfToOwnDeck', 'resurrectSelf', 'summonAdvanced', 'summonFromHand', 'summonFromDeck',
  'summonFromGraveyard', 'revive', 'chooseEffect', 'tutorToHand', 'spellDiscount', 'cardCostMod', 'buffSpellDamage',
  'coinFlip', 'loseGoldNextTurn', 'gainGoldNextTurn', 'remapZmkValue', 'discardHandAndDraw',
  'arrangeEnemyDeckTop', 'copyEffectFromGraveyard', 'castEffectFromGraveyard', 'forceCurseActivation',
  'activateLastwishFromGraveyard', 'turnCostDiscount', 'refreshAttacks', 'attackDamageMod',
])

/** 851: būsenos, kurias „atakuodamas“ padaras uždeda TIK atakuotam taikiniui (žr. applyMapping, combatBound). */
const COMBAT_STATUS_EFFECTS: EffectType[] = ['stun', 'poison', 'freeze', 'burn', 'silence']

export function effectIntent(e: EffectType): 'harm' | 'help' {
  return HARM_EFFECTS.includes(e) ? 'harm' : 'help'
}

/** Ar mapping'ui reikia žaidėjo pasirinkti taikinį UI'juje? */
export function mappingNeedsSelection(m: EffectMapping): boolean {
  if (m.useTriggerSource) return false  // reakcijos taikinys nustatytas automatiškai (trigerio šaltinis)
  if (m.chooseAlt && m.chooseAlt.length > 0) return false  // ARBA: pirmiau pop-up pasirinkimas, taikiniai auto
  if (m.target === 'castSpell' || (m.targetTypes?.includes('castSpell') ?? false)) return false
  // „Prikelti sunaikintą taikinį" – taikinys jau žinomas (ką tik sunaikinta korta), renkamasi nėra ko
  if (m.reviveDestroyedTarget && (m.effect === 'revive' || m.effect === 'summonFromGraveyard')) return false
  // ── Pirma: atvejai, kuriuose RENKTIS NĖRA KO. Eina PRIEŠ aiškų „Žaidėjas
  //    renkasi", nes senose kortose užsilikęs `requiresSelection: true` kitaip
  //    priverstų UI prašyti taikinio ten, kur jo iš principo nėra.
  //    a) efektas neturi lentos taikinio: veikia žaidėją, kaladę, ranką, pačią
  //       kortą arba pats renkasi kortą atskiru langu (iškvietimai – summonChoose)
  if (NO_SELECT_EFFECTS.has(m.effect)) return false
  //    b) taikinio TIPAS jau reiškia „visi" (AoE): visi priešo padarai ir pan.
  if (isMultiTarget(m.target)) return false
  // ── Tik dabar aiškus admino pasirinkimas nusveria likusius nutylėjimus
  //    (pvz. `heal`/`buffAttack`, kurie pagal nutylėjimą parenkami automatiškai).
  if (m.requiresSelection === true) return true
  if (m.targetTypes && m.targetTypes.length > 0) return !m.applyToAllTypes && m.requiresSelection !== false
  if (m.requiresSelection === false) return false
  // default: pavieniai harm efektai į priešo/bet kuriuos taikinius – renkamasi
  return effectIntent(m.effect) === 'harm' && ['enemyUnit', 'anyUnit', 'anyPlayer', 'enemyArtifact', 'anyArtifact', 'anyChampion', 'enemyChampion'].includes(m.target)
}

/** Ar reakcijos trigerio šaltinis vis dar egzistuoja (nepakeitė zonos / nežuvo). */
export function triggerSourceStillValid(g: GameState, t: ResolvedTarget): boolean {
  if (t.kind === 'player') return true
  if (t.kind === 'field') return false
  const p = t.side === 'you' ? g.you : g.ai
  if (t.kind === 'unit') return p.units.some((x) => x?.uid === t.uid)
  if (t.kind === 'artifact') return p.artifacts.some((x) => x?.uid === t.uid)
  return false
}

function findUnit(g: GameState, t: ResolvedTarget): { u: BoardUnit; owner: Side } | null {
  if (t.kind !== 'unit') return null
  const p = t.side === 'you' ? g.you : g.ai
  const u = p.units.find((x) => x?.uid === t.uid)
  return u ? { u, owner: t.side } : null
}

/**
 * Pritaiko vieną EffectMapping. Grąžina true jei efektas įvyko.
 * Nežinomas efektas → warning log, false (žaidimas tęsiasi).
 */
export function applyMapping(api: GameApi, g: GameState, caster: Side, m: EffectMapping, ctx: ApplyCtx): boolean {
  if (ctx.depth > MAX_DEPTH) {
    api.log(g, { t: 'blocked', side: caster, key: 'battleLog.chainTooDeep', params: { src: ctx.sourceName } })
    return false
  }
  // Globali kaskados apsauga (depth=0 reset'ai per killUnit→onDeath neapsaugo nuo ciklų).
  const gg = g as unknown as { __fxCascade?: number; __fxProjectile?: string; __fxImpact?: string }
  if ((gg.__fxCascade ?? 0) > MAX_CASCADE) {
    api.log(g, { t: 'blocked', side: caster, key: 'battleLog.chainTooLong', params: { src: ctx.sourceName } })
    return false
  }
  gg.__fxCascade = (gg.__fxCascade ?? 0) + 1
  // Elemento perdavimas FX'ui: žalos log'ai per šį efektą gaus m.projectile (battlecry/čempionas/burtas).
  const prevProj = gg.__fxProjectile
  if (m.projectile && m.projectile !== 'none') gg.__fxProjectile = m.projectile
  const prevImp = gg.__fxImpact
  gg.__fxImpact = m.fxImpact ?? undefined
  // onDestroy kreditas: jei šaltinio korta turi onDestroy mapping'ų, jos efektų sukeltos
  // žūtys (dealToUnit/killUnit viduje) kredituojamos šiam šaltiniui (žr. engine killUnit).
  const gk = g as unknown as { __killCredit?: KillCredit }
  const prevKc = gk.__killCredit
  if (m.trigger !== 'onDestroy' && ctx.allMappings?.some((x) => x.trigger === 'onDestroy')) {
    gk.__killCredit = { side: caster, uid: ctx.sourceUid, name: ctx.sourceName, mappings: ctx.allMappings, depth: ctx.depth }
  }
  try {
    return applyMappingInner(api, g, caster, m, ctx)
  } finally {
    gg.__fxCascade = (gg.__fxCascade ?? 1) - 1
    gg.__fxProjectile = prevProj
    gg.__fxImpact = prevImp
    gk.__killCredit = prevKc
  }
}

function applyMappingInner(api: GameApi, g: GameState, caster: Side, m: EffectMapping, ctx: ApplyCtx): boolean {
  // Sąlyga: jei netenkinama – mapping praleidžiamas. Anksčiau tai vyko TYLIAI ir
  // admin negalėdavo suprasti, kodėl efektas neįvyko (game-feel fazė 0).
  // Dabar paliekamas žurnalo įrašas su realia metrikos reikšme.
  if (m.condition && !evalCondition(g, caster, m.condition)) {
    api.log(g, {
      t: 'blocked', side: caster, key: 'battleLog.conditionSkipped',
      params: {
        src: ctx.sourceName,
        metric: `$t:battleLog.metric.${m.condition.source}`,
        op: `$t:battleLog.op.${m.condition.op}`,
        need: m.condition.value,
        actual: metric(g, caster, m.condition.source),
      },
    })
    return false
  }

  // ARBA (chooseAlt): žaidėjas pop-up'e renkasi tarp PAGRINDINIO efekto ir alternatyvų.
  // Kiekvienas variantas – pilnas mapping (su savo then/fallback); vykdomas pasirinktasis.
  if (m.chooseAlt && m.chooseAlt.length > 0) {
    const lbl = (x: EffectMapping) => x.note || (EFFECT_TYPES.find((e) => e.value === x.effect)?.label ?? x.effect)
    const branches: EffectMapping[][] = [[{ ...m, chooseAlt: undefined }], ...m.chooseAlt.map((a) => [{ ...a, chooseAlt: undefined }])]
    const labels = [lbl(m), ...m.chooseAlt.map(lbl)]
    const chooser: Side = m.chooseBy === 'opponent' ? (caster === 'you' ? 'ai' : 'you') : caster
    api.chooseEffect(g, caster, ctx.sourceName, branches, labels, chooser)
    return true
  }

  // Taikinys „dabar žaidžiamas burtas" (castSpell): nutildo/atšaukia žaidžiamą burtą.
  if (m.target === 'castSpell' || (m.targetTypes?.includes('castSpell') ?? false)) {
    if (g.rollContext?.kind === 'spell') api.counterCurrentSpell(g, ctx.sourceName)
    else api.log(g, { t: 'blocked', side: caster, key: 'battleLog.noSpellToCounter', params: { src: ctx.sourceName } })
    return true
  }

  // 770: taikinys „aktyvi lauko korta" su efektu „sunaikinti" – panaikina lauką (pvz. „Išeinam!").
  if (m.effect === 'destroy' && (m.target === 'activeField' || (m.targetTypes?.length === 1 && m.targetTypes[0] === 'activeField'))) {
    api.destroyActiveField(g, caster, ctx.sourceName)
    return true
  }

  // Reikšmė: dinaminė (base + perEach * metrika) arba fiksuota.
  const dvs = m.dynamicValue?.source
  const dvMetric = dvs === 'lastDamageDealt' ? (ctx.chainDamage ?? 0)
    : dvs === 'destroyedTargetsHp' ? (ctx.chainDestroyedHp ?? 0)
    : (dvs ? metric(g, caster, dvs, m.dynamicValue?.factionId) : 0)
  const v = m.dynamicValue
    ? Math.max(0, Math.round(m.dynamicValue.base + m.dynamicValue.perEach * dvMetric))
    : (m.value ?? 1)

  // taikinių parinkimas
  let targets: ResolvedTarget[]
  let combatSkip = false   // 851: kovos taikinys efektui netinka → efektas praleidžiamas tyliai
  // „Prikelti sunaikintą taikinį": taikinys = ką tik sunaikinta korta (ctx.chainDestroyedCards —
  // then-grandinėje po Sunaikinti arba onDestroy kill-kreditas). Lentos taikinių nerenkame:
  // anksčiau onDestroy + target enemyUnit ieškodavo KITO priešo padaro (jo dažnai nebūna →
  // „nėra taikinio"), o prikeliamų kortų sąrašas būdavo tuščias → efektas niekada neveikė.
  const reviveDestroyed = !!m.reviveDestroyedTarget && (m.effect === 'revive' || m.effect === 'summonFromGraveyard')
  if (reviveDestroyed) {
    targets = []
  } else if (m.targetSummoned) {
    const uid = (g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid
    let t: ResolvedTarget | null = null
    if (uid) for (const sd of ['you', 'ai'] as Side[]) { const pp = sd === 'you' ? g.you : g.ai; if (pp.units.some((x) => x?.uid === uid)) { t = { kind: 'unit', side: sd, uid }; break } }
    targets = t ? [t] : []
  } else if (m.useTriggerSource) {
    // Reakcija: taikinys = TIKSLIAI ta korta, kurios veiksmas suaktyvino reakciją.
    // Jokio rankinio pasirinkimo, jokio pertaikymo, jokio atsitiktinio taikinio.
    const ts = ctx.triggerSource
    if (!ts) {
      api.log(g, { t: 'blocked', side: caster, key: 'battleLog.reactionNoTriggerSource', params: { src: ctx.sourceName } })
      return false
    }
    if (!triggerSourceStillValid(g, ts)) {
      // Šaltinis dingo (žuvo / pakeitė zoną) — efektas NEPERTAIKOMAS į kitą kortą.
      api.log(g, { t: 'blocked', side: caster, key: 'battleLog.reactionTargetLost', params: { src: ctx.sourceName, target: ctx.triggerSourceName ?? '' } })
      return false
    }
    targets = [ts]
  } else if (m.sameTarget && (ctx.chosenTarget || (ctx.chosenTargets && ctx.chosenTargets.length > 0))) {
    // „Tada" žingsnis su „tas pats taikinys": checkbox'as NUSVERIA target lauką
    // (admin then-editoriuje target dažnai lieka default 'selfUnit' — be šios
    // šakos stun/heal kristų ant paties šaltinio, o ne tėvinio efekto taikinio).
    targets = (ctx.chosenTargets && ctx.chosenTargets.length > 0) ? ctx.chosenTargets : [ctx.chosenTarget!]
    // Taikinys galėjo žūti nuo tėvinio efekto — negyvi išfiltruojami.
    const hadTargets = targets.length
    targets = targets.filter((t) => t.kind !== 'unit' || !!findUnit(g, t))
    // QA #9 (763): jei „tada" dalies taikinys ką tik žuvo nuo pirmosios dalies – sakom BŪTENT tai,
    // o ne bendrinį „nėra galiojančio taikinio" (atrodydavo kaip klaida, nors viskas suveikė).
    if (hadTargets > 0 && targets.length === 0 && !(m.noTargetThen && m.noTargetThen.length > 0)) {
      api.log(g, { t: 'blocked', side: caster, key: 'battleLog.thenTargetGone', params: { src: ctx.sourceName } })
      return false
    }
  } else if (m.target === 'selfUnit') {
    let t: ResolvedTarget | null = null
    if (ctx.sourceUid) {
      for (const sd of ['you', 'ai'] as Side[]) {
        const pp = sd === 'you' ? g.you : g.ai
        if (pp.units.some((x) => x?.uid === ctx.sourceUid)) { t = { kind: 'unit', side: sd, uid: ctx.sourceUid }; break }
      }
    }
    targets = t ? [t] : []
  } else {
    const hasTypes = !!m.targetTypes && m.targetTypes.length > 0
    const aoe = hasTypes ? !!m.applyToAllTypes : isMultiTarget(m.target)  // union: AoE tik jei aiškiai pasirinkta, kitaip – 1 taikinys (ARBA)
    let all = hasTypes ? resolveMappingTargets(g, caster, m) : resolveTargets(g, caster, m.target)
    all = applyTargetFilters(g, m, all)
    // Kovos šūksnis su rankiniu taikiniu negali taikyti PATS SAVĘS („kitam ZOMBIE padarui"):
    // žaidėjas iš rankos savęs pasirinkti negali (dar ne lauke), tad ir auto-pick'as
    // (AI / nėra kito taikinio) šaltinio neima – kitaip Dr. Krudžas pasistiprindavo pats.
    if (ctx.sourceUid && mappingNeedsSelection(m) && (m.trigger === 'onSummon' || m.trigger === 'onPlay')) {
      all = all.filter((t) => !(t.kind === 'unit' && t.uid === ctx.sourceUid))
    }
    // Rankinis pasirinkimas galioja TIK jei šis mapping'as apskritai renkasi
    // taikinį IR pasirinktas ref'as priklauso ŠIO mapping'o taikinių aibei
    // (tipas + targetTypes + filtrai). Kitaip — pvz. kelių mapping'ų kortoje
    // „sunaikink artefaktą“ gaudavo padaro ref'ą, parinktą pirmajam mapping'ui —
    // pasirinkimas ignoruojamas ir taikinys parenkamas automatiškai. Be šios
    // patikros destroy/damage buvo pritaikomi ne to tipo taikiniui.
    const inAll = (t: ResolvedTarget): boolean => all.some((x) =>
      x.kind === t.kind
      && (('side' in x && 'side' in t) ? x.side === t.side : true)
      && (('uid' in x || 'uid' in t) ? ('uid' in x && 'uid' in t && x.uid === t.uid) : true))
    const manualRefs = (!aoe && mappingNeedsSelection(m))
      ? ((ctx.chosenTargets && ctx.chosenTargets.length > 0) ? ctx.chosenTargets : (ctx.chosenTarget ? [ctx.chosenTarget] : [])).filter(inAll)
      : []
    if (manualRefs.length > 0) {
      targets = manualRefs
    } else if (aoe) {
      targets = all
    } else {
      const n = Math.max(1, m.hitCount ?? 1)
      // cleanse su pozityvų dispel'u (shield/taunt/stealth/sprint/blessed) — 'harm' intent (auto renkasi PRIEŠO padarą)
      const intent = m.effect === 'cleanse' && (m.cleanseStatuses ?? []).some((s) => ['shield', 'taunt', 'stealth', 'sprint', 'blessed'].includes(s))
        ? 'harm' : effectIntent(m.effect)
      // Reakcija: VIENO taikinio efektas be rankinio pasirinkimo pirmiausia
      // taikomas trigerio šaltiniui – kortai, kurios veiksmas suaktyvino
      // reakciją – jei ji priklauso šio mapping'o taikinių aibei po filtrų
      // (tipas, pusė, targetTypes, subtype/faction/status). Netinka (žuvo,
      // kita pusė, kitas tipas) – įprastas auto-pick. AoE, hitCount>1,
      // targetSelect elgesio nekeičia. ctx.triggerSource
      // užpildomas TIK reakcijų kelyje (fireGlobalListeners), tad padarų
      // globalūs onAny* mapping'ai lieka kaip buvę.
      const trigSrc = ctx.triggerSource
      const combat = ctx.combatTarget
      // 851 (Donato taisyklė): „atakuodamas apsvaigina / užnuodija / sušaldo / padega / nutildo“ galioja TIK atakuotam
      // taikiniui. Jei jis tokiam efektui netinka (puolamas čempionas arba žaidėjas) – efektas NEĮVYKSTA; į kitą
      // (atsitiktinį) padarą nebepertaikomas. Tas pats ir visiems mapping'ams su „Taikinys = kovos taikinys“.
      // Galioja ir tada, kai mapping'e užsilikęs allowRandomTarget / targetSelect.
      const combatStatus = COMBAT_STATUS_EFFECTS.includes(m.effect) && (m.target === 'enemyUnit' || m.target === 'anyUnit') && !(m.targetTypes && m.targetTypes.length > 0)
      const combatBound = !!combat && n === 1 && (!!m.useAttackTarget || combatStatus)
      // 928: galioja ir su užsilikusiu allowRandomTarget (kaip kovos taikiniui, 836) – „Uždaryti vartai“ į ranką
      // grąžindavo atsitiktinį priešo padarą, o ne tą, kurį priešas ką tik iškvietė.
      if (trigSrc && n === 1 && !m.targetSelect && triggerSourceStillValid(g, trigSrc) && inAll(trigSrc)) {
        targets = [trigSrc]
      } else if (combat && n === 1 && (combatBound || (!m.targetSelect && !m.allowRandomTarget)) && (combat.kind === 'player' || triggerSourceStillValid(g, combat)) && inAll(combat)) {
        // 836: useAttackTarget („atakuodamas padaro …") VISADA pirmiausia taiko atakuotam taikiniui – net jei
        // mapping'e paliktas allowRandomTarget / targetSelect (Kalx'as, Dagberd'as nuodus/stun mesdavo atsitiktiniam).
        // Atsitiktinis / targetSelect lieka tik atsarginis variantas (pvz. puolamas čempionas, o taikiniai – padarai).
        // Kovos kanonas: onAttack/onAttacked/onAfterAttack efektas → kovos taikinys (žr. ApplyCtx.combatTarget)
        targets = [combat]
      } else if (combatBound) {
        targets = []; combatSkip = true   // 851: kovos taikinys netinka → jokio pakaitinio taikinio
      } else if (m.targetSelect) targets = pickNBySelect(g, all, m.targetSelect, n)
      else targets = autoPickN(g, caster, all, intent, n, m.allowRandomTarget)
    }
  }
  if (targets.length === 0 && !reviveDestroyed && !['drawCards', 'drawUntilHand', 'gainGold', 'loseGold', 'discard', 'triggerCurse', 'triggerZmk', 'removeZmkCard', 'mill', 'returnGraveyardToDeck', 'peekDiscard', 'revealOwnDeck', 'revealEnemyDeck', 'selfToEnemyHand', 'selfToOwnHand', 'selfToOwnDeck', 'resurrectSelf', 'summonAdvanced', 'summonFromHand', 'summonFromDeck', 'summonFromGraveyard', 'chooseEffect', 'tutorToHand', 'spellDiscount', 'cardCostMod', 'buffSpellDamage', 'coinFlip', 'loseGoldNextTurn', 'gainGoldNextTurn', 'remapZmkValue', 'discardHandAndDraw', 'arrangeEnemyDeckTop', 'reflectToAttacker', 'forceCurseActivation', 'activateLastwishFromGraveyard', 'castEffectFromGraveyard', 'turnCostDiscount', 'refreshAttacks', 'attackDamageMod'].includes(m.effect) && !combatSkip) {
    // Fallback: „jei nėra taikinio – padaryk kitą efektą" (noTargetThen)
    if (m.noTargetThen && m.noTargetThen.length > 0) {
      api.log(g, { t: 'battlecry', side: caster, key: 'battleLog.noTargetFallback', params: { src: ctx.sourceName } })
      let ok = false
      for (const nm of m.noTargetThen) {
        if (applyMapping(api, g, caster, nm, { ...ctx, chosenTarget: undefined, chosenTargets: undefined, depth: ctx.depth + 1 })) ok = true
        if (g.winner) break
      }
      return ok
    }
    api.log(g, { t: 'blocked', side: caster, key: 'battleLog.noValidTarget', params: { src: ctx.sourceName } })
    return false
  }
  if (combatSkip) return false   // 851: tyliai – tai ne klaida, tiesiog efektas šiam taikiniui negalioja

  const lastSummonedOf = () => (g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid
  const summonedBefore = lastSummonedOf()
  const pendingSummonBefore = g.pendingSummon ?? null   // 933: ar šis efektas atvers iškvietimo pasirinkimą
  noteTargets(targets, ctx.sourceUid)   // grandinės animacijai: po vieną grandinę kiekvienam taikiniui

  const foe: Side = caster === 'you' ? 'ai' : 'you'
  let applied = true
  let chainDamage = 0        // #3
  let chainDestroyedHp = 0   // #4
  const chainDestroyedCards: TutCard[] = []  // #1

  // FX: ne žalos efektas VISAI zonai (sustiprinti / užšaldyti / apsvaiginti visus ir pan.) → zonos choreografija vietoj
  // atskirų skrydžių. Žala ir gydymas savo markerį rašo žemiau. Tik vaizdas – žaidimo būsenos neliečia.
  if (m.effect !== 'damage' && m.effect !== 'heal' && m.fxAoe !== 'none' && targets.length >= 2 && !(m.targetTypes && m.targetTypes.length > 0) && isMultiTarget(m.target)) {
    const fxA = m.fxAoe ?? AOE_FX_DEFAULT[m.effect]
    const uids: string[] = []; for (const t of targets) if (t.kind === 'unit' && t.uid) uids.push(t.uid)
    if (fxA && uids.length >= 2) api.log(g, { t: 'fxSource', side: caster, aoeKind: m.effect, aoeFx: fxA, aoeUids: uids, cardName: ctx.sourceName, src: ctx.sourceUid ? { side: caster, uid: ctx.sourceUid } : undefined })
  }
  switch (m.effect) {
    case 'damage': {
      const useZmk = m.triggersZmk !== false
      // FX: tikras AoE = mapping'as taiko VISĄ zoną (allEnemyUnits/allUnits/...) → zoninis efektas.
      // targetTypes rinkiniai, hitCount ir rankinis pasirinkimas markerio NEgauna – jiems po projektilą KIEKVIENAM.
      if (targets.length >= 2 && !(m.targetTypes && m.targetTypes.length > 0) && isMultiTarget(m.target)) {
        api.log(g, { t: 'fxSource', side: caster, aoe: true, aoeFx: m.fxAoe, cardName: ctx.sourceName, src: ctx.sourceUid ? { side: caster, uid: ctx.sourceUid } : undefined })
      }
      // Burtų žalos priedas dabar TIK pasyvi aura (auraSpellDamage – kol kūrinys kovos lauke),
      // pridedama dealToUnit/dealToPlayer per spellAuraBonusFor. Jokio nuolatinio kaupiamo priedo.
      const dv = v
      // 825: „lieka su N gyvybių" (leaveHp) – kiekvienam taikiniui žala paskaičiuojama pagal jo dabartinį HP, be ŽMK
      if (m.leaveHp != null && m.leaveHp >= 0) {
        for (const t of targets) {
          if (t.kind === 'player') continue
          if (t.kind === 'artifact') {
            const a = (t.side === 'you' ? g.you : g.ai).artifacts.find((x) => x?.uid === t.uid)
            const d = a ? a.hp - m.leaveHp : 0
            if (a && d > 0) { api.dealToArtifact(g, a, t.side, d, caster); chainDamage += d }
          } else {
            const f = findUnit(g, t)
            const d = f ? f.u.hp - m.leaveHp : 0
            if (f && d > 0) { api.dealToUnit(g, f.u, f.owner, d, caster, false, false); chainDamage += d }
          }
        }
        break
      }
      for (const t of targets) {
        if (t.kind === 'player') { api.dealToPlayer(g, t.side, dv, caster, useZmk); chainDamage += dv }
        else if (t.kind === 'artifact') {
          const p = t.side === 'you' ? g.you : g.ai
          const a = p.artifacts.find((x) => x?.uid === t.uid)
          if (a) { api.dealToArtifact(g, a, t.side, dv, caster); chainDamage += dv }
        } else {
          const f = findUnit(g, t)
          if (f) {
            api.dealToUnit(g, f.u, f.owner, dv, caster, useZmk, !!m.overflowToPlayer); chainDamage += dv
            // 933: nuo žalos žuvę padarai irgi „sunaikinti“ – „tada“ dalis gali juos prikelti (Mirties šauksmas).
            // Tik tie, kurie tikrai atsidūrė kapinyne (ne grįžę į ranką / kaladę ar prisikėlę).
            if (!findUnit(g, t) && [g.you, g.ai].some((p) => p.discard.some((c) => c.uid === f.u.card.uid))) chainDestroyedCards.push(f.u.card)
          }
        }
      }
      break
    }
    case 'heal':
      if (targets.length >= 2 && !(m.targetTypes && m.targetTypes.length > 0) && isMultiTarget(m.target)) {
        api.log(g, { t: 'fxSource', side: caster, aoe: true, aoeFx: m.fxAoe, cardName: ctx.sourceName, src: ctx.sourceUid ? { side: caster, uid: ctx.sourceUid } : undefined })
      }
      for (const t of targets) {
        if (t.kind === 'player') api.healPlayer(g, t.side, v)
        else { const f = findUnit(g, t); if (f) api.healUnit(g, f.owner, f.u, v) }
      }
      break
    case 'destroy':
      for (const t of targets) {
        if (t.kind === 'unit') { const f = findUnit(g, t); if (f) { chainDestroyedHp += Math.max(0, f.u.hp); chainDestroyedCards.push(f.u.card); api.killUnit(g, f.owner, f.u) } }
        else if (t.kind === 'artifact') api.destroyArtifact(g, t.side, t.uid)
      }
      break
    case 'cleanse': {
      // Vienkartinis būsenų / raktažodžių nuėmimas (dispel). cleanseStatuses tuščias =>
      // visos NEIGIAMOS būsenos. Papildomai galima nuimti pozityvus: shield (Magiškas
      // skydas), taunt, stealth, sprint. Auros suteiktus raktažodžius recomputeAuras
      // uždės iš naujo (aura gyva) – nuimami tik spausdinti/efektu gauti.
      const NEG: TutStatus[] = ['frozen', 'burning', 'poisoned', 'stunned', 'silenced']
      const KW = ['shield', 'taunt', 'stealth', 'sprint'] as const
      const pickAll = (m.cleanseStatuses && m.cleanseStatuses.length > 0 ? m.cleanseStatuses : NEG) as string[]
      for (const t of targets) {
        const f = findUnit(g, t)
        if (!f) continue
        const removed: string[] = []
        for (const st of pickAll) {
          if ((KW as readonly string[]).includes(st)) {
            let had = false
            if (st === 'shield' && f.u.shield) { f.u.shield = false; had = true }
            else if (st === 'stealth' && f.u.stealth) { f.u.stealth = false; had = true }
            else if ((st === 'taunt' || st === 'sprint') && f.u.card.keywords.includes(st)) {
              f.u.card.keywords = f.u.card.keywords.filter((k) => k !== st); had = true
            }
            if (had) {
              removed.push(tGlobal(`statusEffects.${st}.name`))
              api.log(g, { t: 'status', side: f.owner, cardName: f.u.card.name, statusEvt: 'destroy', statusId: st, src: { side: f.owner, uid: f.u.uid }, key: 'battleLog.statusCleansedOne', params: { status: `$t:statusEffects.${st}.name` } })
            }
            continue
          }
          if (f.u.statuses[st as TutStatus] != null) {
            delete f.u.statuses[st as TutStatus]; removed.push(tGlobal(`statusEffects.${st}.name`))
            // Status VFX: kiekvienai nuimtai būsenai atskiras destroy įvykis
            api.log(g, { t: 'status', side: f.owner, cardName: f.u.card.name, statusEvt: 'destroy', statusId: st, src: { side: f.owner, uid: f.u.uid }, key: 'battleLog.statusCleansedOne', params: { status: `$t:statusEffects.${st}.name` } })
          }
        }
        if (removed.length > 0) api.log(g, { t: 'status', side: f.owner, cardName: f.u.card.name, key: 'battleLog.statusCleansed', params: { card: f.u.card.name, statuses: removed.join(', ') } })
        else api.log(g, { t: 'status', side: f.owner, cardName: f.u.card.name, key: 'battleLog.statusCleanseNone', params: { card: f.u.card.name } })
      }
      break
    }
    case 'silence': case 'freeze': case 'stun': case 'poison': case 'burn': {
      const map: Record<string, TutStatus> = { silence: 'silenced', freeze: 'frozen', stun: 'stunned', poison: 'poisoned', burn: 'burning' }
      for (const t of targets) { const f = findUnit(g, t); if (f) api.applyStatus(g, f.owner, f.u, map[m.effect]) }
      break
    }
    case 'taunt': case 'stealth': case 'shield': case 'sprint':
      for (const t of targets) {
        const f = findUnit(g, t)
        if (!f) continue
        if (m.effect === 'shield') f.u.shield = true
        else if (m.effect === 'stealth') f.u.stealth = true
        else if (m.effect === 'sprint') { if (!f.u.card.keywords.includes('sprint')) f.u.card.keywords.push('sprint') }
        else if (!f.u.card.keywords.includes('taunt')) f.u.card.keywords.push('taunt')
        api.log(g, { t: 'buff', side: f.owner, cardName: f.u.card.name, statusEvt: 'apply', statusId: m.effect, src: { side: f.owner, uid: f.u.uid }, key: 'battleLog.keywordGained', params: { card: f.u.card.name, keyword: `$t:statusEffects.${m.effect}.name` } })
        // raktažodžiai (skydas/slaptumas/provokacija/spurtas) NĖRA `statuses` žemėlapyje,
        // tad onAnyStatus trigerį jiems paleidžiam čia rankiniu būdu
        api.notifyStatusGained(g, f.owner, m.effect, f.u.uid, f.u.card.name)
      }
      break
    case 'buffAttack':
      for (const t of targets) { const f = findUnit(g, t); if (f) api.buffUnit(g, f.owner, f.u, v, 0, m.buffDuration) }
      break
    case 'buffHealth':
      for (const t of targets) { const f = findUnit(g, t); if (f) api.buffUnit(g, f.owner, f.u, 0, v, m.buffDuration); else if (t.kind === 'player') api.buffPlayerHp(g, t.side, v) }
      break
    case 'debuffAttack':
      for (const t of targets) { const f = findUnit(g, t); if (f) api.buffUnit(g, f.owner, f.u, -v, 0, m.buffDuration) }
      break
    case 'debuffHealth':
      for (const t of targets) { const f = findUnit(g, t); if (f) api.buffUnit(g, f.owner, f.u, 0, -v, m.buffDuration) }
      break
    case 'drawCards': {
      const sides: Side[] = m.drawAppliesTo === 'opponent' ? [foe] : m.drawAppliesTo === 'both' ? [caster, foe] : [caster]
      for (const sd of sides) {
        if (m.drawFromGraveyard || m.drawCardType || m.drawKeep != null) api.drawAdvanced(g, sd, { count: v, fromGraveyard: m.drawFromGraveyard, cardType: m.drawCardType, keep: m.drawKeep })
        else api.drawCards(g, sd, v)
      }
      break
    }
    case 'drawUntilHand': {
      const sides: Side[] = m.drawAppliesTo === 'opponent' ? [foe] : m.drawAppliesTo === 'both' ? [caster, foe] : [caster]
      for (const sd of sides) { const h = (sd === 'you' ? g.you : g.ai).hand.length; const need = Math.max(0, v - h); if (need > 0) api.drawCards(g, sd, need) }
      break
    }
    case 'discard': api.discardCards(g, targets[0]?.kind === 'player' ? targets[0].side : foe, v, m.discardChooser); break
    case 'discardHandAndDraw': api.discardHandAndDraw(g, targets[0]?.kind === 'player' ? targets[0].side : caster); break
    case 'arrangeEnemyDeckTop': api.arrangeDeckTop(g, caster, targets[0]?.kind === 'player' ? targets[0].side : foe, Math.max(1, v)); break
    case 'gainGold': api.gainGold(g, m.goldAppliesTo === 'opponent' ? foe : m.goldAppliesTo === 'caster' ? caster : (targets[0]?.kind === 'player' ? targets[0].side : caster), v, ctx.sourceName); break
    case 'loseGold': api.loseGold(g, m.goldAppliesTo === 'caster' ? caster : m.goldAppliesTo === 'opponent' ? foe : (targets[0]?.kind === 'player' ? targets[0].side : foe), v, ctx.sourceName); break
    case 'cardCostMod': api.addCardCostMod(g, m.costModAppliesTo === 'opponent' ? foe : caster, m.costModDelta ?? v, (m.costModCardType && m.costModCardType !== 'any') ? m.costModCardType : null); break
    case 'summonFromHand': m.summonChoose ? api.summonAdvanced(g, caster, { zones: ['hand'], costMax: m.summonCostMax, subtype: m.summonSubtype, factionId: m.summonFaction, count: m.summonCount, choose: true }) : api.summonFromZone(g, caster, 'hand', { costMax: m.summonCostMax, subtype: m.summonSubtype, factionId: m.summonFaction, count: m.summonCount }); break
    case 'summonFromDeck': m.summonChoose ? api.summonAdvanced(g, caster, { zones: ['deck'], costMax: m.summonCostMax, subtype: m.summonSubtype, factionId: m.summonFaction, count: m.summonCount, choose: true }) : api.summonFromZone(g, caster, 'deck', { costMax: m.summonCostMax, subtype: m.summonSubtype, factionId: m.summonFaction, count: m.summonCount }); break
    case 'summonFromGraveyard': case 'revive': {
      const reviveSide: Side = m.reviveToSide === 'enemy' ? foe : caster
      if (m.reviveDestroyedTarget) {
        const cards = ctx.chainDestroyedCards ?? []
        if (cards.length === 0) { api.log(g, { t: 'blocked', side: caster, key: 'battleLog.noValidTarget', params: { src: ctx.sourceName } }); applied = false; break }
        // 933: summonChoose – žaidėjas pats renkasi, kurį iš sunaikintų (abiejų pusių) padarų prikelti
        if (m.summonChoose) api.reviveChoose(g, reviveSide, cards, Math.max(1, m.summonCount ?? 1))
        else api.reviveCards(g, reviveSide, cards, { atk: m.reviveAtk, hp: m.reviveHp })
      }
      else if (m.summonChoose) api.summonAdvanced(g, caster, { zones: ['discard'], costMax: m.summonCostMax, subtype: m.summonSubtype, factionId: m.summonFaction, count: m.summonCount, choose: true })
      else api.summonFromZone(g, caster, 'discard', { costMax: m.summonCostMax, subtype: m.summonSubtype, factionId: m.summonFaction, count: m.summonCount })
      break
    }
    case 'mill': api.millDeck(g, targets[0]?.kind === 'player' ? targets[0].side : caster, v); break
    case 'returnGraveyardToDeck': api.returnGraveyardToDeck(g, targets[0]?.kind === 'player' ? targets[0].side : caster, v, { cardType: m.tutorCardType, choose: m.tutorChoose }); break
    case 'peekDiscard': api.peekDiscard(g, targets[0]?.kind === 'player' ? targets[0].side : foe, m.peekCount ?? v * 2, v, caster); break
    case 'revealOwnDeck': api.revealDeck(g, caster, v, caster); break
    case 'revealEnemyDeck': api.revealDeck(g, foe, v, caster); break
    case 'summonAdvanced': api.summonAdvanced(g, caster, { zones: m.summonZones, costMin: m.summonCostMin, costMax: m.summonCostMax, subtype: m.summonSubtype, factionId: m.summonFaction, count: m.summonCount, choose: m.summonChoose, names: m.summonNames }); break
    case 'selfToEnemyHand': case 'selfToOwnHand': case 'selfToOwnDeck': break  // apdorojama killUnit (onDeath reroute)
    case 'resurrectSelf': break  // apdorojama killUnit (prisikėlimas vietoje mirties)
    case 'returnToHand':
      for (const t of targets) { const f = findUnit(g, t); if (f) api.returnUnitToHand(g, f.owner, f.u) }
      break
    case 'moveToGraveyard':
      for (const t of targets) { const f = findUnit(g, t); if (f) { chainDestroyedHp += Math.max(0, f.u.hp); chainDestroyedCards.push(f.u.card); api.killUnit(g, f.owner, f.u) } }
      break
    case 'triggerCurse': {
      const tc = m.triggersCurse ?? { count: v, appliesTo: 'opponent' as const }
      const who = resolveCurseTarget(g, caster, tc.appliesTo, ctx.chosenTarget, tc.allowRandomTarget)
      api.activateCurses(g, who, tc.count ?? v, ctx.sourceName, ctx.depth + 1)
      break
    }
    case 'triggerZmk': api.drawZmkVisual(g, caster); break
    case 'removeZmkCard': {
      const who: Side = m.zmkAppliesTo === 'opponent' ? foe : caster
      api.removeZmkCard(g, who, m.zmkValue ?? '-2', v)
      break
    }
    case 'loseGoldNextTurn': api.scheduleGoldPenalty(g, targets[0]?.kind === 'player' ? targets[0].side : foe, v, ctx.sourceName); break
    case 'gainGoldNextTurn': {
      const who = m.goldAppliesTo ?? 'caster'
      if (who === 'both') { api.scheduleGoldBonus(g, caster, v, ctx.sourceName); api.scheduleGoldBonus(g, foe, v, ctx.sourceName) }
      else api.scheduleGoldBonus(g, who === 'opponent' ? foe : caster, v, ctx.sourceName)
      break
    }
    case 'remapZmkValue': {
      if (m.zmkFrom && m.zmkTo) {
        const who = m.zmkAppliesTo === 'opponent' ? foe : caster
        api.setZmkRemap(g, who, m.zmkFrom, m.zmkTo, ctx.sourceName)
      }
      break
    }
    case 'attackDamageMod': {
      // 851: tik puolėjo onAttack kelyje (ctx.sourceUid = puolantis padaras); kitur – nieko.
      const mult = typeof m.attackMult === 'number' && m.attackMult >= 0 ? m.attackMult : 1
      api.setAttackMod(g, caster, ctx.sourceUid, mult, !!m.attackSplitSelf, ctx.sourceName)
      break
    }
    case 'coinFlip': {
      const green = rng() < 0.5
      api.log(g, { t: 'coin', side: caster, coin: green ? 'green' : 'red', key: green ? 'battleLog.coin.green' : 'battleLog.coin.red' })
      const branch = green ? (m.coinGreen ?? []) : (m.coinRed ?? [])
      for (const nm of branch) {
        applyMapping(api, g, caster, nm, { ...ctx, depth: ctx.depth + 1 })
        if (g.winner) break
      }
      break
    }
    case 'chooseEffect': {
      const opts = m.chooseOne ?? []
      if (opts.length > 0) {
        const chooser: Side = m.chooseBy === 'opponent' ? (caster === 'you' ? 'ai' : 'you') : caster
        api.chooseEffect(g, caster, ctx.sourceName, opts.map((x) => x.mappings), opts.map((x) => x.label), chooser)
      }
      break
    }
    case 'tutorToHand': api.tutorToHand(g, caster, { zone: m.tutorZone, spellType: m.tutorSpellType, cardType: m.tutorCardType, choose: m.tutorChoose }); break
    case 'copyEffectFromGraveyard': api.copyEffectFromGraveyard(g, caster, ctx.sourceUid, ctx.sourceName, m.copyFromSide ?? 'any'); break
    case 'castEffectFromGraveyard': api.castEffectFromGraveyard(g, caster, ctx.sourceUid, ctx.sourceName, m.copyFromSide ?? 'any', m.castTriggerFilter); break
    case 'activateLastwishFromGraveyard': api.activateGraveyardLastwish(g, caster, ctx.sourceUid, ctx.sourceName, m.copyFromSide ?? 'any', m.glwRepeatOnDeath !== false, m.glwActivateNow !== false); break
    case 'refreshAttacks': {
      const n = api.refreshAttacks(g, caster)
      const per = m.value ?? 0
      if (n > 0 && per > 0) api.drawCards(g, caster, n * per)
      break
    }
    case 'turnCostDiscount': api.setTurnCostDiscount(g, m.costModAppliesTo === 'opponent' ? foe : caster, v, Math.max(0, m.costFloor ?? 0)); break
    case 'reflectToAttacker': {
      // onAttacked reakcijai (su „efektas į atakuotoją" / useAttackTarget): sunaikina puolantį padarą
      // ir atspindi jo ATK į jo žaidėją.
      const atkRef = ctx.chosenTarget
      if (atkRef && atkRef.kind === 'unit') {
        const f = findUnit(g, atkRef)
        if (f) {
          const refl = api.effectiveAtk(g, f.u)
          if (refl > 0) api.dealToPlayer(g, f.owner, refl, caster, false)
          api.killUnit(g, f.owner, f.u)
        }
      } else {
        api.log(g, { t: 'blocked', side: caster, key: 'battleLog.noAttacker', params: { src: ctx.sourceName } })
      }
      break
    }
    case 'forceCurseActivation': {
      // Priverstinė prakeiksmo aktyvacija iš kaladės (default – priešininko).
      const who: Side = targets[0]?.kind === 'player' ? targets[0].side : foe
      api.forceCurseActivation(g, who, v, ctx.sourceName)
      break
    }
    case 'takeControl':
      // Perimti priešo padarą: perkeliamas į kerėtojo pusę. Trukmė – buffDuration
      // (permanent / endOfTurn / untilNextTurn; grąžinimą tvarko engine ėjimo ribose).
      for (const t of targets) {
        const f = findUnit(g, t)
        if (f) api.takeControlUnit(g, caster, f.owner, f.u, (m.buffDuration === 'thisAttack' ? 'permanent' : m.buffDuration) ?? 'permanent', ctx.sourceName)
      }
      break
    case 'spellDiscount': api.setSpellDiscount(g, caster, v); break
    case 'buffSpellDamage': api.buffSpellDamage(g, caster, v); break
    default:
      api.log(g, { t: 'blocked', side: caster, key: 'battleLog.unsupportedEffect', params: { effect: m.effect, src: ctx.sourceName } })
      applied = false
  }

  // „Pažymėtas žūčiai" (doomTargetAtTurnEnd): taikiniai-padarai žūs savo
  // savininko ėjimo pabaigoje (žr. engine.seatEndTurn). Žyma nepriklauso nuo
  // statusų/nutildymo — tai burto prakeiksmas, ne padaro savybė.
  if (applied && m.doomTargetAtTurnEnd) {
    for (const t of targets) {
      const f = findUnit(g, t)
      if (!f || f.u.doomTurnEnd) continue
      f.u.doomTurnEnd = true
      api.log(g, { t: 'buff', side: f.owner, cardName: f.u.card.name, src: { side: f.owner, uid: f.u.uid }, key: 'battleLog.doomMark', params: { card: f.u.card.name } })
    }
  }
  // follow-up: curse trigger ant bet kurio efekto (jei sumapinta)
  if (applied && m.effect !== 'triggerCurse' && m.triggersCurse) {
    const tc = m.triggersCurse
    const who = resolveCurseTarget(g, caster, tc.appliesTo, ctx.chosenTarget, tc.allowRandomTarget)
    api.activateCurses(g, who, tc.count, ctx.sourceName, ctx.depth + 1)
  }
  // follow-up grandinė: „tada padaryk ir X".
  // onlyIfTargetDied – tik jei pagrindinio efekto (pavienis) taikinys žuvo (Kamuolinis žaibas).
  // sameTarget – naudoti tą patį taikinį; kitaip taikinys atsirenkamas savarankiškai.
  if (applied && m.then && m.then.length > 0 && !g.winner) {
    const singleUnit = (targets.length === 1 && targets[0].kind === 'unit') ? targets[0] : null
    const lastTargetDied = singleUnit ? !findUnit(g, singleUnit) : false
    for (const next of m.then) {
      if (next.onlyIfTargetDied && !lastTargetDied && !(next.reviveDestroyedTarget && chainDestroyedCards.length > 0)) continue
      // 933: žaidėjas dar tik renkasi, ką iškviesti – „iškviestam padarui“ skirtas efektas palaukia pasirinkimo
      // (anksčiau jis įvykdavo iškart ir kliūdavo ankstesniam iškviestam padarui arba niekam).
      if (next.targetSummoned && g.pendingSummon && g.pendingSummon !== pendingSummonBefore) {
        g.pendingSummon.after = [...(g.pendingSummon.after ?? []), next]
        g.pendingSummon.afterSource = { name: ctx.sourceName, uid: ctx.sourceUid }
        continue
      }
      // 933: šis efektas nieko neiškvietė – „iškviestam padarui“ nėra kam (anksčiau kliūdavo seniau iškviestam padarui)
      if (next.targetSummoned && !m.targetSummoned && m.trigger !== 'onAnySummon' && lastSummonedOf() === summonedBefore) continue
      const keep = !!next.sameTarget
      applyMapping(api, g, caster, next, {
        ...ctx,
        chosenTarget: keep ? ctx.chosenTarget : undefined,
        chosenTargets: keep ? ctx.chosenTargets : undefined,
        depth: ctx.depth + 1,
        chainDamage,
        chainDestroyedHp,
        chainDestroyedCards,
      })
      if (g.winner) break
    }
  }
  return applied
}

function resolveCurseTarget(g: GameState, caster: Side, appliesTo: string, chosen?: ResolvedTarget, allowRandom?: boolean): Side {
  const foe: Side = caster === 'you' ? 'ai' : 'you'
  switch (appliesTo) {
    case 'caster': return caster
    case 'opponent': return foe
    case 'targetOwner': return chosen && chosen.kind !== 'field' ? chosen.side : foe
    case 'chosenTarget': return chosen && chosen.kind !== 'field' ? chosen.side : foe
    case 'random': return allowRandom ? (rng() < 0.5 ? caster : foe) : foe
    default: return foe
  }
}

/** Pritaiko mapping'ų sąrašą pagal trigger'į (efektų eilė – iš eilės). */
export function applyMappings(api: GameApi, g: GameState, caster: Side, mappings: EffectMapping[], trigger: string, ctx: ApplyCtx): void {
  if (!ctx.allMappings) ctx = { ...ctx, allMappings: mappings }
  for (const m of mappings) {
    if (m.trigger !== trigger) continue
    applyMapping(api, g, caster, m, ctx)
    if (g.winner) return
  }
}

/** Kortos mapping'ai: admin gameplay > fallback iš teksto parserio. */
export function cardMappings(card: TutCard): EffectMapping[] {
  return card.mappings ?? []
}
