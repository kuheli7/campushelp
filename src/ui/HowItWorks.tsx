import { useEffect, useRef, useState } from 'react'
import { STRATEGIES, type Score } from '../engine/bench'
import type { Strategy } from '../engine/world'
import { Challenge } from './Challenge'
import type { BenchUpdate } from './bench.worker'

const DAYS = 30
const REQUESTS = 60
const NAMES: Record<Strategy, string> = {
  askAround: 'Ask the nearest person',
  oneByOne: 'Closest available',
  greedy: 'Greedy (same cost)',
  together: 'CampusHelp',
}
const number = new Intl.NumberFormat('en-US')

function comparison({ together, greedy }: Record<Strategy, Score>) {
  const gap = together.filled - greedy.filled
  if (!gap) return 'CampusHelp and same-cost greedy filled the same number of requests.'
  const points = 100 * Math.abs(gap) / together.total
  const difference = `CampusHelp filled ${number.format(Math.abs(gap))} ${gap > 0 ? 'more' : 'fewer'} ${Math.abs(gap) === 1 ? 'request' : 'requests'} than same-cost greedy.`
  return points < 1 ? `${difference} Their fill rates were less than one percentage point apart.` : difference
}

const METRICS: { title: string; counts?: boolean; better: string; value: (s: Score) => number; show: (n: number) => string }[] = [
  { title: 'Requests filled', counts: true, better: 'higher is better', value: (s) => (100 * s.filled) / s.total, show: (n) => `${n.toFixed(1)}%` },
  { title: 'Extra walking per request', better: 'lower is better', value: (s) => s.detour / s.filled, show: (n) => `${n.toFixed(1)} min` },
  { title: 'Time to find someone', better: 'lower is better', value: (s) => s.wait / s.filled, show: (n) => `${n.toFixed(1)} min` },
]

export function HowItWorks() {
  const [share, setShare] = useState(0.1)
  const [result, setResult] = useState<BenchUpdate | null>(null)
  const [running, setRunning] = useState(false)
  const [failed, setFailed] = useState(false)
  const worker = useRef<Worker | null>(null)
  useEffect(() => () => worker.current?.terminate(), [])

  const run = (helperShare: number) => {
    worker.current?.terminate()
    setShare(helperShare)
    setResult(null)
    setFailed(false)
    setRunning(true)

    const stop = () => {
      worker.current?.terminate()
      worker.current = null
      setRunning(false)
    }
    const fail = () => {
      stop()
      setResult(null)
      setFailed(true)
    }
    try {
      const w = new Worker(new URL('./bench.worker.ts', import.meta.url), { type: 'module' })
      worker.current = w
      w.onmessage = (e: MessageEvent<BenchUpdate>) => {
        if (worker.current !== w) return
        setResult(e.data)
        if (e.data.day === e.data.days) stop()
      }
      w.onerror = w.onmessageerror = () => {
        if (worker.current === w) fail()
      }
      w.postMessage({ helperShare, days: DAYS, requests: REQUESTS })
    } catch {
      fail()
    }
  }

  return (
    <div className="stack">
      <h1>How matching works</h1>
      <h2>Ordinary step-free walks to class</h2>
      <p>At 10 volunteers in 100, all three methods that checked timetables up front filled more ordinary step-free walks than asking the nearest person. CampusHelp filled one more than greedy over {DAYS} simulated days.</p>
      <p>“Ask the nearest person” waits three minutes for each reply. That wait explains part of the gap alongside the timetable checks.</p>
      <label>Students who would walk with someone
        <select value={share} disabled={running} onChange={(e) => run(Number(e.target.value))}>
          <option value={0.05}>5 in 100</option><option value={0.1}>10 in 100</option><option value={0.2}>20 in 100</option>
        </select>
      </label>
      <p className="muted">This setting also scales how many students offer coaching. All four methods get the same students, timetables and {REQUESTS} requests each day.</p>
      <button className="primary" disabled={running} onClick={() => run(share)}>{running ? 'Running…' : result || failed ? 'Run again' : 'Run the comparison'}</button>
      {failed && <p className="error" role="alert">The comparison stopped. Please try again.</p>}
      {(running || result) && <p role="status">{result?.day ?? 0} of {DAYS} simulated days completed.</p>}
      {result && <section className="walk-results">
        <h2>Ordinary step-free walks filled</h2>
        <dl>{STRATEGIES.map(s => {
          const score = result.scores[s]
          return <div key={s}><dt>{NAMES[s]}</dt><dd>{score.walksFilled} / {score.walksTotal}</dd></div>
        })}</dl>
      </section>}
      {result && <h2>All requests, including priority walks and coaching</h2>}
      {result && !running && <p>{comparison(result.scores)}</p>}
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
                  <dd style={m.counts ? { gridTemplateColumns: '1fr auto' } : undefined}>
                    <i style={{ width: `${(100 * values[i]) / max}%`, gridColumn: m.counts ? '1 / -1' : undefined }} />
                    {m.counts && <span className="fine">{number.format(result.scores[s].filled)} of {number.format(result.scores[s].total)}</span>}
                    <b>{m.show(values[i])}</b>
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        )
      })}
      <Challenge />
      <section className="card">
        <h2>What this does and doesn’t show</h2>
        <p>Every student, timetable and request here is made up. The results compare matching methods. They don’t show that real students would use this.</p>
        <p>“Closest available” checks timetables and picks the nearest available helper for each request.</p>
        <p>Greedy and CampusHelp use the same checks and costs for walking and waiting. Greedy picks the lowest-cost helper for each request in turn. CampusHelp matches one open request per student together in each round.</p>
        <p>When many requests compete for a few volunteers, assigning everyone at once can save the only suitable helper for someone who has no other options. The five-student puzzles were picked to show those busy moments.</p>
      </section>
    </div>
  )
}
