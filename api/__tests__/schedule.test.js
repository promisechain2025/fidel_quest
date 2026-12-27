/* Schedule maths: weekly recurrence that keeps its wall-clock time across
   daylight-saving changes, the Join window, and meeting-link validation. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nextOccurrence, nextAcross, joinWindow, cleanMeeting, isTimeZone, zonedToUtc, zonedParts } from '../schedule.js'

const at = (s) => Date.parse(s)
const iso = (occ) => occ && [new Date(occ.startsAt).toISOString(), new Date(occ.endsAt).toISOString()]
// Saturdays 11:00-12:00 in Chicago; first meeting 9 Jan 2027 (CST, UTC-6).
const weekly = { startsAt: '2027-01-09T17:00:00Z', endsAt: '2027-01-09T18:00:00Z', timeZone: 'America/Chicago', recurrence: { freq: 'weekly', byWeekday: [6], until: '2027-05-29' } }

test('weekly class: first meeting, a running meeting, then the next week', () => {
  assert.deepEqual(iso(nextOccurrence(weekly, at('2027-01-01T00:00:00Z'))), ['2027-01-09T17:00:00.000Z', '2027-01-09T18:00:00.000Z'])
  assert.deepEqual(iso(nextOccurrence(weekly, at('2027-01-09T17:30:00Z'))), ['2027-01-09T17:00:00.000Z', '2027-01-09T18:00:00.000Z'])
  assert.deepEqual(iso(nextOccurrence(weekly, at('2027-01-09T18:00:00Z'))), ['2027-01-16T17:00:00.000Z', '2027-01-16T18:00:00.000Z'])
})

test('weekly class keeps 11:00 local across the March and November clock changes', () => {
  // US clocks go forward on 14 March 2027: 11:00 CDT is 16:00 UTC.
  assert.equal(iso(nextOccurrence(weekly, at('2027-03-10T00:00:00Z')))[0], '2027-03-13T17:00:00.000Z')
  assert.equal(iso(nextOccurrence(weekly, at('2027-03-15T00:00:00Z')))[0], '2027-03-20T16:00:00.000Z')
  const autumn = { ...weekly, recurrence: { freq: 'weekly', byWeekday: [6] } }
  assert.equal(iso(nextOccurrence(autumn, at('2027-11-02T00:00:00Z')))[0], '2027-11-06T16:00:00.000Z')
  assert.equal(iso(nextOccurrence(autumn, at('2027-11-08T00:00:00Z')))[0], '2027-11-13T17:00:00.000Z')
})

test('until is inclusive in the class zone, then the series ends', () => {
  assert.equal(iso(nextOccurrence(weekly, at('2027-05-29T15:00:00Z')))[0], '2027-05-29T16:00:00.000Z')
  assert.equal(nextOccurrence(weekly, at('2027-05-29T17:00:00Z')), null)
  assert.equal(nextOccurrence(weekly, at('2027-06-05T00:00:00Z')), null)
})

test('several weekdays, and a class that runs past midnight', () => {
  const twice = { startsAt: '2027-01-05T23:30:00Z', endsAt: '2027-01-06T00:30:00Z', timeZone: 'Europe/Stockholm', recurrence: { freq: 'weekly', byWeekday: [3, 0] } }
  // 00:30-01:30 Stockholm on Wednesdays and Sundays.
  assert.equal(iso(nextOccurrence(twice, at('2027-01-06T00:10:00Z')))[0], '2027-01-05T23:30:00.000Z') // still running
  assert.equal(iso(nextOccurrence(twice, at('2027-01-06T01:00:00Z')))[0], '2027-01-09T23:30:00.000Z') // Sunday local
})

test('one-off session and malformed sessions', () => {
  const once = { startsAt: '2027-02-01T10:00:00Z', endsAt: '2027-02-01T11:00:00Z', timeZone: 'UTC', recurrence: null }
  assert.deepEqual(iso(nextOccurrence(once, at('2027-02-01T10:59:00Z'))), ['2027-02-01T10:00:00.000Z', '2027-02-01T11:00:00.000Z'])
  assert.equal(nextOccurrence(once, at('2027-02-01T11:00:00Z')), null)
  assert.equal(nextOccurrence({ startsAt: 'x', endsAt: 'y' }, 0), null)
  assert.equal(nextOccurrence({ ...once, endsAt: once.startsAt }, 0), null)
})

test('nextAcross picks the soonest session', () => {
  const later = { ...weekly, id: 'b' }
  const sooner = { id: 'a', startsAt: '2027-01-07T10:00:00Z', endsAt: '2027-01-07T11:00:00Z', timeZone: 'UTC', recurrence: null }
  assert.equal(nextAcross([later, sooner], at('2027-01-01T00:00:00Z')).session.id, 'a')
  assert.equal(nextAcross([later, sooner], at('2027-01-08T00:00:00Z')).session.id, 'b')
  assert.equal(nextAcross([], 0), null)
})

test('join window opens before the start and closes at the end', () => {
  const occ = { startsAt: at('2027-01-09T17:00:00Z'), endsAt: at('2027-01-09T18:00:00Z') }
  assert.deepEqual(joinWindow(occ), { opensAt: at('2027-01-09T16:50:00Z'), closesAt: at('2027-01-09T18:00:00Z') })
  assert.deepEqual(joinWindow(occ, { opensMinutesBefore: 0, closesAtEnd: false }), { opensAt: occ.startsAt, closesAt: at('2027-01-09T18:15:00Z') })
})

test('zone helpers', () => {
  assert.equal(isTimeZone('America/Chicago'), true)
  for (const bad of ['Mars/Olympus', '', null, 42, 'x'.repeat(80)]) assert.equal(isTimeZone(bad), false)
  assert.equal(new Date(zonedToUtc({ y: 2027, m: 7, d: 4, h: 9, mi: 30 }, 'Europe/Rome')).toISOString(), '2027-07-04T07:30:00.000Z')
  assert.deepEqual(zonedParts(at('2027-01-09T17:00:00Z'), 'America/Chicago'), { y: 2027, m: 1, d: 9, h: 11, mi: 0, s: 0 })
})

test('meeting links: https, allow-listed host, provider matches', () => {
  const hosts = ['zoom.us', 'meet.google.com']
  assert.deepEqual(cleanMeeting({ provider: 'meet', joinUrl: ' https://meet.google.com/abc-defg-hij ' }, hosts), { provider: 'meet', joinUrl: 'https://meet.google.com/abc-defg-hij' })
  assert.equal(cleanMeeting({ provider: 'zoom', joinUrl: 'https://us02web.zoom.us/j/123?pwd=x' }, hosts).provider, 'zoom')
  assert.equal(cleanMeeting({ provider: 'other', joinUrl: 'https://zoom.us/j/1' }, hosts).provider, 'other')
  const bad = [
    { provider: 'meet', joinUrl: 'http://meet.google.com/abc' }, // not https
    { provider: 'zoom', joinUrl: 'https://evilzoom.us/j/1' }, // look-alike host
    { provider: 'zoom', joinUrl: 'https://zoom.us.evil.example/j/1' },
    { provider: 'meet', joinUrl: 'https://zoom.us/j/1' }, // provider mismatch
    { provider: 'other', joinUrl: 'https://example.com/room' }, // not allow-listed
    { provider: 'zoom', joinUrl: 'https://user:pw@zoom.us/j/1' },
    { provider: 'zoom', joinUrl: 'javascript:alert(1)' },
    { provider: 'zoom', joinUrl: 'not a url' },
    { provider: 'zoom', joinUrl: `https://zoom.us/${'a'.repeat(600)}` },
    { provider: 'teams', joinUrl: 'https://zoom.us/j/1' },
    { provider: 'zoom', joinUrl: 42 },
  ]
  for (const b of bad) assert.ok(cleanMeeting(b, hosts).error, JSON.stringify(b))
  // Removing a host from the allow-list closes it for every provider.
  assert.ok(cleanMeeting({ provider: 'zoom', joinUrl: 'https://zoom.us/j/1' }, ['meet.google.com']).error)
})

test('a weekly class whose first start has seconds in it still meets on its first day', () => {
  const first = Date.parse('2027-01-09T17:00:01.791Z')
  const session = { startsAt: new Date(first).toISOString(), endsAt: new Date(first + 3600000).toISOString(), timeZone: 'America/Chicago', recurrence: { freq: 'weekly', byWeekday: [6] } }
  const occ = nextOccurrence(session, first - 5 * 60000)
  assert.equal(new Date(occ.startsAt).toISOString(), '2027-01-09T17:00:00.000Z')
  // and it is not pushed a week out once class is under way
  assert.equal(new Date(nextOccurrence(session, first + 10 * 60000).startsAt).toISOString(), '2027-01-09T17:00:00.000Z')
  assert.equal(new Date(nextOccurrence(session, first + 3600000).startsAt).toISOString(), '2027-01-16T17:00:00.000Z')
})
