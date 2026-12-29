// Phone link over Huawei Wear Engine (P2P messages to the Zikirci phone app).
//
// wearengine/wearengine.js is Huawei's watch-side Wear Engine library (from the Wear Engine
// lite-wearable SDK, gitignored here). Receiving uses @system.wearengine.subscribeMsg directly,
// as in our GT 6-tested hwShortcuter: the SDK's registerReceiver first calls unsubscribeMsg()
// without callbacks, which crashes some watch service versions.
//
// Messages are the same JSON as the other watches (docs/watch.md):
//   watch -> phone  {"type":"ops","ops":[...]}
//   phone -> watch  {"type":"state", v, rev, snapshot, acked}
// Wear Engine takes at most 1 KB per message. The watch sends its queue a few ops at a time (the
// phone acknowledges them, then store.onState sends the rest); a long state arrives in pieces:
//   phone -> watch  {"type":"part", k, i, n, d}  (WatchPacket.kt)
import wearengine from '@system.wearengine';
import { P2pClient, Message, Builder } from '../wearengine/wearengine';
import packet from './packet.js';

var PHONE_PKG = 'com.fxerkan.dhikrer';
// SHA-256 of the phone app's signing certificate (lowercase hex, no colons). Keep in step with
// supportLists in config.json. Wear Engine refuses messages from any other signer.
var PHONE_FINGERPRINT = '419dad6ab1d7eb50277a24e7a936338d8918eb17703ce6a740c25921edc53492';

var client = null, started = false;

function json(s) { try { return JSON.parse(s); } catch (e) { return null; } }

export default {
  start: function (store) {
    if (started) return; started = true;
    try {
      client = new P2pClient();
      client.setPeerPkgName(PHONE_PKG);
      client.setPeerFingerPrint(PHONE_FINGERPRINT);
      wearengine.subscribeMsg({
        success: function (data) {
          if (!data || data.isRegister || data.isFileType || !data.message) return;
          var m = packet.join(json(data.message));
          if (m && m.type === 'state') store.onState(m);
        },
        fail: function () {}
      });
      this.hello(store);
    } catch (e) { client = null; }
  },
  /** Ask the phone for a fresh snapshot (and hand over anything unsent). */
  hello: function (store) { this.raw({ type: 'ops', ops: packet.batch(store.queue.sealed) }); },
  send: function (store) { this.raw({ type: 'ops', ops: packet.batch(store.queue.sealed) }); },
  /** "Sync with phone": send now and report 'ok', 'fail' or 'noLink' (no Wear Engine on this watch). */
  ping: function (store, cb) {
    if (!client) { cb('noLink'); return; }
    var done = false, end = function (r) { if (!done) { done = true; cb(r); } };
    setTimeout(function () { end('fail'); }, 8000);
    this.raw({ type: 'ops', ops: packet.batch(store.queue.sealed) }, function () { end('ok'); }, function () { end('fail'); });
  },
  raw: function (obj, ok, bad) {
    if (!client) { if (bad) bad(); return; }
    try {
      var b = new Builder();
      b.setDescription(JSON.stringify(obj));
      var msg = new Message();
      msg.builder = b;
      client.send(msg, { onSuccess: function () { if (ok) ok(); }, onFailure: function () { if (bad) bad(); }, onSendResult: function () {}, onSendProgress: function () {} });
    } catch (e) { if (bad) bad(); }
  }
};
