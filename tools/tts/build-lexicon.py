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
       python3 tools/tts/build-lexicon.py --hi-dhikr   (only refresh the Hindi dhikr names)
  <freq-dir> holds en.txt id.txt hi.txt ar.txt zh_cn.txt ("word count" lines)
"""
import os, re, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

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
# Hindi: the app's dhikr names are Latin (Turkish defaults, user-typed en/tr spellings) or
# Devanagari; each Latin spelling is read as its Devanagari form. Same word count = word by
# word, one Latin word = the whole phrase.
HI_DHIKR = {
    'सुब्हान अल्लाह': ['sübhanallah', 'subhanallah', 'subhan allah', 'sübhan allah', 'सुब्हानअल्लाह', 'सुभान अल्लाह', 'सुब्हानल्लाह'],
    'अल्हम्दुलिल्लाह': ['elhamdülillah', 'elhamdulillah', 'alhamdulillah', 'अलहम्दुलिल्लाह'],
    'अल हम्दु लिल्लाह': ['el hamdu lillah', 'al hamdu lillah', 'el hamdü lillah'],
    'अल्लाहु अकबर': ['allahu ekber', 'allahu akbar', 'allah ekber', 'allahuekber', 'allahuakbar'],
    'ला इलाहा इल्लल्लाह': ['la ilahe illallah', 'la ilaha illallah', 'lailaheillallah', 'lailahaillallah', 'ला इलाह इल्लल्लाह'],
    'अस्तग़फ़िरुल्लाह': ['estağfirullah', 'estagfirullah', 'estağfurullah', 'estagfurullah', 'astaghfirullah', 'अस्तगफिरुल्लाह'],
    'सुब्हान अल्लाहि व बिहम्दिही': ['sübhanallahi ve bihamdihi', 'subhanallahi ve bihamdihi', 'subhanallahi wa bihamdihi'],
    'ला हौला वला क़ुव्वता इल्ला बिल्लाह': ['la havle vela kuvvete illa billah', 'la hawla wala quwwata illa billah', 'ला हौल वला क़ुव्वत इल्ला बिल्लाह'],
    'अल्लाहुम्मा सल्लि अला मुहम्मद': ['allahumme salli ala muhammed', 'allahumma salli ala muhammad', 'अल्लाहुम्म सल्लि अला मुहम्मद'],
    'सलावात': ['salavat', 'salawat', 'सलवात'],
    'या लतीफ़': ['ya latif', 'ya lateef', 'या लतीफ'],
    'हस्बुनल्लाह': ['hasbunallah', 'hasbünallah'],
    'हस्बुनल्लाहु व निअमल वकील': ['hasbunallahu ve nimel vekil', 'hasbunallahu wa nimal wakil'],
    'बिस्मिल्लाह': ['bismillah'],
    'बिस्मिल्लाहिर्रहमानिर्रहीम': ['bismillahirrahmanirrahim', 'बिस्मिल्लाह हिर्रहमान निर्रहीम'],
    'ज़िक्र': ['zikir', 'dhikr', 'zikr', 'जिक्र'],
}


def hi_dhikr():
    out = {}
    for dev, alts in HI_DHIKR.items():
        dw = dev.split()
        for w, p in zip(dw, (ipa(w, 'hi') for w in dw)):
            out[w] = p
        for a in alts:
            aw = a.split()
            if len(aw) == len(dw):
                out.update(zip(aw, (out[w] for w in dw)))
            elif len(aw) == 1:
                out[a] = ipa(dev, 'hi')
            else:  # Devanagari variant with another split: espeak each of its words
                out.update((w, ipa(w, 'hi')) for w in aw)
    return out


def patch_hi():  # --hi-dhikr: add/replace the dhikr lines in the existing hi.txt
    path = os.path.join(OUT, 'hi.txt')
    lines = open(path, encoding='utf-8').read().splitlines()
    d = hi_dhikr()
    keep = [l for l in lines if l.split('\t')[0] not in d]
    open(path, 'w', encoding='utf-8').write('\n'.join(keep + [f'{w}\t{p}' for w, p in d.items()]) + '\n')
    print('hi dhikr', len(d), 'entries')


AR_FOLD = str.maketrans({'أ': 'ا', 'إ': 'ا', 'آ': 'ا'})


def key(word, lang):
    if lang == 'ar':
        word = re.sub('[\u064B-\u0652\u0670\u0640]', '', word).translate(AR_FOLD)
    return word.lower()


def ipa(text, voice):
    out = subprocess.run(['espeak-ng', '-q', '--ipa', '-v', voice, text], capture_output=True, text=True).stdout
    return ' '.join(out.replace('\u200d', '').split())


if sys.argv[1] == '--hi-dhikr':
    patch_hi()
    sys.exit()
FREQ, N = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 20000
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
    if lang == 'hi':
        d = hi_dhikr()
        items, res = [w for w in items if w not in d] + list(d), [p for w, p in zip(items, res) if w not in d] + list(d.values())
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, lang + '.txt'), 'w', encoding='utf-8') as f:
        f.write(f'# {lang}: espeak-ng {voice} IPA for {len(words)} words + numbers; tools/tts/build-lexicon.py\n')
        for w, p in zip(items, res):
            if p:
                f.write(f'{w}\t{p}\n')
    print(lang, len(items), os.path.getsize(os.path.join(OUT, lang + '.txt')) // 1024, 'KB')
