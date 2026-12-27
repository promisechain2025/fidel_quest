/* Student photo rules shared by the routes.

   Who may see a photo: the parent who owns the child profile, and a
   teacher of a class the child is enrolled in (the class owner; a
   co-teacher or academy manager role does not exist yet). Nobody else,
   and never a child's device.

   Who may add, replace or remove one: only the owning parent, and adding
   needs the parent's consent, whose time is stored. */
import { appConfigStore } from './appConfigStore.js'
import { classroomStore } from './classroomStore.js'
import { practiceStore } from './practiceStore.js'
import { photoStore } from './photoStore.js'
import { photoStorage, newPhotoKey } from './photoStorage.js'

export const PHOTO_CONSENT_VERSION = '2026-12-photo-2'

/** Photos exist only while the classroom AND student photos are on. */
export async function studentPhotosOn() {
  const cfg = await appConfigStore.getAll()
  return cfg['classroom.enabled'] === true && cfg['classroom.studentPhotos'] === true
}

/** Store a processed JPEG as the child's photo, replacing any earlier one. */
export async function savePhoto(childId, parentId, jpeg, now = new Date()) {
  const storage = photoStorage()
  const previous = await photoStore.find(childId)
  const key = newPhotoKey()
  await storage.put(key, jpeg)
  let rec
  try {
    rec = await photoStore.set(childId, { parentId, key, bytes: jpeg.length, consentAt: now, consentVersion: PHOTO_CONSENT_VERSION })
  } catch (err) {
    await storage.delete(key).catch(() => {})
    throw err
  }
  // The replaced object goes only after the record points at the new one.
  if (previous && previous.key !== key) await storage.delete(previous.key)
  return rec
}

/** Delete the child's photo: the stored object first, then the record, so
    a failed object delete leaves the record for a retry. */
export async function deletePhoto(childId) {
  const rec = await photoStore.find(childId)
  if (!rec) return false
  await photoStorage().delete(rec.key)
  await photoStore.remove(childId)
  return true
}

/** The photo bytes for a record, or null. */
export async function readPhoto(rec) {
  return rec ? photoStorage().get(rec.key) : null
}

/** Is this teacher the teacher of a class the child is enrolled in? */
export async function teacherSeesChild(teacherId, childId) {
  for (const e of await classroomStore.listEnrollmentsForChild(childId)) {
    if (e.status !== 'active') continue // a seat the teacher has not approved
    const cls = await practiceStore.findClass(e.classCode)
    if (cls && cls.teacherId === String(teacherId)) return true
  }
  return false
}

/** Map of roster studentId -> childId for parent-enrolled children in a class. */
export async function childIdsByStudent(studentIds) {
  const out = new Map()
  for (const sid of studentIds) {
    const e = await classroomStore.findEnrollmentByStudent(sid)
    if (e && e.status === 'active') out.set(String(sid), e.childId)
  }
  return out
}
