# Release CI/CD

`.github/workflows/release.yml` builds **and publishes all stores**. Four jobs:

| Job | Runner | Does |
|---|---|---|
| `android` | ubuntu | phone + Wear OS AABs → Google Play **production** + **wear:production** (What's new from `store/release-notes.json`) |
| `huawei` | ubuntu | phone APK with the Huawei watch link → AppGallery upload + **submit for review** (`tools/agc_publish.py`) |
| `ios` | `macos-26-intel` (Xcode 26); optional `macos-26` (arm64) or `xcode-27` (Xcode 27 / iOS 27 SDK) | archive + export + upload to App Store Connect |
| `ios_prepare` | ubuntu | waits for processing, creates the App Store version, attaches the build, What's New + review notes, **submits for review** |

- **Push a semver tag** → builds + **publishes** everywhere.
  ```bash
  git tag -a v2.0.1 -m "Dhikrer 2.0.1" && git push origin v2.0.1   # example
  ```
- **Actions tab → Run workflow** (manual) → **dry run by default**: builds + signs + uploads
  the `.aab`/`.apk`/`.ipa` as workflow artifacts but does **not** touch the stores. Tick
  **publish** to upload. `ios_only` skips `android` + `huawei`; `android_only` skips the iOS jobs.
- **Test on a real phone first**: tick **publish** + **android_only** and set **play_track** to
  `internal`. Only the phone app goes to Play's internal testers, usually within minutes and with
  Google's own signature (needed to test the Huawei Watch link). Promote it to production in Play
  Console afterwards: the same versionCode can't be uploaded twice.
- **Only HUAWEI AppGallery** (its job is separate): tick **huawei_only**. Without **publish** it
  prints the review state; with it, it uploads and submits, and stops early while AppGallery
  still has the previous version in review (`gh workflow run release.yml -f huawei_only=true -f publish=true`).

### Before tagging

- Bump the version everywhere (CLAUDE.md "Versioning") and `store/release-notes.json`.
  **The marketing version must be new on every store**: App Store closes a version once it is
  live (a new build for it is refused), Play/AppGallery need a higher versionCode.
- Check no store still has the previous version **in review** (AppGallery refuses an update
  while one is under review; App Store `ios_prepare` stops if the version is not editable).

### R8 scores

Google Play asks for at least 25% optimization, obfuscation and shrinking from February 2027. The release
build prints all three for the phone and Wear OS bundles (`tools/r8_score.py`) and stops when one is under 25%.
Classes reached from JavaScript or native code are kept in `android/app/proguard-rules.pro`; add new ones there.

### When a job fails

- Use **Re-run failed jobs**, not "Re-run all": a Play job that already uploaded this
  versionCode fails on re-run (duplicate versionCode). `huawei` is a separate job for this reason.
- **iOS runner / Xcode:** default `macos-26-intel` (x64) with Xcode 26. GitHub's arm64 macOS
  runners (`macos-26`, `xcode-27`) are capacity-constrained: on 2026-12-22/23 they kept failing
  with "The job was not acquired by Runner of type hosted", while intel got a machine within a minute.
  Apple accepts Xcode 26 builds until **April 2027**; after that it requires the iOS 27 SDK
  (ITMS-90725, warning only for now). Switch with a manual run `ios_runner = xcode-27`, or for
  tag pushes `gh variable set IOS_RUNNER -b xcode-27`.
- After **all** stores have released, run `node tools/gen_app.mjs .` and commit
  `docs/version.json` to main: it triggers the in-app "update available" notice, so publishing
  it earlier would point users at a version they can't install yet.

## Where the secrets live

Master copies are in **concealer**, scope `*/zikirci/prod/zikirci`
(`mcp__concealer__list_secrets --project zikirci`). GitHub Actions can't call concealer, so
the same values must also exist as **GitHub repo secrets** (Settings → Secrets and variables
→ Actions). Ask Claude to push them from concealer, or set them by hand from the table below.

All GitHub secrets below are **set** (pushed from concealer). Master copies live in concealer.

| GitHub secret | Source (concealer secret → field) |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | `ANDROID_UPLOAD_KEYSTORE` → `keystore_base64` |
| `ANDROID_STORE_PASSWORD` | `ANDROID_UPLOAD_KEYSTORE` → `store_password` |
| `ANDROID_KEY_ALIAS` | `ANDROID_UPLOAD_KEYSTORE` → `key_alias` |
| `ANDROID_KEY_PASSWORD` | `ANDROID_UPLOAD_KEYSTORE` → `key_password` |
| `PLAY_SERVICE_ACCOUNT_JSON` | `GOOGLE_PLAY_SERVICE_ACCOUNT` → `json_key` |
| `IOS_DIST_CERT_P12_BASE64` | p12 built from `APPLE_DIST_CERT` (`cert_pem`+`private_key_pem`) |
| `IOS_DIST_CERT_PASSWORD` | `APPLE_DIST_P12_PASSWORD` |
| `IOS_PROVISION_PROFILE_BASE64` | `_credentials/apple/make_profile.py` output, base64 |
| `IOS_PROFILE_NAME` | `APPLE_DIST_CERT` → `profile_name` (`Dhikrer App Store (local)`) |
| `IOS_TEAM_ID` | `APPLE_DIST_CERT` → `team_id` (`96RZX28T7X`) |
| `ASC_KEY_ID` | `APPLE_ASC_API_KEY` → `key_id` (`T2SMCH6U9X`) |
| `ASC_ISSUER_ID` | `APPLE_ASC_API_KEY` → `issuer_id` |
| `ASC_API_KEY_BASE64` | base64 of `APPLE_ASC_API_KEY` → `p8_private_key` |
| `IOS_WATCH_PROVISION_PROFILE_BASE64` | Apple Watch app profile (`Dhikrer Watch App Store (local)`), base64 |
| `HUAWEI_AGC_SERVICE_ACCOUNT_JSON` | `HUAWEI_AGC_SERVICE_ACCOUNT` (AGC service-account key JSON) |
| `HUAWEI_PROPERTIES_BASE64` | base64 of `android/huawei.properties` (watch package + fingerprint) |

Android uses **Play App Signing**: this keystore is the *upload* key; Google re-signs with the
managed app-signing key. Tracks: phone → `production`, watch → `wear:production`.

## Rotating / rebuilding secrets

- **iOS p12** — `openssl pkcs12 -export -legacy -inkey _credentials/apple/dist.key -in _credentials/apple/dist.pem -passout pass:<APPLE_DIST_P12_PASSWORD>`
- **iOS profile** — `python3 _credentials/apple/make_profile.py` (installs to `~/Library/MobileDevice/Provisioning Profiles/`), then base64 it.
- **Play service account** — regenerate JSON key in GCP → re-invite in Play Console if the account changes.

## iOS signing note

Manual signing with our **own** distribution cert + profile (not Xcode cloud signing — it
breaks the signature; see `docs/ios.md`). Upload lands in TestFlight; promoting to the App
Store is a click in App Store Connect (or set auto-release on the version).
