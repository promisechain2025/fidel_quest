/* Grown-ups > Practice report: the OPTIONAL connection to eGeez Academy.
   The eGeez app is a standalone kids' learning app; eGeez Academy is the
   website product. The entry is labelled optional, asks the network nothing
   until a grown-up presses Connect, connects with the parent's one-time
   code, and has a clear Disconnect. The teacher's class-code sharing stays
   exactly as it was. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import PracticeReport from '../PracticeReport'
import { loadSync } from '../../platform/practiceSync'
import { academyConnected } from '../../platform/classroomApi'

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
let routes
function mockApi() {
  globalThis.fetch = vi.fn(async (url, init = {}) => {
    const key = `${init.method || 'GET'} ${String(url).replace('http://api.test', '')}`
    const h = routes[key]
    if (!h) throw new TypeError('Failed to fetch')
    return typeof h === 'function' ? h(init.body ? JSON.parse(init.body) : undefined) : h
  })
}
const LINKED = { token: 'tok-new', classCode: 'AB12CD', className: 'DEMO Saturday Beginners', goalMin: 15, kid: { name: 'Demo Kid A', avatar: 'anbessa' } }
const academyCalls = () => globalThis.fetch.mock.calls.filter((c) => String(c[0]).includes('/api/classroom/'))
const openConnect = () => fireEvent.click(screen.getByRole('button', { name: 'Connect to eGeez Academy' }))

beforeEach(() => {
  localStorage.clear()
  vi.stubEnv('VITE_API_URL', 'http://api.test')
  routes = { 'GET /api/classroom/config': json(200, { classroomEnabled: true }) }
  mockApi()
})
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('optional eGeez Academy connection in the grown-ups report', () => {
  it('is absent with no API in the build (and nothing is fetched)', async () => {
    vi.stubEnv('VITE_API_URL', '')
    render(<PracticeReport />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('academy-connect')).toBe(null)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('unconnected: shows the optional entry and its "works fully without this" line, and asks the academy nothing', async () => {
    render(<PracticeReport />)
    const box = await screen.findByTestId('academy-connect')
    expect(box.textContent).toContain('Connect to eGeez Academy (optional)')
    expect(box.textContent).toContain('The app works fully without this.')
    expect(screen.queryByTestId('kid-link')).toBe(null) // the code box waits for a tap
    await new Promise((r) => setTimeout(r, 30))
    expect(academyCalls()).toEqual([])
    expect(screen.getByPlaceholderText('Class code')).toBeTruthy() // the existing class-code join is untouched
  })

  it('unconnected, even with the server flag on: still no academy request', async () => {
    localStorage.setItem('fq.classSync.v1', JSON.stringify({ code: 'OLD123', name: 'Demo Kid A', token: 'tok-old', pending: [], lastSyncAt: null }))
    render(<PracticeReport />)
    await screen.findByTestId('academy-connect')
    await new Promise((r) => setTimeout(r, 30))
    expect(academyCalls()).toEqual([])
    expect(screen.getByText('Sharing daily practice as Demo Kid A with class OLD123.')).toBeTruthy()
  })

  it('connect: a mistyped code is caught before any request', async () => {
    render(<PracticeReport />)
    await screen.findByTestId('academy-connect')
    openConnect()
    fireEvent.change(screen.getByLabelText('Code from the parent dashboard'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect', exact: true }))
    expect((await screen.findByRole('alert')).textContent).toBe('Type the 10-character code from the parent dashboard.')
    expect(globalThis.fetch.mock.calls.some((c) => String(c[0]).includes('/link'))).toBe(false)
  })

  it('connect: a good code connects the profile; connected: shows it, with Disconnect', async () => {
    routes['POST /api/classroom/link'] = (body) => { expect(body).toEqual({ code: 'ABCDEFGHJK' }); return json(201, LINKED) }
    routes['POST /api/practice/sync'] = json(200, { ok: true })
    render(<PracticeReport />)
    await screen.findByTestId('academy-connect')
    openConnect()
    fireEvent.change(screen.getByLabelText('Code from the parent dashboard'), { target: { value: 'abcde-fghjk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect', exact: true }))
    const done = await screen.findByTestId('academy-connected')
    expect(done.textContent).toContain('Connected to eGeez Academy.')
    expect(academyConnected()).toBe(true)
    expect(loadSync()).toMatchObject({ code: 'AB12CD', name: 'Demo Kid A', token: 'tok-new' })
    expect(screen.getByRole('button', { name: 'Disconnect from eGeez Academy' })).toBeTruthy()
    expect(await screen.findByText('Sharing daily practice as Demo Kid A with class AB12CD.')).toBeTruthy()
  })

  it('disconnect: ends the connection and removes the seat the parent code set up', async () => {
    routes['POST /api/classroom/link'] = json(201, LINKED)
    routes['POST /api/practice/sync'] = json(200, { ok: true })
    render(<PracticeReport />)
    await screen.findByTestId('academy-connect')
    openConnect()
    fireEvent.change(screen.getByLabelText('Code from the parent dashboard'), { target: { value: 'ABCDE-FGHJK' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect', exact: true }))
    await screen.findByTestId('academy-connected')
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect from eGeez Academy' }))
    await waitFor(() => expect(screen.queryByTestId('academy-connected')).toBe(null))
    expect(academyConnected()).toBe(false)
    expect(loadSync()).toBe(null)
    expect(screen.getByRole('button', { name: 'Connect to eGeez Academy' })).toBeTruthy()
    expect(screen.getByPlaceholderText('Class code')).toBeTruthy()
  })

  it('a profile that already shares with a class: connecting explains the move, disconnecting puts the sharing back', async () => {
    const old = JSON.stringify({ code: 'OLD123', name: 'Demo Kid A', token: 'tok-old', pending: [], lastSyncAt: null })
    localStorage.setItem('fq.classSync.v1', old)
    routes['POST /api/classroom/link'] = json(201, LINKED)
    routes['POST /api/practice/sync'] = json(200, { ok: true })
    render(<PracticeReport />)
    await screen.findByTestId('academy-connect')
    openConnect()
    expect(screen.getByTestId('kid-link-switch').textContent).toMatch(/already shares with class OLD123.*puts that sharing back/)
    fireEvent.change(screen.getByLabelText('Code from the parent dashboard'), { target: { value: 'ABCDE-FGHJK' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect', exact: true }))
    await screen.findByTestId('academy-connected')
    expect(loadSync()).toMatchObject({ code: 'AB12CD', token: 'tok-new' })
    fireEvent.click(screen.getByRole('button', { name: 'Disconnect from eGeez Academy' }))
    await screen.findByRole('button', { name: 'Connect to eGeez Academy' })
    expect(localStorage.getItem('fq.classSync.v1')).toBe(old)
    expect(await screen.findByText('Sharing daily practice as Demo Kid A with class OLD123.')).toBeTruthy()
  })

  it('a used or expired code, too many tries, and offline each say what to do', async () => {
    render(<PracticeReport />)
    await screen.findByTestId('academy-connect')
    openConnect()
    const go = async () => {
      fireEvent.change(screen.getByLabelText('Code from the parent dashboard'), { target: { value: 'ABCDE-FGHJK' } })
      fireEvent.click(screen.getByRole('button', { name: 'Connect', exact: true }))
    }
    routes['POST /api/classroom/link'] = json(404, { error: 'That code is not valid.' })
    await go()
    expect((await screen.findByRole('alert')).textContent).toMatch(/Codes work once and for 7 days\. Make a new one on the parent dashboard\./)
    routes['POST /api/classroom/link'] = json(429, { error: 'Too many requests' })
    await go()
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Too many tries. Wait a few minutes and try again.'))
    delete routes['POST /api/classroom/link']
    await go()
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('No connection. Try again when online.'))
    expect(loadSync()).toBe(null)
    expect(academyConnected()).toBe(false)
  })
})
