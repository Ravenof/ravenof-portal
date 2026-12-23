// ── Ravenof Reitingo kova — botų katalogas (Source of Truth) ─────────────────
// Po 20 botų kiekvienam kovos formatui (922: ŽMK ir Klasika – skirtingi žaidėjai), kurie atrodo kaip tikri online žaidėjai (Discord/MMO/card-game stilius).
// SVARBU: vardai NĖRA lore personažai. Boto tapatybė rodoma TIK admin/debug rėžime.
// Šie duomenys atspindi DB lentelę ranked_bots (seed migracijoje turi sutapti).

import type { MedalTier } from './rank'
import { stepFromRank } from './rank'

export type StrategyType =
  | 'aggro' | 'control' | 'tempo' | 'curse' | 'stealth' | 'defensive' | 'midrange'

export type Intensity = 'very_low' | 'low' | 'medium' | 'high' | 'very_high'

/** DB factions.slug → rodomas frakcijos vardas. */
export const FACTION_SLUG_TO_NAME: Record<string, string> = {
  'mirties-marsas': 'Mirties maršas',
  'vryhioko-gauja': 'Goblinų Gauja',
  'sviesos-pulkas': 'Šviesos pulkas',
  'mistikos-melodija': 'Mistikos melodija',
  'demonu-orda': 'Demonų orda',
  'plesiku-naktis': 'Plėšikų naktis',
  'rytu-vejas': 'Rytų vėjas',
  'inkvizicijos-legionas': 'Inkvizicijos legionas',
}

export type RankedBot = {
  /** Kuriame formate žaidžia (ŽMK sąraše nenurodyta = 'zmk'). */
  format?: 'zmk' | 'classic'
  /** Stabilus identifikatorius (taip pat seed'inamas botId pamatui). */
  slug: string
  name: string
  avatar: string // avataro paveikslėlio kelias (priskiriamas žemiau pagal rango eilę)
  /** Frakcijos slug DB; null = mišri/universali (kovai parenkama atsitiktinė frakcija). */
  factionSlug: string | null
  faction: string // rodomas vardas
  strategyType: StrategyType
  aggression: Intensity
  controlPreference: Intensity
  tradePreference: Intensity
  riskTolerance: Intensity
  /** Pradinis rango žingsnis (gali kisti pagal rezultatus). */
  rankStep: number
  /** Sunkumo modifikatorius perduodamas engine AI (0=easy..2=hard mapinama žemiau). */
  difficultyModifier: 'easy' | 'normal' | 'hard'
  /** Trumpas „asmenybės" pojūtis (admin/debug). */
  personality: string
  deckName: string
}

const R = (n: number, m: MedalTier) => stepFromRank(n, m)

