# Zikirci for Huawei Watch GT (lite wearable)

Counter, list, statistics and settings for Huawei Watch GT 6 and other lite-wearable
watches, in the phone app's 10 themes. Counts offline and syncs both ways with the Android
phone app over Wear Engine. Protocol and design: `docs/watch.md`.

## What is here

```
build.sh                       build (+ sign) the HAP with DevEco Studio's bundled hvigor
tools/sign-env.js              throwaway signing config, so the key password never touches disk
signing/                       (gitignored) dhikrer-watch.p12, -debug.cer, -debug.p7b, .csr
entry/src/main/
  config.json                  bundleName com.fxerkan.dhikrer.watch, pages, supportLists (phone signer)
  resources/base/media/        icon.png + icon_small.png (the GT installer needs both)
  js/MainAbility/
    app.js                     loads the store at start
    common/core.js             watch rules (same as Engine.kt / Core.swift)
    common/store.js            snapshot + unsent ops in @system.storage
    common/themes.js           the phone's 10 themes (same as Themes.kt / Themes.swift)
    common/link.js             Wear Engine P2P to the phone
    common/packet.js           keeps messages under Wear Engine's 1 KB limit
    common/i18n.js             tr / en / ar / id / hi / zh
    wearengine/wearengine.js   (gitignored) Huawei's watch-side Wear Engine library
    pages/index                the whole app: counter, dhikr list, stats, settings are views of one page
```

## Rules the GT 6 enforces (learned the hard way)

`tools/watch-tests/themes.test.cjs` checks the first four.

* JS must be ASCII: write `\u00fc`, not `ü` (the installer rejects the package otherwise).
* No regex literals (JerryScript on the watch), `@system.vibrator` is called but `ohos.permission.VIBRATE` is NOT declared:
  the GT 6 installer rejects any reqPermissions (error 46 "Invalid value entered for module.abilities.permissions").
* One page only. Lite pages have no `this.$app`, each page loaded its own copy of the store and a
  page change raced the async `@system.storage` write (selected dhikr and fresh taps were lost).
  Views switch with `if="{{ view === n }}"` instead of the router.
* `onswipe` must sit on the element under the finger (the view's container); the same handler on
  the root too fires twice. An `if` element is re-created at the end of its parent, so a full-screen
  `if` layer (the bead ring) lands above the counter and swallows taps: background layers use `show`.
* Size from the real screen (`@system.device` windowWidth): GT screens are 454 or 466 px.
* A page method must not be called `render` (that name is the page's own template function).
* No page named `list` (reserved tag name). Styles bind to plain data fields
  (`style="color: {{ accent }}"`); a nested `{{ th.accent }}` is dropped. Radii as `'66px'` strings.

## Build and run

1. **DevEco Studio 6.1+** (`/Applications/DevEco-Studio.app`). Build from the command line:
   `sh huawei/watch/build.sh` → `entry/build/default/outputs/default/entry-default-unsigned.hap`.
   Signed (debug profile for the registered GT 6), with the key password from Concealer:
   `run_with_secrets names=[DHIKRER_WATCH_KEYSTORE_PASSWORD] scope */zikirci/prod/zikirci → sh huawei/watch/build.sh`.
2. **Wear Engine library**: copy `wearengine.js` from the Wear Engine lite-wearable SDK to
   `entry/src/main/js/MainAbility/wearengine/` (the hwShortcuter checkout has the same file).
3. **Previewer / simulator**: open `huawei/watch` in DevEco Studio. Previewer (right sidebar)
   renders the pages live; the device menu's *Huawei Lite Wearable Simulator* (circle 454×454)
   runs the real HAP (Run ▶). Counting, pages, themes and settings work there without a phone.
   The previewer/simulator font (`SourceHanSansSC-Regular.otf`) has no Turkish ı/İ/ğ/ş; the watch's
   HarmonyOS Sans does. On this Mac it was replaced by `HarmonyOS_Sans_SC.ttf` under the same name
   in `sdk/default/{hms,openharmony}/previewer/liteWearable/config/` (original kept as `.orig`).
4. **Phone**: `cp android/huawei.properties.example android/huawei.properties` (app id,
   watch package and watch fingerprint are already filled in), then build the Android app. The
   Huawei Health app must be installed and paired with the watch.
5. **Watch**: install the signed HAP with DevEco Assistant on the paired GT 6 (developer mode on).

## Test phone and watch together

The phone needs **2.0.3 or newer**, from Google Play or AppGallery / the release workflow
(`dhikrer-huawei-apk`). Up to 2.0.2 the Google Play build had no Huawei link, and watch apps older
than 2.0.3 accept only the release key (the watch then says "Phone not reachable", seen on
2026-12-30 with watch app 1.3.2). A `.dev` / debug build can't talk to the watch.

1. Phone, any brand but Huawei: install Huawei Health **and HMS Core**, sign in to Huawei Health, pair
   the watch, allow Huawei Health to run in the background (Huawei's requirement for these phones).
2. Update in place: Play install -> Play, AppGallery install -> AppGallery. Android refuses to install
   one over the other (different signature), and removing the app removes its counts from the phone.
3. Watch: the current HAP from this folder, opened once.
4. Phone: Settings > Watch > **Connect the watch**, allow the question from Huawei Health. The card
   shows the watch's name and "Connected".
5. Check: (a) count on the watch, the phone shows it; (b) count, change the target and pick another
   dhikr on the phone, the watch follows; (c) Bluetooth off, count on both, Bluetooth on: they add up,
   nothing twice; (d) phone app closed, count on the watch, open the phone app; (e) more than ten
   dhikrs, to use the `part` messages.

A number in brackets on the card is Huawei's result code: 8 = permission, app id or signature not
accepted, 16 = watch not connected, 206 = message not delivered (watch app closed), 200 = not installed.

## AppGallery Connect (account fxerkan, project "Dhikrer", id 101653523866270468)

| Item | Value |
|---|---|
| Android app | com.fxerkan.dhikrer, **App ID 120395043**, SHA-256: release key `41:9D:AD:6A:…:34:92` and this Mac's debug key `59:17:64:21:…:66:3A` |
| HarmonyOS app ID (watch) | Dhikrer Watch, com.fxerkan.dhikrer.watch |
| Debug certificate | "Dhikrer Watch debug", valid to 2027-12-21, from `signing/dhikrer-watch.csr` (EC P-256) |
| Debug profile | dhikrer_watch_debug → `signing/dhikrer-watch-debug.p7b`, device "Watch GT 6" |
| Wear Engine permission | **approved 2026-12-29** (applied 2026-12-22) for the phone app (Basic device information only, lightweight wearables, watch app = yes, period to 2027-12-21). HUAWEI ID capability submitted first (the product list is empty without it). Forms sent: `store/huawei/wear-engine/*.xlsx`. Result comes by email |

Watch fingerprint for the phone (`watchFingerprint`) = `<bundleName>_` + base64 of the signing key's
EC point; the command is in `android/huawei.properties.example`. A Play-installed phone app is
signed by Google's app signing key, SHA-256 `14:5E:59:D4:…:5A:31:45` (Play Console > App signing). It has
to be in AGC (Project settings > SHA-256 certificate fingerprint) next to the release key, and
`common/link.js` tries both. `supportLists` holds only the release key: Huawei documents it for watch
versions older than 10.1.3.28, newer ones use `setPeerFingerPrint`.

## Known limits

* No microphone or speech API for third-party lite-wearable apps, so no voice on GT.
* New zikirs are made on the phone (no keyboard on the watch).
* Swiping right on the counter page may leave the app (system gesture on some models).
