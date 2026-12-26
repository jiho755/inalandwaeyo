// 탐색 시험에서 나온 고침 모음: 적던 글 보존, 삭제 실패 창, 요일 적용 시점, 마감, 빈 팀, 문구·화면
import { chromium, startServer, makeStore, device, ok, summary, createTeam, bulkAdd, openDay, openSheet, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(50); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' };
const tab = async (p, t) => { await closeSheet(p); await p.locator('nav button', { hasText: t }).click(); };
const sheetText = p => p.locator('#sheet').innerText();
const main = p => p.locator('main').innerText();
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const gs = p => p.evaluate(() => window.__rota.getState());
const root = p => p.evaluate(() => window.__rota.getRoot());
const val = (p, s) => p.locator(s).inputValue();
async function dev(o = {}) {
  const store = o.store || makeStore();
  const d = await device(browser, store, o); await d.page.goto(base); await d.page.waitForSelector('nav button');
  if (o.user) await until(() => d.page.evaluate(() => window.__rota.sync.ready));
  return { ...d, store, p: d.page };
}
// 뒤에서 저장 상태가 바뀌고 답이 들어오는 것처럼 계속 다시 그려요
const churn = p => p.evaluate(() => { window.__churn = setInterval(() => window.__rota.setStatus(window.__rota.sync.status), 60); });
const calm = p => p.evaluate(() => clearInterval(window.__churn));
const slow = (p, s) => p.keyboard.type(s, { delay: 80 });
const toTeam = async p => { await tab(p, '팀 관리'); if (!(await p.locator('#teamName').count())) await p.locator('button[data-fk^="tcard:"]').first().click(); };
// 진짜 조합 입력(CDP): 조합 중인 글자를 바꿔 가다가 확정해요
async function ime(p, cdp, steps, final) {
  for (const s of steps) { await cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length }); await sleep(80); }
  if (final != null) await cdp.send('Input.insertText', { text: final });
}

