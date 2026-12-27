import { useEffect, useState, type FormEvent } from 'react'
import { PLACES, placeById, type PlaceId } from '../engine/campus'
import { ARRIVAL_BUFFER, COACHING_MINUTES, finishBy } from '../engine/match'
import { clock, offerWalk, parseRequest } from '../engine/parse'
import { ME } from '../engine/people'
import { TOPICS } from '../engine/topics'
import { DAY_END, type NewRequest } from '../engine/world'
import { MatchCard } from './MatchCard'
import { store, useStore } from './store'

type Edits = Partial<{ from: PlaceId; to: PlaceId; by: number; topicId: string; stepFree: boolean; urgent: boolean; womenOnly: boolean }>

export function Ask() {
  const s = useStore()
  const { world, focusId } = s
  const mine = world.requests.filter((r) => r.mine).reverse()
  const [composing, setComposing] = useState(false)
  if (world.goneHome()) {
    return (
      <div className="stack">
        <h1>Meera has gone home for the day.</h1>
        <button className="primary wide" onClick={() => s.restart()}>Restart the day</button>
      </div>
    )
  }
  const current = mine.find((r) => r.id === focusId) ?? mine[0]
  if (current && !composing) {
    const others = mine.filter((r) => r !== current)
    return (
      <div className="stack">
        <MatchCard key={current.id} r={current} />
        {!s.searching() && <button className={current.status === 'done' || current.status === 'unfilled' ? 'primary wide' : 'plain wide'} onClick={() => setComposing(true)}>Ask for something else</button>}
        {others.length > 0 && (
          <section>
            <h2>Your other requests</h2>
            <ul className="live">{others.map((r) => (
              <li key={r.id}><button onClick={() => store.set('focusId', r.id)}><strong>{r.title}</strong><span>{r.match ? `${world.people[r.match.helperId].name}, ${clock(r.match.start)}` : r.status === 'unfilled' ? 'Nobody could make it' : 'Still looking'}</span></button></li>
            ))}</ul>
          </section>
        )}
      </div>
    )
  }
  return <Composer onSent={() => setComposing(false)} onBack={current ? () => setComposing(false) : undefined} />
}

