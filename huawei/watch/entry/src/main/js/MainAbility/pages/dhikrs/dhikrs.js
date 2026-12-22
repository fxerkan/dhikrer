import router from '@system.router';
import t from '../../common/i18n.js';
import store from '../../common/store.js';

var PRESETS = [0, 33, 99, 100, 1000];

var refresh = null;

export default {
  data: { rows: [], targetLabel: '', confirm: false, bg: '#161826', surface: '#232532', accent: '#9184d9', fg: '#e9e9ed', muted: '#9a9bab', radius: '66px', t: t('tr') },
  onInit: function () {
    var self = this;
    refresh = function () { self.draw(); };
    store.on(refresh);
    this.draw();
    store.ready(refresh);
  },
  onDestroy: function () { store.off(refresh); },
  draw: function () {
    var v = store.view(), a = store.active(), tr = t(v.lang);
    this.t = tr; this.paint(store.theme());
    this.rows = v.zikirs.map(function (z) {
      return { id: z.id, name: z.name, on: a && String(a.id) === String(z.id), label: z.target > 0 ? z.count + '/' + z.target : String(z.count) };
    });
    this.targetLabel = tr.target + ': ' + (a && a.target > 0 ? a.target : '\u221e');
  },
  pick: function (id) { store.select(id); router.replace({ uri: 'pages/index/index' }); },
  cycleTarget: function () {
    var a = store.active(); if (!a) return;
    var i = PRESETS.indexOf(a.target);
    store.setTarget(PRESETS[(i + 1) % PRESETS.length]);
  },
  reset: function () {
    if (!this.confirm) { this.confirm = true; var self = this; setTimeout(function () { self.confirm = false; }, 3000); return; }
    this.confirm = false; store.reset();
  },
  swipe: function (e) {
    if (e.direction === 'left') router.replace({ uri: 'pages/stats/stats' });
    else if (e.direction === 'right') router.replace({ uri: 'pages/index/index' });
  },
  paint: function (th) { this.bg = th.bg; this.surface = th.surface; this.accent = th.accent; this.fg = th.text; this.muted = th.muted; this.radius = th.radius + 'px'; }
};
