// ── Target resolver ───────────────────────────────────────────────────────────
// Iš TargetType apskaičiuoja konkrečius galiojančius taikinius žaidimo būsenoje.
// Be random pagal default: kai reikia automatinio pasirinkimo, imamas
// deterministinis "geriausias" taikinys; random tik kai allowRandomTarget=true.

import { rng } from '@/lib/game/rng'
import type { TargetType, MetricSource, EffectCondition, TargetSelect, EffectMapping, StatusOrKeyword } from './types'
import type { GameState, Side, BoardUnit } from '@/lib/tutorial/engine'

export type ResolvedTarget =
  | { kind: 'player'; side: Side }
  | { kind: 'unit'; side: Side; uid: string }
  | { kind: 'artifact'; side: Side; uid: string }
  | { kind: 'field' }

function P(g: GameState, s: Side) { return g.extraSeats?.[s] ?? (s === 'you' ? g.you : g.ai) }
function other(s: Side): Side { return s === 'you' ? 'ai' : 'you' }
function teamOf(g: GameState, s: Side): 'A' | 'B' { if (g.teams) return g.teams.A.seatIds.includes(s) ? 'A' : 'B'; return s === 'you' ? 'A' : 'B' }
function friendly(g: GameState, s: Side): Side[] { if (g.teams) return g.teams[teamOf(g, s)].seatIds; return [s] }
function enemies(g: GameState, s: Side): Side[] { if (g.teams) { const t = teamOf(g, s); return g.teams[t === 'A' ? 'B' : 'A'].seatIds }; return [other(s)] }

function units(g: GameState, s: Side, opts?: { includeStealth?: boolean; championOnly?: boolean; includeChampion?: boolean }): BoardUnit[] {
  return P(g, s).units.filter((u): u is BoardUnit => {
    if (!u) return false
    // Jau miręs, bet dar nenuimtas nuo lentos (killUnit viduje: paskutinis noras
    // vykdomas kortai dar stovint savo vietoje) — toks padaras NĖRA taikinys.
    // Be šito „paskutinio noro" AoE pataikydavo į patį mirštantį padarą ir
    // kartodavo mirties grandinę (Gaggar'o glitch'as).
    if (u.hp <= 0) return false
    // 939: tas pats, kai miršta sunaikintas (HP dar teigiamas) – Dulvydas grąžindavo į ranką ir save
    if ((g as unknown as { __dyingUids?: string[] }).__dyingUids?.includes(u.uid)) return false
    if (opts?.championOnly) return u.isChampion
    // PAGAL TAISYKLES: Čempionas NĖRA padaras — generiniai „padaro“ taikinių
    // tipai (ownUnit/enemyUnit/anyUnit/all*Units) čempionų NEapima. Čempionas
    // taikomas tik per *Champion tipus (arba targetTypes sąjungą) ir per
    // includeChampion (allEnemyTargets/allOwnTargets — „visi taikiniai“).
    if (u.isChampion && !opts?.includeChampion) return false
    return true
  })
}

/**
 * Grąžina visus galiojančius taikinius pagal target tipą.
 * casterSide – kas atlieka efektą. Sėlinimas filtruojamas tik
 * pavieniams priešo taikiniams (AoE pasiekia visus pagal taisykles).
 */
