/* Kid side, in the app, classroom ON: the "today's class" card on the home
   screen of a child a grown-up connected to a class, and its Join button
   behind the parental gate. */
import { test, expect } from '@playwright/test'
import { APP, MEET_URL, appAtHome, linkDemoKidDevice, passParentalGate, setOnlySession, shot } from './helpers.js'

test.describe.configure({ mode: 'serial' })

const KID_UNSAFE = /\$|price|tuition|pay|review|https?:|www\.|meet\.google/i
let sync

test.beforeAll(async ({ request }) => { sync = await linkDemoKidDevice(request) })

test('a child who is not in a class sees no card and the app asks the class API nothing', async ({ page, context }) => {
  await appAtHome(context)
  const asked = []
  page.on('request', (r) => { if (r.url().includes('/api/classroom/me/')) asked.push(r.url()) })
  await page.goto(APP)
  await expect(page.getByRole('button', { name: 'Open backpack' })).toBeVisible()
  await page.waitForTimeout(800)
  await expect(page.getByTestId('today-class')).toHaveCount(0)
  expect(asked).toEqual([])
})

test("today's class: Join opens the class only after the grown-up check", async ({ page, context, request }) => {
  await setOnlySession(request, { startInMin: -5 })
  await appAtHome(context, sync)
  // The class link is fake, so nothing may really go there: record what the
  // app asks the browser to open instead of opening it.
  await context.addInitScript(() => { window.__opened = []; window.open = (url) => { window.__opened.push(String(url)); return null } })
  await page.goto(APP)

  const card = page.getByTestId('today-class')
  await expect(card).toContainText("Today's class")
  await expect(card).toContainText('DEMO Saturday Beginners')
  // Ethiopian date first, then the small Gregorian label.
  await expect(card.getByTestId('today-class-date')).toHaveText(/^[A-Z][a-z]+ \d{1,2}, \d{4}$/)
  await expect(card.getByTestId('today-class-date').locator('xpath=following-sibling::p[1]')).toHaveText(/\d{4}/)
  expect(await card.innerText()).not.toMatch(KID_UNSAFE)
  await expect(card.locator('a')).toHaveCount(0)
  await shot(page, 'app-01-today-class-join-open')

  await card.getByTestId('today-class-join').click()
  const gate = page.getByRole('dialog', { name: 'Grown-up check' })
  await expect(gate).toContainText('A grown-up does this part.')
  expect(await gate.innerText()).not.toMatch(KID_UNSAFE)
  expect(await page.evaluate(() => window.__opened)).toEqual([]) // nothing opened yet
  await shot(page, 'app-02-join-grown-up-check')

  await passParentalGate(page)
  await expect.poll(() => page.evaluate(() => window.__opened)).toEqual([MEET_URL])
  await expect(gate).toHaveCount(0)
})

test('before the window there is no Join button; it says when Join opens', async ({ page, context, request }) => {
  await setOnlySession(request, { startInMin: 90 })
  await appAtHome(context, sync)
  await page.goto(APP)
  const card = page.getByTestId('today-class')
  await expect(card).toContainText(/Join opens at /)
  await expect(card.getByTestId('today-class-join')).toHaveCount(0)
  expect(await card.innerText()).not.toMatch(KID_UNSAFE)
  await shot(page, 'app-03-today-class-before-join')
})

test('loading, no class, no link, error and offline states', async ({ page, context, request }) => {
  await setOnlySession(request, { startInMin: -5 })
  await appAtHome(context, sync)
  const TODAY = '**/api/classroom/me/today'
  const card = page.getByTestId('today-class')
  const now = Date.now()
  const iso = (ms) => new Date(ms).toISOString()
  const base = { kid: { name: 'Demo Kid A', avatar: 'anbessa' }, class: { name: 'DEMO Saturday Beginners' }, serverNow: iso(now) }
  // Each step adds a newer mock for the same URL; Playwright uses the newest,
  // so no real answer can slip in between two steps.
  const answer = (body) => (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

  // Loading
  // Hold the request until the loading state has been seen.
  let release
  const held = new Promise((r) => { release = r })
  await page.route(TODAY, async (route) => { await held; await route.continue() })
  await page.goto(APP)
  await expect(card).toContainText('Looking up your class...')
  await shot(page, 'app-04-today-class-loading')
  release()
  await expect(card.getByTestId('today-class-join')).toBeVisible()

  // Nothing scheduled
  await page.route(TODAY, answer({ ...base, session: null, meeting: null }))
  await page.reload()
  await expect(card).toContainText('No class is planned yet.')
  await shot(page, 'app-05-today-class-none')

  // Class time, but the teacher has not set a link
  await page.route(TODAY, answer({ ...base, session: { id: 's', title: 'Saturday fidel class', startsAt: iso(now - 300000), endsAt: iso(now + 3300000), timeZone: 'America/Chicago' }, meeting: null }))
  await page.reload()
  await expect(card).toContainText('Your teacher has not added the class link yet.')
  await shot(page, 'app-06-today-class-no-link')

  // Offline with the last answer saved: times shown, no Join
  await page.route(TODAY, (route) => route.abort('internetdisconnected'))
  await page.reload()
  await expect(card).toContainText('No connection. Go online to join.')
  await expect(card.getByTestId('today-class-join')).toHaveCount(0)
  await shot(page, 'app-07-today-class-offline')

  // Server trouble with the last answer saved: says so, no Join
  await page.route(TODAY, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Something went wrong"}' }))
  await page.reload()
  await expect(card).toContainText('Could not refresh your class.')
  await expect(card.getByTestId('today-class-join')).toHaveCount(0)
  await shot(page, 'app-08-today-class-error-saved')

  // Server error with nothing saved
  await page.evaluate(() => localStorage.removeItem('fq.classToday.v1'))
  await page.reload()
  await expect(card.getByRole('alert')).toContainText('Could not load your class.')
  await shot(page, 'app-09-today-class-error')

  // Offline with nothing saved; Try again asks once more; back online it recovers
  let refused = 0
  await page.route(TODAY, (route) => { refused += 1; return route.abort('internetdisconnected') })
  await page.evaluate(() => localStorage.removeItem('fq.classToday.v1'))
  await page.reload()
  await expect(card.getByRole('alert')).toContainText('No connection. Your class will show when you are online.')
  await shot(page, 'app-10-today-class-offline-empty')
  const before = refused
  await card.getByRole('button', { name: 'Try again' }).click()
  await expect.poll(() => refused).toBeGreaterThan(before)
  await expect(card.getByRole('alert')).toContainText('No connection.')
  await page.unroute(TODAY)
  await page.reload()
  await expect(card.getByTestId('today-class-join')).toBeVisible()
})
