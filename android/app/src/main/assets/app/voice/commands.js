/* Zikirci voice — spoken command parser (Turkish + English).
 * parse(text, ctx) -> [{type, ...}] ; a sentence may hold several commands
 * joined by "ve / sonra / ardından / and / then". ctx gives the dhikr names and
 * theme labels so names can be matched fuzzily. Pure function, node-testable. */
(function (root) {
  'use strict';
  const ZKV = root.ZKV || (root.ZKV = {});
  const T = (typeof require === 'function' && !ZKV.norm) ? require('./text.js') : ZKV;
  const { norm, findNumbers, bestMatch, similarity } = T;

  const has = (s, re) => re.test(s);
  const W = s => new RegExp('(^| )(' + s + ')( |$)');

  // theme id -> spoken words (normalised). Labels from the app are added at runtime.
  const THEME_WORDS = {
    nocturne: ['gece', 'night', 'nocturne', 'karanlik', 'koyu'],
    okyanus: ['okyanus', 'ocean', 'deniz', 'mavi'],
    zumrut: ['zumrut', 'emerald', 'yesil'],
    kehribar: ['kehribar', 'amber', 'turuncu', 'sari'],
    yakut: ['yakut', 'ruby', 'kirmizi'],
    modernist: ['modern', 'modernist', 'acik', 'beyaz', 'light'],
    gul: ['gul', 'rose', 'pembe'],
    lavanta: ['lavanta', 'lavender', 'mor'],
    kum: ['kum', 'sand', 'bej'],
    buz: ['buz', 'ice', 'buzul']
  };
  const TAB_WORDS = {
    sayac: ['sayac', 'counter', 'sayma', 'ana ekran', 'ana sayfa', 'home'],
    kutup: ['zikirler', 'zikirlerim', 'kutuphane', 'kutuphanem', 'library', 'dhikrs', 'liste'],
    stat: ['istatistik', 'istatistikler', 'istatistikleri', 'stats', 'statistics', 'grafik'],
    ayar: ['ayarlar', 'ayarlari', 'ayar', 'settings', 'secenekler']
  };
  const DESIGN_WORDS = { klasik: ['klasik', 'classic'], birlesik: ['birlesik', 'unified', 'buyuk buton'], tespih: ['tespih', 'tesbih', 'boncuk', 'beads', 'rosary'] };
  const LANG_WORDS = { tr: ['turkce', 'turkish'], en: ['ingilizce', 'english'], ar: ['arapca', 'arabic'], id: ['endonezce', 'indonesian'], hi: ['hintce', 'hindi'], zh: ['cince', 'chinese'] };

  const SPLIT = / (?:ve sonra|ardindan|sonra da|sonra|and then|then|ayrica|ve|and) /;

  // words that only frame a command and must not leak into a new dhikr's name
  const FILLER = new Set(('yeni zikir sayac sayaci baslat basla ac olustur ekle olsun kadar hedef hedefi hedefli adi adinda ' +
    'isimli tane kez defa kere lutfen bir new dhikr zikr counter start create add with target named called up to times please to a an the ' +
    'icin ile zikri zikire zikrini').split(' '));

  function pickWord(s, table) {
    // Turkish adds case endings ("istatistiklere", "ayarlara", "tespihe"), so a
    // word of 4+ letters also matches with a short suffix after it.
    for (const [id, words] of Object.entries(table)) for (const w of words) {
      if (has(s, W(w))) return id;
      if (w.length < 4) continue;
      // final k/p/t/c soften before a vowel: klasik -> klasige, kitap -> kitaba
      const soft = { k: 'g', p: 'b', t: 'd', c: 'c' }[w[w.length - 1]];
      const stems = soft ? [w, w.slice(0, -1) + soft] : [w];
      for (const st of stems) if (new RegExp('(^| )' + st + '(y?[aeiu]|y?[aeiu]n?[ae]?|[dt][ae]n?|l[ae]r[iu]?|n[ae]|ya|ye|si|su)( |$)').test(s)) return id;
    }
    return null;
  }
  // a number that is a target: prefer one followed by "kadar"/"hedef"/"times",
  // otherwise the largest number in the clause ("bir" alone is usually the article)
  function targetIn(s) {
    const toks = s.split(' ');
    const nums = findNumbers(s);
    if (!nums.length) return null;
    const ctx = nums.find(n => /^(kadar|hedef|hedefli|kez|kere|defa|tane|times|olsun)$/.test(toks[n.end] || '') ||
      /^(hedef|hedefi|target|to)$/.test(toks[n.start - 1] || ''));
    if (ctx) return ctx.value;
    const real = nums.filter(n => !(n.value === 1 && n.end - n.start === 1 && /^(bir)$/.test(toks[n.start])));
    if (!real.length) return null;
    return real.reduce((a, b) => (b.value > a.value ? b : a)).value;
  }
  function stripNumbers(s) {
    const toks = s.split(' ');
    const keep = toks.map(() => true);
    for (const n of findNumbers(s)) {
      if (n.value === 1 && toks[n.start] === 'bir') continue;
      for (let i = n.start; i < n.end; i++) keep[i] = false;
    }
    return toks.filter((_, i) => keep[i]).join(' ');
  }
  function nameFrom(s) {
    return stripNumbers(s).split(' ').filter(w => w && !FILLER.has(w) && !/^(e|a)$/.test(w)).join(' ');
  }
  function titleCase(s) {
    return s.split(' ').map(w => (w ? w[0].toLocaleUpperCase('tr-TR') + w.slice(1) : w)).join(' ');
  }

  function parseClause(s, ctx, raw) {
    const zikirs = (ctx && ctx.zikirs) || [];
    const out = [];
    const on = has(s, W('ac|aktif et|baslat|etkinlestir|on|enable|turn on|start|calistir'));
    const off = has(s, W('kapat|kapa|durdur|devre disi|off|disable|turn off|stop|bitir'));

    // --- stop everything / close app
    if (has(s, /^(dur|durdur|stop|tamam|yeter|bekle|sus|kes|cancel|iptal)$/)) return [{ type: 'stop' }];
    if (has(s, /(uygulamayi|uygulama|app|application) ?(kapat|kapa|close|exit|cik)|^cikis$|^exit$/)) return [{ type: 'closeApp' }];
    if (has(s, /dinlemeyi (birak|kapat|durdur)|stop listening|mikrofonu kapat/)) return [{ type: 'stopListening' }];

    // --- voice features on/off
    if (has(s, /(sesle|sesli) (sayma|sayim|sayac)|voice count|sesle say/)) return [{ type: 'voiceCount', on: !off }];
    if (has(s, /seslendir|okumay|oku$|zikri oku|narrat|read aloud|recite/)) return [{ type: 'narrate', on: !off }];
    if (has(s, /ses ayarlari|sesli kontrol|voice settings|ses panel/)) return [{ type: 'openVoicePanel' }];

    // --- queries
    if (has(s, /kac oldu|kacta|kac tane|kac kaldi|ne kadar kaldi|how many|count is|what s the count|kalan/)) return [{ type: 'speakStatus' }];

    // --- rename the active dhikr ("zikir başlığını değiştir", "adını Salavat yap", "rename to X")
    const rn = /(^| )(zikr?in |zikri |zikir |sayacin )?(basligini|basligi|baslik|adini|adi|ismini|ismi|ad|isim)( (.+?))? ?(degistir|yap|olsun|olarak degistir|olarak kaydet|koy|guncelle)$/.exec(s) ||
      /^(rename|change the name|change name)( (to|it to) (.+))?$/.exec(s);
    if (rn) {
      const part = (rn[5] || rn[4] || '').replace(/ olarak$/, '').trim();
      // keep the user's own spelling (ü, ş...) by taking the same words from the raw text
      let name = '';
      if (part) {
        // normalised tokens of the whole sentence, each remembering its original word
        const map = [];
        String((ctx && ctx.raw) || '').split(/\s+/).forEach((w, i) => norm(w).split(' ').filter(Boolean).forEach(tk => map.push([tk, i])));
        const rawWords = String((ctx && ctx.raw) || '').split(/\s+/);
        const pw = part.split(' ');
        const at = map.findIndex((_, i) => pw.every((w, k) => map[i + k] && map[i + k][0] === w));
        name = at >= 0 ? rawWords.slice(map[at][1], map[at + pw.length - 1][1] + 1).join(' ').replace(/[.,!?]+$/, '') : titleCase(part);
      }
      return [{ type: 'rename', name: name || null }];
    }

    // --- new dhikr ("yeni zikir başlat 100'e kadar olsun", "new dhikr subhanallah 33 times")
    if (has(s, W('yeni|new|olustur|create')) && has(s, W('zikir|zikr|dhikr|sayac|sayaci|counter|zikri'))) {
      const name = nameFrom(s);
      const cmd = { type: 'newZikir', target: targetIn(s) };
      if (name) {
        const existing = bestMatch(name, zikirs, z => z.name, 0.88);
        cmd.name = existing ? existing.name : titleCase(name);
      }
      out.push(cmd);
      return out;
    }

    // --- resume last ("en son devam ettiğim zikiri başlat", "kaldığım yerden devam")
    if (has(s, /(en son|son|kaldigim|onceki|previous|last)\b.*(zikir|devam|kald|resume|continue|dhikr)|devam et$|^devam|resume|continue/)) {
      return [{ type: 'resumeLast' }];
    }

    // --- counter operations
    if (has(s, /sifirla|sifira|reset|temizle|basa al/)) return [{ type: 'reset' }];
    if (has(s, /geri al|bir azalt|eksilt|azalt|undo|minus|bir dus|geri git/)) {
      const n = targetIn(s);
      return [{ type: 'decrement', n: n && n > 1 ? n : 1 }];
    }
    if (has(s, /hedef|target|goal/)) {
      const n = targetIn(s);
      if (has(s, /kaldir|sil|serbest|yok|remove|clear|none|free/)) return [{ type: 'setTarget', n: 0 }];
      if (n != null) return [{ type: 'setTarget', n }];
    }
    // "zikri 33'e getir", "33'e ilerlet", "sayacı 33 yap", "bring it to 33"
    if (has(s, /(zikri|zikiri|zikir|sayaci|sayac|count|counter|degeri|bunu|onu)? ?.*\d+ ?(e|a|ye|ya)? (getir|ilerlet|cikar|tasi)$|(bring|move|take) (it |the count )?(up )?to \d+/)) {
      const n = targetIn(s) != null ? targetIn(s) : (findNumbers(s)[0] || {}).value;
      if (n != null) return [{ type: 'setCount', n }];
    }
    if (has(s, /(sayaci|sayac|count|counter|degeri) .*(yap|ayarla|set|olsun)|set (the )?count/)) {
      const n = targetIn(s);
      if (n != null) return [{ type: 'setCount', n }];
    }
    if (has(s, W('say|artir|ekle|arttir|add|count|plus|bir daha'))) {
      const n = targetIn(s);
      if (!has(s, /geri say|count ?down/)) return [{ type: 'increment', n: n || 1 }];
    }

    // --- mode
    if (has(s, /geri say|asagi say|count ?down|countdown|geriye/)) return [{ type: 'mode', mode: 'down' }];
    if (has(s, /yukari say|ileri say|count ?up/)) return [{ type: 'mode', mode: 'up' }];

    // --- theme ("amber temasına geç", "sonraki tema", "temayı değiştir")
    if (has(s, /tema|theme|renk|color|colour/) || pickWord(s, THEME_WORDS) && has(s, /gec|yap|sec|switch|change|use/)) {
      const id = pickWord(s, THEME_WORDS) || (ctx && ctx.themeLabels ? matchLabel(s, ctx.themeLabels) : null);
      if (id) return [{ type: 'theme', id }];
      if (has(s, /onceki|previous|geri/)) return [{ type: 'theme', step: -1 }];
      return [{ type: 'theme', step: 1 }];
    }

    // --- design / view ("görünümü değiştir", "tespih görünümü")
    if (has(s, /gorunum|tasarim|design|view|stil|style|gorunus/) || pickWord(s, DESIGN_WORDS)) {
      const id = pickWord(s, DESIGN_WORDS);
      if (id) return [{ type: 'design', id }];
      if (has(s, /orta|center|ortala/)) return [{ type: 'layout', id: 'center' }];
      return [{ type: 'design', step: 1 }];
    }

    // --- language
    if (has(s, /dil|language|lisan/)) {
      const id = pickWord(s, LANG_WORDS);
      if (id) return [{ type: 'lang', id }];
    }

    // --- toggles
    if (has(s, /titresim|titret|haptic|vibration|vibrate/)) return [{ type: 'toggle', key: 'haptic', on: off ? false : on ? true : null }];
    if (has(s, /tik sesi|tiklama sesi|click sound|sesi (ac|kapat)|sesleri|^ses (ac|kapat)|mute|unmute|sessiz/)) {
      return [{ type: 'toggle', key: 'sound', on: has(s, /sessiz|mute$|^mute/) ? false : off ? false : on ? true : null }];
    }
    if (has(s, /ses tus|volume key/)) return [{ type: 'toggle', key: 'volumeKeys', on: off ? false : on ? true : null }];
    if (has(s, /kilidi ac|unlock/)) return [{ type: 'toggle', key: 'locked', on: false }];
    if (has(s, /kilitle|lock/)) return [{ type: 'toggle', key: 'locked', on: true }];
    if (has(s, /kalani goster|yuzde|show remaining/)) return [{ type: 'toggle', key: 'showRemaining', on: off ? false : true }];

    // --- page navigation ("ayarları aç", "sonraki sayfa")
    const tab = pickWord(s, TAB_WORDS);
    if (tab) return [{ type: 'tab', id: tab }];
    if (has(s, /sonraki sayfa|ileri|next page|sagdaki/)) return [{ type: 'tab', step: 1 }];
    if (has(s, /onceki sayfa|previous page|soldaki/)) return [{ type: 'tab', step: -1 }];

    // --- start a dhikr by name ("Sübhanallah'ı başlat", "start Allahu Akbar")
    if (zikirs.length) {
      const name = nameFrom(s.replace(W('baslat|basla|ac|sec|gec|start|open|select|switch to|zikrine|zikrini'), ' ').replace(/\s+/g, ' ').trim());
      const z = name ? bestMatch(name, zikirs, x => x.name, 0.78) : null;
      if (z) {
        const cmd = { type: 'selectZikir', id: z.id, name: z.name };
        const n = targetIn(s);
        if (n != null && has(s, /kadar|hedef|target|times|kez|kere/)) cmd.target = n;
        return [cmd];
      }
    }
    return out.length ? out : [{ type: 'unknown', text: raw }];
  }

  function matchLabel(s, labels) {
    let best = null, bs = 0;
    for (const [id, label] of Object.entries(labels)) {
      const l = norm(label);
      for (const w of s.split(' ')) { const x = similarity(w, l); if (x > bs) { bs = x; best = id; } }
    }
    return bs >= 0.8 ? best : null;
  }

  function parse(text, ctx) {
    const s = norm(text).replace(/^(zikirci|dhikrer|hey zikirci|ok zikirci|tamam zikirci)\b ?/, '');
    if (!s) return [];
    const parts = s.split(SPLIT).map(x => x.trim()).filter(Boolean);
    ctx = Object.assign({}, ctx, { raw: text });
    const cmds = [];
    for (const p of parts) for (const c of parseClause(p, ctx, p)) cmds.push(c);
    // "yeni zikir başlat ve 100'e kadar olsun": a bare number clause after a new
    // dhikr is its target, not a separate command.
    for (let i = 1; i < cmds.length; i++) {
      if (cmds[i].type === 'unknown' && cmds[i - 1].type === 'newZikir' && cmds[i - 1].target == null) {
        const n = targetIn(norm(cmds[i].text));
        if (n != null) { cmds[i - 1].target = n; cmds.splice(i, 1); i--; }
      }
    }
    return cmds.length > 1 ? cmds.filter(c => c.type !== 'unknown') : cmds;
  }

  ZKV.commands = { parse, THEME_WORDS, TAB_WORDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = ZKV.commands;
})(typeof window !== 'undefined' ? window : globalThis);
