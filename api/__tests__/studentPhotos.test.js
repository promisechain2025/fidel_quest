/* Optional student photos: the permission matrix (owning parent, another
   parent, the class teacher, another class's teacher, unauthenticated, a
   child device), the flags, consent, type and size checks, metadata
   stripping, HEIC, replace/remove, profile deletion, and the storage
   adapters (filesystem, S3 with a fake S3 server). */
import { test, beforeEach, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import request from 'supertest'
import sharp from 'sharp'
import { createApp } from '../app.js'
import { store } from '../store.js'
import { practiceStore } from '../practiceStore.js'
import { classroomStore } from '../classroomStore.js'
import { appConfigStore } from '../appConfigStore.js'
import { auditStore } from '../auditStore.js'
import { photoStore } from '../photoStore.js'
import { _resetRateLimits } from '../middleware.js'
import { photoStorage, _setPhotoStorage, memoryPhotoStorage, filePhotoStorage, s3PhotoStorage } from '../photoStorage.js'
import { sniffImage } from '../photoImage.js'

const app = createApp()
const auth = (tok) => ({ Authorization: 'Bearer ' + tok })

beforeEach(async () => {
  store._reset(); practiceStore._reset(); classroomStore._reset(); appConfigStore._reset(); auditStore._reset(); photoStore._reset(); _resetRateLimits()
  _setPhotoStorage(memoryPhotoStorage())
  await appConfigStore.set('classroom.enabled', true)
  await appConfigStore.set('classroom.studentPhotos', true)
})

async function account(email, role = 'parent') {
  const res = await request(app).post('/api/auth/register').send({ name: 'Demo Grown-up', email, password: 'longenough1', role })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  await request(app).post('/api/auth/verify').send({ token: store._peekVerifyToken(email) })
  return res.body.token
}
const newClass = async (teacher, name = 'DEMO Saturday Beginners') => (await request(app).post('/api/practice/classes').set(auth(teacher)).send({ name, goalMin: 15 })).body.class.code
const newKid = async (parent, name = 'Demo Kid A') => (await request(app).post('/api/children').set(auth(parent)).send({ name, avatar: 'anbessa' })).body.child
// Enrol, then approve the seat as the teacher would (a pending seat's photo
// is not shown to the teacher until the seat is approved).
const enroll = async (parent, kidId, code) => {
  const res = await request(app).post('/api/classroom/parents/kids/' + kidId + '/classes').set(auth(parent)).send({ code })
  if (res.status === 201 || res.status === 200) {
    const e = await classroomStore.findEnrollment(kidId, res.body.class.code)
    if (e && e.status !== 'active') await classroomStore.setEnrollmentStatus(e.id, 'active')
  }
  return res
}

const jpegWithExif = () => sharp({ create: { width: 900, height: 600, channels: 3, background: '#7a9cc6' } }).jpeg()
  .withMetadata({
    orientation: 6,
    exif: {
      IFD0: { Copyright: 'demo', Software: 'demo-camera' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '9/1 1/1 0/1', GPSLongitudeRef: 'E', GPSLongitude: '38/1 42/1 0/1' },
    },
  }).toBuffer()
const png = () => sharp({ create: { width: 300, height: 500, channels: 4, background: { r: 200, g: 80, b: 80, alpha: 0.5 } } }).png().toBuffer()
const webp = () => sharp({ create: { width: 640, height: 640, channels: 3, background: '#c9a' } }).webp().toBuffer()

const upload = (tok, kidId, buf, { consent = 'yes', type = 'image/jpeg' } = {}) => {
  const r = request(app).put('/api/classroom/parents/kids/' + kidId + '/photo').set('Content-Type', type)
  if (tok) r.set(auth(tok))
  if (consent !== null) r.set('X-Photo-Consent', consent)
  return r.send(buf)
}
const getParentPhoto = (tok, kidId) => {
  const r = request(app).get('/api/classroom/parents/kids/' + kidId + '/photo')
  return tok ? r.set(auth(tok)) : r
}
const teacherPhoto = (tok, code, studentId) => {
  const r = request(app).get('/api/classroom/classes/' + code + '/students/' + studentId + '/photo')
  return tok ? r.set(auth(tok)) : r
}

/** Parent with a kid in teacher A's class; teacher B has another class. */
async function scene() {
  const parent = await account('parent1.demo@easygeez.com')
  const other = await account('parent2.demo@easygeez.com')
  const teacherA = await account('teacher.a.demo@easygeez.com', 'teacher')
  const teacherB = await account('teacher.b.demo@easygeez.com', 'teacher')
  const codeA = await newClass(teacherA, 'DEMO Class A')
  const codeB = await newClass(teacherB, 'DEMO Class B')
  const kid = await newKid(parent)
  assert.equal((await enroll(parent, kid.id, codeA)).status, 201)
  const roster = (await request(app).get('/api/practice/classes/' + codeA + '/roster').set(auth(teacherA))).body
  const studentId = roster.students.find((s) => s.name.startsWith('Demo Kid A')).id
  return { parent, other, teacherA, teacherB, codeA, codeB, kid, studentId }
}

test('owner parent can upload, see, replace and remove the photo; consent time is stored', async () => {
  const { parent, kid } = await scene()
  const up = await upload(parent, kid.id, await jpegWithExif())
  assert.equal(up.status, 201, JSON.stringify(up.body))
  assert.equal(up.body.photo.hasPhoto, true)
  assert.ok(Date.parse(up.body.photo.consentAt) > 0)
  const detail = (await request(app).get('/api/classroom/parents/kids/' + kid.id).set(auth(parent))).body
  assert.equal(detail.kid.photo.hasPhoto, true)
  assert.equal(detail.kid.photo.consentAt, up.body.photo.consentAt)
  assert.equal(JSON.stringify(detail).includes('p_'), false, 'storage key never leaves the server')
  const got = await getParentPhoto(parent, kid.id)
  assert.equal(got.status, 200)
  assert.equal(got.headers['content-type'], 'image/jpeg')
  assert.match(got.headers['cache-control'], /no-store/)
  const again = await upload(parent, kid.id, await png(), { type: 'image/png' })
  assert.equal(again.status, 200)
  assert.equal((await photoStorage().list()).length, 1, 'replacing deletes the old object')
  const del = await request(app).delete('/api/classroom/parents/kids/' + kid.id + '/photo').set(auth(parent))
  assert.equal(del.status, 200)
  assert.equal(del.body.removed, true)
  assert.equal((await photoStorage().list()).length, 0, 'removing deletes the stored object')
  assert.equal((await getParentPhoto(parent, kid.id)).status, 404)
  const after = (await request(app).get('/api/classroom/parents/kids/' + kid.id).set(auth(parent))).body
  assert.equal(after.kid.photo.hasPhoto, false)
  const actions = (await auditStore.listForTarget(kid.id)).map((a) => a.action)
  for (const a of ['kid.photo.add', 'kid.photo.replace', 'kid.photo.remove']) assert.ok(actions.includes(a), a)
  assert.equal(JSON.stringify(await auditStore.listForTarget(kid.id)).includes('p_'), false)
})

test('upload without the consent box is refused', async () => {
  const { parent, kid } = await scene()
  for (const consent of [null, 'no']) {
    const r = await upload(parent, kid.id, await png(), { consent, type: 'image/png' })
    assert.equal(r.status, 400)
    assert.equal(r.body.code, 'consent_required')
  }
  assert.equal((await photoStorage().list()).length, 0)
})

test('another parent cannot upload, see or remove the photo (404)', async () => {
  const { parent, other, kid } = await scene()
  assert.equal((await upload(parent, kid.id, await png(), { type: 'image/png' })).status, 201)
  assert.equal((await upload(other, kid.id, await png(), { type: 'image/png' })).status, 404)
  assert.equal((await getParentPhoto(other, kid.id)).status, 404)
  assert.equal((await request(app).delete('/api/classroom/parents/kids/' + kid.id + '/photo').set(auth(other))).status, 404)
  assert.equal((await photoStorage().list()).length, 1)
})

test('unauthenticated requests are denied', async () => {
  const { kid, codeA, studentId } = await scene()
  assert.equal((await upload(null, kid.id, await png())).status, 401)
  assert.equal((await getParentPhoto(null, kid.id)).status, 401)
  assert.equal((await request(app).delete('/api/classroom/parents/kids/' + kid.id + '/photo')).status, 401)
  assert.equal((await teacherPhoto(null, codeA, studentId)).status, 401)
})

test("the teacher of the child's class sees the photo; a teacher of another class does not", async () => {
  const { parent, other, teacherA, teacherB, codeA, codeB, kid, studentId } = await scene()
  assert.equal((await upload(parent, kid.id, await webp(), { type: 'image/webp' })).status, 201)
  const rosterA = (await request(app).get('/api/practice/classes/' + codeA + '/roster').set(auth(teacherA))).body
  assert.equal(rosterA.studentPhotos, true)
  assert.equal(rosterA.students.find((s) => s.id === studentId).hasPhoto, true)
  const ok = await teacherPhoto(teacherA, codeA, studentId)
  assert.equal(ok.status, 200)
  assert.equal(ok.headers['content-type'], 'image/jpeg')
  // Teacher B asks through their own class, naming A's student: not in B's class.
  assert.equal((await teacherPhoto(teacherB, codeB, studentId)).status, 404)
  // Teacher B asks through A's class: not B's class.
  assert.equal((await teacherPhoto(teacherB, codeA, studentId)).status, 404)
  // A parent account is not a teacher.
  assert.equal((await teacherPhoto(other, codeA, studentId)).status, 403)
  // Teachers can never upload or remove.
  assert.equal((await upload(teacherA, kid.id, await png())).status, 404)
})

test('a child device never receives the photo', async () => {
  const { parent, kid, codeA } = await scene()
  await upload(parent, kid.id, await png(), { type: 'image/png' })
  const { linkCode } = (await request(app).post('/api/classroom/parents/kids/' + kid.id + '/classes/' + codeA + '/link-code').set(auth(parent))).body
  const linked = await request(app).post('/api/classroom/link').send({ code: linkCode })
  assert.equal(linked.status, 201)
  assert.equal(JSON.stringify(linked.body).toLowerCase().includes('photo'), false)
  const today = await request(app).get('/api/classroom/me/today').set({ Authorization: 'Student ' + linked.body.token })
  assert.equal(today.status, 200)
  assert.equal(JSON.stringify(today.body).toLowerCase().includes('photo'), false)
})

test('flag off: every photo route is a 404 and responses carry no photo field; other classroom routes still work', async () => {
  const { parent, teacherA, codeA, kid, studentId } = await scene()
  await upload(parent, kid.id, await png(), { type: 'image/png' })
  await appConfigStore.set('classroom.studentPhotos', false)
  assert.equal((await upload(parent, kid.id, await png())).status, 404)
  assert.equal((await getParentPhoto(parent, kid.id)).status, 404)
  assert.equal((await request(app).delete('/api/classroom/parents/kids/' + kid.id + '/photo').set(auth(parent))).status, 404)
  assert.equal((await teacherPhoto(teacherA, codeA, studentId)).status, 404)
  const list = (await request(app).get('/api/classroom/parents/kids').set(auth(parent))).body
  assert.equal('photo' in list.kids[0], false)
  const detail = await request(app).get('/api/classroom/parents/kids/' + kid.id).set(auth(parent))
  assert.equal(detail.status, 200)
  assert.equal('photo' in detail.body.kid, false)
  const roster = (await request(app).get('/api/practice/classes/' + codeA + '/roster').set(auth(teacherA))).body
  assert.equal('studentPhotos' in roster, false)
  assert.equal('hasPhoto' in roster.students[0], false)
  assert.equal((await request(app).get('/api/classroom/config')).body.studentPhotos, false)
  // Classroom off hides photos even if the photo flag is on.
  await appConfigStore.set('classroom.studentPhotos', true)
  await appConfigStore.set('classroom.enabled', false)
  assert.equal((await getParentPhoto(parent, kid.id)).status, 404)
  assert.equal((await request(app).get('/api/classroom/config')).body.studentPhotos, false)
})

test('student photos default off', async () => {
  appConfigStore._reset()
  assert.equal(await appConfigStore.get('classroom.studentPhotos'), false)
})

test('bad types and oversize files are rejected with a friendly message', async () => {
  const { parent, kid } = await scene()
  const gif = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#fff' } }).gif().toBuffer()
  const bad = [
    [gif, 'image/gif'],
    [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'image/svg+xml'],
    [Buffer.from('%PDF-1.4 demo'), 'application/pdf'],
    [Buffer.from('hello'), 'image/jpeg'],
    [gif, 'image/jpeg'], // a GIF declared as JPEG: magic bytes decide
  ]
  for (const [buf, type] of bad) {
    const r = await upload(parent, kid.id, buf, { type })
    assert.equal(r.status, 415, type + ': ' + JSON.stringify(r.body))
    assert.match(r.body.error, /JPEG, PNG, WebP or HEIC/)
  }
  const big = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(4 * 1024 * 1024)])
  const over = await upload(parent, kid.id, big)
  assert.equal(over.status, 413)
  assert.equal(over.body.error, 'That photo is too large. Try a smaller one.')
  assert.equal((await photoStorage().list()).length, 0)
})

