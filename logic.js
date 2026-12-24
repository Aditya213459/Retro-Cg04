export function clock(minutes) {
  return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
}
export function ist(now = new Date()) {
  const local = new Date(+now + 19800000)
  return {
    date: local.toISOString().slice(0, 10),
    day: local.getUTCDay(),
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
  }
}
export function opened(hours, now = new Date()) {
  if (!hours) return null
  const { day, minutes } = ist(now),
    h = hours[day]
  return !!h && minutes >= h[0] && minutes < h[1]
}
export function slots(date, hours, now = new Date()) {
  const today = ist(now)
  if (!date || date < today.date || !hours) return []
  const result = []
  for (let m = hours[0]; m < hours[1]; m += 30)
    if (date > today.date || m > today.minutes) result.push(clock(m))
  return result
}
export function wa(number, message) {
  const n = String(number || '').replace(/[\s+()-]/g, '')
  return /^[1-9]\d{7,14}$/.test(n) ? 'https://wa.me/' + n + '?text=' + encodeURIComponent(message) : null
}
export function estimate(count, low, high) {
  if (!(count > 0 && low > 0)) return ''
  const money = (n) => '₹' + (count * n).toLocaleString('en-IN')
  return money(low) + (high > low ? ' – ' + money(high) : '+')
}
export function calendar(date, time, name, address) {
  const stamp = (d) => d.toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z'
  const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, '\\$&')
  const fold = (s) => {
    let line = '',
      out = ''
    for (const ch of s) {
      if (new TextEncoder().encode(line + ch).length > 74) {
        out += line + '\r\n '
        line = ''
      }
      line += ch
    }
    return out + line
  }
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RESTRO GC04//Table Request//EN',
    'BEGIN:VEVENT',
    'UID:' + Date.now() + '-table@restro-gc04.local',
    'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + stamp(new Date(date + 'T' + time + ':00+05:30')),
    'SUMMARY:' + esc(name),
    'LOCATION:' + esc(address),
    'STATUS:TENTATIVE',
    'TRANSP:TRANSPARENT',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')
}
