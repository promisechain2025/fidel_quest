/* Student photo processing.

   A parent may add one photo of their child so the teacher can tell the
   children apart. Whatever arrives is never stored as sent: the bytes are
   identified by their magic numbers (not the declared type), decoded,
   turned upright from the EXIF orientation, cropped to a 512 px square,
   and re-encoded as a fresh JPEG. Re-encoding drops every metadata block
   (EXIF, GPS, XMP, IPTC, comments, the file name), so nothing about where
   or when the photo was taken is kept.

   Accepted: JPEG, PNG, WebP, and HEIC/HEIF (iPhone photos), which are
   decoded with heic-convert (libheif as WebAssembly) because sharp's
   prebuilt libvips has no HEVC decoder. Anything else is refused with a
   friendly message. */
import sharp from 'sharp'

export const MAX_PHOTO_BYTES = 4 * 1024 * 1024 // under Lambda's ~4.4 MB for binary bodies
export const PHOTO_SIZE = 512
export const PHOTO_CONTENT_TYPE = 'image/jpeg'
const MAX_PIXELS = 50_000_000 // refuse decompression bombs

export const TYPE_MESSAGE = 'Please choose a photo in JPEG, PNG, WebP or HEIC format.'
export const SIZE_MESSAGE = 'That photo is too large. Try a smaller one.'
export const BROKEN_MESSAGE = 'We could not read that photo. Please try another one.'

const HEIF_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'])

/** 'jpeg' | 'png' | 'webp' | 'heic' | '' from the first bytes. */
export function sniffImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return ''
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpeg'
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  if (buf.toString('latin1', 4, 8) === 'ftyp') {
    const end = Math.min(buf.length, Math.max(16, buf.readUInt32BE(0)))
    const brands = [buf.toString('latin1', 8, 12)]
    for (let o = 16; o + 4 <= end; o += 4) brands.push(buf.toString('latin1', o, o + 4))
    // AVIF is also an ISO-BMFF file (brand 'avif'); it is not accepted.
    if (!brands.includes('avif') && !brands.includes('avis') && brands.some((b) => HEIF_BRANDS.has(b))) return 'heic'
  }
  return ''
}

/** -> { jpeg, sourceType } or { error, status }. Never throws on bad input,
    and never puts anything from the input into a log. */
export async function processPhoto(input) {
  if (!Buffer.isBuffer(input) || !input.length) return { error: TYPE_MESSAGE, status: 415 }
  if (input.length > MAX_PHOTO_BYTES) return { error: SIZE_MESSAGE, status: 413 }
  const kind = sniffImage(input)
  if (!kind) return { error: TYPE_MESSAGE, status: 415 }
  let decoded = input
  if (kind === 'heic') {
    try {
      const { default: convert } = await import('heic-convert')
      decoded = Buffer.from(await convert({ buffer: input, format: 'JPEG', quality: 0.92 }))
    } catch {
      return { error: BROKEN_MESSAGE, status: 415 }
    }
  }
  try {
    const img = sharp(decoded, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
    const meta = await img.metadata()
    const expect = kind === 'heic' ? 'jpeg' : kind
    if (meta.format !== expect) return { error: TYPE_MESSAGE, status: 415 }
    const jpeg = await img
      .rotate() // apply the EXIF orientation, then the tag is gone
      .resize(PHOTO_SIZE, PHOTO_SIZE, { fit: 'cover', position: 'attention' })
      .flatten({ background: '#ffffff' }) // transparent PNG -> white, not black
      .jpeg({ quality: 84, mozjpeg: true })
      .toBuffer()
    const out = await sharp(jpeg).metadata()
    if (out.exif || out.xmp || out.iptc || out.icc) {
      // Belt and braces: should not happen, since sharp drops metadata
      // unless asked to keep it. Refuse rather than store it.
      return { error: BROKEN_MESSAGE, status: 415 }
    }
    return { jpeg, sourceType: kind }
  } catch {
    return { error: BROKEN_MESSAGE, status: 415 }
  }
}
