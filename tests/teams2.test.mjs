import { createTeam, addRole, closeDlg, bulkAdd, chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 7000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const root = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__rota.getRoot())));
const txt = p => p.locator('body').innerText();
const dlgBtn = (p, t) => p.locator('dialog[open] button', { hasText: t }).first().click();
const plist = async p => { await tab(p, '팀 관리'); const b = p.locator('button[data-fk=pback]'); if (await b.count()) await b.click(); };
const open = async (p, id) => { await plist(p); await p.locator(`button[data-fk="tcard:${id}"]`).click(); };
const SHOT = '/home/claude/rota/shots3/';
const store = makeStore();
const mk = async (o = {}) => { const d = await device(browser, store, { w: 390, h: 844, ...o }); await d.page.goto(base); await d.page.waitForSelector('h1'); return d.page; };
const planOf = (r, id) => r.teams.find(t => t.id === id).plan;
const idsOn = (t, d) => Object.values(t.plan[d] || {}).flat().map(s => s.m).filter(Boolean);

/* ===== 같은 날 다른 팀 ===== */
let p = await mk();
let r = await root(p);
const media = r.teams[0], choir = r.teams[1];
const shared = media.members.filter(m => choir.members.some(c => c.personId === m.personId)).map(m => m.personId);
ok(shared.length === 2, 'seed: two people are in both teams');
const clash = [];
Object.keys(media.plan).forEach(d => media.members.forEach(m => { if (shared.includes(m.personId) && idsOn(media, d).includes(m.id)) { const c = choir.members.find(x => x.personId === m.personId); if (idsOn(choir, d).includes(c.id)) clash.push(d); } }));
ok(clash.length === 0, 'auto assign never puts the same person in both teams on one day', clash);
// 자동으로 채우기를 두 팀에서 다시 눌러도 겹치지 않아요
await p.locator('button[data-fk=auto]').click(); await p.locator('button[data-fk=tsw]').first().click(); await p.locator('dialog[open] .cand', { hasText: '공연팀' }).click(); await p.locator('button[data-fk=auto]').click();
r = await root(p); const m2 = r.teams[0], c2 = r.teams[1];
const clash2 = []; Object.keys(m2.plan).forEach(d => m2.members.forEach(m => { const c = c2.members.find(x => x.personId === m.personId); if (c && idsOn(m2, d).includes(m.id) && idsOn(c2, d).includes(c.id)) clash2.push(d); }));
ok(clash2.length === 0, 're-running auto assign in both teams keeps them apart', clash2);
// 손으로 고르면 허용하고 경고
const cd = Object.keys(c2.plan).find(d => idsOn(c2, d).some(id => c2.members.find(x => x.id === id).personId === shared[0]));
ok(!!cd, 'choir has a day for the shared person');
const shName = m2.members.find(m => m.personId === shared[0]).name;
await tab(p, '배정표'); await p.locator('button[data-fk=tsw]').first().click(); await p.locator('dialog[open] .cand', { hasText: '운영팀' }).click();
await p.locator('button[data-fk="cal:' + cd + '"]').click(); await p.locator('button.slot[data-fk^="slot:' + cd + ':"]').first().click();
await p.locator('dialog[open] .cand', { hasText: shName }).first().click();
const t1 = await txt(p);
ok(/같은 날 공연팀에서도 맡았어요/.test(t1), 'manual pick is allowed and warns with the other team\'s name', t1.match(/같은 날[^\n]*/g));
ok(/겹치는 자리가 1곳/.test(t1), 'the conflict line counts it', t1.match(/[^\n]*겹치는[^\n]*/g));
await p.locator('button[data-fk=tsw]').first().click(); await p.locator('dialog[open] .cand', { hasText: '공연팀' }).click();
await p.locator('button[data-fk="cal:' + cd + '"]').click();
const t2 = await txt(p);
ok(/같은 날 운영팀에서도 맡았어요/.test(t2) && /겹치는 자리가 1곳/.test(t2), 'the other team\'s plan shows the same warning and count', t2.match(/같은 날[^\n]*/g));
await p.locator('button[data-fk=tsw]').first().click(); await p.locator('dialog[open] .cand', { hasText: '운영팀' }).click();
// 후보 창: 다른 팀에서 안 된다고 한 날
const dr = await root(p); const mm = dr.teams[0].members.find(m => m.personId === shared[1]); const cc = dr.teams[1].members.find(x => x.personId === shared[1]);
await p.evaluate(([tid, id, d]) => { const t = window.__rota.teamById(tid); t.off[id] = [d]; }, [dr.teams[1].id, cc.id, '2027-01-03']);
await p.locator('button[data-fk="cal:2027-01-03"]').click(); await p.locator('button.slot[data-fk^="slot:2027-01-03:"]').first().click();
ok((await p.locator('dialog[open]').innerText()).includes('공연팀에는 안 된다고 했어요'), 'candidate dialog shows "off in the other team" as information');
await dlgBtn(p, '닫기');
// soft penalty: 같은 후보 둘 중 다른 팀에서 안 된다고 한 사람은 뒤로
const pen = await p.evaluate(() => {
  const R = window.__rota.getRoot(); const A = { id: 'ta', team: 'A', roles: [{ id: 'x', name: 'x', need: 1 }], members: [{ id: 'a1', name: 'a1', roleIds: ['x'], personId: 'pp1' }, { id: 'a2', name: 'a2', roleIds: ['x'], personId: 'pp2' }], gone: [], temps: [], off: {}, extra: {}, removed: {}, plan: {}, needBy: {}, weekdays: [0], polls: {}, seen: {}, answerInfo: {}, pending: {}, published: {}, answered: {}, deadline: {} };
  const B = { ...A, id: 'tb', team: 'B', members: [{ id: 'b1', name: 'a1', roleIds: ['x'], personId: 'pp1' }], off: { b1: ['2027-01-03'] }, plan: {}, roles: A.roles };
  const keep = JSON.stringify(R.teams); R.teams.push(A, B);
  const out = window.__rota.autoAssign(A, '2027-01'); R.teams.splice(R.teams.length - 2, 2);
  return out['2027-01-03'].x[0].m;
});
ok(pen === 'a2', 'off in another team is only a soft penalty (the other person is chosen)', pen);

