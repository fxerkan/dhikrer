// When the app asks Google Play for its rating sheet (assets/app/review.js).
const { test } = require('node:test');
const assert = require('node:assert');
const { step } = require('../../android/app/src/main/assets/app/review.js');
const DAY = 864e5, T = 20000 * DAY + 5e6;
const run = days => { let r = {}; const asked = []; for (const d of days) { const s = step(r, T + d * DAY); r = s.r; if (s.ask) asked.push(d); } return asked; };

test('asks only after 3 different days and 3 finished targets', () => {
  assert.deepEqual(run([0, 0, 0, 0, 0]), []);
  assert.deepEqual(run([0, 1]), []);
  assert.deepEqual(run([0, 1, 4, 5, 6]), [4]);
});
test('then stays quiet for 120 days', () => assert.deepEqual(run([0, 1, 2, 60, 122, 123, 124]), [2, 123]));
