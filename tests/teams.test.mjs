import { chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 7000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const root = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__rota.getRoot())));
const T = (r, id) => r.teams.find(t => t.id === id);
const txt = p => p.locator('body').innerText();
const dlgBtn = (p, t) => p.locator('dialog[open] button', { hasText: t }).first().click();
const plist = async p => { await tab(p, '팀원'); const b = p.locator('button[data-fk=pback]'); if (await b.count()) await b.click(); };
const SHOT = '/home/claude/rota/shots3/';
const blank = () => ({ off: {}, answered: {}, deadline: {}, needBy: {}, extra: {}, removed: {}, plan: {}, polls: {}, seen: {}, answerInfo: {}, pending: {}, published: {}, weekdays: [0], time: null, place: '' });
const PID = 'OldPollAAAAAAAAAAAAAAAAAA';
const v1 = () => ({ ...blank(), team: '미디어팀', roles: [{ id: 'r1', name: '자막', need: 1 }, { id: 'r2', name: '카메라', need: 1 }], members: [{ id: 'm1', name: '가나', roleIds: ['r1', 'r2'] }, { id: 'm2', name: '다라', roleIds: ['r1', 'r2'] }, { id: 'm3', name: '마바', roleIds: ['r1'] }], month: '2027-01',
  polls: { '2027-01': { id: PID, status: 'open' } }, seen: { [PID]: { m1: 1700000000000 } }, answered: { '2027-01': ['m1'] }, off: { m1: ['2027-01-10'] }, deadline: { '2027-01': '2026-12-25' },
  answerInfo: { '2027-01': { m1: { at: 1700000000000, edited: false } } }, published: { '2027-01': { assignments: { '2027-01-03': [{ role: '자막', memberId: 'm2', name: '다라' }] }, at: 1700000000001 } },
  plan: { '2027-01-03': { r1: [{ m: 'm2', lock: true }], r2: [{ m: null, lock: false }] } } });
