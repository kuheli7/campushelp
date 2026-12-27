import { useState } from 'react'
import { Ask } from './Ask'
import { Campus } from './Campus'
import { Help } from './Help'
import { Notes } from './Notes'
import { Proof } from './Proof'
import { store, useStore } from './store'

/** Which section is open. Shared by the web and phone pages so both behave the same. */
export function useTabs() {
  const [query, setQuery] = useState('')
  const { day, tab } = useStore()
  const setTab = store.setTab.bind(store)
  const content = (
    <div className="content" key={`${tab}-${day}`}>
      {tab === 'Ask' && <Ask onNotes={(q) => { setQuery(q); setTab('Notes') }} />}
      {tab === 'Help' && <Help />}
      {tab === 'Notes' && <Notes query={query} setQuery={setQuery} onAsk={() => setTab('Ask')} />}
      {tab === 'Campus' && <Campus />}
      {tab === 'Proof' && <Proof />}
    </div>
  )
  return { tab, setTab, content }
}
