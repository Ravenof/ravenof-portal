'use client'

// ══════════════════════════════════════════════════════════════════════════════
// Parduotuvė → avataro peržiūra (922, Donato prašymu supaprastinta): portretas ir
// VIENAS mygtukas. Paspaudus (arba bakstelėjus portretą) avataras pasako
// atsitiktinę frazę su ją atitinkančiu veidu. Jokių sąrašų, emoji ir skaičių –
// ne visi avatarai turi vienodai frazių.
// Groja tik tai, kas skambėtų ir kovoje: admin patvirtinti klipai (fetchVoState).
// ══════════════════════════════════════════════════════════════════════════════
import { useCallback, useEffect, useRef, useState } from 'react'
import { Volume2 } from 'lucide-react'
import { useT, useLocale } from '@/lib/i18n/react'
import { getVoiceVolume } from '@/lib/settings'
import { packVoiceMap, approvedVoiceMap, avatarSlug, avatarFxFor } from '@/lib/game/avatarPacks'
import { fetchVoState, applyVoOverrides } from '@/lib/game/avatarVoOverrides'
import type { AvatarAudioEvent, AvatarEmotions } from '@/lib/cosmetics'

type Face = 'neutral' | 'angry' | 'happy' | 'sad' | 'shock' | 'wounded' | 'smug'
type Fx = 'hit' | 'cast' | 'win' | 'lose' | 'talk' | null
export type AvatarPreviewState = { face: Face; line: string | null; n: number; fx: Fx }
export const AVATAR_PREVIEW_IDLE: AvatarPreviewState = { face: 'neutral', line: null, n: 0, fx: null }

/** Kokiu veidu sakoma kiekvieno įvykio frazė (tas pats kaip kovoje). */
const MOOD: Partial<Record<AvatarAudioEvent, [Face, Fx]>> = {
  idle: ['neutral', 'talk'], selected: ['happy', 'talk'], fightStart: ['smug', 'talk'], attack: ['angry', 'talk'], spellCast: ['smug', 'cast'],
  hit: ['angry', 'hit'], bigHit: ['shock', 'hit'], lowHp: ['wounded', 'hit'], kill: ['smug', 'talk'], victory: ['happy', 'win'], defeat: ['sad', 'lose'],
  timer: ['angry', 'talk'], emoteHello: ['happy', 'talk'], emoteWellPlayed: ['happy', 'talk'], emoteThreat: ['angry', 'talk'], emoteThanks: ['happy', 'talk'], emoteOops: ['shock', 'talk'],
}
type Clip = { ev: AvatarAudioEvent; url: string }

type Script = { lines: Record<string, Record<string, [string, string]>> }
let scriptCache: Script | null = null
const strip = (t: string) => t.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim()

/** Ar šis kosmetikos id yra naujas avataro „pack" (turi efektų profilį arba balsus). */
export function isAvatarPack(id: string | null | undefined): boolean {
  if (!id) return false
  return !!avatarFxFor(id) || Object.keys(packVoiceMap([id], 'lt')[id] ?? {}).length > 0
}

function faceUrl(id: string, face: Face, base: string | null, emotions?: AvatarEmotions | null): string | null {
  if (face === 'neutral') return base
  return emotions?.[face] || `/avatars/v2/${avatarSlug(id)}/face-${face}.webp`
}

