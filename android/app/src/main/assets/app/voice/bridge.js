/* Zikirci voice — native adapter (ZKV.native) and strings (ZKV.i18n).
 *
 * One interface for three hosts:
 *  - Android: window.ZikirVoice (@JavascriptInterface in VoiceBridge.kt); native
 *    calls back with window.ZKV.native._evt({kind:'stt'|'tts'|'perm', ...}).
 *  - iOS: Capacitor plugin "ZikirVoice" (ZikirVoicePlugin.swift); events arrive
 *    as plugin listeners with the same payloads.
 *  - Browser (desktop preview): Web Speech API where it exists.
 * STT events: {type:'partial'|'final'|'error'|'end', text}. */
(function (root) {
  'use strict';
  const ZKV = root.ZKV || (root.ZKV = {});
  const N = { onStt: null, _tts: {}, _ai: {}, _perm: null, host: 'web' };
  let seq = 0;

  N._evt = function (e) {
    if (typeof e === 'string') { try { e = JSON.parse(e); } catch (x) { return; } }
    if (!e) return;
    if (e.kind === 'stt') { N.onStt && N.onStt(e); }
    else if (e.kind === 'tts') {
      const cb = N._tts[e.id]; if (cb && (e.type === 'done' || e.type === 'error')) { delete N._tts[e.id]; cb(); }
      if (e.error === 'noVoice' && ZKV.engine) ZKV.engine.onNoVoice(e.lang);
    }
    else if (e.kind === 'ai') { const cb = N._ai[e.id]; if (cb) { delete N._ai[e.id]; cb(e); } }
    else if (e.kind === 'dl') { ZKV.ui && ZKV.ui.onDownload && ZKV.ui.onDownload(e); }
    else if (e.kind === 'perm') { const cb = N._perm; N._perm = null; cb && cb(!!e.granted); }
  };

  // a Capacitor plugin by name, through the native bridge itself when Capacitor's
  // plugin list does not have it ('then' stays undefined so it is never mistaken for a promise)
  ZKV.capPlugin = (C, name) => (C.Plugins && C.Plugins[name]) || (C.registerPlugin ? C.registerPlugin(name) : null) ||
    (C.nativePromise ? new Proxy({}, { get: (_, m) => m === 'then' ? undefined : m === 'addListener'
      ? (ev, cb) => { C.nativeCallback(name, 'addListener', { eventName: ev }, cb); return Promise.resolve({ remove() {} }); }
      : o => C.nativePromise(name, m, o || {}) }) : null);

  const A = root.ZikirVoice;                                   // Android
  // iOS: the plugin is registered from MainViewController, AFTER Capacitor wrote its
  // plugin list into the page, and the app ships no @capacitor/core (no registerPlugin).
  // Without this fallback ZikirVoice was never found and iOS silently used WebKit's own
  // speech (no sound / a buzz) instead of the native plugin.
  const capP = () => {
    const C = root.Capacitor;
    if (!C || !(C.getPlatform && C.getPlatform() === 'ios')) return null;
    return ZKV.capPlugin(C, 'ZikirVoice');
  };

  if (A) {
    N.host = 'android';
    N.sttAvailable = () => { try { return !!A.sttAvailable(); } catch (e) { return false; } };
    N.sttStart = o => { A.sttStart(JSON.stringify(o || {})); return Promise.resolve(); };
    N.sttStop = () => { try { A.sttStop(); } catch (e) {} };
    // neural voices need phonemes (voice/g2p.js); null → the native side uses the OS voice
    const phon = o => String(o.voice || '').startsWith('neural:') && ZKV.g2p ? ZKV.g2p(o.text, o.lang) : null;
    N.speak = o => new Promise(res => { const id = 't' + (++seq); N._tts[id] = res; A.speak(JSON.stringify(Object.assign({}, o, { id, phonemes: phon(o) }))); setTimeout(() => N._evt({ kind: 'tts', type: 'done', id }), 15000); });
    N.downloadVoice = id => { try { A.downloadVoice(id); } catch (e) {} };
    N.deleteVoice = id => { try { A.deleteVoice(id); } catch (e) {} };
    N.stopSpeak = () => { try { A.stopSpeak(); } catch (e) {} Object.keys(N._tts).forEach(k => N._evt({ kind: 'tts', type: 'done', id: k })); };
    N.micPermission = () => new Promise(res => { if (A.hasMic()) return res(true); N._perm = res; A.requestMic(); });
    N.keepAwake = on => { try { A.keepAwake(!!on); } catch (e) {} };
    N.mediaButtons = on => { try { A.mediaButtons(!!on); } catch (e) {} };
    N.closeApp = () => { try { A.closeApp(); } catch (e) {} };
    // the engine may still be starting: ask again shortly if it answered nothing
    N.voices = lang => new Promise(res => { const get = () => { try { return JSON.parse(A.voices(lang) || '[]'); } catch (e) { return []; } }; const v = get(); v.length ? res(v) : setTimeout(() => res(get()), 900); });
    N.installVoices = () => { try { A.installVoices(); } catch (e) {} };
    // on-device AI (Gemini Nano): answers arrive as {kind:'ai', id, status|text} events
    const aiCall = (fn, ...args) => new Promise(res => { const id = 'a' + (++seq); N._ai[id] = res; try { A[fn](id, ...args); } catch (e) { delete N._ai[id]; res({}); } setTimeout(() => { if (N._ai[id]) { delete N._ai[id]; res({}); } }, 20000); });
    N.aiStatus = () => aiCall('aiStatus').then(r => r.status || 'unavailable');
    N.aiPrepare = () => aiCall('aiPrepare').then(r => r.status || 'unavailable');
    N.aiRewrite = prompt => aiCall('aiRewrite', prompt).then(r => r.text || null);
  } else if (capP()) {
    N.host = 'ios';
    const P = capP();
    P.addListener('stt', e => N._evt(Object.assign({ kind: 'stt' }, e)));
    P.addListener('tts', e => N._evt(Object.assign({ kind: 'tts' }, e)));
    N.sttAvailable = () => true;
    N.sttStart = o => P.sttStart(o || {});
    N.sttStop = () => { P.sttStop().catch(() => {}); };
    N.speak = o => new Promise(res => { const id = 't' + (++seq); N._tts[id] = res; P.speak(Object.assign({}, o, { id })).catch(() => N._evt({ kind: 'tts', type: 'done', id })); setTimeout(() => N._evt({ kind: 'tts', type: 'done', id }), 15000); });
    N.stopSpeak = () => { P.stopSpeak().catch(() => {}); Object.keys(N._tts).forEach(k => N._evt({ kind: 'tts', type: 'done', id: k })); };
    N.micPermission = () => P.requestPermissions().then(r => r.microphone === 'granted' && r.speech !== 'denied', () => false);
    N.keepAwake = on => { P.keepAwake({ on: !!on }).catch(() => {}); };
    N.closeApp = () => {}; // iOS does not allow an app to close itself
    N.voices = lang => P.voices({ lang }).then(r => r.voices || [], () => []);
    N.aiStatus = () => P.aiStatus().then(r => r.status || 'unavailable', () => 'unavailable');
    N.aiPrepare = () => P.aiPrepare().then(r => r.status || 'unavailable', () => 'unavailable');
    N.aiRewrite = prompt => P.aiRewrite({ prompt }).then(r => r.text || null, () => null);
  } else {
    const SR = root.SpeechRecognition || root.webkitSpeechRecognition;
    let rec = null;
    N.sttAvailable = () => !!SR;
    if (SR) {
      N.sttStart = o => {
        try { rec && rec.abort(); } catch (e) {}
        rec = new SR(); rec.lang = o.lang || 'tr-TR'; rec.interimResults = true; rec.continuous = !!o.continuous;
        let finalText = '';
        rec.onresult = ev => {
          let interim = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) finalText += r[0].transcript + ' '; else interim += r[0].transcript; }
          N._evt({ kind: 'stt', type: 'partial', text: (finalText + interim).trim() });
        };
        rec.onerror = ev => N._evt({ kind: 'stt', type: 'error', text: finalText.trim(), error: ev.error });
        rec.onend = () => N._evt({ kind: 'stt', type: 'final', text: finalText.trim() });
        rec.start();
        return Promise.resolve();
      };
      N.sttStop = () => { try { rec && rec.stop(); } catch (e) {} };
    }
    N.closeApp = () => { try { root.close(); } catch (e) {} };
  }
  ZKV.native = N;

  // ------------------------------------------------------------ strings
  const S = {
    tr: {
      title: 'Sesli Kontrol', close: 'Kapat', on: 'Açık', off: 'Kapalı',
      secCount: 'Sesle Sayma', secNarrate: 'Seslendirme', secCmd: 'Sesli Komutlar', secSnd: 'El Sesleri',
      countHelp: 'Zikri sesli söyledikçe sayaç kendiliğinden artar.',
      start: 'Başlat', stop: 'Durdur', listening: 'Dinliyorum…',
      method: 'Tanıma yöntemi', mSamples: 'Ses kayıtlarım', mAuto: 'Zikir adından (konuşma tanıma)',
      mSamplesHelp: 'Her zikir için sesinizi 3 kez kaydedin. İnternet gerekmez, Arapça okuyuşta en doğru yöntem budur.',
      mAutoHelp: 'Telefonun konuşma tanıması zikrin adını duyduğunda sayar. Kayıt gerekmez; dilerseniz bir kez adını okuyarak sesinizi tanıtın.',
      samplesOf: 'kayıt', record: 'Kaydet', recording: 'Kayıt…', clear: 'Sil', sayIt: 'Zikri bir kez söyleyin',
      learn: 'Sesimi tanıt', learnAll: 'Tüm zikirleri bir kez oku', learned: 'Öğrenildi', sayName: 'Şimdi söyleyin:',
      sensitivity: 'Hassasiyet', keepAwake: 'Dinlerken ekran açık kalsın',
      narrHelp: 'Uygulama zikri sizin yerinize okur ve isterseniz sayar.',
      source: 'Ses', sTts: 'Zikir metnini oku', sRec: 'Kaydettiğim sesi çal', voiceLang: 'Okuma dili', vlApp: 'Uygulama dili', vlAr: 'Arapça',
      rate: 'Hız', gap: 'Aralık', countUp: 'Her okumada sayacı artır',
      stops: 'Durak noktalarında', stVoice: 'Sesli söyle', stVib: 'Sadece titret', stNone: 'Hiçbir şey',
      atTarget: 'Hedefe ulaşınca', stopAtTarget: 'Hedefte dur',
      cmdHelp: 'Mikrofona dokunun ve söyleyin. Sesle sayma açıkken "Zikirci" diye başlayın.',
      speakNow: 'Komutu söyleyin', examples: 'Örnekler',
      ex: ['Yeni zikir başlat, 100\'e kadar olsun', 'En son devam ettiğim zikri başlat', 'Sayacı sıfırla', 'Görünümü değiştir', 'Kehribar temasına geç', 'Sübhanallah 33 olsun', 'İstatistiklere git', 'Seslendirmeyi başlat', 'Kaç oldu'],
      sndHelp: 'Şıklatma, alkış ve tıklatma seslerine komut atayın. Kendi sesinizden örnek kaydederseniz daha doğru tanır.',
      snd_snap: 'Şıklatma', snd_clap: 'Alkış', snd_knock: 'Tıklatma', times: 'kez', teach: 'Örnek kaydet', teachHint: 'Sesi 1 kez çıkarın',
      act_none: 'Hiçbiri', act_increment: 'Sayacı artır', act_decrement: 'Sayacı azalt', 'act_tab+1': 'Sonraki sayfa', 'act_tab-1': 'Önceki sayfa',
      'act_theme+1': 'Sonraki tema', 'act_design+1': 'Görünümü değiştir', act_reset: 'Sıfırla', act_listenCommand: 'Sesli komut dinle',
      act_toggleVoiceCount: 'Sesle saymayı aç/kapat', act_toggleNarrate: 'Seslendirmeyi aç/kapat', act_closeApp: 'Uygulamayı kapat', act_speakStatus: 'Durumu söyle', act_resumeLast: 'Son zikre dön',
      heardSound: 'Duyuldu', notUnderstood: 'Anlayamadım', noStt: 'Bu cihazda konuşma tanıma yok', micDenied: 'Mikrofon izni verilmedi',
      needSamples: 'Önce bu zikir için en az 3 ses kaydı yapın', tooShort: 'Kayıt çok kısa, tekrar deneyin',
      newName: 'Yeni Zikir', target: 'hedef', free: 'serbest', remaining: 'kalan', resetDone: 'sıfırlandı', targetDone: 'Hedefe ulaştınız',
      iosClose: 'iOS uygulamanın kendini kapatmasına izin vermez',
      hubSub: 'Ne yapmak istersiniz?', d_count: 'Zikri söyleyin, sayaç kendiliğinden artsın', d_narr: 'Uygulama zikri okusun ve saysın',
      d_cmd: 'Bir komut söyleyin: "sayacı sıfırla"', d_snd: 'Alkış ve şıklatmayla kontrol edin',
      tapAction: 'Ses düğmesine dokununca', taAsk: 'Her seferinde sor', holdHint: 'Ses düğmesini basılı tutunca bu seçenekler her zaman açılır.',
      settings: 'Ses ayarları', stopAll: 'Hepsini durdur', stopped: 'Durduruldu', notCommand: 'bir komut değil', tryLike: 'Örnek',
      cardDesc: 'Sesle sayma, seslendirme, sesli komutlar, el sesleri',
      needSamplesFor: 'için en az 3 ses kaydı gerekiyor', recHelp: 'Her kayıtta zikri BİR kez söyleyin. Kaydı siz başlatıp bitirirsiniz; uzun zikirler de olur. En az 3 kayıt yapın, ne kadar çok olursa o kadar iyi tanır.',
      recStart: 'Kaydet', recStop: 'Bitir', play: 'Dinle', del: 'Sil', ready: 'Hazır', feedback: 'Sesli geri bildirim (sayıldı / anlaşılamadı)',
      narrLang: 'Okuma dili', voicePick: 'Ses (kişi)', voiceAuto: 'Otomatik (en iyi kalite)', pitch: 'Ton', format: 'Okuma biçimi', fName: 'Sadece zikir', fNameCount: 'Zikir + sayı',
      qNeural: 'Doğal (cihazda)', dlSize: 'indir', downloading: 'Ses indiriliyor', dlDone: 'Ses indirildi', dlFail: 'Ses indirilemedi',
      preview: 'Sesi dinle', qPremium: 'Premium', qEnhanced: 'Gelişmiş', qDefault: 'Standart', female: 'Kadın', male: 'Erkek', online: 'internet ister',
      noVoice: 'Bu dil için telefonda ses yok', getVoiceIos: 'Ayarlar › Erişilebilirlik › Seslendirilen İçerik › Sesler bölümünden bu dilin Gelişmiş veya Premium sesini indirin. İndirilen ses internetsiz çalışır.',
      getVoiceAndroid: 'Google ses verilerinden bu dilin sesini indirin; indirilen ses internetsiz çalışır.', getVoiceBtn: 'Ses indir',
      wake: '"Hey Zikirci" deyince dinlemeye başla', wakeHelp: 'Uygulama açıkken "Zikirci" ya da "Hey Zikirci" deyin; isterseniz komutu hemen ekleyin: "Zikirci, sayacı sıfırla". Seslendirme sırasında "durdur" demeniz yeter. Kayıt gerekmez; ses kayıtlarınızla sayarken de çalışması için "Zikirci" kelimesini 3 kez kaydedin.', wakeRec: '"Zikirci" kayıtları (isteğe bağlı)',
      sayNewName: 'Yeni adı söyleyin', ai: 'Anlamadığım komutlarda cihazdaki yapay zekâyı kullan', aiThinking: 'Düşünüyorum…',
      aiHelp: { available: 'Hazır: telefondaki yapay zekâ (Gemini Nano / Apple Intelligence) internetsiz çalışır; yalnızca söylediğinizi uygulamanın bildiği bir komuta çevirir.', downloadable: 'Açınca model telefona bir kez indirilir.', downloading: 'Model indiriliyor…', unavailable: 'Bu cihazda desteklenmiyor (Android: Pixel 9/10 ve benzeri, iPhone: Apple Intelligence olan modeller ve iOS 26).' }, sttLang: 'Konuşma tanıma dili', sttOffline: 'İnternetsiz tanıma (kapalıysa daha doğru, internet ister)', recPaceHelp: 'Kayıt kendi hızında çalınır, hiç hızlandırılmaz ya da yavaşlatılmaz. Okumalar arasındaki bekleme süresini Aralık ile ayarlayın.',
      listeningNow: 'Dinliyorum…', saySomething: 'Bir komut söyleyin', didYouMean: 'Bunlardan birini mi demek istediniz?', notHeard: 'Bir şey duyamadım', again: 'Tekrar dinle', done: 'Tamam'
    },
    en: {
      title: 'Voice Control', close: 'Close', on: 'On', off: 'Off',
      secCount: 'Count by Voice', secNarrate: 'Recite Aloud', secCmd: 'Voice Commands', secSnd: 'Hand Sounds',
      countHelp: 'The counter goes up each time you say the dhikr aloud.',
      start: 'Start', stop: 'Stop', listening: 'Listening…',
      method: 'Recognition', mSamples: 'My recordings', mAuto: 'By dhikr name (speech recognition)',
      mSamplesHelp: 'Record yourself 3 times for each dhikr. Works offline and is the most accurate for Arabic recitation.',
      mAutoHelp: 'Counts when the phone\'s speech recognition hears the dhikr name. No recording needed; you can read each name once so it learns your voice.',
      samplesOf: 'recordings', record: 'Record', recording: 'Recording…', clear: 'Delete', sayIt: 'Say the dhikr once',
      learn: 'Learn my voice', learnAll: 'Read every dhikr once', learned: 'Learned', sayName: 'Say now:',
      sensitivity: 'Sensitivity', keepAwake: 'Keep screen on while listening',
      narrHelp: 'The app recites the dhikr for you and can count it.',
      source: 'Voice', sTts: 'Read the dhikr text', sRec: 'Play my recording', voiceLang: 'Reading language', vlApp: 'App language', vlAr: 'Arabic',
      rate: 'Speed', gap: 'Pause', countUp: 'Count each recitation',
      stops: 'At milestones', stVoice: 'Say it aloud', stVib: 'Vibrate only', stNone: 'Nothing',
      atTarget: 'At the target', stopAtTarget: 'Stop at target',
      cmdHelp: 'Tap the mic and speak. While counting by voice, start with "Dhikrer".',
      speakNow: 'Say a command', examples: 'Examples',
      ex: ['Start a new dhikr up to 100', 'Resume my last dhikr', 'Reset the counter', 'Change the view', 'Switch to amber theme', 'Subhanallah 33 times', 'Go to statistics', 'Start reciting', 'What\'s the count'],
      sndHelp: 'Assign commands to snaps, claps and knocks. Recording your own example makes it more accurate.',
      snd_snap: 'Snap', snd_clap: 'Clap', snd_knock: 'Knock', times: 'times', teach: 'Record example', teachHint: 'Make the sound once',
      act_none: 'None', act_increment: 'Count +1', act_decrement: 'Count −1', 'act_tab+1': 'Next page', 'act_tab-1': 'Previous page',
      'act_theme+1': 'Next theme', 'act_design+1': 'Change view', act_reset: 'Reset', act_listenCommand: 'Listen for a command',
      act_toggleVoiceCount: 'Toggle voice counting', act_toggleNarrate: 'Toggle reciting', act_closeApp: 'Close the app', act_speakStatus: 'Say the count', act_resumeLast: 'Back to last dhikr',
      heardSound: 'Heard', notUnderstood: 'Didn\'t catch that', noStt: 'Speech recognition isn\'t available on this device', micDenied: 'Microphone permission was not given',
      needSamples: 'Record this dhikr at least 3 times first', tooShort: 'Too short, try again',
      newName: 'New Dhikr', target: 'target', free: 'free', remaining: 'left', resetDone: 'reset', targetDone: 'Target reached',
      iosClose: 'iOS doesn\'t let an app close itself',
      hubSub: 'What would you like to do?', d_count: 'Say the dhikr and the counter goes up', d_narr: 'The app recites and counts for you',
      d_cmd: 'Say a command: "reset the counter"', d_snd: 'Control it with claps and snaps',
      tapAction: 'When I tap the voice button', taAsk: 'Ask every time', holdHint: 'Hold the voice button to always open these options.',
      settings: 'Voice settings', stopAll: 'Stop all', stopped: 'Stopped', notCommand: 'isn\'t a command', tryLike: 'Try',
      cardDesc: 'Count by voice, recite aloud, voice commands, hand sounds',
      needSamplesFor: 'needs at least 3 voice recordings', recHelp: 'Say the dhikr ONCE per recording. You start and stop it, so long dhikrs fit. Record at least 3; more recordings, better recognition.',
      recStart: 'Record', recStop: 'Stop', play: 'Play', del: 'Delete', ready: 'Ready', feedback: 'Sound feedback (counted / not recognised)',
      narrLang: 'Reading language', voicePick: 'Voice', voiceAuto: 'Automatic (best quality)', pitch: 'Pitch', format: 'Reading format', fName: 'Dhikr only', fNameCount: 'Dhikr + count',
      qNeural: 'Natural (on device)', dlSize: 'download', downloading: 'Downloading voice', dlDone: 'Voice downloaded', dlFail: 'Voice download failed',
      preview: 'Preview voice', qPremium: 'Premium', qEnhanced: 'Enhanced', qDefault: 'Standard', female: 'Female', male: 'Male', online: 'needs internet',
      noVoice: 'No voice for this language on this phone', getVoiceIos: 'Download this language\'s Enhanced or Premium voice in Settings › Accessibility › Spoken Content › Voices. Downloaded voices work offline.',
      getVoiceAndroid: 'Download this language\'s voice from Google speech data; downloaded voices work offline.', getVoiceBtn: 'Get voice',
      wake: 'Start listening when I say "Hey Dhikrer"', wakeHelp: 'While the app is open say "Dhikrer" or "Hey Dhikrer", optionally followed by the command: "Dhikrer, reset the counter". While reciting, just say "stop". No recording needed; to use it while counting with your recordings, record the word "Dhikrer" 3 times.', wakeRec: '"Dhikrer" recordings (optional)',
      sayNewName: 'Say the new name', ai: 'Use the on-device AI for commands I don\'t understand', aiThinking: 'Thinking…',
      aiHelp: { available: 'Ready: the phone\'s own AI (Gemini Nano / Apple Intelligence) runs offline and only turns what you said into one of the app\'s commands.', downloadable: 'Turning it on downloads the model to the phone once.', downloading: 'Downloading the model…', unavailable: 'Not supported on this device (Android: Pixel 9/10 and similar; iPhone: Apple Intelligence models with iOS 26).' }, sttLang: 'Recognition language', sttOffline: 'Recognise offline (off = more accurate, needs internet)', recPaceHelp: 'The recording plays at its own speed, never stretched. Set the wait between recitations with Pause.',
      listeningNow: 'Listening…', saySomething: 'Say a command', didYouMean: 'Did you mean one of these?', notHeard: 'I didn\'t hear anything', again: 'Listen again', done: 'Done'
    }
  };
  ZKV.i18n = function (k, lang, fb) {
    const L = S[lang] || S[lang === 'tr' ? 'tr' : 'en'] || S.en;
    return L[k] != null ? L[k] : (S.en[k] != null ? S.en[k] : (fb != null ? fb : k));
  };
})(window);
