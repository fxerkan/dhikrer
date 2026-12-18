import router from '@system.router';
import t from '../../common/i18n.js';

var PRESETS = [0, 33, 99, 100, 1000];

export default {
  data: { rows: [], targetLabel: '', confirm: false, t: t('tr') },
  onInit: function () {
    var self = this;
    this.store = this.$app.$def.store;
    this.refresh = function () { self.render(); };
    this.store.on(this.refresh);
    this.render();
  },
  onDestroy: function () { this.store.off(this.refresh); },
  render: function () {
    var v = this.store.view(), a = this.store.active(), tr = t(v.lang);
    this.t = tr;
    this.rows = v.zikirs.map(function (z) {
      return { id: z.id, name: z.name, on: a && String(a.id) === String(z.id), label: z.target > 0 ? z.count + '/' + z.target : String(z.count) };
    });
    this.targetLabel = tr.target + ': ' + (a && a.target > 0 ? a.target : '∞');
  },
  pick: function (id) { this.store.select(id); router.replace({ uri: 'pages/index/index' }); },
  cycleTarget: function () {
    var a = this.store.active(); if (!a) return;
    var i = PRESETS.indexOf(a.target);
    this.store.setTarget(PRESETS[(i + 1) % PRESETS.length]);
  },
  reset: function () {
    if (!this.confirm) { this.confirm = true; var self = this; setTimeout(function () { self.confirm = false; }, 3000); return; }
    this.confirm = false; this.store.reset();
  },
  swipe: function (e) {
    if (e.direction === 'left') router.replace({ uri: 'pages/stats/stats' });
    else if (e.direction === 'right') router.replace({ uri: 'pages/index/index' });
  }
};
