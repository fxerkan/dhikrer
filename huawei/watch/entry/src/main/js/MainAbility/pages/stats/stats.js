import router from '@system.router';
import t from '../../common/i18n.js';
import store from '../../common/store.js';

export default {
  data: { name: '', today: 0, week: 0, total: 0, bg: '#161826', surface: '#232532', accent: '#9184d9', fg: '#e9e9ed', muted: '#9a9bab', radius: '66px', t: t('tr') },
  onInit: function () {
    var self = this;
    this.draw();
    store.ready(function () { self.draw(); });
  },
  draw: function () {
    var v = store.view(), a = store.active();
    this.t = t(v.lang); this.paint(store.theme());
    var tot = 0; for (var i = 0; i < v.zikirs.length; i++) tot += v.zikirs[i].today || 0;
    if (a) { this.name = a.name; this.today = a.today || 0; this.week = a.week || 0; }
    this.total = tot;
  },
  swipe: function (e) {
    if (e.direction === 'left') router.replace({ uri: 'pages/settings/settings' });
    else if (e.direction === 'right') router.replace({ uri: 'pages/dhikrs/dhikrs' });
  },
  paint: function (th) { this.bg = th.bg; this.surface = th.surface; this.accent = th.accent; this.fg = th.text; this.muted = th.muted; this.radius = th.radius + 'px'; }
};