export function resolveTargets(g: GameState, casterSide: Side, target: TargetType): ResolvedTarget[] {
  const allies = friendly(g, casterSide)
  const foes = enemies(g, casterSide)
  const enemyRep = foes[0] ?? other(casterSide)
  const ownU = (opts?: { championOnly?: boolean; includeStealth?: boolean; includeChampion?: boolean }): ResolvedTarget[] =>
    allies.flatMap((sd) => units(g, sd, opts).map((u): ResolvedTarget => ({ kind: 'unit', side: sd, uid: u.uid })))
  const enemyU = (opts?: { championOnly?: boolean; includeStealth?: boolean; includeChampion?: boolean }, hideStealth = true): ResolvedTarget[] =>
    foes.flatMap((sd) => units(g, sd, opts).filter((u) => !hideStealth || !u.stealth).map((u): ResolvedTarget => ({ kind: 'unit', side: sd, uid: u.uid })))
  const ownArt = (): ResolvedTarget[] =>
    allies.flatMap((sd) => P(g, sd).artifacts.filter((a): a is NonNullable<typeof a> => !!a).map((a): ResolvedTarget => ({ kind: 'artifact', side: sd, uid: a.uid })))
  const enemyArt = (): ResolvedTarget[] =>
    foes.flatMap((sd) => P(g, sd).artifacts.filter((a): a is NonNullable<typeof a> => !!a).map((a): ResolvedTarget => ({ kind: 'artifact', side: sd, uid: a.uid })))
  switch (target) {
    case 'self':           return [{ kind: 'player', side: casterSide }]
    case 'selfUnit':       return []  // sprendžiama effectEngine pagal ctx.sourceUid
    case 'ownPlayer':      return [{ kind: 'player', side: casterSide }]
    case 'enemyPlayer':    return [{ kind: 'player', side: enemyRep }]
    case 'anyPlayer':      return [{ kind: 'player', side: casterSide }, { kind: 'player', side: enemyRep }]
    case 'ownUnit':        return ownU()
    case 'enemyUnit':      return enemyU()
    case 'anyUnit':        return [...ownU(), ...enemyU()]
    case 'ownChampion':    return ownU({ championOnly: true })
    case 'enemyChampion':  return enemyU({ championOnly: true })
    case 'anyChampion':    return [...ownU({ championOnly: true }), ...enemyU({ championOnly: true })]
    case 'ownArtifact':    return ownArt()
    case 'enemyArtifact':  return enemyArt()
    case 'anyArtifact':    return [...ownArt(), ...enemyArt()]
    case 'activeField':    return g.field ? [{ kind: 'field' }] : []
    case 'allOwnUnits':    return ownU({ includeStealth: true })
    case 'allEnemyUnits':  return enemyU({ includeStealth: true }, false)
    case 'allUnits':       return [...ownU({ includeStealth: true }), ...enemyU({ includeStealth: true }, false)]
    case 'allEnemyTargets': return [...enemyU({ includeStealth: true, includeChampion: true }, false), ...enemyArt(), { kind: 'player', side: enemyRep }]
    case 'allOwnTargets':  return [...ownU({ includeStealth: true, includeChampion: true }), ...ownArt(), { kind: 'player', side: casterSide }]
    case 'castSpell':      return []  // specialiai apdorojama effectEngine (burto atšaukimas)
    // Nežinomas / sugadintas target (admin klaida DB) — be taikinių, o ne kritimas (754)
    default:               return []
  }
}

/** Taikinių sąjunga: jei mapping turi targetTypes (keli tipai) – grąžina visų uniją; kitaip – vieno target. */
export function resolveMappingTargets(g: GameState, caster: Side, m: Pick<EffectMapping, 'target' | 'targetTypes'>): ResolvedTarget[] {
  const types = (m.targetTypes && m.targetTypes.length > 0) ? m.targetTypes : [m.target]
  const out: ResolvedTarget[] = []
  const seen = new Set<string>()
  for (const t of types) {
    for (const r of resolveTargets(g, caster, t)) {
      const k = r.kind === 'player' ? 'player:' + r.side : r.kind === 'field' ? 'field' : r.kind + ':' + r.uid
      if (!seen.has(k)) { seen.add(k); out.push(r) }
    }
  }
  return out
}

/** Ar target tipas yra AoE / be pasirinkimo (taikoma visiems iš karto)? */
export function isMultiTarget(t: TargetType): boolean {
  return ['self', 'allOwnUnits', 'allEnemyUnits', 'allUnits', 'allEnemyTargets', 'allOwnTargets', 'activeField'].includes(t)
}

/**
 * Automatinis taikinio parinkimas, kai žaidėjas nesirenka.
 * Deterministinis (be random), nebent allowRandom=true.
 * Žalai – mažiausio HP priešo padaras; gydymui – labiausiai sužeistas savas.
 */