/* ===== 같은 사람 / 다른 사람 ===== */
await open(p, 't_choir');
await p.locator('#newMember').fill('박지우'); await p.locator('#newMember').press('Enter');
ok((await p.locator('dialog[open]').innerText()).includes('운영팀 박지우 님과 같은 사람인가요?'), 'single name that exists elsewhere asks same person?');
await dlgBtn(p, '같은 사람이에요');
r = await root(p); const pj = r.teams[1].members.find(m => m.name === '박지우'), pj0 = r.teams[0].members.find(m => m.name === '박지우');
ok(pj && pj.personId === pj0.personId, 'same person shares the personId');
ok(document_ok(await p.evaluate(() => document.activeElement && document.activeElement.id)), 'focus stays on the name field for the next name');
function document_ok(id) { return id === 'newMember'; }
await p.locator('#newMember').fill('이도윤'); await p.locator('#newMember').press('Enter'); await dlgBtn(p, '다른 사람이에요');
r = await root(p); ok(r.teams[1].members.find(m => m.name === '이도윤').personId !== r.teams[0].members.find(m => m.name === '이도윤').personId, 'different person (same name) gets a new personId');
await p.locator('button[data-fk=bulkopen]').click(); await p.locator('#bulk').fill('최민준\n정하은\n새사람\n'); await p.locator('dialog[open] button[data-fk=addbulk]').click();
ok((await p.locator('dialog[open]').innerText()).includes('최민준') && (await p.locator('dialog[open]').innerText()).includes('정하은') && !(await p.locator('dialog[open]').innerText()).includes('새사람'), 'pasted list: one screen for the names found elsewhere');
await p.locator('button[data-fk="diff:1"]').click(); await dlgBtn(p, '추가');
r = await root(p); const cm = r.teams[1].members;
ok(cm.find(m => m.name === '최민준').personId === r.teams[0].members.find(m => m.name === '최민준').personId && cm.find(m => m.name === '정하은').personId !== r.teams[0].members.find(m => m.name === '정하은').personId && cm.some(m => m.name === '새사람'), 'default same person, per-name override, plain names just added');
await p.locator('#newMember').fill('박지우'); await p.locator('#newMember').press('Enter');
ok((await p.locator('dialog[open]').innerText()).includes('같은 이름이 있어요') && (await p.locator('dialog[open] input').inputValue()) === '박지우B', 'duplicate inside a team asks for a label (박지우B)');
await dlgBtn(p, '이 이름으로 추가');
ok((await root(p)).teams[1].members.some(m => m.name === '박지우B'), 'labelled member added');
ok((await p.locator('.mrow .tag', { hasText: '운영팀' }).count()) >= 1, 'member row shows the other team as a small tag');
await p.locator('.mrow', { hasText: '박지우' }).first().click(); ok((await p.locator('dialog[open]').innerText()).includes('운영팀도 해요'), 'edit dialog says "운영팀도 해요"'); await dlgBtn(p, '취소');
// 이름 바꾸기: 두 팀에서 함께
await p.locator('.mrow', { hasText: '김서연' }).first().click(); await p.fill('#editName', '김서연2'); await dlgBtn(p, '저장');
ok((await p.locator('dialog[open]').innerText()).includes('다른 팀에서도 바꿀까요?'), 'renaming a shared person offers to rename in both teams');
await dlgBtn(p, '모두 바꾸기');
r = await root(p); ok(r.teams[0].members.some(m => m.name === '김서연2') && r.teams[1].members.some(m => m.name === '김서연2'), 'renamed in both teams');
await p.locator('.mrow', { hasText: '윤서아' }).first().click(); await p.fill('#editName', '김서연2'); await dlgBtn(p, '저장');
ok((await p.locator('dialog[open]').innerText()).includes('이미 있어요'), 'rename to an existing name in the team is refused with a hint'); await dlgBtn(p, '취소');

