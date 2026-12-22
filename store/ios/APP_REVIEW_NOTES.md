# App Store — App Review Information Notes

Paste-ready reply for the **Resolution Center** message *and* the permanent
**App Store Connect → App Review Information → Notes** field. Written in English
(the review team reads English). Answers every point of the Guideline 2.1
"Information Needed" rejection, in the same order Apple asked.

App: **Dhikrer** (`com.fxerkan.dhikrer`, Apple ID 6803203796). Keep this file in
sync every release — it is a permanent Notes field, not a one-time reply.

---

## ⚠️ You must do by hand (Apple cannot be answered by text alone)

1. **Screen recording on a physical device** — record the flow in the shot list
   below on a real iPhone running the latest iOS, then attach it in the
   Resolution Center reply. A simulator recording is NOT accepted.
2. **Confirm the device/OS list** in point 2 below matches what you actually
   tested on (edit if you tested on more/other devices).

Everything else is the copy/paste text that follows.

---

## Paste this into the Notes field / Resolution Center reply

```
Dhikrer is a simple dhikr (tasbih / prayer-bead) counter.

1) SCREEN RECORDING
A screen recording on a physical iPhone 14 (iOS 18.6.2) shows the flow: launch, count, set and reach a target (haptic), switch dhikr, change theme, language, haptics and counter design, add a reminder, open Statistics.

No account, login or deletion flow; no purchases or subscriptions; no user-generated content or social features.

Permission prompts appear only when the user turns on the feature that needs them:
- Notifications: only if the user enables a daily reminder in Settings.
- Microphone and Speech Recognition: only when the user starts an optional voice feature
  (the waveform/microphone buttons on the counter screen): counting by voice, a spoken command
  ("start a new dhikr up to 100", "switch to amber theme"), or clap/snap shortcuts.
  Speech is recognized on-device when the device supports it; recordings the user makes to
  teach the app their voice stay on the device. Nothing is uploaded by Dhikrer.
  The optional "Hey Zikirci" wake word listens only while the app is open and only after
  the user turns it on in the voice settings.
Both are shown in the recording.

2) DEVICES & OS TESTED
- iPhone 14, iOS 18.6.2 (physical device)
- iPad mini (6th gen), iPadOS 26.5.2
- iPad Air (4th gen), iPadOS 26.5.2
- iPhone 17 simulator, iOS 26 (smoke test only)

3) WHAT THE APP DOES & WHO IT IS FOR
A digital tasbih for repeating dhikr (SubhanAllah, Alhamdulillah, Allahu Akbar), replacing physical prayer beads: reliable counting, saved progress, statistics and reminders. For Muslim users of any age who want a clean, ad-free, private counter.

4) HOW TO SET UP & ACCESS THE MAIN FEATURES
No setup, login or credentials needed; fully functional at launch.

Main features:
- Counter tab: tap the large ring/button to count; it shows count, percentage,
  and remaining to the target. Long-press or the reset control clears it.
- Dhikr list tab: pick which dhikr to count; add your own custom dhikr.
- Statistics tab: daily and total counts.
- Settings tab: switch UI language (Turkish / English / Arabic), pick one of 10
  themes, and optionally set daily reminders (this is the only feature that asks for the iOS notification permission).
- Voice button (bottom right of the counter): tap for the default voice action, hold for
  the menu: count by voice, recitation with natural voices (bundled, offline), spoken
  commands, clap/snap shortcuts.
- Apple Watch app (installed with the iPhone app): counts on the wrist with or without the
  iPhone nearby, shows the same 10 themes, and syncs counts both ways with the iPhone over
  WatchConnectivity. No setup needed: open Dhikrer on the watch and tap the counter.

5) EXTERNAL SERVICES / TOOLS / PLATFORMS
The app works offline. Its only network use is a once-a-day update check: it asks the
public App Store lookup API whether a newer Dhikrer version exists and reads the release
notes from https://dhikrer.fxerkan.com/version.json. No personal data is sent.
There is NO backend server, NO account system, NO analytics, NO advertising SDK, NO tracking, NO AI service, and NO payment processor. 
All data stays on the device. Third-party code: the open-source Capacitor runtime (Haptics, Local Notifications) and sherpa-onnx for the offline voices; none sends data off the device.

6) REGIONAL DIFFERENCES
None; only the UI language (Turkish, English, Arabic) varies.

7) REGULATED INDUSTRY / PROTECTED THIRD-PARTY MATERIAL
Not applicable; the dhikr phrases are public-domain remembrance words.

CONTACT: dhikrer@fxerkan.com
```

---

## Screen-recording shot list (record on a real iPhone, ~40–60s)

Record with the device screen recorder (Control Center) — not the simulator.

1. **Launch** — open Dhikrer from the home screen; let the app fully render.
2. **Count** — tap the counter ~5–10 times; show count / % / remaining updating.
3. **Milestone** — reach the target so the haptic + ring-complete fires.
4. **Switch dhikr** — Dhikr list tab → pick a different dhikr → back to counter.
5. **Statistics** — open the Statistics tab (daily / total).
6. **Settings** — change theme, change language (show tr↔en↔ar), then enable a
   **daily reminder** so the **iOS notification permission prompt** appears on
   camera (this is the one and only permission the app ever requests).
7. End on the counter screen. No login, no paywall, no data prompts exist to show.

Keep it real-time and continuous (Apple wants the genuine flow, not a montage).

---

## Why this rejection happened & how to avoid it next time

Guideline 2.1 "Information Needed" on a **new app** is Apple's default when the
**App Review Information → Notes** field is empty or thin. It is not a bug
finding. The fix is: always ship the Notes text above with the first submission
of any new app (and re-confirm it on major updates). See `RELEASE.md` step 8.
