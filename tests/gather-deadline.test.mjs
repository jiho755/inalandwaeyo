import { createTeam, addRole, closeDlg, setTeamName, syncStatus, bulkAdd, chromium, startServer, makeStore, device, ok, summary, answerOne, openDay, openSheet, closeSheet, sheetOpen } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(40); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const SHOT = '/home/claude/rota/shots6/';
const U = { uid: 'u1', email: 'leader@example.com' };
const gs = p => p.evaluate(() => window.__rota.getState());
const tab = async (p, t) => { await closeSheet(p); await p.locator('nav button', { hasText: t }).click(); };
const main = p => p.locator('main').innerText();
const stubClip = p => p.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });
const NAMES = ['김서연', '이도윤', '박지우', '최민준'];
const KST = (y, m, d, hh = 0, mm = 0) => Date.UTC(y, m - 1, d, hh, mm) - 9 * 3600e3;
const setDl = async (p, date, time) => { await p.locator('#deadline').fill(date); await p.locator('#deadline').blur(); if (time) { await p.locator('#deadlineTime').fill(time); await p.locator('#deadlineTime').blur(); } };
async function newTeam(p, name = '미디어팀') {
  await createTeam(p, { name, roles: ['자막'], members: NAMES }); await tab(p, '일정 취합');
}
async function leader(opts = {}) {
  const store = opts.store || makeStore();
  const d = await device(browser, store, { user: U, ...opts }); const p = d.page;
  await p.goto(base); await p.waitForSelector('.sample'); await stubClip(p);
  return { store, p, d };
}

