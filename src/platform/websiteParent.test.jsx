/* The website's parent area (website/src/parent/): pure rules, the API
   client, and every screen and state. The website has no test runner of its
   own, so - like siteAccess.test.js - these run from the root suite. The
   screens import no router, which is what makes that possible. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup, within } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { toEthiopic as siteEthiopic, ethiopicLabel, gregorianLabel, localStamp } from '../../website/src/parent/ethioDate.js'
import { DualDate } from '../../website/src/ui.jsx'
import { AVATARS as SITE_AVATARS, AVATAR_LABELS, AGE_BANDS, ageBandLabel, validateKid, validateUsername, formatLinkCode, safeHttpsUrl, USERNAME_RE, MAX_KID_NAME } from '../../website/src/parent/kidForm.js'
import * as api from '../../website/src/parent/parentApi.js'
import ParentDashboard, { ParentSignIn, KidForm, KidList, KidDetails } from '../../website/src/parent/ParentArea.jsx'
import { toEthiopic, formatEthiopic } from './ethioCalendar'
import { AVATARS as APP_AVATARS } from './profiles'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const BASE = 'http://api.test'
const TOKEN_KEY = 'egz.site.token'

/* ------------------------------------------------------------ fake server */
let routes
let calls
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
function mockApi() {
  calls = []
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const key = `${init.method || 'GET'} ${String(url).replace(BASE, '')}` // API_URL is '' in tests: paths are relative
    calls.push({ key, body: init.body ? JSON.parse(init.body) : undefined, auth: init.headers?.Authorization || '' })
    const h = routes[key]
    if (!h) throw new Error(`unexpected request ${key}`)
    return typeof h === 'function' ? h(init.body ? JSON.parse(init.body) : undefined) : h
  })
}
const offline = () => { throw new TypeError('Failed to fetch') }
const ME = { user: { id: 'p1', name: 'Demo Parent One (fake data)', email: 'parent1.demo@easygeez.com', role: 'parent', emailVerified: true, username: 'demoparent' } }
const KID_A = { id: 'k1', name: 'Demo Kid A', avatar: 'anbessa', ageBand: '6-7' }
const KID_B = { id: 'k2', name: 'Demo Kid B', avatar: 'zebra', ageBand: '' }
const CLASS = {
  code: 'AB12CD', name: 'DEMO Saturday Beginners', seat: 'active', deviceLinked: false, linkCodePending: true, linkCodeExpiresAt: '2027-01-10T00:00:00Z',
  next: {
    session: { id: 's1', title: 'Saturday fidel class', startsAt: '2027-01-09T17:00:00Z', endsAt: '2027-01-09T18:00:00Z', timeZone: 'America/Chicago' },
    meeting: { provider: 'meet', label: 'Google Meet', joinUrl: 'https://meet.google.com/demo-fake-link', joinOpensAt: '2027-01-09T16:50:00Z', joinClosesAt: '2027-01-09T18:00:00Z', requiresGrownUp: true },
  },
  week: { from: '2027-01-04', to: '2027-01-10', minutes: 92, goalMin: 15, sessions: 9, daysMetGoal: 4, accuracy: 85 },
  lastActive: '2027-01-08', homework: { total: 2, done: 1, due: 0, missing: 1 },
}
const DETAIL_A = { kid: KID_A, classes: [CLASS], progress: { day: '2027-01-08', letters: 56, streak: 4, nodesDone: 9, nodesTotal: 80 }, serverNow: '2027-01-08T12:00:00Z' }
const HOSTS = ['zoom.us', 'meet.google.com']
const DETAIL_B = { kid: KID_B, classes: [], progress: null, serverNow: '2027-01-08T12:00:00Z' }

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/') // the open child is in the address
  api._resetClassroomFlag()
  // The class-link allow-list normally arrives with the classroom config.
  vi.spyOn(api, 'meetingHosts').mockResolvedValue(HOSTS)
  routes = {}
  mockApi()
})
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

