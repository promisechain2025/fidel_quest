import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import PrayerBook from './PrayerBook'

beforeEach(() => localStorage.clear())

describe('text-only prayers', () => {
  it.each([['anqetse-birhan', 'አንቀጸ ብርሃን'], ['melkea-maryam', 'መልክዐ ማርያም'], ['melkea-iyesus', 'መልክዐ ኢየሱስ']])('%s opens from the shelf with no eye and nothing to play', (id, title) => {
    localStorage.setItem('fq.prayer.marks', '1')
    render(<PrayerBook onBack={() => {}} />)
    fireEvent.click(screen.getByTestId('book-picker'))
    fireEvent.click(screen.getByTestId(`book-${id}`))
    expect(screen.getByTestId('book-picker').textContent).toBe(title)
    expect(screen.queryByTestId('marks-toggle')).toBeNull()
    expect(screen.queryByTestId('legend')).toBeNull()
    expect(screen.queryByTestId('play')).toBeNull()
  })
})
