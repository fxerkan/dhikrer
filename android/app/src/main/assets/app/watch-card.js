/* Zikirci — "Watch" card in Settings (Android): which watch is paired, is it connected,
 * when it last synced, and what to do when something is missing. Reads
 * ZikirWear.watchStatus() (WearSync.kt; Huawei details from HuaweiLink.kt). Works like the
 * Voice control card: put back into the Settings tab whenever React redraws it. */
(function (root) {
  'use strict';
  const S = {
    tr: {
      title: 'Saat', connected: 'Bağlı', checking: 'Saat aranıyor…', none: 'Eşleşen saat yok', noneHelp: 'Wear OS saatini telefonla eşleştir. Huawei saatler için Zikirci’nin AppGallery sürümü gerekir.',
      sync: 'Şimdi eşitle', look: 'Yeniden ara', connect: 'Saate bağlan', last: 'Son eşitleme', never: 'Henüz eşitlenmedi', from: 'saatten', to: 'saate', now: 'az önce', min: 'dk önce',
      openWatch: 'Eşitlemek için saatte Zikirci’yi aç.', sendFail: 'Saate gönderilemedi. Saatte Zikirci’yi açıp yeniden dene.',
      noHealth: ['Huawei Health yüklü değil', 'Huawei Health’i yükle, saatini onunla eşleştir, sonra yeniden ara.'],
      noHms: ['HMS Core eksik olabilir', 'Huawei dışındaki telefonlarda HMS Core da gerekir. Yükleyip yeniden ara.'],
      logout: ['Huawei Health’te oturum kapalı', 'Huawei Health’i aç ve HUAWEI ID ile giriş yap.'],
      healthTerms: ['Huawei Health kurulumu bitmemiş', 'Huawei Health’i aç, sözleşme adımını tamamla.'],
      healthOld: ['Huawei Health eski', 'Huawei Health’i güncelle.'],
      healthAsleep: ['Huawei Health arka planda çalışamıyor', 'Telefon ayarlarında Huawei Health için arka planda çalışmaya izin ver.'],
      needAuth: ['İzin gerekiyor', 'Zikirci’nin saatini görebilmesi için Huawei Health’in sorusuna izin ver.'],
      notApproved: ['Huawei izni bu sürümde tanınmadı', 'Uygulama kimliği, imzası veya Wear Engine izni eşleşmiyor.'],
      noWatch: ['Eşleşen saat yok', 'Saatini Huawei Health’te eşleştir, sonra yeniden ara.'],
      disconnected: ['Saat bağlı değil', 'Bluetooth’u aç, saati yaklaştır, Huawei Health’te bağlı göründüğünü kontrol et.'],
      noApp: ['Saatte Zikirci yok', 'Zikirci’yi saate yükle, sonra yeniden ara.'],
      error: ['Bağlantı kurulamadı', 'Huawei Health’i açıp yeniden ara.']
    },
    en: {
      title: 'Watch', connected: 'Connected', checking: 'Looking for a watch…', none: 'No paired watch', noneHelp: 'Pair a Wear OS watch with this phone. Huawei watches need the AppGallery version of Dhikrer.',
      sync: 'Sync now', look: 'Look again', connect: 'Connect the watch', last: 'Last sync', never: 'Not synced yet', from: 'from the watch', to: 'to the watch', now: 'just now', min: 'min ago',
      openWatch: 'Open Dhikrer on the watch to sync.', sendFail: 'Could not reach the watch. Open Dhikrer on it and try again.',
      noHealth: ['Huawei Health is not installed', 'Install Huawei Health, pair your watch with it, then look again.'],
      noHms: ['HMS Core may be missing', 'Phones from other brands also need HMS Core. Install it, then look again.'],
      logout: ['Huawei Health is signed out', 'Open Huawei Health and sign in with your HUAWEI ID.'],
      healthTerms: ['Huawei Health is not set up yet', 'Open Huawei Health and finish its agreement step.'],
      healthOld: ['Huawei Health is out of date', 'Update Huawei Health.'],
      healthAsleep: ['Huawei Health can’t run in the background', 'Allow background activity for Huawei Health in the phone settings.'],
      needAuth: ['Permission needed', 'Allow the question from Huawei Health so Dhikrer can see your watch.'],
      notApproved: ['Huawei did not recognise this build', 'The app id, its signature or the Wear Engine permission does not match.'],
      noWatch: ['No paired watch', 'Pair your watch in Huawei Health, then look again.'],
      disconnected: ['The watch is not connected', 'Turn on Bluetooth, bring the watch closer and check it in Huawei Health.'],
      noApp: ['Dhikrer is not on the watch', 'Install Dhikrer on the watch, then look again.'],
      error: ['Could not connect', 'Open Huawei Health, then look again.']
    },
    ar: {
      title: 'الساعة', connected: 'متصلة', checking: 'جارٍ البحث عن ساعة…', none: 'لا توجد ساعة مقترنة', noneHelp: 'اقرن ساعة Wear OS بهذا الهاتف. ساعات هواوي تحتاج إلى نسخة AppGallery من التطبيق.',
      sync: 'زامن الآن', look: 'ابحث مجددًا', connect: 'اتصل بالساعة', last: 'آخر مزامنة', never: 'لم تتم المزامنة بعد', from: 'من الساعة', to: 'إلى الساعة', now: 'الآن', min: 'دقيقة مضت',
      openWatch: 'افتح التطبيق على الساعة للمزامنة.', sendFail: 'تعذّر الإرسال إلى الساعة. افتح التطبيق عليها وحاول مجددًا.',
      noHealth: ['تطبيق Huawei Health غير مثبّت', 'ثبّت Huawei Health واقرن ساعتك به ثم ابحث مجددًا.'],
      noHms: ['قد يكون HMS Core غير مثبّت', 'هواتف الشركات الأخرى تحتاج أيضًا إلى HMS Core. ثبّته ثم ابحث مجددًا.'],
      logout: ['لم يتم تسجيل الدخول في Huawei Health', 'افتح Huawei Health وسجّل الدخول بمعرّف HUAWEI.'],
      healthTerms: ['لم يكتمل إعداد Huawei Health', 'افتح Huawei Health وأكمل خطوة الاتفاقية.'],
      healthOld: ['إصدار Huawei Health قديم', 'حدّث Huawei Health.'],
      healthAsleep: ['لا يعمل Huawei Health في الخلفية', 'اسمح لـ Huawei Health بالعمل في الخلفية من إعدادات الهاتف.'],
      needAuth: ['يلزم إذن', 'وافق على سؤال Huawei Health ليتمكن التطبيق من رؤية ساعتك.'],
      notApproved: ['لم تتعرّف هواوي على هذه النسخة', 'معرّف التطبيق أو توقيعه أو إذن Wear Engine غير مطابق.'],
      noWatch: ['لا توجد ساعة مقترنة', 'اقرن ساعتك في Huawei Health ثم ابحث مجددًا.'],
      disconnected: ['الساعة غير متصلة', 'شغّل البلوتوث وقرّب الساعة وتحقق منها في Huawei Health.'],
      noApp: ['التطبيق غير موجود على الساعة', 'ثبّت التطبيق على الساعة ثم ابحث مجددًا.'],
      error: ['تعذّر الاتصال', 'افتح Huawei Health ثم ابحث مجددًا.']
    }
  };

  /** What the card shows for a status; pure, tested in tools/watch-tests/watch-card.test.cjs. */
  function view(st, lang, now) {
    const t = S[lang] || S.en, hw = st.huawei, out = { title: t.title, name: '', line: '', help: '', ok: false, sync: '', buttons: ['look'] };
    const ago = ms => { const m = Math.floor((now - ms) / 60000); return m < 1 ? t.now : m < 60 ? m + ' ' + t.min : new Date(ms).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' }); };
    const synced = [];
    if (st.lastIn) synced.push(ago(st.lastIn) + ' (' + t.from + ')');
    if (hw && hw.lastOut) synced.push(ago(hw.lastOut) + ' (' + t.to + ')');
    if (hw && (hw.state === 'ready' || !st.wear)) {
      out.name = hw.name || '';
      if (hw.state === 'ready') {
        out.ok = true; out.line = t.connected; out.buttons = ['sync', 'look'];
        out.help = hw.code ? t.sendFail + ' (' + hw.code + ')' : st.lastIn ? '' : t.openWatch;
      } else if (hw.state === 'checking') out.line = t.checking;
      else {
        const m = t[hw.state] || t.error;
        out.line = m[0]; out.help = m[1] + (hw.code && (hw.state === 'error' || hw.state === 'noHms' || hw.state === 'notApproved') ? ' (' + hw.code + ')' : '');
        if (hw.state === 'needAuth') out.buttons = ['connect'];
      }
    } else if (st.wear) {
      out.name = st.wear; out.ok = true; out.line = t.connected; out.buttons = ['sync', 'look'];
      if (!st.lastIn) out.help = t.openWatch;
    } else { out.line = t.none; out.help = t.noneHelp; }
    if (out.ok || synced.length) out.sync = t.last + ': ' + (synced.length ? synced.join(' · ') : t.never);
    out.labels = out.buttons.map(b => t[b]);
    return out;
  }
  if (typeof module !== 'undefined' && module.exports) { module.exports = { view, S }; return; }

  const A = root.ZikirWear;
  if (!A || !A.watchStatus) return; // only Android builds that can tell
  const act = {
    sync() { root.ZKV.sync.push(true); A.refreshWatch(); },
    look() { A.refreshWatch(); },
    connect() { A.connectWatch(); }
  };
  const el = (tag, css, text) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; };
  let shown = '', polled = 0;
  function draw() {
    const a = root.__zkApp, s = a && a.state;
    if (!s || s.tab !== 'ayar' || s.view !== 'main') { polled = 0; return; }
    const now = Date.now();
    if (now - polled > 5000) { polled = now; A.refreshWatch(); } // keep it live while Settings is open
    let st; try { st = JSON.parse(A.watchStatus()); } catch (e) { return; }
    const v = view(st, s.lang || 'tr', now), sig = JSON.stringify(v);
    let card = document.getElementById('zk-watch-card');
    if (card && sig === shown) return;
    if (!card) {
      const bell = document.querySelector('.zk-app .card .ph-bell'), before = bell && bell.closest('.card');
      if (!before) return;
      card = el('div', 'box-shadow:var(--shadow-sm)'); card.id = 'zk-watch-card'; card.className = 'card';
      before.parentNode.insertBefore(card, before);
    }
    shown = sig;
    card.textContent = '';
    const top = el('div', 'display:flex;align-items:center;gap:10px');
    const ico = el('i', 'color:var(--color-accent);font-size:19px'); ico.className = 'ph ph-watch';
    const txt = el('div', 'flex:1;min-width:0');
    txt.append(el('div', 'font-weight:600;font-size:14px;overflow-wrap:anywhere', v.name ? v.title + ': ' + v.name : v.title));
    const line = el('div', 'font-size:12.5px;display:flex;align-items:center;gap:6px;margin-top:2px');
    line.append(el('span', 'width:8px;height:8px;border-radius:50%;flex:none;background:' + (v.ok ? '#22c55e' : '#9ca3af')), el('span', 'opacity:.8', v.line));
    txt.append(line);
    top.append(ico, txt);
    card.append(top);
    if (v.sync) card.append(el('div', 'font-size:12px;opacity:.6;margin-top:8px', v.sync));
    if (v.help) card.append(el('div', 'font-size:12.5px;opacity:.8;line-height:1.4;margin-top:8px', v.help));
    const row = el('div', 'display:flex;gap:8px;margin-top:10px');
    v.buttons.forEach((b, i) => {
      const main = b === 'connect' || b === 'sync';
      const btn = el('button', 'flex:1;min-height:42px;border-radius:12px;font:inherit;font-size:13.5px;font-weight:600;border:1px solid var(--color-divider,#4446);' +
        (main ? 'background:var(--color-accent,#9184d9);color:#fff;border-color:transparent' : 'background:transparent;color:inherit'), v.labels[i]);
      btn.onclick = () => { btn.style.opacity = '.5'; act[b](); setTimeout(() => { btn.style.opacity = ''; }, 900); };
      row.append(btn);
    });
    card.append(row);
  }
  setInterval(draw, 500);
})(typeof window !== 'undefined' ? window : globalThis);
