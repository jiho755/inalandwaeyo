// 첫 실행 가이드: 처음 연 사람에게 한 번, 마지막은 설정의 구글로 로그인, 설정에서 다시 보기
import { chromium, startServer, makeStore, device, createTeam, ok, summary } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const SHOT = '/home/claude/rota/shots12/';
const d = await device(browser, makeStore(), { w: 360, h: 800, tour: true }), p = d.page;
await p.goto(base); await p.waitForSelector('.tour-b', { timeout: 8000 });
const cur = () => p.evaluate(() => ({ t: document.querySelector('#tourT').textContent, n: document.querySelector('.tour-n').textContent, next: document.querySelector('[data-fk=tour-next]').textContent, tab: document.querySelector('nav button[aria-current=page]').dataset.tab }));
let c = await cur(); ok(c.t === '팀 선택' && c.n === '1/5' && c.tab === 'plan', 'first launch shows the guide, step 1', c);
await p.screenshot({ path: SHOT + 'tour-1.png' });
const titles = [c.t];
for (let i = 0; i < 4; i++) { await p.locator('[data-fk=tour-next]').click(); await p.waitForTimeout(400); c = await cur(); titles.push(c.t); if (i < 3) await p.screenshot({ path: SHOT + 'tour-' + (i + 2) + '.png' }); }
ok(titles.join('|') === '팀 선택|배정표|팀 관리|일정 취합|설정에서 로그인', 'steps in order', titles);
ok(c.tab === 'settings' && c.next === '로그인하기' && c.n === '5/5', 'last step opens 설정 and points at 구글로 로그인', c);
const sp = await p.evaluate(() => { const a = document.querySelector('.tour-sp').getBoundingClientRect(), b = document.querySelector('[data-fk=signin]').getBoundingClientRect(); return a.left <= b.left && a.right >= b.right && a.top <= b.top && a.bottom >= b.bottom; });
ok(sp, 'spotlight covers the sign-in button');
await p.screenshot({ path: SHOT + 'tour-5.png' });
await p.locator('[data-fk=tour-prev]').click(); await p.waitForTimeout(400); c = await cur();
ok(c.t === '일정 취합' && c.tab === 'plan', 'previous goes back to the 배정표 screen', c);
await p.locator('[data-fk=tour-x]').click();
ok((await p.locator('.tour').count()) === 0, 'close removes the guide');
await p.reload(); await p.waitForSelector('nav'); await p.waitForTimeout(1500);
ok((await p.locator('.tour').count()) === 0, 'shown only once');
await p.locator('nav button', { hasText: '설정' }).click(); await p.locator('[data-fk=s-tour]').click(); await p.waitForSelector('.tour-b');
c = await cur(); ok(c.t === '팀 선택' && c.tab === 'plan', '설정 > 가이드 다시 보기 opens it again', c);
await p.keyboard.press('Escape'); ok((await p.locator('.tour').count()) === 0, 'Escape closes');
ok(p.errs.length === 0, 'no errors', p.errs);
// 이미 우리 팀을 쓰던 사람에게는 띄우지 않아요
const d2 = await device(browser, makeStore(), { w: 360, h: 800, tour: true }), q = d2.page;
await q.goto(base); await q.waitForSelector('.tour-b'); await q.locator('[data-fk=tour-x]').click();
await createTeam(q, { name: '우리팀' }); await q.waitForTimeout(500);
await q.evaluate(() => localStorage.removeItem('rota.tour.v1'));
await q.reload(); await q.waitForSelector('nav'); await q.waitForTimeout(1500);
ok((await q.locator('.tour').count()) === 0, 'existing users (own teams) do not get the guide');
// 영어
const d3 = await device(browser, makeStore(), { w: 360, h: 800, tour: true, locale: 'en-US' }), e = d3.page;
await e.goto(base + '?lang=en'); await e.waitForSelector('.tour-b');
ok(!/[가-힣]/.test(await e.locator('.tour-b').innerText()), 'guide in English has no Korean', await e.locator('.tour-b').innerText());
const bad = summary(); await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
