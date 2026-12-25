import { createTeam, addRole, closeDlg, setTeamName, setGather, syncStatus, chromium, startServer, makeStore, device, ok, summary, answerOne, openDay, openSheet, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 7000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const root = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__rota.getRoot())));
const txt = p => p.locator('body').innerText();
const dlgBtn = (p, t) => p.locator('dialog[open] button', { hasText: t }).first().click();
const plist = async p => { await tab(p, '팀 관리'); const b = p.locator('button[data-fk=pback]'); if (await b.count()) await b.click(); };
const SHOT = '/home/claude/rota/shots3/';
const base0 = () => ({ off: {}, answered: {}, deadline: {}, needBy: {}, extra: {}, removed: {}, plan: {}, polls: {}, seen: {}, answerInfo: {}, pending: {}, published: {}, weekdays: [0], time: null, place: '', gone: [], temps: [], month: '2027-01' });
const mkTeam = (id, name, roles, members) => ({ ...base0(), id, team: name, roles, members: members.map(([i, n, rs]) => ({ id: i, name: n, roleIds: rs, personId: 'p_' + i })) });
const bad = async (p, name) => { const t = await txt(p); const hit = /(^|\W)(null|undefined|NaN)(\W|$)/.test(t); ok(!hit, 'no null/undefined/NaN on ' + name, t.match(/.{0,20}(null|undefined|NaN).{0,20}/)?.[0]); };
const store = makeStore();
const U = { uid: 'u1', email: 'leader@example.com' };
const R2 = (teams) => ({ v: 2, cur: teams[0].id, teams, people: [] });
const L = await device(browser, store, { w: 390, h: 844, user: U }); const p = L.page;
await p.goto(base); await p.waitForSelector('h1');
const setup = async teams => { await p.evaluate(r => window.__rota.setRoot(r), R2(teams)); };

/* ===== 임시 멤버 ===== */
// 최대 채움: a는 접수만 가능, 임시는 접수/안내 가능 -> 임시는 안내로
await setup([mkTeam('t1', '운영팀', [{ id: 'r1', name: '접수', need: 1 }, { id: 'r2', name: '안내', need: 1 }], [['a', '가나', ['r1']], ['b', '다라', ['r1', 'r2']]])]);
await p.evaluate(() => { const t = window.__rota.getRoot().teams[0]; t.temps.push({ id: 'tmp_x1', name: '박하늘', month: '2027-01', dates: ['2027-01-03'], roleIds: ['r1', 'r2'] }); });
await p.evaluate(() => { const t = window.__rota.getRoot().teams[0]; Object.assign(t.plan, window.__rota.autoAssign(t, '2027-01')); });
let r = await root(p); let t1 = r.teams[0];
const d3 = t1.plan['2027-01-03'];
ok(d3.r1[0].m && d3.r2[0].m && [d3.r1[0].m, d3.r2[0].m].includes('tmp_x1') && d3.r1[0].m !== d3.r2[0].m, 'temp is placed on their day and every slot stays filled', JSON.stringify(d3));
const tslot = d3.r1[0].m === 'tmp_x1' ? d3.r1[0] : d3.r2[0]; ok(tslot.lock === true, 'temp slot is locked (not moved by levelling)');
ok(Object.keys(t1.plan).filter(d => d !== '2027-01-03').every(d => idsOn(t1, d).every(id => !id.startsWith('tmp_'))), 'temp only on own dates');
function idsOn(t, d) { return Object.values(t.plan[d] || {}).flat().map(s => s.m).filter(Boolean); }
// 정식 팀원만으로 채울 수 있는 자리를 빼앗지 않아요: 접수은 a만 가능 + 안내는 b -> 임시를 접수에 넣으면 a가 빠짐
await p.evaluate(() => { const t = window.__rota.getRoot().teams[0]; t.members = t.members.filter(m => m.id === 'a'); t.temps[0].roleIds = ['r1']; Object.keys(t.plan).forEach(d => delete t.plan[d]); Object.assign(t.plan, window.__rota.autoAssign(t, '2027-01')); });
r = await root(p); t1 = r.teams[0];
ok(t1.plan['2027-01-03'].r1[0].m === 'tmp_x1', 'temp is preferred over a regular on their day when slots stay filled');
await openDay(p, '2027-01-03');
ok((await p.locator('.tag', { hasText: '임시' }).count()) >= 1, 'small 임시 tag beside the name');
ok(!/이번 달 맡은 횟수|임시 멤버: 박하늘/.test(await p.locator('main').innerText() + await p.locator('#sheet').innerText()), 'count section (and its temp line) removed from 배정표');
ok((await p.locator('.slot', { hasText: '박하늘' }).count()) >= 1, 'temp name shows in the slots (plain-text copy is gone)');
// 회원 수/답 수/문구에 안 들어가요
await closeSheet(p); await tab(p, '일정 취합'); ok(!(await txt(p)).includes('박하늘'), 'temp is outside answered counts, reminders and the ask text');
await openSheet(p, 'hand'); ok((await p.locator('#sheet .chip.mc').count()) === 1 && !(await txt(p)).includes('박하늘'), 'temp is not in the leader correction sheet'); await closeSheet(p);
ok(!(await p.evaluate(() => window.__rota.getRoot().teams[0].members.some(m => m.name === '박하늘'))), 'temp is not a regular member');

