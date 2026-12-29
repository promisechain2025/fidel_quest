import { describe, it, expect, beforeEach } from 'vitest'
import { MIC_OK_KEY, micApproved, rememberMic, revokeMicApproval } from './micApproval'

describe('microphone approval memory', () => {
  beforeEach(() => localStorage.clear())

  it('remembers and revokes the grown-up mic approval', () => {
    expect(micApproved()).toBe(false)
    rememberMic()
    expect(localStorage.getItem(MIC_OK_KEY)).toBe('1')
    expect(micApproved()).toBe(true)
    revokeMicApproval()
    expect(micApproved()).toBe(false)
  })
})
