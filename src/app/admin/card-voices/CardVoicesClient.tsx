'use client'

// ── Kortų iškvietimo balsų tikrinimas ────────────────────────────────────────
// Katalogas kaip kortų sąraše: atsidarai kortą → paklausai LT ir EN įrašų → redaguoji (Audio redaktorius)
// → patvirtini. Žaidime groja TIK patvirtinti įrašai:
//   • patvirtinta pasirinkta kalba → groja ji;
//   • patvirtinta tik kita kalba (pvz. tik EN) → groja ji, kad ir kokia kalba pasirinkta;
//   • nepatvirtinta nieko → iškviečiant balso nėra.
// Duomenys: lentelė localized_audio (owner_type='card', trigger='summon'), failai – bucket'e card-audio.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'

type Lang = 'lt' | 'en'
type CardRow = { id: string; card_number: string | null; name: string; image_url: string | null; status: string | null; is_champion: boolean | null; faction: { id: number; name: string; color_hex: string | null } | null }
type Clip = { id: string; owner_id: string; locale: Lang; url: string; transcript: string | null; approved: boolean; sort_order: number }
type St = 'none' | 'review' | 'ok'
/** Čempiono gebėjimo balsai (cards.gameplay.championSkillConfig.skills[i]). */
type Skill = { idx: number; name: string; lt: string[]; en: string[]; ok: string[] }
type RawSkill = { name?: string; voiceLines?: string[]; voiceLinesEn?: string[]; voiceApproved?: { lt?: boolean; en?: boolean }; voiceApprovedUrls?: string[] }
type RawGameplay = { championSkillConfig?: { skills?: RawSkill[] } } & Record<string, unknown>
type Filter = 'all' | 'review' | 'none' | 'ok' | 'partial'

const LANGS: Lang[] = ['lt', 'en']
const stColor: Record<St, string> = { none: 'rgba(255,255,255,0.28)', review: '#e0a93b', ok: '#4ec98a' }
const stText: Record<St, string> = { none: 'nėra', review: 'tikrinti', ok: 'patvirtinta' }
const panel: React.CSSProperties = { background: 'var(--bg-surface)', border: '1px solid var(--bg-border)', borderRadius: 12, padding: 16 }
const btn = (tone: 'plain' | 'gold' | 'green' | 'red' = 'plain', disabled = false): React.CSSProperties => ({
  minHeight: 38, padding: '0 12px', borderRadius: 8, fontSize: 13, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.45 : 1, whiteSpace: 'nowrap',
  border: '1px solid ' + (tone === 'gold' ? 'rgba(212,163,59,0.55)' : tone === 'green' ? 'rgba(78,201,138,0.55)' : tone === 'red' ? 'rgba(214,90,90,0.5)' : 'var(--bg-border)'),
  background: tone === 'gold' ? 'rgba(212,163,59,0.16)' : tone === 'green' ? 'rgba(78,201,138,0.14)' : tone === 'red' ? 'rgba(214,90,90,0.1)' : 'rgba(255,255,255,0.03)',
  color: tone === 'gold' ? '#f0cf7a' : tone === 'green' ? '#8fe3b6' : tone === 'red' ? '#f0a0a0' : 'var(--text-primary)',
})
const field: React.CSSProperties = { height: 40, background: 'rgba(255,255,255,0.03)', border: '1px solid var(--bg-border)', borderRadius: 8, color: 'var(--text-primary)', padding: '0 10px', fontSize: 14 }

function stOf(clips: Clip[]): St { return clips.length === 0 ? 'none' : clips.some((c) => c.approved) ? 'ok' : 'review' }

