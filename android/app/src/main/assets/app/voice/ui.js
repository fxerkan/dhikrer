/* Zikirci voice — UI: mic buttons on the screen, a status pill, toasts and the
 * "Sesli Kontrol" bottom sheet. Plain DOM, mounted inside .zk-app so it picks
 * up the active theme's CSS variables. */
(function (root) {
  'use strict';
  const ZKV = root.ZKV || (root.ZKV = {});
  const E = () => ZKV.engine;
  const t = (k, fb) => E().t(k, fb);
  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (v != null && v !== false) el.setAttribute(k, v === true ? '' : v);
    }
    kids.flat().forEach(c => { if (c == null || c === false) return; el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return el;
  };

  const CSS = `
.zkv-sheet-bg,.zkv-pill,.zkv-toast,.zkv-btn,.zkv-b,.zkv-sel,.zkv-num{font-family:var(--zkv-font,-apple-system,system-ui,sans-serif)}
.zkv-fab{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:calc(84px + env(safe-area-inset-bottom));z-index:60;display:flex;flex-direction:column;gap:10px;align-items:center}
.zkv-btn{width:52px;height:52px;border-radius:50%;border:1px solid var(--color-divider,#4446);background:var(--color-surface,#232532);color:var(--color-text,#eee);display:grid;place-items:center;font-size:24px;box-shadow:0 4px 14px #0004;cursor:pointer;-webkit-tap-highlight-color:transparent}
.zkv-btn.sm{width:40px;height:40px;font-size:18px}
.zkv-btn.live{background:var(--color-accent,#9184d9);color:#fff;border-color:transparent;animation:zkvPulse 1.4s infinite}
@keyframes zkvPulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--color-accent,#9184d9) 60%,transparent)}70%{box-shadow:0 0 0 14px transparent}100%{box-shadow:0 0 0 0 transparent}}
.zkv-pill{position:fixed;left:50%;transform:translateX(-50%);top:calc(10px + env(safe-area-inset-top));z-index:61;display:flex;gap:8px;align-items:center;padding:7px 8px 7px 14px;border-radius:999px;background:var(--color-surface,#232532);color:var(--color-text,#eee);border:1px solid var(--color-divider,#4446);font-size:13px;box-shadow:0 4px 14px #0004;max-width:92vw}
.zkv-pill b{font-weight:700;white-space:nowrap}.zkv-pill .zkv-x{border:0;background:var(--color-accent,#9184d9);color:#fff;border-radius:999px;padding:4px 10px;font:inherit;cursor:pointer}
.zkv-lvl{width:36px;height:6px;border-radius:3px;background:var(--color-divider,#4446);overflow:hidden}.zkv-lvl i{display:block;height:100%;background:var(--color-accent,#9184d9);width:0}
.zkv-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(150px + env(safe-area-inset-bottom));z-index:70;padding:9px 14px;border-radius:12px;background:#000c;color:#fff;font-size:14px;max-width:86vw;text-align:center;pointer-events:none;transition:opacity .3s}
.zkv-sheet-bg{position:fixed;inset:0;z-index:80;background:#0007;display:flex;align-items:flex-end;justify-content:center}
.zkv-sheet{width:100%;max-width:560px;max-height:88vh;overflow:auto;background:var(--color-bg,#161826);color:var(--color-text,#eee);border-radius:20px 20px 0 0;padding:14px 16px calc(20px + env(safe-area-inset-bottom));box-sizing:border-box}
.zkv-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}.zkv-head h3{margin:0;font-size:19px}
.zkv-sec{border-top:1px solid var(--color-divider,#4446);padding:10px 0}
.zkv-sec>summary{list-style:none;display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:16px;cursor:pointer;padding:4px 0}
.zkv-sec>summary::-webkit-details-marker{display:none}
.zkv-help{opacity:.72;font-size:13px;margin:6px 0 10px;line-height:1.4}
.zkv-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 0;font-size:14px}
.zkv-row label{flex:1}
.zkv-sel,.zkv-num{min-height:34px;padding:4px 8px;border-radius:10px;border:1px solid var(--color-divider,#4446);background:var(--color-surface,#232532);color:inherit;font:inherit;max-width:58%}
.zkv-b{min-height:34px;padding:6px 12px;border-radius:10px;border:1px solid var(--color-divider,#4446);background:var(--color-surface,#232532);color:inherit;font:inherit;cursor:pointer;white-space:nowrap}
.zkv-b.pri{background:var(--color-accent,#9184d9);color:#fff;border-color:transparent}.zkv-b:disabled{opacity:.5}
.zkv-big{width:100%;min-height:46px;font-size:16px;font-weight:700;margin:4px 0 6px}
.zkv-z{display:flex;align-items:center;gap:8px;padding:6px 0;font-size:14px}.zkv-z .n{flex:1}.zkv-z .c{opacity:.65;font-size:12px}
.zkv-sw,.zkv-row label.zkv-sw{position:relative;width:44px;height:26px;flex:none;display:block}.zkv-sw input{opacity:0;width:0;height:0}.zkv-sw span{position:absolute;inset:0;border-radius:13px;background:var(--color-divider,#4446);transition:.2s}
.zkv-sw span:before{content:'';position:absolute;width:20px;height:20px;left:3px;top:3px;border-radius:50%;background:#fff;transition:.2s}.zkv-sw input:checked+span{background:var(--color-accent,#9184d9)}.zkv-sw input:checked+span:before{transform:translateX(18px)}
.zkv-ex{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}.zkv-ex button{font-size:12px;padding:5px 9px;border-radius:999px;border:1px solid var(--color-divider,#4446);background:transparent;color:inherit;cursor:pointer}
.zkv-hint{min-height:20px;font-size:14px;opacity:.85;text-align:center}
`;

  const UI = {
    mounted: false, sheet: null, openSec: null,
    host() { return document.querySelector('.zk-app') || document.body; },
    mount() {
      if (this.mounted || !document.body) return;
      this.mounted = true;
      document.head.appendChild(h('style', {}, CSS));
      this.fab = h('div', { class: 'zkv-fab' });
      this.micBtn = h('button', { class: 'zkv-btn', 'aria-label': 'mic', onclick: () => this.onMic() }, h('i', { class: 'ph ph-microphone' }));
      this.cfgBtn = h('button', { class: 'zkv-btn sm', 'aria-label': 'voice settings', onclick: () => this.open() }, h('i', { class: 'ph ph-waveform' }));
      this.fab.append(this.cfgBtn, this.micBtn);
      this.pill = h('div', { class: 'zkv-pill', style: 'display:none' });
      this.toastEl = h('div', { class: 'zkv-toast', style: 'opacity:0' });
      document.body.append(this.fab, this.pill, this.toastEl);
      E().on(() => this.refresh());
      setInterval(() => this.refresh(true), 400);
      this.refresh();
    },
    refresh(tick) {
      const s = E().s(), st = E().state;
      if (!s) return;
      // follow the app's theme: our nodes live outside the React tree, so copy its variables
      const app = document.querySelector('.zk-app');
      if (app && this._themeFrom !== s.theme) {
        this._themeFrom = s.theme;
        const cs = getComputedStyle(app);
        ['--color-bg', '--color-surface', '--color-text', '--color-accent', '--color-divider'].forEach(v => document.body.style.setProperty(v, cs.getPropertyValue(v)));
        document.body.style.setProperty('--zkv-font', cs.fontFamily);
      }
      const hide = !!s.modal || s.view !== 'main';
      this.fab.style.display = hide ? 'none' : 'flex';
      this.micBtn.classList.toggle('live', st.commandListening || st.counting);
      const busy = st.counting || st.narrating || st.commandListening || st.soundsOn;
      if (!busy) { this.pill.style.display = 'none'; }
      else {
        const hasStop = st.counting || st.narrating || st.soundsOn;
        const label0 = st.commandListening ? t('speakNow') : st.counting ? t('secCount') : st.narrating ? t('secNarrate') : t('secSnd');
        const key = label0 + '|' + hasStop;
        if (this._pillKey !== key || !this.pill.firstChild) {
          this._pillKey = key;
          const label = st.commandListening ? t('speakNow') : st.counting ? t('secCount') : st.narrating ? t('secNarrate') : t('secSnd');
          this.pill.replaceChildren(h('i', { class: 'ph ph-microphone' }), h('b', {}, label), h('span', { class: 'zkv-lvl' }, h('i', {})),
            (st.counting || st.narrating || st.soundsOn) ? h('button', { class: 'zkv-x', onclick: () => E().stopAll() }, t('stop')) : '');
        }
        this.pill.style.display = 'flex';
        const bar = this.pill.querySelector('.zkv-lvl i'); if (bar) bar.style.width = Math.min(100, (ZKV.mic.level || 0) * 600) + '%';
      }
      // rebuilding on every STT partial dropped taps (touchstart on a node that is gone by touchend)
      if (!tick && this.sheet) {
        const sg = this.sheetSig();
        if (sg !== this._sig) this.render();
        else { const hint = this.sheet.querySelector('.zkv-hint'); if (hint) hint.textContent = st.lastHeard || ''; }
      }
    },
    sheetSig() {
      const en = E(), st = en.state, s = en.s();
      return JSON.stringify([st.counting, st.narrating, st.commandListening, st.soundsOn, st.error, en.cfg,
        s ? s.zikirs.map(z => [z.id, z.name, en.sampleCount(z.id)]) : 0, Object.keys(en.soundExamples).map(k => (en.soundExamples[k] || []).length)]);
    },
    onMic() {
      const st = E().state;
      if (st.commandListening) { ZKV.native.sttStop && ZKV.native.sttStop(); return; }
      if (!ZKV.native.sttStart) { this.open('cmd'); this.toast(t('noStt')); return; }
      E().listenCommand();
    },
    toast(msg) {
      if (!this.toastEl) return;
      this.toastEl.textContent = msg; this.toastEl.style.opacity = 1;
      clearTimeout(this._tt); this._tt = setTimeout(() => { this.toastEl.style.opacity = 0; }, 2200);
    },
    hint(text) { const el = this.sheet && this.sheet.querySelector('.zkv-hint'); if (el) el.textContent = text; else this.toast('🎙 ' + text); },

    open(sec) { this.openSec = sec || this.openSec || 'count'; if (this.sheet) return this.render(); this.sheet = h('div', { class: 'zkv-sheet-bg', onclick: e => { if (e.target === this.sheet) this.close(); } }); document.body.appendChild(this.sheet); this.render(); },
    close() { if (this.sheet) this.sheet.remove(); this.sheet = null; },

    // ---------------- sheet
    sw(on, fn) { const i = h('input', { type: 'checkbox' }); i.checked = !!on; i.onchange = () => fn(i.checked); return h('label', { class: 'zkv-sw' }, i, h('span')); },
    sel(val, opts, fn) { const s = h('select', { class: 'zkv-sel', onchange: e => fn(e.target.value) }, opts.map(([v, l]) => { const o = h('option', { value: v }, l); if (String(v) === String(val)) o.selected = true; return o; })); return s; },
    range(val, min, max, step, fn) { const r = h('input', { type: 'range', min, max, step, class: 'zkv-num' }); r.value = val; r.onchange = () => fn(parseFloat(r.value)); return r; },
    row(label, ctrl) { return h('div', { class: 'zkv-row' }, h('label', {}, label), ctrl); },
    sec(id, title, ...body) {
      const d = h('details', { class: 'zkv-sec' }, h('summary', {}, title, h('i', { class: 'ph ph-caret-down' })), ...body);
      if (this.openSec === id) d.open = true;
      d.addEventListener('toggle', () => { if (d.open) this.openSec = id; });
      return d;
    },
    render() {
      const en = E(), c = en.cfg, st = en.state, s = en.s(); if (!s || !this.sheet) return;
      this._sig = this.sheetSig();
      const scroll = this.sheet.firstChild ? this.sheet.firstChild.scrollTop : 0;
      const z = en.active();

      // --- count by voice
      const zs = s.zikirs;
      const sampleList = h('div', {}, zs.map(x => h('div', { class: 'zkv-z' },
        h('span', { class: 'n' }, x.name, ' ', h('span', { class: 'c' }, en.sampleCount(x.id) + ' ' + t('samplesOf'))),
        h('button', { class: 'zkv-b', onclick: e => this.recordSample(x, e.currentTarget) }, h('i', { class: 'ph ph-record' }), ' ', t('record')),
        en.sampleCount(x.id) ? h('button', { class: 'zkv-b', onclick: () => en.clearSamples(x.id) }, t('clear')) : null)));
      const learnList = h('div', {},
        h('button', { class: 'zkv-b', onclick: () => this.learnAll() }, t('learnAll')),
        zs.map(x => h('div', { class: 'zkv-z' }, h('span', { class: 'n' }, x.name, (c.aliases[x.id] || []).length ? h('span', { class: 'c' }, ' ✓ ' + t('learned')) : null),
          h('button', { class: 'zkv-b', onclick: e => this.learnOne(x, e.currentTarget) }, t('learn')))));
      const count = this.sec('count', t('secCount'),
        h('p', { class: 'zkv-help' }, t('countHelp')),
        h('button', { class: 'zkv-b pri zkv-big', onclick: () => st.counting ? en.stopCounting() : en.startCounting() },
          st.counting ? t('stop') : t('start') + ' · ' + (z ? z.name : '')),
        st.error ? h('p', { class: 'zkv-help', style: 'color:var(--color-accent)' }, t(st.error)) : null,
        this.row(t('method'), this.sel(c.count.method, [['samples', t('mSamples')], ['auto', t('mAuto')]], v => { en.stopCounting(); en.setCfg('count.method', v); })),
        h('p', { class: 'zkv-help' }, c.count.method === 'samples' ? t('mSamplesHelp') : t('mAutoHelp')),
        c.count.method === 'samples' ? sampleList : learnList,
        this.row(t('sensitivity'), this.range(c.count.sensitivity, 0, 1, 0.05, v => en.setCfg('count.sensitivity', v))),
        this.row(t('keepAwake'), this.sw(c.count.keepAwake, v => en.setCfg('count.keepAwake', v))));

      // --- narration
      const n = c.narrate;
      const narr = this.sec('narr', t('secNarrate'),
        h('p', { class: 'zkv-help' }, t('narrHelp')),
        h('button', { class: 'zkv-b pri zkv-big', onclick: () => st.narrating ? en.stopNarration() : en.startNarration() }, st.narrating ? t('stop') : t('start') + ' · ' + (z ? z.name : '')),
        this.row(t('source'), this.sel(n.source, [['tts', t('sTts')], ['recording', t('sRec')]], v => en.setCfg('narrate.source', v))),
        n.source === 'tts' ? this.row(t('voiceLang'), this.sel(n.voiceLang, [['app', t('vlApp')], ['ar', t('vlAr')]], v => en.setCfg('narrate.voiceLang', v))) : null,
        this.row(t('rate') + ' · ' + n.rate.toFixed(2) + '×', this.range(n.rate, 0.5, 2, 0.05, v => en.setCfg('narrate.rate', v))),
        this.row(t('gap') + ' · ' + (n.gapMs / 1000).toFixed(1) + ' sn', this.range(n.gapMs, 0, 6000, 100, v => en.setCfg('narrate.gapMs', v))),
        this.row(t('countUp'), this.sw(n.countUp, v => en.setCfg('narrate.countUp', v))),
        this.row(t('stops'), this.sel(n.stops, [['voice', t('stVoice')], ['vibrate', t('stVib')], ['none', t('stNone')]], v => en.setCfg('narrate.stops', v))),
        this.row(t('atTarget'), this.sel(n.atTarget, [['voice', t('stVoice')], ['vibrate', t('stVib')], ['none', t('stNone')]], v => en.setCfg('narrate.atTarget', v))),
        this.row(t('stopAtTarget'), this.sw(n.stopAtTarget, v => en.setCfg('narrate.stopAtTarget', v))));

      // --- commands
      const exs = t('ex');
      const cmd = this.sec('cmd', t('secCmd'),
        h('p', { class: 'zkv-help' }, t('cmdHelp')),
        h('button', { class: 'zkv-b pri zkv-big', onclick: () => en.listenCommand() }, h('i', { class: 'ph ph-microphone' }), ' ', st.commandListening ? t('listening') : t('speakNow')),
        h('div', { class: 'zkv-hint' }, st.lastHeard || ''),
        h('div', { class: 'zkv-help' }, t('examples')),
        h('div', { class: 'zkv-ex' }, (Array.isArray(exs) ? exs : []).map(x => h('button', { onclick: () => en.runText(x) }, x))));

      // --- hand sounds
      const acts = ['none', 'increment', 'decrement', 'tab+1', 'tab-1', 'theme+1', 'design+1', 'reset', 'resumeLast', 'listenCommand', 'toggleVoiceCount', 'toggleNarrate', 'speakStatus', 'closeApp'];
      const snd = this.sec('snd', t('secSnd'),
        h('p', { class: 'zkv-help' }, t('sndHelp')),
        this.row(t('secSnd'), this.sw(c.sounds.enabled, v => { en.setCfg('sounds.enabled', v); v ? en.startSounds() : en.stopSounds(); })),
        ['snap', 'clap', 'knock'].map(k => h('div', {},
          h('div', { class: 'zkv-z' }, h('b', { class: 'n' }, t('snd_' + k)),
            h('span', { class: 'c' }, ((en.soundExamples[k] || []).length || '') + ''),
            h('button', { class: 'zkv-b', onclick: e => this.teachSound(k, e.currentTarget) }, t('teach')),
            (en.soundExamples[k] || []).length ? h('button', { class: 'zkv-b', onclick: () => en.clearSoundExamples(k) }, t('clear')) : null),
          [1, 2, 3].map(nn => this.row('  ' + nn + ' ' + t('times'), this.sel(c.sounds.map[k + nn] || 'none', acts.map(a => [a, t('act_' + a)]), v => { c.sounds.map[k + nn] = v; en.save(); }))))));

      const sheet = h('div', { class: 'zkv-sheet' },
        h('div', { class: 'zkv-head' }, h('h3', {}, t('title')), h('button', { class: 'zkv-b', onclick: () => this.close() }, t('close'))),
        count, narr, cmd, snd);
      this.sheet.replaceChildren(sheet);
      sheet.scrollTop = scroll;
    },

    async recordSample(z, btn) {
      btn.disabled = true; btn.textContent = t('recording');
      this.toast(t('sayIt') + ': ' + z.name);
      try { await E().recordSample(z.id, (lvl, p) => { btn.textContent = t('recording') + ' ' + Math.round(p * 100) + '%'; }); }
      catch (e) { this.toast(t(e.message === 'tooShort' ? 'tooShort' : 'micDenied')); }
      this.render();
    },
    async learnOne(z, btn) {
      if (btn) { btn.disabled = true; btn.textContent = t('listening'); }
      this.toast(t('sayName') + ' ' + z.name);
      const heard = await E().learnName(z.id, z.name);
      this.toast(heard ? '✓ ' + heard : t('notUnderstood'));
      this.render();
    },
    async learnAll() { for (const z of E().s().zikirs) { this.hint(t('sayName') + ' ' + z.name); await E().learnName(z.id, z.name); } this.render(); },
    async teachSound(kind, btn) {
      btn.disabled = true; btn.textContent = t('teachHint');
      try { await E().recordSoundExample(kind); } catch (e) { this.toast(t('micDenied')); }
      this.render();
    }
  };
  ZKV.ui = UI;

  // boot once the React app has mounted
  function boot() {
    if (!root.__zkApp) return setTimeout(boot, 200);
    UI.mount();
    E().init();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(window);
