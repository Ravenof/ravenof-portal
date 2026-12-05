import { AudioEditorClient } from './AudioEditorClient'

export const metadata = { title: 'Audio redaktorius' }

// Viskas vyksta narsykleje: failai skaitomi is /public, rezultatas atsisiunciamas.
// Jokio serverio, Supabase ar saugyklos sis irankis nenaudoja.
export default function AudioEditorPage() {
  return <AudioEditorClient />
}
