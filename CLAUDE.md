# Zikirci / Dhikrer

Dhikr counter Android app: native Kotlin shell hosting the web UI
(`webapp-handoff/Zikirci.dc.html`, a self-rendering React app) in a fullscreen WebView. See
`tools/gen_app.mjs` for the webapp→assets pipeline; re-run `node tools/gen_app.mjs .`
after editing `webapp-handoff/Zikirci.dc.html` or `tools/langs.js`, then rebuild.

## Versioning

`versionName` is semver **MAJOR.MINOR.PATCH** (e.g. `1.0.4`). Bump per release in
`android/app/build.gradle.kts`:

- **MAJOR** — main features or large changes (new native module, redesign, breaking rework).
- **MINOR** — small feature additions or notable improvements, no big rework.
- **PATCH** — plain builds, bug fixes, tweaks.

Rules:
- Bumping a higher level resets the lower ones to 0 (`1.0.9` + feature → `1.1.0`; `1.4.2` + big change → `2.0.0`).
- `versionCode` is a separate monotonic counter — **+1 on every release**, never reset (Play Store requires it to only increase).
- **All platforms share ONE version per release** — same semver name and the same build counter. Bump together:
  - `android/app/build.gradle.kts` → `versionName` + `versionCode`
  - `ios/App/App.xcodeproj/project.pbxproj` → `MARKETING_VERSION` (= `versionName`) + `CURRENT_PROJECT_VERSION` (= `versionCode`), in **both** Debug and Release configs
  - `package.json` → `version` (= `versionName`)
  - `android/wear/build.gradle.kts` → `versionName` (= `versionName`) + `versionCode` (= 100000 + `versionCode`; Play needs a distinct code per form factor)
  - `huawei/watch/entry/src/main/config.json` → `name` (= `versionName`) + `code` (= 1000000 + `versionCode`)
  - the Apple Watch target (`DhikrerWatch`, once added in Xcode) → same `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` as the iOS app
- Current: `2.0.4` / code `20`. History `1.0`–`1.5` (old 2-part scheme) maps to `1.0.0`–`1.0.5`.
- Name release APKs `Zikirci-Dhikrer-<versionName>.apk`.
- On every release, add the entry to `CHANGELOG.md` (EN) **and** `CHANGELOG.tr.md` (TR),
  including the ≤500-char Play Store / App Store "What's new" note. Also bump
  `store/release-notes.json` (`version` + per-locale `notes`, incl. `ar`) — the CI reads
  it to fill the App Store "What's New"; it only applies notes whose `version` matches the
  build, so stale notes are never shipped.
- **Publishing (CI/CD).** `.github/workflows/release.yml` (see [`.github/RELEASE_CICD.md`]):
  push a `v*` tag → phone AAB → Play `production`, Wear OS AAB → `wear:production` (both with
  What's New from `store/release-notes.json`), Huawei APK → AppGallery (`tools/agc_publish.py`,
  uploads + submits; secrets `HUAWEI_AGC_SERVICE_ACCOUNT_JSON`, `HUAWEI_PROPERTIES_BASE64`),
  iOS binary → App Store Connect, then `ios_prepare` (`tools/asc_prepare_version.py`,
  `SUBMIT=1`) waits for processing, creates the version, attaches the build, writes What's
  New + App Review notes and **submits for review**. So bump versions + notes first: a tag ships. To re-publish only iOS at
  the same versionCode after Android already shipped, run the workflow manually with
  `ios_only=true` + `publish=true` (a full re-run would fail Play's duplicate-versionCode check).
- **App Store submissions (Apple Guideline 2.1):** the **App Review Information → Notes**
  field is MANDATORY — paste `store/ios/APP_REVIEW_NOTES.md` verbatim and attach a
  screen recording made on a *physical* iPhone. An empty/thin Notes field is why our
  first submission was rejected ("Information Needed"). Keep that file in sync each
  release. Only request permissions the app actually uses (Dhikrer = notifications
  on reminder-enable, plus microphone + speech recognition when the user turns on a
  voice feature, see `docs/voice.md`); never add unused `NS*UsageDescription` keys to
  `ios/App/App/Info.plist` — an unused purpose string is a 5.1.1 rejection.
- The settings footer version (`t.dev`) is **auto-stamped** by `tools/gen_app.mjs` from
  `versionName` on every regen — don't hand-edit `v…` in `langs.js`/`webapp` `t.dev`;
  bump `build.gradle.kts` and re-run `node tools/gen_app.mjs .`.

## Build

JDK 21, `./gradlew :app:assembleRelease`. Release signed with `android/zikirci-release.jks`.

## Store assets (per platform × per language: tr/en/ar)

`store/` is split by platform, with a single-source shared layer:

```
store/shared/copy.json   ← ALL localized copy (brand, dhikr names, hero headlines,
                            feature-graphic text, both stores' listing text). Edit HERE.
store/shared/store-icon-{512,1024}.png   ← icon: 512 (Play), 1024 no-alpha (App Store)
store/android/<lang>/    heroes + framed + feature-graphic-1024x500.png · LISTING.md · RELEASE.md
store/ios/<lang>/        heroes + framed · LISTING.md · RELEASE.md
store/watchos/           placeholder for watch store assets (the apps exist: docs/watch.md)
```

Rule: shared/edit-once copy lives in `copy.json`; platform-specific output (frames,
dimensions, feature graphic) lives under its platform. Adding Huawei = a new
`store/huawei/` reusing android assets + `copy.json`. **iOS differs from Android:** no
hardware volume-key counting (`docs/ios.md`) → iOS drops the volume hero, adds a lock
hero; no feature graphic (Play-only); iPhone frame; App Store 6.5" size (1284×2778 —
the 6.5" slot rejects 6.9" 1290×2796; accepted sizes are 1242×2688 / 1284×2778).

