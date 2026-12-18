'use client'

// Audio redaktorius: kirpimas is priekio, galo ir vidurio, daliu sukeitimas,
// gabalu skolinimasis is kito iraso. Dekodavimas, kirpimas ir MP3 kodavimas
// vyksta narsykleje (Web Audio + lamejs is /vendor), originalai nekeiciami.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import manifest from '@/lib/game/avatarVoManifest.json'
import script from '@/lib/game/avatarVoScript.json'
import { createClient } from '@/lib/supabase/client'

type Lang = 'lt' | 'en'
type Src = { id: string; name: string; buf: AudioBuffer; mono: Float32Array; peaks: Float32Array }
type Part = { id: string; src: string | null; start: number; end: number; on: boolean }
type Mark = { state: '' | 'fix' | 'done'; note: string }
type Target = { slug: string; lang: Lang; file: string }
/** Kortos iškvietimo įrašas (localized_audio eilutė), atidarytas iš „Kortų balsai" (?clip=<id>). */
type CardClip = { id: string; ownerId: string; locale: string; url: string; label: string; /** čempiono gebėjimo įrašas (gameplay JSON), ne localized_audio */ skill?: { idx: number; n: number } }

const M = manifest as unknown as {
  voices: Record<string, Partial<Record<Lang, Record<string, number>>>>
  dialogs: { langs: string[]; lines: [string, string][] }[]
}
const S = script as unknown as { names: Record<string, string[]>; lines: Record<string, Record<string, string[]>> }

const PEAKS = 1400
const MARKS_KEY = 'rvn_audio_marks'
let uid = 0
const nid = () => 'p' + (++uid)

const fmt = (t: number) => {
  const m = Math.floor(t / 60)
  const s = t - m * 60
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2)
}

function clipList(slug: string, lang: Lang): string[] {
  const out: string[] = []
  const ev = M.voices[slug]?.[lang] ?? {}
  for (const [k, n] of Object.entries(ev)) for (let i = 1; i <= n; i++) out.push(`${k}-${i}.mp3`)
  for (const d of M.dialogs) {
    if (!d.langs.includes(lang)) continue
    for (const [who, file] of d.lines) if (who === slug && !out.includes(file)) out.push(file)
  }
  return out
}

function lineText(slug: string, file: string, lang: Lang): string {
  const row = S.lines[slug]?.[file.replace(/\.mp3$/, '')]
  const t = row?.[lang === 'lt' ? 0 : 1] ?? row?.[0] ?? ''
  return t.replace(/\[[^\]]*\]\s*/g, '').trim()
}

function toMono(buf: AudioBuffer): Float32Array {
  const out = new Float32Array(buf.length)
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const d = buf.getChannelData(c)
    for (let i = 0; i < d.length; i++) out[i] += d[i] / buf.numberOfChannels
  }
  return out
}

function makePeaks(mono: Float32Array): Float32Array {
  const out = new Float32Array(PEAKS)
  const step = mono.length / PEAKS
  for (let i = 0; i < PEAKS; i++) {
    let mx = 0
    const a = Math.floor(i * step), b = Math.min(mono.length, Math.floor((i + 1) * step) + 1)
    for (let j = a; j < b; j++) { const v = Math.abs(mono[j]); if (v > mx) mx = v }
    out[i] = mx
  }
  return out
}

function wavBlob(data: Float32Array, sr: number): Blob {
  const ab = new ArrayBuffer(44 + data.length * 2)
  const v = new DataView(ab)
  const w = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)) }
  w(0, 'RIFF'); v.setUint32(4, 36 + data.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  w(36, 'data'); v.setUint32(40, data.length * 2, true)
  for (let i = 0; i < data.length; i++) {
    const x = Math.max(-1, Math.min(1, data[i]))
    v.setInt16(44 + i * 2, x < 0 ? x * 0x8000 : x * 0x7fff, true)
  }
  return new Blob([ab], { type: 'audio/wav' })
}

type LameEncoder = { encodeBuffer(a: Int16Array): Int8Array; flush(): Int8Array }
type LameGlobal = { Mp3Encoder: new (ch: number, sr: number, kbps: number) => LameEncoder }

function loadLame(): Promise<LameGlobal> {
  const w = window as unknown as { lamejs?: LameGlobal }
  if (w.lamejs?.Mp3Encoder) return Promise.resolve(w.lamejs)
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = '/vendor/lame.min.js'
    s.onload = () => (w.lamejs?.Mp3Encoder ? resolve(w.lamejs) : reject(new Error('lamejs nerastas')))
    s.onerror = () => reject(new Error('Nepavyko užkrauti MP3 kodavimo bibliotekos'))
    document.head.appendChild(s)
  })
}

