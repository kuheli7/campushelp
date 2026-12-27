import { placeById } from '../engine/campus'
import { clock } from '../engine/parse'
import { displayName, VOLUNTEER } from '../engine/people'
import type { Request } from '../engine/types'
import type { World } from '../engine/world'
import { store, useStore } from './store'

const first = (world: World, id: number) => displayName(world, id, [VOLUNTEER])
const mins = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`
const YEAR = ['first', 'second', 'third', 'final']

/** The other side of the app: you are Dev, a volunteer, and requests come to you. */
export function Help() {
  const s = useStore()
  const { world } = s
  const you = world.people[VOLUNTEER]
  const job = world.job()
  const helped = world.requests.filter((r) => r.match?.helperId === VOLUNTEER && r.status === 'done').reverse()
  const latest = helped[0]
  const next = you.busy.find((b) => b.kind === 'class' && b.end > world.now)

  return (
    <div className="stack">
      {job ? <Job r={job} world={world} /> : world.offer ? <OfferCard /> : latest && latest.id === s.justHelped ? <Finished r={latest} world={world} /> : (
        <>
          <div>
            <h1>{world.helping ? 'You’re on the list, Dev' : 'Walk someone to class, Dev?'}</h1>
            <p>{next ? next.start > world.now ? `You’re free until your ${clock(next.start)} class in ${placeById[next.place].name}.` : `You’re in class until ${clock(next.end)}.` : 'You have no more classes today.'}</p>
          </div>
          {!world.helping && <p>See who needs a hand with their bag and how much walking it adds. You can choose a trip that fits your day.</p>}
          <p className="muted">If you can reach an injured student first, we’ll send you automatically. For other requests, you choose.</p>
          {world.helping
            ? <button className="primary wide" onClick={() => s.nextOffer()}>Skip to the next request</button>
            : <button className="primary wide" onClick={() => s.startHelping()}>Start helping</button>}
        </>
      )}
      {s.helpNotice && !job && !world.offer && <p className="notice" role="status">{s.helpNotice}</p>}
      <Record helped={helped} world={world} />
      {world.helping && !job && !world.offer && <button className="plain wide" onClick={() => s.stopHelping()}>Stop taking requests</button>}
    </div>
  )
}

function Stops({ r, start, end, active, world }: { r: Request; start: number; end: number; active?: boolean; world: World }) {
  const walk = r.kind === 'help'
  const place = r.match?.place ?? world.offer?.option.place ?? r.from
  return (
    <div className="leg">
      <ol className="stops">
        <li className={active ? 'is-past' : ''}><span>{placeById[place].name}</span><time>{clock(start)}</time></li>
        <li><span>{walk ? placeById[r.to].name : 'Finish'}</span><time>{clock(end)}</time></li>
      </ol>
      {active && <div className="progress"><i style={{ transform: `scaleX(${Math.min(1, (world.now - start) / (end - start))})` }} /></div>}
    </div>
  )
}

function OfferCard() {
  const { world } = store
  const { request: r, option: o, until } = world.offer!
  const name = first(world, r.requesterId)
  const asker = world.people[r.requesterId]
  return (
    <article className="match" key={r.id}>
      <div className="who">
        <span className="avatar is-asker" aria-hidden="true">{name[0]}</span>
        <div>
          <h1 role="status">Can you help {name}?</h1>
          <p className="muted">{r.title}. A {YEAR[asker.year - 1]}-year student.</p>
        </div>
      </div>
      <Stops r={r} start={o.start} end={o.end} world={world} />
      <div className="row">
        <button className="primary fill" onClick={() => store.accept()}>I’ll help {name}</button>
        <button className="plain" onClick={() => store.decline()}>Not now</button>
      </div>
      <ul className="facts">
        <li>{o.detour < 0 ? `You save ${mins(-o.detour)} of walking` : o.detour === 0 ? 'No extra walking for you' : `${mins(o.detour)} of extra walking`}</li>
        <li>{o.nextStart < 24 * 60 && o.nextLabel.startsWith('class') ? `You’ll still make your ${clock(o.nextStart)} ${o.nextLabel}` : 'You have nothing after this'}</li>
        {r.kind === 'help' && r.stepFree && <li>The route has no stairs</li>}
      </ul>
      <p className="muted fine">Reply by {clock(until)} or we’ll ask someone else.</p>
    </article>
  )
}

function Job({ r, world }: { r: Request; world: World }) {
  const m = r.match!
  const name = first(world, r.requesterId)
  const active = r.status === 'active'
  const walk = r.kind === 'help'
  const wait = Math.ceil(m.start - world.now)
  return (
    <article className="match" key={r.id}>
      <p className="ask-line">{r.title}</p>
      {r.urgent && <p className="muted">Walk with them and carry their things. Don’t treat the injury or lift them.</p>}
      <div className="who">
        <span className="avatar is-asker" aria-hidden="true">{name[0]}</span>
        <div>
          <h1 role="status">{active ? (walk ? `Walking with ${name}` : `Explaining it to ${name}`) : `${name} is waiting for you`}</h1>
          <p className="muted">{active ? `${mins(Math.max(1, Math.ceil(m.end - world.now)))} left.` : `Meet at the ${placeById[m.place].name} in ${mins(Math.max(1, wait))}.`}</p>
        </div>
      </div>
      <Stops r={r} start={m.start} end={m.end} active={active} world={world} />
      {!active && (
        <div className="row">
          {wait > 1 && <button className="primary grow" onClick={() => store.skipTo(m.start - 0.5)}>Skip to the meeting</button>}
          <button className="plain" onClick={() => store.dropJob(r.id)}>I can’t make it</button>
        </div>
      )}
    </article>
  )
}

function Finished({ r, world }: { r: Request; world: World }) {
  const name = first(world, r.requesterId)
  return (
    <article className="match">
      <h1 role="status">{r.kind === 'help' ? `You got ${name} to ${r.to === 'health' || r.to === 'library' || r.to === 'labs' || r.to === 'hall' ? 'the ' : ''}${placeById[r.to].name}` : `${name} gets it now`}</h1>
      <blockquote><p>{thanksFor(r)}</p><footer>{world.people[r.requesterId].name}</footer></blockquote>
      <button className="primary wide" onClick={() => store.nextOffer()}>Skip to the next request</button>
    </article>
  )
}

const THANKS = {
  hurt: ['I couldn’t have got here on my own. Thank you.', 'You came so quickly. Thank you.'],
  help: ['You saved me from being late. Thank you.', 'That bag was heavy. Thanks for walking with me.', 'Thanks for finding the way without stairs.'],
  coaching: ['The example finally made it click.', 'I was too shy to ask in class. Thanks for being patient.', 'I can do the next one myself now.'],
}
/** Simulated thank-you notes, chosen by request so each one stays the same. */
function thanksFor(r: Request) {
  const list = r.urgent ? THANKS.hurt : r.kind === 'coaching' ? THANKS.coaching : r.stepFree ? THANKS.help : THANKS.help.slice(0, 2)
  return list[r.id % list.length]
}

function Record({ helped, world }: { helped: Request[]; world: World }) {
  if (!helped.length) return null
  const minutes = helped.reduce((n, r) => n + r.match!.end - r.match!.start, 0)
  const ids = helped.map((r) => r.requesterId)
  return (
    <section className="card record">
      <h2>Your record today</h2>
      <p>You helped {helped.length} {helped.length === 1 ? 'person' : 'people'} for {minutes >= 60 ? `${Math.floor(minutes / 60)} h ${minutes % 60} min` : mins(minutes)}.</p>
      <ul className="wall">{helped.map((r) => <li key={r.id}><q>{thanksFor(r)}</q> <span>{displayName(world, r.requesterId, ids)}, {clock(r.match!.end)}</span></li>)}</ul>
    </section>
  )
}
