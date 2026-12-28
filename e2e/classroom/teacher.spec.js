/* Teacher side, on the website, classroom ON: finding the dashboard, the
   tabs of an open class, and Back / refresh. */
import { test, expect } from '@playwright/test'
import { SITE, PASSWORD, MEET_URL, setOnlySession } from './helpers.js'

test('a teacher finds the dashboard from the teachers page, and a wrong password is announced', async ({ page }) => {
  await page.goto(`${SITE}/teachers`)
  await page.getByRole('link', { name: 'Create a teacher account' }).click()
  await expect(page.getByRole('heading', { name: 'Create a teacher account' })).toBeVisible()
  await page.goBack()
  await page.getByRole('link', { name: 'I have an account: sign in' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Teacher dashboard' })).toBeVisible()
  await page.getByLabel('Email').fill('teacher.demo@easygeez.com')
  await page.getByLabel('Password').fill('not-the-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(/wrong/i)
  await expect(page.getByLabel('Password')).toBeFocused()
  await expect(page.getByLabel('Password')).toHaveAttribute('aria-invalid', 'true')
})

test('an open class: students first, tabs, refresh and Back', async ({ page, request }) => {
  await setOnlySession(request, { startInMin: 3 * 24 * 60 })
  await page.goto(`${SITE}/classes`)
  await page.getByLabel('Email').fill('teacher.demo@easygeez.com')
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('button', { name: /DEMO Saturday Beginners/ }).click()

  await expect(page.getByRole('heading', { level: 2, name: 'DEMO Saturday Beginners' })).toBeFocused()
  await expect(page.getByRole('heading', { name: /Live roster/ })).toBeInViewport()
  await expect(page.getByTestId('next-class').getByRole('link')).toHaveAttribute('href', MEET_URL)

  await page.getByRole('tab', { name: 'Schedule' }).click()
  await expect(page.getByTestId('class-schedule')).toBeVisible()
  await page.reload()
  await expect(page.getByTestId('class-schedule')).toBeVisible() // the tab survives a refresh
  await page.getByRole('tab', { name: 'Schedule' }).press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Invite' })).toBeFocused()
  await expect(page.getByRole('button', { name: 'Copy invite link' })).toBeVisible()

  // Deleting asks first, in the page.
  await page.getByText('Class settings').click()
  await page.getByRole('button', { name: 'Delete class' }).click()
  await page.getByRole('button', { name: 'Keep the class' }).click()
  await expect(page.getByRole('button', { name: 'Delete class' })).toBeFocused()

  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Your classes' })).toBeFocused()
  await expect(page.getByRole('button', { name: /DEMO Saturday Beginners/ })).toBeVisible()
})

test('someone who signs in on the other page lands in the right place', async ({ page }) => {
  await page.goto(`${SITE}/parent`)
  await page.getByLabel('Username or email').fill('teacher.demo@easygeez.com')
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page).toHaveURL(`${SITE}/classes`)
  await expect(page.getByRole('heading', { level: 1, name: 'Your classes' })).toBeVisible()
})

test('short screens: every menu link can be reached, and a jump link works twice', async ({ page }) => {
  await page.setViewportSize({ width: 667, height: 375 }) // a phone on its side
  await page.goto(`${SITE}/teachers`)
  await page.getByRole('button', { name: 'Open menu' }).click()
  const menu = page.getByRole('dialog', { name: 'Menu' })
  for (const name of ['Home', 'For teachers', 'Help', 'Teacher sign in']) {
    const link = menu.getByRole('link', { name, exact: true })
    await link.scrollIntoViewIfNeeded()
    await expect(link).toBeInViewport({ ratio: 0.9 })
  }
  await page.keyboard.press('Escape')
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.getByRole('link', { name: 'Questions' }).click()
    await expect(page.getByRole('heading', { name: 'Teacher FAQ' })).toBeInViewport()
  }
})

test('the help request on the teachers page sends every field, with the message left empty', async ({ page }) => {
  let sent = null
  await page.route('**/api/contact', async (route) => { sent = route.request().postDataJSON(); await route.continue() })
  await page.goto(`${SITE}/teachers#request`)
  await page.getByLabel('Your name').fill('Demo Teacher')
  await page.getByLabel('Email').fill('teacher.demo@easygeez.com')
  await page.getByText('Add details about your class (optional)').click()
  await page.getByLabel('Parish / school').fill('Demo Parish')
  await page.getByLabel('About how many students?').fill('12')
  await page.getByRole('button', { name: 'Send', exact: true }).click()
  await expect(page.getByText('We have your message')).toBeVisible()
  expect(sent.message).toContain('Demo Parish')
  expect(sent.message).toContain('12')
})

test('turning a tablet with the menu open leaves the page usable', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 })
  await page.goto(`${SITE}/help`)
  await page.getByRole('button', { name: 'Open menu' }).click()
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeVisible()
  await page.setViewportSize({ width: 1180, height: 820 })
  await expect(page.getByRole('dialog', { name: 'Menu' })).toHaveCount(0)
  await page.getByRole('link', { name: 'Pricing' }).first().click()
  await expect(page).toHaveURL(/\/pricing$/)
})

test('homework starts from the next week of the plan', async ({ page }) => {
  await page.goto(`${SITE}/classes`)
  await page.getByLabel('Email or username').fill('teacher.demo@easygeez.com')
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await page.getByRole('button', { name: /DEMO Saturday/ }).click()
  await page.getByRole('tab', { name: 'Homework' }).click()
  await expect(page.getByLabel('Title')).toHaveValue(/^Week \d+ · /)
  await page.getByRole('button', { name: 'Change letters' }).click()
  await expect(page.locator('form[aria-label="Set homework"] button[aria-pressed="true"]')).toHaveCount(2)
  await page.getByRole('button', { name: 'Set homework' }).click()
  await expect(page.getByTestId('homework-made')).toContainText('is set. Now send the link')
  // A wrong date is changed in place; the homework is not deleted.
  await page.getByRole('button', { name: /^Change the due date of Week/ }).first().click()
  await page.getByLabel('New due date').fill('2027-02-06')
  await page.getByRole('button', { name: 'Save date' }).click()
  await expect(page.getByText('(Feb 6, 2027)')).toBeVisible()
  // Deleted homework is no longer offered for sending.
  const title = await page.getByTestId('homework-made').innerText()
  const week = /Week \d+/.exec(title)[0]
  await page.getByRole('button', { name: new RegExp(`^Delete homework ${week} `) }).click()
  await page.getByRole('button', { name: 'Yes, delete' }).click()
  await expect(page.getByTestId('homework-made')).toHaveCount(0)
  // Families who joined by link cannot see class times: the teacher is told.
  await page.getByRole('tab', { name: 'Invite' }).click()
  await expect(page.getByText('These families do not see class times')).toBeVisible()
})
