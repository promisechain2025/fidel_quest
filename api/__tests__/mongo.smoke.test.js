/* Mongo path smoke test - the ONE test that runs the Mongoose branch.

   The rest of the suite runs in-memory (zero services), which is why the
   Mongoose-only `rawResult` money-path bug once slipped through. This test
   exercises the real database code end to end, but only when you point it at
   a disposable Mongo:

     TEST_MONGO_URI="mongodb://localhost:27017/egeez_smoke" npm test

   WITHOUT TEST_MONGO_URI it skips (so `npm test` stays service-free in CI and
   dev). TEST_MONGO_URI MUST be a throwaway database - the test drops it at
   the end. Run it against staging Mongo before every go-live. */
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'

const URI = process.env.TEST_MONGO_URI || ''
const RUN = Boolean(URI)

let store, connect, disconnect, mongoose

before(async () => {
  if (!RUN) return
  // config/store read MONGO_URI at import time, so set it before importing.
  process.env.MONGO_URI = URI
  ;({ store, connect, disconnect } = await import('../store.js'))
  mongoose = (await import('mongoose')).default
  const res = await connect()
  assert.equal(res.backend, 'mongo', 'smoke test must run against Mongo')
})

after(async () => {
  if (!RUN || !mongoose) return
  await mongoose.connection.dropDatabase() // disposable DB by contract
  await disconnect()
})

test('Mongo backend: full onboarding chain + idempotent money path', { skip: !RUN && 'set TEST_MONGO_URI to run' }, async () => {
  assert.equal(store.backend, 'mongo')

  // 1. Parent account + email verification
  const parent = await store.createUser({ name: 'P', email: 'p@smoke.test', passwordHash: 'x', role: 'parent', verifyToken: 'tok-parent' })
  assert.ok(parent._id)
  assert.equal(parent.emailVerified, false)
  assert.ok(await store.verifyEmailToken('tok-parent'))
  assert.equal((await store.findUserByEmail('p@smoke.test')).emailVerified, true)

  // 2. Teacher application -> approve -> appears on the board
  const appDoc = await store.addTeacherApplication({ name: 'Hana', email: 'h@smoke.test', languages: ['am'], subjectTags: ['amharic'], subjects: '', location: 'Addis' })
  const teacherId = String(appDoc._id)
  await store.setTeacherStatus(teacherId, 'approved')

  // 3. Intro request -> accept -> relationship exists
  const intro = await store.createIntro({ teacherId, parentId: String(parent._id), childName: 'K', message: 'Please teach us' })
  await store.setIntroStatus(intro.id, 'accepted')
  assert.equal(await store.hasAcceptedIntro(String(parent._id), teacherId), true)

  // 4. Child + link + snapshots -> subject-aware progress stats
  const kid = await store.createChild(String(parent._id), 'K')
  await store.setChildTeacher(String(parent._id), kid.id, teacherId, '2026-06-01')
  await store.saveSnapshot(String(parent._id), kid.id, { day: '2026-06-01', letters: 14, streak: 1, mask: '11' + '0'.repeat(31), nodesDone: 2, nodesTotal: 80 })
  await store.saveSnapshot(String(parent._id), kid.id, { day: '2026-06-20', letters: 56, streak: 1, mask: '1'.repeat(8) + '0'.repeat(25), nodesDone: 8, nodesTotal: 80 })
  const stats = await store.teacherProgressStats(teacherId, ['amharic'])
  assert.equal(stats.families, 1)
  assert.equal(stats.teachesLiteracy, true)
  assert.equal(stats.avgLettersGained, 42)

  const board = await store.listApprovedTeachers()
  const hana = board.find((t) => t.id === teacherId)
  assert.equal(hana.name, 'Hana')
  assert.equal(hana.email, undefined, 'directory never leaks emails')
  assert.deepEqual(hana.subjectTags, ['amharic'])

  // 5. The money path: exactly-once fulfillment. This is the exact shape the
  //    in-memory tests could not catch (findOneAndUpdate + includeResultMetadata).
  const first = await store.createOrderIfAbsent({ sessionId: 'cs_smoke', email: 'buyer@smoke.test', code: 'EGZTEST1', product: 'app' })
  assert.equal(first.created, true, 'first delivery creates the order')
  assert.ok(first.order && first.order.code === 'EGZTEST1')
  const second = await store.createOrderIfAbsent({ sessionId: 'cs_smoke', email: 'buyer@smoke.test', code: 'EGZOTHER', product: 'app' })
  assert.equal(second.created, false, 'duplicate delivery must NOT create a second order')
  assert.equal(second.order.code, 'EGZTEST1', 'idempotent: original code preserved')
  assert.equal((await store.findOrderBySessionId('cs_smoke')).code, 'EGZTEST1')
})

