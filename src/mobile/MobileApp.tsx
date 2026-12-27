import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { CampusMap, FollowButton, Icon, TimeControls, ViewControls } from '../ui/CampusMap'
import { store, TABS, useStore, type Tab } from '../ui/store'
import { useTabs } from '../ui/Tabs'

const ICONS: Record<Tab, string> = {
  Ask: 'M4 4h12v9H9.500L6 16v-3H4z',
  Help: 'M10 16.500S3.500 12.700 3.500 8.200A3.400 3.400 0 0 1 10 6.600a3.400 3.400 0 0 1 6.500 1.600c0 4.500-6.500 8.300-6.500 8.300z',
  Campus: 'M10 17s5-4.700 5-8.500a5 5 0 0 0-10 0C5 12.300 10 17 10 17zM10 10a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3z',
  'How it works': 'M4 16h12M6 13V9M10 13V4M14 13V7',
}
/** How much of the screen the sheet covers at each stop. */
const STOPS = { low: 0.2, middle: 0.64, high: 0.9 }
type Stop = keyof typeof STOPS
const stops = Object.keys(STOPS) as Stop[]

/** The phone page: the campus fills the screen, with a sheet to drag up and tabs within reach of the thumb. */
export function MobileApp() {
  const { tab, setTab, content, clockHint, simulationNote } = useTabs()
  const { focusId, place, world, day, hasPlayed } = useStore()
  const focus = store.focused()
  const status = `${focus?.id}-${focus?.status}`
  const body = useRef<HTMLDivElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const [stop, setStop] = useState<Stop>('middle')
  const [drag, setDrag] = useState<number | null>(null)
  const from = useRef({ y: 0, share: 0, moved: false })

  // React to a new request or place once, leaving subsequent manual drags alone.
  const offerId = world.offer?.request.id
  const [previous, setPrevious] = useState({ focusId, place, offerId })
  if (previous.focusId !== focusId || previous.place !== place || previous.offerId !== offerId) {
    setPrevious({ focusId, place, offerId })
    const newFocus = focusId !== null && previous.focusId !== focusId
    const newPlace = place && previous.place !== place
    const newOffer = offerId !== undefined && previous.offerId !== offerId && tab === 'Help'
    if (newFocus || newPlace || (newOffer && stop === 'low')) setStop('middle')
  }

  useEffect(() => {
    const phone = screen.current!
    const bar = controls.current!
    // The scene adds its labels asynchronously and moves them with the camera.
    // Show only complete badges between the controls and the sheet.
    const canvas = phone.querySelector('.canvas')!
    let bounds: IntersectionObserver
    const watchLabels = () => canvas.querySelectorAll('.map-label').forEach(label => bounds.observe(label))
    const measure = () => {
      const top = bar.offsetTop + bar.offsetHeight + 8
      const bottom = phone.clientHeight * STOPS[stop]
      store.setInset({ left: 0, bottom: Math.min(bottom, phone.clientHeight * STOPS.middle), top })
      bounds?.disconnect()
      bounds = new IntersectionObserver(entries => {
        for (const entry of entries) entry.target.classList.toggle('is-obscured', entry.intersectionRatio < 0.99)
      }, { root: phone, rootMargin: `-${top - 6}px 0px -${bottom}px`, threshold: 0.99 })
      watchLabels()
    }
    measure()
    const labels = new MutationObserver(watchLabels)
    labels.observe(canvas, { childList: true })
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('resize', measure)
      labels.disconnect()
      bounds.disconnect()
    }
  }, [stop, hasPlayed])

  // When something happens (a match, the meeting, the arrival), bring the headline back into view.
  useEffect(() => { body.current?.scrollTo({ top: 0, behavior: 'smooth' }) }, [status, focusId, place])

  const share = (e: PointerEvent) => Math.min(STOPS.high, Math.max(STOPS.low, from.current.share + (from.current.y - e.clientY) / screen.current!.clientHeight))
  const start = (e: PointerEvent<HTMLButtonElement>) => {
    if (!e.isPrimary || e.button !== 0) return
    const height = e.currentTarget.closest('main')!.getBoundingClientRect().height
    from.current = { y: e.clientY, share: height / screen.current!.clientHeight, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag(from.current.share)
  }
  const move = (e: PointerEvent) => {
    if (drag === null || !e.isPrimary) return
    if (Math.abs(e.clientY - from.current.y) > 5) from.current.moved = true
    setDrag(share(e))
  }
  const end = (e: PointerEvent) => {
    if (drag === null || !e.isPrimary) return
    const at = share(e)
    const distance = from.current.y - e.clientY
    if (Math.abs(distance) > 5) from.current.moved = true
    if (from.current.moved) {
      const nearest = stops.reduce((a, b) => Math.abs(STOPS[b] - at) < Math.abs(STOPS[a] - at) ? b : a)
      // A short deliberate swipe can advance one stop without crossing half the gap.
      const adjacent = stops[stops.indexOf(stop) + Math.sign(distance)]
      setStop(nearest === stop && Math.abs(distance) >= 44 && adjacent ? adjacent : nearest)
    }
    setDrag(null)
  }
  const tap = () => {
    if (!from.current.moved) setStop(stop === 'middle' ? 'high' : 'middle')
    from.current.moved = false
  }
  const open = (t: Tab) => {
    if (t === tab) return setStop(stop === 'low' ? 'middle' : 'low')
    setTab(t)
    setStop(t === 'How it works' ? 'high' : 'middle')
  }

  return (
    <div className="stage">
      <aside className="stage-note">
        <strong className="brand">CampusHelp</strong>
        <h1>A step-free walk to class</h1>
        <p>A student whose timetable fits walks with you and carries your bag, and still makes their own class.</p>
        <p>Drag the sheet to see the route. Open Campus to close a path or How it works to match five students.</p>
        <a className="plain" href={`${import.meta.env.BASE_URL}live.html`}>Try it with friends on real phones</a>
        <a className="plain" href={import.meta.env.BASE_URL}>Open the web version</a>
      </aside>
      <div className="phone" ref={screen}>
        <CampusMap />
        <div className="phone-top" ref={controls}>
          <div className="bar"><TimeControls /></div>
          <div className="bar"><ViewControls /></div>
          {clockHint}
        </div>
        <main className={`sheet ${drag === null ? '' : 'is-dragging'}`} data-stop={stop} style={{ height: `${(drag ?? STOPS[stop]) * 100}%` }}>
          <div className="sheet-grip">
            <button className="handle" aria-label={stop === 'high' ? 'Make the sheet smaller' : 'Make the sheet bigger'} onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(null)} onClick={tap}><i /></button>
            {stop !== 'high' && <FollowButton />}
          </div>
          <div className="sheet-body" ref={body} key={`${tab}-${day}`} onClick={event => {
            // Reveal the review fields and submit action without covering the route preview.
            if (event.target instanceof Element && event.target.closest('.examples button')) {
              requestAnimationFrame(() => {
                const panel = body.current
                const details = panel?.querySelector<HTMLElement>('.details')
                const form = details?.closest('form')
                const input = form?.querySelector('textarea')
                if (!panel || !details || !form || !input || form.offsetHeight <= panel.clientHeight) return
                // Keep the sentence visible too when the shorter form fits.
                const submit = form.querySelector<HTMLElement>('.primary')!
                const end = submit.offsetTop + submit.offsetHeight
                const first = end - input.offsetTop + 12 <= panel.clientHeight ? input : details
                panel.scrollTop = first.offsetTop - panel.offsetTop - 6
              })
            }
          }}>
            {content}
            <p className="muted sheet-foot">{simulationNote}</p>
          </div>
        </main>
        <nav className="tabbar" aria-label="Sections">
          {TABS.map((t) => (
            <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => open(t)}><Icon><path d={ICONS[t]} /></Icon>{t}{t === 'Help' && world.offer && (tab !== 'Help' || stop === 'low') && <i className="dot" role="img" aria-label="Someone needs you" />}</button>
          ))}
        </nav>
      </div>
    </div>
  )
}
