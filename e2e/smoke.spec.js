/* The one end-to-end test CI runs today: the app boots in a real browser
   with no API configured, shows its home, and throws nothing. */
import { test, expect } from '@playwright/test'

test('smoke: the app home loads', async ({ page }) => {
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.goto('/')

  await expect(page).toHaveTitle(/eGeez/)
  await expect(page.locator('#root')).not.toBeEmpty()
  await expect(page.getByText('eGeez', { exact: true }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next' })).toBeVisible()
  expect(errors).toEqual([])
})
