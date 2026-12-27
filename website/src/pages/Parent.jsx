/* ============================================================================
   /parent - the parent account: sign in, kid profiles, each child's details
   ----------------------------------------------------------------------------
   OFF by default. This route answers "page not found" (the same screen as
   any unknown URL) unless BOTH are true:
     - the build has VITE_API_URL, and
     - the server says classroom.enabled.
   With no API in the build nothing is fetched at all, so the public site is
   unchanged. The page is never indexed and is not in the sitemap.

   The screens live in ../parent/ParentArea.jsx.
   ========================================================================== */
import { useCallback, useEffect, useState } from 'react'
import Seo from '../Seo.jsx'
import { API_URL } from '../config.js'
import { signedIn, signOut } from '../auth.js'
import { classroomEnabled } from '../parent/parentApi.js'
import ParentDashboard, { ParentSignIn } from '../parent/ParentArea.jsx'
import { ResetPassword, resetTokenFromHash } from '../parent/ParentAccount.jsx'

export default function Parent({ fallback = null }) {
  // null = still asking the server; true / false = decided.
  const [on, setOn] = useState(API_URL ? null : false)
  const [authed, setAuthed] = useState(signedIn)
  // The emailed reset link opens /parent#reset=<token>.
  const [resetToken, setResetToken] = useState(resetTokenFromHash)
  useEffect(() => {
    if (!API_URL) return undefined
    let alive = true
    classroomEnabled().then((v) => { if (alive) setOn(v) })
    return () => { alive = false }
  }, [])
  const signedOut = useCallback(() => setAuthed(false), [])

  if (on === false) return fallback
  if (on === null) return <div className="py-24" role="status" aria-label="Loading" />
  return (
    <div className="mx-auto max-w-2xl px-4 pb-10 pt-8 sm:px-6">
      <Seo title="Parent account - eGeez" description="Sign in to your eGeez parent account to manage your children's profiles and see their classes and progress." path="/parent" noindex />
      <h1 className="display-2">{authed ? 'Your children' : 'Parent account'}</h1>
      <p className="lede mt-2" style={{ color: 'var(--muted)' }}>
        {authed ? 'Profiles, progress and classes for each child.' : 'Manage your children\'s profiles and see their classes and progress.'}
      </p>
      <div className="mt-6">
        {resetToken ? (
          <ResetPassword token={resetToken} onDone={() => { window.history.replaceState(null, '', window.location.pathname); signOut(); setResetToken(''); setAuthed(false) }} />
        ) : authed ? <ParentDashboard onSignedOut={signedOut} /> : <ParentSignIn onDone={() => setAuthed(true)} />}
      </div>
    </div>
  )
}
