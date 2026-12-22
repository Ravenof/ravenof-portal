// ════════════════════════════════════════════════════════════════════════════
// TUTORIAL V4 — „Naktis prieš Varngradą": skyriai (Prologas + 1 skyrius).
// Planas: `claude/tutorial-v4-planas.md`, scenarijus: `claude/tutorial-v4-scenarijus.md`.
//
// Taisyklės:
//   • Kiekvienas žingsnis: PARODYK (zoom + highlight + label) → PASAKYK (replika)
//     → PADARYK (allow) → PATVIRTINK. Ne daugiau kaip 2 „Toliau" iš eilės.
//   • Veiksmo žingsnis VISADA turi `objective` – replika po perskaitymo dingsta,
//     o tikslas lieka viršuje.
//   • Tik aktyvios kolekcijos kortos (patikrinta gyvoje DB 2026-12-17).
//   • Balsai – voManifest.ts; eilutė be įrašo laukia pagal teksto ilgį.
// ════════════════════════════════════════════════════════════════════════════

import type { LessonSeed, Dialogue, LessonStep, HighlightTarget } from '@/lib/tutorial2/lessonTypes'
import { LINES, tr, type V4LineId } from './lines'

const KORVAS = tr('Senasis Korvas', 'Old Korvas')
/** Mokytojas = žaidėjo avataras Korvas: tas pats veidas, vardas ir balsas (2026-12-22). */
const KORVAS_FACE = '/avatars/v2/korvas/face-neutral.webp'

/** Korvo replika. */
const K = (id: V4LineId): Dialogue => ({ id, speaker: 'guide', name: KORVAS, text: LINES[id].lt, portrait: KORVAS_FACE })
/** Pasakotojo eilutė (skyriaus įžangos komikso metu). */
const NARR = tr('Naktis prieš Varngradą', 'The Night Road')
const N = (id: V4LineId): Dialogue => ({ id, speaker: 'narrator', name: NARR, text: LINES[id].lt })
/** Priešo replika. Kalba NE korta, o priešininko žaidėjo AVATARAS (tas pats, kuris stovi kitoje
 *  stalo pusėje ir kurį žaidėjas puola) – vardas ir veidas iš avataro rinkinio. */
const enemy = (name: string, slug: string) => (id: V4LineId): Dialogue =>
  ({ id, speaker: 'enemy', name, text: LINES[id].lt, portrait: `/avatars/v2/${slug}/face-neutral.webp` })

const anchor = (a: Extract<HighlightTarget, { kind: 'anchor' }>['anchor']): HighlightTarget => ({ kind: 'anchor', anchor: a })
const hand = (cardName: string): HighlightTarget => ({ kind: 'handCard', cardName })
const mine = (cardName: string): HighlightTarget => ({ kind: 'unit', side: 'you', cardName })
const foe = (cardName: string): HighlightTarget => ({ kind: 'unit', side: 'ai', cardName })

/** „Parodyk zoną": zoom + žiedas + pulsas + etiketė. */
const show = (t: HighlightTarget, label?: string): Partial<LessonStep> =>
  ({ highlight: [t], arrowTo: t, arrowStyle: 'pulse', zoom: t, ...(label ? { label } : {}) })
/** „Tempk iš → į". */
const drag = (from: HighlightTarget, to: HighlightTarget): Partial<LessonStep> =>
  ({ highlight: [from, to], arrowFrom: from, arrowTo: to, arrowStyle: 'drag-path' })

const OBJ_END = tr('Užbaik ėjimą', 'End your turn')
const HINT_END = tr('Spausk paryškintą „Baigti ėjimą" mygtuką.', 'Press the highlighted "End turn" button.')
const HINT_GLOW = tr('Dar ne tai. Pažiūrėk, kur šviečia.', 'Not that yet. Look where it glows.')

// ════════════════════════════════════════════════════════════════════════════
// PROLOGAS — LAUŽAS
// ════════════════════════════════════════════════════════════════════════════
const TYK = enemy(tr('Urgok’as', 'Urgok’as'), 'gaujos-vadas')
const SCOUT = 'Piratas žvalgas'
const MISSION = 'Inkvizicijos misionierius'
const HOK = 'Hokieg’as'
const GOB = 'Goblinas žvalgas'

