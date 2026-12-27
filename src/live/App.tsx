import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Board } from './Board'
import { Join, Privacy, Setup } from './Forms'
import { Participant } from './Participant'
import { CODE, LIFETIME, matchingPaused, organiserChanges, randomId, type Room } from './room'
import { link, recall, remember, time, type Actions, type Run, type Seat } from './session'
import { FirebaseTransport, LocalTransport, type Transport } from './transport'

const params = new URLSearchParams(location.search)
const local = params.get('local') === '1'
const initial = params.get('room')?.toUpperCase() ?? ''
const databaseURL = import.meta.env.VITE_LIVE_DB_URL?.trim()

function Shell({ children, hero = false }: { children: ReactNode; hero?: boolean }) {
  return <main>
    <header>
      <span className="brand"><i aria-hidden="true" />CampusHelp</span>
      <span className="mode">{local ? 'This computer only' : 'Try it with friends'}</span>
    </header>
    {hero && <div className="campus" aria-hidden="true" />}
    <div className="sheet">
      {children}
      {hero && <Privacy />}
    </div>
  </main>
}

function Fallback() {
  return <div className="stack">
    <h1>Try it with friends</h1>
    <p>Ask a classmate to walk with you and carry your bag. We’ll check that they can still get to class.</p>
    {databaseURL
      ? <p className="notice">Couldn’t connect to live rooms. Check your connection and try again.</p>
      : <p>This page connects real phones once a room database is set up. You can try it now in two windows on this computer.</p>}
    <a className="primary" href={link(true)}>Try it in two windows on this computer</a>
    <p className="fine">Both windows need to be in the same browser.</p>
  </div>
}

function Lobby({ db, run, open }: Pick<Actions, 'db' | 'run'> & { open: (code: string, owner?: string) => void }) {
  const [create, setCreate] = useState(false)
  const [code, setCode] = useState('')
  const [missing, setMissing] = useState(false)
  if (create) return <div className="stack">
    <Setup db={db} run={run} open={open} />
    <button className="quiet" onClick={() => setCreate(false)}>Back to join</button>
  </div>
  return <div className="stack">
    <h1>Try it with friends</h1>
    <p>Walk to class together. Ask for a hand with your bag or help someone on your way.</p>
    {local && <p className="notice">Use two windows in this browser. Other phones can’t join this room.</p>}
    <form className="stack" onSubmit={e => {
      e.preventDefault()
      run(async () => {
        const room = await db.read(code)
        if (!room) setMissing(true)
        else open(code)
      })
    }}>
      <label>Room code<input autoComplete="off" autoCapitalize="characters" placeholder="ABCD" maxLength={4}
        value={code} onChange={e => { setCode(e.target.value.trim().toUpperCase()); setMissing(false) }} /></label>
      {missing && <p className="error" role="alert">No room with that code. Check with the organiser.</p>}
      {code.length === 4 && !CODE.test(code) && <p className="error">Use four letters. Leave out I and O.</p>}
      <button className="primary" disabled={!CODE.test(code)}>Join a room</button>
    </form>
    <div className="divider">or</div>
    <button className="plain" onClick={() => setCreate(true)}>Create a room</button>
  </div>
}

