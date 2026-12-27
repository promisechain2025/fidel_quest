/* Teacher: approve or decline new class seats.

   A parent who joins a child to the class creates a seat that waits here.
   Until the teacher approves it, the family sees no class link and gets no
   code to connect the child's app. Shown only while classroom.enabled is on
   (the API answers 404 otherwise, and the card then stays hidden). No
   react-router here, so the root test run can load it. */
import { useCallback, useEffect, useState } from 'react'
import { UserCheck } from 'lucide-react'
import { apiFetch } from '../auth.js'
import { classroomConfig } from '../parent/parentApi.js'

const muted = { color: 'var(--muted)' }
// Local card: website/src/components.jsx imports react-router-dom, which the root test run cannot resolve.
function Card({ children }) {
  return <div className="rounded-3xl p-6 md:p-7" style={{ background: 'var(--card)', border: '1px solid var(--line)', boxShadow: '0 10px 30px -18px rgba(0,0,0,.35)' }}>{children}</div>
}
const btn = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-black disabled:opacity-60'

export default function SeatApprovals({ code, onChanged }) {
  const [on, setOn] = useState(false)
  const [seats, setSeats] = useState(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')

  useEffect(() => {
    let alive = true
    classroomConfig().then((c) => { if (alive) setOn(Boolean(c.enabled)) }).catch(() => {})
    return () => { alive = false }
  }, [])

  const base = '/api/classroom/classes/' + encodeURIComponent(code) + '/seats'
  const load = useCallback(async () => {
    try { setSeats((await apiFetch(base)).seats || []) } catch { setSeats(null) }
  }, [base])
  useEffect(() => {
    if (!on) return undefined
    load()
    const iv = setInterval(load, 30000)
    return () => clearInterval(iv)
  }, [on, load])

  if (!on || !seats) return null
  const pending = seats.filter((s) => s.seat === 'pending')
  if (!pending.length && !note) return null

  const decide = async (s, action) => {
    setBusy(s.studentId + action); setErr(''); setNote('')
    try {
      await apiFetch(base + '/' + encodeURIComponent(s.studentId) + '/' + action, { method: 'POST' })
      setNote(action === 'approve' ? s.name + ' is approved. Their family can now see the class link.' : s.name + ' was not approved. Their family does not see the class link.')
      await load()
      if (onChanged) onChanged()
    } catch (x) {
      setErr(x.message || 'That did not work. Try again.')
    } finally { setBusy('') }
  }

  return (
    <Card>
      <div data-testid="seat-approvals">
      <h3 className="flex items-center gap-2 font-black"><UserCheck className="h-5 w-5" aria-hidden="true" /> Waiting for your approval · {pending.length}</h3>
      <p className="mt-1 text-sm" style={muted}>A family that joins with your class code waits here. They see the class link and can connect their child&apos;s app only after you approve.</p>
      {pending.length > 0 && (
        <ul className="mt-3 grid gap-2">
          {pending.map((s) => (
            <li key={s.studentId} className="flex flex-wrap items-center gap-2 rounded-xl p-3" style={{ border: '1px solid var(--line)' }} data-testid="seat-pending-row">
              <span className="min-w-0 break-words font-black">{s.name}</span>
              <span className="ml-auto flex flex-wrap gap-2">
                <button type="button" className={btn} style={{ background: 'var(--go-deep)', color: '#fff', border: '2px solid var(--go-deep)' }} disabled={Boolean(busy)} onClick={() => decide(s, 'approve')} aria-label={'Approve ' + s.name}>
                  {busy === s.studentId + 'approve' ? 'Approving…' : 'Approve'}
                </button>
                <button type="button" className={btn} style={{ border: '2px solid var(--danger, #c0392b)', color: 'var(--danger, #c0392b)' }} disabled={Boolean(busy)} onClick={() => decide(s, 'decline')} aria-label={'Decline ' + s.name}>
                  {busy === s.studentId + 'decline' ? 'Declining…' : 'Decline'}
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {note && <p className="mt-2 text-sm font-bold" role="status" data-testid="seat-note">{note}</p>}
      {err && <p className="mt-2 text-sm font-bold" role="alert" style={{ color: '#c0392b' }}>{err}</p>}
      </div>
    </Card>
  )
}
