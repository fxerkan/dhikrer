/* Zikirci — watch sync (Apple Watch, Wear OS, Huawei).
 *
 * Protocol (same for every watch, see docs/watch.md):
 *  phone -> watch  "state":  { v:1, rev, snapshot:{...}, acked:[opId...] }
 *  watch -> phone  "ops":    [ {id, t, kind, zikirId, n?, target?, name?} ... ]
 *
 * The watch counts offline and keeps its own queue of operations. The phone
 * applies each operation once (deduplicated by id), through the same data the
 * app uses for a tap, so counts, statistics and saving stay consistent. The
 * phone then sends a fresh snapshot plus the ids it applied; the watch drops
 * those from its queue and shows snapshot + whatever is still queued.
 * An add with `to` carries the counter's value: the side counted on last decides the
 * count (every tap still goes to the statistics). Without `to`, counts add up.
 */
(function (root) {
  'use strict';
  const ZKV = root.ZKV || (root.ZKV = {});
  const KEY = 'zikirci-sync-v1';
  const DARK = ['nocturne', 'okyanus', 'zumrut', 'kehribar', 'yakut'];
  const DAY = 86400000;

  const seen = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { return []; } })();
  const seenSet = new Set(seen);
  function remember(id) { if (seenSet.has(id)) return; seenSet.add(id); seen.push(id); if (seen.length > 3000) seenSet.delete(seen.shift()); }
  function saveSeen() { try { localStorage.setItem(KEY, JSON.stringify(seen)); } catch (e) {} }

  function dayStart(ts) { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); }

  function snapshot(s, now) {
    now = now || Date.now();
    const today = dayStart(now), week = today - 6 * DAY;
    const per = {};
    for (const [ts, zid] of (s.logs || [])) {
      if (ts < week) continue;
      const p = per[zid] || (per[zid] = { today: 0, week: 0 });
      p.week++; if (ts >= today) p.today++;
    }
    let accent = '';
    try { const app = root.document && root.document.querySelector('.zk-app'); if (app) accent = getComputedStyle(app).getPropertyValue('--color-accent').trim(); } catch (e) {}
    return {
      activeId: s.activeId,
      lang: s.lang || 'tr',
      dark: DARK.indexOf(s.theme || 'nocturne') >= 0,
      theme: s.theme || 'nocturne',
      accent,
      haptic: s.haptic !== false,
      milestones: s.milestones || {},
      zikirs: (s.zikirs || []).map(z => ({ id: z.id, name: z.name, target: z.target || 0, count: z.count || 0, pinned: !!z.pinned,
        today: (per[z.id] || {}).today || 0, week: (per[z.id] || {}).week || 0 }))
    };
  }

  /** Apply watch operations to a plain state object; returns {state, ids}.
   *  Pure (except Date) so it is unit-tested without the app. */
  function applyTo(s, ops) {
    const zikirs = s.zikirs.map(z => Object.assign({}, z));
    const logs = s.logs || [];
    let activeId = s.activeId;
    const ids = [];
    const list = (ops || []).slice().sort((a, b) => (a.t || 0) - (b.t || 0));
    for (const op of list) {
      if (!op || !op.id) continue;
      ids.push(op.id);
      if (seenSet.has(op.id)) continue;
      remember(op.id);
      const z = zikirs.find(x => String(x.id) === String(op.zikirId));
      switch (op.kind) {
        case 'add': {
          if (!z) break;
          const n = op.n | 0;
          if (typeof op.to === 'number') {
            // The watch sends the value its counter shows: the side counted on last decides the count.
            const at = op.at || op.t || Date.now();
            if ((z.lastUsed || 0) <= at) z.count = Math.max(0, op.to | 0);
            for (let i = 0; i < n; i++) logs.push([(op.t || at) + i, z.id]);
            z.lastUsed = Math.max(z.lastUsed || 0, at);
            break;
          }
          if (n > 0) {
            const room = z.target ? Math.max(0, z.target - z.count) : n;
            const k = Math.min(n, room);
            for (let i = 0; i < k; i++) logs.push([(op.t || Date.now()) + i, z.id]);
            z.count += k;
          } else if (n < 0) z.count = Math.max(0, z.count + n);
          z.lastUsed = Math.max(z.lastUsed || 0, op.t || 0);
          break;
        }
        case 'reset': if (z) z.count = 0; break;
        case 'setTarget': if (z) z.target = Math.max(0, op.target | 0); break;
        case 'select': if (z) activeId = z.id; break;
        case 'create':
          if (!z && op.name) {
            const nid = /^\d+$/.test(String(op.zikirId)) ? Number(op.zikirId) : op.zikirId;
            zikirs.push({ id: nid, name: String(op.name).slice(0, 60), target: Math.max(0, op.target | 0), count: 0, cat: 'custom', sound: 'soft',
              vib: { on: true, style: 'kisa', str: 'orta' }, lastUsed: op.t || Date.now() });
            activeId = nid;
          }
          break;
        default: break;
      }
    }
    if (logs.length > 8000) logs.splice(0, logs.length - 8000);
    return { state: Object.assign({}, s, { zikirs, logs, activeId }), ids };
  }

  // ---------------------------------------------------------------- native glue
  const A = root.ZikirWear; // Android (WearBridge.kt)
  const iosP = () => {
    const C = root.Capacitor;
    if (!C || !(C.getPlatform && C.getPlatform() === 'ios')) return null;
    // registered from MainViewController, so not in Capacitor's plugin list: see ZKV.capPlugin (voice/bridge.js)
    return root.ZKV && root.ZKV.capPlugin ? root.ZKV.capPlugin(C, 'ZikirWatch') : ((C.Plugins && C.Plugins.ZikirWatch) || null);
  };

  const sync = {
    snapshot, applyTo,
    /** Apply ops in the running app. Returns the ids to acknowledge. */
    apply(ops) {
      const a = root.__zkApp; if (!a) return [];
      const r = applyTo(a.state, ops);
      a.state.logs = r.state.logs; // same array the app's logEvent() uses
      a.set({ zikirs: r.state.zikirs, activeId: r.state.activeId });
      saveSeen();
      this.push(true);
      return r.ids;
    },
    _last: '',
    push(force) {
      const a = root.__zkApp; if (!a) return;
      const snap = snapshot(a.state);
      const j = JSON.stringify(snap);
      if (!force && j === this._last) return;
      this._last = j;
      const msg = JSON.stringify({ v: 1, rev: Date.now(), snapshot: snap, acked: seen.slice(-200) });
      try { if (A && A.pushState) A.pushState(msg); } catch (e) {}
      try { const P = iosP(); if (P) P.pushState({ json: msg }).catch(() => {}); } catch (e) {}
    },
    // ops kept natively while the app was closed
    pullPending() {
      let raw = null;
      try { if (A && A.takePending) raw = A.takePending(); } catch (e) {}
      if (raw) { try { this.apply(JSON.parse(raw)); } catch (e) {} }
      const P = iosP();
      if (P) P.takePending().then(r => { if (r && r.json) { try { this.apply(JSON.parse(r.json)); } catch (e) {} } }).catch(() => {});
    }
  };
  ZKV.sync = sync;
  // native -> web while the app is open
  root.__zikirWatchOps = function (json) { try { return JSON.stringify(sync.apply(typeof json === 'string' ? JSON.parse(json) : json)); } catch (e) { return '[]'; } };

  if (typeof module !== 'undefined' && module.exports) { module.exports = sync; return; }
  if (!A && !iosP()) return; // no watch support on this host (browser preview)
  function boot() {
    if (!root.__zkApp) return setTimeout(boot, 250);
    const P = iosP();
    if (P) P.addListener('ops', () => sync.pullPending()); // new watch ops were stored natively
    sync.pullPending();
    sync.push(true);
    setInterval(() => sync.push(false), 800);
  }
  boot();
})(typeof window !== 'undefined' ? window : globalThis);
