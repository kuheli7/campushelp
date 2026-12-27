import { placeById, type PlaceId } from '../engine/campus'
import { clock } from '../engine/parse'
import { ME } from '../engine/people'
import type { World } from '../engine/world'
import { useStore } from './store'

/** What is happening at one place right now, worked out from the simulated timetables. */
function whatsOn(world: World, id: PlaceId): string[] {
  const p = placeById[id]
  const inClass = world.people.filter((x) => x.busy.some((b) => b.kind === 'class' && b.place === id && b.start <= world.now && world.now < b.end))
  const here = world.people.filter((x) => !inClass.includes(x) && world.placeOf(x.id) === id).length
  const out: string[] = []
  if (p.teaches) out.push(inClass.length ? `${inClass.length} students are in class` : 'No classes at the moment')
  if (p.ground) out.push(here ? `${here} ${here === 1 ? 'student is' : 'students are'} here, playing or watching` : 'Nobody is playing right now')
  else if (here) out.push(`${here} ${here === 1 ? 'student is' : 'students are'} spending free time here`)
  else if (!p.teaches) out.push('It’s quiet right now')
  const soon = world.people.flatMap((x) => x.busy.filter((b) => b.kind === 'class' && b.place === id && b.start > world.now).map((b) => b.start))
  if (p.teaches && soon.length) out.push(`The next class starts at ${clock(Math.min(...soon))}`)
  return out
}

export function PlaceCard({ id }: { id: PlaceId }) {
  const s = useStore()
  const { world } = s
  const p = placeById[id]
  const from = world.placeOf(ME)
  const walk = from && from !== id ? world.routes.minutes(from, id, { stepFree: true, assisted: true }) : 0
  const going = world.requests.filter((r) => (r.status === 'open' || r.status === 'matched' || r.status === 'active') && ((r.match?.place ?? r.from) === id || (r.match?.to ?? r.to) === id)).length
  return (
    <article className="match place">
      <h1 role="status">{p.name}</h1>
      <ul className="facts">
        {whatsOn(world, id).map((x) => <li key={x}>{x}</li>)}
        {walk > 0 && Number.isFinite(walk) && <li>{walk} {walk === 1 ? 'minute' : 'minutes'} at Meera’s pace, no stairs</li>}
        {going > 0 && <li>{going} {going === 1 ? 'request' : 'requests'} starting or ending here</li>}
      </ul>
      <button className="plain wide" onClick={() => s.visit(null)}>Back to the whole campus</button>
    </article>
  )
}
