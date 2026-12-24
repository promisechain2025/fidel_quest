# 1.4.7 release notes

Version is **1.4.7** in `package.json`, Android `versionName`, and the Xcode `MARKETING_VERSION` (Debug and Release). The Play `versionCode` fallback stays 118 and the iOS `CURRENT_PROJECT_VERSION` stays 10; CI sets both at upload time.

1.4.6 is already released on the App Store (Xcode Cloud build 198 failed with "Preparing build for App Store Connect failed"), so the next upload needs a new marketing version. Paste the notes below into App Store Connect "What's New" and the Play "Release notes".

## What changed since 1.4.6 (PR #118)
- Every letter of the alphabet has a new, clearer recorded voice, cleaned up so the voice sounds the same in every clip and background noise is removed.
- The letter audio cache is renamed from `fidel-audio-v7` to `fidel-audio-v8`, so phones and browsers that already saved the old letter sounds download the new voice instead of replaying the old one.

## What's New (Apple, English) - 67 characters
```
Every letter of the alphabet now has a new, clearer recorded voice.
```

## Release notes (Google Play, 500 character limit) - 67 characters
```
Every letter of the alphabet now has a new, clearer recorded voice.
```

## Kid-safe and store rules checklist
- Only letter audio recordings and the audio cache name change. No ads, accounts, tracking, or new purchases.
- Progress stays on the device. Nothing new is uploaded.
- Amharic and Tigrinya are never UI languages; the notes above are English store text only.
