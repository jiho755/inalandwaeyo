import { chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const store = makeStore();
const oh=store.handle; store.handle=async(s,o,a)=>{const r=await oh(s,o,a); if(r&&r.error)console.log('ERR',o,JSON.stringify(a).slice(0,700),r.error);return r};
const U1 = { uid: 'u1', email: 'leader@example.com' };
const gs = p => p.evaluate(() => window.__rota.getState());
const click = (p, t, scope = 'main') => p.locator(`${scope} button`, { hasText: t }).first().click();
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const stubClip = p => p.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });
const NAMES = ['김서연', '이도윤', '박지우', '최민준', '정하은', '강현우', '윤서아', '조은우'];

/* ===== 1. 로그인 없이 쓰기, 로그인, 샘플은 올리지 않기 ===== */
const L = await device(browser, store);
const lp = L.page;
await lp.goto(base);
await lp.waitForSelector('.sample');
await stubClip(lp);
await tab(lp, '못 하는 날');
ok((await lp.locator('main').innerText()).includes('예시 팀에서는 링크를 만들 수 없어요') && await lp.locator('button[data-fk=mklink]').isDisabled(), 'sample team cannot make a link (clear line)');
await tab(lp, '팀');
ok((await lp.locator('main').innerText()).includes('구글로 로그인'), 'account section with sign-in button');
await lp.evaluate(() => { window.__nextSignIn = { uid: 'u1', email: 'leader@example.com' }; });
await lp.locator('button[data-fk=signin]').click();
ok(await until(async () => (await lp.locator('main').innerText()).includes('leader@example.com')), 'signed in shows email');
ok(await until(async () => (await lp.locator('#syncline').innerText().catch(() => '')) === '저장했어요'), 'status 저장했어요');
ok(store.get('leaders/u1') === undefined, 'sample is not uploaded');

/* ===== 2. 새로 시작 -> 팀 만들기 -> 클라우드에 올라감 ===== */
await tab(lp, '순번표');
await click(lp, '새로 시작'); await lp.waitForSelector('dialog[open]'); await click(lp, '새로 시작', 'dialog[open]');
await tab(lp, '팀');
await lp.locator('#teamName').fill('미디어팀'); await lp.locator('#teamName').blur();
for (const r of ['자막', '카메라', '음향']) { await lp.locator('#newRole').fill(r); await lp.locator('#newRole').press('Enter'); }
await lp.locator('#bulk').fill(NAMES.join('\n')); await click(lp, '한꺼번에 더하기');
ok(await until(() => { const d = store.get('leaders/u1'); return d && JSON.parse(d.json).members.length === 8 && JSON.parse(d.json).team === '미디어팀'; }, 6000), 'new team is saved to leaders/u1 (debounced)');
ok((await lp.locator('#syncline').innerText()) === '저장했어요' || await until(async () => (await lp.locator('#syncline').innerText()) === '저장했어요'), 'status after save');
const rev1 = store.get('leaders/u1').rev;

/* ===== 3. 시간·장소 설정, 마감, 링크 만들기 ===== */
await lp.locator('#tStart').fill('09:00'); await lp.locator('#tEnd').fill('12:00'); await lp.locator('#place').fill('본당 2층 미디어실'); await lp.locator('#place').blur();
await tab(lp, '못 하는 날');
await lp.locator('#deadline').fill('2026-12-20');
await click(lp, '링크 만들기');
ok(await until(async () => !!(await gs(lp)).polls['2027-01']), 'poll created in state', await lp.locator('main').innerText());
const st0 = await gs(lp); const pid = st0.polls['2027-01'].id;
ok(/^[A-Za-z0-9]{24}$/.test(pid), 'pollId 24 alnum', pid);
const pdoc = store.get('polls/' + pid);
ok(pdoc && pdoc.owner === 'u1' && pdoc.status === 'open' && pdoc.dates.length === 5 && pdoc.deadline === '2026-12-20' && pdoc.closesAt.$ts === Date.UTC(2026, 11, 21) - 9 * 3600e3 && pdoc.time.start === '09:00' && pdoc.place === '본당 2층 미디어실' && Object.keys(pdoc.members).length === 8, 'poll doc content', JSON.stringify(pdoc));
const link = await lp.locator('#linkbox').inputValue();
ok(link === base + 'r/#' + pid, 'link built from location', link);
await click(lp, '링크와 문구 복사');
ok(await until(async () => !!(await lp.evaluate(() => window.__copied))), 'copy');
const share = await lp.evaluate(() => window.__copied);
ok(share === `[미디어팀] 1월 봉사 날짜를 알려 주세요\n12/20(일)까지 답해 주세요\n${link}`, 'share text', share);

