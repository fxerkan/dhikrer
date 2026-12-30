// Short messages for the phone link (Wear Engine: at most 1 KB each). No imports, so
// tools/watch-tests/huawei-core.test.cjs can run it.
var MAX = 800;  // bytes of ops per message; ids, kinds and numbers are plain ASCII
var parts = null;

export default {
  /** The first ops of the queue that fit in one message (always at least one). */
  batch: function (ops) {
    var out = [], used = 0;
    for (var i = 0; i < ops.length; i++) {
      used += JSON.stringify(ops[i]).length + 1;
      if (used > MAX && out.length) break;
      out.push(ops[i]);
    }
    return out;
  },
  /** Give every phone message in; returns the message to use, or null while pieces are missing. */
  join: function (m) {
    if (!m || m.type !== 'part') return m;
    if (!parts || parts.k !== m.k || parts.n !== m.n) parts = { k: m.k, n: m.n, got: 0, d: [] };
    if (parts.d[m.i] === undefined) { parts.d[m.i] = m.d; parts.got++; }
    if (parts.got < parts.n) return null;
    var s = parts.d.join('');
    parts = null;
    try { return JSON.parse(s); } catch (e) { return null; }
  }
};
