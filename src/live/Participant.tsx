import { useState, type FormEvent } from 'react'
import { Ask, Availability } from './Forms'
import { minutes } from './match'
import { active, NOBODY, OFFER, paused, requests, type Room, type Walk } from './room'
import { time, type Change } from './session'
import { timestamp } from './transport'

type Props = { room: Room; id: string; now: number; change: Change }

function Route({ room, walk }: { room: Room; walk: Walk }) {
  const meet = walk.decision?.meetAt
  return <div className="leg">
    <ol className="stops">
      <li><span>{room.places[walk.from]}</span>{meet && <time>Meet {time(meet)}</time>}</li>
      <li><span>{room.places[walk.to]}</span><time>By {time(walk.deadline)}</time></li>
    </ol>
    <p className="fine">{minutes(room.routes, walk.from, walk.to, walk.stepFree)} min together{walk.stepFree && ' · No stairs'}</p>
  </div>
}

function Feedback({ send }: { send: Change }) {
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fields = new FormData(e.currentTarget)
    const comment = String(fields.get('comment')).trim()
    const use = fields.get('use')
    send({ done: true, ...(use && { use }), ...(comment && { comment }) })
  }
  return <form className="stack" onSubmit={submit}>
    <p className="fine">Both questions are optional. Leave out names and personal details.</p>
    <fieldset className="stack small-gap">
      <legend>Would you use this on a normal day?</legend>
      <div className="segments">{['Yes', 'Maybe', 'No'].map(value =>
        <label key={value}><input type="radio" name="use" value={value} /><span>{value}</span></label>)}</div>
    </fieldset>
    <label>Anything to tell the organiser?<input name="comment" maxLength={140} /></label>
    <div className="row">
      <button className="primary fill">Send answers</button>
      <button className="quiet" type="button" onClick={() => send({ done: true })}>Skip</button>
    </div>
  </form>
}

function WalkCard({ room, id, change, now, walk: r, path, dismiss }: Props & { walk: Walk; path: string; dismiss: () => void }) {
  const d = r.decision
  const helper = d?.helper
  const asking = id === r.asker
  const role = asking ? 'asker' : 'helper'
  const other = room.people?.[asking ? helper! : r.asker]?.name
  const s = room.people?.[id]?.schedule
  const signal = r.signals?.[helper!]
  const action = (key: string) => change({ [path + 'signals/' + helper + '/' + key]: timestamp })
  const cancel = () => asking ? change({ [path + 'withdrawn']: timestamp }) : action('cancel')
  const pausedPath = `people/${id}/paused`
  const who = <div className="who">
    <span className={'avatar' + (asking ? '' : ' asker')}>{other?.[0]}</span>
    <div><p className="muted">{asking ? 'Your helper' : 'Walking with'}</p><h1>{other}</h1></div>
  </div>
  if (d?.phase === 'arrived') return <div className="stack">
    <h1>You’ve arrived at {room.places[r.to]}</h1>
    <p>Walk with {other} · {time(d.arrivedAt!)}</p>
    {r.answers?.[role]?.done
      ? <button className="primary" onClick={dismiss}>Done</button>
      : <Feedback send={answer => change({ [path + 'answers/' + role]: answer })} />}
  </div>
  if (d?.phase === 'cancelled' || d?.phase === 'unfilled') return <div className="stack">
    <h1 role="status">{d.phase === 'cancelled' ? 'Walk cancelled' : NOBODY}</h1>
    {d.phase === 'unfilled' && <p>Try again with a later time or ask someone nearby.</p>}
    <button className="primary" onClick={dismiss}>{asking ? 'Start again' : 'Done'}</button>
  </div>
  if (r.withdrawn || signal?.cancel || signal?.decline || signal?.askerArrived || signal?.helperArrived)
    return <p role="status">Waiting for the organiser’s phone to confirm…</p>
  if (d?.phase === 'walking') {
    const here = asking ? signal?.askerHere : signal?.helperHere
    const there = asking ? signal?.helperHere : signal?.askerHere
    return <div className="stack">
      {who}
      <Route room={room} walk={r} />
      <p role="status">{here && there ? 'You’re both here. Walk together and carry the bag.' :
        there ? `${other} is at ${room.places[r.from]}.` : here ? `Waiting for ${other}.` : 'Tap “I’m here” at the meeting place.'}</p>
      <div className="row">
        <button className="plain fill" disabled={!!here} onClick={() => action(role + 'Here')}>I'm here</button>
        <button className="plain fill" onClick={cancel}>Cancel</button>
      </div>
      <button className="primary" onClick={() => action(role + 'Arrived')}>We've arrived</button>
      {!asking && !room.people?.[id]?.paused && <button className="quiet" onClick={() => change({ [pausedPath]: true })}>Pause new offers</button>}
    </div>
  }
  if (asking) return <div className="stack">
    <h1 role="status">{other ? `${d?.lastCancel ? room.people?.[d.lastCancel]?.name + " can't come. " : ''}Asking ${other}.` : 'Checking timetables…'}</h1>
    <Route room={room} walk={r} />
    <p className="muted">{other ? 'They have 90 seconds to reply. We’ll try the next person if they can’t come.' : 'Keep this page open. The organiser’s phone will check who can help.'}</p>
    <button className="plain" onClick={cancel}>Cancel</button>
  </div>
  const seconds = Math.max(0, Math.ceil((d!.offeredAt! + OFFER - now) / 1000))
  return <div className="stack">
    {who}
    <p>Can you walk with {other} and carry their bag?</p>
    <Route room={room} walk={r} />
    <ul className="facts">
      <li>+{d!.extra} {d!.extra === 1 ? 'minute' : 'minutes'} of walking</li>
      <li>You'll still make your {time(s!.starts)} class in {room.places[s!.next]}.</li>
    </ul>
    {signal?.accept || !seconds ? <p role="status">{signal?.accept ? 'Waiting for the organiser’s phone to confirm…' : 'Time’s up. Waiting for the room to update.'}</p> : <>
      <div className="progress"><i style={{ width: seconds / 90 * 100 + '%' }} /></div>
      <p className="fine">{seconds} seconds left to reply</p>
      <div className="row">
        <button className="primary fill" onClick={() => action('accept')}>Accept</button>
        <button className="plain fill" onClick={() => action('decline')}>Not now</button>
      </div>
    </>}
    <button className="quiet" onClick={() => change({ [pausedPath]: true })}>Pause</button>
  </div>
}

export function Participant(props: Props) {
  const { room, id, change, now } = props
  const [dismissed, setDismissed] = useState('')
  const person = room.people![id]
  const mine = requests(room).filter(([, r]) => r.asker === id || r.decision?.helper === id)
  const current = mine.find(([, r]) => active(r.decision)) ?? mine.at(-1)
  if (current && current[0] !== dismissed)
    return <WalkCard key={current[0]} {...props} walk={current[1]} path={`requests/${current[0]}/`} dismiss={() => setDismissed(current[0])} />
  return person.schedule
    ? <Availability room={room} id={id} person={person} onPause={paused(room, id) || person.schedule.starts <= now} change={change} />
    : <Ask room={room} id={id} change={change} />
}
