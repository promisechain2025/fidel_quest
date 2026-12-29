import { Link } from 'react-router-dom'
import Seo from '../Seo.jsx'
import { CONTACT_EMAIL, OPERATOR_NAME } from '../config.js'

/* App-only privacy policy for the eGeez kids' app (phone and easygeez.com/app).
   Academy, class sync, accounts and child photos live in PrivacyAcademy.jsx,
   which is not routed until that product launches. */
const H2 = ({ children }) => <h2 className="mt-8 text-xl font-black">{children}</h2>
const P = ({ children }) => <p className="mt-2 leading-relaxed" style={{ color: 'var(--muted)' }}>{children}</p>
const LI = ({ children }) => <li className="leading-relaxed" style={{ color: 'var(--muted)' }}>{children}</li>

export default function Privacy() {
  return (
    <div className="mx-auto max-w-2xl px-5 pb-16 pt-12 sm:px-6">
      <Seo title="Privacy Policy - eGeez" description="The eGeez kids app keeps names, progress and settings on the device. No ads, no accounts, and nothing sent to us unless a grown-up uses a web code." path="/privacy" />
      <h1 className="display-2">Privacy Policy</h1>
      <p className="mt-1 text-sm font-bold" style={{ color: 'var(--muted)' }}>Last updated: December 2026</p>

      <P>
        eGeez is a learning app for children, made by {OPERATOR_NAME}. This
        policy covers the kids&apos; app on a phone or tablet and the same app
        in a browser at easygeez.com/app. We collect as little as possible,
        we never sell your data, and we run no advertising.
      </P>

      <H2>The app does not collect personal information to send to us</H2>
      <P>
        The eGeez learning game has no accounts and no ads. A child&apos;s name
        or nickname, optional age or grade, progress and settings stay on
        that device. The store apps do not send personal information to us.
        We run no analytics or third-party trackers inside the store apps.
      </P>
      <P>
        Nothing leaves the device unless a grown-up deliberately shares
        something, for example a progress report, a name card, a Family
        Voice file, or a Voice Postcard. Those cards and files go only where
        the grown-up chooses to send them, through the phone&apos;s own share
        sheet.
      </P>

      <H2>What stays on the device</H2>
      <ul className="mt-2 list-disc space-y-1.5 pl-5">
        <LI>A child&apos;s name or nickname, and optional age or grade, if a grown-up adds them.</LI>
        <LI>Learning progress, stars, streaks, closet items and app settings.</LI>
        <LI>Family Voice recordings and Voice Postcards, until a grown-up deletes them or shares them.</LI>
      </ul>
      <P>
        A grown-up can delete a child&apos;s progress in the Grown-ups area.
        Deleting the app removes what the app stored on that device.
      </P>

      <H2>Microphone: Family Voice and Voice Postcards</H2>
      <P>
        The microphone is used only for Family Voice and Voice Postcards, and
        only after a grown-up allows it behind the grown-up check. Recordings
        stay on this device unless a grown-up shares them. A grown-up can
        take back the remembered microphone approval in Grown-ups.
      </P>

      <H2>Notifications</H2>
      <P>
        A grown-up can turn on a local practice reminder. Those notifications
        are scheduled on the device. They are optional, and they do not send
        anything to us.
      </P>

      <H2>Purchases</H2>
      <P>
        eGeez is free to download, and the first unit is included. The full
        course, Prayer Books and extra child profiles are optional one-time
        in-app purchases through the Apple App Store or Google Play. There
        are no ads and no subscriptions. The store handles every payment
        under its own privacy policy. We never receive your card or payment
        details. The app keeps only a record on the device of what is
        unlocked.
      </P>

      <H2>Website code check</H2>
      <P>
        On the website app only, a grown-up can enter a representative code
        to open a package. The code and a random install ID for that browser
        go to our server on Amazon Web Services. The server keeps only a
        hashed tag of that install ID, not the raw ID. The phone and tablet
        store apps do not use this check.
      </P>

      <H2>This website</H2>
      <P>
        The public website is hosted on Amazon Web Services in the United
        States. If you write to us, we use your email only to reply.
      </P>

      <H2>Telegram group</H2>
      <P>
        Grown-ups can ask questions in our Telegram group. That group is run
        on Telegram. Anything posted there is visible to the people in the
        group and is covered by Telegram&apos;s privacy policy. The eGeez app
        itself sends nothing to Telegram. Please do not post a child&apos;s
        name, photo, or other personal details.
      </P>

      <H2>Children</H2>
      <P>
        eGeez is made for children. We do not knowingly collect personal
        information from children on our servers through the kids&apos; app.
        Grown-up areas, sharing, purchases and outside links sit behind a
        hold-and-answer check: press and hold, then answer, which a young child cannot pass.
      </P>

      <H2>Deleting data</H2>
      <P>
        Because the kids&apos; app keeps learning data on the device, you can
        delete it yourself: open Grown-ups and reset that child&apos;s progress,
        or delete the app. Recordings stay until a grown-up deletes them or
        deletes the app. If you emailed us, you can ask us to delete that
        message.
      </P>

      <H2>Changes</H2>
      <P>We will update this page and its &quot;last updated&quot; date when our practices change.</P>

      <H2>Contact</H2>
      <P>
        Questions or requests:{' '}
        <a href={`mailto:${CONTACT_EMAIL}`} className="tap-inline break-all font-bold underline" style={{ color: 'var(--accent-text)' }}>{CONTACT_EMAIL}</a>.
        {' '}This app is operated by {OPERATOR_NAME}. These practices are governed by the laws of California, as described in our{' '}
        <Link to="/terms" className="tap-inline font-bold underline" style={{ color: 'var(--accent-text)' }}>Terms of Service</Link>.
      </P>
    </div>
  )
}
