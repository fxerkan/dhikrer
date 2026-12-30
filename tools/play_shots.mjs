// Google Play phone screenshots (1080x1920) and feature graphics (1024x500), with captions, per language.
// Renders the real app in headless Chrome, then a caption page around it.
//   npm i --no-save puppeteer-core @sparticuz/chromium   (or CHROME=/path/to/chrome)
//   node tools/play_shots.mjs [lang ...]                 -> store/android/play/<lang>/N.jpg, feature.jpg
// Arabic and Hindi need a font on the machine (Noto Sans Arabic / Devanagari).
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(process.env.MODULES ? process.env.MODULES + '/x.js' : ROOT + '/x.js');
const puppeteer = (await import(req.resolve('puppeteer-core'))).default;
let exe = process.env.CHROME, args = ['--no-sandbox', '--hide-scrollbars'];
if (!exe) { const c = (await import(req.resolve('@sparticuz/chromium'))).default; exe = await c.executablePath(); args = c.args; }
const APP = path.join(ROOT, 'android/app/src/main/assets/app');
const TMP = fs.mkdtempSync('/tmp/play-shots-');

const NAMES = {
  tr: ['Sübhanallah', 'Elhamdülillah', 'Allahu Ekber', 'Estağfirullah', 'La ilahe illallah', 'Salavat'],
  en: ['Subhanallah', 'Alhamdulillah', 'Allahu Akbar', 'Astaghfirullah', 'La ilaha illallah', 'Salawat'],
  ar: ['سبحان الله', 'الحمد لله', 'الله أكبر', 'أستغفر الله', 'لا إله إلا الله', 'الصلاة على النبي'],
  id: ['Subhanallah', 'Alhamdulillah', 'Allahu Akbar', 'Astaghfirullah', 'La ilaha illallah', 'Sholawat'],
  hi: ['सुब्हान अल्लाह', 'अल्हम्दुलिल्लाह', 'अल्लाहु अकबर', 'अस्तग़फ़िरुल्लाह', 'ला इलाहा इल्लल्लाह', 'दुरूद शरीफ़']
};
const BRAND = { tr: 'Zikirci', en: 'Dhikrer', ar: 'الذّاكِر', id: 'Dhikrer', hi: 'Dhikrer' };
const FEATURE = {
  tr: ['Reklamsız zikirmatik', 'Dokun, söyle ya da ses tuşuna bas'], en: ['Ad-free tasbih counter', 'Tap, speak or press a volume key'],
  ar: ['مسبحة إلكترونية بلا إعلانات', 'المس أو انطق أو اضغط زر الصوت'], id: ['Tasbih digital tanpa iklan', 'Ketuk, ucapkan, atau tekan tombol volume'],
  hi: ['बिना विज्ञापन की तस्बीह', 'टैप करें, बोलें या वॉल्यूम बटन दबाएँ']
};
// screen(s), accent, captions
const SHOTS = [
  { s: ['beads'], a: '#2ec896', t: { tr: ['Reklamsız zikirmatik', 'Dokun ve say. İnternetsiz çalışır.'], en: ['Ad-free tasbih counter', 'Tap and count. Works offline.'], ar: ['مسبحة إلكترونية بلا إعلانات', 'المس وعُدّ، ودون إنترنت'], id: ['Tasbih digital tanpa iklan', 'Ketuk dan hitung. Bisa offline.'], hi: ['बिना विज्ञापन की तस्बीह', 'टैप करें और गिनें। इंटरनेट ज़रूरी नहीं।'] } },
  { s: ['classic'], a: '#9184d9', key: 1, t: { tr: ['Ses tuşuyla say', 'Ekran kapalıyken bile'], en: ['Count with volume keys', 'Even with the screen off'], ar: ['عُدّ بأزرار الصوت', 'حتى والشاشة مغلقة'], id: ['Hitung dengan tombol volume', 'Bahkan saat layar mati'], hi: ['वॉल्यूम बटन से गिनें', 'स्क्रीन बंद हो तब भी'] } },
  { s: ['voice'], a: '#f0b05c', wave: 1, t: { tr: ['Söyle, kendisi saysın', 'Sesle sayma'], en: ['Say it and it counts', 'Hands-free voice counting'], ar: ['انطق الذكر وهو يعدّ', 'العدّ بالصوت دون لمس'], id: ['Ucapkan, langsung terhitung', 'Hitung dengan suara'], hi: ['बोलें, गिनती अपने आप', 'आवाज़ से गिनें'] } },
  { s: ['goal'], a: '#ef5b6b', t: { tr: ['33, 66, 99 tesbihat', 'Her zikre ayrı hedef'], en: ['Goals of 33, 66 and 99', 'A target for every dhikr'], ar: ['أهداف 33 و66 و99', 'هدف مستقل لكل ذكر'], id: ['Target 33, 66, dan 99', 'Target untuk setiap dzikir'], hi: ['33, 66 और 99 के लक्ष्य', 'हर ज़िक्र का अलग लक्ष्य'] } },
  { watch: ['wearos-counter-ruby', 'wearos-beads'], a: '#e0526a', t: { tr: ['Saatinde de zikir çek', 'Wear OS saatinle eşitlenir'], en: ['On your watch too', 'Syncs with your Wear OS watch'], ar: ['على ساعتك أيضًا', 'مزامنة مع ساعة Wear OS'], id: ['Juga di jam tangan', 'Sinkron dengan jam Wear OS'], hi: ['घड़ी पर भी', 'Wear OS घड़ी के साथ सिंक'] } },
  { s: ['rose', 'ice', 'sand'], a: '#d68cd6', t: { tr: ['Kendi zevkine göre', '10 tema, 3 sayaç görünümü'], en: ['Make it yours', '10 themes, 3 counter styles'], ar: ['صمّمه على ذوقك', '10 سمات و3 أنماط للعدّاد'], id: ['Atur sesuai selera', '10 tema, 3 gaya penghitung'], hi: ['अपनी पसंद से सजाएँ', '10 थीम, 3 तरह के काउंटर'] } },
  { s: ['stats'], a: '#56b6d8', t: { tr: ['İlerlemeni gör', 'Isı haritası ve istatistikler'], en: ['See your progress', 'Heatmap and statistics'], ar: ['تابع تقدّمك', 'خريطة حرارية وإحصاءات'], id: ['Lihat perkembanganmu', 'Peta aktivitas dan statistik'], hi: ['अपनी प्रगति देखें', 'हीटमैप और आँकड़े'] } },
  { s: ['list'], a: '#96a4e0', t: { tr: ['Tüm zikirlerin tek yerde', 'Reklam yok, hesap yok, takip yok'], en: ['All your dhikr in one place', 'No ads, no account, no tracking'], ar: ['كل أذكارك في مكان واحد', 'لا إعلانات ولا حساب ولا تتبّع'], id: ['Semua dzikir di satu tempat', 'Tanpa iklan, akun, dan pelacakan'], hi: ['सारे ज़िक्र एक जगह', 'न विज्ञापन, न अकाउंट, न ट्रैकिंग'] } }
];
export const SCREENS = {
  beads: { theme: 'zumrut', design: 'tespih', activeId: 1 }, classic: { theme: 'nocturne', design: 'klasik', activeId: 1 },
  voice: { theme: 'kehribar', design: 'klasik', activeId: 1 }, goal: { theme: 'yakut', design: 'tespih', activeId: 2 },
  rose: { theme: 'gul', design: 'birlesik', activeId: 1 }, ice: { theme: 'buz', design: 'klasik', counterShape: 'square', activeId: 2 }, sand: { theme: 'kum', design: 'tespih', activeId: 4 },
  stats: { theme: 'okyanus', tab: 'stat', statRange: 'weekly', heavy: 1 }, list: { theme: 'nocturne', tab: 'kutup' }
};
export function state(lang, k) {
  const { heavy, ...x } = SCREENS[k], n = NAMES[lang], c = heavy ? [9241, 8560, 11020, 6813, 7402, 5120] : [47, 22, 128, 66, 342, 40], tg = [99, 33, 0, 100, 1000, 100];
  const s = { lang, tab: 'sayac', zikirs: n.map((name, i) => ({ id: i + 1, name, target: tg[i], count: c[i], cat: i % 2 ? 'prayer' : 'daily', sound: 'soft', vib: { on: true, style: 'kisa', str: 'orta' }, pinned: !i })), activeId: 1, showRemaining: true, ...x };
  if (heavy) {
    s.logs = [];
    const base = Date.now() - 36e5;
    for (let d = 0; d < 180; d++) for (let i = 0, m = 14 + (d * 7919) % 41 + (d < 7 ? 40 : 0); i < m; i++) s.logs.push([base - d * 864e5 - (i * 400009) % 3e7, 1 + (i + d) % 5]);
    s.logs.sort((a, b) => a[0] - b[0]);
  }
  return s;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]), f = u.startsWith('/_tmp/') ? path.join(TMP, u.slice(6)) : u.startsWith('/_root/') ? path.join(ROOT, u.slice(7)) : path.join(APP, u);
  fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : d); });
});
await new Promise(r => srv.listen(8793, r));
const U = 'http://localhost:8793';
const wait = ms => new Promise(r => setTimeout(r, ms));

