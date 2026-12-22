'use client'
// Rango ženklas (921): rango iliustracija su pakopos rėmu – tie patys 50 ženklų kaip profilyje.
import { rankDisplay, MEDAL_COLOR, MEDAL_TIERS, medalLabel } from '@/lib/ranked/rank'
import { useT } from '@/lib/i18n/react'
import { RankArt } from '../profile/RankArt'
import { BODY, DISPLAY } from '../progression/kit'

/** Trys pakopos: Bronza → Sidabras → Auksas (pasiektos užpildytos). */
export function MedalPips({ step, size = 12 }: { step: number; size?: number }) {
  const d = rankDisplay(step)
  const at = MEDAL_TIERS.indexOf(d.medalTier)
  return (
    <span role="img" aria-label={d.medal} style={{ display: 'inline-flex', gap: size * 0.7, padding: size * 0.25 }}>
      {MEDAL_TIERS.map((m, i) => <span key={m} title={medalLabel(m)} style={{ width: size, height: size, transform: 'rotate(45deg)', background: i <= at ? MEDAL_COLOR[m] : 'transparent', border: `1.5px solid ${i <= at ? MEDAL_COLOR[m] : '#4a5069'}` }} />)}
    </span>
  )
}

export function RankBadge({ step, size = 88, showLabel = false, animate }: { step: number; size?: number; showLabel?: boolean; animate?: 'up' | 'down' | null }) {
  const t = useT()
  const d = rankDisplay(step)
  return (
    <div className="inline-flex flex-col items-center select-none" style={{ gap: 4, ...(animate ? { animation: `${animate === 'up' ? 'rvn-rankup' : 'rvn-rankdown'} 0.9s ease-out` } : null) }}>
      <RankArt rank={d.rankNumber} tier={d.medalTier} size={size} />
      {showLabel && <>
        <span style={{ font: `700 15px/1.1 ${DISPLAY}`, color: MEDAL_COLOR[d.medalTier] }}>{t('ranked.v2.rankN', { n: d.rankNumber })}</span>
        <span style={{ font: `400 13px/1.1 ${BODY}`, color: '#c4bfcd' }}>{d.name}</span>
      </>}
    </div>
  )
}
