'use client'

// ── TutorialGame — „Išmokyk mane žaisti" ──────────────────────────────────────
// Pilnas mokomasis mūšis prieš AI: kovos laukas su zonomis, auksas, HP,
// žetonai, ŽMK, pop-up scenarijus ir dark fantasy ambient muzika.
// Varikliukas: src/lib/tutorial/engine.ts, AI: ai.ts, scenarijus: script.ts.

import { buildStrategicDeck, buildBotCurseDeck } from '@/lib/tutorial/ai/aiDeckBuilder'
import { registerPadBattle, type PadBattleApi } from '@/lib/gamepad/battleBridge'
import { getPadState, subscribePad } from '@/lib/gamepad/core'
import { snapTurn, uploadBotMatchLog, type TurnSnap } from '@/lib/game/botMatchLog'
import { StatGem, gemSize } from './StatGem'
import { showInvalidTarget, hideInvalidTarget } from './invalidTarget'
import { ChampionTribute, type TributePick, type TributeState } from './ChampionTribute'
import { CardFinishLayer } from '@/components/ui/CardFinishLayer'
import { myEquippedFinishes, fetchEquippedFinishesOf, stampFinishes } from '@/lib/cardFinish'
import { RollingNumber } from './RollingNumber'
import { BugIcon, RotateIcon, EyeIcon } from './BattleIcons'
import { createServerChannel, isServerChannel, pvpServerUrl } from '@/lib/pvp/serverChannel'
import { netActionNotAllowed } from '@/lib/pvp/guard'
import { CARD_SELECT, mapDbCard, rowsToDeck, type DbRow } from '@/lib/tutorial/dbCard'
import { pvpCancel, pvpChannelFallback, pvpOpponentDeck, pvpPing } from '@/lib/pvp/link'
import DesktopBattleLayout from './DesktopBattleLayout'
import { useDesktopLayout } from './useDesktopLayout'
import './desktop-battle.css'
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Swords } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { GameCard } from '@/components/ui/GameCard'
import {
  playShuffle, playCardDraw, playCardPlace, playCardFlip,
  playUiClick, playSuccess, playError, playCardPick,
  isUiSoundEnabled, toggleUiSound, subscribeUiSound,
} from '@/lib/ui-sound'
import {
  GameState, GameEvent, type GameEventType, TutCard, BoardUnit, TargetRef, Side,
  createGame, beginTurn, endTurn,
  championSkills, canUnitAttack, legalTargets, cloneState, P,
  swapPerspective, applyNetAction, swapAction, type NetAction,
  mapCardType, effectiveAtk, projectileForCard, type TutCardType,
  effectiveCost, auraSpellDamageBonus,
  STATUS_META, TutStatus, boardCreatureCap, type ZmkValue,
  consumeReactionSnapshot, type ReactionGate,
  setSceneGatesEnabled,
} from '@/lib/tutorial/engine'
import { eventText, ltext } from '@/lib/tutorial/logText'
import { setBugGameContext } from '@/lib/digital/bugReport'
import type { AvatarEmotion, AvatarEmotions } from '@/lib/cosmetics'
import { BugReportModal } from '@/components/digital/BugReportModal'
import { ensureCardTranslations, localizeTutCard, localizeCardsDeep } from '@/lib/cards/i18n'
import { useT, useContent } from '@/lib/i18n/react'
import { t as tGlobal } from '@/lib/i18n/core'
import { statusName, statusTooltip } from '@/lib/game/statusVfx'
import { cardLegend } from '@/lib/cards/legend'
import { aiNextAction } from '@/lib/tutorial/ai'
import type { AiDifficulty, AiWeightDelta } from '@/lib/tutorial/ai'

import { reportMatchV2, recordRankedMatch, type MatchMode, type LevelRewardEntry } from '@/lib/economy'
import { getRecentAchievements, type RecentAchievement } from '@/lib/profile/client'
import { getLevelForXp, getLevelProgress, levelReward } from '@/lib/gamification/levels'
import { LevelUpCelebration } from '@/components/digital/progression/LevelUpCelebration'
import { useUnlocks, type UnlockFeature } from '@/lib/digital/unlocks'
import { reportQuestEvent } from '@/lib/gamification/quests'
import { friendRequestById } from '@/lib/social'
import { EFFECT_TYPES, type ZmkCardDef, type EffectMapping, type SummonEffectType, type BattleSoundType } from '@/lib/game/types'
import { mappingNeedsSelection } from '@/lib/game/effectEngine'
import { resolveMappingTargets, applyTargetFilters } from '@/lib/game/targetResolver'
import { playBattleSound } from '@/lib/game/soundManager'
import { publishStatusVfx, holdStatusIdle, isStatusIdleHeld, subscribeIdleHold, type VfxStatusId } from '@/lib/game/statusVfx'
import { SafeRewardImage } from '@/components/digital/ui/RewardBits'
import { CelebrationStyles, CelebrationFx, CelebrationTiles, celebrationCtaDelay, type CelebrationItem } from '@/components/digital/progression/RewardCelebration'
import type { GrantedReward } from '@/lib/progression/types'
import { resolveRewardVisualV2 } from '@/lib/rewards/rewardVisuals'
import { CardStatusVfxLayer } from '@/components/tutorial/CardStatusVfxLayer'
import { cachedBattleSkins, getEquippedBattleSkins, randomBotCardBack, botAvatarFrame, type SkinVisual } from '@/lib/cosmetics'
import { playCardVoice, prefetchCardVoice } from '@/lib/game/voiceManager'
import { avatarMapFor, cardVoiceUrls, skillVoiceUrls, loadVoices, loadCardVoices, voiceLocale } from '@/lib/game/audioI18n'
import { getCachedVideoUrl, preloadAvatarVideos } from '@/lib/game/avatarVideoCache'
import { getCosmetics, getAvatarAudio, getAvatarFrame } from '@/lib/cosmetics'
import { setAvatarAudioMap, resetAvatarAudio, playAvatarAudio, stopAvatarAudio, playAvatarSequence, markAvatarAudioFired, isAvatarVoiceBusy, playAvatarClip, avatarClipVariants } from '@/lib/game/avatarAudio'
import { startBattleMusic, startMenuMusic } from '@/lib/game/musicManager'
import { isSummonFxEnabled, isSummonCinematicsEnabled, isChampionSkillCinematicsEnabled, isSceneFxEnabled, isReducedMotionEnabled, subscribeSettings } from '@/lib/settings'
import { avatarFxFor, packVoiceMap, approvedVoiceMap, packDialogue, packDialogueApproved, EMOTE_KEYS, EMOTE_DEF, isEmoteKey, avatarLine, avatarLineCount, avatarPackName, type EmoteKey } from '@/lib/game/avatarPacks'
import type { AvatarAudioEvent } from '@/lib/cosmetics'
import { fetchVoState, applyVoOverrides } from '@/lib/game/avatarVoOverrides'
import { AvatarFxStyles, AvBurst, AvEntranceFx, AvDefeatFx, AvVictoryFx, AvAura, AvEmoteFx, avEnterMs, avEnterAnimation } from './AvatarFx'
import { SceneFxLayer, preloadSceneImages, type SceneFxHandle, type SceneBox, type SceneKeywordKind } from '@/components/tutorial/SceneFxLayer'
import { BattleLogList, type LogFilter } from '@/components/tutorial/BattleLogList'
import { botReply, type BotChatState } from '@/lib/game/botChat'
import { BattleSidePanel, type SideTab } from '@/components/tutorial/BattleSidePanel'
import { SummonBurst, SUMMON_SHAKE } from './SummonBurst'
import { RavenofCinematicOverlay } from './RavenofCinematicOverlay'
import { useCinematicQueue } from '@/lib/game/cinematicQueue'
import { collectDeckCinematicPosters, preloadCinematicPosters, collectDeckCinematicVideos, preloadCinematicVideos, buildSummonCinematic, buildSkillCinematic, peekSummonComicTimes, resetComicSeen, type CinematicCardInput } from '@/lib/game/cinematics'
import { comicTimes } from '@/lib/game/comicStage'
import { markCineBusy } from '@/lib/game/cineBusy'
import { ArenaBackground, randomArena, type ArenaKey } from './ArenaBackground'
import { fieldArenaUrl } from './fieldArenaUrl'
import { BattleFxLayer, type BattleFxHandle, type AoeVariant } from './BattleFxLayer'
import BattleLayout from './BattleLayout'
import { factionPalette, PROJECTILE_COLOR, factionDirectionalKind } from '@/lib/game/effectAnimations'
import { fxStage, playAoe, playCurse, type FxHooks, type StrikeKind, type FxAoeId } from '@/lib/game/fxStage'
import { AOE_FX_HIT_MS, isFxAoeId, PROJECTILE_TO_FX, STATUS_TO_FX, LEGACY_SUMMON_MAP, factionSummonFx, isSummonFxId, isFxImpactId, summonLandMs, skillCastMs, isSkillFxId, defaultSkillFx, championKey, type SummonFxId, type FxProjId, type FxImpactId, type SkillFxId } from '@/lib/game/fxCatalog'
import { GUIDED_STEPS, MECHANIC_TIPS, TutStep, TipKey } from '@/lib/tutorial/script'
import { lockLandscape, unlockOrientation, isPortraitNow } from '@/lib/digital/native'
import { BATTLECRY_SEQUENTIAL_SUMMON_DELAY_MS, REACTION_CHAIN_ANIMATION_DURATION_MS, REACTION_CHAIN_PHASES, ZMK_PRESENT, TURN_RITUAL, CARD_LANDING, COIN_TOSS } from '@/lib/game/timing'
import { collectMatchStats, dominantFactionId } from '@/lib/game/matchStats'
import { emitCampaignEvents, type CampaignEventHandler } from '@/lib/campaign/battleBridge'
import { resetFeelTelemetry, noteLockState, noteInputStart, noteFirstFeedback, cancelInputMeasure, debugLogFeelTelemetry } from '@/lib/game/feelTelemetry'
import { resetReactionPacing, nextReactionIsCompact, nextKeywordIsCompact } from '@/lib/game/reactionPacing'
import { impactProfile, severityAtLeast, type ImpactSeverity } from '@/lib/game/impactProfiles'
import { CLASSIC_ACCENT, type BattleFormat } from '@/lib/game/format'
import { deathStyleFor } from '@/lib/game/deathStyles'
import { duckMusic } from '@/lib/game/musicManager'
import { TactileStyles, pressPulse, invalidPulse, snapSettle, returnSpring, dragFollow, withinSnap } from '@/components/tutorial/CardTactile'
import { useHpGhost } from '@/components/tutorial/HpGhostBar'
import { ZmkSpecial, ZmkReshuffleFlash, type ZmkSpecialKind } from '@/components/tutorial/ZmkSpecial'
import { reportMatchStats } from '@/lib/progression/client'
import { ReactionChainLayer, type ReactionChainHandle, type ReactionChainVariant } from './ReactionChainLayer'
import { DECKS_VISIBLE_OR } from '@/lib/game/hiddenFactions'
import { getLocale, subscribe as subscribeLocale } from '@/lib/i18n/core'
import { tContent } from '@/lib/i18n/content'

export type PvPNet = { isHost: boolean; mySide: Side; matchId: string; opponentId?: string; resume?: boolean; /** server-authoritative: abu klientai – „svečiai“ prie apps/server (žr. lib/pvp/serverChannel) */ server?: boolean
  /** Turnyro stebėjimas: tik skaito host'o būseną (A pusės perspektyva), jokių veiksmų, pokalbio, presence, atlygių. */
  spectator?: { title: string } }
const PVP_ACTIVE_KEY = 'rvn-pvp-active'
const pvpStateKey = (id: string) => 'rvn-pvp-state-' + id
type RankedResultPayload = { result: 'win' | 'loss'; turns: number; stats: import('@/lib/ranked/types').PlayerMatchStats }
// Campaign mode: lightweight battle result reported to the campaign runtime (zero-coupling).
export type CampaignBattleResult = { result: 'win' | 'lose'; turns: number; stats: { spellsPlayed: number; creaturesKilled: number; championsKilled: number; hpRemaining: number; hpLowest: number } }
// ── Tutorial v2 director hooks (žr. src/components/tutorial2) ──
export type TutorialHooks = {
  active: boolean
  applySetup?: (g: GameState) => void                     // perrašo ką tik sukurtą žaidimą (rankos/kaladės/lenta)
  gate?: (a: NetAction, g: GameState) => { ok: boolean; hint?: string; commit?: () => void }  // gate'ina žaidėjo veiksmus
  enemyTurn?: (g: GameState) => void                      // vykdo scripted priešo veiksmus (po 1 per tiką)
  onEvents?: (fresh: GameEvent[], g: GameState) => void   // praneša director'iui apie naujus įvykius
  // ── V3 ──
  /** Kortos peržiūra „laikai–matai" (L1 hold-to-view žingsnis) — ATIDARYMAS. */
  onInspect?: (card: TutCard) => void
  /** Ta pati peržiūra UŽDARYTA (grįžom į lauką) — žingsnio užbaigimui. */
  onInspectEnd?: (card: TutCard) => void
  /** 919: žaidėjas išskleidė / suskleidė ranką. */
  onHand?: (expanded: boolean) => void
  /** 934: atverta / pasikeitė / užverta čempiono aukojimo scena. */
  onTribute?: (s: { open: boolean; picked: number }) => void
  /** L8: įjungia TIKRĄ kovos pradžios srautą (monetos metimas + mulligan). */
  matchStartFlow?: boolean
  /** Mokymai V4: priešininko avataro id (tas, kuris kalba skyriaus replikose). */
  enemyAvatarId?: string | null
  /** Imperatyvus API direktoriui (scripted demonstracijų būsenos pakeitimai). */
  onApi?: (api: TutorialGameApi) => void
}

/** V3: TutorialGame imperatyvus API — leidžia direktoriui saugiai keisti mūšio būseną. */
export type TutorialGameApi = {
  /** Pritaiko mutaciją dabartinei būsenai (clone → fn → commit su reakcijų vartais). */
  mutate: (fn: (g: GameState) => void) => void
  /**
   * Atidaro (arba uždaro, kai `null`) DETALIĄ kortos peržiūrą pagal vardą —
   * pamoka gali „parodyti" kortą kalbėdama apie ją, nedažant visos rankos.
   * Ieškoma rankoje, tada savo ir priešo lentoje.
   */
  inspectCard: (cardName: string | null) => void
  /** 919: suskleidžia ranką (kad žaidėjas pats ją išskleistų); įsiminto pasirinkimo nekeičia. */
  collapseHand: () => void
}

/** Admin poligonas (/admin/playground): saugus „smėlio dėžės" sluoksnis.
 *  Prop'o nepadavus — elgesys 100% nepakitęs (zero regression). */
export type SandboxHooks = {
  /** Perrašo ką tik sukurtą kovą (kaladė / ranka / auksas / lenta). */
  applySetup?: (g: GameState) => void
  /** Priešas nieko nedaro — tik baigia ėjimą (manekenų testavimui). */
  passiveAi?: boolean
}

type Props = { deckId: string; deckName: string; onClose: () => void; ranked?: boolean; onRankedResult?: (r: RankedResultPayload) => void; practice?: boolean; opponentDeckId?: string | null; opponentStarterId?: string | null; opponentFaction?: number | null; opponentName?: string; difficulty?: AiDifficulty; /** Praktika (PvE): kovos rezultatas – pvz. naujoko pergalių skaitikliui. */ onPracticeResult?: (won: boolean) => void; /** PvE: varžovo kaladė (Naujokas = starter, Patyręs = pilnas pool'as) – atlygiui. */ opponentDeck?: 'rookie' | 'veteran'; net?: PvPNet; aiStrategy?: AiWeightDelta; /** Botas, kuris kovoje elgiasi kaip žaidėjas: rodom pokalbio burbulą ir jis atrašo (labas/gl/gg). */ botChat?: { name: string }; /** Boto avataro paveikslėlis (tas pats, kurį žaidėjas matė „varžovas rastas" ekrane). */ opponentAvatar?: string | null; /** Atlygio režimo perrašymas (draugiška kova prieš botą = 'unranked'). */ rewardMode?: MatchMode; onCampaignResult?: (r: CampaignBattleResult) => void; onCampaignEvent?: CampaignEventHandler; campaignPaused?: boolean; /** Mokymai: kol true, kovos pradžios vaizdai (monetos metimas, avatarų įėjimas) laukia. */ startHold?: boolean; onCampaignApi?: (api: TutorialGameApi) => void; tutorial?: TutorialHooks; sandbox?: SandboxHooks; /** Kovos formatas: 'classic' = be ŽMK (žala = kortų vertės). Numatyta 'zmk'. */ format?: BattleFormat
  /** Ėjimo laikmatis sekundėmis (turnyre 60). Nurodžius – įjungiamas ir prieš botą. Numatyta PvP/ranked 120. */ turnSeconds?: number
  /** PvP: varžovas taip ir neprisijungė – kova atšaukta be rezultato (939). Nenurodžius – paprastas uždarymas. */ onNoShow?: () => void
  /** Kovai pasibaigus – vienkartinis rezultatas (turnyras). Stebėtojui nekviečiamas. */ onMatchEnd?: (won: boolean) => void
  /** SENAS vedamas mokymas (GUIDED_STEPS + „Nauja mechanika" patarimai). Tik portalo TutorialButton; visur kitur išjungta. */ guided?: boolean }

// ── Duomenų užkrovimas ────────────────────────────────────────────────────────

const ZMK_IMG: Record<string, string> = {
  '+0': '/rules/zmk/card-plus0-sm.webp', '+1': '/rules/zmk/card-plus1-sm.webp', '-1': '/rules/zmk/card-minus1-sm.webp',
  '+2': '/rules/zmk/card-plus2-sm.webp', '-2': '/rules/zmk/card-minus2-sm.webp',
  'x2': '/rules/zmk/card-x2-sm.webp', 'x0': '/rules/zmk/card-x0-sm.webp',
}
/** ŽMK kortos nuotrauka: admin zmk_cards.image_url > taisyklių numatytoji. */
export function zmkImg(g: GameState | null, v: string): string | null {
  return g?.zmkDefs?.[v]?.image_url || ZMK_IMG[v] || null
}

/** Kortų vertimai (EN tekstai + EN PNG) turi būti užkrauti PRIEŠ mapDbCard,
 *  kitaip localizeTutCard grąžina LT (race: greita priešo kaladės užklausa
 *  aplenkdavo card_translations krovimą – EN versijoje DI kortos likdavo LT). */
function withCardI18n<T>(q: PromiseLike<T>): Promise<T> {
  return Promise.all([q, ensureCardTranslations()]).then(([r]) => r)
}

/** Demo kaladė taisyklių puslapiui: subalansuota iš aktyvių DB kortų. */
export const DEMO_DECK_ID = '__demo__'

function buildDemoDeck(cards: Omit<TutCard, 'uid'>[]): TutCard[] {
  const shuffled = [...cards].sort(() => Math.random() - 0.5)
  const units = shuffled.filter((c) => c.type === 'unit')
  const others = shuffled.filter((c) => c.type !== 'unit' && c.type !== 'curse')
  const picked: Omit<TutCard, 'uid'>[] = []
  // ~60% padarų, kad kova būtų gyva
  for (let i = 0; picked.length < 22 && units.length > 0; i++) picked.push(units[i % units.length])
  for (let i = 0; picked.length < 35 && others.length > 0 && i < others.length; i++) picked.push(others[i])
  while (picked.length < 30 && picked.length > 0) picked.push(picked[picked.length % Math.max(1, units.length)])
  return picked.map((c, i) => ({ ...c, uid: `${c.id}-demo-${i}` }))
}

// ── Maža kortos „veido" reprezentacija ───────────────────────────────────────

const STATUS_GLOW: Record<TutStatus, string> = {
  frozen: '#38bdf8', burning: '#fb923c', poisoned: '#84cc16', stunned: '#facc15', silenced: '#a78bfa', blessed: '#fcd34d',
}
const RAIL_PANEL = { background: 'rgba(13,10,20,0.66)', border: '1px solid rgba(240,180,41,0.22)', boxShadow: 'inset 0 0 30px rgba(0,0,0,0.5)' }
// Asset CTA kanonas (commit600-601): button-primary-normal 100%/100%, auto plotis,
// disabled = tas pats asset grayscale. Naudojamas pick scenose ir pasirinkimo popup'uose.
const ASSET_BTN = (disabled = false): React.CSSProperties => ({
  width: 'auto', minWidth: 220, maxWidth: '92vw', textAlign: 'center',
  font: '800 13px var(--rvn-font-display)', letterSpacing: 2.5, textTransform: 'uppercase',
  color: disabled ? '#8a8494' : '#f6e8c6',
  background: "url('/ravenof-ui/buttons/button-primary-normal.png') center / 100% 100% no-repeat",
  filter: disabled ? 'grayscale(1) brightness(0.55)' : 'none',
  padding: '13px 34px', border: 0, cursor: disabled ? 'default' : 'pointer',
  textShadow: '0 1px 4px rgba(0,0,0,.8)', transition: 'filter 0.18s ease',
})
// ── V3 mokymai: close-up kameros wrapper ────────────────────────────────────
// Overlay (TutorialOverlay) rašo `transform` TIESIAI į šį div'ą. Būtinai
// ATSKIRAS elementas (ne board root su framer-motion ir ne portalo šaknis su
// rvn-field-quake) — transform konfliktų kanonas.
function TutZoomWrap({ active, children }: { active: boolean; children: React.ReactNode }) {
  if (!active) return <>{children}</>
  return (
    <div data-tut-zoomwrap style={{ flex: '1 1 auto', minHeight: 0, display: 'flex', flexDirection: 'column', transformOrigin: '0 0' }}>
      {children}
    </div>
  )
}

const ICON_BASE = "/icons/status/"
const STATUS_ICON: Record<TutStatus, string> = {
  frozen: 'frozen', burning: 'burning', poisoned: 'poison', stunned: 'stunned', silenced: 'silenced', blessed: 'light',
}

const CARD_BACK_SRC: Record<'plain' | 'curse' | 'zmk', string> = {
  plain: '/card-backs/v2/cb-default.webp', curse: '/card-backs/curse.webp', zmk: '/card-backs/zmk.webp',
}
// Pasirinkta (equipped) kortų nugarėlė — nustatoma TutorialGame mount'e; 'plain'
// nugarėlės rodo ją vietoj default back.webp. PvP: varžovo elementai (owner='opp')
// rodo JO nugarėlę, gautą per broadcast 'skin' (senas klientas — tyliai ignoruoja).
let EQUIPPED_BACK: SkinVisual | null = null
let OPP_BACK: SkinVisual | null = null
/** Log raktai, reiškiantys „iškviesta efektu" (ne iš rankos) – kino/FX atrankai. */
/**
 * Iškvietimo choreografija v3 šiai kortai (fxStage – juda pati korta).
 * null → senas kelias (spyruoklė + dulkės), kad paprastos kortos nelėtintų tempo.
 * Prioritetas: admin `summonFx` → senas `summonEffect` (artimiausias atitikmuo) →
 * Legendinė / čempionas gauna frakcijos numatytąjį.
 */
function summonFxFor(c: TutCard | null | undefined): SummonFxId | null {
  if (!c) return null
  const g = c.gameplay
  if (g?.summonCinematic?.enabled) return null   // kino pop-up uždengia lauką – nedubliuojam
  if (g && isSummonFxId(g.summonFx)) return g.summonFx
  if (g?.summonEffect && LEGACY_SUMMON_MAP[g.summonEffect]) return LEGACY_SUMMON_MAP[g.summonEffect]
  if (c.type === 'champion' || /legend/i.test(c.rarityName ?? '')) return factionSummonFx(c.factionName)
  return null
}
/** Skrydžio trukmė iki smūgio, kai efektas atėjo per sceną (Kovos šūksnis / ŽMK) – scena laiką jau parodė. */
const SCENE_PROJ_MS = 440
/** Sunaikinimas po žalos skrydžio: tiek ms PO smūgio (telpa ilgiausias hit-stop, 85 ms) korta subyra. */
const DEATH_AFTER_HIT_MS = 90
/** Čempiono gebėjimo FX: admin parinktas (`skills[i].fx`) → numatytasis pagal čempiono vardą. Kino pop-up jį išjungia. */
function skillFxFor(c: TutCard | null | undefined, skillIndex: number): SkillFxId | null {
  if (!c) return null
  const sk = c.gameplay?.championSkillConfig?.skills?.[skillIndex]
  if (sk?.cinematic?.enabled) return null
  if (sk && isSkillFxId(sk.fx)) return sk.fx
  return defaultSkillFx(c.name, skillIndex)
}
/** Tarpas tarp komikso kadrų išslydimo pradžios ir kortos nusileidimo choreografijos starto (ms). */
const COMIC_LAND_GAP = 120
const isUnitSummonEvent = (ev: { t: string; key?: string }) => ev.t === 'play' || (ev.t === 'champion' && (ev.key ?? '').startsWith('battleLog.playChampion'))

const SUMMON_BY_EFFECT_KEYS = new Set([
  'battleLog.summonByEffect', 'battleLog.summonChosen', 'battleLog.raiseFromGrave', 'battleLog.curseRaise',
])

let OPP_BACK_KNOWN = false  // ar varžovas ATSIUNTĖ savo skin (skiriamas „nežinoma" nuo „neturi")
export function setEquippedBack(v: SkinVisual | null) { EQUIPPED_BACK = v }
export function setOppBack(v: SkinVisual | null, known = false) { OPP_BACK = v; OPP_BACK_KNOWN = known }
/** ŽMK kortos nugarėlė skrydžio scenai = tos pusės kaladės nugarėlė. */
function zmkBackUrl(side: Side | undefined): string {
  const skin = side === 'you' ? EQUIPPED_BACK : (OPP_BACK_KNOWN ? OPP_BACK : null)
  return skin?.url ?? CARD_BACK_SRC.plain
}
export function PileBack({ kind, owner = 'me' }: { kind: 'plain' | 'curse' | 'zmk'; owner?: 'me' | 'opp' }) {
  const [ok, setOk] = useState(false)
  const [customFailed, setCustomFailed] = useState(false)
  // opp: žinomas skin (arba žinomas „neturi" -> default). NEŽINOMA -> default
  // nugarėlė, o NE tavo: priešas niekada nerodo tavo kosmetikos.
  const skin = owner === 'me' ? EQUIPPED_BACK : (OPP_BACK_KNOWN ? OPP_BACK : null)
  // ŽMK krūvelė naudoja TĄ PAČIĄ nugarėlę kaip pagrindinė kaladė (tik prakeiksmai turi savo)
  const custom = kind !== 'curse' && !customFailed ? skin : null
  // css-only nugarėlė (gradientas) — be <img>
  if (custom && !custom.url && custom.css) {
    return <div aria-hidden style={{ position: 'absolute', inset: 0, background: custom.css }} />
  }
  const src = custom?.url ?? CARD_BACK_SRC[kind === 'zmk' ? 'plain' : kind]
  return <img src={src} alt="" draggable={false} onLoad={() => setOk(true)}
    onError={() => { if (custom?.url) { setCustomFailed(true); setOk(false) } else setOk(false) }}
    style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: ok ? 1 : 0, transition: 'opacity .2s' }} />
}

// ── Reakcijos skrydis: rAF Bézier lankas, apsivertimas per pirmus 35 %, nusileidimas su bounce + pėdsakas ─
function ReactionFlyer({ card, from, to, side, faceUp }: { card: TutCard | null; from: { x: number; y: number }; to: { x: number; y: number; w: number; h: number }; side: Side; faceUp?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current, ic = inner.current; if (!el || !ic) return
    const W = 92, H = Math.round(W * 4 / 3)
    const x0 = from.x - W / 2, y0 = from.y - H / 2, x1 = to.x - W / 2, y1 = to.y - H / 2
    const cx = (x0 + x1) / 2, cy = Math.min(y0, y1) - 90, T = 560, t0 = performance.now()
    const scEnd = Math.min(to.w / W, to.h / H)
    let raf = 0, lastTrail = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / T), e = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t
      const x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cx + e * e * x1
      const y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cy + e * e * y1
      const flip = faceUp ? 0 : (card ? Math.min(1, t / 0.35) : 1) * 180
      const sc = 1 - (1 - scEnd) * e
      const bounce = t > 0.86 ? 1 + 0.06 * Math.sin((t - 0.86) / 0.14 * Math.PI) : 1
      el.style.transform = `translate(${x}px,${y}px) scale(${sc * bounce}) rotate(${(1 - e) * (side === 'you' ? -8 : 8)}deg)`
      ic.style.transform = `rotateY(${flip}deg)`
      if (now - lastTrail > 45 && t < 0.9) { lastTrail = now; const d = document.createElement('div'); d.className = 'rvn-react-trail'; d.style.left = `${x + W / 2 - 5}px`; d.style.top = `${y + H / 2 - 5}px`; document.body.appendChild(d); window.setTimeout(() => d.remove(), 500) }
      if (t < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [card, from, to, side, faceUp])
  const W = 92, H = Math.round(W * 4 / 3)
  return (
    <div ref={ref} className="absolute left-0 top-0" style={{ width: W, height: H, willChange: 'transform', transformOrigin: '50% 50%', filter: 'drop-shadow(0 8px 18px rgba(0,0,0,0.65))', perspective: 600 }}>
      <div ref={inner} className="relative w-full h-full" style={{ transformStyle: 'preserve-3d' }}>
        <div className="absolute inset-0 rounded-md overflow-hidden" style={{ backfaceVisibility: 'hidden' }}>
          {card ? <MiniCard c={card} w={W} /> : <div className="w-full h-full" style={{ background: 'linear-gradient(145deg, #241a38, #0d0a14)' }} />}
        </div>
        <div className="absolute inset-0 rounded-md overflow-hidden" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)', background: 'linear-gradient(145deg, #241a38, #0d0a14)', border: '1px solid rgba(139,92,246,0.7)' }}>
          <PileBack kind="curse" />
          <span className="absolute inset-0 flex items-center justify-center text-lg opacity-70">⚡</span>
        </div>
      </div>
    </div>
  )
}

// ── Varžovo rankos vėduoklė (kortų nugarėlės; lenkiasi link žvilgsnio – card-back kosmetikai) ─
function OppHandFan({ count, big }: { count: number; big?: boolean }) {
  const [tilt, setTilt] = useState({ x: 0, y: 0 })
  useEffect(() => {
    let raf = 0
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const nx = Math.max(-1, Math.min(1, (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1))
        const ny = Math.max(-1, Math.min(1, (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1))
        setTilt((t) => (Math.abs(t.x - nx) < 0.03 && Math.abs(t.y - ny) < 0.03 ? t : { x: nx, y: ny }))
      })
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => { window.removeEventListener('pointermove', onMove); cancelAnimationFrame(raf) }
  }, [])
  const pw = big ? 44 : 30
  const ph = Math.round(pw * 4 / 3)
  const step = Math.round(pw * 0.42)
  const n = Math.min(count, 6)
  if (count <= 0) {
    return (
      <div data-pile="hand-ai" className="flex flex-col items-center gap-0.5">
        <div style={{ width: pw, height: ph, opacity: 0.4, border: '1px solid rgba(240,180,41,0.3)', borderRadius: 6 }} />
        <span className="text-[8px] uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Ranka</span>
      </div>
    )
  }
  const mid = (n - 1) / 2
  return (
    <div data-pile="hand-ai" className="flex flex-col items-center gap-0.5">
      <div className="relative" style={{ width: pw + (n - 1) * step, height: ph + 10, perspective: 520 }}>
        {Array.from({ length: n }).map((_, i) => {
          const off = i - mid
          const rot = off * 9 + tilt.x * 9
          const tx = off * step
          const ty = Math.abs(off) * 3 - tilt.y * 3
          return (
            <div key={i} className="absolute rounded-md overflow-hidden" style={{ left: '50%', top: 2, width: pw, height: ph, border: '1px solid rgba(240,180,41,0.35)', background: '#0d0a14', transform: `translateX(-50%) translateX(${tx}px) translateY(${ty}px) rotate(${rot}deg)`, transformOrigin: 'bottom center', transition: 'transform 0.18s ease-out', boxShadow: '0 2px 7px rgba(0,0,0,0.55)' }}>
              <PileBack kind="plain" owner="opp" />
            </div>
          )
        })}
        <span className="absolute -bottom-1 right-0 px-1 rounded text-[10px] font-bold" style={{ color: 'var(--gold)', background: 'rgba(0,0,0,0.8)' }}>{count}</span>
      </div>
      <span className="text-[8px] uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>Ranka</span>
    </div>
  )
}

// ── ŽMK pranašumo/nepalankumo traukimas: 2 kortos, nepanaudota subyra į gabalus ──
const zmkCol = (v: string) => (v.startsWith('+') && v !== '+0') ? '#4ade80' : v.startsWith('-') ? '#f87171' : '#f0b429'
function ZmkRollCard({ v, game }: { v: ZmkValue; game: GameState | null }) {
  const img = zmkImg(game, v)
  const c = zmkCol(v)
  return (
    <div className="relative rounded-xl overflow-hidden flex items-center justify-center" style={{ width: 'min(94px,24vw)', aspectRatio: '2.5 / 3.5', border: `2px solid ${c}`, background: '#14101e', boxShadow: `0 0 22px ${c}66` }}>
      {img ? <img src={img} alt={`ŽMK ${v}`} draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        : <span className="font-black text-2xl" style={{ color: c, fontFamily: 'var(--rvn-font-display)' }}>{v.replace('x', '×')}</span>}
    </div>
  )
}
function ZmkRoll({ roll, game }: { roll: { side: Side; a: ZmkValue; b: ZmkValue; picked: ZmkValue; adv: boolean }; game: GameState | null }) {
  const { a, b, picked, adv, side } = roll
  const broken: ZmkValue = picked === a ? b : a
  const bc = zmkCol(broken)
  return (
    <div className="flex flex-col items-center gap-3">
      <span className="px-3 py-1 rounded-full text-xs font-bold" style={{ background: 'rgba(8,6,12,0.92)', border: `1px solid ${adv ? '#4ade80' : '#f87171'}`, color: adv ? '#4ade80' : '#f87171', fontFamily: 'var(--rvn-font-display)', letterSpacing: '0.06em' }}>
        {side === 'you' ? tGlobal('battle.game.yourZmk') : tGlobal('battle.game.enemyZmk')} · {adv ? tGlobal('battle.game.favorable') : tGlobal('battle.game.unfavorable')}
      </span>
      <div className="flex items-center gap-5">
        {/* Panaudota – lieka, padidėja, švyti */}
        <motion.div initial={{ scale: 0.4, rotateY: 90, opacity: 0 }} animate={{ scale: [0.4, 1, 1.14, 1.1], rotateY: 0, opacity: [0, 1, 1, 1] }} transition={{ duration: 0.7, times: [0, 0.5, 0.8, 1] }} style={{ transformStyle: 'preserve-3d' }}>
          <ZmkRollCard v={picked} game={game} />
          <div className="text-center text-[10px] font-bold mt-1" style={{ color: zmkCol(picked) }}>{tGlobal('battle.game.zmkUsed')}</div>
        </motion.div>
        {/* Nepanaudota – subyra į gabalus */}
        <div className="relative">
          <motion.div initial={{ scale: 0.4, rotateY: -90, opacity: 0 }} animate={{ scale: [0.4, 1, 1, 0.15], opacity: [0, 1, 1, 0], rotate: [0, 0, -7, 12] }} transition={{ duration: 1.0, times: [0, 0.35, 0.55, 1], ease: 'easeIn' }}>
            <ZmkRollCard v={broken} game={game} />
          </motion.div>
          {Array.from({ length: 9 }).map((_, i) => {
            const ang = (i / 9) * Math.PI * 2
            const dist = 60 + (i % 3) * 24
            return (
              <motion.div key={i} className="absolute left-1/2 top-1/2" style={{ width: 9, height: 13, background: bc, borderRadius: 2, boxShadow: `0 0 6px ${bc}` }}
                initial={{ x: -4, y: -6, opacity: 0, scale: 0.5 }}
                animate={{ x: Math.cos(ang) * dist, y: Math.sin(ang) * dist, opacity: [0, 1, 0], rotate: ang * 60, scale: [0.5, 1, 0.3] }}
                transition={{ duration: 0.75, delay: 0.55, ease: 'easeOut' }} />
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function HpVial({ hp, maxHp, scale = 1 }: { hp: number; maxHp: number; scale?: number }) {
  // Ghost sluoksnis (fazė 6): prarasta dalis dar akimirką lieka raudona.
  const ghostHp = useHpGhost(hp)
  const ghostRatio = Math.max(0, Math.min(1, Math.max(ghostHp, hp) / Math.max(1, maxHp)))
  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)))
  const hue = ratio * 120
  const top = `hsl(${hue},88%,58%)`, bot = `hsl(${hue},86%,36%)`
  const crit = hp > 0 && hp <= 10
  const clip = "path('M18 2 L18 15 C 9 18, 4 27, 5 39 C 6 51, 13 57, 23 57 C 33 57, 40 51, 41 39 C 42 27, 37 18, 28 15 L 28 2 C 28 0.6 27 0 23 0 C 19 0 18 0.6 18 2 Z')"
  const inner = (
    <span style={{ position: 'relative', display: 'inline-block', width: 46, height: 60, flex: '0 0 auto',
      filter: crit ? 'drop-shadow(0 0 7px rgba(239,68,68,0.85))' : `drop-shadow(0 0 5px ${top}55) drop-shadow(0 2px 3px rgba(0,0,0,0.5))` }}>
      <span className="hpv2" style={{ clipPath: clip, WebkitClipPath: clip }}>
        {/* prarasta dalis — po HP_GHOST.holdMs susitraukia iki dabartinio lygio */}
        {ghostRatio > ratio && (
          <span className="hpv2-ghost" style={{ height: `${Math.max(2, ghostRatio * 100)}%` }} />
        )}
        <span className="hpv2-liquid" style={{ height: `${Math.max(2, ratio * 100)}%`, background: `linear-gradient(180deg, ${top}, ${bot})` }}>
          <span className="hpv2-wave" style={{ background: top }} />
          <span className="hpv2-wave hpv2-wave2" style={{ background: bot }} />
          {[0, 1, 2].map((i) => <span key={i} className="hpv2-bub" style={{ left: `${28 + i * 20}%`, animationDelay: `${i * 1.1}s`, animationDuration: `${3 + i}s` }} />)}
        </span>
        <span className="hpv2-glass" />
        <span className="hpv2-shine" />
      </span>
      <span style={{ position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)', width: 13, height: 6, borderRadius: '3px 3px 1px 1px', background: 'linear-gradient(180deg,#9a6a3a,#5a3a1c)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.3), 0 1px 2px rgba(0,0,0,0.5)' }} />
      <span style={{ position: 'absolute', top: 31, left: '50%', transform: 'translateX(-50%)', minWidth: 30, height: 17, padding: '0 5px', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'linear-gradient(180deg,#2c2218,#14100a)', borderRadius: 3, borderTop: '1px solid rgba(212,175,55,0.35)', borderBottom: '1px solid rgba(0,0,0,0.7)', borderLeft: '1px solid rgba(0,0,0,0.4)', borderRight: '1px solid rgba(0,0,0,0.4)',
        boxShadow: '0 1px 3px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.06)' }}>
        <span style={{ fontFamily: 'var(--rvn-font-display)', fontWeight: 800, fontSize: hp >= 100 ? 10 : 13, lineHeight: 1, color: crit ? '#ff6b6b' : '#e8c84a', textShadow: '0 1px 1px rgba(0,0,0,0.9)' }}>{Math.max(0, hp)}</span>
      </span>
    </span>
  )
  if (scale === 1) return inner
  return <span style={{ display: 'inline-block', width: 46 * scale, height: 60 * scale, flex: '0 0 auto' }}><span style={{ display: 'inline-block', transformOrigin: 'top left', transform: `scale(${scale})` }}>{inner}</span></span>
}

export type BattleAvatar = { id: string; name: string; imageUrl: string | null; emoji: string | null; videos?: string[]; fit?: { x: number; y: number; zoom: number } | null; emotions?: AvatarEmotions | null }
/** Avataro nuotaika kovoje: veidas (emocija) + efektas ant rėmo. Žr. AVATAR_MOODS. */
export type AvatarMood = 'dmg' | 'bigdmg' | 'cast' | 'attack' | 'loss' | 'win' | 'kill' | 'emoHappy' | 'emoSmug' | 'emoShock'
const AVATAR_MOODS: Record<AvatarMood, { face: AvatarEmotion; hold: number; glow: string }> = {
  dmg:    { face: 'shock', hold: 900,  glow: 'rgba(255,70,60,0.9)' },
  bigdmg: { face: 'angry', hold: 1100, glow: 'rgba(255,70,60,0.95)' },
  cast:   { face: 'happy', hold: 1100, glow: 'rgba(139,92,246,0.9)' },
  attack: { face: 'angry', hold: 900,  glow: 'rgba(255,150,50,0.9)' },
  loss:   { face: 'sad',   hold: 1600, glow: 'rgba(70,90,160,0.7)' },
  win:    { face: 'happy', hold: 1200, glow: 'rgba(242,196,90,0.95)' },
  kill:   { face: 'smug',  hold: 1300, glow: 'rgba(255,150,50,0.9)' },
  // 823: emocijų rato veidai – laikomi ilgiau nei kovos reakcijos
  emoHappy: { face: 'happy', hold: 2200, glow: 'rgba(242,196,90,0.85)' },
  emoSmug:  { face: 'smug',  hold: 2200, glow: 'rgba(255,150,50,0.85)' },
  emoShock: { face: 'shock', hold: 2200, glow: 'rgba(160,190,255,0.85)' },
}

/** Avatar – mūšio HP taikinys: kvadratinis ornate rėmas (frame.png), portretas/idle-video centre, HP ant skydo. */
/** Kuris įėjimo „tick'as" jau suvaidintas kiekvienai pusei (kad perpiešus išdėstymą nesikartotų). */
const _avEnterPlayed: Record<string, number> = {}

export function AvatarFrame({ avatar, hp, maxHp, owner, scale = 1, flash, onVid, dead = false, mood = null, frameUrl = null, enterTick = 0, emote = null }: {
  /** 823: emocijų rato efektas (dalelės / blyksnis); `id` keičiasi kiekvienai emocijai. */
  emote?: { k: string; id: number; vec?: { x: number; y: number } } | null
  /** Kovos pradžios signalas (keičiasi kartą per kovą) → parašo įėjimo efektas. 0 = nevaidinti. */
  enterTick?: number
  /** Žaidėjo pasirinktas rėmelis (kosmetika); null → numatytasis rėmas pagal pusę. */
  frameUrl?: string | null
  avatar: BattleAvatar | null
  hp: number; maxHp: number
  owner: 'player' | 'enemy'
  scale?: number
  flash?: 'hit' | 'heal' | null
  onVid?: (v: string | null) => void
  /** Pralaimėjimo seka: portretas sprogsta ir subyra į šukes (žr. 'win' log įvykį). */
  dead?: boolean
  /** Trumpalaikė nuotaika (veidas + efektas); null → neutralus (arba piktas, kai HP < 30 %). */
  mood?: AvatarMood | null
}) {
  // Combat UI Asset Pack v1.6: rėmas 120×140 (usagePx), portretas po permatomu rėmu
  const size = Math.round(120 * scale)
  const sizeH = Math.round(140 * scale)
  const frameSrc = frameUrl || `/ravenof-ui/combat/avatars/frame-avatar-${owner === 'player' ? 'player' : 'enemy'}.png`
  const portraitCls = frameUrl ? 'combat-avatar-portrait combat-avatar-portrait--cut' : 'combat-avatar-portrait'
  const glow = owner === 'player' ? 'rgba(74,222,128,0.4)' : 'rgba(239,68,68,0.4)'
  const crit = hp > 0 && hp <= maxHp * 0.25
  const videos = avatar?.videos ?? []
  const [vid, setVid] = useState<string | null>(null)
  const [vidReady, setVidReady] = useState(false) // rodom tik nuo pirmo realaus kadro (be play placeholder'io)
  const vidTimer = useRef<number | undefined>(undefined)
  const playRandomVid = () => {
    const src = videos[Math.floor(Math.random() * videos.length)]
    // grojam iš lokalaus blob cache — pasileidžia akimirksniu, be tinklo
    void getCachedVideoUrl(src).then((local) => { setVidReady(false); setVid(local) })
  }
  useEffect(() => {
    setVid(null); setVidReady(false); onVid?.(null)
    if (vidTimer.current) window.clearTimeout(vidTimer.current)
    if (!videos.length) return
    preloadAvatarVideos(videos) // parsiunčiam į Cache Storage mūšio pradžioje
    let alive = true
    vidTimer.current = window.setTimeout(() => { if (alive) playRandomVid() }, 10000 + Math.random() * 20000)
    return () => { alive = false; if (vidTimer.current) window.clearTimeout(vidTimer.current) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [avatar?.id, videos.length])
  const onVidEnd = () => {
    onVid?.(null); setVid(null); setVidReady(false)
    vidTimer.current = window.setTimeout(() => { if (videos.length) playRandomVid() }, 10000 + Math.random() * 20000)
  }
  // watchdog: jei video per 2 s nepradeda groti (pvz., HEVC kodekas, kurio WebView nedekoduoja) — atsisakom be jokių ikonų
  useEffect(() => {
    if (!vid || vidReady) return
    const t = window.setTimeout(() => { if (!vidReady) onVidEnd() }, 2000)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vid, vidReady])
  const fit = avatar?.fit ?? { x: 50, y: 50, zoom: 100 }
  // Portretas talpinamas į rėmo LANGĄ (clip-path sritis ~64×56 % rėmo), ne į visą 120×140 dėžę –
  // anksčiau cover per visą dėžę + langas duodavo ~1.8× „priartintą" veidą. zoom 100 = visas kvadratinis portretas lange.
  const fitStyle: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${fit.x}% ${fit.y}%`, transform: `scale(${Math.max(0.5, fit.zoom / 100)})`, transformOrigin: `${fit.x}% ${fit.y}%` }
  const winStyle: React.CSSProperties = { position: 'absolute', left: '17.8%', top: '12.9%', width: '64.4%', height: '56.1%', overflow: 'hidden' }
  const lowHp = hp > 0 && hp <= maxHp * 0.3
  const moodDef = mood ? AVATAR_MOODS[mood] : null
  // Nauji veidai (sužeistas, pašaipus) – su atsarginiu variantu senesniems avatarams be jų
  const hasFace = (k: Exclude<AvatarEmotion, 'neutral'>) => !!avatar?.emotions?.[k]
  const wantFace: AvatarEmotion = moodDef?.face ?? (lowHp ? 'wounded' : 'neutral')
  const face: AvatarEmotion = wantFace === 'wounded' && !hasFace('wounded') ? 'angry' : wantFace === 'smug' && !hasFace('smug') ? 'happy' : wantFace
  const faceUrl = face === 'neutral' ? null : (avatar?.emotions?.[face] ?? null)
  const emotionKeys = Object.keys(avatar?.emotions ?? {}) as (keyof AvatarEmotions)[]
  const moodGlow = moodDef ? moodDef.glow : lowHp ? 'rgba(255,60,60,0.75)' : glow
  // ── Parašo efektai (819): profilis pagal avataro id; seni avatarai jo neturi → bendri efektai ──
  const fx = avatarFxFor(avatar?.id)
  const reduced = isReducedMotionEnabled()
  const [entering, setEntering] = useState(false)
  const [hitK, setHitK] = useState(0)
  const [bigK, setBigK] = useState(0)
  const [winK, setWinK] = useState(0)
  useEffect(() => {
    if (!enterTick || !fx) return
    if (_avEnterPlayed[owner] === enterTick) return
    const d = owner === 'enemy' ? 550 : 0
    const t1 = window.setTimeout(() => { _avEnterPlayed[owner] = enterTick; setEntering(true) }, d)
    const t2 = window.setTimeout(() => setEntering(false), d + (reduced ? 520 : avEnterMs(fx) + 500))
    return () => { window.clearTimeout(t1); window.clearTimeout(t2) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enterTick, avatar?.id])
  useEffect(() => { if (flash === 'hit') setHitK((k) => k + 1) }, [flash])
  useEffect(() => { if (mood === 'bigdmg') setBigK((k) => k + 1); else if (mood === 'win') setWinK((k) => k + 1) }, [mood])
  const altDefeat = !!fx && fx.defeat !== 'shatter' && !reduced
  return (
    <motion.div
      animate={dead ? { x: [0, -7, 7, -5, 5, -2, 0] } : flash === 'hit' ? { x: [0, -3, 3, -2, 2, 0] } : flash === 'heal' ? { scale: [1, 1.05, 1] } : emote?.k === 'oops' ? { x: [0, -4, 4, -3, 3, 0] } : emote ? { scale: [1, 1.07, 1] } : {}}
      transition={{ duration: dead ? 0.55 : 0.34 }}
      className={'relative pointer-events-none' + (mood ? ` rvn-avmood rvn-avmood-${mood}` : '') + (lowHp && !dead ? ' rvn-av-lowhp' : '')}
      style={{ width: size, height: sizeH, filter: dead ? 'none' : `drop-shadow(0 0 ${mood ? 18 : 14}px ${moodGlow})`, transition: 'filter .25s ease', animation: entering && fx && !dead ? avEnterAnimation(fx, reduced) : undefined }}>
      {fx && <AvatarFxStyles />}
      {fx && entering && !dead && !reduced && <AvEntranceFx p={fx} size={size} />}
      {fx && lowHp && !dead && <AvAura p={fx} size={size} reduced={reduced} />}
      {fx && !dead && !reduced && hitK > 0 && <AvBurst key={'h' + hitK} p={fx} size={size} mode="hit" n={7} seed={hitK} />}
      {fx && !dead && !reduced && bigK > 0 && <AvBurst key={'b' + bigK} p={fx} size={size} mode="hit" n={12} seed={bigK + 50} slow={1.25} />}
      {fx && !dead && !reduced && winK > 0 && <AvVictoryFx key={'w' + winK} p={fx} size={size} />}
      {fx && !dead && !reduced && emote && <AvEmoteFx key={'e' + emote.id} p={fx} size={size} k={emote.k} vec={emote.vec} seed={emote.id % 97} />}
      {dead && altDefeat && fx && (
        <AvDefeatFx p={fx} size={size} composite={<>
          <div className={portraitCls} style={{ background: '#0a0810' }}>
            {avatar?.imageUrl && (
              <div style={winStyle}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={avatar.emotions?.sad ?? avatar.imageUrl} alt="" draggable={false} style={{ ...fitStyle, position: 'absolute', inset: 0 }} />
              </div>
            )}
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={frameSrc} alt="" draggable={false} className="absolute inset-0 w-full h-full select-none" style={{ objectFit: 'contain' }} />
        </>} />
      )}
      {/* portretas / idle-video (po rėmu); žuvus — viskas subyra, lieka tuščia vieta */}
      {!dead && (
        <div className={portraitCls} style={{ background: '#0a0810', zIndex: 1 }}>
          {/* portretas visada apačioje — video uždengia TIK kai jau realiai groja (seamless) */}
          {avatar?.imageUrl
            ? (
              <div className="rvn-av-zoom" style={winStyle}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={avatar.imageUrl} alt={avatar.name} draggable={false} style={{ ...fitStyle, position: 'absolute', inset: 0 }} />
                {/* Emocijų sluoksniai: visi iš anksto įkelti (be mirktelėjimo), matomas tik aktyvus – crossfade 160 ms */}
                {emotionKeys.map((k) => avatar.emotions?.[k] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={k} src={avatar.emotions[k]!} alt="" draggable={false} style={{ ...fitStyle, position: 'absolute', inset: 0, opacity: faceUrl && k === face ? 1 : 0, transition: 'opacity .16s ease' }} />
                ) : null)}
                <div className="rvn-av-tint" />
              </div>
            )
            : <span className="w-full h-full flex items-center justify-center" style={{ fontSize: Math.round(size * 0.22) }}>{avatar?.emoji ?? '\u{1F70F}'}</span>}
          {vid && (
            <video key={vid} src={vid} muted playsInline preload="auto" autoPlay
              poster={avatar?.imageUrl ?? undefined} controls={false} disablePictureInPicture
              ref={(v) => { if (v && v.paused) { void v.play().catch(() => { /* blokuota – liks portretas */ }) } }}
              onPlaying={() => { setVidReady(true); onVid?.(vid) }}
              onEnded={onVidEnd}
              onError={onVidEnd}
              className="absolute"
              style={{ ...fitStyle, ...winStyle, opacity: vidReady ? 1 : 0, transition: 'opacity 0.18s ease' }} />
          )}
          {flash && <div className="absolute inset-0" style={{ background: flash === 'hit' ? 'rgba(239,68,68,0.5)' : 'rgba(34,197,94,0.45)', mixBlendMode: 'screen' }} />}
        </div>
      )}
      {/* ── PRALAIMĖJIMAS: VISAS avataras (rėmas + portretas) sprogsta į 16 šukių ──
          Kiekviena šukė – pilnos kompozicijos (portretas + frame.png) iškarpa, tad
          atrodo, kad subyra visas rėmas. Po animacijos vieta lieka TUŠČIA. */}
      {dead && !altDefeat && (
        <div className="absolute inset-0 pointer-events-none" style={{ zIndex: 6, overflow: 'visible' }}>
          {/* didysis blyksnis */}
          <motion.div className="absolute rounded-full" style={{ inset: '-60%', background: 'radial-gradient(circle, rgba(255,236,180,0.98) 0%, rgba(255,150,50,0.85) 30%, rgba(200,60,20,0.4) 55%, transparent 72%)' }}
            initial={{ opacity: 0, scale: 0.25 }} animate={{ opacity: [0, 1, 0], scale: [0.25, 1.5, 1.9] }} transition={{ duration: 0.75, ease: 'easeOut' }} />
          {/* smūginė banga */}
          <motion.div className="absolute rounded-full" style={{ left: '50%', top: '50%', width: 12, height: 12, marginLeft: -6, marginTop: -6, border: '3px solid rgba(255,200,110,0.95)', boxShadow: '0 0 26px rgba(255,140,40,0.9), inset 0 0 12px rgba(255,180,80,0.7)' }}
            initial={{ scale: 0.3, opacity: 1 }} animate={{ scale: size * 0.22, opacity: 0 }} transition={{ duration: 0.9, ease: 'easeOut' }} />
          {/* 16 šukių (4×4) — rėmas + portretas kartu */}
          {Array.from({ length: 16 }).map((_, i) => {
            const c = i % 4, r = Math.floor(i / 4)
            const sx = Math.sin(i * 12.9898), sy = Math.cos(i * 78.233)
            const spread = size * (1.3 + 0.6 * Math.abs(Math.sin(i * 4.7)))
            const dx = (c - 1.5) / 1.5 * spread + sx * size * 0.22
            const dy = (r - 1.5) / 1.5 * spread + sy * size * 0.18 + size * 0.45  // gravitacija žemyn
            const rot = (sx + sy) * 340 + (i % 2 ? 120 : -120)
            const delay = 0.04 + Math.abs(Math.sin(i * 9.1)) * 0.14
            return (
              <motion.div key={i} className="absolute overflow-hidden" style={{ left: `${c * 25}%`, top: `${r * 25}%`, width: '25%', height: '25%', filter: 'drop-shadow(0 0 7px rgba(255,140,50,0.9))' }}
                initial={{ x: 0, y: 0, opacity: 1, rotate: 0, scale: 1 }}
                animate={{ x: dx, y: dy, opacity: [1, 1, 0.85, 0], rotate: rot, scale: [1, 1.02, 0.75, 0.3] }}
                transition={{ duration: 1.35, delay, ease: [0.16, 0.6, 0.45, 1] }}>
                {/* pilnos kompozicijos kopija, paslinkta taip, kad šukė rodytų savo iškarpą */}
                <div className="absolute" style={{ width: '400%', height: '400%', left: `${-c * 100}%`, top: `${-r * 100}%` }}>
                  <div className={portraitCls} style={{ background: '#0a0810' }}>
                    {avatar?.imageUrl
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={avatar.imageUrl} alt="" draggable={false} style={fitStyle} />
                      : <span className="w-full h-full flex items-center justify-center" style={{ fontSize: Math.round(size * 0.22) }}>{avatar?.emoji ?? '\u{1F70F}'}</span>}
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={frameSrc} alt="" draggable={false} className="absolute inset-0 w-full h-full select-none" style={{ objectFit: 'contain' }} />
                </div>
              </motion.div>
            )
          })}
          {/* žiežirbos */}
          {Array.from({ length: 14 }).map((_, i) => {
            const ang = (i / 14) * Math.PI * 2 + Math.sin(i * 3.3) * 0.5
            const dist = size * (1.1 + 0.8 * Math.abs(Math.cos(i * 5.9)))
            const s = 3 + (i % 3) * 2
            return (
              <motion.span key={'e' + i} className="absolute rounded-full" style={{ left: '50%', top: '50%', width: s, height: s, background: i % 3 === 0 ? '#ffe9a8' : '#ff9a3d', boxShadow: '0 0 8px rgba(255,150,50,0.95)' }}
                initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
                animate={{ x: Math.cos(ang) * dist, y: Math.sin(ang) * dist + size * 0.3, opacity: [1, 1, 0], scale: [1, 0.8, 0.2] }}
                transition={{ duration: 0.85 + (i % 4) * 0.12, delay: 0.02, ease: 'easeOut' }} />
            )
          })}
        </div>
      )}
      {/* ornate rėmas (žuvus — subyrėjęs, nebe rodomas) */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {!dead && <img src={frameSrc} alt="" className="absolute inset-0 w-full h-full select-none" draggable={false} style={{ objectFit: 'contain', zIndex: 2 }} />}
      {/* HP ant apatinio skydo */}
      {!dead && (
        <span className="absolute" style={{ left: '50%', top: '85.7%', transform: 'translate(-50%, -50%)', zIndex: 3,
          fontFamily: 'var(--rvn-font-display)', fontWeight: 800, fontSize: Math.round(size * 0.155), lineHeight: 1,
          color: crit ? '#ff6b6b' : '#d7c7aa', textShadow: '0 1px 2px rgba(0,0,0,0.95), 0 0 6px rgba(0,0,0,0.7)' }}><RollingNumber value={Math.max(0, hp)} /></span>
      )}
    </motion.div>
  )
}

/** Burtų žalos priedas rankoje (tik žalą darantiems burtams; pasyvi aura). */
function spellDmgBonusFor(game: GameState, c: TutCard): number {
  if (c.type !== 'spell') return 0
  const deals = (c.mappings ?? []).some((m) => m.effect === 'damage' || m.effect === 'burn') || !!c.effect?.damage
  if (!deals) return 0
  return auraSpellDamageBonus(game, 'you', c.gameplay?.spellType)
}

// ── Kortos rėmelio spalva pagal TIPĄ (ne retumą) ─────────────────────────────
// Burtai žali, reakcijos violetinės, artefaktai žydri, laukai oranžiniai,
// prakeiksmai raudoni, čempionai auksiniai, padarai – neutralus plienas.
// Retumas kolekcijoje/booster'iuose lieka pagal rarityColor – čia tik kova.
export const CARD_TYPE_COLOR: Record<TutCardType, string> = {
  unit: '#94a3b8',
  spell: '#4ade80',
  artifact: '#38bdf8',
  reaction: '#a78bfa',
  field: '#f97316',
  champion: '#f0b429',
  curse: '#ef4444',
}
export const cardTypeColor = (c: TutCard): string => CARD_TYPE_COLOR[c.type] ?? c.rarityColor

export function MiniCard({ c, w, dim, faceDown, readable, costNow, dmgBonus }: { c: TutCard; w: number; dim?: boolean; faceDown?: boolean; readable?: boolean; costNow?: number; dmgBonus?: number }) {
  const h = Math.round(w * 4 / 3)
  if (faceDown) {
    return (
      <div className="rounded-lg flex items-center justify-center select-none"
        style={{
          width: w, height: h,
          background: 'linear-gradient(145deg, #1a1325, #0d0a14)',
          border: '1.5px solid rgba(240,180,41,0.25)',
          boxShadow: '0 3px 10px rgba(0,0,0,0.6)',
        }}>
        <span className="text-xl opacity-30" style={{ color: 'var(--gold)' }}>🐦‍⬛</span>
      </div>
    )
  }
  // Skaitomas (zoomed) režimas: didesni ženkliukai + pavadinimas ir efekto tekstas ant kortos
  const badge = Math.max(9, Math.round(w * (readable ? 0.085 : 0.1)))
  const nameSize = Math.max(10, Math.round(w * 0.085))
  const textSize = Math.max(9, Math.round(w * 0.064))
  return (
    <div className="relative rounded-lg overflow-hidden select-none"
      style={{
        width: w, height: h,
        background: 'var(--bg-surface)',
        border: '1.5px solid ' + cardTypeColor(c) + '90',
        boxShadow: '0 3px 10px rgba(0,0,0,0.6), 0 0 8px ' + cardTypeColor(c) + '22',
        opacity: dim ? 0.45 : 1,
      }}>
      {c.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={c.image} alt={c.name} draggable={false}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none" />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-1 text-center"
          style={{ background: c.factionColor + '18' }}>
          <span className="text-base opacity-40" style={{ color: c.factionColor }}>⚜</span>
          <span className="leading-tight font-semibold px-0.5" style={{ fontSize: nameSize, color: 'var(--text-secondary)' }}>{c.name}</span>
          {readable && c.effectText && <span className="leading-snug px-0.5 mt-0.5" style={{ fontSize: textSize, color: 'var(--text-muted)', display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{c.effectText}</span>}
        </div>
      )}
      {c.finish && <CardFinishLayer finish={c.finish} mode={readable ? 'full' : 'lite'} seed={c.uid} battle />}
      {(!readable || !c.image) && (<>
        {(() => {
          const cheaper = costNow != null && costNow < c.gold
          const pricier = costNow != null && costNow > c.gold
          const shown = costNow ?? c.gold
          const cc = cheaper ? '#4ade80' : pricier ? '#fbbf24' : 'var(--gold)'
          return <span className="absolute top-0.5 left-0.5 rounded-full font-bold inline-flex items-center" style={{ background: 'rgba(0,0,0,0.85)', color: cc, fontSize: badge, gap: Math.max(1, Math.round(badge * 0.15)), padding: '0 ' + Math.round(badge * 0.4) + 'px', boxShadow: cheaper ? '0 0 6px rgba(74,222,128,0.7)' : undefined }}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/ravenof-ui/combat/currency/coin-gold.png" alt="" draggable={false} style={{ width: badge + 2, height: badge + 2, objectFit: 'contain' }} />{shown}</span>
        })()}
        {dmgBonus != null && dmgBonus > 0 && (
          <span className="absolute top-0.5 right-0.5 rounded font-bold" title={tGlobal('battle.game.spellDamageBonusTip')}
            style={{ background: 'rgba(0,0,0,0.85)', color: '#fb923c', fontSize: badge, padding: '0 ' + Math.round(badge * 0.35) + 'px', boxShadow: '0 0 6px rgba(251,146,60,0.7)' }}>+{dmgBonus}</span>
        )}
        {c.attack !== null && c.type === 'unit' && (
          <StatGem kind="atk" size={gemSize(w)} className="absolute" style={{ left: 2, bottom: 2 }}>{c.attack}</StatGem>
        )}
        {c.health !== null && c.type !== 'spell' && (
          <StatGem kind="hp" size={gemSize(w)} className="absolute" style={{ right: 2, bottom: 2 }}>{c.health}</StatGem>
        )}
      </>)}
    </div>
  )
}

// ── Padaro plytelė kovos lauke ───────────────────────────────────────────────

export function UnitTile({ g, u, w, selected, targetable, picked, canAct, dimmed, awaiting, onClick, hpShown }: {
  g: GameState; u: BoardUnit; w: number
  selected?: boolean; targetable?: boolean; picked?: boolean; canAct?: boolean; dimmed?: boolean
  /** Kovos suksnis laukia taikinio (pendingBattlecry) - korta PULSUOJA, kad zaidejas pastebetu */
  awaiting?: boolean
  onClick?: () => void; hpShown?: number
}) {
  const h = Math.round(w * 4 / 3)
  const hpDisp = hpShown ?? u.hp
  const atk = effectiveAtk(g, u)
  const ring = picked ? '#22c55e' : selected ? '#f0b429' : targetable ? '#ef4444' : canAct ? 'rgba(74,222,128,0.7)' : 'transparent'
  // Statusas, kurio FX skrydis dar nepasiekė kortos, lentoje dar nerodomas (rėmelis, ikona, idle VFX) –
  // variklio būsena jau pritaikyta, bet žaidėjas turi pamatyti: skrydis → smūgis → statusas.
  const [, holdTick] = useState(0)
  useEffect(() => subscribeIdleHold(u.uid, () => holdTick((n) => n + 1)), [u.uid])
  const activeStatuses = (Object.keys(u.statuses) as TutStatus[]).filter((st) => !isStatusIdleHeld(u.uid, st))
  const sGlow = activeStatuses.length ? STATUS_GLOW[activeStatuses[0]] : null
  // Status VFX idle sąrašas (statusai + kortos flag'ai)
  const vfxActive: VfxStatusId[] = [
    ...activeStatuses,
    ...(u.shield ? ['shield' as const] : []),
    ...(u.stealth ? ['stealth' as const] : []),
    ...(u.control ? ['control' as const] : []),
    ...(!u.statuses.silenced && (u.card.keywords.includes('taunt') || !!u.auraKw?.includes('taunt')) ? ['taunt' as const] : []),
  ]
  // Ikonų sąrašas (vieninga eilė; >4 sutraukiama)
  const tokenList: { title: string; node: React.ReactNode }[] = [
    ...(u.doomTurnEnd ? [{ title: tGlobal('battle.game.doomToken'), node: <Token key="doom" title={tGlobal('battle.game.doomToken')} color="#c65563">💀</Token> }] : []),
    ...(u.control ? [{ title: statusName('control'), node: <Token key="ctl" title={u.control.kind === 'endOfTurn' ? tGlobal('battle.game.controlEndOfTurn') : tGlobal('battle.game.controlUntilNextTurn')} color="#e879f9">🧠</Token> }] : []),
    ...(u.shield ? [{ title: statusName('shield'), node: <Token key="sh" title={statusTooltip('shield')} color="#fcd34d" icon={ICON_BASE + 'shield_magic.webp'}>✦★</Token> }] : []),
    ...(u.stealth ? [{ title: statusName('stealth'), node: <Token key="st" title={statusTooltip('stealth')} color="#a78bfa" icon={ICON_BASE + 'stealth.webp'}>◑</Token> }] : []),
    ...((!u.statuses.silenced && u.card.keywords.includes('taunt')) ? [{ title: statusName('taunt'), node: <Token key="tn" title={statusTooltip('taunt')} color="#c9882f" icon={ICON_BASE + 'taunt.webp'}>⊙</Token> }] : []),
    ...((!u.statuses.silenced && (u.card.keywords.includes('sprint') || !!u.auraKw?.includes('sprint')) && u.summonedOnTurn === g.globalTurn) ? [{ title: statusName('sprint'), node: <Token key="sp" title={statusTooltip('sprint')} color="#5fae6a" icon={ICON_BASE + 'sprint.webp'}>»</Token> }] : []),
    ...activeStatuses.map((st) => ({ title: statusName(st), node: <Token key={st} title={statusTooltip(st)} color={STATUS_GLOW[st]} icon={ICON_BASE + STATUS_ICON[st] + '.webp'}>{STATUS_META[st].icon}</Token> })),
  ]
  return (
    <motion.button
      layout
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.6, opacity: 0 }}
      onClick={onClick}
      className="relative rounded-lg overflow-visible select-none"
      style={{ width: w, height: h, cursor: onClick ? 'pointer' : 'default', opacity: dimmed ? 0.4 : 1, filter: dimmed ? 'grayscale(0.7)' : undefined, transition: 'opacity 0.2s, filter 0.2s' }}
    >
      {picked && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/ravenof-ui/combat/targeting/badge-target-selected.png" alt="" aria-hidden draggable={false}
          className="absolute -top-2 -right-2 z-30 pointer-events-none select-none"
          style={{ width: 26, height: 26, objectFit: 'contain' }} />
      )}
      <div className={'absolute inset-0 rounded-lg overflow-hidden' + (awaiting ? ' rvn-bc-await' : '')}
        style={{
          background: 'var(--bg-surface)',
          border: u.isChampion ? '2px solid #f0b429' : '1.5px solid ' + cardTypeColor(u.card) + '90',
          boxShadow: ring !== 'transparent'
            ? `0 0 0 2px ${ring}, 0 0 14px ${ring}`
            : sGlow ? `0 0 0 2px ${sGlow}cc, 0 0 16px ${sGlow}aa`
            : '0 3px 10px rgba(0,0,0,0.6)',
        }}>
        {u.card.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={u.card.image} alt={u.card.name} draggable={false}
            className="absolute inset-0 w-full h-full object-cover pointer-events-none" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-0.5 px-1 text-center"
            style={{ background: u.card.factionColor + '18' }}>
            <span className="text-base opacity-40" style={{ color: u.card.factionColor }}>{u.isChampion ? '⚜' : '🜏'}</span>
            <span className="text-[8px] leading-tight font-semibold" style={{ color: 'var(--text-secondary)' }}>{u.card.name}</span>
          </div>
        )}
        {u.card.finish && <CardFinishLayer finish={u.card.finish} mode="lite" seed={u.uid} battle />}
        {/* stat juosta */}
        <div className="absolute bottom-0 inset-x-0 flex justify-between items-end px-0.5 pb-0.5" style={{ lineHeight: 0 }}>
          {!u.isChampion ? (
            <StatGem kind={atk > (u.card.attack ?? 0) ? 'buff' : 'atk'} size={gemSize(w)}>{atk}</StatGem>
          ) : (
            <StatGem kind="gold" size={gemSize(w)}>F{u.phase}</StatGem>
          )}
          <motion.span key={hpDisp} initial={{ scale: 1.55 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 600, damping: 17 }}
            style={{ display: 'flex', lineHeight: 0 }}>
            <StatGem kind={hpDisp < u.maxHp ? 'hpDmg' : 'hp'} size={gemSize(w)}>{hpDisp}</StatGem>
          </motion.span>
        </div>
      </div>
      {/* ── Status VFX sluoksnis (idle + one-shot; inkaruota prie kortos) ── */}
      <CardStatusVfxLayer uid={u.uid} active={vfxActive} />
      {/* žetonai: būsenos + skydas + sėlinimas + pasišaipymas (>4 → +N su bendru tooltip) */}
      <div className="absolute -top-2 inset-x-0 flex justify-center gap-0.5 pointer-events-none flex-wrap" style={{ zIndex: 30 }}>
        {tokenList.slice(0, 4).map((tk) => tk.node)}
        {tokenList.length > 4 && (
          <Token title={tokenList.slice(4).map((tk) => tk.title).join(' · ')} color="#f0b429">+{tokenList.length - 4}</Token>
        )}
      </div>
    </motion.button>
  )
}

export function Token({ children, title, color, icon }: { children: React.ReactNode; title: string; color?: string; icon?: string }) {
  if (icon) {
    return (
      <span title={title} className="inline-flex items-center justify-center" style={{ width: 20, height: 20, filter: color ? `drop-shadow(0 0 4px ${color}cc)` : 'drop-shadow(0 1px 2px rgba(0,0,0,0.7))' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={icon} alt={title} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
      </span>
    )
  }
  return (
    <span title={title}
      className="inline-flex items-center justify-center rounded-full text-[10px] leading-none"
      style={{
        minWidth: 17, height: 17, padding: '0 3px',
        background: color ? `radial-gradient(circle at 35% 30%, ${color}55, #14101e)` : 'radial-gradient(circle at 35% 30%, #2a2138, #14101e)',
        border: '1px solid ' + (color ? color + 'cc' : 'rgba(240,180,41,0.5)'),
        boxShadow: color ? `0 0 6px ${color}aa` : '0 1px 4px rgba(0,0,0,0.7)',
        color: color ?? 'var(--gold)',
      }}>
      {children}
    </span>
  )
}

// ── Pagrindinis komponentas ───────────────────────────────────────────────────

type SelectMode =
  | { kind: 'attacker'; uid: string }
  | { kind: 'battlecry'; uid: string }
  | { kind: 'champ'; uid: string; skillIndex: number; need?: number; picked?: TargetRef[]; step?: number; done?: TargetRef[] }
  | { kind: 'spell'; uid: string; picked?: TargetRef | null; slot?: number }
  | { kind: 'sacrifice'; cardUid: string; origin: { x: number; y: number } | null; unit: string | null; handAllowed: boolean }
  | { kind: 'discard' }
  | { kind: 'spellMulti'; uid: string; need: number; picked: TargetRef[]; slot?: number }
  | { kind: 'lastwish'; need: number; picked: TargetRef[] }
  | null

/** Grąžina sužaidimo/iškvietimo mapping'ą, kuriam žaidėjas turi pasirinkti taikinį (arba null). */
function selectionMappingFor(c: TutCard): EffectMapping | null {
  for (const m of (c.mappings ?? [])) {
    const t = m.trigger
    const isEntry = c.type === 'spell' ? (t === 'onCast' || t === 'onPlay') : (t === 'onSummon' || t === 'onPlay')
    if (isEntry && mappingNeedsSelection(m)) return m
  }
  return null
}

/** Galiojantys pavieniai taikiniai (TargetRef) burto mapping'ui (be lauko/sėlinimo). */
function spellTargetRefs(game: GameState, side: Side, m: EffectMapping): TargetRef[] {
  const out: TargetRef[] = []
  // Filtrai (sužeisti / potipis / frakcija / būsena) taikomi ir čia — kitaip UI
  // leistų pažymėti taikinį, kurio efektas vis tiek nepaveiktų.
  for (const t of applyTargetFilters(game, m, resolveMappingTargets(game, side, m))) {
    if (t.kind === 'field') continue
    if (t.kind === 'unit' && t.side === 'ai') { const u = game.ai.units.find((x) => x?.uid === t.uid); if (u?.stealth) continue }
    out.push(t as TargetRef)
  }
  return out
}

/** 928: taikinys nulemtas PAČIOS KORTOS (tik žaidėjas arba pati korta), ne lentos būsenos – rinktis nėra ko.
 *  Visais kitais atvejais žaidėjas taiko pats, NET jei šiuo metu galimas tik vienas taikinys. */
const FIXED_TARGETS = ['self', 'selfUnit', 'ownPlayer', 'enemyPlayer']
function isFixedTarget(m: EffectMapping, avail: number): boolean {
  const types: string[] = m.targetTypes?.length ? m.targetTypes : [m.target]
  return avail === 1 && types.every((x) => FIXED_TARGETS.includes(x))
}

/** 939: čempiono gebėjimo pasirinkimai iš eilės (pvz. Galdrianas: savas padaras, tada priešo). Dalys, kurioms nėra taikinių, praleidžiamos. */
function champSteps(game: GameState, mappings: EffectMapping[]): { m: EffectMapping; need: number }[] {
  return mappings.filter((m) => mappingNeedsSelection(m)).flatMap((m) => {
    const avail = spellTargetRefs(game, 'you', m).length
    if (avail === 0 || isFixedTarget(m, avail)) return []
    const n = Math.max(1, m.hitCount ?? 1)
    return [{ m, need: m.repeatHits ? n : Math.min(n, avail) }]
  })
}

/** Unikalus TargetRef raktas (palyginimui/pažymėjimui). */
function targetRefKey(t: TargetRef): string {
  return t.kind + ':' + ('uid' in t ? t.uid : t.side)
}

// ── Drag & drop (Hearthstone tipo) ───────────────────────────────────────────
type DragState = { card: TutCard; uid: string; targeted: boolean; origin: { x: number; y: number }; x: number; y: number; mode: 'card' | 'arrow'; attackUid?: string }

function cardDropZoneOf(c: TutCard): 'unit' | 'spell' | 'artifact' | 'field' | 'reaction' {
  if (c.type === 'spell') return 'spell'
  if (c.type === 'artifact') return 'artifact'
  if (c.type === 'field') return 'field'
  if (c.type === 'reaction') return 'reaction'
  return 'unit'
}
/** Ar kortai (sužaidžiant) reikia rankiniu būdu rinktis taikinį? */
function cardNeedsTarget(game: GameState, c: TutCard): boolean {
  const sm = selectionMappingFor(c)
  // 928: taikoma ir tada, kai galimas tik vienas taikinys. Be taikymo – tik kai taikinių nėra
  // arba jį nulemia pati korta (pvz. „pagydyk savo žaidėją"; taikinį įstato onHandCardClick).
  if (sm) { const n = spellTargetRefs(game, 'you', sm).length; return n > 0 && !isFixedTarget(sm, n) }
  return (c.type === 'spell' || (c.type === 'unit' && c.keywords.includes('battlecry'))) && !!c.effect?.targeted
}

export function TutorialGame({ deckId, deckName, onClose, practice = false, botChat, rewardMode, opponentAvatar = null, opponentDeckId = null, opponentStarterId = null, opponentFaction = null, opponentName, difficulty = 'normal', onPracticeResult, opponentDeck, net , ranked = false, onRankedResult, aiStrategy, onCampaignResult, onCampaignEvent, campaignPaused, startHold = false, onCampaignApi, tutorial, sandbox, format = 'zmk', turnSeconds, onMatchEnd, guided = false, onNoShow }: Props) {
  const t = useT()
  const tc = useContent()
  const [game, setGame] = useState<GameState | null>(null)
  // Klaidų pranešimo kontekstas: režimas, ėjimas, paskutiniai 40 žurnalo įrašų (žr. lib/digital/bugReport)
  const [bugOpen, setBugOpen] = useState(false)
  useEffect(() => {
    if (!game) { setBugGameContext(null); return }
    try {
      setBugGameContext({
        mode: ranked ? 'ranked' : net ? 'pvp' : practice ? 'practice' : 'pve',
        matchId: net?.matchId ?? clientMatchIdRef.current ?? null,
        turn: game.globalTurn, active: game.active, opponent: opponentName ?? null,
        log: game.log.slice(-40).map((e) => { try { return `[${e.side}] ${eventText(e)}` } catch { return `[${e.side}] ${e.t}` } }),
        extra: { winner: game.winner, youHp: game.you.hp, aiHp: game.ai.hp, youHand: game.you.hand.length, youGold: game.you.gold, field: game.field?.card?.name ?? null, pending: [game.pendingChoice && 'choice', game.pendingSummon && 'summon', game.pendingPeek && 'peek'].filter(Boolean) },
      })
    } catch { /* kontekstas – tik pagalbinis */ }
  }, [game, ranked, practice, net, opponentName])
  useEffect(() => () => setBugGameContext(null), [])
  // Server-authoritative PvP (NEXT_PUBLIC_PVP_SERVER_URL arba net.server): serveris = host'as,
  // abu klientai elgiasi kaip svečiai (siunčia veiksmus, gauna 'state').
  const serverMode = !!net && (!!net.server || !!pvpServerUrl())
  const isHost = !!net?.isHost && !serverMode

  // Kovos fono muzika (grįžus į meniu – menu tema)
  useEffect(() => {
    startBattleMusic()
    return () => { startMenuMusic() }
  }, [])
  const isGuest = !!net && !isHost
  const vsRemote = !!net
  const spectator = !!net?.spectator
  const loadOpp = practice || isHost || !!opponentDeckId || !!opponentStarterId || !!opponentFaction  // priešą kraunam ir kai nurodytas opponentDeckId/Faction (pvz. tutorial guided mūšis su GUIDED_STEPS)
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [deckCards, setDeckCards] = useState<TutCard[] | null>(null)
  const [oppCards, setOppCards] = useState<TutCard[] | null>(null)
  /** PvP host: iš kur varžovo kaladė – 'db' (patikima), 'client' (atsiuntė varžovas, sena DB) ar dar neaišku. */
  const oppDeckSrcRef = useRef<'pending' | 'db' | 'client'>('pending')
  const oppDeckSentRef = useRef<TutCard[] | null>(null)
  const [zmkDefs, setZmkDefs] = useState<ZmkCardDef[] | null>(null)
  const [curseCards, setCurseCards] = useState<TutCard[]>([])
  // Priešo NUOSAVA prakeiksmų šoninė kaladė (null = nežinoma → senas elgesys:
  // bendras pool'as su žaidėju; [] = priešas prakeiksmų neturi).
  const [oppCurseCards, setOppCurseCards] = useState<TutCard[] | null>(null)
  const [extrasLoaded, setExtrasLoaded] = useState(false)
  const [stepIdx, setStepIdx] = useState((!guided || practice || !!net || tutorial?.active) ? GUIDED_STEPS.length : 0)
  const [tipQueue, setTipQueue] = useState<TipKey[]>([])
  const [select, setSelect] = useState<SelectMode>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [zmkFlash, setZmkFlash] = useState<{ placed: { v: string; side: Side; x: number; y: number }[]; n: number } | null>(null)
  const [zmkRoll, setZmkRoll] = useState<{ id: number; side: Side; a: ZmkValue; b: ZmkValue; picked: ZmkValue; adv: boolean } | null>(null)
  // ŽMK 'draw' režimas: eilė kortų, kurias žaidėjas atverčia pats
  const [zmkPending, setZmkPending] = useState<{ v: string; side: Side; revealed: boolean }[]>([])
  /** ŽMK ×2 / ×0 prezentacija (fazė 7) ir po jos einantis specialus permaišymas. */
  const [zmkSpecial, setZmkSpecial] = useState<{ id: number; kind: ZmkSpecialKind; side: Side } | null>(null)
  const [zmkReshuffle, setZmkReshuffle] = useState<{ id: number; side: Side } | null>(null)
  // Prakeiksmo aktyvacijos overlay
  const [cardFlash, setCardFlash] = useState<{ card: TutCard | null; cards?: (TutCard | null)[]; title: string; tag: string | null; color: string } | null>(null)
  // „Showcase": prieš efektą kortos miniatiūra atskrenda į centrą, padidėja iki ~40% ekrano,
  // 1 s parodoma ir dingsta (burtai iš rankos / prakeiksmai nuo kaladės / reakcijos iš zonos).
  const [showcases, setShowcases] = useState<{ id: number; card: TutCard | null; from: { x: number; y: number }; kind: 'spell' | 'curse' | 'reaction' }[]>([])
  // Paskutinio veiksmo RANKA pasirinkti keli taikiniai → FX režimas „po projektilą kiekvienam" (ne zona)
  const chosenTargetsRef = useRef<TargetRef[] | null>(null)
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Monetos metimo animacija (žalia/raudona)
  const [coinAnim, setCoinAnim] = useState<{ side: Side; coin: 'green' | 'red' } | null>(null)
  const coinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Pilno lauko summon efektas
  const [boardFx, setBoardFx] = useState<{ type: SummonEffectType; x: number; y: number; key: number } | null>(null)
  const fxRef = useRef<BattleFxHandle>(null)
  // ── fxStage (v3): iškvietimo choreografijos + skrydis→smūgis. Lentos purtymas ir garsas eina per esamas sistemas. ──
  const summonV3Ref = useRef<Set<string>>(new Set())   // uid'ai, kurių nusileidimą groja fxStage (cardLand dulkės praleidžiamos)
  const summonBusyUntilRef = useRef(0)                  // performance.now() laikas, iki kurio lauke dar leidžiasi iškviesta korta
  // Efekto ŠALTINIS tarp įvykių paketų: scenų vartai (Kovos šūksnis, ŽMK) efektą atneša ATSKIRU paketu,
  // kuriame nebėra `play`/`spell` įvykio – be šito skrydis neturėtų iš kur prasidėti (likdavo tik smūgis).
  const carrySrcRef = useRef<{ src: { side: Side; uid?: string }; card: TutCard | null; kind: 'attack' | 'ability'; skill: SkillFxId | null; at: number } | null>(null)
  const fxHooksRef = useRef<FxHooks>({
    shake: (m) => { if (m >= 3) fxRef.current?.shakeBoard(m >= 10 ? 'hard' : 'soft') },
    land: (pw) => { playBattleSound('impact', Math.min(0.6, 0.2 + pw * 0.025)) },
  })
  useEffect(() => () => { fxStage.stop() }, [])
  /** Reakcijos grandinės sluoksnis + vartų būsena (žr. „Reakcijos grandinės vartai"). */
  const chainRef = useRef<ReactionChainHandle>(null)
  const sceneRef = useRef<SceneFxHandle>(null)   // ŽMK skrydis + raktažodžių scenos (vartai kaip reakcijų)
  const chainGateActiveRef = useRef(false)
  /** 930: mokymų įvykiai, sukaupti kol groja scena (atiduodami direktoriui jai pasibaigus). */
  const tutEventBufRef = useRef<GameEvent[]>([])
  /** 930: direktoriaus / kampanijos `mutate`, iškviestos scenos metu – pritaikomos po jos, kad galutinė būsena jų neperrašytų. */
  const pendingMutationsRef = useRef<((g: GameState) => void)[]>([])
  const mutateRef = useRef<((fn: (g: GameState) => void) => void) | null>(null)
  const arenaRef = useRef<ArenaKey>(randomArena())
  /** Boto nugarėlė – atsitiktinė kiekvienai kovai, nepriklausoma nuo tavosios. */
  const botBackRef = useRef<SkinVisual>(randomBotCardBack())
  // Kosmetika kovoje: pasirinkta nugarėlė (modulio kintamasis) + lentos fonas
  const [boardSkinUrl, setBoardSkinUrl] = useState<string | null>(null)
  useEffect(() => {
    const apply = (sk: { cardBack: SkinVisual | null; board: SkinVisual | null } | null) => {
      if (!sk) return
      setEquippedBack(sk.cardBack)
      setBoardSkinUrl(sk.board?.url ?? null)
      setSkinTick((t) => t + 1)
    }
    apply(cachedBattleSkins())
    // Botas/DI: sava atsitiktinė nugarėlė šiai kovai (PvP – per broadcast 'skin').
    if (!net) { setOppBack(botBackRef.current, true); setSkinTick((t) => t + 1) }
    getEquippedBattleSkins().then((sk) => {
      apply(sk)
      // jei PvP kanalas jau atidarytas — pranešam varžovui savo nugarėlę
      try { channelRef.current?.send({ type: 'broadcast', event: 'skin', payload: { back: sk.cardBack } }) } catch { /* */ }
    }).catch(() => {})
  }, [])
  const [, setSkinTick] = useState(0)

  // Projectile animacijos
  // projectileType → FX elemento variantas (heal/poison/necrotic/curse trail+impact)
  const projVariant = (proj?: string | null): AoeVariant | undefined =>
    proj === 'arrow' ? 'arrow' : proj === 'fireball' ? 'fire' : proj === 'lightning' ? 'lightning' : proj === 'freezeBurst' ? 'ice'
      : proj === 'stunBurst' ? 'lightning' : proj === 'poisonGlob' ? 'poison' : proj === 'darkCurse' ? 'curse'
      : proj === 'healingGlow' ? 'heal' : undefined
  const [impacts, setImpacts] = useState<{ id: number; x: number; y: number; emoji: string }[]>([])
  // Rankos padidinimas
  const [handExpanded, setHandExpanded] = useState(false)
  // Sutrauktas tutorial popup
  const [popupCollapsed, setPopupCollapsed] = useState(false)
  // Tutorial pagalbos auksas suteiktas tik kartą
  const grantedGoldRef = useRef(false)
  const [inspect, setInspect] = useState<TutCard | null>(null)
  // V3 mokymai: hook'ai per ref — kad callback'ai (openInspectHeld) nepersikurtų
  // ir kad mokymų pranešimai niekada nedalyvautų kovos priklausomybėse.
  const tutorialRef = useRef<TutorialHooks | undefined>(tutorial)
  useEffect(() => { tutorialRef.current = tutorial }, [tutorial])
  /** Gyva mūšio būsena imperatyviam API (kad callback'ai liktų stabilūs). */
  const gameLiveRef = useRef<GameState | null>(null)
  // ── „Laikai – matai": jei detali peržiūra atidaryta LAIKANT pirštą (long-press
  // ranka/lentoje/popup'e), ji uždaroma vos pirštą atleidus (pointerup BET KUR).
  // Atidaryta bakstelėjimu/desktop click'u (logas, pileView, contextmenu) – lieka
  // iki uždarančio bakstelėjimo, kaip anksčiau. Tempimas į lentą peržiūrą uždaro
  // atskirai (drag-start → setInspect(null)).
  const inspectHeldRef = useRef(false)
  // Tempiant korta i lenta perziura NEBEuzdaroma (zaidejo prasymas 2026-08-16):
  // ji „prisišvartuoja" prie kairio krasto — matai efekta renkantis taikini,
  // o lentos neuzstoja (pointer-events-none). Atleidus pirsta uzsidaro kaip iprastai.
  const [inspectDocked, setInspectDocked] = useState(false)
  const openInspectHeld = useCallback((card: TutCard) => { inspectHeldRef.current = true; setInspectDocked(false); setInspect(card); try { tutorialRef.current?.onInspect?.(card) } catch { /* mokymai niekada nelaužia kovos */ } }, [])
  useEffect(() => { if (!inspect) setInspectDocked(false) }, [inspect])
  // V3 mokymai: „pažink kortą" žingsnis baigiasi UŽDARIUS peržiūrą (grįžus į lauką),
  // o ne ją atidarius — kitaip pamoka nušoka į kitą žingsnį kortai dar esant ekrane.
  const prevInspect = useRef<TutCard | null>(null)
  useEffect(() => {
    const prev = prevInspect.current
    prevInspect.current = inspect
    // Peržiūra atidaryta BET KURIUO būdu (ir dešiniu pelės klavišu, ne tik palaikius) – mokymų
    // „pažink kortą" žingsnis turi tai užskaityti; kitaip kompiuteryje jis stringa iki „Įstrigo?".
    if (!prev && inspect) { try { tutorialRef.current?.onInspect?.(inspect) } catch { /* mokymai niekada nelaužia kovos */ } }
    if (prev && !inspect) { try { tutorialRef.current?.onInspectEnd?.(prev) } catch { /* mokymai niekada nelaužia kovos */ } }
  }, [inspect])
  useEffect(() => {
    if (!inspect) { inspectHeldRef.current = false; return }
    if (!inspectHeldRef.current) return
    const close = () => { inspectHeldRef.current = false; setInspect(null) }
    // pointercancel (narsykle pereme gesta rankos slinkimui) - perziuros NEuzdarom iskart:
    // ji lieka, kol zaidejas bakstels bet kur (playtest: pranyksta nors pirsto neatleidziu).
    const onCancel = () => {
      window.removeEventListener('pointerup', close, true)
      window.setTimeout(() => window.addEventListener('pointerdown', close, true), 0)
    }
    window.addEventListener('pointerup', close, true)
    window.addEventListener('pointercancel', onCancel, true)
    return () => { window.removeEventListener('pointerup', close, true); window.removeEventListener('pointercancel', onCancel, true); window.removeEventListener('pointerdown', close, true) }
  }, [inspect])
  // ── Popup kortos "palaikyk ir ziurek": pointer-down 350 ms → detali perziura,
  // atleidus pirsta perziura dingsta, o click ant tos pacios kortos NUryjamas
  // (kad ilgas palaikymas netycia nepasirinktu kortos). ──
  const holdPvTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const holdPvOpenRef = useRef(false)
  const holdPreview = (card: TutCard) => {
    const end = () => {
      if (holdPvTimerRef.current) { clearTimeout(holdPvTimerRef.current); holdPvTimerRef.current = null }
      if (holdPvOpenRef.current) {
        setInspect(null)
        // vėliavėlę sunaudoja onClickCapture; fallback jei click neateis:
        window.setTimeout(() => { holdPvOpenRef.current = false }, 300)
      }
    }
    return {
      onPointerDown: () => {
        holdPvOpenRef.current = false
        if (holdPvTimerRef.current) clearTimeout(holdPvTimerRef.current)
        holdPvTimerRef.current = setTimeout(() => { holdPvOpenRef.current = true; playCardFlip(); openInspectHeld(card) }, 350)
      },
      onPointerUp: end,
      onPointerCancel: end,
      onPointerLeave: end,
      onClickCapture: (e: React.MouseEvent) => {
        if (holdPvOpenRef.current) { e.preventDefault(); e.stopPropagation(); holdPvOpenRef.current = false }
      },
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    }
  }
  const [showLog, setShowLog] = useState(false)
  // Kovos žurnalas v2: filtras „Svarbu" numatytas (naujokams), pasirinkimas – localStorage.
  const [logFilter, setLogFilterState] = useState<LogFilter>(() => {
    if (typeof window === 'undefined') return 'important'
    try { const v = window.localStorage.getItem('rvn-log-filter'); return v === 'all' ? 'all' : 'important' } catch { return 'important' }
  })
  const setLogFilter = useCallback((f: LogFilter) => { setLogFilterState(f); try { window.localStorage.setItem('rvn-log-filter', f) } catch { /* */ } }, [])
  // ── Avatarai (mūšio HP taikiniai + balsai) ─────────────────────────────────
  const [youAvatar, setYouAvatar] = useState<BattleAvatar | null>(null)
  const [enemyAvatar, setEnemyAvatar] = useState<BattleAvatar | null>(null)
  // Avataro rėmeliai (kosmetika): savo + PvP varžovo; botams ir svečiui lieka numatytasis
  const [avatarFrames, setAvatarFrames] = useState<{ you: string | null; enemy: string | null }>({ you: null, enemy: null })
  useEffect(() => {
    let alive = true
    void Promise.all([getAvatarFrame(), net?.opponentId ? getAvatarFrame(net.opponentId) : Promise.resolve(null)])
      .then(([a, b]) => { if (alive) setAvatarFrames({ you: a, enemy: net || tutorial?.active ? b : botAvatarFrame(botChat?.name) }) })
    return () => { alive = false }
  }, [net?.opponentId])
  const [avatarFlash, setAvatarFlash] = useState<Partial<Record<Side, 'hit' | 'heal' | null>>>({})
  const [avatarDead, setAvatarDead] = useState<Side | null>(null)   // pralaimėjusiojo avataras subyrėjęs
  const [finalFocus, setFinalFocus] = useState<{ x: number; y: number } | null>(null)   // paskutinio smūgio „prožektorius"
  const [endShown, setEndShown] = useState(false)                    // pabaigos modalas rodomas tik po defeat sekos
  const [youVid, setYouVid] = useState<string | null>(null)
  const [enemyVid, setEnemyVid] = useState<string | null>(null)
  const [avatarInspect, setAvatarInspect] = useState<{ avatar: BattleAvatar | null; vid: string | null } | null>(null)
  const avLpRef = useRef<number | undefined>(undefined)
  const avLpFired = useRef(false)
  const openAvatarInspect = (side: Side) => { setAvatarInspect({ avatar: side === 'you' ? youAvatar : enemyAvatar, vid: side === 'you' ? youVid : enemyVid }) }
  const youAvIdRef = useRef<string | null>(null)
  const enemyAvIdRef = useRef<string | null>(null)
  // Avatarų balsų patvirtinimas (admin): įjungus groja tik patvirtinti klipai ir tik pilnai patvirtinti dialogai
  const voApprovalRef = useRef(false)
  const voRowsRef = useRef<Awaited<ReturnType<typeof fetchVoState>>['rows']>([])
  const voPackMap = (ids: (string | null | undefined)[], loc: string, vo: Awaited<ReturnType<typeof fetchVoState>>) =>
    vo.approval ? approvedVoiceMap(ids, loc, vo.rows) : applyVoOverrides(packVoiceMap(ids, loc), vo.rows.filter((r) => r.lang === (loc === 'lt' ? 'lt' : 'en')))
  const fightStartedRef = useRef(false)
  const [avEnterTick, setAvEnterTick] = useState(0)   // parašo įėjimo efektas (819): kartą per kovą
  const avEnterDoneRef = useRef(false)
  useEffect(() => {
    let alive = true
    ;(async () => {
      const cos = await getCosmetics()
      if (!alive) return
      const items = (cos?.items ?? []).filter((c) => c.kind === 'avatar')
      // KANONINĖ tvarka: kaladės bound_avatar (jei žaidžiama su ta kalade) →
      // serverio validuotas active.avatar → equippedAvatar → default → pirmas.
      let boundAv: string | null = null
      try {
        const ad = (await import('@/lib/digital/activeDeck')).useActiveDeck.getState()
        boundAv = ad.decks.find((d) => d.id === deckId)?.boundAvatar ?? null
      } catch { /* */ }
      const mine = (boundAv ? items.find((c) => c.id === boundAv) : null)
        ?? items.find((c) => c.id === (cos?.active?.avatar ?? cos?.equippedAvatar))
        ?? items.find((c) => c.ownedByDefault) ?? items[0] ?? null
      // PvP: paimam TIKRĄ priešininko pasirinktą avatarą (iš jo profilio); kitaip – default.
      let foeId: string | null = null
      if (net?.opponentId) {
        try { const { data: op } = await createClient().from('profiles').select('equipped_avatar').eq('id', net.opponentId).maybeSingle(); foeId = (op as { equipped_avatar?: string } | null)?.equipped_avatar ?? null } catch { /* */ }
        if (!alive) return
      }
      // Botai: jei žinom boto avatarą (iš ranked_bots) – imam TĄ PATĮ, kurį žaidėjas
      // matė „varžovas rastas" ekrane; kitaip – random, bet ne toks kaip mano.
      const botByUrl = (!foeId && opponentAvatar && opponentAvatar.startsWith('/'))
        ? items.find((c) => c.imageUrl === opponentAvatar) ?? null : null
      const botPool = items.filter((c) => c.id !== mine?.id)
      const botPick = (botPool.length ? botPool : items)
      const foe = (tutorial?.enemyAvatarId ? items.find((c) => c.id === tutorial.enemyAvatarId) : null)
        ?? (foeId ? items.find((c) => c.id === foeId) : null)
        ?? botByUrl
        ?? (botPick.length ? botPick[Math.floor(Math.random() * botPick.length)] : null)
      const toAv = (c: typeof mine | null): BattleAvatar | null => c ? { id: c.id, name: c.name, imageUrl: c.imageUrl, emoji: c.emoji, videos: c.videos ?? [], fit: c.portraitFit ?? null, emotions: c.emotions ?? null } : null
      const me = toAv(mine), en = toAv(foe)
      setYouAvatar(me); setEnemyAvatar(en)
      youAvIdRef.current = me?.id ?? null; enemyAvIdRef.current = en?.id ?? null
      const ids = [me?.id, en?.id]
      const [map, , vo] = await Promise.all([getAvatarAudio(ids), loadVoices('avatar', ids), fetchVoState(ids)])
      voApprovalRef.current = vo.approval; voRowsRef.current = vo.rows
      if (!alive) return
      resetAvatarAudio(); setAvatarAudioMap({ ...avatarMapFor(ids, map), ...voPackMap(ids, voiceLocale(), vo) })   // Fazė 7: balsai pagal kalbą + LT fallback
    })()
    return () => { alive = false; stopAvatarAudio() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [net?.opponentId])
  // 862: balsų kalba (UI kalba arba nustatymas) – pasikeitus kovos metu, balsai persijungia iškart
  const [voiceLoc, setVoiceLoc] = useState(() => voiceLocale())
  useEffect(() => {
    const upd = () => setVoiceLoc(voiceLocale())
    const u1 = subscribeLocale(upd), u2 = subscribeSettings(upd)
    return () => { u1(); u2() }
  }, [])
  // 862: pasikeitus balsų kalbai kovos metu – perskaičiuojam avatarų balsų žemėlapį
  const voiceLocSeenRef = useRef(voiceLoc)
  useEffect(() => {
    if (voiceLocSeenRef.current === voiceLoc) return
    voiceLocSeenRef.current = voiceLoc
    const ids = [youAvIdRef.current, enemyAvIdRef.current]
    if (!ids[0] && !ids[1]) return
    let alive = true
    ;(async () => {
      const [map, , vo] = await Promise.all([getAvatarAudio(ids), loadVoices('avatar', ids), fetchVoState(ids)])
      voApprovalRef.current = vo.approval; voRowsRef.current = vo.rows
      if (!alive) return
      setAvatarAudioMap({ ...avatarMapFor(ids, map), ...voPackMap(ids, voiceLoc, vo) })
    })()
    return () => { alive = false }
  }, [voiceLoc])
  // fightStart: dabartinio ėjimo savininkas pirmas
  useEffect(() => {
    if (!game || fightStartedRef.current || !youAvIdRef.current) return
    fightStartedRef.current = true
    const a = youAvIdRef.current, b = enemyAvIdRef.current
    // 820: jei ši avatarų pora turi mini dialogą – dažniausiai skamba jis vietoj dviejų atskirų pasisveikinimų
    const dlg = voApprovalRef.current ? packDialogueApproved(a, b, voiceLocale(), voRowsRef.current) : packDialogue(a, b, voiceLocale())
    if (dlg && Math.random() < 0.65) { markAvatarAudioFired(a, 'fightStart'); markAvatarAudioFired(b, 'fightStart'); playAvatarSequence(dlg); return }
    if (game.active === 'you') { playAvatarAudio(a, 'fightStart'); window.setTimeout(() => playAvatarAudio(b, 'fightStart'), 950) }
    else { playAvatarAudio(b, 'fightStart'); window.setTimeout(() => playAvatarAudio(a, 'fightStart'), 950) }
  }, [game, youAvatar])
  const flashAvatar = useCallback((sd: Side, kind: 'hit' | 'heal') => {
    setAvatarFlash((f) => ({ ...f, [sd]: kind }))
    window.setTimeout(() => setAvatarFlash((f) => ({ ...f, [sd]: null })), 340)
  }, [])
  // Avataro nuotaika (emocijos veidas + rėmo efektas). Prioritetas: žala/pergalė perima iškart; kiti – neperrašo aktyvios žalos.
  const [avatarMood, setAvatarMood] = useState<Partial<Record<Side, AvatarMood | null>>>({})
  const moodTimerRef = useRef<Partial<Record<Side, number>>>({})
  const setMood = useCallback((sd: Side, m: AvatarMood, delay = 0) => {
    const apply = () => {
      const cur = avatarMoodRef.current[sd]
      const strong = m === 'dmg' || m === 'bigdmg' || m === 'win'
      if (cur && (cur === 'dmg' || cur === 'bigdmg' || cur === 'win') && !strong) return
      if (moodTimerRef.current[sd]) window.clearTimeout(moodTimerRef.current[sd])
      avatarMoodRef.current[sd] = m
      setAvatarMood((s) => ({ ...s, [sd]: null }))
      requestAnimationFrame(() => setAvatarMood((s) => ({ ...s, [sd]: m })))
      moodTimerRef.current[sd] = window.setTimeout(() => { avatarMoodRef.current[sd] = null; setAvatarMood((s) => ({ ...s, [sd]: null })) }, AVATAR_MOODS[m].hold)
    }
    if (delay > 0) window.setTimeout(apply, delay); else apply()
  }, [])
  const avatarMoodRef = useRef<Partial<Record<Side, AvatarMood | null>>>({})
  // 823: boto emocija iš kovos įvykių (apibrėžiama žemiau, prie emocijų rato)
  const botEmoteRef = useRef<((k: EmoteKey, delay: number) => void) | null>(null)
  const onRemoteEmoteRef = useRef<((payload: unknown) => void) | null>(null)
  const logScrollRef = useRef<HTMLDivElement | null>(null)
  const [hoverCard, setHoverCard] = useState<{ card: TutCard; x: number; y: number } | null>(null)
  const [pileView, setPileView] = useState<{ title: string; cards: TutCard[] } | null>(null)

  // ── Tikros kortų tipų ikonos tuščiuose slotuose (card_types.icon_url iš DB) ──
  const [typeIcons, setTypeIcons] = useState<Partial<Record<TutCardType, string>>>({})
  useEffect(() => {
    createClient().from('card_types').select('name, icon_url')
      .then(({ data }) => {
        const m: Partial<Record<TutCardType, string>> = {}
        for (const r of ((data as { name: string; icon_url: string | null }[]) ?? [])) {
          if (!r.icon_url) continue
          const t = mapCardType(r.name, false)
          if (!m[t]) m[t] = r.icon_url
        }
        setTypeIcons(m)
      })
  }, [])
  // Fallback grandinė: DB card_types.icon_url → lokali /icons/card-types/*.png → emoji
  const LOCAL_TYPE_ICON: Partial<Record<TutCardType, string>> = {
    unit: '/icons/card-types/creature.png', spell: '/icons/card-types/spell.png',
    artifact: '/icons/card-types/artefact.png', reaction: '/icons/card-types/reaction.png',
    field: '/icons/card-types/field.png', champion: '/icons/card-types/champion.png',
    curse: '/icons/card-types/curse.png',
  }
  const slotTypeIcon = (kind: TutCardType, size: number, fallback: string, color: string) => {
    const url = typeIcons[kind] ?? LOCAL_TYPE_ICON[kind]
    return url
      // eslint-disable-next-line @next/next/no-img-element
      ? <img src={url} alt="" draggable={false} style={{ width: size, height: size, objectFit: 'contain', opacity: 0.32, filter: 'grayscale(0.35)' }} />
      : <span style={{ fontSize: Math.round(size * 0.8), opacity: 0.18, color }}>{fallback}</span>
  }
  const [peekSel, setPeekSel] = useState<string[]>([])
  const [arrangeOrder, setArrangeOrder] = useState<string[]>([])
  const [summonSel, setSummonSel] = useState<string[]>([])
  const [mullSel, setMullSel] = useState<string[]>([])
  // ── Monetos metimas kovos pradžioje: kas pradeda pirmas (tik ne-PvP/ne-tutorial) ──
  const [coinToss, setCoinToss] = useState<{ first: Side; phase: 'spin' | 'result'; spun: boolean } | null>(null)
  const [coinImgOk, setCoinImgOk] = useState({ g: true, r: true })
  // PvP: varžovo profilis + ėjimo laikmatis
  const [oppProfile, setOppProfile] = useState<{ id: string; username: string; display_name: string | null; avatar_url: string | null; level: number | null; is_public: boolean } | null>(null)
  const [oppDecks, setOppDecks] = useState<{ id: string; name: string }[]>([])
  const [oppOpen, setOppOpen] = useState(false)
  const [turnDeadline, setTurnDeadline] = useState<number | null>(null)
  const [showRotate, setShowRotate] = useState(false)
  const [myName, setMyName] = useState<string | null>(null)
  const [turnBanner, setTurnBanner] = useState<{ name: string; you: boolean } | null>(null)
  const lastTurnRef = useRef(-1)
  const [oppPresent, setOppPresent] = useState(false)
  const [oppMissingLeft, setOppMissingLeft] = useState<number | null>(null)
  const sawOppRef = useRef(!!net?.resume)
  const graceRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const dragEndRef = useRef(0)
  const logSwipeRef = useRef<{ x: number; y: number } | null>(null)
  const [champPopup, setChampPopup] = useState<string | null>(null)
  const [champSwap, setChampSwap] = useState<{ cardUid: string; name: string; phase: number; options: number[] } | null>(null)
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null)
  const [millShow, setMillShow] = useState<{ side: Side; cards: TutCard[] } | null>(null)
  const millSeenRef = useRef(0)
  const [drag, setDrag] = useState<DragState | null>(null)
  const dragRef = useRef<DragState | null>(null)
  // ── Atakos įkrovimas: tempiant taikinį nuo padaro – auganti aura + vibracija + kibirkštys ──
  // translate/rotate – atskiros CSS savybės (Chrome ≥104), nesikerta su framer `transform`.
  const chargeUid = drag?.attackUid ?? null
  useEffect(() => {
    if (!chargeUid) return
    const el = document.querySelector(`[data-unit-uid="${CSS.escape(chargeUid)}"]`) as HTMLElement | null
    if (!el) return
    el.classList.add('rvn-charging')
    const t0 = performance.now()
    let raf = 0, lastSpark = 0
    const loop = (now: number) => {
      const d = dragRef.current
      const t = Math.min(1, (now - t0) / 700)
      let over = false
      if (d) { const hit = document.elementFromPoint(d.x, d.y)?.closest?.('[data-unit-uid],[data-player]') as HTMLElement | null; if (hit && hit !== el) over = true }
      const pw = Math.min(1, t + (over ? 0.15 : 0))
      const amp = 0.5 + 1.5 * t
      el.style.setProperty('--rvn-p', pw.toFixed(3))
      el.style.translate = `${((Math.random() * 2 - 1) * amp).toFixed(2)}px ${((Math.random() * 2 - 1) * amp).toFixed(2)}px`
      el.style.rotate = `${((Math.random() * 2 - 1) * 0.6 * t).toFixed(2)}deg`
      if (now - lastSpark > 110 - 70 * t) {
        lastSpark = now
        const sp = document.createElement('span'); sp.className = 'rvn-charge-spark'
        const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.4, dist = 20 + Math.random() * 24
        sp.style.cssText = `left:${Math.round(10 + Math.random() * 70)}%;top:${Math.round(15 + Math.random() * 70)}%;--dx:${(Math.cos(a) * dist).toFixed(1)}px;--dy:${(Math.sin(a) * dist).toFixed(1)}px`
        el.appendChild(sp); window.setTimeout(() => sp.remove(), 700)
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      el.classList.remove('rvn-charging')
      el.style.translate = ''; el.style.rotate = ''; el.style.removeProperty('--rvn-p')
      el.querySelectorAll('.rvn-charge-spark').forEach((n) => n.remove())
    }
  }, [chargeUid])
  const dragMovedRef = useRef(false)
  // Tempimo ghost'as / rodyklė atnaujinami TIESIAI DOM'e (be React re-render'o
  // kiekvienam pointermove) – desktope pelė generuoja 100+ įvykių/s, o
  // TutorialGame re-render'as brangus → „clunky" pojūtis. React state keičiasi
  // tik pradžioje, pabaigoje ir keičiantis režimui (card ↔ arrow).
  const dragGhostRef = useRef<HTMLDivElement | null>(null)
  const dragLineRef = useRef<SVGLineElement | null>(null)
  const dragCrossRef = useRef<SVGImageElement | null>(null)
  const dragBanRef = useRef<SVGGElement | null>(null)
  const applyDragDom = (d: DragState) => {
    const g = dragGhostRef.current
    if (g) g.style.transform = `translate3d(${d.x}px, ${d.y}px, 0) translate(-50%, -50%) rotate(-4deg)`
    const l = dragLineRef.current
    if (l) { l.setAttribute('x2', String(d.x)); l.setAttribute('y2', String(d.y)) }
    const c = dragCrossRef.current
    if (c) { c.setAttribute('x', String(d.x - 22)); c.setAttribute('y', String(d.y - 22)) }
    // 935: rodyklė virš negalimo taikinio – pilka, su „draudžiama" ženklu vietoj taikiklio.
    if (d.mode === 'arrow' && l) {
      const el = document.elementFromPoint(d.x, d.y)?.closest?.('[data-tgt]') as HTMLElement | null
      const bad = el?.dataset.tgt === 'no'
      const svg = l.ownerSVGElement
      if (svg && (svg.dataset.bad === '1') !== bad) { if (bad) svg.dataset.bad = '1'; else delete svg.dataset.bad; setBodyCursor(bad ? 'invalid' : dragCursorFor(d)) }
      if (bad) dragBanRef.current?.setAttribute('transform', `translate(${d.x - 24} ${d.y - 24})`)
    }
  }
  const setBodyCursor = (v: string | null) => {
    if (typeof document === 'undefined') return
    if (v) document.body.dataset.rvnCursor = v; else delete document.body.dataset.rvnCursor
  }
  const dragCursorFor = (d: DragState) => d.mode === 'arrow' ? (d.card.type === 'spell' || d.card.type === 'artifact' || d.card.type === 'reaction' ? 'spell' : 'attack') : 'grabbing'
  const moveDrag = (nd: DragState) => {
    const prev = dragRef.current
    dragRef.current = nd
    applyDragDom(nd)
    if (!prev || prev.mode !== nd.mode || prev.targeted !== nd.targeted) { setDrag(nd); setBodyCursor(dragCursorFor(nd)) }
  }
  const handRef = useRef<HTMLDivElement | null>(null)
  const handPanelRef = useRef<HTMLDivElement | null>(null)
  const [flyingCards, setFlyingCards] = useState<{ id: number; card: TutCard; from: { x: number; y: number }; to: { x: number; y: number } }[]>([])
  // Reakcijos skrydis: iš rankos (numetimo taško) užversta korta lanku į reakcijų vietą
  const [flyingReactions, setFlyingReactions] = useState<{ id: number; card: TutCard | null; from: { x: number; y: number }; to: { x: number; y: number; w: number; h: number }; side: Side; faceUp?: boolean }[]>([])
  /** Kur (ir ant kurio savo padaro) numestas čempionas – aukojimo scenos pradžiai (934). */
  const tributeDropRef = useRef<{ x: number; y: number; unit: string | null } | null>(null)
  /** Kada aukos sudegė scenoje – jų mirties efektas lentoje nebekartojamas. */
  const tributeBurnAtRef = useRef(0)
  const lastPlayPointRef = useRef<{ x: number; y: number; uid: string; at: number } | null>(null)
  // Playtest 2026-09-19: žaidėjas renkasi, į KURĮ slotą dedamas padaras – numetimo vieta
  // (artimiausias tuščias savas slotas) perduodama varikliui kaip opts.slot.
  const dropSlotRef = useRef<number | null>(null)
  const nearestOwnEmptySlot = (x: number, y: number): number | null => {
    if (typeof document === 'undefined') return null
    let best: { idx: number; d: number } | null = null
    for (const el of Array.from(document.querySelectorAll('[data-drop-slot="you"]'))) {
      const r = el.getBoundingClientRect()
      if (r.width === 0) continue
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2
      const inside = x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
      const d = inside ? 0 : Math.hypot(x - cx, y - cy)
      if (d > 90) continue
      const idx = Number((el as HTMLElement).dataset.slotIndex)
      if (!Number.isFinite(idx)) continue
      if (!best || d < best.d) best = { idx, d }
    }
    return best ? best.idx : null
  }
  const prevReactionUidsRef = useRef<Partial<Record<Side, string[]>>>({})
  const prevArtifactUidsRef = useRef<Record<string, string[]>>({})   // artefakto padėjimo skrydis (kaip reakcijos)
  const [flyingDraws, setFlyingDraws] = useState<{ id: number; card: TutCard | null; from: { x: number; y: number }; to: { x: number; y: number }; side: Side }[]>([])
  const [flyingReturns, setFlyingReturns] = useState<{ id: number; card: TutCard; from: { x: number; y: number }; to: { x: number; y: number }; side: Side }[]>([])
  const [flyingShatters, setFlyingShatters] = useState<{ id: number; card: TutCard; from: { x: number; y: number }; to: { x: number; y: number } }[]>([])
  const [popCards, setPopCards] = useState<{ id: number; card: TutCard | null; x: number; y: number; color: string; tag?: string }[]>([])
  const [deathGhosts, setDeathGhosts] = useState<{ id: number; card: TutCard; x: number; y: number }[]>([])
  const [hpHold, setHpHold] = useState<Record<string, number>>({})
  const flyIdRef = useRef(0)
  const unitRectsRef = useRef<Map<string, { x: number; y: number }>>(new Map())
  const lpRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Sužaistų kortų log: vardas -> korta (iš kaladės + prakeiksmų)
  const cardByName = useMemo(() => {
    const m: Record<string, TutCard> = {}
    for (const c of deckCards ?? []) m[c.name] = c
    for (const c of oppCards ?? []) m[c.name] = c
    for (const c of curseCards) m[c.name] = c
    return m
  }, [deckCards, oppCards, curseCards])

  // 931: visos šioje kovoje matytos kortos. Mokymų scenarijaus kortos (ir efektų sukurtos) nepriklauso
  // jokiai kaladei – be šio sąrašo reakcija būdavo atverčiama be paveikslo, o žūstantis padaras dingdavo
  // iškart, nes nebuvo kortos, kuri turi stovėti lauke, kol atskris burto efektas.
  const seenCardsRef = useRef<Record<string, TutCard>>({})
  useMemo(() => {
    if (!game) return
    const m = seenCardsRef.current
    const add = (c?: TutCard | null) => { if (!c?.name) return; m[c.name] = c; if (c.championGroup && c.championPhase != null) m[`${c.championGroup}|${c.championPhase}`] = c }
    for (const p of [game.you, game.ai]) {
      for (const arr of [p.deck, p.discard, p.hand, p.curses]) arr?.forEach(add)
      for (const arr of [p.artifacts, p.reactions, p.units]) arr?.forEach((x) => add(x?.card))
    }
    add(game.field?.card)
  }, [game])

  // Kortos paieška pagal vardą: kaladės + visos žaidimo zonos (kad logas/pop-up'ai
  // rodytų ir varžovo bei sužaistų kortų paveikslus – įskaitant burtus).
  const findCard = useCallback((name?: string | null): TutCard | null => {
    if (!name) return null
    if (cardByName[name]) return cardByName[name]
    if (!game) return seenCardsRef.current[name] ?? null
    for (const p of [game.you, game.ai]) {
      for (const arr of [p.hand, p.deck, p.discard]) { const f = arr.find((c) => c.name === name); if (f) return f }
      for (const u of p.units) if (u?.card.name === name) return u.card
      for (const a of p.artifacts) if (a?.card.name === name) return a.card
    }
    if (game.field?.card.name === name) return game.field.card
    return seenCardsRef.current[name] ?? null
  }, [cardByName, game])
  // Čempiono fazių kortos vadinasi vienodai – pagal vardą rastume bet kurią fazę. Kai korta jau lentoje,
  // imam būtent ją (tikroji fazė: jos intarpas, balsai, gebėjimai); kitaip – įprasta paieška pagal vardą.
  const findPlayedCard = useCallback((side: Side | undefined, name?: string | null, uid?: string | null): TutCard | null => {
    if (game && side && name) {
      const us = P(game, side).units
      const u = (uid ? us.find((x) => x?.uid === uid) : null) ?? us.find((x) => x?.card.name === name)
      if (u && u.card.name === name) return u.card
    }
    return findCard(name)
  }, [game, findCard])

  const [soundOn, setSoundOn] = useState(true)
  const seenRef = useRef(0)
  /** Log įrašų atskleidimo riba: null = rodyti viską; skaičius = rodyti tik iki jo (kol vyksta showcase/ŽMK FX). */
  const [logCut, setLogCut] = useState<number | null>(null)
  const logCutTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // ── PremiumCinematics: bendra kino eilė (summon + championSkill) ───────────
  const cine = useCinematicQueue()
  const toCineCard = useCallback((c: TutCard): CinematicCardInput => ({
    id: c.id, name: c.name, image: c.image, rarityName: c.rarityName, type: c.type,
    isChampion: c.type === 'champion', factionName: c.factionName, gameplay: c.gameplay ?? null,
  }), [])
  // PremiumCinematics: preload tik dabartinės kaladės kino posterius (video lieka lazy)
  useEffect(() => {
    if (!deckCards) return
    const cc = deckCards.map(toCineCard)
    preloadCinematicPosters(collectDeckCinematicPosters(cc))
    preloadCinematicVideos(collectDeckCinematicVideos(cc))
  }, [deckCards, toCineCard])
  const shownTipsRef = useRef<Set<string>>(new Set())
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Fazė 7: kortų balsai pagal kalbą (localized_audio) – užkraunam abiejų kaladžių kortoms
  useEffect(() => {
    const ids = [...(deckCards ?? []), ...(oppCards ?? [])].map((c) => c.id)
    if (ids.length) void loadCardVoices(ids)   // abi kalbos: groja tik patvirtinti įrašai, su atsargine kalba
  }, [deckCards, oppCards, voiceLoc])

  const step: TutStep | null = stepIdx < GUIDED_STEPS.length ? GUIDED_STEPS[stepIdx] : null
  const activeTip: TipKey | null = !step && tipQueue.length > 0 ? tipQueue[0] : null
  // ── Monetos metimo seka: flip garsas → sukimasis → nusileidimas → rezultatas ──
  useEffect(() => {
    if (!coinToss || startHold) return
    const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (coinToss.phase === 'spin') {
      playCardFlip()
      const raf = requestAnimationFrame(() => requestAnimationFrame(() => setCoinToss((c) => c && c.phase === 'spin' ? { ...c, spun: true } : c)))
      const t = window.setTimeout(() => {
        playBattleSound('impact', 0.35)
        setCoinToss((c) => c ? { ...c, phase: 'result' } : c)
      }, reduced ? 250 : COIN_TOSS.spinMs)
      return () => { cancelAnimationFrame(raf); window.clearTimeout(t) }
    }
    if (coinToss.first === 'you') playSuccess()
    const t = window.setTimeout(() => setCoinToss(null), COIN_TOSS.holdMs)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coinToss?.phase, startHold])

  // Saugiklis: monetos metimo uzdanga slepia mulligana, tad ji NIEKADA negali likti
  // pakibusi (pvz. jei praleidziamas fazes perjungimas). Po pilnos trukmes +1s
  // uzdanga nuimama priverstinai.
  useEffect(() => {
    if (!coinToss || startHold) return
    const t = window.setTimeout(() => setCoinToss(null), COIN_TOSS.spinMs + COIN_TOSS.holdMs + 1000)
    return () => window.clearTimeout(t)
  }, [coinToss, startHold])

  // Pop-up be reikalaujamo veiksmo (arba patarimas) – pristabdo AI ir veiksmus.
  // Sutrauktas popup nebeblokuoja. ŽMK 'draw' eilė irgi pristabdo AI.
  const popupBlocks = ((!!step && !step.require) || !!activeTip) && !popupCollapsed
  const zmkBlocks = zmkPending.length > 0
  const peekBlocks = !!game?.pendingPeek
  const arrangeBlocks = !!game?.pendingArrange
  const revealBlocks = !!game?.pendingReveal
  const summonBlocks = !!game?.pendingSummon
  const choiceBlocks = !!game?.pendingChoice
  const copyBlocks = !!game?.pendingCopy
  const lastwishBlocks = !!game?.pendingLastwish
  const returnBlocks = !!game?.pendingReturn
  const mulliganBlocks = !!game?.pendingMulligan
  const coinBlocks = !!coinToss
  // 820: atsitiktinės replikos ramiais momentais – ėjimo pradžioje, retai, tik kai niekas nekalba
  useEffect(() => {
    if (!game || game.winner || (game.globalTurn ?? 0) < 3 || Math.random() > 0.22) return
    const t = window.setTimeout(() => { if (!isAvatarVoiceBusy()) playAvatarAudio(Math.random() < 0.5 ? youAvIdRef.current : enemyAvIdRef.current, 'idle') }, 2200 + Math.random() * 2500)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.globalTurn])
  // Parašo įėjimas (819): kai monetos metimas ir mulliganas baigti – lenta jau matoma
  useEffect(() => {
    if (!game || game.winner || avEnterDoneRef.current || mulliganBlocks || coinBlocks || startHold || !youAvatar) return
    avEnterDoneRef.current = true
    window.setTimeout(() => setAvEnterTick(Date.now()), 250)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!game, mulliganBlocks, coinBlocks, startHold, !!youAvatar])
  // PvP SVECIAS: monetos metimo UI is pirmo host'o state snapshot'o (globalTurn 0 +
  // mulligan faze = kova dar neprasidejo; game.active jau apverstas i svecio perspektyva).
  const guestTossShownRef = useRef(false)
  useEffect(() => {
    if (!isGuest || !game || guestTossShownRef.current) return
    if (game.globalTurn !== 0 || !game.pendingMulligan) return
    guestTossShownRef.current = true
    setCoinToss({ first: game.active, phase: 'spin', spun: false })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGuest, game])
  /** Nuoseklių Kovos šūksnio iškvietimų grandinė – žaidėjo veiksmai užrakinti, kol ji baigsis. */
  const chainBlocks = !!game?.summonChain?.length
  /** Reakcijos grandinės animacijos vartai – kol jie atviri, būsena dar neparodyta. */
  const [gateActive, setGateActive] = useState(false)
  /** ŽMK skrydžiai, kuriuos ŠIS klientas sugrojo scenoje (laiko žymos) — log efektas
   *  pagal juos sprendžia, ar „viaScene" ŽMK įvykiui dar reikia įprasto traukimo. */
  const zmkSceneCreditRef = useRef<number[]>([])
  /** Kampanijos mid-battle cutscene/dialogas – užšaldo ir AI, ir žaidėjo įvestį. */
  const campBlocks = !!campaignPaused
  /** Bendras įvesties užraktas (pop-up'as, iškvietimų grandinė arba reakcijos vartai). */
  const actionsLocked = popupBlocks || chainBlocks || gateActive || mulliganBlocks || coinBlocks || campBlocks
  const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
  // Horizontal (landscape) layout = DEFAULT. `?layout=v` grąžina seną vertikalų/desktop layout'ą (rollback).
  const useHLayout = typeof window === 'undefined' ? true : new URLSearchParams(window.location.search).get('layout') !== 'v'

  // F7: landscape orientation lock native shell'e; web fallback -> „pasuk telefoną" overlay.
  useEffect(() => {
    if (!useHLayout || !isTouch) { setShowRotate(false); return }
    void lockLandscape()
    const check = () => setShowRotate(isPortraitNow())
    check()
    window.addEventListener('resize', check)
    window.addEventListener('orientationchange', check)
    return () => {
      window.removeEventListener('resize', check)
      window.removeEventListener('orientationchange', check)
      void unlockOrientation()
    }
  }, [useHLayout, isTouch])
  // Desktop režimas: pelė (hover+fine pointer) IR plotis ≥ 1024 – atskiras DesktopBattleLayout su
  // aukščio biudžeto dydžiais. Mažas desktop langas = „compact" dydžiai, NE telefono gestai.
  const { desktop: desktopLayout, sizes: deskSizes } = useDesktopLayout(useHLayout)
  // Rezultato / level-up ekranų mastelis desktope (dydžiai projektuoti telefonui → zoom ~1.5–1.9)
  const endK = desktopLayout && typeof window !== 'undefined' ? Math.max(1.5, Math.min(1.9, Math.min(window.innerWidth / 1000, window.innerHeight / 560))) : 1
  // Telefono išdėstymas ir valdymas: žemas ekranas ARBA lietimo ekranas be pelės (planšetė = didelis telefonas).
  const hMobile = useHLayout && !desktopLayout && typeof window !== 'undefined' && (window.innerHeight < 640 || isTouch)
  // (871) Planšetės mastelis: tas pats telefono išdėstymas, tik kortos, ranka, krūvelės ir mygtukai didesni.
  // Telefone (aukštis ~360–430) mk = 1 – ten niekas nesikeičia.
  const mkRaw = hMobile && typeof window !== 'undefined' ? Math.min(window.innerHeight / 400, window.innerWidth / 760) : 1
  const mk = mkRaw < 1.2 ? 1 : Math.min(2.2, mkRaw)
  const ms = (n: number) => Math.round(n * mk)
  // Kairės juostos langeliai (artefaktai / reakcijos, 3 eilėje): ne platesni nei leidžia juostos plotis (17vw, kaip BattleLayout).
  const railK = mk === 1 || typeof window === 'undefined' ? 1 : Math.max(1, Math.min(mk, Math.min(window.innerWidth * 0.17, 178 * mk) / 155))
  const mr = (n: number) => Math.round(n * railK)
  // (869) Lietimas + mažas ekranas: telefono dydžiai. Planšetė su desktop išdėstymu gauna didesnius (desktop) dydžius.
  const touchS = isTouch && !desktopLayout
  // Lietimas: bakstelėjimas į ranką ją išskleidžia / sutraukia, žaidžiama tempiant (telefone ir planšetėje).
  const tapExpands = hMobile || (desktopLayout && isTouch)
  // Ranka telefone: numatytai IŠSKLEISTA (geriau matosi visos kortos). Bakst ant rankos perjungia
  // kaip anksčiau, o pasirinkimas įsimenamas (rvn-hand-expanded). Tempiant kortą ar renkantis taikinį
  // ranka laikinai susitraukia, po to grįžta į pasirinktą būseną.
  const [handPrefInit] = useState<boolean>(() => { try { return window.localStorage.getItem('rvn-hand-expanded') !== '0' } catch { return true } })
  const handPrefRef = useRef<boolean>(handPrefInit)
  const setHandPref = (v: boolean) => { handPrefRef.current = v; try { window.localStorage.setItem('rvn-hand-expanded', v ? '1' : '0') } catch { /* privatus režimas */ } }
  useEffect(() => {
    if (!hMobile) return
    if (drag) return
    if (select) { if (select.kind !== 'discard') setHandExpanded(false); return }
    setHandExpanded(handPrefRef.current)
  }, [hMobile, select, drag])
  const handW = deskSizes ? (handExpanded ? deskSizes.handWBig : deskSizes.handW) : hMobile ? ms(48) : isTouch ? 80 : 124
  const unitW = deskSizes ? deskSizes.unitW : hMobile ? ms(57) : isTouch ? 50 : 92
  // Mažas ekranas – pop-up'ai rodomi kaip bottom sheet, kad tilptų
  const [isMobile, setIsMobile] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)')
    setIsMobile(mq.matches)
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  // Pradėjus žaidimą: pilnas ekranas + neleisti ekranui užmigti (kiek naršyklė leidžia)
  useEffect(() => {
    let wakeLock: { release?: () => Promise<void> } | null = null
    let dead = false
    const reqWake = async () => {
      try {
        const nav = navigator as Navigator & { wakeLock?: { request: (t: string) => Promise<{ release?: () => Promise<void> }> } }
        if (nav.wakeLock && !dead) wakeLock = await nav.wakeLock.request('screen')
      } catch { /* nesvarbu */ }
    }
    const isDesktopApp = typeof window !== 'undefined' && !!(window as unknown as { ravenofDesktop?: unknown }).ravenofDesktop
    const reqFs = async () => {
      if (isDesktopApp) return   // Electron langas visada pilname ekrane (main.js) – HTML5 fullscreen tik išmestų iš jo
      try {
        const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> }
        if (document.fullscreenElement) return
        if (el.requestFullscreen) await el.requestFullscreen()
        else if (el.webkitRequestFullscreen) await el.webkitRequestFullscreen()
      } catch { /* iPhone Safari nepalaiko – ignoruojam */ }
    }
    reqWake()
    reqFs()
    // jei auto fullscreen neleido (reikia gesto) – pirmas palietimas įjungs
    const onFirstTap = () => { reqFs(); reqWake() }
    window.addEventListener('pointerup', onFirstTap, { once: true, capture: true })  // pointerUP – lietimas gestu laikomas tik atleidus
    const onVis = () => { if (document.visibilityState === 'visible' && !dead) reqWake() }
    document.addEventListener('visibilitychange', onVis)
    return () => {
      dead = true
      window.removeEventListener('pointerup', onFirstTap, true)
      document.removeEventListener('visibilitychange', onVis)
      try { wakeLock?.release?.() } catch { /* */ }
      // Pilno ekrano NEišjungiam: po kovos žaidėjas lieka žaidime (meniu), o išėjus iš
      // pilno ekrano jį vėl įjungti galima tik nauju gestu – web'e tai erzina.
    }
  }, [])

  // ── Užkrovimas ──
  useEffect(() => {
    let alive = true
    const supabase = createClient()
    if (deckId === DEMO_DECK_ID) {
      withCardI18n(supabase
        .from('cards')
        .select(`
          id, name, image_url, gold_cost, attack, health,
          effect_text, description, is_champion, subtype, champion_group, champion_phase, gameplay,
          card_type:card_types ( name ),
          rarity:rarities ( name, color_hex ),
          faction:factions ( id, name, color_hex ),
          card_keywords ( keyword:keywords ( name ) )
        `)
        .eq('status', 'active')
        .limit(120))
        .then(({ data, error }) => {
          if (!alive) return
          if (error || !data || data.length === 0) {
            setErrorMsg(t('battle.game.errTutorialDeck'))
            setLoading(false)
            return
          }
          const mapped = (data as unknown as NonNullable<DbRow['card']>[]).map(mapDbCard)
          setDeckCards(buildDemoDeck(mapped))
          setLoading(false)
        })
      return () => { alive = false }
    }
    withCardI18n(supabase
      .from('deck_cards')
      .select(`
        quantity,
        is_side_deck,
        card:cards (
          id, name, image_url, gold_cost, attack, health,
          effect_text, description, is_champion, subtype, champion_group, champion_phase, gameplay,
          card_type:card_types ( name ),
          rarity:rarities ( name, color_hex ),
          faction:factions ( id, name, color_hex ),
          card_keywords ( keyword:keywords ( name ) )
        )
      `)
      .eq('deck_id', deckId))
      .then(({ data, error }) => {
        if (!alive) return
        if (error || !data || data.length === 0) {
          setErrorMsg(t('battle.game.errDeck'))
          setLoading(false)
          return
        }
        const rows = data as unknown as DbRow[]
        const mainRows = rows.filter((r) => !r.is_side_deck)
        const sideRows = rows.filter((r) => r.is_side_deck)
        // Kortų efektai (kosmetika): žaidėjo uždėti efektai prisegami kortoms – matosi rankoje ir lauke,
        // o per PvP state / 'deck' broadcast juos mato ir varžovas. Laukiam ne ilgiau 1,5 s.
        void myEquippedFinishes().then((fin) => {
          if (!alive) return
          setDeckCards(stampFinishes(rowsToDeck(mainRows, 'p'), fin))
          // Prakeiksmų side deck – tik tos kortos, kurias žaidėjas pasirinko (Demonai)
          setCurseCards(stampFinishes(rowsToDeck(sideRows, 'cu'), fin))
          setLoading(false)
        })
      })
    return () => { alive = false }
  }, [deckId])

  // ── ŽMK definicijos (zmk_cards) + prakeiksmų side deck (curse tipo kortos) ──
  useEffect(() => {
    let alive = true
    const supabase = createClient()
    Promise.all([
      supabase.from('zmk_cards').select('*').eq('active', true).order('sort_order'),
      supabase.from('cards').select(`
        id, name, image_url, gold_cost, attack, health,
        effect_text, description, is_champion, subtype, champion_group, champion_phase, gameplay,
        card_type:card_types ( name ),
        rarity:rarities ( name, color_hex ),
        faction:factions ( id, name, color_hex ),
        card_keywords ( keyword:keywords ( name ) )
      `).eq('status', 'active').limit(300),
      ensureCardTranslations(),
    ]).then(([zmkRes, cardsRes]) => {
      if (!alive) return
      // zmk_cards lentelės gali nebūti (migracija nepaleista) – fallback default
      if (!zmkRes.error && zmkRes.data && zmkRes.data.length > 0) {
        setZmkDefs(zmkRes.data as unknown as ZmkCardDef[])
      }
      // Tik DEMO kaladei prakeiksmai imami iš visų curse kortų; tikros kaladės
      // naudoja žaidėjo išsaugotą side deck'ą (užkraunamas viršuje su deck_cards).
      if (deckId === DEMO_DECK_ID && !cardsRes.error && cardsRes.data) {
        const all = (cardsRes.data as unknown as NonNullable<DbRow['card']>[]).map(mapDbCard)
        const curses = all.filter((c) => c.type === 'curse').map((c, i) => ({ ...c, uid: c.id + '-cu' + i }))
        setCurseCards(curses)
      }
      setExtrasLoaded(true)
    }).catch(() => { if (alive) setExtrasLoaded(true) })
    return () => { alive = false }
  }, [deckId])

  // ── Žaidimo (per)kūrimas ──
  const matchStartRef = useRef<number>(0)
  const clientMatchIdRef = useRef<string>('')
  /**
   * Fazė 2b: kortos nusileidimas ant lentos. Kabinamas ant framer-motion
   * `onAnimationComplete` — tai TIKRAS momentas, kai plytelė nustoja kristi,
   * nesvarbu, kaip ji atsirado (sužaista iš rankos, iškviesta efektu, prikelta).
   * Vienas taškas visiems keliams, jokio dubliavimo.
   *
   * Guard'as yra LAIKO, ne „ar kada nors nusileido": padaras gali grįžti į ranką
   * (`returnToHand`) ir būti sužaistas iš naujo tuo pačiu uid — toks pakartotinis
   * nusileidimas yra tikras ir turi skambėti.
   */
  const landedAtRef = useRef<Map<string, number>>(new Map())
  const onUnitLanded = useCallback((uid: string) => {
    if (summonV3Ref.current.delete(uid)) return   // nusileidimą (dulkės, purtymas, garsas) groja iškvietimo choreografija
    const now = Date.now()
    const last = landedAtRef.current.get(uid)
    if (last !== undefined && now - last < 600) return
    landedAtRef.current.set(uid, now)
    if (landedAtRef.current.size > 60) {
      for (const [k, tms] of landedAtRef.current) if (now - tms > 5000) landedAtRef.current.delete(k)
    }
    const el = document.querySelector(`[data-unit-uid="${uid}"]`)
    if (!el) return
    const r = el.getBoundingClientRect()
    fxRef.current?.cardLand(uid, { left: r.left, top: r.top, w: r.width, h: r.height })
    fxRef.current?.shakeBoard('soft')           // lengvas viso lauko krestelėjimas
    playBattleSound('impact', CARD_LANDING.soundVolume)
  }, [])

  const initGame = useCallback((cards: TutCard[], opp?: TutCard[] | null) => {
    matchStartRef.current = Date.now()
    // Game-feel telemetrija: kiekviena kova matuojama iš naujo (modulinė būsena).
    resetComicSeen()
    resetFeelTelemetry({ summonCinematics: isSummonCinematicsEnabled(), skillCinematics: isChampionSkillCinematicsEnabled() })
    resetReactionPacing()   // pirma kovos reakcija visada pilna, vėlesnės — kompaktiškos
    // Scenų FX vartai (ŽMK skrydis + Kovos šūksnis/Paskutinis noras/Trigeris): variklis
    // daro snapshot'us tik įjungus. 930: mokymuose tas pats kelias kaip įprastoje kovoje
    // (anksčiau išjungta – žala atsirasdavo iškart, o efektas suvaidindavo jau po smūgio).
    setSceneGatesEnabled(isSceneFxEnabled())
    tutEventBufRef.current = []
    pendingMutationsRef.current = []
    preloadSceneImages([zmkBackUrl('you'), ...Object.values(ZMK_IMG)])
    landedAtRef.current.clear()   // nauja kova — visi padarai vėl „nusileidžia" iš naujo
    clientMatchIdRef.current = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`
    matchRewardRef.current = false
    questReportedRef.current = false
    setMatchReward(null)     // rematch: atlygio/level-up būsena iš naujo
    setLuDismissed(false)
    setAvatarDead(null)      // rematch: avataras vėl sveikas
    avEnterDoneRef.current = false   // rematch: įėjimo efektas vėl
    setEndShown(false)       // rematch: pabaigos modalas paslėptas iki naujos defeat sekos
    resetAvatarAudio()       // rematch: fightStart/defeat/victory frazės vėl gali groti
    // Nauja kova – botui nauja atsitiktinė nugarėlė (PvP ją atneša broadcast 'skin').
    if (!net) { botBackRef.current = randomBotCardBack(); setOppBack(botBackRef.current, true); setSkinTick((t) => t + 1) }
    const aiSource = opp && opp.length > 0 ? opp : cards
    // Monetos metimas: pirmasis parenkamas atsitiktinai visur, isskyrus tutorial
    // (scriptintas — visada pradeda zaidejas). PvP: HOST'as autoritetingai
    // isburia pirmaji ir jungia mulligan; svecias viska gauna per 'state'
    // broadcast (svecio coin toss UI — is pirmo state snapshot'o, zr. efekta zemiau).
    const tossEnabled = (!tutorial?.active || !!tutorial.matchStartFlow) && !sandbox && (!net || isHost)
    const first: Side = tossEnabled ? (Math.random() < 0.5 ? 'you' : 'ai') : 'you'
    const g = createGame(
      cards.map((c, i) => ({ ...c, uid: c.uid + '-y' + i })),
      aiSource.map((c, i) => ({ ...c, uid: c.uid + '-a' + i })),
      first,
      { zmkDefs, curseCards, curseCardsAi: oppCurseCards ?? undefined, mulligan: tossEnabled, mulliganBothManual: !!net, humanAi: !!net, format },
    )
    if (tossEnabled) setCoinToss({ first, phase: 'spin', spun: false })
    else setCoinToss(null)
    if (!g.pendingMulligan) beginTurn(g)
    if (tutorial?.active && tutorial.applySetup) { try { tutorial.applySetup(g) } catch (e) { console.error('[tutorial] applySetup', e) }; g.reactionGates = null }
    if (sandbox?.applySetup) { try { sandbox.applySetup(g) } catch (e) { console.error('[sandbox] applySetup', e) } }
    seenRef.current = g.log.length
    setGame(g)
    playShuffle()
  }, [zmkDefs, curseCards, oppCurseCards, tutorial, net, sandbox, format])

  // Praktika / PvP host: priešo (svečio) kaladė
  useEffect(() => {
    if (!loadOpp) return
    let alive = true
    const supabase = createClient()
    const sel = CARD_SELECT
    if (net && isHost) {
      // 939: varžovo kaladę host'as ima TIESIAI iš DB (kortų id iš serverio, pačios kortos – iš katalogo).
      // Varžovo atsiųstos kortos („deck" įvykis) naudojamos tik jei DB šios funkcijos dar neturi.
      void (async () => {
        const list = await pvpOpponentDeck(net.matchId)
        const ids = list ? [...new Set(list.map((r) => r.card_id))] : []
        const { data } = ids.length ? await withCardI18n(supabase.from('cards').select(sel).in('id', ids)) : { data: null }
        if (!alive) return
        const byId = new Map(((data as unknown as NonNullable<DbRow['card']>[] | null) ?? []).map((c) => [c.id, c]))
        if (!list || byId.size === 0) {
          oppDeckSrcRef.current = 'client'
          if (oppDeckSentRef.current) setOppCards(oppDeckSentRef.current)
          return
        }
        oppDeckSrcRef.current = 'db'
        const rows: DbRow[] = list.map((r) => ({ quantity: r.quantity, is_side_deck: r.is_side_deck, card: byId.get(r.card_id) ?? null }))
        setOppCurseCards(rowsToDeck(rows.filter((r) => r.is_side_deck), 'ocu'))
        const built = rowsToDeck(rows.filter((r) => !r.is_side_deck), 'o')
        setOppCards(built)
        if (net.opponentId) void fetchEquippedFinishesOf(net.opponentId).then((fin) => {
          if (!alive || !Object.keys(fin).length) return
          setOppCards((cur) => (cur === built ? stampFinishes(built, fin) : cur))
        })
      })().catch(() => { if (alive) { oppDeckSrcRef.current = 'client'; if (oppDeckSentRef.current) setOppCards(oppDeckSentRef.current) } })
    } else if (opponentDeckId) {
      withCardI18n(supabase.from('deck_cards').select(`quantity, is_side_deck, card:cards ( ${sel} )`).eq('deck_id', opponentDeckId)).then(({ data }) => {
        if (!alive) return
        try {
          const all = (data as unknown as DbRow[]) ?? []
          const rows = all.filter((r) => !(r as { is_side_deck?: boolean }).is_side_deck)
          // Priešo prakeiksmai — TIK iš JO šoninės kaladės (anksčiau AI naudojo
          // žaidėjo prakeiksmus — svetimas šešėlis svetimoje kaladėje).
          setOppCurseCards(rowsToDeck(all.filter((r) => (r as { is_side_deck?: boolean }).is_side_deck), 'ocu'))
          const built = rowsToDeck(rows, 'o')
          // PvP host: jei DB negrąžina kortų (privati varžovo kaladė – RLS), NElaikom tuščios –
          // laukiam, kol svečias atsiųs savo kaladę per realtime (broadcast 'deck').
          if (built.length > 0) {
            setOppCards(built)
            // Varžovo uždėti kortų efektai (kosmetika) – prisegam, kai atsako serveris (iki kovos pradžios).
            if (net?.opponentId) void fetchEquippedFinishesOf(net.opponentId).then((fin) => {
              if (!alive || !Object.keys(fin).length) return
              setOppCards((cur) => (cur === built ? stampFinishes(built, fin) : cur))
            })
          }
          else if (!(net && isHost)) setOppCards([])
        } catch { if (!(net && isHost)) setOppCards([]) }
      }, () => { if (alive && !(net && isHost)) setOppCards([]) })
    } else if (opponentStarterId) {
      // Mokymai: AI žaidžia TIKRA starter kalade (starter_deck_cards – vieša lentelė)
      withCardI18n(supabase.from('starter_deck_cards').select(`quantity, is_side_deck, card:cards ( ${sel} )`).eq('starter_deck_id', opponentStarterId)).then(({ data }) => {
        if (!alive) return
        // Šoninės (prakeiksmų) kortos NE į pagrindinę AI kaladę — jos tampa AI
        // prakeiksmų šonine kalade (curseCardsAi).
        try {
          const all = (data as unknown as DbRow[]) ?? []
          setOppCurseCards(rowsToDeck(all.filter((r) => (r as { is_side_deck?: boolean }).is_side_deck), 'ocu'))
          setOppCards(rowsToDeck(all.filter((r) => !(r as { is_side_deck?: boolean }).is_side_deck), 'o'))
        } catch { setOppCards([]) }
      }, () => { if (alive) setOppCards([]) })
    } else if (opponentFaction) {
      withCardI18n(supabase.from('cards').select(sel).eq('status', 'active').in('faction_id', [opponentFaction, 14]).limit(250)).then(({ data }) => {
        if (!alive) return
        try {
          const mapped = ((data as unknown as NonNullable<DbRow['card']>[]) ?? []).map(mapDbCard)
          // Sunkus DI pats susistato kaladę pagal strategiją (archetipas, sinergijos, kreivė); kiti lygiai – atsitiktinė frakcijos kaladė.
          setOppCurseCards(buildBotCurseDeck(mapped, opponentFaction))
          setOppCards(difficulty === 'hard' ? buildStrategicDeck(mapped) : buildDemoDeck(mapped))
        } catch { setOppCards([]) }
      }, () => { if (alive) setOppCards([]) })
    } else {
      setOppCards([])
    }
    return () => { alive = false }
  }, [loadOpp, opponentDeckId, opponentStarterId, opponentFaction, difficulty])

  const oppReady = !loadOpp || oppCards !== null
  useEffect(() => {
    // Svečias žaidimo nekuria – laukia būsenos iš host'o.
    if (isGuest || game) return
    // Host reconnect: atkuriam išsaugotą būseną vietoj naujo kūrimo
    if (net?.resume && isHost) {
      try { const raw = localStorage.getItem(pvpStateKey(net.matchId)); if (raw) { const g = JSON.parse(raw) as GameState; seenRef.current = g.log.length; setGame(g); return } } catch { /* */ }
    }
    if (deckCards && extrasLoaded && oppReady) initGame(deckCards, oppCards)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deckCards, extrasLoaded, oppReady, initGame, isGuest, net?.resume])

  const closeGame = useCallback(() => {
    try { localStorage.removeItem(PVP_ACTIVE_KEY); if (net) localStorage.removeItem(pvpStateKey(net.matchId)) } catch { /* */ }
    onClose()
  }, [net, onClose])

  // ── Garso būsenos sekimas (kovos muzika tvarkoma atskirame effect'e) ──
  useEffect(() => {
    setSoundOn(isUiSoundEnabled())
    const unsub = subscribeUiSound(setSoundOn)
    return () => { unsub() }
  }, [])

  // ── Body scroll lock + Escape ──
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (avatarInspect) setAvatarInspect(null)
        else if (inspect) setInspect(null)
        else if (select) setSelect(null)
        else if (desktopLayout && handExpanded) setHandExpanded(false)
        else closeGame()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [inspect, select, avatarInspect, closeGame, desktopLayout, handExpanded])

  // ── Bakst BET KUR uz rankos ribu → isskleista ranka susitraukia ──
  // Capture faze, kad suveiktu ir ant elementu, kurie sustabdo bubbling.
  // Ivykio nestabdom: bakstelejimas lentoje toliau veikia normaliai.
  useEffect(() => {
    if (!handExpanded) return
    if (hMobile && handPrefRef.current) return   // telefone išskleista ranka – numatytoji būsena, bakst šalia jos nesutraukia
    const onDown = (ev: PointerEvent) => {
      const t = ev.target as Element | null
      if (t && handRef.current && handRef.current.contains(t)) return // ant rankos – tvarko beginHandPointer
      if (t && t.closest && t.closest('[data-inspect-overlay]')) return // kortos perziura uzsidaro pati, rankos neliecia
      if (t && t.closest && t.closest('.rvn-desk-hand-toggle')) return // desktop: isskleidimo mygtukas pats perjungia
      playUiClick(); setHandExpanded(false)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => window.removeEventListener('pointerdown', onDown, true)
  }, [handExpanded, hMobile])

  const rectFor = useCallback((ref?: { side?: Side; uid?: string; kind?: string }): { x: number; y: number } | null => {
    if (!ref) return null
    let el: Element | null = null
    if (ref.uid) {
      el = document.querySelector(`[data-unit-uid="${ref.uid}"]`) ?? document.querySelector(`[data-artifact-uid="${ref.uid}"]`)
      // uid nurodytas, bet elementas dingęs (padaras žuvo) → NE avataras; rectOf paims cache
      if (!el) return null
    }
    if (!el && ref.side) el = document.querySelector(`[data-player="${ref.side}"]`)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }, [])

  // FX fallback centras: kai šaltinio ref'o nėra, taikom į TIKRĄ lentos centrą (landscape'e ≠ ekrano centras).
  // Sena vertikalė (be data-fx-board) -> ekrano centras kaip anksčiau.
  const fxCenter = useCallback((): { x: number; y: number } => {
    if (typeof window === 'undefined') return { x: 180, y: 320 }
    const el = document.querySelector('[data-fx-board]')
    if (el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
    return { x: window.innerWidth / 2, y: window.innerHeight / 2 }
  }, [])


  /** „Trūksta aukso": aukso skaitiklis trumpai sumirksi raudonai – matosi, KO trūksta, ne tik tekstas (759). */
  const flashGold = useCallback(() => {
    try {
      const el = document.querySelector('[data-tut="gold"]') as HTMLElement | null
      if (!el || typeof el.animate !== 'function') return
      if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      el.animate([
        { transform: 'scale(1)', filter: 'none' },
        { transform: 'scale(1.16)', filter: 'brightness(1.5) saturate(1.6) hue-rotate(-38deg)', offset: 0.3 },
        { transform: 'scale(0.98)', filter: 'brightness(1.2) hue-rotate(-38deg)', offset: 0.6 },
        { transform: 'scale(1)', filter: 'none' },
      ], { duration: 460, easing: 'ease-out' })
    } catch { /* fx niekada nelaužia UI */ }
  }, [])
  const pushToast = useCallback((msg: string) => {
    playError()
    setToast(msg)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3200)
  }, [])

  const queueTip = useCallback((k: TipKey) => {
    // V3 mokymuose (direktorius) SENO tutorial „Nauja mechanika" pop-up'ai
    // nerodomi — visą vedimą valdo pamokos scenarijus. GUIDED_STEPS jau
    // išjungti per stepIdx init, o patarimų eilė buvo likusi gyva.
    if (!guided || practice || vsRemote || tutorialRef.current?.active) return
    if (shownTipsRef.current.has(k)) return
    shownTipsRef.current.add(k)
    setTipQueue((q) => [...q, k])
  }, [practice, guided])

  // ── Naujų įvykių apdorojimas: garsai, ŽMK, patarimai, žingsnių progresas ──
  useEffect(() => {
    if (!game) return
    const seenStart = seenRef.current
    const fresh = game.log.slice(seenRef.current)
    seenRef.current = game.log.length
    // ── Status VFX: struktūrizuoti būsenų įvykiai → bus (seq = log indeksas, dedup) ──
    // (publikuojama PO ciklo žemiau: statusai, kuriems paleistas skrydis iš šaltinio,
    //  savo „apply" animaciją gauna tik skrydžiui nusileidus – žr. deferredStatus)
    const deferredStatus = new Set<number>()
    // 930: kol groja scena (vartai atviri), būsena rodoma dalimis – direktorius įvykius gauna
    // VIENU paketu tik atskleidus galutinę būseną, kitaip mokytojas prabiltų vidury efekto.
    if (tutorial?.active && tutorial.onEvents) {
      if (fresh.length) tutEventBufRef.current.push(...fresh)
      if (tutEventBufRef.current.length && !chainGateActiveRef.current) {
        const evs = tutEventBufRef.current
        tutEventBufRef.current = []
        try { tutorial.onEvents(evs, game) } catch (e) { console.error('[tutorial] onEvents', e) }
      }
    }
    // ── Kampanijos scenarijaus fanout (misijos trigeriai; prop nepaduotas ⇒ no-op) ──
    if (onCampaignEvent && fresh.length) { try { emitCampaignEvents(fresh, game, findCard, onCampaignEvent) } catch (e) { console.error('[campaign] onEvent', e) } }
    let zmkN = 0
    let drawSeq = 0
    let skipYouDraw = false
    const pendingZmk: { v: string; side: Side }[] = []
    const takeZmkSceneCredit = (): boolean => {
      const q = zmkSceneCreditRef.current, now = Date.now()
      while (q.length && now - q[0] > 8000) q.shift()
      return q.length > 0 ? (q.shift(), true) : false
    }
    const zmkPlaced: { v: string; side: Side; x: number; y: number }[] = []
    let lastTgtRef: { kind?: string; side?: Side; uid?: string } | null = null
    // ── FX pacing kontekstas (efektai prasideda nuo source kortos, po nusėdimo) ──
    let srcRef: { side: Side; uid?: string } | undefined
    let srcCard: TutCard | null = null
    let srcKind: 'attack' | 'ability' | null = null  // mirties FX: 'attack' → kirtis (melee), kitaip → projektilas + sprogimas
    // šaltinio perkėlimas iš ankstesnio paketo (žr. carrySrcRef); ėjimo riba jį išvalo (degimo/nuodų tikai šaltinio neturi)
    if (fresh.some((ev) => ev.t === 'startTurn' || ev.t === 'endTurn')) carrySrcRef.current = null
    // Čempiono gebėjimas, kurio efektai dabar vyksta: jo smūgiai keičia įprastus skrydžius (fxStage.skillStrike).
    let srcSkill: SkillFxId | null = null
    const skillStruck = new Map<string, number>()   // taikinio uid → kada (performance.now) jį pasieks gebėjimo smūgis; antras įvykis tam pačiam taikiniui skrydžio nekartoja
    { const cr = carrySrcRef.current; if (cr && performance.now() - cr.at < 6000) { srcRef = cr.src; srcCard = cr.card; srcKind = cr.kind; srcSkill = cr.skill } }
    const keepSrc = () => { if (srcRef) carrySrcRef.current = { src: srcRef, card: srcCard, kind: srcKind ?? 'ability', skill: srcSkill, at: performance.now() } }
    /** Gebėjimo smūgis taikiniui. Grąžina ms iki smūgio; 0 – gebėjimas tokiam efektui savo smūgio neturi (lieka įprastas kelias). */
    const skillHit = (kind: StrikeKind, from: { x: number; y: number }, to: { x: number; y: number }, tgtUid: string | undefined, hitAt?: number, light?: boolean): number => {
      if (!srcSkill || !fxStage.skillHasStrike(srcSkill, kind)) return 0
      if (tgtUid) { const t0 = skillStruck.get(tgtUid); if (t0 !== undefined) return Math.max(1, Math.round(t0 - performance.now())) }
      const h = fxStage.skillStrike(srcSkill, kind, from, to, { hitAt, targetEl: unitEl(tgtUid), light, hooks: fxHooksRef.current })
      if (h > 0 && tgtUid) skillStruck.set(tgtUid, performance.now() + h)
      return h
    }
    const projVictims = new Set<string>()  // uid taikinių, kuriems žala JAU paleido projektilą (kad mirtis nedubliuotų)
    // 902: uid → kada (ms nuo paketo pradžios) žalos SKRYDIS pasieks taikinį. Sunaikinimas ir Paskutinis noras
    // laukia šio momento – anksčiau korta subyrėdavo po fiksuotų 120 ms, dar žaibui / ugnies kamuoliui neatskridus.
    const victimHitAt = new Map<string, number>()
    // Jei ankstesniu paketu iškviesta korta dar leidžiasi (v3 choreografija) – šio paketo FX palaukia nusileidimo.
    let fxSeq = Math.max(0, Math.round(summonBusyUntilRef.current - performance.now()))
    let showcaseHold = 0   // showcase (burtas/prakeiksmas/reakcija) rodymo trukmė – ŽMK/projektilai/pop atidedami
    let projFired = false
    let aoeFxBatch: FxAoeId | null = null, aoeFxNone = false   // admin'e parinktas AoE efektas šiam paketui (fxSource.aoeFx)
    const ndAoe = new Map<string, number>()   // ne žalos AoE: padaro uid → kada (performance.now) jį pasiekia zonos smūgis; tokiems – be atskirų skrydžių
    let aoeFired = false
    let fxElemColor: string | null = null  // pasirinkto efekto elemento spalva (ugnis/žaibas/ledas…) AoE/žalos FX
    let fxElemType: string | null = null     // elemento tipas → AoE variantas (fire/lightning/ice/…)
    let lastSeverityRef: ImpactSeverity | null = null   // paskutinio smūgio svoris → mirties stilius (fazė 9)
    const aoeVariant = (): AoeVariant => {
      const t = fxElemType ?? (srcCard?.gameplay?.projectileType ?? null)
      switch (t) {
        case 'fireball': return 'fire'
        case 'lightning': return 'lightning'
        case 'freezeBurst': return 'ice'
        case 'poisonGlob': return 'poison'
        case 'darkCurse': return 'curse'
      case 'arrow': return 'arrow'
        case 'healingGlow': return 'heal'
        default: return 'generic'
      }
    }
    // Kada projektilas PASIEKIA taikinį (ms nuo spawn): smūgio FX (impactBurst,
    // blyksnis, skaičius) turi eiti PO projektilo, ne vietoj jo. Frakcijos =
    // BattleFxLayer kontakto taškai (projectile tp 0.62, beam pilnas ~0.25, slash ~0.5).
    const projLandMs = (kind: 'projectile' | 'slash' | 'beam', durS: number) => Math.round(durS * 1000 * (kind === 'beam' ? 0.25 : kind === 'slash' ? 0.5 : 0.62))
    let projLandAt = 0   // ability bloko projektilo nusileidimo laikas (ms nuo batch pradžios); 0 = nepaleistas
    const hasPlay = fresh.some((ev) => ev.t === 'play' || ev.t === 'champion' || ev.t === 'artifact')
    // Iškvietimo choreografija (v3) trunka ilgiau nei spyruoklė – kortos efektai (Kovos šūksnis)
    // prasideda tik jai nusileidus. Kortoms be choreografijos lieka įprasti 800 ms.
    const summonLand = (hasPlay && isSummonFxEnabled() && fxStage.available())
      ? fresh.reduce((mx, ev) => {
          if (!isUnitSummonEvent(ev)) return mx
          const cd = findPlayedCard(ev.side, ev.cardName, ev.src?.uid)
          // Komikso intarpas: korta nusileidžia tik kadrams išslydus – kortos efektai laukia ir jo.
          const fromHand = ev.fromZone !== 'graveyard' && !SUMMON_BY_EFFECT_KEYS.has(ev.key ?? '')
          const pt = cd && fromHand && !cine.isBusy() ? peekSummonComicTimes(toCineCard(cd)) : null
          const cw = pt ? pt.exitAt + COMIC_LAND_GAP : 0
          const fxId = summonFxFor(cd) ?? (cw > 0 ? factionSummonFx(cd?.factionName) : null)
          return Math.max(mx, cw + summonLandMs(fxId))
        }, 0) : 0
    const SETTLE = hasPlay ? Math.max(800, summonLand ? summonLand + 180 : 0) : 0
    const aoeMode = fresh.filter((ev) => ev.t === 'damage').length >= 2  // ≥2 žalos taikiniai
    // Tikras AoE (engine markeris fxSource.aoe – mapping'as taiko VISĄ zoną): zoninis efektas, be projektilų.
    // Visais kitais atvejais (rankinis pasirinkimas / hitCount auto) – PO PROJEKTILĄ kiekvienam taikiniui.
    const aoeFlagBatch = fresh.some((ev) => ev.t === 'fxSource' && ev.aoe)
    // Reakcijos efektai: taikymą jau parodė grandinės animacija – krypties projektilų
    // (ir zoninių bangų) NEBEKARTOJAM, rodom tik rezultatą (skaičiai, statusai, žūtys).
    const hitEvents = fresh.filter((ev) => ev.t === 'damage' || ev.t === 'heal')
    const reactionOnlyBatch = hitEvents.length > 0 && hitEvents.every((ev) => !!ev.viaReaction || !!ev.viaScene)
    const chosenMulti = chosenTargetsRef.current
    chosenTargetsRef.current = null
    const multiProj = aoeMode && !!chosenMulti && chosenMulti.length >= 2
    const zoneAoe = aoeMode && aoeFlagBatch && !multiProj
    // Masinis gydymas per AoE mapping'ą → žalias zoninis efektas vietoj atskirų srautų
    const healAoe = aoeFlagBatch && fresh.filter((ev) => ev.t === 'heal' && (ev.value ?? 0) > 0 && ev.tgt?.uid).length >= 2
    const rectOf = (r?: { side?: Side; uid?: string }) => rectFor(r) ?? (r?.uid ? unitRectsRef.current.get(r.uid) ?? null : null)
    const palOf = (c?: TutCard | null) => factionPalette(c?.factionName, c?.rarityColor)
    // ── fxStage (v3) skrydis: užtaisymas ant šaltinio → skrydis → smūgis ant taikinio ──
    const unitEl = (uid?: string | null) => uid ? document.querySelector<HTMLElement>(`[data-unit-uid="${CSS.escape(uid)}"]`) : null
    const castDone = new Set<string>()   // vienas užtaisymas šaltiniui per batch'ą (keli taikiniai – vienas užsimojimas)
    const castOnce = (srcKey?: string | null) => { const k = srcKey ?? '?'; if (castDone.has(k)) return false; castDone.add(k); return true }
    /** Grąžina true, jei skrydį nupiešė fxStage (kitaip kviečiantis kodas piešia seną BattleFxLayer spawn). */
    const v3Fly = (kind: 'projectile' | 'slash' | 'beam', projType: string | null | undefined, from: { x: number; y: number }, to: { x: number; y: number },
      tgtUid: string | undefined, color: string, hitAt: number, impactOverride?: string, srcUid?: string, anchorSide?: Side): boolean => {
      if (!fxStage.available()) return false
      if (srcSkill && skillHit('damage', from, to, tgtUid, hitAt) > 0) return true   // čempiono gebėjimo smūgis vietoj įprasto skrydžio
      let m: { proj: FxProjId; impact: FxImpactId } | undefined = projType && projType !== 'none' ? PROJECTILE_TO_FX[projType] : undefined
      // be elemento: efekto žala visada skrenda (riterių / vagių / vėjo frakcijoms – frakcijos spalvos rutulys vietoj seno kirčio)
      if (!m) m = kind === 'beam' ? { proj: 'holy', impact: 'holyFlare' } : { proj: 'orb', impact: 'orbHit' }
      return fxStage.fly(m.proj, from, to, {
        hitAt, cast: castOnce(srcUid), sourceEl: unitEl(srcUid), targetEl: unitEl(tgtUid),
        anchorEl: !tgtUid && anchorSide ? document.querySelector<HTMLElement>(`[data-player="${anchorSide}"]`) : null,
        impact: isFxImpactId(impactOverride) ? impactOverride : m.impact, color: m.proj === 'orb' ? color : undefined, hooks: fxHooksRef.current,
      }) > 0
    }
    const spawnPop = (card: TutCard | null, at: { x: number; y: number }, color: string, tag?: string) => { const id = ++flyIdRef.current; setPopCards((pp) => [...pp, { id, card, x: at.x, y: at.y, color, tag }]); window.setTimeout(() => setPopCards((pp) => pp.filter((x) => x.id !== id)), 1300) }
    // Showcase: korta skrenda iš šaltinio į centrą, užauga, ~1 s palaikoma, dingsta.
    const spawnShowcase = (card: TutCard | null, from: { x: number; y: number }, kind: 'spell' | 'curse' | 'reaction', delay = 0) => {
      noteFirstFeedback()   // telemetrija: showcase = pirmas matomas atsakas (iki fazės 2)
      const id = ++flyIdRef.current
      window.setTimeout(() => {
        setShowcases((s) => [...s, { id, card, from, kind }])
        window.setTimeout(() => setShowcases((s) => s.filter((x) => x.id !== id)), 2550)
      }, delay)
    }
    const pileCenter = (sel: string): { x: number; y: number } | null => {
      const el = document.querySelector(sel)
      if (!el) return null
      const r = el.getBoundingClientRect()
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    }
    // ── v3: statusas / raktažodis, uždėtas KITOS kortos ar burto, atskrenda iš šaltinio (ne atsiranda iš niekur). ──
    // Smūgis trumpas (`light`) – nuolatinį vaizdą ir „apply" animaciją piešia CardStatusVfxLayer,
    // kuri įsijungia skrydžiui NUSILEIDUS (holdStatusIdle + atidėtas publish per deferredStatus).
    const flyStatus = (e: (typeof fresh)[number], su: string, sid: string | undefined): boolean => {
      const sfx = sid ? STATUS_TO_FX[sid] : undefined
      const ssrc = srcRef
      // ne žalos AoE (užšaldyti / apsvaiginti visus…): statusas atsiranda zonos smūgio momentu, be atskiro skrydžio
      const ndT = ndAoe.get(su)
      if (sid && ndT != null && !e.viaReaction && !e.viaScene) {
        const wait = Math.max(0, Math.round(ndT - performance.now())), evA = fresh.indexOf(e)
        if (e.statusEvt && e.statusId) deferredStatus.add(evA)
        holdStatusIdle(su, sid, wait + 80)
        window.setTimeout(() => { fxRef.current?.shakeUnit(su, 'soft'); if (e.statusEvt && e.statusId) publishStatusVfx({ seq: seenStart + evA, type: e.statusEvt, cardId: su, statusId: e.statusId as VfxStatusId, value: e.value }) }, wait)
        return true
      }
      if (!sfx || !sid || !ssrc || ssrc.uid === su || srcKind === 'attack' || e.viaReaction || e.viaScene || !fxStage.available()) return false
      const d = SETTLE + fxSeq; fxSeq += 100
      const evI = fresh.indexOf(e), sImp: FxImpactId = isFxImpactId(e.fxImpact) ? e.fxImpact : sfx.impact
      if (e.statusEvt && e.statusId) deferredStatus.add(evI)
      holdStatusIdle(su, sid, d + 80)
      window.setTimeout(() => {
        const from = rectOf(ssrc), to = unitRectsRef.current.get(su) ?? rectFor({ uid: su })
        const landed = () => {
          fxRef.current?.shakeUnit(su, 'soft')
          if (e.statusEvt && e.statusId) publishStatusVfx({ seq: seenStart + evI, type: e.statusEvt, cardId: su, statusId: e.statusId as VfxStatusId, value: e.value })
        }
        const skS = from && to ? skillHit('status', from, to, su, undefined, true) : 0
        const hit = skS > 0 ? skS : from && to ? fxStage.fly(sfx.proj, from, to, { cast: castOnce(ssrc.uid ?? 'side:' + ssrc.side), sourceEl: unitEl(ssrc.uid), targetEl: unitEl(su), impact: sImp, light: true, hooks: fxHooksRef.current }) : 0
        if (hit > 0) { holdStatusIdle(su, sid, hit); window.setTimeout(landed, hit) } else landed()
      }, d)
      return true
    }
    for (const e of fresh) {
      // garsai: engine pateiktas sound hint > numatytasis pagal tipą.
      // Sinchronizacija su vizualu: 'death' garsą groja pats death FX (smūgio momentu);
      // per showcase delsą visi kiti atidedami, IŠSKYRUS burto cast / summon (jų vizualas iškart).
      if (e.sound) {
        const immediate = e.t === 'spell' || e.t === 'play' || e.t === 'artifact' || e.t === 'champion' || e.t === 'startTurn' || e.t === 'draw'
        if (e.t === 'death') { /* groja death FX savo momentu */ }
        else if (showcaseHold > 0 && !immediate) { const snd = e.sound, hh = showcaseHold; window.setTimeout(() => playBattleSound(snd), hh) }
        else playBattleSound(e.sound)
      }
      if (e.tgt) lastTgtRef = e.tgt

      if (e.projectile && e.projectile !== 'none') { if (!fxElemColor) fxElemColor = PROJECTILE_COLOR[e.projectile] ?? null; if (!fxElemType) fxElemType = e.projectile }
      switch (e.t) {
        case 'startTurn': if (e.side === 'you') skipYouDraw = true; break
        case 'fxSource': {
          if (e.aoe) { if (isFxAoeId(e.aoeFx)) aoeFxBatch = e.aoeFx; else if (e.aoeFx === 'none') aoeFxNone = true }
          if (e.aoeKind && isFxAoeId(e.aoeFx) && e.aoeUids && e.aoeUids.length >= 2 && fxStage.available() && !e.viaReaction) {
            const fxA = e.aoeFx, uids = e.aoeUids, dA = SETTLE + fxSeq, hitAbs = performance.now() + dA + AOE_FX_HIT_MS[fxA]
            for (const u of uids) ndAoe.set(u, hitAbs)
            window.setTimeout(() => {
              // eilės pagal ekrano aukštį: kiekvienai padarų eilei – atskira zona
              const rows = new Map<number, HTMLElement[]>()
              for (const u of uids) { const el = unitEl(u); if (!el) continue; const k = Math.round(el.getBoundingClientRect().top / 40); rows.set(k, [...(rows.get(k) ?? []), el]) }
              for (const els of rows.values()) playAoe(fxA, els, { hooks: fxHooksRef.current })
            }, dA)
          } const sameSrc = !!e.src?.uid && e.src.uid === srcRef?.uid; if (e.src) { srcRef = e.src; srcKind = 'ability' } srcCard = findCard(e.cardName) ?? srcCard; if (!sameSrc) srcSkill = null /* gebėjimo paties efektų žymeklis FX nenutraukia */; keepSrc(); break }
        case 'reactionSet': {
          // Reakcija padėta: užversta korta nuskrenda iš rankos (numetimo taško) į savo reakcijų vietą.
          const sd = e.side
          const now = P(game, sd).reactions
          const prev = prevReactionUidsRef.current[sd] ?? []
          const idx = now.findIndex((r) => r && !prev.includes(r.uid))
          prevReactionUidsRef.current[sd] = now.filter((r): r is NonNullable<typeof r> => !!r).map((r) => r.uid)
          const zone = document.querySelector(`[data-pile="reactions-${sd}"]`)
          const slotEl = zone && idx >= 0 ? (zone.children[idx] as HTMLElement | undefined) : undefined
          if (slotEl) {
            const sr = slotEl.getBoundingClientRect()
            const to = { x: sr.left + sr.width / 2, y: sr.top + sr.height / 2, w: sr.width, h: sr.height }
            const lp = lastPlayPointRef.current
            let from: { x: number; y: number } | null = null
            if (sd === 'you' && lp && Date.now() - lp.at < 1500) from = { x: lp.x, y: lp.y }
            if (!from) from = pileCenter(sd === 'you' ? '[data-tut="hand"]' : '[data-pile="hand-ai"]') ?? (handRef.current ? (() => { const hr = handRef.current!.getBoundingClientRect(); return { x: hr.left + hr.width / 2, y: hr.top + 20 } })() : null)
            if (from) {
              const rc = now[idx]?.card ?? null
              const rid = ++flyIdRef.current
              setFlyingReactions((f) => [...f, { id: rid, card: sd === 'you' ? rc : null, from, to, side: sd }])
              slotEl.classList.add('rvn-react-slot-target')
              window.setTimeout(() => {
                setFlyingReactions((f) => f.filter((x) => x.id !== rid))
                slotEl.classList.remove('rvn-react-slot-target')
                // nusileidimas: žiedas + dulkės
                const ring = document.createElement('div'); ring.className = 'rvn-react-ring'; ring.style.cssText = `left:${to.x}px;top:${to.y}px;width:${Math.round(to.w * 1.6)}px;height:${Math.round(to.w * 1.6)}px`; document.body.appendChild(ring); window.setTimeout(() => ring.remove(), 650)
                for (let k = 0; k < 9; k++) { const d = document.createElement('div'); d.className = 'rvn-react-dust'; const a = Math.random() * Math.PI * 2, dist = 18 + Math.random() * 24; d.style.cssText = `left:${to.x}px;top:${to.y + to.h * 0.3}px;--dx:${Math.cos(a) * dist}px;--dy:${Math.sin(a) * dist - 10}px`; document.body.appendChild(d); window.setTimeout(() => d.remove(), 600) }
                playBattleSound('reactionSet', 0.18)
              }, 560)
            }
          }
          break
        }
        case 'returnHand': {
          { const dRh = SETTLE + fxSeq; window.setTimeout(() => playBattleSound('returnHand', 0.4), dRh) }
          // Korta grąžinama nuo lauko į ranką: lėtai pakyla, tada greit nuskrenda į ranką.
          const uid = e.src?.uid
          const rc = findCard(e.cardName)
          const from = uid ? unitRectsRef.current.get(uid) : null
          const sd = e.side
          const handEl: Element | null = sd === 'you' ? handRef.current : document.querySelector('[data-pile="hand-ai"]')
          if (rc && from && handEl) {
            const hr = handEl.getBoundingClientRect()
            const to = { x: hr.left + hr.width / 2, y: sd === 'you' ? hr.top + 6 : hr.bottom - 6 }
            const rid = ++flyIdRef.current
            fxRef.current?.spawn({ kind: 'drawStream', from, to, color: '#a78bfa', duration: 0.9 })
            setFlyingReturns((f) => [...f, { id: rid, card: rc, from, to, side: sd }])
            window.setTimeout(() => setFlyingReturns((f) => f.filter((x) => x.id !== rid)), 950)
          }
          break
        }
        case 'draw': {
          if (!e.sound) playCardDraw()
          if (e.side === 'you' && e.cardName) { const dc = findCard(e.cardName); if (dc) prefetchCardVoice(cardVoiceUrls(dc.id, dc.gameplay?.voiceLines)) }
          { const sd = e.side; const dnm = e.cardName; const dseq = drawSeq++; window.setTimeout(() => { const deckEl = document.querySelector(`[data-pile="deck-${sd}"]`); const handEl: Element | null = sd === 'you' ? handRef.current : document.querySelector('[data-pile="hand-ai"]'); if (deckEl && handEl) { const dr = deckEl.getBoundingClientRect(), hr = handEl.getBoundingClientRect(); const fromP = { x: dr.left + dr.width / 2, y: dr.top + dr.height / 2 }; const toP = { x: hr.left + hr.width / 2, y: sd === 'you' ? hr.top + 6 : hr.bottom - 6 }; const dCard = sd === 'you' && dnm ? findCard(dnm) : null; const fid = ++flyIdRef.current; setFlyingDraws((f) => [...f, { id: fid, card: dCard, from: fromP, to: toP, side: sd }]); window.setTimeout(() => setFlyingDraws((f) => f.filter((x) => x.id !== fid)), 1200) } }, 40 + dseq * 220) }
          if (e.side === 'you' && e.cardName && skipYouDraw) { skipYouDraw = false }
          break
        }
        case 'play': case 'artifact': case 'champion': {
          if (!e.sound) playBattleSound('summon')
          const sc = findPlayedCard(e.side, e.cardName, e.src?.uid)
          let comicWait = 0, comicHero = 0   // komikso intarpas: kada korta leidžiasi / kada skamba balsas
          // Premium summon kino pop-up (Legendinis/Čempionas; ne fazės keitimas/artefaktas)
          if (sc && (e.t === 'play' || (e.t === 'champion' && (e.key ?? '').startsWith('battleLog.playChampion')))) {
            const csrc = e.fromZone === 'graveyard' ? 'revived'
              : SUMMON_BY_EFFECT_KEYS.has(e.key ?? '') ? 'summonedByEffect'
              : 'playedFromHand'
            const built = buildSummonCinematic(toCineCard(sc), { source: csrc })
            const started = cine.enqueue(built)
            if (built?.comic && started === 'now') { const ct = comicTimes(built.comic); comicWait = ct.exitAt + COMIC_LAND_GAP; comicHero = ct.heroAt; markCineBusy(comicWait) }
          }
          if (sc?.type === 'champion') { for (const sk of sc.gameplay?.championSkillConfig?.skills ?? []) prefetchCardVoice(skillVoiceUrls(sk.voiceLines, sk.voiceLinesEn, sk.voiceApproved, sk.voiceApprovedUrls)) }   // gebėjimų balsai – kad suskambėtų be vėlavimo
          if (sc) { const vUrls = cardVoiceUrls(sc.id, sc.gameplay?.voiceLines), vId = sc.id
            if (comicHero > 0) window.setTimeout(() => { void playCardVoice(vUrls, { cardId: vId }) }, comicHero)   // balsas – ant herojaus kadro
            else playCardVoice(vUrls, { cardId: vId }) }
          // ── Iškvietimo choreografija v3: juda PATI korta (fxStage). Jei negrojama – senas kelias. ──
          let v3Played = false
          { const bySkill = srcSkill && SUMMON_BY_EFFECT_KEYS.has(e.key ?? '') ? fxStage.skillSummonFx(srcSkill) : null   // gebėjimo iškviesti padarai (zombiai, impai)
            const v3 = sc && isSummonFxEnabled() && isUnitSummonEvent(e) ? (summonFxFor(sc) ?? bySkill ?? (comicWait > 0 ? factionSummonFx(sc.factionName) : null)) : null
            const uidC = v3 && comicWait > 0 ? (e.src?.uid ?? P(game, e.side).units.find((u) => u?.card.name === e.cardName)?.uid) : undefined
            if (v3 && uidC && fxStage.available()) {
              // Komikso intarpas dengia ekraną – nusileidimo choreografija startuoja kadrams išslystant.
              const v3c = v3, hk = fxHooksRef.current
              window.setTimeout(() => { const elC = unitEl(uidC); if (elC) fxStage.summon(v3c, elC, { hooks: hk }) }, comicWait)
              v3Played = true; summonV3Ref.current.add(uidC)
              summonBusyUntilRef.current = Math.max(summonBusyUntilRef.current, performance.now() + comicWait + summonLandMs(v3) + 180)
            } else if (v3) {
              const uid3 = e.src?.uid ?? P(game, e.side).units.find((u) => u?.card.name === e.cardName)?.uid
              const el3 = unitEl(uid3)
              const land3 = uid3 && el3 ? fxStage.summon(v3, el3, { hooks: fxHooksRef.current }) : 0
              if (uid3 && land3 > 0) { v3Played = true; summonV3Ref.current.add(uid3); summonBusyUntilRef.current = Math.max(summonBusyUntilRef.current, performance.now() + land3 + 180) }
            } }
          if (!v3Played && sc?.gameplay?.summonEffect && isSummonFxEnabled()) { const st = sc.gameplay.summonEffect, su = e.src; window.setTimeout(() => { const at = su ? rectOf(su) : null; if (at) { setBoardFx({ type: st, x: at.x, y: at.y, key: Date.now() }); fxRef.current?.shakeBoard(SUMMON_SHAKE.has(st) ? 'hard' : 'soft') } }, 150) }
          if (SUMMON_BY_EFFECT_KEYS.has(e.key ?? '') && srcSkill) { /* gebėjimo iškvietimas: šaltinis lieka čempionas */ } else { srcRef = e.src; srcCard = sc; srcKind = 'ability'; srcSkill = null; keepSrc() }
          if (!v3Played) window.setTimeout(() => { playBattleSound('impact', 0.26); fxRef.current?.shakeBoard('soft') }, 330)
          if (!v3Played && SUMMON_BY_EFFECT_KEYS.has(e.key ?? '') && e.cardName) {
            const nm = e.cardName, sd = e.side, pcol = palOf(findCard(nm)), grave = e.fromZone === 'graveyard'
            window.setTimeout(() => { const uid = P(game, sd).units.find((u) => u?.card.name === nm)?.uid; const at = uid ? rectOf({ uid }) : null; if (at) fxRef.current?.spawn({ kind: grave ? 'graveRise' : 'summonPortal', to: at, color: grave ? '#5ef0c0' : pcol.primary, color2: pcol.secondary, duration: grave ? 1.6 : 1.3 }) }, 60)
          }
          // Artefaktas padėtas: korta nuskrenda iš rankos (numetimo taško) į savo artefaktų vietą —
          // ta pati ReactionFlyer animacija kaip reakcijai, tik atversta (faceUp) + žiedas/dulkės nusileidus.
          if (e.t === 'artifact' && (e.key ?? '').startsWith('battleLog.playArtifact')) {
            const sd = e.side
            const nowA = P(game, sd).artifacts
            const prevA = prevArtifactUidsRef.current[sd] ?? []
            const na = nowA.find((a) => a && !prevA.includes(a.uid)) ?? null
            prevArtifactUidsRef.current[sd] = nowA.filter((a): a is NonNullable<typeof a> => !!a).map((a) => a.uid)
            const slotEl = na ? (document.querySelector(`[data-artifact-uid="${na.uid}"]`) as HTMLElement | null) : null
            if (na && slotEl) {
              const sr = slotEl.getBoundingClientRect()
              const to = { x: sr.left + sr.width / 2, y: sr.top + sr.height / 2, w: sr.width, h: sr.height }
              const lp = lastPlayPointRef.current
              let from: { x: number; y: number } | null = null
              if (sd === 'you' && lp && Date.now() - lp.at < 1500) from = { x: lp.x, y: lp.y }
              if (!from) from = pileCenter(sd === 'you' ? '[data-tut="hand"]' : '[data-pile="hand-ai"]') ?? (handRef.current ? (() => { const hr = handRef.current!.getBoundingClientRect(); return { x: hr.left + hr.width / 2, y: hr.top + 20 } })() : null)
              if (from) {
                const rid = ++flyIdRef.current
                setFlyingReactions((f) => [...f, { id: rid, card: na.card, from, to, side: sd, faceUp: true }])
                slotEl.classList.add('rvn-react-slot-target')
                const prevOpacity = slotEl.style.opacity
                slotEl.style.opacity = '0'   // vieta tuščia, kol korta skrenda
                window.setTimeout(() => {
                  setFlyingReactions((f) => f.filter((x) => x.id !== rid))
                  slotEl.classList.remove('rvn-react-slot-target')
                  slotEl.style.opacity = prevOpacity
                  const ring = document.createElement('div'); ring.className = 'rvn-react-ring'; ring.style.cssText = `left:${to.x}px;top:${to.y}px;width:${Math.round(to.w * 1.6)}px;height:${Math.round(to.w * 1.6)}px`; document.body.appendChild(ring); window.setTimeout(() => ring.remove(), 700)
                  for (let k = 0; k < 9; k++) { const d = document.createElement('div'); d.className = 'rvn-react-dust'; const a = Math.random() * Math.PI * 2, dist = 18 + Math.random() * 24; d.style.cssText = `left:${to.x}px;top:${to.y + to.h * 0.3}px;--dx:${Math.round(Math.cos(a) * dist)}px;--dy:${Math.round(Math.sin(a) * dist * 0.5 - 6)}px`; document.body.appendChild(d); window.setTimeout(() => d.remove(), 650) }
                  playBattleSound('impact', 0.18)
                }, 560)
              }
            }
          }
          if (e.t === 'champion' && (e.key ?? '').startsWith('battleLog.playChampion') && e.cardName) {
            const nm = e.cardName, sd = e.side
            window.setTimeout(() => { const uid = P(game, sd).units.find((u) => u?.card.name === nm)?.uid; const at = uid ? rectOf({ uid }) : null; if (at) { fxRef.current?.spawn({ kind: 'buffSurge', to: at, color: '#ffd24a', duration: 1.0 }); fxRef.current?.shakeBoard('soft') } }, 360)
          }
          break
        }
        case 'spell': case 'ability': {
          if (!e.sound) playBattleSound('spellCast')
          if (e.t === 'spell') playAvatarAudio(e.side === 'you' ? youAvIdRef.current : enemyAvIdRef.current, 'spellCast')
          if (e.t === 'spell' || e.t === 'ability') setMood(e.side, 'cast')
          srcRef = e.src; srcCard = findCard(e.cardName) ?? srcCard; srcKind = 'ability'; srcSkill = null
          // Premium Čempiono skill kino pop-up (po taikinio pasirinkimo – ability event jau po resolve)
          if (e.t === 'ability' && typeof e.skillIndex === 'number') {
            const cc = findPlayedCard(e.side, e.cardName, e.src?.uid)
            // Komikso intarpas dengia ekraną – gebėjimo efektai (užtaisymas, smūgiai) laukia, kol kadrai išslys.
            let skWait = 0, skHit = 0
            if (cc) {
              const builtS = buildSkillCinematic(toCineCard(cc), e.skillIndex)
              const startedS = cine.enqueue(builtS)
              if (builtS?.comic && startedS === 'now') { const ct = comicTimes(builtS.comic); skWait = ct.exitAt + COMIC_LAND_GAP; skHit = ct.heroAt; markCineBusy(skWait) }
              // Gebėjimo balsas skamba kaskart (ir pakartojus toje pačioje kovoje) – ant kadro smūgio.
              const skc = cc.gameplay?.championSkillConfig?.skills?.[e.skillIndex]
              const sv = skillVoiceUrls(skc?.voiceLines, skc?.voiceLinesEn, skc?.voiceApproved, skc?.voiceApprovedUrls)
              if (sv.length) { const vKey = `${cc.id}:skill${e.skillIndex}`; if (skHit > 0) window.setTimeout(() => { void playCardVoice(sv, { cardId: vKey }) }, skHit); else void playCardVoice(sv, { cardId: vKey }) }
            }
            if (skWait > 0) { fxSeq += skWait; summonBusyUntilRef.current = Math.max(summonBusyUntilRef.current, performance.now() + skWait) }
            // ── Gebėjimo FX: užtaisymo spektaklis ant čempiono; efektai (smūgiai į taikinius) – jam pasibaigus ──
            const sid = skillFxFor(cc, e.skillIndex), cel = unitEl(e.src?.uid)
            if (sid && cel) {
              const foeSide: Side = e.side === 'you' ? 'ai' : 'you'
              const castOpts = { foe: rectFor({ side: foeSide }), me: rectFor({ side: e.side }), hooks: fxHooksRef.current }
              let castMs = 0
              if (skWait > 0 && fxStage.available()) { castMs = skillCastMs(sid); const uidS = e.src?.uid; window.setTimeout(() => { const elS = unitEl(uidS) ?? cel; fxStage.skillCast(sid, elS, castOpts) }, skWait) }
              else castMs = fxStage.skillCast(sid, cel, castOpts)
              if (castMs > 0) { srcSkill = sid; fxSeq += castMs; summonBusyUntilRef.current = Math.max(summonBusyUntilRef.current, performance.now() + skWait + castMs) }
            }
          }
          keepSrc()
          if (e.t === 'spell' && e.cardName && (e.key ?? '').startsWith('battleLog.castSpell')) {
            // Showcase: burto miniatiūra iš rankos → centras (užauga iki ~40% ekrano, 1 s), tada efektai
            const card = findCard(e.cardName)
            const from = pileCenter(e.side === 'you' ? '[data-tut="hand"], [data-pile="hand-you"]' : '[data-pile="hand-ai"]')
              ?? (e.side === 'you' && handRef.current ? (() => { const r = handRef.current!.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } })() : fxCenter())
            spawnShowcase(card, from, 'spell', SETTLE)
            fxSeq += 2250
            showcaseHold = SETTLE + 2200
          } else if (e.t === 'spell' && e.cardName && !e.tgt) {
            const card = findCard(e.cardName)
            const at = (e.src ? rectOf(e.src) : null) ?? fxCenter()
            window.setTimeout(() => spawnPop(card, at, '#60a5fa', e.side === 'you' ? t('battle.game.spellTag') : t('battle.game.enemySpellTag')), 160)
          }
          break
        }
        case 'attack': { if (!e.sound) playBattleSound('attack'); srcRef = e.src; srcCard = findCard(e.cardName) ?? srcCard; srcKind = 'attack'; srcSkill = null; keepSrc(); break }
        case 'zmk': {
          zmkN += 1
          if (showcaseHold > 0) fxSeq += 800  // žalos FX ateina PO ŽMK traukimo animacijos
          // PvP svečias / stebėtojas vartų (reactionGates) negauna — host'as transliuoja būseną
          // jau be jų. Tad „viaScene" galioja tik jei ŠIS klientas tikrai sugrojo skrydį;
          // kitaip rodom įprastą ŽMK traukimą (750).
          const zmkScene = !!e.viaScene && takeZmkSceneCredit()
          if (e.zmkPair && !zmkScene) {
            const [za, zb] = e.zmkPair
            const payload = { id: ++flyIdRef.current, side: e.side, a: za, b: zb, picked: e.zmkPicked ?? e.zmk ?? za, adv: e.bias === 'advantage' }
            if (showcaseHold > 0) { const hh = showcaseHold; window.setTimeout(() => setZmkRoll(payload), hh) }
            else setZmkRoll(payload)
          } else if (zmkScene) {
            // Scenos FX: kortą jau parodė skrydis iš kaladės (SceneFxLayer) — miniatiūros nereikia
          } else if (game.zmkMode === 'draw') {
            const item = { v: e.zmk ?? '?', side: e.side, revealed: false }
            if (showcaseHold > 0) { const hh = showcaseHold; window.setTimeout(() => setZmkPending((q) => [...q, item]), hh) }
            else setZmkPending((q) => [...q, item])
          } else {
            pendingZmk.push({ v: e.zmk ?? '?', side: e.side })
          }
          if (!e.sound && !zmkScene) playBattleSound('zmkFlip')   // scenoje flip'as jau nuskambėjo
          if (e.zmk === 'x2' || e.zmk === 'x0') {
            queueTip('zmk-special')
            // Fazė 7: kraštinės ŽMK reikšmės gauna savo momentą; „+0" kelias
            // lieka toks pat greitas kaip buvo (spectacle budget).
            const sk: ZmkSpecialKind = e.zmk === 'x2' ? 'x2' : 'x0'
            const sside = e.side
            const dz = zmkScene ? 0 : showcaseHold > 0 ? showcaseHold : SETTLE
            window.setTimeout(() => setZmkSpecial({ id: ++flyIdRef.current, kind: sk, side: sside }), dz)
            // Mechanikos komunikacija: po ×2/×0 kaladė TIKRAI permaišoma (zmkSpecialReshuffle).
            window.setTimeout(() => setZmkReshuffle({ id: ++flyIdRef.current, side: sside }),
              dz + (sk === 'x2' ? ZMK_PRESENT.critAnticipationMs + ZMK_PRESENT.critSlamMs + ZMK_PRESENT.critHoldMs : ZMK_PRESENT.fizzleMs))
          }
          break
        }
        case 'death': {
          if (e.side === 'you' && (e.key === 'battleLog.sacrificeHand' || e.key === 'battleLog.sacrificeUnit') && Date.now() - tributeBurnAtRef.current < 4000) break   // auka jau sudegė ChampionTribute scenoje
          const uid = e.src?.uid
          const card = findCard(e.cardName)
          { const ds = e.side; setMood(ds, 'loss', SETTLE + fxSeq + 300); setMood(ds === 'you' ? 'ai' : 'you', 'kill', SETTLE + fxSeq)
            if (Math.random() < 0.4) { const kid = ds === 'you' ? enemyAvIdRef.current : youAvIdRef.current; window.setTimeout(() => playAvatarAudio(kid, 'kill'), SETTLE + fxSeq + 250) } }
          const from = uid ? unitRectsRef.current.get(uid) : null
          const pileEl = document.querySelector(`[data-pile="discard-${e.side}"]`)
          const startFly = () => {
            if (card && from && pileEl) {
              const r = pileEl.getBoundingClientRect()
              const to = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
              const id = ++flyIdRef.current
              if (card.image) {
                // Sunaikinta korta: gabalai išsilaksto → susiburia → nuskrenda į kapinyną.
                setFlyingShatters((f) => [...f, { id, card, from, to }])
                playBattleSound('impact', 0.4)
                window.setTimeout(() => playBattleSound('impact', 0.5), 1000)  // gabalai sukrinta i kapinyna – duslus smugis
                setTimeout(() => setFlyingShatters((f) => f.filter((x) => x.id !== id)), 1250)
              } else {
                setFlyingCards((f) => [...f, { id, card, from, to }])
                setTimeout(() => setFlyingCards((f) => f.filter((x) => x.id !== id)), 650)
              }
            }
          }
          if (from) {
            const base = SETTLE + fxSeq; fxSeq += 120
            const srcR = srcRef && srcRef.side !== e.side ? rectOf(srcRef) : null
            const hitAtV = e.src?.uid ? victimHitAt.get(e.src.uid) : undefined
            const pc = palOf(card).primary
            if (srcR) {
              const melee = srcKind === 'attack'
              const hadDmg = !!(e.src?.uid && projVictims.has(e.src.uid))  // žala jau paleido projektilą į šį taikinį
              const projKind = melee ? 'slash' : factionDirectionalKind(srcCard?.factionName)
              const projCol = melee ? '#ff4a4a' : palOf(srcCard).primary
              // 902: žala jau paleido skrydį → sunaikinimas laukia jo SMŪGIO (+ hit-stop), ne fiksuotų 120 ms
              const travel = hadDmg ? Math.max(120, hitAtV != null ? hitAtV + DEATH_AFTER_HIT_MS - base : 0) : (melee ? 430 : 560)
              let gid = 0
              if (card) { gid = ++flyIdRef.current; const gc = card, gx = from.x, gy = from.y; setDeathGhosts((gs) => [...gs, { id: gid, card: gc, x: gx, y: gy }]) }
              // 1) projektilas/kirtis NUO šaltinio iki taikinio (praleidžiam, jei žala jau jį paleido)
              const dSrcUid = srcRef?.uid
              if (!hadDmg) window.setTimeout(() => {
                const pT = fxElemType ?? srcCard?.gameplay?.projectileType ?? null
                if (melee || !v3Fly(projKind, pT, srcR, from, undefined, projCol, travel, undefined, dSrcUid))
                  fxRef.current?.spawn({ kind: projKind, from: srcR, to: from, color: projCol, duration: melee ? 0.9 : 1.0, variant: melee ? undefined : projVariant(pT) })
              }, base)
              // 2) smūgis: sunaikinimas → SPROGIMAS (korta ištaškoma į gabalus); melee → įprastas suirimas
              // ── Fazė 9: mirties stilius pagal žalos šaltinį ─────────────
              // Ne viskas sprogsta: necro/holy/poison mirtys yra TYLIOS (be
              // lentos purtymo) — tai kontrastas, kuris sunkų finišą padaro sunkų.
              const ds = deathStyleFor({
                projectile: fxElemType ?? srcCard?.gameplay?.projectileType ?? null,
                factionName: srcCard?.factionName ?? card?.factionName ?? null,
                melee,
                severity: lastSeverityRef,
              })
              window.setTimeout(() => {
                fxRef.current?.spawn({ kind: ds.kind, to: from, from, color: ds.color, color2: ds.color2, duration: ds.durationS, intensity: melee ? undefined : 'big' })
                if (ds.extra) fxRef.current?.spawn({ kind: ds.extra, to: from, from, color: ds.color2, color2: ds.color, duration: Math.max(0.6, ds.durationS * 0.7), intensity: 'small' })
                fxRef.current?.hitFlash(from.x, from.y, ds.flash)
                if (ds.shake) {
                  fxRef.current?.shakeBoard(ds.shake)
                  if (e.src?.uid && ds.shake === 'hard') fxRef.current?.shakeUnit(e.src.uid, 'hard')
                }
                playBattleSound('death', ds.shake === 'hard' ? 0.5 : ds.shake === null ? 0.3 : 0.45)
                if (gid) setDeathGhosts((gs) => gs.filter((x) => x.id !== gid))
                startFly()
              }, base + travel)
            } else {
              // Mirtis be aiškaus šaltinio (nuodai, aura, lauko pasyvas) — tyli.
              const dsq = deathStyleFor({ projectile: fxElemType, factionName: card?.factionName ?? null, severity: lastSeverityRef })
              // 902: jei į šią kortą dar skrenda žalos skrydis – ji stovi vietoje (ghost), kol jis nusileis
              let gidQ = 0
              if (hitAtV != null && card) { gidQ = ++flyIdRef.current; const gc = card, gx = from.x, gy = from.y; setDeathGhosts((gs) => [...gs, { id: gidQ, card: gc, x: gx, y: gy }]) }
              window.setTimeout(() => {
                fxRef.current?.spawn({ kind: dsq.kind, to: from, from, color: dsq.color, color2: dsq.color2, duration: dsq.durationS })
                if (gidQ) setDeathGhosts((gs) => gs.filter((x) => x.id !== gidQ))
                startFly()
              }, hitAtV != null ? Math.max(base, hitAtV + DEATH_AFTER_HIT_MS) : base)
            }
          } else { startFly() }
          break
        }
        case 'win': {
          // Finalinė seka: final blow FX pabaiga (HP → 0) → +1 s avataro SPROGIMAS
          // (+explosion garsas + defeat frazė) → +2 s pabaigos ekranas (+victory frazė).
          const winSide = e.side
          const loser: Side = winSide === 'you' ? 'ai' : 'you'
          setMood(winSide, 'win', SETTLE + fxSeq + 900)
          const winId = winSide === 'you' ? youAvIdRef.current : enemyAvIdRef.current
          const loseId = winSide === 'you' ? enemyAvIdRef.current : youAvIdRef.current
          const blowEnd = SETTLE + fxSeq + 800   // kada baigiasi šio batch smūgių FX
          const tBoom = blowEnd + 1000           // +1 s po final blow
          // Paskutinio smūgio dramaturgija (761): muzika nutyla, aplink pralaimėjusįjį sutemsta
          // „prožektorius" – akis nuvedama ten, kur tuoj sprogs avataras. Be transformacijų
          // (FX koordinatės lieka tikslios); reduced-motion – tik pritemdymas be judesio.
          window.setTimeout(() => {
            duckMusic(-14, 1000 + 2000 + 600)
            const avEl0 = document.querySelector(`[data-player="${loser}"]`)
            if (avEl0) { const r0 = avEl0.getBoundingClientRect(); setFinalFocus({ x: r0.left + r0.width / 2, y: r0.top + r0.height / 2 }) }
          }, blowEnd)
          window.setTimeout(() => setFinalFocus(null), tBoom + 1700)
          window.setTimeout(() => {
            setAvatarDead(loser)
            playBattleSound('explosion', 0.7)
            const avEl = document.querySelector(`[data-player="${loser}"]`)
            if (avEl) {
              const r = avEl.getBoundingClientRect()
              const at = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
              fxRef.current?.spawn({ kind: 'disintegrate', to: at, color: '#ff8a3a', duration: 1.1, intensity: 'big' })
              fxRef.current?.spawn({ kind: 'burn', to: at, color: '#ffb347', duration: 0.8, intensity: 'small' })
              fxRef.current?.hitFlash(at.x, at.y, '#ffb347')
            }
            fxRef.current?.shakeBoard('hard')
          }, tBoom)
          window.setTimeout(() => playAvatarAudio(loseId, 'defeat'), tBoom + 800)
          window.setTimeout(() => { setEndShown(true); playBattleSound(winSide === 'you' ? 'victory' : 'defeat', 0.6) }, tBoom + 2000)
          window.setTimeout(() => playAvatarAudio(winId, 'victory'), tBoom + 2400)
          break
        }
        case 'lastwish': queueTip('lastwish'); if (e.src?.uid) { const lwHit = victimHitAt.get(e.src.uid); if (lwHit != null) fxSeq = Math.max(fxSeq, lwHit + DEATH_AFTER_HIT_MS - SETTLE); srcRef = e.src; srcCard = findCard(e.cardName) ?? srcCard; srcKind = 'ability'; srcSkill = null; keepSrc() } break
        case 'battlecry': queueTip('battlecry'); if (e.src?.uid) { srcRef = e.src; srcCard = findCard(e.cardName) ?? srcCard; srcKind = 'ability'; srcSkill = null; keepSrc() } break
        case 'reactionTrigger': {
          // Reakcijos seka (aprobuota 2026-07-25):
          //   P0 aptikimas → P1 grandinė → P2 apsivijimas → P3 kortos parodymas → P4 efektas.
          // Grandinę piešia ReactionChainLayer, o gameplay būsena atskleidžiama TIK po jos
          // (žr. startGateRun). Čia lieka tik kortos parodymas (P3) tinkamu momentu.
          queueTip('reaction')
          const card = findCard(e.cardName)
          const from = pileCenter(`[data-pile="reactions-${e.side}"]`) ?? fxCenter()
          if (chainGateActiveRef.current) {
            const revealAt = REACTION_CHAIN_PHASES.detect + REACTION_CHAIN_PHASES.chain + REACTION_CHAIN_PHASES.wrap
            spawnShowcase(card, from, 'reaction', revealAt)
            break
          }
          // Fallback: reakcijos be mapping'ų (legacy `reactionBeforeAttack`) arba kai vartų nėra —
          // trumpa versija su tiesioginiu spinduliu, kaip iki šiol.
          const revealAt = SETTLE + fxSeq
          spawnShowcase(card, from, 'reaction', revealAt)
          const chainDur = REACTION_CHAIN_ANIMATION_DURATION_MS
          const chainAt = revealAt + 420
          const chainTo = e.tgt ? rectOf(e.tgt) : null
          if (chainTo) {
            const cFrom = { x: from.x, y: from.y }
            const cTo = { x: chainTo.x, y: chainTo.y }
            window.setTimeout(() => {
              playBattleSound('freeze', 0.3)
              fxRef.current?.spawn({ kind: 'beam', from: cFrom, to: cTo, color: '#9aa4b4', color2: '#7be0c4', duration: chainDur / 1000 })
            }, chainAt)
            window.setTimeout(() => {
              fxRef.current?.hitFlash(cTo.x, cTo.y, '#cfd6e3')
              fxRef.current?.shakeBoard('soft')
            }, chainAt + chainDur)
          }
          showcaseHold = chainAt + chainDur + 120
          fxSeq = Math.max(fxSeq, showcaseHold - SETTLE + 150)
          break
        }
        case 'field': {
          queueTip('field'); if (!e.sound) playBattleSound('field')
          const d = SETTLE + fxSeq; fxSeq += 120
          window.setTimeout(() => { const c = fxCenter(); fxRef.current?.spawn({ kind: 'aoeWave', from: { x: c.x, y: c.y }, color: fxElemColor ?? '#ffd24a', duration: 1.7, variant: aoeVariant() }) }, d)
          break
        }
        case 'evolve': {
          queueTip('evolve'); playSuccess()
          // ── Fazės virsmas: energija susitraukia į čempioną → blykstė → nauja fazė. Sena korta dengia naują iki blykstės. ──
          const nc = findCard(e.cardName), ck = championKey(e.cardName)
          const cu = P(game, e.side).units.find((u) => u?.isChampion && u.card.name === e.cardName)
          const cel = unitEl(cu?.uid)
          if (cel && cu && fxStage.available()) {
            const ph = cu.phase ?? nc?.championPhase ?? 2
            const old = nc?.championGroup ? [...Object.values(cardByName), ...Object.values(seenCardsRef.current)].find((c) => c.championGroup === nc.championGroup && c.championPhase === ph - 1) : null
            const sw = fxStage.evolve(ck ?? 'gald', ph, cel, { hooks: fxHooksRef.current, oldImage: old?.image ?? null })
            if (sw > 0) { fxSeq += sw + 200; summonBusyUntilRef.current = Math.max(summonBusyUntilRef.current, performance.now() + sw + 200); srcRef = { side: e.side, uid: cu.uid }; srcCard = nc ?? srcCard; srcKind = 'ability'; srcSkill = null; keepSrc() }
          }
          break
        }
        case 'handBurn': {
          queueTip('hand-burn')
          // Ranka pilna (10): ištraukta korta ~1 s rodoma, tada sprogsta į kapinyną.
          if (e.side !== 'you') { playBattleSound('death', 0.3); break }
          const bc = findCard(e.cardName)
          if (!bc) break
          const bcenter = fxCenter()
          const bx = bcenter.x
          const by = bcenter.y
          const ghostId = ++flyIdRef.current
          setDeathGhosts((gs) => [...gs, { id: ghostId, card: bc, x: bx, y: by }])
          playBattleSound('draw')
          window.setTimeout(() => spawnPop(null, { x: bx, y: by }, '#f87171', 'Ranka pilna!'), 60)
          window.setTimeout(() => {
            setDeathGhosts((gs) => gs.filter((g) => g.id !== ghostId))
            const pileEl = document.querySelector('[data-pile="discard-you"]')
            if (pileEl) {
              const r = pileEl.getBoundingClientRect()
              const to = { x: r.left + r.width / 2, y: r.top + r.height / 2 }
              const id = ++flyIdRef.current
              setFlyingShatters((fs) => [...fs, { id, card: bc, from: { x: bx, y: by }, to }])
              playBattleSound('death', 0.45)
              playBattleSound('impact', 0.4)
              window.setTimeout(() => playBattleSound('impact', 0.5), 1000)
              window.setTimeout(() => setFlyingShatters((fs) => fs.filter((x) => x.id !== id)), 1250)
            }
          }, 1000)
          break
        }
        case 'curse': {
          queueTip('curse')
          playBattleSound('curse')
          const card = findCard(e.cardName)
          const activated = (e.key ?? '').startsWith('battleLog.curseDrawn') || e.key === 'battleLog.curseForced'
          if (activated) {
            // Showcase: prakeiksmas atskrenda nuo kaladės, iš kurios ištrauktas (e.side = auka)
            const from = pileCenter(`[data-pile="deck-${e.side}"]`) ?? fxCenter()
            const showAt = SETTLE + fxSeq
            spawnShowcase(card, from, 'curse', showAt)
            showcaseHold = SETTLE + fxSeq + 2200
            fxSeq += 2250
            // ── Prakeiksmo demonas ant TAIKINIO (juodi dūmai + besijuokiantis ugnies veidas) ──
            // Zona pagal tai, ką prakeiksmas paveikė: tolesni šio paketo įvykiai su aukos
            // padarais → korta / AoE; kitaip – pagal onCurseDrawn mapping'ų efektą (ranka /
            // kaladė / kapinės), o be užuominų – aukos avataras.
            {
              const victim: Side = e.side
              const idx = fresh.indexOf(e)
              const unitUids: string[] = []
              for (let j = idx + 1; j < fresh.length; j++) {
                const ev = fresh[j]
                if (ev.t === 'curse' || ev.t === 'play' || ev.t === 'spell' || ev.t === 'endTurn' || ev.t === 'startTurn') break
                for (const ref of [ev.tgt, ev.src]) if (ref?.uid && ref.side === victim && !unitUids.includes(ref.uid)) unitUids.push(ref.uid)
              }
              const maps = (card?.mappings ?? []).filter((m) => m.trigger === 'onCurseDrawn')
              const effs = new Set(maps.map((m) => String(m.effect)))
              const tgs = new Set(maps.map((m) => String(m.target)))
              const has = (set: Set<string>, ...ks: string[]) => ks.some((k) => set.has(k))
              const zone: 'aoe' | 'unit' | 'hand' | 'deck' | 'grave' | 'avatar' =
                unitUids.length >= 2 || has(tgs, 'allEnemyUnits', 'allUnits', 'allEnemyTargets') ? 'aoe'
                : unitUids.length === 1 ? 'unit'
                : has(effs, 'discard', 'discardHandAndDraw', 'returnToHand', 'tutorToHand', 'selfToEnemyHand') ? 'hand'
                : has(effs, 'mill', 'arrangeEnemyDeckTop', 'revealEnemyDeck', 'revealOwnDeck', 'triggerCurse', 'returnGraveyardToDeck') ? 'deck'
                : has(effs, 'moveToGraveyard', 'summonFromGraveyard', 'revive', 'peekDiscard') ? 'grave'
                : 'avatar'
              const demonAt = showAt + 1500
              window.setTimeout(() => {
                const els: Element[] = []
                const q = (sel: string) => document.querySelector(sel)
                if (zone === 'unit') { const el = q(`[data-unit-uid="${unitUids[0]}"]`); if (el) els.push(el) }
                else if (zone === 'aoe') {
                  const uids = unitUids.length >= 2 ? unitUids : P(game, victim).units.filter((u): u is NonNullable<typeof u> => !!u).map((u) => u.uid)
                  for (const u of uids) { const el = q(`[data-unit-uid="${u}"]`); if (el) els.push(el) }
                }
                else if (zone === 'hand') { const el = victim === 'you' ? handRef.current : q('[data-pile="hand-ai"]'); if (el) els.push(el) }
                else if (zone === 'deck') { const el = q(`[data-pile="deck-${victim}"]`); if (el) els.push(el) }
                else if (zone === 'grave') { const el = q(`[data-pile="discard-${victim}"]`); if (el) els.push(el) }
                if (!els.length) { const el = q(`[data-player="${victim}"]`); if (el) els.push(el) }
                if (!els.length) return
                let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity
                for (const el of els) { const r = el.getBoundingClientRect(); x1 = Math.min(x1, r.left); y1 = Math.min(y1, r.top); x2 = Math.max(x2, r.right); y2 = Math.max(y2, r.bottom) }
                const rect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 }
                if (zone !== 'hand') for (const el of els) { el.classList.remove('rvn-cursed'); void (el as HTMLElement).offsetWidth; el.classList.add('rvn-cursed'); window.setTimeout(() => el.classList.remove('rvn-cursed'), 2400) }
                // v4: vienam padarui – plyšys, nagai ir didesnis demonas; kitoms zonoms (ranka, kaladė, avataras, AoE) – esamas demonas
                if (!(zone === 'unit' && els.length === 1 && fxStage.available() && playCurse(els[0] as HTMLElement, { hooks: fxHooksRef.current }) > 0))
                  fxRef.current?.spawn({ kind: 'curseDemon', to: { x: x1 + rect.w / 2, y: y1 + rect.h / 2 }, rect, color: '#a855f7', duration: 2.5 })
                window.setTimeout(() => fxRef.current?.shakeBoard('soft'), 900)
              }, demonAt)
            }
          } else {
            setCardFlash({ card, title: e.cardName ?? t('battle.game.curseTag'), tag: t('battle.game.curseMixed'), color: '#a78bfa' })
            if (flashTimerRef.current) clearTimeout(flashTimerRef.current)
            flashTimerRef.current = setTimeout(() => setCardFlash(null), 2000)
          }
          if (srcRef) { const sref = srcRef, opp: Side = sref.side === 'you' ? 'ai' : 'you'; const d = SETTLE + fxSeq; fxSeq += 120; window.setTimeout(() => { const from = rectOf(sref); const to = pileCenter(`[data-pile="deck-${opp}"]`) ?? rectFor({ side: opp }); if (from && to) fxRef.current?.spawn({ kind: 'curseMark', from, to, color: '#a855f7', duration: 1.4 }) }, d) }
          break
        }
        case 'coin': {
          playBattleSound('zmkFlip')
          const cc: 'green' | 'red' = e.coin === 'red' ? 'red' : 'green'
          setCoinAnim({ side: e.side, coin: cc })
          if (coinTimerRef.current) clearTimeout(coinTimerRef.current)
          coinTimerRef.current = setTimeout(() => setCoinAnim(null), 1400)
          break
        }
        case 'status': {
          if (e.status) queueTip(('status-' + e.status) as TipKey)
          const su = e.src?.uid, stt = e.status
          // ── Fazė 8: TRIGGER momentai turi paaiškinti mechaniką be žurnalo ──
          // Degimo/nuodų tikas gauna savo spalvos ženklą PRIE padaro, kad būtų
          // aišku, kodėl HP krito ėjimo pradžioje (o ne „iš niekur").
          if (su && e.statusEvt === 'trigger' && (stt === 'burning' || stt === 'poisoned' || stt === 'frozen')) {
            const uu = su
            // Ženklas – tos pačios FX sistemos dalelės (liepsna / nuodai / šerkšnas), ne emoji (761)
            const tick = stt === 'burning' ? { kind: 'burn' as const, col: '#fb923c', snd: 'impact' as const }
              : stt === 'poisoned' ? { kind: 'poison' as const, col: '#84cc16', snd: 'curse' as const }
              : { kind: 'freeze' as const, col: '#7dd3fc', snd: 'freeze' as const }   // sušaldytas neatsikirto
            const d = SETTLE + fxSeq; fxSeq += 90
            window.setTimeout(() => {
              const at = unitRectsRef.current.get(uu) ?? rectFor({ uid: uu })
              if (at) {
                fxRef.current?.spawn({ kind: tick.kind, to: at, color: tick.col, duration: 0.75, intensity: 'small' })
                playBattleSound(tick.snd, 0.24)
              }
            }, d)
          }
          // v3: statusas, uždėtas KITOS kortos / burto, atskrenda iš šaltinio (žr. flyStatus)
          const statusFlown = !!su && (e.statusEvt ? e.statusEvt === 'apply' : (!!stt && e.key !== 'battleLog.statusEnd')) && flyStatus(e, su, (e.statusId ?? stt) as string | undefined)
          if (!statusFlown && su && stt && e.key !== 'battleLog.statusEnd') {
            const fxMap: Record<string, { kind: 'freeze' | 'burn' | 'poison' | 'debuffDrain'; col: string }> = {
              frozen: { kind: 'freeze', col: '#38bdf8' }, stunned: { kind: 'freeze', col: '#facc15' },
              burning: { kind: 'burn', col: '#fb923c' }, poisoned: { kind: 'poison', col: '#84cc16' },
              silenced: { kind: 'debuffDrain', col: '#a78bfa' },
            }
            const m = fxMap[stt]
            if (m) { const d = SETTLE + fxSeq; fxSeq += 100; const uu = su; window.setTimeout(() => { const at = unitRectsRef.current.get(uu) ?? rectFor({ uid: uu }); if (at) { fxRef.current?.spawn({ kind: m.kind, from: at, to: at, color: m.col, duration: m.kind === 'freeze' ? 1.2 : 1.4 }); fxRef.current?.shakeUnit(uu, 'soft') } }, d) }
          }
          break
        }
        case 'damage': {
          const tgt = e.tgt, val = e.value
          // ── Fazė 8: Magiškasis skydas ────────────────────────────────────
          // Skydas anuliuoja VISĄ žalos atvejį ir ŽMK net netraukiamas — tai
          // stipri mechanika, kuri anksčiau atrodydavo kaip „nieko neįvyko".
          if (e.statusEvt === 'destroy' && e.statusId === 'shield') {
            const su2 = e.src?.uid
            const d = SETTLE + fxSeq; fxSeq += 90
            window.setTimeout(() => {
              const at = su2 ? (unitRectsRef.current.get(su2) ?? rectFor({ uid: su2 })) : null
              if (at) {
                fxRef.current?.spawn({ kind: 'shield', to: at, color: '#6ec3ff', duration: 0.9 })
                fxRef.current?.floatNumber(at.x, at.y - 20, t('battle.game.blocked'), '#6ec3ff', 'big')
                if (su2) fxRef.current?.shakeUnit(su2, 'soft')
                playBattleSound('shieldBreak', 0.45)
              }
            }, d)
            break
          }
          // 0 žalos padarui iš burto/efekto (battleLog.noDamage): dūmų puff'as,
          // kad matytųsi, jog efektas ĮVYKO, tik nieko nepadarė. Atakų 0 žalą
          // rodo šuolio smūgis (ZERO), skydo anuliavimą — skydo FX aukščiau.
          if (val === 0 && e.cardName && srcKind !== 'attack' && e.key === 'battleLog.noDamage') {
            const pp0 = P(game, e.side); const cn = e.cardName
            const u0 = pp0.units.find((x) => x?.card.name === cn)
            const at0 = u0 ? rectOf({ uid: u0.uid }) : null
            if (at0) { const d0 = SETTLE + fxSeq; fxSeq += 90; window.setTimeout(() => { fxRef.current?.impactBurst(at0.x, at0.y, 'ZERO'); fxRef.current?.floatNumber(at0.x, at0.y - 12, '0', '#9a9aa8', 'small'); playBattleSound('puff', 0.3) }, d0) }
          }
          // 0 žalos ŽAIDĖJUI iš burto/efekto (758): tas pats puff'as ant avataro.
          if (val === 0 && !e.cardName && srcKind !== 'attack' && (e.key ?? '').startsWith('battleLog.noDamagePlayer')) {
            const atP = rectFor({ side: e.side })
            if (atP) { const dP = SETTLE + fxSeq; fxSeq += 90; window.setTimeout(() => { fxRef.current?.impactBurst(atP.x, atP.y, 'ZERO'); fxRef.current?.floatNumber(atP.x, atP.y - 12, '0', '#9a9aa8', 'small'); playBattleSound('puff', 0.3) }, dP) }
          }
          // Žaidėjo (avataro) žala: hit balsas + float skaičius + flash + lowHp
          if (!e.cardName && (val ?? 0) > 0 && (!tgt || tgt.kind === 'player')) {
            const sd = e.side
            const aid = sd === 'you' ? youAvIdRef.current : enemyAvIdRef.current
            flashAvatar(sd, 'hit')
            { const big = (val ?? 0) >= 6 || (val ?? 0) >= P(game, sd).maxHp * 0.25; setMood(sd, big ? 'bigdmg' : 'dmg', SETTLE + fxSeq); const atk: Side = sd === 'you' ? 'ai' : 'you'; if (e.src?.uid || e.cardName) setMood(atk, 'attack', SETTLE + fxSeq)
              // 820: didelis smūgis – riksmas su fraze; paprastas – trumpa balsinė reakcija; puolėjas kartais šūkteli
              playAvatarAudio(aid, big ? 'bigHit' : 'hit')
              if (big && sd === 'you' && Math.random() < 0.15) botEmoteRef.current?.('threat', SETTLE + fxSeq + 2600)
              else if (big && sd === 'ai' && Math.random() < 0.12) botEmoteRef.current?.('oops', SETTLE + fxSeq + 2600)
              if (!big && (e.src?.uid || e.cardName) && Math.random() < 0.3) playAvatarAudio(atk === 'you' ? youAvIdRef.current : enemyAvIdRef.current, 'attack') }
            const pat = rectFor({ side: sd })
            // burto/efekto žala žaidėjui → projektilas į avatarą (tik kai žala REALIAI eina žaidėjui),
            // o smūgio FX — tik projektilui NUSILEIDUS (ne vietoj jo).
            // Per sceną (Kovos šūksnis / ŽMK) atėjusi žala: v3 skrydis iš šaltinio – trumpas, nes scena laiką jau parodė.
            const sceneProj = !!(e.viaScene && srcRef && srcKind === 'ability' && !zoneAoe && pat && !e.viaReaction && fxStage.available())
            const willProj = sceneProj || !!(srcRef && srcKind === 'ability' && !zoneAoe && pat && !e.viaReaction && !e.viaScene)
            const pKind = sceneProj ? 'projectile' : factionDirectionalKind(srcCard?.factionName)
            const pLand = sceneProj ? SCENE_PROJ_MS : projLandMs(pKind, 1.0)
            if (pat && willProj && srcRef) {
              const sref2 = srcRef, base2 = e.viaScene ? fxSeq : SETTLE + fxSeq
              window.setTimeout(() => {
                const fr = rectOf(sref2)
                if (fr) {
                  playBattleSound('spellCast', 0.3)
                  const pT = fxElemType ?? srcCard?.gameplay?.projectileType ?? null, pc2 = fxElemColor ?? palOf(srcCard).primary
                  if (!v3Fly(pKind, pT, fr, pat, undefined, pc2, pLand, e.fxImpact, sref2.uid, sd))
                    fxRef.current?.spawn({ kind: pKind, from: fr, to: pat, color: pc2, duration: 1.0, variant: projVariant(pT) })
                }
              }, base2)
            }
            // Žala herojui — ta pati ImpactProfile dramaturgija kaip padarams.
            if (pat) {
              const d = (e.viaScene ? fxSeq : SETTLE + fxSeq) + (willProj ? pLand : 0); fxSeq += willProj ? 100 : 80
              const hp = impactProfile(e.severity)
              window.setTimeout(() => {
                void (async () => {
                  fxRef.current?.hitFlash(pat.x, pat.y, '#ff5a4a')
                  if (srcKind !== 'attack') fxRef.current?.impactBurst(pat.x, pat.y, hp.severity)
                  if (hp.audioDuckDb !== 0) duckMusic(hp.audioDuckDb)
                  if (hp.screenShake !== 'none') fxRef.current?.shakeBoard(hp.screenShake)
                  await (fxRef.current?.impactFrame(hp.severity) ?? Promise.resolve())
                  fxRef.current?.floatNumber(pat.x, pat.y - 14, '-' + val, '#ff5a4a', hp.damageNumberStyle)
                })()
              }, d)
            }
            const pp2 = P(game, sd)
            if (pp2.hp > 0 && pp2.hp <= pp2.maxHp * 0.25) playAvatarAudio(aid, 'lowHp')
          }
          { let dp = tgt ? rectOf(tgt) : null
            if (!dp && e.cardName) { const pp = P(game, e.side); const u = pp.units.find((x) => x?.card.name === e.cardName); if (u) dp = rectOf({ uid: u.uid }); if (!dp) { const a = pp.artifacts.find((x) => x?.card.name === e.cardName); if (a) dp = rectOf({ uid: a.uid }) } }
            if (!dp && lastTgtRef) dp = rectOf(lastTgtRef)
            // Avataras — TIK paskutinė išeitis: sunaikintos kortos pozicija dabar
            // ateina iš cache (žr. rectOf), tad ŽMK lieka prie taikinio vietos.
            if (!dp) dp = rectFor({ side: e.side })
            if (dp && pendingZmk.length) { for (const z of pendingZmk) zmkPlaced.push({ ...z, x: dp.x, y: dp.y }); pendingZmk.length = 0 } }
          if (tgt && val) {
            if (tgt.uid) projVictims.add(tgt.uid)
            if (tgt.uid && tgt.side) { const cur = P(game, tgt.side).units.find((u) => u?.uid === tgt.uid)?.hp; if (cur != null) { const uid = tgt.uid; setHpHold((h) => ({ ...h, [uid]: cur + val })) } }
            // Scenos FX (ŽMK skrydis jau parodė taikymą ir laiką): smūgis IŠ KARTO, be projektilo
            const viaScene = !!e.viaScene
            const base = viaScene ? fxSeq : SETTLE + fxSeq; fxSeq += viaScene ? 40 : 120
            // elemento spalva: batch e.projectile > source kortos projectileType > frakcijos paletė
            const srcProj = srcCard?.gameplay?.projectileType
            const elemCol = fxElemColor ?? (srcProj && srcProj !== 'none' ? (PROJECTILE_COLOR[srcProj] ?? null) : null)
            const numCol = elemCol ?? '#ff5a4a'
            // gebėjimas su savu smūgiu: net ir zoninė žala gauna po smūgį KIEKVIENAM taikiniui (ledo ietys, bombos)
            const skDmg = !!srcSkill && fxStage.skillHasStrike(srcSkill, 'damage')
            const sref = srcRef, col = elemCol ?? palOf(srcCard).primary, pf = projFired, am = zoneAoe && !skDmg
            // rect'as fiksuojamas SINCHRONIŠKAI (dar prieš showcase/ŽMK delsas) – jei taikinys
            // per tą laiką žus ir dings iš DOM, projektilas vis tiek skries į jo vietą
            const sev = e.severity, landAt = projLandAt
            if (sev) lastSeverityRef = sev
            // 902: tas pats sprendimas, kurį žemiau priima setTimeout (fireProj / sceneProj / ability bloko skrydis),
            // tik įvertintas DABAR – kad to paties paketo 'death' / 'lastwish' žinotų, kada smūgis nusileis.
            if (tgt.uid) {
              const dirOk = !am && !pf && !e.viaReaction && !!(sref && rectOf(sref))
              const estHit = viaScene
                ? (dirOk && srcKind === 'ability' && sref?.uid !== tgt.uid && fxStage.available() ? SCENE_PROJ_MS : 0)
                : dirOk ? projLandMs(factionDirectionalKind(srcCard?.factionName), 1.0)
                : (pf && srcKind === 'ability' && landAt > 0) ? Math.max(220, landAt - base) : 220
              if (estHit > 220) victimHitAt.set(tgt.uid, Math.max(victimHitAt.get(tgt.uid) ?? 0, base + estHit))
            }
            const toEarly = rectOf(tgt)
            window.setTimeout(() => {
              const to = rectOf(tgt) ?? toEarly; if (!to) return
              const from = sref ? rectOf(sref) : null
              // KIEKVIENAS žalos taikinys gauna projektilą (žuvęs ar išgyvenęs);
              // zona (tikras AoE) – be projektilų; pf blokuoja tik ability/attack dublius
              // Scenos kelias (Kovos šūksnis / ŽMK): anksčiau čia būdavo TIK smūgis. Dabar efekto žala
              // (ne ataka – ta turi šuolį) gauna trumpą v3 skrydį iš šaltinio, smūgis – jam nusileidus.
              const sceneProj = viaScene && !am && !!from && !pf && !e.viaReaction && srcKind === 'ability' && sref?.uid !== tgt.uid && fxStage.available()
              const fireProj = !am && !!from && !pf && !e.viaReaction && !viaScene
              let sceneFlew = false
              if (fireProj || sceneProj) {
                playBattleSound('spellCast', 0.3)
                const dk = sceneProj ? 'projectile' : factionDirectionalKind(srcCard?.factionName), pT = fxElemType ?? srcCard?.gameplay?.projectileType ?? null
                if (v3Fly(dk, pT, from!, to, tgt.uid, col, sceneProj ? SCENE_PROJ_MS : projLandMs(dk, 1.0), e.fxImpact, sref?.uid)) sceneFlew = sceneProj
                else if (fireProj) fxRef.current?.spawn({ kind: dk, from: from!, to, color: col, duration: 1.0, variant: projVariant(pT) })
              }
              // ── Smūgio kadras (game-feel fazės 4–5) ────────────────────────
              // Visa dramaturgija ateina iš ImpactProfile: hit-stop, purtymo
              // lygis, garsas, skaičiaus stilius, muzikos duck. Nebeliko
              // `val >= 4` / `val >= 5` euristikų — svoris skaičiuojamas
              // varikliuke (po ŽMK, pagal santykį su maxHP).
              const prof = impactProfile(sev)
              window.setTimeout(() => {
                void (async () => {
                  fxRef.current?.hitFlash(to.x, to.y, numCol)
                  // Smūgio sprogimas pagal svorį (fazė 10). Atakoms jį jau paleido
                  // šuolis kontakto taške — čia tik burtai/reakcijos/statusai.
                  if (srcKind !== 'attack') fxRef.current?.impactBurst(to.x, to.y, prof.severity, from ? { x: to.x - from.x, y: to.y - from.y } : undefined)
                  if (prof.audioDuckDb !== 0) duckMusic(prof.audioDuckDb)
                  playBattleSound(prof.impactSound, prof.impactVolume)
                  if (prof.screenShake !== 'none') fxRef.current?.shakeBoard(prof.screenShake)
                  if (tgt.uid && prof.targetReaction !== 'none') fxRef.current?.shakeUnit(tgt.uid, prof.targetReaction)
                  // Hit-stop: HP kritimas ir skaičius rodomi TIK jam pasibaigus.
                  await (fxRef.current?.impactFrame(prof.severity, tgt.uid) ?? Promise.resolve())
                  if (tgt.uid) { const uid = tgt.uid; setHpHold((h) => { if (!(uid in h)) return h; const n = { ...h }; delete n[uid]; return n }) }
                  fxRef.current?.floatNumber(to.x, to.y - 12, '-' + val, numCol, prof.damageNumberStyle)
                })()
              }, viaScene ? (sceneFlew ? SCENE_PROJ_MS : 0)
                : fireProj ? projLandMs(factionDirectionalKind(srcCard?.factionName), 1.0)
                : (pf && srcKind === 'ability' && landAt > 0) ? Math.max(220, landAt - base)   // ability bloko projektilas dar skrenda
                : 220)
            }, base)
          }
          break
        }
        case 'heal': {
          const tgt = e.tgt, val = e.value
          if (!e.cardName && (val ?? 0) > 0 && (!tgt || tgt.kind === 'player')) { flashAvatar(e.side, 'heal'); setMood(e.side, 'win') }
          if (tgt?.uid && tgt.side && val) { const cur = P(game, tgt.side).units.find((u) => u?.uid === tgt.uid)?.hp; if (cur != null) { const uid = tgt.uid; setHpHold((h) => ({ ...h, [uid]: Math.max(0, cur - val) })) } }
          const base = SETTLE + fxSeq; fxSeq += 120
          const sref = srcRef
          window.setTimeout(() => {
            const to = tgt ? rectOf(tgt) : rectFor({ side: e.side }); if (!to) return
            const from = sref ? rectOf(sref) : null
            const skHeal = from && !(sref?.uid && sref.uid === tgt?.uid) ? skillHit('heal', from, to, tgt?.uid, 420) : 0
            if (skHeal > 0) { /* gebėjimo gydymo smūgis jau paleistas */ }
            else if (from && !healAoe) {
              const hImp: FxImpactId = isFxImpactId(e.fxImpact) ? e.fxImpact : 'bloom'
              const selfHeal = !!sref?.uid && sref.uid === tgt?.uid
              if (selfHeal && fxStage.available()) fxStage.impact(hImp, to, { targetEl: unitEl(tgt?.uid), hooks: fxHooksRef.current })
              else if (!(fxStage.available() && fxStage.fly('healWisp', from, to, { hitAt: 420, sourceEl: unitEl(sref?.uid), targetEl: unitEl(tgt?.uid), impact: hImp, hooks: fxHooksRef.current }) > 0))
                fxRef.current?.spawn({ kind: 'healStream', from, to, color: '#5ef0c0', duration: 1.2 })
            }
            window.setTimeout(() => { if (tgt?.uid) { const uid = tgt.uid; setHpHold((h) => { if (!(uid in h)) return h; const n = { ...h }; delete n[uid]; return n }) } if (val) fxRef.current?.floatNumber(to.x, to.y - 12, '+' + val, '#5ef0c0'); if (tgt?.uid) fxRef.current?.shakeUnit(tgt.uid, 'soft') }, from ? 420 : 0)
          }, base)
          break
        }
        case 'buff': {
          // raktažodžio suteikimas (skydas / sėlinimas / pasišaipymas / sprintas): taikinys ateina `src` lauke
          if (e.statusEvt === 'apply' && e.statusId && e.src?.uid && !e.tgt && flyStatus(e, e.src.uid, e.statusId)) break
          const tgt = e.tgt, val = e.value ?? 0
          const base = SETTLE + fxSeq; fxSeq += 120
          // Garsas: +stat – kylantis, −stat – krentantis; laikino buff'o pabaiga – tyli (757)
          { const bk = e.key ?? ''; if (!/tempBuffEnd/.test(bk)) { const bs = /\.lose(Atk|Hp)$/.test(bk) ? 'debuff' as const : 'buff' as const; window.setTimeout(() => playBattleSound(bs, 0.38), base + 260) } }
          const sref = srcRef
          window.setTimeout(() => {
            const to = tgt ? rectOf(tgt) : null; if (!to) return
            const up = val >= 0
            const srcAt = sref ? rectOf(sref) : null
            const showNum = () => {
              if (val) fxRef.current?.floatNumber(to.x, to.y - 12, (up ? '+' : '') + val, up ? '#ffd24a' : '#a855f7')
              if (tgt?.uid) fxRef.current?.shakeUnit(tgt.uid, 'soft')
            }
            if (fxStage.available() && !e.viaReaction && !e.viaScene) {
              // skrydis iš šaltinio → smūgis ant taikinio; skaičius pasirodo smūgio momentu
              const bImp: FxImpactId = isFxImpactId(e.fxImpact) ? e.fxImpact : (up ? 'surge' : 'shadowImplode')
              const selfBuff = !srcAt || (!!sref?.uid && sref.uid === tgt?.uid)
              const skB = selfBuff ? 0 : skillHit(up ? 'buff' : 'debuff', srcAt!, to, tgt?.uid)
              if (skB > 0) window.setTimeout(showNum, skB)
              else if (tgt?.uid && ndAoe.has(tgt.uid)) window.setTimeout(showNum, Math.max(0, Math.round(ndAoe.get(tgt.uid)! - performance.now())))   // zonos choreografija jau groja – tik skaičius jos smūgio momentu
              else if (selfBuff) { fxStage.impact(bImp, to, { targetEl: unitEl(tgt?.uid), hooks: fxHooksRef.current }); showNum() }
              else {
                const hit = fxStage.fly(up ? 'goldMotes' : 'shadow', srcAt!, to, { cast: castOnce(sref?.uid ?? 'side:' + sref?.side), sourceEl: unitEl(sref?.uid), targetEl: unitEl(tgt?.uid), impact: bImp, hooks: fxHooksRef.current })
                window.setTimeout(showNum, hit)
              }
            } else {
              const from = srcAt ?? to
              fxRef.current?.spawn({ kind: up ? 'buffSurge' : 'debuffDrain', from, to, color: up ? '#ffd24a' : '#a855f7', duration: 1.2 })
              showNum()
            }
          }, base)
          break
        }
        case 'gold': {
          const gv = e.value
          // Auksas iš efekto (ne ėjimo pradžios ritualas – jis turi savo garsą) (757)
          if (gv && gv > 0 && /goldGain|goldBonusNext/.test(e.key ?? '')) { const dG = SETTLE + fxSeq; window.setTimeout(() => playBattleSound('gold', 0.4), dG) }
          else if (gv && gv < 0) { const dG = SETTLE + fxSeq; window.setTimeout(() => playBattleSound('debuff', 0.3), dG) }
          if (gv && gv < 0) { const sd = e.side; const d = SETTLE + fxSeq; fxSeq += 80; window.setTimeout(() => { const at = rectFor({ side: sd }); if (at) fxRef.current?.floatNumber(at.x, at.y - 14, String(gv), '#ffd24a') }, d) }
          break
        }
        case 'fatigue': { const dF = SETTLE + fxSeq; window.setTimeout(() => playBattleSound('fatigue', 0.5), dF); break }
        default: break
      }
      if (e.t === 'champion') queueTip('champion')
      if (e.t === 'artifact') queueTip('artifact')
      if (e.t === 'play' && (e.key ?? '').startsWith('battleLog.playUnitSprint')) queueTip('sprint')
      // efekto projektilas/kirtis nuo source kortos (spell / ability / attack)
      // (čempiono gebėjimas su FX: išankstinio skrydžio nereikia – kiekvienas efekto įvykis gauna savo gebėjimo smūgį)
      if (e.src && e.tgt && (e.t === 'ability' || e.t === 'attack') && !e.viaReaction && !e.viaScene && !(e.t === 'ability' && srcSkill)) {
        // BURTAI projektilų čia NEšauna – jų projektilus (po vieną KIEKVIENAM žalos
        // taikiniui, nepriklausomai ar taikinys žūsta) paleidžia damage įvykiai žemiau.
        const isAtk = e.t === 'attack'
        const proj = e.projectile
        const col = (proj && PROJECTILE_COLOR[proj]) || palOf(srcCard).primary
        const col2 = palOf(srcCard).secondary
        const src = e.src, tgt = e.tgt
        const hold = 0
        projFired = true
        // Paprastos atakos: puolėjo korta greitai nuskrieja iki taikinio ir grįžta (tik atakoms, ne efektams)
        if (isAtk && src.uid) {
          const to0 = rectOf(tgt)
          // Žiežirbų kiekis ateina iš smūgio SVORIO. Kovos žalos įvykis eina iš
          // karto po `attack` (variklis juos rašo poromis), tad imam artimiausią
          // žalos įvykį — taip nereikia nei naujo lauko, nei kito srauto.
          let sev: ImpactSeverity | undefined
          const ai = fresh.indexOf(e)
          for (let k = ai + 1; k < Math.min(fresh.length, ai + 5); k++) {
            const nx2 = fresh[k]
            // 0 žalos (skydas / imunitetas / ŽMK ×0) → ZERO: dūmų puff'as, ne žiežirbos
            if (nx2.t === 'damage') { sev = (nx2.value ?? 0) > 0 ? nx2.severity : 'ZERO'; break }
          }
          if (to0) fxRef.current?.lungeUnit(src.uid, to0, { targetUid: tgt.uid, severity: sev })
        }
        if (!isAtk) projLandAt = 200 + hold + projLandMs(factionDirectionalKind(srcCard?.factionName), 1.2)
        window.setTimeout(() => {
          const from = rectOf(src), to = rectOf(tgt)
          if (from && to) {
            const ak = factionDirectionalKind(srcCard?.factionName)
            if (isAtk || !v3Fly(ak, proj, from, to, tgt.uid, col, projLandMs(ak, 1.2), e.fxImpact, src.uid))
              fxRef.current?.spawn({ kind: isAtk ? 'slash' : ak, from, to, color: col, color2: col2, duration: isAtk ? 1.0 : 1.2, variant: isAtk ? undefined : projVariant(proj) })
            if (isAtk) { playBattleSound('impact', 0.45); fxRef.current?.hitFlash(to.x, to.y, '#ffffff'); fxRef.current?.shakeBoard('soft') }
          }
        }, (isAtk ? 220 : 200) + hold)
        let popAt = rectOf(tgt)
        // 823: taikinys – AVATARAS → kortos miniatiūra rodoma ŠALIA jo (priešo – dešinėje, tavo – kairėje),
        // kad neuždengtų avataro reakcijos į žalą (telefone miniatiūra dengdavo visą portretą).
        if (popAt && !tgt.uid && tgt.side) {
          const ar = document.querySelector(`[data-player="${tgt.side}"]`)?.getBoundingClientRect()
          if (ar) {
            const pw = touchS ? ms(66) : 84
            const x = tgt.side === 'ai' ? ar.right + pw / 2 + 10 : ar.left - pw / 2 - 10
            popAt = { x: Math.max(pw / 2 + 4, Math.min(window.innerWidth - pw / 2 - 4, x)), y: Math.max(48, ar.top + ar.height * 0.2) }
          }
        }
        if (popAt) { const pc = srcCard, pcol = isAtk ? '#ffffff' : col; window.setTimeout(() => spawnPop(pc, popAt, pcol, undefined), isAtk ? 260 : 220) }
      }
    }
    // ── Status VFX: struktūrizuoti būsenų įvykiai → bus (seq = log indeksas, dedup) ──
    fresh.forEach((e, i) => {
      if (deferredStatus.has(i)) return
      if (e.statusEvt && e.statusId && e.src?.uid) {
        publishStatusVfx({ seq: seenStart + i, type: e.statusEvt, cardId: e.src.uid, statusId: e.statusId as VfxStatusId, value: e.value })
      }
    })
    if (pendingZmk.length > 0) { const fb = (srcRef ? rectOf(srcRef) : null) ?? fxCenter(); for (const z of pendingZmk) zmkPlaced.push({ ...z, x: fb.x, y: fb.y }) }
    if (zmkPlaced.length > 0) {
      if (showcaseHold > 0) { const hh = showcaseHold, pl = zmkPlaced, nn = seenRef.current; window.setTimeout(() => setZmkFlash({ placed: pl, n: nn }), hh) }
      else setZmkFlash({ placed: zmkPlaced, n: seenRef.current })
    }
    if (zoneAoe && !aoeFired && !reactionOnlyBatch && !(srcSkill && fxStage.skillHasStrike(srcSkill, 'damage'))) {
      aoeFired = true
      // Zona = realiai paveikta teritorija: viena pusė → tik tos pusės padarų eilė; abi → visa lenta
      const hitSides = new Set<Side>()
      for (const ev of fresh) {
        if (ev.t !== 'damage' || !(ev.value ?? 0)) continue
        if (ev.tgt?.side) hitSides.add(ev.tgt.side)
        else if (!ev.cardName) hitSides.add(ev.side)
      }
      const zoneEl = hitSides.size === 1
        ? document.querySelector(`[data-tut="units-${[...hitSides][0]}"]`)
        : document.querySelector('[data-fx-root]')
      const zr = zoneEl?.getBoundingClientRect()
      const rect = zr && zr.width > 40 ? { x: zr.left - 10, y: zr.top - 10, w: zr.width + 20, h: zr.height + 20 } : undefined
      const aCol = fxElemColor ?? palOf(srcCard).primary
      const aFrom = rect ? { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 } : ((srcRef ? rectOf(srcRef) : null) ?? fxCenter())
      const aDelay = showcaseHold > 0 ? showcaseHold : SETTLE
      const av = aoeVariant()
      const aSnd: BattleSoundType = av === 'ice' ? 'freeze' : av === 'heal' || av === 'holy' ? 'heal' : av === 'curse' || av === 'necrotic' ? 'curse' : 'impact'
      // v4: zonos choreografija per paveiktų padarų eilę (kiekvienai pusei atskirai); be atitikmens / be padarų – senoji banga
      const AOE4: Partial<Record<AoeVariant, FxAoeId>> = { fire: 'firestorm', ice: 'blizzard', lightning: 'chain', poison: 'toxic', curse: 'void', arcane: 'void', necrotic: 'reap', holy: 'radiance', heal: 'bloom' }
      const a4 = aoeFxBatch ?? AOE4[av], aTg = fresh.filter((ev) => ev.t === 'damage' && !!(ev.value ?? 0) && !!ev.tgt?.uid && !!ev.tgt.side).map((ev) => ({ uid: ev.tgt!.uid!, side: ev.tgt!.side! }))
      window.setTimeout(() => { playBattleSound(aSnd, 0.55)
        let played = false
        if (a4 && !aoeFxNone && fxStage.available()) for (const sd of [...hitSides]) { const els = [...new Set(aTg.filter((x) => x.side === sd).map((x) => x.uid))].map((u) => unitEl(u)).filter((x): x is HTMLElement => !!x); if (els.length && playAoe(a4, els, { hooks: fxHooksRef.current }) > 0) played = true }
        if (!played && !aoeFxNone) fxRef.current?.spawn({ kind: 'aoeWave', from: aFrom, rect, color: aCol, duration: 1.7, variant: av }) }, aDelay)
    }

    if (healAoe && !reactionOnlyBatch && !(srcSkill && fxStage.skillHasStrike(srcSkill, 'heal'))) {
      // Zona = gydomų padarų pusė (viena → tos pusės eilė; abi → visa lenta)
      const hs = new Set<Side>()
      for (const ev of fresh) if (ev.t === 'heal' && (ev.value ?? 0) > 0 && ev.tgt?.side) hs.add(ev.tgt.side)
      const zEl = hs.size === 1
        ? document.querySelector(`[data-tut="units-${[...hs][0]}"]`)
        : document.querySelector('[data-fx-root]')
      const zr2 = zEl?.getBoundingClientRect()
      const rect2 = zr2 && zr2.width > 40 ? { x: zr2.left - 10, y: zr2.top - 10, w: zr2.width + 20, h: zr2.height + 20 } : undefined
      const hFrom = rect2 ? { x: rect2.x + rect2.w / 2, y: rect2.y + rect2.h / 2 } : fxCenter()
      const hDelay = showcaseHold > 0 ? showcaseHold : SETTLE
      const hTg = fresh.filter((ev) => ev.t === 'heal' && (ev.value ?? 0) > 0 && !!ev.tgt?.uid && !!ev.tgt.side).map((ev) => ({ uid: ev.tgt!.uid!, side: ev.tgt!.side! }))
      window.setTimeout(() => { playBattleSound('heal', 0.5)
        let played = false
        if (fxStage.available()) for (const sd of [...hs]) { const els = [...new Set(hTg.filter((x) => x.side === sd).map((x) => x.uid))].map((u) => unitEl(u)).filter((x): x is HTMLElement => !!x); if (els.length && playAoe('bloom', els, { hooks: fxHooksRef.current }) > 0) played = true }
        if (!played) fxRef.current?.spawn({ kind: 'aoeWave', from: hFrom, rect: rect2, color: '#5ef0c0', duration: 1.6, variant: 'heal' }) }, hDelay)
    }

    // Log sinchronizacija su FX: kol vyksta showcase + ŽMK + smūgiai, nauji įrašai
    // (žala/žūtys) NErodomi – kitaip matosi kas žus dar prieš animacijas.
    if (showcaseHold > 0) {
      setLogCut(seenStart)
      if (logCutTimerRef.current) clearTimeout(logCutTimerRef.current)
      logCutTimerRef.current = setTimeout(() => setLogCut(null), showcaseHold + Math.max(0, fxSeq - (showcaseHold - SETTLE)) + 900)
    } else if (logCut !== null) {
      setLogCut(null)
    }

    // lentos skenavimas raktažodžių patarimams
    for (const s of ['you', 'ai'] as Side[]) {
      for (const u of P(game, s).units) {
        if (!u) continue
        if (u.card.keywords.includes('taunt')) queueTip('taunt')
        if (u.stealth) queueTip('stealth')
        if (u.shield) queueTip('shield')
        if (u.statuses.poisoned) queueTip('unfavorable')
      }
    }
    // vedamų žingsnių progresas pagal įvykius
    if (step?.require) {
      const done = fresh.some((e) =>
        (step.require === 'play-unit' && (e.t === 'play' || e.t === 'spell' || e.t === 'artifact') && e.side === 'you') ||
        (step.require === 'attack' && e.t === 'attack' && e.side === 'you') ||
        (step.require === 'end-turn' && e.t === 'endTurn' && e.side === 'you') ||
        (step.require === 'any-play' && e.side === 'you' && ['play', 'spell', 'artifact'].includes(e.t)))
      if (done) setStepIdx((i) => i + 1)
    }
  }, [game, step, queueTip, rectFor, fxCenter, cardByName, findCard])

  // ŽMK flash dingsta
  useEffect(() => {
    if (!zmkFlash) return
    const t = setTimeout(() => setZmkFlash(null), 2000)
    return () => clearTimeout(t)
  }, [zmkFlash])
  useEffect(() => { if (!zmkRoll) return; const t = setTimeout(() => setZmkRoll(null), 1900); return () => clearTimeout(t) }, [zmkRoll])

  // Kortų pozicijų momentinė nuotrauka (sunaikinimo skrydžio animacijai). Be deps – po kiekvieno render'io.
  // SVARBU: sekami IR padarai, IR ARTEFAKTAI. Anksčiau čia buvo tik `[data-unit-uid]`,
  // todėl mirtinas smūgis artefaktui palikdavo FX be pozicijos: DOM elemento jau nėra,
  // cache tuščias → puolėjo šuolis ir ŽMK korta nukeliaudavo į savininko avatarą (į „face").
  useEffect(() => {
    const m = new Map<string, { x: number; y: number }>()
    document.querySelectorAll('[data-unit-uid],[data-artifact-uid]').forEach((el) => {
      const id = el.getAttribute('data-unit-uid') ?? el.getAttribute('data-artifact-uid')
      if (!id) return
      const r = el.getBoundingClientRect()
      m.set(id, { x: r.left + r.width / 2, y: r.top + r.height / 2 })
    })
    // merge (ne replace): žuvusių kortų paskutinės pozicijos lieka cache – projektilai
    // skrenda į buvusią kortos vietą, o ne į savininko avatarą
    const merged = new Map(unitRectsRef.current)
    m.forEach((v, k) => merged.set(k, v))
    unitRectsRef.current = merged
  })

  // ── Tutorial fallback: žingsnis niekada neprašo neįmanomo veiksmo ──
  useEffect(() => {
    if (!game || !step?.require || game.active !== 'you' || game.winner) return
    if (step.require === 'play-unit' || step.require === 'any-play') {
      const playable = game.you.hand.some((c) =>
        c.type !== 'curse' && game.you.gold >= effectiveCost(game, 'you', c) &&
        (c.type !== 'unit' || game.you.units.some((u) => u === null)) &&
        (c.type !== 'champion'))
      if (!playable) {
        if (!practice && !vsRemote && !grantedGoldRef.current && game.you.hand.some((c) => c.type !== 'curse' && c.type !== 'champion')) {
          // suteikiam mokymo aukso, kad žingsnis būtų įvykdomas
          grantedGoldRef.current = true
          setGame((prev) => {
            if (!prev) return prev
            const g2 = cloneState(prev)
            const cheapest = Math.min(...g2.you.hand.filter((c) => c.type !== 'curse' && c.type !== 'champion').map((c) => c.gold))
            const need = Math.max(0, cheapest - g2.you.gold)
            g2.you.gold += Math.max(need, 100)
            g2.log.push({ t: 'gold', side: 'you', value: need, key: 'battle.game.tutorialGold' })
            return g2
          })
        } else {
          // vis tiek neįmanoma (pvz. tuščia ranka) – praleidžiam žingsnį
          setStepIdx((i) => i + 1)
        }
      }
    } else if (step.require === 'attack') {
      const canAttack = game.you.units.some((u) => u && canUnitAttack(game, 'you', u).ok)
      if (!canAttack) setStepIdx((i) => i + 1)
    }
  }, [game, step])

  // Logą atidarius – nuslenkam į naujausią įvykį (apačią)
  useEffect(() => {
    if (showLog && logScrollRef.current) logScrollRef.current.scrollTop = logScrollRef.current.scrollHeight
  }, [showLog, game?.log.length])

  // ── Reakcijos grandinės vartai (Reaction Chain VFX) ─────────────────────────
  // Variklis suskaičiuoja viską sinchroniškai (autoritetingai), bet ties kiekviena
  // suveikusia reakcija įsimena būsenos snapshot'ą PRIEŠ jos efektą. Čia:
  //   1) parodom snapshot'ą (reakcijos korta dar slot'e, taikinys dar nepaliestas),
  //   2) grojam grandinės animaciją ir LAUKIAM jos completion signalo,
  //   3) tik tada atskleidžiam kitą būseną (efekto rezultatą).
  // Jokių lygiagrečių grandinių: kelios reakcijos sprendžiamos griežtai po vieną.

  /** Elemento dėžutė (viewport CSS px) pagal tą pačią selektorių logiką kaip rectFor. */
  const boxFor = useCallback((ref?: { side?: Side; uid?: string; kind?: string }): { x: number; y: number; w: number; h: number } | null => {
    if (!ref) return null
    let el: Element | null = null
    if (ref.uid) {
      el = document.querySelector(`[data-unit-uid="${ref.uid}"]`) ?? document.querySelector(`[data-artifact-uid="${ref.uid}"]`)
      // Ta pati taisyklė kaip `rectFor`: jei uid nurodytas, bet korta jau sunaikinta,
      // grąžinam null. Anksčiau čia buvo nukrentama į `[data-player]` ir grandinė
      // nusitaikydavo į avatarą vietoj sunaikinto taikinio.
      if (!el) return null
    }
    if (!el && ref.side) el = document.querySelector(`[data-player="${ref.side}"]`)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }
  }, [])
  const selBox = useCallback((sel: string): { x: number; y: number; w: number; h: number } | null => {
    const el = document.querySelector(sel)
    if (!el) return null
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }
  }, [])

  /** Aktyvus vartų paleidimas (kad StrictMode dvigubas kvietimas nedubliuotų sekos). */
  const gateRunRef = useRef<{ cancelled: boolean; state: GameState; committed: boolean } | null>(null)

  /** Atskleidžia galutinę būseną ir atrakina įvestį (naudojama ir avarinio išėjimo atveju). */
  const finishGateRun = useCallback(() => {
    const run = gateRunRef.current
    if (!run) return
    if (!run.committed) { run.committed = true; run.state.reactionGates = null; setGame(run.state) }
    gateRunRef.current = null
    chainGateActiveRef.current = false
    setGateActive(false)
    const queued = pendingMutationsRef.current
    pendingMutationsRef.current = []
    for (const fn of queued) mutateRef.current?.(fn)
  }, [])

  /** Reakcijų seka: snapshot → grandinės animacija → kita būsena. Griežtai po vieną. */
  const startGateRun = useCallback(async (next: GameState) => {
    if (gateRunRef.current) { next.reactionGates = null; setGame(next); return }  // saugiklis: be persidengimų
    const gates: ReactionGate[] = next.reactionGates ?? []
    const run = { cancelled: false, state: next, committed: false }
    gateRunRef.current = run
    chainGateActiveRef.current = true
    setGateActive(true)
    const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    try {
      for (const gate of gates) {
        if (run.cancelled) break
        // 1) būsena PRIEŠ šios reakcijos efektą (reakcijos korta dar slot'e)
        const snap = consumeReactionSnapshot(gate.snapshotId)
        if (snap) { snap.reactionGates = null; setGame(snap) }
        // leidžiam atvaizduoti – pozicijos imamos iš tikrų DOM rect'ų
        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
        if (run.cancelled) break
        // ── Scenų vartai (ŽMK / raktažodžiai): tas pats mechanizmas, kitas sluoksnis ──
        if (gate.kind && gate.kind !== 'reaction') {
          if (!sceneRef.current || !isSceneFxEnabled()) continue   // sluoksnio nėra / išjungta → be animacijos
          const trackBox = (tr: { side?: Side; uid?: string; kind?: string }): SceneBox | null => {
            const b = boxFor(tr)
            if (b) return { ...b, track: () => boxFor(tr) }
            // sunaikinta korta — pozicija iš cache (kortos dydis iš etalono)
            const c = tr.uid ? unitRectsRef.current.get(tr.uid) : null
            return c ? { x: c.x, y: c.y, w: 72, h: 96 } : null
          }
          try {
            if (gate.kind === 'zmk') {
              const draws = gate.draws ?? []
              // Svečio pusėje snapshot'o nėra (jis gyvena variklio pusėje) → HP prilaikom
              // rankiniu būdu, kol skrydis nenusileido.
              const holdUids: string[] = []
              if (!snap) {
                for (const d of draws) {
                  const tr = d.target
                  if (tr.kind !== 'unit') continue
                  const cur = P(next, tr.side).units.find((u) => u?.uid === tr.uid)?.hp
                  if (cur != null) { const uid = tr.uid, hv = cur + d.dmg; holdUids.push(uid); setHpHold((h) => ({ ...h, [uid]: hv })) }
                }
              }
              const zmkDraws = draws.map((d) => {
                const pileBox = selBox(`[data-pile="zmk-${d.side}"]`) ?? selBox(`[data-pile="deck-${d.side}"]`)
                const pile: SceneBox = pileBox ?? { ...fxCenter(), w: 40, h: 54 }
                const target = trackBox(d.target) ?? (d.target.kind === 'player' ? trackBox({ side: d.target.side }) : null)
                if (!target) return null
                return { pile, target, value: d.value, pair: d.pair, picked: d.picked, faceUrl: (v: string) => zmkImg(next, v) }
              }).filter((x): x is NonNullable<typeof x> => !!x)
              if (zmkDraws.length > 0) {
                if (process.env.NODE_ENV !== 'production') console.debug(`[SceneFx] zmk draws=${zmkDraws.length}`)
                { const now = Date.now(); for (let i = 0; i < draws.length; i++) zmkSceneCreditRef.current.push(now) }
                await sceneRef.current.playZmk({ draws: zmkDraws, backUrl: zmkBackUrl(draws[0]?.side), reduced })
              }
              if (holdUids.length) setHpHold((h) => { const n = { ...h }; for (const u of holdUids) delete n[u]; return n })
            } else {
              const kind: SceneKeywordKind = gate.kind
              const from = trackBox({ side: gate.side, uid: gate.sourceUid }) ?? trackBox({ side: gate.side })
              if (!from) continue
              // Taikiniai: šio kadro efektų įvykiai žurnale (iki kito kadro) su tgt/src nuoroda
              const gi = gates.indexOf(gate)
              const endLog = gi >= 0 && gi + 1 < gates.length ? gates[gi + 1].atLog : next.log.length
              const seen = new Set<string>()
              const targets: SceneBox[] = []
              for (const ev of next.log.slice(gate.atLog, endLog)) {
                if (ev.t !== 'damage' && ev.t !== 'heal' && ev.t !== 'buff' && ev.t !== 'status' && ev.t !== 'death' && ev.t !== 'curse') continue
                const ref: TargetRef | { side: Side; uid?: string } | undefined = ev.tgt?.kind === 'unit' || ev.tgt?.kind === 'artifact' ? ev.tgt as TargetRef : ev.tgt?.kind === 'player' ? { side: ev.tgt.side ?? ev.side } : ev.src
                if (!ref) continue
                const key = ('uid' in ref && ref.uid) ? ref.uid : `p:${ref.side}`
                if (seen.has(key) || key === gate.sourceUid) continue
                seen.add(key)
                const b = trackBox(ref)
                if (b) targets.push(b)
                if (targets.length >= 6) break
              }
              const title = t(kind === 'battlecry' ? 'battle.game.kwBattlecry' : kind === 'lastwish' ? 'battle.game.kwLastwish' : 'battle.game.kwTrigger')
              if (process.env.NODE_ENV !== 'production') console.debug(`[SceneFx] ${kind} src=${gate.sourceName} targets=${targets.length}`)
              await sceneRef.current.playKeyword({ kind, from, targets, title, cardName: gate.sourceName ?? '', compact: nextKeywordIsCompact(kind), reduced })
            }
          } catch (err) {
            console.error('[SceneFx] scene failed – continuing:', err)
          }
          continue
        }
        // 2) pozicijos dinamiškai; KIEKVIENAM paveiktam taikiniui – SAVA grandinė
        //    (padarai, artefaktai, žaidėjo avataras). Taikinio nematant – dokumentuotas
        //    fallback į zonos indikatorių, bet KORTOS dydžio (ne zonos), kad kilpos
        //    neišsibarstytų per visą lentą.
        const srcBox = selBox(`[data-pile="reactions-${gate.side}"]`)
        const from = srcBox ? { x: srcBox.x, y: srcBox.y } : fxCenter()
        const refs: TargetRef[] = (gate.targets && gate.targets.length > 0)
          ? gate.targets
          : (gate.target ? [gate.target] : [])
        const MAX_CHAINS = 6   // daugiau grandinių vienu metu tampa vizualiu triukšmu
        const chainTargets = refs.slice(0, MAX_CHAINS).map((tr) => {
          const box = boxFor(tr)
          // `track` – gyvos pozicijos getter'is: ką tik iškviesta korta dar
          // „nusileidžia" (entrance spring), tad vienkartinis matavimas pataiko
          // į tarpinę poziciją ir outline nepataiko ant kortos. Sluoksnis
          // persimatuoja kiekvieną kadrą (žr. ReactionChainLayer).
          if (box) return { x: box.x, y: box.y, w: box.w, h: box.h, track: () => boxFor(tr) }
          const zone = selBox(`[data-tut="units-${tr.side}"]`)
          const c = zone ?? fxCenter()
          return { x: c.x, y: c.y }   // dydžio neduodam → sluoksnis ima kortos etaloną
        })
        if (chainTargets.length === 0) {
          const zone = selBox(`[data-tut="units-${gate.side === 'you' ? 'ai' : 'you'}"]`) ?? fxCenter()
          chainTargets.push({ x: zone.x, y: zone.y })
        }
        const card = cardByName[gate.reactionCardName] ?? seenCardsRef.current[gate.reactionCardName] ?? null
        const variant: ReactionChainVariant = /demon|orda|infern|prakeik|ugni/i.test(card?.factionName ?? '') ? 'infernal' : 'shadow'
        if (process.env.NODE_ENV !== 'production') {
          console.debug(`[ReactionAnimation] Started: reaction=${gate.reactionUid} targets=${chainTargets.length} variant=${variant} reduced=${reduced}`)
        }
        // 3) LAUKIAM animacijos completion signalo — vienintelio autoritetinio
        if (chainRef.current) {
          // Garsai dabar gyvena PAČIAME sluoksnyje (reactionLaunch/Impact/Tighten/
          // Shatter + muzikos duck) — čia jų nebedubliuojam.
          await chainRef.current.play({
            from, targets: chainTargets, variant, reduced,
            compact: nextReactionIsCompact(),
            onShake: (k) => fxRef.current?.shakeBoard(k),
          })
        } else {
          // Fallback: sluoksnio nėra (SSR/testai) – bazinė trukmė, elgesys kaip anksčiau.
          await new Promise<void>((r) => window.setTimeout(r, REACTION_CHAIN_ANIMATION_DURATION_MS))
        }
        if (process.env.NODE_ENV !== 'production') console.debug('[ReactionAnimation] Completed - applying state')
      }
    } catch (err) {
      console.error('[ReactionAnimation] failed - revealing state immediately:', err)
    } finally {
      finishGateRun()   // 4) galutinė autoritetinė būsena → efektų rezultatai matomi
    }
  }, [boxFor, selBox, fxCenter, cardByName, finishGateRun, t])

  /** Būsenos „commit" su vartais: jei variklis paliko reakcijų kadrų – atskleidžiam per animaciją. */
  const gateCommit = useCallback((next: GameState, prev: GameState): GameState => {
    if (next.reactionGates && next.reactionGates.length > 0) {
      queueMicrotask(() => { void startGateRun(next) })
      return prev
    }
    return next
  }, [startGateRun])

  // Išėjus iš kovos / išmontavus – vartai niekada nelieka užrakinti.
  useEffect(() => () => { const r = gateRunRef.current; if (r) { r.cancelled = true; chainRef.current?.cancel(); sceneRef.current?.cancel() }; setSceneGatesEnabled(false) }, [])

  // ── V3 mokymai: imperatyvus API direktoriui ───────────────────────────────
  // Leidžia pamokos žingsniui deklaratyviai pakeisti būseną (scripted statusų
  // demonstracijos, ŽMK įjungimas, prakeiksmų sėjimas) NEapeinant gateCommit.
  useEffect(() => { gameLiveRef.current = game ?? null }, [game])

  const mutate = useCallback((fn: (g: GameState) => void) => {
    if (chainGateActiveRef.current) { pendingMutationsRef.current.push(fn); return }
    setGame((prev) => {
      if (!prev) return prev
      const g = cloneState(prev)
      try { fn(g) } catch (e) { console.error('[tutorial] mutate', e) }
      return gateCommit(g, prev)
    })
  }, [gateCommit])
  useEffect(() => { mutateRef.current = mutate }, [mutate])

  const tutApi = useMemo<TutorialGameApi>(() => ({
    mutate,
    inspectCard: (cardName) => {
      if (!cardName) { inspectHeldRef.current = false; setInspectDocked(false); setInspect(null); return }
      const g = gameLiveRef.current
      if (!g) return
      const card = g.you.hand.find((c) => c.name === cardName)
        ?? g.you.units.find((u) => u?.card.name === cardName)?.card
        ?? g.ai.units.find((u) => u?.card.name === cardName)?.card
        ?? null
      if (!card) { console.warn('[tutorial] inspectCard: kortos nerasta:', cardName); return }
      inspectHeldRef.current = false      // NE „laikai–matai": lieka atidaryta iki uždarymo
      setInspectDocked(false)
      setInspect(card)
    },
    collapseHand: () => setHandExpanded(false),
  }), [mutate])
  useEffect(() => { if (tutorial?.active) tutorial.onApi?.(tutApi) }, [tutorial, tutApi])
  useEffect(() => { try { tutorialRef.current?.onHand?.(handExpanded) } catch { /* mokymai niekada nelaužia kovos */ } }, [handExpanded])
  // Kampanijos scenarijui — tas pats saugus mutate kelias (clone → fn → gateCommit)
  useEffect(() => { onCampaignApi?.(tutApi) }, [onCampaignApi, tutApi])

  // ── AI ėjimo ciklas ──
  useEffect(() => {
    if (vsRemote) return  // PvP – jokio AI
    if (!game || game.winner || game.active !== 'ai' || popupBlocks || chainBlocks || gateActive || zmkBlocks || peekBlocks || arrangeBlocks || revealBlocks || summonBlocks || choiceBlocks || copyBlocks || lastwishBlocks || returnBlocks || mulliganBlocks || coinBlocks || campBlocks) return
    // Botas „mąsto" 1–3 s tarp veiksmų (žmogiškas tempas — spėji pamatyti kas vyksta).
    // Kai rodomas kino pop-up — botas stabteli 5 s (kad spėtum pamatyti), tada žaidžia toliau.
    // Tutorial scripted ėjimai lieka greiti (1 s), kad pamokos nevilkintų.
    // Playtest 2026-09-19: nesimato, kas ka paveike - DI veiksmai retinami (1.8-3.2 s), kad spetum pamatyti.
    const delay = cine.current ? 5000 : (tutorial?.active ? 1000 : (1800 + Math.floor(Math.random() * 1400)))
    const t = setTimeout(() => {
      setGame((prev) => {
        if (!prev || prev.winner || prev.active !== 'ai') return prev
        try {
          const g = cloneState(prev)
          if (tutorial?.active && tutorial.enemyTurn) { tutorial.enemyTurn(g); return gateCommit(g, prev) }
          // Poligonas: pasyvus priešas — jokių veiksmų, tik ėjimo perdavimas.
          if (sandbox?.passiveAi) { endTurn(g); if (!g.winner) beginTurn(g); return gateCommit(g, prev) }
          const act = aiNextAction(g, { difficulty, weights: aiStrategy })
          if (!act) {
            endTurn(g)
            if (!g.winner) beginTurn(g)
          }
          return gateCommit(g, prev)
        } catch (err) {
          // AI klaida neturi sugriauti viso žaidimo – tiesiog saugiai baigiam ėjimą.
          console.error('[AI] klaida sprendžiant ėjimą – baigiu AI ėjimą:', err)
          const g2 = cloneState(prev)
          try { endTurn(g2); if (!g2.winner) beginTurn(g2) } catch { /* */ }
          return g2
        }
      })
    }, delay)
    return () => clearTimeout(t)
  }, [game, popupBlocks, chainBlocks, gateActive, zmkBlocks, peekBlocks, arrangeBlocks, revealBlocks, summonBlocks, choiceBlocks, copyBlocks, lastwishBlocks, returnBlocks, mulliganBlocks, coinBlocks, campBlocks, difficulty, ranked, aiStrategy, cine.current, sandbox?.passiveAi])

  // ── Žaidėjo veiksmai ──
  const myTurn = !!game && game.active === 'you' && !game.winner

  // ── Game-feel telemetrija: kiek laiko įvestis užrakinta savo ėjimo metu ─────
  // Baseline fazei 1; po fazių 3/5 turi matytis skirtumas (GAME-FEEL-REPORT §4).
  useEffect(() => {
    noteLockState(actionsLocked, myTurn)
  }, [actionsLocked, myTurn])

  // ── Kovos atlygis + level-up šventė (config-driven v2; bot/unranked; ne demo/ranked/campaign) ──
  // Ranked atlygis skiriamas RankedClient. Bot/unranked eina per rvn_report_match_v2
  // (config reikšmės, validumas, dienos cap, level rewards) — vienas šaltinis.
  const [matchReward, setMatchReward] = useState<{ gold: number; xp: number; seasonXp: number; before: number; after: number; valid: boolean; levelRewards: LevelRewardEntry[]; firstWinBonus?: number; eventTitle?: string | null } | null>(null)
  // Po kovos įvykdyti pasiekimai — VIENA tvarkinga santrauka (ne keli popup'ai).
  // Užsipildo TIK po serverio patvirtinimo (rvn_get_recent_achievements).
  const [matchAchievements, setMatchAchievements] = useState<RecentAchievement[]>([])
  const [luDismissed, setLuDismissed] = useState(false) // level-up šventės uždarymas (Fazė 3 overlay)
  // ── Kovų prieš DI žurnalas (772): būsenos nuotrauka kiekvieno ėjimo pradžioje + suspaustas žurnalas kovos gale ──
  const botLogOn = !vsRemote && !spectator && !sandbox && !tutorial?.active && deckId !== DEMO_DECK_ID
  const botSnapsRef = useRef<TurnSnap[]>([])
  const botLogSentRef = useRef(false)
  const botTurn = game?.globalTurn ?? -1, botActive = game?.active
  useEffect(() => {
    if (!botLogOn || !game || game.winner) return
    try { const sn = botSnapsRef.current; if (sn.length < 200 && !(sn.length && sn[sn.length - 1].n === game.globalTurn && sn[sn.length - 1].a === game.active)) sn.push(snapTurn(game)) } catch { /* */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botLogOn, botTurn, botActive])
  useEffect(() => {
    if (!botLogOn || !game?.winner || botLogSentRef.current) return
    botLogSentRef.current = true
    void uploadBotMatchLog({
      g: game, clientMatchId: clientMatchIdRef.current, mode: ranked ? 'ranked' : onCampaignResult ? 'campaign' : (rewardMode ?? 'bot'),
      difficulty, opponentDeck: opponentDeck ?? null, format,
      durationSeconds: Math.round((Date.now() - (matchStartRef.current || Date.now())) / 1000),
      snaps: botSnapsRef.current, aiDeck: oppCards, playerDeck: deckCards,
      aiDeckKind: opponentDeckId ? 'deck' : opponentStarterId ? 'starter' : opponentFaction ? (difficulty === 'hard' ? 'built' : 'random') : 'other',
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botLogOn, game?.winner])
  const matchRewardRef = useRef(false)
  useEffect(() => {
    if (!game?.winner || matchRewardRef.current) return
    if (deckId === DEMO_DECK_ID || ranked || onCampaignResult || spectator) return
    matchRewardRef.current = true
    const won = game.winner === 'you'
    if (practice && !vsRemote) { try { onPracticeResult?.(won) } catch { /* callback niekada nelaužia kovos */ } }
    const mode: MatchMode = rewardMode ?? (vsRemote ? 'unranked' : 'bot')
    const durationSeconds = Math.round((Date.now() - (matchStartRef.current || Date.now())) / 1000)
    const turns = game.globalTurn
    reportMatchV2({
      clientMatchId: clientMatchIdRef.current, mode, result: won ? 'win' : 'loss',
      durationSeconds, turns, playerActions: turns, opponentActions: turns,
      opponentId: net?.opponentId ?? null, opponentType: vsRemote ? 'human' : 'bot',
      difficulty: practice && !vsRemote ? difficulty : undefined, opponentDeck: practice && !vsRemote ? opponentDeck : undefined,
      format,
    }).then((r) => {
      if (!r) return
      const before = r.accountXpBefore ?? 0
      const after = r.accountXpAfter ?? before
      setMatchReward({
        gold: r.rewards?.silver ?? 0, xp: r.rewards?.account_xp ?? 0, seasonXp: r.rewards?.season_xp ?? 0,
        before, after, valid: !!r.valid, levelRewards: r.levelRewards ?? [], firstWinBonus: r.firstWinBonus ?? 0,
        eventTitle: r.event ? ((getLocale() === 'en' && r.event.titleEn) ? r.event.titleEn : r.event.titleLt) : null,
      })
      if (r.valid && getLevelForXp(after) > getLevelForXp(before)) { try { playSuccess() } catch { /* fx niekada nelaužia UI */ } }
      // Dienos užduočių telemetrija (kortos/žala/kill'ai/…): matches eilutė jau egzistuoja.
      try {
        const st = collectMatchStats(game, 'you')
        debugLogFeelTelemetry(st)   // DEV: game-feel skaičiai matomi konsolėje (F12)
        // Telemetrijos UPDATE suveikia trg_ach_after_match → po jo paimam ką tik
        // įvykdytus pasiekimus vienai santraukai rezultato ekrane.
        void reportMatchStats(clientMatchIdRef.current, st, dominantFactionId(deckCards ?? null))
          // QA #4: pasiekimai atsiranda trg_ach_after_match trigger'io metu (t.y. KA TIK,
          // per reportMatchStats), tad siauras 15 s langas rodo tik SIOS kovos pasiekimus
          // ir nebegriebia istoriniu (pvz. senos "Pirma reitingo pergale" po pralaimejimo).
          .then(() => getRecentAchievements(15))
          .then((a) => { if (a.length) setMatchAchievements(a) })
          .catch(() => { /* santrauka neprivaloma */ })
      } catch (err) { console.warn('[quests] telemetrija nepavyko:', err) }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.winner])

  // Ranked rezultato pranešimas tėvui (kovai pasibaigus; tik kartą)
  const rankedReportedRef = useRef(false)
  const hpLowestRef = useRef(40)
  useEffect(() => { if (game?.you) hpLowestRef.current = Math.min(hpLowestRef.current, game.you.hp) }, [game?.you?.hp])
  useEffect(() => {
    // endShown vartai: RankedResult ekranas iki siol issokdavo AKIMIRKSNIU po 0 HP,
    // o avataro sprogimas + defeat/victory frazes likdavo fone. Dabar rezultatas
    // tevui pranesamas tik pabaigos sekai pasibaigus (endShown: 'win' seka
    // tBoom+2000 arba 12 s backstop) - kaip iprastame rezimo modale.
    if (!ranked || !game?.winner || !endShown || rankedReportedRef.current) return
    rankedReportedRef.current = true
    const meWon = game.winner === 'you' // ir host'as, ir svečias lokaliai mato save kaip 'you' (swapPerspective)
    const me = game.you, opp = game.ai
    const cnt = (arr: typeof me.discard, t: string) => arr.filter((c) => c.type === t).length
    const creaturesLost = cnt(me.discard, 'unit'), creaturesKilled = cnt(opp.discard, 'unit')
    const championsLost = cnt(me.discard, 'champion'), championsKilled = cnt(opp.discard, 'champion')
    // 928: statistika siunčiama tik PO to, kai serveris įrašo kovą – kitaip ji atkeliaudavo pirma,
    // gaudavo „match_not_found“ ir dienos užduotys (žala, iškvietimai…) po reitingo kovų nejudėdavo.
    const recorded = recordRankedMatch({ clientMatchId: clientMatchIdRef.current, result: meWon ? 'win' : 'loss',
      durationSeconds: Math.round((Date.now() - (matchStartRef.current || Date.now())) / 1000),
      turns: game.globalTurn, playerActions: game.globalTurn, opponentActions: game.globalTurn, opponentId: net?.opponentId ?? null })
    try {
      const st = collectMatchStats(game, 'you')
      debugLogFeelTelemetry(st)   // DEV: game-feel skaičiai matomi konsolėje (F12)
      const mid = clientMatchIdRef.current, fac = dominantFactionId(deckCards ?? null)
      void recorded.catch(() => null).then(() => reportMatchStats(mid, st, fac)).catch((err) => console.warn('[quests] telemetrija (ranked) nepavyko:', err))
    } catch (err) { console.warn('[quests] telemetrija (ranked) nepavyko:', err) }
    onRankedResult?.({
      result: meWon ? 'win' : 'loss',
      turns: game.globalTurn,
      stats: {
        creaturesKilled, creaturesLost, championsKilled, championsLost,
        totalKills: creaturesKilled + championsKilled, totalDeaths: creaturesLost + championsLost,
        damageDealtToEnemyPlayer: Math.max(0, opp.maxHp - opp.hp), damageTaken: Math.max(0, me.maxHp - me.hp),
        cardsPlayed: 0, spellsPlayed: cnt(me.discard, 'spell'), effectsTriggered: 0,
        hpRemaining: Math.max(0, me.hp), hpLowest: hpLowestRef.current,
      },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.winner, endShown])

  // Turnyras: vienkartinis kovos rezultatas tėvui (stebėtojui – ne)
  const matchEndRef = useRef(false)
  useEffect(() => {
    if (!game?.winner || matchEndRef.current || spectator || !onMatchEnd) return
    matchEndRef.current = true
    try { onMatchEnd(game.winner === 'you') } catch { /* callback niekada nelaužia kovos */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.winner])

  // Dienos užduočių įvykiai (sužaista kova + pergalė) — ne tutorial/demo
  const questReportedRef = useRef(false)
  useEffect(() => {
    if (!game?.winner || questReportedRef.current) return
    if (deckId === DEMO_DECK_ID || spectator) return
    questReportedRef.current = true
    reportQuestEvent('play_match')
    if (game.winner === 'you') reportQuestEvent((vsRemote || ranked) ? 'pvp_win' : 'pve_win')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.winner])

  // ── Campaign mode: pranešam kovos rezultatą runtime'ui (tik kartą; nieko nekeičia) ──
  const campReportedRef = useRef(false)
  useEffect(() => {
    if (!onCampaignResult || !game?.winner || campReportedRef.current) return
    campReportedRef.current = true
    const me = game.you, opp = game.ai
    const cnt = (arr: typeof me.discard, t: string) => arr.filter((c) => c.type === t).length
    onCampaignResult({
      result: game.winner === 'you' ? 'win' : 'lose',
      turns: game.globalTurn,
      stats: {
        spellsPlayed: cnt(me.discard, 'spell'),
        creaturesKilled: cnt(opp.discard, 'unit'),
        championsKilled: cnt(opp.discard, 'champion'),
        hpRemaining: Math.max(0, me.hp),
        hpLowest: hpLowestRef.current,
      },
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.winner])

  // ── PvP realtime: kanalas + veiksmų dispečeris ──
  const channelRef = useRef<RealtimeChannel | null>(null)
  const deckCardsRef = useRef<TutCard[] | null>(null)
  useEffect(() => { deckCardsRef.current = deckCards }, [deckCards])
  const [chReady, setChReady] = useState(false)
  const [chatLog, setChatLog] = useState<{ mine: boolean; text: string }[]>([])
  const [chatInput, setChatInput] = useState('')
  // Šoninio skydelio skirtukas. Telefone pokalbis „matomas“ tik atidarius stalčių.
  const [sideTab, setSideTab] = useState<SideTab>('log')
  const [sideOpen, setSideOpen] = useState(false)
  const [chatSeen, setChatSeen] = useState(0)
  const [emoteBubble, setEmoteBubble] = useState<{ side: Side; text: string; id: number } | null>(null)
  const emoteCdRef = useRef(0)
  const [friendAdded, setFriendAdded] = useState<'idle' | 'sent' | 'exists'>('idle')
  // ── 939: ryšys su serveriu – gyvybės ženklas, kanalo rūšis, nepasirodęs varžovas ──
  /** null = dar nežinom; 'private' = kanalą tikrina serveris (tik dalyviai); 'public' = senas atviras kanalas. */
  const [chanMode, setChanMode] = useState<'private' | 'public' | null>(serverMode ? 'public' : null)
  const chanErrRef = useRef(0)
  const gameRef2 = useRef<GameState | null>(null)
  gameRef2.current = game
  const noShowRef = useRef(false)
  const leaveNoShow = useCallback(() => {
    if (noShowRef.current) return
    noShowRef.current = true
    try { localStorage.removeItem(PVP_ACTIVE_KEY); if (net) localStorage.removeItem(pvpStateKey(net.matchId)) } catch { /* */ }
    if (onNoShow) onNoShow(); else onClose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [net?.matchId, onNoShow, onClose])
  useEffect(() => {
    if (!net) return
    let alive = true, first = true
    const startedAt = Date.now()
    let timer: ReturnType<typeof setTimeout> | null = null
    const beat = async () => {
      const r = await pvpPing(net.matchId)
      if (!alive) return
      if (!serverMode) {
        if (r) setChanMode(r.private ? 'private' : 'public')
        else if (first) setChanMode((m) => m ?? 'public')      // DB dar be migracijos arba nėra ryšio
      }
      first = false
      const g = gameRef2.current
      if (!spectator && !g?.winner) {
        if (r?.status === 'cancelled') { leaveNoShow(); return }
        // Varžovas nepasirodė: host'as jo nematė kanale, svečias negavo būsenos.
        const missing = !net.resume && (isHost ? !sawOppRef.current : !g)
        const waited = Date.now() - startedAt
        if (missing && waited >= 30_000 && ((await pvpCancel(net.matchId)) || waited >= 75_000)) { if (alive) leaveNoShow(); return }
      }
      if (!alive || g?.winner) return
      timer = setTimeout(() => { void beat() }, g && sawOppRef.current ? 15_000 : 4_000)
    }
    void beat()
    return () => { alive = false; if (timer) clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [net?.matchId])

  useEffect(() => {
    if (!net || !chanMode) return
    const supabase = createClient()
    const isPrivate = !serverMode && chanMode === 'private'
    const ch = serverMode
      ? (createServerChannel({ url: pvpServerUrl()!, matchId: net.matchId, side: net.mySide === 'you' ? 'you' : 'ai' }) as unknown as RealtimeChannel)
      : supabase.channel('pvp-' + net.matchId, { config: { private: isPrivate, broadcast: { self: false } } })
    let live = true
    if (isHost) {
      ch.on('broadcast', { event: 'action' }, ({ payload }) => {
        const a = payload as NetAction
        // Svečio veiksmas ateina tinklu – host'as tikrina, kad jis atliekamas SAVO ('ai')
        // pusės vardu ir savo ėjime / savo pasirinkime (751/752, sugriežtinta 756:
        // anksčiau play/attack/champ/endTurn buvo priimami su bet kokiu `actor`).
        // Atmestas ar nepavykęs veiksmas grąžinamas svečiui kaip `reject` – kad matytų priežastį.
        const reject = (reason?: string, params?: Record<string, string | number>) => { try { ch.send({ type: 'broadcast', event: 'reject', payload: { reason: reason ?? 'battleLog.err.notYourTurn', params } }) } catch { /* */ } }
        // Pasirinkimų (resolve*) ir UI tick'ų atmetimas – tylus, kaip iki šiol; priežastį rodom tik tikriems ėjimo veiksmams.
        const loud = 'actor' in a
        setGame((prev) => {
          if (!prev) return prev
          const why = netActionNotAllowed(prev, 'ai', a)
          if (why) { if (loud) reject(why); return prev }
          const g = cloneState(prev)
          const r = applyNetAction(g, a) as { ok: boolean; reason?: string; reasonParams?: Record<string, string | number> } | undefined
          if (r && !r.ok && loud) reject(r.reason, r.reasonParams)
          return gateCommit(g, prev)
        })
      })
      ch.on('broadcast', { event: 'hello' }, () => {
        setGame((prev) => { if (prev) ch.send({ type: 'broadcast', event: 'state', payload: prev }); return prev })
        ch.send({ type: 'broadcast', event: 'skin', payload: { back: EQUIPPED_BACK } })
      })
      // Svečias atsiunčia savo (pasirinktą) kaladę – host ja sukuria AI pusę (be DB/RLS).
      ch.on('broadcast', { event: 'deck' }, ({ payload }) => {
        const cards = (payload as { cards?: TutCard[] }).cards
        // Svečio kortos ateina JO kalba – perverčiam į savo (EN/LT)
        if (!cards || cards.length === 0 || oppDeckSrcRef.current === 'db') return
        oppDeckSentRef.current = localizeCardsDeep(cards)
        if (oppDeckSrcRef.current === 'client') setOppCards(oppDeckSentRef.current)
      })
    } else if (spectator) {
      // Stebėtojas: host'o būsena BE perspektyvos keitimo (A pusė = „tu")
      ch.on('broadcast', { event: 'state' }, ({ payload }) => {
        setGame((prev) => { const g = localizeCardsDeep(payload as GameState); return prev ? gateCommit(g, prev) : g })
      })
    } else {
      ch.on('broadcast', { event: 'state' }, ({ payload }) => {
        // Host'o būsenos kortos – host'o kalba; rodom savo kalba (logika nepaliečiama)
        setGame((prev) => { const g = localizeCardsDeep(swapPerspective(payload as GameState)); return prev ? gateCommit(g, prev) : g })
      })
      // Serveris atmetė veiksmą (server-authoritative): parodom priežastį (i18n raktas).
      ch.on('broadcast', { event: 'reject' }, ({ payload }) => {
        const { reason, params } = payload as { reason?: string; params?: Record<string, string | number> }
        pushToast(reason ? t(reason, params) : t('battle.game.actionNotAllowed'))
        if (reason && /notEnoughGold/.test(reason)) flashGold()
      })
      // Host prašo svečio kaladės – atsiunčiam pasirinktą kaladę
      ch.on('broadcast', { event: 'reqdeck' }, () => {
        const cards = deckCardsRef.current
        if (cards && cards.length > 0) ch.send({ type: 'broadcast', event: 'deck', payload: { cards, curses: curseCards } })
      })
    }
    // Varžovo nugarėlė (kosmetika). Backward-safe: senas klientas be handler'io ignoruoja.
    ch.on('broadcast', { event: 'skin' }, ({ payload }) => {
      const b = (payload as { back?: SkinVisual | null }).back ?? null
      setOppBack(b, true); setSkinTick((t) => t + 1)
    })
    ch.on('broadcast', { event: 'chat' }, ({ payload }) => { const txt = (payload as { text?: string }).text; if (txt) setChatLog((l) => [...l, { mine: false, text: txt }]) })
    ch.on('broadcast', { event: 'emote' }, ({ payload }) => { onRemoteEmoteRef.current?.(payload) })
    ch.on('presence', { event: 'sync' }, () => {
      if (spectator) return
      const st = ch.presenceState() as Record<string, { side?: Side }[]>
      let opp = false
      for (const arr of Object.values(st)) for (const meta of arr) { if (meta.side && meta.side !== net.mySide) opp = true }
      if (opp) {
        sawOppRef.current = true
        // Varžovas ką tik pasirodė – pakartojam savo nugarėlę (pirmas siuntimas
        // galėjo įvykti dar jam neprisijungus, tad jis būtų rodęs default).
        try { ch.send({ type: 'broadcast', event: 'skin', payload: { back: EQUIPPED_BACK } }) } catch { /* */ }
      }
      setOppPresent(opp)
    })
    const onStatus = async (status: string) => {
      if (!live) return
      if (isPrivate && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') && ++chanErrRef.current >= 3) {
        // Privatus kanalas neveikia (pvz. nesukurtos politikos) – abu pereina į seną, kad kova vis tiek vyktų
        chanErrRef.current = -1_000
        await pvpChannelFallback(net.matchId)
        if (live) setChanMode('public')
        return
      }
      if (status === 'SUBSCRIBED') chanErrRef.current = 0
      if (status === 'SUBSCRIBED' && spectator) {
        // stebėtojas nesiregistruoja presence (host'as jo nelaiko varžovu) ir nieko nesiunčia, tik paprašo būsenos
        setChReady(true)
        ch.send({ type: 'broadcast', event: 'hello', payload: {} })
        return
      }
      if (status === 'SUBSCRIBED') {
        try { await ch.track({ side: net.mySide }) } catch { /* */ }
        setChReady(true)
        ch.send({ type: 'broadcast', event: 'skin', payload: { back: EQUIPPED_BACK } })
        if (isHost) {
          ch.send({ type: 'broadcast', event: 'reqdeck', payload: {} })
          // kanalas galėjo būti perjungtas kovos metu (939) – svečias iškart gauna dabartinę būseną
          if (gameRef2.current) ch.send({ type: 'broadcast', event: 'state', payload: gameRef2.current })
        } else {
          ch.send({ type: 'broadcast', event: 'hello', payload: {} })
          const cards = deckCardsRef.current
          if (cards && cards.length > 0) ch.send({ type: 'broadcast', event: 'deck', payload: { cards, curses: curseCards } })
        }
      }
    }
    if (isPrivate) void supabase.realtime.setAuth().catch(() => { /* subscribe parodys klaidą */ }).then(() => { if (live) ch.subscribe((st) => { void onStatus(st) }) })
    else ch.subscribe((st) => { void onStatus(st) })
    channelRef.current = ch
    setOppBack(null)
    return () => { live = false; setChReady(false); if (isServerChannel(ch)) void ch.unsubscribe(); else supabase.removeChannel(ch); channelRef.current = null; setOppBack(null) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [net?.matchId, chanMode])

  // ── Boto pokalbis ────────────────────────────────────────────────────────
  //  Botas PATS nerašo niekada – tik atsako į žaidėjo žinutę pagal jos temą
  //  (src/lib/game/botChat.ts, eilutės – battle.botChat.*).
  const botChatRef = useRef<BotChatState>({ replies: 0, used: [] })
  const botTimersRef = useRef<number[]>([])
  useEffect(() => () => { botTimersRef.current.forEach((id) => window.clearTimeout(id)); botTimersRef.current = [] }, [])
  const botChatOn = !!botChat && !vsRemote
  // Pokalbis matomas (skirtukas atidarytas, telefone – ir stalčius) → viskas perskaityta
  const chatVisible = sideTab === 'chat' && (desktopLayout || sideOpen)
  useEffect(() => { if (chatVisible) setChatSeen(chatLog.length) }, [chatVisible, chatLog.length])

  const sendBattleChat = () => {
    const txt = chatInput.trim(); if (!txt || spectator) return
    if (botChatOn) {
      setChatLog((l) => [...l, { mine: true, text: txt }]); setChatInput('')
      const reply = botReply(txt, botChatRef.current, t)
      if (reply) botTimersRef.current.push(window.setTimeout(() => setChatLog((l) => [...l, { mine: false, text: reply.text }]), reply.delayMs))
      return
    }
    if (!channelRef.current) return
    channelRef.current.send({ type: 'broadcast', event: 'chat', payload: { text: txt } })
    setChatLog((l) => [...l, { mine: true, text: txt }]); setChatInput('')
  }

  // ── Emocijos (823): 5 vardinės emocijos – avataras pats atlieka (veidas, jo frazė kaspine, efektas, balsas).
  //    Ribos: 1 per 6 s ir ne daugiau kaip 3 per 30 s. PvP: 'emote' su { k, v, text } – senas klientas rodo text (emoji),
  //    o gavus tik text (senas varžovas) rodomas senasis burbulas. Nutildymas – tik varžovo pusei, jis apie tai nesužino.
  const [avSay, setAvSay] = useState<Partial<Record<Side, { text: string; name: string | null; c: string; id: number } | null>>>({})
  const [avEmote, setAvEmote] = useState<Partial<Record<Side, { k: string; id: number; vec?: { x: number; y: number } } | null>>>({})
  const [emoteMuted, setEmoteMuted] = useState<boolean>(() => { try { return localStorage.getItem('rvn_mute_opp_emotes') === '1' } catch { return false } })
  const emoteMutedRef = useRef(emoteMuted)
  useEffect(() => { emoteMutedRef.current = emoteMuted }, [emoteMuted])
  const toggleEmoteMute = () => setEmoteMuted((m) => { try { localStorage.setItem('rvn_mute_opp_emotes', m ? '0' : '1') } catch { /* */ } return !m })
  const emoteTimesRef = useRef<number[]>([])
  const [emoteCdUntil, setEmoteCdUntil] = useState(0)
  const botEmoteAtRef = useRef(0)
  const tauntAtRef = useRef(0)
  const sayIdRef = useRef(0)
  /** Frazės kaspinas prie avataro (kartu – subtitrai balsui). false – avataras šiam įvykiui frazių neturi. */
  const showSay = (side: Side, aid: string | null, ev: string, v: number, holdMs = 2800): boolean => {
    const loc = voiceLocale()
    const text = avatarLine(aid, ev, v, loc)
    if (!text) return false
    const id = ++sayIdRef.current
    setAvSay((st) => ({ ...st, [side]: { text, name: avatarPackName(aid, loc), c: avatarFxFor(aid)?.c1 ?? '#f0b429', id } }))
    window.setTimeout(() => setAvSay((st) => (st[side]?.id === id ? { ...st, [side]: null } : st)), holdMs)
    return true
  }
  /** Variantas: iš turimų balso klipų (po admino pataisų); be balso – bet kuri frazė. */
  const pickVariant = (aid: string | null, ev: AvatarAudioEvent): number => {
    const have = avatarClipVariants(aid, ev)
    if (have.length) return have[Math.floor(Math.random() * have.length)]
    const n = avatarLineCount(aid, ev)
    return n ? 1 + Math.floor(Math.random() * n) : 1
  }
  const performEmote = (side: Side, k: EmoteKey, v: number) => {
    const aid = side === 'you' ? youAvIdRef.current : enemyAvIdRef.current
    const def = EMOTE_DEF[k]
    const id = Date.now() + (side === 'you' ? 0 : 1)
    if (!showSay(side, aid, def.ev, v)) {   // senas avataras be frazių → paprastas burbulas su piktograma
      setEmoteBubble({ side, text: def.icon, id })
      window.setTimeout(() => setEmoteBubble((bb) => bb && bb.id === id ? null : bb), 3000)
      return
    }
    setMood(side, def.face === 'smug' ? 'emoSmug' : def.face === 'shock' ? 'emoShock' : 'emoHappy')
    let vec: { x: number; y: number } | undefined
    if (k === 'threat') { const p1 = rectFor({ side }), p2 = rectFor({ side: side === 'you' ? 'ai' : 'you' }); if (p1 && p2) vec = { x: p2.x - p1.x, y: p2.y - p1.y } }
    setAvEmote((st) => ({ ...st, [side]: { k, id, vec } }))
    window.setTimeout(() => setAvEmote((st) => (st[side]?.id === id ? { ...st, [side]: null } : st)), 2400)
    playAvatarClip(aid, def.ev, v)
  }
  /** Boto emocija: ne dažniau kaip kartą per 20 s; ne mokymuose, ne poligone, ne kai varžovo emocijos nutildytos. */
  const botEmote = (k: EmoteKey, delay: number) => {
    if (vsRemote || spectator || sandbox || tutorialRef.current?.active || emoteMutedRef.current) return
    const now = Date.now()
    if (now - botEmoteAtRef.current < 20000) return
    botEmoteAtRef.current = now
    window.setTimeout(() => performEmote('ai', k, pickVariant(enemyAvIdRef.current, EMOTE_DEF[k].ev)), delay)
  }
  botEmoteRef.current = botEmote
  const sendEmote = (arg: string) => {
    if (spectator) return
    const k: EmoteKey = isEmoteKey(arg) ? arg : 'hello'
    const now = Date.now()
    const recent = emoteTimesRef.current.filter((x) => now - x < 30000)
    if ((recent.length && now - recent[recent.length - 1] < 6000) || recent.length >= 3) return
    recent.push(now); emoteTimesRef.current = recent
    setEmoteCdUntil(recent.length >= 3 ? recent[0] + 30000 : now + 6000)
    const v = pickVariant(youAvIdRef.current, EMOTE_DEF[k].ev)
    performEmote('you', k, v)
    if (vsRemote) { channelRef.current?.send({ type: 'broadcast', event: 'emote', payload: { k, v, text: EMOTE_DEF[k].icon } }); return }
    // botas atsako: pasisveikinimas → pasisveikinimas, gerai sužaista → ačiū, grasinimas → grasinimas arba oi, oi → kartais pašaipa
    const reply: EmoteKey | null = k === 'hello' ? 'hello' : k === 'wellPlayed' ? 'thanks' : k === 'threat' ? (Math.random() < 0.6 ? 'threat' : 'oops') : k === 'oops' ? (Math.random() < 0.5 ? 'threat' : null) : null
    if (reply) botEmote(reply, 1600 + Math.random() * 900)
  }
  onRemoteEmoteRef.current = (payload: unknown) => {
    if (emoteMutedRef.current) return
    const pl = (payload ?? {}) as { k?: unknown; v?: unknown; text?: string }
    if (isEmoteKey(pl.k)) { performEmote('ai', pl.k, typeof pl.v === 'number' && pl.v >= 1 && pl.v <= 20 ? Math.floor(pl.v) : 1); return }
    if (!pl.text) return
    const id = Date.now()
    setEmoteBubble({ side: 'ai', text: String(pl.text).slice(0, 8), id })
    window.setTimeout(() => setEmoteBubble((bb) => bb && bb.id === id ? null : bb), 3000)
  }
  /** Laikmačio replika: laukiantis avataras paragina delsiantį (kaspinas + balsas). Ne dažniau kaip kas 25 s. */
  const taunt = (side: Side) => {
    if (spectator || sandbox || tutorialRef.current?.active || (side === 'ai' && emoteMutedRef.current)) return
    const now = Date.now()
    if (now - tauntAtRef.current < 25000) return
    tauntAtRef.current = now
    const aid = side === 'you' ? youAvIdRef.current : enemyAvIdRef.current
    const v = pickVariant(aid, 'timer')
    if (showSay(side, aid, 'timer', v, 2600)) { setMood(side, 'emoSmug'); playAvatarClip(aid, 'timer', v) }
  }
  // Kova su DI be laikmačio: jei žaidėjas savo ėjime 45 s nieko nedaro – boto avataras paragina
  useEffect(() => {
    if (vsRemote || ranked || turnSeconds || spectator || sandbox || !game || game.winner || game.active !== 'you' || (game.globalTurn ?? 0) < 2) return
    const tm = window.setTimeout(() => taunt('ai'), 45000)
    return () => window.clearTimeout(tm)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.log?.length, game?.active, game?.winner])
  const wheelEmotes = EMOTE_KEYS.map((k) => ({ k, icon: EMOTE_DEF[k].icon, label: getLocale() === 'lt' ? EMOTE_DEF[k].lt : EMOTE_DEF[k].en }))
  const emoteMuteTitle = getLocale() === 'lt' ? (emoteMuted ? 'Varžovo emocijos nutildytos – įjungti' : 'Nutildyti varžovo emocijas') : (emoteMuted ? 'Opponent emotes muted – unmute' : 'Mute opponent emotes')
  const renderEmoteBubbleH = (side: Side) => {
    const say = avSay[side]
    if (say) {
      return (
        <div key={say.id} className="absolute z-40 pointer-events-none"
          style={{ [side === 'ai' ? 'top' : 'bottom']: '100%', marginTop: side === 'ai' ? 4 : undefined, marginBottom: side === 'you' ? 4 : undefined,
            ...(side === 'ai' ? { left: '50%' } : { right: 0 }), width: 'max-content', maxWidth: 'min(250px, 46vw)', padding: '6px 11px 7px', borderRadius: 10, textAlign: 'left',
            background: 'linear-gradient(180deg, rgba(26,18,36,0.97), rgba(12,9,18,0.97))', border: `1px solid ${say.c}99`, borderLeft: `3px solid ${say.c}`,
            boxShadow: `0 6px 18px rgba(0,0,0,0.7), 0 0 14px ${say.c}33`, animation: side === 'ai' ? 'rvnEmotePop 0.25s ease-out both' : 'rvnSayPop 0.25s ease-out both' }}>
          {say.name && <div style={{ fontSize: 9, letterSpacing: '0.08em', textTransform: 'uppercase', color: say.c, fontWeight: 700, lineHeight: 1.1, marginBottom: 2 }}>{say.name}</div>}
          <div style={{ fontSize: 13, lineHeight: 1.25, color: '#f3ead8', fontWeight: 600 }}>{say.text}</div>
        </div>
      )
    }
    if (!emoteBubble || emoteBubble.side !== side) return null
    return (
      <div className="absolute left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-2xl text-xl whitespace-nowrap z-40 pointer-events-none"
        style={{ [side === 'ai' ? 'top' : 'bottom']: '100%', marginTop: side === 'ai' ? 4 : undefined, marginBottom: side === 'you' ? 4 : undefined, background: 'rgba(20,14,30,0.96)', border: '1px solid rgba(240,180,41,0.55)', boxShadow: '0 6px 18px rgba(0,0,0,0.7)', animation: 'rvnEmotePop 0.25s ease-out' }}>
        {emoteBubble.text}
      </div>
    )
  }
  // Host transliuoja autoritetinę būseną po kiekvieno pasikeitimo
  useEffect(() => {
    if (isHost && game && channelRef.current) {
      channelRef.current.send({ type: 'broadcast', event: 'state', payload: game })
    }
  }, [game, isHost])

  // Svečias: turėdamas savo kaladę ir paruoštą kanalą – atsiunčia ją host'ui (kad
  // host sukurtų AI pusę iš TIKROS svečio kaladės, o ne nukristų į savo kaladę).
  useEffect(() => {
    if (!net || isHost || spectator || !chReady || !deckCards || deckCards.length === 0) return
    channelRef.current?.send({ type: 'broadcast', event: 'deck', payload: { cards: deckCards, curses: curseCards } })
  }, [net, chReady, deckCards, curseCards, isHost])

  // PvP host saugiklis: varžovas prisijungęs, bet per 8 s jo kaladės negavom (senas klientas) – tęsiam (fallback).
  // Neprisijungusio varžovo nelaukiam su netikra kalade – žr. „nepasirodęs varžovas" (939).
  useEffect(() => {
    if (!net || !isHost || game || oppCards !== null) return
    if (!oppPresent) return
    const t = setTimeout(() => setOppCards((c) => (c === null ? [] : c)), 8000)
    return () => clearTimeout(t)
  }, [net, isHost, game, oppCards, oppPresent])

  // PvP reconnect: išsaugom aktyvią partiją (kad galima grįžti); host saugo ir būseną
  useEffect(() => {
    if (!net || spectator) return
    try {
      localStorage.setItem(PVP_ACTIVE_KEY, JSON.stringify({
        matchId: net.matchId, isHost: net.isHost, mySide: net.mySide, opponentId: net.opponentId ?? null,
        deckId, opponentDeckId: opponentDeckId ?? null, opponentName: opponentName ?? null, deckName, ts: Date.now(),
      }))
    } catch { /* */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [net?.matchId])
  useEffect(() => {
    if (!net || !game) return
    if (isHost) { try { localStorage.setItem(pvpStateKey(net.matchId), JSON.stringify(game)) } catch { /* */ } }
    if (game.winner) { try { localStorage.removeItem(PVP_ACTIVE_KEY); localStorage.removeItem(pvpStateKey(net.matchId)) } catch { /* */ } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game, isHost, net?.matchId])

  // PvP grace: varžovui atsijungus – 30s laukiam; neprisijungus – pergalė
  useEffect(() => {
    const stop = () => { if (graceRef.current) { clearInterval(graceRef.current); graceRef.current = null } }
    if (!net || serverMode || spectator || !game || game.winner || oppPresent || !sawOppRef.current) { stop(); setOppMissingLeft(null); return }   // serverio režime pergalę dėl dingusio varžovo skelbia serveris
    if (graceRef.current) return
    let left = 30
    setOppMissingLeft(left)
    graceRef.current = setInterval(() => {
      left -= 1
      setOppMissingLeft(left)
      if (left <= 0) {
        stop()
        setGame((g) => { if (!g || g.winner) return g; const c = cloneState(g); c.winner = 'you'; c.log.push({ t: 'win', side: 'you', key: 'battle.game.opponentNoShow' }); return c })
        try { localStorage.removeItem(PVP_ACTIVE_KEY); localStorage.removeItem(pvpStateKey(net.matchId)) } catch { /* */ }
      }
    }, 1000)
    return stop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [oppPresent, game?.winner, net?.matchId])

  /** Struktūruotas veiksmas: svečias siunčia host'ui, host/lokalus – taiko vietoje. */
  const doAction = useCallback((a: NetAction) => {
    if (net?.spectator) return
    if ((a.t === 'play' || a.t === 'resolveLastwish') && 'targets' in a && a.targets && a.targets.length > 1) chosenTargetsRef.current = a.targets
    if (isGuest) {
      channelRef.current?.send({ type: 'broadcast', event: 'action', payload: swapAction(a) })
      return
    }
    setGame((prev) => {
      if (!prev) return prev
      const g = cloneState(prev)
      let tutCommit: (() => void) | undefined
      if (tutorial?.active && tutorial.gate) {
        const v = tutorial.gate(a, g)
        tutCommit = v.commit
        if (!v.ok) { if (v.hint) pushToast(v.hint); return prev }
      }
      const r = applyNetAction(g, a)
      if (r && !r.ok) {
        const rr = r as {
          reason?: string
          reasonParams?: Record<string, string | number>
          reasonRefs?: { side: Side; uid: string }[]
        }
        pushToast(rr.reason ? t(rr.reason, rr.reasonParams) : t('battle.game.actionNotAllowed'))
        if (rr.reason && /notEnoughGold/.test(rr.reason)) flashGold()
        // Status VFX: bandymas veikti su frozen/stunned → trigger animacija ant kortos
        const aid = (a as { uid?: string; attackerUid?: string }).attackerUid ?? (a as { uid?: string }).uid
        if (aid && r.reason) {
          const st = r.reason === 'battleLog.err.unitFrozen' ? 'frozen' : r.reason === 'battleLog.err.unitStunned' ? 'stunned' : null
          if (st) publishStatusVfx({ seq: -(Date.now() * 4 + Math.floor(Math.random() * 4)), type: 'trigger', cardId: aid, statusId: st })
        }
        // Fazė 8: Pasišaipymas — paryškinam BŪTENT tuos padarus, kurie verčia
        // rinktis kitą taikinį. Tekstas paaiškina, o vaizdas parodo, KAS kaltas.
        if (rr.reasonRefs?.length) {
          for (const ref of rr.reasonRefs) {
            publishStatusVfx({ seq: -(Date.now() * 4 + Math.floor(Math.random() * 4)), type: 'trigger', cardId: ref.uid, statusId: 'taunt' })
            invalidPulse(document.querySelector(`[data-unit-uid="${ref.uid}"]`))
            fxRef.current?.shakeUnit(ref.uid, 'soft')
          }
        }
        return prev
      }
      tutCommit?.()   // mokymai: veiksmas įvyko – mokytojo replika praleidžiama
      return gateCommit(g, prev)   // reakcijos → būsena atskleidžiama po grandinės animacijos
    })
  }, [isGuest, pushToast, flashGold, tutorial, gateCommit, t])

  // ── Nuoseklūs Kovos šūksnio iškvietimai ─────────────────────────────────────
  // Kol `game.summonChain` netuščias, kas BATTLECRY_SEQUENTIAL_SUMMON_DELAY_MS
  // siunčiam `advanceSummon` – variklis įrašo į mūšio būseną VIENĄ padarą
  // (iš naujo patikrinęs laisvas vietas ir įvykdęs jo paties Kovos šūksnį).
  // Tai NE vizualus atidėjimas: būsena keičiasi būtent šiais žingsniais.
  // Komponentui išsimontavus grandinė nepradingsta – ją saugiai užbaigia
  // variklio flushSummonChain() prie kito veiksmo.
  useEffect(() => {
    const n = game?.summonChain?.length ?? 0
    if (!n || game?.winner || isGuest) return
    if (process.env.NODE_ENV !== 'production') {
      const f = game!.summonChain![0]
      console.debug(`[BattlecryQueue] Waiting ${BATTLECRY_SEQUENTIAL_SUMMON_DELAY_MS} ms before next summon (frames: ${n}, remaining: ${f.remaining}, src: ${f.sourceName})`)
    }
    const id = window.setTimeout(() => doAction({ t: 'advanceSummon' }), BATTLECRY_SEQUENTIAL_SUMMON_DELAY_MS)
    return () => window.clearTimeout(id)
  }, [game, game?.summonChain, game?.winner, isGuest, doAction])

  // Paskutinis noras su rankiniu taikiniu: įjungiam taikinio pasirinkimo režimą.
  // Jei tinkamų taikinių nebėra (pvz. visi jau žuvo) – auto-resolve.
  useEffect(() => {
    const pl = game?.pendingLastwish
    if (!pl || pl.side !== 'you' || game?.winner) return
    if (select?.kind === 'lastwish') return
    const m = pl.mappings[0]
    if (!m) return
    const avail = spellTargetRefs(game!, 'you', m)
    if (avail.length === 0) { doAction({ t: 'resolveLastwish', targets: [] }); return }
    if (isFixedTarget(m, avail.length)) { doAction({ t: 'resolveLastwish', targets: [avail[0]] }); return }
    const need = Math.min(Math.max(1, m.hitCount ?? 1), avail.length)
    setSelect({ kind: 'lastwish', need, picked: [] })
    pushToast(t(pl.names?.[0]?.turn ? 'battle.game.toastEffectTarget' : 'battle.game.toastLastwishTarget', { card: pl.names?.[0]?.card ?? pl.cardName, need }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.pendingLastwish, game?.winner])

  // Kovos šūksnis laukia taikinio (pendingBattlecry): iškart įjungiam taikymo režimą (928), kad nereikėtų
  // atspėti, jog pirma reikia bakstelėti švytinčią kortą. Atšaukus – korta švyti, bakstelėjus galima tęsti.
  // Automatiškai – tik kai taikinį nulemia pati korta arba vienintelis taikinys atsirado priešo ėjimu.
  const bcPromptRef = useRef('')
  const artLpRef = useRef(false)   // artefakto apžiūra atidaryta palaikymu
  useEffect(() => {
    const pb = game?.pendingBattlecry
    if (!pb || pb.side !== 'you' || game?.winner) return
    const un = game!.you.units.find((x) => x?.uid === pb.uid)
    const m = un ? (un.card.mappings ?? [])[pb.idx[0]] : null
    if (!m) return
    const refs = spellTargetRefs(game!, 'you', m).filter((x) => !('uid' in x) || x.uid !== pb.uid)
    if (refs.length === 1 && (isFixedTarget(m, 1) || !myTurn)) { doAction({ t: 'resolveBattlecry', target: refs[0] }); setSelect(null); return }
    const key = `${pb.uid}:${game!.globalTurn}`
    if (!myTurn || !refs.length || select || bcPromptRef.current === key) return
    bcPromptRef.current = key
    setSelect({ kind: 'battlecry', uid: pb.uid })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.pendingBattlecry, game?.winner, myTurn])

  // PvP: užkraunam varžovo viešą profilį + viešas kalades
  useEffect(() => {
    if (!net?.opponentId) return
    const supabase = createClient()
    supabase.from('profiles').select('id, username, display_name, avatar_url, level, is_public').eq('id', net.opponentId).maybeSingle()
      .then(({ data }) => { if (data) setOppProfile(data as typeof oppProfile) })
    supabase.from('decks').select('id, name').eq('user_id', net.opponentId).eq('visibility', 'public').or(DECKS_VISIBLE_OR).order('updated_at', { ascending: false }).limit(6)
      .then(({ data }) => setOppDecks(((data as { id: string; name: string }[]) ?? [])))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [net?.opponentId])

  // PvP: ėjimo laikmatis. PERF: parent laiko tik deadline (1 render per ėjimą);
  // tiksintis skaičius renderinamas izoliuotame <TurnTimer/> — visas board
  // NEBE re-renderinamas kas 500 ms. Pabaigos tikrinimas čia — be setState.
  useEffect(() => {
    if (!(vsRemote || ranked || turnSeconds) || spectator || !game || game.winner) { setTurnDeadline(null); return }
    const deadline = Date.now() + (turnSeconds ?? 120) * 1000
    setTurnDeadline(deadline)
    let warned = false
    const iv = setInterval(() => {
      // 823: likus 20 s laukiantis avataras paragina delsiantį
      if (!warned && deadline - Date.now() <= 20000) { warned = true; taunt(game.active === 'you' ? 'ai' : 'you') }
      if (Date.now() >= deadline) {
        clearInterval(iv)
        // Kortų keitimo fazėje laikmatis patvirtina keitimą (iki 939 baigdavo ėjimą, kuris dar neprasidėjęs)
        const pm = gameRef2.current?.pendingMulligan
        if (pm) { if (pm.you) doAction({ t: 'mulligan', actor: 'you', uids: [] }) }
        else if (game.active === 'you') doAction({ t: 'endTurn', actor: 'you' })
      }
    }, 500)
    // 939: varžovo laikmatį taiko ir host'as (iki šiol kiekvienas klientas – tik sau, tad pakeistas
    // ar užmigęs klientas galėjo laikyti ėjimą be galo). 8 s atsarga tinklo vėlavimui.
    const force = net && isHost && !spectator
      ? setTimeout(() => setGame((prev) => {
        if (!prev || prev.winner || (prev.pendingMulligan ? !prev.pendingMulligan.ai : prev.active !== 'ai')) return prev
        const g = cloneState(prev)
        const r = applyNetAction(g, prev.pendingMulligan ? { t: 'mulligan', actor: 'ai', uids: [] } : { t: 'endTurn', actor: 'ai' }) as { ok: boolean } | undefined
        return r && !r.ok ? prev : gateCommit(g, prev)
      }), (turnSeconds ?? 120) * 1000 + 8000) : null
    return () => { clearInterval(iv); if (force) clearTimeout(force) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vsRemote, ranked, turnSeconds, spectator, game?.globalTurn, game?.active, game?.winner])

  // Savo profilio vardas (ėjimo juostai)
  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data }) => {
      const uid = data.user?.id
      if (!uid) return
      supabase.from('profiles').select('username, display_name').eq('id', uid).maybeSingle()
        .then(({ data: p }) => { const pr = p as { username?: string; display_name?: string } | null; if (pr) setMyName(pr.display_name || pr.username || null) })
    })
  }, [])

  // Backstop: jei dėl kokios nors priežasties 'win' įvykio seka nesuveikė – pabaigos
  // ekranas vis tiek parodomas po 6 s (o avataras pažymimas subyrėjusiu iškart).
  useEffect(() => {
    if (!game?.winner || endShown) return
    const tm = window.setTimeout(() => setEndShown(true), 12000)
    return () => window.clearTimeout(tm)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.winner, endShown])

  // Žemas HP (≤25 %): tylus širdies plakimas, kol kova vyksta (761). Sustoja pagijus, pasibaigus kovai ar paslėpus langą.
  const lowHpNow = !!game && !game.winner && game.you.hp > 0 && game.you.hp <= Math.ceil(game.you.maxHp * 0.25)
  useEffect(() => {
    if (!lowHpNow) return
    const beat = () => { if (typeof document === 'undefined' || !document.hidden) playBattleSound('heartbeat', 0.3) }
    beat()
    const iv = window.setInterval(beat, 1150)
    return () => window.clearInterval(iv)
  }, [lowHpNow])

  // Ėjimui pasikeitus – per vidurį ekrano parodom kieno eilė (nickas + „eilė")
  useEffect(() => {
    if (!game || game.winner) return
    if (game.globalTurn === lastTurnRef.current) return
    lastTurnRef.current = game.globalTurn
    if (game.globalTurn === 0) return
    const you = game.active === 'you'
    const name = you ? (myName || t('battle.game.you')) : (oppProfile?.display_name || oppProfile?.username || opponentName || t('battle.game.opponent'))
    setTurnBanner({ name, you })
    playBattleSound(you ? 'turnStart' : 'turnStartEnemy', you ? 0.45 : 0.3)   // „tavo eilė" girdima net žiūrint kitur (757)
    // ── Fazė 10: ėjimo pradžios ritualas ────────────────────────────────────
    // Baneris → aukso skaitiklio fill (+ monetos garsas) → lentos „ready" pulsas.
    // Įvestis NEUŽRAKINAMA: ritualas tik lydi, o ne stabdo.
    const ritual: number[] = []
    if (you) {
      ritual.push(window.setTimeout(() => {
        const gEl = document.querySelector('[data-tut="gold"]') as HTMLElement | null
        if (gEl) {
          gEl.classList.remove('rvn-turn-gold'); void gEl.offsetWidth; gEl.classList.add('rvn-turn-gold')
          window.setTimeout(() => gEl.classList.remove('rvn-turn-gold'), TURN_RITUAL.goldFillMs + 60)
        }
        playBattleSound('draw', 0.28)
      }, TURN_RITUAL.goldDelayMs))
      ritual.push(window.setTimeout(() => {
        const board = document.querySelector('[data-tut="units-you"]') as HTMLElement | null
        if (board) {
          board.classList.remove('rvn-turn-ready'); void board.offsetWidth; board.classList.add('rvn-turn-ready')
          window.setTimeout(() => board.classList.remove('rvn-turn-ready'), TURN_RITUAL.readyPulseMs + 60)
        }
      }, TURN_RITUAL.goldDelayMs + TURN_RITUAL.goldFillMs))
    }
    const tm = setTimeout(() => setTurnBanner(null), TURN_RITUAL.bannerMs)
    return () => { clearTimeout(tm); for (const r of ritual) window.clearTimeout(r) }
  }, [game?.globalTurn, game?.active, game?.winner, myName, oppProfile, opponentName])

  // ── Čempiono aukojimo scena (934) ──
  const tributeCardRef = useRef<TutCard | null>(null)
  const onTributeState = useCallback((s: TributeState) => { try { tutorialRef.current?.onTribute?.(s) } catch { /* mokymai niekada nelaužia kovos */ } }, [])
  // Pasibaigė ėjimas ar kova (pvz. laikmatis) – aukojimas nutraukiamas, niekas nepaaukota.
  const tributeOpen = select?.kind === 'sacrifice'
  useEffect(() => { if (tributeOpen && (!myTurn || game?.winner) && Date.now() - tributeBurnAtRef.current > 1500) { tributeCardRef.current = null; setSelect(null) } }, [tributeOpen, myTurn, game?.winner])

  const onHandCardClick = (c: TutCard) => {
    if (!myTurn) { pushToast(t('battle.game.toastWaitTurn')); return }
    if (actionsLocked) return
    if (step?.require === 'end-turn') { pushToast(t('battle.game.toastEndTurnNow')); return }
    if (select?.kind === 'discard') {
      doAction({ t: 'discardForGold', actor: 'you', uid: c.uid })
      setSelect(null)
      if (hMobile || desktopLayout) setHandExpanded(false)
      return
    }
    if (c.type === 'champion') {
      const fam = c.championGroup ?? null
      const ph = c.championPhase ?? null
      const champOnField = game!.you.units.find((u) => u?.isChampion && (fam ? u.card.championGroup === fam : true))
      const canEvolveNow = ph != null && !!champOnField && champOnField.phase === ph - 1
      // Aukštesnė fazė, kurios dabar negalima nei iškviesti (≠1), nei evoliucionuoti → siūlom keisti į žemesnę
      if (ph != null && ph > 1 && !canEvolveNow) {
        const opts: number[] = []
        // Žemesnė fazė gali būti kaladėje ARBA kapinyne (variklis palaiko abu)
        for (let tp = 1; tp < ph; tp++) {
          const inDeck = game!.you.deck.some((d) => d.championGroup === fam && d.championPhase === tp)
          const inGrave = game!.you.discard.some((d) => d.championGroup === fam && d.championPhase === tp)
          if (inDeck || inGrave) opts.push(tp)
        }
        if (opts.length > 0) { playUiClick(); setChampSwap({ cardUid: c.uid, name: c.name, phase: ph, options: opts }); return }
        pushToast(t('battle.game.toastNeedPhase', { phase: ph - 1 }))
        return
      }
      const hasBoardSac = game!.you.units.some((u) => u && !u.isChampion)
      const handSacCount = game!.you.hand.filter((h) => h.uid !== c.uid).length
      if (!hasBoardSac && handSacCount < 2) { pushToast(t('battle.game.toastChampionTribute')); return }
      { const cNow = effectiveCost(game!, 'you', c); if (game!.you.gold < cNow) { pushToast(t('battle.game.toastNotEnoughGold', { cost: cNow, gold: game!.you.gold })); flashGold(); return } }
      // Ar čempioną apskritai leis iškviesti (mokymų žingsnis, laisva vieta lauke) – sužinom PRIEŠ aukojant.
      const unitUid = game!.you.units.find((u) => u && !u.isChampion)?.uid
      const handUids = game!.you.hand.filter((h) => h.uid !== c.uid).slice(0, 2).map((h) => h.uid)
      const probe = (a: NetAction): { ok: boolean; hint?: string } => {
        try {
          const g = cloneState(game!)
          if (tutorial?.active && tutorial.gate) { const v = tutorial.gate(a, g); if (!v.ok) return { ok: false, hint: v.hint } }
          const r = applyNetAction(g, a) as { ok: boolean; reason?: string; reasonParams?: Record<string, string | number> } | null | undefined
          return r && !r.ok ? { ok: false, hint: r.reason ? t(r.reason, r.reasonParams) : undefined } : { ok: true }
        } catch { return { ok: true } }   // sprendžia tikrasis veiksmas
      }
      const byHand = handUids.length >= 2 ? probe({ t: 'play', actor: 'you', uid: c.uid, tributeHandUids: handUids }) : { ok: false, hint: undefined }
      if (!byHand.ok) {
        const byUnit = unitUid ? probe({ t: 'play', actor: 'you', uid: c.uid, sacrificeUid: unitUid }) : byHand
        if (!byUnit.ok) { pushToast(byUnit.hint ?? byHand.hint ?? t('battle.game.toastChampionTribute')); return }
      }
      const drop = tributeDropRef.current
      setHoverCard(null)
      setSelect({ kind: 'sacrifice', cardUid: c.uid, origin: drop ? { x: drop.x, y: drop.y } : null, unit: drop?.unit ?? null, handAllowed: byHand.ok })
      return
    }
    const selMap = selectionMappingFor(c)
    const legacyNeedsTarget = (c.type === 'spell' || (c.type === 'unit' && c.keywords.includes('battlecry'))) && !!c.effect?.targeted
    if (selMap || legacyNeedsTarget) {
      const cNow = effectiveCost(game!, 'you', c)
      if (game!.you.gold < cNow) { pushToast(t('battle.game.toastNotEnoughGold', { cost: cNow, gold: game!.you.gold })); flashGold(); return }
      const need = Math.max(1, selMap?.hitCount ?? 1)
      const availRefs = selMap ? spellTargetRefs(game!, 'you', selMap) : []
      const avail = availRefs.length
      // Mapping reikalauja taikinio, bet TINKAMŲ taikinių nėra (su filtrais: potipis, „kitas",
      // frakcija, būsena...) – tiesiog sužaidžiam: padaras iškviečiamas, efektas praneša
      // „nėra tinkamo taikinio". Anksčiau tikrinta be filtrų → pvz. Dr. Krudžas (+1/0 kitam
      // ZOMBIE) be zombių lauke įstrigdavo taikinio pasirinkime ir nebuvo iškviečiamas.
      if (selMap && avail === 0) {
        doAction({ t: 'play', actor: 'you', uid: c.uid, slot: c.type === 'unit' ? dropSlotRef.current ?? undefined : undefined }); setSelect(null); return
      }
      // Taikinį nulemia pati korta (pvz. „pagydyk savo žaidėją“) → auto. Kitaip žaidėjas taiko pats, net jei taikinys vienas (928).
      if (selMap && isFixedTarget(selMap, avail)) {
        doAction({ t: 'play', actor: 'you', uid: c.uid, target: availRefs[0], slot: c.type === 'unit' ? dropSlotRef.current ?? undefined : undefined })
        setSelect(null)
        return
      }
      playUiClick()
      const slot = c.type === 'unit' ? dropSlotRef.current ?? undefined : undefined   // kur numesta – ten ir stos
      if (selMap && need > 1 && avail > 1) {
        setSelect({ kind: 'spellMulti', uid: c.uid, need: Math.min(need, avail), picked: [], slot })
        pushToast(`Pasirink taikinius: 0/${Math.min(need, avail)}`)
        return
      }
      setSelect({ kind: 'spell', uid: c.uid, slot })
      pushToast(t('battle.game.toastPickEffectTarget'))
      return
    }
    doAction({ t: 'play', actor: 'you', uid: c.uid, slot: c.type === 'unit' ? dropSlotRef.current ?? undefined : undefined })
    setSelect(null)
  }

  const onMyUnitClick = (u: BoardUnit) => {
    if (actionsLocked) return
    if (select?.kind === 'lastwish') { onTargetClick({ kind: 'unit', side: 'you', uid: u.uid }); return }   // tikrina, ar taikinys teisėtas
    if (!myTurn) return
    if (Date.now() - dragEndRef.current < 350) return
    if (select?.kind === 'champ') {
      // Čempiono skill'o taikinys gali būti ir SAVAS padaras (pvz. gydymas)
      const tr: TargetRef = { kind: 'unit', side: 'you', uid: u.uid }
      if (targetSet.has(targetRefKey(tr))) {
        onTargetClick(tr)   // tas pats kelias kaip priešo taikiniams (ir kelių taikinių gebėjimams)
      } else if (u.uid === select.uid) {
        playUiClick(); setSelect(null); setChampPopup(u.uid)  // paspaudus patį čempioną – atšaukti ir vėl rodyti skill sąrašą
      } else {
        rejectTarget(tr)
      }
      return
    }
    if (select?.kind === 'spell' || select?.kind === 'spellMulti' || (select?.kind === 'battlecry' && select.uid !== u.uid)) {
      onTargetClick({ kind: 'unit', side: 'you', uid: u.uid })
      return
    }
    // Special summon Kovos šūksnis laukia taikinio: paspaudus švytinčią kortą → taikinio režimas
    if (game?.pendingBattlecry?.side === 'you' && game.pendingBattlecry.uid === u.uid) {
      playUiClick()
      setSelect(select?.kind === 'battlecry' && select.uid === u.uid ? null : { kind: 'battlecry', uid: u.uid })
      return
    }
    if (u.isChampion) {
      playUiClick()
      setChampPopup(u.uid)
      return
    }
    const can = canUnitAttack(game!, 'you', u)
    if (!can.ok) { pushToast(can.reason ? t(can.reason, can.reasonParams) : ''); return }
    playUiClick()
    setSelect(select?.kind === 'attacker' && select.uid === u.uid ? null : { kind: 'attacker', uid: u.uid })
  }

  // ── Burto taikinių pažymėjimas: bakstelk = pažymi (✓), dar kartą = atžymi; „Gerai" patvirtina ──
  const toggleSpellTarget = (tr: TargetRef) => {
    if (select?.kind === 'spell') {
      // VIENAS taikinys: bakstelejimas = suzaidimas (be papildomo Gerai; playtest 2026-09-19).
      playSuccess()
      doAction({ t: 'play', actor: 'you', uid: select.uid, target: tr, slot: select.slot })
      setSelect(null)
    } else if (select?.kind === 'spellMulti' || select?.kind === 'lastwish') {
      const key = targetRefKey(tr)
      const exists = select.picked.some((p) => targetRefKey(p) === key)
      if (exists) { playUiClick(); setSelect({ ...select, picked: select.picked.filter((p) => targetRefKey(p) !== key) }); return }
      if (select.picked.length >= select.need) { pushToast(t('battle.game.toastAlreadyPicked', { need: select.need })); return }
      const np = [...select.picked, tr]
      // Paskutinis noras su VIENU taikiniu: bakstelėjimas = pasirinkta (kaip burtams), be papildomo „Gerai".
      if (select.kind === 'lastwish' && select.need === 1) {
        playSuccess()
        doAction({ t: 'resolveLastwish', targets: np })
        setSelect(null)
        return
      }
      // Keli taikiniai: surinkus visus N - patvirtinam automatiskai (Paskutinis noras lieka su Gerai).
      if (select.kind === 'spellMulti' && np.length >= select.need) {
        playSuccess()
        doAction({ t: 'play', actor: 'you', uid: select.uid, targets: np, slot: select.slot })
        setSelect(null)
        return
      }
      playUiClick()
      setSelect({ ...select, picked: np })
    }
  }
  const confirmSpellTargets = () => {
    if (select?.kind === 'spell') {
      if (!select.picked) { pushToast(t('battle.game.toastPickTargetFirst')); return }
      playUiClick()
      doAction({ t: 'play', actor: 'you', uid: select.uid, target: select.picked, slot: select.slot })
      setSelect(null)
    } else if (select?.kind === 'spellMulti') {
      if (select.picked.length !== select.need) { pushToast(t('battle.game.toastPickNTargets', { need: select.need })); return }
      playUiClick()
      doAction({ t: 'play', actor: 'you', uid: select.uid, targets: select.picked, slot: select.slot })
      setSelect(null)
    } else if (select?.kind === 'lastwish') {
      if (select.picked.length !== select.need) { pushToast(t('battle.game.toastPickNTargets', { need: select.need })); return }
      playSuccess()
      doAction({ t: 'resolveLastwish', targets: select.picked })
      setSelect(null)
    }
  }

  // ── Negalimas taikinys (935): ženklas ant jo + KODĖL ──
  const targetSetRef = useRef<Set<string>>(new Set())
  /** Ar dabar renkamasi taikinį (ataka, burtas, šūksnis, čempiono gebėjimas, paskutinis noras). */
  const targetingNow = select?.kind === 'attacker' || select?.kind === 'battlecry' || select?.kind === 'champ' || select?.kind === 'spell' || select?.kind === 'spellMulti' || select?.kind === 'lastwish'
  /** Galimų taikinių rūšys žodžiais: „priešo padarai, priešo artefaktai". */
  const allowedTargetsText = (): string => {
    const g = game
    if (!g) return ''
    const has = { eu: false, ou: false, ea: false, oa: false, ep: false, op: false }
    for (const k of targetSetRef.current) {
      const [kind, id] = [k.slice(0, k.indexOf(':')), k.slice(k.indexOf(':') + 1)]
      if (kind === 'player') { if (id === 'you') has.op = true; else has.ep = true }
      else if (kind === 'unit') { if (g.you.units.some((u) => u?.uid === id)) has.ou = true; else has.eu = true }
      else if (kind === 'artifact') { if (g.you.artifacts.some((a) => a?.uid === id)) has.oa = true; else has.ea = true }
    }
    const out: string[] = []
    const pair = (e: boolean, o: boolean, key: string) => { if (e && o) out.push(t(`battle.target.${key}Any`)); else if (e) out.push(t(`battle.target.${key}Enemy`)); else if (o) out.push(t(`battle.target.${key}Own`)) }
    pair(has.eu, has.ou, 'units'); pair(has.ea, has.oa, 'artifacts'); pair(has.ep, has.op, 'player')
    return out.join(', ')
  }
  const elOfTarget = (tr: TargetRef): Element | null => {
    const sel = tr.kind === 'player' ? `[data-player="${tr.side}"]` : tr.kind === 'unit' ? `[data-unit-uid="${tr.uid}"]` : tr.kind === 'artifact' ? `[data-artifact-uid="${tr.uid}"]` : ''
    return sel ? Array.from(document.querySelectorAll(sel)).find((e) => e.getBoundingClientRect().width > 0) ?? null : null
  }
  /** Parodo, kad šio taikinio rinktis negalima ir ką galima. Pasirinkimo režimas LIEKA įjungtas. */
  const rejectTarget = (tr: TargetRef, attackerUid?: string) => {
    if (!game) return
    playError()
    const unit = tr.kind === 'unit' ? P(game, tr.side).units.find((u) => u?.uid === tr.uid) ?? null : null
    let why = ''
    if (unit?.stealth && tr.side === 'ai') why = t('battle.target.stealth')
    else if (attackerUid) {
      // Atakos priežastį pasako pats variklis (pvz. Pasišaipymas) – ir kas kaltas, tas paryškinamas.
      try {
        const r = applyNetAction(cloneState(game), { t: 'attack', actor: 'you', uid: attackerUid, target: tr }) as { ok: boolean; reason?: string; reasonParams?: Record<string, string | number>; reasonRefs?: { side: Side; uid: string }[] } | null | undefined
        if (r && !r.ok && r.reasonRefs?.length) {
          why = t(r.reason ?? 'battleLog.err.tauntMustAttack', r.reasonParams)
          for (const ref of r.reasonRefs) { publishStatusVfx({ seq: -(Date.now() * 4 + Math.floor(Math.random() * 4)), type: 'trigger', cardId: ref.uid, statusId: 'taunt' }); fxRef.current?.shakeUnit(ref.uid, 'soft') }
        }
      } catch { /* liks bendras paaiškinimas */ }
    }
    if (!why) {
      const ok = allowedTargetsText()
      const sameKind = Array.from(targetSetRef.current).some((k) => k.startsWith(tr.kind + ':') && (tr.kind !== 'player') && (tr.side === 'you') === ((tr.kind === 'unit' ? game.you.units : game.you.artifacts) as ({ uid: string } | null)[]).some((x) => x?.uid === k.slice(k.indexOf(':') + 1)))
      why = !ok ? t('battleLog.err.invalidTarget') : sameKind ? t('battle.target.notThis') : t('battle.target.onlyThese', { list: ok })
    }
    showInvalidTarget(elOfTarget(tr), why)
    // Tuo pačiu – kur GALIMA: teisėti taikiniai trumpai pulsuoja.
    document.querySelectorAll('[data-tgt="ok"]').forEach((e) => { e.classList.remove('rvn-tgt-ping'); void (e as HTMLElement).offsetWidth; e.classList.add('rvn-tgt-ping'); window.setTimeout(() => e.classList.remove('rvn-tgt-ping'), 1100) })
  }

  const onTargetClick = (tr: TargetRef) => {
    if (actionsLocked) return
    hideInvalidTarget()
    // Taikinio režimuose leidžiam TIK pažymėtus (teisėtus) taikinius — kitaip
    // efektas su filtru (pvz. „sunaikink padarą su Provoke") eitų į bet ką.
    const kindsGated = select?.kind === 'battlecry' || select?.kind === 'spell' || select?.kind === 'spellMulti' || select?.kind === 'lastwish' || select?.kind === 'champ'
    if (kindsGated && !targetSet.has(targetRefKey(tr))) { rejectTarget(tr); return }
    if (select?.kind === 'lastwish') { toggleSpellTarget(tr); return }
    if (!myTurn) return
    if (Date.now() - dragEndRef.current < 350) return
    if (select?.kind === 'attacker') {
      const uid = select.uid
      if (!targetSet.has(targetRefKey(tr))) { rejectTarget(tr, uid); return }
      doAction({ t: 'attack', actor: 'you', uid, target: tr })
      setSelect(null)
    } else if (select?.kind === 'champ') {
      const need = select.need ?? 1
      const chU = game?.you.units.find((x) => x?.uid === select.uid)
      const steps = game && chU ? champSteps(game, championSkills(chU)[select.skillIndex]?.mappings ?? []) : []
      const step = select.step ?? 0
      // Surinkus šios dalies taikinius – arba kita dalis, arba vykdom
      const finish = (refs: TargetRef[]) => {
        const all = [...(select.done ?? []), ...refs]
        const nx = steps[step + 1]
        if (nx) { playUiClick(); setSelect({ ...select, step: step + 1, need: nx.need, picked: [], done: all }); return }
        playSuccess()
        doAction(all.length === 1 ? { t: 'champ', actor: 'you', skillIndex: select.skillIndex, target: all[0] } : { t: 'champ', actor: 'you', skillIndex: select.skillIndex, targets: all })
        setSelect(null)
      }
      if (need <= 1) { finish([tr]); return }
      // Kelių taikinių gebėjimas (pvz. Prazaras): bakst = pažymėti/nuimti;
      // surinkus visus N — vykdoma automatiškai.
      const picked = select.picked ?? []
      const key = targetRefKey(tr)
      if (!steps[step]?.m.repeatHits && picked.some((p) => targetRefKey(p) === key)) {
        playUiClick(); setSelect({ ...select, picked: picked.filter((p) => targetRefKey(p) !== key) }); return
      }
      const np = [...picked, tr]
      if (np.length >= need) { finish(np); return }
      playUiClick(); setSelect({ ...select, picked: np })
    } else if (select?.kind === 'battlecry') {
      playSuccess()
      doAction({ t: 'resolveBattlecry', target: tr })
      setSelect(null)
    } else if (select?.kind === 'spell' || select?.kind === 'spellMulti') {
      toggleSpellTarget(tr)
    }
  }

  const onEndTurn = () => {
    if (!myTurn || actionsLocked) return
    if (step && step.require && step.require !== 'end-turn') { pushToast(t('battle.game.toastDoTaskFirst')); return }
    playBattleSound('turnEnd', 0.35)
    setSelect(null)
doAction({ t: 'endTurn', actor: 'you' })
  }

  // teisėti taikiniai pažymėjimui
  const targetSet = useMemo(() => {
    if (!game) return new Set<string>()
    // Atakos tempimas → pažymim teisėtus atakos taikinius
    if (drag?.attackUid) {
      const atkU = game.you.units.find((u) => u?.uid === drag.attackUid) ?? undefined
      const ts = legalTargets(game, 'you', atkU)
      return new Set(ts.map((t) => t.kind + ':' + ('uid' in t ? t.uid : t.side)))
    }
    // Drag of a targeted card → highlight valid targets
    if (drag?.targeted) {
      const sm = selectionMappingFor(drag.card)
      const s = new Set<string>()
      if (sm) for (const t of spellTargetRefs(game, 'you', sm)) s.add(t.kind + ':' + ('uid' in t ? t.uid : t.side))
      else { for (const u of game.ai.units) if (u && !u.stealth) s.add('unit:' + u.uid); s.add('player:ai') }
      return s
    }
    if (!select) return new Set<string>()
    if (select.kind === 'attacker') {
      const atkU = game.you.units.find((u) => u?.uid === select.uid) ?? undefined
      const ts = legalTargets(game, 'you', atkU)
      return new Set(ts.map((t) => t.kind + ':' + ('uid' in t ? t.uid : t.side)))
    }
    if (select.kind === 'battlecry') {
      const pb = game.pendingBattlecry
      const un = game.you.units.find((x) => x?.uid === select.uid)
      const m = un && pb && pb.uid === select.uid ? (un.card.mappings ?? [])[pb.idx[0]] : null
      const st = new Set<string>()
      if (m) for (const t of spellTargetRefs(game, 'you', m)) if (!('uid' in t) || t.uid !== select.uid) st.add(targetRefKey(t))   // šūksnis netaiko pats savęs
      return st
    }
    if (select.kind === 'champ') {
      const ch = game.you.units.find((x) => x?.uid === select.uid)
      const sk = ch ? championSkills(ch)[select.skillIndex] : undefined
      const m = sk ? champSteps(game, sk.mappings)[select.step ?? 0]?.m ?? null : null
      const st = new Set<string>()
      if (m) for (const t of spellTargetRefs(game, 'you', m)) st.add(targetRefKey(t))
      return st
    }
    if (select.kind === 'spell') {
      const card = game.you.hand.find((c) => c.uid === select.uid)
      const sm = card ? selectionMappingFor(card) : null
      if (sm) {
        // spellTargetRefs taiko ir targetTypes, ir filtrus (sužeisti/potipis/frakcija/būsena) —
        // paryškinimas sutampa su tuo, ką variklis realiai priims.
        const s = new Set<string>()
        for (const t of spellTargetRefs(game, 'you', sm)) s.add(targetRefKey(t))
        return s
      }
      const s = new Set<string>()
      for (const u of game.ai.units) if (u && !u.stealth) s.add('unit:' + u.uid)
      for (const u of game.you.units) if (u) s.add('unit:' + u.uid)
      for (const a of game.ai.artifacts) if (a) s.add('artifact:' + a.uid)
      s.add('player:ai'); s.add('player:you')
      return s
    }
    if (select.kind === 'spellMulti') {
      const card = game.you.hand.find((c) => c.uid === select.uid)
      const sm = card ? selectionMappingFor(card) : null
      const s = new Set<string>()
      if (sm) for (const t of spellTargetRefs(game, 'you', sm)) s.add(t.kind + ':' + ('uid' in t ? t.uid : t.side))
      return s
    }
    if (select.kind === 'lastwish') {
      const m = game.pendingLastwish?.mappings[0]
      const s = new Set<string>()
      if (m) for (const t of spellTargetRefs(game, 'you', m)) s.add(targetRefKey(t))
      return s
    }
    return new Set<string>()
  }, [game, select, drag])
  targetSetRef.current = targetSet   // tempimo handler'iai gyvena sename closure – skaito iš čia
  // 935: kol renkamasi taikinį, viskas, ko taikyti NEGALIMA, pritemsta (žaidėjų portretai taip pat).
  const tgtSource = drag?.attackUid ?? (select?.kind === 'attacker' || select?.kind === 'champ' || select?.kind === 'battlecry' ? select.uid : null)
  const tgtMode: 'attack' | 'effect' | null = drag?.attackUid || (!drag && select?.kind === 'attacker') ? 'attack' : drag?.targeted || targetingNow ? 'effect' : null
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>('[data-unit-uid],[data-artifact-uid],[data-player]')
    els.forEach((el) => {
      const d = el.dataset
      const key = d.unitUid ? 'unit:' + d.unitUid : d.artifactUid ? 'artifact:' + d.artifactUid : 'player:' + d.player
      // Šaltinis neblanksta; atakuojant savi padarai irgi ne – paspaudus galima pakeisti puolėją.
      const skip = !tgtMode || targetSet.size === 0 || (!!d.unitUid && (d.unitUid === tgtSource || (tgtMode === 'attack' && !!game?.you.units.some((u) => u?.uid === d.unitUid))))
      const v = skip ? '' : targetSet.has(key) ? 'ok' : 'no'
      if ((d.tgt ?? '') !== v) { if (v) d.tgt = v; else delete d.tgt }
      // 939: kiek salvės smūgių jau skirta šiam taikiniui
      const hits = select?.kind === 'champ' ? (select.picked ?? []).filter((p) => targetRefKey(p) === key).length : 0
      const hv = hits > 1 ? '×' + hits : ''
      if ((d.hits ?? '') !== hv) { if (hv) d.hits = hv; else delete d.hits }
    })
  })
  useEffect(() => { if (tgtMode) hideInvalidTarget() }, [tgtMode, tgtSource])   // naujas taikymasis – senas ženklas nebeaktualus
  useEffect(() => hideInvalidTarget, [])

  // 939: kelių dalių gebėjime pasakom, kurio padaro dabar laukiam
  const champPickSide = (() => {
    if (select?.kind !== 'champ' || !game) return null
    const ch = game.you.units.find((x) => x?.uid === select.uid)
    const st = ch ? champSteps(game, championSkills(ch)[select.skillIndex]?.mappings ?? []) : []
    if (st.length < 2) return null
    return st[select.step ?? 0]?.m.target === 'ownUnit' ? 'own' : 'enemy'
  })()
  // Pažymėtų (✓) taikinių raktai burto select metu
  const pickedKeys = useMemo(() => {
    if (select?.kind === 'spell') return new Set<string>(select.picked ? [targetRefKey(select.picked)] : [])
    if (select?.kind === 'spellMulti' || select?.kind === 'lastwish') return new Set<string>(select.picked.map(targetRefKey))
    if (select?.kind === 'champ' && select.picked && select.picked.length > 0) return new Set<string>(select.picked.map(targetRefKey))
    return new Set<string>()
  }, [select])
  const canConfirmTargets = select?.kind === 'spell' ? !!select.picked
    : (select?.kind === 'spellMulti' || select?.kind === 'lastwish') ? select.picked.length === select.need : false

  // ── Valdiklio (gamepad) tiltas ──────────────────────────────────────────────
  // Valdiklio sluoksnis (GamepadLayer) kovą valdo per TUOS PAČIUS handler'ius kaip pelės
  // paspaudimas ir iš čia sužino tikrą būseną (ėjimas, taikinio režimas, teisėti taikiniai).
  const padApiRef = useRef<PadBattleApi | null>(null)
  const padActive = useSyncExternalStore(subscribePad, () => getPadState().active, () => false)
  useEffect(() => {
    padApiRef.current = !game ? null : {
      state: () => ({
        myTurn, locked: actionsLocked, over: !!game.winner,
        select: select?.kind ?? null,
        targets: Array.from(targetSet),
        needsConfirm: select?.kind === 'spell' || select?.kind === 'spellMulti' || select?.kind === 'lastwish',
        canConfirm: canConfirmTargets,
        inspect: !!inspect || !!avatarInspect,
        canDiscard: !game.you.discardedForGold,
        hasChampion: game.you.units.some((u) => !!u?.isChampion),
        handToggle: hMobile || desktopLayout,
        handExpanded,
        playable: myTurn && !actionsLocked ? game.you.hand.filter((c) => game.you.gold >= effectiveCost(game, 'you', c) && !champPhaseBlocked(c)).map((c) => c.uid) : [],
        ready: myTurn && !actionsLocked ? game.you.units.filter((u): u is BoardUnit => !!u && !u.isChampion && canUnitAttack(game, 'you', u).ok).map((u) => u.uid) : [],
      }),
      hand: (uid) => { const c = game.you.hand.find((x) => x.uid === uid); if (c) onHandCardClick(c) },
      unit: (uid) => {
        const mine = game.you.units.find((u) => u?.uid === uid)
        if (mine) onMyUnitClick(mine)
        else if (game.ai.units.some((u) => u?.uid === uid)) onTargetClick({ kind: 'unit', side: 'ai', uid })
      },
      sideOf: (uid) => (game.you.units.some((u) => u?.uid === uid) || game.you.artifacts.some((a) => a?.uid === uid)) ? 'you'
        : (game.ai.units.some((u) => u?.uid === uid) || game.ai.artifacts.some((a) => a?.uid === uid)) ? 'ai' : null,
      endTurn: onEndTurn,
      confirm: () => { if (canConfirmTargets) confirmSpellTargets() },
      // Ta pati tvarka kaip Escape – tik NIEKADA neuždaro pačios kovos.
      back: () => {
        if (avatarInspect) { setAvatarInspect(null); return true }
        if (inspect) { setInspect(null); return true }
        if (champPopup) { setChampPopup(null); return true }
        if (select) { setSelect(null); if (hMobile || desktopLayout) setHandExpanded(false); return true }
        if (showLog) { setShowLog(false); return true }
        return false
      },
      toggleLog: () => { playUiClick(); setShowLog((v) => !v) },
      toggleHand: () => { playUiClick(); setHandExpanded((v) => !v) },
      champion: () => { const ch = game.you.units.find((u) => !!u?.isChampion); if (ch) onMyUnitClick(ch) },
      exit: closeGame,
    }
  })
  useEffect(() => registerPadBattle(() => padApiRef.current), [])

  // ── Drag & drop valdiklis (Hearthstone tipo: tempk kortą ant lentos) ──
  const elToTargetRef = (el: Element | null): TargetRef | null => {
    let n = el as HTMLElement | null
    while (n && n !== document.body) {
      const u = n.dataset?.unitUid
      if (u) { const side: Side = game!.you.units.some((x) => x?.uid === u) ? 'you' : 'ai'; return { kind: 'unit', side, uid: u } }
      const a = n.dataset?.artifactUid
      if (a) { const side: Side = game!.you.artifacts.some((x) => x?.uid === a) ? 'you' : 'ai'; return { kind: 'artifact', side, uid: a } }
      const pl = n.dataset?.player
      if (pl === 'you' || pl === 'ai') return { kind: 'player', side: pl }
      n = n.parentElement
    }
    return null
  }

  // Ataka tempimu: tempk savo padarą ant priešo taikinio (drag&drop). Palietimas (be tempimo) = įprastas pasirinkimas.
  const beginUnitDrag = (u: BoardUnit, e: React.PointerEvent) => {
    if (!myTurn || actionsLocked || !game) return
    if (u.isChampion) return
    if (!canUnitAttack(game, 'you', u).ok) return
    const sx = e.clientX, sy = e.clientY
    // Rodyklės pradžia matuojama GYVAI tempimo pradžios momentu (ne iš seno snapshot,
    // kuris pasensta laukui pasislinkus – summon banner/shake/nauji padarai).
    const liveOrigin = () => {
      const el = document.querySelector('[data-unit-uid="' + u.uid + '"]')
      const r = el?.getBoundingClientRect()
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : (unitRectsRef.current.get(u.uid) ?? { x: sx, y: sy })
    }
    let started = false
    const cleanup = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
    }
    function move(ev: PointerEvent) {
      if (!started) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 10) return
        started = true; dragMovedRef.current = true
        if (lpRef.current) { clearTimeout(lpRef.current); lpRef.current = null }
        setInspect(null)
        const d: DragState = { card: u.card, uid: u.uid, targeted: true, attackUid: u.uid, origin: liveOrigin(), x: ev.clientX, y: ev.clientY, mode: 'arrow' }
        dragRef.current = d; setDrag(d); setBodyCursor(dragCursorFor(d))
      }
      const d = dragRef.current; if (!d) return
      moveDrag({ ...d, x: ev.clientX, y: ev.clientY })
    }
    function up(ev: PointerEvent) {
      cleanup()
      if (!started) return  // palietimas – tegul suveikia onClick (pasirinkti puolėją)
      dragEndRef.current = Date.now()
      const d = dragRef.current; dragRef.current = null; setDrag(null); setBodyCursor(null)
      if (!d) return
      const tgt = elToTargetRef(document.elementFromPoint(ev.clientX, ev.clientY))
      if (!tgt || !game) return
      const key = tgt.kind + ':' + ('uid' in tgt ? tgt.uid : tgt.side)
      const atkU = game.you.units.find((u) => u?.uid === d.uid) ?? undefined
      const ok = legalTargets(game, 'you', atkU).some((t) => (t.kind + ':' + ('uid' in t ? t.uid : t.side)) === key)
      if (!ok && tgt.side === 'ai') rejectTarget(tgt, d.uid)
      if (ok) { doAction({ t: 'attack', actor: 'you', uid: d.uid, target: tgt }); setSelect(null) }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  /**
   * Fazė 2: magnetinė snap zona. Imperatyviai (be re-render'io) pažymi artimiausią
   * SAVO tuščią slotą, kai žymeklis patenka į jo trauką. Kas yra teisėtas taikinys,
   * sprendžia variklis — čia tik vizualas.
   */
  const updateSnapHighlight = (x: number | null, y: number | null) => {
    if (typeof document === 'undefined') return
    const slots = Array.from(document.querySelectorAll('[data-drop-slot="you"]'))
    let best: Element | null = null
    if (x !== null && y !== null) {
      let bestD = Infinity
      for (const el of slots) {
        if (!withinSnap(el, x, y)) continue
        const r = el.getBoundingClientRect()
        const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2))
        if (d < bestD) { bestD = d; best = el }
      }
    }
    for (const el of slots) el.classList.toggle('rvn-tac-slot-hot', el === best)
  }

  // Vienas pirštas: tempimas Į ŠONUS = ranka scrollinama (native pan-x), tempimas AUKŠTYN = žaidžiama korta.
  const beginHandPointer = (card: TutCard, e: React.PointerEvent) => {
    if (actionsLocked) {
      // Užrakinta – vis tiek duodam tactile atsaką, kad paspaudimas nebūtų „miręs".
      invalidPulse((e.currentTarget as HTMLElement)?.closest?.('[data-hand-card]') ?? e.currentTarget as HTMLElement)
      return
    }
    // Telemetrija: nuo šio taško matuojam, kada žaidėjas gaus PIRMĄ vizualų atsaką.
    noteInputStart()
    // Fazė 2: paspaudimo kompresija — TAI ir yra pirmas vizualinis atsakas.
    const cardEl = ((e.currentTarget as HTMLElement)?.closest?.('[data-hand-card]') ?? e.currentTarget) as HTMLElement | null
    pressPulse(cardEl)
    noteFirstFeedback()
    if (!myTurn) {
      cancelInputMeasure()
      // Priešo ėjimo metu ranką galima IŠSKLEISTI/SUTRAUKTI (žaisti negalima)
      const sx0 = e.clientX, sy0 = e.clientY
      const up0 = (ev: PointerEvent) => {
        window.removeEventListener('pointerup', up0)
        if (Math.hypot(ev.clientX - sx0, ev.clientY - sy0) < 12 && tapExpands) { playUiClick(); setHandExpanded((v) => !v) }
      }
      window.addEventListener('pointerup', up0)
      return
    }
    const sx = e.clientX, sy = e.clientY
    const selKind = select?.kind
    const wasExpanded = handExpanded
    let started = false
    dragMovedRef.current = false
    const handTop = () => (handPanelRef.current ?? handRef.current)?.getBoundingClientRect().top ?? Infinity
    /**
     * Ar žymeklis virš SAVO padarų zonos? Anksčiau „ant lentos" spręsdavo tik
     * `clientY < handTop()`, o horizontaliame išdėstyme tavo padarų eilė dalinai
     * patenka po rankos panelės viršumi — numetus tiesiai ant zonos korta
     * grįždavo į ranką („nuo pirmo karto nepasideda"). Dabar zona tikrinama
     * TIESIOGIAI: bet koks numetimas jos ribose (su 28 px atsarga) = sužaidimas.
     */
    const overOwnZone = (x: number, y: number) => {
      if (typeof document === 'undefined') return false
      const hit = document.elementFromPoint(x, y)
      if (hit?.closest?.('[data-drop-slot], [data-tut="units-you"], [data-tut="units-ai"], [data-tut="artifacts"], [data-tut="reactions"], [data-tut="field"]')) return true
      // Bug #2 (tutorial, 2026-09-18): numetus ant VIDURINIO sloto korta grįždavo į ranką, nors ant
      // pirmo – pasidėdavo. Dabar „ant lentos" = bet kuri lentos zona (sava IR priešo padarų eilė,
      // kiekvienas tuščias slotas atskirai) su 28 px atsarga – padaras iškviečiamas numetus BET KUR lentoje.
      const zones: Element[] = []
      for (const sel of ['[data-tut="units-you"]', '[data-tut="units-ai"]', '[data-tut="artifacts"]', '[data-tut="reactions"]', '[data-tut="field"]']) {
        const el = document.querySelector(sel); if (el) zones.push(el)
      }
      zones.push(...Array.from(document.querySelectorAll('[data-drop-slot]')))
      for (const el of zones) {
        const r = el.getBoundingClientRect()
        if (r.width === 0 && r.height === 0) continue
        if (x >= r.left - 28 && x <= r.right + 28 && y >= r.top - 28 && y <= r.bottom + 28) return true
      }
      return false
    }
    let lp: ReturnType<typeof setTimeout> | null = null
    let inspected = false
    function cleanup() {
      if (lp) { clearTimeout(lp); lp = null }
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
    }
    function move(ev: PointerEvent) {
      const dx = ev.clientX - sx, dy = ev.clientY - sy
      // Po ilgo palaikymo (perziura atidaryta) pirstas gali kiek pajudeti - perziura LIEKA,
      // tempimas prasideda tik ryztingu judesiu aukstyn (playtest: korta pranyksta nors pirsto neatleidziu).
      if (inspected && !started && !(dy < -60 && Math.abs(dy) > Math.abs(dx))) return
      if (!started) {
        // Pelė: tempimas prasideda po 6 px bet kuria kryptimi (be „tik aukštyn" ribojimo);
        // lietimas: aukštyn ≥14 px (horizontalus judesys = rankos slinkimas).
        const begin = isTouch ? (dy < -14 && Math.abs(dy) > Math.abs(dx)) : Math.hypot(dx, dy) >= 6
        if (begin) {
          started = true; dragMovedRef.current = true
          if (lp) { clearTimeout(lp); lp = null }
          // Jei long-press jau atidare kortos perziura - tempiant i lenta ji
          // NEuzsidaro, o susitraukia prie kairio krasto (inspectDocked): matai
          // efekto teksta renkantis taikini, o pirstas/perziura lentos neuzstoja.
          setInspectDocked(true)
          if (wasExpanded) setHandExpanded(false)
          const d: DragState = { card, uid: card.uid, targeted: !!game && cardNeedsTarget(game, card), origin: { x: sx, y: sy }, x: ev.clientX, y: ev.clientY, mode: 'card' }
          dragRef.current = d; setDrag(d); setBodyCursor(dragCursorFor(d))
        } else if (isTouch && Math.abs(dx) > 10) { cleanup(); return } else return
      }
      const d = dragRef.current; if (!d) return
      const onBoard = ev.clientY < handTop() - 10 || overOwnZone(ev.clientX, ev.clientY)
      // Lietimas: ghost'as vejasi pirštą su nedidele inercija; pelė – 1:1 (inercija
      // desktope jaučiasi kaip vėlavimas). Arrow režime visada tiksliai į taikinį.
      const arrow = d.targeted && onBoard
      const pos = (arrow || !isTouch) ? { x: ev.clientX, y: ev.clientY } : dragFollow({ x: d.x, y: d.y }, { x: ev.clientX, y: ev.clientY })
      moveDrag({ ...d, x: pos.x, y: pos.y, mode: arrow ? 'arrow' : 'card' })
      updateSnapHighlight(arrow ? null : ev.clientX, arrow ? null : ev.clientY)
    }
    function up(ev: PointerEvent) {
      cleanup()
      updateSnapHighlight(null, null)
      if (!started) {
        if (inspected) return  // atleidimas po long-press perziuros: nieko nedarom (perziura uzsidaro bakstelejus)
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 12) {
          if (selKind === 'discard') { onHandCardClick(card); return }
          if (!tapExpands) { onHandCardClick(card); return }  // pelė: bakstelėjimas = žaisti/pasirinkti
          // Kompaktiška ranka: 1-as bakst = išsiskleisti; 2-as bakst = tik sutraukti (žaidžiama TIK tempiant aukštyn – drag&drop)
          if (!handExpanded) { playUiClick(); setHandExpanded(true); if (hMobile) setHandPref(true) }
          else { playUiClick(); setHandExpanded(false); if (hMobile) setHandPref(false) }
        }
        return
      }
      dragEndRef.current = Date.now()
      const d = dragRef.current; dragRef.current = null; setDrag(null); setBodyCursor(null)
      if (!d) return
      if (selKind === 'discard') { onHandCardClick(d.card); return }
      const onBoard = ev.clientY < handTop() - 10 || overOwnZone(ev.clientX, ev.clientY)
      if (!onBoard) {
        // Grąžinimas į ranką: spring atgal + „paėmimo" garsas.
        playCardPick()
        returnSpring(document.querySelector(`[data-hand-card="${CSS.escape(d.card.name)}"]`))
        return
      }
      const tgt = elToTargetRef(document.elementFromPoint(ev.clientX, ev.clientY))
      const sm = selectionMappingFor(d.card)
      const multi = !!sm && (sm.hitCount ?? 1) > 1 && sm.requiresSelection !== false
      const valid = new Set<string>()
      if (game) {
        if (sm) for (const t of spellTargetRefs(game, 'you', sm)) valid.add(t.kind + ':' + ('uid' in t ? t.uid : t.side))
        else { for (const u of game.ai.units) if (u && !u.stealth) valid.add('unit:' + u.uid); valid.add('player:ai') }
      }
      if (d.targeted && (!multi || valid.size === 1) && tgt && valid.has(tgt.kind + ':' + ('uid' in tgt ? tgt.uid : tgt.side))) {
        // Sėkmingas taikinys: korta „atsisėda" + lengvas lentos impulsas.
        const tEl = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('[data-unit-uid],[data-artifact-uid],[data-player]')
        snapSettle(tEl)
        fxRef.current?.shakeBoard('soft')
        doAction({ t: 'play', actor: 'you', uid: d.uid, target: tgt }); setSelect(null)
      } else if (d.targeted && tgt && !valid.has(tgt.kind + ':' + ('uid' in tgt ? tgt.uid : tgt.side))) {
        // Negalimas taikinys: raudonas pulsas ant jo + klaidos spragtelėjimas.
        onHandCardClick(d.card)
        rejectTarget(tgt)
      } else {
        lastPlayPointRef.current = { x: ev.clientX, y: ev.clientY, uid: d.uid, at: Date.now() }
        dropSlotRef.current = d.card.type === 'unit' ? nearestOwnEmptySlot(ev.clientX, ev.clientY) : null
        // Čempionas ant savo padaro: tas padaras iškart tampa auka (dar galima atsiimti).
        tributeDropRef.current = d.card.type === 'champion'
          ? { x: ev.clientX, y: ev.clientY, unit: tgt?.kind === 'unit' && tgt.side === 'you' && game?.you.units.some((x) => x?.uid === tgt.uid && !x.isChampion) ? tgt.uid : null }
          : null
        onHandCardClick(d.card)
        dropSlotRef.current = null
        tributeDropRef.current = null
      }
    }
    // Sistemos gestas (Android swipe-up nuo apacios) / narsykles pan -> pointercancel:
    // korta NIEKADA nesuzaidziama, tik grazinama i ranka (playtest: issizaidzia korta).
    function cancel() {
      cleanup()
      updateSnapHighlight(null, null)
      if (!started) return
      dragEndRef.current = Date.now()
      const d = dragRef.current; dragRef.current = null; setDrag(null); setBodyCursor(null)
      if (d) returnSpring(document.querySelector(`[data-hand-card="${CSS.escape(d.card.name)}"]`))
    }
    lp = setTimeout(() => { if (!started) { inspected = true; openInspectHeld(card) } }, 300)  // playtest: trumpesnis palaikymas
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
  }

  // ── Pilno ekrano kortų pasirinkimo scena (mulligan stiliaus; commit600) ─────
  // Vietoje combat-plate popup'ų: fonas blur+grayscale, DIDELĖS kortos (5 telpa
  // su tarpais). >5 kortų – horizontalus scroll su snap: kraštuose matosi
  // įpusėjusios kortos + fade – natūrali „yra daugiau" užuomina be jokių UI
  // elementų. CTA – tas pats asset mygtukas kaip visur (button-primary-normal).
  const renderPickScene = (o: {
    key: string
    title: React.ReactNode
    text?: React.ReactNode
    z?: number
    items: { key: string; card: TutCard; badge?: React.ReactNode; sub?: { text: string; color: string } }[]
    /** 'choose' – pažymėtos ryškėja (auksinis rėmas; pasiekus limitą kitos pritemsta);
     *  'discard' – pažymėtos tampa grayscale (išmetimo semantika);
     *  'view' – tik peržiūra, be žymėjimo. */
    mode: 'choose' | 'discard' | 'view'
    picked?: string[]
    onToggle?: (key: string) => void
    /** Vieno bakstelėjimo režimas (kopija/pasirinkimas/return) – vykdoma iškart. */
    onTap?: (key: string) => void
    maxPick?: number
    confirm?: { label: string; disabled?: boolean; onClick: () => void }
  }) => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 800
    const vh = typeof window !== 'undefined' ? window.innerHeight : 480
    const gap = Math.round(Math.min(18, vw * 0.02))
    const w = Math.floor(Math.min((vw - gap * 6 - 24) / 5, vh * 0.5 * 0.75))
    const scroll = o.items.length > 5
    const pickedSet = new Set(o.picked ?? [])
    const full = o.maxPick != null && pickedSet.size >= o.maxPick
    return (
      <motion.div key={o.key} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        data-tut-zoomroot="scene" data-tut={'pick-scene'}
        className="fixed inset-0 flex flex-col items-center justify-center gap-4 py-4"
        style={{ zIndex: o.z ?? 133, background: 'rgba(6,5,10,0.55)', backdropFilter: 'blur(7px) grayscale(1)', WebkitBackdropFilter: 'blur(7px) grayscale(1)' }}>
        <div className="text-center px-4">
          <p className="text-base font-bold" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--gold)', letterSpacing: '0.08em', textShadow: '0 2px 8px rgba(0,0,0,0.9)' }}>{o.title}</p>
          {o.text && <p className="text-[11px] mt-1 max-w-[560px] mx-auto" style={{ color: 'var(--text-secondary)', textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}>{o.text}</p>}
        </div>
        <div className="relative w-full">
          <div className={scroll ? 'flex items-center overflow-x-auto pb-2' : 'flex items-center justify-center'}
            style={{ gap, paddingLeft: scroll ? gap * 2 : 0, paddingRight: scroll ? gap * 2 : 0, paddingTop: 8, paddingBottom: 8, scrollSnapType: scroll ? 'x proximity' : undefined, WebkitOverflowScrolling: 'touch', touchAction: 'pan-x' }}>
            {o.items.map((it) => {
              const on = pickedSet.has(it.key)
              const dim = o.mode === 'choose' && !on && full   // limitas pasiektas – likusios pritemsta
              return (
                <button key={it.key} {...holdPreview(it.card)} data-pick-card={it.card.name}
                  onClick={() => { if (o.onTap) { o.onTap(it.key); return } if (o.onToggle && (on || !full)) { playUiClick(); o.onToggle(it.key) } }}
                  className="relative flex-none" title={it.card.name}
                  style={{
                    scrollSnapAlign: scroll ? 'center' : undefined,
                    transform: o.mode === 'discard' && on ? 'scale(0.94)' : o.mode === 'choose' && on ? 'translateY(-6px)' : undefined,
                    filter: o.mode === 'discard' && on ? 'grayscale(1) brightness(0.55)' : dim ? 'grayscale(0.6) brightness(0.7)' : 'none',
                    transition: 'filter 0.18s ease, transform 0.18s ease',
                  }}>
                  <div style={{ outline: o.mode === 'choose' && on ? '3px solid var(--gold)' : '3px solid transparent', borderRadius: 12, boxShadow: o.mode === 'choose' && on ? '0 0 18px rgba(240,180,41,0.55)' : undefined, transition: 'outline-color 0.15s ease, box-shadow 0.15s ease' }}>
                    <MiniCard c={it.card} w={w} readable />
                  </div>
                  {it.badge}
                  {o.mode === 'discard' && on && (
                    <span className="absolute top-1 right-1 text-sm px-1.5 rounded-full font-bold" style={{ background: 'rgba(0,0,0,0.8)', color: '#fca5a5' }}>✕</span>
                  )}
                  {it.sub && (
                    <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 text-[10px] px-1.5 rounded-full whitespace-nowrap" style={{ background: '#14101e', color: it.sub.color, border: '1px solid rgba(240,180,41,0.25)' }}>{it.sub.text}</span>
                  )}
                </button>
              )
            })}
          </div>
          {scroll && (<>
            <div className="absolute inset-y-0 left-0 pointer-events-none" style={{ width: gap * 2.5, background: 'linear-gradient(to right, rgba(6,5,10,0.85), transparent)' }} />
            <div className="absolute inset-y-0 right-0 pointer-events-none" style={{ width: gap * 2.5, background: 'linear-gradient(to left, rgba(6,5,10,0.85), transparent)' }} />
          </>)}
        </div>
        {o.confirm && (
          <button data-gp-key="x" onClick={() => { if (!o.confirm!.disabled) o.confirm!.onClick() }} disabled={o.confirm.disabled}
            className="ravenof-press block" style={{
              // Asset tempiasi pagal turinį: tekstas VIENA eilute, mygtukas platėja pats.
              width: 'auto', minWidth: 240, maxWidth: '92vw', whiteSpace: 'nowrap', textAlign: 'center',
              font: '800 13px var(--ravenof-font-display)', letterSpacing: 3, textTransform: 'uppercase',
              color: o.confirm.disabled ? '#8a8494' : '#f6e8c6',
              // Disabled – TAS PATS asset'as, tik užgesintas (grayscale + pritemdymas).
              background: "url('/ravenof-ui/buttons/button-primary-normal.png') center / 100% 100% no-repeat",
              filter: o.confirm.disabled ? 'grayscale(1) brightness(0.55)' : 'none',
              padding: '14px 38px', border: 0,
              cursor: o.confirm.disabled ? 'default' : 'pointer', textShadow: '0 1px 4px rgba(0,0,0,.8)',
              transition: 'filter 0.18s ease' }}>
            {o.confirm.label}
          </button>
        )}
      </motion.div>
    )
  }

  // ── Pop-up inkaro matavimas ──
  const anchorKey = step?.anchor ?? (activeTip ? null : null)
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null)
  useEffect(() => {
    if (!step || step.anchor === 'center') { setAnchorRect(null); return }
    const measure = () => {
      const el = document.querySelector(`[data-tut="${step.anchor}"]`)
      setAnchorRect(el ? el.getBoundingClientRect() : null)
    }
    measure()
    window.addEventListener('resize', measure)
    const t = setInterval(measure, 600)
    return () => { window.removeEventListener('resize', measure); clearInterval(t) }
  }, [step, anchorKey, game])

  if (typeof document === 'undefined') return null

  // ── Pagalbiniai render gabalai ──
  const renderPile = (label: string, count: number, opts?: { tut?: string; faceUp?: boolean; cards?: TutCard[]; pileKey?: string; back?: 'plain' | 'curse' | 'zmk'; big?: boolean; w?: number }) => {
    const interactive = !!opts?.cards && count > 0
    const open = () => opts?.cards && setPileView({ title: label, cards: opts.cards })
    const pw = opts?.w ?? (opts?.big ? (touchS ? ms(56) : 96) : (touchS ? ms(34) : 52))
    const ph = Math.round(pw * 4 / 3)
    const topCard = opts?.faceUp && opts?.cards && opts.cards.length > 0 ? opts.cards[opts.cards.length - 1] : null
    const hasArt = !!topCard || (!!opts?.back && count > 0)
    return (
      <div data-tut={opts?.tut} data-pile={opts?.pileKey} className="flex flex-col items-center gap-0.5">
        <div
          className={'relative rounded-md overflow-hidden flex items-center justify-center ' + (interactive ? 'cursor-pointer' : '')}
          style={{
            width: pw, height: ph,
            background: hasArt ? '#0d0a14' : opts?.faceUp ? 'rgba(240,180,41,0.08)' : 'linear-gradient(145deg, #1a1325, #0d0a14)',
            border: '1px solid rgba(240,180,41,0.3)',
            opacity: count === 0 ? 0.4 : 1,
          }}
          onMouseEnter={interactive ? open : undefined}
          onMouseLeave={interactive ? () => setPileView(null) : undefined}
          onTouchStart={interactive ? () => { lpRef.current = setTimeout(open, 320) } : undefined}
          onTouchEnd={interactive ? () => { if (lpRef.current) { clearTimeout(lpRef.current); lpRef.current = null } } : undefined}
          onTouchMove={interactive ? () => { if (lpRef.current) { clearTimeout(lpRef.current); lpRef.current = null } } : undefined}
          title={interactive ? t('battle.game.pileInspect', { count }) : undefined}>
          {topCard ? <MiniCard c={topCard} w={pw} /> : (opts?.back && count > 0 ? <PileBack kind={opts.back} owner={opts?.pileKey?.includes('-ai') ? 'opp' : 'me'} /> : null)}
          <span className={hasArt ? 'absolute bottom-0 right-0 px-1 rounded-tl-md text-[10px] font-bold' : 'text-[11px] font-bold'}
            style={{ color: 'var(--gold)', background: hasArt ? 'rgba(0,0,0,0.8)' : 'transparent', lineHeight: hasArt ? '1.3' : undefined }}>{count}</span>
          {interactive && <span className="absolute -top-1.5 -right-1.5" style={{ color: '#c4b5fd', lineHeight: 0 }}><EyeIcon size={11} /></span>}
        </div>
        <span className="text-[8px] uppercase tracking-wide" style={{ color: 'var(--text-muted)' }}>{label}</span>
      </div>
    )
  }

  const renderUnitsRow = (side: Side, tut: string) => {
    if (!game) return null
    const p = P(game, side)
    const cap = boardCreatureCap(game, side)
    const slots = Math.max(cap, p.units.length)
    const myDropGlow = side === 'you' && !!drag && !drag.targeted && (cardDropZoneOf(drag.card) === 'unit' || cardDropZoneOf(drag.card) === 'spell')
    // Desktop: lauko efektas gali padidinti vietas iki 10 – tankus režimas, visos vietos vienoje eilėje (matomos, taikomos).
    const rowUnitW = deskSizes && slots > 5 ? deskSizes.denseUnitW(slots) : unitW
    return (
      <div data-tut={tut} className={(deskSizes ? "flex flex-nowrap justify-center items-center " : "flex flex-wrap justify-center gap-1 sm:gap-2 items-center ") + (hMobile ? "min-h-[56px]" : deskSizes ? "" : "min-h-[80px] sm:min-h-[124px]")}
        style={deskSizes ? { gap: slots > 5 ? 6 : 12, minHeight: Math.round(rowUnitW * 4 / 3) } : undefined}>
        <AnimatePresence>
          {Array.from({ length: slots }).map((_, i) => { const u = p.units[i]; return u ? (
            <motion.div key={u.uid} data-unit-uid={u.uid}
              initial={{ y: -32, scale: 0.82, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 520, damping: 16, mass: 0.7 }}
              onAnimationComplete={() => onUnitLanded(u.uid)}
              onPointerDown={side === 'you' ? (e) => beginUnitDrag(u, e) : undefined}
              style={side === 'you' ? { touchAction: 'none' } : undefined}
              onContextMenu={(e) => { e.preventDefault(); setInspect(u.card) }}
              onMouseEnter={!isTouch ? (ev) => setHoverCard({ card: u.card, x: ev.clientX, y: ev.clientY }) : undefined}
              onMouseMove={!isTouch ? (ev) => setHoverCard((hh) => hh ? { ...hh, x: ev.clientX, y: ev.clientY } : { card: u.card, x: ev.clientX, y: ev.clientY }) : undefined}
              onMouseLeave={!isTouch ? () => setHoverCard(null) : undefined}
              onTouchStart={() => { lpRef.current = setTimeout(() => { playCardFlip(); openInspectHeld(u.card) }, 450) }}
              onTouchEnd={() => { if (lpRef.current) { clearTimeout(lpRef.current); lpRef.current = null } }}
              onTouchMove={() => { if (lpRef.current) { clearTimeout(lpRef.current); lpRef.current = null } }}>
              {/* Atakos šuolio judesio sluoksnis (fazė 2c). Šuolis rašo inline
                  `transform` per rAF, o ant išorinio motion.div nuolat rašo
                  framer-motion — be šito wrapper'io jie perrašinėtų vienas kitą. */}
              <div data-lunge>
              <UnitTile
                g={game} u={u} w={rowUnitW} hpShown={hpHold[u.uid]}
                selected={(select?.kind === 'attacker' && select.uid === u.uid) || (select?.kind === 'battlecry' && select.uid === u.uid) || (select?.kind === 'champ' && select.uid === u.uid) || (game.pendingBattlecry?.side === 'you' && game.pendingBattlecry.uid === u.uid)}
                awaiting={(game.pendingBattlecry?.side === 'you' && game.pendingBattlecry.uid === u.uid && select?.kind !== 'battlecry')
                  // Tempiant ČEMPIONĄ (arba renkantis auką) savi padarai pulsuoja —
                  // matai, kas gali tapti Tribute, dar prieš numetant kortą.
                  || (side === 'you' && !u.isChampion && !!drag && drag.card.type === 'champion')}
                picked={pickedKeys.has('unit:' + u.uid)}
                targetable={targetSet.has('unit:' + u.uid)}
                canAct={side === 'you' && myTurn && !u.isChampion && canUnitAttack(game, 'you', u).ok}
                dimmed={
                  (select?.kind === 'attacker' || select?.kind === 'spell') && side === 'ai' && !targetSet.has('unit:' + u.uid)
                }
                onClick={() => side === 'you' ? onMyUnitClick(u) : onTargetClick({ kind: 'unit', side: 'ai', uid: u.uid })}
              />
              </div>
            </motion.div>
          ) : (
            <div key={side + '-slot-' + i} data-drop-slot={side} data-slot-index={i}
              className={'rounded-lg flex items-center justify-center' + (myDropGlow ? ' rvn-tac-slot-live' : '')}
              style={{
                width: rowUnitW, height: Math.round(rowUnitW * 4 / 3),
                // Tuščia vieta – tik tylus kontūras, kad nedominuotų arenos (759); tempiant kortą – ryški kaip anksčiau.
                border: myDropGlow ? '2px solid rgba(74,222,128,0.85)' : '1px solid rgba(240,180,41,0.13)',
                background: myDropGlow ? 'rgba(74,222,128,0.12)' : 'linear-gradient(160deg, rgba(20,16,28,0.30), rgba(8,6,12,0.38))',
                boxShadow: myDropGlow ? '0 0 16px rgba(74,222,128,0.6)' : 'inset 0 1px 8px rgba(0,0,0,0.35)',
                transition: 'box-shadow 0.15s, border-color 0.15s, background 0.15s',
              }}><span style={{ opacity: myDropGlow ? 1 : 0.45, display: 'inline-flex' }}>{slotTypeIcon('unit', Math.round(rowUnitW * 0.44), '✦', 'var(--gold)')}</span></div>
          ) })}
        </AnimatePresence>
      </div>
    )
  }

  const renderArtifactRow = (side: Side) => {
    if (!game) return null
    const p = P(game, side)
    return (
      <div data-tut={side === 'you' ? 'artifacts' : undefined} className="flex justify-center gap-1 items-center">
        <div className="flex gap-1">
          {p.artifacts.map((a, i) => a ? (
            <button key={a.uid} data-artifact-uid={a.uid}
              onClick={() => {
                if (artLpRef.current) { artLpRef.current = false; return }   // ką tik žiūrėta palaikius – bakstelėjimo nebeskaičiuojam
                if (targetSet.has('artifact:' + a.uid) || targetingNow) onTargetClick({ kind: 'artifact', side, uid: a.uid })
                else if (!select) { playCardFlip(); setInspectDocked(false); setInspect(a.card) }   // 928: bakstelėjus artefaktą – jo apžiūra
              }}
              onContextMenu={(e) => { e.preventDefault(); setInspect(a.card) }}
              onMouseEnter={!isTouch ? (ev) => setHoverCard({ card: a.card, x: ev.clientX, y: ev.clientY }) : undefined}
              onMouseMove={!isTouch ? (ev) => setHoverCard((hh) => hh ? { ...hh, x: ev.clientX, y: ev.clientY } : { card: a.card, x: ev.clientX, y: ev.clientY }) : undefined}
              onMouseLeave={!isTouch ? () => setHoverCard(null) : undefined}
              onTouchStart={() => { artLpRef.current = false; lpRef.current = setTimeout(() => { artLpRef.current = true; playCardFlip(); openInspectHeld(a.card) }, 450) }}
              onTouchEnd={() => { if (lpRef.current) { clearTimeout(lpRef.current); lpRef.current = null } }}
              onTouchMove={() => { if (lpRef.current) { clearTimeout(lpRef.current); lpRef.current = null } }}
              className="relative rounded-md overflow-hidden"
              style={{
                width: hMobile ? mr(42) : touchS ? ms(40) : 60, height: hMobile ? mr(56) : touchS ? ms(54) : 72,
                border: pickedKeys.has('artifact:' + a.uid) ? '2px solid #22c55e' : targetSet.has('artifact:' + a.uid) ? '2px solid #ef4444' : '1px solid rgba(240,180,41,0.4)',
              }}>
              {pickedKeys.has('artifact:' + a.uid) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src="/ravenof-ui/combat/targeting/badge-target-selected.png" alt="" aria-hidden draggable={false}
                  className="absolute top-0 right-0 z-30 pointer-events-none select-none" style={{ width: 20, height: 20, objectFit: 'contain' }} />
              )}
              {a.card.image
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={a.card.image} alt={a.card.name} className="absolute inset-0 w-full h-full object-cover" />
                : <div className="absolute inset-0 flex items-center justify-center text-sm" style={{ background: 'rgba(240,180,41,0.07)' }}>⭐</div>}
              <StatGem kind={a.hp < (a.card.health ?? a.hp) ? 'hpDmg' : 'hp'} size={hMobile ? mr(15) : 18} className="absolute" style={{ right: 1, bottom: 1 }}>{a.hp}</StatGem>
            </button>
          ) : (
            <div key={side + '-art-' + i} className="rounded-md flex items-center justify-center"
              style={{ width: hMobile ? mr(42) : touchS ? ms(40) : 64, height: hMobile ? mr(56) : touchS ? ms(54) : 76, border: '1px solid rgba(205,160,70,0.3)', background: 'linear-gradient(160deg, rgba(34,27,16,0.8), rgba(12,9,6,0.9))', boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.6)' }}>{slotTypeIcon('artifact', hMobile ? 22 : touchS ? ms(20) : 28, '⬗', '#cda046')}</div>
          ))}
        </div>
      </div>
    )
  }

  const renderReactionRow = (side: Side) => {
    if (!game) return null
    const p = P(game, side)
    return (
      <div className="flex justify-center gap-1 items-center">
        <div data-tut={side === 'you' ? 'reactions' : undefined} data-pile={'reactions-' + side} className="flex gap-1">
          {p.reactions.map((r, i) => r ? (
            side === 'you' ? (
              // Savo reakcijas gali peržiūrėti (užverstas priešui). Priešo – paslėptos.
              <button key={r.uid} type="button"
                onClick={() => { playUiClick(); setPileView({ title: 'Tavo reakcijos (matai tik tu)', cards: p.reactions.filter((x): x is NonNullable<typeof x> => !!x).map((x) => x.card) }) }}
                title={t('battle.game.reactionsTip')}
                className="relative rounded-md overflow-hidden cursor-pointer"
                style={{ width: hMobile ? mr(42) : touchS ? ms(40) : 60, height: hMobile ? mr(56) : touchS ? ms(54) : 72, background: 'linear-gradient(145deg, #241a38, #0d0a14)', border: '1px solid rgba(139,92,246,0.7)' }}>
                <span className="absolute inset-0 flex items-center justify-center text-sm opacity-70">⚡</span>
                <PileBack kind="curse" />
                <span className="absolute bottom-0 left-0 right-0 flex justify-center" style={{ color: 'rgba(167,139,250,0.9)', lineHeight: 0 }}><EyeIcon size={9} /></span>
                <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-0.5"
                  style={{ background: 'rgba(0,0,0,0.92)', color: 'var(--gold)', border: '1px solid rgba(240,180,41,0.6)', boxShadow: '0 2px 8px rgba(0,0,0,0.65)' }}>{r.paid}{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/ravenof-ui/combat/currency/coin-gold.png" alt="" draggable={false} style={{ width: 11, height: 11, objectFit: 'contain' }} /></span>
              </button>
            ) : (
              <div key={r.uid} className="relative rounded-md overflow-hidden"
                style={{ width: hMobile ? mr(42) : touchS ? ms(40) : 60, height: hMobile ? mr(56) : touchS ? ms(54) : 72, background: 'linear-gradient(145deg, #1a1325, #0d0a14)', border: '1px solid rgba(139,92,246,0.5)' }}>
                <span className="absolute inset-0 flex items-center justify-center text-sm opacity-50">⚡</span>
                <PileBack kind="curse" />
                <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-1.5 py-0.5 rounded-full text-[11px] font-extrabold inline-flex items-center gap-0.5"
                  style={{ background: 'rgba(0,0,0,0.92)', color: 'var(--gold)', border: '1px solid rgba(240,180,41,0.6)', boxShadow: '0 2px 8px rgba(0,0,0,0.65)' }}>{r.paid}{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/ravenof-ui/combat/currency/coin-gold.png" alt="" draggable={false} style={{ width: 11, height: 11, objectFit: 'contain' }} /></span>
              </div>
            )
          ) : (
            <div key={side + '-rea-' + i} className="rounded-md flex items-center justify-center"
              style={{ width: hMobile ? mr(42) : touchS ? ms(40) : 56, height: hMobile ? mr(56) : touchS ? ms(54) : 70, border: '1px solid rgba(139,92,246,0.4)', background: 'linear-gradient(160deg, rgba(26,19,40,0.85), rgba(10,8,16,0.92))', boxShadow: 'inset 0 2px 8px rgba(0,0,0,0.6)' }}>{slotTypeIcon('reaction', hMobile ? 22 : touchS ? ms(20) : 26, '⚡', '#a78bfa')}</div>
          ))}
        </div>
      </div>
    )
  }

  const renderSideZones = (side: Side) => {
    if (!game) return null
    return (
      <div className="flex justify-center gap-3 items-center">
        {renderArtifactRow(side)}
        {renderReactionRow(side)}
      </div>
    )
  }

  const dZone = (label: string, content: React.ReactNode) => (
    <div className="flex flex-col items-center justify-center gap-0.5">
      <span style={{ fontSize: 9, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'rgba(240,180,41,0.42)' }}>{label}</span>
      {content}
    </div>
  )
  const dFieldRow = () => (
    <div className="flex flex-col items-center justify-center gap-0.5">
      <span style={{ fontSize: 9, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(167,139,250,0.6)' }}>Lauko korta · bendra</span>
      <div data-tut="field" className="relative flex items-center justify-center gap-2 rounded-lg overflow-hidden" style={{ width: 244, height: 50, border: game?.field ? '1px solid rgba(167,139,250,0.85)' : '1px solid rgba(167,139,250,0.5)', background: 'linear-gradient(120deg, rgba(42,30,62,0.6), rgba(34,27,16,0.5))', boxShadow: game?.field ? 'inset 0 0 26px rgba(167,139,250,0.28), 0 0 16px rgba(167,139,250,0.3)' : 'inset 0 0 26px rgba(167,139,250,0.18), 0 0 14px rgba(240,180,41,0.12)' }}>
        {game?.field ? (
          <button onClick={() => setInspect(game!.field!.card)} onContextMenu={(e) => { e.preventDefault(); setInspect(game!.field!.card) }} className="absolute inset-0 flex items-center justify-center">
            {/* kortos art uždengia VISĄ slotą */}
            {game.field.card.image
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={game.field.card.image} alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: '50% 26%', filter: 'brightness(0.9)' }} />
              : null}
            <span className="absolute inset-0" style={{ background: 'linear-gradient(90deg, rgba(10,8,16,0.75), rgba(10,8,16,0.15) 40%, rgba(10,8,16,0.15) 60%, rgba(10,8,16,0.75))' }} />
            <span className="relative text-[12px] font-bold px-2 truncate" style={{ color: '#fff', fontFamily: 'var(--rvn-font-display)', textShadow: '0 1px 6px rgba(0,0,0,0.9), 0 0 12px rgba(167,139,250,0.5)' }}>{game.field.card.name}</span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-[12px]" style={{ color: 'rgba(240,180,41,0.4)' }}>{slotTypeIcon('field', 26, '🌍', '#a78bfa')} {t('battle.game.fieldEmpty')}</span>
        )}
      </div>
    </div>
  )
  const hpBar = (side: Side, scale = 1) => {
    if (!game) return null
    const p = P(game, side)
    const targetable = targetSet.has('player:' + side)
    return (
      <button
        data-tut={side === 'you' ? 'hp' : 'hp-ai'}
        data-player={side}
        onClick={() => {
          if (avLpFired.current) { avLpFired.current = false; return }  // buvo long-press – click praleidžiam
          // 935: renkantis taikinį spustelėtas portretas visada atsako – arba taikinys, arba aiškus „negalima".
          if (targetingNow) { onTargetClick({ kind: 'player', side }); return }
          // Tapinus avatarą – lokaliai groja jo „selected" balsas (savo ar priešo; priešui kitam kliente negroja).
          playAvatarAudio(side === 'you' ? youAvIdRef.current : enemyAvIdRef.current, 'selected')
        }}
        onPointerDown={() => { avLpFired.current = false; avLpRef.current = window.setTimeout(() => { avLpFired.current = true; openAvatarInspect(side) }, 420) }}
        onPointerUp={() => { if (avLpRef.current) window.clearTimeout(avLpRef.current) }}
        onPointerLeave={() => { if (avLpRef.current) window.clearTimeout(avLpRef.current) }}
        onPointerCancel={() => { if (avLpRef.current) window.clearTimeout(avLpRef.current) }}
        onContextMenu={(e) => { e.preventDefault(); openAvatarInspect(side) }}
        className="relative flex items-center justify-center p-0.5 rounded-xl cursor-pointer"
        style={{
          background: 'transparent',
          border: pickedKeys.has('player:' + side) ? '2px solid #22c55e' : targetable ? '2px solid #ef4444' : '2px solid transparent',
          boxShadow: pickedKeys.has('player:' + side) ? '0 0 16px rgba(34,197,94,0.7)' : targetable ? '0 0 14px rgba(239,68,68,0.7)' : 'none',
        }}>
        {pickedKeys.has('player:' + side) && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/ravenof-ui/combat/targeting/badge-target-selected.png" alt="" aria-hidden draggable={false}
            className="absolute -top-2 -right-2 z-30 pointer-events-none select-none" style={{ width: 24, height: 24, objectFit: 'contain' }} />
        )}
        <AvatarFrame avatar={side === 'you' ? youAvatar : enemyAvatar} hp={p.hp} maxHp={p.maxHp} owner={side === 'you' ? 'player' : 'enemy'} scale={scale} flash={avatarFlash[side]} mood={avatarMood[side] ?? null} emote={avEmote[side] ?? null} dead={avatarDead === side} frameUrl={side === 'you' ? avatarFrames.you : avatarFrames.enemy} enterTick={avEnterTick} onVid={(v) => (side === 'you' ? setYouVid(v) : setEnemyVid(v))} />
      </button>
    )
  }

  /**
   * Čempiono fazės reikalavimas (QA #8, 762): aukštesnės fazės korta, kurios dabar negalima nei
   * evoliucionuoti (lauke nėra ankstesnės fazės), nei iškeisti į žemesnę (jos nėra kaladėje / kapinyne),
   * rankoje rodoma pritemdyta IŠ ANKSTO – ne tik pranešimu po paspaudimo.
   */
  const champPhaseBlocked = (c: TutCard): boolean => {
    if (!game || c.type !== 'champion') return false
    const ph = c.championPhase ?? null
    if (ph == null || ph <= 1) return false
    const fam = c.championGroup ?? null
    const onField = game.you.units.find((u) => u?.isChampion && (fam ? u.card.championGroup === fam : true))
    if (onField && onField.phase === ph - 1) return false
    for (let tp = 1; tp < ph; tp++) {
      if (game.you.deck.some((d) => d.championGroup === fam && d.championPhase === tp)) return false
      if (game.you.discard.some((d) => d.championGroup === fam && d.championPhase === tp)) return false
    }
    return true
  }
  const goldBar = (side: Side) => {
    if (!game) return null
    const p = P(game, side)
    return (
      <div data-tut={side === 'you' ? 'gold' : undefined} className="flex items-center gap-1.5 px-2 py-1 rounded-full"
        style={{ background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(240,180,41,0.4)' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/ravenof-ui/combat/currency/coin-gold.png" alt="" draggable={false} className="shrink-0" style={{ width: 22, height: 22, objectFit: 'contain' }} />
        <span className="text-sm sm:text-lg font-bold tabular-nums" style={{ color: 'var(--gold)', fontFamily: 'var(--rvn-font-display)' }}><RollingNumber value={p.gold} minMs={160} maxMs={420} /></span>
      </div>
    )
  }

  const visibleLog = useMemo(() => {
    if (!game) return []
    return logCut === null ? game.log : game.log.slice(0, logCut)
  }, [game, logCut])
  const lastEvent = visibleLog[visibleLog.length - 1]
  const lastMsg = lastEvent ? eventText(lastEvent, t) : ''

  // ── Kortos apžiūra: gyva lentos būsena + asmeninis žurnalas ─────────────────
  // Lentos įrašas randamas pagal KORTOS OBJEKTO tapatybę: visi setInspect(u.card)
  // perduoda tą patį objektą, tad nereikia keisti ~25 iškvietimo vietų.
  const inspectBoard = useMemo(() => {
    if (!inspect || !game) return null
    for (const sd of ['you', 'ai'] as Side[]) {
      const p = P(game, sd)
      const u = p.units.find((x) => x && x.card === inspect)
      if (u) return { kind: 'unit' as const, side: sd, uid: u.uid, unit: u }
      const a = p.artifacts.find((x) => x && x.card === inspect)
      if (a) return { kind: 'artifact' as const, side: sd, uid: a.uid, art: a }
    }
    return null
  }, [inspect, game])

  /** Įvykių tipai, kurie pasakoja, kas nutiko PAČIAI kortai (ne ką ji padarė kitiems). */
  const CARD_LOG_TYPES = useMemo(() => new Set<GameEventType>(['damage', 'heal', 'status', 'buff', 'death', 'blocked', 'evolve']), [])

  /** Kortos žurnalas + ėjimo numeris kiekvienam įrašui. */
  const inspectLog = useMemo(() => {
    if (!inspectBoard || !game) return []
    const uid = inspectBoard.uid
    const name = inspect?.name
    const out: { e: GameEvent; turn: number }[] = []
    let turn = 0
    for (const e of game.log) {
      if (e.t === 'startTurn') turn++
      if (!CARD_LOG_TYPES.has(e.t)) continue
      const sU = e.src?.uid, tU = e.tgt?.uid
      // uid'as patikimiausias; jei įvykis jo neturi (dalis senų log eilučių) –
      // krentam į kortos vardą. Dublikatai to paties pavadinimo susilietų, bet
      // tik tose eilutėse, kurios uid'o iš viso neturi.
      const mine = (sU && sU === uid) || (tU && tU === uid) || (!sU && !tU && !!name && e.cardName === name)
      if (mine) out.push({ e, turn: Math.max(1, turn) })
    }
    return out
  }, [inspectBoard, game, inspect, CARD_LOG_TYPES])


  // ── Horizontal (landscape) layout render helper'iai (perduodami BattleLayout'ui; state lieka čia) ──
  const renderHandFanH = () => {
    if (!game) return null
    if (hMobile) {
      // Kompaktiška ranka: maža apačioj; tempi AUKŠTYN = žaidi (drag-to-play); bakst = išsiskleidžia didelis fanas
      // (uždengia artefaktus + dalį padarų), bakst ant kortos = žaidi ir sutraukia. Seno handExpanded overlay nebėra.
      const n = game.you.hand.length
      const big = handExpanded
      const w = big ? Math.round(handW * 2.15) : handW
      const overlap = big ? 0.26 : 0.5
      return (
        <div data-tut="hand" ref={handRef} className="flex justify-center items-end h-full pb-0.5">
          {n === 0 ? <span className="text-[10px] self-center" style={{ color: 'var(--text-muted)' }}>{t('battle.game.handEmpty')}</span> : game.you.hand.map((c, i) => {
            const off = i - (n - 1) / 2
            const afford = game.you.gold >= effectiveCost(game, 'you', c) && !champPhaseBlocked(c)
            const isDragging = drag?.uid === c.uid && dragMovedRef.current
            return (
              <div key={c.uid} data-hand-card={c.name} data-hand-uid={c.uid}
                onPointerDown={(e) => beginHandPointer(c, e)}
                onContextMenu={(e) => { e.preventDefault(); setInspect(c) }}
                className="shrink-0 cursor-grab active:cursor-grabbing"
                style={{ marginLeft: i === 0 ? 0 : -Math.round(w * overlap), zIndex: isDragging ? 60 : i, touchAction: 'pan-x', transform: `translateY(${big ? 0 : Math.round(Math.abs(off) * 3)}px) rotate(${Math.max(-12, Math.min(12, off * (big ? 4 : 3.5)))}deg)`, opacity: isDragging ? 0.3 : 1, filter: select?.kind === 'discard' ? 'hue-rotate(40deg)' : 'drop-shadow(0 4px 10px rgba(0,0,0,0.6))', transition: 'margin-left 0.18s ease, transform 0.18s ease' }}>
                <MiniCard c={c} w={w} costNow={effectiveCost(game, 'you', c)} dmgBonus={spellDmgBonusFor(game, c)} dim={!afford && select?.kind !== 'discard'} />
              </div>
            )
          })}
        </div>
      )
    }
    return (
      <div data-tut="hand" ref={handRef} className="flex justify-center items-end h-full pb-1" style={{ paddingTop: 28 }}>
        <AnimatePresence>
          {game.you.hand.map((c, i) => {
            const afford = game.you.gold >= effectiveCost(game, 'you', c) && !champPhaseBlocked(c)
            const isDragging = drag?.uid === c.uid && dragMovedRef.current
            const n = game.you.hand.length
            const off = i - (n - 1) / 2
            const rot = off * Math.min(4.5, 24 / Math.max(1, n))
            const ty = Math.round(Math.pow(Math.abs(off), 1.6) * 4)
            return (
              <motion.div key={c.uid} data-hand-card={c.name} data-hand-uid={c.uid} layout
                initial={{ y: 70, opacity: 0 }}
                animate={{ y: ty, rotate: rot, opacity: isDragging ? 0.25 : 1 }}
                whileHover={{ y: ty - 36, rotate: 0, scale: 1.14, zIndex: 60 }}
                transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                style={{ marginLeft: i === 0 ? 0 : -(handW * 0.34), zIndex: i, transformOrigin: 'bottom center' }}
                onMouseEnter={(ev) => setHoverCard({ card: c, x: ev.clientX, y: ev.clientY })}
                onMouseMove={(ev) => setHoverCard((hh) => hh ? { ...hh, x: ev.clientX, y: ev.clientY } : { card: c, x: ev.clientX, y: ev.clientY })}
                onMouseLeave={() => setHoverCard(null)}
                onContextMenu={(e) => { e.preventDefault(); setInspect(c) }}>
                <GameCard glowColor={cardTypeColor(c)} sounds={false} liftPx={0}>
                  <div onPointerDown={(e) => beginHandPointer(c, e)} className="block cursor-grab active:cursor-grabbing" style={{ touchAction: 'pan-x', filter: select?.kind === 'discard' ? 'hue-rotate(40deg)' : undefined, opacity: isDragging ? 0.3 : 1, boxShadow: '0 10px 26px rgba(0,0,0,0.65)', borderRadius: 10 }}>
                    <MiniCard c={c} w={handW} dim={!afford && select?.kind !== 'discard'} costNow={effectiveCost(game, 'you', c)} dmgBonus={spellDmgBonusFor(game, c)} />
                  </div>
                </GameCard>
              </motion.div>
            )
          })}
        </AnimatePresence>
        {game.you.hand.length === 0 && <span className="text-xs self-center" style={{ color: 'var(--text-muted)' }}>{t('battle.game.handEmpty')}</span>}
      </div>
    )
  }
  /**
   * DESKTOP ranka: suskleista (ramybėje pilnai matoma rankos zonoje) / išskleista (didesnės kortos,
   * mažesnis persidengimas, auga aukštyn). Užvedus – korta pakyla + didelė peržiūra (hoverCard, dokuojama
   * kairėje virš rankos). Paspaudimas = žaisti/pasirinkti (onHandCardClick per beginHandPointer),
   * tempimas = drag-to-play (beginHandPointer; tempiant išskleista ranka susitraukia). Vėduoklės plotis
   * skaičiuojamas pagal zonos plotį ir kortų skaičių – kraštinės kortos visada pasiekiamos.
   */
  const renderHandDesktop = () => {
    if (!game || !deskSizes) return null
    const n = game.you.hand.length
    const big = handExpanded
    // Zona: lenta be išskleidimo mygtuko (kairėje) ir be avataro apsaugoto ploto (dešinėje).
    const zoneW = Math.max(200, deskSizes.centerW - (deskSizes.compact ? 150 : 190) - (deskSizes.compact ? 128 : 150) - 20)
    // 945: išskleista – kuo didesnė, bet kiekvienos kortos matytųsi bent 30 % (daug kortų → kortos mažėja,
    // ne lenda už krašto), tačiau visada aiškiai didesnė už suskleistą – užvedus korta iškyla į priekį.
    const w = big ? Math.min(deskSizes.handWBig, Math.max(Math.round(deskSizes.handW * 1.5), Math.floor(zoneW / (1 + 0.3 * Math.max(0, n - 1))))) : deskSizes.handW
    // Žingsnis tarp kortų: kuo daugiau kortų, tuo didesnis persidengimas; bet ne mažiau 34 % kortos (pasiekiamumas).
    const step = n <= 1 ? w : Math.max(big ? 24 : Math.round(w * 0.34), Math.min(Math.round(w * (big ? 0.92 : 0.72)), Math.floor((zoneW - w) / (n - 1))))
    const h = Math.round(w * 4 / 3)
    return (
      <div data-tut="hand" ref={handRef} className={'flex justify-center items-end h-full' + (big ? ' rvn-desk-hand-big' : '')} style={big ? { paddingBottom: Math.round(Math.pow((n - 1) / 2, 1.5) * 2.2) + 6 } : undefined}>
        {n === 0 && <span className="text-sm self-center" style={{ color: 'var(--text-muted)' }}>{t('battle.game.handEmpty')}</span>}
        {game.you.hand.map((c, i) => {
          const afford = game.you.gold >= effectiveCost(game, 'you', c) && !champPhaseBlocked(c)
          const isDragging = drag?.uid === c.uid && dragMovedRef.current
          const off = i - (n - 1) / 2
          const rot = big ? off * Math.min(2.2, 12 / Math.max(1, n)) : off * Math.min(3.6, 18 / Math.max(1, n))
          const ty = Math.round(Math.pow(Math.abs(off), 1.5) * (big ? 2.2 : 3.2))
          const hovered = hoverCard?.card.uid === c.uid && !drag
          const selectedForSale = select?.kind === 'discard'
          const dimmed = !afford && !selectedForSale
          const costNow = effectiveCost(game, 'you', c)
          const dmgBonus = spellDmgBonusFor(game, c)
          return (
            <div key={c.uid} data-hand-card={c.name} data-hand-uid={c.uid} className="rvn-desk-hand-card shrink-0"
              style={{
                width: w, height: h, marginLeft: i === 0 ? 0 : step - w, zIndex: isDragging ? 60 : hovered ? 80 : i,
                transform: hovered ? (big ? 'scale(1.1)' : `translateY(${-Math.round(h * 0.28)}px) scale(1.08)`) : `translateY(${ty}px) rotate(${rot}deg)`,
                opacity: isDragging ? 0.25 : 1,
                // Per brangi korta tamsinama, o ne darom permatoma (persidengus pro ją matėsi kaimyninės).
                filter: (selectedForSale ? 'hue-rotate(40deg) ' : dimmed && !(big && hovered) ? 'brightness(0.55) saturate(0.6) ' : '') + 'drop-shadow(0 10px 22px rgba(0,0,0,0.6))',
                cursor: myTurn && !actionsLocked ? 'grab' : 'default',
                // (871) Lietimas: be šito naršyklė tempimą palaiko puslapio slinkimu → pointercancel → korta nenutempiama.
                touchAction: 'none',
              }}
              onPointerDown={(e) => beginHandPointer(c, e)}
              onMouseEnter={isTouch ? undefined : (ev) => setHoverCard({ card: c, x: ev.clientX, y: ev.clientY })}
              onMouseLeave={() => setHoverCard((hh) => (hh?.card.uid === c.uid ? null : hh))}
              onContextMenu={(e) => { e.preventDefault(); setInspect(c) }}>
              {/* Išskleista korta įskaitoma pati – ženkliukai tik kai kaina ar žala pakitusi */}
              <MiniCard c={c} w={w} readable={big && costNow === c.gold && !dmgBonus} costNow={costNow} dmgBonus={dmgBonus} />
            </div>
          )
        })}
      </div>
    )
  }
  // ── Kovos žurnalas v2 (BattleLogList): 1 kortelė = 1 veiksmas ──
  const logInspect = (c: TutCard) => { playCardFlip(); setInspect(c) }
  const logHover = (c: TutCard | null, x: number, y: number) => { if (isTouch) return; setHoverCard(c ? { card: c, x, y } : null) }
  const logFindCard = (name?: string) => findCard(name)
  const logFace = (s: Side) => (s === 'you' ? youAvatar : enemyAvatar)?.imageUrl ?? null
  const chatOn = vsRemote || botChatOn
  const chatUnread = chatOn ? chatLog.slice(chatSeen).filter((m) => !m.mine).length : 0
  const renderLogH = (extra?: React.ReactNode) => {
    if (!game) return null
    const mode = desktopLayout ? 'panel' : 'drawer'
    return <BattleSidePanel mode={mode} tab={sideTab} onTab={(k) => { playUiClick(); setSideTab(k) }} extra={extra}
      log={<BattleLogList log={visibleLog} mode={mode} t={t} findCard={logFindCard} onInspect={logInspect} onHover={logHover} faceOf={logFace} filter={logFilter} onFilter={setLogFilter} />}
      chat={chatOn ? { messages: chatLog, input: chatInput, setInput: setChatInput, send: spectator ? null : sendBattleChat, unread: chatUnread, foe: botChat?.name || opponentName || null } : null} />
  }
  const renderLogStripH = () => {
    if (!game) return null
    return <BattleLogList log={visibleLog} mode="strip" t={t} findCard={logFindCard} onInspect={logInspect} faceOf={logFace} filter={logFilter} />
  }
  const renderEndTurnH = () => {
    if (!game) return null
    // QA #6 atomiskumas: mygtukas atspindi TIKRA busena — kai myTurn, bet veiksmai
    // uzrakinti (animacijos/scenos/chain), jis pritemsta ir disabled, o ne atrodo
    // aktyvus su tyliai ignoruojamu paspaudimu (onEndTurn guard'as liko).
    const busy = myTurn && actionsLocked
    return (
      <button data-tut="end-turn" onClick={onEndTurn} disabled={!myTurn || actionsLocked}
        className="combat-end-turn relative flex flex-col items-center justify-center font-extrabold transition-all"
        style={{ color: myTurn ? '#f6e8c6' : '#c6a3a3', fontFamily: 'var(--rvn-font-display)', textShadow: '0 1px 4px rgba(0,0,0,0.85)', filter: myTurn && !busy ? 'drop-shadow(0 0 14px rgba(212,163,59,0.45))' : 'none', opacity: busy ? 0.55 : 1 }}
        title={myTurn ? 'Baigti ejima' : 'Prieso ejimas'}>
        <span className="text-[11px] leading-tight text-center px-3 font-bold" style={{ whiteSpace: 'pre-line' }}>{myTurn ? t('battle.game.endTurnShort') : t('battle.game.enemyTurnShort')}</span>
        {/* QA #5: oponento ejimo metu — „galvoja" taskai + skaitinis laikmatis (PvP/ranked) */}
        {!myTurn && !game.winner && (
          <span className="rvn-opp-dots" aria-hidden style={{ display: 'inline-flex', gap: 3, marginTop: 1, fontSize: 7, color: '#e0707c' }}><span>●</span><span>●</span><span>●</span></span>
        )}
        {(vsRemote || ranked || !!turnSeconds) && !game.winner && <TurnTimer deadline={turnDeadline} variant="chip" />}
      </button>
    )
  }
  const renderDiscardGoldH = () => {
    if (!game) return null
    return (
      <button data-tut="discard-gold" data-pad-discard
        onClick={() => { if (!myTurn || actionsLocked) return; if (game.you.discardedForGold) { pushToast('Jau ismetei korta si ejima.'); return } playUiClick(); const on = select?.kind !== 'discard'; setSelect(on ? { kind: 'discard' } : null); if (hMobile || desktopLayout) setHandExpanded(on) }}
        className="combat-discard-gold inline-flex items-center justify-center gap-1 text-[10px] font-bold whitespace-nowrap"
        data-active={select?.kind === 'discard' ? 'true' : undefined}
        style={{ color: game.you.discardedForGold ? 'var(--text-muted)' : '#f6e8c6', opacity: game.you.discardedForGold ? 0.55 : 1, textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}
        title="Ismesk 1 korta is rankos ir gauk +100 aukso">{'+100'}{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/ravenof-ui/combat/currency/coin-gold.png" alt="" draggable={false} style={{ width: 13, height: 13, objectFit: 'contain' }} /></button>
    )
  }
  const renderFieldH = () => (
    <div className="flex flex-col items-center gap-0.5">
      <span style={{ fontSize: 7, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'rgba(167,139,250,0.6)' }}>Laukas</span>
      <div data-tut="field" className="relative flex items-center justify-center rounded-lg overflow-hidden" style={{ width: deskSizes ? deskSizes.fieldW : ms(52), height: deskSizes ? Math.round(deskSizes.fieldW * 80 / 52) : ms(80), border: game?.field ? '1px solid rgba(167,139,250,0.9)' : '1px dashed rgba(167,139,250,0.45)', background: 'linear-gradient(160deg, rgba(42,30,62,0.6), rgba(34,27,16,0.5))', boxShadow: game?.field ? 'inset 0 0 18px rgba(167,139,250,0.3), 0 0 12px rgba(167,139,250,0.25)' : 'inset 0 0 14px rgba(167,139,250,0.12)' }}>
        {game?.field ? (
          <button onClick={() => setInspect(game!.field!.card)} onContextMenu={(e) => { e.preventDefault(); setInspect(game!.field!.card) }} className="absolute inset-0">
            {game.field.card.image
              // eslint-disable-next-line @next/next/no-img-element
              ? <img src={game.field.card.image} alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover" style={{ objectPosition: '50% 30%' }} />
              : <span className="absolute inset-0 flex items-center justify-center text-center px-0.5" style={{ fontSize: 8, lineHeight: 1.15, color: '#e9ddff', background: 'linear-gradient(160deg, rgba(62,45,92,0.85), rgba(24,17,40,0.9))' }}>{game.field.card.name}</span>}
          </button>
        ) : (
          <span className="text-base" style={{ color: 'rgba(167,139,250,0.5)' }}>{slotTypeIcon('field', 22, '🌍', '#a78bfa')}</span>
        )}
      </div>
    </div>
  )

  // Taikymo kursorius: paprastas kryžiukas (anksčiau – emoji paveikslėlis, kuris kiekvienoje OS atrodė kitaip).
  const targetingCursor = useMemo(() => {
    if (!select || select.kind === 'discard' || select.kind === 'sacrifice') return undefined
    return 'crosshair'
  }, [select])

  // Taikymo etiketė prie kursoriaus (desktop): koks efektas vyks
  const selectLabel = useMemo(() => {
    if (!select || !game) return ''
    if (select.kind === 'attacker') { const u = game.you.units.find((x) => x?.uid === select.uid); return `${t('battle.game.selAttack')}${u ? ' ' + effectiveAtk(game, u) : ''}` }
    if (select.kind === 'spell' || select.kind === 'spellMulti') {
      const card = game.you.hand.find((c) => c.uid === select.uid)
      const m = card ? selectionMappingFor(card) : null
      const eff = m ? (EFFECT_TYPES.find((e) => e.value === m.effect)?.label ?? t('battle.game.selEffect')) : t('battle.game.selSpell')
      const val = m && m.value != null ? ' ' + m.value : ''
      const cnt = select.kind === 'spellMulti' ? ` (${select.picked.length}/${select.need})` : ''
      return `${eff}${val}${cnt}`
    }
    if (select.kind === 'lastwish') {
      const m = game.pendingLastwish?.mappings[0]
      const eff = m ? (EFFECT_TYPES.find((e) => e.value === m.effect)?.label ?? t('battle.game.selEffect')) : t('battle.game.selLastwish')
      return `${eff} (${select.picked.length}/${select.need})`
    }
    return ''
  }, [select, game])

  useEffect(() => {
    if (!select || isTouch) { setCursorPos(null); return }
    const onMove = (e: MouseEvent) => setCursorPos({ x: e.clientX, y: e.clientY })
    window.addEventListener('mousemove', onMove)
    return () => window.removeEventListener('mousemove', onMove)
  }, [select, isTouch])

  // Mill pop-up (kortos iš kaladės -> kapinynas)
  useEffect(() => {
    const lm = game?.lastMill
    if (!lm || lm.id === millSeenRef.current) return
    millSeenRef.current = lm.id
    setMillShow({ side: lm.side, cards: lm.cards })
    const t = setTimeout(() => setMillShow(null), 2200)
    return () => clearTimeout(t)
  }, [game?.lastMill?.id])

  // ── LAUKO kortos FX: žemės drebėjimas + arenos fono keitimas ──
  // Sužaidus lauko kortą (bet kurio žaidėjo, veikia ir PvP sync'ui, nes stebim state):
  // 3 s viskas dreba, arena fade'ina į lauko kortos foną (žr. fieldArenaUrl).
  const fieldBgUrl = fieldArenaUrl(game?.field?.card.id, game?.field?.card.gameplay?.fieldEffectConfig?.backgroundUrl)
  const [fieldQuake, setFieldQuake] = useState(false)
  const prevFieldUid = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    const uid = game?.field?.card.uid ?? null
    if (prevFieldUid.current === undefined) { prevFieldUid.current = uid; return }  // mount/reconnect – be drebėjimo
    if (uid && uid !== prevFieldUid.current) {
      prevFieldUid.current = uid
      setFieldQuake(true)
      try { playBattleSound('field', 0.6); playBattleSound('impact', 0.4) } catch { /* fx niekada nelaužia UI */ }
      const t = window.setTimeout(() => setFieldQuake(false), 3000)
      return () => window.clearTimeout(t)
    }
    prevFieldUid.current = uid
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game?.field?.card.uid])

  return createPortal(
    <div data-fx-root className={`fixed inset-0 z-[120] flex flex-col select-none${fieldQuake ? ' rvn-field-quake' : ''}`}
      style={{
        paddingBottom: 'env(safe-area-inset-bottom)',
        paddingTop: 'env(safe-area-inset-top)',
        background: 'radial-gradient(ellipse at 50% 0%, #1a1325 0%, #0a0810 60%, #060409 100%)',
        cursor: targetingCursor,
        WebkitUserSelect: 'none',
        WebkitTouchCallout: 'none',
        userSelect: 'none',
        overflowX: 'hidden',
      }}>
      {/* ── mūšio arena (atsitiktinis frakcijos fonas; lauko korta jį perrašo) ── */}
      <ArenaBackground arena={arenaRef.current} overrideUrl={fieldBgUrl} boardUrl={boardSkinUrl} />
      {/* Žemės drebėjimas sužaidus lauko kortą: 3 s gęstanti amplitudė */}
      <style>{`
        @keyframes rvnFieldQuake {
          0%   { transform: translate(0,0) rotate(0deg); }
          4%   { transform: translate(-9px,6px) rotate(-0.55deg); }
          8%   { transform: translate(10px,-7px) rotate(0.6deg); }
          12%  { transform: translate(-10px,-5px) rotate(-0.5deg); }
          16%  { transform: translate(8px,7px) rotate(0.45deg); }
          22%  { transform: translate(-7px,4px) rotate(-0.4deg); }
          28%  { transform: translate(6px,-5px) rotate(0.35deg); }
          36%  { transform: translate(-5px,3px) rotate(-0.28deg); }
          44%  { transform: translate(4px,4px) rotate(0.22deg); }
          54%  { transform: translate(-3px,-2px) rotate(-0.16deg); }
          64%  { transform: translate(2.5px,2px) rotate(0.12deg); }
          74%  { transform: translate(-2px,1px) rotate(-0.08deg); }
          84%  { transform: translate(1px,-1px) rotate(0.05deg); }
          92%  { transform: translate(-0.5px,0.5px) rotate(-0.02deg); }
          100% { transform: translate(0,0) rotate(0deg); }
        }
        .rvn-field-quake { animation: rvnFieldQuake 3s cubic-bezier(.36,.07,.19,.97) both; will-change: transform; }
        @keyframes rvnSayPop { 0% { transform: translateY(6px) scale(0.85); opacity: 0; } 100% { transform: translateY(0) scale(1); opacity: 1; } }
        @keyframes rvnEmotePop { 0% { transform: translateX(-50%) scale(0.3); opacity: 0; } 60% { transform: translateX(-50%) scale(1.15); opacity: 1; } 100% { transform: translateX(-50%) scale(1); opacity: 1; } }
        /* QA #5: „oponentas galvoja" gyvybes indikatorius — pulsuojantys taskai */
        @keyframes rvnOppDot { 0%, 60%, 100% { opacity: 0.15; } 30% { opacity: 1; } }
        .rvn-opp-dots span { animation: rvnOppDot 1.5s ease-in-out infinite; }
        .rvn-opp-dots span:nth-child(2) { animation-delay: 0.25s; }
        .rvn-opp-dots span:nth-child(3) { animation-delay: 0.5s; }
        @media (prefers-reduced-motion: reduce) { .rvn-opp-dots span { animation: none; opacity: 0.7; } }
        /* Kovos suksnis laukia taikinio: pulsuojantis auksinis svytis (be transform) */
        @keyframes rvnBcAwait { 0%, 100% { box-shadow: 0 0 0 2px #f0b429, 0 0 10px #f0b42988; } 50% { box-shadow: 0 0 0 3px #ffd75e, 0 0 26px #f0b429ee; } }
        .rvn-bc-await { animation: rvnBcAwait 1.1s ease-in-out infinite !important; }
        @media (prefers-reduced-motion: reduce) { .rvn-bc-await { animation: none !important; } }
        @keyframes rvnRotateHint { 0%,100% { transform: rotate(-18deg); } 50% { transform: rotate(72deg); } }
        @media (prefers-reduced-motion: reduce) { .rvn-field-quake { animation: none !important; } }
      `}</style>

      {/* viršutinė juosta (senas layout; H = minimalūs floating mygtukai apačioj) */}
      {!useHLayout && (
      <div className="flex items-center justify-between px-3 py-2 shrink-0"
        style={{ borderBottom: '1px solid rgba(240,180,41,0.15)', background: 'rgba(0,0,0,0.35)' }}>
        <div className="flex items-center gap-2 min-w-0">
          {vsRemote ? (
            <>
              <button onClick={() => { playUiClick(); setOppOpen(true) }} className="flex items-center gap-2 min-w-0 rounded-lg px-1.5 py-1 transition-colors hover:bg-white/5" title={t('battle.game.oppProfileTip')}>
                <span className="text-[10px] uppercase tracking-wide shrink-0" style={{ color: 'var(--text-muted)' }}>vs</span>
                {oppProfile?.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={oppProfile.avatar_url} alt="" className="w-6 h-6 rounded-full object-cover shrink-0" style={{ border: '1px solid rgba(240,180,41,0.4)' }} />
                ) : (
                  <span className="w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[11px]" style={{ background: 'rgba(239,68,68,0.2)', border: '1px solid rgba(239,68,68,0.4)' }}>⚔️</span>
                )}
                <span className="text-xs sm:text-sm font-bold truncate" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--text-primary)' }}>
                  {oppProfile?.display_name || oppProfile?.username || opponentName || t('battle.game.opponentShort')}
                </span>
              </button>
              {!game?.winner && (
                <TurnTimer deadline={turnDeadline} variant="chip" />
              )}
            </>
          ) : (
            <>
              <Swords className="w-4 h-4 shrink-0" style={{ color: 'var(--gold)' }} />
              <span className="text-xs sm:text-sm font-bold truncate" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--text-primary)' }}>
                {ranked ? t('battle.game.titleRanked', { name: opponentName ?? t('battle.game.opponent') }) : practice ? t('battle.game.titlePractice', { name: opponentName ?? t('battle.game.opponent') }) : t('battle.game.titleTutorial', { deck: deckName })}
              </span>
              {game?.format === 'classic' && (
                <span className="shrink-0 font-bold rounded" title={t('battle.game.classicHint')}
                  style={{ fontSize: 8.5, letterSpacing: '0.14em', padding: '2px 6px', border: `1px solid rgba(${CLASSIC_ACCENT},0.8)`, color: '#e9f1ff', background: 'rgba(10,15,24,0.85)', clipPath: 'polygon(5px 0,100% 0,calc(100% - 5px) 100%,0 100%)' }}>
                  {t('battle.game.classicBadge')}
                </span>
              )}
              {(ranked || !!turnSeconds) && !game?.winner && (
                <TurnTimer deadline={turnDeadline} variant="chip" />
              )}
            </>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {/* eslint-disable @next/next/no-img-element */}
          <button onClick={() => { toggleUiSound(); playUiClick() }} title={soundOn ? t('battle.game.soundOff') : t('battle.game.soundOn')}
            className="combat-round-icon"><img src={soundOn ? '/ravenof-ui/combat/icons/icon-sound-on.png' : '/ravenof-ui/combat/icons/icon-sound-off.png'} alt="" style={{ opacity: soundOn ? 1 : 0.55 }} /></button>
          <button onClick={() => { playUiClick(); setShowLog((v) => !v) }} title={t('battle.game.logTip')}
            className="combat-round-icon"><img src="/ravenof-ui/combat/icons/icon-log.png" alt="" /></button>
          <button onClick={() => { playUiClick(); setBugOpen(true) }} title={t('bug.title')} aria-label={t('bug.title')}
            className="combat-round-icon" style={{ lineHeight: 1, color: '#e8c873', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><BugIcon size={16} /></button>
          <button onClick={() => { playUiClick(); closeGame() }} title={t('battle.game.closeTip')}
            className="combat-round-icon"><img src="/ravenof-ui/combat/icons/icon-close.png" alt="" /></button>
          {/* eslint-enable @next/next/no-img-element */}
        </div>
      </div>
      )}

      {/* H minimalūs floating valdikliai (banner pašalintas – daugiau vietos lentai) */}
      {useHLayout && (
        <div className="fixed top-1 right-1 z-[130] flex items-center gap-1">
          {/* eslint-disable @next/next/no-img-element */}
          <button onClick={() => { toggleUiSound(); playUiClick() }} title={soundOn ? t('battle.game.sound') : t('battle.game.soundMuted')} className="combat-round-icon"><img src={soundOn ? '/ravenof-ui/combat/icons/icon-sound-on.png' : '/ravenof-ui/combat/icons/icon-sound-off.png'} alt="" style={{ opacity: soundOn ? 1 : 0.55 }} /></button>
          <button onClick={() => { playUiClick(); setBugOpen(true) }} title={t('bug.title')} aria-label={t('bug.title')} className="combat-round-icon" style={{ lineHeight: 1, color: '#e8c873', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}><BugIcon size={16} /></button>
          <button onClick={() => { playUiClick(); closeGame() }} title={t('battle.game.closeTip')} className="combat-round-icon"><img src="/ravenof-ui/combat/icons/icon-close.png" alt="" /></button>
          {/* eslint-enable @next/next/no-img-element */}
        </div>
      )}
      {bugOpen && <BugReportModal onClose={() => setBugOpen(false)} />}
      {/* Turnyro stebėjimas: permatomas sluoksnis blokuoja bet kokią sąveiką su lenta; viršuje – juosta su grįžimu */}
      {spectator && (
        <div className="fixed inset-0 z-[400]" style={{ cursor: 'default' }}>
          <div className="absolute left-1/2 -translate-x-1/2 flex items-center gap-3 px-4 py-2" style={{ top: 'calc(env(safe-area-inset-top, 0px) + 8px)', background: 'rgba(7,6,10,.92)', border: '1px solid rgba(212,163,59,.55)', boxShadow: '0 8px 24px rgba(0,0,0,.6)', clipPath: 'polygon(8px 0,100% 0,calc(100% - 8px) 100%,0 100%)' }}>
            <span aria-hidden style={{ width: 8, height: 8, borderRadius: '50%', background: game?.winner ? '#928B9D' : '#e0707c', boxShadow: game?.winner ? 'none' : '0 0 8px #e0707c' }} />
            <span style={{ font: '700 13px var(--ravenof-font-display)', letterSpacing: '.08em', color: 'var(--ravenof-text-primary)', textTransform: 'uppercase' }}>
              {t('battle.tournament.spectating')} · {net?.spectator?.title}
            </span>
            {game?.winner && <span style={{ font: '600 13px var(--ravenof-font-body)', color: 'var(--ravenof-gold-bright)' }}>{t('battle.tournament.matchOver')}</span>}
            <button onClick={() => { playUiClick(); closeGame() }} className="ravenof-btn ravenof-btn-secondary" style={{ minHeight: 34, padding: '6px 14px', fontSize: 11 }}>{t('battle.tournament.backToBracket')}</button>
          </div>
        </div>
      )}

      {loading && (
        <div className="flex-1 flex items-center justify-center">
          <span className="text-sm animate-pulse" style={{ color: 'var(--text-secondary)' }}>{t('battle.game.shuffling')}</span>
        </div>
      )}
      {errorMsg && (
        <div className="flex-1 flex items-center justify-center">
          <span className="text-sm" style={{ color: '#ef4444' }}>{errorMsg}</span>
        </div>
      )}

      {!loading && !errorMsg && !game && (
        <div className="flex-1 flex items-center justify-center">
          <span className="text-sm animate-pulse" style={{ color: 'var(--gold)' }}>{t('battle.game.preparing')}</span>
        </div>
      )}
      {game && !loading && useHLayout && desktopLayout && deskSizes && (
        <TutZoomWrap active={!!tutorial?.active}>
        <DesktopBattleLayout
          game={game}
          isTouch={isTouch}
          myTurn={myTurn}
          lastMsg={lastMsg}
          turnDeadline={turnDeadline}
          railPanel={RAIL_PANEL}
          sizes={deskSizes}
          handCount={game.you.hand.length}
          handExpanded={handExpanded}
          discardMode={select?.kind === 'discard'}
          onToggleHand={() => { playUiClick(); setHandExpanded((v) => !v) }}
          hpBar={hpBar}
          goldBar={goldBar}
          renderPile={renderPile}
          renderUnitsRow={renderUnitsRow}
          renderArtifactRow={renderArtifactRow}
          renderReactionRow={renderReactionRow}
          dFieldRow={renderFieldH}
          renderOppHand={(big) => <OppHandFan count={game.ai.hand.length} big={big} />}
          renderHand={renderHandDesktop}
          renderLog={renderLogH}
          renderEndTurn={renderEndTurnH}
          renderDiscardGold={renderDiscardGoldH}
          renderEmoteBubble={renderEmoteBubbleH}
          onEmote={sendEmote}
          emotes={wheelEmotes}
          emoteCdUntil={emoteCdUntil}
          emoteMuted={emoteMuted}
          onToggleEmoteMute={toggleEmoteMute}
          emoteMuteTitle={emoteMuteTitle}
        />
        </TutZoomWrap>
      )}
      {game && !loading && useHLayout && !desktopLayout && (
        <TutZoomWrap active={!!tutorial?.active}>
        <BattleLayout
          game={game}
          isTouch={isTouch}
          k={mk}
          myTurn={myTurn}
          lastMsg={lastMsg}
          turnDeadline={turnDeadline}
          railPanel={RAIL_PANEL}
          hpBar={hpBar}
          goldBar={goldBar}
          renderPile={renderPile}
          renderUnitsRow={renderUnitsRow}
          renderArtifactRow={renderArtifactRow}
          renderReactionRow={renderReactionRow}
          dFieldRow={renderFieldH}
          renderOppHand={(big) => <OppHandFan count={game.ai.hand.length} big={big} />}
          renderHand={renderHandFanH}
          renderLog={renderLogH}
          renderLogStrip={renderLogStripH}
          chatUnread={chatUnread}
          onLogOpen={(o) => { setSideOpen(o); if (o && chatUnread > 0) setSideTab('chat') }}
          renderEndTurn={renderEndTurnH}
          renderDiscardGold={renderDiscardGoldH}
          renderEmoteBubble={renderEmoteBubbleH}
          onEmote={sendEmote}
          emotes={wheelEmotes}
          emoteCdUntil={emoteCdUntil}
          emoteMuted={emoteMuted}
          onToggleEmoteMute={toggleEmoteMute}
          emoteMuteTitle={emoteMuteTitle}
        />
        </TutZoomWrap>
      )}
      {useHLayout && isTouch && showRotate && (
        <div className="fixed inset-0 z-[400] flex flex-col items-center justify-center gap-4 px-6 text-center"
          style={{ background: 'rgba(6,4,11,0.98)' }}>
          <div style={{ animation: 'rvnRotateHint 1.6s ease-in-out infinite', color: '#e8c873', lineHeight: 0 }}><RotateIcon size={64} /></div>
          <p className="text-xl font-bold" style={{ color: 'var(--gold)', fontFamily: 'var(--rvn-font-display)' }}>{t('battle.game.rotateTitle')}</p>
          <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>{t('battle.game.rotateText')}</p>
        </div>
      )}
      {game && !loading && !useHLayout && isTouch && (
        <TutZoomWrap active={!!tutorial?.active}>
        <div className="flex-1 min-h-0 flex flex-col overflow-y-auto sm:overflow-hidden px-2 py-1.5 gap-1">
          {/* ── AI pusė ── */}
          <div data-tut="ai-area" className="shrink-0">
            <div className="flex items-center justify-center gap-2 sm:gap-3 flex-wrap">
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full" style={{ background: 'rgba(139,92,246,0.12)', border: '1px solid rgba(139,92,246,0.35)' }}>
                <span className="text-base">🜏</span>
                <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: '#a78bfa' }}>{t('battle.game.opponent')}</span>
                {game.active === 'ai' && !game.winner && <span className="text-[9px] animate-pulse" style={{ color: 'var(--gold)' }}>galvoja…</span>}
              </div>
              {hpBar('ai')}
              {goldBar('ai')}
              <div className="flex items-end gap-2">
                <OppHandFan count={game.ai.hand.length} />
                {renderPile(t('battle.game.deck'), game.ai.deck.length, { pileKey: 'deck-ai', back: 'plain' })}
                {renderPile(t('battle.game.zoneGrave'), game.ai.discard.length, { faceUp: true, cards: game.ai.discard, pileKey: 'discard-ai' })}
                {game.format !== 'classic' && renderPile(t('battle.game.zmk'), game.ai.zmk.length, { back: 'zmk', pileKey: 'zmk-ai' })}
              </div>
            </div>
            <div className="mt-1 pl-[50px] pr-[38px]">{renderSideZones('ai')}</div>
            <div className="mt-1 pl-[50px] pr-[38px]">{renderUnitsRow('ai', 'units-ai')}</div>
          </div>

          {/* ── vidurio juosta: įvykių tekstas (lauko korta – fixed kairysis slotas) ── */}
          <div className="shrink-0 flex items-center justify-center py-0.5 pl-[50px] pr-[38px]"
            style={{ borderTop: '1px solid rgba(240,180,41,0.1)', borderBottom: '1px solid rgba(240,180,41,0.1)' }}>
            <p className="text-[10px] leading-snug line-clamp-1 text-center" style={{ color: 'var(--text-secondary)' }}>{lastMsg}</p>
          </div>

          {/* ── Tavo pusė ── */}
          <div className="flex-1 flex flex-col justify-end gap-1 min-h-0">
            <div className="pl-[50px] pr-[38px]">{renderUnitsRow('you', 'units-you')}</div>
            <div className="pl-[50px] pr-[38px]">{renderSideZones('you')}</div>

            {/* valdymo juosta: auksas+parduoti (kairė) · avataras (centras) · pile'ai+baigti (dešinė) */}
            <div className="flex items-end justify-between gap-2 shrink-0 px-1">
              {/* kairė: Baigti ėjimą (viršuje) · auksas · parduoti korta */}
              <div className="flex flex-col items-center gap-1">
                {/* FIKSUOTAS dydis: tekstui keičiantis (Baigti ėjimą / Priešo ėjimas…) laukas nebejuda */}
                <button data-tut="end-turn" onClick={onEndTurn} disabled={!myTurn}
                  className="py-1.5 rounded-xl font-bold transition-colors active:scale-95 disabled:opacity-80 whitespace-nowrap text-center"
                  style={{ width: 118, fontSize: 11.5, lineHeight: 1.1, background: myTurn ? 'linear-gradient(135deg, #1f7a3a, #134f25)' : 'linear-gradient(135deg, #7a1f1f, #4a1212)', border: '1px solid ' + (myTurn ? 'rgba(74,222,128,0.7)' : 'rgba(239,68,68,0.6)'), color: myTurn ? '#eafff0' : '#fca5a5', fontFamily: 'var(--rvn-font-display)', letterSpacing: '0.03em', boxShadow: myTurn ? '0 0 16px rgba(34,197,94,0.4)' : 'none' }}>
                  {myTurn ? t('battle.game.endTurn') : t('battle.game.enemyTurn')}
                </button>
                {goldBar('you')}
                <button data-tut="discard-gold" data-pad-discard
                  onClick={() => { if (!myTurn || actionsLocked) return; if (game.you.discardedForGold) { pushToast(t('battle.game.toastAlreadyDiscarded')); return } playUiClick(); const on = select?.kind !== 'discard'; setSelect(on ? { kind: 'discard' } : null); if (hMobile || desktopLayout) setHandExpanded(on) }}
                  className="combat-discard-gold text-[10px] font-bold transition-all whitespace-nowrap"
                  data-active={select?.kind === 'discard' ? 'true' : undefined}
                  style={{ color: game.you.discardedForGold ? 'var(--text-muted)' : '#f6e8c6', opacity: game.you.discardedForGold ? 0.55 : 1, textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}
                  title={t('battle.game.discardForGoldTip')}>{t('battle.game.discardForGold')}</button>
              </div>
              {/* centras: avataras */}
              <div className="flex items-end">{hpBar('you')}</div>
              {/* dešinė: pile'ai */}
              <div className="flex flex-col items-center gap-1 justify-end">
                <div className="flex items-end gap-1.5">
                  {renderPile(t('battle.game.deck'), game.you.deck.length, { tut: 'deck', pileKey: 'deck-you', back: 'plain' })}
                  {renderPile(t('battle.game.zoneGrave'), game.you.discard.length, { tut: 'discard', faceUp: true, cards: game.you.discard, pileKey: 'discard-you' })}
                  {game.format !== 'classic' && renderPile(t('battle.game.zmk'), game.you.zmk.length, { tut: 'zmk', back: 'zmk', pileKey: 'zmk-you' })}
                </div>
              </div>
            </div>
            {/* ranka (sutraukta vėduoklė); palietus kortą – atsiveria didelė skaitoma ranka (overlay) */}
            <div data-tut="hand" ref={handRef}
              className="flex justify-center items-end gap-0 min-h-[104px] sm:min-h-[150px] pb-1 overflow-x-auto">
              <AnimatePresence>
                {game.you.hand.map((c, i) => {
                  const n = game.you.hand.length
                  const off = i - (n - 1) / 2
                  const afford = game.you.gold >= effectiveCost(game, 'you', c) && !champPhaseBlocked(c)
                  const isDragging = drag?.uid === c.uid && dragMovedRef.current
                  const vw = typeof window !== 'undefined' ? window.innerWidth : 400
                  const step = Math.min(handW * 0.96, (vw - handW - 10) / Math.max(1, n - 1))  // tarpas tarp kortų – kad ~10 tilptų ekrane
                  const ml = i === 0 ? 0 : step - handW
                  return (
                    <motion.div key={c.uid} data-hand-card={c.name} data-hand-uid={c.uid} layout
                      initial={{ y: 55, opacity: 0, scale: 0.85 }}
                      animate={{ y: 0, opacity: isDragging ? 0.25 : 1, rotate: Math.max(-12, Math.min(12, off * (n > 8 ? 2 : 3.5))) }}
                      exit={{ y: -40, opacity: 0, scale: 0.8 }}
                      whileHover={{ y: -14, zIndex: 30, rotate: 0 }}
                      style={{ marginLeft: ml, zIndex: i }}
                      onContextMenu={(e) => { e.preventDefault(); setInspect(c) }}>
                      <GameCard glowColor={cardTypeColor(c)} sounds={false} liftPx={0}>
                        <div onPointerDown={(e) => beginHandPointer(c, e)} className="block cursor-grab active:cursor-grabbing"
                          style={{ touchAction: 'pan-x', filter: select?.kind === 'discard' ? 'hue-rotate(40deg)' : undefined, opacity: isDragging ? 0.3 : 1 }}>
                          <MiniCard c={c} w={handW} dim={!afford && select?.kind !== 'discard'} costNow={effectiveCost(game, 'you', c)} dmgBonus={spellDmgBonusFor(game, c)} />
                        </div>
                      </GameCard>
                    </motion.div>
                  )
                })}
              </AnimatePresence>
              {game.you.hand.length === 0 && (
                <span className="text-[10px] self-center mx-auto" style={{ color: 'var(--text-muted)' }}>{t('battle.game.handEmpty')}</span>
              )}
            </div>
          </div>
        </div>
        </TutZoomWrap>
      )}

      {game && !loading && !useHLayout && !isTouch && (
        <TutZoomWrap active={!!tutorial?.active}>
        <div className="flex-1 min-h-0 w-full" style={{ maxWidth: 1600, margin: '0 auto' }}>
          <div style={{ display: 'grid', height: '100%', gridTemplateColumns: '236px minmax(0,1fr) 250px', gridTemplateRows: 'minmax(0,1fr) 178px', gridTemplateAreas: '"left board right" "left hand command"', gap: 10, padding: '6px 14px' }}>

            <aside style={{ gridArea: 'left' }} className="flex flex-col gap-2 min-h-0 overflow-hidden">
              <div className="rounded-xl p-3 flex flex-col gap-2" style={RAIL_PANEL}>
                <div className="flex items-center gap-2">
                  {hpBar('you', 1.05)}
                  <div className="flex flex-col leading-tight">
                    <span className="text-[12px] font-bold uppercase tracking-wider" style={{ color: 'var(--gold)', fontFamily: 'var(--rvn-font-display)' }}>{t('battle.game.player')}</span>
                    <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Nekronautas</span>
                  </div>
                </div>
                <div className="self-center">{goldBar('you')}</div>
              </div>
              <div className="rounded-xl px-1.5 py-3 flex justify-center gap-1.5" style={RAIL_PANEL}>
                {renderPile(t('battle.game.deck'), game.you.deck.length, { tut: 'deck', pileKey: 'deck-you', back: 'plain', w: 66 })}
                {game.format !== 'classic' && renderPile(t('battle.game.zmk'), game.you.zmk.length, { tut: 'zmk', back: 'zmk', w: 66, pileKey: 'zmk-you' })}
                {renderPile(t('battle.game.zoneGrave'), game.you.discard.length, { tut: 'discard', faceUp: true, cards: game.you.discard, pileKey: 'discard-you', w: 66 })}
              </div>
              <div className="rounded-xl p-2 flex items-center justify-center gap-2 mt-auto" style={RAIL_PANEL}>
                <span className="text-[10px] uppercase tracking-widest" style={{ color: 'var(--text-muted)' }}>Efektai</span>
                <div className="flex items-center gap-2" style={{ fontSize: 15 }}>
                  <span title="Skydas" style={{ opacity: game.you.units.some((u) => u?.shield) ? 1 : 0.25 }}>✦</span>
                  <span title={t('battle.game.statusesTip')} style={{ opacity: game.you.units.some((u) => u && Object.keys(u.statuses).length > 0) ? 1 : 0.25 }}>✷</span>
                  <span title={t('battle.game.faction')} style={{ opacity: 0.55 }}>🜏</span>
                </div>
              </div>
            </aside>

            <section style={{ gridArea: 'board' }} className="min-h-0 rounded-2xl relative overflow-hidden">
              <div aria-hidden style={{ position: 'absolute', inset: 0, background: 'radial-gradient(60% 55% at 50% 50%, rgba(240,180,41,0.05), rgba(0,0,0,0.35) 100%)', boxShadow: 'inset 0 0 90px rgba(0,0,0,0.75)', borderRadius: 16, border: '1px solid rgba(240,180,41,0.12)', pointerEvents: 'none' }} />
              <div className="relative" style={{ display: 'grid', height: '100%', gridTemplateRows: 'auto auto auto 1fr auto 1fr auto auto', gap: 3, alignContent: 'center', padding: '6px 22px' }}>
                {dZone(t('battle.game.oppHand', { count: game.ai.hand.length }), <OppHandFan count={game.ai.hand.length} big />)}
                {dZone(t('battle.game.oppReactions'), renderReactionRow('ai'))}
                {dZone(t('battle.game.oppArtifacts'), renderArtifactRow('ai'))}
                {dZone(t('battle.game.oppUnits'), renderUnitsRow('ai', 'units-ai'))}
                {dFieldRow()}
                {dZone('Tavo padarai', renderUnitsRow('you', 'units-you'))}
                {dZone('Tavo artefaktai', renderArtifactRow('you'))}
                {dZone('Tavo reakcijos', renderReactionRow('you'))}
              </div>
            </section>

            <aside style={{ gridArea: 'right' }} className="flex flex-col gap-2 min-h-0 overflow-hidden">
              <div className="rounded-xl p-3 flex flex-col gap-2" style={RAIL_PANEL}>
                <div className="flex items-center gap-2 justify-end">
                  <div className="flex flex-col leading-tight items-end">
                    <span className="text-[12px] font-bold uppercase tracking-wider" style={{ color: '#c4b5fd', fontFamily: 'var(--rvn-font-display)' }}>{t('battle.game.opponent')}</span>
                    <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>Ranka: {game.ai.hand.length}{game.active === 'ai' && !game.winner ? ' · galvoja…' : ''}</span>
                  </div>
                  {hpBar('ai', 1.05)}
                </div>
              </div>
              <div className="rounded-xl px-1.5 py-3 flex justify-center gap-1.5" style={RAIL_PANEL}>
                {renderPile(t('battle.game.deck'), game.ai.deck.length, { pileKey: 'deck-ai', back: 'plain', w: 66 })}
                {game.format !== 'classic' && renderPile(t('battle.game.zmk'), game.ai.zmk.length, { back: 'zmk', w: 66, pileKey: 'zmk-ai' })}
                {renderPile(t('battle.game.zoneGrave'), game.ai.discard.length, { faceUp: true, cards: game.ai.discard, pileKey: 'discard-ai', w: 66 })}
              </div>
              <div className="rounded-xl p-2 flex-1 min-h-0 flex flex-col" style={RAIL_PANEL}>
                <span className="text-[10px] uppercase tracking-widest mb-1 shrink-0" style={{ color: 'var(--gold)' }}>{t('battle.game.actionLog')}</span>
                <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-0.5 pr-1">
                  <BattleLogList log={visibleLog} mode="panel" t={t} findCard={logFindCard} onInspect={logInspect} onHover={logHover} filter={logFilter} onFilter={setLogFilter} />
                </div>
              </div>
            </aside>

            <div style={{ gridArea: 'hand' }} className="min-h-0 flex items-end justify-center">
              <div data-tut="hand" ref={handRef} className="flex justify-center items-end h-full pb-2" style={{ paddingTop: 40 }}>
                <AnimatePresence>
                  {game.you.hand.map((c, i) => {
                    const afford = game.you.gold >= effectiveCost(game, 'you', c) && !champPhaseBlocked(c)
                    const isDragging = drag?.uid === c.uid && dragMovedRef.current
                    const n = game.you.hand.length
                    const off = i - (n - 1) / 2
                    const rot = off * Math.min(4.5, 24 / Math.max(1, n))
                    const ty = Math.round(Math.pow(Math.abs(off), 1.6) * 4)
                    return (
                      <motion.div key={c.uid} data-hand-card={c.name} data-hand-uid={c.uid} layout
                        initial={{ y: 70, opacity: 0 }}
                        animate={{ y: ty, rotate: rot, opacity: isDragging ? 0.25 : 1 }}
                        whileHover={{ y: ty - 36, rotate: 0, scale: 1.14, zIndex: 60 }}
                        transition={{ type: 'spring', stiffness: 300, damping: 26 }}
                        style={{ marginLeft: i === 0 ? 0 : -(handW * 0.34), zIndex: i, transformOrigin: 'bottom center' }}
                        onMouseEnter={(ev) => setHoverCard({ card: c, x: ev.clientX, y: ev.clientY })}
                        onMouseMove={(ev) => setHoverCard((hh) => hh ? { ...hh, x: ev.clientX, y: ev.clientY } : { card: c, x: ev.clientX, y: ev.clientY })}
                        onMouseLeave={() => setHoverCard(null)}
                        onContextMenu={(e) => { e.preventDefault(); setInspect(c) }}>
                        <GameCard glowColor={cardTypeColor(c)} sounds={false} liftPx={0}>
                          <div onPointerDown={(e) => beginHandPointer(c, e)} className="block cursor-grab active:cursor-grabbing" style={{ filter: select?.kind === 'discard' ? 'hue-rotate(40deg)' : undefined, opacity: isDragging ? 0.3 : 1, boxShadow: '0 10px 26px rgba(0,0,0,0.65)', borderRadius: 10 }}>
                            <MiniCard c={c} w={handW} dim={!afford && select?.kind !== 'discard'} costNow={effectiveCost(game, 'you', c)} dmgBonus={spellDmgBonusFor(game, c)} />
                          </div>
                        </GameCard>
                      </motion.div>
                    )
                  })}
                </AnimatePresence>
                {game.you.hand.length === 0 && <span className="text-xs self-center" style={{ color: 'var(--text-muted)' }}>{t('battle.game.handEmpty')}</span>}
              </div>
            </div>

            <aside className="rounded-xl p-3 flex flex-col items-center justify-center gap-2" style={{ ...RAIL_PANEL, gridArea: 'command' }}>
              <div className="self-center">{goldBar('you')}</div>
              <button data-pad-discard onClick={() => { if (!myTurn || actionsLocked) return; if (game.you.discardedForGold) { pushToast(t('battle.game.toastAlreadyDiscarded')); return } playUiClick(); const on = select?.kind !== 'discard'; setSelect(on ? { kind: 'discard' } : null); if (hMobile || desktopLayout) setHandExpanded(on) }}
                className="combat-discard-gold w-full text-[11px] font-bold whitespace-nowrap" data-active={select?.kind === 'discard' ? 'true' : undefined} style={{ color: game.you.discardedForGold ? 'var(--text-muted)' : '#f6e8c6', textShadow: '0 1px 3px rgba(0,0,0,0.8)' }} title={t('battle.game.discardForGoldTip')}>{t('battle.game.discardForGold')}</button>
              <button data-tut="end-turn" onClick={onEndTurn} disabled={!myTurn || actionsLocked}
                className="w-full px-4 py-3.5 rounded-xl text-base font-extrabold transition-all hover:scale-[1.03] active:scale-95 disabled:opacity-50 whitespace-nowrap"
                style={{ background: myTurn ? 'linear-gradient(135deg, #1f7a3a, #134f25)' : 'rgba(120,30,30,0.35)', border: '1px solid ' + (myTurn ? 'rgba(74,222,128,0.7)' : 'rgba(239,68,68,0.5)'), color: myTurn ? '#eafff0' : '#fca5a5', fontFamily: 'var(--rvn-font-display)', letterSpacing: '0.05em', boxShadow: myTurn && !actionsLocked ? '0 0 24px rgba(34,197,94,0.45)' : 'none' }}>
                {myTurn ? t('battle.game.endTurn') : t('battle.game.opponentTurn')}
              </button>
            </aside>

          </div>
        </div>
        </TutZoomWrap>
      )}      {/* ── pasirinkimo užuomina ── */}
      <AnimatePresence>
        {select && select.kind !== 'discard' && select.kind !== 'sacrifice' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="combat-hint-pill fixed bottom-28 sm:bottom-32 left-0 right-0 mx-auto w-fit z-[125] px-2 text-[10px] sm:text-[11px] font-semibold pointer-events-none max-w-[94vw] text-center"
            style={{ color: '#f6e8c6', textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>
            {select.kind === 'attacker' && t('battle.game.hintAttacker')}
            {select.kind === 'spell' && t(game?.you.hand.find((c) => c.uid === select.uid)?.type === 'spell' ? 'battle.game.hintSpell' : 'battle.game.hintTarget')}
            {select.kind === 'champ' && (select.need ?? 1) > 1 && t('battle.game.hintChampMulti', { need: select.need, picked: select.picked?.length ?? 0 })}
          </motion.div>
        )}
        {select?.kind === 'discard' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="fixed bottom-40 sm:bottom-44 left-0 right-0 mx-auto w-fit z-[125]">
            <button onClick={() => { playUiClick(); setSelect(null); if (hMobile || desktopLayout) setHandExpanded(false) }}
              className="px-4 py-1.5 rounded-xl text-xs font-bold active:scale-95 transition-transform"
              style={{ background: 'rgba(20,12,16,0.88)', border: '1px solid rgba(239,68,68,0.55)', color: '#fca5a5', fontFamily: 'var(--rvn-font-display)' }}>
              ✕ {t('battle.game.discardCancel')}
            </button>
          </motion.div>
        )}
        {select?.kind === 'discard' && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="combat-hint-pill fixed bottom-28 sm:bottom-32 left-0 right-0 mx-auto w-fit z-[125] px-2 text-[10px] sm:text-[11px] font-semibold pointer-events-none max-w-[94vw] text-center"
            style={{ color: '#f6e8c6', textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>
            {t('battle.game.hintDiscard')}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── paskutinio smūgio prožektorius (761) ── */}
      <AnimatePresence>
        {finalFocus && (
          <motion.div key="final-focus" aria-hidden initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.45 }}
            className="fixed inset-0 pointer-events-none" style={{ zIndex: 45,
              background: `radial-gradient(circle at ${Math.round(finalFocus.x)}px ${Math.round(finalFocus.y)}px, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 120px, rgba(6,3,10,0.62) 360px, rgba(6,3,10,0.78) 100%)` }} />
        )}
      </AnimatePresence>
      {/* ── klaidos toast ── */}
      <AnimatePresence>
        {toast && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
            className="combat-plate combat-toast pointer-events-none fixed left-0 right-0 mx-auto w-fit z-[130] px-4 py-2 text-xs font-semibold max-w-[90vw] text-center"
            // Virš rankos (ten, kur žaidėjas ką tik veikė), o ne ant priešininko portreto ir rankos (759).
            style={{ color: '#fca5a5', bottom: '27vh' }}>
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── vedamo žingsnio pop-up ── */}
      <AnimatePresence>
        {/* PvP: varžovo viešas profilis */}
        {oppOpen && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.78)' }} onClick={() => setOppOpen(false)}>
            <div className="combat-plate is-danger p-5 w-[min(400px,94vw)]" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center gap-3 mb-3">
                {oppProfile?.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={oppProfile.avatar_url} alt="" className="w-14 h-14 rounded-full object-cover" style={{ border: '1px solid rgba(240,180,41,0.4)' }} />
                ) : (
                  <span className="w-14 h-14 rounded-full flex items-center justify-center text-2xl" style={{ background: 'rgba(239,68,68,0.2)', border: '1px solid rgba(239,68,68,0.4)' }}>⚔️</span>
                )}
                <div className="min-w-0">
                  <p className="text-base font-bold truncate" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--text-primary)' }}>{oppProfile?.display_name || oppProfile?.username || opponentName || t('battle.game.opponentShort')}</p>
                  {oppProfile?.username && <p className="text-xs" style={{ color: 'var(--text-muted)' }}>@{oppProfile.username}{oppProfile.level != null ? ` · ${t('quests.season.levelLabel')} ${oppProfile.level}` : ''}</p>}
                </div>
              </div>
              <p className="text-[11px] uppercase tracking-wide mb-1.5" style={{ color: 'var(--text-muted)', fontFamily: 'var(--rvn-font-display)' }}>{t('battle.game.publicDecks')}</p>
              {oppDecks.length === 0 ? (
                <p className="text-xs mb-3" style={{ color: 'var(--text-muted)' }}>{t('battle.game.noPublicDecks')}</p>
              ) : (
                <div className="space-y-1 mb-3 max-h-44 overflow-y-auto">
                  {oppDecks.map((d) => (
                    <a key={d.id} href={'/community-decks/' + d.id} target="_blank" rel="noreferrer" className="block rounded-lg px-3 py-1.5 text-xs transition-colors hover:bg-white/5" style={{ background: 'var(--bg-elevated)', border: '1px solid var(--bg-border)', color: 'var(--text-secondary)' }}>📚 {d.name}</a>
                  ))}
                </div>
              )}
              <button onClick={() => setOppOpen(false)} className="w-full px-4 py-2 rounded-xl text-sm" style={{ color: 'var(--text-muted)', border: '1px solid var(--bg-border)' }}>{t('battle.game.close')}</button>
            </div>
          </div>
        )}

        {step && !popupCollapsed && (
          <motion.div key={step.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[126]"
            style={{ pointerEvents: step.require ? 'none' : 'auto', background: step.require ? 'transparent' : 'rgba(0,0,0,0.55)' }}>
            {/* inkaro pašvietimas */}
            {anchorRect && (
              <div className="absolute rounded-xl pointer-events-none animate-pulse"
                style={{
                  left: anchorRect.left - 6, top: anchorRect.top - 6,
                  width: anchorRect.width + 12, height: anchorRect.height + 12,
                  border: '2px solid var(--gold)',
                  boxShadow: '0 0 22px rgba(240,180,41,0.55), inset 0 0 14px rgba(240,180,41,0.15)',
                }} />
            )}
            <motion.div
              initial={{ y: 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
              className="absolute left-0 right-0 mx-auto w-[min(420px,94vw)] rounded-2xl p-4"
              style={{
                pointerEvents: 'auto',
                maxHeight: isMobile ? '42vh' : '70vh',
                overflowY: 'auto',
                // Mobile: popup VIRŠUJE, kad neuždengtų rankos ir kortų
                top: isMobile ? 52 : anchorRect ? (anchorRect.top > window.innerHeight / 2 ? '18%' : undefined) : '30%',
                bottom: !isMobile && anchorRect && anchorRect.top <= window.innerHeight / 2 ? '22%' : undefined,
                background: 'linear-gradient(145deg, #1e1729, #120d1c)',
                border: '1px solid rgba(240,180,41,0.45)',
                boxShadow: '0 12px 40px rgba(0,0,0,0.8), 0 0 24px rgba(240,180,41,0.12)',
              }}>
              <p className="text-sm font-bold mb-1.5" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--gold)' }}>{t(step.title)}</p>
              <p className="text-xs leading-relaxed mb-3" style={{ color: 'var(--text-secondary)' }}>{t(step.text)}</p>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <button onClick={() => { playUiClick(); setStepIdx(GUIDED_STEPS.length) }}
                    className="text-[10px] underline opacity-60 hover:opacity-100" style={{ color: 'var(--text-muted)' }}>
                    {t('battle.game.skipTutorial')}
                  </button>
                  <button onClick={() => { playUiClick(); setPopupCollapsed(true) }}
                    className="text-[10px] underline opacity-60 hover:opacity-100" style={{ color: 'var(--text-muted)' }}
                    title={t('battle.game.collapseTip')}>
                    − Sutraukti
                  </button>
                </div>
                {!step.require ? (
                  <button onClick={() => { playUiClick(); setStepIdx((i) => i + 1) }}
                    className="px-4 py-1.5 rounded-lg text-xs font-bold transition-all hover:scale-[1.03] active:scale-95"
                    style={{
                      background: 'linear-gradient(135deg, rgba(240,180,41,0.3), rgba(240,180,41,0.1))',
                      border: '1px solid rgba(240,180,41,0.5)', color: 'var(--gold)',
                      fontFamily: 'var(--rvn-font-display)',
                    }}>
                    Toliau →
                  </button>
                ) : (
                  <span className="text-[10px] italic animate-pulse" style={{ color: 'var(--gold)' }}>{t('battle.game.doAction')}</span>
                )}
              </div>
              <div className="flex gap-1 mt-3">
                {GUIDED_STEPS.map((s, i) => (
                  <div key={s.id} className="h-1 flex-1 rounded-full"
                    style={{ background: i <= stepIdx ? 'var(--gold)' : 'rgba(240,180,41,0.15)' }} />
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── mechanikos patarimas ── */}
      <AnimatePresence>
        {activeTip && !popupCollapsed && (
          <motion.div key={activeTip} initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }}
            className="fixed left-0 right-0 mx-auto z-[127] w-[min(380px,94vw)] rounded-2xl p-3.5 bottom-2 sm:bottom-36"
            style={{
              maxHeight: '50vh',
              overflowY: 'auto',
              background: 'linear-gradient(145deg, #1e1729, #120d1c)',
              border: '1px solid rgba(139,92,246,0.5)',
              boxShadow: '0 10px 32px rgba(0,0,0,0.8), 0 0 20px rgba(139,92,246,0.15)',
            }}>
            <p className="text-xs font-bold mb-1" style={{ fontFamily: 'var(--rvn-font-display)', color: '#a78bfa' }}>
              {t('battle.game.newMechanic', { title: t(MECHANIC_TIPS[activeTip].title) })}
            </p>
            <p className="text-[11px] leading-relaxed mb-2.5" style={{ color: 'var(--text-secondary)' }}>
              {t(MECHANIC_TIPS[activeTip].text)}
            </p>
            <div className="flex justify-between items-center">
              <button onClick={() => { playUiClick(); setPopupCollapsed(true) }}
                className="text-[10px] underline opacity-60 hover:opacity-100" style={{ color: 'var(--text-muted)' }}>
                − Sutraukti
              </button>
              <button onClick={() => { playUiClick(); setTipQueue((q) => q.slice(1)) }}
                className="px-3.5 py-1 rounded-lg text-[11px] font-bold transition-all hover:scale-[1.03] active:scale-95"
                style={{ background: 'rgba(139,92,246,0.2)', border: '1px solid rgba(139,92,246,0.5)', color: '#c4b5fd' }}>
                Supratau
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── įvykių žurnalas ── */}
      <AnimatePresence>
        {/* ── Nuolatinis suskleistas spalvotas log (dešinė): kortų/ŽMK miniatiūros eilės tvarka; žalia=tu, raudona=priešas ── */}
      {/* ── Lauko korta: fixed kairysis slotas (per vidurį), bendras abiem ── */}
      {game && !useHLayout && isTouch && (
        <div className="fixed left-1 top-1/2 -translate-y-1/2 z-[118] flex flex-col items-center gap-0.5">
          <span className="text-[7px] uppercase tracking-wide" style={{ color: 'rgba(167,139,250,0.75)' }}>Laukas</span>
          <div data-tut="field" className="rounded-lg overflow-hidden" style={{ background: 'rgba(10,8,16,0.72)', border: game.field ? '1.5px solid rgba(167,139,250,0.85)' : '1px solid rgba(167,139,250,0.5)', boxShadow: game.field ? '0 0 14px rgba(167,139,250,0.45)' : '0 0 10px rgba(167,139,250,0.28)' }}>
            {game.field ? (
              <button className="block" onContextMenu={(e) => { e.preventDefault(); setInspect(game.field!.card) }} onClick={() => setInspect(game.field!.card)}>
                <MiniCard c={game.field.card} w={48} />
              </button>
            ) : (
              <div className="rounded-md flex items-center justify-center" style={{ width: 48, height: 64, border: '1px dashed rgba(167,139,250,0.4)', margin: 1 }}>{slotTypeIcon('field', 26, '🌍', '#a78bfa')}</div>
            )}
          </div>
        </div>
      )}

      {game && !showLog && !useHLayout && isTouch && (() => {
        const items = game.log
          .map((e, idx) => {
            const card = e.t === 'draw' && e.side !== 'you' ? null : findCard(e.cardName)
            const zi = e.t === 'zmk' && e.zmk ? zmkImg(game, e.zmk) : null
            return (card || zi) ? { e, idx, card, zi } : null
          })
          .filter((x): x is NonNullable<typeof x> => !!x)
          .slice(-3)
        if (items.length === 0) return null
        return (
          <div className="fixed right-1 top-1/2 -translate-y-1/2 z-[118] flex flex-col gap-1 rounded-lg p-1" style={{ maxHeight: '72vh', overflow: 'hidden', background: 'rgba(10,8,16,0.72)', border: '1px solid rgba(240,180,41,0.3)', boxShadow: '0 2px 10px rgba(0,0,0,0.5)' }}>
            {items.map(({ e, idx, card, zi }) => {
              const col = e.side === 'you' ? '#4ade80' : '#f87171'
              return (
                <div key={idx + '-mini'}
                  onClick={() => { if (card) { playCardFlip(); setInspect(card) } else setShowLog(true) }}
                  onMouseEnter={card && !isTouch ? (ev) => setHoverCard({ card, x: ev.clientX, y: ev.clientY }) : undefined}
                  onMouseMove={card && !isTouch ? (ev) => setHoverCard((h) => h ? { ...h, x: ev.clientX, y: ev.clientY } : { card, x: ev.clientX, y: ev.clientY }) : undefined}
                  onMouseLeave={!isTouch ? () => setHoverCard(null) : undefined}
                  onTouchStart={card ? () => { lpRef.current = setTimeout(() => { playCardFlip(); openInspectHeld(card) }, 400) } : undefined}
                  onTouchEnd={() => { if (lpRef.current) { clearTimeout(lpRef.current); lpRef.current = null } }}
                  onTouchMove={() => { if (lpRef.current) { clearTimeout(lpRef.current); lpRef.current = null } }}
                  className="rounded overflow-hidden cursor-pointer shrink-0"
                  style={{ width: 24, aspectRatio: '2.5 / 3.5', outline: '2px solid ' + col, boxShadow: '0 0 6px ' + col + '88' }}
                  title={card ? card.name : (t('battle.game.zmk') + ' ' + (e.zmk ?? ''))}>
                  {card ? <MiniCard c={card} w={24} /> : <img src={zi!} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} draggable={false} />}
                </div>
              )
            })}
          </div>
        )
      })()}

      {showLog && game && (
          <motion.div ref={logScrollRef} initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }}
            className="fixed right-2 top-12 bottom-2 z-[124] w-[min(300px,80vw)] rounded-xl p-3 overflow-y-auto"
            style={{ background: 'rgba(10,8,16,0.95)', border: '1px solid rgba(240,180,41,0.25)', touchAction: 'pan-y' }}
            onPointerDown={(e) => { logSwipeRef.current = { x: e.clientX, y: e.clientY } }}
            onPointerMove={(e) => { const st = logSwipeRef.current; if (!st) return; const dx = e.clientX - st.x, dy = e.clientY - st.y; if (dx > 70 && Math.abs(dx) > Math.abs(dy)) { logSwipeRef.current = null; playUiClick(); setShowLog(false) } }}
            onPointerUp={() => { logSwipeRef.current = null }}
            onPointerCancel={() => { logSwipeRef.current = null }}>
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--gold)' }}>{t('battle.game.eventLog')}</p>
              <button onClick={() => { playUiClick(); setShowLog(false) }} aria-label={t('battle.game.close')} className="combat-round-icon" style={{ width: 28, height: 28 }}>{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/ravenof-ui/combat/icons/icon-close.png" alt="" style={{ width: 14, height: 14 }} /></button>
            </div>
            <div className="space-y-1">
              <BattleLogList log={visibleLog} mode="drawer" t={t} findCard={logFindCard} onInspect={logInspect} onHover={logHover} filter={logFilter} onFilter={setLogFilter} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── sužaistos kortos hover peržiūra (PC) ── */}
      {(!useHLayout || desktopLayout) && hoverCard && !drag && !(desktopLayout && handExpanded && !padActive && (deskSizes?.handWBig ?? 0) >= 240 && game?.you.hand.some((c) => c.uid === hoverCard.card.uid)) && typeof document !== 'undefined' && createPortal((() => {
        // Valdiklis: kuri nors korta fokusuota VISADA, todėl peržiūra nuolat matoma – perkeliam ją ant
        // žurnalo (kairysis stulpelis) ir sutalpinam į jo plotį, kad neuždengtų lentos.
        const padDock = padActive && !!deskSizes
        const pw = deskSizes ? (padDock ? Math.min(deskSizes.previewW, deskSizes.railL + 12) : deskSizes.previewW) : 280
        const vw = typeof window !== 'undefined' ? window.innerWidth : 800
        const vh = typeof window !== 'undefined' ? window.innerHeight : 600
        // Desktop: rankos korta → peržiūra dokuojama kairėje virš rankos (laisva vieta, neuždengia taikinių);
        // kiti (padarai, žurnalas) → prie žymeklio, bet neužstojant jo kortos.
        // Desktop: VISOS peržiūros (ranka, lentos padarai, žurnalas) dokuojamos toje pačioje vietoje kairėje –
        // niekada neuždengia užvesto padaro ar taikinių; ne-desktop – prie žymeklio.
        const pos = deskSizes
          ? { left: padDock ? 6 : deskSizes.railL + 28, top: Math.max(8, vh - deskSizes.handZoneH - Math.round(pw * 4 / 3) - 96) }
          : { left: Math.min(hoverCard.x + 24, vw - pw - 12), top: Math.max(8, Math.min(hoverCard.y - 40, vh - Math.round(pw * 4 / 3) - 120)) }
        return (
        <div className="fixed z-[200] pointer-events-none" style={pos}>
          <div className="rounded-xl overflow-hidden" style={{ width: pw, background: 'var(--bg-surface)', border: '2px solid ' + cardTypeColor(hoverCard.card), boxShadow: '0 10px 40px rgba(0,0,0,0.8)' }}>
            {/* Desktop: tik pati korta (readable = be kainos/ATK/HP ženkliukų ir be teksto po apačia – viskas jau ant kortos). */}
            <MiniCard c={hoverCard.card} w={pw} readable={desktopLayout} />
            {!desktopLayout && (
              <div className="p-2.5">
                <p className="text-sm font-bold" style={{ color: 'var(--text-primary)', fontFamily: 'var(--rvn-font-display)' }}>{hoverCard.card.name}</p>
                {hoverCard.card.effectText && (
                  <p className="text-xs mt-1 leading-snug" style={{ color: 'var(--text-secondary)' }}>{hoverCard.card.effectText}</p>
                )}
              </div>
            )}
          </div>
        </div>
        ) })(),
        document.body
      )}

      {/* ── Čempiono skills popup ── */}
      <AnimatePresence>
        {champPopup && game && (() => {
          const ch = game.you.units.find((u) => u?.uid === champPopup) as BoardUnit | undefined
          if (!ch) return null
          const skills = championSkills(ch)
          return (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[134] flex items-center justify-center p-4"
              style={{ background: 'rgba(0,0,0,0.68)' }} onClick={() => setChampPopup(null)}>
              <motion.div initial={{ scale: 0.92, y: 10 }} animate={{ scale: 1, y: 0 }} onClick={(e) => e.stopPropagation()}
                data-tut-modal="champ" className="combat-plate p-4 w-[min(440px,92vw)]">
                <p className="text-sm font-bold mb-1" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--gold)' }}>
                  {t('battle.game.championPhase', { card: ch.card.name, phase: ch.phase })}
                </p>
                <p className="text-[11px] mb-3" style={{ color: ch.abilityUsed ? '#f87171' : 'var(--text-muted)' }}>
                  {ch.abilityUsed ? t('battle.game.skillUsed') : t('battle.game.pickSkill')}
                </p>
                <div className="space-y-2">
                  {skills.length === 0 && (
                    <p className="text-xs text-center py-3" style={{ color: 'var(--text-muted)' }}>{t('battle.game.noSkills')}</p>
                  )}
                  {skills.map((sk, i) => {
                    const cantAfford = sk.goldCost > 0 && game.you.gold < sk.goldCost
                    const disabled = !sk.unlocked || ch.abilityUsed || cantAfford
                    return (
                      <button key={i} disabled={disabled} data-tut-skill={!disabled && skills.findIndex((x) => x.unlocked) === i ? 'on' : undefined}
                        onClick={() => {
                          setChampPopup(null)
                          // Skill'ui su rankiniu taikiniu (requiresSelection) — įjungiam taikinio
                          // režimą. hitCount>1 → renkami VISI N taikinių (Prazaras: 2 taikiniai
                          // visose fazėse); „nėra taikinių" atveju paliekam auto (kaip anksčiau).
                          const sm = sk.mappings.find((m) => mappingNeedsSelection(m))
                          const avail = sm ? spellTargetRefs(game!, 'you', sm).length : 0
                          const steps = champSteps(game!, sk.mappings)
                          if (sm && steps.length === 0 && isFixedTarget(sm, avail)) {
                            // taikinį nulemia pats gebėjimas → auto (rinktis nėra ko)
                            playUiClick()
                            doAction({ t: 'champ', actor: 'you', skillIndex: i, target: spellTargetRefs(game!, 'you', sm)[0] })
                            return
                          }
                          if (steps.length > 0) {
                            const need = steps[0].need
                            playUiClick()
                            setSelect({ kind: 'champ', uid: ch.uid, skillIndex: i, need, picked: [] })
                            if (desktopLayout || steps[0].m.repeatHits) pushToast(steps[0].m.repeatHits ? t('battle.game.toastSplitHits', { need }) : need > 1 ? t('battle.game.toastPickNTargets', { need }) : steps.length > 1 ? t(steps[0].m.target === 'ownUnit' ? 'battle.game.pickOwnUnit' : 'battle.game.pickEnemyUnit') : t('battle.game.toastPickEffectTarget'))
                            return
                          }
                          doAction({ t: 'champ', actor: 'you', skillIndex: i })
                        }}
                        className="combat-skill-row w-full text-left transition-all disabled:opacity-40"
                        style={{ filter: sk.unlocked ? 'none' : 'saturate(0.45)' }}>
                        {/* Ikonos langelis (rėmelio kairė): skill ikona iš admin arba fazės numeris */}
                        <span className="combat-skill-icon">
                          {sk.icon
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={sk.icon} alt="" draggable={false} />
                            : <span className="rvn-skill-num">{['I', 'II', 'III'][i] ?? i + 1}</span>}
                          {!sk.unlocked && <span className="rvn-skill-lock">🔒</span>}
                        </span>
                        <span className="combat-skill-label text-xs font-bold" style={{ color: sk.unlocked ? 'var(--gold)' : 'var(--text-muted)' }}>
                          <span className="combat-skill-name">{tContent('champion_skill', `${ch.card.id}:${i}`, 'name', sk.name)}
                          {sk.goldCost > 0 && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded-full text-[10px]" style={{ background: 'rgba(240,180,41,0.15)', border: '1px solid rgba(240,180,41,0.4)', color: cantAfford ? '#f87171' : 'var(--gold)' }}>
                              💰{sk.goldCost}
                            </span>
                          )}
                          </span>
                          {!sk.unlocked && <span className="combat-skill-note">{t('battle.game.skillLocked', { phase: i + 1 })}</span>}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </motion.div>
            </motion.div>
          )
        })()}
      </AnimatePresence>

      {/* ── Čempiono fazės keitimas į mažesnę ── */}
      <AnimatePresence>
        {champSwap && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[135] flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }} onClick={() => setChampSwap(null)}>
            <motion.div initial={{ scale: 0.92, y: 10 }} animate={{ scale: 1, y: 0 }} onClick={(e) => e.stopPropagation()}
              className="combat-plate p-4 w-[min(360px,92vw)] text-center">
              <p className="text-sm font-bold mb-1" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--gold)' }}>{t('battle.game.swapPhaseTitle')}</p>
              <p className="text-[11px] mb-3" style={{ color: 'var(--text-secondary)' }}>{t('battle.game.swapPhaseText', { card: champSwap.name, phase: champSwap.phase })}</p>
              <div className="flex flex-col gap-2.5 items-center">
                {champSwap.options.map((tp) => (
                  <button key={tp} onClick={() => { playUiClick(); doAction({ t: 'swapChampPhase', actor: 'you', uid: champSwap.cardUid, phase: tp }); setChampSwap(null) }}
                    className="ravenof-press" style={{ ...ASSET_BTN(), whiteSpace: 'nowrap' }}>
                    {t('battle.game.phaseN', { phase: tp })}
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── kortos apžiūra ── */}
      <AnimatePresence>
        {avatarInspect && (() => {
          const av = avatarInspect.avatar
          const af = av?.fit ?? { x: 50, y: 50, zoom: 100 }
          const aFit: React.CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', objectPosition: `${af.x}% ${af.y}%`, transform: `scale(${Math.max(1, af.zoom / 100)})`, transformOrigin: `${af.x}% ${af.y}%` }
          return (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[200] flex flex-col items-center justify-center p-6 gap-3"
              style={{ background: 'rgba(0,0,0,0.88)' }} onClick={() => setAvatarInspect(null)}
              onContextMenu={(e) => { e.preventDefault(); if ((e.nativeEvent as PointerEvent).pointerType === 'mouse') setAvatarInspect(null) }}>
              <motion.div initial={{ scale: 0.82 }} animate={{ scale: 1 }} className="relative" style={{ width: 'min(380px, 84vw)', aspectRatio: '1' }} onClick={(e) => e.stopPropagation()}>
                <div className="absolute overflow-hidden" style={{ top: '24.5%', left: '24.5%', right: '24%', bottom: '29%', background: '#0a0810', borderRadius: 6 }}>
                  {avatarInspect.vid
                    ? <video src={avatarInspect.vid} autoPlay loop muted playsInline style={aFit} />
                    : av?.imageUrl
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={av.imageUrl} alt={av.name} style={aFit} draggable={false} />
                      : <span className="w-full h-full flex items-center justify-center" style={{ fontSize: 80 }}>{av?.emoji ?? '\u{1F70F}'}</span>}
                </div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icons/frame.png" alt="" className="absolute inset-0 w-full h-full pointer-events-none select-none" draggable={false} />
              </motion.div>
              <p className="text-base font-bold" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--gold)', letterSpacing: '0.06em' }}>{av?.name ?? 'Avataras'}</p>
            </motion.div>
          )
        })()}

        {inspect && !inspectDocked && (
          <motion.div data-inspect-overlay="full" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[180] flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.75)' }}
            // Antras dešinys paspaudimas peržiūrą uždaro. Tik pelei: telefone ilgas palaikymas irgi siunčia contextmenu.
            onContextMenu={(e) => { e.preventDefault(); if ((e.nativeEvent as PointerEvent).pointerType === 'mouse' && !inspectHeldRef.current) { playCardPlace(); setInspect(null) } }}
            onClick={() => { playCardPlace(); setInspect(null) }}>
            <motion.div initial={{ scale: 0.8 }} animate={{ scale: 1 }} onClick={(e) => e.stopPropagation()} className="flex items-center" style={{ gap: 14, maxWidth: '96vw' }}>
              <GameCard glowColor={cardTypeColor(inspect)} intensity={12}>
                <MiniCard c={inspect} w={Math.min(320, typeof window !== 'undefined' ? window.innerWidth * (window.innerWidth > 700 ? 0.5 : 0.84) : 320)} readable />
              </GameCard>
              {/* Playtest 2026-09-19/20: legenda šalia padidintos kortos – TIK tipas + raktažodžiai + trigger'iai + efektų tipai (be kainos/ATK/HP) */}
              {(() => {
                if (typeof window !== 'undefined' && window.innerWidth < 560) return null
                const entries = cardLegend(inspect, t, statusName, statusTooltip, ICON_BASE)
                const u = inspectBoard?.kind === 'unit' ? inspectBoard.unit : null
                const art = inspectBoard?.kind === 'artifact' ? inspectBoard.art : null
                const baseAtk = inspect.attack ?? 0
                const dAtk = u ? effectiveAtk(game!, u) - baseAtk : 0
                const kicker = { font: '600 9.5px var(--ravenof-font-body, Inter, sans-serif)', letterSpacing: '0.14em', textTransform: 'uppercase' as const, color: '#9a8f7d' }
                const emptyBox = { font: '400 11.5px var(--ravenof-font-body, Inter, sans-serif)', color: '#9a8f7d', fontStyle: 'italic' as const, padding: '12px 10px', background: 'rgba(10,8,15,0.6)', border: '1px dashed rgba(255,255,255,0.10)', textAlign: 'center' as const }
                // „Laikai – matai" režime slinkti negalima, tad viskas rodoma vienu
                // stulpeliu BE skirtukų: pirmiausia žurnalas (nauja info), po juo legenda.
                // Žurnale – paskutiniai įrašai, kad svarbiausia tilptų be slinkimo.
                const LOG_MAX = 7
                const shown = inspectLog.slice(-LOG_MAX)
                const hidden = inspectLog.length - shown.length
                const legendBlocks = entries.map((e) => (
                  <div key={e.k} style={{ background: 'rgba(12,9,18,0.92)', border: e.k === 'type' ? '1px solid rgba(255,255,255,0.10)' : '1px solid rgba(212,163,59,0.35)', padding: '8px 10px' }}>
                    <div className="flex items-center" style={{ gap: 7, font: '700 12.5px var(--ravenof-font-display, Cinzel, serif)', color: e.k === 'type' ? '#e9dfcb' : 'var(--gold, #d4a33b)' }}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {(e.icon || e.img) ? <img src={e.icon ?? e.img} alt="" aria-hidden style={{ width: 18, height: 18, objectFit: 'contain' }} onError={(ev) => { (ev.currentTarget as HTMLImageElement).style.display = 'none' }} />
                        : e.emoji ? <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>{e.emoji}</span> : null}
                      {e.name}
                    </div>
                    <div style={{ font: '400 11.5px var(--ravenof-font-body, Inter, sans-serif)', color: '#cfc4ae', marginTop: 3, lineHeight: 1.35 }}>{e.tip}</div>
                  </div>
                ))
                const sectionTitle = (label: string, badge?: string) => (
                  <div className="flex items-center" style={{ gap: 8, ...kicker, letterSpacing: '0.16em', color: 'var(--gold, #d4a33b)', padding: '2px 2px 0' }}>
                    {label}
                    {badge ? <span style={{ marginLeft: 'auto', font: '600 9.5px var(--ravenof-font-body, Inter, sans-serif)', letterSpacing: '0.06em', color: '#9a8f7d', border: '1px solid rgba(255,255,255,0.10)', borderRadius: 8, padding: '1px 6px' }}>{badge}</span> : null}
                  </div>
                )
                return (
                  <div className="ravenof-scroll" style={{ width: 'min(272px, 35vw)', maxHeight: '80vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {inspectBoard && (
                      <>
                        {sectionTitle(t('battle.game.cardLog.stateTitle'), inspectLog.length ? String(inspectLog.length) : undefined)}
                        {/* BŪSENA — skaitoma tiesiai iš lentos, tad visada tiksli */}
                        <div style={{ background: 'rgba(18,13,26,0.95)', border: '1px solid rgba(255,255,255,0.10)', padding: '9px 11px', display: 'flex', flexDirection: 'column', gap: 7 }}>
                          {u && (
                            <div className="flex items-center" style={{ gap: 8, fontSize: 11.5 }}>
                              <span style={{ ...kicker, width: 62, flex: 'none' }}>{t('battle.game.cardLog.atk')}</span>
                              <span style={{ color: '#e9dfcb', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                                {dAtk !== 0 && <span style={{ color: '#9a8f7d', fontWeight: 400, textDecoration: 'line-through', marginRight: 5 }}>{baseAtk}</span>}
                                {effectiveAtk(game!, u)}
                                {dAtk !== 0 && <span style={{ color: dAtk > 0 ? '#a8e8c4' : '#ffb8be', marginLeft: 5 }}>({dAtk > 0 ? '+' : ''}{dAtk})</span>}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center" style={{ gap: 8, fontSize: 11.5 }}>
                            <span style={{ ...kicker, width: 62, flex: 'none' }}>{t('battle.game.cardLog.hp')}</span>
                            <span style={{ color: '#e9dfcb', fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                              {u ? `${Math.max(0, u.hp)} / ${u.maxHp}` : `${Math.max(0, art!.hp)} / ${art!.maxHp}`}
                            </span>
                          </div>
                          {u && (() => {
                            const chips: { k: string; icon: string; label: string }[] = []
                            for (const [st, until] of Object.entries(u.statuses) as [TutStatus, number][]) {
                              if (until === undefined || until === null) continue
                              chips.push({ k: st, icon: STATUS_META[st].icon, label: statusName(st) })
                            }
                            if (u.shield) chips.push({ k: 'shield', icon: '✦★', label: statusName('shield') })
                            if (u.stealth) chips.push({ k: 'stealth', icon: '◑', label: statusName('stealth') })
                            if (!chips.length) return null
                            return (
                              <div className="flex" style={{ gap: 8, alignItems: 'flex-start', fontSize: 11.5 }}>
                                <span style={{ ...kicker, width: 62, flex: 'none', paddingTop: 2 }}>{t('battle.game.cardLog.statuses')}</span>
                                <span className="flex flex-wrap" style={{ gap: 4 }}>
                                  {chips.map((c) => (
                                    <span key={c.k} style={{ font: '600 9.5px var(--ravenof-font-body, Inter, sans-serif)', letterSpacing: '0.06em', textTransform: 'uppercase', padding: '3px 7px', borderRadius: 9, border: '1px solid rgba(126,164,216,0.55)', background: 'rgba(126,164,216,0.14)', color: '#bcdcff', whiteSpace: 'nowrap' }}>
                                      {c.icon} {c.label}
                                    </span>
                                  ))}
                                </span>
                              </div>
                            )
                          })()}
                        </div>

                        {/* KAS NUTIKO — tik įvykiai apie šią kortą */}
                        {inspectLog.length === 0 ? (
                          <div style={emptyBox}>{t('battle.game.cardLog.empty')}</div>
                        ) : (
                          <>
                            {hidden > 0 && (
                              <div style={{ font: '400 10px var(--ravenof-font-body, Inter, sans-serif)', color: '#6f6759', textAlign: 'center', letterSpacing: '0.08em' }}>
                                ··· {t('battle.game.cardLog.older', { n: hidden })} ···
                              </div>
                            )}
                            {shown.map(({ e, turn }, i) => (
                              <div key={i} className="flex" style={{ gap: 8, padding: '7px 9px', background: 'rgba(10,8,15,0.75)', alignItems: 'flex-start',
                                borderLeft: `2px solid ${e.t === 'damage' ? '#c65563' : e.t === 'heal' || e.t === 'buff' ? '#5fae84' : e.t === 'status' ? '#7ea4d8' : e.t === 'death' ? '#7a5a8f' : 'rgba(255,255,255,0.10)'}` }}>
                                <span style={{ flex: 'none', font: '700 9px var(--ravenof-font-body, Inter, sans-serif)', letterSpacing: '0.06em', color: '#9a8f7d', border: '1px solid rgba(255,255,255,0.10)', borderRadius: 8, padding: '1px 5px', marginTop: 1, minWidth: 30, textAlign: 'center' }}>
                                  {t('battle.game.cardLog.turnShort', { n: turn })}
                                </span>
                                <span style={{ font: '400 11.5px var(--ravenof-font-body, Inter, sans-serif)', color: '#cfc4ae', lineHeight: 1.42, minWidth: 0 }}>{eventText(e, t)}</span>
                              </div>
                            ))}
                          </>
                        )}
                        <div style={{ height: 2 }} />
                        {sectionTitle(t('battle.game.cardLog.tabLegend'))}
                      </>
                    )}
                    {legendBlocks}
                  </div>
                )
              })()}
            </motion.div>
          </motion.div>
        )}
        {inspect && inspectDocked && (
          <motion.div data-inspect-overlay="docked" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
            className="fixed z-[150] pointer-events-none"
            style={{ left: 'max(8px, env(safe-area-inset-left, 0px))', top: '50%', translate: '0 -50%' }}>
            <GameCard glowColor={cardTypeColor(inspect)} intensity={8}>
              <MiniCard c={inspect} w={Math.min(190, typeof window !== 'undefined' ? Math.round(window.innerHeight * 0.42) : 190)} readable />
            </GameCard>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── sutraukto popup atstatymo mygtukas ── */}
      <AnimatePresence>
        {popupCollapsed && (step || activeTip) && (
          <motion.button initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
            onClick={() => { playUiClick(); setPopupCollapsed(false) }}
            className="fixed right-2 top-1/3 z-[126] px-2.5 py-2 rounded-full text-base"
            style={{ background: 'linear-gradient(145deg, #1e1729, #120d1c)', border: '1px solid rgba(240,180,41,0.5)', boxShadow: '0 4px 16px rgba(0,0,0,0.7)' }}
            title={t('battle.game.showTipTip')}>
            🎓
          </motion.button>
        )}
      </AnimatePresence>

      {/* ── kovos FX sluoksnis (projektilai, kirčiai, skaičiai) ── */}
      <TactileStyles />
      <BattleFxLayer ref={fxRef} />
      <ReactionChainLayer ref={chainRef} />
      <SceneFxLayer ref={sceneRef} />

      {/* ── pilno lauko summon efektas ── */}
      {boardFx && <SummonBurst type={boardFx.type} x={boardFx.x} y={boardFx.y} effectKey={boardFx.key} onDone={() => setBoardFx(null)} />}

      {/* ── Premium kino pop-up (summon + championSkill); portalas į body, kad position:fixed netruktų board transform ── */}
      {typeof document !== 'undefined' && createPortal(
        <RavenofCinematicOverlay cinematic={cine.current} onFinished={cine.finish} />,
        document.body,
      )}

      {/* ── projectile / impact sluoksnis ── */}
      <div className="fixed inset-0 z-[128] pointer-events-none">
        <AnimatePresence>
          {impacts.map((im) => (
            <motion.div key={'imp' + im.id}
              initial={{ scale: 0.4, opacity: 1 }}
              animate={{ scale: 2.2, opacity: 0 }}
              transition={{ duration: 0.5 }}
              className="absolute text-3xl"
              style={{ left: im.x - 18, top: im.y - 18 }}>
              💥
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* ── pasmerktos kortos (laiko vietoje kol kirtis atskrieja, tada subyra) ── */}
      <div className="fixed inset-0 z-[127] pointer-events-none">
        <AnimatePresence>
          {deathGhosts.map((g) => (
            <motion.div key={'ghost' + g.id}
              initial={{ opacity: 1, scale: 1 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.55, filter: 'grayscale(1) brightness(1.7)' }}
              transition={{ duration: 0.34, ease: 'easeIn' }}
              className="absolute"
              style={{ left: g.x - unitW / 2, top: g.y - Math.round(unitW * 4 / 3) / 2 }}>
              <MiniCard c={g.card} w={unitW} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* ── skrendančios kortos (sunaikinta/panaudota → kapinynas) ── */}
      <div className="fixed inset-0 z-[129] pointer-events-none">
        {/* ── sunaikintos kortos gabalai: išsilaksto → susiburia → skrenda į kapinyną ── */}
        <AnimatePresence>
          {flyingShatters.map((fc) => {
            const PW = 18, PH = 25, N = 3
            return Array.from({ length: N * N }).map((_, k) => {
              const c = k % N, r = Math.floor(k / N)
              const dirX = c - 1, dirY = r - 1
              const cellCx = fc.from.x + dirX * PW
              const cellCy = fc.from.y + dirY * PH
              const scX = fc.from.x + dirX * 46
              const scY = fc.from.y + dirY * 46 - 10
              const rot = (dirX + dirY * 2) * 40
              return (
                <motion.div key={fc.id + '-sh-' + k}
                  initial={{ left: cellCx, top: cellCy, opacity: 1, scale: 1, rotate: 0 }}
                  animate={{ left: [cellCx, scX, fc.to.x], top: [cellCy, scY, fc.to.y], opacity: [1, 1, 0.12], scale: [1, 1, 0.28], rotate: [0, rot, rot * 1.6] }}
                  transition={{ duration: 1.1, ease: [0.3, 0, 0.4, 1], times: [0, 0.28, 1] }}
                  className="absolute"
                  style={{
                    width: PW, height: PH, marginLeft: -PW / 2, marginTop: -PH / 2,
                    backgroundImage: `url(${fc.card.image})`, backgroundSize: `${PW * N}px ${PH * N}px`,
                    backgroundPosition: `-${c * PW}px -${r * PH}px`,
                    borderRadius: 2, boxShadow: '0 2px 6px rgba(0,0,0,0.6)',
                  }} />
              )
            })
          })}
        </AnimatePresence>
        <AnimatePresence>
          {flyingCards.map((fc) => (
            <motion.div key={fc.id}
              initial={{ left: fc.from.x - 18, top: fc.from.y - 24, opacity: 1, scale: 1, rotate: 0 }}
              animate={{ left: fc.to.x - 12, top: fc.to.y - 16, opacity: 0.15, scale: 0.4, rotate: 35 }}
              transition={{ duration: 0.6, ease: 'easeIn' }}
              className="absolute"
              style={{ filter: 'drop-shadow(0 4px 8px rgba(0,0,0,0.6))' }}>
              <MiniCard c={fc.card} w={36} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* ── kortos „pop" prie taikinio (burtai / efektai / atakos) ── */}
      <div className="fixed inset-0 z-[130] pointer-events-none">
        <AnimatePresence>
          {popCards.map((pp) => (
            <div key={'pop' + pp.id} className="absolute" style={{ left: pp.x, top: pp.y, transform: 'translateX(-50%)' }}>
              <motion.div initial={{ opacity: 0, scale: 0.5, y: 0 }} animate={{ opacity: [0, 1, 1, 0], scale: [0.5, 1, 1, 0.92], y: [0, -20, -28, -42] }} transition={{ duration: 1.2, ease: 'easeOut', times: [0, 0.25, 0.7, 1] }} className="flex flex-col items-center gap-1">
                {pp.tag && <span className="px-2 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap" style={{ background: 'rgba(8,6,12,0.92)', border: '1px solid ' + pp.color, color: pp.color, fontFamily: 'var(--rvn-font-display)' }}>{pp.tag}</span>}
                {pp.card ? <div style={{ outline: '2px solid ' + pp.color, borderRadius: 10, filter: 'drop-shadow(0 8px 18px rgba(0,0,0,0.7))' }}><MiniCard c={pp.card} w={touchS ? ms(66) : 84} /></div> : null}
              </motion.div>
            </div>
          ))}
        </AnimatePresence>
      </div>

      {/* ── Showcase: burtas/prakeiksmas/reakcija atskrenda į centrą ir užauga iki ~40% ekrano ── */}
      <div className="fixed inset-0 z-[132] pointer-events-none">
        <AnimatePresence>
          {showcases.map((sc) => {
            const cx = window.innerWidth / 2, cy = window.innerHeight * 0.46
            const w = Math.round(window.innerHeight * 0.4 * 0.75)   // korta ~40% ekrano aukščio
            const col = sc.kind === 'curse' ? '#a855f7' : sc.kind === 'reaction' ? '#fbbf24' : '#60a5fa'
            return (
              <div key={'sw' + sc.id} className="absolute" style={{ left: cx, top: cy, perspective: 900 }}>
                <motion.div
                  initial={{ x: sc.from.x - cx, y: sc.from.y - cy, scale: 0.16, opacity: 0, rotateY: sc.kind === 'reaction' ? 180 : 0 }}
                  animate={{ x: 0, y: 0, scale: 1, opacity: [0, 1, 1, 1, 0], rotateY: 0 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 2.4, times: [0, 0.1, 0.14, 0.93, 1], ease: 'easeOut' }}
                  className="absolute"
                  style={{ transform: 'translate(-50%, -50%)', marginLeft: -w / 2, marginTop: -Math.round(w * 4 / 3) / 2 }}>
                  <div style={{ outline: '3px solid ' + col, borderRadius: 14, boxShadow: `0 0 44px ${col}88, 0 18px 50px rgba(0,0,0,0.8)` }}>
                    {sc.card
                      ? <MiniCard c={sc.card} w={w} readable />
                      : <div className="flex items-center justify-center rounded-xl" style={{ width: w, height: Math.round(w * 4 / 3), background: 'linear-gradient(145deg, #1a1325, #0d0a14)', border: '1px solid ' + col, fontSize: 40 }}>{sc.kind === 'curse' ? '☠' : sc.kind === 'reaction' ? '⚡' : '✨'}</div>}
                  </div>
                </motion.div>
              </div>
            )
          })}
        </AnimatePresence>
      </div>

      {/* ── grąžinamos į ranką kortos (laukas → lėtai pakyla → greit į ranką) ── */}
      <div className="fixed inset-0 z-[129] pointer-events-none">
        <AnimatePresence>
          {flyingReturns.map((fc) => (
            <motion.div key={'ret' + fc.id}
              initial={{ left: fc.from.x - 20, top: fc.from.y - 26, opacity: 1, scale: 1, rotate: 0 }}
              animate={{ left: [fc.from.x - 20, fc.from.x - 20, fc.to.x - 16], top: [fc.from.y - 26, fc.from.y - 62, fc.to.y - 20], opacity: [1, 1, 0.2], scale: [1, 1.1, 0.5], rotate: [0, 0, fc.side === 'you' ? -10 : 10] }}
              transition={{ duration: 0.85, ease: 'easeIn', times: [0, 0.45, 1] }}
              className="absolute"
              style={{ filter: 'drop-shadow(0 6px 16px rgba(0,0,0,0.65))' }}>
              <MiniCard c={fc.card} w={44} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {/* ── reakcijos skrydis: iš rankos lanku, apsiverčia nugarėle, nusileidžia į reakcijų vietą ── */}
      <div className="fixed inset-0 z-[130] pointer-events-none">
        {flyingReactions.map((fr) => <ReactionFlyer key={'rea' + fr.id} {...fr} />)}
      </div>

      {/* ── skrendančios traukiamos kortos (kaladė → ranka) ── */}
      <div className="fixed inset-0 z-[129] pointer-events-none">
        <AnimatePresence>
          {flyingDraws.map((fc) => {
            const mx = (fc.from.x + fc.to.x) / 2, my = (fc.from.y + fc.to.y) / 2 - 26
            return (
            <motion.div key={'draw' + fc.id}
              initial={{ left: fc.from.x - 38, top: fc.from.y - 50, opacity: 0, scale: 0.4, rotate: fc.side === 'you' ? -16 : 16 }}
              animate={{ left: [fc.from.x - 38, mx - 38, fc.to.x - 38], top: [fc.from.y - 50, my - 50, fc.to.y - 50], opacity: [0, 1, 0.12], scale: [0.4, 1.05, 0.6], rotate: [fc.side === 'you' ? -16 : 16, fc.side === 'you' ? -4 : 4, 0] }}
              transition={{ duration: 0.95, ease: 'easeInOut', times: [0, 0.55, 1] }}
              className="absolute"
              style={{ filter: 'drop-shadow(0 0 14px rgba(240,180,41,0.5)) drop-shadow(0 8px 22px rgba(0,0,0,0.72))' }}>
              {fc.card
                ? <div style={{ outline: '1.5px solid rgba(240,180,41,0.55)', borderRadius: 10 }}><MiniCard c={fc.card} w={76} /></div>
                : <div className="relative rounded-md overflow-hidden" style={{ width: 68, height: 91, border: '1px solid rgba(240,180,41,0.5)', background: '#0d0a14', boxShadow: '0 0 12px rgba(240,180,41,0.35)' }}><PileBack kind="plain" owner={fc.side === 'you' ? 'me' : 'opp'} /></div>}
            </motion.div>
            )
          })}
        </AnimatePresence>
      </div>

      {/* ── ŽMK auto-traukimo miniatiūros PRIE TAIKINIO (mažos, švarios; vietoj didelių centre) ── */}
      <AnimatePresence>
        {zmkFlash && (() => {
          // Grupuojam pagal taikinio poziciją – kiekvienas ŽMK rodomas PRIE savo taikinio (AoE/multi → prie visų).
          const groups = new Map<string, { x: number; y: number; cards: { v: string; side: Side }[] }>()
          for (const p of zmkFlash.placed) {
            const key = Math.round(p.x / 18) + ':' + Math.round(p.y / 18)
            const g = groups.get(key) ?? { x: p.x, y: p.y, cards: [] }
            g.cards.push({ v: p.v, side: p.side })
            groups.set(key, g)
          }
          return (
            <motion.div key={zmkFlash.n} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[130] pointer-events-none">
              {Array.from(groups.values()).map((grp, gi) => (
                <div key={gi} className="absolute" style={{ left: grp.x, top: grp.y - 60, transform: 'translateX(-50%)' }}>
                  <div className="flex items-end justify-center gap-1">
                    {grp.cards.map((zc, idx) => {
                      const col = zc.v.startsWith('+') && zc.v !== '+0' ? '#4ade80' : zc.v.startsWith('-') ? '#f87171' : 'var(--gold)'
                      const sideCol = zc.side === 'you' ? '#4ade80' : '#f87171'
                      return (
                        <motion.div key={idx} initial={{ scale: 0.3, opacity: 0, y: 10, rotateY: 80 }} animate={{ scale: 1, opacity: 1, y: 0, rotateY: 0 }} exit={{ scale: 0.6, opacity: 0, y: -12 }}
                          transition={{ type: 'spring', stiffness: 300, damping: 18, delay: idx * 0.07 }}
                          className="flex flex-col items-center gap-0.5" style={{ transformStyle: 'preserve-3d' }}>
                          {zmkImg(game, zc.v) ? (
                            <div className="rounded-md overflow-hidden" style={{ width: 36, aspectRatio: '2.5 / 3.5', border: '2px solid ' + sideCol, boxShadow: '0 0 11px ' + sideCol + '99' }}>
                              <img src={zmkImg(game, zc.v)!} alt={`ŽMK ${zc.v}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} draggable={false} />
                            </div>
                          ) : null}
                          <span className="px-1.5 rounded font-black text-[11px]"
                            style={{ background: 'rgba(8,6,12,0.92)', border: '1px solid ' + col, color: col, fontFamily: 'var(--rvn-font-display)' }}>
                            {zc.v.replace('x', '×')}
                          </span>
                        </motion.div>
                      )
                    })}
                  </div>
                </div>
              ))}
            </motion.div>
          )
        })()}
      </AnimatePresence>

      {/* ── ŽMK ×2 / ×0 prezentacija + specialus permaišymas (fazė 7) ── */}
      {zmkSpecial && (
        <ZmkSpecial key={'zs' + zmkSpecial.id} kind={zmkSpecial.kind} side={zmkSpecial.side}
          onDone={() => setZmkSpecial(null)} />
      )}
      {zmkReshuffle && (
        <ZmkReshuffleFlash key={'zr' + zmkReshuffle.id} side={zmkReshuffle.side}
          onDone={() => setZmkReshuffle(null)} />
      )}

      {/* ── ŽMK pranašumas / nepalankumas: 2 kortos, nepanaudota subyra ── */}
      <AnimatePresence>
        {zmkRoll && (
          <motion.div key={'roll' + zmkRoll.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[131] flex items-center justify-center pointer-events-none">
            <ZmkRoll roll={zmkRoll} game={game} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── iškvietimo pasirinkimas (summonChoose) ── */}
      <AnimatePresence>
        {game?.pendingReturn && game.pendingReturn.side === 'you' && renderPickScene({
          key: 'return', z: 170,
          title: '🌍 Lauko efektas',
          text: t('battle.game.pickReturnUnit'),
          items: [
            ...P(game, 'ai').units.filter((x): x is NonNullable<typeof x> => !!x).map((u) => ({ key: u.uid, card: u.card, sub: { text: t('battle.game.sideEnemy'), color: '#fca5a5' } })),
            ...P(game, 'you').units.filter((x): x is NonNullable<typeof x> => !!x).map((u) => ({ key: u.uid, card: u.card, sub: { text: t('battle.game.sideYours'), color: '#86efac' } })),
          ],
          mode: 'choose',
          onTap: (k) => { playSuccess(); doAction({ t: 'resolveReturn', uid: k }) },
        })}

        {coinToss && (
          <motion.div key="cointoss" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            data-tut-zoomroot="scene"
            className="fixed inset-0 z-[150] flex flex-col items-center justify-center gap-6"
            style={{ background: 'rgba(6,5,10,0.6)', backdropFilter: 'blur(7px) grayscale(1)', WebkitBackdropFilter: 'blur(7px) grayscale(1)' }}>
            <p className="text-base font-bold" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--gold)', letterSpacing: '0.1em', textShadow: '0 2px 8px rgba(0,0,0,0.9)' }}>{t('battle.game.coinTossTitle')}</p>
            <div data-tut="coin" style={{ perspective: 900 }}>
              <div style={{ animation: coinToss.spun ? `rvn-coin-arc ${COIN_TOSS.spinMs}ms cubic-bezier(0.3,0.6,0.35,1)` : undefined }}>
                <div style={{
                  width: COIN_TOSS.sizePx, height: COIN_TOSS.sizePx, position: 'relative', transformStyle: 'preserve-3d',
                  transform: coinToss.spun ? `rotateX(${COIN_TOSS.spins * 360 + (coinToss.first === 'ai' ? 180 : 0)}deg)` : 'rotateX(0deg)',
                  transition: coinToss.spun ? `transform ${COIN_TOSS.spinMs}ms cubic-bezier(0.18,0.8,0.25,1)` : undefined,
                }}>
                  {/* ŽALIA pusė – tu pradedi (priekis) */}
                  <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', borderRadius: '50%', overflow: 'hidden', boxShadow: '0 0 26px rgba(74,222,128,0.4), inset 0 0 18px rgba(0,0,0,0.5)' }}>
                    {coinImgOk.g ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src="/ravenof-ui/combat/coin/coin-green.png" alt="" draggable={false} onError={() => setCoinImgOk((o) => ({ ...o, g: false }))} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-4xl" style={{ background: 'radial-gradient(circle at 35% 30%, #6ee7a0, #15803d 70%, #052e16)', border: '3px solid rgba(240,180,41,0.5)', borderRadius: '50%' }}>⚔</div>
                    )}
                  </div>
                  {/* RAUDONA pusė – priešininkas pradeda (nugarėlė) */}
                  <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden', transform: 'rotateX(180deg)', borderRadius: '50%', overflow: 'hidden', boxShadow: '0 0 26px rgba(239,68,68,0.4), inset 0 0 18px rgba(0,0,0,0.5)' }}>
                    {coinImgOk.r ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src="/ravenof-ui/combat/coin/coin-red.png" alt="" draggable={false} onError={() => setCoinImgOk((o) => ({ ...o, r: false }))} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-4xl" style={{ background: 'radial-gradient(circle at 35% 30%, #fca5a5, #b91c1c 70%, #450a0a)', border: '3px solid rgba(240,180,41,0.5)', borderRadius: '50%' }}>☠</div>
                    )}
                  </div>
                </div>
              </div>
              {/* šešėlis po moneta */}
              <div style={{ width: COIN_TOSS.sizePx * 0.7, height: 12, margin: '14px auto 0', borderRadius: '50%', background: 'radial-gradient(ellipse, rgba(0,0,0,0.55), transparent 70%)' }} />
            </div>
            <div style={{ minHeight: 34 }}>
              {coinToss.phase === 'result' && (
                <motion.p initial={{ opacity: 0, scale: 0.8, y: 8 }} animate={{ opacity: 1, scale: 1, y: 0 }}
                  className="text-lg font-extrabold uppercase"
                  style={{ fontFamily: 'var(--rvn-font-display)', letterSpacing: '0.12em',
                    color: coinToss.first === 'you' ? '#86efac' : '#fca5a5',
                    textShadow: coinToss.first === 'you' ? '0 0 18px rgba(74,222,128,0.6)' : '0 0 18px rgba(239,68,68,0.6)' }}>
                  {coinToss.first === 'you' ? t('battle.game.coinYouFirst') : t('battle.game.coinOppFirst')}
                </motion.p>
              )}
            </div>
            <style>{`@keyframes rvn-coin-arc { 0% { transform: translateY(0) } 30% { transform: translateY(-72px) } 62% { transform: translateY(4px) } 78% { transform: translateY(-14px) } 90% { transform: translateY(2px) } 100% { transform: translateY(0) } }`}</style>
          </motion.div>
        )}

        {/* PvP: savo mulligan jau atliktas — laukiam priešininko sprendimo */}
        {!coinToss && game?.pendingMulligan && !game.pendingMulligan.you && !game.winner && (
          <div className="fixed inset-0 z-[138] flex flex-col items-center justify-center gap-3" style={{ background: 'rgba(4,3,8,0.88)', backdropFilter: 'blur(4px)' }}>
            <span className="rvn-opp-dots" aria-hidden style={{ display: 'inline-flex', gap: 6, fontSize: 14, color: 'var(--gold)' }}><span>●</span><span>●</span><span>●</span></span>
            <p style={{ font: '700 14px var(--rvn-font-display)', letterSpacing: 1.5, color: 'var(--gold)', textTransform: 'uppercase' }}>{t('battle.game.mulliganWaiting')}</p>
          </div>
        )}
        {!coinToss && game?.pendingMulligan?.you && renderPickScene({
          key: 'mulligan',
          title: t('battle.game.mulliganTitle'),
          text: t('battle.game.mulliganText'),
          items: game.you.hand.map((c) => ({ key: c.uid, card: c })),
          mode: 'discard',
          picked: mullSel,
          onToggle: (k) => setMullSel((q) => q.includes(k) ? q.filter((x) => x !== k) : [...q, k]),
          confirm: {
            label: mullSel.length > 0 ? t('battle.game.mulliganSwap', { n: mullSel.length }) : t('battle.game.mulliganKeep'),
            onClick: () => { playSuccess(); const sel = mullSel; setMullSel([]); doAction({ t: 'mulligan', actor: 'you', uids: sel }) },
          },
        })}

        {game && !game.winner && (
          game.pendingSummon?.caster === 'ai' || game.pendingCopy?.caster === 'ai' || game.pendingPeek?.caster === 'ai'
          || game.pendingArrange?.caster === 'ai' || game.pendingReveal?.caster === 'ai'
          || (!!game.pendingChoice && (game.pendingChoice.chooser ?? game.pendingChoice.caster) === 'ai')
        ) && (
          <div className="fixed left-1/2 -translate-x-1/2 top-3 z-[130] px-4 py-2 rounded-full text-sm font-bold pointer-events-none"
            style={{ background: 'rgba(20,14,30,0.94)', border: '1px solid rgba(240,180,41,0.55)', color: 'var(--gold)', boxShadow: '0 6px 18px rgba(0,0,0,0.7)' }}>
            {t('battle.game.oppChoosing')}
          </div>
        )}

        {game?.pendingSummon && game.pendingSummon.caster === 'you' && renderPickScene({
          key: 'summon',
          title: t('battle.game.summonPickTitle'),
          text: t('battle.game.summonPickMark', { choose: game.pendingSummon.choose, picked: summonSel.length }),
          items: game.pendingSummon.options.map((o) => ({
            key: o.card.uid, card: o.card,
            sub: { text: o.zone === 'hand' ? t('battle.game.zoneHand') : o.zone === 'deck' ? t('battle.game.zoneDeck') : o.side === 'ai' ? `${t('battle.game.zoneGrave')} (${t('battle.game.sideEnemy')})` : t('battle.game.zoneGrave'), color: o.side === 'ai' ? '#fca5a5' : '#c9b98a' },
          })),
          mode: 'choose',
          picked: summonSel,
          maxPick: game.pendingSummon.choose,
          onToggle: (k) => setSummonSel((q) => q.includes(k) ? q.filter((x) => x !== k) : (q.length >= game!.pendingSummon!.choose ? q : [...q, k])),
          confirm: {
            label: t('battle.game.summonPickBtn'),
            disabled: summonSel.length !== game.pendingSummon.choose,
            onClick: () => { playSuccess(); const sel = summonSel; setSummonSel([]); doAction({ t: 'resolveSummon', uids: sel }) },
          },
        })}

        {game?.pendingCopy && game.pendingCopy.caster === 'you' && renderPickScene({
          key: 'copy',
          title: game.pendingCopy.mode === 'lastwish' ? t('battle.game.glwTitle') : game.pendingCopy.mode === 'cast' ? t('battle.game.castFxTitle') : t('battle.game.copyTitle'),
          text: game.pendingCopy.mode === 'lastwish' ? t('battle.game.glwText') : game.pendingCopy.mode === 'cast' ? t('battle.game.castFxText') : t('battle.game.copyText'),
          items: game.pendingCopy.options.map((o) => ({
            key: o.card.uid, card: o.card,
            sub: { text: o.side === 'you' ? t('battle.game.sideYours') : t('battle.game.sideEnemy'), color: o.side === 'you' ? '#86efac' : '#fca5a5' },
          })),
          mode: 'choose',
          onTap: (k) => { playSuccess(); doAction({ t: 'resolveCopy', uid: k }) },
        })}

        {game?.pendingChoice && ((game.pendingChoice.chooser ?? game.pendingChoice.caster) === 'you') && game.pendingChoice.kind === 'tutorHand' && game.pendingChoice.cards && renderPickScene({
          key: 'choice', z: 134,
          title: t(game.pendingChoice.title, game.pendingChoice.titleParams),
          items: game.pendingChoice.cards.map((c, i2) => ({ key: i2 + ':' + c.uid, card: c })),
          mode: 'choose',
          onTap: (k) => { playSuccess(); doAction({ t: 'resolveChoice', index: parseInt(k, 10) }) },
        })}
        {game?.pendingChoice && ((game.pendingChoice.chooser ?? game.pendingChoice.caster) === 'you') && !(game.pendingChoice.kind === 'tutorHand' && game.pendingChoice.cards) && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[134] flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.72)' }}>
            <motion.div initial={{ scale: 0.92, y: 10 }} animate={{ scale: 1, y: 0 }}
              className="combat-plate p-4 w-[min(600px,94vw)] max-h-[86vh] overflow-y-auto text-center">
              <p className="text-sm font-bold mb-3" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--gold)' }}>{game.pendingChoice.title}</p>
              <div className="flex flex-col gap-2.5 items-center">
                {game.pendingChoice.options.map((opt, i2) => (
                  <button key={'opt-' + i2} onClick={() => { playSuccess(); doAction({ t: 'resolveChoice', index: i2 }) }}
                    className="ravenof-press" style={ASSET_BTN()}>
                    <span className="block" style={{ whiteSpace: 'nowrap' }}>{opt.label}</span>
                    {opt.sub ? <span className="block" style={{ font: '400 10px var(--rvn-font-body)', letterSpacing: 0.4, textTransform: 'none', color: '#d8cdb4', marginTop: 2, maxWidth: 320, whiteSpace: 'normal' }}>{opt.sub}</span> : null}
                  </button>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── čempiono aukojimas (934) ── */}
      {select?.kind === 'sacrifice' && game && (() => {
        const ch = tributeCardRef.current?.uid === select.cardUid ? tributeCardRef.current : game.you.hand.find((c) => c.uid === select.cardUid)
        if (!ch) return null
        tributeCardRef.current = ch
        return (
          <ChampionTribute key={ch.uid} champion={ch} origin={select.origin} presetUnit={select.unit} handAllowed={select.handAllowed}
            hand={game.you.hand.filter((c) => c.uid !== ch.uid)}
            units={game.you.units.filter((u): u is BoardUnit => !!u && !u.isChampion).map((u) => ({ uid: u.uid, card: u.card }))}
            renderCard={(c, w) => <MiniCard c={c} w={w} />}
            labels={{ pickBoth: t('battle.game.tributePickBoth'), pickHand: t('battle.game.tributePickHand'), pickUnit: t('battle.game.tributePickUnit'), oneMore: t('battle.game.tributeOneMore'), charging: t('battle.game.tributeCharging'), slot: t('battle.game.tributeSlot'), unitWorth: t('battle.game.tributeUnitWorth'), cancel: t('battle.game.tributeCancel') }}
            onInspect={openInspectHeld}
            onState={onTributeState}
            onDone={(p: TributePick) => {
              tributeBurnAtRef.current = Date.now()
              doAction({ t: 'play', actor: 'you', uid: ch.uid, ...(p.unitUid ? { sacrificeUid: p.unitUid } : { tributeHandUids: p.handUids }) })
            }}
            onClose={() => { tributeCardRef.current = null; setSelect((s) => (s?.kind === 'sacrifice' ? null : s)); if (hMobile || desktopLayout) setHandExpanded(hMobile ? handPrefRef.current : false) }} />
        )
      })()}

      {/* ── drag & drop vaizdas: korta seka pirštą / taikymo rodyklė ── */}
      {drag && dragMovedRef.current && typeof document !== 'undefined' && createPortal(
        drag.mode === 'arrow' ? (
          <svg className="rvn-drag-arrow fixed inset-0 z-[210] pointer-events-none" width="100%" height="100%">
            <defs>
              <marker id="rvn-arrow" markerWidth="10" markerHeight="10" refX="5" refY="3" orient="auto">
                <path d="M0,0 L6,3 L0,6 Z" fill="#f0b429" />
              </marker>
            </defs>
            <line ref={dragLineRef} x1={drag.origin.x} y1={drag.origin.y} x2={(dragRef.current ?? drag).x} y2={(dragRef.current ?? drag).y}
              stroke="#f0b429" strokeWidth="4" strokeDasharray="3 9" strokeLinecap="round" markerEnd="url(#rvn-arrow)" opacity="0.95" />
            <image ref={dragCrossRef} href="/ravenof-ui/combat/targeting/icon-targeting.png" x={(dragRef.current ?? drag).x - 22} y={(dragRef.current ?? drag).y - 22} width="44" height="44" />
            <g ref={dragBanRef} className="rvn-drag-ban" fill="none"><circle cx="24" cy="24" r="17" stroke="#1a0508" strokeWidth="9" /><path d="M12 12 36 36" stroke="#1a0508" strokeWidth="10" /><circle cx="24" cy="24" r="17" stroke="#ff4d4d" strokeWidth="5" /><path d="M12 12 36 36" stroke="#ff4d4d" strokeWidth="5.5" /></g>
          </svg>
        ) : (
          <div ref={dragGhostRef} className="fixed z-[210] pointer-events-none rvn-drag-pickup" style={{ left: 0, top: 0, willChange: 'transform', transform: `translate3d(${(dragRef.current ?? drag).x}px, ${(dragRef.current ?? drag).y}px, 0) translate(-50%, -50%) rotate(-4deg)` }}>
            <div style={{ filter: 'drop-shadow(0 10px 20px rgba(0,0,0,0.65))' }}>
              <MiniCard c={drag.card} w={touchS ? ms(96) : desktopLayout ? Math.round((deskSizes?.handW ?? 120) * 1.05) : 120} />
            </div>
          </div>
        ),
        document.body)}

      {/* ── išskleista ranka: scroll-snap karuselė (didelės skaitomos kortos), tempk AUKŠTYN = žaidi ── */}
      {/* (senas handExpanded bottom-sheet overlay pašalintas – ranka dabar skleidžiasi inline) */}

      {/* ── paskutinės 20s: didelis raudonas laikrodis (PvP) — izoliuotas ── */}
      {(vsRemote || ranked || !!turnSeconds) && !game?.winner && <TurnTimer deadline={turnDeadline} variant="big" />}

      {/* ── varžovas atsijungė: 30s grace ── */}
      {oppMissingLeft !== null && !game?.winner && (
        <div className="fixed inset-x-0 top-12 z-[124] flex justify-center pointer-events-none px-4">
          <div className="px-4 py-2 rounded-xl text-center" style={{ background: 'rgba(90,15,15,0.93)', border: '1px solid rgba(239,68,68,0.6)' }}>
            <p className="text-sm font-bold" style={{ color: '#fca5a5', fontFamily: 'var(--rvn-font-display)' }}>{t('battle.game.opponentDisconnected')}</p>
            <p className="text-xs" style={{ color: 'var(--text-secondary)' }}>Laukiama prisijungimo: {oppMissingLeft}s</p>
          </div>
        </div>
      )}

      {/* ── ėjimo pasikeitimo pranešimas (kieno eilė) ── */}
      <AnimatePresence>
        {turnBanner && (
          <motion.div initial={{ opacity: 0, scale: 0.85 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[129] flex items-center justify-center pointer-events-none">
            <div className="combat-turn-announcement text-center" data-turn={turnBanner.you ? 'you' : 'enemy'}>
              <p className="text-2xl font-bold" style={{ fontFamily: 'var(--rvn-font-display)', color: turnBanner.you ? '#e8c84a' : '#e0707c', textShadow: '0 2px 6px rgba(0,0,0,0.9)' }}>{turnBanner.name}</p>
              <p className="text-sm tracking-wide mt-0.5" style={{ color: '#d7c7aa', textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}>{t('battle.game.turnLabel')}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Kovos šūksnio / čempiono gebėjimo taikinio užuomina + atšaukimas (928) ── */}
      {(select?.kind === 'battlecry' || select?.kind === 'champ') && (
        // 939: pats blokas paspaudimų negaudo, o telefone stovi juostoje tarp eilių – anksčiau uždengdavo savus padarus
        <div className={'fixed left-1/2 z-[121] flex items-center gap-2 pointer-events-none ' + (desktopLayout ? '-translate-x-1/2 bottom-24' : '-translate-x-1/2 -translate-y-1/2')}
          style={desktopLayout ? undefined : { top: '56%' }}>
          <div className="combat-target-panel flex items-center gap-2 text-sm font-bold pointer-events-none"
            style={{ color: '#e8c84a', fontFamily: 'var(--rvn-font-display)', textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="combat-target-icon" src="/ravenof-ui/combat/targeting/icon-targeting.png" alt="" aria-hidden />
            <span>{select.kind === 'champ' && (select.need ?? 1) > 1
              ? t('battle.game.targets', { picked: select.picked?.length ?? 0, need: select.need ?? 1 })
              : champPickSide ? t(champPickSide === 'own' ? 'battle.game.pickOwnUnit' : 'battle.game.pickEnemyUnit') : t('battle.game.pickTarget')}</span>
          </div>
          <button onClick={() => { playUiClick(); setSelect(null) }} className="combat-target-cancel pointer-events-auto" aria-label={t('common.cancel')}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ravenof-ui/combat/targeting/icon-cancel.png" alt="" aria-hidden style={{ width: 24, height: 24, objectFit: 'contain' }} />
          </button>
        </div>
      )}

      {/* ── kelių taikinių parinkimo indikatorius (1/N) ── */}
      {(select?.kind === 'spell' || select?.kind === 'spellMulti' || select?.kind === 'lastwish') && (
        // 939: telefone – ta pati juosta tarp eilių, blokas paspaudimų negaudo (tik mygtukai)
        <div className={'fixed left-1/2 -translate-x-1/2 z-[121] flex items-center gap-2 pointer-events-none ' + (desktopLayout ? 'bottom-24' : '-translate-y-1/2')} style={desktopLayout ? undefined : { top: '56%' }}>
          <div className="combat-target-panel flex items-center gap-2 text-sm font-bold pointer-events-none"
            style={{ color: '#e8c84a', fontFamily: 'var(--rvn-font-display)', textShadow: '0 1px 4px rgba(0,0,0,0.9)' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="combat-target-icon" src="/ravenof-ui/combat/targeting/icon-targeting.png" alt="" aria-hidden />
            <span>{select.kind === 'lastwish'
              ? t(game?.pendingLastwish?.names?.[0]?.turn ? 'battle.game.effectTargets' : 'battle.game.lastwishTargets', { card: game?.pendingLastwish?.names?.[0]?.card ?? game?.pendingLastwish?.cardName ?? '', picked: select.picked.length, need: select.need })
              : select.kind === 'spellMulti' ? t('battle.game.targets', { picked: select.picked.length, need: select.need })
              : (select.picked ? t('battle.game.targetPicked') : t('battle.game.pickTarget'))}</span>
          </div>
          <button onClick={confirmSpellTargets} disabled={!canConfirmTargets}
            className="combat-target-ok text-sm font-extrabold pointer-events-auto"
            style={{ color: canConfirmTargets ? '#e8c84a' : '#8d8878', fontFamily: 'var(--rvn-font-display)', textShadow: '0 1px 4px rgba(0,0,0,0.9)', cursor: canConfirmTargets ? 'pointer' : 'not-allowed' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ravenof-ui/combat/targeting/icon-checkmark.png" alt="" aria-hidden style={{ width: 24, height: 24, objectFit: 'contain' }} />
            {t('battle.game.confirmOk')}
          </button>
          <button onClick={() => { playUiClick(); if (select?.kind === 'lastwish') doAction({ t: 'resolveLastwish', targets: [] }); setSelect(null) }}
            className="combat-target-cancel pointer-events-auto" aria-label={t('common.cancel')}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/ravenof-ui/combat/targeting/icon-cancel.png" alt="" aria-hidden style={{ width: 24, height: 24, objectFit: 'contain' }} />
          </button>
        </div>
      )}

      {/* ── taikymo etiketė prie kursoriaus (desktop) ── */}
      {cursorPos && selectLabel && !isTouch && createPortal(
        <div className="fixed z-[205] pointer-events-none px-2 py-1 rounded-md text-[11px] font-bold"
          style={{ left: cursorPos.x + 18, top: cursorPos.y + 18, background: 'rgba(13,10,20,0.95)', border: '1px solid rgba(240,180,41,0.6)', color: 'var(--gold)' }}>
          {selectLabel}
        </div>, document.body)}

      {/* ── mill pop-up: kortos -> kapinynas ── */}
      <AnimatePresence>
        {millShow && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[136] flex items-center justify-center p-4 pointer-events-none">
            <div className="rounded-2xl p-4 text-center pointer-events-auto" style={{ background: 'rgba(13,10,20,0.95)', border: '1px solid rgba(240,180,41,0.5)' }}>
              <p className="text-sm font-bold mb-2" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--gold)' }}>
                {millShow.side === 'you' ? t('battle.game.millYou', { count: millShow.cards.length }) : t('battle.game.millAi', { count: millShow.cards.length })}
              </p>
              <div className="flex flex-wrap gap-2 justify-center max-w-[80vw]">
                {millShow.cards.map((c, i) => (
                  <motion.div key={c.uid + '-mill-' + i} initial={{ y: -10, opacity: 0 }} animate={{ y: 24, opacity: [0, 1, 1, 0.3] }} transition={{ duration: 1.8, delay: i * 0.12 }}>
                    <MiniCard c={c} w={touchS ? ms(54) : 66} />
                  </motion.div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── kaladės viršaus peržiūra (tik skaitymui) ── */}
      <AnimatePresence>
        {game?.pendingReveal && (game.pendingReveal.caster ?? 'you') === 'you' && renderPickScene({
          key: 'reveal',
          title: ltext(game.pendingReveal.title, game.pendingReveal.titleParams, t),
          text: t(game.pendingReveal.title === 'battleLog.revealTitleHand' ? 'battle.game.handRevealText' : 'battle.game.deckTopText'),
          items: game.pendingReveal.cards.map((c, i2) => ({
            key: c.uid + '-rv-' + i2, card: c,
            badge: game.pendingReveal!.title === 'battleLog.revealTitleHand' ? undefined : <span className="absolute -top-1.5 -left-1.5 z-10 text-[10px] px-1.5 rounded-full font-bold" style={{ background: 'var(--gold)', color: '#0a0a0f' }}>{i2 + 1}</span>,
          })),
          mode: 'view',
          confirm: { label: t('battle.game.great'), onClick: () => doAction({ t: 'clearReveal' }) },
        })}
      </AnimatePresence>

      {/* ── peržiūrėk N → pasirink K išmesti (peekDiscard) ── */}
      <AnimatePresence>
        {/* Priešo kaladės viršaus pertvarkymas: rikiavimas rodyklėmis (patikimiau
            liečiamame ekrane nei tempimas). [0] – korta, kurią priešas trauks pirmą. */}
        {game?.pendingArrange && game.pendingArrange.caster === 'you' && (() => {
          const cards = game.pendingArrange.cards
          const order = arrangeOrder.length === cards.length ? arrangeOrder : cards.map((c) => c.uid)
          const move = (idx: number, dir: -1 | 1) => {
            const j = idx + dir
            if (j < 0 || j >= order.length) return
            const next = [...order]
            const tmp = next[idx]; next[idx] = next[j]; next[j] = tmp
            playUiClick(); setArrangeOrder(next)
          }
          return (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="fixed inset-0 z-[133] flex items-center justify-center p-4"
              style={{ background: 'rgba(0,0,0,0.7)' }}>
              <motion.div initial={{ scale: 0.92, y: 10 }} animate={{ scale: 1, y: 0 }}
                className="combat-plate p-4 w-[min(620px,94vw)] max-h-[86vh] overflow-y-auto text-center">
                <p className="text-sm font-bold mb-1" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--gold)' }}>
                  {t(game.pendingArrange!.victim === 'you' ? 'battle.game.arrangeTitleOwn' : 'battle.game.arrangeTitle')}
                </p>
                <p className="text-xs mb-3" style={{ color: 'var(--text-secondary)' }}>
                  {t(game.pendingArrange!.victim === 'you' ? 'battle.game.arrangeHintOwn' : 'battle.game.arrangeHint', { count: cards.length })}
                </p>
                <div className="flex flex-wrap gap-3 justify-center mb-4">
                  {order.map((uid, idx) => {
                    const c = cards.find((x) => x.uid === uid)
                    if (!c) return null
                    return (
                      <div key={uid} className="flex flex-col items-center gap-1">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                          style={{ background: idx === 0 ? 'rgba(240,180,41,0.25)' : 'rgba(255,255,255,0.08)', color: idx === 0 ? 'var(--gold)' : 'var(--text-muted)' }}>
                          {idx + 1}
                        </span>
                        <MiniCard c={c} w={touchS ? ms(64) : 78} />
                        <div className="flex gap-1">
                          <button onClick={() => move(idx, -1)} disabled={idx === 0}
                            aria-label={t('battle.game.arrangeUp')}
                            className="rounded disabled:opacity-30"
                            style={{ width: 44, height: 44, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: 'var(--text-primary)' }}>‹</button>
                          <button onClick={() => move(idx, 1)} disabled={idx === order.length - 1}
                            aria-label={t('battle.game.arrangeDown')}
                            className="rounded disabled:opacity-30"
                            style={{ width: 44, height: 44, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.14)', color: 'var(--text-primary)' }}>›</button>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <button
                  onClick={() => { playSuccess(); const o = order; setArrangeOrder([]); doAction({ t: 'resolveArrange', uids: o }) }}
                  className="px-5 py-2 rounded-xl text-sm font-bold transition-all"
                  style={{ background: 'rgba(240,180,41,0.22)', border: '1px solid rgba(240,180,41,0.5)', color: 'var(--gold)', fontFamily: 'var(--rvn-font-display)' }}>
                  {t('battle.game.arrangeBtn')}
                </button>
              </motion.div>
            </motion.div>
          )
        })()}

        {game?.pendingPeek && game.pendingPeek.caster === 'you' && renderPickScene({
          key: 'peek',
          title: t(game.pendingPeek.toDeck ? 'battle.game.toDeckTitle' : 'battle.game.peekTitle'),
          text: t(game.pendingPeek.toDeck ? 'battle.game.toDeckMark' : 'battle.game.peekMark', { choose: game.pendingPeek.choose, picked: peekSel.length }),
          items: game.pendingPeek.cards.map((c) => ({ key: c.uid, card: c })),
          mode: 'discard',
          picked: peekSel,
          maxPick: game.pendingPeek.choose,
          onToggle: (k) => setPeekSel((q) => q.includes(k) ? q.filter((x) => x !== k) : (q.length >= game!.pendingPeek!.choose ? q : [...q, k])),
          confirm: {
            label: t(game.pendingPeek.toDeck ? 'battle.game.toDeckBtn' : 'battle.game.peekBtn'),
            disabled: peekSel.length !== game.pendingPeek.choose,
            onClick: () => { playSuccess(); const sel = peekSel; setPeekSel([]); doAction({ t: 'resolvePeek', uids: sel }) },
          },
        })}
      </AnimatePresence>

      {/* ── kapinyno (ar kitos pilės) peržiūra – hover (PC) / palaikius pirštą (mobile) ── */}
      <AnimatePresence>
        {pileView && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[132] flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.62)' }}
            onClick={() => setPileView(null)}>
            <motion.div initial={{ scale: 0.92, y: 10 }} animate={{ scale: 1, y: 0 }} onClick={(e) => e.stopPropagation()}
              className="combat-plate p-4 w-[min(460px,93vw)] max-h-[82vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--gold)', fontFamily: 'var(--rvn-font-display)' }}>
                  {pileView.title} ({pileView.cards.length})
                </p>
                <button onClick={() => setPileView(null)} className="text-sm px-2" style={{ color: 'var(--text-muted)' }}>✕</button>
              </div>
              {pileView.cards.length === 0 ? (
                <p className="text-xs text-center py-6" style={{ color: 'var(--text-muted)' }}>{t('battle.game.empty')}</p>
              ) : (
                <div className="flex flex-wrap gap-2 justify-center">
                  {pileView.cards.map((c, i) => (
                    <button key={c.uid + '-pv-' + i} onClick={() => { playCardFlip(); setInspect(c) }} title={c.name} className="transition-transform hover:scale-105">
                      <MiniCard c={c} w={touchS ? ms(58) : 66} />
                    </button>
                  ))}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── ŽMK 'draw' režimo modalas: žaidėjas pats atverčia kortą ── */}
      <AnimatePresence>
        {zmkPending.length > 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[129] flex items-center justify-center"
            style={{ background: 'rgba(0,0,0,0.6)' }}>
            <motion.div initial={{ scale: 0.7, y: 12 }} animate={{ scale: 1, y: 0 }}
              className="combat-plate p-5 text-center w-[min(300px,86vw)]">
              <p className="text-xs font-bold mb-3" style={{ fontFamily: 'var(--rvn-font-display)', color: 'var(--gold)' }}>
                {t('battle.game.zmkDrawTitle', { side: zmkPending[0].side === 'you' ? t('battle.game.zmkSideYou') : t('battle.game.zmkSideAi') })}
              </p>
              {!zmkPending[0].revealed ? (
                <button
                  onClick={() => { playBattleSound('zmkFlip'); setZmkPending((q) => [{ ...q[0], revealed: true }, ...q.slice(1)]) }}
                  className="mx-auto block rounded-xl transition-transform hover:scale-105 active:scale-95"
                  style={{ width: 90, height: 120, background: 'linear-gradient(145deg, #1a1325, #0d0a14)', border: '2px solid rgba(240,180,41,0.4)' }}>
                  <span className="text-3xl opacity-40">🐦‍⬛</span>
                  <p className="text-[9px] mt-1" style={{ color: 'var(--text-muted)' }}>Spausk atversti</p>
                </button>
              ) : (
                <motion.div initial={{ rotateY: 90, opacity: 0.3 }} animate={{ rotateY: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 240, damping: 18 }} className="space-y-2" style={{ transformStyle: 'preserve-3d' }}>
                  {zmkImg(game, zmkPending[0].v) ? (
                    <div className="mx-auto rounded-xl overflow-hidden" style={{ width: 100, aspectRatio: '2.5 / 3.5', border: '2px solid var(--gold)', boxShadow: '0 0 20px rgba(240,180,41,0.45)' }}>
                      <img src={zmkImg(game, zmkPending[0].v)!} alt={`ŽMK ${zmkPending[0].v}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} draggable={false} />
                    </div>
                  ) : (
                    <div className="mx-auto rounded-xl flex flex-col items-center justify-center"
                      style={{ width: 100, height: 140, background: 'rgba(240,180,41,0.08)', border: '2px solid var(--gold)' }}>
                      <span className="text-2xl font-black" style={{ color: 'var(--gold)', fontFamily: 'var(--rvn-font-display)' }}>
                        {zmkPending[0].v.replace('x', '×')}
                      </span>
                    </div>
                  )}
                  <p className="text-xs font-black" style={{ color: 'var(--gold)', fontFamily: 'var(--rvn-font-display)' }}>
                    {zmkPending[0].v.replace('x', '×')}<span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}> · {game?.zmkDefs[zmkPending[0].v]?.name ?? ''}</span>
                  </p>
                  <button onClick={() => { playUiClick(); setZmkPending((q) => q.slice(1)) }}
                    className="px-4 py-1.5 rounded-lg text-xs font-bold"
                    style={{ background: 'rgba(240,180,41,0.2)', border: '1px solid rgba(240,180,41,0.5)', color: 'var(--gold)' }}>
                    Toliau
                  </button>
                </motion.div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Monetos metimo animacija (žalia/raudona pusė) ── */}
      <AnimatePresence>
        {coinAnim && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[132] flex items-center justify-center pointer-events-none p-4">
            <motion.div initial={{ scale: 0.4, opacity: 0, y: -30 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.7, opacity: 0 }}
              transition={{ type: 'spring', damping: 14 }} className="flex flex-col items-center gap-3">
              {/* Tikra dvipusė moneta: verčiasi (rotateX) ir nutupia ant rezultato pusės. */}
              <div style={{ perspective: 700, width: 100, height: 100 }}>
                <motion.div
                  initial={{ rotateX: 0 }}
                  animate={{ rotateX: 360 * 4 + (coinAnim.coin === 'red' ? 180 : 0) }}
                  transition={{ duration: 1.05, ease: [0.15, 0.6, 0.25, 1] }}
                  style={{ width: 100, height: 100, position: 'relative', transformStyle: 'preserve-3d' }}>
                  {/* ŽALIA pusė (priekis) — asset file-first, fallback sintezuotas */}
                  <div style={{
                    position: 'absolute', inset: 0, borderRadius: '50%', backfaceVisibility: 'hidden', overflow: 'hidden',
                    boxShadow: '0 12px 40px rgba(0,0,0,0.6), 0 0 28px rgba(34,197,94,0.6)',
                  }}>
                    {coinImgOk.g ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src="/ravenof-ui/combat/coin/coin-green.png" alt="" draggable={false} onError={() => setCoinImgOk((o) => ({ ...o, g: false }))} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center" style={{ background: 'radial-gradient(circle at 35% 30%, #6ee7a8, #16a34a 70%, #0f7a36)', border: '4px solid #bbf7d0', borderRadius: '50%', fontSize: 46, color: '#fff' }}>✔</div>
                    )}
                  </div>
                  {/* RAUDONA pusė (kita) */}
                  <div style={{
                    position: 'absolute', inset: 0, borderRadius: '50%', backfaceVisibility: 'hidden', transform: 'rotateX(180deg)', overflow: 'hidden',
                    boxShadow: '0 12px 40px rgba(0,0,0,0.6), 0 0 28px rgba(220,38,38,0.6)',
                  }}>
                    {coinImgOk.r ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src="/ravenof-ui/combat/coin/coin-red.png" alt="" draggable={false} onError={() => setCoinImgOk((o) => ({ ...o, r: false }))} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center" style={{ background: 'radial-gradient(circle at 35% 30%, #fca5a5, #dc2626 70%, #991b1b)', border: '4px solid #fecaca', borderRadius: '50%', fontSize: 46, color: '#fff' }}>✘</div>
                    )}
                  </div>
                </motion.div>
              </div>
              <span className="px-3 py-1 rounded-full text-sm font-bold"
                style={{ background: 'rgba(8,6,12,0.92)', fontFamily: 'var(--rvn-font-display)', letterSpacing: '0.08em',
                  border: '1px solid ' + (coinAnim.coin === 'green' ? '#22c55e' : '#dc2626'),
                  color: coinAnim.coin === 'green' ? '#4ade80' : '#f87171' }}>
                {coinAnim.coin === 'green' ? t('battle.game.coinGreen') : t('battle.game.coinRed')}
              </span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── kortos „flash" pop-up: sužaistas burtas (1s) / prakeiksmas (įmaišomas/aktyvuojamas) ── */}
      <AnimatePresence>
        {cardFlash && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            className="fixed inset-0 z-[131] flex items-start justify-center pointer-events-none px-4" style={{ paddingTop: '9vh' }}>
            <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.85, opacity: 0 }}
              transition={{ type: 'spring', damping: 16 }} className="flex flex-col items-center gap-2">
              {cardFlash.tag && (
                <span className="px-3 py-1 rounded-full text-sm font-bold" style={{ background: 'rgba(8,6,12,0.92)', border: '1px solid ' + cardFlash.color, color: cardFlash.color, fontFamily: 'var(--rvn-font-display)', letterSpacing: '0.06em' }}>{cardFlash.tag}</span>
              )}
              {cardFlash.cards && cardFlash.cards.length > 0 ? (
                <div className="flex flex-wrap items-center justify-center gap-2 max-w-[94vw]">
                  {cardFlash.cards.map((c, ci) => (
                    <div key={ci} style={{ filter: 'drop-shadow(0 10px 24px rgba(0,0,0,0.7))', outline: '2px solid ' + cardFlash.color, borderRadius: 12 }}>
                      {c ? <MiniCard c={c} w={touchS ? ms(72) : 96} /> : <div className="px-3 py-2 rounded-lg text-xs" style={{ background: 'rgba(8,6,12,0.95)', border: '1px solid ' + cardFlash.color, color: 'var(--text-primary)' }}>?</div>}
                    </div>
                  ))}
                </div>
              ) : cardFlash.card ? (
                <div style={{ filter: 'drop-shadow(0 14px 34px rgba(0,0,0,0.75))', outline: '2px solid ' + cardFlash.color, borderRadius: 14 }}>
                  <MiniCard c={cardFlash.card} w={isTouch ? 100 : 132} />
                </div>
              ) : (
                <div className="px-5 py-3 rounded-xl text-base font-bold" style={{ background: 'rgba(8,6,12,0.95)', border: '1px solid ' + cardFlash.color, color: 'var(--text-primary)' }}>{cardFlash.title}</div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── pergalės / pralaimėjimo modalas ── */}
      <AnimatePresence>
        {game?.winner && endShown && (() => {
          const won = game.winner === 'you'
          const lvlBefore = matchReward ? getLevelForXp(matchReward.before) : 0
          const prog = matchReward ? getLevelProgress(matchReward.after) : null
          const leveledUp = !!matchReward && matchReward.valid && !!prog && prog.level > lvlBefore
          const startPct = matchReward ? (leveledUp ? 0 : getLevelProgress(matchReward.before).progressPercent) : 0
          // Atlygio plytelės celebration stiliumi (sidabras / XP / sezono XP)
          const endItems: CelebrationItem[] = []
          if (matchReward && matchReward.valid) {
            if (matchReward.gold > 0) endItems.push({ kind: 'reward', reward: { type: 'silver', amount: matchReward.gold } as GrantedReward })
            if (matchReward.xp > 0) endItems.push({ kind: 'reward', reward: { type: 'account_xp', amount: matchReward.xp } as unknown as GrantedReward })
            if (matchReward.seasonXp > 0) endItems.push({ kind: 'reward', reward: { type: 'season_xp', amount: matchReward.seasonXp } as GrantedReward })
          }
          const extraDelay = celebrationCtaDelay(endItems.length)
          const dk = desktopLayout ? 1 : 0   // desktop – didesni pagalbiniai blokai
          const short = hMobile               // telefonas gulsčiai: kompaktiška, pagalbiniai blokai vienoje eilėje, kad mygtukai tilptų
          // PvP: kovos statistika (sunaikinta/prarasta, žala, burtai) – kaip reitinge
          const stYou = vsRemote ? collectMatchStats(game, 'you') : null
          const stOpp = vsRemote ? collectMatchStats(game, 'ai') : null
          const kicker = [vsRemote ? t('battle.game.modePvp') : t('battle.game.modePve'), opponentName ? t('battle.game.vsName', { name: opponentName }) : null].filter(Boolean).join(' · ')
          const subText = tutorial ? '' : vsRemote ? (won ? t('battle.game.pvpVictoryText') : t('battle.game.pvpDefeatText')) : (won ? t('battle.game.victoryText') : t('battle.game.defeatText'))
          const statCell = (v: string | number, l: string, last = false) => (
            <div key={l} className="flex flex-col items-center" style={{ gap: 3, padding: dk ? '10px 22px' : short ? '5px 10px' : '7px 12px', borderRight: last ? 0 : '1px solid var(--ravenof-border-hairline)' }}>
              <b style={{ font: `700 ${dk ? 18 : short ? 13 : 14}px var(--ravenof-font-display)`, color: 'var(--ravenof-text-primary)' }}>{v}</b>
              <span style={{ font: `500 ${dk ? 10.5 : 8.5}px var(--ravenof-font-body)`, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--ravenof-text-secondary)' }}>{l}</span>
            </div>
          )
          const btnPad = dk ? '18px 40px' : short ? '10px 20px' : '14px 26px'
          const btnFont = dk ? 16 : short ? 12 : 13
          return (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="ravenof-body fixed inset-0 z-[140] flex items-start justify-center overflow-y-auto ravenof-scroll"
            style={{ padding: short ? 8 : 16, touchAction: 'pan-y', overscrollBehavior: 'contain', WebkitOverflowScrolling: 'touch',
              background: won ? 'rgba(4,3,7,0.92)' : 'radial-gradient(120% 100% at 50% 40%, rgba(90,24,34,0.45) 0%, rgba(4,3,7,0.94) 60%)' }}>
            <CelebrationStyles />
            <CelebrationFx tone={won ? 'gold' : 'red'} />
            {/* margin:auto – centruota, kai telpa; slenkama, kai daug pasiekimų (mygtukai visada pasiekiami) */}
            <div className="rvn-cele-panel" style={{ maxWidth: 980, gap: dk ? 18 : 12, margin: 'auto' }}>
              {!tutorial && <div className="rvn-cele-kicker">{kicker}</div>}
              <h1 className={'rvn-cele-title' + (won ? '' : ' lose')}>{won ? t('battle.game.victory') : t('battle.game.defeat')}</h1>
              <div className="rvn-cele-rule" />
              {subText && <p className="rvn-cele-sub">{subText}</p>}

              {/* ── Atlygio plytelės (žiedai, kibirkštys, count-up) ── */}
              {endItems.length > 0 && <CelebrationTiles items={endItems} />}

              {/* Pagalbiniai blokai: stulpeliu; gulsčiame telefone – eilute vienas šalia kito (taupom aukštį) */}
              <div style={{ display: 'flex', flexDirection: short ? 'row' : 'column', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: short ? 10 : dk ? 18 : 12, width: '100%' }}>
              {/* ── PvP statistikos juosta ── */}
              {stYou && stOpp && (
                <div className="rvn-cele-extra flex" style={{ ['--cta' as string]: extraDelay, border: '1px solid var(--ravenof-border-hairline)', background: 'rgba(0,0,0,0.35)' }}>
                  {statCell(`${stYou.creaturesKilled} / ${stOpp.creaturesKilled}`, t('ranked.result.killsLost'))}
                  {statCell(stYou.faceDamage, t('ranked.result.dmgDealt'))}
                  {statCell(stYou.hpLost, t('ranked.result.dmgTaken'))}
                  {statCell(stYou.spellsPlayed, t('ranked.result.spellsPlayed'), true)}
                </div>
              )}

              {/* ── Pasiekimų santrauka: kompaktiški chip'ai (2 stulpeliai), max 6 + „+N" ── */}
              {matchAchievements.length > 0 && (() => {
                const shown = matchAchievements.slice(0, short ? 4 : 6), more = matchAchievements.length - shown.length
                return (
                  <div className="rvn-cele-extra" style={{ ['--cta' as string]: extraDelay, width: short ? undefined : '100%', maxWidth: dk ? 640 : short ? 360 : 380, flex: short ? '1 1 300px' : undefined }}>
                    <p style={{ font: `700 ${dk ? 12 : 9.5}px var(--ravenof-font-display)`, letterSpacing: 2.5, textTransform: 'uppercase', color: 'var(--ravenof-gold)', margin: short ? '0 0 5px' : '0 0 8px', textAlign: 'center' }}>
                      🏆 {t('battle.game.achievementsDone')} · {matchAchievements.length}
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: shown.length > 1 ? '1fr 1fr' : '1fr', gap: 6 }}>
                      {shown.map((a) => (
                        <div key={a.code} className="flex items-center" style={{ gap: 8, background: 'rgba(21,17,28,0.9)', border: '1px solid rgba(212,163,59,0.35)', padding: dk ? '8px 12px' : '6px 9px', textAlign: 'left', minWidth: 0 }}>
                          <span className="flex-1 min-w-0 truncate" style={{ font: `700 ${dk ? 13 : 11}px var(--ravenof-font-body)`, color: '#f3ead3' }}>{tc('achievement', a.code, 'name', a.name)}</span>
                          <span className="shrink-0 flex items-center" style={{ gap: 5 }}>
                            {(a.rewards ?? []).slice(0, 2).map((r, i) => {
                              const v = resolveRewardVisualV2(r as { type?: string; amount?: number })
                              return (
                                <span key={i} className="inline-flex items-center gap-1" title={v.name}>
                                  <SafeRewardImage src={v.asset} size={dk ? 16 : 12} opticalScale={v.opticalScale} />
                                  {v.label && <b style={{ fontSize: dk ? 11 : 9, color: 'var(--ravenof-text-secondary)', lineHeight: 1 }}>{v.label}</b>}
                                </span>
                              )
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                    {more > 0 && <p style={{ font: `500 ${dk ? 12 : 10}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', margin: '6px 0 0', textAlign: 'center' }}>+{more} · {t('battle.game.moreInProfile')}</p>}
                  </div>
                )
              })()}

              {/* ── Gyvo evento premija (atlygis jau padaugintas) ── */}
              {matchReward && matchReward.valid && matchReward.eventTitle && (
                <div className="rvn-cele-extra" data-testid="match-event-bonus" style={{ ['--cta' as string]: extraDelay, font: `700 ${dk ? 13 : 10}px var(--ravenof-font-display)`, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--ravenof-gold-bright)', border: '1px solid rgba(212,163,59,.5)', padding: dk ? '5px 12px' : '3px 8px', background: 'rgba(7,6,10,.6)' }}>
                  {matchReward.eventTitle}
                </div>
              )}

              {/* ── (848) Pirmos dienos pergalės XP premija (jau įskaičiuota į XP) ── */}
              {matchReward && matchReward.valid && (matchReward.firstWinBonus ?? 0) > 0 && (
                <div className="rvn-cele-extra" data-testid="match-first-win" style={{ ['--cta' as string]: extraDelay, font: `700 ${dk ? 13 : 10}px var(--ravenof-font-display)`, letterSpacing: 1.5, textTransform: 'uppercase', color: 'var(--ravenof-gold-bright)' }}>
                  {t('battle.game.firstWinBonus', { xp: matchReward.firstWinBonus ?? 0 })}
                </div>
              )}

              {/* ── Lygio progresas ── */}
              {matchReward && matchReward.valid && prog && (
                <div className="rvn-cele-extra" style={{ ['--cta' as string]: extraDelay, width: short ? 240 : '100%', maxWidth: dk ? 420 : 300 }}>
                  <div className="flex justify-between" style={{ font: `400 ${dk ? 13 : 9}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', marginBottom: 4 }}>
                    <span>{t('battle.game.levelN', { level: prog.level })}</span>
                    <span>{prog.isMaxLevel ? 'MAX' : `${prog.xpIntoLevel} / ${prog.nextLevelXp - prog.currentLevelXp}`}</span>
                  </div>
                  <div style={{ height: dk ? 6 : 4, background: 'var(--ravenof-border-strong)', overflow: 'hidden' }}>
                    <motion.div initial={{ width: `${startPct}%` }} animate={{ width: `${prog.progressPercent}%` }} transition={{ delay: parseFloat(extraDelay) + 0.2, duration: 0.9, ease: 'easeOut' }}
                      style={{ height: '100%', background: 'var(--ravenof-grad-gold)', boxShadow: '0 0 10px rgba(242,196,90,0.5)' }} />
                  </div>
                </div>
              )}
              </div>

              {net?.opponentId && (
                <button onClick={async () => { if (friendAdded !== 'idle') return; playUiClick(); const r = await friendRequestById(net.opponentId!); setFriendAdded(r.ok ? 'sent' : 'exists') }} disabled={friendAdded !== 'idle'}
                  className="ravenof-press rvn-cele-extra disabled:opacity-60"
                  style={{ ['--cta' as string]: extraDelay, font: `700 ${dk ? 13 : 10.5}px var(--ravenof-font-display)`, letterSpacing: 1, background: 'none', border: '1px solid rgba(96,165,250,0.5)', color: '#93c5fd', padding: dk ? '9px 18px' : '7px 14px', cursor: 'pointer' }}>
                  {friendAdded === 'sent' ? t('battle.game.friendSent') : friendAdded === 'exists' ? t('battle.game.friendExists') : t('battle.game.friendAdd', { name: opponentName ?? t('battle.game.opponent') })}
                </button>
              )}
              {/* Mokymuose (tutorial hooks) pergalės langas be mygtukų: tęsinį veda režisierius (replika → atlygis). */}
              {!tutorial && <div className="rvn-cele-extra flex gap-3 justify-center flex-wrap" style={{ ['--cta' as string]: extraDelay, marginTop: short ? 2 : 6 }}>
                <button onClick={() => { playUiClick(); if (deckCards) { shownTipsRef.current.clear(); setStepIdx(GUIDED_STEPS.length); setTipQueue([]); initGame(deckCards) } }}
                  className="ravenof-press"
                  style={{ font: `800 ${btnFont}px var(--ravenof-font-display)`, letterSpacing: dk ? 3 : 2.5, textTransform: 'uppercase',
                    background: 'var(--ravenof-grad-gold)', color: 'var(--ravenof-on-gold)', border: 0, padding: btnPad,
                    clipPath: 'polygon(8px 0, 100% 0, calc(100% - 8px) 100%, 0 100%)', boxShadow: 'var(--ravenof-shadow-gold-btn)', cursor: 'pointer' }}>
                  {t('battle.game.playAgain')}
                </button>
                <button onClick={() => { playUiClick(); closeGame() }}
                  className="ravenof-press"
                  style={{ font: `700 ${btnFont}px var(--ravenof-font-display)`, letterSpacing: dk ? 3 : 2.5, textTransform: 'uppercase',
                    background: 'none', border: 0, borderTop: '1px solid var(--ravenof-border-strong)', borderBottom: '1px solid var(--ravenof-border-strong)',
                    color: 'var(--ravenof-text-primary)', padding: dk ? '18px 34px' : short ? '10px 18px' : '14px 24px', cursor: 'pointer' }}>
                  {t('battle.game.closeBtn')}
                </button>
              </div>}
            </div>

            {/* ── Level-up šventė (prototipo level-up-modal — virš rezultato) ── */}
            {leveledUp && prog && !luDismissed && (
              <LevelUpCelebration level={prog.level} title={prog.title} entries={matchReward!.levelRewards}
                unlocks={(() => {
                  const u = useUnlocks.getState()
                  if (!u.loaded || u.allOpen) return []
                  return (Object.entries(u.features) as [UnlockFeature, number][]).filter(([, req]) => req > lvlBefore && req <= prog.level).map(([f]) => t(`profile.unlock.feature.${f}`))
                })()}
                onClose={() => { playUiClick(); setLuDismissed(true) }} />
            )}
          </motion.div>
          )
        })()}
      </AnimatePresence>
    </div>,
    document.body
  )
}

const KEYWORD_ICONS: Record<string, string> = {
  sprint: '▶', taunt: '⊙', shield: '✦★', stealth: '◑', battlecry: '📣', lastwish: '🕯',
}
/** Raktažodžio etiketė dabartine kalba (ikona + lokalizuotas pavadinimas). */
function keywordLabel(k: string): string {
  const icon = KEYWORD_ICONS[k] ?? ''
  const name = k === 'battlecry' || k === 'lastwish' ? tGlobal(`statusEffects.keyword.${k}`) : statusName(k)
  return `${icon} ${name}`.trim()
}
const KEYWORD_LABELS: Record<string, string> = new Proxy({}, { get: (_, k: string) => keywordLabel(k) }) as Record<string, string>


// ── Izoliuotas ėjimo laikmatis: tiksi savo intervale, re-renderina TIK save ──
function TurnTimer({ deadline, variant }: { deadline: number | null; variant: 'chip' | 'big' }) {
  const calc = () => deadline == null ? null : Math.max(0, Math.ceil((deadline - Date.now()) / 1000))
  const [left, setLeft] = useState<number | null>(calc)
  useEffect(() => {
    if (deadline == null) { setLeft(null); return }
    const tick = () => setLeft((p) => { const l = Math.max(0, Math.ceil((deadline - Date.now()) / 1000)); return p === l ? p : l })
    tick()
    const iv = setInterval(tick, 500)
    return () => clearInterval(iv)
  }, [deadline])
  if (left == null) return null
  if (variant === 'big') {
    if (left > 20) return null
    return (
      <div className="fixed left-1/2 -translate-x-1/2 top-14 z-[123] pointer-events-none">
        <span className="font-bold tabular-nums animate-pulse" style={{ fontSize: 44, lineHeight: 1, color: '#ef4444', fontFamily: 'var(--rvn-font-display)', textShadow: '0 0 18px rgba(239,68,68,0.85)' }}>⏱ {left}</span>
      </div>
    )
  }
  return (
    <span className="combat-timer-chip text-xs font-bold tabular-nums shrink-0" style={{ color: left <= 20 ? '#e0707c' : '#d7c7aa', textShadow: '0 1px 3px rgba(0,0,0,0.8)' }}>
      ⏱ {left}s
    </span>
  )
}
