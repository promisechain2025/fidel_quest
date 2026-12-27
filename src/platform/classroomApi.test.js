/* The class kid's data path: off unless the build has an API, the profile
   is joined and the server flag is on; shape-checked answers; the Join
   window on the server clock; offline fallback that never carries a link;
   and connecting a device with the parent's one-time code. */
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { academyConnected, disconnectAcademy, allowedMeetingHosts, classroomEnabled, fetchToday, joinState, cleanToday, safeJoinUrl, linkKidDevice, normalizeLinkCode, localStamp, CFG_KEY, TODAY_KEY, ACADEMY_KEY } from './classroomApi'
import { SYNC_KEY, loadSync } from './practiceSync'
import { loadPractice } from './practice'

const BASE = 'http://api.test'
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
const joined = () => localStorage.setItem(SYNC_KEY, JSON.stringify({ code: 'AB12CD', name: 'Demo Kid A', token: 'tok-1', pending: [], lastSyncAt: null }))
// A grown-up connected this profile to eGeez Academy with the parent's one-time code.
const connected = () => { joined(); localStorage.setItem('fq.academyLink.v1', JSON.stringify({ token: 'tok-1', previous: null })) }
const T0 = Date.parse('2027-01-09T16:40:00Z')
const answer = (extra = {}) => ({
  kid: { name: 'Demo Kid A', avatar: 'anbessa' }, class: { name: 'DEMO Saturday Beginners' },
  session: { id: 's1', title: 'Saturday fidel class', startsAt: '2027-01-09T17:00:00Z', endsAt: '2027-01-09T18:00:00Z', timeZone: 'America/Chicago' },
  meeting: { provider: 'meet', label: 'Google Meet', joinOpensAt: '2027-01-09T16:50:00Z', joinClosesAt: '2027-01-09T18:00:00Z', requiresGrownUp: true },
  serverNow: '2027-01-09T16:40:00Z', ...extra,
})

const HOSTS = ['zoom.us', 'meet.google.com']
const allowHosts = () => localStorage.setItem(CFG_KEY, JSON.stringify({ enabled: true, hosts: HOSTS, at: Date.now() }))

beforeEach(() => localStorage.clear())

