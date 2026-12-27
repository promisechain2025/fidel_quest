/* Ethiopian calendar for the parent pages. The website imports nothing from
   the app's src/, so this is a small copy of src/platform/ethioCalendar.js;
   src/platform/websiteParent.test.js checks the two agree day by day.
   House rule: dates show the Ethiopian date first, with a small Gregorian
   label next to it. */
const ETHIO_MONTHS = ['Meskerem', 'Tikimt', 'Hidar', 'Tahsas', 'Tir', 'Yekatit', 'Megabit', 'Miyazya', 'Ginbot', 'Sene', 'Hamle', 'Nehase', 'Pagume']
const ETHIOPIC_ERA = 1723856

function gregorianToJdn(y, m, d) {
  const a = Math.floor((14 - m) / 12)
  const yy = y + 4800 - a
  const mm = m + 12 * a - 3
  return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045
}

/** 'YYYY-MM-DD' (Gregorian) -> {year, month 1-13, day}. */
export function toEthiopic(stamp) {
  const [y, m, d] = String(stamp).split('-').map(Number)
  const jdn = gregorianToJdn(y || 1970, m || 1, d || 1)
  const r = (((jdn - ETHIOPIC_ERA) % 1461) + 1461) % 1461
  const n = (r % 365) + 365 * Math.floor(r / 1460)
  return {
    year: 4 * Math.floor((jdn - ETHIOPIC_ERA) / 1461) + Math.floor(r / 365) - Math.floor(r / 1460),
    month: Math.floor(n / 30) + 1,
    day: (n % 30) + 1,
  }
}

/** 'Tir 1, 2019' */
export function ethiopicLabel(stamp) {
  const e = toEthiopic(stamp)
  return `${ETHIO_MONTHS[e.month - 1] || ETHIO_MONTHS[0]} ${e.day}, ${e.year}`
}

/** 'Jan 9, 2027' - the small label. */
export function gregorianLabel(stamp, locale = undefined) {
  const [y, m, d] = String(stamp).split('-').map(Number)
  if (!y || !m || !d) return String(stamp)
  try {
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  } catch {
    return String(stamp)
  }
}

/** The viewer's local calendar day of an instant, as 'YYYY-MM-DD'. */
export function localStamp(isoOrMs) {
  const d = new Date(isoOrMs)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 'Sat' for a 'YYYY-MM-DD' day. */
export const weekdayLabel = (stamp, locale = undefined) => new Date(`${stamp}T00:00:00Z`).toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' })

/** '10:00 AM' in the viewer's own time zone. */
export function clockLabel(isoOrMs, locale = undefined) {
  try { return new Date(isoOrMs).toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' }) } catch { return '' }
}
