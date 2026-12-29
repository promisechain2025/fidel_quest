/* /help - one place for the questions families and teachers write in with.
   Every answer restates something already true elsewhere on the site or in
   the app. Prices come from config.js. */
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Mail, MessageCircle } from 'lucide-react'
import { Card, CtaButton, Faq, Field, Section, inputCls, inputStyle, useAccounts } from '../components.jsx'
import { btnCls, CopyBtn, ErrorNote, OkNote } from '../ui.jsx'
import { submitForm } from '../api.js'
import Seo from '../Seo.jsx'
import { t } from '../i18n.js'
import { API_URL, APP_URL, CONTACT_EMAIL, EXTRA_PROFILE_PRICE, NEW_PRICES, SECOND_PROFILE_PRICE, TELEGRAM_GROUP_URL, WEB_TRIAL_SESSIONS } from '../config.js'

/* Writes to the same inbox as the email address. Only on a build with the API;
   without it the page offers the address itself. */
function WriteToUs() {
  const [f, setF] = useState({ name: '', email: '', message: '' })
  const [state, setState] = useState('idle')
  const [err, setErr] = useState('')
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault(); setState('busy'); setErr('')
    try { await submitForm('/api/contact', f, 'Help with eGeez'); setState('done') } catch (x) { setErr(x.message); setState('idle') }
  }
  if (state === 'done') return <div className="mt-4"><OkNote>Thank you. We have your message and will reply by email.</OkNote></div>
  return (
    <form onSubmit={submit} className="mt-4 grid gap-4 text-left sm:grid-cols-2">
      <Field label="Your name"><input required maxLength={120} autoComplete="name" className={inputCls} style={inputStyle} value={f.name} onChange={set('name')} /></Field>
      <Field label="Your email"><input required type="email" autoComplete="email" className={inputCls} style={inputStyle} value={f.email} onChange={set('email')} /></Field>
      <div className="sm:col-span-2"><Field label="Your question"><textarea required rows={3} maxLength={4000} className={inputCls} style={inputStyle} value={f.message} onChange={set('message')} /></Field></div>
      {err && <div className="sm:col-span-2"><ErrorNote>{err}</ErrorNote></div>}
      <div className="sm:col-span-2"><CtaButton type="submit" tone="green" disabled={state === 'busy'}>{state === 'busy' ? 'Sending…' : 'Send'}</CtaButton></div>
    </form>
  )
}

