// Watch state for the Huawei lite wearable app: snapshot + unsent ops, kept in
// @system.storage so counting works with the phone far away. Pages read
// store.view() and call the actions; link.js moves ops to the phone and
// brings the phone's snapshot back (docs/watch.md).
import storage from '@system.storage';
import vibrator from '@system.vibrator';
import core from './core.js';
import link from './link.js';

var K_BASE = 'zk_base', K_OPS = 'zk_ops', K_SET = 'zk_set';
var SEAL_MS = 1500;

var store = {
  base: core.defaults('tr'),
  queue: new core.Queue([]),
  settings: { tapHaptic: true, milestoneHaptic: true, swipeNav: true },
  listeners: [],
  sealTimer: null,
  loaded: false,

  load: function (done) {
    var self = this, left = 3;
    function one() { if (--left === 0) { self.loaded = true; self.notify(); link.start(self); if (done) done(); } }
    storage.get({ key: K_BASE, success: function (v) { if (v) try { self.base = JSON.parse(v); } catch (e) {} one(); }, fail: one });
    storage.get({ key: K_OPS, success: function (v) { if (v) try { self.queue = new core.Queue(JSON.parse(v)); } catch (e) {} one(); }, fail: one });
    storage.get({ key: K_SET, success: function (v) { if (v) try { var s = JSON.parse(v); for (var k in s) self.settings[k] = s[k]; } catch (e) {} one(); }, fail: one });
  },
  save: function () {
    storage.set({ key: K_BASE, value: JSON.stringify(this.base) });
    storage.set({ key: K_OPS, value: JSON.stringify(this.queue.sealed) });
  },
  view: function () { return core.view(this.base, this.queue.all()); },
  active: function () { return core.active(this.view()); },
  on: function (fn) { this.listeners.push(fn); },
  off: function (fn) { this.listeners = this.listeners.filter(function (f) { return f !== fn; }); },
  notify: function () { for (var i = 0; i < this.listeners.length; i++) this.listeners[i](); },

  add: function (n) {
    var before = this.active(); if (!before) return;
    this.queue.add(before.id, n, Date.now());
    var after = this.active();
    this.buzz(core.feedback(before, after, this.view().milestones));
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
  buzz: function (fb) {
    var s = this.settings;
    if (fb === 'tap' && s.tapHaptic) vibrator.vibrate({ mode: 'short' });
    else if ((fb === 'milestone' || fb === 'target' || fb === 'atTarget') && s.milestoneHaptic) vibrator.vibrate({ mode: 'long' });
  }
};

export default store;