function Composer({ onSent, onBack }: { onSent: () => void; onBack?: () => void }) {
  const { world } = useStore()
  const [text, setText] = useState('')
  const [edits, setEdits] = useState<Edits>({})
  const [walkDraft, setWalkDraft] = useState<{ text: string; edits: Edits } | null>(null)
  const [error, setError] = useState('')
  const me = world.people[ME]
  const next = me.busy.find((b) => b.kind === 'class' && b.start > world.now)
  const here = world.placeOf(ME) ?? world.nextStop(ME) ?? 'library'
  const currentClass = me.busy.find((b) => b.kind === 'class' && b.start <= world.now && b.end > world.now)
  const exampleBy = next?.start ?? Math.min((currentClass?.end ?? Math.floor(world.now)) + 30, me.busy.at(-1)!.start)
  const trip = `from ${placeById[here].name} to ${placeById[next?.place ?? 'gate'].name} by ${clock(exampleBy)}`
  const examples = [
    { short: 'Carry my bag to class', text: `I’m on crutches. Carry my bag ${trip}` },
    { short: 'Walk me to class, no stairs', text: `Walk me ${trip}, no stairs` },
  ]

  // The sentence fills in the details. Anything the student changes by hand wins.
  const read = parseRequest(text, world.now)
  const kind = walkDraft && read.ambiguity === 'none' ? 'coaching' : read.kind
  const to = edits.to ?? read.to ?? next?.place ?? 'blockC'
  const from = edits.from ?? read.from ?? (to === here ? (here === 'library' ? 'commons' : 'library') : here)
  const urgent = kind === 'help' && (edits.urgent ?? read.urgent)
  const topicId = edits.topicId ?? read.topic?.id ?? TOPICS[0].id
  const stepFree = me.stepFree || (edits.stepFree ?? read.stepFree)
  const womenOnly = edits.womenOnly ?? read.womenOnly
  const times = Array.from({ length: 36 }, (_, i) => 9 * 60 + i * 15).filter((t) => t > world.now + 8)
  const exact = kind === 'coaching' && read.startAt !== undefined
  const by = edits.by ?? (exact ? read.startAt : read.by) ?? (kind === 'help' && next?.place === to ? next.start : 17 * 60)
  if (by && !times.includes(by)) { times.push(by); times.sort((a, b) => a - b) }
  const started = text.trim().length > 3
  const showRoute = started && kind === 'help' && from !== to

  useEffect(() => { store.setPreview(showRoute ? { from, to, stepFree } : null) }, [showRoute, from, to, stepFree])
  useEffect(() => () => store.setPreview(null), [])
  const edit = (e: Edits) => { setEdits((old) => ({ ...old, ...e })); setError('') }
  const switchForm = () => {
    if (kind === 'coaching' || walkDraft) {
      setText(walkDraft?.text ?? '')
      setEdits(walkDraft?.edits ?? {})
      setWalkDraft(null)
    } else {
      setWalkDraft({ text, edits })
      setText('I don’t get transitive dependency')
      setEdits({})
    }
    setError('')
  }

  const send = (e: FormEvent) => {
    e.preventDefault()
    if (!started) return setError('Write what you need first.')
    if (read.carryPerson || kind === 'notes') return
    if (kind === 'help' && from === to) return setError('Pick two different places.')
    if (world.goneHome()) return
    if (urgent) {
      store.ask({ kind, title: text.trim(), from, to, deadline: Math.min(DAY_END - 1, Math.floor(world.now) + 45), stepFree, womenOnly, duration: 0, urgent })
      return onSent()
    }
    if ((read.tooLate && !edits.by) || by <= world.now) return setError('That time has passed. Pick a new one below.')
    const duration = kind === 'coaching' ? COACHING_MINUTES : 0
    const request: NewRequest = {
      kind, title: text.trim(), from, to, stepFree, womenOnly, duration,
      topicId: kind === 'coaching' ? topicId : undefined,
      startAt: exact ? by : undefined, deadline: exact ? by + duration : by,
    }
    const earliest = Math.ceil(world.now) + 1
    if (kind === 'help') {
      const walk = world.routes.minutes(from, to, { stepFree, assisted: true })
      if (earliest + walk > finishBy(request)) {
        return setError(`The walk takes ${walk} ${walk === 1 ? 'minute' : 'minutes'}. Allow ${ARRIVAL_BUFFER} more to get inside. Pick a later time.`)
      }
    } else if (!exact && (edits.by || walkDraft ? earliest + duration > by : read.tooSoon)) {
      return setError(`A ${duration}-minute session can’t finish by ${clock(by)}. Pick ${clock(earliest + duration)} or later.`)
    }
    if (!world.fitsMyDay(request)) {
      const clash = exact && me.busy.find((b) => b.kind === 'class' && b.start < request.deadline && b.end > by)
      if (clash) return setError(`You have class from ${clock(clash.start)} to ${clock(clash.end)}. Pick another start time.`)
      return setError(exact ? 'That session won’t fit your timetable. Pick another start time.' : 'You can’t fit this into your timetable by then. Try a later time.')
    }
    store.ask(request)
    onSent()
  }

  return (
    <form onSubmit={send} className="stack">
      <div>
        <h1><label htmlFor="need">{kind === 'coaching' ? 'Which topic, Meera?' : 'Need a walk to class, Meera?'}</label></h1>
        {kind !== 'coaching' && <p>Someone going your way walks with you and carries your bag, and still makes their own class.</p>}
        <p className="muted">{next ? `Next class in ${placeById[next.place].name} at ${clock(next.start)}.` : 'You have no more classes today.'}</p>
      </div>
      <textarea id="need" rows={3} value={text} onChange={(e) => { setText(e.target.value); setError('') }} placeholder="Say it in your own words"
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit() } }} />
      {!started && kind === 'help' && (
        <div className="examples">
          {examples.map((x) => <button type="button" key={x.short} onClick={() => { setEdits({}); setText(x.text); setError('') }}>{x.short}</button>)}
        </div>
      )}
      {kind === 'notes' && <p role="status">CampusHelp is for getting to class. For notes, try your class group.</p>}
      {started && kind !== 'notes' && (
        <div className="details">
          {read.carryPerson ? (
            <p className="safety" role="status">Volunteers walk with you and carry your things. They never lift or carry people.</p>
          ) : !read.urgent && !walkDraft && read.ambiguity && (
            <p className="muted" role="status">
              {read.ambiguity === 'multiple' ? 'This sounds like more than one kind of help.' : 'We couldn’t tell what kind of help you need.'}
              {' '}Check the walk details before you continue.
            </p>
          )}
          {kind === 'help' && (
            <div className="trip">
              <label><span>From</span><PlaceSelect value={from} onChange={(p) => edit({ from: p })} /></label>
              <label><span>To</span><PlaceSelect value={to} onChange={(p) => edit({ to: p })} /></label>
            </div>
          )}
          {kind === 'coaching' && (
            <label className="line"><span>Topic</span>
              <select value={topicId} onChange={(e) => edit({ topicId: e.target.value })}>{TOPICS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
            </label>
          )}
          {urgent ? <p className="safety"><strong>We’ll find the soonest person.</strong> Volunteers can walk with you, not treat you. If it’s serious, call an ambulance first.</p> : <label className="line"><span>{kind === 'help' ? 'Be there by' : exact ? 'Start at' : 'Finish by'}</span>
            <select value={by} onChange={(e) => edit({ by: Number(e.target.value) })}>{times.map((t) => <option key={t} value={t}>{clock(t)}</option>)}</select>
          </label>}
          <div className="toggles">
            {kind === 'help' && <label><input type="checkbox" checked={urgent} onChange={(e) => edit({ urgent: e.target.checked })} /><span>I’m hurt</span></label>}
            <label><input type="checkbox" checked={stepFree} disabled={me.stepFree} onChange={(e) => edit({ stepFree: e.target.checked })} /><span>No stairs</span></label>
            <label><input type="checkbox" checked={womenOnly} onChange={(e) => edit({ womenOnly: e.target.checked })} /><span>Women only</span></label>
          </div>
        </div>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row">
        {read.carryPerson
          ? <button type="button" className="primary grow" onClick={() => { setText(offerWalk(text)); setWalkDraft(null); setError('') }}>Walk with me</button>
          : <button className="primary grow" disabled={kind === 'notes'}>Find someone</button>}
        {onBack && <button type="button" className="plain" onClick={onBack}>Back</button>}
      </div>
      <button type="button" className="quiet" onClick={switchForm}>{kind === 'coaching' || walkDraft ? 'Back to a walk' : 'Need a topic explained instead?'}</button>
    </form>
  )
}

function PlaceSelect({ value, onChange }: { value: PlaceId; onChange: (p: PlaceId) => void }) {
  return <select value={value} onChange={(e) => onChange(e.target.value as PlaceId)}>{PLACES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
}
