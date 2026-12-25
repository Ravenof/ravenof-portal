// ── Ravenof: kortų numeracija (LT + EN puslapiai) ir PNG eksportas ─────────────
// Puslapiai: „Stylised Gothic Animation" (LT) ir „Stylised gothic animation eng" (EN).
// Frakcijos – kortų stulpelių grupės iš kairės į dešinę; frakcijos viduje – eilėmis
// (iš viršaus žemyn, iš kairės į dešinę). EN korta = LT korta tame pačiame poslinkyje.
figma.showUI(__html__, { width: 460, height: 420 })

const LT_PAGE = 'stylised gothic animation'
const EN_PAGE = 'stylised gothic animation eng'
const FACTIONS = ['demonu-orda', 'plesiku-naktis', 'mistikos-melodija', 'vryhioko-gauja', 'sviesos-pulkas', 'inkvizicijos-legionas', 'mirties-marsas', 'rytu-vejas', 'neutralus']
const CLUSTER_GAP = 80     // tarpas tarp frakcijų stulpelių (kortos tarpai ~40)
const ROW_TOL = 150        // y skirtumas, kai prasideda nauja eilė
const SCALE = 4            // 261x354 → 1044x1416

const pageBy = (n) => figma.root.children.find((p) => p.name.trim().toLowerCase() === n)
const visibleIn = (n, root) => { let x = n; while (x && x !== root) { if (x.visible === false) return false; x = x.parent } return true }

const NUM_RE = /^\s*\d+\s*\/\s*\d+/
// Visi matomi numerio tekstai kortoje (kai kuriose kortose naujas sluoksnis uždėtas ant seno –
// keičiam VISUS, kad matomas viršutinis irgi pasikeistų)
function numberNodes(card) {
  const y0 = card.absoluteTransform[1][2], h = card.height
  return card.findAll((n) => n.type === 'TEXT' && NUM_RE.test(n.characters) && visibleIn(n, card) && n.absoluteTransform[1][2] - y0 > h * 0.85)
}
function numberNode(card) { const a = numberNodes(card); return a.length ? a[a.length - 1] : null }
function cardName(card) {
  // viršutinis (paskutinis) matomas vardo blokas – žr. numberNodes
  const gs = card.findAll((n) => n.name === 'CHARACTERS_Name').filter((g) => visibleIn(g, card) && 'findAll' in g)
  for (let i = gs.length - 1; i >= 0; i--) {
    const s = gs[i].findAll((x) => x.type === 'TEXT' && visibleIn(x, card)).map((x) => x.characters.trim()).filter(Boolean).join(' ')
    if (s) return s
  }
  return ''
}
const cardsOf = (page) => page.children.filter((n) => (n.type === 'FRAME' || n.type === 'INSTANCE' || n.type === 'COMPONENT') && numberNode(n))

