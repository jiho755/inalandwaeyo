import { createTeam, addRole, closeDlg, setTeamName, syncStatus, chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(40); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' };
const gs = p => p.evaluate(() => window.__rota.getState());
const root = p => p.evaluate(() => JSON.parse(window.__rota.serRoot()));
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const main = p => p.locator('main').innerText();
const dlgText = p => p.locator('dialog[open]').innerText();
const stubClip = p => p.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });
async function dev(opts = {}) {
  const store = opts.store || makeStore(); const d = await device(browser, store, opts); const p = d.page;
  await p.goto(base); await p.waitForSelector('.sample'); await stubClip(p); return { store, p };
}
const NAMES = ['김서연', '이도윤', '박지우', '최민준'];

/* ===== 1. 이름표: 탭 이름, 4개 탭이 한 줄, 더하기 → 추가 ===== */
for (const w of [320, 360]) {
  const { p } = await dev({ w });
  const tabs = await p.evaluate(() => [...document.querySelectorAll('nav.tabs .tab')].map(b => { const s = b.querySelector('span'), r = s.getBoundingClientRect(), br = b.getBoundingClientRect(); return { t: s.textContent, h: r.height, fits: s.scrollWidth <= br.width, right: br.right }; }));
  ok(tabs.map(x => x.t).join('|') === '배정표|못 하는 날|팀 관리|설정', 'tab labels at ' + w, tabs.map(x => x.t));
  ok(tabs.every(x => x.h < 20 && x.fits && x.right <= w), 'four tab labels fit on one line at ' + w, tabs);
}
{
  const { p } = await dev(); let all = '';
  for (const t of ['배정표', '못 하는 날', '팀 관리', '설정']) { await tab(p, t); all += await main(p) + '\n'; }
  await tab(p, '배정표');
  ok(all.includes('날짜 추가') && !all.includes('날짜 더하기') && !/더하기/.test(all) && !/팀원 탭|팀원 목록/.test(all), 'labels: 날짜 추가, no 더하기, no 팀원 탭');
  ok((await p.locator('button[data-fk=adddate]').innerText()) === '추가', 'date add button reads 추가');
  await tab(p, '팀 관리'); await p.locator('button[data-fk="tcard:t_media"]').click();
  ok((await p.locator('button[data-fk=addmember]').innerText()) === '추가' && (await p.locator('button[data-fk=bulkopen]').innerText()) === '여러 명 한꺼번에', '팀 관리: 추가 button and 여러 명 한꺼번에');
  await p.locator('button[data-fk=bulkopen]').click();
  ok((await p.locator('dialog[open] button[data-fk=addbulk]').innerText()) === '추가', 'bulk dialog button reads 추가'); await closeDlg(p);
  ok((await p.locator('h1').first().innerText()) !== '' && (await p.locator('button[data-fk=pback]').innerText()) === '← 팀 목록', 'back link reads ← 팀 목록');
}

/* ===== 2. 설정: 계정만 ===== */
{
  const { p } = await dev(); await tab(p, '설정'); const t = await main(p);
  ok(t.includes('계정') && !t.includes('역할') && !t.includes('팀 이름') && !t.includes('평소 필요한 사람') && (await p.locator('#newRole, #teamName, .tsw, [data-fk=tsw]').count()) === 0, '설정: only 계정, no roles, no team name, no team selector');
}