/* ===== 1. 설정 / 모이는 날 ===== */
{
  const { p } = await leader();
  await tab(p, '설정'); let t = await main(p);
  ok((await p.locator('#teamName').count()) === 0 && !t.includes('팀 이름') && !t.includes('정해진 요일') && !t.includes('모이는 시간과 장소') && (await p.locator('#tStart').count()) === 0, '설정: no team name, weekdays, time/place');
  ok(t.includes('계정') && !t.includes('역할') && (await p.locator('#newRole').count()) === 0, '설정 keeps only 계정 (roles moved to 팀 관리)');
  await tab(p, '일정 취합'); t = await main(p);
  ok(t.indexOf('모이는 날') > 0 && t.indexOf('모이는 날') < t.indexOf('링크로 답 받기'), '모이는 날 before 링크로 답 받기');
  const top = await p.evaluate(() => { const g = document.querySelector('#gsum').getBoundingClientRect().top, n = document.querySelector('.tsw').getBoundingClientRect().bottom; return g - n; });
  ok(top >= 0 && top < 120, 'directly under the team selector', top);
  ok((await p.locator('#gsum').innerText()) === '2027년 1월 · 매주 일요일 · 시간과 장소 없음', 'summary without time/place', await p.locator('#gsum').innerText());
  ok((await p.locator('#tStart').count()) === 0 && !(await sheetOpen(p)) && (await p.locator('button[data-fk=gather]').getAttribute('aria-haspopup')) === 'dialog', '모이는 날 is a row that opens a sheet; nothing open by itself');
  await openSheet(p, 'gather'); ok((await p.locator('#sheet #tStart').count()) === 1, 'the row opens the editors');
  await closeSheet(p); ok((await p.locator('#tStart').count()) === 0, 'X closes them');
  await tab(p, '배정표'); await tab(p, '일정 취합'); ok((await p.locator('#tStart').count()) === 0 && !(await sheetOpen(p)), 'still closed when coming back');
  await newTeam(p);
  ok((await p.locator('#gsum').innerText()) === '2027년 1월 · 매주 일요일 · 시간과 장소 없음', 'new team summary');
  await openSheet(p, 'gather');
  ok((await p.locator('#sheet #tStart').count()) === 1, 'editors open from the row for the new team');
  await p.locator('#tStart').fill('09:00'); await p.locator('#tEnd').fill('12:00');
  await p.locator('#place').fill('2층 회의실'); await p.locator('#place').blur();
  ok((await p.locator('#gsum').innerText()) === '2027년 1월 · 매주 일요일 · 09:00–12:00 · 2층 회의실', 'summary with time and place', await p.locator('#gsum').innerText());
  ok((await sheetOpen(p)) && (await p.locator('#tStart').count()) === 1, 'stays open while editing');
  await p.locator('button[data-fk="wd:3"]').click();
  ok((await p.locator('#gsum').innerText()).startsWith('2027년 1월 · 매주 일요일, 수요일 · 09:00–12:00'), 'weekday change updates summary');
  { let r; for (let i = 0; i < 10; i++) { r = await p.locator('button[data-fk=tclear]').evaluate(b => { const a = b.firstElementChild.getBoundingClientRect(), e = document.getElementById('tEnd').getBoundingClientRect(); return { gap: Math.abs(e.right - a.right), over: e.top - a.bottom, narrow: a.width < e.width * 0.8, text: b.textContent, tap: b.offsetHeight }; }); if (r.gap < 2 && r.narrow) break; await p.waitForTimeout(150); }
    ok(r.gap < 2 && r.narrow && r.over >= 0 && r.over < 10 && r.tap >= 44 && r.text === '초기화', '초기화 sits right above the end time, right-aligned', r); }
  await p.locator('button[data-fk="wd:3"]').click(); await p.locator('button[data-fk=tclear]').click();
  await p.locator('#place').fill(''); await p.locator('#place').blur();
  ok((await p.locator('#gsum').innerText()) === '2027년 1월 · 매주 일요일 · 시간과 장소 없음', 'cleared again');
  await tab(p, '배정표'); await tab(p, '일정 취합');
  ok((await p.locator('#tStart').count()) === 0, 'after editing 모이는 날 it starts closed');
  await openSheet(p, 'gather');
  await p.locator('button[data-fk="wd:0"]').click();
  await tab(p, '배정표'); ok((await main(p)).includes('일정 취합 탭에서 요일을 정하고 팀원들의 참석 가능여부를 확인해 주세요.'), '배정표 empty state points to 일정 취합');
  await tab(p, '일정 취합');
  ok((await p.locator('#tStart').count()) === 0 && (await p.locator('#gsum').innerText()).startsWith('2027년 1월 · 정해진 요일 없음') && (await p.locator('#gsum.attn').count()) === 1, 'no weekday and no date: the row value is marked for attention');
  // no members yet
  await tab(p, '팀 관리'); await p.locator('button[data-fk^="mrow:"]').first().click().catch(() => {});
  await p.keyboard.press('Escape');
  const fresh = await device(browser, makeStore()); const f = fresh.page; await f.goto(base); await f.waitForSelector('.sample');
  await createTeam(f, { name: '빈팀' });
  await tab(f, '일정 취합'); t = await main(f);
  ok(t.includes('팀원이 없어요. 팀 관리 탭에서 팀원을 추가해 주세요.') && (await f.locator('button[data-fk=goteam]').count()) === 1 && (await f.locator('button[data-fk=gather]').count()) === 0, 'no members: only the message and 팀 관리 이동');
  await f.evaluate(() => { const s = window.__rota.getState(); s.members.push({ id: 'mx1', name: '한명', roleIds: [] }); });
  await tab(f, '배정표'); await tab(f, '일정 취합');
  ok((await f.locator('button[data-fk=gather]').count()) === 1, 'with a member the 모이는 날 section is there');
  await openSheet(f, 'gather'); ok((await f.locator('#place').count()) === 1, 'after adding the first member the row opens the editors'); await f.locator('#place').fill('본당'); await f.locator('#place').blur();
  ok((await f.locator('#gsum').innerText()) === '2027년 1월 · 매주 일요일 · 본당', 'editable', await f.locator('#gsum').innerText());
  // team name on 팀원 > team screen
  await tab(f, '팀 관리'); if (!(await f.locator('#teamName').count())) await f.locator('button[data-fk^="tcard:"]').first().click();
  ok((await f.locator('#teamName').count()) === 1, 'team name still editable on 팀원 > team screen');
  await f.locator('#teamName').fill('찬양팀'); await f.locator('#teamName').blur(); await tab(f, '배정표');
  ok((await f.locator('.tsw .nm').innerText()) === '찬양팀', 'renamed');
}

