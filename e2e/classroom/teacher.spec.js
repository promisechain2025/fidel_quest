/* Teacher side, on the website, classroom ON: finding the dashboard, the
   tabs of an open class, and Back / refresh. */
import { test, expect } from '@playwright/test'
import { SITE, PASSWORD, MEET_URL, setOnlySession } from './helpers.js'

test('a teacher finds the dashboard from the teachers page, and a wrong password is announced', async ({ page }) => {
  await page.goto(`${SITE}/teachers`)
  await page.getByRole('link', { name: 'Sign in or create an account' }).click()
  await expect(page).toHaveURL(`${SITE}/classes`)
  await page.getByLabel('Email').fill('teacher.demo@easygeez.com')
  await page.getByLabel('Password').fill('not-the-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(/wrong/i)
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
  await page.getByRole('button', { name: 'Delete class' }).click()
  await page.getByRole('button', { name: 'Keep the class' }).click()

  await page.goBack()
  await expect(page.getByRole('heading', { level: 1, name: 'Your classes' })).toBeVisible()
  await expect(page.getByRole('button', { name: /DEMO Saturday Beginners/ })).toBeVisible()
})
