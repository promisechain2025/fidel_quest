// @vitest-environment jsdom
/* Browser-side photo shrink before upload (website/src/parent/photoResize.js).
   jsdom has no image decoder or canvas encoder, so both are stubbed. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { preparePhotoUpload, MAX_UPLOAD_BYTES, TOO_LARGE, MAX_EDGE } from '../../website/src/parent/photoResize.js'

const MB = 1024 * 1024
const file = (bytes, type, name) => new File([new Uint8Array(bytes)], name, { type })

let drawn
let jpegBytes
beforeEach(() => {
  drawn = null
  jpegBytes = 300 * 1024
  URL.createObjectURL = vi.fn(() => 'blob:demo')
  URL.revokeObjectURL = vi.fn()
  // jsdom never loads images; behave like a browser that cannot decode HEIC.
  vi.stubGlobal('Image', class { set src(_) { setTimeout(() => this.onerror?.(new Error('decode failed')), 0) } })
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '', fillRect() {}, drawImage: (...a) => { drawn = a } })
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (cb, type) { cb(new Blob([new Uint8Array(jpegBytes)], { type })) })
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

function stubBitmap(width, height) {
  const close = vi.fn()
  vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width, height, close })))
}

describe('preparePhotoUpload', () => {
  it('shrinks a large phone photo to at most 1024 px and sends a JPEG', async () => {
    stubBitmap(4032, 3024)
    const out = await preparePhotoUpload(file(9 * MB, 'image/jpeg', 'IMG_0001.jpg'))
    expect(out.error).toBeUndefined()
    expect(out.resized).toBe(true)
    expect(out.type).toBe('image/jpeg')
    expect(out.blob.size).toBeLessThan(MAX_UPLOAD_BYTES)
    const canvas = drawn[0].ownerDocument ? null : null
    expect(canvas).toBeNull()
    // drawn at the scaled size: 1024 x 768
    expect(drawn.slice(1)).toEqual([0, 0, MAX_EDGE, 768])
  })

  it('does not enlarge a small photo', async () => {
    stubBitmap(600, 800)
    await preparePhotoUpload(file(100 * 1024, 'image/png', 'small.png'))
    expect(drawn.slice(1)).toEqual([0, 0, 600, 800])
  })

  it('sends a HEIC the browser cannot decode as it is, when it fits', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('unsupported') }))
    const f = file(2 * MB, 'image/heic', 'IMG_0002.HEIC')
    const out = await preparePhotoUpload(f)
    expect(out.resized).toBe(false)
    expect(out.blob).toBe(f)
    expect(out.type).toBe('image/heic')
  })

  it('refuses a HEIC the browser cannot decode when it is over the limit, with the friendly message', async () => {
    vi.stubGlobal('createImageBitmap', vi.fn(async () => { throw new Error('unsupported') }))
    const out = await preparePhotoUpload(file(5 * MB, 'image/heic', 'IMG_0003.HEIC'))
    expect(out.error).toBe(TOO_LARGE)
    expect(TOO_LARGE).toBe('That photo is too large. Try a smaller one.')
  })

  it('refuses when even the shrunk copy is over the limit', async () => {
    stubBitmap(4032, 3024)
    jpegBytes = MAX_UPLOAD_BYTES + 1
    const out = await preparePhotoUpload(file(9 * MB, 'image/jpeg', 'big.jpg'))
    expect(out.error).toBe(TOO_LARGE)
  })

  it('keeps the limit under what Lambda lets through for binary bodies (about 4.4 MB)', () => {
    expect(MAX_UPLOAD_BYTES).toBeLessThan(4.4 * MB)
  })
})