async function mp3Blob(data: Float32Array, sr: number, kbps: number): Promise<Blob> {
  const lame = await loadLame()
  const enc = new lame.Mp3Encoder(1, sr, kbps)
  const pcm = new Int16Array(data.length)
  for (let i = 0; i < data.length; i++) {
    const x = Math.max(-1, Math.min(1, data[i]))
    pcm[i] = x < 0 ? x * 0x8000 : x * 0x7fff
  }
  const chunks: BlobPart[] = []
  for (let i = 0; i < pcm.length; i += 1152) {
    const out = enc.encodeBuffer(pcm.subarray(i, i + 1152))
    if (out.length) chunks.push(new Uint8Array(out.buffer, out.byteOffset, out.length).slice())
  }
  const end = enc.flush()
  if (end.length) chunks.push(new Uint8Array(end.buffer, end.byteOffset, end.length).slice())
  return new Blob(chunks, { type: 'audio/mpeg' })
}

const panel: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }
const h2: React.CSSProperties = { margin: 0, fontSize: 13, letterSpacing: '0.1em', color: 'var(--gold)', fontWeight: 600 }
const hint: React.CSSProperties = { fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }
const btn = (active = false, disabled = false): React.CSSProperties => ({
  minHeight: 40, padding: '0 14px', borderRadius: 8, fontSize: 13, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1,
  border: '1px solid ' + (active ? 'rgba(212,163,59,0.5)' : 'var(--bg-border)'),
  background: active ? 'rgba(212,163,59,0.16)' : 'rgba(255,255,255,0.03)', color: active ? '#f0cf7a' : 'var(--text-primary)',
})
const field: React.CSSProperties = { height: 40, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--bg-border)', borderRadius: 8, color: 'var(--text-primary)', padding: '0 8px', fontSize: 14 }

