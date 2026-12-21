#!/bin/sh
# Fetches the sherpa-onnx Android library (Apache-2.0, GPL-free since 2.0) into
# android/app/libs/ (gitignored: 42 MB, all ABIs; Play's per-ABI split ships ~10 MB of it).
# Run once before building (Android and iOS).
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

# iOS: dynamic framework with onnxruntime linked in (28 MB arm64), used by ios/App/OfflineTts
IZ=sherpa-onnx-v$V-ios-shared-onnxruntime-static.xcframework.zip
ISHA=0b32e79eb69e2bca443ec173a84045e91415293eb772abc64822097f0d5d5c15
ID="$(dirname "$0")/../../ios/App/OfflineTts"
if [ ! -d "$ID/SherpaOnnxC.xcframework" ]; then
  curl -fL -o "$ID/$IZ" "https://github.com/k2-fsa/sherpa-onnx/releases/download/xcframework/$IZ"
  echo "$ISHA  $ID/$IZ" | shasum -a 256 -c -
  (cd "$ID" && unzip -q "$IZ" && rm "$IZ")
fi
