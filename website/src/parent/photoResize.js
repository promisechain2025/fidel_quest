/* Shrink a parent's photo in the browser before upload.

   Phone photos are often 3-12 MB. Behind AWS Lambda a request is capped at
   6 MB, and binary bodies arrive base64 encoded, so only about 4.4 MB of
   file gets through. The browser therefore redraws the photo on a canvas
   at most 1024 px on its long side and saves it as a JPEG (quality 0.85),
   which is normally a few hundred KB. The canvas copy carries no EXIF or
   GPS either. The server still checks and re-encodes whatever arrives.

   If the browser cannot decode the file (most browsers cannot decode HEIC
   iPhone photos), the original is sent as it is, as long as it is within
   the upload limit. */

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024 // stays under Lambda's ~4.4 MB for binary bodies
export const MAX_EDGE = 1024
export const JPEG_QUALITY = 0.85
export const TOO_LARGE = 'That photo is too large. Try a smaller one.'

function loadImage(file) {
  return new Promise((resolve, reject) => {
    if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') { reject(new Error('no object url')); return }
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => { URL.revokeObjectURL(url); resolve(img) }
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode failed')) }
    // Never hang on a decoder that neither loads nor fails.
    setTimeout(() => { URL.revokeObjectURL(url); reject(new Error('decode timed out')) }, 15000)
    img.src = url
  })
}

async function decode(file) {
  // createImageBitmap applies the EXIF orientation by default in current browsers.
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }) } catch { /* try <img> */ }
  }
  return loadImage(file)
}

function toJpeg(canvas) {
  return new Promise((resolve) => {
    if (typeof canvas.toBlob !== 'function') { resolve(null); return }
    try { canvas.toBlob((b) => resolve(b), 'image/jpeg', JPEG_QUALITY) } catch { resolve(null) }
  })
}

/** -> { blob, type, resized } to upload, or { error } with a friendly message. */
export async function preparePhotoUpload(file) {
  let source = null
  try {
    source = await decode(file)
    const w = source.width || source.naturalWidth
    const h = source.height || source.naturalHeight
    if (w > 0 && h > 0) {
      const scale = Math.min(1, MAX_EDGE / Math.max(w, h))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(w * scale))
      canvas.height = Math.max(1, Math.round(h * scale))
      const ctx = canvas.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#ffffff' // transparent PNG -> white, not black
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
        const blob = await toJpeg(canvas)
        if (blob && blob.size > 0) {
          if (blob.size > MAX_UPLOAD_BYTES) return { error: TOO_LARGE }
          return { blob, type: 'image/jpeg', resized: true }
        }
      }
    }
  } catch { /* cannot decode here (for example HEIC): send the original */ } finally {
    source?.close?.()
  }
  if (file.size > MAX_UPLOAD_BYTES) return { error: TOO_LARGE }
  return { blob: file, type: file.type || 'application/octet-stream', resized: false }
}
