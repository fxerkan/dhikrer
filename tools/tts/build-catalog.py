#!/usr/bin/env python3
"""Builds the neural voice gallery: voice/tts/voices.json + a short preview clip per voice.

For every voice below it downloads the model once (cache dir), reads its licence from the
model card, synthesises a ~3 s preview with sherpa-onnx using the app's own phonemes
(voice/g2p.js, so the preview sounds like the app will), measures its median pitch
(shown as deep / mid / high), and writes a 32 kbit/s AAC clip (~16 KB). The app ships the
clips and the catalogue; models are fetched on demand from Hugging Face.

Needs: pip install sherpa-onnx soundfile numpy; brew install espeak-ng ffmpeg; node.
Usage: python3 tools/tts/build-catalog.py <cache-dir>
"""
import json, os, re, subprocess, sys, urllib.request
import numpy as np, sherpa_onnx, soundfile as sf

CACHE = sys.argv[1]
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
TTS = os.path.join(ROOT, 'android/app/src/main/assets/app/voice/tts')
G2P = os.path.join(TTS, '../g2p.js')
HF = 'https://huggingface.co'

# (app language, sherpa-onnx repo under csukuangfj, display name)
VOICES = [
    ('tr', 'vits-piper-tr_TR-fahrettin-medium', 'Fahrettin'),
    ('tr', 'vits-piper-tr_TR-fettah-medium', 'Fettah'),
    ('tr', 'vits-piper-tr_TR-dfki-medium', 'DFKI'),
    ('ar', 'vits-piper-ar_JO-kareem-medium', 'Kareem'),
    ('ar', 'vits-piper-ar_JO-kareem-low', 'Kareem'),
    ('ar', 'vits-piper-ar_JO-SA_miro-high-int8', 'Miro'),
    ('ar', 'vits-piper-ar_JO-SA_miro_V2-high-int8', 'Miro V2'),
    ('ar', 'vits-piper-ar_JO-SA_dii-high-int8', 'Dii'),
    ('en', 'vits-piper-en_US-lessac-medium', 'Lessac'),
    ('en', 'vits-piper-en_US-amy-medium', 'Amy'),
    ('en', 'vits-piper-en_US-ryan-medium', 'Ryan'),
    ('en', 'vits-piper-en_US-hfc_female-medium', 'HFC (female)'),
    ('en', 'vits-piper-en_US-hfc_male-medium', 'HFC (male)'),
    ('en', 'vits-piper-en_US-kristin-medium', 'Kristin'),
    ('en', 'vits-piper-en_US-joe-medium', 'Joe'),
    ('en', 'vits-piper-en_US-norman-medium', 'Norman'),
    ('id', 'vits-piper-id_ID-news_tts-medium', 'News TTS'),
    ('hi', 'vits-piper-hi_IN-priyamvada-medium', 'Priyamvada'),
    ('hi', 'vits-piper-hi_IN-pratham-medium', 'Pratham'),
    ('hi', 'vits-piper-hi_IN-rohan-medium', 'Rohan'),
    ('zh', 'vits-piper-zh_CN-huayan-medium', 'Huayan'),
    ('zh', 'vits-piper-zh_CN-huayan-x_low', 'Huayan'),
]
PREVIEW = {
    'tr': ['Sübhanallah.', 'Elhamdülillah.', 'Otuz üç.'],
    'ar': ['سبحان الله', 'الحمد لله', 'الله أكبر'],
    'en': ['Subhanallah.', 'Alhamdulillah.', 'Thirty three.'],
    'id': ['Subhanallah.', 'Alhamdulillah.', 'Tiga puluh tiga.'],
    'hi': ['सुब्हान अल्लाह।', 'अल्हम्दुलिल्लाह।', '33'],
    'zh': ['赞美真主。', '一切赞颂全归真主。', '33'],
}
ESPEAK = {'tr': 'tr', 'ar': 'ar', 'en': 'en-us', 'id': 'id', 'hi': 'hi', 'zh': 'cmn'}


def tree(repo):
    with urllib.request.urlopen(f'{HF}/api/models/csukuangfj/{repo}/tree/main') as r:
        return {f['path']: f.get('size', 0) for f in json.load(r) if f['type'] == 'file'}


def get(repo, name):
    dst = os.path.join(CACHE, repo, name)
    if not os.path.exists(dst):
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        urllib.request.urlretrieve(f'{HF}/csukuangfj/{repo}/resolve/main/{name}', dst + '.part')
        os.rename(dst + '.part', dst)
    return dst


def phonemes(text, lang):
    js = 'const Z=require(process.argv[1]);Z.loadLex(process.argv[3]).then(()=>process.stdout.write(Z.g2p(process.argv[2],process.argv[3])||""))'
    p = subprocess.run(['node', '-e', js, G2P, text, lang], capture_output=True, text=True).stdout
    if p:
        return p, 'app'
    out = subprocess.run(['espeak-ng', '-q', '--ipa', '-v', ESPEAK[lang], text], capture_output=True, text=True).stdout
    return ' '.join(out.replace('\u200d', '').split()), 'espeak'


