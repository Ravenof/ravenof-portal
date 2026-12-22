'use client'
// ── Topas (921): vienas bendras visiems, be frakcijų – kaladę galima keisti kas kovą ──
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/react'
import { playUiClick } from '@/lib/ui-sound'
import { getRankedTop, type RankedOverview, type RankedTopData, type TopRow } from '@/lib/ranked/client'
import { MEDAL_COLOR, rankDisplay } from '@/lib/ranked/rank'
import { BODY, C, DISPLAY } from '../progression/kit'
import { boxBtn, DIM, ICE_LINE, NOTE, READY_BG, TILE_BG, TILE_LINE } from '../progression/screenStyle'
import { RankArt } from '../profile/RankArt'
import { useScreenUi } from '../ui/useDesktopUi'
import { SeasonEnd } from './RankPath'

export function TopAvatar({ row, size }: { row: { name: string; avatar: string | null }; size: number }) {
  const url = row.avatar && /^(\/|http)/.test(row.avatar)
  // eslint-disable-next-line @next/next/no-img-element
  if (url) return <img src={row.avatar!} alt="" loading="lazy" style={{ flex: 'none', width: size, height: size, borderRadius: '50%', objectFit: 'cover', border: '1px solid #40465e' }} />
  return <span aria-hidden style={{ flex: 'none', width: size, height: size, borderRadius: '50%', display: 'grid', placeItems: 'center', background: '#1c2030', border: '1px solid #40465e', font: `700 ${Math.round(size * 0.46)}px ${DISPLAY}`, color: NOTE }}>{row.avatar && row.avatar.length <= 6 ? row.avatar : row.name.slice(0, 1).toUpperCase()}</span>
}
const PLACE = [C.goldHi, '#c7d0db', '#d19a5e']