/* ===== 3. 팀 추가 화면 ===== */
{
  const { p } = await dev();
  await tab(p, '팀 관리'); await p.locator('button[data-fk=teamadd]').click();
  ok((await p.locator('#ntName').count()) === 1 && (await p.locator('dialog[open]').count()) === 0 && (await p.locator('button[data-fk=ntback]').innerText()) === '← 팀 목록', 'teamadd is a screen (no dialog) with a back link');
  ok((await p.locator('#copyRoles, select').count()) === 0, 'no copy-roles select');
  let t = await main(p);
  ok(t.includes('팀 이름') && t.includes('역할') && t.includes('팀원') && t.includes('역할이 없으면 배정표를 짤 수 없어요') && (await p.locator('button[data-fk=ntcreate]').innerText()) === '팀 만들기', 'screen has 팀 이름, 역할 (with hint), 팀원 and 팀 만들기');
  ok((await p.locator('main').innerText()).indexOf('평소 필요한 사람') < 0, 'no 평소 필요한 사람 on the new-team screen');
  await p.locator('button[data-fk=ntcreate]').click();
  ok((await main(p)).includes('팀 이름을 먼저 적어 주세요') && (await root(p)).teams.length === 2, 'name is required');
  await p.locator('#ntName').fill('운영팀'); await p.locator('button[data-fk=ntcreate]').click();
  ok((await main(p)).includes('같은 이름의 팀이 있어요') && (await root(p)).teams.length === 2, 'name must be unique');
  await p.locator('#ntName').fill('신규팀');
  const before = await p.evaluate(() => localStorage.getItem('rota.v1')), h0 = await p.evaluate(() => window.__rota.hist());
  for (const r of ['진행', '건반', '찬양']) { await p.locator('#ntRole').fill(r); await p.locator('#ntRole').press('Enter'); }
  await p.locator('input[data-fk="' + (await p.locator('input[aria-label="역할 이름"]').nth(0).getAttribute('data-fk')) + '"]').fill('사회'); await p.locator('input[aria-label="역할 이름"]').nth(0).blur();
  await p.locator('button[aria-label="찬양 역할 지우기"]').click();
  await p.locator('#ntMember').fill('김서연'); await p.locator('#ntMember').press('Enter');
  await p.locator('#ntMember').fill('김서연'); await p.locator('#ntMember').press('Enter');
  ok((await main(p)).includes('이미 있는 이름 1명은 건너뛰었어요'), 'duplicate draft member skipped');
  await p.locator('button[data-fk=ntbulk]').click(); await p.locator('#bulk').fill('김지우, 최지호'); await p.locator('dialog[open] button[data-fk=addbulk]').click();
  ok((await p.locator('.rolechips .chip').count()) === 3 && (await p.locator('input[aria-label="역할 이름"]').count()) === 2, 'draft shows 2 roles (renamed/deleted) and 3 member chips');
  ok((await p.evaluate(() => localStorage.getItem('rota.v1'))) === before && (await root(p)).teams.length === 2 && (await p.evaluate(() => window.__rota.hist())) === h0, 'nothing saved before 팀 만들기');
  // leaving with content asks once
  await tab(p, '배정표');
  ok((await dlgText(p)).includes('만들던 팀을 버릴까요?'), 'leaving by tab asks to discard');
  await p.locator('dialog[open] button[data-fk=nt-keep]').click();
  ok((await p.locator('#ntName').inputValue()) === '신규팀' && (await p.locator('.rolechips .chip').count()) === 3, 'keep writing keeps the draft');
  await p.locator('button[data-fk=ntback]').click(); ok((await dlgText(p)).includes('만들던 팀을 버릴까요?'), 'back link asks too'); await p.locator('dialog[open] button[data-fk=nt-keep]').click();
  // create
  await p.locator('button[data-fk=ntcreate]').click();
  const r1 = await root(p), nt = r1.teams.find(x => x.team === '신규팀');
  ok(r1.teams.length === 3 && nt && nt.roles.map(x => x.name).join() === '사회,건반' && nt.roles.every(x => x.need === 1) && nt.members.map(m => m.name).join() === '김서연,김지우,최지호', 'team created with roles (need 1) and members', nt);
  ok((await p.locator('#teamName').inputValue()) === '신규팀' && (await p.evaluate(() => window.__rota.hist())) === h0 + 1, 'lands on the new team screen; one undo step');
  ok(!!nt.members[0].personId && r1.people.filter(x => x.name === '김서연').length === 1, 'new team gets a person for each member');
  await tab(p, '배정표'); await p.locator('button[data-fk=undo]').click();
  ok((await root(p)).teams.length === 2, 'one undo removes the whole new team');
  // clean screen: no prompt
  await tab(p, '팀 관리'); await p.locator('button[data-fk=pback]').count().then(async c => { if (c) await p.locator('button[data-fk=pback]').click(); });
  await p.locator('button[data-fk=teamadd]').click(); await tab(p, '배정표');
  ok((await p.locator('dialog[open]').count()) === 0 && (await p.locator('h1').first().innerText()) !== '', 'empty draft leaves without asking');
  ok(p.errs.length === 0, 'no errors', p.errs);
}
{ // 새로 시작 -> same screen, replaces samples only on 팀 만들기, undo brings samples back
  const { p } = await dev();
  await p.locator('main button', { hasText: '새로 시작' }).first().click(); await p.locator('dialog[open] button', { hasText: '새로 시작' }).click();
  ok((await p.locator('#ntName').count()) === 1 && (await root(p)).teams.every(t => t.sample), '새로 시작 opens 팀 추가; samples still there');
  await p.locator('button[data-fk=ntback]').click(); ok((await p.locator('#ntName').count()) === 0 && (await root(p)).teams.length === 2, 'back without typing: nothing changed');
  await createTeam(p, { name: '우리팀', roles: ['접수'], members: ['가나'] });
  const r = await root(p); ok(r.teams.length === 1 && r.teams[0].team === '우리팀' && !r.teams[0].sample && r.people.length === 1, 'samples replaced by the new team');
  await tab(p, '배정표'); await p.locator('button[data-fk=undo]').click();
  ok((await root(p)).teams.length === 2, 'undo returns the sample teams');
}
{ // same name in another team -> same person
  const { p } = await dev();
  await createTeam(p, { name: '운영', roles: ['접수'], members: ['김지우'], reset: true });
  await createTeam(p, { name: '찬양', roles: ['건반'], members: ['김지우', '박새사람'], reset: false });
  const r = await root(p); const a = r.teams[0].members[0].personId, b = r.teams[1].members.find(m => m.name === '김지우').personId;
  ok(a && a === b && r.people.length === 2 && (await main(p)).includes('김지우 님은 다른 팀과 같은 사람으로 이어 두었어요'), 'same name in another team links to the same person (with a note)');
}