// ── Portretas: veido išraiška, efektas ──────────────────────
export function AvatarPackStage({ id, base, emotions, state, onPoke }: { id: string; base: string | null; emotions?: AvatarEmotions | null; state: AvatarPreviewState; onPoke?: () => void }) {
  const fx = avatarFxFor(id)
  const c1 = fx?.c1 ?? '#d4a33b'
  const src = faceUrl(id, state.face, base, emotions) ?? base
  const [broken, setBroken] = useState<Record<string, boolean>>({})
  const show = src && !broken[src] ? src : base
  return (
    <span className="absolute inset-0" onClick={onPoke} style={{ ['--c' as string]: c1, cursor: onPoke ? 'pointer' : undefined }}>
      <style>{`
@keyframes rvnApHit{0%{transform:translateX(0)}20%{transform:translateX(-7px) rotate(-1deg)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(2px)}100%{transform:none}}
@keyframes rvnApFlash{0%{opacity:.75}100%{opacity:0}}
@keyframes rvnApPulse{0%{opacity:0;transform:scale(.85)}35%{opacity:.9}100%{opacity:0;transform:scale(1.25)}}
@keyframes rvnApTalk{0%,100%{transform:none}30%{transform:translateY(-3px) scale(1.01)}60%{transform:translateY(1px)}}
`}</style>
      <span key={'img' + state.n} className="absolute inset-0" style={{ animation: state.fx === 'hit' ? 'rvnApHit .45s ease' : state.fx === 'talk' || state.fx === 'cast' ? 'rvnApTalk .6s ease' : undefined }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {show && <img src={show} alt="" draggable={false} onError={() => src && setBroken((b) => ({ ...b, [src]: true }))}
          style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: '50% 25%', filter: state.fx === 'lose' ? 'grayscale(.6) brightness(.75)' : undefined, transition: 'filter .4s' }} />}
      </span>
      {state.fx === 'hit' && <span key={'hf' + state.n} className="absolute inset-0 pointer-events-none" style={{ background: 'radial-gradient(circle, rgba(255,40,40,.55), rgba(120,0,0,.5))', animation: 'rvnApFlash .5s ease-out forwards' }} />}
      {(state.fx === 'cast' || state.fx === 'win') && <span key={'cf' + state.n} className="absolute inset-0 pointer-events-none" style={{ borderRadius: '50%', boxShadow: `inset 0 0 60px ${c1}, 0 0 40px ${c1}`, animation: 'rvnApPulse .9s ease-out forwards' }} />}
    </span>
  )
}

/** Avataro frazės: atsitiktinis klipas + veidas + tekstas. Baigęs kalbėti veidas grįžta į ramų. */
export function useAvatarVoicePreview(id: string | null, onState: (s: AvatarPreviewState) => void): { ready: boolean; mute: boolean; speak: () => void } {
  const locale = useLocale()
  const [clips, setClips] = useState<Clip[]>([])
  const [loaded, setLoaded] = useState(false)
  const audio = useRef<HTMLAudioElement | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const last = useRef<string | null>(null)
  const n = useRef(0)
  const out = useRef(onState)
  useEffect(() => { out.current = onState }, [onState])

  useEffect(() => {
    if (!id) return
    let alive = true
    out.current(AVATAR_PREVIEW_IDLE)
    last.current = null
    void Promise.all([
      fetchVoState([id]),
      scriptCache ? null : import('@/lib/game/avatarVoScript.json').then((m) => { scriptCache = (m.default ?? m) as unknown as Script }).catch(() => null),
    ]).then(([vo]) => {
      if (!alive) return
      const map = vo.approval ? approvedVoiceMap([id], locale, vo.rows)
        : applyVoOverrides(packVoiceMap([id], locale), vo.rows.filter((r) => r.lang === (locale === 'lt' ? 'lt' : 'en')))
      setLoaded(true)
      setClips(Object.entries(map[id] ?? {}).flatMap(([ev, list]) => MOOD[ev as AvatarAudioEvent] ? (list ?? []).map((c) => ({ ev: ev as AvatarAudioEvent, url: c.url })) : []))
    })
    return () => { alive = false; setClips([]); setLoaded(false); window.clearTimeout(timer.current); audio.current?.pause(); audio.current = null }
  }, [id, locale])

  const speak = useCallback(() => {
    if (!id || clips.length === 0) return
    // pirma įvykis, tada klipas – kad nuotaikos keistųsi, o ne vyrautų tos, kurių įrašų daugiausia
    const fresh = clips.filter((c) => c.url !== last.current)
    const pool = fresh.length ? fresh : clips
    const evs = [...new Set(pool.map((c) => c.ev))]
    const ev = evs[Math.floor(Math.random() * evs.length)]
    const mine = pool.filter((c) => c.ev === ev)
    const clip = mine[Math.floor(Math.random() * mine.length)]
    last.current = clip.url
    const m = clip.url.match(/\/vo\/(lt|en)\/.+-(\d+)\.mp3$/)
    const row = m ? scriptCache?.lines?.[avatarSlug(id)]?.[`${ev}-${m[2]}`] : undefined
    const line = row ? strip(row[m![1] === 'lt' ? 0 : 1] || row[0]) || null : null
    const [face, fx] = MOOD[ev]!
    n.current += 1
    out.current({ face, line, n: n.current, fx })
    // Veidas grįžta į ramų, kai frazė ištarta. „ended“ vienas nepatikimas: dalies įrašų gale yra ~1 s tylos,
    // o kartais jis neateina visai – todėl laikmatis pagal frazės ilgį, patikslinamas pagal tikrą įrašo trukmę.
    const started = Date.now()
    const calm = () => { window.clearTimeout(timer.current); out.current({ face: 'neutral', line, n: n.current, fx: null }) }
    const calmAt = (ms: number) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(calm, Math.max(0, started + ms - Date.now())) }
    const spoken = line ? 900 + line.length * 75 : 2500
    calmAt(spoken)
    audio.current?.pause()
    const a = new Audio(clip.url)
    a.volume = Math.max(0.2, Math.min(1, getVoiceVolume()))
    audio.current = a
    a.onloadedmetadata = () => { if (audio.current === a && Number.isFinite(a.duration)) calmAt(Date.now() - started + Math.min(a.duration * 1000 + 200, spoken)) }
    a.onended = () => { if (audio.current === a) calm() }
    void a.play().catch(() => {})
  }, [id, clips])

  return { ready: clips.length > 0, mute: loaded && clips.length === 0, speak }
}

