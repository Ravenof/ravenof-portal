// 939: čempionų kortos pagal kortų paveikslų tekstus. F = frakcijos id (goblinams).
const T = 'onChampionSkill'
const m = (effect, value, target, x = {}) => ({ effect, value, target, trigger: T, requiresSelection: false, ...x })
const sel = { requiresSelection: true }, same = { sameTarget: true }, till = { buffDuration: 'untilNextTurn' }

const ledas = (hp) => [m('buffHealth', hp, 'ownUnit', { ...sel, projectile: 'freezeBurst', sound: 'freeze', then: [m('shield', 1, 'ownUnit', same)] })]
const smugis = (n, dmg) => [m('stun', 1, 'enemyUnit', { ...sel, projectile: 'lightning', sound: 'attack', ...(n > 1 ? { hitCount: n } : {}), then: [m('damage', dmg, 'enemyUnit', same)] })]
const oda = (atk) => [m('taunt', 1, 'selfUnit', { ...till, projectile: 'healingGlow', sound: 'spellCast', then: [m('shield', 1, 'selfUnit', till), ...(atk ? [m('buffAttack', atk, 'selfUnit', { ...till, onlyDefending: true })] : [])] })]
const prigimtis = (hp, dmg, tyla) => [m('buffHealth', hp, 'ownUnit', { ...sel, projectile: 'healingGlow' }), m('damage', dmg, 'enemyUnit', { ...sel, projectile: 'fireball', ...(tyla ? { then: [m('silence', 1, 'enemyUnit', same)] } : {}) })]
const bomba = (zalia, raudona, dega) => [m('coinFlip', 1, 'enemyUnit', { ...sel, projectile: 'fireball',
  coinGreen: [m('damage', zalia, 'enemyUnit', { ...sel, projectile: 'fireball', ...(dega ? { then: [m('burn', 1, 'enemyUnit', same)] } : {}) })],
  coinRed: [m('damage', raudona, 'ownChampion')] })]
const parakas = (atk, F) => [m('buffAttack', atk, 'allOwnUnits', { targetFaction: F }), m('debuffHealth', 1, 'allOwnUnits', { targetFaction: F })]
const lietus = [m('coinFlip', 1, 'self', { coinGreen: [m('damage', 4, 'allEnemyUnits')], coinRed: [m('damage', 2, 'allUnits')] })]

