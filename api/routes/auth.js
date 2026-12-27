import { Router } from 'express'
import crypto from 'node:crypto'
import { hash as hashPassword, verify as verifyPassword, needsRehash, DUMMY_HASH } from '../password.js'
import jwt from 'jsonwebtoken'
import config from '../config.js'
import { store } from '../store.js'
import { sendTo } from '../mailer.js'
import { requireAuth, requireVerifiedParentWrite, rateLimit, isEmail, str } from '../middleware.js'

const router = Router()


// Register/login share a tight bucket - that is the credential-guessing
// surface. Email verification is a separate, low-risk action (token is
// single-use and unguessable), so it gets its own looser budget rather than
// eating into the brute-force allowance a shared IP already needs.
const authLimit = rateLimit({ max: 10, key: 'auth' })
const verifyLimit = rateLimit({ max: 30, key: 'verify' })
const siteUrl = () => (process.env.SITE_URL || 'https://easygeez.com').replace(/\/$/, '')

const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role, emailVerified: !!u.emailVerified, username: u.username || '' })

// Optional sign-in name: starts with a letter, then letters, digits or
// underscores, 3-24 long. Stored lowercase. No '@', so it can never be
// mistaken for (or collide with) an email at sign-in.
export const USERNAME_RE = /^[a-z][a-z0-9_]{2,23}$/
const cleanUsername = (s) => str(s, 64).toLowerCase()
const signToken = (u) => jwt.sign({ sub: String(u._id), email: u.email, role: u.role, sv: u.sessionVersion || 0 }, config.jwtSecret, { expiresIn: config.jwtExpiresIn })

router.post('/register', authLimit, async (req, res, next) => {
  try {
    const name = str(req.body?.name, 120)
    const email = str(req.body?.email, 254).toLowerCase()
    const password = typeof req.body?.password === 'string' ? req.body.password : ''
    const role = req.body?.role === 'teacher' ? 'teacher' : 'parent'
    if (!name) return res.status(400).json({ error: 'Name is required' })
    if (!isEmail(email)) return res.status(400).json({ error: 'A valid email is required' })
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' })
    const username = cleanUsername(req.body?.username)
    if (username && !USERNAME_RE.test(username)) return res.status(400).json({ error: 'A username is 3 to 24 letters, digits or underscores, starting with a letter' })
    if (await store.findUserByEmail(email)) return res.status(409).json({ error: 'An account with this email already exists' })
    if (username && (await store.findUserByUsername(username))) return res.status(409).json({ error: 'That username is taken' })
    // Email verification proves the registrant controls the address - which
    // is what lets a teacher account safely own a board profile by email,
    // and raises the cost of throwaway accounts. Sensitive teacher actions
    // require it; basic browsing does not, so we still return a session.
    const verifyToken = crypto.randomBytes(24).toString('hex')
    let user
    try {
      user = await store.createUser({ name, email, passwordHash: await hashPassword(password), role, verifyToken, username })
    } catch (err) {
      // Two sign-ups can both pass the checks above; the unique index then
      // refuses the second. That is a conflict, not a server error.
      if (err?.code !== 11000) throw err
      const onUsername = Boolean(err.keyPattern?.username) || /username/.test(String(err.message))
      return res.status(409).json({ error: onUsername ? 'That username is taken' : 'An account with this email already exists' })
    }
    // Awaited: on Lambda nothing runs after the response is returned, so an
    // un-awaited send is frozen mid-flight. sendTo never throws.
    await sendTo(email, 'Confirm your email - eGeez', [
      `Welcome to eGeez, ${name}.`,
      '',
      `Confirm this email to finish setting up your account:`,
      `${siteUrl()}/verify?token=${verifyToken}`,
      '',
      'If you did not create an eGeez account, ignore this message.',
    ])
    res.status(201).json({ token: signToken(user), user: publicUser(user) })
  } catch (err) { next(err) }
})

router.post('/login', authLimit, async (req, res, next) => {
  try {
    // `email` is the original field. `login` takes either an email or a
    // username: anything with an '@' is an email, the rest is a username.
    const login = str(req.body?.login, 254).toLowerCase()
    const email = str(req.body?.email, 254).toLowerCase() || (login.includes('@') ? login : '')
    const username = !email && USERNAME_RE.test(login) ? login : ''
    const password = typeof req.body?.password === 'string' ? req.body.password : ''
    const user = email ? await store.findUserByEmail(email) : username ? await store.findUserByUsername(username) : null
    // Always pay the hashing cost. Skipping it for an unknown email makes
    // login a timing oracle: a missing account answers ~60x faster than a
    // real one, which enumerates the parent/teacher list.
    const ok = user
      ? await verifyPassword(password, user.passwordHash)
      : (await verifyPassword(password, DUMMY_HASH), false)
    if (!ok) return res.status(401).json({ error: login ? 'Wrong username, email or password' : 'Wrong email or password' })
    // Quietly upgrade a legacy bcrypt hash now that we know the password is
    // right. Failure here must never block a valid sign-in.
    if (needsRehash(user.passwordHash) && store.updateUserPassword) {
      try { await store.updateUserPassword(user._id ?? user.id, await hashPassword(password)) } catch { /* try again next login */ }
    }
    res.json({ token: signToken(user), user: publicUser(user) })
  } catch (err) { next(err) }
})

/** Consume an email-verification token (from the emailed link). */
router.post('/verify', verifyLimit, async (req, res, next) => {
  try {
    const user = await store.verifyEmailToken(str(req.body?.token, 128))
    if (!user) return res.status(400).json({ error: 'This verification link is invalid or already used' })
    res.json({ ok: true })
  } catch (err) { next(err) }
})

/** Re-send the verification email for the signed-in account. */
router.post('/resend-verification', requireAuth, verifyLimit, async (req, res, next) => {
  try {
    const user = await store.findUserById(req.user.id)
    if (!user) return res.status(404).json({ error: 'Account not found' })
    if (user.emailVerified) return res.json({ ok: true, alreadyVerified: true })
    let token = user.verifyToken
    if (!token) { token = crypto.randomBytes(24).toString('hex'); await store.setVerifyToken(user._id, token) }
    await sendTo(user.email, 'Confirm your email - eGeez', [
      `Confirm your email to finish setting up your eGeez account:`,
      `${siteUrl()}/verify?token=${token}`,
    ])
    res.json({ ok: true })
  } catch (err) { next(err) }
})

/** Set or clear ('') the signed-in account's username. */
router.put('/username', requireAuth, requireVerifiedParentWrite, authLimit, async (req, res, next) => {
  try {
    const username = cleanUsername(req.body?.username)
    if (username && !USERNAME_RE.test(username)) return res.status(400).json({ error: 'A username is 3 to 24 letters, digits or underscores, starting with a letter' })
    if (!(await store.setUsername(req.user.id, username))) return res.status(409).json({ error: 'That username is taken' })
    const user = await store.findUserById(req.user.id)
    if (!user) return res.status(404).json({ error: 'Account not found' })
    res.json({ user: publicUser(user) })
  } catch (err) { next(err) }
})

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await store.findUserById(req.user.id)
    if (!user) return res.status(404).json({ error: 'Account not found' })
    res.json({ user: publicUser(user) })
  } catch (err) { next(err) }
})

export default router