/* 1. 적던 글이 남아요 */
{
  const { p, ctx } = await dev({ user: U });
  await createTeam(p, { name: '입력팀', roles: ['접수', '안내'], members: ['가나'] });
  await churn(p);
  await p.locator('#newMember').click(); await slow(p, '최민준팀원이름길게');
  ok(await val(p, '#newMember') === '최민준팀원이름길게' && await p.evaluate(() => document.activeElement.id) === 'newMember', 'new member text survives re-renders', await val(p, '#newMember'));
  await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await sleep(200); await slow(p, '아주');
  ok(await val(p, '#newMember') === '최민준팀원이름아주길게', 'caret position survives re-renders', await val(p, '#newMember'));
  await p.keyboard.press('Enter');
  ok(await val(p, '#newMember') === '' && (await gs(p)).members.some(m => m.name === '최민준팀원이름아주길게'), 'field is cleared after adding', await val(p, '#newMember'));
  await p.locator('#newRole').click(); await slow(p, '방송실');
  ok(await val(p, '#newRole') === '방송실', 'new role text survives', await val(p, '#newRole'));
  await fk(p, 'addrole').click(); await sleep(150);
  ok(await val(p, '#newRole') === '' && (await gs(p)).roles.some(r => r.name === '방송실'), 'role field cleared after adding');
  // 팀 이름: 적는 중에는 저장되지 않고, 칸을 벗어나면 저장돼요
  await p.locator('#teamName').click(); await p.keyboard.press('End'); await slow(p, '새이름');
  ok(await val(p, '#teamName') === '입력팀새이름' && (await gs(p)).team === '입력팀', 'team name not committed half-typed', [await val(p, '#teamName'), (await gs(p)).team]);
  await p.locator('h1').first().click(); await sleep(200);
  ok((await gs(p)).team === '입력팀새이름', 'team name saved when leaving the field', (await gs(p)).team);
  // 조합 중(한글 IME)
  const cdp = await ctx.newCDPSession(p);
  await p.locator('#newMember').click();
  await p.evaluate(() => { window.__node = document.querySelector('#newMember'); });
  await ime(p, cdp, ['ㅎ', '하', '한']);
  ok(await p.evaluate(() => window.__node.isConnected), 'no re-render while composing');
  await cdp.send('Input.insertText', { text: '한' });
  await ime(p, cdp, ['ㄱ', '그', '글'], '글'); await sleep(200);
  ok(await val(p, '#newMember') === '한글', 'composed text intact', await val(p, '#newMember'));
  ok(await until(() => p.evaluate(() => !window.__node.isConnected), 2000), 'the postponed render runs after composing');
  await calm(p);
  // 포커스를 옮기지 않고 칸이 접혀도(아이폰처럼) 적던 값은 저장돼요
  await tab(p, '일정 취합'); await openSheet(p, 'gather');
  await p.locator('#place').click(); await slow(p, '접기전');
  await p.locator('#sheet button[data-fk=shclose]').evaluate(b => b.click()); await sleep(150);
  ok((await gs(p)).place === '접기전', 'closing the sheet still saves the typed place', (await gs(p)).place);
  await toTeam(p);
  // 다른 팀으로 가면 적던 글이 따라가지 않아요
  await p.locator('#newMember').fill('남기면안됨');
  await fk(p, 'pback').click(); await fk(p, 'teamadd').click();
  await churn(p);
  await p.locator('#ntName').click(); await slow(p, '둘째팀');
  await p.locator('#ntMember').click(); await slow(p, '다라마');
  ok(await val(p, '#ntName') === '둘째팀' && await val(p, '#ntMember') === '다라마', 'new-team screen keeps text');
  await p.keyboard.press('Enter'); await sleep(150);
  ok(await val(p, '#ntMember') === '', 'new-team member field cleared after adding');
  await fk(p, 'ntcreate').click(); await p.waitForSelector('#newMember');
  ok(await val(p, '#newMember') === '', 'typed text does not move to another team', await val(p, '#newMember'));
  await calm(p);
  // 장소, 여러 명(창), 이름 찾기
  await tab(p, '일정 취합'); await openSheet(p, 'gather');
  await churn(p);
  await p.locator('#place').click(); await slow(p, '이층 회의실');
  ok(await val(p, '#place') === '이층 회의실', 'place survives', await val(p, '#place'));
  await calm(p); await p.locator('#shTitle').click();
  ok((await gs(p)).place === '이층 회의실', 'place saved on leave', (await gs(p)).place);
  await toTeam(p);
  await churn(p);
  await fk(p, 'bulkopen').click(); await p.locator('#bulk').click(); await slow(p, '하나, 두울');
  ok(await val(p, '#bulk') === '하나, 두울', 'bulk textarea survives');
  await p.keyboard.press('Escape'); await calm(p);
  await bulkAdd(p, Array.from({ length: 16 }, (_, i) => '사람' + i).join(','));
  await p.locator('#msearch').click();
  await p.evaluate(() => { window.__node = document.querySelector('#msearch'); });
  await ime(p, cdp, ['ㅅ', '사'], '사'); await ime(p, cdp, ['ㄹ', '라', '람'], '람'); await slow(p, '1');
  ok(await val(p, '#msearch') === '사람1' && await p.evaluate(() => window.__node.isConnected) && (await p.locator('.mrow[data-fk^="medit:"]').count()) === 7, 'name search filters without rebuilding its field', [await val(p, '#msearch'), await p.locator('.mrow[data-fk^="medit:"]').count()]);
  ok(p.errs.length === 0, 'no errors (typing)', p.errs);
  await ctx.close();
}
/* 1-2. 링크로 답이 들어오는 동안 적기 */
{
  const { p, ctx, store } = await dev({ user: U });
  await createTeam(p, { name: '답팀', roles: ['접수'], members: ['가나', '다라'] });
  await tab(p, '일정 취합'); await fk(p, 'mklink').click(); await p.waitForSelector('dialog[open]'); await p.keyboard.press('Escape');
  await openSheet(p, 'gather');
  await p.locator('#place').click(); await slow(p, '본관');
  const [pid] = [...store.docs.keys()].filter(k => /^polls\/[^/]+$/.test(k)).map(k => k.slice(6));
  const m = await device(browser, store); await m.page.goto(base + 'r/#' + pid); await m.page.waitForSelector('.nm');
  await m.page.locator('.nm', { hasText: '가나' }).click(); await m.page.locator('#sendbtn').click();
  await slow(p, ' 지하');
  ok(await until(async () => (await main(p)).includes('2명 중 1명 답했어요')), 'live answer arrived');
  await slow(p, ' 식당');
  ok(await val(p, '#place') === '본관 지하 식당', 'text survives a live answer', await val(p, '#place'));
  await m.ctx.close(); await ctx.close();
}