const C0_STEPS: LessonStep[] = [
  { id: 'c0-intro', dialogue: [N('c0-n1'), N('c0-n2'), K('c0-01'), TYK('c0-e1'), K('c0-02')], complete: { on: 'next' } },

  { id: 'c0-gold', dialogue: [K('c0-03')], ...show(anchor('gold'), tr('Auksas', 'Gold')), complete: { on: 'next' } },
  // Ranka telefone maža: pirma parodom, kaip ją išskleisti (kompiuteryje – mygtuku kairėje nuo kortų).
  { id: 'c0-hand', objective: tr('Bakstelėk savo kortas', 'Tap your cards'),
    dialogue: [K('c0-20')], highlight: [anchor('hand')], arrowTo: anchor('hand'), arrowStyle: 'pulse', label: tr('Ranka', 'Hand'),
    wrongHint: tr('Pirma išskleisk ranką – bakstelėk kortas.', 'Open your hand first – tap the cards.'),
    complete: { on: 'handOpen' },
    desk: {
      objective: tr('Paspausk „Išskleisti ranką"', 'Press "Expand hand"'), dialogue: [K('c0-21')],
      highlight: [{ kind: 'button', id: 'hand-toggle' }], arrowTo: { kind: 'button', id: 'hand-toggle' },
      wrongHint: tr('Pirma paspausk „Išskleisti ranką" šalia kortų.', 'First press "Expand hand" next to your cards.'),
    } },
  { id: 'c0-cost', dialogue: [K('c0-04')], ...show(hand(SCOUT), tr('Kaina', 'Cost')), complete: { on: 'next' } },
  { id: 'c0-play', objective: tr('Nutempk žvalgą į mūšio lauką', 'Drag the scout onto the battlefield'),
    dialogue: [K('c0-05')], ...drag(hand(SCOUT), anchor('units-you')),
    allow: [{ kind: 'play-unit', cardName: SCOUT }],
    wrongHint: tr('Tempk paryškintą kortą į savo padarų eilę.', 'Drag the highlighted card into your creature row.'),
    complete: { on: 'event', eventType: 'play', side: 'you', cardName: SCOUT } },
  { id: 'c0-sick', dialogue: [K('c0-06')], highlight: [mine(SCOUT)], zoom: mine(SCOUT), complete: { on: 'next' } },
  { id: 'c0-end1', objective: OBJ_END, dialogue: [K('c0-07')],
    highlight: [{ kind: 'button', id: 'end-turn' }], arrowTo: { kind: 'button', id: 'end-turn' }, arrowStyle: 'pulse',
    allow: [{ kind: 'end-turn' }], wrongHint: HINT_END,
    complete: { on: 'event', eventType: 'endTurn', side: 'you' } },
  { id: 'c0-enemy1', objective: tr('Stebėk priešą', 'Watch the enemy'), dialogue: [TYK('c0-e2')],
    enemyScript: [{ type: 'play', cardName: GOB }, { type: 'endTurn' }],
    complete: { on: 'enemyTurnDone' } },

  { id: 'c0-gold2', dialogue: [K('c0-08')], ...show(anchor('gold'), tr('Auksas', 'Gold')), zoomLevel: 2.2, complete: { on: 'next' } },
  { id: 'c0-draw', dialogue: [K('c0-09')], ...show(anchor('deck-you'), tr('Kaladė', 'Deck')), complete: { on: 'next' } },
  { id: 'c0-play2', objective: tr('Iškviesk misionierių', 'Summon the missionary'),
    dialogue: [K('c0-10')], ...drag(hand(MISSION), anchor('units-you')),
    allow: [{ kind: 'play-unit', cardName: MISSION }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'play', side: 'you', cardName: MISSION } },
  { id: 'c0-foehp', dialogue: [K('c0-11')], ...show(anchor('hp-ai'), tr('Priešo gyvybės', 'Enemy health')), complete: { on: 'next' } },
  { id: 'c0-face', objective: tr('Pulk žvalgu goblinų vadą', 'Attack the goblin leader with your scout'),
    dialogue: [K('c0-12')], ...drag(mine(SCOUT), anchor('hp-ai')),
    allow: [{ kind: 'attack-face', cardName: SCOUT }],
    wrongHint: tr('Tempk žvalgą nuo lauko tiesiai į priešo portretą.', 'Drag the scout from the field straight onto the enemy portrait.'),
    complete: { on: 'event', eventType: 'attack', side: 'you' } },
  { id: 'c0-end2', objective: OBJ_END, dialogue: [TYK('c0-e3'), K('c0-13')],
    highlight: [{ kind: 'button', id: 'end-turn' }], arrowTo: { kind: 'button', id: 'end-turn' }, arrowStyle: 'pulse',
    allow: [{ kind: 'end-turn' }], wrongHint: HINT_END,
    complete: { on: 'event', eventType: 'endTurn', side: 'you' } },
  { id: 'c0-enemy2', objective: tr('Stebėk priešą', 'Watch the enemy'),
    enemyScript: [{ type: 'attack', attackerCard: GOB, face: true }, { type: 'endTurn' }],
    complete: { on: 'enemyTurnDone' } },

  { id: 'c0-myhp', dialogue: [K('c0-14')], ...show(anchor('hp-you'), tr('Tavo gyvybės', 'Your health')), complete: { on: 'next' } },
  { id: 'c0-play3', objective: tr('Iškviesk Hokieg’ą', 'Summon Hokieg’as'),
    dialogue: [K('c0-15')], ...drag(hand(HOK), anchor('units-you')),
    allow: [{ kind: 'play-unit', cardName: HOK }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'play', side: 'you', cardName: HOK } },
  { id: 'c0-trade', objective: tr('Pulk gobliną misionieriumi', 'Attack the goblin with the missionary'),
    dialogue: [K('c0-16')], ...drag(mine(MISSION), foe(GOB)),
    allow: [{ kind: 'attack-unit', cardName: MISSION, targetName: GOB }],
    wrongHint: tr('Tempk misionierių ant goblino.', 'Drag the missionary onto the goblin.'),
    complete: { on: 'event', eventType: 'attack', side: 'you' } },
  { id: 'c0-retal', dialogue: [K('c0-17'), TYK('c0-e5')], highlight: [mine(MISSION)], zoom: mine(MISSION), complete: { on: 'next' } },
  { id: 'c0-finish', objective: tr('Nukalk goblinų vado gyvybes iki nulio', 'Bring the goblin leader’s health to zero'),
    dialogue: [K('c0-18')], highlight: [anchor('hp-ai')],
    allow: [{ kind: 'attack-any' }, { kind: 'play-any' }, { kind: 'end-turn' }],
    complete: { on: 'win' } },
  { id: 'c0-outro', dialogue: [TYK('c0-e4'), K('c0-19')], complete: { on: 'next' } },
]

const chapter0: LessonSeed = {
  seedKey: 'tut-v4-c0', slug: 'v4-prologas-lauzas', sortOrder: -20,
  title: tr('Prologas. Laužas', 'Prologue. The Campfire'),
  subtitle: tr('Auksas, pirmas karys, pirma pergalė', 'Gold, your first fighter, your first victory'),
  description: tr('Naktį stovyklą užpuola goblinų žvalgai. Korvas moko vadovauti greičiau, nei planavo.', 'Goblin scouts raid the camp at night. Korvas teaches you to command sooner than he planned.'),
  icon: '🔥', estMinutes: 3, status: 'active',
  reward: { exp: 60, gold: 200, badge: 'tutorial-1' },
  config: {
    guideName: KORVAS,
    enemyAvatar: 'av_gaujos_vadas',
    setup: {
      disableZmk: true,
      player: { gold: 100, hand: [SCOUT, MISSION, HOK], deck: ['Liucijus Dorys', 'Rimgaudas Servas', 'Ida', 'Irmugarda', 'Liucijus Dorys'] },
      enemy: { hp: 5, hand: [], deck: [GOB, 'Zrusb’as', GOB, 'Zrusb’as'] },
    },
    steps: C0_STEPS,
  },
}

// ════════════════════════════════════════════════════════════════════════════
// 1 SKYRIUS — TILTAS
// ════════════════════════════════════════════════════════════════════════════
const KER = enemy(tr('Mara Juodbangė', 'Mara Juodbangė'), 'kapitone')
const SHI = 'Shiarxi'
const DRAK = 'Apsukrusis Drakšlys'
const LUTIS = 'Lutis Dolcas'
const RIDER = 'Piratas raitelis'
const MAROD = 'Piratas Marodierius'

