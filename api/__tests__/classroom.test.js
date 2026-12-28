/* Classroom slice 1: parent-controlled kid profiles, class seats, device
   link codes, the kid's "today's class" view, the teacher's schedule and
   meeting link, username sign-in, permissions, the off flag and the audit
   log. In-memory store; the Mongo path is in mongo.smoke.test.js. */
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import { createApp } from '../app.js'
import { store } from '../store.js'
import { practiceStore } from '../practiceStore.js'
import { classroomStore } from '../classroomStore.js'
import { appConfigStore } from '../appConfigStore.js'
import { auditStore } from '../auditStore.js'
import { _resetRateLimits } from '../middleware.js'
import { normalizeLinkCode, LINK_CODE_DAYS } from '../classroomService.js'
import { AVATARS, AGE_BANDS } from '../kidProfile.js'

const app = createApp()
beforeEach(async () => {
  store._reset(); practiceStore._reset(); classroomStore._reset(); appConfigStore._reset(); auditStore._reset(); _resetRateLimits()
  await appConfigStore.set('classroom.enabled', true)
})

const auth = (tok) => ({ Authorization: `Bearer ${tok}` })
const kidAuth = (tok) => ({ Authorization: `Student ${tok}` })
const iso = (ms) => new Date(ms).toISOString()

async function account(email, role = 'parent', extra = {}) {
  const res = await request(app).post('/api/auth/register').send({ name: 'Demo Grown-up', email, password: 'longenough1', role, ...extra })
  assert.equal(res.status, 201, JSON.stringify(res.body))
  await request(app).post('/api/auth/verify').send({ token: store._peekVerifyToken(email) })
  return res.body.token
}
async function newClass(teacher, name = 'DEMO Saturday Beginners') {
  const res = await request(app).post('/api/practice/classes').set(auth(teacher)).send({ name, goalMin: 15 })
  return res.body.class.code
}
async function newKid(parent, body = { name: 'Demo Kid A', avatar: 'anbessa', ageBand: '6-7' }) {
  const res = await request(app).post('/api/children').set(auth(parent)).send(body)
  assert.equal(res.status, 201, JSON.stringify(res.body))
  return res.body.child
}
const enroll = (parent, kidId, code) => request(app).post(`/api/classroom/parents/kids/${kidId}/classes`).set(auth(parent)).send({ code })
/** Enrol and, as the teacher would, approve the new seat, then hand back the
    device code the parent gets once the seat is approved. Tests of the
    approval step itself call `enroll` directly. */
async function enrollApproved(parent, kidId, code) {
  const res = await enroll(parent, kidId, code)
  if (res.status !== 201 && res.status !== 200) return res
  const e = await classroomStore.findEnrollment(kidId, res.body.class.code)
  if (e && e.status !== 'active') await classroomStore.setEnrollmentStatus(e.id, 'active')
  if (!res.body.linkCode) {
    const again = await enroll(parent, kidId, code)
    again.status = res.status
    return again
  }
  return res
}
/** A session whose Join window is open right now. */
const liveSession = (teacher, code, { startInMin = -5, minutes = 60 } = {}) => request(app).post(`/api/classroom/classes/${code}/sessions`).set(auth(teacher))
  .send({ title: 'Saturday fidel class', startsAt: iso(Date.now() + startInMin * 60000), endsAt: iso(Date.now() + (startInMin + minutes) * 60000), timeZone: 'America/Chicago' })
const setMeeting = (teacher, code, body = { provider: 'meet', joinUrl: 'https://meet.google.com/demo-fake-link' }) => request(app).put(`/api/classroom/classes/${code}/meeting`).set(auth(teacher)).send(body)

/* ── the off flag ── */

test('with classroom.enabled off every classroom route is a plain 404', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  const kid = await newKid(parent)
  await appConfigStore.set('classroom.enabled', false)
  const calls = [
    request(app).get('/api/classroom/parents/kids').set(auth(parent)),
    request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(parent)),
    request(app).post(`/api/classroom/parents/kids/${kid.id}/classes`).set(auth(parent)).send({ code }),
    request(app).post('/api/classroom/link').send({ code: 'ABCDE-FGHJK' }),
    request(app).get('/api/classroom/me/today').set(kidAuth('x')),
    request(app).get(`/api/classroom/classes/${code}`).set(auth(teacher)),
    request(app).put(`/api/classroom/classes/${code}/meeting`).set(auth(teacher)).send({ provider: 'meet', joinUrl: 'https://meet.google.com/x' }),
    request(app).get('/api/classroom/parents/kids'), // not even a 401 that would reveal the route
  ]
  for (const res of await Promise.all(calls)) {
    assert.equal(res.status, 404)
    assert.deepEqual(res.body, { error: 'Not found' })
  }
  // The public flag endpoint and the existing children API keep working.
  assert.equal((await request(app).get('/api/classroom/config')).body.classroomEnabled, false)
  assert.equal((await request(app).get('/api/children').set(auth(parent))).body.children.length, 1)
})

/* ── parent account: username or email ── */