/* ------------------------------------------------------------- pure rules */
describe('Ethiopian dates on the website', () => {
  it('agree with the app calendar on every day across five years', () => {
    for (let t = Date.UTC(2024, 0, 1); t <= Date.UTC(2029, 0, 1); t += 86400000) {
      const stamp = new Date(t).toISOString().slice(0, 10)
      expect(siteEthiopic(stamp), stamp).toEqual(toEthiopic(stamp))
      expect(ethiopicLabel(stamp), stamp).toBe(formatEthiopic(toEthiopic(stamp)).latin)
    }
  })
  it('known days: Enkutatash 2019 and the leap-year Pagume', () => {
    expect(ethiopicLabel('2026-09-11')).toBe('Meskerem 1, 2019')
    expect(ethiopicLabel('2027-01-09')).toBe('Tir 1, 2019')
    expect(ethiopicLabel('2027-09-11')).toBe('Pagume 6, 2019')
    expect(gregorianLabel('2027-01-09', 'en-US')).toBe('Jan 9, 2027')
    expect(gregorianLabel('nope')).toBe('nope')
    expect(localStamp('not a date')).toBe('')
  })
  it('DualDate puts the Ethiopian date first and the Gregorian in a small label', () => {
    render(<DualDate stamp="2027-01-09" />)
    const el = screen.getByTestId('dual-date')
    expect(el.textContent).toMatch(/^Tir 1, 2019 \(.*2027\)$/)
    expect(el.querySelector('small').textContent).toMatch(/2027/)
    expect(el.firstElementChild.tagName).toBe('SPAN')
  })
})

describe('kid profile rules', () => {
  it('avatars match the app and the API; age bands match the API', () => {
    expect([...SITE_AVATARS]).toEqual([...APP_AVATARS])
    const apiSrc = read('api/kidProfile.js')
    for (const a of SITE_AVATARS) { expect(apiSrc).toContain(`'${a}'`); expect(AVATAR_LABELS[a]).toBeTruthy() }
    expect(apiSrc).toContain(`[${AGE_BANDS.map((b) => `'${b}'`).join(', ')}]`)
    expect(read('api/routes/auth.js')).toContain(String(USERNAME_RE))
  })
  it('validates a profile and collects nothing beyond name, avatar and age band', () => {
    expect(validateKid({ name: '  Demo   Kid A ', avatar: 'kokeb', ageBand: '6-7', birthday: '2019-01-01', email: 'x@easygeez.com' })).toEqual({ value: { name: 'Demo Kid A', avatar: 'kokeb', ageBand: '6-7' } })
    expect(validateKid({ name: '' }).error).toMatch(/first name or a nickname/)
    // One limit on the website and the server: 40 characters.
    expect(MAX_KID_NAME).toBe(40)
    expect(read('api/kidProfile.js')).toContain('export const MAX_KID_NAME = 40')
    expect(validateKid({ name: 'x'.repeat(40) }).value.name).toHaveLength(40)
    expect(validateKid({ name: 'x'.repeat(41) }).error).toMatch(/40 characters/)
    expect(validateKid({ name: 'kid@easygeez.com' }).error).toMatch(/not an email/)
    expect(validateKid({ name: 'Demo', avatar: 'dragon', ageBand: '2' }).value).toEqual({ name: 'Demo', avatar: 'anbessa', ageBand: '' })
    expect(ageBandLabel('8-10')).toBe('Ages 8 to 10')
    expect(ageBandLabel('')).toBe('Age not given')
  })
  it('usernames, link codes and class links', () => {
    expect(validateUsername('')).toEqual({ value: '' })
    expect(validateUsername(' DemoParent ')).toEqual({ value: 'demoparent' })
    for (const bad of ['ab', '1abc', 'has space', 'a@b', 'x'.repeat(25)]) expect(validateUsername(bad).error).toBeTruthy()
    expect(formatLinkCode('abcdefghjk')).toBe('ABCDE-FGHJK')
    expect(safeHttpsUrl('https://meet.google.com/demo-fake-link', HOSTS)).toBe('https://meet.google.com/demo-fake-link')
    expect(safeHttpsUrl('https://us02web.zoom.us/j/1', HOSTS)).toBe('https://us02web.zoom.us/j/1') // a subdomain of an allowed host
    for (const bad of ['http://zoom.us/j/1', 'javascript:alert(1)', 'https://u:p@zoom.us/j/1', '', null]) expect(safeHttpsUrl(bad, HOSTS)).toBe('')
    // https alone is not enough: the host must be on the server's list.
    for (const off of ['https://example.com/class', 'https://zoom.us.example.com/j/1', 'https://notzoom.us/j/1', 'https://meet.google.com.example.org/x']) expect(safeHttpsUrl(off, HOSTS)).toBe('')
    expect(safeHttpsUrl('https://meet.google.com/demo-fake-link')).toBe('') // list unknown: show no link
    expect(safeHttpsUrl('https://meet.google.com/demo-fake-link', [])).toBe('')
  })
})

