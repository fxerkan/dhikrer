// node --test tools/voice-tests/
const test = require('node:test');
const assert = require('node:assert');
const T = require('../../android/app/src/main/assets/app/voice/text.js');
const C = require('../../android/app/src/main/assets/app/voice/commands.js');

const ctx = { zikirs: [
  { id: 1, name: 'Sübhanallah' }, { id: 2, name: 'Elhamdülillah' }, { id: 3, name: 'Allahu Ekber' },
  { id: 4, name: 'La ilahe illallah' }, { id: 5, name: 'Estağfirullah' }] };
const p = s => C.parse(s, ctx);

test('numbers', () => {
  assert.equal(T.firstNumber(T.norm('iki yüz otuz üç')), 233);
  assert.equal(T.firstNumber(T.norm("100'e kadar")), 100);
  assert.equal(T.firstNumber(T.norm('yüze kadar')), 100);
  assert.equal(T.firstNumber(T.norm('otuz üçe')), 33);
  assert.equal(T.firstNumber(T.norm('üç bin beş yüz')), 3500);
  assert.equal(T.firstNumber(T.norm('one hundred and thirty three')), 133);
  assert.equal(T.firstNumber(T.norm('a hundred')), 100);
  assert.equal(T.firstNumber(T.norm('doksan dokuz')), 99);
  assert.equal(T.firstNumber(T.norm('bin')), 1000);
});

test('new dhikr with target', () => {
  assert.deepEqual(p("yeni zikir başlat 100'e kadar olsun"), [{ type: 'newZikir', target: 100 }]);
  assert.deepEqual(p('Yeni zikir başlat yüze kadar olsun'), [{ type: 'newZikir', target: 100 }]);
  assert.deepEqual(p('yeni zikir subhanallah otuz üç'), [{ type: 'newZikir', target: 33, name: 'Sübhanallah' }]);
  assert.deepEqual(p('yeni zikir ya vedud bin kere'), [{ type: 'newZikir', target: 1000, name: 'Ya Vedud' }]);
  assert.deepEqual(p('new dhikr up to 99'), [{ type: 'newZikir', target: 99 }]);
  assert.deepEqual(p('yeni zikir başlat ve yüze kadar olsun'), [{ type: 'newZikir', target: 100 }]);
});

test('resume, reset, theme, view', () => {
  assert.deepEqual(p('en son devam ettiğim zikiri başlat'), [{ type: 'resumeLast' }]);
  assert.deepEqual(p('kaldığım yerden devam et'), [{ type: 'resumeLast' }]);
  assert.deepEqual(p('sayacı sıfırla'), [{ type: 'reset' }]);
  assert.deepEqual(p('amber temasına geç'), [{ type: 'theme', id: 'kehribar' }]);
  assert.deepEqual(p('kehribar teması'), [{ type: 'theme', id: 'kehribar' }]);
  assert.deepEqual(p('temayı değiştir'), [{ type: 'theme', step: 1 }]);
  assert.deepEqual(p('görünümü değiştir'), [{ type: 'design', step: 1 }]);
  assert.deepEqual(p('tespih görünümüne geç'), [{ type: 'design', id: 'tespih' }]);
  assert.deepEqual(p('switch to ocean theme'), [{ type: 'theme', id: 'okyanus' }]);
});

test('pages, toggles, mode, target', () => {
  assert.deepEqual(p('ayarları aç'), [{ type: 'tab', id: 'ayar' }]);
  assert.deepEqual(p('istatistikleri göster'), [{ type: 'tab', id: 'stat' }]);
  assert.deepEqual(p('sonraki sayfa'), [{ type: 'tab', step: 1 }]);
  assert.deepEqual(p('titreşimi kapat'), [{ type: 'toggle', key: 'haptic', on: false }]);
  assert.deepEqual(p('hedefi otuz üç yap'), [{ type: 'setTarget', n: 33 }]);
  assert.deepEqual(p('geri say'), [{ type: 'mode', mode: 'down' }]);
  assert.deepEqual(p('kaç oldu'), [{ type: 'speakStatus' }]);
  assert.deepEqual(p('geri al'), [{ type: 'decrement', n: 1 }]);
  assert.deepEqual(p('uygulamayı kapat'), [{ type: 'closeApp' }]);
  assert.deepEqual(p('dur'), [{ type: 'stop' }]);
  assert.deepEqual(p('dili ingilizce yap'), [{ type: 'lang', id: 'en' }]);
});

