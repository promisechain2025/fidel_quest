import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'

// The gate has its own tests; here it opens on one tap.
vi.mock('./components/ParentalGate', () => ({ default: ({ onOpen }) => <button type="button" onClick={onOpen}>open gate</button> }))

import GrownUps from './GrownUps'
import { __setPackagesFlag } from './platform/packagesFlag'

const open = (props = {}) => {
  render(<GrownUps onBack={() => {}} onPractice={() => {}} onReplayLevel={() => {}} onPlacement={() => {}} {...props} />)
  fireEvent.click(screen.getByText('open gate'))
}
const shown = (id) => !screen.getByTestId(`gp-panel-${id}`).classList.contains('hidden')

describe('Grown-ups tabs', () => {
  beforeEach(() => {
    localStorage.clear()
    window.scrollTo = vi.fn()
    Element.prototype.scrollIntoView = vi.fn()
  })
  afterEach(() => { cleanup(); __setPackagesFlag(null) })

  it('has no Unlock tab on a build with nothing to sell, even from a lock sheet', () => {
    __setPackagesFlag(false)
    open({ highlight: 'prayer' })
    expect(screen.queryByTestId('gp-tab-unlock')).toBeNull()
    expect(screen.getByTestId('gp-tab-progress').getAttribute('aria-pressed')).toBe('true')
    expect(shown('progress')).toBe(true)
  })

  it('opens on Unlock from a lock sheet, and on My progress otherwise', () => {
    __setPackagesFlag(true)
    open({ highlight: 'prayer' })
    expect(screen.getByTestId('gp-tab-unlock').getAttribute('aria-pressed')).toBe('true')
    expect(shown('unlock')).toBe(true)
    expect(shown('progress')).toBe(false)
    cleanup()
    open()
    expect(screen.getByTestId('gp-tab-unlock')).toBeTruthy()
    expect(shown('progress')).toBe(true)
    expect(shown('unlock')).toBe(false)
  })

  it('keeps half-typed text when the grown-up switches tabs', () => {
    __setPackagesFlag(false)
    open()
    fireEvent.click(screen.getByTestId('gp-tab-settings'))
    fireEvent.change(screen.getByLabelText('Community code'), { target: { value: 'DEB' } })
    fireEvent.click(screen.getByTestId('gp-tab-progress'))
    expect(shown('settings')).toBe(false)
    fireEvent.click(screen.getByTestId('gp-tab-settings'))
    expect(shown('settings')).toBe(true)
    expect(screen.getByLabelText('Community code').value).toBe('DEB')
  })
})
