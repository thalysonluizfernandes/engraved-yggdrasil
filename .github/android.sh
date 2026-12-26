#!/bin/sh
# Installs the real Obsidian for Android in the emulator and uses the tree there.
set -e
adb shell settings put global hide_error_dialogs 1
adb install -g Obsidian.apk
adb shell appops set --uid md.obsidian MANAGE_EXTERNAL_STORAGE allow
adb shell mkdir -p /sdcard/Documents
adb push vault /sdcard/Documents/demo > /dev/null
adb shell monkey -p md.obsidian -c android.intent.category.LAUNCHER 1 > /dev/null
for i in $(seq 30); do
  socket="webview_devtools_remote_$(adb shell pidof md.obsidian)" || true # other apps have web views too
  adb shell cat /proc/net/unix | grep -q "$socket\$" && break
  sleep 2
done
echo "socket: $socket"
adb forward tcp:9222 "localabstract:$socket"
node .github/check.mjs 9222 tree.png /storage/emulated/0/Documents/demo || { adb exec-out screencap -p > tree.png; adb logcat -d | grep -iE 'obsidian|chromium' | tail -30; exit 1; }