/* ===== 2. 배정표: 맡은 횟수 제거, 후보 창에는 남음 ===== */
{
  const { p } = await leader();
  await newTeam(p); await tab(p, '배정표'); await p.evaluate(() => window.__rota.fillMonth());
  await openDay(p);
  const t = (await main(p)) + (await p.locator('#sheet').innerText());
  ok(!t.includes('맡은 횟수') && (await p.locator('.bars, .bar').count()) === 0, '이번 달 맡은 횟수 removed from 배정표');
  await p.locator('button.slot').first().click();
  ok(/이번 달 \d+번/.test(await p.locator('dialog[open]').innerText()), 'candidate dialog keeps 이번 달 n번');
  await p.keyboard.press('Escape'); await p.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {});
  ok((await p.locator('button[data-fk=undo]').count()) === 0 && !((await main(p)) + (await p.locator('#sheet').innerText())).includes('되돌리기'), '배정표 has no 되돌리기');
}

/* ===== 3. 답장 마감 날짜+시간 ===== */
{
  const { p, store } = await leader({ clock: true, date: new Date(2026, 11, 17, 12, 0, 0) });
  store.nowMs = KST(2026, 12, 17, 12, 0);
  // old date-only value loads unchanged, shown as 23:59
  const raw0 = await p.evaluate(() => JSON.parse(localStorage.getItem('rota.v1')));
  await tab(p, '일정 취합');
  ok((await gs(p)).deadline['2027-01'] === '2026-12-20' && (await p.locator('#deadline').inputValue()) === '2026-12-20' && (await p.locator('#deadlineTime').inputValue()) === '23:59', 'old date-only value shown as 23:59, not rewritten');
  ok((await p.locator('#deadline').evaluate(e => e.getBoundingClientRect().height)) >= 44 && (await p.locator('#deadlineTime').evaluate(e => e.getBoundingClientRect().height)) >= 44, 'inputs are 44px tall');
  ok((await p.evaluate(() => document.documentElement.scrollWidth)) <= 360, 'no horizontal scroll at 360');
  await newTeam(p);
  ok((await p.locator('#deadline').inputValue()) === '' && (await p.locator('#deadlineTime').inputValue()) === '', 'empty field');
  await p.locator('#deadlineTime').fill('10:00'); await p.locator('#deadlineTime').blur();
  ok(!(await gs(p)).deadline['2027-01'], 'time alone stores nothing');
  await p.locator('#deadlineTime').fill('');
  await setDl(p, '2026-12-20');
  ok((await gs(p)).deadline['2027-01'] === '2026-12-20T21:00' && (await p.locator('#deadlineTime').inputValue()) === '21:00', 'date first -> default 21:00');
  await setDl(p, '2026-12-20', '21:30');
  ok((await gs(p)).deadline['2027-01'] === '2026-12-20T21:30', 'time change stored');
  ok((await main(p)).includes('12월 20일') && (await p.locator('#dlstatus .dow').innerText()) === '일' && (await main(p)).includes('오후 9시 30분 · 마감까지 3일'), 'status line with time (date + weekday badge)', await p.locator('#dlstatus').innerText());
  await p.locator('button[data-fk=mklink]').click();
  ok(await until(async () => !!(await gs(p)).polls['2027-01']), 'link created'); await closeDlg(p);
  const pid = (await gs(p)).polls['2027-01'].id, doc = store.get('polls/' + pid);
  ok(doc.deadline === '2026-12-20T21:30' && doc.closesAt.$ts === KST(2026, 12, 20, 21, 30) && store.violations.length === 0, 'poll deadline and closesAt = exact minute KST', [doc.deadline, doc.closesAt, store.violations]);
  await p.locator('button[data-fk=linkrow]').click(); await until(async () => !!(await p.evaluate(() => window.__copied)));
  const share = await p.evaluate(() => window.__copied);
  ok(share.split('\n')[1] === '12/20(일) 오후 9시 30분까지 답해 주세요', 'share text', share);
  const nz = await p.evaluate(() => window.__rota.nudgeText());
  ok(nz.split('\n')[1] === '12/20(일) 오후 9시 30분까지예요', 'nudge text', nz);
  await setDl(p, '2026-12-20', '09:00'); ok((await p.evaluate(() => window.__rota.pollShareText('2027-01'))).includes('12/20(일) 오전 9시까지 답해 주세요'), '오전 9시 format');
  // last day wording and under one hour, then closing without reload (leader)
  await p.locator('#deadlineTime').fill('21:00'); await p.locator('#deadlineTime').blur();
  await setDl(p, '2026-12-17', '21:00');
  ok((await p.locator('#dlstatus').innerText()).endsWith('오늘 오후 9시 마감') && (await p.evaluate(() => window.__rota.nudgeText())).split('\n')[1] === '오늘 오후 9시까지예요', 'same-day wording');
  await setDl(p, '2026-12-17', '12:25');
  ok((await p.locator('#dlstatus').innerText()).endsWith('마감까지 25분'), 'under one hour -> 마감까지 25분', await p.locator('#dlstatus').innerText());
  await sleep(1300);
  await setDl(p, '2026-12-17', '12:01');
  await p.clock.runFor(60 * 1000 + 1500);
  ok(await until(async () => (await p.locator('#dlstatus').innerText()).endsWith('마감 지남')) && (await main(p)).includes('마감돼서 더 이상 답을 받지 않아요'), 'leader status flips to 마감 지남 by itself');
  ok((await p.locator('button[data-fk=nudge]').count()) === 0, 'nudge button gone once closed');
  // 공유한 뒤에는 답 다시 받기 단추도, 새 마감 창도 없어요
  await tab(p, '배정표'); await p.evaluate(() => window.__rota.fillMonth());
  await answerOne(p); await p.locator('button[data-fk=share]').click(); const ob = p.locator('dialog[open] button', { hasText: /^공유하기$/ }); if (await ob.count()) await ob.click();
  await until(async () => (await gs(p)).polls['2027-01'].status === 'confirmed'); await p.keyboard.press('Escape');
  ok((await p.locator('button[data-fk=reopen]').count()) === 0 && (await p.locator('#reopenDl').count()) === 0 && !(await main(p)).includes('답 다시 받기'), 'no reopen button or deadline dialog after sharing');
}