test('a parent signs in with a username or with the email, same password', async () => {
  await account('parent1.demo@easygeez.com', 'parent', { username: 'DemoParent' })
  const byName = await request(app).post('/api/auth/login').send({ login: 'demoparent', password: 'longenough1' })
  assert.equal(byName.status, 200)
  assert.equal(byName.body.user.username, 'demoparent')
  assert.equal(byName.body.user.email, 'parent1.demo@easygeez.com')
  assert.equal((await request(app).post('/api/auth/login').send({ login: ' DEMOPARENT ', password: 'longenough1' })).status, 200)
  assert.equal((await request(app).post('/api/auth/login').send({ login: 'parent1.demo@easygeez.com', password: 'longenough1' })).status, 200)
  // The original { email, password } body is untouched.
  const legacy = await request(app).post('/api/auth/login').send({ email: 'parent1.demo@easygeez.com', password: 'longenough1' })
  assert.equal(legacy.status, 200)
  assert.ok(legacy.body.token)
  const wrong = await request(app).post('/api/auth/login').send({ login: 'demoparent', password: 'not-the-password' })
  assert.equal(wrong.status, 401)
  assert.equal(wrong.body.error, 'Wrong username, email or password')
  const unknown = await request(app).post('/api/auth/login').send({ login: 'nobodyhere', password: 'longenough1' })
  assert.deepEqual([unknown.status, unknown.body.error], [401, 'Wrong username, email or password']) // same answer as a wrong password
  assert.equal((await request(app).post('/api/auth/login').send({ email: 'parent1.demo@easygeez.com', password: 'nope' })).body.error, 'Wrong email or password')
})

test('usernames are validated, unique, and can be set later', async () => {
  const reg = (username, email) => request(app).post('/api/auth/register').send({ name: 'P', email, password: 'longenough1', username })
  for (const bad of ['ab', '1abc', 'has space', 'a@b.co', 'x'.repeat(25), 'dash-ed']) assert.equal((await reg(bad, `u${Math.random()}@easygeez.com`)).status, 400, bad)
  _resetRateLimits() // the shared sign-in limit (10 per 15 min) is not under test here
  assert.equal((await reg('demoparent', 'a.demo@easygeez.com')).status, 201)
  const dup = await reg('DemoParent', 'b.demo@easygeez.com')
  assert.deepEqual([dup.status, dup.body.error], [409, 'That username is taken'])
  assert.equal(await store.findUserByEmail('b.demo@easygeez.com'), null) // the losing registration created nothing

  _resetRateLimits()
  const tok = await account('c.demo@easygeez.com')
  assert.equal((await request(app).get('/api/auth/me').set(auth(tok))).body.user.username, '')
  assert.equal((await request(app).put('/api/auth/username').set(auth(tok)).send({ username: 'demoparent' })).status, 409)
  assert.equal((await request(app).put('/api/auth/username').set(auth(tok)).send({ username: 'no' })).status, 400)
  assert.equal((await request(app).put('/api/auth/username').send({ username: 'demothree' })).status, 401)
  const set = await request(app).put('/api/auth/username').set(auth(tok)).send({ username: 'DemoThree' })
  assert.equal(set.body.user.username, 'demothree')
  assert.equal((await request(app).post('/api/auth/login').send({ login: 'demothree', password: 'longenough1' })).status, 200)
  await request(app).put('/api/auth/username').set(auth(tok)).send({ username: '' })
  assert.equal((await request(app).post('/api/auth/login').send({ login: 'demothree', password: 'longenough1' })).status, 401)
})

/* ── kid profiles ── */

test('parent creates, edits and removes a kid profile; only minimal fields are stored', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const made = await request(app).post('/api/children').set(auth(parent))
    .send({ name: '  Demo   Kid A ', avatar: 'anbessa', ageBand: '6-7', email: 'kid@example.com', phone: '555', birthday: '2019-01-01', photo: 'x', location: 'y' })
  assert.equal(made.status, 201)
  assert.deepEqual(made.body.child, { id: made.body.child.id, name: 'Demo Kid A', avatar: 'anbessa', ageBand: '6-7' })
  const id = made.body.child.id

  const edited = await request(app).patch(`/api/children/${id}`).set(auth(parent)).send({ name: 'Demo Kid Abel', avatar: 'kokeb', ageBand: '8-10', birthday: '2019-01-01' })
  assert.equal(edited.status, 200)
  assert.deepEqual(edited.body.child, { id, name: 'Demo Kid Abel', teacherId: '', teacherSince: '', avatar: 'kokeb', ageBand: '8-10' })
  const partial = await request(app).patch(`/api/children/${id}`).set(auth(parent)).send({ ageBand: '' })
  assert.deepEqual([partial.body.child.name, partial.body.child.avatar, partial.body.child.ageBand], ['Demo Kid Abel', 'kokeb', ''])

  // Nothing but the allow-listed fields ever reaches the stored record.
  const stored = JSON.stringify(await store.listChildren((await request(app).get('/api/auth/me').set(auth(parent))).body.user.id))
  for (const leak of ['kid@example.com', '555', '2019-01-01', 'birthday', 'email', 'phone', 'photo', 'location']) assert.ok(!stored.includes(leak), leak)

  assert.equal((await request(app).delete(`/api/children/${id}`).set(auth(parent))).status, 200)
  assert.deepEqual((await request(app).get('/api/classroom/parents/kids').set(auth(parent))).body.kids, [])
  assert.equal((await request(app).delete(`/api/children/${id}`).set(auth(parent))).status, 404)
})

