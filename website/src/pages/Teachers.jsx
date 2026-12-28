/* ============================================================================
   /teachers - everything a church-school or parish teacher needs to run an
   online Ge'ez / Tigrinya / Amharic class with eGeez.
   ----------------------------------------------------------------------------
   Only REAL app features are described as available (src/components/
   TeacherMode.jsx, TvClass.jsx, ClassUnlockCard.jsx, platform/classroom.js,
   platform/classUnlock.js, platform/practiceReport.js). Anything not built
   yet is under "Coming next" and labelled as a plan. There are no class or
   parish prices here until the owner sets them. The web dashboard (/classes)
   is described only on a build that has the API.
   ========================================================================== */
import { useState } from 'react'
import { CheckCircle2, Church, Users, BookOpen, Home as HomeIcon, Globe, Printer } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Section, Card, CtaButton, Faq, Field, inputCls, inputStyle, LetterTile, useAccounts } from '../components.jsx'
import { ErrorNote, Mixed } from '../ui.jsx'
import { submitForm } from '../api.js'
import { t } from '../i18n.js'
import Seo from '../Seo.jsx'
import { API_URL, APP_URL, CONTACT_EMAIL } from '../config.js'
import { WEEKS, LESSON_PLAN, WEB_STEPS } from '../teacherCurriculum.js'

const WHO = [
  [Church, 'Parishes', 'One class code for the whole Sunday school, so every family starts on the same week.'],
  [BookOpen, 'Deacon training', 'Fidel to fluent Ge’ez reading, with ጸሎት and ውዳሴ ማርያም read with the traditional marks.'],
  [Users, 'Sunday schools', 'A ready term plan: two letter families a week, a TV lesson and one homework link per week.'],
  [Globe, 'Online diaspora classes', 'Teach students in many cities over Zoom or Google Meet. Everything they need opens in a browser.'],
  [HomeIcon, 'Homeschool families', 'A parent can run the same plan at the kitchen table with one or several children.'],
]

/* Teacher Mode in the app: no account, everything travels in links. */
const STEPS = [
  ['Open Teacher Mode', 'Open easygeez.com/app (or the eGeez app) on your phone, tablet or computer. Open the Backpack, tap Teacher, and answer the grown-up check.'],
  ['Create your class', 'Type your name and a class code you choose, e.g. STMARY1. The class lives on your device - no account and no server needed.'],
  ['Pick your pace', 'Choose letter families per week (2 matches the plan below). The term plan lays out every week with due dates.'],
  ['Unlock the app for your class', 'In “Unlock the web app for this class”, choose 30, 90 or 180 days and make the class unlock code. It rides inside your invite link.'],
  ['Invite students', 'Share the class link in your WhatsApp or Telegram group, or show the QR code on screen. Students tap Join and get the full web app on that browser until the code expires.'],
  ['Teach live', 'Share your screen with the TV lesson board: Chant mode with “Say after me”, then Quiz mode where students answer by number.'],
  ['Send homework', 'Tap “Send homework” on the week’s row. Every student gets the same questions from one link, so results are comparable.'],
  ['See progress', 'When a student finishes, they send back a result link. Open it on your device: the roster fills in, the week shows “5 of 7 turned in”, and missed letters add up in “Class trouble letters”.'],
]

const FEATURES = [
  ['Teach', [
    'TV lesson board: chant with “Say after me”, and a number quiz, by keyboard or remote',
    'Tigrinya and Amharic letters, and the prayer book with reading marks',
    'A class unlock code opens the full web app for your students',
  ]],
  ['Set homework', [
    'A term plan with weekly due dates, at your pace',
    'Weekly homework links, plus extra homework on any letters',
    'Invite families by link, class code or QR code',
  ]],
  ['Follow progress', [
    ...(API_URL ? ['Teacher dashboard on the web, with a live roster'] : []),
    'Who turned homework in, what is missing, and which letters the class misses',
    'Practice reports that parents can send you for the last 7 days',
  ]],
]

