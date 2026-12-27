import { useState, type FormEvent } from 'react'
import { impossible, pair, type Routes, type Schedule } from './match'
import { createRoom, join, LIFETIME, randomId, type Room, type Person } from './room'
import { time, today, type Actions, type Change } from './session'
import { timestamp } from './transport'

function fields(e: FormEvent<HTMLFormElement>) {
  e.preventDefault()
  const data = new FormData(e.currentTarget)
  return (key: string) => String(data.get(key) ?? '').trim()
}

export function Privacy({ joining = false }: { joining?: boolean }) {
  const notice = "Real people. This room stores first names, the places and times you enter, and any feedback. It locks after 2 hours, and the organiser deletes it when the trial ends."
  return joining ? <div className="leg fine">
    <p>{notice}</p>
    <strong>By joining you agree to this for the trial.</strong>
  </div> : <footer>{notice}</footer>
}

function RouteFields({ id, label }: { id: string; label: string }) {
  const [mode, setMode] = useState('')
  return <fieldset className="leg">
    <legend>{label}</legend>
    <label className="row">Walk
      <input className="fill" type="number" name={id} min="1" max="120" inputMode="numeric" required />
      minutes
    </label>
    {['same', 'timed', 'none'].map(value => <div className="row" key={value}>
      <label className="check">
        <input type="radio" name={id + 'mode'} value={value} required checked={mode === value} onChange={() => setMode(value)} />
        {value === 'same' ? 'Step-free takes the same time' : value === 'none' ? 'No step-free route' : 'Step-free takes'}
      </label>
      {value === 'timed' && <>
        <input key={mode} className="fill" aria-label="Step-free minutes" type="number" name={id + 'free'}
          min="1" max="120" required disabled={mode !== value} inputMode="numeric" />
        minutes
      </>}
    </div>)}
  </fieldset>
}

export function Setup({ db, run, open }: Omit<Actions, 'code'> & { open: (code: string, owner: string) => void }) {
  const [places, setPlaces] = useState(['', ''])
  const [error, setError] = useState('')
  const names = places.map(p => p.trim())
  const pairs = places.flatMap((_, i) => places.slice(0, i).map((_, j) => ({ a: j, b: i, id: pair('s' + j, 's' + i) })))
  function submit(e: FormEvent<HTMLFormElement>) {
    const field = fields(e)
    if (!field('name') || names.some(p => !p)) return setError('Name the room and each place.')
    if (new Set(names.map(p => p.toLowerCase())).size < places.length) return setError('Each place needs a different name.')
    const routes: Routes = {}
    for (const { id } of pairs) {
      const walk = Number(field(id))
      const mode = field(id + 'mode')
      routes[id] = { walk, stepFree: mode === 'same' ? walk : mode === 'timed' ? Number(field(id + 'free')) : false }
    }
    run(async () => {
      const room = await createRoom(db, {
        name: field('name'), places: Object.fromEntries(names.map((p, i) => ['s' + i, p])), routes,
      })
      open(room.code, room.owner)
    })
  }

  return <form className="stack" onSubmit={submit}>
    <h1>Create a room</h1>
    <label>Room name<input name="name" required maxLength={40} placeholder="Morning walk" /></label>
    <div className="stack small-gap">
      <h2>Places on campus</h2>
      {places.map((p, i) => <div className="row" key={i}>
        <input className="fill" required maxLength={40} aria-label={`Place ${i + 1}`}
          placeholder={['Library', 'Block C'][i] ?? `Place ${i + 1}`} value={p}
          onChange={e => setPlaces(places.map((place, j) => i === j ? e.target.value : place))} />
        {i > 1 && i === places.length - 1 && <button className="quiet" type="button" onClick={() => setPlaces(places.slice(0, -1))}>Remove</button>}
      </div>)}
      {places.length < 6 && <button type="button" className="plain" onClick={() => setPlaces([...places, ''])}>+ Add a place</button>}
    </div>
    <div>
      <h2>Walking minutes</h2>
      <p className="fine">Use the same time both ways. Choose a step-free option for each pair.</p>
    </div>
    {pairs.map(({ a, b, id }) => <RouteFields key={id} id={id}
      label={`${names[a] || `Place ${a + 1}`} ↔ ${names[b] || `Place ${b + 1}`}`} />)}
    {error && <p role="alert" className="error">{error}</p>}
    <button className="primary">Create room</button>
  </form>
}

function Place({ room, label, name, initial }: { room: Room; label: string; name: string; initial?: string }) {
  return <label><span>{label}</span>
    <select name={name} defaultValue={initial ?? ''} required>
      <option value="" disabled>Choose a place</option>
      {Object.entries(room.places).map(([key, place]) => <option key={key} value={key}>{place}</option>)}
    </select>
  </label>
}

function scheduleFrom(field: (key: string) => string): Schedule {
  return { here: field('here'), next: field('next'), starts: today(field('starts')) }
}

