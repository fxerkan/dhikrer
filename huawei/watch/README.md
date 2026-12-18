# Zikirci for Huawei Watch GT (lite wearable)

Counter, list, statistics and settings for Huawei Watch GT 6 and other lite-wearable
watches. Counts offline and syncs both ways with the Android phone app over Wear Engine.
Protocol and design: `docs/watch.md`.

## What is here

```
entry/src/main/
  config.json                 app id, pages (bundleName com.fxerkan.dhikrer)
  resources/base/media/icon.png
  js/default/
    app.js                    loads the store at start
    common/core.js            watch rules (same as Engine.kt / Core.swift)
    common/store.js           snapshot + unsent ops in @system.storage, haptics
    common/link.js            Wear Engine P2P to the phone
    common/i18n.js            Turkish / English
    pages/index|list|stats|settings
```

`wearengine.js` (Huawei's watch-side Wear Engine library) is not committed; you add it in
step 3.

## Build and run

1. **DevEco Studio**: New Project → Lite Wearable → Empty Ability (JS). Use the bundle
   name `com.fxerkan.dhikrer`. Replace the new project's `entry/src/main` with this folder.
2. **Simulator**: run on the Lite Wearable simulator (466×466). Counting, pages and
   settings work without a phone; the sync shows "waiting for phone".
3. **Wear Engine library**: download the Wear Engine SDK for lite wearables from
   developer.huawei.com and copy its `wearengine.js` to `js/default/wearengine.js`.
   Check that `P2pClient`, `Builder` and `Message` in `common/link.js` match its API.
4. **Signing and fingerprints** (Huawei developer account needed):
   * Apply for the Wear Engine permission for the app in the Huawei developer console.
   * Make a signing profile for the watch app in AppGallery Connect / DevEco.
   * Put the phone app's SHA-256 signing fingerprint in `PHONE_FINGERPRINT` in
     `common/link.js`.
   * Copy `android/huawei.properties.example` to `android/huawei.properties` and put the
     watch app's fingerprint in `watchFingerprint`.
5. **Phone**: build the Android app (`./gradlew :app:installDebug`) with that
   `huawei.properties` in place, so `HuaweiLink.kt` and the Wear Engine library are built
   in. The Huawei Health app must be installed and paired with the watch. Open Zikirci once
   and allow the Wear Engine permission.
6. **Watch**: install from DevEco to the paired GT 6 (developer mode on the watch).

## Known limits

* Large text: lite wearables render only some font sizes. If the counter looks small,
  change `.count` `font-size` in `pages/index/index.css` to a size the watch supports.
* No microphone or speech API for third-party lite-wearable apps, so no voice on GT.
* New zikirs are made on the phone (no keyboard on the watch).
* Swiping right on the counter page may leave the app (system gesture on some models).
