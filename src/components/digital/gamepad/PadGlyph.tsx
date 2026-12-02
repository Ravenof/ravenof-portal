// Valdiklio mygtuko ženklas pagal prijungtą valdiklį:
//   Xbox        – spalvoti A / B / X / Y, LB / RB / LT / RT, ☰ (Menu), ⧉ (View), LS / RS
//   PlayStation – ✕ ○ □ △ savo spalvomis, L1 / R1 / L2 / R2, OPTIONS, CREATE, L3 / R3
import type { CSSProperties } from 'react'
import type { PadBtn, PadType } from '@/lib/gamepad/core'

const INK = '#f3ead3'
const PLATE = '#17131d'
const EDGE = 'rgba(243,234,211,.55)'

const XBOX_FACE: Partial<Record<PadBtn, { l: string; c: string }>> = {
  a: { l: 'A', c: '#5DC21E' }, b: { l: 'B', c: '#E5352D' }, x: { l: 'X', c: '#2D7FF0' }, y: { l: 'Y', c: '#F2B90F' },
}
const PS_FACE: Partial<Record<PadBtn, string>> = { a: '#6E9BF0', b: '#F0605E', x: '#E48BC9', y: '#3FCBA5' }
const TEXT: Record<PadType, Partial<Record<PadBtn, string>>> = {
  xbox: { lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', l3: 'LS', r3: 'RS' },
  ps: { lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', l3: 'L3', r3: 'R3' },
}

export function PadGlyph({ btn, type, size = 20, style }: { btn: PadBtn; type: PadType; size?: number; style?: CSSProperties }) {
  const common: CSSProperties = { display: 'inline-block', flex: 'none', verticalAlign: 'middle', ...style }

  // ── petiniai mygtukai, gaidukai, svirčių paspaudimai ──
  const txt = TEXT[type][btn]
  if (txt) {
    const trigger = btn === 'lt' || btn === 'rt'
    const stick = btn === 'l3' || btn === 'r3'
    const w = Math.round(size * (stick ? 1 : 1.45))
    return (
      <svg aria-hidden width={w} height={size} viewBox={`0 0 ${stick ? 24 : 35} 24`} style={common}>
        {stick
          ? <><circle cx="12" cy="12" r="10.5" fill={PLATE} stroke={EDGE} strokeWidth="1.2" /><circle cx="12" cy="12" r="7.2" fill="none" stroke={EDGE} strokeWidth="0.9" /></>
          : trigger
            ? <path d="M10 2.5 H25 a7 7 0 0 1 7 7 V16.5 a5 5 0 0 1 -5 5 H8 a5 5 0 0 1 -5 -5 V9.5 a7 7 0 0 1 7 -7 Z" fill={PLATE} stroke={EDGE} strokeWidth="1.2" />
            : <rect x="2" y="5" width="31" height="14" rx="5" fill={PLATE} stroke={EDGE} strokeWidth="1.2" />}
        <text x={stick ? 12 : 17.5} y={stick ? 15.4 : 16.2} textAnchor="middle" fontSize={stick ? 8.6 : 10.5} fontWeight="800" fill={INK} fontFamily="Arial, Helvetica, sans-serif" letterSpacing="0.3">{txt}</text>
      </svg>
    )
  }

  // ── Start / Select ──
  if (btn === 'start' || btn === 'select') {
    if (type === 'ps') {
      return (
        <svg aria-hidden width={Math.round(size * 0.75)} height={size} viewBox="0 0 18 24" style={common}>
          <rect x="3.5" y="2.5" width="11" height="19" rx="5.5" fill={PLATE} stroke={EDGE} strokeWidth="1.2" />
          {btn === 'start'
            ? <path d="M6.5 9 H11.5 M6.5 12 H11.5 M6.5 15 H11.5" stroke={INK} strokeWidth="1.4" strokeLinecap="round" />
            : <path d="M6.6 14.5 L9 9 M9 15.5 V9.4 M11.4 14.5 L9 9" stroke={INK} strokeWidth="1.3" strokeLinecap="round" />}
        </svg>
      )
    }
    return (
      <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" style={common}>
        <circle cx="12" cy="12" r="10.5" fill={PLATE} stroke={EDGE} strokeWidth="1.2" />
        {btn === 'start'
          ? <path d="M7.5 8.5 H16.5 M7.5 12 H16.5 M7.5 15.5 H16.5" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
          : <><rect x="7" y="7.2" width="7.4" height="6" rx="1" fill="none" stroke={INK} strokeWidth="1.4" /><rect x="9.8" y="10.6" width="7.4" height="6" rx="1" fill={PLATE} stroke={INK} strokeWidth="1.4" /></>}
      </svg>
    )
  }

  // ── D-pad kryptis ──
  if (btn === 'up' || btn === 'down' || btn === 'left' || btn === 'right') {
    const rot = { up: 0, right: 90, down: 180, left: 270 }[btn]
    return (
      <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" style={common}>
        <path d="M9 2.5 H15 V9 H21.5 V15 H15 V21.5 H9 V15 H2.5 V9 H9 Z" fill={PLATE} stroke={EDGE} strokeWidth="1.1" strokeLinejoin="round" />
        <path d="M12 4.6 L14.3 8 H9.7 Z" fill={INK} transform={`rotate(${rot} 12 12)`} />
      </svg>
    )
  }

  // ── PlayStation figūros ──
  if (type === 'ps') {
    const c = PS_FACE[btn] ?? INK
    return (
      <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" style={common}>
        <circle cx="12" cy="12" r="10.8" fill="#101016" stroke="rgba(255,255,255,.28)" strokeWidth="1" />
        {btn === 'a' && <path d="M7.6 7.6 L16.4 16.4 M16.4 7.6 L7.6 16.4" stroke={c} strokeWidth="2.3" strokeLinecap="round" />}
        {btn === 'b' && <circle cx="12" cy="12" r="5.3" fill="none" stroke={c} strokeWidth="2.3" />}
        {btn === 'x' && <rect x="7.2" y="7.2" width="9.6" height="9.6" rx="0.6" fill="none" stroke={c} strokeWidth="2.3" />}
        {btn === 'y' && <path d="M12 6.3 L17.5 15.9 H6.5 Z" fill="none" stroke={c} strokeWidth="2.3" strokeLinejoin="round" />}
      </svg>
    )
  }

  // ── Xbox raidės ──
  const x = XBOX_FACE[btn] ?? { l: '?', c: INK }
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" style={common}>
      <circle cx="12" cy="12" r="10.8" fill={x.c} stroke="rgba(0,0,0,.55)" strokeWidth="1" />
      <circle cx="12" cy="12" r="10.8" fill="url(#rvnPadShine)" />
      <defs><radialGradient id="rvnPadShine" cx="0.35" cy="0.28" r="0.9"><stop offset="0" stopColor="#fff" stopOpacity=".38" /><stop offset=".55" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".28" /></radialGradient></defs>
      <text x="12" y="16.6" textAnchor="middle" fontSize="13" fontWeight="900" fill="#fff" fontFamily="Arial, Helvetica, sans-serif" style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,.45)', strokeWidth: 0.8 }}>{x.l}</text>
    </svg>
  )
}