export function AudioEditorClient() {
  const slugs = useMemo(() => Object.keys(M.voices).sort((a, b) => (S.names[a]?.[0] ?? a).localeCompare(S.names[b]?.[0] ?? b, 'lt')), [])
  const [slug, setSlug] = useState(slugs[0] ?? '')
  const [lang, setLang] = useState<Lang>('lt')
  const [target, setTarget] = useState<Target | null>(null)
  const [asExtra, setAsExtra] = useState(false)
  const [sources, setSources] = useState<Src[]>([])
  const [active, setActive] = useState('')
  const [parts, setPartsRaw] = useState<Part[]>([])
  const [undo, setUndo] = useState<Part[][]>([])
  const [redo, setRedo] = useState<Part[][]>([])
  const [sel, setSel] = useState<{ a: number; b: number }>({ a: 0, b: 0 })
  const [rate, setRate] = useState(1)
  const [smooth, setSmooth] = useState(true)
  const [normalize, setNormalize] = useState(false)
  const [kbps, setKbps] = useState(96)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [marks, setMarks] = useState<Record<string, Mark>>({})
  const [playPos, setPlayPos] = useState<number | null>(null)
  const [cardClip, setCardClip] = useState<CardClip | null>(null)

  const ctxRef = useRef<AudioContext | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const urlRef = useRef<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const dragRef = useRef<number | null>(null)
  const playMapRef = useRef<{ offset: number; scale: boolean } | null>(null)

  const src = sources.find((s) => s.id === active) ?? null
  const dur = src ? src.buf.duration : 0
  const clips = useMemo(() => clipList(slug, lang), [slug, lang])
  const markKey = (t: Target) => `${t.slug}/${t.lang}/${t.file}`

  useEffect(() => {
    try { setMarks(JSON.parse(localStorage.getItem(MARKS_KEY) ?? '{}')) } catch { /* nera issaugotu zymu */ }
    return () => { audioRef.current?.pause(); if (urlRef.current) URL.revokeObjectURL(urlRef.current) }
  }, [])

  const saveMark = (t: Target, patch: Partial<Mark>) => {
    setMarks((prev) => {
      const cur: Mark = prev[markKey(t)] ?? { state: '', note: '' }
      const next = { ...prev, [markKey(t)]: { ...cur, ...patch } }
      try { localStorage.setItem(MARKS_KEY, JSON.stringify(next)) } catch { /* localStorage nepasiekiamas */ }
      return next
    })
  }

  const setParts = useCallback((next: Part[]) => {
    setUndo((u) => [...u.slice(-49), parts])
    setRedo([])
    setPartsRaw(next)
  }, [parts])

  const getCtx = () => {
    if (!ctxRef.current) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      ctxRef.current = new AC()
    }
    return ctxRef.current
  }

  const addSource = async (name: string, data: ArrayBuffer, extra: boolean) => {
    const buf = await getCtx().decodeAudioData(data)
    const mono = toMono(buf)
    const s: Src = { id: nid(), name, buf, mono, peaks: makePeaks(mono) }
    if (extra && sources.length) {
      setSources((prev) => [...prev, s])
    } else {
      setSources([s])
      setPartsRaw([{ id: nid(), src: s.id, start: 0, end: buf.duration, on: true }])
      setUndo([]); setRedo([])
    }
    setActive(s.id)
    setSel({ a: 0, b: 0 })
  }

  const loadClip = async (file: string) => {
    setBusy(true); setMsg('')
    try {
      const res = await fetch(`/avatars/v2/${slug}/vo/${lang}/${file}`)
      if (!res.ok) throw new Error('Failas nerastas: ' + file)
      const extra = asExtra && sources.length > 0
      await addSource(`${S.names[slug]?.[0] ?? slug} · ${lang.toUpperCase()} · ${file}`, await res.arrayBuffer(), extra)
      if (!extra) setTarget({ slug, lang, file })
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Nepavyko užkrauti') }
    setBusy(false)
  }

  // Atėjus iš „Kortų balsai" (?clip=<id>): užkraunam tos kortos įrašą; išsaugojus jis pakeičiamas kortoje.
  const clipLoaded = useRef(false)
  useEffect(() => {
    if (clipLoaded.current) return
    let id: string | null = null
    let skillRef: string | null = null
    try { const sp = new URLSearchParams(window.location.search); id = sp.get('clip'); skillRef = sp.get('skill') } catch { /* */ }
    if (!id && !skillRef) return
    clipLoaded.current = true
    if (!id && skillRef) {
      const [cardId, idxS, lg, nS] = skillRef.split(':')
      const idx = Number(idxS), n = Number(nS)
      void (async () => {
        setBusy(true); setMsg('')
        try {
          const { data } = await createClient().from('cards').select('name, gameplay').eq('id', cardId).maybeSingle()
          const row = data as { name?: string; gameplay?: { championSkillConfig?: { skills?: { name?: string; voiceLines?: string[]; voiceLinesEn?: string[] }[] } } } | null
          const sk = row?.gameplay?.championSkillConfig?.skills?.[idx]
          const url = (lg === 'lt' ? sk?.voiceLines : sk?.voiceLinesEn)?.[n]
          if (!url) throw new Error('Gebėjimo įrašas nerastas.')
          const res = await fetch(url)
          if (!res.ok) throw new Error('Nepavyko atsisiųsti įrašo failo.')
          const label = `${row?.name ?? 'Čempionas'} · ${sk?.name || 'gebėjimas ' + (idx + 1)} · ${lg.toUpperCase()}`
          await addSource(label, await res.arrayBuffer(), false)
          setTarget(null)
          setCardClip({ id: skillRef as string, ownerId: cardId, locale: lg, url, label, skill: { idx, n } })
        } catch (e) { setMsg(e instanceof Error ? e.message : 'Nepavyko užkrauti gebėjimo įrašo') }
        setBusy(false)
      })()
      return
    }
    void (async () => {
      setBusy(true); setMsg('')
      try {
        const supabase = createClient()
        const { data: row, error } = await supabase.from('localized_audio').select('id, owner_id, locale, url').eq('id', id).maybeSingle()
        if (error || !row) throw new Error('Kortos įrašas nerastas.')
        const r = row as { id: string; owner_id: string; locale: string; url: string }
        const { data: card } = await supabase.from('cards').select('name, card_number').eq('id', r.owner_id).maybeSingle()
        const c = card as { name?: string; card_number?: string | null } | null
        const label = `${c?.name ?? 'Korta'} · ${r.locale.toUpperCase()}`
        const res = await fetch(r.url)
        if (!res.ok) throw new Error('Nepavyko atsisiųsti įrašo failo.')
        await addSource(label, await res.arrayBuffer(), false)
        setTarget(null)
        setCardClip({ id: r.id, ownerId: r.owner_id, locale: r.locale, url: r.url, label: `${label}${c?.card_number ? ' · ' + c.card_number : ''}` })
      } catch (e) { setMsg(e instanceof Error ? e.message : 'Nepavyko užkrauti kortos įrašo') }
      setBusy(false)
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const loadFile = async (f: File | undefined) => {
    if (!f) return
    setBusy(true); setMsg('')
    try {
      const extra = asExtra && sources.length > 0
      await addSource(f.name, await f.arrayBuffer(), extra)
      if (!extra) setTarget(null)
    } catch { setMsg('Nepavyko perskaityti failo. Tinka mp3, wav, ogg, m4a.') }
    setBusy(false)
  }

  // ── Rezultato surinkimas ──────────────────────────────────────────────────
  const sr = sources[0]?.buf.sampleRate ?? 44100
  const render = useCallback((list: Part[]): Float32Array => {
    const on = list.filter((p) => p.on && p.end > p.start)
    const total = on.reduce((n, p) => n + Math.round((p.end - p.start) * sr), 0)
    const out = new Float32Array(total)
    let at = 0
    for (const p of on) {
      const n = Math.round((p.end - p.start) * sr)
      const s = p.src ? sources.find((x) => x.id === p.src) : null
      if (s) {
        const from = Math.round(p.start * sr)
        out.set(s.mono.subarray(from, Math.min(s.mono.length, from + n)), at)
        if (smooth) {
          const f = Math.min(Math.round(0.008 * sr), Math.floor(n / 4))
          for (let i = 0; i < f; i++) { const g = i / f; out[at + i] *= g; out[at + n - 1 - i] *= g }
        }
      }
      at += n
    }
    if (normalize) {
      let peak = 0
      for (let i = 0; i < out.length; i++) { const v = Math.abs(out[i]); if (v > peak) peak = v }
      if (peak > 0.001) { const g = 0.89 / peak; for (let i = 0; i < out.length; i++) out[i] *= g }
    }
    return out
  }, [sources, sr, smooth, normalize])

  const resultLen = parts.filter((p) => p.on).reduce((n, p) => n + (p.end - p.start), 0)

  // ── Grojimas ──────────────────────────────────────────────────────────────
  const stop = () => { audioRef.current?.pause(); setPlayPos(null) }
  const playData = (data: Float32Array, offset: number | null) => {
    if (!data.length) { setMsg('Nėra ką groti.'); return }
    stop()
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    urlRef.current = URL.createObjectURL(wavBlob(data, sr))
    const a = audioRef.current ?? new Audio()
    audioRef.current = a
    a.src = urlRef.current
    a.playbackRate = rate
    ;(a as HTMLAudioElement & { preservesPitch?: boolean }).preservesPitch = true
    playMapRef.current = offset == null ? null : { offset, scale: true }
    a.ontimeupdate = () => { if (playMapRef.current) setPlayPos(playMapRef.current.offset + a.currentTime) }
    a.onended = () => setPlayPos(null)
    void a.play()
  }
  const playRange = (s: Src, a: number, b: number) => playData(s.mono.subarray(Math.round(a * sr), Math.round(b * sr)), s.id === active ? a : null)
  const playSource = () => { if (src) playRange(src, sel.a < dur - 0.05 ? sel.a : 0, dur) }
  const playSel = () => { if (src && sel.b > sel.a) playRange(src, sel.a, sel.b) }
  const playResult = () => playData(render(parts), null)
  const playPart = (p: Part) => { const s = sources.find((x) => x.id === p.src); if (s) playRange(s, p.start, p.end) }

  // ── Kirpimo veiksmai (veikia rodomo iraso dalis) ───────────────────────────
  const hasSel = sel.b - sel.a > 0.005
  const cursor = sel.a
  const mine = (p: Part) => p.src === active

  const trimStart = () => setParts(parts.flatMap((p) => {
    if (!mine(p) || p.start >= cursor) return [p]
    if (p.end <= cursor) return []
    return [{ ...p, start: cursor }]
  }))
  const trimEnd = () => {
    const t = hasSel ? sel.b : cursor
    setParts(parts.flatMap((p) => {
      if (!mine(p) || p.end <= t) return [p]
      if (p.start >= t) return []
      return [{ ...p, end: t }]
    }))
  }
  const splitAt = (list: Part[], t: number) => list.flatMap((p) => (mine(p) && t > p.start + 0.005 && t < p.end - 0.005
    ? [{ ...p, end: t }, { ...p, id: nid(), start: t }] : [p]))
  const split = () => setParts(splitAt(parts, cursor))
  const cutSel = () => {
    if (!hasSel) return
    const list = splitAt(splitAt(parts, sel.a), sel.b)
    setParts(list.map((p) => (mine(p) && p.start >= sel.a - 0.001 && p.end <= sel.b + 0.001 ? { ...p, on: false } : p)))
  }
  const addSel = () => { if (src && hasSel) setParts([...parts, { id: nid(), src: src.id, start: sel.a, end: sel.b, on: true }]) }
  const addPause = () => setParts([...parts, { id: nid(), src: null, start: 0, end: 0.15, on: true }])
  const move = (i: number, d: number) => {
    const j = i + d
    if (j < 0 || j >= parts.length) return
    const next = parts.slice(); const t = next[i]; next[i] = next[j]; next[j] = t
    setParts(next)
  }
  const resetParts = () => { const s0 = sources[0]; if (s0) setParts([{ id: nid(), src: s0.id, start: 0, end: s0.buf.duration, on: true }]) }
  const doUndo = () => { if (!undo.length) return; setRedo((r) => [...r, parts]); setPartsRaw(undo[undo.length - 1]); setUndo(undo.slice(0, -1)) }
  const doRedo = () => { if (!redo.length) return; setUndo((u) => [...u, parts]); setPartsRaw(redo[redo.length - 1]); setRedo(redo.slice(0, -1)) }

  // ── Banga ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const w = c.clientWidth, h = c.clientHeight, dpr = window.devicePixelRatio || 1
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr)
    const g = c.getContext('2d')
    if (!g) return
    g.scale(dpr, dpr)
    g.fillStyle = '#0c0a11'; g.fillRect(0, 0, w, h)
    if (!src || !dur) return
    const x = (t: number) => (t / dur) * w
    // Daliu spalvos: palikta, iskirpta; kas nepriklauso jokiai daliai - pritemdyta.
    const state = (t: number): number => {
      let st = 0
      for (const p of parts) if (p.src === src.id && t >= p.start && t < p.end) { if (p.on) return 2; st = 1 }
      return st
    }
    const colors = ['#4a4553', '#a35252', '#b99443']
    for (let i = 0; i < w; i++) {
      const pk = src.peaks[Math.min(PEAKS - 1, Math.floor((i / w) * PEAKS))]
      const bh = Math.max(1, pk * (h - 16))
      g.fillStyle = colors[state(((i + 0.5) / w) * dur)]
      g.fillRect(i, (h - bh) / 2, 1, bh)
    }
    if (sel.b > sel.a) {
      g.fillStyle = 'rgba(120,170,255,0.18)'; g.fillRect(x(sel.a), 0, x(sel.b) - x(sel.a), h)
      g.fillStyle = '#8fb4ff'; g.fillRect(x(sel.a), 0, 1.5, h); g.fillRect(x(sel.b) - 1.5, 0, 1.5, h)
    } else {
      g.fillStyle = '#8fb4ff'; g.fillRect(x(sel.a), 0, 1.5, h)
    }
    if (playPos != null) { g.fillStyle = '#ffffff'; g.fillRect(x(Math.min(dur, playPos)), 0, 1.5, h) }
  }, [src, dur, parts, sel, playPos])

  const tAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(dur, ((e.clientX - r.left) / r.width) * dur))
  }
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!src) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const t = tAt(e); dragRef.current = t; setSel({ a: t, b: t })
  }
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current == null) return
    const t = tAt(e), o = dragRef.current
    setSel({ a: Math.min(o, t), b: Math.max(o, t) })
  }
  const onUp = () => { dragRef.current = null }

  // ── Eksportas ─────────────────────────────────────────────────────────────
  const download = (blob: Blob, name: string) => {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob); a.download = name
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(a.href), 4000)
  }
  const exportAs = async (kind: 'mp3' | 'wav') => {
    const data = render(parts)
    if (!data.length) { setMsg('Rezultatas tuščias – palik bent vieną dalį.'); return }
    setBusy(true); setMsg('')
    try {
      const base = (target?.file ?? sources[0]?.name ?? 'audio').replace(/\.[a-z0-9]+$/i, '')
      if (kind === 'wav') download(wavBlob(data, sr), base + '.wav')
      else download(await mp3Blob(data, sr, kbps), base + '.mp3')
      if (target) saveMark(target, { state: 'done' })
      setMsg(target
        ? `Atsisiųsta. Įdėk failą į public/avatars/v2/${target.slug}/vo/${target.lang}/ (pakeisk seną) ir išleisk naują versiją.`
        : 'Atsisiųsta.')
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Nepavyko išsaugoti') }
    setBusy(false)
  }

  // Kortos įrašas: sukarpytas MP3 įkeliamas į card-audio ir pakeičia seną kortoje. Patvirtinimas nuimamas –
  // pakeistą įrašą reikia perklausyti ir patvirtinti iš naujo.
  const saveToCard = async () => {
    if (!cardClip) return
    const data = render(parts)
    if (!data.length) { setMsg('Rezultatas tuščias – palik bent vieną dalį.'); return }
    setBusy(true); setMsg('')
    try {
      const supabase = createClient()
      const blob = await mp3Blob(data, sr, kbps)
      const path = `cards/${cardClip.ownerId}/voice/${cardClip.locale}-${Date.now()}-edit.mp3`
      const up = await supabase.storage.from('card-audio').upload(path, blob, { upsert: true, contentType: 'audio/mpeg', cacheControl: '31536000' })
      if (up.error) throw new Error('Nepavyko įkelti: ' + up.error.message)
      const url = supabase.storage.from('card-audio').getPublicUrl(path).data.publicUrl
      if (cardClip.skill) {
        // gebėjimo įrašas gyvena kortos gameplay JSON: šviežiai nuskaitom, pakeičiam vieną URL, nuimam patvirtinimą
        type G = { championSkillConfig?: { skills?: { voiceLines?: string[]; voiceLinesEn?: string[]; voiceApproved?: { lt?: boolean; en?: boolean }; voiceApprovedUrls?: string[] }[] } }
        const { data } = await supabase.from('cards').select('gameplay').eq('id', cardClip.ownerId).maybeSingle()
        const g = ((data as { gameplay?: G } | null)?.gameplay) ?? null
        const sk = g?.championSkillConfig?.skills?.[cardClip.skill.idx]
        const key = cardClip.locale === 'lt' ? 'voiceLines' : 'voiceLinesEn'
        if (!g || !sk || !sk[key]?.[cardClip.skill.n]) throw new Error('Įkelta, bet gebėjimo įrašas kortoje neberastas.')
        const oldUrl = sk[key]![cardClip.skill.n]
        // senas „visa kalba" žymėjimas išskleidžiamas į atskirus įrašus; pakeistas įrašas lieka nepatvirtintas
        const okUrls = new Set<string>([...(sk.voiceApprovedUrls ?? []), ...(sk.voiceApproved?.lt ? sk.voiceLines ?? [] : []), ...(sk.voiceApproved?.en ? sk.voiceLinesEn ?? [] : [])])
        okUrls.delete(oldUrl)
        sk[key] = sk[key]!.map((u, i) => (i === cardClip.skill!.n ? url : u))
        sk.voiceApprovedUrls = [...okUrls]
        sk.voiceApproved = {}
        const upd = await supabase.from('cards').update({ gameplay: g }).eq('id', cardClip.ownerId)
        if (upd.error) throw new Error('Įkelta, bet nepavyko pakeisti kortoje: ' + upd.error.message)
      } else {
        let upd = await supabase.from('localized_audio').update({ url, approved: false, approved_at: null }).eq('id', cardClip.id)
        if (upd.error && /approved/.test(upd.error.message)) upd = await supabase.from('localized_audio').update({ url }).eq('id', cardClip.id)
        if (upd.error) throw new Error('Įkelta, bet nepavyko pakeisti kortoje: ' + upd.error.message)
      }
      // senas failas nebereikalingas – atlaisvinam saugyklą (jei jis buvo card-audio bucket'e)
      const old = /\/card-audio\/(.+)$/.exec(cardClip.url.split('?')[0])
      if (old) await supabase.storage.from('card-audio').remove([decodeURIComponent(old[1])])
      setCardClip({ ...cardClip, url })
      setMsg('Išsaugota kortoje. Grįžk į „Kortų balsai", perklausyk ir patvirtink.')
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Nepavyko išsaugoti') }
    setBusy(false)
  }

  const mark = target ? marks[markKey(target)] : undefined
  const text = target ? lineText(target.slug, target.file, target.lang) : ''
  const toolOff = !src

  return (
    <div style={{ padding: '24px clamp(16px, 3vw, 32px)', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <header style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Garsas / Audio redaktorius</span>
          <h1 style={{ margin: 0, fontFamily: 'var(--rvn-font-display)', fontSize: 26, fontWeight: 700, letterSpacing: '0.04em', color: 'var(--text-primary)' }}>Audio redaktorius</h1>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>MP3 kokybė
            <select value={kbps} onChange={(e) => setKbps(Number(e.target.value))} style={field}>
              <option value={64}>64 kbps (kaip dabar)</option><option value={96}>96 kbps</option><option value={128}>128 kbps</option>
            </select>
          </label>
          {cardClip && (
            <>
              <a href={`/admin/card-voices?card=${cardClip.ownerId}`} style={{ ...btn(), display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>‹ Kortų balsai</a>
              <button type="button" disabled={toolOff || busy} onClick={() => void saveToCard()}
                style={{ ...btn(false, toolOff || busy), minHeight: 44, background: '#4ec98a', color: '#0b1410', border: 0, fontWeight: 600 }}>Išsaugoti į kortą</button>
            </>
          )}
          <button type="button" style={btn(false, toolOff || busy)} disabled={toolOff || busy} onClick={() => void exportAs('wav')}>Atsisiųsti WAV</button>
          <button type="button" disabled={toolOff || busy} onClick={() => void exportAs('mp3')}
            style={{ ...btn(false, toolOff || busy), minHeight: 44, background: 'var(--gold)', color: '#14110a', border: 0, fontWeight: 600 }}>Atsisiųsti MP3</button>
        </div>
      </header>
      {cardClip && <div style={{ ...panel, padding: '10px 14px', fontSize: 14, borderColor: 'rgba(78,201,138,0.5)' }}>Redaguojamas kortos iškvietimo įrašas: <b>{cardClip.label}</b>. „Išsaugoti į kortą" pakeičia įrašą žaidime; po to jį reikia patvirtinti iš naujo.</div>}
      {msg && <div role="status" style={{ ...panel, padding: '10px 14px', fontSize: 14, color: 'var(--text-primary)' }}>{msg}</div>}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
        <aside aria-label="Įrašo pasirinkimas" style={{ ...panel, flex: '1 1 250px', maxWidth: 300, boxSizing: 'border-box' }}>
          <h2 style={h2}>1. PASIRINK ĮRAŠĄ</h2>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>Avataras
            <select value={slug} onChange={(e) => setSlug(e.target.value)} style={field}>
              {slugs.map((s) => <option key={s} value={s}>{S.names[s]?.[0] ?? s}</option>)}
            </select>
          </label>
          <div role="group" aria-label="Kalba" style={{ display: 'flex', gap: 6 }}>
            {(['lt', 'en'] as Lang[]).map((l) => <button key={l} type="button" style={{ ...btn(lang === l), flex: 1 }} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}
          </div>
          <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', fontSize: 13, color: 'var(--text-primary)' }}>
            <input type="checkbox" checked={asExtra} onChange={(e) => setAsExtra(e.target.checked)} style={{ marginTop: 3 }} />
            <span>Atidaryti kaip papildomą įrašą (gabalui pasiskolinti)</span>
          </label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 420, overflowY: 'auto' }}>
            {clips.map((f) => {
              const m = marks[`${slug}/${lang}/${f}`]
              const on = target?.slug === slug && target.lang === lang && target.file === f
              return (
                <button key={f} type="button" disabled={busy} onClick={() => void loadClip(f)}
                  style={{ ...btn(on), display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, textAlign: 'left', minHeight: 36 }}>
                  <span>{f.replace(/\.mp3$/, '')}</span>
                  {m?.state === 'fix' && <span style={{ fontSize: 11, color: '#f0cf7a' }}>Taisyti</span>}
                  {m?.state === 'done' && <span style={{ fontSize: 11, color: '#8fd0a0' }}>Pataisyta</span>}
                </button>
              )
            })}
            {clips.length === 0 && <span style={hint}>Šiam avatarui ir kalbai įrašų nėra.</span>}
          </div>
          <label style={{ ...btn(), display: 'flex', alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed' }}>
            + Įkelti failą (mp3, wav)
            <input type="file" accept="audio/*" onChange={(e) => { void loadFile(e.target.files?.[0]); e.target.value = '' }} style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} />
          </label>
        </aside>

        <main style={{ flex: '999 1 520px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
          {target && (
            <section style={{ ...panel, gap: 6 }}>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{S.names[target.slug]?.[0] ?? target.slug} · {target.lang.toUpperCase()} · {target.file}</span>
              <span style={{ fontSize: 18, lineHeight: 1.4, color: 'var(--text-primary)' }}>{text ? `„${text}“` : 'Šiai replikai teksto scenarijuje nėra.'}</span>
            </section>
          )}

          <section aria-label="Garso banga" style={panel}>
            <h2 style={h2}>2. PAŽYMĖK IR KIRPK</h2>
            {sources.length > 1 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {sources.map((s, i) => <button key={s.id} type="button" style={btn(s.id === active)} onClick={() => { setActive(s.id); setSel({ a: 0, b: 0 }) }}>{i === 0 ? 'Pagrindinis' : 'Papildomas ' + i}: {s.name}</button>)}
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <button type="button" style={btn(false, toolOff)} disabled={toolOff} onClick={playSource}>Groti įrašą</button>
              <button type="button" style={btn(false, toolOff || !hasSel)} disabled={toolOff || !hasSel} onClick={playSel}>Groti pažymėtą</button>
              <button type="button" style={btn(false, toolOff)} disabled={toolOff} onClick={playResult}>Groti rezultatą</button>
              <button type="button" style={btn()} onClick={stop}>Stop</button>
              <div role="group" aria-label="Greitis" style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
                {[0.5, 0.75, 1].map((r) => <button key={r} type="button" style={btn(rate === r)} onClick={() => { setRate(r); if (audioRef.current) audioRef.current.playbackRate = r }}>{String(r).replace('.', ',')}×</button>)}
              </div>
            </div>
            <canvas ref={canvasRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
              role="img" aria-label="Garso banga. Tempk pele, kad pažymėtum atkarpą."
              style={{ width: '100%', height: 180, borderRadius: 8, border: '1px solid var(--bg-border)', cursor: src ? 'crosshair' : 'default', touchAction: 'none' }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-secondary)' }}>
              <span>0:00</span>
              <span>{src ? (hasSel ? `Pažymėta ${fmt(sel.a)}–${fmt(sel.b)} (${(sel.b - sel.a).toFixed(2)} s)` : `Žymeklis ${fmt(sel.a)}`) : 'Pasirink įrašą kairėje'}</span>
              <span>{fmt(dur)}</span>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" style={btn(false, toolOff)} disabled={toolOff} onClick={trimStart}>Nukirpti pradžią iki žymeklio</button>
              <button type="button" style={btn(false, toolOff)} disabled={toolOff} onClick={trimEnd}>Nukirpti galą nuo žymeklio</button>
              <button type="button" style={btn(false, toolOff || !hasSel)} disabled={toolOff || !hasSel} onClick={cutSel}>Iškirpti pažymėtą</button>
              <button type="button" style={btn(false, toolOff)} disabled={toolOff} onClick={split}>Skelti ties žymekliu</button>
              <button type="button" style={btn(false, toolOff || !hasSel)} disabled={toolOff || !hasSel} onClick={addSel}>Pridėti pažymėtą kaip dalį</button>
              <button type="button" style={btn(false, toolOff)} disabled={toolOff} onClick={addPause}>Įterpti pauzę</button>
              <button type="button" style={btn(false, !undo.length)} disabled={!undo.length} onClick={doUndo}>Atšaukti</button>
              <button type="button" style={btn(false, !redo.length)} disabled={!redo.length} onClick={doRedo}>Pakartoti</button>
            </div>
            <span style={hint}>Spustelėk bangą – pastatysi žymeklį; tempk – pažymėsi atkarpą. Auksinė spalva – palikta, raudona – iškirpta, pilka – į rezultatą nepatenka. Originalus failas nekeičiamas.</span>
          </section>

          <section aria-label="Rezultato dalys" style={panel}>
            <h2 style={h2}>3. SUDĖK REZULTATĄ IŠ DALIŲ</h2>
            {parts.length === 0 && <span style={hint}>Dalių nėra. Atidaryk įrašą.</span>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {parts.map((p, i) => {
                const s = sources.find((x) => x.id === p.src)
                const si = s ? sources.indexOf(s) : -1
                return (
                  <div key={p.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 8, border: '1px solid ' + (p.on ? 'rgba(120,200,140,0.35)' : 'rgba(200,100,100,0.35)'), background: p.on ? 'rgba(120,200,140,0.07)' : 'rgba(200,100,100,0.07)' }}>
                    <span style={{ fontSize: 13, fontWeight: 600, minWidth: 64, color: 'var(--text-primary)' }}>Dalis {i + 1}</span>
                    <span style={{ fontSize: 13, color: 'var(--text-primary)', flex: '1 1 200px' }}>
                      {p.src == null ? `Pauzė ${(p.end - p.start).toFixed(2)} s` : `${si === 0 ? 'Pagrindinis' : 'Papildomas ' + si} · ${fmt(p.start)}–${fmt(p.end)} · ${(p.end - p.start).toFixed(2)} s`}
                    </span>
                    {p.src == null && (
                      <label style={{ fontSize: 12, color: 'var(--text-secondary)', display: 'flex', gap: 6, alignItems: 'center' }}>ms
                        <input type="number" min={20} max={2000} step={10} value={Math.round((p.end - p.start) * 1000)}
                          onChange={(e) => setParts(parts.map((x) => (x.id === p.id ? { ...x, end: Math.max(0.02, Number(e.target.value) / 1000) } : x)))} style={{ ...field, width: 84 }} />
                      </label>
                    )}
                    {p.src != null && <button type="button" style={btn()} onClick={() => playPart(p)}>Groti</button>}
                    <button type="button" style={btn(!p.on)} onClick={() => setParts(parts.map((x) => (x.id === p.id ? { ...x, on: !x.on } : x)))}>{p.on ? 'Išimti' : 'Grąžinti'}</button>
                    <button type="button" aria-label={`Perkelti dalį ${i + 1} aukštyn`} style={btn(false, i === 0)} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                    <button type="button" aria-label={`Perkelti dalį ${i + 1} žemyn`} style={btn(false, i === parts.length - 1)} disabled={i === parts.length - 1} onClick={() => move(i, 1)}>↓</button>
                    <button type="button" aria-label={`Ištrinti dalį ${i + 1}`} style={btn()} onClick={() => setParts(parts.filter((x) => x.id !== p.id))}>Trinti</button>
                  </div>
                )
              })}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center', fontSize: 13, color: 'var(--text-primary)' }}>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={smooth} onChange={(e) => setSmooth(e.target.checked)} /> Švelnus sujungimas (8 ms)</label>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}><input type="checkbox" checked={normalize} onChange={(e) => setNormalize(e.target.checked)} /> Suvienodinti garsumą</label>
              <button type="button" style={btn(false, !sources.length)} disabled={!sources.length} onClick={resetParts}>Pradėti iš naujo</button>
              <span style={{ marginLeft: 'auto', color: 'var(--text-secondary)' }}>Rezultato trukmė: <span style={{ color: 'var(--text-primary)' }}>{fmt(resultLen)}</span></span>
            </div>
          </section>
        </main>

        {target && (
          <aside aria-label="Pastabos" style={{ ...panel, flex: '1 1 220px', maxWidth: 260, boxSizing: 'border-box' }}>
            <h2 style={h2}>PASTABA SAU</h2>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>Kas negerai šiame įraše
              <textarea rows={5} value={mark?.note ?? ''} placeholder="Pvz.: blogas kirtis pirmame žodyje"
                onChange={(e) => saveMark(target, { note: e.target.value })}
                style={{ ...field, height: 'auto', padding: 8, fontFamily: 'inherit', fontSize: 13 }} />
            </label>
            <div role="group" aria-label="Būsena" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <button type="button" style={btn(mark?.state === 'fix')} onClick={() => saveMark(target, { state: mark?.state === 'fix' ? '' : 'fix' })}>Pažymėti „Taisyti“</button>
              <button type="button" style={btn(mark?.state === 'done')} onClick={() => saveMark(target, { state: mark?.state === 'done' ? '' : 'done' })}>Pažymėti „Pataisyta“</button>
            </div>
            <span style={hint}>Žymos ir pastabos saugomos tik šioje naršyklėje.</span>
            <span style={hint}>Kur dėti failą: public/avatars/v2/{target.slug}/vo/{target.lang}/{target.file}</span>
          </aside>
        )}
      </div>
    </div>
  )
}
