// Synthetic-signal tests for the on-device matcher. Real speech is tested on device;
// here "words" are sequences of formant-like voiced syllables, so the matcher must
// find a pattern across tempo and loudness changes and reject a different pattern.
const test = require('node:test');
const assert = require('node:assert');
const D = require('../../android/app/src/main/assets/app/voice/dsp.js');
const SR = 16000;
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

// one syllable: glottal pulse train (f0) through two resonances (f1, f2)
function syllable(f0, f1, f2, ms, gain) {
  const n = Math.round(SR * ms / 1000), out = new Float32Array(n);
  const r1 = res(f1, 90), r2 = res(f2, 120);
  let y1a = 0, y1b = 0, y2a = 0, y2b = 0, ph = 0;
  for (let i = 0; i < n; i++) {
    ph += f0 / SR; const x = ph >= 1 ? (ph -= 1, 1) : 0;
    const a = r1.b * x - r1.a1 * y1a - r1.a2 * y1b; y1b = y1a; y1a = a;
    const b = r2.b * x - r2.a1 * y2a - r2.a2 * y2b; y2b = y2a; y2a = b;
    const env = Math.sin(Math.PI * i / n);
    out[i] = (a + 0.6 * b) * env * gain;
  }
  return out;
}
function res(f, bw) { const r = Math.exp(-Math.PI * bw / SR), th = 2 * Math.PI * f / SR; return { a1: -2 * r * Math.cos(th), a2: r * r, b: 1 - r }; }
function word(sylls, tempo, gain) {
  const parts = sylls.map(([f1, f2, ms]) => syllable(120 + rnd() * 10, f1, f2, ms * tempo, gain));
  return cat(parts);
}
function cat(parts) { const n = parts.reduce((a, p) => a + p.length, 0), o = new Float32Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; }
function silence(ms) { const o = new Float32Array(Math.round(SR * ms / 1000)); for (let i = 0; i < o.length; i++) o[i] = (rnd() - 0.5) * 0.002; return o; }
function norm(x) { let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); for (let i = 0; i < x.length; i++) x[i] = x[i] / m * 0.3; return x; }

const A = [[700, 1200, 140], [300, 2300, 120], [650, 1100, 160], [400, 900, 200]];   // "sub-ha-nal-lah"
const B = [[500, 1500, 130], [750, 1250, 130], [300, 2200, 140], [350, 800, 220]];   // a different dhikr
const say = (w, t, g) => norm(word(w, t, g));

test('keyword spotter counts own samples and ignores another dhikr', () => {
  const samples = [say(A, 1, 1), say(A, 0.92, 0.8), say(A, 1.08, 1.2)].map(D.mfcc);
  const other = [say(B, 1, 1), say(B, 1.05, 1)].map(D.mfcc);
  let n = 0;
  const ks = new D.KeywordSpotter({ templates: samples, others: [other], sensitivity: 0.5, onCount: k => { n += k; } });
  const stream = cat([silence(400), say(A, 0.95, 1), silence(500), say(A, 1.1, 0.7), silence(450),
    say(B, 1, 1), silence(500), say(A, 1.0, 1.3), silence(600)]);
  for (let i = 0; i < stream.length; i += 2048) ks.push(stream.subarray(i, i + 2048));
  ks.seg.flush();
  assert.equal(n, 3);
});

test('back-to-back repetitions without a pause are counted separately', () => {
  const samples = [say(A, 1, 1), say(A, 0.95, 1), say(A, 1.05, 1)].map(D.mfcc);
  let n = 0;
  const ks = new D.KeywordSpotter({ templates: samples, sensitivity: 0.5, onCount: k => { n += k; } });
  const stream = cat([silence(300), say(A, 1, 1), say(A, 0.97, 1), say(A, 1.03, 1), silence(500)]);
  for (let i = 0; i < stream.length; i += 4096) ks.push(stream.subarray(i, i + 4096));
  ks.seg.flush();
  assert.equal(n, 3);
});

test('fast chanting (~60% of the recorded tempo) is still counted', () => {
  const samples = [say(A, 1, 1), say(A, 0.95, 1), say(A, 1.05, 1)].map(D.mfcc);
  let n = 0;
  const ks = new D.KeywordSpotter({ templates: samples, sensitivity: 0.5, onCount: k => { n += k; } });
  const reps = []; for (let i = 0; i < 6; i++) reps.push(say(A, 0.6 + (i % 2) * 0.05, 1));
  const stream = cat([silence(300), ...reps, silence(500)]);
  for (let i = 0; i < stream.length; i += 4096) ks.push(stream.subarray(i, i + 4096));
  ks.seg.flush();
  assert.equal(n, 6);
});

