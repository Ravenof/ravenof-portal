// ── Tutorial žaidimo varikliukas ──────────────────────────────────────────────
// Grynas TS state machine pagal Ravenof: Antrasis leidimas taisykles
// (src/data/rules.ts). Jokio UI – tik būsena, veiksmai ir įvykių log'as.
// Naudoja mokomasis režimas „Išmokyk mane žaisti" (TutorialGame.tsx).

import { rng } from '@/lib/game/rng'
import type { GameplayConfig, EffectMapping, ZmkCardDef, ZmkMode, ProjectileType, BattleSoundType, SpellType, AttackRestriction, StatusOrKeyword } from '@/lib/game/types'
import { buildZmkDeck } from '@/lib/game/zmkEngine'
import { applyMappings, applyMapping, mappingNeedsSelection, beginTargetCapture, endTargetCapture, type GameApi } from '@/lib/game/effectEngine'
import { activateCurses as curseActivate, buildCurseDeck } from '@/lib/game/curseEngine'
import * as fieldEngine from '@/lib/game/fieldEngine'
import type { BattleFormat } from '@/lib/game/format'
import { resolveSeverity, type ImpactSeverity } from '@/lib/game/impactProfiles'
import { fireTrigger } from '@/lib/game/triggerSystem'
import type { ResolvedTarget } from '@/lib/game/targetResolver'
import { resolveMappingTargets, resolveTargets, applyTargetFilters } from '@/lib/game/targetResolver'
import { t } from '@/lib/i18n/core'
import { defaultChampionSkillIcon, defaultChampionSkillName } from './championSkillIcons'

export type Side = 'you' | 'ai' | 'ally' | 'foe2'  // 1v1: you/ai; 2v2 komandos: A={you,ally} B={ai,foe2}
export type TeamId = 'A' | 'B'
export type TeamConfig = { id: TeamId; seatIds: Side[]; hp: number; maxHp: number; sharedHp: boolean }
export type TutCardType = 'unit' | 'spell' | 'artifact' | 'reaction' | 'field' | 'champion' | 'curse'
export type TutKeyword = 'sprint' | 'taunt' | 'shield' | 'stealth' | 'battlecry' | 'lastwish'
export type TutStatus = 'frozen' | 'stunned' | 'burning' | 'poisoned' | 'silenced' | 'blessed'

export const STATUS_META: Record<TutStatus, { icon: string; name: string }> = {
  frozen:   { icon: '❄', name: 'Sušaldytas' },
  stunned:  { icon: '✦', name: 'Apsvaigintas' },
  burning:  { icon: '🔥', name: 'Degantis' },
  poisoned: { icon: '☠', name: 'Apnuodytas' },
  silenced: { icon: '🔇', name: 'Nutildytas' },
  blessed:  { icon: '🕊', name: 'Palaimintas' },
}

export const KEYWORD_META: Record<TutKeyword, { icon: string; name: string }> = {
  sprint:    { icon: '▶', name: 'Sprintas' },
  taunt:     { icon: '⊙', name: 'Pasišaipymas' },
  shield:    { icon: '✦★', name: 'Magiškasis skydas' },
  stealth:   { icon: '◑', name: 'Sėlinimas' },
  battlecry: { icon: '📣', name: 'Kovos šūksnis' },
  lastwish:  { icon: '🕯', name: 'Paskutinis noras' },
}

// Iš kortos teksto atpažintas efektas (supaprastintas)
export type ParsedEffect = {
  damage?: number
  aoe?: boolean          // žala visiems priešininko padarams
  heal?: number
  draw?: number
  gold?: number
  buffAtk?: number
  buffHp?: number
  status?: TutStatus
  coinflip?: boolean
  targeted: boolean      // ar reikia pasirinkti taikinį
}

export type TutCard = {
  id: string
  uid: string
  name: string
  image: string | null
  gold: number
  attack: number | null
  health: number | null
  type: TutCardType
  subtype?: string | null   // ZOMBIE / GOBLIN / DEMON ir pan.
  championGroup?: string | null  // čempiono šeima (3 fazės dalinasi)
  championPhase?: number | null  // kuri fazė (1/2/3) yra ši korta
  keywords: TutKeyword[]
  effectText: string
  rarityColor: string
  rarityName?: string | null
  factionColor: string
  factionId?: number | null
  factionName?: string | null
  effect: ParsedEffect | null
  /** Admin gameplay konfigūracija (cards.gameplay JSONB) */
  gameplay?: GameplayConfig | null
  /** Aktyvūs mapping'ai (iš gameplay; tuščia = legacy teksto parserio kelias) */
  mappings?: EffectMapping[]
  /** Adminui: kortai reikia suvesti efektų mapping'ą */
  needsMapping?: boolean
  /** resurrectSelf su oncePerGame: ar prisikėlimas jau panaudotas šiame žaidime */
  _resurrectUsed?: boolean
  /** 939 (Atsitraukimas): kitą kartą iškviestas gaus Magiškąjį skydą. */
  nextSummonShield?: boolean
  /** Kosmetinis kortos efektas (silver/gold/reverse/holo/prism) – taisyklių NEVEIKIA; keliauja su korta per PvP state. */
  finish?: 'silver' | 'gold' | 'reverse' | 'holo' | 'prism'
}

export const PERMANENT = 9999

export type BoardUnit = {
  uid: string
  card: TutCard
  atk: number
  hp: number
  maxHp: number
  shield: boolean
  stealth: boolean
  // būsena -> savininko ėjimo nr., po kurio ji pašalinama (PERMANENT = kol pašalins efektas)
  statuses: Partial<Record<TutStatus, number>>
  summonedOnTurn: number   // globalTurn kada iškviestas
  attacksUsed: number
  isChampion: boolean
  phase: number            // čempiono fazė (1-3)
  abilityUsed: boolean
  /** Pažymėtas žūčiai (doomTargetAtTurnEnd): žūsta savininko ėjimo pabaigoje */
  doomTurnEnd?: boolean
  auraAtk?: number         // šiuo metu pritaikytas auros ATK priedas (perskaičiuojamas)
  auraHp?: number          // šiuo metu pritaikytas auros HP priedas (perskaičiuojamas)
  auraKw?: TutKeyword[]     // auros suteikti raktažodžiai (taunt/sprint; perskaičiuojami)
  auraSilence?: boolean     // ar nutildymą suteikė aura (kad strip jį nuimtų)
  auraCantAttack?: boolean  // aura blokuoja atakas
  auraIgnoreTaunt?: boolean // aura leidžia ignoruoti priešo Pasišaipymą
  auraShield?: boolean      // skydą suteikė aura
  auraStealth?: boolean     // sėlinimą suteikė aura
  auraStatusImmune?: TutStatus[] // aura blokuoja ŠIAS būsenas (perskaičiuojama; union iš visų šaltinių)
  auraStatusApplied?: TutStatus[] // auros uždėtos būsenos (strip'inamos perskaičiuojant auras)
  summonedFrom?: 'play' | 'hand' | 'deck' | 'graveyard'  // iš kur padaras pateko į lauką (aurų „tik iš kapinyno" filtrui)
  tempBuffs?: { atk: number; hp: number; kind: 'endOfTurn' | 'untilNextTurn' | 'thisAttack'; turn: number }[]  // laikini buff'ai (nuiminėjami ėjimo riboje / po atakos)
  tempKw?: { kw: 'taunt' | 'stealth' | 'shield' | 'sprint'; turn: number }[]  // 939: raktažodžiai iki kito savo ėjimo pradžios
  guardAtk?: { atk: number; turn: number }  // 939: ataka tik ginantis, iki kito savo ėjimo pradžios
  control?: { from: Side; kind: 'endOfTurn' | 'untilNextTurn'; turn: number }  // laikinai perimta kontrolė (takeControl); from = kam grąžinti, turn = valdytojo turnNumber
  /** 939: papildomos atakos ŠĮ ėjimą (Kontrpuolimas, Ugninė valia); turn = globalTurn. */
  bonusAttacks?: { n: number; turn: number; unitsOnly: boolean; noRetaliation: boolean }
  /** 939: vienu smūgiu patiria ne daugiau kaip max, kol lauke yra src (Seras Goldbergeris). */
  dmgCap?: { max: number; src: string }
  /** secondAttackVsShield: kurį SAVO ėjimo numerį jau buvo grąžinta ataka (1×/ėjimą). */
  extraShieldAttackTurn?: number
  /** oncePerTurn mapping'ai: raktas (trigeris:indeksas) → globalTurn, kada paskutinį kartą suveikė. */
  onceFired?: Record<string, number>
}

export type BoardArtifact = { uid: string; card: TutCard; hp: number; maxHp: number }
export type ReactionSlot = { uid: string; card: TutCard; paid: number }

export type ZmkValue = '+0' | '+1' | '-1' | '+2' | '-2' | 'x2' | 'x0'

export type PlayerState = {
  /** Nuovargis: kiek kartu bandyta traukti is tuscios kalades (zala 1, 2, 3, ...) */
  fatigue?: number
  side: Side
  hp: number
  maxHp: number
  deck: TutCard[]
  hand: TutCard[]
  discard: TutCard[]
  units: (BoardUnit | null)[]      // 5 vietos
  artifacts: (BoardArtifact | null)[] // 2 vietos
  reactions: (ReactionSlot | null)[]  // 3 vietos
  zmk: ZmkValue[]
  zmkGrave: ZmkValue[]
  gold: number
  turnNumber: number               // kelintas ŠIO žaidėjo ėjimas
  discardedForGold: boolean
  /** Prakeiksmų side deck (Demonų mechanika) */
  curses: TutCard[]
  /** Atakų skaičius šį ėjimą (lauko limitui) */
  attacksThisTurn: number
  /** Ar šio ėjimo pirmos žalos sumažinimas (field pasyvas) jau panaudotas */
  fieldDamageReducedThisTurn: boolean
  /** Kito burto aukso nuolaida (Archimagas Lisarijus). Panaudojama vieną kartą. */
  spellDiscountNext: number
  /** Burtų žalos priedas (charakterio onCast trigger'is +X). Kaupiasi. */
  spellDamageBonus: number
  /** Aukso bauda, taikoma šio žaidėjo kito ėjimo pradžioje (priešo efektas). */
  goldPenaltyNextTurn: number
  /** Auksas, gaunamas KITO ėjimo pradžioje (gainGoldNextTurn). */
  goldBonusNextTurn: number
  /** Frakciju id, kuriu padarus iskvietei SI ejima (papildomu ataku salygai). */
  summonedFactionsThisTurn: number[]
  /** ŽMK reikšmių pakeitimai iki ėjimo pabaigos (remapZmkValue): '+1' -> '+2' ir pan. */
  zmkRemap?: Partial<Record<ZmkValue, ZmkValue>>
  /** Tyli nesėkmių apsauga: praeitas ŽMK traukimas buvo neigiamas (-1/-2/×0),
   *  todėl sekantis PRIVALO būti +0 arba geresnis. Žaidėjui nerodoma. */
  zmkPity?: boolean
  /** Sekančios kortos kainos modifikatoriai (cardCostMod). Kiekvienas suvartojamas, kai sužaidžiama atitinkama korta. */
  nextCardCostMods: { delta: number; cardType: string | null }[]
  /** Šio ėjimo visų kortų nuolaida (turnCostDiscount): kaina −amount, bet ne žemiau floor. Nuimama ėjimo pabaigoje. */
  turnCostDiscount?: { amount: number; floor: number }
  /** 939 (Nekromanto žvilgsnis): vieną iš šių kortų šį ėjimą galima panaudoti nemokamai. */
  freeOne?: string[]
  /** 939 (Kraujo duoklė): jei šį ėjimą išleis visą auksą – gaus žalos. */
  goldEmptyPenalty?: { dmg: number; src: string }[]
}

export type GameEventType =
  | 'start' | 'startTurn' | 'draw' | 'gold' | 'handBurn' | 'deckEmpty' | 'fatigue' | 'mulligan'
  | 'play' | 'battlecry' | 'spell' | 'artifact' | 'reactionSet' | 'field' | 'returnHand'
  | 'attack' | 'zmk' | 'zmkReshuffle' | 'damage' | 'heal' | 'death' | 'lastwish'
  | 'status' | 'buff' | 'discardGold' | 'endTurn' | 'win'
  | 'champion' | 'evolve' | 'ability' | 'reactionTrigger' | 'coin' | 'curse' | 'blocked'
  | 'fxSource'

export type GameEvent = {
  t: GameEventType
  side: Side
  /** FX marker (fxSource): šis efektas – TIKRAS AoE (visa zona) → zoninis efektas be projektilų */
  aoe?: boolean
  /** FX marker: ne žalos efektas visai zonai (efekto tipas), parinktas AoE efektas ir paveikti padarai. */
  aoeKind?: string
  aoeFx?: string
  aoeUids?: string[]
  /**
   * i18n raktas (`battleLog.*`). Log'as saugomas STRUKTŪRIŠKAI – tekstas
   * sugeneruojamas render'e (eventText), tad pakeitus kalbą persirenderuoja
   * ir istoriniai įrašai. Naujuose įvykiuose `key` yra privalomas de facto.
   */
  key?: string
  /** Interpoliacijos parametrai. Reikšmė su `$t:` prefiksu išsprendžiama kaip vertimo raktas. */
  params?: Record<string, string | number>
  /** @deprecated Paliktas tik atgaliniam suderinamumui (seni įrašai / 2v2). Naudok key+params. */
  msg?: string
  cardName?: string
  value?: number
  zmk?: ZmkValue
  /** Pranašumo/nepalankumo traukimas: abi ŽMK reikšmės + kuri panaudota. */
  zmkPair?: [ZmkValue, ZmkValue]
  zmkPicked?: ZmkValue
  bias?: RollBias
  status?: TutStatus
  /** Status VFX sistema: struktūrizuotas būsenos įvykis (žr. statusVfx.ts) */
  statusEvt?: 'apply' | 'trigger' | 'remove' | 'destroy'
  /** Status VFX: platesnis nei TutStatus (shield/stealth/control/...) */
  statusId?: string
  coin?: 'green' | 'red'
  /** Įvykis kilo iš REAKCIJOS efekto. UI tokiems nekartoja krypties projektilo –
   *  taikymą jau parodė grandinės animacija (rodomas tik rezultatas). */
  viaReaction?: boolean
  /** Įvykis kilo iš ŽMK/raktažodžio SCENOS su vartais (scene FX): UI nešauna
   *  projektilo ir nedelsia — skrydį/antspaudą jau parodė scena, rodomas tik rezultatas. */
  viaScene?: boolean
  /** Scenų FX: šis fxSource yra TRIGERIO (onTurnStart/onCast/...) paskelbimas → trigerio scena. */
  kw?: 'trigger'
  /**
   * Smūgio svoris (game-feel fazė 4). Skaičiuojamas PO ŽMK, iš galutinės žalos
   * ir taikinio maxHP. UI iš jo paima hit-stop, purtymo lygį, garsą ir skaičiaus
   * stilių. PvP svečias gauna tą pačią reikšmę per tą patį žurnalą — jokio
   * papildomo broadcast lauko.
   */
  severity?: ImpactSeverity
  /** Animacijoms: šaltinis (kortos uid arba žaidėjas) */
  src?: { side: Side; uid?: string }
  /** Animacijoms: taikinys */
  tgt?: { kind: 'player' | 'unit' | 'artifact' | 'field'; side?: Side; uid?: string }
  projectile?: ProjectileType
  /** Admin parinktas smūgio FX (EffectMapping.fxImpact) – keliauja žurnalu kaip `projectile`. */
  fxImpact?: string
  sound?: BattleSoundType
  fromZone?: 'hand' | 'deck' | 'graveyard'
  /** Čempiono skill kino pop-up: kuris skill (0..2) panaudotas. */
  skillIndex?: number
}

/** Trumpalaikis ŽMK traukimo kontekstas (atakos/burto pranašumui/nepalankumui). */
export type RollBias = 'normal' | 'advantage' | 'disadvantage'
export type RollContext =
  | { kind: 'attack'; actor: Side; attackerUid?: string; poisonedSides?: Partial<Record<Side, boolean>>; blessedSides?: Partial<Record<Side, boolean>> }
  | { kind: 'spell'; actor: Side; spellType?: SpellType }

export type TargetRef =
  | { kind: 'player'; side: Side }
  | { kind: 'unit'; side: Side; uid: string }
  | { kind: 'artifact'; side: Side; uid: string }

export type GameState = {
  you: PlayerState
  ai: PlayerState
  active: Side
  field: { card: TutCard; owner: Side } | null
  globalTurn: number
  winner: Side | null
  log: GameEvent[]
  /** Kovos formatas (fazė „Klasika"): 'classic' = be ŽMK. Nenurodyta = 'zmk' (seni snapshot'ai). */
  format?: BattleFormat
  /** ŽMK režimas: 'auto' – automatinis, 'draw' – žaidėjas atverčia pats */
  zmkMode: ZmkMode
  /** ŽMK kortų definicijos (value -> pavadinimas/aprašymas, iš zmk_cards) */
  zmkDefs: Record<string, ZmkCardDef>
  /** Laukiantis „peržiūrėk N → pasirink K" pasirinkimas (žaidėjui) */
  pendingPeek?: PendingPeek | null
  /** Laukiantis kaladės viršaus pertvarkymas (arrangeEnemyDeckTop) */
  pendingArrange?: PendingArrange | null
  /** Laukianti kaladės viršaus peržiūra (tik skaitymui) */
  pendingReveal?: PendingReveal | null
  /** Laukiantis iškvietimo pasirinkimas (žaidėjas renkasi kortą) */
  pendingSummon?: PendingSummon | null
  /** Mulligan fazė žaidimo pradžioje (tik ne-PvP): kol ne null, ėjimai neprasidėję */
  pendingMulligan?: { you?: boolean; ai?: boolean; auto?: boolean } | null
  /** Laukiantis „pasirink 1 iš kelių" / tutor pasirinkimas */
  pendingChoice?: PendingChoice | null
  /** Laukiantis efekto kopijavimas iš kapinyno (#5) */
  pendingCopy?: PendingCopy | null
  pendingReturn?: { side: Side } | null   // laukas: ėjimo pradžioje grąžink savo padarą į ranką (žaidėjas renkasi)
  /** Atidėti prisikėlimai (resurrectSelf su resurrectTiming ≠ 'immediate'). */
  pendingResurrect?: PendingResurrect[]
  // Special summon battlecry, kuriam reikia RANKINIO taikinio: korta švyti,
  // paspaudus renkamasi taikinys (resolveBattlecry). idx = mapping indeksai kortoje.
  pendingBattlecry?: { side: Side; uid: string; rounds: number; idx: number[] } | null
  /** Paskutinis noras, kuriam žaidėjas renkasi taikinį(-ius) (mappings vykdomi po vieną per resolveLastwish). */
  pendingLastwish?: { side: Side; cardName: string; mappings: EffectMapping[]; /** 939: kieno efektas (eilė atitinka mappings); turn – ėjimo pradžios / sunaikinimo efektas, ne Paskutinis noras */ names?: { card: string; turn?: boolean; uid?: string }[] } | null
  /** Trumpalaikis ŽMK traukimo kontekstas (nevalomas tarp veiksmų – išvalomas kiekvieno veiksmo pradžioje) */
  rollContext?: RollContext | null
  /** Paskutinis mill (UI animacijai: kortos iš kaladės į kapinyną) */
  lastMill?: { id: number; side: Side; cards: TutCard[] } | null
  /** Žaidžiamas burtas atšauktas reakcija (onAnyCast „castSpell" taikinys) – efektas nevyksta. */
  /** Nuoseklių Kovos šūksnio iškvietimų grandinė (stack; [0] = vykdomas kadras).
   *  Kol netuščia – žaidėjo įvestis užrakinta, o UI kas BATTLECRY_SEQUENTIAL_SUMMON_DELAY_MS
   *  siunčia `advanceSummon` veiksmą, kuris įrašo VIENĄ padarą į mūšio būseną. */
  summonChain?: SummonChainFrame[] | null
  /** Reakcijų animacijos vartai: kiekvienam suveikusiam reakcijos efektui – kadras su
   *  būsenos snapshot'u PRIEŠ tą efektą. UI rodo snapshot'ą, groja grandinės animaciją ir
   *  tik po jos parodo kitą (jau pritaikytą) būseną. Gameplay skaičiavimas nepakinta. */
  reactionGates?: ReactionGate[] | null
  /** PvP: 'ai' pusę valdo žmogus (svečias) – pasirinkimo langai kuriami ir jam (752). */
  humanAi?: boolean
  spellCountered?: boolean
  // ── 2v2 komandinis sluoksnis (adityvus; 1v1 šių nenaudoja) ──
  mode?: '1v1' | '2v2'
  teams?: Record<TeamId, TeamConfig>
  activeTeam?: TeamId
  extraSeats?: Partial<Record<Side, PlayerState>>
  winnerTeam?: TeamId | null
}

export type PendingPeek = { caster: Side; victim: Side; choose: number; cards: TutCard[]; toHand?: boolean; /** 939: pasirinktos – į kaladę, tada traukti N */ toDeck?: { draw: number } }
/** Laukiantis priešo kaladės viršaus pertvarkymas: žaidėjas nustato eilę. */
export type PendingArrange = { caster: Side; victim: Side; cards: TutCard[] }
/** title/titleParams = i18n raktas + parametrai (tekstas gimsta render'e per ltext()). */
export type PendingReveal = { caster?: Side; whoseDeck: Side; title: string; titleParams?: Record<string, string | number>; cards: TutCard[] }
export type PendingSummon = {
  caster: Side; choose: number
  /** side (933) – kieno kapinynas, jei ne caster'io (Mirties šauksmas renkasi iš abiejų pusių sunaikintų). */
  options: { card: TutCard; zone: 'hand' | 'deck' | 'discard'; side?: Side }[]
  /** 933: „tada“ efektai iškviestam padarui – vykdomi tik po pasirinkimo. */
  after?: EffectMapping[]
  afterSource?: { name: string; uid?: string }
}
export type PendingChoice = {
  caster: Side
  chooser?: Side
  sourceName: string
  /** i18n raktas (+ params) – NE gatavas tekstas. */
  title: string
  titleParams?: Record<string, string | number>
  kind: 'effect' | 'tutorHand'
  /** 939: kortos, kuri siūlo pasirinkimą, uid („šis padaras gauna …“). */
  sourceUid?: string
  /** tutorHand: kur keliauja pasirinkta korta (numatyta – ranka). 'deck' = iš kapinyno į kaladę (Elvira Melvija). */
  dest?: 'hand' | 'deck'
  /** dest='deck': kiek kortų dar liko pasirinkti (įskaitant šią). */
  remaining?: number
  /** dest='deck': kortos tipo filtras kitam pasirinkimui. */
  filterCardType?: string
  options: { label: string; sub?: string }[]
  branches?: EffectMapping[][]
  cards?: TutCard[]
}

export type PendingCopy = { caster: Side; sourceUid: string; sourceName: string; options: { card: TutCard; side: Side }[]; mode?: 'copy' | 'lastwish' | 'cast'; repeatOnDeath?: boolean; castFilter?: 'battlecry' | 'lastwish'; glwActivateNow?: boolean }

/** Atidėtas prisikėlimas: padaras jau kapinyne, grįš nurodytu momentu. */
export type PendingResurrect = {
  side: Side                       // kieno pusėje prisikels
  card: TutCard                    // kortos šaltinis (iš kapinyno pašalinamas prikeliant)
  hp1: boolean                     // prisikelia su 1 HP
  atkMod?: number                  // ATK pokytis prisikėlus (+/−)
  hpMod?: number                   // HP pokytis prisikėlus (+/−)
  statuses?: TutStatus[]           // būsenos, uždedamos prisikėlus
  when: 'endOfTurn' | 'startOfNextTurn'
  /** Ėjimo numeris (savininko), kuriame padaras žuvo — kad 'startOfNextTurn' nesuveiktų tą patį ėjimą. */
  diedOnTurn: number
}

// ── Pagalbinės ────────────────────────────────────────────────────────────────

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Ar šią pusę valdo ŽMOGUS (renkasi pop-up'uose / taikinius). 'you' – visada; 'ai' – tik PvP (g.humanAi). */
export function human(g: GameState, s: Side): boolean { return s === 'you' || (s === 'ai' && !!g.humanAi) }
export function other(s: Side): Side { return s === 'you' ? 'ai' : 'you' }
export function P(g: GameState, s: Side): PlayerState { return g.extraSeats?.[s] ?? (s === 'you' ? g.you : g.ai) }

/** Visi žaidėjų seat'ai (1v1: you/ai; 2v2: 4). */
export function allSeats(g: GameState): Side[] { return g.teams ? [...g.teams.A.seatIds, ...g.teams.B.seatIds] : ['you', 'ai'] }
export function teamOfSeat(g: GameState, s: Side): TeamId { if (g.teams) return g.teams.A.seatIds.includes(s) ? 'A' : 'B'; return s === 'you' ? 'A' : 'B' }
function sameTeam(g: GameState, a: Side, b: Side): boolean { return teamOfSeat(g, a) === teamOfSeat(g, b) }
export function friendlySeats(g: GameState, s: Side): Side[] { if (g.teams) return g.teams[teamOfSeat(g, s)].seatIds; return [s] }
export function enemySeats(g: GameState, s: Side): Side[] { if (g.teams) { const t = teamOfSeat(g, s); return g.teams[t === 'A' ? 'B' : 'A'].seatIds }; return [other(s)] }
export function teamConfig(g: GameState, t: TeamId): TeamConfig | undefined { return g.teams?.[t] }

/** >0 – vykdomi reakcijos efektai (jų log įvykiai žymimi `viaReaction`). */
let reactionFxDepth = 0
function log(g: GameState, e: GameEvent) {
  if (reactionFxDepth > 0 && e.viaReaction === undefined) e.viaReaction = true
  // FX perdavimas: admin parinktas smūgis (EffectMapping.fxImpact) pasiekia žalos/gydymo/buff'o/statuso įvykius.
  // Laukas atsiranda TIK kai mapping'e jis nustatytas – esami žurnalai ir fixtures nesikeičia.
  if (e.fxImpact === undefined && (e.t === 'damage' || e.t === 'heal' || e.t === 'buff' || e.t === 'status')) {
    const fi = (g as unknown as { __fxImpact?: string }).__fxImpact
    if (fi) e.fxImpact = fi
  }
  g.log.push(e)
  if (sceneGates && reactionFxDepth === 0) maybeSceneGate(g, e)
}

// ── Scenų FX vartai (ŽMK skrydis + Kovos šūksnis / Paskutinis noras / Trigeris) ──
// Įjungus, variklis ties raktažodžio paskelbimu ir ties kiekvienu ŽMK traukimu
// daro snapshot'ą PRIEŠ efektą ir deda kadrą į `g.reactionGates` (tas pats
// mechanizmas kaip reakcijų grandinė). UI rodo snapshot'ą, groja sceną, tada
// commit'ina tikrą būseną. Išjungus (testai, 2v2, senas klientas) — elgsena 704.
let sceneGates = false
export function setSceneGatesEnabled(on: boolean) { sceneGates = !!on }
export function isSceneGatesEnabled(): boolean { return sceneGates }
/** Paskutinio ŽMK traukimo duomenys (rollDamage → zmkGate). */
let lastRoll: { value: ZmkValue; pair?: [ZmkValue, ZmkValue]; picked?: ZmkValue } | null = null
/** Ar žalos/ŽMK įvykis eina per sceną (reakcijų viduje — ne: ten grandinė). */
const vs = () => (sceneGates && reactionFxDepth === 0 ? true : undefined)

function maybeSceneGate(g: GameState, e: GameEvent) {
  let kind: SceneGateKind | null = null
  if (e.t === 'battlecry' && e.src?.uid && (e.key === 'battleLog.battlecry' || e.key === 'battleLog.battlecryRepeat' || e.key === 'battleLog.killEffect')) kind = 'battlecry'
  else if (e.t === 'lastwish' && e.key === 'battleLog.lastWish') kind = 'lastwish'
  else if (e.kw === 'trigger') kind = 'trigger'
  if (!kind) return
  const id = storeReactionSnapshot(g)
  ;(g.reactionGates ??= []).push({
    id, snapshotId: id, atLog: g.log.length, side: e.side, kind,
    sourceUid: e.src?.uid, sourceName: e.cardName,
    reactionUid: e.src?.uid ?? '', reactionCardName: e.cardName ?? '',
  })
}

/** ŽMK traukimo vartai: gretimi traukimai (AoE, atgalinė žala) jungiami į VIENĄ
 *  kadrą (viena vėduoklė iš kaladės, vienas snapshot'as prieš pirmą žalą). */
function zmkGate(g: GameState, actor: Side, target: TargetRef, dmg: number) {
  if (!sceneGates || !lastRoll || reactionFxDepth > 0) { lastRoll = null; return }
  const draw: ZmkDraw = { side: actor, target, value: lastRoll.value, pair: lastRoll.pair, picked: lastRoll.picked, dmg }
  lastRoll = null
  const last = g.reactionGates?.[g.reactionGates.length - 1]
  if (last && last.kind === 'zmk' && last.draws) { last.draws.push(draw); return }
  const id = storeReactionSnapshot(g)
  ;(g.reactionGates ??= []).push({ id, snapshotId: id, atLog: g.log.length, side: actor, kind: 'zmk', draws: [draw], reactionUid: '', reactionCardName: '' })
}
/** Rakto šoninis sufiksas: 2v2 seat'ai suvedami į „tu" / „priešininkas". */
const SK = (s: Side) => (s === 'you' || s === 'ally' ? 'you' : 'ai')
/** Vertimo rakto nuoroda param'e (išsprendžia eventText). */
const tref = (key: string) => `$t:${key}`

// ── Kortos teksto atpažinimas (lietuviškas tekstas → ParsedEffect) ────────────

export function parseEffect(text: string | null | undefined): ParsedEffect | null {
  if (!text) return null
  const t = text.toLowerCase()
  const e: ParsedEffect = { targeted: false }
  let any = false

  const dmg = t.match(/(\d+)\s*(?:bazin\w*\s*)?žal/)
  if (dmg) { e.damage = parseInt(dmg[1], 10); any = true }
  if (e.damage && /vis\w*\s+(?:priešinink\w*\s+)?padar/.test(t)) e.aoe = true

  const heal = t.match(/(?:gydo|atkuria|atgauna|pagydo)\D{0,12}(\d+)/)
  if (heal) { e.heal = parseInt(heal[1], 10); any = true }

  const draw = t.match(/(?:i?š?trauk\w*)\s*(\d+)?\s*kort/)
  if (draw) { e.draw = draw[1] ? parseInt(draw[1], 10) : 1; any = true }

  const gold = t.match(/\+?\s*(\d+)0{1,2}\s*auks/) // 100/200... aukso
  if (gold) { const m = t.match(/(\d+)\s*auks/); if (m) { e.gold = parseInt(m[1], 10); any = true } }

  const ba = t.match(/\+(\d+)\s*atk/)
  if (ba) { e.buffAtk = parseInt(ba[1], 10); any = true }
  const bh = t.match(/\+(\d+)\s*(?:hp|gyvyb)/)
  if (bh) { e.buffHp = parseInt(bh[1], 10); any = true }

  if (/sušald/.test(t)) { e.status = 'frozen'; any = true }
  else if (/apsvaig/.test(t)) { e.status = 'stunned'; any = true }
  else if (/padeg|degim|degant/.test(t)) { e.status = 'burning'; any = true }
  else if (/nuod/.test(t)) { e.status = 'poisoned'; any = true }
  else if (/nutild/.test(t)) { e.status = 'silenced'; any = true }
  else if (/palaimin/.test(t)) { e.status = 'blessed'; any = true }

  if (/monet\w*\s*met/.test(t)) { e.coinflip = true; any = true }

  if (!any) return null
  e.targeted = !e.aoe && (e.damage !== undefined || e.status !== undefined || e.buffAtk !== undefined || e.buffHp !== undefined)
  return e
}

/**
 * Raktažodis tekste NE visada reiškia pačios kortos savybę. Du atvejai, kai jis
 * kalba apie ką kita:
 *  • TAIKINYS      – „sunaikina padarą SU Pasišaipymu", „visus PRIEŠO padarus…"
 *  • SĄLYGA/DOVANA – „KOL šis vienintelis lauke, jis gauna Sėlinimą" (suteikiama
 *                    auros, ne statiškai; kitaip padaras Sėlinimą turėtų visada)
 * Tikrinama SAKINIO ribose, nes „kol" nuo raktažodžio gali skirti daug žodžių.
 */
const TARGET_CUES = /\bsu\b|turint\w*|\bturi\b|\bturinči\w*|priešo|priešinink\w*|\bvisus\b|\bvisiems\b|\bvisi\b|kiekvien\w*|\bkuri\w*\b|\bbe\b|neturi\w*|\benemy\b|\bwith\b|\ball\b|\bwithout\b|that\s+ha\w*|having/
const CONDITION_CUES = /\bkol\b|\bjei\b|\bjeigu\b|\bkai\b|\bwhile\b|\bif\b|\bwhen\b|\bas long as\b/

/** Ar raktažodis tekste minimas kaip PAČIOS kortos statinė savybė. */
function mentionsOwnTrait(text: string, re: RegExp): boolean {
  const rx = new RegExp(re.source, 'g')
  let m: RegExpExecArray | null
  while ((m = rx.exec(text)) !== null) {
    // sakinio, kuriame yra paminėjimas, pradžia
    const cut = Math.max(text.lastIndexOf('.', m.index), text.lastIndexOf(';', m.index), text.lastIndexOf('!', m.index))
    const sentence = text.slice(cut + 1, m.index)
    if (!TARGET_CUES.test(sentence) && !CONDITION_CUES.test(sentence)) return true
  }
  return false
}

export function detectKeywords(keywordNames: string[], text: string | null | undefined): TutKeyword[] {
  // Aiškus DB raktažodžių sąrašas – VISADA patikimas šaltinis.
  const names = keywordNames.join(' ').toLowerCase()
  const body = (text ?? '').toLowerCase()
  const out: TutKeyword[] = []

  // Statiniai raktažodžiai: iš sąrašo bet kada, iš teksto – tik jei tai kortos savybė.
  const staticKw: [TutKeyword, RegExp][] = [
    ['sprint', /sprint|aggressive/],
    ['taunt', /pasišaip|taunt/],
    ['shield', /magišk\w*\s*skyd|divine shield/],
    ['stealth', /sėlin|stealth/],
  ]
  for (const [kw, re] of staticKw) {
    if (re.test(names) || mentionsOwnTrait(body, re)) out.push(kw)
  }

  // Gebėjimų žymos rašomos kaip antraštė („Kovos šūksnis: …“), tad tekstas čia tinka.
  if (/kovos šūksn|battlecry/.test(names + ' ' + body)) out.push('battlecry')
  if (/paskutin\w*\s*nor|deathrattle/.test(names + ' ' + body)) out.push('lastwish')
  return out
}

export function mapCardType(typeName: string | null | undefined, isChampion: boolean): TutCardType {
  if (isChampion) return 'champion'
  const t = (typeName ?? '').toLowerCase()
  if (/čempion|champion/.test(t)) return 'champion'
  if (/burt|spell|kerai/.test(t)) return 'spell'
  if (/artefakt|relic|structure|statin/.test(t)) return 'artifact'
  if (/reak/.test(t)) return 'reaction'
  if (/lauk|field/.test(t)) return 'field'
  if (/prakeik|curse/.test(t)) return 'curse'
  return 'unit'
}

// ── Žaidimo kūrimas ───────────────────────────────────────────────────────────

function mkPlayer(side: Side, deck: TutCard[], zmkPile: ZmkValue[], curses: TutCard[]): PlayerState {
  return {
    side, hp: 40, maxHp: 40,
    deck: shuffle(deck), hand: [], discard: [],
    units: [null, null, null, null, null],
    artifacts: [null, null],
    reactions: [null, null, null],
    zmk: zmkPile, zmkGrave: [],
    gold: 0, turnNumber: 0, discardedForGold: false,
    curses, attacksThisTurn: 0, fieldDamageReducedThisTurn: false,
    spellDiscountNext: 0, spellDamageBonus: 0, goldPenaltyNextTurn: 0, goldBonusNextTurn: 0, summonedFactionsThisTurn: [], nextCardCostMods: [],
  }
}

export type CreateGameOpts = {
  /** ŽMK kortos iš zmk_cards lentelės (admin). Nenurodyta – oficiali sudėtis. */
  zmkDefs?: ZmkCardDef[] | null
  /** Prakeiksmų side deck kortos (curse tipo kortos iš DB) — 'you' pusei */
  curseCards?: TutCard[]
  /** AI/priešininko NUOSAVA prakeiksmų šoninė kaladė. Nenurodžius — fallback į
   *  curseCards (senas bendras pool'as: DEMO/testai). Perduok [] jei priešininkas
   *  prakeiksmų NETURI (pvz. ne demonų starter kaladė). */
  curseCardsAi?: TutCard[]
  /** Mulligan žaidimo pradžioje. PvP: host'as autoritetingas (shuffle tik jo pusėje),
   *  svečias sprendžia per NetAction 'mulligan' — žr. mulliganBothManual. */
  mulligan?: boolean
  /** PvP: mulligan abiem pusem RANKINIS (aiMulligan nekvieciamas; laukiama NetAction) */
  mulliganBothManual?: boolean
  /** PvP: 'ai' pusę valdo žmogus – jam kuriami pasirinkimo langai (žr. GameState.humanAi). */
  humanAi?: boolean
  /** Kovos formatas: 'classic' = be ŽMK (žala = kortų vertės, ŽMK kaladė tuščia). Numatyta 'zmk'. */
  format?: BattleFormat
}

/** Sukuria žaidimą: tu prieš AI su ta pačia (veidrodine) kalade. */
export function createGame(deckYou: TutCard[], deckAi: TutCard[], first: Side, opts?: CreateGameOpts): GameState {
  clearReactionSnapshots()
  const classic = opts?.format === 'classic'
  const zmkYou = buildZmkDeck(opts?.zmkDefs)
  const zmkAi = buildZmkDeck(opts?.zmkDefs)
  const curseCards = opts?.curseCards ?? []
  const g: GameState = {
    // KLASIKA: ŽMK kaladės tuščios — rollDamage grąžina bazinę žalą dar prieš traukimą.
    you: mkPlayer('you', deckYou, classic ? [] : zmkYou.pile, buildCurseDeck(curseCards, 'y')),
    ai: mkPlayer('ai', deckAi, classic ? [] : zmkAi.pile, buildCurseDeck(opts?.curseCardsAi ?? curseCards, 'a')),
    active: first,
    field: null,
    globalTurn: 0,
    winner: null,
    log: [],
    format: classic ? 'classic' : 'zmk',
    zmkMode: classic ? 'auto' : zmkYou.mode,
    zmkDefs: zmkYou.defs,
    pendingPeek: null,
    pendingArrange: null,
    pendingReveal: null,
    pendingSummon: null,
    pendingChoice: null,
    pendingCopy: null,
    rollContext: null,
    lastMill: null,
  }
  // Pradinės rankos: pirmasis 4, antrasis 5
  drawCards(g, first, 4, true)
  drawCards(g, other(first), 5, true)
  log(g, { t: 'start', side: first, key: `battleLog.start.${SK(first)}` })
  if (opts?.humanAi) g.humanAi = true
  if (opts?.mulligan) g.pendingMulligan = { you: true, ai: true, auto: !opts?.mulliganBothManual }
  recomputeAuras(g)
  return g
}

/** 2v2 partija: 4 seat'ai (you+ally vs ai+foe2), 2 komandos su bendru 60 HP, mode '2v2'. */
export function createGame2v2(decks: { you: TutCard[]; ally: TutCard[]; ai: TutCard[]; foe2: TutCard[] }, firstTeam: TeamId, opts?: CreateGameOpts): GameState {
  const mk = (side: Side, deck: TutCard[], tag: string) => mkPlayer(side, deck, buildZmkDeck(opts?.zmkDefs).pile, buildCurseDeck(opts?.curseCards ?? [], tag))
  const zmkMeta = buildZmkDeck(opts?.zmkDefs)
  const g: GameState = {
    you: mk('you', decks.you, 'y'),
    ai: mk('ai', decks.ai, 'a'),
    extraSeats: { ally: mk('ally', decks.ally, 'al'), foe2: mk('foe2', decks.foe2, 'f2') },
    teams: {
      A: { id: 'A', seatIds: ['you', 'ally'], hp: 60, maxHp: 60, sharedHp: true },
      B: { id: 'B', seatIds: ['ai', 'foe2'], hp: 60, maxHp: 60, sharedHp: true },
    },
    mode: '2v2',
    activeTeam: firstTeam,
    active: firstTeam === 'A' ? 'you' : 'ai',
    field: null, globalTurn: 0, winner: null, winnerTeam: null, log: [],
    zmkMode: zmkMeta.mode, zmkDefs: zmkMeta.defs,
    pendingPeek: null, pendingArrange: null, pendingReveal: null, pendingSummon: null, pendingChoice: null, pendingCopy: null,
    rollContext: null, lastMill: null,
  }
  for (const sd of ['you', 'ally', 'ai', 'foe2'] as Side[]) drawCards(g, sd, 4, true)
  recomputeAuras(g)
  log(g, { t: 'start', side: g.active, key: 'battleLog.start2v2', params: { team: firstTeam } })
  return g
}

// ── Mulligan ──────────────────────────────────────────────────────────────────
// Žaidimo pradžioje pažymėtos rankos kortos grąžinamos į kaladę, kaladė
// permaišoma ir ištraukiama tiek pat naujų. Kol pendingMulligan != null,
// ėjimai neprasidėję (beginTurn kviečiamas TIK abiem pusėms apsisprendus).
// TIK ne-PvP: shuffle čia nedeterministinis, tad tarp klientų išsiskirtų.

export function resolveMulligan(g: GameState, s: Side, uids: string[]): { ok: boolean; reason?: string } {
  const pm = g.pendingMulligan
  const key = s === 'you' ? 'you' : 'ai'
  if (!pm || !pm[key]) return { ok: false }
  const p = P(g, s)
  const picked = p.hand.filter((c) => uids.includes(c.uid))
  if (picked.length > 0) {
    p.hand = p.hand.filter((c) => !uids.includes(c.uid))
    p.deck.push(...picked)
    p.deck = shuffle(p.deck)
    drawCards(g, s, picked.length, true)
  }
  log(g, { t: 'mulligan', side: s, key: `battleLog.mulligan.${SK(s)}`, params: { n: picked.length } })
  pm[key] = false
  // auto (bot kovos): AI apsisprendžia iškart po žaidėjo. PvP (mulliganBothManual):
  // laukiama kito žaidėjo 'mulligan' NetAction — aiMulligan NEkviečiamas.
  // aiMulligan pats užbaigia fazę (pendingMulligan=null + beginTurn), todėl čia
  // antrą kartą beginTurn NEkviečiamas – tikrinam, ar fazė dar gyva.
  if (pm.ai && pm.auto !== false) aiMulligan(g)
  if (g.pendingMulligan && !pm.you && !pm.ai) { g.pendingMulligan = null; beginTurn(g) }
  return { ok: true }
}

/** AI mulligan euristika: iškeičiamos brangios (>=500 aukso) kortos, iki 3. */
export function aiMulligan(g: GameState): void {
  const pm = g.pendingMulligan
  if (!pm?.ai) return
  const p = P(g, 'ai')
  const uids = p.hand.filter((c) => (c.gold ?? 0) >= 500).slice(0, 3).map((c) => c.uid)
  pm.ai = false
  const picked = p.hand.filter((c) => uids.includes(c.uid))
  if (picked.length > 0) {
    p.hand = p.hand.filter((c) => !uids.includes(c.uid))
    p.deck.push(...picked)
    p.deck = shuffle(p.deck)
    drawCards(g, 'ai', picked.length, true)
  }
  log(g, { t: 'mulligan', side: 'ai', key: 'battleLog.mulligan.ai', params: { n: picked.length } })
  if (!pm.you && !pm.ai) { g.pendingMulligan = null; beginTurn(g) }
}

// ── Traukimas / auksas ────────────────────────────────────────────────────────

function drawCards(g: GameState, s: Side, n: number, silent = false) {
  const p = P(g, s)
  for (let i = 0; i < n; i++) {
    const c = p.deck.pop()
    if (!c) {
      // Nuovargis (fatigue): kaladė tuščia – kiekvienas nepavykęs traukimas duoda
      // didėjančią žalą žaidėjui (1, 2, 3, ...). Be ŽMK ir be aurų – neišvengiama.
      p.fatigue = (p.fatigue ?? 0) + 1
      log(g, { t: 'deckEmpty', side: s, key: `battleLog.deckEmpty.${SK(s)}` })
      log(g, { t: 'fatigue', side: s, key: `battleLog.fatigue.${SK(s)}`, params: { n: p.fatigue } })
      const hpBefore = playerHpOf(g, s)
      const left = applyPlayerDamage(g, s, p.fatigue)
      log(g, { t: 'damage', side: s, value: p.fatigue, severity: resolveSeverity(p.fatigue, Math.max(1, playerMaxHpOf(g, s)), hpBefore - p.fatigue <= 0), key: `battleLog.playerDamage.${SK(s)}`, params: { dmg: p.fatigue, left } })
      checkWin(g)
      if (g.winner) return
      continue
    }
    // Prakeiksmas (įmaišytas priešo) aktyvuojasi kai jį ištrauki – efektas tenka tau.
    if (c.type === 'curse') {
      activateCurseCard(g, s, c, 'drawn')
      if (g.winner) return
      continue
    }
    if (p.hand.length >= 10) {
      p.discard.push(c)
      log(g, { t: 'handBurn', side: s, cardName: c.name, key: 'battleLog.handLimitBurn', params: { card: c.name } })
      continue
    }
    p.hand.push(c)
    if (!silent) log(g, { t: 'draw', side: s, cardName: c.name, key: `battleLog.draw.${SK(s)}`, sound: 'draw' })
    // onDraw mapping'ai (pvz. „ištraukus šią kortą – aktyvuojamas prakeiksmas")
    const onDraw = (c.mappings ?? []).filter((m) => m.trigger === 'onDraw')
    if (onDraw.length > 0 && !silent) {
      applyMappings(gameApi, g, s, c.mappings ?? [], 'onDraw', { sourceName: c.name, depth: 0 })
      if (g.winner) return
    }
    if (!silent) fireGlobalListeners(g, 'onAnyDraw', { side: s })
  }
}

// ── ŽMK ───────────────────────────────────────────────────────────────────────

/** Ar ŽMK reikšmė neigiama (blogina žalą). */
function isNegZmk(v: ZmkValue): boolean {
  return v === '-1' || v === '-2' || v === 'x0'
}

/**
 * ŽMK traukimas.
 * `pity=true` įjungia TYLIĄ nesėkmių apsaugą: jei praeitas šios pusės traukimas
 * buvo neigiamas, dabar neigiamos kortos praleidžiamos — grąžinamos į kaladės
 * APAČIĄ (sudėtis nekinta, kortų skaičiavimas lieka teisingas) ir traukiama
 * toliau, kol pasitaiko +0 ar geresnė. Žaidėjui apie tai nepranešama.
 */
function drawZmkCard(g: GameState, s: Side, pity = false): ZmkValue {
  const p = P(g, s)
  const refill = () => {
    if (p.zmk.length === 0) {
      p.zmk = shuffle(p.zmkGrave)
      p.zmkGrave = []
      log(g, { t: 'zmkReshuffle', side: s, key: `battleLog.zmkReshuffle.${SK(s)}` })
    }
  }
  refill()
  let v = p.zmk.pop() as ZmkValue
  if (pity && p.zmkPity) {
    // Saugiklis nuo begalinio ciklo, jei kaladėje liko VIEN neigiamos kortos.
    let hops = p.zmk.length + p.zmkGrave.length + 1
    while (isNegZmk(v) && hops-- > 0) {
      p.zmk.unshift(v)
      refill()
      v = p.zmk.pop() as ZmkValue
    }
  }
  p.zmkGrave.push(v)
  return v
}

function applyZmk(base: number, v: ZmkValue): number {
  switch (v) {
    case '+0': return base
    case '+1': return base + 1
    case '-1': return Math.max(0, base - 1)
    case '+2': return base + 2
    case '-2': return Math.max(0, base - 2)
    case 'x2': return base * 2
    case 'x0': return 0
  }
}

function zmkAfter(g: GameState, s: Side, v: ZmkValue) {
  // ×2 / ×0 – po žalos išsprendimo ŽMK + kapinynas permaišomi
  if (v === 'x2' || v === 'x0') {
    const p = P(g, s)
    p.zmk = shuffle([...p.zmk, ...p.zmkGrave])
    p.zmkGrave = []
    log(g, { t: 'zmkReshuffle', side: s, key: 'battleLog.zmkSpecialReshuffle', params: { value: v === 'x2' ? '×2' : '×0' } })
  }
}

/** Žala su ŽMK. bias: advantage – traukiamos 2, imama geresnė; disadvantage – blogesnė. */
/** Aurų ŽMK pokytis pusei (auraZmkDelta). Taikomas PO ŽMK kortos, prieš žalą. */
function auraZmkDeltaFor(g: GameState, side: Side): number {
  let d = 0
  for (const sd of allSeats(g)) {
    const p = P(g, sd)
    const srcs = [
      ...p.units.filter((u): u is BoardUnit => !!u && !u.statuses.silenced),
      ...p.artifacts.filter((a): a is BoardArtifact => !!a),
    ]
    for (const c of srcs) {
      const cfg = c.card.gameplay?.passiveAura
      if (!cfg?.auraZmkDelta) continue
      const scope = cfg.auraScope ?? 'friendly'
      const affects = scope === 'all' || (scope === 'friendly' ? sameTeam(g, sd, side) : !sameTeam(g, sd, side))
      if (affects) d += cfg.auraZmkDelta
    }
  }
  return d
}

/** ŽMK reikšmė po žaidėjo `remapZmkValue` pakeitimų. */
function remapZmk(g: GameState, s: Side, v: ZmkValue): ZmkValue {
  const p = P(g, s)
  let out = p.zmkRemap?.[v] ?? v
  // Aura „tavo žalos modifikatoriai A veikia kaip B“ (762): šeimininko nenutildyti padarai ir artefaktai.
  const srcs = [
    ...p.units.filter((u): u is BoardUnit => !!u && !u.statuses.silenced),
    ...p.artifacts.filter((a): a is BoardArtifact => !!a),
  ]
  for (const c of srcs) {
    const pa = c.card.gameplay?.passiveAura
    if (pa?.auraZmkRemapFrom && pa.auraZmkRemapTo && pa.auraZmkRemapFrom === out) { out = pa.auraZmkRemapTo as ZmkValue; break }
  }
  return out
}

export const isClassicGame = (g: GameState): boolean => g.format === 'classic'

function rollDamage(g: GameState, actor: Side, base: number, bias: RollBias = 'normal'): number {
  // KLASIKA (be modifikatorių): žala visada lygi bazinei, be ŽMK įrašų žurnale.
  if (isClassicGame(g)) {
    lastRoll = null
    return Math.max(0, base + auraZmkDeltaFor(g, actor))
  }
  // Laukas su `noZmk` visiškai panaikina ŽMK traukimą — žala lygi bazinei.
  if (fieldEngine.noZmk(g, actor)) {
    const flat = Math.max(0, base + auraZmkDeltaFor(g, actor))
    lastRoll = null
    log(g, { t: 'zmk', side: actor, value: flat, key: 'battleLog.zmkDisabled', params: { base, dmg: flat } })
    return flat
  }
  const v = remapZmk(g, actor, drawZmkCard(g, actor, true))
  if (bias !== 'normal') {
    const v2 = remapZmk(g, actor, drawZmkCard(g, actor))
    const a = applyZmk(base, v)
    const b = applyZmk(base, v2)
    const adv = bias === 'advantage'
    const pick = adv ? (a >= b ? v : v2) : (a <= b ? v : v2)
    const val = Math.max(0, (adv ? Math.max(a, b) : Math.min(a, b)) + auraZmkDeltaFor(g, actor))
    lastRoll = { value: pick, pair: [v, v2], picked: pick }
    log(g, { t: 'zmk', side: actor, zmk: pick, value: val, zmkPair: [v, v2], zmkPicked: pick, bias, viaScene: vs(), key: `battleLog.zmkBias.${adv ? 'adv' : 'dis'}`, params: { a: v, b: v2 } })
    P(g, actor).zmkPity = isNegZmk(pick)
    zmkAfter(g, actor, v); zmkAfter(g, actor, v2)
    return val
  }
  const dmg = Math.max(0, applyZmk(base, v) + auraZmkDeltaFor(g, actor))
  lastRoll = { value: v }
  log(g, { t: 'zmk', side: actor, zmk: v, value: dmg, viaScene: vs(), key: 'battleLog.zmkRoll', params: { zmk: v, base, dmg } })
  P(g, actor).zmkPity = isNegZmk(v)
  zmkAfter(g, actor, v)
  return dmg
}

// ── Pranašumas / nepalankumas + burtų vampyrizmas (pasyvios auros) ────────────
function combineBias(n: number): RollBias {
  return n > 0 ? 'advantage' : n < 0 ? 'disadvantage' : 'normal'
}
/** Sumuoja pranašumo (+1) / nepalankumo (−1) auras, veikiančias `side` traukimą. */
function netAuraBias(g: GameState, side: Side, kind: 'attack' | 'spell', spellType?: SpellType, attackerUid?: string): number {
  let n = 0
  for (const sd of allSeats(g)) {
    const p = P(g, sd)
    const srcs = [
      ...p.units.filter((u): u is BoardUnit => !!u && !u.statuses.silenced),
      ...p.artifacts.filter((a): a is BoardArtifact => !!a),
    ]
    for (const c of srcs) {
      const cfg = c.card.gameplay?.passiveAura
      if (!cfg) continue
      const scope = cfg.auraScope ?? 'friendly'
      const affects = scope === 'all' || (scope === 'friendly' ? sameTeam(g, sd, side) : !sameTeam(g, sd, side))
      if (!affects) continue
      if (kind === 'attack' && cfg.advAttack) {
        // advAttackSelfOnly: pranašumas galioja TIK pačiai auros kortai puolant
        // (pvz. Chaoso tarnaitė), o ne visiems tos pusės padarams.
        if (cfg.advAttackSelfOnly && c.uid !== attackerUid) continue
        n += cfg.advAttack === 'advantage' ? 1 : -1
      }
      if (kind === 'spell' && cfg.advSpell) {
        if (cfg.advSpellType && cfg.advSpellType !== spellType) continue
        n += cfg.advSpell === 'advantage' ? 1 : -1
      }
    }
  }
  return n
}
/** ŽMK bias pagal dabartinį rollContext (atakos poison + auros). */
function ctxBias(g: GameState, roller: Side): RollBias {
  const c = g.rollContext
  if (!c) return 'normal'
  if (c.kind === 'spell') {
    if (c.actor !== roller) return 'normal'
    return combineBias(netAuraBias(g, roller, 'spell', c.spellType))
  }
  const poison = c.poisonedSides?.[roller] ? -1 : 0
  const blessed = c.blessedSides?.[roller] ? 1 : 0
  return combineBias(netAuraBias(g, roller, 'attack', undefined, c.attackerUid) + poison + blessed)
}
/** Burtų vampyrizmas: burto žala (kai rollContext = spell) gydo aurą turinčią pusę. */
function applySpellLifesteal(g: GameState, dmg: number) {
  const c = g.rollContext
  if (!c || c.kind !== 'spell' || dmg <= 0) return
  const caster = c.actor
  for (const sd of allSeats(g)) {
    const p = P(g, sd)
    const srcs = [
      ...p.units.filter((u): u is BoardUnit => !!u && !u.statuses.silenced),
      ...p.artifacts.filter((a): a is BoardArtifact => !!a),
    ]
    let heal = false
    for (const c2 of srcs) {
      const sc = c2.card.gameplay?.passiveAura?.spellLifestealScope
      if (!sc) continue
      const trigger = sc === 'all' || (sc === 'friendly' ? caster === sd : caster !== sd)
      if (trigger) { heal = true; break }
    }
    if (!heal) continue
    const before = p.hp
    p.hp = Math.min(p.maxHp, p.hp + dmg)
    if (p.hp > before) log(g, { t: 'heal', side: sd, value: p.hp - before, key: `battleLog.spellVampirism.${SK(sd)}`, params: { hp: p.hp - before, dmg }, sound: 'heal' })
  }
}

// ── Žalos taikymas / mirtys ───────────────────────────────────────────────────

type PassiveAura = NonNullable<TutCard['gameplay']>['passiveAura']
/** Ar padaras ŠIUO METU turi raktažodį (spausdintas / auros suteiktas / board flag). */
function unitHasKw(u: BoardUnit, kw: 'taunt' | 'shield' | 'stealth' | 'sprint'): boolean {
  if (kw === 'shield') return u.shield
  if (kw === 'stealth') return u.stealth
  if (u.statuses.silenced) return false  // nutildymas blokuoja raktažodžius
  return u.card.keywords.includes(kw) || !!u.auraKw?.includes(kw)
}
/** Visos pasyvios auros (padarų/artefaktų), veikiančios konkretų padarą (uid, savininkas). */
function aurasAffecting(g: GameState, ownerSide: Side, uid: string): PassiveAura[] {
  return auraSourcesAffecting(g, ownerSide, uid).map((x) => x.cfg)
}
/** Tas pats, bet kartu su auros šaltiniu (928: Amžių skydas sugertą žalą gauna pats). */
function auraSourcesAffecting(g: GameState, ownerSide: Side, uid: string): { cfg: PassiveAura; side: Side; src: BoardUnit | BoardArtifact }[] {
  const out: { cfg: PassiveAura; side: Side; src: BoardUnit | BoardArtifact }[] = []
  const ownerUnit = P(g, ownerSide).units.find((u) => u?.uid === uid)
  const unitSubtype = (ownerUnit?.card.subtype ?? '').trim().toLowerCase()
  for (const sd of allSeats(g)) {
    const p = P(g, sd)
    const srcs = [
      ...p.units.filter((u): u is BoardUnit => !!u && !u.statuses.silenced),
      ...p.artifacts.filter((a): a is BoardArtifact => !!a),
    ]
    for (const c of srcs) {
      const cfg = c.card.gameplay?.passiveAura
      if (!cfg) continue
      const scope = cfg.auraScope ?? 'friendly'
      const affects = scope === 'all' || (scope === 'friendly' ? sameTeam(g, sd, ownerSide) : !sameTeam(g, sd, ownerSide))
      if (!affects) continue
      const selfImplied2 = cfg.auraActiveWhen === 'aloneOwnSide' || cfg.auraActiveWhen === 'aloneOnBoard'
      if (c.uid === uid && !cfg.auraIncludesSelf && !selfImplied2) continue
      if (cfg.auraSubtype && cfg.auraSubtype.trim().toLowerCase() !== unitSubtype) continue
      if (cfg.auraFaction && ownerUnit?.card.factionId !== cfg.auraFaction) continue
      if (cfg.auraFromGraveyardOnly && ownerUnit?.summonedFrom !== 'graveyard') continue
      if (cfg.auraRequiresKeyword && (!ownerUnit || !unitHasKw(ownerUnit, cfg.auraRequiresKeyword))) continue
      out.push({ cfg, side: sd, src: c })
    }
  }
  return out
}
/** Žalos mažinimas % paveiktam padarui (suma, ribota iki 90%). */
function auraDamageReductionPctFor(g: GameState, ownerSide: Side, uid: string): number {
  let pct = 0
  for (const cfg of aurasAffecting(g, ownerSide, uid)) pct += cfg?.auraDamageReductionPct ?? 0
  return Math.min(90, Math.max(0, pct))
}
/** Senas apytikslis „žala sau“ mapping'as prie žalos mažinimo auros (onAnyDamage → damage → selfUnit): artefaktui jis
 *  niekada neveikė (selfUnit ieško padaro), todėl laikomas ženklu, kad korta SUGERIA žalą, ir pats nevykdomas. */
function isSelfDamageAbsorbMapping(card: TutCard, m: EffectMapping): boolean {
  return card.type === 'artifact' && (card.gameplay?.passiveAura?.auraDamageReductionPct ?? 0) > 0
    && m.trigger === 'onAnyDamage' && m.effect === 'damage' && m.target === 'selfUnit'
}
/** Ar žalos mažinimo aura sumažintą žalą perkelia pačiai kortai (Amžių skydas). */
function absorbsReducedDamage(card: TutCard): boolean {
  return card.type === 'artifact' && (card.gameplay?.passiveAura?.auraReducedDamageToSelf ?? (card.mappings ?? []).some((m) => isSelfDamageAbsorbMapping(card, m)))
}
/** Žalos mažinimo aura padarui. Grąžina likusią žalą; sugertą dalį iškart gauna ją sugėręs artefaktas
 *  (be ŽMK ir burtų priedų – jie jau įskaičiuoti į pradinę žalą). */
function reduceDamageByAura(g: GameState, owner: Side, target: BoardUnit, dmgIn: number): number {
  let dmg0 = dmgIn
  const cap = target.dmgCap
  if (cap && dmg0 > cap.max && allSeats(g).some((sd) => P(g, sd).units.some((u) => u && u.uid === cap.src && u.hp > 0 && !u.statuses.silenced))) {
    log(g, { t: 'damage', side: owner, cardName: target.card.name, value: cap.max, key: 'battleLog.dmgCapped', params: { card: target.card.name, before: dmg0, dmg: cap.max } })
    dmg0 = cap.max
  }
  const redPct = auraDamageReductionPctFor(g, owner, target.uid)
  if (redPct <= 0 || dmg0 <= 0) return dmg0
  const dmg = Math.max(0, Math.round(dmg0 * (1 - redPct / 100)))
  if (dmg >= dmg0) return dmg0
  log(g, { t: 'damage', side: owner, cardName: target.card.name, value: dmg, key: 'battleLog.auraReduceDmg', params: { pct: redPct, card: target.card.name, before: dmg0, dmg } })
  const srcs = auraSourcesAffecting(g, owner, target.uid).filter((x) => (x.cfg?.auraDamageReductionPct ?? 0) > 0)
  const total = srcs.reduce((n, x) => n + (x.cfg?.auraDamageReductionPct ?? 0), 0)
  // Keli šaltiniai dalinasi sumažintą žalą proporcingai; paskutinis gauna likutį, kad suma sutaptų.
  let left = dmg0 - dmg
  srcs.forEach((x, i) => {
    const part = i === srcs.length - 1 ? left : Math.min(left, Math.round((dmg0 - dmg) * (x.cfg?.auraDamageReductionPct ?? 0) / total))
    left -= part
    if (part > 0 && absorbsReducedDamage(x.src.card)) hurtAbsorbingArtifact(g, x.side, x.src as BoardArtifact, part)
  })
  return dmg
}
function hurtAbsorbingArtifact(g: GameState, owner: Side, a: BoardArtifact, dmg: number) {
  a.hp -= dmg
  log(g, { t: 'damage', side: owner, cardName: a.card.name, value: dmg, severity: resolveSeverity(dmg, a.maxHp, a.hp <= 0), tgt: { kind: 'artifact', side: owner, uid: a.uid }, key: 'battleLog.auraAbsorbDmg', params: { card: a.card.name, dmg } })
  if (a.hp <= 0) breakArtifact(g, owner, a)
}
/** Artefaktas be gyvybių: nuo lauko į kapinyną + mirties efektai. */
function breakArtifact(g: GameState, owner: Side, target: BoardArtifact) {
  const p = P(g, owner)
  p.artifacts = p.artifacts.map((a) => (a?.uid === target.uid ? null : a))
  p.discard.push(target.card)
  log(g, { t: 'death', side: owner, cardName: target.card.name, key: 'battleLog.artifactDestroyed', params: { card: target.card.name }, src: { side: owner, uid: target.uid } })
  recomputeAuras(g)
  fireArtifactDeath(g, owner, target.card)
}
/** Ar padaras nemirtingas dėl auros (lieka 1 HP, nežūsta). */
function unitIsImmortal(g: GameState, ownerSide: Side, uid: string): boolean {
  return aurasAffecting(g, ownerSide, uid).some((cfg) => !!cfg?.auraImmortal)
}
/** Antros atakos aura: jei puolantysis sunaikino padarą (su sąlyga) – grąžinam jam atakos teisę. */
/** Grąžina padarui atakos teisę šį ėjimą (+ matomas žurnalo įrašas). */
function grantExtraAttack(g: GameState, side: Side, u: BoardUnit) {
  const p = P(g, side)
  u.attacksUsed = Math.max(0, u.attacksUsed - 1)
  p.attacksThisTurn = Math.max(0, p.attacksThisTurn - 1)
  log(g, { t: 'buff', side, cardName: u.card.name, key: 'battleLog.attackAgain', params: { card: u.card.name }, src: { side, uid: u.uid } })
}
/**
 * „Gali pulti padarus su MAGIŠKUOJU SKYDU 2 kartus" (gameplay.secondAttackVsShield).
 * Skydas sugeria pirmą smūgį (žalos 0) — todėl ataka grąžinama, kad antras smūgis
 * pasiektų taikinį. Kartą per savo ėjimą, kad grandinė nesitęstų be galo.
 */
function grantSecondAttackVsShield(g: GameState, side: Side, u: BoardUnit): void {
  if (!u.card.gameplay?.secondAttackVsShield) return
  const p = P(g, side)
  if (u.extraShieldAttackTurn === p.turnNumber) return
  u.extraShieldAttackTurn = p.turnNumber
  grantExtraAttack(g, side, u)
}
function grantSecondAttackIfAura(g: GameState, side: Side, u: BoardUnit, killed: { taunt: boolean; shield: boolean }) {
  const matches = (cond: 'any' | 'taunt' | 'shield') =>
    cond === 'any' || (cond === 'taunt' && killed.taunt) || (cond === 'shield' && killed.shield)
  const grant = () => grantExtraAttack(g, side, u)
  // a) pasyvas ant PAČIOS kortos – galioja tik jai (ne aura visiems)
  const own = u.card.gameplay
  if (own?.secondAttackOnKill && matches(own.secondAttackOnKillCond ?? 'any')) { grant(); return }
  // b) aura – galioja visiems jos paveiktiems padarams
  for (const cfg of aurasAffecting(g, side, u.uid)) {
    if (!cfg?.auraSecondAttack) continue
    if (!matches(cfg.auraSecondAttackCond ?? 'any')) continue
    grant()
    return
  }
}
/** Burtų žalos priedas iš aurų caster pusės (atitinkamo tipo) burtams. */
export function auraSpellDamageBonus(g: GameState, caster: Side, spellType?: SpellType): number {
  let bonus = 0
  for (const sd of allSeats(g)) {
    const p = P(g, sd)
    const srcs = [
      ...p.units.filter((u): u is BoardUnit => !!u && !u.statuses.silenced),
      ...p.artifacts.filter((a): a is BoardArtifact => !!a),
    ]
    for (const c of srcs) {
      const cfg = c.card.gameplay?.passiveAura
      if (!cfg?.auraSpellDamage) continue
      const scope = cfg.auraScope ?? 'friendly'
      const affects = scope === 'all' || (scope === 'friendly' ? sameTeam(g, sd, caster) : !sameTeam(g, sd, caster))
      if (!affects) continue
      if (cfg.auraSpellType && cfg.auraSpellType !== spellType) continue
      bonus += cfg.auraSpellDamage
    }
  }
  return bonus
}
/** Bazinės žalos priedas iš burtų aurų (jei dabar vykdomas caster burtas). */
function spellAuraBonusFor(g: GameState, actor: Side): number {
  const c = g.rollContext
  if (!c || c.kind !== 'spell' || c.actor !== actor) return 0
  return auraSpellDamageBonus(g, actor, c.spellType)
}

/** Ar lauke (bet kurioje pusėje) yra aktyvi „žala žaidėjams ×2" aura (padaras/artefaktas, nenutildytas). */
function heroDamageDoubleActive(g: GameState): boolean {
  for (const sd of allSeats(g)) {
    const p = P(g, sd)
    for (const u of p.units) if (u && !u.statuses.silenced && u.card.gameplay?.passiveAura?.auraHeroDamageDouble) return true
    for (const a of p.artifacts) if (a && a.card.gameplay?.passiveAura?.auraHeroDamageDouble) return true
  }
  return false
}

function dealToPlayer(g: GameState, target: Side, base: number, actor: Side, useZmk = true) {
  const base2 = base + spellAuraBonusFor(g, actor)
  let dmg = useZmk ? rollDamage(g, actor, base2, ctxBias(g, actor)) : base2
  if (useZmk) zmkGate(g, actor, { kind: 'player', side: target }, dmg)
  const fr = fieldEngine.applyFirstDamageReduction(g, target, dmg)
  if (fr.reduced) { dmg = fr.dmg; log(g, { t: 'field', side: target, key: 'battleLog.fieldReduceFirst', params: { dmg } }) }
  if (dmg <= 0) {
    // 0 žalos žaidėjui (ŽMK ×0 ar sumažinimai) – matomas įvykis, kaip ir padarams (758): be jo smūgis „dingdavo".
    log(g, { t: 'damage', side: target, value: 0, key: `battleLog.noDamagePlayer.${SK(target)}`, tgt: { kind: 'player', side: target } })
    return
  }
  // Aura: žala žaidėjams ×2 (kol bet kurioje pusėje lauke yra nenutildyta korta su auraHeroDamageDouble)
  if (heroDamageDoubleActive(g)) {
    dmg *= 2
    log(g, { t: 'damage', side: target, key: 'battleLog.auraDoublePlayerDmg', params: { dmg } })
  }
  // 939 (Velnio advokatas): savo žaidėjo žalą perima padaras. Žala jau suskaičiuota, todėl be ŽMK ir burtų priedų.
  const tank = P(g, target).units.find((u) => u && u.hp > 0 && !u.statuses.silenced && u.card.gameplay?.passiveAura?.auraTankPlayer)
  if (tank) {
    log(g, { t: 'buff', side: target, cardName: tank.card.name, key: 'battleLog.tankAbsorb', params: { card: tank.card.name, dmg }, src: { side: target, uid: tank.uid } })
    const rc = g.rollContext; g.rollContext = null
    try { dealToUnit(g, tank, target, dmg, actor, false) } finally { g.rollContext = rc }
    checkWin(g)
    return
  }
  const hpBeforePlayer = playerHpOf(g, target)
  const left = applyPlayerDamage(g, target, dmg)
  log(g, { t: 'damage', side: target, value: dmg, severity: resolveSeverity(dmg, Math.max(1, playerMaxHpOf(g, target)), hpBeforePlayer - dmg <= 0), projectile: (g as unknown as { __fxProjectile?: ProjectileType }).__fxProjectile, viaScene: vs(), key: `battleLog.playerDamage.${SK(target)}`, params: { dmg, left } })
  applySpellLifesteal(g, dmg)
  // Reakcijų kanonas: žala žaidėjui iš atakos → trigerio šaltinis = puolėjas (jei dar lentoje)
  const atkRef: TargetRef | undefined = combatAttacker && P(g, combatAttacker.side).units.some((x) => x?.uid === combatAttacker!.uid)
    ? { kind: 'unit', side: combatAttacker.side, uid: combatAttacker.uid } : undefined
  fireGlobalListeners(g, 'onAnyDamage', { side: target, srcRef: atkRef, srcName: atkRef ? unitNameOf(g, atkRef) : undefined })
  checkWin(g)
}

// ── onHpOne: „kai po žalos lieka lygiai 1 gyvybė" ────────────────────────────
// Šaunamas KIEKVIENĄ kartą, kai padaro HP po žalos tampa lygiai 1 (išgyvenus).
// Re-entrancy apsauga: to paties padaro trigger'is negali iššauti savęs
// rekursyviai toje pačioje grandinėje (pvz., onHpOne → heal → dmg → vėl 1 HP).
const hpOneFiring = new Set<string>()
function fireHpOneTrigger(g: GameState, owner: Side, target: BoardUnit): void {
  if (g.winner || target.hp !== 1 || target.statuses.silenced) return
  const maps = target.card.mappings ?? []
  if (!maps.some((m) => m.trigger === 'onHpOne')) return
  if (hpOneFiring.has(target.uid)) return
  hpOneFiring.add(target.uid)
  try {
    // FX šaltinis — efektai (žala/buff/heal) animuojami NUO šio padaro
    log(g, { t: 'fxSource', side: owner, cardName: target.card.name, src: { side: owner, uid: target.uid } })
    for (const m of maps) {
      if (m.trigger !== 'onHpOne') continue
      applyMapping(gameApi, g, owner, m, { sourceName: target.card.name, sourceUid: target.uid, depth: 1, allMappings: maps })
      if (g.winner) break
    }
  } finally { hpOneFiring.delete(target.uid) }
}

function dealToUnit(g: GameState, target: BoardUnit, owner: Side, base: number, actor: Side, useZmk = true, overflow = false) {
  if (target.shield) {
    target.shield = false
    log(g, { t: 'damage', side: owner, cardName: target.card.name, value: 0, statusEvt: 'destroy', statusId: 'shield', src: { side: owner, uid: target.uid }, key: 'battleLog.shieldNullifyNoZmk', params: { card: target.card.name } })
    return
  }
  const base2 = base + spellAuraBonusFor(g, actor)
  let dmg = useZmk ? rollDamage(g, actor, base2, ctxBias(g, actor)) : base2
  if (useZmk) zmkGate(g, actor, { kind: 'unit', side: owner, uid: target.uid }, dmg)
  const fr = fieldEngine.applyFirstDamageReduction(g, owner, dmg)
  if (fr.reduced) { dmg = fr.dmg; log(g, { t: 'field', side: owner, key: 'battleLog.fieldReduceFirst', params: { dmg } }) }
  dmg = reduceDamageByAura(g, owner, target, dmg)
  if (dmg <= 0) {
    log(g, { t: 'damage', side: owner, cardName: target.card.name, value: 0, key: 'battleLog.noDamage', params: { card: target.card.name } })
    return
  }
  const overHpBefore = target.hp
  target.hp -= dmg
  log(g, { t: 'damage', side: owner, cardName: target.card.name, value: dmg, severity: resolveSeverity(dmg, target.maxHp, target.hp <= 0), projectile: (g as unknown as { __fxProjectile?: ProjectileType }).__fxProjectile, viaScene: vs(), tgt: { kind: 'unit', side: owner, uid: target.uid }, key: 'battleLog.unitDamage', params: { card: target.card.name, dmg, hp: Math.max(0, target.hp), maxHp: target.maxHp } })
  applyEnemyDamageLeech(g, owner, dmg)
  if (overflow) {
    const excess = Math.max(0, dmg - Math.max(0, overHpBefore))
    if (excess > 0) { log(g, { t: 'damage', side: owner, key: `battleLog.overkill.${SK(owner)}`, params: { excess } }); dealToPlayer(g, owner, excess, actor, false) }
  }
  applySpellLifesteal(g, dmg)
  fireGlobalListeners(g, 'onAnyDamage', { side: owner, srcRef: { kind: 'unit', side: owner, uid: target.uid }, srcName: target.card.name, hitUid: target.uid })
  if (target.hp <= 0) { killUnit(g, owner, target); return }
  // Pasyvas „pasitraukia su X HP": likus tiek arba mažiau gyvybės (bet dar gyvas)
  // padaras grįžta į savininko ranką. Tikrinama TIK po žalos, kad nesuveiktų
  // iškviečiant padarą, kurio bazinis HP jau yra žemas.
  const retreat = target.card.gameplay?.retreatAtHp ?? 0
  if (retreat > 0 && target.hp <= retreat) {
    log(g, { t: 'returnHand', side: owner, cardName: target.card.name, value: target.hp,
      key: `battleLog.retreatToHand.${SK(owner)}`, params: { card: target.card.name, hp: target.hp },
      src: { side: owner, uid: target.uid } })
    returnUnitToHandPrim(g, owner, target)
    recomputeAuras(g)
    return
  }
  if ((target.card.gameplay?.passiveAura?.enrageAttack ?? 0) > 0) recomputeAuras(g) // Įsiūtis įsijungia sužeidus
  fireHpOneTrigger(g, owner, target) // onHpOne — po žalos liko lygiai 1 HP
}

/**
 * Kovos (atakos) žalos mažinimai — tie patys kaip `dealToUnit` (754): lauko „pirma
 * žala sumažinta" ir žalos mažinimo aura. Anksčiau atakos žala juos apeidavo.
 */
function mitigateCombatDamage(g: GameState, owner: Side, target: BoardUnit, dmg0: number): number {
  let dmg = dmg0
  const fr = fieldEngine.applyFirstDamageReduction(g, owner, dmg)
  if (fr.reduced) { dmg = fr.dmg; log(g, { t: 'field', side: owner, key: 'battleLog.fieldReduceFirst', params: { dmg } }) }
  dmg = reduceDamageByAura(g, owner, target, dmg)
  return dmg
}

// Statų auros perskaičiavimas. Idempotentinis: pirma nuima ankstesnį auros priedą,
// tada iš naujo prideda visų lauke esančių auros šaltinių (padarų/artefaktų) poveikį.
// Kviečiamas po bet kokio kovos lauko pasikeitimo (iškvietimas / žūtis / nutildymas / ėjimo pab.).
/**
 * Lentos sąlyga aurai (auraActiveWhen). Tikrinama KIEKVIENO perskaičiavimo metu,
 * tad aura įsijungia ir išsijungia pati, kai lentos sudėtis pasikeičia.
 */
function auraConditionMet(g: GameState, side: Side, u: BoardUnit, cfg: NonNullable<TutCard['gameplay']>['passiveAura']): boolean {
  const when = cfg?.auraActiveWhen
  if (!when) return true
  const own = P(g, side).units.filter((x): x is BoardUnit => !!x)
  const foes = enemySeats(g, side).flatMap((f) => P(g, f).units.filter((x): x is BoardUnit => !!x))
  if (when === 'aloneOwnSide') return own.length === 1 && own[0].uid === u.uid
  if (when === 'aloneOnBoard') return own.length === 1 && own[0].uid === u.uid && foes.length === 0
  return foes.length === 0   // 'enemyEmpty'
}

function auraIsActive(cfg: NonNullable<TutCard['gameplay']>['passiveAura']): boolean {
  if (!cfg) return false
  return (cfg.auraAttack ?? 0) !== 0 || (cfg.auraHealth ?? 0) !== 0
    || !!cfg.auraSilence || !!cfg.auraCantAttack || !!cfg.auraIgnoreTaunt || (cfg.auraKeywords?.length ?? 0) > 0
    || (cfg.auraStatuses?.length ?? 0) > 0
}
let recomputingAuras = false
export function recomputeAuras(g: GameState) {
  if (recomputingAuras) return
  recomputingAuras = true
  try {
  // 1) Nuimam dabartinį auros priedą nuo visų padarų.
  // HP čia NELIEČIAMAS: dabartinis HP perskaičiuojamas vieną kartą po visų aurų/sinergijų
  // (žr. 3a½). Anksčiau buvo nuimamas tik maxHp, o pritaikant vėl darytas `hp += aura` —
  // todėl SUŽEISTAS padaras kiekvieno perskaičiavimo metu būdavo „pagydomas" auros dydžiu
  // (Eldoras sielų meistras: +2 HP po kiekvienos žalos).
  const hpSnap = new Map<BoardUnit, { hp: number; aura: number }>()
  for (const sd of allSeats(g)) {
    for (const u of P(g, sd).units) {
      if (!u) continue
      hpSnap.set(u, { hp: u.hp, aura: u.auraHp ?? 0 })
      if (u.auraAtk) { u.atk = Math.max(0, u.atk - u.auraAtk) }
      if (u.auraHp) { u.maxHp = Math.max(1, u.maxHp - u.auraHp) }
      if (u.auraSilence) { delete u.statuses.silenced; u.auraSilence = false }
      if (u.auraShield) { u.shield = false; u.auraShield = false }
      if (u.auraStealth) { u.stealth = false; u.auraStealth = false }
      if (u.auraStatusApplied?.length) { for (const st of u.auraStatusApplied) delete u.statuses[st]; u.auraStatusApplied = undefined }
      u.auraAtk = 0; u.auraHp = 0; u.auraKw = []; u.auraCantAttack = false; u.auraIgnoreTaunt = false; u.auraStatusImmune = undefined
    }
  }
  // 1b) Lauko pasyvas: GLOBALUS NUTILDYMAS – visi paveiktų pusių padarai nutildyti,
  // kol laukas aktyvus (auraSilence mechanizmas: laukui dingus nuimama automatiškai)
  for (const sd of allSeats(g)) {
    if (!fieldEngine.globalSilence(g, sd)) continue
    for (const u of P(g, sd).units) {
      if (u && !u.statuses.silenced) { u.statuses.silenced = PERMANENT; u.auraSilence = true }
    }
  }
  // 2) Surenkam auros šaltinius (nenutildyti padarai + artefaktai)
  type Src = { side: Side; cfg: NonNullable<TutCard['gameplay']>['passiveAura']; selfUid: string }
  const sources: Src[] = []
  for (const sd of allSeats(g)) {
    const p = P(g, sd)
    for (const u of p.units) {
      if (!u || u.statuses.silenced) continue
      const cfg = u.card.gameplay?.passiveAura
      if (cfg && auraIsActive(cfg) && auraConditionMet(g, sd, u, cfg)) sources.push({ side: sd, cfg, selfUid: u.uid })
    }
    for (const a of p.artifacts) {
      if (!a) continue
      const cfg = a.card.gameplay?.passiveAura
      if (cfg && auraIsActive(cfg)) sources.push({ side: sd, cfg, selfUid: a.uid })
    }
  }
  // 3) Pritaikom kiekvieno šaltinio poveikį
  for (const src of sources) {
    const cfg = src.cfg!
    const aAtk = cfg.auraAttack ?? 0
    const aHp = cfg.auraHealth ?? 0
    const scope = cfg.auraScope ?? 'friendly'
    const want = (cfg.auraSubtype ?? '').trim().toLowerCase()
    const wantFac = cfg.auraFaction ?? 0
    for (const sd of allSeats(g)) {
      if (scope === 'friendly' && !sameTeam(g, sd, src.side)) continue
      if (scope === 'enemy' && sameTeam(g, sd, src.side)) continue
      for (const u of P(g, sd).units) {
        if (!u) continue
        // „Kol šis vienintelis…" aura pagal apibrėžimą gali veikti tik save patį –
        // kitų padarų tuo metu lauke nėra. Todėl `auraIncludesSelf` čia numanomas,
        // kitaip nustatymas neduotų visiškai nieko (dažna admino spąstas).
        const selfImplied = cfg.auraActiveWhen === 'aloneOwnSide' || cfg.auraActiveWhen === 'aloneOnBoard'
        if (u.uid === src.selfUid && !cfg.auraIncludesSelf && !selfImplied) continue
        if (want && (u.card.subtype ?? '').toLowerCase() !== want) continue
        if (wantFac && u.card.factionId !== wantFac) continue
        if (cfg.auraFromGraveyardOnly && u.summonedFrom !== 'graveyard') continue
        // SĄLYGA: tik padarams su raktažodžiu (pvz. +1/+1 tik su Pasišaipymu).
        // Tikrinama pagal spausdintus raktažodžius + jau pritaikytas auras (šaltiniai eina iš eilės).
        if (cfg.auraRequiresKeyword && !unitHasKw(u, cfg.auraRequiresKeyword)) continue
        if (aAtk) { u.atk = Math.max(0, u.atk + aAtk); u.auraAtk = (u.auraAtk ?? 0) + aAtk }
        if (aHp) { u.maxHp = Math.max(1, u.maxHp + aHp); u.auraHp = (u.auraHp ?? 0) + aHp }
        if (cfg.auraSilence && !u.statuses.silenced) { u.statuses.silenced = PERMANENT; u.auraSilence = true }
        if (cfg.auraCantAttack) u.auraCantAttack = true
        if (cfg.auraIgnoreTaunt) u.auraIgnoreTaunt = true
        for (const st of (cfg.auraStatuses ?? []) as TutStatus[]) {
          if (u.statuses[st] == null) { u.statuses[st] = PERMANENT; (u.auraStatusApplied ??= []).push(st) }
        }
        if (cfg.auraStatusImmunity) {
          const NEG: TutStatus[] = ['frozen', 'burning', 'poisoned', 'stunned', 'silenced']
          const block = (cfg.auraStatusImmunityStatuses && cfg.auraStatusImmunityStatuses.length > 0 ? cfg.auraStatusImmunityStatuses : NEG) as TutStatus[]
          const cur = u.auraStatusImmune ?? []
          u.auraStatusImmune = [...new Set([...cur, ...block])]
        }
        for (const kw of (cfg.auraKeywords ?? [])) {
          if (kw === 'shield') { if (!u.shield) { u.shield = true; u.auraShield = true } }
          else if (kw === 'stealth') { if (!u.stealth) { u.stealth = true; u.auraStealth = true } }
          else { (u.auraKw ??= []).push(kw) }
        }
      }
    }
  }
  // 3b) Sinergija: kol ŠIS ir partneris (vardu/frakcija) abu kovos lauke – buff'as/raktažodžiai
  for (const sd of allSeats(g)) {
    const units = P(g, sd).units.filter((x): x is BoardUnit => !!x)
    for (const u of units) {
      if (u.statuses.silenced) continue
      const syn = u.card.gameplay?.synergy
      if (!syn) continue
      const names = (syn.withNames ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
      const fac = syn.withFaction ?? 0
      const hasPartner = units.some((x) => x.uid !== u.uid && (
        (names.length > 0 && names.includes(x.card.name.trim().toLowerCase())) ||
        (fac > 0 && x.card.factionId === fac) ||
        (!!syn.withAny && !x.isChampion)
      ))
      if (!hasPartner) continue
      if (syn.buffAttack) { u.atk = Math.max(0, u.atk + syn.buffAttack); u.auraAtk = (u.auraAtk ?? 0) + syn.buffAttack }
      if (syn.buffHealth) { u.maxHp = Math.max(1, u.maxHp + syn.buffHealth); u.auraHp = (u.auraHp ?? 0) + syn.buffHealth }
      for (const kw of (syn.keywords ?? [])) {
        if (kw === 'shield') { if (!u.shield) { u.shield = true; u.auraShield = true } }
        else if (kw === 'stealth') { if (!u.stealth) { u.stealth = true; u.auraStealth = true } }
        else { (u.auraKw ??= []).push(kw) }
      }
    }
  }
  // 3a½) Dabartinis HP pagal auros pokytį (Hearthstone semantika):
  //  - gautas +HP buff'as (ar jo padidėjimas) → HP didėja tiek pat;
  //  - prarastas +HP buff'as → HP tik apkarpomas iki naujo maxHp (žala „nusėda" į buff'ą);
  //  - −HP debuff'as veikia tiesiogiai (gali nužudyti, žr. 4), nuimtas – grąžina HP.
  //  Nepasikeitus aurai HP nesikeičia — perskaičiavimas nebegydo.
  for (const [u, snap] of hpSnap) {
    const now = u.auraHp ?? 0
    const posOld = Math.max(0, snap.aura), posNew = Math.max(0, now)
    const negOld = Math.min(0, snap.aura), negNew = Math.min(0, now)
    let hp = snap.hp + (negNew - negOld)
    if (posNew > posOld) hp += posNew - posOld
    u.hp = Math.min(hp, u.maxHp)
  }
  // 3c) Įsiūtis: kol padaras SUŽEISTAS (hp < maxHp) — +ATK (maxHp jau po aurų)
  for (const sd of allSeats(g)) {
    for (const u of P(g, sd).units) {
      if (!u || u.statuses.silenced) continue
      const enr = u.card.gameplay?.passiveAura?.enrageAttack ?? 0
      if (enr > 0 && u.hp < u.maxHp) { u.atk = Math.max(0, u.atk + enr); u.auraAtk = (u.auraAtk ?? 0) + enr }
    }
  }
  // 4) Jei debuff aura nuvarė HP iki 0 – žūtis
  for (const sd of allSeats(g)) {
    for (const u of [...P(g, sd).units]) {
      if (u && u.hp <= 0) killUnit(g, sd, u)
    }
  }
  } finally { recomputingAuras = false }
}

// Pasyvi aura: jei priešininkas turi žaidime kortą su passiveAura.enemyUnitDamageHealsOwner,
// visa žala jo PRIEŠO padarams pridedama prie to žaidėjo HP.
function applyEnemyDamageLeech(g: GameState, damagedOwner: Side, dmg: number) {
  if (dmg <= 0) return
  const beneficiary: Side = damagedOwner === 'you' ? 'ai' : 'you'
  const p = P(g, beneficiary)
  const unitAura = p.units.some((u) => u && !u.statuses.silenced && u.card.gameplay?.passiveAura?.enemyUnitDamageHealsOwner)
  const artAura = p.artifacts.some((a) => a && a.card.gameplay?.passiveAura?.enemyUnitDamageHealsOwner)
  if (!unitAura && !artAura) return
  const before = p.hp
  p.hp = Math.min(p.maxHp, p.hp + dmg)
  if (p.hp > before) {
    log(g, { t: 'heal', side: beneficiary, value: p.hp - before, key: `battleLog.passiveDamageHeal.${SK(beneficiary)}`, params: { dmg, hp: p.hp - before }, sound: 'heal' })
  }
}

function dealToArtifact(g: GameState, target: BoardArtifact, owner: Side, base: number, actor: Side) {
  const dmg = rollDamage(g, actor, base + spellAuraBonusFor(g, actor), ctxBias(g, actor))
  zmkGate(g, actor, { kind: 'artifact', side: owner, uid: target.uid }, dmg)
  if (dmg <= 0) return
  applySpellLifesteal(g, dmg)
  target.hp -= dmg
  log(g, { t: 'damage', side: owner, cardName: target.card.name, value: dmg, severity: resolveSeverity(dmg, target.maxHp, target.hp - dmg <= 0), viaScene: vs(), tgt: { kind: 'artifact', side: owner, uid: target.uid }, key: 'battleLog.artifactDamage', params: { card: target.card.name, dmg } })
  fireGlobalListeners(g, 'onAnyDamage', { side: owner, srcRef: { kind: 'artifact', side: owner, uid: target.uid }, srcName: target.card.name })
  if (target.hp <= 0) breakArtifact(g, owner, target)
}

// ── onDestroy („Sunaikinus taikinį") ─────────────────────────────────────────
// Kill kreditas: prieš žūtį pažymimas žudikas (padaras kovoje — čia, attack();
// burtas/efektas — effectEngine applyMapping wrapper'yje per ctx.allMappings).
// killUnit pabaigoje iššaunami žudiko onDestroy mapping'ai. Padaras-šaltinis
// privalo būti gyvas (hp>0) ir nenutildytas; burtas/artefaktas šauna visada.
type KillCreditT = { side: Side; uid?: string; name: string; mappings: EffectMapping[]; depth: number }
function fireOnDestroyCredit(g: GameState, victimName: string, victimCard?: TutCard) {
  const gk = g as unknown as { __killCredit?: KillCreditT }
  const kc = gk.__killCredit
  if (!kc || g.winner) return
  if (!kc.mappings.some((m) => m.trigger === 'onDestroy')) return
  if (kc.uid) {
    const su = P(g, kc.side).units.find((x) => x?.uid === kc.uid)
    if (!su || su.hp <= 0 || su.statuses.silenced) return
    log(g, { t: 'battlecry', side: kc.side, cardName: kc.name, key: 'battleLog.killEffect', params: { card: kc.name, victim: victimName }, src: { side: kc.side, uid: kc.uid } })
  } else {
    log(g, { t: 'battlecry', side: kc.side, cardName: kc.name, key: 'battleLog.killEffect', params: { card: kc.name, victim: victimName } })
  }
  // Kreditas išvalomas PRIEŠ vykdymą, kad grandininės žūtys viduje nekartotų to paties kredito
  gk.__killCredit = undefined
  // victimCard: sunaikinta korta (tik jei ji realiai nukeliavo į kapinyną) — „Prikelti sunaikintą
  // taikinį" (Valkirija) prikelia BŪTENT ją. Prisikėlęs / į ranką / pašalintas iš žaidimo — nėra ką prikelti.
  applyMappings(gameApi, g, kc.side, kc.mappings, 'onDestroy', { sourceName: kc.name, sourceUid: kc.uid, depth: kc.depth + 1, chainDestroyedCards: victimCard ? [victimCard] : undefined })
}

/**
 * Mirties apdorojimas su APSAUGA NUO PAKARTOTINIO ĮĖJIMO: kol vykdomas padaro
 * paskutinis noras, jis dar stovi lentoje, tad jo paties efektas (pvz. AoE
 * savo padarams) gali vėl „užmušti" jį patį — anksčiau tai kartodavo mirties
 * animaciją ir efektą tol, kol suveikdavo kaskados stabdis. Dabar kiekvienas
 * uid miršta lygiai vieną kartą.
 */
function killUnit(g: GameState, owner: Side, u: BoardUnit) {
  const gd = g as unknown as { __dyingUids?: string[] }
  if (gd.__dyingUids?.includes(u.uid)) return
  gd.__dyingUids = [...(gd.__dyingUids ?? []), u.uid]
  try { killUnitInner(g, owner, u) }
  finally { gd.__dyingUids = (gd.__dyingUids ?? []).filter((x) => x !== u.uid) }
}
function killUnitInner(g: GameState, owner: Side, u: BoardUnit) {
  const p = P(g, owner)
  const idx = p.units.findIndex((x) => x?.uid === u.uid)
  if (idx === -1) return
  // Nemirtingumo aura: padaras nežūsta – paliekamas su 1 HP.
  if (unitIsImmortal(g, owner, u.uid)) {
    if (u.hp < 1) u.hp = 1
    log(g, { t: 'status', side: owner, cardName: u.card.name, key: 'battleLog.cannotDie', params: { card: u.card.name }, src: { side: owner, uid: u.uid } })
    return
  }
  const deadKw = (['taunt', 'shield', 'stealth', 'sprint'] as const).filter((k) => unitHasKw(u, k))   // 939: trigerio filtrui
  // Paskutinis noras / onDeath mapping'ai – prieš kortai keliaujant į kapinyną
  if (!u.statuses.silenced) {
    const deathMappings = (u.card.mappings ?? []).filter((m) => m.trigger === 'onDeath')
    if (deathMappings.length > 0) {
      log(g, { t: 'lastwish', side: owner, cardName: u.card.name, key: 'battleLog.lastWish', params: { card: u.card.name }, src: { side: owner, uid: u.uid } })
      // Paskutinis noras su rankiniu taikiniu: 'you' pusei atidedama į pendingLastwish
      // (žaidėjas renkasi taikinį/-ius, pvz. 2 taikiniai su hitCount=2); AI – auto.
      const needSel = human(g, owner)
        ? deathMappings.filter((m) => mappingNeedsSelection(m) && resolveMappingTargets(g, owner, m).length > 0)
        : []
      for (const m of deathMappings) {
        if (needSel.includes(m)) continue
        applyMapping(gameApi, g, owner, m, { sourceName: u.card.name, sourceUid: u.uid, depth: 0, allMappings: u.card.mappings ?? [] })
        if (g.winner) break
      }
      if (needSel.length > 0 && !g.winner) {
        const q = needSel.map((m) => ({ ...m }))
        if (g.pendingLastwish && g.pendingLastwish.side === owner) g.pendingLastwish.mappings.push(...q)
        else {
          if (g.pendingLastwish) flushPendingLastwish(g)
          g.pendingLastwish = { side: owner, cardName: u.card.name, mappings: q }
        }
        log(g, { t: 'lastwish', side: owner, cardName: u.card.name, key: 'battleLog.lastwishChooseTarget', params: { card: u.card.name } })
      }
    } else if (u.card.keywords.includes('lastwish') && u.card.effect) {
      log(g, { t: 'lastwish', side: owner, cardName: u.card.name, key: 'battleLog.lastWish', params: { card: u.card.name }, src: { side: owner, uid: u.uid } })
      applyAutoEffect(g, owner, u.card.effect, u.card.name)
    }
  }
  // Ar padaras dar stovi savo vietoje? Paskutinio noro iškvietimas pilnoje lentoje galėjo ją perimti (755).
  const inSlot = (): boolean => p.units[idx]?.uid === u.uid
  // Paskutinis noras: PRISIKĖLIMAS vietoje mirties (resurrectSelf; ne čempionams)
  if (!u.statuses.silenced && !u.isChampion) {
    for (const m of (u.card.mappings ?? [])) {
      if (m.trigger !== 'onDeath' || m.effect !== 'resurrectSelf') continue
      // Vieta perimta ir laisvos nėra → iškart prisikelti nėra kur (atidėtas prisikėlimas vietos dabar nereikalauja)
      if ((m.resurrectTiming ?? 'immediate') === 'immediate' && !inSlot() && freeUnitSlot(g, p) === -1) continue
      if (m.oncePerGame && u.card._resurrectUsed) continue
      if (m.oncePerGame) u.card._resurrectUsed = true

      // ATIDĖTAS prisikėlimas: padaras keliauja į kapinyną ir grįžta nurodytu momentu.
      const timing = m.resurrectTiming ?? 'immediate'
      if (timing !== 'immediate') {
        if (inSlot()) p.units[idx] = null
        p.discard.push(u.card)
        g.pendingResurrect = [...(g.pendingResurrect ?? []), {
          side: owner, card: u.card, hp1: !!m.resurrectHp1, when: timing, diedOnTurn: p.turnNumber,
          atkMod: m.resurrectAtkMod, hpMod: m.resurrectHpMod, statuses: (m.resurrectStatuses as TutStatus[] | undefined),
        }]
        log(g, {
          t: 'lastwish', side: owner, cardName: u.card.name,
          key: timing === 'endOfTurn' ? 'battleLog.resurrectPendingEndOfTurn' : 'battleLog.resurrectPendingNextTurn',
          params: { card: u.card.name }, sound: 'death', src: { side: owner, uid: u.uid },
        })
        fireGlobalListeners(g, 'onAnyDeath', { side: owner, subtype: u.card.subtype, faction: u.card.factionId, srcRef: killerRef(g), srcName: unitNameOf(g, killerRef(g)) })
        recomputeAuras(g)   // auros šaltinis paliko lauką iki prisikėlimo (754)
        fireOnDestroyCredit(g, u.card.name)
        return
      }

      const resAtkMod = m.resurrectAtkMod ?? 0
      const resHpMod = m.resurrectHpMod ?? 0
      const resBaseHp = m.resurrectHp1 ? 1 : (u.card.health ?? 1)
      const nu: BoardUnit = {
        uid: u.card.uid + '-res' + g.globalTurn + '-' + idx, card: u.card,
        atk: Math.max(0, (u.card.attack ?? 0) + resAtkMod),
        hp: Math.max(1, resBaseHp + resHpMod),
        // 939: „grįžta su −2/−2“ – mažesnis ir maksimumas (Maro juokdarys), o ne sužeistas pilno dydžio padaras
        maxHp: Math.max(1, !m.resurrectHp1 && resHpMod < 0 ? resBaseHp + resHpMod : Math.max(u.card.health ?? 1, resBaseHp + resHpMod)),
        shield: u.card.keywords.includes('shield'),
        stealth: u.card.keywords.includes('stealth'),
        statuses: {}, summonedOnTurn: g.globalTurn, attacksUsed: 0,
        isChampion: false, phase: 0, abilityUsed: false, summonedFrom: 'graveyard',
      }
      p.units[inSlot() ? idx : freeUnitSlot(g, p)] = nu
      for (const st of ((m.resurrectStatuses ?? []) as TutStatus[])) applyStatus(g, owner, nu, st)
      log(g, { t: 'lastwish', side: owner, cardName: u.card.name, key: `battleLog.lastWishResurrect${m.resurrectHp1 ? 'Hp1' : ''}${m.oncePerGame ? 'Once' : ''}`, params: { card: u.card.name }, sound: 'summon', src: { side: owner, uid: nu.uid } })
      fireGlobalListeners(g, 'onAnyDeath', { side: owner, subtype: u.card.subtype, faction: u.card.factionId, srcRef: killerRef(g), srcName: unitNameOf(g, killerRef(g)) })
      afterSummon(g, owner, u.card, 'graveyard')
      fireOnDestroyCredit(g, u.card.name)
      return
    }
  }
  // Paskutinio noro „reroute": korta keliauja į ranką (priešo/savo), o ne į kapinyną
  let reroute: Side | null = null
  let toDeck = false   // „Ši korta → tavo kaladė“ (752+): įmaišoma į šeimininko kaladę
  if (!u.statuses.silenced) {
    for (const m of (u.card.mappings ?? [])) {
      if (m.trigger !== 'onDeath') continue
      if (m.effect === 'selfToEnemyHand') reroute = other(owner)
      else if (m.effect === 'selfToOwnHand') reroute = owner
      else if (m.effect === 'selfToOwnDeck') toDeck = true
    }
  }
  if (inSlot()) p.units[idx] = null
  // 939: paskutinis noras jau grąžino pačią kortą į ranką (Nepailstantysis Zird’as) – antros kopijos į kapinyną nededam
  const alreadyMoved = allSeats(g).some((sd) => P(g, sd).hand.some((c) => c.uid === u.card.uid))
  let exiledOrRerouted = !!reroute || toDeck || alreadyMoved
  if (alreadyMoved) {
    log(g, { t: 'death', side: owner, cardName: u.card.name, key: 'battleLog.deathToHand.self', params: { card: u.card.name }, sound: 'death', src: { side: owner, uid: u.uid } })
  } else if (toDeck && !reroute) {
    // Laikinai perimtas padaras grįžta į TIKROJO šeimininko kaladę
    const dp = u.control ? P(g, u.control.from) : p
    dp.deck = shuffle([...dp.deck, u.card])
    log(g, { t: 'death', side: owner, cardName: u.card.name, key: 'battleLog.deathToDeck', params: { card: u.card.name }, sound: 'death', src: { side: owner, uid: u.uid } })
  } else if (reroute) {
    const rp = P(g, reroute)
    rp.hand.push(u.card)
    log(g, { t: 'death', side: owner, cardName: u.card.name, key: `battleLog.deathToHand.${reroute === owner ? 'self' : 'foe'}`, params: { card: u.card.name }, sound: 'death', src: { side: owner, uid: u.uid } })
  } else if (fieldEngine.exileOnDeath(g, owner)) {
    exiledOrRerouted = true
    // Lauko pasyvas: sunaikinta korta PAŠALINAMA iš žaidimo (ne į kapinyną)
    log(g, { t: 'death', side: owner, cardName: u.card.name, key: 'battleLog.deathExiled', params: { card: u.card.name }, sound: 'death', src: { side: owner, uid: u.uid } })
  } else {
    // Laikinai perimtas (takeControl) padaras žūdamas grįžta į tikrojo šeimininko kapinyną
    const graveOwner = u.control ? P(g, u.control.from) : p
    graveOwner.discard.push(u.card)
    log(g, { t: 'death', side: owner, cardName: u.card.name, key: 'battleLog.deathGrave', params: { card: u.card.name }, sound: 'death', src: { side: owner, uid: u.uid } })
  }
  // 939: „keliauja ne į kapinyną, o į kaladę“ grąžina BŪTENT šią kortą (jei ji tikrai kapinyne)
  ;(g as unknown as { __lastDeadUid?: string }).__lastDeadUid = exiledOrRerouted ? undefined : u.card.uid
  fireGlobalListeners(g, 'onAnyDeath', { side: owner, subtype: u.card.subtype, faction: u.card.factionId, srcRef: killerRef(g), srcName: unitNameOf(g, killerRef(g)), keywords: deadKw, diedAttacking: combatAttacker?.uid === u.uid })
  ;(g as unknown as { __lastDeadUid?: string }).__lastDeadUid = undefined
  recomputeAuras(g)
  fireOnDestroyCredit(g, u.card.name, exiledOrRerouted ? undefined : u.card)
}

/** Dabartinis žaidėjo (arba komandos) HP — severity skaičiavimui. */
function playerHpOf(g: GameState, s: Side): number {
  if (g.mode === '2v2' && g.teams) return g.teams[teamOfSeat(g, s)].hp
  return P(g, s).hp
}
/** Maksimalus žaidėjo (arba komandos) HP — severity santykiui. */
function playerMaxHpOf(g: GameState, s: Side): number {
  if (g.mode === '2v2' && g.teams) return g.teams[teamOfSeat(g, s)].maxHp
  return P(g, s).maxHp
}

/** Žala žaidėjui: 2v2 – mažina komandos bendrą HP; 1v1 – seat'o PlayerState.hp. Grąžina likusį HP. */
function applyPlayerDamage(g: GameState, target: Side, dmg: number): number {
  if (g.mode === '2v2' && g.teams) {
    const t = g.teams[teamOfSeat(g, target)]
    t.hp = Math.max(0, t.hp - dmg)
    return t.hp
  }
  const p = P(g, target)
  p.hp -= dmg
  return Math.max(0, p.hp)
}
/** Gydymas žaidėjui: 2v2 – komandos HP (iki maxHp); 1v1 – seat'o HP. Grąžina realiai pagydytą kiekį. */
function applyPlayerHeal(g: GameState, target: Side, n: number): number {
  if (g.mode === '2v2' && g.teams) {
    const t = g.teams[teamOfSeat(g, target)]
    const b = t.hp; t.hp = Math.min(t.maxHp, t.hp + n); return t.hp - b
  }
  const p = P(g, target)
  const b = p.hp; p.hp = Math.min(p.maxHp, p.hp + n); return p.hp - b
}

function checkWin(g: GameState) {
  if (g.winner) return
  if (g.mode === '2v2' && g.teams) {
    if (g.teams.A.hp <= 0) { g.winnerTeam = 'B'; g.winner = 'ai'; log(g, { t: 'win', side: 'ai', key: 'battleLog.winTeam', params: { loser: 'A', winner: 'B' } }) }
    else if (g.teams.B.hp <= 0) { g.winnerTeam = 'A'; g.winner = 'you'; log(g, { t: 'win', side: 'you', key: 'battleLog.winTeam', params: { loser: 'B', winner: 'A' } }) }
    return
  }
  if (g.you.hp <= 0) { g.winner = 'ai'; log(g, { t: 'win', side: 'ai', key: 'battleLog.winAi' }) }
  else if (g.ai.hp <= 0) { g.winner = 'you'; log(g, { t: 'win', side: 'you', key: 'battleLog.winYou' }) }
}

// ── Efektų taikymas ───────────────────────────────────────────────────────────

function coinOk(g: GameState, s: Side, e: ParsedEffect): boolean {
  if (!e.coinflip) return true
  const green = rng() < 0.5
  log(g, { t: 'coin', side: s, coin: green ? 'green' : 'red', key: `battleLog.coin.${green ? 'green' : 'red'}` })
  return green
}

/** Efektas be rankinio taikinio (Paskutinis noras, AoE, draw/gold/heal). */
function applyAutoEffect(g: GameState, s: Side, e: ParsedEffect, srcName: string) {
  if (!coinOk(g, s, e)) return
  const foe = other(s)
  if (e.damage !== undefined) {
    if (e.aoe) {
      const targets = P(g, foe).units.filter((u): u is BoardUnit => !!u)
      for (const t of targets) dealToUnit(g, t, foe, e.damage, s) // kiekvienam atskira ŽMK
    } else {
      // automatinis taikinys: silpniausias priešo padaras, kitaip – žaidėjas
      const units = P(g, foe).units.filter((u): u is BoardUnit => !!u && !u.stealth)
      const t = units.sort((a, b) => a.hp - b.hp)[0]
      if (t) dealToUnit(g, t, foe, e.damage, s)
      else dealToPlayer(g, foe, e.damage, s)
    }
  }
  if (e.heal) healSide(g, s, e.heal)
  if (e.draw) drawCards(g, s, e.draw)
  if (e.gold) { P(g, s).gold += e.gold; log(g, { t: 'gold', side: s, value: e.gold, key: `battleLog.goldGain.${SK(s)}`, params: { gold: e.gold, src: srcName } }) }
}

function healSide(g: GameState, s: Side, n: number) {
  const p = P(g, s)
  // gydom labiausiai sužeistą padarą, jei visi sveiki – herojų
  const hurt = p.units.filter((u): u is BoardUnit => !!u && u.hp < u.maxHp).sort((a, b) => (a.hp / a.maxHp) - (b.hp / b.maxHp))[0]
  if (hurt) {
    const before = hurt.hp
    hurt.hp = Math.min(hurt.maxHp, hurt.hp + n)
    log(g, { t: 'heal', side: s, cardName: hurt.card.name, value: hurt.hp - before, key: 'battleLog.unitHealed', params: { card: hurt.card.name, hp: hurt.hp - before } })
  } else {
    const before = p.hp
    p.hp = Math.min(p.maxHp, p.hp + n)
    if (p.hp > before) log(g, { t: 'heal', side: s, value: p.hp - before, key: `battleLog.playerHeal.${SK(s)}`, params: { hp: p.hp - before } })
  }
}

function applyTargetedEffect(g: GameState, s: Side, e: ParsedEffect, target: TargetRef, srcName: string) {
  if (!coinOk(g, s, e)) return
  if (target.kind === 'player') {
    if (e.damage) dealToPlayer(g, target.side, e.damage, s)
    if (e.heal && target.side === s) { const p = P(g, s); const b = p.hp; p.hp = Math.min(p.maxHp, p.hp + e.heal); if (p.hp > b) log(g, { t: 'heal', side: s, value: p.hp - b, key: `battleLog.playerHeal.${SK(s)}`, params: { hp: p.hp - b } }) }
  } else if (target.kind === 'unit') {
    const u = P(g, target.side).units.find((x) => x?.uid === target.uid)
    if (!u) { log(g, { t: 'blocked', side: s, key: 'battleLog.targetInvalidPart' }); return }
    if (e.damage) dealToUnit(g, u, target.side, e.damage, s)
    if (u.hp > 0) {
      if (e.heal) { const b = u.hp; u.hp = Math.min(u.maxHp, u.hp + e.heal); if (u.hp > b) log(g, { t: 'heal', side: target.side, cardName: u.card.name, value: u.hp - b, key: 'battleLog.unitHealed', params: { card: u.card.name, hp: u.hp - b } }) }
      if (e.buffAtk) { u.atk += e.buffAtk; log(g, { t: 'buff', side: target.side, cardName: u.card.name, key: 'battleLog.buffAtk', params: { card: u.card.name, atk: e.buffAtk } }) }
      if (e.buffHp) { u.hp += e.buffHp; u.maxHp += e.buffHp; log(g, { t: 'buff', side: target.side, cardName: u.card.name, key: 'battleLog.buffHp', params: { card: u.card.name, hp: e.buffHp } }) }
      if (e.status) applyStatus(g, target.side, u, e.status)
    }
  } else {
    const a = P(g, target.side).artifacts.find((x) => x?.uid === target.uid)
    if (a && e.damage) dealToArtifact(g, a, target.side, e.damage, s)
  }
  if (e.draw) drawCards(g, s, e.draw)
  if (e.gold) { P(g, s).gold += e.gold; log(g, { t: 'gold', side: s, value: e.gold, key: 'battleLog.goldPlus', params: { gold: e.gold, src: srcName } }) }
}

function applyStatus(g: GameState, owner: Side, u: BoardUnit, st: TutStatus) {
  // Statusų imuniteto aura: blokuojamos TIK auros nurodytos būsenos (blessed – teigiama, niekada neblokuojama)
  if (st !== 'blessed' && u.auraStatusImmune?.includes(st)) {
    log(g, { t: 'status', side: owner, cardName: u.card.name, key: 'battleLog.statusImmune', params: { card: u.card.name, status: tref(`statusEffects.${st}.name`) } })
    return
  }
  const p = P(g, owner)
  // Sušaldytas/Apsvaigintas — trukmė priklauso nuo to, KADA uždėta:
  //  • savininko ėjime (pvz. užšaldai SAVO padarą): veikia likusį šį ėjimą + visą
  //    priešininko ėjimą; nuimama savininko KITO ėjimo PRADŽIOJE (integer until).
  //  • ne savininko ėjime (pvz. užšaldai PRIEŠO padarą savo ėjime): veikia likusį
  //    tavo ėjimą + VISĄ jo ateinantį ėjimą; nuimama TO ėjimo PABAIGOJE (until x.5),
  //    tad tavo kitame ėjime jis jau laisvas (gali atsakyti į atakas).
  // Degantis/Apnuodytas/Nutildytas/Palaimintas – kol pašalins efektas (PERMANENT)
  const ownTurn = g.mode === '2v2' && g.teams ? sameTeam(g, g.active, owner) : g.active === owner
  const until = st === 'burning' || st === 'poisoned' || st === 'silenced' || st === 'blessed'
    ? PERMANENT
    : ownTurn ? p.turnNumber + 1 : p.turnNumber + 1.5
  u.statuses[st] = until
  log(g, { t: 'status', side: owner, cardName: u.card.name, status: st, statusEvt: 'apply', statusId: st, src: { side: owner, uid: u.uid }, key: 'battleLog.statusApply', params: { icon: STATUS_META[st].icon, card: u.card.name, status: tref(`statusEffects.${st}.name`) } })
  fireGlobalListeners(g, 'onAnyStatus', { side: owner, status: st, srcRef: { kind: 'unit', side: owner, uid: u.uid }, srcName: u.card.name })
  if (st === 'silenced') {
    // Nutildymas nuima VISUS efektus: skydą, sėlinimą, raktažodžius (per patikras) ir
    // visus stat buffus – statai grįžta į bazinę kortą; patirta žala lieka.
    u.shield = false
    u.stealth = false
    u.tempBuffs = []
    u.auraAtk = 0; u.auraHp = 0; u.auraKw = []; u.auraShield = false; u.auraStealth = false; u.auraCantAttack = false; u.auraIgnoreTaunt = false
    const baseAtk = u.card.attack ?? 0
    const baseHp = u.card.health ?? 1
    u.atk = baseAtk
    u.maxHp = baseHp
    if (u.hp > baseHp) u.hp = baseHp
    log(g, { t: 'status', side: owner, cardName: u.card.name, key: 'battleLog.silencedUnit', params: { card: u.card.name, atk: baseAtk, hp: u.hp } })
    recomputeAuras(g)
  }
}

// ── Nauji primityvai + GameApi (effect engine integracijai) ─────────────────

function healUnitPrim(g: GameState, owner: Side, u: BoardUnit, n: number) {
  const b = u.hp
  u.hp = Math.min(u.maxHp, u.hp + n)
  if (u.hp > b) {
    log(g, { t: 'heal', side: owner, cardName: u.card.name, value: u.hp - b, key: 'battleLog.unitHealed', params: { card: u.card.name, hp: u.hp - b }, sound: 'heal' })
    fireGlobalListeners(g, 'onAnyHeal', { side: owner, srcRef: { kind: 'unit', side: owner, uid: u.uid }, srcName: u.card.name, hitUid: u.uid })
    if ((u.card.gameplay?.passiveAura?.enrageAttack ?? 0) > 0) recomputeAuras(g) // pagijus iki pilno – Įsiūtis dingsta
  }
}

function healPlayerPrim(g: GameState, s: Side, n: number) {
  const gained = applyPlayerHeal(g, s, n)
  if (gained > 0) { log(g, { t: 'heal', side: s, value: gained, key: `battleLog.playerHeal.${SK(s)}`, params: { hp: gained }, sound: 'heal' }); fireGlobalListeners(g, 'onAnyHeal', { side: s }) }
}

/** 770: „+X HP savo čempionui" (buffHealth → žaidėjas): prideda HP ir, jei reikia, pakelia maksimumą – kaip padaro +HP. */
function buffPlayerHpPrim(g: GameState, s: Side, n: number) {
  if (n <= 0 || g.winner) return
  const t = g.mode === '2v2' && g.teams ? g.teams[teamOfSeat(g, s)] : P(g, s)
  t.hp += n; if (t.hp > t.maxHp) t.maxHp = t.hp
  log(g, { t: 'heal', side: s, value: n, key: `battleLog.playerHeal.${SK(s)}`, params: { hp: n }, sound: 'heal' })
  fireGlobalListeners(g, 'onAnyHeal', { side: s })
}

function buffUnitPrim(g: GameState, owner: Side, u: BoardUnit, atk: number, hp: number, duration?: 'permanent' | 'endOfTurn' | 'untilNextTurn' | 'thisAttack') {
  if (atk !== 0) {
    u.atk = Math.max(0, u.atk + atk)
    log(g, { t: 'buff', side: owner, cardName: u.card.name, key: atk > 0 ? 'battleLog.buffAtk' : 'battleLog.loseAtk', params: { card: u.card.name, atk: Math.abs(atk) } })
  }
  if (hp > 0) {
    u.hp += hp; u.maxHp += hp
    log(g, { t: 'buff', side: owner, cardName: u.card.name, key: 'battleLog.buffHp', params: { card: u.card.name, hp } })
  } else if (hp < 0) {
    u.maxHp = Math.max(1, u.maxHp + hp)
    u.hp += hp
    log(g, { t: 'buff', side: owner, cardName: u.card.name, key: 'battleLog.loseHp', params: { card: u.card.name, hp: Math.abs(hp) } })
    if (u.hp <= 0) killUnit(g, owner, u)
  }
  if (duration && duration !== 'permanent' && (atk !== 0 || hp !== 0)) {
    (u.tempBuffs ??= []).push({ atk, hp, kind: duration, turn: P(g, owner).turnNumber })
  }
}

// Laikinų buff'ų nuėmimas: 'endOfTurn' – savo ėjimo pabaigoje; 'untilNextTurn' – kito savo ėjimo pradžioje.
function expireTempBuffs(g: GameState, s: Side, phase: 'beginTurn' | 'endTurn') {
  const p = P(g, s)
  for (const u of p.units) {
    if (!u || !u.tempBuffs || u.tempBuffs.length === 0) continue
    const keep: typeof u.tempBuffs = []
    for (const b of u.tempBuffs) {
      const expire = phase === 'endTurn' ? (b.kind === 'endOfTurn' && b.turn >= p.turnNumber) : (b.kind === 'untilNextTurn' && b.turn < p.turnNumber)
      if (!expire) { keep.push(b); continue }
      if (b.atk) u.atk = Math.max(0, u.atk - b.atk)
      if (b.hp) {
        u.maxHp = Math.max(1, u.maxHp - b.hp)
        // Laikinas +HP baigdamasis gyvybės NEATIMA: HP tik apkarpomas iki naujo maksimumo (755).
        // Laikinas −HP (debuff) baigdamasis grąžina atimtą gyvybę kaip anksčiau.
        u.hp = b.hp > 0 ? Math.min(u.hp, u.maxHp) : Math.max(1, u.hp - b.hp)
      }
      log(g, { t: 'buff', side: s, cardName: u.card.name, key: 'battleLog.tempBuffEnd', params: { card: u.card.name } })
    }
    u.tempBuffs = keep
  }
}

/** 939: „iki kito savo ėjimo pradžios“ – laikini raktažodžiai ir gynybinė ataka. */
function expireGuard(g: GameState, s: Side) {
  const p = P(g, s)
  for (const u of p.units) {
    if (!u) continue
    if (u.guardAtk && u.guardAtk.turn < p.turnNumber) delete u.guardAtk
    if (!u.tempKw?.length) continue
    for (const k of u.tempKw.filter((x) => x.turn < p.turnNumber)) {
      if (k.kw === 'shield') u.shield = false
      else if (k.kw === 'stealth') u.stealth = false
      else u.card.keywords = u.card.keywords.filter((x) => x !== k.kw)
      log(g, { t: 'buff', side: s, cardName: u.card.name, key: 'battleLog.tempBuffEnd', params: { card: u.card.name } })
    }
    u.tempKw = u.tempKw.filter((x) => x.turn >= p.turnNumber)
  }
}

// „Tik šios atakos metu" buff'ų nuėmimas – kviečiama atakai pasibaigus.
function expireThisAttackBuffs(g: GameState, s: Side, u: BoardUnit) {
  if (!u.tempBuffs?.length) return
  const keep: typeof u.tempBuffs = []
  for (const b of u.tempBuffs) {
    if (b.kind !== 'thisAttack') { keep.push(b); continue }
    if (b.atk) u.atk = Math.max(0, u.atk - b.atk)
    if (b.hp) {
        u.maxHp = Math.max(1, u.maxHp - b.hp)
        // Laikinas +HP baigdamasis gyvybės NEATIMA: HP tik apkarpomas iki naujo maksimumo (755).
        // Laikinas −HP (debuff) baigdamasis grąžina atimtą gyvybę kaip anksčiau.
        u.hp = b.hp > 0 ? Math.min(u.hp, u.maxHp) : Math.max(1, u.hp - b.hp)
      }
    log(g, { t: 'buff', side: s, cardName: u.card.name, key: 'battleLog.tempBuffEnd', params: { card: u.card.name } })
  }
  u.tempBuffs = keep
}

// ── Kontrolės perėmimas (takeControl) ────────────────────────────────────────
// Perkelia priešo padarą į newOwner pusę. duration: 'permanent' – visam laikui;
// 'endOfTurn' – grąžinamas valdytojo ėjimo pabaigoje; 'untilNextTurn' – kito
// valdytojo ėjimo pradžioje. Čempionų perimti negalima. Perimtas padaras gali
// pulti iškart (attacksUsed nunulinamas; summonedOnTurn senas, tad ne „sick").
function takeControlUnitPrim(g: GameState, newOwner: Side, owner: Side, u: BoardUnit, duration: 'permanent' | 'endOfTurn' | 'untilNextTurn', srcName: string) {
  if (owner === newOwner) return
  if (u.isChampion) { log(g, { t: 'blocked', side: newOwner, key: 'battleLog.championNoControl', params: { src: srcName } }); return }
  const from = P(g, owner), to = P(g, newOwner)
  const idx = from.units.findIndex((x) => x?.uid === u.uid)
  if (idx === -1) return
  const slot = freeUnitSlot(g, to)
  if (slot === -1) { log(g, { t: 'blocked', side: newOwner, key: 'battleLog.controlZoneFull', params: { src: srcName } }); return }
  from.units[idx] = null
  to.units[slot] = u
  u.attacksUsed = 0
  u.abilityUsed = false
  if (duration === 'permanent') delete u.control
  else u.control = { from: owner, kind: duration, turn: to.turnNumber }
  const durRef = tref(`battleLog.controlDuration.${duration}`)
  log(g, { t: 'buff', side: newOwner, cardName: u.card.name, statusEvt: 'apply', statusId: 'control', key: `battleLog.takeControl.${SK(newOwner)}`, params: { src: srcName, card: u.card.name, duration: durRef }, sound: 'summon', src: { side: newOwner, uid: u.uid } })
  recomputeAuras(g)
}

// Laikinos kontrolės pabaiga: padaras grąžinamas tikram šeimininkui.
// 'endOfTurn' – valdytojo ėjimo pabaigoje; 'untilNextTurn' – kito valdytojo ėjimo pradžioje.
function expireControl(g: GameState, s: Side, phase: 'beginTurn' | 'endTurn') {
  const p = P(g, s)
  let moved = false
  for (const u of [...p.units]) {
    if (!u?.control) continue
    const c = u.control
    const expire = phase === 'endTurn' ? (c.kind === 'endOfTurn' && c.turn >= p.turnNumber) : (c.kind === 'untilNextTurn' && c.turn < p.turnNumber)
    if (!expire) continue
    delete u.control
    const idx = p.units.findIndex((x) => x?.uid === u.uid)
    const back = P(g, c.from)
    const slot = freeUnitSlot(g, back)
    if (idx === -1) continue
    if (slot === -1) {
      log(g, { t: 'buff', side: s, cardName: u.card.name, key: `battleLog.controlStay.${SK(s)}`, params: { card: u.card.name } })
      continue
    }
    p.units[idx] = null
    back.units[slot] = u
    u.attacksUsed = 0
    moved = true
    log(g, { t: 'buff', side: c.from, cardName: u.card.name, statusEvt: 'remove', statusId: 'control', key: `battleLog.controlEnd.${SK(c.from)}`, params: { card: u.card.name }, src: { side: c.from, uid: u.uid } })
  }
  if (moved) recomputeAuras(g)
}

function discardCardsPrim(g: GameState, s: Side, n: number, chooser: 'caster' | 'opponent' | 'random' | 'blind' = 'random') {
  const p = P(g, s)
  for (let i = 0; i < n && p.hand.length > 0; i++) {
    // 'random'  – pigiausia korta (deterministinis, kaip iki šiol)
    // 'caster'  – kortos savininkas metą pigiausią (jam palankiausia)
    // 'opponent'– priešininkas renka BRANGIAUSIĄ (jam palankiausia)
    // 'blind'   – tikrai atsitiktinė (939)
    const idx = chooser === 'blind' ? Math.floor(rng() * p.hand.length) : chooser === 'opponent'
      ? p.hand.reduce((best, c, ci) => (c.gold > p.hand[best].gold ? ci : best), 0)
      : p.hand.reduce((best, c, ci) => (c.gold < p.hand[best].gold ? ci : best), 0)
    const [c] = p.hand.splice(idx, 1)
    p.discard.push(c)
    log(g, { t: 'discardGold', side: s, cardName: c.name, key: `battleLog.discard.${SK(s)}`, params: { card: c.name } })
  }
}

function destroyArtifactPrim(g: GameState, owner: Side, uid: string) {
  const p = P(g, owner)
  const a = p.artifacts.find((x) => x?.uid === uid)
  if (!a) return
  p.artifacts = p.artifacts.map((x) => (x?.uid === uid ? null : x))
  p.discard.push(a.card)
  recomputeAuras(g)
  log(g, { t: 'death', side: owner, cardName: a.card.name, key: 'battleLog.artifactDestroyed', params: { card: a.card.name }, sound: 'death' })
  fireArtifactDeath(g, owner, a.card)
}

/** 770: „Panaikina aktyvų lauką" (destroy → activeField): laukas keliauja į savininko kapinyną. */
function destroyActiveFieldPrim(g: GameState, caster: Side, srcName: string) {
  if (!g.field) { log(g, { t: 'blocked', side: caster, key: 'battleLog.noValidTarget', params: { src: srcName } }); return }
  const f = g.field
  fireTrigger(gameApi, g, f.owner, 'onFieldLeave', 1)
  P(g, f.owner).discard.push(f.card)
  log(g, { t: 'field', side: caster, cardName: f.card.name, key: 'battleLog.fieldReplaced', params: { card: f.card.name }, sound: 'death' })
  g.field = null
  recomputeAuras(g)
}

/** 770: sunaikinto artefakto „kai sunaikinamas" (onDeath) efektai – iki tol variklis juos šaudė tik padarams. */
function fireArtifactDeath(g: GameState, owner: Side, card: TutCard) {
  const ms = (card.mappings ?? []).filter((m) => m.trigger === 'onDeath')
  if (ms.length === 0 || g.winner) return
  log(g, { t: 'lastwish', side: owner, cardName: card.name, key: 'battleLog.artifactTrigger', params: { card: card.name } })
  applyMappings(gameApi, g, owner, card.mappings ?? [], 'onDeath', { sourceName: card.name, depth: 1 })
}

function returnUnitToHandPrim(g: GameState, owner: Side, u: BoardUnit) {
  const p = P(g, owner)
  const idx = p.units.findIndex((x) => x?.uid === u.uid)
  if (idx === -1) return
  p.units[idx] = null
  if (p.hand.length >= 10) {
    p.discard.push(u.card)
    log(g, { t: 'handBurn', side: owner, cardName: u.card.name, key: 'battleLog.handFullBurn', params: { card: u.card.name } })
  } else {
    p.hand.push(u.card)
    log(g, { t: 'returnHand', side: owner, cardName: u.card.name, key: 'battleLog.returnHand', params: { card: u.card.name }, src: { side: owner, uid: u.uid }, sound: 'draw' })
  }
}

type SummonZoneOpts = { costMax?: number; subtype?: string; factionId?: number; count?: number }
/** „Gali būti iškviestas vietoje X“ (gameplay.summonAlias): ar kortos alias'as yra ieškomų vardų sąraše. */
function summonAliasMatches(c: TutCard, whitelist: string[]): boolean {
  const al = (c.gameplay?.summonAlias ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
  return al.some((a) => whitelist.includes(a))
}
type SummonAdvOpts = { zones?: ('hand' | 'deck' | 'discard')[]; costMin?: number; costMax?: number; subtype?: string; factionId?: number; count?: number; choose?: boolean; names?: string }
/** Vieno iškvietimo rezultatas: 'ok' – padaras įrašytas į būseną; kitaip – priežastis. */
type SummonOnce = 'ok' | 'noSlot' | 'noCard'

function nextSummonSeq(g: GameState): number {
  const gg = g as unknown as { __summonSeq?: number }
  gg.__summonSeq = (gg.__summonSeq ?? 0) + 1
  return gg.__summonSeq
}

/** VIENAS iškvietimas iš zonos. Laisva vieta tikrinama BŪTENT ŠIUO momentu
 *  (ne rezervuojama iš anksto) – tarp grandinės žingsnių lenta gali pasikeisti. */
function summonOneFromZone(g: GameState, s: Side, zone: 'hand' | 'deck' | 'discard', opts?: SummonZoneOpts): SummonOnce {
  const p = P(g, s)
  const src = zone === 'hand' ? p.hand : zone === 'deck' ? p.deck : p.discard
  const zoneRef = tref(`battleLog.zone.${zone}`)
  const want = (opts?.subtype ?? '').trim().toLowerCase()
  const wantFac = opts?.factionId ?? 0
  const eligible = (c: TutCard) =>
    c.type === 'unit' &&
    (opts?.costMax == null || (c.gold ?? 0) <= opts.costMax) &&
    (!want || (c.subtype ?? '').toLowerCase() === want) &&
    (!wantFac || c.factionId === wantFac)
  const slot = freeUnitSlot(g, p)
  if (slot === -1) { log(g, { t: 'blocked', side: s, key: 'battleLog.zoneFullSummon' }); return 'noSlot' }
  const idx = src.findIndex(eligible)
  if (idx === -1) { log(g, { t: 'blocked', side: s, key: 'battleLog.noSummonTargetZone', params: { zone: zoneRef } }); return 'noCard' }
  const [card] = src.splice(idx, 1)
  const from: SummonSource = zone === 'discard' ? 'graveyard' : zone === 'deck' ? 'deck' : 'hand'
  p.units[slot] = {
    uid: card.uid + '-s' + g.globalTurn + '-' + nextSummonSeq(g), card,
    atk: card.attack ?? 0, hp: card.health ?? 1, maxHp: card.health ?? 1,
    shield: card.keywords.includes('shield'),
    stealth: card.keywords.includes('stealth'),
    statuses: {}, summonedOnTurn: g.globalTurn, attacksUsed: 0,
    isChampion: false, phase: 0, abilityUsed: false,
    summonedFrom: from,
  }
  ;(g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid = p.units[slot]?.uid
  log(g, { t: 'play', side: s, cardName: card.name, key: 'battleLog.summonByEffect', params: { card: card.name }, sound: 'summon', fromZone: from })
  afterSummon(g, s, card, from)
  return 'ok'
}

/** VIENAS iškvietimas „advanced" taisyklėmis (kelios zonos / kainos rėžis / vardų sąrašas). */
function summonOneAdvanced(g: GameState, s: Side, opts: SummonAdvOpts): SummonOnce {
  const p = P(g, s)
  const zones = (opts.zones && opts.zones.length ? opts.zones : ['hand', 'deck', 'discard']) as ('hand' | 'deck' | 'discard')[]
  const want = (opts.subtype ?? '').trim().toLowerCase()
  const wantFacA = opts.factionId ?? 0
  const nameWhitelist = (opts.names ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
  const eligible = (c: TutCard) =>
    c.type === 'unit' &&
    (opts.costMax == null || (c.gold ?? 0) <= opts.costMax) &&
    (opts.costMin == null || (c.gold ?? 0) >= opts.costMin) &&
    (!want || (c.subtype ?? '').toLowerCase() === want) &&
    (!wantFacA || c.factionId === wantFacA) &&
    (nameWhitelist.length === 0 || nameWhitelist.includes(c.name.trim().toLowerCase()) || summonAliasMatches(c, nameWhitelist))
  const slot = freeUnitSlot(g, p)
  if (slot === -1) { log(g, { t: 'blocked', side: s, key: 'battleLog.zoneFullSummon' }); return 'noSlot' }
  let src: TutCard[] | null = null
  let idx = -1
  let foundZone: 'hand' | 'deck' | 'discard' = 'deck'
  for (const z of zones) {
    const arr = z === 'hand' ? p.hand : z === 'deck' ? p.deck : p.discard
    const j = arr.findIndex(eligible)
    if (j !== -1) { src = arr; idx = j; foundZone = z; break }
  }
  if (!src || idx === -1) { log(g, { t: 'blocked', side: s, key: 'battleLog.noSummonTarget' }); return 'noCard' }
  const [card] = src.splice(idx, 1)
  const from: SummonSource = foundZone === 'discard' ? 'graveyard' : foundZone === 'deck' ? 'deck' : 'hand'
  p.units[slot] = {
    uid: card.uid + '-sa' + g.globalTurn + '-' + nextSummonSeq(g), card,
    atk: card.attack ?? 0, hp: card.health ?? 1, maxHp: card.health ?? 1,
    shield: card.keywords.includes('shield'), stealth: card.keywords.includes('stealth'),
    statuses: {}, summonedOnTurn: g.globalTurn, attacksUsed: 0, isChampion: false, phase: 0, abilityUsed: false,
    summonedFrom: from,
  }
  ;(g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid = p.units[slot]?.uid
  log(g, { t: 'play', side: s, cardName: card.name, key: 'battleLog.summonByEffect', params: { card: card.name }, sound: 'summon', fromZone: from })
  afterSummon(g, s, card, from)
  return 'ok'
}

function summonFromZonePrim(g: GameState, s: Side, zone: 'hand' | 'deck' | 'discard', opts?: SummonZoneOpts) {
  const count = Math.max(1, opts?.count ?? 1)
  if (summonOneFromZone(g, s, zone, opts) !== 'ok') return
  const rest = count - 1
  if (rest <= 0) return
  // Kovos šūksnio kontekste likusius iškviečiam PO VIENĄ (žr. advanceSummonChain).
  if (seqSummonArmed > 0) { pushSummonFrame(g, { side: s, kind: 'zone', zone, opts: opts ?? {}, remaining: rest, sourceName: seqSummonSource.name, sourceUid: seqSummonSource.uid }); return }
  for (let n = 0; n < rest; n++) if (summonOneFromZone(g, s, zone, opts) !== 'ok') return
}

function summonAdvancedPrim(g: GameState, s: Side, opts: SummonAdvOpts) {
  const p = P(g, s)
  const count = Math.max(1, opts.count ?? 1)
  if (opts.choose && human(g, s) && !g.pendingSummon) {
    // (!g.pendingSummon: jei pasirinkimo langas jau uzimtas ankstesnio efekto,
    //  nauja NEperrasom - zemiau iskvieciam automatiskai, kad efektas nepraputu)
    const zones = (opts.zones && opts.zones.length ? opts.zones : ['hand', 'deck', 'discard']) as ('hand' | 'deck' | 'discard')[]
    const want = (opts.subtype ?? '').trim().toLowerCase()
    const wantFacA = opts.factionId ?? 0
    const nameWhitelist = (opts.names ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean)
    const eligible = (c: TutCard) =>
      c.type === 'unit' &&
      (opts.costMax == null || (c.gold ?? 0) <= opts.costMax) &&
      (opts.costMin == null || (c.gold ?? 0) >= opts.costMin) &&
      (!want || (c.subtype ?? '').toLowerCase() === want) &&
      (!wantFacA || c.factionId === wantFacA) &&
      (nameWhitelist.length === 0 || nameWhitelist.includes(c.name.trim().toLowerCase()) || summonAliasMatches(c, nameWhitelist))
    const options: { card: TutCard; zone: 'hand' | 'deck' | 'discard' }[] = []
    for (const z of zones) {
      const arr = z === 'hand' ? p.hand : z === 'deck' ? p.deck : p.discard
      for (const c of arr) if (eligible(c)) options.push({ card: c, zone: z })
    }
    if (options.length === 0) { log(g, { t: 'blocked', side: s, key: 'battleLog.noSummonTarget' }); return }
    g.pendingSummon = { caster: s, choose: Math.min(count, options.length), options }
    log(g, { t: 'play', side: s, key: 'battleLog.chooseSummon', params: { n: Math.min(count, options.length) } })
    return
  }
  if (summonOneAdvanced(g, s, opts) !== 'ok') return
  const rest = count - 1
  if (rest <= 0) return
  if (seqSummonArmed > 0) { pushSummonFrame(g, { side: s, kind: 'advanced', opts, remaining: rest, sourceName: seqSummonSource.name, sourceUid: seqSummonSource.uid }); return }
  for (let n = 0; n < rest; n++) if (summonOneAdvanced(g, s, opts) !== 'ok') return
}

// ── Nuoseklių Kovos šūksnio iškvietimų grandinė ──────────────────────────────
// Kai Kovos šūksnis iškviečia kelis padarus, jie NEatsiranda vienu metu: pirmas
// įrašomas iškart, likusieji – po vieną, kiekvienas savo `advanceSummonChain()`
// tick'u (UI tarp jų laukia BATTLECRY_SEQUENTIAL_SUMMON_DELAY_MS). Tai NE vizualus
// atidėjimas: kiekvienas padaras į mūšio būseną patenka būtent savo momentu,
// prieš tai iš naujo patikrinus laisvas vietas, o įdėtiniai Kovos šūksniai
// išsprendžiami iki galo prieš tęsiant tėvinę grandinę (depth-first).
export type SummonChainFrame = {
  side: Side
  kind: 'zone' | 'advanced'
  zone?: 'hand' | 'deck' | 'discard'
  opts: SummonZoneOpts & SummonAdvOpts
  remaining: number
  sourceName: string
  sourceUid?: string
  /** Likę to paties šaltinio mapping'ai – vykdomi tik pabaigus VISĄ šio kadro
   *  grandinę, kad efektų eiliškumas sutaptų su senuoju sinchroniniu elgesiu. */
  after?: { side: Side; sourceName: string; sourceUid?: string; mappings: EffectMapping[]; chosenTarget?: TargetRef }
}

/** >0 – esam Kovos šūksnio kontekste, kur iškvietimai skaidomi į atskirus žingsnius. */
let seqSummonArmed = 0
let seqSummonSource: { name: string; uid?: string } = { name: '' }

function pushSummonFrame(g: GameState, f: SummonChainFrame) {
  if (!g.summonChain) g.summonChain = []
  g.summonChain.unshift(f)  // įdėtiniai kadrai sprendžiami pirma (depth-first)
}

/** Vykdo mapping'ų sąrašą taip, kad iškvietimai būtų nuoseklūs, o likę
 *  mapping'ai palauktų grandinės pabaigos (`frame.after`). */
function runMappingsDeferrable(
  g: GameState, s: Side, sourceName: string, sourceUid: string | undefined,
  mappings: EffectMapping[], chosenTarget: TargetRef | undefined, canDefer: boolean, depth = 1,
) {
  const prevSrc = seqSummonSource
  if (canDefer) { seqSummonArmed++; seqSummonSource = { name: sourceName, uid: sourceUid } }
  try {
    for (let i = 0; i < mappings.length; i++) {
      const m = mappings[i]
      applyMapping(gameApi, g, s, m, {
        sourceName, sourceUid, depth,
        chosenTarget: chosenTarget ? toResolved(chosenTarget) : undefined,
      })
      if (g.winner) break
      const fr = g.summonChain?.[0]
      if (canDefer && fr && !fr.after && i + 1 < mappings.length) {
        fr.after = { side: s, sourceName, sourceUid, mappings: mappings.slice(i + 1), chosenTarget }
        break
      }
    }
  } finally {
    if (canDefer) { seqSummonArmed--; seqSummonSource = prevSrc }
  }
}

/** Vienas grandinės žingsnis: įrašo VIENĄ padarą į mūšio būseną arba užbaigia kadrą.
 *  Grąžina done=true, kai visa grandinė (su įdėtinėmis) baigta. */
export function advanceSummonChain(g: GameState): { ok: boolean; done: boolean } {
  const st = g.summonChain
  if (!st || st.length === 0) { g.summonChain = null; return { ok: true, done: true } }
  const f = st[0]
  if (f.remaining <= 0) { finishSummonFrame(g, f); return { ok: true, done: !g.summonChain?.length } }
  const prevSrc = seqSummonSource
  seqSummonArmed++
  seqSummonSource = { name: f.sourceName, uid: f.sourceUid }
  try {
    const res = f.kind === 'zone' ? summonOneFromZone(g, f.side, f.zone ?? 'deck', f.opts) : summonOneAdvanced(g, f.side, f.opts)
    f.remaining = res === 'ok' ? f.remaining - 1 : 0  // nepavykus – likusių šio kadro iškvietimų nebandom (senas elgesys)
  } finally {
    seqSummonArmed--
    seqSummonSource = prevSrc
  }
  checkWin(g)
  // jei kadras baigtas ir jokių įdėtinių kadrų nebeliko – iškart užbaigiam (be papildomos pauzės)
  if (g.summonChain?.[0] === f && f.remaining <= 0) finishSummonFrame(g, f)
  if (g.summonChain && g.summonChain.length === 0) g.summonChain = null
  return { ok: true, done: !g.summonChain?.length }
}

function finishSummonFrame(g: GameState, f: SummonChainFrame) {
  const st = g.summonChain
  if (!st) return
  const i = st.indexOf(f)
  if (i !== -1) st.splice(i, 1)
  if (f.after && !g.winner) {
    const a = f.after
    f.after = undefined
    runMappingsDeferrable(g, a.side, a.sourceName, a.sourceUid, a.mappings, a.chosenTarget, true)
    checkWin(g)
  }
  if (g.summonChain && g.summonChain.length === 0) g.summonChain = null
}

/** Saugiklis: išsprendžia visą likusią grandinę iškart (AI/tinklas/ėjimo pabaiga). */
export function flushSummonChain(g: GameState) {
  let guard = 0
  while (g.summonChain && g.summonChain.length > 0 && guard++ < 200) advanceSummonChain(g)
  g.summonChain = null
}

function unitCount(p: PlayerState): number { return p.units.filter((u) => u != null).length }
/** Laisva padaro vieta atsižvelgiant į lauko limitą (Platusis laukas: iki 10). Auga masyvas iki cap. */
function freeUnitSlot(g: GameState, p: PlayerState): number {
  const cap = fieldEngine.creatureCap(g, p.side)
  // Mirštantis padaras (vykdomas jo Paskutinis noras, korta dar stovi vietoje) vietos
  // NEužima: jei lenta pilna tik dėl jo – iškviečiamas padaras gauna jo vietą (755).
  const dying = (g as unknown as { __dyingUids?: string[] }).__dyingUids ?? []
  const isDying = (u: BoardUnit | null): boolean => !!u && dying.includes(u.uid)
  if (p.units.filter((u) => u != null && !isDying(u)).length >= cap) return -1
  const idx = p.units.findIndex((u) => u === null)
  if (idx !== -1) return idx
  if (p.units.length < cap) { p.units.push(null); return p.units.length - 1 }
  const di = p.units.findIndex((u) => isDying(u))
  if (di !== -1) { p.units[di] = null; return di }   // killUnitInner pats pastebi, kad vieta perimta
  return -1
}
/** Padarų zonos limitas pusei (UI). */
export function boardCreatureCap(g: GameState, s: Side): number { return fieldEngine.creatureCap(g, s) }

function placeUnit(g: GameState, p: PlayerState, card: TutCard, suffix: string, source: 'play' | 'hand' | 'deck' | 'graveyard' = 'play') {
  const slot = freeUnitSlot(g, p)
  if (slot === -1) return false
  p.units[slot] = {
    uid: card.uid + suffix, card,
    atk: card.attack ?? 0, hp: card.health ?? 1, maxHp: card.health ?? 1,
    shield: card.keywords.includes('shield'), stealth: card.keywords.includes('stealth'),
    statuses: {}, summonedOnTurn: g.globalTurn, attacksUsed: 0, isChampion: false, phase: 0, abilityUsed: false,
    summonedFrom: source,
  }
  ;(g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid = card.uid + suffix
  return true
}

// ── Kampanijos scenarijaus API ───────────────────────────────────────────────
/**
 * Kampanijos scenarijui: iškviesti IŠORINĘ kortą (ne iš žaidėjo zonų — pvz.
 * bangos priešą pagal DB kortą) į pusės lentą. Grąžina uid arba null (lenta
 * pilna). Su log'u + afterSummon (auros, onAnySummon) — kaip zoniniai summon'ai.
 */
export function spawnExternalUnit(
  g: GameState, s: Side, card: TutCard,
  opts?: { buffs?: { attack?: number; health?: number }; summonSick?: boolean },
): string | null {
  const p = P(g, s)
  const suffix = `-camp${g.globalTurn}-${nextSummonSeq(g)}`
  if (!placeUnit(g, p, card, suffix, 'deck')) {
    log(g, { t: 'blocked', side: s, key: 'battleLog.zoneFullSummon' })
    return null
  }
  const uid = card.uid + suffix
  const u = p.units.find((x) => x?.uid === uid)
  if (u) {
    if (opts?.buffs?.attack) u.atk += opts.buffs.attack
    if (opts?.buffs?.health) { u.hp += opts.buffs.health; u.maxHp += opts.buffs.health }
    if (opts?.summonSick === false) u.summonedOnTurn = -1
  }
  log(g, { t: 'play', side: s, cardName: card.name, key: 'battleLog.summonByEffect', params: { card: card.name }, sound: 'summon', src: { side: s, uid } })
  afterSummon(g, s, card, 'deck')
  return uid
}

/** Kampanijos scenarijui: priverstinė kovos pabaiga (winner + 'win' log įvykis). */
export function forceBattleEnd(g: GameState, winner: Side): void {
  if (g.winner) return
  g.winner = winner
  log(g, { t: 'win', side: winner, key: winner === 'you' ? 'battleLog.winYou' : 'battleLog.winAi' })
}

/** Žaidėjo iškvietimo pasirinkimo užbaigimas. */
export function resolveSummonChoice(g: GameState, chosenUids: string[]): { ok: boolean; reason?: string } {
  const ps = g.pendingSummon
  if (!ps) return { ok: true }
  // Suvartojam IS KARTO (kaip resolveCopyEffect/resolveChoice): iskviesto padaro
  // Kovos suksnis (afterSummon -> fireEntryMappings zemiau) gali sukurti NAUJA
  // pendingSummon (pvz. Ele -> Muncis -> jo suksnis renkasi Pirata zvalga) -
  // baigiamasis `g.pendingSummon = null` ji istrindavo ir grandine tyliai nutrukdavo.
  g.pendingSummon = null
  const p = P(g, ps.caster)
  for (const uid of chosenUids.slice(0, ps.choose)) {
    const opt = ps.options.find((o) => o.card.uid === uid)
    if (!opt) continue
    const arr = opt.zone === 'hand' ? p.hand : opt.zone === 'deck' ? p.deck : (opt.side ? P(g, opt.side) : p).discard
    const idx = arr.findIndex((c) => c.uid === uid)
    if (idx === -1) continue
    const slotFree = freeUnitSlot(g, p)
    if (slotFree === -1) { log(g, { t: 'blocked', side: ps.caster, key: 'battleLog.zoneFull' }); break }
    const [card] = arr.splice(idx, 1)
    placeUnit(g, p, card, '-sc' + g.globalTurn, opt.zone === 'discard' ? 'graveyard' : opt.zone)
    log(g, { t: 'play', side: ps.caster, cardName: card.name, key: 'battleLog.summonChosen', params: { card: card.name }, sound: 'summon', fromZone: opt.zone === 'discard' ? 'graveyard' : opt.zone === 'deck' ? 'deck' : 'hand' })
    const placedUid = (g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid
    afterSummon(g, ps.caster, card, opt.zone === 'discard' ? 'graveyard' : opt.zone === 'deck' ? 'deck' : 'hand')
    for (const m of ps.after ?? []) {
      if (g.winner) break
      ;(g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid = placedUid   // iškvietimo trigeriai galėjo iškviesti kitą
      applyMapping(gameApi, g, ps.caster, m, { sourceName: ps.afterSource?.name ?? card.name, sourceUid: ps.afterSource?.uid, depth: 1 })
    }
  }
  return { ok: true }
}

// ── #5: efekto kopijavimas iš kapinyno ──
function mappingCount(c: TutCard): number { return (c.mappings ?? []).length }
function copyEffectPrim(g: GameState, s: Side, sourceUid: string | undefined, sourceName: string, fromSide: 'own' | 'enemy' | 'any') {
  if (!sourceUid) { log(g, { t: 'blocked', side: s, key: 'battleLog.copyNoSource', params: { src: sourceName } }); return }
  const sides: Side[] = fromSide === 'own' ? [s] : fromSide === 'enemy' ? [other(s)] : [s, other(s)]
  const options: { card: TutCard; side: Side }[] = []
  for (const sd of sides) for (const c of P(g, sd).discard) if (c.type === 'unit' && mappingCount(c) > 0) options.push({ card: c, side: sd })
  if (options.length === 0) { log(g, { t: 'blocked', side: s, key: 'battleLog.copyNoGraveTarget', params: { src: sourceName } }); return }
  if (human(g, s)) {
    g.pendingCopy = { caster: s, sourceUid, sourceName, options }
    log(g, { t: 'play', side: s, key: 'battleLog.copyChoose' })
    return
  }
  const best = options.reduce((a, b) => (mappingCount(b.card) > mappingCount(a.card) ? b : a))
  applyCopyEffect(g, s, sourceUid, best.card)
}
function applyCopyEffect(g: GameState, s: Side, sourceUid: string, srcCard: TutCard) {
  const u = P(g, s).units.find((x): x is BoardUnit => !!x && x.uid === sourceUid)
  if (!u) { log(g, { t: 'blocked', side: s, key: 'battleLog.copySourceGone' }); return }
  const copied = srcCard.mappings ?? []
  if (copied.length === 0) return
  u.card = { ...u.card, mappings: [...(u.card.mappings ?? []), ...copied.map((m) => ({ ...m }))] }
  log(g, { t: 'buff', side: s, cardName: u.card.name, key: 'battleLog.copyEffect', params: { card: u.card.name, from: srcCard.name }, src: { side: s, uid: sourceUid } })
  // Nukopijuoti Kovos šūksniai (onSummon/onPlay) suveikia IŠKART (mėgdžiotojas):
  // taikinio reikalaujantys → pendingBattlecry (žaidėjas renkasi), kiti — auto.
  const all = u.card.mappings ?? []
  const start = all.length - copied.length
  const copiedEntries = all.map((m, i) => ({ m, i })).slice(start).filter((x) => x.m.trigger === 'onSummon' || x.m.trigger === 'onPlay')
  if (copiedEntries.length > 0) fireEntryMappings(g, s, u, copiedEntries)
}
export function resolveCopyEffect(g: GameState, chosenUid: string): { ok: boolean; reason?: string } {
  const pc = g.pendingCopy
  if (!pc) return { ok: true }
  const opt = pc.options.find((o) => o.card.uid === chosenUid)
  g.pendingCopy = null
  if (opt) {
    if (pc.mode === 'lastwish') applyGraveyardLastwish(g, pc.caster, pc.sourceUid || undefined, pc.sourceName, opt.card, pc.repeatOnDeath !== false, pc.glwActivateNow !== false)
    else if (pc.mode === 'cast') applyCastGraveyardEffect(g, pc.caster, pc.sourceUid || undefined, pc.sourceName, opt.card, pc.castFilter)
    else applyCopyEffect(g, pc.caster, pc.sourceUid, opt.card)
    checkWin(g)
  }
  return { ok: true }
}

// ── Kapinyno kortos efekto PANAUDOJIMAS (castEffectFromGraveyard) ─────────────
// Skirtingai nuo copyEffectFromGraveyard (prisega mapping'us šaltinio kortai) —
// čia pasirinktos kapinyno kortos efektai ĮVYKDOMI IŠKART vieną kartą.
// Filtras: 'battlecry' = tik onSummon/onPlay/onCast; 'lastwish' = tik onDeath;
// nenurodžius – visi mapping'ai. Tinka BET KOKIA korta (ne tik padarai).
function castableMappingsOf(c: TutCard, filter?: 'battlecry' | 'lastwish'): EffectMapping[] {
  // Savireferentiniai / rekursiniai efektai praleidžiami (kaip lastwishMappingsOf)
  const maps = (c.mappings ?? []).filter((m) =>
    m.effect !== 'resurrectSelf' && m.effect !== 'selfToEnemyHand' && m.effect !== 'selfToOwnHand' && m.effect !== 'selfToOwnDeck'
    && m.effect !== 'castEffectFromGraveyard')
  if (filter === 'battlecry') return maps.filter((m) => m.trigger === 'onSummon' || m.trigger === 'onPlay' || m.trigger === 'onCast')
  if (filter === 'lastwish') return maps.filter((m) => m.trigger === 'onDeath')
  return maps
}
function castGraveyardEffectPrim(g: GameState, s: Side, sourceUid: string | undefined, sourceName: string, fromSide: 'own' | 'enemy' | 'any', filter?: 'battlecry' | 'lastwish') {
  const sides: Side[] = fromSide === 'own' ? [s] : fromSide === 'enemy' ? [other(s)] : [s, other(s)]
  const options: { card: TutCard; side: Side }[] = []
  for (const sd of sides) for (const c of P(g, sd).discard) if (c.type !== 'curse' && castableMappingsOf(c, filter).length > 0) options.push({ card: c, side: sd })
  if (options.length === 0) { log(g, { t: 'blocked', side: s, key: 'battleLog.castFxNoGraveTarget', params: { src: sourceName } }); return }
  if (human(g, s)) {
    g.pendingCopy = { caster: s, sourceUid: sourceUid ?? '', sourceName, options, mode: 'cast', castFilter: filter }
    log(g, { t: 'play', side: s, key: 'battleLog.castFxChoose' })
    return
  }
  const best = options.reduce((a, b) => (castableMappingsOf(b.card, filter).length > castableMappingsOf(a.card, filter).length ? b : a))
  applyCastGraveyardEffect(g, s, sourceUid, sourceName, best.card, filter)
}
function applyCastGraveyardEffect(g: GameState, s: Side, sourceUid: string | undefined, sourceName: string, srcCard: TutCard, filter?: 'battlecry' | 'lastwish') {
  const maps = castableMappingsOf(srcCard, filter)
  if (maps.length === 0) return
  log(g, { t: 'spell', side: s, cardName: srcCard.name, key: 'battleLog.castFxActivate', params: { src: sourceName, card: srcCard.name }, src: sourceUid ? { side: s, uid: sourceUid } : { side: s } })
  for (const m of maps) {
    applyMapping(gameApi, g, s, m, { sourceName: srcCard.name, sourceUid, depth: 1, allMappings: maps })
    if (g.winner) return
  }
}

// ── Kapinyno Paskutinio noro aktyvavimas (battlecry) ─────────────────────────
// Pasirenkamas kapinyno padaras su onDeath mapping'ais; jo Paskutinis noras
// aktyvuojamas iškart. Jei repeatOnDeath – tie patys mapping'ai prisegami šaltinio
// kortai kaip onDeath, tad jos Paskutinis noras pakartos tą patį efektą.
function lastwishMappingsOf(c: TutCard): EffectMapping[] {
  return (c.mappings ?? []).filter((m) => m.trigger === 'onDeath' && m.effect !== 'resurrectSelf' && m.effect !== 'selfToEnemyHand' && m.effect !== 'selfToOwnHand' && m.effect !== 'selfToOwnDeck')
}
function activateGraveyardLastwishPrim(g: GameState, s: Side, sourceUid: string | undefined, sourceName: string, fromSide: 'own' | 'enemy' | 'any', repeatOnDeath: boolean, activateNow = true) {
  const sides: Side[] = fromSide === 'own' ? [s] : fromSide === 'enemy' ? [other(s)] : [s, other(s)]
  const options: { card: TutCard; side: Side }[] = []
  for (const sd of sides) for (const c of P(g, sd).discard) if (c.type === 'unit' && lastwishMappingsOf(c).length > 0) options.push({ card: c, side: sd })
  if (options.length === 0) { log(g, { t: 'blocked', side: s, key: 'battleLog.glwNoGraveTarget', params: { src: sourceName } }); return }
  if (human(g, s)) {
    g.pendingCopy = { caster: s, sourceUid: sourceUid ?? '', sourceName, options, mode: 'lastwish', repeatOnDeath, glwActivateNow: activateNow }
    log(g, { t: 'play', side: s, key: 'battleLog.glwChoose' })
    return
  }
  const best = options.reduce((a, b) => (lastwishMappingsOf(b.card).length > lastwishMappingsOf(a.card).length ? b : a))
  applyGraveyardLastwish(g, s, sourceUid, sourceName, best.card, repeatOnDeath, activateNow)
}
function applyGraveyardLastwish(g: GameState, s: Side, sourceUid: string | undefined, sourceName: string, srcCard: TutCard, repeatOnDeath: boolean, activateNow = true) {
  const lw = lastwishMappingsOf(srcCard)
  if (lw.length === 0) return
  if (activateNow) {
    log(g, { t: 'lastwish', side: s, cardName: srcCard.name, key: 'battleLog.glwActivate', params: { src: sourceName, card: srcCard.name } })
    for (const m of lw) {
      applyMapping(gameApi, g, s, m, { sourceName: srcCard.name, sourceUid, depth: 1 })
      if (g.winner) return
    }
  }
  // Tęstinumas: šaltinio padaro Paskutinis noras – tas pats efektas dar kartą
  if (repeatOnDeath && sourceUid) {
    const u = P(g, s).units.find((x): x is BoardUnit => !!x && x.uid === sourceUid)
    if (u) {
      u.card = { ...u.card, mappings: [...(u.card.mappings ?? []), ...lw.map((m) => ({ ...m }))] }
      log(g, { t: 'buff', side: s, cardName: u.card.name, key: 'battleLog.glwRepeatSaved', params: { card: u.card.name, from: srcCard.name }, src: { side: s, uid: u.uid } })
    }
  }
}

function drawAdvancedPrim(g: GameState, s: Side, opts: { count: number; fromGraveyard?: boolean; cardType?: string; keep?: number }) {
  const p = P(g, s)
  const typeOk = (c: TutCard) => c.type !== 'curse' && (!opts.cardType || c.type === opts.cardType)
  const count = Math.max(1, opts.count)
  // iš kapinyno (atsitiktinė) → ranka
  if (opts.fromGraveyard) {
    const pool = shuffle(p.discard.filter(typeOk))
    if (pool.length === 0) { log(g, { t: 'blocked', side: s, key: 'battleLog.graveNoDraw' }); return }
    let drawn = 0
    for (const c of pool) {
      if (drawn >= count) break
      const idx = p.discard.findIndex((x) => x.uid === c.uid); if (idx === -1) continue
      p.discard.splice(idx, 1)
      if (p.hand.length >= 10) { p.discard.push(c); log(g, { t: 'handBurn', side: s, cardName: c.name, key: 'battleLog.handFullStayGrave', params: { card: c.name } }) }
      else { p.hand.push(c); drawn++; log(g, { t: 'draw', side: s, cardName: c.name, key: `battleLog.drawFromGrave.${SK(s)}`, params: { card: c.name }, sound: 'draw' }) }
    }
    return
  }
  // traukti tinkamas iš kaladės viršaus (deck galas = viršus)
  const drawn: TutCard[] = []
  for (let i = p.deck.length - 1; i >= 0 && drawn.length < count; i--) {
    if (typeOk(p.deck[i])) { drawn.push(p.deck[i]); p.deck.splice(i, 1) }
  }
  if (drawn.length === 0) { log(g, { t: 'blocked', side: s, key: 'battleLog.deckNoDraw' }); return }
  // traukti N → pasilikti K (pop-up); kitas išmesti
  if (opts.keep != null && opts.keep < drawn.length) {
    const discardN = drawn.length - opts.keep
    if (human(g, s)) {
      g.pendingPeek = { caster: s, victim: s, choose: discardN, cards: drawn, toHand: true }
      log(g, { t: 'play', side: s, key: 'battleLog.drawChooseDiscard', params: { n: drawn.length, discard: discardN } })
    } else {
      const sorted = [...drawn].sort((a, b) => (b.gold ?? 0) - (a.gold ?? 0))
      const keepSet = new Set(sorted.slice(0, opts.keep).map((c) => c.uid))
      for (const c of drawn) { if (keepSet.has(c.uid)) { if (p.hand.length < 10) p.hand.push(c); else p.discard.push(c) } else p.discard.push(c) }
      log(g, { t: 'play', side: s, key: `battleLog.drawKeep.${SK(s)}`, params: { n: drawn.length, keep: opts.keep } })
    }
    return
  }
  // paprastas tipinis traukimas
  for (const c of drawn) {
    if (p.hand.length >= 10) { p.discard.push(c) }
    else { p.hand.push(c); log(g, { t: 'draw', side: s, cardName: c.name, key: `battleLog.draw.${SK(s)}`, sound: 'draw' }) }
  }
}

// ── #1: prikelti BŪTENT sunaikintas kortas (Kaulų rinkėjas) ──
function reviveCardsPrim(g: GameState, s: Side, cards: TutCard[], stats?: { atk?: number; hp?: number }) {
  const p = P(g, s)
  for (const card of cards) {
    if (card.type !== 'unit') continue
    const slot = freeUnitSlot(g, p)
    if (slot === -1) { log(g, { t: 'blocked', side: s, key: 'battleLog.zoneFullRaise' }); return }
    // pašalinam iš bet kurio kapinyno (mirus korta nukeliavo į savininko kapinyną)
    // 939: jei kortos kapinyne jau nėra (grįžo į kaladę ar ranką) – prikelti nėra ko (anksčiau atsirasdavo antra kopija)
    const grave = allSeats(g).map((sd) => P(g, sd)).find((dp) => dp.discard.some((c) => c.uid === card.uid))
    if (!grave) { log(g, { t: 'blocked', side: s, key: 'battleLog.noSummonTarget' }); continue }
    grave.discard = grave.discard.filter((c) => c.uid !== card.uid)
    if (!placeUnit(g, p, card, '-rev' + g.globalTurn + '-' + slot, 'graveyard')) return
    // Fiksuoti prikelto padaro statai (pvz. Valkirija: 1/1)
    if (stats && (stats.atk != null || stats.hp != null)) {
      const nu = p.units[slot]
      if (nu) {
        if (stats.atk != null) nu.atk = Math.max(0, stats.atk)
        if (stats.hp != null) { nu.hp = Math.max(1, stats.hp); nu.maxHp = nu.hp }
      }
    }
    log(g, { t: 'play', side: s, cardName: card.name, key: 'battleLog.raiseFromGrave', params: { card: card.name }, sound: 'summon', fromZone: 'graveyard' })
    afterSummon(g, s, card, 'graveyard')
  }
}

/** 933: prikelti pasirinktą iš ką tik sunaikintų padarų (abiejų pusių). DI ima brangiausią. */
function reviveChoosePrim(g: GameState, s: Side, cards: TutCard[], count: number) {
  const options: PendingSummon['options'] = []
  for (const card of cards) {
    if (card.type !== 'unit' || options.some((o) => o.card.uid === card.uid)) continue
    const side = (['you', 'ai'] as Side[]).find((sd) => P(g, sd).discard.some((c) => c.uid === card.uid))
    if (side) options.push({ card, zone: 'discard', side })
  }
  if (options.length === 0) { log(g, { t: 'blocked', side: s, key: 'battleLog.noSummonTarget' }); return }
  if (freeUnitSlot(g, P(g, s)) === -1) { log(g, { t: 'blocked', side: s, key: 'battleLog.zoneFullRaise' }); return }
  if (human(g, s) && !g.pendingSummon) {
    g.pendingSummon = { caster: s, choose: Math.min(count, options.length), options }
    log(g, { t: 'play', side: s, key: 'battleLog.chooseSummon', params: { n: g.pendingSummon.choose } })
    return
  }
  reviveCardsPrim(g, s, options.map((o) => o.card).sort((a, b) => (b.gold ?? 0) - (a.gold ?? 0)).slice(0, count))
}

let millCounter = 0
function millDeckPrim(g: GameState, s: Side, n: number) {
  const p = P(g, s)
  const milled: TutCard[] = []
  for (let i = 0; i < n; i++) {
    const c = p.deck.pop()
    if (!c) break
    p.discard.push(c)
    milled.push(c)
  }
  if (milled.length > 0) g.lastMill = { id: ++millCounter, side: s, cards: milled }
  log(g, { t: 'discardGold', side: s, value: milled.length, key: `battleLog.mill.${SK(s)}`, params: { n: milled.length } })
  if (milled.length > 0) fireGlobalListeners(g, 'onAnyDiscard', { side: s })
}

function returnGraveyardToDeckPrim(g: GameState, s: Side, n: number, opts?: { cardType?: string; choose?: boolean }) {
  const p = P(g, s)
  const wantCardType = (opts?.cardType ?? '').trim()
  // Senas elgesys (be filtro ir be pasirinkimo): N viršutinių kapinyno kortų.
  if (!wantCardType && !opts?.choose) {
    let moved = 0
    for (let i = 0; i < n; i++) {
      const c = p.discard.pop()
      if (!c) break
      p.deck.push(c)
      moved++
    }
    if (moved > 0) p.deck = shuffle(p.deck)
    log(g, { t: 'zmkReshuffle', side: s, key: `battleLog.graveToDeck.${SK(s)}`, params: { n: moved } })
    return
  }
  const candidates = graveToDeckCandidates(p, wantCardType)
  if (candidates.length === 0 || n <= 0) { log(g, { t: 'blocked', side: s, key: 'battleLog.graveToDeckNone' }); return }
  if (opts?.choose && human(g, s) && candidates.length > n) {
    openGraveToDeckChoice(g, s, n, wantCardType, candidates)
    return
  }
  // AI arba kandidatų ne daugiau nei reikia: brangiausios kortos automatiškai.
  const picks = [...candidates].sort((a, b) => (b.gold ?? 0) - (a.gold ?? 0)).slice(0, n)
  let moved = 0
  for (const c of picks) {
    const i = p.discard.findIndex((x) => x.uid === c.uid)
    if (i === -1) continue
    p.deck.push(p.discard.splice(i, 1)[0])
    moved++
  }
  if (moved > 0) p.deck = shuffle(p.deck)
  log(g, { t: 'zmkReshuffle', side: s, key: `battleLog.graveToDeck.${SK(s)}`, params: { n: moved } })
}

function graveToDeckCandidates(p: PlayerState, wantCardType: string): TutCard[] {
  return p.discard.filter((c) => c.type !== 'curse' && (!wantCardType || c.type === wantCardType))
}

function openGraveToDeckChoice(g: GameState, s: Side, remaining: number, wantCardType: string, candidates: TutCard[]) {
  const shown = candidates.slice(-12).reverse() // naujausios kapinyno kortos pirmos
  g.pendingChoice = {
    caster: s, sourceName: 'GraveToDeck', kind: 'tutorHand', dest: 'deck', remaining, filterCardType: wantCardType,
    title: 'battleLog.chooseCardToDeck',
    titleParams: { n: remaining },
    options: shown.map((c) => ({ label: c.name, sub: t('battleLog.goldCost', { gold: c.gold }) })),
    cards: shown,
  }
}

// „Peržiūrėk N viršutines aukos kaladės → pasirink K išmesti į kapinyną".
// Žmogus-kerėtojas: nustatomas pendingPeek (UI rodo pasirinkimą). AI: auto-renka brangiausias.
function peekDiscardPrim(g: GameState, victim: Side, peekCount: number, choose: number, caster: Side) {
  const vp = P(g, victim)
  const n = Math.min(peekCount, vp.deck.length)
  if (n === 0) { log(g, { t: 'blocked', side: caster, key: 'battleLog.deckEmptyPeek', params: { victim: tref(`battleLog.sideGen.${SK(victim)}`) } }); return }
  const peeked = vp.deck.splice(vp.deck.length - n, n) // viršutinės n (deck galas = viršus)
  const k = Math.min(choose, peeked.length)
  if (human(g, caster)) {
    g.pendingPeek = { caster, victim, choose: k, cards: peeked }
    log(g, { t: 'play', side: caster, key: 'battleLog.peekChoose', params: { victim: tref(`battleLog.sideGen.${SK(victim)}`), n, k } })
  } else {
    const sorted = [...peeked].sort((a, b) => (b.gold ?? 0) - (a.gold ?? 0))
    const toDiscard = new Set(sorted.slice(0, k).map((c) => c.uid))
    for (const c of peeked) if (toDiscard.has(c.uid)) vp.discard.push(c)
    for (const c of peeked) if (!toDiscard.has(c.uid)) vp.deck.push(c)
    log(g, { t: 'play', side: caster, key: 'battleLog.peekAuto', params: { caster: tref(`battleLog.side.${SK(caster)}`), victim: tref(`battleLog.sideGen.${SK(victim)}`), n, k } })
  }
}

/** Žaidėjo pasirinkimo užbaigimas: pažymėtos kortos → kapinynas, likusios → atgal ant kaladės. */
export function resolvePeekDiscard(g: GameState, chosenUids: string[]): { ok: boolean; reason?: string } {
  const pk = g.pendingPeek
  if (!pk) return { ok: true }
  const vp = P(g, pk.victim)
  if (pk.toDeck) {   // 939 (Magiški atradimai): pasirinktos – į kaladę, tada traukiama
    const p = P(g, pk.caster)
    const pick = new Set((chosenUids.length ? chosenUids : pk.cards.map((c) => c.uid)).slice(0, pk.choose))
    g.pendingPeek = null
    putHandToDeck(g, pk.caster, p.hand.filter((c) => pick.has(c.uid)), pk.toDeck.draw)
    return { ok: true }
  }
  const chosen = new Set(chosenUids.slice(0, pk.choose))
  for (const c of pk.cards) if (chosen.has(c.uid)) vp.discard.push(c)
  for (const c of pk.cards) if (!chosen.has(c.uid)) { if (pk.toHand) { if (vp.hand.length < 10) vp.hand.push(c); else vp.discard.push(c) } else vp.deck.push(c) }
  log(g, { t: 'play', side: pk.caster, key: pk.toHand ? 'battleLog.peekResultHand' : 'battleLog.peekResultDiscard', params: { kept: pk.cards.length - chosen.size, n: chosen.size, victim: tref(`battleLog.sideGen.${SK(pk.victim)}`) } })
  g.pendingPeek = null
  return { ok: true }
}

// ── 939: kortų tekstų patikros efektai ───────────────────────────────────────
function putHandToDeck(g: GameState, s: Side, cards: TutCard[], draw: number) {
  const p = P(g, s)
  const ids = new Set(cards.map((c) => c.uid))
  p.hand = p.hand.filter((c) => !ids.has(c.uid))
  p.deck = shuffle([...p.deck, ...cards])
  log(g, { t: 'zmkReshuffle', side: s, key: `battleLog.handToDeck.${SK(s)}`, params: { n: cards.length } })
  if (draw > 0) drawCards(g, s, draw)
}
function handToDeckPrim(g: GameState, s: Side, n: number, draw: number) {
  const p = P(g, s)
  const k = Math.min(n, p.hand.length)
  if (k > 0 && k < p.hand.length && human(g, s)) {
    g.pendingPeek = { caster: s, victim: s, choose: k, cards: [...p.hand], toDeck: { draw } }
    log(g, { t: 'play', side: s, key: 'battleLog.handToDeckChoose', params: { n: k } })
    return
  }
  putHandToDeck(g, s, [...p.hand].sort((a, b) => (b.gold ?? 0) - (a.gold ?? 0)).slice(0, k), draw)   // DI: brangiausios (dar neįperkamos)
}
function returnDeadToDeckPrim(g: GameState, uid: string, bottom: boolean): boolean {
  for (const sd of allSeats(g)) {
    const p = P(g, sd)
    const i = p.discard.findIndex((c) => c.uid === uid)
    if (i === -1) continue
    const [c] = p.discard.splice(i, 1)
    p.deck = bottom ? [c, ...p.deck] : shuffle([...p.deck, c])   // kaladės galas = viršus
    log(g, { t: 'zmkReshuffle', side: sd, cardName: c.name, key: bottom ? 'battleLog.deadToDeckBottom' : 'battleLog.deathToDeck', params: { card: c.name } })
    return true
  }
  return false
}
/** Traukia po vieną (su prakeiksmais, nuovargiu ir trigeriais); ištrauktas padaras iškart iškviečiamas arba išmetamas. */
function drawAndSummonPrim(g: GameState, s: Side, n: number, opts: { rest: 'hand' | 'deck' | 'discard'; unitTo: 'summon' | 'discard'; keyword?: TutKeyword }) {
  const p = P(g, s)
  const back: TutCard[] = []
  for (let i = 0; i < n && !g.winner; i++) {
    const before = new Set(p.hand.map((c) => c.uid))
    drawCards(g, s, 1)
    const c = p.hand.find((x) => !before.has(x.uid))
    if (!c) continue
    const isUnit = c.type === 'unit' && (!opts.keyword || c.keywords.includes(opts.keyword))
    const take = () => { p.hand = p.hand.filter((x) => x.uid !== c.uid) }
    if (isUnit && opts.unitTo === 'discard') { take(); p.discard.push(c); log(g, { t: 'discardGold', side: s, cardName: c.name, key: `battleLog.discard.${SK(s)}`, params: { card: c.name } }); continue }
    if (isUnit && freeUnitSlot(g, p) !== -1) {
      take()
      placeUnit(g, p, c, '-ds' + g.globalTurn + '-' + nextSummonSeq(g), 'deck')
      log(g, { t: 'play', side: s, cardName: c.name, key: 'battleLog.summonByEffect', params: { card: c.name }, sound: 'summon', fromZone: 'deck' })
      afterSummon(g, s, c, 'deck')
      continue
    }
    if (opts.rest === 'hand') continue
    take()
    if (opts.rest === 'discard') p.discard.push(c)
    else back.push(c)
  }
  if (back.length > 0) { p.deck = shuffle([...p.deck, ...back]); log(g, { t: 'zmkReshuffle', side: s, key: `battleLog.handToDeck.${SK(s)}`, params: { n: back.length } }) }
}
function revealHandPrim(g: GameState, whose: Side, viewer: Side) {
  const cards = [...P(g, whose).hand]
  const owner = tref(`battleLog.sideGen.${SK(whose)}`)
  if (cards.length === 0) { log(g, { t: 'blocked', side: viewer, key: 'battleLog.revealHandEmpty', params: { owner } }); return }
  if (human(g, viewer)) g.pendingReveal = { caster: viewer, whoseDeck: whose, title: 'battleLog.revealTitleHand', titleParams: { owner }, cards }
  log(g, { t: 'play', side: viewer, key: 'battleLog.revealHand', params: { caster: tref(`battleLog.side.${SK(viewer)}`), owner, n: cards.length } })
}
function destroyCursesPrim(g: GameState, victim: Side, n: number, srcName: string): number {
  const p = P(g, victim)
  let k = 0
  for (let i = 0; i < n; i++) {
    const ix = p.deck.findIndex((c) => c.type === 'curse')
    if (ix === -1) break
    const [c] = p.deck.splice(ix, 1)
    k++
    log(g, { t: 'curse', side: victim, cardName: c.name, key: 'battleLog.curseDestroyed', params: { src: srcName, card: c.name } })
  }
  return k
}
function setGoldEmptyPenaltyPrim(g: GameState, s: Side, dmg: number, srcName: string) {
  (P(g, s).goldEmptyPenalty ??= []).push({ dmg, src: srcName })
  log(g, { t: 'curse', side: s, cardName: srcName, key: 'battleLog.goldEmptyWarn', params: { card: srcName, dmg } })
}
/** Traukia, kol ištraukiama nurodyto tipo korta (visos ištrauktos lieka rankoje). */
function drawUntilTypePrim(g: GameState, s: Side, type: string) {
  const p = P(g, s)
  if (!p.deck.some((c) => c.type === type)) { log(g, { t: 'blocked', side: s, key: 'battleLog.deckNoDraw' }); return }
  for (let i = 0; i < 40 && !g.winner && p.deck.length > 0 && p.hand.length < 10; i++) {
    const before = new Set(p.hand.map((c) => c.uid))
    drawCards(g, s, 1)
    if (p.hand.some((c) => !before.has(c.uid) && c.type === type)) return
  }
}
function drawFreeOnePrim(g: GameState, s: Side, n: number, srcName: string) {
  const p = P(g, s)
  const before = new Set(p.hand.map((c) => c.uid))
  drawCards(g, s, n)
  const fresh = p.hand.filter((c) => !before.has(c.uid)).map((c) => c.uid)
  if (fresh.length === 0 || g.winner) return
  p.freeOne = fresh
  log(g, { t: 'gold', side: s, key: `battleLog.freeOne.${SK(s)}`, params: { src: srcName, n: fresh.length } })
}
function buffSpellHurtsNow(g: GameState): boolean {
  return allSeats(g).some((sd) => ownAuras(g, sd).some((a) => a.auraBuffSpellHurts))
}
/** Ėjimo pradžios efektas „pasirinktam …“: žaidėjas renkasi pats (tas pats langas kaip Paskutiniam norui). */
function queueTurnChoicePrim(g: GameState, s: Side, cardName: string, m: EffectMapping, sourceUid?: string): boolean {
  if (!human(g, s) || g.winner || !mappingNeedsSelection(m)) return false
  if (!(m.targetTypes?.length) && ['self', 'selfUnit', 'ownPlayer', 'enemyPlayer'].includes(m.target)) return false
  if (m.condition || selectableTargetCount(g, s, m) === 0) return false
  if (g.pendingLastwish && g.pendingLastwish.side !== s) flushPendingLastwish(g)
  const q = g.pendingLastwish ?? (g.pendingLastwish = { side: s, cardName, mappings: [] })
  while ((q.names ??= []).length < q.mappings.length) q.names.push({ card: q.cardName })
  q.mappings.push({ ...m })
  q.names.push({ card: cardName, turn: true, uid: sourceUid })
  log(g, { t: 'battlecry', side: s, cardName, key: 'battleLog.battlecryAwaitTarget', params: { card: cardName } })
  return true
}

// Parodo kaladės viršutines `count` kortas (tik skaitymui, nepašalina).
function revealDeckPrim(g: GameState, whoseDeck: Side, count: number, caster: Side) {
  const vp = P(g, whoseDeck)
  const n = Math.min(count, vp.deck.length)
  if (n === 0) { log(g, { t: 'blocked', side: caster, key: 'battleLog.deckEmptyReveal', params: { owner: tref(`battleLog.sideGen.${SK(whoseDeck)}`) } }); return }
  const top = vp.deck.slice(vp.deck.length - n).reverse() // viršus pirmas
  const title = whoseDeck === caster ? 'battleLog.revealTitleOwn' : 'battleLog.revealTitleOther'
  const titleParams = { owner: tref(`battleLog.sideGen.${SK(whoseDeck)}`) }
  if (human(g, caster)) {
    g.pendingReveal = { caster, whoseDeck, title, titleParams, cards: top }
  }
  log(g, { t: 'play', side: caster, key: whoseDeck === caster ? 'battleLog.revealOwn' : 'battleLog.revealOther', params: { caster: tref(`battleLog.side.${SK(caster)}`), owner: tref(`battleLog.sideGen.${SK(whoseDeck)}`), n } })
}

// ── Globalūs įvykių pasyvai (onAnyDeath / onAnyAttack) ───────────────────────
// Skenuoja abiejų pusių kovos lauke esančias kortas; jei jų mapping turi
// atitinkamą globalų trigerį – pritaiko. Re-entrancy apsauga prieš ciklus.
let firingGlobal = false
// ── Reakcijų animacijos vartai (snapshot'ai) ─────────────────────────────────
// Variklio rezoliucija LIEKA sinchroninė ir autoritetinė (PvP host'as skaičiuoja
// kaip anksčiau). Papildomai ties kiekviena suveikusia reakcija įsimenamas
// būsenos snapshot'as PRIEŠ jos efektą – UI jį parodo, pagroja grandinės
// animaciją ir tik tada atskleidžia kitą būseną. Snapshot'ai laikomi MODULYJE
// (ne GameState viduje), kad nedidintų PvP broadcast payload'o ir nesirekursuotų.
export type SceneGateKind = 'reaction' | 'battlecry' | 'lastwish' | 'trigger' | 'zmk'
/** Vienas ŽMK traukimas scenoje: iš kurios kaladės (side), į kurį taikinį, kokia korta. */
export type ZmkDraw = { side: Side; target: TargetRef; value: ZmkValue; pair?: [ZmkValue, ZmkValue]; picked?: ZmkValue; dmg: number }
export type ReactionGate = {
  id: number
  /** Vartų rūšis. `undefined` = reaction (seni kadrai / senas klientas). */
  kind?: SceneGateKind
  /** battlecry/lastwish/trigger: scenos šaltinis (padaras/artefaktas). */
  sourceUid?: string
  sourceName?: string
  /** zmk: visi šio kadro traukimai (vėduoklė). */
  draws?: ZmkDraw[]
  /** Būsena PRIEŠ šios reakcijos efektą (rodoma, kol groja grandinė). */
  snapshotId: number
  atLog: number
  side: Side
  reactionUid: string
  reactionCardName: string
  /** Reakciją suaktyvinusi korta (pagrindinis grandinės taikinys). */
  target?: TargetRef
  targetName?: string
  /** VISI realiai paveikti taikiniai (padarai, artefaktai, žaidėjo avataras).
   *  UI kiekvienam piešia ATSKIRĄ grandinę – niekada vienos „išsibarsčiusios". */
  targets?: TargetRef[]
}

const reactionSnapshots = new Map<number, GameState>()
let reactionGateSeq = 0
const MAX_SNAPSHOTS = 24

function storeReactionSnapshot(g: GameState): number {
  const id = ++reactionGateSeq
  const gates = g.reactionGates
  g.reactionGates = null                     // snapshot'e vartų nelaikom (kad nesidubliuotų)
  const snap = cloneState(g)
  g.reactionGates = gates
  reactionSnapshots.set(id, snap)
  if (reactionSnapshots.size > MAX_SNAPSHOTS) {
    const oldest = reactionSnapshots.keys().next().value
    if (oldest !== undefined) reactionSnapshots.delete(oldest)
  }
  return id
}

/** UI: paima ir pašalina snapshot'ą (vienkartinis). */
export function consumeReactionSnapshot(id: number): GameState | null {
  const s = reactionSnapshots.get(id) ?? null
  if (s) reactionSnapshots.delete(id)
  return s
}
/** Naujos kovos pradžia / išėjimas – atlaisvinam atmintį. */
export function clearReactionSnapshots() { reactionSnapshots.clear() }

/** Kortos vardas pagal runtime nuorodą (mūšio žurnalui). */
function unitNameOf(g: GameState, t?: TargetRef): string | undefined {
  if (!t || t.kind === 'player') return undefined
  for (const sd of allSeats(g)) {
    const pp = P(g, sd)
    if (t.kind === 'unit') { const u = pp.units.find((x) => x?.uid === t.uid); if (u) return u.card.name }
    else { const a = pp.artifacts.find((x) => x?.uid === t.uid); if (a) return a.card.name }
  }
  return undefined
}

/** Vykstančios atakos puolėjas (reakcijų kanonui: „kai gaunu žalos → žala TAM, kas puolė"). */
let combatAttacker: { side: Side; uid: string } | null = null
// 851: „šios atakos žala ×N“ – nustato puolėjo onAttack efektas (attackDamageMod), sunaudoja attack() iškart po onAttack ciklo.
let pendingAttackMod: { uid: string; mult: number; split: boolean } | null = null
function setAttackModPrim(g: GameState, s: Side, uid: string | undefined, mult: number, splitSelf: boolean, srcName: string) {
  if (!uid || !combatAttackPending || combatAttackPending !== uid) return   // ne atakos metu – nieko
  const prev = pendingAttackMod?.uid === uid ? pendingAttackMod : null
  pendingAttackMod = { uid, mult: mult * (prev?.mult ?? 1), split: splitSelf || !!prev?.split }
  log(g, { t: 'buff', side: s, cardName: srcName, src: { side: s, uid }, key: splitSelf ? 'battleLog.attackMod.split' : mult >= 1 ? 'battleLog.attackMod.up' : 'battleLog.attackMod.down', params: { card: srcName, mult: String(mult).replace('.', ',') } })
}
/** 851: puolančio padaro uid, kol vykdomi jo onAttack efektai (kad attackDamageMod galiotų tik tada). */
let combatAttackPending: string | null = null
/** Žudiko nuoroda reakcijoms (onAnyDeath): __killCredit padaras, jei jis dar lentoje. */
function killerRef(g: GameState): TargetRef | undefined {
  const kc = (g as unknown as { __killCredit?: { side: Side; uid?: string } }).__killCredit
  if (!kc?.uid) return undefined
  return P(g, kc.side).units.some((x) => x?.uid === kc.uid) ? { kind: 'unit', side: kc.side, uid: kc.uid } : undefined
}
/** Trigerio šaltinis, kai jis neperduotas aiškiai: iškvietimo/sužaidimo atveju –
 *  paskutinis į lentą patekęs padaras (jei jis vis dar ten). */
function autoTriggerSource(g: GameState, trigger: string): TargetRef | undefined {
  if (trigger !== 'onAnySummon' && trigger !== 'onAnyPlay') return undefined
  const uid = (g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid
  if (!uid) return undefined
  for (const sd of allSeats(g)) if (P(g, sd).units.some((x) => x?.uid === uid)) return { kind: 'unit', side: sd, uid }
  return undefined
}

function fireGlobalListeners(g: GameState, trigger: 'onAnyDeath' | 'onAnyAttack' | 'onAnySummon' | 'onAnyPlay' | 'onAnyDamage' | 'onAnyHeal' | 'onAnyDraw' | 'onAnyDiscard' | 'onAnyStatus' | 'onAnyGold' | 'onAnyGoldLoss' | 'onAnyTurnStart' | 'onAnyTurnEnd' | 'onAnyCast' | 'onAnyArtifact' | 'onAnyChampion' | 'onAnyCurse' | 'onOpponentGoldEmpty', ctx?: { attack?: { kind: 'player' | 'unit' | 'other'; uid?: string }; keywords?: readonly string[]; diedAttacking?: boolean; side?: Side; subtype?: string | null; source?: SummonSource; spellType?: SpellType; faction?: number | null; status?: StatusOrKeyword; srcRef?: TargetRef; srcName?: string; spellTargets?: { kind: string; uid?: string }[]; hitUid?: string }) {
  if (firingGlobal || g.winner) return
  firingGlobal = true
  // Reakcijų kontekstas: TIKSLI korta (runtime uid), kurios veiksmas suaktyvino
  // trigerį. Naudojama `useTriggerSource` reakcijoms ir grandinės animacijai.
  const trigSrc: TargetRef | undefined = ctx?.srcRef ?? autoTriggerSource(g, trigger)
  const trigSrcName = ctx?.srcName ?? unitNameOf(g, trigSrc)
  try {
    // Ar mapping'o trigerio filtrai (kieno įvykis / potipis / frakcija / burto tipas) tinka.
    // selfUid – klausančios kortos runtime uid (triggerOnSelfTarget filtrui).
    const passes = (m: EffectMapping, sd: Side, selfUid?: string): boolean => {
      if (trigger === 'onOpponentGoldEmpty' && ctx?.side && sameTeam(g, ctx.side, sd)) return false
      if (ctx?.side) {
        const want = m.triggerSide ?? 'any'
        if (want === 'own' && ctx.side && !sameTeam(g, ctx.side, sd)) return false
        if (want === 'enemy' && ctx.side && sameTeam(g, ctx.side, sd)) return false
      }
      if (m.triggerSubtype && (ctx?.subtype ?? '').toLowerCase() !== m.triggerSubtype.trim().toLowerCase()) return false
      // 825: „tik kai iškviestas padaras turi raktažodį" (Kojos spąstai – Sprintas)
      if (m.triggerKeyword && trigger === 'onAnySummon') {
        const kw = m.triggerKeyword
        const su = trigSrc && trigSrc.kind === 'unit' ? allSeats(g).flatMap((x) => P(g, x).units).find((u) => u?.uid === trigSrc.uid) : null
        if (!su) return false
        const has = kw === 'shield' ? !!su.shield : kw === 'stealth' ? !!su.stealth : (su.card.keywords.includes(kw) || !!su.auraKw?.includes(kw))
        if (!has) return false
      }
      // 939: raktažodis žuvusiam (onAnyDeath) arba puolamam (onAnyAttack) padarui
      if (m.triggerKeyword && trigger === 'onAnyDeath' && !ctx?.keywords?.includes(m.triggerKeyword)) return false
      if (m.triggerKeyword && trigger === 'onAnyAttack') {
        const du = ctx?.attack?.uid ? allSeats(g).flatMap((x) => P(g, x).units).find((x) => x?.uid === ctx.attack?.uid) : null
        if (!du || !unitHasKw(du, m.triggerKeyword)) return false
      }
      if (m.triggerDiedAttacking && !ctx?.diedAttacking) return false
      if (m.attackOn && trigger === 'onAnyAttack' && ctx?.attack?.kind !== m.attackOn) return false
      // onAnyStatus: filtras pagal konkrečią būseną / raktažodį
      if (m.triggerStatus && trigger === 'onAnyStatus' && ctx?.status !== m.triggerStatus) return false
      if (m.triggerSpellType && trigger === 'onAnyCast' && m.triggerSpellType !== ctx?.spellType) return false
      // „Tik kai burtas taiko į ŠIĄ kortą" (pvz. Elenora Kraujošviesa: buff ant jos → AoE):
      // tikrinam ir rankinį taikinį, ir auto/AoE aibę (spellTargets surinkti playCard metu).
      if (m.triggerOnSelfTarget && trigger === 'onAnyCast') {
        if (!selfUid || !ctx?.spellTargets?.some((t) => t.kind === 'unit' && t.uid === selfUid)) return false
      }
      // „Tik kai žalą / gydymą gauna ŠI korta" (755): onAnyDamage / onAnyHeal su triggerOnSelfTarget.
      if (m.triggerOnSelfTarget && (trigger === 'onAnyDamage' || trigger === 'onAnyHeal')) {
        if (!selfUid || ctx?.hitUid !== selfUid) return false
      }
      if (m.triggerFaction && ctx?.faction !== m.triggerFaction) return false
      // 851: „tik kai padarą sunaikino SAVAS padaras šiuo vardu“ (Krakeno čiuptuvas auga, kai žudo Krakenas, ne jis pats).
      if (m.triggerKillerName && trigger === 'onAnyDeath') {
        const want = m.triggerKillerName.trim().toLowerCase()
        const killer = ctx?.srcRef
        if (!want || !killer || killer.kind !== 'unit' || !killer.side || !sameTeam(g, killer.side, sd)) return false
        if ((ctx?.srcName ?? '').trim().toLowerCase() !== want) return false
      }
      if (m.triggerSummonSource && m.triggerSummonSource !== 'any' && ctx?.source && ctx.source !== m.triggerSummonSource) return false
      return true
    }
    for (const sd of allSeats(g)) {
      const pp = P(g, sd)
      const cards = [
        ...pp.units.filter((u): u is BoardUnit => !!u && !u.statuses.silenced),
        ...pp.artifacts.filter((a): a is BoardArtifact => !!a),
      ]
      for (const c of cards) {
        const ms = (c.card.mappings ?? []).filter((m) => m.trigger === trigger)
        for (const m of ms) {
          if (!passes(m, sd, c.uid)) continue
          if (isSelfDamageAbsorbMapping(c.card, m)) continue   // 928: žalą jau gavo sugerdamas (reduceDamageByAura)
          // „Galioja kartą per ėjimą" (755): žyma ant lentos kortos, raktas = trigeris + mapping'o indeksas.
          if (m.oncePerTurn) {
            const fired = ((c as { onceFired?: Record<string, number> }).onceFired ??= {})
            const k = `${trigger}:${(c.card.mappings ?? []).indexOf(m)}`
            if (fired[k] === g.globalTurn) continue
            fired[k] = g.globalTurn
          }
          applyMapping(gameApi, g, sd, m, { sourceName: c.card.name, sourceUid: c.uid, depth: 2, spellTargets: ctx?.spellTargets })
          if (g.winner) return
        }
      }
      // Užverstos reakcijos („spąstai"): mapping-pagrįstos – suveikia kai įvyksta
      // sukonfigūruotas įvykis (kieno – pagal triggerSide), tada SUNAUDOJAMOS.
      for (let ri = 0; ri < pp.reactions.length; ri++) {
        const r = pp.reactions[ri]
        if (!r) continue
        const rms = (r.card.mappings ?? []).filter((m) => m.trigger === trigger && passes(m, sd))
        if (rms.length === 0) continue
        // Atskleidimo įrašas – PRIEŠ snapshot'ą, kad UI jį pamatytų dar prieš grandinę
        // (showcase suplanuojamas teisingoje fazėje), o pati korta snapshot'e liktų slot'e.
        log(g, {
          t: 'reactionTrigger', side: sd, cardName: r.card.name, key: `battleLog.reaction.${SK(sd)}`,
          params: { card: r.card.name }, src: { side: sd, uid: r.uid },
          // taikinys grandinės animacijai: korta, kurios veiksmas suaktyvino reakciją
          tgt: trigSrc ? { kind: trigSrc.kind, side: trigSrc.side, uid: 'uid' in trigSrc ? trigSrc.uid : undefined } : undefined,
        })
        // Animacijos vartai: snapshot'as PRIEŠ efektą (reakcijos korta dar slot'e,
        // trigerio šaltinis dar gyvas) – UI jį rodo, kol keliauja grandinė.
        const gateSnapId = storeReactionSnapshot(g)
        ;(g.reactionGates ??= []).push({
          id: gateSnapId, snapshotId: gateSnapId, atLog: g.log.length, side: sd,
          reactionUid: r.uid, reactionCardName: r.card.name,
          target: trigSrc, targetName: trigSrcName,
        })
        // Sunaudojam reakciją prieš taikant efektą (kad netriggerintų savęs rekursyviai)
        pp.reactions[ri] = null
        if (!recycleSpell(g, sd, r.card)) pp.discard.push(r.card)
        beginTargetCapture(r.uid)   // renkam TIK šios reakcijos taikinius
        reactionFxDepth++          // šių efektų log'ai gaus `viaReaction` (be antro projektilo)
        let capturedTargets: TargetRef[] = []
        try {
          for (const m of rms) {
            applyMapping(gameApi, g, sd, m, {
              sourceName: r.card.name, sourceUid: r.uid, depth: 2,
              triggerSource: trigSrc ? toResolved(trigSrc) : undefined,
              triggerSourceName: trigSrcName,
            })
            if (g.winner) break
          }
        } finally {
          reactionFxDepth--
          capturedTargets = endTargetCapture() as TargetRef[]
          const gate = g.reactionGates?.find((x) => x.id === gateSnapId)
          if (gate) gate.targets = capturedTargets.length > 0 ? capturedTargets : (trigSrc ? [trigSrc] : [])
        }
        if (g.winner) return
      }
    }
  } finally {
    firingGlobal = false
  }
}

// #2: prakeiksmui aktyvavus, prikelti iš kapinyno padarus, turinčius onAnyCurse+revive marker'į.
/**
 * Prakeiksmo aktyvacija: kortos efektas tenka VICTIM (kaladės savininkui).
 * via='drawn' – auka ištraukė pati (drawCards); via='forced' – priverstinė
 * aktyvacija efektu (forceCurseActivation). Abiem atvejais: onCurseDrawn
 * mapping'ai, onAnyCurse globalus trigeris ir kapinyno prisikėlimai.
 */
function activateCurseCard(g: GameState, victim: Side, c: TutCard, via: 'drawn' | 'forced') {
  const p = P(g, victim)
  if (!recycleSpell(g, victim, c)) p.discard.push(c)
  log(g, { t: 'curse', side: victim, cardName: c.name, key: via === 'drawn' ? `battleLog.curseDrawn.${SK(victim)}` : 'battleLog.curseForced',
    params: { card: c.name, owner: tref(`battleLog.sideGen.${SK(victim)}`) }, sound: 'curse' })
  const curseCaster: Side = other(victim)
  // Aktyvacija = TIK 'onCurseDrawn' mapping'ai (griežtai, atskirta nuo įmaišymo).
  const curseActivation = (c.mappings ?? []).filter((m) => m.trigger === 'onCurseDrawn')
  if (curseActivation.length > 0) {
    for (const m of curseActivation) {
      applyMapping(gameApi, g, curseCaster, m, { sourceName: c.name, depth: 1 })
      if (g.winner) return
    }
  } else if (!c.mappings || c.mappings.length === 0) {
    // Visai nekonfigūruotas prakeiksmas (be mapping'ų) – tekstinio efekto fallback.
    const dmg = c.effect?.damage ?? 1
    dealToPlayer(g, victim, dmg, curseCaster, false)
  } else {
    // Turi mapping'ų, bet nė vienas nepažymėtas 'onCurseDrawn' – aktyvacija neįvyksta.
    log(g, { t: 'blocked', side: victim, key: 'battleLog.curseNoActivation', params: { card: c.name } })
  }
  // #1: globalus „prakeiksmas aktyvuotas" trigeris (side = auka).
  fireGlobalListeners(g, 'onAnyCurse', { side: victim, subtype: c.subtype, faction: c.factionId })
  // #2: kapinyno prikėlimas (onAnyCurse + revive/resurrectSelf marker'is)
  reviveGraveyardOnCurse(g, victim)
}

/**
 * Priverstinė prakeiksmo aktyvacija: iš VICTIM kaladės paimamas atsitiktinis
 * įmaišytas prakeiksmas ir aktyvuojamas iškart (kaip būtų ištrauktas).
 */
function forceCurseActivationPrim(g: GameState, victim: Side, count: number, srcName: string) {
  const p = P(g, victim)
  for (let i = 0; i < count; i++) {
    const idxs = p.deck.reduce<number[]>((acc, c, ix) => { if (c.type === 'curse') acc.push(ix); return acc }, [])
    if (idxs.length === 0) {
      log(g, { t: 'blocked', side: victim, key: 'battleLog.curseNone', params: { src: srcName, owner: tref(`battleLog.sideGen.${SK(victim)}`) } })
      return
    }
    const [c] = p.deck.splice(idxs[Math.floor(rng() * idxs.length)], 1)
    activateCurseCard(g, victim, c, 'forced')
    if (g.winner) return
  }
}

function reviveGraveyardOnCurse(g: GameState, victim: Side) {
  if (g.winner) return
  for (const sd of allSeats(g)) {
    const pp = P(g, sd)
    for (let i = pp.discard.length - 1; i >= 0; i--) {
      const card = pp.discard[i]
      if (!card || card.type !== 'unit') continue
      const trig = (card.mappings ?? []).find((m) => m.trigger === 'onAnyCurse' && (m.effect === 'revive' || m.effect === 'summonFromGraveyard' || m.effect === 'resurrectSelf'))
      if (!trig) continue
      const want = trig.triggerSide ?? 'any'
      if (want === 'own' && !sameTeam(g, victim, sd)) continue
      if (want === 'enemy' && sameTeam(g, victim, sd)) continue
      if (freeUnitSlot(g, pp) === -1) continue
      pp.discard.splice(i, 1)
      const suffix = '-rev' + g.globalTurn + '-' + i
      if (placeUnit(g, pp, card, suffix, 'graveyard')) {
        log(g, { t: 'play', side: sd, cardName: card.name, key: 'battleLog.curseRaise', params: { card: card.name }, sound: 'summon', src: { side: sd, uid: card.uid + suffix }, fromZone: 'graveyard' })
        afterSummon(g, sd, card, 'graveyard')
      } else { pp.discard.splice(i, 0, card) }
      if (g.winner) return
    }
  }
}

type SummonSource = 'graveyard' | 'deck' | 'hand' | 'play'

/** Lauko pasyvas: iškviestas padaras su Paskutiniu noru (onDeath) žūsta iškart. */
function fieldKillLastwishSummon(g: GameState, s: Side, card: TutCard) {
  if (g.winner || !fieldEngine.destroySummonedWithLastwish(g, s)) return
  const hasLastwish = (card.mappings ?? []).some((m) => m.trigger === 'onDeath') || card.keywords.includes('lastwish')
  if (!hasLastwish) return
  const u = P(g, s).units.find((x) => x && x.card === card)
  if (!u) return
  log(g, { t: 'field', side: s, cardName: card.name, key: 'battleLog.fieldLastWishDeath', params: { card: card.name } })
  killUnit(g, s, u)
}

/** Iškvietimo (padaro įėjimo į lauką) globalus trigeris. source = iš kur atsirado. */
function afterSummon(g: GameState, s: Side, card: TutCard, source: SummonSource = 'play') {
  if (card.nextSummonShield) {
    delete card.nextSummonShield
    const nu = P(g, s).units.find((x) => x?.uid === (g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid)
    if (nu && nu.card === card && !nu.shield) {
      nu.shield = true
      log(g, { t: 'buff', side: s, cardName: card.name, statusEvt: 'apply', statusId: 'shield', src: { side: s, uid: nu.uid }, key: 'battleLog.keywordGained', params: { card: card.name, keyword: tref('statusEffects.shield.name') } })
    }
  }
  recomputeAuras(g)
  // visi iskvietimai (suzaidus ir efektais) eina per cia - tinkama vieta zymeti frakcija
  if (card.factionId != null && !P(g, s).summonedFactionsThisTurn.includes(card.factionId)) {
    P(g, s).summonedFactionsThisTurn.push(card.factionId)
  }
  const sumUid = (g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid
  fireGlobalListeners(g, 'onAnySummon', {
    side: s, subtype: card.subtype, faction: card.factionId, source,
    srcRef: sumUid && P(g, s).units.some((x) => x?.uid === sumUid) ? { kind: 'unit', side: s, uid: sumUid } : undefined,
    srcName: card.name,
  })
  // 'play' kelias šaukia atskirai PO battlecry (kad šūksnis spėtų įvykti)
  if (source !== 'play') {
    // SPECIAL SUMMON (prikėlimas / iškvietimas iš kaladės, kapinyno ar rankos):
    // Kovos šūksnis privalo suveikti lygiai taip pat, kaip sužaidus kortą.
    //
    // Padaras ieškomas PIRMIAUSIA pagal ką tik pastatyto unit'o uid. Anksčiau
    // buvo lyginama tik kortos objekto tapatybė (`x.card === card`), o tai lūžta,
    // kai lentoje jau stovi kita to paties objekto kopija: `find` grąžindavo
    // SENĄJĄ, ir jei ji nutildyta arba jau nužudyta, naujai iškviesto padaro
    // šūksnis tyliai dingdavo.
    const su = (sumUid ? P(g, s).units.find((x): x is BoardUnit => !!x && x.uid === sumUid) : undefined)
      ?? P(g, s).units.find((x): x is BoardUnit => !!x && x.card === card)
    if (su) fireEntryMappings(g, s, su)
    fieldKillLastwishSummon(g, s, card)
  }
}

// ── Kovos šūksnis special summon'ams ir kopijoms ─────────────────────────────
function entryMappingsOf(card: TutCard): { m: EffectMapping; i: number }[] {
  return (card.mappings ?? []).map((m, i) => ({ m, i })).filter((x) => x.m.trigger === 'onSummon' || x.m.trigger === 'onPlay')
}

/** Neišspręstas pendingBattlecry įvykdomas AUTOMATIŠKAI (efektas nepražūva). */
function flushPendingBattlecry(g: GameState) {
  const pb = g.pendingBattlecry
  if (!pb) return
  g.pendingBattlecry = null
  const u = P(g, pb.side).units.find((x): x is BoardUnit => !!x && x.uid === pb.uid)
  if (!u || u.statuses.silenced) return
  for (let bc = 0; bc < pb.rounds && !g.winner; bc++) {
    for (const i of pb.idx) {
      const m = (u.card.mappings ?? [])[i]
      if (m) applyMapping(gameApi, g, pb.side, m, { sourceName: u.card.name, sourceUid: u.uid, depth: 1 })
      if (g.winner) break
    }
  }
}

/** Neišspręstas pendingLastwish įvykdomas AUTOMATIŠKAI (taikiniai auto-parenkami). */
function flushPendingLastwish(g: GameState) {
  const pl = g.pendingLastwish
  if (!pl) return
  g.pendingLastwish = null
  for (const [i, m] of pl.mappings.entries()) {
    applyMapping(gameApi, g, pl.side, m, { sourceName: pl.names?.[i]?.card ?? pl.cardName, sourceUid: pl.names?.[i]?.uid, depth: 0 })
    if (g.winner) break
  }
  checkWin(g)
}

/** Žaidėjo pasirinkti Paskutinio noro taikiniai (pirmam eilės mapping'ui). Tuščias masyvas = auto. */
export function resolvePendingLastwish(g: GameState, targets: TargetRef[]): { ok: boolean; reason?: string } {
  const pl = g.pendingLastwish
  if (!pl) return { ok: true }
  // Netinkamas taikinys → atmetam ir paliekam laukimą (mapping'as NEnuimamas iš eilės)
  if (pl.mappings[0] && !chosenTargetsLegal(g, pl.side, [pl.mappings[0]], { targets })) return { ok: false, reason: 'battleLog.err.invalidTarget' }
  // 939: Kovos šūksnio „savo padarą“ – ne pačią kortą
  { const id = pl.names?.[0]?.uid; if (id && pl.mappings[0]?.trigger === 'onSummon' && targets.some((x) => 'uid' in x && x.uid === id)) return { ok: false, reason: 'battleLog.err.invalidTarget' } }
  const m = pl.mappings.shift()
  const src = pl.names?.shift()
  if (!pl.mappings.length) g.pendingLastwish = null
  if (m) {
    const resolved = targets.map(toResolved)
    applyMapping(gameApi, g, pl.side, m, {
      sourceName: src?.card ?? pl.cardName, sourceUid: src?.uid, depth: 0,
      chosenTarget: resolved.length === 1 ? resolved[0] : undefined,
      chosenTargets: resolved.length > 1 ? resolved : undefined,
    })
    checkWin(g)
  }
  return { ok: true }
}

/** Entry (onSummon/onPlay) mapping'ų vykdymas jau LAUKE esantiems padarams.
 *  entries nenurodžius — visi kortos entry mapping'ai (+legacy battlecry fallback).
 *  'you' pusei taikinio reikalaujantys mapping'ai → pendingBattlecry (korta švyti,
 *  žaidėjas renkasi); AI/svečiui — auto-pick (kaip AI žaidžiant iš rankos). */
function fireEntryMappings(g: GameState, s: Side, u: BoardUnit, entries?: { m: EffectMapping; i: number }[]) {
  if (g.winner || u.statuses.silenced) return
  if (!P(g, s).units.some((x) => x?.uid === u.uid)) return
  const card = u.card
  const list = entries ?? entryMappingsOf(card)
  const rounds = fieldEngine.battlecryTwice(g, s) ? 2 : 1
  if (list.length === 0) {
    if (!entries && card.keywords.includes('battlecry') && card.effect) {
      for (let bc = 0; bc < rounds && !g.winner; bc++) {
        log(g, { t: 'battlecry', side: s, cardName: card.name, key: bc === 0 ? 'battleLog.battlecry' : 'battleLog.battlecryRepeat', params: { card: card.name }, src: { side: s, uid: u.uid } })
        applyAutoEffect(g, s, card.effect, card.name)
      }
    }
    return
  }
  // Rankinis pasirinkimas – tik jei yra BENT VIENAS tinkamas taikinys (su filtrais: potipis,
  // „kitas", frakcija...). Kitaip laukimas niekada neišsispręstų – mapping'as vykdomas
  // automatiškai ir tiesiog praneša „nėra tinkamo taikinio".
  const needSel = human(g, s) ? list.filter((x) => mappingNeedsSelection(x.m) && selectableTargetCount(g, s, x.m, u.uid) > 0) : []
  const auto = list.filter((x) => !needSel.some((y) => y.i === x.i))
  if (auto.length > 0) {
    // rounds > 1 (lauko pasyvas „Kovos šūksniai 2x") – iškvietimų neskaidom, kad
    // pakartojimo semantika liktų nepakitusi.
    const canDefer = rounds === 1
    for (let bc = 0; bc < rounds && !g.winner; bc++) {
      log(g, { t: 'battlecry', side: s, cardName: card.name, key: bc === 0 ? 'battleLog.battlecry' : 'battleLog.battlecryRepeat', params: { card: card.name }, src: { side: s, uid: u.uid } })
      runMappingsDeferrable(g, s, card.name, u.uid, auto.map((x) => x.m), undefined, canDefer)
    }
  }
  if (needSel.length > 0 && !g.winner && P(g, s).units.some((x) => x?.uid === u.uid)) {
    flushPendingBattlecry(g)  // ankstesnis dar neišspręstas → auto, kad nepražūtų
    g.pendingBattlecry = { side: s, uid: u.uid, rounds, idx: needSel.map((x) => x.i) }
    log(g, { t: 'battlecry', side: s, cardName: card.name, key: 'battleLog.battlecryAwaitTarget', params: { card: card.name }, src: { side: s, uid: u.uid } })
  }
}

/** VARIKLIO pusės žaidėjo pasirinkto taikinio validacija: taikinys PRIVALO
 *  priklausyti mapping'o taikinių aibei (target tipas + targetTypes + filtrai:
 *  sužeisti / potipis / frakcija / būsena, pvz. „tik su Provoke") ir negali
 *  būti sėlinantis priešo padaras. UI paryškinimas – tik patogumas; be šios
 *  patikros paspaudus nepažymėtą kortą (ar apeinant UI PvP) „sunaikink padarą
 *  su Provoke" būtų galima taikyti į BET KĄ. */
function isLegalChosenTarget(g: GameState, s: Side, m: EffectMapping, ref: TargetRef): boolean {
  if (!mappingNeedsSelection(m)) return true  // taikinys parenkamas automatiškai – žaidėjo ref neprivalomas šiam mapping'ui
  const hasTypes = !!m.targetTypes && m.targetTypes.length > 0
  const all = applyTargetFilters(g, m, hasTypes ? resolveMappingTargets(g, s, m) : resolveTargets(g, s, m.target))
  const inSet = all.some((t) => t.kind === ref.kind && ('side' in t ? t.side === ref.side : true)
    && ('uid' in ref ? ('uid' in t && t.uid === ref.uid) : true))
  if (!inSet) return false
  // Sėlinančio PRIEŠO padaro rankiniu būdu taikyti negalima (kaip ir atakos/burtų UI)
  if (ref.kind === 'unit' && enemySeats(g, s).includes(ref.side)) {
    const u = P(g, ref.side).units.find((x) => x?.uid === ref.uid)
    if (u?.stealth) return false
  }
  return true
}

/** Kiek tinkamų RANKINIŲ taikinių turi mapping'as (tie patys filtrai kaip isLegalChosenTarget). */
export function selectableTargetCount(g: GameState, s: Side, m: EffectMapping, sourceUid?: string): number {
  const hasTypes = !!m.targetTypes && m.targetTypes.length > 0
  const all = applyTargetFilters(g, m, hasTypes ? resolveMappingTargets(g, s, m) : resolveTargets(g, s, m.target))
  let n = 0
  for (const t of all) {
    if (t.kind === 'field') continue
    if (sourceUid && t.kind === 'unit' && t.uid === sourceUid) continue   // šūksnis netaiko pats savęs
    if (t.kind === 'unit' && enemySeats(g, s).includes(t.side)) {
      const u = P(g, t.side).units.find((x) => x?.uid === t.uid)
      if (u?.stealth) continue
    }
    n++
  }
  return n
}

/** Validuoja žaidėjo perduotus taikinius prieš PIRMĄJĮ selection mapping'ą
 *  (UI taikinius renka būtent jam). true = leidžiama vykdyti. */
function chosenTargetsLegal(g: GameState, s: Side, mappings: EffectMapping[], opts?: { target?: TargetRef; targets?: TargetRef[] }): boolean {
  const refs = opts?.targets?.length ? opts.targets : (opts?.target ? [opts.target] : [])
  if (refs.length === 0) return true
  const sel = mappings.find((m) => mappingNeedsSelection(m))
  if (!sel) return true
  return refs.every((r) => isLegalChosenTarget(g, s, sel, r))
}

/** Žaidėjo pasirinktas pendingBattlecry taikinys. */
export function resolvePendingBattlecry(g: GameState, target: TargetRef): { ok: boolean; reason?: string } {
  const pb = g.pendingBattlecry
  if (!pb) return { ok: true }
  const u = P(g, pb.side).units.find((x): x is BoardUnit => !!x && x.uid === pb.uid)
  if (!u) { g.pendingBattlecry = null; return { ok: true } }  // padaras žuvo — šūksnis nebeįvyksta
  const bcMappings = pb.idx.map((i) => (u.card.mappings ?? [])[i]).filter(Boolean) as EffectMapping[]
  // Netinkamas taikinys → atmetam ir PALIEKAM laukimą (žaidėjas renkasi iš naujo)
  if (!chosenTargetsLegal(g, pb.side, bcMappings, { target })) return { ok: false, reason: 'battleLog.err.invalidTarget' }
  g.pendingBattlecry = null
  for (let bc = 0; bc < pb.rounds && !g.winner; bc++) {
    log(g, { t: 'battlecry', side: pb.side, cardName: u.card.name, key: 'battleLog.battlecry', params: { card: u.card.name }, src: { side: pb.side, uid: u.uid } })
    runMappingsDeferrable(g, pb.side, u.card.name, u.uid, bcMappings, target, pb.rounds === 1)
  }
  checkWin(g)
  return { ok: true }
}
/** Kortos sužaidimo globalus trigeris. */
function afterPlay(g: GameState, s: Side, card: TutCard) {
  recomputeAuras(g)
  const playUid = (g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid
  fireGlobalListeners(g, 'onAnyPlay', {
    side: s, subtype: card.subtype, faction: card.factionId,
    srcRef: playUid && P(g, s).units.some((x) => x?.uid === playUid) ? { kind: 'unit', side: s, uid: playUid } : undefined,
    srcName: card.name,
  })
}

function gainGoldPrim(g: GameState, s: Side, n: number, srcName: string) {
  P(g, s).gold += n
  log(g, { t: 'gold', side: s, value: n, key: `battleLog.goldGain.${SK(s)}`, params: { gold: n, src: srcName } })
  fireGlobalListeners(g, 'onAnyGold', { side: s })
}

function loseGoldPrim(g: GameState, s: Side, n: number, srcName: string) {
  const p = P(g, s)
  const had = p.gold
  p.gold = Math.max(0, p.gold - n)
  log(g, { t: 'gold', side: s, value: -n, key: `battleLog.goldLose.${SK(s)}`, params: { gold: n, src: srcName } })
  if (p.gold < had) fireGlobalListeners(g, 'onAnyGoldLoss', { side: s })
}

/**
 * Peržiūri N kortų nuo `victim` kaladės viršaus ir leidžia nustatyti jų eilę.
 * Žaidėjui – atidedama į pendingArrange (UI); AI – deterministinis auto:
 * pigiausios paliekamos viršuje, kad priešininkas trauktų silpniausias kortas.
 */
function arrangeDeckTopPrim(g: GameState, caster: Side, victim: Side, n: number) {
  const vp = P(g, victim)
  const take = Math.min(n, vp.deck.length)
  if (take <= 0) return
  const cards = vp.deck.splice(vp.deck.length - take, take).reverse()  // [0] = viršutinė
  log(g, { t: 'draw', side: caster, value: take, key: `battleLog.arrangeDeckTop.${SK(caster)}`, params: { count: take } })
  if (human(g, caster)) {
    g.pendingArrange = { caster, victim, cards }
    return
  }
  const ordered = [...cards].sort((a, b) => a.gold - b.gold)
  putBackOnTop(g, victim, ordered)
}

/** Sudeda kortas atgal į kaladės viršų nurodyta eile (ordered[0] – traukiama pirma). */
function putBackOnTop(g: GameState, victim: Side, ordered: TutCard[]) {
  const vp = P(g, victim)
  for (let i = ordered.length - 1; i >= 0; i--) vp.deck.push(ordered[i])
}

/** UI sprendimas: uids eile, [0] – korta, kurią priešininkas trauks pirmą. */
export function resolvePendingArrange(g: GameState, uids: string[]): { ok: boolean; reason?: string } {
  const pa = g.pendingArrange
  if (!pa) return { ok: true }
  const byUid = new Map(pa.cards.map((c) => [c.uid, c]))
  const ordered: TutCard[] = []
  for (const u of uids) { const c = byUid.get(u); if (c) { ordered.push(c); byUid.delete(u) } }
  for (const c of byUid.values()) ordered.push(c)   // saugiklis: nepaminėtos lieka gale
  putBackOnTop(g, pa.victim, ordered)
  log(g, { t: 'draw', side: pa.caster, value: ordered.length, key: `battleLog.arrangeDeckDone.${SK(pa.caster)}`, params: { count: ordered.length } })
  g.pendingArrange = null
  return { ok: true }
}

function notifyStatusGainedPrim(g: GameState, side: Side, status: string, uid: string, name: string) {
  fireGlobalListeners(g, 'onAnyStatus', { side, status: status as StatusOrKeyword, srcRef: { kind: 'unit', side, uid }, srcName: name })
}

function scheduleGoldBonusPrim(g: GameState, s: Side, n: number, srcName: string) {
  if (n <= 0) return
  const p = P(g, s)
  p.goldBonusNextTurn += n
  log(g, { t: 'gold', side: s, value: n, key: `battleLog.goldBonusNextSet.${SK(s)}`, params: { gold: p.goldBonusNextTurn, src: srcName } })
}

/** ŽMK reikšmių pakeitimas iki ėjimo pabaigos: traukiant `from` elgiamasi kaip su `to`. */
function setZmkRemapPrim(g: GameState, s: Side, from: ZmkValue, to: ZmkValue, srcName: string) {
  const p = P(g, s)
  p.zmkRemap = { ...(p.zmkRemap ?? {}), [from]: to }
  log(g, { t: 'zmk', side: s, zmk: from, key: 'battleLog.zmkRemap', params: { from, to, src: srcName } })
}

/** Išmesti VISĄ ranką ir tuoj pat traukti tiek pat kortų. */
function discardHandAndDrawPrim(g: GameState, s: Side) {
  const p = P(g, s)
  const n = p.hand.length
  if (n === 0) return
  for (const c of p.hand.splice(0, n)) {
    p.discard.push(c)
    log(g, { t: 'discardGold', side: s, cardName: c.name, key: `battleLog.discard.${SK(s)}`, params: { card: c.name } })
  }
  fireGlobalListeners(g, 'onAnyDiscard', { side: s })
  drawCards(g, s, n)
  log(g, { t: 'draw', side: s, value: n, key: `battleLog.discardHandRedraw.${SK(s)}`, params: { count: n } })
}

function scheduleGoldPenaltyPrim(g: GameState, s: Side, n: number, srcName: string) {
  const p = P(g, s)
  p.goldPenaltyNextTurn += n
  log(g, { t: 'gold', side: s, value: -n, key: `battleLog.goldPenaltyNext.${SK(s)}`, params: { gold: p.goldPenaltyNextTurn, src: srcName } })
}

function counterCurrentSpellPrim(g: GameState, srcName: string) {
  g.spellCountered = true
  log(g, { t: 'spell', side: g.active, key: 'battleLog.counterReady', params: { src: srcName } })
}

function drawZmkVisualPrim(g: GameState, s: Side) {
  if (isClassicGame(g)) return                     // Klasikoje ŽMK efektai — tuščia operacija
  const v = drawZmkCard(g, s, true)
  log(g, { t: 'zmk', side: s, zmk: v, key: 'battleLog.zmkDraw', params: { zmk: v }, sound: 'zmkFlip' })
  P(g, s).zmkPity = isNegZmk(v)
  zmkAfter(g, s, v)
}

function removeZmkCardPrim(g: GameState, s: Side, value: string, count: number) {
  const p = P(g, s)
  const target = value as ZmkValue
  let removed = 0
  for (let i = p.zmk.length - 1; i >= 0 && removed < count; i--) {
    if (p.zmk[i] === target) { p.zmk.splice(i, 1); removed++ }
  }
  for (let i = p.zmkGrave.length - 1; i >= 0 && removed < count; i--) {
    if (p.zmkGrave[i] === target) { p.zmkGrave.splice(i, 1); removed++ }
  }
  log(g, {
    t: 'zmkReshuffle', side: s,
    key: removed > 0 ? 'battleLog.zmkRemoved' : 'battleLog.zmkNoneRemoved',
    params: { owner: tref(`battleLog.sideGen.${SK(s)}`), n: removed, card: target },
  })
}

function setSpellDiscountPrim(g: GameState, s: Side, n: number) {
  const p = P(g, s)
  p.spellDiscountNext = Math.max(p.spellDiscountNext, n)
  log(g, { t: 'gold', side: s, value: -n, key: `battleLog.spellDiscount.${SK(s)}`, params: { gold: n } })
}
/** „Kurie šį ėjimą puolė – gali pulti dar kartą“ (762): atstato atakas; grąžina paveiktų padarų skaičių. */
function refreshAttacksPrim(g: GameState, s: Side): number {
  const p = P(g, s)
  let n = 0
  for (const u of p.units) {
    if (!u || u.isChampion || u.attacksUsed <= 0) continue
    u.attacksUsed = 0; n++
  }
  if (n > 0) p.attacksThisTurn = Math.max(0, p.attacksThisTurn - n)   // lauko atakų limitas neturi „suvalgyti“ grąžintų atakų
  log(g, { t: 'buff', side: s, key: 'battleLog.refreshAttacks', params: { n } })
  return n
}
function setTurnCostDiscountPrim(g: GameState, s: Side, amount: number, floor: number) {
  const p = P(g, s)
  const cur = p.turnCostDiscount
  p.turnCostDiscount = { amount: (cur?.amount ?? 0) + amount, floor: Math.max(cur?.floor ?? 0, floor) }
  log(g, { t: 'gold', side: s, value: -amount, key: `battleLog.turnCostDiscount.${SK(s)}`, params: { x: p.turnCostDiscount.amount, y: p.turnCostDiscount.floor } })
}
function addCardCostModPrim(g: GameState, s: Side, delta: number, cardType: string | null) {
  const p = P(g, s)
  p.nextCardCostMods.push({ delta, cardType })
  const typeLbl = cardType ?? ''
  log(g, { t: 'gold', side: s, value: delta, key: `battleLog.${typeLbl ? 'nextCardCostType' : 'nextCardCost'}.${SK(s)}`, params: { type: typeLbl, delta: `${delta >= 0 ? '+' : ''}${delta}` } })
}
function buffSpellDamagePrim(g: GameState, s: Side, n: number) {
  const p = P(g, s)
  p.spellDamageBonus += n
  log(g, { t: 'buff', side: s, value: n, key: `battleLog.spellDamageBonus.${SK(s)}`, params: { n, total: p.spellDamageBonus } })
}

// ── Sužaisto burto grąžinimas: į KALADĘ (Alchemikų fortas, default) arba
// į RANKĄ (returnCastSpellTo:'hand' — Valtoras Magninis). Pilna ranka (10) —
// burtas lieka kapinyne su handFullToGrave įrašu. ──
function maybeReturnCastSpell(g: GameState, caster: Side, card: TutCard) {
  for (const sd of allSeats(g)) {
    const p = P(g, sd)
    const srcs = [
      ...p.units.filter((u): u is BoardUnit => !!u && !u.statuses.silenced),
      ...p.artifacts.filter((a): a is BoardArtifact => !!a),
    ]
    let matched: NonNullable<TutCard['gameplay']>['passiveAura'] | null = null
    for (const c of srcs) {
      const pa = c.card.gameplay?.passiveAura
      const sc = pa?.returnCastSpellScope
      if (!sc) continue
      if (sc === 'all' || (sc === 'friendly' ? caster === sd : caster !== sd)) { matched = pa!; break }
    }
    if (!matched) continue
    const cp = P(g, caster)
    const idx = cp.discard.findIndex((c) => c.uid === card.uid)
    if (idx === -1) return
    if ((matched.returnCastSpellTo ?? 'deck') === 'hand') {
      if (cp.hand.length >= 10) {
        log(g, { t: 'handBurn', side: caster, cardName: card.name, key: 'battleLog.handFullToGrave', params: { card: card.name } })
        return
      }
      const [returned] = cp.discard.splice(idx, 1)
      cp.hand.push(returned)
      log(g, { t: 'play', side: caster, cardName: returned.name, key: 'battleLog.castSpellBackHand', params: { card: returned.name, owner: tref(`battleLog.sideGen.${SK(caster)}`) }, sound: 'draw' })
      return
    }
    const [returned] = cp.discard.splice(idx, 1)
    cp.deck = shuffle([...cp.deck, returned])
    log(g, { t: 'play', side: caster, cardName: returned.name, key: 'battleLog.alchemistFort', params: { card: returned.name, owner: tref(`battleLog.sideGen.${SK(caster)}`) } })
    return
  }
}

// ── Tutor: korta/burtas pagal tipą iš kaladės/kapinyno į ranką (Milva Servilė) ─
function tutorToHandPrim(g: GameState, caster: Side, opts: { zone?: 'deck' | 'discard' | 'both'; spellType?: string; cardType?: string; choose?: boolean }) {
  const p = P(g, caster)
  const zone = opts.zone ?? 'both'
  const wantType = (opts.spellType ?? '').trim()
  const wantCardType = (opts.cardType ?? '').trim()
  const fromZones: { arr: TutCard[]; name: 'deck' | 'discard' }[] = []
  if (zone === 'deck' || zone === 'both') fromZones.push({ arr: p.deck, name: 'deck' })
  if (zone === 'discard' || zone === 'both') fromZones.push({ arr: p.discard, name: 'discard' })
  const eligible = (c: TutCard) => c.type !== 'curse'
    && (!wantCardType || c.type === wantCardType)
    && (!wantType || (c.type === 'spell' && c.gameplay?.spellType === wantType))
  const candidates: { card: TutCard; arr: TutCard[] }[] = []
  for (const z of fromZones) for (const c of z.arr) if (eligible(c)) candidates.push({ card: c, arr: z.arr })
  if (candidates.length === 0) { log(g, { t: 'blocked', side: caster, key: wantType ? 'battleLog.tutorNoneType' : 'battleLog.tutorNone', params: { type: wantType } }); return }
  if (opts.choose && human(g, caster)) {
    g.pendingChoice = {
      caster, sourceName: 'Tutor', kind: 'tutorHand',
      title: wantType ? 'battleLog.chooseCardToHandType' : 'battleLog.chooseCardToHand',
      titleParams: { type: wantType },
      options: candidates.slice(0, 12).map((c) => ({ label: c.card.name, sub: t('battleLog.goldCost', { gold: c.card.gold }) })),
      cards: candidates.slice(0, 12).map((c) => c.card),
    }
    return
  }
  const pick = candidates[Math.floor(rng() * candidates.length)]
  const i = pick.arr.findIndex((c) => c.uid === pick.card.uid)
  if (i === -1) return
  const [c] = pick.arr.splice(i, 1)
  if (p.hand.length >= 10) { p.discard.push(c); log(g, { t: 'handBurn', side: caster, cardName: c.name, key: 'battleLog.handFullToGrave', params: { card: c.name } }); return }
  p.hand.push(c)
  log(g, { t: 'draw', side: caster, cardName: c.name, key: `battleLog.tutorGain.${SK(caster)}`, params: { card: caster === 'you' ? c.name : '?' }, sound: 'draw' })
}

// ── chooseEffect: žaidėjas renkasi 1 iš variantų (pop-up); AI auto 1-as ───────
function chooseEffectPrim(g: GameState, caster: Side, sourceName: string, branches: EffectMapping[][], labels: string[], chooser?: Side, sourceUid?: string) {
  if (branches.length === 0) return
  const who: Side = chooser ?? caster
  if (human(g, who)) {
    // Pop-up rodomas tam, kas renkasi (chooser). Efektai vykdomi kerėtojo (caster) vardu.
    g.pendingChoice = {
      caster, chooser: who, sourceName, sourceUid, kind: 'effect',
      title: 'battleLog.chooseEffect',
      titleParams: { src: sourceName },
      options: branches.map((_, i) => ({ label: labels[i] || t('battleLog.variant', { n: i + 1 }) })),
      branches,
    }
    return
  }
  // AI renkasi – paprastas euristinis: 1-as variantas (vykdomas caster vardu)
  for (const m of branches[0]) {
    applyMapping(gameApi, g, caster, m, { sourceName, sourceUid, depth: 1 })
    if (g.winner) return
  }
}

/** Žaidėjo pasirinkimo (chooseEffect / tutorHand) užbaigimas. */
export function resolveChoice(g: GameState, index: number): { ok: boolean; reason?: string } {
  const pc = g.pendingChoice
  if (!pc) return { ok: true }
  g.pendingChoice = null
  if (pc.kind === 'effect' && pc.branches && pc.branches[index]) {
    const manual: EffectMapping[] = []
    for (const m of pc.branches[index]) {
      // Šakos mapping'ai su RANKINIU taikiniu ('you' kerėtojui) → pendingLastwish
      // eilė (bendras „pasirink taikinius" mechanizmas: select 'lastwish' UI +
      // resolveLastwish NetAction; pvz. Elementų kamuoliai — 2 taikiniai po 4).
      // Anksčiau taikiniai būdavo parenkami AUTOMATIŠKAI net žaidėjui.
      // AI/svečiui (caster 'ai') — auto-pick, kaip ir pendingBattlecry kanone.
      if (human(g, pc.caster) && mappingNeedsSelection(m)
        && applyTargetFilters(g, m, resolveMappingTargets(g, pc.caster, m)).length > 0) { manual.push(m); continue }
      applyMapping(gameApi, g, pc.caster, m, { sourceName: pc.sourceName, sourceUid: pc.sourceUid, depth: 1 })
      if (g.winner) break
    }
    if (manual.length > 0 && !g.winner) {
      if (g.pendingLastwish && g.pendingLastwish.side === pc.caster) g.pendingLastwish.mappings.push(...manual)
      else {
        if (g.pendingLastwish) flushPendingLastwish(g)
        g.pendingLastwish = { side: pc.caster, cardName: pc.sourceName, mappings: manual }
      }
    }
  } else if (pc.kind === 'tutorHand' && pc.dest === 'deck' && pc.cards && pc.cards[index]) {
    // Iš kapinyno į kaladę (po vieną kortą; kol lieka ką rinktis – atidarom kitą pasirinkimą).
    const card = pc.cards[index]
    const p = P(g, pc.caster)
    const i = p.discard.findIndex((c) => c.uid === card.uid)
    if (i !== -1) {
      p.deck = shuffle([...p.deck, p.discard.splice(i, 1)[0]])
      log(g, { t: 'zmkReshuffle', side: pc.caster, cardName: card.name, key: `battleLog.graveToDeck.${SK(pc.caster)}`, params: { n: 1 } })
    }
    const left = (pc.remaining ?? 1) - 1
    if (left > 0) {
      const rest = graveToDeckCandidates(p, pc.filterCardType ?? '')
      if (rest.length > 0) openGraveToDeckChoice(g, pc.caster, left, pc.filterCardType ?? '', rest)
    }
  } else if (pc.kind === 'tutorHand' && pc.cards && pc.cards[index]) {
    const card = pc.cards[index]
    const p = P(g, pc.caster)
    for (const arr of [p.deck, p.discard]) {
      const i = arr.findIndex((c) => c.uid === card.uid)
      if (i !== -1) {
        const [c] = arr.splice(i, 1)
        if (p.hand.length >= 10) { p.discard.push(c); log(g, { t: 'handBurn', side: pc.caster, cardName: c.name, key: 'battleLog.handFullToGrave', params: { card: c.name } }) }
        else { p.hand.push(c); log(g, { t: 'draw', side: pc.caster, cardName: c.name, key: `battleLog.tutorPick.${SK(pc.caster)}`, params: { card: c.name }, sound: 'draw' }) }
        break
      }
    }
  }
  return { ok: true }
}

export const gameApi: GameApi = {
  dealToUnit, dealToPlayer, dealToArtifact,
  healUnit: healUnitPrim,
  healPlayer: healPlayerPrim,
  buffPlayerHp: buffPlayerHpPrim,
  destroyActiveField: destroyActiveFieldPrim,
  drawCards: (g, s, n) => drawCards(g, s, n),
  discardCards: discardCardsPrim,
  killUnit,
  destroyArtifact: destroyArtifactPrim,
  applyStatus,
  buffUnit: buffUnitPrim,
  gainGold: gainGoldPrim,
  loseGold: loseGoldPrim,
  scheduleGoldPenalty: scheduleGoldPenaltyPrim,
  scheduleGoldBonus: scheduleGoldBonusPrim,
  setZmkRemap: setZmkRemapPrim,
  setAttackMod: setAttackModPrim,
  discardHandAndDraw: discardHandAndDrawPrim,
  refreshAttacks: refreshAttacksPrim,
  notifyStatusGained: notifyStatusGainedPrim,
  arrangeDeckTop: arrangeDeckTopPrim,
  counterCurrentSpell: counterCurrentSpellPrim,
  returnUnitToHand: returnUnitToHandPrim,
  summonFromZone: summonFromZonePrim,
  millDeck: millDeckPrim,
  returnGraveyardToDeck: returnGraveyardToDeckPrim,
  peekDiscard: peekDiscardPrim,
  revealDeck: revealDeckPrim,
  summonAdvanced: summonAdvancedPrim,
  drawAdvanced: drawAdvancedPrim,
  reviveCards: reviveCardsPrim,
  reviveChoose: reviveChoosePrim,
  activateCurses: (g, target, count, srcName, depth) => curseActivate(gameApi, g, target, count, srcName, depth),
  copyEffectFromGraveyard: (g, s, sourceUid, sourceName, fromSide) => copyEffectPrim(g, s, sourceUid, sourceName, fromSide),
  castEffectFromGraveyard: (g, s, sourceUid, sourceName, fromSide, filter) => castGraveyardEffectPrim(g, s, sourceUid, sourceName, fromSide, filter),
  takeControlUnit: takeControlUnitPrim,
  forceCurseActivation: forceCurseActivationPrim,
  returnDeadToDeck: returnDeadToDeckPrim,
  drawAndSummon: drawAndSummonPrim,
  revealHand: revealHandPrim,
  handToDeck: handToDeckPrim,
  destroyCurses: destroyCursesPrim,
  setGoldEmptyPenalty: setGoldEmptyPenaltyPrim,
  drawUntilType: drawUntilTypePrim,
  drawFreeOne: drawFreeOnePrim,
  buffSpellHurts: buffSpellHurtsNow,
  queueTurnChoice: queueTurnChoicePrim,
  drawZmkVisual: drawZmkVisualPrim,
  removeZmkCard: removeZmkCardPrim,
  setSpellDiscount: setSpellDiscountPrim,
  setTurnCostDiscount: setTurnCostDiscountPrim,
  activateGraveyardLastwish: activateGraveyardLastwishPrim,
  addCardCostMod: addCardCostModPrim,
  buffSpellDamage: buffSpellDamagePrim,
  tutorToHand: tutorToHandPrim,
  chooseEffect: chooseEffectPrim,
  effectiveAtk: (g, u) => effectiveAtk(g, u),
  log,
}

/** Reali kortos kaina su lauko pasyvais (burtai/padarai gali kainuoti kitaip). */
export function effectiveCost(g: GameState, s: Side, card: TutCard): number {
  if (P(g, s).freeOne?.includes(card.uid)) return 0   // 939: „vieną iš jų iškart panaudokite nemokamai“
  let cost = card.gold
  if (card.type === 'spell') cost += fieldEngine.spellCostDelta(g, s) - P(g, s).spellDiscountNext
  if (card.type === 'unit') cost += fieldEngine.unitCostDelta(g, s)
  cost -= auraCostReductionFor(g, s, card)
  cost += cardCostModDelta(g, s, card)
  // Šio ėjimo visų kortų nuolaida (turnCostDiscount): −amount, bet ne žemiau floor (ir niekada nebrangina)
  const td = P(g, s).turnCostDiscount
  if (td && td.amount > 0) cost = Math.min(cost, Math.max(td.floor, cost - td.amount))
  return Math.max(0, cost)
}

/** Sekančios kortos kainos modifikatorių suma, tinkanti šiai kortai (cardCostMod). */
function cardCostModDelta(g: GameState, s: Side, card: TutCard): number {
  let d = 0
  for (const m of P(g, s).nextCardCostMods) {
    if (m.cardType === null || m.cardType === card.type) d += m.delta
  }
  return d
}
/** Suvartoja (pašalina) šiai kortai tinkamus kainos modifikatorius – po sėkmingo sužaidimo. */
function consumeCardCostMods(g: GameState, s: Side, card: TutCard): void {
  const p = P(g, s)
  p.nextCardCostMods = p.nextCardCostMods.filter((m) => !(m.cardType === null || m.cardType === card.type))
}

/** Suskaičiuoja kainos sumažinimą iš pasyvių aurų (padarų/artefaktų kovos lauke). */
function auraCostReductionFor(g: GameState, s: Side, card: TutCard): number {
  let red = 0
  const want = (st?: string) => (st ?? '').trim().toLowerCase()
  for (const sd of allSeats(g)) {
    const p = P(g, sd)
    const srcs = [
      ...p.units.filter((u): u is BoardUnit => !!u && !u.statuses.silenced),
      ...p.artifacts.filter((a): a is BoardArtifact => !!a),
    ]
    for (const c of srcs) {
      const cfg = c.card.gameplay?.passiveAura
      // 939: priešininko kortoms – brangiau (Kapitono Teleskopas: savo padarams −100, priešo +100)
      if (cfg?.auraCostEnemyDelta && !sameTeam(g, sd, s) && (!cfg.auraCostCardType || card.type === cfg.auraCostCardType)) red -= cfg.auraCostEnemyDelta
      if (!cfg?.auraCostReduction) continue
      const scope = cfg.auraScope ?? 'friendly'
      const sideMatch = scope === 'all' || (scope === 'friendly' ? sameTeam(g, sd, s) : !sameTeam(g, sd, s))
      if (!sideMatch) continue
      if (cfg.auraSubtype && want(card.subtype ?? undefined) !== want(cfg.auraSubtype)) continue
      if (cfg.auraFaction && card.factionId !== cfg.auraFaction) continue
      if (cfg.auraRequiresKeyword && !card.keywords.includes(cfg.auraRequiresKeyword)) continue
      if (cfg.auraCostCardType && card.type !== cfg.auraCostCardType) continue
      red += cfg.auraCostReduction
    }
  }
  return red
}

/** Numatytasis projectile pagal kortos efektą (kai admin nenurodė). */
export function projectileForCard(card: TutCard): ProjectileType {
  const m = card.mappings?.[0]
  const eff = m?.effect
  if (eff === 'damage') return 'fireball'
  if (eff === 'heal') return 'healingGlow'
  if (eff === 'freeze') return 'freezeBurst'
  if (eff === 'stun') return 'stunBurst'
  if (eff === 'destroy') return 'destroyStrike'
  if (eff === 'poison' || eff === 'burn') return 'poisonGlob'
  if (eff === 'triggerCurse') return 'darkCurse'
  const e = card.effect
  if (e?.status === 'frozen') return 'freezeBurst'
  if (e?.status === 'stunned') return 'stunBurst'
  if (e?.status === 'poisoned' || e?.status === 'burning') return 'poisonGlob'
  if (e?.damage) return 'fireball'
  if (e?.heal) return 'healingGlow'
  return 'none'
}

/** TargetRef (UI) -> ResolvedTarget (effect engine) */
export function toResolved(t: TargetRef): ResolvedTarget {
  return t as ResolvedTarget
}

// ── Ėjimo pradžia / pabaiga ───────────────────────────────────────────────────

/**
 * Atidėtų prisikėlimų sprendimas (resurrectTiming).
 * `phase`: 'endOfTurn' – to paties seat'o ėjimo pabaiga; 'startOfTurn' – jo ėjimo pradžia.
 * Padaras imamas IŠ KAPINYNO; jei padarų zona pilna – prisikėlimas praleidžiamas.
 */
function resolvePendingResurrect(g: GameState, s: Side, phase: 'endOfTurn' | 'startOfTurn'): void {
  const queue = g.pendingResurrect
  if (!queue?.length) return
  const p = P(g, s)
  const rest: PendingResurrect[] = []
  for (const pr of queue) {
    const mine = pr.side === s
    const due = mine && (phase === 'endOfTurn'
      ? pr.when === 'endOfTurn'
      : pr.when === 'startOfNextTurn' && p.turnNumber > pr.diedOnTurn)
    if (!due) { rest.push(pr); continue }

    const slot = freeUnitSlot(g, p)
    if (slot === -1) {
      log(g, { t: 'blocked', side: s, key: 'battleLog.resurrectZoneFull', params: { card: pr.card.name } })
      continue                                  // korta lieka kapinyne
    }
    const di = p.discard.findIndex((c) => c.uid === pr.card.uid)
    if (di === -1) continue   // 939: kortos kapinyne nebėra (jau prikelta ar grįžo į kaladę)
    p.discard.splice(di, 1)

    const prBaseHp = pr.hp1 ? 1 : (pr.card.health ?? 1)
    const nu: BoardUnit = {
      uid: pr.card.uid + '-res' + g.globalTurn + '-' + slot, card: pr.card,
      atk: Math.max(0, (pr.card.attack ?? 0) + (pr.atkMod ?? 0)),
      hp: Math.max(1, prBaseHp + (pr.hpMod ?? 0)),
      maxHp: Math.max(1, !pr.hp1 && (pr.hpMod ?? 0) < 0 ? prBaseHp + (pr.hpMod ?? 0) : Math.max(pr.card.health ?? 1, prBaseHp + (pr.hpMod ?? 0))),
      shield: pr.card.keywords.includes('shield'),
      stealth: pr.card.keywords.includes('stealth'),
      statuses: {}, summonedOnTurn: g.globalTurn, attacksUsed: 0,
      isChampion: false, phase: 0, abilityUsed: false, summonedFrom: 'graveyard',
    }
    p.units[slot] = nu
    for (const st of (pr.statuses ?? [])) applyStatus(g, s, nu, st)
    log(g, {
      t: 'lastwish', side: s, cardName: pr.card.name,
      key: pr.hp1 ? 'battleLog.lastWishResurrectHp1' : 'battleLog.lastWishResurrect',
      params: { card: pr.card.name }, sound: 'summon', src: { side: s, uid: nu.uid },
    })
    afterSummon(g, s, pr.card, 'graveyard')
  }
  g.pendingResurrect = rest.length ? rest : undefined
  recomputeAuras(g)
}

export function beginTurn(g: GameState): GameState {
  if (g.winner) return g
  g.rollContext = null
  g.globalTurn += 1
  seatBeginTurn(g, g.active)
  return g
}

/** Vieno seat'o ėjimo pradžia (be globalTurn/rollContext – juos tvarko viešosios funkcijos). */
function seatBeginTurn(g: GameState, s: Side): GameState {
  if (g.winner) return g
  const p = P(g, s)
  p.turnNumber += 1
  p.summonedFactionsThisTurn = []   // sio ejimo iskvietimu zymos pradedamos is naujo
  resolvePendingResurrect(g, s, 'startOfTurn')   // atidėti prisikėlimai (startOfNextTurn)
  // Pasibaigusios būsenos: ĖJIMO PRADŽIOJE nuimamos TIK savo ėjime uždėtos
  // (integer until); ne savo ėjime uždėtos (x.5) kausto visą šį ėjimą ir
  // nuimamos jo pabaigoje (žr. seatEndTurn).
  for (const u of p.units) {
    if (!u) continue
    for (const k of Object.keys(u.statuses) as TutStatus[]) {
      const until = u.statuses[k]
      if (until !== undefined && until !== PERMANENT && Number.isInteger(until) && p.turnNumber >= until) {
        delete u.statuses[k]
        log(g, { t: 'status', side: s, cardName: u.card.name, status: k, statusEvt: 'remove', statusId: k, src: { side: s, uid: u.uid }, key: 'battleLog.statusEnd', params: { card: u.card.name, status: tref(`statusEffects.${k}.name`) } })
      }
    }
  }
  expireTempBuffs(g, s, 'beginTurn')
  expireGuard(g, s)
  expireControl(g, s, 'beginTurn')
  // Lauko pasyvas: ėjimo pradžioje aktyvus žaidėjas grąžina VIENĄ padarą iš lauko
  // (savo ARBA priešo – korta grįžta jos savininkui į ranką).
  // 'you' – renkasi per pendingReturn UI; AI/svečias – automatiškai: brangiausią priešo,
  // jei priešas padarų neturi – pigiausią savo.
  if (fieldEngine.returnUnitAtTurnStart(g, s)) {
    const all: { side: Side; u: BoardUnit }[] = []
    for (const sd of allSeats(g)) for (const x of P(g, sd).units) if (x) all.push({ side: sd, u: x })
    if (all.length > 0) {
      if (human(g, s)) {
        g.pendingReturn = { side: s }
        log(g, { t: 'field', side: s, cardName: g.field?.card.name, key: 'battleLog.fieldChooseReturn' })
      } else {
        const enemies = all.filter((x) => !sameTeam(g, x.side, s))
        const pick = enemies.length > 0
          ? enemies.reduce((bst, x) => (x.u.card.gold > bst.u.card.gold ? x : bst), enemies[0])
          : all.filter((x) => sameTeam(g, x.side, s)).reduce((bst, x) => (x.u.card.gold < bst.u.card.gold ? x : bst), all[0])
        log(g, { t: 'field', side: s, cardName: g.field?.card.name, key: `battleLog.fieldReturn.${sameTeam(g, pick.side, s) ? 'self' : 'foe'}`, params: { side: tref(`battleLog.side.${SK(s)}`), card: pick.u.card.name } })
        returnUnitToHandPrim(g, pick.side, pick.u)
        recomputeAuras(g)
      }
    }
  }
  p.discardedForGold = false
  p.attacksThisTurn = 0
  p.fieldDamageReducedThisTurn = false
  log(g, { t: 'startTurn', side: s, key: `battleLog.turnStart.${SK(s)}`, params: { n: p.turnNumber } })

  // 1. Ėjimo pradžios efektai: Degantis / Apnuodytas (1 bazinė žala + ŽMK)
  for (const u of [...p.units]) {
    if (!u) continue
    // Padaras galėjo žūti anksčiau šiame cikle (kito padaro Paskutinis noras) — tada tiko nebėra (754)
    if (!p.units.some((x) => x?.uid === u.uid)) continue
    if (u.statuses.burning) {
      log(g, { t: 'status', side: s, cardName: u.card.name, status: 'burning', statusEvt: 'trigger', statusId: 'burning', src: { side: s, uid: u.uid }, key: 'battleLog.burningTick', params: { card: u.card.name } })
      dealToUnit(g, u, s, 1, s)
    }
    const stillAlive = p.units.some((x) => x?.uid === u.uid)
    if (stillAlive && u.statuses.poisoned) {
      log(g, { t: 'status', side: s, cardName: u.card.name, status: 'poisoned', statusEvt: 'trigger', statusId: 'poisoned', src: { side: s, uid: u.uid }, key: 'battleLog.poisonTick', params: { card: u.card.name } })
      dealToUnit(g, u, s, 1, s)
    }
  }
  // Artefaktų „ėjimo pradžioje" efektai (supaprastinta)
  for (const a of p.artifacts) {
    if (!a) continue
    const e = a.card.effect
    if (e && /ėjimo pradž/i.test(a.card.effectText)) {
      log(g, { t: 'artifact', side: s, cardName: a.card.name, key: 'battleLog.artifactTrigger', params: { card: a.card.name } })
      applyAutoEffect(g, s, e, a.card.name)
    }
  }
  // atstatom atakas / gebėjimus
  for (const u of p.units) {
    if (!u) continue
    u.attacksUsed = 0
    u.abilityUsed = false
  }
  if (g.winner) return g

  // 1b. onTurnStart mapping'ai (padarai, artefaktai, laukas)
  fireTrigger(gameApi, g, s, 'onTurnStart')
  fireGlobalListeners(g, 'onAnyTurnStart', { side: s })
  if (g.winner) return g

  // 2. Kortos traukimas
  drawCards(g, s, 1)
  if (g.winner) return g
  // 3. Aukso gavimas pagal ėjimo numerį (+ lauko bonusas)
  const fieldBonus = fieldEngine.fieldGoldBonus(g, s)
  // += (ne =): ėjimo pradžios trigger'ių duotas auksas išsaugomas
  p.gold += Math.min(p.turnNumber, 10) * 100 + fieldBonus
  log(g, { t: 'gold', side: s, value: p.gold, key: `battleLog.${fieldBonus ? 'turnGoldField' : 'turnGold'}.${SK(s)}`, params: { gold: p.gold, turn: `${p.turnNumber}${p.turnNumber >= 10 ? '+' : ''}`, bonus: fieldBonus } })
  // Aukso priedas iš efekto (gainGoldNextTurn) — taikomas PRIEŠ baudą
  if (p.goldBonusNextTurn > 0) {
    p.gold += p.goldBonusNextTurn
    log(g, { t: 'gold', side: s, value: p.goldBonusNextTurn, key: `battleLog.goldBonusNext.${SK(s)}`, params: { gold: p.goldBonusNextTurn, left: p.gold } })
    p.goldBonusNextTurn = 0
  }
  // Aukso bauda iš priešo efekto (loseGoldNextTurn)
  if (p.goldPenaltyNextTurn > 0) {
    const pen = Math.min(p.gold, p.goldPenaltyNextTurn)
    p.gold -= pen
    log(g, { t: 'gold', side: s, value: -pen, key: `battleLog.goldPenalty.${SK(s)}`, params: { gold: pen, left: p.gold } })
    p.goldPenaltyNextTurn = 0
    if (pen > 0) fireGlobalListeners(g, 'onAnyGoldLoss', { side: s })
  }
  return g
}

export function endTurn(g: GameState): GameState {
  combatAttacker = null
  if (g.winner) return g
  g.rollContext = null
  seatEndTurn(g, g.active)
  g.active = other(g.active)
  return g
}

/** Vieno seat'o ėjimo pabaiga (be active perjungimo/rollContext). */
function seatEndTurn(g: GameState, s: Side): GameState {
  if (g.summonChain?.length) flushSummonChain(g)
  if (g.winner) return g
  const p = P(g, s)
  resolvePendingResurrect(g, s, 'endOfTurn')     // atidėti prisikėlimai (endOfTurn)
  if (g.pendingReturn?.side === s) g.pendingReturn = null  // nespėjo pasirinkti – praleidžiama
  if (g.pendingBattlecry?.side === s) flushPendingBattlecry(g)  // nepasirinko taikinio → auto
  if (g.pendingLastwish?.side === s) flushPendingLastwish(g)     // nepasirinko Paskutinio noro taikinio → auto
  p.freeOne = undefined
  p.goldEmptyPenalty = undefined
  p.turnCostDiscount = undefined  // „šį ėjimą kortos kainuoja X pigiau" baigiasi
  p.zmkRemap = undefined          // ŽMK reikšmių pakeitimai galioja tik šį ėjimą
  // Priešo uždėtos būsenos (until x.5): kaustė visą šį ėjimą — nuimamos jo pabaigoje,
  // kad uždėjusiojo kitame ėjime padaras jau būtų laisvas (atsakytų į atakas).
  for (const u of p.units) {
    if (!u) continue
    for (const k of Object.keys(u.statuses) as TutStatus[]) {
      const until = u.statuses[k]
      if (until !== undefined && until !== PERMANENT && !Number.isInteger(until) && p.turnNumber >= Math.floor(until)) {
        delete u.statuses[k]
        log(g, { t: 'status', side: s, cardName: u.card.name, status: k, statusEvt: 'remove', statusId: k, src: { side: s, uid: u.uid }, key: 'battleLog.statusEnd', params: { card: u.card.name, status: tref(`statusEffects.${k}.name`) } })
      }
    }
  }
  expireTempBuffs(g, s, 'endTurn')
  expireControl(g, s, 'endTurn')
  recomputeAuras(g)
  // onTurnEnd mapping'ai (padarai, artefaktai, laukas)
  fireTrigger(gameApi, g, s, 'onTurnEnd')
  fireGlobalListeners(g, 'onAnyTurnEnd', { side: s })
  // „Pažymėti žūčiai" (doomTargetAtTurnEnd, pvz. Chaoso pakylėtas): žūsta savo
  // savininko ėjimo PABAIGOJE (po onTurnEnd trigerių; lastwish suveikia įprastai).
  for (const u of [...p.units]) {
    if (!u || !u.doomTurnEnd || g.winner) continue
    log(g, { t: 'death', side: s, cardName: u.card.name, key: 'battleLog.doomDeath', params: { card: u.card.name }, src: { side: s, uid: u.uid } })
    killUnit(g, s, u)
  }
  p.gold = 0
  log(g, { t: 'endTurn', side: s, key: `battleLog.turnEnd.${SK(s)}` })
  return g
}

// ── 2v2 komandos ėjimai ──────────────────────────────────────────────────────
/** Komandos ėjimo pradžia: VISI tos komandos seat'ai gauna ėjimo pradžią (auksas/traukimas/triggeriai). */
export function beginTeamTurn(g: GameState): GameState {
  if (g.winner || !g.teams) return g
  g.rollContext = null
  g.globalTurn += 1
  const team = g.activeTeam ?? 'A'
  const seats = g.teams[team].seatIds
  log(g, { t: 'startTurn', side: seats[0], key: 'battleLog.teamTurnStart', params: { team } })
  for (const s of seats) { if (g.winner) break; seatBeginTurn(g, s) }
  g.active = seats[0]
  return g
}
/** Komandos ėjimo pabaiga: visi komandos seat'ai baigia; aktyvi komanda persijungia. */
export function endTeamTurn(g: GameState): GameState {
  if (g.winner || !g.teams) return g
  g.rollContext = null
  const team = g.activeTeam ?? 'A'
  for (const s of g.teams[team].seatIds) seatEndTurn(g, s)
  g.activeTeam = team === 'A' ? 'B' : 'A'
  g.active = g.teams[g.activeTeam].seatIds[0]
  return g
}

// ── Veiksmai ──────────────────────────────────────────────────────────────────

/** reason = i18n raktas (battleLog.err.*); tekstas gimsta UI per resultText(). */
export type PlayResult =
  | { ok: true }
  | {
      ok: false
      reason: string
      reasonParams?: Record<string, string | number>
      /**
       * Kortos, dėl kurių veiksmas negalimas (pvz. Pasišaipymą turintys padarai).
       * UI jas paryškina — kad žaidėjas matytų PRIEŽASTĮ, o ne tik tekstą.
       *
       * SVARBU: tai NE mūšio žurnalo įvykis. Atmestas veiksmas realiai neįvyko,
       * o `g.log` yra dalis PvP transliuojamos būsenos — įrašius jį ten, svečio
       * klientas atkurtų veiksmą, kurio nebuvo.
       */
      reasonRefs?: { side: Side; uid: string }[]
    }

export function canAfford(g: GameState, s: Side, card: TutCard): boolean {
  return P(g, s).gold >= effectiveCost(g, s, card)
}

export function discardForGold(g: GameState, s: Side, uid: string): PlayResult {
  const p = P(g, s)
  if (p.discardedForGold) return { ok: false, reason: 'battleLog.err.discardOncePerTurn' }
  const i = p.hand.findIndex((c) => c.uid === uid)
  if (i === -1) return { ok: false, reason: 'battleLog.err.cardNotInHand' }
  const [c] = p.hand.splice(i, 1)
  p.discard.push(c)
  p.gold += 100
  p.discardedForGold = true
  log(g, { t: 'discardGold', side: s, cardName: c.name, key: `battleLog.discardForGold.${SK(s)}`, params: { card: c.name, gold: p.gold } })
  return { ok: true }
}

/** 939: savos pusės veikiančių (nenutildytų) kortų auros. */
function ownAuras(g: GameState, s: Side): NonNullable<PassiveAura>[] {
  const p = P(g, s)
  return [...p.units.filter((u) => u && !u.statuses.silenced), ...p.artifacts].flatMap((c) => (c?.card.gameplay?.passiveAura ? [c.card.gameplay.passiveAura] : []))
}
/** 939 (Didžioji Aelotės menė): panaudotas burtas / reakcija – į savininko kaladę, prakeiksmas – į aukos kaladę. */
function recycleSpell(g: GameState, owner: Side, card: TutCard): boolean {
  if (!fieldEngine.recycleSpells(g, owner)) return false
  const p = P(g, owner)
  p.deck = shuffle([...p.deck, card])
  log(g, { t: 'field', side: owner, cardName: g.field?.card.name, key: 'battleLog.recycledToDeck', params: { card: card.name, owner: tref(`battleLog.sideGen.${SK(owner)}`) } })
  return true
}

export function playCard(g: GameState, s: Side, uid: string, opts?: { target?: TargetRef; targets?: TargetRef[]; sacrificeUid?: string; tributeHandUid?: string; tributeHandUids?: string[]; slot?: number }): PlayResult {
  combatAttacker = null
  if (g.summonChain?.length) flushSummonChain(g)  // saugiklis: grandinė niekada nepasimeta
  const pp = P(g, s)
  const playedCard = pp.hand.find((c) => c.uid === uid)
  const goldBefore = pp.gold
  const free = pp.freeOne
  const r = playCardInner(g, s, uid, opts)
  if (r.ok && playedCard) consumeCardCostMods(g, s, playedCard)
  if (r.ok && free?.includes(uid) && pp.freeOne === free) pp.freeOne = undefined   // nemokama – tik viena
  // 939 (Kraujo duoklė): auka šį ėjimą išleido visą auksą
  if (r.ok && goldBefore > 0 && pp.gold === 0 && !g.winner && pp.goldEmptyPenalty?.length) {
    const list = pp.goldEmptyPenalty
    pp.goldEmptyPenalty = undefined
    g.rollContext = null
    for (const x of list) if (!g.winner) {
      log(g, { t: 'curse', side: s, cardName: x.src, key: 'battleLog.goldEmptyHit', params: { card: x.src, dmg: x.dmg }, sound: 'curse' })
      dealToPlayer(g, s, x.dmg, other(s), true)
    }
  }
  // „Kai priešininkas išnaudoja visą auksą" – fire'inam priešo kortoms (jos reaguoja į TAVO 0 aukso).
  if (r.ok && goldBefore > 0 && pp.gold === 0 && !g.winner) fireGlobalListeners(g, 'onOpponentGoldEmpty', { side: s })
  return r
}

function playCardInner(g: GameState, s: Side, uid: string, opts?: { target?: TargetRef; targets?: TargetRef[]; sacrificeUid?: string; tributeHandUid?: string; tributeHandUids?: string[]; slot?: number }): PlayResult {
  if (g.winner) return { ok: false, reason: 'battleLog.err.gameOver' }
  g.rollContext = null
  if (g.active !== s) return { ok: false, reason: 'battleLog.err.notYourTurn' }
  const p = P(g, s)
  const i = p.hand.findIndex((c) => c.uid === uid)
  if (i === -1) return { ok: false, reason: 'battleLog.err.cardNotInHand' }
  const card = p.hand[i]
  const cost = effectiveCost(g, s, card)
  if (p.gold < cost) return { ok: false, reason: cost !== card.gold ? 'battleLog.err.notEnoughGoldField' : 'battleLog.err.notEnoughGold', reasonParams: { cost, gold: p.gold } }

  switch (card.type) {
    case 'unit': {
      let slot = freeUnitSlot(g, p)
      if (slot === -1) return { ok: false, reason: 'battleLog.err.unitZoneFull', reasonParams: { max: fieldEngine.creatureCap(g, s) } }
      // Žaidėjo pasirinktas slotas (numetimo vieta lentoje) – jei jis tuščias ir egzistuoja.
      if (opts?.slot != null && Number.isInteger(opts.slot) && opts.slot >= 0 && opts.slot < p.units.length && p.units[opts.slot] === null) slot = opts.slot
      // Rankinio taikinio validacija PRIEŠ bet kokį būsenos keitimą (auksas/ranka lieka nepaliesti)
      if (!chosenTargetsLegal(g, s, (card.mappings ?? []).filter((m) => m.trigger === 'onSummon' || m.trigger === 'onPlay'), opts)) {
        return { ok: false, reason: 'battleLog.err.invalidTarget' }
      }
      p.hand.splice(i, 1)
      p.gold -= cost
      const u: BoardUnit = {
        uid: card.uid, card,
        atk: card.attack ?? 0, hp: card.health ?? 1, maxHp: card.health ?? 1,
        shield: card.keywords.includes('shield'),
        stealth: card.keywords.includes('stealth'),
        statuses: {}, summonedOnTurn: g.globalTurn, attacksUsed: 0,
        isChampion: false, phase: 0, abilityUsed: false, summonedFrom: 'play',
      }
      p.units[slot] = u
      // Trigerio šaltinis reakcijoms (onAnySummon/onAnyPlay „→ žala IŠKVIESTAM padarui"):
      // anksčiau iš rankos sužaistas padaras šio žymeklio negaudavo (tik efektų
      // iškvietimai), tad reakcija taikinį rinkdavosi auto-pick'u (pirmą priešo padarą).
      ;(g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid = u.uid
      log(g, { t: 'play', side: s, cardName: card.name, value: cost, key: `battleLog.${card.keywords.includes('sprint') ? 'playUnitSprint' : 'playUnit'}.${SK(s)}`, params: { card: card.name, cost }, src: { side: s, uid: u.uid }, sound: 'summon' })
      afterSummon(g, s, card, 'play')
      afterPlay(g, s, card)
      const allSummon = (card.mappings ?? []).filter((m) => m.trigger === 'onSummon' || m.trigger === 'onPlay')
      // 939: antras „pasirinktas“ taikinys (Doriana: priešo ir savo padaras) – pirmajam skirtas taikinys jam netinka,
      // todėl po Kovos šūksnio žaidėjas pasirenka ir jį (anksčiau parinkdavo žaidimas).
      const late = human(g, s) && opts?.target && allSummon.length > 1
        ? allSummon.filter((m) => mappingNeedsSelection(m) && !isLegalChosenTarget(g, s, m, opts.target!) && selectableTargetCount(g, s, m, u.uid) > 0) : []
      const summonMappings = allSummon.filter((m) => !late.includes(m))
      // Lauko pasyvas: Kovos šūksniai suveikia 2 kartus
      const bcRounds = fieldEngine.battlecryTwice(g, s) ? 2 : 1
      if (summonMappings.length > 0) {
        // Nuoseklūs iškvietimai galimi tik paprastu atveju (1 raundas, be kelių rankinių taikinių).
        const multiTargets = (opts?.targets?.length ?? 0) > 1
        const canDefer = bcRounds === 1 && !multiTargets
        for (let bc = 0; bc < bcRounds && !g.winner; bc++) {
          log(g, { t: 'battlecry', side: s, cardName: card.name, key: bc === 0 ? 'battleLog.battlecry' : 'battleLog.battlecryRepeat', params: { card: card.name }, src: { side: s, uid: u.uid } })
          if (canDefer) {
            runMappingsDeferrable(g, s, card.name, u.uid, summonMappings, opts?.target, true, 0)
          } else {
            for (const m of summonMappings) {
              applyMapping(gameApi, g, s, m, { sourceName: card.name, sourceUid: u.uid, chosenTarget: opts?.target ? toResolved(opts.target) : undefined, chosenTargets: opts?.targets?.map(toResolved), depth: 0 })
              if (g.winner) break
            }
          }
        }
      } else if (card.keywords.includes('battlecry') && card.effect) {
        for (let bc = 0; bc < bcRounds && !g.winner; bc++) {
          log(g, { t: 'battlecry', side: s, cardName: card.name, key: bc === 0 ? 'battleLog.battlecry' : 'battleLog.battlecryRepeat', params: { card: card.name }, src: { side: s, uid: u.uid } })
          if (card.effect.targeted && opts?.target) applyTargetedEffect(g, s, card.effect, opts.target, card.name)
          else applyAutoEffect(g, s, card.effect, card.name)
        }
      }
      for (const m of late) queueTurnChoicePrim(g, s, card.name, m, u.uid)
      // lauko onSummon trigger'iai
      fireTrigger(gameApi, g, s, 'onSummon', 1)
      // Lauko pasyvas: padaras su Paskutiniu noru žūsta iškart (po battlecry)
      if (!g.winner) fieldKillLastwishSummon(g, s, card)
      return { ok: true }
    }
    case 'spell': {
      const entrySpellMaps = (card.mappings ?? []).filter((m) => m.trigger === 'onCast' || m.trigger === 'onPlay')
      // Rankinio taikinio validacija PRIEŠ auksą/ranką
      if (!chosenTargetsLegal(g, s, entrySpellMaps, opts)) {
        return { ok: false, reason: 'battleLog.err.invalidTarget' }
      }
      // QA #2: jei VISI burto mapping'ai reikalauja taikinio, o legalių taikinių
      // NĖRA (ir nėra noTargetThen fallback'o) – burtas iš viso nesužaidžiamas:
      // auksas nenuskaičiuojamas, korta lieka rankoje. Galioja ir AI, ir PvP.
      if (entrySpellMaps.length > 0) {
        const needy = entrySpellMaps.filter((m) => mappingNeedsSelection(m))
        if (needy.length === entrySpellMaps.length && needy.length > 0) {
          const hasAny = needy.some((m) =>
            (m.noTargetThen && m.noTargetThen.length > 0)
            || applyTargetFilters(g, m, resolveMappingTargets(g, s, m)).length > 0)
          if (!hasAny) return { ok: false, reason: 'battleLog.err.noValidTarget' }
        }
      }
      p.hand.splice(i, 1)
      p.gold -= cost
      p.spellDiscountNext = 0
      g.rollContext = { kind: 'spell', actor: s, spellType: card.gameplay?.spellType }
      const spellMappings = (card.mappings ?? []).filter((m) => m.trigger === 'onCast' || m.trigger === 'onPlay')
      const proj = spellMappings[0]?.projectile ?? card.gameplay?.projectileType ?? projectileForCard(card)
      log(g, {
        t: 'spell', side: s, cardName: card.name, value: cost,
        key: `battleLog.castSpell.${SK(s)}`, params: { card: card.name, cost },
        src: { side: s }, tgt: opts?.target ? { ...opts.target } : undefined,
        projectile: proj, sound: spellMappings[0]?.sound ?? card.gameplay?.soundType ?? 'spellCast',
      })
      // Reakcijų langas: priešo onAnyCast gali NUTILDYTI/ATŠAUKTI burtą (castSpell taikinys)
      g.spellCountered = false
      // triggerOnSelfTarget filtrui: kur burtas REALIAI taiko — žaidėjo pasirinkti
      // taikiniai + selection nereikalaujančių mapping'ų auto/AoE aibės.
      const castTargets: { kind: string; uid?: string }[] = []
      {
        const chosen = opts?.targets?.length ? opts.targets : opts?.target ? [opts.target] : []
        for (const t of chosen) castTargets.push({ kind: t.kind, uid: 'uid' in t ? t.uid : undefined })
        for (const m of entrySpellMaps) {
          if (mappingNeedsSelection(m)) continue
          for (const t of applyTargetFilters(g, m, resolveMappingTargets(g, s, m))) {
            castTargets.push({ kind: t.kind, uid: 'uid' in t ? (t as { uid?: string }).uid : undefined })
          }
        }
      }
      fireGlobalListeners(g, 'onAnyCast', { side: s, subtype: card.subtype, faction: card.factionId, spellType: card.gameplay?.spellType, srcName: card.name, spellTargets: castTargets })
      if (g.spellCountered) {
        g.spellCountered = false
        log(g, { t: 'spell', side: s, cardName: card.name, key: 'battleLog.spellCountered', params: { card: card.name } })
        if (!recycleSpell(g, s, card)) p.discard.push(card)
        afterPlay(g, s, card)
        return { ok: true }
      }
      if (spellMappings.length > 0) {
        // 939 (Šventasis raštas): savo sustiprinimo burtų efektai suveikia 2 kartus
        const twice = !!card.gameplay?.spellType && ownAuras(g, s).some((a) => a.auraSpellTwiceType === card.gameplay?.spellType)
        for (let round = 0; round < (twice ? 2 : 1) && !g.winner; round++) {
          if (round > 0) log(g, { t: 'spell', side: s, cardName: card.name, key: 'battleLog.spellTwice', params: { card: card.name } })
          for (const m of spellMappings) {
            applyMapping(gameApi, g, s, m, { sourceName: card.name, chosenTarget: opts?.target ? toResolved(opts.target) : undefined, chosenTargets: opts?.targets?.map(toResolved), depth: 0 })
            if (g.winner) break
          }
        }
      } else if (card.effect) {
        if (card.effect.targeted && opts?.target) applyTargetedEffect(g, s, card.effect, opts.target, card.name)
        else applyAutoEffect(g, s, card.effect, card.name)
      }
      if (!recycleSpell(g, s, card)) p.discard.push(card)
      maybeReturnCastSpell(g, s, card)
      // lauko onCast trigger'iai
      fireTrigger(gameApi, g, s, 'onCast', 1)
      afterPlay(g, s, card)
      return { ok: true }
    }
    case 'artifact': {
      const slot = p.artifacts.findIndex((a) => a === null)
      if (slot === -1) return { ok: false, reason: 'battleLog.err.artifactZoneFull' }
      p.hand.splice(i, 1)
      // BUG (iki 542): čia buvo `card.gold` — nuolaidos (turnCostDiscount, cardCostMod,
      // auraCostReduction) buvo įskaitomos tikrinant, ar užtenka aukso, bet nurašoma
      // pilna spausdinta kaina. „Nemokama" korta vis tiek nusiurbdavo auksą į minusą.
      p.gold -= cost
      p.artifacts[slot] = { uid: card.uid, card, hp: card.health ?? 3, maxHp: card.health ?? 3 }
      log(g, { t: 'artifact', side: s, cardName: card.name, value: cost, key: `battleLog.playArtifact.${SK(s)}`, params: { card: card.name } })
      afterPlay(g, s, card)
      fireGlobalListeners(g, 'onAnyArtifact', { side: s, subtype: card.subtype, faction: card.factionId })
      return { ok: true }
    }
    case 'reaction': {
      const slot = p.reactions.findIndex((r) => r === null)
      if (slot === -1) return { ok: false, reason: 'battleLog.err.reactionZoneFull' }
      p.hand.splice(i, 1)
      // ta pati klaida kaip su artefaktu; `paid` naudojamas reakcijos grąžinimui,
      // tad jis privalo atspindėti REALIAI sumokėtą kainą, ne spausdintą.
      p.gold -= cost
      p.reactions[slot] = { uid: card.uid, card, paid: cost }
      log(g, { t: 'reactionSet', side: s, value: cost, key: `battleLog.playReaction.${SK(s)}`, params: { gold: cost } })
      return { ok: true }
    }
    case 'field': {
      p.hand.splice(i, 1)
      p.gold -= cost
      if (g.field) {
        // onFieldLeave trigger'iai prieš pakeičiant
        fireTrigger(gameApi, g, s, 'onFieldLeave', 1)
        const oldOwner = P(g, g.field.owner)
        oldOwner.discard.push(g.field.card)
        log(g, { t: 'field', side: s, cardName: g.field.card.name, key: 'battleLog.fieldReplaced', params: { card: g.field.card.name } })
      }
      g.field = { card, owner: s }
      log(g, { t: 'field', side: s, cardName: card.name, key: `battleLog.playField.${SK(s)}`, params: { card: card.name }, sound: 'field' })
      fireTrigger(gameApi, g, s, 'onFieldEnter', 1)
      afterPlay(g, s, card)
      return { ok: true }
    }
    case 'champion': {
      // Tribute: 1 padaras iš lauko (1 tšk) ARBA 1 korta iš rankos (2 tšk). Reikia ≥1 tšk.
      const doTribute = (): PlayResult => {
        if (opts?.sacrificeUid) {
          const sIdx = p.units.findIndex((u) => !!u && u.uid === opts.sacrificeUid && !u.isChampion)
          if (sIdx === -1) return { ok: false, reason: 'battleLog.err.tributePickUnit' }
          const sac = p.units[sIdx] as BoardUnit
          p.units[sIdx] = null
          p.discard.push(sac.card)
          log(g, { t: 'death', side: s, cardName: sac.card.name, key: 'battleLog.sacrificeUnit', params: { card: sac.card.name }, src: { side: s, uid: sac.uid } })
          return { ok: true }
        }
        const handIds = (opts?.tributeHandUids ?? (opts?.tributeHandUid ? [opts.tributeHandUid] : [])).filter((x) => x !== uid)
        if (handIds.length >= 2) {
          const idxs: number[] = []
          for (const hid of handIds.slice(0, 2)) {
            const hIdx = p.hand.findIndex((c, ci) => c.uid === hid && !idxs.includes(ci))
            if (hIdx === -1) return { ok: false, reason: 'battleLog.err.tributeHandNotFound' }
            idxs.push(hIdx)
          }
          for (const hIdx of [...idxs].sort((a, b) => b - a)) {
            const [hc] = p.hand.splice(hIdx, 1)
            p.discard.push(hc)
            log(g, { t: 'death', side: s, cardName: hc.name, key: 'battleLog.sacrificeHand', params: { card: hc.name } })
          }
          return { ok: true }
        }
        return { ok: false, reason: 'battleLog.err.tributeRequired' }
      }
      const fam = card.championGroup ?? null
      const cardPhase = card.championPhase ?? null
      const existing = p.units.find((u) => u?.isChampion && (fam ? u.card.championGroup === fam : true))
      if (existing) {
        // Evoliucija. Griežta, jei nustatyta fazė: ši korta turi būti būtent +1 fazė.
        if (cardPhase != null && cardPhase !== existing.phase + 1) {
          return { ok: false, reason: 'battleLog.err.championPhaseNeeded', reasonParams: { phase: cardPhase, need: cardPhase - 1, current: existing.phase } }
        }
        const t = doTribute()
        if (!t.ok) return t
        const ci = p.hand.findIndex((c) => c.uid === uid)
        if (ci >= 0) p.hand.splice(ci, 1)
        p.gold -= cost
        existing.phase = cardPhase ?? existing.phase + 1
        existing.card = card
        existing.maxHp = card.health ?? existing.maxHp + 2
        existing.hp = existing.maxHp
        log(g, { t: 'evolve', side: s, cardName: card.name, key: 'battleLog.championEvolve', params: { phase: existing.phase } })
        afterPlay(g, s, card)
        fireGlobalListeners(g, 'onAnyChampion', { side: s, subtype: card.subtype, faction: card.factionId })
        return { ok: true }
      }
      // Iškvietimas (nėra šios šeimos čempiono lauke). Griežta: tik 1 fazės kortą.
      if (cardPhase != null && cardPhase !== 1) {
        return { ok: false, reason: 'battleLog.err.championFirstPhase', reasonParams: { phase: cardPhase } }
      }
      const willFreeBoard = !!opts?.sacrificeUid
      if (unitCount(p) - (willFreeBoard ? 1 : 0) >= fieldEngine.creatureCap(g, s)) return { ok: false, reason: 'battleLog.err.unitZoneFullChampion', reasonParams: { max: fieldEngine.creatureCap(g, s) } }
      const t = doTribute()
      if (!t.ok) return t
      const ci = p.hand.findIndex((c) => c.uid === uid)
      if (ci >= 0) p.hand.splice(ci, 1)
      p.gold -= cost
      const freeSlot = freeUnitSlot(g, p)
      if (freeSlot === -1) return { ok: false, reason: 'battleLog.err.unitZoneFullSimple' }
      p.units[freeSlot] = {
        uid: card.uid, card, atk: 0,
        hp: card.health ?? 8, maxHp: card.health ?? 8,
        shield: false, stealth: false, statuses: {},
        summonedOnTurn: g.globalTurn, attacksUsed: 0,
        isChampion: true, phase: 1, abilityUsed: false,
      }
      ;(g as unknown as { __lastSummonedUid?: string }).__lastSummonedUid = card.uid   // reakcijų trigerio šaltinis
      log(g, { t: 'champion', side: s, cardName: card.name, value: card.gold, key: `battleLog.playChampion.${SK(s)}`, params: { card: card.name } })
      afterSummon(g, s, card, 'play')
      afterPlay(g, s, card)
      fireGlobalListeners(g, 'onAnyChampion', { side: s, subtype: card.subtype, faction: card.factionId })
      return { ok: true }
    }
    case 'curse':
      return { ok: false, reason: 'battleLog.err.cursesOnlyViaEffects' }
  }
}

/** Čempiono fazės keitimas į mažesnę: rankos korta <-> tos pačios šeimos žemesnės fazės korta iš kaladės. */
export function swapChampionPhase(g: GameState, s: Side, handUid: string, targetPhase: number): PlayResult {
  if (g.winner) return { ok: false, reason: 'battleLog.err.gameOver' }
  if (g.active !== s) return { ok: false, reason: 'battleLog.err.notYourTurn' }
  const p = P(g, s)
  const i = p.hand.findIndex((c) => c.uid === handUid)
  if (i === -1) return { ok: false, reason: 'battleLog.err.cardNotInHand' }
  const card = p.hand[i]
  const fam = card.championGroup
  const ph = card.championPhase ?? null
  if (!fam || ph == null) return { ok: false, reason: 'battleLog.err.notPhasedChampion' }
  if (targetPhase >= ph) return { ok: false, reason: 'battleLog.err.onlyLowerPhase' }
  // Žemesnės fazės kortos ieškoma KALADĖJE, o jei ten nėra — KAPINYNE.
  // Aukštesnė korta keliauja į tą pačią zoną, iš kurios paimta žemesnė (mainai vietomis).
  const di = p.deck.findIndex((c) => c.championGroup === fam && c.championPhase === targetPhase)
  if (di !== -1) {
    const [lower] = p.deck.splice(di, 1)
    p.hand.splice(i, 1)
    p.hand.push(lower)
    p.deck.push(card)
    p.deck = shuffle(p.deck)
    log(g, { t: 'champion', side: s, cardName: lower.name, key: `battleLog.championSwap.${SK(s)}`, params: { card: card.name, phase: ph, to: lower.name, toPhase: targetPhase } })
    return { ok: true }
  }
  const gi = p.discard.findIndex((c) => c.championGroup === fam && c.championPhase === targetPhase)
  if (gi === -1) return { ok: false, reason: 'battleLog.err.noFamilyPhaseCard', reasonParams: { phase: targetPhase } }
  const [lower] = p.discard.splice(gi, 1)
  p.hand.splice(i, 1)
  p.hand.push(lower)
  p.discard.push(card)
  log(g, { t: 'champion', side: s, cardName: lower.name, key: `battleLog.championSwapGrave.${SK(s)}`, params: { card: card.name, phase: ph, to: lower.name, toPhase: targetPhase } })
  return { ok: true }
}

/** Grąžina čempiono skill sąrašą (su atrakinimu pagal fazę). */
export function championSkills(ch: BoardUnit): { name: string; mappings: EffectMapping[]; unlocked: boolean; goldCost: number; icon: string | null }[] {
  const cfg = ch.card.gameplay?.championSkillConfig
  let raw = cfg?.skills
  if ((!raw || raw.length === 0) && (cfg?.mappings?.length || ch.card.mappings?.length)) {
    raw = [{ name: t('battle.game.skillDefault'), mappings: cfg?.mappings ?? ch.card.mappings ?? [] }]
  }
  return (raw ?? []).slice(0, 3).map((sk, i) => ({
    name: (sk.name ?? '').trim() || defaultChampionSkillName(ch.card.name, i) || `Skill ${i + 1}`,
    mappings: sk.mappings ?? [],
    unlocked: ch.phase >= i + 1,
    goldCost: Math.max(0, sk.goldCost ?? 0),
    icon: sk.icon || defaultChampionSkillIcon(ch.card.name, i),
  }))
}

export function useChampionAbility(g: GameState, s: Side, skillIndex = 0, opts?: { target?: TargetRef; targets?: TargetRef[] }): PlayResult {
  if (g.summonChain?.length) flushSummonChain(g)
  if (g.active !== s) return { ok: false, reason: 'battleLog.err.notYourTurn' }
  const p = P(g, s)
  const ch = p.units.find((u) => u?.isChampion)
  if (!ch) return { ok: false, reason: 'battleLog.err.noChampionOnBoard' }
  if (ch.abilityUsed) return { ok: false, reason: 'battleLog.err.skillOncePerTurn' }
  if (ch.statuses.frozen || ch.statuses.stunned) return { ok: false, reason: 'battleLog.err.championStatusBlocked', reasonParams: { status: tref(`statusEffects.${ch.statuses.frozen ? 'frozen' : 'stunned'}.name`) } }
  if (ch.statuses.silenced) return { ok: false, reason: 'battleLog.err.championSilenced' }
  const skills = championSkills(ch)
  if (skillIndex < 0 || skillIndex >= skills.length) return { ok: false, reason: 'battleLog.err.skillNotConfigured' }
  if (!skills[skillIndex].unlocked) return { ok: false, reason: 'battleLog.err.skillLocked', reasonParams: { n: skillIndex + 1 } }
  const skill = skills[skillIndex]
  // Aukso kaina (jei skill'ui nustatyta) — tikrinama PRIEŠ bet kokį būsenos keitimą
  if (skill.goldCost > 0 && p.gold < skill.goldCost) {
    return { ok: false, reason: 'battleLog.err.notEnoughGold', reasonParams: { cost: skill.goldCost, gold: p.gold } }
  }
  // Rankinio taikinio validacija PRIEŠ pažymint gebėjimą panaudotu
  // 939: gebėjimas gali turėti kelis pasirinkimus (savas ir priešo padaras) – kiekvienas taikinys turi tikti bent vienam
  {
    const refs = opts?.targets?.length ? opts.targets : (opts?.target ? [opts.target] : [])
    const sels = skill.mappings.filter((m) => mappingNeedsSelection(m))
    if (sels.length > 0 && !refs.every((r) => sels.some((m) => isLegalChosenTarget(g, s, m, r)))) return { ok: false, reason: 'battleLog.err.invalidTarget' }
    if (refs.length > Math.max(1, sels.reduce((n, m) => n + Math.max(1, m.hitCount ?? 1), 0))) return { ok: false, reason: 'battleLog.err.invalidTarget' }
  }
  ch.abilityUsed = true
  if (skill.goldCost > 0) {
    p.gold -= skill.goldCost
    log(g, { t: 'gold', side: s, value: -skill.goldCost, key: `battleLog.skillGoldCost.${SK(s)}`, params: { gold: skill.goldCost, skill: skill.name, skillRef: `${ch.card.id}:${skillIndex}` } })
  }
  g.rollContext = { kind: 'spell', actor: s, spellType: ch.card.gameplay?.spellType }
  log(g, {
    t: 'ability', side: s, cardName: ch.card.name, key: 'battleLog.championSkill', params: { card: ch.card.name, skill: skill.name, skillRef: `${ch.card.id}:${skillIndex}`, phase: ch.phase },
    skillIndex,
    src: { side: s, uid: ch.uid }, tgt: opts?.target ? { ...opts.target } : undefined,
    projectile: skill.mappings[0]?.projectile ?? projectileForCard(ch.card), sound: 'championSkill',
  })
  if (skill.mappings.length > 0) {
    for (const m of skill.mappings) {
      applyMapping(gameApi, g, s, m, { sourceName: ch.card.name, sourceUid: ch.uid, chosenTarget: opts?.target ? toResolved(opts.target) : undefined, chosenTargets: opts?.targets?.map(toResolved), depth: 0 })
      if (g.winner) break
    }
  } else {
    const e = ch.card.effect ?? { damage: ch.phase, targeted: true }
    if (e.targeted && opts?.target) applyTargetedEffect(g, s, e, opts.target, ch.card.name)
    else applyAutoEffect(g, s, e, ch.card.name)
  }
  fireTrigger(gameApi, g, s, 'onChampionSkill', 1)
  return { ok: true }
}

// ── Atakos ────────────────────────────────────────────────────────────────────

export function effectiveAtk(g: GameState, u: BoardUnit): number {
  // lauko pasyvas (admin config arba legacy parsed buffAtk)
  const owner: Side = allSeats(g).find((sd) => P(g, sd).units.some((x) => x?.uid === u.uid)) ?? 'ai'
  return Math.max(0, u.atk + fieldEngine.fieldAtkDelta(g, owner))
}

// Maks. atakų per ėjimą šiam padarui: 1 + papildomos (statinės/sąlyginės/dinaminės iš gameplay.extraAttacks).
function unitMaxAttacks(g: GameState, s: Side, u: BoardUnit): number {
  const bonus = u.bonusAttacks && u.bonusAttacks.turn === g.globalTurn ? u.bonusAttacks.n : 0   // 939: šio ėjimo priedas (Ugninė valia)
  const ea = u.card.gameplay?.extraAttacks
  if (!ea) return 1 + bonus
  const enemyUnits = enemySeats(g, s).flatMap((f) => P(g, f).units.filter((x): x is BoardUnit => !!x))
  const tauntCount = enemyUnits.filter((x) => !x.statuses.silenced && (x.card.keywords.includes('taunt') || !!x.auraKw?.includes('taunt'))).length
  let extra = ea.base ?? 0
  if ((ea.ifEnemyTaunt ?? 0) > 0 && tauntCount > 0) extra += ea.ifEnemyTaunt as number
  if ((ea.perEnemyTaunt ?? 0) > 0) extra += (ea.perEnemyTaunt as number) * tauntCount
  if ((ea.ifNoEnemyCreatures ?? 0) > 0 && enemyUnits.length === 0) extra += ea.ifNoEnemyCreatures as number
  if ((ea.ifSummonedFaction ?? 0) > 0 && ea.summonedFactionId
      && P(g, s).summonedFactionsThisTurn.includes(ea.summonedFactionId)) {
    extra += ea.ifSummonedFaction as number
  }
  if ((ea.ifEarlyTurns ?? 0) > 0 && P(g, s).turnNumber <= (ea.earlyTurnsUpTo ?? 1)) {
    extra += ea.ifEarlyTurns as number
  }
  // +N tą ėjimą, kai ŠIS padaras iškviestas (Kenji: Sprint + onSummonTurn 1 → puola 2× iškart)
  if ((ea.onSummonTurn ?? 0) > 0 && u.summonedOnTurn === g.globalTurn) {
    extra += ea.onSummonTurn as number
  }
  return 1 + bonus + Math.max(0, extra)
}

export function canUnitAttack(g: GameState, s: Side, u: BoardUnit): { ok: boolean; reason?: string; reasonParams?: Record<string, string | number> } {
  if (u.isChampion) return { ok: false, reason: 'battleLog.err.championCannotAttack' }
  const limit = fieldEngine.attackLimit(g, s)
  if (P(g, s).attacksThisTurn >= limit) return { ok: false, reason: 'battleLog.err.fieldAttackLimit', reasonParams: { max: limit } }
  if (u.attacksUsed >= unitMaxAttacks(g, s, u)) return { ok: false, reason: 'battleLog.err.alreadyAttacked' }
  if (u.statuses.frozen) return { ok: false, reason: 'battleLog.err.unitFrozen' }
  if (u.statuses.stunned) return { ok: false, reason: 'battleLog.err.unitStunned' }
  if (u.auraCantAttack) return { ok: false, reason: 'battleLog.err.auraBlocksAttack' }
  if (u.summonedOnTurn === g.globalTurn && !(!u.statuses.silenced && (u.card.keywords.includes('sprint') || !!u.auraKw?.includes('sprint'))))
    return { ok: false, reason: 'battleLog.err.summoningSickness' }
  if (effectiveAtk(g, u) <= 0) return { ok: false, reason: 'battleLog.err.zeroAtk' }
  return { ok: true }
}

/** Ar atakos apribojimas leidžia šį taikinį. */
function attackTargetAllowed(g: GameState, r: AttackRestriction, t: TargetRef): boolean {
  switch (r) {
    case 'unitsOnly': return t.kind === 'unit'
    case 'championsOnly': {
      if (t.kind !== 'unit') return false
      const u = P(g, t.side).units.find((x) => x?.uid === t.uid)
      return !!u?.isChampion
    }
    case 'noPlayer': return t.kind !== 'player'
    case 'playerOnly': return t.kind === 'player'
    case 'artifactsOnly': return t.kind === 'artifact'
    default: return true
  }
}

/** Teisėti atakos taikiniai (Pasišaipymas + Sėlinimas + padaro atakos apribojimas). */
export function legalTargets(g: GameState, attackerSide: Side, attacker?: BoardUnit): TargetRef[] {
  const foes = enemySeats(g, attackerSide)  // 1v1: [other]; 2v2: abu priešų seat'ai
  const restriction = attacker?.card.gameplay?.attackRestriction
  // Pasišaipymą galima ignoruoti dėl pačios kortos savybės ARBA dėl auros (auraIgnoreTaunt)
  const ignoreTaunt = !!attacker?.card.gameplay?.ignoreTaunt || !!attacker?.auraIgnoreTaunt
  // 939 (Kontrpuolimas): papildoma ataka galima tik į padarus
  const bonus = attacker?.bonusAttacks
  const bonusOnly = !!attacker && !!bonus && bonus.unitsOnly && bonus.turn === g.globalTurn && attacker.attacksUsed >= unitMaxAttacks(g, attackerSide, attacker) - bonus.n
  const apply = (list0: TargetRef[]) => {
    const list = bonusOnly ? list0.filter((t) => t.kind === 'unit' && !P(g, t.side).units.find((x) => x?.uid === t.uid)?.isChampion) : list0
    return restriction ? list.filter((t) => attackTargetAllowed(g, restriction, t)) : list
  }
  // Pasišaipymas: jei BET KURIS priešų seat'as turi taunt – privaloma pulti taunt
  const taunts: TargetRef[] = []
  for (const foe of foes) for (const u of P(g, foe).units) if (u && !u.statuses.silenced && (u.card.keywords.includes('taunt') || !!u.auraKw?.includes('taunt')) && !u.stealth) taunts.push({ kind: 'unit', side: foe, uid: u.uid })
  if (!ignoreTaunt && taunts.length > 0) return apply(taunts)
  const out: TargetRef[] = []
  for (const foe of foes) {
    for (const u of P(g, foe).units) if (u && !u.stealth) out.push({ kind: 'unit', side: foe, uid: u.uid })
    for (const a of P(g, foe).artifacts) if (a) out.push({ kind: 'artifact', side: foe, uid: a.uid })
  }
  // Lauko pasyvas: žaidėjo pulti negalima, kol jis turi bent vieną padarą
  const defSide = foes[0] ?? other(attackerSide)
  const foeHasUnits = foes.some((fs) => P(g, fs).units.some(Boolean))
  if (!(fieldEngine.unitsGuardPlayer(g, defSide) && foeHasUnits)) {
    out.push({ kind: 'player', side: defSide })  // priešų komandos HP
  }
  return apply(out)
}

function maybeTriggerReaction(g: GameState, defender: Side, attacker: BoardUnit, attackerSide: Side) {
  const dp = P(g, defender)
  // naujausia padėta reakcija suveikia pirma
  for (let i = dp.reactions.length - 1; i >= 0; i--) {
    const r = dp.reactions[i]
    if (!r) continue
    // Mapping-pagrįstos reakcijos suveikia per globalius trigerius (fireGlobalListeners),
    // todėl jų čia (legacy ataka) nešauname – kad nedubliuotųsi.
    if ((r.card.mappings ?? []).length > 0) continue
    dp.reactions[i] = null
    dp.discard.push(r.card)
    log(g, { t: 'reactionTrigger', side: defender, cardName: r.card.name, key: `battleLog.reactionBeforeAttack.${SK(defender)}`, params: { card: r.card.name } })
    const e = r.card.effect
    reactionFxDepth++
    try {
      if (e?.damage) dealToUnit(g, attacker, attackerSide, e.damage, defender)
      else if (e) applyAutoEffect(g, defender, e, r.card.name)
      else dealToUnit(g, attacker, attackerSide, 1, defender)
    } finally { reactionFxDepth-- }
    return
  }
}

/** 939: ataka nutrūko prieš smūgį. */
function expireAttack(g: GameState) { combatAttacker = null; checkWin(g) }

export function attack(g: GameState, s: Side, attackerUid: string, target: TargetRef): PlayResult {
  if (g.summonChain?.length) flushSummonChain(g)
  if (g.winner) return { ok: false, reason: 'battleLog.err.gameOver' }
  g.rollContext = null
  if (g.active !== s) return { ok: false, reason: 'battleLog.err.notYourTurn' }
  const p = P(g, s)
  const u = p.units.find((x) => x?.uid === attackerUid)
  if (!u) return { ok: false, reason: 'battleLog.err.unitNotOnBoard' }
  const can = canUnitAttack(g, s, u)
  if (!can.ok) return { ok: false, reason: can.reason ?? '', reasonParams: can.reasonParams }
  const legal = legalTargets(g, s, u)
  const isLegal = legal.some((t) =>
    t.kind === target.kind && t.side === target.side && ('uid' in t ? t.uid === (target as { uid?: string }).uid : true))
  if (!isLegal) {
    // Pasišaipymas: grąžinam ir konkrečius padarus, kurie verčia rinktis kitą
    // taikinį — UI juos paryškina (fazė 8: mechanika paaiškina save vaizdu).
    const ignoreTaunt = !!u.card.gameplay?.ignoreTaunt || !!u.auraIgnoreTaunt
    const blockers: { side: Side; uid: string }[] = []
    if (!ignoreTaunt) {
      for (const foe of enemySeats(g, s)) {
        for (const x of P(g, foe).units) {
          if (x && !x.statuses.silenced && (x.card.keywords.includes('taunt') || !!x.auraKw?.includes('taunt')) && !x.stealth) {
            blockers.push({ side: foe, uid: x.uid })
          }
        }
      }
    }
    return blockers.length > 0
      ? { ok: false, reason: 'battleLog.err.tauntMustAttack', reasonRefs: blockers }
      : { ok: false, reason: 'battleLog.err.tauntMustAttack' }
  }

  u.attacksUsed += 1
  p.attacksThisTurn += 1
  g.rollContext = { kind: 'attack', actor: s, attackerUid: u.uid, poisonedSides: { you: false, ai: false }, blessedSides: { you: false, ai: false } }
  if (g.rollContext.poisonedSides) g.rollContext.poisonedSides[s] = !!u.statuses.poisoned
  if (g.rollContext.blessedSides) g.rollContext.blessedSides[s] = !!u.statuses.blessed
  if (u.statuses.blessed) { delete u.statuses.blessed; log(g, { t: 'status', side: s, cardName: u.card.name, statusEvt: 'destroy', statusId: 'blessed', src: { side: s, uid: u.uid }, key: 'battleLog.blessedUsed', params: { card: u.card.name } }) }
  // Atakos pasyvai (762). Nutildytam padarui negalioja.
  const atkGp = u.statuses.silenced ? undefined : u.card.gameplay
  if (atkGp?.attackKeepsStealth) {
    // „Puldamas visada turi Sėlinimą“: nepraranda, o jei neturėjo – įgyja.
    if (!u.stealth) { u.stealth = true; log(g, { t: 'buff', side: s, cardName: u.card.name, statusEvt: 'apply', statusId: 'stealth', src: { side: s, uid: u.uid }, key: 'battleLog.keywordGained', params: { card: u.card.name, keyword: tref('statusEffects.stealth.name') } }) }
  } else if (u.stealth) { u.stealth = false; log(g, { t: 'status', side: s, cardName: u.card.name, statusEvt: 'remove', statusId: 'stealth', src: { side: s, uid: u.uid }, key: 'battleLog.stealthEnd', params: { card: u.card.name } }) }
  if (atkGp?.attackWithShield && !u.shield) {
    // „Puldamas visada turi Magišką skydą“: skydas uždedamas prieš smūgį ir sugeria atgalinę žalą.
    u.shield = true
    log(g, { t: 'buff', side: s, cardName: u.card.name, statusEvt: 'apply', statusId: 'shield', src: { side: s, uid: u.uid }, key: 'battleLog.keywordGained', params: { card: u.card.name, keyword: tref('statusEffects.shield.name') } })
  }
  const foe: Side = ('side' in target) ? target.side : other(s)  // 2v2: gynėjas pagal taikinio seat'ą
  // onAttack mapping'ai (puolančiojo). useAttackTarget → efektas taikomas į atakuotą taikinį.
  // VYKDOMI PRIEŠ apskaičiuojant ATK, kad boost'ai (pvz. buffAttack su 'thisAttack') galiotų šiai atakai.
  // 939: ką puolam – žaidėją ar padarą (čempionas ir artefaktas – ne padaras)
  const attackedKind: 'player' | 'unit' | 'other' = target.kind === 'player' ? 'player'
    : target.kind === 'unit' && !P(g, foe).units.find((x) => x?.uid === target.uid)?.isChampion ? 'unit' : 'other'
  pendingAttackMod = null; combatAttackPending = u.uid
  for (const m of (u.card.mappings ?? [])) {
    if (m.attackOn && m.attackOn !== attackedKind) continue
    if (m.trigger !== 'onAttack' || u.statuses.silenced) continue   // Nutildytas puolėjas savo onAttack efektų nevykdo (754)
    const ct = m.useAttackTarget ? toResolved(target) : undefined
    applyMapping(gameApi, g, s, m, { sourceName: u.card.name, sourceUid: u.uid, chosenTarget: ct, combatTarget: toResolved(target), depth: 1, allMappings: u.card.mappings ?? [] })
    if (g.winner) break
  }
  fireGlobalListeners(g, 'onAnyAttack', { side: s, subtype: u.card.subtype, faction: u.card.factionId, srcRef: { kind: 'unit', side: s, uid: u.uid }, srcName: u.card.name, attack: { kind: attackedKind, uid: target.kind === 'unit' ? target.uid : undefined } })
  combatAttackPending = null   // po reakcijų – jos irgi gali keisti šios atakos žalą (Gynybinė aura)
  if (g.winner || !p.units.some((x) => x?.uid === u.uid)) { pendingAttackMod = null; expireAttack(g); return { ok: true } }   // reakcija sunaikino / grąžino puolėją
  // 851: šios atakos žalos daugiklis (Rizikūnas Zoics'as: žalia ×2; raudona ×0,5, o likusią dalį gauna pats).
  // Dalijant taikiniui tenka didesnė pusė (apvalinama į viršų), puolėjui – likutis.
  // 939 (Sprogmenų dėžutė): ataka į žaidėją – dviguba, po jos padaras sunaikinamas
  const dynamite = attackedKind === 'player' && ownAuras(g, s).some((a) => a.auraPlayerAttackDoubleDoom)
  const atkBase = effectiveAtk(g, u) * (dynamite ? 2 : 1)
  const atkMod = pendingAttackMod && (pendingAttackMod as { uid: string }).uid === u.uid ? (pendingAttackMod as { uid: string; mult: number; split: boolean }) : null
  pendingAttackMod = null
  const atk = atkMod ? Math.max(0, Math.ceil(atkBase * atkMod.mult)) : atkBase
  const atkSelfShare = atkMod?.split ? Math.max(0, atkBase - atk) : 0
  // „Tik šios atakos metu" buff'ų nuėmimas – kviečiama prie kiekvieno atakos pabaigos taško.
  const clearThisAttack = () => { combatAttacker = null; const uu = p.units.find((x) => x?.uid === u.uid); if (uu) expireThisAttackBuffs(g, s, uu) }
  combatAttacker = { side: s, uid: u.uid }

  // Gynėjo reakcija (jei turi) – „paskutinis aktyvavęsis sprendžiamas pirmas"
  maybeTriggerReaction(g, foe, u, s)
  if (!p.units.some((x) => x?.uid === u.uid)) { clearThisAttack(); return { ok: true } } // žuvo nuo reakcijos

  if (target.kind === 'unit') {
    const def = P(g, foe).units.find((x) => x?.uid === target.uid)
    if (!def) { log(g, { t: 'blocked', side: s, key: 'battleLog.targetInvalid' }); clearThisAttack(); return { ok: true } }
    const defHadTaunt = def.card.keywords.includes('taunt') || !!def.auraKw?.includes('taunt')
    const defHadShield = !!def.shield
    log(g, { t: 'attack', side: s, cardName: u.card.name, key: 'battleLog.attackUnit', params: { card: u.card.name, atk, target: def.card.name }, src: { side: s, uid: u.uid }, tgt: { kind: 'unit', side: foe, uid: def.uid }, sound: 'attack' })
    // onAttacked mapping'ai (gynėjo). useAttackTarget → efektas taikomas į atakuotoją.
    if (!def.statuses.silenced) {
      const attackerRef = toResolved({ kind: 'unit', side: s, uid: u.uid })
      for (const m of (def.card.mappings ?? [])) {
        if (m.trigger !== 'onAttacked') continue
        const ct = m.useAttackTarget ? attackerRef : undefined
        applyMapping(gameApi, g, foe, m, { sourceName: def.card.name, sourceUid: def.uid, chosenTarget: ct, combatTarget: attackerRef, depth: 1, allMappings: def.card.mappings ?? [] })
        if (g.winner) break
      }
      if (!p.units.some((x) => x?.uid === u.uid)) { clearThisAttack(); return { ok: true } }
    }
    if (g.rollContext?.kind === 'attack' && g.rollContext.poisonedSides) g.rollContext.poisonedSides[foe] = !!def.statuses.poisoned
    const defAtk = (def.isChampion ? 0 : effectiveAtk(g, def)) + (def.guardAtk?.atk ?? 0)
    // Sušaldytas nedaro atgalinės žalos; „negauna atgalinės žalos“ pasyvas (762) – taip pat.
    const defRetaliates = !def.statuses.frozen && defAtk > 0 && !atkGp?.noRetaliationDamage && !(u.bonusAttacks?.noRetaliation && u.bonusAttacks.turn === g.globalTurn)
    // Fazė 8: kodėl gynėjas neatsikirto? Anksčiau tai vykdavo TYLIAI ir atrodė
    // kaip klaida („kodėl aš negavau žalos atgal?"). Dabar tai matomas įvykis:
    // eina per tą patį statusEvt srautą, tad PvP svečias atkuria identiškai.
    const frozenBlockedRetaliation = !!def.statuses.frozen && defAtk > 0
    // abu žalą daro vienu metu: puolančiojo žala gynėjui
    let dmgToDef = 0
    let dmgToAtk = 0
    if (def.shield) {
      def.shield = false
      log(g, { t: 'damage', side: foe, cardName: def.card.name, value: 0, statusEvt: 'destroy', statusId: 'shield', src: { side: foe, uid: def.uid }, key: 'battleLog.shieldNullify', params: { card: def.card.name } })
    } else {
      const rolled = rollDamage(g, s, atk, ctxBias(g, s))
      zmkGate(g, s, { kind: 'unit', side: foe, uid: def.uid }, rolled)
      const dmg = mitigateCombatDamage(g, foe, def, rolled)
      dmgToDef = dmg
      def.hp -= dmg
      log(g, { t: 'damage', side: foe, cardName: def.card.name, value: dmg, severity: resolveSeverity(dmg, def.maxHp, def.hp <= 0), viaScene: vs(), key: 'battleLog.unitDamage', params: { card: def.card.name, dmg, hp: Math.max(0, def.hp), maxHp: def.maxHp } })
    }
    if (frozenBlockedRetaliation) {
      log(g, {
        t: 'status', side: foe, cardName: def.card.name,
        status: 'frozen', statusEvt: 'trigger', statusId: 'frozen',
        src: { side: foe, uid: def.uid },
        key: 'battleLog.frozenNoRetaliate', params: { card: def.card.name },
      })
    }
    // atgalinė žala puolančiajam
    if (defRetaliates) {
      if (u.shield) {
        u.shield = false
        log(g, { t: 'damage', side: s, cardName: u.card.name, value: 0, statusEvt: 'destroy', statusId: 'shield', src: { side: s, uid: u.uid }, key: 'battleLog.shieldNullifyBack', params: { card: u.card.name } })
      } else {
        const backRolled = rollDamage(g, foe, defAtk, ctxBias(g, foe))
        zmkGate(g, foe, { kind: 'unit', side: s, uid: u.uid }, backRolled)
        const back = mitigateCombatDamage(g, s, u, backRolled)
        dmgToAtk = back
        u.hp -= back
        log(g, { t: 'damage', side: s, cardName: u.card.name, value: back, severity: resolveSeverity(back, u.maxHp, u.hp <= 0), viaScene: vs(), key: 'battleLog.counterDamage', params: { card: u.card.name, dmg: back, hp: Math.max(0, u.hp), maxHp: u.maxHp } })
      }
    }
    // Po kovos žalos — tie patys „gavo žalos" padariniai kaip dealToUnit (754):
    // priešo žalos vampyrizmas ir onAnyDamage klausytojai (reakcijos / trigeriai).
    if (dmgToDef > 0) {
      applyEnemyDamageLeech(g, foe, dmgToDef)
      fireGlobalListeners(g, 'onAnyDamage', { side: foe, srcRef: { kind: 'unit', side: foe, uid: def.uid }, srcName: def.card.name, hitUid: def.uid })
    }
    if (dmgToAtk > 0 && !g.winner) {
      applyEnemyDamageLeech(g, s, dmgToAtk)
      fireGlobalListeners(g, 'onAnyDamage', { side: s, srcRef: { kind: 'unit', side: s, uid: u.uid }, srcName: u.card.name, hitUid: u.uid })
    }
    const defKilled = def.hp <= 0
    const gkc = g as unknown as { __killCredit?: KillCreditT }
    if (def.hp <= 0) { gkc.__killCredit = { side: s, uid: u.uid, name: u.card.name, mappings: u.card.mappings ?? [], depth: 0 }; killUnit(g, foe, def); gkc.__killCredit = undefined }
    if (u.hp <= 0) { gkc.__killCredit = { side: foe, uid: def.uid, name: def.card.name, mappings: def.card.mappings ?? [], depth: 0 }; killUnit(g, s, u); gkc.__killCredit = undefined }
    // Antros atakos aura: puolantysis sunaikino padarą ir pats išliko.
    if (defKilled && !def.isChampion && u.hp > 0 && p.units.some((x) => x?.uid === u.uid)) {
      grantSecondAttackIfAura(g, s, u, { taunt: defHadTaunt, shield: defHadShield })
    } else if (defHadShield && u.hp > 0 && p.units.some((x) => x?.uid === u.uid)) {
      // Skydas sugėrė smūgį – „gali pulti MAGSHIELD turinčius 2 kartus" pasyvas
      grantSecondAttackVsShield(g, s, u)
    }
    // „Pasitraukia su X HP" ir Įsiūtis — ir po kovos žalos (anksčiau tik po burtų/efektų žalos).
    for (const [sd, x, d] of [[foe, def, dmgToDef], [s, u, dmgToAtk]] as [Side, BoardUnit, number][]) {
      if (d <= 0 || g.winner) continue
      const alive = P(g, sd).units.find((y) => y?.uid === x.uid)
      if (!alive || alive.hp <= 0) continue
      const retreat = alive.card.gameplay?.retreatAtHp ?? 0
      if (retreat > 0 && alive.hp <= retreat) {
        log(g, { t: 'returnHand', side: sd, cardName: alive.card.name, value: alive.hp,
          key: `battleLog.retreatToHand.${SK(sd)}`, params: { card: alive.card.name, hp: alive.hp },
          src: { side: sd, uid: alive.uid } })
        returnUnitToHandPrim(g, sd, alive)
        recomputeAuras(g)
      } else if ((alive.card.gameplay?.passiveAura?.enrageAttack ?? 0) > 0) recomputeAuras(g)
    }
    // onHpOne — kovos žala paliko lygiai 1 HP (gynėjui ir/ar puolėjui)
    if (!defKilled) { const dAlive = P(g, foe).units.find((x) => x?.uid === def.uid); if (dAlive) fireHpOneTrigger(g, foe, dAlive) }
    { const uAlive = p.units.find((x) => x?.uid === u.uid); if (uAlive) fireHpOneTrigger(g, s, uAlive) }
  } else if (target.kind === 'artifact') {
    const a = P(g, foe).artifacts.find((x) => x?.uid === target.uid)
    if (!a) { clearThisAttack(); return { ok: true } }
    log(g, { t: 'attack', side: s, cardName: u.card.name, key: 'battleLog.attackArtifact', params: { card: u.card.name, target: a.card.name }, src: { side: s, uid: u.uid }, tgt: { kind: 'artifact', side: foe, uid: a.uid }, sound: 'attack' })
    dealToArtifact(g, a, foe, atk, s)
  } else {
    log(g, { t: 'attack', side: s, cardName: u.card.name, key: `battleLog.attackPlayer.${SK(foe)}`, params: { card: u.card.name }, src: { side: s, uid: u.uid }, tgt: { kind: 'player', side: foe }, sound: 'attack' })
    // Apnuodytas puolėjas: nepalankumą duoda ctxBias (rollContext.poisonedSides) — bendras kelias (754)
    dealToPlayer(g, foe, atk, s)
    if (dynamite && !g.winner) {
      const du = p.units.find((x) => x?.uid === u.uid)
      if (du) { log(g, { t: 'death', side: s, cardName: du.card.name, key: 'battleLog.dynamiteDeath', params: { card: du.card.name }, src: { side: s, uid: du.uid } }); killUnit(g, s, du) }
    }
  }
  // 851: „pusę žalos gauna pats“ – po smūgio (ir atgalinės žalos), be ŽMK; Magiškas skydas ją sugeria.
  if (atkSelfShare > 0 && !g.winner) {
    const uSelf = p.units.find((x) => x?.uid === u.uid)
    if (uSelf && uSelf.hp > 0) {
      if (uSelf.shield) {
        uSelf.shield = false
        log(g, { t: 'damage', side: s, cardName: uSelf.card.name, value: 0, statusEvt: 'destroy', statusId: 'shield', src: { side: s, uid: uSelf.uid }, key: 'battleLog.shieldNullifyNoZmk', params: { card: uSelf.card.name } })
      } else {
        uSelf.hp -= atkSelfShare
        log(g, { t: 'damage', side: s, cardName: uSelf.card.name, value: atkSelfShare, severity: resolveSeverity(atkSelfShare, uSelf.maxHp, uSelf.hp <= 0), viaScene: vs(), key: 'battleLog.attackSplitSelf', params: { card: uSelf.card.name, dmg: atkSelfShare, hp: Math.max(0, uSelf.hp), maxHp: uSelf.maxHp } })
        fireGlobalListeners(g, 'onAnyDamage', { side: s, srcRef: { kind: 'unit', side: s, uid: uSelf.uid }, srcName: uSelf.card.name, hitUid: uSelf.uid })
        const uNow = p.units.find((x) => x?.uid === u.uid)
        if (uNow && uNow.hp <= 0) killUnit(g, s, uNow)
        else if (uNow) { fireHpOneTrigger(g, s, uNow); if ((uNow.card.gameplay?.passiveAura?.enrageAttack ?? 0) > 0) recomputeAuras(g) }
      }
    }
  }
  clearThisAttack()
  // onAfterAttack mapping'ai (puolančiojo) — PO visos atakos raidos (kovos žala,
  // atgalinė žala, žūtys, antros atakos aura), TIK jei puolėjas išgyveno.
  // useAttackTarget → efektas taikomas į atakuotą taikinį (jei jis dar egzistuoja).
  {
    const uEnd = p.units.find((x) => x?.uid === u.uid)
    if (uEnd && !uEnd.statuses.silenced && !g.winner) {
      for (const m of (uEnd.card.mappings ?? [])) {
        if (m.trigger !== 'onAfterAttack') continue
        if (m.attackOn && m.attackOn !== attackedKind) continue
        const ct = m.useAttackTarget ? toResolved(target) : undefined
        applyMapping(gameApi, g, s, m, { sourceName: uEnd.card.name, sourceUid: uEnd.uid, chosenTarget: ct, combatTarget: toResolved(target), depth: 1, allMappings: uEnd.card.mappings ?? [] })
        if (g.winner) break
      }
    }
  }
  checkWin(g)
  return { ok: true }
}

// ── Klonavimas (UI immutability) ──────────────────────────────────────────────

export function cloneState(g: GameState): GameState {
  return JSON.parse(JSON.stringify(g)) as GameState
}

// ── PvP tinklas: perspektyvos apvertimas + struktūruoti veiksmai ─────────────
/** Apverčia būseną svečio perspektyvai (jo padarai = 'you', host'o = 'ai'). */
export function swapPerspective(g: GameState): GameState {
  const c = cloneState(g)
  const tmp = c.you; c.you = c.ai; c.ai = tmp
  c.you.side = 'you'; c.ai.side = 'ai'
  c.active = other(c.active)
  if (c.winner) c.winner = other(c.winner)
  if (c.field) c.field.owner = other(c.field.owner)
  // KRITINIS (QA 2026-08-16 #1): log tekstas generuojamas iš e.key, kuriame
  // pusė UŽKEPTA sufiksu (battleLog.draw.you / .ai) dar host'o pusėje. Vien
  // e.side apvertimo nepakanka – svečias matydavo host'o veiksmus kaip „Tu".
  // Apverčiam ir key sufiksus bei battleLog nuorodas params'uose ($t:...you/ai).
  const swapKeySide = (k: string): string =>
    k.endsWith('.you') ? k.slice(0, -4) + '.ai' : k.endsWith('.ai') ? k.slice(0, -3) + '.you' : k
  for (const e of c.log) {
    e.side = other(e.side)
    if (e.src) e.src.side = other(e.src.side)
    if (e.tgt && e.tgt.side) e.tgt.side = other(e.tgt.side)
    if (e.key) e.key = swapKeySide(e.key)
    if (e.params) {
      for (const pk of Object.keys(e.params)) {
        const v = e.params[pk]
        if (typeof v === 'string' && v.startsWith('$t:battleLog.')) e.params[pk] = '$t:' + swapKeySide(v.slice(3))
      }
    }
  }
  if (c.pendingPeek) { c.pendingPeek.caster = other(c.pendingPeek.caster); c.pendingPeek.victim = other(c.pendingPeek.victim) }
  if (c.pendingReveal) { c.pendingReveal.whoseDeck = other(c.pendingReveal.whoseDeck); if (c.pendingReveal.caster) c.pendingReveal.caster = other(c.pendingReveal.caster) }
  if (c.pendingArrange) { c.pendingArrange.caster = other(c.pendingArrange.caster); c.pendingArrange.victim = other(c.pendingArrange.victim) }
  if (c.pendingSummon) { c.pendingSummon.caster = other(c.pendingSummon.caster); c.pendingSummon.options.forEach((o) => { if (o.side) o.side = other(o.side) }) }
  if (c.pendingChoice) { c.pendingChoice.caster = other(c.pendingChoice.caster); if (c.pendingChoice.chooser) c.pendingChoice.chooser = other(c.pendingChoice.chooser) }
  if (c.pendingCopy) { c.pendingCopy.caster = other(c.pendingCopy.caster); c.pendingCopy.options.forEach((o) => { o.side = other(o.side) }) }
  if (c.pendingReturn) c.pendingReturn.side = other(c.pendingReturn.side)
  if (c.pendingBattlecry) c.pendingBattlecry.side = other(c.pendingBattlecry.side)
  if (c.pendingMulligan) c.pendingMulligan = { ...c.pendingMulligan, you: c.pendingMulligan.ai, ai: c.pendingMulligan.you }
  if (c.pendingLastwish) c.pendingLastwish.side = other(c.pendingLastwish.side)
  if (c.pendingResurrect) c.pendingResurrect.forEach((r) => { r.side = other(r.side) })
  if (c.lastMill) c.lastMill.side = other(c.lastMill.side)
  if (c.summonChain) c.summonChain.forEach((f) => { f.side = other(f.side) })
  if (c.reactionGates) c.reactionGates.forEach((rg) => {
    rg.side = other(rg.side)
    if (rg.target) rg.target = { ...rg.target, side: other(rg.target.side) } as TargetRef
    if (rg.targets) rg.targets = rg.targets.map((t) => ({ ...t, side: other(t.side) }) as TargetRef)
    if (rg.draws) rg.draws = rg.draws.map((d) => ({ ...d, side: other(d.side), target: { ...d.target, side: other(d.target.side) } as TargetRef }))
  })
  // takeControl: perimtų padarų „kam grąžinti" pusė irgi apverčiama
  for (const p of [c.you, c.ai]) for (const u of p.units) { if (u?.control) u.control.from = other(u.control.from) }
  return c
}

/** Lauko pasyvo pendingReturn sprendimas: grąžina pasirinktą padarą (bet kurios pusės)
 *  jo savininkui į ranką. */
export function resolveReturnUnit(g: GameState, uid: string): { ok: boolean; reason?: string } {
  const pr = g.pendingReturn
  if (!pr) return { ok: false, reason: 'battleLog.err.noPendingReturn' }
  for (const sd of allSeats(g)) {
    const u = P(g, sd).units.find((x) => x?.uid === uid)
    if (u) {
      g.pendingReturn = null
      returnUnitToHandPrim(g, sd, u)
      recomputeAuras(g)
      return { ok: true }
    }
  }
  return { ok: false, reason: 'battleLog.err.unitNotFound' }
}

export type NetAction =
  | { t: 'play'; actor: Side; uid: string; target?: TargetRef; targets?: TargetRef[]; sacrificeUid?: string; tributeHandUid?: string; tributeHandUids?: string[]; slot?: number }
  | { t: 'attack'; actor: Side; uid: string; target: TargetRef }
  | { t: 'discardForGold'; actor: Side; uid: string }
  | { t: 'mulligan'; actor: Side; uids: string[] }
  | { t: 'champ'; actor: Side; skillIndex: number; target?: TargetRef; targets?: TargetRef[] }
  | { t: 'endTurn'; actor: Side }
  | { t: 'resolveSummon'; uids: string[] }
  | { t: 'resolvePeek'; uids: string[] }
  | { t: 'resolveArrange'; uids: string[] }
  | { t: 'resolveChoice'; index: number }
  | { t: 'resolveCopy'; uid: string }
  | { t: 'resolveReturn'; uid: string }
  | { t: 'resolveBattlecry'; target: TargetRef }
  | { t: 'resolveLastwish'; targets: TargetRef[] }
  | { t: 'swapChampPhase'; actor: Side; uid: string; phase: number }
  | { t: 'clearReveal' }
  /** Vienas nuoseklios Kovos šūksnio iškvietimų grandinės žingsnis (UI tick'as po 700 ms). */
  | { t: 'advanceSummon' }

/** Pritaiko struktūruotą veiksmą (host'o autoritetinei būsenai). */
export function applyNetAction(g: GameState, a: NetAction): { ok: boolean; reason?: string } {
  switch (a.t) {
    case 'play': return playCard(g, a.actor, a.uid, { target: a.target, targets: a.targets, sacrificeUid: a.sacrificeUid, tributeHandUid: a.tributeHandUid, tributeHandUids: a.tributeHandUids, slot: a.slot })
    case 'attack': return attack(g, a.actor, a.uid, a.target)
    case 'discardForGold': return discardForGold(g, a.actor, a.uid)
    case 'mulligan': return resolveMulligan(g, a.actor, a.uids)
    case 'champ': return useChampionAbility(g, a.actor, a.skillIndex, { target: a.target, targets: a.targets })
    case 'endTurn': {
      // Ėjimą baigti gali tik AKTYVI pusė (756) – anksčiau `actor` nebuvo tikrinamas.
      if (a.actor !== g.active) return { ok: false, reason: 'battleLog.err.notYourTurn' }
      endTurn(g); if (!g.winner) beginTurn(g); return { ok: true }
    }
    case 'resolveSummon': return resolveSummonChoice(g, a.uids)
    case 'resolvePeek': return resolvePeekDiscard(g, a.uids)
    case 'resolveArrange': return resolvePendingArrange(g, a.uids)
    case 'resolveChoice': return resolveChoice(g, a.index)
    case 'resolveCopy': return resolveCopyEffect(g, a.uid)
    case 'resolveReturn': return resolveReturnUnit(g, a.uid)
    case 'resolveBattlecry': return resolvePendingBattlecry(g, a.target)
    case 'resolveLastwish': return resolvePendingLastwish(g, a.targets)
    case 'swapChampPhase': return swapChampionPhase(g, a.actor, a.uid, a.phase)
    case 'clearReveal': g.pendingReveal = null; return { ok: true }
    case 'advanceSummon': return advanceSummonChain(g)
  }
}

/** Apverčia veiksmo puses (svečio 'you'-koordinatės -> host'o koordinatės). */
export function swapAction(a: NetAction): NetAction {
  const sw = <T extends TargetRef | undefined>(t: T): T =>
    (t ? ({ ...t, side: other(t.side) } as T) : t)
  switch (a.t) {
    case 'play': return { ...a, actor: other(a.actor), target: sw(a.target), targets: a.targets?.map(sw) }
    case 'attack': return { ...a, actor: other(a.actor), target: sw(a.target) }
    case 'discardForGold': return { ...a, actor: other(a.actor) }
    case 'champ': return { ...a, actor: other(a.actor), target: sw(a.target), targets: a.targets?.map(sw) }
    case 'endTurn': return { ...a, actor: other(a.actor) }
    case 'swapChampPhase': return { ...a, actor: other(a.actor) }
    case 'mulligan': return { ...a, actor: other(a.actor) }
    case 'resolveLastwish': return { ...a, targets: a.targets.map((x) => sw(x)) }
    case 'resolveBattlecry': return { ...a, target: sw(a.target) }
    default: return a
  }
}
