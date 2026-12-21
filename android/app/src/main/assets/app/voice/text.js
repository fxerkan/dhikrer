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
  // Arabic: alef/hamza seats, taa marbuta and alef maqsura are spelt either way by
  // speech engines, so they fold to one letter; harakat and tatweel are dropped.
  // Devanagari: vowel signs are combining marks and must be KEPT (they carry the
  // vowels); only the nukta is dropped and chandrabindu folds to anusvara, since
  // engines write "आवाज़"/"आवाज", "पाँच"/"पांच" either way.
  const FOLD_AR = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه', 'ؤ': 'و', 'ئ': 'ي' };
  // native digits (Arabic-Indic, Persian, Devanagari, full-width) -> ASCII
  const DIGIT0 = [0x660, 0x6F0, 0x966, 0xFF10];
  function asciiDigits(t) {
    return t.replace(/[\u0660-\u0669\u06F0-\u06F9\u0966-\u096F\uFF10-\uFF19]/g, ch => {
      const c = ch.charCodeAt(0);
      for (const z of DIGIT0) if (c >= z && c <= z + 9) return String(c - z);
      return ch;
    });
  }
  // Chinese numerals -> digits ("三十三" -> 33, "一百" -> 100, "加五次" -> "加5次").
  // A lone 一 is left alone ("下一个" = next one); a lone 二..九 only converts next to
  // a counting word, so ordinary words keep their characters.
  const ZH_D = { '零': 0, '〇': 0, '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
  const ZH_U = { '十': 10, '百': 100, '千': 1000, '万': 10000 };
  function zhValue(run) {
    if (![...run].some(c => c in ZH_U)) return parseInt([...run].map(c => ZH_D[c]).join(''), 10);
    let total = 0, section = 0, num = 0;
    for (const c of run) {
      if (c in ZH_D) num = ZH_D[c];
      else if (ZH_U[c] === 10000) { total += (section + num) * 10000; section = 0; num = 0; }
      else { section += (num || 1) * ZH_U[c]; num = 0; }
    }
    return total + section + num;
  }
  function zhNumbers(t) {
    return t.replace(/[零〇一二两三四五六七八九十百千万]+/g, (run, at, all) => {
      const hasDigit = /[零〇一二两三四五六七八九]/.test(run);
      if (!hasDigit && run[0] !== '十') return run;
      if (run.length === 1 && run !== '十') {
        if (run === '一' || run === '零' || run === '〇') return run;
        const before = all[at - 1] || '', after = all[at + 1] || '';
        if (!/[加减到为成标]/.test(before) && !/[次遍下]/.test(after)) return run;
      }
      return String(zhValue(run));
    });
  }
  const NONLATIN = '\\u0600-\\u06FF\\u0900-\\u097F\\u3000-\\u9FFF\\uF900-\\uFAFF';
  const DIGIT_NL = new RegExp('(\\d)(?=[' + NONLATIN + '])', 'g');
  const NL_DIGIT = new RegExp('([' + NONLATIN + '])(?=\\d)', 'g');
  function norm(s) {
    if (s == null) return '';
    let t = String(s).replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
    t = t.normalize ? t.normalize('NFC') : t;
    t = asciiDigits(t);
    let out = '';
    for (const ch of t) out += (FOLD[ch] !== undefined ? FOLD[ch] : FOLD_AR[ch] !== undefined ? FOLD_AR[ch] : ch);
    out = out.replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/\u093C/g, '').replace(/\u0901/g, '\u0902');
    out = zhNumbers(out);
    out = out.replace(/(\w)['’`´](\w)/g, '$1$2');
    // keep letters, digits and Devanagari signs; dandas (।॥) are punctuation
    out = out.replace(/[^\p{L}\p{N}\u0900-\u0963\u0970-\u097F]+/gu, ' ');
    // a number written against Arabic / Devanagari / Han text is its own token ("计数设为33" -> "计数设为 33")
    out = out.replace(DIGIT_NL, '$1 ').replace(NL_DIGIT, '$1 ');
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
  // Indonesian, Arabic and Hindi number words. Speech recognisers usually return
  // digits for numbers ("33", or ٣٣ / ३३, which norm() turns into ASCII), so these
  // only cover the common spoken forms: units, tens, 11-19 where regular, 33, 99,
  // hundred and thousand. Chinese numerals are turned into digits by norm() itself.
  const ID_NUM = {
    nol: 0, satu: 1, dua: 2, tiga: 3, empat: 4, lima: 5, enam: 6, tujuh: 7, delapan: 8, sembilan: 9,
    sepuluh: 10, sebelas: 11, seratus: 100, seribu: 1000
  };
  const AR_NUM = {
    'صفر': 0, 'واحد': 1, 'واحده': 1, 'اثنان': 2, 'اثنين': 2, 'اثنتان': 2, 'ثلاث': 3, 'ثلاثه': 3, 'اربع': 4, 'اربعه': 4,
    'خمس': 5, 'خمسه': 5, 'ست': 6, 'سته': 6, 'سبع': 7, 'سبعه': 7, 'ثمان': 8, 'ثماني': 8, 'ثمانيه': 8, 'تسع': 9, 'تسعه': 9,
    'عشر': 10, 'عشره': 10, 'عشرون': 20, 'عشرين': 20, 'ثلاثون': 30, 'ثلاثين': 30, 'اربعون': 40, 'اربعين': 40,
    'خمسون': 50, 'خمسين': 50, 'ستون': 60, 'ستين': 60, 'سبعون': 70, 'سبعين': 70, 'ثمانون': 80, 'ثمانين': 80,
    'تسعون': 90, 'تسعين': 90, 'مئتان': 200, 'مئتين': 200, 'مائتان': 200, 'مائتين': 200
  };
  const HI_NUM = {
    'शून्य': 0, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'छह': 6, 'छः': 6, 'छे': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
    'ग्यारह': 11, 'बारह': 12, 'बीस': 20, 'तीस': 30, 'तैंतीस': 33, 'चालीस': 40, 'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80,
    'नब्बे': 90, 'निन्यानवे': 99, 'निन्यानबे': 99, 'निन्यानवें': 99
  };
  const OTHER_NUM = {};
  for (const tbl of [AR_NUM, HI_NUM]) for (const k in tbl) OTHER_NUM[norm(k)] = tbl[k];
  Object.assign(OTHER_NUM, ID_NUM);
  const MULT = { yuz: 100, hundred: 100, bin: 1000, thousand: 1000, ratus: 100, ribu: 1000 };
  for (const [k, v] of [['مئه', 100], ['مائه', 100], ['الف', 1000]]) MULT[norm(k)] = v;
  MULT[norm('सौ')] = 100; MULT[norm('हज़ार')] = 1000; MULT[norm('हजार')] = 1000;
  // Indonesian "tiga puluh" = 3 x 10, "tiga belas" = 3 + 10 (they modify the last unit)
  const UNIT_MOD = { puluh: 'x10', belas: '+10' };
  // Indonesian "dua" (2) is also the Turkish word for prayer, so it only counts as a
  // number next to another Indonesian number word or an Indonesian command word.
  const HI_DO = norm('दो');
  const DUA_CTX = /^(puluh|belas|ratus|ribu|kali|ke|jadi|menjadi|tambah|tambahkan|kurangi|target|sampai|hingga)$/;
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
    if (tok in OTHER_NUM) return { v: OTHER_NUM[tok] };
    if (tok in UNIT_MOD) return { mod: UNIT_MOD[tok] };
    // Arabic "و" (and) sticks to the next number: "ثلاثة وثلاثين" = 3 + 30
    if (tok.length > 2 && tok[0] === 'و') {
      const rest = tok.slice(1);
      if (rest in OTHER_NUM) return { v: OTHER_NUM[rest] };
      if (rest in MULT) return { m: MULT[rest] };
    }
    // Turkish case endings only apply to Turkish/English number words
    if (!/^[a-z]+$/.test(tok)) return null;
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
        let w = wordValue(toks[j]);
        // Hindi "दो" is also the verb "give" ("कर दो", "बढ़ा दो"): last word = verb
        if (w && toks[j] === HI_DO && j === toks.length - 1) w = null;
        if (w && toks[j] === 'dua' && !DUA_CTX.test(toks[j + 1] || '') && !DUA_CTX.test(toks[j - 1] || '')) w = null;
        if (w && w.mod && !any) w = null;
        if (w && w.mod) {
          const u = group % 10;
          group = w.mod === 'x10' ? group - u + (u || 1) * 10 : group + 10;
          used = j + 1; j++; continue;
        }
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
    ['subhanallah', 'subhan allah', 'sübhanallah', 'سبحان الله', 'subhanallahi', 'सुब्हान अल्लाह', 'सुभान अल्लाह', 'सुब्हानअल्लाह', '赞主清净', '赞颂真主'],
    ['elhamdulillah', 'el hamdu lillah', 'alhamdulillah', 'hamdolsun', 'الحمد لله', 'elhamdülillah', 'अल्हम्दुलिल्लाह', 'अलहम्दुलिल्लाह', '感赞真主', '一切赞颂全归真主'],
    ['allahu ekber', 'allahu akbar', 'allah ekber', 'allahuekber', 'الله أكبر', 'الله اكبر', 'अल्लाहु अकबर', 'अल्लाह हू अकबर', '真主至大'],
    ['la ilahe illallah', 'lailaheillallah', 'la ilaha illallah', 'la ilahe illa allah', 'لا إله إلا الله', 'ला इलाहा इल्लल्लाह', '万物非主唯有真主'],
    ['estagfirullah', 'astaghfirullah', 'estagfurullah', 'estağfurullah', 'أستغفر الله', 'استغفر الله', 'अस्तग़फ़िरुल्लाह', 'अस्तगफिरुल्लाह', '求主饶恕'],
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