/**
 * Auto-pick'ui: kandidatai tik iš „teisingos" pusės pagal intent'ą. 'harm' → priešų
 * (žaidėjas, padarai, artefaktai), 'help' → savų. Būtina, kai mapping'as taiko
 * anyUnit/anyPlayer/targetTypes sąjungą – kitaip AI (arba chooseAlt auto-taikymas)
 * „žemiausio HP" logika rinkdavosi SAVO padarą (Elementų kamuoliai ir pan.).
 * Jei tinkamos pusės kandidatų nėra – grąžinami visi (senas elgesys).
 */
function preferSide(g: GameState, casterSide: Side, candidates: ResolvedTarget[], intent: 'harm' | 'help'): ResolvedTarget[] {
  const foes = new Set(enemies(g, casterSide)), allies = new Set(friendly(g, casterSide))
  const ok = candidates.filter((t) => t.kind === 'field' || (intent === 'harm' ? foes.has(t.side) : allies.has(t.side)))
  return ok.length > 0 ? ok : candidates
}

export function autoPickTarget(
  g: GameState,
  casterSide: Side,
  candidates: ResolvedTarget[],
  intent: 'harm' | 'help',
  allowRandom?: boolean,
): ResolvedTarget | null {
  if (candidates.length === 0) return null
  candidates = preferSide(g, casterSide, candidates, intent)
  if (allowRandom) return candidates[Math.floor(rng() * candidates.length)]
  const score = (t: ResolvedTarget): number => {
    if (t.kind === 'player') return intent === 'harm' ? 1000 : 999
    if (t.kind === 'field') return 500
    const p = t.side === 'you' ? g.you : g.ai
    const u = p.units.find((x) => x?.uid === t.uid)
    const a = p.artifacts.find((x) => x?.uid === t.uid)
    const hp = u?.hp ?? a?.hp ?? 99
    const maxHp = u?.maxHp ?? a?.maxHp ?? 99
    return intent === 'harm' ? hp : (maxHp - hp) > 0 ? -(maxHp - hp) : 998
  }
  return [...candidates].sort((a, b) => score(a) - score(b))[0]
}


// ── Metrikos / sąlygos / selektoriai (generiniai primityvai) ─────────────────
function countNonNull<T>(arr: (T | null)[]): number { return arr.filter((x) => x != null).length }
function woundedCount(p: { units: (BoardUnit | null)[] }): number {
  return p.units.filter((u): u is BoardUnit => !!u && u.hp < u.maxHp).length
}

/** Apskaičiuoja skaitinę metriką žaidimo būsenoje (caster perspektyva). */
export function metric(g: GameState, caster: Side, src: MetricSource, factionId?: number, cardName?: string): number {
  const me = P(g, caster)
  const foe = P(g, other(caster))
  if (cardName && (src === 'ownUnits' || src === 'enemyUnits' || src === 'allUnits')) {
    const want = cardName.trim().toLowerCase()
    const n = (p: { units: (BoardUnit | null)[] }) => p.units.filter((u) => !!u && u.card.name.trim().toLowerCase() === want).length
    return src === 'ownUnits' ? n(me) : src === 'enemyUnits' ? n(foe) : n(me) + n(foe)
  }
  // 933: padarų skaičius pagal frakciją („už kiekvieną demonų tipo padarą“)
  if (factionId && (src === 'ownUnits' || src === 'enemyUnits' || src === 'allUnits')) {
    const n = (p: { units: (BoardUnit | null)[] }) => p.units.filter((u) => !!u && u.card.factionId === factionId).length
    return src === 'ownUnits' ? n(me) : src === 'enemyUnits' ? n(foe) : n(me) + n(foe)
  }
  switch (src) {
    case 'ownUnits':          return countNonNull(me.units)
    case 'enemyUnits':        return countNonNull(foe.units)
    case 'allUnits':          return countNonNull(me.units) + countNonNull(foe.units)
    case 'ownWoundedUnits':   return woundedCount(me)
    case 'enemyWoundedUnits': return woundedCount(foe)
    case 'ownArtifacts':      return countNonNull(me.artifacts)
    case 'enemyArtifacts':    return countNonNull(foe.artifacts)
    case 'ownHandCards':      return me.hand.length
    case 'enemyHandCards':    return foe.hand.length
    case 'ownGraveyard':      return me.discard.length
    case 'enemyGraveyard':    return foe.discard.length
    case 'ownDeck':           return me.deck.length
    case 'enemyDeck':         return foe.deck.length
    case 'ownHp':             return me.hp
    case 'enemyHp':           return foe.hp
    case 'ownGold':           return me.gold
    case 'enemyGold':         return foe.gold
    case 'turnNumber':        return me.turnNumber
    case 'lastDamageDealt':   return 0   // skaičiuojama efektų grandinėje (effectEngine ctx)
    case 'destroyedTargetsHp':return 0   // skaičiuojama efektų grandinėje (effectEngine ctx)
    case 'destroyedTargetsAtk': case 'targetAtk': case 'targetsHit': case 'sourceAtk': return 0   // 939: ten pat
    case 'ownGraveyardUnits': return me.discard.filter((c) => c.type === 'unit').length
    case 'enemyDeckCurses':   return foe.deck.filter((c) => c.type === 'curse').length
  }
}

