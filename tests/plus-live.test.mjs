// 정식 출시 뒤의 모습 그대로: 웹에서도 무료와 플러스가 나뉘어요. 무료로 드린 계정 (2026-12-26)
import fs from 'node:fs';
import { chromium, startServer, makeStore, device, ok, summary, createTeam, closeSheet, sheetOpen } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(50); } return false; };
const { srv, base } = await startServer({ live: true }), browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'a@b.c' }, DAY = 864e5, NOW = Date.UTC(2026, 11, 17, 3);
const open = async (store, user = U) => { const d = await device(browser, store, { w: 390, h: 844, user }), p = d.page; await p.goto(base); await p.waitForSelector('nav button'); return { d, p, store, fk: k => p.locator('[data-fk="' + k + '"]'), nav: i => p.locator('nav button').nth(i).click(), sheet: () => p.locator('#sheet').innerText(), ev: (f, a) => p.evaluate(f, a) }; };
const add = async x => { await x.nav(2); if (!(await x.fk('teamadd').count())) await x.p.locator('.back').first().click(); await x.fk('teamadd').click(); };
ok(fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8').includes('const PLUS_LIVE = true;'), 'the launch switch is on');
/* 1. 웹의 무료 이용자 */
{
  const x = await open(makeStore()); await createTeam(x.p, { name: '하나', roles: ['방송'], members: ['김서연', '이도윤'] }); await x.ev(() => { window.__rota.useWeekdays([0]); window.__rota.giveAllRoles(); });
  await x.nav(3); ok((await x.fk('s-plus').innerText()).includes('무료 이용 중'), 'web: settings shows the free plan');
  await add(x); ok(await until(async () => (await sheetOpen(x.p)) && (await x.sheet()).includes('팀을 2개부터') && (await x.sheet()).includes('구독은 안드로이드 앱에서')), 'web: a second team needs Plus, points to the app', await x.sheet()); await closeSheet(x.p);
  await x.nav(1); await x.fk('mklink').click(); ok(await until(() => [...x.store.docs.keys()].some(k => /^polls\/[^/]+$/.test(k))), 'one team stays fully free: links work'); await x.p.keyboard.press('Escape');
  await x.nav(0); await x.fk('monthauto').click(); ok(await until(async () => (await x.sheet()).includes('이 달 자동으로 채우기는 플러스에서')), 'month fill needs Plus'); await closeSheet(x.p); ok(!x.p.errs.length && !x.store.violations.length, 'no errors', [x.p.errs, x.store.violations]); await x.d.ctx.close();
}
/* 2. 무료로 드린 계정: 결제 없이 다 써요. 고르라고 묻지 않아요 */
{
  const s = makeStore(); s.putSub('u1', { state: 'none', plan: null, until: null, renews: false, gift: true }); const x = await open(s); await createTeam(x.p, { name: '하나', roles: ['방송'], members: ['김서연'] }); await x.nav(3); ok(await until(async () => (await x.fk('s-plus').innerText()).includes('이용 중 · 무료 제공')), 'gift: settings says so', await x.fk('s-plus').innerText());
  await x.fk('s-plus').click(); const t = await x.sheet(); ok(t.includes('이용 중 · 무료 제공') && !(await x.fk('plusmanage').count()) && !(await x.fk('plusbuy').count()) && !t.includes('그 뒤에도'), 'gift: nothing to buy, manage or cancel', t); await x.p.screenshot({ path: '/tmp/gift.png' }); await closeSheet(x.p);
  await add(x); ok(await x.p.locator('#ntName').isVisible() && !(await sheetOpen(x.p)), 'gift: second team right away'); await x.p.fill('#ntName', '둘'); await x.p.fill('#ntRole', '보컬'); await x.p.locator('#ntRole').press('Enter'); await x.fk('ntcreate').click(); await x.p.waitForSelector('#newRole');
  s.putSub('u1', { state: 'expired', until: NOW - DAY, renews: false, gift: true }); await sleep(1500); ok(!(await sheetOpen(x.p)) && await x.ev(() => window.__rota.isPlus() && window.__rota.getRoot().teams.every(t => !window.__rota.teamLocked(t))), 'gift: a test subscription that ended changes nothing');
  s.putSub('u1', { until: NOW + 9 * DAY, gift: true }); await sleep(200); await x.nav(3); await x.fk('s-plus').click(); ok(await x.fk('plusmanage').isVisible(), 'gift while a real subscription still renews: can still manage it'); await closeSheet(x.p);
  s.putSub('u1', { state: 'expired', until: NOW - DAY, renews: false, gift: false }); ok(await until(async () => (await x.sheet()).includes('무료로 쓸 팀 고르기')), 'gift taken back: free plan again'); await closeSheet(x.p); ok(!x.p.errs.length && !s.violations.length, 'no errors', [x.p.errs, s.violations]); await x.d.ctx.close();
}
/* 3. 로그인하지 않은 사람: 팀 1개는 그대로 */
{
  const x = await open(makeStore(), null); await createTeam(x.p, { name: '하나', roles: ['방송'], members: ['김서연'] }); await x.nav(0); ok(!(await sheetOpen(x.p)) && !(await x.p.locator('#lockcard').count()), 'signed out: nothing in the way'); await add(x); ok(await until(async () => (await x.sheet()).includes('팀을 2개부터')), 'signed out: the second team explains Plus'); await x.d.ctx.close();
}
const bad = summary(); await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
