// 실제 기기 의견 1차: 임시 멤버, 복사/토스트, 다시 받기 없음, 달력, 칸 아래 오류, 포커스, 역할 기본값 등
import { createTeam, addRole, closeDlg, chromium, startServer, makeStore, device, ok, summary, answerOne, openDay, closeSheet, sheetOpen } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(40); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const SHOT = '/home/claude/rota/shots9/';
const U = { uid: 'u1', email: 'leader@example.com' };
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const gs = p => p.evaluate(() => window.__rota.getState());
const main = p => p.locator('main').innerText();
const dlgText = p => p.locator('dialog[open]').innerText();
const stubClip = p => p.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });
async function dev(opts = {}) {
  const store = opts.store || makeStore(); const d = await device(browser, store, opts); const p = d.page;
  await p.goto(base); await p.waitForSelector('.sample'); await stubClip(p); return { store, p };
}
const openTeam = async p => { await tab(p, '팀 관리'); if (!(await p.locator('button[data-fk=pback]').count())) await p.locator('button[data-fk^="tcard:"]').first().click(); };
const NAMES = ['김서연', '이도윤', '박지우', '최민준'];
const sel = d => 'button[data-fk="cal:' + d + '"]';
const sheetText = p => p.locator('#sheet').innerText();
const sheetNote = p => p.locator('#sheet .note.pn').innerText();
async function doShare(p) {
  await answerOne(p); await p.locator('button[data-fk=share]').click();
  await p.waitForSelector('dialog[open]');
  if ((await dlgText(p)).includes('그래도 공유할까요?')) { await p.locator('dialog[open] button', { hasText: /^공유하기$/ }).click(); await p.waitForSelector('dialog[open]:has-text("팀원이 링크에서 내 날짜를 볼 수 있어요")'); }
}
const toastText = p => p.evaluate(() => { const t = document.getElementById('toast'); return t.classList.contains('on') ? t.textContent : ''; });
const below = async (p, inputSel, errSel) => p.evaluate(([a, b]) => { const i = document.querySelector(a).getBoundingClientRect(), e = document.querySelector(b); const r = e.getBoundingClientRect(); return !!e.textContent && r.top >= i.bottom - 1 && r.top - i.bottom < 40; }, [inputSel, errSel]);

/* ===== 1. 회귀: 배정 공유 뒤 팀 관리에서 임시 멤버를 넣으면 배정표 후보에 떠요 ===== */
{
  const { p, store } = await dev({ user: U });
  await createTeam(p, { name: '회귀팀', roles: ['접수'], members: NAMES }); await tab(p, '배정표');
  await p.evaluate(() => window.__rota.fillMonth()); await doShare(p);
  const pid = (await gs(p)).polls['2027-01'].id; await p.locator('dialog[open] button', { hasText: '닫기' }).click();
  ok(store.get('polls/' + pid).status === 'confirmed', 'month shared (confirmed)');
  await openTeam(p);
  await p.locator('button[data-fk=tmpadd]').click(); await p.fill('#tmpName', '번개');
  await p.locator('dialog[open] button[data-fk="td:2027-01-10"]').click();
  await p.locator('dialog[open] button[data-fk=tmp-ok]').click();
  ok((await gs(p)).temps.some(t => t.name === '번개' && t.dates.join() === '2027-01-10'), 'temp registered for 1/10 with the single role');
  await openDay(p, '2027-01-10');
  await p.locator('button.slot[data-fk^="slot:2027-01-10:"]').first().click();
  const cand = p.locator('dialog[open] button[data-fk^="cand:tmp_"]');
  ok((await cand.count()) === 1 && (await cand.innerText()).includes('번개') && (await cand.innerText()).includes('임시'), 'slot dialog lists the temp (tag 임시) on their day');
  await cand.click();
  const s1 = await gs(p); const tid = s1.temps[0].id;
  const rid = s1.roles[0].id;
  ok(s1.plan['2027-01-10'][rid] && s1.plan['2027-01-10'][rid][0].m === tid && s1.plan['2027-01-10'][rid][0].lock, 'temp placed and locked');
  ok((await p.locator('button.slot', { hasText: '번개' }).count()) === 1 && (await main(p)).includes('공유한 배정과 달라요'), 'slot shows the temp; plan differs from shared');
  await closeSheet(p); await p.locator('button[data-fk=republish]').click();
  if ((await dlgText(p)).includes('그래도 공유할까요?')) await p.locator('dialog[open] button', { hasText: /^공유하기$/ }).click();
  ok(await until(() => Object.values(store.get('polls/' + pid).members).includes('번개') && Object.values(store.get('polls/' + pid).assignments).flat().some(a => a.name === '번개')), 're-shared poll carries the temp');
  await closeDlg(p);
  // 다른 날: 후보에 없음
  await openDay(p, '2027-01-03'); await p.locator('button.slot[data-fk^="slot:2027-01-03:"]').first().click();
  ok((await p.locator('dialog[open] button[data-fk^="cand:tmp_"]').count()) === 0, 'temp not offered on days they do not come'); await closeDlg(p);
  ok(p.errs.length === 0, 'no errors (1)', p.errs);
}

