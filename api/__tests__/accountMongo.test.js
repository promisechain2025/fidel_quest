/* Mongo paths for the account features and the shared rate limiter.
   Runs only with TEST_MONGO_URI (a throwaway database, dropped at the end). */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import crypto from 'node:crypto'

// Own database name: test files run in parallel and the other Mongo tests drop theirs.
const URI = process.env.TEST_MONGO_URI ? process.env.TEST_MONGO_URI.replace(/\/?(\?.*)?$/, '_account$1') : ''
const RUN = Boolean(URI)
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')

let store, connect, disconnect, mongoose, hitShared, request, createApp, appConfigStore

before(async () => {
  if (!RUN) return
  process.env.MONGO_URI = URI
  ;({ store, connect, disconnect } = await import('../store.js'))
  ;({ hitShared } = await import('../rateLimitStore.js'))
  ;({ createApp } = await import('../app.js'))
  ;({ appConfigStore } = await import('../appConfigStore.js'))
  mongoose = (await import('mongoose')).default
  request = (await import('supertest')).default
  await connect()
})

after(async () => {
  if (!RUN || !mongoose) return
  await mongoose.connection.dropDatabase()
  await disconnect()
})

test('Mongo: reset tokens are stored hashed, single use, and expire by TTL index', { skip: !RUN && 'set TEST_MONGO_URI to run' }, async () => {
  const u = await store.createUser({ name: 'P', email: 'mongo-reset@example.com', passwordHash: 'x', role: 'parent', verifyToken: '' })
  const token = crypto.randomBytes(32).toString('hex')
  await store.createPasswordReset(u._id, sha256(token), new Date(Date.now() + 60000))
  const raw = await mongoose.connection.db.collection('passwordresets').find({}).toArray()
  assert.equal(raw.length, 1)
  assert.equal(raw[0].tokenHash, sha256(token))
  assert.ok(!JSON.stringify(raw).includes(token))
  await mongoose.connection.db.collection('passwordresets').countDocuments()
  await new Promise((r) => setTimeout(r, 500))
  const idx = await mongoose.connection.db.collection('passwordresets').indexes()
  assert.ok(idx.some((i) => i.key.expiresAt === 1 && i.expireAfterSeconds === 0), 'TTL index')
  assert.equal(await store.consumePasswordReset(token), null)
  const results = await Promise.all([store.consumePasswordReset(sha256(token)), store.consumePasswordReset(sha256(token))])
  assert.equal(results.filter(Boolean).length, 1, 'only one of two racing uses wins')
  await store.createPasswordReset(u._id, sha256('late'), new Date(Date.now() - 1))
  assert.equal(await store.consumePasswordReset(sha256('late')), null)
})

test('Mongo: rate-limit counters are shared and have a TTL index', { skip: !RUN && 'set TEST_MONGO_URI to run' }, async () => {
  const key = 'test:' + crypto.randomUUID()
  const counts = []
  for (let i = 0; i < 3; i++) counts.push(await hitShared(key, 60000))
  assert.deepEqual(counts, [1, 2, 3])
  // A second "container" reads the same document from the database.
  const doc = await mongoose.connection.db.collection('ratelimits').findOne({ _id: key })
  assert.equal(doc.count, 3)
  const concurrent = await Promise.all(Array.from({ length: 10 }, () => hitShared(key, 60000)))
  assert.equal(Math.max(...concurrent), 13)
  // Window rollover.
  assert.equal(await hitShared(key, 60000, Date.now() + 120000), 1)
  let idx = []
  for (let i = 0; i < 40 && !idx.some((x) => x.key.resetAt === 1); i++) {
    await new Promise((r) => setTimeout(r, 250))
    idx = await mongoose.connection.db.collection('ratelimits').indexes().catch(() => [])
  }
  assert.ok(idx.some((i) => i.key.resetAt === 1 && i.expireAfterSeconds === 60), 'TTL index')
})

test('Mongo: forgot, reset, export and delete work end to end', { skip: !RUN && 'set TEST_MONGO_URI to run' }, async () => {
  const app = createApp()
  await appConfigStore.set('classroom.enabled', true)
  const reg = await request(app).post('/api/auth/register').send({ name: 'Mongo Parent', email: 'mongo-parent@example.com', password: 'longenough1' })
  const h = { Authorization: 'Bearer ' + reg.body.token }
  await request(app).post('/api/auth/verify').send({ token: (await mongoose.connection.db.collection('users').findOne({ email: 'mongo-parent@example.com' })).verifyToken })
  const kid = await request(app).post('/api/children').set(h).send({ name: 'Mongo Kid' })
  assert.equal(kid.status, 201)
  // With a database the console never prints the link, so read it from the
  // test outbox (filled only under the Node test runner).
  const { testOutbox } = await import('../mailer.js')
  const before = testOutbox.length
  await request(app).post('/api/auth/forgot').send({ email: 'mongo-parent@example.com' })
  const token = testOutbox.slice(before).map((m) => m.text).join('\n').match(/#reset=([a-f0-9]{64})/)[1]
  assert.equal((await request(app).post('/api/auth/reset').send({ token, password: 'mongonewpass1' })).status, 200)
  assert.equal((await request(app).post('/api/auth/reset').send({ token, password: 'mongonewpass2' })).status, 400)
  const login = await request(app).post('/api/auth/login').send({ email: 'mongo-parent@example.com', password: 'mongonewpass1' })
  assert.equal(login.status, 200)
  const h2 = { Authorization: 'Bearer ' + login.body.token }
  const exp = await request(app).get('/api/auth/export').set(h2)
  assert.equal(exp.body.children[0].name, 'Mongo Kid')
  assert.equal((await request(app).delete('/api/auth/account').set(h2).send({ password: 'mongonewpass1' })).status, 200)
  assert.equal(await mongoose.connection.db.collection('users').countDocuments({ email: 'mongo-parent@example.com' }), 0)
  assert.equal(await mongoose.connection.db.collection('children').countDocuments({}), 0)
  const pid = String((await mongoose.connection.db.collection('users').findOne({ email: 'mongo-parent@example.com' }))?._id || '')
  assert.equal(pid, '')
  assert.equal(await mongoose.connection.db.collection('passwordresets').countDocuments({ usedAt: null, expiresAt: { $gt: new Date() } }), 0)
})
