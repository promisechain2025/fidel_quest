import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

vi.mock('./ParentalGate', () => ({
  default: ({ intro, onOpen }) => (
    <div>
      <p>{intro}</p>
      <button type="button" onClick={onOpen}>gate-pass</button>
    </div>
  ),
}))

const listVoices = vi.fn(async () => [{ id: 'v1', name: 'Grandma', count: 3 }])
const deleteVoice = vi.fn(async () => {})
vi.mock('../platform/voicePack', () => ({
  voiceSlots: () => [],
  LETTER_SLOT_COUNT: 0,
  GREETING_KEY: 'hi',
  recordSupported: () => false,
  listVoices: (...a) => listVoices(...a),
  deleteVoice: (...a) => deleteVoice(...a),
  activeVoiceId: () => null,
  setActiveVoice: async () => {},
  saveRecordedVoice: async () => 'v1',
  importVoiceFromText: async () => 'v1',
  exportAndShareVoice: async () => {},
  startRecorder: async () => ({}),
  normalizeClip: async (b) => b,
}))

const { default: FamilyVoice } = await import('./FamilyVoice')

beforeEach(() => {
  listVoices.mockClear()
  deleteVoice.mockClear()
})

describe('FamilyVoice grown-up gate', () => {
  it('import waits for the grown-up share gate', () => {
    render(<FamilyVoice onBack={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: 'Import a voice' }))
    expect(screen.getByText(/Sharing is for a grown-up/)).toBeInTheDocument()
  })

  it('delete waits for the grown-up share gate', async () => {
    render(<FamilyVoice onBack={() => {}} />)
    expect(await screen.findByText('Grandma')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Delete voice' }))
    expect(deleteVoice).not.toHaveBeenCalled()
    expect(screen.getByText(/Sharing is for a grown-up/)).toBeInTheDocument()
    fireEvent.click(screen.getByText('gate-pass'))
    expect(deleteVoice).toHaveBeenCalledWith('v1')
  })
})
