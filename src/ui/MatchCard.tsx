import { useState } from 'react'
import { placeById } from '../engine/campus'
import { finishBy } from '../engine/match'
import { clock } from '../engine/parse'
import { displayName } from '../engine/people'
import { topicById } from '../engine/topics'
import type { Request } from '../engine/types'
import type { World } from '../engine/world'
import { useStore } from './store'

/** Plain reasons for this match, most convincing first. Every line comes from the engine's own numbers. */
function reasons(r: Request, world: World, name: string): string[] {
  const m = r.match!
  const p = world.people[m.helperId]
  const out: string[] = []
  if (r.topicId) out.push(`Passed ${topicById[r.topicId].course} and offers to explain ${topicById[r.topicId].name.toLowerCase()}`)
  if (r.kind === 'help' && m.nextLabel.startsWith('class')) {
    out.push(m.next === m.to ? `Has class in ${placeById[m.to].name} at ${clock(m.nextStart)}` : `Can still reach ${placeById[m.next].name} by ${clock(m.nextStart)}`)
  }
  if (m.detour < 0) out.push(`They save ${mins(-m.detour)} of walking`)
  else out.push(m.detour === 0 ? 'No extra walking for them' : `${r.urgent ? '' : 'Only '}${m.detour} extra ${m.detour === 1 ? 'minute' : 'minutes'} of walking. ${m.detour > p.maxDetour ? 'Volunteers go further when someone is hurt.' : `They accept up to ${p.maxDetour}.`}`)
  if (r.urgent) out.unshift('The soonest person who can reach you')
  const inClass = m.prevEnd > world.now && m.prevLabel.startsWith('class')
  if (!r.urgent && r.kind === 'help' && r.status === 'matched' && world.placeOf(r.requesterId) === m.place) {
    const where = m.place === 'library' ? 'in the library' : `at ${placeById[m.place].name}`
    const wait = `You can stay ${where} until ${clock(m.start)}.`
    if (inClass) out.push(`${wait} ${name} walks over after class.`)
    else if (m.prevLabel === 'arrives' && m.prevEnd >= world.now) {
      out.push(`${wait} ${name} walks from the gate at ${clock(m.prevEnd)}.`)
    }
  }
  const door = placeById[m.place].door
  const at = world.positionOf(p.id, world.now)
  const there = at?.x === door.x && at.z === door.z
  const before = there ? `Already at the ${placeById[m.place].name}` : inClass ? `Finishes ${m.prevLabel} at ${clock(m.prevEnd)}` : m.origin === m.place ? `On the way to the ${placeById[m.place].name}` : `Coming from the ${placeById[m.origin].name}`
  if (r.status === 'active') out.push(`Free until ${clock(m.nextStart)}`)
  else if (m.prevLabel !== 'arrives' || m.prevEnd < world.now) out.push(`${before}, and is free until ${clock(m.nextStart)}`)
  if (r.stepFree && r.kind === 'help') out.push('Your route together has no stairs')
  if (r.womenOnly) out.push('A woman, as you asked')
  return out
}

