// Cempionu gebejimu ikonos (public/ravenof-ui/champion-skills/<key>-<n>.webp).
// Naudojamos, kai admin'e gebejimui nenurodyta sava ikona. Jei failo nera (count mazesnis) –
// gebejimu lange lieka fazes numeris I / II / III.

type Entry = { re: RegExp; key: string; count: number; names: string[] }

const ENTRIES: Entry[] = [
  { re: /lisarij/i, key: 'archimagas-lisarijus', count: 3, names: ['Žaibo akordas', 'Ledo skydas', 'Ledo arija'] },
  { re: /galdrian/i, key: 'nefilimas-galdrianas', count: 3, names: ['Dviguba prigimtis', 'Sparnų šešėlis', 'Pakilimas'] },
  { re: /prazar/i, key: 'prazaras-pirmasis', count: 3, names: ['Mirties dvelksmas', 'Kaulų šauksmas', 'Lavonų siena'] },
  { re: /zertahul/i, key: 'zertahulas-paskutinysis', count: 3, names: ['Prakeiksmas', 'Impų palyda', 'Teismo diena'] },
  { re: /dorianos golem/i, key: 'dorianos-golemas', count: 1, names: ['Smūgis', 'Akmeninė oda', 'Dorianos įsakymas'] },
  { re: /juodasmakr/i, key: 'kapitonas-juodasmakris', count: 3, names: ['Plėšimas', 'Pirmyn!', 'Patrankų salvė'] },
  { re: /skrag/i, key: 'inzinierius-skragas', count: 1, names: ['Nestabili bomba', 'Parakas visiems', 'Bombų lietus'] },
  { re: /^korvo /i, key: 'korvas', count: 3, names: ['Šešėlio strėlė', 'Varno sparnas', 'Korvo teismas'] },
  { re: /aldar/i, key: 'mokytojas-aldaras', count: 3, names: ['Žaibo smūgis', 'Šviesos pliūpsnis', 'Teisingumo kirtis'] },
]

const find = (cardName: string | null | undefined): Entry | null =>
  cardName ? ENTRIES.find((e) => e.re.test(cardName)) ?? null : null

/** Numatytoji gebejimo ikona pagal cempiono varda ir gebejimo indeksa (0..2); null = nera. */
export function defaultChampionSkillIcon(cardName: string | null | undefined, index: number): string | null {
  const e = find(cardName)
  return e && index >= 0 && index < e.count ? `/ravenof-ui/champion-skills/${e.key}-${index + 1}.webp` : null
}

/** Gebejimo pavadinimas, kai zemesnes fazes kortoje jis dar tuscias (uzrakintas gebejimas). */
export function defaultChampionSkillName(cardName: string | null | undefined, index: number): string | null {
  return find(cardName)?.names[index] ?? null
}
