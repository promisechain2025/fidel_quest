/* eGeez Classroom, slice 1: parent-controlled kid profiles in a class.

   Every route here answers 404 while the server flag `classroom.enabled`
   is off, exactly as if the route did not exist.

   Parent side (Bearer JWT; a parent only ever reaches their own children):
     GET    /api/classroom/parents/kids                      -> {kids}
     GET    /api/classroom/parents/kids/:id                  -> child details:
            profile, classes with the next class + join link, this week's
            practice, homework counts, the latest saved progress card
     POST   /api/classroom/parents/kids/:id/classes  {code}  -> seat + one-time
            device link code (shown once)
     POST   /api/classroom/parents/kids/:id/classes/:code/link-code -> new code
     DELETE /api/classroom/parents/kids/:id/classes/:code    (seat, roster row
            and that class's practice data)
   Child device (no account - kids never register; the parent's one-time
   link code is the invitation):
     POST   /api/classroom/link  {code} -> {token, classCode, className, goalMin, kid}
     GET    /api/classroom/me/today   Authorization: Student <token>
            -> {kid, class, session, meeting, serverNow}; the join URL is
               present only while Join is open
   Teacher side (Bearer JWT, role teacher, verified email, own class):
     GET    /api/classroom/classes/:code             -> {class, sessions, meeting}
     POST   /api/classroom/classes/:code/sessions    -> {session}
     DELETE /api/classroom/classes/:code/sessions/:id
     PUT    /api/classroom/classes/:code/meeting {provider, joinUrl} -> {meeting}
     DELETE /api/classroom/classes/:code/meeting

   Child data here is a first name or nickname, an avatar id and an age
   band, plus learning numbers. No child email, phone, birthday,
   audio or location. An optional photo can be added by the parent only
   (classroomPhotos.js), behind classroom.studentPhotos. No prices or payment anywhere in this slice. */
import { Router } from 'express'
import crypto from 'node:crypto'
import { store } from '../store.js'
import { practiceStore, sha256 } from '../practiceStore.js'
import { classroomStore, MAX_SESSIONS } from '../classroomStore.js'
import { appConfigStore } from '../appConfigStore.js'
import { requireAuth, requireVerified, requireVerifiedParentWrite, rateLimit, str } from '../middleware.js'
import { audit } from '../auditStore.js'
import { cleanMeeting, isTimeZone, DAY_RE, PROVIDER_LABELS } from '../schedule.js'
import { issueLinkCode, normalizeLinkCode, removeEnrollment, nextClassView, rosterName } from '../classroomService.js'
import { MAX_STUDENTS } from './practice.js'
import photoRoutes from './classroomPhotos.js'
import { photoStore, photoSummary } from '../photoStore.js'
import { studentPhotosOn } from '../photoService.js'

const router = Router()
const parentLimit = rateLimit({ max: 240, key: 'classroom-parent' })
const enrollLimit = rateLimit({ max: 30, key: 'classroom-enroll' })
const linkLimit = rateLimit({ max: 20, key: 'classroom-link' })
const kidLimit = rateLimit({ max: 600, key: 'classroom-kid' })
const teacherLimit = rateLimit({ max: 300, key: 'classroom-teacher' })

const CODE_RE = /^[A-Z0-9]{4,12}$/
const classCodeOf = (raw) => String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const dayStr = (d) => d.toISOString().slice(0, 10)
const isoNow = (d = new Date()) => d.toISOString().replace(/\.\d{3}Z$/, 'Z')

/** Off means absent: same 404 body as an unknown route. */
async function requireClassroom(_req, res, next) {
  try {
    if ((await appConfigStore.get('classroom.enabled')) !== true) return res.status(404).json({ error: 'Not found' })
    next()
  } catch (err) { next(err) }
}
router.use(requireClassroom)
router.use(photoRoutes) // optional student photos; 404 while classroom.studentPhotos is off

const parent = [requireAuth, parentLimit]
const kidCard = (c) => ({ id: c.id, name: c.name, avatar: c.avatar || '', ageBand: c.ageBand || '' })

/** The signed-in parent's own child, or a 404 (never another family's). */
async function ownKid(req, res) {
  const kid = await store.findChild(req.user.id, str(req.params.id, 64))
  if (!kid) { res.status(404).json({ error: 'Child not found' }); return null }
  return kid
}

