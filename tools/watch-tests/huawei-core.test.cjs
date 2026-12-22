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