async function collect() {
  const lt = pageBy(LT_PAGE), en = pageBy(EN_PAGE)
  if (!lt || !en) throw new Error('Nerasti puslapiai „Stylised Gothic Animation" ir/ar „… eng"')
  await lt.loadAsync(); await en.loadAsync()
  const L = cardsOf(lt), E = cardsOf(en)
  // poslinkis LT→EN: dažniausias dx tarp to paties pavadinimo rėmelių
  const dxs = {}
  for (const a of L) { const b = E.find((e) => e.name === a.name && Math.abs(e.y - a.y) < 5); if (b) { const d = Math.round(b.x - a.x); dxs[d] = (dxs[d] || 0) + 1 } }
  const dx = Number(Object.entries(dxs).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0)
  // frakcijų stulpeliai
  const byX = [...L].sort((a, b) => a.x - b.x)
  const clusters = []
  let cur = [], right = -Infinity
  for (const c of byX) {
    if (cur.length && c.x > right + CLUSTER_GAP) { clusters.push(cur); cur = []; right = -Infinity }
    cur.push(c); right = Math.max(right, c.x + c.width)
  }
  if (cur.length) clusters.push(cur)
  // eilės kiekvienoje frakcijoje
  const ordered = []
  clusters.forEach((cl, fi) => {
    const s = [...cl].sort((a, b) => a.y - b.y)
    const rows = []; let row = [], y0 = null
    for (const c of s) { if (y0 !== null && c.y - y0 > ROW_TOL) { rows.push(row); row = [] ; y0 = null } if (y0 === null) y0 = c.y; row.push(c) }
    if (row.length) rows.push(row)
    for (const r of rows) for (const c of r.sort((a, b) => a.x - b.x)) ordered.push({ lt: c, faction: FACTIONS[fi] || `grupe-${fi + 1}` })
  })
  const usedEn = new Set(), missing = []
  for (const o of ordered) {
    const b = E.find((e) => !usedEn.has(e.id) && Math.abs(e.x - (o.lt.x + dx)) < 20 && Math.abs(e.y - o.lt.y) < 20)
    if (b) { usedEn.add(b.id); o.en = b } else missing.push(o.lt.name + ' @' + Math.round(o.lt.x) + ',' + Math.round(o.lt.y))
  }
  return { ordered, clusters: clusters.map((c, i) => `${FACTIONS[i] || 'grupe-' + (i + 1)}: ${c.length}`), dx, ltCount: L.length, enCount: E.length, missing, enUnpaired: E.filter((e) => !usedEn.has(e.id)).map((e) => e.name) }
}

async function setNum(card, txt) {
  const all = numberNodes(card); if (!all.length) return 0
  for (const t of all) {
    for (const f of t.getRangeAllFontNames(0, t.characters.length)) await figma.loadFontAsync(f)
    t.characters = txt
  }
  return all.length
}


// ── Naujų iliustracijų įdėjimas: UI siunčia NNN.png baitus iš tools/figma-card-sink.mjs (/art/…) ──
// Korta randama pagal tą patį numeravimą kaip eksporte; tikrinama, kad kortos apačioje būtų tas pats numeris.
// Iliustracijos sluoksnis (CHARACTER) ištempiamas per visą kortą (0,0 – kortos dydis) ir užpildomas FILL.
let artCache = null
function artRect(card) {
  const direct = card.children.find((k) => k.name === 'CHARACTER' && k.type === 'RECTANGLE')
  if (direct) return direct
  const imgs = card.findAll((k) => k.type === 'RECTANGLE' && Array.isArray(k.fills) && k.fills.some((f) => f.type === 'IMAGE'))
  return imgs.sort((a, b) => b.width * b.height - a.width * a.height)[0] || null
}
async function placeArt(n, bytes) {
  if (!artCache) artCache = await collect()
  const o = artCache.ordered[n - 1]
  if (!o) return `${n}: kortos su tokiu numeriu nėra`
  const nn = numberNode(o.lt)
  if (!nn || !new RegExp('^\\s*' + n + '\\s*/').test(nn.characters)) return `${n}: numeris kortoje nesutampa (${nn ? nn.characters : '?'}) – praleista`
  const hash = figma.createImage(bytes).hash
  const done = []
  for (const side of ['lt', 'en']) {
    const card = o[side]; if (!card) { done.push(side + ': nėra'); continue }
    const r = artRect(card); if (!r) { done.push(side + ': nerastas CHARACTER'); continue }
    r.x = 0; r.y = 0; r.resize(card.width, card.height)
    r.fills = [{ type: 'IMAGE', imageHash: hash, scaleMode: 'FILL' }]
    done.push(side + ' ✓')
  }
  return `${n} ${cardName(o.lt)}: ${done.join(', ')}`
}

let ackResolve = null
const waitAck = () => new Promise((r) => { ackResolve = r })