test('select dhikr by name, combos', () => {
  assert.deepEqual(p("sübhanallah'ı başlat"), [{ type: 'selectZikir', id: 1, name: 'Sübhanallah' }]);
  assert.deepEqual(p('start allahu akbar'), [{ type: 'selectZikir', id: 3, name: 'Allahu Ekber' }]);
  assert.deepEqual(p('estağfirullah başlat yüze kadar'), [{ type: 'selectZikir', id: 5, name: 'Estağfirullah', target: 100 }]);
  assert.deepEqual(p('sayacı sıfırla ve kehribar temasına geç'), [{ type: 'reset' }, { type: 'theme', id: 'kehribar' }]);
  assert.deepEqual(p('zikirci yeni zikir başlat 33 e kadar sonra geri say'), [{ type: 'newZikir', target: 33 }, { type: 'mode', mode: 'down' }]);
});

test('occurrence counting in transcripts', () => {
  const v = T.variantsFor('Sübhanallah');
  assert.equal(T.countOccurrences('subhanallah subhanallah sübhan allah', v), 3);
  assert.equal(T.countOccurrences('suphanallah subhanalla', v), 2);
  assert.equal(T.countOccurrences('elhamdulillah', v), 0);
  const e = T.variantsFor('Allahu Ekber');
  assert.equal(T.countOccurrences('allahu akbar allahu ekber allah ekber', e), 3);
  const l = T.variantsFor('La ilahe illallah');
  assert.equal(T.countOccurrences('la ilahe illallah lailaheillallah', l), 2);
});

test('rename the active dhikr, keeping the spoken spelling', () => {
  assert.deepEqual(C.parse('zikir başlığını değiştir', ctx), [{ type: 'rename', name: null }]);
  assert.deepEqual(C.parse('zikrin adını Salavat-ı Şerife yap', ctx), [{ type: 'rename', name: 'Salavat-ı Şerife' }]);
  assert.deepEqual(C.parse('adını Sübhanallah olarak değiştir', ctx), [{ type: 'rename', name: 'Sübhanallah' }]);
  assert.deepEqual(C.parse('rename to Morning dhikr', ctx), [{ type: 'rename', name: 'Morning dhikr' }]);
});

test('bring the counter to a number', () => {
  for (const x of ["zikri 33'e getir", 'zikiri 33 e getir', '33e ilerlet', 'sayacı 33 yap', 'bring it to 33']) assert.deepEqual(C.parse(x, ctx), [{ type: 'setCount', n: 33 }], x);
  assert.deepEqual(C.parse('hedefi 99 yap', ctx), [{ type: 'setTarget', n: 99 }]);
});

// ---------------------------------------------------------------- other languages
const ok = (x, want) => assert.deepEqual(C.parse(x, ctx), want, x);

test('norm keeps Arabic, Devanagari and Han text; native digits become ASCII', () => {
  assert.equal(T.norm('أعِدْ التعيين'), 'اعد التعيين');
  assert.equal(T.norm('रीसेट करो।'), 'रीसेट करो');
  assert.equal(T.norm('आवाज़ से'), T.norm('आवाज से'));
  assert.equal(T.norm('重置计数器'), '重置计数器');
  assert.equal(T.norm('计数设为33'), '计数设为 33');
  assert.equal(T.norm('٣٣ مرة'), '33 مره');
  assert.equal(T.norm('३३'), '33');
  assert.equal(T.norm('下一个主题'), '下一个主题');
});

