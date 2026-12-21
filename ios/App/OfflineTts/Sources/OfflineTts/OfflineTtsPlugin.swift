import Foundation
import AVFoundation
import Capacitor
import SherpaOnnxC

/// Downloadable offline neural voices (Piper/VITS through sherpa-onnx), registered as "ZikirTts".
///
/// Same interface as Android's OfflineTts.kt. The catalogue, previews and phonemes live in the
/// page (assets/app/voice/tts-gallery.js, g2p.js). This plugin only fetches the files a user
/// chose into Application Support/tts/<id>/, and speaks the phonemes it is given.
/// Events go to JS as the "evt" listener: {kind:'dl'|'tts', type, id, ...}.
@objc(OfflineTtsPlugin)
public class OfflineTtsPlugin: CAPPlugin, CAPBridgedPlugin, URLSessionDataDelegate {
    public let identifier = "OfflineTtsPlugin"
    public let jsName = "ZikirTts"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "available", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "installed", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "download", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "speak", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise)
    ]

    private let work = DispatchQueue(label: "zikir.tts")
    private var engine: OpaquePointer?
    private var loaded: String?
    private var gen = 0
    private let audio = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private var attached = false

    private lazy var root: URL = {
        let u = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("tts")
        try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
        var v = u; var r = URLResourceValues(); r.isExcludedFromBackup = true; try? v.setResourceValues(r) // re-downloadable
        return u
    }()
    private func dir(_ id: String) -> URL { root.appendingPathComponent(id.replacingOccurrences(of: "/", with: "_")) }

    private func evt(_ kind: String, _ type: String, _ id: String, _ extra: [String: Any] = [:]) {
        var d: [String: Any] = ["kind": kind, "type": type, "id": id]
        extra.forEach { d[$0] = $1 }
        notifyListeners("evt", data: d)
    }

    @objc func available(_ call: CAPPluginCall) { call.resolve(["value": true]) }

    @objc func installed(_ call: CAPPluginCall) {
        var out: [[String: Any]] = []
        let fm = FileManager.default
        for d in (try? fm.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? [] {
            guard let m = try? Data(contentsOf: d.appendingPathComponent("manifest.json")),
                  let o = try? JSONSerialization.jsonObject(with: m) as? [String: Any], let id = o["id"] as? String else { continue }
            let bytes = ((try? fm.contentsOfDirectory(at: d, includingPropertiesForKeys: [.fileSizeKey])) ?? [])
                .reduce(0) { $0 + ((try? $1.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0) }
            out.append(["id": id, "bytes": bytes])
        }
        call.resolve(["voices": out])
    }

    // MARK: download (resumable: a .part file continues with an HTTP Range request)

    private var session: URLSession!
    private struct Job { let id: String; let base: String; let files: [[String: Any]]; let manifest: [String: Any]; var index: Int; var before: Int64; let total: Int64; var handle: FileHandle?; var lastPct: Int }
    private var jobs: [Int: Job] = [:]           // by task identifier
    private var cancelled = Set<String>()

    @objc func download(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let base = call.getString("base"), let files = call.getArray("files") as? [[String: Any]] else { call.reject("bad voice"); return }
        if session == nil { session = URLSession(configuration: .default, delegate: self, delegateQueue: nil) }
        cancelled.remove(id)
        try? FileManager.default.createDirectory(at: dir(id), withIntermediateDirectories: true)
        let total = files.reduce(Int64(0)) { $0 + Int64(($1["size"] as? Int) ?? 0) }
        next(Job(id: id, base: base, files: files, manifest: call.options as? [String: Any] ?? [:], index: 0, before: 0, total: total, handle: nil, lastPct: -1))
        call.resolve()
    }

    private func next(_ j0: Job) {
        var j = j0
        let fm = FileManager.default
        while j.index < j.files.count {
            let name = (j.files[j.index]["name"] as? String ?? "").components(separatedBy: "/").last ?? ""
            let out = dir(j.id).appendingPathComponent(name)
            if fm.fileExists(atPath: out.path) { j.before += (try? fm.attributesOfItem(atPath: out.path)[.size] as? Int64) ?? 0; j.index += 1; continue }
            let part = out.appendingPathExtension("part")
            if !fm.fileExists(atPath: part.path) { fm.createFile(atPath: part.path, contents: nil) }
            let have = (try? fm.attributesOfItem(atPath: part.path)[.size] as? Int64) ?? 0
            var req = URLRequest(url: URL(string: j.base + name)!)
            if have > 0 { req.setValue("bytes=\(have)-", forHTTPHeaderField: "Range") }
            j.handle = try? FileHandle(forWritingTo: part)
            let task = session.dataTask(with: req)
            work.sync { jobs[task.taskIdentifier] = j }
            task.resume()
            return
        }
        let m = (try? JSONSerialization.data(withJSONObject: j.manifest)) ?? Data()
        try? m.write(to: dir(j.id).appendingPathComponent("manifest.json"))
        evt("dl", "done", j.id)
    }

    public func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        let code = (response as? HTTPURLResponse)?.statusCode ?? 0
        work.sync {
            guard var j = jobs[dataTask.taskIdentifier] else { return }
            if code == 200 { try? j.handle?.truncate(atOffset: 0) } else { _ = try? j.handle?.seekToEnd() }
            jobs[dataTask.taskIdentifier] = j
        }
        completionHandler(code == 200 || code == 206 ? .allow : .cancel)
    }

    public func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        var emitPct: (String, Int, Int64)?
        work.sync {
            guard var j = jobs[dataTask.taskIdentifier] else { return }
            if cancelled.contains(j.id) { dataTask.cancel(); return }
            j.handle?.write(data)
            let done = j.before + Int64((try? j.handle?.offset()) ?? 0)
            let pct = j.total > 0 ? Int(done * 100 / j.total) : 0
            if pct != j.lastPct { j.lastPct = pct; emitPct = (j.id, pct, done) }
            jobs[dataTask.taskIdentifier] = j
        }
        if let (id, pct, done) = emitPct { evt("dl", "progress", id, ["pct": pct, "done": done]) }
    }

    public func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard var j = work.sync(execute: { jobs.removeValue(forKey: task.taskIdentifier) }) else { return }
        try? j.handle?.close(); j.handle = nil
        let name = (j.files[j.index]["name"] as? String ?? "").components(separatedBy: "/").last ?? ""
        let out = dir(j.id).appendingPathComponent(name), part = out.appendingPathExtension("part")
        let size = Int64((j.files[j.index]["size"] as? Int) ?? 0)
        let got = (try? FileManager.default.attributesOfItem(atPath: part.path)[.size] as? Int64) ?? 0
        let code = (task.response as? HTTPURLResponse)?.statusCode ?? 0
        if error != nil || !(code == 200 || code == 206) || (size > 0 && got != size) {
            evt("dl", cancelled.contains(j.id) ? "cancelled" : "error", j.id, ["error": error?.localizedDescription ?? "HTTP \(code)"])
            return
        }
        try? FileManager.default.moveItem(at: part, to: out)
        j.before += got; j.index += 1
        next(j)
    }

    @objc func cancel(_ call: CAPPluginCall) { if let id = call.getString("id") { work.sync { _ = cancelled.insert(id) } }; call.resolve() }

    @objc func remove(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("id"); return }
        work.async {
            self.cancelled.insert(id)
            if self.loaded == id, let e = self.engine { SherpaOnnxDestroyOfflineTts(e); self.engine = nil; self.loaded = nil }
            try? FileManager.default.removeItem(at: self.dir(id))
            self.evt("dl", "removed", id)
        }
        call.resolve()
    }

    // MARK: speech

    @objc func speak(_ call: CAPPluginCall) {
        let id = call.getString("voice") ?? "", ph = call.getString("phonemes") ?? "", uid = call.getString("uid") ?? ""
        let rate = Float(call.getDouble("rate") ?? 1)
        call.resolve()
        let my = gen
        work.async {
            guard my == self.gen else { self.evt("tts", "done", uid); return }
            guard let tts = self.load(id) else { self.evt("tts", "error", uid, ["error": "load"]); return }
            var cps = ph.unicodeScalars.map { Int32($0.value) }
            var lens = [Int32(cps.count)]
            var cfg = SherpaOnnxGenerationConfig()
            cfg.speed = min(max(rate, 0.5), 2); cfg.silence_scale = 0.2
            let a: UnsafePointer<SherpaOnnxGeneratedAudio>? = cps.withUnsafeMutableBufferPointer { c in
                lens.withUnsafeMutableBufferPointer { l in
                    cfg.phoneme_codepoints = UnsafePointer(c.baseAddress); cfg.phoneme_codepoints_lens = UnsafePointer(l.baseAddress)
                    cfg.phoneme_codepoints_num_sentences = 1
                    return SherpaOnnxOfflineTtsGenerateWithConfig(tts, "", &cfg, nil, nil)
                }
            }
            guard let a = a else { self.evt("tts", "error", uid, ["error": "generate"]); return }
            let samples = Array(UnsafeBufferPointer(start: a.pointee.samples, count: Int(a.pointee.n)))
            let sr = Double(a.pointee.sample_rate)
            SherpaOnnxDestroyOfflineTtsGeneratedAudio(a)
            if my == self.gen { self.play(samples, sr, my) }
            self.evt("tts", "done", uid)
        }
    }

    private func load(_ id: String) -> OpaquePointer? {
        if loaded == id, let e = engine { return e }
        if let e = engine { SherpaOnnxDestroyOfflineTts(e); engine = nil; loaded = nil }
        let d = dir(id)
        guard let m = try? Data(contentsOf: d.appendingPathComponent("manifest.json")),
              let o = try? JSONSerialization.jsonObject(with: m) as? [String: Any],
              let model = (o["model"] as? String)?.components(separatedBy: "/").last else { return nil }
        let mp = strdup(d.appendingPathComponent(model).path), tp = strdup(d.appendingPathComponent("tokens.txt").path), pv = strdup("cpu")
        defer { free(mp); free(tp); free(pv) }
        var c = SherpaOnnxOfflineTtsConfig()
        c.model.vits.model = UnsafePointer(mp); c.model.vits.tokens = UnsafePointer(tp)
        c.model.vits.noise_scale = 0.667; c.model.vits.noise_scale_w = 0.8; c.model.vits.length_scale = 1
        c.model.num_threads = 2; c.model.provider = UnsafePointer(pv); c.max_num_sentences = 1
        guard let e = SherpaOnnxCreateOfflineTts(&c) else { return nil }
        engine = e; loaded = id
        return engine
    }

    /// Plays mono float samples and waits (on the work queue) until they finish or stop() is called.
    private func play(_ s: [Float], _ sr: Double, _ my: Int) {
        guard let fmt = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: sr, channels: 1, interleaved: false),
              let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: AVAudioFrameCount(s.count)) else { return }
        buf.frameLength = AVAudioFrameCount(s.count)
        s.withUnsafeBufferPointer { buf.floatChannelData![0].update(from: $0.baseAddress!, count: s.count) }
        let session = AVAudioSession.sharedInstance()
        if session.category != .playAndRecord { try? session.setCategory(.playback, mode: .spokenAudio) }
        try? session.setActive(true)
        if !attached { audio.attach(player); attached = true }
        audio.disconnectNodeOutput(player)
        audio.connect(player, to: audio.mainMixerNode, format: fmt)
        do { if !audio.isRunning { try audio.start() } } catch { return }
        let done = DispatchSemaphore(value: 0)
        player.scheduleBuffer(buf, at: nil, options: [], completionCallbackType: .dataPlayedBack) { _ in done.signal() }
        player.play()
        while done.wait(timeout: .now() + 0.05) == .timedOut { if my != gen { player.stop(); break } }
    }

    @objc func stop(_ call: CAPPluginCall) { gen += 1; player.stop(); call.resolve() }
}