// UI: 팀원 화면에서 추가
await setup([mkTeam('t1', '운영팀', [{ id: 'r1', name: '접수', need: 1 }, { id: 'r2', name: '안내', need: 1 }], [['a', '가나', ['r1', 'r2']], ['b', '다라', ['r1', 'r2']], ['c', '마바', ['r1', 'r2']]])]);
await p.evaluate(() => { const t = window.__rota.getRoot().teams[0]; t.temps.push({ id: 'tmp_old', name: '지난손님', month: '2026-12', dates: ['2026-12-06'], roleIds: ['r1'] }); });
await plist(p); await p.locator('button[data-fk="tcard:t1"]').click();
ok((await p.locator('main h2', { hasText: '1월 임시 멤버' }).count()) === 1, 'own heading "1월 임시 멤버" below the regular list');
await p.locator('button[data-fk=tmpadd]').click();
ok((await p.locator('dialog[open] button[data-fk="tpast:지난손님"]').count()) === 1, 'earlier temps are offered again');
await p.locator('dialog[open] button[data-fk="tpast:지난손님"]').click();
await dlgBtn(p, '추가'); ok((await p.locator('dialog[open]').innerText()).includes('오는 날을 하나 이상'), 'needs a date');
await p.locator('dialog[open] button[data-fk="td:2027-01-10"]').click(); await dlgBtn(p, '추가'); ok((await p.locator('dialog[open]').innerText()).includes('맡을 역할을 하나 이상'), 'needs a role (two roles -> none preselected)');
await p.locator('dialog[open] button[data-fk="tr:r2"]').click(); await dlgBtn(p, '추가');
r = await root(p); const tm = r.teams[0].temps.find(x => x.name === '지난손님' && x.month === '2027-01');
ok(tm && tm.dates.join() === '2027-01-10' && tm.roleIds.join() === 'r2' && /^tmp_[A-Za-z0-9]+$/.test(tm.id), 'temp saved with month, date, role');
await p.locator('button[data-fk=tmpadd]').click(); await p.fill('#tmpName', '가나'); await p.locator('dialog[open] button[data-fk="td:2027-01-03"]').click(); await p.locator('dialog[open] button[data-fk="tr:r1"]').click(); await dlgBtn(p, '추가');
ok((await p.locator('dialog[open]').innerText()).includes('같은 이름이 이미 있어요'), 'name must be unique among members and temps'); await dlgBtn(p, '취소');
await plist(p); ok((await p.locator('button[data-fk="tcard:t1"]').innerText()).includes('1월 임시: 지난손님'), 'team card lists temps separately');
await p.locator('button[data-fk="tcard:t1"]').click();
// 한 역할만 있는 팀은 자동 선택
await setup([mkTeam('t1', '운영팀', [{ id: 'r1', name: '접수', need: 1 }], [['a', '가나', ['r1']], ['b', '다라', ['r1']]])]);
await plist(p); await p.locator('button[data-fk="tcard:t1"]').click(); await p.locator('button[data-fk=tmpadd]').click();
ok((await p.locator('dialog[open] button[data-fk="tr:r1"]').getAttribute('aria-pressed')) === 'true', 'single role is preselected'); await dlgBtn(p, '취소');
// 배정표 자리에서 바로 넣기
await openDay(p, '2027-01-10'); await p.locator('button.slot[data-fk^="slot:2027-01-10:"]').first().click(); await dlgBtn(p, '임시 멤버 넣기'); await p.fill('#tmpName', '번개'); await dlgBtn(p, '넣기');
r = await root(p); const q = r.teams[0].temps.find(x => x.name === '번개');
ok(q && q.dates.join() === '2027-01-10' && q.roleIds.join() === 'r1' && r.teams[0].plan['2027-01-10'].r1[0].m === q.id && r.teams[0].plan['2027-01-10'].r1[0].lock === true, 'slot dialog: only a name; date and role come from the slot; placed and locked');
// 링크 + 확정: 임시는 확정 뒤에만 poll에 들어가요
await closeSheet(p); await tab(p, '일정 취합'); await p.locator('button[data-fk=mklink]').click(); await closeDlg(p);
ok(await until(async () => !!(await root(p)).teams[0].polls['2027-01']), 'link created'); const pid = (await root(p)).teams[0].polls['2027-01'].id;
ok(!Object.values(store.get('polls/' + pid).members).includes('번개') && Object.keys(store.get('polls/' + pid).members).length === 2, 'open poll does not include temps');
await tab(p, '배정표'); await p.evaluate(() => window.__rota.fillMonth()); await answerOne(p); await p.getByRole('button', { name: '배정결과 공유' }).click();
await p.waitForSelector('dialog[open]'); if ((await p.locator('dialog[open]').innerText()).includes('그래도')) await p.locator('dialog[open] button', { hasText: /^공유하기$/ }).click();
await p.waitForSelector('dialog[open]:has-text("팀원이 링크에서 내 날짜를 볼 수 있어요")'); await dlgBtn(p, '닫기');
ok(await until(() => { const d = store.get('polls/' + pid); return d.status === 'confirmed' && Object.values(d.members).includes('번개'); }), 'confirmed poll includes the temp so they can pick their name');
ok(Object.values(store.get('polls/' + pid).assignments).flat().some(a => a.name === '번개'), 'assignments carry the temp');
const tid = (await root(p)).teams[0].temps.find(x => x.name === '번개').id;
const M = await device(browser, store, { w: 390, h: 844 }); const mp = M.page; await mp.goto(base + 'r/#' + pid); await mp.waitForSelector('.nm');
await mp.locator('.nm', { hasText: '번개' }).click(); await mp.waitForSelector('.day.mine');
await mp.locator('#myonly').click();
ok((await mp.locator('.duty .d').first().innerText()).includes('1월 10일'), 'temp opens /r/ and sees their date and calendar buttons');
await tab(p, '배정표'); ok((await p.getByRole('button', { name: '답 다시 받기' }).count()) === 0, 'no reopen button on the plan');
// 정식 팀원으로
const rootBeforePromote = await p.evaluate(() => JSON.stringify(window.__rota.getRoot()));
await plist(p); await p.locator('button[data-fk="tcard:t1"]').click(); await p.locator('button[data-fk="tedit:' + tid + '"]').click(); await p.locator('dialog[open] button[data-fk=tpromote]').click(); await dlgBtn(p, '정식 팀원으로 바꾸기');
r = await root(p); const nm = r.teams[0].members.find(x => x.name === '번개');
ok(nm && nm.id !== tid && !r.teams[0].temps.some(x => x.id === tid) && r.teams[0].plan['2027-01-10'].r1[0].m === nm.id, 'promote: regular member created, existing assignment remapped');
await tab(p, '배정표'); ok((await p.locator('button[data-fk=undo]').count()) === 0, 'no undo button');
await p.evaluate(x => window.__rota.setRoot(JSON.parse(x)), rootBeforePromote);
// 지우기 / 날짜 빼기
const rootBeforeDel = await p.evaluate(() => JSON.stringify(window.__rota.getRoot()));
await plist(p); await p.locator('button[data-fk="tcard:t1"]').click(); await p.locator('button[data-fk="tedit:' + tid + '"]').click(); await p.locator('dialog[open] button[data-fk=tdel]').click();
ok((await p.locator('dialog[open]').innerText()).includes('1자리가 빈자리'), 'delete temp confirm says slots become empty'); await dlgBtn(p, '삭제');
r = await root(p); ok(!r.teams[0].temps.some(x => x.id === tid) && r.teams[0].plan['2027-01-10'].r1[0].m === null, 'deleting a temp empties their slots');
await tab(p, '배정표');
await p.evaluate(x => window.__rota.setRoot(JSON.parse(x)), rootBeforeDel);
await openDay(p, '2027-01-10'); await p.locator('button[data-fk="rm:2027-01-10"]').click(); if (await p.locator('dialog[open]').count()) await p.locator('dialog[open] .btn.fill').click();
ok((await txt(p)).includes('번개님은 오는 날이 없어졌어요'), 'removing a date tells which temp has no dates left');
ok(store.violations.length === 0, 'writes match rules', store.violations);
ok(p.errs.length === 0 && mp.errs.length === 0, 'no errors (temps)', [p.errs, mp.errs]);