/* ===== 2. 복사와 토스트 ===== */
{
  const { p, store } = await dev({ user: U });
  await createTeam(p, { name: '토스트팀', roles: ['접수'], members: NAMES }); await tab(p, '배정표');
  ok(await until(async () => (await p.evaluate(() => window.__rota.sync.status)) === 'saved'), 'saved status');
  await sleep(1900);
  ok((await toastText(p)) === '', 'no toast for creating or autosave');
  await p.evaluate(() => window.__rota.fillMonth()); await sleep(2200);
  ok((await toastText(p)) === '' && (await p.locator('#toast').innerText()) === '', 'no toast after an edit and its autosave (2.2 s)');
  await answerOne(p); await p.locator('button[data-fk=share]').click();
  if ((await dlgText(p)).includes('그래도')) await p.locator('dialog[open] button', { hasText: /^공유하기$/ }).click();
  ok(await until(async () => (await dlgText(p).catch(() => '')).includes('팀원이 링크에서 내 날짜를 볼 수 있어요')), 'share dialog opens');
  ok((await toastText(p)) === '', 'no toast after sharing (the share popup says it)');
  await p.locator('dialog[open] button', { hasText: '닫기' }).click();
  await stubClip(p);
  await answerOne(p); await p.locator('button[data-fk=share]').click();
  await p.waitForSelector('dialog[open]');
  ok((await p.evaluate(() => window.__copied)) === null && (await toastText(p)) === '', 'clicking 배정결과 공유 copies nothing and shows no toast');
  await p.locator('dialog[open] button[data-fk=sharecopy]').click();
  ok(await until(async () => !!(await p.evaluate(() => window.__copied))) && (await toastText(p)) === '복사했어요', 'copy happens on 문구 복사, with the toast');
  await sleep(300); const t0 = Date.now();
  ok(await until(async () => (await toastText(p)) === '', 2500) && Date.now() - t0 > 700, 'copy toast stays about 1.5 s');
  await openTeam(p);
  await p.fill('#newMember', '새사람'); await p.locator('#newMember').press('Enter'); await sleep(2000);
  ok((await toastText(p)) === '', 'adding a member: no toast');
  // 팀 만들기 / 링크 만들기
  await createTeam(p, { name: '둘째팀', roles: ['안내'], members: ['가나'], reset: false });
  // createTeam waits for #newMember; the toast shows right after 팀 만들기
}
{
  const { p } = await dev();
  await p.locator('nav button', { hasText: '배정표' }).click(); await p.locator('main button', { hasText: '새로 시작' }).first().click(); await p.locator('dialog[open] button', { hasText: '새로 시작' }).click();
  await p.fill('#ntName', '토스트팀2'); await p.locator('button[data-fk=ntcreate]').click();
  ok(await until(async () => (await toastText(p)) === '팀을 만들었어요', 1500), 'toast: 팀을 만들었어요');
  await sleep(1900); ok((await toastText(p)) === '', 'team toast gone after 1.5 s');
}
{
  const { p } = await dev({ user: U });
  await createTeam(p, { name: '링크팀', roles: ['접수'], members: NAMES }); await tab(p, '일정 취합');
  ok(await until(async () => (await p.evaluate(() => window.__rota.sync.ready))), 'sync ready');
  await p.locator('button[data-fk=mklink]').click();
  ok(await until(async () => (await toastText(p)) === '링크를 만들었어요', 4000), 'toast: 링크를 만들었어요');
}

/* ===== 3·9. 다시 받기 없음, 공유 뒤 문구 ===== */
{
  const { p, store } = await dev({ user: U });
  await createTeam(p, { name: '문구팀', roles: ['접수'], members: NAMES }); await tab(p, '배정표');
  await p.evaluate(() => window.__rota.fillMonth()); await doShare(p); await p.locator('dialog[open] button', { hasText: '닫기' }).click();
  const m = await main(p);
  ok(m.includes('배정 결과를 공유했어요.') && !m.includes('올렸') && !m.includes('답 다시 받기') && (await p.locator('button[data-fk=reopen]').count()) === 0, '배정표: 배정 결과를 공유했어요., no reopen button');
  ok(m.includes('아직 확인한 사람이 없어요.') && !m.includes('공유한 배정과 달라요') && (await p.locator('button[data-fk=republish]').count()) === 0, 'unchanged: no republish button');
  await tab(p, '일정 취합'); const o = await main(p);
  ok(/배정 결과를 공유했어요\.[^]*더 이상 답을 받지 않아요\./.test(await p.locator('#askcard').innerText()) && !o.includes('다시 답을 받고 있어요') && !o.includes('올렸') && !o.includes('링크는 그대로예요'), '못 하는 날: 공유했어요. 더 이상 답을 받지 않아요.');
  ok((await p.getByRole('button', { name: '답 다시 받기' }).count()) === 0, 'no reopen anywhere');
  // 바뀌면 문구와 버튼
  await openDay(p); await p.locator('button.slot').first().click(); const c = p.locator('dialog[open] .cand[aria-pressed=false]'); await c.first().click(); await closeSheet(p); await sleep(400);
  ok(await p.evaluate(() => { const b = document.querySelector('button[data-fk=republish]'), c = b.closest('.card'), h = c.querySelector('h3'); return h.textContent === '공유한 배정과 달라요' && !c.textContent.includes('배정 결과를 공유했어요') && Math.abs(c.getBoundingClientRect().right - b.getBoundingClientRect().right) < 24 && (() => { const t = c.querySelector('p.hint').getBoundingClientRect(), r = b.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(c.querySelector('p.hint')).lineHeight) || 20; return t.right <= r.left && Math.abs(t.top - h.getBoundingClientRect().bottom) < 2 && Math.abs((t.top + lh / 2) - (r.top + r.bottom) / 2) < 4; })(); }), 'changed: 바뀐 사람 right under the title, button centred on its first line');
  await p.locator('button[data-fk=republish]').scrollIntoViewIfNeeded(); await p.screenshot({ path: '/home/claude/rota/shots10/republish.png' });
  ok((await main(p)).includes('공유한 배정과 달라요') && (await p.locator('button[data-fk=republish]').innerText()) === '바뀐 배정 다시 공유', '변경: 공유한 배정과 달라요 + 바뀐 배정 다시 공유');
}