/* ===== 4. 팀 화면의 역할 ===== */
{
  const { p } = await dev();
  await createTeam(p, { name: '미디어', roles: ['자막', '카메라'], members: NAMES });
  const order = await p.evaluate(() => [...document.querySelectorAll('main h2, main label.fld')].map(e => e.textContent));
  ok(order.indexOf('팀 이름') >= 0 && order.indexOf('팀 이름') < order.indexOf('역할') && order.indexOf('역할') < order.indexOf('정식 팀원'), '역할 section sits between 팀 이름 and 정식 팀원', order);
  ok((await main(p)).indexOf('평소 필요한 사람') < 0 && (await p.locator('.step').count()) === 0, 'no 평소 필요한 사람 stepper');
  const st = await gs(p); const cam = st.roles.find(r => r.name === '카메라');
  await p.locator('#newRole').fill('음향'); await p.locator('#newRole').press('Enter');
  const s2 = await gs(p); const snd = s2.roles.find(r => r.name === '음향');
  ok(snd && snd.need === 1 && s2.members.every(m => !m.roleIds.includes(snd.id)), 'new role: need 1, existing members do not get it automatically');
  await p.locator('button[data-fk="role:' + cam.id + '"]').click();
  await p.locator('#roleName').fill('촬영'); await p.locator('dialog[open] button[data-fk=rname-ok]').click();
  ok((await gs(p)).roles.some(r => r.name === '촬영') && !(await gs(p)).roles.some(r => r.name === '카메라'), 'tap a chip to rename');
  await p.locator('button[data-fk="role:' + cam.id + '"]').click(); await p.locator('dialog[open] button[data-fk="rdel:' + cam.id + '"]').click();
  ok((await dlgText(p)).includes('역할을 지울까요?'), 'delete asks for confirmation');
  await p.locator('dialog[open] button', { hasText: /^지우기$/ }).click();
  ok(!JSON.stringify(await gs(p)).includes(cam.id), 'delete cleans references');
  await tab(p, '설정'); ok((await p.locator('#newRole').count()) === 0, '설정 has no role section');
}

