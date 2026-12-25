#!/usr/bin/env node
// 939: visi DB pakeitimai vienu paleidimu – čempionai, tada kitos kortos. Be --irasyti tik parodo.
import { spawnSync } from 'node:child_process'
for (const f of ['tools/cempionai-939.mjs', 'tools/kortos-939.mjs']) {
  console.log(`\n── ${f}`)
  const args = process.argv.slice(2), i = args.indexOf('--be')
  const r = spawnSync(process.execPath, [f, ...(f.includes('cempionai') && i >= 0 ? args.filter((_, k) => k !== i && k !== i + 1) : args)], { stdio: 'inherit' })
  if (r.status) { console.log('\nSUSTABDYTA: ' + f); process.exit(1) }
}
console.log('\nVISKAS: DB dalis baigta.')
