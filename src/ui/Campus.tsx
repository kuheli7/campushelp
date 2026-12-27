import { PLACES, placeById } from '../engine/campus'
import { clock } from '../engine/parse'
import { PlaceCard } from './PlaceCard'
import { store, useStore } from './store'

export function Campus() {
  const { world, thanks, notice, place } = useStore()
  const closed = world.routes.closed
  const live = world.requests.filter((r) => r.status === 'open' || r.status === 'matched' || r.status === 'active').reverse()
  const done = world.requests.filter((r) => r.status === 'done').length
  const missed = world.requests.filter((r) => r.status === 'unfilled').length
  if (place) return <div className="stack"><PlaceCard id={place} /></div>
  return (
    <div className="stack">
      <h1>Around campus today</h1>
      <p>{world.requests.length} requests so far: {done} finished, {live.length} in progress, {missed} not filled.</p>
      <ul className="legend"><li>Needs help</li><li className="k-help">Helping</li></ul>
      <section>
        <h2>Take a look around</h2>
        <div className="chips">{PLACES.map((p) => <button key={p.id} onClick={() => store.visit(p.id)}>{p.name}</button>)}</div>
      </section>
      <section className="card">
        <h2>Close a path</h2>
        <p>If a match stops working, we try again at once and tell you if no one else is free.</p>
        <label className="check"><input type="checkbox" checked={closed.has('ramp')} onChange={(e) => store.setClosed('ramp', e.target.checked)} />Ramp to Block C</label>
        <label className="check"><input type="checkbox" checked={closed.has('avenue')} onChange={(e) => store.setClosed('avenue', e.target.checked)} />Path to Block B</label>
        <p className="notice" role="status">{notice}</p>
      </section>
      {thanks.length > 0 && (
        <section className="card"><h2>Thank-you wall</h2><ul className="wall">{thanks.map((t) => <li key={t.requestId}><q>{t.text}</q> <span>to {t.helper}</span></li>)}</ul></section>
      )}
      <section>
        <h2>In progress</h2>
        {live.length === 0 && <p>Nothing right now. Speed up time to see more requests.</p>}
        <ul className="live">
          {live.map((r) => (
            <li key={r.id}>
              <button aria-pressed={store.watchId === r.id} onClick={() => store.watch(r.id)}>
                <strong>{r.title}</strong>
                <span>{r.match
                  ? `${world.people[r.match.helperId].name} and ${world.people[r.requesterId].name}, ${placeById[r.match.place].name}, ${clock(r.match.start)}`
                  : `${world.people[r.requesterId].name} is waiting for a match`}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