test('number words in other languages', () => {
  const n = s => T.firstNumber(T.norm(s));
  assert.equal(n('tiga puluh tiga'), 33);
  assert.equal(n('sembilan puluh sembilan'), 99);
  assert.equal(n('seratus'), 100);
  assert.equal(n('dua ratus tiga puluh tiga'), 233);
  assert.equal(n('ثلاثة وثلاثين'), 33);
  assert.equal(n('تسعة وتسعين'), 99);
  assert.equal(n('مئة'), 100);
  assert.equal(n('तैंतीस'), 33);
  assert.equal(n('निन्यानवे'), 99);
  assert.equal(n('एक सौ'), 100);
  assert.equal(n('三十三'), 33);
  assert.equal(n('九十九'), 99);
  assert.equal(n('一百'), 100);
  assert.equal(n('बढ़ा दो'), null);   // "दो" as the verb "give", not 2
  assert.equal(n('dua'), null);       // Turkish "dua" (prayer) is not 2 on its own
});

test('arabic commands', () => {
  ok('توقف', [{ type: 'stop' }]);
  ok('صفّر العداد', [{ type: 'reset' }]);
  ok('أعد تعيين العداد', [{ type: 'reset' }]);
  ok('اجعل العداد ٣٣', [{ type: 'setCount', n: 33 }]);
  ok('أوصله إلى ثلاثة وثلاثين', [{ type: 'setCount', n: 33 }]);
  ok('زد خمسة', [{ type: 'increment', n: 5 }]);
  ok('أنقص واحدا', [{ type: 'decrement', n: 1 }]);
  ok('اجعل الهدف ٩٩', [{ type: 'setTarget', n: 99 }]);
  ok('ألغِ الهدف', [{ type: 'setTarget', n: 0 }]);
  ok('كم العدد', [{ type: 'speakStatus' }]);
  ok('ابدأ التلاوة', [{ type: 'narrate', on: true }]);
  ok('أوقف التلاوة', [{ type: 'narrate', on: false }]);
  ok('شغّل العد بالصوت', [{ type: 'voiceCount', on: true }]);
  ok('أوقف العد بالصوت', [{ type: 'voiceCount', on: false }]);
  ok('اذهب إلى الإحصائيات', [{ type: 'tab', id: 'stat' }]);
  ok('افتح الإعدادات', [{ type: 'tab', id: 'ayar' }]);
  ok('افتح أذكاري', [{ type: 'tab', id: 'kutup' }]);
  ok('السمة التالية', [{ type: 'theme', step: 1 }]);
  ok('السمة السابقة', [{ type: 'theme', step: -1 }]);
  ok('غيّر الاسم', [{ type: 'rename', name: null }]);
  ok('غيّر الاسم إلى ذكر الصباح', [{ type: 'rename', name: 'ذكر الصباح' }]);
  ok('ابدأ سبحان الله', [{ type: 'selectZikir', id: 1, name: 'Sübhanallah' }]);
  ok('أغلق التطبيق', [{ type: 'closeApp' }]);
  ok('صفّر العداد ثم افتح الإحصائيات', [{ type: 'reset' }, { type: 'tab', id: 'stat' }]);
});

