// 앱 여는 순서와 덜 받기: Firebase는 첫 화면 다음에, 영어 사전은 영어일 때만, 지난 달 답은 볼 때만 (2026-12-26)
import fs from 'node:fs';
import { chromium, startServer, makeStore, device, ok, summary, createTeam } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(40); } return false; };
const { srv, base } = await startServer(), browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
/* ===== 1. 진짜 묶음으로: 늦게 와도 화면은 먼저 나와요 ===== */
{
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR' }), p = await c.newPage(), got = [], errs = []; p.on('pageerror', e => errs.push(e.message)); let go; const hold = new Promise(r => { go = r; });
  await c.route('**/*', async r => { const u = r.request().url(); if (!u.startsWith(base)) return r.abort(); got.push(u.slice(base.length)); if (u.includes('firebase-leader')) await hold; return r.continue(); });
  await c.addInitScript(() => localStorage.setItem('rota.tour.v1', '1'));
  await p.goto(base); await p.waitForSelector('nav button'); ok(await until(() => got.some(u => u.includes('firebase-leader'))), 'Firebase is fetched');
  ok(await p.locator('main h1').innerText() === '배정표' && !(await p.evaluate(() => !!window.FB)), 'the screen is up while Firebase is still on its way');
  ok(!got.includes('en.js'), 'Korean: no English dictionary', got);
  await p.locator('nav button').nth(3).click(); ok(await p.locator('.acct-wait').count() === 1 && !(await p.locator('main').innerText()).includes('로그인 기능을 불러오지 못했어요'), 'settings waits quietly for sign-in'); await sleep(4300); ok(await p.locator('.acct-wait').count() === 1, 'and still does on a slow line');
  go(); ok(await until(async () => (await p.locator('main').innerText()).includes('구글로 로그인')), 'the sign-in button comes when it is ready', await p.locator('main').innerText()); ok(!errs.length, 'no errors', errs); await c.close();
}
/* ===== 2. 못 받으면 알려 줘요 ===== */
{
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ko-KR' }), p = await c.newPage(); await c.route('**/*', r => r.request().url().startsWith(base) && !r.request().url().includes('firebase-leader') ? r.continue() : r.abort());
  await c.addInitScript(() => localStorage.setItem('rota.tour.v1', '1')); await p.goto(base); await p.locator('nav button').nth(3).click(); ok(await until(async () => (await p.locator('main').innerText()).includes('로그인 기능을 불러오지 못했어요')), 'no Firebase: says so, the app still works'); await c.close();
}
/* ===== 3. 영어 ===== */
{
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-US' }), p = await c.newPage(); await c.route('**/*', r => r.request().url().startsWith(base) ? r.continue() : r.abort()); await p.goto(base); await p.waitForSelector('nav button');
  ok(await p.locator('main h1').innerText() === 'Schedule', 'English phone: English from the first paint'); await c.close();
  const d = await device(browser, makeStore(), { w: 390, h: 844 }), q = d.page; await q.goto(base); await q.locator('nav button').nth(3).click(); ok(await q.evaluate(() => !window.ROTA_EN), 'Korean phone: not loaded'); await q.locator('[data-fk=s-lang]').click(); await q.locator('[data-fk="opt:en"]').click(); ok(await until(async () => (await q.locator('main h1').innerText()) === 'Settings'), 'switching to English loads it');
  await q.reload(); await q.waitForSelector('nav button'); await q.locator('nav button').nth(3).click(); ok(await q.locator('main h1').innerText() === 'Settings' && await q.evaluate(() => window.__rota.missingKeys.size) === 0, 'and it stays'); await d.ctx.close();
}
/* ===== 4. 지켜보는 링크: 이번 달부터만, 지난 달은 볼 때만 ===== */
{
  const store = makeStore(), U = { uid: 'u1', email: 'a@b.c' }, x = await device(browser, store, { w: 390, h: 844, user: U }), p = x.page; await p.goto(base); await p.waitForSelector('nav button');
  await createTeam(p, { name: '하나', roles: ['방송'], members: ['김서연', '이도윤'] }); await p.evaluate(() => { window.__rota.useWeekdays([0]); window.__rota.giveAllRoles(); }); await p.locator('nav button').nth(1).click();
  let bad = false; const err = setInterval(async () => { try { if (/권한이 없어요/.test(await p.locator('main').innerText())) bad = true; } catch (e) { /* 다시 */ } }, 15);
  await p.locator('[data-fk=mklink]').click(); const poll = () => [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)); await until(() => poll()); await sleep(400); clearInterval(err); await p.keyboard.press('Escape'); ok(!bad, 'making a link shows no error on the way');
  // 같은 팀의 지난 달 링크를 만들어 넣어요
  const old = 'Old' + 'x'.repeat(21), d0 = store.get(poll()), id = await p.evaluate(() => window.__rota.getState().members[0].id);
  store.docs.set('polls/' + old, { data: { ...d0, month: '2026-10', dates: ['2026-10-04'] }, version: 1 }); store.docs.set('polls/' + old + '/responses/' + id, { data: { name: '김서연', off: ['2026-10-04'], at: { $ts: Date.UTC(2026, 8, 20) } }, version: 1 });
  await p.evaluate(old => { const r = window.__rota; r.commit(s => { s.polls['2026-10'] = { id: old, status: 'open' }; }); }, old); await sleep(2300);
  const heard = () => [...store.listeners.values()].filter(l => l.path.includes(old)).length; store.listeners.clear(); await p.reload(); await p.waitForSelector('nav button'); await until(() => [...store.listeners.values()].some(l => l.path.startsWith(poll()))); await sleep(500);
  ok([...store.listeners.values()].some(l => l.path === poll() + '/responses') && heard() === 0, 'opening: listens to the coming month, not to an old one', [...store.listeners.values()].map(l => l.path));
  await p.locator('nav button').nth(1).click(); await p.evaluate(() => { const s = window.__rota.getState(); s.month = '2026-10'; window.__rota.bgRender(); }); ok(await until(() => heard() === 1), 'looking at the old month: listens then'); ok(await until(() => p.evaluate(id => (window.__rota.getState().off[id] || []).includes('2026-10-04'), id)), 'and its answers come in');
  /* ===== 5. 한꺼번에 온 소식은 한 번만 그려요 ===== */
  const n = await p.evaluate(async () => { let n = 0; const mo = new MutationObserver(l => { n += l.filter(x => x.addedNodes.length).length; }); mo.observe(document.getElementById('main'), { childList: true }); for (let i = 0; i < 20; i++) window.__rota.bgRender(); await new Promise(r => setTimeout(r, 200)); mo.disconnect(); return n; }); ok(n === 1, '20 pieces of news at once: one repaint', n);
  ok(!p.errs.length && !store.violations.length, 'no errors', [p.errs, store.violations]); await x.ctx.close();
}
ok(fs.statSync(new URL('../vendor/firebase-leader.js', import.meta.url)).size < 480000, 'the Firebase bundle stays slim');
const bad = summary(); await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
