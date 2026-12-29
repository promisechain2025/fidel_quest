/* Remembered microphone approval for Voice Postcards. A grown-up passes
   the parental gate once; later Record taps on this device skip the gate
   so the child is not blocked. Grown-ups can revoke that memory. */
export const MIC_OK_KEY = 'fq.postcard.micOk'

export function micApproved() {
  try { return localStorage.getItem(MIC_OK_KEY) === '1' } catch { return false }
}

export function rememberMic() {
  try { localStorage.setItem(MIC_OK_KEY, '1') } catch { /* session-only */ }
}

export function revokeMicApproval() {
  try { localStorage.removeItem(MIC_OK_KEY) } catch { /* ignore */ }
}