// ── Balanso pakeitimai: sąrašas iš tools/balance/<versija>.json (per tools/figma-card-sink.mjs) ──
// Kiekvienai kortai (LT + EN): moneta (COIN variantas), ataka, gyvybės, skaičiai efekto tekste. Pirma patikrinama
// VISA korta; jei kas nors nesutampa su laukiama sena reikšme – ta korta neliečiama ir įrašoma į ataskaitą.
const tnorm = (s) => String(s).replace(/[−–]/g, '-').trim()
async function planCard(card, c, side) {
  const plan = [], bad = []
  const ox = card.absoluteTransform[0][2], oy = card.absoluteTransform[1][2]
  const nn = numberNode(card)
  if (!nn || !new RegExp('^\\s*' + c.n + '\\s*/').test(nn.characters)) bad.push('kortos numeris ' + (nn ? nn.characters : '?') + ', laukta ' + c.n)
  // moneta
  let coins = 0
  for (const i of card.findAllWithCriteria({ types: ['INSTANCE'] })) {
    if (!visibleIn(i, card)) continue
    const m = await i.getMainComponentAsync(), set = m && m.parent
    if (!set || set.type !== 'COMPONENT_SET' || set.name !== 'COIN') continue
    coins++
    const now = Number((/=(\d+)$/.exec(m.name) || [])[1])
    if (now === c.gold[1]) continue
    const was = c.figGold || c.gold[0]
    if (now !== was) { bad.push('kaina ' + now + ', laukta ' + was); continue }
    const to = set.children.find((x) => x.name === m.name.replace(/\d+$/, String(c.gold[1])))
    if (!to) { bad.push('nėra monetos ' + c.gold[1]); continue }
    plan.push(() => { const { x, y, width, height } = i; i.swapComponent(to); if (Math.abs(i.width - width) > 0.05 || Math.abs(i.height - height) > 0.05) i.resize(width, height); i.x = x; i.y = y })
  }
  if (!coins) bad.push('nerasta moneta')
  const texts = card.findAllWithCriteria({ types: ['TEXT'] }).filter((t) => visibleIn(t, card))
  const setText = (t, s, center) => plan.push(async () => {
    for (const f of t.getRangeAllFontNames(0, t.characters.length)) await figma.loadFontAsync(f)
    // Centras matuojamas pagal patį ženklą (ne teksto plotį) – kitaip 10 → 8 nuslysdavo į dešinę (943)
    const mid = () => { const r = t.absoluteRenderBounds; return r ? r.x + r.width / 2 : null }
    const m0 = center ? mid() : null; t.characters = s
    const m1 = center ? mid() : null; if (m0 !== null && m1 !== null && t.parent === card) t.x += m0 - m1
  })
  // ataka (kairėje) ir gyvybės (dešinėje)
  for (const [key, left] of [['atk', true], ['hp', false]]) {
    if (!c[key]) continue
    const hit = texts.filter((t) => { const x = t.absoluteTransform[0][2] - ox, y = t.absoluteTransform[1][2] - oy; return /^\d+$/.test(tnorm(t.characters)) && y > 165 && y < 215 && (left ? x < 80 : x > 180) })
    if (!hit.length) { bad.push('nerasta ' + key); continue }
    for (const t of hit) {
      const v = Number(tnorm(t.characters))
      if (v === c[key][1]) continue
      if (v !== c[key][0]) { bad.push(key + ' ' + v + ', laukta ' + c[key][0]); continue }
      setText(t, String(c[key][1]), true)
    }
  }
  // efekto tekstas: '~žodis' – pakeičiama dalis eilutės, kitaip turi sutapti visas teksto mazgas
  const body = texts.filter((t) => { const y = t.absoluteTransform[1][2] - oy; return y > 262 && y < 326 })
  for (const [from0, to, cnt] of (side === 'lt' ? c.figLt : c.figEn) || []) {
    const part = from0[0] === '~', from = part ? from0.slice(1) : from0
    const old = body.filter((t) => part ? t.characters.includes(from) : tnorm(t.characters) === from)
    const done = body.filter((t) => part ? t.characters.includes(to) : tnorm(t.characters) === to)
    if (old.length === 0 && done.length >= (cnt || 1)) continue
    if (old.length !== (cnt || 1)) { bad.push('tekstas „' + from + '“ rastas ' + old.length + ' k., laukta ' + (cnt || 1) + ' [' + body.map((t) => t.characters).join('|') + ']'); continue }
    for (const t of old) setText(t, part ? t.characters.replace(from, to) : t.characters.replace(/\d+/, (/\d+/.exec(to) || [])[0]), false)
  }
  return { plan, bad }
}
// Eksportui užtikrina, kad iliustracijos tikrai įkeltos (kitaip PNG išeina be paveikslo)
async function warmImages(card) {
  for (const k of card.findAll((x) => 'fills' in x && Array.isArray(x.fills) && x.fills.some((f) => f.type === 'IMAGE'))) {
    for (const f of k.fills) if (f.type === 'IMAGE' && f.imageHash) { const im = figma.getImageByHash(f.imageHash); if (im) { try { await im.getBytesAsync() } catch (e) {} } }
  }
}
async function runBalance(data) {
  for (const pn of [LT_PAGE, EN_PAGE]) await pageBy(pn).loadAsync()
  const ok = [], skipped = []
  try { await figma.saveVersionHistoryAsync('Prieš balansą ' + data.version, 'Automatinė versija prieš kainų, statų ir efektų keitimą') } catch (e) {}
  let i = 0
  for (const c of data.cards) {
    i++
    figma.ui.postMessage({ type: 'progress', text: `Keičiama ${i}/${data.cards.length}: ${c.name}` })
    try {
      const L = await figma.getNodeByIdAsync(c.lt), E = await figma.getNodeByIdAsync(c.en)
      if (!L || !E) { skipped.push({ n: c.n, name: c.name, why: ['nerasta korta ' + (!L ? 'LT ' : '') + (!E ? 'EN' : '')] }); continue }
      const a = await planCard(L, c, 'lt'), b = await planCard(E, c, 'en')
      const bad = [...a.bad.map((x) => 'LT: ' + x), ...b.bad.map((x) => 'EN: ' + x)]
      if (bad.length) { skipped.push({ n: c.n, name: c.name, why: bad }); continue }
      for (const f of [...a.plan, ...b.plan]) await f()
      const num = String(c.n).padStart(3, '0')
      for (const [side, node] of [['lt', L], ['en', E]]) {
        await warmImages(node)
        const bytes = await node.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: SCALE } })
        figma.ui.postMessage({ type: 'file', path: `${side}/${num}.png`, bytes })
        const r = await waitAck(); if (!r.ok) throw new Error('serveris nepriėmė failo (ar paleistas tools/figma-card-sink.mjs?)')
      }
      ok.push({ n: c.n, db: c.db, name: c.name })
    } catch (e) { skipped.push({ n: c.n, name: c.name, why: ['KLAIDA: ' + (e && e.message ? e.message : String(e))] }) }
  }
  figma.ui.postMessage({ type: 'report', report: { version: data.version, at: new Date().toISOString(), ok, skipped } })
  await waitAck()
  figma.ui.postMessage({ type: 'log', text: `Baigta. Pakeista ir eksportuota: ${ok.length} iš ${data.cards.length} (LT + EN).\nPraleista: ${skipped.length}\n` + skipped.map((s) => `${s.n} ${s.name}: ${s.why.join('; ')}`).join('\n') })
}

