// 스크린샷(390x844) + 360px 넘침/글자 크기/터치 크기 점검
import { chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 7000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const store = makeStore(); const SHOT = '/home/claude/rota/shots2/';
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const gs = p => p.evaluate(() => window.__rota.getState());
const audit = async (p, name) => {
  const r = await p.evaluate(() => {
    const bad = [], small = [];
    document.querySelectorAll('button, input, select, textarea, a.btn, [role=button]').forEach(e => { const b = e.getBoundingClientRect(); if (!b.width || e.closest('dialog:not([open])')) return; if (b.height < 43.5 && !e.matches('input[type=checkbox],input[type=radio]') && getComputedStyle(e).visibility !== 'hidden') bad.push((e.getAttribute('aria-label') || e.textContent || e.id).trim().slice(0, 14) + ':' + Math.round(b.height)); });
    document.querySelectorAll('body *').forEach(e => { if (e.children.length || !e.textContent.trim() || e.closest('dialog:not([open])')) return; const f = parseFloat(getComputedStyle(e).fontSize); if (f < 12.99 && getComputedStyle(e).display !== 'none') small.push(e.textContent.trim().slice(0, 12) + ':' + f); });
    return { bad: bad.slice(0, 6), small: small.slice(0, 6), over: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  ok(!r.over && !r.bad.length && !r.small.length, 'layout ok: ' + name, JSON.stringify(r));
};
async function run(scheme) {
  const sfx = scheme === 'dark' ? '-dark' : '';
  const L = await device(browser, store, { w: 390, h: 844, colorScheme: scheme, user: { uid: 'u' + scheme, email: 'leader@example.com' } }); const p = L.page;
  await p.goto(base); await p.waitForSelector('.sample');
  await p.screenshot({ path: SHOT + 'l-1-sample' + sfx + '.png' });
  await p.locator('main button', { hasText: '새로 시작' }).first().click(); await p.locator('dialog[open] button', { hasText: '새로 시작' }).click();
  await tab(p, '설정'); await p.locator('#teamName').fill('미디어팀'); await p.locator('#teamName').blur();
  for (const r of ['자막', '카메라', '음향']) { await p.locator('#newRole').fill(r); await p.locator('#newRole').press('Enter'); }
  await tab(p, '팀원'); await p.locator('#bulk').fill('김서연\n이도윤\n박지우\n최민준\n정하은\n강현우'); await p.locator('main button', { hasText: '한꺼번에 더하기' }).click();
  await tab(p, '설정'); await p.locator('#tStart').fill('09:00'); await p.locator('#tEnd').fill('12:00'); await p.locator('#place').fill('본당 2층 미디어실'); await p.locator('#place').blur();
  await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: SHOT + 'l-2-team' + sfx + '.png' }); await audit(p, 'team ' + scheme);
  ok(!(await p.evaluate(() => document.body.innerText)).split('\n').includes('null'), 'team ' + scheme + ': null 글자가 안 보임');
  await tab(p, '못 하는 날'); await p.locator('#deadline').fill('2026-12-20');
  await p.screenshot({ path: SHOT + 'l-3-off-nolink' + sfx + '.png' });
  await p.locator('button', { hasText: '링크 만들기' }).first().click(); await until(async () => !!(await gs(p)).polls['2027-01']);
  const pid = (await gs(p)).polls['2027-01'].id; const st = await gs(p);
  const ids = st.members.map(m => m.id);
  const M = await device(browser, store, { w: 390, h: 844, colorScheme: scheme }); const m = M.page;
  await m.goto(base + 'r/#' + pid); await m.waitForSelector('.nm');
  await m.locator('.nm', { hasText: '김서연' }).click(); await m.waitForSelector('table.cal'); await m.locator('button.svc').nth(1).click(); await m.click('#sendbtn'); await m.waitForSelector('h1:has-text("답을 보냈어요")');
  await m.screenshot({ path: SHOT + 'm-3-done' + sfx + '.png' });
  const M2 = await device(browser, store, { w: 390, h: 844, colorScheme: scheme }); const m2 = M2.page;
  await m2.goto(base + 'r/#' + pid); await m2.waitForSelector('.nm'); await m2.click('#addopen'); await m2.fill('#newname', '새로온사람'); await m2.click('#newok'); await m2.waitForSelector('table.cal'); await m2.locator('button.svc').nth(2).click(); await m2.click('#sendbtn'); await m2.waitForSelector('h1:has-text("답을 보냈어요")');
  await until(async () => (await p.locator('main').innerText()).includes('목록에 없는 이름'));
  await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: SHOT + 'l-4-off-link' + sfx + '.png' }); await audit(p, 'off ' + scheme);
  await p.evaluate(() => window.scrollTo(0, 560)); await p.screenshot({ path: SHOT + 'l-5-off-responses' + sfx + '.png' });
  await tab(p, '순번표'); await p.locator('button', { hasText: '자동으로 짜기' }).first().click(); await p.screenshot({ path: SHOT + 'l-6-plan' + sfx + '.png' }); await audit(p, 'plan ' + scheme);
  await p.locator('button', { hasText: '순번 확정하고 올리기' }).click(); await p.waitForSelector('dialog[open]'); await p.screenshot({ path: SHOT + 'l-7-publish-dlg' + sfx + '.png' });
  const dl = (await p.locator('dialog[open]').innerText()); if (dl.includes('그래도')) { await p.locator('dialog[open] button', { hasText: /^올리기$/ }).click(); await p.waitForSelector('dialog[open]:has-text("순번을 올렸어요")'); await p.screenshot({ path: SHOT + 'l-8-published-dlg' + sfx + '.png' }); }
  await p.locator('dialog[open] button', { hasText: '닫기' }).click(); await p.waitForFunction(() => !document.querySelector('dialog[open]'));
  await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: SHOT + 'l-9-plan-confirmed' + sfx + '.png' });
  await m.reload(); await m.waitForSelector('h1'); await m.getByRole('button', { name: '다른 사람이에요' }).click().catch(() => {}); await m.waitForSelector('.nm'); const first = (await store.get('polls/' + pid).assignments); const who = Object.values(first)[0][0].name;
  await m.locator('.nm', { hasText: who }).click(); await m.waitForSelector('.day.mine'); await m.screenshot({ path: SHOT + 'm-4-mine' + sfx + '.png' });
  ok(p.errs.length === 0 && m.errs.length === 0 && m2.errs.length === 0, 'no console errors ' + scheme, [p.errs, m.errs, m2.errs]);
  // 360
  await p.setViewportSize({ width: 360, height: 800 }); for (const t of ['설정', '팀원', '못 하는 날', '순번표']) { await tab(p, t); await audit(p, t + ' @360 ' + scheme); }
  await m.setViewportSize({ width: 360, height: 800 }); await audit(m, 'member mine @360 ' + scheme);
}
await run('light'); await run('dark');
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
