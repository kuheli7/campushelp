import { useEffect, useRef } from 'react'
import { CampusMap, FollowButton, TimeControls, ViewControls } from '../ui/CampusMap'
import { store, TABS, useStore } from '../ui/store'
import { useTabs } from '../ui/Tabs'

/** The laptop page gives the puzzle and comparison charts a wider panel. */
export function WebApp() {
  const { tab, setTab, content, clockHint, simulationNote } = useTabs()
  const waiting = useStore().world.offer && tab !== 'Help'
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    // Tell the map how much of it the panel covers, so the campus is centred in the rest.
    const measure = () => store.setInset({ left: panel.current!.offsetWidth + 32, bottom: 0, top: 80 })
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [tab])
  return (
    <div className="web">
      <CampusMap><div className="web-follow"><FollowButton /></div></CampusMap>
      <header className="topbar">
        <strong className="brand">CampusHelp</strong>
        <nav aria-label="Sections">
          {TABS.map((t) => <button key={t} aria-current={tab === t ? 'page' : undefined} onClick={() => setTab(t)}>{t}{t === 'Help' && waiting && <i className="dot" role="img" aria-label="Someone needs you" />}</button>)}
        </nav>
        <a href={`${import.meta.env.BASE_URL}live.html`}>Try it with friends</a>
        <a href={`${import.meta.env.BASE_URL}mobile.html`}>Phone version</a>
        <div className="bar">{clockHint}<TimeControls /><ViewControls /></div>
      </header>
      <main ref={panel} className={tab === 'How it works' ? 'panel is-wide' : 'panel'}>
        {content}
        <footer>{simulationNote}</footer>
      </main>
    </div>
  )
}
