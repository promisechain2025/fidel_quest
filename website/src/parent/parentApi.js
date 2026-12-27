/* Parent-area API client. Thin wrappers over the site's existing apiFetch
   (auth.js: bearer token in egz.site.token, UNREACHABLE on transport
   failure, 401 clears the token).

   Sign-in shape, kept deliberately narrow so passkey / face sign-in can be
   added later without touching the screens: every sign-in method ends in
   startSession(token). Password sign-in is the only method built today; a
   passkey method would call the same function with the token its own
   endpoint returns. */
import { API_URL } from '../config.js'
import { apiFetch, setToken, signOut } from '../auth.js'
import { UNREACHABLE } from '../api.js'

export const startSession = (token) => { if (token) setToken(token) }
export const endSession = () => signOut()

/** Username or email, plus password. */
export async function signInWithPassword(login, password) {
  const id = String(login || '').trim()
  // The server reads `login` as an email when it has an @, else a username.
  const { token } = await apiFetch('/api/auth/login', { method: 'POST', body: { login: id, password } })
  startSession(token)
}

export async function createParentAccount({ name, email, username, password }) {
  const body = { name, email, password, role: 'parent', ...(username ? { username } : {}) }
  const { token } = await apiFetch('/api/auth/register', { method: 'POST', body })
  startSession(token)
}

export const fetchMe = async () => (await apiFetch('/api/auth/me')).user
export const listKids = async () => (await apiFetch('/api/classroom/parents/kids')).kids
export const getKid = (id) => apiFetch(`/api/classroom/parents/kids/${encodeURIComponent(id)}`)
export const createKid = (profile) => apiFetch('/api/children', { method: 'POST', body: profile })
export const updateKid = (id, patch) => apiFetch(`/api/children/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch })
export const removeKid = (id) => apiFetch(`/api/children/${encodeURIComponent(id)}`, { method: 'DELETE' })
export const enrolKid = (id, code) => apiFetch(`/api/classroom/parents/kids/${encodeURIComponent(id)}/classes`, { method: 'POST', body: { code } })
export const newLinkCode = (id, code) => apiFetch(`/api/classroom/parents/kids/${encodeURIComponent(id)}/classes/${encodeURIComponent(code)}/link-code`, { method: 'POST' })
export const leaveClass = (id, code) => apiFetch(`/api/classroom/parents/kids/${encodeURIComponent(id)}/classes/${encodeURIComponent(code)}`, { method: 'DELETE' })

/** Offline / unreachable, as opposed to an answer from the server. */
export const isOffline = (err) => err?.message === UNREACHABLE
export const isSignedOut = (err) => err?.status === 401

/* The classroom switch. With no API in the build this resolves false and
   makes NO request, so the public site is unchanged. One request per page
   load otherwise; a failure reads as "off" (fail closed). */
let flag = null
export function classroomEnabled() {
  if (!API_URL) return Promise.resolve(false)
  if (!flag) {
    flag = fetch(`${API_URL}/api/classroom/config`)
      .then((r) => (r.ok ? r.json() : null))
      .then((b) => b?.classroomEnabled === true)
      .catch(() => false)
  }
  return flag
}
export const _resetClassroomFlag = () => { flag = null }
