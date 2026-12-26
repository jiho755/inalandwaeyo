// 구독이 끝났는데 팀이 둘 이상: 무료로 쓸 팀 1개 고르기, 나머지 팀은 보기만 (2026-12-26)
import { chromium, startServer, makeStore, device, ok, summary, createTeam, closeSheet, sheetOpen } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(50); } return false; };
const SHOTS = process.env.SHOTS || '';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const DAY = 864e5, NOW = Date.UTC(2026, 11, 17, 3), U = { uid: 'u1', email: 'a@b.c' };
const pollKeys = store => [...store.docs.keys()].filter(k => /^polls\/[^/]+$/.test(k));
async function open(store, o = {}) {
  const d = await device(browser, store, { w: 390, h: 844, user: U, ...o }), p = d.page;
  await d.ctx.addInitScript(() => { if (!localStorage.getItem('rota.plus.v1')) localStorage.setItem('rota.plus.v1', JSON.stringify({ store: true, uid: null, doc: null })); });
  await p.goto(base); await p.waitForSelector('nav button');
  const fk = k => p.locator('[data-fk="' + k + '"]');
  return { d, p, fk, store, nav: i => p.locator('nav button').nth(i).click(), ev: (f, a) => p.evaluate(f, a), sheet: () => p.locator('#sheet').innerText(), toast: () => p.locator('#toast').innerText() };
}
const seed = x => x.ev(() => { const r = window.__rota, s = r.getState(); r.useWeekdays([0, 3]); r.giveAllRoles(); s.answered[s.month] = s.members.map(m => m.id); r.monthDates(s, s.month).slice(0, 3).forEach(d => { s.plan[d] = { [s.roles[0].id]: [{ m: s.members[0].id, lock: false }] }; }); r.normalize(s); r.commit(() => {}); });
async function team(x, name, role, members) {
  await x.nav(2); if (!(await x.fk('teamadd').count())) await x.p.locator('.back').first().click(); await x.fk('teamadd').click();
  await x.p.fill('#ntName', name); await x.p.fill('#ntRole', role); await x.p.locator('#ntRole').press('Enter');
  for (const m of members) { await x.p.fill('#ntMember', m); await x.p.locator('#ntMember').press('Enter'); }
  await x.fk('ntcreate').click(); await x.p.waitForSelector('#newRole'); await seed(x);
}
const pickTeam = async (x, name) => { if ((await x.fk('tsw').innerText()).includes(name)) return; await x.fk('tsw').click(); await x.p.locator('.topt', { hasText: name }).click(); await sleep(250); };
const shot = async (x, n) => { if (SHOTS) { await sleep(350); await x.p.screenshot({ path: SHOTS + '/' + n + '.png' }); } };

