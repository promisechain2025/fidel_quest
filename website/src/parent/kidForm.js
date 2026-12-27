/* Kid profile rules for the parent pages. Mirrors api/kidProfile.js (the
   server is the authority; src/platform/websiteParent.test.js keeps the two
   lists in step). A child profile is a first name or nickname, an avatar and
   an optional age band - nothing else is collected about a child. */
export const AVATARS = Object.freeze(['anbessa', 'kokeb', 'zebra', 'jibby', 'dog', 'cat', 'bird', 'fish', 'horse', 'camel', 'cow', 'bee'])
export const AVATAR_LABELS = Object.freeze({
  anbessa: 'Anbessa the lion', kokeb: 'Kokeb the star', zebra: 'Zebra', jibby: 'Jibby the hyena', dog: 'Dog', cat: 'Cat',
  bird: 'Bird', fish: 'Fish', horse: 'Horse', camel: 'Camel', cow: 'Cow', bee: 'Bee',
})
export const AGE_BANDS = Object.freeze(['3-5', '6-7', '8-10', '11-13', '14-17'])
export const ageBandLabel = (band) => (AGE_BANDS.includes(band) ? `Ages ${band.replace('-', ' to ')}` : 'Age not given')
export const MAX_KID_NAME = 16
export const MAX_KIDS = 12

const tidy = (s) => String(s ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim()

/** -> { value: {name, avatar, ageBand} } or { error } with copy for the form. */
export function validateKid(form) {
  const name = tidy(form?.name)
  if (!name) return { error: "Type your child's first name or a nickname." }
  if (name.length > MAX_KID_NAME) return { error: `Keep the name to ${MAX_KID_NAME} characters or fewer.` }
  if (name.includes('@')) return { error: 'Use a first name or nickname, not an email address.' }
  const avatar = AVATARS.includes(form?.avatar) ? form.avatar : AVATARS[0]
  const ageBand = AGE_BANDS.includes(form?.ageBand) ? form.ageBand : ''
  return { value: { name, avatar, ageBand } }
}

/** Username rule shown on the sign-up form (api/routes/auth.js USERNAME_RE). */
export const USERNAME_RE = /^[a-z][a-z0-9_]{2,23}$/
export function validateUsername(raw) {
  const u = String(raw ?? '').trim().toLowerCase()
  if (!u) return { value: '' } // optional
  if (!USERNAME_RE.test(u)) return { error: 'A username is 3 to 24 letters, numbers or underscores, and starts with a letter.' }
  return { value: u }
}

/** The one-time device code as it is read out: 'ABCDE-FGHJK'. */
export const formatLinkCode = (code) => {
  const c = String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '')
  return c.length > 5 ? `${c.slice(0, 5)}-${c.slice(5)}` : c
}

/** Only a real https link is ever rendered as the class link. */
export function safeHttpsUrl(raw) {
  if (typeof raw !== 'string' || raw.length > 500) return ''
  try {
    const u = new URL(raw)
    return u.protocol === 'https:' && !u.username && !u.password ? u.toString() : ''
  } catch { return '' }
}
