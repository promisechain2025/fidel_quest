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
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Seo from '../Seo.jsx'
import { API_URL } from '../config.js'
import { sessionRole, signedIn, signOut } from '../auth.js'
import { CtaButton } from '../components.jsx'
import { Card, Loading } from '../ui.jsx'
import { useUrlParam } from '../urlView.js'
import RoleSwitch from '../parent/RoleSwitch.jsx'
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
  const navigate = useNavigate()
  const child = useUrlParam('child')
  const adding = useUrlParam('view') === 'add'
  // After signing in, or coming back to the list, start at the page title.
  const h1 = useRef(null)
  const view = !authed ? 'signin' : child || (adding ? 'add' : 'list')
  const lastView = useRef(view)
  useEffect(() => {
    if (view === 'list' && lastView.current !== 'list') h1.current?.focus({ preventScroll: true })
    lastView.current = view
  }, [view])
  // A teacher who signs in here goes straight to their classes.
  const signedInNow = () => { if (sessionRole() === 'teacher') navigate('/classes', { replace: true }); else setAuthed(true) }

  if (on === false) return fallback
  if (on === null) return <div className="min-h-dvh pt-10"><Loading>Loading…</Loading></div>
  return (
    <div className={`mx-auto px-5 pb-10 pt-6 sm:px-6 ${authed ? 'max-w-4xl' : 'max-w-[31rem]'}`}>
      <Seo title={`${authed && child ? 'Child details' : 'Parent account'} - eGeez`} description="Sign in to your eGeez parent account to manage your children's profiles and see their classes and progress." path="/parent" noindex />
      <h1 ref={h1} tabIndex={-1} className={authed && child ? 'sr-only' : 'view-heading display-2'}>{authed && sessionRole() !== 'teacher' ? 'Your children' : 'Parent account'}</h1>
      {!authed && <p className="mt-2" style={{ color: 'var(--muted)' }}>See your children&apos;s classes, homework and progress.</p>}
      {!authed && !resetToken && <RoleSwitch active="parent" />}
      <div className={authed && child ? '' : 'mt-4'}>
        {resetToken ? (
          <ResetPassword token={resetToken} onDone={() => { window.history.replaceState(null, '', window.location.pathname); signOut(); setResetToken(''); setAuthed(false) }} />
        ) : authed && sessionRole() === 'teacher' ? (
          <Card>
            <p className="font-bold">You are signed in with a teacher account.</p>
            <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>Your classes are on the teacher dashboard. To see your own children here, sign out and create a parent account. It needs a different email address from this one.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <CtaButton to="/classes" tone="green">Go to my classes</CtaButton>
              <CtaButton onClick={() => { signOut(); setAuthed(false) }}>Sign out</CtaButton>
            </div>
          </Card>
        ) : authed ? <ParentDashboard onSignedOut={signedOut} /> : <ParentSignIn onDone={signedInNow} />}
      </div>
    </div>
  )
}
