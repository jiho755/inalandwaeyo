// 2026-12-25 요청 13가지: 배정표 아래쪽 배치, 모이는 요일 기본값, 초기화 버튼, 뱃지, 팀 추가 화면, 비밀번호 화면
import { answerOne, createTeam, chromium, startServer, makeStore, device, ok, summary, openDay, openSheet, closeSheet, sheetOpen } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const tab = (p, t) => p.locator('nav button', { hasText: t }).click(), fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const gs = p => p.evaluate(() => window.__rota.getState());
const main = p => p.locator('main').innerText();
const rect = (p, sel) => p.locator(sel).first().evaluate(e => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top + scrollY, r: r.right, b: r.bottom + scrollY, w: r.width, h: r.height }; });
const NAMES = ['김서연', '이도윤', '박지우', '최민준'];
const open = async (o = {}) => { const d = await device(browser, makeStore(), { w: 390, h: 844, date: new Date(2026, 11, 17, 12), ...o }); await d.page.goto(base); await d.page.waitForSelector('.tsw'); return d; };

/* ===== 1·2. 새 팀은 요일이 비어 있고, 배정표 안내는 달력 아래 가운데 ===== */
for (const [w, h] of [[390, 844], [360, 740]]) {
  const { page: p } = await open({ w, h }); const n = w + ': ';
  await createTeam(p, { name: '새팀', roles: ['접수'], members: NAMES, weekdays: null });
  ok((await gs(p)).weekdays.length === 0, n + 'new team: no weekday by default');
  await tab(p, '배정표');
  const nav = await rect(p, '.mnav'), cal = await rect(p, '.cal'), box = await rect(p, '.empty-mid'), a = await rect(p, '.empty-mid p:nth-child(1)'), b = await rect(p, '.empty-mid p:nth-child(2)'), tabs = await rect(p, '#tabs'), lh = await p.locator('.empty-mid p').first().evaluate(e => { const c = getComputedStyle(e); return parseFloat(c.lineHeight) - parseFloat(c.fontSize); });
  ok(cal.t - nav.b < 40 && a.t > cal.b, n + 'calendar is at the top, the text is below it', [nav.b, cal.t, cal.b, a.t]);
  ok(Math.abs((a.t - cal.b) - (tabs.t - b.b)) <= 34 && Math.abs((a.l + a.r) / 2 - w / 2) < 1 && await p.locator('.empty-mid').evaluate(e => getComputedStyle(e).textAlign === 'center'), n + 'text is centred in the empty space', [a.t - cal.b, tabs.t - b.b]);
  ok(Math.abs((b.t - a.b) - lh) <= 3, n + 'gap between the two lines is doubled', [b.t - a.b, lh]);
  ok((await fk(p, 'monthview').count()) === 0 && await p.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1), n + 'no 한눈에 보기 without dates, nothing to scroll');
  await tab(p, '일정 취합'); await openSheet(p, 'gather'); ok((await p.locator('#gbody .wk [aria-pressed=true], #gdates [aria-pressed=true]').count()) === 0, n + 'nothing picked in 모이는 날');
  // 요일을 켜면 달력에 표시, 하나하나 다 빼면 요일도 꺼지고, 다시 켜면 모두 돌아와요
  await fk(p, 'wd:0').click(); const on = () => p.locator('#gdates [aria-pressed=true]').count(); ok((await on()) === 5, n + 'weekday on: 5 Sundays marked');
  for (const d of ['03', '10', '17', '24']) await fk(p, 'gd:2027-01-' + d).click();
  ok((await on()) === 1 && (await fk(p, 'wd:0').getAttribute('aria-pressed')) === 'true', n + 'one Sunday left: weekday still on');
  await fk(p, 'gd:2027-01-31').click(); ok((await on()) === 0 && (await fk(p, 'wd:0').getAttribute('aria-pressed')) === 'false' && (await p.locator('#gsum').innerText()).startsWith('2027년 1월 · 정해진 요일 없음'), n + 'every Sunday removed: weekday shows off too');
  await fk(p, 'wd:0').click(); ok((await on()) === 5 && (await fk(p, 'wd:0').getAttribute('aria-pressed')) === 'true', n + 'turning it on again brings all of them back', await on());
  await fk(p, 'wd:0').click(); ok((await on()) === 0, n + 'and off again');
  await fk(p, 'wd:3').click(); await fk(p, 'gd:2027-01-06').click(); await fk(p, 'mnext').click(); ok((await on()) === 4 && (await fk(p, 'wd:3').getAttribute('aria-pressed')) === 'true', n + 'next month keeps the weekday');
  ok(p.errs.length === 0, n + 'no errors', p.errs);
}

