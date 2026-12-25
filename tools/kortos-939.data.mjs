// 939: kortų (be čempionų) efektai pagal gyvų kortų paveikslų tekstus. Frakcijų id – kaip gyvoje DB.
const MIRTIS = 6, PIRATAI = 7, GOBLINAI = 8, DEMONAI = 9, INKVIZICIJA = 10, PULKAS = 11
const m = (trigger, effect, value, target, x = {}) => ({ trigger, effect, value, target, requiresSelection: false, ...x })
const KS = 'onSummon', PN = 'onDeath', C = 'onCast', ATK = 'onAttack', START = 'onTurnStart', PRAK = 'onCurseDrawn'
const sel = { requiresSelection: true }, same = { sameTarget: true }
const dyn = (source, x = {}) => ({ dynamicValue: { base: 0, perEach: 1, source, ...x } })
const maps = (...effectMappings) => () => ({ effectMappings })
/** Pakeičia tik nurodytus pirmo (arba n-tojo) mapping'o laukus. */
const patch = (x, n = 0, thenX) => (g) => ({ effectMappings: g.effectMappings.map((e, i) => i === n ? { ...e, ...x, ...(thenX ? { then: (e.then ?? []).map((t) => ({ ...t, ...thenX })) } : {}) } : e) })
const aura = (x) => (g) => ({ passiveAura: { ...(g.passiveAura ?? {}), ...x } })
const kw = (...keywords) => () => ({ keywords })
const type = (spellType) => () => ({ spellType })
const all = (...f) => (g) => Object.assign({}, ...f.map((x) => x(g)))
const buff = (t, a, h, target, x = {}) => m(t, 'buffAttack', a, target, { ...x, then: [m(t, 'buffHealth', h, target, x.targetSelfThen ? {} : { ...same })] })

