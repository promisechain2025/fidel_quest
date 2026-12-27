/* Parent account recovery and account controls (behind the classroom
   switch, like the rest of the parent area):
   - ForgotPassword: asks for a reset link by email. The answer is the same
     whether or not the address has an account.
   - ResetPassword: opened from the emailed link (/parent#reset=<token>);
     the token is single use and expires after 30 minutes.
   - AccountPanel: download a copy of the account data (JSON) and delete the
     parent account (asks for the password and a confirmation).
   - VerifyEmailNotice: shown while the parent's email is not confirmed,
     because changes to children, classes and photos need a confirmed email. */
import { useState } from 'react'
import { Download, Mail, Trash2 } from 'lucide-react'
import { API_URL } from '../config.js'
import { apiFetch } from '../auth.js'
import * as api from './parentApi.js'

const muted = { color: 'var(--muted)' }
const inputCls = 'w-full rounded-xl px-4 py-3 text-[16px]'
const inputStyle = { background: 'var(--paper)', border: '2px solid var(--line)', color: 'var(--ink)' }
const cardStyle = { background: 'var(--card)', border: '1px solid var(--line)', boxShadow: '0 10px 30px -18px rgba(0,0,0,.35)' }
const OFFLINE = 'You are offline or the server cannot be reached. Check your connection and try again.'
const msg = (err, fallback) => (api.isOffline(err) ? OFFLINE : err?.message || fallback)

function Panel({ children, ...rest }) {
  return <div className="rounded-3xl p-5 sm:p-6" style={cardStyle} {...rest}>{children}</div>
}
function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-bold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs" style={muted}>{hint}</span>}
    </label>
  )
}
function Btn({ children, tone = 'plain', className = '', ...rest }) {
  const tones = {
    go: { background: 'var(--go-deep)', color: '#fff', border: '2px solid var(--go-deep)' },
    plain: { background: 'transparent', color: 'var(--ink)', border: '2px solid var(--line)' },
    danger: { background: 'transparent', color: 'var(--danger)', border: '2px solid var(--danger)' },
  }
  return <button type="button" className={'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-black disabled:opacity-60 ' + className} style={tones[tone]} {...rest}>{children}</button>
}
function Note({ children, error = false }) {
  return <p role={error ? 'alert' : 'status'} className="rounded-2xl p-3 text-sm font-bold" style={{ border: '2px solid ' + (error ? 'var(--danger)' : 'var(--line)'), color: error ? 'var(--danger)' : 'var(--ink)' }}>{children}</p>
}

/** The reset token from the emailed link, or ''. */
export function resetTokenFromHash(hash = typeof window !== 'undefined' ? window.location.hash : '') {
  const m = /^#reset=([a-f0-9]{64})$/.exec(String(hash || ''))
  return m ? m[1] : ''
}

export function ForgotPassword({ onBack }) {
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState('')
  const [err, setErr] = useState('')
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true)
    try {
      const r = await apiFetch('/api/auth/forgot', { method: 'POST', body: { email: email.trim() } })
      setDone(r.message || 'If an account uses that email, we sent a link to reset the password. Check your inbox and spam folder.')
    } catch (x) { setErr(msg(x, 'Could not send the reset link. Try again.')) } finally { setBusy(false) }
  }
  return (
    <Panel data-testid="forgot-password">
      <h2 className="text-xl font-black">Reset your password</h2>
      <p className="mt-1 text-sm" style={muted}>Enter the email you used for your parent account. We will send a link to choose a new password.</p>
      {done ? <div className="mt-4"><Note>{done}</Note></div> : (
        <form onSubmit={submit} className="mt-4 grid gap-3">
          <Field label="Email"><input required type="email" autoComplete="email" maxLength={254} className={inputCls} style={inputStyle} value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          {err && <Note error>{err}</Note>}
          <Btn type="submit" tone="go" disabled={busy}><Mail className="h-4 w-4" aria-hidden="true" /> {busy ? 'Sending…' : 'Send reset link'}</Btn>
        </form>
      )}
      <button type="button" className="mt-4 min-h-[44px] text-sm font-bold underline" onClick={onBack}>Back to sign in</button>
    </Panel>
  )
}

export function ResetPassword({ token, onDone }) {
  const [f, setF] = useState({ password: '', confirm: '' })
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [err, setErr] = useState('')
  const submit = async (e) => {
    e.preventDefault(); setErr('')
    if (f.password.length < 8) { setErr('Use at least 8 characters.'); return }
    if (f.password !== f.confirm) { setErr('The two passwords do not match.'); return }
    setBusy(true)
    try {
      await apiFetch('/api/auth/reset', { method: 'POST', body: { token, password: f.password } })
      setDone(true)
    } catch (x) { setErr(msg(x, 'Could not reset the password. Try again.')) } finally { setBusy(false) }
  }
  return (
    <Panel data-testid="reset-password">
      <h2 className="text-xl font-black">Choose a new password</h2>
      {done ? (
        <>
          <div className="mt-4"><Note>Your password is changed. Sign in with your new password.</Note></div>
          <div className="mt-4"><Btn tone="go" onClick={onDone}>Go to sign in</Btn></div>
        </>
      ) : (
        <form onSubmit={submit} className="mt-4 grid gap-3" noValidate>
          <Field label="New password" hint="8 or more characters."><input required type="password" autoComplete="new-password" maxLength={200} className={inputCls} style={inputStyle} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
          <Field label="New password again"><input required type="password" autoComplete="new-password" maxLength={200} className={inputCls} style={inputStyle} value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} /></Field>
          {err && <Note error>{err}</Note>}
          <Btn type="submit" tone="go" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</Btn>
          <button type="button" className="min-h-[44px] text-sm font-bold underline" onClick={onDone}>Back to sign in</button>
        </form>
      )}
    </Panel>
  )
}

