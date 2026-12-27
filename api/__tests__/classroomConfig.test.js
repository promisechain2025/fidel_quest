/* Classroom app config: public flags endpoint, defaults, validation, and
   the guarantee that nothing secret or server-only leaves through it. */
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../app.js'
import config, { parseFlag, parseJsonObject } from '../config.js'
import { appConfigStore, DEFAULTS, cleanValue } from '../appConfigStore.js'

const app = createApp()
const envBefore = { ...config.classroom }
beforeEach(() => {
  appConfigStore._reset()
  config.classroom.enabled = envBefore.enabled
  config.classroom.appConfigDefaults = envBefore.appConfigDefaults
})

test('GET /api/classroom/config returns the documented defaults, classroom off', async () => {
  const before = Date.now()
  const res = await request(app).get('/api/classroom/config')
  assert.equal(res.status, 200)
  assert.equal(res.headers['cache-control'], 'no-store')
  const { serverNow, ...rest } = res.body
  assert.deepEqual(rest, {
    classroomEnabled: false,
    studentPhotos: false,
    meetingProviders: [{ id: 'zoom', label: 'Zoom' }, { id: 'meet', label: 'Google Meet' }, { id: 'other', label: 'Online class' }],
    meetingHosts: ['zoom.us', 'meet.google.com'],
    join: { opensMinutesBefore: 10 },
  })
  assert.match(serverNow, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)
  assert.ok(Math.abs(Date.parse(serverNow) - before) < 5000)
})

test('the public config leaks no secrets and no server-only settings', async () => {
  const secrets = { jwtSecret: config.jwtSecret, adminToken: config.adminToken }
  config.adminToken = 'admin-token-sentinel'
  config.stripe.secretKey = 'sk_test_sentinel'
  config.stripe.webhookSecret = 'whsec_sentinel'
  try {
    const res = await request(app).get('/api/classroom/config')
    assert.deepEqual(Object.keys(res.body).sort(), ['classroomEnabled', 'join', 'meetingHosts', 'meetingProviders', 'serverNow', 'studentPhotos'])
    assert.deepEqual(Object.keys(res.body.join), ['opensMinutesBefore'])
    const text = JSON.stringify(res.body)
    for (const s of [config.jwtSecret, 'admin-token-sentinel', 'sk_test_sentinel', 'whsec_sentinel']) assert.ok(!text.includes(s))
    // Server-only: billing settings and internal key names. The meeting
    // host NAMES are public (meetingHosts) so clients can refuse a link the
    // server would not accept; they are plain host names, nothing more.
    for (const s of ['allowedHosts', 'graceDays', 'billing', 'closesAtEnd']) assert.ok(!text.includes(s), s)
    for (const h of res.body.meetingHosts) assert.match(h, /^[a-z0-9.-]+$/)
  } finally {
    config.adminToken = secrets.adminToken
    config.stripe.secretKey = ''
    config.stripe.webhookSecret = ''
  }
})

test('stored values change the response without a restart', async () => {
  await appConfigStore.set('classroom.enabled', true)
  await appConfigStore.set('join.opensMinutesBefore', 15)
  await appConfigStore.set('meetings.allowedHosts', ['meet.google.com'])
  const res = await request(app).get('/api/classroom/config')
  assert.equal(res.body.classroomEnabled, true)
  assert.equal(res.body.join.opensMinutesBefore, 15)
  assert.deepEqual(res.body.meetingProviders, [{ id: 'meet', label: 'Google Meet' }, { id: 'other', label: 'Online class' }])
})