const C1_STEPS: LessonStep[] = [
  { id: 'c1-intro', dialogue: [N('c1-n1'), N('c1-n2'), KER('c1-e1'), K('c1-01')], complete: { on: 'next' } },

  // ── kortos anatomija ──
  { id: 'c1-star', dialogue: [K('c1-02')], showCard: SHI, complete: { on: 'next' } },
  { id: 'c1-heart', dialogue: [K('c1-03')], showCard: SHI, complete: { on: 'next' } },
  { id: 'c1-inspect', objective: tr('Palaikyk pirštą ant kortos', 'Hold your finger on the card'),
    dialogue: [K('c1-04')], highlight: [anchor('hand'), anchor('units-you')],
    wrongHint: tr('Ne spausk — PALAIKYK pirštą (ar pelės mygtuką) ant kortos.', "Don't tap — HOLD your finger (or the mouse button) on the card."),
    complete: { on: 'inspect' } },

  // ── Pasišaipymas + mainai ──
  { id: 'c1-taunt', dialogue: [K('c1-05')], ...show(foe(DRAK), tr('Pasišaipymas', 'Taunt')), complete: { on: 'next' } },
  { id: 'c1-trade', objective: tr('Pulk plėšiką stipresne kare', 'Attack the raider with your stronger fighter'),
    dialogue: [K('c1-06')], ...drag(mine(SHI), foe(DRAK)),
    allow: [{ kind: 'attack-unit', cardName: SHI, targetName: DRAK }],
    wrongHint: tr('Silpnesnis kris kartu su juo – siųsk Shiarxi.', 'The weaker one would fall with him – send Shiarxi.'),
    complete: { on: 'event', eventType: 'attack', side: 'you' } },
  { id: 'c1-traded', dialogue: [K('c1-07')], highlight: [mine(SHI)], zoom: mine(SHI), complete: { on: 'next' } },
  { id: 'c1-play', objective: tr('Iškviesk Hokieg’ą', 'Summon Hokieg’as'),
    dialogue: [KER('c1-e2')], ...drag(hand(HOK), anchor('units-you')),
    allow: [{ kind: 'play-unit', cardName: HOK }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'play', side: 'you', cardName: HOK } },
  // Misionierius dar galėtų pulti – paaiškinam, kodėl jo nesiunčiam (kitaip „Užbaik ėjimą" atrodo nelogiškai).
  { id: 'c1-end1', objective: OBJ_END, dialogue: [K('c1-16')],
    highlight: [{ kind: 'button', id: 'end-turn' }], arrowTo: { kind: 'button', id: 'end-turn' }, arrowStyle: 'pulse',
    allow: [{ kind: 'end-turn' }], wrongHint: HINT_END,
    complete: { on: 'event', eventType: 'endTurn', side: 'you' } },

  // ── Sprintas ──
  { id: 'c1-enemy1', objective: tr('Stebėk priešą', 'Watch the enemy'),
    enemyScript: [{ type: 'play', cardName: RIDER }, { type: 'wait', ms: 500 }, { type: 'attack', attackerCard: RIDER, targetCard: MISSION }, { type: 'endTurn' }],
    complete: { on: 'enemyTurnDone' } },
  { id: 'c1-sprint', dialogue: [K('c1-08'), KER('c1-e6')], complete: { on: 'next' } },

  // ── ŽMK ──
  { id: 'c1-zmk', dialogue: [K('c1-09')], ...show(anchor('zmk'), tr('ŽMK', 'DMD')), zoomLevel: 2.2, complete: { on: 'next' } },
  { id: 'c1-zmk-attack', objective: tr('Pulk Hokieg’u likusį plėšiką', 'Attack the remaining raider with Hokieg’as'),
    // saugiklis: jei mainų žingsnis praleistas, Pasišaipymo plėšikas negali likti lauke (blokuotų ataką)
    apply: { zmkNextYou: ['+1'], goldYou: 300, removeBoardAi: [DRAK] },
    dialogue: [K('c1-10')], ...drag(mine(HOK), foe(LUTIS)),
    allow: [{ kind: 'attack-unit', cardName: HOK, targetName: LUTIS }],
    wrongHint: tr('Tempk Hokieg’ą ant plėšiko.', 'Drag Hokieg’as onto the raider.'),
    complete: { on: 'event', eventType: 'attack', side: 'you' } },
  { id: 'c1-plus', dialogue: [K('c1-11'), KER('c1-e3')], highlight: [anchor('zmk')], complete: { on: 'next' } },
  { id: 'c1-end2', objective: OBJ_END,
    highlight: [{ kind: 'button', id: 'end-turn' }], arrowTo: { kind: 'button', id: 'end-turn' }, arrowStyle: 'pulse',
    allow: [{ kind: 'end-turn' }, { kind: 'play-any' }], wrongHint: HINT_END,
    complete: { on: 'event', eventType: 'endTurn', side: 'you' } },
  { id: 'c1-enemy2', objective: tr('Stebėk priešą', 'Watch the enemy'),
    apply: { zmkNextAi: ['x0'] },
    enemyScript: [{ type: 'play', cardName: MAROD }, { type: 'wait', ms: 500 }, { type: 'attack', attackerCard: MAROD, targetCard: HOK }, { type: 'endTurn' }],
    complete: { on: 'enemyTurnDone' } },
  { id: 'c1-zero', dialogue: [K('c1-12'), KER('c1-e5')], highlight: [anchor('zmk')], complete: { on: 'next' } },

  // ── finalas ──
  { id: 'c1-finish', objective: tr('Pulk kapitoną', 'Attack the captain'),
    apply: { zmkNextYou: ['x2'], clearBoardAi: true },
    dialogue: [K('c1-13')], highlight: [anchor('hp-ai')], arrowTo: anchor('hp-ai'), arrowStyle: 'pulse',
    allow: [{ kind: 'attack-face' }, { kind: 'play-any' }, { kind: 'end-turn' }],
    complete: { on: 'win' } },
  { id: 'c1-outro', dialogue: [K('c1-14'), KER('c1-e4'), K('c1-15')], complete: { on: 'next' } },
]

const chapter1: LessonSeed = {
  seedKey: 'tut-v4-c1', slug: 'v4-1-tiltas', sortOrder: -19,
  title: tr('1 skyrius. Tiltas', 'Chapter 1. The Bridge'),
  subtitle: tr('Kortos anatomija, mainai, Pasišaipymas, Sprintas, ŽMK', 'Card anatomy, trades, Taunt, Sprint, DMD'),
  description: tr('Piratų kapitonė reikalauja muito – skrynios. Laimės tas, kas moka skaityti kortas.', 'The pirate Captain demands a toll – the chest. Whoever can read the cards wins.'),
  icon: '🌉', estMinutes: 4, status: 'active',
  reward: { exp: 80, gold: 250, badge: 'tutorial-2' },
  config: {
    guideName: KORVAS,
    enemyAvatar: 'av_kapitone',
    setup: {
      disableZmk: true,
      player: { gold: 300, board: [SHI, MISSION], hand: [HOK, 'Liucijus Dorys'], deck: ['Rimgaudas Servas', 'Ida', 'Irmugarda', 'Liucijus Dorys'] },
      enemy: { hp: 6, board: [DRAK, LUTIS], hand: [], deck: [RIDER, MAROD] },
    },
    steps: C1_STEPS,
  },
}

// ── bendri žingsnių šablonai ──
const END_BTN: HighlightTarget = { kind: 'button', id: 'end-turn' }
const endStep = (id: string, extra?: Partial<LessonStep>): LessonStep => ({
  id, objective: OBJ_END, highlight: [END_BTN], arrowTo: END_BTN, arrowStyle: 'pulse',
  allow: [{ kind: 'end-turn' }], wrongHint: HINT_END,
  complete: { on: 'event', eventType: 'endTurn', side: 'you' }, ...extra })
