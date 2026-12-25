'use client'

// ── Ravenof Digital — nustatymai (937) ───────────────────────────────────────
// Skirtukai kaire (LB / RB valdikliu), dešinėje vieno skirtuko eilutės: pavadinimas + paaiškinimas
// kairėje, valdiklis dešinėje. Tas pats išdėstymas telefone ir kompiuteryje, skiriasi tik matai.
//  Grafika  – tik šiam įrenginiui (lib/digital/graphics.ts)
//  Garsas / Kova / Sąsaja – sinchronizuojama tarp įrenginių (settings-sync.ts)
// Reikšmės skaitomos tiesiai iš modulių (jie – šaltinis), `bump` tik perpiešia.
import { useEffect, useReducer, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { Bug, ChevronLeft, Download, LogOut, Monitor, RotateCcw, SlidersHorizontal, Swords, Trash2, UserRound, Volume2 } from 'lucide-react'
import { getMediaManifest, diffMissing, downloadMedia, cachedMediaInfo, clearMediaCache, fmtMB, type ManifestEntry, type DlProgress, type DlHandle } from '@/lib/digital/mediaDownloader'
import {
  getMusicVolume, getSfxVolume, getVoiceVolume, setMusicVolume, setSfxVolume, setVoiceVolume, DEFAULT_MUSIC_VOLUME, DEFAULT_SFX_VOLUME,
  isSummonFxEnabled, setSummonFxEnabled, isSceneFxEnabled, setSceneFxEnabled,
  isPremiumCinematicsEnabled, isSummonCinematicsEnabled, isChampionSkillCinematicsEnabled,
  setPremiumCinematicsEnabled, setSummonCinematicsEnabled, setChampionSkillCinematicsEnabled, DEFAULT_SUMMON_CINEMATICS, DEFAULT_SKILL_CINEMATICS,
  getVoiceLocale, setVoiceLocale, isVoiceFallbackLtEnabled, setVoiceFallbackLt, type VoiceLocaleSetting,
  getSettings, setReducedMotionEnabled, getUiScale, setUiScale,
} from '@/lib/settings'
import { currentPreset, getGfx, GFX_PRESETS, isFpsShown, setFpsShown, setGfx, type GfxChoice, type GfxPreset } from '@/lib/digital/graphics'
import { saveDigitalSettings } from '@/lib/settings-sync'
import { isUiSoundEnabled, toggleUiSound, subscribeUiSound, playUiClick } from '@/lib/ui-sound'
import { remindersEnabled, setRemindersEnabled, isNativeApp } from '@/lib/digital/native'
import { getPlatform } from '@/lib/digital/platform'
import { createClient } from '@/lib/supabase/client'
import { APP_VERSION } from '@/lib/version'
import { requestOpenBugReport } from '@/components/digital/BugReportModal'
import { DeleteAccountModal } from '@/components/digital/DeleteAccountModal'
import { GuestUpgradeCard } from '@/components/digital/GuestUpgradeCard'
import { useT, useLocale, setLocale } from '@/lib/i18n/react'
import { getPadGlyphPref, setPadGlyphPref, type PadGlyphPref } from '@/lib/gamepad/core'
import { LANGUAGE_OPTIONS } from '@/lib/i18n/config'
import { useScreenUi } from '@/components/digital/ui/useDesktopUi'
import { useDialogFocus } from '@/components/digital/ui/DeskKit'
import { BODY, C, DISPLAY } from './progression/kit'
import { boxBtn, DIM, NOTE, TILE_BG, TILE_LINE } from './progression/screenStyle'

type Profile = { name: string; level: number; pct: number; avatarUrl: string | null }
type Tab = 'gfx' | 'audio' | 'battle' | 'ui' | 'content' | 'account'
const TABS: { key: Tab; icon: typeof Monitor }[] = [
  { key: 'gfx', icon: Monitor }, { key: 'audio', icon: Volume2 }, { key: 'battle', icon: Swords },
  { key: 'ui', icon: SlidersHorizontal }, { key: 'content', icon: Download }, { key: 'account', icon: UserRound },
]
let lastTab: Tab = 'gfx'   // atidarius vėl – tas pats skirtukas

const ROW: CSSProperties = { background: TILE_BG, border: `1px solid ${TILE_LINE}`, color: C.bone }

// ── Eilutės ──────────────────────────────────────────────────────────────────
function Text({ label, hint, D }: { label: string; hint?: string; D: boolean }) {
  return (
    <span style={{ flex: '1 1 0', minWidth: 0 }}>
      <span style={{ display: 'block', font: `700 ${D ? 17 : 13.5}px/1.25 ${BODY}`, color: C.bone }}>{label}</span>
      {hint && <span style={{ display: 'block', marginTop: D ? 3 : 1, font: `500 ${D ? 15 : 12}px/1.3 ${BODY}`, color: NOTE }}>{hint}</span>}
    </span>
  )
}
const rowStyle = (D: boolean, sub?: boolean): CSSProperties => ({ ...ROW, flex: 'none', width: sub ? `calc(100% - ${D ? 28 : 16}px)` : '100%', marginLeft: sub ? (D ? 28 : 16) : 0, display: 'flex', alignItems: 'center', gap: D ? 24 : 12, minHeight: D ? 62 : 44, padding: D ? '10px 20px' : '6px 12px', textAlign: 'left' })

function Toggle({ label, hint, on, onChange, D, sub, disabled }: { label: string; hint?: string; on: boolean; onChange: (v: boolean) => void; D: boolean; sub?: boolean; disabled?: boolean }) {
  const w = D ? 54 : 42, h = D ? 28 : 22, k = h - 8
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => { playUiClick(); onChange(!on) }} className="rvn-set-row"
      style={{ ...rowStyle(D, sub), cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.45 : 1 }}>
      <Text label={label} hint={hint} D={D} />
      <span aria-hidden style={{ flex: 'none', position: 'relative', width: w, height: h, background: on ? '#E2B958' : '#1b1e2c', border: `1px solid ${on ? '#f0cf7c' : '#4a5068'}`, transition: 'background .15s' }}>
        <span style={{ position: 'absolute', top: 3, left: on ? w - k - 5 : 3, width: k, height: k, background: on ? '#14100a' : '#8d889b', transition: 'left .15s' }} />
      </span>
    </button>
  )
}
function Slider({ label, value, onChange, D, disabled }: { label: string; value: number; onChange: (v: number) => void; D: boolean; disabled?: boolean }) {
  const pct = Math.round(value * 100)
  return (
    <label className="rvn-set-row" style={{ ...rowStyle(D), cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.45 : 1 }}>
      <Text label={label} D={D} />
      <input type="range" min={0} max={100} value={pct} disabled={disabled} onChange={(e) => onChange(Number(e.target.value) / 100)} aria-label={label} className="rvn-set-range"
        style={{ width: D ? 320 : '42%', background: `linear-gradient(90deg,#E2B958 ${pct}%,#2a2e40 ${pct}%)` }} />
      <span style={{ flex: 'none', width: D ? 54 : 40, textAlign: 'right', font: `700 ${D ? 17 : 13}px/1 ${BODY}`, color: C.goldHi, fontVariantNumeric: 'tabular-nums' }}>{pct}%</span>
    </label>
  )
}
function Choice<T extends string>({ label, hint, options, value, onPick, D }: { label: string; hint?: string; options: { key: T; label: string }[]; value: T; onPick: (v: T) => void; D: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} style={rowStyle(D)}>
      <Text label={label} hint={hint} D={D} />
      <span style={{ flex: `0 1 ${D ? 116 * options.length : 82 * options.length}px`, minWidth: 0, display: 'grid', gridTemplateColumns: `repeat(${options.length}, minmax(0,1fr))`, border: '1px solid #40465e' }}>
        {options.map((o) => {
          const a = o.key === value
          return (
            <button key={o.key} type="button" role="radio" aria-checked={a} onClick={() => { if (!a) { playUiClick(); onPick(o.key) } }}
              style={{ minHeight: D ? 40 : 32, padding: '0 4px', border: 0, borderLeft: o === options[0] ? 0 : '1px solid #40465e', background: a ? '#E2B958' : '#10131f', color: a ? '#14100a' : NOTE, font: `700 ${D ? 15 : 12}px/1.1 ${BODY}`, cursor: a ? 'default' : 'pointer', overflow: 'hidden' }}>{o.label}</button>
          )
        })}
      </span>
    </div>
  )
}
function Group({ title, children, D }: { title: string; children: ReactNode; D: boolean }) {
  return (
    <section style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: D ? 8 : 5 }}>
      <h2 style={{ margin: 0, font: `700 ${D ? 17 : 12.5}px/1.2 ${DISPLAY}`, color: DIM }}>{title}</h2>
      {children}
    </section>
  )
}

