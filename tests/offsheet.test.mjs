// 날짜별로 못 하는 사람(아래에서 올라오는 시트), 공유한 뒤 수정하면 '배정 결과를 공유했어요' 숨기기, 긴 토스트
import { answerOne, createTeam, chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const main = p => p.locator('main').innerText();
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const NAMES = ['김서연', '이도윤', '박지우', '최민준'];
const box = p => p.evaluate(() => { const b = document.querySelector('dialog[open]').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, h: b.height, w: b.width, vh: innerHeight, vw: innerWidth }; });
const isOpen = async p => (await p.locator('dialog[open]').count()) === 1;

for (const scheme of ['light', 'dark']) {
  const { page: p, ctx } = await device(browser, makeStore(), { w: 390, h: 844, colorScheme: scheme, date: new Date(2026, 11, 17, 12) });
  await p.goto(base); await p.waitForSelector('.tsw');
  await createTeam(p, { name: '시트팀', roles: ['접수'], members: NAMES }); await tab(p, '일정 취합');
  const ds = await p.evaluate(() => { const R = window.__rota, s = R.getState(), d = R.monthDates(s, s.month); s.off[s.members[0].id] = [d[0]]; s.off[s.members[1].id] = [d[0], d[1]]; return d; });
  await tab(p, '배정표'); await tab(p, '일정 취합');
  ok((await main(p)).includes('날짜별로 못 하는 사람') && (await p.locator('main .sumrow').count()) === 0, scheme + ': only the name shows on the screen');
  const b = p.locator('button[data-fk=offdays]');
  ok(await b.evaluate(e => e.offsetHeight >= 44 && e.scrollWidth <= e.clientWidth + 1), scheme + ': it is a button');
  await b.scrollIntoViewIfNeeded(); await p.screenshot({ path: '/tmp/offsheet-btn-' + scheme + '.png' });
  await b.click(); await sleep(60); const mid = await box(p); await sleep(400); let r = await box(p);
  ok(mid.top > r.top + 5, scheme + ': slides up', [mid.top, r.top]);
  ok(Math.abs(r.bottom - r.vh) < 1 && Math.abs(r.h - r.vh / 2) < 2 && r.w === r.vw, scheme + ': half-height sheet at the bottom', r);
  const rows = await p.locator('dialog[open] .sumrow').allInnerTexts();
  ok(rows.length === ds.length && rows[0].includes('김서연') && rows[0].includes('이도윤') && rows[1].includes('이도윤') && !rows[1].includes('김서연') && rows[2].includes('못 하는 사람이 없어요'), scheme + ': names per date', rows);
  ok((await p.locator('#dlgTitle').innerText()) === '날짜별로 못 하는 사람' && await p.evaluate(() => { const h = document.querySelector('.sh-head h2').getBoundingClientRect(), x = document.querySelector('[data-fk=shclose]').getBoundingClientRect(); return Math.abs(h.left + h.width / 2 - innerWidth / 2) < 1 && x.left < 20 && x.width >= 44 && x.right <= h.left + 1 && Math.abs((x.top + x.bottom) / 2 - (h.top + h.bottom) / 2) < 1.5; }), scheme + ': X on the left, title centred');
  await p.screenshot({ path: '/tmp/offsheet-half-' + scheme + '.png' });
  // 위로 끌면 화면 가득
  const drag = async (dy, ms = 0) => { const q = await box(p), x = 260; await p.mouse.move(x, q.top + 12); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(x, q.top + 12 + dy * i / 8); await sleep(ms || 8); } await sleep(ms ? 150 : 0); await p.mouse.up(); await sleep(400); };
  await drag(-300); r = await box(p); ok(Math.abs(r.h - r.vh * 0.94) < 2 && Math.abs(r.bottom - r.vh) < 1, scheme + ': drag up opens it fully', r);
  await p.screenshot({ path: '/tmp/offsheet-full-' + scheme + '.png' });
  await drag(300, 25); r = await box(p); ok(await isOpen(p) && Math.abs(r.h - r.vh / 2) < 2, scheme + ': drag down goes back to half', r);
  await drag(30, 25); r = await box(p); ok(await isOpen(p) && Math.abs(r.h - r.vh / 2) < 2 && Math.abs(r.bottom - r.vh) < 1, scheme + ': a small drag springs back', r);
  await drag(250, 25); ok(!(await isOpen(p)), scheme + ': drag further down closes');
  // 목록을 끌어 내려도 닫혀요 (터치)
  await b.click(); await sleep(400);
  const cdp = await ctx.newCDPSession(p), pt = y => [{ x: 200, y }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(560) });
  for (let y = 575; y <= 800; y += 25) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pt(y) }); await sleep(10); }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(450);
  ok(!(await isOpen(p)), scheme + ': pulling the list down closes');
  // X, 바깥, 뒤로가기, Esc
  for (const [n, f] of [['X', () => p.locator('button[data-fk=shclose]').click()], ['outside', () => p.mouse.click(200, 100)], ['back key', () => p.evaluate(() => window.__appBack())], ['Escape', () => p.keyboard.press('Escape')]]) {
    await b.click(); await sleep(350); await f(); await sleep(400); ok(!(await isOpen(p)) && (await p.locator('h1').first().innerText()) === '일정 취합', scheme + ': ' + n + ' closes');
  }
  // 다음에 여는 팝업에는 시트 모양이 남지 않아요
  await tab(p, '배정표'); await p.locator('button[data-fk=monthview]').click(); await p.waitForSelector('dialog[open]');
  ok(await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return !d.className && !d.getAttribute('style'); }), scheme + ': next dialog is a normal one'); await p.keyboard.press('Escape');
  // 긴 토스트는 잘리지 않아요
  await p.locator('button[data-fk="cal:' + ds[0] + '"]').click(); await p.locator('button[data-fk^="rrm:"]').first().click(); if (await isOpen(p)) await p.locator('dialog[open] button.red').click();
  ok(await until(() => p.evaluate(() => { const t = document.getElementById('toast'), r = t.getBoundingClientRect(); return t.textContent.includes('인원 조정에서') && t.scrollWidth <= t.clientWidth + 1 && r.left >= 8 && r.right <= innerWidth - 8; })), scheme + ': long toast is not cut off');
  await p.screenshot({ path: '/tmp/offsheet-toast-' + scheme + '.png' });
  ok(p.errs.length === 0, scheme + ': no errors', p.errs);
}

