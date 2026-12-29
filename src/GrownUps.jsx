/* ============================================================================
   GROWN-UPS DASHBOARD
   ----------------------------------------------------------------------------
   A parent-gated view over the learning telemetry: a mastery grid of the 33
   base letters, "trouble letters" with concrete practice tips and one-tap
   deep links, per-mode accuracy, and progress totals. All numbers come from
   pure selectors over the answer ledger (src/platform/telemetry.js).

   The gate is two non-reading-child steps: hold a button for two seconds,
   then type a random number shown only in words (e.g. "forty-seven") on a
   keypad (components/ParentalGate.jsx, platform/gateCore.js).
   ========================================================================== */

import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronLeft, ChevronDown, Star, Flame, Sparkles, Trash2, Pencil, Sun, Moon, Globe, Volume2, VolumeX } from 'lucide-react'
import { loadLedger, clearLedger, letterStats, troubleLetters, confusions, tipFor, accuracyOf } from './platform/telemetry'
import { resetEverything, unlockEverything } from './utils/devUnlock'
import { useChildModel, progressChanged } from './platform/childModel'
import { privacyUrl, qaUnlockEnabled, TELEGRAM_GROUP_URL } from './platform/support'
import { shareProgressSnapshot } from './platform/progress'
import { fullSnapshot, importHouseholdFile } from './platform/backup'
import { progressCardUrl } from './platform/progressCard'
import { nativeShare, openExternalUrl } from './platform/native'
import { FIDEL_FAMILIES, INDEXES } from './platform/ethiopic'
import { loadRunnerBest, ALL_WORDS } from './FidelQuestApp'
import { AppProgressPanel } from './components/AppProgress'
import { t, getLang } from './platform/i18n'
import ParentalGate from './components/ParentalGate'
import ProfileSlotOffer from './components/ProfileSlotOffer'
import PaidBuyerCard from './components/PaidBuyerCard'
import PackageOffer from './components/PackageOffer'
import RepCodeCard from './components/RepCodeCard'
import { RepRegionToggle, RepresentativesList } from './components/RepRegion'
import { repFirst } from './platform/repCountries'
import { repCodesAvailable } from './platform/repCodes'
import { needsSlot } from './platform/profileSlots'
import { Harag } from './components/Manuscript'
import { LanguageSheet } from './FidelQuestApp'
import { getTheme, toggleTheme } from './platform/theme'
import { PACKS, getActivePackId } from './platform/ethiopic'
import { isNativePlatform } from './platform/native'
import { reminderOn, setReminder, getReminderTime, setReminderTime, formatReminderTime, timeInputValue } from './platform/notify'
import { micApproved, revokeMicApproval } from './platform/micApproval'
import { reminderTexts } from './platform/firstRun'
import { communityCode, setCommunityCode } from './platform/community'
import { loadCrashes, clearCrashes } from './platform/crashLog'
import { loadStoriesRead } from './platform/stories'
import { loadProfiles, addProfile, switchProfile, deleteProfile, renameProfile, updateProfile, activeProfile, profileLabel, MAX_PROFILES } from './platform/profiles'
import ProfileAvatar from './components/ProfileAvatar'
import { ProfileForm } from './components/ProfilePicker'
import { loadPlan, makePlan, setRequireWarmup, loadCoach, etaStamp, PACES } from './platform/coach'
import { JOURNEY, learnedFamilyIds, loadJourney } from './journey'
import { echoStore, trainStore, marketStore, beatsStore } from './platform/gameStores'
import { dueList } from './platform/roundProgress'
import { dayStamp } from './platform/streak'
import { formatDual } from './platform/ethioCalendar'
import { Bell, Heart, Mic } from 'lucide-react'
import { packagesEnabled } from './platform/packagesFlag'
import { GrownUpWebTrialCard } from './components/WebTrialPaywall'
import { unlockCardShows } from './platform/unlockCard'

const FOCUS = 'focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2'
const formOf = (key) => INDEXES.byAudioKey.get(key)
const levelOf = (form) =>
  form.order > 1 ? Math.min(8, Math.floor(form.familyIndex / 8) + 5) : Math.min(4, Math.floor(form.familyIndex / 8) + 1)

function masteryColor(stat) {
  if (!stat || stat.seen === 0) return 'var(--line)'
  const rate = stat.correct / stat.seen
  if (rate >= 0.85) return 'var(--go)'
  if (rate >= 0.6) return 'var(--star)'
  return 'var(--bad)'
}

/** Optional display name shown on "challenge a friend" links (utils/challenge.js).
   Parent-gated because it is the one place the app stores anything a child
   might share. Empty = challenges read "A friend". Never leaves the device
   except inside a challenge link the parent chooses to send. */
/** A card a grown-up opens when needed, so rarely used tools take one line. */
function Fold({ title, children }) {
  return (
    <details className="group rounded-3xl border-2 px-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
      <summary className={`flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden ${FOCUS}`} style={{ outlineColor: 'var(--sky)' }}>
        <h2 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--muted)' }}>{title}</h2>
        <ChevronDown className="h-5 w-5 shrink-0 transition-transform group-open:rotate-180" style={{ color: 'var(--muted)' }} aria-hidden="true" />
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  )
}

function NicknameField() {
  const [name, setName] = useState(() => {
    try { return localStorage.getItem('fq.nickname') || '' } catch { return '' }
  })
  const save = (v) => {
    const clean = v.replace(/[<>]/g, '').slice(0, 16)
    setName(clean)
    // Route through the active profile so the name shown in the child-picker
    // updates too, and CLEARING the field actually clears the stored name
    // (renameProfile removes fq.nickname on empty; a bare setItem never did).
    const p = activeProfile()
    if (p) renameProfile(p.id, clean)
    else { try { localStorage.setItem('fq.nickname', clean) } catch { /* storage blocked */ } }
    progressChanged()
  }
  return (
    <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
      <h2 className="text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
        {t('gpPlayerName', 'Player name')}
      </h2>
      <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--muted)' }}>
        {t('gpPlayerNameHint', 'Shown on challenges you send to friends. Optional — leave it blank to stay "A friend". It never leaves this device except inside a challenge link you choose to share.')}
      </p>
      <input
        type="text"
        value={name}
        onChange={(e) => save(e.target.value)}
        maxLength={16}
        placeholder={t('gpPlayerNamePh', 'e.g. Selam')}
        aria-label={t('gpPlayerName', 'Player name')}
        className={`mt-3 w-full rounded-2xl border-2 px-4 py-3 font-bold ${FOCUS}`}
        style={{ background: 'var(--paper)', borderColor: 'var(--line)', color: 'var(--ink)', outlineColor: 'var(--sky)' }}
      />
    </section>
  )
}