test('indonesian commands', () => {
  ok('berhenti', [{ type: 'stop' }]);
  ok('atur ulang penghitung', [{ type: 'reset' }]);
  ok('jadikan hitungan 33', [{ type: 'setCount', n: 33 }]);
  ok('bawa ke tiga puluh tiga', [{ type: 'setCount', n: 33 }]);
  ok('tambah lima', [{ type: 'increment', n: 5 }]);
  ok('kurangi satu', [{ type: 'decrement', n: 1 }]);
  ok('target sembilan puluh sembilan', [{ type: 'setTarget', n: 99 }]);
  ok('hapus target', [{ type: 'setTarget', n: 0 }]);
  ok('sudah berapa', [{ type: 'speakStatus' }]);
  ok('mulai bacakan', [{ type: 'narrate', on: true }]);
  ok('hentikan bacaan', [{ type: 'narrate', on: false }]);
  ok('mulai hitung dengan suara', [{ type: 'voiceCount', on: true }]);
  ok('matikan hitung dengan suara', [{ type: 'voiceCount', on: false }]);
  ok('buka pengaturan', [{ type: 'tab', id: 'ayar' }]);
  ok('ke statistik', [{ type: 'tab', id: 'stat' }]);
  ok('tema berikutnya', [{ type: 'theme', step: 1 }]);
  ok('tema sebelumnya', [{ type: 'theme', step: -1 }]);
  ok('ganti nama', [{ type: 'rename', name: null }]);
  ok('ganti nama menjadi Dzikir Pagi', [{ type: 'rename', name: 'Dzikir Pagi' }]);
  ok('mulai subhanallah', [{ type: 'selectZikir', id: 1, name: 'Sübhanallah' }]);
  ok('atur ulang dan buka statistik', [{ type: 'reset' }, { type: 'tab', id: 'stat' }]);
});

test('hindi commands', () => {
  ok('रुको', [{ type: 'stop' }]);
  ok('काउंटर रीसेट करो', [{ type: 'reset' }]);
  ok('गिनती 33 कर दो', [{ type: 'setCount', n: 33 }]);
  ok('गिनती तैंतीस पर ले जाओ', [{ type: 'setCount', n: 33 }]);
  ok('पांच बढ़ाओ', [{ type: 'increment', n: 5 }]);
  ok('एक घटाओ', [{ type: 'decrement', n: 1 }]);
  ok('लक्ष्य 99 करो', [{ type: 'setTarget', n: 99 }]);
  ok('लक्ष्य हटाओ', [{ type: 'setTarget', n: 0 }]);
  ok('कितना हुआ', [{ type: 'speakStatus' }]);
  ok('पाठ शुरू करो', [{ type: 'narrate', on: true }]);
  ok('पाठ बंद करो', [{ type: 'narrate', on: false }]);
  ok('आवाज़ से गिनती शुरू करो', [{ type: 'voiceCount', on: true }]);
  ok('आवाज से गिनती बंद करो', [{ type: 'voiceCount', on: false }]);
  ok('सेटिंग्स खोलो', [{ type: 'tab', id: 'ayar' }]);
  ok('आँकड़े दिखाओ', [{ type: 'tab', id: 'stat' }]);
  ok('अगली थीम', [{ type: 'theme', step: 1 }]);
  ok('पिछली थीम', [{ type: 'theme', step: -1 }]);
  ok('नाम बदलो', [{ type: 'rename', name: null }]);
  ok('नाम सुबह का ज़िक्र रखो', [{ type: 'rename', name: 'सुबह का ज़िक्र' }]);
  ok('सुब्हान अल्लाह शुरू करो', [{ type: 'selectZikir', id: 1, name: 'Sübhanallah' }]);
});

