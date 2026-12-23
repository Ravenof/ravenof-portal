'use client'

// ── Rango ženklas: iliustracija PO pakopos rėmu ─────────────────────────────
// (922) Figūra telpa rėmo rato viduje ir turi foną: diskas po žiedo kraštu nukerpa
// viską, kas išlįstų. Rėmo centras (50 %, 49,7 %), žiedo juosta 29,4–37 % pločio.

import { rankBadgeSrc, rankFrameSrc, rankLabel, type RankTier } from '@/lib/profile/ranks'

export type RankArtProps = {
  rank: number
  tier: RankTier
  size?: number
  /** Rodyti tik ženklą (be rėmo) – pvz. mažoms sąrašo eilutėms. */
  frameless?: boolean
  className?: string
}

export function RankArt({ rank, tier, size = 92, frameless = false, className }: RankArtProps) {
  const badge = rankBadgeSrc(rank)
  return (
    <div className={className} style={{ position: 'relative', width: size, height: size, flex: '0 0 auto' }}
      role="img" aria-label={rankLabel(rank)}>
      {badge ? (frameless
        ? /* eslint-disable-next-line @next/next/no-img-element */
          <img src={badge} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} />
        : <span style={{ position: 'absolute', left: '17.5%', top: '17.2%', width: '65%', height: '65%', borderRadius: '50%', overflow: 'hidden', background: 'radial-gradient(circle at 50% 42%, #66789f 0%, #37456a 45%, #131a2e 100%)' }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={badge} alt="" draggable={false} style={{ position: 'absolute', left: '-4%', top: '-4%', width: '108%', height: '108%', maxWidth: 'none', objectFit: 'contain' }} />
          </span>)
        : <span style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: size * 0.4 }}>🛡</span>}
      {!frameless && (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img src={rankFrameSrc(tier)} alt="" draggable={false}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }} />
      )}
    </div>
  )
}
