import { createTeam, addRole, closeDlg, setTeamName, setGather, syncStatus, bulkAdd, openSheet, closeSheet, sheetOpen, chromium, startServer, makeStore, device, ok, summary, answerOne } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const SHOT = '/home/claude/rota/shots5/';
const store = makeStore();
const gs = p => p.evaluate(() => window.__rota.getState());
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const main = p => p.locator('main').innerText();
const keep = p => p.evaluate(() => JSON.stringify(window.__rota.getRoot()));
const back = async (p, snap, reopen) => { await closeSheet(p); await tab(p, '배정표'); await p.evaluate(x => window.__rota.setRoot(JSON.parse(x)), snap); await tab(p, '일정 취합'); if (reopen) await openSheet(p, 'hand'); };   // 되돌리기가 없어서 시험에서 직접 되돌려요
const NAMES = ['김서연', '이도윤', '박지우', '최민준', '정하은', '강현우', '윤서아', '조은우'];
const stubClip = p => p.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });
const shot = async (p, n) => { await p.evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: SHOT + n + '.png', fullPage: true }); };

const L = await device(browser, store, { date: new Date(2026, 11, 17, 12) }); const lp = L.page;
await lp.goto(base); await lp.waitForSelector('.sample'); await stubClip(lp);
await lp.evaluate(() => { window.__nextSignIn = { uid: 'u1', email: 'leader@example.com' }; });
await tab(lp, '설정'); await lp.locator('button[data-fk=signin]').click();
await until(async () => (await main(lp)).includes('leader@example.com'));
await createTeam(lp, { name: '운영팀', roles: ['접수'], members: NAMES });

/* 1. 링크 없음: 숫자 줄은 답이 하나라도 있을 때만 */
await tab(lp, '일정 취합');
let t = await main(lp);
ok(!/명 중 \d+명 답했어요/.test(t) && !/\bnull\b/.test(t), 'no link and no answer: no count line');
ok(t.indexOf('링크로 답 받기') >= 0 && t.indexOf('링크로 답 받기') < t.indexOf('날짜별로 못 하는 팀원') && t.indexOf('날짜별로 못 하는 팀원') < t.indexOf('팀장이 직접 고치기'), 'order: link, per-date, leader correction');
ok(!/카톡으로 받기|답장 붙여넣기|읽어 보기|적용하기|물어보기|답장 문구/.test(t) && (await lp.locator('main textarea').count()) === 0, 'removed sections are gone', [t.match(/카톡으로 받기|답장 붙여넣기|읽어 보기|적용하기|물어보기|답장 문구/), await lp.locator('main textarea').count()]);
ok(await lp.evaluate(() => !('askText' in window.__rota) && !('parseReplies' in window.__rota)), 'askText / parseReplies not exported');
ok((await lp.locator('button[data-fk=nudge]').count()) === 0, 'no nudge button without a link');
ok((await lp.locator('.chip.mc').count()) === 0 && !(await sheetOpen(lp)), 'leader correction closed by default');
const lbl = await lp.locator('main button[data-fk=hand] .sl').innerText(), val = await lp.locator('main button[data-fk=hand] .sv').innerText();
ok(lbl.trim() === '팀장이 직접 고치기' && val.trim() === '0/8명 답함' && (await lp.locator('main button[data-fk=hand] svg').count()) === 0, 'row: label, answered value, no arrow', [lbl, val]);
await openSheet(lp, 'hand');
ok((await lp.locator('#sheet').innerText()).includes('링크를 못 여는 분이 있거나 답을 고쳐야 할 때 써요.'), 'hint in the sheet');
ok((await lp.locator('#sheet .chip.mc').count()) === 8 && await sheetOpen(lp), 'opens to the member grid');
const r1 = await keep(lp);
await lp.locator('.chip.mc', { hasText: '김서연' }).click(); await lp.locator('.dbtn').first().click();
t = await main(lp);
ok(/8명 중 1명 답했어요/.test(t) && t.includes('아직 안 한 사람: ') && !t.includes('아직 안 한 사람: 김서연'), 'no link: count + unanswered list once an answer exists');
ok((await lp.locator('.chip.mc').count()) === 8 && await sheetOpen(lp), 'stays open after the action');
ok((await lp.locator('button[data-fk=undo-off]').count()) === 0 && !/되돌리기|초기화/.test(await main(lp) + await lp.locator('#sheet').innerText()), 'no undo/reset button on the off tab');
await shot(lp, 'a-nolink-light');
await back(lp, r1, true);
await closeSheet(lp); await tab(lp, '배정표'); await tab(lp, '일정 취합');
ok((await lp.locator('.chip.mc').count()) === 0 && !(await sheetOpen(lp)), 'collapsed again after leaving the tab');

/* 2. 링크 열림 + 안 한 사람 */
await lp.locator('#deadline').fill('2026-12-20');
await lp.locator('button[data-fk=mklink]').click(); await closeDlg(lp);
ok(await until(async () => !!(await gs(lp)).polls['2027-01']), 'link created');
const pid = (await gs(lp)).polls['2027-01'].id, link = await lp.locator('#linkbox').innerText();
const mids = (await gs(lp)).members.map(m => m.id);
const answer = async (name, idx) => { const d = await device(browser, store); const m = d.page; await m.goto(link); await m.waitForSelector('.nm'); await m.locator('.nm', { hasText: name }).click(); await m.waitForSelector('table.cal');
  const ds = await m.locator('button.svc').evaluateAll(b => b.map(x => x.dataset.date)); await m.locator(`[data-date="${ds[idx]}"]`).click(); await m.click('#sendbtn'); await m.waitForSelector('h1:has-text("답을 보냈어요")'); await d.ctx?.close?.(); };