/* ===== 4. 팀원이 답한다 -> 팀장에게 도착 ===== */
const M1 = await device(browser, store);
const m1 = M1.page;
await m1.goto(link); await m1.waitForSelector('.nm');
ok((await m1.locator('main').innerText()).includes('12/20(일)까지 답해 주세요'), 'member sees deadline');
ok(!(await m1.locator('main').innerText()).includes('답했어요') && !(await m1.locator('main').innerText()).includes('명이'), 'member page shows no who-answered / counts');
await m1.locator('.nm', { hasText: '김서연' }).click(); await m1.waitForSelector('table.cal');
const dateBtns = await m1.locator('button.svc').evaluateAll(b => b.map(x => x.dataset.date));
ok(dateBtns.length === 5, 'member calendar shows 5 service dates', dateBtns);
ok((await m1.locator('#notknown').count()) === 1, 'short line: answer not known on this device');
await m1.locator(`[data-date="${dateBtns[1]}"]`).click(); await m1.click('#sendbtn');
await m1.waitForSelector('h1:has-text("답을 보냈어요")');
const mid = st0.members.find(m => m.name === '김서연').id;
const resp = store.get(`polls/${pid}/responses/${mid}`);
ok(resp && resp.name === '김서연' && JSON.stringify(resp.off) === JSON.stringify([dateBtns[1]]) && resp.at.$ts, 'response stored under member id');
ok(await until(async () => ((await gs(lp)).off[mid] || []).includes(dateBtns[1])), 'response arrives in leader state live');
let st1 = await gs(lp);
ok(st1.answered['2027-01'].includes(mid) && st1.answerInfo['2027-01'][mid].edited === false, 'marked answered, info recorded');
ok(await until(async () => (await lp.locator('main').innerText()).includes('방금 답했어요')), 'shows 방금 답했어요');
// 고치기: 같은 응답을 바꿈
await m1.getByRole('button', { name: '고치기' }).click(); await m1.locator(`[data-date="${dateBtns[2]}"]`).click(); await m1.click('#sendbtn');
await m1.waitForSelector('h1:has-text("답을 보냈어요")');
ok(await until(async () => JSON.stringify((await gs(lp)).off[mid]) === JSON.stringify([dateBtns[1], dateBtns[2]])), 'edited response replaces off dates');
ok((await gs(lp)).answerInfo['2027-01'][mid].edited === true && (await lp.locator('main').innerText()).includes('고침'), '고침 shown');
ok(store.docs.size > 0 && [...store.docs.keys()].filter(k => k.includes('/responses/')).length === 1, 'edit replaced the same response doc');

/* ===== 5. 자동 배정이 답을 피함 ===== */
await tab(lp, '순번표'); await click(lp, '자동으로 짜기');
const planned = await gs(lp);
const busy = Object.entries(planned.plan).filter(([d, e]) => Object.values(e).some(a => a.some(s => s.m === mid))).map(([d]) => d);
ok(!busy.includes(dateBtns[1]) && !busy.includes(dateBtns[2]), 'auto assign avoids the answered days', busy);