function ScheduleFields({ room, person }: { room: Room; person?: Person }) {
  const schedule = person?.schedule
  return <><div className="trip">
    <Place room={room} label="I’m at" name="here" initial={schedule?.here} />
    <label><span>Class starts</span><input type="time" name="starts" required defaultValue={schedule && time(schedule.starts)} /></label>
    <Place room={room} label="Class at" name="next" initial={schedule?.next} />
  </div>
  <label className="check"><input type="checkbox" name="woman" defaultChecked={person?.woman} />I'm a woman (optional)</label></>
}

export function Join({ db, code, run, room, enter }: Actions & { room: Room; enter: (person: string) => void }) {
  const [role, choose] = useState('')
  const [error, setError] = useState('')
  function submit(e: FormEvent<HTMLFormElement>) {
    const field = fields(e)
    const name = field('name')
    if (!name || /\s/.test(name)) return setError('Use just your first name.')
    const s = role === 'helper' ? scheduleFrom(field) : undefined
    if (s && s.starts <= Date.now()) return setError('Choose a class later today.')
    run(async () => enter(await join(db, code, room, name, s, !!field('woman'))))
  }
  return <form className="stack" onSubmit={submit}>
    <h1>{room.name}</h1>
    <label>First name<input name="name" autoComplete="given-name" maxLength={20} required /></label>
    <div className="segments">
      {['helper', 'asker'].map(r => <label key={r}>
        <input type="radio" name="role" value={r} checked={role === r} onChange={() => { choose(r); setError('') }} required />
        <span><i className={'dot ' + r} />{r === 'helper' ? 'I can help' : 'I need help'}</span>
      </label>)}
    </div>
    {role === 'helper' && <ScheduleFields room={room} />}
    {role === 'asker' && <p>Ask someone to walk with you and carry your bag to class.</p>}
    {error && <p className="error" role="alert">{error}</p>}
    <Privacy joining />
    <button className="primary" disabled={!role}>Join room</button>
  </form>
}

export function Availability({ room, id, person, onPause, change }: { room: Room; id: string; person: Person; onPause: boolean; change: Change }) {
  const [error, setError] = useState('')
  const [edit, setEdit] = useState(false)
  const s = person.schedule!
  const path = `people/${id}/`
  function submit(e: FormEvent<HTMLFormElement>) {
    const field = fields(e)
    const schedule = scheduleFrom(field)
    if (schedule.starts <= Date.now()) return setError('Choose a class later today.')
    change({ [path + 'schedule']: schedule, [path + 'woman']: !!field('woman'), [path + 'paused']: false, [path + 'readyAt']: timestamp })
    setEdit(false)
  }
  return <form className="stack" onSubmit={submit}>
    <div className="who"><span className="avatar">{person.name[0]}</span>
      <div><p className="muted">{person.name}</p><h1>{onPause ? 'You’re paused' : 'Ready to help'}</h1></div>
    </div>
    {edit || onPause ? <>
      <p>Check where you are and when you need to be in class.</p>
      <ScheduleFields room={room} person={person} />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary">{onPause ? 'Resume helping' : 'Save changes'}</button>
    </> : <>
      <p>Keep this page open. We’ll ask you when a walk fits your timetable.</p>
      <div className="leg">
        <div className="spread"><span>Here now</span><strong>{room.places[s.here]}</strong></div>
        <div className="spread"><span>Next class</span><strong>{room.places[s.next]} · {time(s.starts)}</strong></div>
      </div>
      <button type="button" className="plain" onClick={() => setEdit(true)}>Change timetable</button>
    </>}
    {!onPause && <button type="button" className="quiet" onClick={() => change({ [path + 'paused']: true })}>Pause</button>}
  </form>
}

export function Ask({ room, id, change }: { room: Room; id: string; change: Change }) {
  const [error, setError] = useState('')
  function submit(e: FormEvent<HTMLFormElement>) {
    const field = fields(e)
    const trip = {
      from: field('from'), to: field('to'), deadline: today(field('deadline')),
      stepFree: !!field('free'), womenOnly: !!field('womenOnly'),
    }
    const reason = impossible(room.routes, trip, Date.now())
    if (reason) return setError(reason)
    if (trip.deadline > room.createdAt + LIFETIME) return setError('Choose a time before the room closes.')
    change({ ['requests/' + randomId()]: { ...trip, asker: id, postedAt: timestamp } })
  }
  return <form className="stack" onSubmit={submit}>
    <h1>Ask for a walk</h1>
    <p>A classmate will walk with you and carry your bag to class if they can make it.</p>
    <div className="trip">
      <Place room={room} label="From" name="from" />
      <Place room={room} label="To" name="to" />
      <label><span>Be there by</span><input name="deadline" type="time" required /></label>
    </div>
    <label className="check"><input type="checkbox" name="free" />No stairs</label>
    <label className="check"><input type="checkbox" name="womenOnly" />Women helpers only</label>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="primary">Ask for help</button>
  </form>
}
