/* /teachers/guide - the printable teacher guide (Print -> Save as PDF). */
import { Printer } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CtaButton, LetterTile } from '../components.jsx'
import { Mixed } from '../ui.jsx'
import Seo from '../Seo.jsx'
import { API_URL, APP_URL, CONTACT_EMAIL } from '../config.js'
import { WEEKS, LESSON_PLAN, MARKS, WEB_STEPS } from '../teacherCurriculum.js'

export default function TeacherGuide() {
  return (
    <div className="teacher-guide mx-auto max-w-3xl px-6 pt-10">
      <Seo title="Printable teacher guide - eGeez" description="A printable week-by-week guide for teaching the fidel, words, reading and ጸሎት with reading marks in live video lessons, using eGeez class tools." path="/teachers/guide" />
      <style>{`@media print { header, footer, .no-print { display: none !important } .teacher-guide { max-width: none; padding: 0 } .tg-week { break-inside: avoid } body { background: #fff !important } .teacher-guide, .teacher-guide * { color: #000 !important } .tg-week { background: #fff !important; border-color: #999 !important } }`}</style>
      <div className="no-print mb-6 flex flex-wrap gap-3">
        <CtaButton onClick={() => window.print()} tone="green"><Printer className="h-4 w-4" aria-hidden="true" /> Print / Save as PDF</CtaButton>
        <CtaButton to="/teachers" tone="ghost">Back to the teachers page</CtaButton>
      </div>
      <h1 className="display-2">eGeez Teacher Guide <span className="geez" lang="gez">· መምህር</span></h1>
      <p className="mt-2 break-words text-sm"><Mixed lang="gez">Fidel, words, reading, ጸሎት ዘዘወትር and ውዳሴ ማርያም in 17 weeks.</Mixed> App: {APP_URL.replace('https://', '')} · Help: {CONTACT_EMAIL}</p>

      <h2 className="mt-8 text-xl font-black">Before the first class</h2>
      {API_URL && (
        <>
          <h3 className="mt-2 font-black">With the online dashboard (easygeez.com/classes)</h3>
          <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
            {WEB_STEPS.map(([h, b]) => <li key={h}><b>{h}.</b> {b}</li>)}
          </ol>
          <h3 className="mt-4 font-black">Or without an account, in Teacher Mode</h3>
        </>
      )}
      <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
        <li>Open {APP_URL.replace('https://', '')} → Backpack → Teacher. Create the class (your name + a class code).</li>
        <li>Set the pace to 2 letter families a week.</li>
        <li>Make the class unlock code (90 or 180 days) so students get the full web app.</li>
        <li>Post the class link or QR code in your family group. Ask each family to tap Join and type the child’s first name.</li>
        <li>Test screen sharing in Zoom or Meet with the TV lesson board and the prayer book.</li>
      </ol>

      <h2 className="mt-8 text-xl font-black">Every lesson (60 minutes)</h2>
      <table className="mt-2 w-full text-left text-sm [overflow-wrap:anywhere]"><tbody>
        {LESSON_PLAN.map(([time, h, b]) => <tr key={h} style={{ borderTop: '1px solid var(--line)' }}><td className="py-2 pr-3 align-top w-[4.5rem] font-bold whitespace-nowrap">{time}</td><td className="py-2"><b><Mixed>{`${h}.`}</Mixed></b> <Mixed>{b}</Mixed></td></tr>)}
      </tbody></table>

      <h2 className="mt-8 text-xl font-black">Reading marks <span className="geez" lang="gez">· ምልክቶች</span></h2>
      <table className="mt-2 w-full text-left text-sm [overflow-wrap:anywhere]"><thead><tr><th className="py-1">Amharic name</th><th className="py-1">Tigrinya name</th></tr></thead><tbody>
        {MARKS.map(([am, ti]) => <tr key={am} style={{ borderTop: '1px solid var(--line)' }}><td className="geez py-2" lang="am">{am}</td><td className="geez py-2" lang="ti">{ti}</td></tr>)}
      </tbody></table>
      <p className="mt-2 text-sm"><Mixed>ሰያፍ is used only when a word’s last letter is ሳድስ (6th form). Turn the marks on with the eye button in the prayer book.</Mixed></p>

      <h2 className="mt-8 text-xl font-black">Week by week</h2>
      <p className="mt-2 text-sm"><b>Homework, every week:</b> {API_URL ? 'on the dashboard, open your class, then Homework, and tap “Set new homework”. In Teacher Mode, find the week and tap “Send homework”.' : 'in Teacher Mode, find the week and tap “Send homework”.'} Check “turned in” before the next class.</p>
      <nav className="no-print mt-3 flex flex-wrap gap-1.5" aria-label="Go to a week">
        {WEEKS.map((w) => <Link key={w.week} to={`#week-${w.week}`} aria-label={`Week ${w.week}`} className="btn btn-plain btn-sm !min-w-[44px] !px-2">{w.week}</Link>)}
      </nav>
      {WEEKS.map((w) => (
        <div key={w.week} id={`week-${w.week}`} className="tg-week mt-4 rounded-3xl p-4 sm:p-5" style={{ background: 'var(--card)', border: '1px solid var(--line)' }}>
          <h3 className="flex flex-wrap items-center gap-2 text-lg font-black">Week {w.week}
            {w.letters.split(' ').filter(Boolean).map((ch) => <LetterTile key={ch} ch={ch} size={36} />)}</h3>
          <p className="geez mt-4 text-lg" lang="am">{w.rows}</p>
          {w.words && <p className="mt-1 text-sm"><b>Words:</b> <span className="geez" lang="am">{w.words}</span></p>}
          <p className="mt-1 text-sm"><b>Reading:</b> <Mixed>{w.reading}</Mixed></p>
          <p className="mt-1 text-sm"><b><Mixed lang="gez">ጸሎት:</Mixed></b> <Mixed>{w.prayer}</Mixed></p>
          <p className="mt-1 flex items-end gap-2 text-sm">Notes: <span className="h-5 flex-1" style={{ borderBottom: '1px solid var(--muted)' }} /></p>
        </div>
      ))}
    </div>
  )
}
