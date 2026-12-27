/* Optional student photos (mounted inside the classroom router, so every
   route here is already a 404 while classroom.enabled is off).

   Parent (Bearer JWT, the owning parent only):
     GET    /api/classroom/parents/kids/:id/photo   -> the JPEG (image/jpeg)
     PUT    /api/classroom/parents/kids/:id/photo   body: the image bytes
            (JPEG, PNG, WebP or HEIC, up to 4 MB), header X-Photo-Consent: yes
            -> { photo: { hasPhoto, updatedAt, consentAt } }
     DELETE /api/classroom/parents/kids/:id/photo   -> { ok, removed }
   Teacher (Bearer JWT, role teacher, verified email, teacher of :code):
     GET    /api/classroom/classes/:code/students/:studentId/photo -> the JPEG

   While classroom.studentPhotos is off every route here is a 404. Another
   family's child, or a student outside the teacher's class, is a 404 too.
   Responses are private and never cached; nothing about a photo is logged. */
import { Router } from 'express'
import express from 'express'
import { store } from '../store.js'
import { practiceStore } from '../practiceStore.js'
import { classroomStore } from '../classroomStore.js'
import { requireAuth, requireVerified, requireVerifiedParentWrite, rateLimit, str } from '../middleware.js'
import { audit } from '../auditStore.js'
import { photoStore } from '../photoStore.js'
import { processPhoto, MAX_PHOTO_BYTES, SIZE_MESSAGE, TYPE_MESSAGE } from '../photoImage.js'
import { studentPhotosOn, savePhoto, deletePhoto, readPhoto } from '../photoService.js'

const router = Router()
const photoLimit = rateLimit({ max: 120, key: 'classroom-photo' })
const uploadLimit = rateLimit({ max: 30, key: 'classroom-photo-upload' })

const notFound = (res) => res.status(404).json({ error: 'Not found' })

// Only photo paths are touched here: every other classroom route passes
// straight through, whatever the photo flag says.
const PHOTO_PATH = /^\/(parents\/kids\/[^/]+\/photo|classes\/[^/]+\/students\/[^/]+\/photo)\/?$/
async function requirePhotos(req, res, next) {
  if (!PHOTO_PATH.test(req.path)) return next('router')
  try {
    if (!(await studentPhotosOn())) return notFound(res)
    next()
  } catch (err) { next(err) }
}
router.use(requirePhotos)

function requireTeacher(req, res, next) {
  if (req.user?.role !== 'teacher') return res.status(403).json({ error: 'Teacher account required' })
  next()
}

const CODE_RE = /^[A-Z0-9]{4,12}$/

function sendPhoto(res, buf, contentType) {
  res.set({
    'Content-Type': contentType || 'image/jpeg',
    'Cache-Control': 'private, no-store, max-age=0',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
    'Cross-Origin-Resource-Policy': 'same-site',
    'Referrer-Policy': 'no-referrer',
  })
  res.send(buf)
}

async function ownKid(req, res) {
  const kid = await store.findChild(req.user.id, str(req.params.id, 64))
  // 404, never 403: another family's child looks exactly like a missing one.
  if (!kid) { res.status(404).json({ error: 'Child not found' }); return null }
  return kid
}

const summary = (rec) => ({ hasPhoto: true, updatedAt: rec.updatedAt, consentAt: rec.consentAt })

router.get('/parents/kids/:id/photo', requireAuth, photoLimit, async (req, res, next) => {
  try {
    const kid = await ownKid(req, res); if (!kid) return
    const rec = await photoStore.find(kid.id)
    const buf = await readPhoto(rec)
    if (!buf) return res.status(404).json({ error: 'No photo' })
    sendPhoto(res, buf, rec.contentType)
  } catch (err) { next(err) }
})

const rawImage = express.raw({ type: () => true, limit: MAX_PHOTO_BYTES })
function readBody(req, res, next) {
  rawImage(req, res, (err) => {
    if (!err) return next()
    if (err.status === 413 || err.type === 'entity.too.large') return res.status(413).json({ error: SIZE_MESSAGE })
    return res.status(400).json({ error: TYPE_MESSAGE })
  })
}

router.put('/parents/kids/:id/photo', requireAuth, requireVerifiedParentWrite, uploadLimit, readBody, async (req, res, next) => {
  try {
    const kid = await ownKid(req, res); if (!kid) return
    if (String(req.headers['x-photo-consent'] || '').toLowerCase() !== 'yes') {
      return res.status(400).json({ error: 'Please tick the box to agree before adding a photo.', code: 'consent_required' })
    }
    const result = await processPhoto(req.body)
    if (result.error) return res.status(result.status).json({ error: result.error })
    const replaced = Boolean(await photoStore.find(kid.id))
    const rec = await savePhoto(kid.id, req.user.id, result.jpeg)
    await audit(req, replaced ? 'kid.photo.replace' : 'kid.photo.add', 'kid', kid.id, { consentAt: rec.consentAt, sourceType: result.sourceType })
    res.status(replaced ? 200 : 201).json({ photo: summary(rec) })
  } catch (err) { next(err) }
})

router.delete('/parents/kids/:id/photo', requireAuth, requireVerifiedParentWrite, photoLimit, async (req, res, next) => {
  try {
    const kid = await ownKid(req, res); if (!kid) return
    const removed = await deletePhoto(kid.id)
    if (removed) await audit(req, 'kid.photo.remove', 'kid', kid.id)
    res.json({ ok: true, removed })
  } catch (err) { next(err) }
})

router.get('/classes/:code/students/:studentId/photo', requireAuth, photoLimit, requireTeacher, requireVerified, async (req, res, next) => {
  try {
    const code = String(req.params.code || '').toUpperCase()
    const cls = CODE_RE.test(code) && (await practiceStore.findClass(code))
    if (!cls || cls.teacherId !== req.user.id) return res.status(404).json({ error: 'Class not found' })
    const studentId = str(req.params.studentId, 64)
    const student = await practiceStore.findStudent(studentId)
    if (!student || student.classCode !== cls.code) return res.status(404).json({ error: 'Student not found' })
    const enrollment = await classroomStore.findEnrollmentByStudent(student.id)
    const rec = enrollment && enrollment.status === 'active' ? await photoStore.find(enrollment.childId) : null
    const buf = await readPhoto(rec)
    if (!buf) return res.status(404).json({ error: 'No photo' })
    sendPhoto(res, buf, rec.contentType)
  } catch (err) { next(err) }
})

export default router
