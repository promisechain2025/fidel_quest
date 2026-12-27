/* Where student photo bytes live, behind one small interface:

     put(key, buffer)  store (overwrite) the processed JPEG
     get(key)          -> Buffer, or null when missing
     delete(key)       remove it (fine if already gone)
     list()            -> [keys]   (used by tests and clean-up checks)

   Adapters, chosen by env (config.photos):
     s3      PHOTO_BUCKET (+ PHOTO_PREFIX, PHOTO_S3_ENDPOINT): a PRIVATE
             bucket/prefix. Objects are written with no ACL, and are only
             ever read back by the API, which checks who is asking. No
             signed URL is handed out, so a link can never be forwarded.
             Signed with AWS Signature Version 4 using node:crypto, so no
             AWS SDK dependency is added. Nothing here creates a bucket.
     file    PHOTO_DIR: local development, one file per key.
     gridfs  MONGO_URI set: the same database as the rest of the API.
     memory  otherwise (tests, the local demo server).

   Keys are random ("p_" + 32 hex chars) and never contain a child's id or
   name. */
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import mongoose from 'mongoose'
import config from './config.js'

export const newPhotoKey = () => `p_${crypto.randomBytes(16).toString('hex')}`
const KEY_RE = /^p_[0-9a-f]{32}$/
const checkKey = (key) => { if (!KEY_RE.test(String(key))) throw new Error('bad photo key') }

/* ---- memory ---- */
export function memoryPhotoStorage() {
  const m = new Map()
  return {
    kind: 'memory',
    async put(key, buf) { checkKey(key); m.set(key, Buffer.from(buf)) },
    async get(key) { checkKey(key); return m.has(key) ? Buffer.from(m.get(key)) : null },
    async delete(key) { checkKey(key); m.delete(key) },
    async list() { return [...m.keys()] },
  }
}

/* ---- filesystem (local dev) ---- */
export function filePhotoStorage(dir) {
  const file = (key) => { checkKey(key); return path.join(dir, `${key}.jpg`) }
  return {
    kind: 'file',
    async put(key, buf) { await fs.mkdir(dir, { recursive: true, mode: 0o700 }); await fs.writeFile(file(key), buf, { mode: 0o600 }) },
    async get(key) { try { return await fs.readFile(file(key)) } catch (e) { if (e.code === 'ENOENT') return null; throw e } },
    async delete(key) { try { await fs.unlink(file(key)) } catch (e) { if (e.code !== 'ENOENT') throw e } },
    async list() { try { return (await fs.readdir(dir)).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4)).filter((k) => KEY_RE.test(k)) } catch { return [] } },
  }
}

/* ---- MongoDB GridFS ---- */
export function gridfsPhotoStorage(bucketName = 'kidphotos') {
  const bucket = () => new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName })
  const ids = async (key) => {
    checkKey(key)
    return (await mongoose.connection.db.collection(`${bucketName}.files`).find({ filename: key }, { projection: { _id: 1 } }).toArray()).map((f) => f._id)
  }
  return {
    kind: 'gridfs',
    async put(key, buf) {
      const old = await ids(key)
      await new Promise((resolve, reject) => {
        const s = bucket().openUploadStream(key, { contentType: 'image/jpeg' })
        s.on('error', reject); s.on('finish', resolve); s.end(Buffer.from(buf))
      })
      for (const id of old) await bucket().delete(id).catch(() => {})
    },
    async get(key) {
      const [id] = await ids(key)
      if (!id) return null
      const chunks = []
      for await (const c of bucket().openDownloadStream(id)) chunks.push(c)
      return Buffer.concat(chunks)
    },
    async delete(key) {
      for (const id of await ids(key)) await bucket().delete(id).catch(() => {})
    },
    async list() {
      return (await mongoose.connection.db.collection(`${bucketName}.files`).find({}, { projection: { filename: 1 } }).toArray()).map((f) => f.filename)
    },
  }
}

/* ---- S3 (private bucket), SigV4 ---- */
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest()
const sha256hex = (data) => crypto.createHash('sha256').update(data).digest('hex')
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

/** Credentials: static env keys, or the Lambda/ECS role credentials. */
export async function awsCredentials(env = process.env) {
  if (env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY) {
    return { accessKeyId: env.AWS_ACCESS_KEY_ID, secretAccessKey: env.AWS_SECRET_ACCESS_KEY, sessionToken: env.AWS_SESSION_TOKEN || '' }
  }
  const rel = env.AWS_CONTAINER_CREDENTIALS_RELATIVE_URI
  const full = env.AWS_CONTAINER_CREDENTIALS_FULL_URI
  if (rel || full) {
    const url = full || `http://169.254.170.2${rel}`
    const headers = env.AWS_CONTAINER_AUTHORIZATION_TOKEN ? { Authorization: env.AWS_CONTAINER_AUTHORIZATION_TOKEN } : {}
    const r = await fetch(url, { headers })
    if (!r.ok) throw new Error('photo storage credentials unavailable')
    const j = await r.json()
    return { accessKeyId: j.AccessKeyId, secretAccessKey: j.SecretAccessKey, sessionToken: j.Token || '' }
  }
  throw new Error('photo storage credentials unavailable')
}

