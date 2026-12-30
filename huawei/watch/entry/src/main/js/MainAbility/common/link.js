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
import { P2pClient } from '../wearengine/wearengine';
import packet from './packet.js';

var PHONE_PKG = 'com.fxerkan.dhikrer';
// SHA-256 of the certificates the phone app is signed with (uppercase hex, no
// colons: the phone registers it that way and Huawei Health compares letter by letter): Google Play
// signs its installs with Google's key, AppGallery and GitHub ones carry the release key. Wear
// Engine delivers only when the set one matches, so a failed send is tried with the other one and
// the one that works is kept. The first two are registered in AppGallery Connect (Project settings).
var PHONE_FINGERPRINTS = [
  '145E59D4304B510F0BFBD63BB73FD55528C2B5148E3777E7FA9A4C7AFC5A3145', // Google Play
  '419DAD6AB1D7EB50277A24E7A936338D8918EB17703CE6A740C25921EDC53492', // AppGallery, GitHub
  // Google Play rotates its key: on newer Android the same install reports the last of these as its
  // current certificate and the first one as a past one (dumpsys package, Pixel 10).
  '966F7D2ED513388F4A64A9CCECD5B2C50D1AD5BC7125B3E0580F1D07165E3A49', // Google Play, current
  '2632783BAB313088003F2B6439EBABB356BE46CD224B8B4D5939F4B7CE31B852'  // Google Play, in between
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
      client.setPeerFingerPrint(PHONE_FINGERPRINTS[0]);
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
    setTimeout(function () { end('fail', 0); }, 25000);
    this.raw({ type: 'ops', ops: packet.batch(store.queue.sealed) }, function () { end('ok'); }, function (code) {
      installed(0, function (yes) { end(yes ? 'closed' : 'fail', code); });
    });
  },
  raw: function (obj, ok, bad) {
    if (!client) { if (bad) bad(0); return; }
    var job = { text: JSON.stringify(obj), ok: ok, bad: bad };
    if (busy) { waiting.push(job); return; }
    run(job);
  }
};

// One message at a time: the certificate is one setting for the whole watch app, so two sends
// running together would change it under each other.
var busy = false, waiting = [];
function run(job) {
  busy = true;
  function end(cb, arg) {
    busy = false;
    if (cb) cb(arg);
    if (!busy && waiting.length) run(waiting.shift());
  }
  attempt(job.text, 0, function () { end(job.ok); }, function (code) { end(job.bad, code); });
}

function codeOf(r) { return r && r.code !== undefined ? r.code : r; }

// Upper and lower case: which one Huawei Health accepts is not documented.
var CERTS = PHONE_FINGERPRINTS.concat(PHONE_FINGERPRINTS.map(function (f) { return f.toLowerCase(); }));

/**
 * Send with the current certificate, then once with each other one. Straight to the system API:
 * Huawei's library reports every failure as 206 and drops the real code, and does not wait until
 * the certificate is set.
 */
function attempt(text, tries, ok, bad) {
  var over = false, asked = false;
  function failed(data, code) {
    if (over) return; over = true;
    console.info('zk send fail ' + CERTS[fp].slice(0, 4) + ' code ' + code + ' data ' + data);
    fp = (fp + 1) % CERTS.length;
    if (tries + 1 < CERTS.length) attempt(text, tries + 1, ok, bad);
    else if (bad) bad(code || 206);
  }
  function send() {
    if (asked) return; asked = true;
    try {
      wearengine.sendMsg({
        deviceId: 'remote', bundleName: PHONE_PKG, abilityName: '', message: text,
        success: function () { if (!over) { over = true; console.info('zk send ok ' + CERTS[fp].slice(0, 4)); if (ok) ok(); } },
        fail: failed
      });
    } catch (e) { failed(String(e), -1); }
  }
  try { wearengine.setFingerprint({ appName: PHONE_PKG, appCert: CERTS[fp], complete: send, fail: failed }); }
  catch (e) { failed(String(e), -2); }
}

/** Is Zikirci on the phone at all? Wear Engine answers 205 for yes, 204 for no. */
function installed(tries, cb) {
  if (tries >= PHONE_FINGERPRINTS.length) { cb(false); return; }
  var over = false;
  function next(yes) { if (over) return; over = true; if (yes) cb(true); else installed(tries + 1, cb); }
  try {
    client.setPeerFingerPrint(PHONE_FINGERPRINTS[tries]);
    client.ping({
      onSuccess: function () {},
      onFailure: function () { next(false); },
      onPingResult: function (r) { next(String(codeOf(r)) === '205'); }
    });
  } catch (e) { next(false); }
}
