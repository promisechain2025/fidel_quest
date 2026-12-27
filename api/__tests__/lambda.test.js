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
