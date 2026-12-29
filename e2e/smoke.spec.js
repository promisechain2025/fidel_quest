/* The classroom-off end-to-end tests CI runs: the app boots in a real browser
   with no API configured, shows its home, and throws nothing; and the tightened
   screens stay usable on narrow phones. */
import { test, expect } from '@playwright/test'
import { passParentalGate } from './classroom/helpers.js'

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

// Narrow phones: nothing a finger must hit may be under 44px, the practice
// table may not lose a column, and no Backpack word may be cut in the middle.
const LANGS = ['en', 'de', 'it', 'sv', 'nl', 'no', 'fr']

async function openApp(page, width, lang = 'en') {
  await page.setViewportSize({ width, height: 640 })
  await page.addInitScript((id) => {
    localStorage.setItem('fq.setup.v1', JSON.stringify({ done: true }))
    localStorage.setItem('fq.onboarded.v1', JSON.stringify({ langpick: true, placeoffer: true }))
    localStorage.setItem('fq.scope.v1', 'all')
    localStorage.setItem('fq.lang', id)
    sessionStorage.setItem('fq.webtrial.paywallShown', '1')
  }, lang)
  await page.goto('/?seedprogress=1')
  await page.getByRole('button', { name: 'Open backpack' }).click()
}

async function expectFingerSized(page, testId, atLeast) {
  const buttons = page.getByTestId(testId).locator('button')
  await expect(buttons.first()).toBeVisible()
  expect(await buttons.count()).toBeGreaterThanOrEqual(atLeast)
  const small = await buttons.evaluateAll((els) => els
    .map((el) => `${el.textContent} ${el.offsetWidth}x${el.offsetHeight}`)
    .filter((_, i) => { const r = els[i].getBoundingClientRect(); return r.width < 43.99 || r.height < 43.99 }))
  expect(small, `${testId} buttons under 44px`).toEqual([])
}

for (const width of [320, 360, 375]) {
  test(`narrow phone ${width}px: buttons stay finger-sized and the practice table fits`, async ({ page }) => {
    await openApp(page, width)
    await page.getByRole('button', { name: 'Explorer', exact: true }).click()
    await page.waitForTimeout(600)
    await expectFingerSized(page, 'explore-vowels', 7)
    await expectFingerSized(page, 'explore-families', 33)

    await openApp(page, width)
    await page.getByRole('button', { name: 'My Name', exact: true }).click()
    await page.waitForTimeout(600)
    await expectFingerSized(page, 'name-vowels', 7)
    await expectFingerSized(page, 'name-keys', 33)

    await openApp(page, width)
    await page.getByRole('button', { name: 'Parents', exact: true }).click()
    await passParentalGate(page)
    await page.getByTestId('open-practice-report').click()
    await page.waitForTimeout(600)
    await expectFingerSized(page, 'goal-picker', 6)
    // The widest goal, and a day with every column filled in.
    await page.getByTestId('goal-picker').getByRole('radio', { name: '90' }).click()
    const table = page.getByTestId('report-table')
    const over = await table.evaluate((el) => {
      const cells = el.querySelectorAll('tbody tr')[0].children
      ;['12-29', '120/90', '45′', '12', '188', '100%', '24', '3'].forEach((v, i) => { cells[i].textContent = v })
      const box = el.closest('.overflow-x-auto')
      return box.scrollWidth - box.clientWidth
    })
    expect(over, 'practice table px cut off').toBeLessThanOrEqual(0)
  })
}

for (const lang of LANGS) {
  test(`narrow phone 320px: Backpack labels break only between words or at a hyphen (${lang})`, async ({ page }) => {
    await openApp(page, 320, lang)
    await page.waitForTimeout(600)
    const cut = await page.getByTestId('backpack-label').evaluateAll((els) => els.flatMap((el) => {
      const node = el.firstChild
      const text = node.data
      // Last box: a letter after a soft hyphen also reports the drawn hyphen.
      const topOf = (i) => { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); return [...r.getClientRects()].at(-1)?.top ?? 0 }
      const bad = []
      for (let i = 1; i < text.length; i++) {
        if (/[\s\u00AD-]/.test(text[i - 1]) || /[\s\u00AD]/.test(text[i])) continue
        if (topOf(i) - topOf(i - 1) > 4) bad.push(`${text.slice(0, i)}|${text.slice(i)}`)
      }
      return bad
    }))
    expect(cut, 'labels cut inside a word').toEqual([])
  })
}
