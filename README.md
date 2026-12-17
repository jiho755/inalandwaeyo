# 봉사 순번표

교회 봉사팀 팀장이 한 달 순번을 짜고, 팀원은 링크 하나로 안 되는 날을 답하는 웹 앱이에요.
GitHub Pages로 올리고, 저장과 답 받기는 Firebase(Firestore, 구글 로그인)를 써요.

- 팀장 앱: `https://jiho755.github.io/service-rota/`
- 팀원 링크: `https://jiho755.github.io/service-rota/r/#<링크번호>` (팀장 앱이 만들어 줘요)

## 폴더 구조

```
index.html          팀장 앱 (로그인 없이도 이 폰에서 쓸 수 있어요)
r/index.html        팀원 페이지 (로그인 없음, 검색에 안 나오게 noindex)
vendor/             Firebase를 묶은 파일 (빌드 결과, 같이 올려요)
tools/              묶는 도구: package.json, build.mjs, leader-entry.js, member-entry.js
tests/              playwright 시험 (페이지에는 안 올라가요)
firestore.rules     Firestore 보안 규칙 (Firebase 콘솔에 붙여 넣는 파일)
.nojekyll           GitHub Pages가 파일을 그대로 올리게 하는 빈 파일
```

페이지 코드는 Firebase를 직접 부르지 않고 `backend`라는 한 곳만 거쳐요. 분석(analytics)은 쓰지 않아요.

## Firebase 설정 (처음 한 번)

1. Firebase 콘솔에서 프로젝트 `service-rota-f45ef`를 열어요.
2. Authentication에서 로그인 방법 Google을 켜요. 승인된 도메인에 `jiho755.github.io`가 있는지 확인해요.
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

## 시험

```
cd tools && npm install            # 한 번만
cd ..
node tests/e2e.mjs                  # 팀장 + 팀원 두 페이지를 가짜 서버로 이어서 끝까지
node tests/leader.test.mjs          # 팀장 앱 기본 기능 (배정, 답 붙여넣기 등)
node tests/leader-extra.test.mjs    # 로그인 오류, 저장 실패, 끊김
node tests/member.test.mjs          # 팀원 페이지 (달력, 답하기, 내 봉사, 달력 파일)
node tests/real.test.mjs            # 진짜 Firebase 묶음으로 열기 (네트워크 막고)
node tests/shots.test.mjs           # 화면 크기, 글자 크기, 스크린샷
```

시험은 Playwright와 Chrome이 필요해요. 가짜 서버(`tests/harness.mjs`)는 `firestore.rules`를 JS로 옮겨서, 페이지가 보내는 모든 쓰기가 규칙의 항목과 형식에 맞는지 검사해요.
진짜 Firebase에 붙어 보는 시험은 들어 있지 않아요. 배포 뒤 아래 순서로 한 번 눈으로 확인해 주세요.

1. 팀장 앱에서 구글 로그인, 팀 만들기, 링크 만들기
2. 다른 폰에서 링크를 열어 답하기, 팀장 화면에 바로 나타나는지
3. 순번 확정하고 올리기 후 팀원 화면에서 내 봉사와 달력 넣기
