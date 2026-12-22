'use client'
// ── Reitingo istorija (921): paskutinės kovos ir praėję sezonai ─────────────
import { useEffect, useState } from 'react'
import { useLocale, useT } from '@/lib/i18n/react'
import { playUiClick } from '@/lib/ui-sound'
import { getRecentMatches, getSeasonHistory, type SeasonHistoryRow } from '@/lib/ranked/client'
import type { RankedMatchRow } from '@/lib/ranked/types'
import { rankDisplay, seasonTitle } from '@/lib/ranked/rank'
import { BODY, C, DISPLAY, RewardIcon } from '../progression/kit'
import { boxBtn, DIM, DONE, NOTE, TILE_BG, TILE_LINE } from '../progression/screenStyle'
import { RankArt } from '../profile/RankArt'
import { useScreenUi } from '../ui/useDesktopUi'

const LOSS = '#e58c8c'

export function RankedLog() {
  const t = useT()
  const locale = useLocale()
  const { desktop: D } = useScreenUi()
  const [tab, setTab] = useState<'games' | 'seasons'>('games')
  const [games, setGames] = useState<RankedMatchRow[] | null>(null)
  const [seasons, setSeasons] = useState<SeasonHistoryRow[] | null>(null)
  useEffect(() => { void getRecentMatches(20).then(setGames); void getSeasonHistory().then(setSeasons) }, [])
  const list = tab === 'games' ? games : seasons
  const date = (s: string) => new Date(s).toLocaleDateString(locale === 'en' ? 'en-GB' : 'lt-LT', { month: locale === 'en' ? 'short' : 'long', day: 'numeric' })
  const row = { display: 'flex', alignItems: 'center', gap: D ? 16 : 9, minHeight: D ? 64 : 46, padding: D ? '4px 18px' : '2px 10px', background: TILE_BG, border: `1px solid ${TILE_LINE}` } as const

  return (
    <div data-testid="ranked-log" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', gap: D ? 10 : 6, padding: D ? '14px 20px 16px' : '7px 12px 8px' }}>
      <div role="group" style={{ flex: 'none', display: 'flex' }}>
        {(['games', 'seasons'] as const).map((s) => <button key={s} type="button" aria-pressed={tab === s} onClick={() => { playUiClick(); setTab(s) }} style={{ ...boxBtn, height: D ? 44 : 38, marginRight: -1, padding: D ? '0 20px' : '0 14px', background: tab === s ? '#2b3042' : '#10131f', borderColor: tab === s ? '#cfeaff' : '#40465e', position: 'relative', zIndex: tab === s ? 1 : 0, font: `700 ${D ? 15 : 13}px ${BODY}` }}>{t(`ranked.v2.${s}`)}</button>)}
      </div>
      <div className="rvn-prog-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: D ? 8 : 5, paddingRight: 4 }}>
        {list === null && <p style={{ margin: 'auto', color: NOTE, font: `400 16px ${BODY}` }}>{t('common.loading')}</p>}
        {list?.length === 0 && <p style={{ margin: 'auto', color: NOTE, font: `400 16px ${BODY}` }}>{t(tab === 'games' ? 'ranked.historyEmpty' : 'ranked.noSeasons')}</p>}
        {tab === 'games' && games?.map((m) => {
          const win = m.result === 'win', a = rankDisplay(m.rank_step_after), diff = m.rank_step_after - m.rank_step_before
          return (
            <div key={m.id} style={{ ...row, borderLeft: `4px solid ${win ? DONE : LOSS}` }}>
              <span style={{ flex: 'none', width: D ? 150 : 96, font: `700 ${D ? 17 : 13}px ${DISPLAY}`, color: win ? DONE : LOSS }}>{t(win ? 'ranked.result.win' : 'ranked.result.loss')}</span>
              <span className="truncate" style={{ flex: 1, minWidth: 0, font: `700 ${D ? 17 : 13}px ${BODY}` }}>{m.opponent_name}<span style={{ marginLeft: 10, font: `400 ${D ? 14 : 12}px ${BODY}`, color: DIM }}>{date(m.created_at)}</span></span>
              {m.gold_gained > 0 && <span style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, font: `700 ${D ? 15 : 12}px ${BODY}` }}><RewardIcon reward={{ type: 'silver', amount: m.gold_gained }} size={D ? 22 : 17} />{m.gold_gained}</span>}
              {m.exp_gained > 0 && <span style={{ flex: 'none', font: `700 ${D ? 15 : 12}px ${BODY}`, color: NOTE }}>{t('ranked.v2.xp', { n: m.exp_gained })}</span>}
              <span style={{ flex: 'none', width: D ? 44 : 28, textAlign: 'right', font: `800 ${D ? 18 : 14}px ${DISPLAY}`, color: diff > 0 ? DONE : diff < 0 ? LOSS : DIM }}>{diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : '0'}</span>
              <RankArt rank={a.rankNumber} tier={a.medalTier} size={D ? 50 : 36} />
              <span style={{ flex: 'none', width: D ? 90 : 66, font: `700 ${D ? 15 : 12}px ${BODY}`, color: C.bone }}>{t('ranked.v2.rankN', { n: a.rankNumber })}</span>
            </div>
          )
        })}
        {tab === 'seasons' && seasons?.map((s) => {
          const f = rankDisplay(s.best_rank_step)
          return (
            <div key={s.season_id} style={{ ...row, minHeight: D ? 96 : 64 }}>
              <RankArt rank={f.rankNumber} tier={f.medalTier} size={D ? 82 : 54} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', font: `700 ${D ? 20 : 14}px/1.2 ${DISPLAY}` }}>{seasonTitle(s.season_name)}</span>
                <span style={{ font: `400 ${D ? 16 : 13}px ${BODY}`, color: NOTE }}>{t('ranked.bestRank')} {t('ranked.v2.rankN', { n: f.rankNumber })} · {f.name}</span>
              </span>
              <span style={{ flex: 'none', textAlign: 'right' }}>
                {s.leaderboard_position != null && <span style={{ display: 'block', font: `800 ${D ? 20 : 14}px ${DISPLAY}`, color: C.goldHi }}>{t('ranked.v2.place1', { n: s.leaderboard_position })}</span>}
                <span style={{ font: `400 ${D ? 15 : 12}px ${BODY}`, color: NOTE }}>{t('ranked.v2.record', { w: s.wins, l: s.losses })}</span>
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
