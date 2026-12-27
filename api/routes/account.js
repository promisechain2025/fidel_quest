/* Parent account recovery, data export and account deletion.

   Every route here answers 404 while the server flag classroom.enabled is
   off, exactly like the other classroom routes, so nothing changes on the
   live site until the academy is switched on.

     POST   /api/auth/forgot   {email}            -> {ok:true} always
     POST   /api/auth/reset    {token, password}  -> {ok:true}
     GET    /api/auth/export                      -> JSON download of the
            signed-in parent's account, children, progress, classes and photos
     DELETE /api/auth/account  {password}         -> {ok:true}

   Reset links: 32 random bytes, emailed once, stored only as a SHA-256
   hash, single use, valid for RESET_MINUTES. The forgot answer is the same
   whether or not the address has an account, and both paths do the same
   hashing work, so the response does not reveal which addresses are
   registered. Mail goes through the existing mailer (mailer.js), which logs
   to the console in dev when no SMTP credentials are set. */
import { Router } from 'express'
import crypto from 'node:crypto'
import { hash as hashPassword, verify as verifyPassword, DUMMY_HASH } from '../password.js'
import { store } from '../store.js'
import { practiceStore } from '../practiceStore.js'
import { classroomStore } from '../classroomStore.js'
import { appConfigStore } from '../appConfigStore.js'
import { photoStore } from '../photoStore.js'
import { deletePhoto, readPhoto } from '../photoService.js'
import { removeChildFromClasses } from '../classroomService.js'
import { sendTo } from '../mailer.js'
import { requireAuth, rateLimit, isEmail, str } from '../middleware.js'
import { audit, auditStore } from '../auditStore.js'

const router = Router()
export const RESET_MINUTES = 30
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex')
const siteUrl = () => (process.env.SITE_URL || 'https://easygeez.com').replace(/\/$/, '')

// Tight per-address budgets: a reset request sends email, and a reset guess
// is a credential guess.
const forgotLimit = rateLimit({ max: 5, windowMs: 15 * 60 * 1000, key: 'forgot' })
const resetLimit = rateLimit({ max: 10, windowMs: 15 * 60 * 1000, key: 'reset' })
const accountLimit = rateLimit({ max: 20, windowMs: 15 * 60 * 1000, key: 'account' })

async function requireClassroom(_req, res, next) {
  try {
    if ((await appConfigStore.get('classroom.enabled')) !== true) return res.status(404).json({ error: 'Not found' })
    next()
  } catch (err) { next(err) }
}
router.use(requireClassroom)

const FORGOT_MESSAGE = 'If an account uses that email, we sent a link to reset the password. Check your inbox and spam folder.'

router.post('/forgot', forgotLimit, async (req, res, next) => {
  try {
    const email = str(req.body?.email, 254).toLowerCase()
    if (!isEmail(email)) return res.status(400).json({ error: 'A valid email is required' })
    const token = crypto.randomBytes(32).toString('hex')
    const tokenHash = sha256(token)
    const user = await store.findUserByEmail(email)
    if (user) {
      await store.createPasswordReset(user._id ?? user.id, tokenHash, new Date(Date.now() + RESET_MINUTES * 60000))
      // The token rides in the URL fragment, so it is not sent to the web
      // server or in Referer headers when the page loads.
      // Awaited: on Lambda nothing runs after the response is returned.
      await sendTo(user.email, 'Reset your password - eGeez', [
        'Hello ' + (user.name || '') + ',',
        '',
        'Use this link to choose a new password for your eGeez account:',
        siteUrl() + '/parent#reset=' + token,
        '',
        'The link works once and expires in ' + RESET_MINUTES + ' minutes.',
        'If you did not ask for this, ignore this message. Your password stays the same.',
      ])
    } else {
      // Same hashing cost as the known-account path.
      sha256(tokenHash)
    }
    res.json({ ok: true, message: FORGOT_MESSAGE })
  } catch (err) { next(err) }
})

