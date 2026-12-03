// Tiltas tarp kovos (TutorialGame) ir valdiklio sluoksnio.
//
// Anksčiau valdiklis kovą valdė sintetiniais pelės tempimo įvykiais – trapu (ypač telefono
// išdėstyme, kur bakstelėjimas tik išskleidžia ranką). Dabar kova pati užregistruoja savo
// veiksmus, o valdiklis kviečia TUOS PAČIUS handler'ius kaip pelės paspaudimas ir žino
// tikrą būseną (kieno ėjimas, taikinio režimas, teisėti taikiniai) – iš jos kuriamos užuominos.
export type PadBattleSelect = 'attacker' | 'battlecry' | 'champ' | 'spell' | 'sacrifice' | 'discard' | 'spellMulti' | 'lastwish'

export type PadBattleState = {
  myTurn: boolean
  /** Veiksmai laikinai užrakinti (animacijos, scenos, grandinė, mulligan…). */
  locked: boolean
  over: boolean
  select: PadBattleSelect | null
  /** Teisėtų taikinių raktai: `unit:<uid>` | `artifact:<uid>` | `player:<you|ai>`. */
  targets: string[]
  /** Kelių taikinių burtas – reikia patvirtinimo mygtuko. */
  needsConfirm: boolean
  canConfirm: boolean
  /** Atidaryta kortos / avataro peržiūra. */
  inspect: boolean
  canDiscard: boolean
  hasChampion: boolean
  /** Ranką galima išskleisti / sutraukti (kompiuterio ir telefono gulsčias išdėstymas). */
  handToggle: boolean
  handExpanded: boolean
  /** Rankos kortų uid, kurias dabar galima sužaisti (užtenka aukso). */
  playable: string[]
  /** Savų padarų uid, kurie dar gali pulti šį ėjimą. */
  ready: string[]
}

export type PadBattleApi = {
  state: () => PadBattleState
  /** Rankos korta: žaisti / pasirinkti (tas pats kaip paspaudimas pele). */
  hand: (uid: string) => void
  /** Padaras lentoje: savas → pasirinkti puolėją / čempiono gebėjimai; priešo → taikinys. */
  unit: (uid: string) => void
  /** Kam priklauso padaras ar artefaktas. */
  sideOf: (uid: string) => 'you' | 'ai' | null
  endTurn: () => void
  confirm: () => void
  /** Uždaro viršutinį sluoksnį (peržiūra → gebėjimų langas → pasirinkimas → žurnalas). true = kažką uždarė. */
  back: () => boolean
  toggleLog: () => void
  toggleHand: () => void
  /** Atidaro savo čempiono gebėjimų langą. */
  champion: () => void
  exit: () => void
}

let getter: (() => PadBattleApi | null) | null = null

/** Kova užsiregistruoja montuodamasi; grąžina išregistravimo funkciją. */
export function registerPadBattle(g: () => PadBattleApi | null): () => void {
  getter = g
  return () => { if (getter === g) getter = null }
}
export const getPadBattle = (): PadBattleApi | null => { try { return getter?.() ?? null } catch { return null } }