/* ===== 4. 팀원 화면: 마감 시각에 정확히 닫힘 (타이머, 서버 규칙) ===== */
{
  const store = makeStore(); store.nowMs = KST(2026, 12, 17, 12, 0);
  const L = await leader({ store, clock: true, date: new Date(KST(2026, 12, 17, 12, 0)) });
  const p = L.p; await newTeam(p); await setDl(p, '2026-12-17', '12:01');
  await p.locator('button[data-fk=mklink]').click(); await until(async () => !!(await gs(p)).polls['2027-01']); await closeDlg(p);
  const link = await p.locator('#linkbox').innerText(), pid = (await gs(p)).polls['2027-01'].id;
  const mk = async () => { const d = await device(browser, store, { clock: true, date: new Date(KST(2026, 12, 17, 12, 0)) }); await d.page.goto(link); await d.page.waitForSelector('.nm'); return d.page; };
  const m = await mk();
  ok((await main(m)).includes('12월 17일목 오후 12시 1분까지 답해 주세요'), 'member sees the time', (await main(m)).slice(0, 120));
  await m.locator('.nm', { hasText: '김서연' }).click(); await m.waitForSelector('table.cal');
  await m.clock.runFor(59 * 1000);
  ok((await m.locator('#sendbtn').count()) === 1, 'still open at 12:00:59');
  await m.clock.runFor(1000);
  ok(await until(async () => (await main(m)).includes('마감이 지났어요')) && (await m.locator('#sendbtn').count()) === 0, 'closes exactly at 12:01 without reload');
  // fake backend: 12:00:59 accepted, 12:01:00 refused
  const m2 = await mk(), m3 = await mk();
  await m2.locator('.nm', { hasText: '이도윤' }).click(); await m2.waitForSelector('table.cal'); await m2.locator('button.svc').first().click();
  store.nowMs = KST(2026, 12, 17, 12, 0) + 59 * 1000; await m2.click('#sendbtn'); await m2.waitForSelector('h1:has-text("답을 보냈어요")');
  ok([...store.docs.keys()].some(k => k.includes('/responses/')), 'backend accepts at 12:00:59');
  await m3.locator('.nm', { hasText: '박지우' }).click(); await m3.waitForSelector('table.cal'); await m3.locator('button.svc').first().click();
  store.nowMs = KST(2026, 12, 17, 12, 1); await m3.click('#sendbtn');
  ok(await until(async () => (await main(m3)).includes('마감이 지났어요')) && [...store.docs.keys()].filter(k => k.includes('/responses/')).length === 1, 'backend refuses at 12:01:00');
}