const COMING = [
  ...(API_URL ? [] : ['Teacher dashboard on the web with a live class roster (no result links needed)']),
  'Homework on words, reading and prayer pages - today homework covers letters',
  'Live reading checks: a student reads a prayer line and the teacher listens and marks it',
  'Class-wide prayer book screen in the TV board with marks',
  'Parish license billing and bulk codes for the phone apps',
]

const FAQ = [
  ['Do students need to buy the app?', API_URL
    ? 'Not to join. In a browser, a child gets 3 free sessions; after that the family gets the app on a phone, or you open the full web app for the whole class with a class unlock code. You make that code in Teacher Mode in the app (Backpack, then Teacher) and send it to your group with the invite link.'
    : 'For your class, no: the class unlock code opens the full web app (easygeez.com/app) on each student’s browser until it expires. Families who want it on their phone offline can get it from the App Store or Google Play.', 'buy'],
  ['Does it work for Tigrinya and Amharic?', 'Yes. Teacher Mode, the TV board, homework and the term plan run in both learning packs. The prayer book is Ge’ez; when learning in Tigrinya the marks use the Tigrinya names ተለዓሊ and ተዋሓጢ.'],
  ['Do I need an account?', API_URL
    ? 'Not for Teacher Mode in the app: that class lives on your device and travels in links. The teacher dashboard on the web needs a teacher account, because it keeps your live roster online.'
    : 'No. Your class lives on your device and travels in links.'],
  ['What about children’s privacy?', API_URL
    ? 'The app has no ads and no chat. With the online dashboard, a family that joins shares the nickname they typed, practice minutes and homework results with you, and can leave at any time. With Teacher Mode, results reach you only as links a family chooses to send.'
    : 'The app has no ads and no chat. Results come back only as links a family chooses to send you, with the first name they typed. Nothing is uploaded unless a family shares it.'],
  ['Can I use it on Zoom or Google Meet?', 'Yes - open the TV lesson board or the prayer book and share your screen. Students follow along and answer out loud or in chat.'],
  ['How long does a class unlock code last?', 'Up to 180 days, then make a new one. If a code leaks, “Make a new code” replaces it in your invite link.'],
]

/* The server keeps a name, an email and one message, so the rest goes in it. */
const requestText = (f) => ['Class help request from the teachers page', ['Parish / school', f.parish], ['City', f.city], ['Language', f.language], ['Students', f.students], ['Message', f.message]]
  .map((x) => (Array.isArray(x) ? x[1] && x.join(': ') : x)).filter(Boolean).join('\n')

function RequestForm() {
  const [form, setForm] = useState({ name: '', email: '', parish: '', city: '', language: 'Ge’ez + Tigrinya', students: '', message: '' })
  const [state, setState] = useState('idle')
  const [err, setErr] = useState('')
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const submit = async (e) => {
    e.preventDefault()
    setState('busy'); setErr('')
    try {
      const r = await submitForm('/api/contact', { name: form.name, email: form.email, message: requestText(form) }, 'Class code request - eGeez teachers')
      setState(r.mailto ? 'mailto' : 'done')
    } catch (x) { setErr(x.message); setState('idle') }
  }
  if (state === 'done' || state === 'mailto') {
    return (
      <Card className="text-center">
        <CheckCircle2 className="mx-auto h-10 w-10" style={{ color: 'var(--go-ink)' }} aria-hidden="true" />
        <p role="status" className="mt-2 font-black">{state === 'mailto' ? t('tcSent', 'Thank you! Your email app should have opened - send that message and we will reply within a few days.') : t('tcSent2', 'Thank you! We have your message and will reply by email.')}</p>
      </Card>
    )
  }
  return (
    <Card>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label={t('tcName', 'Your name')}><input required autoComplete="name" className={inputCls} style={inputStyle} value={form.name} onChange={set('name')} /></Field>
        <Field label={t('tcEmail', 'Email')}><input required autoComplete="email" type="email" className={inputCls} style={inputStyle} value={form.email} onChange={set('email')} /></Field>
        <details className="faq sm:col-span-2"><summary>{t('tcMore', 'Add details about your class (optional)')}</summary><div className="faq-a grid gap-4 sm:grid-cols-2">
        <Field label={t('tcParish', 'Parish / school')}><input autoComplete="organization" className={inputCls} style={inputStyle} value={form.parish} onChange={set('parish')} /></Field>
        <Field label={t('tcCity', 'City and country')}><input className={inputCls} style={inputStyle} value={form.city} onChange={set('city')} /></Field>
        <Field label={t('tcLang', 'Class language')}>
          <select className={inputCls} style={inputStyle} value={form.language} onChange={set('language')}>
            {['Ge’ez + Tigrinya', 'Ge’ez + Amharic', 'Ge’ez only (prayers)'].map((x) => <option key={x}>{x}</option>)}
          </select>
        </Field>
        <Field label={t('tcStudents', 'About how many students?')}><input inputMode="numeric" className={inputCls} style={inputStyle} value={form.students} onChange={set('students')} /></Field>
        </div></details>
        <div className="sm:col-span-2"><Field label={t('tcMsg', 'Anything we should know?')}><textarea rows={3} className={inputCls} style={inputStyle} value={form.message} onChange={set('message')} /></Field></div>
        {err && <div className="sm:col-span-2"><ErrorNote>{err} You can also write to {CONTACT_EMAIL}.</ErrorNote></div>}
        <div className="sm:col-span-2"><CtaButton type="submit" tone="green" disabled={state === 'busy'}>{t('tcSubmit2', 'Send')}</CtaButton></div>
      </form>
      {!API_URL && <p className="mt-3 note" style={{ color: 'var(--muted)' }}>{t('tcMailNote', 'Opens your email app with the details filled in, addressed to')} {CONTACT_EMAIL}.</p>}
    </Card>
  )
}

