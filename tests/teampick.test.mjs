// 팀 선택 항목, 임시 멤버 창의 한 줄 버튼
import { chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const [w, scheme] of [[360, 'light'], [320, 'dark']]) {
  const d = await device(browser, makeStore(), { w, h: 800, colorScheme: scheme }), p = d.page;
  await p.goto(base); await p.waitForSelector('.tsw');
  const nav = t => p.locator('nav button', { hasText: t }).click();
  const wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  for (const [t, title] of [['배정표', '배정표'], ['못 하는 날', '못 하는 날']]) {
    await nav(t);
    ok((await p.locator('h1').first().innerText()) === title, w + ' title ' + title);
    const same = await p.evaluate(() => { const hs = [...document.querySelectorAll('main .sec h2')], a = hs.find(x => x.textContent === '팀 선택'), b = document.createElement('h2'); a.parentNode.append(b); const r = getComputedStyle(a).fontSize === getComputedStyle(b).fontSize; b.remove(); return r && a.parentNode.querySelector('.tsw').offsetHeight >= 44; });
    ok(same && (await p.locator('.tsw').count()) === 1, w + ' one 팀 선택 item like the other items on ' + t);
    ok((await wide()) <= 0, w + ' no overflow on ' + t);
    await p.screenshot({ path: '/home/claude/rota/shots7/pick-' + w + '-' + (t === '배정표' ? 'plan' : 'off') + '.png' });
  }
  await p.locator('.tsw').click(); await p.locator('dialog[open] .cand', { hasText: '공연팀' }).click();
  ok((await p.locator('.tsw .nm').innerText()) === '공연팀', w + ' switches team');
  await nav('설정'); ok((await p.locator('.tsw').count()) === 0, w + ' 설정 has no team selector');
  await nav('팀 관리'); await p.locator('.tcard', { hasText: '운영팀' }).click(); await p.locator('button[data-fk=tmpadd], button', { hasText: '임시 멤버 추가' }).first().click();
  const rows = await p.locator('dialog[open] .pick .chip').evaluateAll(els => els.map(e => { const r = document.createRange(); r.selectNodeContents(e); return [e.textContent, r.getClientRects().length, e.offsetHeight, e.scrollWidth <= e.clientWidth + 1]; }));
  ok(rows.length >= 8 && rows.every(x => x[1] === 1 && x[2] >= 44 && x[2] <= 48 && x[3]), w + ' dates and roles on one line', JSON.stringify(rows));
  await p.screenshot({ path: '/home/claude/rota/shots7/pick-' + w + '-temp.png' });
  ok(d.page.errs ? d.page.errs.length === 0 : true, 'no errors');
}
await browser.close(); srv.close(); summary();
