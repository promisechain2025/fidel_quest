/* Second review round: seat approval by the teacher, stored class consent,
   session revocation, audit rows removed with the account, the photo
   consent version, and mail that is awaited. In-memory store. */
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../app.js'
import { store } from '../store.js'
import { practiceStore } from '../practiceStore.js'
import { classroomStore } from '../classroomStore.js'
import { appConfigStore } from '../appConfigStore.js'
import { auditStore } from '../auditStore.js'
import { photoStore } from '../photoStore.js'
import { _resetRateLimits } from '../middleware.js'
import { testOutbox } from '../mailer.js'
import { PHOTO_CONSENT_VERSION } from '../photoService.js'
import { CLASS_CONSENT_VERSION } from '../routes/classroom.js'

const app = createApp()
beforeEach(async () => {
  store._reset(); practiceStore._reset(); classroomStore._reset(); appConfigStore._reset(); auditStore._reset(); photoStore._reset(); _resetRateLimits()
  await appConfigStore.set('classroom.enabled', true)
})
const auth = (tok) => ({ Authorization: `Bearer ${tok}` })

async function account(email, role = 'parent') {
  const res = await request(app).post('/api/auth/register').send({ name: 'Demo Grown-up', email, password: 'longenough1', role })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  await request(app).post('/api/auth/verify').send({ token: store._peekVerifyToken(email) })
  return res.body.token
}
async function setup() {
  const parent = await account('parent.r2@example.com')
  const teacher = await account('teacher.r2@example.com', 'teacher')
  const other = await account('teacher2.r2@example.com', 'teacher')
  const code = (await request(app).post('/api/practice/classes').set(auth(teacher)).send({ name: 'DEMO Class', goalMin: 15 })).body.class.code
  await request(app).post(`/api/classroom/classes/${code}/sessions`).set(auth(teacher)).send({ title: 'Class', startsAt: new Date(Date.now() + 86400000).toISOString(), endsAt: new Date(Date.now() + 90000000).toISOString(), timeZone: 'America/Chicago' })
  await request(app).put(`/api/classroom/classes/${code}/meeting`).set(auth(teacher)).send({ provider: 'meet', joinUrl: 'https://meet.google.com/demo-fake-link' })
  const kid = (await request(app).post('/api/children').set(auth(parent)).send({ name: 'Demo Kid R' })).body.child
  return { parent, teacher, other, code, kid }
}
const join = (parent, kidId, code) => request(app).post(`/api/classroom/parents/kids/${kidId}/classes`).set(auth(parent)).send({ code })
const detail = async (parent, kidId) => (await request(app).get(`/api/classroom/parents/kids/${kidId}`).set(auth(parent))).body.classes[0]

test('a new seat waits for the teacher: no device code and no class link until approved', async () => {
  const { parent, teacher, other, code, kid } = await setup()
  const res = await join(parent, kid.id, code)
  assert.equal(res.status, 201)
  assert.equal(res.body.seat, 'pending')
  assert.equal(res.body.linkCode, undefined)

  const e = await classroomStore.findEnrollment(kid.id, code)
  assert.equal(e.consentVersion, CLASS_CONSENT_VERSION)
  assert.ok(e.consentAt && !Number.isNaN(Date.parse(e.consentAt)))

  let c = await detail(parent, kid.id)
  assert.equal(c.seat, 'pending')
  assert.equal(c.next.meeting?.joinUrl, undefined, 'no class link while pending')
  assert.ok(c.next.session, 'the class time is still shown')
  assert.equal((await request(app).post(`/api/classroom/parents/kids/${kid.id}/classes/${code}/link-code`).set(auth(parent))).status, 409)
  assert.equal((await join(parent, kid.id, code)).body.seat, 'pending')

  const seats = await request(app).get(`/api/classroom/classes/${code}/seats`).set(auth(teacher))
  assert.equal(seats.status, 200)
  assert.deepEqual(seats.body.seats.map((s) => [s.name, s.seat]), [['Demo Kid R', 'pending']])
  const sid = seats.body.seats[0].studentId
  assert.equal((await request(app).get(`/api/classroom/classes/${code}/seats`).set(auth(other))).status, 404)
  assert.equal((await request(app).post(`/api/classroom/classes/${code}/seats/${sid}/approve`).set(auth(other))).status, 404)
  assert.equal((await request(app).post(`/api/classroom/classes/${code}/seats/${sid}/approve`).set(auth(parent))).status, 403)

  assert.equal((await request(app).post(`/api/classroom/classes/${code}/seats/${sid}/approve`).set(auth(teacher))).status, 200)
  c = await detail(parent, kid.id)
  assert.equal(c.seat, 'active')
  assert.equal(c.next.meeting.joinUrl, 'https://meet.google.com/demo-fake-link')
  const lc = await request(app).post(`/api/classroom/parents/kids/${kid.id}/classes/${code}/link-code`).set(auth(parent))
  assert.equal(lc.status, 200)
  const linked = await request(app).post('/api/classroom/link').send({ code: lc.body.linkCode })
  assert.equal(linked.status, 201)
})

