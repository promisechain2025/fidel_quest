/* Lambda entry smoke test: the same Express app answers API Gateway /
   Function URL (payload v2) events through serverless-http. Nothing is
   deployed; this only proves the wrapper works. */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const event = (method, path, body) => ({
  version: '2.0',
  routeKey: '$default',
  rawPath: path,
  rawQueryString: '',
  headers: body ? { 'content-type': 'application/json' } : {},
  requestContext: { http: { method, path, sourceIp: '203.0.113.9' } },
  body: body ? JSON.stringify(body) : undefined,
  isBase64Encoded: false,
})

let handler
const saved = { jwt: process.env.JWT_SECRET, eph: process.env.ALLOW_EPHEMERAL_JWT_SECRET }
before(async () => { ({ handler } = await import('../lambda.js')) })
after(() => {
  for (const [k, v] of [['JWT_SECRET', saved.jwt], ['ALLOW_EPHEMERAL_JWT_SECRET', saved.eph]]) {
    if (v === undefined) delete process.env[k]; else process.env[k] = v
  }
})

test('lambda handler refuses to serve without a JWT secret', async () => {
  delete process.env.JWT_SECRET
  delete process.env.ALLOW_EPHEMERAL_JWT_SECRET
  await assert.rejects(() => handler(event('GET', '/healthz'), {}), /JWT_SECRET/)
})

test('lambda handler serves the Express app', async () => {
  process.env.ALLOW_EPHEMERAL_JWT_SECRET = '1'
  const context = {}
  const health = await handler(event('GET', '/healthz'), context)
  assert.equal(health.statusCode, 200)
  assert.deepEqual(JSON.parse(health.body), { ok: true, backend: 'memory' })
  assert.equal(context.callbackWaitsForEmptyEventLoop, false)

  const cfg = await handler(event('GET', '/api/classroom/config'), {})
  assert.equal(cfg.statusCode, 200)
  assert.equal(JSON.parse(cfg.body).classroomEnabled, false)

  const missing = await handler(event('GET', '/api/nope'), {})
  assert.equal(missing.statusCode, 404)

  // JSON bodies reach express.json through the wrapper.
  const login = await handler(event('POST', '/api/auth/login', { email: 'nobody@example.com', password: 'wrong-password' }), {})
  assert.equal(login.statusCode, 401)
})

test('lambda handler returns a student photo as base64 image bytes, not a corrupted string', async () => {
  process.env.ALLOW_EPHEMERAL_JWT_SECRET = '1'
  const { default: sharp } = await import('sharp')
  const { appConfigStore } = await import('../appConfigStore.js')
  await appConfigStore.set('classroom.enabled', true)
  await appConfigStore.set('classroom.studentPhotos', true)
  try {
    const call = (method, path, { body, headers = {}, token, raw = false } = {}) => handler({
      ...event(method, path),
      headers: { ...headers, ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : raw ? body.toString('base64') : JSON.stringify(body),
      isBase64Encoded: raw,
    }, {})
    const reg = await call('POST', '/api/auth/register', { body: { name: 'Lambda Parent', email: 'lambda-photo@example.com', password: 'password123', role: 'parent' } })
    assert.equal(reg.statusCode, 201)
    const token = JSON.parse(reg.body).token
    // Parent writes need a confirmed email while the classroom is on.
    const { store } = await import('../store.js')
    assert.equal((await call('POST', '/api/auth/verify', { body: { token: store._peekVerifyToken('lambda-photo@example.com') } })).statusCode, 200)
    const kid = JSON.parse((await call('POST', '/api/children', { token, body: { name: 'Kid' } })).body).child
    const png = await sharp({ create: { width: 300, height: 300, channels: 3, background: '#c33' } }).png().toBuffer()
    const put = await call('PUT', `/api/classroom/parents/kids/${kid.id}/photo`, { token, body: png, raw: true, headers: { 'content-type': 'image/png', 'x-photo-consent': 'yes' } })
    assert.equal(put.statusCode, 201)
    const get = await call('GET', `/api/classroom/parents/kids/${kid.id}/photo`, { token })
    assert.equal(get.statusCode, 200)
    assert.equal(get.isBase64Encoded, true)
    const meta = await sharp(Buffer.from(get.body, 'base64')).metadata()
    assert.equal(meta.format, 'jpeg')
    assert.equal(meta.width, 512)
  } finally {
    appConfigStore._reset()
  }
})
