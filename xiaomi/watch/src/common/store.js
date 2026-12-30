// Watch state for the Huawei lite wearable app: snapshot + unsent ops, kept in
// @system.storage so counting works with the phone far away. Pages read
// store.view() and call the actions; link.js moves ops to the phone and
// brings the phone's snapshot back (docs/watch.md).
import storage from '@system.storage';
import vibrator from '@system.vibrator';
import core from './core.js';
import link from './link.js';
import themes from './themes.js';

var K_BASE = 'zk_base', K_OPS = 'zk_ops', K_SET = 'zk_set', K_HIST = 'zk_hist';
var KEEP_DAYS = 400;

function dayKey(d) { return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
// GT 6 refuses to install a package with reqPermissions (installer error 46: "Invalid value entered for
// module.abilities.permissions", 2026-12-22), so VIBRATE is not declared; the call is tried anyway and
// a refusal is logged (DevEco Assistant > Logs shows it).
function buzz(mode) {
  try { vibrator.vibrate({ mode: mode, success: function () {}, fail: function (d, code) { console.info('zk vibrate fail ' + code + ' ' + d); } }); }
  catch (e) { console.info('zk vibrate error ' + e); }
}
var SEAL_MS = 1500;

var store = {
  base: core.defaults('tr'),
  queue: new core.Queue([]),
  // theme / lang '' = same as the phone; ring 'line' or 'beads'
  settings: { theme: '', lang: '', keepOn: false, ring: 'line', tapHaptic: true, milestoneHaptic: true },
  hist: {}, // counts made on this watch per day: { 20261222: { zikirId: n } }, for the stats page
  listeners: [],
  sealTimer: null,
  loaded: false,

  // Pages import this module themselves: lite wearables give pages no app object, and each
  // page may get its own copy of the module, so every page asks for ready() before reading.
  waiters: [],
  loading: false,
  ready: function (fn) {
    if (this.loaded) { fn(); return; }
    this.waiters.push(fn);
    if (!this.loading) this.load();
  },
  load: function (done) {
    if (this.loading) { if (done) this.waiters.push(done); return; }
    this.loading = true;
    var self = this, left = 4;
    function one() {
      if (--left !== 0) return;
      self.loaded = true; self.notify(); link.start(self);
      var w = self.waiters; self.waiters = [];
      for (var i = 0; i < w.length; i++) w[i]();
      if (done) done();
    }
    storage.get({ key: K_BASE, success: function (v) { if (v) try { self.base = JSON.parse(v); } catch (e) {} one(); }, fail: one });
    storage.get({ key: K_OPS, success: function (v) { if (v) try { self.queue = new core.Queue(JSON.parse(v)); } catch (e) {} one(); }, fail: one });
    storage.get({ key: K_HIST, success: function (v) { if (v) try { self.hist = JSON.parse(v); self.prune(); } catch (e) {} one(); }, fail: one });
    storage.get({ key: K_SET, success: function (v) { if (v) try { var s = JSON.parse(v); for (var k in s) self.settings[k] = s[k]; } catch (e) {} one(); }, fail: one });
  },
  save: function () {
    storage.set({ key: K_BASE, value: JSON.stringify(this.base) });
    storage.set({ key: K_OPS, value: JSON.stringify(this.queue.sealed) });
    storage.set({ key: K_HIST, value: JSON.stringify(this.hist) });
  },
  prune: function () {
    var old = dayKey(new Date(Date.now() - KEEP_DAYS * 86400000));
    for (var k in this.hist) if (parseInt(k, 10) < old) delete this.hist[k];
  },
  view: function () { return core.view(this.base, this.queue.all()); },
  active: function () { return core.active(this.view()); },
  on: function (fn) { this.listeners.push(fn); },
  off: function (fn) { this.listeners = this.listeners.filter(function (f) { return f !== fn; }); },
  notify: function () { for (var i = 0; i < this.listeners.length; i++) this.listeners[i](); },

  add: function (n) {
    var before = this.active(); if (!before) return;
    var to = Math.max(0, before.count + n);
    if (n > 0 && before.target > 0) to = Math.min(to, Math.max(before.target, before.count));
    if (to !== before.count) this.queue.add(before.id, to - before.count, Date.now(), to);
    var after = this.active();
    if (n > 0 && after && after.count > before.count) {
      var day = dayKey(new Date()), h = this.hist[day] || (this.hist[day] = {});
      h[before.id] = (h[before.id] || 0) + (after.count - before.count);
    }
    this.haptic(core.feedback(before, after, this.view().milestones || []));
    this.notify();
    var self = this;
    if (this.sealTimer) clearTimeout(this.sealTimer);
    this.sealTimer = setTimeout(function () { self.flush(); }, SEAL_MS);
  },
  op: function (kind, zikirId, target, name) {
    this.queue.push(kind, zikirId, Date.now(), target, name);
    this.notify(); this.save(); link.send(this);
  },
  reset: function () { var a = this.active(); if (a) this.op('reset', a.id); },
  setTarget: function (t) { var a = this.active(); if (a) this.op('setTarget', a.id, t); },
  select: function (id) { this.op('select', id); },
  next: function (dir) {
    var v = this.view(), zs = v.zikirs; if (!zs.length) return;
    var i = 0; for (var k = 0; k < zs.length; k++) if (String(zs[k].id) === String(v.activeId)) i = k;
    this.select(zs[(i + dir + zs.length) % zs.length].id);
  },
  flush: function () {
    if (this.sealTimer) { clearTimeout(this.sealTimer); this.sealTimer = null; }
    if (this.queue.seal()) { this.save(); link.send(this); }
  },

  /** Phone message {v, rev, snapshot, acked}. */
  onState: function (msg) {
    if (!msg || !msg.snapshot) return;
    this.queue.ack(msg.acked || []);
    if ((msg.rev || 0) >= (this.base.rev || 0)) this.base = core.fromPhone(msg);
    this.save(); this.notify();
    if (this.queue.sealed.length) link.send(this);
  },
  setSetting: function (k, v) {
    this.settings[k] = v;
    storage.set({ key: K_SET, value: JSON.stringify(this.settings) });
    this.notify();
  },
  /** Short buzz per tap, long at milestones, two long ones at the target (core.feedback). */
  haptic: function (kind) {
    var s = this.settings;
    if (kind === 'tap' && s.tapHaptic) buzz('short');
    else if (kind === 'milestone' && s.milestoneHaptic) buzz('long');
    else if (kind === 'target' && (s.milestoneHaptic || s.tapHaptic)) { buzz('long'); setTimeout(function () { buzz('long'); }, 700); }
  },
  lang: function () { return this.settings.lang || this.view().lang; },
  theme: function () { return themes.resolve(this.view().theme, this.settings.theme); },

  /** Today / last 7 days / this month / this year, overall and per dhikr, plus the most counted.
   *  ponytail: month and year only know what was counted on this watch (the phone sends today
   *  and week totals); each is at least the shorter span, so the numbers never go backwards. */
  stats: function () {
    var now = new Date(), today = dayKey(now), wk = dayKey(new Date(now.getTime() - 6 * 86400000));
    var ym = Math.floor(today / 100), y = Math.floor(today / 10000), per = {};
    for (var k in this.hist) {
      var d = parseInt(k, 10), h = this.hist[k];
      for (var id in h) {
        var p = per[id] || (per[id] = { d: 0, w: 0, m: 0, y: 0 }), n = h[id] | 0;
        if (Math.floor(d / 10000) === y) p.y += n;
        if (Math.floor(d / 100) === ym) p.m += n;
        if (d >= wk) p.w += n;
        if (d === today) p.d += n;
      }
    }
    var zs = this.view().zikirs, rows = [], tot = { d: 0, w: 0, m: 0, y: 0 }, top = null;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i], q = per[z.id] || { d: 0, w: 0, m: 0, y: 0 };
      var r = { id: z.id, name: z.name, d: Math.max(q.d, z.today | 0) };
      r.w = Math.max(q.w, z.week | 0, r.d); r.m = Math.max(q.m, r.w); r.y = Math.max(q.y, r.m);
      tot.d += r.d; tot.w += r.w; tot.m += r.m; tot.y += r.y;
      if (!top || r.y > top.y) top = r;
      rows.push(r);
    }
    rows.sort(function (a, b) { return b.y - a.y; });
    return { tot: tot, top: top && top.y > 0 ? top : null, rows: rows };
  }
};

export default store;