export function AvatarPackControls({ state, ready, mute, onSpeak, desktop: D }: { state: AvatarPreviewState; ready: boolean; /** patvirtintų frazių nėra – mygtuko nerodom */ mute: boolean; onSpeak: () => void; desktop: boolean }) {
  const t = useT()
  return (
    <div className="flex flex-col" style={{ gap: D ? 22 : 12, flex: 1, minHeight: D ? 300 : '100%', justifyContent: 'center' }}>
      <div aria-live="polite" style={{ minHeight: D ? 116 : 68, display: 'flex', alignItems: 'center' }}>
        {state.line
          ? <p style={{ margin: 0, font: `600 ${D ? 23 : 15}px/1.35 var(--ravenof-font-display)`, color: 'var(--ravenof-text-primary)', textWrap: 'balance' }}>„{state.line}“</p>
          : <p style={{ margin: 0, font: `400 ${D ? 17 : 12.5}px/1.5 var(--ravenof-font-body)`, color: 'var(--ravenof-text-secondary)', maxWidth: '44ch' }}>{t(mute ? 'shop.avatarPack.aboutMute' : 'shop.avatarPack.about')}</p>}
      </div>
      {!mute && <button type="button" onClick={onSpeak} disabled={!ready} data-testid="avatar-speak" className="ravenof-press flex items-center justify-center"
        style={{ gap: 10, alignSelf: 'flex-start', minHeight: D ? 48 : 40, padding: D ? '0 24px' : '0 16px', background: 'rgba(212,163,59,.1)', border: '1px solid var(--ravenof-border-gold)', borderRadius: 0,
          color: 'var(--ravenof-gold-bright)', font: `700 ${D ? 15 : 12}px var(--ravenof-font-display)`, letterSpacing: '.04em', cursor: ready ? 'pointer' : 'default', opacity: ready ? 1 : 0.45 }}>
        <Volume2 size={D ? 20 : 16} aria-hidden /> {t('shop.avatarPack.speak')}
      </button>}
    </div>
  )
}
