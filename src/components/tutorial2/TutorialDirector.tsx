'use client'

// ════════════════════════════════════════════════════════════════════════════
// TutorialDirector V3 — režisuoja vieną data-driven pamoką virš TutorialGame:
//   scripted setup → žingsnių mašina (dialogas su BALSU → close-up → veiksmas
//   → patvirtinimas) → gate (pralaimėti neįmanoma) → scripted priešo ėjimai →
//   analitika → atlygis.
//
// V3 naujovės (žr. TUTORIAL-V3-HANDOFF.md):
//   • BALSAS: kiekviena dialogo eilutė gali turėti `voiceId` (Senasis Korvas).
//     Auto-advance TIK balsui pasibaigus (+pauzė); be failo — pagal teksto ilgį.
//     Bakstelėjimas burbule visada praleidžia (fade 150 ms).
//   • CLOSE-UP: `zoom`/`zoomLevel` perduodami overlay'ui (kamera).
//   • RODYKLĖS: `arrowStyle` (point/pulse/drag-path) + `arrowFrom`.
//   • `apply`: deklaratyvios būsenos mutacijos žingsnio pradžioje (statusų
//     demonstracijos, ŽMK įjungimas, prakeiksmų sėjimas) per TutorialGame API.
//   • `complete: { on:'inspect' }` — „laikai–matai" mokymas.
// ════════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { lessonText, isPointerFine } from '@/lib/tutorial2/deskText'
import { createPortal } from 'react-dom'
import { TutorialGame, DEMO_DECK_ID, type TutorialHooks, type TutorialGameApi } from '@/components/tutorial/TutorialGame'
import { applyNetAction, beginTurn, endTurn, recomputeAuras, canUnitAttack, effectiveCost, P, PERMANENT, type GameState, type GameEvent, type NetAction, type TargetRef, type Side, type BoardArtifact, type TutCard, type TutStatus } from '@/lib/tutorial/engine'
import { CardPool } from '@/lib/tutorial2/cardPool'
import { aiNextAction } from '@/lib/tutorial/ai'
import { TutorialAnalytics } from '@/lib/tutorial2/analytics'
import { completeLesson } from '@/lib/tutorial2/lessonLoader'
import { invalidateNovice } from '@/lib/digital/novice'
import { playTutorialVoice, prefetchLessonVoices, stopTutorialVoice, estimateReadMs } from '@/lib/tutorial2/tutorialVoice'
import { setAvatarVoiceMuted } from '@/lib/game/avatarAudio'
import { setMusicScale } from '@/lib/game/musicManager'
import type { LessonRow, LessonStep, HighlightTarget, AllowedAction, ScriptedAction, StepMutation, Dialogue } from '@/lib/tutorial2/lessonTypes'
import { TutorialOverlay, type OverlayDialogue } from './TutorialOverlay'
import { CelebrationStyles, CelebrationFx, CelebrationTiles, celebrationCtaDelay, type CelebrationItem } from '@/components/digital/progression/RewardCelebration'
import type { GrantedReward } from '@/lib/progression/types'
import { WRONG_VOICE_IDS, GOOD_VOICE_IDS } from '@/data/tutorialLessons/systemVoice'
import { v4VoiceId } from '@/data/tutorialLessons/v4/voManifest'
import { tr } from '@/data/tutorialLessons/v4/lines'
import { cineBusyLeft } from '@/lib/game/cineBusy'
import { flyCardToDeck } from '@/lib/tutorial2/flyCard'
import { useT, useLocale } from '@/lib/i18n/react'
import { V4_RETRY, V4_LEAVE, V4_FINALE_KEY } from '@/data/tutorialLessons/v4'
import { useCosmetics } from '@/lib/digital/cosmeticsStore'
import { tutorialLessonSeeds } from '@/data/tutorialLessons/lessonSeeds'
import type { StarterDeck } from '@/lib/starterDecks'
import { StarterDeckOnboarding } from '@/components/digital/onboarding/StarterDeckOnboarding'

/** Finalo priešininkas: Demonų orda; jei žaidėjas pats žaidžia demonais – Mirties maršas. */
/** Pamokų scenarijai kortas vadina LT vardais, o kovos būsenoje EN kalboje vardai išversti
 *  (LT originalas – `_lt`). Visi palyginimai eina per LT vardą. */
const ltName = (c: { name?: string } | null | undefined): string | undefined =>
  (c as { _lt?: { name?: string } } | null | undefined)?._lt?.name ?? c?.name
/** Įvykio (log) vardas gali būti išverstas – atverčiam į LT pagal kovos kortas. */
function ltOfName(g: GameState | null | undefined, n: string | undefined): string | undefined {
  if (!g || !n) return n
  for (const ps of [g.you, g.ai]) {
    const pools: Array<Array<{ name?: string } | null | undefined>> = [ps.hand, ps.deck, ps.discard, ps.units.map((u) => u?.card)]
    for (const pool of pools) for (const c of pool) if (c && c.name === n) return ltName(c)
  }
  return n
}
/** Lokalizuotas (rodomas) kortos vardas pagal LT vardą – DOM selektoriams. */
function shownName(g: GameState | null | undefined, lt: string): string {
  if (!g) return lt
  for (const ps of [g.you, g.ai]) {
    const pools: Array<Array<{ name?: string } | null | undefined>> = [ps.hand, ps.deck, ps.discard, ps.units.map((u) => u?.card)]
    for (const pool of pools) for (const c of pool) if (c && ltName(c) === lt && c.name) return c.name
  }
  return lt
}

const FINALE_FOE_FACTION = 9
const FINALE_FOE_FALLBACK = 6

const ANCHOR_TUT: Record<string, string> = {
  hand: 'hand', gold: 'gold', 'hp-you': 'hp', 'hp-ai': 'hp-ai', 'deck-you': 'deck', 'deck-ai': 'ai-area',
  'discard-you': 'discard', 'discard-ai': 'ai-area', 'units-you': 'units-you', 'units-ai': 'units-ai',
  zmk: 'zmk', 'curses-you': 'curses', 'artifacts-you': 'artifacts', 'reactions-you': 'reactions', field: 'field',
  'end-turn': 'end-turn', 'discard-gold': 'discard-gold', 'enemy-area': 'ai-area', board: 'units-you',
  coin: 'coin', 'pick-scene': 'pick-scene',
}

/** Pauzė po balso, kol pereinam prie kitos eilutės (kad kvėptų). */
const AFTER_VOICE_MS = 520
/** Pauzė po atlikto veiksmo prieš kitą žingsnį (žr. checkComplete). */
const EVENT_PAUSE_MS = 1400
/** Kai laisvos kovos ėjime nebėra kuo pulti / ką žaisti – tikslas ir žiedas pereina ant „Baigti ėjimą". */
const IDLE_OBJ = tr('Šį ėjimą niekas nebegali pulti – užbaik ėjimą', 'No one can attack this turn – end your turn')
/** Čempiono aukojimo scenos tikslai: pradžia, viena korta jau paaukota, auka surinkta. */
const TRIBUTE_OBJ = [
  tr('Bakstelėk 2 kortas arba 1 karį – tai čempiono auka', 'Tap 2 cards or 1 fighter – the champion’s tribute'),
  tr('Bakstelėk dar vieną kortą', 'Tap one more card'),
  tr('Auka surinkta – čempionas ateina', 'The tribute is paid – the champion is coming'),
]
const TRIBUTE_SEL = '[data-tribute-next]'
const IDLE_SEL = '[data-tut="end-turn"]'
const WRONG_VOICES = WRONG_VOICE_IDS
/** Muzikos garsumo daugiklis visai pamokai (pasakotojas > muzika). */
const LESSON_MUSIC_SCALE = 0.45
/** Skyriaus pavadinimo užsklandos trukmė (sutampa su rvnTutTitleBg animacija). */
const TITLE_CARD_MS = 3400
/** Kiek blunka įžangos komiksas (IntroStory). */
const INTRO_FADE_MS = 900
/** Anti-deadlock: kiek laukiam veiksmo žingsnio, po to duodam rankinį „Tęsti". */
const STUCK_MS = 15000
/** Kaip dažnai perkraunam užbaigimo sąlygą be naujų įvykių (enemyTurnDone ir pan.). */
const RECHECK_MS = 1200

