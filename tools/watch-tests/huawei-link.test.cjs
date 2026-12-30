// The watch's phone link (huawei/watch/.../common/link.js) against a stand-in for Huawei's library.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../huawei/watch/entry/src/main/js/MainAbility/common/link.js'), 'utf8')
  .replace(/^import .*$/gm, '').replace(/^export default \{/m, 'module.exports = {');

/** phone: { key: certificate it is signed with, open: is the app running } */
function watch(phone) {
  const sent = [];
  class P2pClient {
    setPeerPkgName() {}
    setPeerFingerPrint(f) { this.f = f; }
    send(m, cb) { const ok = this.f === phone.key && phone.open; sent.push(this.f); cb.onSendResult({ data: 'x', code: ok ? 207 : 206 }); ok ? cb.onSuccess() : cb.onFailure(); }
    ping(cb) { cb.onPingResult({ code: this.f === phone.key ? 205 : 204 }); }
  }
  class Message {} class Builder { setDescription() {} }
  const m = { exports: {} };
  new Function('module', 'wearengine', 'P2pClient', 'Message', 'Builder', 'packet', 'setTimeout', src)(
    m, { subscribeMsg() {} }, P2pClient, Message, Builder, { batch: o => o, join: x => x }, () => {});
  const store = { queue: { sealed: [] } };
  m.exports.start(store);
  return { sent, sync: () => { let r; m.exports.ping(store, (a, code) => { r = [a, code]; }); return r; } };
}
const keys = src.match(/'[0-9a-f]{64}'/g).map(s => s.slice(1, -1));

test('finds the phone app whether Google Play or AppGallery installed it, then keeps that certificate', () => {
  assert.equal(keys.length, 2);
  for (const key of keys) {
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
