import { describe, expect, it } from 'vitest'
import { fit, impossible, MINUTE, rank, type Routes } from './match'

const now = Date.UTC(2026, 5, 1, 10)
const after = (n: number) => now + n * MINUTE
const routes: Routes = {
  s0s1: { walk: 6, stepFree: 9 }, s0s2: { walk: 3 }, s1s2: { walk: 5 },
  s0s3: { walk: 8 }, s1s3: { walk: 4 }, s2s3: { walk: 9 },
}
const trip = { from: 's0', to: 's1', stepFree: false, deadline: after(12) }
const helper = { here: 's2', next: 's3', starts: after(13) }

describe('timetable and extra walking', () => {
  it('includes the approach and onward leg and subtracts the direct route', () => {
    expect(fit(routes, trip, 'p0', helper, now)).toEqual({ helper: 'p0', meetAt: after(3), extra: 4 })
  })
  it('allows exactly three minutes to spare and arrival exactly at class', () => {
    expect(fit(routes, trip, 'p0', helper, now)).not.toBeNull()
    expect(fit(routes, { ...trip, deadline: after(12) - 1 }, 'p0', helper, now)).toBeNull()
    expect(fit(routes, trip, 'p0', { ...helper, starts: after(13) - 1 }, now)).toBeNull()
  })
  it('uses step-free minutes together and falls back to regular minutes', () => {
    const free = { ...trip, stepFree: true }
    expect(fit(routes, free, 'p0', helper, now)).toBeNull()
    expect(fit(routes, { ...free, deadline: after(15) }, 'p0', { ...helper, starts: after(16) }, now)?.extra).toBe(7)
    expect(fit({ ...routes, s0s1: { walk: 6 } }, free, 'p0', helper, now)?.extra).toBe(4)
  })
  it('ranks by detour then meeting time, leaving out helpers who would miss class', () => {
    const choices = rank(routes, trip, {
      slow: helper, fast: { ...helper, here: 's0', next: 's2' },
      direct: { ...helper, here: 's0', next: 's1' },
      longer: { ...helper, here: 's0', next: 's0' },
      late: { ...helper, starts: after(12) },
    }, now)
    expect(choices.map(c => c.helper)).toEqual(['direct', 'slow', 'fast', 'longer'])
    const tied = rank({ ...routes, s0s3: { walk: 6 } }, trip, { slow: helper, fast: { ...helper, here: 's0' } }, now)
    expect(tied.map(c => [c.helper, c.extra])).toEqual([['fast', 4], ['slow', 4]])
  })
  it('rejects past, identical, missing and too close trips before posting', () => {
    expect(impossible(routes, { ...trip, deadline: now }, now)).toMatch(/passed/)
    expect(impossible(routes, { ...trip, to: 's0' }, now)).toMatch(/different/)
    expect(impossible({}, trip, now)).toMatch(/no walking/)
    expect(impossible(routes, { ...trip, deadline: after(9) - 1 }, now)).toMatch(/too soon/)
    expect(impossible(routes, { ...trip, deadline: after(9) }, now)).toBeNull()
    expect(impossible(routes, { ...trip, stepFree: true, deadline: after(11) }, now)).toMatch(/too soon/)
  })
})