describe('classroomEnabled', () => {
  it('is false with no request when the build has no API', async () => {
    const fetchImpl = vi.fn()
    expect(await classroomEnabled({ fetchImpl, base: '' })).toBe(false)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('reads the server flag, caches it for ten minutes, then asks again', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(200, { classroomEnabled: true }))
    expect(await classroomEnabled({ fetchImpl, base: BASE, now: 1000 })).toBe(true)
    expect(fetchImpl).toHaveBeenCalledWith(`${BASE}/api/classroom/config`)
    expect(await classroomEnabled({ fetchImpl, base: BASE, now: 1000 + 9 * 60000 })).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    fetchImpl.mockResolvedValue(json(200, { classroomEnabled: false }))
    expect(await classroomEnabled({ fetchImpl, base: BASE, now: 1000 + 11 * 60000 })).toBe(false)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('remembers the hosts a class link may use, and drops anything that is not a host name', async () => {
    expect(allowedMeetingHosts()).toEqual([])
    await classroomEnabled({ fetchImpl: vi.fn().mockResolvedValue(json(200, { classroomEnabled: true, meetingHosts: ['zoom.us', 'meet.google.com', 7, 'not a host', 'https://x.y/z'] })), base: BASE })
    expect(allowedMeetingHosts()).toEqual(HOSTS)
  })

  it('only a literal true switches it on', async () => {
    for (const body of [{ classroomEnabled: 'true' }, { classroomEnabled: 1 }, {}, null]) {
      localStorage.clear()
      expect(await classroomEnabled({ fetchImpl: vi.fn().mockResolvedValue(json(200, body)), base: BASE })).toBe(false)
    }
  })

  it('offline or a server error falls back to the last answer, else off', async () => {
    const down = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await classroomEnabled({ fetchImpl: down, base: BASE })).toBe(false)
    localStorage.setItem(CFG_KEY, JSON.stringify({ enabled: true, at: 0 }))
    expect(await classroomEnabled({ fetchImpl: down, base: BASE, now: 3600000 })).toBe(true)
    expect(await classroomEnabled({ fetchImpl: vi.fn().mockResolvedValue(json(500, {})), base: BASE, now: 3600000 })).toBe(true)
  })
})

describe('fetchToday', () => {
  it('makes no request for a child who is not in a class', async () => {
    const fetchImpl = vi.fn()
    expect(await fetchToday({ fetchImpl, base: BASE })).toEqual({ status: 'none' })
    connected()
    expect(await fetchToday({ fetchImpl, base: '' })).toEqual({ status: 'none' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('sends the student token and returns the cleaned answer with the clock offset', async () => {
    connected()
    const fetchImpl = vi.fn().mockResolvedValue(json(200, answer()))
    const r = await fetchToday({ fetchImpl, base: BASE, now: T0 - 90000 }) // device clock 90 s behind
    expect(fetchImpl).toHaveBeenCalledWith(`${BASE}/api/classroom/me/today`, { headers: { authorization: 'Student tok-1' } })
    expect(r.status).toBe('ok')
    expect(r.offset).toBe(90000)
    expect(r.today).toMatchObject({ kidName: 'Demo Kid A', className: 'DEMO Saturday Beginners', session: { title: 'Saturday fidel class' }, meeting: { label: 'Google Meet', joinUrl: '' } })
  })

  it('offline shows the last saved class - and the saved copy never has the link', async () => {
    connected()
    allowHosts()
    const live = answer({ serverNow: '2027-01-09T17:05:00Z', meeting: { ...answer().meeting, joinUrl: 'https://meet.google.com/demo-fake-link' } })
    const ok = await fetchToday({ fetchImpl: vi.fn().mockResolvedValue(json(200, live)), base: BASE, now: T0 })
    expect(ok.today.meeting.joinUrl).toBe('https://meet.google.com/demo-fake-link')
    expect(localStorage.getItem(TODAY_KEY)).not.toContain('meet.google.com')
    const off = await fetchToday({ fetchImpl: vi.fn().mockRejectedValue(new TypeError('Failed to fetch')), base: BASE, now: T0 + 60000 })
    expect(off.status).toBe('offline')
    expect(off.at).toBe(T0)
    expect(off.today.session.title).toBe('Saturday fidel class')
    expect(off.today.meeting.joinUrl).toBe('')
    const err = await fetchToday({ fetchImpl: vi.fn().mockResolvedValue(json(503, {})), base: BASE })
    expect(err.status).toBe('error')
    expect(err.today.className).toBe('DEMO Saturday Beginners')
  })

  it('offline with nothing saved, or a cache from another class, has no class to show', async () => {
    connected()
    const down = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await fetchToday({ fetchImpl: down, base: BASE })).toEqual({ status: 'offline', today: null, offset: 0, at: null })
    localStorage.setItem(TODAY_KEY, JSON.stringify({ code: 'ZZ99ZZ', at: 1, offset: 0, data: answer() }))
    expect((await fetchToday({ fetchImpl: down, base: BASE })).today).toBe(null)
  })

  it('a removed seat, a removed class or a switched-off classroom hides the card and drops the cache', async () => {
    for (const status of [401, 410, 404]) {
      connected()
      localStorage.setItem(TODAY_KEY, JSON.stringify({ code: 'AB12CD', at: 1, offset: 0, data: answer() }))
      expect(await fetchToday({ fetchImpl: vi.fn().mockResolvedValue(json(status, {})), base: BASE })).toEqual({ status: 'none' })
      expect(localStorage.getItem(TODAY_KEY)).toBe(null)
    }
  })

  it('a malformed answer is an error, not a crash', async () => {
    connected()
    const bad = { ok: true, status: 200, json: async () => { throw new Error('not json') } }
    expect((await fetchToday({ fetchImpl: vi.fn().mockResolvedValue(bad), base: BASE })).status).toBe('error')
  })
})

describe('cleanToday and safeJoinUrl', () => {
  it('keeps only expected fields and drops unsafe links', () => {
    const c = cleanToday(answer({ price: '$20', kid: { name: 'Demo <b>Kid</b> A', email: 'x@y.z' }, meeting: { ...answer().meeting, joinUrl: 'javascript:alert(1)' } }))
    expect(Object.keys(c).sort()).toEqual(['className', 'kidName', 'meeting', 'serverNow', 'session'])
    expect(c.kidName).toBe('Demo b Kid /b A')
    expect(c.meeting.joinUrl).toBe('')
    expect(JSON.stringify(c)).not.toMatch(/\$20|x@y\.z/)
    expect(cleanToday(null)).toBe(null)
    expect(cleanToday({ session: { startsAt: 'soon', endsAt: 'later' } }).session).toBe(null)
    expect(cleanToday({ session: null, meeting: answer().meeting }).meeting).toBe(null)
  })

  it('accepts https only, and only on a host the server allows', () => {
    expect(safeJoinUrl('https://meet.google.com/abc-defg-hij', HOSTS)).toBe('https://meet.google.com/abc-defg-hij')
    expect(safeJoinUrl('https://us02web.zoom.us/j/1', HOSTS)).toBe('https://us02web.zoom.us/j/1')
    for (const off of ['https://example.com/class', 'https://zoom.us.example.com/j/1', 'https://notzoom.us/j/1']) expect(safeJoinUrl(off, HOSTS)).toBe('')
    // The list comes from the cached config; with none known, nothing opens.
    expect(safeJoinUrl('https://meet.google.com/abc-defg-hij')).toBe('')
    allowHosts()
    expect(safeJoinUrl('https://meet.google.com/abc-defg-hij')).toBe('https://meet.google.com/abc-defg-hij')
    expect(safeJoinUrl('https://example.com/class')).toBe('')
    for (const bad of ['http://meet.google.com/abc', 'javascript:alert(1)', 'data:text/html,x', 'https://user:pw@zoom.us/j/1', 'zoom.us/j/1', '', null, 42, `https://zoom.us/${'a'.repeat(600)}`]) expect(safeJoinUrl(bad, HOSTS)).toBe('')
  })
})

describe('joinState (server clock)', () => {
  const today = cleanToday(answer())
  const at = (s) => Date.parse(s)
  it('walks soon -> open -> ended', () => {
    expect(joinState(today, at('2027-01-09T16:49:59Z'))).toBe('soon')
    expect(joinState(today, at('2027-01-09T16:50:00Z'))).toBe('open')
    expect(joinState(today, at('2027-01-09T17:59:59Z'))).toBe('open')
    expect(joinState(today, at('2027-01-09T18:00:00Z'))).toBe('ended')
  })
  it('stays open after the bell when the academy allows latecomers', () => {
    const late = cleanToday(answer({ meeting: { ...answer().meeting, joinClosesAt: '2027-01-09T18:15:00Z' } }))
    expect(joinState(late, at('2027-01-09T18:10:00Z'))).toBe('open')
    expect(joinState(late, at('2027-01-09T18:15:00Z'))).toBe('ended')
  })
  it('no session, and a session with no link', () => {
    expect(joinState(cleanToday(answer({ session: null, meeting: null })), T0)).toBe('none')
    expect(joinState(null, T0)).toBe('none')
    const noLink = cleanToday(answer({ meeting: null }))
    expect(joinState(noLink, at('2027-01-09T17:10:00Z'))).toBe('nolink')
    expect(joinState(noLink, at('2027-01-09T18:00:00Z'))).toBe('ended')
  })
  it('localStamp is the device-local day', () => {
    const d = new Date(2027, 0, 9, 23, 30)
    expect(localStamp(d.getTime())).toBe('2027-01-09')
  })
})

describe('linkKidDevice', () => {
  const linked = { token: 'tok-new', classCode: 'AB12CD', className: 'DEMO Saturday Beginners', goalMin: 20, kid: { name: 'Demo Kid A', avatar: 'anbessa' } }
  it('rejects a mistyped code before any request', async () => {
    const fetchImpl = vi.fn()
    for (const bad of ['', 'ABC', 'ABCDE-FGHJ', 'ABCDE-FGHJKL']) expect(await linkKidDevice(bad, { fetchImpl, base: BASE })).toEqual({ ok: false, error: 'invalid' })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(normalizeLinkCode(' abcde-fghjk ')).toBe('ABCDEFGHJK')
  })

  it('stores the seat exactly like a class-code join, so practice sync just works', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(201, linked))
    expect(await linkKidDevice('abcde fghjk', { fetchImpl, base: BASE })).toEqual({ ok: true })
    expect(fetchImpl).toHaveBeenCalledWith(`${BASE}/api/classroom/link`, expect.objectContaining({ method: 'POST', body: JSON.stringify({ code: 'ABCDEFGHJK' }) }))
    expect(loadSync()).toMatchObject({ code: 'AB12CD', name: 'Demo Kid A', token: 'tok-new', className: 'DEMO Saturday Be' }) // names are cut to 16 on the device, as for a class-code join
    expect(loadPractice().goal).toBe(20)
  })

  it('maps failures to reasons and stores nothing', async () => {
    const tryWith = (res) => linkKidDevice('ABCDE-FGHJK', { fetchImpl: typeof res === 'function' ? res : vi.fn().mockResolvedValue(res), base: BASE })
    expect(await tryWith(json(404, {}))).toEqual({ ok: false, error: 'bad-code' })
    expect(await tryWith(json(410, {}))).toEqual({ ok: false, error: 'bad-code' })
    expect(await tryWith(json(429, {}))).toEqual({ ok: false, error: 'slow-down' })
    expect(await tryWith(json(500, {}))).toEqual({ ok: false, error: 'server' })
    expect(await tryWith(json(201, { ...linked, token: '' }))).toEqual({ ok: false, error: 'server' })
    expect(await tryWith(json(201, { ...linked, classCode: 'no' }))).toEqual({ ok: false, error: 'server' })
    expect(await tryWith(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))).toEqual({ ok: false, error: 'offline' })
    expect(await linkKidDevice('ABCDE-FGHJK', { fetchImpl: vi.fn(), base: '' })).toEqual({ ok: false, error: 'offline' })
    expect(loadSync()).toBe(null)
  })
})

describe('optional eGeez Academy connection', () => {
  const linked = { token: 'tok-new', classCode: 'AB12CD', className: 'DEMO Saturday Beginners', goalMin: 20, kid: { name: 'Demo Kid A', avatar: 'anbessa' } }

  it('a profile joined only with the teacher class code is not connected, and fetchToday asks nothing', async () => {
    joined()
    expect(academyConnected()).toBe(false)
    const fetchImpl = vi.fn()
    expect(await fetchToday({ fetchImpl, base: BASE })).toEqual({ status: 'none' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('the parent code connects; disconnect removes the seat it set up', async () => {
    expect(academyConnected()).toBe(false)
    expect(await linkKidDevice('ABCDE-FGHJK', { fetchImpl: vi.fn().mockResolvedValue(json(201, linked)), base: BASE })).toEqual({ ok: true })
    expect(academyConnected()).toBe(true)
    localStorage.setItem(TODAY_KEY, JSON.stringify({ code: 'AB12CD', at: 1, offset: 0, data: {} }))
    disconnectAcademy()
    expect(academyConnected()).toBe(false)
    expect(loadSync()).toBe(null)
    expect(localStorage.getItem(TODAY_KEY)).toBe(null)
    expect(localStorage.getItem(ACADEMY_KEY)).toBe(null)
  })

  it('disconnect puts back the teacher class-code sharing and goal from before connecting', async () => {
    const old = JSON.stringify({ code: 'OLD123', name: 'Kid', token: 'tok-old', pending: ['2027-01-08'], lastSyncAt: null })
    localStorage.setItem(SYNC_KEY, old)
    const { setPracticeGoal } = await import('./practice')
    setPracticeGoal(10)
    await linkKidDevice('ABCDE-FGHJK', { fetchImpl: vi.fn().mockResolvedValue(json(201, linked)), base: BASE })
    expect(academyConnected()).toBe(true)
    expect(loadPractice().goal).toBe(20)
    disconnectAcademy()
    expect(localStorage.getItem(SYNC_KEY)).toBe(old)
    expect(loadPractice().goal).toBe(10)
    expect(academyConnected()).toBe(false)
  })

  it('joining with the teacher class code, or stopping sharing, ends the academy connection', async () => {
    await linkKidDevice('ABCDE-FGHJK', { fetchImpl: vi.fn().mockResolvedValue(json(201, linked)), base: BASE })
    expect(academyConnected()).toBe(true)
    localStorage.setItem(SYNC_KEY, JSON.stringify({ code: 'NEW999', name: 'Kid', token: 'tok-teacher', pending: [], lastSyncAt: null }))
    expect(academyConnected()).toBe(false)
    localStorage.removeItem(SYNC_KEY)
    expect(academyConnected()).toBe(false)
  })
})
