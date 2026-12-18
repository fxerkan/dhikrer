import router from '@system.router';
import t from '../../common/i18n.js';

export default {
  data: { s: {}, t: t('tr') },
  onInit: function () {
    this.store = this.$app.$def.store;
    this.t = t(this.store.view().lang);
    this.s = JSON.parse(JSON.stringify(this.store.settings));
  },
  toggle: function (k, e) { var v = e && e.checked !== undefined ? e.checked : !this.s[k]; this.s[k] = v; this.store.setSetting(k, v); },
  swipe: function (e) { if (e.direction === 'right') router.replace({ uri: 'pages/stats/stats' }); }
};
