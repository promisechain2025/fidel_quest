/* The open child, class or tab lives in the address (?child=..., ?class=...),
   so the browser's Back button and a refresh do what people expect.
   Uses the History API directly: the parent and teacher screens stay
   router-free. React Router keeps its own entry state, which is preserved. */
import { useSyncExternalStore } from 'react'

const EVENT = 'egz-view'
const subscribe = (fn) => {
  window.addEventListener('popstate', fn)
  window.addEventListener(EVENT, fn)
  return () => { window.removeEventListener('popstate', fn); window.removeEventListener(EVENT, fn) }
}
const snapshot = () => window.location.search

/** The current value of one address parameter, or ''. */
export function useUrlParam(key) {
  return new URLSearchParams(useSyncExternalStore(subscribe, snapshot, () => '')).get(key) || ''
}

/** Set (or, with '', clear) parameters. `replace` adds no Back step. */
export function setUrlParams(patch, { replace = false } = {}) {
  const q = new URLSearchParams(window.location.search)
  for (const [k, v] of Object.entries(patch)) { if (v) q.set(k, v); else q.delete(k) }
  const s = q.toString()
  const next = window.location.pathname + (s ? `?${s}` : '')
  if (next === window.location.pathname + window.location.search) return
  const st = window.history.state || {}
  if (replace) window.history.replaceState(st, '', next)
  else window.history.pushState({ ...st, idx: (st.idx || 0) + 1 }, '', next)
  window.dispatchEvent(new Event(EVENT))
}
