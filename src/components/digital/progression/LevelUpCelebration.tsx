'use client'
// ── Naujo paskyros lygio šventė po kovos (920) ──────────────────────────────
//  Kairėje pakopos emblema, dešinėje – kas gauta ir kas atrakinta. Telpa ir į žemą
//  telefono ekraną. Sumos – tik iš serverio atsakymo (rvn_complete_match levelRewards).
import { motion } from 'framer-motion'
import { KeyRound } from 'lucide-react'
import { useT } from '@/lib/i18n/react'
import type { RewardDefinition } from '@/lib/progression'
import { LevelEmblem } from '../ui/LevelEmblem'
import { useScreenUi } from '../ui/useDesktopUi'
import { BODY, C, DISPLAY } from './kit'
import { RewardArt, useRewardText } from './RewardArt'
import { goldBtn, ICE, ICE_BG, ICE_LINE, NOTE, screenBg, TILE_BG, TILE_LINE } from './screenStyle'

type RawReward = Record<string, unknown>

/** Serverio payload (naujas ir senas formatas) → sudėti atlygiai + kiek laukia pasirinkimo. */
export function collectLevelRewards(entries: { payload: unknown }[]): { rewards: RewardDefinition[]; choices: number } {
  const sum = { silver: 0, essence: 0, rubies: 0 }
  const items: RewardDefinition[] = []
  let choices = 0
  for (const e of entries) for (const it of (Array.isArray(e.payload) ? e.payload : []) as RawReward[]) {
    const kind = String(it.type === 'currency' ? it.currency : it.type === 'item' ? it.item_type : it.type)
    if (kind === 'faction_booster_choice' || kind === 'card_choice') choices += Number(it.quantity ?? it.count ?? 1) || 1
    else if (kind === 'silver' || kind === 'essence' || kind === 'rubies') sum[kind] += Number(it.amount) || 0
    else if (kind === 'pack') items.push({ type: 'faction_booster_choice', quantity: Number(it.quantity) || 1 })
    else if (kind === 'card_back' || kind === 'player_avatar' || kind === 'avatar_frame') items.push({ type: kind, cosmeticId: String(it.cosmeticId ?? it.item_id ?? '') })
    else if (kind === 'card_finish_kit') items.push(it as unknown as RewardDefinition)
  }
  const money = (['silver', 'essence', 'rubies'] as const).filter((k) => sum[k] > 0).map((k): RewardDefinition => ({ type: k, amount: sum[k] }))
  return { rewards: [...money, ...items], choices }
}

export function LevelUpCelebration({ level, title, entries, unlocks, onClose }: {
  level: number; title: string; entries: { payload: unknown }[]; unlocks: string[]; onClose: () => void
}) {
  const t = useT()
  const { desktop: D, z } = useScreenUi()
  const { nameOf } = useRewardText()
  const { rewards, choices } = collectLevelRewards(entries)
  const shown = rewards.slice(0, 4)
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} data-testid="levelup" role="dialog" aria-modal="true" aria-label={t('battle.game.newLevelEyebrow')}
      style={{ position: 'fixed', inset: 0, zIndex: 175, overflow: 'hidden', background: `${screenBg}, #07060a`, color: C.bone, display: 'grid', placeItems: 'center', padding: D ? 32 : '8px max(14px, env(safe-area-inset-left, 0px))' }}>
      <div style={{ zoom: z, width: '100%', maxWidth: D ? 1040 : 700, maxHeight: '100%', display: 'flex', alignItems: 'center', gap: D ? 56 : 22 }}>
        <motion.div initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 16 }}
          style={{ flex: 'none', width: D ? 340 : 190, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: D ? 14 : 5, textAlign: 'center' }}>
          <LevelEmblem level={level} size={D ? 270 : 148} />
          <div style={{ font: `700 ${D ? 26 : 16}px/1.15 ${DISPLAY}`, color: ICE }}>{title}</div>
        </motion.div>
        <motion.div initial={{ x: 18, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.15 }} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: D ? 20 : 9 }}>
          <h1 style={{ margin: 0, font: `800 ${D ? 50 : 26}px/1.1 ${DISPLAY}`, color: C.goldHi }}>{t('battle.game.levelTitle', { level })}</h1>
          {shown.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${shown.length}, minmax(0, ${D ? 190 : 128}px))`, gap: D ? 12 : 7 }}>
              {shown.map((r, i) => (
                <div key={i} data-testid="levelup-reward" style={{ minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: D ? 10 : 3, padding: D ? 16 : 7, background: TILE_BG, border: `1px solid ${TILE_LINE}`, textAlign: 'center' }}>
                  <span style={{ height: D ? 96 : 50, display: 'grid', placeItems: 'center' }}><RewardArt reward={r} height={D ? 96 : 50} face={null} /></span>
                  <span className="rvn-clamp2" style={{ font: `700 ${D ? 18 : 13}px/1.15 ${BODY}` }}>{nameOf(r)}</span>
                </div>
              ))}
            </div>
          )}
          {unlocks.length > 0 && (
            <div data-testid="levelup-unlocks" style={{ display: 'flex', alignItems: 'center', gap: D ? 14 : 8, padding: D ? '14px 18px' : '6px 10px', background: ICE_BG, border: `1px solid ${ICE_LINE}` }}>
              <KeyRound size={D ? 26 : 18} color={ICE} aria-hidden style={{ flex: 'none' }} />
              <span style={{ minWidth: 0 }}>
                <span style={{ display: 'block', font: `400 ${D ? 15 : 12}px/1.2 ${BODY}`, color: NOTE }}>{t('battle.game.newModes')}</span>
                <span style={{ font: `700 ${D ? 19 : 13}px/1.2 ${DISPLAY}` }}>{unlocks.join(' · ')}</span>
              </span>
            </div>
          )}
          {choices > 0 && <p data-testid="levelup-choices" style={{ margin: 0, font: `700 ${D ? 17 : 13}px/1.3 ${BODY}`, color: C.goldHi }}>{t('battle.game.choicesWaiting', { n: choices })}</p>}
          <button type="button" autoFocus onClick={onClose} style={{ ...goldBtn, alignSelf: 'flex-start', minWidth: D ? 240 : 150, height: D ? 56 : 42, fontSize: D ? 17 : 14 }}>{t('battle.game.great')}</button>
        </motion.div>
      </div>
    </motion.div>
  )
}
