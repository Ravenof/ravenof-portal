// ════════════════════════════════════════════════════════════════════════════
// TUTORIAL V4 — „Naktis prieš Varngradą": replikų šaltinis (LT + EN pagal ID).
// Scenarijus: projekto doc `claude/tutorial-v4-scenarijus.md`.
//
// ID = būsimo balso failo raktas (card-audio/tutorial4/{lt|en}/{id}.mp3).
// BALSO KOL KAS NĖRA (Donato sprendimas 2026-12-17): eilutės rodomos titrais,
// žingsnis laukia pagal teksto ilgį. Pridedant balsą – užtenka įkelti failus
// ir chapters.ts pagalbininkuose įjungti voiceId.
// Balsas niekada nemini piršto ar pelės – tai rodo `objective` (deskText taisyklės).
// ════════════════════════════════════════════════════════════════════════════

export interface V4Line { lt: string; en: string }

/** LT → EN žodynas visiems V4 tekstams (replikos, tikslai, užuominos, etiketės). */
export const V4_EN: Record<string, string> = {}

/** Registruoja LT/EN porą ir grąžina LT (pamokų config'e laikomas LT tekstas). */
export const tr = (lt: string, en: string): string => { V4_EN[lt.trim()] = en; return lt }

const L = (lt: string, en: string): V4Line => { V4_EN[lt.trim()] = en; return { lt, en } }

