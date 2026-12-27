/* Auth (Bearer JWT), admin token gate, and a small fixed-window rate
   limiter - trimmed versions of the PROMISECHAIN_BE middleware.

   Rate-limit counters live in MongoDB when MONGO_URI is set (rateLimitStore.js),
   so they are shared by every Lambda container; otherwise in memory (dev,
   tests). Client address: req.ip follows the 'trust proxy' setting, which
   comes from TRUST_PROXY (see config.js). */
import crypto from 'node:crypto'
import jwt from 'jsonwebtoken'
import config from './config.js'
import { sharedRateLimits, hitShared, clearShared } from './rateLimitStore.js'
import { appConfigStore } from './appConfigStore.js'

export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || ''
  if (!header.startsWith('Bearer ')) return res.status(401).json({ error: 'Missing or invalid auth header' })
  let payload
  try {
    payload = jwt.verify(header.slice(7), config.jwtSecret)
    req.user = { id: payload.sub, email: payload.email, role: payload.role }
    // 401 (not 403) for token problems, so the client can treat 401 as
    // "re-authenticate" and 403 as "permitted account, forbidden action".
    if (!req.user.email) return res.status(401).json({ error: 'Invalid token' })
  } catch {
    return res.status(401).json({ error: 'Invalid token' })
  }
  // Session revocation: the account must still exist (a deleted account's
  // tokens stop working) and the token must carry the current session
  // version (a password reset bumps it, which signs out every session).
  try {
    const { store } = await import('./store.js')
    const user = await store.findUserById(req.user.id)
    if (!user || (user.sessionVersion || 0) !== (payload.sv || 0)) return res.status(401).json({ error: 'Invalid token' })
    next()
  } catch (err) { next(err) }
}

/** Gate sensitive actions (esp. claiming/using a teacher board profile) on
    a confirmed email, so an account cannot act on an address it does not
    control. Requires requireAuth first. */
export async function requireVerified(req, res, next) {
  try {
    const { store } = await import('./store.js')
    const user = await store.findUserById(req.user.id)
    if (!user) return res.status(404).json({ error: 'Account not found' })
    if (!user.emailVerified) return res.status(403).json({ error: 'Confirm your email first (check your inbox for the link).', code: 'EMAIL_UNVERIFIED' })
    next()
  } catch (err) { next(err) }
}

export function requireAdminToken(req, res, next) {
  // Read at request time (not import time) so the secret can be set/rotated
  // without touching the frozen config - and so tests can set it late.
  const adminToken = process.env.ADMIN_TOKEN || config.adminToken
  if (!adminToken) return res.status(503).json({ error: 'Admin access not configured (set ADMIN_TOKEN)' })
  if (!timingSafeEqualStr(req.headers['x-admin-token'], adminToken)) return res.status(403).json({ error: 'Forbidden' })
  next()
}

/** Constant-time string compare (no length/timing oracle on the token). */
function timingSafeEqualStr(a, b) {
  const ba = Buffer.from(String(a ?? ''))
  const bb = Buffer.from(String(b))
  if (ba.length !== bb.length) { crypto.timingSafeEqual(bb, bb); return false }
  return crypto.timingSafeEqual(ba, bb)
}

const buckets = new Map()
setInterval(() => {
  const now = Date.now()
  for (const [k, b] of buckets) if (now > b.resetAt) buckets.delete(k)
}, 5 * 60 * 1000).unref()

/** Test hook: clear the limiter state between cases. */
export function _resetRateLimits() { buckets.clear(); if (sharedRateLimits) clearShared().catch(() => {}) }

function hitMemory(id, windowMs) {
  const now = Date.now()
  let b = buckets.get(id)
  if (!b || now > b.resetAt) { b = { count: 0, resetAt: now + windowMs }; buckets.set(id, b) }
  b.count += 1
  return b.count
}

export function rateLimit({ windowMs = 15 * 60 * 1000, max = 20, key = 'rl' } = {}) {
  return async (req, res, next) => {
    // req.ip follows 'trust proxy'; when that is off it is the real peer.
    const id = key + ':' + req.ip
    let count
    try {
      count = sharedRateLimits ? await hitShared(id, windowMs) : hitMemory(id, windowMs)
    } catch (err) {
      // The shared store is unreachable: fall back to this container's own
      // counters rather than refusing every request.
      console.error('[ratelimit:store]', err.message)
      count = hitMemory(id, windowMs)
    }
    if (count > max) return res.status(429).json({ error: 'Too many requests. Try again later.' })
    next()
  }
}

/** Parent write actions need a confirmed email while the academy is on,
    the same rule teachers already have for their sensitive actions. While
    classroom.enabled is off the older parent routes behave as before.
    Requires requireAuth first. */
export async function requireVerifiedParentWrite(req, res, next) {
  try {
    if ((await appConfigStore.get('classroom.enabled')) !== true) return next()
    return requireVerified(req, res, next)
  } catch (err) { next(err) }
}

/* tiny validators */
export const isEmail = (s) => typeof s === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim())
export const str = (s, max = 2000) => (typeof s === 'string' ? s.trim().slice(0, max) : '')
