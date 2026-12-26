# 이날안돼요 (Can't Make It)

모임이나 단체의 팀장이 한 달 역할 배정을 짜고, 팀원은 링크 하나로 안 되는 날을 답하는 웹 앱이에요.
GitHub Pages로 올리고, 저장과 답 받기는 Firebase(Firestore, 구글 로그인)를 써요.

- 팀장 앱: `https://inalandwaeyo.zihozium.com/` (예전 주소 jiho755.github.io/mateunjari/ 는 여기로 넘어와요)
- 팀원 링크: `https://inalandwaeyo.zihozium.com/r/#<링크번호>` (팀장 앱이 만들어 줘요)

## 폴더 구조

```
index.html          팀장 앱 (로그인 없이도 이 폰에서 쓸 수 있어요). 탭 4개: 배정표(배정결과 공유) / 일정 취합(모이는 날, 링크로 답 받기) / 팀 관리(팀 추가 화면, 역할, 팀원) / 설정(계정, 화면, 일반, 보안, 정보)
en.js               팀장 앱 영어 사전 (키 = 한국어 문장). 새 문장을 넣으면 여기에도 영어를 적어요. 시험이 빠진 키를 찾아내요
font.js             폰 설정에서 고른 글씨체를 화면에 써요 (안드로이드 앱 1.3.6부터 앱이 글꼴 파일을 내줘요)
privacy.html, terms.html, delete-account.html   개인정보처리방침, 이용약관, 계정 삭제 안내 (한국어, ?lang=en 이면 영어). 시행일 2026년 12월 21일
r/index.html        팀원 페이지 (로그인 없음, 검색에 안 나오게 noindex). 폰 언어가 영어면 영어로 보여요
vendor/             Firebase를 묶은 파일 (빌드 결과, 같이 올려요)
android/            팀장용 안드로이드 앱 (웹뷰로 위 index.html을 열어요)
.github/workflows/  android.yml: 시험 앱(APK)을 GitHub에서 만들어요 / firebase.yml: 함수와 규칙 배포
tools/              묶는 도구: package.json, build.mjs, leader-entry.js, member-entry.js
tests/              playwright 시험 (페이지에는 안 올라가요)
firestore.rules     Firestore 보안 규칙 (main 에 올리면 자동 배포, 비밀 값이 없으면 Firebase 콘솔에 붙여 넣기)
functions/          Cloud Functions: 팀장 폰 알림. 답이 오면(notify.js), 팀장이 고른 날과 시간에 다가오는 마감·모임(daily.js) (firebase.json, .firebaserc 와 함께)
.nojekyll           GitHub Pages가 파일을 그대로 올리게 하는 빈 파일
```

페이지 코드는 Firebase를 직접 부르지 않고 `backend`라는 한 곳만 거쳐요. 분석(analytics)은 쓰지 않아요.

## 자료 모양 (팀이 여러 개)

저장 자료는 `{v:2, teams:[...], people:[...]}` 하나예요 (`leaders/{uid}` 문서의 `json`, 규칙은 그대로).
- 팀마다 역할, 요일, 못 하는 날, 배정, 링크가 따로 들어 있어요. 팀원 id는 링크가 가리키므로 바뀌지 않아요.
- 팀원은 팀장이 적거나, 링크에서 "명단에 없어요"를 눌러 본인이 이름과 역할을 적어요. 그 사람의 id 는 답 문서 id(`new_…`)라서 그 폰이 다음 달에도 알아봐요. 팀장 앱이 바로 팀원으로 넣고 7일 동안 "새 팀원"을 보여요. 링크 문서의 `roles`(팀의 역할 이름)를 올려야 이 화면이 열려요.
- 두 번 들어온 사람은 팀원 창의 "다른 팀원과 합치기"로 하나로 만들어요 (`alias`에 옛 id 를 적어 둬요).
- `people`은 같은 사람을 이어 주는 표예요(여러 팀에 있는 사람). 같은 날 두 팀에 자동으로 뽑지 않아요.
- 지운 팀원은 `gone`에 이름이 남아서 지난 달 기록에 그대로 보여요. 임시 멤버는 `temps`에 한 달 단위로 들어가요.
- 예전 자료(팀 하나)는 열 때 팀 하나로 옮겨져요. 옮기기 전 자료는 이 폰에 `rota.backup.premigration`으로 한 번 남아요.
- 보고 있는 팀과 달은 이 폰에만 저장돼요(`rota.dev.v1`), 클라우드에는 안 올라가요.
- '날짜별로 못 하는 팀원'을 어디까지 봤는지도 이 폰에만 저장돼요(`rota.offseen.v1`). 빨간 점은 폰마다 따로 사라져요.

