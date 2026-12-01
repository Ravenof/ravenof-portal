// ════════════════════════════════════════════════════════════════════════════
//  Ravenof — Supabase Storage valymas (852)
//  Randa ir (su --fix) ištrina failus, į kuriuos NIEKAS neberodo:
//   • media bucket'ai (card-images, card-cinematics, card-audio, avatar-video, avatar-audio):
//     failas laikomas reikalingu, jei į jį rodo bet kuris duomenų bazės stulpelis
//     (RPC rvn_admin_storage_refs – migracija 20261201b_storage_refs.sql) arba jis yra
//     saugomame aplanke (card-audio/tutorial/ – kelias surašytas kode).
//   • app-bundles (OTA atnaujinimai): paliekami kanalų (admin / tester / stable) dabartiniai ir
//     ankstesni bundle'ai + N naujausių (numatyta 5). Senesnių bundle'ų failai, kurių nebenaudoja
//     nė vienas paliekamas bundle'as, trinami, o tie bundle'ai pažymimi „revoked“ (į juos
//     nebegalima grįžti per /admin/releases).
//  Niekada neliečia: failų, jaunesnių nei 48 val. (galėjo būti įkelti, bet dar neprijungti),
//  ir bucket'ų, kurių nėra sąraše (avatars, bug-reports ir kt.).
//
//  Naudojimas (ravenof-portal kataloge; patogiau per run-storage-cleanup.bat):
//    set SUPABASE_URL=hrfkelcoxnfpvdynkxtw
//    set SUPABASE_SERVICE_ROLE_KEY=eyJ...            (service_role)
//    node tools/storage-cleanup.mjs                   (DRY-RUN – tik ataskaita, nieko netrina)
//    node tools/storage-cleanup.mjs --fix             (trinti; NEATŠAUKIAMA)
//  Flag'ai: --buckets=card-images,app-bundles   --keep-releases=5   --min-age-hours=48
//           --delete-videos   trinti VISUS video failus (mp4/webm/mov…), net jei DB į juos dar rodo
//                             (video intarpų žaidime nebebus; prieš tai paleisk migraciją 20261201c_remove_videos.sql)
//  Ataskaita: tools/.storage-cleanup-report.json (pilnas trinamų failų sąrašas).
// ════════════════════════════════════════════════════════════════════════════
import { createClient } from '@supabase/supabase-js'
import { writeFileSync } from 'node:fs'

let URL_ = (process.env.SUPABASE_URL || '').trim()
const KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
if (!URL_ || !KEY) { console.error('[X] Truksta SUPABASE_URL arba SUPABASE_SERVICE_ROLE_KEY (env).'); process.exit(1) }
if (!/^https?:\/\//i.test(URL_)) URL_ = URL_.includes('.') ? `https://${URL_}` : `https://${URL_}.supabase.co`
URL_ = URL_.replace(/\/+$/, '')

const argv = process.argv.slice(2)
const FIX = argv.includes('--fix')
const flag = (k, d) => { const a = argv.find((x) => x.startsWith(k + '=')); return a ? a.slice(k.length + 1) : d }
const MEDIA_DEFAULT = ['card-images', 'card-cinematics', 'card-audio', 'avatar-video', 'avatar-audio']
const BUCKETS = flag('--buckets', [...MEDIA_DEFAULT, 'app-bundles'].join(',')).split(',').map((s) => s.trim()).filter(Boolean)
const KEEP_RELEASES = Math.max(1, Number(flag('--keep-releases', '5')) || 5)
const MIN_AGE_MS = Math.max(0, Number(flag('--min-age-hours', '48')) || 0) * 3600 * 1000
const DELETE_VIDEOS = argv.includes('--delete-videos')
const isVideo = (p) => /\.(mp4|webm|mov|m4v|ogv)$/i.test(p)
// Keliai, kurie surašyti KODE (ne DB) – visada paliekami.
const PROTECTED_PREFIXES = ['card-audio/tutorial/']

const sb = createClient(URL_, KEY, { auth: { persistSession: false } })
const mb = (b) => (b / 1024 / 1024).toFixed(1) + ' MB'
const dec = (s) => { try { return decodeURIComponent(s) } catch { return s } }
console.log('Supabase:', URL_, FIX ? '  REZIMAS: --fix (TRINA)' : '  REZIMAS: dry-run (nieko netrina)', DELETE_VIDEOS ? '  + visi video' : '')

/** Visi bucket'o failai (rekursyviai). */
async function listAll(bucket) {
  const out = []
  const walk = async (prefix) => {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await sb.storage.from(bucket).list(prefix, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } })
      if (error) throw new Error(`${bucket}/${prefix}: ${error.message}`)
      for (const it of data ?? []) {
        const p = prefix ? `${prefix}/${it.name}` : it.name
        if (it.id == null) await walk(p)                       // aplankas
        else out.push({ path: p, size: Number(it.metadata?.size ?? 0), created: it.created_at ? Date.parse(it.created_at) : 0 })
      }
      if (!data || data.length < 1000) break
    }
  }
  await walk('')
  return out
}

