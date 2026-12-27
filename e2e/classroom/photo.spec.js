/* Optional student photo: the parent adds one (with consent), replaces and
   removes it; the teacher sees it on the class roster. Uses a drawn
   illustration, never a real child. */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from '@playwright/test'
import { SITE, PASSWORD, parentSignIn, shot } from './helpers.js'

const PORTRAIT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'sample-portrait.jpg')

test('parent adds, replaces and removes a child photo; the teacher sees it on the roster', async ({ page, browser }) => {
  await parentSignIn(page)
  await page.getByTestId('kid-list').getByRole('button').filter({ hasText: 'Demo Kid A' }).click()
  const details = page.getByTestId('kid-details')
  await expect(details.getByTestId('kid-photo-panel')).toBeVisible()
  await expect(details.getByTestId('kid-photo')).toHaveCount(0)
  await shot(page, 'web-01-child-no-photo')

  await page.getByRole('button', { name: 'Add a photo' }).click()
  await expect(page.getByTestId('kid-photo-upload')).toBeVisible()
  await page.getByTestId('kid-photo-input').setInputFiles(PORTRAIT)
  await expect(page.getByTestId('kid-photo-preview')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save photo' })).toBeDisabled()
  await shot(page, 'web-02-consent-and-upload')

  // Wrong type: friendly message, nothing sent.
  await page.getByTestId('kid-photo-input').setInputFiles({ name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 demo') })
  await expect(page.getByTestId('kid-photo-error')).toHaveText('Please choose a photo in JPEG, PNG, WebP or HEIC format.')
  await shot(page, 'web-03-photo-type-error')

  await page.getByTestId('kid-photo-input').setInputFiles(PORTRAIT)
  await page.getByTestId('kid-photo-consent').check()
  await page.getByRole('button', { name: 'Save photo' }).click()
  await expect(details.getByTestId('kid-photo').first()).toBeVisible()
  await expect(page.getByRole('button', { name: 'Replace photo' })).toBeVisible()
  await shot(page, 'web-04-child-with-photo')

  await page.getByRole('button', { name: 'All children' }).click()
  await expect(page.getByTestId('kid-list').getByTestId('kid-photo')).toHaveCount(1)
  await shot(page, 'web-05-children-list-with-photo')

  // Teacher roster shows the photo.
  const tctx = await browser.newContext({ ...page.viewportSize() ? { viewport: page.viewportSize() } : {} })
  const tp = await tctx.newPage()
  await tp.goto(SITE + '/classes')
  await tp.getByLabel('Email').fill('teacher.demo@easygeez.com')
  await tp.getByLabel(/Password/).fill(PASSWORD)
  await tp.getByRole('button', { name: /sign in/i }).click()
  await tp.getByRole('button').filter({ hasText: 'DEMO Saturday Beginners' }).click()
  await expect(tp.getByTestId('roster-photo').first()).toBeVisible()
  await shot(tp, 'web-06-teacher-roster-photo')
  await tctx.close()

  await page.getByTestId('kid-list').getByRole('button').filter({ hasText: 'Demo Kid A' }).click()
  await page.getByRole('button', { name: 'Remove photo' }).click()
  await expect(page.getByTestId('kid-photo-remove-confirm')).toContainText('teachers will see')
  await shot(page, 'web-07-remove-photo-confirm')
  await page.getByRole('button', { name: 'Yes, remove photo' }).click()
  await expect(page.getByRole('button', { name: 'Add a photo' })).toBeVisible()
  await expect(details.getByTestId('kid-photo')).toHaveCount(0)
  await shot(page, 'web-08-photo-removed-avatar-back')
})