/* ===== 4. 날짜 추가: 달력에서 빈 날 누르기 ===== */
{
  const { p } = await dev({ w: 360 });
  await createTeam(p, { name: '달력팀', roles: ['접수'], members: NAMES }); await tab(p, '배정표');
  ok((await p.locator('input[type=date]').count()) === 0 && (await p.locator('button[data-fk=adddate]').count()) === 0, 'no native date input and no bottom add section');
  ok((await p.locator('main button.cal-d').count()) === 31, 'every day of the month is tappable');
  ok((await p.locator(sel('2027-01-14')).getAttribute('aria-label')) === '1월 14일 목요일, 모이는 날 아님', 'free day aria-label');
  await p.locator(sel('2027-01-14')).click();
  ok((await p.locator(sel('2027-01-14')).getAttribute('aria-pressed')) === 'true' && await sheetOpen(p) && !(await p.locator('#daycard').innerText()).includes('모이는 날이 아니에요') && (await p.locator('#daycard .role, #daycard .slot').count()) === 0 && (await p.locator('button[data-fk=addday]').getAttribute('aria-label')) === '1월 14일 목요일 추가' && (await p.locator('button[data-fk=addday]').innerText()) === '이 날 추가', 'free day opens the sheet with only the primary button');
  await p.screenshot({ path: SHOT.replace('shots9', 'shots10') + 'add-day.png' });
const rootBeforeAdd = await p.evaluate(() => JSON.stringify(window.__rota.getRoot()));
  await p.locator('button[data-fk=addday]').click();
  ok((await gs(p)).extra['2027-01'].join() === '2027-01-14' && (await p.locator(sel('2027-01-14')).getAttribute('aria-pressed')) === 'true' && (await p.locator('button[data-fk=addday]').count()) === 0 && (await p.locator('#shTitle').innerText()).includes('1월 14일') && await sheetOpen(p), 'add: date added, stays selected, normal detail card shown');
  ok((await sheetNote(p)).includes('1월 14일을 추가했어요') && (await p.locator('main .note.pn').innerText()) === '', 'confirmation note (in the sheet)');
  ok(await p.locator('button.slot').count() >= 1, 'people can be placed right away');
  ok((await p.locator('button[data-fk=undo]').count()) === 0, 'no undo button');
await p.evaluate(x => window.__rota.setRoot(JSON.parse(x)), rootBeforeAdd);
  ok((await p.locator('button[data-fk=addday]').count()) === 1 || (await p.locator(sel('2027-01-14')).getAttribute('aria-label')).includes('모이는 날 아님'), 'before adding, the day is a free day');
  // 지난 날도 추가 가능, 평일 칸이 아닌 서비스 요일 제거 후 다시 추가
  await openDay(p, '2027-01-03'); await p.locator('button[data-fk="rm:2027-01-03"]').click(); if (await p.locator('dialog[open]').count()) await p.locator('dialog[open] .btn.fill').click();
  ok(!(await sheetOpen(p)), 'removing a date closes the sheet');
  ok((await p.locator(sel('2027-01-03')).getAttribute('aria-label')).includes('모이는 날 아님'), 'removed weekday becomes a free day');
  await openDay(p, '2027-01-03'); await p.locator('button[data-fk=addday]').click();   // 뺀 날을 다시 눌러 열어요
  ok(!((await gs(p)).removed['2027-01'] || []).includes('2027-01-03') && ((await gs(p)).extra['2027-01'] || []).length === 0, 're-adding a removed weekday clears the removal');
  // 안내 문구 없음, 되돌리기 없음
  ok(!(await main(p)).includes('빈 날을 누르면') && (await p.locator('.tabrow button:not([data-fk=dayauto]), button[data-fk=undo]').count()) === 0 && (await p.locator('button[data-fk=auto]').count()) === 0, 'no hint under the calendar; no undo, no month-wide auto');
  // 이 날 추가 직후: 그 날 카드에 자동 채우기 버튼
  await openDay(p, '2027-01-14'); await p.locator('button[data-fk=addday]').click();
  ok((await p.locator('#sheet #daycard .tabrow button[data-fk=dayauto]').innerText()).includes('이 날 자동으로 채우기') && await p.evaluate(() => document.querySelector('#sheet .tabrow').getBoundingClientRect().top >= [...document.querySelectorAll('#sheet #daycard .role')].pop().getBoundingClientRect().bottom), 'after adding a day 이 날 자동으로 채우기 sits in the row under the roles');
  ok(await p.evaluate(() => { const r = document.querySelector('.tabrow').getBoundingClientRect(), a = document.querySelector('.tabrow [data-fk=dayauto]').getBoundingClientRect(); return Math.abs(a.right - r.right) < 1; }), '이 날 자동으로 채우기 is right-aligned');
  await p.screenshot({ path: SHOT.replace('shots9', 'shots10') + 'add-day2.png' });
  const other = await p.evaluate(() => JSON.stringify(window.__rota.getState().plan['2027-01-03'] || {}));
  const rootBeforeFill = await p.evaluate(() => JSON.stringify(window.__rota.getRoot()));
  await p.locator('button[data-fk=dayauto]').click();
  const g1 = await gs(p), plan14 = g1.plan['2027-01-14'] || {};
  ok(Object.values(plan14).flat().filter(x => x.m).length >= 1 && JSON.stringify(g1.plan['2027-01-03'] || {}) === other, 'fills only the selected day');
  ok((await sheetNote(p)).includes('빈자리 없이 채웠어요.') && (await p.locator('button[data-fk=dayauto]').count()) === 0, 'result note for the day; button hidden when no empty slot');

  await p.evaluate(x => window.__rota.setRoot(JSON.parse(x)), rootBeforeFill);
  {
    // 빈자리 안내는 다음 변경(팀원 넣기, 임시 멤버 넣기) 때 사라져요
    const d14 = await p.evaluate(() => { const R = window.__rota, st = R.getState(), d = '2027-01-14', r = st.roles[0]; st.needBy[d] = Object.assign(st.needBy[d] || {}, { [r.id]: st.members.length + 3 }); R.normalize(st); R.runDayAuto(d); return document.querySelector('#sheet .note.pn').innerText; });
    ok(/빈자리 \d+곳이 남았어요/.test(d14), 'day auto fill leaves vacancies and says so');
    await p.locator('button.slot', { hasText: '팀원 넣기' }).first().click(); await p.locator('dialog[open] button[data-fk=tmpslot]').click();
    await p.locator('dialog[open] input').first().fill('임시가'); await p.locator('dialog[open] button[data-fk=tmpslot-ok]').click();
    const after = await sheetText(p);
    ok(after.includes('임시가') && !/빈자리 \d+곳이 남았어요/.test(after), 'vacancy note gone after putting a temp member in', after.slice(0, 200));
  }  // 날짜 빼기: 안내 문구 없음
  await p.locator('button[data-fk="rm:2027-01-14"]').click(); if (await p.locator('dialog[open]').count()) await p.locator('dialog[open] .btn.fill').click();
  ok(!(await sheetOpen(p)) && !/뺐어요|되돌리기를 눌러/.test(await p.locator('main p.note.pn').innerText()), 'removing a date shows no note');
  await openDay(p, '2027-01-14'); await p.locator('button[data-fk=addday]').click();
  ok(((await gs(p)).extra['2027-01'] || []).includes('2027-01-14'), 're-add after removing works');
  // 키보드
  await closeSheet(p); await p.locator(sel('2027-01-20')).focus(); await p.keyboard.press('Enter');
  ok((await p.locator('button[data-fk=addday]').count()) === 1, 'keyboard: Enter on a free day opens the card');
  await p.locator('button[data-fk=addday]').focus(); await p.keyboard.press('Enter');
  ok(((await gs(p)).extra['2027-01'] || []).includes('2027-01-20'), 'keyboard: Enter on the add button adds the day');
  ok(p.errs.length === 0, 'no errors (add day)', p.errs);
}

