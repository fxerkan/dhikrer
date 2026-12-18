// Phone link over Huawei Wear Engine (P2P messages to the Zikirci phone app).
//
// '../wearengine.js' is Huawei's watch-side Wear Engine JS library. It is not
// in this repo: download it from the Wear Engine "lite wearable" sample/SDK on
// developer.huawei.com and put it at entry/src/main/js/default/wearengine.js.
// The P2pClient calls below follow Huawei's published sample; check the names
// against the version you download (they are the only Huawei-specific lines).
//
// Messages are the same JSON as the other watches (docs/watch.md):
//   watch -> phone  {"type":"ops","ops":[...]}
//   phone -> watch  {"type":"state", v, rev, snapshot, acked}
import { P2pClient, Message, Builder } from '../wearengine';

var PHONE_PKG = 'com.fxerkan.dhikrer';
// SHA-256 fingerprint of the phone app's signing certificate, set in
// huawei/watch/README.md step 4. Wear Engine refuses messages without it.
var PHONE_FINGERPRINT = '';

var client = null, started = false;

function json(s) { try { return JSON.parse(s); } catch (e) { return null; } }

export default {
  start: function (store) {
    if (started) return; started = true;
    try {
      client = new P2pClient();
      client.setPeerPkgName(PHONE_PKG);
      client.setPeerFingerPrint(PHONE_FINGERPRINT);
      client.registerReceiver({
        onSuccess: function () {}, onFailure: function () {},
        onReceiveMessage: function (data) {
          var m = json(data && data.isFileType ? null : (data && data.data !== undefined ? data.data : data));
          if (m && m.type === 'state') store.onState(m);
        }
      });
      this.hello(store);
    } catch (e) { client = null; }
  },
  /** Ask the phone for a fresh snapshot (and hand over anything unsent). */
  hello: function (store) { this.raw({ type: 'ops', ops: store.queue.sealed }); },
  send: function (store) { this.raw({ type: 'ops', ops: store.queue.sealed }); },
  raw: function (obj) {
    if (!client) return;
    try {
      var b = new Builder();
      b.setDescription(JSON.stringify(obj));
      var msg = new Message();
      msg.builder = b;
      client.send(msg, { onSuccess: function () {}, onFailure: function () {}, onSendResult: function () {}, onSendProgress: function () {} });
    } catch (e) {}
  }
};
