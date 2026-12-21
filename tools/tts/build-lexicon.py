#!/usr/bin/env python3
"""Builds the word → phoneme lexicons the neural voices read from (voice/tts/lex/<lang>.txt).

Piper voices were trained on espeak-ng IPA, but espeak-ng is GPL and is not shipped in
the app. This dev-time script runs espeak-ng (brew install espeak-ng) over:
  - the 20k most frequent words per language (hermitdave/FrequencyWords, MIT),
  - common dhikr names in Latin spelling (en, id),
  - numbers 0..1000 and the thousands up to 100 000 (keys are digits).
Its output is data (a word list with pronunciations), not espeak-ng code.
Turkish is not here: voice/g2p.js has letter rules for it.

Usage: python3 tools/tts/build-lexicon.py <freq-dir> [N]
  <freq-dir> holds en.txt id.txt hi.txt ar.txt zh_cn.txt ("word count" lines)
"""
import os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

FREQ, N = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 20000
OUT = os.path.join(os.path.dirname(__file__), '../../android/app/src/main/assets/app/voice/tts/lex')
LANGS = {  # app language: (espeak voice, frequency file, word pattern)
    'en': ('en-us', 'en.txt', r"[a-z][a-z']*"),
    'id': ('id', 'id.txt', r'[a-z]+'),
    'hi': ('hi', 'hi.txt', r'[\u0900-\u097F]+'),
    'ar': ('ar', 'ar.txt', r'[\u0621-\u064A]+'),
    'zh': ('cmn', 'zh_cn.txt', r'[\u4e00-\u9fff]+'),
}
DHIKR = ('subhanallah subhan allah alhamdulillah al hamdu lillah allahu akbar astaghfirullah '
         'la ilaha illallah bismillah bismillahirrahmanirrahim subhanallahi wa bihamdihi azim '
         'hawla wala quwwata illa billah hasbunallah hasbiyallah wa nimal wakil ya latif '
         'allahumma salli ala muhammad salawat sallallahu alayhi wasallam dhikr insha mashallah').split()
AR_FOLD = str.maketrans({'أ': 'ا', 'إ': 'ا', 'آ': 'ا'})


def key(word, lang):
    if lang == 'ar':
        word = re.sub('[\u064B-\u0652\u0670\u0640]', '', word).translate(AR_FOLD)
    return word.lower()


def ipa(text, voice):
    out = subprocess.run(['espeak-ng', '-q', '--ipa', '-v', voice, text], capture_output=True, text=True).stdout
    return ' '.join(out.replace('\u200d', '').split())


for lang, (voice, fname, pat) in LANGS.items():
    words = []
    for line in open(os.path.join(FREQ, fname), encoding='utf-8'):
        w = key(line.split(' ')[0], lang)
        if re.fullmatch(pat, w) and w not in words:
            words.append(w)
        if len(words) >= N:
            break
    if lang in ('en', 'id'):
        words += [w for w in DHIKR if w not in words]
    if lang == 'zh':  # every character of the list, so unknown words can be read char by char
        words += sorted({c for w in words for c in w} - set(words))
    nums = [str(n) for n in range(1001)] + [str(n) for n in range(2000, 100001, 1000)]
    items = words + nums
    with ThreadPoolExecutor(16) as ex:
        res = list(ex.map(lambda w: ipa(w, voice), items))
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, lang + '.txt'), 'w', encoding='utf-8') as f:
        f.write(f'# {lang}: espeak-ng {voice} IPA for {len(words)} words + numbers; tools/tts/build-lexicon.py\n')
        for w, p in zip(items, res):
            if p:
                f.write(f'{w}\t{p}\n')
    print(lang, len(items), os.path.getsize(os.path.join(OUT, lang + '.txt')) // 1024, 'KB')