export function s3PhotoStorage({ bucket, prefix = '', region = 'us-east-1', endpoint = '', credentials = awsCredentials, fetchImpl = fetch }) {
  const pfx = prefix ? `${prefix.replace(/^\/+|\/+$/g, '')}/` : ''
  const base = endpoint ? new URL(endpoint) : new URL(`https://${bucket}.s3.${region}.amazonaws.com`)
  const pathStyle = Boolean(endpoint)
  const objectPath = (key) => {
    const k = key == null ? '' : `${pfx}${key}`
    const parts = k.split('/').filter(Boolean).map(enc).join('/')
    const root = pathStyle ? `/${enc(bucket)}` : ''
    return `${root}/${parts}`.replace(/\/+/g, '/')
  }
  async function call(method, key, { body = null, query = '' } = {}) {
    if (key != null) checkKey(key)
    const creds = await credentials()
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '')
    const day = amzDate.slice(0, 8)
    const payloadHash = sha256hex(body || '')
    const uri = objectPath(key)
    const headers = { host: base.host, 'x-amz-content-sha256': payloadHash, 'x-amz-date': amzDate }
    if (creds.sessionToken) headers['x-amz-security-token'] = creds.sessionToken
    if (method === 'PUT') { headers['content-type'] = 'image/jpeg'; headers['x-amz-server-side-encryption'] = 'AES256' }
    const signed = Object.keys(headers).sort()
    const canonical = [method, uri, query, ...signed.map((h) => `${h}:${headers[h]}`), '', signed.join(';'), payloadHash].join('\n')
    const scope = `${day}/${region}/s3/aws4_request`
    const toSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonical)].join('\n')
    const kSigning = hmac(hmac(hmac(hmac(`AWS4${creds.secretAccessKey}`, day), region), 's3'), 'aws4_request')
    const signature = crypto.createHmac('sha256', kSigning).update(toSign).digest('hex')
    headers.authorization = `AWS4-HMAC-SHA256 Credential=${creds.accessKeyId}/${scope}, SignedHeaders=${signed.join(';')}, Signature=${signature}`
    delete headers.host
    return fetchImpl(`${base.origin}${uri}${query ? `?${query}` : ''}`, { method, headers, body: body || undefined })
  }
  return {
    kind: 's3',
    async put(key, buf) {
      const r = await call('PUT', key, { body: Buffer.from(buf) })
      if (!r.ok) throw new Error(`photo storage put failed (${r.status})`)
    },
    async get(key) {
      const r = await call('GET', key)
      if (r.status === 404) return null
      if (!r.ok) throw new Error(`photo storage get failed (${r.status})`)
      return Buffer.from(await r.arrayBuffer())
    },
    async delete(key) {
      const r = await call('DELETE', key)
      if (!r.ok && r.status !== 404) throw new Error(`photo storage delete failed (${r.status})`)
    },
    async list() {
      const keys = []
      let token = ''
      do {
        const q = ['list-type=2', `prefix=${enc(pfx)}`, ...(token ? [`continuation-token=${enc(token)}`] : [])].sort().join('&')
        const r = await call('GET', null, { query: q })
        if (!r.ok) throw new Error(`photo storage list failed (${r.status})`)
        const xml = await r.text()
        for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) {
          const k = m[1].startsWith(pfx) ? m[1].slice(pfx.length) : m[1]
          if (KEY_RE.test(k)) keys.push(k)
        }
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (xml.match(/<NextContinuationToken>([^<]+)</)?.[1] || '') : ''
      } while (token)
      return keys
    },
  }
}

let current = null
/** The configured adapter (made once). */
export function photoStorage() {
  if (current) return current
  const p = config.photos
  if (p.bucket) current = s3PhotoStorage({ bucket: p.bucket, prefix: p.prefix, region: p.region, endpoint: p.endpoint })
  else if (p.dir) current = filePhotoStorage(p.dir)
  else if (config.mongoURI) current = gridfsPhotoStorage()
  else current = memoryPhotoStorage()
  return current
}
/** Tests swap the adapter. */
export function _setPhotoStorage(s) { current = s }