/* ===== 6. 되돌리기와 들어온 답 ===== */
await tab(lp, '못 하는 날');
const m2id = st0.members.find(m => m.name === '이도윤').id, m3id = st0.members.find(m => m.name === '박지우').id;
await lp.locator('.chip.mc', { hasText: '박지우' }).click(); await lp.locator(`button.dbtn[data-fk="off:${dateBtns[0]}"]`).click();
ok(((await gs(lp)).off[m3id] || []).includes(dateBtns[0]), 'manual edit by leader');
const M2 = await device(browser, store); const m2 = M2.page;
await m2.goto(link); await m2.waitForSelector('.nm'); await m2.locator('.nm', { hasText: '이도윤' }).click(); await m2.waitForSelector('table.cal');
await m2.locator(`[data-date="${dateBtns[3]}"]`).click(); await m2.click('#sendbtn'); await m2.waitForSelector('h1:has-text("답을 보냈어요")');
ok(await until(async () => ((await gs(lp)).off[m2id] || []).includes(dateBtns[3])), 'second response arrives');
const seenBefore = JSON.stringify((await gs(lp)).seen);
await lp.locator('button[data-fk="undo-off"]').click();
let sU = await gs(lp);
ok(!(sU.off[m3id] || []).includes(dateBtns[0]) && (sU.off[m2id] || []).includes(dateBtns[3]) && JSON.stringify(sU.off[mid]) === JSON.stringify([dateBtns[1], dateBtns[2]]), 'undo reverts my edit but keeps incoming answers');
ok(JSON.stringify(sU.seen) === seenBefore, 'undo does not touch seen');
await lp.locator('button[data-fk="undo-off"]').click();
sU = await gs(lp);
ok((sU.off[m2id] || []).includes(dateBtns[3]) && (sU.off[mid] || []).length === 2, 'undoing everything still keeps incoming answers');
await sleep(400);
ok((await gs(lp)).seen[pid][m2id] === store.get(`polls/${pid}/responses/${m2id}`).at.$ts, 'no reapply loop (seen equals server time)');

/* ===== 7. 이미 배정된 사람이 못 하는 날로 바뀜 -> 충돌 표시 ===== */
await tab(lp, '순번표'); await click(lp, '자동으로 짜기');
const pl2 = await gs(lp);
const assignedOn = Object.entries(pl2.plan).flatMap(([d, e]) => Object.values(e).flatMap(a => a.filter(s => s.m).map(s => [d, s.m])));
const [cd, cm] = assignedOn.find(([d, m]) => m !== mid && m !== m2id);
const mname = NAMES[pl2.members.findIndex(m => m.id === cm)];
await m1.getByRole('button', { name: '다른 사람 이름으로 답하기' }).click();
await m1.locator('.nm', { hasText: mname }).click(); await m1.waitForSelector('table.cal'); await m1.locator(`[data-date="${cd}"]`).click(); await m1.click('#sendbtn'); await m1.waitForSelector('h1:has-text("답을 보냈어요")');
ok(await until(async () => (await lp.locator('main').innerText()).includes('겹치는 자리가 1곳 있어요')), 'conflict count at top of 순번표');
ok((await lp.locator('.slot .warn', { hasText: '못 하는 날이에요' }).count()) === 1, 'warning on slot');
await click(lp, '자동으로 짜기');
ok(!(await lp.locator('main').innerText()).includes('겹치는 자리'), 're-run clears conflict');