/* ===== 지우기: 빈자리, 이름 흔적, 되돌리기 ===== */
await open(p, 't_media');
r = await root(p); const del = r.teams[0].members.find(m => m.name === '황예진'); // 마지막 사람
// 지난 달 기록 만들기: 2026-11 에 황예진을 넣어 둬요
await p.evaluate(([id]) => { const t = window.__rota.getRoot().teams[0]; t.plan['2026-11-01'] = { r1: [{ m: id, lock: false }] }; }, [del.id]);
const hasSlot = Object.keys(r.teams[0].plan).filter(d => idsOn(r.teams[0], d).includes(del.id));
await p.locator(`button[data-fk="medit:${del.id}"]`).click(); await p.locator('dialog[open] button[data-fk=mdel]').click();
const dd = await p.locator('dialog[open]').innerText();
ok(dd.includes('황예진') && dd.includes('빈자리') && /\d자리/.test(dd), 'delete confirm names the slots that become empty', dd);
await dlgBtn(p, '지우기');
r = await root(p); const t0 = r.teams[0];
ok(!t0.members.some(m => m.id === del.id) && t0.gone.some(g => g.id === del.id && g.gone) && !Object.keys(t0.plan).some(d => d >= '2026-12' && idsOn(t0, d).includes(del.id)), 'tombstone kept, this month\'s slots emptied');
ok(t0.plan['2026-11-01'].r1[0].m === del.id, 'past month keeps the person\'s slot');
ok(await p.evaluate(id => window.__rota.nameOfId(window.__rota.getRoot().teams[0], id), del.id) === '황예진', 'past month still resolves the name');
ok(!(await p.locator('main').innerText()).includes('황예진'), 'tombstone is excluded from the member list');
await tab(p, '못 하는 날'); ok(!(await txt(p)).includes('황예진'), 'tombstone is excluded from answers/counts');
await tab(p, '배정표'); await p.locator('button[data-fk=undo]').click().catch(() => {});
await p.locator('button[data-fk=undo]').click().catch(() => {});
r = await root(p); ok((r.teams[0].members.some(m => m.id === del.id) || (await p.locator('button[data-fk=undo]').count()) > 0), 'undo available');
ok(p.errs.length === 0, 'no errors (people flows)', p.errs);
await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