export function TutorialDirector({ lesson, onExit, starters, onDeckClaimed }: { lesson: LessonRow; onExit: (completed: boolean) => void; starters?: StarterDeck[] | null; onDeckClaimed?: () => Promise<void> }) {
  const t = useT()
  const locale = useLocale()
  const [pool, setPool] = useState<CardPool | null>(null)
  // Kol pool'as kraunasi (phase='loading') – originalus config'as; užsikrovus – TUT kortų vardai
  // perrašyti tikrų kolekcijos kortų vardais (žr. CardPool.rewriteLesson).
  // V4: scenarijus imamas iš KODO seed'o (DB eilutė reikalinga tik id / progresui / atlygiui) –
  // tekstų ir žingsnių pakeitimams nebereikia admin „Įkelti iš kodo".
  const baseCfg = useMemo(() => tutorialLessonSeeds.find((sd) => sd.seedKey === lesson.seed_key)?.config ?? lesson.config, [lesson.seed_key, lesson.config])
  const cfg = useMemo(() => (pool ? pool.rewriteLesson(baseCfg) : baseCfg), [pool, baseCfg])
  /** 919: ar lentoje yra mygtukas „Išskleisti ranką" (kompiuteris su pele) – tada galioja žingsnio `desk` variantas. */
  const [deskHand, setDeskHand] = useState(false)
  const steps = useMemo<LessonStep[]>(() => (cfg.steps ?? []).map((s) => (deskHand && s.desk ? { ...s, ...s.desk } : s)), [cfg, deskHand])
  const [stepIdx, setStepIdx] = useState(0)
  useEffect(() => { setDeskHand(!!document.querySelector('[data-tut="hand-toggle"]')) }, [stepIdx])
  const [dialogueIdx, setDialogueIdx] = useState(0)
  const [phase, setPhase] = useState<'loading' | 'play' | 'reward' | 'lost'>('loading')
  const [attempt, setAttempt] = useState(0)
  const [reward, setReward] = useState<LessonRow['reward_payload']>({})
  const [voicePlaying, setVoicePlaying] = useState(false)
  const [stuck, setStuck] = useState(false)
  const [selTick, setSelTick] = useState(0)
  /** Laisvos kovos žingsnis, o šį ėjimą nebėra kuo pulti ir nėra ką sužaisti → vedam prie „Baigti ėjimą". */
  const [idleTurn, setIdleTurn] = useState(false)
  /** Atviras kortų pasirinkimo langas (iškvietimas, šūksnio taikinys ir pan.) – tada jokių žiedų / rodyklių. */
  const [pickOpen, setPickOpen] = useState(false)
  /** 934: atverta čempiono aukojimo scena – vedam per ją (kiek kortų jau paaukota). */
  const [tribute, setTribute] = useState<{ open: boolean; picked: number }>({ open: false, picked: 0 })
  /** Rodomas komikso intarpas – jokių rėmelių / rodyklių ant jo. */
  const [cineHide, setCineHide] = useState(false)

  const stepIdxRef = useRef(0)
  const dialogueActiveRef = useRef(true)
  const enemyCursor = useRef(0)
  const enemyDone = useRef(false)
  const gameRef = useRef<GameState | null>(null)
  const advancing = useRef(false)
  const analytics = useRef<TutorialAnalytics | null>(null)
  const startedAt = useRef(0)
  const apiRef = useRef<TutorialGameApi | null>(null)
  const voiceSeq = useRef(0)
  const appliedStep = useRef<string | null>(null)
  /** Kokią kortą MES atidarėme detalioje peržiūroje (kad uždarytume tik savo). */
  const shownCard = useRef<string | null>(null)
  const wrongVoiceAt = useRef(0)
  /** 919: žaidėjas šiame žingsnyje jau išskleidė ranką. */
  const handOpened = useRef(false)
  /** 931: didėja, kai žaidėjas veiksmu peršoka į priekį – pasenę laikmačiai tada nebeperjungia žingsnio. */
  const jumpSeq = useRef(0)
  /** 931: ką mokymai nusprendė apie konkretų veiksmą (būsenos funkcija gali būti įvykdyta pakartotinai). */
  const plans = useRef(new WeakMap<object, { to: number; muts: StepMutation[]; done: boolean }>())
  const introHoldRef = useRef(false)

  const step: LessonStep | undefined = steps[stepIdx]

  // Visą pamoką avatarų vienetės tyli (kortų balsai lieka) ir muzika groja tyliau
  // (0.45 × nustatymo) — pasakotojas turi būti girdimas. QA 2026-08-18.
  useEffect(() => {
    setAvatarVoiceMuted(true)
    setMusicScale(LESSON_MUSIC_SCALE)
    return () => { setAvatarVoiceMuted(false); setMusicScale(1) }
  }, [])

  // ── load card pool + analytics + voice prefetch ──
  useEffect(() => {
    let alive = true
    analytics.current = new TutorialAnalytics(lesson.slug, lesson.id)
    const ids = cfg.voiceIds ?? collectVoiceIds(steps, locale)
    prefetchLessonVoices([...ids, ...WRONG_VOICES, ...GOOD_VOICE_IDS])
    CardPool.load().then((p) => {
      if (!alive) return
      setPool(p); setPhase('play'); startedAt.current = Date.now()
      analytics.current?.lessonStart()
      analytics.current?.stepStart(steps[0]?.id ?? 'start')
    })
    return () => { alive = false; stopTutorialVoice() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.id])

  // keep refs synced
  useEffect(() => { stepIdxRef.current = stepIdx }, [stepIdx])
  useEffect(() => {
    const len = step?.dialogue?.length ?? 0
    dialogueActiveRef.current = dialogueIdx < len
  }, [dialogueIdx, step])

  // ── step machine ──
  const enterStep = useCallback((idx: number) => {
    enemyCursor.current = 0; enemyDone.current = false
    handOpened.current = false
    if (steps[idx]?.complete.on === 'handOpen') apiRef.current?.collapseHand()
    setStuck(false)
    setStepIdx(idx); setDialogueIdx(0)
    analytics.current?.stepStart(steps[idx]?.id ?? String(idx))
  }, [steps])

  const finishLesson = useCallback(async () => {
    if (phase === 'reward') return
    stopTutorialVoice()
    setPhase('reward')
    analytics.current?.lessonComplete()
    const res = await completeLesson(lesson.id, Date.now() - startedAt.current)
    invalidateNovice()
    // Kartojant pamoką atlygis nebeduodamas – nerodom jo plytelių (rodomas „atlygis jau gautas")
    const base = res.ok && !res.firstTime ? {} : (res.reward ?? lesson.reward_payload ?? {})
    // 929: įveikus visus mokymus atrakinamas Korvo avataras (skiria DB trigeris trg_korvas_after_tutorial)
    const korvas = res.ok && res.firstTime && lesson.seed_key === V4_FINALE_KEY
    setReward(korvas ? { ...base, cosmetics: [...(base.cosmetics ?? []), 'av_korvas'] } : base)
    if (korvas) void useCosmetics.getState().refresh({ force: true })
  }, [phase, lesson.id, lesson.seed_key, lesson.reward_payload])

  const advanceStep = useCallback(() => {
    if (advancing.current) return
    advancing.current = true
    const cur = stepIdxRef.current
    analytics.current?.stepComplete(steps[cur]?.id ?? String(cur))
    const next = cur + 1
    const seq = jumpSeq.current
    setTimeout(() => {
      advancing.current = false
      if (seq !== jumpSeq.current) return   // žaidėjas jau pats nuėjo toliau
      if (next >= steps.length) void finishLesson()
      else enterStep(next)
    }, 120)
  }, [steps, enterStep, finishLesson])

  // ── dialogo eiga (balsas / „Toliau") ──
  const advanceDialogue = useCallback(() => {
    const s = steps[stepIdxRef.current]; if (!s) return
    const len = s.dialogue?.length ?? 0
    const at = stepIdxRef.current
    const go = () => { if (stepIdxRef.current === at) advanceStep() }
    setDialogueIdx((i) => {
      if (i < len - 1) return i + 1
      // paskutinė eilutė: arba baigiam žingsnį, arba pereinam į „veiksmo" režimą
      if (s.complete.on === 'next' || s.complete.on === 'voiceDone') { setTimeout(go, 60); return len }
      if (s.complete.on === 'auto') setTimeout(go, s.complete.delayMs ?? 800)
      return len
    })
  }, [steps, advanceStep])

  const onNext = useCallback(() => {
    voiceSeq.current++          // nutraukiam laukiantį auto-advance
    stopTutorialVoice()
    setVoicePlaying(false)
    advanceDialogue()
  }, [advanceDialogue])

  // V4 finalas be kaladės: įžanga (skrynia atplėšiama) → kaladės pasirinkimas MOKYMŲ VIDUJE → kova.
  const needsDeck = !!cfg.ownDeck && !!starters?.length && !starters.some((d) => d.claimed && d.deckId)
  const deckGate = needsDeck && stepIdx >= 1

  // ── V4: skyriaus įžanga – tas pats komikso variklis kaip legendinių iškvietimuose (kadrai trenkiasi ir LIEKA,
  //    kol skaitomos replikos), po jos – skyriaus pavadinimo kortelė ir tik tada kova ──
  const introSpec = useMemo<{ panels: [string, string, string]; rgb: string } | null>(() => {
    const m = /^tut-v4-c(\d)$/.exec(lesson.seed_key ?? '')
    if (!m) return null
    return { panels: [`/tutorial/v4/c${m[1]}-a.webp?v=${m[1] === '2' ? 3 : 2}`, `/tutorial/v4/c${m[1]}-b.webp?v=2`, `/tutorial/v4/c${m[1]}-c.webp?v=2`], rgb: INTRO_RGB[Number(m[1])] ?? INTRO_RGB[0] }
  }, [lesson.seed_key])
  useEffect(() => { introSpec?.panels.forEach((src) => { const im = new Image(); im.src = src }) }, [introSpec])
  const [titleCard, setTitleCard] = useState(false)
  /** Pavadinimo užsklanda jau rodyta (kartojant finalą neberodoma – laukiam tik, kol išbluks komiksas). */
  const titleShown = useRef(false)
  const [introDone, setIntroDone] = useState(false)
  /** 924: kol rodoma užsklanda, pirmas kovos žingsnis STOVI – nei balso, nei `apply`, nei kortos skrydžio, nei peržiūros. */
  const introHold = !!introSpec && !introDone && stepIdx === 1
  useEffect(() => { introHoldRef.current = introHold }, [introHold])
  useEffect(() => {
    if (!introHold || phase !== 'play' || deckGate) return
    const first = !titleShown.current
    titleShown.current = true
    if (first) setTitleCard(true)
    const tm = window.setTimeout(() => { setTitleCard(false); setIntroDone(true) }, first ? TITLE_CARD_MS : INTRO_FADE_MS)
    return () => window.clearTimeout(tm)
  }, [introHold, phase, deckGate])
  /** Pati kova (avatarų įėjimas, monetos metimas) irgi laukia įžangos pabaigos; finale moneta sukasi tik tada,
   *  kai mokytojas apie ją prabyla (žingsnis su `coin` paryškinimu). */
  const coinStep = cfg.matchStartFlow ? steps.findIndex((s) => s.highlight?.some((h) => h.kind === 'anchor' && h.anchor === 'coin')) : -1
  const startHold = (!!introSpec && !introDone && stepIdx <= 1) || stepIdx < coinStep

  // Balso grojimas kiekvienai dialogo eilutei + auto-advance jai pasibaigus.
  useEffect(() => {
    if (phase !== 'play' || deckGate || introHold) return
    const s = steps[stepIdx]
    const d: Dialogue | undefined = s?.dialogue?.[dialogueIdx]
    if (!d) { setVoicePlaying(false); return }
    const seq = ++voiceSeq.current
    let timer = 0
    setVoicePlaying(true)
    void (async () => {
      const res = await playTutorialVoice(d.voiceId ?? v4VoiceId(d.id, locale))
      if (seq !== voiceSeq.current) return
      setVoicePlaying(false)
      // Be balso: aiškinamuose žingsniuose („Toliau") skaitytojas pats sprendžia, kada tęsti
      if (!res.played && s?.complete.on === 'next') return
      const wait = res.played ? AFTER_VOICE_MS : Math.round(estimateReadMs(d.voiceText ?? d.text) * 1.5)
      timer = window.setTimeout(() => { if (seq === voiceSeq.current) advanceDialogue() }, wait)
    })()
    return () => { window.clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stepIdx, dialogueIdx, phase, deckGate, introHold])

  // ── žingsnio `apply` mutacijos ──
  const applyMutation = useCallback((g: GameState, m: StepMutation) => {
      const p = pool
      if (!p) return
      const flat = Array.from({ length: 24 }, () => '+0' as const)
      if (m.disableZmk) { g.you.zmk = [...flat]; g.you.zmkGrave = []; g.ai.zmk = [...flat]; g.ai.zmkGrave = [] }
      if (m.enableZmk) {
        const real: GameState['you']['zmk'] = ['+1', '-1', '+0', '+2', '-2', '+1', '-1', '+0', 'x2', '+0', '+1', '-1', '+0', '+2', '-2', '+1', '-1', 'x0', '+0', '+1', '-1', '+0', '+2', '-2']
        g.you.zmk = [...real]; g.you.zmkGrave = []
        g.ai.zmk = [...real]; g.ai.zmkGrave = []
      }
      // V4: priverstinės ŽMK – kaladė traukiama nuo GALO (pop), tad dedam atvirkščiai
      if (m.zmkNextYou?.length) g.you.zmk = [...g.you.zmk, ...[...m.zmkNextYou].reverse()]
      if (m.zmkNextAi?.length) g.ai.zmk = [...g.ai.zmk, ...[...m.zmkNextAi].reverse()]
      if (typeof m.goldYou === 'number') g.you.gold = m.goldYou
      if (typeof m.goldAi === 'number') g.ai.gold = m.goldAi
      if (m.clearBoardYou) g.you.units = [null, null, null, null, null]
      if (m.clearBoardAi) g.ai.units = [null, null, null, null, null]
      const remove = (side: Side, names: string[]) => {
        const ps = P(g, side)
        for (const nm of names) {
          const i = ps.units.findIndex((u) => ltName(u?.card) === nm)
          if (i < 0) continue
          const u = ps.units[i]!
          ps.discard.push(u.card)
          ps.units[i] = null
        }
      }
      if (m.removeBoardYou?.length) remove('you', m.removeBoardYou)
      if (m.removeBoardAi?.length) remove('ai', m.removeBoardAi)
      if (m.addHandYou?.length) g.you.hand = [...g.you.hand, ...p.cards(m.addHandYou, 'mh')]
      const place = (side: Side, names: string[]) => {
        const ps = P(g, side)
        for (const nm of names) {
          const slot = ps.units.findIndex((u) => u === null)
          if (slot < 0) break
          const u = p.unit(nm, side === 'you' ? 'mb' : 'me')
          if (u) ps.units[slot] = u
        }
      }
      if (m.addBoardYou?.length) place('you', m.addBoardYou)
      if (m.addBoardAi?.length) place('ai', m.addBoardAi)
      for (const st of m.setStatus ?? []) {
        const u = P(g, st.side).units.find((x) => ltName(x?.card) === st.cardName)
        if (!u) continue
        if (st.status === 'shield') u.shield = true
        else if (st.status === 'stealth') u.stealth = true
        else if (st.status === 'taunt' || st.status === 'sprint') { if (!u.card.keywords.includes(st.status)) u.card = { ...u.card, keywords: [...u.card.keywords, st.status] } }
        else u.statuses[st.status as TutStatus] = PERMANENT
      }
      if (m.cursesYou?.length) g.you.curses = p.cards(m.cursesYou, 'cu')
      // Kaladės VIRŠUS = masyvo GALAS (variklis traukia per deck.pop()). Pirmas sąraše – traukiamas pirmas.
      if (m.seedYouDeckTop?.length) g.you.deck = [...g.you.deck, ...p.cards(m.seedYouDeckTop, 'sy').reverse()]
      if (m.seedEnemyDeckTop?.length) g.ai.deck = [...g.ai.deck, ...p.cards(m.seedEnemyDeckTop, 'sd').reverse()]
      if (typeof m.deckCountYou === 'number') g.you.deck = g.you.deck.slice(0, m.deckCountYou)
      if (typeof m.deckCountAi === 'number') g.ai.deck = g.ai.deck.slice(0, m.deckCountAi)
      recomputeAuras(g)
  }, [pool])
  const runMutation = useCallback((m: StepMutation) => {
    const api = apiRef.current
    if (!api || !pool) return
    api.mutate((g) => { applyMutation(g, m); gameRef.current = g })
    // Žingsnio pridėti padarai (addBoard…) turi gauti SAVO paryškinimą – perskaičiuojam selektorius,
    // kai DOM jau atnaujintas (kitaip paryškinimas nukrisdavo ant visos eilės).
    window.setTimeout(() => setSelTick((x) => x + 1), 120)
    window.setTimeout(() => setSelTick((x) => x + 1), 600)
  }, [pool, applyMutation])

  useEffect(() => {
    if (phase !== 'play' || introHold) return
    const s = steps[stepIdx]
    if (!s?.apply) return
    const key = `${stepIdx}:${s.id}`
    if (appliedStep.current === key) return
    appliedStep.current = key
    runMutation(s.apply)
  }, [stepIdx, steps, phase, runMutation, introHold])

  // ── `flyToDeck`: korta matomai atskrenda nuo priešo į žaidėjo kaladę (prakeiksmo įmaišymas) ──
  const flownStep = useRef<string | null>(null)
  useEffect(() => {
    if (phase !== 'play' || introHold) return
    const s = steps[stepIdx]
    if (!s?.flyToDeck || flownStep.current === `${attempt}:${s.id}`) return
    flownStep.current = `${attempt}:${s.id}`
    const img = pool?.card(s.flyToDeck, 'fly')?.image ?? null
    const tm = window.setTimeout(() => { void flyCardToDeck(img, ['[data-tut="hp-ai"]', '[data-tut="ai-area"]'], ['[data-pile="deck-you"]', '[data-tut="deck"]']) }, 350)
    return () => window.clearTimeout(tm)
  }, [stepIdx, steps, phase, pool, attempt, introHold])

  // ── `showCard`: kalbant apie kortą ji rodoma detalioje peržiūroje ──
  useEffect(() => {
    if (phase !== 'play' || introHold) return
    const api = apiRef.current
    if (!api) return
    const want = steps[stepIdx]?.showCard ?? null
    if (shownCard.current && shownCard.current !== want) { api.inspectCard(null); shownCard.current = null }
    if (want && shownCard.current !== want) { api.inspectCard(want); shownCard.current = want }
  }, [stepIdx, steps, phase, introHold])
  // Išeinant iš pamokos peržiūra niekada nelieka atidaryta.
  useEffect(() => () => { if (shownCard.current) { apiRef.current?.inspectCard(null); shownCard.current = null } }, [])

  // ── scripted enemy action ──
  const runScripted = useCallback((g: GameState, a: ScriptedAction) => {
    const findFoe = (name?: string): TargetRef => {
      if (!name) return { kind: 'player', side: 'you' }
      const t = g.you.units.find((x) => ltName(x?.card) === name)
      return t ? { kind: 'unit', side: 'you', uid: t.uid } : { kind: 'player', side: 'you' }
    }
    if (a.type === 'play') {
      // Scenarijaus korta gali būti dar kaladėje (priešas jos neištraukė) — mokymai
      // yra režisuotas spektaklis, tad pasiimam ją į ranką ir, jei reikia, pridedam
      // aukso. Kitaip priešas per savo ėjimą „nieko nedaro" ir atrodo kaip bug'as.
      let u = g.ai.hand.find((c) => ltName(c) === a.cardName)
      if (!u) {
        const di = g.ai.deck.findIndex((c) => ltName(c) === a.cardName)
        if (di >= 0) { u = g.ai.deck[di]; g.ai.deck.splice(di, 1); g.ai.hand.push(u) }
      }
      if (!u) { console.warn('[tutorial] enemyScript: kortos nėra nei rankoje, nei kaladėje:', a.cardName); return }
      if (g.ai.gold < u.gold) g.ai.gold = u.gold
      const target = a.targetFace ? ({ kind: 'player', side: 'you' } as TargetRef) : a.targetCard ? findFoe(a.targetCard) : undefined
      applyNetAction(g, { t: 'play', actor: 'ai', uid: u.uid, target })
    } else if (a.type === 'attack') {
      // Scenarijaus puolėjo lentoje gali nebūti (pvz. žaidėjas jį ką tik nušlavė
      // AOE burtu). Mokymai — režisuotas spektaklis: 1) imam bet kurį galintį pulti
      // priešo padarą, 2) o jei lenta tuščia — pastatom scenarijaus kortą. Kitaip
      // priešas „nieko nedaro", reakcija nesuveikia, o Korvas kalba, lyg būtų.
      const canHit = (x: (typeof g.ai.units)[number]) =>
        !!x && !x.isChampion && !x.statuses.frozen && !x.statuses.stunned && (x.atk ?? 0) > 0
      let at = g.ai.units.find((x) => ltName(x?.card) === a.attackerCard && canHit(x))
        ?? g.ai.units.find((x) => canHit(x))
        ?? null
      if (!at && pool) {
        const slot = g.ai.units.findIndex((x) => x === null)
        const fresh = slot >= 0 ? pool.unit(a.attackerCard, 'esc') : null
        if (fresh) { g.ai.units[slot] = fresh; recomputeAuras(g); at = fresh }
      }
      if (!at) { console.warn('[tutorial] enemyScript: nėra kam pulti:', a.attackerCard); return }
      // Naujai pastatytas/„atgaivintas" puolėjas neturi sirgti iškvietimo liga.
      at.summonedOnTurn = -1
      at.attacksUsed = 0
      applyNetAction(g, { t: 'attack', actor: 'ai', uid: at.uid, target: a.face ? { kind: 'player', side: 'you' } : findFoe(a.targetCard) })
    } else if (a.type === 'useChampion') {
      applyNetAction(g, { t: 'champ', actor: 'ai', skillIndex: a.skillIndex ?? 0, target: a.targetFace ? { kind: 'player', side: 'you' } : a.targetCard ? findFoe(a.targetCard) : undefined })
    } else if (a.type === 'endTurn') {
      endTurn(g); if (!g.winner) beginTurn(g); enemyDone.current = true
    }
  }, [pool])

  // ── completion matcher ──
  const eventHitStep = useRef(-1)
  const delayedAdvance = useRef(-1)
  const checkComplete = useCallback((fresh: GameEvent[], g: GameState) => {
    const s = steps[stepIdxRef.current]; if (!s) return
    const c = s.complete
    // Įvykį užskaitom ir dar skambant replikai – į kitą žingsnį pereinam tik jai pasibaigus.
    if (c.on === 'event' && fresh.some((e) => e.t === c.eventType && (!c.side || e.side === c.side) && (!c.cardName || e.cardName === c.cardName || ltOfName(g, e.cardName) === c.cardName))) eventHitStep.current = stepIdxRef.current
    if (dialogueActiveRef.current) return
    if (g.winner === 'you' && (c.on === 'win')) { advanceStep(); return }
    if (c.on === 'win' && fresh.some((e) => e.t === 'win' && e.side === 'you')) { advanceStep(); return }
    if (c.on === 'enemyTurnDone' && enemyDone.current && g.active === 'you') { advanceStep(); return }
    // Mulliganas: tikrinam BŪSENĄ, ne įvykį — jei žaidėjas spėjo patvirtinti dar
    // per ankstesnį žingsnį, įvykis jau būtų praėjęs ir pamoka įstrigtų.
    if (c.on === 'handOpen') { if (handOpened.current) advanceStep(); return }
    if (c.on === 'mulliganDone') { if (!g.pendingMulligan?.you) advanceStep(); return }
    if (c.on === 'event') {
      // Kol atviras žaidėjo pasirinkimas (Kovos šūksnio taikiniai, iškvietimas iš kapinyno ir pan.),
      // į kitą žingsnį neinam – kitaip mokytojas jau aiškina kitą dalyką, o ekrane dar pasirinkimo langas.
      if (eventHitStep.current === stepIdxRef.current && !hasPendingPick(g)) {
        eventHitStep.current = -1
        // Numatyta pauzė po KIEKVIENO veiksmo (1,4 s): naujokas turi spėti pamatyti, kas įvyko,
        // kol mokytojas pradeda kalbėti apie kitą dalyką. Žingsnis gali nurodyti ilgesnę (afterMs).
        // Jei rodomas komikso intarpas (legendinis iškvietimas / gebėjimas) – laukiam, kol jis baigsis.
        const cine = cineBusyLeft()
        const wait = Math.max(c.afterMs ?? EVENT_PAUSE_MS, cine > 0 ? cine + 700 : 0)
        if (cine > 0) { setCineHide(true); window.setTimeout(() => setCineHide(false), cine + 300) }
        if (wait > 0) {
          // Efektas (pvz. Tornadas) turi suvaidinti iki galo – tik tada kalba mokytojas / iššoka kortos peržiūra.
          const at = stepIdxRef.current
          if (delayedAdvance.current === at) return
          delayedAdvance.current = at
          window.setTimeout(() => { if (stepIdxRef.current === at) advanceStep(); if (delayedAdvance.current === at) delayedAdvance.current = -1 }, wait)
        } else advanceStep()
      }
    }
  }, [steps, advanceStep])

  // (897) „Įstrigo? Tęsti" anksčiau tik peršokdavo žingsnį – lauke likdavo tai, ką žingsnis
  // turėjo pašalinti (pvz. Pasišaipymo plėšikas), ir kitas priverstinis žingsnis tapdavo
  // neįmanomas. Dabar praleidžiant pritaikom laukiamą rezultatą: priverstinės atakos
  // taikinys krenta, priverstinai žaidžiamas padaras atsiduria lauke.
  const applySkipOutcome = useCallback(() => {
    const s = steps[stepIdxRef.current]
    // Priešo ėjimas neįvyko (praleistas) – jo scenarijaus padarai vis tiek turi atsidurti lauke.
    if (s?.complete.on === 'enemyTurnDone' && !enemyDone.current) {
      const g = gameRef.current
      const due = (s.enemyScript ?? []).slice(enemyCursor.current).flatMap((a) => (a.type === 'play' ? [a.cardName] : []))
        .filter((n) => !!pool?.unit(n, 'chk') && !g?.ai.units.some((u) => ltName(u?.card) === n))
      if (g?.active === 'you' && due.length) runMutation({ addBoardAi: due })
      return
    }
    const allow = s?.allow ?? []
    if (allow.length !== 1) return
    const a = allow[0]
    if (a.kind === 'attack-unit' && a.targetName) runMutation({ removeBoardAi: [a.targetName] })
    else if (a.kind === 'play-unit' && a.cardName) {
      const g = gameRef.current
      const inHand = g?.you.hand.some((c) => ltName(c) === a.cardName)
      const onBoard = g?.you.units.some((u) => ltName(u?.card) === a.cardName)
      if (inHand && !onBoard) {
        apiRef.current?.mutate((gg) => {
          const i = gg.you.hand.findIndex((c) => ltName(c) === a.cardName)
          if (i >= 0) gg.you.hand.splice(i, 1)
        })
        runMutation({ addBoardYou: [a.cardName] })
      }
    }
  }, [steps, runMutation, pool])

  // ── Anti-deadlock (QA 2026-08-18) ──
  // checkComplete kviečiamas TIK atėjus naujiems žaidimo įvykiams. Jei sąlyga
  // išsipildė dar skambant dialogui (pvz. priešas jau baigė ėjimą), naujų įvykių
  // daugiau nebūna ir pamoka pakimba — „laukiam priešininko", o jis nieko nedaro.
  // Todėl: kas RECHECK_MS perkraunam sąlygą su tuščiu įvykių sąrašu, o po STUCK_MS
  // parodom rankinį „Tęsti" (pamoka NIEKADA neužstringa visam laikui).
  const dialogueDone = (step?.dialogue?.length ?? 0) <= dialogueIdx
  useEffect(() => {
    if (phase !== 'play' || !step || !dialogueDone || introHold) return
    const on = step.complete.on
    if (on === 'next' || on === 'voiceDone' || on === 'auto') return
    const iv = window.setInterval(() => { const g = gameRef.current; if (g) checkComplete([], g) }, RECHECK_MS)
    // Laisvuose „užbaik kovą" žingsniuose žaidėjas tiesiog žaidžia – „Įstrigo?" ten nerodom
    const st = on === 'win' ? 0 : window.setTimeout(() => setStuck(true), STUCK_MS)
    return () => { window.clearInterval(iv); window.clearTimeout(st) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, stepIdx, dialogueDone, introHold])

  // 931: žaidėjas jau daro tai, kas rodoma – mokytojas nutyla ir likusios žingsnio replikos praleidžiamos.
  const skipLines = useCallback(() => {
    if (!dialogueActiveRef.current) return
    voiceSeq.current++
    dialogueActiveRef.current = false
    stopTutorialVoice()
    setVoicePlaying(false)
    setDialogueIdx(steps[stepIdxRef.current]?.dialogue?.length ?? 0)
  }, [steps])

  // „laikai–matai" (hold-to-view): žingsnis baigiamas UŽDARIUS peržiūrą, kad
  // pamoka nenušoktų į kitą žingsnį kortai dar esant per visą ekraną (QA 2026-08-18).
  const inspectArmed = useRef(false)
  const onInspect = useCallback((card: TutCard) => {
    const s = steps[stepIdxRef.current]
    if (!s || s.complete.on !== 'inspect') return
    if (s.complete.cardName && s.complete.cardName !== ltName(card)) return
    inspectArmed.current = true
  }, [steps])
  const onInspectEnd = useCallback((card: TutCard) => {
    if (!inspectArmed.current) return
    inspectArmed.current = false
    const s = steps[stepIdxRef.current]
    if (!s || s.complete.on !== 'inspect') return
    if (s.complete.cardName && s.complete.cardName !== ltName(card)) return
    skipLines()
    advanceStep()
  }, [steps, advanceStep, skipLines])

  // 919: ranka išskleista. 931: jei mokytojas dar kalba – replika praleidžiama.
  const onHand = useCallback((expanded: boolean) => {
    const s = steps[stepIdxRef.current]
    if (!expanded || s?.complete.on !== 'handOpen') return
    handOpened.current = true
    const at = stepIdxRef.current
    skipLines()
    window.setTimeout(() => { if (stepIdxRef.current === at) advanceStep() }, 900)
  }, [steps, advanceStep, skipLines])

  // ── action gating ──
  const matchAction = useCallback((a: NetAction, allow: AllowedAction[], g: GameState): boolean => {
    for (const al of allow) {
      const k = al.kind
      if (k === 'any') return true
      if (a.t === 'play') {
        const card = g.you.hand.find((c) => c.uid === a.uid)
        if (!card) continue
        const champOnBoard = g.you.units.some((u) => u?.isChampion)
        const isUpgrade = card.type === 'champion' && champOnBoard
        if (k === 'upgrade-champion' && isUpgrade) return true
        const kindOk = k === 'play-any' || (k === 'play-unit' && card.type === 'unit') || (k === 'play-spell' && card.type === 'spell') || (k === 'play-artifact' && card.type === 'artifact')
        if (kindOk && (!al.cardName || al.cardName === ltName(card))) return true
      } else if (a.t === 'attack') {
        // V4: `cardName` atakoms riboja PUOLĖJĄ (scenarijui reikia konkretaus kario)
        if (al.cardName && (k === 'attack-any' || k === 'attack-face' || k === 'attack-unit')) {
          const au = g.you.units.find((u) => u?.uid === a.uid)
          if (ltName(au?.card) !== al.cardName) continue
        }
        if (al.targetKind && a.target.kind !== al.targetKind) continue
        const faceT = a.target.kind === 'player'
        if (k === 'attack-any') return true
        if (k === 'attack-face' && faceT) return true
        if (k === 'attack-unit' && a.target.kind === 'unit') {
          if (!al.targetName) return true
          const tuid = a.target.uid
          const tu = g.ai.units.find((u) => u?.uid === tuid)
          if (ltName(tu?.card) === al.targetName) return true
        }
      } else if (a.t === 'champ' && k === 'use-champion') return true
      else if (a.t === 'endTurn' && k === 'end-turn') return true
      else if (a.t === 'discardForGold' && k === 'discard-gold') return true
      else if (a.t === 'mulligan' && k === 'mulligan') return true
    }
    return false
  }, [])

  // ── 931: veiksmas svarbiau už tekstą ──
  // Jei žaidėjas daro tai, ko prašo dabartinis žingsnis (nors mokytojas dar kalba), arba tai, ko prašys
  // artimiausias veiksmo žingsnis po aiškinimų („Toliau"), – leidžiam ir praleidžiam replikas.
  // Praleistų žingsnių `apply` pritaikomas čia pat, kad scenarijaus būsena nesiskirtų.
  const planAction = useCallback((a: NetAction, g: GameState): { to: number; muts: StepMutation[]; done: boolean } | null => {
    const known = plans.current.get(a)
    if (known) { for (const m of known.muts) applyMutation(g, m); return known }
    const cur = stepIdxRef.current
    const save = (to: number, muts: StepMutation[]) => { const pl = { to, muts, done: false }; plans.current.set(a, pl); return pl }
    /** Žingsnis jau atliktas, tik laukiama pauzė prieš kitą. */
    const finished = advancing.current || delayedAdvance.current === cur
    if (!finished && matchAction(a, steps[cur]?.allow ?? [], g)) return save(cur, [])
    if (cur === 0 || introHoldRef.current) return null   // skyriaus įžanga (komiksas) – kovos dar nėra
    const passive = (s?: LessonStep) => !!s && !s.allow?.length && ['next', 'voiceDone', 'auto', 'handOpen'].includes(s.complete.on)
    if (!finished && !passive(steps[cur])) return null
    const muts: StepMutation[] = []
    for (let i = cur + 1; i < steps.length; i++) {
      const s = steps[i]
      if (s.apply) { muts.push(s.apply); applyMutation(g, s.apply) }
      if (matchAction(a, s.allow ?? [], g)) return save(i, muts)
      if (!passive(s)) return null
    }
    return null
  }, [steps, matchAction, applyMutation])

  /** Kviečiama tik kai variklis veiksmą PRIĖMĖ (kitaip replika tęsiasi, lyg nieko nebūtų). */
  const commitPlan = useCallback((pl: { to: number; done: boolean }) => {
    if (pl.done) return
    pl.done = true
    const cur = stepIdxRef.current
    const st = steps[pl.to]
    if (pl.to === cur && !dialogueActiveRef.current) return
    voiceSeq.current++
    dialogueActiveRef.current = false
    if (pl.to !== cur) {
      jumpSeq.current++
      stepIdxRef.current = pl.to
      enemyCursor.current = 0; enemyDone.current = false; handOpened.current = false
      eventHitStep.current = -1
      if (st?.apply) appliedStep.current = `${pl.to}:${st.id}`
    }
    // React būseną keičiam po to, kai kovos būsena jau įrašyta (šis kvietimas vyksta jos viduje).
    window.setTimeout(() => {
      stopTutorialVoice()
      setVoicePlaying(false)
      if (pl.to !== cur) {
        for (let i = cur; i < pl.to; i++) analytics.current?.stepComplete(steps[i]?.id ?? String(i))
        analytics.current?.stepStart(st?.id ?? String(pl.to))
        if (stepIdxRef.current === pl.to) { setStuck(false); setStepIdx(pl.to) }
        window.setTimeout(() => setSelTick((x) => x + 1), 600)
      }
      if (stepIdxRef.current === pl.to) setDialogueIdx(st?.dialogue?.length ?? 0)
    }, 0)
  }, [steps])

  // ── scripted setup (mutate fresh game) ──
  const applySetup = useCallback((g: GameState) => {
    // Būsena reikalinga paryškinimams jau PIRMAME veiksmo žingsnyje (anksčiau gameRef atsirasdavo tik
    // po pirmo įvykio – 2 pamokos pirma ataka likdavo be rodyklės ir žiedų).
    gameRef.current = g
    if (!pool) return
    const setup = cfg.setup ?? {}
    const fill = (side: Side, sc?: typeof setup.player) => {
      if (!sc) return
      const p = P(g, side)
      const sfx = side === 'you' ? 'y' : 'e'
      const warnMissing = (names: string[], where: string) => {
        const miss = names.filter((n) => !pool.has(n))
        if (miss.length) console.warn(`[tutorial] setup.${side}.${where}: šių kortų NĖRA aktyvioje kolekcijoje (status='active'):`, miss)
      }
      warnMissing([...(sc.hand ?? []), ...(sc.deck ?? []), ...(sc.board ?? []), ...(sc.artifacts ?? []), ...(sc.reactions ?? []), ...(sc.curses ?? [])], 'kortos')
      if (sc.hand) p.hand = pool.cards(sc.hand, sfx + 'h')
      if (sc.deck) p.deck = pool.cards(sc.deck, sfx + 'd')
      const units: (typeof p.units) = [null, null, null, null, null]
      let slot = 0
      for (const nm of sc.board ?? []) { const u = pool.unit(nm, sfx + 'b'); if (u && slot < 5) units[slot++] = u }
      if (sc.champion) { const ch = pool.unit(sc.champion, sfx + 'c'); if (ch && slot < 5) { ch.isChampion = true; units[slot++] = ch } }
      if ((sc.board && sc.board.length) || sc.champion) p.units = units
      if (sc.artifacts) { const arts: (BoardArtifact | null)[] = [null, null]; let ai = 0; for (const nm of sc.artifacts) { const c = pool.card(nm, sfx + 'a'); if (c && ai < 2) arts[ai++] = { uid: c.uid, card: c, hp: 1, maxHp: 1 } } p.artifacts = arts }
      if (sc.reactions) { let ri = 0; for (const nm of sc.reactions) { const c = pool.card(nm, sfx + 'r'); if (c && ri < p.reactions.length) p.reactions[ri++] = { uid: c.uid, card: c, paid: c.gold } } }
      if (sc.curses) p.curses = pool.cards(sc.curses, sfx + 'cu')
      if (sc.field) { const c = pool.card(sc.field, sfx + 'f'); if (c) g.field = { card: c, owner: side } }
      if (typeof sc.gold === 'number') p.gold = sc.gold
      if (typeof sc.hp === 'number') { p.hp = sc.hp; p.maxHp = Math.max(p.maxHp, sc.hp) }
    }
    fill('you', setup.player)
    fill('ai', setup.enemy)
    if (setup.disableZmk) {
      const flat = Array.from({ length: 24 }, () => '+0' as const)
      g.you.zmk = [...flat]; g.you.zmkGrave = []
      g.ai.zmk = [...flat]; g.ai.zmkGrave = []
    }
    recomputeAuras(g)
  }, [pool, cfg])

  // Atvėrus aukojimą mokytojo replika praleidžiama: burbulas uždengtų kortas, o žaidėjas jau daro tai, ko prašyta.
  const onTribute = useCallback((s: { open: boolean; picked: number }) => {
    setTribute((c) => (c.open === s.open && c.picked === s.picked ? c : s))
    if (!s.open || !dialogueActiveRef.current) return
    const st = steps[stepIdxRef.current]
    if (!st?.allow?.length) return   // pasakojimo žingsnis – jo nutraukti negalima (kortos jame ir nesužaisi)
    voiceSeq.current++
    stopTutorialVoice()
    setVoicePlaying(false)
    dialogueActiveRef.current = false
    setDialogueIdx(st.dialogue?.length ?? 0)
  }, [steps])

  const hooks: TutorialHooks = useMemo(() => ({
    active: true,
    matchStartFlow: !!cfg.matchStartFlow,
    enemyAvatarId: cfg.enemyAvatar ?? null,
    applySetup,
    onApi: (api) => { apiRef.current = api },
    onInspect,
    onInspectEnd,
    onHand,
    onTribute,
    gate: (a, g) => {
      // V4: pasirinkimų užbaigimai (šūksnio taikinys, iškvietimo pasirinkimas ir pan.) – ne atskiri
      // žaidėjo veiksmai; jų niekada neblokuojam (kitaip pradėtas veiksmas pakibtų tarp žingsnių).
      if (a.t.startsWith('resolve') || a.t === 'clearReveal') return { ok: true }
      const s = steps[stepIdxRef.current]
      const plan = planAction(a, g);
      if (plan) return { ok: true, commit: () => commitPlan(plan) }
      const allow = s?.allow ?? []
      if (allow.length === 0) {
        // „Spausk Toliau" – tik kai toks mygtukas iš tiesų yra
        const c = s?.complete.on
        const hint = lessonText(s?.wrongHint, locale, isPointerFine())
        return { ok: false, hint: hint ?? t(c === 'next' || c === 'voiceDone' || c === 'auto' ? 'onboarding.tutorial.pressNext' : 'onboarding.tutorial.waitTurn') }
      }
      analytics.current?.wrongAction(s?.id ?? '?')
      const now = Date.now()
      if (!dialogueActiveRef.current && now - wrongVoiceAt.current > 3500) {
        wrongVoiceAt.current = now
        void playTutorialVoice(WRONG_VOICES[Math.floor(Math.random() * WRONG_VOICES.length)])
      }
      return { ok: false, hint: lessonText(s?.wrongHint, locale, isPointerFine()) ?? t('onboarding.tutorial.wrongAction') }
    },
    enemyTurn: (g) => {
      const s = steps[stepIdxRef.current]
      const script = s?.enemyScript ?? []
      // 919: žaidėjas ką tik baigė ėjimą, bet direktorius dar laiko pauzę (EVENT_PAUSE_MS) prieš priešo žingsnį.
      // Anksčiau priešas per tą pauzę tuščiai užbaigdavo ėjimą, scenarijus nesuveikdavo ir pamoka įstrigdavo.
      if (!script.length && s?.complete.on === 'event' && s.complete.eventType === 'endTurn' && steps[stepIdxRef.current + 1]?.enemyScript?.length) return
      if (enemyCursor.current < script.length) { runScripted(g, script[enemyCursor.current++]); return }
      // Laisva kova (žingsnis be scenarijaus) + config.enemyAi → tikras DI: iškviečia padarus,
      // puola; po vieną veiksmą per tiką (kaip įprastoje kovoje), kol nebeturi ką daryti.
      if (cfg.enemyAi && script.length === 0) {
        const act = aiNextAction(g, { difficulty: cfg.enemyAi === true ? 'easy' : cfg.enemyAi })
        if (act) return
      }
      endTurn(g); if (!g.winner) beginTurn(g); enemyDone.current = true
    },
    onEvents: (fresh, g) => {
      gameRef.current = g
      // V4 finalas: tikrą kovą galima pralaimėti – rodom Korvo repliką ir „Dar kartą"
      if (g.winner === 'ai' && cfg.ownDeck) { stopTutorialVoice(); setPhase('lost'); return }
      checkComplete(fresh, g)
      setPickOpen(hasPendingPick(g))
      {
        const cs = steps[stepIdxRef.current]
        const me = P(g, 'you')
        setIdleTurn(cs?.complete.on === 'win' && g.active === 'you' && !g.winner && !hasPendingPick(g)
          && !me.units.some((u) => !!u && canUnitAttack(g, 'you', u).ok)
          && !me.hand.some((c) => me.gold >= effectiveCost(g, 'you', c)))
      }
    },
  }), [applySetup, steps, planAction, commitPlan, runScripted, checkComplete, onInspect, onInspectEnd, onHand, onTribute, cfg.matchStartFlow, cfg.enemyAi, cfg.enemyAvatar, t, locale])

  // ── V4 finalas: sava kaladė + priešininko starter kaladė; kartojimas pralaimėjus ──
  const claimed = cfg.ownDeck ? (starters ?? []).find((d) => d.claimed && d.deckId) ?? null : null
  const ownDeckId = claimed?.deckId ?? null
  const foeStarter = claimed
    ? (starters ?? []).find((d) => d.factionId === (claimed.factionId === FINALE_FOE_FACTION ? FINALE_FOE_FALLBACK : FINALE_FOE_FACTION)) ?? null
    : null
  const retry = useCallback(() => {
    appliedStep.current = null; enemyCursor.current = 0; enemyDone.current = false; gameRef.current = null
    setAttempt((x) => x + 1); setStepIdx(0); setDialogueIdx(0); setStuck(false); setIntroDone(false); setPhase('play')
  }, [])

  // ── overlay data ──
  const pointerFine = useMemo(() => isPointerFine(), [])
  const objective = useMemo(() => {
    // Paskutinis (atsisveikinimo) žingsnis be savo tikslo – seno tikslo neberodom
    if (stepIdx === steps.length - 1 && !steps[stepIdx]?.objective) return null
    for (let i = stepIdx; i >= 0; i--) if (steps[i]?.objective) return lessonText(steps[i].objective!, locale, pointerFine)
    return null
  }, [stepIdx, steps, pointerFine, locale])

  const curLine = introHold ? undefined : step?.dialogue?.[dialogueIdx]
  const curDialogue: OverlayDialogue | null = curLine
    ? { name: lessonText(curLine.name ?? cfg.guideName, locale, false), text: lessonText(curLine.text, locale, pointerFine), speaker: curLine.speaker, subtitle: null,
        portrait: curLine.portraitCard ? (pool?.card(curLine.portraitCard, 'pt')?.image ?? null) : (curLine.portrait ?? null) }
    : null

  const resolveSel = useCallback((tg: HighlightTarget): string | null => {
    if (tg.kind === 'anchor') {
      if (tg.anchor === 'champion-you' || tg.anchor === 'champion-ai') {
        const g = gameRef.current
        const side: Side = tg.anchor === 'champion-you' ? 'you' : 'ai'
        const ch = g ? P(g, side).units.find((x) => x?.isChampion) : null
        return ch ? `[data-unit-uid="${ch.uid}"]` : `[data-tut="units-${side}"]`
      }
      if (tg.anchor === 'artifacts-ai') {
        // Priešo artefaktas: žiedas ant PAČIOS kortos (ne ant visos priešo zonos)
        const a = gameRef.current ? P(gameRef.current, 'ai').artifacts.find((x) => !!x) : null
        return a ? `[data-artifact-uid="${a.uid}"]` : '[data-tut="ai-area"]'
      }
      return `[data-tut="${ANCHOR_TUT[tg.anchor] ?? tg.anchor}"]`
    }
    if (tg.kind === 'button') return `[data-tut="${tg.id}"]`
    if (tg.kind === 'handCard') {
      if (!tg.cardName) return '[data-tut="hand"]'
      // Čempiono fazės turi TĄ PATĮ vardą: jei rankoje kelios – rodom ŽEMIAUSIĄ (ją ir reikia žaisti),
      // kitaip paryškinimas nukrisdavo ant aukštesnės fazės kortos, kurios dar negalima sužaisti.
      const hand = gameRef.current ? P(gameRef.current, 'you').hand.filter((c) => ltName(c) === tg.cardName) : []
      if (hand.length > 1 && hand.some((c) => c.championPhase != null)) {
        const low = [...hand].sort((a, b) => (a.championPhase ?? 99) - (b.championPhase ?? 99))[0]
        return `[data-hand-uid="${low.uid}"]`
      }
      { const sn = shownName(gameRef.current, tg.cardName); return `[data-hand-card="${sn}"], [data-pick-card="${sn}"]` }
    }
    if (tg.kind === 'unit') {
      const g = gameRef.current; if (!g) return null
      const u = P(g, tg.side).units.find((x) => (tg.cardName ? ltName(x?.card) === tg.cardName : !!x))
      return u ? `[data-unit-uid="${u.uid}"]` : `[data-tut="units-${tg.side}"]`
    }
    return null
  }, [])

  // Kol rodomas skyriaus įžangos komiksas – jokių žiedų / rodyklių / zoom (kitaip rėmelis „kabo" ant paveikslėlio).
  const introShown = (!!introSpec && stepIdx === 0) || introHold || pickOpen || cineHide
  const idleNow = idleTurn && steps[stepIdx]?.complete.on === 'win'
  const highlightSelectors = useMemo(() => (introShown ? [] : (step?.highlight ?? []).map(resolveSel).filter((x): x is string => !!x)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step, resolveSel, stepIdx, dialogueIdx, selTick, introShown])
  const arrowSelector = useMemo(() => (!introShown && step?.arrowTo ? resolveSel(step.arrowTo) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step, resolveSel, stepIdx, dialogueIdx, selTick, introShown])
  const arrowFromSelector = useMemo(() => (!introShown && step?.arrowFrom ? resolveSel(step.arrowFrom) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step, resolveSel, stepIdx, dialogueIdx, selTick, introShown])
  const zoomSelector = useMemo(() => (!introShown && step?.zoom ? resolveSel(step.zoom) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [step, resolveSel, stepIdx, dialogueIdx, selTick, introShown])

  /** 934: aukojimo scenoje rodom, ką spausti (rodyklė ant pirmos dar nepaaukotos kortos). */
  const trib = tribute.open
  const tribSel = useMemo(() => (tribute.open && tribute.picked < 2 ? [TRIBUTE_SEL] : []), [tribute])

  if (phase === 'loading') {
    return <div style={{ position: 'fixed', inset: 0, zIndex: 200, display: 'grid', placeItems: 'center', background: '#06040b', color: 'var(--gold)' }}>{t('onboarding.tutorial.loadingLesson')}</div>
  }

  return (
    <>
      {needsDeck ? <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 200, background: '#06040b' }} /> : <TutorialGame key={`${attempt}-${ownDeckId ?? 'demo'}`} deckId={ownDeckId ?? DEMO_DECK_ID} opponentStarterId={foeStarter?.id ?? null} opponentFaction={foeStarter?.factionId ?? null} opponentName={foeStarter ? 'Zel’ira' : undefined}
        deckName={lessonText(lesson.title, locale, false)} onClose={() => { stopTutorialVoice(); onExit(false) }} tutorial={hooks} startHold={startHold} />}
      {phase === 'play' && deckGate && typeof document !== 'undefined' && createPortal(
        <div style={{ position: 'fixed', inset: 0, zIndex: 330 }}>
          <StarterDeckOnboarding embedded={{ onClaimed: async () => { await onDeckClaimed?.() } }} />
        </div>, document.body)}
      {phase === 'lost' && typeof document !== 'undefined' && createPortal(
        <div className="ravenof-body" role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 360, display: 'grid', placeItems: 'center', padding: 16, background: 'rgba(4,3,7,0.9)' }}>
          <div className="combat-plate" style={{ width: 'min(520px, 94vw)', padding: '18px 20px', textAlign: 'center' }}>
            {(cfg.lossLines ?? []).map((d, i) => (
              <p key={i} style={{ margin: '0 0 10px', fontSize: 14, lineHeight: 1.45, color: '#f3ead3' }}>
                <b style={{ color: d.speaker === 'enemy' ? '#ef4444' : '#f0b429' }}>{lessonText(d.name, locale, false)}:</b> {lessonText(d.text, locale, false)}
              </p>
            ))}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 8 }}>
              <button className="ravenof-press" onClick={retry} style={{ font: '800 13px var(--ravenof-font-display)', letterSpacing: 2, textTransform: 'uppercase', background: 'var(--ravenof-grad-gold)', color: 'var(--ravenof-on-gold)', border: 0, padding: '12px 26px', cursor: 'pointer' }}>{lessonText(V4_RETRY, locale, false)}</button>
              <button className="ravenof-press" onClick={() => onExit(false)} style={{ font: '700 13px var(--ravenof-font-display)', letterSpacing: 2, textTransform: 'uppercase', background: 'transparent', color: '#f3ead3', border: '1px solid rgba(243,234,211,0.4)', padding: '12px 22px', cursor: 'pointer' }}>{lessonText(V4_LEAVE, locale, false)}</button>
            </div>
          </div>
        </div>, document.body)}
      {phase === 'play' && !deckGate && (
        <TutorialOverlay
          labels={{
            objective: t('onboarding.tutorial.objectiveLabel'),
            next: t('onboarding.tutorial.next'),
            skipVoice: t('onboarding.tutorial.skipVoice'),
            forceNext: t('onboarding.tutorial.forceNext'),
            skipLesson: t('onboarding.tutorial.skipLesson'),
            confirmTitle: t('onboarding.tutorial.skipConfirmTitle'),
            confirmBody: t('onboarding.tutorial.skipConfirmBody'),
            confirmYes: t('onboarding.tutorial.skipConfirmYes'),
            confirmNo: t('onboarding.tutorial.skipConfirmNo'),
          }}
          portraitUrl={cfg.guidePortrait ?? undefined}
          objective={trib ? lessonText(tribute.picked === 0 ? TRIBUTE_OBJ[0] : tribute.picked === 1 ? TRIBUTE_OBJ[1] : TRIBUTE_OBJ[2], locale, pointerFine) : idleNow ? lessonText(IDLE_OBJ, locale, pointerFine) : objective}
          dialogue={curDialogue}
          highlightSelectors={trib ? tribSel : idleNow ? [IDLE_SEL] : highlightSelectors}
          arrowSelector={trib ? tribSel[0] ?? null : idleNow ? IDLE_SEL : arrowSelector}
          arrowStyle={trib || idleNow ? 'pulse' : step?.arrowStyle}
          arrowFromSelector={trib ? null : arrowFromSelector}
          zoomSelector={trib || idleNow ? null : zoomSelector}
          zoomLevel={step?.zoomLevel ?? null}
          label={trib || dialogueDone || introShown ? null : lessonText(step?.label, locale, false) ?? null}
          corners={trib}
          step={stepIdx + 1}
          total={steps.length}
          showNext={!!curDialogue}
          voicePlaying={voicePlaying}
          onForceNext={stuck ? () => { setStuck(false); applySkipOutcome(); advanceStep() } : null}
          onNext={onNext}
          onSkipLesson={() => { stopTutorialVoice(); analytics.current?.lessonSkip(); onExit(false) }}
          onExit={() => { stopTutorialVoice(); onExit(false) }}
        />
      )}
      {phase === 'play' && introSpec && stepIdx <= 1 && <IntroStory key={attempt} panels={introSpec.panels} rgb={introSpec.rgb} leaving={stepIdx > 0}
        lineIdx={stepIdx > 0 ? 99 : dialogueIdx} lineCount={steps[0]?.dialogue?.length ?? 1} />}
      {titleCard && <TitleCard title={lessonText(lesson.title, locale, false) ?? ''} subtitle={lessonText(lesson.subtitle, locale, false) ?? ''} />}
      {phase === 'reward' && <RewardScreen title={lessonText(lesson.title, locale, false)} subtitle={lessonText(lesson.subtitle, locale, false)} reward={reward} onDone={() => onExit(true)} />}
    </>
  )
}

