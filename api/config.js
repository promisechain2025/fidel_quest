// Central env config (PROMISECHAIN_BE pattern). Everything is optional in dev:
// no MONGO_URI -> in-memory store; no SMTP creds -> emails log to console;
// no JWT_SECRET -> a random per-boot secret (tokens die on restart - fine for
// dev, set it in production).
import crypto from 'node:crypto'

// CLASSROOM_ENABLED: unset = no opinion (the stored app config or the
// built-in default, OFF, decides). Only explicit on/off words count, so a
// typo can never switch the classroom on.
export function parseFlag(raw) {
  const v = String(raw ?? '').trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(v)) return true
  if (['0', 'false', 'no', 'off'].includes(v)) return false
  if (v === '') return null
  throw new Error('CLASSROOM_ENABLED must be one of: 1, true, yes, on, 0, false, no, off')
}

// APP_CONFIG_DEFAULTS: a JSON object of app-config keys (appConfigStore.js).
// Malformed JSON fails at boot instead of silently running on other values.
export function parseJsonObject(raw, name) {
  if (!raw || !String(raw).trim()) return {}
  let obj
  try { obj = JSON.parse(raw) } catch { throw new Error(`${name} must be valid JSON`) }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error(`${name} must be a JSON object`)
  return obj
}

export default {
  port: Number(process.env.PORT || 8788),
  mongoURI: process.env.MONGO_URI || '',
  jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  adminToken: process.env.ADMIN_TOKEN || '',
  corsOrigin: (process.env.CORS_ORIGIN || '*').split(',').map((s) => s.trim()),
  // How many proxy hops to trust for req.ip. EMPTY = trust none, which is
  // the safe default: with 'trust proxy' on and no proxy actually in front,
  // any client can set X-Forwarded-For and hand itself a fresh rate-limit
  // bucket per request. Set this ONLY to match your real deployment (e.g.
  // TRUST_PROXY=1 behind exactly one reverse proxy, or a specific address).
  trustProxy: process.env.TRUST_PROXY || '',
  email: {
    user: process.env.EMAIL_USER || '',
    pass: process.env.EMAIL_PASS || '',
    notifyTo: process.env.NOTIFY_EMAIL || process.env.EMAIL_USER || '',
  },
  // eGeez Classroom (docs/classroom-dev.md). All optional in dev; nothing
  // here is used by a live code path yet except the two classroom values.
  classroom: {
    enabled: parseFlag(process.env.CLASSROOM_ENABLED),
    appConfigDefaults: parseJsonObject(process.env.APP_CONFIG_DEFAULTS, 'APP_CONFIG_DEFAULTS'),
  },
  // Student photos (docs/classroom-dev.md). PHOTO_BUCKET (+ PHOTO_PREFIX)
  // selects a private S3 bucket; PHOTO_DIR a local folder; otherwise GridFS
  // when MONGO_URI is set, or memory. The on/off switch is the app-config
  // flag classroom.studentPhotos (default off).
  photos: {
    bucket: (process.env.PHOTO_BUCKET || '').trim(),
    prefix: (process.env.PHOTO_PREFIX || 'student-photos').trim(),
    dir: (process.env.PHOTO_DIR || '').trim(),
    region: (process.env.PHOTO_S3_REGION || process.env.AWS_REGION || 'us-east-1').trim(),
    endpoint: (process.env.PHOTO_S3_ENDPOINT || '').trim(),
  },
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY || '',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',
    connectClientId: process.env.STRIPE_CONNECT_CLIENT_ID || '',
  },
  sesFrom: process.env.SES_FROM || '',
  refreshCookieDomain: process.env.REFRESH_COOKIE_DOMAIN || '',
}