describe('parent API client', () => {
  it('classroomEnabled: no request without an API; one request otherwise; fails closed', async () => {
    // This file imported the module with no VITE_API_URL: the default build.
    expect(await api.classroomEnabled()).toBe(false)
    expect(globalThis.fetch).not.toHaveBeenCalled()

    vi.stubEnv('VITE_API_URL', BASE)
    vi.resetModules()
    const on = await import('../../website/src/parent/parentApi.js')
    routes['GET /api/classroom/config'] = json(200, { classroomEnabled: true })
    expect(await on.classroomEnabled()).toBe(true)
    expect(await on.classroomEnabled()).toBe(true)
    expect(await on.meetingHosts()).toEqual([]) // none sent: no link will be shown
    expect(calls.length).toBe(1)
    on._resetClassroomFlag()
    routes['GET /api/classroom/config'] = json(200, { classroomEnabled: true, meetingHosts: ['zoom.us', 'meet.google.com', 42, 'bad host'] })
    expect(await on.meetingHosts()).toEqual(['zoom.us', 'meet.google.com'])
    for (const answer of [json(200, { classroomEnabled: 'yes' }), json(500, {}), offline]) {
      on._resetClassroomFlag()
      routes['GET /api/classroom/config'] = answer
      expect(await on.classroomEnabled()).toBe(false)
    }
  })
  it('sign-in sends username or email as `login` and stores the session token', async () => {
    routes['POST /api/auth/login'] = json(200, { token: 'tok-1', user: ME.user })
    await api.signInWithPassword(' demoparent ', 'demo-password-2027')
    expect(calls[0].body).toEqual({ login: 'demoparent', password: 'demo-password-2027' })
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok-1')
    api.endSession()
    expect(localStorage.getItem(TOKEN_KEY)).toBe(null)
    api.startSession('tok-from-a-future-passkey')
    expect(localStorage.getItem(TOKEN_KEY)).toBe('tok-from-a-future-passkey')
  })
})

/* ---------------------------------------------------------------- sign in */
describe('ParentSignIn', () => {
  const fill = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } })
  it('signs in with a username and calls onDone only after the server accepts', async () => {
    let release
    routes['POST /api/auth/login'] = () => new Promise((r) => { release = () => r(json(200, { token: 'tok-1' })) })
    const onDone = vi.fn()
    render(<ParentSignIn onDone={onDone} />)
    const id = screen.getByLabelText('Username or email')
    expect(id.getAttribute('autocomplete')).toBe('username webauthn') // room for passkeys later
    expect(screen.getByLabelText('Password').getAttribute('autocomplete')).toBe('current-password')
    fill('Username or email', 'demoparent'); fill('Password', 'demo-password-2027')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('button', { name: 'One moment…' })).toHaveProperty('disabled', true)
    expect(onDone).not.toHaveBeenCalled()
    release()
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1))
  })
  it('a wrong password shows the server message in an alert and stays put', async () => {
    routes['POST /api/auth/login'] = json(401, { error: 'Wrong username, email or password' })
    const onDone = vi.fn()
    render(<ParentSignIn onDone={onDone} />)
    fill('Username or email', 'demoparent'); fill('Password', 'nope-nope')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Wrong username, email or password')
    expect(onDone).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Sign in' })).toHaveProperty('disabled', false)
  })
  it('offline reads as human copy, never "Failed to fetch"', async () => {
    routes['POST /api/auth/login'] = offline
    render(<ParentSignIn onDone={vi.fn()} />)
    fill('Username or email', 'demoparent'); fill('Password', 'demo-password-2027')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toMatch(/You are offline or the server cannot be reached/)
    expect(alert.textContent).not.toMatch(/Failed to fetch/)
  })
  it('creates a parent account (role parent, optional username) and validates the username first', async () => {
    routes['POST /api/auth/register'] = json(201, { token: 'tok-2' })
    const onDone = vi.fn()
    render(<ParentSignIn onDone={onDone} />)
    fireEvent.click(screen.getByRole('button', { name: 'New here? Create a parent account' }))
    expect(screen.getByText(/children do not make accounts/)).toBeTruthy()
    fill('Your name', 'Demo Parent Two'); fill(/^Email/, 'parent2.demo@easygeez.com'); fill(/^Username \(optional\)/, '2bad'); fill('Password (8 or more characters)', 'demo-password-2027')
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/starts with a letter/)
    expect(calls.length).toBe(0)
    fill(/^Username \(optional\)/, 'DemoParent2')
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(calls[0].body).toEqual({ name: 'Demo Parent Two', email: 'parent2.demo@easygeez.com', password: 'demo-password-2027', role: 'parent', username: 'demoparent2' })
  })
})

