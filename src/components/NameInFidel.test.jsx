import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

// Capture the chain: playForm calls, and the afterVoice continuations the
// component schedules (each fires only when the test "ends" the clip).
const played = []
const waits = []
vi.mock('../platform/audioEngine', async (orig) => ({
  ...(await orig()),
  playForm: (form) => played.push(form.char),
  afterVoice: (cb) => {
    const w = { cb, cancelled: false }
    waits.push(w)
    return () => { w.cancelled = true }
  },
}))
vi.mock('./ShareCard', () => ({ shareName: vi.fn() }))
vi.mock('./ParentalGate', () => ({
  default: ({ intro, onOpen }) => (
    <div>
      <p>{intro}</p>
      <button type="button" onClick={onOpen}>gate-pass</button>
    </div>
  ),
}))

import NameInFidel from './NameInFidel'

const endClip = () => {
  const w = waits.shift()
  if (w && !w.cancelled) w.cb()
}

beforeEach(() => {
  played.length = 0
  waits.length = 0
})

describe('NameInFidel: hear the name', () => {
  it('plays each syllable only after the previous clip ends (no fixed timer)', () => {
    render(<NameInFidel onBack={() => {}} soundOn />)
    const keys = screen.getAllByTestId('name-key')
    fireEvent.click(keys[0])
    fireEvent.click(keys[1])
    fireEvent.click(keys[2])
    const typed = played.slice()
    played.length = 0
    waits.length = 0
    fireEvent.click(screen.getByLabelText('Hear the name'))
    expect(played).toEqual([typed[0]])
    endClip()
    expect(played).toEqual([typed[0], typed[1]])
    endClip()
    expect(played).toEqual(typed)
    endClip()
    expect(played).toEqual(typed) // chain ends after the last syllable
  })

  it('Clear stops a chain mid-name', () => {
    render(<NameInFidel onBack={() => {}} soundOn />)
    const keys = screen.getAllByTestId('name-key')
    fireEvent.click(keys[0])
    fireEvent.click(keys[1])
    played.length = 0
    waits.length = 0
    fireEvent.click(screen.getByLabelText('Hear the name'))
    expect(played).toHaveLength(1)
    fireEvent.click(screen.getByLabelText('Clear'))
    endClip()
    expect(played).toHaveLength(1)
  })

  it('Share my name waits for the grown-up share gate', async () => {
    const { shareName } = await import('./ShareCard')
    shareName.mockClear()
    render(<NameInFidel onBack={() => {}} soundOn />)
    fireEvent.click(screen.getAllByTestId('name-key')[0])
    fireEvent.click(screen.getByRole('button', { name: 'Share my name' }))
    expect(shareName).not.toHaveBeenCalled()
    expect(screen.getByText(/Sharing is for a grown-up/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('gate-pass'))
    expect(shareName).toHaveBeenCalledTimes(1)
  })
})
