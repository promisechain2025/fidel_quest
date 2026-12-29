/* Store-review privacy and pricing invariants for the kids app. */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

describe('store privacy and legal pages', () => {
  it('privacy and terms have no placeholders, name the operator, California, and the new contact', () => {
    const privacy = read('website/src/pages/Privacy.jsx')
    const terms = read('website/src/pages/Terms.jsx')
    const html = read('public/privacy.html')
    for (const src of [privacy, terms, html]) {
      expect(src).not.toMatch(/\[[^\]]+\]/)
      expect(src).not.toMatch(/promisechain\.net@gmail\.com/)
      expect(src).not.toMatch(/we have no servers/i)
    }
    expect(privacy).toMatch(/Yosief Weldegebriel|OPERATOR_NAME/)
    expect(terms).toMatch(/GOVERNING_LAW|California/)
    expect(privacy).toMatch(/Family Voice/)
    expect(privacy).toMatch(/hashed tag/)
    expect(privacy).not.toMatch(/\bredeem/i)
    expect(html).toMatch(/easygeezapp@gmail\.com/)
    expect(read('website/src/config.js')).toMatch(/easygeezapp@gmail\.com/)
    expect(read('website/src/config.js')).toMatch(/Yosief Weldegebriel/)
    expect(fs.existsSync(path.join(ROOT, 'website/src/pages/PrivacyAcademy.jsx'))).toBe(true)
    expect(read('website/src/App.jsx')).not.toMatch(/PrivacyAcademy/)
    expect(read('website/src/App.jsx')).toMatch(/path="\/support"/)
  })

  it('privacy pages say the Telegram group is on Telegram and the app sends nothing there', () => {
    const privacy = read('website/src/pages/Privacy.jsx')
    const html = read('public/privacy.html')
    for (const src of [privacy, html]) {
      expect(src).toMatch(/Telegram group/)
      expect(src).toMatch(/run on Telegram|run\s+on Telegram/)
      expect(src).toMatch(/Telegram(?:&apos;|')s privacy policy/)
      expect(src).toMatch(/sends nothing to Telegram/)
      expect(src).toMatch(/personal details/)
    }
    expect(read('website/src/pages/Help.jsx')).toMatch(/TELEGRAM_GROUP_URL/)
    expect(read('website/src/pages/Help.jsx')).toMatch(/rel="noopener noreferrer"/)
    expect(read('website/src/config.js')).toMatch(/https:\/\/t\.me\/\+PH0_K5YcIbYyNDQx/)
    expect(read('src/platform/support.js')).toMatch(/https:\/\/t\.me\/\+PH0_K5YcIbYyNDQx/)
    expect(read('docs/store-listing.md')).toMatch(/t\.me\/\+PH0_K5YcIbYyNDQx/)
  })

  it('the iOS privacy manifest declares no tracking and is in the Xcode target', () => {
    const manifest = read('ios/App/App/PrivacyInfo.xcprivacy')
    expect(manifest).toMatch(/<key>NSPrivacyTracking<\/key>\s*<false\/>/)
    expect(manifest).toMatch(/NSPrivacyTrackingDomains/)
    expect(manifest).toMatch(/NSPrivacyCollectedDataTypes/)
    expect(manifest).toMatch(/NSPrivacyAccessedAPICategoryUserDefaults/)
    expect(manifest).toMatch(/NSPrivacyAccessedAPICategoryFileTimestamp/)
    const pbx = read('ios/App/App.xcodeproj/project.pbxproj')
    expect(pbx).toMatch(/PrivacyInfo\.xcprivacy in Resources/)
    expect(read('ios/App/App/Info.plist')).toMatch(/Family Voice and Voice Postcards after a grown-up allows it/)
  })

  it('the store listing text does not say no in-app purchases, and UI languages omit Amharic and Tigrinya', () => {
    const listing = read('docs/store-listing.md')
    expect(listing).not.toMatch(/no in-app purchases/i)
    expect(listing).toMatch(/Free to download|free to download/)
    expect(listing).toMatch(/App text in English, German, French, Italian/)
    expect(listing).not.toMatch(/App text in English, Amharic, Tigrinya/)
    const runbook = read('APP-STORE.md')
    expect(runbook).toMatch(/free to download, first unit included/)
    expect(runbook).toMatch(/core_unlock/)
    expect(runbook).not.toMatch(/PAID UPFRONT/)
  })
})
