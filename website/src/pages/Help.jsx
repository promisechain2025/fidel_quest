/* /help - one place for the questions families and teachers write in with.
   Every answer restates something already true elsewhere on the site or in
   the app. Prices come from config.js. */
import { Link } from 'react-router-dom'
import { Mail } from 'lucide-react'
import { Card, CtaButton, Faq, Section, useAccounts } from '../components.jsx'
import Seo from '../Seo.jsx'
import { t } from '../i18n.js'
import { API_URL, APP_PRICE, APP_URL, CONTACT_EMAIL, EXTRA_PROFILE_PRICE, SECOND_PROFILE_PRICE, WEB_TRIAL_SESSIONS } from '../config.js'

export default function Help() {
  const accounts = useAccounts()
  const parents = accounts.some((x) => x.to === '/parent')
  const A = ({ to, children }) => <Link to={to} className="font-bold underline">{children}</Link>
  return (
    <>
      <Seo title="Help and contact - eGeez" description="Answers for families and teachers using eGeez: buying and restoring the app, class codes, progress, privacy, and how to reach us by email." path="/help" />
      <div className="mx-auto max-w-3xl px-5 pt-10 text-center sm:px-6">
        <h1 className="display-1">{t('hpTitle', 'How can we help?')}</h1>
        <p className="lede mt-3" style={{ color: 'var(--muted)' }}>{t('hpLede', 'Tap a question, or write to us.')}</p>
      </div>

      <Section title={t('hpFam', 'For families')} mark="ቤ">
        <Faq items={[
          ['How do I get the app, and what does it cost?', <>One-time {APP_PRICE} on the App Store or Google Play, with 1 kid profile. A 2nd child is {SECOND_PROFILE_PRICE} and each child after is {EXTRA_PROFILE_PRICE}, up to 6. No subscriptions, no ads. <A to="/pricing">See pricing and the store links</A>.</>],
          ['Can we try it first?', <>Yes. Your child gets {WEB_TRIAL_SESSIONS} full sessions free in any browser, with no account and no card. <a href={APP_URL} className="font-bold underline">Start the free trial</a>.</>],
          ['I have a new phone. Do I pay again?', 'Not on the same store account. Download the app again from the App Store or Google Play, then use Restore purchases for any extra kids profiles. An iPhone and an Android phone are bought separately.'],
          ['How do I get a refund?', 'Purchases are made through Apple or Google, so ask for the refund from your App Store or Google Play account.'],
          ...(parents ? [
            ['How do I join my child’s class?', <>Ask the teacher for the class code. Sign in on the <A to="/parent">Parents page</A>, open your child, and type the code under “Join a class”. The class link appears after the teacher approves.</>],
            ['How do I connect my child’s app to the class?', <>Open your child on the <A to="/parent">Parents page</A> and tap “Make a new code”. Then in the app go to Backpack, Grown-Ups, Practice report, and type that code.</>],
          ] : []),
          ['What do you know about my child?', <>Learning progress lives on your own device. There are no ads and no chat. If you choose to join a class, the teacher sees the nickname you type and learning results. <A to="/privacy">Read the privacy page</A>.</>],
        ]} />
      </Section>

      <Section title={t('hpTeach', 'For teachers')} mark="መ">
        <Faq items={[
          ['How do I start a class?', API_URL
            ? <>Sign in or create an account on the <A to="/classes">teacher dashboard</A>, make a class, and share its invite link. Prefer no account? Use Teacher Mode in the app: Grown-ups, then Teacher.</>
            : <>Open the app, go to Grown-ups, then Teacher. Type your name and a class code you choose, then share the link. <A to="/teachers#how">See all the steps</A>.</>],
          ['Is there a lesson plan?', <>Yes, 17 weeks with letters, words, reading and prayers. <A to="/teachers/guide">See or print the guide</A>.</>],
          ['Can I teach on Zoom or Google Meet?', 'Yes. Open the TV lesson board or the prayer book and share your screen.'],
          ...(API_URL ? [['I did not get the confirmation email.', <>Check your spam folder. Then sign in on the <A to="/classes">teacher dashboard</A> and tap “Send the link again”.</>]] : []),
        ]} />
      </Section>

      <div className="mx-auto max-w-5xl px-5 sm:px-6">
        <Card wash className="text-center">
          <h2 className="display-3">{t('hpWrite', 'Still stuck? Write to us')}</h2>
          <p className="mt-1 break-all text-sm" style={{ color: 'var(--muted)' }}>{CONTACT_EMAIL}</p>
          <CtaButton href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent('Help with eGeez')}`} tone="green" className="mt-4"><Mail className="h-5 w-5" aria-hidden="true" /> {t('hpMail', 'Send an email')}</CtaButton>
        </Card>
      </div>
    </>
  )
}
