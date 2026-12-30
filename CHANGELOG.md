# Changelog — Dhikrer (Zikirci)

All notable changes to this app are documented here. Format loosely follows
[Keep a Changelog](https://keepachangelog.com/); versions use semver
**MAJOR.MINOR.PATCH** (see [`CLAUDE.md`](CLAUDE.md)). Türkçe: [`CHANGELOG.tr.md`](CHANGELOG.tr.md).

Each release also carries a **Store release note** — plain-text, ≤500 characters — ready to
paste into the Google Play "What's new" field and the App Store "What's New" section.

---

## [2.0.4] — unreleased · versionCode 20

(2.0.3 / 19 went to Play internal testing only.)

- **New phones start in your own language.** On first start the app now opens in the phone's language
  (English when it isn't one of the app's 6), with sample dhikrs and reminders in that language.
  Until now it always opened in Turkish. Existing users see no change.
- **New: share Dhikrer** from Settings, and on Android a one-tap Google Play rating sheet that appears
  at most once every 120 days, only after a finished target.
- **Android and Wear OS builds are optimized with R8** (optimization 71%, obfuscation 73%, shrinking
  71%; Wear OS 96/98/97%). Google Play asks for at least 25% from February 2027.
- **New: Watch section in Settings** (Android): the paired watch, connected or not, last sync, and
  what to do when something is missing.
- **Huawei Watch GT syncs with the Google Play app too.** Until now only the AppGallery build had the
  link, and the watch accepted only that build's signature ("Phone not reachable").
- **Huawei sync fixes:** messages stay under Wear Engine's 1 KB limit, the phone looks for the watch
  again whenever it is opened, and the watch says when the phone app only needs to be opened. The watch also accepts Google
  Play's newer signing key.
- **Fix:** the counter preview in Settings no longer sticks out of its card while scrolling.

**Store release note:** New Watch section in Settings: see your paired watch, whether it is connected and when it last synced. Dhikrer from Google Play can now sync with Huawei Watch GT watches too, and syncing is more reliable.

## [2.0.2] — 2026-12-28 · versionCode 18

- **Wear OS: black background in all 10 themes** (Google Play Wear quality WO-V13). Each theme
  keeps its accent color and button shape; the five light themes now use light text on black.
  The phone, Apple Watch, Huawei and Xiaomi apps look the same as before.

**Store release note:** Watch app: every theme now uses a black background with your theme's accent color, easier to read and easier on the battery. Text stays fully readable with large system fonts, and the app icon shows at startup.

## [2.0.1] — 2026-12-24 · versionCode 17

- **Wear OS: nothing is cut off with a large system font** (Google Play rejected 2.0.0 for this,
  Wear quality WO-V1). Dialogs and lists scroll, labels wrap, the counter text shrinks to fit its
  circle, and the target editor has large two-column buttons.
- **Wear OS: the launcher icon on black while the app starts** (WO-V15, second rejection reason).
- **Wear OS:** the time no longer covers scrolled text, and the lists show a scroll bar.

**Store release note:** Watch app: every text stays fully readable with large system fonts, bigger buttons for setting the target, a scroll bar on the lists and the app icon at startup. Small fixes.

## [2.0.0] — 2026-12-22 · versionCode 16

- **New: voice control.** Count by voice (your own recordings or speech recognition), have the
  dhikr recited with natural voices, give spoken commands ("reset the counter", "set the target
  to 33") or start with **"Hey Zikirci"**, and use claps / finger snaps as shortcuts. One voice
  button: tap for your default, hold for the menu. Everything except speech recognition works
  offline. Details: [`docs/voice.md`](docs/voice.md).
- **New: update reminder** — the app tells you once a day when a newer version is in the store.

- **New: Zikirci on your wrist.** Count on **Wear OS** (Pixel Watch, Samsung Galaxy Watch, Xiaomi
  Watch 2, …), **Apple Watch**, **Huawei Watch GT** and **Xiaomi Vela** watches. The watch counts with
  no phone nearby; Wear OS and Apple Watch sync both ways with the phone (Huawei GT sync is waiting for
  Huawei's Wear Engine approval).
- **The phone's 10 themes on the watch** — "same as phone" by default, or pick one on the watch.
- **Ring that follows the screen** — a circle on round watches, a rounded rectangle on Apple Watch;
  shown as a line or as 33 prayer beads.
- **"Start again?"** when the target is reached, or by holding the counter.
- **Settings end with the app logo, name and version.**

| Wear OS | Apple Watch | Huawei GT | Xiaomi Vela |
| --- | --- | --- | --- |
| <img src="docs/assets/watch/framed/wearos-counter-ruby.png" width="140" alt="Wear OS counter, Ruby theme"> | <img src="docs/assets/watch/framed/applewatch-counter.png" width="140" alt="Apple Watch counter"> | <img src="docs/assets/watch/framed/huawei-beads.png" width="140" alt="Huawei GT prayer-bead ring"> | <img src="docs/assets/watch/framed/xiaomi-beads.png" width="140" alt="Xiaomi Vela prayer-bead ring"> |
| <img src="docs/assets/watch/framed/wearos-beads.png" width="140" alt="Wear OS prayer beads"> | <img src="docs/assets/watch/framed/applewatch-beads.png" width="140" alt="Apple Watch prayer beads"> | <img src="docs/assets/watch/framed/huawei-stats.png" width="140" alt="Huawei GT statistics"> | <img src="docs/assets/watch/framed/xiaomi-stats.png" width="140" alt="Xiaomi Vela statistics"> |
| <img src="docs/assets/watch/framed/wearos-restart.png" width="140" alt="Wear OS start again"> | <img src="docs/assets/watch/framed/applewatch-restart.png" width="140" alt="Apple Watch start again"> | <img src="docs/assets/watch/framed/huawei-restart.png" width="140" alt="Huawei GT start again"> | <img src="docs/assets/watch/framed/xiaomi-restart.png" width="140" alt="Xiaomi Vela start again"> |
| <img src="docs/assets/watch/framed/wearos-about.png" width="140" alt="Wear OS settings: logo and version"> | <img src="docs/assets/watch/framed/applewatch-about.png" width="140" alt="Apple Watch settings: logo and version"> | <img src="docs/assets/watch/framed/huawei-settings.png" width="140" alt="Huawei GT settings"> | <img src="docs/assets/watch/framed/xiaomi-settings.png" width="140" alt="Xiaomi Vela settings"> |

Details: [`docs/watch.md`](docs/watch.md).

**Store release note:** Big update! Voice control: count by voice, natural-voice recitation, spoken commands and "Hey Zikirci", clap/snap shortcuts. New watch apps for Apple Watch, Wear OS (Pixel, Galaxy Watch…) and Huawei Watch GT: count on your wrist, the phone's 10 themes, prayer-bead ring, "Start again?" at the target, two-way sync with the phone.

---

## [1.3.2] — 2026-09-02 · versionCode 15

- **Fixed: "Rate on Store" button did nothing on iPhone** — the App Store link was still a
  placeholder (`idTODO_APP_STORE_ID`), so tapping *Rate on Store* on iOS opened a broken page.
  It now points to Dhikrer's real App Store listing. Android was unaffected.

**Store release note:** Bug fix: on iPhone, the "Rate on Store" button now opens the app's real
App Store page instead of a broken link.

---

## [1.3.1] — 2026-08-14 · versionCode 14

- **Fixed: widget counted past the target when the app was closed** — tapping the home-screen
  widget after the app was fully closed could push the count beyond its target (e.g. 33 → 45).
  Native taps (widget and screen-off volume keys) now stop exactly at the target, just like the
  app itself.
- **Added: attention-grabbing "target completed" feedback for native taps** — reaching the target
  from the widget or the lock screen now triggers a distinct, stronger vibration pattern and a
  notification tone, clearly different from an ordinary tap, so you notice you're done.

**Store release note:** Bug fix: the home-screen widget no longer counts past your target when
the app is closed — native taps now stop exactly at the goal, matching the app. Completing a
target from the widget or lock screen now gives a distinct, stronger vibration and sound so you
clearly notice you're done.

---

## [1.3.0] — 2026-08-12 · versionCode 13

- **Added: durable data safety net** — your zikir library, settings and statistics are now
  mirrored to permanent device storage and restored automatically if the app's local data is
  ever lost (WebView eviction, reinstall, device migration). App updates already kept your data;
  this adds a second layer so it survives more cases.
- **Added: edit the target in the customize screen** — the per-zikir customize dialog now lets
  you change the Target value directly (previously name + vibration only).
- **Improved: cleaner vibration options** — Vibration style and strength now appear only when
  Vibration is turned on.
- **Added: Help & rate buttons** — Settings now has a Help & Support button and a Rate on Play
  Store button. Help & Support opens your email app with a localized subject and the app version
  pre-filled, and shows the address (dhikrer@fxerkan.com) directly.
- **Added: "Every 100" notification point** — a recurring notification at every hundred (100,
  200 … 900); the point is now clearly labelled "Every 100".
- **Improved: localized footer brand** — the Settings footer now shows the app name in the
  current language (Dhikrer / Zikirci …) with the "-er" accent.
- **Fixed: Beads (tesbih) layout on tablets** — in landscape the shortcut controls no longer
  overlap the counter.
- **Updated:** now targets Android 16 (API 36) to meet Google Play's target API level
  requirement (compile + target SDK 35 → 36).

> **Store release note (EN):**
> Your zikirs, settings and stats are now safer — backed up on-device and auto-restored if ever
> lost. You can now edit a zikir's target in the customize screen, and vibration style/strength
> show only when vibration is on. Also updated to target Android 16.

## [1.2.3] — 2026-08-11 · versionCode 11

Store presentation only — no changes to app behavior.

- Added a new Google Play hero image set: volume-key + hand, ad-free, customize, easy-to-use,
  statistics, and languages (see `store/store-screenshots/hero-*-v1.png`).
- App-name accent styling in the listing and refreshed store copy.
- New framing/hero tooling for generating listing assets.

> **Store release note (EN):**
> Fresh Play Store visuals and listing copy. No changes to how the app works — same fast,
> ad-free, private dhikr counter you already use.

## [1.2.2] — 2026-08-09 · versionCode 10

- **Fixed:** volume-key counting is now more reliable, including with the screen off.
- **Fixed:** the tap/click sound plays correctly on each count.
- **Improved:** reduced the app's background footprint (less battery/memory while idle).

> **Store release note (EN):**
> Bug fixes: more reliable volume-key counting with the screen off, correct click sound, and a
> lighter background footprint for better battery life.

## [1.2.1] — 2026-08-08 · versionCode 9

- **Added: Lock mode** — only the counter responds to taps and volume keys, preventing
  accidental counts while the phone is in your pocket.
  (Screenshot: `store/store-screenshots/04-kilit-kehribar-v1.png`.)
- **Improved: clearer statistics charts** — easier-to-read daily/weekly trends and distribution.
  (Screenshot: `store/store-screenshots/07-istatistik-okyanus-v1.png`.)

> **Store release note (EN):**
> New Lock mode keeps counting accurate in your pocket — only the counter responds. Plus
> clearer, easier-to-read statistics charts.

## [1.1.0] — versionCode 7

Google Play readiness and platform-compliance release.

- **Added:** Android App Bundle (`.aab`) build for Play distribution.
- **Updated:** targetSdk / compileSdk **35** (Android 15) to meet Play's current target-API rules.
- **Added:** edge-to-edge layout — system-bar insets are passed through to the web UI; content
  stays in the safe area, bar icon color follows the theme.
- **Changed:** removed the exact-alarm permission; reminders are now Doze-friendly inexact alarms.
- **Changed:** foreground-service type `specialUse` (was `mediaPlayback`) for screen-off
  volume-key counting — same behavior, Play-policy compliant.
- **Changed:** signing secrets moved to a gitignored `android/keystore.properties`.
- 64-bit / all-ABI, non-debuggable release, no cleartext traffic.

> **Store release note (EN):**
> Google Play–ready build: edge-to-edge Android 15 support, battery-friendly reminders, and
> compliant background counting. Same features, better platform behavior.

## [1.0.0] – [1.0.5] — foundational release series (old 2-part `1.0`–`1.5`)

The first public releases established the full app:

- **Counter** 0–999 with a thousands indicator, count up **or** down, and resume where you left off.
- **Count anywhere:** big tap button, physical **volume keys (screen-off)**, and a resizable
  **home-screen widget**.
- **Three counter designs:** Classic ring, Unified giant button, and a Tesbih (prayer-bead) ring
  with 33 / 66 / 99 divider beads.
  (Screenshots: `store/store-screenshots/01-sayac-klasik-gece-v1.png`,
  `02-tespih-zumrut-v1.png`, `03-birlesik-gul-v1.png`.)
- **Milestones:** haptics + sound at 33, 66, 99, 100, 999, 1000 — each individually toggleable.
- **My Dhikrs:** save unlimited dhikrs, per-dhikr sound & vibration, pin, reorder, swipe-to-delete.
  (Screenshot: `store/store-screenshots/06-zikirler-gece-v1.png`.)
- **Reminders:** daily notifications at the times you choose.
- **Statistics:** git-style intensity heatmap, streaks, daily/weekly/monthly trends, and a
  distribution donut — all on-device from your real counting history.
- **10 themes** (dark & light), **6 languages** (TR, EN, AR incl. RTL, ID, HI, ZH), full button
  customization (size/shape/color/position), and animation effects (ring / wave / fill / shape-morph).
  (Screenshot: `store/store-screenshots/10-arapca-rtl-gece-v1.png`.)
- **Privacy-first:** no ads, no account, no telemetry, offline-only — everything stays on-device.

> **Store release note (EN):**
> Dhikrer — a fast, ad-free, private dhikr counter. Count by tap, volume keys, or a home widget;
> Classic / Unified / Tesbih designs, milestones, reminders, on-device statistics, 10 themes,
> 6 languages with RTL.

---

## Planned (roadmap)

Not yet released — tracked here so the changelog reflects direction:

- 🎧 Bluetooth headset integration — count/control via Bluetooth earbud buttons.
- 🔊 Dhikr audio narration — spoken playback of the active dhikr.
- 📊 Statistics widget — home-screen widget for daily count, streak, and progress.
- 📤 Dhikr sharing — share dhikrs and progress with others.

[1.2.3]: #123--2026-08-11--versioncode-11
[1.2.2]: #122--2026-08-09--versioncode-10
[1.2.1]: #121--2026-08-08--versioncode-9
[1.1.0]: #110--versioncode-7