/* ===== 5. KST가 아닌 기기 ===== */
{
  const store = makeStore(); const noon = KST(2026, 12, 17, 12, 0); store.nowMs = noon;
  const L = await leader({ store, tz: 'America/Los_Angeles', date: new Date(noon) });
  const p = L.p; await newTeam(p);
  ok((await p.evaluate(() => new Date().getTimezoneOffset())) === 480, 'device is really in Los Angeles');
  await setDl(p, '2026-12-20');
  ok((await p.locator('#dlstatus').innerText()).endsWith('마감까지 3일'), 'days left counted in KST', await p.locator('#dlstatus').innerText());
  await p.locator('button[data-fk=mklink]').click(); await until(async () => !!(await gs(p)).polls['2027-01']); await closeDlg(p);
  const pid = (await gs(p)).polls['2027-01'].id;
  ok(store.get('polls/' + pid).closesAt.$ts === KST(2026, 12, 20, 21, 0), 'closesAt is KST regardless of device zone');
  await setDl(p, '2026-12-17', '21:00');
  ok((await p.locator('#dlstatus').innerText()).endsWith('오늘 오후 9시 마감'), 'today is the KST day (LA still shows Dec 16)', await p.locator('#dlstatus').innerText());
  await until(async () => store.get('polls/' + pid).deadline === '2026-12-17T21:00');
  const link = await p.locator('#linkbox').innerText();
  const d = await device(browser, store, { tz: 'America/Los_Angeles', date: new Date(noon) }); await d.page.goto(link); await d.page.waitForSelector('.nm');
  const mt = await main(d.page);
  ok(mt.includes('12월 17일목 오후 9시까지 답해 주세요') && mt.includes('오늘 마감이에요'), 'member in LA: KST wording and 오늘 마감', mt.slice(0, 140));
}

