// The watch theme palettes are copies of the phone's THEME_META: check every copy matches it,
// and that the Huawei JS keeps to what the GT 6 lite engine installs (see huawei/watch/README.md).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// phone: nocturne:{cls:'',dark:true,bg:'#161826',ac:'#9184d9',...,shape:'soft'}
const phone = {};
for (const m of read('webapp-handoff/Zikirci.dc.html').matchAll(/(\w+):\{cls:'[^']*',dark:(true|false),bg:'(#\w{6})',ac:'(#\w{6})',.*?shape:'(\w+)'\}/g))
  phone[m[1]] = { dark: m[2] === 'true', bg: m[3], accent: m[4], shape: m[5] };

function loadEsm(p) {
  const src = read(p).replace(/^export default \{/m, 'module.exports = {');
  const m = { exports: {} };
  new Function('module', 'exports', src)(m, m.exports);
  return m.exports;
}

test('phone has 10 themes', () => assert.strictEqual(Object.keys(phone).length, 10));

test('Huawei palette = phone palette', () => {
  const hw = loadEsm('huawei/watch/entry/src/main/js/MainAbility/common/themes.js');
  for (const t of hw.all) assert.deepStrictEqual({ dark: t.dark, bg: t.bg, accent: t.accent, shape: t.shape }, phone[t.id], t.id);
  assert.strictEqual(hw.all.length, 10);
  assert.strictEqual(hw.resolve('okyanus', '').id, 'okyanus');
  assert.strictEqual(hw.resolve('okyanus', 'gul').id, 'gul');
  assert.strictEqual(hw.resolve('nope', '').id, 'nocturne');
  let c = '', seen = [];
  for (let i = 0; i < 10; i++) { c = hw.next(c); seen.push(c); }
  assert.deepStrictEqual(seen, hw.all.map((t) => t.id));
  assert.strictEqual(hw.next(c), '');
});

test('Wear OS (accents on black) and Apple Watch palettes = phone palette', () => {
  const kt = read('android/wear/src/main/java/com/fxerkan/zikirci/wear/core/Themes.kt');
  const sw = read('ios/App/DhikrerWatch/Themes.swift');
  // Play Wear quality WO-V13: Wear OS keeps a black background in every theme
  assert.ok(kt.includes('val bg: Long get() = 0xFF000000'), 'kotlin black background');
  for (const [id, t] of Object.entries(phone)) {
    const hex = (h) => h.slice(1).toUpperCase();
    const ktLine = kt.split('\n').find((l) => l.includes(`WatchTheme("${id}"`));
    assert.ok(ktLine && ktLine.includes(`0xFF${hex(t.accent)}`) && ktLine.includes(`Shape.${t.shape.toUpperCase()}`), `kotlin ${id}`);
    const swLine = sw.split('\n').find((l) => l.includes(`"${id}"`) && l.includes('WatchTheme('));
    assert.ok(swLine && swLine.includes(`0x${hex(t.bg)}`) && swLine.includes(`0x${hex(t.accent)}`) && swLine.includes(`.${t.shape}`) && swLine.includes(String(t.dark)), `swift ${id}`);
  }
});

test('Huawei JS installs on GT 6: no regex literals, ASCII only, no reqPermissions', () => {
  const dir = path.join(root, 'huawei/watch/entry/src/main/js/MainAbility');
  const cfg = fs.readFileSync(path.join(root, 'huawei/watch/entry/src/main/config.json'), 'utf8');
  // the GT 6 installer rejects any reqPermissions (error 46)
  assert.ok(!/reqPermissions/.test(cfg), 'config.json: no reqPermissions on GT 6');
  const files = [];
  (function walk(d) {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      if (f.name === 'wearengine') continue;
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p);
    }
  })(dir);
  for (const p of files) {
    const s = fs.readFileSync(p, 'utf8');
    const rel = path.relative(root, p);
    assert.ok(!/^\s*render\s*:/m.test(s), `${rel}: a page method named render replaces the page's template function`);
    assert.ok(!/\$app/.test(s), `${rel}: lite pages have no this.$app; import the module`);
    assert.ok(!/[^\x00-\x7f]/.test(s), `${rel}: non-ASCII character (escape it as \\uXXXX)`);
    assert.ok(!/(^|[=(,:!&|?{};]\s*)\/[^/*\s][^/\n]*\/[gimsuy]*\s*[.;,)]/m.test(s), `${rel}: regex literal`);
  }
});

test('Xiaomi Vela app is generated from the Huawei app (run node tools/gen_vela.mjs)', () => {
  for (const f of ['core.js', 'themes.js', 'i18n.js', 'store.js'])
    assert.strictEqual(read(`xiaomi/watch/src/common/${f}`), read(`huawei/watch/entry/src/main/js/MainAbility/common/${f}`), f);
  for (const p of fs.readdirSync(path.join(root, 'huawei/watch/entry/src/main/js/MainAbility/pages'))) {
    const ux = read(`xiaomi/watch/src/pages/${p}/${p}.ux`);
    const js = read(`huawei/watch/entry/src/main/js/MainAbility/pages/${p}/${p}.js`).trim()
      .replace(/uri: 'pages\/(\w+)\/\1'/g, "uri: '/pages/$1'").replace(/^  data: \{/m, '  private: {');
    assert.ok(ux.includes(js), `${p}.ux is stale`);
  }
});
