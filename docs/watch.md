# Watch apps

Zikirci counts on the wrist: **Wear OS** (Pixel Watch, Samsung Galaxy Watch 4 and later, Xiaomi Watch 2 / 2 Pro, OnePlus, …),
**Apple Watch**, **Huawei Watch GT** and **Xiaomi Vela** watches (see the end of this file). Every watch counts with no phone
nearby and syncs both ways when the phone is back.

## What the watch does

| | Wear OS | Apple Watch |
|---|---|---|
| Main screen = only the counter, tap anywhere = +1 | ✓ | ✓ |
| Progress ring, name, count, target | ✓ | ✓ |
| Swipe right: dhikr list (select, new, target, undo, reset) | ✓ | ✓ |
| Swipe right: statistics (today, 7 days, sync state) | ✓ | ✓ |
| Swipe right: watch settings | ✓ | ✓ |
| Rotating crown / bezel counts, turning back = undo | ✓ | Digital Crown |
| Hardware gesture | extra buttons, wrist flick | double tap (Series 9 / Ultra 2, watchOS 11) |
| Hold the counter to start the dhikr again | ✓ | ✓ |
| Voice commands (dictation) | ✓ | ✓ |
| Haptics on tap, milestones (33/66/99/100/999/1000), target | ✓ | ✓ |
| Keep the counter on screen | screen-on flag | mindfulness session (up to 1 h) |
| The phone's 10 themes, same as phone or chosen on the watch | accent colours on black (Play rule WO-V13) | full colours |
| Ring and counter button follow the screen (circle on round watches, rounded rectangle on Apple Watch); ring as a line or 33 prayer beads | ✓ | ✓ |
| Target reached / long press on the counter: "Start again?" | ✓ | ✓ |
| Works offline, two-way sync | ✓ | ✓ |

Watch-only settings: theme ("same as phone" by default, tap to go through the 10 themes),
vibrate on tap, milestone vibration, crown counting, button / double
tap counting, ring style (line or prayer beads), keep screen on. Undo is the crown turned back;
voice commands start from the dhikr list page. The dhikr list, targets and counts are shared with the phone. Text follows the
phone app's language (Turkish, English, Arabic with right-to-left layout, Indonesian, Hindi, Chinese). Voice commands on the watch understand Turkish and English.

### Voice commands on the watch

Spoken text goes through `VoiceCommands` (Kotlin `android/wear/.../core/VoiceCommands.kt`,
Swift `ios/App/DhikrerWatch/Core.swift`, same rules):
`yeni zikir salavat yüze kadar` · `sıfırla` · `hedefi 99 yap` · `geri al` · `beş ekle` ·
`sonraki` / `önceki` · `estağfirullaha geç` · `istatistiklere git` · `ayarlar` · `kaç oldu`,
and the English equivalents. The watch's own dictation does the recognition, so it needs
the watch's speech input (usually through the phone or the internet); counting itself never does.

## Sync protocol

```
phone -> watch   state  {v:1, rev, snapshot:{activeId, lang, dark, theme, accent, haptic,
                                             milestones, zikirs:[{id,name,target,count,pinned,today,week}]},
                         acked:[opId, ...]}
watch -> phone   ops    [{id, t, kind: add|reset|setTarget|select|create, zikirId, n?, to?, at?, target?, name?}, ...]
```

* The watch shows **phone snapshot + its unacknowledged ops**. Taps on one dhikr are
  merged into one open op, sealed after 1.5 s (or on page change / leaving the app);
  only sealed ops are sent, so an op id never changes meaning.
* The phone applies each op id **once** (`assets/app/sync.js`, ids kept in localStorage
  `zikirci-sync-v1`), through the same data a finger tap uses: counts stop at the target
  and each counted tap is written to the statistics log with the watch's time.
* Huawei and Xiaomi watches add `to` (the value their counter shows after the taps) and `at` (time of
  the last tap) to `add`. The phone then takes that value instead of adding the difference, unless
  the same dhikr was counted on the phone after `at`; every tap still goes to the statistics. Phone
  apps up to 2.0.4 ignore `to` and add `n`.
* The phone answers with a fresh snapshot listing the ids it applied; the watch drops them.
  Wear OS and Apple Watch send no `to`: counting on both sides while apart adds up there. A dhikr made on the watch gets a
  timestamp id, like one made on the phone.
* When the phone app is closed, native code keeps the ops (`WearSync.kt` /
  `WatchSync` in `ZikirWatchPlugin.swift`), applies them to the last snapshot so the
  watch sees the right numbers, and acknowledges them. The web app takes them on its
  next start (`takePending`) and applies them for real, with statistics.

Transport: Wear OS Data Layer data items `/zikirci/ops` (watch) and `/zikirci/state`
(phone); WatchConnectivity application context (`ops` / `state`) plus `sendMessage`
when the phone is reachable.

## Files

| Part | Path |
|---|---|
| Web side (both phones) | `android/app/src/main/assets/app/sync.js`, tests `tools/watch-tests/sync.test.cjs` |
| Android phone | `WearSync.kt` (`ZikirWear` JS interface, listener service), Manifest service, `play-services-wearable` |
| Wear OS app | `android/wear/` (Compose for Wear OS), pure core + JUnit tests in `core/` |
| iOS phone | `ios/App/App/ZikirWatchPlugin.swift` (registered in `MainViewController`, activated in `AppDelegate`) |
| Apple Watch app | `ios/App/DhikrerWatch/` (SwiftUI) |

