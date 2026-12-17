// 진짜 vendor 번들로 두 페이지를 열어요. 외부 네트워크는 모두 막아요(가짜 SDK 없음).
import { chromium, startServer, ok, summary } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function pg(url, o = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 800 }, locale: 'ko-KR', ...o });
  await ctx.route(u => !/^http:\/\/127\.0\.0\.1/.test(u.href), r => r.abort());
  const p = await ctx.newPage(); p.errs = []; p.reqs = [];
  p.on('pageerror', e => p.errs.push('pageerror ' + e.message));
  p.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED|Failed to load resource|net::|@firebase\//.test(m.text())) p.errs.push('console ' + m.text()); });
  p.on('request', r => p.reqs.push(r.url()));
  await p.goto(url); return p;
}
const L = await pg(base);
await L.waitForSelector('.card, .sample');
ok(await L.evaluate(() => !!window.FB && typeof window.FB.getFirestore === 'function' && typeof window.FB.signInWithPopup === 'function'), 'leader bundle exposes FB (app+auth+firestore)');
ok(await L.evaluate(() => !window.FB.getAnalytics), 'no analytics in bundle');
await L.locator('nav button', { hasText: '설정' }).click();
ok((await L.locator('main').innerText()).includes('구글로 로그인'), 'leader works without login');
await L.locator('button[data-fk=signin]').click();
await new Promise(r => setTimeout(r, 2500));
const t = await L.locator('body').innerText();
ok(/로그인 중|로그인하는 중|로그인 창|로그인하지 못했어요|인터넷/.test(t) && !/undefined|\[object/.test(t), 'blocked sign-in shows a plain message (no silent hang)', t.slice(0, 120));
for (const pp of L.context().pages()) if (pp !== L) await pp.close();
await L.waitForFunction(() => !/로그인 중|로그인하는 중/.test(document.body.innerText), null, { timeout: 15000 }).catch(() => {});
const t2 = await L.locator('body').innerText();
ok(/로그인을 취소했어요|인터넷|로그인하지 못했어요/.test(t2) && (await L.locator('button[data-fk=signin]').count()) === 1, 'closing the popup shows a plain message and the button returns', t2.slice(0, 400));
ok(L.errs.length === 0, 'leader: no script errors', L.errs);
const M = await pg(base + 'r/#RealBundleTest0123456789');
await M.waitForSelector('main', { timeout: 5000 });
ok(await M.evaluate(() => !!window.FB && typeof window.FB.getDoc === 'function' && !window.FB.onSnapshot), 'member bundle is the small lite one');
const ok2 = await M.waitForFunction(() => /인터넷|연결/.test(document.querySelector('main').innerText), null, { timeout: 25000 }).then(() => true, () => false);
ok(ok2, 'member shows offline message with network blocked', (await M.locator('main').innerText()).slice(0, 200));
ok((await M.locator('button', { hasText: '다시' }).count()) >= 1, 'member has a retry button');
ok(M.errs.length === 0, 'member: no script errors', M.errs);
const bad = [...L.reqs, ...M.reqs].filter(u => /google-analytics|googletagmanager|firebase-settings|analytics/.test(u));
ok(bad.length === 0, 'no analytics requests', bad);
// 시크릿 모드처럼 localStorage 막힘
const S = await browser.newContext({ viewport: { width: 360, height: 800 } });
await S.addInitScript(() => { const f = () => { throw new DOMException('denied', 'SecurityError'); }; Object.defineProperty(window, 'localStorage', { get: f }); });
await S.route(u => !/^http:\/\/127\.0\.0\.1/.test(u.href), r => r.abort());
const sp = await S.newPage(); sp.errs = []; sp.on('pageerror', e => sp.errs.push(e.message));
await sp.goto(base); await sp.waitForSelector('.sample, .card, .err');
ok(sp.errs.length === 0, 'leader loads when localStorage is blocked', sp.errs);
const sm = await S.newPage(); sm.errs = []; sm.on('pageerror', e => sm.errs.push(e.message)); await sm.goto(base + 'r/#RealBundleTest0123456789'); await sm.waitForSelector('main');
ok(sm.errs.length === 0, 'member loads when localStorage is blocked', sm.errs);
await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
