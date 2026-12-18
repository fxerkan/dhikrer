import router from '@system.router';
import t from '../../common/i18n.js';

export default {
  data: { name: '', count: 0, targetText: '', percent: 0, accent: '#d4a24c', pending: false, t: t('tr') },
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
    if (!a) return;
    this.name = a.name; this.count = a.count;
    this.targetText = a.target > 0 ? '/ ' + a.target : tr.none;
    this.percent = a.target > 0 ? Math.min(100, Math.floor(a.count * 100 / a.target)) : 0;
    this.accent = /^#[0-9a-fA-F]{6}$/.test(v.accent) ? v.accent : '#d4a24c';
    this.pending = this.store.queue.all().length > 0;
  },
  tap: function () { this.store.add(1); },
  undo: function () { this.store.add(-1); },
  swipe: function (e) {
    if (!this.store.settings.swipeNav) return;
    if (e.direction === 'left') { this.store.flush(); router.replace({ uri: 'pages/list/list' }); }
    else if (e.direction === 'up') this.store.next(1);
    else if (e.direction === 'down') this.store.next(-1);
  }
};