const CSS = (a, rtl) => `<!doctype html><meta charset=utf-8><link rel=stylesheet href="${U}/${font}"><style>*{box-sizing:border-box;margin:0}html body{width:1080px;height:1920px;overflow:hidden;position:relative;direction:${rtl ? 'rtl' : 'ltr'};
 font-family:Archivo,"Noto Sans Arabic","Noto Sans Devanagari",sans-serif;color:#fff;background:radial-gradient(900px 700px at 80% 0%,${a}66,transparent 70%),radial-gradient(900px 900px at 10% 100%,${a}40,transparent 70%),#12131f}
 body h1{color:#fff;font-family:inherit;font-size:96px;line-height:1.12;font-weight:800;letter-spacing:-1px;text-align:center;padding:92px 60px 0;text-wrap:balance}
 body p{max-width:none;font-size:46px;line-height:1.35;text-align:center;margin-top:24px;padding:0 60px;color:#dcdcf0;font-weight:500}
 .ph{position:absolute;border:14px solid #05060c;border-radius:86px;overflow:hidden;box-shadow:0 40px 120px #000a,0 0 0 3px #ffffff30;background:#000}.ph img{display:block;width:100%}</style>`;
const font = (() => { const d = '_ds'; for (const x of fs.readdirSync(path.join(APP, d))) for (const f of fs.readdirSync(path.join(APP, d, x))) if (f.endsWith('.css')) return `${d}/${x}/${f}`; return ''; })();