/* ===== 6. 토스트: 저절로 저장될 때는 없고, 눈에 보이는 결과가 없는 눌림에만 ===== */
{
  const store = makeStore();
  const L = await leader({ store }); const p = L.p;
  await p.evaluate(() => { window.__tl = []; const el = document.getElementById('toast'); new MutationObserver(() => { window.__tl.push([performance.now(), el.textContent]); }).observe(el, { childList: true, characterData: true, subtree: true }); });
  const toasts = () => p.evaluate(() => window.__tl.filter(x => x[1] !== '').map(x => x[1]));
  const el0 = await p.evaluate(() => { const e = document.getElementById('toast'); const c = getComputedStyle(e); return { role: e.getAttribute('role'), live: e.getAttribute('aria-live'), parentIsBody: e.parentElement === document.body, pe: c.pointerEvents, pos: c.position }; });
  ok(el0.role === 'status' && el0.live === 'polite' && el0.parentIsBody && el0.pe === 'none' && el0.pos === 'fixed', 'toast element: permanent, status/polite, fixed, pointer-events none', el0);
  ok(!(await main(p)).includes('저장했어요') && (await p.locator('#syncline').count()) === 0, 'no 저장했어요 line at the top');
  await sleep(2500);
  ok((await toasts()).length === 0, 'no toast on load / sign-in check');
  await newTeam(p);
  ok(await until(async () => (await toasts()).includes('팀을 만들었어요'), 3000), 'toast only for 팀 만들기');
  const geo = await p.evaluate(() => { const r = document.getElementById('toast').getBoundingClientRect(), n = document.getElementById('tabs').getBoundingClientRect(); return { cx: r.left + r.width / 2, w: innerWidth, bottom: r.bottom, navTop: n.top, on: document.getElementById('toast').classList.contains('on') }; });
  ok(geo.on && Math.abs(geo.cx - geo.w / 2) < 2 && geo.bottom <= geo.navTop, 'toast centred above the tab bar', geo);
  await sleep(2000);
  const tl = await p.evaluate(() => window.__tl);
  const shown = tl.find(x => x[1] === '팀을 만들었어요'), gone = tl.find(x => x[1] === '' && x[0] > shown[0]);
  ok(gone && gone[0] - shown[0] > 1400 && gone[0] - shown[0] < 1900, 'visible about 1.5 s in total', gone && gone[0] - shown[0]);
  await until(async () => (await syncStatus(p)) === 'saved', 8000); await sleep(2500);
  await p.evaluate(() => { window.__tl.length = 0; });
  await addRole(p, '카메라');
  await sleep(3500);
  ok((await toasts()).length === 0, 'an ordinary edit and its autosave: no toast');
  for (const r of ['음향', '조명', '방송']) { await addRole(p, r); await sleep(150); }
  await sleep(3500);
  ok((await toasts()).length === 0, 'a burst of edits: no toast');
  await tab(p, '일정 취합'); await p.locator('button[data-fk=mklink]').click(); await until(async () => !!(await gs(p)).polls['2027-01']); await closeDlg(p);
  ok((await toasts()).includes('링크를 만들었어요'), 'toast for 링크 만들기'); await sleep(3500);
  const link = await p.locator('#linkbox').innerText();
  await p.evaluate(() => { window.__tl.length = 0; });
  const d = await device(browser, store); const m = d.page; await m.goto(link); await m.waitForSelector('.nm');
  await m.locator('.nm', { hasText: '김서연' }).click(); await m.waitForSelector('table.cal'); await m.locator('button.svc').first().click(); await m.click('#sendbtn'); await m.waitForSelector('h1:has-text("답을 보냈어요")');
  ok(await until(async () => ((await gs(p)).answered['2027-01'] || []).length === 1), 'answer arrived');
  await sleep(3500);
  ok((await toasts()).length === 0, 'no toast when an answer arrives by itself');
  await p.evaluate(() => { window.__fbOffline = true; window.__tl.length = 0; });
  await addRole(p, '오프');
  ok(await until(async () => (await p.locator('#syncline').innerText().catch(() => '')) === '인터넷이 끊겨 이 폰에만 있어요', 9000), 'offline stays as the persistent top line');
  ok((await toasts()).length === 0, 'no toast while offline');
  await p.evaluate(() => { window.__fbOffline = false; });
  await p.evaluate(() => window.__rota.flush());
  ok(await until(async () => (await syncStatus(p)) === 'saved' && (await p.locator('#syncline').count()) === 0, 9000), 'line disappears after reconnect');
}
{ // not signed in
  const d = await device(browser, makeStore()); const p = d.page; await p.goto(base); await p.waitForSelector('.sample');
  await p.evaluate(() => { window.__tl = []; const el = document.getElementById('toast'); new MutationObserver(() => window.__tl.push([performance.now(), el.textContent])).observe(el, { childList: true, characterData: true, subtree: true }); });
  await sleep(2000); ok((await p.evaluate(() => window.__tl.length)) === 0, 'signed out: no toast on load');
  await tab(p, '설정'); await tab(p, '일정 취합'); await sleep(1800); ok((await p.evaluate(() => window.__tl.length)) === 0, 'signed out: moving between tabs shows nothing');
  await openSheet(p, 'gather'); await p.locator('button[data-fk="wd:3"]').click(); await sleep(3000);
  ok((await p.evaluate(() => window.__tl.length)) === 0, 'signed out: a local edit shows no toast either');
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