/** DB nuorodos į Storage: „bucket/kelias“ (ir užkoduotas, ir dekoduotas variantas). */
async function loadRefs() {
  const refs = new Set()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.rpc('rvn_admin_storage_refs').range(from, from + 999)
    if (error) throw new Error('rvn_admin_storage_refs: ' + error.message + '  (ar paleista migracija 20261201b_storage_refs.sql?)')
    for (const r of data ?? []) { const v = typeof r === 'string' ? r : Object.values(r)[0]; if (v) { refs.add(v); refs.add(dec(v)) } }
    if (!data || data.length < 1000) break
  }
  return refs
}

const now = Date.now()
const report = { generatedAt: new Date().toISOString(), fix: FIX, buckets: {} }
let grandFree = 0, grandFiles = 0
const toDelete = []     // { bucket, paths[] }
let revokeIds = []

const mediaBuckets = BUCKETS.filter((b) => b !== 'app-bundles')
let refs = null
if (mediaBuckets.length) {
  refs = await loadRefs()
  console.log(`DB rodo i ${refs.size} Storage keliu (su dekoduotais variantais).`)
  if (refs.size < 50) { console.error('[X] Itartinai mazai nuorodu DB – stabdau, kad neistrinciau reikalingu failu.'); process.exit(1) }
}

for (const bucket of mediaBuckets) {
  const files = await listAll(bucket)
  const total = files.reduce((s, f) => s + f.size, 0)
  const orphans = [], young = []
  let videos = 0, videosStillRef = 0
  for (const f of files) {
    const full = `${bucket}/${f.path}`
    if (DELETE_VIDEOS && isVideo(f.path)) { videos++; if (refs.has(full) || refs.has(dec(full))) videosStillRef++; orphans.push(f); continue }
    if (refs.has(full) || refs.has(dec(full))) continue
    if (PROTECTED_PREFIXES.some((p) => full.startsWith(p))) continue
    if (MIN_AGE_MS && f.created && now - f.created < MIN_AGE_MS) { young.push(f); continue }
    orphans.push(f)
  }
  const free = orphans.reduce((s, f) => s + f.size, 0)
  grandFree += free; grandFiles += orphans.length
  console.log(`\n== ${bucket}: ${files.length} failu, ${mb(total)}  ->  nenaudojamu ${orphans.length} (${mb(free)})` + (young.length ? `, per jaunu praleista ${young.length}` : ''))
  if (DELETE_VIDEOS && videos) console.log(`     is ju video: ${videos}` + (videosStillRef ? `  [!] i ${videosStillRef} video DB dar rodo – ar paleista migracija 20261201c_remove_videos.sql?` : ''))
  for (const f of orphans.slice(0, 6)) console.log('     ' + f.path + '  ' + mb(f.size))
  if (orphans.length > 6) console.log(`     ... ir dar ${orphans.length - 6}`)
  // saugiklis: jei „nenaudojama“ beveik viskas – tikriausiai nuorodų formatas nesutampa
  if (files.length >= 20 && orphans.length > files.length * 0.95 && !(DELETE_VIDEOS && videos >= orphans.length * 0.9)) {
    console.log('     [!] Nenaudojami beveik VISI failai – tikriausiai nesutampa nuorodu formatas. Sio bucketo NETRINSIU.')
    report.buckets[bucket] = { files: files.length, bytes: total, orphans: orphans.length, orphanBytes: free, skipped: 'beveik viskas be nuorodu', list: orphans.map((f) => f.path) }
    grandFree -= free; grandFiles -= orphans.length
    continue
  }
  report.buckets[bucket] = { files: files.length, bytes: total, orphans: orphans.length, orphanBytes: free, list: orphans.map((f) => f.path) }
  if (orphans.length) toDelete.push({ bucket, paths: orphans.map((f) => f.path) })
}

