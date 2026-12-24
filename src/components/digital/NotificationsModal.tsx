'use client'

// ── Ravenof Digital — pranešimai (perdaryta 929) ──────────────────────────────
// Ta pati kalba kaip pasiekimų ir sezono ekranuose: tamsios plytelės, tikri pasiekimų ženklai, atlygiai.
//  • Pasiekimo pranešimas rodo PATĮ pasiekimą (ženklas, vardas, sąlyga, atlygis), o ne vienodą
//    „Pasiekimas įvykdytas!" – vardai imami pagal code, todėl veikia abiem kalbom.
//  • Grupuojama pagal dieną. Filtrai rodomi tik tada, kai yra ką filtruoti (bent dvi rūšys).
//  • Skaitytas tampa tik jį paspaudus arba per „Pažymėti skaitytais"; varpelio skaičius – visada iš DB.
import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Check, X } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { playUiClick } from '@/lib/ui-sound'
import { useEscClose } from '@/lib/useEscClose'
import { useContent, useT } from '@/lib/i18n/react'
import { formatDate } from '@/lib/i18n/core'
import { achievementDef } from '@/lib/profile/achievements'
import { normalizeRewards } from '@/lib/profile/achievementRewards'
import type { AchievementsSnapshot } from '@/lib/profile/client'
import type { RewardDefinition } from '@/lib/progression'
import { RvnIcon } from './ui/RvnIcon'
import { useDialogFocus } from './ui/DeskKit'
import { useScreenUi } from './ui/useDesktopUi'
import { AchievementBadge } from './profile/AchievementBadge'
import { BODY, C, DISPLAY, RewardIcon, rewardLabel } from './progression/kit'
import { boxBtn, DIM, goldBtn, NOTE, TILE_BG, TILE_LINE } from './progression/screenStyle'

type Notif = { id: string; type: string; title: string; message: string | null; link: string | null; read: boolean; created_at: string }

type Group = 'achievements' | 'social' | 'other'
const GROUP_OF: Record<string, Group> = {
  achievement: 'achievements', badge: 'achievements', badge_earned: 'achievements',
  message: 'social', friend: 'social', challenge: 'social', trade: 'social',
}
const groupOf = (n: Notif): Group => GROUP_OF[n.type] ?? 'other'
/** Žaidimo ikonos vietoj emoji (public/digital/icons). */
const ICON: Record<string, string> = { badge: 'emblem-season', badge_earned: 'emblem-season', message: 'fi-pvp', friend: 'fi-pvp', challenge: 'fi-pvp', trade: 'fi-collection', sale: 'fi-coins' }

/** DB tekstai prasideda emoji („🏆 Pasiekimas įvykdytas!") – žaidime jų nerodom. */
const noEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').trim()

