// Bendra sezono paso ir prisijungimo dovanų ekranų išvaizda (v920) – vienas šaltinis.
import type { CSSProperties } from 'react'
import { ART, C, DISPLAY } from './kit'

export const ICE = '#9fd0f5'          // antrasis akcentas (auksinė = galima atsiimti)
export const ICE_LINE = '#40577a'
export const ICE_BG = 'rgba(15,26,44,.92)'
export const READY_BG = '#2a2416'
export const TILE_BG = 'rgba(14,16,26,.9)'
export const TILE_LINE = '#343a50'
export const DONE = '#8fcfb3'
export const NOTE = '#c4bfcd'
export const DIM = '#a9a3b5'

export const btn: CSSProperties = { border: 0, cursor: 'pointer', fontFamily: DISPLAY, fontWeight: 800 }
export const goldBtn: CSSProperties = { ...btn, background: '#E2B958', color: '#14100a' }
export const iceBtn: CSSProperties = { ...btn, background: ICE, color: '#08111d' }
export const offBtn: CSSProperties = { ...btn, background: '#232636', color: '#b5b0bf', cursor: 'default' }
export const boxBtn: CSSProperties = { background: '#10131f', border: '1px solid #40465e', color: C.bone, cursor: 'pointer', display: 'grid', placeItems: 'center' }
export const screenBg = `linear-gradient(180deg,rgba(7,8,14,.72),rgba(7,8,14,.5) 45%,rgba(7,8,14,.94)), url('${ART.fortress}') center/cover no-repeat`
export const barStyle = (desktop: boolean): CSSProperties => ({ flex: 'none', display: 'flex', alignItems: 'center', gap: desktop ? 24 : 10, padding: desktop ? '12px 20px' : '5px 12px', background: 'rgba(8,8,14,.82)', borderBottom: '1px solid #2b2f40' })