/* ===== 5. 모든 날에 적용 ===== */
{
  const { p } = await dev();
  await createTeam(p, { name: '주간', roles: ['자막', '카메라'], members: NAMES });
  // 지난달(2026-12) 배정 하나와 이번 달 날짜별 값
  await p.evaluate(() => { const R = window.__rota, s = R.getState(); s.month = '2026-12'; s.plan['2026-12-20'] = { [s.roles[0].id]: [{ m: s.members[0].id, lock: false }] }; s.needBy['2027-01-10'] = { [s.roles[0].id]: 5 }; s.month = '2027-01'; R.setRoot(R.getRoot()); });
  await tab(p, '배정표');
  const dates = await p.evaluate(() => window.__rota.monthDates(window.__rota.getState(), '2027-01'));
  await p.locator('button[aria-label="1월 3일 인원 조정"]').click();
  for (let i = 0; i < 2; i++) await p.locator('dialog button[aria-label="자막 늘리기"]').click();
  await p.locator('dialog button[aria-label="카메라 늘리기"]').click();
  ok((await dlgText(p)).includes('이날 5명'), 'dialog shows 3+2');
  const h0 = await p.evaluate(() => window.__rota.hist());
  await p.locator('dialog button[data-fk=needall]').click();
  const c = await dlgText(p);
  ok(c.includes('자막 3명') && c.includes('카메라 2명') && c.includes('지난달 배정표는 그대로예요') && c.includes('따로 정한 인원은 지워져요'), 'short confirm says what changes', c);
  await p.locator('dialog[open] button', { hasText: '적용하기' }).click();
  const s = await gs(p);
  ok(s.roles[0].need === 3 && s.roles[1].need === 2, 'role.need updated', s.roles.map(r => r.need));
  ok(!Object.keys(s.needBy).some(d => d >= '2027-01-01'), 'overrides from the shown month on are cleared', s.needBy);
  ok(await p.evaluate(() => { const R = window.__rota, st = R.getState(); return R.getSlots(st, '2026-12-20', st.roles[0]).length === 1 && R.getSlots(st, '2026-12-20', st.roles[1]).length === 1 && R.getSlots(st, '2027-01-10', st.roles[0]).length === 3; }), 'earlier months keep their numbers (pinned), later months use the new default');
  ok((await p.evaluate(() => window.__rota.hist())) === h0 + 1, 'one undo step');
  await p.locator('button[data-fk=undo]').click();
  const s3 = await gs(p); ok(s3.roles[0].need === 1 && s3.needBy['2027-01-10'] && s3.needBy['2027-01-10'][s3.roles[0].id] === 5, 'undo restores need and the overrides');
  // 평소대로 stays
  await p.locator('button[aria-label="1월 10일 인원 조정"]').click(); ok((await p.locator('dialog[open] button[data-fk=needreset]').count()) === 1, '평소대로 still there');
}