/* ===== 5. 칸 바로 아래 오류 ===== */
{
  const { p } = await dev({ w: 360 });
  await tab(p, '팀 관리'); await p.locator('button[data-fk=teamadd]').click();
  await p.locator('button[data-fk=ntcreate]').click();
  ok((await p.locator('#ntName').getAttribute('aria-invalid')) === 'true' && (await p.locator('#ntName').getAttribute('aria-describedby')) === 'ntNameErr' && (await below(p, '#ntName', '#ntNameErr')) && (await p.locator('#ntNameErr').innerText()).includes('팀 이름을 먼저'), 'team name empty: inline under the field with aria');
  await p.fill('#ntName', '가'); ok((await p.locator('#ntNameErr').innerText()) === '' && (await p.locator('#ntName').getAttribute('aria-invalid')) === null, 'error clears when typing');
  await p.fill('#ntName', '운영팀'); await p.locator('button[data-fk=ntcreate]').click();
  ok(await until(async () => (await p.locator('#ntName').count()) === 0 || (await p.locator('#ntNameErr').innerText()).length > 0), 'dup/first create resolves');
  if (await p.locator('#ntName').count()) { ok((await p.locator('#ntNameErr').innerText()).includes('같은 이름의 팀'), 'team name duplicate: inline'); }
  else { await p.locator('button[data-fk=pback]').click(); await p.locator('button[data-fk=teamadd]').click(); await p.fill('#ntName', '운영팀'); await p.locator('button[data-fk=ntcreate]').click();
    ok((await p.locator('#ntNameErr').innerText()).includes('같은 이름의 팀') && (await below(p, '#ntName', '#ntNameErr')), 'team name duplicate: inline under the field'); }
  // 역할 비어 있음/중복 (새 팀 화면)
  await p.locator('button[data-fk=ntaddrole]').click();
  ok((await p.locator('#ntRoleErr').innerText()).includes('역할 이름을 적어') && (await p.locator('#ntRole').getAttribute('aria-invalid')) === 'true' && (await below(p, '#ntRole', '#ntRoleErr')), 'role empty (new team): inline');
  await p.fill('#ntRole', '안내'); await p.locator('#ntRole').press('Enter'); await p.fill('#ntRole', '안내'); await p.locator('#ntRole').press('Enter');
  ok((await p.locator('#ntRoleErr').innerText()).includes('같은 이름의 역할') && (await below(p, '#ntRole', '#ntRoleErr')), 'role duplicate (new team): inline');
  await p.locator('#ntRole').fill(''); await p.locator('button[data-fk=ntaddmember]').click();
  ok((await p.locator('#ntMemberErr').innerText()).includes('이름을 먼저') && (await below(p, '#ntMember', '#ntMemberErr')), 'member empty (new team): inline');
  await sleep(1800); await p.screenshot({ path: SHOT + 'inline-error-360-light.png' });
  await p.fill('#ntName', '시험팀'); await p.locator('button[data-fk=ntcreate]').click(); await p.waitForSelector('#newMember'); await p.evaluate(() => window.__rota.useWeekdays([0]));
  // 팀 화면
  await p.locator('button[data-fk=addmember]').click();
  ok((await p.locator('#newMemberErr').innerText()).includes('이름을 먼저') && (await p.locator('#newMember').getAttribute('aria-describedby')) === 'newMemberErr' && (await below(p, '#newMember', '#newMemberErr')), 'member empty (team screen): inline');
  await p.locator('button[data-fk=addrole]').click();
  ok((await p.locator('#newRoleErr').innerText()).includes('역할 이름을 적어') && (await below(p, '#newRole', '#newRoleErr')), 'role empty (team screen): inline');
  await p.fill('#newRole', '안내'); await p.locator('#newRole').press('Enter'); await p.fill('#newRole', '안내'); await p.locator('#newRole').press('Enter');
  ok((await p.locator('#newRoleErr').innerText()).includes('같은 이름의 역할') && (await below(p, '#newRole', '#newRoleErr')), 'role duplicate (team screen): inline');
  await p.fill('#newMember', '가나'); await p.locator('#newMember').press('Enter'); await p.fill('#newMember', '가나'); await p.locator('#newMember').press('Enter');
  await p.locator('dialog[open] button', { hasText: '건너뛰기' }).click().catch(() => {});
  // 여러 명: 비어 있음
  await p.locator('button[data-fk=bulkopen]').click(); await p.locator('dialog[open] button[data-fk=addbulk]').click();
  ok((await p.locator('#bulkErr').innerText()).includes('이름을 하나 이상') && (await p.locator('#bulk').getAttribute('aria-invalid')) === 'true' && (await p.locator('dialog[open]').count()) === 1 && (await below(p, '#bulk', '#bulkErr')), 'bulk empty: inline in the dialog, dialog stays'); await closeDlg(p);
  // 임시: 날짜/역할 없음
  await p.locator('button[data-fk=tmpadd]').click(); await p.locator('dialog[open] button[data-fk=tmp-ok]').click();
  ok((await p.locator('#tmpNameErr').innerText()).includes('이름을 적어') && (await p.locator('#tmpName').getAttribute('aria-invalid')) === 'true', 'temp: name missing inline');
  await p.fill('#tmpName', '번개'); await p.locator('dialog[open] button[data-fk=tmp-ok]').click();
  ok((await p.locator('#tmpDatesErr').innerText()).includes('오는 날') && (await p.locator('#tmpDates').getAttribute('aria-invalid')) === 'true' && (await p.locator('#tmpDates').getAttribute('aria-describedby')) === 'tmpDatesErr', 'temp: date missing inline under the date group');
  await p.locator('dialog[open] button[data-fk^="td:"]').first().click(); await p.locator('dialog[open] button[data-fk=tmp-ok]').click();
  ok((await p.locator('#tmpRolesErr').innerText()).includes('맡을 역할') || (await p.locator('dialog[open]').count()) === 0, 'temp: role missing inline (or single role preselected)');
  await closeDlg(p);
  ok(p.errs.length === 0, 'no errors (5)', p.errs);
}