test('EXIF and GPS metadata are stripped, and the photo is a 512 px square JPEG', async () => {
  const { parent, kid } = await scene()
  const src = await jpegWithExif()
  const sm = await sharp(src).metadata()
  assert.ok(sm.exif, 'fixture has EXIF')
  assert.ok(sm.exif.includes(Buffer.from('demo-camera')), 'fixture names a camera')
  assert.equal((await upload(parent, kid.id, src)).status, 201)
  const got = await getParentPhoto(parent, kid.id)
  const m = await sharp(got.body).metadata()
  assert.equal(m.format, 'jpeg')
  assert.equal(m.width, 512)
  assert.equal(m.height, 512)
  assert.equal(m.exif, undefined)
  assert.equal(m.xmp, undefined)
  assert.equal(m.iptc, undefined)
  assert.equal(m.orientation, undefined)
  assert.equal(got.body.includes(Buffer.from('demo-camera')), false)
  assert.equal(got.body.includes(Buffer.from('Exif')), false)
  assert.equal(got.body.includes(Buffer.from('GPS')), false)
})

test('PNG and WebP are accepted and stored as JPEG; HEIC is converted when a sample is given', async () => {
  const { parent, kid } = await scene()
  for (const [buf, type] of [[await png(), 'image/png'], [await webp(), 'image/webp']]) {
    const r = await upload(parent, kid.id, buf, { type })
    assert.ok([200, 201].includes(r.status), JSON.stringify(r.body))
    assert.equal((await sharp((await getParentPhoto(parent, kid.id)).body).metadata()).format, 'jpeg')
  }
  const sample = process.env.TEST_HEIC_SAMPLE || ''
  if (sample) {
    const heic = await fs.readFile(sample)
    assert.equal(sniffImage(heic), 'heic')
    const r = await upload(parent, kid.id, heic, { type: 'image/heic' })
    assert.equal(r.status, 200, JSON.stringify(r.body))
  }
})

