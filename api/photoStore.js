/* Student photo records (the `kidphotos` collection): which stored object
   is a child's current photo, when the parent agreed to it, and when it
   was added. One record per child. The bytes themselves live in the photo
   storage adapter (photoStorage.js). The record holds ids and times only:
   no name, no file name, no image data.

   Same two-backend contract as store.js (Mongo when MONGO_URI is set,
   in-memory otherwise). */
import mongoose from 'mongoose'
import config from './config.js'

const useMongo = Boolean(config.mongoURI)

let M = null
function model() {
  if (M) return M
  const schema = new mongoose.Schema({
    childId: { type: String, required: true, unique: true },
    parentId: { type: String, required: true, index: true },
    key: { type: String, required: true },
    contentType: { type: String, default: 'image/jpeg' },
    bytes: { type: Number, default: 0 },
    consentAt: { type: Date, required: true },
    consentVersion: { type: String, default: '' },
  }, { timestamps: true, collection: 'kidphotos' })
  M = mongoose.models.KidPhoto || mongoose.model('KidPhoto', schema)
  return M
}

const mem = { rows: [] }
const iso = (d) => (d ? new Date(d).toISOString().replace(/\.\d{3}Z$/, 'Z') : null)
const pick = (r) => (r ? {
  childId: r.childId, parentId: r.parentId, key: r.key, contentType: r.contentType || 'image/jpeg', bytes: r.bytes || 0,
  consentAt: iso(r.consentAt), consentVersion: r.consentVersion || '', updatedAt: iso(r.updatedAt),
} : null)

export const photoStore = {
  async find(childId) {
    const id = String(childId)
    return pick(useMongo ? await model().findOne({ childId: id }).lean() : mem.rows.find((r) => r.childId === id))
  },
  /** Create or replace the child's record. Returns the new record. */
  async set(childId, { parentId, key, bytes, consentAt, consentVersion = '' }) {
    const id = String(childId)
    const fields = { parentId: String(parentId), key, contentType: 'image/jpeg', bytes, consentAt, consentVersion }
    if (useMongo) return pick(await model().findOneAndUpdate({ childId: id }, { $set: fields }, { upsert: true, new: true }).lean())
    let r = mem.rows.find((x) => x.childId === id)
    if (!r) { r = { childId: id }; mem.rows.push(r) }
    Object.assign(r, fields, { updatedAt: new Date() })
    return pick(r)
  },
  /** Remove the record. Returns the removed record (for deleting its object), or null. */
  async remove(childId) {
    const id = String(childId)
    if (useMongo) return pick(await model().findOneAndDelete({ childId: id }).lean())
    const r = mem.rows.find((x) => x.childId === id)
    mem.rows = mem.rows.filter((x) => x.childId !== id)
    return pick(r)
  },
  _reset() { mem.rows = [] },
}

/** What a parent or teacher may learn about a photo: that there is one,
    and when it was added. Never the storage key. */
export const photoSummary = (rec) => (rec ? { hasPhoto: true, updatedAt: rec.updatedAt } : { hasPhoto: false })