const OBJ_WATCH = tr('Stebėk priešą', 'Watch the enemy')
const FREE: LessonStep['allow'] = [{ kind: 'any' }]

// ════════════════════════════════════════════════════════════════════════════
// 2 SKYRIUS — PELKĖS RŪKAS (burtai, Paskutinis noras, Kovos šūksnis, reakcijos)
// ════════════════════════════════════════════════════════════════════════════
const VAE = enemy(tr('Mirelė', 'Mirelė'), 'kapu-giedotoja')
const EMI = 'Emilija Saulėtakė'
const BURST = 'Ugnies pliūpsnis'
const TORN = 'Tornadas'
const NECRO = 'Kapinių nekromantas'
// Reakcija: suveikia, kai priešas IŠKVIEČIA padarą (−6 jam, perteklius – priešui). Paslėpta galia
// suveikdavo tik puolant ir mokyme atrodė nelogiškai.
const TRAP = 'Liepsnos liežuviai'
const ZGUARD = 'Zombis sargas'

const C2_STEPS: LessonStep[] = [
  { id: 'c2-intro', dialogue: [N('c2-n1'), N('c2-n2'), K('c2-01'), VAE('c2-e1')], complete: { on: 'next' } },
  { id: 'c2-spell-intro', dialogue: [K('c2-02')], ...show(hand(BURST), tr('Burtas', 'Spell')), complete: { on: 'next' } },
  { id: 'c2-spell', objective: tr('Sudegink zombį Ugnies pliūpsniu', 'Burn a zombie with the Fire Burst'),
    dialogue: [K('c2-03')], ...drag(hand(BURST), foe('Zombis')),
    allow: [{ kind: 'play-spell', cardName: BURST }],
    wrongHint: tr('Tempk burto kortą ant priešo padaro.', 'Drag the spell card onto an enemy creature.'),
    complete: { on: 'event', eventType: 'spell', side: 'you', cardName: BURST } },
  { id: 'c2-lastwish', objective: tr('Pulk sargą Emilija', 'Attack the guard with Emilija'),
    dialogue: [K('c2-07')], ...drag(mine(EMI), foe(ZGUARD)),
    allow: [{ kind: 'attack-unit', cardName: EMI, targetName: ZGUARD }],
    wrongHint: tr('Tempk Emiliją ant sargo.', 'Drag Emilija onto the guard.'),
    complete: { on: 'event', eventType: 'lastwish', side: 'you' } },
  { id: 'c2-lw-explain', dialogue: [VAE('c2-e5'), K('c2-08')], highlight: [anchor('hand')], complete: { on: 'next' } },
  { id: 'c2-grave', dialogue: [K('c2-09')], ...show(anchor('discard-you'), tr('Kapinynas', 'Graveyard')), complete: { on: 'next' } },
  { id: 'c2-aoe', objective: tr('Paleisk Tornadą', 'Unleash the Tornado'),
    apply: { addBoardAi: ['Zombis', 'Zombis'], goldYou: 1000 },
    dialogue: [VAE('c2-e2'), K('c2-04')], ...drag(hand(TORN), anchor('units-ai')),
    allow: [{ kind: 'play-spell', cardName: TORN }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'spell', side: 'you', cardName: TORN, afterMs: 2200 } },
  // Tvarka: Tornadas išvalo lentą (matosi) → Korvas pamini nekromantą → TIK TADA iššoka kortos peržiūra.
  { id: 'c2-bc-intro', dialogue: [K('c2-05')], complete: { on: 'next' } },
  { id: 'c2-bc-card', dialogue: [K('c2-17')], showCard: NECRO, complete: { on: 'next' } },
  { id: 'c2-bc', objective: tr('Iškviesk Kapinių nekromantą', 'Summon the Graveyard Necromancer'),
    apply: { goldYou: 1000 },
    dialogue: [K('c2-06')], ...drag(hand(NECRO), anchor('units-you')),
    allow: [{ kind: 'play-unit', cardName: NECRO }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'play', side: 'you', cardName: NECRO, afterMs: 1800 } },
  // Atokvėpis: parodom, kas atsirado lauke, prieš pereinant prie reakcijų.
  { id: 'c2-bc-done', dialogue: [K('c2-18')], highlight: [anchor('units-you')], zoom: anchor('units-you'), complete: { on: 'next' } },
  { id: 'c2-react-intro', dialogue: [K('c2-10')], showCard: TRAP, complete: { on: 'next' } },
  { id: 'c2-react-set', objective: tr('Padėk reakciją', 'Set the reaction'),
    apply: { goldYou: 1000 },
    dialogue: [K('c2-11')], ...drag(hand(TRAP), anchor('reactions-you')), label: tr('Reakcijos', 'Reactions'),
    allow: [{ kind: 'play-any', cardName: TRAP }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'reactionSet', side: 'you' } },
  endStep('c2-end'),
  { id: 'c2-enemy', objective: OBJ_WATCH, dialogue: [VAE('c2-e3')],
    enemyScript: [{ type: 'play', cardName: 'Anera Pūvančioji' }, { type: 'wait', ms: 1400 }, { type: 'endTurn' }],
    complete: { on: 'enemyTurnDone' } },
  { id: 'c2-trap', dialogue: [K('c2-12'), VAE('c2-e6')], highlight: [anchor('reactions-you')], complete: { on: 'next' } },
  { id: 'c2-finish', objective: tr('Nukalk giedotojos gyvybes iki nulio', 'Bring the Singer’s health to zero'),
    dialogue: [K('c2-13')], highlight: [anchor('hp-ai')], allow: FREE, complete: { on: 'win' } },
  { id: 'c2-outro', dialogue: [VAE('c2-e4'), K('c2-14'), K('c2-15')], complete: { on: 'next' } },
]

const chapter2: LessonSeed = {
  seedKey: 'tut-v4-c2', slug: 'v4-2-pelkes-rukas', sortOrder: -18,
  title: tr('2 skyrius. Pelkės rūkas', 'Chapter 2. Marsh Fog'),
  subtitle: tr('Burtai, Paskutinis noras, Kovos šūksnis, reakcijos', 'Spells, Last Wish, Battlecry, reactions'),
  description: tr('Iš pelkės rūko kyla mirusieji. Kardų čia neužteks.', 'The dead rise from the marsh fog. Blades alone will not do.'),
  icon: '🌫', estMinutes: 4, status: 'active',
  reward: { exp: 100, gold: 300, cardMin: 'magic', badge: 'tutorial-3' },
  config: {
    guideName: KORVAS,
    enemyAvatar: 'av_kapu_giedotoja',
    setup: {
      disableZmk: true,
      player: { gold: 1000, board: [EMI], hand: [BURST, TORN, NECRO, TRAP], deck: ['Zombis', 'Zombis', 'Liucijus Dorys', 'Ida'] },
      // hp 9: Liepsnos liežuvių perteklius (3) neturi užbaigti kovos dar priešo ėjime
      enemy: { hp: 9, board: ['Zombis', 'Zombis', ZGUARD], hand: [], deck: ['Anera Pūvančioji', 'Zombis', 'Zombis'] },
    },
    steps: C2_STEPS,
  },
}

