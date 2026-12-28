/* Parent side, on the website, classroom ON: sign in, add / edit / remove a
   child, and one child's details (progress, class, schedule, class link). */
import { test, expect } from '@playwright/test'
import { SITE, API, MEET_URL, PASSWORD, parentSignIn, setOnlySession, shot } from './helpers.js'

test.describe.configure({ mode: 'serial' })

test('the Parents link and page exist because the classroom is on', async ({ page }) => {
  await page.goto(`${SITE}/`)
  await page.getByRole('button', { name: 'Open menu' }).click()
  await page.getByRole('link', { name: 'Parent sign in' }).click()
  await expect(page).toHaveURL(`${SITE}/parent`)
  await expect(page.getByRole('heading', { level: 1, name: 'Parent account' })).toBeVisible()
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
  await shot(page, 'web-01-parent-sign-in')
})

test('sign-in: wrong password, offline, then success by username', async ({ page, context }) => {
  await parentSignIn(page)
  await expect(page.getByTestId('parent-dashboard')).toBeVisible()
  await page.getByRole('button', { name: 'Sign out' }).click()

  await page.getByLabel('Username or email').fill('demoparent')
  await page.getByLabel('Password').fill('not-the-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('Wrong username, email or password')
  await shot(page, 'web-02-sign-in-wrong-password')

  await context.setOffline(true)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('You are offline or the server cannot be reached')
  await shot(page, 'web-03-sign-in-offline')
  await context.setOffline(false)

  await page.getByRole('button', { name: 'New here? Create a parent account' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Create a parent account' })).toBeVisible()
  await shot(page, 'web-04-create-parent-account')
  await page.getByRole('button', { name: 'I already have an account' }).click()

  // The same account also signs in by email.
  await page.getByLabel('Username or email').fill('parent1.demo@easygeez.com')
  await page.getByLabel('Password').fill('demo-password-2027')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Your children' })).toBeVisible()
  await expect(page.getByTestId('kid-list').getByRole('button')).toHaveCount(2)
  await shot(page, 'web-05-dashboard-children')
})

test('create, edit and remove a child', async ({ page }) => {
  await parentSignIn(page)
  await page.getByRole('button', { name: 'Add another child' }).click()
  await expect(page.getByTestId('kid-form')).toBeVisible()
  await shot(page, 'web-06-add-child-form')

  // The form refuses an email address as a name, before any request.
  await page.getByLabel(/First name or nickname/).fill('kid@easygeez.com')
  await page.getByRole('button', { name: 'Add child' }).click()
  await expect(page.getByRole('alert')).toContainText('not an email address')
  await shot(page, 'web-07-add-child-validation')

  await page.getByLabel(/First name or nickname/).fill('Demo Kid C')
  await page.getByText('Kokeb the star').click()
  await page.getByLabel(/Age range/).selectOption('3-5')
  await page.getByRole('button', { name: 'Add child' }).click()

  const details = page.getByTestId('kid-details')
  await expect(details.getByRole('heading', { level: 2 })).toHaveText('Demo Kid C')
  await expect(details).toContainText('Ages 3 to 5 · Kokeb the star')
  await expect(page.getByTestId('classes-empty')).toContainText('is not in a class yet')
  await expect(page.getByTestId('kid-progress')).toContainText('No progress has been shared yet')
  await shot(page, 'web-08-child-details-empty')

  await page.getByRole('button', { name: 'Edit profile' }).click()
  await shot(page, 'web-09-edit-child')
  await page.getByLabel(/First name or nickname/).fill('Demo Kid Cee')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(details.getByRole('heading', { level: 2 })).toHaveText('Demo Kid Cee')

  // A wrong class code is explained, and nothing is joined.
  await page.getByLabel('Class code from the teacher').fill('ZZZZZZ')
  await page.getByRole('button', { name: 'Join class' }).click()
  await expect(page.getByRole('alert')).toHaveText('No class with that code. Check it with the teacher.')
  await shot(page, 'web-10-join-class-wrong-code')

  await page.getByRole('button', { name: 'Remove profile' }).click()
  await expect(page.getByTestId('remove-confirm')).toContainText('This cannot be undone')
  await shot(page, 'web-11-remove-child-confirm')
  await page.getByRole('button', { name: 'Yes, remove Demo Kid Cee' }).click()
  await expect(page.getByTestId('kid-list').getByRole('button')).toHaveCount(2)
  await expect(page.getByTestId('kid-list')).not.toContainText('Demo Kid C')
})

test("a child's details: progress, class, schedule and class link", async ({ page, request }) => {
  await setOnlySession(request, { startInMin: 3 * 24 * 60 })
  await parentSignIn(page)
  await page.getByRole('button', { name: /Demo Kid A/ }).click()

  const details = page.getByTestId('kid-details')
  await expect(details.getByRole('heading', { level: 2 })).toHaveText('Demo Kid A')
  await expect(page.getByTestId('kid-progress')).toContainText('Letters learned')
  await expect(page.getByTestId('kid-progress')).toContainText('56')

  const card = page.getByTestId('class-card')
  await expect(card.getByRole('heading', { level: 3 })).toHaveText('DEMO Saturday Beginners')
  // Ethiopian date first, Gregorian in the small label.
  await expect(card.getByTestId('dual-date').first()).toHaveText(/^(Meskerem|Tikimt|Hidar|Tahsas|Tir|Yekatit|Megabit|Miyazya|Ginbot|Sene|Hamle|Nehase|Pagume) \d{1,2}, \d{4} \(.+\d{4}\)$/)
  await expect(card).toContainText('Minutes practiced')
  const link = card.getByTestId('class-link')
  await expect(link).toHaveAttribute('href', MEET_URL)
  await expect(link).toContainText('Open Google Meet')
  await shot(page, 'web-12-child-details')

  await card.getByRole('button', { name: 'Make a new code' }).click()
  await expect(card.getByTestId('link-code')).toHaveText(/^[A-Z0-9]{5}-[A-Z0-9]{5}$/)
  await shot(page, 'web-13-device-code')

  // Another parent can not open this child, even with the id in hand.
  const kidId = await page.evaluate(async (api) => {
    const r = await fetch(`${api}/api/classroom/parents/kids`, { headers: { Authorization: `Bearer ${localStorage.getItem('egz.site.token')}` } })
    return (await r.json()).kids[0].id
  }, API)
  const other = await request.post(`${API}/api/auth/login`, { data: { login: 'demoparent2', password: 'demo-password-2027' } })
  const denied = await request.get(`${API}/api/classroom/parents/kids/${kidId}`, { headers: { authorization: `Bearer ${(await other.json()).token}` } })
  expect(denied.status()).toBe(404)
})

test('empty, loading, offline and error states of the dashboard', async ({ page, context }) => {
  // Empty: the second demo parent has no children yet.
  await parentSignIn(page, 'demoparent2')
  await expect(page.getByTestId('kids-empty')).toContainText('No children yet')
  await shot(page, 'web-14-dashboard-empty')

  // Loading: hold the list request open.
  // Hold the request until the loading state has been seen.
  let release
  const held = new Promise((r) => { release = r })
  await page.route('**/api/classroom/parents/kids', async (route) => { await held; await route.continue() })
  await page.reload()
  await expect(page.getByRole('status')).toHaveText('Loading your children…')
  await shot(page, 'web-15-dashboard-loading')
  release()
  await expect(page.getByTestId('kids-empty')).toBeVisible()
  await page.unroute('**/api/classroom/parents/kids')

  // Error: the server fails; the page says so and offers a retry.
  await page.route('**/api/classroom/parents/kids', (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"Something went wrong"}' }))
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Something went wrong')
  await shot(page, 'web-16-dashboard-error')
  await page.unroute('**/api/classroom/parents/kids')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByTestId('kids-empty')).toBeVisible()

  // Offline: human copy, and it recovers on retry.
  await page.route('**/api/**', (route) => route.abort('internetdisconnected'))
  await page.getByRole('button', { name: 'Add a child' }).click()
  await page.getByLabel(/First name or nickname/).fill('Demo Kid D')
  await page.getByRole('button', { name: 'Add child' }).click()
  await expect(page.getByRole('alert')).toContainText('You are offline or the server cannot be reached')
  await shot(page, 'web-17-add-child-offline')
  await page.unroute('**/api/**')
  await context.clearCookies()
})

test("the teacher's parent link carries the class code to the join form", async ({ page }) => {
  await page.goto(`${SITE}/parent?new=1&join=ZZ99ZZ`)
  await expect(page.getByRole('heading', { name: 'Create a parent account' })).toBeVisible()
  await page.getByRole('button', { name: 'I already have an account' }).click()
  await page.getByLabel('Username or email').fill('demoparent')
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByTestId('class-invite')).toContainText('code is ready')
  await page.getByRole('button', { name: /Demo Kid B/ }).click()
  await expect(page.getByLabel('Class code from the teacher')).toHaveValue('ZZ99ZZ')

  // Back closes an open form, not the child.
  await page.getByRole('button', { name: 'Edit profile' }).click()
  await expect(page.getByTestId('kid-form')).toBeVisible()
  await page.goBack()
  await expect(page.getByTestId('kid-form')).toHaveCount(0)
  await expect(page.getByTestId('kid-details')).toBeVisible()
})
