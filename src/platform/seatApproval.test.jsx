/* Teacher approval of new class seats, and what the parent sees meanwhile. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react'
import SeatApprovals from '../../website/src/pages/SeatApprovals.jsx'
import * as parentApi from '../../website/src/parent/parentApi.js'
import { KidDetails } from '../../website/src/parent/ParentArea.jsx'

let routes
let calls
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body, blob: async () => new Blob([JSON.stringify(body)]) })

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('egz.site.token', 'tok')
  parentApi._resetClassroomFlag()
  routes = {}
  calls = []
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const key = (init.method || 'GET') + ' ' + String(url)
    calls.push({ key, body: init.body ? JSON.parse(init.body) : undefined })
    const h = routes[key]
    if (!h) throw new Error('unexpected request ' + key)
    return typeof h === 'function' ? h() : h
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('teacher seat approvals', () => {
  it('stays hidden while the classroom is off', async () => {
    vi.spyOn(parentApi, 'classroomConfig').mockResolvedValue({ enabled: false, studentPhotos: false, meetingHosts: [] })
    render(<SeatApprovals code="AB12CD" />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('seat-approvals')).toBe(null)
    expect(calls.some((c) => c.key.includes('/seats'))).toBe(false)
  })

  it('lists waiting seats and approves one', async () => {
    vi.spyOn(parentApi, 'classroomConfig').mockResolvedValue({ enabled: true, studentPhotos: false, meetingHosts: [] })
    let seats = [{ studentId: 's1', name: 'Demo Kid R', seat: 'pending' }, { studentId: 's2', name: 'Demo Kid S', seat: 'active' }]
    routes['GET /api/classroom/classes/AB12CD/seats'] = () => json(200, { seats })
    routes['POST /api/classroom/classes/AB12CD/seats/s1/approve'] = () => { seats = seats.map((s) => (s.studentId === 's1' ? { ...s, seat: 'active' } : s)); return json(200, { ok: true, seat: 'active' }) }
    const onChanged = vi.fn()
    render(<SeatApprovals code="AB12CD" onChanged={onChanged} />)
    const card = await screen.findByTestId('seat-approvals')
    expect(within(card).getAllByTestId('seat-pending-row')).toHaveLength(1)
    expect(card.textContent).toContain('Demo Kid R')
    expect(card.textContent).not.toContain('Demo Kid S')
    fireEvent.click(within(card).getByRole('button', { name: 'Approve Demo Kid R' }))
    expect((await screen.findByTestId('seat-note')).textContent).toMatch(/Demo Kid R is approved/)
    expect(calls.some((c) => c.key === 'POST /api/classroom/classes/AB12CD/seats/s1/approve')).toBe(true)
    expect(onChanged).toHaveBeenCalled()
  })

  it('declines a waiting seat', async () => {
    vi.spyOn(parentApi, 'classroomConfig').mockResolvedValue({ enabled: true, studentPhotos: false, meetingHosts: [] })
    let seats = [{ studentId: 's1', name: 'Demo Kid R', seat: 'pending' }]
    routes['GET /api/classroom/classes/AB12CD/seats'] = () => json(200, { seats })
    routes['POST /api/classroom/classes/AB12CD/seats/s1/decline'] = () => { seats = [{ studentId: 's1', name: 'Demo Kid R', seat: 'declined' }]; return json(200, { ok: true, seat: 'declined' }) }
    render(<SeatApprovals code="AB12CD" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Decline Demo Kid R' }))
    expect((await screen.findByTestId('seat-note')).textContent).toMatch(/was not approved/)
  })
})

describe('parent view of a seat that is not approved', () => {
  const kid = { id: 'k1', name: 'Demo Kid R', avatar: 'anbessa', ageBand: '6-7' }
  const cls = (seat) => ({
    code: 'AB12CD', name: 'DEMO Saturday Beginners', seat, deviceLinked: false, linkCodePending: false, linkCodeExpiresAt: null,
    next: { session: { id: 'x', title: '', startsAt: '2027-01-09T17:00:00Z', endsAt: '2027-01-09T18:00:00Z', timeZone: 'America/Chicago' }, meeting: { provider: 'meet', label: 'Google Meet', joinOpensAt: '2027-01-09T16:50:00Z', joinClosesAt: '2027-01-09T18:00:00Z' } },
    week: { from: '2027-01-02', to: '2027-01-08', minutes: 0, goalMin: 15, daysMetGoal: 0, accuracy: null }, homework: { total: 0, done: 0, due: 0, missing: 0 },
  })
  const mount = (seat) => {
    routes['GET /api/classroom/parents/kids/k1'] = json(200, { kid, classes: [cls(seat)], progress: null, serverNow: '2027-01-08T12:00:00Z' })
    vi.spyOn(parentApi, 'meetingHosts').mockResolvedValue(['zoom.us', 'meet.google.com'])
    render(<KidDetails kidId="k1" onBack={vi.fn()} onRemoved={vi.fn()} onSignedOut={vi.fn()} />)
  }
  it('pending: explains the wait and offers no device code', async () => {
    mount('pending')
    const note = await screen.findByTestId('seat-pending')
    expect(note.textContent).toMatch(/Waiting for the teacher to approve/)
    expect(screen.queryByTestId('class-link')).toBe(null)
    expect(screen.queryByTestId('device-box')).toBe(null)
    expect(screen.getByTestId('class-card').textContent).toMatch(/class link appears after the teacher approves/)
  })
  it('declined: says so and offers no device code', async () => {
    mount('declined')
    expect((await screen.findByTestId('seat-declined')).textContent).toMatch(/did not approve/)
    expect(screen.queryByTestId('device-box')).toBe(null)
  })
  it('active: the device box is there', async () => {
    mount('active')
    await screen.findByTestId('device-box')
    expect(screen.queryByTestId('seat-pending')).toBe(null)
  })
})