/* ===== 7. 입력칸 테두리/윤곽 없음, 버튼은 키보드일 때만 ===== */
{
  const { p } = await dev();
  await tab(p, '팀 관리'); await p.locator('button[data-fk=teamadd]').click();
  const st = async s => p.evaluate(s => { const e = document.querySelector(s); const c = getComputedStyle(e); return { o: c.outlineStyle, ow: c.outlineWidth, b: c.borderColor, bw: c.borderWidth }; }, s);
  const b0 = await st('#ntName'); await p.locator('#ntName').click(); const b1 = await st('#ntName');
  ok(b1.o === 'none' && b1.b === b0.b && b1.bw === b0.bw, 'focused text input: no outline, border unchanged', [b0, b1]);
  await p.locator('button[data-fk=ntbulk]').click(); await p.locator('#bulk').click();
  const t1 = await st('#bulk'); ok(t1.o === 'none', 'focused textarea: no outline', t1); await closeDlg(p);
  await p.evaluate(() => document.activeElement.blur()); await p.keyboard.press('Tab');
  const kb = await p.evaluate(() => { const c = getComputedStyle(document.activeElement); return { tag: document.activeElement.tagName, o: c.outlineStyle }; });
  ok(kb.tag === 'BUTTON' && kb.o === 'solid', 'keyboard focus on a button still shows the ring', kb);
  const th = await p.evaluate(() => getComputedStyle(document.querySelector('button')).webkitTapHighlightColor + '|' + getComputedStyle(document.documentElement).webkitTapHighlightColor);
  ok(th === 'rgba(0, 0, 0, 0)|rgba(0, 0, 0, 0)', 'tap highlight transparent on the leader page', th);
  const mp = await (await browser.newContext({ locale: 'ko-KR' })).newPage(); await mp.goto(base + 'r/');
  const th2 = await mp.evaluate(() => getComputedStyle(document.documentElement).webkitTapHighlightColor + '|' + getComputedStyle(document.body).webkitTapHighlightColor);
  ok(th2 === 'rgba(0, 0, 0, 0)|rgba(0, 0, 0, 0)', 'tap highlight transparent on the member page', th2);
}

