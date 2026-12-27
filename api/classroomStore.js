/* Classroom storage: a child's seat in a class, the class schedule and the
   class meeting link. Same two-backend contract as store.js (Mongo when
   MONGO_URI is set, in-memory otherwise).

   enrollments  one row per (child, class). `studentId` is the class-roster
                row in practiceStore, so practice minutes and homework the
                child's device syncs land on the parent's dashboard.
                `linkCodeHash` is the SHA-256 of a one-time code the parent
                types into the app to connect the child's device; the raw
                code is shown once and never stored.
   sessions     class meetings (see schedule.js for the recurrence shape).
   meetings     one link per class (scope 'class'), set by the teacher.   */
import mongoose from 'mongoose'
import config from './config.js'

const useMongo = Boolean(config.mongoURI)
export const MAX_SESSIONS = 14

let M = null
function models() {
  if (M) return M
  const enrollment = new mongoose.Schema({
    childId: { type: String, required: true, index: true },
    parentId: { type: String, required: true, index: true },
    classCode: { type: String, required: true, index: true },
    studentId: { type: String, required: true, index: true },
    status: { type: String, default: 'active' },
    // Parent consent to join this class: which notice version, and when.
    consentVersion: { type: String, default: '' },
    consentAt: { type: Date, default: null },
    linkCodeHash: { type: String, default: '' },
    linkCodeExpiresAt: { type: Date, default: null },
    linkedAt: { type: Date, default: null },
    demo: { type: Boolean, default: false },
  }, { timestamps: true, collection: 'enrollments' })
  enrollment.index({ childId: 1, classCode: 1 }, { unique: true })
  enrollment.index({ linkCodeHash: 1 }, { unique: true, partialFilterExpression: { linkCodeHash: { $gt: '' } } })
  const session = new mongoose.Schema({
    classCode: { type: String, required: true, index: true },
    title: { type: String, maxlength: 60 },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    timeZone: { type: String, required: true },
    recurrence: { freq: String, byWeekday: [Number], until: String },
    status: { type: String, default: 'scheduled' },
    demo: { type: Boolean, default: false },
  }, { timestamps: true, collection: 'sessions' })
  const meeting = new mongoose.Schema({
    scope: { type: String, default: 'class' },
    classCode: { type: String, required: true, unique: true },
    provider: { type: String, required: true },
    joinUrl: { type: String, required: true },
    updatedBy: { type: String, default: '' },
    demo: { type: Boolean, default: false },
  }, { timestamps: true, collection: 'meetings' })
  M = {
    Enrollment: mongoose.models.Enrollment || mongoose.model('Enrollment', enrollment),
    Session: mongoose.models.ClassSession || mongoose.model('ClassSession', session),
    Meeting: mongoose.models.ClassMeeting || mongoose.model('ClassMeeting', meeting),
  }
  return M
}

const mem = { enrollments: [], sessions: [], meetings: [], seq: 0 }
const id = () => `c${++mem.seq}`
const iso = (d) => (d ? new Date(d).toISOString() : null)

const pickEnrollment = (e) => ({
  id: String(e._id), childId: e.childId, parentId: e.parentId, classCode: e.classCode, studentId: e.studentId,
  status: e.status || 'active', consentVersion: e.consentVersion || '', consentAt: iso(e.consentAt), linkCodePending: Boolean(e.linkCodeHash), linkCodeExpiresAt: iso(e.linkCodeExpiresAt), linkedAt: iso(e.linkedAt),
})
const pickSession = (s) => {
  const rec = s.recurrence && s.recurrence.freq ? { freq: s.recurrence.freq, byWeekday: [...(s.recurrence.byWeekday || [])], ...(s.recurrence.until ? { until: s.recurrence.until } : {}) } : null
  return { id: String(s._id), classCode: s.classCode, title: s.title || '', startsAt: iso(s.startsAt), endsAt: iso(s.endsAt), timeZone: s.timeZone, recurrence: rec, status: s.status || 'scheduled' }
}
const pickMeeting = (m) => ({ classCode: m.classCode, provider: m.provider, joinUrl: m.joinUrl, updatedBy: m.updatedBy || '', updatedAt: iso(m.updatedAt) })

