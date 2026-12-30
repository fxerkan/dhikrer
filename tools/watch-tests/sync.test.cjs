// node --test tools/watch-tests/sync.test.cjs
const test = require('node:test');
const assert = require('node:assert');
const sync = require('../../android/app/src/main/assets/app/sync.js');

const base = () => ({
  activeId: 100, lang: 'tr', theme: 'kehribar', haptic: true, milestones: { 33: true },
  zikirs: [{ id: 100, name: 'Sübhanallah', target: 33, count: 30 }, { id: 1, name: 'Elhamdülillah', target: 0, count: 5 }],
  logs: []
});

test('add clamps at the target and logs each tap with the watch time', () => {
  const r = sync.applyTo(base(), [{ id: 'w1', t: 1000, kind: 'add', zikirId: 100, n: 10 }]);
  assert.equal(r.state.zikirs[0].count, 33);
  assert.equal(r.state.logs.length, 3);
  assert.deepEqual(r.state.logs[0], [1000, 100]);
  assert.deepEqual(r.ids, ['w1']);
});

test('the same op is applied once but acknowledged again', () => {
  const s = base();
  const op = { id: 'w2', t: 2000, kind: 'add', zikirId: 1, n: 4 };
  const r1 = sync.applyTo(s, [op]);
  const r2 = sync.applyTo(r1.state, [op]);
  assert.equal(r2.state.zikirs[1].count, 9);
  assert.deepEqual(r2.ids, ['w2']);
});

test('negative add, reset, target, select and create', () => {
  const r = sync.applyTo(base(), [
    { id: 'w3', t: 3, kind: 'add', zikirId: 1, n: -2 },
    { id: 'w4', t: 4, kind: 'setTarget', zikirId: 1, target: 99 },
    { id: 'w5', t: 5, kind: 'reset', zikirId: 100 },
    { id: 'w6', t: 6, kind: 'select', zikirId: 1 },
    { id: 'w7', t: 7, kind: 'create', zikirId: '1734500000000', name: 'Estağfirullah', target: 100 }
  ]);
  const z = r.state.zikirs;
  assert.equal(z[1].count, 3); assert.equal(z[1].target, 99); assert.equal(z[0].count, 0);
  assert.equal(z[2].name, 'Estağfirullah'); assert.equal(z[2].id, 1734500000000);
  assert.equal(r.state.activeId, 1734500000000);
});

test('ops are applied in watch-time order and unknown zikirs are ignored', () => {
  const r = sync.applyTo(base(), [
    { id: 'w9', t: 9, kind: 'add', zikirId: 1, n: 1 },
    { id: 'w8', t: 8, kind: 'reset', zikirId: 1 },
    { id: 'w10', t: 10, kind: 'add', zikirId: 999, n: 5 }
  ]);
  assert.equal(r.state.zikirs[1].count, 1);
  assert.equal(r.ids.length, 3);
});

test('snapshot reports today and this week from the tap log', () => {
  const now = new Date(2026, 11, 18, 12).getTime();
  const s = base();
  s.logs = [[now - 1000, 100], [now - 2000, 100], [now - 3 * 86400000, 100], [now - 20 * 86400000, 100], [now, 1]];
  const snap = sync.snapshot(s, now);
  const a = snap.zikirs.find(z => z.id === 100);
  assert.equal(a.today, 2); assert.equal(a.week, 3);
  assert.equal(snap.dark, true); assert.equal(snap.activeId, 100);
  assert.equal(snap.zikirs.find(z => z.id === 1).today, 1);
});

test('an add with `to` sets the counter to the watch value; a later tap on the phone wins; all taps are logged', () => {
  const s = base(); s.zikirs[1].lastUsed = 5000;
  const late = sync.applyTo(s, [{ id: 'to1', t: 5500, at: 6000, kind: 'add', zikirId: 1, n: 3, to: 12 }]);
  assert.equal(late.state.zikirs[1].count, 12); assert.equal(late.state.logs.length, 3);
  const early = sync.applyTo(late.state, [{ id: 'to2', t: 5600, at: 5900, kind: 'add', zikirId: 1, n: 2, to: 7 }]);
  assert.equal(early.state.zikirs[1].count, 12); assert.equal(early.state.logs.length, 5);
});
