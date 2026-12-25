#!/bin/bash
# 에뮬레이터에서 알림으로 여는 길을 확인해요 (임시)
mkdir -p out; P=com.zihozium.mateunjari.test; A=$P/com.zihozium.mateunjari.MainActivity
adb shell settings put system screen_off_timeout 1800000; adb shell input keyevent 82; sleep 45
cat > /tmp/ev.mjs <<'J'
const l = await (await fetch('http://127.0.0.1:9222/json')).json(); const w = new WebSocket(l.find(x => x.type === 'page').webSocketDebuggerUrl); await new Promise(r => w.onopen = r);
w.send(JSON.stringify({ id: 1, method: 'Runtime.evaluate', params: { expression: process.argv[2], returnByValue: true, awaitPromise: true } })); console.log(JSON.stringify(JSON.parse(await new Promise(r => w.onmessage = e => r(e.data))).result?.result?.value)); process.exit(0);
J
ev() { PID=$(adb shell pidof $P | tr -d '\r'); adb forward tcp:9222 localabstract:webview_devtools_remote_$PID > /dev/null; timeout 60 npx -y node@22 /tmp/ev.mjs "$@" || true; }
look() { echo "$1 $(ev "JSON.stringify([document.querySelector('nav button[aria-current=page]').dataset.tab, __rota.getState().id, __rota.getState().month, document.getElementById('sheet').hidden ? 'no sheet' : document.getElementById('sheet').innerText.slice(0, 40), location.hash])")" | tee -a out/notice.txt; adb exec-out screencap -p > out/$1.png; }
adb install -r normal.apk; adb shell pm grant $P android.permission.POST_NOTIFICATIONS || true; adb shell cmd package compile -m speed -f $P
adb shell am start -W -n $A; sleep 15; ev "document.querySelector('.tour-x')?.click(); __rota.setLang('ko'); JSON.stringify(__rota.getRoot().teams.map(t => [t.id, t.month, __rota.monthDates(t, t.month)]))" | tee out/teams.txt
sleep 3; look first
adb shell am start -W -n $A --es tab plan --es team t_media --es act day-2027-01-10; sleep 6; look running-day
adb shell am start -W -n $A --es tab off --es pollId ZZZZZZZZZZZZZZZZZZZZZZZZ --es act nudge; sleep 5; look running-nudge-unknown
adb shell am force-stop $P; sleep 3; adb shell am start -W -n $A --es tab plan --es team t_media --es act day-2027-01-17; sleep 16; look cold-day
adb shell am force-stop $P; sleep 3; adb shell am start -W -n $A --es tab off --es pollId "\"x');alert(1)//\"" --es act bad; sleep 14; look cold-bad
adb logcat -d | grep -iE "AndroidRuntime|mateunjari|chromium" | tail -200 > out/log.txt
true