/** Opt-in daily reminder (native only; a no-op toggle on the web is hidden).
    Shows the reminder time; changing it re-arms the notification. */
function ReminderCard() {
  const [on, setOn] = useState(reminderOn())
  const [time, setTime] = useState(getReminderTime)
  const [busy, setBusy] = useState(false)
  if (!isNativePlatform()) return null
  const toggle = async () => {
    setBusy(true)
    const next = await setReminder(!on, reminderTexts())
    setOn(next)
    setTime(getReminderTime())
    setBusy(false)
  }
  const changeTime = async (value) => {
    const m = /^(\d{2}):(\d{2})$/.exec(value || '')
    if (!m) return
    const hour = Number(m[1])
    const minute = Number(m[2])
    if (!setReminderTime(hour, minute)) return
    setTime({ hour, minute })
    if (on) {
      setBusy(true)
      setOn(await setReminder(true, reminderTexts()))
      setBusy(false)
    }
  }
  const at = formatReminderTime(time, getLang())
  return (
    <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Bell className="h-5 w-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
          <div>
            <h2 className="text-sm font-black">{t('remindTitleLabel', 'Daily reminder')}</h2>
            <p className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>{t('remindDescAt', 'A gentle nudge every day at {time}.', { time: at })}</p>
          </div>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-label={t('remindTitleLabel', 'Daily reminder')} disabled={busy} onClick={toggle} className={`relative h-8 w-14 shrink-0 rounded-full before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] ${FOCUS}`} style={{ background: on ? 'var(--go)' : 'var(--line)', outlineColor: 'var(--sky)', opacity: busy ? 0.6 : 1 }}>
          <span className="absolute top-1 h-6 w-6 rounded-full bg-white transition-all" style={{ left: on ? '1.75rem' : '0.25rem' }} aria-hidden="true" />
        </button>
      </div>
      <label className="mt-3 flex items-center justify-between gap-3 text-sm font-bold">
        <span>{t('remindTimeLabel', 'Reminder time')}</span>
        <input
          type="time"
          value={timeInputValue(time)}
          disabled={busy}
          onChange={(e) => changeTime(e.target.value)}
          className={`rounded-xl border-2 px-3 py-2 font-black ${FOCUS}`}
          style={{ background: 'var(--paper)', borderColor: 'var(--line)', color: 'var(--ink)', outlineColor: 'var(--sky)' }}
        />
      </label>
    </section>
  )
}

function MicApprovalCard() {
  const [on, setOn] = useState(micApproved)
  if (!on) return null
  return (
    <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }} data-testid="gp-mic-revoke">
      <div className="flex items-center gap-3">
        <Mic className="h-5 w-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
        <div>
          <h2 className="text-sm font-black">{t('gpMicTitle', 'Microphone approval')}</h2>
          <p className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>{t('gpMicBody', 'A grown-up allowed Voice Postcards to use the microphone on this device. You can take that approval back.')}</p>
        </div>
      </div>
      <button
        type="button"
        onClick={() => { revokeMicApproval(); setOn(false) }}
        className={`chunk mt-3 min-h-11 w-full rounded-2xl px-4 py-2 text-sm font-extrabold ${FOCUS}`}
        style={{ background: 'var(--paper-2)', border: '2px solid var(--line)', boxShadow: '0 3px 0 var(--line)', '--chunk-depth': '3px', color: 'var(--ink)', outlineColor: 'var(--sky)' }}
      >
        {t('gpMicRevoke', 'Ask again next time')}
      </button>
    </section>
  )
}

/** The learning plan: pace, warm-up enforcement, and the finish date. The
    pace can also be (re)registered here; enforcement lives ONLY here, behind
    the grown-up gate - the child-facing default is a nudge, never a block. */
function PlanCard() {
  const [plan, setPlanState] = useState(loadPlan)
  const learned = learnedFamilyIds(loadJourney()).length
  const paceLabels = {
    chill: t('paceChill', 'Chill - 1 letter family a week'),
    steady: t('paceSteady', 'Steady - 2 families a week'),
    zoom: t('paceZoom', 'Zoom - 4 families a week'),
  }
  const pick = (pace) => setPlanState(makePlan(pace, { requireWarmup: !!plan?.requireWarmup }))
  const toggle = () => { setRequireWarmup(!plan?.requireWarmup); setPlanState(loadPlan()) }
  const eta = plan ? formatDual(etaStamp(dayStamp(), learned, (PACES.find((p) => p.id === plan.pace) || PACES[1]).perWeek), getLang()) : null
  return (
    <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
      <h2 className="text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--muted)' }}>{t('gpPlanTitle', 'Learning plan')}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {PACES.map((p) => (
          <button key={p.id} type="button" aria-pressed={plan?.pace === p.id} onClick={() => pick(p.id)} className={`min-h-[44px] rounded-full border-2 px-3 py-1.5 text-xs font-black ${FOCUS}`} style={plan?.pace === p.id
            ? { background: 'var(--go)', borderColor: 'var(--go)', color: '#fff', outlineColor: 'var(--sky)' }
            : { background: 'var(--paper)', borderColor: 'var(--line)', color: 'var(--ink)', outlineColor: 'var(--sky)' }}>
            {paceLabels[p.id]}
          </button>
        ))}
      </div>
      {plan && eta && (
        <p className="mt-2 text-xs font-bold" style={{ color: 'var(--go-ink)' }}>
          {t('planEta', 'Whole Fidel by {date}', { date: eta })}
          {' · '}
          {t('gpWarmups', `${loadCoach().days || 0} warm-ups done`, { n: loadCoach().days || 0 })}
        </p>
      )}
      {plan && (
        <div className="mt-3 flex items-center justify-between gap-3 border-t-2 pt-3" style={{ borderColor: 'var(--line)' }}>
          <div>
            <p className="text-sm font-black">{t('gpRequireWarmup', 'Require warm-up before games')}</p>
            <p className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>{t('gpRequireHint', "When on, the child must finish the day's review before the games open.")}</p>
          </div>
          <button type="button" role="switch" aria-checked={!!plan.requireWarmup} onClick={toggle} className={`relative h-8 w-14 shrink-0 rounded-full before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] ${FOCUS}`} style={{ background: plan.requireWarmup ? 'var(--go)' : 'var(--line)', outlineColor: 'var(--sky)' }}>
            <span className="absolute top-1 h-6 w-6 rounded-full bg-white transition-all" style={{ left: plan.requireWarmup ? '1.75rem' : '0.25rem' }} aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  )
}