const achCode = (n: Notif): string | null => (n.type === 'achievement' ? /[?&]achievementId=([\w-]+)/.exec(n.link ?? '')?.[1] ?? null : null)
/** Tik žaidimo ekranai; senos svetainės nuorodos (/me#badges) veda į pasiekimus arba niekur. */
function linkOf(n: Notif): string | null {
  if (n.link?.startsWith('/digital')) return n.link
  return groupOf(n) === 'achievements' ? '/digital/profile/achievements' : null
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

export function NotificationsModal({ onClose, onRead }: { onClose: () => void; onRead?: () => void }) {
  const t = useT()
  const tc = useContent()
  const router = useRouter()
  const { desktop: D, z } = useScreenUi()
  useEscClose(onClose)
  const ref = useDialogFocus<HTMLDivElement>(onClose, D)
  const [items, setItems] = useState<Notif[] | null | 'error'>(null)
  const [rewards, setRewards] = useState<Record<string, RewardDefinition[]>>({})
  const [filter, setFilter] = useState<'all' | Group>('all')

  const load = useCallback(async () => {
    setItems(null)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) { setItems([]); return }
    const { data, error } = await supabase.from('notifications').select('id, type, title, message, link, read, created_at')
      .eq('user_id', user.id).order('created_at', { ascending: false }).limit(50)
    if (error) { setItems('error'); return }
    const rows = (data as Notif[] | null) ?? []
    setItems(rows)
    // Atlygiai – papildomai: jei nepavyksta, pranešimai vis tiek rodomi
    if (!rows.some((n) => achCode(n))) return
    const { data: snap } = await supabase.rpc('rvn_get_achievements', { p_user_id: user.id })
    const out: Record<string, RewardDefinition[]> = {}
    for (const a of (snap as AchievementsSnapshot | null)?.achievements ?? []) out[a.code] = normalizeRewards(a.rewards)
    setRewards(out)
  }, [])
  useEffect(() => { void load() }, [load])

  const list = useMemo(() => (Array.isArray(items) ? items : []), [items])
  const unread = list.filter((n) => !n.read).length
  const groups = useMemo(() => (['achievements', 'social', 'other'] as Group[]).filter((g) => list.some((n) => groupOf(n) === g)), [list])

  const days = useMemo(() => {
    const today = dayStart(new Date()), yest = dayStart(new Date(today - 12 * 3600_000))
    const out: { key: number; label: string; rows: Notif[] }[] = []
    for (const n of list) {
      if (filter !== 'all' && groupOf(n) !== filter) continue
      const d = dayStart(new Date(n.created_at))
      const last = out[out.length - 1]
      if (last?.key === d) { last.rows.push(n); continue }
      out.push({ key: d, rows: [n], label: d === today ? t('common.notif.today') : d === yest ? t('common.notif.yesterday')
        : formatDate(d, { month: 'long', day: 'numeric', ...(new Date(d).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }) })
    }
    return out
  }, [list, filter, t])

  const timeOf = (n: Notif) => {
    const s = Math.max(0, (Date.now() - new Date(n.created_at).getTime()) / 1000)
    if (s < 60) return t('common.notif.justNow')
    if (s < 3600) return t('common.notif.minAgo', { count: Math.floor(s / 60) })
    return formatDate(n.created_at, { hour: '2-digit', minute: '2-digit' })
  }

  const patchRead = (f: (n: Notif) => boolean) => setItems((xs) => (Array.isArray(xs) ? xs.map((x) => (f(x) ? { ...x, read: true } : x)) : xs))
  const markAllRead = async () => {
    playUiClick(); patchRead(() => true)
    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (user) await supabase.from('notifications').update({ read: true }).eq('user_id', user.id).eq('read', false)
    onRead?.()
  }
  const open = (n: Notif) => {
    playUiClick()
    if (!n.read) {
      patchRead((x) => x.id === n.id)
      void createClient().from('notifications').update({ read: true }).eq('id', n.id).then(() => onRead?.())
    }
    const link = linkOf(n)
    if (link) { onClose(); router.push(link) }
  }

  const tile = (n: Notif) => {
    const code = achCode(n), def = code ? achievementDef(code) : null
    const own = groupOf(n) === 'achievements'
    const name = code ? tc('achievement', code, 'name', def?.nameLt ?? n.message ?? noEmoji(n.title)) : own ? n.message ?? noEmoji(n.title) : noEmoji(n.title)
    const sub = def && code ? tc('achievement', code, 'requirement', def.requirementLt) : own ? null : n.message
    const kind = code ? t('common.notif.achievement') : own ? t('common.notif.badge') : null
    const rw = code ? rewards[code] ?? [] : []
    const meta: CSSProperties = { font: `400 ${D ? 14 : 12}px/1.2 ${BODY}`, color: DIM }
    const size = D ? 66 : 46
    return (
      <button key={n.id} type="button" onClick={() => open(n)} disabled={!linkOf(n) && n.read} data-read={n.read} className="rvn-notif-tile"
        style={{ position: 'relative', minWidth: 0, display: 'flex', alignItems: 'center', gap: D ? 14 : 9, padding: D ? '12px 14px 12px 16px' : '7px 9px 7px 11px', textAlign: 'left', color: C.bone,
          background: n.read ? 'rgba(14,16,26,.6)' : TILE_BG, border: `1px solid ${n.read ? '#262b3d' : TILE_LINE}`, cursor: linkOf(n) || !n.read ? 'pointer' : 'default' }}>
        {!n.read && <span aria-hidden style={{ position: 'absolute', left: -1, top: -1, bottom: -1, width: D ? 4 : 3, background: C.goldHi }} />}
        <span style={{ flex: 'none', width: size, display: 'grid', placeItems: 'center', opacity: n.read ? 0.72 : 1 }}>
          {code ? <AchievementBadge code={code} size={size} /> : <RvnIcon name={ICON[n.type] ?? 'fi-bell'} size={Math.round(size * 0.78)} fallback={null} />}
        </span>
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: D ? 3 : 1 }}>
          <span className="rvn-clamp2" style={{ font: `700 ${D ? 17 : 13}px/1.2 ${DISPLAY}`, color: n.read ? NOTE : C.bone }}>{name}</span>
          {sub && <span className="rvn-clamp2" style={{ font: `400 ${D ? 15 : 12}px/1.25 ${BODY}`, color: NOTE }}>{sub}</span>}
          <span style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: D ? 12 : 8, minHeight: D ? 24 : 17 }}>
            <span style={meta}>{kind ? `${kind} · ` : ''}{timeOf(n)}</span>
            {rw.map((r, i) => (
              <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: D ? 5 : 3, font: `700 ${D ? 14 : 12}px/1.15 ${BODY}`, color: n.read ? DIM : C.bone }}>
                <RewardIcon reward={r} size={D ? 22 : 15} />{rewardLabel(r)}
              </span>
            ))}
          </span>
        </span>
        {!n.read && <span className="sr-only">{t('common.notif.newCount', { count: 1 })}</span>}
      </button>
    )
  }

  const empty = (title: string, body: string | null, action?: ReactNode) => (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: D ? 300 : 170, textAlign: 'center' }}>
      <span style={{ opacity: 0.55 }}><RvnIcon name="fi-bell" size={D ? 72 : 48} fallback={null} /></span>
      <div style={{ font: `700 ${D ? 20 : 15}px ${DISPLAY}`, color: C.bone }}>{title}</div>
      {body && <div style={{ font: `400 ${D ? 16 : 13}px/1.4 ${BODY}`, color: NOTE, maxWidth: 360 }}>{body}</div>}
      {action}
    </div>
  )

  if (typeof document === 'undefined') return null
  const ctl = D ? 44 : 36
  return createPortal(
    <div className="ravenof-body" style={{ position: 'fixed', inset: 0, zIndex: 160 }}>
      <style>{`.rvn-notif-day::first-letter{text-transform:uppercase}@media (hover:hover){.rvn-notif-tile:not(:disabled):hover{border-color:#cfeaff!important}}`}</style>
      <div className="rvn-dlg-backdrop" onClick={onClose} />
      <div ref={ref} role="dialog" aria-modal="true" aria-label={t('common.notif.title')} tabIndex={-1} className="rvn-dlg" data-testid="notifications"
        style={{ zoom: z, width: D ? 940 : 'min(760px, calc(100vw - 2 * max(16px, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px))))', maxWidth: 'none', maxHeight: `calc(${Math.round(100 / z)}vh - ${D ? 72 : 20}px)`, background: 'linear-gradient(180deg,#10131f,#0a0c15)' }}>
        <div className="rvn-dlg-head" style={{ padding: D ? '14px 16px 14px 20px' : '7px 8px 7px 12px', gap: D ? 12 : 8, borderBottomColor: '#2b2f40' }}>
          <RvnIcon name="fi-bell" size={D ? 34 : 24} fallback={null} />
          <h2 style={{ margin: 0, font: `700 ${D ? 22 : 15}px/1.2 ${DISPLAY}`, color: C.bone }}>{t('common.notif.title')}</h2>
          <span style={{ flex: 1, minWidth: 0, font: `700 ${D ? 16 : 12.5}px ${BODY}`, color: unread ? C.goldHi : DIM, whiteSpace: 'nowrap' }}>
            {list.length > 0 && (unread ? t('common.notif.newCount', { count: unread }) : t('common.notif.allRead'))}
          </span>
          {unread > 0 && (
            <button type="button" onClick={() => void markAllRead()} style={{ ...boxBtn, display: 'inline-flex', alignItems: 'center', gap: 7, height: ctl, padding: D ? '0 16px' : '0 10px', font: `700 ${D ? 15 : 12}px ${BODY}`, whiteSpace: 'nowrap' }}>
              <Check size={D ? 17 : 14} aria-hidden />{t('common.notif.markAllRead')}
            </button>
          )}
          <button type="button" data-dlg-close="1" onClick={() => { playUiClick(); onClose() }} aria-label={t('common.close')} style={{ ...boxBtn, flex: 'none', width: ctl, height: ctl }}><X size={D ? 20 : 17} /></button>
        </div>

        {groups.length > 1 && (
          <div role="group" style={{ flex: 'none', display: 'flex', padding: D ? '14px 20px 0' : '8px 12px 0' }}>
            {(['all', ...groups] as const).map((g) => {
              const on = filter === g
              return <button key={g} type="button" aria-pressed={on} onClick={() => { playUiClick(); setFilter(g) }}
                style={{ ...boxBtn, height: D ? 40 : 34, marginLeft: -1, padding: D ? '0 16px' : '0 10px', background: on ? '#2b3042' : '#10131f', borderColor: on ? '#cfeaff' : '#40465e', position: 'relative', zIndex: on ? 1 : 0, font: `700 ${D ? 15 : 12}px ${BODY}`, whiteSpace: 'nowrap' }}>{t(`common.notif.filter.${g}`)}</button>
            })}
          </div>
        )}

        <div className="rvn-prog-scroll" style={{ flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: D ? '16px 20px 20px' : '8px 12px 12px' }}>
          {items === null ? empty(t('common.loading'), null)
            : items === 'error' ? empty(t('common.notif.error'), null, <button type="button" onClick={() => { playUiClick(); void load() }} style={{ ...goldBtn, marginTop: 4, height: ctl, padding: '0 20px', fontSize: D ? 14 : 12 }}>{t('progression.common.retry')}</button>)
            : list.length === 0 ? empty(t('common.notif.empty'), t('common.notif.emptyBody'))
            : days.map((day, i) => (
              <section key={day.key} style={{ marginTop: i ? (D ? 22 : 12) : 0 }}>
                <h3 className="rvn-notif-day" style={{ margin: `0 0 ${D ? 10 : 5}px`, font: `700 ${D ? 16 : 13}px ${BODY}`, color: DIM }}>{day.label}</h3>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: D ? 10 : 6 }}>{day.rows.map(tile)}</div>
              </section>
            ))}
        </div>
      </div>
    </div>, document.body)
}
