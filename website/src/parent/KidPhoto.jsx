/* Optional student photo, parent side.

   A parent may add one photo of their child so the teacher can tell the
   children apart. Only the parent adds, replaces or removes it, and adding
   needs the consent box ticked. The photo is fetched with the parent's
   sign-in token and shown from an object URL, so it is never at an address
   that works without signing in.

   Everything here renders only when the server says student photos are on
   (kid.photo is present in the response only then). With no photo, the
   child's avatar shows, as before. */
import { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, Trash2 } from 'lucide-react'
import * as api from './parentApi.js'
import { localStamp } from './ethioDate.js'
import { DualDate, KidAvatar } from './ParentArea.jsx'
import { preparePhotoUpload, TOO_LARGE } from './photoResize.js'

const muted = { color: 'var(--muted)' }
const OK_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
export const TYPE_ERROR = 'Please choose a photo in JPEG, PNG, WebP or HEIC format.'
export const SIZE_ERROR = TOO_LARGE
export const CONSENT_TEXT = "I'm this child's parent or guardian and I agree that this photo is stored and shown only to me and my child's class teacher. I can remove it at any time."

const ext = (name) => String(name || '').toLowerCase().split('.').pop()

/** A friendly check before anything is sent. The server checks again. */
export function checkPhotoFile(file) {
  if (!file) return 'Please choose a photo.'
  const type = String(file.type || '').toLowerCase()
  const byExt = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'].includes(ext(file.name))
  if (!(OK_TYPES.includes(type) || (!type && byExt) || (type === 'application/octet-stream' && byExt))) return TYPE_ERROR
  // Size is checked after the photo is shrunk in the browser (photoResize.js),
  // so a large phone photo is fine as long as the smaller copy fits.
  return ''
}

/** Loads a protected photo into an object URL; '' while loading or missing. */
export function usePhotoUrl(load, deps) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let alive = true
    let made = ''
    setUrl('')
    if (load) {
      load().then((u) => {
        if (!alive) { if (u) URL.revokeObjectURL(u); return }
        made = u || ''
        setUrl(made)
      }).catch(() => { if (alive) setUrl('') })
    }
    return () => { alive = false; if (made) URL.revokeObjectURL(made) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return url
}

/** The child's picture: their photo when there is one, else the avatar. */
export function KidPicture({ kid, size = 64, version = 0 }) {
  const has = Boolean(kid?.photo?.hasPhoto)
  const url = usePhotoUrl(has ? () => api.kidPhotoUrl(kid.id) : null, [kid?.id, has, version, kid?.photo?.updatedAt])
  if (has && url) {
    return <img src={url} width={size} height={size} alt={`${kid.name}'s photo`} data-testid="kid-photo" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size, background: 'var(--paper-2)' }} />
  }
  return <KidAvatar avatar={kid?.avatar} size={size} />
}

const btn = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-black disabled:opacity-60'

