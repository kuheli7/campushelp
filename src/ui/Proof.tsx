import { useEffect, useRef, useState } from 'react'
import { STRATEGIES, type Score } from '../engine/bench'
import type { Strategy } from '../engine/world'
import { Challenge } from './Challenge'
import type { BenchUpdate } from './bench.worker'

const DAYS = 30
const REQUESTS = 60
const NAMES: Record<Strategy, string> = { askAround: 'Ask the nearest person', oneByOne: 'One request at a time', together: 'CampusHelp' }
const METRICS: { title: string; better: string; value: (s: Score) => number; show: (n: number) => string }[] = [
  { title: 'Requests filled', better: 'higher is better', value: (s) => (100 * s.filled) / s.total, show: (n) => `${n.toFixed(1)}%` },
  { title: 'Extra walking per request', better: 'lower is better', value: (s) => s.detour / s.filled, show: (n) => `${n.toFixed(1)} min` },
  { title: 'Time to find someone', better: 'lower is better', value: (s) => s.wait / s.filled, show: (n) => `${n.toFixed(1)} min` },
]

export function Proof() {
  const [share, setShare] = useState(0.1)
  const [result, setResult] = useState<BenchUpdate | null>(null)
  const [running, setRunning] = useState(false)
  const worker = useRef<Worker | null>(null)
  useEffect(() => () => worker.current?.terminate(), [])

  const run = (helperShare: number) => {
    worker.current?.terminate()
    const w = new Worker(new URL('./bench.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    setShare(helperShare)
    setResult(null)
    setRunning(true)
    w.onmessage = (e: MessageEvent<BenchUpdate>) => {
      setResult(e.data)
      if (e.data.day === e.data.days) { setRunning(false); w.terminate() }
    }
    w.onerror = () => setRunning(false)
    w.postMessage({ helperShare, days: DAYS, requests: REQUESTS })
  }

  return (
    <div className="stack">
      <h1>Does the matching help?</h1>
      <Challenge />
      <h2>Now try it on whole days</h2>
      <p>We replay {DAYS} simulated days with {REQUESTS} requests each. All three methods get the same students, timetables and requests.</p>
      <label>Students who would walk with someone
        <select value={share} disabled={running} onChange={(e) => run(Number(e.target.value))}>
          <option value={0.05}>5 in 100</option><option value={0.1}>10 in 100</option><option value={0.2}>20 in 100</option>
        </select>
      </label>
      <button className="primary" disabled={running} onClick={() => run(share)}>{running ? `Day ${result?.day ?? 0} of ${DAYS}` : result ? 'Run again' : 'Run the comparison'}</button>
      {result && METRICS.map((m) => {
        const values = STRATEGIES.map((s) => m.value(result.scores[s]))
        const max = Math.max(...values, 0.001)
        return (
          <section className="metric" key={m.title}>
            <h2>{m.title}</h2><p className="fine">{m.better}</p>
            <dl>
              {STRATEGIES.map((s, i) => (
                <div key={s} className={s === 'together' ? 'ours' : ''}>
                  <dt>{NAMES[s]}</dt>
                  <dd><i style={{ width: `${(100 * values[i]) / max}%` }} /><b>{m.show(values[i])}</b></dd>
                </div>
              ))}
            </dl>
          </section>
        )
      })}
      <section className="card">
        <h2>What this does and doesn’t show</h2>
        <p>Every student, timetable and request here is made up. The results compare matching methods. They don’t show that real students would use this.</p>
        <p>Students who offer coaching are counted separately, so the number who can help with something is about twice the figure you choose.</p>
        <p>“Ask the nearest person” assumes each person takes 3 minutes to reply. “One request at a time” also checks timetables, so it fills about as many requests over a whole day. CampusHelp’s gains are less extra walking and a quicker match. The five-student puzzles are busy moments we picked on purpose, where the order you choose in matters most.</p>
      </section>
    </div>
  )
}