test('kid profile validation', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const post = (body) => request(app).post('/api/children').set(auth(parent)).send(body)
  assert.equal((await post({})).status, 400)
  assert.equal((await post({ name: '   ' })).status, 400)
  assert.equal((await post({ name: 'kid@example.com' })).status, 400) // an email is not a name
  assert.equal((await post({ name: 'Demo Kid A', avatar: 'dragon' })).status, 400)
  assert.equal((await post({ name: 'Demo Kid A', ageBand: '2019-01-01' })).status, 400)
  assert.equal((await post({ name: 'Demo Kid A', ageBand: 7 })).status, 400)
  const clean = await post({ name: '<b>Demo</b>\u0000 Kid', avatar: AVATARS[3], ageBand: AGE_BANDS[0] })
  assert.equal(clean.body.child.name, 'b Demo /b Kid')
  assert.equal((await post({ name: 'x'.repeat(200) })).body.child.name.length, 40)
  const kid = clean.body.child
  const patch = (body) => request(app).patch(`/api/children/${kid.id}`).set(auth(parent)).send(body)
  assert.equal((await patch({})).status, 400)
  assert.equal((await patch({ birthday: '2019-01-01' })).status, 400) // nothing editable in the body
  assert.equal((await patch({ name: '' })).status, 400)
  assert.equal((await patch({ avatar: 'dragon' })).status, 400)
  assert.equal((await request(app).patch(`/api/children/${kid.id}`).send({ name: 'X' })).status, 401)
})

test('the original name-only children API still works', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const made = await request(app).post('/api/children').set(auth(parent)).send({ name: 'Demo Kid B' })
  assert.equal(made.status, 201)
  assert.equal(made.body.child.name, 'Demo Kid B')
  const list = await request(app).get('/api/children').set(auth(parent))
  assert.deepEqual(list.body.children, [{ id: made.body.child.id, name: 'Demo Kid B', teacherId: '', teacherSince: '', avatar: '', ageBand: '' }])
})

test('a parent can never see, edit, enrol or remove another family\'s child', async () => {
  const mine = await account('parent1.demo@easygeez.com')
  const other = await account('parent2.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  const kid = await newKid(mine)
  await enrollApproved(mine, kid.id, code)

  assert.deepEqual((await request(app).get('/api/classroom/parents/kids').set(auth(other))).body.kids, [])
  const tries = [
    request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(other)),
    request(app).patch(`/api/children/${kid.id}`).set(auth(other)).send({ name: 'Taken' }),
    request(app).delete(`/api/children/${kid.id}`).set(auth(other)),
    enroll(other, kid.id, code),
    request(app).post(`/api/classroom/parents/kids/${kid.id}/classes/${code}/link-code`).set(auth(other)),
    request(app).delete(`/api/classroom/parents/kids/${kid.id}/classes/${code}`).set(auth(other)),
    request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(teacher)), // a teacher is not the parent either
  ]
  for (const res of await Promise.all(tries)) assert.deepEqual([res.status, res.body.error], [404, 'Child not found'])
  for (const path of ['/api/classroom/parents/kids', `/api/classroom/parents/kids/${kid.id}`]) assert.equal((await request(app).get(path)).status, 401)
  // Untouched.
  const still = await request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(mine))
  assert.equal(still.body.kid.name, 'Demo Kid A')
  assert.equal(still.body.classes.length, 1)
})

/* ── class seats and the dashboard ── */

test('parent enrols a kid with the class code and gets a one-time device code', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  const kid = await newKid(parent)

  assert.equal((await enrollApproved(parent, kid.id, 'ZZZZZZ')).status, 404)
  assert.equal((await enrollApproved(parent, kid.id, '')).status, 404)
  const res = await enrollApproved(parent, kid.id, ` ${code.toLowerCase()} `)
  assert.equal(res.status, 201)
  assert.deepEqual(res.body.class, { code, name: 'DEMO Saturday Beginners' })
  assert.match(res.body.linkCode, /^[A-HJ-NP-Z2-9]{5}-[A-HJ-NP-Z2-9]{5}$/)
  const days = (Date.parse(res.body.linkCodeExpiresAt) - Date.now()) / 86400000
  assert.ok(days > LINK_CODE_DAYS - 0.01 && days <= LINK_CODE_DAYS)

  // The kid is on the teacher's roster under the first name the parent chose.
  const roster = await request(app).get(`/api/practice/classes/${code}/roster`).set(auth(teacher))
  assert.deepEqual(roster.body.students.map((s) => s.name), ['Demo Kid A'])

  // Enrolling again is not a second seat: same roster row, a fresh code.
  const again = await enrollApproved(parent, kid.id, code)
  assert.equal(again.status, 200)
  assert.notEqual(again.body.linkCode, res.body.linkCode)
  assert.equal((await practiceStore.listStudents(code)).length, 1)
  // The first code died when the second was issued.
  assert.equal((await request(app).post('/api/classroom/link').send({ code: res.body.linkCode })).status, 404)

  // The raw code is never stored - only its hash.
  const dump = JSON.stringify(await classroomStore.listEnrollmentsForChild(kid.id))
  assert.ok(!dump.includes(normalizeLinkCode(again.body.linkCode)))
})

