import router from '@system.router';
import t from '../../common/i18n.js';
import store from '../../common/store.js';

var refresh = null;

export default {
  data: { name: '', count: 0, targetText: '', percent: 0, pendingText: '', bg: '#161826', surface: '#232532', accent: '#9184d9', fg: '#e9e9ed', muted: '#9a9bab', radius: '66px', t: t('tr') },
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
    if (!a) return;
    this.name = a.name; this.count = a.count;
    this.targetText = a.target > 0 ? '/ ' + a.target : tr.none;
    this.percent = a.target > 0 ? Math.min(100, Math.floor(a.count * 100 / a.target)) : 0;
    this.pendingText = store.queue.all().length > 0 ? tr.synced : '';
  },
  tap: function () { store.add(1); },
  undo: function () { store.add(-1); },
  swipe: function (e) {
    if (!store.settings.swipeNav) return;
    if (e.direction === 'left') { store.flush(); router.replace({ uri: 'pages/dhikrs/dhikrs' }); }
    else if (e.direction === 'up') store.next(1);
    else if (e.direction === 'down') store.next(-1);
  },
  paint: function (th) { this.bg = th.bg; this.surface = th.surface; this.accent = th.accent; this.fg = th.text; this.muted = th.muted; this.radius = th.radius + 'px'; }
};