/* ===== 3·4·5. 초기화 버튼, 링크 만들기 간격, 받은 답 확인 ===== */
for (const [w, font] of [[390, 'm'], [320, 'x']]) {
  const { page: p } = await open({ w, h: 844 }); const n = w + ' ' + font + ': '; await createTeam(p, { name: '운영팀', roles: ['접수'], members: NAMES }); await p.evaluate(f => window.__rota.setPref('font', f), font); await tab(p, '일정 취합');
  const vis = k => fk(p, k).evaluate(e => getComputedStyle(e).visibility === 'visible');
  ok(!(await vis('dlclear')), n + 'deadline 초기화 hidden while empty');
  const y0 = (await rect(p, '#deadline')).t; await p.locator('#deadline').fill('2026-12-20'); await until(async () => (await gs(p)).deadline['2027-01']);
  const s = await rect(p, '[data-fk=dlclear] > span'), t = await rect(p, '#deadlineTime');
  ok(await vis('dlclear') && Math.abs(s.r - t.r) < 1 && t.t - s.b >= 0 && t.t - s.b < 10 && (await fk(p, 'dlclear').innerText()) === '초기화' && (await rect(p, '#deadline')).t === y0, n + 'deadline 초기화: right above the time, right-aligned, nothing shifts', [s, t]);
  await fk(p, 'dlclear').click(); ok(!(await gs(p)).deadline['2027-01'] && (await p.locator('#deadline').inputValue()) === '' && (await p.locator('#deadlineTime').inputValue()) === '' && !(await vis('dlclear')), n + 'deadline cleared');
  const f = await rect(p, '#deadline'), hint = await p.locator('main .hint', { hasText: '링크를 단톡방에' }).evaluate(e => { const r = e.getBoundingClientRect(); return { t: r.top + scrollY, b: r.bottom + scrollY }; }), mk = await rect(p, '[data-fk=mklink]');
  ok(Math.abs(hint.t - f.b - 36) <= 1.5 && mk.t - hint.b <= 5, n + 'link block 36px below the field, hint hugs the button', [hint.t - f.b, mk.t - hint.b]);
  const g = await rect(p, '[data-fk=gather]'), h1 = await p.locator('main h2', { hasText: '링크로 답 받기' }).evaluate(e => e.getBoundingClientRect().top + scrollY), h2 = await p.locator('main h2', { hasText: '받은 답 확인' }).evaluate(e => e.getBoundingClientRect().top + scrollY), hand = await rect(p, '[data-fk=hand]');
  ok(Math.abs((h2 - mk.b) - (h1 - g.b) - 6) <= 1 && hand.t > h2, n + '받은 답 확인: 6px further down than the heading above', [h1 - g.b, h2 - mk.b]);
  await openSheet(p, 'gather'); await p.locator('#tStart').fill('14:00'); ok(await vis('tclear'), n + 'time 초기화 shows with only a start'); await fk(p, 'tclear').click(); ok((await p.locator('#tStart').inputValue()) === '' && !(await vis('tclear')) && (await p.locator('#tEndErr').innerText()) === '', n + 'clears a half-entered time and its message');
  await p.locator('#tStart').fill('14:00'); await p.locator('#tEnd').fill('16:00'); await until(async () => (await gs(p)).time); const e1 = await rect(p, '#tStart'), e2 = await rect(p, '#tEnd'); ok(e1.t === e2.t, n + 'start and end stay on one line');
  await fk(p, 'tclear').click(); ok((await gs(p)).time === null && await sheetOpen(p), n + 'time cleared'); ok(p.errs.length === 0, n + 'no errors', p.errs);
}

