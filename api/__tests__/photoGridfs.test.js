/* GridFS photo storage against a real MongoDB. Runs only with
   TEST_MONGO_URI (a throwaway database), like mongo.smoke.test.js. */
import { test } from 'node:test'
import assert from 'node:assert/strict'

const URI = process.env.TEST_MONGO_URI || ''

test('GridFS adapter stores, reads, replaces, lists and deletes photo objects', { skip: !URI }, async () => {
  const mongoose = (await import('mongoose')).default
  const { gridfsPhotoStorage } = await import('../photoStorage.js')
  await mongoose.connect(URI.replace(/\/[^/?]*(\?|$)/, '/egeez_photo_gridfs_test$1'))
  try {
    await mongoose.connection.db.dropDatabase()
    const g = gridfsPhotoStorage()
    const key = 'p_' + 'c'.repeat(32)
    await g.put(key, Buffer.from('first'))
    assert.equal((await g.get(key)).toString(), 'first')
    await g.put(key, Buffer.from('second'))
    assert.equal((await g.get(key)).toString(), 'second')
    assert.deepEqual(await g.list(), [key])
    await g.delete(key)
    assert.equal(await g.get(key), null)
    assert.deepEqual(await g.list(), [])
    assert.equal(await mongoose.connection.db.collection('kidphotos.chunks').countDocuments(), 0)
    await mongoose.connection.db.dropDatabase()
  } finally {
    await mongoose.disconnect()
  }
})