const store = makeStore(); store.putSub('u1', { until: NOW + 20 * DAY });
const x = await open(store);
await createTeam(x.p, { name: '미디어팀', roles: ['방송'], members: ['김서연', '이도윤', '박하준'] }); await seed(x);
await team(x, '찬양팀', '보컬', ['정하은', '최민수']); await team(x, '안내팀', '안내', ['한지우']);
/* ===== 0. 구독 중에는 셋 다 써요. 링크도 미리 만들어 둬요 ===== */
ok(await x.ev(() => window.__rota.getRoot().teams.filter(t => window.__rota.teamLocked(t)).length) === 0, 'subscribed: nothing is locked');
await x.nav(1); await pickTeam(x, '찬양팀'); await x.fk('mklink').click(); await until(() => pollKeys(store).length === 1); await x.p.keyboard.press('Escape'); await x.nav(0); await x.fk('share').click(); await x.p.locator('dialog[open] .btn.fill').last().click(); await until(() => store.get(pollKeys(store)[0]).status === 'confirmed'); await sleep(300); await x.p.keyboard.press('Escape');
await x.nav(1); await x.fk('mnext').count(); ok(pollKeys(store).length === 1, 'the choir team has a shared link');
/* ===== 1. 끝나면 물어봐요 ===== */
store.putSub('u1', { state: 'expired', until: NOW - DAY, renews: false });
ok(await until(() => sheetOpen(x.p)), 'ended: asks by itself'); let t = await x.sheet(); await shot(x, '1-pick');
ok(['무료로 쓸 팀 고르기', '무료로는 팀을 1개만 쓸 수 있어요. 계속 쓸 팀을 골라 주세요.', '나머지 팀은 지워지지 않고, 보기만 할 수 있어요.', '미디어팀', '찬양팀', '안내팀', '플러스 보기'].every(s => t.includes(s)), 'the sheet explains and lists the teams', t);
await closeSheet(x.p); await sleep(1300); ok(!(await sheetOpen(x.p)), 'closed: does not nag again');
await x.nav(0); ok((await x.p.locator('#lockcard').innerText()).includes('무료로 쓸 팀을 골라 주세요.'), 'every team says to pick one'); await shot(x, '2-before');
ok(await x.ev(() => window.__rota.getRoot().teams.every(t => window.__rota.teamLocked(t))), 'before picking, all teams are view-only');
await x.p.reload(); ok(await until(() => sheetOpen(x.p)), 'asks again the next time the app opens'); await closeSheet(x.p); await x.fk('lockgo').click(); ok(await until(async () => (await x.sheet()).includes('무료로 쓸 팀 고르기')), 'the card opens it too');
/* ===== 2. 고르기 ===== */
await x.p.locator('#sheet .cand', { hasText: '미디어팀' }).click(); t = await x.p.locator('dialog[open]').innerText(); await shot(x, '3-confirm');
ok(["'미디어팀' 팀만 무료로 계속 쓰고, 나머지 팀은 보기만 할 수 있어요.", '한 번 고르면 바꿀 수 없어요.', '취소', '확인'].every(s => t.includes(s)), 'asks once more', t);
await x.p.locator('dialog[open] .btn', { hasText: '취소' }).click(); ok(await sheetOpen(x.p) && !(await x.ev(() => window.__rota.getRoot().free)), 'cancel: nothing picked');
await x.p.locator('#sheet .cand', { hasText: '미디어팀' }).click(); await x.p.locator('dialog[open] .btn', { hasText: '확인' }).click();
ok(await until(async () => !(await sheetOpen(x.p)) && (await x.toast()) === "이제 '미디어팀' 팀을 무료로 써요."), 'picked', await x.toast());
ok((await x.fk('tsw').innerText()).includes('미디어팀') && !(await x.p.locator('#lockcard').count()), 'goes to that team, no notice there');
ok(await until(() => { const j = JSON.parse(store.get('leaders/u1').json); return j.free && j.free === j.teams.find(t => t.team === '미디어팀').id; }), 'saved to the account');
await x.fk('tsw').click(); t = await x.p.locator('.tdrop').innerText(); ok((t.match(/보기만/g) || []).length === 2, 'team list marks the other two', t); await shot(x, '4-list'); await x.p.locator('.tdim').click({ force: true });
/* ===== 3. 무료 팀은 그대로 써요 ===== */
await x.nav(1); await x.fk('mklink').click(); ok(await until(() => pollKeys(store).length === 2), 'free team: makes a link in the same month as another team'); await x.p.keyboard.press('Escape');
await x.nav(0); await x.p.locator('.cal button:not(.free), [data-fk^="cal:"]:not(.free)').first().click(); await x.p.locator('[data-fk^="slot:"]').first().click(); ok(await x.p.locator('dialog[open]').isVisible(), 'free team: slots open as before'); await x.p.keyboard.press('Escape'); await closeSheet(x.p);
await x.nav(2); if (!(await x.fk('teamadd').count())) await x.p.locator('.back').first().click(); await x.fk('teamadd').click(); ok((await x.sheet()).includes('팀을 2개부터'), 'a new team still needs Plus'); await closeSheet(x.p);
t = await x.p.locator('main').innerText(); ok((t.match(/보기만/g) || []).length === 2, 'team cards are marked too', t); await shot(x, '5-cards');
/* ===== 4. 보기만 하는 팀: 눌리는 것을 하나씩 다 눌러 봐도 자료와 서버가 그대로예요 ===== */
const LOOKS = ['tsw', 'mprev', 'mnext', 'tprev', 'tnext', 'monthview', 'shclose', 'gather', 'offdays', 'hand', 'pback', 'teamdel', 'lockgo'];
const same = () => x.ev(() => window.__rota.serRoot());
await sleep(2200);   // 자동 저장이 끝난 뒤부터 비교해요
const before = await same(), wrote = () => store.writes.filter(w => !w.path.startsWith('subClaims/')).length; let w0 = wrote(), presses = 0; const leaks = [], quiet = [];
async function pressAll(where, box, setup) {
  await setup();
  const n = await x.p.locator(box + ' :is(button,input,textarea,select,a)').count();
  for (let i = 0; i < n; i++) {
    await setup();
    const el = x.p.locator(box + ' :is(button,input,textarea,select,a)').nth(i); if (!(await el.count())) continue;
    const id = await el.evaluate(e => e.dataset.fk || e.textContent.trim().slice(0, 20) || e.id), free = await el.evaluate(e => e.classList.contains('free'));
    if (LOOKS.includes(id) || (/^(team|cal|sel|rf|swrow):/.test(id) && !free)) continue;
    await x.ev(() => { document.querySelector('#toast').textContent = ''; }); presses++;
    await el.evaluate(e => { e.scrollIntoView({ block: 'center' }); if (e.matches('input,textarea')) { e.focus(); } e.click(); }); await sleep(30);
    if (await x.p.locator('dialog[open]').count()) { leaks.push(where + ' dialog ' + id); await x.p.keyboard.press('Escape'); }
    if (!(await x.toast()).includes('보기만 할 수 있는 팀이에요.')) quiet.push(where + ' ' + id);
    if ((await same()) !== before || wrote() !== w0) { leaks.push(where + ' changed ' + id); w0 = wrote(); }
  }
}
for (const name of ['찬양팀', '안내팀']) {
  const tab = async i => { if (await x.p.locator('dialog[open]').count()) await x.p.keyboard.press('Escape'); await x.ev(() => { document.querySelector('[data-fk=shclose]') && document.querySelector('[data-fk=shclose]').click(); }); await x.nav(i); await pickTeam(x, name); };
  await tab(0); t = await x.p.locator('#lockcard').innerText(); ok(t.includes('보기만 할 수 있는 팀이에요.') && t.includes('무료로 쓰는 팀: 미디어팀'), name + ': says it is view-only', t);
  await shot(x, '6-plan-' + name); await pressAll(name + ' plan', 'main', async () => {});
  const openSheetOf = async (i, k) => { if (!(await sheetOpen(x.p)) || !(await x.p.locator('#sheet').innerText()).length) { await tab(i); await x.p.locator(k).first().click(); await until(() => sheetOpen(x.p)); } };
  await openSheetOf(0, '[data-fk^="cal:"]:not(.free)'); await shot(x, '7-day-' + name); await pressAll(name + ' day', '#sheet', () => openSheetOf(0, '[data-fk^="cal:"]:not(.free)'));
  await tab(1); await shot(x, '8-off-' + name); await pressAll(name + ' off', 'main', async () => {});
  for (const k of ['gather', 'hand']) { await tab(1); const s = '[data-fk=' + k + ']'; await openSheetOf(1, s); await shot(x, '9-' + k + '-' + name); await pressAll(name + ' ' + k, '#sheet', () => openSheetOf(1, s)); }
  await tab(1); if (await x.fk('offdays').count()) { await x.fk('offdays').click(); ok(await sheetOpen(x.p), name + ': who is off can be seen'); }
  await tab(0); await x.fk('monthview').click(); ok((await x.p.locator('dialog[open]').innerText()).includes('이미지로 저장'), name + ': the whole month can be seen and saved'); await x.p.keyboard.press('Escape');
  await x.nav(2); if (await x.p.locator('.back').count()) await x.p.locator('.back').first().click(); await x.p.locator('.tcard', { hasText: name }).click(); await x.p.waitForSelector('#newRole'); await shot(x, 'a-team-' + name); await pressAll(name + ' team', 'main', async () => {});
  // 이름 칸에 적고 엔터를 쳐도 안 돼요
  for (const id of ['newRole', 'newMember', 'teamName']) { await x.p.locator('#' + id).focus(); await x.p.keyboard.type('가나'); await x.p.keyboard.press('Enter'); await x.p.locator('#' + id).blur(); } await sleep(50);
  if ((await same()) !== before) leaks.push(name + ' typed');
}
ok(presses > 120, 'pressed everything on both teams', presses); ok(!leaks.length, 'nothing changed and nothing opened', leaks); ok(!quiet.length, 'each press says why', quiet);
await x.ev(() => { const r = window.__rota; r.setCur(r.getRoot().teams.find(t => t.team === '찬양팀').id); r.commit(s => { s.place = '몰래'; }); r.commitSlots(s => { s.plan = {}; }); r.shareResult(); r.fillMonth && r.fillMonth(); }); ok((await same()) === before && wrote() === w0, 'the code path refuses too');
/* ===== 5. 팀원: 이미 받은 링크는 그대로 보여요 ===== */
const choir = pollKeys(store).find(k => store.get(k).team === '찬양팀'), m = await device(browser, store, { w: 360, h: 800 }), q = m.page; await q.goto(base + 'r/#' + choir.slice(6)); await q.locator('.nm', { hasText: '정하은' }).click();
ok(await until(() => q.locator('#dayinfo').isVisible()), 'member still sees the shared schedule'); ok(store.get(choir).swap === false && !(await q.locator('#cantbtn').count()), 'but cannot ask for a substitute'); await m.ctx.close();
/* ===== 6. 다른 폰, 고른 팀 삭제, 다시 구독 ===== */
const y = await open(store); ok(await until(() => y.ev(() => window.__rota.getRoot().teams.length === 3 && window.__rota.getRoot().free)), 'another phone gets the choice'); await sleep(1300); ok(!(await sheetOpen(y.p)) && await y.ev(() => window.__rota.getRoot().teams.filter(t => window.__rota.teamLocked(t)).length) === 2, 'and does not ask again'); await y.d.ctx.close();
store.putSub('u1', { until: NOW + 30 * DAY }); ok(await until(() => x.ev(() => !window.__rota.getRoot().free && window.__rota.getRoot().teams.every(t => !window.__rota.teamLocked(t)))), 'subscribed again: all teams open, the choice is forgotten', await x.ev(() => { const r = window.__rota; return { free: r.getRoot().free, plus: r.isPlus(), loaded: r.plus.loaded, ready: r.sync.ready, st: r.sync.status, doc: r.plus.doc, dlg: document.querySelector('dialog[open]') && document.querySelector('dialog[open]').innerText }; }));
await x.nav(0); ok(!(await x.p.locator('#lockcard').count()) && !(await x.p.locator('main [aria-disabled=true]').count()), 'no notice left');
store.putSub('u1', { state: 'expired', until: NOW - DAY, renews: false }); await until(() => x.fk('lockgo').isVisible()); if (!(await sheetOpen(x.p))) await x.fk('lockgo').click(); await x.p.locator('#sheet .cand', { hasText: '안내팀' }).click(); await x.p.locator('dialog[open] .btn', { hasText: '확인' }).click(); ok(await until(() => x.ev(() => !!window.__rota.getRoot().free)), 'ended again: picks anew');
const del = async name => { await x.nav(2); if (await x.p.locator('.back').count()) await x.p.locator('.back').first().click(); await x.p.locator('.tcard', { hasText: name }).click(); await x.fk('teamdel').click(); await x.p.locator('dialog[open] .btn', { hasText: '삭제' }).click(); await until(() => x.ev(n => !window.__rota.getRoot().teams.some(t => t.team === n), name)); };
await del('찬양팀'); ok(await x.ev(() => window.__rota.getRoot().teams.length) === 2, 'a view-only team can be deleted'); await del('안내팀');
ok(await x.ev(() => { const r = window.__rota; return r.getRoot().teams.length === 1 && !r.teamLocked(r.getState()) && !r.needFree(); }), 'one team left: just use it');
ok(!x.p.errs.length && !store.violations.length, 'no errors', [x.p.errs, store.violations]); await x.d.ctx.close();
/* ===== 7. 나누지 않는 곳(출시 전 브라우저), 로그인 안 함, 영어와 좁은 화면 ===== */
{
  const s = makeStore(), d = await device(browser, s, { w: 390, h: 844, user: U }), p = d.page; await p.goto(base); await p.waitForSelector('nav button'); await createTeam(p, { name: '하나', roles: ['가'], members: ['나'] });
  await p.evaluate(() => { const r = window.__rota, a = JSON.parse(r.serRoot()); a.teams.push({ ...a.teams[0], id: 't2', team: '둘' }); r.setRoot(a); }); await sleep(1300); ok(await p.evaluate(() => window.__rota.getRoot().teams.every(t => !window.__rota.teamLocked(t))) && !(await sheetOpen(p)), 'before launch: nothing changes'); await d.ctx.close();
  const e = await open(makeStore(), { w: 320, h: 640 }); await createTeam(e.p, { name: 'Sunday media crew', roles: ['Camera'], members: ['Ann'] }); await e.ev(() => { const r = window.__rota, a = JSON.parse(r.serRoot()); a.teams.push({ ...a.teams[0], id: 't2', team: 'Worship band' }); r.setRoot(a); r.commit(() => {}); r.setLang('en'); r.setPref('font', 'x'); });
  ok(await until(() => sheetOpen(e.p)), 'English: asks'); await shot(e, 'b-en-pick'); const fits = () => e.p.evaluate(() => [...document.querySelectorAll('.freeb button, .freeb p, #lockcard *')].every(b => b.scrollWidth <= b.clientWidth + 1) && document.documentElement.scrollWidth <= innerWidth);
  ok(await fits() && !/[가-힣]/.test(await e.sheet()), 'English, 320px, biggest letters: fits, all translated', await e.sheet()); await e.p.locator('#sheet .cand').first().click(); ok(!/[가-힣]/.test(await e.p.locator('dialog[open]').innerText()), 'dialog translated'); await e.p.locator('dialog[open] .btn.fill').click(); await until(async () => !(await sheetOpen(e.p)));
  await e.nav(0); await e.fk('tsw').click(); await e.p.locator('.topt', { hasText: 'Worship' }).click(); await sleep(250); ok(await fits(), 'notice fits'); await shot(e, 'c-en-locked'); ok(!(await e.ev(() => window.__rota.missingKeys && [...window.__rota.missingKeys])).length, 'no missing English', await e.ev(() => [...window.__rota.missingKeys])); await e.d.ctx.close();
}
const bad = summary(); await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
