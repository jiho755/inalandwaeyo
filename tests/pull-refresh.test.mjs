// 화면을 아래로 당겨 새로 고침, 월 이동은 모이는 날 화면의 달력 위에 (2026-12-26)
import { chromium, startServer, makeStore, device, ok, summary, createTeam, openDay, openSheet, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' }, NAMES = ['김서연', '이도윤', '박하준', '최지우'];
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const nav = (p, i) => p.locator('nav button').nth(i).click();
async function phone(store, o = {}) {
  const d = await device(browser, store, { w: 390, h: 844, user: U, touch: true, ...o }), p = d.page; d.cdp = await d.ctx.newCDPSession(p);
  d.touch = (type, x, y) => d.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' || type === 'touchCancel' ? [] : [{ x, y }] });
  // 손가락으로 y0 에서 dy 만큼 천천히 끌어요. mid: 떼기 전에 볼 것
  d.drag = async (y0, dy, { x = 195, dx = 0, mid, cancel } = {}) => { await d.touch('touchStart', x, y0); for (let i = 1; i <= 12; i++) { await d.touch('touchMove', x + dx * i / 12, y0 + dy * i / 12); await sleep(12); } const r = mid ? await mid() : null; await d.touch(cancel ? 'touchCancel' : 'touchEnd'); return r; };
  return Object.assign(d, { p });
}
const ptr = p => p.evaluate(() => { const e = document.getElementById('ptr'), r = e.getBoundingClientRect(); return { y: Math.round(r.top), o: +getComputedStyle(e).opacity, go: e.classList.contains('go') }; });
const store = makeStore(), d = await phone(store), { p } = d;
await p.goto(base); await p.waitForSelector('nav button'); await createTeam(p, { name: '미디어팀', roles: ['방송'], members: NAMES }); await until(() => p.evaluate(() => window.__rota.sync.status === 'saved'));
const gets = () => store.reads || 0;
/* ===== 당기기 ===== */
for (const [i, name] of [[0, '배정표'], [1, '일정 취합'], [2, '팀 관리'], [3, '설정']]) {
  await nav(p, i); await p.evaluate(() => { window.scrollTo(0, 0); const s = document.querySelector('.fscroll'); if (s) s.scrollTop = 0; window.__mark = 0; });
  const y0 = await p.evaluate(() => [300, 230, 120].find(y => !document.elementFromPoint(195, y).closest('input,textarea')));   // 입력칸에서 시작하면 당기지 않아요
  const m = await d.drag(y0, 180, { mid: () => ptr(p) }); const g = await ptr(p);
  ok(m.y > 20 && m.o === 1 && g.go, name + ': pulling shows the circle, letting go refreshes', [m, g]);
  if (i === 0) await p.screenshot({ path: '/tmp/ptr-0.png' });
  ok(await until(async () => { const x = await ptr(p); return x.o === 0 && !x.go; }), name + ': circle goes away');
  ok(await p.locator('nav button[aria-current=page]').innerText().then(t => t.trim() === name), name + ': stays on the same screen');
}
await nav(p, 0);
// 다른 기기에서 바꾼 자료를 받아요
const path = 'leaders/u1', edit = fn => { const x = store.docs.get(path), j = JSON.parse(x.data.json); fn(j); x.data = { ...x.data, json: JSON.stringify(j), rev: x.data.rev + 1 }; };
edit(j => { j.teams[0].team = '찬양팀'; }); ok((await p.locator('.tsw').innerText()).includes('미디어팀'), 'other device changed the name: not here yet');
await d.drag(300, 180); ok(await until(async () => (await p.locator('.tsw').innerText()).includes('찬양팀')), 'after pulling the new name shows');
// 조금만 당기면, 위로 밀면, 옆으로 밀면 하지 않아요
edit(j => { j.teams[0].team = '안내팀'; }); await sleep(900);
await d.drag(300, 60); await sleep(500); await d.drag(300, 180, { cancel: true }); await sleep(500); await d.drag(500, -150); await sleep(400); await p.evaluate(() => window.scrollTo(0, 0)); await d.drag(300, 40, { dx: 150, x: 100 }); await sleep(600);
ok((await p.locator('.tsw').innerText()).includes('찬양팀') && (await ptr(p)).o === 0, 'short pull, cancelled, upward and sideways drags do nothing', [await p.locator('.tsw').innerText(), await ptr(p)]);
// 화면이 맨 위가 아니면 그냥 넘어가요
await p.evaluate(() => { document.body.style.paddingBottom = '900px'; window.scrollTo(0, 300); }); const s = await d.drag(300, 180, { mid: async () => [(await ptr(p)).o, await p.evaluate(() => scrollY)] }); await sleep(500);
ok(s[0] === 0 && s[1] < 300 && (await p.locator('.tsw').innerText()).includes('찬양팀'), 'in the middle of the page it just scrolls', s); await p.evaluate(() => { document.body.style.paddingBottom = ''; window.scrollTo(0, 0); });
// 시트와 팝업이 떠 있을 때, 새 팀을 적는 중에는 하지 않아요
const d0 = await p.evaluate(() => { const R = window.__rota; return R.monthDates(R.getState(), R.getState().month)[0]; });
await openDay(p, d0); await sleep(300); const s1 = await d.drag(60, 180, { mid: () => ptr(p) }); ok(s1.o === 0, 'nothing behind an open sheet', s1); await closeSheet(p); await sleep(400);
await fk(p, 'monthview').click(); const s2 = await d.drag(60, 180, { mid: () => ptr(p) }); ok(s2.o === 0, 'nothing behind a popup'); await p.keyboard.press('Escape');
ok((await p.locator('.tsw').innerText()).includes('찬양팀'), 'still the old name');
await d.drag(300, 180); ok(await until(async () => (await p.locator('.tsw').innerText()).includes('안내팀')), 'pull works again afterwards'); await sleep(700);
// 아직 저장하지 않은 것이 있으면 먼저 저장해요
await nav(p, 2); await p.locator('main .tcard').first().click().catch(() => {}); await p.evaluate(() => { const s = window.__rota.getState(); s.place = '3층'; }); await nav(p, 1); await p.evaluate(() => window.scrollTo(0, 0)); await d.drag(500, 180); ok(await until(() => JSON.parse(store.docs.get(path).data.json).teams[0].place === '3층'), 'unsaved change is saved first'); await sleep(700);
// 인터넷이 끊겼을 때
await d.ctx.setOffline(true); store.failNext = 'unavailable'; await d.drag(500, 180); ok(await until(async () => /인터넷에 연결되어 있지 않아요|새로 불러오지 못했어요/.test(await p.locator('#toast').innerText())), 'offline: says so', await p.locator('#toast').innerText()); await d.ctx.setOffline(false); ok(await until(async () => (await ptr(p)).o === 0, 14000), 'offline: circle goes away'); await sleep(500);
/* ===== 새 버전이 올라와 있으면 다시 열어요 ===== */
{
  let lm = new Date(Date.now() - 3600e3).toUTCString(); const c = await phone(store, { date: new Date() }), q = c.p; let loads = 0;
  await c.ctx.route(u => u.pathname === '/', async r => { const x = await r.fetch(); if (r.request().method() === 'GET') loads++; await r.fulfill({ response: x, headers: { ...x.headers(), 'last-modified': lm } }); });
  await c.ctx.addInitScript(() => { window.__boot = Math.random(); }); await q.goto(base); await q.waitForSelector('nav button'); await until(() => q.evaluate(() => window.__rota.sync.ready)); await nav(q, 2); const b0 = await q.evaluate(() => window.__boot);
  await c.drag(300, 180); await sleep(1500); ok(loads === 1 && await q.evaluate(() => window.__boot) === b0, 'same version: no reload', loads);
  lm = new Date().toUTCString(); await q.evaluate(() => window.scrollTo(0, 0)); await c.drag(300, 180); ok(await until(async () => loads === 2 && await q.evaluate(() => window.__boot) !== b0), 'new version: opens it', loads); await q.waitForSelector('nav button');
  ok((await q.locator('nav button[aria-current=page]').innerText()).trim() === '팀 관리' && !(await q.locator('#splash').count() && await q.locator('#splash').isVisible()), 'back on the same tab, no loading screen'); await sleep(600); await c.drag(300, 180); await sleep(1500); ok(loads === 2, 'does not reload again', loads); ok(!q.errs.filter(e => !/ERR_|accounts/.test(e)).length, 'no errors', q.errs); await c.ctx.close();
}
/* ===== 월 이동 자리 ===== */
await nav(p, 1); await until(() => p.evaluate(() => window.__rota.sync.ready)); ok(!(await p.locator('main .mnav').count()), '일정 취합: no month bar on top'); const row = () => fk(p, 'gather').innerText().then(t => t.replace(/\s+/g, ' ')); ok((await row()).includes('2027년 1월 · 매주 일요일'), 'the row says which month', await row()); await p.screenshot({ path: '/tmp/ptr-1.png' });
await openSheet(p, 'gather'); const o = await p.evaluate(() => { const r = q => document.querySelector('#sheet ' + q).getBoundingClientRect(); return [r('.wk').bottom, r('.mnav').top, r('.mnav').bottom, r('.cal-h').top]; }); ok(o[0] < o[1] && o[2] <= o[3] && o[3] - o[2] < 24, 'month bar sits right above the calendar', o); await sleep(350); await p.screenshot({ path: '/tmp/ptr-2.png' });
await fk(p, 'mnext').click(); ok((await p.locator('#sheet .mnav h2').innerText()) === '2027년 2월' && await fk(p, 'gd:2027-02-07').getAttribute('aria-pressed') === 'true' && await p.locator('#sheet').isVisible(), 'next month inside the sheet'); await fk(p, 'gd:2027-02-10').click(); await closeSheet(p); ok((await row()).includes('2027년 2월 · 매주 일요일 + 1일'), 'the row follows', await row());
await nav(p, 0); ok((await p.locator('main .mnav h2').innerText()) === '2027년 2월', '배정표 keeps its month bar and follows');
await openSheetMemo(); async function openSheetMemo() { await openDay(p, '2027-02-07'); await fk(p, 'memo').click(); ok(await p.locator('#memoText').getAttribute('placeholder') === '예 : 촬영 있는 날이에요! , 30분 일찍 모여요.', 'memo hint text'); await sleep(200); await p.screenshot({ path: '/tmp/ptr-3.png' }); }
ok(!p.errs.filter(e => !/ERR_|accounts|unavailable|Failed to load/.test(e)).length && !store.violations.length, 'no errors', [p.errs, store.violations]);
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
