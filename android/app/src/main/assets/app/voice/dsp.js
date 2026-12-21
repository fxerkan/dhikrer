/* Zikirci voice — on-device audio analysis. No network, no models to download.
 *
 *  - mfcc(pcm16k)            -> frames of 13 coefficients (CMN-normalised)
 *  - dtw / subsequence DTW   -> how well a spoken stretch matches a recorded sample
 *  - KeywordSpotter          -> counts repetitions of the user's own recorded dhikr
 *                               samples in a live stream (speaker/language agnostic)
 *  - SoundEvents             -> finds short impulsive sounds (clap, finger snap,
 *                               tap on the table) and classifies them, built-in
 *                               rules first, then the user's own recorded examples.
 * Browser script (window.ZKV.dsp) + CommonJS for node tests. */
(function (root) {
  'use strict';
  const ZKV = root.ZKV || (root.ZKV = {});
  const SR = 16000, FRAME = 400, HOP = 160, NFFT = 512, NMEL = 26, NCEP = 13;

  // ------------------------------------------------------------ resampling
  function resample(input, fromRate, toRate) {
    toRate = toRate || SR;
    if (fromRate === toRate) return Float32Array.from(input);
    const ratio = fromRate / toRate;
    // crude anti-alias: moving average over the decimation span
    const span = Math.max(1, Math.round(ratio));
    let smooth = input;
    if (span > 1) {
      smooth = new Float32Array(input.length);
      let acc = 0;
      for (let i = 0; i < input.length; i++) {
        acc += input[i];
        if (i >= span) acc -= input[i - span];
        smooth[i] = acc / Math.min(i + 1, span);
      }
    }
    const n = Math.floor(input.length / ratio);
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = i * ratio, i0 = Math.floor(x), f = x - i0;
      const a = smooth[i0] || 0, b = smooth[i0 + 1] !== undefined ? smooth[i0 + 1] : a;
      out[i] = a + (b - a) * f;
    }
    return out;
  }

  // ------------------------------------------------------------ FFT (radix-2)
  const twiddle = {};
  function fftMag(frame) { // frame.length === NFFT ; returns power spectrum [NFFT/2+1]
    const n = frame.length, re = Float32Array.from(frame), im = new Float32Array(n);
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; }
    }
    const tw = twiddle[n] || (twiddle[n] = (() => {
      const c = new Float32Array(n / 2), s = new Float32Array(n / 2);
      for (let k = 0; k < n / 2; k++) { c[k] = Math.cos(-2 * Math.PI * k / n); s[k] = Math.sin(-2 * Math.PI * k / n); }
      return { c, s };
    })());
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, step = n / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < half; k++) {
          const wr = tw.c[k * step], wi = tw.s[k * step];
          const a = i + k, b = a + half;
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        }
      }
    }
    const out = new Float32Array(n / 2 + 1);
    for (let k = 0; k <= n / 2; k++) out[k] = re[k] * re[k] + im[k] * im[k];
    return out;
  }

  // ------------------------------------------------------------ mel / MFCC
  const hz2mel = f => 2595 * Math.log10(1 + f / 700), mel2hz = m => 700 * (Math.pow(10, m / 2595) - 1);
  let MELFB = null, DCT = null, HAMM = null;
  function setup() {
    if (MELFB) return;
    HAMM = new Float32Array(FRAME);
    for (let i = 0; i < FRAME; i++) HAMM[i] = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (FRAME - 1));
    const lo = hz2mel(60), hi = hz2mel(7600), pts = [];
    for (let i = 0; i < NMEL + 2; i++) pts.push(Math.floor((NFFT + 1) * mel2hz(lo + (hi - lo) * i / (NMEL + 1)) / SR));
    MELFB = [];
    for (let m = 1; m <= NMEL; m++) {
      const f = new Float32Array(NFFT / 2 + 1);
      for (let k = pts[m - 1]; k < pts[m]; k++) f[k] = (k - pts[m - 1]) / Math.max(1, pts[m] - pts[m - 1]);
      for (let k = pts[m]; k < pts[m + 1]; k++) f[k] = (pts[m + 1] - k) / Math.max(1, pts[m + 1] - pts[m]);
      MELFB.push(f);
    }
    DCT = [];
    for (let c = 0; c < NCEP; c++) {
      const row = new Float32Array(NMEL);
      for (let m = 0; m < NMEL; m++) row[m] = Math.cos(Math.PI * c * (m + 0.5) / NMEL);
      DCT.push(row);
    }
  }
  function logMel(frame) {
    setup();
    const buf = new Float32Array(NFFT);
    for (let i = 0; i < FRAME; i++) buf[i] = (frame[i] - (i ? 0.97 * frame[i - 1] : 0)) * HAMM[i];
    const p = fftMag(buf), out = new Float32Array(NMEL);
    for (let m = 0; m < NMEL; m++) { let s = 0; const f = MELFB[m]; for (let k = 0; k < f.length; k++) s += f[k] * p[k]; out[m] = Math.log(s + 1e-10); }
    return out;
  }
  function frameRms(pcm, start) { let s = 0; for (let i = 0; i < FRAME; i++) { const v = pcm[start + i] || 0; s += v * v; } return Math.sqrt(s / FRAME); }

  // MFCC frames (c1..c12 + log-energy), mean-normalised over the utterance.
  function mfcc(pcm) {
    setup();
    const frames = [];
    for (let st = 0; st + FRAME <= pcm.length; st += HOP) {
      const lm = logMel(pcm.subarray ? pcm.subarray(st, st + FRAME) : pcm.slice(st, st + FRAME));
      const v = new Float32Array(NCEP);
      for (let c = 1; c < NCEP; c++) { let s = 0; const r = DCT[c]; for (let m = 0; m < NMEL; m++) s += r[m] * lm[m]; v[c - 1] = s; }
      v[NCEP - 1] = Math.log(frameRms(pcm, st) + 1e-6);
      frames.push(v);
    }
    if (!frames.length) return frames;
    // Mean over voiced frames only: a segment's leading/trailing silence must not
    // shift the normalisation, or the same word reads differently in a stream.
    let maxE = -Infinity; for (const f of frames) maxE = Math.max(maxE, f[NCEP - 1]);
    const voiced = frames.filter(f => f[NCEP - 1] > maxE - 3.5);
    const mean = new Float32Array(NCEP);
    for (const f of voiced) for (let c = 0; c < NCEP; c++) mean[c] += f[c] / voiced.length;
    for (const f of frames) for (let c = 0; c < NCEP; c++) f[c] -= mean[c];
    // keep log-energy relative to the peak, and down-weight it next to the cepstra
    for (const f of frames) f[NCEP - 1] = Math.max(-4, f[NCEP - 1] + mean[NCEP - 1] - maxE) * 0.5;
    return frames;
  }

  // ------------------------------------------------------------ DTW
  function dist(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); }
  // classic DTW, Sakoe-Chiba band, normalised by (n+m)
  function dtw(A, B) {
    const n = A.length, m = B.length;
    if (!n || !m) return Infinity;
    const band = Math.max(Math.abs(n - m) + 2, Math.ceil(Math.max(n, m) * 0.3));
    let prev = new Float64Array(m + 1).fill(Infinity), cur = new Float64Array(m + 1);
    prev[0] = 0;
    for (let i = 1; i <= n; i++) {
      cur.fill(Infinity);
      const jc = Math.round(i * m / n);
      for (let j = Math.max(1, jc - band); j <= Math.min(m, jc + band); j++) {
        cur[j] = dist(A[i - 1], B[j - 1]) + Math.min(prev[j], cur[j - 1], prev[j - 1]);
      }
      [prev, cur] = [cur, prev];
    }
    return prev[m] / (n + m);
  }
  // Subsequence DTW: where in the (longer) stream S does template Q occur?
  // Returns per-end-frame {cost,start}; cost normalised by path length.
  function subDtw(Q, S) {
    const n = Q.length, m = S.length;
    const D = new Float64Array(m), Ls = new Int32Array(m), St = new Int32Array(m);
    let pD = new Float64Array(m), pL = new Int32Array(m), pS = new Int32Array(m);
    for (let j = 0; j < m; j++) { pD[j] = dist(Q[0], S[j]); pL[j] = 1; pS[j] = j; }
    for (let i = 1; i < n; i++) {
      for (let j = 0; j < m; j++) {
        const d = dist(Q[i], S[j]);
        let best = pD[j], bl = pL[j], bs = pS[j];                                   // vertical
        if (j > 0 && pD[j - 1] < best) { best = pD[j - 1]; bl = pL[j - 1]; bs = pS[j - 1]; } // diagonal
        if (j > 0 && D[j - 1] < best) { best = D[j - 1]; bl = Ls[j - 1]; bs = St[j - 1]; }  // horizontal
        D[j] = d + best; Ls[j] = bl + 1; St[j] = bs;
      }
      pD.set(D); pL.set(Ls); pS.set(St);
    }
    const res = [];
    for (let j = 0; j < m; j++) res.push({ end: j, start: pS[j], cost: pD[j] / (pL[j] + n) });
    return res;
  }
  // Count non-overlapping occurrences of any template in stream frames.
  function countMatches(templates, S, threshold) {
    if (!S.length) return { count: 0, hits: [] };
    const cand = [];
    for (const Q of templates) {
      if (!Q.length) continue;
      for (const r of subDtw(Q, S)) {
        const len = r.end - r.start + 1;
        if (len < Q.length * 0.5 || len > Q.length * 1.8) continue;   // fast chanting: down to half the recorded length
        if (r.cost <= threshold) cand.push(r);
      }
    }
    cand.sort((a, b) => a.cost - b.cost);
    const taken = [];
    for (const c of cand) {
      if (taken.every(t => c.end < t.start || c.start > t.end)) taken.push(c);
    }
    taken.sort((a, b) => a.start - b.start);
    return { count: taken.length, hits: taken };
  }

  // Threshold from the user's own samples. Genuine: how far their repetitions are from each
  // other. Impostor: the same recordings with their halves swapped (same voice, same sounds,
  // other order — like another word). The line sits between the two and adapts to the voice:
  // where the user's words sound alike it gets strict, so "Elhamdülillah" or "Selam" are
  // refused even when only one dhikr has recordings.
  // Measured on the SAME scale the live stream is judged on (subsequence DTW cost, what
  // countMatches compares to the threshold). A full-DTW scale read ~1.7x higher on a real
  // phone and let every other sentence through.
  function bestSub(Q, S) {
    let best = Infinity;
    for (const r of subDtw(Q, S)) { const len = r.end - r.start + 1; if (len >= Q.length * 0.5 && len <= Q.length * 1.8 && r.cost < best) best = r.cost; }
    return best;
  }
  const swapHalves = t => { const h = Math.floor(t.length / 2); return t.slice(h).concat(t.slice(0, h)); };
  const median = a => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[Math.floor((b.length - 1) / 2)] : NaN; };
  // Leave-one-out, like the live stream: each recording is scored by its BEST match among the
  // others (live speech is scored by its best template too). Medians, so one odd recording can't
  // loosen the line. Two numbers per recording: cost against the other recordings (genuine) and
  // against their halves-swapped versions (impostor cohort: same voice, other "word").
  function calibrate(templates, sensitivity) {
    sensitivity = sensitivity == null ? 0.5 : sensitivity; // 0 strict .. 1 loose
    const G = [], I = [], R = [];
    for (let i = 0; i < templates.length; i++) {
      let g = Infinity, im = Infinity;
      for (let j = 0; j < templates.length; j++) if (j !== i) {
        g = Math.min(g, bestSub(templates[i], templates[j]));
        im = Math.min(im, bestSub(templates[i], swapHalves(templates[j])));
      }
      if (Number.isFinite(g)) { G.push(g); if (Number.isFinite(im)) { I.push(im); R.push(g / im); } }
    }
    const g = G.length ? median(G) : 9, imp = I.length ? median(I) : g * 1.5, r = R.length ? median(R) : 0.7;
    // coarse gate halfway to the impostor; the cohort ratio below does the fine separation
    const thr = g + (imp - g) * (0.45 + 0.2 * sensitivity);
    const ratio = Math.min(0.95, r + 0.1 + 0.08 * sensitivity);
    calibrate.last = { genuine: +g.toFixed(2), imp: +imp.toFixed(2), ratio: +r.toFixed(2), thr: +thr.toFixed(2), maxRatio: +ratio.toFixed(2), all: G.map(x => +x.toFixed(2)) };
    calibrate.lastRatio = ratio;
    return thr;
  }

  // ------------------------------------------------------------ VAD + spotter
  // Streams 16 kHz PCM in; emits speech segments (Float32Array) once a pause ends them.
  class Segmenter {
    constructor(opts) {
      opts = opts || {};
      this.hangMs = opts.hangMs || 220; this.minMs = opts.minMs || 220; this.maxMs = opts.maxMs || 9000;
      this.overlapMs = opts.overlapMs || 0;
      this.noise = 0.004; this.buf = []; this.inSpeech = false; this.silent = 0; this.pre = [];
      this.onSegment = opts.onSegment || (() => {});
    }
    push(pcm) {
      for (let st = 0; st + HOP <= pcm.length; st += HOP) {
        const fr = pcm.subarray(st, st + HOP);
        let e = 0; for (let i = 0; i < fr.length; i++) e += fr[i] * fr[i];
        e = Math.sqrt(e / fr.length);
        const speech = e > Math.max(this.noise * 3.2, 0.006);
        if (!speech) this.noise = this.noise * 0.995 + e * 0.005; // track the room's floor
        if (speech) {
          if (!this.inSpeech) { this.inSpeech = true; this.buf = this.pre.slice(); }
          this.silent = 0; this.buf.push(fr.slice());
        } else if (this.inSpeech) {
          this.buf.push(fr.slice()); this.silent += 10;
          if (this.silent >= this.hangMs) this.flush();
        } else {
          this.pre.push(fr.slice()); if (this.pre.length > 12) this.pre.shift();
        }
        if (this.inSpeech && this.buf.length * 10 >= this.maxMs) this.flush(true);
      }
    }
    flush(cut) {
      const ms = this.buf.length * 10;
      if (ms >= this.minMs) {
        const out = new Float32Array(this.buf.length * HOP);
        this.buf.forEach((b, i) => out.set(b, i * HOP));
        this.onSegment(out, this.carried || 0);
      }
      // cut mid-speech: keep the tail so the next window starts before the cut
      const keep = cut ? Math.floor(this.overlapMs / 10) : 0;
      this.carried = keep * 10;
      this.buf = keep ? this.buf.slice(-keep) : []; this.inSpeech = !!keep; this.silent = 0; this.pre = [];
    }
  }

  // Counts repetitions of the active dhikr from the user's recorded samples.
  // others: templates of the user's OTHER dhikrs; a stretch that matches another
  // dhikr better is not counted (so "Elhamdülillah" never bumps "Sübhanallah").
  class KeywordSpotter {
    constructor(opts) {
      this.set(opts || {});
      // windows of at most 4× the longest recording (≥4 s), overlapping by 1.5× of it
      const L = Math.max(60, ...this.templates.map(t => t.length)) * 10;
      this.seg = new Segmenter({ maxMs: Math.max(4000, L * 4), overlapMs: Math.round(L * 1.5), onSegment: (s, carried) => this._onSeg(s, carried) });
    }
    set(opts) {
      this.templates = opts.templates || this.templates || [];
      this.others = opts.others || this.others || [];
      this.threshold = opts.threshold || this.threshold || calibrate(this.templates, opts.sensitivity);
      this.maxRatio = opts.maxRatio || this.maxRatio || calibrate.lastRatio || 0.9;
      this.cohort = this.templates.map(swapHalves);
      this.onCount = opts.onCount || this.onCount || (() => {});
      this.onMiss = opts.onMiss || this.onMiss || (() => {});
      this.onDebug = opts.onDebug || this.onDebug || (() => {});
      this.minLen = Math.min(...this.templates.map(t => t.length).concat([200]));
    }
    // ignore the mic for a moment (our own beep / the app's click after a count)
    mute(ms) { this.muteUntil = Date.now() + ms; }
    push(pcm16k) {
      if (this.muteUntil && Date.now() < this.muteUntil) { this.seg.push(new Float32Array(pcm16k.length)); return; }
      this.seg.push(pcm16k);
    }
    _onSeg(pcm, carriedMs) {
      // speech has voiced frames (energy with a low zero-crossing rate); a finger snap, a
      // key press or a click is a short broadband burst. Too little voice: not a word at all.
      let voiced = 0, peak = 0; const en = [];
      for (let st = 0; st + HOP <= pcm.length; st += HOP) { let e = 0, z = 0; for (let i = st; i < st + HOP; i++) { e += pcm[i] * pcm[i]; if (i > st && (pcm[i] >= 0) !== (pcm[i - 1] >= 0)) z++; } e = Math.sqrt(e / HOP); en.push([e, z / HOP]); if (e > peak) peak = e; }
      for (const [e, z] of en) if (e > peak * 0.2 && z < 0.22) voiced++;
      // 20% of the shortest recording: a softly said dhikr measured 220 ms voiced against 270 ms
      // needed at 30%; snaps / key presses measured 0-110 ms
      const minVoiced = Math.max(12, Math.round(this.minLen * 0.2));
      const dbg = { ms: Math.round(pcm.length / 16), voiced: voiced * 10, need: minVoiced * 10, thr: +this.threshold.toFixed(2) };
      if (voiced < minVoiced) { this.onDebug({ ...dbg, decision: 'not-voice' }); return; }
      const S = mfcc(pcm);
      const r = countMatches(this.templates, S, this.threshold);
      // hits that end inside the carried-over tail were counted by the previous window
      const skip = Math.floor((carriedMs || 0) / 10);
      let hits = r.hits.filter(h => h.end >= skip);
      // second check: the piece must be clearly closer to the user's recordings than to the
      // impostor cohort (another sentence is about as far from both)
      const ratios = hits.map(h => { const piece = S.slice(h.start, h.end + 1); let c = Infinity; for (const t of this.cohort) c = Math.min(c, bestSub(t, piece)); return Number.isFinite(c) ? h.cost / c : 0; });
      hits = hits.filter((h, i) => ratios[i] <= this.maxRatio);
      let n = hits.length;
      if (n && this.others.length) {
        n = hits.filter(h => {
          const piece = S.slice(h.start, h.end + 1);
          return !this.others.some(o => o.some(t => dtw(t, piece) < h.cost * 0.92));
        }).length;
      }
      this.onDebug({ ...dbg, costs: r.hits.map(h => +h.cost.toFixed(2)), ratios: ratios.map(x => +x.toFixed(2)), maxRatio: +this.maxRatio.toFixed(2), counted: n });
      if (n > 0) this.onCount(n);
      // speech long enough to be a word, but nothing matched: tell the user
      else if (!carriedMs && pcm.length >= SR * 0.35) this.onMiss();
    }
  }

  // ------------------------------------------------------------ sound events
  // Short impulsive sounds: sudden energy jump, fast decay (< ~150 ms).
  function spectralFeatures(pcm) {
    const take = Math.min(pcm.length, NFFT);
    const buf = new Float32Array(NFFT);
    for (let i = 0; i < take; i++) buf[i] = pcm[i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (take - 1 || 1)));
    const p = fftMag(buf);
    let tot = 0, cen = 0, geo = 0;
    for (let k = 1; k < p.length; k++) { tot += p[k]; cen += k * p[k]; geo += Math.log(p[k] + 1e-12); }
    const arith = tot / (p.length - 1);
    const flat = Math.exp(geo / (p.length - 1)) / (arith + 1e-12);
    let acc = 0, roll = 0;
    for (let k = 1; k < p.length; k++) { acc += p[k]; if (acc >= 0.85 * tot) { roll = k; break; } }
    let zc = 0; for (let i = 1; i < pcm.length; i++) if ((pcm[i] >= 0) !== (pcm[i - 1] >= 0)) zc++;
    const hz = k => k * SR / NFFT;
    const fr = new Float32Array(FRAME); for (let i = 0; i < FRAME && i < pcm.length; i++) fr[i] = pcm[i];
    const lm = logMel(fr);
    return { centroid: hz(cen / (tot + 1e-12)), rolloff: hz(roll), flatness: flat, zcr: zc / pcm.length, mel: Array.from(lm) };
  }
  // Built-in guess when the user has not recorded examples.
  function ruleClass(f, durMs) {
    if (durMs > 260) return null;
    if (f.centroid > 2600 && f.rolloff > 4200 && durMs < 120 && f.flatness < 0.35) return 'snap';
    if (f.flatness > 0.12 && f.centroid > 900 && f.rolloff > 2500) return 'clap';
    if (f.centroid < 900) return 'knock';
    return 'clap';
  }
  function featVec(f, durMs) {
    const v = [f.centroid / 4000, f.rolloff / 6000, f.flatness * 3, f.zcr * 8, durMs / 150];
    const m = f.mel, mean = m.reduce((a, b) => a + b, 0) / m.length;
    for (let i = 0; i < m.length; i += 2) v.push((m[i] - mean) / 6);
    return v;
  }
  function euclid(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return Math.sqrt(s); }

  // Detects events and groups them into patterns: 'clap', 'clap x2', 'snap x3'...
  class SoundEvents {
    constructor(opts) {
      opts = opts || {};
      this.examples = opts.examples || {};  // {clap:[vec,...], snap:[...], custom1:[...]}
      this.onEvent = opts.onEvent || (() => {});
      this.groupMs = opts.groupMs || 650;
      this.noise = 0.004; this.cool = 0; this.t = 0; this.cur = null; this.pending = null;
      this.lastE = 0;
    }
    classify(pcm, durMs) {
      const f = spectralFeatures(pcm);
      const keys = Object.keys(this.examples).filter(k => this.examples[k] && this.examples[k].length);
      if (keys.length) {
        const v = featVec(f, durMs);
        let best = null, bd = Infinity;
        for (const k of keys) for (const e of this.examples[k]) { const d = euclid(v, e); if (d < bd) { bd = d; best = k; } }
        return bd < 2.2 ? best : null;
      }
      return ruleClass(f, durMs);
    }
    push(pcm) {
      for (let st = 0; st + HOP <= pcm.length; st += HOP) {
        const fr = pcm.subarray(st, st + HOP);
        let e = 0; for (let i = 0; i < fr.length; i++) e += fr[i] * fr[i];
        e = Math.sqrt(e / fr.length); this.t += 10;
        if (this.cur) {
          this.cur.frames.push(fr.slice()); this.cur.ms += 10;
          if (e < this.cur.peak * 0.12 || this.cur.ms > 300) this._end();
        } else if (this.cool <= 0 && e > Math.max(this.noise * 9, 0.03) && e > this.lastE * 4) {
          this.cur = { frames: [fr.slice()], ms: 10, peak: e, at: this.t };
        } else {
          this.noise = this.noise * 0.99 + e * 0.01;
          if (this.cool > 0) this.cool -= 10;
        }
        if (this.cur) this.cur.peak = Math.max(this.cur.peak, e);
        this.lastE = this.lastE * 0.6 + e * 0.4;
        if (this.pending && this.t - this.pending.last > this.groupMs) this._emit();
      }
    }
    _end() {
      const c = this.cur; this.cur = null; this.cool = 90;
      const pcm = new Float32Array(c.frames.length * HOP);
      c.frames.forEach((b, i) => pcm.set(b, i * HOP));
      const kind = this.classify(pcm, c.ms);
      if (!kind) return;
      if (this.pending && this.pending.kind === kind) { this.pending.n++; this.pending.last = this.t; }
      else { if (this.pending) this._emit(); this.pending = { kind, n: 1, last: this.t }; }
    }
    _emit() { const p = this.pending; this.pending = null; this.onEvent(p.kind, Math.min(p.n, 3)); }
    mute(ms) { this.cool = Math.max(this.cool, ms); this.cur = null; this.pending = null; }
    // build an example vector from a recorded snippet (for training)
    static example(pcm16k) {
      // locate the loudest 300 ms
      let best = 0, at = 0;
      for (let st = 0; st + HOP <= pcm16k.length; st += HOP) { let e = 0; for (let i = 0; i < HOP; i++) e += pcm16k[st + i] ** 2; if (e > best) { best = e; at = st; } }
      const from = Math.max(0, at - HOP), piece = pcm16k.subarray(from, Math.min(pcm16k.length, from + 4800));
      let dur = 0, peak = Math.sqrt(best / HOP);
      for (let st = 0; st + HOP <= piece.length; st += HOP) { let e = 0; for (let i = 0; i < HOP; i++) e += piece[st + i] ** 2; if (Math.sqrt(e / HOP) > peak * 0.12) dur += 10; }
      return featVec(spectralFeatures(piece), Math.min(dur, 300));
    }
  }

  ZKV.dsp = { SR, resample, mfcc, dtw, subDtw, countMatches, calibrate, Segmenter, KeywordSpotter, SoundEvents, spectralFeatures, ruleClass };
  if (typeof module !== 'undefined' && module.exports) module.exports = ZKV.dsp;
})(typeof window !== 'undefined' ? window : globalThis);
