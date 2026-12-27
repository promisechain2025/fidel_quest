/* ============================================================================
   TODAY'S CLASS — the class kid's card on the home screen
   ----------------------------------------------------------------------------
   Shown only to a child whose profile a grown-up connected to eGeez Academy
   with the parent's one-time code (optional, in Grown-ups), on a build with
   VITE_API_URL, while the server has the classroom switched on. Joining a
   class with the teacher's class code alone does not show it.
   Everyone else: this renders nothing and makes no request.

   Kid-safe by construction:
   - It shows a class name, a day and a time. No prices, no payment, no
     reviews, and the meeting link is never printed.
   - Join opens the link only after the parental gate (ParentalGate), and
     only while the server says the Join window is open. The window follows
     the server clock, so a wrong device clock cannot open it early.
   - Dates show the Ethiopian date first with a small Gregorian label.

   States: loading · no class scheduled · before Join opens · Join open ·
   class time but no link yet · class over · offline (last saved times, no
   Join) · error with retry.
   ========================================================================== */
import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarDays, RefreshCw, Video, WifiOff } from 'lucide-react'
import { t, getLang } from '../../platform/i18n'
import { formatEthiopic, toEthiopic, formatGregorian } from '../../platform/ethioCalendar'
import { apiBase } from '../../platform/practiceSync'
import { academyConnected, classroomEnabled, fetchToday, joinState, localStamp } from '../../platform/classroomApi'
import ParentalGate from '../ParentalGate'

const FOCUS = 'focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2'
const REFRESH_MS = 60000

