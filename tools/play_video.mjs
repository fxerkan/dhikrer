// ~30 s landscape preview video (1920x1080, 30 fps) from the real app, for the Play listing (YouTube link).
//   node tools/play_video.mjs en|tr <out.mp4>      needs ffmpeg, puppeteer-core, @sparticuz/chromium (or CHROME)
// No music on purpose: only the soft tap sound that the app itself makes.
import fs from 'fs';
import http from 'http';
import path from 'path';
import { execFileSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(process.env.MODULES ? process.env.MODULES + '/x.js' : ROOT + '/x.js');
const puppeteer = (await import(req.resolve('puppeteer-core'))).default;
let exe = process.env.CHROME, args = ['--no-sandbox', '--hide-scrollbars'];
if (!exe) { const c = (await import(req.resolve('@sparticuz/chromium'))).default; exe = await c.executablePath(); args = c.args; }
const APP = path.join(ROOT, 'android/app/src/main/assets/app');
const [lang = 'en', OUT = `/tmp/dhikrer-${lang}.mp4`] = process.argv.slice(2);
const TMP = fs.mkdtempSync('/tmp/play-video-'), FPS = 30, PORT = 8800 + (lang === 'tr' ? 1 : 0);

const N = { tr: ['Sübhanallah', 'Elhamdülillah', 'Allahu Ekber', 'Estağfirullah', 'La ilahe illallah'], en: ['Subhanallah', 'Alhamdulillah', 'Allahu Akbar', 'Astaghfirullah', 'La ilaha illallah'] }[lang];
const T = {
  en: { brand: 'Dhikrer', intro: 'Ad-free tasbih counter', c: [['Tap and count', 'Beads, rings and big buttons'], ['Volume keys count too', 'Even with the screen off'], ['Say it and it counts', 'Hands-free voice counting'], ['Reach your goal', '33, 66, 99 or your own number'], ['On your watch too', 'Syncs with your Wear OS watch'], ['Make it yours', '10 themes, 3 counter styles'], ['See your progress', 'Heatmap and statistics']], end: 'No ads. No account. Works offline.' },
  tr: { brand: 'Zikirci', intro: 'Reklamsız zikirmatik', c: [['Dokun ve say', 'Tespih, halka ve büyük düğmeler'], ['Ses tuşuyla da sayar', 'Ekran kapalıyken bile'], ['Söyle, kendisi saysın', 'Dokunmadan, sesle sayma'], ['Hedefine ulaş', '33, 66, 99 ya da kendi sayın'], ['Saatinde de zikir çek', 'Wear OS saatinle eşitlenir'], ['Kendi zevkine göre', '10 tema, 3 sayaç görünümü'], ['İlerlemeni gör', 'Isı haritası ve istatistikler']], end: 'Reklam yok. Hesap yok. İnternetsiz çalışır.' }
}[lang];

// scene: [seconds, accent, kind, key, from, to]
const S = [[2.6, '#9184d9', 'intro'], [4.4, '#2ec896', 'count', 'beads', 88, 99], [3.8, '#9184d9', 'count', 'classic', 41, 47], [4, '#f0b05c', 'count', 'voice', 7, 11], [4, '#ef5b6b', 'count', 'goal', 25, 33], [3.4, '#e0526a', 'watch'], [3.8, '#d68cd6', 'themes'], [3.4, '#56b6d8', 'stats'], [3, '#9184d9', 'end']];
const LOOK = { beads: ['zumrut', 'tespih', 1, 99], classic: ['nocturne', 'klasik', 2, 99], voice: ['kehribar', 'klasik', 1, 33], goal: ['yakut', 'tespih', 3, 33] };
const THEMES = [['gul', 'birlesik'], ['buz', 'klasik'], ['kum', 'tespih'], ['zumrut', 'klasik'], ['nocturne', 'tespih']];

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.woff2': 'font/woff2' };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(q.url.split('?')[0]), f = u.startsWith('/_tmp/') ? path.join(TMP, u.slice(6)) : u.startsWith('/_root/') ? path.join(ROOT, u.slice(7)) : path.join(APP, u);
  fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : d); });
});
await new Promise(r => srv.listen(PORT, r));
const U = `http://localhost:${PORT}`, wait = ms => new Promise(r => setTimeout(r, ms));
const st = (theme, design, id, target, count, more = {}) => ({ lang, tab: 'sayac', theme, design, activeId: id, showRemaining: true, zikirs: N.map((name, i) => ({ id: i + 1, name, target: i + 1 === id ? target : 33, count: i + 1 === id ? count : [47, 22, 66, 12, 30][i], cat: 'daily', sound: 'soft', vib: { on: true, style: 'kisa', str: 'orta' } })), ...more });

