// ── Web kliento apvalkalas (tik naršyklėje: play.ravenof.lt / beta.play.ravenof.lt) ──
// Android / Steam (Capacitor, Electron) šio komponento NEmontuoja – žr. main.tsx.
//   • „Žaisti" vartai: vienas paspaudimas → pilnas ekranas (Fullscreen API + gulsčia
//     orientacija Android'e) ir garso atrakinimas (naršyklės garsą leidžia tik po paspaudimo).
//   • iPhone (ne įdiegtas): Fullscreen API nėra → gidas „Bendrinti → Įtraukti į pradžios ekraną".
//   • Android Chrome: „Įdiegti kaip programėlę" (beforeinstallprompt), jei naršyklė siūlo.
//   • Išėjus iš pilno ekrano – trumpam rodomas mygtukas grįžti.
//   • Svečiui – priminimas susieti paskyrą (naršyklė gali išvalyti duomenis).
//   • Grįžimas iš Stripe (?rvn_checkout=…) – laukiam webhook'o ir parodom rezultatą.
//   • Service worker (/sw.js) – Supabase media kešas tarp sesijų.
import { useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/react'
import { formatNumber } from '@/lib/i18n/core'
import { canFullscreen, enterFullscreen, isFullscreen, isIPhone, isStandalone, isAndroidBrowser } from '@/lib/digital/platform'
import { readCheckoutReturn, clearCheckoutParams, waitForWebPurchase } from '@/lib/digital/webPay'
import { emitWalletChanged } from '@/lib/digital/native'
import { useAccount } from '@/lib/digital/accountStore'
import { createClient } from '@/lib/supabase/client'

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

const ls = {
  get(k: string): string | null { try { return window.localStorage.getItem(k) } catch { return null } },
  set(k: string, v: string) { try { window.localStorage.setItem(k, v) } catch { /* privatus režimas */ } },
}

function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (AC) {
      const ctx = new AC()
      const buf = ctx.createBuffer(1, 1, 22050)
      const src = ctx.createBufferSource()
      src.buffer = buf; src.connect(ctx.destination); src.start(0)
      void ctx.resume().finally(() => setTimeout(() => { void ctx.close() }, 300))
    }
  } catch { /* nieko */ }
  window.dispatchEvent(new Event('rvn:audio-unlock'))
}

const CSS = `
.rvn-wg{position:fixed;inset:0;z-index:9000;display:grid;place-items:center;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));
  background:radial-gradient(70% 60% at 50% 45%,#221a2c 0%,#0a0a0f 72%);color:var(--ravenof-text-primary,#e8e2d4);overflow:auto}
.rvn-wg-in{width:min(560px,100%);display:flex;flex-direction:column;align-items:center;gap:14px;text-align:center}
.rvn-wg-logo{width:min(56vw,380px);max-height:30vh;object-fit:contain;filter:drop-shadow(0 12px 40px rgba(0,0,0,.8))}
.rvn-wg-play{border:0;border-radius:12px;padding:14px 44px;font:800 22px var(--ravenof-font-display,Cinzel,serif);letter-spacing:.08em;color:#1a0f04;cursor:pointer;
  background:linear-gradient(180deg,#ffe08a,#d4a33b 60%,#b5852a);box-shadow:0 10px 30px rgba(0,0,0,.6),0 0 30px rgba(212,163,59,.35);transition:transform .2s,filter .2s}
.rvn-wg-play:hover{transform:translateY(-2px);filter:brightness(1.08)}
.rvn-wg-sub{margin:0;font:400 13px var(--ravenof-font-body,Inter,sans-serif);color:var(--ravenof-text-secondary,#b5aea0)}
.rvn-wg-h{margin:0;font:700 19px var(--ravenof-font-display,Cinzel,serif);color:var(--ravenof-gold,#d9b45c)}
.rvn-wg-steps{margin:0;padding:12px 14px 12px 34px;text-align:left;border-radius:10px;background:rgba(255,255,255,.04);border:1px solid rgba(212,163,59,.22);font:500 14px/1.55 var(--ravenof-font-body,Inter,sans-serif)}
.rvn-wg-ghost{border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:10px 18px;background:transparent;color:inherit;font:600 14px var(--ravenof-font-body,Inter,sans-serif);cursor:pointer}
.rvn-wfs{position:fixed;z-index:8500;top:max(8px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);border:1px solid rgba(212,163,59,.45);border-radius:999px;padding:7px 14px;
  background:rgba(12,9,18,.88);color:var(--ravenof-gold,#d9b45c);font:700 13px var(--ravenof-font-body,Inter,sans-serif);cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.5)}
.rvn-wt{position:fixed;z-index:8600;top:max(12px,env(safe-area-inset-top));left:50%;transform:translateX(-50%);width:min(520px,calc(100vw - 24px));border-radius:10px;padding:11px 14px;
  background:rgba(16,12,22,.96);border:1px solid rgba(212,163,59,.4);color:var(--ravenof-text-primary,#e8e2d4);font:600 14px/1.4 var(--ravenof-font-body,Inter,sans-serif);text-align:center;box-shadow:0 10px 28px rgba(0,0,0,.6)}
.rvn-wn{position:fixed;z-index:8400;left:50%;bottom:max(10px,env(safe-area-inset-bottom));transform:translateX(-50%);width:min(620px,calc(100vw - 24px));display:flex;gap:12px;align-items:center;
  border-radius:10px;padding:10px 12px;background:rgba(16,12,22,.95);border:1px solid rgba(255,255,255,.14);font:500 13px/1.4 var(--ravenof-font-body,Inter,sans-serif);color:var(--ravenof-text-secondary,#b5aea0)}
.rvn-wn button{flex:none;border:0;border-radius:8px;padding:7px 12px;font:700 12px var(--ravenof-font-body,Inter,sans-serif);color:#1a0f04;background:#d4a33b;cursor:pointer}
`