/** Skyrių įžangų rėmelio švytėjimo spalva (pagal kadrų akcentą). */
const INTRO_RGB = ['240,140,40', '230,200,90', '90,220,120', '90,170,255', '240,200,110', '110,200,255', '230,60,50', '245,200,100']
const INTRO_AR = [3, 2, 0.75]   // a = 3:1, b = 2:1, c = 3:4

/**
 * V4 — skyriaus įžanga: kadrai rodomi PALAIPSNIUI pagal pasakojimą, po vieną (pabaigoje – du greta),
 * visada VISAS paveikslas (nekarpomas), ramus perėjimas (išblukimas + slinktis), jokio kapojimo.
 *   1 etapas: platus kadras a · 2 etapas: kadras b · 3 etapas: b pasislenka į kairę, šalia – herojaus kadras c
 */
function IntroStory({ panels, rgb, lineIdx, lineCount, leaving }: { panels: string[]; rgb: string; lineIdx: number; lineCount: number; leaving: boolean }) {
  const [vp, setVp] = useState({ w: 800, h: 360 })
  const [gone, setGone] = useState(false)
  useEffect(() => {
    const upd = () => setVp({ w: window.innerWidth, h: window.innerHeight })
    upd(); window.addEventListener('resize', upd)
    return () => window.removeEventListener('resize', upd)
  }, [])
  useEffect(() => {
    if (!leaving) return
    const tm = window.setTimeout(() => setGone(true), INTRO_FADE_MS)
    return () => window.clearTimeout(tm)
  }, [leaving])
  if (gone || typeof document === 'undefined') return null
  const beat = Math.min(2, Math.floor((Math.max(0, lineIdx) * 3) / Math.max(1, lineCount)))
  const visible = beat === 0 ? [0] : beat === 1 ? [1] : [1, 2]
  const gap = 12
  const W = vp.w - 32
  const H = vp.h - Math.min(130, vp.h * 0.27) - 20          // apačia paliekama replikos burbului
  const sumAr = visible.reduce((n, i) => n + INTRO_AR[i], 0)
  const h = Math.max(60, Math.min(H, (W - gap * (visible.length - 1)) / sumAr))
  const total = h * sumAr + gap * (visible.length - 1)
  const top = 10 + (H - h) / 2
  let x = (vp.w - total) / 2
  const box: Record<number, { left: number; width: number }> = {}
  for (const i of visible) { box[i] = { left: x, width: h * INTRO_AR[i] }; x += h * INTRO_AR[i] + gap }
  return createPortal(
    <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 345, background: '#040307', opacity: leaving ? 0 : 1, transition: 'opacity 0.8s ease', overflow: 'hidden' }}>
      <style>{`@keyframes rvnTutStoryDrift { from { transform: scale(1); } to { transform: scale(1.045); } }`}</style>
      {panels.map((src, i) => {
        const on = !!box[i]
        // paslėptas kadras laukia šalia: dar nerodytas – dešinėje, jau rodytas – kairėje
        const w = on ? box[i].width : h * INTRO_AR[i]
        const left = on ? box[i].left : (visible[0] > i ? -w * 0.12 + (vp.w - w) / 2 : w * 0.12 + (vp.w - w) / 2)
        return (
          <div key={src} style={{ position: 'absolute', top, left, width: w, height: h, opacity: on ? 1 : 0,
            transition: 'left 0.9s cubic-bezier(.22,.8,.26,1), width 0.9s cubic-bezier(.22,.8,.26,1), height 0.9s ease, top 0.9s ease, opacity 0.9s ease',
            borderRadius: 4, overflow: 'hidden', border: '3px solid #0b090d',
            boxShadow: `0 0 0 1px rgba(${rgb},0.55), 0 0 34px rgba(${rgb},0.22), 0 14px 40px rgba(0,0,0,0.7)` }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block',
              animation: on ? 'rvnTutStoryDrift 9s ease-out both' : 'none' }} />
          </div>
        )
      })}
    </div>,
    document.body,
  )
}

