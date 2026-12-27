/* Teacher roster: a student's photo, when their parent added one, so the
   teacher can tell the children apart. The bytes are fetched with the
   teacher's sign-in token from the class photo route, which checks that
   this teacher owns the class. Students without a photo show their name
   only, as before. Only rendered when the roster says studentPhotos.

   The photo is 52 px round, big enough to recognise a child on a phone.
   Tapping it opens a larger view (about 240 px) in a simple dialog: the
   close button, Esc or a tap outside closes it, focus moves to the close
   button and returns to the photo afterwards. */
import { useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import { usePhotoUrl } from './KidPhoto.jsx'
import { rosterPhotoUrl } from './parentApi.js'
import { initialOf } from '../ui.jsx'

const LARGE = 240

export function RosterPhoto({ code, student, size = 52 }) {
  const url = usePhotoUrl(student?.hasPhoto ? () => rosterPhotoUrl(code, student.id) : null, [code, student?.id, student?.hasPhoto])
  const [open, setOpen] = useState(false)
  const openerRef = useRef(null)
  const closeRef = useRef(null)
  const wasOpen = useRef(false)

  useEffect(() => {
    if (open) {
      wasOpen.current = true
      closeRef.current?.focus()
      const onKey = (e) => {
        if (e.key === 'Escape') { e.preventDefault(); setOpen(false) }
        // Only the close button is focusable inside the dialog: keep focus there.
        if (e.key === 'Tab') { e.preventDefault(); closeRef.current?.focus() }
      }
      document.addEventListener('keydown', onKey)
      return () => document.removeEventListener('keydown', onKey)
    }
    if (wasOpen.current) { wasOpen.current = false; openerRef.current?.focus() }
    return undefined
  }, [open])

  if (!student?.hasPhoto || !url) {
    return <span aria-hidden="true" className="inline-flex shrink-0 items-center justify-center rounded-full font-black" style={{ width: size, height: size, fontSize: size * 0.4, background: 'var(--paper)', color: 'var(--accent-text)', border: '2px solid var(--line)' }}>{initialOf(student?.name)}</span>
  }
  const round = { width: size, height: size }
  return (
    <>
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={`See ${student.name}'s photo larger`}
        className="inline-flex shrink-0 items-center justify-center rounded-full"
        style={{ minWidth: 44, minHeight: 44 }}
      >
        <img src={url} width={size} height={size} alt={student.name} data-testid="roster-photo" className="shrink-0 rounded-full object-cover" style={{ ...round, border: '2px solid var(--line)' }} />
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(20, 16, 12, 0.6)' }}
          onClick={() => setOpen(false)}
          data-testid="roster-photo-lightbox-backdrop"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${student.name}'s photo`}
            className="relative flex flex-col items-center gap-3 rounded-3xl p-5 pt-12"
            style={{ background: 'var(--card, #fff)', border: '1px solid var(--line)', maxWidth: 'calc(100vw - 32px)' }}
            onClick={(e) => e.stopPropagation()}
            data-testid="roster-photo-lightbox"
          >
            <button
              ref={closeRef}
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close"
              className="absolute right-2 top-2 inline-flex h-11 w-11 items-center justify-center rounded-full"
              style={{ border: '1px solid var(--line)' }}
            >
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            <img src={url} width={LARGE} height={LARGE} alt={student.name} className="rounded-full object-cover" style={{ width: LARGE, height: LARGE, maxWidth: 'calc(100vw - 80px)', maxHeight: 'calc(100vw - 80px)', border: '2px solid var(--line)' }} data-testid="roster-photo-large" />
            <p className="text-lg font-black">{student.name}</p>
          </div>
        </div>
      )}
    </>
  )
}