/* 2. 계정 삭제가 실패한 창: 어떻게 닫아도 저장이 이어져요 */
for (const how of ['button', 'escape', 'backdrop', 'back']) {
  const { p, ctx, store } = await dev({ user: U });
  await createTeam(p, { name: '실패' + how, roles: ['접수'], members: ['가나'] });
  await until(() => !!store.get('leaders/u1'));
  await tab(p, '설정'); await fk(p, 'delacct').click(); await p.fill('#delConfirm', '삭제');
  store.failNext = 'unavailable'; await fk(p, 'delgo').click();
  await p.waitForSelector('[data-fk=delretry]');
  if (how === 'button') await fk(p, 'delclose').click();
  else if (how === 'escape') await p.keyboard.press('Escape');
  else if (how === 'backdrop') await p.mouse.click(5, 5);
  else await p.evaluate(() => window.__appBack());
  ok(await until(() => p.evaluate(() => !window.__rota.sync.deleting && window.__rota.sync.ready)), how + ': sync resumes');
  await toTeam(p); await p.locator('#newMember').fill('닫은뒤'); await fk(p, 'addmember').click();
  ok(await until(() => (store.get('leaders/u1') || { json: '' }).json.includes('닫은뒤')), how + ': later changes are saved');
  await ctx.close();
}
{ // 맞추기 전에 로그아웃: 저장 못 한 고침이 있으면 지우지 않아요
  const { p, ctx, store } = await dev({ user: U });
  await createTeam(p, { name: '남길팀', roles: ['접수'], members: ['가나'] });
  await until(() => (store.get('leaders/u1') || { json: '' }).json.includes('남길팀'));
  await p.evaluate(() => { window.__fbOffline = true; window.__rota.sync.ready = false; });
  await toTeam(p); await p.locator('#newMember').fill('아직안저장'); await fk(p, 'addmember').click();
  await tab(p, '설정'); await fk(p, 'logout').click(); await fk(p, 'logout-go').click();
  ok(await until(async () => (await main(p)).includes('로그아웃하지 않았어요')), 'logout refused while not ready and unsynced', await main(p));
  ok((await root(p)).teams.some(t => t.members.some(x => x.name === '아직안저장')), 'local data kept');
  await ctx.close();
}

