// 팀원이 링크에서 이름과 역할을 직접 적고 들어오기: 팀원 0명 링크, 자동 등록, 새 팀원 표시, 합치기, 영어·다크 화면
import { chromium, startServer, makeStore, device, ok, summary, createTeam } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const store = makeStore();
const U = { uid: 'u1', email: 'a@b.c' };
const lead = await device(browser, store, { w: 390, h: 840, user: U, clock: false }); const L = lead.page;
await L.goto(base); await L.waitForSelector('.sample');
await createTeam(L, { name: '미디어팀', roles: ['카메라', '음향'] });
const tab = t => L.locator('nav button', { hasText: t }).click();
const gs = () => L.evaluate(() => window.__rota.getState());
const main = () => L.locator('main').innerText();

/* 1. 팀원 0명 */
await tab('배정표');
ok((await main()).includes('팀 관리에서 추가하거나, 일정 취합에서 답 받는 링크를 보내'), '0 members: 배정표 message', await main());
ok((await L.locator('button[data-fk=goteam]').count()) === 1, '0 members: 팀 관리 button stays');
await tab('일정 취합');
ok((await L.locator('button[data-fk=mklink]').count()) === 1 && (await L.locator('button[data-fk=gather]').count()) === 1, '0 members: 일정 취합 offers the link');
await L.locator('button[data-fk=mklink]').click(); await L.waitForSelector('dialog[open]'); await L.keyboard.press('Escape');
const pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).slice(6);
const pdoc = () => store.get('polls/' + pid);
ok(JSON.stringify(pdoc().roles) === '["카메라","음향"]' && !Object.keys(pdoc().members).length, 'link created with roles and no members', pdoc());
ok((await main()).includes('아직 들어온 팀원이 없어요') && !(await main()).includes('모두 답했어요'), '0 members: no "everyone answered"');
const dates = pdoc().dates;

/* 2. 두 폰이 이름을 적고 답해요 */
async function phone(o = {}) { const d = await device(browser, store, { w: 360, h: 800, ...o }); await d.page.goto(base + 'r/#' + (o.pid || pid)); return d; }
const A = await phone(); const a = A.page;
await a.waitForSelector('#regname');
ok((await a.locator('main').innerText()).includes('이름 적기') && (await a.locator('.nm[data-role]').count()) === 2, '0 members: straight to registration');
await a.click('#regnext'); ok((await a.locator('.err').innerText()).includes('이름을 입력해 주세요'), 'name required');
await a.fill('#regname', '  김하늘  '); await a.click('#regnext'); ok((await a.locator('.err').innerText()).includes('하나 이상'), 'role required');
await a.locator('[data-role="카메라"]').click(); await sleep(300); await a.screenshot({ path: '/tmp/selfjoin-register-light.png', fullPage: true }); await a.click('#regnext'); await a.waitForSelector('table.cal');
await a.locator(`[data-date="${dates[0]}"]`).click(); await a.click('#sendbtn'); await a.waitForSelector('h1:has-text("답을 보냈어요")');
const ridA = [...store.docs.keys()].find(k => k.includes('/responses/new_')).split('/').pop();
const resA = store.get(`polls/${pid}/responses/${ridA}`);
ok(/^new_[A-Za-z0-9]{20}$/.test(ridA) && resA.name === '김하늘' && JSON.stringify(resA.roles) === '["카메라"]' && resA.off[0] === dates[0], 'response has name, roles, off', resA);
ok(await until(async () => (await L.locator('#toast').innerText()).includes('김하늘님이 링크로 들어와 답했어요.')), 'leader toast for the new member');
ok(await until(() => pdoc().members[ridA] === '김하늘'), 'poll members updated with the same id', pdoc().members);

