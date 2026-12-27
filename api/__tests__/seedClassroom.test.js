/* The classroom demo seed: fake data only, marked, idempotent, and refused
   where demo accounts must never land. */
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../app.js'
import { store } from '../store.js'
import { practiceStore } from '../practiceStore.js'
import { classroomStore } from '../classroomStore.js'
import { appConfigStore } from '../appConfigStore.js'
import { _resetRateLimits } from '../middleware.js'
import { seedClassroom, assertSeedAllowed, DEMO } from '../scripts/seedClassroom.js'

const app = createApp()
beforeEach(async () => {
  store._reset(); practiceStore._reset(); classroomStore._reset(); appConfigStore._reset(); _resetRateLimits()
  await appConfigStore.set('classroom.enabled', true)
})

test('seed refuses production and unconfirmed databases', () => {
  assert.throws(() => assertSeedAllowed({ NODE_ENV: 'production' }), /NODE_ENV=production/)
  assert.throws(() => assertSeedAllowed({ NODE_ENV: 'production', MONGO_URI: 'mongodb://x/y', SEED_CONFIRM: 'yes' }), /NODE_ENV=production/)
  assert.throws(() => assertSeedAllowed({ MONGO_URI: 'mongodb://x/y' }), /SEED_CONFIRM=yes/)
  assert.doesNotThrow(() => assertSeedAllowed({}))
  assert.doesNotThrow(() => assertSeedAllowed({ MONGO_URI: 'mongodb://x/y', SEED_CONFIRM: 'yes' }))
  assert.doesNotThrow(() => assertSeedAllowed({ NODE_ENV: 'production', ALLOW_DEMO_SEED: '1' }))
})

test('seedClassroom itself refuses, and writes nothing, when not allowed', async () => {
  await assert.rejects(() => seedClassroom({ env: { NODE_ENV: 'production' } }), /Refusing to seed/)
  assert.equal(await store.findUserByEmail(DEMO.teacher.email), null)
})

test('seed creates a working demo classroom from clearly fake data, once', async () => {
  const out = await seedClassroom({ env: {} })
  assert.equal(out.seeded, true)
  assert.deepEqual(await seedClassroom({ env: {} }), { seeded: false }) // idempotent

  // Only demo addresses and demo names.
  for (const who of [DEMO.teacher, DEMO.parent, DEMO.emptyParent]) {
    assert.match(who.email, /\.demo@easygeez\.com$/)
    const u = await store.findUserByEmail(who.email)
    assert.deepEqual([u.demo, u.emailVerified], [true, true])
  }
  for (const k of DEMO.kids) assert.match(k.name, /^Demo Kid [AB]$/)
  assert.match(DEMO.className, /^DEMO /)

  // The seeded parent can sign in by username and sees both kids.
  const login = await request(app).post('/api/auth/login').send({ login: DEMO.parent.username, password: DEMO.password })
  assert.equal(login.status, 200)
  const tok = { Authorization: `Bearer ${login.body.token}` }
  const kids = (await request(app).get('/api/classroom/parents/kids').set(tok)).body.kids
  assert.deepEqual(kids.map((k) => [k.name, k.avatar, k.ageBand, k.classCount]), [['Demo Kid A', 'anbessa', '6-7', 1], ['Demo Kid B', 'zebra', '8-10', 0]])
  const detail = (await request(app).get(`/api/classroom/parents/kids/${kids[0].id}`).set(tok)).body
  assert.equal(detail.classes[0].name, DEMO.className)
  assert.equal(detail.classes[0].next.meeting.joinUrl, DEMO.meetingUrl)
  assert.equal(detail.classes[0].week.minutes, 92)
  assert.equal(detail.progress.letters, 56)
  // The other demo parent has no kids (the empty state).
  const empty = await request(app).post('/api/auth/login').send({ login: DEMO.emptyParent.username, password: DEMO.password })
  assert.deepEqual((await request(app).get('/api/classroom/parents/kids').set({ Authorization: `Bearer ${empty.body.token}` })).body.kids, [])
  // The printed device code links Demo Kid A's device.
  const linked = await request(app).post('/api/classroom/link').send({ code: out.linkCode })
  assert.deepEqual([linked.status, linked.body.classCode, linked.body.kid.name], [201, out.classCode, 'Demo Kid A'])
})