function StepList({ steps }) {
  return (
    <ol className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
      {steps.map(([h, b], i) => (
        <li key={h} className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-base font-black" style={{ background: 'var(--tile)', color: 'var(--glyph)', border: '2px solid var(--tile-deep)', boxShadow: '0 3px 0 var(--tile-deep)' }}>{i + 1}</span>
          <div className="min-w-0 [overflow-wrap:anywhere]"><h3 className="font-black" style={{ color: 'var(--ink)' }}>{h}</h3><p className="mt-0.5 leading-relaxed" style={{ color: 'var(--muted)' }}>{b}</p></div>
        </li>
      ))}
    </ol>
  )
}

export default function Teachers() {
  const mine = useAccounts().find((x) => x.mine && x.to === '/classes')
  return (
    <>
      <Seo title="Teach Ge’ez, Tigrinya or Amharic online - eGeez for teachers" description="Run an online fidel and prayer class for your parish or Sunday school: class codes, homework links, a weekly lesson plan and a printable guide." path="/teachers" />
      <div className="mx-auto max-w-4xl px-5 pt-10 sm:px-6 text-center">
        <div className="mb-5 flex justify-center gap-2" aria-hidden="true">
          {['መ', 'ም', 'ህ', 'ር'].map((ch) => <LetterTile key={ch} ch={ch} size={46} />)}
        </div>
        <p className="geez text-lg font-black" style={{ color: 'var(--accent-text)' }} lang="gez">ለመምህራን · ንመማህራን</p>
        <h1 className="display-1 mt-2" style={{ textWrap: 'balance' }}>{t('tcTitle', 'Run your fidel and prayer class online')}</h1>
        <p className="lede mx-auto mt-5 max-w-2xl" style={{ color: 'var(--muted)' }}>
          <Mixed>{t('tcLede', 'For parish, Sunday school and deacon-training teachers. Create a class, share one link, teach live on Zoom or Meet, send weekly homework and see who is keeping up - with a ready 17-week plan for the fidel, words, reading, ጸሎት and ውዳሴ ማርያም.')}</Mixed>
        </p>
        {API_URL ? (
          <div className="mt-7 grid gap-4 text-left md:grid-cols-2">
            <Card wash className="flex flex-col">
              <h2 className="display-3">{t('tcWebT', 'Online dashboard')}</h2>
              <p className="mt-1 flex-1 leading-relaxed" style={{ color: 'var(--muted)' }}>{t('tcWebB2', 'See who practiced and who turned in homework, without collecting anything by hand. Needs a teacher account.')}</p>
              {mine
                ? <CtaButton to="/classes" tone="green" className="mt-4">{t('tcWebMine', 'Go to my classes')}</CtaButton>
                : <>
                    <CtaButton to="/classes?new=1" tone="green" className="mt-4">{t('tcWebNew', 'Create a teacher account')}</CtaButton>
                    <Link to="/classes" className="mt-1 inline-flex min-h-[44px] items-center self-center text-sm font-bold underline underline-offset-4">{t('tcWebIn', 'I have an account: sign in')}</Link>
                  </>}
            </Card>
            <Card className="flex flex-col">
              <h2 className="display-3">{t('tcAppT', 'Teacher Mode in the app')}</h2>
              <p className="mt-1 flex-1 leading-relaxed" style={{ color: 'var(--muted)' }}>{t('tcAppB2', 'Choose this if you do not want an account. The class travels in links, and families send you their results. In the app, open the Backpack and tap Teacher.')}</p>
              <CtaButton href={APP_URL} className="mt-4">{t('tcAppCta', 'Open the app')}</CtaButton>
            </Card>
          </div>
        ) : (
          <>
            <div className="mt-7 flex flex-col items-stretch justify-center gap-3 sm:flex-row">
              <CtaButton href={APP_URL} tone="green">{t('tcAppCta', 'Open the app')}</CtaButton>
              <CtaButton href="#request">{t('tcReq2', 'Ask for help')}</CtaButton>
            </div>
            <p className="mt-3 text-sm" style={{ color: 'var(--muted)' }}>{t('tcAppHint', 'In the app: Backpack, then Teacher.')}</p>
          </>
        )}
        {API_URL && (
          <figure className="m-0 mt-8">
            <div className="overflow-hidden rounded-3xl" style={{ border: '2px solid var(--btn-edge)', boxShadow: '0 24px 50px -28px rgba(0,0,0,.6)' }}>
              {['light', 'dark'].map((x) => (
                <div key={x} className={`on-${x}`}>
                  <picture>
                    <source media="(max-width: 640px)" srcSet={`/shots/dash-${x}-phone.webp`} width={780} height={900} />
                    <img src={`/shots/dash-${x}.webp`} width={1600} height={900} loading="lazy" decoding="async" className="block h-auto w-full" alt={t('tcShotAlt', 'The teacher dashboard: a class roster with minutes practiced, accuracy and homework for each student')} />
                  </picture>
                </div>
              ))}
            </div>
            <figcaption className="note mt-2" style={{ color: 'var(--muted)' }}>{t('tcShotCap', 'The class page, shown with demo students.')}</figcaption>
          </figure>
        )}
        <nav className="mt-5 flex flex-wrap justify-center gap-x-5 text-sm font-bold" aria-label="On this page">
          {[['#how', 'How it works'], ['#plan', '17-week plan'], ['#features', 'What you get'], ['#faq', 'Questions'], ['#request', 'Ask for help']].map(([to, label]) => (
            <Link key={to} to={to} className="inline-flex min-h-[44px] items-center underline underline-offset-4">{label}</Link>
          ))}
        </nav>
      </div>

      <div id="how" />
      <Section mark="ተ" eyebrow={t('tcHowE', 'How it works · እንዴት')} title={t('tcHowT', 'A running class in 15 minutes')}>
        {API_URL ? (
          <>
            <Card><StepList steps={WEB_STEPS} /></Card>
            <details className="faq mt-3">
              <summary>{t('tcHowApp', 'No account? The steps for Teacher Mode in the app')}</summary>
              <div className="faq-a"><StepList steps={STEPS} /></div>
            </details>
          </>
        ) : <Card><StepList steps={STEPS} /></Card>}
      </Section>

      <div id="plan" />
      <Section mark="ቀ" eyebrow={t('tcPlanE', 'Curriculum · ትምህርት')} title={t('tcPlanT', 'A ready 17-week plan')}>
        <p className="mb-4 leading-relaxed" style={{ color: 'var(--muted)' }}>
          <Mixed>{t('tcPlanB2', 'Two letter families a week, with words, reading and prayers alongside: first by ear, then reading ውዳሴ ማርያም with the reading marks.')}</Mixed>
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <h3 className="font-black">{t('tcWeek1', 'Example: week 1')}</h3>
            <p className="geez mt-1 text-lg" style={{ color: 'var(--accent-text)' }} lang="am">{WEEKS[0].rows}</p>
            <dl className="mt-2 space-y-1.5 text-sm" style={{ color: 'var(--muted)' }}>
              {WEEKS[0].words && <div><dt className="inline font-bold" style={{ color: 'var(--ink)' }}>Words: </dt><dd className="inline geez" lang="am">{WEEKS[0].words}</dd></div>}
              <div><dt className="inline font-bold" style={{ color: 'var(--ink)' }}>Reading: </dt><dd className="inline"><Mixed>{WEEKS[0].reading}</Mixed></dd></div>
              <div><dt className="inline font-bold" style={{ color: 'var(--ink)' }}><Mixed>ጸሎት: </Mixed></dt><dd className="inline"><Mixed>{WEEKS[0].prayer}</Mixed></dd></div>
            </dl>
          </Card>
          <Card>
            <h3 className="font-black">{t('tcLessonT', 'A 60-minute Zoom or Meet lesson')}</h3>
            <table className="mt-1 w-full text-left text-sm">
              <tbody>
                {LESSON_PLAN.map(([time, h]) => (
                  <tr key={h}><td className="py-1.5 pr-3 align-top font-black">{time}</td><td className="py-1.5"><Mixed>{h}</Mixed></td></tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
        <CtaButton to="/teachers/guide" className="mt-5"><Printer className="h-4 w-4" aria-hidden="true" /> {t('tcGuide3', 'See or print all 17 weeks')}</CtaButton>
      </Section>

      <div id="features" />
      <Section mark="ከ" eyebrow={t('tcFeatE', 'In the app today')} title={t('tcFeatT', 'What you get now, and what is coming')}>
        <div className="grid gap-3">
          <Card>
            <h3 className="font-black">{t('tcNow', 'Available now')}</h3>
            <div className="mt-3 grid grid-cols-1 gap-6 md:grid-cols-3">
              {FEATURES.map(([group, items]) => (
                <div key={group}>
                  <h4 className="font-black" style={{ color: 'var(--accent-text)' }}>{group}</h4>
                  <ul className="mt-2 grid gap-2.5">{items.map((f) => <li key={f} className="flex gap-2"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0" style={{ color: 'var(--go-ink)' }} aria-hidden="true" />{f}</li>)}</ul>
                </div>
              ))}
            </div>
          </Card>
          <details className="faq">
            <summary>{t('tcWhoT2', 'Who teaches with it: parishes, Sunday schools, families')}</summary>
            <div className="faq-a">
          <ul className="grid gap-x-8 gap-y-4 md:grid-cols-2">
            {WHO.map(([Icon, h, b]) => (
              <li key={h} className="flex gap-3">
                <Icon className="mt-0.5 h-6 w-6 shrink-0" style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                <div><h3 className="font-black">{t(`tcWho_${h}`, h)}</h3><p className="mt-0.5 leading-relaxed" style={{ color: 'var(--muted)' }}><Mixed>{b}</Mixed></p></div>
              </li>
            ))}
          </ul>
            </div>
          </details>
          <details className="faq">
            <summary>{t('tcNext', 'Coming next (planned, not yet in the app)')}</summary>
            <ul className="faq-a space-y-2">{COMING.map((f) => <li key={f} className="flex gap-2"><span aria-hidden="true">○</span>{f}</li>)}</ul>
          </details>
        </div>
      </Section>

      <div id="faq" />
      <Section mark="ጥ" eyebrow={t('tcFaqE', 'Questions · ጥያቄዎች')} title={t('tcFaqT', 'Teacher FAQ')}>
        <Faq items={FAQ} />
      </Section>

      <div id="request" />
      <Section mark="ደ" eyebrow={t('tcReqE2', 'We answer by email')} title={t('tcReqT2', 'Need help setting up?')}>
        <p className="mb-4 text-sm" style={{ color: 'var(--muted)' }}>{t('tcReqB2', 'You can start on your own at any time. If you are setting up a whole parish or Sunday school, tell us about it here.')}</p>
        <RequestForm />
      </Section>
    </>
  )
}
