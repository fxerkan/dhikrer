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
// SHA-256 of the certificates the phone app is signed with (lowercase hex, no colons): Google Play
// signs its installs with Google's key, AppGallery and GitHub ones carry the release key. Wear
// Engine delivers only when the set one matches, so a failed send is tried with the other one and
// the one that works is kept. The first two are registered in AppGallery Connect (Project settings).
var PHONE_FINGERPRINTS = [
  '145e59d4304b510f0bfbd63bb73fd55528c2b5148e3777e7fa9a4c7afc5a3145', // Google Play
  '419dad6ab1d7eb50277a24e7a936338d8918eb17703ce6a740c25921edc53492', // AppGallery, GitHub
  // Google Play rotates its key: on newer Android the same install reports the last of these as its
  // current certificate and the first one as a past one (dumpsys package, Pixel 10).
  '966f7d2ed513388f4a64a9ccecd5b2c50d1ad5bc7125b3e0580f1d07165e3a49', // Google Play, current
  '2632783bab313088003f2b6439ebabb356be46cd224b8b4d5939f4b7ce31b852'  // Google Play, in between
];
var fp = 0;

var client = null, started = false;

function json(s) { try { return JSON.parse(s); } catch (e) { return null; } }

export default {
  start: function (store) {
    if (started) return; started = true;
    try {
      client = new P2pClient();
      client.setPeerPkgName(PHONE_PKG);
      client.setPeerFingerPrint(PHONE_FINGERPRINTS[fp]);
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
  /**
   * "Sync with phone": send now and report 'ok', 'noLink' (no Wear Engine on this watch), 'closed'
   * (Zikirci is on the phone but did not answer: open it) or 'fail', with Huawei's result code.
   */
  ping: function (store, cb) {
    if (!client) { cb('noLink', 0); return; }
    var done = false, end = function (r, code) { if (!done) { done = true; cb(r, code || 0); } };
    setTimeout(function () { end('fail', 0); }, 12000);
    this.raw({ type: 'ops', ops: packet.batch(store.queue.sealed) }, function () { end('ok'); }, function (code) {
      installed(0, function (yes) { end(yes ? 'closed' : 'fail', code); });
    });
  },
  raw: function (obj, ok, bad) {
    if (!client) { if (bad) bad(0); return; }
    attempt(JSON.stringify(obj), 0, ok, bad);
  }
};

function codeOf(r) { return r && r.code !== undefined ? r.code : r; }

/** Send with the current certificate, then once with each other one. */
function attempt(text, tries, ok, bad) {
  var over = false, code = 0;
  function failed() {
    if (over) return; over = true;
    fp = (fp + 1) % PHONE_FINGERPRINTS.length;
    if (tries + 1 < PHONE_FINGERPRINTS.length) attempt(text, tries + 1, ok, bad);
    else if (bad) bad(code);
  }
  try {
    client.setPeerFingerPrint(PHONE_FINGERPRINTS[fp]);
    var b = new Builder();
    b.setDescription(text);
    var msg = new Message();
    msg.builder = b;
    client.send(msg, {
      onSuccess: function () { if (!over) { over = true; if (ok) ok(); } },
      onFailure: failed,
      onSendResult: function (r) { code = codeOf(r); },
      onSendProgress: function () {}
    });
  } catch (e) { failed(); }
}

/** Is Zikirci on the phone at all? Wear Engine answers 205 for yes, 204 for no. */
function installed(tries, cb) {
  if (tries >= PHONE_FINGERPRINTS.length) { cb(false); return; }
  var over = false;
  function next(yes) { if (over) return; over = true; if (yes) cb(true); else installed(tries + 1, cb); }
  try {
    client.setPeerFingerPrint(PHONE_FINGERPRINTS[(fp + tries) % PHONE_FINGERPRINTS.length]);
    client.ping({
      onSuccess: function () {},
      onFailure: function () { next(false); },
      onPingResult: function (r) { next(String(codeOf(r)) === '205'); }
    });
  } catch (e) { next(false); }
}