const langs = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(NAMES);
const b = await puppeteer.launch({ args, executablePath: exe, headless: 'shell' });
await Promise.all(langs.map(async lang => {
  const out = path.join(ROOT, 'store/android/play', lang); fs.mkdirSync(out, { recursive: true });
  const ctx = await b.createBrowserContext(), g = await ctx.newPage();
  await g.setViewport({ width: 400, height: 800, deviceScaleFactor: 2.2 });
  for (const k in SCREENS) {
    const boot = await g.evaluateOnNewDocument(s => { localStorage.clear(); localStorage.setItem('zikirci-v1', s); }, JSON.stringify(state(lang, k)));
    await g.goto(U + '/app.html'); await wait(2600);
    if (k === 'list') await g.addStyleTag({ content: '#zkv-fab,.zkv-fab,[id^=zkv-mic]{display:none!important}' });
    await g.screenshot({ path: `${TMP}/${lang}-${k}.png` });
    await g.removeScriptToEvaluateOnNewDocument(boot.identifier);
  }
  const page = async (html, w, h, file) => {
    fs.writeFileSync(`${TMP}/${lang}.html`, html); await g.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await g.goto(`${U}/_tmp/${lang}.html`, { waitUntil: 'networkidle0' }); await g.evaluate(() => document.fonts.ready); await g.screenshot({ path: file, type: 'jpeg', quality: 92 });
  };
  const img = k => `${U}/_tmp/${lang}-${k}.png`, rtl = lang === 'ar';
  for (const [i, x] of SHOTS.entries()) {
    const [h, p] = x.t[lang];
    let body = '';
    if (x.watch) body = x.watch.map((w, j) => `<img src="${U}/_root/docs/assets/watch/framed/${w}.png" style="position:absolute;width:${j ? 560 : 800}px;${j ? 'right:30px;top:1190px' : 'left:20px;top:470px'};filter:drop-shadow(0 40px 60px #000b)">`).join('');
    else if (x.s.length > 1) body = [[20, 760, -7], [560, 760, 7], [265, 600, 0]].map(([l, t, r], j) => `<div class=ph style="direction:ltr;width:${j < 2 ? 500 : 560}px;height:${j < 2 ? 1010 : 1130}px;left:${l}px;top:${t}px;transform:rotate(${r}deg);border-radius:66px"><img src="${img(x.s[(j + 1) % 3])}"></div>`).join('');
    else body = `<div class=ph style="direction:ltr;width:800px;height:1620px;left:140px;top:500px"><img src="${img(x.s[0])}"></div>`;
    if (x.key) body += `<div style="direction:ltr;position:absolute;left:118px;top:900px;width:26px;height:170px;border-radius:14px;background:${x.a};box-shadow:0 0 70px 20px ${x.a}"></div><div style="direction:ltr;position:absolute;left:22px;top:1100px;font-size:84px;font-weight:800;background:${x.a};border-radius:36px;padding:6px 26px;box-shadow:0 20px 50px #0009">+1</div>`;
    if (x.wave) body += `<div style="direction:${rtl ? 'rtl' : 'ltr'};position:absolute;left:70px;right:70px;top:1560px;height:210px;border-radius:105px;background:#fff;color:#1b1c2b;display:flex;align-items:center;justify-content:center;gap:34px;font-size:62px;font-weight:800;box-shadow:0 30px 80px #000c"><span style="display:flex;gap:10px;align-items:center">${[50, 96, 130, 78, 112, 44].map(v => `<i style="width:13px;height:${v}px;border-radius:7px;background:#d98a1e"></i>`).join('')}</span>${NAMES[lang][0]}</div>`;
    await page(CSS(x.a, rtl) + `<h1>${h}</h1><p>${p}</p>${body}`, 1080, 1920, `${out}/${i + 1}.jpg`);
  }
  await page(CSS('#9184d9', rtl).replace('width:1080px;height:1920px', 'width:1024px;height:500px') + `<div style="position:absolute;inset-inline-start:56px;top:0;height:500px;width:530px;display:flex;flex-direction:column;justify-content:center;text-align:start"><div style="font-size:40px;font-weight:700;color:#b7a9ec;margin-bottom:14px">${BRAND[lang]}</div><div style="font-size:60px;line-height:1.14;font-weight:800;text-wrap:balance">${FEATURE[lang][0]}</div><div style="font-size:29px;line-height:1.4;margin-top:20px;color:#dcdcf0">${FEATURE[lang][1]}</div></div>` +
    [['beads', 250, 64], ['classic', 40, 24]].map(([k, r, t]) => `<div class=ph style="direction:ltr;border-width:7px;border-radius:40px;width:236px;height:490px;${rtl ? 'left' : 'right'}:${r === 250 ? 210 : 24}px;top:${t}px"><img src="${img(k)}"></div>`).join(''), 1024, 500, `${out}/feature.jpg`);
  console.log(lang, 'ok'); await ctx.close();
}));
await b.close(); srv.close(); fs.rmSync(TMP, { recursive: true });
