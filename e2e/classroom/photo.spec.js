/* Optional student photo: the parent adds one (with consent), replaces and
   removes it; the teacher sees it on the class roster. Uses a drawn
   illustration, never a real child. */
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from '../../api/node_modules/sharp/dist/index.mjs'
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
  await tp.setViewportSize({ width: 375, height: 812 }) // a small phone
  await tp.getByRole('button').filter({ hasText: 'DEMO Saturday Beginners' }).click()
  const rosterPhoto = tp.getByTestId('roster-photo').filter({ visible: true }).first()
  await expect(rosterPhoto).toBeVisible()
  // Big enough to recognise a child on a phone (48-56 px), alt = the nickname.
  const box = await rosterPhoto.boundingBox()
  expect(box.width).toBeGreaterThanOrEqual(48)
  expect(box.width).toBeLessThanOrEqual(56)
  await expect(rosterPhoto).toHaveAttribute('alt', 'Demo Kid A')
  await expect(tp.getByRole('heading', { name: 'Live roster · 1 student' })).toBeVisible()
  // Nothing is cut off sideways on a phone.
  expect(await tp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await rosterPhoto.scrollIntoViewIfNeeded()
  await shot(tp, 'web-06-teacher-roster-photo')

  // Tap the photo: a larger view opens; Esc closes it and focus returns.
  const opener = tp.getByRole('button', { name: "See Demo Kid A's photo larger" }).filter({ visible: true }).first()
  await opener.click()
  const lightbox = tp.getByTestId('roster-photo-lightbox')
  await expect(lightbox).toBeVisible()
  const large = await tp.getByTestId('roster-photo-large').boundingBox()
  expect(large.width).toBeGreaterThanOrEqual(200)
  await expect(lightbox.getByRole('button', { name: 'Close' })).toBeFocused()
  // Viewport only: a full-page capture repeats the sticky header over the fixed dialog.
  if (process.env.E2E_SHOTS) {
    await tp.waitForTimeout(250)
    await tp.screenshot({ path: path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', process.env.E2E_SHOTS), 'web-09-teacher-roster-photo-enlarged.jpg'), type: 'jpeg', quality: 82 })
  }
  await tp.keyboard.press('Escape')
  await expect(lightbox).toHaveCount(0)
  await expect(opener).toBeFocused()
  await opener.click()
  await expect(lightbox).toBeVisible()
  await lightbox.getByRole('button', { name: 'Close' }).click()
  await expect(lightbox).toHaveCount(0)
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

test('a large phone photo is shrunk in the browser before upload', async ({ page }) => {
  await parentSignIn(page)
  await page.getByTestId('kid-list').getByRole('button').filter({ hasText: 'Demo Kid A' }).click()
  await page.getByRole('button', { name: /^(Add a photo|Replace photo)$/ }).click()
  // A 4032 x 3024 JPEG of about 12 MB, like a phone camera photo (random pixels, not a person).
  const w = 4032
  const h = 3024
  const px = Buffer.alloc(w * h * 3)
  for (let i = 0; i < px.length; i++) px[i] = Math.floor(Math.random() * 256)
  const big = await sharp(px, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 95 }).toBuffer()
  expect(big.length).toBeGreaterThan(5 * 1024 * 1024)
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'egeez-photo-'))
  const bigPath = path.join(dir, 'phone-photo.jpg')
  await fs.writeFile(bigPath, big)
  await page.getByTestId('kid-photo-input').setInputFiles(bigPath)
  await page.getByTestId('kid-photo-consent').check()
  const uploads = []
  await page.route(/\/photo$/, async (route) => {
    const r = route.request()
    if (r.method() === 'PUT') uploads.push({ size: r.postDataBuffer()?.length ?? -1, type: r.headers()['content-type'] })
    await route.continue()
  })
  const sent = page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('/photo'))
  await page.getByRole('button', { name: 'Save photo' }).click()
  const req = await sent
  await req.response()
  expect(uploads).toHaveLength(1)
  expect(uploads[0].size).toBeGreaterThan(0)
  expect(uploads[0].size).toBeLessThan(1024 * 1024) // the 12 MB original was shrunk
  expect(uploads[0].type).toBe('image/jpeg')
  await expect(page.getByTestId('kid-details').getByTestId('kid-photo').first()).toBeVisible()
  await page.getByRole('button', { name: 'Remove photo' }).click()
  await page.getByRole('button', { name: 'Yes, remove photo' }).click()
  await expect(page.getByRole('button', { name: 'Add a photo' })).toBeVisible()
})
