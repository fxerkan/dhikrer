/* Zikirci voice — downloadable natural (neural) voices for "Recite aloud".
 *
 * A gallery inside the Seslendirme settings: per language, several Piper voices with a
 * short bundled preview (voice/tts/preview/*.m4a, ~12 KB), size and licence. The user
 * downloads any number of them (from Hugging Face, resumable), deletes them, and picks
 * one per language; it then shows up in the normal voice picker as "neural:<id>".
 *
 * Native side, same interface on both hosts:
 *  - Android: window.ZikirTts (OfflineTts.kt)
 *  - iOS: Capacitor plugin "ZikirTts" (ios/App/OfflineTts)
 * Events come back as ZKV.tts._evt({kind:'dl'|'tts', type, id, ...}).
 * Speech: ZKV.native.speak is wrapped; for a neural voice the text goes through
 * ZKV.g2p (voice/g2p.js). When a word can't be phonemized, or the voice is missing,
 * the phone's own voice speaks instead, so recitation never goes silent. */
(function (root) {
  'use strict';
  const ZKV = root.ZKV || (root.ZKV = {});
  const PREFIX = 'neural:';
  const LANGS = [['tr', 'Türkçe'], ['ar', 'العربية'], ['en', 'English'], ['id', 'Bahasa Indonesia'], ['hi', 'हिन्दी'], ['zh', '中文']];

  const S = {
    tr: {
      title: 'Doğal sesler (cihazda)', help: 'Sesleri dinleyin, beğendiklerinizi indirin. İndirilen sesler internetsiz çalışır; dilediğiniz kadar indirip silebilirsiniz.',
      lang: 'Dil', listen: 'Dinle', stopPrev: 'Durdur', get: 'İndir', cancel: 'İptal', retry: 'Tekrar dene', use: 'Kullan', inUse: 'Kullanılıyor', del: 'Sil',
      p_deep: 'Kalın ses', p_mid: 'Orta ses', p_high: 'İnce ses', licence: 'Lisans', source: 'Kaynak', installed: 'İndirilen', none: 'Henüz ses indirilmedi',
      unsupported: 'Bu cihazda doğal sesler kullanılamıyor.', failed: 'İndirilemedi', natural: 'Doğal (cihazda)', sizeNote: 'Wi-Fi önerilir',
      q_high: 'Yüksek kalite', q_medium: 'İyi kalite', q_low: 'Düşük kalite', q_x_low: 'Küçük boyut', downloaded: 'Ses indirildi', removed: 'Ses silindi'
    },
    en: {
      title: 'Natural voices (on device)', help: 'Listen, then download the ones you like. Downloaded voices work offline; download and delete as many as you want.',
      lang: 'Language', listen: 'Listen', stopPrev: 'Stop', get: 'Download', cancel: 'Cancel', retry: 'Retry', use: 'Use', inUse: 'In use', del: 'Delete',
      p_deep: 'Deep voice', p_mid: 'Mid voice', p_high: 'High voice', licence: 'Licence', source: 'Source', installed: 'Downloaded', none: 'No voices downloaded yet',
      unsupported: 'Natural voices are not available on this device.', failed: 'Download failed', natural: 'Natural (on device)', sizeNote: 'Wi-Fi recommended',
      q_high: 'High quality', q_medium: 'Good quality', q_low: 'Low quality', q_x_low: 'Small size', downloaded: 'Voice downloaded', removed: 'Voice deleted'
    },
    ar: {
      title: 'أصوات طبيعية (على الجهاز)', help: 'استمع ثم نزّل الأصوات التي تعجبك. الأصوات المنزّلة تعمل دون إنترنت؛ نزّل واحذف منها ما تشاء.',
      lang: 'اللغة', listen: 'استمع', stopPrev: 'إيقاف', get: 'تنزيل', cancel: 'إلغاء', retry: 'إعادة المحاولة', use: 'استخدم', inUse: 'قيد الاستخدام', del: 'حذف',
      p_deep: 'صوت عميق', p_mid: 'صوت متوسط', p_high: 'صوت حاد', licence: 'الترخيص', source: 'المصدر', installed: 'المنزّلة', none: 'لم تُنزَّل أي أصوات بعد',
      unsupported: 'الأصوات الطبيعية غير متاحة على هذا الجهاز.', failed: 'تعذّر التنزيل', natural: 'طبيعي (على الجهاز)', sizeNote: 'يُنصح باستخدام Wi-Fi',
      q_high: 'جودة عالية', q_medium: 'جودة جيدة', q_low: 'جودة منخفضة', q_x_low: 'حجم صغير', downloaded: 'تم تنزيل الصوت', removed: 'تم حذف الصوت'
    },
    id: {
      title: 'Suara alami (di perangkat)', help: 'Dengarkan, lalu unduh yang Anda suka. Suara yang diunduh berjalan tanpa internet; unduh dan hapus sebanyak yang Anda mau.',
      lang: 'Bahasa', listen: 'Dengarkan', stopPrev: 'Berhenti', get: 'Unduh', cancel: 'Batal', retry: 'Coba lagi', use: 'Gunakan', inUse: 'Digunakan', del: 'Hapus',
      p_deep: 'Suara berat', p_mid: 'Suara sedang', p_high: 'Suara tinggi', licence: 'Lisensi', source: 'Sumber', installed: 'Terunduh', none: 'Belum ada suara yang diunduh',
      unsupported: 'Suara alami tidak tersedia di perangkat ini.', failed: 'Gagal mengunduh', natural: 'Alami (di perangkat)', sizeNote: 'Disarankan Wi-Fi',
      q_high: 'Kualitas tinggi', q_medium: 'Kualitas baik', q_low: 'Kualitas rendah', q_x_low: 'Ukuran kecil', downloaded: 'Suara diunduh', removed: 'Suara dihapus'
    },
    hi: {
      title: 'प्राकृतिक आवाज़ें (डिवाइस पर)', help: 'सुनें, फिर जो पसंद आएँ उन्हें डाउनलोड करें। डाउनलोड की गई आवाज़ें इंटरनेट के बिना चलती हैं; जितनी चाहें डाउनलोड करें और हटाएँ।',
      lang: 'भाषा', listen: 'सुनें', stopPrev: 'रोकें', get: 'डाउनलोड', cancel: 'रद्द करें', retry: 'फिर कोशिश करें', use: 'उपयोग करें', inUse: 'उपयोग में', del: 'हटाएँ',
      p_deep: 'भारी आवाज़', p_mid: 'मध्यम आवाज़', p_high: 'पतली आवाज़', licence: 'लाइसेंस', source: 'स्रोत', installed: 'डाउनलोड की गईं', none: 'अभी तक कोई आवाज़ डाउनलोड नहीं हुई',
      unsupported: 'इस डिवाइस पर प्राकृतिक आवाज़ें उपलब्ध नहीं हैं।', failed: 'डाउनलोड नहीं हो सका', natural: 'प्राकृतिक (डिवाइस पर)', sizeNote: 'Wi-Fi की सलाह दी जाती है',
      q_high: 'उच्च गुणवत्ता', q_medium: 'अच्छी गुणवत्ता', q_low: 'कम गुणवत्ता', q_x_low: 'छोटा आकार', downloaded: 'आवाज़ डाउनलोड हुई', removed: 'आवाज़ हटाई गई'
    },
    zh: {
      title: '自然语音（设备端）', help: '先试听，再下载你喜欢的声音。下载的声音无需联网即可使用；可随意下载和删除。',
      lang: '语言', listen: '试听', stopPrev: '停止', get: '下载', cancel: '取消', retry: '重试', use: '使用', inUse: '使用中', del: '删除',
      p_deep: '低沉声音', p_mid: '中等声音', p_high: '高亢声音', licence: '许可', source: '来源', installed: '已下载', none: '尚未下载任何声音',
      unsupported: '此设备不支持自然语音。', failed: '下载失败', natural: '自然（设备端）', sizeNote: '建议使用 Wi-Fi',
      q_high: '高音质', q_medium: '良好音质', q_low: '低音质', q_x_low: '小体积', downloaded: '声音已下载', removed: '声音已删除'
    }
  };

  const h = (tag, attrs, ...kids) => {
    const el = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (v != null && v !== false) el.setAttribute(k, v);
    }
    kids.flat().forEach(c => { if (c == null || c === false) return; el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return el;
  };
  const mb = b => (b / 1e6).toFixed(b < 1e7 ? 1 : 0) + ' MB';

  // ------------------------------------------------------------ native adapter
  function adapter() {
    if (root.ZikirTts) {                                       // Android
      const A = root.ZikirTts;
      const call = (f, ...a) => { try { return A[f](...a); } catch (e) { return null; } };
      return {
        available: () => Promise.resolve(!!call('available')),
        installed: () => Promise.resolve(JSON.parse(call('installed') || '[]')),
        download: v => call('download', JSON.stringify(v)),
        cancel: id => call('cancel', id),
        remove: id => call('remove', id),
        speak: o => call('speak', JSON.stringify(o)),
        stop: () => call('stop')
      };
    }
    const C = root.Capacitor;
    const P = C && C.getPlatform && C.getPlatform() === 'ios' &&                  // iOS
      ((C.Plugins && C.Plugins.ZikirTts) || (C.registerPlugin && C.registerPlugin('ZikirTts')));
    if (P) {
      P.addListener('evt', e => G._evt(e));
      const ok = p => p.catch(() => null);
      return {
        available: () => P.available().then(r => !!(r && r.value), () => false),
        installed: () => P.installed().then(r => (r && r.voices) || [], () => []),
        download: v => ok(P.download(v)),
        cancel: id => ok(P.cancel({ id })),
        remove: id => ok(P.remove({ id })),
        speak: o => ok(P.speak(o)),
        stop: () => ok(P.stop())
      };
    }
    return null;
  }

  // ------------------------------------------------------------ state
  const G = ZKV.tts = {
    catalog: null, installed: {}, dl: {}, ok: false, lang: null, el: null, _wait: {}, _seq: 0,

    t(k) { const l = ((ZKV.engine && ZKV.engine.s && ZKV.engine.s()) || {}).lang; return (S[l] || S.en)[k] || S.en[k] || k; },

    async init() {
      this.N = adapter();
      this.ok = !!this.N && await this.N.available();
      try { this.catalog = (await (await fetch('voice/tts/voices.json')).json()).voices; } catch (e) { this.catalog = []; }
      await this.refreshInstalled();
      this.hook();
    },
    async refreshInstalled() {
      const list = this.ok ? await this.N.installed() : [];
      this.installed = {}; list.forEach(x => { this.installed[x.id] = x.bytes; });
    },
    voice(id) { return (this.catalog || []).find(v => v.id === id); },

    _evt(e) {
      if (typeof e === 'string') { try { e = JSON.parse(e); } catch (x) { return; } }
      if (!e) return;
      if (e.kind === 'tts') { const cb = this._wait[e.id]; if (cb) { delete this._wait[e.id]; cb(e.type === 'done'); } return; }
      if (e.kind !== 'dl') return;
      if (e.type === 'progress') { this.dl[e.id] = { pct: e.pct }; return this.paint(); }
      delete this.dl[e.id];
      if (e.type === 'error') this.dl[e.id] = { failed: true };
      const ui = ZKV.ui;
      if (ui && (e.type === 'done' || e.type === 'removed' || e.type === 'error')) ui.toast(e.type === 'done' ? this.t('downloaded') : e.type === 'removed' ? this.t('removed') : this.t('failed') + (e.error ? ': ' + e.error : ''));
      this.refreshInstalled().then(() => { if (ui) { ui._voices = {}; ui._sig = null; ui.render(); } });
    },

    // ------------------------------------------------------------ actions
    download(v) { this.dl[v.id] = { pct: 0 }; this.N.download({ id: v.id, base: v.base, model: v.model, files: v.files }); this.paint(); },
    cancel(v) { this.N.cancel(v.id); },
    remove(v) {
      const en = ZKV.engine, sel = en.cfg.narrate.voice || {};
      if (sel[v.lang] === PREFIX + v.id) { en.cfg.narrate.voice = Object.assign({}, sel, { [v.lang]: '' }); en.save(); }
      this.N.remove(v.id);
    },
    use(v) {
      const en = ZKV.engine;
      en.cfg.narrate.voice = Object.assign({}, en.cfg.narrate.voice, { [v.lang]: PREFIX + v.id }); en.save();
      if (ZKV.ui) { ZKV.ui._sig = null; ZKV.ui.render(); }
    },
    preview(v, btn) {
      const a = this._audio || (this._audio = new Audio());
      if (this._playing === v.id && !a.paused) { a.pause(); this._playing = null; return this.paint(); }
      a.src = v.preview; this._playing = v.id;
      a.onended = a.onerror = () => { this._playing = null; this.paint(); };
      a.play().catch(() => { this._playing = null; this.paint(); });
      this.paint();
    },

    // ------------------------------------------------------------ speech hook
    hook() {
      const N = ZKV.native;
      if (!N || N._ttsHooked || !N.speak) return;
      N._ttsHooked = true;
      const speak = N.speak, stop = N.stopSpeak, voices = N.voices;
      N.speak = async o => {
        const v = String(o.voice || '');
        if (!v.startsWith(PREFIX)) return speak(o);
        const id = v.slice(PREFIX.length), plain = Object.assign({}, o, { voice: '' });
        if (!this.ok || !this.installed[id]) return speak(plain);
        await ZKV.loadLex(o.lang);
        const ph = ZKV.g2p(o.text, o.lang);
        if (!ph) return speak(plain);                       // a word we can't phonemize: phone voice
        const uid = 'n' + (++this._seq);
        const ok = await new Promise(res => {
          this._wait[uid] = res;
          this.N.speak({ voice: id, phonemes: ph, rate: o.rate || 1, uid });
          setTimeout(() => this._evt({ kind: 'tts', type: 'done', id: uid }), 30000);
        });
        if (!ok) return speak(plain);
      };
      N.stopSpeak = () => { if (this.N) this.N.stop(); Object.keys(this._wait).forEach(k => this._evt({ kind: 'tts', type: 'done', id: k })); stop && stop(); };
      // installed natural voices first in the normal voice picker
      N.voices = lang => Promise.resolve(voices ? voices(lang) : []).then(os => {
        const l = String(lang || '').slice(0, 2);
        const mine = (this.catalog || []).filter(v => v.lang === l && this.installed[v.id])
          .map(v => ({ id: PREFIX + v.id, name: v.name, lang: l, quality: 'neural', network: false }));
        return mine.concat(os || []);
      });
    },

    // ------------------------------------------------------------ gallery (inside the Seslendirme section)
    section() {
      this.el = h('div', { class: 'zkv-tts' });
      this.paint();
      return this.el;
    },
    paint() {
      const el = this.el; if (!el) return;
      const t = k => this.t(k), en = ZKV.engine;
      if (!this.lang) this.lang = (en && en.narrLang && en.narrLang()) || 'tr';
      const sel = (en.cfg.narrate.voice || {});
      const list = (this.catalog || []).filter(v => v.lang === this.lang);
      const inst = Object.keys(this.installed);
      const total = inst.reduce((s, k) => s + (this.installed[k] || 0), 0);
      const langSel = h('select', { class: 'zkv-sel', onchange: e => { this.lang = e.target.value; this.paint(); } },
        LANGS.map(([v, l]) => { const o = h('option', { value: v }, l); if (v === this.lang) o.selected = true; return o; }));
      const card = v => {
        const d = this.dl[v.id], have = this.installed[v.id] != null, using = have && sel[v.lang] === PREFIX + v.id;
        const q = t('q_' + v.quality.replace('-int8', ''));
        const acts = [h('button', { class: 'zkv-b', onclick: () => this.preview(v) }, h('i', { class: 'ph ' + (this._playing === v.id ? 'ph-stop' : 'ph-play') }), ' ', this._playing === v.id ? t('stopPrev') : t('listen'))];
        if (have) {
          acts.push(using ? h('button', { class: 'zkv-b pri', disabled: true }, '✓ ', t('inUse')) : h('button', { class: 'zkv-b pri', onclick: () => this.use(v) }, t('use')));
          acts.push(h('button', { class: 'zkv-b', onclick: () => this.remove(v) }, h('i', { class: 'ph ph-trash' }), ' ', t('del')));
        } else if (d && !d.failed) {
          acts.push(h('span', { class: 'zkv-tts-pct' }, '%' + (d.pct || 0)), h('button', { class: 'zkv-b', onclick: () => this.cancel(v) }, t('cancel')));
        } else {
          acts.push(h('button', { class: 'zkv-b pri', disabled: !this.ok, onclick: () => this.download(v) }, h('i', { class: 'ph ph-download-simple' }), ' ', d && d.failed ? t('retry') : t('get') + ' · ' + mb(v.bytes)));
        }
        return h('div', { class: 'zkv-tts-card' + (using ? ' on' : '') },
          h('div', { class: 'zkv-tts-name' }, h('b', {}, v.name), ' · ', t('p_' + v.pitch), ' · ', q, have ? ' · ' + mb(this.installed[v.id] || v.bytes) : ''),
          h('div', { class: 'zkv-tts-lic' }, t('licence') + ': ' + v.licence + ' · ' + t('source') + ': ' + String(v.source).replace(/^https?:\/\//, '').split('/').slice(0, 3).join('/')),
          d && !d.failed ? h('div', { class: 'zkv-lvl zkv-tts-bar' }, h('i', { style: 'width:' + (d.pct || 0) + '%' })) : null,
          h('div', { class: 'zkv-tts-acts' }, acts));
      };
      el.replaceChildren(...[                              // replaceChildren would print null / arrays as text
        h('div', { class: 'zkv-tts-head' }, h('b', {}, t('title'))),
        h('p', { class: 'zkv-help' }, t('help') + ' ' + t('sizeNote') + '.'),
        this.ok ? null : h('div', { class: 'zkv-note' }, t('unsupported')),
        h('div', { class: 'zkv-row' }, h('label', {}, t('lang')), langSel),
        list.map(card),
        h('p', { class: 'zkv-help' }, inst.length ? t('installed') + ': ' + inst.length + ' · ' + mb(total) : t('none'))
      ].flat().filter(Boolean));
    }
  };

  const css = document.createElement('style');
  css.textContent = `
.zkv-tts{margin:10px 0 6px;padding-top:8px;border-top:1px solid var(--color-divider,#4446)}
.zkv-tts-head{font-size:15px;margin-bottom:2px}
.zkv-tts-card{border:1px solid var(--color-divider,#4446);border-radius:12px;padding:9px 10px;margin:8px 0}
.zkv-tts-card.on{border-color:var(--color-accent,#9184d9)}
.zkv-tts-name{font-size:14px}.zkv-tts-lic{font-size:12px;opacity:.65;margin-top:2px;word-break:break-word}
.zkv-tts-acts{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px}
.zkv-tts-pct{font-variant-numeric:tabular-nums;min-width:44px}
.zkv-tts-bar{width:100%;margin-top:8px}`;
  if (typeof document !== 'undefined') document.head.appendChild(css);

  // after bridge/engine/ui are set up
  const start = () => G.init().catch(() => {});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);