/* ===== 6. 링크 창과 링크 줄 (못 하는 날) ===== */
{
  const { p, store } = await dev({ user: U });
  await createTeam(p, { name: '링크팀', roles: ['자막'], members: NAMES }); await tab(p, '못 하는 날');
  await p.locator('button[data-fk=mklink]').click();
  ok(await until(async () => (await dlgText(p).catch(() => '')).includes('링크를 만들었어요')), 'dialog right after 링크 만들기');
  const dt = await dlgText(p); const pid = (await gs(p)).polls['2027-01'].id;
  ok(dt.includes('1월에 안 되는 날을 알려 주세요') && dt.includes('/r/#' + pid), 'dialog shows the share text with the link', dt);
  await p.locator('dialog[open] button[data-fk=sharecopy]').click();
  ok(await until(async () => !!(await p.evaluate(() => window.__copied))), 'dialog copy works');
  const c1 = await p.evaluate(() => window.__copied); await p.evaluate(() => { window.__copied = null; });
  const row = p.locator('button[data-fk=linkrow]');
  ok((await row.getAttribute('aria-label')) === '링크와 문구 복사' && (await row.innerText()).includes('/r/#' + pid) && (await p.locator('input[readonly]').count()) === 0, 'link row: one button with the link and aria-label 링크와 문구 복사');
  await row.click();
  ok(await until(async () => !!(await p.evaluate(() => window.__copied))) && (await p.evaluate(() => window.__copied)) === c1 && (await main(p)).includes('링크와 문구를 복사했어요'), 'link row copies the same text and gives the note');
  const t = await main(p);
  ok(!(await p.locator('main button', { hasText: '마감 없애기' }).count()) && (await p.locator('main button', { hasText: /^링크와 문구 복사$/ }).count()) === 0 && (await p.locator('button[data-fk=dellink]').count()) === 1, 'no 마감 없애기 / 링크와 문구 복사 button; 링크 지우기 kept');
  ok((await p.locator('button[data-fk=nudge]').count()) === 1 && (await p.locator('button[data-fk=nudge]').innerText()).includes('안 한 사람에게 보낼 문구 복사'), 'nudge button stays');
  ok(!/\d+분 전|방금 답했어요|모두 보기/.test(t) && /4명 중 0명 답했어요/.test(t) && t.includes('아직 안 한 사람'), 'no answer list; count and unanswered stay');
  // emptying the date clears the deadline
  await p.locator('#deadline').fill('2026-12-25'); await p.locator('#deadline').blur(); ok((await gs(p)).deadline['2027-01'] === '2026-12-25T21:00', 'deadline set');
  await p.locator('#deadline').fill(''); await p.locator('#deadline').blur(); ok((await gs(p)).deadline['2027-01'] === undefined && (await p.locator('#deadlineTime').inputValue()) === '', 'emptying the date clears the deadline');
  // 링크 지우기 keeps its confirm
  await p.locator('button[data-fk=dellink]').click(); ok((await dlgText(p)).includes('링크를 지울까요?'), '링크 지우기 still confirms'); await closeDlg(p);
}