const b = await puppeteer.launch({ args, executablePath: exe, headless: 'shell' });
const g = await b.newPage(); await g.setViewport({ width: 400, height: 830, deviceScaleFactor: 1.6 });
const cap = async (name, s, again, counts) => {
  const boot = await g.evaluateOnNewDocument(x => { localStorage.clear(); localStorage.setItem('zikirci-v1', x); }, JSON.stringify(s));
  await g.goto(U + '/app.html'); await wait(2400);
  if (!counts) await g.screenshot({ path: `${TMP}/${name}.png` });
  else for (let n = counts[0]; n <= counts[1]; n++) {
    await g.evaluate((id, n) => window.__zkApp.setState(o => ({ zikirs: o.zikirs.map(z => z.id === id ? { ...z, count: n } : z) })), s.activeId, n);
    await wait(380); await g.screenshot({ path: `${TMP}/${name}-${n}.png` });
  }
  await g.removeScriptToEvaluateOnNewDocument(boot.identifier);
};
for (const [, , kind, key, from, to] of S) if (kind === 'count') await cap(key, st(...LOOK[key], from), 0, [from, to]);
for (const [i, [t, d]] of THEMES.entries()) await cap('t' + i, st(t, d, 1, 99, 33 + i * 9));
const logs = [], base = Date.now() - 36e5;
for (let d = 0; d < 180; d++) for (let i = 0, m = 14 + (d * 7919) % 41 + (d < 7 ? 40 : 0); i < m; i++) logs.push([base - d * 864e5 - (i * 400009) % 3e7, 1 + (i + d) % 5]);
await cap('stats', st('okyanus', 'klasik', 1, 99, 9241, { tab: 'stat', statRange: 'weekly', logs: logs.sort((x, y) => x[0] - y[0]) }));