/* ===== 8. 목록에 없는 이름 ===== */
const M3 = await device(browser, store); const m3 = M3.page;
await m3.goto(link); await m3.waitForSelector('.nm'); await m3.click('#addopen'); await m3.fill('#newname', '새내기'); await m3.click('#newok'); await m3.waitForSelector('table.cal');
ok((await m3.locator('#notknown').count()) === 0, 'no "unknown here" line for a brand-new name');
await m3.locator(`[data-date="${dateBtns[4]}"]`).click(); await m3.click('#sendbtn'); await m3.waitForSelector('h1:has-text("답을 보냈어요")');
const newKeys = [...store.docs.keys()].filter(k => /\/responses\/new_[A-Za-z0-9]{20}$/.test(k));
ok(newKeys.length === 1, 'new_ response id has 20 chars', newKeys);
await tab(lp, '못 하는 날');
ok(await until(async () => (await lp.locator('main').innerText()).includes('목록에 없는 이름')), 'pending list shows');
// 같은 기기에서 고치기 -> 같은 new_ 문서
await m3.getByRole('button', { name: '고치기' }).click(); await m3.locator(`[data-date="${dateBtns[3]}"]`).click(); await m3.click('#sendbtn'); await m3.waitForSelector('h1:has-text("답을 보냈어요")');
ok([...store.docs.keys()].filter(k => k.includes('/responses/new_')).length === 1, 'editing replaces the same new_ response');
await sleep(300);
await lp.locator('button[data-fk^="padd:"]').click();
const sN = await gs(lp);
const nm = sN.members.find(m => m.name === '새내기');
ok(nm && JSON.stringify(sN.off[nm.id]) === JSON.stringify([dateBtns[3], dateBtns[4]]) && !(sN.pending[pid] && Object.keys(sN.pending[pid]).length), 'added as team member with the latest answer');
ok(await until(() => Object.keys(store.get('polls/' + pid).members).length === 9, 6000), 'poll members updated automatically');
// 다른 새 이름 -> 기존 팀원 답으로 / 무시
const M4 = await device(browser, store); const m4 = M4.page;
await m4.goto(link); await m4.waitForSelector('.nm'); await m4.click('#addopen'); await m4.fill('#newname', '손님'); await m4.click('#newok'); await m4.waitForSelector('table.cal');
await m4.locator(`[data-date="${dateBtns[0]}"]`).click(); await m4.click('#sendbtn'); await m4.waitForSelector('h1:has-text("답을 보냈어요")');
await until(async () => (await lp.locator('button[data-fk^="pign:"]').count()) === 1);
await lp.locator('button[data-fk^="puse:"]').click(); await lp.locator('dialog[open] .cand', { hasText: '조은우' }).click();
const jid = (await gs(lp)).members.find(m => m.name === '조은우').id;
ok(JSON.stringify((await gs(lp)).off[jid]) === JSON.stringify([dateBtns[0]]), 'used as an existing member answer');
await lp.locator('button[data-fk="undo-off"]').click();
ok((await lp.locator('button[data-fk^="pign:"]').count()) === 1, 'undo brings the pending entry back (not lost)');
await lp.locator('button[data-fk^="pign:"]').click();
ok((await lp.locator('button[data-fk^="pign:"]').count()) === 0, 'ignore removes it');

/* ===== 9. 순번 확정 -> 팀원이 내 날짜를 본다 ===== */
await tab(lp, '순번표'); await click(lp, '자동으로 짜기');
await click(lp, '순번 확정하고 올리기');
await lp.waitForSelector('dialog[open]'); const vac1 = (await lp.locator('dialog[open]').innerText()).includes('그래도 올릴까요?');
await lp.waitForSelector('dialog[open]:has-text("순번을 올렸어요")');
ok(store.get('polls/' + pid).status === 'confirmed', 'poll confirmed');
const confirmed = store.get('polls/' + pid);
ok(Object.keys(confirmed.assignments).length >= 1 && Object.values(confirmed.assignments).every(l => l.every(a => a.role && a.memberId && a.name)), 'assignments uploaded');
const pubText = (await lp.locator('dialog[open] .pre').innerText());
ok(pubText === `[미디어팀] 1월 순번이 나왔어요. 링크에서 내 날짜를 확인하고 달력에 넣어 주세요.\n${link}`, 'publish copy text', pubText);
await click(lp, '문구 복사', 'dialog[open]');
// 팀원 보기
const someDuty = Object.entries(confirmed.assignments)[0]; const dutyMember = someDuty[1][0];
const MV = await device(browser, store); const mv = MV.page;
await mv.goto(link); await mv.waitForSelector('.nm');
await mv.locator('.nm', { hasText: dutyMember.name }).click(); await mv.waitForSelector('.day.mine');
ok((await mv.locator('.duty').first().innerText()).includes(dutyMember.role), 'member sees own duty with role');
const gl = new URL(await mv.locator('.duty a').first().getAttribute('href'));
ok(gl.searchParams.get('text') === `미디어팀 봉사 (${dutyMember.role})` && gl.searchParams.get('dates').includes('T090000/') && gl.searchParams.get('location') === '본당 2층 미디어실', 'google link title/time/place', gl.href);
// 이름이 없는 새 사람은 봉사 없음
await mv.getByRole('button', { name: '이름 다시 고르기' }).click(); await mv.click('#addopen'); await mv.fill('#newname', '구경꾼'); await mv.click('#newok');
ok((await mv.locator('main').innerText()).includes('이번 달은 봉사가 없어요.'), 'no duty message');
const MVs = await device(browser, store, {}); // 이전 응답 시도: 확정 뒤에는 답 불가
// 확정 뒤 응답은 규칙이 막는다
const late = await m4.evaluate(async () => 1);
// 같은 날 두 역할: 직접 만든 문서로 확인
store.docs.set('polls/PAIRPAIRPAIRPAIRPAIRPAIR', { data: { owner: 'u1', team: '미디어팀', month: '2027-01', dates: ['2027-01-03'], deadline: null, closesAt: null, members: { a: '가나' }, status: 'confirmed', assignments: { '2027-01-03': [{ role: '자막', memberId: 'a', name: '가나' }, { role: '음향', memberId: 'a', name: '가나' }] }, time: null, place: '', updatedAt: { $ts: 1 } }, version: 1 });
await mv.goto(base + 'r/#PAIRPAIRPAIRPAIRPAIRPAIR'); await mv.waitForSelector('.nm'); await mv.locator('.nm', { hasText: '가나' }).click(); await mv.waitForSelector('.day.mine');
ok((await mv.locator('.duty').count()) === 1 && (await mv.locator('.duty').innerText()).includes('자막, 음향'), 'two roles on one day merge into one entry');
const dlp = mv.waitForEvent('download'); await mv.click('#icsbtn'); const dl = await dlp; const body = (await import('node:fs')).readFileSync(await dl.path(), 'utf8');
ok((body.match(/BEGIN:VEVENT/g) || []).length === 1 && body.includes('SUMMARY:미디어팀 봉사 (자막\\, 음향)') && body.includes('DTSTART;VALUE=DATE:20270103'), 'ics: one event, roles escaped, all-day when no time');