test('deleting the kid profile deletes the photo and its stored object', async () => {
  const { parent, kid } = await scene()
  await upload(parent, kid.id, await png(), { type: 'image/png' })
  assert.equal((await photoStorage().list()).length, 1)
  assert.equal((await request(app).delete('/api/children/' + kid.id).set(auth(parent))).status, 200)
  assert.equal((await photoStorage().list()).length, 0)
  assert.equal(await photoStore.find(kid.id), null)
})

test('storage adapters: filesystem and S3 (fake S3 server) store, read, list and delete', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'egeez-photos-'))
  const file = filePhotoStorage(dir)
  const key = 'p_' + 'a'.repeat(32)
  await file.put(key, Buffer.from('abc'))
  assert.equal((await file.get(key)).toString(), 'abc')
  assert.deepEqual(await file.list(), [key])
  await file.delete(key)
  assert.equal(await file.get(key), null)
  await fs.rm(dir, { recursive: true, force: true })

  const objects = new Map()
  const seen = []
  const server = http.createServer((req, res) => {
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization || '', sse: req.headers['x-amz-server-side-encryption'] || '', acl: req.headers['x-amz-acl'] || '' })
    const u = new URL(req.url, 'http://x')
    if (req.method === 'GET' && u.searchParams.get('list-type') === '2') {
      const pfx = u.searchParams.get('prefix') || ''
      const keys = [...objects.keys()].filter((k) => k.startsWith(pfx))
      res.end('<ListBucketResult>' + keys.map((k) => '<Contents><Key>' + k + '</Key></Contents>').join('') + '<IsTruncated>false</IsTruncated></ListBucketResult>')
      return
    }
    const k = decodeURIComponent(u.pathname.replace(/^\/demo-bucket\//, ''))
    if (req.method === 'PUT') { const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', () => { objects.set(k, Buffer.concat(chunks)); res.end() }); return }
    if (req.method === 'GET') { if (!objects.has(k)) { res.statusCode = 404; res.end(); return } res.end(objects.get(k)); return }
    if (req.method === 'DELETE') { objects.delete(k); res.statusCode = 204; res.end(); return }
    res.statusCode = 405; res.end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  try {
    const s3 = s3PhotoStorage({
      bucket: 'demo-bucket', prefix: 'student-photos', endpoint: 'http://127.0.0.1:' + server.address().port,
      credentials: async () => ({ accessKeyId: 'DEMOKEY', secretAccessKey: 'demosekret', sessionToken: '' }),
    })
    const k2 = 'p_' + 'b'.repeat(32)
    await s3.put(k2, Buffer.from('jpegbytes'))
    assert.equal((await s3.get(k2)).toString(), 'jpegbytes')
    assert.deepEqual([...objects.keys()], ['student-photos/' + k2])
    assert.deepEqual(await s3.list(), [k2])
    await s3.delete(k2)
    assert.equal(await s3.get(k2), null)
    assert.equal(objects.size, 0)
    for (const s of seen) {
      assert.match(s.auth, /^AWS4-HMAC-SHA256 Credential=DEMOKEY\/\d{8}\/us-east-1\/s3\/aws4_request, SignedHeaders=[a-z0-9;-]+, Signature=[0-9a-f]{64}$/)
      assert.equal(s.acl, '', 'no public ACL')
      if (s.method === 'PUT') assert.equal(s.sse, 'AES256')
    }
  } finally {
    server.close()
  }
})

after(() => { _setPhotoStorage(null) })