export const RANKED_BOTS: RankedBot[] = [
  { slug: 'shadowrook', name: 'ShadowRook', avatar: '🪦', factionSlug: 'mirties-marsas', faction: 'Mirties maršas',
    strategyType: 'control', aggression: 'low', controlPreference: 'high', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(12, 'silver'), difficultyModifier: 'hard', personality: 'Ramus laiptų grindintojas, mėgsta lėtas kalades.', deckName: 'Lėtas kapinynas' },
  { slug: 'lootgoblin69', name: 'LootGoblin69', avatar: '👺', factionSlug: 'vryhioko-gauja', faction: 'Goblinų Gauja',
    strategyType: 'aggro', aggression: 'very_high', controlPreference: 'low', tradePreference: 'low', riskTolerance: 'very_high',
    rankStep: R(34, 'bronze'), difficultyModifier: 'normal', personality: 'Chaotiškas goblinas, lekia į veidą ir lošia.', deckName: 'Goblinų antplūdis' },
  { slug: 'silvertilt', name: 'SilverTilt', avatar: '🛡️', factionSlug: 'sviesos-pulkas', faction: 'Šviesos pulkas',
    strategyType: 'midrange', aggression: 'medium', controlPreference: 'medium', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(20, 'gold'), difficultyModifier: 'hard', personality: 'Rimtas ranked žaidėjas, švarūs ėjimai.', deckName: 'Disciplinuotas midrange' },
  { slug: 'nomananocry', name: 'NoManaNoCry', avatar: '🔮', factionSlug: 'mistikos-melodija', faction: 'Mistikos melodija',
    strategyType: 'control', aggression: 'medium', controlPreference: 'high', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(18, 'bronze'), difficultyModifier: 'hard', personality: 'Burtų mėgėjas, kantrus value žaidimas.', deckName: 'Šalčio kontrolė' },
  { slug: 'cursedealer', name: 'CurseDealer', avatar: '🕯️', factionSlug: 'demonu-orda', faction: 'Demonų orda',
    strategyType: 'curse', aggression: 'medium', controlPreference: 'high', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(22, 'silver'), difficultyModifier: 'hard', personality: 'Erzinantis kontrolininkas, mėgsta trikdyti.', deckName: 'Prakeiksmų sandoris' },
  { slug: 'piratewifi', name: 'PirateWifi', avatar: '🏴‍☠️', factionSlug: 'plesiku-naktis', faction: 'Plėšikų naktis',
    strategyType: 'tempo', aggression: 'high', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(28, 'gold'), difficultyModifier: 'normal', personality: 'Žaidžia greitai, baudžia klaidas.', deckName: 'Plėšikų tempas' },
  { slug: 'sneak-exe', name: 'Sneak.exe', avatar: '🥷', factionSlug: 'plesiku-naktis', faction: 'Plėšikų naktis', // laikinai; originalas rytu-vejas
    strategyType: 'stealth', aggression: 'medium', controlPreference: 'medium', tradePreference: 'low', riskTolerance: 'low',
    rankStep: R(15, 'silver'), difficultyModifier: 'hard', personality: 'Asasinas, laukia lethal lango.', deckName: 'Tylus durklas' },
  { slug: 'healmepls', name: 'HealMePls', avatar: '✨', factionSlug: 'inkvizicijos-legionas', faction: 'Inkvizicijos legionas',
    strategyType: 'defensive', aggression: 'low', controlPreference: 'high', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(24, 'bronze'), difficultyModifier: 'normal', personality: 'Support mėgėjas, ilgi žaidimai.', deckName: 'Atkaklus gynėjas' },
  { slug: 'topdecktomas', name: 'TopdeckTomas', avatar: '🍀', factionSlug: 'plesiku-naktis', faction: 'Plėšikų naktis',
    strategyType: 'tempo', aggression: 'high', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(30, 'silver'), difficultyModifier: 'normal', personality: 'Laimingas laiptų žaidėjas, visad ištraukia.', deckName: 'Godus tempas' },
  { slug: 'graveyardenjoyer', name: 'GraveyardEnjoyer', avatar: '⚰️', factionSlug: 'mirties-marsas', faction: 'Mirties maršas',
    strategyType: 'midrange', aggression: 'medium', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(19, 'gold'), difficultyModifier: 'normal', personality: 'Mėgsta kapinyno mechanikas ir recursion.', deckName: 'Negyvėlių roj' },
  { slug: 'tauntpolice', name: 'TauntPolice', avatar: '🚧', factionSlug: 'sviesos-pulkas', faction: 'Šviesos pulkas',
    strategyType: 'defensive', aggression: 'low', controlPreference: 'high', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(26, 'bronze'), difficultyModifier: 'normal', personality: 'Blokuoja viską, verčia tradinti.', deckName: 'Taunt siena' },
  { slug: 'laggywizard', name: 'LaggyWizard', avatar: '🧙', factionSlug: 'mistikos-melodija', faction: 'Mistikos melodija',
    strategyType: 'control', aggression: 'high', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(21, 'silver'), difficultyModifier: 'normal', personality: 'Magas su sprogstamais ėjimais.', deckName: 'Sprogstanti magija' },
  { slug: 'pactenjoyer', name: 'PactEnjoyer', avatar: '😈', factionSlug: 'demonu-orda', faction: 'Demonų orda',
    strategyType: 'curse', aggression: 'medium', controlPreference: 'high', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(17, 'bronze'), difficultyModifier: 'hard', personality: 'Mėgsta dark pact / curse, sunku žaisti prieš.', deckName: 'Prakeiksmų krūva' },
  { slug: 'faceisplace', name: 'FaceIsPlace', avatar: '💥', factionSlug: 'vryhioko-gauja', faction: 'Goblinų Gauja',
    strategyType: 'aggro', aggression: 'very_high', controlPreference: 'very_low', tradePreference: 'very_low', riskTolerance: 'very_high',
    rankStep: R(33, 'silver'), difficultyModifier: 'normal', personality: 'Klasikinis aggro, ignoruoja lentą.', deckName: 'Tik į veidą' },
  { slug: 'critkestas', name: 'CritKestas', avatar: '🎯', factionSlug: 'mirties-marsas', faction: 'Mirties maršas', // laikinai; originalas rytu-vejas
    strategyType: 'stealth', aggression: 'medium', controlPreference: 'medium', tradePreference: 'low', riskTolerance: 'low',
    rankStep: R(14, 'gold'), difficultyModifier: 'hard', personality: 'Burst žaidėjas, vienas švarus kill.', deckName: 'Apskaičiuotas smūgis' },
  { slug: 'buffdaddylt', name: 'BuffDaddyLT', avatar: '💪', factionSlug: 'inkvizicijos-legionas', faction: 'Inkvizicijos legionas',
    strategyType: 'defensive', aggression: 'low', controlPreference: 'high', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(23, 'gold'), difficultyModifier: 'normal', personality: 'Mėgsta buff stacking ir apsaugotus padarus.', deckName: 'Metodiškas sustain' },
  { slug: 'deckgoblin', name: 'DeckGoblin', avatar: '🎒', factionSlug: 'plesiku-naktis', faction: 'Plėšikų naktis',
    strategyType: 'midrange', aggression: 'medium', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(27, 'silver'), difficultyModifier: 'normal', personality: 'Praktiškas laiptų žaidėjas, prisitaiko.', deckName: 'Adaptyvus midrange' },
  { slug: 'whispermain', name: 'WhisperMain', avatar: '🌑', factionSlug: 'demonu-orda', faction: 'Demonų orda',
    strategyType: 'curse', aggression: 'medium', controlPreference: 'high', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(16, 'silver'), difficultyModifier: 'hard', personality: 'Debuff/control main.', deckName: 'Šnabždesių kontrolė' },
  { slug: 'afk-baron', name: 'AFK_Baron', avatar: '🪑', factionSlug: null, faction: 'Universalus',
    strategyType: 'midrange', aggression: 'medium', controlPreference: 'low', tradePreference: 'medium', riskTolerance: 'low',
    rankStep: R(40, 'bronze'), difficultyModifier: 'easy', personality: 'Casual žaidėjas, paprastas bet ne beviltiškas.', deckName: 'Paprasta kreivė' },
  { slug: 'rankgremlin', name: 'RankGremlin', avatar: '👹', factionSlug: null, faction: 'Mišri kaladė',
    strategyType: 'control', aggression: 'high', controlPreference: 'high', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(5, 'gold'), difficultyModifier: 'hard', personality: 'Sweaty ranked grinder — stipriausias botas laiptuose.', deckName: 'Aukšto rango bosas' },
]