test('precedence: defaults, then env, then stored rows', async () => {
  assert.deepEqual(await appConfigStore.getAll(), { ...DEFAULTS, 'meetings.allowedHosts': ['zoom.us', 'meet.google.com'] })
  config.classroom.appConfigDefaults = { 'join.opensMinutesBefore': 5, 'billing.graceDays': 14, 'not.a.key': 1, 'classroom.enabled': 'yes' }
  let cfg = await appConfigStore.getAll()
  assert.equal(cfg['join.opensMinutesBefore'], 5)
  assert.equal(cfg['billing.graceDays'], 14)
  assert.equal(cfg['classroom.enabled'], false) // a non-boolean is dropped, not coerced
  assert.ok(!('not.a.key' in cfg))
  config.classroom.enabled = true
  assert.equal(await appConfigStore.get('classroom.enabled'), true)
  await appConfigStore.set('classroom.enabled', false)
  await appConfigStore.set('join.opensMinutesBefore', 20)
  cfg = await appConfigStore.getAll()
  assert.equal(cfg['classroom.enabled'], false)
  assert.equal(cfg['join.opensMinutesBefore'], 20)
})

test('an explicit CLASSROOM_ENABLED=0 is an off switch that beats a stored "on"', async () => {
  await appConfigStore.set('classroom.enabled', true)
  await appConfigStore.set('classroom.studentPhotos', true)
  assert.equal(await appConfigStore.get('classroom.enabled'), true)
  config.classroom.enabled = false
  assert.equal(await appConfigStore.get('classroom.enabled'), false)
  assert.equal((await appConfigStore.publicConfig()).classroomEnabled, false)
  assert.equal((await request(app).get('/api/classroom/parents/kids')).status, 404)
  config.classroom.enabled = null // no opinion: the stored value decides again
  assert.equal(await appConfigStore.get('classroom.enabled'), true)
})

test('set rejects unknown keys and invalid values', async () => {
  await assert.rejects(() => appConfigStore.set('jwt.secret', 'x'), /invalid app config/)
  await assert.rejects(() => appConfigStore.set('classroom.enabled', 'true'), /invalid app config/)
  await assert.rejects(() => appConfigStore.set('join.opensMinutesBefore', -1), /invalid app config/)
  await assert.rejects(() => appConfigStore.set('join.opensMinutesBefore', 1.5), /invalid app config/)
  await assert.rejects(() => appConfigStore.set('billing.graceDays', 61), /invalid app config/)
  for (const bad of ['https://zoom.us', 'zoom.us/j/1', 'localhost', '*.zoom.us', '', 'zoom.us:443', 42]) {
    await assert.rejects(() => appConfigStore.set('meetings.allowedHosts', [bad]), /invalid app config/, String(bad))
  }
  assert.deepEqual(cleanValue('meetings.allowedHosts', [' Zoom.US ', 'zoom.us']), ['zoom.us'])
  assert.deepEqual(await appConfigStore.getAll(), { ...DEFAULTS, 'meetings.allowedHosts': ['zoom.us', 'meet.google.com'] })
})

test('getAll hands out copies, so a caller cannot mutate the defaults', async () => {
  const cfg = await appConfigStore.getAll()
  cfg['meetings.allowedHosts'].push('evil.example')
  assert.deepEqual((await appConfigStore.getAll())['meetings.allowedHosts'], ['zoom.us', 'meet.google.com'])
})

test('env parsing: only explicit words switch the classroom, bad JSON fails fast', () => {
  for (const v of ['1', 'true', 'YES', ' on ']) assert.equal(parseFlag(v), true)
  for (const v of ['0', 'false', 'No', 'off']) assert.equal(parseFlag(v), false)
  assert.equal(parseFlag(undefined), null)
  assert.equal(parseFlag(''), null)
  assert.throws(() => parseFlag('enabled'), /CLASSROOM_ENABLED/)
  assert.deepEqual(parseJsonObject('', 'X'), {})
  assert.deepEqual(parseJsonObject('{"a":1}', 'X'), { a: 1 })
  assert.throws(() => parseJsonObject('{oops', 'X'), /X must be valid JSON/)
  assert.throws(() => parseJsonObject('[1]', 'X'), /X must be a JSON object/)
})

test('existing routes are unchanged by the classroom config route', async () => {
  const health = await request(app).get('/healthz')
  assert.deepEqual(health.body, { ok: true, backend: 'memory' })
  assert.equal((await request(app).get('/api/classroom/nope')).status, 404)
  assert.equal((await request(app).post('/api/classroom/config').send({ classroomEnabled: true })).status, 404)
})