## Firebase 설정 (처음 한 번)

1. Firebase 콘솔에서 프로젝트 `service-rota-f45ef`를 열어요.
2. Authentication에서 로그인 방법 Google을 켜요. 승인된 도메인에 `inalandwaeyo.zihozium.com`이 있는지 확인해요.
3. Firestore Database를 만들고(프로덕션 모드), 규칙 탭에 `firestore.rules` 내용을 붙여 넣고 게시해요.
4. 웹 앱 설정값(`firebaseConfig`)은 `index.html`과 `r/index.html`의 `FIREBASE_CONFIG`에 이미 들어 있어요. 공개되어도 되는 값이고, 접근은 규칙이 막아요.

## 빌드 (Firebase 묶음 다시 만들기)

`vendor/` 파일은 이미 들어 있어서, Firebase 버전을 바꿀 때만 다시 만들면 돼요.

```
cd tools
npm install
npm run build
```

`firebase 13.4.0`, `esbuild 0.28.2`로 고정했어요. 팀장 앱은 app+auth+firestore, 팀원 페이지는 app+firestore/lite만 담아요.

## 안드로이드 앱 (팀장용)

`android/`는 Kotlin 웹뷰 앱이에요. 화면은 그대로 https://inalandwaeyo.zihozium.com/ 을 열고, 앱이 하는 일은 구글 로그인(Credential Manager), 복사, 공유하기, 뒤로 가기, 지문·얼굴 확인(`biometric`, androidx.biometric), 상태 표시줄 색(`theme`), 답 알림(`pushToken`, `pushPermission`)뿐이에요. 앱 버전은 1.5.0(versionCode 15)이에요. 1.3.6부터 폰 설정에서 고른 글씨체(갤럭시 글꼴)를 앱이 웹에 넘겨 줘요(`PhoneFont.kt`, 웹은 `font.js`). 켤 때 로딩 화면(`StartCover.kt`)은 1.3.5부터 앱이 직접 보여 주고, 웹의 로딩 화면은 브라우저와 예전 앱에서만 보여요. 웹은 예전 앱에서도 돌아가요(지문 항목만 숨겨져요). 팀원 페이지(`/r/`)는 앱 안에서 열지 않고 브라우저로 보내요. 웹 쪽 연결은 `index.html`의 `MateunjariNative`(앱 안에서만 생겨요)이고, 브라우저에서는 달라지는 게 없어요.

- 만들기: 내 컴퓨터에는 안 깔아도 돼요. `android/`를 바꿔 올리면 GitHub Actions(`android.yml`)가 APK를 만들어 Artifacts의 `inalandwaeyo-test-apk`에 올려요. 직접 하려면 Android SDK와 Gradle 8.14.3으로 `cd android && gradle assembleDebug lintDebug testDebugUnitTest`.
- 시험 앱: `com.zihozium.mateunjari.test`, 이름 "이날안돼요 시험". `android/test.keystore`(비밀번호 mateunjari-test, 별칭 test)로 서명해요. 시험 전용 키라서 저장소에 올려 뒀고, 배포에는 쓰지 않아요. 이 키의 SHA-1을 Firebase의 시험 앱에 등록해야 구글 로그인이 돼요.
- 스토어 앱: `com.zihozium.inalandwaeyo`, 이름 "이날안돼요". 스토어에 한 번 올리면 이 이름은 바꿀 수 없어요. (시험 앱과 코드 묶음 이름은 예전 이름을 그대로 써요.)
  - 처음 한 번: Google Cloud Shell에서 `tools/make-upload-key.sh`를 실행해요. 업로드 서명 키를 만들어 Secret Manager(`upload-keystore`, `upload-keystore-password`)에 넣고, Firebase에 스토어 앱과 SHA-1을 등록하고, 그 앱의 `google-services.json`(`play-google-services`)도 넣어 둬요. 읽을 수 있는 건 배포 계정 github-deploy뿐이에요.
  - 만들기: `versionCode`를 올리고 `android/PLAY_RELEASE`를 고쳐 main에 올리면 `android-release.yml`이 AAB를 만들어 Artifacts의 `inalandwaeyo-play`와 Play의 내부 테스트에 올려요.
  - 서명 키는 저장소에 두지 않고 환경 변수(`MATEUNJARI_KEYSTORE_PATH`, `MATEUNJARI_KEYSTORE_PASSWORD`, `MATEUNJARI_KEY_ALIAS`, `MATEUNJARI_KEY_PASSWORD`)로만 받아요. 없으면 일부러 멈춰요.
  - 처음 올린 뒤에는 Play Console > 앱 무결성에 나오는 **앱 서명 키**의 SHA-1도 Firebase의 스토어 앱에 더해요. 빠지면 스토어에서 받은 앱에서만 구글 로그인이 안 돼요.