const YEAR = ['First', 'Second', 'Third', 'Final']
const mins = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`

export function MatchCard({ r }: { r: Request }) {
  const s = useStore()
  const { world, takeover, search } = s
  const [thanks, setThanks] = useState('')
  const m = r.match
  const others = [...r.excluded, ...(r.cancelled ?? []).map((b) => b.helperId)]
  const cancellations = r.cancelled?.map((b, i) => {
    const what = b.kind === 'coaching' ? 'coaching session' : /bag/i.test(b.title) ? 'bag walk' : 'walk'
    const who = displayName(world, b.helperId, m ? [...others, m.helperId] : others)
    return <p className="notice" role="status" key={i}>Your {what} with {who} is cancelled so help can reach you sooner.</p>
  })

  if (s.searching() && search?.id === r.id) {
    const second = s.narrowed()
    return (
      <article className="match" aria-busy="true">
        <p className="ask-line">{r.title}</p>
        <h1 role="status">{second ? `${search.feasible.length} can make it` : `Checking ${search.able.length} volunteers`}</h1>
        <p className="muted">{second ? r.urgent ? 'Picking whoever can reach you soonest.' : 'Picking the best mix of a short wait and a short detour.' : 'Comparing their timetables with yours.'}</p>
        <div className="progress is-searching"><i /></div>
      </article>
    )
  }
  if (!m) {
    const over = r.status === 'unfilled'
    return (
      <article className="match">
        <p className="ask-line">{r.title}</p>
        <h1 role="status">{over ? 'Nobody could make it in time' : 'Still looking'}</h1>
        {cancellations}
        <p>{over ? `You asked for ${clock(r.startAt ?? r.deadline)}. Try again with a later time.` : 'Nobody is free for this yet. We check again every minute. A later time gives you a better chance.'}</p>
        {!over && <button className="plain" onClick={() => s.withdraw(r.id)}>Cancel request</button>}
      </article>
    )
  }

  const helper = world.people[m.helperId]
  const name = displayName(world, helper.id, others)
  const walk = r.kind === 'help'
  const wait = Math.ceil(m.start - world.now)
  const left = Math.max(1, Math.ceil(m.end - world.now))
  const done = r.status === 'done'
  const active = r.status === 'active'
  const why = reasons(r, world, name)
  const beforeClass = world.people[r.requesterId].busy.some((b) => b.kind === 'class' && b.start === r.deadline && b.place === m.to)
  const thanked = s.thanks.some((t) => t.requestId === r.id)
  const headline = done ? (walk ? `You reached ${placeById[m.to].name}` : `${name} finished explaining`) : active ? (walk ? `Walking with ${name}` : `${name} is explaining it`) : `${name} is coming`
  const line = done ? `${name} helped you at ${clock(m.end)}.` : active ? `${mins(left)} left` : wait > 0 ? `Meet in ${wait} min` : 'Meet now'

  return (
    <article className="match" key={m.helperId}>
      <p className="ask-line">{r.title}</p>
      <div className="who">
        <span className="avatar" aria-hidden="true">{name[0]}</span>
        <div>
          <h1 role="status">{headline}</h1>
          <p className="muted">{line}{!done && ` · ${YEAR[helper.year - 1]} year`}</p>
        </div>
      </div>
      {takeover?.id === r.id && takeover.helperId === m.helperId && !done && <p className="notice" role="status">{takeover.text}</p>}
      {cancellations}
      <div className="leg">
        <ol className="stops">
          <li className={active || done ? 'is-past' : ''}><span>{placeById[m.place].name}</span><time>{clock(m.start)}</time></li>
          <li className={done ? 'is-past' : ''}><span>{walk ? placeById[m.to].name : 'Finish'}</span><time>{clock(m.end)}</time></li>
        </ol>
        {walk && !r.urgent && !done && <p className="muted">Arrive by {clock(finishBy(r))}, three minutes before {beforeClass ? 'class' : 'your deadline'}.</p>}
        {active && <div className="progress"><i style={{ transform: `scaleX(${Math.min(1, (world.now - m.start) / (m.end - m.start))})` }} /></div>}
      </div>
      {!done && (
        <details className="why">
          <summary><span>Why {name}?</span> <span className="muted">{why[0]}</span></summary>
          <ul>{why.map((x) => <li key={x}>{x}</li>)}</ul>
          <p className="muted">We checked {m.considered.length} volunteers. {m.feasible.length} could make it.</p>
        </details>
      )}
      {r.status === 'matched' && (
        <div className="row">
          <button className="primary grow" onClick={() => s.skipTo(m.start - 1)}>Skip to the meeting</button>
          <button className="plain" onClick={() => s.cancelHelper(r.id)}>{name} can’t come</button>
          <button className="quiet" onClick={() => s.withdraw(r.id)}>Cancel request</button>
        </div>
      )}
      {done && !thanked && (
        <form className="thanks" onSubmit={(e) => { e.preventDefault(); if (thanks.trim()) s.thank({ requestId: r.id, helper: helper.name, text: thanks.trim() }) }}>
          <label>Leave {name} a thank-you note<input value={thanks} maxLength={120} onChange={(e) => setThanks(e.target.value)} /></label>
          <button className="primary" disabled={!thanks.trim()}>Send thanks</button>
        </form>
      )}
      {thanked && <p>Sent. It’s on the thank-you wall in Campus.</p>}
    </article>
  )
}