export function WebShell() {
  const t = useT()
  const iphoneGuide = isIPhone() && !isStandalone()
  const [gate, setGate] = useState(true)
  const [showFsBtn, setShowFsBtn] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [nudge, setNudge] = useState(false)
  const bip = useRef<BIPEvent | null>(null)
  const [canInstall, setCanInstall] = useState(false)
  const toastTimer = useRef<number | undefined>(undefined)

  const showToast = (m: string, ms = 6000) => {
    setToast(m)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), ms)
  }

  // Service worker – media kešas (Supabase Storage) tarp sesijų
  useEffect(() => {
    if (!('serviceWorker' in navigator) || location.hostname === 'localhost') return
    navigator.serviceWorker.register('/sw.js').catch(() => {})
    try { void navigator.storage?.persist?.() } catch { /* nepalaikoma */ }
  }, [])

  // Android Chrome: „įdiegti kaip programėlę"
  useEffect(() => {
    const on = (e: Event) => { e.preventDefault(); bip.current = e as BIPEvent; setCanInstall(true) }
    window.addEventListener('beforeinstallprompt', on)
    return () => window.removeEventListener('beforeinstallprompt', on)
  }, [])

  // Išėjus iš pilno ekrano (Esc / sistemos gestas) – mygtukas grįžti 8 s
  useEffect(() => {
    if (!canFullscreen()) return
    let hide: number | undefined
    const on = () => {
      if (isFullscreen()) { setShowFsBtn(false); return }
      if (gate) return
      setShowFsBtn(true)
      window.clearTimeout(hide)
      hide = window.setTimeout(() => setShowFsBtn(false), 8000)
    }
    document.addEventListener('fullscreenchange', on)
    document.addEventListener('webkitfullscreenchange', on)
    return () => { document.removeEventListener('fullscreenchange', on); document.removeEventListener('webkitfullscreenchange', on); window.clearTimeout(hide) }
  }, [gate])

  // Grįžimas iš Stripe Checkout
  useEffect(() => {
    const ret = readCheckoutReturn()
    if (!ret) return
    clearCheckoutParams()
    if (ret.status === 'cancel') { showToast(t('shop.rubies.webCancelled')); return }
    setToast(t('shop.rubies.webWaiting'))
    void waitForWebPurchase(ret.sessionId).then((n) => {
      if (n === null) { showToast(t('shop.rubies.webDelayed'), 12000); return }
      showToast(t('shop.rubies.webCredited', { count: formatNumber(n) }))
      void useAccount.getState().refresh({ force: true })
      emitWalletChanged()
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Svečio priminimas: po 3 min žaidimo, ne dažniau kaip kas 3 dienas
  useEffect(() => {
    const last = Number(ls.get('rvn.web.guestNudge') ?? 0)
    if (Date.now() - last < 3 * 24 * 3600_000) return
    const id = window.setTimeout(async () => {
      try {
        const { data } = await createClient().auth.getUser()
        if (data.user?.is_anonymous) setNudge(true)
      } catch { /* nieko */ }
    }, 3 * 60_000)
    return () => window.clearTimeout(id)
  }, [])

  const play = async () => {
    unlockAudio()
    if (canFullscreen() && !isStandalone()) await enterFullscreen()
    setGate(false)
  }
  const install = async () => {
    const e = bip.current
    if (!e) return
    await e.prompt()
    bip.current = null; setCanInstall(false)
  }

  return (
    <>
      <style>{CSS}</style>
      {gate && (
        <div className="rvn-wg" role="dialog" aria-modal="true">
          <div className="rvn-wg-in">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="rvn-wg-logo" src="/brand/ravenof-logo.png" alt={t('common.web.playTitle')} draggable={false} />
            {iphoneGuide ? (
              <>
                <p className="rvn-wg-h">{t('common.web.iosTitle')}</p>
                <p className="rvn-wg-sub">{t('common.web.iosBody')}</p>
                <ol className="rvn-wg-steps">
                  <li>{t('common.web.iosStep1')}</li>
                  <li>{t('common.web.iosStep2')}</li>
                  <li>{t('common.web.iosStep3')}</li>
                </ol>
                <button type="button" className="rvn-wg-ghost" onClick={play}>{t('common.web.continueBrowser')}</button>
              </>
            ) : (
              <>
                <button type="button" className="rvn-wg-play" onClick={play} autoFocus>{t('common.web.play')}</button>
                {canFullscreen() && !isStandalone() && <p className="rvn-wg-sub">{t('common.web.playSub')}</p>}
                {canInstall && isAndroidBrowser() && <button type="button" className="rvn-wg-ghost" onClick={install}>{t('common.web.androidInstall')}</button>}
              </>
            )}
          </div>
        </div>
      )}
      {showFsBtn && !gate && <button type="button" className="rvn-wfs" onClick={() => { void enterFullscreen() }}>⛶ {t('common.web.fullscreen')}</button>}
      {toast && <div className="rvn-wt" role="status" onClick={() => setToast(null)}>{toast}</div>}
      {nudge && !gate && (
        <div className="rvn-wn" role="status">
          <span style={{ flex: 1 }}>{t('common.web.guestNudge')}</span>
          <button type="button" onClick={() => { ls.set('rvn.web.guestNudge', String(Date.now())); setNudge(false) }}>{t('common.web.dismiss')}</button>
        </div>
      )}
    </>
  )
}