/** A child's seats, each joined to its class. A seat whose class or roster
    row is gone (the teacher removed it) is cleaned up and skipped. */
async function seatsFor(kidId) {
  const out = []
  for (const e of await classroomStore.listEnrollmentsForChild(kidId)) {
    const [cls, student] = await Promise.all([practiceStore.findClass(e.classCode), practiceStore.findStudent(e.studentId)])
    if (!cls || !student) { await classroomStore.deleteEnrollment(e.id); continue }
    out.push({ enrollment: e, cls })
  }
  return out
}

router.get('/parents/kids', ...parent, async (req, res, next) => {
  try {
    const children = await store.listChildren(req.user.id)
    const photos = await studentPhotosOn()
    const kids = await Promise.all(children.map(async (c) => ({
      ...kidCard(c), classCount: (await seatsFor(c.id)).length,
      ...(photos ? { photo: photoSummary(await photoStore.find(c.id)) } : {}),
    })))
    res.json({ kids })
  } catch (err) { next(err) }
})

router.get('/parents/kids/:id', ...parent, async (req, res, next) => {
  try {
    const kid = await ownKid(req, res); if (!kid) return
    const now = new Date()
    const to = dayStr(now)
    const from = dayStr(new Date(now.getTime() - 6 * 86400000))
    const seats = await seatsFor(kid.id)
    const classes = await Promise.all(seats.map(async ({ enrollment: e, cls }) => {
      const [view, week, all, homework, subs] = await Promise.all([
        nextClassView(cls.code, { now }),
        practiceStore.listDaysForStudent(e.studentId, from, to),
        practiceStore.listDaysForStudent(e.studentId, '0000-00-00', to),
        practiceStore.listHomework(cls.code),
        practiceStore.listSubmissions(cls.code),
      ])
      const mine = subs.filter((s) => s.studentId === e.studentId)
      const sum = (k) => week.reduce((n, d) => n + (d[k] || 0), 0)
      const answered = sum('answered')
      return {
        code: cls.code, name: cls.name, seat: e.status,
        deviceLinked: Boolean(e.linkedAt), linkCodePending: e.linkCodePending, linkCodeExpiresAt: e.linkCodeExpiresAt,
        next: view,
        week: {
          from, to, minutes: sum('activeMin'), goalMin: cls.goalMin, sessions: sum('sessions'),
          daysMetGoal: week.filter((d) => d.activeMin >= cls.goalMin).length,
          accuracy: answered ? Math.round((100 * sum('correct')) / answered) : null,
        },
        lastActive: all.length ? all[all.length - 1].day : null,
        // total = every homework set for the class; done + due + missing = total.
        homework: {
          total: homework.length,
          done: homework.filter((h) => mine.some((s) => s.seed === h.seed)).length,
          due: homework.filter((h) => h.due >= to && !mine.some((s) => s.seed === h.seed)).length,
          missing: homework.filter((h) => h.due < to && !mine.some((s) => s.seed === h.seed)).length,
        },
      }
    }))
    const snapshots = await store.listSnapshots(req.user.id, kid.id)
    const last = snapshots[snapshots.length - 1]
    const photoRec = (await studentPhotosOn()) ? await photoStore.find(kid.id) : undefined
    res.json({
      kid: { ...kidCard(kid), ...(photoRec !== undefined ? { photo: { ...photoSummary(photoRec), consentAt: photoRec?.consentAt || null } } : {}) },
      classes,
      progress: last ? { day: last.day, letters: last.letters, streak: last.streak, nodesDone: last.nodesDone, nodesTotal: last.nodesTotal } : null,
      serverNow: isoNow(now),
    })
  } catch (err) { next(err) }
})

router.post('/parents/kids/:id/classes', requireAuth, requireVerifiedParentWrite, enrollLimit, async (req, res, next) => {
  try {
    const kid = await ownKid(req, res); if (!kid) return
    const code = classCodeOf(req.body?.code)
    const cls = CODE_RE.test(code) && (await practiceStore.findClass(code))
    if (!cls) return res.status(404).json({ error: 'No class with that code. Check it with the teacher.' })
    let enrollment = await classroomStore.findEnrollment(kid.id, cls.code)
    const fresh = !enrollment
    if (fresh) {
      if ((await practiceStore.countStudents(cls.code)) >= MAX_STUDENTS) return res.status(409).json({ error: 'Class is full' })
      // The roster row is created now; its device token is a random value
      // nobody holds until the parent's link code is used on the device.
      const student = await practiceStore.addStudent(cls.code, rosterName(kid.name), sha256(crypto.randomBytes(32).toString('hex')))
      enrollment = await classroomStore.createEnrollment({ childId: kid.id, parentId: req.user.id, classCode: cls.code, studentId: student.id })
    }
    const link = await issueLinkCode(enrollment)
    await audit(req, fresh ? 'kid.class.join' : 'kid.linkcode.create', 'kid', kid.id, { classCode: cls.code })
    res.status(fresh ? 201 : 200).json({ class: { code: cls.code, name: cls.name }, ...link })
  } catch (err) { next(err) }
})

