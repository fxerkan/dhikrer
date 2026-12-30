set -x
mkdir -p out; P=com.fxerkan.dhikrer
adb install -g android/app/build/outputs/apk/release/app-release.apk
adb logcat -c
adb shell am start -W -n $P/com.fxerkan.zikirci.MainActivity
sleep 12; adb exec-out screencap -p > out/1.png
S=$(adb shell wm size | grep -oE '[0-9]+x[0-9]+'); W=${S%x*}; H=${S#*x}
for i in 1 2 3; do adb shell input tap $((W/2)) $((H*72/100)); sleep 1; done
adb exec-out screencap -p > out/2.png
adb shell input keyevent 24; sleep 2
adb shell input tap $((W*88/100)) $((H*95/100)); sleep 3; adb exec-out screencap -p > out/3.png
adb shell input swipe $((W/2)) $((H*70/100)) $((W/2)) $((H*20/100)); sleep 2; adb exec-out screencap -p > out/4.png
adb shell pidof $P
adb logcat -d > out/log.txt
grep -E "AndroidRuntime|FATAL|ClassNotFound|NoSuchMethod|NoClassDef|NoSuchField|chromium.*(Error|Uncaught)" out/log.txt | grep -iE "zikirci|dhikrer|chromium|k2fsa|huawei|FATAL" | head -40
true
