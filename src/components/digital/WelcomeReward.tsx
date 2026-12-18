'use client'

// ── First-session (welcome) apdovanojimas — vienkartinis pop-up naujokui ──────
// Rodomas kartą, kai profiles.welcome_reward_claimed = false. Atsiimus serveris
// paskiria dovaną (rvn_claim_welcome_reward) ir daugiau neberodomas.
import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { createClient } from '@/lib/supabase/client'
import { playUiClick, playSuccess } from '@/lib/ui-sound'
import { useT, useLocale } from '@/lib/i18n/react'
import { BODY, C, DISPLAY, RewardIcon } from '@/components/digital/progression/kit'
import { SafeRewardImage } from '@/components/digital/ui/RewardBits'
import { REWARD_MISSING_ASSET } from '@/lib/rewards/rewardVisuals'
import type { RewardDefinition } from '@/lib/progression/types'

type Reward = { gold?: number; boosters?: number; cardMin?: string }

export function WelcomeReward({ onClaimed }: { onClaimed?: () => void }) {
  const t = useT()
  const en = useLocale() === 'en'
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [claimed, setClaimed] = useState(false)
  const [reward, setReward] = useState<Reward>({ gold: 500, boosters: 2, cardMin: 'magic' })

  useEffect(() => {
    const supabase = createClient()
    supabase.auth.getUser().then(({ data }) => {
      const uid = data.user?.id
      if (!uid) return
      supabase.from('profiles').select('welcome_reward_claimed').eq('id', uid).maybeSingle()
        .then(({ data: p }) => { if (p && !(p as { welcome_reward_claimed?: boolean }).welcome_reward_claimed) setShow(true) })
    })
  }, [])

  const claim = useCallback(async () => {
    setBusy(true); playUiClick()
    try {
      const supabase = createClient()
      const { data } = await supabase.rpc('rvn_claim_welcome_reward')
      if (data?.reward) setReward(data.reward as Reward)
    } catch { /* atlygis niekada nelaužia UI */ }
    setBusy(false); setClaimed(true); playSuccess(); onClaimed?.()
    setTimeout(() => setShow(false), 1800)
  }, [onClaimed])

  if (!show || typeof document === 'undefined') return null

  const chips = [
    reward.gold ? { icon: { type: 'silver', amount: reward.gold } as RewardDefinition, label: en ? `${reward.gold} silver` : `${reward.gold} sidabro` } : null,
    reward.boosters ? { icon: { type: 'faction_booster_choice', quantity: reward.boosters } as RewardDefinition, label: en ? `${reward.boosters} boosters` : `${reward.boosters} boosteriai` } : null,
    reward.cardMin ? { icon: { type: 'card_choice', rarity: 'rare' } as RewardDefinition, label: en ? '1 card' : '1 korta' } : null,
  ].filter(Boolean) as { icon: RewardDefinition; label: string }[]

  return createPortal(
    <div style={{ position: 'fixed', inset: 0, zIndex: 400, display: 'grid', placeItems: 'center', background: 'rgba(4,3,8,0.9)', backdropFilter: 'blur(4px)', padding: 16 }}>
      <style>{`@keyframes rvnWelPop{0%{opacity:0;transform:scale(0.86) translateY(10px)}100%{opacity:1;transform:none}}@keyframes rvnWelSpin{from{transform:rotate(0)}to{transform:rotate(360deg)}}`}</style>
      <div style={{ position: 'relative', width: 'min(400px, 94vw)', textAlign: 'center', padding: 24, borderRadius: 4, fontFamily: BODY, animation: 'rvnWelPop .3s ease-out both', overflow: 'hidden',
        background: 'radial-gradient(120% 100% at 50% 0%, rgba(240,180,41,0.2), transparent 55%), linear-gradient(160deg, rgba(24,17,36,0.98), rgba(9,7,15,0.99))',
        border: `1px solid ${C.gold}`, boxShadow: '0 18px 60px rgba(0,0,0,0.7)' }}>
        <div style={{ position: 'absolute', top: -60, left: '50%', width: 260, height: 260, marginLeft: -130, borderRadius: '50%', pointerEvents: 'none',
          background: 'conic-gradient(from 0deg, transparent, rgba(240,180,41,0.12), transparent, rgba(240,180,41,0.12), transparent)', animation: 'rvnWelSpin 14s linear infinite', opacity: 0.7 }} />
        <div style={{ position: 'relative', display: 'grid', placeItems: 'center', filter: 'drop-shadow(0 6px 16px rgba(240,180,41,0.35))' }}><SafeRewardImage src={REWARD_MISSING_ASSET} size={60} /></div>
        <h2 style={{ position: 'relative', fontFamily: DISPLAY, color: C.goldHi, fontSize: 21, margin: '6px 0 2px', textShadow: '0 0 20px rgba(240,180,41,0.5)' }}>{t('onboarding.welcome.title')}</h2>
        <p style={{ position: 'relative', color: C.muted, font: `400 12.5px ${BODY}`, marginBottom: 18 }}>{t('onboarding.welcome.sub')}</p>
        <div style={{ position: 'relative', display: 'flex', justifyContent: 'center', gap: 10, marginBottom: 22 }}>
          {chips.map((c, i) => (
            <div key={i} style={{ width: 92, padding: '12px 6px', borderRadius: 2, background: C.raised, border: `1px solid ${C.lineIn}`, display: 'grid', justifyItems: 'center' }}>
              <RewardIcon reward={c.icon} size={34} />
              <div style={{ font: `600 11px ${BODY}`, color: C.bone, marginTop: 6 }}>{c.label}</div>
            </div>
          ))}
        </div>
        <button onClick={claim} disabled={busy || claimed}
          style={{ position: 'relative', width: '100%', padding: '13px', borderRadius: 2, fontWeight: 800, fontSize: 16, fontFamily: DISPLAY, cursor: busy || claimed ? 'default' : 'pointer', transition: 'transform .12s',
            background: claimed ? 'rgba(52,211,153,0.18)' : 'linear-gradient(180deg,#ffe28c,#f3b62c 46%,#c5841a)',
            color: claimed ? '#34d399' : '#3a2406', border: claimed ? '1px solid rgba(52,211,153,0.5)' : '1px solid #ffeaa6',
            boxShadow: claimed ? 'none' : 'inset 0 1px 0 rgba(255,255,255,0.6), 0 6px 18px rgba(240,180,41,0.35)' }}>
          {claimed ? t('onboarding.welcome.claimed') : (busy ? t('onboarding.welcome.claiming') : t('onboarding.welcome.claim'))}
        </button>
      </div>
    </div>,
    document.body,
  )
}