router.post('/parents/kids/:id/classes/:code/link-code', requireAuth, requireVerifiedParentWrite, enrollLimit, async (req, res, next) => {
  try {
    const kid = await ownKid(req, res); if (!kid) return
    const enrollment = await classroomStore.findEnrollment(kid.id, classCodeOf(req.params.code))
    if (!enrollment) return res.status(404).json({ error: 'Class not found' })
    const link = await issueLinkCode(enrollment)
    await audit(req, 'kid.linkcode.create', 'kid', kid.id, { classCode: enrollment.classCode })
    res.json(link)
  } catch (err) { next(err) }
})

router.delete('/parents/kids/:id/classes/:code', requireAuth, requireVerifiedParentWrite, parentLimit, async (req, res, next) => {
  try {
    const kid = await ownKid(req, res); if (!kid) return
    const enrollment = await classroomStore.findEnrollment(kid.id, classCodeOf(req.params.code))
    if (!enrollment) return res.status(404).json({ error: 'Class not found' })
    await removeEnrollment(enrollment)
    await audit(req, 'kid.class.leave', 'kid', kid.id, { classCode: enrollment.classCode })
    res.json({ ok: true })
  } catch (err) { next(err) }
})

/* ── child device ── */

router.post('/link', linkLimit, async (req, res, next) => {
  try {
    const code = normalizeLinkCode(req.body?.code)
    const enrollment = code.length === 10 ? await classroomStore.consumeLinkCode(sha256(code)) : null
    // One answer for unknown, used and expired codes: nothing to probe.
    if (!enrollment) return res.status(404).json({ error: 'That code is not valid. Ask for a new one on the parent dashboard.' })
    const [cls, student, kid] = await Promise.all([
      practiceStore.findClass(enrollment.classCode), practiceStore.findStudent(enrollment.studentId), store.findChild(enrollment.parentId, enrollment.childId),
    ])
    if (!cls || !student || !kid) return res.status(410).json({ error: 'This class seat was removed.' })
    const token = crypto.randomBytes(32).toString('base64url')
    await practiceStore.setStudentToken(student.id, sha256(token)) // any earlier device stops syncing
    await audit(req, 'kid.device.link', 'kid', kid.id, { classCode: cls.code })
    res.status(201).json({ token, classCode: cls.code, className: cls.name, goalMin: cls.goalMin, kid: { name: student.name, avatar: kid.avatar || '' } })
  } catch (err) { next(err) }
})

router.get('/me/today', kidLimit, async (req, res, next) => {
  try {
    const h = req.headers.authorization || ''
    if (!h.startsWith('Student ')) return res.status(401).json({ error: 'Missing student token' })
    const student = await practiceStore.findStudentByTokenHash(sha256(h.slice(8).trim()))
    if (!student) return res.status(401).json({ error: 'Unknown student token' })
    const cls = await practiceStore.findClass(student.classCode)
    if (!cls) return res.status(410).json({ error: 'Class was removed' })
    const now = new Date()
    const enrollment = await classroomStore.findEnrollmentByStudent(student.id)
    const kid = enrollment ? await store.findChild(enrollment.parentId, enrollment.childId) : null
    const view = await nextClassView(cls.code, { now, forKid: true })
    res.set('Cache-Control', 'no-store')
    res.json({ kid: { name: student.name, avatar: kid?.avatar || '' }, class: { name: cls.name }, ...view, serverNow: isoNow(now) })
  } catch (err) { next(err) }
})

/* ── teacher: schedule and meeting link ── */

function requireTeacher(req, res, next) {
  if (req.user?.role !== 'teacher') return res.status(403).json({ error: 'Teacher account required' })
  next()
}
const teacher = [requireAuth, teacherLimit, requireTeacher, requireVerified]

