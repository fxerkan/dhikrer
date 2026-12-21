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