export function RankedTop({ data }: { data: RankedOverview }) {
  const t = useT()
  const { desktop: D, vw, vh } = useScreenUi()
  const side = D && vw >= 1280
  const [scope, setScope] = useState<'all' | 'friends'>('all')
  const [top, setTop] = useState<RankedTopData | null | 'failed'>(null)
  useEffect(() => { let on = true; setTop(null); void getRankedTop(scope).then((r) => { if (on) setTop(r ?? 'failed') }); return () => { on = false } }, [scope])
  const rows = top && top !== 'failed' ? top.rows : []
  const me = rows.find((r) => r.isMe) ?? null
  const podium = rows.filter((r) => r.position <= 3), rest = rows.filter((r) => r.position > 3)
  const rate = (r: TopRow) => (r.wins + r.losses ? Math.round((r.wins / (r.wins + r.losses)) * 100) : 0)

  const line = (r: TopRow, pinned = false) => {
    const d = rankDisplay(r.rankStep)
    return (
      <div key={r.id + (pinned ? 'p' : '')} data-me={r.isMe || undefined} style={{ display: 'flex', alignItems: 'center', gap: D ? 14 : 8, height: D ? 56 : 42, padding: D ? '0 16px' : '0 10px', background: r.isMe ? READY_BG : TILE_BG, border: `1px solid ${r.isMe ? C.goldHi : TILE_LINE}` }}>
        <span style={{ flex: 'none', width: D ? 44 : 30, font: `800 ${D ? 19 : 14}px ${DISPLAY}`, color: r.isMe ? C.goldHi : PLACE[r.position - 1] ?? NOTE }}>{r.position}</span>
        <TopAvatar row={r} size={D ? 40 : 28} />
        <span className="truncate" style={{ flex: 1, minWidth: 0, font: `700 ${D ? 18 : 14}px ${BODY}`, color: C.bone }}>{r.name}</span>
        <span style={{ flex: 'none', width: D ? 170 : 104, textAlign: 'right', font: `400 ${D ? 15 : 12}px ${BODY}`, color: DIM, whiteSpace: 'nowrap' }}>{t('ranked.v2.winRate', { n: rate(r) })}</span>
        <RankArt rank={d.rankNumber} tier={d.medalTier} size={D ? 48 : 34} />
        <span style={{ flex: 'none', width: D ? 210 : 84, font: `700 ${D ? 16 : 13}px/1.15 ${DISPLAY}`, color: MEDAL_COLOR[d.medalTier], whiteSpace: 'nowrap' }}>{t('ranked.v2.rankN', { n: d.rankNumber })}{D && <span className="truncate" style={{ display: 'block', font: `400 14px ${BODY}`, color: NOTE }}>{d.name}</span>}</span>
      </div>
    )
  }

  return (
    <div data-testid="ranked-top" style={{ flex: 1, minHeight: 0, display: 'flex', gap: 20, padding: D ? '14px 20px 16px' : '7px 12px 8px' }}>
      {side && (
        <aside className="rvn-prog-scroll" style={{ flex: 'none', width: 330, minHeight: 0, border: `1px solid ${ICE_LINE}`, background: 'rgba(11,17,32,.94)', padding: '14px 16px', overflowY: 'auto' }}>
          <h2 style={{ margin: '0 0 10px', font: `700 20px/1.2 ${DISPLAY}` }}>{t('ranked.v2.endTitle')}</h2>
          <SeasonEnd data={data} />
        </aside>
      )}
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: D ? 10 : 6 }}>
        <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <h2 style={{ margin: 0, font: `700 ${D ? 19 : 14}px ${DISPLAY}` }}>{me ? t('ranked.v2.myPlace', { n: me.position }) : t('ranked.v2.noPlace')}</h2>
          <div role="group" style={{ display: 'flex' }}>
            {(['all', 'friends'] as const).map((s) => <button key={s} type="button" aria-pressed={scope === s} onClick={() => { playUiClick(); setScope(s) }} style={{ ...boxBtn, height: D ? 44 : 38, marginLeft: -1, padding: D ? '0 20px' : '0 14px', background: scope === s ? '#2b3042' : '#10131f', borderColor: scope === s ? '#cfeaff' : '#40465e', position: 'relative', zIndex: scope === s ? 1 : 0, font: `700 ${D ? 15 : 13}px ${BODY}` }}>{t(`ranked.v2.${s}`)}</button>)}
          </div>
        </div>
        <div className="rvn-prog-scroll" style={{ flex: 1, minHeight: 0, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: D ? 8 : 5, paddingRight: D ? 6 : 2 }}>
          {top === null && <p style={{ margin: 'auto', color: NOTE, font: `400 16px ${BODY}` }}>{t('common.loading')}</p>}
          {top === 'failed' && <p style={{ margin: 'auto', color: NOTE, font: `400 16px ${BODY}` }}>{t('progression.common.errorTitle')}</p>}
          {top && top !== 'failed' && rows.length === 0 && <p style={{ margin: 'auto', color: NOTE, font: `400 16px ${BODY}` }}>{t(scope === 'friends' ? 'ranked.v2.noFriends' : 'ranked.leaderboardEmpty')}</p>}
          {podium.length > 0 && (
            <div style={{ flex: 'none', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: D ? 10 : 6 }}>
              {podium.map((r) => {
                const d = rankDisplay(r.rankStep)
                return (
                  <div key={r.id} data-podium={r.position} style={{ minWidth: 0, display: 'flex', flexDirection: D ? 'column' : 'row', alignItems: 'center', gap: D ? 6 : 8, padding: D ? '14px 12px' : '6px 8px', textAlign: D ? 'center' : 'left', background: r.isMe ? READY_BG : 'rgba(15,26,44,.92)', border: `1px solid ${r.isMe ? C.goldHi : PLACE[r.position - 1]}` }}>
                    <RankArt rank={d.rankNumber} tier={d.medalTier} size={D ? (vh >= 700 ? Math.min(150, Math.round((vh - 480) * 0.38)) : 74) : 58} />
                    <span style={{ minWidth: 0, maxWidth: '100%' }}>
                      <span className="truncate" style={{ display: 'block', font: `700 ${D ? 20 : 14}px/1.2 ${DISPLAY}` }}><span style={{ color: PLACE[r.position - 1], marginRight: 7 }}>{r.position}</span>{r.name}</span>
                      <span className="truncate" style={{ display: 'block', font: `400 ${D ? 15 : 12}px/1.25 ${BODY}`, color: NOTE }}>{t('ranked.v2.rankN', { n: d.rankNumber })} · {t('ranked.v2.winRate', { n: rate(r) })}</span>
                    </span>
                  </div>
                )
              })}
            </div>
          )}
          {rest.map((r) => line(r))}
        </div>
        {me && me.position > 3 && <div style={{ flex: 'none' }}>{line(me, true)}</div>}
      </div>
    </div>
  )
}