test('a declined seat shows no class link; asking again puts it back to waiting', async () => {
  const { parent, teacher, code, kid } = await setup()
  await join(parent, kid.id, code)
  const sid = (await classroomStore.findEnrollment(kid.id, code)).studentId
  const d = await request(app).post(`/api/classroom/classes/${code}/seats/${sid}/decline`).set(auth(teacher))
  assert.deepEqual([d.status, d.body.seat], [200, 'declined'])
  const c = await detail(parent, kid.id)
  assert.equal(c.seat, 'declined')
  assert.equal(c.next.meeting?.joinUrl, undefined)
  assert.equal((await request(app).post(`/api/classroom/parents/kids/${kid.id}/classes/${code}/link-code`).set(auth(parent))).status, 409)
  const again = await join(parent, kid.id, code)
  assert.equal(again.body.seat, 'pending')
  assert.equal((await practiceStore.listStudents(code)).length, 1)
})

test('seat approval routes are 404 while the classroom is off', async () => {
  const { teacher, code } = await setup()
  await appConfigStore.set('classroom.enabled', false)
  assert.equal((await request(app).get(`/api/classroom/classes/${code}/seats`).set(auth(teacher))).status, 404)
})

test('the photo consent version moved on with the new wording', () => {
  assert.equal(PHOTO_CONSENT_VERSION, '2026-12-photo-2')
})

test('a password reset signs out every earlier session; the new password signs in', async () => {
  const parent = await account('reset.r2@example.com')
  const second = (await request(app).post('/api/auth/login').send({ email: 'reset.r2@example.com', password: 'longenough1' })).body.token
  assert.equal((await request(app).get('/api/auth/me').set(auth(parent))).status, 200)
  const before = testOutbox.length
  assert.equal((await request(app).post('/api/auth/forgot').send({ email: 'reset.r2@example.com' })).status, 200)
  const token = testOutbox.slice(before).map((m) => m.text).join('\n').match(/#reset=([a-f0-9]{64})/)[1]
  assert.equal((await request(app).post('/api/auth/reset').send({ token, password: 'brandnewpass1' })).status, 200)
  assert.equal((await request(app).get('/api/auth/me').set(auth(parent))).status, 401)
  assert.equal((await request(app).get('/api/auth/me').set(auth(second))).status, 401)
  const fresh = (await request(app).post('/api/auth/login').send({ email: 'reset.r2@example.com', password: 'brandnewpass1' })).body.token
  assert.equal((await request(app).get('/api/auth/me').set(auth(fresh))).status, 200)
})

test("a deleted account's token stops working, and its audit rows are removed", async () => {
  const { parent, code, kid } = await setup()
  await join(parent, kid.id, code)
  const parentId = (await request(app).get('/api/auth/me').set(auth(parent))).body.user.id
  await auditStore.add({ actorId: 'teacher-x', actorRole: 'teacher', action: 'kid.photo.view', targetType: 'kid', targetId: kid.id })
  await auditStore.add({ actorId: 'someone-else', action: 'kid.create', targetType: 'kid', targetId: 'other-kid' })
  assert.ok((await auditStore.listForTarget(kid.id)).length >= 2)
  assert.equal((await request(app).delete('/api/auth/account').set(auth(parent)).send({ password: 'longenough1' })).status, 200)
  assert.equal((await request(app).get('/api/auth/me').set(auth(parent))).status, 401)
  assert.deepEqual(await auditStore.listForTarget(kid.id), [])
  assert.deepEqual(await auditStore.listForTarget(parentId), [])
  assert.equal((await auditStore.listForTarget('other-kid')).length, 1, 'other families keep their rows')
})
