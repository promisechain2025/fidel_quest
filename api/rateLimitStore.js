/* Shared rate-limit counters in MongoDB, so every Lambda container (and
   every server process) counts against the same budget. Used by
   middleware.js only when MONGO_URI is set; dev and tests keep the
   in-memory counters.

   One document per bucket key: { _id, count, resetAt }. The increment is a
   single aggregation-pipeline update with upsert, so concurrent requests
   from different containers cannot lose counts. A TTL index on resetAt
   removes expired buckets. */
import mongoose from 'mongoose'
import config from './config.js'

export const sharedRateLimits = Boolean(config.mongoURI)

let Model = null
let indexed = null
function model() {
  if (Model) return Model
  const schema = new mongoose.Schema({
    _id: { type: String },
    count: { type: Number, default: 0 },
    resetAt: { type: Date, required: true },
  }, { collection: 'ratelimits', versionKey: false })
  // Expire shortly after the window ends (TTL monitor runs about once a minute).
  schema.index({ resetAt: 1 }, { expireAfterSeconds: 60 })
  Model = mongoose.models.RateLimit || mongoose.model('RateLimit', schema)
  return Model
}

/** Count one hit for `id` in a fixed window. Returns the count in the
    current window (1 for the first hit). */
export async function hitShared(id, windowMs, now = Date.now()) {
  const M = model()
  if (!indexed) indexed = M.createIndexes().catch((err) => { indexed = null; console.error('[ratelimit:index]', err.message) })
  const at = new Date(now)
  const fresh = new Date(now + windowMs)
  const doc = await M.findOneAndUpdate(
    { _id: id },
    [{
      $set: {
        count: { $cond: [{ $gt: ['$resetAt', at] }, { $add: [{ $ifNull: ['$count', 0] }, 1] }, 1] },
        resetAt: { $cond: [{ $gt: ['$resetAt', at] }, '$resetAt', fresh] },
      },
    }],
    { upsert: true, new: true },
  ).lean()
  return doc.count
}

export async function clearShared() {
  if (mongoose.connection.readyState === 1) await model().deleteMany({})
}
