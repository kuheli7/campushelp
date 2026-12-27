import { useState, type FormEvent } from 'react'
import { Ask, Availability } from './Forms'
import { latestStart, minutes } from './match'
import { active, confirmations, matchingPaused, NOBODY, OFFER, offerDeadline, paused, requests, type Room, type Walk } from './room'
import { time, type Change } from './session'
import { timestamp } from './transport'

type Props = { room: Room; id: string; now: number; change: Change }

function Route({ room, walk, pending = false }: { room: Room; walk: Walk; pending?: boolean }) {
  const meet = !pending && walk.decision?.meetAt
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
    send({ done: true, ...(use && { use }), ...(comment && { comment, share: fields.has('share') }) })
  }
  return <form className="stack" onSubmit={submit}>
    <p className="fine">Both questions are optional. Leave out names and personal details.</p>
    <fieldset className="stack small-gap">
      <legend>Would you use this on a normal day?</legend>
      <div className="segments">{['Yes', 'Maybe', 'No'].map(value =>
        <label key={value}><input type="radio" name="use" value={value} /><span>{value}</span></label>)}</div>
    </fieldset>
    <label>Anything to tell the organiser?<input name="comment" maxLength={140} /></label>
    <label className="check"><input type="checkbox" name="share" />OK to share this comment with the organiser's report</label>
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
  const heading = asking ? 'Your helper' : d?.phase === 'offered' ? 'Walk request from' : 'Walking with'
  const who = <div className="who">
    <span className={'avatar' + (asking ? '' : ' asker')}>{other?.[0]}</span>
    <div><p className="muted">{heading}</p><h1>{other}</h1></div>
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
  if (r.withdrawn || signal?.cancel || signal?.decline)
    return <p role="status">Waiting for the organiser’s phone to confirm…</p>
  if (d?.phase === 'walking') {
    const taps = confirmations(r)
    const here = asking ? taps.askerHere : taps.helperHere
    const there = asking ? taps.helperHere : taps.askerHere
    const arrived = asking ? taps.askerArrived : taps.helperArrived
    const otherArrived = asking ? taps.helperArrived : taps.askerArrived
    return <div className="stack">
      {who}
      <Route room={room} walk={r} />
      <p role="status">{taps.arrivedAt ? 'Waiting for the organiser’s phone to confirm…' :
        arrived ? `Waiting for ${other} to confirm arrival.` :
        otherArrived ? `${other} says you’ve arrived. Are you both at ${room.places[r.to]}?` :
        taps.metAt ? 'You’re both here. Walk together and carry the bag.' :
        there ? `${other} is at ${room.places[r.from]}.` : here ? `Waiting for ${other}.` : 'Tap “I’m here” at the meeting place.'}</p>
      <div className="row">
        {!taps.metAt && <button className="primary fill" disabled={!!here} onClick={() => action(role + 'Here')}>I'm here</button>}
        {!taps.arrivedAt && <button className="plain fill" onClick={cancel}>Cancel</button>}
      </div>
      {taps.metAt && !arrived && <button className="primary" onClick={() => action(role + 'Arrived')}>
        {otherArrived ? "Yes, we've arrived" : "We've arrived"}
      </button>}
      {!asking && !room.people?.[id]?.paused && <button className="quiet" onClick={() => change({ [pausedPath]: true })}>Pause new offers</button>}
    </div>
  }
  const offline = matchingPaused(room, now)
  if (asking) {
    const offered = d?.phase === 'offered'
    return <div className="stack">
      <h1 role="status">{offline ? 'Your request is on hold.' : d?.phase === 'waiting'
        ? `Nobody can make it yet. We'll keep looking until ${time(latestStart(room.routes, r))}.`
        : offered ? 'Asking a helper…' : 'Checking timetables…'}</h1>
      <Route room={room} walk={r} pending />
      {r.womenOnly && <p>Women helpers only</p>}
      {d?.lastCancel && <p>Your previous helper can’t come.</p>}
      {offered && !offline && <p className="muted">They have up to 90 seconds to reply. We’ll keep looking if they can’t come.</p>}
      <button className="plain" onClick={cancel}>Cancel</button>
    </div>
  }
  const seconds = Math.max(0, Math.ceil((offerDeadline(d!) - now) / 1000))
  const accepted = signal?.accept && signal.accept >= d!.offeredAt!
  return <div className="stack">
    {who}
    {!offline && <p>Can you walk with {other} and carry their bag?</p>}
    <Route room={room} walk={r} pending={offline} />
    {!offline && <ul className="facts">
      <li>+{d!.extra} {d!.extra === 1 ? 'minute' : 'minutes'} of walking</li>
      <li>This fits your {time(s!.starts)} class in {room.places[s!.next]}.</li>
    </ul>}
    {offline ? <p role="status">Your offer is on hold. We’ll check both timetables again when matching resumes.</p>
      : accepted || !seconds ? <p role="status">{accepted ? 'Waiting for the organiser’s phone to confirm…' : 'Time’s up. Waiting for the room to update.'}</p> : <>
      <div className="progress"><i style={{ width: seconds * 1000 / OFFER * 100 + '%' }} /></div>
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
