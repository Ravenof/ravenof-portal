'use client'
// Bendri progreso ekranų (sezonas, lygiai) atlygių paveikslai ir pavadinimai.
import type { CSSProperties, ReactNode } from 'react'
import { useContent } from '@/lib/i18n/react'
import type { RewardDefinition } from '@/lib/progression'
import { useCosmetics } from '@/lib/digital/cosmeticsStore'
import { resolveRewardVisualV2 } from '@/lib/rewards/rewardVisuals'
import { CardFinishLayer } from '@/components/ui/CardFinishLayer'
import { RewardIcon } from './kit'

/** Tikri kosmetikos vardai ir aprašymai (pagal kalbą); kitiems atlygiams – registro etiketės. */
export function useRewardText() {
  const tc = useContent()
  const items = useCosmetics((s) => s.items)
  const owned = useCosmetics((s) => s.owned)
  const cosmetic = (r: RewardDefinition) => ('cosmeticId' in r ? items.find((c) => c.id === r.cosmeticId) ?? null : null)
  const nameOf = (r: RewardDefinition) => {
    const c = cosmetic(r)
    return c ? tc('cosmetic', c.id, 'name', c.name) : resolveRewardVisualV2(r).label
  }
  const noteOf = (r: RewardDefinition) => {
    const c = cosmetic(r)
    return c ? tc('cosmetic', c.id, 'description', c.description ?? '') : resolveRewardVisualV2(r).desc
  }
  const isOwned = (r: RewardDefinition) => 'cosmeticId' in r && owned.includes(r.cosmeticId)
  return { nameOf, noteOf, isOwned }
}

export function Chevron({ dir }: { dir: 'l' | 'r' }) {
  return <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d={dir === 'l' ? 'M11 3 5 9l6 6' : 'm7 3 6 6-6 6'} /></svg>
}

/** Atlygio paveikslas: nugarėlė, efekto rinkinys, rėmelis su avataru, avataras; kitkas – ikona. */
export function RewardArt({ reward, height, face }: { reward: RewardDefinition; height: number; face: string | null }) {
  const v = resolveRewardVisualV2(reward)
  const fill: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' }
  const box = (ratio: number, child: ReactNode) => (
    <span aria-hidden style={{ position: 'relative', flex: 'none', display: 'block', height, width: Math.round(height * ratio) }}>{child}</span>
  )
  /* eslint-disable @next/next/no-img-element */
  if (reward.type === 'card_back' || reward.type === 'card_finish_kit') return box(1044 / 1416, (
    <span style={{ ...fill, overflow: 'hidden', borderRadius: Math.max(4, height * 0.035), display: 'block' }}>
      <img src={v.asset} alt="" style={{ ...fill, objectFit: 'cover' }} />
      {reward.type === 'card_finish_kit' && <CardFinishLayer finish={reward.finish} mode="lite" seed={reward.finish} />}
    </span>
  ))
  if (reward.type === 'avatar_frame') return box(720 / 840, <>
    {face && <img src={face} alt="" style={{ position: 'absolute', left: '17%', top: '13%', width: '67%', height: '57%', objectFit: 'cover' }} />}
    <img src={v.asset} alt="" style={fill} />
  </>)
  if (reward.type === 'player_avatar') return box(0.95, <img src={v.asset} alt="" style={{ ...fill, objectFit: 'cover' }} />)
  /* eslint-enable @next/next/no-img-element */
  return <RewardIcon reward={reward} size={Math.min(96, Math.round(height * 0.6))} />
}