// ════════════════════════════════════════════════════════════════════════════
// 3 SKYRIUS — ARCHIMAGO ŽENKLAS (čempionas)
// ════════════════════════════════════════════════════════════════════════════
const LIS = 'Archimagas Lisarijus'
const LISV = (id: V4LineId): Dialogue => ({ id, speaker: 'narrator', name: LIS, text: LINES[id].lt, portraitCard: LIS })
const CHAMP = anchor('champion-you')

const C3_STEPS: LessonStep[] = [
  { id: 'c3-intro', dialogue: [N('c3-n1'), N('c3-n2'), VAE('c3-e1'), K('c3-01')], highlight: [foe('Mirties baronė Vaela')], complete: { on: 'next' } },
  { id: 'c3-champ', dialogue: [K('c3-02')], showCard: LIS, complete: { on: 'next' } },
  { id: 'c3-tribute', dialogue: [K('c3-03')], showCard: LIS, complete: { on: 'next' } },
  { id: 'c3-summon', objective: tr('Iškviesk čempioną ir paaukok dvi kortas', 'Summon the champion and offer two cards'),
    dialogue: [K('c3-04')], ...drag(hand(LIS), anchor('units-you')),
    allow: [{ kind: 'play-any', cardName: LIS }],
    wrongHint: tr('Pradėk nuo paryškintos čempiono kortos — tada paaukok 2 kortas iš rankos arba padarą nuo lentos.', 'Start with the highlighted champion card – then offer 2 cards from your hand or a creature from the board.'),
    complete: { on: 'event', eventType: 'champion', side: 'you' } },
  { id: 'c3-skill', objective: tr('Panaudok čempiono gebėjimą', 'Use the champion’s ability'),
    dialogue: [VAE('c3-e4'), LISV('c3-l1'), K('c3-05')], highlight: [CHAMP], arrowTo: CHAMP, arrowStyle: 'pulse', label: tr('Čempionas', 'Champion'),
    allow: [{ kind: 'use-champion' }],
    wrongHint: tr('Bakstelėk savo čempioną ir pasirink pirmąjį gebėjimą.', 'Tap your champion and choose the first ability.'),
    complete: { on: 'event', eventType: 'ability', side: 'you' } },
  endStep('c3-end', { dialogue: [VAE('c3-e2')] }),
  { id: 'c3-enemy', objective: OBJ_WATCH, enemyScript: [{ type: 'wait', ms: 600 }, { type: 'endTurn' }], complete: { on: 'enemyTurnDone' } },
  { id: 'c3-phase', dialogue: [VAE('c3-e5'), K('c3-07')], highlight: [CHAMP], zoom: CHAMP, zoomLevel: 2.0, complete: { on: 'next' } },
  { id: 'c3-phase2', dialogue: [K('c3-08')], showCard: LIS, complete: { on: 'next' } },
  { id: 'c3-upgrade', objective: tr('Pakelk čempioną į antrą fazę', 'Raise the champion to the second phase'),
    apply: { goldYou: 1000 },
    dialogue: [K('c3-09')], ...drag(hand(LIS), CHAMP),
    allow: [{ kind: 'upgrade-champion' }, { kind: 'play-any', cardName: LIS }],
    wrongHint: tr('Sužaisk antros fazės kortą ir paaukok dvi kortas iš rankos arba karį nuo lauko.', 'Play the second-phase card and offer two cards from your hand or a fighter from the field.'),
    complete: { on: 'event', eventType: 'evolve', side: 'you' } },
  { id: 'c3-skills', dialogue: [K('c3-10'), K('c3-12')], highlight: [CHAMP], zoom: CHAMP, complete: { on: 'next' } },
  { id: 'c3-finish', objective: tr('Įveik giedotoją', 'Defeat the Singer'),
    dialogue: [K('c3-13')], highlight: [anchor('hp-ai')], allow: FREE, complete: { on: 'win' } },
  { id: 'c3-outro', dialogue: [VAE('c3-e3'), K('c3-14')], complete: { on: 'next' } },
]

const chapter3: LessonSeed = {
  seedKey: 'tut-v4-c3', slug: 'v4-3-archimago-zenklas', sortOrder: -17,
  title: tr('3 skyrius. Archimago ženklas', 'Chapter 3. The Archmage’s Sign'),
  subtitle: tr('Čempionas: auka, fazės, gebėjimai', 'Champion: tribute, phases, abilities'),
  description: tr('Baronė Vaela pasirodo pati. Vieni jos neįveiksite – reikia čempiono.', 'Baroness Vaela appears in person. You cannot beat her alone – you need a champion.'),
  icon: '👑', estMinutes: 4, status: 'active',
  reward: { exp: 120, gold: 350, cardMin: 'unique', badge: 'tutorial-4' },
  config: {
    guideName: KORVAS,
    enemyAvatar: 'av_kapu_giedotoja',
    enemyAi: 'easy',
    setup: {
      disableZmk: true,
      player: { gold: 1000, board: [SHI, HOK],
                hand: [LIS + '|1', SCOUT, 'Vilnė Saulinė', LIS + '|2', SCOUT, 'Liucijus Dorys'],
                deck: ['Ida', 'Irmugarda', SCOUT, 'Liucijus Dorys'] },
      enemy: { hp: 8, board: [ZGUARD, 'Mirties baronė Vaela'], hand: ['Zombis'], deck: ['Zombis', 'Zombis', 'Zombis'] },
    },
    steps: C3_STEPS,
  },
}

// ════════════════════════════════════════════════════════════════════════════
// 4 SKYRIUS — APLEISTA KOPLYČIA (artefaktai, Magiškasis skydas, laukas, aura)
// ════════════════════════════════════════════════════════════════════════════
const MAD = enemy(tr('Aurelijus Vorenas', 'Aurelijus Vorenas'), 'vyriausiasis-teisejas')
const HEART = 'Magmos širdis'
const MINE = 'Aukso kasykla'
const KLAUS = 'Klausas'
const TOWER = 'Inkvizicijos bokštas'
const SHIELDED = 'Ordino pėstininkas'
const DORYS = 'Liucijus Dorys'