/* ===== 8. 포커스하면 키보드 위 영역의 가운데로 ===== */
{
  const { p } = await dev({ w: 360, h: 800 });
  ok(await p.evaluate(() => window.__rota.centerDelta({ top: 500, height: 44 }, { top: 0, height: 400 })) === 322 && await p.evaluate(() => window.__rota.centerDelta({ top: 100, height: 40 }, { top: 50, height: 300 })) === -80, 'centerDelta math');
  await tab(p, '팀 관리'); await p.locator('button[data-fk=teamadd]').click();
  // 팀 추가 화면은 가운데 상자만 넘겨요 (고정 틀)
  await p.evaluate(() => { const sp = document.createElement('div'); sp.id = 'spacer'; sp.style.height = '1600px'; document.querySelector('.fin').append(sp);
    const vv = new EventTarget(); vv.offsetTop = 0; vv.height = 400; Object.defineProperty(window, 'visualViewport', { value: vv, configurable: true }); window.__vv = vv; });
  const st = () => p.evaluate(() => document.querySelector('.fscroll').scrollTop);
  // 키보드 위에 보이는 가운데 상자의 한가운데
  const want = h => p.evaluate(h => (document.querySelector('.fscroll').getBoundingClientRect().top + h) / 2, h);
  const midY = () => p.evaluate(() => { const r = document.querySelector('#ntMember').getBoundingClientRect(); return r.top + r.height / 2; });
  await p.locator('#ntMember').click(); await sleep(600);
  const c = { mid: await midY(), want: await want(400), y: await st() };
  ok(Math.abs(c.mid - c.want) <= 6 && c.y > 0, 'tapping an input centres it in the area above the keyboard (visualViewport 400px)', c);
  await p.evaluate(() => { window.__vv.height = 300; window.__vv.dispatchEvent(new Event('resize')); }); await sleep(200);
  const c2 = [await midY(), await want(300)];
  ok(Math.abs(c2[0] - c2[1]) <= 6, 'keyboard resize re-centres within the first 0.8 s', c2);
  await p.mouse.move(100, 200); await p.mouse.wheel(0, 120); await sleep(200); const y1 = await st();
  await p.evaluate(() => { window.__vv.height = 350; window.__vv.dispatchEvent(new Event('resize')); }); await sleep(200);
  ok((await st()) === y1, 'after manual scrolling it does not fight the user', y1);
  // 스크롤 상자 안
  const r = await p.evaluate(() => { const box = document.createElement('div'); box.id = 'sbox'; box.style.cssText = 'height:150px;overflow-y:auto'; const sp = document.createElement('div'); sp.style.height = '400px'; const inp = document.createElement('input'); inp.id = 'deep'; box.append(sp, inp); document.querySelector('main').prepend(box);
    window.__vv.height = 300; window.scrollTo(0, 0); const y0 = scrollY; window.__rota.centerField(inp); return { st: box.scrollTop, y0, y: scrollY }; });
  ok(r.st > 0 && r.y === r.y0, 'inside a scrolling box (dialog body) the box scrolls, not the page', r);
  ok(p.errs.length === 0, 'no errors (8)', p.errs);
}

