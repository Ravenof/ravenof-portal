// ════════════════════════════════════════════════════════════════════════════
// Mokymų seed'ai. Nuo commit873 lieka TIK V4 („Naktis prieš Varngradą") –
// V3 kursas (8 pamokos su Rytų vėjo kortomis) išimtas visai (Donato sprendimas
// 2026-12-17: žaidimas dar ne live). Skyriai: `./v4/chapters.ts`, replikos: `./v4/lines.ts`.
// Į DB sėjama per admin → Mokymai → „Įkelti iš kodo" (seedRebuild) – tas pats
// veiksmas paslepia visas senas (V2 ir V3) pamokas.
// ════════════════════════════════════════════════════════════════════════════

import type { LessonSeed } from '@/lib/tutorial2/lessonTypes'
import { tutorialV4Seeds, V4_CORE_KEYS } from './v4/chapters'

export const tutorialLessonSeeds: LessonSeed[] = [...tutorialV4Seeds]

/** Senų (V2 ir V3) pamokų seed_key'ai — sėjant V4 jos paslepiamos (eilutės netrinamos: lieka analitikai). */
export const legacyLessonSeedKeys: string[] = [
  'tut-1-basics', 'tut-2-spells', 'tut-3-board', 'tut-4-tactics', 'tut-5-advanced',
  'tut-v3-l1', 'tut-v3-l2', 'tut-v3-l3', 'tut-v3-l4', 'tut-v3-l5', 'tut-v3-l6', 'tut-v3-l7', 'tut-v3-l8',
]

/** Privalomi pagrindų skyriai (naujoko kelias). */
export const CORE_LESSON_KEYS: string[] = V4_CORE_KEYS

export default tutorialLessonSeeds
