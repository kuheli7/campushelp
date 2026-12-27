import { useMemo, useState } from 'react'
import { placeById } from '../engine/campus'
import { clock } from '../engine/parse'
import { makePuzzle, PUZZLE_SEEDS, score } from '../engine/puzzle'

const NUMBER = ['nobody', 'one', 'two', 'three', 'four', 'all five']

/** Match five students by hand, then see what the engine does with the same five. */
export function Challenge() {
  const [round, setRound] = useState(0)
  const puzzle = useMemo(() => makePuzzle(PUZZLE_SEEDS[round % PUZZLE_SEEDS.length])!, [round])
  const [plan, setPlan] = useState<number[]>(() => puzzle.rows.map(() => -1))
  const [checked, setChecked] = useState(false)
  const mine = score(puzzle, plan)
  const best = score(puzzle, puzzle.best)
  const won = mine.helped === best.helped && mine.extra === best.extra

  const pick = (row: number, id: number) => setPlan((old) => old.map((x, i) => (i === row ? (x === id ? -1 : id) : x === id ? -1 : x)))
  const next = () => {
    const r = round + 1
    setRound(r)
    setPlan(makePuzzle(PUZZLE_SEEDS[r % PUZZLE_SEEDS.length])!.rows.map(() => -1))
    setChecked(false)
  }
  const stuck = puzzle.rows.some((r, i) => plan[i] < 0 && r.choices.every((c) => plan.includes(c.helperId)))

  return (
    <section className="challenge">
      <h2>Can you match them better?</h2>
      <p className="muted">It’s {clock(puzzle.now)} on a simulated day and five students need someone. Give each of them a volunteer. Each volunteer can only go once.</p>
      <ol>
        {puzzle.rows.map((r, i) => {
          const engine = puzzle.best[i]
          return (
            <li key={r.name}>
              <p><strong>{r.name}</strong> <span>{placeById[r.from].name} to {placeById[r.to].name} by {clock(r.by)}</span></p>
              <div className="picks" role="group" aria-label={`Volunteers who can help ${r.name}`}>
                {r.choices.map((c) => {
                  const elsewhere = plan[i] !== c.helperId && plan.includes(c.helperId)
                  return (
                    <button key={c.helperId} aria-pressed={plan[i] === c.helperId} disabled={checked} className={`${elsewhere ? 'is-busy' : ''} ${checked && engine === c.helperId ? 'is-best' : ''}`} onClick={() => pick(i, c.helperId)}>
                      {puzzle.names[c.helperId]} <span>{c.extra} min{checked && engine === c.helperId && <span className="sr">, CampusHelp’s choice</span>}</span>
                    </button>
                  )
                })}
              </div>
            </li>
          )
        })}
      </ol>
      {!checked ? (
        <div className="verdict">
          <p role="status">{mine.helped} of 5 matched, {mine.extra} extra minutes of walking.{stuck && ' Someone has nobody left. You may need to move a volunteer.'}</p>
          <button className="primary" disabled={!mine.helped} onClick={() => setChecked(true)}>Compare with CampusHelp</button>
        </div>
      ) : (
        <div className="verdict">
          <p role="status"><strong>{won ? 'You found the best answer.' : mine.helped < best.helped ? `You helped ${NUMBER[mine.helped]}. CampusHelp helps ${NUMBER[best.helped]}.` : `You both helped ${NUMBER[best.helped]}, but CampusHelp saves ${mine.extra - best.extra} minutes of walking.`}</strong> {won ? `Helping ${NUMBER[best.helped]} with ${best.extra} extra minutes is as good as it gets.` : `Its choices are outlined in yellow: ${best.extra} extra minutes in total.`} It solves every open request together like this, every simulated minute.</p>
          <div className="row"><button className="primary" onClick={next}>Try another five</button>{!won && <button className="plain" onClick={() => setChecked(false)}>Change my picks</button>}</div>
        </div>
      )}
    </section>
  )
}
