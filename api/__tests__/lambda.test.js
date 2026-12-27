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

test('on Lambda the rate limiter follows TRUST_PROXY, not the shared edge address', async () => {
  process.env.ALLOW_EPHEMERAL_JWT_SECRET = '1'
  const { createApp } = await import('../app.js')
  const { default: config } = await import('../config.js')
  const { default: serverless } = await import('serverless-http')
  const { _resetRateLimits } = await import('../middleware.js')
  const login = (run, sourceIp, xff) => run({
    ...event('POST', '/api/auth/login', { email: 'nobody@example.com', password: 'wrong-password' }),
    headers: { 'content-type': 'application/json', 'x-forwarded-for': xff },
    requestContext: { http: { method: 'POST', path: '/api/auth/login', sourceIp } },
  }, {})
  const before = config.trustProxy
  try {
    // One proxy in front (e.g. CloudFront): the client is the last X-Forwarded-For entry.
    config.trustProxy = '1'
    let run = serverless(createApp())
    _resetRateLimits()
    const families = []
    for (let i = 0; i < 12; i++) families.push((await login(run, '198.51.100.7', `203.0.113.${i}`)).statusCode)
    assert.ok(families.every((s) => s === 401), 'different families behind one edge address do not share a bucket')
    const one = []
    for (let i = 0; i < 12; i++) one.push((await login(run, `198.51.100.${100 + i}`, '203.0.113.200')).statusCode)
    assert.deepEqual(one.slice(10), [429, 429], 'one client is limited whichever edge it arrives through')

    // No proxy trusted: the header is ignored, so a client cannot mint itself fresh buckets.
    config.trustProxy = ''
    run = serverless(createApp())
    _resetRateLimits()
    const spoof = []
    for (let i = 0; i < 12; i++) spoof.push((await login(run, '198.51.100.7', `10.0.0.${i}`)).statusCode)
    assert.deepEqual(spoof.slice(10), [429, 429])
  } finally {
    config.trustProxy = before
    _resetRateLimits()
  }
})
