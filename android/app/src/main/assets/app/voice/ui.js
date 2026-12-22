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
.zkv-fab{position:fixed;right:max(14px,env(safe-area-inset-right));bottom:calc(84px + max(env(safe-area-inset-bottom), var(--zk-sab,0px)));z-index:60;display:flex;flex-direction:column;gap:10px;align-items:center}
.zkv-btn{width:clamp(46px,13vw,56px);height:clamp(46px,13vw,56px);border-radius:50%;border:1px solid var(--color-divider,#4446);background:var(--color-surface,#232532);color:var(--color-text,#eee);display:grid;place-items:center;font-size:24px;box-shadow:0 4px 14px #0004;cursor:pointer;-webkit-tap-highlight-color:transparent}
.zkv-btn.sm{width:40px;height:40px;font-size:18px}
.zkv-btn.live{background:var(--color-accent,#9184d9);color:#fff;border-color:transparent;animation:zkvPulse 1.4s infinite}
@keyframes zkvPulse{0%{box-shadow:0 0 0 0 color-mix(in srgb,var(--color-accent,#9184d9) 60%,transparent)}70%{box-shadow:0 0 0 14px transparent}100%{box-shadow:0 0 0 0 transparent}}
.zkv-pill{position:fixed;left:50%;transform:translateX(-50%);top:calc(10px + max(env(safe-area-inset-top), var(--zk-sat,0px)));z-index:61;display:flex;gap:8px;align-items:center;padding:7px 8px 7px 14px;border-radius:999px;background:var(--color-surface,#232532);color:var(--color-text,#eee);border:1px solid var(--color-divider,#4446);font-size:13px;box-shadow:0 4px 14px #0004;max-width:92vw}
.zkv-pill b{font-weight:700;white-space:nowrap}.zkv-pill .zkv-x{border:0;background:var(--color-accent,#9184d9);color:#fff;border-radius:999px;padding:4px 10px;font:inherit;cursor:pointer}
.zkv-lvl{width:36px;height:6px;border-radius:3px;background:var(--color-divider,#4446);overflow:hidden}.zkv-lvl i{display:block;height:100%;background:var(--color-accent,#9184d9);width:0}
.zkv-toast{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(150px + env(safe-area-inset-bottom));z-index:70;padding:9px 14px;border-radius:12px;background:#000c;color:#fff;font-size:14px;max-width:86vw;text-align:center;pointer-events:none;transition:opacity .3s}
.zkv-sheet-bg{position:fixed;inset:0;z-index:80;background:#0007;display:flex;align-items:flex-end;justify-content:center}
.zkv-sheet{width:100%;max-width:560px;max-height:88vh;overflow:auto;background:var(--color-bg,#161826);color:var(--color-text,#eee);border-radius:20px 20px 0 0;padding:14px 16px calc(20px + env(safe-area-inset-bottom));box-sizing:border-box}
.zkv-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}.zkv-head h3{margin:0;font-size:19px}
.zkv-sec{border-top:1px solid var(--color-divider,#4446);padding:10px 0}
.zkv-sec{border-top:0!important;padding:5px 0!important}
.zkv-sec>summary{list-style:none;display:flex;justify-content:space-between;align-items:center;font-weight:700;font-size:16px;cursor:pointer;padding:13px 14px;border-radius:16px;color:#fff;box-shadow:0 4px 14px #0003}
.zkv-sh{display:flex;align-items:center;gap:10px}.zkv-sh i{font-size:20px}
.zkv-car{transition:transform .2s}.zkv-sec[open] .zkv-car{transform:rotate(180deg)}
.zkv-sec.count>summary{background:linear-gradient(135deg,#16a34a,#0f766e)}.zkv-sec.narr>summary{background:linear-gradient(135deg,#2563eb,#4f46e5)}
.zkv-sec.cmd>summary{background:linear-gradient(135deg,#9333ea,#c026d3)}.zkv-sec.snd>summary{background:linear-gradient(135deg,#ea580c,#d97706)}
.zkv-body{padding:6px 4px 4px}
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
.zkv-sheet-bg.center{align-items:center;padding:16px;box-sizing:border-box}
.zkv-hub{width:100%;max-width:440px;max-height:92vh;overflow:auto;background:var(--color-bg,#161826);color:var(--color-text,#eee);border-radius:24px;padding:18px 16px 16px;box-sizing:border-box;box-shadow:0 20px 60px #0008}
.zkv-hub h3{margin:0;font-size:21px}.zkv-hub .sub{opacity:.65;font-size:13px;margin:2px 0 14px}
.zkv-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.zkv-act{position:relative;min-height:128px;border:0;border-radius:18px;padding:14px 12px;color:#fff;text-align:left;display:flex;flex-direction:column;justify-content:space-between;cursor:pointer;font:inherit;-webkit-tap-highlight-color:transparent;box-shadow:0 6px 18px #0004}
.zkv-act i{font-size:30px}.zkv-act b{font-size:16px;font-weight:700;line-height:1.15}.zkv-act small{display:block;font-size:11.5px;opacity:.88;line-height:1.3;margin-top:3px}
.zkv-act.on{outline:3px solid #fff;outline-offset:-3px}.zkv-act .st{position:absolute;top:10px;right:10px;font-size:11px;font-weight:700;background:#0005;border-radius:999px;padding:3px 8px}
.zkv-act.count{background:linear-gradient(135deg,#16a34a,#0f766e)}.zkv-act.narr{background:linear-gradient(135deg,#2563eb,#4f46e5)}
.zkv-act.cmd{background:linear-gradient(135deg,#9333ea,#c026d3)}.zkv-act.snd{background:linear-gradient(135deg,#ea580c,#d97706)}
.zkv-foot{display:flex;gap:8px;margin-top:12px}.zkv-foot .zkv-b{flex:1;min-height:44px}
.zkv-card-in{display:flex;align-items:center;gap:10px;cursor:pointer}
.zkv-pill{top:auto!important;left:auto!important;transform:none!important;right:calc(max(14px,env(safe-area-inset-right)) + 62px)!important;bottom:calc(92px + max(env(safe-area-inset-bottom), var(--zk-sab,0px)))!important;max-width:calc(100vw - 100px)!important}
.zkv-recrow{padding:6px 0;border-bottom:1px solid color-mix(in srgb,var(--color-divider,#4446) 50%,transparent)}
.zkv-recrow .c.ok{color:#22c55e;opacity:1;font-weight:700}
.zkv-b.rec{background:#dc2626;color:#fff;border-color:transparent;animation:zkvPulse 1.4s infinite}
.zkv-clips{display:flex;flex-wrap:wrap;gap:6px;margin:2px 0 6px}
.zkv-clip{display:inline-flex;border:1px solid var(--color-divider,#4446);border-radius:999px;overflow:hidden}
.zkv-clip button{border:0;background:transparent;color:inherit;font:inherit;font-size:12px;padding:5px 9px;cursor:pointer}.zkv-clip button+button{border-left:1px solid var(--color-divider,#4446);opacity:.7}
.zkv-note{background:color-mix(in srgb,var(--color-accent,#9184d9) 14%,transparent);border-radius:12px;padding:10px 12px;font-size:13px;line-height:1.4;margin:6px 0}
.zkv-live{position:fixed;left:0;right:0;bottom:0;height:0;z-index:85}
.zkv-live .glow{position:fixed;left:-15%;right:-15%;bottom:-60px;height:170px;filter:blur(30px);pointer-events:none;
  background:linear-gradient(90deg,#4285f4,#9b72cb,#d96570,#f4b400,#34a853,#4285f4);background-size:200% 100%;animation:zkvFlow 2.8s linear infinite,zkvBreath 1.5s ease-in-out infinite;opacity:.9}
.zkv-live.idle .glow{animation:zkvFlow 6s linear infinite;opacity:.45}
@keyframes zkvFlow{to{background-position:200% 0}}@keyframes zkvBreath{50%{transform:scaleY(1.4);opacity:1}}
.zkv-live .panel{position:fixed;left:12px;right:12px;bottom:calc(22px + max(env(safe-area-inset-bottom), var(--zk-sab,0px)));max-width:520px;margin:0 auto;
  background:color-mix(in srgb,var(--color-bg,#161826) 86%,transparent);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px);color:var(--color-text,#eee);
  border:1px solid var(--color-divider,#4446);border-radius:22px;padding:14px 14px 12px;text-align:center;box-shadow:0 10px 40px #0007}
.zkv-live .st{opacity:.65;font-size:13px}.zkv-live .said{font-size:19px;font-weight:600;min-height:26px;margin:4px 0}
.zkv-chips{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:10px}
.zkv-chips button{border:1px solid var(--color-divider,#4446);background:var(--color-surface,#232532);color:inherit;font:inherit;font-size:13.5px;border-radius:999px;padding:8px 13px;cursor:pointer}
.zkv-chips button.pri{background:var(--color-accent,#9184d9);color:#fff;border-color:transparent}
`;

  const UI = {
    mounted: false, sheet: null, openSec: null,
    host() { return document.querySelector('.zk-app') || document.body; },
    mount() {
      if (this.mounted || !document.body) return;
      this.mounted = true;
      document.head.appendChild(h('style', {}, CSS));
      this.fab = h('div', { class: 'zkv-fab' });
      // one voice button: tap = the chosen default (or the menu), hold = always the menu
      this.micBtn = h('button', { class: 'zkv-btn', 'aria-label': 'voice', onclick: () => { if (this._held) { this._held = false; return; } this.onFab(); } }, h('i', { class: 'ph ph-microphone' }));
      const hold = () => { clearTimeout(this._ht); this._ht = setTimeout(() => { this._held = true; navigator.vibrate && navigator.vibrate(20); this.assist(); }, 500); };
      ['pointerdown'].forEach(ev => this.micBtn.addEventListener(ev, hold));
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => this.micBtn.addEventListener(ev, () => clearTimeout(this._ht)));
      this.fab.append(this.micBtn);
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
      this.settingsCard();
      // counter + dhikr list only: Settings has its own Voice Control card, Statistics needs no mic
      // hidden like the other controls when the screen is locked
      const hide = !!s.modal || s.view !== 'main' || s.locked || !(s.tab === 'sayac' || s.tab === 'kutup');
      this.fab.style.display = hide || this.live ? 'none' : 'flex';
      if (!hide && !this.live) this.place();
      const live = this.busy();
      this.micBtn.classList.toggle('live', !!live);
      if (this._live !== !!live) { this._live = !!live; this.micBtn.firstChild.className = 'ph ' + (live ? 'ph-stop' : 'ph-microphone'); }
      // no separate status pill: the voice button itself shows Stop while anything runs
      this.pill.style.display = 'none';
      // rebuilding on every STT partial dropped taps (touchstart on a node that is gone by touchend)
      if (!tick && this.sheet) {
        const sg = this.sheetSig();
        if (sg !== this._sig) this.render();
        else { const hint = this.sheet.querySelector('.zkv-hint'); if (hint) hint.textContent = st.lastHeard || ''; }
      }
    },
    sheetSig() {
      const en = E(), st = en.state, s = en.s();
      return JSON.stringify([this._aiSt, this.mode, (en.recording() || {}).zid, this._noVoice, Object.keys(this._voices || {}).join(), st.counting, st.narrating, st.commandListening, st.soundsOn, st.error, en.cfg,
        s ? s.zikirs.map(z => [z.id, z.name, en.sampleCount(z.id)]) : 0, Object.keys(en.soundExamples).map(k => (en.soundExamples[k] || []).length)]);
    },
    // never on top of another control: try the free spots in order, re-checked when the layout changes
    place() {
      const s = E().s() || {};
      const key = [s.tab, s.design, s.layout, JSON.stringify(s.btn || {}), s.counterShape, innerWidth, innerHeight, s.compact, s.ctrlOpen].join('|');
      if (key === this._placeKey && Date.now() - (this._placedAt || 0) < 3000) return;
      this._placeKey = key; this._placedAt = Date.now();
      const f = this.fab, size = this.micBtn.offsetWidth || 52, m = 14;
      const nav = Math.max(84, (document.querySelector('.zk-app') ? innerHeight - (this.navTop() || innerHeight) + 10 : 84));
      const others = Array.from(document.querySelectorAll('.zk-app [style*="cursor:pointer"], .zk-app [style*="cursor: pointer"]'))
        .map(el => el.getBoundingClientRect()).filter(r => r.width > 0 && r.height > 0 && r.bottom > innerHeight * 0.35);
      const free = (x, y) => others.every(r => x + size + 8 < r.left || x - 8 > r.right || y + size + 8 < r.top || y - 8 > r.bottom);
      const spots = [];
      for (let up = 0; up <= 4; up++) {
        const y = innerHeight - nav - size - up * (size + 12);
        spots.push([innerWidth - m - size, y], [m, y]);
      }
      const pick = spots.find(([x, y]) => y > 60 && free(x, y)) || spots[0];
      f.style.left = pick[0] + 'px'; f.style.top = pick[1] + 'px'; f.style.right = 'auto'; f.style.bottom = 'auto';
    },
    // top edge of the app's bottom navigation bar (the last full-width bar at the bottom)
    navTop() {
      const bars = Array.from(document.querySelectorAll('.zk-app *')).filter(el => { const r = el.getBoundingClientRect(); return r.width >= innerWidth * 0.9 && r.height > 40 && r.height < 120 && r.bottom >= innerHeight - 4; });
      return bars.length ? Math.min(...bars.map(el => el.getBoundingClientRect().top)) : 0;
    },
    rtl() { return ((E().s() || {}).lang) === 'ar'; },
    busy() { const st = E().state; return st.counting || st.narrating || st.commandListening || st.soundsOn; },
    onFab() {
      const en = E();
      if (this.busy()) { if (en.state.commandListening && ZKV.native.sttStop) ZKV.native.sttStop(); en.stopAll(); if (en.cfg.sounds.enabled) en.setCfg('sounds.enabled', false); this.toast(t('stopped')); return; }
      const a = en.cfg.ui.tap;
      if (a && a !== 'ask') this.run(a); else this.open('hub');
    },
    // headset play/pause: stop what runs, otherwise start the default (recitation if none chosen)
    headset() { const a = E().cfg.ui.tap; if (this.busy()) this.onFab(); else this.run(a && a !== 'ask' ? a : 'narr'); },
    // the four voice features, started the same way from the menu, the default tap and the settings
    async run(a) {
      const en = E(), st = en.state;
      if (a === 'count') { if (st.counting) return en.stopCounting(); await en.startCounting(); const er = en.state.error; if (er) { this.toast(er === 'needSamples' && en.state.errorName ? en.state.errorName + ' ' + t('needSamplesFor') + ' (' + en.state.errorHave + '/3)' : t(er)); if (er === 'needSamples' || er === 'noStt') this.open('count'); } }
      else if (a === 'narr') { st.narrating ? en.stopNarration() : en.startNarration(); }
      else if (a === 'cmd') { if (st.commandListening) { ZKV.native.sttStop && ZKV.native.sttStop(); return; } this.assist(); }
      else if (a === 'snd') { const on = !st.soundsOn; en.setCfg('sounds.enabled', on); on ? en.startSounds().catch(() => this.toast(t('micDenied'))) : en.stopSounds(); }
    },
    toast(msg) {
      if (!this.toastEl) return;
      this.toastEl.textContent = msg; this.toastEl.style.opacity = 1;
      clearTimeout(this._tt); this._tt = setTimeout(() => { this.toastEl.style.opacity = 0; }, 2200);
    },
    hint(text) { const el = this.sheet && this.sheet.querySelector('.zkv-hint'); if (el) el.textContent = text; else this.toast('🎙 ' + text); },

    open(sec) {
      this.mode = sec === 'hub' ? 'hub' : 'settings';
      // the whole settings page opens with every section closed; a named section (count, narr…) opens alone
      if (sec !== 'hub') this.openSec = (sec && sec !== 'settings') ? sec : null;
      if (!this.sheet) { this.sheet = h('div', { class: 'zkv-sheet-bg', onclick: e => { if (e.target === this.sheet) this.close(); } }); document.body.appendChild(this.sheet); }
      this.sheet.classList.toggle('center', this.mode === 'hub');
      this.sheet.dir = this.rtl() ? 'rtl' : 'ltr';
      this._sig = null; this.render();
    },
    close() { if (this.sheet) this.sheet.remove(); this.sheet = null; },

    // ---------------- sheet
    sw(on, fn) { const i = h('input', { type: 'checkbox' }); i.checked = !!on; i.onchange = () => fn(i.checked); return h('label', { class: 'zkv-sw' }, i, h('span')); },
    sel(val, opts, fn) { const s = h('select', { class: 'zkv-sel', onchange: e => fn(e.target.value) }, opts.map(([v, l]) => { const o = h('option', { value: v }, l); if (String(v) === String(val)) o.selected = true; return o; })); return s; },
    range(val, min, max, step, fn) { const r = h('input', { type: 'range', min, max, step, class: 'zkv-num' }); r.value = val; r.onchange = () => fn(parseFloat(r.value)); return r; },
    row(label, ctrl) { return h('div', { class: 'zkv-row' }, h('label', {}, label), ctrl); },
    // accordion: one section open at a time (fits small screens); headers in the menu's colours
    sec(id, title, ...body) {
      const icon = { count: 'ph-waveform', narr: 'ph-speaker-high', cmd: 'ph-chat-circle-dots', snd: 'ph-hands-clapping' }[id];
      const d = h('details', { class: 'zkv-sec ' + id }, h('summary', {}, h('span', { class: 'zkv-sh' }, icon ? h('i', { class: 'ph ' + icon }) : null, title), h('i', { class: 'ph ph-caret-down zkv-car' })), h('div', { class: 'zkv-body' }, ...body));
      if (this.openSec === id) d.open = true;
      d.addEventListener('toggle', () => {
        if (!d.isConnected) return; // a re-render replaced this node
        if (!d.open) { if (this.openSec === id) this.openSec = null; return; }
        this.openSec = id;
        this.sheet && this.sheet.querySelectorAll('details.zkv-sec').forEach(x => { if (x !== d) x.open = false; });
        setTimeout(() => d.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30);
      });
      return d;
    },
    render() {
      const en = E(), c = en.cfg, st = en.state, s = en.s(); if (!s || !this.sheet) return;
      this._sig = this.sheetSig();
      if (this.mode === 'hub') return this.renderHub();
      const scroll = this.sheet.firstChild ? this.sheet.firstChild.scrollTop : 0;
      const z = en.active();

      // --- count by voice
      const zs = s.zikirs;
      const sampleList = h('div', {}, h('p', { class: 'zkv-help' }, t('recHelp')), zs.map(x => this.recRow(x.id, x.name)));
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
        c.count.method === 'samples' ? null : [h('p', { class: 'zkv-help' }, t('mAutoHelp')),
          this.row(t('sttLang'), this.sel(c.count.lang || 'app', [['app', t('vlApp')], ['tr', 'Türkçe'], ['en', 'English'], ['ar', 'العربية'], ['id', 'Bahasa Indonesia'], ['hi', 'हिन्दी'], ['zh', '中文']], v => { en.stopCounting(); en.setCfg('count.lang', v); })),
          this.row(t('sttOffline'), this.sw(c.stt.offline !== false, v => en.setCfg('stt.offline', v)))],
        c.count.method === 'samples' ? sampleList : learnList,
        this.row(t('sensitivity'), this.range(c.count.sensitivity, 0, 1, 0.05, v => en.setCfg('count.sensitivity', v))),
        this.row(t('feedback'), this.sw(c.count.feedback, v => en.setCfg('count.feedback', v))),
        this.row(t('keepAwake'), this.sw(c.count.keepAwake, v => en.setCfg('count.keepAwake', v))));

      // --- narration
      const n = c.narrate;
      const narr = this.sec('narr', t('secNarrate'),
        h('p', { class: 'zkv-help' }, t('narrHelp')),
        h('button', { class: 'zkv-b pri zkv-big', onclick: () => st.narrating ? en.stopNarration() : en.startNarration() }, st.narrating ? t('stop') : t('start') + ' · ' + (z ? z.name : '')),
        this.row(t('source'), this.sel(n.source, [['tts', t('sTts')], ['recording', t('sRec')]], v => en.setCfg('narrate.source', v))),
        n.source === 'tts' ? [
          this.row(t('narrLang'), this.sel(n.voiceLang, [['app', t('vlApp')], ['tr', 'Türkçe'], ['en', 'English'], ['ar', 'العربية'], ['id', 'Bahasa Indonesia'], ['hi', 'हिन्दी'], ['zh', '中文']], v => { this._noVoice = null; en.setCfg('narrate.voiceLang', v); })),
          this.row(t('voicePick'), this.voiceSel()),
          this.voiceHelp(),
          ZKV.tts ? ZKV.tts.section() : null,                       // natural voices gallery (tts-gallery.js)
          this.row(t('pitch') + ' · ' + (n.pitch || 1).toFixed(2), this.range(n.pitch || 1, 0.6, 1.6, 0.05, v => en.setCfg('narrate.pitch', v))),
          this.row(t('format'), this.sel(n.format || 'name', [['name', t('fName')], ['nameCount', t('fNameCount')]], v => en.setCfg('narrate.format', v))),
          h('button', { class: 'zkv-b', onclick: () => { const zz = en.active(); if (zz) { const x = en.narrationText(zz); en.speak(x.text, { lang: x.lang, rate: n.rate }); } } }, h('i', { class: 'ph ph-speaker-high' }), ' ', t('preview'))
        ] : null,
        n.source === 'tts' ? this.row(t('rate') + ' · ' + n.rate.toFixed(2) + '×', this.range(n.rate, 0.5, 2, 0.05, v => en.setCfg('narrate.rate', v))) : h('p', { class: 'zkv-help' }, t('recPaceHelp')),
        this.row(t('gap') + ' · ' + (n.gapMs / 1000).toFixed(1) + ' sn', this.range(n.gapMs, 0, 6000, 100, v => en.setCfg('narrate.gapMs', v))),
        this.row(t('countUp'), this.sw(n.countUp, v => en.setCfg('narrate.countUp', v))),
        this.row(t('stops'), this.sel(n.stops, [['voice', t('stVoice')], ['vibrate', t('stVib')], ['none', t('stNone')]], v => en.setCfg('narrate.stops', v))),
        this.row(t('atTarget'), this.sel(n.atTarget, [['voice', t('stVoice')], ['vibrate', t('stVib')], ['none', t('stNone')]], v => en.setCfg('narrate.atTarget', v))),
        this.row(t('stopAtTarget'), this.sw(n.stopAtTarget, v => en.setCfg('narrate.stopAtTarget', v))));

      // --- commands
      const exs = t('ex');
      const cmd = this.sec('cmd', t('secCmd'),
        h('p', { class: 'zkv-help' }, t('cmdHelp')),
        h('button', { class: 'zkv-b pri zkv-big', onclick: () => this.assist() }, h('i', { class: 'ph ph-microphone' }), ' ', st.commandListening ? t('listening') : t('speakNow')),
        h('div', { class: 'zkv-hint' }, st.lastHeard || ''),
        this.row(t('sttLang'), this.sel(c.commands.lang || 'app', [['app', t('vlApp')], ['tr', 'Türkçe'], ['en', 'English'], ['ar', 'العربية'], ['id', 'Bahasa Indonesia'], ['hi', 'हिन्दी'], ['zh', '中文']], v => { en.setCfg('commands.lang', v); if (c.commands.wake) { en.stopWake(); en.startWake(); } })),
        this.row(t('ai'), this.sw(c.ai.on, async v => { en.setCfg('ai.on', v); en._aiStatus = null; if (v && ZKV.native.aiPrepare && (await ZKV.native.aiStatus()) === 'downloadable') { this._aiSt = 'downloading'; this._sig = null; this.render(); this._aiSt = await ZKV.native.aiPrepare(); } this._sig = null; this.render(); })),
        this.aiHelp(),
        this.row(t('wake'), this.sw(c.commands.wake, async v => { if (v && ZKV.native.micPermission && !(await ZKV.native.micPermission())) { this.toast(t('micDenied')); return; } en.setCfg('commands.wake', v); v ? en.startWake() : en.stopWake(); })),
        c.commands.wake ? [h('p', { class: 'zkv-help' }, t('wakeHelp')), this.recRow(en.WAKE, t('wakeRec'))] : null,
        h('div', { class: 'zkv-help' }, t('examples')),
        h('div', { class: 'zkv-ex' }, (Array.isArray(exs) ? exs : []).map(x => h('button', { onclick: async () => { const ok = await en.runText(x); this.toast((ok ? '✓ ' : '') + x); } }, x))));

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
        this.row(t('tapAction'), this.tapSel()), h('p', { class: 'zkv-help' }, t('holdHint')),
        count, narr, cmd, snd);
      this.sheet.replaceChildren(sheet);
      sheet.scrollTop = scroll;
    },

    // ---- live voice assistant (hold the voice button, the hub's Voice commands card, or the wake word)
    liveShow(state, said, chips) {
      if (!this.live) { this.live = h('div', { class: 'zkv-live' }); document.body.appendChild(this.live); }
      this.live.dir = this.rtl() ? 'rtl' : 'ltr';
      this.live.className = 'zkv-live' + (state === 'listening' ? '' : ' idle');
      this.live.replaceChildren(h('div', { class: 'glow' }), h('div', { class: 'panel' },
        h('div', { class: 'st' }, state === 'listening' ? t('listeningNow') : state === 'unknown' ? t('didYouMean') : state === 'none' ? t('notHeard') : '✓'),
        h('div', { class: 'said' }, said || (state === 'listening' ? t('saySomething') : '')),
        chips && chips.length ? h('div', { class: 'zkv-chips' }, chips) : null));
    },
    liveHide() { if (this.live) { this.live.remove(); this.live = null; } this.refresh(); },
    heard(text) { const el = this.live && this.live.querySelector('.said'); if (el) el.textContent = text; else this.hint(text); },
    // A conversation: keeps listening for the next command until the user says "tamam /
    // kapat / bitti", says "durdur", taps Close, or says nothing for 45 s.
    async assist(first) {
      const en = E();
      if (this._assisting) return;
      if (!ZKV.native.sttStart) { this.toast(t('noStt')); return; }
      this._assisting = true; this._liveClosed = false;
      // the assistant hears only the user: recitation pauses while it listens, then goes on
      const resumeNarr = en.state.narrating; if (resumeNarr) en.stopNarration();
      en.stopWake(); this.close();
      const closeBtn = () => h('button', { onclick: () => { this._liveClosed = true; ZKV.native.sttStop && ZKV.native.sttStop(); this.liveHide(); } }, t('close'));
      const EXIT = /^(tamam|tamamdir|kapat|kapa|bitti|yeter|vazgec|iptal|tesekkurler|tesekkur ederim|sagol|sag ol|gorusuruz|done|close|thanks|thank you|ok|okay|cancel|thats all|that s all)( (zikirci|dhikrer))?$/;
      const QUIET_MS = 45000;
      let lastSaid = Date.now(), asking = null, chips = null;
      try {
        while (!this._liveClosed) {
          this.liveShow('listening', asking ? t(asking) : '', (chips || []).concat([closeBtn()])); this.refresh();
          const text = first != null ? first : await en.hear(p => this.heard(p));
          first = null;
          if (this._liveClosed) break;
          if (text == null) break;                          // no mic permission
          const said = text.trim(), n = ZKV.norm(said);
          if (!said) { if (Date.now() - lastSaid > QUIET_MS) break; await this.pause(150); continue; }
          lastSaid = Date.now(); chips = null;
          if (EXIT.test(n)) break;
          if (/^(dur|durdur|stop|sus|kes)$/.test(n)) { this._noResume = true; break; }
          if (asking === 'sayNewName') { en.renameActive(said); this.liveShow('ok', '✓ ' + said); asking = null; await this.pause(900); continue; }
          const cmds = en.parse(said);
          const ok = await en.runText(said);
          if (en._ask === 'rename') { en._ask = null; asking = 'sayNewName'; continue; }
          if (ok) {
            this.liveShow('ok', said); await this.pause(800);
            if (cmds.some(c => c.type === 'stop' || c.type === 'closeApp' || c.type === 'stopListening' || (c.type === 'narrate' && !c.on))) { this._noResume = true; break; }
            continue;
          }
          // not understood: ask the phone's own AI to rewrite it into a known command
          if (await en.aiReady()) {
            this.liveShow('ok', t('aiThinking'));
            const ai = await en.aiRewrite(said);
            if (ai && await en.runText(ai)) { this.liveShow('ok', '✦ ' + ai); await this.pause(1100); continue; }
          }
          // still not understood: show the closest commands and keep listening
          chips = en.suggest(said).map(x => h('button', { class: 'pri', onclick: async () => { chips = null; const done = await en.runText(x); this.toast((done ? '✓ ' : '') + x); } }, x));
          this.liveShow('unknown', '"' + said + '"', chips.concat([closeBtn()])); await this.pause(1600);
        }
      } finally {
        this._assisting = false; this.liveHide();
        if (resumeNarr && !this._noResume) en.startNarration();
        this._noResume = false;
        if (en.cfg.commands.wake) setTimeout(() => en.startWake(), 400);
      }
    },
    pause(ms) { return new Promise(r => setTimeout(r, ms)); },

    // ---- per-dhikr recordings: start/stop by hand, play back, delete
    recRow(id, name) {
      const en = E(), n = en.sampleCount(id), rec = en.recording(), mine = rec && rec.zid === id, min = en.minSamples;
      const btn = mine
        ? h('button', { class: 'zkv-b rec', onclick: () => this.stopRec() }, h('i', { class: 'ph ph-stop' }), ' ', t('recStop'), ' ', h('span', { class: 'zkv-rt' }, '0.0 s'))
        : h('button', { class: 'zkv-b', disabled: !!rec, onclick: () => this.startRec(id) }, h('i', { class: 'ph ph-record' }), ' ', t('recStart'));
      const clips = Array.from({ length: n }, (_, i) => h('span', { class: 'zkv-clip' },
        h('button', { 'aria-label': t('play'), onclick: () => en.playSample(id, i) }, h('i', { class: 'ph ph-play' }), ' ', String(i + 1)),
        h('button', { 'aria-label': t('del'), onclick: () => en.deleteSample(id, i) }, h('i', { class: 'ph ph-x' }))));
      return h('div', { class: 'zkv-recrow' },
        h('div', { class: 'zkv-z' }, h('span', { class: 'n' }, name, ' ', h('span', { class: 'c' + (n >= min ? ' ok' : '') }, n >= min ? '✓ ' + n : n + '/' + min)), btn),
        n ? h('div', { class: 'zkv-clips' }, clips) : null);
    },
    startRec(id) {
      E().beginSample(id).catch(() => this.toast(t('micDenied')));
      clearInterval(this._recT);
      this._recT = setInterval(() => { const r = E().recording(), el = this.sheet && this.sheet.querySelector('.zkv-rt'); if (!r) return clearInterval(this._recT); if (el) el.textContent = (r.ms / 1000).toFixed(1) + ' s'; }, 100);
    },
    async stopRec() { clearInterval(this._recT); try { await E().endSample(); } catch (e) { this.toast(t('tooShort')); } },

    // ---- narration voices
    voiceSel() {
      const en = E(), L = en.narrLang(); this._voices = this._voices || {};
      const list = this._voices[L];
      if (!list) {
        if (this._vFor !== L) { this._vFor = L; en.voicesFor(en.locOf(L)).then(v => { this._voices[L] = v; this._vFor = null; this._sig = null; this.render(); }); }
        return this.sel('', [['', '…']], () => {});
      }
      const q = v => v.quality === 'neural' ? ZKV.tts.t('natural') : v.quality === 'premium' ? t('qPremium') : v.quality === 'enhanced' ? t('qEnhanced') : t('qDefault');
      const pretty = (v, i) => (ZKV.native.host === 'android' && v.quality !== 'neural' ? 'Ses ' + (i + 1 - list.filter(x => x.quality === 'neural').length) : v.name) + ' · ' + q(v) + (v.gender ? ' · ' + t(v.gender) : '') + (v.network ? ' · ' + t('online') : '');
      return this.sel((en.cfg.narrate.voice || {})[L] || '', [['', t('voiceAuto')]].concat(list.map((v, i) => [v.id, pretty(v, i)])),
        v => { en.cfg.narrate.voice = Object.assign({}, en.cfg.narrate.voice, { [L]: v }); en.save(); });
    },
    voiceHelp() {
      const L = E().narrLang(), list = (this._voices || {})[L];
      if (this._noVoice !== L && !(list && !list.length)) return null;
      return h('div', { class: 'zkv-note' }, h('b', {}, t('noVoice')), h('br'), ZKV.native.host === 'ios' ? t('getVoiceIos') : t('getVoiceAndroid'),
        ZKV.native.installVoices ? h('div', { style: 'margin-top:8px' }, h('button', { class: 'zkv-b pri', onclick: () => ZKV.native.installVoices() }, t('getVoiceBtn'))) : null);
    },
    noVoice(lang) { const L = String(lang || '').split('-')[0]; this._noVoice = L; this._voices && delete this._voices[L]; this.toast(t('noVoice')); this.open('narr'); },

    aiHelp() {
      if (!ZKV.native.aiStatus) return null;
      if (!this._aiSt) { this._aiSt = '…'; ZKV.native.aiStatus().then(st => { this._aiSt = st; this._sig = null; this.render(); }); return null; }
      const H = t('aiHelp'); return this._aiSt === '…' ? null : h('p', { class: 'zkv-help' }, (H && H[this._aiSt]) || '');
    },
    tapSel() { const en = E(); return this.sel(en.cfg.ui.tap, [['ask', t('taAsk')], ['count', t('secCount')], ['narr', t('secNarrate')], ['cmd', t('secCmd')], ['snd', t('secSnd')]], v => en.setCfg('ui.tap', v)); },
    renderHub() {
      const st = E().state;
      const card = (id, cls, icon, on) => h('button', { class: 'zkv-act ' + cls + (on ? ' on' : ''), onclick: () => { if (!on) this.close(); this.run(id); } },
        on ? h('span', { class: 'st' }, t('stop')) : null,
        h('i', { class: 'ph ' + icon }),
        h('span', {}, h('b', {}, t(id === 'count' ? 'secCount' : id === 'narr' ? 'secNarrate' : id === 'cmd' ? 'secCmd' : 'secSnd')), h('small', {}, t('d_' + id))));
      this.sheet.replaceChildren(h('div', { class: 'zkv-hub' },
        h('div', { class: 'zkv-head' }, h('h3', {}, t('title')), h('button', { class: 'zkv-b', onclick: () => this.close() }, t('close'))),
        h('p', { class: 'sub' }, t('hubSub')),
        h('div', { class: 'zkv-grid' },
          card('count', 'count', 'ph-waveform', st.counting), card('narr', 'narr', 'ph-speaker-high', st.narrating),
          card('cmd', 'cmd', 'ph-chat-circle-dots', st.commandListening), card('snd', 'snd', 'ph-hands-clapping', st.soundsOn)),
        this.row(t('tapAction'), this.tapSel()),
        h('div', { class: 'zkv-foot' },
          this.busy() ? h('button', { class: 'zkv-b pri', onclick: () => { E().stopAll(); E().setCfg('sounds.enabled', false); } }, t('stopAll')) : null,
          h('button', { class: 'zkv-b', onclick: () => this.open('settings') }, h('i', { class: 'ph ph-gear' }), ' ', t('settings')))));
    },
    // the app's Settings tab gets a "Voice control" card that opens the full voice settings
    settingsCard() {
      const s = E().s(); if (!s || s.tab !== 'ayar' || s.view !== 'main') return;
      if (document.getElementById('zkv-set-card')) return;
      const bell = document.querySelector('.zk-app .card .ph-bell'); const anchor = bell && bell.closest('.card'); if (!anchor) return;
      const c = h('div', { id: 'zkv-set-card', class: 'card', style: 'box-shadow:var(--shadow-sm);cursor:pointer', onclick: () => this.open('settings') },
        h('div', { class: 'zkv-card-in' }, h('i', { class: 'ph ph-microphone', style: 'color:var(--color-accent);font-size:19px' }),
          h('div', { style: 'flex:1' }, h('div', { style: 'font-weight:600;font-size:14px' }, t('title')), h('div', { style: 'font-size:11.5px;opacity:.55' }, t('cardDesc'))),
          h('i', { class: 'ph ph-caret-right', style: 'font-size:16px;opacity:.45' })));
      anchor.parentNode.insertBefore(c, anchor);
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