function clock(iso, lang) {
  try { return new Date(iso).toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit' }) } catch { return '' }
}

/** Opens the class link in the system browser / meeting app. */
function openClassLink(url) {
  if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener,noreferrer')
}

// Module-level on purpose: a default written inline in the parameter list is
// a new function on every render, which would re-run the loading effect on
// every render (it depends on the clock).
const deviceNow = () => Date.now()

export default function TodayClassCard({ now = deviceNow, open = openClassLink }) {
  // 'idle' = not a class kid or classroom off: render nothing at all.
  const [view, setView] = useState({ phase: 'idle' })
  const [gate, setGate] = useState(false)
  const [, setTick] = useState(0)
  const alive = useRef(true)

  const load = useCallback(async (showSpinner) => {
    if (!apiBase() || !academyConnected()) { setView((v) => (v.phase === 'idle' ? v : { phase: 'idle' })); return }
    if (showSpinner) setView((v) => (v.phase === 'idle' ? v : { ...v, busy: true }))
    if (!(await classroomEnabled())) { if (alive.current) setView({ phase: 'idle' }); return }
    if (alive.current) setView((v) => (v.phase === 'idle' ? { phase: 'loading' } : v))
    const r = await fetchToday({ now: now() })
    if (!alive.current) return
    if (r.status === 'none') setView({ phase: 'idle' })
    else setView({ phase: r.status, today: r.today, offset: r.offset || 0, at: r.at || null })
  }, [now])

  useEffect(() => {
    alive.current = true
    load(false)
    // Re-check every minute (the Join window opening is time-driven), and
    // straight away when the connection or the app comes back.
    const id = setInterval(() => { setTick((n) => (n + 1) % 1e6); load(false) }, REFRESH_MS)
    const again = () => load(false)
    window.addEventListener('online', again)
    window.addEventListener('pageshow', again)
    return () => { alive.current = false; clearInterval(id); window.removeEventListener('online', again); window.removeEventListener('pageshow', again) }
  }, [load])

  // The home screen scrolls itself to the child's next step, which can tuck
  // this card under the sticky header. When the card first appears, and
  // again when Join opens, bring it back into view - from the loading state on (scrollMarginTop clears
  // the header). Class kids only: nobody else has this card.
  const cardRef = useRef(null)
  const joinNow = view.phase === 'ok' && view.today ? joinState(view.today, now() + (view.offset || 0)) === 'open' : false
  // Loading counts too: "Looking up your class..." must be seen, not hidden.
  const shown = view.phase !== 'idle'
  // Re-run on each state change (loading -> loaded / offline / error): the
  // card grows as it fills in, and the home screen's own scroll may still
  // be under way when the first one fires.
  useEffect(() => {
    if (shown) cardRef.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
  }, [shown, joinNow, view.phase])

  if (view.phase === 'idle') return null

  const lang = getLang()
  const shell = (children, tone = 'var(--line)') => (
    <section ref={cardRef} data-testid="today-class" aria-label={t('tcRegion', 'My class')}
      className="mx-auto mt-3 w-full max-w-md rounded-3xl border-2 px-4 py-3 md:max-w-2xl" style={{ background: 'var(--card)', borderColor: tone, scrollMarginTop: '14rem' }}>
      {children}
    </section>
  )
  const retry = (
    <button type="button" onClick={() => load(true)} disabled={view.busy}
      className={`chunk mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-2xl px-4 text-sm font-black ${FOCUS}`}
      style={{ background: 'var(--paper)', border: '2px solid var(--line)', boxShadow: '0 3px 0 var(--line)', '--chunk-depth': '3px', outlineColor: 'var(--sky)' }}>
      <RefreshCw className="h-4 w-4" aria-hidden="true" />{t('tcRetry', 'Try again')}
    </button>
  )

  if (view.phase === 'loading') {
    return shell(<p className="flex items-center gap-2 text-sm font-bold" role="status" style={{ color: 'var(--muted)' }}><CalendarDays className="h-5 w-5" aria-hidden="true" />{t('tcLoading', 'Looking up your class...')}</p>)
  }

  const today = view.today
  if (!today) {
    // Nothing saved from an earlier visit to fall back on.
    return shell(
      <div role="alert">
        <p className="flex items-center gap-2 text-sm font-black"><WifiOff className="h-5 w-5" aria-hidden="true" />
          {view.phase === 'offline' ? t('tcOfflineEmpty', 'No connection. Your class will show when you are online.') : t('tcError', 'Could not load your class.')}
        </p>
        {retry}
      </div>,
    )
  }

  const serverNow = now() + view.offset
  const state = joinState(today, serverNow)
  const stale = view.phase !== 'ok'
  const title = today.className || t('tcRegion', 'My class')

  if (state === 'none' || state === 'ended') {
    return shell(
      <>
        <p className="text-xs font-black uppercase tracking-widest" style={{ color: 'var(--muted)' }}>{title}</p>
        <p className="mt-1 flex items-center gap-2 text-sm font-bold"><CalendarDays className="h-5 w-5 shrink-0" aria-hidden="true" style={{ color: 'var(--muted)' }} />
          {state === 'ended' ? t('tcEnded', 'Class is over for today. Well done!') : t('tcNone', 'No class is planned yet.')}
        </p>
        {stale && <Stale view={view} lang={lang} retry={retry} />}
      </>,
    )
  }

  const startMs = Date.parse(today.session.startsAt)
  const stamp = localStamp(startMs)
  const isToday = stamp === localStamp(now())
  const canJoin = state === 'open' && !stale && Boolean(today.meeting?.joinUrl)

  return (
    <>
      {shell(
        <>
          <p className="text-xs font-black uppercase tracking-widest" style={{ color: canJoin ? 'var(--go-ink)' : 'var(--muted)' }}>
            {isToday ? t('tcToday', "Today's class") : t('tcNext', 'Next class')}
          </p>
          <p className="mt-0.5 text-lg font-black leading-tight">{title}</p>
          {/* Ethiopian date first, Gregorian as the small label. */}
          <p className="mt-1 text-sm font-black" data-testid="today-class-date">{formatEthiopic(toEthiopic(stamp)).latin}</p>
          <p className="mono text-[11px] font-bold" style={{ color: 'var(--muted)' }}>{formatGregorian(stamp, lang)}</p>
          <p className="mt-1 text-sm font-bold tabular-nums">{clock(today.session.startsAt, lang)} - {clock(today.session.endsAt, lang)}</p>
          {canJoin && (
            <button type="button" onClick={() => setGate(true)} data-testid="today-class-join"
              className={`chunk mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl px-4 text-lg font-black text-white ${FOCUS}`}
              style={{ background: 'var(--go)', boxShadow: '0 4px 0 var(--go-deep)', '--chunk-depth': '4px', outlineColor: 'var(--sky)' }}>
              <Video className="h-6 w-6" aria-hidden="true" />{t('tcJoin', 'Join class')}
            </button>
          )}
          {canJoin && <p className="mt-1.5 text-center text-xs font-bold" style={{ color: 'var(--muted)' }}>{t('tcGrownUp', 'A grown-up opens the class with you.')}</p>}
          {!stale && state === 'soon' && <p className="mt-2 text-sm font-bold" role="status" style={{ color: 'var(--muted)' }}>{t('tcSoon', 'Join opens at {time}.', { time: clock(today.meeting.joinOpensAt, lang) })}</p>}
          {!stale && state === 'nolink' && <p className="mt-2 text-sm font-bold" role="status" style={{ color: 'var(--muted)' }}>{t('tcNoLink', 'Your teacher has not added the class link yet.')}</p>}
          {!stale && state === 'open' && !today.meeting?.joinUrl && <p className="mt-2 text-sm font-bold" role="status" style={{ color: 'var(--muted)' }}>{t('tcNoLink', 'Your teacher has not added the class link yet.')}</p>}
          {stale && <Stale view={view} lang={lang} retry={retry} />}
        </>,
        canJoin ? 'var(--go)' : 'var(--line)',
      )}
      {gate && (
        <div className="fq-modal fixed inset-0 z-[70] flex items-center justify-center p-5" style={{ background: 'rgba(0,0,0,0.55)' }} role="dialog" aria-modal="true" aria-label={t('tcGateTitle', 'Grown-up check')} onClick={() => setGate(false)}>
          <div className="w-full max-w-sm rounded-3xl px-6 py-3" style={{ background: 'var(--card)', border: '2px solid var(--line)' }} onClick={(e) => e.stopPropagation()}>
            <ParentalGate
              intro={t('tcGateIntro', 'Joining the class opens a video call. A grown-up does this part.')}
              onOpen={() => { setGate(false); open(today.meeting.joinUrl) }}
            />
            <button type="button" onClick={() => setGate(false)} className={`mx-auto block min-h-[44px] pb-2 text-sm font-bold ${FOCUS}`} style={{ color: 'var(--muted)', outlineColor: 'var(--sky)' }}>
              {t('notNow', 'Not now')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}

/* Offline or server trouble with an earlier answer on hand: say so, say how
   old it is, and never offer Join from saved data. */
function Stale({ view, lang, retry }) {
  // Ethiopian date first, small Gregorian label, then the time.
  let stamp = ''
  let time = ''
  try {
    if (view.at) { stamp = localStamp(view.at); time = new Date(view.at).toLocaleTimeString(lang, { hour: 'numeric', minute: '2-digit' }) }
  } catch { /* keep empty */ }
  return (
    <div className="mt-2 rounded-2xl px-3 py-2" style={{ background: 'var(--paper-2)' }} role="status">
      <p className="flex items-start gap-2 text-xs font-bold" style={{ color: 'var(--muted)' }}>
        <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
        <span>
          {view.phase === 'offline' ? t('tcOffline', 'No connection. Go online to join.') : t('tcStaleError', 'Could not refresh your class.')}
          {stamp && (
            <span data-testid="today-class-updated">
              {' '}{t('tcUpdatedLabel', 'Last updated:')}{' '}
              <span className="font-black">{formatEthiopic(toEthiopic(stamp)).latin}</span>{' '}
              <small className="mono text-[10px]">({formatGregorian(stamp, lang)})</small>, {time}
            </span>
          )}
        </span>
      </p>
      {retry}
    </div>
  )
}
