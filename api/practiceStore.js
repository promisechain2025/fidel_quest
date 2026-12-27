/* Practice class-view storage (teacher classes, students, daily rows).
   Same two-backend contract as store.js: Mongo when MONGO_URI is set,
   in-memory otherwise. Privacy-light by design: a student is a first
   name/nickname inside one class; the only secret is the SHA-256 hash of
   the student's sync token (the raw token lives only on the child device). */
import crypto from 'node:crypto'
import mongoose from 'mongoose'
import config from './config.js'

const useMongo = Boolean(config.mongoURI)
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' // no 0/O/1/I
export const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')

export function newJoinCode(len = 6) {
  const bytes = crypto.randomBytes(len)
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')
}

let M = null
function models() {
  if (M) return M
  const pclass = new mongoose.Schema({
    code: { type: String, required: true, unique: true },
    teacherId: { type: String, required: true, index: true },
    name: { type: String, maxlength: 40 },
    goalMin: { type: Number, default: 60 },
    demo: { type: Boolean, default: false },
  }, { timestamps: true })
  const pstudent = new mongoose.Schema({
    classCode: { type: String, required: true, index: true },
    name: { type: String, required: true, maxlength: 16 },
    tokenHash: { type: String, required: true, unique: true },
  }, { timestamps: true })
  const pday = new mongoose.Schema({
    studentId: { type: String, required: true },
    classCode: { type: String, required: true, index: true },
    day: { type: String, required: true },
    activeMin: Number, prayerMin: Number, sessions: Number, items: Number, answered: Number, correct: Number,
    lessons: Number, games: Number,
    flags: { rapidTap: Number, randomTap: Number, audioLoop: Number },
  }, { timestamps: true })
  pday.index({ studentId: 1, day: 1 }, { unique: true })
  pday.index({ classCode: 1, day: 1 })
  // Homework set from the web dashboard, and each student's turned-in result.
  const phw = new mongoose.Schema({
    classCode: { type: String, required: true, index: true },
    seed: { type: Number, required: true },
    title: { type: String, maxlength: 60 },
    familyIds: [String], count: Number, due: String, orders: [Number],
  }, { timestamps: true })
  phw.index({ classCode: 1, seed: 1 }, { unique: true })
  const psub = new mongoose.Schema({
    classCode: { type: String, required: true, index: true },
    studentId: { type: String, required: true },
    seed: { type: Number, required: true },
    score: Number, total: Number, missed: [String], day: String,
  }, { timestamps: true })
  psub.index({ studentId: 1, seed: 1 }, { unique: true })
  M = {
    PHomework: mongoose.models.PracticeHomework || mongoose.model('PracticeHomework', phw),
    PSubmission: mongoose.models.PracticeSubmission || mongoose.model('PracticeSubmission', psub),
    PClass: mongoose.models.PracticeClass || mongoose.model('PracticeClass', pclass),
    PStudent: mongoose.models.PracticeStudent || mongoose.model('PracticeStudent', pstudent),
    PDay: mongoose.models.PracticeDay || mongoose.model('PracticeDay', pday),
  }
  return M
}

const mem = { classes: [], students: [], days: [], homework: [], subs: [], seq: 0 }
const id = () => String(++mem.seq)
const pickClass = (c) => ({ code: c.code, name: c.name || '', goalMin: c.goalMin, teacherId: c.teacherId })
const pickStudent = (s) => ({ id: String(s._id), name: s.name, classCode: s.classCode })
const DAY_FIELDS = ['day', 'activeMin', 'prayerMin', 'sessions', 'items', 'answered', 'correct', 'lessons', 'games', 'flags']
const pickDay = (d) => Object.fromEntries(DAY_FIELDS.map((k) => [k, k === 'flags' ? { rapidTap: d.flags?.rapidTap || 0, randomTap: d.flags?.randomTap || 0, audioLoop: d.flags?.audioLoop || 0 } : d[k]]))

