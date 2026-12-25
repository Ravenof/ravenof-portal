#!/usr/bin/env node
// Visa balanso eiga vienu paleidimu (Windows): node tools/run-balance.mjs
//   1. laukia Figma plugino („Balanso pakeitimai“)  2. DB patikra  3. laukia tools/balance/<v>.ok
//   4. DB + paveikslėliai  5. git-commit<v>.bat  6. bundle'o išleidimas (tik į admin kanalą)
// .ok turinys: „ok“ – tęsti, „dar“ – pakartoti Figmos žingsnį, kitas tekstas – sustoti.
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, unlinkSync, createWriteStream } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), V = '932'
const okFile = resolve(root, `tools/balance/${V}.ok`), log = createWriteStream(resolve(root, `run-balance${V}.log`))
const say = (s) => { process.stdout.write(s + '\n'); log.write(s + '\n') }
const run = (cmd, args) => new Promise((res) => {
  say(`\n> ${args.slice(0, 2).join(' ')}`)
  const p = spawn(cmd, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { process.stdout.write(d); log.write(d) })
  p.on('error', (e) => { say('KLAIDA: ' + e.message); res(1) })
  p.on('close', (c) => { say(`[baigta, kodas ${c}]`); res(c ?? 1) })
})
const node = (...a) => run(process.execPath, a)
const stop = (s) => { say('SUSTOTA: ' + s); log.end(() => process.exit(1)) ; return new Promise(() => {}) }
const waitOk = async () => {
  say('Laukiu, kol bus patikrinti kortų paveikslėliai (lango neuždaryk)…')
  for (let i = 0; i < 5400; i++) {
    if (existsSync(okFile)) { const s = readFileSync(okFile, 'utf8').trim(); if (s) { try { unlinkSync(okFile) } catch {} return s } }
    await new Promise((r) => setTimeout(r, 2000))
  }
  return 'per 3 val. patvirtinimo nebuvo'
}
for (;;) {
  if (await node('tools/figma-card-sink.mjs', '--once')) await stop('neveikia Figmos serveris')
  await node('tools/cards-balance.mjs')
  const a = await waitOk()
  if (a === 'ok') break
  if (a !== 'dar') await stop(a)
}
if (await node('tools/cards-balance.mjs', '--apply')) await stop('įrašymas į DB arba paveikslėlių įkėlimas nepavyko')
if (process.platform === 'win32') await run('cmd.exe', ['/d', '/c', `git-commit${V}.bat`])
if (existsSync(resolve(root, `commit${V}.log`))) say(readFileSync(resolve(root, `commit${V}.log`), 'utf8'))
// Čia klausiama admin el. pašto ir slaptažodžio – langas interaktyvus, į žurnalą niekas nerašoma
say('\nIšleidimas: žemiau įvesk admin el. paštą ir slaptažodį.')
const live = (...args) => new Promise((res) => { const p = spawn(process.execPath, args, { cwd: root, stdio: 'inherit' }); p.on('error', () => res(1)); p.on('close', (c) => res(c ?? 1)) })
const rc = await live('tools/publish-bundle.mjs', '--notes-lt', 'Kortų balansas: 81 kortos nauja kaina, 15 iš jų pakeisti statai arba efektas', '--notes-en', 'Card balance: new costs for 81 cards, 15 of them with changed stats or effects')
say(rc ? 'Išleidimas nepavyko.' : 'VISKAS BAIGTA. Versija laukia /admin/releases.')
log.end()