export function KidPhotoPanel({ kid, onChanged }) {
  const has = Boolean(kid.photo?.hasPhoto)
  const [mode, setMode] = useState('view') // view | pick | confirmRemove
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState('')
  const [consent, setConsent] = useState(false)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])

  const reset = () => {
    setMode('view'); setFile(null); setConsent(false); setErr(null)
    if (preview) URL.revokeObjectURL(preview)
    setPreview('')
    if (inputRef.current) inputRef.current.value = ''
  }
  const pick = (e) => {
    const f = e.target.files?.[0] || null
    setErr(null)
    if (preview) URL.revokeObjectURL(preview)
    setPreview('')
    setFile(null)
    if (!f) return
    const problem = checkPhotoFile(f)
    if (problem) { setErr({ text: problem }); return }
    setFile(f)
    // HEIC cannot be previewed by most browsers; the saved photo is shown after upload.
    if (!/hei[cf]/i.test(f.type) && !/\.hei[cf]$/i.test(f.name)) setPreview(URL.createObjectURL(f))
  }
  const save = async () => {
    if (!file) { setErr({ text: 'Please choose a photo.' }); return }
    if (!consent) { setErr({ text: 'Please tick the box to agree before adding a photo.' }); return }
    setBusy(true); setErr(null)
    try {
      const ready = await preparePhotoUpload(file)
      if (ready.error) { setErr({ text: ready.error }); return }
      await api.uploadKidPhoto(kid.id, ready.blob, consent, ready.type)
      reset()
      await onChanged()
    } catch (x) {
      setErr({ text: api.isOffline(x) ? 'You are offline or the server cannot be reached. Check your connection and try again.' : x.message || 'Could not save the photo. Try again.', offline: api.isOffline(x) })
    } finally { setBusy(false) }
  }
  const remove = async () => {
    setBusy(true); setErr(null)
    try {
      await api.removeKidPhoto(kid.id)
      reset()
      await onChanged()
    } catch (x) {
      setErr({ text: api.isOffline(x) ? 'You are offline or the server cannot be reached. Check your connection and try again.' : x.message || 'Could not remove the photo. Try again.' })
    } finally { setBusy(false) }
  }

  return (
    <div className="mt-4 rounded-2xl p-3" style={{ border: '1px dashed var(--line)' }} data-testid="kid-photo-panel">
      <p className="flex items-center gap-2 text-sm font-black"><Camera className="h-4 w-4" aria-hidden="true" /> Photo (optional)</p>
      {mode === 'view' && (
        <>
          <p className="mt-1 text-sm" style={muted}>
            {has
              ? <>Only you and {kid.name}&apos;s teachers can see this photo.{kid.photo?.consentAt && <> Added <DualDate stamp={localStamp(kid.photo.updatedAt || kid.photo.consentAt)} />.</>}</>
              : <>Add a photo so {kid.name}&apos;s teacher can recognise them easily. Only you and their teachers can see it. Without a photo, the avatar shows.</>}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={btn} style={{ border: '2px solid var(--line)' }} onClick={() => { setErr(null); setMode('pick') }}>
              <ImagePlus className="h-4 w-4" aria-hidden="true" /> {has ? 'Replace photo' : 'Add a photo'}
            </button>
            {has && (
              <button type="button" className={btn} style={{ border: '2px solid var(--danger)', color: 'var(--danger)' }} onClick={() => { setErr(null); setMode('confirmRemove') }}>
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Remove photo
              </button>
            )}
          </div>
        </>
      )}

      {mode === 'pick' && (
        <div className="mt-2 grid gap-3" data-testid="kid-photo-upload">
          <label className="block">
            <span className="mb-1.5 block text-sm font-bold">Choose a photo</span>
            <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.heic,.heif" onChange={pick} data-testid="kid-photo-input"
              className="block w-full text-sm file:mr-3 file:min-h-[40px] file:rounded-lg file:border-0 file:px-3 file:font-bold" />
            <span className="mt-1 block text-xs" style={muted}>JPEG, PNG, WebP or HEIC. Large photos are made smaller before upload. We crop it to a square and remove location and camera details.</span>
          </label>
          {preview && <img src={preview} alt="Preview of the chosen photo" className="h-24 w-24 rounded-full object-cover" data-testid="kid-photo-preview" />}
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 h-5 w-5 shrink-0" checked={consent} onChange={(e) => setConsent(e.target.checked)} data-testid="kid-photo-consent" />
            <span>{CONSENT_TEXT}</span>
          </label>
          {err && <p role="alert" className="text-sm font-bold" style={{ color: 'var(--danger)' }} data-testid="kid-photo-error">{err.text}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} style={{ background: 'var(--go-deep)', color: '#fff', border: '2px solid var(--go-deep)' }} disabled={busy || !file || !consent} onClick={save}>
              {busy ? 'Saving...' : 'Save photo'}
            </button>
            <button type="button" className={btn} style={{ border: '2px solid var(--line)' }} disabled={busy} onClick={reset}>Cancel</button>
          </div>
        </div>
      )}

      {mode === 'confirmRemove' && (
        <div className="mt-2 rounded-2xl p-3" style={{ border: '2px solid var(--danger)' }} data-testid="kid-photo-remove-confirm">
          <p className="text-sm font-bold">Remove {kid.name}&apos;s photo? It is deleted, and teachers will see {kid.name}&apos;s avatar instead.</p>
          {err && <p role="alert" className="mt-2 text-sm font-bold" style={{ color: 'var(--danger)' }}>{err.text}</p>}
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={btn} style={{ border: '2px solid var(--danger)', color: 'var(--danger)' }} disabled={busy} onClick={remove}>{busy ? 'Removing...' : 'Yes, remove photo'}</button>
            <button type="button" className={btn} style={{ border: '2px solid var(--line)' }} disabled={busy} onClick={reset}>Keep photo</button>
          </div>
        </div>
      )}
      {mode === 'view' && err && <p role="alert" className="mt-2 text-sm font-bold" style={{ color: 'var(--danger)' }}>{err.text}</p>}
    </div>
  )
}