export const classroomStore = {
  /* ---- enrollments ---- */
  async findEnrollment(childId, classCode) {
    const e = useMongo
      ? await models().Enrollment.findOne({ childId: String(childId), classCode }).lean()
      : mem.enrollments.find((x) => x.childId === String(childId) && x.classCode === classCode)
    return e ? pickEnrollment(e) : null
  },
  async listEnrollmentsForChild(childId) {
    const rows = useMongo
      ? await models().Enrollment.find({ childId: String(childId) }).sort({ createdAt: 1 }).lean()
      : mem.enrollments.filter((x) => x.childId === String(childId))
    return rows.map(pickEnrollment)
  },
  async findEnrollmentByStudent(studentId) {
    const e = useMongo
      ? await models().Enrollment.findOne({ studentId: String(studentId) }).lean()
      : mem.enrollments.find((x) => x.studentId === String(studentId))
    return e ? pickEnrollment(e) : null
  },
  async createEnrollment({ childId, parentId, classCode, studentId, demo = false, status = 'active', consentVersion = '', consentAt = null }) {
    const doc = { childId: String(childId), parentId: String(parentId), classCode, studentId: String(studentId), status, consentVersion, consentAt, linkCodeHash: '', linkCodeExpiresAt: null, linkedAt: null, ...(demo ? { demo: true } : {}) }
    if (useMongo) return pickEnrollment(await models().Enrollment.create(doc))
    const row = { ...doc, _id: id() }
    mem.enrollments.push(row)
    return pickEnrollment(row)
  },
  async listEnrollmentsForClass(classCode) {
    const rows = useMongo
      ? await models().Enrollment.find({ classCode }).sort({ createdAt: 1 }).lean()
      : mem.enrollments.filter((x) => x.classCode === classCode)
    return rows.map(pickEnrollment)
  },
  /** Move a seat between pending, active and declined. Optionally record
      the parent's consent again (a declined family asking once more). */
  async setEnrollmentStatus(enrollmentId, status, consent = null) {
    const set = { status, ...(consent ? { consentVersion: consent.consentVersion, consentAt: consent.consentAt } : {}) }
    if (useMongo) { await models().Enrollment.updateOne({ _id: enrollmentId }, { $set: set }); return }
    Object.assign(mem.enrollments.find((x) => x._id === String(enrollmentId)) || {}, set)
  },
  /** Replace the pending device link code (hash only). */
  async setLinkCode(enrollmentId, linkCodeHash, expiresAt) {
    if (useMongo) { await models().Enrollment.updateOne({ _id: enrollmentId }, { $set: { linkCodeHash, linkCodeExpiresAt: expiresAt } }); return }
    Object.assign(mem.enrollments.find((x) => x._id === String(enrollmentId)) || {}, { linkCodeHash, linkCodeExpiresAt: expiresAt })
  },
  /** Spend a link code: single use, and only before it expires. The find
      and the clear are one atomic step, so two devices racing on the same
      code cannot both win. Returns the enrollment or null. */
  async consumeLinkCode(linkCodeHash, now = new Date()) {
    if (!linkCodeHash) return null
    if (useMongo) {
      const e = await models().Enrollment.findOneAndUpdate(
        { linkCodeHash, linkCodeExpiresAt: { $gt: now } },
        { $set: { linkCodeHash: '', linkCodeExpiresAt: null, linkedAt: now } },
        { new: true },
      ).lean()
      return e ? pickEnrollment(e) : null
    }
    const e = mem.enrollments.find((x) => x.linkCodeHash === linkCodeHash && x.linkCodeExpiresAt && new Date(x.linkCodeExpiresAt) > now)
    if (!e) return null
    Object.assign(e, { linkCodeHash: '', linkCodeExpiresAt: null, linkedAt: now })
    return pickEnrollment(e)
  },
  async deleteEnrollment(enrollmentId) {
    if (useMongo) { await models().Enrollment.deleteOne({ _id: enrollmentId }); return }
    mem.enrollments = mem.enrollments.filter((x) => x._id !== String(enrollmentId))
  },
  async deleteEnrollmentsForStudent(studentId) {
    if (useMongo) { await models().Enrollment.deleteMany({ studentId: String(studentId) }); return }
    mem.enrollments = mem.enrollments.filter((x) => x.studentId !== String(studentId))
  },

  /* ---- sessions ---- */
  async listSessions(classCode) {
    const rows = useMongo
      ? await models().Session.find({ classCode }).sort({ startsAt: 1 }).lean()
      : mem.sessions.filter((s) => s.classCode === classCode).sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
    return rows.map(pickSession)
  },
  async addSession(classCode, { title, startsAt, endsAt, timeZone, recurrence, demo = false }) {
    const doc = { classCode, title, startsAt: new Date(startsAt), endsAt: new Date(endsAt), timeZone, recurrence: recurrence || undefined, status: 'scheduled', ...(demo ? { demo: true } : {}) }
    if (useMongo) return pickSession((await models().Session.create(doc)).toObject())
    const row = { ...doc, _id: id() }
    mem.sessions.push(row)
    return pickSession(row)
  },
  async deleteSession(classCode, sessionId) {
    if (useMongo) {
      const r = await models().Session.deleteOne({ _id: sessionId, classCode }).catch(() => ({ deletedCount: 0 }))
      return r.deletedCount > 0
    }
    const before = mem.sessions.length
    mem.sessions = mem.sessions.filter((s) => !(s._id === String(sessionId) && s.classCode === classCode))
    return mem.sessions.length < before
  },

  /* ---- meeting link ---- */
  async getMeeting(classCode) {
    const m = useMongo ? await models().Meeting.findOne({ classCode }).lean() : mem.meetings.find((x) => x.classCode === classCode)
    return m ? pickMeeting(m) : null
  },
  async setMeeting(classCode, { provider, joinUrl, updatedBy = '', demo = false }) {
    const set = { scope: 'class', provider, joinUrl, updatedBy, ...(demo ? { demo: true } : {}) }
    if (useMongo) {
      return pickMeeting(await models().Meeting.findOneAndUpdate({ classCode }, { $set: set }, { upsert: true, new: true }).lean())
    }
    let m = mem.meetings.find((x) => x.classCode === classCode)
    if (!m) { m = { classCode }; mem.meetings.push(m) }
    Object.assign(m, set, { updatedAt: new Date() })
    return pickMeeting(m)
  },
  async clearMeeting(classCode) {
    if (useMongo) { await models().Meeting.deleteOne({ classCode }); return }
    mem.meetings = mem.meetings.filter((x) => x.classCode !== classCode)
  },

  /** Everything classroom-side that hangs off a class (called when the
      teacher deletes the class). */
  async deleteClassData(classCode) {
    if (useMongo) {
      const m = models()
      await Promise.all([m.Enrollment.deleteMany({ classCode }), m.Session.deleteMany({ classCode }), m.Meeting.deleteOne({ classCode })])
      return
    }
    mem.enrollments = mem.enrollments.filter((x) => x.classCode !== classCode)
    mem.sessions = mem.sessions.filter((x) => x.classCode !== classCode)
    mem.meetings = mem.meetings.filter((x) => x.classCode !== classCode)
  },

  _reset() { mem.enrollments = []; mem.sessions = []; mem.meetings = []; mem.seq = 0 },
}