const B = await phone(); const b = B.page;
await b.waitForSelector('.nm');
ok((await b.locator('#notlisted').count()) === 1 && (await b.locator('.nm').count()) === 1, 'with members: list + 명단에 없어요');
await b.click('#notlisted'); await b.fill('#regname', '김 하늘'); await b.locator('[data-role="음향"]').click(); await b.click('#regnext');
await b.waitForSelector('#dupname');
ok((await b.locator(`.nm[data-id="${ridA}"]`).getAttribute('aria-pressed')) === 'true', 'existing name: back to list, highlighted');
await b.click('#notlisted'); await b.fill('#regname', '박바다'); await b.click('#regnext'); await b.waitForSelector('table.cal');
await b.locator(`[data-date="${dates[1]}"]`).click(); await b.click('#sendbtn'); await b.waitForSelector('h1:has-text("답을 보냈어요")');
ok(await until(() => Object.keys(pdoc().members).length === 2), 'two members in the poll', pdoc().members);
const ridB = Object.keys(pdoc().members).find(k => k !== ridA);
// 같은 폰에서 고치기: 이제 명단에 있으니 roles 없이 보내요
await b.getByRole('button', { name: '고치기' }).click(); await b.locator(`[data-date="${dates[2]}"]`).click(); await b.click('#sendbtn'); await b.waitForSelector('h1:has-text("답을 보냈어요")');
ok(!('roles' in store.get(`polls/${pid}/responses/${ridB}`)), 're-answer of a member carries no roles');
ok(await until(async () => JSON.stringify((await gs()).off[ridB]) === JSON.stringify([dates[1], dates[2]])), 're-answer updates off days');

let s = await gs();
const role = n => s.roles.find(r => r.name === n).id;
const ma = s.members.find(m => m.id === ridA), mb = s.members.find(m => m.id === ridB);
ok(s.members.length === 2 && ma.self && ma.joinedAt && JSON.stringify(ma.roleIds) === JSON.stringify([role('카메라')]) && JSON.stringify(mb.roleIds) === JSON.stringify([role('음향')]), 'members with picked roles', s.members);
ok(JSON.stringify(s.off[ridA]) === JSON.stringify([dates[0]]) && s.answered[s.month].length === 2 && !Object.keys(s.pending[pid] || {}).length, 'off days and answered applied, nothing pending');
ok(await L.evaluate(() => { const r = window.__rota.getRoot(); window.__rota.setRoot(JSON.parse(window.__rota.serRoot())); return window.__rota.getState().members.every(m => m.self && m.joinedAt); }), 'joinedAt/self survive save and load');

/* 3. 새 팀원 표시 */
await tab('팀 관리'); if (await L.locator('button[data-fk=pback]').count()) await L.locator('button[data-fk=pback]').click();
ok((await L.locator('.tcard').first().innerText()).includes('새 팀원 2'), 'team card count');
await L.screenshot({ path: '/tmp/selfjoin-teamcard.png' });
await L.locator('button[data-fk^="tcard:"]').first().click();
ok((await L.locator('.mrow .newm').count()) === 2, 'two 새 팀원 badges');
await L.locator('.mlist').first().scrollIntoViewIfNeeded(); await L.screenshot({ path: '/tmp/selfjoin-team-badges.png' });

/* 4. 다음 달 링크에서 알아봐요 */
await tab('일정 취합'); await L.locator('button[data-fk=gather]').click(); await L.locator('#sheet').getByRole('button', { name: '다음 달' }).click(); await L.locator('#sheet [data-fk=shclose]').click(); await L.waitForFunction(() => document.getElementById('sheet').hidden);
await L.locator('button[data-fk=mklink]').click(); await L.waitForSelector('dialog[open]'); await L.keyboard.press('Escape');
const pid2 = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k) && k !== 'polls/' + pid).slice(6);
await a.goto(base + 'r/#' + pid2); await a.waitForSelector('text=맞으신가요');
ok((await a.locator('main').innerText()).includes('김하늘님이 맞으신가요?'), 'next month link recognises the phone');
await a.getByRole('button', { name: '네' }).click(); await a.waitForSelector('table.cal');
await a.click('#sendbtn'); await a.waitForSelector('h1:has-text("답을 보냈어요")');
ok(!('roles' in store.get(`polls/${pid2}/responses/${ridA}`)), 'next month answer is a normal member answer');
await L.locator('button[data-fk=gather]').click(); await L.locator('#sheet').getByRole('button', { name: '이전 달' }).click(); await L.locator('#sheet [data-fk=shclose]').click(); await L.waitForFunction(() => document.getElementById('sheet').hidden);