export function evalCondition(g: GameState, caster: Side, c: EffectCondition): boolean {
  const m = metric(g, caster, c.source, c.factionId, c.cardName)
  switch (c.op) {
    case 'gte': return m >= c.value
    case 'lte': return m <= c.value
    case 'gt':  return m > c.value
    case 'lt':  return m < c.value
    case 'eq':  return m === c.value
    case 'ne':  return m !== c.value
  }
}

function unitStat(g: GameState, t: ResolvedTarget, sel: TargetSelect): number | null {
  if (t.kind !== 'unit') return null
  const p = P(g, t.side)
  const u = p.units.find((x) => x?.uid === t.uid)
  if (!u) return null
  switch (sel) {
    case 'highestHp': case 'lowestHp':     return u.hp
    case 'highestAtk': case 'lowestAtk':   return u.atk
    case 'highestCost': case 'lowestCost': return u.card.gold
  }
}

/** Pavienio taikinio parinkimas pagal statą (tik unit kandidatams). */
export function pickBySelect(g: GameState, candidates: ResolvedTarget[], sel: TargetSelect): ResolvedTarget | null {
  const scored = candidates
    .map((t) => ({ t, v: unitStat(g, t, sel) }))
    .filter((x): x is { t: ResolvedTarget; v: number } => x.v != null)
  if (scored.length === 0) return null
  const highest = sel.startsWith('highest')
  scored.sort((a, b) => (highest ? b.v - a.v : a.v - b.v))
  return scored[0].t
}

/** Parenka iki N taikinių pagal statą (selektorių). */
export function pickNBySelect(g: GameState, candidates: ResolvedTarget[], sel: TargetSelect, n: number): ResolvedTarget[] {
  const scored = candidates
    .map((t) => ({ t, v: unitStat(g, t, sel) }))
    .filter((x): x is { t: ResolvedTarget; v: number } => x.v != null)
  const highest = sel.startsWith('highest')
  scored.sort((a, b) => (highest ? b.v - a.v : a.v - b.v))
  return scored.slice(0, Math.max(1, n)).map((x) => x.t)
}

/** Parenka iki N taikinių automatiškai (pagal intent) arba atsitiktinai. */
export function autoPickN(g: GameState, casterSide: Side, candidates: ResolvedTarget[], intent: 'harm' | 'help', n: number, allowRandom?: boolean): ResolvedTarget[] {
  if (candidates.length === 0) return []
  candidates = preferSide(g, casterSide, candidates, intent)
  const k = Math.max(1, n)
  if (allowRandom) {
    const a = [...candidates]
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
    return a.slice(0, k)
  }
  const score = (t: ResolvedTarget): number => {
    if (t.kind === 'player') return intent === 'harm' ? 1000 : 999
    if (t.kind === 'field') return 500
    const p = t.side === 'you' ? g.you : g.ai
    const u = p.units.find((x) => x?.uid === t.uid)
    const a = p.artifacts.find((x) => x?.uid === t.uid)
    const hp = u?.hp ?? a?.hp ?? 99
    const maxHp = u?.maxHp ?? a?.maxHp ?? 99
    return intent === 'harm' ? hp : (maxHp - hp) > 0 ? -(maxHp - hp) : 998
  }
  return [...candidates].sort((a, b) => score(a) - score(b)).slice(0, k)
}

