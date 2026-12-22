/* Zikirci voice — engine: microphone, counting by voice, narration, spoken
 * commands and sound triggers, wired to the running app (window.__zkApp).
 *
 * Native pieces are reached through ZKV.native (see bridge.js): speech
 * recognition and text-to-speech come from the OS (Android SpeechRecognizer /
 * TextToSpeech, iOS SFSpeechRecognizer / AVSpeechSynthesizer). Recording,
 * sample matching and clap/snap detection run in the page with WebAudio, all on
 * the device. Only one listener owns the microphone at a time. */
(function (root) {
  'use strict';
  const ZKV = root.ZKV || (root.ZKV = {});
  const { dsp, commands } = ZKV;
  const KEY = 'zikirci-voice-v1';
  const LOCALE = { tr: 'tr-TR', en: 'en-US', ar: 'ar-SA', id: 'id-ID', hi: 'hi-IN', zh: 'zh-CN' };
  const TABS = ['sayac', 'kutup', 'stat', 'ayar'];
  const DESIGNS = ['klasik', 'birlesik', 'tespih'];
  const WAKE = '__wake';            // samples of the user saying "Zikirci" (wake word)
  const MIN_SAMPLES = 3;            // recordings needed per dhikr before counting by voice

  // short earcons so the user hears whether a repetition counted (high tick) or was
  // heard but not recognised (two low beeps). Kept under the segmenter's 220 ms
  // minimum so the mic never treats our own beep as speech.
  let beepCtx = null;
  function beep(freqs, ms) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      beepCtx = beepCtx || new Ctx(); if (beepCtx.state === 'suspended') beepCtx.resume();
      let t = beepCtx.currentTime;
      freqs.forEach(f => {
        const o = beepCtx.createOscillator(), g = beepCtx.createGain();
        o.frequency.value = f; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + ms / 1000);
        o.connect(g); g.connect(beepCtx.destination); o.start(t); o.stop(t + ms / 1000 + 0.02);
        t += (ms + 45) / 1000;
      });
    } catch (e) {}
  }

  const DEFAULTS = {
    count: { enabled: false, method: 'samples', sensitivity: 0.5, keepAwake: true, feedback: true, lang: 'app' },
    narrate: { source: 'tts', voiceLang: 'app', voice: {}, rate: 1, pitch: 1, format: 'name', gapMs: 1200, countUp: true, stops: 'voice', atTarget: 'voice', stopAtTarget: true },
    commands: { enabled: true, wakeWord: true, wake: false, lang: 'app' },
    stt: { offline: true },
    ai: { on: true },
    sounds: { enabled: false, map: { 'snap1': 'tab+1', 'snap2': 'tab-1', 'clap2': 'listenCommand', 'clap3': 'closeApp', 'knock1': 'increment' } },
    ui: { tap: 'ask' },
    aliases: {}
  };
  function deep(a, b) { const o = Array.isArray(a) ? a.slice() : Object.assign({}, a); for (const k in b) o[k] = (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a && typeof a[k] === 'object') ? deep(a[k], b[k]) : b[k]; return o; }
  function loadCfg() { try { return deep(DEFAULTS, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return deep(DEFAULTS, {}); } }

  // ------------------------------------------------------------ sample store (IndexedDB)
  const store = {
    db: null,
    open() {
      if (this.db) return Promise.resolve(this.db);
      return new Promise((res, rej) => {
        const r = indexedDB.open('zikirci-voice', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('samples'); r.result.createObjectStore('sounds'); };
        r.onsuccess = () => { this.db = r.result; res(this.db); };
        r.onerror = () => rej(r.error);
      });
    },
    async get(os, k) { const db = await this.open(); return new Promise(res => { const q = db.transaction(os).objectStore(os).get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); },
    async put(os, k, v) { const db = await this.open(); return new Promise(res => { const t = db.transaction(os, 'readwrite'); t.objectStore(os).put(v, k); t.oncomplete = () => res(true); t.onerror = () => res(false); }); },
    async del(os, k) { const db = await this.open(); return new Promise(res => { const t = db.transaction(os, 'readwrite'); t.objectStore(os).delete(k); t.oncomplete = () => res(true); }); },
    async all(os) { const db = await this.open(); return new Promise(res => { const out = {}; const c = db.transaction(os).objectStore(os).openCursor(); c.onsuccess = () => { const x = c.result; if (x) { out[x.key] = x.value; x.continue(); } else res(out); }; c.onerror = () => res(out); }); }
  };
  // samples: {[zikirId]: {clips:[Float32Array pcm16k], mfcc:[[Float32Array]]}}
  const toPlain = fr => fr.map(f => Array.from(f));
  const fromPlain = fr => fr.map(f => Float32Array.from(f));

  // ------------------------------------------------------------ microphone (WebAudio)
  const mic = {
    ctx: null, stream: null, node: null, src: null, sinks: new Set(), level: 0,
    async start() {
      if (this.stream) return true;
      if (ZKV.native.micPermission) { const ok = await ZKV.native.micPermission(); if (!ok) throw new Error('mic-denied'); }
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = this.ctx || new Ctx();
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      this.src = this.ctx.createMediaStreamSource(this.stream);
      // ScriptProcessor works in every WebView we ship to; 4096 frames ≈ 85 ms at 48 kHz
      this.node = this.ctx.createScriptProcessor(4096, 1, 1);
      this.node.onaudioprocess = e => {
        const pcm = dsp.resample(e.inputBuffer.getChannelData(0), this.ctx.sampleRate, 16000);
        let s = 0; for (let i = 0; i < pcm.length; i++) s += pcm[i] * pcm[i];
        this.level = Math.sqrt(s / pcm.length);
        this.sinks.forEach(fn => { try { fn(pcm); } catch (err) { console.warn(err); } });
      };
      const mute = this.ctx.createGain(); mute.gain.value = 0;
      this.src.connect(this.node); this.node.connect(mute); mute.connect(this.ctx.destination);
      return true;
    },
    stop() {
      try { this.node && (this.node.onaudioprocess = null, this.node.disconnect()); } catch (e) {}
      try { this.src && this.src.disconnect(); } catch (e) {}
      if (this.stream) this.stream.getTracks().forEach(t => t.stop());
      this.stream = this.node = this.src = null; this.level = 0;
    },
    // record n ms of 16 kHz audio (for samples / sound examples)
    async record(ms, onLevel) {
      await this.start();
      const chunks = []; let got = 0; const need = ms * 16;
      return new Promise(res => {
        const sink = pcm => { chunks.push(pcm); got += pcm.length; onLevel && onLevel(this.level, got / need); if (got >= need) { this.sinks.delete(sink); const out = new Float32Array(got); let k = 0; chunks.forEach(c => { out.set(c, k); k += c.length; }); res(out); } };
        this.sinks.add(sink);
      });
    }
  };
  // trim leading/trailing silence from a recorded clip. The cut sits above the room's own
  // noise floor (fan, street), so a late "Stop" or a noisy room never leaves seconds of hum
  // inside the template; then the loudest continuous speech stretch is kept.
  function trim(pcm) {
    const hop = 160; let peak = 0; const en = [];
    for (let i = 0; i + hop <= pcm.length; i += hop) { let s = 0; for (let j = 0; j < hop; j++) s += pcm[i + j] ** 2; const e = Math.sqrt(s / hop); en.push(e); peak = Math.max(peak, e); }
    if (!en.length) return pcm;
    const sorted = en.slice().sort((x, y) => x - y), floor = sorted[Math.floor(sorted.length * 0.2)];
    const th = Math.max(peak * 0.1, floor * 4);
    // speech runs, merging gaps shorter than 250 ms (pauses inside a dhikr)
    const runs = []; let st = -1, last = -1;
    en.forEach((e, i) => { if (e > th) { if (st < 0 || i - last > 25) { if (st >= 0) runs.push([st, last]); st = i; } last = i; } });
    if (st >= 0) runs.push([st, last]);
    if (!runs.length) return pcm;
    const loud = r => { let s = 0; for (let i = r[0]; i <= r[1]; i++) s += en[i]; return s; };
    const best = runs.reduce((x, y) => (loud(y) > loud(x) ? y : x));
    const a = Math.max(0, best[0] - 5), b = Math.min(en.length - 1, best[1] + 5);
    return pcm.slice(a * hop, (b + 1) * hop);
  }

  // ------------------------------------------------------------ engine
  const E = {
    cfg: loadCfg(),
    state: { counting: false, narrating: false, commandListening: false, soundsOn: false, lastHeard: '', error: null },
    listeners: new Set(),
    samples: {}, soundExamples: {},
    spotter: null, events: null, sttMode: null, sttSeen: 0,

    app() { return root.__zkApp || null; },
    s() { const a = this.app(); return a ? a.state : null; },
    t(k, fb) { return ZKV.i18n ? ZKV.i18n(k, (this.s() || {}).lang, fb) : (fb || k); },
    locale() { return LOCALE[(this.s() || {}).lang] || 'tr-TR'; },
    // speech-recognition language: counting by name and commands each have their own (default: app language)
    sttLang(kind) { const l = kind === 'count' ? this.cfg.count.lang : this.cfg.commands.lang; return l && l !== 'app' ? (LOCALE[l] || l) : this.locale(); },
    sttOpts(o) { return Object.assign({ offline: this.cfg.stt.offline !== false }, o); },
    save() { try { localStorage.setItem(KEY, JSON.stringify(this.cfg)); } catch (e) {} this.emit(); },
    setCfg(path, val) { const ks = path.split('.'); let o = this.cfg; while (ks.length > 1) o = o[ks.shift()]; o[ks[0]] = val; this.save(); },
    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    emit() { this.listeners.forEach(fn => { try { fn(this.state); } catch (e) {} }); },
    set(p) {
      Object.assign(this.state, p); this.emit();
      // while a voice feature runs, the headset's play/pause button controls it
      const on = !!(this.state.counting || this.state.narrating || this.state.soundsOn);
      if (on !== this._mb && ZKV.native.mediaButtons) { this._mb = on; ZKV.native.mediaButtons(on); }
    },

    async init() {
      console.log('ZKV voice cfg ' + JSON.stringify({ count: this.cfg.count, sounds: this.cfg.sounds.enabled, wake: this.cfg.commands.wake, narr: this.cfg.narrate.source }));
      const all = await store.all('samples').catch(() => ({}));
      for (const [id, v] of Object.entries(all)) this.samples[id] = { clips: v.clips || [], mfcc: (v.mfcc || []).map(fromPlain) };
      this.soundExamples = await store.all('sounds').catch(() => ({}));
      if (this.cfg.sounds.enabled) this.startSounds().catch(() => {});
      if (this.cfg.commands.wake) this.startWake().catch(() => {});
    },

    // ---------------- app actions (all go through the app's own methods, so
    // haptics, milestones, stats and persistence behave exactly as a finger tap)
    async flush() { const a = this.app(); if (a) await new Promise(r => a.setState({}, r)); },
    async tap(n, src) {
      const a = this.app(); if (!a) return;
      for (let i = 0; i < (n || 1); i++) { a._src = src || 'v'; try { a.tap(); } finally { a._src = null; } await this.flush(); }
    },
    active() { const a = this.app(); return a ? a.active() : null; },
    lastZikir() {
      const s = this.s(); if (!s) return null;
      return s.zikirs.slice().sort((x, y) => (y.lastUsed || 0) - (x.lastUsed || 0))[0] || null;
    },

    async exec(cmd) {
      const a = this.app(); if (!a) return false;
      const s = a.state;
      const say = txt => this.speakShort(txt);
      switch (cmd.type) {
        case 'newZikir': {
          const id = Date.now();
          const nz = { id, name: cmd.name || this.t('newName'), target: cmd.target || 0, count: 0, cat: 'custom', sound: 'soft', vib: { on: true, style: 'kisa', str: 'orta' }, lastUsed: Date.now() };
          a.set({ zikirs: [...s.zikirs, nz], activeId: id, tab: 'sayac', view: 'main', modal: null });
          say(nz.name + (nz.target ? ', ' + this.t('target') + ' ' + nz.target : ''));
          break;
        }
        case 'resumeLast': { const z = this.lastZikir(); if (z) { a.set({ activeId: z.id, tab: 'sayac', view: 'main' }); say(z.name + ', ' + z.count); } break; }
        case 'selectZikir': {
          a.set({ activeId: cmd.id, tab: 'sayac', view: 'main' });
          if (cmd.target != null) { await this.flush(); a.updActive({ target: cmd.target }); }
          say(cmd.name); break;
        }
        case 'reset': a.updActive({ count: 0 }); say(this.t('resetDone')); break;
        case 'increment': await this.tap(cmd.n || 1); break;
        case 'decrement': { const z = a.active(); a.updActive({ count: Math.max(0, z.count - (cmd.n || 1)) }); break; }
        case 'setTarget': a.updActive({ target: cmd.n }); say(cmd.n ? this.t('target') + ' ' + cmd.n : this.t('free')); break;
        case 'setCount': a.updActive({ count: cmd.n }); break;
        case 'mode': a.set({ mode: cmd.mode }); break;
        case 'theme': {
          const TH = Object.keys(root.ZKV_THEMES || {}).length ? Object.keys(root.ZKV_THEMES) : ['nocturne', 'okyanus', 'zumrut', 'kehribar', 'yakut', 'modernist', 'gul', 'lavanta', 'kum', 'buz'];
          const id = cmd.id || TH[(TH.indexOf(s.theme) + (cmd.step || 1) + TH.length) % TH.length];
          if (!s.locked) a.set({ theme: id }); break;
        }
        case 'design': { const id = cmd.id || DESIGNS[(DESIGNS.indexOf(s.design) + 1) % DESIGNS.length]; a.set({ design: id, tab: 'sayac' }); break; }
        case 'layout': a.set({ layout: cmd.id || (s.layout === 'center' ? 'normal' : 'center') }); break;
        case 'tab': {
          if (s.locked) break;
          const id = cmd.id || TABS[(TABS.indexOf(s.tab) + (cmd.step || 1) + TABS.length) % TABS.length];
          a.set({ tab: id, view: 'main', modal: null }); break;
        }
        case 'lang': a.set({ lang: cmd.id }); break;
        case 'toggle': { const v = cmd.on == null ? !s[cmd.key] : cmd.on; a.set({ [cmd.key]: v }); break; }
        case 'speakStatus': { const z = a.active(); let txt = z.name + ', ' + z.count; if (z.target) txt += ', ' + this.t('remaining') + ' ' + Math.max(0, z.target - z.count); say(txt); break; }
        case 'voiceCount': cmd.on ? await this.startCounting() : this.stopCounting(); break;
        case 'narrate': cmd.on ? this.startNarration() : this.stopNarration(); break;
        case 'openVoicePanel': ZKV.ui && ZKV.ui.open(); break;
        case 'stopListening': this.stopCounting(); this.stopSounds(); break;
        case 'stop': this.stopNarration(); this.stopCounting(); break;
        case 'closeApp': this.stopAll(); if (ZKV.native.host === 'ios') ZKV.ui && ZKV.ui.toast(this.t('iosClose')); else ZKV.native.closeApp && ZKV.native.closeApp(); break;
        case 'listenCommand': ZKV.ui ? ZKV.ui.assist() : await this.listenCommand(); break;
        case 'rename': {
          if (!cmd.name) { this._ask = 'rename'; break; }   // the assistant asks for the new name
          a.updActive({ name: cmd.name }); say(cmd.name); break;
        }
        case 'unknown': return false;   // the UI offers the closest commands
        default: return false;
      }
      return true;
    },

    parse(text) { const s = this.s(); return s ? commands.parse(text, { zikirs: s.zikirs, themeLabels: {} }) : []; },
    // runs a spoken sentence; returns whether any part of it was understood
    async runText(text) {
      const cmds = this.parse(text); if (!cmds.length) return false;
      this.set({ lastHeard: text });
      let ok = false;
      for (const c of cmds) if ((await this.exec(c)) !== false) ok = true;
      const a = this.app(); if (ok && a && a.logEv) a.logEv('cmd');
      return ok;
    },
    // ---------------- on-device AI: rewrite an unknown request into one known command sentence
    async aiReady() {
      if (!this.cfg.ai.on || !ZKV.native.aiStatus) return false;
      if (this._aiStatus !== 'available') this._aiStatus = await ZKV.native.aiStatus();
      return this._aiStatus === 'available';
    },
    async aiRewrite(text) {
      if (!(await this.aiReady())) return null;
      const s = this.s() || {}, z = this.active() || {};
      const prompt = [
        'You turn a spoken request to a dhikr (zikir) counter app into ONE command sentence the app understands.',
        'Reply with exactly one line: one of the command patterns below with the placeholders filled in, in Turkish, or NONE if nothing fits. No explanation.',
        'Commands: sayacı sıfırla | sayacı N yap | N kez say | bir azalt | hedefi N yap | hedefi kaldır | Z zikrine geç | yeni zikir Z N e kadar | adını Z yap | seslendirmeyi başlat | seslendirmeyi durdur | sesle saymayı başlat | sesle saymayı durdur | temayı değiştir | görünümü değiştir | istatistiklere git | ayarlara git | zikirlere git | sayaca git | kaç oldu | en son zikre dön | durdur',
        'Dhikrs in the app: ' + (s.zikirs || []).map(x => x.name).join(', '),
        'Current dhikr: ' + (z.name || '') + ', count ' + (z.count || 0) + (z.target ? ', target ' + z.target : ''),
        'Request: "' + text + '"'].join('\n');
      const out = await ZKV.native.aiRewrite(prompt);
      const line = String(out || '').split('\n')[0].replace(/^["'`\s]+|["'`.\s]+$/g, '');
      if (!line || /^none$/i.test(line)) return null;
      return this.parse(line).some(c => c.type !== 'unknown') ? line : null;
    },

    // closest example sentences to something we could not parse (offered as choices)
    suggest(text) {
      const ex = this.t('ex'); if (!Array.isArray(ex)) return [];
      const a = ZKV.norm(text).split(' ').filter(w => w.length > 1);
      const score = e => { const b = ZKV.norm(e).split(' '); let s = 0; for (const w of a) { let best = 0; for (const x of b) best = Math.max(best, ZKV.similarity(w, x)); s += best; } return s / Math.max(1, a.length); };
      return ex.map(e => [e, score(e)]).sort((x, y) => y[1] - x[1]).slice(0, 3).map(x => x[0]);
    },

    // ---------------- speech (native first, web fallback)
    speak(text, opts) {
      opts = opts || {};
      const lang = opts.lang || this.locale();
      const rate = opts.rate || 1;
      const n = this.cfg.narrate;
      const voice = (n.voice || {})[lang.split('-')[0]] || '';
      return new Promise(res => {
        if (ZKV.native.speak) return ZKV.native.speak({ text, lang, rate, pitch: n.pitch || 1, voice }).then(res, res);
        if (root.speechSynthesis && root.SpeechSynthesisUtterance) {
          const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate;
          u.onend = u.onerror = () => res(); root.speechSynthesis.speak(u);
        } else res();
      });
    },
    speakShort(text) { if (!this.state.narrating) this.speak(text); },
    stopSpeaking() { ZKV.native.stopSpeak ? ZKV.native.stopSpeak() : (root.speechSynthesis && root.speechSynthesis.cancel()); },

    // one utterance of speech recognition -> final text (or '' on timeout)
    recognizeOnce(lang, onPartial, opts) {
      opts = opts || {};
      return new Promise(res => {
        let done = false, tries = 0; const fin = t => { if (!done) { done = true; ZKV.native.onStt = null; res(t || ''); } };
        const start = () => ZKV.native.sttStart(this.sttOpts({ lang: lang || this.locale(), continuous: false, silenceMs: opts.silenceMs || 0, waitMs: opts.waitMs || 8000 })).catch(() => fin(''));
        ZKV.native.onStt = ev => {
          if (ev.type === 'partial') onPartial && onPartial(ev.text);
          else if (ev.type === 'final') fin(ev.text);
          // 5 client / 8 busy / 11 disconnected right after the wake listener let go: the system
          // recogniser is still closing that session, so start again shortly (up to 3 times)
          else if (ev.type === 'error' && !ev.text && [5, 8, 11].indexOf(ev.error) >= 0 && tries++ < 3) setTimeout(start, 700);
          else if (ev.type === 'error' || ev.type === 'end') fin(ev.text || '');
        };
        start();
        setTimeout(() => { ZKV.native.sttStop(); fin(''); }, (opts.waitMs || 8000) + 15000);
      });
    },

    // one spoken sentence for the assistant (waits ~12 s for speech, ends 2.5 s after it)
    async hear(onPartial) {
      if (ZKV.native.micPermission && !(await ZKV.native.micPermission())) { ZKV.ui && ZKV.ui.toast(this.t('micDenied')); return null; }
      const resumeCount = this.state.counting, resumeSounds = this.state.soundsOn;
      this.pauseMic();
      this.set({ commandListening: true });
      const text = await this.recognizeOnce(this.sttLang('cmd'), onPartial, { silenceMs: 2500, waitMs: 12000 });
      this.set({ commandListening: false });
      if (resumeCount && this.cfg.count.method === 'samples' && !this.state.counting) await this.startCounting();
      if (resumeSounds) await this.startSounds();
      return text;
    },
    renameActive(name) { const a = this.app(); if (a && name) a.updActive({ name: name.trim() }); },

    // push-to-talk command (button, sound trigger or "komut dinle")
    async listenCommand() {
      if (!ZKV.native.sttStart) { ZKV.ui && ZKV.ui.toast(this.t('noStt')); return; }
      if (ZKV.native.micPermission && !(await ZKV.native.micPermission())) { ZKV.ui && ZKV.ui.toast(this.t('micDenied')); return; }
      const resumeCount = this.state.counting, resumeSounds = this.state.soundsOn;
      this.pauseMic();
      this.set({ commandListening: true });
      if (this.state.narrating) this.stopSpeaking();
      const text = await this.recognizeOnce(this.locale(), p => ZKV.ui && ZKV.ui.heard(p));
      this.set({ commandListening: false });
      const ok = text ? await this.runText(text) : false;
      if (resumeCount && this.cfg.count.method === 'samples' && !this.state.counting) await this.startCounting();
      if (resumeSounds) await this.startSounds();
      if (this.cfg.commands.wake) this.startWake();
      return { text, ok };
    },

    // ---------------- wake word: the user's own "Zikirci" recordings, spotted offline
    // on the same mic stream as voice counting, so it also works while counting
    async startWake() {
      if (!this.cfg.commands.wake || this.state.commandListening || this._rec) return;
      const smp = this.samples[WAKE];
      if (!smp || smp.mfcc.length < MIN_SAMPLES) return this.startWakeStt();
      if (this._wakeSink) return;
      this.wake = new dsp.KeywordSpotter({ templates: smp.mfcc, sensitivity: 0.35, onCount: () => ZKV.ui && ZKV.ui.assist() });
      this._wakeSink = pcm => this.wake && this.wake.push(pcm);
      try { await mic.start(); } catch (e) { this._wakeSink = null; return; }
      mic.sinks.add(this._wakeSink);
    },
    stopWake() {
      if (this._wakeSink) { mic.sinks.delete(this._wakeSink); this._wakeSink = null; } this.wake = null; if (!mic.sinks.size) mic.stop();
      if (this._wakeStt) { this._wakeStt = false; clearTimeout(this._wakeT); ZKV.native.onStt = null; ZKV.native.sttStop && ZKV.native.sttStop(); }
    },
    // no "Zikirci" recordings: listen with the phone's speech recognition instead. Not while
    // counting with recordings (the mic belongs to the spotter then) or by speech recognition
    // (that loop already understands "Zikirci, ..." and plain commands).
    startWakeStt() {
      if (this._wakeStt || !ZKV.native.sttStart || this.state.counting) return;
      this._wakeStt = true; let fails = 0, heard = Date.now();
      // ponytail: every restart of the system recogniser beeps; after 2 min of silence the
      // listener rests and comes back on the next touch, so an idle open app stays quiet.
      const IDLE_MS = 120000;
      const rest = () => {
        this.stopWake(); this._wakeRest = true;
        const back = () => { document.removeEventListener('pointerdown', back, true); this._wakeRest = false; if (this.cfg.commands.wake) this.startWake(); };
        document.addEventListener('pointerdown', back, true);
      };
      // wake word in every app language: Latin spellings as words; Arabic / Hindi / Chinese
      // spellings as substrings (prefixes glue on, Chinese has no spaces)
      const ALT = ['الذاكر', 'ذاكر', 'ديكرر', 'धिकरर', '迪克尔'].map(w => ZKV.norm(w)).filter(Boolean);
      const WAKE_RE = new RegExp('(^| )(hey |hay |ey )?(zikirci|zikrci|dhikrer|zikirciyi)( |$)|(' + ALT.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')');
      const STOP_RE = /(^| )(dur|durdur|stop|yeter|kes|sus|tamam)( |$)/;
      // the recogniser often writes the name a little differently ("zikir ci", "zikirji", "zikirli"):
      // one word, or two joined, within 2 letters of a wake word counts (at least 6 letters, so "zikir" does not)
      const NAMES = ['zikirci', 'dhikrer', 'zikirciyi'];
      const dist = (x, y) => { const d = Array.from({ length: x.length + 1 }, (_, i) => [i]); for (let j = 1; j <= y.length; j++) d[0][j] = j;
        for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1));
        return d[x.length][y.length]; };
      const nearWake = n => {
        const w = n.split(' ');
        for (let i = 0; i < w.length; i++) for (const k of [1, 2]) {
          if (i + k > w.length) continue;
          const c = w.slice(i, i + k).join('');
          if (c.length >= 6 && NAMES.some(t => dist(c, t) <= 2)) {
            const before = w.slice(0, i).join(' '), hit = w.slice(i, i + k).join(' ');
            return { index: before ? before.length + 1 : 0, 0: hit };
          }
        }
        return null;
      };
      const loop = () => {
        if (!this._wakeStt) return;
        ZKV.native.onStt = ev => {
          if (!this._wakeStt) return;
          const n = ZKV.norm(ev.text || '');
          if (n && this.state.narrating && STOP_RE.test(n)) { this.stopNarration(); ZKV.ui && ZKV.ui.toast(this.t('stopped')); }
          if (n && ev.type !== 'partial') this.set({ lastHeard: n });   // what the recogniser wrote (for checking)
          const m = n && (WAKE_RE.exec(n) || nearWake(n));
          if (m) {
            const rest = n.slice(m.index + m[0].length).trim();
            this.stopWake();
            ZKV.ui && ZKV.ui.assist(rest && (ev.type === 'final' || ev.type === 'segment') ? ev.text.replace(/^.*?(zikirci|dhikrer|الذاكر|ذاكر|ديكرر|धिकरर|迪克尔)[,.!،]?\s*/i, '') : null);
            return;
          }
          if (n) heard = Date.now();
          if (ev.type === 'segment') return;            // long session goes on (Android 13+)
          // 8 busy / 11 disconnected: the system recogniser is still closing the last session; try again
          const transient = ev.type === 'error' && (ev.error === 8 || ev.error === 11);
          if (ev.type === 'error' && !transient) fails++; else if (ev.text) fails = 0;
          if (ev.type === 'end' || ev.type === 'error' || ev.type === 'final') {
            clearTimeout(this._wakeT);
            if (fails > 5 || Date.now() - heard > IDLE_MS) { rest(); return; }   // rest; the next touch starts it again
            this._wakeT = setTimeout(loop, transient ? 1200 : ev.type === 'error' ? 1500 : 250);
          }
        };
        ZKV.native.sttStart(this.sttOpts({ lang: this.sttLang('cmd'), continuous: true, segmented: true, quiet: true })).catch(() => { fails++; this._wakeT = setTimeout(loop, 2000); });
      };
      loop();
    },

    // ---------------- counting by voice
    async startCounting() {
      const z = this.active(); if (!z) return;
      this.set({ error: null, errorName: null });
      if (this._wakeStt) this.stopWake();
      if (this.cfg.count.keepAwake && ZKV.native.keepAwake) ZKV.native.keepAwake(true);
      if (this.cfg.count.method === 'samples') {
        const smp = this.samples[z.id];
        if (!smp || smp.mfcc.length < MIN_SAMPLES) { this.set({ error: 'needSamples', errorName: z.name, errorHave: smp ? smp.mfcc.length : 0 }); return; }
        const others = Object.entries(this.samples).filter(([id, v]) => String(id) !== String(z.id) && v.mfcc.length).map(([, v]) => v.mfcc);
        this.spotter = new dsp.KeywordSpotter({ templates: smp.mfcc, others, sensitivity: this.cfg.count.sensitivity,
          // after a count the app clicks and we beep: deaf for that moment, or (without
          // echo cancellation, e.g. iOS) our own sounds were counted as the next repetition
          onCount: n => { this.spotter && this.spotter.mute(700); this.onHeard(n); if (this.cfg.count.feedback) beep([1320], 55); },
          // at most one "not recognised" beep every 2 s: a beep that reached the mic must
          // never start a beep -> miss -> beep loop
          onMiss: () => { this.spotter && this.spotter.mute(700); const now = Date.now(); if (this.cfg.count.feedback && now - (this._missAt || 0) > 2000) { this._missAt = now; beep([330, 247], 70); navigator.vibrate && navigator.vibrate([30, 50, 30]); } },
          onDebug: d => console.log('ZKV count ' + JSON.stringify(d)) });
        console.log('ZKV calib ' + JSON.stringify(Object.assign({ zikir: z.name, lens: smp.mfcc.map(t => t.length) }, dsp.calibrate.last || {})));
        this._spotSink = pcm => this.spotter && this.spotter.push(pcm);
        try { await mic.start(); } catch (e) { this.set({ error: 'micDenied' }); return; }
        mic.sinks.add(this._spotSink);
        this.set({ counting: true, countingId: z.id });
        if (this.cfg.commands.wake) this.startWake();
      } else {
        if (!ZKV.native.sttStart) { this.set({ error: 'noStt' }); return; }
        if (ZKV.native.micPermission && !(await ZKV.native.micPermission())) { this.set({ error: 'micDenied' }); return; }
        this.stopSounds();
        this.set({ counting: true, countingId: z.id });
        this._sttLoop();
      }
    },
    onHeard(n) {
      const z = this.active();
      if (!this.state.counting || !z || z.id !== this.state.countingId) return;
      console.log('ZKV voice tap +' + n + ' -> ' + (z.count + n));
      this.tap(n);
    },
    // continuous recognition: each session counts occurrences in its growing
    // transcript and taps only the new ones; sessions restart after silence.
    _sttLoop() {
      if (!this.state.counting || this.cfg.count.method !== 'auto') return;
      const z = this.active(); if (!z) return;
      const variants = ZKV.variantsFor(z.name).concat(this.cfg.aliases[z.id] || []);
      let counted = 0;
      const apply = (text, final) => {
        const n = ZKV.countOccurrences(text, variants, 0.78 - 0.12 * this.cfg.count.sensitivity);
        if (n > counted) { this.onHeard(n - counted); counted = n; }
        if (final) counted = 0;
        return n;
      };
      ZKV.native.onStt = ev => {
        if (!this.state.counting) return;
        if (ev.text) {
          // "Zikirci, ..." while counting = a command, not a repetition
          const nt = ZKV.norm(ev.text);
          if (this.cfg.commands.wakeWord && (/^(zikirci|dhikrer)\b/.test(nt) || /^(الذاكر|ذاكر|ديكرر|धिकरर|迪克尔)/.test(ev.text.trim()))) { if (ev.type === 'final') this.runText(ev.text); return; }
          const heard = apply(ev.text, ev.type === 'final');
          this.set({ lastHeard: ev.text });
          if (ev.type === 'final' && heard === 0) {
            const cmds = this.parse(ev.text).filter(c => c.type !== 'unknown' && c.type !== 'increment');
            if (cmds.length) { this.runText(ev.text).then(ok => ok && ZKV.ui && ZKV.ui.toast('✓ ' + ev.text)); }
          }
        }
        if (ev.type === 'end' || ev.type === 'error' || ev.type === 'final') {
          clearTimeout(this._sttT); this._sttT = setTimeout(() => this._sttLoop(), ev.type === 'error' ? 400 : 60);
        }
      };
      ZKV.native.sttStart(this.sttOpts({ lang: this.sttLang('count'), continuous: true })).catch(() => this.set({ error: 'noStt', counting: false }));
    },
    pauseMic() {
      this.stopWake();
      if (this._spotSink) mic.sinks.delete(this._spotSink);
      if (this._soundSink) mic.sinks.delete(this._soundSink);
      mic.stop();
      if (this.cfg.count.method === 'auto' && this.state.counting) { ZKV.native.onStt = null; ZKV.native.sttStop(); }
    },
    stopCounting() {
      clearTimeout(this._sttT);
      if (this._spotSink) { mic.sinks.delete(this._spotSink); this._spotSink = null; }
      this.spotter = null;
      if (this.cfg.count.method === 'auto' && ZKV.native.sttStop) { ZKV.native.onStt = null; ZKV.native.sttStop(); }
      if (!mic.sinks.size) mic.stop();
      if (ZKV.native.keepAwake && !this.state.narrating) ZKV.native.keepAwake(false);
      this.set({ counting: false });
      if (this.cfg.commands.wake) setTimeout(() => this.startWake(), 300);
    },

    // manual recording: the user starts it, says the dhikr ONCE, and stops it (long
    // dhikrs fit); 20 s cap. One recording = one template.
    async beginSample(zid) {
      if (this._rec) return;
      if (this.state.counting) this.stopCounting();
      if (this.state.narrating) this.stopNarration();
      await mic.start();
      const r = this._rec = { zid, chunks: [], got: 0, at: Date.now() };
      r.sink = pcm => { r.chunks.push(pcm); r.got += pcm.length; if (r.got >= 16000 * 20) this.endSample(); };
      mic.sinks.add(r.sink);
      this.emit();
    },
    recording() { return this._rec ? { zid: this._rec.zid, ms: Date.now() - this._rec.at } : null; },
    async endSample() {
      const r = this._rec; if (!r) return 0;
      this._rec = null; mic.sinks.delete(r.sink);
      if (!mic.sinks.size) mic.stop();
      const raw = new Float32Array(r.got); let k = 0; r.chunks.forEach(c => { raw.set(c, k); k += c.length; });
      const clip = trim(raw);
      if (clip.length < 16000 * 0.25) { this.emit(); throw new Error('tooShort'); }
      const cur = this.samples[r.zid] || { clips: [], mfcc: [] };
      cur.clips.push(clip); cur.mfcc.push(dsp.mfcc(clip));
      if (cur.clips.length > 6) { cur.clips.shift(); cur.mfcc.shift(); }
      this.samples[r.zid] = cur;
      await store.put('samples', r.zid, { clips: cur.clips, mfcc: cur.mfcc.map(toPlain) });
      this.emit();
      if (r.zid === WAKE && this.cfg.commands.wake) this.startWake();
      return cur.clips.length;
    },
    async deleteSample(zid, i) {
      const cur = this.samples[zid]; if (!cur) return;
      cur.clips.splice(i, 1); cur.mfcc.splice(i, 1);
      if (!cur.clips.length) return this.clearSamples(zid);
      await store.put('samples', zid, { clips: cur.clips, mfcc: cur.mfcc.map(toPlain) });
      this.emit();
    },
    playSample(zid, i) { const cur = this.samples[zid]; if (cur && cur.clips[i]) return this.playClip(cur.clips[i], 1); },
    minSamples: MIN_SAMPLES, WAKE,

    // record one sample of the active (or given) dhikr
    async recordSample(zid, onLevel) {
      const was = this.state.counting; if (was) this.stopCounting();
      const raw = await mic.record(2600, onLevel);
      if (!this.state.soundsOn && !this.state.counting) mic.stop();
      const clip = trim(raw);
      if (clip.length < 16000 * 0.25) throw new Error('tooShort');
      const fr = dsp.mfcc(clip);
      const cur = this.samples[zid] || { clips: [], mfcc: [] };
      cur.clips.push(clip); cur.mfcc.push(fr);
      if (cur.clips.length > 5) { cur.clips.shift(); cur.mfcc.shift(); }
      this.samples[zid] = cur;
      await store.put('samples', zid, { clips: cur.clips, mfcc: cur.mfcc.map(toPlain) });
      this.emit();
      return cur.clips.length;
    },
    async clearSamples(zid) { delete this.samples[zid]; await store.del('samples', zid); this.emit(); },
    sampleCount(zid) { return (this.samples[zid] && this.samples[zid].clips.length) || 0; },

    // one-time voice intro for "auto" mode: the user reads each dhikr name once;
    // how the phone's recogniser writes their pronunciation becomes an extra
    // spelling for that dhikr, so later matching fits their voice and accent.
    async learnName(zid, name) {
      if (ZKV.native.micPermission && !(await ZKV.native.micPermission())) return null;
      const text = await this.recognizeOnce(this.sttLang('count'));
      if (!text) return null;
      const key = ZKV.phon(text);
      const list = this.cfg.aliases[zid] || [];
      if (key && !list.includes(key)) list.push(key);
      this.cfg.aliases[zid] = list.slice(-4);
      this.save();
      return text;
    },

    // ---------------- narration (auto recite + count)
    async playClip(clip, rate) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = this._out || (this._out = new Ctx());
      if (ctx.state === 'suspended') await ctx.resume();
      const buf = ctx.createBuffer(1, clip.length, 16000); buf.copyToChannel ? buf.copyToChannel(clip, 0) : buf.getChannelData(0).set(clip);
      const src = ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate || 1; src.connect(ctx.destination);
      return new Promise(res => { src.onended = res; src.start(); });
    },
    locOf(c) { return LOCALE[c] || c; },
    narrLang() { const vl = this.cfg.narrate.voiceLang; return vl && vl !== 'app' ? vl : ((this.s() || {}).lang || 'tr'); },
    narrationText(z) {
      const vl = this.narrLang();
      const lang = LOCALE[vl] || this.locale();
      if (vl === 'ar') {
        const grp = ZKV.ALIASES.find(g => g.map(ZKV.phon).some(k => ZKV.similarity(k, ZKV.phon(z.name)) >= 0.8));
        const arabic = grp && grp.find(x => /[\u0600-\u06FF]/.test(x));
        if (arabic) return { text: arabic, lang: 'ar-SA' };
      }
      return { text: z.name, lang };
    },
    // a missing voice for the chosen language: stop and tell the user how to get one
    onNoVoice(lang) { this.stopNarration(); ZKV.ui && ZKV.ui.noVoice(lang); },
    voicesFor(lang) { return ZKV.native.voices ? ZKV.native.voices(lang).catch(() => []) : Promise.resolve([]); },
    async startNarration() {
      if (this.state.narrating) return;
      // reciting while the mic listens would count our own voice and, on iOS, keep the
      // audio session in record mode (distorted speech)
      if (this.state.counting) this.stopCounting();
      if (this.state.soundsOn) this.stopSounds();
      this.set({ narrating: true });
      if (ZKV.native.keepAwake) ZKV.native.keepAwake(true);
      this._narrRun = (this._narrRun || 0) + 1;
      const myRun = this._narrRun;
      const c = this.cfg.narrate;
      const sleep = ms => new Promise(r => setTimeout(r, ms));
      while (this.state.narrating && myRun === this._narrRun) {
        const a = this.app(); if (!a) break;
        const z = a.active();
        if (z.target && z.count >= z.target) { await this.announceTarget(z); break; }
        const smp = this.samples[z.id];
        // a recording always plays at its own speed (never stretched); the pause sets the pace
        if (c.source === 'recording' && smp && smp.clips.length) await this.playClip(smp.clips[smp.clips.length - 1], 1);
        else { const n = this.narrationText(z); await this.speak(c.format === 'nameCount' ? n.text + ', ' + (z.count + 1) : n.text, { lang: n.lang, rate: c.rate }); }
        if (!this.state.narrating || myRun !== this._narrRun) break;
        if (c.countUp) {
          await this.tap(1, 'n');
          const z2 = a.active();
          const m = a.milestoneFor ? a.milestoneFor(z2.count) : null;
          if (z2.target && z2.count >= z2.target) { await this.announceTarget(z2); break; }
          if (m && a.state.milestones[m]) {
            if (c.stops === 'voice') await this.speak(String(z2.count), { rate: 1 });
            else if (c.stops === 'vibrate') navigator.vibrate && navigator.vibrate([90, 60, 90]);
          }
        }
        await sleep(c.gapMs);
      }
      if (myRun === this._narrRun) this.stopNarration();
    },
    async announceTarget(z) {
      const c = this.cfg.narrate;
      if (c.atTarget === 'voice') await this.speak(this.t('targetDone') + '. ' + z.name + ', ' + z.count);
      else if (c.atTarget === 'vibrate') navigator.vibrate && navigator.vibrate([200, 90, 200, 90, 300]);
      if (!c.stopAtTarget) return;
      this.stopNarration();
    },
    stopNarration() {
      this._narrRun = (this._narrRun || 0) + 1;
      if (this.state.narrating) this.stopSpeaking();
      if (ZKV.native.keepAwake && !this.state.counting) ZKV.native.keepAwake(false);
      this.set({ narrating: false });
    },

    // ---------------- sound triggers (clap / snap / knock)
    async startSounds() {
      if (this.state.counting && this.cfg.count.method === 'auto') return; // mic busy with recogniser
      const ex = {};
      for (const [k, v] of Object.entries(this.soundExamples)) if (v && v.length) ex[k] = v;
      this.events = new dsp.SoundEvents({ examples: ex, onEvent: (kind, n) => this.onSound(kind, n) });
      this._soundSink = pcm => this.events && this.events.push(pcm);
      try { await mic.start(); } catch (e) { this.set({ error: 'micDenied' }); return; }
      mic.sinks.add(this._soundSink);
      this.set({ soundsOn: true });
    },
    stopSounds() {
      if (this._soundSink) { mic.sinks.delete(this._soundSink); this._soundSink = null; }
      this.events = null;
      if (!mic.sinks.size) mic.stop();
      this.set({ soundsOn: false });
    },
    onSound(kind, n) {
      const key = kind + n;
      const action = this.cfg.sounds.map[key];
      console.log('ZKV sound ' + key + ' -> ' + action);
      // the action makes its own sound (the app's click): don't hear that as the next knock
      this.events && this.events.mute(900);
      ZKV.ui && ZKV.ui.toast(this.t('heardSound') + ': ' + this.t('snd_' + kind, kind) + (n > 1 ? ' ×' + n : ''));
      if (!action || action === 'none') return;
      const m = /^(tab|theme|design)([+-]1)$/.exec(action);
      if (m) return this.exec({ type: m[1], step: parseInt(m[2], 10) });
      const simple = { increment: { type: 'increment', n: 1 }, decrement: { type: 'decrement', n: 1 }, reset: { type: 'reset' }, closeApp: { type: 'closeApp' },
        listenCommand: { type: 'listenCommand' }, speakStatus: { type: 'speakStatus' }, resumeLast: { type: 'resumeLast' },
        toggleVoiceCount: { type: 'voiceCount', on: !this.state.counting }, toggleNarrate: { type: 'narrate', on: !this.state.narrating } }[action];
      if (simple) this.exec(simple);
    },
    async recordSoundExample(kind, onLevel) {
      const was = this.state.soundsOn; if (was) this.stopSounds();
      const raw = await mic.record(1500, onLevel);
      const v = dsp.SoundEvents.example(raw);
      const list = (this.soundExamples[kind] || []).concat([v]).slice(-5);
      this.soundExamples[kind] = list;
      await store.put('sounds', kind, list);
      if (was) await this.startSounds(); else mic.stop();
      this.emit();
      return list.length;
    },
    async clearSoundExamples(kind) { delete this.soundExamples[kind]; await store.del('sounds', kind); this.emit(); },

    stopAll() { this.stopNarration(); this.stopCounting(); this.stopSounds(); }
  };

  ZKV.engine = E;
  ZKV.mic = mic;
})(window);