- 로그인: `index.html`의 `WEB_CLIENT_ID`(웹 클라이언트 ID, 공개 값)로 앱이 구글 idToken을 받고, 웹 페이지가 `signInWithCredential`로 Firebase에 로그인해요. nonce는 쓰지 않아요.

## 알림 (팀원이 모두 답하면, 모두 배정을 확인하면, 마감 전, 모이는 날 전)

앱을 꺼 둬도 알림이 와요. 함수(`functions/`, Node 22, 서울 리전)가 답이 저장될 때마다 확인하고, `pushTokens/{uid}/tokens`에 적힌 팀장 폰으로 FCM 알림을 보내요. 같은 명단에는 한 번만 보내요(`notifyState`). 결과를 공유한 뒤 오늘 이후에 맡은 사람이 모두 '배정 확인했어요'를 누르면 `notifyAllAcked`가 한 번 알려요. 배정을 고쳐 다시 공유하면 바뀐 사람까지 확인했을 때 또 알려요.

아침 6시부터 밤 11시까지 매시 정각(한국 시간)에 `dailyNotices`가 돌면서 그 시간을 고른 팀장을 확인해요(`functions/daily.js`, 기본은 1일 전 오후 7시). 고른 날수 뒤가 답장 마감인데 답하지 않은 사람이 있거나, 모이는 날이면 팀장 폰으로 알려요. 팀장 계정 자료(`leaders/{uid}`)를 읽어 계산하고, 고른 시간과 끔은 같은 자료의 `notify`(`{dl, eve}`: 끔 `false`, 1일 전이면 시 6~23, 더 일찍이면 `{d: 2~7, h: 시}`, 기본이면 없음)에 있어요. 알림의 `act`(`nudge`, `day-날짜`)를 앱 1.3.8부터 웹에 넘겨서 재촉 문구나 그날 배정을 바로 열어요.

처음 한 번 해 둘 일:

1. Firebase 요금제를 Blaze로 바꿔요(함수 배포에 필요).
2. Firebase 콘솔 > 프로젝트 설정에서 시험 앱(`com.zihozium.mateunjari.test`)을 등록하고 `google-services.json`을 내려받아 `android/app/`에 넣어 올려요. 스토어 앱의 설정은 위 스크립트가 넣어 둔 것을 빌드할 때 받아 와요. 파일이 없어도 앱은 만들어지고, 알림만 꺼져요.
3. 배포는 키 없이 GitHub 신원으로 로그인해요(Workload Identity Federation, 저장소 번호 1500236470에 묶임). Google Cloud Shell에서 배포 계정 github-deploy와 연결을 한 번 만들어 두면, functions·firestore.rules가 바뀔 때 "Firebase 배포"가 자동으로 올려요.
4. 예약 실행(`dailyNotices`)을 올리려면 배포 계정 github-deploy에 "Cloud Scheduler 관리자"(`roles/cloudscheduler.admin`) 역할이 있어야 해요.

## 플러스 구독

팀장만 구독해요(월 3,900원 / 연 35,000원, 처음 한 달 무료). 팀 2개부터, 이 달 자동으로 채우기, 대타 요청이 플러스예요. 팀원은 늘 무료예요.

