import { MINUTE, minutes } from './match'
import { confirmations, declined, requests, type Answer, type Room } from './room'

function duration(end: number | undefined, start: number) {
  return end === undefined ? '' : +((end - start) / MINUTE).toFixed(2)
}

function cell(value: string | number) {
  const text = String(value)
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}

export function csv(room: Room) {
  const header = [
    'posted_min', 'deadline_min', 'step_free', 'helpers_checked', 'offers_declined',
    'matched', 'matched_min', 'minutes_to_match', 'minutes_to_meeting',
    'asker_here_min', 'helper_here_min', 'asker_arrived_min', 'helper_arrived_min',
    'arrived', 'minutes_early', 'estimated_walk_min', 'actual_walk_min',
    'asker_use', 'asker_comment', 'helper_use', 'helper_comment',
  ]
  const sinceOpen = (t?: number) => duration(t, room.createdAt)
  function comment(answer?: Answer) {
    if (answer?.share !== true || !answer.comment) return ''
    let value = answer.comment.trim()
    for (const p of Object.values(room.people ?? {})) {
      const name = p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      value = value.replace(new RegExp(`(?<![\\p{L}\\p{M}])${name}(?![\\p{L}\\p{M}])`, 'giu'), '[name]')
    }
    // Keep free text as text when opened in a spreadsheet.
    return /^[=+@-]/.test(value) ? "'" + value : value
  }
  const rows = requests(room).map(([, r]) => {
    const d = r.decision
    const a = r.answers
    const taps = confirmations(r)
    const arrival = d?.phase === 'arrived' ? taps.arrivedAt : undefined
    const estimate = minutes(room.routes, r.from, r.to, r.stepFree)
    return [
      sinceOpen(r.postedAt), sinceOpen(r.deadline), r.stepFree ? 'yes' : 'no',
      Object.keys(d?.checked ?? {}).length, declined(d), d?.matchedAt ? 'yes' : 'no',
      sinceOpen(d?.matchedAt), duration(d?.matchedAt, r.postedAt), duration(taps.metAt, r.postedAt),
      sinceOpen(taps.askerHere), sinceOpen(taps.helperHere), sinceOpen(taps.askerArrived), sinceOpen(taps.helperArrived),
      arrival ? 'yes' : 'no', arrival ? duration(r.deadline, arrival) : '',
      Number.isFinite(estimate) ? estimate : '', arrival && taps.metAt ? duration(arrival, taps.metAt) : '',
      a?.asker?.use ?? '', comment(a?.asker), a?.helper?.use ?? '', comment(a?.helper),
    ]
  })
  return [header, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