/* 3. 요일은 보고 있는 달부터 */
{
  const { p, ctx, store } = await dev({ user: U });
  await createTeam(p, { name: '요일팀', roles: ['접수'], members: ['가나'] });
  await tab(p, '일정 취합');   // 2027-01
  const dates = m => p.evaluate(m => window.__rota.monthDates(window.__rota.getState(), m), m);
  const jan = await dates('2027-01');
  await p.evaluate(() => { const s = window.__rota.getState(); s.published['2027-01'] = { assignments: {}, at: 1 }; });
  await openSheet(p, 'gather'); await fk(p, 'mnext').click(); await closeSheet(p); await fk(p, 'mklink').click(); await p.waitForSelector('dialog[open]'); await p.keyboard.press('Escape');
  await openSheet(p, 'gather');
  await fk(p, 'wd:3').click(); await fk(p, 'wd:0').click();
  ok(JSON.stringify(await dates('2027-01')) === JSON.stringify(jan), 'earlier month unchanged', await dates('2027-01'));
  ok((await dates('2027-02'))[0] === '2027-02-03' && (await dates('2027-03'))[0] === '2027-03-03', 'shown month and later use the new weekday', await dates('2027-02'));
  ok((await p.locator('#gsum').innerText()).startsWith('2027년 2월 · 매주 수요일'), 'summary follows shown month');
  const pid = () => [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k));
  ok(await until(() => (store.get(pid()).dates || [])[0] === '2027-02-03'), 'open link of the later month updates', store.get(pid()).dates);
  await fk(p, 'mprev').click(); await closeSheet(p);
  const sum = await p.locator('#gsum').innerText(); await openSheet(p, 'gather');
  ok(sum.startsWith('2027년 1월 · 매주 일요일') && await fk(p, 'wd:0').getAttribute('aria-pressed') === 'true', 'earlier month shows old weekdays');
  const r = await p.evaluate(() => { const s = JSON.parse(window.__rota.serRoot()).teams[0]; return [s.weekdays, s.wdFrom]; });
  ok(JSON.stringify(r) === JSON.stringify([[0], [{ from: '2027-02', days: [3] }]]), 'history stored', r);
  await p.reload(); await p.waitForSelector('nav button');
  ok((await dates('2027-02'))[0] === '2027-02-03' && JSON.stringify(await dates('2027-01')) === JSON.stringify(jan), 'history survives reload');
  const bad = await p.evaluate(() => { window.__rota.setState({ team: 'x', roles: [], members: [], weekdays: [0], wdFrom: [{ from: 'x', days: [1] }, { from: '2027-03', days: [9, 2, 2] }] }); const a = window.__rota.getState().wdFrom; window.__rota.setState({ team: 'x', roles: [], members: [], weekdays: [0] }); return [a, 'wdFrom' in window.__rota.getState()]; });
  ok(JSON.stringify(bad) === JSON.stringify([[{ from: '2027-03', days: [2] }], false]), 'bad entries dropped, old data gets no new field', bad);
  await ctx.close();
}

/* 4. 직접 고친 뒤 안내 */
for (const vacant of [false, true]) {
  const { p, ctx } = await dev();
  await createTeam(p, { name: '안내팀', roles: ['접수'], members: ['가나'] });
  await p.evaluate(v => { const s = window.__rota.getState(), r = s.roles[0]; s.plan['2027-01-10'] = { [r.id]: [{ m: s.members[0].id, lock: false }] }; if (v) { r.need = 2; } }, vacant);
  await tab(p, '일정 취합'); await openSheet(p, 'hand'); await p.locator('.dbtn', { hasText: '10' }).first().click();
  const note = await sheetText(p);
  ok(vacant ? note.includes('이 날 자동으로 채우기를 눌러 주세요') : note.includes('! 표시가 있는 자리를 눌러 다른 팀원으로 바꿔 주세요') && !note.includes('자동으로 채우기'), 'note matches the screen, vacant=' + vacant, note);
  await fk(p, 'goplan').click(); await p.waitForSelector('#sheet.on #daycard');
  ok((await p.locator('#shTitle').innerText()).includes('1월 10일') && (await fk(p, 'dayauto').count()) === (vacant ? 1 : 0), '배정표 opens that day; auto button only when vacant');
  await ctx.close();
}

