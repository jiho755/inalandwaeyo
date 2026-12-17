import { chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 7000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const SHOT = '/home/claude/rota/shots2/';
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const body = p => p.locator('body').innerText();
const seedTeam = async p => { // 새로 시작 + 팀원
  await p.locator('main button', { hasText: '새로 시작' }).first().click(); await p.locator('dialog[open] button', { hasText: '새로 시작' }).click();
  await tab(p, '설정'); await p.locator('#teamName').fill('미디어팀'); await p.locator('#teamName').blur();
  await p.locator('#newRole').fill('자막'); await p.locator('#newRole').press('Enter');
  await tab(p, '팀원'); await p.locator('#bulk').fill('가나\n다라\n마바'); await p.locator('main button', { hasText: '한꺼번에 더하기' }).click(); await tab(p, '설정');
};

/* 1. 카카오톡 인앱 브라우저: 로그인 대신 안내 */
{
  const store = makeStore();
  const d = await device(browser, store, { ua: 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 KAKAOTALK 10.0.0' }); const p = d.page;
  await p.goto(base); await p.waitForSelector('.sample'); await tab(p, '설정');
  await p.locator('button[data-fk=signin]').click();
  await p.waitForSelector('dialog[open]');
  const t = await p.locator('dialog[open]').innerText();
  ok(t.includes('Chrome') && t.includes('삼성 인터넷'), 'in-app browser explains Chrome / Samsung Internet', t);
  await p.screenshot({ path: SHOT + 'l-inapp.png' });
  ok(store.calls === 0 && d.page.errs.length === 0, 'no backend call, no error');
}
/* 2. 팝업 에러: 취소 / 막힘 / 인터넷 */
{
  const store = makeStore(); const d = await device(browser, store); const p = d.page;
  await p.goto(base); await p.waitForSelector('.sample'); await tab(p, '설정');
  for (const [flag, txt] of [[{ error: 'auth/popup-closed-by-user' }, '로그인을 취소했어요'], [{ error: 'auth/popup-blocked' }, '팝업을 허용'], [null, '로그인을 취소했어요']]) {
    await p.evaluate(f => { window.__nextSignIn = f; }, flag); await p.locator('button[data-fk=signin]').click();
    ok(await until(async () => (await body(p)).includes(txt)), 'sign-in error -> ' + txt);
  }
  await p.evaluate(() => { window.__fbOffline = true; window.__nextSignIn = { uid: 'u1', email: 'a@b.c' }; }); await p.locator('button[data-fk=signin]').click();
  ok(await until(async () => (await body(p)).includes('인터넷')), 'sign-in offline -> internet message');
  await p.screenshot({ path: SHOT + 'l-signin-err.png' });
  ok(p.errs.length === 0, 'no console errors');
}
/* 3. 로컬 저장 실패 (용량/차단) */
{
  const store = makeStore(); const d = await device(browser, store); const p = d.page;
  await p.goto(base); await p.waitForSelector('.sample');
  await p.evaluate(() => { const o = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (k === 'rota.v1') { throw new DOMException('full', 'QuotaExceededError'); } return o.call(this, k, v); }; });
  await p.locator('main button', { hasText: '새로 시작' }).first().click(); await p.locator('dialog[open] button', { hasText: '새로 시작' }).click();
  ok(await until(async () => (await body(p)).includes('저장 공간이 부족해서')), 'quota -> plain message');
  ok((await p.locator('.err button').count()) >= 1, 'with a retry button');
  await p.screenshot({ path: SHOT + 'l-quota.png' });
  await p.evaluate(() => { Storage.prototype.setItem = function (k, v) { throw new DOMException('no', 'SecurityError'); }; }); await tab(p, '설정'); await p.locator('#teamName').fill('가'); await p.locator('#teamName').blur();
  await p.locator('.err button').first().click();
  ok(await until(async () => (await body(p)).includes('저장이 막혀 있어요')), 'blocked -> plain message', (await body(p)).slice(0, 300), p.errs);
}
/* 4. 클라우드 오류: 권한 없음 / 걸림(timeout) / 너무 큼 */
{
  const store = makeStore(); const d = await device(browser, store, { user: { uid: 'u1', email: 'a@b.c' } }); const p = d.page;
  await p.goto(base); await p.waitForSelector('.sample'); await until(async () => (await p.locator('#syncline').count()) === 1);
  await seedTeam(p);
  ok(await until(async () => (await p.locator('#syncline').innerText()) === '저장했어요', 8000), 'saved first');
  store.failNext = 'permission-denied'; await p.locator('#teamName').fill('미디어팀2'); await p.locator('#teamName').blur();
  ok(await until(async () => /저장하지 못했어요/.test(await p.locator('#syncline').innerText()), 8000), 'permission-denied -> 저장하지 못했어요');
  ok((await p.locator('button[data-fk=retry]').count()) === 1, 'retry button present');
  await p.locator('button[data-fk=retry]').click();
  ok(await until(async () => (await p.locator('#syncline').innerText()) === '저장했어요', 8000), 'retry works');
  // 걸림
  await p.evaluate(() => { window.__fbHang = true; }); await p.locator('#teamName').fill('미디어팀3'); await p.locator('#teamName').blur();
  ok(await until(async () => (await p.locator('#syncline').innerText()) === '저장 중이에요', 5000), 'hung request shows 저장 중');
  ok(await until(async () => /저장하지 못했어요|인터넷이 끊겨/.test(await p.locator('#syncline').innerText()), 25000), 'hung request times out (does not hang forever)');
  await p.evaluate(() => { window.__fbHang = false; });
  await p.screenshot({ path: SHOT + 'l-team-account.png', fullPage: false });
  ok(p.errs.length === 0, 'no console errors (cloud errors)', p.errs);
  // 링크 만들기 실패
  await tab(p, '못 하는 날'); await p.evaluate(() => { window.__fbHang = false; }); store.failNext = 'unavailable';
  await p.locator('button', { hasText: '링크 만들기' }).first().click();
  ok(await until(async () => (await body(p)).includes('링크를 만들지 못했어요')), 'create link failure -> message');
  ok((await p.evaluate(() => window.__rota.getState().polls['2027-01'])) === undefined, 'no half-created poll in state');
}
ok(true, 'done'); await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
