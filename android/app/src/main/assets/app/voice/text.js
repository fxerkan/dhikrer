/* Zikirci voice — text helpers: normalisation, number words, fuzzy matching.
 * Plain browser script (attaches to window.ZKV) and CommonJS module (node tests).
 * No dependencies; everything runs on-device. */
(function (root) {
  'use strict';
  const ZKV = root.ZKV || (root.ZKV = {});

  // ---------------------------------------------------------------- normalise
  // Turkish-aware lower-casing, then fold diacritics so "Sübhânallah", "subhanallah"
  // and "SÜBHANALLAH" compare equal. Punctuation becomes a space, except an
  // apostrophe inside a word ("100'e", "Allah'ı") which is simply dropped.
  const FOLD = {
    'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u', 'â': 'a', 'î': 'i', 'û': 'u',
    'é': 'e', 'è': 'e', 'á': 'a', 'à': 'a', 'ó': 'o', 'ú': 'u', 'í': 'i', 'ñ': 'n',
    'ā': 'a', 'ī': 'i', 'ū': 'u', 'ḥ': 'h', 'ṣ': 's', 'ẓ': 'z', 'ḍ': 'd', 'ṭ': 't', 'ʿ': '', 'ʾ': ''
  };
  function norm(s) {
    if (s == null) return '';
    let t = String(s).replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
    t = t.normalize ? t.normalize('NFC') : t;
    let out = '';
    for (const ch of t) out += (FOLD[ch] !== undefined ? FOLD[ch] : ch);
    out = out.replace(/(\w)['’`´](\w)/g, '$1$2');
    out = out.replace(/[^\p{L}\p{N}]+/gu, ' ');
    return out.replace(/\s+/g, ' ').trim();
  }

  // ---------------------------------------------------------------- numbers
  const TR_NUM = {
    sifir: 0, bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9,
    on: 10, yirmi: 20, otuz: 30, kirk: 40, elli: 50, altmis: 60, yetmis: 70, seksen: 80, doksan: 90
  };
  const EN_NUM = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
    sixty: 60, seventy: 70, eighty: 80, ninety: 90
  };
  const MULT = { yuz: 100, hundred: 100, bin: 1000, thousand: 1000 };
  // Turkish case suffixes that may stick to a number ("yüze", "otuz üçe", "100'e",
  // "binden"). Longest first so "den" wins over "e".
  const SUFFIX = ['ye', 'ya', 'den', 'dan', 'ten', 'tan', 'de', 'da', 'te', 'ta', 'e', 'a', 'u', 'i', 'un', 'in', 'luk', 'lik'];

  // Value of one token as a number word, or null. Tries the bare token first,
  // then with a Turkish case suffix removed ("yuze" -> "yuz", "uce" -> "uc").
  function wordValue(tok) {
    const look = w => (w in TR_NUM ? { v: TR_NUM[w] } : w in EN_NUM ? { v: EN_NUM[w] } : w in MULT ? { m: MULT[w] } : null);
    if (/^\d+$/.test(tok)) return { v: parseInt(tok, 10), digits: true };
    const m = /^(\d+)([a-z]{1,4})$/.exec(tok); // "100e", "33e", "1000den"
    if (m && SUFFIX.includes(m[2])) return { v: parseInt(m[1], 10), digits: true };
    let r = look(tok);
    if (r) return r;
    for (const suf of SUFFIX) {
      if (tok.length > suf.length + 1 && tok.endsWith(suf)) {
        let stem = tok.slice(0, -suf.length);
        r = look(stem);
        if (r) return r;
        // buffer letters: "ikiye" -> "iki" (handled), "dorde" -> "dort" (d->t softening)
        if (stem.endsWith('d')) { r = look(stem.slice(0, -1) + 't'); if (r) return r; }
      }
    }
    if (tok === 'a' || tok === 'an') return null;
    return null;
  }

  // Find number phrases in a normalised string. Returns [{value, start, end}]
  // with token indexes, so callers can strip the number out of a name.
  function findNumbers(text) {
    const toks = text.split(' ').filter(Boolean);
    const found = [];
    let i = 0;
    while (i < toks.length) {
      let total = 0, group = 0, used = 0, any = false, j = i;
      // "a hundred" / "one hundred"
      while (j < toks.length) {
        const w = wordValue(toks[j]);
        if (!w) {
          if ((toks[j] === 'a' || toks[j] === 'and') && any && j + 1 < toks.length && wordValue(toks[j + 1])) { j++; continue; }
          if (toks[j] === 'a' && !any && j + 1 < toks.length) { const n = wordValue(toks[j + 1]); if (n && n.m) { j++; continue; } }
          break;
        }
        if (w.digits) { if (any) break; total = w.v; any = true; used = j + 1; j++; break; }
        if (w.m) {
          if (w.m === 100) group = (group || 1) * 100;
          else { total += (group || 1) * w.m; group = 0; }
        } else {
          // two units in a row ("bir iki") are two numbers, not one
          if (any && group % 10 !== 0 && w.v < 10) break;
          if (any && group % 100 !== 0 && w.v >= 10 && w.v < 100 && group % 100 >= 10) break;
          group += w.v;
        }
        any = true; used = j + 1; j++;
      }
      if (any) { found.push({ value: total + group, start: i, end: used }); i = used; }
      else i++;
    }
    return found;
  }
  function firstNumber(text) { const f = findNumbers(text); return f.length ? f[0].value : null; }

  // ---------------------------------------------------------------- fuzzy
  function levenshtein(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = new Array(n + 1), cur = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      for (let j = 1; j <= n; j++) {
        const c = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      }
      [prev, cur] = [cur, prev];
    }
    return prev[n];
  }
  function similarity(a, b) {
    if (!a && !b) return 1;
    return 1 - levenshtein(a, b) / Math.max(a.length, b.length);
  }

  // Phonetic key for dhikr phrases. Speech engines spell Arabic phrases in many
  // ways ("subhanallah", "sübhan allah", "subhana llah", "suphanallah"), so we
  // fold the usual transliteration variants, drop spaces and squash vowels that
  // engines disagree on. Consonant skeleton + rough vowels is what survives.
  const PHON = [
    [/ph/g, 'f'], [/th/g, 's'], [/dh/g, 'z'], [/kh/g, 'h'], [/gh/g, 'g'], [/sh/g, 's'], [/ch/g, 'c'],
    [/q/g, 'k'], [/x/g, 'h'], [/w/g, 'v'], [/aa/g, 'a'], [/ee/g, 'i'], [/oo/g, 'u'],
    [/p/g, 'b'], [/[ou]/g, 'u'], [/[ei]/g, 'i'], [/(.)\1+/g, '$1']
  ];
  function phon(s) {
    let t = norm(s).replace(/\s+/g, '');
    for (const [re, rep] of PHON) t = t.replace(re, rep);
    return t;
  }

  // Known spellings of common dhikrs, so a dhikr named "Sübhanallah" is also
  // recognised when the engine writes "subhanallah", "sübhan allah" or Arabic script.
  const ALIASES = [
    ['subhanallah', 'subhan allah', 'sübhanallah', 'سبحان الله', 'subhanallahi'],
    ['elhamdulillah', 'el hamdu lillah', 'alhamdulillah', 'hamdolsun', 'الحمد لله', 'elhamdülillah'],
    ['allahu ekber', 'allahu akbar', 'allah ekber', 'allahuekber', 'الله أكبر', 'الله اكبر'],
    ['la ilahe illallah', 'lailaheillallah', 'la ilaha illallah', 'la ilahe illa allah', 'لا إله إلا الله'],
    ['estagfirullah', 'astaghfirullah', 'estagfurullah', 'estağfurullah', 'أستغفر الله', 'استغفر الله'],
    ['subhanallahi ve bihamdihi', 'subhanallahi wa bihamdihi', 'سبحان الله وبحمده'],
    ['la havle vela kuvvete illa billah', 'la hawla wala quwwata illa billah', 'لا حول ولا قوة إلا بالله'],
    ['allahumme salli ala muhammed', 'allahumma salli ala muhammad', 'salavat', 'اللهم صل على محمد'],
    ['ya latif', 'ya lateef', 'يا لطيف'],
    ['hasbunallah', 'hasbunallahu ve nimel vekil', 'حسبنا الله'],
    ['bismillah', 'bismillahirrahmanirrahim', 'بسم الله']
  ];
  function variantsFor(name) {
    const p = phon(name);
    const out = new Set([p]);
    for (const group of ALIASES) {
      const keys = group.map(phon);
      if (keys.some(k => similarity(k, p) >= 0.8)) keys.forEach(k => out.add(k));
    }
    return [...out].filter(Boolean);
  }

  // How many times does a dhikr (given its phonetic variants) occur in a
  // transcript? Slides over the transcript's phonetic stream and greedily takes
  // non-overlapping windows that are close enough to any variant.
  function countOccurrences(transcript, variants, threshold) {
    threshold = threshold == null ? 0.72 : threshold;
    const stream = phon(transcript);
    if (!stream || !variants.length) return 0;
    let count = 0, i = 0;
    const lens = variants.map(v => v.length);
    const minLen = Math.max(2, Math.min(...lens));
    while (i <= stream.length - Math.ceil(minLen * 0.7)) {
      let best = 0, bestLen = 0;
      for (const v of variants) {
        for (const d of [0, -1, 1, -2, 2]) {
          const L = v.length + d;
          if (L < 2 || i + L > stream.length) continue;
          const s = similarity(stream.substr(i, L), v);
          if (s > best) { best = s; bestLen = L; }
        }
      }
      if (best >= threshold) { count++; i += bestLen; } else i++;
    }
    return count;
  }

  // Best fuzzy match of a spoken name against a list of {id,name}. Returns the
  // item or null. Used for "Sübhanallah'ı başlat" and "tema kehribar".
  function bestMatch(spoken, items, getName, min) {
    min = min == null ? 0.7 : min;
    const sp = phon(spoken);
    if (!sp) return null;
    let best = null, bestS = 0;
    for (const it of items) {
      for (const v of variantsFor(getName(it))) {
        let s = similarity(sp, v);
        // spoken text may contain extra words around the name
        if (sp.length > v.length + 2 && sp.includes(v)) s = Math.max(s, 0.95);
        if (sp.length > v.length) {
          for (let i = 0; i + v.length <= sp.length; i++) s = Math.max(s, similarity(sp.substr(i, v.length), v) - 0.03);
        }
        if (s > bestS) { bestS = s; best = it; }
      }
    }
    return bestS >= min ? best : null;
  }

  Object.assign(ZKV, { norm, findNumbers, firstNumber, levenshtein, similarity, phon, variantsFor, countOccurrences, bestMatch, ALIASES });
  if (typeof module !== 'undefined' && module.exports) module.exports = ZKV;
})(typeof window !== 'undefined' ? window : globalThis);
