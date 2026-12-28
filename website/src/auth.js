/* Parent-account session for the website (hub API JWT). Token lives in
   localStorage egz.site.token; helpers wrap fetch with the bearer header. */
import { API_URL } from './config.js'
import { UNREACHABLE } from './api.js'

const KEY = 'egz.site.token'
const CHANGED = 'egz-session'

export function getToken() {
  try { return localStorage.getItem(KEY) || '' } catch { return '' }
}
export function setToken(tok) {
  try { tok ? localStorage.setItem(KEY, tok) : localStorage.removeItem(KEY) } catch { /* private mode */ }
  window.dispatchEvent(new Event(CHANGED))
}
export const signedIn = () => !!getToken()

/** Runs fn on every sign in / sign out. Returns the unsubscribe. */
export function onSessionChange(fn) {
  window.addEventListener(CHANGED, fn)
  return () => window.removeEventListener(CHANGED, fn)
}

/** 'parent' | 'teacher' | '' read from the token, only to label the menu.
    It grants nothing: the server checks the signed token on every request. */
export function sessionRole() {
  try {
    const body = getToken().split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const { role } = JSON.parse(atob(body))
    return role === 'parent' || role === 'teacher' ? role : ''
  } catch { return '' }
}

export async function apiFetch(path, { method = 'GET', body } = {}) {
  let res
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new Error(UNREACHABLE)
  }
  const json = await res.json().catch(() => ({}))
  // Only 401 means "your token is bad, sign in again". A 403 is a valid
  // session doing something not permitted (e.g. "link a teacher first") and
  // must NOT wipe the login.
  if (res.status === 401) setToken('')
  if (!res.ok) {
    const err = new Error(json.error || `Request failed (${res.status})`)
    err.status = res.status
    err.code = json.code || ''
    throw err
  }
  return json
}

export async function login(email, password) {
  const { token } = await apiFetch('/api/auth/login', { method: 'POST', body: { email, password } })
  setToken(token)
}
export async function register(name, email, password, role = 'parent') {
  const { token } = await apiFetch('/api/auth/register', { method: 'POST', body: { name, email, password, role } })
  setToken(token)
}
export const signOut = () => setToken('')
