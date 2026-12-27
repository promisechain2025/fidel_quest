/* Classroom app config (the `appconfig` collection).

   Server-side switches the app reads at runtime, so a provider, a Join window
   or the classroom itself can change without an app rebuild. Same two-backend
   contract as store.js: Mongo when MONGO_URI is set, in-memory otherwise.

   Precedence, lowest to highest:
     1. DEFAULTS below (classroom OFF)
     2. env: APP_CONFIG_DEFAULTS (a JSON object of the keys below) and
        CLASSROOM_ENABLED - see config.js
     3. rows stored in `appconfig` ({ key, value })

   Every key is allow-listed and validated on the way in AND on the way out,
   so a bad row or a bad env value can never widen what the API serves (for
   example an http:// meeting host). Nothing here is secret, but only
   publicConfig() is shaped for anonymous callers. */
import mongoose from 'mongoose'
import config from './config.js'

const useMongo = Boolean(config.mongoURI)

export const DEFAULTS = Object.freeze({
  'classroom.enabled': false,
  'classroom.studentPhotos': false,
  'meetings.allowedHosts': Object.freeze(['zoom.us', 'meet.google.com']),
  'join.opensMinutesBefore': 10,
  'join.closesAtEnd': true,
  'billing.graceDays': 7,
})

const HOST_RE = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/
const intIn = (min, max) => (v) => (Number.isInteger(v) && v >= min && v <= max ? v : undefined)
const bool = (v) => (typeof v === 'boolean' ? v : undefined)

// Each validator returns the cleaned value, or undefined to reject.
const VALIDATORS = {
  'classroom.enabled': bool,
  'classroom.studentPhotos': bool,
  'meetings.allowedHosts': (v) => {
    if (!Array.isArray(v) || v.length > 20) return undefined
    const hosts = v.map((h) => (typeof h === 'string' ? h.trim().toLowerCase() : ''))
    return hosts.every((h) => HOST_RE.test(h)) ? [...new Set(hosts)] : undefined
  },
  'join.opensMinutesBefore': intIn(0, 120),
  'join.closesAtEnd': bool,
  'billing.graceDays': intIn(0, 60),
}

export const CONFIG_KEYS = Object.freeze(Object.keys(DEFAULTS))

export function cleanValue(key, value) {
  const check = VALIDATORS[key]
  return check ? check(value) : undefined
}

// Keep the valid allow-listed entries of a plain object, drop everything else.
function cleanEntries(obj) {
  const out = {}
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out
  for (const key of CONFIG_KEYS) {
    if (!(key in obj)) continue
    const v = cleanValue(key, obj[key])
    if (v !== undefined) out[key] = v
  }
  return out
}

function envLayer() {
  const layer = cleanEntries(config.classroom.appConfigDefaults)
  if (config.classroom.enabled !== null) layer['classroom.enabled'] = config.classroom.enabled
  return layer
}

let M = null
function model() {
  if (M) return M
  const schema = new mongoose.Schema({
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed },
    updatedBy: { type: String, default: '' },
  }, { timestamps: true, collection: 'appconfig' })
  M = mongoose.models.AppConfig || mongoose.model('AppConfig', schema)
  return M
}

const mem = { rows: new Map() }

const MEETING_PROVIDERS = [
  { id: 'zoom', label: 'Zoom', host: 'zoom.us' },
  { id: 'meet', label: 'Google Meet', host: 'meet.google.com' },
]

export const appConfigStore = {
  /* The merged config: defaults, then env, then stored rows. */
  async getAll() {
    let stored = {}
    if (useMongo) {
      const rows = await model().find({ key: { $in: CONFIG_KEYS } }).lean()
      stored = Object.fromEntries(rows.map((r) => [r.key, r.value]))
    } else {
      stored = Object.fromEntries(mem.rows)
    }
    const merged = { ...DEFAULTS, ...envLayer(), ...cleanEntries(stored) }
    // Emergency off switch: an explicit CLASSROOM_ENABLED=0 beats a stored
    // "on". (An explicit "on" does not beat a stored "off".)
    if (config.classroom.enabled === false) merged['classroom.enabled'] = false
    merged['meetings.allowedHosts'] = [...merged['meetings.allowedHosts']]
    return merged
  },

  async get(key) {
    return (await this.getAll())[key]
  },

  /* Store one value. Throws on an unknown key or a value that fails its
     validator, so callers cannot write a row getAll() would ignore. */
  async set(key, value, { updatedBy = '' } = {}) {
    const v = cleanValue(key, value)
    if (v === undefined) throw new Error(`invalid app config: ${String(key).slice(0, 60)}`)
    if (useMongo) await model().updateOne({ key }, { $set: { value: v, updatedBy } }, { upsert: true })
    else mem.rows.set(key, v)
    return v
  },

  /* The only shape an anonymous caller may see: flags the app needs before
     anyone signs in. The allowed meeting host NAMES are public
     (meetingHosts), so the app and the website can refuse a class link on any
     other host; billing settings, the internal key names and every other key
     stay server-side. "Online class" is always offered so an academy on
     another provider still has a label. */
  async publicConfig(now = new Date()) {
    const cfg = await this.getAll()
    const hosts = new Set(cfg['meetings.allowedHosts'])
    return {
      classroomEnabled: cfg['classroom.enabled'] === true,
      // Optional student photos: only ever on while the classroom is on.
      studentPhotos: cfg['classroom.enabled'] === true && cfg['classroom.studentPhotos'] === true,
      meetingProviders: [
        ...MEETING_PROVIDERS.filter((p) => hosts.has(p.host)).map(({ id, label }) => ({ id, label })),
        { id: 'other', label: 'Online class' },
      ],
      // Host names only: lets the app and the website refuse to open a class
      // link the server would not have accepted.
      meetingHosts: [...hosts],
      join: { opensMinutesBefore: cfg['join.opensMinutesBefore'] },
      serverNow: now.toISOString().replace(/\.\d{3}Z$/, 'Z'),
    }
  },

  _reset() { mem.rows = new Map() },
}
