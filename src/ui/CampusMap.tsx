import { useEffect, useRef, useState, type ReactNode } from 'react'
import { clock } from '../engine/parse'
import { DAY_END, DAY_START } from '../engine/world'
import { store, useStore } from './store'

/** The 3D campus. The web and phone pages both use it and place their own controls on top. */
export function CampusMap({ children }: { children?: ReactNode }) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  useEffect(() => {
    let stop = () => {}
    let gone = false
    const failed = () => {
      if (gone) return
      stop()
      setState('failed')
      // Without the map there is no frame loop, so keep the clock running here.
      let last = performance.now()
      const id = setInterval(() => { const t = performance.now(); store.frame((t - last) / 1000); last = t }, 250)
      stop = () => clearInterval(id)
    }
    // Let the Ask panel paint before fetching and evaluating the camera controls.
    const load = async () => {
      if (gone) return
      const { CampusScene } = await import('./scene')
      const start = (threaded: boolean) => {
        if (gone) return
        const retry = () => {
          if (gone) return
          stop()
          start(false) // Some browsers support canvas transfer but lack worker WebGL.
        }
        const scene = new CampusScene(host.current!, () => setState('ready'), threaded ? retry : failed, threaded)
        stop = () => scene.dispose()
      }
      start(typeof Worker !== 'undefined' && 'transferControlToOffscreen' in HTMLCanvasElement.prototype)
    }
    const id = requestAnimationFrame(() => setTimeout(() => load().catch(failed), 0))
    return () => { gone = true; cancelAnimationFrame(id); stop() }
  }, [])
  return (
    <section className="map" aria-label="Campus map">
      <div ref={host} className="canvas" />
      {state === 'loading' && <p className="map-note">Building the campus</p>}
      {state === 'failed' && <p className="map-note">The 3D map can’t run in this browser. Everything else still works.</p>}
      {children}
    </section>
  )
}

export const Icon = ({ children }: { children: ReactNode }) => <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>

export function TimeControls() {
  const s = useStore()
  const over = s.world.now >= DAY_END
  const day = (s.world.now - DAY_START) / (DAY_END - DAY_START)
  return (
    <>
      <div className="time"><output aria-label="Campus time" aria-live="off">{clock(s.world.now)}</output><i style={{ transform: `scaleX(${day})` }} /></div>
      {!over && <button aria-label={s.playing ? 'Pause' : 'Play'} title={s.playing ? 'Pause' : 'Play'} onClick={() => s.set('playing', !s.playing)}><Icon>{s.playing ? <path d="M7 4.5v11M13 4.5v11" /> : <path d="M6.5 4.5v11l9-5.500z" fill="currentColor" />}</Icon></button>}
      {!over && <button aria-label="Fast forward" title="Fast forward" aria-pressed={s.speed === 'fast'} onClick={() => s.set('speed', s.speed === 'fast' ? 'normal' : 'fast')}><Icon><path d="M4 5v10l6-5zM10.500 5v10l6-5z" /></Icon></button>}
    </>
  )
}

export function ViewControls() {
  const s = useStore()
  return (
    <>
      <button aria-label="Flat map" title="Flat map" aria-pressed={s.view === 'flat'} onClick={() => s.set('view', s.view === 'flat' ? '3d' : 'flat')}><Icon><path d="M3 5.500l4.700-2 4.600 2 4.700-2v11l-4.700 2-4.600-2-4.700 2zM7.700 3.500v11M12.300 5.500v11" /></Icon></button>
      <button aria-label="Restart the day" title="Restart the day" onClick={() => s.restart()}><Icon><path d="M4 10a6 6 0 1 0 2-4.500M6.200 2.800v3h3" /></Icon></button>
    </>
  )
}

export function FollowButton() {
  const s = useStore()
  const r = s.focused()
  const following = !!r?.match && r.status !== 'done'
  if (!s.free && !following && !s.place) return null
  return <button className="float" onClick={() => s.recentre()}>{s.free ? 'Recentre' : s.place ? 'Whole campus' : s.wide ? 'Follow the walk' : 'Whole campus'}</button>
}
