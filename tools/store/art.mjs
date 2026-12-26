// 스토어 그림 만들기: 폰 화면 6장(1080×1920)과 대표 그림(1024×500), 아이콘(512×512)
// 쓰는 법: node tools/store/raw.mjs RAW폴더 && node tools/store/art.mjs RAW폴더 결과폴더 Pretendard글꼴파일
import { chromium } from '../../tests/harness.mjs';
import fs from 'node:fs';
const [RAW, OUT, FONT] = process.argv.slice(2), b64 = (f, t) => `data:${t};base64,` + fs.readFileSync(f).toString('base64');
const icon = b64(new URL('../../icon-512.png', import.meta.url).pathname, 'image/png'), font = b64(FONT, 'font/ttf');
const base = `@font-face{font-family:P;src:url(${font});font-weight:100 900}*{box-sizing:border-box;margin:0}body{font-family:P,sans-serif;word-break:keep-all;-webkit-font-smoothing:antialiased}`;
const SKY = '#8fd3ff', NAVY = '#1d2b45', CORAL = '#ff6b57', PLUM = '#5b2a4e';
const shots = [
  ['plan', SKY, NAVY, ['모임 배정표,', '이제 쉽게 만들어요'], 'all'],
  ['gather', PLUM, '#fff', ['누가 답했는지', '한눈에 보여요'], 'gather'],
  ['member', CORAL, NAVY, ['팀원은 앱 없이', '링크에서 날짜만 콕'], 'member'],
  ['fill', SKY, NAVY, ['되는 사람으로', '한 달을 자동 배정'], 'day'],
  ['mine', PLUM, '#fff', ['내가 맡은 날을', '링크에서 바로 확인'], 'mine'],
  ['swap', CORAL, NAVY, ['못 가게 되면', '대타도 링크로'], 'swap'],
];
const phone = (bg, ink, t, img) => `<style>${base}body{width:1080px;height:1920px;overflow:hidden;background:${bg};color:${ink}}
h1{position:absolute;left:0;right:0;top:112px;text-align:center;font-size:92px;line-height:1.22;font-weight:800;letter-spacing:-.03em}
.p{position:absolute;left:115px;top:420px;width:850px;height:1700px;padding:20px;border-radius:92px;background:#15161c;box-shadow:0 40px 90px rgba(12,18,34,.32)}
.s{position:relative;width:810px;height:1660px;border-radius:74px;overflow:hidden;background:#fffcfa}.s i{position:absolute;z-index:1;left:50%;top:22px;width:24px;height:24px;margin-left:-12px;border-radius:50%;background:#15161c}
.s img{position:absolute;left:0;top:44px;width:810px;display:block}.d{background:${img === 'day' || img === 'all' ? '#998b95' : '#fffcfa'}}</style><h1>${t.join('<br>')}</h1><div class="p"><div class="s d"><i></i><img src="${b64(`${RAW}/${img}.png`, 'image/png')}"></div></div>`;
const feature = `<style>${base}body{width:1024px;height:500px;overflow:hidden;background:${SKY};color:${NAVY};position:relative}
img{position:absolute;right:28px;top:-6px;width:512px;height:512px}h1{position:absolute;left:72px;top:142px;font-size:96px;font-weight:800;letter-spacing:-.015em;line-height:1}p{position:absolute;left:76px;top:270px;font-size:35px;font-weight:600;line-height:1.42;letter-spacing:-.02em}</style>
<img src="${icon}"><h1>이날안돼요</h1><p>안 되는 날은 링크로 받고<br>배정표는 한 번에</p>`;
const br = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
fs.mkdirSync(OUT, { recursive: true });
const draw = async (html, w, h, f) => { const p = await br.newPage({ viewport: { width: w, height: h } }); await p.setContent('<!doctype html><meta charset="utf-8"><body>' + html); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150); await p.screenshot({ path: `${OUT}/${f}`, omitBackground: false }); await p.close(); };
for (const [i, [k, bg, ink, t, img]] of shots.entries()) await draw(phone(bg, ink, t, img), 1080, 1920, `screenshot_${i + 1}_${k}.png`);
await draw(feature, 1024, 500, 'feature_graphic.png');
fs.copyFileSync(new URL('../../icon-512.png', import.meta.url), `${OUT}/icon_512.png`);
await br.close();
