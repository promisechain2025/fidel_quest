/* Audit log (the `auditlog` collection): who did what to a child's data.

   Append-only. Written for every parent action on a kid profile (create,
   edit, remove, class enrolment, device link codes) and for a device being
   linked. It records ids and field NAMES, never the values: no child name,
   no code, no token. The caller's IP is stored only as a keyed hash so a
   run of actions can be tied together without keeping the address.

   Same two-backend contract as store.js. A failed audit write is logged and
   never fails the request it describes. */
import crypto from 'node:crypto'
import mongoose from 'mongoose'
import config from './config.js'

const useMongo = Boolean(config.mongoURI)

let M = null
function model() {
  if (M) return M
  const schema = new mongoose.Schema({
    actorId: { type: String, default: '' },
    actorRole: { type: String, default: '' },
    action: { type: String, required: true },
    targetType: { type: String, default: '' },
    targetId: { type: String, default: '', index: true },
    at: { type: Date, default: Date.now, index: true },
    ipHash: { type: String, default: '' },
    detail: { type: mongoose.Schema.Types.Mixed, default: {} },
  }, { collection: 'auditlog' })
  M = mongoose.models.AuditLog || mongoose.model('AuditLog', schema)
  return M
}

const mem = { rows: [] }
export const ipHash = (ip) => (ip ? crypto.createHmac('sha256', config.jwtSecret).update(String(ip)).digest('hex').slice(0, 24) : '')

export const auditStore = {
  async add({ actorId = '', actorRole = '', action, targetType = '', targetId = '', ip = '', detail = {} }) {
    const row = { actorId: String(actorId), actorRole, action, targetType, targetId: String(targetId), at: new Date(), ipHash: ipHash(ip), detail }
    try {
      if (useMongo) await model().create(row)
      else mem.rows.push(row)
    } catch (err) {
      console.error('[audit:error]', action, err.message)
    }
  },
  async listForTarget(targetId) {
    const pick = (r) => ({ actorId: r.actorId, actorRole: r.actorRole, action: r.action, targetType: r.targetType, targetId: r.targetId, at: new Date(r.at).toISOString(), ipHash: r.ipHash, detail: r.detail || {} })
    if (useMongo) return (await model().find({ targetId: String(targetId) }).sort({ at: 1, _id: 1 }).lean()).map(pick)
    return mem.rows.filter((r) => r.targetId === String(targetId)).map(pick)
  },
  /** Account deletion: remove every row tied to the parent - rows they
      acted on, rows about their account, and rows about their children
      (whoever acted, e.g. a teacher opening the child's photo). */
  async deleteForParent(parentId, childIds = []) {
    const pid = String(parentId)
    const targets = [pid, ...childIds.map(String)]
    if (useMongo) {
      const r = await model().deleteMany({ $or: [{ actorId: pid }, { targetId: { $in: targets } }] })
      return r.deletedCount
    }
    const before = mem.rows.length
    mem.rows = mem.rows.filter((r) => !(r.actorId === pid || targets.includes(r.targetId)))
    return before - mem.rows.length
  },
  _reset() { mem.rows = [] },
}

/** Log a request's action. The actor is the signed-in account when there is
    one; a child device has no account, so it logs as role "device". */
export function audit(req, action, targetType, targetId, detail = {}) {
  return auditStore.add({
    actorId: req.user?.id || '', actorRole: req.user?.role || 'device',
    action, targetType, targetId, ip: req.ip, detail,
  })
}
