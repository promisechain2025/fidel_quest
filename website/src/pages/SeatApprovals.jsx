/* Teacher: approve or decline new class seats.

   A parent who joins a child to the class creates a seat that waits here.
   Until the teacher approves it, the family sees no class link and gets no
   code to connect the child's app. Shown only while classroom.enabled is on
   (the API answers 404 otherwise, and the card then stays hidden). No
   react-router here, so the root test run can load it. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { UserCheck } from 'lucide-react'
import { apiFetch } from '../auth.js'
import { classroomConfig } from '../parent/parentApi.js'
import { Btn, Card, ErrorNote, OkNote, muted } from '../ui.jsx'

export default function SeatApprovals({ code, onChanged }) {
  const [on, setOn] = useState(false)
  const [seats, setSeats] = useState(null)
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  // The answered row goes away: carry the keyboard to the next one, or to the
  // result when nobody is left.
  const card = useRef(null)
  const moveOn = useRef(false)
  useEffect(() => {
    if (!moveOn.current || busy) return
    moveOn.current = false
    ;(card.current?.querySelector('li button') || card.current)?.focus()
  }, [busy, seats])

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
      moveOn.current = true
      if (onChanged) onChanged()
    } catch (x) {
      setErr(x.message || 'That did not work. Try again.')
    } finally { setBusy('') }
  }

  if (!pending.length) return <div ref={card} tabIndex={-1} className="view-heading" data-testid="seat-approvals"><Card><div data-testid="seat-note"><OkNote>{note}</OkNote></div></Card></div>
  return (
    <div ref={card} tabIndex={-1} className="view-heading"><Card data-testid="seat-approvals">
      <h3 className="flex items-center gap-2 font-black"><UserCheck className="h-5 w-5" aria-hidden="true" /> Waiting for your approval · {pending.length}</h3>
      <p className="mt-1 text-sm" style={muted}>A family that joins with your class code waits here. They see the class link and can connect their child&apos;s app only after you approve.</p>
      <ul className="mt-3 grid gap-2">
          {pending.map((s) => (
            <li key={s.studentId} className="flex flex-wrap items-center gap-2 rounded-xl p-3" style={{ border: '1px solid var(--line)' }} data-testid="seat-pending-row">
              <span className="min-w-0 break-words font-black">{s.name}</span>
              <span className="ml-auto flex flex-wrap gap-2">
                <Btn tone="go" disabled={Boolean(busy)} onClick={() => decide(s, 'approve')} aria-label={'Approve ' + s.name}>
                  {busy === s.studentId + 'approve' ? 'Approving…' : 'Approve'}
                </Btn>
                <Btn tone="danger" disabled={Boolean(busy)} onClick={() => decide(s, 'decline')} aria-label={'Decline ' + s.name}>
                  {busy === s.studentId + 'decline' ? 'Declining…' : 'Decline'}
                </Btn>
              </span>
            </li>
          ))}
        </ul>
      {note && <div className="mt-2" data-testid="seat-note"><OkNote>{note}</OkNote></div>}
      {err && <div className="mt-2"><ErrorNote>{err}</ErrorNote></div>}
    </Card></div>
  )
}
