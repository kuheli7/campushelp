import { useState, type FormEvent } from 'react'
import { TOPICS, topicById } from '../engine/topics'
import { useNotes, type Note } from './shelf'

export function Notes({ query, setQuery, onAsk }: { query: string; setQuery: (q: string) => void; onAsk: () => void }) {
  const shelf = useNotes()
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const found = shelf.search(query)

  if (adding) return <AddNote onBack={() => setAdding(false)} onAdd={(n) => { shelf.add(n); setAdding(false); setQuery('') }} />
  return (
    <div className="stack">
      <div className="titlebar"><h1>Notes from seniors</h1><p className="credits">{shelf.credits} pretend credits</p></div>
      <label>Search by topic, in your own words<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Try “base case” or “3NF”" /></label>
      <button className="plain" onClick={() => setAdding(true)}>Share your own notes</button>
      {found.length === 0 && (
        <div className="card"><h2>No notes on this yet</h2><p>A senior can explain it in person instead.</p><button className="primary" onClick={onAsk}>Ask someone</button></div>
      )}
      <ul className="shelf">
        {found.map((n) => {
          const readable = shelf.canRead(n)
          const expanded = open === n.id
          return (
            <li key={n.id}>
              <button className="note-head" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : n.id)}>
                <strong>{n.title}</strong>
                <span>{topicById[n.topicId].name}, by {n.author}</span>
                <em>{n.mine ? 'Yours' : n.price === 0 ? 'Free' : readable ? 'Bought' : `${n.price} credits`}</em>
              </button>
              {expanded && (
                <div className="note-body">
                  {readable ? <p>{n.body}</p> : <p>{n.body.split('\n')[0]}</p>}
                  <div className="row">
                    {!readable && <button className="primary" disabled={shelf.credits < n.price} onClick={() => shelf.buy(n)}>{shelf.credits < n.price ? 'Not enough credits' : `Read it all for ${n.price} credits`}</button>}
                    {n.mine
                      ? <button className="plain" onClick={() => shelf.remove(n)}>Remove</button>
                      : <button className="plain" onClick={() => shelf.report(n)}>Report as copied</button>}
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function AddNote({ onAdd, onBack }: { onAdd: (n: Omit<Note, 'id' | 'author' | 'mine'>) => void; onBack: () => void }) {
  const [title, setTitle] = useState('')
  const [topicId, setTopic] = useState(TOPICS[0].id)
  const [price, setPrice] = useState(0)
  const [body, setBody] = useState('')
  const [own, setOwn] = useState(false)
  const [error, setError] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !body.trim()) return setError('Add a title and the notes.')
    if (!own) return setError('You can only share notes you wrote yourself.')
    onAdd({ title: title.trim(), topicId, price, body: body.trim() })
  }
  return (
    <form className="stack ask" onSubmit={submit}>
      <h1>Share your notes</h1>
      <label>Title<input value={title} maxLength={60} onChange={(e) => setTitle(e.target.value)} /></label>
      <label>Topic<select value={topicId} onChange={(e) => setTopic(e.target.value)}>{TOPICS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label>Price<select value={price} onChange={(e) => setPrice(Number(e.target.value))}><option value={0}>Free, I’m donating them</option><option value={5}>5 credits</option><option value={10}>10 credits</option><option value={15}>15 credits</option></select></label>
      <label>Notes<textarea rows={7} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} /></label>
      <label className="check"><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} />I wrote these myself. They are not a teacher’s slides or a scanned book.</label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row"><button className="primary">Share notes</button><button type="button" className="plain" onClick={onBack}>Back</button></div>
    </form>
  )
}