test('Mongo backend: classroom app config (appconfig collection)', { skip: !RUN && 'set TEST_MONGO_URI to run' }, async () => {
  const { appConfigStore, DEFAULTS } = await import('../appConfigStore.js')
  const config = (await import('../config.js')).default
  const coll = mongoose.connection.collection('appconfig')
  const defaults = { ...DEFAULTS, 'meetings.allowedHosts': ['zoom.us', 'meet.google.com'] }
  const env = { ...config.classroom }

  try {
    // 1. Empty collection -> built-in defaults, classroom off.
    assert.deepEqual(await appConfigStore.getAll(), defaults)
    assert.equal((await appConfigStore.publicConfig()).classroomEnabled, false)

    // 2. set/get round trip on the real database.
    await appConfigStore.set('classroom.enabled', true, { updatedBy: 'smoke' })
    await appConfigStore.set('join.opensMinutesBefore', 15)
    await appConfigStore.set('meetings.allowedHosts', ['meet.google.com'])
    assert.equal(await appConfigStore.get('classroom.enabled'), true)
    assert.equal(await appConfigStore.get('join.opensMinutesBefore'), 15)
    assert.deepEqual(await appConfigStore.get('meetings.allowedHosts'), ['meet.google.com'])
    const row = await coll.findOne({ key: 'classroom.enabled' })
    assert.equal(row.value, true)
    assert.equal(row.updatedBy, 'smoke')

    // 3. Upsert overwrites in place: still one row per key.
    await appConfigStore.set('join.opensMinutesBefore', 20)
    assert.equal(await appConfigStore.get('join.opensMinutesBefore'), 20)
    assert.equal(await coll.countDocuments({ key: 'join.opensMinutesBefore' }), 1)
    assert.equal(await coll.countDocuments({}), 3)

    // 4. The unique key index is really there.
    await mongoose.model('AppConfig').init()
    await assert.rejects(() => coll.insertOne({ key: 'join.opensMinutesBefore', value: 30 }), /E11000|duplicate key/)

    // 5. Invalid writes are refused and store nothing.
    await assert.rejects(() => appConfigStore.set('jwt.secret', 'x'), /invalid app config/)
    await assert.rejects(() => appConfigStore.set('billing.graceDays', 61), /invalid app config/)
    assert.equal(await coll.countDocuments({}), 3)

    // 6. Precedence: defaults < env < stored rows, with one exception: an
    //    explicit CLASSROOM_ENABLED=0 is an off switch that beats a stored "on".
    config.classroom.enabled = null
    config.classroom.appConfigDefaults = { 'join.opensMinutesBefore': 5, 'billing.graceDays': 14 }
    let cfg = await appConfigStore.getAll()
    assert.equal(cfg['classroom.enabled'], true, 'with no CLASSROOM_ENABLED the stored row decides')
    config.classroom.enabled = false
    cfg = await appConfigStore.getAll()
    assert.equal(cfg['classroom.enabled'], false, 'CLASSROOM_ENABLED=0 beats a stored "on"')
    assert.equal(cfg['join.opensMinutesBefore'], 20, 'stored row beats APP_CONFIG_DEFAULTS')
    assert.equal(cfg['billing.graceDays'], 14, 'env beats the built-in default')
    assert.equal(cfg['join.closesAtEnd'], true, 'built-in default when nothing else is set')

    // 7. Invalid or unknown rows written straight to the database are
    //    dropped on read; the env/default value shows through.
    await coll.updateOne({ key: 'classroom.enabled' }, { $set: { value: 'yes' } })
    await coll.updateOne({ key: 'meetings.allowedHosts' }, { $set: { value: ['http://evil.example/x'] } })
    await coll.insertOne({ key: 'billing.graceDays', value: 9999 })
    await coll.insertOne({ key: 'jwt.secret', value: 'leak-sentinel' })
    cfg = await appConfigStore.getAll()
    assert.equal(cfg['classroom.enabled'], false)
    assert.deepEqual(cfg['meetings.allowedHosts'], ['zoom.us', 'meet.google.com'])
    assert.equal(cfg['billing.graceDays'], 14)
    assert.ok(!('jwt.secret' in cfg))
    const pub = await appConfigStore.publicConfig()
    assert.equal(pub.classroomEnabled, false)
    assert.ok(!JSON.stringify(pub).includes('leak-sentinel'))
  } finally {
    config.classroom.enabled = env.enabled
    config.classroom.appConfigDefaults = env.appConfigDefaults
  }
})

