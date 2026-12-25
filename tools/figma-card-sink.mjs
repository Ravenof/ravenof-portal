#!/usr/bin/env node
// ── Priima kortų PNG iš Figma plugin'o (tools/figma-cards-plugin) ────────────────
// node tools/figma-card-sink.mjs  → klauso http://localhost:47821, saugo į store-media/cards-figma-export/
import http from 'node:http'
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { resolve, dirname, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = resolve(root, 'store-media/cards-figma-export')
// Naujos iliustracijos (NNN.png = kortos numeris), kurias plugin'as sudeda į LT ir EN kortas
const ART = resolve(root, 'store-media/naujos-iliustracijos')
mkdirSync(OUT, { recursive: true })
// Balanso pakeitimų sąrašai (<versija>.json) – imamas naujausias pagal numerį
const BAL = resolve(root, 'tools/balance')
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type' }
let files = 0
http.createServer((req, res) => {
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end() }
  const u = new URL(req.url, 'http://x')
  if (req.method === 'GET') {
    try {
      if (u.pathname === '/balance') {
        const f = readdirSync(BAL).filter((x) => /^\d+\.json$/.test(x)).sort((a, b) => parseInt(b) - parseInt(a))[0]
        res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end(readFileSync(resolve(BAL, f)))
      }
      if (u.pathname === '/art/list') {
        const list = existsSync(ART) ? readdirSync(ART).filter((f) => /^\d{3}\.png$/.test(f)).map((f) => Number(f.slice(0, 3))).sort((a, b) => a - b) : []
        res.writeHead(200, { ...cors, 'content-type': 'application/json' }); return res.end(JSON.stringify(list))
      }
      const m = /^\/art\/(\d{3})\.png$/.exec(u.pathname)
      if (m) { const buf = readFileSync(resolve(ART, m[1] + '.png')); res.writeHead(200, { ...cors, 'content-type': 'image/png' }); return res.end(buf) }
    } catch (e) { res.writeHead(404, cors); return res.end(e.message) }
    res.writeHead(404, cors); return res.end()
  }
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => {
    try {
      if (u.pathname === '/file') {
        const rel = normalize(String(u.searchParams.get('path') || '')).replace(/^(\.\.[\\/])+/, '')
        if (!/^(lt|en)[\\/]\d{3}\.png$/.test(rel)) throw new Error('bad path ' + rel)
        const abs = resolve(OUT, rel); mkdirSync(dirname(abs), { recursive: true })
        writeFileSync(abs, Buffer.concat(chunks)); files++
        if (files % 50 === 0) console.log('gauta failų:', files)
      } else if (u.pathname === '/report') {
        const r = JSON.parse(Buffer.concat(chunks).toString('utf8')); if (!/^\d+$/.test(r.version)) throw new Error('bad version')
        writeFileSync(resolve(OUT, `balance-${r.version}.json`), JSON.stringify(r, null, 1)); console.log(`Ataskaita išsaugota: pakeista ${r.ok.length}, praleista ${r.skipped.length}.`)
      } else if (u.pathname === '/manifest') {
        writeFileSync(resolve(OUT, 'manifest.json'), Buffer.concat(chunks)); console.log('manifest.json išsaugotas, failų:', files)
      } else { res.writeHead(404, cors); return res.end() }
      res.writeHead(200, cors); res.end('ok')
      if (u.pathname === '/report' && process.argv.includes('--once')) setTimeout(() => process.exit(0), 500)
    } catch (e) { console.error(e.message); res.writeHead(400, cors); res.end(e.message) }
  })
}).listen(47821, () => { console.log('Laukiu Figma plugin\'o: http://localhost:47821 →', OUT); console.log('Naujos iliustracijos iš:', ART) })