/** Klasikos (be ŽMK) botai. DB veidrodis: supabase/migrations/20261223b_bot_avatars_v2.sql */
export const CLASSIC_BOTS: RankedBot[] = [
  { format: 'classic', slug: 'miglagg', name: 'MiglaGG', avatar: '', factionSlug: 'mistikos-melodija', faction: 'Mistikos melodija',
    strategyType: 'control', aggression: 'medium', controlPreference: 'high', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(16, 'silver'), difficultyModifier: 'hard', personality: 'Kantri burtininkė, laukia tavo klaidos.', deckName: 'Migla ir ledas' },
  { format: 'classic', slug: 'vilkolakis88', name: 'Vilkolakis88', avatar: '', factionSlug: 'vryhioko-gauja', faction: 'Goblinų Gauja',
    strategyType: 'aggro', aggression: 'very_high', controlPreference: 'low', tradePreference: 'low', riskTolerance: 'very_high',
    rankStep: R(33, 'bronze'), difficultyModifier: 'easy', personality: 'Puola nuo pirmo ėjimo.', deckName: 'Gauja į priekį' },
  { format: 'classic', slug: 'onemoreturn', name: 'OneMoreTurn', avatar: '', factionSlug: 'sviesos-pulkas', faction: 'Šviesos pulkas',
    strategyType: 'defensive', aggression: 'low', controlPreference: 'high', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(21, 'gold'), difficultyModifier: 'hard', personality: 'Ilgos kovos, viską ištveria.', deckName: 'Dar vienas ėjimas' },
  { format: 'classic', slug: 'skersvejis', name: 'Skersvėjis', avatar: '', factionSlug: 'plesiku-naktis', faction: 'Plėšikų naktis',
    strategyType: 'tempo', aggression: 'high', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(24, 'gold'), difficultyModifier: 'normal', personality: 'Greitas ir įžūlus.', deckName: 'Greitos rankos' },
  { format: 'classic', slug: 'kavospuodelis', name: 'KavosPuodelis', avatar: '', factionSlug: 'inkvizicijos-legionas', faction: 'Inkvizicijos legionas',
    strategyType: 'midrange', aggression: 'medium', controlPreference: 'medium', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(34, 'gold'), difficultyModifier: 'easy', personality: 'Ramiai žaidžia prie kavos.', deckName: 'Rytinė kreivė' },
  { format: 'classic', slug: 'norngpls', name: 'NoRngPls', avatar: '', factionSlug: 'demonu-orda', faction: 'Demonų orda',
    strategyType: 'control', aggression: 'medium', controlPreference: 'high', tradePreference: 'medium', riskTolerance: 'low',
    rankStep: R(14, 'bronze'), difficultyModifier: 'hard', personality: 'Skaičiuoja kiekvieną ėjimą.', deckName: 'Jokio atsitiktinumo' },
  { format: 'classic', slug: 'senaskrankys', name: 'SenasKrankys', avatar: '', factionSlug: 'mirties-marsas', faction: 'Mirties maršas',
    strategyType: 'control', aggression: 'low', controlPreference: 'high', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(15, 'gold'), difficultyModifier: 'hard', personality: 'Lėtas, bet atkaklus.', deckName: 'Senos kapinės' },
  { format: 'classic', slug: 'juodvarnis', name: 'Juodvarnis_', avatar: '', factionSlug: 'mirties-marsas', faction: 'Mirties maršas',
    strategyType: 'midrange', aggression: 'medium', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(18, 'gold'), difficultyModifier: 'hard', personality: 'Mėgsta kapinyną.', deckName: 'Varnų laukas' },
  { format: 'classic', slug: 'quietstorm', name: 'QuietStorm', avatar: '', factionSlug: 'sviesos-pulkas', faction: 'Šviesos pulkas',
    strategyType: 'midrange', aggression: 'medium', controlPreference: 'medium', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(12, 'silver'), difficultyModifier: 'hard', personality: 'Tvarkingi, aiškūs ėjimai.', deckName: 'Tyli audra' },
  { format: 'classic', slug: 'pienex', name: 'Pienė_x', avatar: '', factionSlug: 'vryhioko-gauja', faction: 'Goblinų Gauja',
    strategyType: 'tempo', aggression: 'high', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'high',
    rankStep: R(30, 'silver'), difficultyModifier: 'easy', personality: 'Mėgsta mažus padarus ir daug jų.', deckName: 'Pelkės tempas' },
  { format: 'classic', slug: 'grybautojas', name: 'Grybautojas', avatar: '', factionSlug: null, faction: 'Universalus',
    strategyType: 'midrange', aggression: 'medium', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(40, 'silver'), difficultyModifier: 'easy', personality: 'Žaidžia tuo, ką rado.', deckName: 'Kas rasta' },
  { format: 'classic', slug: 'matasontop', name: 'MatasOnTop', avatar: '', factionSlug: 'inkvizicijos-legionas', faction: 'Inkvizicijos legionas',
    strategyType: 'aggro', aggression: 'high', controlPreference: 'low', tradePreference: 'medium', riskTolerance: 'high',
    rankStep: R(20, 'bronze'), difficultyModifier: 'hard', personality: 'Nori laimėti greitai.', deckName: 'Tiesus smūgis' },
  { format: 'classic', slug: 'lastcardlina', name: 'LastCardLina', avatar: '', factionSlug: 'plesiku-naktis', faction: 'Plėšikų naktis',
    strategyType: 'stealth', aggression: 'medium', controlPreference: 'medium', tradePreference: 'low', riskTolerance: 'low',
    rankStep: R(19, 'silver'), difficultyModifier: 'hard', personality: 'Taupo kortas paskutiniam ėjimui.', deckName: 'Paskutinė korta' },
  { format: 'classic', slug: 'perkunelis', name: 'Perkūnėlis', avatar: '', factionSlug: 'mistikos-melodija', faction: 'Mistikos melodija',
    strategyType: 'tempo', aggression: 'high', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'high',
    rankStep: R(22, 'silver'), difficultyModifier: 'normal', personality: 'Burtai tiesiai į žaidėją.', deckName: 'Žaibų rinkinys' },
  { format: 'classic', slug: 'tiksliranka', name: 'TiksliRanka', avatar: '', factionSlug: 'mirties-marsas', faction: 'Mirties maršas',
    strategyType: 'stealth', aggression: 'medium', controlPreference: 'medium', tradePreference: 'low', riskTolerance: 'low',
    rankStep: R(17, 'bronze'), difficultyModifier: 'hard', personality: 'Laukia progos pribaigti.', deckName: 'Vienas šūvis' },
  { format: 'classic', slug: 'bebras2000', name: 'Bebras2000', avatar: '', factionSlug: 'sviesos-pulkas', faction: 'Šviesos pulkas',
    strategyType: 'defensive', aggression: 'low', controlPreference: 'high', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(26, 'silver'), difficultyModifier: 'normal', personality: 'Stato sieną ir laukia.', deckName: 'Užtvanka' },
  { format: 'classic', slug: 'zeroluck', name: 'ZeroLuck', avatar: '', factionSlug: 'demonu-orda', faction: 'Demonų orda',
    strategyType: 'curse', aggression: 'medium', controlPreference: 'high', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(23, 'bronze'), difficultyModifier: 'normal', personality: 'Skundžiasi kortomis, bet laimi.', deckName: 'Juoda diena' },
  { format: 'classic', slug: 'rytaslt', name: 'Rytas_LT', avatar: '', factionSlug: 'inkvizicijos-legionas', faction: 'Inkvizicijos legionas',
    strategyType: 'defensive', aggression: 'low', controlPreference: 'medium', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(28, 'gold'), difficultyModifier: 'easy', personality: 'Gydo ir stiprina savus.', deckName: 'Ryto malda' },
  { format: 'classic', slug: 'dustydeck', name: 'DustyDeck', avatar: '', factionSlug: 'plesiku-naktis', faction: 'Plėšikų naktis',
    strategyType: 'midrange', aggression: 'medium', controlPreference: 'medium', tradePreference: 'medium', riskTolerance: 'medium',
    rankStep: R(27, 'bronze'), difficultyModifier: 'normal', personality: 'Sena kaladė, seni įpročiai.', deckName: 'Dulkėta kaladė' },
  { format: 'classic', slug: 'siaurys', name: 'Šiaurys', avatar: '', factionSlug: null, faction: 'Universalus',
    strategyType: 'control', aggression: 'medium', controlPreference: 'high', tradePreference: 'high', riskTolerance: 'low',
    rankStep: R(6, 'gold'), difficultyModifier: 'hard', personality: 'Vienas stipriausių Klasikos žaidėjų.', deckName: 'Šiaurės vėjas' },
]