test('Mongo backend: classroom slice 1 (usernames, kid profiles, seats, schedule, link, audit)', { skip: !RUN && 'set TEST_MONGO_URI to run' }, async () => {
  const { practiceStore, sha256 } = await import('../practiceStore.js')
  const { classroomStore } = await import('../classroomStore.js')
  const { auditStore } = await import('../auditStore.js')
  const { issueLinkCode, normalizeLinkCode, removeChildFromClasses, nextClassView } = await import('../classroomService.js')
  await mongoose.model('User').init()

  // 1. Usernames: unique when set, absent on accounts without one.
  const p1 = await store.createUser({ name: 'Demo Parent One', email: 'parent1.demo@easygeez.com', passwordHash: 'x', role: 'parent', verifyToken: 'tok-c1', username: 'DemoParent', demo: true })
  const p2 = await store.createUser({ name: 'Demo Parent Two', email: 'parent2.demo@easygeez.com', passwordHash: 'x', role: 'parent', verifyToken: 'tok-c2' })
  const p3 = await store.createUser({ name: 'Demo Parent Three', email: 'parent3.demo@easygeez.com', passwordHash: 'x', role: 'parent', verifyToken: 'tok-c3' })
  assert.equal(String((await store.findUserByUsername(' DEMOPARENT '))._id), String(p1._id))
  assert.equal((await store.findUserByEmail('parent1.demo@easygeez.com')).demo, true)
  assert.equal(await store.findUserByUsername('nobody'), null)
  assert.equal(await store.setUsername(p2._id, 'demoparent'), false, 'a taken username is refused by the unique index')
  assert.equal(await store.setUsername(p2._id, 'demotwo'), true)
  assert.equal(String((await store.findUserByUsername('demotwo'))._id), String(p2._id))
  assert.equal(await store.setUsername(p2._id, ''), true)
  assert.equal(await store.findUserByUsername('demotwo'), null)
  assert.equal((await store.findUserById(p3._id)).username, undefined, 'two accounts without a username do not collide')

  // 2. Kid profile fields: create, edit, ownership.
  const parentId = String(p1._id)
  const kid = await store.createChild(parentId, { name: 'Demo Kid A', avatar: 'anbessa', ageBand: '6-7', demo: true })
  assert.deepEqual(kid, { id: kid.id, name: 'Demo Kid A', avatar: 'anbessa', ageBand: '6-7' })
  assert.equal((await store.createChild(parentId, 'Demo Kid B')).avatar, '', 'the name-only signature still works')
  assert.equal(await store.updateChild(String(p2._id), kid.id, { name: 'Taken' }), null, "another parent cannot edit")
  assert.equal(await store.updateChild(parentId, 'not-an-object-id', { name: 'X' }), null)
  const edited = await store.updateChild(parentId, kid.id, { avatar: 'kokeb', ageBand: '' })
  assert.deepEqual([edited.name, edited.avatar, edited.ageBand], ['Demo Kid A', 'kokeb', ''])
  assert.deepEqual((await store.listChildren(parentId)).map((c) => [c.name, c.avatar]), [['Demo Kid A', 'kokeb'], ['Demo Kid B', '']])

  // 3. Seat + roster row + one-time device code (atomic single use).
  const cls = await practiceStore.createClass('teacher-smoke', { name: 'DEMO Saturday Beginners', goalMin: 15, demo: true })
  const student = await practiceStore.addStudent(cls.code, 'Demo Kid A', sha256('unused-placeholder'))
  const seat = await classroomStore.createEnrollment({ childId: kid.id, parentId, classCode: cls.code, studentId: student.id })
  // The model is created on first use and builds its indexes in the
  // background; wait for them before leaning on the unique index.
  await mongoose.model('Enrollment').init()
  await assert.rejects(() => classroomStore.createEnrollment({ childId: kid.id, parentId, classCode: cls.code, studentId: 'other' }), /E11000|duplicate key/, 'one seat per child per class')
  assert.deepEqual([seat.status, seat.linkCodePending, seat.linkedAt], ['active', false, null])
  // Two seats with no pending code must not collide on the link-code index.
  const kidB = (await store.listChildren(parentId))[1]
  const studentB = await practiceStore.addStudent(cls.code, 'Demo Kid B', sha256('unused-placeholder-b'))
  await classroomStore.createEnrollment({ childId: kidB.id, parentId, classCode: cls.code, studentId: studentB.id })

  const { linkCode, linkCodeExpiresAt } = await issueLinkCode(seat)
  assert.ok(Date.parse(linkCodeExpiresAt) > Date.now())
  assert.equal((await classroomStore.findEnrollment(kid.id, cls.code)).linkCodePending, true)
  const hash = sha256(normalizeLinkCode(linkCode))
  assert.equal(await classroomStore.consumeLinkCode(sha256('WRONGCODE1')), null)
  const [a, b] = await Promise.all([classroomStore.consumeLinkCode(hash), classroomStore.consumeLinkCode(hash)])
  assert.equal([a, b].filter(Boolean).length, 1, 'a link code can be spent exactly once, even under a race')
  const spent = await classroomStore.findEnrollment(kid.id, cls.code)
  assert.deepEqual([spent.linkCodePending, Boolean(spent.linkedAt)], [false, true])
  await classroomStore.setLinkCode(seat.id, sha256('EXPIREDCODE'), new Date(Date.now() - 1000))
  assert.equal(await classroomStore.consumeLinkCode(sha256('EXPIREDCODE')), null, 'an expired code is refused')
  assert.equal((await classroomStore.findEnrollmentByStudent(student.id)).childId, kid.id)

  // 4. Device token swap, rename, and per-student day rows.
  await practiceStore.setStudentToken(student.id, sha256('device-token'))
  assert.equal((await practiceStore.findStudentByTokenHash(sha256('device-token'))).id, student.id)
  assert.equal(await practiceStore.findStudentByTokenHash(sha256('unused-placeholder')), null)
  await practiceStore.renameStudent(student.id, 'Demo Kid Abel')
  assert.equal((await practiceStore.findStudent(student.id)).name, 'Demo Kid Abel')
  assert.equal(await practiceStore.findStudent('not-an-object-id'), null)
  const dayRow = (day, activeMin) => ({ day, activeMin, prayerMin: 0, sessions: 1, items: 5, answered: 4, correct: 3, lessons: 1, games: 0, flags: { rapidTap: 0, randomTap: 0, audioLoop: 0 } })
  await practiceStore.upsertDay(student, dayRow('2026-12-02', 20))
  await practiceStore.upsertDay(student, dayRow('2026-12-01', 10))
  await practiceStore.upsertDay(studentB, dayRow('2026-12-01', 99))
  assert.deepEqual((await practiceStore.listDaysForStudent(student.id, '2026-12-01', '2026-12-31')).map((d) => [d.day, d.activeMin]), [['2026-12-01', 10], ['2026-12-02', 20]])
  assert.deepEqual(await practiceStore.listDaysForStudent(student.id, '2027-01-01', '2027-01-31'), [])

  // 5. Schedule and the class meeting link (one per class, upserted).
  const soon = Date.now() + 5 * 60000
  const s1 = await classroomStore.addSession(cls.code, { title: 'Saturday fidel class', startsAt: new Date(soon), endsAt: new Date(soon + 3600000), timeZone: 'America/Chicago', recurrence: { freq: 'weekly', byWeekday: [0, 1, 2, 3, 4, 5, 6], until: '2099-12-31' } })
  const s2 = await classroomStore.addSession(cls.code, { title: 'One-off', startsAt: new Date(soon + 86400000), endsAt: new Date(soon + 90000000), timeZone: 'UTC', recurrence: null })
  assert.deepEqual(s1.recurrence, { freq: 'weekly', byWeekday: [0, 1, 2, 3, 4, 5, 6], until: '2099-12-31' })
  assert.equal(s2.recurrence, null)
  assert.deepEqual((await classroomStore.listSessions(cls.code)).map((s) => s.title), ['Saturday fidel class', 'One-off'])
  assert.equal(await classroomStore.deleteSession('OTHER1', s2.id), false, 'a session is only deleted through its own class')
  assert.equal(await classroomStore.deleteSession(cls.code, 'not-an-object-id'), false)
  assert.equal(await classroomStore.deleteSession(cls.code, s2.id), true)
  assert.equal(await classroomStore.getMeeting(cls.code), null)
  await classroomStore.setMeeting(cls.code, { provider: 'zoom', joinUrl: 'https://zoom.us/j/1', updatedBy: 'teacher-smoke' })
  const meeting = await classroomStore.setMeeting(cls.code, { provider: 'meet', joinUrl: 'https://meet.google.com/demo-fake-link', updatedBy: 'teacher-smoke' })
  assert.deepEqual([meeting.provider, meeting.joinUrl, Boolean(meeting.updatedAt)], ['meet', 'https://meet.google.com/demo-fake-link', true])
  assert.equal(await mongoose.connection.collection('meetings').countDocuments({ classCode: cls.code }), 1)
  // The Join window is open (class starts in 5 minutes): a kid gets the url.
  const view = await nextClassView(cls.code, { forKid: true })
  assert.deepEqual([view.session.title, view.meeting.label, view.meeting.joinUrl], ['Saturday fidel class', 'Google Meet', 'https://meet.google.com/demo-fake-link'])

  // 6. Audit log: append-only rows, read back in order.
  await auditStore.add({ actorId: parentId, actorRole: 'parent', action: 'kid.create', targetType: 'kid', targetId: kid.id, ip: '203.0.113.9', detail: { fields: ['name'] } })
  await auditStore.add({ actorRole: 'device', action: 'kid.device.link', targetType: 'kid', targetId: kid.id, ip: '203.0.113.9', detail: { classCode: cls.code } })
  const log = await auditStore.listForTarget(kid.id)
  assert.deepEqual(log.map((r) => [r.action, r.actorRole, r.actorId]), [['kid.create', 'parent', parentId], ['kid.device.link', 'device', '']])
  assert.match(log[0].ipHash, /^[0-9a-f]{24}$/)
  assert.deepEqual(log[0].detail, { fields: ['name'] })
  assert.equal(await mongoose.connection.collection('auditlog').countDocuments({ targetId: kid.id }), 2)

  // 7. Teardown paths: removing a child's seats, then a whole class.
  await removeChildFromClasses(kid.id)
  assert.deepEqual(await classroomStore.listEnrollmentsForChild(kid.id), [])
  assert.equal(await practiceStore.findStudent(student.id), null)
  assert.deepEqual(await practiceStore.listDaysForStudent(student.id, '0000-00-00', '9999-99-99'), [])
  assert.equal((await classroomStore.listEnrollmentsForChild(kidB.id)).length, 1, "the sibling's seat is untouched")
  await classroomStore.deleteEnrollmentsForStudent(studentB.id)
  assert.deepEqual(await classroomStore.listEnrollmentsForChild(kidB.id), [])
  await classroomStore.deleteClassData(cls.code)
  assert.deepEqual([await classroomStore.listSessions(cls.code), await classroomStore.getMeeting(cls.code)], [[], null])
})

