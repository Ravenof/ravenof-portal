import { Component, type ReactNode } from 'react'
import { reportClientError } from '@/lib/digital/bugReport'
import { isStaleChunkError, reloadForNewVersion } from './staleChunk'

/** Paskutinės vilties klaidų gaudyklė: vietoj tuščio juodo ekrano – klaidos tekstas (telefone be DevTools irgi matosi). */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { err: Error | null }> {
  state = { err: null as Error | null }
  static getDerivedStateFromError(err: Error) { return { err } }
  /** 929: persikraunam į naują versiją – klaidos teksto nerodom */
  reloading = false
  componentDidCatch(err: Error, info: { componentStack?: string }) {
    console.error('[ravenof] render klaida:', err, info.componentStack)
    if (isStaleChunkError(err) && reloadForNewVersion()) { this.reloading = true; this.forceUpdate(); return }
    reportClientError(err, `${err.stack ?? ''}\n---${info.componentStack ?? ''}`)
    // Updater'is (src/lib/updater/core.ts) nepatvirtins šio bundle'o, jei medis nulūžo per pirmas 20 s po paleidimo
    // → shell'as pats grąžins ankstesnį veikusį bundle'ą. Vėlesnės klaidos (žaidimo metu) rollback'o nesukelia.
    if (performance.now() < 20_000) (window as unknown as { __RAVENOF_BOOT_FAILED__?: boolean }).__RAVENOF_BOOT_FAILED__ = true
  }
  render() {
    if (!this.state.err) return this.props.children
    if (this.reloading) return <div style={{ background: '#0a0a0f', minHeight: '100vh' }} />
    return (
      <div style={{ padding: 24, color: '#f2c9c9', fontFamily: 'monospace', fontSize: 13, whiteSpace: 'pre-wrap', background: '#14110f', minHeight: '100vh' }}>
        <b style={{ color: '#e8c84a' }}>Ravenof: įvyko klaida</b>{'\n\n'}{String(this.state.err?.stack || this.state.err)}
        {'\n\n'}<button onClick={() => location.reload()} style={{ padding: '6px 14px', background: '#2a2320', color: '#e8c84a', border: '1px solid #7a6330', borderRadius: 6 }}>Perkrauti</button>
      </div>
    )
  }
}
