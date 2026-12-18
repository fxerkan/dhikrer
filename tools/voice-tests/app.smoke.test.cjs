// End-to-end smoke test: loads the real app.html (React app + voice scripts) in
// jsdom and drives it through the voice engine. Needs `jsdom` (dev only):
//   npm i --no-save jsdom && npm run test:voice
// Skipped when jsdom isn't installed.
const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const fs = require('fs');
const { fileURLToPath } = require('url');

let jsdom = null;
try { jsdom = require('jsdom'); } catch (e) { /* optional */ }

const APP = path.resolve(__dirname, '../../android/app/src/main/assets/app/app.html');

test('voice engine drives the real app', { skip: !jsdom && 'jsdom not installed' }, async () => {
  const { JSDOM, VirtualConsole } = jsdom;
  const spoken = [];
  const vc = new VirtualConsole();
  const dom = await JSDOM.fromFile(APP, {
    runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc, url: 'file://' + APP,
    beforeParse(w) {
      w.fetch = async u => {
        const url = new URL(String(u), w.location.href); url.hash = '';
        try { const t = fs.readFileSync(fileURLToPath(url), 'utf8'); return { ok: true, status: 200, text: async () => t, json: async () => JSON.parse(t) }; }
        catch (e) { return { ok: false, status: 404, text: async () => '' }; }
      };
      w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
      w.speechSynthesis = { speak(u) { spoken.push(u.text); setTimeout(() => u.onend && u.onend(), 2); }, cancel() {} };
      w.SpeechSynthesisUtterance = function (t) { this.text = t; };
      w.navigator.vibrate = () => true;
      const noop = () => {};
      w.AudioContext = function () {
        const p = { setValueAtTime: noop, exponentialRampToValueAtTime: noop, linearRampToValueAtTime: noop, value: 1 };
        return { createOscillator: () => ({ connect: noop, start: noop, stop: noop, frequency: p, type: '' }), createGain: () => ({ connect: noop, gain: p }),
          currentTime: 0, destination: {}, state: 'running', resume: () => Promise.resolve() };
      };
    }
  });
  const w = dom.window;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  try {
    for (let i = 0; i < 150 && !(w.__zkApp && w.ZKV && w.ZKV.ui && w.ZKV.ui.mounted); i++) await wait(100);
    assert.ok(w.__zkApp, 'app mounted and exposed __zkApp');
    const E = w.ZKV.engine, A = w.__zkApp;
    assert.ok(w.document.querySelector('.zkv-fab'), 'mic buttons on screen');

    await E.runText("Yeni zikir başlat 100'e kadar olsun"); await wait(30);
    assert.strictEqual(A.active().target, 100);
    await E.runText('beş arttır'); await wait(30);
    assert.strictEqual(A.active().count, 5);
    await E.runText('sayacı sıfırla'); await wait(30);
    assert.strictEqual(A.active().count, 0);
    await E.runText('kehribar temasına geç'); await wait(30);
    assert.strictEqual(A.state.theme, 'kehribar');
    await E.runText('görünümü değiştir'); await wait(30);
    assert.notStrictEqual(A.state.design, 'klasik');
    await E.runText('istatistiklere git'); await wait(30);
    assert.strictEqual(A.state.tab, 'stat');
    await E.runText('sübhanallah 33 olsun'); await wait(30);
    assert.ok(A.active().name.startsWith('Sübhan') && A.active().target === 33 && A.state.tab === 'sayac');

    // recitation counts to the target and stops there
    A.updActive({ count: 0, target: 3 }); await wait(20);
    E.setCfg('narrate.gapMs', 5);
    await E.startNarration(); await wait(80);
    assert.strictEqual(A.active().count, 3);
    assert.strictEqual(E.state.narrating, false);
    assert.ok(spoken.some(s => /Hedefe ulaştınız/.test(s)), 'target announced');

    // a snap moves to the next page
    E.onSound('snap', 1); await wait(30);
    assert.strictEqual(A.state.tab, 'kutup');

    w.ZKV.ui.open('cmd'); await wait(20);
    assert.ok(w.document.querySelector('.zkv-sheet .zkv-sec'), 'voice panel renders');
  } finally { w.close(); }
});