Pipeline (from repo root, after `node tools/gen_app.mjs .`). `PLATFORM` env selects
android (default) or ios; each writes under `store/<platform>/<lang>/`:
1. `[PLATFORM=ios] node tools/shots.mjs` — throwaway `shot.html` from `app.html`, served
   on `:8790`, captures each platform's hero screens × tr/en/ar via headless Chrome →
   `_raw/`. Which screens per platform is read from `copy.json`. `shot.html`/`_shots/`
   auto-cleaned (never ship in the APK). `all` arg captures the full 15-screen gallery.
2. `[PLATFORM=ios] python3 tools/frame.py` — wraps each in a phone frame → `framed/`
   (Android punch-hole+rocker, or iPhone Dynamic Island).
3. `[PLATFORM=ios] python3 tools/hero_set.py` — composites framed screen + headline →
   `hero-<slug>.png`. Arabic headlines use Pillow's raqm (`direction='rtl'`), no reshaping.
4. `python3 tools/store_assets.py` — icons (both sizes) + per-language Play feature
   graphics (logo tile, localized name + title + slogan; Arabic RTL). Reads `copy.json`.

`tools/hero.py` / `tools/hero_caption.py` are the older TR-only / nano-banana-band flow,
superseded by `hero_set.py`. Legacy Play screenshots sit in `store/android/_legacy-screenshots/`.

## Voice control

`android/app/src/main/assets/app/voice/*.js` (committed, NOT generated) adds counting by
voice, recitation, spoken commands and clap/snap triggers on top of the generated UI.
`gen_app.mjs` hooks them in (`window.__zkApp=this` in `componentDidMount` + `<script>`
tags), so a regen keeps them. Native parts: `VoiceBridge.kt` (Android, `window.ZikirVoice`)
and `ios/App/App/ZikirVoicePlugin.swift` (registered in `MainViewController`). Tests:
`npm run test:voice`. Details and limits: `docs/voice.md`. ONE voice button (`ui.js`): tap = the
default chosen in the menu (`cfg.ui.tap`, default "ask" → the 4-card menu), hold = always the
menu, tap while anything runs = stop all. The app's Settings tab gets a "Sesli Kontrol" card
injected by `ui.js` (it opens the full voice settings).
Natural (neural) voices for recitation: `voice/tts-gallery.js` + `voice/g2p.js` + `voice/tts/`
(catalogue, previews, lexicons), native `OfflineTts.kt` / `ios/App/OfflineTts`. Run
`sh tools/tts/fetch-sherpa.sh` once before building either platform. Details: `docs/offline-tts.md`.

## New-version reminder

`assets/app/update.js` (committed, injected by `gen_app.mjs` with `window.ZK_VERSION`) asks the
store once a day: App Store lookup on iOS, Google Play In-App Updates on Android
(`ZikirNative.checkUpdate`, needs a Play install — debug/sideloaded builds never prompt). Notes
come from `docs/version.json`, which `gen_app.mjs` writes from `store/release-notes.json` when its
`version` matches the build; it goes live on dhikrer.fxerkan.com when main is merged, so regen
after bumping the release notes. Test on a real Android phone without wiping the store app:
`./gradlew -PdevSuffix :app:installDebug` (installs `com.fxerkan.dhikrer.dev`).

## Watch apps

Wear OS (`android/wear/`, Compose) and Apple Watch (`ios/App/DhikrerWatch/`, SwiftUI) count
offline and sync both ways with the phone through `assets/app/sync.js` (committed, injected
by `gen_app.mjs`) and native glue: `WearSync.kt` (`window.ZikirWear`, Data Layer) and
`ios/App/App/ZikirWatchPlugin.swift` (WatchConnectivity). Each watch op has a unique id and
the phone applies it once, so counts never double. The watch core rules exist twice
(`android/wear/.../core/*.kt`, `ios/App/DhikrerWatch/Core.swift`): change both together.
Wear OS must share the phone's applicationId and signing key. The Apple Watch Xcode target
is added once on the Mac (steps in `docs/watch.md`). Huawei Watch GT: `huawei/watch/`
(lite-wearable JS, third copy of the core rules in `common/core.js`) plus
`android/app/src/huawei/java/HuaweiLink.kt`, built only when `android/huawei.properties`
exists; messages there stay under 1 KB (`WatchPacket.kt` / `common/packet.js`). Settings > Watch
card: `assets/app/watch-card.js`. Tests: `npm run test:watch`, `./gradlew :wear:test`.

## Roadmap (planned, not yet built)

Bluetooth headset integration ·
statistics home-screen widget · dhikr sharing. Full list lives in `README.md`.

Note: Full Arabic (RTL) UI is done — Arabic strings live in `tools/langs.js` `ar`,
`gen_app.mjs` un-disables the `ar` option in the built `app.html`, and RTL renders.