/* ===== 두 기기 충돌 (v2) ===== */
{
  const s2 = makeStore(); const a = await device(browser, s2, { w: 390, h: 844, user: U }); const ap = a.page;
  await ap.goto(base); await ap.waitForSelector('h1');
  await ap.evaluate(r => window.__rota.setRoot(r), R2([mkTeam('t1', '운영팀', [{ id: 'r1', name: '접수', need: 1 }], [['a', '가나', ['r1']]]), mkTeam('t2', '공연팀', [{ id: 'r9', name: '진행', need: 1 }], [['b', '다라', ['r9']], ['c', '마바', ['r9']]])]));
  await ap.locator('nav button', { hasText: '설정' }).click(); await setTeamName(ap, '운영팀A');
  await until(() => s2.get('leaders/u1') && JSON.parse(s2.get('leaders/u1').json).v === 2, 6000); await sleep(1800);
  const b = await device(browser, s2, { w: 390, h: 844, user: U }); const bp = b.page; await bp.goto(base); await bp.waitForSelector('h1'); await until(async () => (await root(bp)).teams.length === 2);
  await bp.locator('nav button', { hasText: '설정' }).click(); await setTeamName(bp, '운영팀B'); await until(() => JSON.parse(s2.get('leaders/u1').json).teams[0].team === '운영팀B', 6000);
  await setTeamName(ap, '운영팀C');
  ok(await until(async () => (await ap.locator('dialog[open]').count()) === 1, 8000), 'v2 two-device conflict opens the choice dialog');
  const dt = await ap.locator('dialog[open]').innerText();
  ok(dt.includes('운영팀C · 팀원 1명') && dt.includes('공연팀 · 팀원 2명') && dt.includes('운영팀B · 팀원 1명'), 'dialog summarises team names and member counts of both sides', dt);
  await ap.screenshot({ path: SHOT + 'conflict-v2.png' });
  ok(JSON.parse(s2.get('leaders/u1').json).teams[0].team === '운영팀B', 'cloud not overwritten before choosing');
  // 예전 모양과 v2를 같이 요약
  s2.putLeader('u1', { ...base0(), team: '옛팀', roles: [], members: [{ id: 'z', name: 'z', roleIds: [] }] }, 99);
  await ap.locator('#teamName').fill('운영팀D').catch(() => {});
  if (await ap.locator('[data-fk=choice-local]').count()) { await ap.locator('[data-fk=choice-local]').click(); await ap.locator('[data-fk=choice-ok]').click(); }
  ok(ap.errs.length === 0, 'no errors (conflict)', ap.errs);
}

