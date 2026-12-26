// 플러스 구독: 출시 전에는 그대로, 무료와 플러스 나누기, 결제·확인·복원, 구독이 끝난 뒤, 화면 (2026-12-26)
import crypto from 'node:crypto';
import { chromium, startServer, makeStore, device, ok, summary, createTeam, closeSheet, sheetOpen } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(50); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'a@b.c' }, NAMES = ['김서연', '이도윤', '박하준'], DAY = 864e5, NOW = Date.UTC(2026, 11, 17, 3);
const PLANS = trial => [{ plan: 'monthly', price: '₩3,900', micros: 3900e6, currency: 'KRW', trial }, { plan: 'yearly', price: '₩35,000', micros: 35000e6, currency: 'KRW', trial }];
const NATIVE = () => {
  window.__nlog = []; const L = []; window.__say = (id, r) => L.forEach(f => f({ data: JSON.stringify({ id, ...r }) }));
  window.__nx = window.__nx || {}; window.MateunjariNative = { addEventListener: (t, f) => L.push(f), postMessage(m) { const d = JSON.parse(m); window.__nlog.push(d); const r = (window.__nx || {})[d.op] || (d.op === 'billingInfo' ? { ok: false, code: 'billing-unavailable' } : { ok: true }); if (r !== 'hang') setTimeout(() => window.__say(d.id, r), 5); } };
};
async function dev(o = {}) {
  const store = o.store || makeStore(), d = await device(browser, store, { w: 390, h: 844, user: U, ...o }), p = d.page;
  if (o.nx) { await d.ctx.addInitScript(x => { window.__nx = x; }, o.nx); await d.ctx.addInitScript(NATIVE); }
  if (o.prefs) await d.ctx.addInitScript(f => { if (!localStorage.getItem('rota.prefs.v1')) localStorage.setItem('rota.prefs.v1', JSON.stringify(f)); }, o.prefs);
  await p.goto(base); await p.waitForSelector('nav button');
  const fk = k => p.locator('[data-fk="' + k + '"]');
  return { store, d, p, fk, nav: i => p.locator('nav button').nth(i).click(), sheet: () => p.locator('#sheet').innerText(), ev: (f, a) => p.evaluate(f, a), nlog: op => p.evaluate(op => window.__nlog.filter(x => x.op === op), op), set: x => p.evaluate(x => Object.assign(window.__nx, x), x) };
}
const team2 = async (x, name) => { await x.nav(2); if (await x.fk('ntback').count()) await x.fk('ntback').click(); else if (!(await x.fk('teamadd').count())) await x.p.locator('.back').first().click(); await x.fk('teamadd').click(); };
/* ===== 1. 출시 전, 브라우저나 예전 앱: 달라지는 게 없어요 ===== */
for (const [name, nx] of [['browser', null], ['app without products', { billingInfo: { ok: false, code: 'billing-unavailable' } }], ['old app', { billingInfo: { ok: false, code: 'bad-request' } }]]) {
  const x = await dev({ nx }); await createTeam(x.p, { name: '미디어팀', roles: ['방송'], members: NAMES }); await sleep(nx ? 1900 : 100);
  await team2(x); ok(await x.p.locator('#ntName').isVisible() && !(await sheetOpen(x.p)), name + ': second team without any notice'); await x.fk('ntback').click();
  await x.nav(3); ok(!(await x.fk('s-plus').count()), name + ': no subscription row in settings');
  await x.nav(0); await x.fk('monthauto').click(); ok(await x.p.locator('dialog[open]').isVisible() && !(await sheetOpen(x.p)), name + ': month fill opens as before'); ok(!x.p.errs.filter(e => !/permission/.test(e)).length, name + ': no errors', x.p.errs); await x.d.ctx.close();
}
/* ===== 2. 구독 상품이 보이는 앱: 팀 2개부터 안내, 결제, 이어서 하기 ===== */
const HASH = crypto.createHash('sha256').update('u1').digest('hex');
for (const [w, scheme, font, lang] of [[390, 'light', 'm', 'ko'], [360, 'dark', 'x', 'ko'], [320, 'light', 'm', 'en']]) {
  const n = `${w} ${scheme} ${font} ${lang}: `, ko = lang === 'ko', store = makeStore(), x = await dev({ store, w, colorScheme: scheme, prefs: { font, lang }, nx: { billingInfo: { ok: true, plans: PLANS('P1M') }, purchases: { ok: true, purchases: [] } } }), shot = k => x.p.screenshot({ path: `/tmp/plus-${w}-${k}.png` });
  if (ko) await createTeam(x.p, { name: '미디어팀', roles: ['방송'], members: NAMES }); else { await x.nav(2); await x.fk('teamadd').click(); await x.p.fill('#ntName', '미디어팀'); await x.p.fill('#ntRole', '방송'); await x.p.locator('#ntRole').press('Enter'); await x.fk('ntcreate').click(); await x.p.waitForSelector('#newRole'); await x.ev(() => { const r = window.__rota.getRoot(); r.teams = r.teams.filter(t => t.team === '미디어팀'); r.cur = r.teams[0].id; window.__rota.setRoot(JSON.parse(JSON.stringify({ v: 2, ...r }))); }); }
  ok(await until(() => x.ev(() => window.__rota.plus.store === true)), n + 'products found'); ok(await x.ev(() => window.__rota.plusLocked()), n + 'free plan');
  await x.nav(3); ok((await x.fk('s-plus').innerText()).includes(ko ? '무료 이용 중' : 'Free plan'), n + 'settings row says free', await x.fk('s-plus').innerText()); await shot('settings');
  await team2(x); await x.p.waitForSelector('[data-fk=plusbuy]'); let t = await x.sheet();
  ok(!(await x.p.locator('#ntName').count()) && (!ko || (t.includes('팀을 2개부터 쓰려면 플러스가 필요해요.') && t.includes('₩3,900') && t.includes('₩35,000') && t.includes('25% 할인') && t.includes('한 달에 ₩2,917') && t.includes('한 달 무료로 시작하기'))), n + 'second team: shows Plus with both prices and the trial', t);
  ok(!ko || (t.includes('1월 17일까지 무료예요. 그 전에 해지하면 결제되지 않아요. 그날부터 해지하기 전까지 매달 ₩3,900씩 자동으로 결제돼요.') && t.includes('해지는 Play 스토어의 정기 결제에서 언제든 할 수 있어요.')), n + 'says when and how much it charges, and how to cancel', t);
  ok(await x.p.evaluate(() => { const s = document.querySelector('.sh-scroll'); return s.scrollWidth <= s.clientWidth + 1 && [...document.querySelectorAll('.plusb button, .plusb a')].every(b => b.scrollWidth <= b.clientWidth + 1); }), n + 'nothing cut off sideways'); await sleep(350); await shot('sheet');
  await x.fk('plan:yearly').click(); t = await x.sheet(); ok(await x.fk('plan:yearly').getAttribute('aria-checked') === 'true' && (!ko || t.includes('매년 ₩35,000씩')), n + 'picking yearly changes the terms', t); await shot('yearly');
  // 결제 창에서 취소
  await x.set({ buy: { ok: false, code: 'cancelled' } }); await x.fk('plusbuy').click(); await sleep(200); ok(await x.fk('plusbuy').isEnabled() && !(await x.p.locator('.plusb .note').count()), n + 'cancelled: back to the offer, no error');
  const b = (await x.nlog('buy'))[0]; ok(b.plan === 'yearly' && b.account === HASH, n + 'buy sends the plan and the hashed account', b);
  // 결제 성공 → 서버 확인 → 하려던 팀 추가로
  store.onClaim = (uid, c) => setTimeout(() => store.putSub(uid, { plan: 'yearly', trial: true, until: NOW + 31 * DAY, claimAt: c.at.$ts }), 250);
  await x.set({ buy: { ok: true, token: 'tok_' + 'x'.repeat(40), state: 'purchased' } }); await x.fk('plusbuy').click();
  ok(await until(() => x.p.locator('#ntName').isVisible()) && !(await sheetOpen(x.p)) && (await x.p.locator('#toast').innerText()) === (ko ? '플러스를 시작했어요' : 'Plus is on'), n + 'paid and checked: goes on to the new team');
  ok(store.get('subClaims/u1').token.startsWith('tok_') && await x.ev(() => window.__rota.isPlus()), n + 'token went to the server, Plus is on');
  await x.fk('ntback').click(); await x.nav(3); t = await x.fk('s-plus').innerText(); ok(t.includes(ko ? '무료 체험 중 · 1월 17일까지' : 'Free trial'), n + 'settings row: trial', t); await x.fk('s-plus').click(); ok(await x.fk('plusmanage').getAttribute('href').then(h => h.includes('sku=plus') && h.includes('com.zihozium.inalandwaeyo')), n + 'manage opens Play subscriptions'); await sleep(350); await shot('on'); await closeSheet(x.p);
  // 계정 삭제 전에 구독 해지 안내
  await x.fk('delacct').click(); ok((await x.p.locator('dialog[open]').innerText()).includes(ko ? '구독은 저절로 해지되지 않아요' : "doesn't cancel your subscription"), n + 'deleting the account warns about the subscription'); await x.p.keyboard.press('Escape');
  ok(!x.p.errs.length && !store.violations.length, n + 'no errors', [x.p.errs, store.violations]); await x.d.ctx.close();
}
/* ===== 3. 이 달 자동으로 채우기, 대타, 구독이 끝난 뒤 ===== */
{
  const store = makeStore(), x = await dev({ store, nx: { billingInfo: { ok: true, plans: PLANS(null) }, purchases: { ok: true, purchases: [] } } }); await createTeam(x.p, { name: '미디어팀', roles: ['방송'], members: NAMES }); await until(() => x.ev(() => window.__rota.plus.store)); await until(() => x.ev(() => window.__rota.sync.status === 'saved'));
  await x.nav(0); await x.fk('monthauto').click(); await x.p.waitForSelector('[data-fk=plusbuy]'); let t = await x.sheet(); ok(t.includes('이 달 자동으로 채우기는 플러스에서 쓸 수 있어요.') && t.includes('구독하기') && t.includes('지금 결제되고, 해지하기 전까지 매달 ₩3,900씩') && !t.includes('무료로 시작'), 'month fill: Plus notice; no trial wording when there is none', t);
  await closeSheet(x.p); ok(!(await x.p.locator('dialog[open]').count()), 'closing does nothing else');
  // 결과를 공유하면 링크에 대타를 막는 표시가 붙어요
  await x.ev(() => { const s = window.__rota.getState(); s.answered[s.month] = s.members.map(m => m.id); window.__rota.monthDates(s, s.month).forEach(d => { s.plan[d] = { [s.roles[0].id]: [{ m: s.members[0].id, lock: false }] }; }); window.__rota.normalize(s); }); await x.nav(1); await x.nav(0);
  await x.fk('share').click(); await x.p.locator('dialog[open] .btn.fill').last().click(); const pid = () => [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)); await until(() => pid() && store.get(pid()).status === 'confirmed'); await x.p.keyboard.press('Escape'); ok(store.get(pid()).swap === false && !!store.get(pid()).pool, 'free leader: the shared link turns sub requests off', store.get(pid()));
  const m = await device(browser, store, { w: 360, h: 800 }), q = m.page; await q.goto(base + 'r/#' + pid().slice(6)); await q.locator('.nm', { hasText: '김서연' }).click(); await q.waitForSelector('#dayinfo'); ok(!(await q.locator('#cantbtn').count()) && !(await q.locator('#dayinfo').innerText()).includes('대타'), 'member page: no sub request button');
  // 구독하면 링크도 바뀌어요
  store.putSub('u1', { until: NOW + 20 * DAY }); ok(await until(() => store.get(pid()) && !('swap' in store.get(pid()))), 'subscribed: the link allows sub requests again', store.get(pid()));
  await q.reload(); await sleep(300); if (await q.locator('.btn', { hasText: '네' }).count()) await q.locator('.btn', { hasText: '네' }).first().click(); await q.waitForSelector('#dayinfo'); ok(await until(() => q.locator('#cantbtn').isVisible()), 'member page: button is back');
  await x.fk('monthauto').count(); await x.nav(3); ok((await x.fk('s-plus').innerText()).includes('이용 중 · 다음 결제 1월 6일'), 'row: next payment', await x.fk('s-plus').innerText());
  // 두 번째 팀을 만들고 구독이 끝나면: 팀은 그대로, 무료로 쓸 팀을 고르기 전에는 링크를 못 만들어요 (자세한 것은 free-team.test.mjs)
  await team2(x); ok(await x.p.locator('#ntName').isVisible(), 'Plus: second team right away'); await x.p.fill('#ntName', '찬양팀'); await x.p.fill('#ntRole', '보컬'); await x.p.locator('#ntRole').press('Enter'); await x.p.fill('#ntMember', '정하은'); await x.p.locator('#ntMember').press('Enter'); await x.fk('ntcreate').click(); await x.p.waitForSelector('#newRole'); await x.ev(() => { window.__rota.useWeekdays([0]); window.__rota.giveAllRoles(); });
  store.putSub('u1', { state: 'expired', until: NOW - DAY, renews: false }); await until(() => x.ev(() => window.__rota.plusLocked())); ok(await x.ev(() => window.__rota.getRoot().teams.filter(t => !t.sample).length) === 2, 'ended: both teams are still there');
  ok(await until(async () => (await sheetOpen(x.p)) && (await x.sheet()).includes('무료로 쓸 팀 고르기')), 'ended: asks which team to keep'); await closeSheet(x.p);
  await x.nav(1); await x.fk('mklink').click({ force: true }); ok(await until(() => sheetOpen(x.p)) && (await x.sheet()).includes('무료로 쓸 팀 고르기'), 'ended: no link before a team is picked'); await closeSheet(x.p); ok([...store.docs.keys()].filter(k => /^polls\/[^/]+$/.test(k)).length === 1, 'no link made');
  // 해지했지만 기간이 남음, 결제 문제
  store.putSub('u1', { state: 'canceled', until: NOW + 5 * DAY, renews: false }); await until(() => x.ev(() => window.__rota.isPlus())); await x.nav(3); ok((await x.fk('s-plus').innerText()).includes('해지함 · 12월 22일까지'), 'cancelled but still running', await x.fk('s-plus').innerText());
  store.putSub('u1', { state: 'grace', until: NOW + 3 * DAY }); await sleep(200); ok((await x.fk('s-plus').innerText()).includes('결제를 확인해 주세요') && await x.ev(() => window.__rota.isPlus()), 'grace period: still on, asks to check the payment');
  store.putSub('u1', { state: 'hold', until: NOW - DAY }); await sleep(200); ok((await x.fk('s-plus').innerText()).includes('결제가 안 돼서 멈춤') && !(await x.ev(() => window.__rota.isPlus())), 'on hold: off');
  store.putSub('u1', { until: NOW - 3600e3 }); await sleep(200); ok(await x.ev(() => window.__rota.isPlus()), 'renewal being checked: stays on for a few hours'); store.putSub('u1', { until: NOW - 7 * 3600e3 }); await sleep(200); ok(!(await x.ev(() => window.__rota.isPlus())), 'but not longer');
  ok(!x.p.errs.length && !store.violations.length, 'no errors', [x.p.errs, store.violations]);
}
/* ===== 3-1. Play 스토어에서 해지하고 돌아오면 바로 바뀌어요 ===== */
{
  const store = makeStore(), T0 = 'tok_' + 'a'.repeat(30); let play = { until: NOW + 20 * DAY }, asks = 0, slow = 50;
  store.docs.set('subClaims/u1', { data: { token: T0, at: { $ts: NOW - DAY } }, version: 1 });
  store.putSub('u1', { until: NOW + 20 * DAY, claimAt: NOW - DAY });
  store.onClaim = (uid, c) => { asks++; setTimeout(() => store.putSub(uid, { ...play, claimAt: c.at.$ts }), slow); };
  const x = await dev({ store, nx: { billingInfo: { ok: true, plans: PLANS(null) }, purchases: { ok: true, purchases: [] } } });
  ok(await until(() => asks === 1), 'opening the app asks the server once', asks); ok(store.get('subClaims/u1').token === T0, 'the token stays the same');
  await x.nav(3); await until(() => x.ev(() => !window.__rota.plus.asking)); await x.fk('s-plus').click(); await sleep(400); ok(asks === 1, 'opening the screen right after does not ask again', asks);
  ok((await x.sheet()).includes('이용 중 · 다음 결제 1월 6일'), 'still on', await x.sheet());
  play = { state: 'canceled', until: NOW + 20 * DAY, renews: false }; slow = 700;
  await x.ev(() => { document.addEventListener('click', e => { if (e.target.closest('[data-fk=plusmanage]')) e.preventDefault(); }); }); await x.fk('plusmanage').click(); ok(await x.ev(() => window.__rota.plus.away), 'going to Play');
  await x.ev(() => { document.dispatchEvent(new Event('visibilitychange')); });
  ok(await until(async () => (await x.sheet()).includes('구독 상태를 확인하고 있어요…')), 'back from Play: says it is checking');
  ok(await until(async () => (await x.sheet()).includes('해지함 · 1월 6일까지')) && asks === 2, 'then shows the cancellation', [asks, await x.sheet()]);
  await closeSheet(x.p); ok((await x.fk('s-plus').innerText()).includes('해지함 · 1월 6일까지'), 'settings row too');
  await x.ev(() => { document.dispatchEvent(new Event('visibilitychange')); }); await sleep(300); ok(asks === 2, 'just switching apps does not ask every time', asks);
  await x.ev(() => { window.__rota.plus.asked -= 11 * 60e3; }); play = { state: 'expired', until: NOW - 1000, renews: false }; await x.ev(() => { document.dispatchEvent(new Event('visibilitychange')); });
  ok(await until(async () => (await x.fk('s-plus').innerText()).includes('무료 이용 중')) && asks === 3, 'coming back later finds that it ended', asks);
  await x.ev(() => { window.__rota.plus.asked = 0; }); await x.fk('s-plus').click(); await sleep(300); ok(asks === 3, 'nothing to ask once it has ended', asks);
  ok(!x.p.errs.length && !store.violations.length, 'no errors', [x.p.errs, store.violations]); await x.d.ctx.close();
}
/* ===== 4. 실패와 복원 ===== */
{
  const store = makeStore(), x = await dev({ store, nx: { billingInfo: { ok: true, plans: PLANS('P1M') }, purchases: { ok: true, purchases: [] } } }); await createTeam(x.p, { name: '미디어팀', roles: ['방송'], members: NAMES }); await until(() => x.ev(() => window.__rota.plus.store)); await x.nav(3); await x.fk('s-plus').click(); await x.p.waitForSelector('[data-fk=plusbuy]');
  const note = () => x.p.locator('.plusb .note').innerText(), tok = 'tok_' + 'y'.repeat(40);
  await x.fk('plusrestore').click(); ok(await until(async () => (await note()).includes('구독이 없어요')), 'restore: nothing found', await note().catch(() => ''));
  for (const [err, want] of [['other-account', '다른 구글 계정으로 로그인한'], ['invalid', '구독을 확인하지 못했어요'], ['retry', '확인이 조금 늦어지고']]) { store.onClaim = (uid, c) => store.putSub(uid, { plan: null, state: 'none', until: null, renews: false, error: err, claimAt: c.at.$ts }); await x.set({ buy: { ok: true, token: tok, state: 'purchased' } }); await x.fk('plusbuy').click(); ok(await until(async () => (await note()).includes(want)), 'server says ' + err, await note().catch(() => '')); }
  store.onClaim = (uid, c) => store.putSub(uid, { state: 'pending', until: null, renews: false, claimAt: c.at.$ts }); await x.set({ buy: { ok: true, token: tok, state: 'pending' } }); await x.fk('plusbuy').click(); ok(await until(async () => (await note()).includes('결제를 기다리고 있어요')), 'pending payment');
  for (const [code, want] of [['network', '인터넷이 불안정해요'], ['billing-unavailable', 'Play 결제를 쓸 수 없어요'], ['error', '잘 안 됐어요']]) { await x.set({ buy: { ok: false, code } }); await x.fk('plusbuy').click(); ok(await until(async () => (await note()).includes(want)), 'app says ' + code); }
  // 이미 샀으면 찾아서 켜요
  store.onClaim = (uid, c) => store.putSub(uid, { until: NOW + 30 * DAY, claimAt: c.at.$ts }); await x.set({ buy: { ok: false, code: 'already-owned' }, purchases: { ok: true, purchases: [{ token: tok, state: 'purchased', renews: true }] } }); await x.fk('plusbuy').click(); ok(await until(() => x.ev(() => window.__rota.isPlus())) && await until(async () => !(await sheetOpen(x.p))), 'already owned: finds it and turns on');
  await x.d.ctx.close();
  // 새 폰: 열면 저절로 찾아요. 인터넷이 끊겨도 저장해 둔 구독으로
  const s2 = makeStore(); s2.onClaim = (uid, c) => s2.putSub(uid, { until: NOW + 30 * DAY, claimAt: c.at.$ts }); const y = await dev({ store: s2, nx: { billingInfo: { ok: true, plans: PLANS(null) }, purchases: { ok: true, purchases: [{ token: tok, state: 'purchased', renews: true }] } } }); ok(await until(() => y.ev(() => window.__rota.isPlus())), 'opening on a new phone finds the subscription by itself');
  await y.d.ctx.addInitScript(() => { window.__fbOffline = true; }); await y.p.reload(); await y.p.waitForSelector('nav button'); ok(await until(() => y.ev(() => !!window.__rota.sync.user && window.__rota.isPlus())), 'offline: still on from what was saved');
}
/* ===== 5. 출시한 뒤의 브라우저, 로그인 안 한 앱 ===== */
{
  const x = await dev({}); await createTeam(x.p, { name: '미디어팀', roles: ['방송'], members: NAMES }); await x.ev(() => { window.__rota.plus.live = true; window.__rota.plusPaint(); }); await team2(x); ok(await until(() => sheetOpen(x.p)) && (await x.sheet()).includes('구독은 안드로이드 앱에서 할 수 있어요.') && await x.fk('plusapp').getAttribute('href').then(h => h.includes('id=com.zihozium.inalandwaeyo')), 'after launch, in a browser: points to the app'); await sleep(350); await x.p.screenshot({ path: '/tmp/plus-web.png' });
  const y = await dev({ user: null, nx: { billingInfo: { ok: true, plans: PLANS('P1M') } } }); await createTeam(y.p, { name: '미디어팀', roles: ['방송'], members: NAMES }); await y.ev(() => { window.__rota.plus.live = true; window.__rota.plusPaint(); }); await team2(y); ok(await until(() => y.fk('pluslogin').isVisible()) && (await y.sheet()).includes('먼저 로그인해 주세요.'), 'app without sign-in: asks to sign in first');
}
await browser.close(); srv.close(); summary();
