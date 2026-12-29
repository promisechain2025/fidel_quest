import { Link } from 'react-router-dom'
import Seo from '../Seo.jsx'
import { CONTACT_EMAIL, GOVERNING_LAW, OPERATOR_NAME } from '../config.js'

/* Plain-language terms for the eGeez kids app and this website. */
const H2 = ({ children }) => <h2 className="mt-8 text-xl font-black">{children}</h2>
const P = ({ children }) => <p className="mt-2 leading-relaxed" style={{ color: 'var(--muted)' }}>{children}</p>

export default function Terms() {
  return (
    <div className="mx-auto max-w-2xl px-5 pb-16 pt-12 sm:px-6">
      <Seo title="Terms of Service - eGeez" description="The terms for using the eGeez kids app and website, including free download, optional store purchases, and refunds." path="/terms" />
      <h1 className="display-2">Terms of Service</h1>
      <p className="mt-1 text-sm font-bold" style={{ color: 'var(--muted)' }}>Last updated: December 2026</p>

      <P>
        These terms govern your use of the eGeez kids&apos; app and this
        website. By using them you agree to these terms. If you do not agree,
        please do not use the service.
      </P>

      <H2>What eGeez is</H2>
      <P>
        eGeez is a learning app for children, with a website that explains
        the app and helps families get started. Teacher tools that stay on
        the teacher&apos;s device need no account.
      </P>

      <H2>Acceptable use</H2>
      <P>
        Do not misuse the service: no unlawful, harmful, or abusive content;
        no attempts to break, scrape, or overload the systems; no
        impersonation. We may suspend access that breaks these rules.
      </P>

      <H2>Purchases</H2>
      <P>
        eGeez is free to download from the Apple App Store or Google Play,
        and the first unit is included. The full course, Prayer Books and
        extra child profiles are optional one-time in-app purchases, sold
        only through the App Store or Google Play and restorable with
        Restore purchases. There are no ads and no subscriptions, and there
        is no checkout on this website. All purchases are governed by the
        store&apos;s terms, and refunds are requested through the store under
        its refund policy. If something is not working, contact us and we
        will help.
      </P>

      <H2>Disclaimers and liability</H2>
      <P>
        The service is provided &quot;as is,&quot; without warranties of any kind,
        including any guarantee of learning outcomes. To the fullest extent
        permitted by law, eGeez and its operator are not liable for indirect
        or consequential damages, and our total liability is limited to the
        amount you paid us in the twelve months before the claim.
      </P>

      <H2>Termination</H2>
      <P>You may stop using the app at any time by deleting it. We may suspend or end access for breach of these terms.</P>

      <H2>Governing law</H2>
      <P>These terms are governed by the laws of {GOVERNING_LAW}, and disputes will be handled in its courts, unless local law gives you other rights.</P>

      <H2>Contact</H2>
      <P>
        Operated by {OPERATOR_NAME}. Questions:{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className="tap-inline break-all font-bold underline" style={{ color: 'var(--accent-text)' }}>{CONTACT_EMAIL}</a>.
        {' '}See also our <Link to="/privacy" className="tap-inline font-bold underline" style={{ color: 'var(--accent-text)' }}>Privacy Policy</Link>.
      </P>
    </div>
  )
}