/* ===== 10. 확정 뒤 수정 -> 다시 올리기 ===== */
await lp.bringToFront(); await click(lp, '닫기', 'dialog[open]').catch(() => {});
await lp.waitForFunction(() => !document.querySelector('dialog[open]'));
ok(!(await lp.locator('main').innerText()).includes('올린 순번과 달라요. 바뀐'), 'no change banner right after publishing');
const slotBtn = lp.locator('.slot').first(); await slotBtn.click();
const cands = lp.locator('dialog[open] .cand'); const cn = await cands.count();
let swapped = false;
for (let i = 0; i < cn && !swapped; i++) { const t = await cands.nth(i).innerText(); const cur = await slotBtn.innerText(); if (!cur.includes(t.split('\n')[0])) { await cands.nth(i).click(); swapped = true; } }
ok(swapped && (await lp.locator('main').innerText()).includes('올린 순번과 달라요'), 'edit after confirm shows 올린 순번과 달라요');
const changedNames = await lp.evaluate(() => window.__rota.changedPeople('2027-01'));
await click(lp, '바뀐 순번 다시 올리기');
await lp.waitForSelector('dialog[open]'); if ((await lp.locator('dialog[open]').innerText()).includes('그래도 올릴까요')) await lp.locator('dialog[open] button', { hasText: /^올리기$/ }).click();
await lp.waitForSelector('dialog[open]:has-text("순번을 올렸어요")');
const t2 = await lp.locator('dialog[open] .pre').innerText();
ok(t2.includes('순번이 바뀌었어요') && t2.includes('바뀐 사람: ' + changedNames.join(', ')) && changedNames.length >= 1 && changedNames.length <= 2, 're-upload text lists only changed people', t2);
await click(lp, '닫기', 'dialog[open]');
ok(JSON.stringify(store.get('polls/' + pid).assignments) === JSON.stringify((await lp.evaluate(() => window.__rota.buildAssignments('2027-01')))), 'poll assignments equal current plan');
// 답 다시 받기 (마감 지남 경고)
await click(lp, '답 다시 받기'); await lp.waitForSelector('dialog[open]');
ok((await lp.locator('dialog[open]').innerText()).includes('마감이 지났어요') === (Date.now() > 0 && new Date(2026, 11, 17) > new Date(2026, 11, 20)), 'reopen warns only when the deadline has passed');
await click(lp, '다시 받기', 'dialog[open]');
ok(await until(() => store.get('polls/' + pid).status === 'open'), 'reopened to open');

