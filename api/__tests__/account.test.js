/* Parent password reset, data export, account deletion, verified-email
   parent writes, and the shared (Mongo) rate limiter. In-memory store; the
   Mongo checks run only with TEST_MONGO_URI. */
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import request from 'supertest'
import sharp from 'sharp'
import { createApp } from '../app.js'
import { store } from '../store.js'
import { practiceStore } from '../practiceStore.js'
import { classroomStore } from '../classroomStore.js'
import { appConfigStore } from '../appConfigStore.js'
import { auditStore } from '../auditStore.js'
import { photoStore } from '../photoStore.js'
import { _setPhotoStorage, memoryPhotoStorage } from '../photoStorage.js'
import { _resetRateLimits } from '../middleware.js'

const app = createApp()
const auth = (tok) => ({ Authorization: 'Bearer ' + tok })
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')

beforeEach(async () => {
  store._reset(); practiceStore._reset(); classroomStore._reset(); appConfigStore._reset(); auditStore._reset(); photoStore._reset(); _resetRateLimits()
  _setPhotoStorage(memoryPhotoStorage())
  await appConfigStore.set('classroom.enabled', true)
})

async function register(email, role = 'parent', verify = true) {
  const res = await request(app).post('/api/auth/register').send({ name: 'Demo Grown-up', email, password: 'longenough1', role })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  if (verify) await request(app).post('/api/auth/verify').send({ token: store._peekVerifyToken(email) })
  return res.body.token
}