figma.ui.onmessage = async (msg) => {
  if (msg.type === 'ack') { const r = ackResolve; ackResolve = null; r && r(msg); return }
  if (msg.type === 'artstart') { artCache = null; return }
  if (msg.type === 'balance') {
    try { await runBalance(msg.data) } catch (e) { figma.ui.postMessage({ type: 'log', text: 'KLAIDA: ' + (e && e.message ? e.message : String(e)) }) }
    return
  }
  if (msg.type === 'art') {
    let line
    try { line = await placeArt(Number(msg.n), msg.bytes) } catch (e) { line = msg.n + ': KLAIDA ' + (e && e.message ? e.message : String(e)) }
    figma.ui.postMessage({ type: 'artdone', line })
    return
  }
  if (msg.type === 'replace') {
    // Teksto pakeitimas kortose (abu puslapiai): pvz. vardo rašybos klaida
    try {
      const from = String(msg.from || ''), to = String(msg.to || '')
      if (!from) return
      const hits = []
      for (const pn of [LT_PAGE, EN_PAGE]) {
        const pg = pageBy(pn); await pg.loadAsync()
        for (const t of pg.findAllWithCriteria({ types: ['TEXT'] })) {
          if (!t.characters.includes(from)) continue
          for (const f of t.getRangeAllFontNames(0, t.characters.length)) await figma.loadFontAsync(f)
          t.characters = t.characters.split(from).join(to)
          let top = t; while (top.parent && top.parent.type !== 'PAGE') top = top.parent
          hits.push(pn.slice(-3) + ': ' + top.name)
        }
      }
      figma.ui.postMessage({ type: 'log', text: `Pakeista ${hits.length} tekst.:\n` + hits.join('\n') })
    } catch (e) { figma.ui.postMessage({ type: 'log', text: 'KLAIDA: ' + (e && e.message ? e.message : String(e)) }) }
    return
  }
  try {
    const c = await collect()
    const total = c.ordered.length
    if (msg.type === 'check') {
      figma.ui.postMessage({ type: 'log', text: `LT kortų: ${c.ltCount}, EN: ${c.enCount}, poslinkis dx=${c.dx}\nFrakcijos:\n  ${c.clusters.join('\n  ')}\nBe EN poros: ${c.missing.length}${c.missing.length ? '\n  ' + c.missing.slice(0, 15).join('\n  ') : ''}\nEN be LT poros: ${c.enUnpaired.length}\nPirmos: ${c.ordered.slice(0, 3).map((o, i) => (i + 1) + ' ' + cardName(o.lt)).join(', ')}\nPaskutinės: ${c.ordered.slice(-3).map((o, i) => (total - 2 + i) + ' ' + cardName(o.lt)).join(', ')}` })
      return
    }
    if (msg.type === 'renumber') {
      let n = 0, done = 0
      const multi = []
      for (const o of c.ordered) {
        n++
        const txt = `${n} / ${total}`
        const k = await setNum(o.lt, txt)
        if (k) done++
        if (k > 1) multi.push(n)
        if (o.en) await setNum(o.en, txt)
        if (n % 25 === 0) figma.ui.postMessage({ type: 'progress', text: `Numeruojama ${n}/${total}` })
      }
      figma.ui.postMessage({ type: 'log', text: `Sunumeruota ${done} kortų (1–${total}), LT ir EN vienodai.\nKortos su keliais numerio sluoksniais (${multi.length}): ${multi.join(',')}` })
      figma.ui.postMessage({ type: 'only', list: multi.join(',') })
      return
    }
    if (msg.type === 'export') {
      const manifest = []
      const only = msg.only ? new Set(String(msg.only).split(',').map((x) => Number(x.trim())).filter(Boolean)) : null
      let n = 0
      for (const o of c.ordered) {
        n++
        if (only && !only.has(n)) continue
        const num = String(n).padStart(3, '0')
        const entry = { n, faction: o.faction, frame: o.lt.name, lt: { id: o.lt.id, name: cardName(o.lt), file: `lt/${num}.png` }, en: o.en ? { id: o.en.id, name: cardName(o.en), file: `en/${num}.png` } : null }
        for (const side of ['lt', 'en']) {
          const node = side === 'lt' ? o.lt : o.en
          if (!node) continue
          await warmImages(node)
          const bytes = await node.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: SCALE } })
          figma.ui.postMessage({ type: 'file', path: entry[side].file, bytes })
          const a = await waitAck()
          if (!a.ok) throw new Error('Serveris nepriėmė failo ' + entry[side].file + ' (ar paleistas tools/figma-card-sink.mjs?)')
        }
        manifest.push(entry)
        figma.ui.postMessage({ type: 'progress', text: `Eksportuota ${n}/${total}` })
      }
      if (!only) { figma.ui.postMessage({ type: 'manifest', manifest: { total, exportedAt: new Date().toISOString(), cards: manifest } }); await waitAck() }
      figma.ui.postMessage({ type: 'log', text: `Baigta: ${manifest.length} kortų × 2 kalbos išsaugota.` })
    }
  } catch (e) {
    figma.ui.postMessage({ type: 'log', text: 'KLAIDA: ' + (e && e.message ? e.message : String(e)) })
  }
}