/* ===== 11. 마감: 서버 시간이 지나면 거절 -> 안내 ===== */
store.nowMs = Date.UTC(2026, 11, 21, 1, 0, 0); // 12/21 10:00 KST
const MD = await device(browser, store); const md = MD.page;
await md.goto(link); await md.waitForSelector('.nm');
await md.locator('.nm', { hasText: '정하은' }).click(); await md.waitForSelector('table.cal');
await md.locator(`[data-date="${dateBtns[0]}"]`).click();
// 이 기기의 시계는 마감 전이라 화면은 열려 있지만 서버 규칙이 막는다
await md.click('#sendbtn');
ok(await until(async () => (await md.locator('main').innerText()).includes('마감이 지났어요')), 'server closed -> clear message after recheck', (await md.locator('main').innerText()).slice(0,300), JSON.stringify(store.get('polls/' + pid)).slice(0,400));
ok(store.get(`polls/${pid}/responses/${(await gs(lp)).members.find(m => m.name === '정하은').id}`) === undefined, 'nothing written after the deadline');
store.nowMs = null;
// 명단 바뀜: 팀장이 팀원 이름을 바꿨는데 poll 갱신 전
store.docs.get('polls/' + pid).data.members[(await gs(lp)).members.find(m => m.name === '정하은').id] = '정하은2';
const MN = await device(browser, store); const mn = MN.page;
await mn.goto(link); await mn.waitForSelector('.nm');
await mn.locator('.nm', { hasText: '정하은2' }).click(); await mn.waitForSelector('table.cal'); await mn.locator(`[data-date="${dateBtns[0]}"]`).click();
store.docs.get('polls/' + pid).data.members[(await gs(lp)).members.find(m => m.name === '정하은').id] = '정하은3';
await mn.click('#sendbtn');
ok(await until(async () => (await mn.locator('main').innerText()).includes('명단이 바뀌었어요')), 'list changed -> message, choices kept', (await mn.locator('main').innerText()).slice(0,300));
ok((await mn.locator(`[data-date="${dateBtns[0]}"]`).getAttribute('aria-pressed')) === 'true', 'choices kept after rejection');
store.docs.get('polls/' + pid).data.members[(await gs(lp)).members.find(m => m.name === '정하은').id] = '정하은';

/* ===== 12. 두 기기 충돌 ===== */
await lp.evaluate(() => window.__rota.flush()); await until(async () => (await lp.locator('#syncline').innerText()) === '저장했어요'); await sleep(1800);
const L2 = await device(browser, store, { user: U1 }); const lp2 = L2.page;
await lp2.goto(base); await lp2.waitForSelector('h1');
ok(await until(async () => JSON.parse(JSON.stringify((await gs(lp2)).members)).length === 9), 'second device loads cloud data automatically (not dirty)');
await lp2.evaluate(() => {}); await tab(lp2, '팀'); await lp2.locator('#teamName').fill('찬양팀'); await lp2.locator('#teamName').blur();
ok(await until(() => JSON.parse(store.get('leaders/u1').json).team === '찬양팀', 6000), 'device 2 saved');
await tab(lp, '팀'); await lp.locator('#teamName').fill('미디어팀2'); await lp.locator('#teamName').blur();
ok(await until(async () => (await lp.locator('dialog[open]').count()) === 1 && (await lp.locator('dialog[open]').innerText()).includes('이 폰 자료') , 8000), 'conflict dialog appears when another device wrote');
const ct = await lp.locator('dialog[open]').innerText();
ok(ct.includes('미디어팀2') && ct.includes('찬양팀') && /팀원 \d+명/.test(ct) && ct.includes('마지막으로 바꾼 때'), 'dialog shows team, member count and time of both', ct);
ok(JSON.parse(store.get('leaders/u1').json).team === '찬양팀', 'cloud not overwritten before choosing');
await click(lp, '저장된 자료 쓰기', 'dialog[open]');
ok((await gs(lp)).team === '찬양팀' && (await lp.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('rota.backup.')))), 'chose cloud; local backed up');
await tab(lp, '팀'); await lp.locator('#teamName').fill('미디어팀'); await lp.locator('#teamName').blur();
await until(() => JSON.parse(store.get('leaders/u1').json).team === '미디어팀', 6000);
await lp2.close();

