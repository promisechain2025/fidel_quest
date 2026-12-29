import { Link } from 'react-router-dom'
import Seo from '../Seo.jsx'
import { CONTACT_EMAIL, OPERATOR_NAME } from '../config.js'

/* Academy / class-sync / accounts / child-photos privacy wording.
   Not routed and not linked from the live site. Use this page when the
   Academy launches; until then the public policy is Privacy.jsx. */
const H2 = ({ children }) => <h2 className="mt-8 text-xl font-black">{children}</h2>
const P = ({ children }) => <p className="mt-2 leading-relaxed" style={{ color: 'var(--muted)' }}>{children}</p>
const LI = ({ children }) => <li className="leading-relaxed" style={{ color: 'var(--muted)' }}>{children}</li>

export default function PrivacyAcademy() {
  return (
    <div className="mx-auto max-w-2xl px-5 pb-16 pt-12 sm:px-6">
      <Seo title="Academy privacy - eGeez" description="How eGeez Academy, class sync, parent accounts and optional child photos would handle data when that service is offered." path="/privacy-academy" noindex />
      <h1 className="display-2">eGeez Academy privacy</h1>
      <p className="mt-1 text-sm font-bold" style={{ color: 'var(--muted)' }}>Last updated: December 2026</p>

      <P>
        This page is for eGeez Academy, class sync and website accounts. It
        is not the policy for the kids&apos; app. The kids&apos; app policy is on
        the main Privacy page. This Academy service is operated by {OPERATOR_NAME}.
      </P>

      <H2>Optional class connection</H2>
      <P>
        If a grown-up joins a teacher&apos;s class with a class code, or connects
        the app to eGeez Academy with a parent&apos;s one-time code, the app then
        sends that class&apos;s teacher the nickname the grown-up chose, daily
        practice counts (minutes, sessions, questions answered and correct)
        and homework results, and it checks for the child&apos;s next class time.
        A grown-up can stop this at any time in the app&apos;s grown-up area. An
        app that is not connected sends nothing.
      </P>

      <H2>The website and hub (accounts)</H2>
      <P>This section covers the website hub, used only if you create an account or submit a form:</P>
      <ul className="mt-2 list-disc space-y-1.5 pl-5">
        <LI><b>Parent account:</b> your email, a securely hashed password, the child first names you add, and the learning-progress snapshots you choose to save.</LI>
        <LI><b>Teacher account and application:</b> your name, email, the languages and subjects you teach, location, experience, and any message you write.</LI>
        <LI><b>Introductions:</b> the message and optional child first name you send a teacher. Contact details are shared with the other party only when a teacher accepts a request.</LI>
        <LI><b>Ratings and reviews</b> you submit about a teacher you are linked to.</LI>
        <LI><b>Waitlist and contact forms:</b> your email (and name/message where provided).</LI>
      </ul>

      <H2>Children&apos;s data</H2>
      <P>
        There are no child accounts. The only child information we hold is
        what a parent enters in their own dashboard: a first name or
        nickname, an optional avatar, an optional age range, and learning
        counts, all under the parent&apos;s control. If a parent joins a child to
        a class, the class teacher sees that first name or nickname and the
        child&apos;s class practice and homework results. A parent may also choose
        to add one photo of their child so the teacher can recognise them.
        The photo is optional, needs the parent&apos;s agreement, is stored
        without location or camera details, and only that parent and the
        child&apos;s class teacher can see it. It is never public and never shown
        in the kids&apos; app. A parent can remove the photo, or delete a child
        profile and all of its saved snapshots and photo, at any time from
        the parent dashboard. We do not knowingly collect personal
        information directly from children.
      </P>

      <H2>How we use it</H2>
      <P>
        To run the service: sign you in, save the profiles and progress you
        choose to keep, introduce families and teachers, and send you
        transactional email (email confirmation, password reset and
        introduction notifications). That is all. We do not use your data
        for advertising and we do not sell or rent it.
      </P>

      <H2>Who we share it with</H2>
      <P>
        Only the service providers needed to operate: our email delivery
        provider (transactional email), and Amazon Web Services in the
        United States. They process data on our behalf under their own
        terms. We share your contact details with a teacher (or a
        teacher&apos;s with you) only at the moment an introduction is
        accepted. We disclose data if required by law.
      </P>

      <H2>Storage and security</H2>
      <P>
        Passwords are stored only as salted hashes; sessions use signed
        tokens; traffic is encrypted in transit. No system is perfectly
        secure, but we keep the data we hold small on purpose.
      </P>

      <H2>Your choices and rights</H2>
      <P>
        You can view and edit your profiles in your dashboard, delete a
        child profile and its snapshots yourself, and, from the parent
        dashboard, download a copy of your account data or delete your
        account. Deleting your account removes your children&apos;s profiles,
        class seats, photos, saved progress and the activity-log entries
        about your account and children. You can also reset a forgotten
        password from the sign-in page, or request access to or deletion of
        your account and data by emailing us. Depending on where you live,
        you may have additional rights (access, correction, deletion,
        portability, objection); we honor these requests.
      </P>

      <H2>Retention</H2>
      <P>We keep account data while your account is active and delete it on request. Form submissions are kept only as long as needed to respond.</P>

      <H2>Contact</H2>
      <P>
        Questions or requests:{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className="tap-inline break-all font-bold underline" style={{ color: 'var(--accent-text)' }}>{CONTACT_EMAIL}</a>.
        {' '}See also our{' '}
        <Link to="/privacy" className="tap-inline font-bold underline" style={{ color: 'var(--accent-text)' }}>kids&apos; app Privacy Policy</Link>.
      </P>
    </div>
  )
}
