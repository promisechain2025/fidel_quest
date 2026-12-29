/* Whether the Grown-ups unlock card has anything to show on this build. Its own
   module so GrownUps.jsx and the card can both ask without a component file
   exporting plain functions. */
import { isNativePlatform } from './native'
import { webTrialActive } from './webTrial'

/** Dev only: ?previewUnlock=1 shows the paid-app card in a browser. */
export const previewUnlock = () => import.meta.env.DEV && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('previewUnlock') === '1'

export const unlockCardShows = () => isNativePlatform() || previewUnlock() || webTrialActive()
