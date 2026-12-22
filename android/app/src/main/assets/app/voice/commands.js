/* Zikirci voice — spoken command parser (Turkish + English, plus Arabic,
 * Indonesian, Hindi and Chinese for the most used commands; see ML below).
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

  const SPLIT = / (?:ve sonra|ardindan|sonra da|sonra|and then|then|ayrica|ve|and|ثم|lalu|kemudian|dan|और फिर|फिर|然后|接着|并且) /;

  // ---------------------------------------------------------------- other languages
  // Arabic, Hindi and Chinese phrases are matched as substrings of the normalised
  // text (Arabic glues prefixes like ال/و/ل to words; Chinese has no spaces).
  // Every phrase goes through norm() first, so it may be written in natural
  // spelling (أ/إ, ة, nukta, ँ) and still match what norm() makes of speech.
  // Numbers: recognisers return digits for spoken numbers almost always; text.js
  // also reads the common number words (see findNumbers).
  const esc = x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const alt = p => p.map(x => esc(norm(x))).join('|');
  const A = (...p) => new RegExp(alt(p));                         // substring
  const AW = (...p) => new RegExp('(^| )(' + alt(p) + ')( |$)');  // whole words
  const AX = (...p) => new RegExp('^(' + alt(p) + ')$');          // the whole clause
  const ML = {
    stop: AX('توقف', 'قف', 'كفى', 'الغاء', 'اسكت', 'ايقاف', 'berhenti', 'hentikan', 'cukup', 'batal', 'diam',
      'रुको', 'रुकिए', 'बस', 'रोको', 'बंद करो', 'स्टॉप', '停', '停止', '停下', '暂停', '别说了', '取消', '够了'),
    closeApp: A('اغلق التطبيق', 'اغلاق التطبيق', 'اقفل التطبيق', 'الخروج من التطبيق', 'tutup aplikasi', 'keluar aplikasi',
      'keluar dari aplikasi', 'ऐप बंद', 'एप बंद', 'एप्लिकेशन बंद', 'ऐप से बाहर', '关闭应用', '退出应用', '关闭程序', '退出程序', '关闭app'),
    on: A('ابدا', 'ابدأ', 'شغل', 'فعل', 'تشغيل', 'शुरू', 'चालू', 'आरंभ', '开始', '打开', '开启', '启动'),
    onW: AW('mulai', 'aktifkan', 'nyalakan', 'hidupkan'),
    off: A('اوقف', 'ايقاف', 'اغلق', 'عطل', 'توقف', 'اطفئ', 'बंद', 'रोको', 'रोक दो', 'रोकें', '停止', '关闭', '关掉', '结束', '停'),
    offW: AW('hentikan', 'matikan', 'nonaktifkan', 'berhenti'),
    voiceCount: A('العد بالصوت', 'العد الصوتي', 'عد بالصوت', 'hitung dengan suara', 'hitungan suara', 'penghitungan suara',
      'hitung suara', 'आवाज़ से गिन', 'वॉइस काउंट', '语音计数', '声音计数', '用声音计数'),
    narrate: A('التلاوة', 'تلاوة', 'اتل ', 'اقرأ', 'القراءة', 'قراءة', 'bacakan', 'pembacaan', 'bacaan', 'lantunkan',
      'पाठ', 'पढ़ो', 'पढ़कर', 'पढ़ना', 'सुनाओ', 'तिलावत', '朗读', '诵读', '念诵', '读出'),
    status: A('كم العدد', 'كم وصل', 'كم اصبح', 'كم صار', 'كم بقي', 'كم عدد', 'berapa', 'कितना', 'कितने', 'कितनी',
      '多少', '几次', '数到哪'),
    statusW: AW('كم'),
    reset: A('اعد ضبط', 'إعادة ضبط', 'اعد تعيين', 'إعادة تعيين', 'إعادة التعيين', 'أعد التعيين', 'تصفير', 'atur ulang',
      'setel ulang', 'nolkan', 'kembali ke nol', 'रीसेट', 'शून्य कर', 'जीरो कर', 'ज़ीरो', '重置', '清零', '归零', '重新计数'),
    resetW: AW('صفر', 'صفّر'),
    decrement: A('أنقص', 'انقص', 'نقص', 'اطرح', 'تراجع', 'kurangi', 'kurang satu', 'mundur', 'घटाओ', 'घटा दो', 'कम करो',
      'कम कर दो', 'एक कम', '减', '撤销', '退一'),
    target: A('الهدف', 'هدف', 'sasaran', 'लक्ष्य', 'टारगेट', '目标'),
    noTarget: A('ألغ', 'احذف', 'ازل', 'أزل', 'بدون', 'hapus', 'tanpa', 'हटाओ', 'हटा दो', 'हटा', '取消', '删除', '去掉', '清除', '不要'),
    setCount: A('اجعل العداد', 'اجعل العدد', 'اضبط العداد', 'اضبط العدد', 'عين العداد', 'غير العداد', 'ضع العداد',
      'العداد إلى', 'العداد على', 'أوصله إلى', 'أوصل العداد', 'انقله إلى', 'خذه إلى',
      'पर ले जाओ', 'तक ले जाओ', 'पर पहुंचाओ', 'तक पहुंचाओ', 'पर लाओ', 'तक लाओ',
      '设为', '设置为', '设成', '调到', '改为', '改成', '跳到', '计数到', '变成'),
    setCountId: /(jadikan|atur|setel|ubah) (hitungan|penghitung|angka)|hitungan (jadi|ke|menjadi)|(bawa|naikkan|majukan|lompat) (ke|sampai)/,
    setCountHi: [A('गिनती', 'काउंटर'), A('करो', 'कर दो', 'करें', 'सेट')],
    increment: A('बढ़ाओ', 'बढ़ा दो', 'जोड़ो', 'गिनो', '加', '增加'),
    incrementW: AW('زد', 'زود', 'أضف', 'زيادة', 'ارفع', 'tambah', 'tambahkan', 'hitung', 'naikkan'),
    theme: A('السمة', 'الثيم', 'ثيم', 'اللون', 'थीम', 'रंग', '主题', '皮肤', '颜色'),
    prev: A('السابق', 'sebelumnya', 'पिछल', 'पहले वाल', '上一', '前一', '上个'),
    design: A('المظهر', 'العرض', 'tampilan', 'रूप', 'व्यू', '外观', '视图', '样式'),
    // words around a dhikr name in "start X": removed before matching the name
    selectVerbs: A('ابدأ', 'افتح', 'اختر', 'انتقل إلى', 'اذهب إلى', 'شغل', 'शुरू करो', 'शुरू करें', 'शुरू', 'खोलो', 'चुनो', 'पर जाओ',
      '开始', '打开', '选择', '切换到', '切换'),
    selectVerbsW: AW('الذكر', 'ذكر', 'ज़िक्र', 'mulai', 'buka', 'pilih', 'pindah', 'ganti', 'ke'),
    wake: A('الذاكر', 'ذاكر', 'ديكرر', 'धिकरर', '迪克尔')
  };
  // pages and themes by substring, in check order (stat/settings before counter:
  // Arabic "الإعدادات" must not be read as "العداد")
  const TAB_SUB = [
    ['stat', ['الإحصائيات', 'إحصائيات', 'الاحصاءات', 'statistik', 'आँकड़े', 'सांख्यिकी', 'स्टैटिस्टिक्स', '统计', '数据']],
    ['ayar', ['الإعدادات', 'إعدادات', 'pengaturan', 'setelan', 'सेटिंग', '设置']],
    ['kutup', ['الأذكار', 'أذكاري', 'مكتبتي', 'المكتبة', 'daftar zikir', 'daftar dzikir', 'pustaka', 'लाइब्रेरी', 'ज़िक्र सूची',
      'ज़िक्रों', 'अज़कार', '我的库', '赞念列表', '列表']],
    ['sayac', ['العداد', 'penghitung', 'काउंटर', '计数器', '计数页', '首页', '主页']]
  ].map(([id, w]) => [id, A(...w)]);
  const THEME_SUB = [
    ['nocturne', ['الليل', 'ليلي', 'malam', 'gelap', 'रात', '夜']],
    ['okyanus', ['المحيط', 'محيط', 'samudra', 'lautan', 'समुद्र', '海洋']],
    ['zumrut', ['الزمرد', 'زمرد', 'zamrud', 'पन्ना', '翡翠', '祖母绿']],
    ['kehribar', ['الكهرمان', 'كهرمان', 'ambar', 'कहरुबा', 'एम्बर', '琥珀']],
    ['yakut', ['الياقوت', 'ياقوت', 'rubi', 'माणिक', '红宝石']],
    ['gul', ['الورد', 'وردي', 'mawar', 'गुलाब', '玫瑰']],
    ['lavanta', ['الخزامى', 'لافندر', 'lavender', 'लैवेंडर', '薰衣草']],
    ['kum', ['الرمل', 'رملي', 'pasir', 'रेत', '沙']],
    ['buz', ['الجليد', 'جليد', 'बर्फ', '冰']]
  ].map(([id, w]) => [id, A(...w)]);
  const DESIGN_SUB = [['tespih', A('مسبحة', 'سبحة', 'tasbih', 'तस्बीह', 'माला', '念珠', '赞珠')]];
  const pickSub = (s, table) => { for (const [id, re] of table) if (re.test(s)) return id; return null; };

  // "rename" in the other languages -> the new name's normalised words, '' for none, null if not a rename
  const N = x => norm(x);
  const RN = [
    new RegExp('^(?:(?:غير|بدل|عدل) (?:اسم الذكر|الاسم|اسمه)|(?:اعد|اعاده) (?:تسميه|تسميته)(?: الذكر)?)(?: (?:الي|ل|ب) (.+))?$'),
    /^(?:ganti|ubah) nama(?: (?:dzikir|zikir|ini))?(?: (?:menjadi|jadi|ke) (.+))?$/,
    new RegExp('^(?:' + N('ज़िक्र') + ' का )?' + N('नाम बदलकर') + ' (.+) (?:' + alt(['करो', 'कर दो', 'रखो', 'रख दो']) + ')$'),
    new RegExp('^(?:' + N('ज़िक्र') + ' का )?' + N('नाम') + ' (?:' + alt(['बदलो', 'बदलें', 'बदल दो']) + ')()$'),
    new RegExp('^(?:' + N('ज़िक्र') + ' का )?' + N('नाम') + ' (.+) (?:' + alt(['रखो', 'रख दो', 'करो', 'कर दो']) + ')$'),
    /^(?:重命名|改名|更改名称|修改名称|把名字改|名字改|名称改)(?:为|成|叫)? ?(.*)$/
  ];
  function mlRename(s) {
    for (const re of RN) { const m = re.exec(s); if (m) return (m[1] || '').trim(); }
    return null;
  }

  // words that only frame a command and must not leak into a new dhikr's name
  const FILLER = new Set(('yeni zikir sayac sayaci baslat basla ac olustur ekle olsun kadar hedef hedefi hedefli adi adinda ' +
    'isimli tane kez defa kere lutfen bir new dhikr zikr counter start create add with target named called up to times please to a an the ' +
    'icin ile zikri zikire zikrini zikir dzikir baru kali sampai hingga target').split(' ').concat(
    ['ذكر', 'جديد', 'مرة', 'مرات', 'الى', 'الي', 'बार', 'तक', 'नया', 'ज़िक्र'].map(norm)));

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
  const TIMES = AX('مرة', 'مرات', 'बार', '次', '遍');
  const ONE_ART = new RegExp('^(bir|' + norm('एक') + ')$');
  // a number that is a target: prefer one followed by "kadar"/"hedef"/"times",
  // otherwise the largest number in the clause ("bir" alone is usually the article)
  function targetIn(s) {
    const toks = s.split(' ');
    const nums = findNumbers(s);
    if (!nums.length) return null;
    const ctx = nums.find(n => /^(kadar|hedef|hedefli|kez|kere|defa|tane|times|olsun|kali)$/.test(toks[n.end] || '') || TIMES.test(toks[n.end] || '') ||
      /^(hedef|hedefi|target|to)$/.test(toks[n.start - 1] || ''));
    if (ctx) return ctx.value;
    const real = nums.filter(n => !(n.value === 1 && n.end - n.start === 1 && ONE_ART.test(toks[n.start])));
    if (!real.length) return null;
    return real.reduce((a, b) => (b.value > a.value ? b : a)).value;
  }
  function stripNumbers(s) {
    const toks = s.split(' ');
    const keep = toks.map(() => true);
    for (const n of findNumbers(s)) {
      if (n.value === 1 && ONE_ART.test(toks[n.start])) continue;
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
    const on = has(s, W('ac|aktif et|baslat|etkinlestir|on|enable|turn on|start|calistir')) || has(s, ML.on) || has(s, ML.onW);
    const off = has(s, W('kapat|kapa|durdur|devre disi|off|disable|turn off|stop|bitir')) || has(s, ML.off) || has(s, ML.offW);

    // --- stop everything / close app
    if (has(s, /^(dur|durdur|stop|tamam|yeter|bekle|sus|kes|cancel|iptal)$/) || has(s, ML.stop)) return [{ type: 'stop' }];
    if (has(s, /(uygulamayi|uygulama|app|application) ?(kapat|kapa|close|exit|cik)|^cikis$|^exit$/) || has(s, ML.closeApp)) return [{ type: 'closeApp' }];
    if (has(s, /dinlemeyi (birak|kapat|durdur)|stop listening|mikrofonu kapat/)) return [{ type: 'stopListening' }];

    // --- voice features on/off
    if (has(s, /(sesle|sesli) (sayma|sayim|sayac)|voice count|sesle say/) || has(s, ML.voiceCount)) return [{ type: 'voiceCount', on: !off }];
    if (has(s, /seslendir|okumay|oku$|zikri oku|narrat|read aloud|recit/) || has(s, ML.narrate)) return [{ type: 'narrate', on: !off }];
    if (has(s, /ses ayarlari|sesli kontrol|voice settings|ses panel/)) return [{ type: 'openVoicePanel' }];

    // --- queries
    if (has(s, /kac oldu|kacta|kac tane|kac kaldi|ne kadar kaldi|how many|count is|what s the count|whats the count|kalan/) || has(s, ML.status) || has(s, ML.statusW)) return [{ type: 'speakStatus' }];

    // --- rename the active dhikr ("zikir başlığını değiştir", "adını Salavat yap", "rename to X")
    const rn = /(^| )(zikr?in |zikri |zikir |sayacin )?(basligini|basligi|baslik|adini|adi|ismini|ismi|ad|isim)( (.+?))? ?(degistir|yap|olsun|olarak degistir|olarak kaydet|koy|guncelle)$/.exec(s) ||
      /^(rename|change the name|change name)( (to|it to) (.+))?$/.exec(s);
    const mlPart = rn ? null : mlRename(s);
    if (rn || mlPart != null) {
      const part = rn ? (rn[5] || rn[4] || '').replace(/ olarak$/, '').trim() : mlPart;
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
    if (has(s, /sifirla|sifira|reset|temizle|basa al/) || has(s, ML.reset) || has(s, ML.resetW)) return [{ type: 'reset' }];
    if (has(s, /geri al|bir azalt|eksilt|azalt|undo|minus|bir dus|geri git/) || has(s, ML.decrement)) {
      const n = targetIn(s);
      return [{ type: 'decrement', n: n && n > 1 ? n : 1 }];
    }
    if (has(s, /hedef|target|goal/) || has(s, ML.target)) {
      const n = targetIn(s);
      if (has(s, /kaldir|sil|serbest|yok|remove|clear|none|free/) || has(s, ML.noTarget)) return [{ type: 'setTarget', n: 0 }];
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
    if (findNumbers(s).length && (has(s, ML.setCount) || has(s, ML.setCountId) || ML.setCountHi.every(re => has(s, re)))) {
      const n = targetIn(s);
      if (n != null) return [{ type: 'setCount', n }];
    }
    if (has(s, W('say|artir|ekle|arttir|add|count|plus|bir daha')) || has(s, ML.increment) || has(s, ML.incrementW)) {
      const n = targetIn(s);
      if (!has(s, /geri say|count ?down/)) return [{ type: 'increment', n: n || 1 }];
    }

    // --- mode
    if (has(s, /geri say|asagi say|count ?down|countdown|geriye/)) return [{ type: 'mode', mode: 'down' }];
    if (has(s, /yukari say|ileri say|count ?up/)) return [{ type: 'mode', mode: 'up' }];

    // --- theme ("amber temasına geç", "sonraki tema", "temayı değiştir")
    if (has(s, /tema|theme|renk|color|colour/) || has(s, ML.theme) || pickWord(s, THEME_WORDS) && has(s, /gec|yap|sec|switch|change|use/)) {
      const id = pickWord(s, THEME_WORDS) || pickSub(s, THEME_SUB) || (ctx && ctx.themeLabels ? matchLabel(s, ctx.themeLabels) : null);
      if (id) return [{ type: 'theme', id }];
      if (has(s, /onceki|previous|geri/) || has(s, ML.prev)) return [{ type: 'theme', step: -1 }];
      return [{ type: 'theme', step: 1 }];
    }

    // --- design / view ("görünümü değiştir", "tespih görünümü")
    if (has(s, /gorunum|tasarim|design|view|stil|style|gorunus/) || has(s, ML.design) || pickWord(s, DESIGN_WORDS) || pickSub(s, DESIGN_SUB)) {
      const id = pickWord(s, DESIGN_WORDS) || pickSub(s, DESIGN_SUB);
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
    const tab = pickWord(s, TAB_WORDS) || pickSub(s, TAB_SUB);
    if (tab) return [{ type: 'tab', id: tab }];
    if (has(s, /sonraki sayfa|ileri|next page|sagdaki/)) return [{ type: 'tab', step: 1 }];
    if (has(s, /onceki sayfa|previous page|soldaki/)) return [{ type: 'tab', step: -1 }];

    // --- start a dhikr by name ("Sübhanallah'ı başlat", "start Allahu Akbar")
    if (zikirs.length) {
      const bare = s.replace(W('baslat|basla|ac|sec|gec|start|open|select|switch to|zikrine|zikrini'), ' ')
        .replace(new RegExp(ML.selectVerbs.source, 'g'), ' ').replace(new RegExp(ML.selectVerbsW.source, 'g'), ' ');
      const name = nameFrom(bare.replace(/\s+/g, ' ').trim());
      const z = name ? bestMatch(name, zikirs, x => x.name, 0.78) : null;
      if (z) {
        const cmd = { type: 'selectZikir', id: z.id, name: z.name };
        const n = targetIn(s);
        if (n != null && (has(s, /kadar|hedef|target|times|kez|kere|kali|sampai/) || has(s, ML.target) || has(s, A('حتى', 'إلى', 'तक', '到')))) cmd.target = n;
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
    let s = norm(text).replace(/^(zikirci|dhikrer|hey zikirci|ok zikirci|tamam zikirci)\b ?/, '');
    // the wake word as a non-Latin recogniser may spell it
    s = s.replace(new RegExp('^(' + ML.wake.source + ') ?'), '');
    // Chinese has no spaces: give its "then" words room so SPLIT sees them
    s = s.replace(/(然后|接着|并且)/g, ' $1 ').replace(/\s+/g, ' ').trim();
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