/* ===== 6~11. 뱃지와 팀 추가 화면 ===== */
{
  const { page: p } = await open({ touch: true }); await tab(p, '팀 관리'); await fk(p, 'teamadd').click();
  ok((await main(p)).includes('지금 넣지 않아도 돼요. 일정 취합 시 답을 보내는 팀원들은 자동 등록돼요.'), 'team add: members hint');
  const y0 = (await rect(p, '#ntRole')).t; for (const r of ['접수', '음향']) { await p.locator('#ntRole').fill(r); await p.locator('#ntRole').press('Enter'); }
  ok((await rect(p, '#ntRole')).t === y0 && (await rect(p, '#ntRoleList')).t > (await rect(p, '#ntRole')).b, 'role rows are under the field, the field does not move');
  for (const m of NAMES) { await p.locator('#ntMember').fill(m); await p.locator('#ntMember').press('Enter'); }
  const bk = await rect(p, '[data-fk=ntbulk]'), nm = await rect(p, '[data-fk="ntmd:김서연"]'); ok(nm.t - bk.b >= 4 && nm.t - bk.b <= 10, 'name badges right under 여러 명 한꺼번에', nm.t - bk.b);
  const look = sel => p.locator(sel).first().evaluate(e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(), t = e.querySelector('span').getBoundingClientRect(), i = e.querySelector('svg').getBoundingClientRect(); return { h: r.height, fs: c.fontSize, rad: c.borderRadius, pad: c.paddingLeft, off: Math.abs((i.top + i.bottom) / 2 - (r.top + r.bottom) / 2), toff: Math.abs((t.top + t.bottom) / 2 - (r.top + r.bottom) / 2) }; });
  const b1 = await look('[data-fk^="ntmd:"]'); ok(b1.h === 36 && b1.fs === '16px' && b1.off < 0.6 && b1.toff < 0.6, 'badge: lower, same text size, X centred', b1);
  // 키보드가 올라와 있어도 넣은 역할이 보여요
  await p.locator('#ntRole').tap(); await p.setViewportSize({ width: 390, height: 480 }); await sleep(500); await p.keyboard.type('촬영'); await p.keyboard.press('Enter'); await sleep(100);
  ok(await p.locator('#ntRoleList .need-row:last-child').evaluate(e => { const r = e.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('.need-row') === e; }), 'the new role is visible above the keyboard');
  for (const r of ['방송', '안내', '주차']) { await p.keyboard.type(r); await p.keyboard.press('Enter'); await sleep(120); } { const v = await p.evaluate(() => { const L = document.querySelector('#ntRoleList .need-row:last-child').getBoundingClientRect(), f = document.querySelector('#ntRole').getBoundingClientRect(), at = (x, y) => document.elementFromPoint(x, y); return [at(L.left + 20, L.top + L.height / 2).closest('.need-row') === document.querySelector('#ntRoleList .need-row:last-child'), at(f.left + 20, f.top + f.height / 2).id, f.bottom <= L.top + 1]; }); ok(v[0] && v[1] === 'ntRole' && v[2], 'six roles, keyboard up: field and the newest role both visible', v); await p.screenshot({ path: '/tmp/kb-six.png' }); } for (const r of ['방송', '안내', '주차']) await p.locator(`button[aria-label="${r} 역할 빼기"]`).evaluate(e => e.click()); await p.setViewportSize({ width: 390, height: 844 });
  await fk(p, 'ntback').click(); ok((await p.locator('#dlgTitle').innerText()) === '만들던 팀 삭제' && (await p.locator('dialog[open] .dlg-scroll').innerText()).trim() === '만들던 팀을 삭제할까요?' && (await p.locator('dialog[open] .dlg-acts').innerText()).split(/\s+/).join() === '취소,삭제', 'leaving asks with the new words');
  await fk(p, 'nt-keep').click(); ok((await p.locator('#ntRoleList .need-row').count()) === 3, '취소 keeps the draft');
  await p.locator('#ntName').fill('새팀'); await fk(p, 'ntcreate').click(); await p.waitForSelector('#newRole');
  const b2 = await look('main [data-fk^="role:"]'); ok(['h', 'fs', 'rad', 'pad'].every(k => b1[k] === b2[k]) && b2.off < 0.6 && b2.toff < 0.6, 'team screen: same badge, pencil centred', [b1, b2]);
  ok((await rect(p, 'main [data-fk^="role:"]')).t > (await rect(p, '#newRole')).b, 'team screen: badges under the field'); ok(p.errs.length === 0, 'team add: no errors', p.errs);
}

