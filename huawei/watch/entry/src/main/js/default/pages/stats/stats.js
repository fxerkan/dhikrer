import router from '@system.router';
import t from '../../common/i18n.js';

export default {
  data: { name: '', today: 0, week: 0, total: 0, t: t('tr') },
  onInit: function () {
    var v = this.$app.$def.store.view(), a = this.$app.$def.store.active();
    this.t = t(v.lang);
    var tot = 0; for (var i = 0; i < v.zikirs.length; i++) tot += v.zikirs[i].today || 0;
    if (a) { this.name = a.name; this.today = a.today || 0; this.week = a.week || 0; }
    this.total = tot;
  },
  swipe: function (e) {
    if (e.direction === 'left') router.replace({ uri: 'pages/settings/settings' });
    else if (e.direction === 'right') router.replace({ uri: 'pages/list/list' });
  }
};
