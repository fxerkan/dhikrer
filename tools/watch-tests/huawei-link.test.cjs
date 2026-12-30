// The watch's phone link (huawei/watch/.../common/link.js) against a stand-in for Huawei's library.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../huawei/watch/entry/src/main/js/MainAbility/common/link.js'), 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export default \{/m, 'module.exports = {');

/** phone: { key: certificate it is registered with, open: is the app running, async: answers come later } */
function watch(phone) {
  const sent = []; let cert, inFlight = 0, later = [];
  const answer = f => phone.async ? later.push(f) : f();
  const api = {
    subscribeMsg() {},
    setFingerprint(o) { assert.equal(inFlight, 0, 'certificate changed while a message was on its way'); answer(() => { cert = o.appCert; o.complete(); }); },
    sendMsg(o) { inFlight++; sent.push(cert); const ok = cert === phone.key && phone.open; answer(() => { inFlight--; ok ? o.success() : o.fail('x', 206); }); }
  };
  class P2pClient {
    setPeerPkgName() {}
    setPeerFingerPrint(f) { this.f = f; }
    ping(cb) { cb.onPingResult({ code: this.f.toUpperCase() === phone.key.toUpperCase() ? 205 : 204 }); }
  }
  const m = { exports: {} };
  new Function('module', 'wearengine', 'P2pClient', 'packet', 'setTimeout', src)(
    m, api, P2pClient, { batch: o => o, join: x => x }, () => {});
  const store = { queue: { sealed: [] } };
  m.exports.start(store);
  return { sent, run: () => { while (later.length) later.shift()(); }, link: m.exports, store,
    sync: () => { let r; m.exports.ping(store, (a, code) => { r = [a, code]; }); while (later.length) later.shift()(); return r; } };
}
// The phone registers its certificate in uppercase and Huawei Health compares letter by letter.
const keys = src.match(/'[0-9a-f]{64}'/gi).map(s => s.slice(1, -1).toUpperCase());

test('finds the phone app whether Google Play or AppGallery installed it, then keeps that certificate', () => {
  assert.equal(keys.length, 4);
  for (const key of keys.concat(keys.map(k => k.toLowerCase()))) {
    const w = watch({ key, open: true });
    assert.deepEqual(w.sync(), ['ok', 0]);
    const before = w.sent.length; w.sync();
    assert.deepEqual(w.sent.slice(before), [key]);
  }
});

test('says "open the app" when it is installed but silent, "fail" when it is not there', () => {
  for (const key of keys) assert.deepEqual(watch({ key, open: false }).sync(), ['closed', 206]);
  assert.deepEqual(watch({ key: 'other', open: true }).sync(), ['fail', 206]);
});

test('messages asked for at the same time go out one after the other', () => {
  const w = watch({ key: keys[2], open: true, async: true });
  w.link.send(w.store); w.link.send(w.store);
  assert.deepEqual(w.sync(), ['ok', 0]);
  assert.equal(w.sent.filter(c => c === keys[2]).length, 4);
});
