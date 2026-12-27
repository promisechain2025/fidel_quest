/* The class kid's "today's class" card: invisible unless the build has an
   API, the profile is in a class and the server flag is on; every state;
   Join only behind the parental gate and only inside the server's window;
   and nothing a kid screen must not show. */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, waitFor, fireEvent, cleanup, act } from '@testing-library/react'
import TodayClassCard from './TodayClassCard'
import { SYNC_KEY } from '../../platform/practiceSync'
import { TODAY_KEY } from '../../platform/classroomApi'
import { wordsToNumber } from '../../platform/numberWords'

const NOW = Date.parse('2027-01-09T17:05:00Z') // five minutes into class
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
const URL_ = 'https://meet.google.com/demo-fake-link'
const answer = ({ startIn = -5, link = true, url = true, session = true, serverNow = NOW } = {}) => {
  const start = NOW + startIn * 60000
  return {
    kid: { name: 'Demo Kid A', avatar: 'anbessa' }, class: { name: 'DEMO Saturday Beginners' },
    session: session ? { id: 's1', title: 'Saturday fidel class', startsAt: iso(start), endsAt: iso(start + 3600000), timeZone: 'America/Chicago' } : null,
    meeting: session && link ? { provider: 'meet', label: 'Google Meet', joinOpensAt: iso(start - 600000), joinClosesAt: iso(start + 3600000), requiresGrownUp: true, ...(url ? { joinUrl: URL_ } : {}) } : null,
    serverNow: iso(serverNow),
  }
}
const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

let today
let config
function mockApi() {
  globalThis.fetch = vi.fn(async (url) => {
    if (String(url).endsWith('/api/classroom/config')) return typeof config === 'function' ? config() : json(200, config)
    if (String(url).endsWith('/api/classroom/me/today')) return typeof today === 'function' ? today() : json(200, today)
    throw new Error(`unexpected request ${url}`)
  })
}
const joined = () => localStorage.setItem(SYNC_KEY, JSON.stringify({ code: 'AB12CD', name: 'Demo Kid A', token: 'tok-1', pending: [], lastSyncAt: null }))
// A grown-up connected this profile to eGeez Academy with the parent's one-time code.
const connected = () => { joined(); localStorage.setItem('fq.academyLink.v1', JSON.stringify({ token: 'tok-1', previous: null })) }
const clockNow = () => NOW
const mount = (props = {}) => render(<TodayClassCard now={clockNow} {...props} />)