/* 5·6. 마감: 밤 9시 뒤의 오늘, 시간 먼저, 지난 마감으로는 링크를 만들지 않아요 */
{
  const { p, ctx, store } = await dev({ user: U, tz: 'Asia/Seoul', date: new Date('2026-12-17T22:00:00+09:00') });
  await createTeam(p, { name: '마감팀', roles: ['접수'], members: ['가나'] });
  await tab(p, '일정 취합');
  await p.locator('#deadlineTime').fill('23:30');
  ok(await val(p, '#deadlineTime') === '23:30', 'time kept while date empty');
  await p.evaluate(() => window.__rota.setStatus(window.__rota.sync.status));
  ok(await val(p, '#deadlineTime') === '23:30', 'typed time survives a re-render');
  await p.locator('#deadline').fill('2026-12-17');
  ok((await gs(p)).deadline['2027-01'] === '2026-12-17T23:30', 'time applied when date chosen', (await gs(p)).deadline);
  await p.locator('#deadline').fill('');
  await p.locator('#deadline').fill('2026-12-17');
  ok((await gs(p)).deadline['2027-01'] === '2026-12-17T23:59', 'today after 21:00 defaults to 23:59', (await gs(p)).deadline);
  await p.locator('#deadline').fill('2026-12-18'); await p.locator('#deadlineTime').fill('21:00'); await p.locator('#deadline').fill('2026-12-17');
  ok((await gs(p)).deadline['2027-01'] === '2026-12-17T23:59', 'saved 21:00 moved to today becomes 23:59', (await gs(p)).deadline);
  await p.evaluate(() => { window.__rota.getState().deadline['2027-01'] = '2026-12-17T10:00'; window.__rota.setStatus('saved'); });
  await fk(p, 'mklink').click(); await sleep(200);
  ok((await main(p)).includes('답장 마감이 지났어요. 마감을 바꾼 뒤 링크를 만들어 주세요.') && !(await gs(p)).polls['2027-01'] && ![...store.docs.keys()].some(k => k.startsWith('polls/')) && !(await p.locator('dialog[open]').count()), '일정 취합: no link past the deadline');
  await tab(p, '배정표'); ok(!(await fk(p, 'planmklink').count()), '배정표 has no link button');
  await ctx.close();
}

/* 7. 팀원 화면: 새로 생긴 날 */
{
  const store = makeStore(), PID = 'NewDatesPoll012345678901';
  const put = dates => store.docs.set('polls/' + PID, { data: { owner: 'u1', team: '운영팀', month: '2027-01', dates, deadline: null, closesAt: null, members: { m1: 'Kim Min', m2: '이도윤' }, status: 'open', assignments: {}, time: null, place: '', updatedAt: { $ts: 1 } }, version: 1 });
  put(['2027-01-03', '2027-01-10']);
  const d = await device(browser, store), p = d.page;
  const open = async () => { await p.goto('about:blank'); await p.goto(base + 'r/#' + PID); await p.waitForSelector('.nm, .card'); };
  await open();
  await p.fill('#search', 'kimmin'); ok((await p.locator('.nm').count()) === 1, '11: search ignores case and spaces');
  await p.locator('.nm').click(); ok(!(await p.locator('#newdays').count()), 'first answer: no banner');
  await p.locator('[data-date="2027-01-10"]').click(); await p.locator('#sendbtn').click(); await p.waitForSelector('.card');
  put(['2027-01-03', '2027-01-10', '2027-01-14', '2027-01-21']);
  await open(); await p.getByRole('button', { name: '네' }).click();
  ok(await p.locator('#newdays').innerText() === '새로 생긴 날이 있어요: 1/14(목), 1/21(목). 안 되는 날이면 눌러서 다시 보내 주세요.', 'banner lists new dates', await p.locator('#newdays').innerText());
  ok(await p.evaluate(() => document.querySelector('#newdays').getBoundingClientRect().bottom <= document.querySelector('table.cal').getBoundingClientRect().top), 'banner above calendar');
  ok((await p.locator('button.day.new').count()) === 2 && (await p.locator('[data-date="2027-01-14"]').getAttribute('aria-label')).includes('새로 생긴 날') && await p.locator('[data-date="2027-01-10"]').getAttribute('aria-pressed') === 'true', 'new dates marked; old answer kept');
  await p.locator('[data-date="2027-01-14"]').click(); await p.locator('#sendbtn').click(); await p.waitForSelector('.card');
  ok(JSON.stringify(store.get('polls/' + PID + '/responses/m1').off) === '["2027-01-10","2027-01-14"]', 'resent', store.get('polls/' + PID + '/responses/m1'));
  await open(); await p.getByRole('button', { name: '네' }).click();
  ok(!(await p.locator('#newdays').count()) && (await main(p)).includes('답을 보냈어요'), 'banner gone after sending again');
  // 이 폰에 그때의 날짜가 없으면(예전 답) 안내하지 않아요
  await p.evaluate(() => { const o = JSON.parse(localStorage.getItem('rotaMember.v1')); Object.values(o.polls).forEach(x => Object.values(x.answers).forEach(a => delete a.dates)); localStorage.setItem('rotaMember.v1', JSON.stringify(o)); });
  put(['2027-01-03', '2027-01-10', '2027-01-14', '2027-01-21', '2027-01-28']);
  await open(); await p.getByRole('button', { name: '네' }).click();
  ok(!(await p.locator('#newdays').count()), 'no remembered dates: no banner');
  ok(p.errs.length === 0 && store.violations.filter(v => v.startsWith('response')).length === 0, 'no errors (member)', p.errs);
  await d.ctx.close();
  const en = await device(browser, store, { locale: 'en-US' }), q = en.page;
  await q.goto(base + 'r/#' + PID); await q.waitForSelector('.nm'); await q.locator('.nm', { hasText: '이도윤' }).click(); await q.locator('#sendbtn').click(); await q.waitForSelector('.card');
  put(['2027-01-03', '2027-01-31']);
  await q.goto('about:blank'); await q.goto(base + 'r/#' + PID); await q.waitForSelector('.card'); await q.getByRole('button', { name: 'Yes' }).click();
  ok(await q.locator('#newdays').innerText() === "There are new dates: Jan 31 (Sun). If you can't make one, tap it and send again.", 'EN banner', await q.locator('#newdays').innerText());
  await en.ctx.close();
}

