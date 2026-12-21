/* Zikirci — new-version reminder.
 * Asks the store itself whether a newer version is live, at most once a day:
 *  - iOS: App Store lookup (public, no account) — version + its "What's New" text.
 *  - Android: Google Play In-App Updates through ZikirNative.checkUpdate() (answers via
 *    ZKUpdate.play). Off Play (debug, sideload) Play answers nothing, so nothing shows.
 * The release notes come from the site's version.json (written by gen_app.mjs from
 * store/release-notes.json) when it describes that same version; else the store's text.
 * Nothing about the user is sent: these are plain GETs for public version info. */
(function (root) {
  'use strict';
  const V = root.ZK_VERSION || { name: '0', code: 0 };
  const SITE = 'https://dhikrer.fxerkan.com/version.json';
  const APPLE_ID = '6803203796';
  const KEY = 'zikirci-update';
  const DAY = 20 * 3600e3;

  const S = {
    tr: { title: 'Yeni sürüm hazır', now: 'Şimdi güncelle', later: 'Sonra', skip: 'Bu sürümü atla', news: 'Yenilikler', generic: 'Yeni sürümde iyileştirmeler ve hata düzeltmeleri var.', yours: 'Sizdeki sürüm' },
    en: { title: 'A new version is ready', now: 'Update now', later: 'Later', skip: 'Skip this version', news: 'What\'s new', generic: 'This version brings improvements and bug fixes.', yours: 'Your version' },
    ar: { title: 'إصدار جديد متاح', now: 'حدّث الآن', later: 'لاحقًا', skip: 'تخطَّ هذا الإصدار', news: 'الجديد', generic: 'يتضمن هذا الإصدار تحسينات وإصلاحات للأخطاء.', yours: 'إصدارك' }
  };
  const lang = () => { try { return root.__zkApp.state.lang || 'tr'; } catch (e) { return 'tr'; } };
  const t = k => (S[lang()] || S.en)[k];
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  const save = o => { try { localStorage.setItem(KEY, JSON.stringify(Object.assign(load(), o))); } catch (e) {} };
  const isIos = () => !!(root.Capacitor && root.Capacitor.getPlatform && root.Capacitor.getPlatform() === 'ios');
  const storeUrl = () => isIos() ? 'https://apps.apple.com/app/id' + APPLE_ID : 'https://play.google.com/store/apps/details?id=com.fxerkan.dhikrer';
  // semver compare: >0 when a is newer
  const cmp = (a, b) => { a = String(a).split('.').map(Number); b = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (a[i] || 0) - (b[i] || 0); if (d) return d; } return 0; };

  async function site() { try { return await (await fetch(SITE + '?t=' + Date.now())).json(); } catch (e) { return null; } }
  const siteNotes = (j, ver) => {
    if (!j || j.version !== ver || !j.notes) return null;
    const L = lang(), n = j.notes;
    return n[L] || (L === 'en' && n['en-US']) || n['en-US'] || n.tr || null;
  };

  function show(ver, notes) {
    if (load().skip === ver || document.getElementById('zk-upd')) return;
    const css = 'position:fixed;inset:0;z-index:90;background:#0008;display:flex;align-items:center;justify-content:center;padding:18px;box-sizing:border-box;font-family:var(--zkv-font,-apple-system,system-ui,sans-serif)';
    const bg = document.createElement('div'); bg.id = 'zk-upd'; bg.style.cssText = css;
    if (lang() === 'ar') bg.dir = 'rtl';
    bg.innerHTML =
      '<div style="width:100%;max-width:400px;background:var(--color-bg,#161826);color:var(--color-text,#eee);border-radius:22px;padding:20px 18px 16px;box-shadow:0 20px 60px #0008">' +
      '<div style="display:flex;align-items:center;gap:10px"><i class="ph ph-sparkle" style="font-size:26px;color:var(--color-accent,#9184d9)"></i><b style="font-size:19px"></b></div>' +
      '<div class="v" style="opacity:.6;font-size:12.5px;margin:4px 0 12px"></div>' +
      '<div style="font-weight:700;font-size:13px;margin-bottom:4px"></div>' +
      '<div class="n" style="font-size:14px;line-height:1.45;white-space:pre-line;max-height:40vh;overflow:auto;opacity:.9"></div>' +
      '<button class="go" style="width:100%;min-height:46px;margin-top:16px;border:0;border-radius:12px;background:var(--color-accent,#9184d9);color:#fff;font:inherit;font-weight:700;font-size:16px"></button>' +
      '<div style="display:flex;gap:8px;margin-top:8px"><button class="later" style="flex:1;min-height:40px;border-radius:12px;border:1px solid var(--color-divider,#4446);background:transparent;color:inherit;font:inherit"></button>' +
      '<button class="skip" style="flex:1;min-height:40px;border-radius:12px;border:1px solid var(--color-divider,#4446);background:transparent;color:inherit;font:inherit;opacity:.75"></button></div></div>';
    const q = s => bg.querySelector(s);
    q('b').textContent = t('title');
    q('.v').textContent = 'v' + ver + ' · ' + t('yours') + ': v' + V.name;
    q('.n').previousElementSibling.textContent = t('news');
    q('.n').textContent = notes || t('generic');
    q('.go').textContent = t('now'); q('.later').textContent = t('later'); q('.skip').textContent = t('skip');
    const close = () => bg.remove();
    q('.go').onclick = () => { close(); location.href = storeUrl(); };
    q('.later').onclick = close;
    q('.skip').onclick = () => { save({ skip: ver }); close(); };
    bg.onclick = e => { if (e.target === bg) close(); };
    document.body.appendChild(bg);
  }

  const U = {
    async check(force) {
      const now = Date.now();
      if (!force && now - (load().at || 0) < DAY) return;
      save({ at: now });
      if (isIos()) {
        try {
          const cc = lang() === 'tr' ? 'tr' : 'us';
          const r = await (await fetch('https://itunes.apple.com/lookup?id=' + APPLE_ID + '&country=' + cc + '&t=' + now)).json();
          const app = r && r.results && r.results[0];
          if (!app || cmp(app.version, V.name) <= 0) return;
          show(app.version, siteNotes(await site(), app.version) || app.releaseNotes);
        } catch (e) { /* offline: try again tomorrow */ }
      } else if (root.ZikirNative && root.ZikirNative.checkUpdate) {
        root.ZikirNative.checkUpdate();
      }
    },
    // Android answer from Play: is an update available, and its versionCode
    async play(available, code) {
      if (!available || !(code > V.code)) return;
      const j = await site();
      const ver = j && j.code === code ? j.version : String(code);
      show(ver, siteNotes(j, ver));
    },
    show
  };
  root.ZKUpdate = U;

  (function boot() {
    if (!root.__zkApp) return setTimeout(boot, 300);
    setTimeout(() => U.check(), 4000);
  })();
})(window);