const css = (() => { for (const x of fs.readdirSync(path.join(APP, '_ds'))) for (const f of fs.readdirSync(path.join(APP, '_ds', x))) if (f.endsWith('.css')) return `_ds/${x}/${f}`; })();
let t0 = 0, c = 0; const ticks = [];
const scenes = S.map(([d, a, kind, key, from, to]) => {
  const s = { t: t0, d, a, kind, key, from, to, x: /intro|end/.test(kind) ? null : T.c[c++] };
  if (kind === 'count') { s.step = (d - 1.1) / (to - from); for (let i = 1; i <= to - from; i++) ticks.push(t0 + .5 + s.step * i); }
  t0 += d; return s;
});
fs.writeFileSync(`${TMP}/v.html`, `<!doctype html><meta charset=utf-8><link rel=stylesheet href="${U}/${css}"><style>*{box-sizing:border-box;margin:0}html body{width:1920px;height:1080px;overflow:hidden;background:#12131f;color:#fff;font-family:Archivo,sans-serif;position:relative}
.s{position:absolute;inset:0;visibility:hidden}.tx{position:absolute;left:150px;top:0;height:1080px;width:860px;display:flex;flex-direction:column;justify-content:center}
body h1{color:#fff;font-family:inherit;font-size:112px;line-height:1.08;font-weight:800;letter-spacing:-2px;text-wrap:balance}body p{max-width:none;font-size:46px;line-height:1.35;color:#dcdcf0;margin-top:30px;font-weight:500}
.ph{position:absolute;width:490px;height:1000px;border:12px solid #05060c;border-radius:74px;overflow:hidden;background:#000;box-shadow:0 40px 120px #000a,0 0 0 3px #ffffff30}.ph img{position:absolute;inset:0;width:100%;visibility:hidden}.c{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.tap{position:absolute;border-radius:50%;border:8px solid #fff;width:150px;height:150px;margin:-75px 0 0 -75px;opacity:0}</style>
${scenes.map((s, i) => {
  const bg = `background:radial-gradient(1100px 800px at 85% 10%,${s.a}66,transparent 70%),radial-gradient(900px 800px at 0% 100%,${s.a}38,transparent 70%),#12131f`, tx = s.x ? `<div class=tx><h1>${s.x[0]}</h1><p>${s.x[1]}</p></div>` : '';
  let h = '';
  if (!s.x) h = `<div class=c><img src="${U}/_root/store/shared/store-icon-512.png" style="width:270px;border-radius:62px;box-shadow:0 30px 90px #000a"><h1 style="margin-top:44px">${T.brand}</h1><p>${s.kind === 'end' ? T.end : T.intro}</p></div>`;
  if (s.kind === 'count') { let im = ''; for (let n = s.from; n <= s.to; n++) im += `<img data-n=${n} src="${U}/_tmp/${s.key}-${n}.png">`; h = `<div class="ph mv" style="left:1205px;top:40px">${im}</div>` + (s.key === 'classic' ? `<div class=vk style="position:absolute;left:1183px;top:255px;width:20px;height:130px;border-radius:10px;background:${s.a}"></div>` : s.key === 'voice' ? `<div class=wv style="position:absolute;left:1080px;top:790px;width:740px;height:150px;border-radius:75px;background:#fff;color:#1b1c2b;display:flex;align-items:center;justify-content:center;gap:28px;font-size:52px;font-weight:800;box-shadow:0 30px 80px #000c"><span style="display:flex;gap:9px;align-items:center;height:100px">${'<i style="width:11px;border-radius:6px;background:#d98a1e"></i>'.repeat(6)}</span>${N[0]}</div>` : `<div class=tap style="left:1450px;top:530px"></div>`); }
  if (s.kind === 'watch') h = `<img class=mv src="${U}/_root/docs/assets/watch/framed/wearos-counter-ruby.png" style="position:absolute;left:1010px;top:60px;width:660px;filter:drop-shadow(0 40px 60px #000b)"><img class=mv src="${U}/_root/docs/assets/watch/framed/wearos-beads.png" style="position:absolute;left:1480px;top:420px;width:420px;filter:drop-shadow(0 40px 60px #000b)">`;
  if (s.kind === 'themes') h = `<div class="ph mv" style="left:1205px;top:40px">${THEMES.map((_, k) => `<img data-n=${k} src="${U}/_tmp/t${k}.png">`).join('')}</div>`;
  if (s.kind === 'stats') h = `<div class="ph mv" style="left:1205px;top:40px"><img data-n=0 src="${U}/_tmp/stats.png"></div>`;
  return `<div class=s id=s${i} style="${bg}">${tx}${h}</div>`;
}).join('')}
<script>const S=${JSON.stringify(scenes)},E=x=>{x=Math.max(0,Math.min(1,x));return 1-(1-x)**3};
window.seek=t=>{S.forEach((s,i)=>{const e=document.getElementById('s'+i),u=t-s.t,last=i==S.length-1;if(u<0||(u>=s.d+.3&&!last)){e.style.visibility='hidden';return}e.style.visibility='visible';e.style.zIndex=i;e.style.opacity=i?E(u/.3):1;
const k=E(u/.6);e.querySelectorAll('.tx,.c').forEach(x=>x.style.transform='translateY('+(1-k)*50+'px)');e.querySelectorAll('.mv').forEach((x,j)=>x.style.transform='translateY('+(1-E((u-j*.12)/.7))*140+'px) scale('+(1+.006*u)+')');
let n=null,v=0;if(s.kind=='count'){const q=(u-.5)/s.step;n=Math.max(s.from,Math.min(s.to,s.from+Math.floor(q+1e-6)));v=q>=1&&q<s.to-s.from+1?(q-Math.floor(q+1e-6))*s.step:9;}
if(s.kind=='themes')n=Math.min(4,Math.floor(u/(s.d/5)));if(s.kind=='stats')n=0;
if(n!==null)e.querySelectorAll('.ph img').forEach(x=>x.style.visibility=+x.dataset.n==n?'visible':'hidden');
const p=e.querySelector('.tap');if(p){const w=Math.max(0,1-v/.32);p.style.opacity=.75*w;p.style.transform='scale('+(.6+.9*(1-w))+')'}
const vk=e.querySelector('.vk');if(vk){const w=Math.max(0,1-v/.35);vk.style.boxShadow='0 0 '+(20+80*w)+'px '+(4+22*w)+'px '+s.a;vk.style.transform='translateX('+6*w+'px)'}
e.querySelectorAll('.wv i').forEach((x,j)=>x.style.height=(22+70*Math.abs(Math.sin(u*7+j*1.3)*Math.sin(u*2.1+j)))+'px');})}</script>`);

// frames, in parallel pages
const total = Math.round(t0 * FPS), W = 3; await g.close();
await Promise.all([...Array(W)].map(async (_, w) => {
  const p = await b.newPage(); await p.setViewport({ width: 1920, height: 1080 });
  await p.goto(`${U}/_tmp/v.html`, { waitUntil: 'networkidle0' }); await p.evaluate(() => Promise.all([document.fonts.ready, ...[...document.images].map(i => i.decode())]));
  for (let f = Math.floor(total * w / W); f < Math.floor(total * (w + 1) / W); f++) { await p.evaluate(t => window.seek(t), f / FPS); await p.screenshot({ path: `${TMP}/f${String(f).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 93, optimizeForSpeed: true }); }
}));
await b.close(); srv.close();
// the soft tap: a short decaying sine, as in the app
const SR = 44100, pcm = new Float64Array(Math.ceil(t0 * SR));
for (const t of ticks) for (let i = 0; i < SR * .09; i++) { const k = Math.floor(t * SR) + i; if (k < pcm.length) pcm[k] += .3 * Math.sin(2 * Math.PI * 620 * i / SR) * Math.exp(-i / SR * 55); }
fs.writeFileSync(`${TMP}/a.raw`, Buffer.from(Int16Array.from(pcm, v => Math.max(-1, Math.min(1, v)) * 32767).buffer));
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', FPS, '-i', `${TMP}/f%05d.jpg`, '-f', 's16le', '-ar', SR, '-ac', 1, '-i', `${TMP}/a.raw`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', 18, '-preset', 'veryfast', '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', OUT].map(String));
fs.rmSync(TMP, { recursive: true }); console.log(OUT, t0.toFixed(1) + ' s');