/* 10. 320px: 두 자리 날짜가 두 줄이 되지 않아요 */
for (const [w, locale] of [[320, 'ko-KR'], [360, 'ko-KR'], [320, 'en-US']]) {
  const store = makeStore(), PID = 'NarrowPoll01234567890123';
  store.docs.set('polls/' + PID, { data: { owner: 'u1', team: '팀', month: '2027-01', dates: ['2027-01-10', '2027-01-20', '2027-01-28', '2027-01-30'], deadline: null, closesAt: null, members: { m1: '가나' }, status: 'open', assignments: {}, time: null, place: '', updatedAt: { $ts: 1 } }, version: 1 });
  const d = await device(browser, store, { w, h: 700, locale }), p = d.page;
  await p.goto(base + 'r/#' + PID); await p.locator('.nm').click();
  for (const x of ['10', '20', '28', '30']) await p.locator('[data-date="2027-01-' + x + '"]').click();
  const r = await p.evaluate(() => [...document.querySelectorAll('button.day .n')].map(n => { const b = n.closest('button').getBoundingClientRect(), x = n.getBoundingClientRect(), i = n.querySelector('svg').getBoundingClientRect(); return x.height < 26 && i.left >= b.left && x.right <= b.right && n.scrollWidth <= n.clientWidth + 1; }));
  ok(r.length === 4 && r.every(Boolean), '10: day number on one line @' + w + ' ' + locale, r);
  if (w === 320 && locale === 'ko-KR') await p.screenshot({ path: '/tmp/scratch/m320.png' });
  await d.ctx.close();
}

