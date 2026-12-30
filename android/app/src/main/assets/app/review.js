/* Zikirci — asks Google Play for its rating sheet at a good moment: right after a finished target,
 * for someone who has used the app on 3 different days and finished 3 targets. At most once in
 * 120 days; Google also limits it. Nothing is asked first and nothing is promised for a rating
 * (Play's rules). iPhone and builds without ZikirNative.askReview do nothing. */
(function (root) {
  'use strict';
  const KEY = 'zikirci-review', DAY = 864e5;
  const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };

  /** Pure, tested in tools/watch-tests/review.test.cjs: the new record and whether to ask now. */
  function step(r, now) {
    const day = Math.floor(now / DAY);
    r = { days: r.days || 0, last: r.last, done: (r.done || 0) + 1, at: r.at || 0 };
    if (r.last !== day) { r.last = day; r.days++; }
    const ask = r.days >= 3 && r.done >= 3 && now - r.at > 120 * DAY;
    if (ask) r.at = now;
    return { r, ask };
  }
  if (typeof module !== 'undefined') { module.exports = { step }; return; }

  (function boot() {
    const app = root.__zkApp;
    if (!app) return setTimeout(boot, 300);
    if (!(root.ZikirNative && root.ZikirNative.askReview)) return;
    const was = app.logEv;
    app.logEv = function (type) {
      was.apply(app, arguments);
      if (type !== 'target') return;
      const s = step(load(), Date.now());
      try { localStorage.setItem(KEY, JSON.stringify(s.r)); } catch (e) {}
      if (s.ask) setTimeout(() => root.ZikirNative.askReview(), 2500);
    };
  })();
})(typeof window !== 'undefined' ? window : globalThis);
