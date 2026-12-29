/* Site configuration - override per deploy with Vite env vars. */
export const APP_URL = import.meta.env.VITE_APP_URL || 'https://easygeez.com/app'
export const API_URL = import.meta.env.VITE_API_URL || '' // '' = forms fall back to mailto
export const CONTACT_EMAIL = import.meta.env.VITE_CONTACT_EMAIL || 'easygeezapp@gmail.com'
/* Grown-up Telegram group. Keep in step with TELEGRAM_GROUP_URL in
   src/platform/support.js — the website does not import from the app. */
export const TELEGRAM_GROUP_URL = 'https://t.me/+PH0_K5YcIbYyNDQx'

/* Store pricing (free download + optional one-time in-app purchases).
   The first unit is included. The full course, Prayer Books and extra
   child profiles are optional one-time purchases in the App Store and
   Google Play. Extra kids profiles, bought in order, up to 6 children:
   profile_slot_2 $4.99, profile_slot_3..6 $2.49 each. The stores set the
   real prices; keep these strings in step with App Store Connect / Play
   Console. */
export const APP_PRICE = '$12.99'
export const SECOND_PROFILE_PRICE = '$4.99'
export const EXTRA_PROFILE_PRICE = '$2.49'
export const APP_STORE_URL = import.meta.env.VITE_APP_STORE_URL || 'https://apps.apple.com/app/id6789703688'
export const PLAY_STORE_URL = import.meta.env.VITE_PLAY_STORE_URL || 'https://play.google.com/store/apps/details?id=net.promisechain.fidelquest'

/* Operator shown in the footer, About, Privacy and Terms. The stores list
   this person individually. No mailing address is published. */
export const COMPANY_NAME = 'Yosief Weldegebriel'
export const OPERATOR_NAME = 'Yosief Weldegebriel'
export const GOVERNING_LAW = 'California'

/* Web trial on easygeez.com/app (src/platform/webTrial.js FREE_SESSIONS). */
export const WEB_TRIAL_SESSIONS = 3

/* Free-download pricing is the live store model. Build with
   VITE_FREE_PRICING=0 only to preview the retired paid-download page. */
export const FREE_PRICING = import.meta.env.VITE_FREE_PRICING !== '0'
export const NEW_PRICES = Object.freeze({ core: '$12.99', prayer: '$9.99', bundle: '$19.99' })