export default function Help() {
  const accounts = useAccounts()
  const parents = accounts.some((x) => x.to === '/parent')
  const A = ({ to, children }) => <Link to={to} className="tap-inline font-bold underline">{children}</Link>
  return (
    <>
      <Seo title="Help and contact - eGeez" description="Answers for families and teachers using eGeez: buying, restoring, progress, privacy, and how to ask us on Telegram or by email." path="/help" />
      <div className="mx-auto max-w-3xl px-5 pt-10 text-center sm:px-6">
        <h1 className="display-1">{t('hpTitle', 'How can we help?')}</h1>
        <p className="lede mt-3" style={{ color: 'var(--muted)' }}>{t('hpLede3', 'Tap a question, ask in our Telegram group, or')} <A to="#write">{t('hpLedeLink', 'write to us')}</A>.</p>
      </div>

      <Section title={t('hpFam', 'For families')} mark="ቤ">
        <Faq items={[
          ['How do I get the app, and what does it cost?', <>Free to download on the App Store or Google Play, with the first unit included. The full course is {NEW_PRICES.core}, Prayer Books are {NEW_PRICES.prayer}, or both for {NEW_PRICES.bundle}. A 2nd child is {SECOND_PROFILE_PRICE} and each child after is {EXTRA_PROFILE_PRICE}, up to 6. All optional, one-time, no subscriptions, no ads. <A to="/pricing">See pricing and the store links</A>.</>],
          ['Can we try it first?', <>Yes. Your child gets {WEB_TRIAL_SESSIONS} full sessions free in any browser, with no account and no card. <a href={APP_URL} className="tap-inline font-bold underline">Try it free</a>.</>],
          ['I have a new phone. Do I pay again?', 'Not on the same store account. Download the free app again from the App Store or Google Play, then use Restore purchases for the full course, Prayer Books and extra child profiles. An iPhone and an Android phone keep separate store purchases.'],
          ['How do I get a refund?', 'Purchases are made through Apple or Google, so ask for the refund from your App Store or Google Play account.'],
          ...(parents ? [
            ['How do I join my child’s class?', <>There are two ways. If the teacher sent an invite link, open it on your child’s device, type a nickname and tap Join; no account is needed. If you have a class code, <A to="/parent?new=1">create a parent account</A> or sign in on the <A to="/parent">parent page</A>, open your child, and type it under “Join a class”. With the code, the teacher approves your child first, and then you see class times and progress in your account.</>],
            ['How do I connect my child’s app to the class?', <>Open your child on the <A to="/parent">parent page</A> and tap “Make a code”. Then in the app go to Backpack, Parents, Practice report, and type that code.</>],
          ] : []),
          ['What do you know about my child?', <>Learning progress lives on your own device. There are no ads and no chat. The kids app does not send personal information to us. <A to="/privacy">Read the privacy page</A>.</>],
        ]} />
      </Section>

      <Section title={t('hpTeach', 'For teachers')} mark="መ">
        <Faq items={[
          ['How do I start a class?', API_URL
            ? <>Sign in or create an account on the <A to="/classes">teacher dashboard</A>, make a class, and share its invite link. Prefer no account? Use Teacher Mode in the app: Backpack, then Teacher.</>
            : <>Open the app, go to Backpack, then Teacher. Type your name and a class code you choose, then share the link. <A to="/teachers#how">See all the steps</A>.</>],
          ['Is there a lesson plan?', <>Yes, 17 weeks with letters, words, reading and prayers. <A to="/teachers/guide">See or print the guide</A>.</>],
          ['Can I teach on Zoom or Google Meet?', 'Yes. Open the TV lesson board or the prayer book and share your screen.'],
          ...(API_URL ? [['I did not get the confirmation email.', <>Check your spam folder. Then sign in on the <A to="/classes">teacher dashboard</A> and tap “Send the link again”.</>]] : []),
        ]} />
      </Section>

      <div className="mx-auto max-w-5xl px-5 sm:px-6">
        <Card wash>
          <h2 className="display-3">{t('hpAsk', 'Have a question? Ask us in our Telegram group')}</h2>
          <p className="mt-3 leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t('hpAskBody', 'Answers come from the eGeez team and the community. Open the group, post your question, and we will help. Please leave out a child’s name or other personal details.')}
          </p>
          <div className="mt-4">
            <a
              href={TELEGRAM_GROUP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={btnCls('go', 'lg')}
            >
              <MessageCircle className="h-5 w-5" aria-hidden="true" />
              {t('hpAskCta', 'Open the Telegram group')}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </Card>
      </div>

      <div className="mx-auto mt-6 max-w-5xl px-5 sm:px-6">
        <Card wash id="write">
          <h2 className="display-3">{t('hpWrite', 'Still stuck? Write to us')}</h2>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t('hpWriteAlt', 'Email is still a good way to reach us if you would rather not use Telegram.')}
          </p>
          {API_URL && <WriteToUs />}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="break-all text-sm font-bold">{API_URL && 'Or email '}{CONTACT_EMAIL}</span>
            <CopyBtn text={CONTACT_EMAIL} label="Copy address" />
            {!API_URL && <CtaButton href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Help with eGeez')}`} tone="green"><Mail className="h-5 w-5" aria-hidden="true" /> {t('hpMail', 'Send an email')}</CtaButton>}
          </div>
        </Card>
      </div>
    </>
  )
}
