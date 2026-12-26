#!/bin/bash
P=com.zihozium.inalandwaeyo; A=$P/com.zihozium.mateunjari.MainActivity
adb shell settings put global hide_error_dialogs 1; adb shell settings put secure anr_show_background 0; sleep 40
adb shell dumpsys package com.android.vending | grep -m1 versionName | sed 's/^/LOG play /'
for v in full slim keep full slim keep; do
  adb uninstall $P > /dev/null 2>&1; adb install /tmp/$v.apk > /dev/null; adb logcat -c; adb shell am start -W -n $A > /dev/null; sleep 14
  adb forward --remove-all; adb forward tcp:9222 localabstract:webview_devtools_remote_$(adb shell pidof $P | tr -d '\r') > /dev/null
  for op in billingInfo purchases pushToken biometric; do echo "LOG $v $op $(node tools/slim-ask.mjs $op 2>&1 | tail -1 | cut -c1-300)"; done
  adb logcat -d | grep -iE "BillingClient|BillingLogger|BillingHelper|AndroidRuntime|ClassNotFound|NoSuch|zihozium" | grep -vE "UiAutomation|ActivityTaskManager|PackageManager|ActivityManager|installd|WindowManager" | tail -8 | cut -c1-260 | sed "s/^/LOG $v /"
done
exit 0