/** V4 — perėjimas iš įžangos į kovą: skyriaus pavadinimas tamsiame fone, lėtas išnykimas. */
function TitleCard({ title, subtitle }: { title: string; subtitle: string }) {
  if (typeof document === 'undefined') return null
  return createPortal(
    <div aria-hidden style={{ position: 'fixed', inset: 0, zIndex: 352, display: 'grid', placeItems: 'center', background: '#040307', animation: 'rvnTutTitleBg 3.4s ease both', textAlign: 'center', padding: 24 }}>
      <style>{`@keyframes rvnTutTitleBg { 0% { opacity: 0; } 12% { opacity: 1; } 72% { opacity: 1; } 100% { opacity: 0; } }
@keyframes rvnTutTitleIn { 0% { opacity: 0; letter-spacing: 0.5em; } 30% { opacity: 1; letter-spacing: 0.18em; } 100% { opacity: 1; letter-spacing: 0.2em; } }
@keyframes rvnTutRule { 0% { transform: scaleX(0); } 45% { transform: scaleX(1); } 100% { transform: scaleX(1); } }`}</style>
      <div>
        <div style={{ font: '800 clamp(22px, 5vw, 44px) var(--rvn-font-display, Cinzel, serif)', color: '#f0b429', textTransform: 'uppercase', animation: 'rvnTutTitleIn 2.4s ease both', textShadow: '0 0 24px rgba(240,180,41,0.45)' }}>{title}</div>
        <div style={{ height: 2, margin: '14px auto', width: 'min(420px, 60vw)', background: 'linear-gradient(90deg, transparent, #f0b429, transparent)', animation: 'rvnTutRule 2.4s ease both' }} />
        <div style={{ font: '500 clamp(12px, 2.2vw, 17px) var(--ravenof-font-body, serif)', color: 'rgba(243,234,211,0.8)', animation: 'rvnTutTitleBg 3.4s ease both' }}>{subtitle}</div>
      </div>
    </div>,
    document.body,
  )
}

