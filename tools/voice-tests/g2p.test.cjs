// voice/g2p.js: Turkish rules match espeak-ng (what the Piper voices were trained on)
const test = require('node:test');
const assert = require('node:assert');
const G = require('../../android/app/src/main/assets/app/voice/g2p.js');

test('turkish dhikr names match espeak-ng', () => {
  // reference: espeak-ng 1.52 `-q --ipa -v tr`
  assert.strictEqual(G.g2p('Sübhanallah', 'tr'), 'søbhanaɫɫˈah');
  assert.strictEqual(G.g2p('Elhamdülillah', 'tr'), 'ælhamdylɪlɫˈah');
  assert.strictEqual(G.g2p('Estağfirullah', 'tr'), 'ɛstaːfiɾʊɫɫˈah');
  assert.strictEqual(G.g2p('kalan', 'tr'), 'kaɫˈan');
});

test('numbers are read as turkish words', () => {
  assert.strictEqual(G.trNumber(33), 'otuz üç');
  assert.strictEqual(G.trNumber(1000), 'bin');
  assert.strictEqual(G.trNumber(2147), 'iki bin yüz kırk yedi');
  assert.strictEqual(G.g2p('Sübhanallah, 33', 'tr-TR'), 'søbhanaɫɫˈah, otˈʊz ˈøtʃ');
});

test('arabic built-in phrases, with or without vowel marks; others → null', () => {
  assert.strictEqual(G.g2p('الله أكبر', 'ar-SA'), 'ʔallˈaːhu ʔˈakbar.');
  assert.strictEqual(G.g2p('سُبْحَانَ الله', 'ar'), 'subħˈaːna llˈaːh.');
  assert.strictEqual(G.g2p('مرحبا', 'ar'), null);
  assert.strictEqual(G.g2p('hello', 'en-US'), null);
});

test('lexicon languages: words, numbers, unknown words → null', async () => {
  for (const l of ['en', 'id', 'hi', 'ar', 'zh']) assert.ok(await G.loadLex(l), l + ' lexicon');
  assert.ok(G.g2p('Subhanallah, thirty three.', 'en-US'));
  assert.strictEqual(G.g2p('qwxzzv', 'en'), null);
  assert.ok(G.g2p('Subhanallah 33', 'id'));
  // Hindi: default (Turkish) names, English spellings and Devanagari all read by the neural voice
  for (const n of ['Sübhanallah', 'Elhamdülillah', 'Allahu Ekber', 'La ilahe illallah', 'Estağfirullah', 'Zikir',
    'Subhan Allah, 33', 'सुब्हान अल्लाह', 'अल्हम्दुलिल्लाह', 'अल्लाहु अकबर', 'अस्तग़फ़िरुल्लाह']) assert.ok(G.g2p(n, 'hi-IN'), n);
  assert.strictEqual(G.g2p('Sübhanallah', 'hi'), G.g2p('सुब्हान अल्लाह', 'hi'));
  assert.ok(G.g2p('赞美真主。三十三', 'zh-CN'));          // longest match, down to characters
  const n = G.g2p('1033', 'en');                           // thousands are composed
  assert.ok(n && n.split(' ').length >= 3, n);
});
