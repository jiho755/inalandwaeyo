// 약관에서 돌아오면 설정 탭, 설정 선택 목록 테두리가 잘리지 않음
import { chromium, startServer, makeStore, device, ok, summary, sheetOpen, closeSheet } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const d = await device(browser, makeStore(), { w: 360, h: 800 }), p = d.page;
await p.goto(base); await p.waitForSelector('.tsw');
await p.locator('nav button', { hasText: '설정' }).click();
await p.locator('[data-fk=s-theme]').click(); await p.waitForSelector('#sheet.on'); await p.waitForTimeout(300);
const clip = await p.evaluate(() => { const b = document.querySelector('.cand[aria-pressed=true]').getBoundingClientRect(), s = document.querySelector('#sheet .sh-scroll').getBoundingClientRect(), l = document.querySelector('#sheet .dlg-list'); return [b.left - s.left, s.right - b.right, l.scrollWidth <= l.clientWidth]; });
ok(clip[0] >= 0 && clip[1] >= 0 && clip[2], 'selected option border not cut', clip);
await p.screenshot({ path: '/home/claude/rota/shots12/choose.png' });
await closeSheet(p);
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
// 화면 스크롤 막대: 팝업과 같은 모양, 넘길 때만 보임
await p.setViewportSize({ width: 360, height: 420 }); await p.locator('nav button', { hasText: '일정 취합' }).click(); await p.waitForTimeout(300);   // 화면 전체를 넘기는 탭 (고치기 목록은 시트로 옮겨서, 낮은 화면으로 넘길 거리를 만들어요)
const pb = () => p.evaluate(() => { const b = document.getElementById('pbar'), i = b.firstElementChild, cs = getComputedStyle(b); return { hidden: b.hidden, op: +cs.opacity, w: b.getBoundingClientRect().width, bg: cs.backgroundColor, th: getComputedStyle(i).backgroundColor, dlgTh: null }; });
let st = await pb(); ok(!st.hidden && st.op === 0 && st.w === 4 && st.bg === 'rgba(0, 0, 0, 0)', 'page bar ready, hidden while still, 4px, no track', st);
await p.mouse.wheel(0, 600); await p.waitForTimeout(250); const on = await pb();
await p.waitForTimeout(1600); const off = await pb();
ok(on.op > 0.9 && off.op === 0, 'page bar shows while scrolling and fades after', [on.op, off.op]);
const nativeW = await p.evaluate(() => window.innerWidth - document.documentElement.clientWidth);
ok(nativeW === 0, 'no native page scrollbar', nativeW);
await p.mouse.wheel(0, 300); await p.waitForTimeout(150); await p.screenshot({ path: '/home/claude/rota/shots12/pagebar.png' });
const bad = summary(); await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
