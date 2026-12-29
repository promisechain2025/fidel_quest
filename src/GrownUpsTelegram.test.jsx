/* Grown-ups Telegram help: the invite is hidden until the parental gate
   opens, then uses the same external-link opener as other grown-up links.
   The child's home path never sees the URL. */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import GrownUps from './GrownUps'
import { TELEGRAM_GROUP_URL } from './platform/support'
import { wordsToNumber } from './platform/numberWords'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const holdOpen = () => {
  fireEvent.pointerDown(screen.getByText('Hold me'))
  act(() => { vi.advanceTimersByTime(2100) })
}
const passGate = () => {
  holdOpen()
  const n = wordsToNumber(screen.getByTestId('gate-words').textContent)
  for (const d of String(n)) fireEvent.click(screen.getByRole('button', { name: d }))
  fireEvent.click(screen.getByRole('button', { name: 'OK' }))
}

describe('Ask a question on Telegram', () => {
  beforeEach(() => {
    localStorage.clear()
    vi.useFakeTimers()
    window.scrollTo = vi.fn()
    vi.spyOn(window, 'open').mockReturnValue(null)
  })
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('stays hidden until the parental gate opens, then opens the group', () => {
    render(<GrownUps onBack={() => {}} onPractice={() => {}} onReplayLevel={() => {}} />)
    expect(screen.queryByTestId('gp-telegram')).toBeNull()
    expect(screen.queryByText('Ask a question on Telegram')).toBeNull()
    expect(window.open).not.toHaveBeenCalled()

    passGate()
    const link = screen.getByTestId('gp-telegram')
    expect(link.getAttribute('href')).toBe(TELEGRAM_GROUP_URL)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener noreferrer')
    expect(screen.getByText(/Answers come from the eGeez team and the community/)).toBeTruthy()

    fireEvent.click(link)
    expect(window.open).toHaveBeenCalledWith(TELEGRAM_GROUP_URL, '_blank', 'noopener,noreferrer')
  })

  it('is not on the child home path', () => {
    const home = fs.readFileSync(path.join(ROOT, 'src/FidelQuestApp.jsx'), 'utf8')
    expect(home).not.toMatch(/TELEGRAM_GROUP_URL|t\.me\/\+PH0_K5YcIbYyNDQx|Ask a question on Telegram/)
  })
})