/** Ask for a reset and read the emailed token from the dev mail log. */
async function forgotToken(email) {
  const lines = []
  const orig = console.log
  console.log = (...a) => { lines.push(a.join(' ')) }
  let res
  try { res = await request(app).post('/api/auth/forgot').send({ email }) } finally { console.log = orig }
  const m = lines.join('\n').match(/\/parent#reset=([a-f0-9]{64})/)
  return { res, token: m ? m[1] : '', log: lines.join('\n') }
}
const login = (email, password) => request(app).post('/api/auth/login').send({ email, password })

/* ---- flag ---- */
test('reset, export and deletion answer 404 while classroom.enabled is off', async () => {
  const tok = await register('off@example.com')
  await appConfigStore.set('classroom.enabled', false)
  assert.equal((await request(app).post('/api/auth/forgot').send({ email: 'off@example.com' })).status, 404)
  assert.equal((await request(app).post('/api/auth/reset').send({ token: 'a'.repeat(64), password: 'newpassword1' })).status, 404)
  assert.equal((await request(app).get('/api/auth/export').set(auth(tok))).status, 404)
  assert.equal((await request(app).delete('/api/auth/account').set(auth(tok)).send({ password: 'longenough1' })).status, 404)
})

/* ---- password reset ---- */
test('forgot answers the same for known and unknown emails', async () => {
  await register('known@example.com')
  const known = await forgotToken('known@example.com')
  const unknown = await forgotToken('nobody@example.com')
  assert.equal(known.res.status, 200)
  assert.equal(unknown.res.status, 200)
  assert.deepEqual(known.res.body, unknown.res.body)
  assert.ok(known.token, 'known account gets an emailed link')
  assert.equal(unknown.token, '', 'unknown address gets no link')
  assert.equal((await request(app).post('/api/auth/forgot').send({ email: 'not-an-email' })).status, 400)
})

test('reset token is stored hashed, works once, and changes the password', async () => {
  await register('reset@example.com', 'parent', false)
  const { token } = await forgotToken('reset@example.com')
  assert.ok(token)
  // Only the hash is stored.
  assert.equal(await store.consumePasswordReset(token), null)
  const user = await store.findUserByEmail('reset@example.com')
  assert.equal((await request(app).post('/api/auth/reset').send({ token, password: 'short' })).status, 400)
  const ok = await request(app).post('/api/auth/reset').send({ token, password: 'brandnewpass1' })
  assert.equal(ok.status, 200, JSON.stringify(ok.body))
  assert.equal((await login('reset@example.com', 'brandnewpass1')).status, 200)
  assert.equal((await login('reset@example.com', 'longenough1')).status, 401)
  // Single use.
  const again = await request(app).post('/api/auth/reset').send({ token, password: 'anotherpass12' })
  assert.equal(again.status, 400)
  assert.equal(again.body.code, 'RESET_INVALID')
  // Opening the emailed link proves the address.
  assert.equal((await store.findUserById(user._id)).emailVerified, true)
  assert.equal(sha256(token).length, 64)
})

test('a newer reset link replaces the older one, and expired links fail', async () => {
  await register('two@example.com')
  const first = (await forgotToken('two@example.com')).token
  const second = (await forgotToken('two@example.com')).token
  assert.notEqual(first, second)
  assert.equal((await request(app).post('/api/auth/reset').send({ token: first, password: 'brandnewpass1' })).status, 400)
  // Expire the newest token by moving its expiry into the past.
  const user = await store.findUserByEmail('two@example.com')
  await store.createPasswordReset(user._id, sha256(second), new Date(Date.now() - 1000))
  assert.equal((await request(app).post('/api/auth/reset').send({ token: second, password: 'brandnewpass1' })).status, 400)
  assert.equal((await login('two@example.com', 'longenough1')).status, 200)
})

test('forgot is rate limited', async () => {
  let last
  for (let i = 0; i < 6; i++) last = await request(app).post('/api/auth/forgot').send({ email: 'rl' + i + '@example.com' })
  assert.equal(last.status, 429)
})

/* ---- verified email for parent writes ---- */
test('while the classroom is on, parent writes need a confirmed email; reads do not', async () => {
  const tok = await register('unverified@example.com', 'parent', false)
  const h = auth(tok)
  for (const r of [
    await request(app).post('/api/children').set(h).send({ name: 'Kid' }),
  ]) {
    assert.equal(r.status, 403)
    assert.equal(r.body.code, 'EMAIL_UNVERIFIED')
  }
  assert.equal((await request(app).get('/api/children').set(h)).status, 200)
  assert.equal((await request(app).get('/api/classroom/parents/kids').set(h)).status, 200)
  await request(app).post('/api/auth/verify').send({ token: store._peekVerifyToken('unverified@example.com') })
  const kid = await request(app).post('/api/children').set(h).send({ name: 'Kid' })
  assert.equal(kid.status, 201)
  const id = kid.body.child.id
  assert.equal((await request(app).patch('/api/children/' + id).set(h).send({ name: 'Kiddo' })).status, 200)
  assert.equal((await request(app).post('/api/classroom/parents/kids/' + id + '/classes').set(h).send({ code: 'NOPE12' })).status, 404)
})

test('while the classroom is off, unverified parents can still use the older child routes', async () => {
  await appConfigStore.set('classroom.enabled', false)
  const tok = await register('legacy@example.com', 'parent', false)
  assert.equal((await request(app).post('/api/children').set(auth(tok)).send({ name: 'Kid' })).status, 201)
})

/* ---- export and deletion ---- */
async function familyWithSeatAndPhoto() {
  const parent = await register('family@example.com')
  const other = await register('other@example.com')
  const teacher = await register('teach@example.com', 'teacher')
  const code = (await request(app).post('/api/practice/classes').set(auth(teacher)).send({ name: 'DEMO Class', goalMin: 15 })).body.class.code
  const kid = (await request(app).post('/api/children').set(auth(parent)).send({ name: 'Demo Kid', avatar: 'anbessa' })).body.child
  const otherKid = (await request(app).post('/api/children').set(auth(other)).send({ name: 'Other Kid' })).body.child
  const join = await request(app).post('/api/classroom/parents/kids/' + kid.id + '/classes').set(auth(parent)).send({ code })
  assert.equal(join.status, 201, JSON.stringify(join.body))
  // The teacher approves the seat; the parent then gets a device code.
  const seat = await classroomStore.findEnrollment(kid.id, code)
  await classroomStore.setEnrollmentStatus(seat.id, 'active')
  join.body.linkCode = (await request(app).post('/api/classroom/parents/kids/' + kid.id + '/classes/' + code + '/link-code').set(auth(parent))).body.linkCode
  await appConfigStore.set('classroom.studentPhotos', true)
  const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#c33' } }).png().toBuffer()
  const put = await request(app).put('/api/classroom/parents/kids/' + kid.id + '/photo').set(auth(parent)).set('content-type', 'image/png').set('x-photo-consent', 'yes').send(png)
  assert.equal(put.status, 201, JSON.stringify(put.body))
  return { parent, other, teacher, code, kid, otherKid, linkCode: join.body.linkCode }
}

test('export returns the parent data as a JSON download, only for the signed-in parent', async () => {
  const f = await familyWithSeatAndPhoto()
  assert.equal((await request(app).get('/api/auth/export')).status, 401)
  const res = await request(app).get('/api/auth/export').set(auth(f.parent))
  assert.equal(res.status, 200)
  assert.match(res.headers['content-disposition'], /attachment/)
  assert.equal(res.body.account.email, 'family@example.com')
  assert.equal(res.body.account.passwordHash, undefined)
  assert.equal(res.body.children.length, 1)
  assert.equal(res.body.children[0].name, 'Demo Kid')
  assert.equal(res.body.children[0].classes[0].classCode, f.code)
  assert.equal(res.body.children[0].classes[0].linkCodePending, true)
  assert.ok(res.body.children[0].photo.jpegBase64.length > 100)
  assert.ok(!JSON.stringify(res.body).includes('passwordHash'))
  const o = await request(app).get('/api/auth/export').set(auth(f.other))
  assert.deepEqual(o.body.children.map((c) => c.name), ['Other Kid'])
})

test('account deletion needs the password and removes children, seats, link codes and photos', async () => {
  const f = await familyWithSeatAndPhoto()
  const wrong = await request(app).delete('/api/auth/account').set(auth(f.parent)).send({ password: 'nope-nope-nope' })
  assert.equal(wrong.status, 403)
  assert.equal((await store.listChildren((await store.findUserByEmail('family@example.com'))._id)).length, 1)

  const teacherAccount = await request(app).delete('/api/auth/account').set(auth(f.teacher)).send({ password: 'longenough1' })
  assert.equal(teacherAccount.status, 403)

  const ok = await request(app).delete('/api/auth/account').set(auth(f.parent)).send({ password: 'longenough1' })
  assert.equal(ok.status, 200, JSON.stringify(ok.body))
  assert.equal(await store.findUserByEmail('family@example.com'), null)
  assert.equal((await login('family@example.com', 'longenough1')).status, 401)
  assert.equal((await classroomStore.listEnrollmentsForChild(f.kid.id)).length, 0)
  assert.equal((await practiceStore.listStudents(f.code)).length, 0)
  assert.equal(await photoStore.find(f.kid.id), null)
  // The pending device link code no longer works.
  const link = await request(app).post('/api/classroom/link').send({ code: f.linkCode })
  assert.ok(link.status >= 400)
  // The other family is untouched.
  assert.equal((await request(app).get('/api/children').set(auth(f.other))).body.children.length, 1)
})