export function VerifyEmailNotice({ me, onRefresh }) {
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState('')
  if (!me || me.emailVerified) return null
  return (
    <div className="rounded-2xl p-4" style={{ border: '2px solid var(--line)', background: 'var(--card)' }} data-testid="verify-notice">
      <p className="text-sm font-bold">Confirm your email to add or change children, classes and photos.</p>
      <p className="mt-1 text-sm" style={muted}>We sent a link to {me.email}. Open it, then check again.</p>
      {err && <div className="mt-2"><Note error>{err}</Note></div>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Btn onClick={async () => { setErr(''); try { await apiFetch('/api/auth/resend-verification', { method: 'POST' }); setSent(true) } catch (x) { setErr(msg(x, 'Could not send the email.')) } }}>{sent ? 'Sent. Check your inbox' : 'Send the link again'}</Btn>
        <Btn onClick={onRefresh}>I confirmed it</Btn>
      </div>
    </div>
  )
}

export function AccountPanel({ onDeleted }) {
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [exported, setExported] = useState(false)

  const download = async () => {
    setErr(''); setBusy('export')
    try {
      const res = await fetch(API_URL + '/api/auth/export', { headers: { Authorization: 'Bearer ' + (localStorage.getItem('egz.site.token') || '') }, cache: 'no-store' })
      if (!res.ok) { const j = await res.json().catch(() => ({})); throw new Error(j.error || 'Could not prepare your data.') }
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url; a.download = 'egeez-account-data.json'
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setExported(true)
    } catch (x) { setErr(x instanceof TypeError ? OFFLINE : msg(x, 'Could not prepare your data.')) } finally { setBusy('') }
  }
  const remove = async (e) => {
    e.preventDefault(); setErr('')
    if (!password) { setErr('Enter your password to delete the account.'); return }
    setBusy('delete')
    try {
      await apiFetch('/api/auth/account', { method: 'DELETE', body: { password } })
      api.endSession()
      onDeleted()
    } catch (x) { setErr(msg(x, 'Could not delete the account. Try again.')); setBusy('') }
  }
  return (
    <section className="mt-2 rounded-3xl p-5" style={cardStyle} aria-labelledby="account-data-title" data-testid="account-panel">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="account-data-title" className="text-base font-black">Your account and data</h2>
        <button type="button" className="ml-auto min-h-[44px] text-sm font-bold underline" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'}</button>
      </div>
      {open && (
        <div className="mt-3 grid gap-4">
          <div>
            <p className="text-sm" style={muted}>Download a copy of your account, your children&apos;s profiles, saved progress, classes and photos as a JSON file.</p>
            <div className="mt-2"><Btn onClick={download} disabled={busy === 'export'}><Download className="h-4 w-4" aria-hidden="true" /> {busy === 'export' ? 'Preparing…' : 'Download my data'}</Btn></div>
            {exported && <p role="status" className="mt-2 text-sm font-bold" style={{ color: 'var(--go-ink)' }}>Your download has started.</p>}
          </div>
          <div className="border-t pt-4" style={{ borderColor: 'var(--line)' }}>
            <p className="text-sm" style={muted}>Deleting your account removes your children&apos;s profiles, class seats, device link codes, photos and saved progress. This cannot be undone. Lessons on a child&apos;s own device are not touched.</p>
            {!confirm ? (
              <div className="mt-2"><Btn tone="danger" onClick={() => { setErr(''); setConfirm(true) }}><Trash2 className="h-4 w-4" aria-hidden="true" /> Delete my account</Btn></div>
            ) : (
              <form onSubmit={remove} className="mt-3 grid gap-3" data-testid="delete-confirm">
                <Field label="Enter your password to confirm"><input type="password" autoComplete="current-password" className={inputCls} style={inputStyle} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
                {err && <Note error>{err}</Note>}
                <div className="flex flex-wrap gap-2">
                  <Btn type="submit" tone="danger" disabled={busy === 'delete'}>{busy === 'delete' ? 'Deleting…' : 'Yes, delete my account'}</Btn>
                  <Btn onClick={() => { setConfirm(false); setPassword(''); setErr('') }} disabled={busy === 'delete'}>Keep my account</Btn>
                </div>
              </form>
            )}
          </div>
          {err && !confirm && <Note error>{err}</Note>}
        </div>
      )}
    </section>
  )
}
