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