test('Mongo backend: removing a student never touches another class', { skip: !RUN && 'set TEST_MONGO_URI to run' }, async () => {
  const { practiceStore, sha256 } = await import('../practiceStore.js')
  const a = await practiceStore.createClass('teacher-a-smoke', { name: 'A', goalMin: 15 })
  const b = await practiceStore.createClass('teacher-b-smoke', { name: 'B', goalMin: 15 })
  const student = await practiceStore.addStudent(a.code, 'Demo Kid A', sha256('smoke-token-a'))
  const day = new Date().toISOString().slice(0, 10)
  await practiceStore.upsertDay(student, { day, activeMin: 30, prayerMin: 0, sessions: 1, items: 10, answered: 10, correct: 9, lessons: 1, games: 0, flags: { rapidTap: 0, randomTap: 0, audioLoop: 0 } })
  await practiceStore.addSubmission(student, { seed: 4242, total: 5, score: 4, day, missed: ['ha'] })

  // Naming A's student under B's class code removes nothing.
  assert.equal(await practiceStore.removeStudent(b.code, student.id), false)
  assert.equal((await practiceStore.listStudents(a.code)).length, 1)
  assert.equal((await practiceStore.listDays(a.code, '0000-00-00', '9999-99-99')).length, 1)
  assert.equal((await practiceStore.listSubmissions(a.code)).length, 1)
  // A malformed id is refused the same way.
  assert.equal(await practiceStore.removeStudent(a.code, 'not-an-id'), false)
  assert.equal((await practiceStore.listDays(a.code, '0000-00-00', '9999-99-99')).length, 1)

  // The student's own class removes the roster row and its rows.
  assert.equal(await practiceStore.removeStudent(a.code, student.id), true)
  assert.equal((await practiceStore.listStudents(a.code)).length, 0)
  assert.equal((await practiceStore.listDays(a.code, '0000-00-00', '9999-99-99')).length, 0)
  assert.equal((await practiceStore.listSubmissions(a.code)).length, 0)
})