test('parent dashboard: kid details, classes, schedule, join link, practice and progress', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  const kid = await newKid(parent)

  const empty = await request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(parent))
  assert.deepEqual([empty.body.kid, empty.body.classes, empty.body.progress], [{ id: kid.id, name: 'Demo Kid A', avatar: 'anbessa', ageBand: '6-7' }, [], null])

  const { linkCode } = (await enrollApproved(parent, kid.id, code)).body
  let d = (await request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(parent))).body
  assert.equal(d.classes.length, 1)
  assert.deepEqual([d.classes[0].code, d.classes[0].name, d.classes[0].seat, d.classes[0].deviceLinked, d.classes[0].linkCodePending], [code, 'DEMO Saturday Beginners', 'active', false, true])
  assert.deepEqual(d.classes[0].next, { session: null, meeting: null }) // nothing scheduled yet
  assert.equal(d.classes[0].week.minutes, 0)
  assert.equal(d.classes[0].lastActive, null)

  // Teacher schedules a class next week and sets the link; then the child's
  // device is linked and syncs practice + homework.
  const inAWeek = Date.now() + 7 * 86400000
  await request(app).post(`/api/classroom/classes/${code}/sessions`).set(auth(teacher)).send({ title: 'Saturday fidel class', startsAt: iso(inAWeek), endsAt: iso(inAWeek + 3600000), timeZone: 'America/Chicago' })
  await setMeeting(teacher, code)
  const hw = await request(app).post(`/api/practice/classes/${code}/homework`).set(auth(teacher)).send({ title: 'Letter family review', familyIds: ['ha', 'le'], count: 10, due: iso(Date.now() + 3 * 86400000).slice(0, 10) })
  const { token } = (await request(app).post('/api/classroom/link').send({ code: linkCode })).body
  const today = iso(Date.now()).slice(0, 10)
  const sync = await request(app).post('/api/practice/sync').set(kidAuth(token)).send({ days: [{ day: today, activeMin: 20, prayerMin: 0, sessions: 2, items: 30, answered: 20, correct: 17, lessons: 1, games: 1, flags: {} }] })
  assert.equal(sync.body.saved, 1)
  await request(app).post('/api/children/' + kid.id + '/snapshots').set(auth(parent)).send({ day: today, letters: 14, streak: 2, mask: '11' + '0'.repeat(31), nodesDone: 2, nodesTotal: 80 })

  d = (await request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(parent))).body
  const c = d.classes[0]
  assert.deepEqual([c.deviceLinked, c.linkCodePending, c.linkCodeExpiresAt], [true, false, null])
  assert.equal(c.next.session.title, 'Saturday fidel class')
  assert.equal(c.next.session.timeZone, 'America/Chicago')
  assert.equal(Date.parse(c.next.session.startsAt), Math.floor(inAWeek / 1000) * 1000)
  // A grown-up always gets the link, well before the Join window.
  assert.deepEqual([c.next.meeting.provider, c.next.meeting.label, c.next.meeting.joinUrl, c.next.meeting.requiresGrownUp], ['meet', 'Google Meet', 'https://meet.google.com/demo-fake-link', true])
  assert.deepEqual([c.week.minutes, c.week.goalMin, c.week.sessions, c.week.daysMetGoal, c.week.accuracy], [20, 15, 2, 1, 85])
  assert.equal(c.lastActive, today)
  const { seed, title, familyIds, due, count, orders } = hw.body.homework
  assert.deepEqual(c.homework, { total: 1, done: 0, due: 1, missing: 0, todo: [{ seed, title, familyIds, due, count, orders }] })
  assert.deepEqual(d.progress, { day: today, letters: 14, streak: 2, nodesDone: 2, nodesTotal: 80 })
  assert.match(d.serverNow, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/)

  await request(app).post('/api/practice/sync').set(kidAuth(token)).send({ days: [], homework: [{ seed: hw.body.homework.seed, score: 8, total: 10, missed: ['le'] }] })
  d = (await request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(parent))).body
  assert.deepEqual(d.classes[0].homework, { total: 1, done: 1, due: 0, missing: 0, todo: [] }) // reads "1 of 1", never "1 of 0"

  // A child who missed many weeks still sees this week's homework first, then
  // the most recent past-due ones.
  const day = (n) => iso(Date.now() + n * 86400000).slice(0, 10)
  for (const n of [-60, -50, -40, -30, -20, -10, 4]) await request(app).post(`/api/practice/classes/${code}/homework`).set(auth(teacher)).send({ title: `Day ${n}`, familyIds: ['ha'], count: 10, due: day(n) })
  d = (await request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(parent))).body
  assert.deepEqual(d.classes[0].homework.todo.map((h) => h.title), ['Day 4', 'Day -10', 'Day -20', 'Day -30', 'Day -40'])
  assert.deepEqual([d.classes[0].homework.due, d.classes[0].homework.missing], [1, 6])

  // The list view counts the seat.
  assert.deepEqual((await request(app).get('/api/classroom/parents/kids').set(auth(parent))).body.kids, [{ id: kid.id, name: 'Demo Kid A', avatar: 'anbessa', ageBand: '6-7', classCount: 1 }])
  // No prices or payment words anywhere in what a parent or kid receives.
  assert.doesNotMatch(JSON.stringify(d), /price|amount|cents|tuition|invoice|balance/i)
})