// ── Avatarai ir sunkumas pagal rangą (2026-09-20) ───────────────────────────
//  Botai neturi atrodyti kaip botai: vietoj emoji – tie patys avatarų
//  kosmetikos paveikslėliai, kuriuos nešioja žaidėjai. Tikrasis avataras ir
//  sunkumas ateina iš DB (`ranked_bots`, migr. 20260925) – čia VEIDRODIS, kad
//  offline / fallback atveju matytųsi tas pats.
//  Taisyklė (20 botų): top 10 pagal rangą – hard, viduriniai 5 – normal,
//  žemiausi 5 – easy.
/** Boto avataras (922): kiekvienam savas, tik nauji v2 – kovoje pagal šį URL parenkamas ir balsas.
 *  Tas pats DB: supabase/migrations/20261223b_bot_avatars_v2.sql */
const BOT_AVATAR_SLUG: Record<string, string> = {
  'shadowrook': 'nekronautas',
  'lootgoblin69': 'pelkiu-ziniuone',
  'silvertilt': 'ausros-riteris',
  'nomananocry': 'stygu-mage',
  'cursedealer': 'zariju-kalvis',
  'piratewifi': 'kapitone',
  'sneak-exe': 'seseliu-kisenvagis',
  'healmepls': 'varpu-gydytoja',
  'topdecktomas': 'samdinys',
  'graveyardenjoyer': 'kapu-giedotoja',
  'tauntpolice': 'vyriausiasis-teisejas',
  'laggywizard': 'tylos-mokinys',
  'pactenjoyer': 'sutarciu-ragana',
  'faceisplace': 'gaujos-vadas',
  'critkestas': 'marso-bugnininkas',
  'buffdaddylt': 'arenos-cempionas',
  'deckgoblin': 'zvalge',
  'whispermain': 'varnu-pranase',
  'afk-baron': 'taktike',
  'rankgremlin': 'gelezine-sesuo',
  // Klasika
  'miglagg': 'varnu-pranase',
  'vilkolakis88': 'gaujos-vadas',
  'onemoreturn': 'tylos-mokinys',
  'skersvejis': 'seseliu-kisenvagis',
  'kavospuodelis': 'taktike',
  'norngpls': 'zariju-kalvis',
  'senaskrankys': 'nekronautas',
  'juodvarnis': 'kapu-giedotoja',
  'quietstorm': 'ausros-riteris',
  'pienex': 'pelkiu-ziniuone',
  'grybautojas': 'samdinys',
  'matasontop': 'arenos-cempionas',
  'lastcardlina': 'zvalge',
  'perkunelis': 'stygu-mage',
  'tiksliranka': 'marso-bugnininkas',
  'bebras2000': 'vyriausiasis-teisejas',
  'zeroluck': 'sutarciu-ragana',
  'rytaslt': 'varpu-gydytoja',
  'dustydeck': 'kapitone',
  'siaurys': 'gelezine-sesuo',
}

