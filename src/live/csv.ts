import { MINUTE } from './match'
import { declined, requests, type Room } from './room'

function duration(end: number | undefined, start: number) {
  return end === undefined ? '' : +((end - start) / MINUTE).toFixed(2)
}

function cell(value: string | number) {
  const text = String(value)
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}

export function csv(room: Room) {
  const header = [
    'posted_utc', 'deadline_utc', 'step_free', 'helpers_checked', 'offers_declined',
    'matched', 'minutes_to_match', 'minutes_to_meeting', 'arrived', 'minutes_early',
    'asker_use', 'asker_comment', 'helper_use', 'helper_comment',
  ]
  function comment(input = '') {
    let value = input.trim()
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
    return [
      new Date(r.postedAt).toISOString(), new Date(r.deadline).toISOString(), r.stepFree ? 'yes' : 'no',
      Object.keys(d?.checked ?? {}).length, declined(d), d?.matchedAt ? 'yes' : 'no',
      duration(d?.matchedAt, r.postedAt), duration(d?.metAt, r.postedAt),
      d?.arrivedAt ? 'yes' : 'no', d?.arrivedAt ? duration(r.deadline, d.arrivedAt) : '',
      a?.asker?.use ?? '', comment(a?.asker?.comment), a?.helper?.use ?? '', comment(a?.helper?.comment),
    ]
  })
  return [header, ...rows].map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
}