/* 5. 합치기: 박바다 → 김하늘 */
const day = dates[3];
await L.evaluate(([to, from, d, d2]) => {
  const R = window.__rota, st = R.getState(), [cam, snd] = st.roles.map(r => r.id);
  st.plan[d] = { [snd]: [{ m: from, lock: true }] }; st.plan[d2] = { [cam]: [{ m: to, lock: false }] };
  st.published[st.month] = { assignments: { [d]: [{ role: '음향', memberId: from, name: '박바다' }] }, at: 1 };
}, [ridA, ridB, day, dates[4]]);
await tab('팀 관리'); if (!(await L.locator('.mrow').count())) await L.locator('button[data-fk^="tcard:"]').first().click();
await L.locator(`button[data-fk="medit:${ridB}"]`).click(); await L.locator('button[data-fk=mmerge]').click();
await L.screenshot({ path: '/tmp/selfjoin-merge-pick.png' });
await L.locator(`button[data-fk="merge:${ridA}"]`).click();
ok((await L.locator('dialog[open]').innerText()).includes('박바다님을 김하늘님으로 합칠까요? 박바다님의 답과 배정이 김하늘님에게 옮겨지고 박바다님은 명단에서 빠져요.'), 'merge confirm text');
ok((await L.locator('dialog[open] .btn.red').innerText()) === '합치기', 'merge button is red');
await L.screenshot({ path: '/tmp/selfjoin-merge.png' });
await L.locator('dialog[open] .btn.red').click();
s = await gs();
ok(s.members.length === 1 && s.members[0].id === ridA && !s.gone.length, 'source removed', s.members);
ok(JSON.stringify(s.off[ridA]) === JSON.stringify([dates[0], dates[1], dates[2]]) && !s.off[ridB], 'off days moved', s.off);
ok(Object.values(s.plan[day])[0][0].m === ridA && Object.values(s.plan[day])[0][0].lock && s.published[s.month].assignments[day][0].memberId === ridA && s.published[s.month].assignments[day][0].name === '김하늘', 'assignments and lock moved');
ok(!s.answered[s.month].includes(ridB) && !s.answerInfo[s.month][ridB] && s.alias[ridB] === ridA, 'answer marks moved');
ok(await until(() => !(ridB in pdoc().members)), 'poll members lose the source');
// 옛 폰이 또 보내면 남은 사람의 답이 돼요 (되살아나지 않아요)
await b.reload(); await b.waitForSelector('h1');
ok((await b.locator('main').innerText()).includes('박바다님이 맞으신가요?'), 'same link still knows the merged phone');
await b.getByRole('button', { name: '네' }).click(); await b.getByRole('button', { name: '고치기' }).click();
await b.locator(`[data-date="${dates[5] || dates[3]}"]`).click(); await b.click('#sendbtn'); await b.waitForSelector('h1:has-text("답을 보냈어요")');
ok(await until(async () => (await gs()).off[ridA].includes(dates[5] || dates[3])), 'old phone answer goes to the merged member');
ok((await gs()).members.length === 1, 'merged member is not re-created');

