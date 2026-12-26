#!/usr/bin/env bash
# 플레이 스토어 업로드 준비 (Google Cloud Shell에서 한 번만 실행해요)
#  1) 업로드 서명 키를 만들어 Secret Manager에 넣어요. 키와 비밀번호는 화면에 나오지 않아요.
#  2) GitHub 배포 계정(github-deploy)만 그 키를 읽을 수 있게 해요.
#  3) Firebase에 스토어용 안드로이드 앱(com.zihozium.inalandwaeyo)과 키의 지문(SHA-1)을 등록해요.
# 다시 실행해도 이미 된 일은 건너뛰어요.
set -euo pipefail
P=service-rota-f45ef; SA="github-deploy@$P.iam.gserviceaccount.com"; PKG=com.zihozium.inalandwaeyo; API="https://firebase.googleapis.com/v1beta1/projects/$P"
umask 077; D=$(mktemp -d); trap 'rm -rf "$D"' EXIT
say() { printf '\n▶ %s\n' "$*"; }
die() { printf '\n✖ %s\n' "$*" >&2; exit 1; }
for c in gcloud openssl curl python3; do command -v "$c" > /dev/null || die "$c 가 없어요. Google Cloud Shell에서 실행해 주세요."; done
gcloud projects describe "$P" > /dev/null 2>&1 || die "$P 프로젝트를 열 수 없어요. 프로젝트를 만든 구글 계정으로 Cloud Shell을 열어 주세요."

say "Secret Manager 켜기"
gcloud services enable secretmanager.googleapis.com --project "$P" --quiet
has() { gcloud secrets versions describe latest --secret="$1" --project "$P" > /dev/null 2>&1; }
put() { gcloud secrets describe "$1" --project "$P" > /dev/null 2>&1 || gcloud secrets create "$1" --replication-policy=automatic --project "$P" --quiet > /dev/null
        gcloud secrets versions add "$1" --data-file="$2" --project "$P" --quiet > /dev/null; }

if has upload-keystore && has upload-keystore-password; then
  say "서명 키는 이미 있어요. 그대로 써요"
  gcloud secrets versions access latest --secret=upload-keystore --project "$P" --out-file="$D/up.p12"
  gcloud secrets versions access latest --secret=upload-keystore-password --project "$P" --out-file="$D/pw"
  openssl pkcs12 -in "$D/up.p12" -passin "file:$D/pw" -nokeys -clcerts -out "$D/cert.pem" 2> /dev/null
else
  has upload-keystore && die "키는 있는데 비밀번호가 없어요. 화면을 캡처해서 알려 주세요."
  say "서명 키 만들기"
  openssl rand -hex 24 | tr -d '\n' > "$D/pw"
  openssl req -x509 -newkey rsa:4096 -sha256 -days 10950 -nodes -subj "/C=KR/O=ZIHOZIUM/CN=ZIHOZIUM" -keyout "$D/key.pem" -out "$D/cert.pem" 2> /dev/null
  openssl pkcs12 -export -inkey "$D/key.pem" -in "$D/cert.pem" -name upload -out "$D/up.p12" -passout "file:$D/pw"
  put upload-keystore-password "$D/pw"   # 비밀번호를 먼저. 중간에 끊겨도 다시 실행하면 새로 만들어요
  put upload-keystore "$D/up.p12"
fi
SHA1=$(openssl x509 -in "$D/cert.pem" -noout -fingerprint -sha1 | cut -d= -f2)

say "Firebase에 스토어용 앱 등록"
TOKEN=$(gcloud auth print-access-token)
fb() { curl -sS --fail-with-body -X "$1" "$2" -H "Authorization: Bearer $TOKEN" -H "x-goog-user-project: $P" -H 'Content-Type: application/json' ${3:+-d "$3"}; }
pick() { python3 -I -c 'import json,sys
d=json.load(sys.stdin); print(next((a["appId"] for a in d.get("apps",[]) if a.get("packageName")==sys.argv[1] and a.get("state","ACTIVE")=="ACTIVE"),""))' "$PKG"; }
list() { fb GET "$API/androidApps?pageSize=100"; }
APP=$(list | pick)
if [ -z "$APP" ]; then
  fb POST "$API/androidApps" "{\"packageName\":\"$PKG\",\"displayName\":\"이날안돼요 (스토어)\"}" > /dev/null
  for _ in $(seq 1 20); do sleep 3; APP=$(list | pick); [ -n "$APP" ] && break; done
  [ -n "$APP" ] || die "앱 등록이 끝나지 않았어요. 1분 뒤에 다시 실행해 주세요."
else echo "이미 등록돼 있어요"; fi
HEX=$(printf %s "$SHA1" | tr -d ':' | tr 'A-F' 'a-f')
if fb GET "$API/androidApps/$APP/sha" | tr 'A-F' 'a-f' | grep -q "$HEX"; then echo "지문도 이미 있어요"
else fb POST "$API/androidApps/$APP/sha" "{\"shaHash\":\"$HEX\",\"certType\":\"SHA_1\"}" > /dev/null; fi
fb GET "$API/androidApps/$APP/config" | python3 -I -c 'import json,sys,base64
sys.stdout.buffer.write(base64.b64decode(json.load(sys.stdin)["configFileContents"]))' > "$D/gs.json"
grep -q "\"$PKG\"" "$D/gs.json" || die "Firebase 설정을 받지 못했어요. 잠시 뒤에 다시 실행해 주세요."
put play-google-services "$D/gs.json"

say "GitHub 배포 계정에 읽기 권한 주기"
for s in upload-keystore upload-keystore-password play-google-services; do
  gcloud secrets add-iam-policy-binding "$s" --member="serviceAccount:$SA" --role=roles/secretmanager.secretAccessor --project "$P" --quiet > /dev/null
done

printf '\n✅ 다 됐어요. 아래 한 줄만 알려 주세요 (비밀이 아니에요)\n   SHA-1  %s\n\n' "$SHA1"