async function ownClass(req, res) {
  const code = classCodeOf(req.params.code)
  const c = CODE_RE.test(code) && (await practiceStore.findClass(code))
  if (!c || c.teacherId !== req.user.id) { res.status(404).json({ error: 'Class not found' }); return null }
  return c
}
const publicMeeting = (m) => (m ? { provider: m.provider, label: PROVIDER_LABELS[m.provider] || PROVIDER_LABELS.other, joinUrl: m.joinUrl, updatedAt: m.updatedAt } : null)
const publicSession = ({ classCode, ...s }) => s
const cleanTitle = (s) => str(s, 200).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60)

router.get('/classes/:code', ...teacher, async (req, res, next) => {
  try {
    const c = await ownClass(req, res); if (!c) return
    const [sessions, meeting] = await Promise.all([classroomStore.listSessions(c.code), classroomStore.getMeeting(c.code)])
    res.json({ class: { code: c.code, name: c.name }, sessions: sessions.map(publicSession), meeting: publicMeeting(meeting) })
  } catch (err) { next(err) }
})

router.post('/classes/:code/sessions', ...teacher, async (req, res, next) => {
  try {
    const c = await ownClass(req, res); if (!c) return
    const b = req.body || {}
    const startsAt = Date.parse(b.startsAt)
    const endsAt = Date.parse(b.endsAt)
    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt)) return res.status(400).json({ error: 'Start and end times are required' })
    if (endsAt <= startsAt || endsAt - startsAt > 8 * 3600000) return res.status(400).json({ error: 'A class ends after it starts and lasts at most 8 hours' })
    if (!isTimeZone(b.timeZone)) return res.status(400).json({ error: 'Unknown time zone' })
    let recurrence = null
    if (b.recurrence != null) {
      const days = [...new Set((Array.isArray(b.recurrence.byWeekday) ? b.recurrence.byWeekday : []).map(Number))].filter((n) => Number.isInteger(n) && n >= 0 && n <= 6).sort()
      if (b.recurrence.freq !== 'weekly' || !days.length) return res.status(400).json({ error: 'A repeating class is weekly on at least one weekday' })
      const until = b.recurrence.until == null ? '' : String(b.recurrence.until)
      if (until && !DAY_RE.test(until)) return res.status(400).json({ error: 'The last day must be a date (YYYY-MM-DD)' })
      recurrence = { freq: 'weekly', byWeekday: days, ...(until ? { until } : {}) }
    }
    if ((await classroomStore.listSessions(c.code)).length >= MAX_SESSIONS) return res.status(400).json({ error: 'Session limit reached' })
    const session = await classroomStore.addSession(c.code, { title: cleanTitle(b.title) || c.name || 'Class', startsAt: new Date(startsAt), endsAt: new Date(endsAt), timeZone: b.timeZone, recurrence })
    await audit(req, 'class.session.create', 'class', c.code)
    res.status(201).json({ session: publicSession(session) })
  } catch (err) { next(err) }
})

router.delete('/classes/:code/sessions/:id', ...teacher, async (req, res, next) => {
  try {
    const c = await ownClass(req, res); if (!c) return
    if (!(await classroomStore.deleteSession(c.code, str(req.params.id, 64)))) return res.status(404).json({ error: 'Session not found' })
    await audit(req, 'class.session.delete', 'class', c.code)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

router.put('/classes/:code/meeting', ...teacher, async (req, res, next) => {
  try {
    const c = await ownClass(req, res); if (!c) return
    const allowed = await appConfigStore.get('meetings.allowedHosts')
    const { error, provider, joinUrl } = cleanMeeting({ provider: req.body?.provider, joinUrl: req.body?.joinUrl }, allowed)
    if (error) return res.status(400).json({ error })
    const meeting = await classroomStore.setMeeting(c.code, { provider, joinUrl, updatedBy: req.user.id })
    await audit(req, 'class.meeting.set', 'class', c.code, { provider })
    res.json({ meeting: publicMeeting(meeting) })
  } catch (err) { next(err) }
})

router.delete('/classes/:code/meeting', ...teacher, async (req, res, next) => {
  try {
    const c = await ownClass(req, res); if (!c) return
    await classroomStore.clearMeeting(c.code)
    await audit(req, 'class.meeting.clear', 'class', c.code)
    res.json({ ok: true })
  } catch (err) { next(err) }
})

export default router