test('renaming a kid renames the roster row; leaving a class or removing the kid deletes the class data', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  const second = await newClass(teacher, 'DEMO Sunday Readers')
  const kid = await newKid(parent)
  const { linkCode } = (await enrollApproved(parent, kid.id, code)).body
  await enrollApproved(parent, kid.id, second)
  const { token } = (await request(app).post('/api/classroom/link').send({ code: linkCode })).body
  await request(app).post('/api/practice/sync').set(kidAuth(token)).send({ days: [{ day: iso(Date.now()).slice(0, 10), activeMin: 20, sessions: 1, items: 1, answered: 1, correct: 1 }] })

  await request(app).patch(`/api/children/${kid.id}`).set(auth(parent)).send({ name: 'Demo Kid With A Very Long Name' })
  assert.deepEqual((await practiceStore.listStudents(code)).map((s) => s.name), ['Demo Kid With A']) // roster keeps 16 characters

  assert.equal((await request(app).delete(`/api/classroom/parents/kids/${kid.id}/classes/${code}`).set(auth(parent))).status, 200)
  assert.equal((await practiceStore.listStudents(code)).length, 0)
  assert.equal((await practiceStore.listDays(code, '0000-00-00', '9999-99-99')).length, 0)
  assert.equal((await request(app).get('/api/classroom/me/today').set(kidAuth(token))).status, 401) // the device token died with the seat
  assert.equal((await request(app).delete(`/api/classroom/parents/kids/${kid.id}/classes/${code}`).set(auth(parent))).status, 404)
  assert.equal((await request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(parent))).body.classes.length, 1)

  // Removing the child removes the remaining seat and roster row too.
  assert.equal((await request(app).delete(`/api/children/${kid.id}`).set(auth(parent))).status, 200)
  assert.equal((await practiceStore.listStudents(second)).length, 0)
  assert.deepEqual(await classroomStore.listEnrollmentsForChild(kid.id), [])
})

test('when the teacher removes a student or deletes the class, the parent\'s seat goes with it', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const a = await newClass(teacher)
  const b = await newClass(teacher, 'DEMO Sunday Readers')
  const kid = await newKid(parent)
  await enrollApproved(parent, kid.id, a)
  await enrollApproved(parent, kid.id, b)
  await liveSession(teacher, b)
  await setMeeting(teacher, b)
  const [student] = await practiceStore.listStudents(a)
  await request(app).delete(`/api/practice/classes/${a}/students/${student.id}`).set(auth(teacher))
  assert.deepEqual((await request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(parent))).body.classes.map((c) => c.code), [b])
  await request(app).delete(`/api/practice/classes/${b}`).set(auth(teacher))
  assert.deepEqual((await request(app).get(`/api/classroom/parents/kids/${kid.id}`).set(auth(parent))).body.classes, [])
  assert.deepEqual([await classroomStore.listSessions(b), await classroomStore.getMeeting(b)], [[], null])
  assert.equal((await request(app).get('/api/classroom/parents/kids').set(auth(parent))).body.kids[0].classCount, 0)
})

test('a full class turns a new seat away', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  for (let i = 0; i < 60; i++) await practiceStore.addStudent(code, `S${i}`, `hash-${i}`)
  const kid = await newKid(parent)
  const res = await enrollApproved(parent, kid.id, code)
  assert.deepEqual([res.status, res.body.error], [409, 'Class is full'])
  assert.deepEqual(await classroomStore.listEnrollmentsForChild(kid.id), [])
})

/* ── the child's device ── */

test('device link code: single use, typed any way, replaces the old device', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  const kid = await newKid(parent)
  const { linkCode } = (await enrollApproved(parent, kid.id, code)).body

  for (const bad of ['', 'ABCDE-FGHJK', linkCode.slice(0, 8), `${linkCode}X`, null, 12345]) assert.equal((await request(app).post('/api/classroom/link').send({ code: bad })).status, 404)
  const linked = await request(app).post('/api/classroom/link').send({ code: ` ${linkCode.toLowerCase().replace('-', ' ')} ` })
  assert.equal(linked.status, 201)
  assert.deepEqual(Object.keys(linked.body).sort(), ['classCode', 'className', 'goalMin', 'kid', 'token'])
  assert.deepEqual([linked.body.classCode, linked.body.className, linked.body.goalMin, linked.body.kid], [code, 'DEMO Saturday Beginners', 15, { name: 'Demo Kid A', avatar: 'anbessa' }])
  // Spent: the same code cannot link a second device.
  assert.equal((await request(app).post('/api/classroom/link').send({ code: linkCode })).status, 404)
  assert.equal((await request(app).get('/api/classroom/me/today').set(kidAuth(linked.body.token))).status, 200)

  // A new code moves the seat to a new device; the old device is cut off.
  const fresh = await request(app).post(`/api/classroom/parents/kids/${kid.id}/classes/${code}/link-code`).set(auth(parent))
  assert.equal(fresh.status, 200)
  const second = await request(app).post('/api/classroom/link').send({ code: fresh.body.linkCode })
  assert.equal((await request(app).get('/api/classroom/me/today').set(kidAuth(second.body.token))).status, 200)
  assert.equal((await request(app).get('/api/classroom/me/today').set(kidAuth(linked.body.token))).status, 401)
  assert.equal((await practiceStore.listStudents(code)).length, 1)
})