/* --------------------------------------------------------------- kid form */
describe('KidForm', () => {
  it('asks only for a name, an avatar and an optional age range', () => {
    const { container } = render(<KidForm onSave={vi.fn()} />)
    const fields = [...container.querySelectorAll('input, select, textarea')]
    expect(fields.filter((f) => f.type !== 'radio').map((f) => f.tagName)).toEqual(['INPUT', 'SELECT'])
    expect(fields.filter((f) => f.type === 'radio').length).toBe(12)
    expect(container.querySelector('input[type=email], input[type=date], input[type=file], input[type=tel]')).toBe(null)
    expect(container.textContent).not.toMatch(/birthday is|date of birth|photo|phone|address|last name is/i)
    expect(screen.getByText('A range, not a birthday. It helps a teacher pick the right class.')).toBeTruthy()
  })
  it('saves a cleaned profile; a rejected name never reaches the server', async () => {
    const onSave = vi.fn().mockResolvedValue()
    render(<KidForm onSave={onSave} />)
    fireEvent.change(screen.getByLabelText(/First name or nickname/), { target: { value: 'kid@easygeez.com' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add child' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/not an email address/)
    expect(onSave).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/First name or nickname/), { target: { value: ' Demo Kid A ' } })
    fireEvent.click(screen.getByLabelText('Kokeb the star'))
    fireEvent.change(screen.getByLabelText(/Age range/), { target: { value: '6-7' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add child' }))
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ name: 'Demo Kid A', avatar: 'kokeb', ageBand: '6-7' }))
  })
  it('editing starts from the saved profile; a server error is shown and the form stays usable', async () => {
    const onSave = vi.fn().mockRejectedValue(Object.assign(new Error('Profile limit reached'), { status: 400 }))
    render(<KidForm initial={KID_A} onSave={onSave} onCancel={vi.fn()} />)
    expect(screen.getByLabelText(/First name or nickname/).value).toBe('Demo Kid A')
    expect(screen.getByLabelText('Anbessa the lion').checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Profile limit reached')
    expect(screen.getByRole('button', { name: 'Save changes' })).toHaveProperty('disabled', false)
  })
})

/* -------------------------------------------------------------- dashboard */
describe('ParentDashboard', () => {
  const signIn = () => localStorage.setItem(TOKEN_KEY, 'tok-1')
  beforeEach(signIn)

  it('loading, then the list of children (requests carry the bearer token)', async () => {
    routes['GET /api/auth/me'] = json(200, ME)
    routes['GET /api/classroom/parents/kids'] = json(200, { kids: [{ ...KID_A, classCount: 1 }, { ...KID_B, classCount: 0 }] })
    routes['GET /api/classroom/parents/kids/k1'] = json(200, DETAIL_A)
    render(<ParentDashboard onSignedOut={vi.fn()} />)
    expect(screen.getByRole('status').textContent).toBe('Loading your children…')
    const list = await screen.findByTestId('kid-list')
    // The row also says when the child meets next; a child in no class asks for nothing.
    expect(await within(list).findByText('Next class:')).toBeTruthy()
    const [a, b] = within(list).getAllByRole('button').map((x) => x.textContent.replace(/\s+/g, ' '))
    expect(a).toMatch(/^Demo Kid AAges 6 to 7 · 1 classNext class: Sat, Tir 1, 2019 \(Jan 9, 2027\) .*your timeView$/)
    expect(b).toBe('Demo Kid BAge not given · 0 classesView') // B = the child's initial (aria-hidden)
    expect(within(list).getByTestId('dual-date').textContent).toBe('Tir 1, 2019 (Jan 9, 2027)')
    expect(calls.map((c) => c.key).sort()).toEqual(['GET /api/auth/me', 'GET /api/classroom/parents/kids', 'GET /api/classroom/parents/kids/k1'])
    expect(screen.getByText('demoparent')).toBeTruthy()
    expect(calls.every((c) => c.auth === 'Bearer tok-1')).toBe(true)
  })

  it('empty: invites the parent to add a first child, then create -> details', async () => {
    let kids = []
    routes['GET /api/auth/me'] = json(200, ME)
    routes['GET /api/classroom/parents/kids'] = () => json(200, { kids })
    routes['POST /api/children'] = (body) => { kids = [{ ...KID_B, ...body, classCount: 0 }]; return json(201, { child: { ...KID_B, ...body } }) }
    routes['GET /api/classroom/parents/kids/k2'] = json(200, DETAIL_B)
    render(<ParentDashboard onSignedOut={vi.fn()} />)
    expect(within(await screen.findByTestId('kids-empty')).getByText('No children yet')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Add a child' }))
    fireEvent.change(screen.getByLabelText(/First name or nickname/), { target: { value: 'Demo Kid B' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add child' }))
    const details = await screen.findByTestId('kid-details')
    expect(calls.find((c) => c.key === 'POST /api/children').body).toEqual({ name: 'Demo Kid B', avatar: 'anbessa', ageBand: '' })
    expect(within(details).getByRole('heading', { level: 2 }).textContent).toBe('Demo Kid B')
    expect(within(details).getByTestId('classes-empty').textContent).toMatch(/is not in a class yet/)
    expect(within(details).getByTestId('kid-progress').textContent).toMatch(/No progress has been shared yet/)
  })

  it('the open child is in the address: Back returns to the list, a refresh stays', async () => {
    routes['GET /api/auth/me'] = json(200, ME)
    routes['GET /api/classroom/parents/kids'] = json(200, { kids: [{ ...KID_A, classCount: 1 }] })
    routes['GET /api/classroom/parents/kids/k1'] = json(200, DETAIL_A)
    const { unmount } = render(<ParentDashboard onSignedOut={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: /Demo Kid A/ }))
    await screen.findByTestId('kid-details')
    expect(window.location.search).toBe('?child=k1')
    unmount()
    render(<ParentDashboard onSignedOut={vi.fn()} />) // a refresh
    await screen.findByTestId('kid-details')
    window.history.back()
    expect(await screen.findByTestId('kid-list')).toBeTruthy()
    expect(window.location.search).toBe('')
  })

  it('offline: human copy with a retry that recovers', async () => {
    routes['GET /api/auth/me'] = offline
    routes['GET /api/classroom/parents/kids'] = offline
    render(<ParentDashboard onSignedOut={vi.fn()} />)
    expect((await screen.findByRole('alert')).textContent).toMatch(/You are offline or the server cannot be reached/)
    routes['GET /api/auth/me'] = json(200, ME)
    routes['GET /api/classroom/parents/kids'] = json(200, { kids: [{ ...KID_A, classCount: 1 }] })
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('kid-list')).toBeTruthy()
  })

  it('server error: an alert with retry, including a 403', async () => {
    routes['GET /api/auth/me'] = json(200, ME)
    routes['GET /api/classroom/parents/kids'] = json(500, { error: 'Something went wrong' })
    const { unmount } = render(<ParentDashboard onSignedOut={vi.fn()} />)
    expect((await screen.findByRole('alert')).textContent).toMatch(/Something went wrong/)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    unmount()
    routes['GET /api/classroom/parents/kids'] = json(403, { error: 'Parent account required' })
    render(<ParentDashboard onSignedOut={vi.fn()} />)
    expect((await screen.findByRole('alert')).textContent).toMatch(/Parent account required/)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
  })

  it('an expired session goes back to sign-in; Sign out clears the token', async () => {
    routes['GET /api/auth/me'] = json(401, { error: 'Invalid or expired token' })
    routes['GET /api/classroom/parents/kids'] = json(401, { error: 'Invalid or expired token' })
    const onSignedOut = vi.fn()
    const { unmount } = render(<ParentDashboard onSignedOut={onSignedOut} />)
    await waitFor(() => expect(onSignedOut).toHaveBeenCalled())
    expect(localStorage.getItem(TOKEN_KEY)).toBe(null)
    unmount()
    signIn()
    routes['GET /api/auth/me'] = json(200, ME)
    routes['GET /api/classroom/parents/kids'] = json(200, { kids: [] })
    const out = vi.fn()
    render(<ParentDashboard onSignedOut={out} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }))
    expect(out).toHaveBeenCalled()
    expect(localStorage.getItem(TOKEN_KEY)).toBe(null)
  })
})

describe('KidList', () => {
  it('opens a child and offers "add another" until the limit', () => {
    const onOpen = vi.fn()
    const { rerender } = render(<KidList kids={[{ ...KID_A, classCount: 2 }]} onOpen={onOpen} onAdd={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: /Demo Kid A/ }))
    expect(onOpen).toHaveBeenCalledWith('k1')
    expect(screen.getByText(/2 classes/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add another child' })).toBeTruthy()
    rerender(<KidList kids={Array.from({ length: 12 }, (_, i) => ({ ...KID_A, id: `k${i}`, classCount: 0 }))} onOpen={onOpen} onAdd={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Add another child' })).toBe(null)
  })
})

/* ------------------------------------------------------------ kid details */
describe('KidDetails', () => {
  beforeEach(() => localStorage.setItem(TOKEN_KEY, 'tok-1'))
  const mount = (props = {}) => render(<KidDetails kidId="k1" onBack={vi.fn()} onRemoved={vi.fn()} onSignedOut={vi.fn()} {...props} />)

  it('shows the approval when the parent comes back to the page, and survives a failed refresh', async () => {
    const seat = (v) => json(200, { ...DETAIL_A, classes: [{ ...DETAIL_A.classes[0], seat: v }] })
    routes['GET /api/classroom/parents/kids/k1'] = seat('pending')
    mount()
    await screen.findByTestId('seat-pending')
    routes['GET /api/classroom/parents/kids/k1'] = seat('approved')
    fireEvent(document, new Event('visibilitychange'))
    await waitFor(() => expect(screen.queryByTestId('seat-pending')).toBe(null))
    routes['GET /api/classroom/parents/kids/k1'] = json(500, { error: 'down' })
    fireEvent(document, new Event('visibilitychange'))
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.getByTestId('kid-details')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBe(null)
  })

  it('shows the profile, progress, class schedule (Ethiopian date first) and the class link', async () => {
    routes['GET /api/classroom/parents/kids/k1'] = json(200, DETAIL_A)
    mount()
    expect(screen.getByRole('status').textContent).toBe('Loading this profile…')
    const details = await screen.findByTestId('kid-details')
    expect(within(details).getByRole('heading', { level: 2 }).textContent).toBe('Demo Kid A')
    expect(details.textContent).toContain('Ages 6 to 7 · Anbessa the lion')
    const progress = within(details).getByTestId('kid-progress')
    expect(progress.textContent).toContain('Letters learned56')
    expect(progress.textContent).toContain('Journey steps9 of 80')
    expect(progress.textContent).toMatch(/Last update: Tahsas 30, 2019 \(.*2027\)/)
    const card = within(details).getByTestId('class-card')
    expect(within(card).getByRole('heading', { level: 3 }).textContent).toBe('DEMO Saturday Beginners')
    const dates = within(card).getAllByTestId('dual-date').map((d) => d.textContent)
    expect(dates[0]).toMatch(/^(Tahsas 30|Tir 1), 2019 \(/) // 9 Jan 2027 17:00Z in the viewer's zone
    expect(card.textContent).toContain('Minutes practiced92')
    expect(card.textContent).toContain('Accuracy85%')
    expect(card.textContent).toContain('Homework done1 of 2') // done of ALL homework set, never "1 of 0"
    expect(within(card).getByTestId('homework-missing').textContent).toBe('1 homework assignment is past its due date.')
    const link = within(card).getByTestId('class-link')
    expect(link.getAttribute('href')).toBe('https://meet.google.com/demo-fake-link')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(link.textContent).toContain('Open Google Meet')
    expect(card.textContent).not.toContain('meet.google.com') // a labelled button, not a raw URL
    // heading order: h2 (child) -> h3 (sections / class) -> h4 (within a class)
    expect([...details.querySelectorAll('h2,h3,h4')].map((h) => h.tagName)).toEqual(['H2', 'H3', 'H4', 'H4', 'H3', 'H3'])
  })

  it('no schedule, no link, no practice: each says so plainly; an unsafe link is never rendered', async () => {
    routes['GET /api/classroom/parents/kids/k1'] = json(200, { ...DETAIL_A, classes: [{ ...CLASS, next: null, week: { ...CLASS.week, minutes: 0, accuracy: null } }] })
    const { unmount } = mount()
    const card = await screen.findByTestId('class-card')
    expect(card.textContent).toContain('No class is scheduled yet. The teacher sets the schedule.')
    expect(card.textContent).toContain('No practice has synced this week.')
    expect(card.textContent).toContain('AccuracyNo answers yet')
    unmount()
    routes['GET /api/classroom/parents/kids/k1'] = json(200, { ...DETAIL_A, classes: [{ ...CLASS, next: { ...CLASS.next, meeting: { ...CLASS.next.meeting, joinUrl: 'javascript:alert(1)' } } }] })
    const second = mount()
    const card2 = await screen.findByTestId('class-card')
    expect(within(card2).queryByTestId('class-link')).toBe(null)
    expect(card2.textContent).toContain('The teacher has not added the class link yet.')
    second.unmount()
    // An https link on a host the server does not allow is not rendered either.
    routes['GET /api/classroom/parents/kids/k1'] = json(200, { ...DETAIL_A, classes: [{ ...CLASS, next: { ...CLASS.next, meeting: { ...CLASS.next.meeting, joinUrl: 'https://example.com/class' } } }] })
    const third = mount()
    expect(within(await screen.findByTestId('class-card')).queryByTestId('class-link')).toBe(null)
    third.unmount()
    // Homework: everything turned in reads "1 of 1"; none set says so; an older server without `total` still adds up.
    for (const [homework, text] of [[{ total: 1, done: 1, due: 0, missing: 0 }, 'Homework done1 of 1'], [{ total: 0, done: 0, due: 0, missing: 0 }, 'Homework doneNone set yet'], [{ done: 1, due: 2, missing: 1 }, 'Homework done1 of 4'], [{ total: 3, done: 1, due: 0, missing: 2 }, '2 homework assignments are past their due date.']]) {
      routes['GET /api/classroom/parents/kids/k1'] = json(200, { ...DETAIL_A, classes: [{ ...CLASS, homework }] })
      const m = mount()
      expect((await screen.findByTestId('class-card')).textContent).toContain(text)
      m.unmount()
    }
  })

  it('edit: saves through PATCH and shows the new name', async () => {
    let detail = DETAIL_A
    routes['GET /api/classroom/parents/kids/k1'] = () => json(200, detail)
    routes['PATCH /api/children/k1'] = (body) => { detail = { ...DETAIL_A, kid: { ...KID_A, ...body } }; return json(200, { child: detail.kid }) }
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }))
    fireEvent.change(screen.getByLabelText(/First name or nickname/), { target: { value: 'Demo Kid Abel' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 2 }).textContent).toBe('Demo Kid Abel'))
    expect(calls.find((c) => c.key === 'PATCH /api/children/k1').body).toEqual({ name: 'Demo Kid Abel', avatar: 'anbessa', ageBand: '6-7' })
  })

  it('remove: asks first, says what is deleted, and only then deletes', async () => {
    routes['GET /api/classroom/parents/kids/k1'] = json(200, DETAIL_A)
    routes['DELETE /api/children/k1'] = json(200, { ok: true })
    const onRemoved = vi.fn()
    mount({ onRemoved })
    fireEvent.click(await screen.findByRole('button', { name: 'Remove profile' }))
    const confirm = screen.getByTestId('remove-confirm')
    expect(confirm.textContent).not.toMatch(/photo/) // no photo on this profile: the warning does not mention one
    expect(confirm.textContent).toMatch(/This cannot be undone/)
    expect(calls.some((c) => c.key.startsWith('DELETE'))).toBe(false)
    fireEvent.click(within(confirm).getByRole('button', { name: 'Keep profile' }))
    expect(screen.queryByTestId('remove-confirm')).toBe(null)
    fireEvent.click(screen.getByRole('button', { name: 'Remove profile' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove Demo Kid A' }))
    await waitFor(() => expect(onRemoved).toHaveBeenCalled())
  })

  it('remove failing (offline) says so and does not pretend it worked', async () => {
    routes['GET /api/classroom/parents/kids/k1'] = json(200, DETAIL_A)
    routes['DELETE /api/children/k1'] = offline
    const onRemoved = vi.fn()
    mount({ onRemoved })
    fireEvent.click(await screen.findByRole('button', { name: 'Remove profile' }))
    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove Demo Kid A' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/You are offline/)
    expect(onRemoved).not.toHaveBeenCalled()
  })

  it('join a class by code: shows the one-time device code once', async () => {
    let detail = { ...DETAIL_A, classes: [] }
    routes['GET /api/classroom/parents/kids/k1'] = () => json(200, detail)
    routes['POST /api/classroom/parents/kids/k1/classes'] = () => { detail = DETAIL_A; return json(201, { class: { code: 'AB12CD', name: CLASS.name }, linkCode: 'ABCDEFGHJK', linkCodeExpiresAt: CLASS.linkCodeExpiresAt }) }
    mount()
    const form = await screen.findByTestId('join-class')
    fireEvent.click(within(form).getByRole('button', { name: 'Join class' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Type the class code from the teacher.')
    fireEvent.change(within(form).getByLabelText('Class code from the teacher'), { target: { value: 'ab12cd' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Join class' }))
    expect((await screen.findByTestId('link-code')).textContent).toBe('ABCDE-FGHJK')
    expect(calls.find((c) => c.key === 'POST /api/classroom/parents/kids/k1/classes').body).toEqual({ code: 'AB12CD' })
    expect(screen.getByTestId('device-box').textContent).toMatch(/works once, for 7 days/)
    expect(screen.getByTestId('device-box').textContent).toMatch(/already shares with a class.*type this code anyway.*do not need to stop sharing first/)
  })

  it('a wrong class code shows the server message', async () => {
    routes['GET /api/classroom/parents/kids/k1'] = json(200, { ...DETAIL_A, classes: [] })
    routes['POST /api/classroom/parents/kids/k1/classes'] = json(404, { error: 'No class with that code. Check it with the teacher.' })
    mount()
    const form = await screen.findByTestId('join-class')
    fireEvent.change(within(form).getByLabelText('Class code from the teacher'), { target: { value: 'ZZZZZZ' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Join class' }))
    expect((await screen.findByRole('alert')).textContent).toBe('No class with that code. Check it with the teacher.')
  })

  it('make a new device code; leave a class after confirming', async () => {
    let detail = DETAIL_A
    routes['GET /api/classroom/parents/kids/k1'] = () => json(200, detail)
    routes['POST /api/classroom/parents/kids/k1/classes/AB12CD/link-code'] = json(200, { linkCode: 'ZZZZZYYYYY', linkCodeExpiresAt: CLASS.linkCodeExpiresAt })
    routes['DELETE /api/classroom/parents/kids/k1/classes/AB12CD'] = () => { detail = { ...DETAIL_A, classes: [] }; return json(200, { ok: true }) }
    mount()
    fireEvent.click(await screen.findByRole('button', { name: 'Make a new code' }))
    expect((await screen.findByTestId('link-code')).textContent).toBe('ZZZZZ-YYYYY')
    fireEvent.click(screen.getByRole('button', { name: 'Leave this class' }))
    expect(calls.some((c) => c.key.startsWith('DELETE'))).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Yes, leave class' }))
    expect(await screen.findByTestId('classes-empty')).toBeTruthy()
  })

  it('load errors: offline with retry; a profile that is gone has no retry', async () => {
    routes['GET /api/classroom/parents/kids/k1'] = offline
    const { unmount } = mount()
    expect((await screen.findByRole('alert')).textContent).toMatch(/You are offline/)
    routes['GET /api/classroom/parents/kids/k1'] = json(200, DETAIL_A)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('kid-details')).toBeTruthy()
    unmount()
    routes['GET /api/classroom/parents/kids/k1'] = json(404, { error: 'Child not found' })
    mount()
    expect((await screen.findByRole('alert')).textContent).toBe('This child profile is no longer here.')
    expect(screen.queryByRole('button', { name: 'Try again' })).toBe(null)
  })
})

/* ------------------------------------------------------------ wiring / off */
describe('the parent area is off unless switched on', () => {
  it('the route falls back to "not found" and is neither prerendered nor in the sitemap', () => {
    const page = read('website/src/pages/Parent.jsx')
    expect(page).toMatch(/useState\(API_URL \? null : false\)/)
    expect(page).toMatch(/if \(on === false\) return fallback/)
    expect(page).toMatch(/noindex/)
    expect(read('website/src/App.jsx')).toContain('<Route path="/parent" element={<Parent fallback={<NotFound />} />} />')
    expect(read('website/src/routeMeta.js')).not.toContain("'/parent'")
    expect(read('website/public/sitemap.xml')).not.toContain('/parent')
    // The menu lists /parent only when the server switch is on, and nothing at all without an API.
    const nav = read('website/src/components.jsx')
    expect(nav).toContain('if (!API_URL) return []')
    expect(nav).toContain("...(parents ? [{ to: '/parent', label: 'Parent sign in' }] : [])")
    expect(nav).toContain("if (role === 'parent' && parents)")
    // The third is the early tap on Sign in, which asks the server first.
    expect(nav).toContain("navigate((await classroomEnabled()) ? '/parent' : '/classes')")
    expect(nav.match(/['"]\/parent['"]/g)).toHaveLength(3) // only those three
  })
  it('no workflow sets VITE_API_URL', () => {
    const dir = path.join(ROOT, '.github', 'workflows')
    for (const f of fs.readdirSync(dir)) expect(fs.readFileSync(path.join(dir, f), 'utf8'), f).not.toMatch(/VITE_API_URL\s*[:=]/)
  })
  it('the parent screens carry no prices, payment or review copy (this slice has no tuition)', () => {
    const src = read('website/src/parent/ParentArea.jsx') + read('website/src/pages/Parent.jsx')
    expect(src).not.toMatch(/\$\d|stripe|tuition|invoice|checkout|\bstars?\b rating|testimonial/i)
  })
})