test('a long unbroken recitation is cut into overlapping windows without losing or doubling', () => {
  const samples = [say(A, 1, 1), say(A, 0.95, 1), say(A, 1.05, 1)].map(D.mfcc);
  let n = 0;
  const ks = new D.KeywordSpotter({ templates: samples, sensitivity: 0.5, onCount: k => { n += k; } });
  const reps = []; for (let i = 0; i < 20; i++) reps.push(say(A, 0.9 + (i % 3) * 0.05, 1));
  const stream = cat([silence(300), ...reps, silence(500)]);
  for (let i = 0; i < stream.length; i += 4096) ks.push(stream.subarray(i, i + 4096));
  ks.seg.flush();
  assert.ok(Math.abs(n - 20) <= 1, 'counted ' + n + ' of 20');
});

test('speech that is not the dhikr reports a miss, not a count', () => {
  const samples = [say(A, 1, 1), say(A, 0.95, 1), say(A, 1.05, 1)].map(D.mfcc);
  let n = 0, miss = 0;
  const ks = new D.KeywordSpotter({ templates: samples, sensitivity: 0.5, onCount: k => { n += k; }, onMiss: () => { miss++; } });
  const stream = cat([silence(300), say(B, 1, 1), silence(600)]);
  for (let i = 0; i < stream.length; i += 4096) ks.push(stream.subarray(i, i + 4096));
  ks.seg.flush();
  assert.equal(n, 0); assert.equal(miss, 1);
});

function burst(ms, color) { // decaying noise; color 'hi' = finger-snap-like (high-passed)
  const n = Math.round(SR * ms / 1000), o = new Float32Array(n); let prev = 0;
  for (let i = 0; i < n; i++) { const w = rnd() * 2 - 1; const v = color === 'hi' ? w - prev : w; prev = w; o[i] = v * Math.exp(-i / (n / 5)) * 0.8; }
  return o;
}
test('sound events: clap pattern and snap', () => {
  const got = [];
  const se = new D.SoundEvents({ onEvent: (k, n) => got.push(k + 'x' + n) });
  const s = cat([silence(500), burst(90), silence(250), burst(90), silence(1200), burst(40, 'hi'), silence(1200)]);
  for (let i = 0; i < s.length; i += 1024) se.push(s.subarray(i, i + 1024));
  assert.deepEqual(got, ['clapx2', 'snapx1']);
});

test('sound events: user examples override rules', () => {
  const ex = { knockknock: [D.SoundEvents.example(burst(60, 'hi'))], clap: [D.SoundEvents.example(burst(90))] };
  const got = [];
  const se = new D.SoundEvents({ examples: ex, onEvent: (k, n) => got.push(k + 'x' + n) });
  const s = cat([silence(500), burst(60, 'hi'), silence(1200), burst(90), silence(1200)]);
  for (let i = 0; i < s.length; i += 1024) se.push(s.subarray(i, i + 1024));
  assert.deepEqual(got, ['knockknockx1', 'clapx1']);
});

test('another word in the same voice is not counted when only one dhikr has recordings', () => {
  const samples = [say(A, 1, 1), say(A, 0.95, 1), say(A, 1.05, 1)].map(D.mfcc);
  const C2 = [[600, 1700, 160], [420, 2100, 180]];                     // a short two-syllable word ("selam")
  let n = 0;
  const ks = new D.KeywordSpotter({ templates: samples, sensitivity: 0.5, onCount: k => { n += k; } });
  const stream = cat([silence(300), say(B, 1, 1), silence(500), say(C2, 1, 1), silence(500), say(B, 0.8, 1.2), silence(600)]);
  for (let i = 0; i < stream.length; i += 4096) ks.push(stream.subarray(i, i + 4096));
  ks.seg.flush();
  assert.equal(n, 0);
});

test('silence and room noise are never counted', () => {
  const samples = [say(A, 1, 1), say(A, 0.95, 1), say(A, 1.05, 1)].map(D.mfcc);
  let n = 0;
  const ks = new D.KeywordSpotter({ templates: samples, sensitivity: 0.5, onCount: k => { n += k; } });
  const noise = new Float32Array(SR * 6); for (let i = 0; i < noise.length; i++) noise[i] = (rnd() - 0.5) * 0.02;
  for (let i = 0; i < noise.length; i += 4096) ks.push(noise.subarray(i, i + 4096));
  ks.seg.flush();
  assert.equal(n, 0);
});

test('finger snaps and key clicks are not voice: never counted', () => {
  const samples = [say(A, 1, 1), say(A, 0.95, 1), say(A, 1.05, 1)].map(D.mfcc);
  let n = 0, miss = 0;
  const ks = new D.KeywordSpotter({ templates: samples, sensitivity: 0.5, onCount: k => { n += k; }, onMiss: () => { miss++; } });
  const parts = [silence(300)];
  for (let i = 0; i < 8; i++) { parts.push(burst(60, i % 2 ? 'hi' : 'lo')); parts.push(silence(i % 3 ? 120 : 400)); }
  const stream = cat(parts.concat([silence(600)]));
  for (let i = 0; i < stream.length; i += 4096) ks.push(stream.subarray(i, i + 4096));
  ks.seg.flush();
  assert.equal(n, 0); assert.equal(miss, 0);
});
