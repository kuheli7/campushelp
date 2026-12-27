import { useState } from 'react'
import { csv } from './csv'
import { active, completed, confirmations, declined, paused, requests, type Room } from './room'
import { link, time } from './session'

function download(room: Room) {
  const href = URL.createObjectURL(new Blob([csv(room)], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = href
  a.download = 'campushelp-trial.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 30_000)
}

type Props = { room: Room; code: string; local: boolean; now: number; close: () => void; join?: () => void }

export function Board({ room, code, local, now, close, join }: Props) {
  const [confirm, setConfirm] = useState(false)
  const [copied, setCopied] = useState('')
  const [showText, setShowText] = useState(false)
  const url = link(local, code)
  const text = `Join our CampusHelp walk in “${room.name}”. ${local ? 'Use another window in this browser. ' : ''}Room ${code}. ${url}`
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setCopied('Copied')
    } catch {
      setShowText(true)
    }
  }
  const people = Object.entries(room.people ?? {})
  const walks = requests(room)
  const current = walks.filter(([, r]) => active(r.decision))
  const matched = walks.filter(([, r]) => r.decision?.matchedAt).length
  const arrived = walks.filter(([, r]) => completed(r)).length
  const passed = walks.reduce((n, [, r]) => n + declined(r.decision), 0)
  return <div className="stack board">
    <div className="spread">
      <div><p className="muted">Organiser</p><h1>{room.name}</h1></div>
      <strong className="code">{code}</strong>
    </div>
    <div className="stack small-gap invite">
      <a href={url} target="_blank" rel="noopener">{url}</a>
      <div className="row">
        <button className="primary fill" onClick={copy}>{copied || 'Copy invite'}</button>
        <button className="plain fill" onClick={() => setShowText(!showText)}>{showText ? 'Hide text' : 'Share text'}</button>
      </div>
      {showText && <p className="leg selectable">{text}</p>}
      <p className="fine">Keep this phone awake. It sends the offers.</p>
    </div>
    <section className="stack small-gap">
      <h2>In the room · {people.length}</h2>
      {!people.length && <p className="muted">Waiting for classmates to join.</p>}
      <div className="people">
        {people.map(([id, p]) => {
          const busy = current.some(([, r]) => r.decision?.helper === id)
          const away = paused(room, id) || (p.schedule && p.schedule.starts <= now)
          return <span key={id}><i className={'dot ' + (p.schedule ? 'helper' : 'asker')} />
            {p.name} · {!p.schedule ? 'Asker' : busy ? 'Busy' : away ? 'Paused' : 'Helper'}</span>
        })}
      </div>
      {join && <button className="plain" onClick={join}>Join as a student</button>}
    </section>
    <section className="stack small-gap">
      <h2>Open requests and matches</h2>
      {!current.length && <p className="muted">No walks in progress.</p>}
      {current.map(([key, r]) => {
        const d = r.decision
        const other = room.people?.[d?.helper ?? '']?.name
        return <div className="leg" key={key}>
          <strong>{room.people?.[r.asker]?.name} · {d?.phase === 'walking' ? `Matched with ${other}` : other ? `Asking ${other}` : d?.phase === 'waiting' ? 'Waiting' : 'Checking'}</strong>
          <p>{room.places[r.from]} → {room.places[r.to]} by {time(r.deadline)}{r.stepFree && ' · No stairs'}</p>
        </div>
      })}
    </section>
    <section className="stack">
      <h2>Trial log</h2>
      <div className="totals">
        {Object.entries({ Asked: walks.length, Matched: matched, Arrived: arrived, Declined: passed }).map(([k, n]) =>
          <div key={k}><strong>{n}</strong>{k}</div>)}
      </div>
      {walks.map(([key, r]) => {
        const d = r.decision
        const taps = confirmations(r)
        const count = Object.values(r.answers ?? {}).filter(a => a.use || a.comment).length
        const state = d?.phase === 'unfilled' ? 'No match' : d?.phase === 'cancelled' ? 'Cancelled'
          : completed(r) ? 'Arrived' : d?.phase === 'walking' ? 'Matched' : d?.phase === 'waiting' ? 'Waiting' : 'Open'
        return <div key={key}>
          <div className="spread"><strong>{time(r.postedAt)} → {time(r.deadline)}</strong><span>{state}</span></div>
          <p className="fine">{Object.keys(d?.checked ?? {}).length} checked · {declined(d)} declined · {count} responses</p>
          {(taps.askerHere || taps.helperHere) && <div className="fine">
            <p>Here · Asker {taps.askerHere ? time(taps.askerHere) : '—'} · Helper {taps.helperHere ? time(taps.helperHere) : '—'}</p>
            <p>Arrival · Asker {taps.askerArrived ? time(taps.askerArrived) : '—'} · Helper {taps.helperArrived ? time(taps.helperArrived) : '—'}</p>
          </div>}
        </div>
      })}
      <p className="fine">CSV with names removed. Times are minutes since the room opened. Only comments approved for the report are included.</p>
      <button className="primary" onClick={() => download(room)}>Download CSV</button>
    </section>
    {confirm ? <>
      <p role="alert">Delete the room and its log for everyone? Download the CSV first if you need it.</p>
      <button className="plain danger" onClick={close}>Delete room</button>
      <button className="quiet" onClick={() => setConfirm(false)}>Keep room open</button>
    </> : <button className="quiet danger" onClick={() => setConfirm(true)}>Close room</button>}
  </div>
}