if (BUCKETS.includes('app-bundles')) {
  const bucket = 'app-bundles'
  const { data: bundles, error: e1 } = await sb.from('app_bundles').select('id,version,version_num,manifest_url,status').order('version_num', { ascending: false })
  if (e1) throw new Error('app_bundles: ' + e1.message)
  const { data: channels, error: e2 } = await sb.from('app_channels').select('channel,bundle_id,previous_bundle_id')
  if (e2) throw new Error('app_channels: ' + e2.message)
  const keepIds = new Set()
  for (const c of channels ?? []) { if (c.bundle_id) keepIds.add(c.bundle_id); if (c.previous_bundle_id) keepIds.add(c.previous_bundle_id) }
  for (const b of (bundles ?? []).filter((x) => x.status === 'active').slice(0, KEEP_RELEASES)) keepIds.add(b.id)
  const keep = (bundles ?? []).filter((b) => keepIds.has(b.id))
  const drop = (bundles ?? []).filter((b) => !keepIds.has(b.id))
  console.log(`\n== ${bucket}: bundle'u ${bundles?.length ?? 0}; palieku ${keep.length}: ${keep.map((b) => b.version).join(', ')}`)
  const marker = `/storage/v1/object/public/${bucket}/`
  const pathOf = (u) => { const i = String(u || '').indexOf(marker); return i >= 0 ? dec(String(u).slice(i + marker.length).split('?')[0]) : null }
  const keepPaths = new Set()
  let ok = keep.length > 0
  for (const b of keep) {
    const mp = pathOf(b.manifest_url)
    if (!mp) { console.log(`     [!] ${b.version}: nesuprantu manifesto URL – app-bundles NETRINSIU.`); ok = false; break }
    keepPaths.add(mp)
    const { data: blob, error } = await sb.storage.from(bucket).download(mp)
    if (error || !blob) { console.log(`     [!] ${b.version}: manifesto parsisiusti nepavyko (${error?.message ?? '?'}) – app-bundles NETRINSIU.`); ok = false; break }
    let man
    try { man = JSON.parse(await blob.text()) } catch { console.log(`     [!] ${b.version}: manifestas sugadintas – app-bundles NETRINSIU.`); ok = false; break }
    const list = Array.isArray(man) ? man : man.files
    if (!Array.isArray(list) || list.length === 0) { console.log(`     [!] ${b.version}: manifestas tuscias – app-bundles NETRINSIU.`); ok = false; break }
    for (const f of list) { const p = pathOf(f.download_url); if (p) keepPaths.add(p) }
  }
  const files = await listAll(bucket)
  const total = files.reduce((s, f) => s + f.size, 0)
  if (!ok) {
    report.buckets[bucket] = { files: files.length, bytes: total, skipped: 'manifestu klaida' }
  } else {
    const orphans = files.filter((f) => !keepPaths.has(f.path) && !(MIN_AGE_MS && f.created && now - f.created < MIN_AGE_MS))
    const free = orphans.reduce((s, f) => s + f.size, 0)
    grandFree += free; grandFiles += orphans.length
    console.log(`     ${files.length} failu, ${mb(total)}  ->  nebereikalingu ${orphans.length} (${mb(free)}); senu bundle'u, kurie taps „revoked“: ${drop.filter((b) => b.status === 'active').length}`)
    report.buckets[bucket] = { files: files.length, bytes: total, orphans: orphans.length, orphanBytes: free, keptVersions: keep.map((b) => b.version), revokedVersions: drop.map((b) => b.version), list: orphans.map((f) => f.path) }
    if (orphans.length) { toDelete.push({ bucket, paths: orphans.map((f) => f.path) }); revokeIds = drop.filter((b) => b.status === 'active').map((b) => b.id) }
  }
}

writeFileSync('tools/.storage-cleanup-report.json', JSON.stringify(report, null, 1))
console.log(`\nIS VISO galima atlaisvinti: ${grandFiles} failu, ${mb(grandFree)}.  Pilnas sarasas: tools/.storage-cleanup-report.json`)

if (!FIX) { console.log('DRY-RUN: nieko neistrinta. Trinti: node tools/storage-cleanup.mjs --fix'); process.exit(0) }

let removed = 0, failed = 0
for (const { bucket, paths } of toDelete) {
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100)
    const { data, error } = await sb.storage.from(bucket).remove(chunk)
    if (error) { failed += chunk.length; console.error(`  [X] ${bucket}: ${error.message}`) } else removed += data?.length ?? chunk.length
    process.stdout.write(`\r  ${bucket}: ${Math.min(i + 100, paths.length)}/${paths.length}   `)
  }
  process.stdout.write('\n')
}
if (revokeIds.length && failed === 0) {
  const { error } = await sb.from('app_bundles').update({ status: 'revoked' }).in('id', revokeIds)
  console.log(error ? '  [X] Nepavyko pazymeti senu bundle\'u revoked: ' + error.message : `  Seni bundle'ai pazymeti revoked: ${revokeIds.length}`)
}
console.log(`\n[${failed ? '!' : 'OK'}] Istrinta ${removed} failu` + (failed ? `, nepavyko ${failed}` : '') + '. Supabase naudojimo skaitiklis atsinaujina per ~1 val.')
