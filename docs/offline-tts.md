# Offline neural voices for "Recite aloud" (research, then a voice gallery on Android and iOS)

Status on 2026-12-21: branch `feature/offline-tts`. It was cut from `feature/voice-control` and has `feature/voice-control` merged in at 68ba8a2. It is not merged anywhere else and has not been released.

The owner decided that the app is non-commercial, so CC BY-NC(-SA) voices are allowed. The gallery cards show no licence, repository or URL (owner's decision); licences are listed in this document and in `voices.json`.

## Recommendation

1. **Use sherpa-onnx 2.0.4 with Piper (VITS) voices that are downloaded on demand.** It is the only engine that has a usable voice in all six app languages, runs well within real time on a phone, and is Apache-2.0 with no GPL. This is now built as a **voice gallery**: 22 voices across tr, ar, en, id, hi and zh. Each has a bundled preview, and the user can download any number of them, delete them, and pick one per language. See "Voice gallery" below.
2. **Own voice: on-device cloning is not realistic today.** Keep the existing "play my recording" path, add stitched numbers, and offer cloning on a desktop as an optional extra (see "Own voice").
3. **Keep the native library out of the base app on Android.** Ship it as a Play Feature Delivery on-demand module, so that users who never use natural voices do not pay the ~10 MB. On iOS it has to be in the app, because code cannot be downloaded there.

## What was measured

### Voice models (sherpa-onnx packages on Hugging Face, `csukuangfj/vits-piper-*`)

| Lang | Voice | .onnx | Licence (dataset) | Whisper round trip* |
|---|---|---|---|---|
| tr | **tr_TR-fahrettin-medium** | 63.2 MB (int8: 18.7 MB) | **CC0** | 5/5 names correct |
| tr | tr_TR-fettah-medium | 63.2 MB | CC0 | ok |
| tr | tr_TR-dfki-medium | 63.2 MB | CC BY-NC-SA 4.0: avoid | — |
| ar | **ar_JO-clartts-medium** (rhasspy, not yet on csukuangfj) | 63.2 MB (int8: 18.7 MB) | **CC BY 4.0**; Classical Arabic with case endings | 7/11 phrases |
| ar | ar_JO-kareem-medium | 63.2 MB | unclear (the source repo has no licence) | 8/11 phrases |
| ar | ar_JO-SA_miro_V2-high-int8 | 18.6 MB | not found | 5/11 phrases |
| en | en_US-lessac-medium / libritts_r-medium | 63.2 MB | Blizzard / **CC BY 4.0** (libritts_r) | ok |
| id | id_ID-news_tts-medium | 62.9 MB | CC BY-NC-SA 4.0 | ok |
| hi | hi_IN-priyamvada / pratham / rohan-medium | 63.1 MB | CC BY-NC-SA 4.0 (rohan: IIT-M licence) | ok |
| zh | zh_CN-huayan-medium / chaowen-medium | 63.2 MB | unknown / **CC0** (chaowen) | weak (espeak's Mandarin) |

\* Whisper round trip: we synthesised each phrase, then transcribed it with whisper.cpp `small` and compared the text. Whisper is a strict and noisy judge for 1–2 word phrases. For example, "يا" is often heard as "yeah", and "Yüz" came back as "(Müzik)".

On licences, a free and ad-free app is still distributed publicly. NC-SA voices (dfki, id, hi) need a deliberate decision, and ShareAlike would also bind any model we derive from them. The clean set is Fahrettin and Fettah (CC0), clartts (CC BY, needs attribution in About), libritts_r (CC BY) and chaowen (CC0).

### Other engines we considered

| Engine | Fit |
|---|---|
| **Kokoro v1.0/1.1** | Apache-2.0, but has no tr, ar or id. The int8 package is 114 MB plus 54 MB of voices plus lexicons, and it runs slower than real time on mid-range phones (RTF of about 1–2.4 reported). Too big for this app. |
| **Nabra-82M** (Kokoro fine-tune for Arabic) | Apache-2.0, int8 83 MB, Arabic only. Worth a listening test against clartts. |
| **Supertonic-3** | 31 languages including tr, ar, id and hi, but not zh. OpenRAIL-M has use restrictions, and the vendor's future is unclear. Not chosen. |
| **Meta MMS-TTS** | CC-BY-NC 4.0 and about 145 MB per language. Not chosen. |
| KittenTTS, Matcha, PocketTTS | English or Chinese only. |

### Speed (realtime factor RTF = synthesis time ÷ audio length; lower is better)

| Where | Model | Threads | RTF | Model load |
|---|---|---|---|---|
| Mac (Apple M-series CPU) | Piper medium, all 6 languages | 1 | 0.089–0.101 | 0.5–0.8 s |
| Mac | Piper medium | 2 | 0.054–0.062 | |
| Mac | int8 (fahrettin, clartts) | 1 / 2 | 0.16 / 0.15 | 1.0 s |
| **Pixel 10 Pro XL (Tensor G5), in the app** | fahrettin-medium | 2 | **0.100–0.146** (median ≈0.11) | 0.77–0.84 s (first phrase only) |
| same | kareem-medium | 2 | 0.106–0.115 | 0.84 s |

On the phone, a one-word dhikr (about 0.6–0.9 s of audio) is ready about 70–100 ms after the request, and "Sübhanallahi ve bihamdihi, sübhanallahil azim" (2.7 s) is ready after 290 ms. One loaded model adds about 110 MB of native heap.

- **The Tensor G5 is a flagship, so these are not mid-range numbers.** We could not pin the app to the G5's mid cores: `taskset` on the app process needs root, and sherpa ships no CLI binary for Android.
- Estimate for a mid-range phone with Cortex-A7x-class cores: 2–3× slower, so RTF about 0.25–0.35. That is still about 3× faster than real time, with about 0.3 s latency for a dhikr name.
- int8 dynamic quantisation is 3.4× smaller but about 1.7× slower on ARM CPUs (Mac). On a phone it is a size-versus-speed trade we have not measured yet.

### App size

| | Before | Gallery build |
|---|---|---|
| Universal debug APK (all ABIs) | 5.0 MB | 49.1 MB |
| Android: per-device download from Play (arm64-v8a split of the AAB) | — | **+10.7 MB** for the native library (`libsherpa-onnx-jni.so` with onnxruntime statically linked: 26.5 MB raw, 10.7 MB compressed), plus about 1 MB of assets |
| iOS: `SherpaOnnxC.framework` (arm64, dynamic, onnxruntime inside) | — | **+28.4 MB installed, about 10.6 MB compressed** (gzip -9 estimate of the App Store download) |
| Bundled assets, both platforms (`voice/tts/`) | — | 3.0 MB raw: 22 previews (424 KB, 12–21 KB each, AAC 32 kbit/s), lexicons (2.5 MB, compresses to about 0.8 MB), `voices.json` (16 KB) |
| Each downloaded voice | — | 63 MB (fp32 medium), 19 MB (int8 high), 21 MB (zh x_low) |

We used `sherpa-onnx-static-link-onnxruntime-2.0.4.aar`, which is the smallest official build. Ways to shrink the library further:
- a Play Feature Delivery on-demand module (the base app stays unchanged);
- a custom onnxruntime "minimal build" with only the operators VITS uses, which typically saves 50% or more;
- dropping x86/x86_64 from sideloaded APKs.

## Phonemes: the catch with sherpa-onnx 2.x

sherpa-onnx 2.0.0 **removed espeak-ng and piper-phonemize** (k2-fsa/sherpa-onnx#4055) to become GPL-free. A Piper voice now needs the caller to pass phonemes (`GenerationConfig.phonemeCodepoints`). The voices were trained on espeak-ng IPA, so our input has to resemble it.

- We do not want to bring espeak-ng back. It is GPL-3. The repo has no licence and the app ships on the App Store, so linking GPL code would force a licence decision, and GPL-3 conflicts with App Store terms.
- In the prototype, `voice/g2p.js` (shared JS, so iOS gets it for free) does the following:
  - **Turkish:** about 60 lines of letter rules that imitate espeak-ng's Turkish output. These cover vowel allophones (ɪ ʊ ɛ æ ø œ ɔ by syllable), dark and clear l, ɟ, intervocalic ɾ, ğ, geminates and final stress, plus Turkish number words.
    - Against espeak-ng on 409 words (all the Turkish UI strings and the dhikr names), the phoneme error rate is **2.7%** (9.2% including stress marks).
    - The remaining misses are mostly English words in the strings and lexical-stress exceptions such as "dinliyorum".
    - The `tools/voice-tests/g2p.test.cjs` test pins the dhikr names to espeak's exact output.
  - **Arabic:** a hand-written IPA table for the 11 built-in phrases (`ZKV.ALIASES`). espeak-ng's own Arabic drops the long aː of "Allah" ("ʔalllhˈi") and guesses short vowels; for kareem, unvowelled "سبحان الله" came back as "صوخان الله". This matters because recitation in Arabic only reads these phrases (`engine.narrationText`).
  - **en, id, hi, ar, zh: word lexicons** in `voice/tts/lex/<lang>.txt`. `tools/tts/build-lexicon.py` builds them by running espeak-ng at dev time over:
    - the 20,000 most frequent words of each language (hermitdave/FrequencyWords, MIT);
    - common dhikr names in Latin spelling (en, id);
    - numbers 0–1000 and the thousands up to 100,000. Larger numbers are composed or read digit by digit.
    - For Chinese, every character of the list is also included, and words are segmented by longest match down to single characters.
    - The lexicons are espeak's output, i.e. data, not espeak code. They are loaded on first use.
  - **A word that is not covered makes the whole phrase fall back to the OS voice**, so recitation never goes silent. Tested: "Zzyzx qwfp" in English went to the OS voice, and the other six languages went to the neural voice.
  - Hindi dhikr names: the built-in dhikrs in Devanagari and in Latin (the Turkish defaults such as "Sübhanallah" and English spellings) are in the Hindi lexicon, read as their Devanagari form (`build-lexicon.py --hi-dhikr`). Other user-typed names outside the 20k list still fall back to the OS voice.

## Own voice (cloning) for dhikrs the user never recorded

**On a mid-range phone this is not feasible today. No offline zero-shot model covers Turkish and Arabic at a phone-friendly size under a licence a public app can use.**

| Model | Size | tr / ar | Licence | Runs on a phone? |
|---|---|---|---|---|
| Chatterbox Multilingual | 0.5B params (about 1.6 GB as q4 ONNX) | yes / yes | MIT, output is watermarked | No measurements; a browser build needs about 8 GB RAM and WebGPU |
| XTTS-v2 | ~470M | yes / yes | CPML, non-commercial | no |
| OmniVoice (k2-fsa) | 0.6B | yes / yes | CC-BY-NC | RTF 0.9–3.4 on a Snapdragon 8 Gen 3 (flagship) |
| CosyVoice3 0.5B, Qwen3-TTS 0.6B | 0.5–0.9B | no / no | Apache-2.0 | RTF about 0.6–1.1 on a flagship |
| F5-TTS, ZipVoice, PocketTTS, NeuTTS Air | 0.1–0.6B | no / no | mixed | — |

What we can do instead:

1. **Stitch the user's own recordings.** This already exists: "Ses › Kaydettiğim sesi çal" plays the user's sample of that dhikr. Extension: ask once for 0–9, the tens, "yüz" and "bin" (about 25 short clips), so that counts and milestones are spoken in the user's own voice too. It costs nothing, needs no model, and sounds natural.
2. **Clone on a desktop and ship only the audio.** The user runs Chatterbox (MIT) or XTTS on a computer with a 10–20 s sample, and generates WAVs for their dhikr list and numbers. The app imports that pack as "recordings". The phone never runs a cloning model, and nothing goes to a server. This is a niche, power-user option.
3. **Piper followed by a small voice-conversion model.** For example, convert Piper's output with an OpenVoice-v2 tone-colour converter (MIT, small) and cache the result. It is plausible on a phone, but no one has published phone quality or latency numbers. This is research, not a product step.

## Voice gallery (Android + iOS)

**What the user sees.** Settings › Sesli Kontrol › Seslendirme (with "Zikir metnini oku") has a **"Doğal sesler (cihazda)"** block:
- a language selector, which defaults to the reading language;
- one card per voice, showing its name, pitch (Kalın / Orta / İnce ses, measured), quality and size (no licence, repository name or URL);
- **Dinle**, which plays a bundled ~3 s preview: the voice reading "Sübhanallah. Elhamdülillah. 33" or the equivalent in its language, made with the app's own phonemes;
- **İndir · 63 MB**, which shows a progress bar with **İptal**; after a failure the button becomes **Tekrar dene**;
- **Kullan / ✓ Kullanılıyor** and **Sil**;
- the number and total size of downloaded voices.

Downloaded voices also appear in the normal voice picker as "Fahrettin · Doğal (cihazda)". There is no gender label: we measure pitch instead of guessing a speaker's gender from it.

| Lang | Voices (catalogue in `voice/tts/voices.json`) |
|---|---|
| tr | Fahrettin (CC0), Fettah (CC0), DFKI (CC BY-NC-SA) |
| ar | Kareem medium and low (source has no licence), Miro, Miro V2 and Dii (int8, 19 MB, OpenVoiceOS; licence not stated) |
| en | Lessac (Blizzard, non-commercial), Amy, Ryan, HFC female, HFC male (CC BY-NC-SA), Kristin (public domain), Joe (CC0), Norman (public domain) |
| id | News TTS |
| hi | Priyamvada, Pratham (CC BY-NC-SA), Rohan (IndicTTS) |
| zh | Huayan medium and x_low (licence unknown) |

**How it is built.** Everything is new files, so the parent branch's voice files are untouched apart from 3 lines in `ui.js`:
- `voice/tts-gallery.js`:
  - Builds the gallery UI and the native adapter.
  - Wraps `ZKV.native.speak`, `voices` and `stopSpeak`. For a voice id of the form `neural:<id>` it gets phonemes from `ZKV.g2p` and speaks natively; on any gap it uses the OS voice.
- Android: `OfflineTts.kt` (`window.ZikirTts`, registered in `MainActivity`).
  - Downloads from `huggingface.co/csukuangfj/<repo>/resolve/main/` into `filesDir/tts/<id>/`, resuming `.part` files with HTTP `Range`.
  - A voice counts as installed once `manifest.json` is written.
  - Plays through `AudioTrack`.
- iOS: a local SwiftPM package `ios/App/OfflineTts` containing:
  - the `SherpaOnnxC.xcframework` binary target;
  - `OfflineTtsPlugin.swift`, a Capacitor plugin `ZikirTts` registered in `MainViewController`;
  - a `URLSession` data task with `Range` resume into Application Support (excluded from backup);
  - playback through `AVAudioEngine`.
- Tools:
  - `tools/tts/build-catalog.py` downloads each voice once, reads its licence, synthesises the preview, measures pitch and writes `voices.json` plus the clips.
  - `tools/tts/build-lexicon.py` builds the lexicons.
  - `tools/tts/fetch-sherpa.sh` fetches both native libraries (gitignored) and checks their SHA-256. Run it once before building on either platform.

**Tested, 2026-12-21:**
- **Android** (Pixel 10 Pro XL; the test build was installed as `com.fxerkan.dhikrer.tts` and then uninstalled):
  - Downloaded 7 voices in parallel. Cancelled Fettah at 44% and retried: it **resumed at 45%** using `Range`.
  - Fahrettin's files were already present from the first prototype, so it completed instantly.
  - Use and Delete work. Deleting the voice that is in use clears the selection.
  - Spoke through `ZKV.engine.speak` in **tr, ar, zh, en, id and hi, all with the neural voice**. An unknown English word went to the OS voice.
  - The preview played (3.4 s clip).
- **iOS** (Simulator, GT iPhone 17 Pro, Xcode 26.3):
  - The app builds and the plugin loads.
  - Downloaded Fahrettin, Miro V2 and DFKI. Cancel works and Retry completes.
  - We could not observe a partial resume on iOS, because the cancel arrived at 0 bytes. The resume code path was exercised on Android only.
  - Speaking in tr and ar returned `done` from the native player. The preview played.
  - The simulator can't be listened to from here. **Check on a real iPhone.**
- `npm run test:voice`: 18/18.

The privacy and store review position is unchanged:
- The only network use is fetching a voice file the user chose. There is no telemetry and no upload.
- `INTERNET` is already declared.
- The `.onnx` files are data. Play forbids downloading executable code such as `.so` files, which is why the native library ships in the app.
- On iOS, App Store guideline 4.2.3 means the download size has to be shown before downloading. Every card already says "İndir · 63 MB". The app does not need these downloads to work on first launch.

## Next steps

1. **Host our own voice pack on Hugging Face** (a free model repo, e.g. `fxerkan/dhikrer-voices`). This needs the owner's account and OK. The pack would contain:
   - fahrettin and clartts as int8 (19 MB each), with sherpa metadata added and tokens with multi-codepoint entries removed. Use `tools`-style scripts: `onnx` metadata as in csukuangfj's `vits-piper.py`, plus `onnxruntime.quantization.quantize_dynamic`.
   - a `voices.json` catalogue, so new voices need no app update.
   - attribution files: CC BY for clartts.
2. Listen to clartts, kareem and Nabra-82M side by side for the 11 phrases, with the owner or a native speaker. Whisper scores are only a proxy.
3. Measure on a real mid-range phone, for example the Play test lab devices, and compare fp32 with int8.
4. Move the native library into a Play Feature Delivery on-demand module. For sideloaded or GitHub APKs, drop x86/x86_64.
5. iOS: test on a real iPhone, covering audio routing (headset, silent switch), interruptions while downloading, and app size in TestFlight.
6. Consider a larger English list (50k words) for user-typed names.
7. Own voice: record numbers once and stitch them (option 1 above).
8. Chinese: try a Matcha or Kokoro-zh voice with its own lexicon, because espeak's Mandarin is weak.
