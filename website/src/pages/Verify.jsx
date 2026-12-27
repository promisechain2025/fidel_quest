import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { Card, CtaButton, Picture, Reveal, useAccounts } from '../components.jsx'
import { API_URL } from '../config.js'
import { t } from '../i18n.js'
import Seo from '../Seo.jsx'

/* Consumes the email-verification token from the link we send on register
   (/verify?token=...). The token is single-use; the API marks the account
   verified. No auth needed - the token itself is the proof. */
export default function Verify() {
  const accounts = useAccounts()
  const [state, setState] = useState({ status: 'working', error: '' })

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('token') || ''
    if (!token) { setState({ status: 'error', error: t('vrNoToken', 'This link is missing its verification code.') }); return }
    if (!API_URL) { setState({ status: 'error', error: t('vrNoApi', 'Verification is not available yet.') }); return }
    fetch(`${API_URL}/api/auth/verify`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }),
    })
      .then((r) => r.json().catch(() => ({})).then((j) => ({ ok: r.ok, j })))
      .then(({ ok, j }) => setState(ok
        ? { status: 'done', error: '' }
        : { status: 'error', error: j.error || t('vrFailed', 'This verification link is invalid or already used.') }))
      .catch(() => setState({ status: 'error', error: t('vrNetwork', 'Could not reach the server. Try again in a moment.') }))
  }, [])

  // Only the places this visitor can really use (components.jsx).
  const ACCOUNTS = accounts.map(({ to, label }, i) => <CtaButton key={to} to={to} tone={i === 0 ? 'green' : 'ghost'}>{label}</CtaButton>)

  return (
    <div className="mx-auto max-w-xl px-5 pb-10 pt-16 text-center sm:px-6">
      <Seo title="Confirm your email - eGeez" description="Confirm your eGeez account email." path="/verify" />
      <Reveal>
        {state.status === 'working' && (
          <p className="lede" style={{ color: 'var(--muted)' }}>{t('vrWorking', 'Confirming your email…')}</p>
        )}
        {state.status === 'done' && (
          <Card className="text-center">
            <CheckCircle2 className="mx-auto h-12 w-12" style={{ color: 'var(--go-ink)' }} aria-hidden="true" />
            <h1 className="display-2 mt-3">{t('vrDoneT', 'Email confirmed')}</h1>
            <p className="mt-2 text-sm" style={{ color: 'var(--muted)' }}>
              {t('vrDoneB2', 'You are ready to go. Continue to your account.')}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              {ACCOUNTS}
            </div>
          </Card>
        )}
        {state.status === 'error' && (
          <Card className="text-center">
            <Picture src="/art/anbessa-happy.png" width={110} height={110} alt="" aria-hidden="true" className="mx-auto" />
            <h1 className="display-2 mt-3">{t('vrErrT', 'We could not confirm this link')}</h1>
            <p className="mt-2 text-sm font-bold" role="alert" style={{ color: 'var(--danger)' }}>{state.error}</p>
            <p className="mt-3 text-sm" style={{ color: 'var(--muted)' }}>
              {t('vrErrB2', 'Sign in and tap "Send the link again" to get a fresh link.')}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">{ACCOUNTS}</div>
            <p className="mt-3 text-sm"><Link to="/" className="inline-flex min-h-[44px] items-center underline" style={{ color: 'var(--muted)' }}>{t('vrHome', 'Back to home')}</Link></p>
          </Card>
        )}
      </Reveal>
    </div>
  )
}