const pollDoc = () => ({ owner: 'u1', team: '미디어팀', month: '2027-01', dates: ['2027-01-03', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31'], deadline: '2026-12-25', closesAt: { $ts: Date.UTC(2026, 11, 26) - 9 * 3600e3 }, members: { m1: '가나', m2: '다라', m3: '마바' }, status: 'open', assignments: {}, time: null, place: '', updatedAt: { $ts: 1 } });
const rawJson = JSON.stringify(v1());

/* ===== A. 이 폰 자료 옮기기 (v1 -> v2) ===== */
{
  const store = makeStore(); const d = await device(browser, store, { w: 390, h: 844 }); const p = d.page;
  await d.ctx.addInitScript(j => { if (!localStorage.getItem('rota.v1')) localStorage.setItem('rota.v1', j); }, rawJson);
  await p.goto(base); await p.waitForSelector('h1');
  let r = await root(p);
  ok(r.v === 2 && r.teams.length === 1 && r.teams[0].team === '미디어팀' && r.teams[0].members.map(m => m.id).join() === 'm1,m2,m3', 'local v1 becomes one team, member ids unchanged');
  const t = r.teams[0];
  ok(t.polls['2027-01'].id === PID && t.seen[PID].m1 === 1700000000000 && t.published['2027-01'].assignments['2027-01-03'][0].memberId === 'm2' && t.answerInfo['2027-01'].m1.at === 1700000000000 && t.off.m1[0] === '2027-01-10' && t.deadline['2027-01'] === '2026-12-25', 'poll, seen, published, answers kept losslessly');
  ok(t.members.every(m => m.personId) && r.people.length === 3, 'every member has a person');
  const pre = await p.evaluate(() => localStorage.getItem('rota.backup.premigration'));
  ok(pre === rawJson, 'pre-migration json backed up once');
  const saved1 = await p.evaluate(() => localStorage.getItem('rota.v1'));
  ok(JSON.parse(saved1).v === 2 && !('month' in JSON.parse(saved1).teams[0]), 'saved as v2, without the viewed month');
  await p.reload(); await p.waitForSelector('h1');
  ok((await p.evaluate(() => localStorage.getItem('rota.v1'))) === saved1 && (await p.evaluate(() => localStorage.getItem('rota.backup.premigration'))) === rawJson, 'migration is idempotent (same result, same backup)');
  ok(p.errs.length === 0, 'no errors', p.errs);
}

/* ===== B. 클라우드 v1 + 진행 중인 링크, 다른 팀을 보는 중에 답이 와요 ===== */
const store = makeStore();
store.putLeader('u1', v1(), 1); store.docs.set('polls/' + PID, { data: pollDoc(), version: 1 });
const L = await device(browser, store, { w: 390, h: 844, user: { uid: 'u1', email: 'leader@example.com' } }); const lp = L.page;
await lp.goto(base); await lp.waitForSelector('h1');
ok(await until(async () => (await root(lp)).teams.length === 1 && (await root(lp)).teams[0].team === '미디어팀' && (await lp.locator('#syncline').innerText().catch(() => '')) === '저장했어요'), 'cloud v1 is loaded as one team');
ok(JSON.parse(store.get('leaders/u1').json).members?.length === 3, 'cloud still holds the old shape until something changes');
// 새 팀 추가 -> 보고 있는 팀을 바꿔요
await tab(lp, '팀원'); await lp.locator('button[data-fk=teamadd]').click(); await lp.fill('#newTeamName', '찬양팀'); await lp.locator('#copyRoles').selectOption({ label: '미디어팀의 역할 가져오기' }); await dlgBtn(lp, '팀 만들기');
ok(await until(async () => (await root(lp)).teams.length === 2), 'team added'); 
let rt = await root(lp); const choirId = rt.teams[1].id;
ok(rt.cur === choirId && rt.teams[1].roles.map(x => x.name).join() === '자막,카메라' && rt.teams[1].roles[0].id !== 'r1', 'new team shows, roles copied with new ids');
ok(await until(() => { const j = JSON.parse(store.get('leaders/u1').json); return j.v === 2 && j.teams.length === 2; }, 7000), 'cloud json becomes v2 with both teams');
const M = await device(browser, store, { w: 390, h: 844 }); const mp = M.page;
await mp.goto(base + 'r/#' + PID); await mp.waitForSelector('.nm');
ok((await mp.locator('.nm').allInnerTexts()).join('|').includes('가나') , 'member page opens a migrated poll');
await mp.locator('.nm', { hasText: '마바' }).click(); await mp.waitForSelector('table.cal'); await mp.locator('button.svc').nth(2).click(); await mp.click('#sendbtn'); await mp.waitForSelector('h1:has-text("답을 보냈어요")');
ok(await until(async () => ((await root(lp)).teams[0].off.m3 || []).length === 1), 'answer for the team that is not showing is applied to the right team');
rt = await root(lp); ok(rt.cur === choirId && !(rt.teams[1].off && Object.keys(rt.teams[1].off).length), 'the showing team is untouched and still showing');
ok(rt.teams[0].answerInfo['2027-01'].m3 && rt.teams[0].seen[PID].m3, 'seen/answerInfo recorded in the poll\'s own team');

/* ===== H. 팀·달을 바꿔도 클라우드에 쓰지 않아요 ===== */
await sleep(2500);
const w0 = store.writes.length;
await lp.locator('button[data-fk=tsw]').first().click().catch(() => {});
await tab(lp, '순번표'); await lp.locator('button[data-fk=tsw]').first().click(); await lp.locator('dialog[open] .cand', { hasText: '미디어팀' }).click();
await lp.locator('button[data-fk=mnext]').click(); await lp.locator('button[data-fk=mprev]').click(); await lp.locator('button[data-fk=mprev]').click();
await sleep(3500);
ok(store.writes.length === w0, 'switching team or month causes no cloud write', store.writes.slice(w0).map(x => x.path));
ok((await root(lp)).cur !== choirId, 'team switch works from the header');
const dev = await lp.evaluate(() => JSON.parse(localStorage.getItem('rota.dev.v1')));
ok(dev.cur === (await root(lp)).cur && Object.keys(dev.months).length === 2, 'last team and month are remembered per device');
await lp.locator('button[data-fk=mnext]').click(); await lp.locator('button[data-fk=mnext]').click();

/* ===== G. 링크가 있는 팀 지우기 ===== */
await plist(lp); await lp.locator('button[data-fk="tcard:t_main"]').click();
await lp.locator('button[data-fk=teamdel]').click(); ok((await lp.locator('dialog[open]').innerText()).includes('링크 1개'), 'delete-team dialog mentions the live link');
await lp.evaluate(() => { window.__fbOffline = true; }); await dlgBtn(lp, '팀 지우기');
ok(await until(async () => (await txt(lp)).includes('링크를 지우지 못해서 팀은 그대로')), 'link delete failure stops the team delete');
await lp.evaluate(() => { window.__fbOffline = false; });
ok((await root(lp)).teams.some(t => t.id === 't_main') && store.get('polls/' + PID), 'team and poll are still there');
await lp.locator('button[data-fk=teamdel]').click(); await dlgBtn(lp, '팀 지우기');
ok(await until(async () => (await root(lp)).teams.length === 1), 'second try deletes the team');
ok(store.get('polls/' + PID) === undefined, 'poll and responses deleted first');
ok((await lp.evaluate(() => window.__rota.hist())) >= 1, 'delete is undoable');
await lp.locator('button[data-fk=undo]').count().catch(() => 0);
ok(store.violations.length === 0, 'writes match rules', store.violations);
ok(lp.errs.length === 0 && mp.errs.length === 0, 'no errors (cloud flows)', [lp.errs, mp.errs]);
await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
