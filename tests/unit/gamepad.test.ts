import { describe, expect, it } from 'vitest'
import { detectPadType, dpadFromAxes } from '@/lib/gamepad/core'
import { pickInDirection, type Box } from '@/lib/gamepad/spatial'

const box = (x: number, y: number, w = 100, h = 40): Box => ({ x, y, w, h })

describe('gamepad: valdiklio tipo atpažinimas', () => {
  it('Xbox', () => {
    expect(detectPadType('Xbox 360 Controller (XInput STANDARD GAMEPAD)')).toBe('xbox')
    expect(detectPadType('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)')).toBe('xbox')
  })
  it('PlayStation', () => {
    expect(detectPadType('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toBe('ps')
    expect(detectPadType('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)')).toBe('ps')
    expect(detectPadType('054c-05c4-Sony Computer Entertainment Wireless Controller')).toBe('ps')
  })
  it('nežinomas → Xbox ženklai', () => {
    expect(detectPadType('Generic USB Joystick')).toBe('xbox')
    expect(detectPadType('')).toBe('xbox')
  })
})

describe('gamepad: D-pad iš ašių (nestandartinis išdėstymas)', () => {
  it('standartinis valdiklis (16+ mygtukų) – ašių neliečiam', () => {
    expect(dpadFromAxes([0, 0, 0, 0, 0, 0, 1, 1], 17)).toEqual({})
  })
  it('ašys 6/7', () => {
    expect(dpadFromAxes([0, 0, 0, 0, 0, 0, -1, 0], 12)).toEqual({ left: true })
    expect(dpadFromAxes([0, 0, 0, 0, 0, 0, 1, 1], 12)).toEqual({ right: true, down: true })
  })
  it('hat ašis 9', () => {
    const hat = (v: number) => dpadFromAxes([0, 0, 0, 0, 0, 0, 0, 0, 0, v], 12)
    expect(hat(-1)).toEqual({ up: true })
    expect(hat(-0.4286)).toEqual({ right: true })
    expect(hat(0.1429)).toEqual({ down: true })
    expect(hat(0.7143)).toEqual({ left: true })
    expect(hat(-0.7143)).toEqual({ up: true, right: true })
    expect(hat(1.2857)).toEqual({})
  })
})

describe('gamepad: erdvinė navigacija', () => {
  it('eilutėje ima artimiausią kaimyną', () => {
    const row = [box(120, 0), box(240, 0), box(360, 0)]
    expect(pickInDirection(box(0, 0), 'right', row)).toBe(0)
    expect(pickInDirection(box(240, 0), 'left', [box(0, 0), box(120, 0)])).toBe(1)
  })
  it('žemyn – tas, kuris po apačia, o ne artimesnis įstrižai', () => {
    const list = [box(0, 60), box(130, 50)]
    expect(pickInDirection(box(0, 0), 'down', list)).toBe(0)
  })
  it('nieko toje pusėje → −1', () => {
    expect(pickInDirection(box(0, 0), 'left', [box(200, 0), box(0, 100)])).toBe(-1)
    expect(pickInDirection(box(0, 0), 'up', [box(0, 100)])).toBe(-1)
  })
  it('didelis skydelis šalia nelaikomas „tolimu"', () => {
    // dešinėje – aukštas skydelis (centras toli žemiau) ir mažas mygtukas toliau toje pačioje eilutėje
    const list = [{ x: 120, y: -200, w: 300, h: 600 }, box(500, 0)]
    expect(pickInDirection(box(0, 0), 'right', list)).toBe(0)
  })
  it('persidengiančios kortos (vėduoklė) – eina per kaimynę, ne per kelias', () => {
    const fan = [box(40, 0, 100, 140), box(80, 0, 100, 140), box(120, 0, 100, 140)]
    expect(pickInDirection(box(0, 0, 100, 140), 'right', fan)).toBe(0)
  })
  it('įstrižas elementas pasiekiamas atsarginiu praėjimu', () => {
    // vienintelis elementas viršuje gerokai į šoną – griežtas praėjimas jį atmestų
    expect(pickInDirection(box(0, 400), 'up', [box(420, 100)])).toBe(0)
  })
  it('tikslus šoninis kaimynas nėra „aukštyn"', () => {
    expect(pickInDirection(box(0, 0), 'up', [box(300, 0)])).toBe(-1)
  })
})
