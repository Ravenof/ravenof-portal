// Admin meniu struktura: vienas saltinis soniniam meniu ir paieskai.
export type AdminNavItem = { href: string; label: string; keywords?: string; tag?: string }
export type AdminNavGroup = { name: string; items: AdminNavItem[] }

export const ADMIN_NAV: AdminNavGroup[] = [
  { name: 'Turinys', items: [
    { href: '/admin/cards', label: 'Kortos', keywords: 'cards korta efektai mapinimas' },
    { href: '/admin/cards/new', label: 'Nauja korta', keywords: 'prideti sukurti' },
    { href: '/admin/cards/import', label: 'Kortų importas', keywords: 'import csv' },
    { href: '/admin/cards/stats', label: 'Kortų statistika', keywords: 'stats' },
    { href: '/admin/zmk', label: 'ŽMK kortos', keywords: 'zmk kauliukas' },
    { href: '/admin/tutorial', label: 'Mokymai', keywords: 'tutorial pamokos korvas' },
    { href: '/admin/lore', label: 'Atlasas', keywords: 'lore pasaulis frakcijos' },
    { href: '/admin/i18n', label: 'Vertimai', keywords: 'i18n en lt translation' },
  ] },
  { name: 'Garsas', items: [
    { href: '/admin/avatar-voices', label: 'Avatarų balsai', keywords: 'voice vo replikos' },
    { href: '/admin/audio-editor', label: 'Audio redaktorius', keywords: 'kirpti cut mp3 garsas tartis kirtis', tag: 'Naujas' },
  ] },
  { name: 'Ekonomika', items: [
    { href: '/admin/shop', label: 'Parduotuvė', keywords: 'shop prekes rubinai kosmetika' },
    { href: '/admin/economy', label: 'Ekonomikos nustatymai', keywords: 'economy auksas atlygiai kainos' },
    { href: '/admin/achievements', label: 'Pasiekimai', keywords: 'achievements badges' },
    { href: '/admin/ranked', label: 'Reitingo kova', keywords: 'ranked sezonas' },
  ] },
  { name: 'Gyvas žaidimas', items: [
    { href: '/admin/live-events', label: 'Eventai', keywords: 'live events baneriai' },
    { href: '/admin/events', label: 'Renginiai', keywords: 'turnyrai registracijos' },
    { href: '/admin/announcements', label: 'Skelbimai', keywords: 'naujienos news' },
  ] },
  { name: 'Žaidėjai', items: [
    { href: '/admin/users', label: 'Naudotojai', keywords: 'users zaidejai profiliai roles' },
    { href: '/admin/bugs', label: 'Klaidų pranešimai', keywords: 'bugs klaidos reports' },
  ] },
  { name: 'Sistema', items: [
    { href: '/admin/releases', label: 'Release', keywords: 'versijos tester stable rollback' },
    { href: '/admin/playground', label: 'Poligonas', keywords: 'playground testavimas sandbox' },
    { href: '/admin/campaigns', label: 'Archyvas: kampanijos', keywords: 'campaigns atsaukta' },
  ] },
]

// Rengini moderatorius mato tik renginius.
export const MODERATOR_NAV: AdminNavGroup[] = [
  { name: 'Gyvas žaidimas', items: [{ href: '/admin/events', label: 'Renginiai' }] },
]
