#!/usr/bin/env python3
"""Google Play's DEX optimization scores of an app bundle, read from R8's own metadata.

Play needs at least 25% for each of the three from February 2027 (Play Console > App bundle explorer).
Usage: r8_score.py <bundle.aab> [...]   exits 1 below the threshold
"""
import json, sys, zipfile

MIN, bad = 25, False
for path in sys.argv[1:]:
    z = zipfile.ZipFile(path)
    dex = sum(i.file_size for i in z.infolist() if i.filename.endswith(".dex"))
    d = json.loads(z.read("BUNDLE-METADATA/com.android.tools/r8.json"))
    st = d.get("stats") or {}
    score = {k: 100 - st[f"no{k}Percentage"] for k in ("Optimization", "Obfuscation", "Shrinking") if f"no{k}Percentage" in st}
    print(f"{path}: R8 {d.get('version')}, DEX {dex / 1e6:.1f} MB,", ", ".join(f"{k} {v:.0f}%" for k, v in score.items()) or f"no stats: {list(d)}")
    bad |= len(score) < 3 or min(score.values()) < MIN
sys.exit(1 if bad else 0)