export function SettingsModal({ onClose, profile }: { onClose: () => void; profile?: Profile | null }) {
  const { desktop, z } = useScreenUi()
  const D = desktop
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const [tab, setTabRaw] = useState<Tab>(lastTab)
  const [, bump] = useReducer((n: number) => n + 1, 0)
  const scroller = useRef<HTMLDivElement>(null)
  const setTab = (k: Tab) => { if (k === tab) return; playUiClick(); lastTab = k; setTabRaw(k); scroller.current?.scrollTo(0, 0) }

  const [email, setEmail] = useState<string | null>(null)
  const [emailVerified, setEmailVerified] = useState(false)
  // Svečio (anoniminė) paskyra – rodom „išsaugok progresą" kortelę ir saugom atsijungimą
  const [isGuest, setIsGuest] = useState(false)
  const [guestOutArm, setGuestOutArm] = useState(false)
  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => {
      setEmail(data.user?.email ?? null)
      setEmailVerified(!!data.user?.email_confirmed_at)
      setIsGuest(!!data.user?.is_anonymous)
    }).catch(() => {})
    return subscribeUiSound(() => bump())
  }, [])

  /** Pakeisti ir sinchronizuoti su paskyra. */
  const sync = (fn: () => void) => { fn(); saveDigitalSettings(); bump() }
  /** Pakeisti tik šiame įrenginyje. */
  const local = (fn: () => void) => { fn(); bump() }

  const resetTab = () => {
    playUiClick()
    if (tab === 'gfx') local(() => { setGfx(GFX_PRESETS.auto); setFpsShown(false) })
    else if (tab === 'audio') sync(() => { setMusicVolume(DEFAULT_MUSIC_VOLUME); setSfxVolume(DEFAULT_SFX_VOLUME); setVoiceVolume(DEFAULT_SFX_VOLUME); setVoiceLocale('auto'); setVoiceFallbackLt(true); if (!isUiSoundEnabled()) toggleUiSound() })
    else if (tab === 'battle') sync(() => { setSummonFxEnabled(true); setSceneFxEnabled(true); setPremiumCinematicsEnabled(true); setSummonCinematicsEnabled(DEFAULT_SUMMON_CINEMATICS); setChampionSkillCinematicsEnabled(DEFAULT_SKILL_CINEMATICS) })
    else if (tab === 'ui') { setPadGlyphPref('auto'); sync(() => { setUiScale(1); setReducedMotionEnabled(false) }) }
  }

  const [delOpen, setDelOpen] = useState(false)
  // Fokuso gaudyklė + Escape (išjungta, kol atidarytas paskyros trynimo langas)
  const dlgRef = useDialogFocus<HTMLDivElement>(onClose, !delOpen)
  const doLogout = async () => {
    playUiClick()
    // Svečias atsijungęs paskyros nebeatgaus – pirmas paspaudimas tik įspėja
    if (isGuest && !guestOutArm) { setGuestOutArm(true); return }
    try { await createClient().auth.signOut() } catch { /* ignore */ }
    onClose()
    router.push('/digital/login')
  }

  // ── Žaidimo turinys (offline media) ──
  const [missing, setMissing] = useState<ManifestEntry[] | null>(null)
  const [mediaInfo, setMediaInfo] = useState<{ files: number; usageBytes: number | null } | null>(null)
  const [dl, setDl] = useState<DlProgress | null>(null)
  const dlRef = useRef<DlHandle | null>(null)
  const refreshContent = async () => {
    const [man, info] = await Promise.all([getMediaManifest(), cachedMediaInfo()])
    setMediaInfo(info)
    setMissing(await diffMissing(man))
  }
  useEffect(() => { void refreshContent() }, [])
  useEffect(() => () => { dlRef.current?.cancel() }, [])
  const startDl = (list: ManifestEntry[]) => {
    if (dl?.running || list.length === 0) return
    playUiClick()
    dlRef.current = downloadMedia(list, setDl)
    void dlRef.current.promise.then(() => refreshContent())
  }
  const missingNoVideo = (missing ?? []).filter((e) => e.tier <= 2)
  const bytesAll = (missing ?? []).reduce((s2, e) => s2 + e.bytes, 0)
  const bytesNoVideo = missingNoVideo.reduce((s2, e) => s2 + e.bytes, 0)

  const fz = (m: number, d: number) => (desktop ? d : m)
  const contentBlock = (
      <div style={{ ...ROW, display: 'block', padding: desktop ? '16px 20px' : '10px 12px' }}>
        <p style={{ font: `400 ${fz(12.5, 15)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', lineHeight: desktop ? 1.45 : 1.4, margin: 0 }}>{t('settings.contentInfo')} <b style={{ color: 'var(--ravenof-text-primary)' }}>{mediaInfo ? t('settings.filesCount', { count: mediaInfo.files }) : '…'}</b>{mediaInfo?.usageBytes ? ` · ${t('settings.usedSpace', { size: fmtMB(mediaInfo.usageBytes) })}` : ''}</p>
        {missing === null ? (
          <p style={{ font: `400 ${fz(12, 15)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', marginTop: 6 }}>{t('settings.computing')}</p>
        ) : dl?.running ? (
          <div style={{ marginTop: 8 }}>
            <div className="flex items-center justify-between" style={{ marginBottom: 5 }}>
              <span style={{ font: `700 ${fz(12, 14)}px var(--ravenof-font-display)`, color: 'var(--ravenof-gold)', textTransform: 'uppercase', letterSpacing: 1 }}>{t('settings.downloading')}</span>
              <span className="tabular-nums" style={{ font: `400 ${fz(12, 15)}px var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)' }}>{dl.doneFiles}/{dl.totalFiles} · {fmtMB(dl.doneBytes)} / {fmtMB(dl.totalBytes)}</span>
            </div>
            <div className="ravenof-progress" style={{ height: desktop ? 6 : 4 }}>
              <span style={{ width: `${dl.totalBytes ? Math.min(100, Math.round(dl.doneBytes / dl.totalBytes * 100)) : Math.round(dl.doneFiles / Math.max(1, dl.totalFiles) * 100)}%`, background: 'var(--ravenof-grad-gold)', transition: 'width .3s' }} />
            </div>
            {dl.failed > 0 && <p style={{ font: `400 ${fz(12, 15)}px var(--ravenof-font-body)`, color: 'var(--ravenof-danger-bright)', marginTop: 4 }}>{t('settings.downloadFailed', { count: dl.failed })}</p>}
            <button onClick={() => { playUiClick(); dlRef.current?.cancel() }} className="ravenof-btn ravenof-btn-destructive w-full" style={desktop ? { marginTop: 8 } : { marginTop: 8, minHeight: 32, fontSize: 12, padding: '7px 10px' }}>{t('settings.stop')}</button>
          </div>
        ) : missing.length === 0 ? (
          <p style={{ font: `600 ${fz(13, 16)}px var(--ravenof-font-body)`, color: 'var(--ravenof-success-bright)', marginTop: 6 }}>{t('settings.allDownloaded')}{dl && !dl.running ? ` (${t('settings.filesCount', { count: dl.doneFiles })})` : ''}</p>
        ) : (
          <div className="flex flex-col" style={{ gap: 6, marginTop: 8 }}>
            <button onClick={() => startDl(missingNoVideo)} disabled={missingNoVideo.length === 0} className="ravenof-btn ravenof-btn-primary w-full" style={desktop ? { letterSpacing: 1 } : { minHeight: 34, fontSize: 12, letterSpacing: 1, padding: '8px 10px' }}>
              {t('settings.dlCardsSounds')} · {t('settings.remainingDl', { size: fmtMB(bytesNoVideo) })}
            </button>
            <button onClick={() => startDl(missing)} className="ravenof-btn ravenof-btn-secondary w-full" style={desktop ? undefined : { minHeight: 32, fontSize: 12, padding: '7px 10px' }}>
              {t('settings.dlAllVideo')} · {t('settings.remainingDl', { size: fmtMB(bytesAll) })}
            </button>
          </div>
        )}
        <button onClick={async () => { playUiClick(); await clearMediaCache(); setDl(null); await refreshContent() }} disabled={dl?.running}
          className="w-full ravenof-press" style={{ marginTop: 8, font: `600 ${fz(12, 13)}px var(--ravenof-font-body)`, color: 'var(--ravenof-danger-bright)', background: 'none', border: '1px solid #8D2D3855', padding: '7px 10px', minHeight: desktop ? 44 : undefined, cursor: 'pointer' }}>
          {t('settings.clearContent')}
        </button>
      </div>
  )

  if (typeof document === 'undefined') return null

  const gfx = getGfx(), preset = currentPreset(gfx), soundOn = isUiSoundEnabled(), cine = isPremiumCinematicsEnabled()
  const levels = (['auto', 'low', 'medium', 'high'] as GfxChoice[]).map((k) => ({ key: k, label: t(`settings.gfx.level.${k}`) }))
  const btn = (label: string, icon: ReactNode, onClick: () => void, color?: string) => (
    <button type="button" onClick={onClick} className="ravenof-press rvn-set-row" style={{ ...boxBtn, display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: D ? 44 : 36, padding: D ? '0 18px' : '0 12px', font: `700 ${D ? 15 : 12.5}px/1.15 ${BODY}`, color: color ?? C.bone }}>{icon}{label}</button>
  )
  const ic = D ? 18 : 15

  const body: Record<Tab, ReactNode> = {
    gfx: <>
      <Group title={t('settings.gfx.preset')} D={D}>
        <div role="radiogroup" aria-label={t('settings.gfx.preset')} style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: D ? 12 : 6 }}>
          {(['auto', 'low', 'medium', 'high'] as GfxPreset[]).map((k) => {
            const a = preset === k
            return (
              <button key={k} type="button" role="radio" aria-checked={a} data-preset={k} onClick={() => { if (!a) { playUiClick(); local(() => setGfx(GFX_PRESETS[k])) } }} className="ravenof-press rvn-set-row"
                style={{ ...ROW, padding: D ? '14px 16px' : '7px 9px', textAlign: 'left', display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', cursor: a ? 'default' : 'pointer', border: a ? `2px solid ${C.goldHi}` : `1px solid ${TILE_LINE}`, margin: a ? 0 : 1, background: a ? '#241f14' : TILE_BG }}>
                <span style={{ display: 'block', font: `700 ${D ? 20 : 14}px/1.2 ${DISPLAY}`, color: a ? C.goldHi : C.bone }}>{t(`settings.gfx.level.${k}`)}</span>
                <span style={{ display: 'block', marginTop: D ? 4 : 1, font: `500 ${D ? 15 : 12}px/1.25 ${BODY}`, color: NOTE }}>{t(`settings.gfx.presetHint.${k}`)}</span>
              </button>
            )
          })}
        </div>
        <p style={{ margin: 0, font: `500 ${D ? 15 : 12}px/1.35 ${BODY}`, color: DIM }}>{preset ? t('settings.gfx.deviceOnly') : t('settings.gfx.custom')}</p>
      </Group>
      <Group title={t('settings.gfx.detail')} D={D}>
        <Choice label={t('settings.gfx.fx')} hint={t('settings.gfx.fxHint')} options={levels.map((o) => ({ ...o, label: t(`settings.gfx.levelFx.${o.key}`) }))} value={gfx.fx} onPick={(v) => local(() => setGfx({ fx: v }))} D={D} />
        <Choice label={t('settings.gfx.res')} hint={t('settings.gfx.resHint')} options={levels} value={gfx.res} onPick={(v) => local(() => setGfx({ res: v }))} D={D} />
        <Toggle label={t('settings.cardFinishFx')} hint={t('settings.cardFinishFxHint')} on={gfx.finish} onChange={(v) => local(() => setGfx({ finish: v }))} D={D} />
        <Toggle label={t('settings.gfx.arena')} hint={t('settings.gfx.arenaHint')} on={gfx.arena} onChange={(v) => local(() => setGfx({ arena: v }))} D={D} />
        <Toggle label={t('settings.bgFx')} hint={t('settings.bgFxHint')} on={gfx.bg} onChange={(v) => local(() => setGfx({ bg: v }))} D={D} />
        <Toggle label={t('settings.gfx.blur')} hint={t('settings.gfx.blurHint')} on={gfx.blur} onChange={(v) => local(() => setGfx({ blur: v }))} D={D} />
        <Toggle label={t('settings.gfx.fps')} hint={t('settings.gfx.fpsHint')} on={isFpsShown()} onChange={(v) => local(() => setFpsShown(v))} D={D} />
      </Group>
      {getPlatform() === 'steam' && <p style={{ margin: 0, font: `500 15px/1.35 ${BODY}`, color: DIM }}>{t('settings.gfx.fullscreen')}</p>}
    </>,
    audio: <>
      <Group title={t('settings.group.volume')} D={D}>
        <Toggle label={t('settings.soundOn')} on={soundOn} onChange={() => { const n = toggleUiSound(); if (n) playUiClick(); bump() }} D={D} />
        <Slider label={t('settings.music')} value={getMusicVolume()} onChange={(v) => sync(() => setMusicVolume(v))} D={D} disabled={!soundOn} />
        <Slider label={t('settings.sfx')} value={getSfxVolume()} onChange={(v) => sync(() => setSfxVolume(v))} D={D} disabled={!soundOn} />
        <Slider label={t('settings.voices')} value={getVoiceVolume()} onChange={(v) => sync(() => setVoiceVolume(v))} D={D} disabled={!soundOn} />
      </Group>
      <Group title={t('settings.group.voices')} D={D}>
        <Choice label={t('settings.voice.title')} options={(['auto', 'lt', 'en'] as VoiceLocaleSetting[]).map((v) => ({ key: v, label: t(`settings.voice.${v}`) }))} value={getVoiceLocale()} onPick={(v) => sync(() => setVoiceLocale(v))} D={D} />
        <Toggle label={t('settings.voice.fallback')} hint={t('settings.voice.fallbackHint')} on={isVoiceFallbackLtEnabled()} onChange={(v) => sync(() => setVoiceFallbackLt(v))} D={D} />
      </Group>
    </>,
    battle: <>
      <Group title={t('settings.group.animations')} D={D}>
        <Toggle label={t('settings.summonFx')} hint={t('settings.summonFxHint')} on={isSummonFxEnabled()} onChange={(v) => sync(() => setSummonFxEnabled(v))} D={D} />
        <Toggle label={t('settings.sceneFx')} hint={t('settings.sceneFxHint')} on={isSceneFxEnabled()} onChange={(v) => sync(() => setSceneFxEnabled(v))} D={D} />
      </Group>
      <Group title={t('settings.group.cinematics')} D={D}>
        <Toggle label={t('settings.cinematics')} hint={t('settings.cinematicsHint')} on={cine} onChange={(v) => sync(() => setPremiumCinematicsEnabled(v))} D={D} />
        <Toggle sub disabled={!cine} label={t('settings.cineSummon')} on={isSummonCinematicsEnabled()} onChange={(v) => sync(() => setSummonCinematicsEnabled(v))} D={D} />
        <Toggle sub disabled={!cine} label={t('settings.cineSkill')} on={isChampionSkillCinematicsEnabled()} onChange={(v) => sync(() => setChampionSkillCinematicsEnabled(v))} D={D} />
      </Group>
    </>,
    ui: <>
      <Group title={t('settings.cat.language')} D={D}>
        <Choice label={t('settings.language')} hint={t('settings.languageHint')} options={LANGUAGE_OPTIONS.map((o) => ({ key: o.locale, label: o.nativeName }))} value={locale} onPick={(l) => { void setLocale(l) }} D={D} />
      </Group>
      <Group title={t('settings.group.readability')} D={D}>
        <Choice label={t('settings.uiScale')} options={['1', '1.1', '1.25'].map((k) => ({ key: k, label: `${Math.round(parseFloat(k) * 100)}%` }))} value={String(getUiScale())} onPick={(k) => sync(() => setUiScale(parseFloat(k)))} D={D} />
        <Toggle label={t('settings.reducedMotion')} hint={t('settings.reducedMotionHint')} on={getSettings().reducedMotion} onChange={(v) => sync(() => setReducedMotionEnabled(v))} D={D} />
      </Group>
      <Group title={t('settings.group.controls')} D={D}>
        <Choice label={t('settings.pad.title')} hint={t('settings.pad.hint')} options={(['auto', 'xbox', 'ps'] as PadGlyphPref[]).map((v) => ({ key: v, label: t(`settings.pad.${v}`) }))} value={getPadGlyphPref()} onPick={(v) => local(() => setPadGlyphPref(v))} D={D} />
        {isNativeApp() && <Toggle label={t('settings.reminders')} hint={t('settings.remindersHint')} on={remindersEnabled()} onChange={(v) => local(() => { void setRemindersEnabled(v) })} D={D} />}
      </Group>
    </>,
    content: <Group title={t('settings.group.offline')} D={D}>{contentBlock}</Group>,
    account: <>
      <Group title={t('settings.group.signedIn')} D={D}>
        <div style={rowStyle(D)}>
          <Text label={isGuest ? t('auth.guest.label') : (email ?? (profile?.name || '—'))} hint={!isGuest && email ? profile?.name : undefined} D={D} />
          {emailVerified && <span style={{ flex: 'none', font: `700 ${D ? 15 : 12}px/1 ${BODY}`, color: '#8fcfb3' }}>{t('settings.verified')}</span>}
        </div>
        {isGuest && <GuestUpgradeCard onDone={(em) => { setIsGuest(false); setGuestOutArm(false); setEmail(em); setEmailVerified(true) }} />}
        {guestOutArm && <p role="alert" style={{ margin: 0, font: `500 ${D ? 15 : 12.5}px/1.35 ${BODY}`, color: '#f0b7a0' }}>{t('auth.guest.logoutWarn')}</p>}
        <div>{btn(guestOutArm ? t('auth.guest.logoutConfirm') : t('more.logout'), <LogOut size={ic} aria-hidden />, doLogout, guestOutArm ? '#e07a86' : undefined)}</div>
      </Group>
      <Group title={t('settings.group.help')} D={D}>
        <div>{btn(t('bug.menuLabel'), <Bug size={ic} aria-hidden />, () => { playUiClick(); requestOpenBugReport() })}</div>
      </Group>
      {/* Paskyros ištrynimas – Google Play „Account deletion" reikalavimas */}
      <Group title={t('settings.group.danger')} D={D}>
        <div style={rowStyle(D)}>
          <Text label={t('settings.deleteAccount.button')} hint={t('settings.deleteAccount.buttonHint')} D={D} />
          {btn(t('settings.deleteAccount.open'), <Trash2 size={ic} aria-hidden />, () => { playUiClick(); setDelOpen(true) }, '#e07a86')}
        </div>
      </Group>
    </>,
  }
  const canReset = tab !== 'content' && tab !== 'account'

  return createPortal(
    <div ref={dlgRef} role="dialog" aria-modal="true" aria-label={t('settings.title')} tabIndex={-1} className="ravenof-body rvn-menu-bg" data-testid="settings"
      style={{ position: 'fixed', top: 0, right: 0, bottom: 0, left: 'var(--rvn-rail-w)', zIndex: 60, animation: 'ravenofIn .3s ease', borderLeft: '1px solid rgba(212,163,59,0.18)', outline: 'none', color: C.bone }}>
      <style>{`.rvn-set-row{transition:border-color .15s}@media(hover:hover){.rvn-set-row:not(:disabled):hover{border-color:#8b7a4a!important}}.rvn-set-row:focus-visible,.rvn-set-tab:focus-visible{outline:2px solid var(--rvn-gold-hi);outline-offset:1px}
        .rvn-set-range{-webkit-appearance:none;appearance:none;height:6px;flex:none;cursor:pointer;outline-offset:8px}
        .rvn-set-range::-webkit-slider-thumb{-webkit-appearance:none;width:${D ? 18 : 20}px;height:${D ? 26 : 26}px;background:#f3e6c4;border:2px solid #14100a;box-shadow:0 0 0 1px #E2B958}
        .rvn-set-range::-moz-range-thumb{width:16px;height:24px;border-radius:0;background:#f3e6c4;border:2px solid #14100a}`}</style>
      <div style={{ zoom: z, height: '100%', display: 'flex', flexDirection: 'column', maxWidth: 1360, margin: '0 auto', boxSizing: 'border-box', padding: D ? '20px 32px 24px' : '8px max(16px, env(safe-area-inset-right, 0px)) 8px 14px', gap: D ? 18 : 7 }}>
        <header style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: D ? 16 : 9 }}>
          <button type="button" onClick={() => { playUiClick(); onClose() }} aria-label={t('common.close')} data-dlg-close="1" className="ravenof-press rvn-set-row" style={{ ...boxBtn, width: D ? 44 : 36, height: D ? 44 : 34 }}><ChevronLeft size={D ? 24 : 19} aria-hidden /></button>
          <h1 style={{ margin: 0, flex: 1, minWidth: 0, font: `700 ${D ? 28 : 16}px/1.15 ${DISPLAY}` }}>{t('settings.title')}</h1>
          {canReset && btn(t('settings.resetTab'), <RotateCcw size={ic} aria-hidden />, resetTab)}
        </header>
        <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: D ? '236px minmax(0,1fr)' : '122px minmax(0,1fr)', gap: D ? 28 : 12 }}>
          <div style={{ minHeight: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 8 }}>
            <div role="tablist" aria-orientation="vertical" style={{ display: 'flex', flexDirection: 'column', gap: D ? 6 : 3, minHeight: 0 }}>
              {TABS.map(({ key, icon: Icon }) => {
                const a = key === tab
                return (
                  <button key={key} type="button" role="tab" aria-selected={a} data-gp-tab onClick={() => setTab(key)} className="rvn-set-tab"
                    style={{ flex: `0 1 ${D ? 54 : 44}px`, minHeight: D ? 48 : 34, display: 'flex', alignItems: 'center', gap: D ? 14 : 8, padding: D ? '0 18px' : '0 9px', textAlign: 'left', cursor: a ? 'default' : 'pointer', border: 0, borderLeft: `3px solid ${a ? C.goldHi : 'transparent'}`, background: a ? 'linear-gradient(90deg, rgba(226,185,88,.20), rgba(226,185,88,.04))' : 'rgba(10,11,19,.66)', color: a ? C.goldHi : NOTE, font: `700 ${D ? 17 : 12.5}px/1.15 ${DISPLAY}` }}>
                    <Icon size={D ? 21 : 16} strokeWidth={1.7} aria-hidden style={{ flex: 'none' }} />{t(`settings.tab.${key}`)}
                  </button>
                )
              })}
            </div>
            {D && <p style={{ margin: 0, font: `500 14px/1.45 ${BODY}`, color: DIM }}>{t('settings.autoSaved')}<br />Ravenof v{APP_VERSION}</p>}
          </div>
          <div ref={scroller} role="tabpanel" className="ravenof-scroll" style={{ minHeight: 0, overflowY: 'auto', paddingRight: D ? 8 : 4, display: 'flex', flexDirection: 'column', gap: D ? 24 : 11 }}>
            {body[tab]}
            {!D && <p style={{ margin: 0, flex: 'none', font: `500 12px/1.35 ${BODY}`, color: DIM }}>{t('settings.autoSaved')} Ravenof v{APP_VERSION}</p>}
          </div>
        </div>
      </div>
      {delOpen && <DeleteAccountModal onClose={() => setDelOpen(false)} />}
    </div>,
    document.body,
  )
}