const C4_STEPS: LessonStep[] = [
  { id: 'c4-intro', dialogue: [N('c4-n1'), N('c4-n2'), K('c4-01'), MAD('c4-e1'), K('c4-02')], complete: { on: 'next' } },
  { id: 'c4-art-intro', dialogue: [K('c4-03')], showCard: HEART, complete: { on: 'next' } },
  { id: 'c4-art', objective: tr('Padėk artefaktą', 'Place the artifact'),
    dialogue: [K('c4-04')], ...drag(hand(HEART), anchor('artifacts-you')), label: tr('Artefaktai', 'Artifacts'),
    allow: [{ kind: 'play-any', cardName: HEART }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'artifact', side: 'you' } },
  endStep('c4-end1'),
  { id: 'c4-enemy1', objective: OBJ_WATCH, dialogue: [MAD('c4-e2')],
    enemyScript: [{ type: 'play', cardName: TOWER }, { type: 'endTurn' }], complete: { on: 'enemyTurnDone' } },
  { id: 'c4-art-works', dialogue: [K('c4-05')], highlight: [anchor('units-you')], zoom: anchor('units-you'), complete: { on: 'next' } },
  { id: 'c4-hit-art', objective: tr('Pulk priešo artefaktą misionieriumi', 'Attack the enemy artifact with the missionary'),
    dialogue: [K('c4-06')], ...drag(mine(MISSION), anchor('artifacts-ai')),
    allow: [{ kind: 'attack-any', cardName: MISSION, targetKind: 'artifact' }],
    wrongHint: tr('Tempk misionierių ant priešo artefakto.', 'Drag the missionary onto the enemy artifact.'),
    complete: { on: 'event', eventType: 'attack', side: 'you' } },
  // Skydas uždedamas užtikrintai: gyvoje DB pėstininkas gali būti be Magiškojo skydo – tada silpnas smūgis jį nužudydavo
  // ir „Dabar kirsk stipriu" likdavo be taikinio.
  { id: 'c4-shield', apply: { setStatus: [{ side: 'ai', cardName: SHIELDED, status: 'shield' }] },
    dialogue: [K('c4-08')], ...show(foe(SHIELDED), tr('Magiškasis skydas', 'Magic Shield')), complete: { on: 'next' } },
  { id: 'c4-shield-weak', objective: tr('Numušk skydą silpnu smūgiu', 'Knock the shield off with a weak blow'),
    dialogue: [K('c4-09')], ...drag(mine(DORYS), foe(SHIELDED)),
    allow: [{ kind: 'attack-unit', cardName: DORYS, targetName: SHIELDED }],
    wrongHint: tr('Pirma siųsk silpnesnį – Liucijų Dorį.', 'Send the weaker one first – Liucijus Dorys.'),
    complete: { on: 'event', eventType: 'attack', side: 'you' } },
  { id: 'c4-shield-strong', objective: tr('Dabar kirsk stipriu', 'Now strike with the strong one'),
    ...drag(mine(HOK), foe(SHIELDED)),
    allow: [{ kind: 'attack-unit', cardName: HOK, targetName: SHIELDED }],
    wrongHint: tr('Tempk Hokieg’ą ant pėstininko.', 'Drag Hokieg’as onto the footman.'),
    complete: { on: 'event', eventType: 'attack', side: 'you', afterMs: 1900 } },
  // Pirma matosi, kad pėstininkas krito, ir teisėjo replika; lauko korta iššoka tik su Korvo paaiškinimu.
  { id: 'c4-field-foe', dialogue: [MAD('c4-e5')], complete: { on: 'next' } },
  { id: 'c4-field-intro', dialogue: [K('c4-10')], showCard: MINE, complete: { on: 'next' } },
  { id: 'c4-field', objective: tr('Sužaisk lauko kortą', 'Play the field card'),
    apply: { goldYou: 1000 },
    dialogue: [K('c4-11')], ...drag(hand(MINE), anchor('field')), label: tr('Laukas', 'Field'),
    allow: [{ kind: 'play-any', cardName: MINE }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'field', side: 'you' } },
  { id: 'c4-aura', objective: tr('Iškviesk Klausą', 'Summon Klausas'),
    dialogue: [K('c4-12')], ...drag(hand(KLAUS), anchor('units-you')),
    allow: [{ kind: 'play-unit', cardName: KLAUS }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'play', side: 'you', cardName: KLAUS } },
  { id: 'c4-finish', objective: tr('Įveik teisėją', 'Defeat the judge'),
    dialogue: [K('c4-13')], highlight: [mine('Riteris')], allow: FREE, complete: { on: 'win' } },
  { id: 'c4-outro', dialogue: [MAD('c4-e3'), K('c4-14')], complete: { on: 'next' } },
]

const chapter4: LessonSeed = {
  seedKey: 'tut-v4-c4', slug: 'v4-4-apleista-koplycia', sortOrder: -16,
  title: tr('4 skyrius. Apleista koplyčia', 'Chapter 4. The Abandoned Chapel'),
  subtitle: tr('Artefaktai, Magiškasis skydas, laukas, aura', 'Artifacts, Magic Shield, field, aura'),
  description: tr('Koplyčią saugo Inkvizicijos teisėjas. Jam nesiginčijama – jam įrodoma.', 'A judge of the Inquisition guards the chapel. You do not argue with him – you prove yourself.'),
  icon: '⛪', estMinutes: 4, status: 'active',
  reward: { exp: 140, gold: 350, cardMin: 'unique', badge: 'tutorial-5' },
  config: {
    guideName: KORVAS,
    enemyAvatar: 'av_vyriausiasis_teisejas',
    setup: {
      disableZmk: true,
      player: { gold: 1000, board: [HOK, DORYS, MISSION, 'Riteris'], hand: [HEART, MINE, KLAUS], deck: ['Ida', 'Irmugarda', SCOUT] },
      enemy: { hp: 3, board: [SHIELDED], hand: [], deck: [TOWER, 'Taldas Giedragynis'] },
    },
    steps: C4_STEPS,
  },
}

// ════════════════════════════════════════════════════════════════════════════
// 5 SKYRIUS — ŠALTIS IR LIEPSNA (būsenos)
// ════════════════════════════════════════════════════════════════════════════
const GOR = enemy(tr('Bruzga', 'Bruzga'), 'pelkiu-ziniuone')
const CHIEF = 'Vadas Vryhiok’as'
const ICE = 'Ledo spindulys'
const FLAME = 'Liepsnos antspaudas'
const CURE = 'Priešnuodis'
const MARG = 'Margareta'
const NIGHT = 'Nakties tarnas'

