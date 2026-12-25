// ── Ravenof Digital – savarankiškas app bundle'as (Vite SPA) ─────────────────
// Tie patys src/components/digital, tutorial, lib kaip Next.js /digital, bet:
//   • be serverio (jokio SSR, middleware, /api) – viskas kliente,
//   • next/link, next/navigation, next/dynamic → shim'ai ant react-router,
//   • public/ asset'ai kopijuojami į dist (failai įrenginyje),
//   • process.env.NEXT_PUBLIC_* → define iš .env.local (root).
// Build: npm run app:build → apps/digital/dist (Capacitor webDir / Electron / Cloudflare Pages).
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const here = path.dirname(fileURLToPath(import.meta.url))

/** apps/digital/media → dist/media (tools/build-media.mjs rezultatas; Vite turi vieną publicDir). */
function copyLocalMedia() {
  const src = path.resolve(here, 'media')
  return {
    name: 'ravenof-local-media',
    async closeBundle() {
      const { existsSync } = await import('node:fs')
      const { cp } = await import('node:fs/promises')
      if (!existsSync(src)) { console.warn('[ravenof] apps/digital/media nėra – media liks iš tinklo (node tools/build-media.mjs)'); return }
      await cp(src, path.resolve(here, 'dist/media'), { recursive: true })
      console.log('[ravenof] media nukopijuota į dist/media')
    },
  }
}

/** Cloudflare Pages / Netlify SPA fallback failai dist'e (Capacitor ir Electron fallback'ą daro patys). */
function spaFallbackFiles() {
  return {
    name: 'ravenof-spa-fallback',
    generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: string }) => void }) {
      this.emitFile({ type: 'asset', fileName: '_redirects', source: '/*  /index.html  200\n' })
      // version.json – kad native shell'as (Electron updater.js) žinotų, kuri APP_VERSION įkepta į installerį.
      const ver = (readFileSync(path.resolve(here, '../../src/lib/version.ts'), 'utf8').match(/APP_VERSION\s*=\s*'([^']+)'/) || [])[1] ?? '0'
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: ver, builtAt: new Date().toISOString() }) + '\n' })
    },
  }
}
const repo = path.resolve(here, '../..')

/** WEB režimas (RAVENOF_WEB=1, tools/publish-web.mjs): play.ravenof.lt naršyklės klientas.
 *  media NEkopijuojama į dist (ji guli Cloudflare R2, NEXT_PUBLIC_MEDIA_BASE), pridedamas
 *  PWA manifestas (play.webmanifest) ir Vercel konfigūracija (SPA + kešo antraštės). */
function webFiles() {
  const manifest = {
    name: 'Ravenof', short_name: 'Ravenof', description: 'Ravenof – tamsiosios fantastikos kolekcinių kortų žaidimas',
    start_url: '/digital', scope: '/', display: 'fullscreen', display_override: ['fullscreen', 'standalone'],
    orientation: 'landscape', background_color: '#0a0a0f', theme_color: '#18151C', lang: 'lt', categories: ['games'],
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
  const noCache = [{ key: 'Cache-Control', value: 'no-cache' }]
  const vercel = {
    // /assets/ neperrašom: dingęs senos versijos failas turi grąžinti 404, o ne index.html (929)
    rewrites: [{ source: '/((?!assets/).*)', destination: '/index.html' }],
    headers: [
      { source: '/assets/(.*)', headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }] },
      { source: '/sw.js', headers: noCache },
      { source: '/index.html', headers: noCache },
      { source: '/version.json', headers: noCache },
      { source: '/play.webmanifest', headers: [{ key: 'Content-Type', value: 'application/manifest+json' }, ...noCache] },
      { source: '/(.*)', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }, { key: 'X-Frame-Options', value: 'SAMEORIGIN' }, { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }] },
    ],
  }
  return {
    name: 'ravenof-web-files',
    generateBundle(this: { emitFile: (f: { type: 'asset'; fileName: string; source: string }) => void }) {
      this.emitFile({ type: 'asset', fileName: 'play.webmanifest', source: JSON.stringify(manifest, null, 2) + '\n' })
      this.emitFile({ type: 'asset', fileName: 'vercel.json', source: JSON.stringify(vercel, null, 2) + '\n' })
    },
    transformIndexHtml(html: string) {
      return html
        .replace('<meta name="theme-color" content="#f2a20c" />', '<meta name="theme-color" content="#18151C" />')
        .replace('</head>', '    <link rel="manifest" href="/play.webmanifest" />\n    <meta name="apple-mobile-web-app-title" content="Ravenof" />\n    <meta name="mobile-web-app-capable" content="yes" />\n  </head>')
        .replace('<title>Ravenof Digital</title>', '<title>Ravenof – žaisti naršyklėje</title>')
    },
  }
}

