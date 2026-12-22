#!/bin/sh
# Builds the Huawei lite-wearable HAP with DevEco Studio's bundled hvigor (no IDE needed).
# Signs it when the keystore password comes from Concealer (never written to the repo):
#   run_with_secrets names=[DHIKRER_WATCH_KEYSTORE_PASSWORD] scope */zikirci/prod/zikirci -> sh huawei/watch/build.sh
# Signing material (gitignored) lives in signing/: dhikrer-watch.p12, dhikrer-watch-debug.cer,
# dhikrer-watch-debug.p7b (AppGallery Connect debug profile for the registered GT 6).
set -e
cd "$(dirname "$0")"
DE=/Applications/DevEco-Studio.app/Contents
export DEVECO_SDK_HOME=$DE/sdk PATH=$DE/tools/node/bin:$PATH
if [ -n "$DHIKRER_WATCH_KEYSTORE_PASSWORD_VALUE" ]; then
  TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
  ZK_SIGN=$(node tools/sign-env.js "$TMP"); export ZK_SIGN
fi
LOG=${TMPDIR:-/tmp}/zk-watch-build.log
node $DE/tools/hvigor/bin/hvigorw.js clean assembleHap --no-daemon < /dev/null > "$LOG" 2>&1 || { grep -E "ERROR" "$LOG"; exit 1; }
grep -E "WARN|BUILD" "$LOG"
ls entry/build/default/outputs/default/*.hap
