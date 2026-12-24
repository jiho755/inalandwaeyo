// 팀 선택 항목, 임시 멤버 창의 한 줄 버튼
import { chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const [w, scheme] of [[360, 'light'], [320, 'dark']]) {
  const d = await device(browser, makeStore(), { w, h: 800, colorScheme: scheme }), p = d.page;
  await p.goto(base); await p.waitForSelector('.tsw');
  const nav = t => p.locator('nav button', { hasText: t }).click();
  const wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  for (const [t, title] of [['배정표', '배정표'], ['일정 취합', '일정 취합']]) {
    await nav(t);
    ok((await p.locator('h1').first().innerText()) === title, w + ' title ' + title);
    const same = await p.evaluate(() => { const hs = [...document.querySelectorAll('main .sec h2')], a = hs.find(x => x.textContent === '팀 선택'), b = document.createElement('h2'); a.parentNode.append(b); const r = getComputedStyle(a).fontSize === getComputedStyle(b).fontSize; b.remove(); return r && a.parentNode.querySelector('.tsw').offsetHeight >= 44; });
    ok(same && (await p.locator('.tsw').count()) === 1, w + ' one 팀 선택 item like the other items on ' + t);
    ok((await wide()) <= 0, w + ' no overflow on ' + t);
    await p.screenshot({ path: '/home/claude/rota/shots7/pick-' + w + '-' + (t === '배정표' ? 'plan' : 'off') + '.png' });
  }
  // 팝업이 아니라 버튼 바로 아래로 펼쳐지는 목록
  for (const [t, shot] of [['배정표', 'plan'], ['일정 취합', 'off']]) {
    await nav(t); await p.locator('.tsw').click();
    const g = await p.evaluate(() => { const b = document.querySelector('.tsw').getBoundingClientRect(), l = document.querySelector('.tdrop').getBoundingClientRect(), nav = document.querySelector('nav').getBoundingClientRect(), o = document.querySelector('.topt:last-child').getBoundingClientRect(), hit = document.elementFromPoint(o.left + 20, o.top + o.height / 2); return { gap: l.top - b.bottom, same: Math.abs(l.width - b.width) < 1 && Math.abs(l.left - b.left) < 1, above: l.bottom <= nav.top, hit: !!hit.closest('.topt'), h: o.height }; });
    ok((await p.locator('dialog[open]').count()) === 0 && g.gap >= 0 && g.gap <= 8 && g.same && g.above && g.hit && g.h >= 44, w + ' list opens right under the button on ' + t, JSON.stringify(g));
    ok((await p.locator('.topt').count()) === 2 && (await p.locator('.topt[aria-selected=true]').innerText()).includes('운영팀') && (await p.locator('.tsw').getAttribute('aria-expanded')) === 'true', w + ' current team is marked');
    await p.screenshot({ path: '/tmp/teamdrop-' + w + '-' + shot + '.png' });
    await p.evaluate(() => window.__rota.render && window.__rota.render());
    ok((await p.locator('.topt').count()) === 2, w + ' stays open');
    const m = await p.locator('.mnav h2').first().innerText(), bx = await p.locator('button[data-fk=mnext]').first().boundingBox(), low = await p.evaluate(() => innerHeight - 120);
    await p.mouse.click(10, low);
    ok((await p.locator('.topt').count()) === 0 && (await p.locator('.mnav h2').first().innerText()) === m && !!bx, w + ' tapping outside only closes it');
    await p.locator('.tsw').click(); await p.keyboard.press('Escape'); ok((await p.locator('.topt').count()) === 0 && await p.evaluate(() => document.activeElement.classList.contains('tsw')), w + ' Escape closes, focus back');
    await p.locator('.tsw').click(); ok((await p.evaluate(() => window.__appBack())) === true && (await p.locator('.topt').count()) === 0 && (await p.locator('h1').first().innerText()) === t, w + ' back key closes only the list');
    await p.locator('.tsw').click(); await p.locator('.tdim').click({ position: { x: 5, y: 5 } }); ok((await p.locator('.topt').count()) === 0, w + ' closes again');
  }
  await p.locator('.tsw').click(); await p.locator('.topt', { hasText: '공연팀' }).click();
  ok((await p.locator('.topt').count()) === 0, w + ' closes after choosing');
  ok((await p.locator('.tsw .nm').innerText()) === '공연팀', w + ' switches team');
  await nav('설정'); ok((await p.locator('.tsw').count()) === 0, w + ' 설정 has no team selector');
  await nav('팀 관리'); await p.locator('.tcard', { hasText: '운영팀' }).click(); await p.locator('button[data-fk=tmpadd], button', { hasText: '임시 멤버 추가' }).first().click();
  const rows = await p.locator('dialog[open] .pick .chip').evaluateAll(els => els.map(e => { return [e.textContent, 0, e.offsetHeight, e.scrollWidth <= e.clientWidth + 1]; }));
  ok(rows.length >= 8 && rows.every(x => x[2] >= 44 && x[2] <= 48 && x[3]), w + ' dates and roles on one line', JSON.stringify(rows));
  await p.screenshot({ path: '/home/claude/rota/shots7/pick-' + w + '-temp.png' });
  ok(d.page.errs ? d.page.errs.length === 0 : true, 'no errors');
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