export default defineConfig(({ mode }) => {
  // .env.local / .env iš repo šaknies (tie patys raktai kaip Next).
  const env = { ...loadEnv(mode, repo, ''), ...process.env }
  // Nenustatyti → `undefined` (ne ''), kad `A ?? B` fallback'ai (PUBLISHABLE_KEY ?? ANON_KEY) veiktų kaip Next'e.
  const pub = (k: string) => (env[k] ? JSON.stringify(env[k]) : 'undefined')
  const WEB = env.RAVENOF_WEB === '1'
  return {
    root: here,
    // public/ (Next statiniai asset'ai: /digital, /ui3, /sounds, /cards …) + apps/digital/media (Storage kopija)
    publicDir: path.resolve(repo, 'public'),
    base: '/',
    plugins: [react(), spaFallbackFiles(), WEB ? webFiles() : copyLocalMedia()],
    resolve: {
      alias: [
        { find: /^next\/link$/, replacement: path.resolve(here, 'shims/link.tsx') },
        { find: /^next\/navigation$/, replacement: path.resolve(here, 'shims/navigation.tsx') },
        { find: /^next\/dynamic$/, replacement: path.resolve(here, 'shims/dynamic.tsx') },
        { find: /^next\/image$/, replacement: path.resolve(here, 'shims/image.tsx') },
        { find: /^next\/headers$/, replacement: path.resolve(here, 'shims/headers.ts') },
        { find: /^next\/cache$/, replacement: path.resolve(here, 'shims/cache.ts') },
        { find: /^@\/lib\/supabase\/server$/, replacement: path.resolve(here, 'shims/supabase-server.ts') },
        { find: /^@\/lib\/i18n\/server$/, replacement: path.resolve(here, 'shims/i18n-server.ts') },
        { find: /^@\//, replacement: path.resolve(repo, 'src') + '/' },
      ],
    },
    define: {
      'process.env.NODE_ENV': JSON.stringify(mode === 'production' ? 'production' : 'development'),
      'process.env.NEXT_PUBLIC_SUPABASE_URL': pub('NEXT_PUBLIC_SUPABASE_URL'),
      'process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY': pub('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'),
      'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': pub('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
      'process.env.NEXT_PUBLIC_APP_URL': pub('NEXT_PUBLIC_APP_URL'),
      'process.env.NEXT_PUBLIC_AI_DEBUG': pub('NEXT_PUBLIC_AI_DEBUG'),
      // Nuotolinė media bazė (R2) – TIK web build'e; APK/EXE media turi savyje (dist/media).
      'process.env.NEXT_PUBLIC_MEDIA_BASE': WEB ? pub('NEXT_PUBLIC_MEDIA_BASE') : 'undefined',
      '__RAVENOF_WEB__': WEB ? 'true' : 'false',
      '__RAVENOF_APP_BUNDLE__': 'true',
    },
    build: {
      // WEB build'as – atskirame aplanke, kad niekada nepatektų į OTA bundle'ą (release.bat ima dist/)
      outDir: path.resolve(here, WEB ? 'dist-web' : 'dist'),
      emptyOutDir: true,
      sourcemap: false,
      target: 'es2020',
      chunkSizeWarningLimit: 2500,
      rollupOptions: { output: { manualChunks: { vendor: ['react', 'react-dom', 'react-router-dom', '@supabase/supabase-js'] } } },
    },
    server: { port: 5173, fs: { allow: [repo] } },
  }
})
