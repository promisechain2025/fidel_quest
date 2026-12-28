/* Academy review fixes on the website: the teacher schedule and class-link
   editor, parent password reset, and the account export/delete panel. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import ClassSchedule, { fillIn, NextClassBar, nextTime, validateSessionForm, validateMeetingLink, zonedToUtc } from '../../website/src/pages/ClassSchedule.jsx'
import { ForgotPassword, ResetPassword, AccountPanel, VerifyEmailNotice, resetTokenFromHash } from '../../website/src/parent/ParentAccount.jsx'
import * as parentApi from '../../website/src/parent/parentApi.js'
import ParentDashboard, { ParentSignIn } from '../../website/src/parent/ParentArea.jsx'

const TOKEN_KEY = 'egz.site.token'
let routes
let calls
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, blob: async () => new Blob([JSON.stringify(body)]) })

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem(TOKEN_KEY, 'tok')
  parentApi._resetClassroomFlag()
  routes = {}
  calls = []
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const key = (init.method || 'GET') + ' ' + String(url)
    calls.push({ key, body: init.body ? JSON.parse(init.body) : undefined })
    const h = routes[key]
    if (!h) throw new Error('unexpected request ' + key)
    return typeof h === 'function' ? h(init.body ? JSON.parse(init.body) : undefined) : h
  })
  vi.spyOn(window, 'confirm').mockReturnValue(true)
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('schedule form validation', () => {
  const base = { title: '', date: '2027-01-09', start: '11:00', end: '12:00', timeZone: 'America/Chicago', weekly: false, days: [], until: '' }
  it('converts wall-clock time in the chosen zone to UTC', () => {
    expect(new Date(zonedToUtc('2027-01-09', '11:00', 'America/Chicago')).toISOString()).toBe('2027-01-09T17:00:00.000Z')
    expect(new Date(zonedToUtc('2027-07-09', '11:00', 'America/Chicago')).toISOString()).toBe('2027-07-09T16:00:00.000Z')
  })
  it('rejects missing, reversed and too-long times and empty weekly days', () => {
    expect(validateSessionForm({ ...base, date: '' }).error).toMatch(/date/)
    expect(validateSessionForm({ ...base, end: '10:00' }).error).toMatch(/after the start/)
    expect(validateSessionForm({ ...base, end: '20:00' }).error).toMatch(/8 hours/)
    expect(validateSessionForm({ ...base, weekly: true }).error).toMatch(/weekday/)
    const ok = validateSessionForm({ ...base, weekly: true, days: [6] })
    expect(ok.body).toMatchObject({ startsAt: '2027-01-09T17:00:00.000Z', endsAt: '2027-01-09T18:00:00.000Z', recurrence: { freq: 'weekly', byWeekday: [6] } })
  })
  it('accepts only https Zoom or Google Meet links for those providers', () => {
    const hosts = ['zoom.us', 'meet.google.com']
    expect(validateMeetingLink('meet', 'http://meet.google.com/abc', hosts).error).toMatch(/https/)
    expect(validateMeetingLink('meet', 'https://example.com/abc', hosts).error).toMatch(/zoom.us or meet.google.com/)
    expect(validateMeetingLink('zoom', 'https://meet.google.com/abc', hosts).error).toMatch(/not a Zoom/)
    expect(validateMeetingLink('zoom', 'https://us02web.zoom.us/j/123', hosts).joinUrl).toBe('https://us02web.zoom.us/j/123')
    expect(validateMeetingLink('meet', 'not a link', hosts).error).toMatch(/https/)
  })
})

describe('next class time', () => {
  const once = { startsAt: '2027-01-09T17:00:00.000Z', endsAt: '2027-01-09T18:00:00.000Z', timeZone: 'America/Chicago', recurrence: null }
  const weekly = { ...once, recurrence: { freq: 'weekly', byWeekday: [6] } }
  const at = (s, now) => { const n = nextTime(s, Date.parse(now)); return n && new Date(n.start).toISOString() }
  it('one-time classes: next until they end, then nothing', () => {
    expect(at(once, '2027-01-01T00:00:00Z')).toBe('2027-01-09T17:00:00.000Z')
    expect(at(once, '2027-01-09T17:30:00Z')).toBe('2027-01-09T17:00:00.000Z')
    expect(at(once, '2027-01-09T18:00:00Z')).toBe(null)
  })
  it('weekly classes keep their local time across daylight saving and stop on the last day', () => {
    expect(at(weekly, '2026-12-01T00:00:00Z')).toBe('2027-01-09T17:00:00.000Z') // not before the first one
    expect(at(weekly, '2027-01-09T18:00:00Z')).toBe('2027-01-16T17:00:00.000Z')
    expect(at(weekly, '2027-07-05T00:00:00Z')).toBe('2027-07-10T16:00:00.000Z') // 11:00 in Chicago, summer
    expect(at({ ...weekly, recurrence: { ...weekly.recurrence, until: '2027-01-16' } }, '2027-01-17T00:00:00Z')).toBe(null)
  })
  it('the bar shows the next class and its link, and nothing while the classroom is off', async () => {
    vi.spyOn(parentApi, 'classroomConfig').mockResolvedValue({ enabled: true, studentPhotos: false, meetingHosts: [] })
    const soon = new Date(Date.now() + 86400000).toISOString()
    routes['GET /api/classroom/classes/AB12CD'] = json(200, { sessions: [{ id: 's1', title: '', startsAt: soon, endsAt: new Date(Date.parse(soon) + 3600000).toISOString(), timeZone: 'UTC', recurrence: null }], meeting: { provider: 'meet', label: 'Google Meet', joinUrl: 'https://meet.google.com/abc' } })
    const { unmount } = render(<NextClassBar code="AB12CD" onSetUp={vi.fn()} />)
    expect((await screen.findByRole('link', { name: 'Open Google Meet' })).getAttribute('href')).toBe('https://meet.google.com/abc')
    unmount()
    parentApi.classroomConfig.mockResolvedValue({ enabled: false, studentPhotos: false, meetingHosts: [] })
    render(<NextClassBar code="AB12CD" onSetUp={vi.fn()} />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('next-class')).toBe(null)
  })
})

describe('teacher schedule and link editor', () => {
  it('stays hidden while the classroom is off', async () => {
    vi.spyOn(parentApi, 'classroomConfig').mockResolvedValue({ enabled: false, studentPhotos: false, meetingHosts: [] })
    render(<ClassSchedule code="AB12CD" />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('class-schedule')).toBe(null)
    expect(calls.some((c) => c.key.includes('/classes/AB12CD'))).toBe(false)
  })
  it('adds a class time and saves a meeting link, and shows clear errors', async () => {
    vi.spyOn(parentApi, 'classroomConfig').mockResolvedValue({ enabled: true, studentPhotos: false, meetingHosts: ['zoom.us', 'meet.google.com'] })
    vi.spyOn(parentApi, 'meetingHosts').mockResolvedValue(['zoom.us', 'meet.google.com'])
    let sessions = []
    routes['GET /api/classroom/classes/AB12CD'] = () => json(200, { sessions, meeting: null })
    routes['POST /api/classroom/classes/AB12CD/sessions'] = (b) => { sessions = [{ id: 's1', ...b }]; return json(201, { session: sessions[0] }) }
    routes['PUT /api/classroom/classes/AB12CD/meeting'] = () => json(400, { error: 'This meeting provider is not allowed for classes' })
    render(<ClassSchedule code="AB12CD" />)
    await screen.findByTestId('class-schedule')
    fireEvent.click(await screen.findByRole('button', { name: 'Add class time' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Choose the date/)
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2027-01-09' } })
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '11:00' } })
    fireEvent.change(screen.getByLabelText('Ends'), { target: { value: '12:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Change time zone' }))
    fireEvent.change(screen.getByLabelText('Time zone'), { target: { value: 'America/Chicago' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add class time' }))
    await screen.findByText('Class time added.')
    expect(calls.find((c) => c.key === 'POST /api/classroom/classes/AB12CD/sessions').body).toMatchObject({ startsAt: '2027-01-09T17:00:00.000Z', timeZone: 'America/Chicago' })
    expect(await screen.findByTestId('session-row')).toBeTruthy()

    fireEvent.change(screen.getByLabelText(/^Zoom or Google Meet link/), { target: { value: 'http://meet.google.com/x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save class link' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/https/)
    fireEvent.change(screen.getByLabelText(/^Zoom or Google Meet link/), { target: { value: 'https://meet.google.com/x' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save class link' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/not allowed/))
  })
  it('takes a Zoom link without asking which service it is', async () => {
    vi.spyOn(parentApi, 'classroomConfig').mockResolvedValue({ enabled: true, studentPhotos: false, meetingHosts: ['zoom.us', 'meet.google.com'] })
    vi.spyOn(parentApi, 'meetingHosts').mockResolvedValue(['zoom.us', 'meet.google.com'])
    routes['GET /api/classroom/classes/AB12CD'] = () => json(200, { sessions: [], meeting: null })
    routes['PUT /api/classroom/classes/AB12CD/meeting'] = () => json(200, { ok: true })
    render(<ClassSchedule code="AB12CD" />)
    fireEvent.change(await screen.findByLabelText(/^Zoom or Google Meet link/), { target: { value: 'https://us02web.zoom.us/j/1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save class link' }))
    await screen.findByText('Class link saved.')
    expect(calls.find((c) => c.key.startsWith('PUT')).body).toEqual({ provider: 'zoom', joinUrl: 'https://us02web.zoom.us/j/1' })
  })
  it('fills in the weekday and the end time, and never replaces a choice', () => {
    const blank = { date: '', start: '', end: '', weekly: true, days: [] }
    const sat = fillIn(blank, { date: '2027-01-09' })
    expect(sat.days).toEqual([6])
    expect(fillIn(sat, { date: '2027-01-10' }).days).toEqual([0])
    expect(fillIn({ ...sat, days: [2, 4] }, { date: '2027-01-10' }).days).toEqual([2, 4])
    expect(fillIn({ ...blank, weekly: false, date: '2027-01-09' }, { weekly: true }).days).toEqual([6])
    const ten = fillIn(sat, { start: '10:00' })
    expect(ten.end).toBe('11:00')
    expect(fillIn(ten, { start: '12:30' }).end).toBe('13:30')
    expect(fillIn({ ...ten, end: '11:45' }, { start: '10:30' }).end).toBe('11:45')
    expect(fillIn(blank, { start: '23:30' }).end).toBe('')
  })
  it('editing a class time adds the new one, then removes the old one', async () => {
    vi.spyOn(parentApi, 'classroomConfig').mockResolvedValue({ enabled: true, studentPhotos: false, meetingHosts: ['zoom.us', 'meet.google.com'] })
    vi.spyOn(parentApi, 'meetingHosts').mockResolvedValue(['zoom.us', 'meet.google.com'])
    let sessions = [{ id: 's1', title: 'Old', startsAt: '2027-01-09T17:00:00.000Z', endsAt: '2027-01-09T18:00:00.000Z', timeZone: 'America/Chicago', recurrence: null }]
    routes['GET /api/classroom/classes/AB12CD'] = () => json(200, { sessions, meeting: { provider: 'meet', label: 'Google Meet', joinUrl: 'https://meet.google.com/abc' } })
    routes['POST /api/classroom/classes/AB12CD/sessions'] = (b) => { sessions = [...sessions, { id: 's2', ...b }]; return json(201, {}) }
    routes['DELETE /api/classroom/classes/AB12CD/sessions/s1'] = () => { sessions = sessions.filter((s) => s.id !== 's1'); return json(200, { ok: true }) }
    render(<ClassSchedule code="AB12CD" />)
    await screen.findByTestId('meeting-current')
    fireEvent.click(await screen.findByRole('button', { name: /^Edit Old/ }))
    expect(screen.getByLabelText('Starts').value).toBe('11:00')
    fireEvent.change(screen.getByLabelText('Starts'), { target: { value: '10:00' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await screen.findByText('Class time updated.')
    const order = calls.map((c) => c.key).filter((k) => k.startsWith('POST') || k.startsWith('DELETE'))
    expect(order).toEqual(['POST /api/classroom/classes/AB12CD/sessions', 'DELETE /api/classroom/classes/AB12CD/sessions/s1'])
    expect(screen.getAllByTestId('session-row')).toHaveLength(1)
  })
  it('removing a class time asks first, in the page', async () => {
    vi.spyOn(parentApi, 'classroomConfig').mockResolvedValue({ enabled: true, studentPhotos: false, meetingHosts: [] })
    let sessions = [{ id: 's1', title: 'Old', startsAt: '2027-01-09T17:00:00.000Z', endsAt: '2027-01-09T18:00:00.000Z', timeZone: 'America/Chicago', recurrence: null }]
    routes['GET /api/classroom/classes/AB12CD'] = () => json(200, { sessions, meeting: null })
    routes['DELETE /api/classroom/classes/AB12CD/sessions/s1'] = () => { sessions = []; return json(200, { ok: true }) }
    render(<ClassSchedule code="AB12CD" />)
    fireEvent.click(await screen.findByRole('button', { name: /^Remove Old/ }))
    expect(calls.some((c) => c.key.startsWith('DELETE'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(screen.queryByRole('button', { name: 'Yes, remove' })).toBe(null)
    fireEvent.click(screen.getByRole('button', { name: /^Remove Old/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }))
    await screen.findByText('Class time removed.')
    expect(window.confirm).not.toHaveBeenCalled()
  })
})

describe('parent password reset and account controls', () => {
  it('reads the reset token from the emailed link fragment', () => {
    expect(resetTokenFromHash('#reset=' + 'a'.repeat(64))).toBe('a'.repeat(64))
    expect(resetTokenFromHash('#reset=bad')).toBe('')
    expect(resetTokenFromHash('')).toBe('')
  })
  it('sign-in offers Forgot your password, and the answer does not reveal accounts', async () => {
    render(<ParentSignIn onDone={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }))
    routes['POST /api/auth/forgot'] = json(200, { ok: true, message: 'If an account uses that email, we sent a link to reset the password. Check your inbox and spam folder.' })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'someone@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/ }))
    expect((await screen.findByRole('status')).textContent).toMatch(/If an account uses that email/)
  })
  it('forgot shows the error when the server refuses', async () => {
    routes['POST /api/auth/forgot'] = json(429, { error: 'Too many requests. Try again later.' })
    render(<ForgotPassword onBack={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'someone@example.com' } })
    fireEvent.click(screen.getByRole('button', { name: /Send reset link/ }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/Too many requests/)
  })
  it('reset checks the two passwords and reports an expired link', async () => {
    const token = 'b'.repeat(64)
    render(<ResetPassword token={token} onDone={vi.fn()} />)
    fireEvent.change(screen.getByLabelText(/^New password$/), { target: { value: 'longenough1' } })
    fireEvent.change(screen.getByLabelText('New password again'), { target: { value: 'different11' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/do not match/)
    routes['POST /api/auth/reset'] = json(400, { error: 'This reset link is invalid, already used or expired. Ask for a new one.' })
    fireEvent.change(screen.getByLabelText('New password again'), { target: { value: 'longenough1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/expired/))
    expect(calls.find((c) => c.key === 'POST /api/auth/reset').body).toEqual({ token, password: 'longenough1' })
  })
  it('reset succeeds and offers sign in', async () => {
    routes['POST /api/auth/reset'] = json(200, { ok: true })
    const done = vi.fn()
    render(<ResetPassword token={'c'.repeat(64)} onDone={done} />)
    fireEvent.change(screen.getByLabelText(/^New password$/), { target: { value: 'longenough1' } })
    fireEvent.change(screen.getByLabelText('New password again'), { target: { value: 'longenough1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Go to sign in' }))
    expect(done).toHaveBeenCalled()
  })
  it('delete asks for the password, shows a wrong-password error, then signs out', async () => {
    const deleted = vi.fn()
    render(<AccountPanel onDeleted={deleted} />)
    fireEvent.click(screen.getByRole('button', { name: 'Your account and data' }))
    expect(screen.getByRole('button', { name: /Download my data/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Delete my account/ }))
    routes['DELETE /api/auth/account'] = json(403, { error: 'That password is not right. Your account was not deleted.' })
    fireEvent.change(screen.getByLabelText('Enter your password to confirm'), { target: { value: 'wrong' } })
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete my account' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/not right/)
    expect(deleted).not.toHaveBeenCalled()
    routes['DELETE /api/auth/account'] = json(200, { ok: true })
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete my account' }))
    await waitFor(() => expect(deleted).toHaveBeenCalled())
    expect(localStorage.getItem(TOKEN_KEY)).toBe(null)
  })
  it('the dashboard shows the confirm-email notice only while unverified', async () => {
    const ME = { user: { id: 'p1', name: 'P', email: 'p@example.com', role: 'parent', emailVerified: false } }
    routes['GET /api/auth/me'] = json(200, ME)
    routes['GET /api/classroom/parents/kids'] = json(200, { kids: [] })
    render(<ParentDashboard onSignedOut={vi.fn()} />)
    expect(await screen.findByTestId('verify-notice')).toBeTruthy()
    cleanup()
    render(<VerifyEmailNotice me={{ ...ME.user, emailVerified: true }} />)
    expect(screen.queryByTestId('verify-notice')).toBe(null)
  })
})
