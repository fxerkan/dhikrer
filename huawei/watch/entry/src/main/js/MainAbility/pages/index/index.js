import app from '@system.app';
import brightness from '@system.brightness';
import device from '@system.device';
import t, { LANG_NAMES, LANGS } from '../../common/i18n.js';
import store from '../../common/store.js';
import themes from '../../common/themes.js';
import link from '../../common/link.js';

var PRESETS = [0, 33, 99, 100, 1000];
var VIEWS = 4; // 0 counter, 1 dhikr list, 2 stats, 3 settings
var refresh = null;
var BEADS = 33;
var lastSwipe = 0;

function fmt(n) { return n >= 10000 ? Math.floor(n / 1000) + 'k' : String(n); }

export default {
  data: {
    view: 0, name: '', count: 0, targetText: '', percent: 0, ask: false, askText: '', beads: [], beadsFor: '',
    w: 466, h: 466, cx: 233, cy: 233, rr: 220, dotsX: 193, dotsY: 438,
    about: '', ver: '', langLabel: '', syncText: '', listH: 260, setH: 340, totD: 0, totW: 0, totM: 0, totY: 0, topText: '', srows: [], rows: [], targetLabel: '', confirm: false, today: 0, week: 0, themeLabel: '', s: {},
    bg: '#161826', surface: '#232532', accent: '#9184d9', fg: '#e9e9ed', muted: '#9a9bab', t: t('tr')
  },
  onInit: function () {
    var self = this;
    try { var info = app.getInfo(); this.ver = info && info.versionName ? info.versionName : ''; } catch (e) { this.ver = ''; }
    // size everything from the real screen (GT models are 454 or 466 px), so the ring is centred and whole
    device.getInfo({ success: function (d) { self.layout(d.windowWidth || 466, d.windowHeight || 466); }, fail: function () { self.layout(466, 466); } });
    refresh = function () { self.draw(); };
    store.on(refresh);
    this.draw();
    store.ready(function () { self.draw(); if (store.settings.keepOn) brightness.setKeepScreenOn({ keepScreenOn: true }); });
  },
  onDestroy: function () { store.off(refresh); store.flush(); },
  // lite pages: never name a method `render` (it is the page's own template function)
  draw: function () {
    var v = store.view(), a = store.active(), lang = store.lang(), tr = t(lang), th = store.theme();
    this.t = tr;
    this.about = (lang === 'tr' ? 'Zikirci' : 'Dhikrer') + (this.ver ? ' v' + this.ver : '');
    this.bg = th.bg; this.surface = th.surface; this.accent = th.accent; this.fg = th.text; this.muted = th.muted;
    var st = store.settings;
    this.s = { theme: st.theme, keepOn: !!st.keepOn, ring: st.ring === 'beads' ? 'beads' : 'line', tapHaptic: st.tapHaptic !== false, milestoneHaptic: st.milestoneHaptic !== false };
    this.langLabel = st.lang ? LANG_NAMES[st.lang] : tr.followPhone + ' \u00b7 ' + (LANG_NAMES[v.lang] || v.lang);
    if (!this.syncText) this.syncText = tr.never;
    var name = themes.name(th.id, lang);
    this.themeLabel = store.settings.theme ? name : tr.followPhone + ' \u00b7 ' + name;
    this.rows = v.zikirs.map(function (z) {
      return { id: String(z.id), name: z.name, on: !!a && String(a.id) === String(z.id), label: z.target > 0 ? z.count + '/' + z.target : String(z.count) };
    });
    if (!a) return;
    this.name = a.name; this.count = a.count;
    this.targetText = a.target > 0 ? '/ ' + a.target : tr.none;
    this.percent = a.target > 0 ? Math.min(100, Math.floor(a.count * 100 / a.target)) : 0;
    this.targetLabel = tr.target + ': ' + (a.target > 0 ? a.target : '\u221e');
    this.today = a.today || 0; this.week = a.week || 0;
    if (this.view === 2) this.drawStats(tr);
    if (this.s.ring === 'beads') this.drawBeads(a);
  },
  layout: function (w, h) {
    this.w = w; this.h = h; this.cx = Math.floor(w / 2); this.cy = Math.floor(h / 2);
    this.rr = Math.floor(Math.min(w, h) / 2) - 12; // stroke 18 px, all of it on screen
    this.dotsX = this.cx - 40; this.dotsY = h - 30;
    this.listH = h - 220; this.setH = h - 134;
    this.draw();
  },
  // prayer-bead ring: 33 beads, lit up to the progress (or count mod 33 without a target).
  // Bead positions are made once per screen size; a tap only flips `on`, so the 33 elements are
  // not rebuilt on every tap (rebuilding them dropped taps on the GT simulator).
  drawBeads: function (a) {
    var lit = a.target > 0 ? Math.round(Math.min(1, a.count / a.target) * BEADS) : (a.count % BEADS);
    if (a.target <= 0 && a.count > 0 && lit === 0) lit = BEADS;
    if (this.beads.length !== BEADS || this.beadsFor !== this.w + 'x' + this.h) {
      var r = Math.min(this.w, this.h) / 2 - 16, out = [];
      for (var i = 0; i < BEADS; i++) {
        var ang = (i / BEADS) * 2 * Math.PI - Math.PI / 2;
        out.push({ x: Math.round(this.cx + r * Math.cos(ang) - 10), y: Math.round(this.cy + r * Math.sin(ang) - 10), on: i < lit });
      }
      this.beads = out; this.beadsFor = this.w + 'x' + this.h;
      return;
    }
    for (var k = 0; k < BEADS; k++) if (this.beads[k].on !== (k < lit)) this.beads[k].on = k < lit;
  },
  drawStats: function (tr) {
    var st = store.stats();
    this.totD = fmt(st.tot.d); this.totW = fmt(st.tot.w); this.totM = fmt(st.tot.m); this.totY = fmt(st.tot.y);
    this.topText = st.top ? st.top.name + ' \u00b7 ' + st.top.y : '-';
    this.srows = st.rows.map(function (r) {
      return { id: r.id, title: r.name + '  ' + r.y, line: tr.today + ' ' + r.d + ' \u00b7 ' + tr.week + ' ' + r.w + ' \u00b7 ' + tr.month + ' ' + r.m };
    });
  },
  tap: function () {
    var a = store.active(); if (!a) return;
    var reached = a.target > 0 && a.count < a.target && a.count + 1 >= a.target;
    store.add(1);
    if (reached) { this.askText = this.t.restartDone; this.ask = true; }
  },
  askRestart: function () { this.askText = ''; this.ask = true; },
  closeAsk: function () { this.ask = false; },
  restart: function () { this.ask = false; store.reset(); },
  cycleRing: function () { store.setSetting('ring', store.settings.ring === 'beads' ? 'line' : 'beads'); },
  // lists get the swipe too (lite events do not reach the page behind them); a swipe that
  // arrives twice within 300 ms is one swipe
  swipe: function (e) {
    var now = Date.now();
    if (e.direction === 'left' || e.direction === 'right') { if (now - lastSwipe < 300) return; lastSwipe = now; }
    if (e.direction === 'left' && this.view < VIEWS - 1) { store.flush(); this.view = this.view + 1; if (this.view === 2) this.drawStats(this.t); }
    else if (e.direction === 'right' && this.view > 0) { this.view = this.view - 1; if (this.view === 2) this.drawStats(this.t); }
    else if (this.view === 0 && e.direction === 'up') store.next(1);
    else if (this.view === 0 && e.direction === 'down') store.next(-1);
  },
  pick: function (id) { store.select(String(id)); this.view = 0; },
  cycleTarget: function () {
    var a = store.active(); if (!a) return;
    var i = PRESETS.indexOf(a.target);
    store.setTarget(PRESETS[(i + 1) % PRESETS.length]);
  },
  reset: function () {
    if (!this.confirm) { this.confirm = true; var self = this; setTimeout(function () { self.confirm = false; }, 3000); return; }
    this.confirm = false; store.reset();
  },
  cycleTheme: function () { store.setSetting('theme', themes.next(store.settings.theme || '')); },
  toggle: function (k) {
    var v = !store.settings[k];
    store.setSetting(k, v);
    if (k === 'keepOn') brightness.setKeepScreenOn({ keepScreenOn: v });
  },
  cycleLang: function () {
    var i = LANGS.indexOf(store.settings.lang || '');
    store.setSetting('lang', i === LANGS.length - 1 ? '' : LANGS[i + 1]);
  },
  syncNow: function () {
    var self = this;
    store.flush();
    this.syncText = this.t.sending;
    link.ping(store, function (r, code) {
      self.syncText = r === 'ok' ? self.t.sentOk : r === 'noLink' ? self.t.noLink : (r === 'closed' ? self.t.openPhone : self.t.sentFail) + (code ? ' (' + code + ')' : '');
    });
  }
};