test('chinese commands', () => {
  ok('停止', [{ type: 'stop' }]);
  ok('重置计数器', [{ type: 'reset' }]);
  ok('清零', [{ type: 'reset' }]);
  ok('把计数设为33', [{ type: 'setCount', n: 33 }]);
  ok('调到三十三', [{ type: 'setCount', n: 33 }]);
  ok('加五次', [{ type: 'increment', n: 5 }]);
  ok('减一', [{ type: 'decrement', n: 1 }]);
  ok('目标设为99', [{ type: 'setTarget', n: 99 }]);
  ok('取消目标', [{ type: 'setTarget', n: 0 }]);
  ok('现在多少了', [{ type: 'speakStatus' }]);
  ok('开始朗读', [{ type: 'narrate', on: true }]);
  ok('停止朗读', [{ type: 'narrate', on: false }]);
  ok('开始语音计数', [{ type: 'voiceCount', on: true }]);
  ok('关闭语音计数', [{ type: 'voiceCount', on: false }]);
  ok('打开设置', [{ type: 'tab', id: 'ayar' }]);
  ok('去统计', [{ type: 'tab', id: 'stat' }]);
  ok('回到计数器', [{ type: 'tab', id: 'sayac' }]);
  ok('下一个主题', [{ type: 'theme', step: 1 }]);
  ok('上一个主题', [{ type: 'theme', step: -1 }]);
  ok('切换到琥珀主题', [{ type: 'theme', id: 'kehribar' }]);
  ok('重命名', [{ type: 'rename', name: null }]);
  ok('重命名为晨间赞念', [{ type: 'rename', name: '晨间赞念' }]);
  ok('真主至大', [{ type: 'selectZikir', id: 3, name: 'Allahu Ekber' }]);
  ok('重置计数器然后打开统计', [{ type: 'reset' }, { type: 'tab', id: 'stat' }]);
});

test('turkish and english still parse after the additions', () => {
  ok('sayacı sıfırla', [{ type: 'reset' }]);
  ok('reset the counter', [{ type: 'reset' }]);
  ok('seslendirmeyi başlat', [{ type: 'narrate', on: true }]);
  ok('stop reciting', [{ type: 'narrate', on: false }]);
  ok('go to statistics', [{ type: 'tab', id: 'stat' }]);
  ok("what's the count", [{ type: 'speakStatus' }]);
  ok('yeni zikir dua', [{ type: 'newZikir', target: null, name: 'Dua' }]);
});

test('voice UI strings: every language has every key, and its examples parse', () => {
  const fs = require('node:fs'), vm = require('node:vm'), path = require('node:path');
  const dir = path.join(__dirname, '../../android/app/src/main/assets/app/voice');
  const win = {};
  win.window = win;
  const box = vm.createContext(win);
  for (const f of ['bridge.js', 'i18n-more.js']) vm.runInContext(fs.readFileSync(path.join(dir, f), 'utf8'), box);
  const i18n = win.ZKV.i18n;
  // the en dictionary's keys, read back through the lookup with a sentinel fallback
  const src = fs.readFileSync(path.join(dir, 'bridge.js'), 'utf8');
  // the en dictionary itself, evaluated from its source
  const from = src.indexOf('{', src.indexOf('    en: {'));
  const en = vm.runInNewContext('(' + src.slice(from, src.indexOf('\n    }\n  };', from) + 6) + ')');
  const keys = Object.keys(en);
  assert.ok(keys.length > 130, 'found ' + keys.length + ' keys');
  const enEx = i18n('ex', 'en');
  for (const lang of ['ar', 'id', 'hi', 'zh']) {
    for (const k of keys) {
      const v = i18n(k, lang);
      assert.ok(v != null && (v !== k || en[k] === k), lang + ' missing ' + k);
      assert.equal(typeof v, typeof en[k], lang + ' ' + k);
      // translated, not the English text (a few words are the same in every language)
      if (typeof v === 'string' && !/^(qPremium|on|off)$/.test(k) && lang !== 'id') assert.notEqual(v, en[k], lang + ' untranslated ' + k);
    }
    const H = i18n('aiHelp', lang);
    for (const k of ['available', 'downloadable', 'downloading', 'unavailable']) assert.ok(H[k] && H[k] !== i18n('aiHelp', 'en')[k], lang + ' aiHelp.' + k);
    const ex = i18n('ex', lang);
    assert.ok(Array.isArray(ex) && ex.length >= 8 && ex !== enEx, lang + ' ex');
    for (const x of ex) {
      const cmds = C.parse(x, ctx);
      assert.ok(cmds.length && cmds.every(c => c.type !== 'unknown'), lang + ' example not understood: ' + x);
    }
  }
});