/* 6. 지운 팀원이 다시 보내면 팀장이 고르게 해요 */
const C = await phone(); await C.page.waitForSelector('#notlisted'); await C.page.click('#notlisted'); await C.page.fill('#regname', '지울사람'); await C.page.locator('[data-role="음향"]').click(); await C.page.click('#regnext'); await C.page.click('#sendbtn'); await C.page.waitForSelector('h1:has-text("답을 보냈어요")');
ok(await until(async () => (await gs()).members.length === 2), 'third person added');
const ridC = (await gs()).members.find(m => m.name === '지울사람').id;
await L.keyboard.press('Escape'); await tab('팀 관리'); if (!(await L.locator('.mrow').count())) await L.locator('button[data-fk^="tcard:"]').first().click();
await L.locator(`button[data-fk="medit:${ridC}"]`).click(); await L.locator('button[data-fk=mdel]').click(); await L.locator('dialog[open] .btn.red').click();
await C.page.getByRole('button', { name: '고치기' }).click(); await C.page.click('#sendbtn'); await C.page.waitForSelector('h1:has-text("답을 보냈어요")');
ok(await until(async () => !!((await gs()).pending[pid] || {})[ridC]) && (await gs()).members.length === 1, 'deleted member is not revived; shows as pending');

/* 7. 달이 바뀌면 표시가 없어져요 */
await L.clock.setFixedTime(new Date(2027, 0, 2, 12));
await tab('일정 취합'); await tab('팀 관리'); if (!(await L.locator('.mrow').count())) await L.locator('button[data-fk^="tcard:"]').first().click();
ok((await L.locator('.mrow .newm').count()) === 0, 'badge gone once the month changes');
await L.locator('button[data-fk=pback]').click(); ok((await L.locator('.tcard .newm').count()) === 0, 'card count gone too');

/* 8. 영어, 다크 */
const D = await phone({ colorScheme: 'dark' }); await D.page.waitForSelector('#notlisted'); await D.page.click('#notlisted');
await D.page.fill('#regname', '이새벽'); await D.page.locator('[data-role="카메라"]').click();
await sleep(300); await D.page.screenshot({ path: '/tmp/selfjoin-register-dark.png', fullPage: true });
store.docs.get('polls/' + pid).data.roles = ['Camera', 'Sound'];
const E = await phone({ locale: 'en-US' }); const e = E.page; await e.waitForSelector('#notlisted');
ok((await e.locator('#notlisted').innerText()) === "I'm not on the list", 'en: not-listed button');
await e.click('#notlisted'); await e.click('#regnext');
const chrome = async () => (await e.locator('main').innerText()).replace(/\[미디어팀\]/g, '').replace(/김하늘/g, '');
ok(!/[가-힣]/.test(await chrome()), 'en: registration has no Hangul', await chrome());
await e.screenshot({ path: '/tmp/selfjoin-register-en.png', fullPage: true });
await e.fill('#regname', '김하늘'); await e.locator('[data-role="Camera"]').click(); await e.click('#regnext'); await e.waitForSelector('#dupname');
ok(!/[가-힣]/.test(await chrome()), 'en: duplicate notice has no Hangul', await chrome());
await L.evaluate(() => { window.__rota.getState().members[0].joinedAt = Date.now(); window.__rota.setLang('en'); });
await L.locator('nav button[data-tab=people]').click(); if (!(await L.locator('.mrow').count())) await L.locator('button[data-fk^="tcard:"]').first().click();
ok((await L.locator('.mrow .newm').innerText()) === 'New', 'en: badge');
await L.locator('.mrow').first().click();
ok((await L.locator('dialog[open]').innerText()).length > 0, 'en: edit dialog opens');
await L.keyboard.press('Escape');
ok((await L.evaluate(() => [...window.__rota.missingKeys])).length === 0, 'en: no missing keys', await L.evaluate(() => [...window.__rota.missingKeys]));

ok(!store.violations.length, 'no store violations', store.violations);
for (const [n, p] of [['leader', L], ['a', a], ['b', b], ['c', C.page], ['dark', D.page], ['en', e]]) ok(!p.errs.length, 'no page errors: ' + n, p.errs);
await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
