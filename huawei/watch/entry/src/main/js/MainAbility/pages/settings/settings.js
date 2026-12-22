import router from '@system.router';
import t from '../../common/i18n.js';
import store from '../../common/store.js';
import themes from '../../common/themes.js';

export default {
  data: { s: {}, bg: '#161826', surface: '#232532', accent: '#9184d9', fg: '#e9e9ed', muted: '#9a9bab', radius: '66px', themeLabel: '', dotRadius: '19px', t: t('tr') },
  onInit: function () {
    this.s = JSON.parse(JSON.stringify(store.settings));
    this.draw();
    var self = this;
    store.ready(function () { self.s = JSON.parse(JSON.stringify(store.settings)); self.draw(); });
  },
  draw: function () {
    var lang = store.view().lang, th = store.theme();
    this.t = t(lang);
    this.paint(th);
    this.dotRadius = (th.shape === 'circle' ? 19 : (th.shape === 'soft' ? 11 : 4)) + 'px';
    var name = themes.name(th.id, lang);
    this.themeLabel = this.s.theme ? name : this.t.followPhone + ' \u00b7 ' + name;
  },
  cycleTheme: function () {
    this.s.theme = themes.next(this.s.theme || '');
    store.setSetting('theme', this.s.theme);
    this.draw();
  },
  toggle: function (k, e) { var v = e && e.checked !== undefined ? e.checked : !this.s[k]; this.s[k] = v; store.setSetting(k, v); },
  swipe: function (e) { if (e.direction === 'right') router.replace({ uri: 'pages/stats/stats' }); },
  paint: function (th) { this.bg = th.bg; this.surface = th.surface; this.accent = th.accent; this.fg = th.text; this.muted = th.muted; this.radius = th.radius + 'px'; }
};