/* ===== 360px, 긴 이름, 20명 넘는 팀, 글자 점검 ===== */
{
  const S = await device(browser, makeStore(), { w: 360, h: 800 }); const sp = S.page; await sp.goto(base); await sp.waitForSelector('h1');
  const longNames = Array.from({ length: 24 }, (_, i) => ['가나다라마바사아자차카타파하거너더러머버'.slice(0, 20 - (i % 3)) + (i % 3 ? '' : '')][0].slice(0, 12) + i);
  await sp.evaluate(r => window.__rota.setRoot(r), R2([mkTeam('t1', '아주아주긴이름의운영팀입니다', [{ id: 'r1', name: '접수과영상송출', need: 1 }, { id: 'r2', name: '안내', need: 2 }], longNames.map((n, i) => ['m' + i, n, ['r1', 'r2']])), mkTeam('t2', '공연팀', [{ id: 'r9', name: '진행', need: 1 }], [['x1', '김서연', ['r9']]])]));
  const audit = async name => {
    const o = await sp.evaluate(() => {
      const small = [], tiny = [];
      document.querySelectorAll('button, input, select, textarea').forEach(e => { const b = e.getBoundingClientRect(); if (b.width && b.height < (e.matches('.badge') ? 35.5 : e.matches('.btn.sm,.slot') ? 39.5 : 43.5) && !e.closest('dialog:not([open])') && getComputedStyle(e).visibility !== 'hidden') small.push((e.getAttribute('aria-label') || e.textContent || e.id).trim().slice(0, 12) + ':' + Math.round(b.height)); });
      document.querySelectorAll('body *').forEach(e => { if (e.children.length || !e.textContent.trim() || e.closest('dialog:not([open])')) return; const f = parseFloat(getComputedStyle(e).fontSize); if (f < 12.99 && getComputedStyle(e).display !== 'none') tiny.push(e.textContent.trim().slice(0, 10) + ':' + f); });
      return { over: document.documentElement.scrollWidth > document.documentElement.clientWidth, small: small.slice(0, 5), tiny: tiny.slice(0, 5) };
    });
    ok(!o.over && !o.small.length && !o.tiny.length, 'layout @360: ' + name, JSON.stringify(o)); await bad(sp, name);
  };
  for (const t of ['배정표', '일정 취합', '팀 관리', '설정']) { await tab(sp, t); await audit(t + ' (tab bar has 4 tabs)'); }
  await openDay(sp); await audit('day sheet');
  await closeSheet(sp); await tab(sp, '일정 취합');
  for (const k of ['gather', 'hand']) { await openSheet(sp, k); await audit(k + ' sheet'); }
  await closeSheet(sp);
  await plist(sp); await audit('team cards, long names'); await sp.locator('button[data-fk="tcard:t1"]').click(); await audit('team detail, 24 members');
  ok((await sp.locator('#msearch').count()) === 1, 'search box appears above 15 members'); await sp.fill('#msearch', '23'); ok((await sp.locator('.mrow').count()) < 24, 'search filters the list');
  await sp.fill('#msearch', '');
  await sp.locator('nav button', { hasText: '배정표' }).click(); await sp.locator('button[data-fk=tsw]').first().click(); await audit('team menu open');
  ok(true, 'done'); await sp.keyboard.press('Escape');
  ok(sp.errs.length === 0, 'no errors (360)', sp.errs);
}