export const LINES = {
  // ── Prologas. Laužas ──
  'c0-01': L('Trys dienos kelio, ir nė vieno plėšiko. Per ramu, vade. Man tai nepatinka.', 'Three days on the road and not a single bandit. Too quiet, commander. I do not like it.'),
  'c0-e1': L('Skrynelė! Blizga skrynelė! Čiupkit ją, kol senukai miega!', 'A chest! A shiny chest! Grab it while the old ones sleep!'),
  'c0-02': L('Goblinai. Kelkis – šiąnakt mokysies vadovauti greičiau, nei planavau.', 'Goblins. On your feet – tonight you learn to command sooner than I planned.'),
  'c0-03': L('Čia tavo auksas. Pirmą ėjimą turi šimtą, ir už jį samdai karius.', 'This is your gold. On your first turn you have one hundred, and it pays for your fighters.'),
  'c0-04': L('Skaičius kortos kampe – jos kaina. Šitas žvalgas kainuoja lygiai šimtą.', 'The number in the corner of a card is its price. This scout costs exactly one hundred.'),
  'c0-05': L('Paimk jį ir nutempk į mūšio lauką.', 'Pick him up and drag him onto the battlefield.'),
  'c0-06': L('Gerai. Ką tik iškviestas karys šį ėjimą dar nepuola – jam reikia atsikvėpti.', 'Good. A fighter you just summoned cannot attack this turn – he needs to catch his breath.'),
  'c0-07': L('Aukso nebeliko – ir gerai, nes nepanaudotas ėjimo gale vis tiek dingsta. Užbaik ėjimą.', 'No gold left – just as well, since any you do not spend vanishes at the end of the turn. End your turn.'),
  'c0-e2': L('Mano eilė! Bėk, mažasis, bėk prie skrynios!', 'My turn! Run, little one, run for the chest!'),
  'c0-08': L('Naujas ėjimas – jau du šimtai aukso. Kas ėjimą jo vis daugiau, kol pasieksi tūkstantį.', 'A new turn – two hundred gold now. Each turn you get more, up to one thousand.'),
  'c0-09': L('Ir kiekvieno ėjimo pradžioje iš kaladės trauki vieną kortą.', 'And at the start of every turn you draw one card from your deck.'),
  'c0-10': L('Iškviesk misionierių – jam aukso kaip tik užtenka.', 'Summon the missionary – you have just enough gold for him.'),
  'c0-11': L('Matai skaičių prie gaujos vado? Tai jo gyvybės. Nukalk jas iki nulio – ir laimėjai.', 'See the number beside the pack boss? That is his health. Bring it down to zero and you win.'),
  'c0-12': L('Tavo žvalgas jau pailsėjo. Tempk jį tiesiai į gaujos vadą.', 'Your scout is rested. Drag him straight onto the pack boss.'),
  'c0-e3': L('Ai! Jie kandžiojasi! Niekas nesakė, kad jie kandžiojasi!', 'Ow! They bite! Nobody said they bite!'),
  'c0-13': L('Taip ir toliau. Užbaik ėjimą ir stebėk, ką darys jie.', 'Just like that. End your turn and watch what they do.'),
  'c0-14': L('Jie kerta ir tau. Čia tavo gyvybės – keturiasdešimt. Kol jų turi, kova nebaigta.', 'They hit you too. This is your health – forty. While you have any left, the fight goes on.'),
  'c0-15': L('Trys šimtai aukso. Samdyk stipriausią, kokį gali.', 'Three hundred gold. Hire the strongest fighter you can afford.'),
  'c0-16': L('Dabar pulk patį gobliną – tempk misionierių ant jo.', 'Now attack the goblin himself – drag the missionary onto him.'),
  'c0-17': L('Goblinas krito, bet spėjo kirsti atgal. Užpultas padaras visada atsako smūgiu.', 'The goblin fell, but he struck back first. A creature that is attacked always hits back.'),
  'c0-e5': L('Ne! Tas buvo mano pusbrolis!', 'No! That one was my cousin!'),
  'c0-18': L('Kelias laisvas. Visus, kas dar gali pulti, siųsk į vadą.', 'The way is open. Send everyone who can still attack at the leader.'),
  'c0-e4': L('Traukiamės! Traukiamės! Skrynelė prakeikta, sakau jums!', 'Retreat! Retreat! The chest is cursed, I tell you!'),
  'c0-19': L('Pirma pergalė, vade. Gesink laužą – iki aušros dar toli, o kelias tik prasideda.', 'Your first victory, commander. Put out the fire – dawn is far off, and the road has only begun.'),

  // ── 1 skyrius. Tiltas ──
  'c1-e1': L('Stok! Šitas tiltas mano. Vežimas pravažiuoja nemokamai – skrynia lieka pas mane.', 'Halt! This bridge is mine. The wagon passes for free – the chest stays with me.'),
  'c1-01': L('Mara Juodbangė, piratų kapitonė. Kardu ji mosuoja geriau, nei skaičiuoja. Šįkart nugalės tas, kas moka skaityti kortas.', 'Mara Juodbangė, the pirate captain. She swings a blade better than she counts. This time the winner is whoever can read the cards.'),
  'c1-02': L('Pažiūrėk į savo karę iš arčiau. Žvaigždė – tai jos ataka: tiek žalos ji padaro.', 'Take a closer look at your fighter. The star is her attack – the damage she deals.'),
  'c1-03': L('Širdis – jos gyvybės. Kai jų nebelieka, korta keliauja į kapinyną.', 'The heart is her health. When it runs out, the card goes to the graveyard.'),
  'c1-04': L('O tekstas apačioje – ypatingos galios. Bet kurią kortą gali apžiūrėti iš arčiau – pabandyk dabar.', 'And the text below is her special power. You can inspect any card up close – try it now.'),
  'c1-05': L('Matai ženklą ant to plėšiko? Tai Pasišaipymas. Kol jis stovi, privalai pulti jį – kapitonės nepasieksi.', 'See the mark on that raider? That is Taunt. While he stands you must attack him – you cannot reach the captain.'),
  'c1-06': L('Rinkis protingai. Stipresnė karė jį nukirs ir išliks, silpnesnis – kris kartu su juo.', 'Choose wisely. Your stronger fighter will cut him down and survive; the weaker one will fall with him.'),
  'c1-07': L('Abu kirto vienu metu: jis krito, o tavoji liko sužeista. Tai ir yra mainai – skaičiuok juos prieš puldamas.', 'Both struck at once: he fell, and yours is left wounded. That is a trade – count it before you attack.'),
  'c1-e2': L('Drakšly! Tinginy! Vyrai, ant žirgų!', 'Drakšlys, you layabout! Men, to your horses!'),
  'c1-16': L('Misionierių pasilik vietoje – kai jie atsakys, jis atlaikys smūgį už tave. Ne kiekvieną ėjimą verta pulti viskuo. Užbaik ėjimą.', 'Keep the missionary back – when they strike back, he will take the blow for you. Not every turn calls for attacking with everything. End your turn.'),
  'c1-08': L('Raitelis puolė vos pasirodęs. Tai Sprintas – tokie kariai nelaukia kito ėjimo.', 'The rider attacked the moment he arrived. That is Sprint – such fighters do not wait for the next turn.'),
  'c1-e6': L('Cha! Kaip tau mano muitas?', 'Ha! How do you like my toll?'),
  'c1-09': L('O dabar – likimas. Čia guli žalos modifikavimo kortos, trumpai – ŽMK.', 'And now – fate. Here lies the Damage Modifier Deck – DMD for short.'),
  'c1-10': L('Kiekvieną kartą puldamas atverti vieną tokią kortą. Pulk ir žiūrėk.', 'Every time you attack, you flip one of these cards. Attack and watch.'),
  'c1-11': L('Plius vienas – tavo smūgis stipresnis. Būna ir minusų, tad nė vienas smūgis nėra visiškai tikras.', 'Plus one – your blow lands harder. There are minuses too, so no blow is ever quite certain.'),
  'c1-e3': L('Sėkmė! Gryna sėkmė! Mano kortos geresnės!', 'Luck! Pure luck! My cards are better!'),
  'c1-12': L('Nulis! Jo smūgis nuėjo vėjais. Šioje kaladėje slepiasi ir nulis, ir dvigubas smūgis.', 'A zero! His blow hit nothing but air. This deck hides both a zero and a double.'),
  'c1-e5': L('Tas buvo geras vyras! Na, vidutiniškas.', 'That was a good man! Well – an average one.'),
  'c1-13': L('Kapitonė liko be sargybos. Baik tai, vade.', 'The captain has no guard left. Finish this, commander.'),
  'c1-14': L('Dvigubas! Štai kodėl verta pulti net tada, kai skaičiai prieš tave.', 'A double! That is why it is worth attacking even when the numbers are against you.'),
  'c1-e4': L('Gerai, gerai! Važiuokit! Bet tą skrynią dar pamatysiu, girdit?', 'Fine, fine! Drive on! But I will see that chest again, you hear?'),
  'c1-15': L('Tiltas mūsų. Bet ji kažką žinojo apie skrynią... Judam, kol rūkas nesutirštėjo.', 'The bridge is ours. But she knew something about that chest... Move, before the fog thickens.'),

  // ── 2 skyrius. Pelkės rūkas ──
  'c2-01': L('Pelkė. Čia net varnos neskraido. Laikykis arčiau vežimo ir nežiūrėk į vandenį.', 'The marsh. Not even ravens fly here. Stay close to the wagon and do not look into the water.'),
  'c2-e1': L('Kokie šilti... kokie gyvi. Likite, keleiviai. Mano pelkėje vietos užteks visiems.', 'So warm... so alive. Stay, travellers. There is room for everyone in my marsh.'),
  'c2-02': L('Kardais jų visų neiškaposi. Laikas burtams – tai kortos, kurios suveikia iškart ir keliauja į kapinyną.', 'You will not cut them all down with blades. Time for spells – cards that take effect at once and then go to the graveyard.'),
  'c2-03': L('Tempk Ugnies pliūpsnį ant to, kurį nori sudeginti.', 'Drag the Fire Burst onto the one you want to burn.'),
  'c2-07': L('Dabar pulk sargą Emilija. Taip, ji žus – bet pažiūrėk, kas nutiks.', 'Now attack the guard with Emilija. Yes, she will fall – but watch what happens.'),
  'c2-e5': L('Dar viena mano. Ačiū.', 'One more for me. Thank you.'),
  'c2-08': L('Paskutinis noras: žūdama ji atidavė tau kortą. Kai kurių karių mirtis – taip pat ginklas.', 'Last Wish: as she fell, she gave you a card. For some fighters, even death is a weapon.'),
  'c2-09': L('O žuvusieji guli čia, kapinyne. Šioje pelkėje jie ne visada ten ir lieka.', 'The fallen rest here, in the graveyard. In this marsh, they do not always stay there.'),
  'c2-e2': L('Mano vaikai nemiršta, vade. Jie tik prigula.', 'My children do not die, commander. They only lie down for a while.'),
  'c2-04': L('Jų vėl pilna. Kai priešų daug – yra burtų, kurie kerta visiems iškart. Paleisk Tornadą.', 'They are everywhere again. When there are many – some spells strike all of them at once. Unleash the Tornado.'),
  'c2-05': L('Laimei, ir mes turim nekromantą. Jo galia suveikia vos jį iškvietus – tai vadinama Kovos šūksniu.', 'Luckily we have a necromancer of our own. His power triggers the moment he is summoned – that is called a Battlecry.'),
  'c2-17': L('Štai jis. Vos iškviestas, jis prikels du zombius – tik šįkart jie kovos mūsų pusėje.', 'There he is. The moment he is summoned he raises two zombies – and this time they fight on our side.'),
  'c2-18': L('Matai? Du zombiai dabar stovi mūsų pusėje. Taip veikia Kovos šūksnis – viena korta, o karių daugiau.', 'See? Two zombies now stand on our side. That is a Battlecry at work – one card, more fighters.'),
  'c2-06': L('Iškviesk jį ir žiūrėk, kas ateis kartu.', 'Summon him and watch who comes along.'),
  'c2-10': L('Paskutinė gudrybė – reakcija. Padedi ją užverstą, ir ji laukia, kol priešas pats į ją įlips.', 'One last trick – a reaction. You place it face down, and it waits for the enemy to walk right into it.'),
  'c2-11': L('Padėk Liepsnos liežuvius į reakcijų vietą ir užbaik ėjimą.', 'Set the reaction card in the reaction slot and end your turn.'),
  'c2-e3': L('Imkite juos. Tyliai.', 'Take them. Quietly.'),
  'c2-12': L('Spąstai užsitrenkė! Vos ji iškvietė karį, liepsna jį sudegino, o likusi žala nuskriejo tiesiai į ją. Priešas niekada nežino, kas ten guli.', 'The trap has sprung! The moment she summoned a fighter, the flames burned him, and the rest of the damage flew straight at her. The enemy never knows what lies there.'),
  'c2-e6': L('Nieko. Jis jau buvo miręs.', 'No matter. He was dead already.'),
  'c2-13': L('Rūkas sklaidosi. Smok, kol ji nesukvietė naujų.', 'The fog is lifting. Strike before she calls more.'),
  'c2-e4': L('Užteks. Jūs ne maistas – jūs pramoga. Susitiksime ant kalvos.', 'Enough. You are not food – you are sport. We shall meet on the hill.'),
  'c2-14': L('Mirelė, Kapų giedotoja. Tikėjausi, kad ji – tik pasaka. Vieni jos neįveiksim – reikia pagalbos.', 'Mirelė, the Grave Singer. I had hoped she was only a tale. We cannot beat her alone – we need help.'),
  'c2-15': L('Pagrindus jau moki: auksas, kariai, burtai, spąstai. Toliau kelias sunkesnis – bet tu jau ne naujokas.', 'You know the basics now: gold, fighters, spells, traps. The road gets harder from here – but you are no longer a novice.'),

  // ── 3 skyrius. Archimago ženklas ──
  'c3-e1': L('Štai ir kalva. Čia baigiasi keliai. Paduokite skrynią, ir mirsite greitai.', 'Here is the hill. Here all roads end. Hand me the chest and you will die quickly.'),
  'c3-01': L('Keturiolika gyvybių. Mūsų kariai ją tik pakutens... Vade – ženklas ant akmens! Šauk čempioną!', 'Fourteen health. Our fighters will barely tickle her... Commander – the sign on the stone! Call a champion!'),
  'c3-02': L('Čempionas – stipriausia tavo korta. Jis nepuola kaip kariai: jis kovoja gebėjimais.', 'A champion is your strongest card. He does not attack like your fighters – he fights with abilities.'),
  'c3-03': L('Bet čempionas neateina veltui. Be aukso, jam reikia aukos: dviejų kortų iš rankos arba vieno kario nuo lauko.', 'But a champion does not come for free. Besides gold he needs a tribute: two cards from your hand, or one fighter from the field.'),
  'c3-04': L('Iškviesk Archimagą Lisarijų ir paaukok dvi kortas iš rankos.', 'Summon Archmage Lisarijus and offer two cards from your hand.'),
  'c3-e4': L('O. Tu atsivedei žaisliuką.', 'Oh. You brought a toy.'),
  'c3-l1': L('Varnų žvalgas ir jaunas vadas. Šią giedotoją seku jau tris naktis – baikime tai kartu.', 'A raven scout and a young commander. I have tracked this Singer for three nights – let us end it together.'),
  'c3-05': L('Paliesk čempioną – atsivers jo gebėjimai. Pirmuoju trenk į sargą: jis užstoja giedotoją.', 'Select the champion to open his abilities. Strike the guard with the first one – he is shielding the Singer.'),
  'c3-e2': L('Burtininkas. Kaip nuobodu. Kelkitės, mano mieli.', 'A wizard. How tedious. Rise, my dears.'),
  'c3-e5': L('Niekas čia nesibaigia, kol aš neleidžiu.', 'Nothing ends here unless I allow it.'),
  'c3-07': L('Ji vis prikelia savuosius. Reikia daugiau galios – kelk čempioną į antrą fazę.', 'She keeps raising her dead. We need more power – raise your champion to the second phase.'),
  'c3-08': L('Antra fazė – atskira korta rankoje. Jai reikia aukso, naujos aukos ir kad pirmoji fazė stovėtų lauke.', 'The second phase is a separate card in your hand. It needs gold, a new tribute, and the first phase standing on the field.'),
  'c3-09': L('Sužaisk antros fazės kortą ir vėl paaukok. Fazės kyla tik aukštyn – atgal kelio nėra.', 'Play the second-phase card and pay the tribute again. Phases only go up – there is no way back.'),
  'c3-10': L('Antra fazė atrakino antrą gebėjimą. Kuo aukštesnė fazė, tuo daugiau jų turi.', 'The second phase unlocked a second ability. The higher the phase, the more of them you have.'),
  'c3-12': L('Trečia fazė duoda trečią, stipriausią gebėjimą – bet jis kainuoja aukso. Tai tavo paskutinis koziris.', 'The third phase grants a third and strongest ability – but it costs gold. It is your last trump card.'),
  'c3-13': L('Giedotoja svyruoja. Kark ją gebėjimais ir kariais, kol kris!', 'The Singer is wavering. Hammer her with abilities and fighters until she falls!'),
  'c3-e3': L('Ne... ne taip turėjo... Skrynia jūsų nepaleis, vade. Ji niekieno nepaleidžia.', 'No... this is not how... The chest will not let you go, commander. It lets no one go.'),
  'c3-14': L('Nesiklausyk mirusiųjų. Archimage, ačiū – toliau josim kartu. Matau koplyčios bokštą.', 'Do not listen to the dead. Archmage, our thanks – we ride on together. I see a chapel tower.'),

  // ── 4 skyrius. Apleista koplyčia ──
  'c4-01': L('Koplyčia. Sienos storos, o iki aušros – dar trys valandos. Čia atsikvėpsim.', 'A chapel. Thick walls, and three hours still to dawn. We rest here.'),
  'c4-e1': L('Nė žingsnio toliau. Ta skrynia dvokia tamsa. Įrodykite, kad esate jos verti – arba palikite ją man.', 'Not one step further. That chest reeks of darkness. Prove yourselves worthy of it – or leave it with me.'),
  'c4-02': L('Vyriausiasis teisėjas Vorenas. Su tokiais nesiginčijama – jiems įrodoma. Laimei, radau šį tą zakristijoje.', 'High Judge Vorenas. You do not argue with his kind – you prove yourself. Luckily, I found something in the sacristy.'),
  'c4-03': L('Artefaktas. Jis nekovoja – stovi šalia ir veikia kiekvieną ėjimą, kol kas nors jo nesudaužo.', 'An artifact. It does not fight – it stands to the side and works every turn, until someone smashes it.'),
  'c4-04': L('Padėk Magmos širdį į artefaktų vietą.', 'Place the Heart of Magma in the artifact slot.'),
  'c4-e2': L('Ir aš turiu relikvijų, klajokli.', 'I have relics of my own, wanderer.'),
  'c4-05': L('Ėjimo pradžia – ir visi tavo kariai gavo po vieną ataką. Taip bus kas ėjimą.', 'Start of turn – and every fighter of yours gained one attack. It will happen every turn.'),
  'c4-06': L('Jis irgi pasistatė artefaktą. Artefaktai turi gyvybes – juos galima pulti kaip karius. Trenk į jo bokštą.', 'He set up an artifact too. Artifacts have health – they can be attacked just like fighters. Strike his tower.'),
  'c4-08': L('Švytintis gaubtas – tai Magiškasis skydas. Jis sugeria pirmą smūgį visą, kad ir koks stiprus tas būtų.', 'That glowing shell is a Magic Shield. It absorbs the first hit entirely, no matter how strong.'),
  'c4-09': L('Todėl skydą numušk silpnu smūgiu, o stiprų pasilik antram.', 'So knock the shield off with a weak blow and save the strong one for second.'),
  'c4-e5': L('Jis krito dorai. O tu – dar pažiūrėsim.', 'He fell with honour. As for you – we shall see.'),
  'c4-10': L('Lauko korta keičia taisykles abiem pusėms. Aukso kasykla kiekvienam duoda šimtu aukso daugiau.', 'A field card changes the rules for both sides. The Gold Mine gives everyone one hundred extra gold.'),
  'c4-11': L('Padėk ją į lauko vietą viduryje. Lauke gali būti tik viena tokia korta – nauja pakeičia seną.', 'Place it in the field slot in the middle. Only one such card can be in play – a new one replaces the old.'),
  'c4-12': L('Ir paskutinis – Klausas. Kol jis stovi lauke, tavo kariai su Pasišaipymu stipresni. Tokia nuolatinė galia vadinama aura.', 'And last – Klausas. While he stands on the field, your fighters with Taunt are stronger. A constant power like that is called an aura.'),
  'c4-13': L('Pažiūrėk į Riterį – jis sustiprėjo. Dabar parodyk teisėjui, ko esi vertas.', 'Look at the Knight – he has grown stronger. Now show the judge what you are worth.'),
  'c4-e3': L('Pakaks. Šviesa jus mato, vade. Važiuokite – bet tos skrynios neatidarykite iki vartų.', 'Enough. The Light sees you, commander. Go – but do not open that chest before the gates.'),
  'c4-14': L('Girdėjai? Net jis jos bijo. Kas, po galais, ten viduje?.. Vėliau. Judam.', 'Did you hear? Even he fears it. What in blazes is inside?.. Later. We move.'),

  // ── 5 skyrius. Šaltis ir liepsna ──
  'c5-e1': L('Mano anūkai grįžo be skrynios ir be dantų. Močiutė pati viską sutvarkys.', 'My grandsons came back with no chest and no teeth. Granny will handle this herself.'),
  'c5-01': L('Bruzga, pelkių žiniuonė. Jos šamanai nekerta – jie nuodija, degina ir šaldo. Žiūrėk, ką kiekviena būsena daro.', 'Bruzga, the Swamp Wisewoman. Her shamans do not cut – they poison, burn and freeze. Watch what each condition does.'),
  'c5-02': L('Šešios atakos. Jei jis kirs – neteksim kario. Sušaldyk jį Ledo spinduliu.', 'Six attack. If he swings, we lose a fighter. Freeze him with the Ice Ray.'),
  'c5-e4': L('Šalta! Mano seni kaulai!', 'Cold! My old bones!'),
  'c5-03': L('Sušaldytas praleidžia savo ėjimą ir net neatsako į smūgį. Pulk jį drąsiai.', 'A frozen creature skips its turn and cannot even strike back. Attack him freely.'),
  'c5-04': L('Dabar padek jį Liepsnos antspaudu.', 'Now set him alight with the Seal of Flame.'),
  'c5-05': L('Ugnis degina kas ėjimą, kol užgęsta – ir tau nebereikia nė piršto pajudinti.', 'Fire burns every turn until it dies out – and you need not lift a finger.'),
  'c5-e2': L('Paragauk mano sriubos, gražuoli!', 'Have a taste of my soup, handsome!'),
  'c5-06': L('Nuodai. Tavo karys kas ėjimą netenka gyvybės ir puola nepalankiai: atverčia dvi ŽMK, o galioja blogesnė.', 'Poison. Your fighter loses health every turn and attacks at a disadvantage: he flips two DMD cards and the worse one counts.'),
  'c5-07': L('Laimei, turim priešnuodį. Jis nuima būsenas – išgydyk savo karį.', 'Luckily we have an antidote. It removes conditions – cure your fighter.'),
  'c5-08': L('Margaretos smūgis apsvaigina. Trenk ja vadui – apsvaigintas praleidžia kitą savo ėjimą.', 'Margareta’s blow stuns. Strike the chief with her – a stunned creature loses its next turn.'),
  'c5-09': L('Pažiūrėk į vadą: sužeistas jis įsiuto ir tapo dar stipresnis. Tokią galią galima ištrinti.', 'Look at the chief: wounded, he flew into a rage and grew even stronger. A power like that can be erased.'),
  'c5-10': L('Iškviesk Nakties tarną ir nutildyk vadą. Nutildymas ištrina visas kario galias ir būsenas.', 'Summon the Night Servant and silence the chief. Silence wipes out all of a fighter’s powers and conditions.'),
  'c5-e5': L('Nieko, turiu dar keturiasdešimt anūkų.', 'Never mind, I have forty more grandsons.'),
  'c5-11': L('Dabar ji – tik sena goblinė su tuščiais buteliukais. Baik.', 'Now she is just an old goblin with empty vials. Finish it.'),
  'c5-e3': L('Gerai jau, gerai! Močiutė pavargo. Bet tą skrynią uosčiau – ji dvokia siera, vaikeli.', 'All right, all right! Granny is tired. But I sniffed that chest – it stinks of brimstone, child.'),
  'c5-12': L('Siera... Vade, man nepatinka, kur visa tai veda. Ir, atrodo, mūsų jau laukia.', 'Brimstone... Commander, I do not like where this is going. And it seems someone is already waiting for us.'),

  // ── 6 skyrius. Sutartis ──
  'c6-e1': L('Labas vakaras, vade. Aušra arti, o vartai toli. Pasirašyk – ir būsi ten per akimirką. Kaina menka: skrynia.', 'Good evening, commander. Dawn is near and the gates are far. Sign – and you will be there in a blink. The price is small: the chest.'),
  'c6-01': L('Zel’ira, Sutarčių ragana. Nieko nepasirašyk ir nieko iš jos neimk. Demonai nekovoja sąžiningai – jie prakeikia.', 'Zel’ira, the Pact Witch. Sign nothing and take nothing from her. Demons do not fight fair – they curse.'),
  'c6-e2': L('Kaip nemandagu. Tada priimk dovaną.', 'How rude. Then accept a gift.'),
  'c6-02': L('Matei? Ji įmaišė prakeiksmą į tavo kaladę. Dabar jis ten tūno ir laukia, kol jį ištrauksi.', 'Did you see? She shuffled a curse into your deck. Now it lurks there, waiting for you to draw it.'),
  'c6-03': L('Štai ir jis. Prakeiksmas suveikia tą pačią akimirką, kai jį ištrauki – pasirinkimo nėra.', 'There it is. A curse takes effect the very moment you draw it – you get no choice.'),
  'c6-e5': L('Smulkus šriftas, vade. Visada skaityk smulkų šriftą.', 'The fine print, commander. Always read the fine print.'),
  'c6-04': L('Laikas atsilyginti tuo pačiu. Demonų kortos turi savo šoninę prakeiksmų kaladę – priešas jos nemato.', 'Time to repay her in kind. Demon cards come with their own side deck of curses – the enemy cannot see it.'),
  'c6-05': L('Paleisk Gniuždantį žvilgsnį: jis sužeis jos padarus ir įmaišys prakeiksmą į jos kaladę.', 'Cast the Crushing Gaze: it wounds her creatures and shuffles a curse into her deck.'),
  'c6-06': L('Ir iškviesk Khem’ą. Kai jis žus, į priešo kaladę nukeliaus dar vienas prakeiksmas.', 'And summon Khem’as. When he falls, one more curse goes into the enemy deck.'),
  'c6-07': L('Ji ištraukė prakeiksmą – jos pačios ginklas kirto jai.', 'She drew the curse – her own weapon bit her.'),
  'c6-e3': L('Ai. Mokinys greitai mokosi. Nemėgstu greitų mokinių.', 'Ah. The pupil learns fast. I dislike fast pupils.'),
  'c6-08': L('Kuo daugiau prakeiksmų priešo kaladėje, tuo dažniau jis juos trauks. Demonai laimi ne smūgiais, o kantrybe.', 'The more curses in the enemy’s deck, the more often they get drawn. Demons win not by blows but by patience.'),
  'c6-09': L('Ji susvyravo. Spausk, kol nesugalvojo naujos sutarties.', 'She is reeling. Press on before she drafts another contract.'),
  'c6-e4': L('Puiku. Be sutarties, tai be sutarties. Susitiksime prie vartų, vade – ten derybų nebebus.', 'Very well. No contract, then. We shall meet at the gates, commander – there will be no bargaining there.'),
  'c6-10': L('Ji žino, kur mes jojam. Vade, prie vartų teks kautis iš tikrųjų – ir nebe mano būriu.', 'She knows where we ride. Commander, at the gates you will have to fight for real – and no longer with my squad.'),

  // ── 7 skyrius. Finalas ──
  'c7-01': L('Varngrado vartai. Atsidarys su pirmu saulės spinduliu – o iki jo dar reikia išgyventi.', 'The gates of Varngradas. They open with the first ray of sun – and we still have to live that long.'),
  'c7-02': L('Laikas tau sužinoti. Skrynioje – ne lobis. Joje tavo vėliava ir tavo kariuomenė. Mano darbas buvo atvežti tave iki jos gyvą.', 'Time you knew. There is no treasure in the chest. It holds your banner and your army. My job was to get you to it alive.'),
  'c7-e1': L('Kaip jaudina. Vadas be mokytojo. Pažiūrėkim, ko vertas tavo popierinis pulkas.', 'How touching. A commander without a teacher. Let us see what your paper army is worth.'),
  'c7-03': L('Tikra kova prasideda monetos metimu – ji nusprendžia, kas eina pirmas.', 'A real battle starts with a coin toss – it decides who goes first.'),
  'c7-04': L('Tada gauni pradinę ranką. Brangias kortas, kurių dar ilgai neišleisi, gali iškeisti į kitas – vieną kartą.', 'Then you get your opening hand. Costly cards you will not afford for a while can be swapped for others – once.'),
  'c7-05': L('Pažymėk, ką keiti, ir patvirtink. Arba pasilik visas.', 'Mark what you swap and confirm. Or keep them all.'),
  'c7-06': L('Dar viena gudrybė: jei trūksta aukso, kortą gali išmesti ir gauti už ją šimtą. Kartais tai laimi kovą.', 'One more trick: if you are short on gold, you can discard a card for one hundred. Sometimes that wins the fight.'),
  'c7-07': L('Toliau – pats. Aš tik stebėsiu. Nukalk jos gyvybes iki nulio, vade.', 'From here you are on your own. I will only watch. Bring her health down to zero, commander.'),
  'c7-e5': L('Neįmanoma. Aš niekada... Gerai. Sutartis nutraukta. Kol kas.', 'Impossible. I have never... Fine. The contract is void. For now.'),
  'c7-08': L('Saulė. Vartai atsidaro. Tu atvedei mus per naktį – ir laimėjai savo kariuomene.', 'The sun. The gates are opening. You brought us through the night – and you won with your own army.'),
  'c7-09': L('Manęs tau nebereikia. Bet jei pasiilgsi seno varno – žinai, kur mane rasti. Sėkmės, vade.', 'You no longer need me. But should you miss an old raven – you know where to find me. Good luck, commander.'),
  'c7-e6': L('Pasiūlymas dar galioja. Pagalvok.', 'The offer still stands. Think it over.'),
  'c7-10': L('Dar ne aušra, vade. Kelkis – ji nelaimėjo, kol tu nepasidavei. Dar kartą.', 'It is not dawn yet, commander. Get up – she has not won until you give up. Once more.'),

  // ── Pasakotojo įžangos (skyriaus komikso metu) ──
  'c0-n1': L('Trečioji naktis kelyje į Varngradą. Vienas vežimas, viena užantspauduota skrynia ir įsakymas, kurio niekas nepaaiškino: nugabenti ją iki vartų prieš aušrą.', 'The third night on the road to Varngradas. One wagon, one sealed chest, and an order nobody explained: deliver it to the gates before dawn.'),
  'c0-n2': L('Tau pirmą kartą patikėtas būrys. Šalia joja Senasis Vilgaudas – žvalgas, kuris šiuo keliu ėjo dar tada, kai jis turėjo kitą vardą.', 'It is the first time you have been trusted with a squad. Beside you rides Old Vilgaudas – a scout who walked this road back when it had a different name.'),
  'c1-n1': L('Miškas baigėsi prie tarpeklio. Per jį – vienintelis tiltas penkių dienų kelio spinduliu, ir visi šiose apylinkėse žino, kas jame renka muitą.', 'The forest ended at a gorge. Across it lies the only bridge within five days’ ride, and everyone in these parts knows who collects the toll there.'),
  'c1-n2': L('Vilgaudas sulėtino žirgą dar nepamatęs žibinto. Kardą jis paliko makštyje – kol kas.', 'Vilgaudas slowed his horse before the lantern even came into view. He left his sword in its sheath – for now.'),
  'c2-n1': L('Už tilto kelias leidosi žemyn, į rūką. Žemėlapiuose ši vieta pažymėta tuščia dėme – kartografai čia negrįžta pasitikslinti.', 'Beyond the bridge the road sloped down into fog. On the maps this place is a blank patch – cartographers do not come back to double-check.'),
  'c2-n2': L('Vežimo ratai ėmė klimpti. Vanduo abipus kelio buvo juodas ir visiškai ramus. Per daug ramus.', 'The wagon wheels began to sink. The water on both sides of the road was black and perfectly still. Too still.'),
  'c3-n1': L('Pelkė paleido juos tik prie kalvos. Jos viršūnėje stovėjo akmenų ratas, senesnis už Varngradą ir už visus jo valdovus.', 'The marsh let them go only at the foot of a hill. On its top stood a ring of stones older than Varngradas and all its rulers.'),
  'c3-n2': L('Sakoma, kad audroje naktį akmenys atsiliepia tam, kas šaukiasi pagalbos. Vilgaudas tuo netikėjo. Iki šios nakties.', 'They say that on a stormy night the stones answer whoever calls for help. Vilgaudas never believed it. Until tonight.'),
  'c4-n1': L('Nuo kalvos jie leidosi jau trise. Archimagas tylėjo, Vilgaudas skaičiavo valandas iki aušros, o skrynia vežime kartkartėmis tyliai subraškėdavo.', 'They came down the hill as three. The archmage kept silent, Vilgaudas counted the hours until dawn, and the chest in the wagon creaked softly now and then.'),
  'c4-n2': L('Ant uolos stūksojo apleista koplyčia. Viename jos lange degė šviesa – vadinasi, kažkas ten vis dar budėjo.', 'On a rock stood an abandoned chapel. A light burned in one of its windows – so someone was still keeping watch.'),
  'c5-n1': L('Dangus rytuose ėmė mėlti, kai kelias susiaurėjo į tarpeklį. Ant uolų kabojo totemai, ir kiekvienas iš jų žiūrėjo į kelią.', 'The eastern sky was turning blue when the road narrowed into a gorge. Totems hung from the rocks, and every one of them faced the road.'),
  'c5-n2': L('Goblinų žemė. Tie prie laužo buvo tik vaikai – dabar ateis ta, kuri juos užaugino.', 'Goblin land. The ones at the campfire were only children – now comes the one who raised them.'),
  'c6-n1': L('Iki vartų liko valanda kelio. Kryžkelėje, ant senojo mylios akmens, kažkas sėdėjo taip ramiai, lyg lauktų būtent jų.', 'An hour’s ride remained to the gates. At the crossroads, on the old milestone, someone sat as calmly as if waiting for them and no one else.'),
  'c6-n2': L('Ji neturėjo nei ginklo, nei palydos. Tik ritinį, plunksną ir šypseną tos, kuri dar niekada nepralaimėjo derybų.', 'She had no weapon and no escort. Only a scroll, a quill, and the smile of one who has never lost a negotiation.'),
  'c7-n1': L('Varngrado sienos iškilo iš rūko kartu su pirmąja šviesa. Vartai buvo uždaryti – jie atsidaro tik saulei patekėjus, nė akimirka anksčiau.', 'The walls of Varngradas rose out of the fog with the first light. The gates were shut – they open only at sunrise, not a moment sooner.'),
  'c7-n2': L('Vilgaudas nulipo nuo žirgo, priėjo prie vežimo ir pirmą kartą per tris dienas palietė skrynios antspaudus.', 'Vilgaudas dismounted, walked up to the wagon and, for the first time in three days, touched the seals on the chest.'),
} satisfies Record<string, V4Line>

export type V4LineId = keyof typeof LINES