/** Ar žaidėjas dar turi neužbaigtą pasirinkimą (taikiniai, iškvietimas, peržiūra…). */
function hasPendingPick(g: GameState): boolean {
  return !!(g.pendingSummon || g.pendingChoice || g.pendingBattlecry || g.pendingCopy || g.pendingPeek || g.pendingArrange
    || g.pendingReveal || g.pendingReturn || g.pendingLastwish || (g.pendingResurrect && g.pendingResurrect.length))
}

function collectVoiceIds(steps: LessonStep[], locale: string): string[] {
  const out: string[] = []
  for (const s of steps) for (const d of [...(s.dialogue ?? []), ...(s.desk?.dialogue ?? [])]) { const v = d.voiceId ?? v4VoiceId(d.id, locale); if (v) out.push(v) }
  return out
}

function RewardScreen({ title, subtitle, reward, onDone }: { title: string; subtitle?: string | null; reward: LessonRow['reward_payload']; onDone: () => void }) {
  const t = useT()
  // Tas pats „celebration" ekranas kaip po įprastos kovos (TutorialGame pabaigos modalas /
  // RewardCelebration): spinduliai, žarijos, atlygio plytelės su count-up, auksinis CTA.
  // Atlygiai – TIK kanoniniai registro asset'ai (žr. [[ravenof-reward-visuals]]).
  const items: CelebrationItem[] = []
  if (reward.gold) items.push({ kind: 'reward', reward: { type: 'silver', amount: reward.gold } as GrantedReward })
  if (reward.exp) items.push({ kind: 'reward', reward: { type: 'account_xp', amount: reward.exp } as unknown as GrantedReward })
  if (reward.boosters) items.push({ kind: 'booster', count: reward.boosters, label: t('onboarding.tutorial.rewardBooster') })
  if (reward.cardMin) items.push({ kind: 'reward', reward: { type: 'card', rarity: reward.cardMin } as unknown as GrantedReward })
  for (const id of reward.cosmetics ?? []) items.push({ kind: 'reward', reward: { type: 'player_avatar', cosmeticId: id } as unknown as GrantedReward })
  if (reward.badge) items.push({ kind: 'reward', reward: { type: 'badge' } as unknown as GrantedReward })
  const cta = celebrationCtaDelay(items.length)
  const short = typeof window !== 'undefined' && window.innerHeight < 640
  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="ravenof-body ravenof-scroll" role="dialog" aria-modal="true" aria-label={t('onboarding.tutorial.lessonDone')}
      style={{ position: 'fixed', inset: 0, zIndex: 360, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', overflowY: 'auto', padding: short ? 8 : 16, background: 'rgba(4,3,7,0.92)', touchAction: 'pan-y', overscrollBehavior: 'contain' }}>
      <CelebrationStyles />
      <CelebrationFx tone="gold" />
      <div className="rvn-cele-panel" style={{ maxWidth: 980, margin: 'auto' }}>
        <div className="rvn-cele-kicker">{t('onboarding.tutorial.title')} · {title}</div>
        <h1 className="rvn-cele-title">{t('onboarding.tutorial.lessonDone')}</h1>
        <div className="rvn-cele-rule" />
        {subtitle && <p className="rvn-cele-sub">{subtitle}</p>}
        {items.length > 0
          ? <CelebrationTiles items={items} />
          : <p className="rvn-cele-sub">{t('onboarding.tutorial.alreadyRewarded')}</p>}
        <div className="rvn-cele-extra" style={{ ['--cta' as string]: cta, marginTop: short ? 2 : 6 }}>
          <button onClick={onDone} className="ravenof-press"
            style={{ font: `800 ${short ? 12 : 13}px var(--ravenof-font-display)`, letterSpacing: 2.5, textTransform: 'uppercase',
              background: 'var(--ravenof-grad-gold)', color: 'var(--ravenof-on-gold)', border: 0, padding: short ? '10px 24px' : '14px 34px', minWidth: 220,
              clipPath: 'polygon(8px 0, 100% 0, calc(100% - 8px) 100%, 0 100%)', boxShadow: 'var(--ravenof-shadow-gold-btn)', cursor: 'pointer' }}>
            {t('onboarding.tutorial.continue')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