/* ===== 7. 배정결과 공유: 다섯 가지 상태 ===== */
{ // (1) 예시 팀
  const { p } = await dev({ user: U }); await tab(p, '배정표');
  ok((await p.locator('button[data-fk=share]').innerText()).includes('배정결과 공유') && (await p.locator('button[data-fk=share] svg').count()) === 1 && (await p.locator('button', { hasText: '카톡용으로 복사' }).count()) === 0, 'share button: label and icon');
  await p.locator('button[data-fk=share]').click();
  ok((await main(p)).includes('예시 팀에서는 링크를 만들 수 없어요') && (await p.locator('dialog[open]').count()) === 0, 'sample team: plain message');
}
{ // (2) 로그인 필요 -> 로그인 후 이어서
  const store = makeStore(); const { p } = await dev({ store });
  await createTeam(p, { name: '공유팀', roles: ['자막'], members: NAMES }); await tab(p, '배정표'); await p.locator('button[data-fk=auto]').click();
  await p.locator('button[data-fk=share]').click();
  ok((await dlgText(p)).includes('로그인이 필요해요') && store.calls === 0, 'not signed in: existing login prompt');
  await p.evaluate(() => { window.__nextSignIn = { uid: 'u1', email: 'leader@example.com' }; });
  await p.locator('dialog[open] button[data-fk=login-go]').click();
  ok(await until(async () => (await dlgText(p).catch(() => '')).includes('배정을 올렸어요'), 12000), 'after login the share continues (confirmation or result dialog)', await dlgText(p).catch(() => ''));
  const pid = (await gs(p)).polls['2027-01'] && (await gs(p)).polls['2027-01'].id;
  ok(pid && store.get('polls/' + pid).status === 'confirmed' && Object.keys(store.get('polls/' + pid).assignments).length >= 1 && store.violations.length === 0, 'poll created directly as confirmed with assignments', store.violations);
}
{ // (3) 링크 없음, (4) 열린 링크, (5) 올린 뒤 같음 / 바뀜, 실패
  const store = makeStore(); const { p } = await dev({ store, user: U });
  await createTeam(p, { name: '상태팀', roles: ['자막'], members: NAMES }); await tab(p, '배정표');
  // no link, empty plan -> vacancy confirm first
  await p.locator('button[data-fk=share]').click();
  ok((await dlgText(p)).includes('그래도 올릴까요?') && (await gs(p)).polls['2027-01'] === undefined, 'no link + vacancies: existing confirm first, nothing created yet');
  await closeDlg(p);
  await p.locator('button[data-fk=auto]').click();
  // failure: backend refuses
  store.failNext = 'permission-denied'; await p.locator('button[data-fk=share]').click();
  ok(await until(async () => (await main(p)).includes('배정을 올리지 못했어요')) && (await gs(p)).polls['2027-01'] === undefined && !(await gs(p)).published['2027-01'], 'failure: message, no half-created link or publish');
  ok((await p.locator('dialog[open]').count()) === 0, 'no result dialog on failure');
  // success
  await p.locator('button[data-fk=share]').click();
  ok(await until(async () => (await dlgText(p).catch(() => '')).includes('배정을 올렸어요')), 'no link: created as confirmed, result dialog');
  const pid = (await gs(p)).polls['2027-01'].id; const text = await p.locator('dialog[open] .pre').innerText();
  ok(text === `[상태팀] 1월 배정이 나왔어요. 링크에서 내 날짜를 확인하고 달력에 넣어 주세요.\n${await p.evaluate(p2 => window.__rota.pollLink(p2), pid)}` && store.get('polls/' + pid).status === 'confirmed', 'result text', text);
  await closeDlg(p);
  // published + unchanged -> dialog again, text copied
  await p.evaluate(() => { window.__copied = null; });
  await p.locator('button[data-fk=share]').click();
  ok((await dlgText(p)).includes('배정을 올렸어요') && (await p.locator('dialog[open] .pre').innerText()) === text, 'published and unchanged: same dialog');
  ok(await until(async () => (await p.evaluate(() => window.__copied)) === text), 'the text is copied');
  await closeDlg(p);
  ok((await main(p)).includes('올린 배정과 같아요') && (await p.locator('button[data-fk=republish]').count()) === 0, 'published card: 배정을 올렸어요, unchanged');
  // changed -> confirmation path, changed-people text
  await p.locator('button.slot').first().click(); await p.locator('dialog[open] .cand[aria-pressed=false]').first().click();
  ok((await main(p)).includes('올린 배정과 달라요') && (await p.locator('button[data-fk=republish]').count()) === 1, 'changed: card shows changed people and 바뀐 배정 다시 올리기');
  await p.locator('button[data-fk=share]').click();
  ok(await until(async () => { const d = await dlgText(p).catch(() => ''); return d.includes('그래도 올릴까요?') || d.includes('배정을 올렸어요'); }), 'changed: goes through the publish confirm / dialog');
  if ((await dlgText(p)).includes('그래도 올릴까요?')) await p.locator('dialog[open] button', { hasText: /^올리기$/ }).click();
  ok(await until(async () => (await dlgText(p).catch(() => '')).includes('배정을 올렸어요')) && (await p.locator('dialog[open] .pre').innerText()).includes('배정이 바뀌었어요') && (await p.locator('dialog[open] .pre').innerText()).includes('바뀐 사람:'), 'changed: dialog text says 바뀌었어요 + 바뀐 사람');
  await closeDlg(p);
  // not yet published but link open: reopen -> share goes through publish again
  await p.locator('button[data-fk=reopen]').click(); await p.locator('dialog[open] button', { hasText: '다시 받기' }).click();
  ok(await until(async () => (await gs(p)).polls['2027-01'].status === 'open'), 'reopened');
  ok((await p.locator('section.card h3', { hasText: '링크로 팀원에게 알리기' }).count()) === 0 && (await p.locator('button[data-fk=publish]').count()) === 0, 'not published: no 링크로 팀원에게 알리기 card');
  await p.locator('button[data-fk=share]').click();
  ok(await until(async () => { const d = await dlgText(p).catch(() => ''); return d.includes('배정을 올렸어요') || d.includes('그래도'); }), 'open link, not published: publish flow');
  if ((await dlgText(p)).includes('그래도 올릴까요?')) await p.locator('dialog[open] button', { hasText: /^올리기$/ }).click();
  ok(await until(async () => (await gs(p)).polls['2027-01'].status === 'confirmed' && (await dlgText(p).catch(() => '')).includes('배정을 올렸어요')), 'republished after reopen');
  ok(p.errs.length === 0, 'no errors', p.errs);
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
