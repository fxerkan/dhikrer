// Zikirci watch core for Huawei lite wearables (ES5: the lite JS engine is small).
// Same rules as android/wear/.../core/Engine.kt and ios/App/DhikrerWatch/Core.swift;
// protocol in docs/watch.md. Keep the three in step.

function copy(o) { var r = {}; for (var k in o) if (o.hasOwnProperty(k)) r[k] = o[k]; return r; }

function defaults(lang) {
  return {
    activeId: '100', lang: lang || 'tr', accent: '', theme: 'nocturne', rev: 0,
    milestones: [33, 66, 99, 100, 999, 1000],
    zikirs: [
      { id: '100', name: ({ tr: 'Zikir', en: 'Dhikr', ar: '\u0630\u0643\u0631', id: 'Zikir', hi: '\u091c\u093c\u093f\u0915\u094d\u0930', zh: '\u8d5e\u5ff5' })[lang] || 'Dhikr', target: 99, count: 0, pinned: true, today: 0, week: 0 },
      { id: '1', name: 'S\u00fcbhanallah', target: 33, count: 0, today: 0, week: 0 },
      { id: '2', name: 'Elhamd\u00fclillah', target: 33, count: 0, today: 0, week: 0 },
      { id: '3', name: 'Allahu Ekber', target: 0, count: 0, today: 0, week: 0 },
      { id: '4', name: 'La ilahe illallah', target: 100, count: 0, today: 0, week: 0 },
      { id: '5', name: 'Esta\u011ffirullah', target: 2000, count: 0, today: 0, week: 0 }
    ]
  };
}

function find(s, id) { for (var i = 0; i < s.zikirs.length; i++) if (String(s.zikirs[i].id) === String(id)) return i; return -1; }

function active(s) { var i = find(s, s.activeId); return i >= 0 ? s.zikirs[i] : (s.zikirs[0] || null); }

function apply(s, op) {
  var r = copy(s); r.zikirs = s.zikirs.slice();
  var i = find(r, op.zikirId), z = i >= 0 ? copy(r.zikirs[i]) : null;
  switch (op.kind) {
    case 'add':
      if (!z) break;
      if (op.to !== undefined) { // the counter's value itself, not the difference
        z.count = Math.max(0, op.to | 0);
        if (op.n > 0) { z.today = (z.today || 0) + op.n; z.week = (z.week || 0) + op.n; }
      } else if (op.n > 0) {
        var k = z.target > 0 ? Math.min(op.n, Math.max(0, z.target - z.count)) : op.n;
        z.count += k; z.today = (z.today || 0) + k; z.week = (z.week || 0) + k;
      } else if (op.n < 0) z.count = Math.max(0, z.count + op.n);
      r.zikirs[i] = z; break;
    case 'reset': if (z) { z.count = 0; r.zikirs[i] = z; } break;
    case 'setTarget': if (z) { z.target = Math.max(0, op.target | 0); r.zikirs[i] = z; } break;
    case 'select': if (z) r.activeId = z.id; break;
    case 'create':
      if (!z && op.name) {
        r.zikirs.push({ id: op.zikirId, name: String(op.name).slice(0, 60), target: Math.max(0, op.target | 0), count: 0, today: 0, week: 0 });
        r.activeId = op.zikirId;
      }
      break;
  }
  return r;
}

function view(base, ops) {
  var list = ops.slice().sort(function (a, b) { return a.t - b.t; });
  var s = base;
  for (var i = 0; i < list.length; i++) s = apply(s, list[i]);
  return s;
}

function milestone(c, enabled) {
  if (c <= 0) return 0;
  var m = c % 1000 === 0 ? 1000 : c % 1000 === 999 ? 999 : c % 100 === 0 ? 100 :
    c % 100 === 33 ? 33 : c % 100 === 66 ? 66 : c % 100 === 99 ? 99 : 0;
  return m && enabled.indexOf(m) >= 0 ? m : 0;
}

/** 'none' | 'tap' | 'milestone' | 'target' | 'atTarget' */
function feedback(before, after, enabled) {
  if (!before || !after) return 'none';
  if (after.count === before.count) return before.target > 0 && before.count >= before.target ? 'atTarget' : 'none';
  if (after.target > 0 && after.count >= after.target && before.count < after.target) return 'target';
  if (after.count > before.count && milestone(after.count, enabled)) return 'milestone';
  return 'tap';
}

var seq = 0;
function newId(now) { seq = (seq + 1) % 100000; return 'h' + now.toString(36) + '-' + seq.toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36); }

/** Queue with tap coalescing: quick taps stay in an unsent draft; seal() freezes it. */
function Queue(sealed) { this.sealed = sealed || []; this.draft = null; }
Queue.prototype.all = function () { return this.draft ? this.sealed.concat([this.draft]) : this.sealed.slice(); };
/** n = taps made, to = the value the counter shows after them, at = time of the last tap. */
Queue.prototype.add = function (zikirId, n, now, to) {
  var d = this.draft;
  if (d && d.kind === 'add' && String(d.zikirId) === String(zikirId) && (d.n > 0) === (n > 0)) { d.n += n; if (to !== undefined) { d.to = to; d.at = now; } return; }
  this.seal();
  this.draft = { id: newId(now), t: now, kind: 'add', zikirId: String(zikirId), n: n };
  if (to !== undefined) { this.draft.to = to; this.draft.at = now; }
};
Queue.prototype.push = function (kind, zikirId, now, target, name) {
  this.seal();
  var op = { id: newId(now), t: now, kind: kind, zikirId: String(zikirId) };
  if (kind === 'setTarget' || kind === 'create') op.target = target | 0;
  if (kind === 'create') op.name = name;
  this.sealed.push(op);
};
Queue.prototype.seal = function () {
  var d = this.draft; if (!d) return false;
  this.draft = null;
  if (d.n !== 0) { this.sealed.push(d); return true; }
  return false;
};
Queue.prototype.ack = function (ids) {
  if (!ids || !ids.length) return;
  var set = {}; for (var i = 0; i < ids.length; i++) set[ids[i]] = 1;
  this.sealed = this.sealed.filter(function (o) { return !set[o.id]; });
};

/** Read the phone's state message into a snapshot (milestones arrive as {"33":true,...}). */
function fromPhone(msg) {
  var sn = msg.snapshot || {}, ms = [];
  if (sn.milestones) { for (var k in sn.milestones) if (sn.milestones[k]) ms.push(parseInt(k, 10)); } else ms = defaults().milestones;
  return {
    activeId: sn.activeId == null ? null : String(sn.activeId), lang: sn.lang || 'tr', accent: sn.accent || '', theme: sn.theme || 'nocturne', rev: msg.rev || 0,
    milestones: ms,
    zikirs: (sn.zikirs || []).map(function (z) {
      return { id: String(z.id), name: z.name || '', target: z.target | 0, count: z.count | 0, pinned: !!z.pinned, today: z.today | 0, week: z.week | 0 };
    })
  };
}

export default {
  defaults: defaults, active: active, apply: apply, view: view, milestone: milestone, feedback: feedback,
  Queue: Queue, fromPhone: fromPhone
};
