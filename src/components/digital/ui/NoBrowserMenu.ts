'use client'

// Naršyklės dešinio klavišo meniu („Išsaugoti kaip…", „Spausdinti…") žaidime nerodomas niekur –
// nei kortų peržiūroje, nei meniu ekranuose. Teksto laukuose paliekamas, kad veiktų įklijavimas.
import { useEffect } from 'react'

export function useNoBrowserMenu() {
  useEffect(() => {
    const block = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target : null
      if (el?.closest('input, textarea, [contenteditable=""], [contenteditable="true"]')) return
      e.preventDefault()
    }
    // capture: suveikia ir ten, kur komponentas įvykį sustabdo (stopPropagation)
    window.addEventListener('contextmenu', block, true)
    return () => window.removeEventListener('contextmenu', block, true)
  }, [])
}
