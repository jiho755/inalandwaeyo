// 약관에서 돌아오면 설정 탭, 설정 선택 목록 테두리가 잘리지 않음
import { chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const d = await device(browser, makeStore(), { w: 360, h: 800 }), p = d.page;
await p.goto(base); await p.waitForSelector('.tsw');
await p.locator('nav button', { hasText: '설정' }).click();
await p.locator('[data-fk=s-theme]').click(); await p.waitForTimeout(300);
const clip = await p.evaluate(() => { const b = document.querySelector('.cand[aria-pressed=true]').getBoundingClientRect(), s = document.querySelector('.dlg-scroll').getBoundingClientRect(), l = document.querySelector('.dlg-list'); return [b.left - s.left, s.right - b.right, l.scrollWidth <= l.clientWidth]; });
ok(clip[0] >= 0 && clip[1] >= 0 && clip[2], 'selected option border not cut', clip);
await p.screenshot({ path: '/home/claude/rota/shots12/choose.png' });
await p.keyboard.press('Escape');
for (const [fk, page] of [['s-terms', 'terms'], ['s-privacy', 'privacy']]) {
  await p.locator('[data-fk=' + fk + ']').click(); await p.waitForURL(new RegExp(page + '\\.html'));
  await p.locator('#back').click(); await p.waitForSelector('nav');
  ok(await p.locator('nav button[aria-current=page]').innerText() === '설정', page + ': back link returns to 설정');
  await p.locator('[data-fk=' + fk + ']').click(); await p.waitForURL(new RegExp(page + '\\.html'));
  await p.goBack(); await p.waitForSelector('nav');
  ok(await p.locator('nav button[aria-current=page]').innerText() === '설정', page + ': phone back returns to 설정');
}
await p.reload(); await p.waitForSelector('nav');
ok(await p.locator('nav button[aria-current=page]').innerText() !== '설정', 'normal start is not 설정');
summary(); await browser.close(); srv.close();
