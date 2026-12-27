/* Grown-ups > Practice report: connecting this child profile to a class
   seat a parent set up on the website, with the one-time code. The entry
   only exists when the build has an API and the server has classroom on. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react'
import PracticeReport from '../PracticeReport'
import { loadSync } from '../../platform/practiceSync'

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

beforeEach(() => {
  localStorage.clear()
  vi.stubEnv('VITE_API_URL', 'http://api.test')
  routes = { 'GET /api/classroom/config': json(200, { classroomEnabled: true }) }
  mockApi()
})
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('parent-code entry in the grown-ups report', () => {
  it('is absent with no API in the build (and nothing is fetched)', async () => {
    vi.stubEnv('VITE_API_URL', '')
    render(<PracticeReport />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('kid-link')).toBe(null)
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('is absent while the server has the classroom switched off', async () => {
    routes['GET /api/classroom/config'] = json(200, { classroomEnabled: false })
    render(<PracticeReport />)
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('kid-link')).toBe(null)
    expect(screen.getByPlaceholderText('Class code')).toBeTruthy() // the existing join is untouched
  })

  it('a mistyped code is caught before any request', async () => {
    render(<PracticeReport />)
    await screen.findByTestId('kid-link')
    fireEvent.change(screen.getByLabelText('Code from the parent dashboard'), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect this device' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Type the 10-character code from the parent dashboard.')
    expect(globalThis.fetch.mock.calls.some((c) => String(c[0]).includes('/link'))).toBe(false)
  })

  it('a good code connects the profile and shows it as sharing with the class', async () => {
    routes['POST /api/classroom/link'] = (body) => { expect(body).toEqual({ code: 'ABCDEFGHJK' }); return json(201, LINKED) }
    routes['POST /api/practice/sync'] = json(200, { ok: true })
    render(<PracticeReport />)
    await screen.findByTestId('kid-link')
    fireEvent.change(screen.getByLabelText('Code from the parent dashboard'), { target: { value: 'abcde-fghjk' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect this device' }))
    expect(await screen.findByText('Sharing daily practice as Demo Kid A with class AB12CD.')).toBeTruthy()
    expect(loadSync()).toMatchObject({ code: 'AB12CD', name: 'Demo Kid A', token: 'tok-new' })
    expect(screen.getByTestId('kid-link-switch')).toBeTruthy() // still there, for a later change of device or class
  })

  it('a profile that already shares with a class still gets the code box, with the step explained', async () => {
    localStorage.setItem('fq.classSync.v1', JSON.stringify({ code: 'OLD123', name: 'Demo Kid A', token: 'tok-old', pending: [], lastSyncAt: null }))
    routes['POST /api/classroom/link'] = json(201, LINKED)
    routes['POST /api/practice/sync'] = json(200, { ok: true })
    render(<PracticeReport />)
    expect(await screen.findByText('Sharing daily practice as Demo Kid A with class OLD123.')).toBeTruthy()
    await screen.findByTestId('kid-link')
    expect(screen.getByTestId('kid-link-switch').textContent).toMatch(/already shares with class OLD123.*do not need to stop sharing first/)
    fireEvent.change(screen.getByLabelText('Code from the parent dashboard'), { target: { value: 'ABCDE-FGHJK' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect this device' }))
    expect(await screen.findByText('Sharing daily practice as Demo Kid A with class AB12CD.')).toBeTruthy()
    expect(loadSync()).toMatchObject({ code: 'AB12CD', token: 'tok-new' })
  })

  it('a used or expired code, too many tries, and offline each say what to do', async () => {
    render(<PracticeReport />)
    await screen.findByTestId('kid-link')
    const go = async () => {
      fireEvent.change(screen.getByLabelText('Code from the parent dashboard'), { target: { value: 'ABCDE-FGHJK' } })
      fireEvent.click(screen.getByRole('button', { name: 'Connect this device' }))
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
  })
})
