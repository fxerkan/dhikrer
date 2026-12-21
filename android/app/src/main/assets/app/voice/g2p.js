/* Zikirci voice — text → phonemes for the downloadable neural voices (Piper/VITS).
 *
 * Piper voices were trained on espeak-ng IPA. espeak-ng is GPL, so it is not shipped
 * (sherpa-onnx 2.x dropped it for the same reason); instead:
 *  - Turkish: letter rules that reproduce espeak-ng's Turkish output closely
 *    (Turkish spelling is phonemic). Numbers are read as Turkish words.
 *  - en, id, hi, ar, zh: word lexicons made offline with espeak-ng (tools/tts/build-lexicon.py,
 *    voice/tts/lex/*.txt): data, not GPL code. Chinese falls back to single characters.
 *  - Arabic: a hand-written table for the built-in dhikr phrases (ZKV.ALIASES). espeak-ng's
 *    own Arabic drops the long aː of "Allah" and guesses short vowels, so these were written
 *    by hand and checked by ear (Whisper round trip, docs/offline-tts.md).
 * A word that is not covered makes the whole text return null: the caller then uses the
 * phone's own voice.
 * Plain browser script (window.ZKV.g2p) and CommonJS module (node tests). */
(function (root) {
  'use strict';
  const ZKV = root.ZKV || (root.ZKV = {});

  // ------------------------------------------------------------ Turkish numbers
  const ONES = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'];
  const TENS = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'];
  function trNumber(n) {
    if (n === 0) return 'sıfır';
    const parts = [];
    const th = Math.floor(n / 1000) % 1000, h = Math.floor(n / 100) % 10, t = Math.floor(n / 10) % 10, o = n % 10;
    if (n >= 1e6) return String(n).split('').map(d => trNumber(+d)).join(' '); // ponytail: millions read digit by digit
    if (th) parts.push(th === 1 ? 'bin' : trNumber(th) + ' bin');
    if (h) parts.push(h === 1 ? 'yüz' : ONES[h] + ' yüz');
    if (t) parts.push(TENS[t]);
    if (o) parts.push(ONES[o]);
    return parts.join(' ');
  }

  // ------------------------------------------------------------ Turkish letters → IPA
  const V = 'aâeıiîoöuüû';
  const BACK = 'aıouû';                       // back vowels: dark l, plain g/k
  const CONS = { b: 'b', c: 'dʒ', 'ç': 'tʃ', d: 'd', f: 'f', g: 'ɡ', h: 'h', j: 'ʒ', k: 'k', l: 'l', m: 'm', n: 'n', p: 'p', r: 'r', s: 's', 'ş': 'ʃ', t: 't', v: 'v', y: 'j', z: 'z', q: 'k', w: 'v', x: 'ks' };
  const isV = c => !!c && c.length === 1 && V.includes(c);

  function trWord(w) {
    w = w.toLocaleLowerCase('tr').replace(/[^a-zçğıöşüâîû]/g, '');
    if (!w) return '';
    // syllables: each vowel takes the consonant right before it (CV), the rest close the previous one
    const syl = [];
    let cur = '';
    for (let i = 0; i < w.length; i++) {
      const c = w[i];
      if (isV(c)) {
        // move one consonant (not ğ) from the previous syllable's tail to this one
        if (syl.length && cur === '' ) { /* vowel after vowel */ }
        const prev = syl.length ? syl[syl.length - 1] : null;
        if (prev && !isV(prev[prev.length - 1]) && prev.length > 1 && cur === '') {
          const last = prev[prev.length - 1];
          if (last !== 'ğ') { syl[syl.length - 1] = prev.slice(0, -1); cur = last; }
        }
        syl.push(cur + c); cur = '';
      } else if (syl.length) syl[syl.length - 1] += c;
      else cur += c;
    }
    if (cur) syl.length ? syl[syl.length - 1] += cur : syl.push(cur);

    const out = syl.map((s, si) => {
      const vi = [...s].findIndex(isV);
      const v = s[vi];
      const closed = !isV(s[s.length - 1]);
      const last = si === syl.length - 1;
      const back = BACK.includes(v) || (v === 'â' && false);
      let p = '';
      for (let i = 0; i < s.length; i++) {
        const c = s[i], next = s[i + 1] || (syl[si + 1] || '')[0] || '';
        if (i === vi) {
          if (last) p += 'ˈ';
          p += c === 'a' || c === 'â' ? 'a'
            : c === 'ı' ? 'ɯ'
            : c === 'o' ? (closed ? 'ɔ' : 'o')
            : c === 'ö' ? (closed ? 'œ' : 'ø')
            : c === 'i' || c === 'î' ? (closed || last ? 'ɪ' : 'i')
            : c === 'u' || c === 'û' ? (closed || last ? 'ʊ' : 'u')
            : c === 'ü' ? (closed ? 'ø' : 'y')
            : /* e */ closed && 'lmn'.includes(s[i + 1] || '-') ? 'æ' : (last || closed) ? 'ɛ' : 'e';
          const afterG = s[i + 2] || (syl[si + 1] || '')[0];
          if (next === 'ğ' && (back || !isV(afterG))) p += 'ː';
        } else if (c === (i ? s[i - 1] : (syl[si - 1] || '').slice(-1)) && !'lmnğ'.includes(c)) {
          p += 'ː';                               // double consonant → long (espeak style), ll/mm/nn stay double
        } else if (c === 'ğ') {
          // ğ lengthens the vowel before it (handled above); between front vowels it is a glide
          if (!back && isV(next)) p += 'j';
        } else if (c === 'l') {
          p += back || s[vi] === 'â' ? 'ɫ' : 'l';
        } else if (c === 'g') {
          p += !back ? 'ɟ' : 'ɡ';
        } else if (c === 'r') {
          const before = i ? s[i - 1] : (syl[si - 1] || '').slice(-1);
          p += isV(before) && isV(next) ? 'ɾ' : 'r';
        } else p += CONS[c] || '';
      }
      return p;
    });
    return out.join('');
  }

  // ------------------------------------------------------------ Arabic phrase table
  // keyed by the plain (unvowelled) text the app passes; add a line when ALIASES gain a phrase
  const AR = {
    'سبحان الله': 'subħˈaːna llˈaːh.',
    'الحمد لله': 'ʔalħˈamdu lillˈaːh.',
    'الله اكبر': 'ʔallˈaːhu ʔˈakbar.',
    'لا اله الا الله': 'lˈaː ʔilˈaːha ʔˈilla llˈaːh.',
    'استغفر الله': 'ʔastaɣfiru llˈaːh.',
    'سبحان الله وبحمده': 'subħˈaːna llˈaːhi wa biħˈamdih.',
    'لا حول ولا قوة الا بالله': 'lˈaː ħˈawla wa lˈaː qˈuwwata ʔˈilla billˈaːh.',
    'اللهم صل على محمد': 'ʔallˈaːhumma sˤˈalli ʕˈalaː muħˈammad.',
    'يا لطيف': 'jaː latˤˈiːf.',
    'حسبنا الله': 'ħˈasbuna llˈaːh.',
    'بسم الله': 'bˈismi llˈaːh.'
  };
  const arKey = s => s.replace(/[\u064B-\u0652\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/\s+/g, ' ').trim();

  // ------------------------------------------------------------ word lexicons (en, id, hi, ar, zh)
  // voice/tts/lex/<lang>.txt: "word<TAB>ipa" lines made offline by tools/tts/build-lexicon.py
  const LEX = {};
  function parseLex(lang, txt) {
    const m = new Map();
    for (const line of txt.split('\n')) { const i = line.indexOf('\t'); if (i > 0 && line[0] !== '#') m.set(line.slice(0, i), line.slice(i + 1)); }
    return (LEX[lang] = m);
  }
  /** Loads the lexicon for `lang` once (browser: fetch; node: fs). Resolves false if there is none. */
  function loadLex(lang) {
    const l = String(lang || '').slice(0, 2).toLowerCase();
    if (l === 'tr' || LEX[l]) return Promise.resolve(true);
    if (typeof fetch === 'function' && typeof window !== 'undefined') {
      return fetch('voice/tts/lex/' + l + '.txt').then(r => r.ok ? r.text() : Promise.reject()).then(t => !!parseLex(l, t), () => false);
    }
    try { parseLex(l, require('fs').readFileSync(require('path').join(__dirname, 'tts/lex', l + '.txt'), 'utf8')); return Promise.resolve(true); }
    catch (e) { return Promise.resolve(false); }
  }
  const PUNCT = { '،': ',', '，': ',', '、': ',', '。': '.', '।': '.', '؟': '?', '？': '?', '！': '!', '؛': ';' };

  function number(n, m) {
    const s = String(n);
    if (m.has(s)) return m.get(s);
    if (n < 101000) { const k = m.get(String(Math.floor(n / 1000) * 1000)), r = m.get(String(n % 1000)); if (k && r) return k + ' ' + r; }
    return s.split('').map(d => m.get(d)).join(' '); // ponytail: big numbers digit by digit
  }

  function lexG2p(text, l) {
    const m = LEX[l];
    if (!m) return null;
    const out = [];
    const toks = text.replace(/[،，、。।؟？！؛]/g, c => ' ' + PUNCT[c] + ' ').match(/\d+|[,.!?;:]|[^\s\d,.!?;:]+/g) || [];
    for (let tok of toks) {
      if (/^[,.!?;:]$/.test(tok)) { out.push(tok); continue; }
      if (/^\d+$/.test(tok)) { out.push(number(+tok, m)); continue; }
      if (l === 'ar') tok = arKey(tok);
      tok = tok.toLowerCase();
      if (m.has(tok)) { out.push(m.get(tok)); continue; }
      if (l !== 'zh') return null;              // unknown word: let the OS voice read it
      // Chinese has no spaces: longest match from the lexicon, down to single characters
      for (let i = 0; i < tok.length;) {
        let j = Math.min(tok.length, i + 4);
        while (j > i + 1 && !m.has(tok.slice(i, j))) j--;
        const p = m.get(tok.slice(i, j));
        if (!p) return null;
        out.push(p); i = j;
      }
    }
    return out.join(' ').replace(/ ([,.!?;:])/g, '$1').trim() || null;
  }

  /** IPA for `text` in `lang` (BCP-47 or 2-letter), or null when not covered.
   *  Languages with a lexicon need loadLex(lang) first. */
  function g2p(text, lang) {
    const l = String(lang || '').slice(0, 2).toLowerCase();
    text = String(text || '').trim();
    if (!text) return null;
    if (l === 'tr') {
      return text.split(/([,.!?;:]+|\s+)/).map(tok => {
        if (!tok.trim()) return tok ? ' ' : '';
        if (/^[,.!?;:]+$/.test(tok)) return tok[0];
        if (/^\d+$/.test(tok)) return trNumber(+tok).split(' ').map(trWord).join(' ');
        return trWord(tok);
      }).join('').replace(/\s+/g, ' ').trim() || null;
    }
    if (l === 'ar' && AR[arKey(text)]) return AR[arKey(text)];
    return lexG2p(text, l);
  }

  Object.assign(ZKV, { g2p, loadLex, trWord, trNumber });
  if (typeof module !== 'undefined' && module.exports) module.exports = ZKV;
})(typeof window !== 'undefined' ? window : globalThis);
