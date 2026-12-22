# Voice control

Four optional features, all off until the user turns them on. They live in
`android/app/src/main/assets/app/voice/` and run on Android and iOS from the same code.

| Feature | What it does | How |
|---|---|---|
| **Count by voice** (Sesle Sayma) | The counter goes up each time the user says the active dhikr. | Two methods, chosen in the panel. **My recordings**: the user records each dhikr 2–5 times; the app matches the live microphone against those recordings (MFCC + DTW keyword spotting, `dsp.js`). Works offline and does not depend on Arabic speech recognition. **By dhikr name**: the phone's speech recognizer transcribes, and `text.js` counts how many times the dhikr's name (and known spellings / transliterations) appears. Reading every name once ("Sesimi tanıt") stores how the recognizer writes the user's pronunciation, as extra spellings. |
| **Recite aloud** (Seslendirme) | The app says the dhikr, counts each one, reports milestones (33/66/99/100/1000) by voice or vibration, announces the target and stops. | Text-to-speech (app language or Arabic) or the user's own recording; speed = TTS rate / playback rate, frequency = pause between repetitions. |
| **Voice commands** (Sesli Komutlar) | "Yeni zikir başlat 100'e kadar olsun", "en son devam ettiğim zikri başlat", "sayacı sıfırla", "görünümü değiştir", "kehribar temasına geç", "Sübhanallah 33 olsun", "istatistiklere git", "seslendirmeyi başlat", "kaç oldu", "uygulamayı kapat"… and combinations ("…ve kehribar temasına geç"). | Push-to-talk (mic button) → speech recognizer → `commands.js` parser (Turkish + English, Turkish case endings and number words) → `engine.exec`, which calls the app's own methods (`tap`, `set`, `updActive`) so haptics, milestones, stats and saving behave like a finger tap. While counting by voice in "by name" mode, a sentence starting with "Zikirci" / "Dhikrer" is taken as a command. |
| **Hand sounds** (El Sesleri) | Snap, clap, knock × 1/2/3 → any action (next/previous page, +1, reset, listen for a command, close the app, …). | Onset detection + spectral rules (`dsp.js SoundEvents`), improved by the user's own examples (nearest neighbour). |

## Files

- `text.js` — Turkish-aware normalisation, number words, phonetic keys, dhikr aliases, occurrence counting.
- `commands.js` — command parser.
- `dsp.js` — resampling, MFCC, DTW / subsequence DTW, keyword spotter, voice activity segmenter, clap/snap/knock detector.
- `bridge.js` — `ZKV.native`: one interface over Android (`window.ZikirVoice`), iOS (Capacitor plugin `ZikirVoice`) and the browser (Web Speech API, for desktop preview). Also the panel strings (tr/en; other languages fall back to English).
- `engine.js` — microphone ownership, counting, recitation loop, command executor, sound triggers, sample storage (IndexedDB `zikirci-voice`), settings (`localStorage` `zikirci-voice-v1`).
- `ui.js` — mic + waveform buttons, status pill, toasts, the "Sesli Kontrol" bottom sheet.
- Native: `android/.../VoiceBridge.kt` (SpeechRecognizer, on-device first; TextToSpeech; RECORD_AUDIO and the WebView's getUserMedia grant), `ios/App/App/ZikirVoicePlugin.swift` (SFSpeechRecognizer, on-device required when supported; AVSpeechSynthesizer), registered in `MainViewController.swift`.

`app.html` is generated, but `tools/gen_app.mjs` injects the hook and the script tags, so a regen keeps voice control.

## Limits worth knowing

- **One listener at a time.** The page's microphone (recordings, hand sounds) and the OS speech recognizer can't share the mic; the engine pauses one for the other (e.g. a command pauses sample counting, then resumes it).
- **Android speech recognition** stops after a pause; the engine restarts it. Some phones play a short tone at each restart. On-device recognition is used when the phone has the language; otherwise Google's recognizer (which may use the network).
- **Arabic recitation** is often mis-transcribed by Turkish speech recognition. "My recordings" is the reliable method for Arabic dhikrs.
- **Screen off**: voice features stop when the app leaves the screen (privacy and OS limits). "Keep screen on while listening" is on by default.
- **iOS** doesn't let an app close itself; "close the app" shows a note there instead.

## Tests

`npm run test:voice` — parser, DSP (synthetic audio) and an end-to-end smoke test that loads the real `app.html` in jsdom (`npm i --no-save jsdom` first; skipped without it).
On a device: Android Studio / Xcode build, then try each section of the panel.
