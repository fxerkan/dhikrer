#!/bin/sh
# Fetches the sherpa-onnx Android library (Apache-2.0, GPL-free since 2.0) into
# android/app/libs/ (gitignored: 42 MB, all ABIs; Play's per-ABI split ships ~10 MB of it).
# Run once before building the offline-TTS prototype.
set -e
V=2.0.4
F=sherpa-onnx-static-link-onnxruntime-$V.aar
SHA=0a8a733aeec4da28f0a22375606ee1c7d8b9c7125babd707a9a0d4e3a3975087
D="$(dirname "$0")/../../android/app/libs"
mkdir -p "$D"
if [ ! -f "$D/$F" ]; then
  curl -fL -o "$D/$F.part" "https://github.com/k2-fsa/sherpa-onnx/releases/download/v$V/$F"
  mv "$D/$F.part" "$D/$F"
fi
echo "$SHA  $D/$F" | shasum -a 256 -c -