/* ===== 12. 비밀번호 화면 ===== */
{
  const { page: p } = await open(); await tab(p, '설정');
  const see = () => p.evaluate(() => { const b = s => { const r = document.querySelector('dialog[open] ' + s).getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(x => Math.round(x * 10) / 10); }; const t = document.createRange(); t.selectNodeContents(document.querySelector('dialog[open] h2')); const q = t.getBoundingClientRect(); return { title: Math.round((q.top + q.bottom) / 2), lock: b('svg.big'), pad: b('.pad'), k1: b('.key'), cancel: b('.dlg-acts .btn'), fs: getComputedStyle(document.querySelector('dialog[open] h2')).fontSize }; });
  const pin = async (d = '1234') => { for (const c of d) await fk(p, 'k' + c).click(); await sleep(60); };
  const all = []; for (const f of ['m', 's', 'l', 'x']) { await p.evaluate(f => window.__rota.setPref('font', f), f); const y = await p.evaluate(() => { scrollTo(0, 9999); const v = scrollY; document.querySelector('[data-fk=s-lock]').click(); return v; }); all.push(JSON.stringify(await see())); await fk(p, 'pincancel').click(); await sleep(30); ok(await p.evaluate(y => !document.documentElement.classList.contains('pin') && Math.abs(scrollY - y) < 2, y), 'PIN ' + f + ': the page behind is as it was'); }
  ok(new Set(all).size === 1, 'PIN setup looks the same at every font size', all); const v = JSON.parse(all[0]);
  ok(v.fs === '24px' && Math.abs(v.title - v.lock[1] / 2) <= 8, 'title is 2pt bigger and centred above the lock', v); ok(v.pad[0] === v.cancel[0] && v.pad[2] === v.cancel[2] && Math.abs(v.k1[2] - (v.pad[2] - 20) / 3) < 0.5, 'keypad is as wide as 취소', v);
  await fk(p, 's-lock').click(); await pin(); await pin(); await until(async () => (await fk(p, 's-pin').count()) === 1);
  for (const k of ['s-pin', 's-lockoff']) { await fk(p, k).click(); const q = await see(); ok(q.fs === '24px' && q.pad[2] === v.pad[2] && Math.abs(q.title - q.lock[1] / 2) <= 8, k + ': same layout', q); await fk(p, 'pincancel').click(); }
  // 확인 → 새 비밀번호로 이어질 때도 크기가 그대로예요
  await fk(p, 's-pin').click(); await pin(); await until(async () => (await p.locator('dialog[open] .hint').innerText()).includes('새 비밀번호')); await sleep(60); ok((await see()).fs === '24px' && await p.evaluate(() => document.documentElement.classList.contains('pin')), 'second step keeps the size'); await p.keyboard.press('Escape'); await sleep(60);
  ok(await p.evaluate(() => !document.documentElement.classList.contains('pin')) && p.errs.length === 0, 'closing with Escape restores the font size', p.errs);
}

/* ===== 13. 배정표: 한눈에 보기는 달력 아래, 공유 상태와 버튼은 맨 아래 ===== */
{
  const { page: p } = await open(); await p.evaluate(() => { window.__nextSignIn = { uid: 'u1', email: 'leader@example.com' }; Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.resolve() }, configurable: true }); });
  await tab(p, '설정'); await fk(p, 'signin').click(); await until(async () => (await main(p)).includes('leader@example.com')); await createTeam(p, { name: '운영팀', roles: ['접수'], members: NAMES }); await tab(p, '배정표');
  const cal = await rect(p, '.cal'), mv = await rect(p, '[data-fk=monthview]'); ok(cal.t - mv.b >= 4 && cal.t - mv.b <= 14 && Math.abs(mv.r - cal.r) < 1, '전체 일정 보기 right above the calendar, right-aligned', [mv, cal]);
  const nav = await rect(p, '.mnav'); ok(Math.abs(mv.t - nav.b - 6) < 1, 'month name and the button sit close', mv.t - nav.b);
  await p.evaluate(() => window.__rota.fillMonth()); await answerOne(p); const tabs = await rect(p, '#tabs'); let sh = await rect(p, '[data-fk=share]'); ok(tabs.t - sh.b < 40 && tabs.t - sh.b >= 0 && sh.w === cal.w, 'share button at the very bottom', [tabs.t, sh]);
  await fk(p, 'share').click(); await p.waitForSelector('dialog[open]'); if (!(await p.locator('dialog[open] textarea').count())) { await p.locator('dialog[open] .btn.fill').click(); await until(async () => (await p.locator('dialog[open] textarea').count()) > 0); } await p.evaluate(() => window.__appBack());
  const order = async t => { const c = await p.locator('main .card', { hasText: t }).evaluate(e => { const r = e.getBoundingClientRect(); return [r.top + scrollY, r.bottom + scrollY]; }), s = await rect(p, '[data-fk=share]'); return { above: c[1] <= s.t && s.t - c[1] < 24, last: await p.evaluate(() => { const l = document.querySelector('main > div').lastElementChild; return l.classList.contains('planbot') && l.lastElementChild.dataset.fk === 'share'; }) }; };
  await until(async () => (await main(p)).includes('배정 결과를 공유했어요')); let o = await order('배정 결과를 공유했어요'); ok(o.above && o.last, '공유했어요 card sits right above the button', o);
  await openDay(p); await p.locator('.slot').first().click(); await p.locator('dialog[open] .cand[aria-pressed=false]').first().click(); await closeSheet(p); o = await order('공유한 배정과 달라요'); ok(o.above && o.last, '달라요 card sits right above the button', o);
  ok(p.errs.length === 0, 'plan: no errors', p.errs);
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
