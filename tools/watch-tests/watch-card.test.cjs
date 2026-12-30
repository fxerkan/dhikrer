// node --test tools/watch-tests/watch-card.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const { view, S } = require('../../android/app/src/main/assets/app/watch-card.js');
const now = Date.UTC(2026, 11, 29, 9);

test('a ready Huawei watch shows its name, both sync times and the sync button', () => {
  const v = view({ huawei: { state: 'ready', name: 'HUAWEI WATCH GT 6', code: 0, lastOut: now - 5e3 }, wear: '', lastIn: now - 3 * 60e3 }, 'tr', now);
  assert.equal(v.ok, true); assert.equal(v.name, 'HUAWEI WATCH GT 6'); assert.equal(v.help, '');
  assert.equal(v.sync, 'Son eşitleme: 3 dk önce (saatten) · az önce (saate)');
  assert.deepEqual(v.labels, ['Şimdi eşitle', 'Yeniden ara']);
});

test('every state HuaweiLink can report has a text in every language', () => {
  const kt = require('node:fs').readFileSync(require('node:path').join(__dirname, '../../android/app/src/huawei/java/com/fxerkan/zikirci/HuaweiLink.kt'), 'utf8');
  const body = kt.slice(kt.indexOf('object HuaweiLink'));
  const states = new Set([...body.matchAll(/set\("(\w+)"/g), ...body.matchAll(/-> "(\w+)"/g), ...body.matchAll(/"(\w+)" else "(\w+)"/g)].flatMap(m => m.slice(1)));
  states.delete('ready');
  assert.ok(states.size >= 12, [...states].join());
  for (const lang of Object.keys(S)) for (const st of states) {
    const v = view({ huawei: { state: st, name: '', code: 0 }, wear: '', lastIn: 0 }, lang, now);
    assert.ok(Array.isArray(S[lang][st]), `${lang}.${st}`); assert.ok(v.line && v.help); assert.equal(v.ok, false);
  }
});

test('permission is asked only from the Connect button', () => {
  assert.deepEqual(view({ huawei: { state: 'needAuth' }, wear: '' }, 'en', now).buttons, ['connect']);
});

test('Wear OS watch, no watch, and a failed send', () => {
  assert.equal(view({ huawei: null, wear: 'Pixel Watch 4', lastIn: 0 }, 'en', now).name, 'Pixel Watch 4');
  assert.equal(view({ huawei: null, wear: '', lastIn: 0 }, 'en', now).line, 'No paired watch');
  assert.match(view({ huawei: { state: 'ready', name: 'x', code: 206 }, wear: '', lastIn: now }, 'en', now).help, /206/);
});