/* ===== 스크린샷 (390x844, 밝게/어둡게) ===== */
for (const scheme of ['light', 'dark']) {
  const sf = scheme === 'dark' ? '-dark' : '';
  const D = await device(browser, makeStore(), { w: 390, h: 844, colorScheme: scheme }); const sp = D.page; await sp.goto(base); await sp.waitForSelector('h1');
  await sp.evaluate(() => { const t = window.__rota.getRoot().teams[0]; t.temps.push({ id: 'tmp_s1', name: '박하늘', month: '2027-01', dates: ['2027-01-10'], roleIds: ['r2'] }); Object.keys(t.plan).forEach(d => delete t.plan[d]); Object.assign(t.plan, window.__rota.autoAssign(t, '2027-01')); });
  await tab(sp, '배정표'); await bad(sp, 'plan ' + scheme); await sp.screenshot({ path: SHOT + 's1-plan-switcher' + sf + '.png' });
  await sp.locator('button[data-fk=tsw]').first().click(); await sp.screenshot({ path: SHOT + 's2-team-menu' + sf + '.png' }); await sp.keyboard.press('Escape');
  await plist(sp); await bad(sp, 'people list ' + scheme); await sp.screenshot({ path: SHOT + 's3-people-list' + sf + '.png' });
  await sp.locator('button[data-fk="tcard:t_media"]').click(); await bad(sp, 'team detail ' + scheme); await sp.screenshot({ path: SHOT + 's4-team-detail' + sf + '.png' });
  await sp.evaluate(() => window.scrollTo(0, document.body.scrollHeight - 1400)); await sp.screenshot({ path: SHOT + 's5-temps' + sf + '.png' });
  await tab(sp, '설정'); await bad(sp, 'settings ' + scheme); await sp.screenshot({ path: SHOT + 's6-settings' + sf + '.png' });
  await tab(sp, '일정 취합'); await bad(sp, 'off ' + scheme);
  await openDay(sp); await bad(sp, 'day sheet ' + scheme); await sp.locator('button.slot').first().click(); await bad(sp, 'slot dialog ' + scheme); await sp.screenshot({ path: SHOT + 's7-slot-dialog' + sf + '.png' });
  ok(sp.errs.length === 0, 'no errors (shots ' + scheme + ')', sp.errs);
}
await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