/** skills: { gebėjimo indeksas: { name?, goldCost?, mappings } } – keičiami tik išvardyti; kiti lieka kaip yra. */
export const PLAN = (F) => ({
  lisarijus: { re: /lisarij/i, group: 'archimagas-lisarijus', phases: [
    { lt: 'Padaro -2 ♥ pasirinktam priešo padarui.', en: 'Deals 2 damage to a chosen enemy creature.', skills: {} },
    { lt: 'Padaro -2 ♥ ir apsvaigina pasirinktą priešo padarą. Suteikia +2 ♥ ir Magiškąjį skydą pasirinktam savo padarui.', en: 'Deals 2 damage to a chosen enemy creature and stuns it. Gives +2 health and Magic Shield to a chosen friendly creature.',
      skills: { 1: { mappings: ledas(2) } } },
    { lt: 'Padaro -4 ♥ ir apsvaigina pasirinktą priešo padarą. Suteikia +4 ♥ ir Magiškąjį skydą pasirinktam savo padarui. Už 400 aukso sušaldo visus priešo padarus ir padaro jiems po -1 ♥.', en: 'Deals 4 damage to a chosen enemy creature and stuns it. Gives +4 health and Magic Shield to a chosen friendly creature. For 400 gold, freezes all enemy creatures and deals 1 damage to each.',
      skills: { 1: { mappings: ledas(4) }, 2: { goldCost: 400, mappings: [m('freeze', 1, 'allEnemyUnits', { projectile: 'freezeBurst', sound: 'freeze', then: [m('damage', 1, 'allEnemyUnits')] })] } } },
  ] },
  golemas: { re: /^dorianos golem/i, group: 'dorianos-golemas', phases: [
    { lt: 'Apsvaigina pasirinktą priešo padarą.', en: 'Stuns a chosen enemy creature.', skills: {} },
    { lt: 'Apsvaigina pasirinktą priešo padarą ir padaro jam -1 ♥. Įgyja Pasišaipymą ir Magiškąjį skydą iki kito savo ėjimo pradžios.', en: 'Stuns a chosen enemy creature and deals 1 damage to it. Gains Taunt and Magic Shield until the start of your next turn.',
      skills: { 0: { mappings: smugis(1, 1) }, 1: { name: 'Akmeninė oda', mappings: oda(0) } } },
    { lt: 'Apsvaigina 2 pasirinktus priešo padarus ir padaro jiems po -2 ♥. Įgyja Pasišaipymą ir Magiškąjį skydą iki kito savo ėjimo pradžios, gindamasis turi 2 ataką. Už 400 aukso sunaikina po 1 padarą abiejose kovos lauko pusėse ir už kiekvieną atsistato +3 ♥.', en: 'Stuns 2 chosen enemy creatures and deals 2 damage to each. Gains Taunt and Magic Shield until the start of your next turn and has 2 attack while defending. For 400 gold, destroys 1 creature on each side of the battlefield and restores 3 health for each.',
      skills: { 0: { mappings: smugis(2, 2) }, 1: { name: 'Akmeninė oda', mappings: oda(2) },
        2: { name: 'Dorianos įsakymas', goldCost: 400, mappings: ['ownUnit', 'enemyUnit'].map((t) => m('destroy', 1, t, { ...sel, projectile: 'arrow', then: [m('heal', 3, 'selfUnit')] })) } } },
  ] },
  juodasmakris: { re: /juodasmakr/i, group: 'kapitonas-juodasmakris', phases: [
    { lt: 'Priešininkas kito savo ėjimo pradžioje netenka 100 aukso.', en: 'Your opponent loses 100 gold at the start of their next turn.', skills: {} },
    { lt: 'Priešininkas kito savo ėjimo pradžioje netenka 100 aukso, tu gauni 100 aukso. Suteikia pasirinktam draugiškam padarui +2 ataką ir Sprintą.', en: 'Your opponent loses 100 gold at the start of their next turn; you gain 100 gold. Gives a chosen friendly creature +2 attack and Sprint.', skills: {} },
    { lt: 'Priešininkas kito savo ėjimo pradžioje netenka 200 aukso, tu gauni 200 aukso. Suteikia pasirinktam draugiškam padarui +3 ataką ir Sprintą. Už 400 aukso padaro 10 atakų po -1 ♥ pasirinktiems priešo padarams ir artefaktams.', en: 'Your opponent loses 200 gold at the start of their next turn; you gain 200 gold. Gives a chosen friendly creature +3 attack and Sprint. For 400 gold, makes 10 attacks of 1 damage against chosen enemy creatures and artifacts.',
      skills: { 2: { goldCost: 400, mappings: [m('damage', 1, 'enemyUnit', { ...sel, targetTypes: ['enemyUnit', 'enemyArtifact'], hitCount: 10, repeatHits: true, projectile: 'fireball' })] } } },
  ] },
  galdrianas: { re: /galdrian/i, group: 'nefilimas-galdrianas', phases: [
    { lt: 'Suteikia +1 ♥ pasirinktam savo padarui. Padaro -1 ♥ pasirinktam priešo padarui.', en: 'Gives +1 health to a chosen friendly creature. Deals 1 damage to a chosen enemy creature.', skills: { 0: { mappings: prigimtis(1, 1, false) } } },
    { lt: 'Suteikia +1 ♥ pasirinktam savo padarui. Padaro -2 ♥ ir nutildo pasirinktą priešo padarą. Suteikia Magiškąjį skydą pasirinktam savo padarui.', en: 'Gives +1 health to a chosen friendly creature. Deals 2 damage to a chosen enemy creature and silences it. Gives Magic Shield to a chosen friendly creature.', skills: { 0: { mappings: prigimtis(1, 2, true) } } },
    { lt: 'Suteikia +2 ♥ pasirinktam savo padarui. Padaro -3 ♥ ir nutildo pasirinktą priešo padarą. Suteikia Magiškąjį skydą 2 pasirinktiems savo padarams arba čempionui. Už 400 aukso visiems tavo padarams suteikia pilnas gyvybes ir Magiškąjį skydą.', en: 'Gives +2 health to a chosen friendly creature. Deals 3 damage to a chosen enemy creature and silences it. Gives Magic Shield to 2 chosen friendly creatures or your champion. For 400 gold, restores all your creatures to full health and gives them Magic Shield.', skills: { 0: { mappings: prigimtis(2, 3, true) } } },
  ] },
  prazaras: { re: /^prazaras i/i, group: 'prazaras-pirmasis', phases: [
    { lt: 'Užnuodija 2 pasirinktus priešo padarus.', en: 'Poisons 2 chosen enemy creatures.', skills: {} },
    { lt: 'Užnuodija 2 pasirinktus priešo padarus ir padaro jiems po -1 ♥. Iš kapinyno į kovos lauką iškviečia 1 pasirinktą padarą, kurio kaina iki 300 aukso.', en: 'Poisons 2 chosen enemy creatures and deals 1 damage to each. Summons 1 chosen creature costing up to 300 gold from your graveyard.', skills: {} },
    { lt: 'Užnuodija 2 pasirinktus priešo padarus ir padaro jiems po -2 ♥. Iš kapinyno į kovos lauką iškviečia 1 pasirinktą padarą, kurio kaina iki 400 aukso. Už 400 aukso iš kapinyno iškviečia 4 „Zombis“ ir suteikia jiems Pasišaipymą.', en: 'Poisons 2 chosen enemy creatures and deals 2 damage to each. Summons 1 chosen creature costing up to 400 gold from your graveyard. For 400 gold, summons 4 "Zombies" from your graveyard and gives them Taunt.',
      skills: { 1: { mappings: [m('summonFromGraveyard', 1, 'ownUnit', { summonChoose: true, summonCostMax: 400, projectile: 'fireball', sound: 'attack' })] },
        2: { goldCost: 400, mappings: [m('summonAdvanced', 1, 'self', { summonZones: ['discard'], summonCount: 4, summonChoose: true, summonNames: 'Zombis, Skausmo šauklys, Zordakas Brutalusis', then: [m('taunt', 1, 'allOwnUnits', { targetSummoned: true })] })] } } },
  ] },
  zertahulas: { re: /zertahul/i, group: 'zertahulas-paskutinysis', phases: [
    { lt: 'Įmaišo 1 prakeiksmą į priešininko kaladę.', en: 'Shuffles 1 curse into your opponent\'s deck.', skills: {} },
    { lt: 'Įmaišo 1 prakeiksmą į priešininko kaladę ir padaro priešininkui -1 ♥. Iš kaladės, rankos arba kapinyno iškviečia 1 „Impas“.', en: 'Shuffles 1 curse into your opponent\'s deck and deals 1 damage to them. Summons 1 "Imp" from your deck, hand or graveyard.', skills: {} },
    { lt: 'Įmaišo 2 prakeiksmus į priešininko kaladę ir padaro priešininkui -2 ♥. Iš kaladės, rankos arba kapinyno iškviečia 2 „Impas“. Už 400 aukso sunaikina 2 atsitiktines priešininko rankos kortas ir įmaišo 2 prakeiksmus.', en: 'Shuffles 2 curses into your opponent\'s deck and deals 2 damage to them. Summons 2 "Imps" from your deck, hand or graveyard. For 400 gold, destroys 2 random cards in your opponent\'s hand and shuffles in 2 curses.',
      skills: { 2: { goldCost: 400, mappings: [m('discard', 2, 'enemyPlayer', { discardChooser: 'blind' }), m('triggerCurse', 2, 'enemyPlayer')] } } },
  ] },
  skragas: { re: /skrag/i, group: 'inzinierius-skragas', phases: [
    { lt: 'Mesk monetą: žalia – padaro -2 ♥ pasirinktam priešo padarui, raudona – -2 ♥ tavo čempionui.', en: 'Flip a coin: green – deal 2 damage to a chosen enemy creature, red – 2 damage to your champion.',
      skills: { 0: { name: 'Nestabili bomba', mappings: bomba(2, 2, false) } } },
    { lt: 'Mesk monetą: žalia – padaro -3 ♥ ir padega pasirinktą priešo padarą, raudona – -3 ♥ tavo čempionui. Visi tavo Vryhioko gaujos padarai įgyja +2 ataką ir -1 ♥.', en: 'Flip a coin: green – deal 3 damage to a chosen enemy creature and set it on fire, red – 3 damage to your champion. All your Vryhiok Pack creatures gain +2 attack and -1 health.',
      skills: { 0: { name: 'Nestabili bomba', mappings: bomba(3, 3, true) }, 1: { name: 'Parakas visiems', mappings: parakas(2, F) } } },
    { lt: 'Mesk monetą: žalia – padaro -5 ♥ ir padega pasirinktą priešo padarą, raudona – -4 ♥ tavo čempionui. Visi tavo Vryhioko gaujos padarai įgyja +3 ataką ir -1 ♥. Už 400 aukso mesk monetą: žalia – padaro -4 ♥ visiems priešo padarams, raudona – -2 ♥ visiems padarams.', en: 'Flip a coin: green – deal 5 damage to a chosen enemy creature and set it on fire, red – 4 damage to your champion. All your Vryhiok Pack creatures gain +3 attack and -1 health. For 400 gold flip a coin: green – deal 4 damage to all enemy creatures, red – 2 damage to all creatures.',
      skills: { 0: { name: 'Nestabili bomba', mappings: bomba(5, 4, true) }, 1: { name: 'Parakas visiems', mappings: parakas(3, F) }, 2: { name: 'Bombų lietus', goldCost: 400, mappings: lietus } } },
  ] },
})
export const GOLD = [300, 600, 900], HP = [6, 9, 12]
