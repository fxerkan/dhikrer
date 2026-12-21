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

  const DEFAULTS = {
    count: { enabled: false, method: 'samples', sensitivity: 0.5, keepAwake: true },
    narrate: { source: 'tts', voiceLang: 'app', rate: 1, gapMs: 1200, countUp: true, stops: 'voice', atTarget: 'voice', stopAtTarget: true },
    commands: { enabled: true, wakeWord: true },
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
  // trim leading/trailing silence from a recorded clip
  function trim(pcm) {
    const hop = 160; let peak = 0; const en = [];
    for (let i = 0; i + hop <= pcm.length; i += hop) { let s = 0; for (let j = 0; j < hop; j++) s += pcm[i + j] ** 2; const e = Math.sqrt(s / hop); en.push(e); peak = Math.max(peak, e); }
    const th = peak * 0.08; let a = en.findIndex(e => e > th), b = en.length - 1 - en.slice().reverse().findIndex(e => e > th);
    if (a < 0) return pcm;
    a = Math.max(0, a - 5); b = Math.min(en.length - 1, b + 5);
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
    save() { try { localStorage.setItem(KEY, JSON.stringify(this.cfg)); } catch (e) {} this.emit(); },
    setCfg(path, val) { const ks = path.split('.'); let o = this.cfg; while (ks.length > 1) o = o[ks.shift()]; o[ks[0]] = val; this.save(); },
    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    emit() { this.listeners.forEach(fn => { try { fn(this.state); } catch (e) {} }); },
    set(p) { Object.assign(this.state, p); this.emit(); },

    async init() {
      const all = await store.all('samples').catch(() => ({}));
      for (const [id, v] of Object.entries(all)) this.samples[id] = { clips: v.clips || [], mfcc: (v.mfcc || []).map(fromPlain) };
      this.soundExamples = await store.all('sounds').catch(() => ({}));
      if (this.cfg.sounds.enabled) this.startSounds().catch(() => {});
    },

    // ---------------- app actions (all go through the app's own methods, so
    // haptics, milestones, stats and persistence behave exactly as a finger tap)
    async flush() { const a = this.app(); if (a) await new Promise(r => a.setState({}, r)); },
    async tap(n) { const a = this.app(); if (!a) return; for (let i = 0; i < (n || 1); i++) { a.tap(); await this.flush(); } },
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
        case 'listenCommand': await this.listenCommand(); break;
        case 'unknown': { const ex = this.t('ex'); ZKV.ui && ZKV.ui.toast('"' + (cmd.text || '') + '" ' + this.t('notCommand') + (Array.isArray(ex) ? ' · ' + this.t('tryLike') + ': "' + ex[2] + '"' : '')); return false; }
        default: return false;
      }
      return true;
    },

    async runText(text) {
      const s = this.s(); if (!s) return;
      const themeLabels = {};
      const cmds = commands.parse(text, { zikirs: s.zikirs, themeLabels });
      this.set({ lastHeard: text });
      ZKV.ui && ZKV.ui.toast('🎙 ' + text);
      for (const c of cmds) await this.exec(c);
    },

    // ---------------- speech (native first, web fallback)
    speak(text, opts) {
      opts = opts || {};
      const lang = opts.lang || this.locale();
      const rate = opts.rate || 1;
      return new Promise(res => {
        if (ZKV.native.speak) return ZKV.native.speak({ text, lang, rate }).then(res, res);
        if (root.speechSynthesis && root.SpeechSynthesisUtterance) {
          const u = new SpeechSynthesisUtterance(text); u.lang = lang; u.rate = rate;
          u.onend = u.onerror = () => res(); root.speechSynthesis.speak(u);
        } else res();
      });
    },
    speakShort(text) { if (!this.state.narrating) this.speak(text); },
    stopSpeaking() { ZKV.native.stopSpeak ? ZKV.native.stopSpeak() : (root.speechSynthesis && root.speechSynthesis.cancel()); },

    // one utterance of speech recognition -> final text (or '' on timeout)
    recognizeOnce(lang, onPartial) {
      return new Promise(res => {
        let done = false; const fin = t => { if (!done) { done = true; ZKV.native.onStt = null; res(t || ''); } };
        ZKV.native.onStt = ev => {
          if (ev.type === 'partial') onPartial && onPartial(ev.text);
          else if (ev.type === 'final') fin(ev.text);
          else if (ev.type === 'error' || ev.type === 'end') fin(ev.text || '');
        };
        ZKV.native.sttStart({ lang: lang || this.locale(), continuous: false }).catch(() => fin(''));
        setTimeout(() => { ZKV.native.sttStop(); fin(''); }, 9000);
      });
    },

    // push-to-talk command (button, sound trigger or "komut dinle")
    async listenCommand() {
      if (!ZKV.native.sttStart) { ZKV.ui && ZKV.ui.toast(this.t('noStt')); return; }
      if (ZKV.native.micPermission && !(await ZKV.native.micPermission())) { ZKV.ui && ZKV.ui.toast(this.t('micDenied')); return; }
      const resumeCount = this.state.counting, resumeSounds = this.state.soundsOn;
      this.pauseMic();
      this.set({ commandListening: true });
      if (this.state.narrating) this.stopSpeaking();
      const text = await this.recognizeOnce(this.locale(), p => ZKV.ui && ZKV.ui.hint(p));
      this.set({ commandListening: false });
      if (text) await this.runText(text);
      if (resumeCount && this.cfg.count.method === 'samples') await this.startCounting();
      if (resumeSounds) await this.startSounds();
    },

    // ---------------- counting by voice
    async startCounting() {
      const z = this.active(); if (!z) return;
      this.set({ error: null });
      if (this.cfg.count.keepAwake && ZKV.native.keepAwake) ZKV.native.keepAwake(true);
      if (this.cfg.count.method === 'samples') {
        const smp = this.samples[z.id];
        if (!smp || smp.mfcc.length < 2) { this.set({ error: 'needSamples' }); ZKV.ui && ZKV.ui.open('count'); return; }
        const others = Object.entries(this.samples).filter(([id, v]) => String(id) !== String(z.id) && v.mfcc.length).map(([, v]) => v.mfcc);
        this.spotter = new dsp.KeywordSpotter({ templates: smp.mfcc, others, sensitivity: this.cfg.count.sensitivity, onCount: n => this.onHeard(n) });
        this._spotSink = pcm => this.spotter && this.spotter.push(pcm);
        try { await mic.start(); } catch (e) { this.set({ error: 'micDenied' }); return; }
        mic.sinks.add(this._spotSink);
        this.set({ counting: true, countingId: z.id });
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
      };
      ZKV.native.onStt = ev => {
        if (!this.state.counting) return;
        if (ev.text) {
          // "Zikirci, ..." while counting = a command, not a repetition
          const nt = ZKV.norm(ev.text);
          if (this.cfg.commands.wakeWord && /^(zikirci|dhikrer)\b/.test(nt)) { if (ev.type === 'final') this.runText(ev.text); return; }
          apply(ev.text, ev.type === 'final');
          this.set({ lastHeard: ev.text });
        }
        if (ev.type === 'end' || ev.type === 'error' || ev.type === 'final') {
          clearTimeout(this._sttT); this._sttT = setTimeout(() => this._sttLoop(), ev.type === 'error' ? 400 : 60);
        }
      };
      ZKV.native.sttStart({ lang: this.locale(), continuous: true }).catch(() => this.set({ error: 'noStt', counting: false }));
    },
    pauseMic() {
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
    },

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
      const text = await this.recognizeOnce(this.locale());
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
    narrationText(z) {
      const vl = this.cfg.narrate.voiceLang;
      if (vl === 'ar') {
        const grp = ZKV.ALIASES.find(g => g.map(ZKV.phon).some(k => ZKV.similarity(k, ZKV.phon(z.name)) >= 0.8));
        const arabic = grp && grp.find(x => /[\u0600-\u06FF]/.test(x));
        if (arabic) return { text: arabic, lang: 'ar-SA' };
      }
      return { text: z.name, lang: this.locale() };
    },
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
        if (c.source === 'recording' && smp && smp.clips.length) await this.playClip(smp.clips[smp.clips.length - 1], c.rate);
        else { const n = this.narrationText(z); await this.speak(n.text, { lang: n.lang, rate: c.rate }); }
        if (!this.state.narrating || myRun !== this._narrRun) break;
        if (c.countUp) {
          await this.tap(1);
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
