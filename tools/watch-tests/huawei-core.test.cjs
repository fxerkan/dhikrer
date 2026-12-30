// Huawei lite-wearable core (huawei/watch/.../common/core.js) against the shared watch rules.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const src = fs.readFileSync(path.join(__dirname, '../../huawei/watch/entry/src/main/js/MainAbility/common/core.js'), 'utf8')
  .replace(/^export default \{/m, 'module.exports = {');
const m = { exports: {} };
new Function('module', 'exports', src)(m, m.exports);
const c = m.exports;

test('taps coalesce into one draft op and clamp at the target', () => {
  const q = new c.Queue([]);
  q.add('1', 1, 1); q.add('1', 1, 2);
  assert.equal(q.all().length, 1);
  q.seal(); q.push('setTarget', '1', 3, 3); q.add('1', 5, 4);
  assert.equal(c.view(c.defaults('tr'), q.all()).zikirs[1].count, 3);
});

test('create selects the new zikir; ack drops sent ops', () => {
  const q = new c.Queue([]);
  q.push('create', '999', 5, 10, 'Yeni');
  assert.equal(c.view(c.defaults('tr'), q.all()).activeId, '999');
  q.ack([q.sealed[0].id]);
  assert.equal(q.sealed.length, 0);
});

test('feedback and phone snapshot parsing', () => {
  assert.equal(c.feedback({ count: 32, target: 99 }, { count: 33, target: 99 }, [33]), 'milestone');
  assert.equal(c.feedback({ count: 98, target: 99 }, { count: 99, target: 99 }, [33, 99]), 'target');
  const f = c.fromPhone({ rev: 5, snapshot: { activeId: 4, milestones: { 33: true, 99: false }, zikirs: [{ id: 4, name: 'x', target: 100, count: 7 }] } });
  assert.equal(f.activeId, '4'); assert.deepEqual(f.milestones, [33]); assert.equal(f.zikirs[0].id, '4');
});

// ---- 1 KB messages (common/packet.js on the watch, WatchPacket.kt on the phone)
const pm = { exports: {} };
new Function('module', 'exports', fs.readFileSync(path.join(__dirname, '../../huawei/watch/entry/src/main/js/MainAbility/common/packet.js'), 'utf8')
  .replace(/^export default \{/m, 'module.exports = {'))(pm, pm.exports);
const packet = pm.exports;

test('a long offline queue is sent in messages under 1 KB, oldest ops first', () => {
  const q = new c.Queue([]);
  for (let i = 0; i < 200; i++) q.push('select', String(1734500000000 + i), 1798534745961 + i);
  const sent = [];
  while (q.sealed.length) {
    const b = packet.batch(q.sealed);
    assert.ok(Buffer.byteLength(JSON.stringify({ type: 'ops', ops: b })) <= 1000);
    b.forEach(o => sent.push(o.id)); q.ack(b.map(o => o.id));
  }
  assert.equal(new Set(sent).size, 200);
  assert.equal(packet.batch([]).length, 0);
});

test('state pieces are joined in any order; a newer state replaces a half one', () => {
  const full = JSON.stringify({ type: 'state', rev: 7, snapshot: { zikirs: [{ id: 1, name: 'Sübhanallah' }] }, acked: [] });
  const p = (k, i, n, d) => ({ type: 'part', k, i, n, d });
  assert.equal(packet.join(p(6, 0, 2, '{"old"')), null);
  assert.equal(packet.join(p(7, 1, 2, full.slice(30))), null);
  assert.equal(packet.join(p(7, 1, 2, full.slice(30))), null);
  assert.deepEqual(packet.join(p(7, 0, 2, full.slice(0, 30))), JSON.parse(full));
  assert.deepEqual(packet.join({ type: 'state', rev: 8 }), { type: 'state', rev: 8 });
  assert.equal(packet.join(null), null);
});

test('the watch keeps showing its own value over a newer phone snapshot until the phone answers', () => {
  const q = new c.Queue([]);
  q.add('1', 1, 1, 8); q.add('1', 1, 2, 9); q.seal();
  assert.deepEqual([q.sealed[0].n, q.sealed[0].to, q.sealed[0].at], [2, 9, 2]);
  const b = c.defaults('tr'); b.zikirs[1].count = 20;
  assert.equal(c.view(b, q.all()).zikirs[1].count, 9);
  q.ack([q.sealed[0].id]);
  assert.equal(c.view(b, q.all()).zikirs[1].count, 20);
});