for (const list of [RANKED_BOTS, CLASSIC_BOTS]) {
  // ta pati tvarka kaip SQL'e: rank_step desc, slug asc
  const order = [...list].sort((a, b) => (b.rankStep - a.rankStep) || a.slug.localeCompare(b.slug))
  const n = order.length
  order.forEach((b, i) => {
    const r = i + 1
    b.difficultyModifier = r <= Math.ceil(n / 2) ? 'hard' : r <= Math.ceil((n * 3) / 4) ? 'normal' : 'easy'
    b.avatar = `/avatars/v2/${BOT_AVATAR_SLUG[b.slug]}/face-neutral.webp`
  })
}

export const RANKED_BOT_BY_SLUG = new Map([...RANKED_BOTS, ...CLASSIC_BOTS].map((b) => [b.slug, b]))

/** Boto portretas pagal slug; DB gali dar laikyti seną paveikslėlį, todėl kliento sąrašas pirmas. */
export const botAvatar = (slug: string | null | undefined, fallback: string | null) =>
  (slug && RANKED_BOT_BY_SLUG.get(slug)?.avatar) || fallback

/** engine AI sunkumas pagal boto modifikatorių (iš rango eilės, žr. aukščiau). */
export function botDifficulty(b: RankedBot): 'easy' | 'normal' | 'hard' {
  return b.difficultyModifier
}