/* 공유한 뒤 고치면 '배정 결과를 공유했어요'를 숨겨요 */
{
  const { page: p } = await device(browser, makeStore(), { w: 390, h: 844, date: new Date(2026, 11, 17, 12) });
  await p.goto(base); await p.waitForSelector('.tsw');
  await p.evaluate(() => { window.__nextSignIn = { uid: 'u1', email: 'leader@example.com' }; });
  await tab(p, '설정'); await p.locator('button[data-fk=signin]').click(); await until(async () => (await main(p)).includes('leader@example.com'));
  await createTeam(p, { name: '공유팀', roles: ['접수'], members: NAMES });
  await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true }); });
  await tab(p, '배정표'); await p.evaluate(() => window.__rota.runAuto());
  const share = async () => { await tab(p, '배정표'); await answerOne(p); await p.locator('button[data-fk=share]').click(); await p.waitForSelector('dialog[open]'); const go = p.locator('dialog[open] .btn.fill'); if (!(await p.locator('dialog[open] textarea').count())) { await go.click(); await until(async () => (await p.locator('dialog[open] textarea').count()) > 0); } await p.evaluate(() => window.__appBack()); await sleep(200); };
  const SH = '배정 결과를 공유했어요', off = async () => { await tab(p, '일정 취합'); return (await main(p)).includes(SH); }, plan = async () => { await tab(p, '배정표'); return (await main(p)).includes(SH); };
  await share();
  ok(await off() && await plan(), 'shown right after sharing', [await off(), await plan()]);
  await p.reload(); await p.waitForSelector('nav'); await until(() => p.evaluate(() => window.__rota.sync.ready)); ok(await off() && await plan(), 'still shown after reload');
  // 일정 취합에서 못 하는 날을 고침
  await tab(p, '일정 취합'); await p.locator('button[data-fk=hand]').click();
  const free = await p.evaluate(() => { const R = window.__rota, s = R.getState(), d = R.monthDates(s, s.month); for (const m of s.members) for (const x of d) if (!Object.values(s.plan[x] || {}).flat().some(a => a.m === m.id)) return [m.id, x]; });
  await p.locator('button[data-fk="sel:' + free[0] + '"]').click(); await p.locator('button[data-fk="off:' + free[1] + '"]').click(); await sleep(150);
  ok(!(await off()) && !(await plan()), 'hidden on both tabs after an edit in 일정 취합');
  await p.reload(); await p.waitForSelector('nav'); await until(() => p.evaluate(() => window.__rota.sync.ready)); ok(!(await off()) && !(await plan()), 'still hidden after reload');
  await share(); ok(await off() && await plan(), 'shown again after sharing again');
  // 배정표에서 사람을 바꿈
  await tab(p, '배정표'); await p.locator('button.slot').first().click(); await p.locator('dialog[open] .cand[aria-pressed=false]').first().click(); await sleep(200);
  ok(!(await off()), 'hidden after an edit in 배정표'); ok(!(await plan()) && (await main(p)).includes('공유한 배정과 달라요'), '배정표 says it differs');
  ok(p.errs.length === 0, 'share: no errors', p.errs);
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