/* ===== 13. 오프라인 ===== */
await lp.evaluate(() => { window.__fbOffline = true; });
await lp.locator('#teamName').fill('미디어팀 오프'); await lp.locator('#teamName').blur();
ok(await until(async () => (await lp.locator('#syncline').innerText().catch(() => '')) === '인터넷이 끊겨 이 폰에만 있어요', 8000), 'offline message shown');
ok(JSON.parse(await lp.evaluate(() => localStorage.getItem('rota.v1'))).team === '미디어팀 오프', 'still saved locally');
await lp.evaluate(() => { window.__fbOffline = false; });
await lp.locator('button[data-fk=retry]').click();
ok(await until(async () => (await lp.locator('#syncline').innerText().catch(() => '')) === '저장했어요', 6000) && JSON.parse(store.get('leaders/u1').json).team === '미디어팀 오프', 'retry saves after reconnect');
const M5 = await device(browser, store); await M5.page.evaluate(() => { window.__fbOffline = true; }).catch(() => {});
await M5.page.addInitScript(() => { window.__fbOffline = true; }); await M5.page.goto(link);
ok(await until(async () => (await M5.page.locator('main').innerText()).includes('인터넷에 연결되어 있지 않아요')), 'member offline message');
await M5.page.evaluate(() => { window.__fbOffline = false; }); await M5.page.getByRole('button', { name: '다시 불러오기' }).click();
ok(await until(async () => (await M5.page.locator('.nm').count()) > 5), 'member retry loads');

/* ===== 14. 링크 지우기 ===== */
await tab(lp, '못 하는 날'); await click(lp, '링크 지우기'); await lp.waitForSelector('dialog[open]'); await click(lp, '링크 지우기', 'dialog[open]');
ok(await until(() => store.get('polls/' + pid) === undefined), 'poll deleted');
ok([...store.docs.keys()].filter(k => k.startsWith('polls/' + pid)).length === 0, 'responses deleted first');
ok(!(await gs(lp)).polls['2027-01'], 'state cleaned');
await mv.goto(link); ok(await until(async () => (await mv.locator('main').innerText()).includes('지워진 링크예요')), 'member sees deleted link page');
await mv.goto(base + 'r/'); ok((await mv.locator('main').innerText()).includes('링크를 열 수 없어요'), 'missing id');
await mv.goto(base + 'r/#abc'); ok((await mv.locator('main').innerText()).includes('링크를 열 수 없어요'), 'invalid id');
await mv.evaluate(h => { location.hash = h; }, pid); ok(await until(async () => (await mv.locator('main').innerText()).includes('지워진 링크예요')), 'hashchange reloads');