/** name – tikslus vardas DB, why – kas buvo negerai, set(gameplay) – pakeičiami laukai, hp – gyvybės DB lauke. */
export const CARDS = [
  // ── Mirties maršas ──
  { name: 'Nekromanto amuletas', why: 'neveikė; dabar visi žuvę padarai grįžta į savo šeimininko kaladę', set: maps(m('onAnyDeath', 'returnGraveyardToDeck', 1, 'ownPlayer')) },
  { name: 'Negyvėlių orda', why: 'išmesdavo priešo kortas; dabar 2 iš kaladės į kapinyną, tada traukia 2 ir padarus iškviečia', set: maps(m(C, 'mill', 2, 'ownPlayer'), m(C, 'drawAndSummon', 2, 'ownPlayer', { drawRest: 'hand' })) },
  { name: 'Nekromanto žvilgsnis', why: 'iškviesdavo pirmą rankos padarą; dabar viena iš 3 ištrauktų kortų šį ėjimą nemokama', set: maps(m(C, 'drawCards', 3, 'ownPlayer', { drawFreeOne: true })) },
  { name: 'Prakeiktųjų šauksmas', why: 'mirties padarai gaudavo +6 ir tada −4 (su ŽMK galėjo žūti); dabar +2/+2 jiems, −4 kitiems', set: all(type('buff'), maps(buff(C, 2, 2, 'allUnits', { targetFaction: MIRTIS }), m(C, 'damage', 4, 'allUnits', { targetFaction: MIRTIS, targetFactionMode: 'hasNot' }))) },
  { name: 'Sielų pabudimas', why: 'visada iki 300; dabar iki brangiausio tavo lauke esančio padaro kainos', set: maps(m(C, 'summonFromGraveyard', 1, 'self', { summonChoose: true, summonCostRef: 'highestOwnUnit' })) },
  { name: 'Vampyrizmas', why: 'nebuvo pažymėtas sustiprinimo burtu', set: type('buff') },
  { name: 'Malduras Juodasis', why: 'veikė puolant bet ką; dabar tik žaidėją', set: patch({ attackOn: 'player' }) },
  { name: 'Maro juokdarys', why: 'grįždavo su 1 gyvybe; dabar 2/2', set: maps(m(PN, 'resurrectSelf', 1, 'selfUnit', { oncePerGame: true, resurrectAtkMod: -2, resurrectHpMod: -2 })) },
  { name: 'Vėlių šauklė', why: 'neveikė (ieškojo potipio, kurio kortos neturi)', set: patch({ summonSubtype: undefined }) },
  { name: 'Ramturas prakeiktasis', why: 'neveikė (ieškojo potipio, kurio kortos neturi)', set: patch({ triggerSubtype: undefined }) },
  { name: 'Sargonas Kraugerys', why: 'veikė puolant bet ką; dabar tik padarą', set: patch({ attackOn: 'unit' }) },
  // ── Plėšikų naktis ──
  { name: 'Kapitono Teleskopas', why: 'priešui nebrango, o tau pigo ir burtai; dabar tik padarai: tau −100, priešui +100', set: aura({ auraCostCardType: 'unit', auraCostEnemyDelta: 100 }) },
  { name: 'Leisk man!', why: 'atgalinės žalos nebuvo; dabar gauni taikinio ataką', set: all(type('fire'), (g) => ({ effectMappings: [{ ...g.effectMappings[0], then: [m('onPlay', 'damage', 0, 'ownPlayer', dyn('targetAtk'))] }] })) },
  { name: 'Krofordo relikvijos', why: 'stiprino vieną bet kokį padarą; dabar visus tavo piratus, su Krofordu Rūsčiuoju +2/+2', set: all(type('buff'), maps(
    buff(C, 1, 1, 'allOwnUnits', { targetFaction: PIRATAI, condition: { source: 'ownUnits', op: 'eq', value: 0, cardName: 'Krofordas Rūstusis' } }),
    buff(C, 2, 2, 'allOwnUnits', { targetFaction: PIRATAI, condition: { source: 'ownUnits', op: 'gte', value: 1, cardName: 'Krofordas Rūstusis' } }))) },
  { name: 'Prakeiktas auksas', why: 'žalojo tik priešą ir duodavo papildomus 100; dabar visi padarai, 100 už kiekvieną', set: maps(m(C, 'damage', 1, 'allUnits', { then: [m(C, 'gainGold', 100, 'ownPlayer', { dynamicValue: { base: 0, perEach: 100, source: 'targetsHit' } })] })) },
  { name: 'Jūros šmėklos lobis', why: 'auksas buvo iškart; dabar abiem kito ėjimo pradžioje', set: maps(m(C, 'debuffAttack', 2, 'allUnits'), m(C, 'gainGoldNextTurn', 200, 'ownPlayer', { goldAppliesTo: 'both' })) },
  { name: 'Grobio dalybos', why: 'auksas buvo iškart; dabar abiem kito ėjimo pradžioje', set: maps(m(C, 'gainGoldNextTurn', 300, 'ownPlayer', { goldAppliesTo: 'both' })) },
  { name: 'Jungos agonija', why: 'tiko bet kuriam padarui; dabar tik piratui', set: patch({ targetFaction: PIRATAI }) },
  { name: 'Prakeiktasis Džimis', why: 'grąžindavo visus ir įmaišydavo; dabar tik piratus į kaladės apačią', set: patch({ target: 'ownPlayer', requiresSelection: false, triggerFaction: PIRATAI, deckBottom: true }) },
  { name: 'Morganas Greivsas', why: 'gaudavo aukos gyvybes; dabar jos ataką', set: patch({}, 0, dyn('destroyedTargetsAtk')) },
  { name: 'Kulvinas Kirvarža', why: 'veikė puolant bet ką; dabar tik žaidėją', set: patch({ attackOn: 'player' }) },
  { name: 'Kapitonas Juodragis', why: 'traukdavo puolant bet ką; dabar tik padarą', set: patch({ attackOn: 'unit' }) },
  { name: 'Gylis Paslaptingasis', why: 'reagavo, kai priešas GAUNA aukso; dabar kai auksas pavagiamas', set: patch({ trigger: 'onAnyGoldLoss' }, 0, { trigger: 'onAnyGoldLoss' }) },
  // ── Vryhioko gauja ──
  { name: 'Sprogiosios statinės', why: 'sprogdamos žalojo ir artefaktus; dabar tik padarus', set: patch({ target: 'allUnits', targetTypes: undefined, applyToAllTypes: undefined }, 1) },
  { name: 'Sprogmenų dėžutė', why: 'nieko nedarė; dabar tavo padarų atakos į žaidėją dvigubos, po jų padaras sunaikinamas', set: aura({ auraScope: 'friendly', auraPlayerAttackDoubleDoom: true }) },
  { name: 'Goblinų įniršis', why: 'stiprino visus; dabar tik goblinus', set: patch({ targetFaction: GOBLINAI }) },
  { name: 'Gurd’as', why: 'reagavo į bet kurį tavo padarą; dabar į bet kurį gobliną', set: patch({ triggerFaction: GOBLINAI, triggerSide: 'any' }) },
  { name: 'Vrold’as', why: 'žalojo du atsitiktinius; dabar šalia taikinio esančius', set: maps(m(ATK, 'damage', 2, 'enemyUnit', { ...dyn('sourceAtk'), attackOn: 'unit', useAttackTarget: true, adjacent: 'only' })) },
  { name: 'Zabelx’as', why: 'papildomai davė +1 ataką, kurios kortoje nėra', set: aura({ auraAttack: undefined }) },
  { name: "Lignag'as garsusis", why: 'nieko nedarė', set: maps(m(KS, 'buffAttack', 1, 'allOwnUnits', { targetFaction: GOBLINAI }), m(KS, 'coinStrikePlayer', 1, 'allOwnUnits', { targetFaction: GOBLINAI })) },
  { name: 'Vramaarx’as', why: 'veikė puolant bet ką; dabar tik padarą', set: patch({ attackOn: 'unit' }) },
  { name: "Guknuk'as Baliauninkas", why: 'raudona išmesdavo rankos kortą; dabar tinka tik ištrauktam padarui', set: maps(m(PN, 'coinFlip', 1, 'self', { coinGreen: [m(PN, 'drawAndSummon', 1, 'ownPlayer', { drawUnitTo: 'summon', drawRest: 'hand' })], coinRed: [m(PN, 'drawAndSummon', 1, 'ownPlayer', { drawUnitTo: 'discard', drawRest: 'hand' })] })) },
  { name: 'Sramk’as', why: 'kortoje Pasišaipymas, žaidime buvo Sprintas', set: all(kw('taunt'), () => ({ synergy: undefined })) },
  { name: 'Magmos granata', why: null, set: type('fire') },
  { name: 'Ledo spindulys', why: null, set: type('ice') },
  { name: 'Apgaulingos taktikos', why: null, set: type('buff') },
  // ── Demonų orda ──
  { name: 'Tamsos Altorius', why: 'žalojo visus po kiekvieno burto; dabar sustiprinimo burtai vietoj gyvybių daro žalą', set: () => ({ effectMappings: [], passiveAura: { auraScope: 'all', auraBuffSpellHurts: true } }) },
  { name: 'Kankintojo Kirvis', why: 'buvo „neprivalomas“', set: patch({ optional: undefined, requiresSelection: false }) },
  { name: 'Kančių knyga', why: 'žalojo priešą, kai burtą naudoji tu; dabar žalą gauna tas, kas panaudojo burtą', set: maps(m('onAnyCast', 'damage', 3, 'ownPlayer', { triggerSide: 'own' }), m('onAnyCast', 'damage', 3, 'enemyPlayer', { triggerSide: 'enemy' })) },
  { name: 'Demoniška akistata', why: 'visada +5 tau; dabar abiem žaidėjams jų sunaikinto padaro gyvybės', set: maps(m(C, 'destroy', 1, 'enemyUnit', { targetSelect: 'highestCost', then: [m(C, 'heal', 0, 'enemyPlayer', dyn('destroyedTargetsHp'))] }), m(C, 'destroy', 1, 'ownUnit', { targetSelect: 'highestCost', then: [m(C, 'heal', 0, 'ownPlayer', dyn('destroyedTargetsHp'))] })) },
  { name: 'Gyvasties išsiurbimas', why: 'stiprino bet kurį; dabar tik demoną', set: all(type('buff'), patch({}, 0, { targetFaction: DEMONAI })) },
  { name: 'Demoniška įžvalga', why: 'tik parodydavo; dabar kortas gali sudėlioti norima tvarka', set: maps(m(C, 'arrangeEnemyDeckTop', 5, 'ownPlayer')) },
  { name: 'Kryžkėlės Demonas', why: 'prikeldavo bet kurį; dabar tik demoną', set: patch({ summonFaction: DEMONAI }) },
  { name: 'Didžioji Aelotės menė', why: 'nieko nedarė; dabar burtai ir reakcijos grįžta į kaladę, prakeiksmai – į aukos kaladę', set: (g) => ({ fieldEffectConfig: { ...(g.fieldEffectConfig ?? {}), passive: { ...(g.fieldEffectConfig?.passive ?? {}), recycleSpells: true } } }) },
  { name: 'Gazzar’a', why: 'gydėsi, o ne gaudavo +2 gyvybes', set: patch({ effect: 'buffHealth' }) },
  { name: 'Dolgid’as', why: 'gaudavo aukos gyvybes; dabar jos ataką', set: patch({}, 0, dyn('destroyedTargetsAtk')) },
  { name: 'Riglek’as', why: 'veikė puolant bet ką; dabar tik padarą', set: patch({ attackOn: 'unit' }) },
  { name: 'Regnaras Mėgdžiotojas', why: 'kopijavo ir iš tavo kapinyno; dabar tik iš priešo', set: patch({ copyFromSide: 'enemy' }) },
  { name: 'Velnio advokatas', why: 'nieko nedarė; dabar perima tavo žaidėjo žalą', set: () => ({ passiveAura: { auraScope: 'friendly', auraTankPlayer: true } }) },
  { name: 'Rajūnas Pak-erael’is', why: 'augdavo kaskart, kai priešas ištraukia prakeiksmą; dabar savo ėjimo pradžioje gali sunaikinti prakeiksmą jo kaladėje ir gauti +3/+3', set: maps(m(START, 'chooseEffect', 1, 'self', { condition: { source: 'enemyDeckCurses', op: 'gte', value: 1 }, chooseOne: [
    { label: 'Sunaikinti prakeiksmą: +3/+3', mappings: [m(START, 'destroyCurse', 1, 'enemyPlayer', { then: [m(START, 'buffAttack', 3, 'selfUnit'), m(START, 'buffHealth', 3, 'selfUnit')] })] },
    { label: 'Palikti prakeiksmą', mappings: [] }] })) },
  // ── Prakeiksmai ──
  { name: 'Šnabždėjimas po oda', why: 'esant lygiosioms kliūdavo vienam; dabar visiems', set: maps(m(PRAK, 'debuffAttack', 1, 'enemyUnit', { targetSelect: 'highestAtk', selectTies: true })) },
  { name: 'Juodieji pirštai', why: 'nieko nedarė; dabar auka renkasi: parodyti ranką arba po 1 žalos už kortą', set: maps(m(PRAK, 'chooseEffect', 1, 'enemyPlayer', { chooseBy: 'opponent', chooseOne: [
    { label: 'Parodyti ranką', mappings: [m(PRAK, 'revealHand', 1, 'enemyPlayer')] },
    { label: 'Po 1 žalos už kiekvieną rankos kortą', mappings: [m(PRAK, 'damage', 0, 'enemyPlayer', dyn('enemyHandCards'))] }] })) },
  { name: 'Siela ant kabliuko', why: 'nerasdavo „Impas“, nes jis kainuoja 200, o riba buvo 100', set: patch({ summonCostMin: undefined, summonCostMax: undefined }) },
  { name: 'Kraujo duoklė', why: 'žalojo visada; dabar tik jei auka tą ėjimą išleidžia visą auksą', set: maps(m(PRAK, 'goldEmptyPenalty', 2, 'enemyPlayer')) },
  { name: 'Ritualinis paaukojimas', why: 'jei aukos padarų nėra, nieko nevykdavo; dabar žaidėjui −3', set: patch({ requiresSelection: false, noTargetThen: [m(PRAK, 'damage', 3, 'enemyPlayer')] }) },
  { name: 'Belzatoro akis', why: 'rodė kaladę; dabar aukos ranką', set: maps(m(PRAK, 'revealHand', 1, 'enemyPlayer')) },
  { name: 'Pragaro sutartis', why: 'atimdavo 100 aukso; dabar kita aukos korta brangesnė 100', set: maps(m(PRAK, 'cardCostMod', 1, 'enemyPlayer', { costModAppliesTo: 'opponent', costModCardType: 'any', costModDelta: 100 })) },
  // ── Inkvizicijos legionas ──
  { name: 'Inkvizicijos knyga', why: 'stiprino visus; dabar tik inkvizicijos padarus', set: patch({ targetFaction: INKVIZICIJA }, 0, { targetFaction: INKVIZICIJA }) },
  { name: 'Šventasis raštas', why: 'davė +2 gyvybes po burto; dabar tavo sustiprinimo burtai suveikia 2 kartus', set: () => ({ effectMappings: [], passiveAura: { auraScope: 'friendly', auraSpellTwiceType: 'buff' } }) },
  { name: 'Pranašo kryžius', why: 'padaras buvo atsitiktinis; dabar renkiesi', set: maps(m(START, 'buffHealth', 3, 'ownUnit', sel)) },
  { name: 'Dieviškoji aušra', why: 'gydė tik 5 ir nestiprino; dabar pilnai ir +1/+1 už kiekvieną atstatytą gyvybę', set: maps(m('onPlay', 'heal', 99, 'allOwnUnits', { targetWoundedOnly: true, healThenBuff: true })) },
  { name: 'Angeliška apsauga', why: null, set: type('buff') },
  { name: 'Šventasis išvalymas', why: null, set: type('fire') },
  { name: 'Atsitraukimas', why: 'Magiško skydo negaudavo; dabar gaus kitą kartą iškviestas', set: maps(m('onPlay', 'returnToHand', 1, 'ownUnit', { ...sel, shieldNextSummon: true })) },
  { name: 'Pranašystė', why: 'rodė kaladės viršų; dabar priešo rankos kortas', set: maps(m('onPlay', 'revealHand', 1, 'enemyPlayer')) },
  { name: 'Šventintas vanduo', why: 'nebuvo sinergijos; dabar su inkvizicijos padaru +10', set: maps(m('onPlay', 'buffHealth', 5, 'ownPlayer', { condition: { source: 'ownUnits', op: 'eq', value: 0, factionId: INKVIZICIJA } }), m('onPlay', 'buffHealth', 10, 'ownPlayer', { condition: { source: 'ownUnits', op: 'gte', value: 1, factionId: INKVIZICIJA } })) },
  { name: 'Angeliškas švytėjimas', why: null, set: type('buff') },
  { name: 'Šventoji rykštė', why: null, set: type('lightning') },
  { name: 'Teodoras Ateljukas', why: 'iškviestas padaras negaudavo Magiško skydo', set: (g) => ({ effectMappings: [{ ...g.effectMappings[0], then: [m(PN, 'shield', 1, 'ownUnit', { targetSummoned: true })] }] }) },
  { name: 'Bunikardas Vaga', why: 'tiko bet kuris padaras; dabar tik kitas inkvizicijos', set: patch({ condition: { source: 'ownUnits', op: 'gte', value: 2, factionId: INKVIZICIJA } }) },
  { name: 'Žemigijus Tolietis', why: 'reagavo į gydymą; dabar į sustiprinimo burtą ant jo', set: maps(m('onAnyCast', 'drawCards', 1, 'ownPlayer', { triggerOnSelfTarget: true, triggerSpellType: 'buff', oncePerTurn: true })) },
  { name: 'Inkvizitorius Madielius', why: 'papildomai žalojo priešą, nors kortoje to nėra', set: () => ({ effectMappings: [] }) },
  { name: 'Sieloras', why: 'skaičiavo visas kapinyno kortas; dabar tik padarus', set: patch(dyn('ownGraveyardUnits')) },
  { name: 'Tėvas Konstancijus', why: 'augdavo po kiekvieno burto (+1/+3); dabar +1/+1, kai tavo padaras gauna Magišką skydą', set: maps(m('onAnyStatus', 'buffAttack', 1, 'selfUnit', { triggerSide: 'own', triggerStatus: 'shield', then: [m('onAnyStatus', 'buffHealth', 1, 'selfUnit')] })) },
  { name: 'Bažnyčios šauklys', why: 'stiprino visus; dabar tik inkvizicijos padarus', set: patch({ targetFaction: INKVIZICIJA }) },
  { name: 'Inkvizicijos riteris', why: 'reagavo į visus tavo sustiprinimo burtus; dabar tik į panaudotus ant jo', set: patch({ triggerOnSelfTarget: true }) },
  { name: 'Vilijus Morifadzė', why: 'skydą gaudavo nuo bet kokios būsenos; dabar tik nuo Magiško skydo', set: patch({ triggerStatus: 'shield' }) },
  // ── Šviesos pulkas ──
  { name: 'Įšventinimo kalavijas', why: 'reagavo į visus; dabar tik į padarus su Pasišaipymu', set: patch({ triggerKeyword: 'taunt' }) },
  { name: 'Heilderbergo bokštas', why: 'neveikė ir turėjo 3 gyvybes', hp: 10, set: maps(m('onAnyAttack', 'damage', 1, 'allEnemyUnits', { triggerSide: 'enemy', attackOn: 'unit', triggerKeyword: 'taunt' })) },
  { name: 'Garbės šalmas', why: 'tiko bet kuriam ir turėjo 3 gyvybes; dabar pasirinktam su Pasišaipymu', hp: 7, set: patch({ targetHasStatus: 'taunt' }) },
  { name: 'Kontrpuolimas', why: 'tik traukė ŽMK; dabar sužeisti tavo padarai šį ėjimą padarus gali pulti 2 kartus', set: all(type('buff'), maps(m('onPlay', 'extraAttacks', 1, 'allOwnUnits', { targetWoundedOnly: true, extraAtkUnitsOnly: true }))) },
  { name: 'Garbės priesaika', why: null, set: type('buff') },
  { name: 'Riterių mobilizacija', why: 'iškviesdavo pirmus rankos padarus; dabar tik ištrauktus, kitos kortos – į kaladę', set: maps(m('onPlay', 'drawAndSummon', 3, 'ownPlayer', { drawRest: 'deck' })) },
  { name: 'Pulko sargyba', why: 'iškviesdavo pirmą rankos padarą; dabar tik ištrauktus, kitos kortos – į kaladę', set: maps(m('onPlay', 'drawAndSummon', 2, 'ownPlayer', { drawRest: 'deck' })) },
  { name: 'Miestiečių minia', why: null, set: type('buff') },
  { name: 'Strėlių lietus', why: 'suveikdavo kartą; dabar kartojasi, kol žūsta bent vienas padaras', set: maps(m('onPlay', 'damage', 1, 'allUnits', { repeatUntilKill: true, then: [m('onPlay', 'poison', 1, 'allUnits')] })) },
  { name: 'Magnusas Justinijus', why: 'veikė nuo tavo burtų ir išmesdavo pigiausią; dabar nuo priešo burtų, aklai', set: maps(m('onAnyCast', 'discard', 1, 'enemyPlayer', { triggerSide: 'enemy', discardChooser: 'blind' })) },
  { name: 'Doriana Ugningoji', why: 'visada +6; dabar +3 už kiekvieną sunaikintą', set: (g) => ({ effectMappings: [{ ...g.effectMappings[0], then: [m(KS, 'buffHealth', 3, 'selfUnit')] }, m(KS, 'destroy', 1, 'ownUnit', { ...sel, then: [m(KS, 'buffHealth', 3, 'selfUnit')] })] }) },
  { name: 'Seras Goldbergeris', why: 'nieko nedarė ir neturėjo Pasišaipymo; dabar pasirinktas padaras vienu smūgiu patiria iki 3', set: all(kw('taunt'), maps(m(KS, 'capDamage', 3, 'ownUnit', sel))) },
  { name: 'Šviesos sargybinis', why: 'neturėjo Pasišaipymo', set: kw('taunt') },
  { name: 'Kapitonas Arnulfas', why: 'reagavo į bet kurio priešo padaro žūtį ir stiprino visus; dabar tik į puolančio, stiprina pulką', set: patch({ triggerDiedAttacking: true, targetFaction: PULKAS }, 0, { targetFaction: PULKAS }) },
  { name: 'Bernardas Gynėjas', why: 'neveikė; dabar +2/+2 ir Pasišaipymas, kol lauke yra kitas tavo padaras', set: () => ({ effectMappings: [], synergy: { withAny: true, buffAttack: 2, buffHealth: 2, keywords: ['taunt'] } }) },
  { name: 'Matihilda', why: 'iškviesdavo „Riterį“ iš kaladės; dabar traukia kortą ir ją iškviečia, jei tai padaras su Pasišaipymu', set: maps(m(KS, 'drawAndSummon', 1, 'ownPlayer', { drawRest: 'hand', drawSummonKeyword: 'taunt' })) },
  { name: 'Ordino ietininkas', why: 'gaudavo išliekantį skydą; dabar puldamas negauna atgalinės žalos', set: () => ({ effectMappings: [], noRetaliationDamage: true }) },
  { name: 'Gisela', why: 'tiko bet kuriam; dabar tik padarui su Pasišaipymu', set: patch({ targetHasStatus: 'taunt' }) },
  { name: 'Helga', why: 'nieko nedarė; dabar pasirinktam suteikia Pasišaipymą', set: maps(m(KS, 'taunt', 1, 'ownUnit', sel)) },
  { name: 'Sunkusis riteris', why: 'Pasišaipymą turėjo visada; dabar tik kai jų lauke du', set: () => ({ keywords: undefined, synergy: { withNames: 'Sunkusis riteris', keywords: ['taunt'] } }) },
  { name: 'Sumting wong', why: 'neturėjo Pasišaipymo', set: kw('taunt') },
  // ── Mistikos melodija ──
  { name: 'Magiškas portalas', why: 'turėjo 3 gyvybes', hp: 5, set: () => ({}) },
  { name: 'Apokaliptinė audra', why: null, set: type('lightning') },
  { name: 'Kamuolinis žaibas', why: 'neapsvaigino ir netiko artefaktui ar čempionui', set: all(type('lightning'), (g) => {
    const x = { ...sel, targetTypes: ['enemyUnit', 'enemyArtifact', 'enemyChampion'] }, stun = m('onPlay', 'stun', 1, 'enemyUnit', same)
    return { effectMappings: [{ ...g.effectMappings[0], ...x, then: [stun, { ...g.effectMappings[0].then.find((t) => t.effect === 'damage'), ...x, then: [stun] }] }] } }) },
  { name: 'Magiški atradimai', why: 'kortas išmesdavo; dabar įmaišai 2 pasirinktas ir trauki 3', set: maps(m('onPlay', 'handToDeck', 2, 'ownPlayer', { drawAfter: 3 })) },
  { name: 'Žaibo iškrova', why: 'rinkaisi 3 taikinius; dabar vieną ir kliūna šalia esantiems', set: patch({ hitCount: undefined, adjacent: 'also' }) },
  { name: 'Aptikti magiją', why: 'traukė vieną bet kokią; dabar traukia, kol ištraukia burtą', set: maps(m('onPlay', 'drawCards', 1, 'ownPlayer', { drawUntilType: 'spell' })) },
  { name: 'Jorūnė Tamsa', why: 'išmesdavo pigiausią; dabar aklai', set: patch({ discardChooser: 'blind' }) },
  { name: 'Zefiksas Kulternis', why: 'netiko artefaktui', set: patch({ targetTypes: ['enemyUnit', 'enemyArtifact'] }) },
  { name: 'Eustachijus Silas', why: 'degino atsitiktinį po bet kurio burto; dabar tik po ugnies ir tą patį taikinį', set: maps(m('onAnyCast', 'burn', 1, 'enemyUnit', { triggerSide: 'own', triggerSpellType: 'fire', useSpellTargets: true })) },
  { name: 'Germundas Dringis', why: 'žurnale rodė neveikiantį papildomą priedą', set: () => ({ effectMappings: [] }) },
  { name: 'Ilfas Kintas', why: 'žurnale rodė neveikiantį papildomą priedą', set: () => ({ effectMappings: [] }) },
  { name: 'Servina Sidabrė', why: 'žurnale rodė neveikiantį papildomą priedą', set: () => ({ effectMappings: [] }) },
  { name: 'Milfredas Senasis', why: 'žurnale rodė neveikiantį papildomą priedą', set: () => ({ effectMappings: [] }) },
  { name: 'Milva Sarvilė', why: 'duodavo bet kokią kortą, net iš kapinyno; dabar burtą iš kaladės', set: maps(m(KS, 'tutorToHand', 1, 'ownPlayer', { tutorZone: 'deck', tutorCardType: 'spell' })) },
  { name: 'Atgalinis smūgis', why: 'reagavo į visas atakas; dabar tik į žaidėją: puolėjas sunaikinamas, jo žala grįžta priešui', set: all(type('lightning'), maps(m('onAnyAttack', 'reflectToAttacker', 1, 'enemyUnit', { triggerSide: 'enemy', attackOn: 'player' }))) },
  { name: 'Sprogstanti magija', why: 'kliūdavo vienam; dabar visiems priešo padarams ir artefaktams', set: all(type('lightning'), patch({ applyToAllTypes: true })) },
  { name: 'Bandos jausmas', why: 'reagavo į visas atakas; dabar tik į žaidėją', set: patch({ attackOn: 'player' }) },
  { name: 'Gynybinė aura', why: 'davė skydą ir −1 gyvybę; dabar perpus sumažina puolamo padaro žalą', set: maps(m('onAnyAttack', 'attackDamageMod', 1, 'self', { triggerSide: 'enemy', attackOn: 'unit', attackMult: 0.5 })) },
  { name: 'Paslėpta galia', why: 'reagavo į visas atakas; dabar tik kai puolamas padaras', set: patch({ attackOn: 'unit' }) },
  // ── Neutralios ──
  { name: 'Liepsnos antspaudas', why: null, set: type('fire') },
  { name: 'Stovyklavietės laužas', why: 'nuimdavo sušaldymą priešo padarui; dabar pasirinktam bet kuriam', set: patch({ target: 'anyUnit' }) },
  { name: 'Keistos šviesos', why: 'papildomas +1/+2 dviem visada; dabar +1/+1 visiems, jei turi ne daugiau kaip 2 padarus', set: maps(m(C, 'buffHealth', 2, 'allOwnUnits'), buff(C, 1, 1, 'allOwnUnits', { condition: { source: 'ownUnits', op: 'lte', value: 2 } })) },
  { name: 'Ugninė valia', why: 'nieko nedarė; dabar pasirinktas padaras šį ėjimą puola 2 kartus be atgalinės žalos', set: () => ({ spellType: 'buff', extraAttacks: undefined, effectMappings: [m(C, 'extraAttacks', 1, 'ownUnit', { ...sel, extraAtkNoRetaliation: true })] }) },
  { name: 'Kabum!', why: null, set: type('fire') },
  { name: 'Relikto išardymas', why: 'leido naikinti ir savo artefaktą; dabar tik priešo', set: patch({ targetTypes: ['enemyArtifact'] }) },
  { name: 'Baronas Draganis', why: 'iškviesdavo ir iš kaladės; dabar tik pasirinktą iš rankos', set: patch({ summonZones: ['hand'], summonChoose: true }) },
  { name: 'Grafas Liuteris', why: 'grąžindavo pilnomis gyvybėmis; dabar su 1', set: patch({ reviveHp: 1 }) },
  { name: 'Kalnų trolis', why: 'neturėjo Pasišaipymo', set: kw('taunt') },
  { name: 'Kojos spastai', why: 'apsvaigindavo; dabar nutildo', set: patch({ effect: 'silence' }) },
]

const FX = ['projectile', 'sound', 'animation', 'fxImpact', 'fxAoe', 'note']
/** Naujam mapping'ui paliekami seno toje pačioje vietoje vaizdo ir garso nustatymai. */
const keepFx = (neu, old) => neu.map((e, i) => ({ ...Object.fromEntries(FX.filter((k) => old?.[i]?.[k] != null).map((k) => [k, old[i][k]])), ...e, ...(e.then ? { then: keepFx(e.then, old?.[i]?.then) } : {}) }))
const clean = (o) => JSON.parse(JSON.stringify(o))   // undefined laukai dingsta
export function apply(card, gameplay) {
  const { needsEffectMapping, ...g } = gameplay ?? {}
  const x = card.set(g)
  return clean({ ...g, ...x, ...(x.effectMappings ? { effectMappings: keepFx(x.effectMappings, g.effectMappings) } : {}) })
}