/* ===== 10·11. 배정표 달력과 상세 ===== */
{
  const { p } = await dev({ w: 360, h: 800 });
  await createTeam(p, { name: '달력팀', roles: ['접수', '안내'], members: NAMES }); await tab(p, '배정표');
  const cal = await p.evaluate(() => { const b = [...document.querySelectorAll('main button.cal-d')]; return { n: b.length, minW: Math.min(...b.map(x => x.getBoundingClientRect().width)), minH: Math.min(...b.map(x => x.getBoundingClientRect().height)), cards: document.querySelectorAll('main section.card').length, over: document.documentElement.scrollWidth, pressed: b.filter(x => x.getAttribute('aria-pressed') === 'true').map(x => x.dataset.fk), cols: getComputedStyle(document.querySelector('.cal-g')).gridTemplateColumns.split(' ').length, head: [...document.querySelectorAll('.cal-h span')].map(s => s.textContent).join(''), su: getComputedStyle(document.querySelector('.cal-h span.su')).color, sa: getComputedStyle(document.querySelector('.cal-h span.sa')).color, mid: getComputedStyle(document.querySelector('.cal-h span:nth-child(3)')).color }; });
  ok(cal.n === 31 && cal.cols === 7 && cal.head === '일월화수목금토' && cal.cards === 0 && cal.over <= 360, 'calendar: every day tappable, 7 columns, no card under it (no date list), no overflow', cal);
  ok(cal.minW >= 44 && cal.minH >= 44, 'cells are at least 44px at 360px', cal);
  ok(cal.su !== cal.mid && cal.sa !== cal.mid && cal.su !== cal.sa, 'Sunday and Saturday have their own colours', cal);
  ok(cal.pressed.length === 0 && !(await sheetOpen(p)) && (await p.locator('#daycard').count()) === 0, 'no day selected and no day card until a date is tapped', cal.pressed);
  let t = await p.locator(sel('2027-01-03')).innerText();
  ok(/빈\d/.test(t), 'empty day shows 빈N in the cell', t);
  await p.locator(sel('2027-01-03')).click(); await p.waitForSelector('#sheet.on #daycard');
  const d0 = await sheetText(p);
  ok(d0.includes('1월 3일') && d0.includes('일') && d0.includes('2명') && d0.includes('접수') && d0.includes('안내') && d0.includes('팀원 넣기') && (await p.locator('button[data-fk="need:2027-01-03"]').count()) === 1 && (await p.locator('button[data-fk="rm:2027-01-03"]').count()) === 1, 'detail card: date, total, roles, 팀원 넣기, 인원 조정, remove', d0);
  ok((await p.locator('.slot.empty').first().getAttribute('aria-label')).includes('빈자리, 팀원 넣기'), 'empty slot has an accessible name');
  await closeSheet(p); await p.locator(sel('2027-01-17')).click();
  ok((await p.locator('#shTitle').innerText()).includes('1월 17일') && (await p.locator(sel('2027-01-17')).getAttribute('aria-pressed')) === 'true' && (await p.locator(sel('2027-01-03')).getAttribute('aria-pressed')) === 'false', 'tapping a day selects it and shows its detail');
  await p.locator('button.slot').first().click(); await p.locator('dialog[open] .cand').first().click();
  ok((await p.locator(sel('2027-01-17')).getAttribute('aria-pressed')) === 'true', 'selection is remembered after editing');
  await p.evaluate(() => window.__rota.fillMonth());
  t = await p.locator(sel('2027-01-17')).innerText(); const t3 = await p.locator(sel('2027-01-03')).innerText();
  ok(/✓/.test(t3) || /빈\d/.test(t3), 'cell status after auto', [t, t3]);
  ok((await p.locator(sel('2027-01-17')).getAttribute('aria-pressed')) === 'true', 'selection survives the auto fill');
  // 충돌 표시
  await p.evaluate(() => { const R = window.__rota, s = R.getState(); const mid = s.plan['2027-01-10'][s.roles[0].id][0].m; s.off[mid] = ['2027-01-10']; });
  await closeSheet(p); await tab(p, '일정 취합'); await tab(p, '배정표');
  ok((await p.locator('main button.cal-d[aria-pressed=true]').count()) === 0 && !(await sheetOpen(p)), 'leaving the tab forgets the manual choice (nothing selected, sheet closed)');
  t = await p.locator(sel('2027-01-10')).innerText(); ok(t.includes('!'), 'conflict mark in the cell', t);
  await p.locator(sel('2027-01-10')).click();
  ok(await p.locator('#daycard button.slot.bad').first().evaluate(e => { const red = c => { const v = c.match(/\d+/g).map(Number); return v[0] > 150 && v[1] < 120 && v[2] < 120; }; const x = e.querySelector('.x'); return x && x.textContent === '!' && red(getComputedStyle(x).color) && red(getComputedStyle(e).borderTopColor); }), 'detail card: red ! and red border on the conflicting slot');
  await p.screenshot({ path: '/home/claude/rota/shots10/conflict.png' });
  ok(await p.locator(sel('2027-01-10') + ' .s .x').evaluate(e => { const c = getComputedStyle(e).color.match(/\d+/g).map(Number); return e.textContent === '!' && c[0] > 150 && c[0] - c[1] > 60 && c[0] - c[2] > 60; }), 'conflict mark is red');
  { const m = await main(p); ok(!m.includes('자동으로 채우기를 다시') && (!m.includes('겹치는 자리') || /안 되는 사람을 눌러 직접 바꿔 주세요\.|이 달 자동으로 채우기를 눌러 바꿔 주세요\./.test(m)), 'conflict note says how to change them'); }
  ok((await p.locator(sel('2027-01-10')).getAttribute('aria-label')).includes('겹침 1곳'), 'conflict in the accessible name');
  // 오늘 표시
  await closeSheet(p); await p.locator('button[aria-label="이전 달"]').click();
  ok((await p.locator('.cal-d.today').count()) === 1 && (await p.locator('.cal-d.today .n').innerText()) === '17', 'today ring on 12/17');
  await p.locator('button[aria-label="다음 달"]').click();
  // 자동은 보조: 작고 눈에 덜 띔 (비어 있는 날 시트 안)
  await p.locator(sel('2027-01-14')).click(); if (await p.locator('button[data-fk=addday]').count()) await p.locator('button[data-fk=addday]').click();
  const bt = await p.evaluate(() => { const a = document.querySelector('button[data-fk=dayauto]').getBoundingClientRect(), s = document.querySelector('button[data-fk=share]').getBoundingClientRect(); return { aw: a.width, ah: a.height, sw: s.width, sh: s.height, ac: document.querySelector('button[data-fk=dayauto]').className, sc: document.querySelector('button[data-fk=share]').className, at: document.querySelector('button[data-fk=dayauto]').textContent }; });
  ok(bt.at === '이 날 자동으로 채우기' && /ghost/.test(bt.ac) && !/primary|fill/.test(bt.ac) && bt.aw < bt.sw * 0.6 && bt.ah < bt.sh && /primary/.test(bt.sc), 'auto fill is a small secondary button; share is the main one', bt);
  await openDay(p, '2027-01-03'); await sleep(1800); await p.screenshot({ path: SHOT + 'plan-360-light.png', fullPage: true });
  await p.keyboard.press('Tab');
  ok(p.errs.length === 0, 'no errors (10-11)', p.errs);
}
{
  const { p } = await dev({ w: 360, h: 800, colorScheme: 'dark' });
  await createTeam(p, { name: '달력팀', roles: ['접수', '안내'], members: NAMES }); await tab(p, '배정표'); await p.evaluate(() => window.__rota.fillMonth());
  await sleep(1800); await p.screenshot({ path: SHOT + 'plan-360-dark.png', fullPage: true });
}
// 키보드 조작
{
  const { p } = await dev({ w: 390 });
  await tab(p, '배정표');
  await p.locator('button[data-fk="cal:2027-01-10"]').focus(); await p.keyboard.press('Enter');
  ok((await p.locator('button[data-fk="cal:2027-01-10"]').getAttribute('aria-pressed')) === 'true', 'calendar day selectable with the keyboard');
  const lab = await p.locator('button[data-fk="cal:2027-01-10"]').getAttribute('aria-label'); ok(/1월 10일 일요일/.test(lab), 'cell has a screen-reader name', lab);
}

