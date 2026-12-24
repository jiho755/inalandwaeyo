/* 폰 설정에서 고른 글씨체를 화면에 써요. 갤럭시에서 고른 글씨체는 웹 화면까지 전해지지 않아서,
   안드로이드 앱 1.3.6부터 앱이 그 글꼴 파일을 내줘요 (android 의 PhoneFont.kt). 고른 글씨체가 없거나
   브라우저, 예전 앱이면 폰 기본 글씨체를 써요. */
(function () {
  var v = /MateunjariApp\/(\d+)\.(\d+)\.(\d+)/.exec(navigator.userAgent || '');
  if (!v || v[1] * 1e6 + v[2] * 1e3 + +v[3] < 1003006 || !window.FontFace || !document.fonts) return;
  var load = function (name, weight) { return new FontFace('Phone Font', 'url(/__phone-font/' + name + ')', { weight: weight }).load(); };
  Promise.all([load('regular', '100 500'), load('bold', '600 900').catch(function () { return null; })]).then(function (fs) {
    fs.forEach(function (f) { if (f) document.fonts.add(f); });   // 굵은 글꼴이 없으면 화면이 알아서 굵게 그려요
    window.dispatchEvent(new Event('resize'));                    // 글자 폭이 달라졌으니 자리를 다시 잡아요
  }).catch(function () { /* 고른 글씨체가 없어요 */ });
})();
