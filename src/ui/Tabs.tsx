import { Ask } from './Ask'
import { Campus } from './Campus'
import { Help } from './Help'
import { HowItWorks } from './HowItWorks'
import { store, useStore } from './store'

/** Which section is open. Shared by the web and phone pages so both behave the same. */
export function useTabs() {
  const { day, tab, hasPlayed } = useStore()
  const setTab = store.setTab.bind(store)
  const clockHint = !hasPlayed && <span className="clock-hint">Paused. Press play to run the day.</span>
  const simulationNote = <>A simulated campus. Everyone here is made up.
    {tab === 'Ask' && <a className="trial-link" href={`${import.meta.env.BASE_URL}live.html`}>Try it with real friends</a>}
  </>
  const content = (
    <div className="content" key={`${tab}-${day}`}>
      {tab === 'Ask' && <Ask />}
      {tab === 'Help' && <Help />}
      {tab === 'Campus' && <Campus />}
      {tab === 'How it works' && <HowItWorks />}
    </div>
  )
  return { tab, setTab, content, clockHint, simulationNote }
}