/** Filtruoja kandidatus iki nurodyto potipio padarų (case-insensitive). */
export function filterSubtype(g: GameState, candidates: ResolvedTarget[], subtype: string): ResolvedTarget[] {
  const want = subtype.trim().toLowerCase()
  if (!want) return candidates
  return candidates.filter((t) => {
    if (t.kind !== 'unit') return false
    const u = P(g, t.side).units.find((x) => x?.uid === t.uid)
    return !!u && (u.card.subtype ?? '').toLowerCase() === want
  })
}

export function filterFaction(g: GameState, candidates: ResolvedTarget[], factionId: number): ResolvedTarget[] {
  if (!factionId) return candidates
  return candidates.filter((t) => {
    if (t.kind !== 'unit') return false
    const u = P(g, t.side).units.find((x) => x?.uid === t.uid)
    return !!u && u.card.factionId === factionId
  })
}

/** Filtruoja kandidatus iki sužeistų padarų (hp < maxHp). */
/**
 * Ar padaras turi būseną/raktažodį. Vienoje vietoje suvedami trys skirtingi
 * saugojimo būdai: `statuses` žemėlapis (frozen/burning/…), atskiri laukai
 * (shield/stealth) ir `card.keywords` + aurų suteikti (taunt/sprint).
 */
export function unitHasStatus(u: BoardUnit, st: StatusOrKeyword): boolean {
  if (st === 'shield') return !!u.shield
  if (st === 'stealth') return !!u.stealth
  if (st === 'taunt' || st === 'sprint') {
    return u.card.keywords.includes(st) || !!u.auraKw?.includes(st)
  }
  return !!(u.statuses as Record<string, number | undefined>)[st]
}

export function filterStatus(g: GameState, candidates: ResolvedTarget[], st: StatusOrKeyword, mode: 'has' | 'hasNot' = 'has'): ResolvedTarget[] {
  return candidates.filter((t) => {
    if (t.kind !== 'unit') return false          // būsenas turi tik padarai
    const u = P(g, t.side).units.find((x) => x?.uid === t.uid)
    if (!u) return false
    const has = unitHasStatus(u, st)
    return mode === 'hasNot' ? !has : has
  })
}

/**
 * VISI taikinių filtrai vienoje vietoje. Naudoja ir variklis, ir UI – kad
 * žaidėjui rodomi taikiniai sutaptų su tais, kuriuos efektas realiai paveiks.
 */
export function applyTargetFilters(
  g: GameState,
  m: Pick<EffectMapping, 'targetWoundedOnly' | 'targetSubtype' | 'targetFaction' | 'targetFactionMode' | 'targetHasStatus' | 'targetStatusMode'>,
  list: ResolvedTarget[],
): ResolvedTarget[] {
  let out = list
  if (m.targetWoundedOnly) out = filterWounded(g, out)
  if (m.targetSubtype) out = filterSubtype(g, out, m.targetSubtype)
  if (m.targetFaction) {
    const hit = filterFaction(g, out, m.targetFaction)
    out = m.targetFactionMode === 'hasNot' ? out.filter((t) => !hit.includes(t)) : hit
  }
  if (m.targetHasStatus) out = filterStatus(g, out, m.targetHasStatus, m.targetStatusMode ?? 'has')
  return out
}

export function filterWounded(g: GameState, candidates: ResolvedTarget[]): ResolvedTarget[] {
  return candidates.filter((t) => {
    if (t.kind !== 'unit') return false
    const u = P(g, t.side).units.find((x) => x?.uid === t.uid)
    return !!u && u.hp < u.maxHp
  })
}
