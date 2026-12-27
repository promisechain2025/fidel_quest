/* Lambda + rate limits: serverless-http puts the caller's address (behind
   CloudFront, a shared edge server) on each request as its own `ip`. The app
   removes that so req.ip follows TRUST_PROXY, as on the long-running server.
   Kept apart from lambda.test.js so the two files can change independently. */
import { test } from 'node:test'
import assert from 'node:assert/strict'

const event = (method, path, body) => ({
  version: '2.0',
  routeKey: '$default',
  rawPath: path,
  rawQueryString: '',
  headers: { 'content-type': 'application/json' },
  requestContext: { http: { method, path, sourceIp: '203.0.113.9' } },
  body: JSON.stringify(body),
  isBase64Encoded: false,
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