for (const [n, i] of NAMES.slice(0, 6).map((n, i) => [n, i % 5])) await answer(n, i);
ok(await until(async () => /8명 중 6명 답했어요/.test(await main(lp))), 'count after 6 answers');
t = await main(lp);
ok((t.match(/\d+명 중 \d+명 답했어요/g) || []).length === 1 && !/링크로 \d+명이 답했어요/.test(t), 'exactly one count');
ok(t.includes('아직 안 한 사람: 윤서아, 조은우') && !/\bnull\b|undefined/.test(t), 'unanswered list, no stray null', t);
ok((await lp.locator('button[data-fk=nudge]').count()) === 1, 'nudge button shown (open, unanswered)');
await lp.locator('button[data-fk=nudge]').click();
ok(await until(async () => !!(await lp.evaluate(() => window.__copied))), 'nudge copied');
let nz = await lp.evaluate(() => window.__copied);
ok(nz === `[운영팀] 1월 답을 아직 못 받았어요.\n12/20(일) 오후 9시까지예요\n윤서아, 조은우님은 링크에서 안 되는 날을 골라 주세요.\n${link}`, 'nudge text with link', nz);
ok(!/[가-힣]+: \d/.test(nz) && !/\d+일/.test(nz.split('\n')[2]), 'no name: date wording');
const nt = async (date) => lp.evaluate(d => { const s = window.__rota.getState(); return d; }, date);
// deadline variants via nudgeText
for (const [dl, want] of [['2026-12-17', '오늘 오후 9시까지예요'], ['2026-12-10', '마감이 지났어요']]) {
  if (dl === '2026-12-10') { await lp.evaluate(() => { window.__rota.getState().deadline['2027-01'] = '2026-12-10'; }); await tab(lp, '배정표'); await tab(lp, '일정 취합'); }
  else { await lp.locator('#deadline').fill(dl); await lp.locator('#deadline').blur(); }
  const open = await lp.locator('button[data-fk=nudge]').count();
  const txt = await lp.evaluate(() => window.__rota.nudgeText());
  ok(txt.split('\n')[1] === want, 'deadline line: ' + want, txt);
  if (want === '마감이 지났어요') ok(open === 0, 'closed link: no nudge button');
}
await lp.locator('#deadline').fill('2026-12-20'); await lp.locator('#deadline').blur();
await shot(lp, 'b-open-light');
// leader correction while a link exists
await openSheet(lp, 'hand');
const r2 = await keep(lp);
await lp.locator('.chip.mc', { hasText: '윤서아' }).click(); await lp.locator('button', { hasText: '다 돼요' }).last().click();
ok(/8명 중 7명 답했어요/.test(await main(lp)), 'leader correction marks answered');
await back(lp, r2, true);
await lp.locator('.chip.mc', { hasText: '윤서아' }).click(); await lp.locator('button', { hasText: '다 돼요' }).last().click();
await lp.locator('.chip.mc', { hasText: '조은우' }).click(); await lp.locator('button', { hasText: '다 돼요' }).last().click();
t = await main(lp);
ok(t.includes('8명 모두 답했어요.') && (await lp.locator('button[data-fk=nudge]').count()) === 0, 'all answered: no nudge button');
ok(t.includes('아래 받은 답 확인 항목을 확인해 주세요. 날짜별로 못 하는 팀원이 있는 경우 알림이 표시됩니다.') && !/\bnull\b/.test(t), 'all answered: no "답 받는 중이에요", no stray null', t.slice(0, 200));
await closeSheet(lp); await shot(lp, 'c-all-light');

/* 3. 확정 */
await tab(lp, '배정표'); await lp.evaluate(() => window.__rota.fillMonth());
await answerOne(lp); await lp.locator('button[data-fk=share]').click();
const dlg = await lp.locator('dialog[open] button', { hasText: '공유하기' }).count(); if (dlg) await lp.locator('dialog[open] button', { hasText: '공유하기' }).click();
await until(async () => (await gs(lp)).polls['2027-01'].status === 'confirmed');
if (await lp.locator('dialog[open]').count()) { console.log('DLG', (await lp.locator('dialog[open]').innerText()).slice(0,200).replace(/\n/g,' | ')); await lp.keyboard.press('Escape'); }
await tab(lp, '일정 취합');
t = await main(lp);
ok(t.includes('배정 결과를 공유했어요') && (await lp.locator('button[data-fk=nudge]').count()) === 0, 'confirmed: no nudge');
await shot(lp, 'd-confirmed-light');
ok(lp.errs.length === 0, 'no console errors', lp.errs);

/* 4. 어두운 화면 */
const D = await device(browser, store, { colorScheme: 'dark', user: { uid: 'u1', email: 'leader@example.com' } }); const dp = D.page;
await dp.goto(base); await until(async () => (await dp.locator('.tsw .nm').innerText().catch(() => '')) === '운영팀', 12000); await sleep(500);
await tab(dp, '일정 취합'); await openSheet(dp, 'hand'); await sleep(300);
await shot(dp, 'e-dark');
const sw = await dp.evaluate(() => document.documentElement.scrollWidth); ok(sw <= 360, 'no horizontal scroll at 360', sw);
srv.close(); await browser.close(); process.exit(summary() ? 1 : 0);
