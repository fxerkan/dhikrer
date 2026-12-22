// The phone app's 10 themes (same ids as the phone's `theme` in the sync snapshot), so the
// watch looks like the phone. Fourth copy of the palette: webapp-handoff/Zikirci.dc.html,
// android/wear/.../core/Themes.kt, ios/App/DhikrerWatch/Themes.swift. Keep them in step.
// shape = the phone's counter button shape for that theme (circle / soft / square).
var ALL = [
  { id: 'nocturne', bg: '#161826', surface: '#232532', accent: '#9184d9', dark: true, shape: 'soft' },
  { id: 'okyanus', bg: '#121a2b', surface: '#1c2639', accent: '#5b8ef2', dark: true, shape: 'soft' },
  { id: 'zumrut', bg: '#101b16', surface: '#1a281f', accent: '#3fc487', dark: true, shape: 'circle' },
  { id: 'kehribar', bg: '#1e1a11', surface: '#2a2416', accent: '#e8a33d', dark: true, shape: 'soft' },
  { id: 'yakut', bg: '#221319', surface: '#301c24', accent: '#e85464', dark: true, shape: 'circle' },
  { id: 'modernist', bg: '#f3f2f2', surface: '#eae9e9', accent: '#ec3013', dark: false, shape: 'square' },
  { id: 'gul', bg: '#fbf4f8', surface: '#f5e9ef', accent: '#e75a9e', dark: false, shape: 'circle' },
  { id: 'lavanta', bg: '#f4f2fa', surface: '#ebe7f4', accent: '#8f77dd', dark: false, shape: 'circle' },
  { id: 'kum', bg: '#f6f1e8', surface: '#ede5d6', accent: '#c1932f', dark: false, shape: 'square' },
  { id: 'buz', bg: '#eef3f7', surface: '#e2eaf1', accent: '#549bce', dark: false, shape: 'soft' }
];

var LANGS = ['tr', 'en', 'ar', 'id', 'hi', 'zh'];
var NAMES = {
  nocturne: ['Gece', 'Night', '\u0644\u064a\u0644', 'Malam', '\u0930\u093e\u0924', '\u591c\u8272'],
  okyanus: ['Okyanus', 'Ocean', '\u0645\u062d\u064a\u0637', 'Samudra', '\u0938\u093e\u0917\u0930', '\u6d77\u6d0b'],
  zumrut: ['Z\u00fcmr\u00fct', 'Emerald', '\u0632\u0645\u0631\u062f', 'Zamrud', '\u092a\u0928\u094d\u0928\u093e', '\u7fe1\u7fe0'],
  kehribar: ['Kehribar', 'Amber', '\u0643\u0647\u0631\u0645\u0627\u0646', 'Ambar', '\u0905\u0902\u092c\u0930', '\u7425\u73c0'],
  yakut: ['Yakut', 'Ruby', '\u064a\u0627\u0642\u0648\u062a', 'Delima', '\u092e\u093e\u0923\u093f\u0915', '\u7ea2\u5b9d\u77f3'],
  modernist: ['Modern', 'Modern', '\u062d\u062f\u064a\u062b', 'Modern', '\u0906\u0927\u0941\u0928\u093f\u0915', '\u73b0\u4ee3'],
  gul: ['G\u00fcl', 'Rose', '\u0648\u0631\u062f', 'Mawar', '\u0917\u0941\u0932\u093e\u092c', '\u73ab\u7470'],
  lavanta: ['Lavanta', 'Lavender', '\u062e\u0632\u0627\u0645\u0649', 'Lavender', '\u0932\u0948\u0935\u0947\u0902\u0921\u0930', '\u85b0\u8863\u8349'],
  kum: ['Kum', 'Sand', '\u0631\u0645\u0644', 'Pasir', '\u0930\u0947\u0924', '\u6c99\u8272'],
  buz: ['Buz', 'Ice', '\u062c\u0644\u064a\u062f', 'Es', '\u092c\u0930\u094d\u092b\u093c', '\u51b0\u84dd']
};

function find(id) { for (var i = 0; i < ALL.length; i++) if (ALL[i].id === id) return ALL[i]; return null; }

/** Watch choice wins; '' = follow the phone; unknown = nocturne (the phone's default). */
function resolve(phone, choice) {
  var t = find(choice || phone) || ALL[0];
  return {
    id: t.id, bg: t.bg, surface: t.surface, accent: t.accent, shape: t.shape,
    text: t.dark ? '#e9e9ed' : '#201e1d', muted: t.dark ? '#9a9bab' : '#6e6a68',
    // lite wearables have no shape objects: the counter button's corner radius in px for a 220px button
    radius: t.shape === 'circle' ? 110 : (t.shape === 'soft' ? 66 : 26)
  };
}

/** Settings cycle: follow phone ('') -> each theme -> follow phone. */
function next(choice) {
  for (var i = 0; i < ALL.length; i++) if (ALL[i].id === choice) return i === ALL.length - 1 ? '' : ALL[i + 1].id;
  return ALL[0].id;
}

function name(id, lang) {
  var n = NAMES[id], i = LANGS.indexOf(lang);
  return n ? n[i < 0 ? 1 : i] : id;
}

export default { all: ALL, resolve: resolve, next: next, name: name };