/** Community / affiliate code: credit a church, school, or community group. */
/* One device, several children: each child gets their own path, stars,
   streak, rewards and trouble letters. The paid app includes ONE child
   profile; each further child is a one-time in-app purchase bought in
   order, up to 6 (ProfileSlotOffer: buy the next slot + Restore purchases). Grown-Ups is already behind the parental
   gate, so the offer can show here directly. Profiles live only on this
   device. The kid-facing picker (components/ProfilePicker) offers the same
   actions; this card is the grown-up view of it. Switching reloads the app
   - every screen holds the active child's state. */
function ProfilesCard() {
  const [reg, setReg] = useState(loadProfiles)
  const [form, setForm] = useState(null) // null | { mode: 'add' } | { mode: 'edit', id }
  const [packTick, setPackTick] = useState(0) // re-render after a purchase / restore
  const refresh = () => setReg(loadProfiles())
  const locked = needsSlot(reg.list.length)

  const doSwitch = (id) => {
    if (switchProfile(id)) window.location.reload()
  }
  const editing = form?.mode === 'edit' ? reg.list.find((p) => p.id === form.id) : null

  return (
    <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
      <h2 className="text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
        {t('gpProfilesTitle', 'Children on this device')}
      </h2>
      {form ? (
        <div className="mt-3">
          <ProfileForm
            initial={editing}
            takenAvatars={reg.list.map((p) => p.avatar)}
            saveLabel={form.mode === 'add' ? t('gpAddStart', 'Add and start fresh') : undefined}
            onCancel={() => setForm(null)}
            onSave={(f) => {
              if (form.mode === 'add') {
                if (addProfile(f.name, f)) window.location.reload()
                return
              }
              updateProfile(form.id, f)
              setForm(null)
              refresh()
            }}
          />
          {form.mode === 'add' && (
            <p className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
              {t('gpAddHint', 'The child playing now keeps everything; the new child starts at the first letter.')}
            </p>
          )}
        </div>
      ) : (
        <>
          <ul className="mt-3 space-y-2">
            {reg.list.map((p) => (
              <li key={p.id} className="flex items-center gap-2 rounded-2xl border-2 px-3 py-2" style={{ borderColor: p.id === reg.active ? 'var(--go)' : 'var(--line)', background: 'var(--paper)' }}>
                <ProfileAvatar avatar={p.avatar} size={40} />
                <span className="flex-1 truncate font-extrabold">{profileLabel(p, t('gpChild', 'Child'))}</span>
                <button
                  type="button"
                  onClick={() => setForm({ mode: 'edit', id: p.id })}
                  aria-label={t('kpEditChild', 'Edit {name}', { name: profileLabel(p, t('gpChild', 'Child')) })}
                  className={`flex h-11 w-11 items-center justify-center rounded-xl ${FOCUS}`}
                  style={{ color: 'var(--muted)' }}
                >
                  <Pencil className="h-4 w-4" />
                </button>
                {p.id === reg.active ? (
                  <span className="rounded-lg px-2 py-0.5 text-[11px] font-black uppercase text-white" style={{ background: 'var(--go-deep)' }}>
                    {t('gpActiveNow', 'Playing')}
                  </span>
                ) : (
                  <>
                    <button type="button" onClick={() => doSwitch(p.id)} className={`min-h-[44px] chunk rounded-xl px-3 py-1.5 text-xs font-extrabold text-white ${FOCUS}`} style={{ background: 'var(--sky)', boxShadow: '0 3px 0 var(--sky-deep)', '--chunk-depth': '3px' }}>
                      {t('gpSwitchTo', 'Switch')}
                    </button>
                    <button
                      type="button"
                      aria-label={t('gpDeleteChild', `Delete ${profileLabel(p)}`, { name: profileLabel(p) })}
                      onClick={() => {
                        if (window.confirm(t('gpDeleteConfirm', `Delete ${profileLabel(p)} and all their progress? This cannot be undone.`, { name: profileLabel(p) }))) {
                          deleteProfile(p.id)
                          refresh()
                        }
                      }}
                      className={`flex h-11 w-11 items-center justify-center rounded-xl ${FOCUS}`}
                      style={{ color: 'var(--bad-ink)' }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
          {locked ? (
            <div className="mt-3">
              <ProfileSlotOffer key={packTick} onUnlocked={() => setPackTick((n) => n + 1)} />
            </div>
          ) : reg.list.length < MAX_PROFILES ? (
            <button type="button" onClick={() => setForm({ mode: 'add' })} className={`chunk mt-3 min-h-[44px] rounded-xl px-4 py-2 text-sm font-extrabold text-white ${FOCUS}`} style={{ background: 'var(--go)', boxShadow: '0 3px 0 var(--go-deep)', '--chunk-depth': '3px' }}>
              {t('gpAddChild', 'Add another child')}
            </button>
          ) : (
            <p className="mt-3 text-xs font-semibold" style={{ color: 'var(--muted)' }}>{t('kpFull', 'Six children is the most one device can hold.')}</p>
          )}
          {!locked && (
            <div className="mt-3"><ProfileSlotOffer key={packTick} compact /></div>
          )}
          <p className="mt-2 text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            {t('kpLocalOnly', 'Profiles live only on this device. Nothing is sent anywhere.')}
          </p>
        </>
      )}
    </section>
  )
}

/* The reading signal: stories finished, comprehension accuracy, and how
   often the child asked for word help - the surface where the whole
   curriculum pays off finally reports to the parent. */
function ReadingCard({ events }) {
  const read = Object.values(loadStoriesRead().read).reduce((a, b) => a + b, 0)
  const compRight = events.filter((e) => e.m === 'story' && e.k.startsWith('storyq:') && e.p === e.k).length
  const compMiss = events.filter((e) => e.m === 'story' && e.k.startsWith('storyq:') && e.p !== e.k).length
  const helpTaps = events.filter((e) => e.m === 'story' && e.k.startsWith('sword:')).length
  if (read === 0 && helpTaps === 0) return null
  return (
    <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
      <h2 className="text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
        {t('gpReadingTitle', 'Reading')}
      </h2>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="mono text-2xl font-black" style={{ color: 'var(--go-ink)' }}>{read}</p>
          <p className="text-[11px] font-black uppercase" style={{ color: 'var(--muted)' }}>{t('gpReadingReads', 'Stories read')}</p>
        </div>
        <div>
          <p className="mono text-2xl font-black" style={{ color: 'var(--sky)' }}>{compRight + compMiss > 0 ? `${Math.round((compRight / (compRight + compMiss)) * 100)}%` : '—'}</p>
          <p className="text-[11px] font-black uppercase" style={{ color: 'var(--muted)' }}>{t('gpReadingComp', 'Understood')}</p>
        </div>
        <div>
          <p className="mono text-2xl font-black" style={{ color: 'var(--accent)' }}>{helpTaps}</p>
          <p className="text-[11px] font-black uppercase" style={{ color: 'var(--muted)' }}>{t('gpReadingHelp', 'Word helps')}</p>
        </div>
      </div>
      <p className="mt-2 text-xs font-semibold" style={{ color: 'var(--muted)' }}>
        {t('gpReadingHint', 'Fewer word helps on a re-read means growing fluency. Re-reading favorites is exactly right at this age.')}
      </p>
    </section>
  )
}

/* The learning games' cards: first-try accuracy from the answer ledger
   (each game logs only first attempts under its own mode), items tried, the
   level reached, and what the game is re-dealing for practice. */
const GAME_CARDS = [
  { mode: 'echo', title: () => t('gpEchoTitle', 'Echo Match: hear it, find it'), load: echoStore.load },
  { mode: 'train', title: () => t('gpTrainTitle', 'Vowel Train: the vowel orders'), load: trainStore.load },
  // Word Market logs whole words (word:<id>) plus the letter a decoy exposed;
  // the card counts the words.
  {
    mode: 'market', title: () => t('gpMarketTitle', 'Word Market: reading words'), load: marketStore.load,
    only: (e) => String(e.k).startsWith('word:'), label: (id) => ALL_WORDS.find((w) => w.latin === id)?.geez || null,
    triedLabel: () => t('gpWordsTried', 'Words tried'),
  },
  // Kebero Beats: letters found in words (L2-L4) plus L1 beat-counting
  // (logged as beats:<word>); practice list shows letters or words.
  {
    mode: 'beats', title: () => t('gpBeatsTitle', 'Kebero Beats: letters in words'), load: beatsStore.load,
    label: (id) => INDEXES.byAudioKey.get(id)?.char || ALL_WORDS.find((w) => w.latin === id)?.geez || null,
  },
]
const dueLabel = (id) => INDEXES.byAudioKey.get(id)?.char || null

function GameCard({ events, mode, title, load, only = () => true, label = dueLabel, triedLabel = () => t('gpEchoLetters', 'Letters tried') }) {
  const mine = events.filter((e) => e.m === mode && only(e))
  if (!mine.length) return null
  const right = mine.filter((e) => e.p === e.k).length
  const tried = new Set(mine.map((e) => e.k)).size
  const st = load()
  const due = dueList(st.due).map(label).filter(Boolean)
  return (
    <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }} data-testid={`gp-game-${mode}`}>
      <h2 className="text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
        {title()}
      </h2>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="mono text-2xl font-black" style={{ color: 'var(--sky)' }}>{Math.round((right / mine.length) * 100)}%</p>
          <p className="text-[11px] font-black uppercase" style={{ color: 'var(--muted)' }}>{t('gpEchoFirstTry', 'First try')}</p>
        </div>
        <div>
          <p className="mono text-2xl font-black" style={{ color: 'var(--go-ink)' }}>{tried}</p>
          <p className="text-[11px] font-black uppercase" style={{ color: 'var(--muted)' }}>{triedLabel()}</p>
        </div>
        <div>
          <p className="mono text-2xl font-black" style={{ color: 'var(--accent)' }}>{st.unlocked}</p>
          <p className="text-[11px] font-black uppercase" style={{ color: 'var(--muted)' }}>{t('gpEchoLevel', 'Level reached')}</p>
        </div>
      </div>
      {due.length > 0 && (
        <p className="mt-2 text-xs font-semibold" style={{ color: 'var(--muted)' }}>
          {t('gpEchoDue', 'Coming back for practice:')} <span className="geez text-base font-black" style={{ color: 'var(--ink)' }}>{due.join(' ')}</span>
        </p>
      )}
    </section>
  )
}

/* Native only: appears when the daily on-device backup file exists, so a
   family recovering from storage eviction or a reinstall has one tap back. */
/* Share a reviewable progress report: a link (URL fragment only - nothing
   sent to any server) that the eGeez site's /progress page renders for the
   other parent, a grandparent, or the teacher. Sharing is the grown-up's
   explicit choice; see platform/progressCard.js. */
function ProgressReportCard() {
  const [copied, setCopied] = useState(false)
  const share = async () => {
    const url = progressCardUrl()
    if (!url) return
    const shared = await nativeShare({ title: 'eGeez progress', text: t('gpReportShareText', 'Our eGeez progress report:'), url })
    if (!shared) {
      try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1800) } catch { /* no clipboard */ }
    }
  }
  return (
    <Fold title={t('gpReportTitle', 'Progress report')}>
      <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--muted)' }}>
        {t('gpReportBody', 'Send a reviewable report - letters learned, streak, and the family-by-family picture - to the other parent, a grandparent, or the teacher. The report lives inside the link itself; nothing is uploaded.')}
      </p>
      <button type="button" onClick={share}
        className="chunk mt-3 rounded-xl px-4 py-2 text-sm font-extrabold text-white focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2"
        style={{ background: 'var(--go)', boxShadow: '0 3px 0 var(--go-deep)', '--chunk-depth': '3px', outlineColor: 'var(--sky)' }}>
        {copied ? t('gpReportCopied', 'Link copied!') : t('gpReportShare', 'Share progress report')}
      </button>
    </Fold>
  )
}

function BackupCard() {
  const [info, setInfo] = useState(null)
  const [state, setState] = useState('') // '' | 'done' | 'none'
  useEffect(() => {
    import('./platform/backup').then((m) => m.backupInfo().then(setInfo)).catch(() => {})
  }, [])
  if (!info) return null
  return (
    <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
      <h2 className="text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
        {t('gpBackupTitle', 'Device backup')}
      </h2>
      <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--muted)' }}>
        {t('gpBackupBody', `Progress is saved to this device daily (last: ${info.day}, ${info.children} child${info.children > 1 ? 'ren' : ''}) and travels with your phone backup. If the app ever loses its memory, restore here.`, { day: info.day, n: info.children })}
      </p>
      <button
        type="button"
        onClick={async () => {
          const m = await import('./platform/backup')
          const n = await m.restoreBackup()
          if (n > 0) window.location.reload()
          else setState('none')
        }}
        className={`chunk mt-3 rounded-xl px-4 py-2 text-sm font-extrabold text-white ${FOCUS}`}
        style={{ background: 'var(--sky)', boxShadow: '0 3px 0 var(--sky-deep)', '--chunk-depth': '3px' }}
      >
        {t('gpBackupRestore', 'Restore from backup')}
      </button>
      {state === 'none' && <p className="mt-1 text-xs font-bold" style={{ color: 'var(--bad-ink)' }}>{t('gpBackupNone', 'Nothing restorable was found.')}</p>}
    </section>
  )
}