router.post('/reset', resetLimit, async (req, res, next) => {
  try {
    const token = str(req.body?.token, 128)
    const password = typeof req.body?.password === 'string' ? req.body.password : ''
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' })
    if (password.length > 200) return res.status(400).json({ error: 'Password must be at most 200 characters' })
    const userId = /^[a-f0-9]{64}$/.test(token) ? await store.consumePasswordReset(sha256(token)) : null
    const user = userId ? await store.findUserById(userId) : null
    if (!user) return res.status(400).json({ error: 'This reset link is invalid, already used or expired. Ask for a new one.', code: 'RESET_INVALID' })
    await store.updateUserPassword(user._id ?? user.id, await hashPassword(password))
    // Sign out every session that was open before the reset.
    await store.bumpSessionVersion(user._id ?? user.id)
    // Opening the emailed link proves the person controls the address.
    await store.markEmailVerified(user._id ?? user.id)
    await audit({ ...req, user: { id: String(user._id ?? user.id), role: user.role } }, 'account.password.reset', 'user', String(user._id ?? user.id))
    res.json({ ok: true })
  } catch (err) { next(err) }
})

/** Seats of a child with class names and that seat's practice days. */
async function seatsOf(kidId) {
  const out = []
  for (const e of await classroomStore.listEnrollmentsForChild(kidId)) {
    const cls = await practiceStore.findClass(e.classCode)
    const days = await practiceStore.listDaysForStudent(e.studentId, '0000-00-00', '9999-99-99')
    out.push({
      classCode: e.classCode, className: cls?.name || '', status: e.status,
      deviceLinked: Boolean(e.linkedAt), linkCodePending: Boolean(e.linkCodePending),
      practiceDays: days.map(({ day, activeMin, sessions, answered, correct }) => ({ day, activeMin, sessions, answered, correct })),
    })
  }
  return out
}

router.get('/export', requireAuth, accountLimit, async (req, res, next) => {
  try {
    const user = await store.findUserById(req.user.id)
    if (!user) return res.status(404).json({ error: 'Account not found' })
    const children = []
    for (const c of await store.listChildren(req.user.id)) {
      const rec = await photoStore.find(c.id)
      const bytes = rec ? await readPhoto(rec) : null
      children.push({
        ...c,
        progress: await store.listSnapshots(req.user.id, c.id),
        classes: await seatsOf(c.id),
        photo: rec ? { consentAt: rec.consentAt, updatedAt: rec.updatedAt, contentType: rec.contentType, ...(bytes ? { jpegBase64: Buffer.from(bytes).toString('base64') } : {}) } : null,
      })
    }
    const data = {
      exportedAt: new Date().toISOString(),
      account: { name: user.name, email: user.email, username: user.username || '', role: user.role, emailVerified: !!user.emailVerified, createdAt: user.createdAt || null },
      children,
      teacherIntroductions: await store.listIntrosForParent(req.user.id),
      reviews: await store.listReviewsByParent(req.user.id),
    }
    await audit(req, 'account.export', 'user', req.user.id)
    res.set('Cache-Control', 'no-store')
    res.set('Content-Disposition', 'attachment; filename="egeez-account-data.json"')
    res.json(data)
  } catch (err) { next(err) }
})

router.delete('/account', requireAuth, accountLimit, async (req, res, next) => {
  try {
    const user = await store.findUserById(req.user.id)
    if (!user) return res.status(404).json({ error: 'Account not found' })
    if (user.role !== 'parent') return res.status(403).json({ error: 'Only parent accounts can be deleted here.' })
    const password = typeof req.body?.password === 'string' ? req.body.password : ''
    const ok = password ? await verifyPassword(password, user.passwordHash) : (await verifyPassword('x', DUMMY_HASH), false)
    if (!ok) return res.status(403).json({ error: 'That password is not right. Your account was not deleted.', code: 'WRONG_PASSWORD' })
    // Children first: class seats and roster rows (with their practice data
    // and pending link codes), then the photo object and its record, then
    // the profile and its progress. If a photo object cannot be deleted the
    // request fails and the account stays, so nothing is left orphaned.
    const children = await store.listChildren(req.user.id)
    for (const c of children) {
      await removeChildFromClasses(c.id)
      if (await photoStore.find(c.id)) await deletePhoto(c.id)
      await store.deleteChild(req.user.id, c.id)
    }
    await store.deleteParentAccount(req.user.id)
    // The audit trail tied to this parent goes too (their actions, rows about
    // their account and about their children). No deletion row is written
    // afterwards, so nothing about the deleted account is left behind.
    await auditStore.deleteForParent(req.user.id, children.map((c) => c.id))
    res.json({ ok: true })
  } catch (err) { next(err) }
})

export default router