test('an expired device link code is refused', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  const kid = await newKid(parent)
  const { linkCode } = (await enrollApproved(parent, kid.id, code)).body
  const e = await classroomStore.findEnrollment(kid.id, code)
  const { sha256 } = await import('../practiceStore.js')
  await classroomStore.setLinkCode(e.id, sha256(normalizeLinkCode(linkCode)), new Date(Date.now() - 1000))
  assert.equal((await request(app).post('/api/classroom/link').send({ code: linkCode })).status, 404)
})

test('link attempts are rate limited', async () => {
  let last
  for (let i = 0; i < 21; i++) last = await request(app).post('/api/classroom/link').send({ code: 'ABCDE-FGHJK' })
  assert.equal(last.status, 429)
})

test("kid's today view: the link appears only while Join is open, and nothing else leaks", async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  const kid = await newKid(parent)
  const { linkCode } = (await enrollApproved(parent, kid.id, code)).body
  const { token } = (await request(app).post('/api/classroom/link').send({ code: linkCode })).body
  const today = () => request(app).get('/api/classroom/me/today').set(kidAuth(token))

  assert.equal((await request(app).get('/api/classroom/me/today')).status, 401)
  assert.equal((await request(app).get('/api/classroom/me/today').set(kidAuth('not-a-token'))).status, 401)
  assert.equal((await request(app).get('/api/classroom/me/today').set(auth(parent))).status, 401) // a parent JWT is not a student token

  // 1. Nothing scheduled.
  let res = await today()
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.deepEqual([res.body.kid, res.body.class, res.body.session, res.body.meeting], [{ name: 'Demo Kid A', avatar: 'anbessa' }, { name: 'DEMO Saturday Beginners' }, null, null])

  // 2. A class in two hours, link set: times but NO url yet.
  const later = await liveSession(teacher, code, { startInMin: 120 })
  await setMeeting(teacher, code)
  res = await today()
  assert.equal(res.body.session.title, 'Saturday fidel class')
  assert.deepEqual([res.body.meeting.provider, res.body.meeting.label, res.body.meeting.requiresGrownUp], ['meet', 'Google Meet', true])
  assert.ok(!('joinUrl' in res.body.meeting))
  assert.ok(!JSON.stringify(res.body).includes('meet.google.com'))
  assert.equal(Date.parse(res.body.meeting.joinOpensAt), Date.parse(res.body.session.startsAt) - 10 * 60000)
  assert.equal(res.body.meeting.joinClosesAt, res.body.session.endsAt)

  // 3. Inside the window (class started five minutes ago): the url is there.
  await liveSession(teacher, code)
  res = await today()
  assert.equal(res.body.meeting.joinUrl, 'https://meet.google.com/demo-fake-link')
  assert.ok(Date.parse(res.body.serverNow) >= Date.parse(res.body.meeting.joinOpensAt))

  // 4. The academy changes the window on the server: no app rebuild needed.
  await request(app).delete(`/api/classroom/classes/${code}/sessions/${(await classroomStore.listSessions(code)).find((s) => Date.parse(s.startsAt) < Date.now()).id}`).set(auth(teacher))
  await appConfigStore.set('join.opensMinutesBefore', 120)
  res = await today()
  assert.equal(res.body.session.id, later.body.session.id)
  assert.equal(res.body.meeting.joinUrl, 'https://meet.google.com/demo-fake-link')

  // 5. No link set: the session still shows, with no meeting.
  await request(app).delete(`/api/classroom/classes/${code}/meeting`).set(auth(teacher))
  res = await today()
  assert.ok(res.body.session)
  assert.equal(res.body.meeting, null)

  // What a kid device can ever receive: first name, avatar, class name, times.
  assert.deepEqual(Object.keys(res.body).sort(), ['class', 'kid', 'meeting', 'serverNow', 'session'])
  assert.doesNotMatch(JSON.stringify(res.body), /easygeez\.com|@|price|amount|tuition|parentId|childId|ageBand/i)
})

test('a child who joined with a plain class code (no parent seat) also gets the today view', async () => {
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  await liveSession(teacher, code)
  await setMeeting(teacher, code)
  const { token } = (await request(app).post('/api/practice/join').send({ code, name: 'Demo Kid B' })).body
  const res = await request(app).get('/api/classroom/me/today').set(kidAuth(token))
  assert.deepEqual([res.status, res.body.kid, res.body.meeting.joinUrl], [200, { name: 'Demo Kid B', avatar: '' }, 'https://meet.google.com/demo-fake-link'])
})

/* ── teacher: schedule and meeting link ── */

test('only the verified teacher who owns the class can set its schedule and link', async () => {
  const owner = await account('teacher.demo@easygeez.com', 'teacher')
  const stranger = await account('teacher2.demo@easygeez.com', 'teacher')
  const parent = await account('parent1.demo@easygeez.com')
  const code = await newClass(owner)
  const calls = (tok) => [
    request(app).get(`/api/classroom/classes/${code}`).set(auth(tok)),
    liveSession(tok, code),
    request(app).delete(`/api/classroom/classes/${code}/sessions/c1`).set(auth(tok)),
    setMeeting(tok, code),
    request(app).delete(`/api/classroom/classes/${code}/meeting`).set(auth(tok)),
  ]
  for (const res of await Promise.all(calls(stranger))) assert.equal(res.status, 404)
  for (const res of await Promise.all(calls(parent))) assert.equal(res.status, 403)
  assert.equal((await request(app).get(`/api/classroom/classes/${code}`)).status, 401)
  const unverified = (await request(app).post('/api/auth/register').send({ name: 'T', email: 'teacher3.demo@easygeez.com', password: 'longenough1', role: 'teacher' })).body.token
  assert.equal((await request(app).get(`/api/classroom/classes/${code}`).set(auth(unverified))).body.code, 'EMAIL_UNVERIFIED')
  assert.deepEqual((await request(app).get(`/api/classroom/classes/${code}`).set(auth(owner))).body, { class: { code, name: 'DEMO Saturday Beginners' }, sessions: [], meeting: null })
})