const C5_STEPS: LessonStep[] = [
  { id: 'c5-intro', dialogue: [N('c5-n1'), N('c5-n2'), GOR('c5-e1'), K('c5-01')], complete: { on: 'next' } },
  { id: 'c5-freeze', objective: tr('Sušaldyk vadą Ledo spinduliu', 'Freeze the chief with the Ice Ray'),
    dialogue: [K('c5-02')], ...drag(hand(ICE), foe(CHIEF)),
    allow: [{ kind: 'play-spell', cardName: ICE }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'spell', side: 'you', cardName: ICE } },
  { id: 'c5-frozen', objective: tr('Pulk sušaldytą vadą Hokieg’u', 'Attack the frozen chief with Hokieg’as'),
    dialogue: [GOR('c5-e4'), K('c5-03')], ...drag(mine(HOK), foe(CHIEF)), label: tr('Sušaldytas', 'Frozen'),
    allow: [{ kind: 'attack-unit', cardName: HOK, targetName: CHIEF }],
    wrongHint: tr('Tempk Hokieg’ą ant vado.', 'Drag Hokieg’as onto the chief.'),
    complete: { on: 'event', eventType: 'attack', side: 'you' } },
  { id: 'c5-burn', objective: tr('Padek vadą', 'Set the chief alight'),
    dialogue: [K('c5-04')], ...drag(hand(FLAME), foe(CHIEF)),
    allow: [{ kind: 'play-spell', cardName: FLAME }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'spell', side: 'you', cardName: FLAME } },
  { id: 'c5-burning', dialogue: [K('c5-05')], ...show(foe(CHIEF), tr('Degantis', 'Burning')), complete: { on: 'next' } },
  endStep('c5-end1'),
  { id: 'c5-enemy1', objective: OBJ_WATCH, dialogue: [GOR('c5-e2')],
    enemyScript: [{ type: 'play', cardName: 'Matriarchė Gorta', targetCard: DORYS }, { type: 'endTurn' }],
    complete: { on: 'enemyTurnDone' } },
  { id: 'c5-poison', dialogue: [K('c5-06')], ...show(mine(DORYS), tr('Apnuodytas', 'Poisoned')), complete: { on: 'next' } },
  { id: 'c5-cure', objective: tr('Išgydyk karį Priešnuodžiu', 'Cure your fighter with the Antidote'),
    apply: { goldYou: 1000 },
    dialogue: [K('c5-07')], ...drag(hand(CURE), mine(DORYS)),
    allow: [{ kind: 'play-spell', cardName: CURE }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'spell', side: 'you', cardName: CURE } },
  { id: 'c5-stun', objective: tr('Trenk vadui Margareta', 'Strike the chief with Margareta'),
    dialogue: [K('c5-08')], ...drag(mine(MARG), foe(CHIEF)),
    allow: [{ kind: 'attack-unit', cardName: MARG, targetName: CHIEF }],
    wrongHint: tr('Tempk Margaretą ant vado.', 'Drag Margareta onto the chief.'),
    complete: { on: 'event', eventType: 'attack', side: 'you' } },
  { id: 'c5-rage', dialogue: [K('c5-09')], ...show(foe(CHIEF), tr('Apsvaigintas', 'Stunned')), complete: { on: 'next' } },
  { id: 'c5-silence', objective: tr('Nutildyk vadą Nakties tarnu', 'Silence the chief with the Night Servant'),
    apply: { goldYou: 1000 },
    dialogue: [K('c5-10')], ...drag(hand(NIGHT), foe(CHIEF)),
    allow: [{ kind: 'play-unit', cardName: NIGHT }],
    wrongHint: tr('Tempk Nakties tarną ant vado.', 'Drag the Night Servant onto the chief.'),
    complete: { on: 'event', eventType: 'play', side: 'you', cardName: NIGHT } },
  { id: 'c5-finish', objective: tr('Įveik žiniuonę', 'Defeat the Wisewoman'),
    dialogue: [GOR('c5-e5'), K('c5-11')], highlight: [anchor('hp-ai')], allow: FREE, complete: { on: 'win' } },
  { id: 'c5-outro', dialogue: [GOR('c5-e3'), K('c5-12')], complete: { on: 'next' } },
]

const chapter5: LessonSeed = {
  seedKey: 'tut-v4-c5', slug: 'v4-5-saltis-ir-liepsna', sortOrder: -15,
  title: tr('5 skyrius. Šaltis ir liepsna', 'Chapter 5. Frost and Flame'),
  subtitle: tr('Būsenos: šaltis, ugnis, nuodai, apsvaiginimas, nutildymas', 'Conditions: frost, fire, poison, stun, silence'),
  description: tr('Pelkių žiniuonės šamanai nekerta – jie nuodija, degina ir šaldo.', 'The Swamp Wisewoman’s shamans do not cut – they poison, burn and freeze.'),
  icon: '❄', estMinutes: 4, status: 'active',
  reward: { exp: 160, gold: 400, cardMin: 'unique', badge: 'tutorial-6' },
  config: {
    guideName: KORVAS,
    enemyAvatar: 'av_pelkiu_ziniuone',
    setup: {
      disableZmk: true,
      player: { gold: 1000, board: [MARG, HOK, DORYS], hand: [ICE, FLAME, CURE, NIGHT], deck: ['Ida', 'Irmugarda', SCOUT] },
      enemy: { hp: 8, board: [CHIEF], hand: [], deck: ['Matriarchė Gorta', 'Goblinas žvalgas'] },
    },
    steps: C5_STEPS,
  },
}

// ════════════════════════════════════════════════════════════════════════════
// 6 SKYRIUS — SUTARTIS (prakeiksmai)
// ════════════════════════════════════════════════════════════════════════════
const OGL = enemy(tr('Zel’ira', 'Zel’ira'), 'sutarciu-ragana')
const GAZE = 'Gniuždantis žvilgsnis'
const KHEM = 'Khem’as'
const CURSE = 'Kraujo skola'

const C6_STEPS: LessonStep[] = [
  { id: 'c6-intro', dialogue: [N('c6-n1'), N('c6-n2'), OGL('c6-e1'), K('c6-01')], complete: { on: 'next' } },
  { id: 'c6-gift', apply: { seedYouDeckTop: [CURSE] }, flyToDeck: CURSE,
    dialogue: [OGL('c6-e2'), K('c6-02')], ...show(anchor('deck-you'), tr('Tavo kaladė', 'Your deck')), complete: { on: 'next' } },
  endStep('c6-end1'),
  { id: 'c6-enemy1', objective: OBJ_WATCH, enemyScript: [{ type: 'wait', ms: 500 }, { type: 'endTurn' }], complete: { on: 'enemyTurnDone' } },
  { id: 'c6-cursed', dialogue: [K('c6-03'), OGL('c6-e5')], ...show(anchor('hp-you'), tr('Prakeiksmas', 'Curse')), complete: { on: 'next' } },
  { id: 'c6-side', dialogue: [K('c6-04')], showCard: GAZE, complete: { on: 'next' } },
  { id: 'c6-cast', objective: tr('Paleisk Gniuždantį žvilgsnį', 'Cast the Crushing Gaze'),
    apply: { goldYou: 1000 },
    dialogue: [K('c6-05')], ...drag(hand(GAZE), anchor('units-ai')),
    allow: [{ kind: 'play-spell', cardName: GAZE }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'spell', side: 'you', cardName: GAZE } },
  { id: 'c6-khem', objective: tr('Iškviesk Khem’ą', 'Summon Khem’as'),
    dialogue: [K('c6-06')], ...drag(hand(KHEM), anchor('units-you')),
    allow: [{ kind: 'play-unit', cardName: KHEM }], wrongHint: HINT_GLOW,
    complete: { on: 'event', eventType: 'play', side: 'you', cardName: KHEM } },
  endStep('c6-end2', { apply: { seedEnemyDeckTop: [CURSE] } }),
  { id: 'c6-enemy2', objective: OBJ_WATCH, enemyScript: [{ type: 'wait', ms: 500 }, { type: 'endTurn' }], complete: { on: 'enemyTurnDone' } },
  { id: 'c6-payback', dialogue: [K('c6-07'), OGL('c6-e3'), K('c6-08')], ...show(anchor('hp-ai'), tr('Prakeiksmas', 'Curse')), complete: { on: 'next' } },
  { id: 'c6-finish', objective: tr('Įveik raganą', 'Defeat the Witch'),
    dialogue: [K('c6-09')], highlight: [anchor('hp-ai')], allow: FREE, complete: { on: 'win' } },
  { id: 'c6-outro', dialogue: [OGL('c6-e4'), K('c6-10')], complete: { on: 'next' } },
]

