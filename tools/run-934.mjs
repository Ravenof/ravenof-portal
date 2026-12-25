#!/usr/bin/env node
// 934 eiga (Windows): node tools/run-934.mjs – testai, commit, išleidimas į admin kanalą
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), V = '934'
const cmd = (c) => spawnSync('cmd.exe', ['/d', '/c', c], { cwd: root, stdio: 'inherit' }).status ?? 1
if (cmd('npx vitest run')) { console.log('SUSTOTA: testai nepraėjo – niekas neįkelta.'); process.exit(1) }
cmd(`git-commit${V}.bat`)
if (existsSync(resolve(root, `commit${V}.log`))) console.log(readFileSync(resolve(root, `commit${V}.log`), 'utf8'))
console.log('\nIšleidimas: žemiau įvesk admin el. paštą ir slaptažodį.')
const p = spawn(process.execPath, ['tools/publish-bundle.mjs', '--notes-lt', 'Naujas čempiono aukojimas: ranka lieka atversta, aukas pasirenki bakstelėjimu ir gali atsiimti. Atnaujinti mokymai', '--notes-en', 'New champion tribute: your hand stays open, tap to choose tributes and take them back. Tutorial updated'], { cwd: root, stdio: 'inherit' })
p.on('error', () => process.exit(1))
p.on('close', (c) => { console.log(c ? 'Išleidimas nepavyko.' : 'VISKAS BAIGTA. Versija laukia /admin/releases.'); process.exit(c ?? 1) })