def median_f0(x, sr):
    """Autocorrelation pitch over voiced 40 ms frames (first peak near the best one, so no
    octave errors). Shown as deep / mid / high: we do not guess anyone's gender from it."""
    f0 = []
    n, lo, hi = int(0.04 * sr), int(sr / 400), int(sr / 70)
    for i in range(0, len(x) - n, n // 2):
        fr = x[i:i + n] - x[i:i + n].mean()
        if np.sqrt((fr ** 2).mean()) < 0.02:
            continue
        seg = np.correlate(fr, fr, 'full')[n - 1:][lo:hi]
        m = seg.max()
        if m < 0.3 * np.dot(fr, fr):
            continue
        for k in range(1, len(seg) - 1):
            if seg[k] >= 0.85 * m and seg[k] >= seg[k - 1] and seg[k] >= seg[k + 1]:
                f0.append(sr / (lo + k))
                break
    return float(np.median(f0)) if f0 else 0.0


def licence(repo):
    for name in ('MODEL_CARD', 'README.md'):
        try:
            txt = open(get(repo, name), encoding='utf-8', errors='ignore').read()
        except Exception:
            continue
        m = re.search(r'License:\s*(.+)', txt, re.I)
        url = re.search(r'URL:\s*(\S+)', txt)
        if m:
            lic = m.group(1).strip()
            lic = {'See URL': 'see source', 'Unknown': 'unknown', 'public domain': 'Public domain',
                   'Attribution 4.0 International': 'CC BY 4.0',
                   'https://www.iitm.ac.in/donlab/indictts/downloads/license.pdf': 'IndicTTS (IIT Madras)',
                   'https://www.cstr.ed.ac.uk/projects/blizzard/2013/lessac_blizzard2013/license.html': 'Blizzard 2013 (non-commercial)'}.get(lic, lic)
            if 'by-nc-sa/4.0' in lic:
                lic = 'CC BY-NC-SA 4.0'
            return lic, url.group(1) if url else f'{HF}/csukuangfj/{repo}'
    return 'see source', f'{HF}/csukuangfj/{repo}'


os.makedirs(os.path.join(TTS, 'preview'), exist_ok=True)
catalog = []
for lang, repo, name in VOICES:
    files = tree(repo)
    onnx = next(f for f in files if f.endswith('.onnx'))
    vid = repo.replace('vits-piper-', '')
    model, tokens = get(repo, onnx), get(repo, 'tokens.txt')
    tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(
        vits=sherpa_onnx.OfflineTtsVitsModelConfig(model=model, tokens=tokens), num_threads=4)))
    clips, srcs, sr = [], set(), 22050
    for text in PREVIEW[lang]:
        p, src = phonemes(text, lang)
        srcs.add(src)
        g = sherpa_onnx.GenerationConfig()
        g.phoneme_codepoints = [[ord(c) for c in p]]
        a = tts.generate(text, g)
        sr = a.sample_rate
        clips += [np.array(a.samples, dtype=np.float32), np.zeros(int(0.25 * sr), np.float32)]
    audio = np.concatenate(clips)
    f0 = median_f0(audio, sr)
    wav = os.path.join(CACHE, vid + '.wav')
    sf.write(wav, audio, sr)
    clip = os.path.join(TTS, 'preview', vid + '.m4a')
    subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-ac', '1', '-ar', '22050', '-c:a', 'aac', '-b:a', '32k', clip], check=True)
    lic, src_url = licence(repo)
    q = re.search(r'-(x_low|low|medium|high)', repo).group(1)
    entry = {
        'id': vid, 'lang': lang, 'name': name, 'f0': round(f0), 'pitch': 'deep' if f0 < 130 else 'mid' if f0 < 180 else 'high',
        'quality': q + ('-int8' if repo.endswith('-int8') else ''),
        'bytes': files[onnx] + files['tokens.txt'], 'licence': lic, 'source': src_url,
        'base': f'{HF}/csukuangfj/{repo}/resolve/main/',
        'files': [{'name': 'tokens.txt', 'size': files['tokens.txt']}, {'name': onnx, 'size': files[onnx]}],
        'model': onnx, 'preview': f'voice/tts/preview/{vid}.m4a',
    }
    catalog.append(entry)
    print(f"{vid:34} {entry['pitch']:5} f0={f0:5.0f} {entry['bytes'] / 1e6:5.1f} MB  {lic:22} phonemes:{'+'.join(sorted(srcs))}  clip {os.path.getsize(clip) // 1024} KB", flush=True)

with open(os.path.join(TTS, 'voices.json'), 'w', encoding='utf-8') as f:
    json.dump({'version': 1, 'voices': catalog}, f, ensure_ascii=False, indent=1)