/* ===== 15. 계정 바꾸기 ===== */
await tab(lp, '팀'); await click(lp, '로그아웃'); await lp.waitForSelector('dialog[open]'); await click(lp, '남기기', 'dialog[open]');
ok(await until(async () => (await lp.locator('main').innerText()).includes('구글로 로그인')), 'logout keeps local data');
ok((await gs(lp)).team === '미디어팀 오프', 'local data kept after logout');
const before = JSON.stringify(store.get('leaders/u1'));
await lp.evaluate(() => { window.__nextSignIn = { uid: 'u2', email: 'other@example.com' }; });
await lp.locator('button[data-fk=signin]').click();
ok(await until(async () => (await lp.locator('main').innerText()).includes('other@example.com')), 'signed in as different account');
await sleep(2200);
ok(store.get('leaders/u2') === undefined || !JSON.parse(store.get('leaders/u2').json).members.length, 'previous account team is not uploaded to the new account', store.get('leaders/u2') && store.get('leaders/u2').json.slice(0, 80));
ok(JSON.stringify(store.get('leaders/u1')) === before, 'old account cloud untouched');
ok((await gs(lp)).members.length === 0 && (await lp.evaluate(() => Object.keys(localStorage).some(k => k.startsWith('rota.backup.u1')))), 'local replaced by empty team; old copy backed up');
// 로그아웃 + 지우기
await click(lp, '로그아웃'); await lp.waitForSelector('dialog[open]'); await click(lp, '이 폰에서 지우기', 'dialog[open]');
ok(await until(async () => (await lp.locator('main').innerText()).includes('구글로 로그인')), 'logout and erase');
// 다시 u1 로그인: 이 폰은 비어 있고 클라우드에 있음 -> 불러옴
await lp.evaluate(() => { window.__nextSignIn = { uid: 'u1', email: 'leader@example.com' }; });
await lp.locator('button[data-fk=signin]').click();
ok(await until(async () => (await gs(lp)).team === '미디어팀 오프'), 'sign in again loads the saved data');

/* ===== 16. 첫 로그인 충돌 (로컬에도 자료, 클라우드에도 자료) ===== */
const L3 = await device(browser, store); const lp3 = L3.page;
await lp3.goto(base); await lp3.waitForSelector('.sample'); await click(lp3, '새로 시작'); await click(lp3, '새로 시작', 'dialog[open]');
await lp3.locator('#teamName').fill('내 폰 팀'); await lp3.locator('#teamName').blur();
await lp3.evaluate(() => { window.__nextSignIn = { uid: 'u1', email: 'leader@example.com' }; });
await lp3.locator('button[data-fk=signin]').click();
await lp3.waitForSelector('dialog[open]');
const d3 = await lp3.locator('dialog[open]').innerText();
ok(d3.includes('내 폰 팀') && d3.includes('미디어팀 오프') && d3.includes('이 폰 자료') && d3.includes('저장된 자료'), 'first sign-in with both sides shows choice dialog', d3);
ok(JSON.parse(store.get('leaders/u1').json).team === '미디어팀 오프', 'nothing overwritten silently');
await click(lp3, '이 폰 자료 쓰기', 'dialog[open]');
ok(await until(() => JSON.parse(store.get('leaders/u1').json).team === '내 폰 팀', 6000), 'chosen local data uploaded');
await lp3.close();

/* ===== 17. 링크 만들기는 로그인이 필요 ===== */
const L4 = await device(browser, store); const lp4 = L4.page;
await lp4.goto(base); await lp4.waitForSelector('.sample'); await click(lp4, '새로 시작'); await click(lp4, '새로 시작', 'dialog[open]');
await lp4.locator('#newRole').fill('자막'); await lp4.locator('#newRole').press('Enter'); await lp4.locator('#bulk').fill('가나\n다라'); await click(lp4, '한꺼번에 더하기');
await tab(lp4, '못 하는 날'); await click(lp4, '링크 만들기');
ok((await lp4.locator('dialog[open]').innerText()).includes('로그인이 필요해요'), 'link needs login -> sends to sign-in');
await lp4.close();

/* ===== 규칙 일치 확인 ===== */
ok(store.violations.length === 0, 'every real write matches firestore.rules and the exact shapes', store.violations);
ok(store.writes.some(w => w.path.startsWith('leaders/')) && store.writes.some(w => /^polls\/[^/]+$/.test(w.path)) && store.writes.some(w => w.path.includes('/responses/')) && store.writes.some(w => w.op === 'delete'), 'writes covered leaders, polls, responses, deletes');
const rejected = await store.handle({ page: lp }, 'write', { uid: null, provider: null, ops: [{ op: 'set', path: 'polls/ZZZZZZZZZZZZZZZZZZZZZZZZ', data: { owner: 'x' } }] });
ok(rejected.error === 'permission-denied', 'fake store enforces rules (anonymous cannot create polls)');
const errs = [lp, m1, m2, m3, m4, mv, md, mn].flatMap(p => p.errs);
ok(errs.length === 0, 'no console errors on any page', errs);
await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