const pickHw = (h) => ({ seed: h.seed, title: h.title || '', familyIds: [...(h.familyIds || [])], count: h.count, due: h.due, orders: [...(h.orders || [1])] })
const withDefaults = (d) => ({ ...d, prayerMin: d.prayerMin || 0 })
export const practiceStore = {
  async createClass(teacherId, { name, goalMin, demo = false }) {
    for (let i = 0; i < 8; i++) {
      const code = newJoinCode()
      if (await this.findClass(code)) continue
      const doc = { code, teacherId, name, goalMin, ...(demo ? { demo: true } : {}) }
      if (useMongo) await models().PClass.create(doc)
      else mem.classes.push({ ...doc, _id: id() })
      return pickClass(doc)
    }
    throw new Error('could not allocate a join code')
  },
  async findClass(code) {
    const c = useMongo ? await models().PClass.findOne({ code }).lean() : mem.classes.find((x) => x.code === code)
    return c ? pickClass(c) : null
  },
  async listClasses(teacherId) {
    const rows = useMongo ? await models().PClass.find({ teacherId }).sort({ createdAt: 1 }).lean() : mem.classes.filter((c) => c.teacherId === teacherId)
    return rows.map(pickClass)
  },
  async updateClass(code, patch) {
    if (useMongo) await models().PClass.updateOne({ code }, patch)
    else Object.assign(mem.classes.find((c) => c.code === code) || {}, patch)
    return this.findClass(code)
  },
  async deleteClass(code) {
    if (useMongo) {
      const m = models()
      await Promise.all([m.PHomework.deleteMany({ classCode: code }), m.PSubmission.deleteMany({ classCode: code }), m.PDay.deleteMany({ classCode: code }), m.PStudent.deleteMany({ classCode: code }), m.PClass.deleteOne({ code })])
      return
    }
    mem.days = mem.days.filter((d) => d.classCode !== code)
    mem.homework = mem.homework.filter((h) => h.classCode !== code)
    mem.subs = mem.subs.filter((x) => x.classCode !== code)
    mem.students = mem.students.filter((s) => s.classCode !== code)
    mem.classes = mem.classes.filter((c) => c.code !== code)
  },
  async countStudents(code) {
    return useMongo ? models().PStudent.countDocuments({ classCode: code }) : mem.students.filter((s) => s.classCode === code).length
  },
  async addStudent(code, name, tokenHash) {
    if (useMongo) { const s = await models().PStudent.create({ classCode: code, name, tokenHash }); return pickStudent(s) }
    const s = { _id: id(), classCode: code, name, tokenHash }
    mem.students.push(s)
    return pickStudent(s)
  },
  async findStudentByTokenHash(tokenHash) {
    const s = useMongo ? await models().PStudent.findOne({ tokenHash }).lean() : mem.students.find((x) => x.tokenHash === tokenHash)
    return s ? pickStudent(s) : null
  },
  async findStudent(studentId) {
    const s = useMongo ? await models().PStudent.findById(studentId).lean().catch(() => null) : mem.students.find((x) => x._id === String(studentId))
    return s ? pickStudent(s) : null
  },
  /** Point a roster row at a new device token (hash). The old token stops
      working at once. Used when a parent links a child's device. */
  async setStudentToken(studentId, tokenHash) {
    if (useMongo) { await models().PStudent.updateOne({ _id: studentId }, { $set: { tokenHash } }); return }
    Object.assign(mem.students.find((x) => x._id === String(studentId)) || {}, { tokenHash })
  },
  async renameStudent(studentId, name) {
    if (useMongo) { await models().PStudent.updateOne({ _id: studentId }, { $set: { name } }); return }
    Object.assign(mem.students.find((x) => x._id === String(studentId)) || {}, { name })
  },
  /** One student's day rows in a range, oldest first. */
  async listDaysForStudent(studentId, from, to) {
    const rows = useMongo
      ? await models().PDay.find({ studentId: String(studentId), day: { $gte: from, $lte: to } }).lean()
      : mem.days.filter((d) => d.studentId === String(studentId) && d.day >= from && d.day <= to)
    return rows.map((d) => withDefaults(pickDay(d))).sort((a, b) => (a.day < b.day ? -1 : 1))
  },
  async listStudents(code) {
    const rows = useMongo ? await models().PStudent.find({ classCode: code }).sort({ name: 1 }).lean() : mem.students.filter((s) => s.classCode === code)
    return rows.map(pickStudent)
  },
  async removeStudent(code, studentId) {
    if (useMongo) {
      const m = models()
      const r = await m.PStudent.deleteOne({ _id: studentId, classCode: code }).catch(() => ({ deletedCount: 0 }))
      // Only a student of THIS class loses their rows. Without this check a
      // teacher could wipe the practice data of a student in another class
      // by naming that student's id under their own class code.
      if (!(r.deletedCount > 0)) return false
      await m.PDay.deleteMany({ studentId: String(studentId), classCode: code })
      await m.PSubmission.deleteMany({ studentId: String(studentId), classCode: code })
      return true
    }
    const before = mem.students.length
    mem.students = mem.students.filter((s) => !(s._id === String(studentId) && s.classCode === code))
    if (mem.students.length === before) return false // not this class's student: touch nothing
    mem.days = mem.days.filter((d) => d.studentId !== String(studentId))
    mem.subs = mem.subs.filter((x) => x.studentId !== String(studentId))
    return mem.students.length < before
  },
  /** One row per student per day; re-syncing a day overwrites it. */
  async upsertDay(student, row) {
    const doc = { studentId: student.id, classCode: student.classCode, ...row }
    if (useMongo) { await models().PDay.findOneAndUpdate({ studentId: student.id, day: row.day }, doc, { upsert: true }); return }
    const i = mem.days.findIndex((d) => d.studentId === student.id && d.day === row.day)
    if (i >= 0) mem.days[i] = doc
    else mem.days.push(doc)
  },
  async listDays(code, from, to) {
    const rows = useMongo
      ? await models().PDay.find({ classCode: code, day: { $gte: from, $lte: to } }).lean()
      : mem.days.filter((d) => d.classCode === code && d.day >= from && d.day <= to)
    return rows.map((d) => withDefaults({ studentId: d.studentId, ...pickDay(d) }))
  },
  async addHomework(code, hw) {
    const doc = { classCode: code, ...hw }
    if (useMongo) { await models().PHomework.create(doc); return pickHw(doc) }
    mem.homework.push(doc)
    return pickHw(doc)
  },
  async listHomework(code) {
    const rows = useMongo ? await models().PHomework.find({ classCode: code }).sort({ _id: 1 }).lean() : mem.homework.filter((h) => h.classCode === code)
    // By due date; two due the same day stay in the order they were set.
    return rows.map(pickHw).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0))
  },
  async findHomework(code, seed) {
    const h = useMongo ? await models().PHomework.findOne({ classCode: code, seed }).lean() : mem.homework.find((x) => x.classCode === code && x.seed === seed)
    return h ? pickHw(h) : null
  },
  async updateHomework(code, seed, { due }) {
    if (useMongo) await models().PHomework.updateOne({ classCode: code, seed }, { due })
    else { const h = mem.homework.find((x) => x.classCode === code && x.seed === seed); if (h) h.due = due }
    return this.findHomework(code, seed)
  },
  async deleteHomework(code, seed) {
    if (useMongo) {
      const m = models()
      const r = await m.PHomework.deleteOne({ classCode: code, seed })
      await m.PSubmission.deleteMany({ classCode: code, seed })
      return r.deletedCount > 0
    }
    const before = mem.homework.length
    mem.homework = mem.homework.filter((h) => !(h.classCode === code && h.seed === seed))
    mem.subs = mem.subs.filter((x) => !(x.classCode === code && x.seed === seed))
    return mem.homework.length < before
  },
  /** One result per student per homework; the first turn-in wins. */
  async addSubmission(student, sub) {
    const doc = { classCode: student.classCode, studentId: student.id, ...sub }
    if (useMongo) {
      await models().PSubmission.updateOne({ studentId: student.id, seed: sub.seed }, { $setOnInsert: doc }, { upsert: true })
      return
    }
    if (!mem.subs.some((x) => x.studentId === student.id && x.seed === sub.seed)) mem.subs.push(doc)
  },
  async listSubmissions(code) {
    const rows = useMongo ? await models().PSubmission.find({ classCode: code }).lean() : mem.subs.filter((x) => x.classCode === code)
    return rows.map((x) => ({ studentId: x.studentId, seed: x.seed, score: x.score, total: x.total, missed: [...(x.missed || [])], day: x.day }))
  },
  _reset() { mem.classes = []; mem.students = []; mem.days = []; mem.homework = []; mem.subs = []; mem.seq = 0 },
}
