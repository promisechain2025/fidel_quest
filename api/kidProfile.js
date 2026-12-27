/* The parent-editable child profile: the ONLY personal fields a kid profile
   has. First name or nickname, an avatar id and an age band. No birthday,
   email, phone, photo, audio, location or face data - and the validators
   here are the allow-list that keeps it that way. */
import { str } from './middleware.js'

// Same ids as the app's device profiles (src/platform/profiles.js AVATARS).
export const AVATARS = Object.freeze(['anbessa', 'kokeb', 'zebra', 'jibby', 'dog', 'cat', 'bird', 'fish', 'horse', 'camel', 'cow', 'bee'])
export const AGE_BANDS = Object.freeze(['3-5', '6-7', '8-10', '11-13', '14-17'])
export const MAX_KIDS = 12

/** One name limit for a child, here and on the website form
    (website/src/parent/kidForm.js MAX_KID_NAME). 40 is the children API's
    original limit, so no existing profile is cut. Class rosters show the
    first 16 characters (classroomService.rosterName). */
export const MAX_KID_NAME = 40

export const cleanKidName = (s) => str(s, 200).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_KID_NAME)

/** Validate a create/edit body. With `partial`, only the fields present are
    checked (PATCH). Returns { value } or { error }. */
export function cleanKidProfile(body, { partial = false } = {}) {
  const b = body && typeof body === 'object' ? body : {}
  const value = {}
  if (!partial || b.name !== undefined) {
    const name = cleanKidName(b.name)
    if (!name) return { error: 'A name is required' }
    // A first name or nickname only - an email address is never a name.
    if (/@/.test(name)) return { error: 'Use a first name or nickname, not an email address' }
    value.name = name
  }
  if (b.avatar !== undefined && b.avatar !== '') {
    if (!AVATARS.includes(b.avatar)) return { error: 'Unknown avatar' }
    value.avatar = b.avatar
  } else if (b.avatar === '') value.avatar = ''
  if (b.ageBand !== undefined && b.ageBand !== '') {
    if (!AGE_BANDS.includes(b.ageBand)) return { error: 'Unknown age band' }
    value.ageBand = b.ageBand
  } else if (b.ageBand === '') value.ageBand = ''
  return { value }
}