function RoomView({ db, code, run }: Actions) {
  const [room, setRoom] = useState<Room | null>()
  const [seat, setSeat] = useState(() => recall(local, code))
  const [joining, setJoining] = useState(false)
  const [now, setNow] = useState(Date.now)
  const [offline, setOffline] = useState(false)
  const [failed, setFailed] = useState(false)
  const pending = useRef(false)
  const closing = useRef(false)
  const owner = !!seat.owner && room?.owner === seat.owner
  const person = seat.person && seat.createdAt === room?.createdAt && room?.people?.[seat.person] ? seat.person : undefined
  const expires = room ? room.createdAt + LIFETIME : Infinity

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000)
    const stop = db.watch(code, data => {
      setNow(Date.now())
      setRoom(data)
      setOffline(false)
      setFailed(false)
      if (!data) remember(local, code, {})
    }, () => setOffline(true))
    return () => { clearInterval(interval); stop() }
  }, [code, db])

  useEffect(() => {
    if (!room || offline || pending.current || closing.current) return
    // Allow the DELETE to reach Firebase before rules shut off all client writes.
    if (now >= expires - (local ? 0 : 5000)) {
      if (now >= expires && !local) return
      closing.current = true
      void db.remove(code).catch(() => { closing.current = false })
      return
    }
    if (!owner) return
    const changes = organiserChanges(room, now)
    if (!Object.keys(changes).length) return
    pending.current = true
    void db.patch(code, changes)
      .then(() => setFailed(false), () => setFailed(true))
      .finally(() => { pending.current = false })
  }, [code, db, expires, now, offline, owner, room])

  function enter(id: string) {
    const next: Seat = { ...seat, createdAt: room!.createdAt, person: id }
    remember(local, code, next)
    setSeat(next)
    setJoining(false)
  }
  if (now >= expires || room === null) return <div className="stack">
    <h1>This room has closed</h1>
    <a className="plain" href={link(local)}>Back to rooms</a>
    <Privacy />
  </div>
  if (!room) return offline ? <><Fallback /><Privacy /></> : <p role="status">Opening room {code}…</p>
  const showJoin = !person && (!owner || joining)
  return <div className="stack">
    <div className="spread fine">
      <strong>{person ? room.people![person].name + ' · ' + code : owner && !joining ? 'Room board' : 'Room ' + code}</strong>
      <span>Locks at {time(expires)}</span>
    </div>
    {(offline || failed) && <p role="alert" className="notice">Connection interrupted. Trying again…</p>}
    {matchingPaused(room, now) && <p role="alert" className="notice">Matching is paused: the organiser's phone is offline.</p>}
    <fieldset disabled={offline} className="stack">
      {person && <Participant room={room} id={person} now={now} change={changes => run(() => db.patch(code, changes))} />}
      {showJoin && <Join db={db} code={code} run={run} room={room} enter={enter} />}
      {!owner && !person && <a className="quiet" href={link(local)}>Back to rooms</a>}
      {owner && joining && <button className="quiet" onClick={() => setJoining(false)}>Back to board</button>}
      {owner && !joining && <>
        {person && <div className="divider">Room board</div>}
        <Board room={room} code={code} local={local} now={now}
          join={person ? undefined : () => setJoining(true)}
          close={() => run(() => db.remove(code))} />
      </>}
    </fieldset>
    {!showJoin && <Privacy />}
  </div>
}

export function App() {
  const [db, setDb] = useState<Transport | null | undefined>(() => local ? new LocalTransport() : databaseURL ? undefined : null)
  const [code, setCode] = useState(CODE.test(initial) ? initial : '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (db instanceof LocalTransport) return () => db.close()
    if (db !== undefined) return
    async function connect() {
      try {
        const firebase = new FirebaseTransport(databaseURL)
        await firebase.read(CODE.test(initial) ? initial : randomId(4))
        setDb(firebase)
      } catch {
        setDb(null)
      }
    }
    void connect()
  }, [db])

  const run: Run = async action => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Please try again.')
    } finally {
      setBusy(false)
    }
  }
  function open(key: string, owner?: string) {
    if (owner) remember(local, key, { owner })
    history.replaceState(null, '', link(local, key))
    setCode(key)
    window.scrollTo(0, 0)
  }
  return <Shell hero={!code || !db}>
    {db === undefined ? <p role="status">Checking for live rooms…</p> : !db ? <Fallback /> :
      <fieldset disabled={busy} aria-busy={busy} className="stack">
        {code ? <RoomView code={code} db={db} run={run} /> : <Lobby db={db} run={run} open={open} />}
      </fieldset>}
    {error && <div role="alert" className="error problem">{error}
      {!local && <a className="quiet" href={link(true)}>Try it in two windows on this computer</a>}
    </div>}
  </Shell>
}