export function CardVoicesClient() {
  const [cards, setCards] = useState<CardRow[] | null>(null)
  const [clips, setClips] = useState<Clip[]>([])
  const [err, setErr] = useState('')
  const [noColumn, setNoColumn] = useState(false)
  const [q, setQ] = useState('')
  const [faction, setFaction] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [playing, setPlaying] = useState<string | null>(null)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [skills, setSkills] = useState<Skill[] | null>(null)

  const load = useCallback(async () => {
    const supabase = createClient()
    setErr('')
    const { data: cs, error: e1 } = await supabase.from('cards')
      .select('id, card_number, name, image_url, status, is_champion, faction:factions ( id, name, color_hex )')
      .order('card_number', { ascending: true, nullsFirst: false }).order('name').range(0, 1999)
    if (e1) { setErr('Nepavyko užkrauti kortų: ' + e1.message); setCards([]); return }
    const all: Clip[] = []
    let missing = false
    for (let from = 0; ; from += 1000) {
      let res = await supabase.from('localized_audio').select('id, owner_id, locale, url, transcript, approved, sort_order')
        .eq('owner_type', 'card').eq('trigger', 'summon').order('sort_order').range(from, from + 999)
      if (res.error && /approved/.test(res.error.message)) {
        // migracija dar nepaleista: rodom įrašus be patvirtinimo būsenos
        missing = true
        res = await supabase.from('localized_audio').select('id, owner_id, locale, url, transcript, sort_order')
          .eq('owner_type', 'card').eq('trigger', 'summon').order('sort_order').range(from, from + 999) as unknown as typeof res
      }
      if (res.error) { setErr('Nepavyko užkrauti įrašų: ' + res.error.message); break }
      const rows = (res.data ?? []) as unknown as Clip[]
      for (const r of rows) all.push({ ...r, approved: !!r.approved })
      if (rows.length < 1000) break
    }
    setNoColumn(missing)
    setCards((cs ?? []) as unknown as CardRow[])
    setClips(all)
  }, [])
  useEffect(() => { void load() }, [load])

  // atidaryta korta iš nuorodos (?card=<id>) – grįžus iš redaktoriaus
  useEffect(() => { try { const c = new URLSearchParams(window.location.search).get('card'); if (c) setOpenId(c) } catch { /* */ } }, [])

  const byCard = useMemo(() => {
    const m = new Map<string, Record<Lang, Clip[]>>()
    for (const c of clips) {
      let e = m.get(c.owner_id); if (!e) { e = { lt: [], en: [] }; m.set(c.owner_id, e) }
      if (c.locale === 'lt' || c.locale === 'en') e[c.locale].push(c)
    }
    return m
  }, [clips])
  const stateOf = useCallback((id: string): Record<Lang, St> => {
    const e = byCard.get(id)
    return { lt: stOf(e?.lt ?? []), en: stOf(e?.en ?? []) }
  }, [byCard])

  const factions = useMemo(() => {
    const m = new Map<number, string>()
    for (const c of cards ?? []) if (c.faction) m.set(c.faction.id, c.faction.name)
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'lt'))
  }, [cards])

  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (cards ?? []).filter((c) => {
      if (s && !(c.name.toLowerCase().includes(s) || (c.card_number ?? '').toLowerCase().includes(s))) return false
      if (faction && String(c.faction?.id ?? '') !== faction) return false
      const st = stateOf(c.id)
      if (filter === 'review') return st.lt === 'review' || st.en === 'review'
      if (filter === 'none') return st.lt === 'none' && st.en === 'none'
      if (filter === 'ok') return st.lt === 'ok' && st.en === 'ok'
      if (filter === 'partial') return (st.lt === 'ok') !== (st.en === 'ok')
      return true
    })
  }, [cards, q, faction, filter, stateOf])

  const counts = useMemo(() => {
    let review = 0, none = 0, ok = 0, partial = 0
    for (const c of cards ?? []) {
      const st = stateOf(c.id)
      if (st.lt === 'review' || st.en === 'review') review++
      if (st.lt === 'none' && st.en === 'none') none++
      if (st.lt === 'ok' && st.en === 'ok') ok++
      if ((st.lt === 'ok') !== (st.en === 'ok')) partial++
    }
    return { review, none, ok, partial, all: (cards ?? []).length }
  }, [cards, stateOf])

  const open = openId ? (cards ?? []).find((c) => c.id === openId) ?? null : null
  const openIdx = open ? list.findIndex((c) => c.id === open.id) : -1
  const go = (d: -1 | 1) => { const n = list[openIdx + d]; if (n) { stop(); setOpenId(n.id) } }

  const stop = () => { audioRef.current?.pause(); audioRef.current = null; setPlaying(null) }
  const play = (c: Clip) => {
    if (playing === c.id) { stop(); return }
    stop()
    const a = new Audio(c.url)
    audioRef.current = a; setPlaying(c.id)
    a.onended = () => setPlaying((p) => (p === c.id ? null : p))
    a.onerror = () => { setPlaying(null); setErr('Nepavyko paleisti įrašo (failas nerastas?).') }
    void a.play().catch(() => setPlaying(null))
  }
  useEffect(() => () => { audioRef.current?.pause() }, [])

  const setApproved = async (ids: string[], approved: boolean) => {
    if (!ids.length) return
    setBusy(true); setErr('')
    const { error } = await createClient().from('localized_audio').update({ approved, approved_at: approved ? new Date().toISOString() : null }).in('id', ids)
    setBusy(false)
    if (error) { setErr(/approved/.test(error.message) ? 'Duomenų bazėje dar nėra patvirtinimo stulpelio – paleisk KORTU-BALSU-PATVIRTINIMAS-PALEISTI.sql.' : 'Nepavyko išsaugoti: ' + error.message); return }
    setClips((cs) => cs.map((c) => (ids.includes(c.id) ? { ...c, approved } : c)))
  }
  const remove = async (c: Clip) => {
    if (!window.confirm('Ištrinti šį įrašą iš kortos? Failas saugykloje taip pat bus pašalintas.')) return
    setBusy(true); setErr('')
    const supabase = createClient()
    const { error } = await supabase.from('localized_audio').delete().eq('id', c.id)
    if (!error) { const m = /\/card-audio\/(.+)$/.exec(c.url.split('?')[0]); if (m) await supabase.storage.from('card-audio').remove([decodeURIComponent(m[1])]) }
    setBusy(false)
    if (error) { setErr('Nepavyko ištrinti: ' + error.message); return }
    setClips((cs) => cs.filter((x) => x.id !== c.id))
  }
  const upload = async (card: CardRow, lang: Lang, f: File | undefined) => {
    if (!f) return
    if (f.size > 2 * 1024 * 1024) { setErr('Failas per didelis (iki 2 MB).'); return }
    setBusy(true); setErr('')
    const supabase = createClient()
    const safe = f.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').slice(-60)
    const path = `cards/${card.card_number || card.id}/voice/${lang}-${Date.now()}-${safe}`
    const up = await supabase.storage.from('card-audio').upload(path, f, { upsert: true, contentType: f.type || 'audio/mpeg', cacheControl: '31536000' })
    if (up.error) { setBusy(false); setErr('Nepavyko įkelti: ' + up.error.message); return }
    const url = supabase.storage.from('card-audio').getPublicUrl(path).data.publicUrl
    const n = (byCard.get(card.id)?.[lang] ?? []).length
    const ins = await supabase.from('localized_audio').insert({ owner_type: 'card', owner_id: card.id, locale: lang, trigger: 'summon', url, sort_order: n }).select('id, owner_id, locale, url, transcript, sort_order').single()
    setBusy(false)
    if (ins.error) { setErr('Įkelta, bet nepavyko įrašyti: ' + ins.error.message); return }
    setClips((cs) => [...cs, { ...(ins.data as unknown as Clip), approved: false }])
  }

  // Čempiono gebėjimų balsai – užkraunam atidarius čempiono kortą. Tvirtinama PO VIENĄ įrašą (voiceApprovedUrls);
  // senas „visa kalba" žymėjimas (voiceApproved) išskleidžiamas į atskirus įrašus.
  const approvedOf = (sk: RawSkill): string[] => Array.from(new Set([...(sk.voiceApprovedUrls ?? []), ...(sk.voiceApproved?.lt ? sk.voiceLines ?? [] : []), ...(sk.voiceApproved?.en ? sk.voiceLinesEn ?? [] : [])]))
  const readSkills = (g: RawGameplay | null): Skill[] => (g?.championSkillConfig?.skills ?? []).map((sk, idx) => ({ idx, name: sk.name || `Gebėjimas ${idx + 1}`, lt: sk.voiceLines ?? [], en: sk.voiceLinesEn ?? [], ok: approvedOf(sk) }))
  useEffect(() => {
    setSkills(null)
    if (!open?.is_champion) return
    let alive = true
    void createClient().from('cards').select('gameplay').eq('id', open.id).maybeSingle().then(({ data }) => {
      if (alive) setSkills(readSkills(((data as { gameplay?: RawGameplay } | null)?.gameplay) ?? null))
    })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open?.id])
  // Čempiono fazės – atskiros kortos tuo pačiu vardu, o gebėjimų balsai jose tie patys. Todėl patvirtinimas
  // (ir atšaukimas) pritaikomas VISOMS to čempiono fazėms: tas pats failas arba, jei fazėje įkelta atskira
  // kopija, tas pats gebėjimas / kalba / eilės numeris.
  const phaseIds = (cardId: string): string[] => {
    const me = (cards ?? []).find((c) => c.id === cardId)
    if (!me) return [cardId]
    const sib = (cards ?? []).filter((c) => c.is_champion && c.name === me.name).map((c) => c.id)
    return [cardId, ...sib.filter((id) => id !== cardId)]
  }
  const setSkillApproved = async (cardId: string, idx: number, lang: Lang, n: number, url: string, approved: boolean) => {
    setBusy(true); setErr('')
    const supabase = createClient()
    const key = lang === 'lt' ? 'voiceLines' : 'voiceLinesEn'
    let mine: RawGameplay | null = null, failed = 0
    for (const id of phaseIds(cardId)) {
      // šviežias skaitymas: keičiam tik patvirtinimo lauką, kad neperrašytume kitų kortos pakeitimų
      const { data, error } = await supabase.from('cards').select('gameplay').eq('id', id).maybeSingle()
      const g = ((data as { gameplay?: RawGameplay } | null)?.gameplay) ?? null
      const list = g?.championSkillConfig?.skills
      if (error || !g || !list) { if (id === cardId) failed++; continue }
      let changed = false
      list.forEach((sk, i) => {
        const has = (sk.voiceLines ?? []).includes(url) || (sk.voiceLinesEn ?? []).includes(url)
        const target = has ? url : (i === idx ? sk[key]?.[n] : undefined)     // kita fazė su atskira failo kopija
        if (!target) return
        const cur = approvedOf(sk).filter((u) => u !== target)
        list[i] = { ...sk, voiceApprovedUrls: approved ? [...cur, target] : cur, voiceApproved: {} }
        changed = true
      })
      if (changed) { const up = await supabase.from('cards').update({ gameplay: g }).eq('id', id); if (up.error) failed++ }
      if (id === cardId) mine = g
    }
    setBusy(false)
    if (failed) setErr('Ne visoms čempiono fazėms pavyko išsaugoti – atidaryk kitas fazes ir patikrink.')
    if (mine) setSkills(readSkills(mine))
  }
  // Netinkamo gebėjimo įrašo trynimas: išimamas iš kortos (ir iš patvirtintų), failas pašalinamas iš saugyklos
  const removeSkillClip = async (cardId: string, idx: number, lang: Lang, url: string) => {
    if (!window.confirm('Ištrinti šį gebėjimo įrašą iš kortos? Failas saugykloje taip pat bus pašalintas.')) return
    setBusy(true); setErr('')
    if (playing === url) stop()
    const supabase = createClient()
    const { data, error } = await supabase.from('cards').select('gameplay').eq('id', cardId).maybeSingle()
    const g = ((data as { gameplay?: RawGameplay } | null)?.gameplay) ?? null
    const list = g?.championSkillConfig?.skills
    if (error || !g || !list?.[idx]) { setBusy(false); setErr('Nepavyko nuskaityti kortos gebėjimų.'); return }
    const key = lang === 'lt' ? 'voiceLines' : 'voiceLinesEn'
    const ok = approvedOf(list[idx]).filter((u) => u !== url)
    list[idx] = { ...list[idx], [key]: (list[idx][key] ?? []).filter((u) => u !== url), voiceApprovedUrls: ok, voiceApproved: {} }
    const up = await supabase.from('cards').update({ gameplay: g }).eq('id', cardId)
    if (!up.error) { const m = /\/card-audio\/(.+)$/.exec(url.split('?')[0]); if (m) await supabase.storage.from('card-audio').remove([decodeURIComponent(m[1])]) }
    setBusy(false)
    if (up.error) { setErr('Nepavyko ištrinti: ' + up.error.message); return }
    setSkills(readSkills(g))
  }
  const playUrl = (url: string) => play({ id: url, url } as Clip)

  // klaviatūra peržiūroje: ← → kita korta, Esc uždaryti
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return
      if (e.key === 'Escape') { stop(); setOpenId(null) }
      else if (e.key === 'ArrowRight') { go(1) }
      else if (e.key === 'ArrowLeft') { go(-1) }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, openIdx, list])

  const willPlay = (st: Record<Lang, St>): string => {
    if (st.lt === 'ok' && st.en === 'ok') return 'Žaidime: LT kalba – LT įrašas, EN kalba – EN įrašas.'
    if (st.en === 'ok') return 'Žaidime: visomis kalbomis groja EN įrašas (LT dar nepatvirtintas).'
    if (st.lt === 'ok') return 'Žaidime: visomis kalbomis groja LT įrašas (EN dar nepatvirtintas).'
    return 'Žaidime: iškviečiant balso nėra (nepatvirtintas nė vienas įrašas).'
  }
  const chip = (lang: Lang, st: St) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11, padding: '2px 7px', borderRadius: 999, border: '1px solid ' + stColor[st], color: stColor[st] }}>
      {lang.toUpperCase()} · {stText[st]}
    </span>
  )
  const fBtn = (f: Filter, label: string, n: number) => (
    <button type="button" key={f} onClick={() => setFilter(f)} style={btn(filter === f ? 'gold' : 'plain')}>{label} <span style={{ opacity: 0.7 }}>{n}</span></button>
  )

  if (!cards) return <div style={panel}>Kraunama…</div>

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {noColumn && <div role="alert" style={{ ...panel, borderColor: 'rgba(224,169,59,0.6)', color: '#f0cf7a', fontSize: 14 }}>Patvirtinimas dar neįjungtas duomenų bazėje. Supabase SQL Editor'iuje paleisk failą <b>KORTU-BALSU-PATVIRTINIMAS-PALEISTI.sql</b> – iki tol klausytis ir redaguoti galima, bet patvirtinti ne.</div>}
      {err && <div role="alert" style={{ ...panel, borderColor: 'rgba(214,90,90,0.5)', color: '#f0a0a0', fontSize: 14 }}>{err}</div>}

      <div style={{ ...panel, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ieškoti pagal vardą ar numerį" style={{ ...field, flex: '1 1 220px' }} />
        <select value={faction} onChange={(e) => setFaction(e.target.value)} style={field}>
          <option value="">Visos frakcijos</option>
          {factions.map(([id, name]) => <option key={id} value={String(id)}>{name}</option>)}
        </select>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {fBtn('all', 'Visos', counts.all)}
          {fBtn('review', 'Reikia tikrinti', counts.review)}
          {fBtn('partial', 'Patvirtinta viena kalba', counts.partial)}
          {fBtn('ok', 'Patvirtinta LT ir EN', counts.ok)}
          {fBtn('none', 'Be įrašų', counts.none)}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12 }}>
        {list.map((c) => {
          const st = stateOf(c.id)
          return (
            <button type="button" key={c.id} onClick={() => setOpenId(c.id)}
              style={{ ...panel, padding: 8, cursor: 'pointer', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 6, color: 'var(--text-primary)' }}>
              <span style={{ display: 'block', aspectRatio: '783 / 1062', borderRadius: 6, overflow: 'hidden', background: '#0c0a10' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.image_url && <img src={c.image_url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
              </span>
              <span style={{ fontSize: 13, fontWeight: 600, lineHeight: 1.25 }}>{c.name}</span>
              <span style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>{chip('lt', st.lt)}{chip('en', st.en)}</span>
            </button>
          )
        })}
        {list.length === 0 && <div style={{ ...panel, gridColumn: '1 / -1', color: 'var(--text-secondary)' }}>Pagal šiuos filtrus kortų nėra.</div>}
      </div>

      {open && (() => {
        const st = stateOf(open.id)
        const e = byCard.get(open.id) ?? { lt: [], en: [] }
        return (
          <div role="dialog" aria-modal="true" onClick={() => { stop(); setOpenId(null) }}
            style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(4,3,7,0.86)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
            <div onClick={(ev) => ev.stopPropagation()} style={{ ...panel, width: 'min(1040px, 100%)', maxHeight: '94vh', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" style={btn('plain', openIdx <= 0)} disabled={openIdx <= 0} onClick={() => go(-1)}>‹ Ankstesnė</button>
                <button type="button" style={btn('plain', openIdx < 0 || openIdx >= list.length - 1)} disabled={openIdx < 0 || openIdx >= list.length - 1} onClick={() => go(1)}>Kita ›</button>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{openIdx >= 0 ? `${openIdx + 1} / ${list.length}` : ''}</span>
                <span style={{ flex: 1 }} />
                <Link href={`/admin/cards/${open.id}`} style={{ ...btn(), display: 'inline-flex', alignItems: 'center' }}>Kortos redagavimas</Link>
                <button type="button" style={btn()} onClick={() => { stop(); setOpenId(null) }}>Uždaryti</button>
              </div>
              <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                <div style={{ flex: '0 0 220px', maxWidth: '100%' }}>
                  <div style={{ aspectRatio: '783 / 1062', borderRadius: 8, overflow: 'hidden', background: '#0c0a10' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {open.image_url && <img src={open.image_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />}
                  </div>
                  <div style={{ marginTop: 8, fontSize: 17, fontWeight: 700 }}>{open.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{open.card_number ?? ''}{open.faction ? ' · ' + open.faction.name : ''}</div>
                </div>
                <div style={{ flex: '1 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div style={{ fontSize: 14, padding: '10px 12px', borderRadius: 8, background: 'rgba(255,255,255,0.04)', border: '1px solid var(--bg-border)' }}>{willPlay(st)}</div>
                  {LANGS.map((lang) => (
                    <section key={lang} style={{ border: '1px solid var(--bg-border)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 13, letterSpacing: '0.1em', color: 'var(--gold)', fontWeight: 600 }}>{lang === 'lt' ? 'LIETUVIŲ' : 'ANGLŲ'}</span>
                        {chip(lang, st[lang])}
                        <span style={{ flex: 1 }} />
                        <label style={{ ...btn('plain', busy), display: 'inline-flex', alignItems: 'center' }}>
                          Įkelti įrašą
                          <input type="file" accept="audio/mpeg,audio/ogg,audio/wav,.mp3,.ogg,.wav" disabled={busy} style={{ display: 'none' }} onChange={(ev) => { void upload(open, lang, ev.target.files?.[0]); ev.target.value = '' }} />
                        </label>
                      </div>
                      {e[lang].length === 0 && <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Šia kalba įrašo nėra.</div>}
                      {e[lang].map((c) => (
                        <div key={c.id} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: 8, borderRadius: 8, background: c.approved ? 'rgba(78,201,138,0.07)' : 'rgba(255,255,255,0.03)' }}>
                          <button type="button" style={{ ...btn(playing === c.id ? 'gold' : 'plain'), minWidth: 104 }} onClick={() => play(c)}>{playing === c.id ? '■ Stabdyti' : '▶ Klausyti'}</button>
                          <span style={{ flex: '1 1 160px', minWidth: 0, fontSize: 13, color: c.transcript ? 'var(--text-primary)' : 'var(--text-secondary)' }}>{c.transcript || 'Teksto nėra'}</span>
                          <Link href={`/admin/audio-editor?clip=${c.id}`} style={{ ...btn(), display: 'inline-flex', alignItems: 'center' }}>Redaguoti</Link>
                          {c.approved
                            ? <button type="button" style={btn('green', busy)} disabled={busy} onClick={() => void setApproved([c.id], false)}>✓ Patvirtinta</button>
                            : <button type="button" style={btn('gold', busy || noColumn)} disabled={busy || noColumn} onClick={() => void setApproved([c.id], true)}>Patvirtinti</button>}
                          <button type="button" style={btn('red', busy)} disabled={busy} onClick={() => void remove(c)}>Ištrinti</button>
                        </div>
                      ))}
                    </section>
                  ))}
                  {open.is_champion && (
                    <section style={{ border: '1px solid var(--bg-border)', borderRadius: 10, padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                      <span style={{ fontSize: 13, letterSpacing: '0.1em', color: 'var(--gold)', fontWeight: 600 }}>ČEMPIONO GEBĖJIMŲ BALSAI</span>
                      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>Patvirtinimas galioja visoms šio čempiono fazėms – užtenka patvirtinti vienoje.</span>
                      {!skills && <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Kraunama…</div>}
                      {skills && skills.every((k) => !k.lt.length && !k.en.length) && <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>Gebėjimai balso įrašų neturi (įkeliami kortos redagavime).</div>}
                      {skills?.filter((k) => k.lt.length || k.en.length).map((k) => (
                        <div key={k.idx} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderRadius: 8, background: 'rgba(255,255,255,0.03)' }}>
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{k.idx + 1}. {k.name}</span>
                          {LANGS.map((lang) => {
                            const urls = lang === 'lt' ? k.lt : k.en
                            const nOk = urls.filter((u) => k.ok.includes(u)).length
                            return (
                              <div key={lang} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                <div>{chip(lang, urls.length === 0 ? 'none' : nOk > 0 ? 'ok' : 'review')}{urls.length > 1 && <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--text-secondary)' }}>patvirtinta {nOk} iš {urls.length}</span>}</div>
                                {urls.map((u, n) => {
                                  const ok = k.ok.includes(u)
                                  return (
                                    <div key={u} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: 6, borderRadius: 8, background: ok ? 'rgba(78,201,138,0.07)' : 'transparent' }}>
                                      <button type="button" style={{ ...btn(playing === u ? 'gold' : 'plain'), minWidth: 64 }} onClick={() => playUrl(u)}>{playing === u ? '■' : '▶'} {n + 1}</button>
                                      <Link href={`/admin/audio-editor?skill=${open.id}:${k.idx}:${lang}:${n}`} style={{ ...btn(), display: 'inline-flex', alignItems: 'center' }}>Redaguoti</Link>
                                      <span style={{ flex: 1 }} />
                                      {ok
                                        ? <button type="button" style={btn('green', busy)} disabled={busy} onClick={() => void setSkillApproved(open.id, k.idx, lang, n, u, false)}>✓ Patvirtinta</button>
                                        : <button type="button" style={btn('gold', busy)} disabled={busy} onClick={() => void setSkillApproved(open.id, k.idx, lang, n, u, true)}>Patvirtinti</button>}
                                      <button type="button" style={btn('red', busy)} disabled={busy} onClick={() => void removeSkillClip(open.id, k.idx, lang, u)}>Ištrinti</button>
                                    </div>
                                  )
                                })}
                              </div>
                            )
                          })}
                        </div>
                      ))}
                    </section>
                  )}
                </div>
              </div>
            </div>
          </div>
        )
      })()}
    </div>
  )
}