- 결제는 앱(`Billing.kt`, 1.5.0부터)이, 확인은 서버(`functions/billing.js`)가 해요. 앱이 산 토큰을 웹이 `subClaims/{uid}`에 적으면 `claimSub`이 Google에 물어보고 결과를 `subs/{uid}`에 적어요. 웹은 `subs`만 믿어요. `refreshSubs`가 매시 25분에 끝날 때가 된 구독을 다시 확인해요. 해지처럼 Play에서 바뀐 것은 앱을 열 때, 플러스 화면을 열 때, Play에서 돌아왔을 때 `subClaims`의 시각만 다시 적어서(`plusAsk`) 바로 다시 물어요. 토큰 하나는 한 계정에만 묶여요(`subTokens`).
- **출시 스위치**: `index.html`의 `PLUS_LIVE`. 2026-12-26 정식 출시하면서 `true`로 켰어요. 시험 도구는 기본으로 꺼 두고 열어요(`startServer({ live: true })`면 켠 모습).
- **무료로 드리기**: Firebase 콘솔 > Firestore에서 `gifts` 컬렉션에 문서 ID를 그 사람의 구글 메일로 만들면 플러스가 기간 제한 없이 켜지고, 문서를 지우면 꺼져요(`giftOn`, `giftOff`). 잘 됐는지는 그 문서의 `state`에 적혀요. 메일은 저장소에 적지 않아요.
- 구독이 끝나도 자료는 지우거나 가리지 않아요. 새 팀과 한 달 채우기가 막히고, 공유한 링크에 `swap: false`가 붙어 새 대타 요청을 못 만들어요(규칙에서도 막아요).
- **무료는 팀 1개**: 구독이 끝났는데 팀이 둘 이상이면 무료로 쓸 팀을 하나 골라요(저장 자료의 `free`). 한 번 고르면 못 바꾸고, 나머지 팀은 보기만 해요. 화면에서는 `LOOK`에 적은 것만 눌리고(새 버튼은 저절로 막혀요), 자료를 바꾸는 `commit`·`commitSlots`·`createPoll`·`shareResult`에서도 막아요. 이미 받은 대타 요청의 승인은 무료로 쓰는 팀에서만 돼요. 미리 알림(`daily.js`)도 그 팀만 보내요. 다시 구독하면 `free`를 지우고 모두 풀어요.
- 상품은 `tools/play-products.mjs`(작업 "플레이 구독 상품")가 만들어요. 이미 있는 것과 가격은 건드리지 않아요.
- Play Console의 사용자 및 권한에 두 계정이 있어야 해요: `service-rota-f45ef@appspot.gserviceaccount.com`(재무 데이터·주문 보기, 주문 및 정기 결제 관리), `github-deploy@…`(스토어 등록정보 관리, 테스트 트랙으로 출시).

## 여는 속도

- 첫 화면은 이 폰에 저장된 자료로 바로 그리고, Firebase 묶음(`vendor/firebase-leader.js`)은 그다음에 받아요(`sdk`). 그동안 로그인 자리는 비워 둬요.
- 영어 사전(`en.js`)은 영어로 쓸 때만 받아요.
- 묶음을 다시 만들면(`tools/build.mjs`) 우리가 안 쓰는 정규식 묶음(re2js, 약 150KB)은 저절로 빠져요. 새 Firebase 기능을 쓰면 `tools/leader-entry.js`에도 적어야 해요 (`tests/sdk-parts.test.mjs`가 봐요).
- 지난 달 링크의 답은 그 달을 볼 때만 받아요. 저절로 다시 그리기(`bgRender`)는 모아서 한 번만 해요.

## 시험

