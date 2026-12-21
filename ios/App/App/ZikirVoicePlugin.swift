import Foundation
import UIKit
import Capacitor
import Speech
import AVFoundation

/// Voice features for the web UI (assets/app/voice), registered as "ZikirVoice".
///
/// - Speech recognition with SFSpeechRecognizer. On-device recognition is
///   required when the device supports it for the language, so speech stays on
///   the phone. A session ends after a pause; the web side restarts it.
/// - Text-to-speech with AVSpeechSynthesizer.
/// - Keep-awake while counting/reciting.
///
/// Events go to JS as plugin listeners: "stt" {type, text} and "tts" {type, id}.
@objc(ZikirVoicePlugin)
public class ZikirVoicePlugin: CAPPlugin, CAPBridgedPlugin, AVSpeechSynthesizerDelegate {
    public let identifier = "ZikirVoicePlugin"
    public let jsName = "ZikirVoice"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "sttStart", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "sttStop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopSpeak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "voices", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "keepAwake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkPermissions", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestPermissions", returnType: CAPPluginReturnPromise)
    ]

    private var synth = AVSpeechSynthesizer()
    private var sessionWasReset = true  // also replace the synthesizer made before any session existed
    private var ttsStartedAt = Date()
    private var utteranceIds: [ObjectIdentifier: String] = [:]

    private var audioEngine: AVAudioEngine?
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var lastText = ""
    private var silenceTimer: Timer?
    private var silenceSeconds: TimeInterval = 2.0
    private var initialWait: TimeInterval = 8.0
    private var ended = true

    override public func load() {
        synth.delegate = self
        NotificationCenter.default.addObserver(self, selector: #selector(didEnterBackground),
                                               name: UIApplication.didEnterBackgroundNotification, object: nil)
    }

    @objc private func didEnterBackground() {
        DispatchQueue.main.async {
            self.bridge?.webView?.evaluateJavaScript("window.ZKV&&ZKV.engine&&ZKV.engine.stopAll()", completionHandler: nil)
            self.finishRecognition(type: "end")
            self.synth.stopSpeaking(at: .immediate)
            UIApplication.shared.isIdleTimerDisabled = false
        }
    }

    // MARK: permissions

    private func micState() -> String {
        switch AVAudioSession.sharedInstance().recordPermission {
        case .granted: return "granted"
        case .denied: return "denied"
        default: return "prompt"
        }
    }

    private func speechState() -> String {
        switch SFSpeechRecognizer.authorizationStatus() {
        case .authorized: return "granted"
        case .denied, .restricted: return "denied"
        default: return "prompt"
        }
    }

    @objc override public func checkPermissions(_ call: CAPPluginCall) {
        call.resolve(["microphone": micState(), "speech": speechState()])
    }

    @objc override public func requestPermissions(_ call: CAPPluginCall) {
        AVAudioSession.sharedInstance().requestRecordPermission { _ in
            SFSpeechRecognizer.requestAuthorization { _ in
                DispatchQueue.main.async {
                    call.resolve(["microphone": self.micState(), "speech": self.speechState()])
                }
            }
        }
    }

    // MARK: speech recognition

    @objc func sttStart(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "tr-TR"
        let continuous = call.getBool("continuous") ?? false
        DispatchQueue.main.async {
            self.finishRecognition(type: nil)
            guard let recognizer = SFSpeechRecognizer(locale: Locale(identifier: lang)), recognizer.isAvailable else {
                self.emitStt("error", "")
                call.resolve()
                return
            }
            do {
                let session = AVAudioSession.sharedInstance()
                try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .allowBluetooth, .mixWithOthers])
                try session.setActive(true, options: .notifyOthersOnDeactivation)

                let req = SFSpeechAudioBufferRecognitionRequest()
                req.shouldReportPartialResults = true
                if recognizer.supportsOnDeviceRecognition { req.requiresOnDeviceRecognition = true }
                if #available(iOS 16, *) { req.addsPunctuation = false }

                let engine = AVAudioEngine()
                let input = engine.inputNode
                let format = input.outputFormat(forBus: 0)
                input.installTap(onBus: 0, bufferSize: 1024, format: format) { buf, _ in req.append(buf) }
                engine.prepare()
                try engine.start()

                self.audioEngine = engine
                self.request = req
                self.lastText = ""
                self.ended = false
                let silenceMs = call.getDouble("silenceMs") ?? 0
                self.silenceSeconds = silenceMs > 0 ? silenceMs / 1000 : (continuous ? 4.0 : 2.0)
                self.initialWait = (call.getDouble("waitMs") ?? 8000) / 1000
                self.task = recognizer.recognitionTask(with: req) { [weak self] result, error in
                    guard let self = self else { return }
                    DispatchQueue.main.async {
                        if let r = result {
                            self.lastText = r.bestTranscription.formattedString
                            if r.isFinal { self.finishRecognition(type: "final"); return }
                            self.emitStt("partial", self.lastText)
                            self.armSilenceTimer()
                        }
                        if error != nil && !self.ended { self.finishRecognition(type: self.lastText.isEmpty ? "end" : "final") }
                    }
                }
                self.armSilenceTimer(initial: true)
                call.resolve()
            } catch {
                self.finishRecognition(type: nil)
                self.emitStt("error", "")
                call.resolve()
            }
        }
    }

    @objc func sttStop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.finishRecognition(type: self.lastText.isEmpty ? "end" : "final")
            call.resolve()
        }
    }

    private func armSilenceTimer(initial: Bool = false) {
        silenceTimer?.invalidate()
        // a session that hears nothing at all ends after 8 s
        let wait = initial ? initialWait : silenceSeconds
        silenceTimer = Timer.scheduledTimer(withTimeInterval: wait, repeats: false) { [weak self] _ in
            guard let self = self else { return }
            self.finishRecognition(type: self.lastText.isEmpty ? "end" : "final")
        }
    }

    /// Stops the current session; `type` is the event to send (nil = silent).
    private func finishRecognition(type: String?) {
        silenceTimer?.invalidate(); silenceTimer = nil
        if let engine = audioEngine {
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
        }
        request?.endAudio()
        task?.cancel()
        audioEngine = nil; request = nil; task = nil
        // leave record/measurement mode, or the next spoken dhikr plays distorted
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        sessionWasReset = true
        if !ended, let t = type { emitStt(t, lastText) }
        ended = true
    }

    private func emitStt(_ type: String, _ text: String) {
        notifyListeners("stt", data: ["type": type, "text": text])
    }

    // MARK: speech

    /// Installed voices for a language ("tr", "ar-SA"...), best quality first.
    private func voicesFor(_ lang: String) -> [AVSpeechSynthesisVoice] {
        let want = lang.lowercased().replacingOccurrences(of: "_", with: "-")
        let base = String(want.split(separator: "-").first ?? "")
        let all = AVSpeechSynthesisVoice.speechVoices()
        let exact = all.filter { $0.language.lowercased() == want }
        let same = exact.isEmpty ? all.filter { $0.language.lowercased().hasPrefix(base + "-") || $0.language.lowercased() == base } : exact
        // novelty voices (Bells, Bubbles...) are not for recitation
        let novelty: Set<String> = ["com.apple.speech.synthesis.voice"]
        return same.filter { v in !novelty.contains(where: { v.identifier.hasPrefix($0) }) }
            .sorted { a, b in
                if a.quality != b.quality { return a.quality.rawValue > b.quality.rawValue }
                // Eloquence voices (Eddy, Flo...) are robotic: keep them after the natural ones
                return !a.identifier.contains("eloquence") && b.identifier.contains("eloquence")
            }
    }

    @objc func voices(_ call: CAPPluginCall) {
        let lang = call.getString("lang") ?? "tr-TR"
        let list = voicesFor(lang).map { v -> [String: Any] in
            let gender = v.gender == .female ? "female" : v.gender == .male ? "male" : ""
            var q = v.quality == .enhanced ? "enhanced" : "default"
            if #available(iOS 16.0, *), v.quality == .premium { q = "premium" }
            return ["id": v.identifier, "name": v.name, "lang": v.language, "quality": q, "gender": gender]
        }
        call.resolve(["voices": list])
    }

    @objc func speak(_ call: CAPPluginCall) {
        let text = call.getString("text") ?? ""
        let lang = call.getString("lang") ?? "tr-TR"
        let voiceId = call.getString("voice") ?? ""
        let rate = Float(call.getDouble("rate") ?? 1.0)
        let pitch = Float(call.getDouble("pitch") ?? 1.0)
        let id = call.getString("id") ?? "u"
        DispatchQueue.main.async {
            // never fall back to the phone's own language: a Turkish dhikr read by an
            // English voice is worse than silence, so say which voice is missing instead
            let voice = (voiceId.isEmpty ? nil : AVSpeechSynthesisVoice(identifier: voiceId)) ?? self.voicesFor(lang).first
            guard let v = voice else {
                print("ZikirVoice speak: no voice for \(lang)")
                self.notifyListeners("tts", data: ["type": "error", "id": id, "error": "noVoice", "lang": lang])
                call.resolve()
                return
            }
            let session = AVAudioSession.sharedInstance()
            do {
                if self.audioEngine == nil {
                    try session.setCategory(.playback, mode: .spokenAudio, options: [.duckOthers])
                } else {
                    // still listening: speak through the loudspeaker, not the earpiece
                    try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker, .allowBluetooth])
                }
                try session.setActive(true)
            } catch {
                print("ZikirVoice speak: audio session error \(error)")
            }
            let u = AVSpeechUtterance(string: text)
            u.voice = v
            let base = AVSpeechUtteranceDefaultSpeechRate
            u.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, base * rate))
            u.pitchMultiplier = min(2, max(0.5, pitch))
            u.volume = 1
            self.utteranceIds[ObjectIdentifier(u)] = id
            // a synthesizer that lived through an audio-session deactivation (after speech
            // recognition) can stay silent while still reporting start/finish: use a fresh one
            if self.sessionWasReset && !self.synth.isSpeaking {
                self.synth = AVSpeechSynthesizer(); self.synth.delegate = self; self.sessionWasReset = false
            }
            print("ZikirVoice speak: '\(text)' voice=\(v.identifier) cat=\(session.category.rawValue) route=\(session.currentRoute.outputs.map { $0.portType.rawValue }) vol=\(session.outputVolume)")
            self.synth.speak(u)
            call.resolve()
        }
    }

    @objc func stopSpeak(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.synth.stopSpeaking(at: .immediate)
            call.resolve()
        }
    }

    public func speechSynthesizer(_ s: AVSpeechSynthesizer, didStart u: AVSpeechUtterance) { self.ttsStartedAt = Date(); print("ZikirVoice tts started") }
    public func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        print(String(format: "ZikirVoice tts finished after %.2f s", Date().timeIntervalSince(ttsStartedAt)))
        ttsDone(u)
    }
    public func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel u: AVSpeechUtterance) { ttsDone(u) }

    private func ttsDone(_ u: AVSpeechUtterance) {
        let key = ObjectIdentifier(u)
        guard let id = utteranceIds.removeValue(forKey: key) else { return }
        notifyListeners("tts", data: ["type": "done", "id": id])
    }

    // MARK: misc

    @objc func keepAwake(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        DispatchQueue.main.async {
            UIApplication.shared.isIdleTimerDisabled = on
            call.resolve()
        }
    }
}