/* ===== 12. 새 팀원은 역할 없이 ===== */
{
  const { p } = await dev();
  await createTeam(p, { name: '빈역할팀', roles: ['접수'], members: ['가나'], allRoles: false });
  let s = await gs(p); ok(s.members.length === 1 && s.members[0].roleIds.length === 0, 'new-team screen: member without roles (even with one role)');
  await p.fill('#newMember', '다라'); await p.locator('#newMember').press('Enter');
  await p.locator('button[data-fk=bulkopen]').click(); await p.fill('#bulk', '마바, 사아'); await p.locator('dialog[open] button[data-fk=addbulk]').click();
  s = await gs(p); ok(s.members.length === 4 && s.members.every(m => m.roleIds.length === 0), 'single add and bulk add: no roles');
  ok((await main(p)).includes('역할 없음') && !(await main(p)).includes('자동으로 가져요'), '역할 없음 hint stays; old auto-assign text gone');
  await addRole(p, '안내');
  s = await gs(p); ok(s.roles.length === 2 && s.members.every(m => m.roleIds.length === 0), 'adding the first/second role does not hand it to anyone');
  // 기존 자료는 그대로: 예시 팀의 팀원 역할은 바뀌지 않아요
  const { p: q } = await dev();
  ok((await gs(q)).members.some(m => m.roleIds.length > 0), 'existing/sample members keep their roles');
}

/* ===== 14. 역할 칩이 먼저, 입력 줄은 아래 ===== */
{
  const { p } = await dev({ w: 360 });
  await tab(p, '팀 관리'); await p.locator('button[data-fk=teamadd]').click();
  await p.fill('#ntName', '순서팀'); await p.fill('#ntRole', '진행'); await p.locator('#ntRole').press('Enter'); await p.fill('#ntRole', '건반'); await p.locator('#ntRole').press('Enter');
  const o1 = await p.evaluate(() => { const c = document.querySelector('#ntRoleList'), i = document.querySelector('#ntRole'); return { chips: c.querySelectorAll('.need-row').length, before: !!(c.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING), cy: c.getBoundingClientRect().bottom, iy: i.getBoundingClientRect().top }; });
  ok(o1.chips === 2 && !o1.before && o1.cy > o1.iy, 'new-team screen: input row first, added role badges below', o1);
  await p.screenshot({ path: SHOT + 'roles-new-team-360-light.png' });
  await p.locator('button[data-fk=ntcreate]').click(); await p.waitForSelector('#newRole');
  const o2 = await p.evaluate(() => { const c = document.querySelector('.rolechips'), i = document.querySelector('#newRole'); return { chips: c.querySelectorAll('.chip').length, before: !!(c.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING), cy: c.getBoundingClientRect().bottom, iy: i.getBoundingClientRect().top }; });
  ok(o2.chips === 2 && !o2.before && o2.cy > o2.iy, 'team screen: input row first, role badges below', o2);
  await sleep(1800); await p.screenshot({ path: SHOT + 'roles-team-360-light.png' });
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