```
cd tools && npm install            # 한 번만
cd ..
node tests/e2e.mjs                  # 팀장 + 팀원 두 페이지를 가짜 서버로 이어서 끝까지
node tests/leader.test.mjs          # 팀장 앱 기본 기능 (배정, 마감, 못 하는 날 등)
node tests/leader-extra.test.mjs    # 로그인 오류, 저장 실패, 끊김
node tests/member.test.mjs          # 팀원 페이지 (달력, 답하기, 내가 맡은 자리, 달력 파일)
node tests/real.test.mjs            # 진짜 Firebase 묶음으로 열기 (네트워크 막고)
node tests/shots.test.mjs           # 화면 크기, 글자 크기, 스크린샷
node tests/teams.test.mjs           # 옮기기(로컬/클라우드+링크), 다른 팀 화면일 때 답 도착, 팀 지우기, 클라우드 쓰기 없음
node tests/teams2.test.mjs          # 같은 날 다른 팀, 같은 사람 묻기, 이름 겹침/바꾸기, 지우기
node tests/teams3.test.mjs          # 임시 멤버, 두 기기 충돌(v2), 360px, 스크린샷(shots3)
node tests/offtab.test.mjs         # 일정 취합 탭: 링크로만 받기, 재촉 문구, 직접 고치기
node tests/sheets.test.mjs         # 아래에서 올라오는 시트(날짜 상세·모이는 날·직접 고치기·설정)와 움직임
node tests/offsheet.test.mjs       # 날짜별로 못 하는 팀원 시트: 끌어서 펼치기·닫기, 공유한 뒤 수정하면 안내 숨기기
node tests/role-need.test.mjs      # 역할마다 하루 인원: 팀 추가 화면, 역할 고치기, 지난달은 그대로, 줄일 때 확인
node tests/plus.test.mjs           # 플러스 구독: 출시 전에는 그대로, 안내와 결제·확인·복원, 끝난 뒤
node tests/off-seen.test.mjs       # 날짜별로 못 하는 팀원의 빨간 점: 열어 보면 사라지고, 못 하는 날이 새로 생기면 다시
node tests/fixes-1225.test.mjs     # 배정표 아래쪽 배치, 모이는 요일 기본값, 초기화 버튼, 뱃지, 팀 추가, 비밀번호 화면
node tests/choice-splash.test.mjs  # 어느 자료를 쓸까요(고르고 확인·초기화), 로딩 화면, 테마 색상, 링크 칸 자리
node tests/teamscreen-share.test.mjs # 팀 추가 화면, 역할, 모든 날에 적용, 링크 창/줄, 배정결과 공유
node tests/app-bridge.test.mjs      # 안드로이드 앱 연결(가짜 MateunjariNative): 로그인, 복사, 공유, 뒤로 가기, 브라우저는 그대로
(cd functions && npm ci && npm test)  # 알림 함수 (가짜 Firestore, 네트워크 없음)
node tests/part10.test.mjs         # 설정 2차: 화면 모드, 글자 크기(아주 크게), 시작 화면, 영어 전체 훑기(한글 누출 검사), 앱 잠금, 계정 삭제, 정보 페이지, 팀원 페이지 영어(스크린샷 shots10)
node tests/part9.test.mjs          # 임시 멤버 후보, 복사/토스트, 달력, 칸 아래 오류, 포커스 가운데 맞춤, 역할 기본값(스크린샷 shots9)
node tests/gather-deadline.test.mjs # 모이는 날, 답장 마감 날짜+시간(정확한 분, KST 아닌 기기), 저장 토스트
```

시험은 Playwright와 Chrome이 필요해요. 가짜 서버(`tests/harness.mjs`)는 `firestore.rules`를 JS로 옮겨서, 페이지가 보내는 모든 쓰기가 규칙의 항목과 형식에 맞는지 검사해요.
진짜 Firebase에 붙어 보는 시험은 들어 있지 않아요. 배포 뒤 아래 순서로 한 번 눈으로 확인해 주세요.

1. 팀장 앱에서 구글 로그인, 팀 만들기, 링크 만들기
2. 다른 폰에서 링크를 열어 답하기, 팀장 화면에 바로 나타나는지
3. 배정결과 공유(배정 확정) 후 팀원 화면에서 내가 맡은 자리와 달력 넣기

## 설정, 언어, 앱 잠금

- 기기마다 따로 저장해요(`rota.prefs.v1`: 화면 모드, 글자 크기, 시작 화면, 언어). 서버로는 보내지 않아요. `index.html` 머리의 작은 스크립트가 화면 모드와 글자 크기를 먼저 정해서 깜빡이지 않아요.
- 문장은 `T('한국어 문장')`으로 감싸고, 영어는 `en.js`에 같은 한국어 문장을 키로 적어요. `{이름}` 자리표시는 그대로 두고, 단복수가 달라지는 곳은 함수 값으로 적어요. 사용자가 입력한 이름, 팀, 역할은 번역하지 않아요.
- 앱 잠금: 숫자 4자리를 소금 친 PBKDF2-SHA256(10만 번)으로만 저장해요(`rota.lock.v1`). 5번 틀리면 30초 기다려요. 앱을 열 때와 1분 넘게 다른 화면에 있다가 돌아올 때 잠겨요. 이용약관/개인정보처리방침 페이지로 넘어갔다 돌아올 때는 15분 동안 다시 잠그지 않아요.
- 계정 삭제: 내 링크와 받은 답 → 팀 자료(`leaders/{uid}`) → 구글 로그인 계정 순서로 지워요. 오래 로그인해 있었으면 구글 로그인을 한 번 더 해요. 중간에 멈추면 남은 것을 알려 주고 다시 시도할 수 있어요. 규칙 변경은 필요 없어요.
- 웹 쪽 버전 표시(`WEB_VERSION`)는 `index.html`에서 바꿔요.
