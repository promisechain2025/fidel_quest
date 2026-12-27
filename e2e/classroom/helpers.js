/* Shared helpers for the classroom end-to-end specs. Everything talks to
   the LOCAL demo API (api/scripts/devClassroom.js): fake accounts, fake
   kids ("Demo Kid A/B"), @easygeez.com addresses, a made-up class link. */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { wordsToNumber } from '../../src/platform/numberWords.js'

export const API = process.env.E2E_API_URL
export const APP = process.env.E2E_APP_URL
export const SITE = process.env.E2E_SITE_URL
export const PASSWORD = 'demo-password-2027' // api/scripts/seedClassroom.js DEMO.password
export const MEET_URL = 'https://meet.google.com/demo-fake-link'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const SHOTS = process.env.E2E_SHOTS ? path.resolve(HERE, '..', '..', process.env.E2E_SHOTS) : ''
/** Phone-size screenshot, only when E2E_SHOTS=<dir> is set (PR evidence).
    Website pages are captured whole; the app home is a long scrolling
    path, so there only the first screen (where the card sits) is kept. */
export async function shot(page, name) {
  if (!SHOTS) return
  await page.waitForTimeout(250) // let enter animations settle
  await page.screenshot({ path: path.join(SHOTS, `${name}.jpg`), type: 'jpeg', quality: 82, fullPage: name.startsWith('web-') })
}

async function call(request, method, url, { token, student, data } = {}) {
  const headers = { 'content-type': 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  if (student) headers.authorization = `Student ${student}`
  const res = await request.fetch(`${API}${url}`, { method, headers, data })
  const body = await res.json().catch(() => ({}))
  if (!res.ok()) throw new Error(`${method} ${url} -> ${res.status()} ${JSON.stringify(body)}`)
  return body
}

export async function apiLogin(request, login) {
  return (await call(request, 'POST', '/api/auth/login', { data: { login, password: PASSWORD } })).token
}

/** The demo teacher's class code. */
export async function demoClassCode(request) {
  const token = await apiLogin(request, 'teacher.demo@easygeez.com')
  const { classes } = await call(request, 'GET', '/api/practice/classes', { token })
  return { token, code: classes.find((c) => c.name.startsWith('DEMO')).code }
}

/** Replace the class schedule with one session starting `startInMin` from now. */
export async function setOnlySession(request, { startInMin, minutes = 60 }) {
  const { token, code } = await demoClassCode(request)
  const view = await call(request, 'GET', `/api/classroom/classes/${code}`, { token })
  for (const s of view.sessions || []) await call(request, 'DELETE', `/api/classroom/classes/${code}/sessions/${s.id}`, { token })
  const start = Date.now() + startInMin * 60000
  await call(request, 'POST', `/api/classroom/classes/${code}/sessions`, {
    token, data: { title: 'Saturday fidel class', startsAt: new Date(start).toISOString(), endsAt: new Date(start + minutes * 60000).toISOString(), timeZone: 'America/Chicago' },
  })
  return code
}

/** A fresh one-time device code for Demo Kid A, as the parent dashboard makes it. */
export async function newDeviceCode(request) {
  const parent = await apiLogin(request, 'demoparent')
  const { kids } = await call(request, 'GET', '/api/classroom/parents/kids', { token: parent })
  const kid = kids.find((k) => k.name === 'Demo Kid A')
  const detail = await call(request, 'GET', `/api/classroom/parents/kids/${kid.id}`, { token: parent })
  const classCode = detail.classes[0].code
  const { linkCode } = await call(request, 'POST', `/api/classroom/parents/kids/${kid.id}/classes/${classCode}/link-code`, { token: parent })
  return { linkCode, classCode }
}

/** Connect a "device" to Demo Kid A's seat the way the app does: the parent
    makes a one-time code, the device trades it for a student token. */
export async function linkDemoKidDevice(request) {
  const parent = await apiLogin(request, 'demoparent')
  const { kids } = await call(request, 'GET', '/api/classroom/parents/kids', { token: parent })
  const kid = kids.find((k) => k.name === 'Demo Kid A')
  const detail = await call(request, 'GET', `/api/classroom/parents/kids/${kid.id}`, { token: parent })
  const classCode = detail.classes[0].code
  const { linkCode } = await call(request, 'POST', `/api/classroom/parents/kids/${kid.id}/classes/${classCode}/link-code`, { token: parent })
  const linked = await call(request, 'POST', '/api/classroom/link', { data: { code: linkCode } })
  return { token: linked.token, classCode, name: linked.kid.name }
}

/** First-run flags that put the kids' app straight on its home screen. */
export async function appAtHome(context, sync = null) {
  await context.addInitScript((s) => {
    localStorage.setItem('fq.setup.v1', JSON.stringify({ done: true }))
    localStorage.setItem('fq.onboarded.v1', JSON.stringify({ langpick: true, placeoffer: true }))
    localStorage.setItem('fq.pack', 'am')
    if (s && !localStorage.getItem('fq.classSync.v1')) {
      localStorage.setItem('fq.classSync.v1', JSON.stringify(s))
      // A seat linked with the parent's one-time code: the profile is connected to eGeez Academy.
      if (!localStorage.getItem('fq.academyLink.v1')) localStorage.setItem('fq.academyLink.v1', JSON.stringify({ token: s.token, previous: null }))
    }
  }, sync && { code: sync.classCode, name: sync.name, token: sync.token, pending: [], lastSyncAt: null })
}

/** Pass the app's parental gate: hold two seconds, type the number shown in words. */
export async function passParentalGate(page) {
  const hold = page.getByText('Hold me')
  await hold.hover() // waits until the button has stopped moving (screens slide in)
  await page.mouse.down()
  await page.waitForTimeout(2300)
  await page.mouse.up()
  const words = await page.getByTestId('gate-words').textContent()
  for (const d of String(wordsToNumber(words))) await page.getByRole('button', { name: d, exact: true }).click()
  await page.getByRole('button', { name: 'OK', exact: true }).click()
}

export async function parentSignIn(page, login = 'demoparent') {
  await page.goto(`${SITE}/parent`)
  await page.getByLabel('Username or email').fill(login)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
}