/* Shown only when the boundary has caught something on this device: the
   crash notes a grown-up can screenshot into a support mail. Local only. */
function CrashCard() {
  const [crashes, setCrashes] = useState(loadCrashes)
  if (!crashes.length) return null
  return (
    <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
      <h2 className="text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--bad-ink)' }}>
        {t('gpCrashTitle', `App health · ${crashes.length} recent errors`, { n: crashes.length })}
      </h2>
      <ul className="mt-2 space-y-1.5">
        {crashes.map((c, i) => (
          <li key={i} className="text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            <span className="mono">{c.day}</span> — {c.msg}
            {c.at ? <span className="block pl-4 opacity-80">{c.at}</span> : null}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs font-semibold" style={{ color: 'var(--muted)' }}>
        {t('gpCrashHint', 'The game recovered each time. If this keeps happening, screenshot this card and email us.')}
      </p>
      <button
        type="button"
        onClick={() => {
          clearCrashes()
          setCrashes([])
        }}
        className="min-h-[44px] chunk mt-3 rounded-xl px-3 py-1.5 text-xs font-extrabold"
        style={{ background: 'var(--card)', border: '2px solid var(--line)', boxShadow: '0 3px 0 var(--line)', '--chunk-depth': '3px' }}
      >
        {t('gpCrashClear', 'Clear the notes')}
      </button>
    </section>
  )
}

function CommunityCard() {
  const [code, setCode] = useState(communityCode())
  const [input, setInput] = useState('')
  const apply = () => { const c = setCommunityCode(input); setCode(c); setInput('') }
  return (
    <Fold title={<><Heart className="h-4 w-4" aria-hidden="true" /> {t('ccTitle', 'Community code')}</>}>
      {code ? (
        <p className="mt-2 text-sm font-bold" style={{ color: 'var(--ink)' }}>
          {t('ccThanks', 'Thanks — you’re supporting')} <span className="mono font-black" style={{ color: 'var(--go-ink)' }}>{code}</span>.{' '}
          <button type="button" onClick={() => { setCommunityCode(''); setCode('') }} className={`font-extrabold ${FOCUS}`} style={{ color: 'var(--muted)', outlineColor: 'var(--sky)' }}>{t('ccChange', 'Change')}</button>
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--muted)' }}>
            {t('ccBlurb', 'Got a code from a church, school, or community group? Enter it so they get credit.')}
          </p>
          <div className="mt-3 flex gap-2">
            <input
              type="text" value={input} onChange={(e) => setInput(e.target.value)} maxLength={12}
              placeholder={t('ccPh', 'e.g. DEBRE')} aria-label={t('ccTitle', 'Community code')}
              className={`mono w-full rounded-2xl border-2 px-4 py-3 font-black uppercase tracking-wider ${FOCUS}`}
              style={{ background: 'var(--paper)', borderColor: 'var(--line)', color: 'var(--ink)', outlineColor: 'var(--sky)' }}
            />
            <button type="button" onClick={apply} disabled={!input.trim()} className={`chunk shrink-0 rounded-2xl px-4 font-extrabold text-white ${FOCUS}`} style={{ background: 'var(--go)', boxShadow: '0 3px 0 var(--go-deep)', '--chunk-depth': '3px', opacity: input.trim() ? 1 : 0.5, outlineColor: 'var(--sky)' }}>
              {t('ccApply', 'Apply')}
            </button>
          </div>
        </>
      )}
    </Fold>
  )
}

export default function GrownUps({ onBack, onPractice, onReplayLevel, onPlacement, soundOn = true, onToggleSound, onTrialChange, onPracticeReport, highlight, onNextForm }) {
  const repWeb = repCodesAvailable()
  const [repLead, setRepLead] = useState(() => repFirst())
  const [open, setOpen] = useState(false)
  // A lock sheet sends the grown-up here for one package: start on that page.
  // Builds with nothing to unlock do not get an empty page.
  const sells = unlockCardShows() || packagesEnabled() || repWeb
  const [tab, setTab] = useState(highlight && sells ? 'unlock' : 'progress')
  const [confirmReset, setConfirmReset] = useState(false)
  const [confirmUnlock, setConfirmUnlock] = useState(false)
  const [langOpen, setLangOpen] = useState(false)
  const [importErr, setImportErr] = useState(false)
  // Theme + language moved here (behind the gate) so a child cannot flip them
  // mid-task; the grown-up sets them where they set everything else.
  const [theme, setThemeState] = useState(() => getTheme())
  // Re-renders whenever any child state is written; every read below is
  // a fresh pure-selector pass, so no manual refresh bumps are needed.
  useChildModel()

  const events = useMemo(() => (open ? loadLedger() : []), [open])
  const stats = useMemo(() => letterStats(events), [events])
  // The ledger also carries non-letter events (words, stories, market prices,
  // bingo indices). Trouble Letters / confusions are about FIDEL forms only, so
  // rank over just the events whose heard key is a real letter - otherwise a
  // non-letter pseudo-key can take a top-3 slot and blank the card (tipFor
  // returns null for a key that has no form).
  const letterEvents = useMemo(() => events.filter((e) => INDEXES.byAudioKey.has(e.k)), [events])
  const trouble = useMemo(() => troubleLetters(letterEvents), [letterEvents])
  const pairs = useMemo(() => confusions(letterEvents), [letterEvents])
  const journeyDone = loadJourney().done || {}
  const runnerBest = loadRunnerBest()
  // Stars come from the Journey (the classic-mode stars this used to read are retired).
  const stars = JOURNEY.reduce((sum, n) => sum + (journeyDone[n.id]?.stars ?? 0), 0)

  return (
    <div className="mx-auto min-h-dvh max-w-xl md:max-w-2xl px-5 min-[480px]:px-7 pb-6 pt-3 fq-safe" data-allow-zoom="">
      <header className="flex items-center gap-3">
        <button type="button" onClick={onBack} aria-label="Back" className={`chunk flex h-11 w-11 items-center justify-center rounded-2xl ${FOCUS}`} style={{ background: 'var(--card)', border: '2px solid var(--line)', boxShadow: '0 3px 0 var(--line)', '--chunk-depth': '3px', outlineColor: 'var(--sky)' }}>
          <ChevronLeft className="h-6 w-6" aria-hidden="true" />
        </button>
        <div>
          <h1 className="text-xl font-black leading-tight">{t('grownupsShort', 'Grown-ups')}</h1>
          <p className="text-sm font-semibold" style={{ color: 'var(--muted)' }}>
            {t('grownupsSub', 'Progress, trouble letters, and practice tips')}
          </p>
        </div>
      </header>
      <div className="mt-2 hidden justify-center md:flex"><Harag /></div>

      {!open ? (
        <ParentalGate onOpen={() => setOpen(true)} />
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {/* Three short pages instead of one very long one. All stay mounted,
              so half-typed text and open confirmations survive a switch. */}
          <div className={`grid gap-1.5 ${sells ? 'grid-cols-3' : 'grid-cols-2'}`} role="group" aria-label={t('grownupsShort', 'Grown-ups')}>
            {[['progress', t('apTitle', 'My progress')], ['settings', t('gpSettings', 'Settings')], ...(sells ? [['unlock', t('gpTabUnlock', 'Unlock')]] : [])].map(([id, label]) => (
              <button key={id} type="button" aria-pressed={tab === id} onClick={() => { setTab(id); window.scrollTo?.(0, 0) }} data-testid={`gp-tab-${id}`}
                className={`min-h-[44px] rounded-xl px-1 text-sm font-black leading-tight ${FOCUS}`}
                style={{ background: tab === id ? 'var(--sky)' : 'var(--card)', color: tab === id ? '#fff' : 'var(--ink)', border: '2px solid var(--line)', outlineColor: 'var(--accent)' }}>
                {label}
              </button>
            ))}
          </div>

          <div className={tab === 'progress' ? 'flex flex-col gap-3' : 'hidden'} data-testid="gp-panel-progress">
          {/* totals */}
          <div className="grid grid-cols-3 gap-2">
            {[
              [<Star key="i" className="h-5 w-5" style={{ color: 'var(--star)', fill: 'var(--star)' }} aria-hidden="true" />, `${stars}/${JOURNEY.length * 3}`, t('gpLessonStars', 'Lesson stars')],
              [<Sparkles key="i" className="h-5 w-5" style={{ color: 'var(--star)' }} aria-hidden="true" />, `${runnerBest.fed}`, t('gpRunnerBest', 'Runner best')],
              [<Flame key="i" className="h-5 w-5" style={{ color: 'var(--accent)' }} fill="currentColor" aria-hidden="true" />, accuracyOf(events) === null ? '—' : `${accuracyOf(events)}%`, t('gpAccuracy', 'Accuracy')],
            ].map(([icon, value, label]) => (
              <div key={label} className="rounded-2xl border-2 px-1 py-2 text-center" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
                <p className="mono flex items-center justify-center gap-1 text-lg font-black">
                  {icon}
                  {value}
                </p>
                <p className="break-words text-[10px] font-black uppercase leading-tight" style={{ color: 'var(--muted)' }}>
                  {label}
                </p>
              </div>
            ))}
          </div>

          {/* App-level progress: every lesson and game, one store (platform/appProgress.js). */}
          <div data-testid="gp-app-progress"><AppProgressPanel onNext={onNextForm} /></div>

          {/* trouble letters */}
          <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            <h2 className="text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
              {t('gpTrouble', 'Trouble letters')}
            </h2>
            {trouble.length === 0 ? (
              <p className="mt-2 font-bold" style={{ color: 'var(--muted)' }}>
                {events.length < 10 ? t('gpTroubleFew', 'Not enough play yet — check back after a few games.') : t('gpTroubleNone', 'No trouble letters right now. Nice work!')}
              </p>
            ) : (
              <div className="mt-3 flex flex-col gap-3">
                {trouble.map((tl) => {
                  const form = formOf(tl.key)
                  const tip = tipFor(tl.key, pairs, formOf, levelOf)
                  if (!form || !tip) return null
                  return (
                    <motion.div key={tl.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-3 rounded-2xl border-2 p-3" style={{ borderColor: 'var(--bad)', background: 'var(--bad-soft)' }}>
                      <span className="geez flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-3xl font-black text-white" style={{ background: 'var(--bad)' }} aria-hidden="true">
                        {form.char}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="font-black" style={{ color: 'var(--bad-ink)' }}>
                          {form.char} “{form.sound}” · {tl.correct}/{tl.seen} {t('gpCorrect', 'correct')}
                        </p>
                        <p className="text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                          {tip.text}
                        </p>
                        <div className="mt-2 flex gap-2">
                          <button type="button" onClick={() => onPractice(tip.familyId)} className={`min-h-[44px] chunk rounded-xl px-3 py-1.5 text-xs font-extrabold text-white ${FOCUS}`} style={{ background: 'var(--sky)', boxShadow: '0 3px 0 var(--sky-deep)', '--chunk-depth': '3px', outlineColor: 'var(--accent)' }}>
                            {t('gpOpenExplorer', 'Open in Explorer')}
                          </button>
                          <button type="button" onClick={() => onReplayLevel(`level-${tip.level}`)} className={`min-h-[44px] chunk rounded-xl px-3 py-1.5 text-xs font-extrabold text-white ${FOCUS}`} style={{ background: 'var(--go)', boxShadow: '0 3px 0 var(--go-deep)', '--chunk-depth': '3px', outlineColor: 'var(--sky)' }}>
                            {t('gpReplayLevel', `Replay Level ${tip.level}`, { n: tip.level })}
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Verified practice time (platform/practice.js) + teacher share. */}
          {onPracticeReport && (
            <button type="button" onClick={onPracticeReport} data-testid="open-practice-report"
              className={`chunk flex items-center justify-between gap-3 rounded-3xl border-2 p-4 text-left ${FOCUS}`}
              style={{ background: 'var(--card)', borderColor: 'var(--line)', boxShadow: '0 3px 0 var(--line)', '--chunk-depth': '3px', outlineColor: 'var(--sky)' }}>
              <span>
                <span className="block text-sm font-black">{t('prTitle', 'Practice report')}</span>
                <span className="block text-xs font-semibold" style={{ color: 'var(--muted)' }}>{t('gpPracticeHint', 'Active minutes per day, 7-day chart, send to the teacher')}</span>
              </span>
              <Flame className="h-6 w-6 shrink-0" style={{ color: 'var(--accent)' }} fill="currentColor" aria-hidden="true" />
            </button>
          )}

          <ReadingCard events={events} />
          {GAME_CARDS.some((g) => events.some((e) => e.m === g.mode && (!g.only || g.only(e)))) && (
            <Fold title={t('mpGames', 'Games')}>
              <div className="mt-1 flex flex-col gap-2">{GAME_CARDS.map((g) => <GameCard key={g.mode} events={events} {...g} />)}</div>
            </Fold>
          )}

          <ProgressReportCard />

          {/* mastery grid */}
          <Fold title={t('gpMastery', `Letter mastery · ${events.length} answers recorded`, { n: events.length })}>
            <div className="mt-3 grid grid-cols-11 gap-1.5" aria-label="Mastery of the 33 base letters">
              {FIDEL_FAMILIES.map((f) => {
                const key = `${f.id}-1`
                const stat = stats.get(key)
                return (
                  <div key={f.id} className="geez flex aspect-square items-center justify-center rounded-lg text-base font-black" style={{ background: masteryColor(stat), color: stat?.seen ? '#fff' : 'var(--muted)' }} title={stat ? `${f.name}: ${stat.correct}/${stat.seen} correct` : `${f.name}: not practiced yet`}>
                    {Array.from(f.chars)[0]}
                  </div>
                )
              })}
            </div>
            <p className="mt-2 text-xs font-semibold" style={{ color: 'var(--muted)' }}>
              {t('gpMasteryLegend', 'Green: solid · Yellow: getting there · Red: needs help · Grey: not practiced yet. Quizzes currently practice the first-order letters.')}
            </p>
          </Fold>
          </div>

          <div className={tab === 'settings' ? 'flex flex-col gap-3' : 'hidden'} data-testid="gp-panel-settings">
          {/* Settings: theme + language, deliberately behind the gate. */}
          <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            <h2 className="text-[11px] font-black uppercase tracking-widest" style={{ color: 'var(--muted)' }}>
              {t('gpSettings', 'Settings')}
            </h2>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm font-black">
                {theme === 'dark' ? <Moon className="h-5 w-5" style={{ color: 'var(--accent)' }} aria-hidden="true" /> : <Sun className="h-5 w-5" style={{ color: 'var(--accent)' }} aria-hidden="true" />}
                {t('gpTheme', 'Theme')}
              </span>
              <button
                type="button"
                onClick={() => setThemeState(toggleTheme())}
                className={`chunk rounded-xl px-4 py-2 text-sm font-extrabold ${FOCUS}`}
                style={{ background: 'var(--paper-2)', border: '2px solid var(--line)', boxShadow: '0 3px 0 var(--line)', '--chunk-depth': '3px', color: 'var(--ink)', outlineColor: 'var(--sky)' }}
              >
                {theme === 'dark' ? t('gpThemeNight', 'Night') : t('gpThemeDay', 'Daylight')}
              </button>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm font-black">
                <Globe className="h-5 w-5" style={{ color: 'var(--sky)' }} aria-hidden="true" />
                {t('langTitle', 'Language')}
              </span>
              <button
                type="button"
                onClick={() => setLangOpen(true)}
                className={`chunk rounded-xl px-4 py-2 text-sm font-extrabold ${FOCUS}`}
                style={{ background: 'var(--paper-2)', border: '2px solid var(--line)', boxShadow: '0 3px 0 var(--line)', '--chunk-depth': '3px', color: 'var(--ink)', outlineColor: 'var(--sky)' }}
              >
                <span className="geez">{PACKS[getActivePackId()].nativeName}</span>
              </button>
            </div>
            {onToggleSound && (
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="flex items-center gap-2 text-sm font-black">
                  {soundOn ? <Volume2 className="h-5 w-5" style={{ color: 'var(--go-ink)' }} aria-hidden="true" /> : <VolumeX className="h-5 w-5" style={{ color: 'var(--muted)' }} aria-hidden="true" />}
                  {t('gpSound', 'Sound')}
                </span>
                <button type="button" role="switch" aria-checked={soundOn} onClick={onToggleSound} className={`relative h-8 w-14 shrink-0 rounded-full before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] ${FOCUS}`} style={{ background: soundOn ? 'var(--go)' : 'var(--line)', outlineColor: 'var(--sky)' }}>
                  <span className="absolute top-1 h-6 w-6 rounded-full bg-white transition-all" style={{ left: soundOn ? '1.75rem' : '0.25rem' }} aria-hidden="true" />
                </button>
              </div>
            )}
          </section>

          <ProfilesCard />

          <NicknameField />

          <ReminderCard />
          <MicApprovalCard />
          <PlanCard />

          {/* Skip-ahead: shown while the journey is young enough that a
             heritage child might be grinding letters they already read. */}
          {onPlacement && learnedFamilyIds(loadJourney()).length < FIDEL_FAMILIES.length && (
            <Fold title={t('gpPlaceTitle', 'Already knows some letters?')}>
              <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--muted)' }}>
                {t('gpPlaceBody', 'A short listening check places the child on the path: each passed group of letters is credited, and the first miss ends the check. Hand the device to the child for this.')}
              </p>
              <button type="button" onClick={onPlacement} className={`chunk mt-3 rounded-xl px-4 py-2 text-sm font-extrabold text-white ${FOCUS}`} style={{ background: 'var(--sky)', boxShadow: '0 3px 0 var(--sky-deep)', '--chunk-depth': '3px' }}>
                {t('gpPlaceCta', 'Start the skip-ahead check')}
              </button>
            </Fold>
          )}

          <CommunityCard />

          <BackupCard />

          <CrashCard />

          {/* move to another phone: the child's whole progress as one small
             file (platform/progress.js) - share it out, load it on the new
             device. No server; travels over WhatsApp/AirDrop like a photo. */}
          <Fold title={t('gpMoveTitle', 'Move to another phone')}>
            <p className="mt-2 text-sm font-semibold" style={{ color: 'var(--muted)' }}>
              {t('gpMoveHint', 'Save all learning progress as one small file, send it to the new phone (WhatsApp works), then load it there.')}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => shareProgressSnapshot(fullSnapshot())} className={`min-h-[44px] chunk rounded-xl px-3 py-1.5 text-xs font-extrabold text-white ${FOCUS}`} style={{ background: 'var(--sky)', boxShadow: '0 3px 0 var(--sky-deep)', '--chunk-depth': '3px', outlineColor: 'var(--accent)' }}>
                {t('gpExport', 'Save progress file')}
              </button>
              <label className={`min-h-[44px] chunk cursor-pointer rounded-xl px-3 py-1.5 text-xs font-extrabold ${FOCUS}`} style={{ background: 'var(--paper)', border: '2px solid var(--line)', boxShadow: '0 3px 0 var(--line)', '--chunk-depth': '3px', color: 'var(--ink)' }}>
                {t('gpImport', 'Load progress file')}
                <input
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    setImportErr(false)
                    if (!f) return
                    const n = await importHouseholdFile(f)
                    if (n > 0) window.location.reload()
                    else setImportErr(true) // wrong / corrupt file: say so instead of a silent no-op
                  }}
                />
              </label>
            </div>
            {importErr && (
              <p className="mt-2 text-xs font-bold" style={{ color: 'var(--bad-ink)' }}>
                {t('gpImportBad', 'That was not a valid eGeez progress file.')}
              </p>
            )}
          </Fold>

          {/* QA unlock: open every level, island and letter without playing
             through - same as the ?unlock URL param, but reachable on a phone.
             Reversible with the reset right below. Dev/QA builds only. */}
          {qaUnlockEnabled() && (
          <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            {!confirmUnlock ? (
              <button type="button" onClick={() => setConfirmUnlock(true)} className={`flex min-h-11 items-center gap-2 text-sm font-extrabold ${FOCUS}`} style={{ color: 'var(--go-ink)', outlineColor: 'var(--go)' }}>
                <Sparkles className="h-4 w-4" aria-hidden="true" /> {t('gpUnlockAll', 'Open everything (for testing)…')}
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm font-bold" style={{ color: 'var(--go-ink)' }}>
                  {t('gpUnlockConfirm', 'Open every level, island and letter for testing?')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    unlockEverything()
                    // Reload for the same reason reset does: the app holds the
                    // Journey in React state, so without a reload the stale live
                    // state hides (and then re-persists over) the unlock.
                    try { window.location.reload() } catch { setConfirmUnlock(false) }
                  }}
                  className={`min-h-[44px] chunk rounded-xl px-3 py-1.5 text-xs font-extrabold text-white ${FOCUS}`}
                  style={{ background: 'var(--go)', boxShadow: '0 3px 0 var(--go-deep)', '--chunk-depth': '3px', outlineColor: 'var(--sky)' }}
                >
                  {t('gpUnlockYes', 'Yes, open all')}
                </button>
                <button type="button" onClick={() => setConfirmUnlock(false)} className={`text-xs font-extrabold ${FOCUS}`} style={{ color: 'var(--muted)', outlineColor: 'var(--sky)' }}>
                  {t('gpResetNo', 'Keep it')}
                </button>
              </div>
            )}
          </section>
          )}

          {/* reset */}
          <section className="rounded-3xl border-2 p-4" style={{ background: 'var(--card)', borderColor: 'var(--line)' }}>
            {!confirmReset ? (
              <button type="button" onClick={() => setConfirmReset(true)} className={`flex min-h-11 items-center gap-2 text-sm font-extrabold ${FOCUS}`} style={{ color: 'var(--bad-ink)', outlineColor: 'var(--bad)' }}>
                <Trash2 className="h-4 w-4" aria-hidden="true" /> {t('gpReset', 'Reset all progress…')}
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm font-bold" style={{ color: 'var(--bad-ink)' }}>
                  {t('gpResetConfirm', 'Erase stars, bests, islands, and learning history?')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    // A TRUE fresh player: journey, islands, classic stars,
                    // streak/coach, hunt, plan and the learning ledger. This
                    // is the recovery path when a device carries leftover QA
                    // (?unlock) data - it must not leave anything behind.
                    clearLedger()
                    resetEverything()
                    // Reload so every screen rebuilds from the now-empty
                    // storage. The running app holds canonical progress in
                    // React state (the same reason profile switch and progress
                    // import reload) - without this the live Journey re-persists
                    // itself and the reset appears to do nothing.
                    try { window.location.reload() } catch { setConfirmReset(false) }
                  }}
                  className={`min-h-[44px] chunk rounded-xl px-3 py-1.5 text-xs font-extrabold text-white ${FOCUS}`}
                  style={{ background: 'var(--bad)', boxShadow: '0 3px 0 var(--bad-deep)', '--chunk-depth': '3px', outlineColor: 'var(--sky)' }}
                >
                  {t('gpResetYes', 'Yes, erase')}
                </button>
                <button type="button" onClick={() => setConfirmReset(false)} className={`text-xs font-extrabold ${FOCUS}`} style={{ color: 'var(--muted)', outlineColor: 'var(--sky)' }}>
                  {t('gpResetNo', 'Keep it')}
                </button>
              </div>
            )}
          </section>
          </div>

          <div className={tab === 'unlock' ? 'flex flex-col gap-3' : 'hidden'} data-testid="gp-panel-unlock">
          <GrownUpWebTrialCard onUnlocked={onTrialChange} />

          {/* paid-buyer re-entry code (1.3.3): native paid installs only */}
          {isNativePlatform() && <PaidBuyerCard />}

          {/* Buy order. Rep countries (platform/repCountries.js, web only): the
             representative code + rep list lead; elsewhere the store / card
             buy leads. Store apps never render the rep parts. */}
          {repWeb && repLead ? (
            <>
              <RepCodeCard />
              <RepresentativesList />
              <PackageOffer highlight={highlight} />
            </>
          ) : (
            <>
              <PackageOffer highlight={highlight} />
              <RepCodeCard />
              {repWeb && <RepresentativesList />}
            </>
          )}
          {repWeb && <RepRegionToggle onChange={() => setRepLead(repFirst())} />}
          </div>

          {/* In-app privacy-policy link (Apple 5.1.1(i)) + Telegram help, in the
              gated grown-ups area. Matches the published kids-app policy.
              The Telegram link never appears on the child's path. */}
          <p className="mt-2 text-center text-xs font-semibold" style={{ color: 'var(--muted)' }}>
            <a
              href={TELEGRAM_GROUP_URL}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="gp-telegram"
              onClick={(e) => {
                e.preventDefault()
                openExternalUrl(TELEGRAM_GROUP_URL)
              }}
              className={`inline-flex min-h-11 items-center px-2 text-sm font-extrabold underline ${FOCUS}`}
              style={{ color: 'var(--ink)' }}
            >
              {t('gpTelegramCta', 'Ask a question on Telegram')}
            </a>
            <span className="block px-2">{t('gpTelegramHint', 'Answers come from the eGeez team and the community. Please do not post a child’s name or other personal details.')}</span>
            <a href={privacyUrl()} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center px-2 text-sm font-extrabold underline ${FOCUS}`} style={{ color: 'var(--ink)' }}>
              {t('gpPrivacy', 'Privacy policy')}
            </a>
            <span className="block">{t('gpNoData', 'Names, progress and settings stay on this device. A grown-up can delete them here or by deleting the app.')}</span>
          </p>
        </div>
      )}
      <AnimatePresence>
        {langOpen && <LanguageSheet key="gp-lang" onClose={() => setLangOpen(false)} />}
      </AnimatePresence>
    </div>
  )
}