/* 8. 같은 역할 두 번 */
{
  const { p, ctx } = await dev();
  await tab(p, '배정표'); await p.locator('main button', { hasText: '새로 시작' }).first().click(); await p.locator('dialog[open] button', { hasText: '새로 시작' }).click();
  await p.locator('#ntName').fill('역할팀');
  await p.locator('#ntRole').fill('MC'); await p.locator('#ntRole').press('Enter');
  await p.locator('#ntRole').fill(' mc '); await p.locator('#ntRole').press('Enter');
  ok((await main(p)).includes('같은 이름의 역할이 있어요.') && (await p.locator('#ntRoleList .need-row').count()) === 1, 'new team: duplicate refused');
  await fk(p, 'ntcreate').click(); await p.waitForSelector('#newMember');
  ok((await gs(p)).roles.map(r => r.name).join() === 'MC', 'pending duplicate dropped on create', (await gs(p)).roles);
  await p.locator('#newRole').fill('mc'); await p.locator('#newRole').press('Enter');
  ok((await main(p)).includes('같은 이름의 역할이 있어요.') && (await gs(p)).roles.length === 1, 'detail: duplicate refused');
  /* 9. 마지막 팀 삭제 */
  await fk(p, 'teamdel').click(); await p.locator('dialog[open] .btn.fill').click();
  ok((await main(p)).includes('팀이 없어요. 팀 추가를 눌러 팀을 만들어 주세요.') && !(await p.locator('.tcard').count()) && !(await main(p)).includes('우리 팀') && !(await main(p)).includes('0개 팀'), 'empty state instead of ghost card', await main(p));
  for (const t of ['배정표', '일정 취합']) {
    await tab(p, t); const x = await main(p);
    ok(x.includes('팀원이 없어요') && !x.includes('우리 팀') && !x.includes('null'), t + ': no-members empty state', x);
    await fk(p, 'goteam').click(); ok((await main(p)).includes('팀이 없어요'), t + ': 팀 관리 이동 shows the empty list');
  }
  await fk(p, 'teamadd').click(); await p.locator('#ntName').fill('새팀'); await fk(p, 'ntcreate').click(); await p.waitForSelector('#newMember');
  ok((await root(p)).teams.length === 1 && (await gs(p)).team === '새팀' && (await root(p)).people.length === 0, 'placeholder replaced, one team', (await root(p)).teams.map(t => t.team));
  await ctx.close();
}
{ // 로그아웃 뒤도 같아요
  const { p, ctx } = await dev({ user: U });
  await createTeam(p, { name: '나갈팀' });
  await tab(p, '설정'); await fk(p, 'logout').click(); await fk(p, 'logout-go').click();
  await until(async () => (await main(p)).includes('로그아웃했어요'));
  await tab(p, '팀 관리');
  ok((await main(p)).includes('팀이 없어요'), 'after logout: empty state', await main(p));
  await ctx.close();
}