test('teacher sets a weekly schedule; bad sessions are rejected', async () => {
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  const post = (body) => request(app).post(`/api/classroom/classes/${code}/sessions`).set(auth(teacher)).send(body)
  const good = { title: ' Saturday  <fidel> class ', startsAt: '2027-01-09T17:00:00Z', endsAt: '2027-01-09T18:00:00Z', timeZone: 'America/Chicago', recurrence: { freq: 'weekly', byWeekday: [6, 6, '0'], until: '2027-05-29' } }
  const made = await post(good)
  assert.equal(made.status, 201)
  assert.deepEqual(made.body.session, { id: made.body.session.id, title: 'Saturday fidel class', startsAt: '2027-01-09T17:00:00.000Z', endsAt: '2027-01-09T18:00:00.000Z', timeZone: 'America/Chicago', recurrence: { freq: 'weekly', byWeekday: [0, 6], until: '2027-05-29' }, status: 'scheduled' })
  for (const bad of [
    { ...good, startsAt: 'soon' },
    { ...good, endsAt: good.startsAt },
    { ...good, endsAt: '2027-01-10T17:00:00Z' }, // 24 hours
    { ...good, timeZone: 'Mars/Olympus' },
    { ...good, recurrence: { freq: 'daily', byWeekday: [1] } },
    { ...good, recurrence: { freq: 'weekly', byWeekday: [] } },
    { ...good, recurrence: { freq: 'weekly', byWeekday: [9] } },
    { ...good, recurrence: { freq: 'weekly', byWeekday: [6], until: 'May' } },
  ]) assert.equal((await post(bad)).status, 400, JSON.stringify(bad))
  const untitled = await post({ startsAt: good.startsAt, endsAt: good.endsAt, timeZone: 'UTC' })
  assert.deepEqual([untitled.body.session.title, untitled.body.session.recurrence], ['DEMO Saturday Beginners', null])
  assert.equal((await request(app).get(`/api/classroom/classes/${code}`).set(auth(teacher))).body.sessions.length, 2)
  assert.equal((await request(app).delete(`/api/classroom/classes/${code}/sessions/${untitled.body.session.id}`).set(auth(teacher))).status, 200)
  assert.equal((await request(app).delete(`/api/classroom/classes/${code}/sessions/${untitled.body.session.id}`).set(auth(teacher))).status, 404)
  for (let i = 0; i < 13; i++) assert.equal((await post(good)).status, 201)
  assert.equal((await post(good)).body.error, 'Session limit reached')
})

test('meeting link: https and allow-listed hosts only, and the allow-list lives in app config', async () => {
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  for (const bad of [
    { provider: 'meet', joinUrl: 'http://meet.google.com/abc-defg-hij' },
    { provider: 'zoom', joinUrl: 'https://evilzoom.us/j/1' },
    { provider: 'other', joinUrl: 'https://example.com/room' },
    { provider: 'meet', joinUrl: 'https://zoom.us/j/1' },
    { provider: 'teams', joinUrl: 'https://zoom.us/j/1' },
    { provider: 'zoom' },
  ]) assert.equal((await setMeeting(teacher, code, bad)).status, 400, JSON.stringify(bad))
  assert.equal(await classroomStore.getMeeting(code), null)

  const zoom = await setMeeting(teacher, code, { provider: 'zoom', joinUrl: 'https://us02web.zoom.us/j/123456789' })
  assert.deepEqual([zoom.status, zoom.body.meeting.provider, zoom.body.meeting.label, zoom.body.meeting.joinUrl], [200, 'zoom', 'Zoom', 'https://us02web.zoom.us/j/123456789'])
  // Switching provider replaces the one class link.
  await setMeeting(teacher, code)
  assert.equal((await request(app).get(`/api/classroom/classes/${code}`).set(auth(teacher))).body.meeting.label, 'Google Meet')

  // The academy narrows the allow-list on the server: Zoom is refused now.
  await appConfigStore.set('meetings.allowedHosts', ['meet.google.com'])
  assert.equal((await setMeeting(teacher, code, { provider: 'zoom', joinUrl: 'https://zoom.us/j/1' })).status, 400)
  await appConfigStore.set('meetings.allowedHosts', ['meet.google.com', 'whereby.com'])
  assert.equal((await setMeeting(teacher, code, { provider: 'other', joinUrl: 'https://whereby.com/demo-room' })).body.meeting.label, 'Online class')
})

/* ── audit log ── */