Settings card: `assets/app/watch-card.js`. Tests: `npm run test:watch` (web), `cd android && ./gradlew :wear:test` (watch core).

## Building

### Wear OS

* Same `applicationId` (`com.fxerkan.dhikrer`) and the **same signing key** as the phone:
  the Data Layer only connects apps that match on both.
* `./gradlew :wear:installDebug` on a Wear OS emulator (Android Studio → Device Manager →
  Wear OS Large Round, API 34), paired with a phone emulator through Android Studio's
  "Pair Wearable" so the Data Layer works. The phone app must be the debug build signed
  with the same debug key.
* versionName follows the phone; versionCode = 100000 + phone versionCode (Play needs a
  distinct code per form factor). Release: `./gradlew :wear:bundleRelease`, upload to the
  same Play listing under the Wear OS form factor.
* Phones without Google Play services (Huawei) never connect a Wear OS watch; nothing breaks.

### Apple Watch (needs Xcode on the Mac)

The Swift sources are in the repo; the Xcode target is added once on the Mac:

1. Xcode → `ios/App/App.xcworkspace` → File → New → Target → watchOS → **App**,
   "Watch App for Existing iOS App", name `DhikrerWatch`, interface SwiftUI, companion
   app `App`. Bundle id becomes `com.fxerkan.dhikrer.watchkitapp`.
2. Delete the template's `ContentView.swift` and `DhikrerWatchApp.swift`; add the files
   of `ios/App/DhikrerWatch/` to the new target (Core, WatchStore, Strings,
   DhikrerWatchApp).
3. Use `ios/App/DhikrerWatch/Info.plist` as the target's Info.plist (it sets
   `WKCompanionAppBundleIdentifier` and `WKBackgroundModes = mindfulness`, needed for
   "keep the counter on screen"). Deployment target watchOS 10.
4. Same team (`96RZX28T7X`), `MARKETING_VERSION` / `CURRENT_PROJECT_VERSION` equal to the
   iOS app.
5. Run the `DhikrerWatch` scheme on a paired iPhone + Apple Watch simulator.

`ZikirWatchPlugin.swift` is already in the iOS target. WatchConnectivity is a system
framework; nothing to install.

## Limits

* Watch speech input needs the watch's dictation; Arabic dictation is unreliable, so say
  dhikr names in their Turkish spelling.
* Counting with the microphone (as on the phone) is not on the watch: mic + recognition
  drain the battery quickly and watch apps can't keep the mic open in the background.
* Apple's double tap reaches third-party apps only on Series 9 / Ultra 2 and later with
  watchOS 11. Wear OS has no general pinch gesture for apps; extra buttons and the
  accessibility wrist flicks are used instead.
* Statistics on the watch are today / 7-day totals from the phone; taps made while apart
  show up there after the next sync.

## Huawei Watch GT 6

The GT series runs Huawei's lite-wearable system (not Wear OS). The watch app is
JS/HML/CSS in `huawei/watch/` (DevEco Studio) and talks to the Android phone app through
**Wear Engine** (Huawei Health app on the phone):

* Watch: `common/core.js` is a third copy of the watch rules (op queue, tap coalescing,
  clamping, milestones); keep it in step with `Engine.kt` and `Core.swift`. `store.js` keeps
  the snapshot and unsent ops in `@system.storage`, so counting works offline.
  One page with four views: counter (tap = +1, hold = start again, swipe up/down = next/previous
  zikir), dhikr list (pick, target presets, reset), stats, settings (theme, ring style, keep screen
  on, sync). Tested in DevEco's Previewer and Huawei Lite Wearable Simulator (454×454).
* Phone: `android/app/src/huawei/java/.../HuaweiLink.kt` passes messages to `WearSync`, so
  a Huawei watch uses the same protocol as Wear OS. It is compiled only when
  `android/huawei.properties` exists, which the release workflow writes for both Google Play and AppGallery.
* Wear Engine takes at most **1 KB per message**. `WatchPacket.kt` shortens the phone's state
  (defaults left out, only the ids the watch just sent are acknowledged; about ten dhikrs fit) and
  cuts longer ones into `part` messages that `common/packet.js` joins; the watch sends its queue a
  few ops at a time.
* Pairing status: Settings > Watch card (`assets/app/watch-card.js`, Android): name, connected or
  not, last sync, and what to do when something is missing. `HuaweiLink.kt` never asks for the
  Huawei Health permission by itself, only the card's Connect button does.
* Themes: the phone's 10 themes (`common/themes.js`), same as phone or chosen in the watch
  settings, like Wear OS and Apple Watch.
* Not on GT: haptics (the GT 6 won't install apps that ask for the vibration permission),
  voice counting and spoken commands (no microphone or speech API for
  third-party lite-wearable apps), creating new zikirs on the watch (no keyboard).
* Steps to build, sign and run: `huawei/watch/README.md`. A Huawei developer account and
  the Wear Engine permission (approved by Huawei) are needed for the real watch.

## Xiaomi Vela watches (Watch S series, Redmi Watch, Smart Band)

Xiaomi Watch 2 / 2 Pro run Wear OS and use the Wear OS app. Xiaomi's own watches run Vela
and take quick apps: `xiaomi/watch/` is generated from the Huawei app by `tools/gen_vela.mjs`
(same page, rules and themes, one `.ux` file). It counts offline; phone sync over Xiaomi's
interconnect is not built yet. Build, emulator and limits: `xiaomi/watch/README.md`.