/* 12. 역할 없는 팀원 */
{
  const { p, ctx } = await dev();
  await createTeam(p, { name: '빈역할', roles: ['접수'], members: ['가나'], allRoles: false });
  await openDay(p); await fk(p, 'dayauto').click();
  ok((await p.locator('#sheet .note.pn').innerText()).includes('맡을 수 있는 팀원이 없는 역할이 있어요. 팀 관리에서 팀원마다 역할을 골라 주세요.'), 'day auto explains');
  await closeSheet(p);
  await p.evaluate(() => window.__rota.fillMonth());
  ok((await main(p)).includes('맡을 수 있는 팀원이 없는 역할이 있어요.'), 'month auto explains');
  await ctx.close();
}
/* 13. 인터넷 끊긴 채 링크 지우기 */
{
  const { p, ctx } = await dev({ user: U });
  await createTeam(p, { name: '링크팀', roles: ['접수'], members: ['가나'] });
  await tab(p, '일정 취합'); await fk(p, 'mklink').click(); await p.waitForSelector('dialog[open]'); await p.keyboard.press('Escape');
  await p.evaluate(() => { window.__fbOffline = true; });
  await fk(p, 'dellink').click(); await p.locator('dialog[open] .btn.fill').click();
  ok(await until(async () => (await main(p)).includes('인터넷이 불안정해서 링크를 다 지우지 못했어요. 연결을 확인하고 다시 눌러 주세요.')), 'one clean sentence');
  ok(!(await main(p)).includes('다시 해 주세요. 다시'), 'no repetition');
  await ctx.close();
}
/* 14. 고르는 창은 고르기 전에는 닫을 수 없어요 */
{
  const { p, ctx, store } = await dev({ user: U });
  await createTeam(p, { name: '충돌팀', roles: ['접수'], members: ['가나'] });
  await until(() => (store.get('leaders/u1') || { json: '' }).json.includes('충돌팀'));
  store.putLeader('u1', { v: 2, teams: [{ id: 't1', team: '다른기기', roles: [], members: [] }], people: [] }, 99);
  await toTeam(p); await p.locator('#newMember').fill('부딪힘'); await fk(p, 'addmember').click();
  await p.waitForSelector('[data-fk=choice-cloud]'); const shown = () => fk(p, 'choice-ok').count();
  ok(await fk(p, 'choice-ok').isDisabled() && (await p.locator('[role=radio][aria-checked=true]').count()) === 0, 'nothing chosen at first, 확인 is off');
  for (let i = 0; i < 4; i++) await p.keyboard.press('Escape'); await p.waitForTimeout(100); const esc = await shown(); await p.mouse.click(5, 5); const out = await shown(); await p.evaluate(() => window.__appBack()); ok(esc === 1 && out === 1 && (await shown()) === 1, 'Escape, outside and back key do not close it', [esc, out, await shown()]);
  await fk(p, 'choice-cloud').click(); await fk(p, 'choice-ok').click();
  ok(await until(async () => (await gs(p)).team === '다른기기' && !(await fk(p, 'choosemain').count()) && (await p.locator('dialog[open]').count()) === 0), 'choosing works and button leaves');
  await ctx.close();
}
/* 16. 가장 큰 글자 + 320px + 역할 10개 */
{
  const { p, ctx } = await dev({ w: 320, h: 640 });
  await createTeam(p, { name: '큰글자', roles: ['접수', '안내데스크', '촬영', '음향', '조명', '자막', '방송송출', '주차안내', '간식', '정리'], members: ['가나'] });
  await p.evaluate(() => window.__rota.setPref('font', 'x'));
  await openDay(p); await p.locator('#sheet [data-fk^="need:"]').click(); await p.waitForTimeout(200);
  const r = await p.evaluate(() => { const rows = [...document.querySelectorAll('.need-row')], sc = document.querySelector('.dlg-scroll'), l = document.querySelector('.need-list'), d = document.querySelector('#dlg').getBoundingClientRect(); return {
    one: rows.every(x => { const s = x.querySelector('.step').getBoundingClientRect(), n = x.querySelector('.nm').getBoundingClientRect(); return n.right <= s.left + 0.5 && s.top < n.bottom && s.bottom > n.top && s.right <= x.getBoundingClientRect().right + 0.5; }),
    names: rows.map(x => { const n = x.querySelector('.nm'); return [n.getBoundingClientRect().width, n.getBoundingClientRect().height / parseFloat(getComputedStyle(n).lineHeight)]; }),
    nested: l.scrollHeight - l.clientHeight, scroll: [sc.clientHeight, sc.scrollHeight], fits: d.bottom <= innerHeight && d.top >= 0 }; });
  ok(r.one && r.names.every(([w, lines]) => w >= 70 && lines <= 2.1), '16: names readable, −/+ on the same row', r);
  ok(r.nested <= 1 && r.scroll[1] > r.scroll[0] && r.scroll[0] >= 150 && r.fits, '16: one scroll area with several rows visible', r);
  await p.screenshot({ path: '/tmp/scratch/need.png' });
  await ctx.close();
}
/* 17. 예전 팀원 화면이 보낸 new_ 답 처리 (그대로) */
{
  const { p, ctx, store } = await dev({ user: U });
  await createTeam(p, { name: '예전답', roles: ['접수'], members: ['가나'] });
  await tab(p, '일정 취합'); await fk(p, 'mklink').click(); await p.waitForSelector('dialog[open]'); await p.keyboard.press('Escape');
  const pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).slice(6), rid = 'new_' + 'a'.repeat(20);
  await p.evaluate(([pid, rid]) => { const s = window.__rota.getState(); window.__rota.applyResponse(s, pid, '2027-01', { rid, name: '낯선', off: ['2027-01-10'], at: Date.now() }); window.__rota.setStatus('saved'); }, [pid, rid]);
  await fk(p, 'puse:' + rid).click(); await p.locator('dialog[open] .cand', { hasText: '가나' }).click();
  const s = await gs(p);
  ok(JSON.stringify(s.off[s.members[0].id]) === '["2027-01-10"]' && !Object.keys(s.pending[pid]).length, '17: 기존 팀원 답으로 쓰기 still works');
  await ctx.close();
}

await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