test('parent actions on kid data are written to the audit log, without the data itself', async () => {
  const parent = await account('parent1.demo@easygeez.com')
  const teacher = await account('teacher.demo@easygeez.com', 'teacher')
  const code = await newClass(teacher)
  const parentId = (await request(app).get('/api/auth/me').set(auth(parent))).body.user.id
  const kid = await newKid(parent)
  await request(app).patch(`/api/children/${kid.id}`).set(auth(parent)).send({ name: 'Demo Kid Abel' })
  assert.equal((await enroll(parent, kid.id, code)).body.seat, 'pending')
  const studentId = (await practiceStore.listStudents(code))[0].id
  assert.equal((await request(app).post(`/api/classroom/classes/${code}/seats/${studentId}/approve`).set(auth(teacher))).status, 200)
  const { linkCode } = (await request(app).post(`/api/classroom/parents/kids/${kid.id}/classes/${code}/link-code`).set(auth(parent))).body
  await request(app).post(`/api/classroom/parents/kids/${kid.id}/classes/${code}/link-code`).set(auth(parent))
  const fresh = (await enrollApproved(parent, kid.id, code)).body.linkCode
  const { token } = (await request(app).post('/api/classroom/link').send({ code: fresh })).body
  await request(app).delete(`/api/classroom/parents/kids/${kid.id}/classes/${code}`).set(auth(parent))
  await request(app).delete(`/api/children/${kid.id}`).set(auth(parent))

  const rows = await auditStore.listForTarget(kid.id)
  assert.deepEqual(rows.map((r) => r.action), ['kid.create', 'kid.update', 'kid.class.join', 'class.seat.approve', 'kid.linkcode.create', 'kid.linkcode.create', 'kid.linkcode.create', 'kid.device.link', 'kid.class.leave', 'kid.delete'])
  for (const r of rows) {
    assert.equal(r.targetType, 'kid')
    assert.match(r.at, /^\d{4}-\d{2}-\d{2}T/)
    assert.match(r.ipHash, /^[0-9a-f]{24}$/)
    assert.ok(!r.ipHash.includes('127.0.0.1'))
  }
  const teacherId = (await request(app).get('/api/auth/me').set(auth(teacher))).body.user.id
  assert.deepEqual(rows.filter((r) => !['kid.device.link', 'class.seat.approve'].includes(r.action)).map((r) => [r.actorId, r.actorRole]), Array(8).fill([parentId, 'parent']))
  assert.deepEqual(rows.filter((r) => r.action === 'class.seat.approve').map((r) => [r.actorId, r.actorRole]), [[teacherId, 'teacher']])
  assert.deepEqual(rows.filter((r) => r.action === 'kid.device.link').map((r) => [r.actorId, r.actorRole]), [['', 'device']])
  assert.deepEqual(rows[2].detail, { classCode: code, consentVersion: '2026-12-class-1' })
  assert.deepEqual(rows[0].detail, { fields: ['name', 'avatar', 'ageBand'] })
  assert.deepEqual(rows[1].detail, { fields: ['name'] })
  // Field names and ids only: no child name, no link code, no token.
  const dump = JSON.stringify(rows)
  for (const secret of ['Demo Kid', 'Abel', normalizeLinkCode(linkCode), normalizeLinkCode(fresh), token]) assert.ok(!dump.includes(secret), secret)

  // Failed or forbidden attempts write nothing.
  const other = await account('parent2.demo@easygeez.com')
  const kid2 = await newKid(parent, { name: 'Demo Kid B' })
  await request(app).patch(`/api/children/${kid2.id}`).set(auth(other)).send({ name: 'Taken' })
  await request(app).delete(`/api/children/${kid2.id}`).set(auth(other))
  await request(app).patch(`/api/children/${kid2.id}`).set(auth(parent)).send({ avatar: 'dragon' })
  assert.deepEqual((await auditStore.listForTarget(kid2.id)).map((r) => r.action), ['kid.create'])
  // Teacher actions on the class are logged against the class.
  await liveSession(teacher, code)
  await setMeeting(teacher, code)
  assert.deepEqual((await auditStore.listForTarget(code)).map((r) => [r.action, r.actorRole]), [['class.session.create', 'teacher'], ['class.meeting.set', 'teacher']])
})

test('two sign-ups racing for one username: the loser gets 409, not 500', async () => {
  // Both requests pass the "taken" check; the unique index refuses the
  // second insert. Simulate that refusal from the store.
  const real = store.createUser
  const dup = (keyPattern) => Object.assign(new Error('E11000 duplicate key error'), { code: 11000, keyPattern })
  try {
    store.createUser = async () => { throw dup({ username: 1 }) }
    const a = await request(app).post('/api/auth/register').send({ name: 'Demo Parent', email: 'race1.demo@easygeez.com', password: 'demo-password-2027', username: 'racer' })
    assert.equal(a.status, 409)
    assert.equal(a.body.error, 'That username is taken')
    store.createUser = async () => { throw dup({ email: 1 }) }
    const b = await request(app).post('/api/auth/register').send({ name: 'Demo Parent', email: 'race1.demo@easygeez.com', password: 'demo-password-2027' })
    assert.equal(b.status, 409)
    assert.equal(b.body.error, 'An account with this email already exists')
    store.createUser = async () => { throw new Error('database is down') }
    const c = await request(app).post('/api/auth/register').send({ name: 'Demo Parent', email: 'race2.demo@easygeez.com', password: 'demo-password-2027' })
    assert.equal(c.status, 500, 'any other failure is still a server error')
  } finally { store.createUser = real }
})