beforeEach(() => {
  localStorage.clear()
  vi.stubEnv('VITE_API_URL', 'http://api.test')
  config = { classroomEnabled: true, meetingHosts: ['zoom.us', 'meet.google.com'] }
  today = answer()
  mockApi()
})
afterEach(() => { cleanup(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

describe('hidden unless everything is on', () => {
  it('no API in the build: renders nothing and makes no request', async () => {
    vi.stubEnv('VITE_API_URL', '')
    connected()
    const { container } = mount()
    await new Promise((r) => setTimeout(r, 20))
    expect(container.innerHTML).toBe('')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('child not in a class: renders nothing and makes no request', async () => {
    const { container } = mount()
    await new Promise((r) => setTimeout(r, 20))
    expect(container.innerHTML).toBe('')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('server flag off: renders nothing and never asks for the class', async () => {
    config = { classroomEnabled: false }
    connected()
    const { container } = mount()
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(1))
    await new Promise((r) => setTimeout(r, 20))
    expect(container.innerHTML).toBe('')
    expect(globalThis.fetch.mock.calls.map((c) => String(c[0]))).toEqual(['http://api.test/api/classroom/config'])
  })

  it('joined with the teacher class code only, flag on: renders nothing and asks the academy nothing', async () => {
    joined()
    const { container } = mount()
    await new Promise((r) => setTimeout(r, 30))
    expect(container.innerHTML).toBe('')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('an academy connection for another seat token does not count', async () => {
    joined()
    localStorage.setItem('fq.academyLink.v1', JSON.stringify({ token: 'tok-other', previous: null }))
    const { container } = mount()
    await new Promise((r) => setTimeout(r, 30))
    expect(container.innerHTML).toBe('')
    expect(globalThis.fetch).not.toHaveBeenCalled()
  })

  it('seat removed (401): the card goes away', async () => {
    today = () => json(401, { error: 'Unknown student token' })
    connected()
    const { container } = mount()
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(container.innerHTML).toBe(''))
  })
})

describe('states', () => {
  beforeEach(connected)

  it('loading, then the class with the Ethiopian date first and a small Gregorian label', async () => {
    let release
    today = () => new Promise((r) => { release = () => r(json(200, answer())) })
    mount()
    expect(await screen.findByText('Looking up your class...')).toBeTruthy()
    release()
    const card = await screen.findByTestId('today-class')
    await waitFor(() => expect(card.textContent).toContain("Today's class"))
    expect(card.textContent).toContain('DEMO Saturday Beginners')
    // 9 Jan 2027 is Tahsas 31 (or Tir 1), 2019 in the Ethiopian calendar.
    const date = screen.getByTestId('today-class-date')
    expect(date.textContent).toMatch(/^(Tahsas|Tir) \d{1,2}, 2019$/)
    expect(date.nextElementSibling.textContent).toMatch(/2027/)
    expect(date.compareDocumentPosition(date.nextElementSibling) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(date.nextElementSibling.className).toContain('text-[11px]')
  })

  it('Join open: a Join button, and the link is nowhere on the screen', async () => {
    mount()
    const join = await screen.findByTestId('today-class-join')
    expect(join.textContent).toBe('Join class')
    expect(join.tagName).toBe('BUTTON')
    const card = screen.getByTestId('today-class')
    expect(card.innerHTML).not.toContain('meet.google.com')
    expect(card.querySelector('a')).toBe(null)
    expect(screen.getByText('A grown-up opens the class with you.')).toBeTruthy()
  })

  it('before the window: says when Join opens, no button', async () => {
    today = answer({ startIn: 120, url: false })
    mount()
    expect(await screen.findByText(/^Join opens at /)).toBeTruthy()
    expect(screen.queryByTestId('today-class-join')).toBe(null)
  })

  it('a class on another day reads "Next class"', async () => {
    today = answer({ startIn: 3 * 24 * 60, url: false })
    mount()
    await screen.findByText(/^Join opens at /)
    expect(screen.getByTestId('today-class').textContent).toContain('Next class')
    expect(screen.getByTestId('today-class').textContent).not.toContain("Today's class")
  })

  it('class time but the teacher has not set a link', async () => {
    today = answer({ link: false })
    mount()
    expect(await screen.findByText('Your teacher has not added the class link yet.')).toBeTruthy()
    expect(screen.queryByTestId('today-class-join')).toBe(null)
  })

  it('nothing scheduled (empty state)', async () => {
    today = answer({ session: false })
    mount()
    expect(await screen.findByText('No class is planned yet.')).toBeTruthy()
    expect(screen.getByTestId('today-class').textContent).toContain('DEMO Saturday Beginners')
  })

  it('class over', async () => {
    today = answer({ startIn: -61, url: false })
    mount()
    expect(await screen.findByText('Class is over for today. Well done!')).toBeTruthy()
  })

  it('a wrong device clock cannot open Join early: the server clock decides', async () => {
    // Device says class has started; the server says it is two hours away.
    today = answer({ startIn: -5, url: false, serverNow: NOW - 125 * 60000 })
    mount()
    expect(await screen.findByText(/^Join opens at /)).toBeTruthy()
    expect(screen.queryByTestId('today-class-join')).toBe(null)
  })

  it('offline with a saved class: shows it with a last-updated note, no Join, and retries', async () => {
    localStorage.setItem(TODAY_KEY, JSON.stringify({ code: 'AB12CD', at: NOW - 3600000, offset: 0, data: answer({ url: false }) }))
    today = () => { throw new TypeError('Failed to fetch') }
    mount()
    expect(await screen.findByText(/No connection\. Go online to join\./)).toBeTruthy()
    // "Last updated": Ethiopian date first, small Gregorian label, then the time.
    const updated = screen.getByTestId('today-class-updated')
    expect(updated.textContent).toMatch(/^ Last updated: (Tahsas|Tir) \d{1,2}, 2019 \(.*2027\), \d{1,2}:\d{2}/)
    expect(updated.querySelector('small').textContent).toMatch(/^\(.*2027\)$/)
    expect(screen.getByTestId('today-class').textContent).toContain('DEMO Saturday Beginners')
    expect(screen.queryByTestId('today-class-join')).toBe(null)
    today = answer()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('today-class-join')).toBeTruthy()
  })

  it('offline with nothing saved', async () => {
    today = () => { throw new TypeError('Failed to fetch') }
    mount()
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('No connection. Your class will show when you are online.')
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })

  it('server error with nothing saved, then recovery on retry', async () => {
    today = () => json(500, { error: 'Something went wrong' })
    mount()
    expect((await screen.findByRole('alert')).textContent).toContain('Could not load your class.')
    expect(screen.getByTestId('today-class').textContent).not.toContain('Something went wrong')
    today = answer()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByTestId('today-class-join')).toBeTruthy()
  })
})

describe('class link safety', () => {
  it('a link on a host the server does not allow never gets a Join button', async () => {
    connected()
    today = { ...answer(), meeting: { ...answer().meeting, joinUrl: 'https://example.com/not-a-class' } }
    mount()
    expect(await screen.findByText('Your teacher has not added the class link yet.')).toBeTruthy()
    expect(screen.queryByTestId('today-class-join')).toBe(null)
  })

  it('brings itself into view while loading, not only once loaded', async () => {
    connected()
    const seen = []
    const real = Element.prototype.scrollIntoView
    Element.prototype.scrollIntoView = function scrollIntoView() { seen.push(this.textContent) }
    try {
      let release
      const held = new Promise((r) => { release = r })
      today = async () => { await held; return json(200, answer()) }
      mount()
      await screen.findByText('Looking up your class...')
      await waitFor(() => expect(seen.some((t) => t.includes('Looking up your class...'))).toBe(true))
      release()
      await screen.findByTestId('today-class-join')
    } finally { Element.prototype.scrollIntoView = real }
  })
})

describe('network manners', () => {
  it('asks once on mount with the default clock - no request loop across re-renders', async () => {
    connected()
    today = answer({ serverNow: Date.now(), startIn: 0 })
    const { rerender } = render(<TodayClassCard />)
    await screen.findByTestId('today-class')
    for (let i = 0; i < 5; i++) rerender(<TodayClassCard />)
    await new Promise((r) => setTimeout(r, 150))
    const asked = globalThis.fetch.mock.calls.filter((c) => String(c[0]).endsWith('/me/today')).length
    expect(asked).toBeLessThanOrEqual(2) // 1, or 2 under StrictMode-style double effects
  })
})

describe('Join sits behind the parental gate', () => {
  beforeEach(connected)

  async function passGate() {
    // Hold two seconds, then type the number shown in words - the same way
    // ParentalGate.test.jsx does it.
    vi.useFakeTimers()
    fireEvent.pointerDown(screen.getByText('Hold me'))
    act(() => { vi.advanceTimersByTime(2100) })
    vi.useRealTimers()
    const n = wordsToNumber(screen.getByTestId('gate-words').textContent)
    for (const d of String(n)) fireEvent.click(screen.getByRole('button', { name: d }))
    fireEvent.click(screen.getByRole('button', { name: 'OK' }))
  }

  it('tapping Join opens the gate, not the link; "Not now" closes it', async () => {
    const open = vi.fn()
    mount({ open })
    fireEvent.click(await screen.findByTestId('today-class-join'))
    const dialog = screen.getByRole('dialog')
    expect(dialog.getAttribute('aria-modal')).toBe('true')
    expect(dialog.textContent).toContain('A grown-up does this part.')
    expect(dialog.innerHTML).not.toContain('meet.google.com')
    expect(open).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }))
    expect(screen.queryByRole('dialog')).toBe(null)
    expect(open).not.toHaveBeenCalled()
  })

  it('passing the gate opens the class link once', async () => {
    const open = vi.fn()
    mount({ open })
    fireEvent.click(await screen.findByTestId('today-class-join'))
    await passGate()
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1))
    expect(open).toHaveBeenCalledWith(URL_)
    expect(screen.queryByRole('dialog')).toBe(null)
  })
})

describe('kid-safe', () => {
  it('never shows prices, payment, reviews, emails or a raw link in any state', async () => {
    connected()
    const states = [answer(), answer({ startIn: 120, url: false }), answer({ link: false }), answer({ session: false }), answer({ startIn: -61, url: false })]
    for (const s of states) {
      today = { ...s, price: '$20', tuition: 'due', review: '5 stars', kid: { ...s.kid, email: 'kid@example.com' } }
      localStorage.removeItem('fq.classroomCfg.v1')
      const { container, unmount } = mount()
      await screen.findByTestId('today-class')
      await waitFor(() => expect(container.textContent).not.toContain('Looking up'))
      expect(container.textContent).not.toMatch(/\$|price|tuition|pay|review|star|@|https?:|www\./i)
      expect(container.querySelector('a')).toBe(null)
      unmount()
    }
  })
})