const chapter6: LessonSeed = {
  seedKey: 'tut-v4-c6', slug: 'v4-6-sutartis', sortOrder: -14,
  title: tr('6 skyrius. Sutartis', 'Chapter 6. The Contract'),
  subtitle: tr('Prakeiksmai ir šoninė kaladė', 'Curses and the side deck'),
  description: tr('Kryžkelėje laukia demonas su ritiniu. Nieko nepasirašyk.', 'A demon with a scroll waits at the crossroads. Sign nothing.'),
  icon: '🕯', estMinutes: 3, status: 'active',
  reward: { exp: 160, gold: 400, cardMin: 'epic', badge: 'tutorial-7' },
  config: {
    guideName: KORVAS,
    enemyAvatar: 'av_sutarciu_ragana',
    setup: {
      disableZmk: true,
      player: { gold: 600, board: [HOK, MARG], hand: [GAZE, KHEM], deck: ['Ida', 'Irmugarda', SCOUT, DORYS],
                curses: [CURSE, 'Kraujo duoklė', 'Siela ant kabliuko'] },
      enemy: { hp: 7, board: ['Pragaro skalikas', 'Velniūkštis'], hand: [], deck: ['Velniūkštis', 'Impas', 'Velniūkštis'],
               curses: [CURSE, 'Pikti liežuviai'] },
    },
    steps: C6_STEPS,
  },
}

// ════════════════════════════════════════════════════════════════════════════
// 7 SKYRIUS — FINALAS: VARNGRADO VARTAI (tikra kova savo starter kalade)
// ════════════════════════════════════════════════════════════════════════════
const C7_STEPS: LessonStep[] = [
  // Po įžangos (skrynia atplėšta) žaidėjas MOKYMŲ VIDUJE pasirenka kaladę; tada ragana pasitinka jo „popierinį pulką".
  { id: 'c7-intro', dialogue: [N('c7-n1'), N('c7-n2'), K('c7-01'), K('c7-02')], complete: { on: 'next' } },
  { id: 'c7-foe', dialogue: [OGL('c7-e1')], complete: { on: 'next' } },
  { id: 'c7-coin', dialogue: [K('c7-03')], highlight: [anchor('coin')], complete: { on: 'next' } },
  { id: 'c7-mulligan', objective: tr('Pakeisk brangias pradines kortas arba pasilik visas', 'Swap costly opening cards or keep them all'),
    dialogue: [K('c7-04'), K('c7-05')], allow: [{ kind: 'mulligan' }],
    wrongHint: tr('Pažymėk kortas, kurias nori keisti, ir patvirtink.', 'Mark the cards you want to swap and confirm.'),
    complete: { on: 'mulliganDone' } },
  { id: 'c7-sell', dialogue: [K('c7-06')], highlight: [{ kind: 'button', id: 'discard-gold' }], arrowTo: { kind: 'button', id: 'discard-gold' }, arrowStyle: 'pulse', complete: { on: 'next' } },
  { id: 'c7-fight', objective: tr('Laimėk kovą savo kalade', 'Win the battle with your own deck'),
    dialogue: [K('c7-07')], allow: FREE, complete: { on: 'win' } },
  { id: 'c7-outro', dialogue: [OGL('c7-e5'), K('c7-08'), K('c7-09')], complete: { on: 'next' } },
]

const chapter7: LessonSeed = {
  seedKey: 'tut-v4-c7', slug: 'v4-7-varngrado-vartai', sortOrder: -13,
  title: tr('Finalas. Varngrado vartai', 'Finale. The Gates of Varngradas'),
  subtitle: tr('Tikra kova savo kalade: moneta, kortų keitimas, korta už auksą', 'A real battle with your own deck: coin toss, mulligan, card for gold'),
  description: tr('Skrynia atplėšta. Joje – tavo kariuomenė. Sutarčių ragana jau laukia prie vartų.', 'The chest is open. Inside – your army. The Pact Witch is already waiting at the gates.'),
  icon: '🌅', estMinutes: 6, status: 'active',
  reward: { exp: 200, gold: 500, boosters: 1, cardMin: 'epic', badge: 'tutorial-8', cosmetics: ['title-ravenof-mokinys'] },
  config: {
    guideName: KORVAS,
    enemyAvatar: 'av_sutarciu_ragana',
    matchStartFlow: true,
    enemyAi: 'easy',
    ownDeck: true,
    lossLines: [{ ...OGL('c7-e6') }, { ...K('c7-10') }],
    setup: {},
    steps: C7_STEPS,
  },
}

/** Pralaimėjimo ekrano mygtukai (finalas). */
export const V4_RETRY = tr('Dar kartą', 'Try again')
export const V4_LEAVE = tr('Išeiti', 'Leave')

export const tutorialV4Seeds: LessonSeed[] = [chapter0, chapter1, chapter2, chapter3, chapter4, chapter5, chapter6, chapter7]
/** V4 pagrindų skyriai (iki „Atokvėpio"). */
/** Visa istorija privaloma (arba praleidžiama): kol ji neįveikta, kiti režimai užrakinti. */
export const V4_CORE_KEYS: string[] = ['tut-v4-c0', 'tut-v4-c1', 'tut-v4-c2', 'tut-v4-c3', 'tut-v4-c4', 'tut-v4-c5', 'tut-v4-c6', 'tut-v4-c7']
/** Finalas: kovojama SAVO kalade – prieš jį atplėšiama skrynia (kaladės pasirinkimas). */
export const V4_FINALE_KEY = 'tut-v4-c7'
