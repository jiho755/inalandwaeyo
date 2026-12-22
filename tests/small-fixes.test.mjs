import { chromium, startServer, makeStore, device, ok, summary, createTeam, closeDlg } from './harness.mjs';
const SHOT = '/home/claude/rota/shots16/'; (await import('node:fs')).mkdirSync(SHOT, { recursive: true });
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const d = await device(browser, makeStore(), { w: 360, h: 800 }), p = d.page;
await p.goto(base); await p.waitForSelector('.tsw');
await p.locator('nav button', { hasText: '설정' }).click();
ok(!(await p.locator('header.top').innerText()).includes('이날안돼요'), 'no app name under 설정', await p.locator('header.top').innerText());
await p.locator('nav button', { hasText: '일정 조율' }).click();
const rot = () => p.locator('button[data-fk=gather] svg').evaluate(e => getComputedStyle(e).transform);
await p.locator('button[data-fk=gather]').click(); await p.waitForTimeout(300);
const closed = await rot(); await p.locator('button[data-fk=gather]').click(); await p.waitForTimeout(300); const open = await rot();
ok(closed === 'none' && open !== 'none', 'arrow down when folded, up when open', closed + ' / ' + open);
const hrot = () => p.locator('button[data-fk=hand] svg').evaluate(e => getComputedStyle(e).transform);
const h0 = await hrot(); await p.locator('button[data-fk=hand]').click(); await p.waitForTimeout(300); const h1 = await hrot(); await p.locator('button[data-fk=hand]').click(); await p.waitForTimeout(300);
ok(h0 === 'none' && h1 !== 'none' && (await p.locator('button[data-fk=hand]').innerText()) === '설정' && (await p.locator('button[data-fk=gather]').innerText()) === '설정' && !(await p.locator('.disc').count()), 'both toggles are 설정 buttons with a turning chevron', h0 + ' / ' + h1);
ok((await p.locator('main').innerText()).includes('고른 요일이 매주 모이는 날이 돼요.'), 'weekly text');
ok((await p.locator('main').innerText()).includes('날짜 고르기') && (await p.locator('#gbody button[data-fk^="gd:"]').count()) === 31, 'date picker in 일정 조율');
await p.screenshot({ path: '/tmp/g.png' });

// 일정 조율: 문구, 굵게, 일요일 빨간색
const nav = (pg, t) => pg.locator('nav button', { hasText: t }).click();
const main = () => p.locator('main').innerText();
const weight = sel => p.locator(sel).first().evaluate(e => getComputedStyle(e).fontWeight);
const color = loc => loc.first().evaluate(e => getComputedStyle(e).color);
ok((await main()).includes('모이는 시간과 장소 (선택)') && !(await main()).includes('정하지 않아도 돼요. 팀원 달력에'), 'place heading (선택), hint gone');
ok(await weight('#deadlineLbl') === '700', 'deadline label bold');
await p.locator('button[data-fk=hand]').click();
ok(!(await main()).includes('일이에요') && !(await p.locator('button[data-fk=nextun]').count()), 'no count sentence / next-person button');
const red = 'rgb(179, 38, 30)';
ok(await color(p.locator('.sumrow .d .sun')) === red && await color(p.locator('.dbtn[aria-pressed=false] .a .sun')) === red, 'Sunday dates red in 일정 조율');
// 배정표: 팀원 넣기, 인원 조정 위·아래 간격
await nav(p, '배정표');
const g = await p.evaluate(() => { const c = document.querySelector('#daycard'), b = c.querySelector('[data-fk^="need:"]').getBoundingClientRect(); return [b.top - c.getBoundingClientRect().top - 1, c.querySelector('.role').getBoundingClientRect().top - b.bottom]; });
ok(Math.abs(g[0] - g[1]) <= 0.5, '인원 조정 spacing equal', g);
const pads = await p.evaluate(() => { const c = document.querySelector('#daycard'), r = c.getBoundingClientRect(), b = [...c.querySelectorAll('h3 > span, button, .rn, .slot')].map(e => e.getBoundingClientRect()); return [Math.min(...b.map(x => x.top)) - r.top - 1, r.right - 1 - Math.max(...b.map(x => x.right)), r.bottom - 1 - Math.max(...b.map(x => x.bottom)), Math.min(...b.map(x => x.left)) - r.left - 1]; });
ok(pads.every(v => Math.abs(v - 12) <= 0.5), 'day card: same inner space on all four sides', pads);
ok(await color(p.locator('#daycard h3 span.sun')) === red, 'Sunday red in day card');
// 팀 관리
await nav(p, '팀 관리');
ok((await p.locator('.tcard').first().locator('.tc-roles .dow').allInnerTexts()).join() === '접수,안내,촬영' && !/역할 /.test(await p.locator('.tcard').first().innerText()), 'roles shown as badges, no 역할 prefix');
const tl = await p.evaluate(() => { const s = document.querySelector('.top .sub').getBoundingClientRect(), c = document.querySelector('.tcard').getBoundingClientRect(); return [c.top - s.bottom, c.left - s.left]; });
ok(tl[0] <= 4.5 && Math.abs(tl[1]) <= 0.5, 'team count line close to the cards, same left edge', tl);
await p.locator('button[data-fk^="tcard:"]').first().click();
ok((await p.locator('main h2', { hasText: /^(팀 이름|역할 배정)$/ }).count()) === 2, '팀 이름 and 역할 배정 are h2');
ok(await p.locator('main h2', { hasText: '역할 배정' }).evaluate(e => getComputedStyle(e).marginTop) === '8px', '역할 배정 heading 8px lower');
ok((await p.locator('button[data-fk=teamdel]').innerText()) === '팀 삭제' && !(await main()).includes('새로 추가한 사람은'), '팀 삭제, hint gone');
await p.locator('#newRole').fill('새역할'); await p.locator('#newRole').press('Enter');
ok(!(await main()).includes('할 수 있는 사람이 아직 없어요'), 'no lack-of-person line');
ok(await p.evaluate(() => document.activeElement.id) === 'newRole', 'desktop keeps focus after adding');
await p.locator('button[data-fk^="medit:"]').first().click();
const gap = await p.evaluate(() => document.querySelector('dialog [data-fk=mdel]').getBoundingClientRect().top - document.querySelector('dialog .rolechips').getBoundingClientRect().bottom);
ok(Math.abs(gap - 24) <= 0.5 && (await p.locator('dialog [data-fk=mdel]').innerText()) === '삭제', '삭제 button, doubled gap', gap);
await p.keyboard.press('Escape');
await nav(p, '설정');
ok(!(await main()).includes('켜 두면 앱을 열 때'), 'no lock hint when off');

// 터치 기기: 키보드를 내리면 칸의 포커스가 풀리고, 다시 그려도 돌아오지 않아요
{
  const m = await device(browser, makeStore(), { w: 360, h: 800, touch: true }), q = m.page;
  await q.goto(base); await q.waitForSelector('.tsw');
  await nav(q, '팀 관리'); await q.locator('button[data-fk^="tcard:"]').first().click();
  const focused = () => q.evaluate(() => document.activeElement.id);
  const height = async v => { await q.setViewportSize({ width: 360, height: v }); await q.waitForTimeout(200); };
  const rerender = () => q.evaluate(() => window.__rota.setPref ? window.__rota.giveAllRoles() : null);
  await q.locator('#newMember').tap(); await height(450);        // 키보드 올라옴
  await rerender(); ok(await focused() === 'newMember', 'keyboard open: re-render keeps focus');
  await q.locator('#newMember').fill('새사람'); await q.locator('button[data-fk=addmember]').tap();
  ok(await focused() === 'newMember', 'keyboard open: continuous entry keeps focus');
  await height(800);                                             // 키보드 내림
  ok(await focused() !== 'newMember', 'keyboard closed: field blurred', await focused());
  await rerender(); ok(await focused() !== 'newMember', 'keyboard closed: re-render does not refocus');
  await q.locator('#newMember').fill('또한명'); await q.locator('#newMember').evaluate(e => e.blur()); await q.locator('button[data-fk=addmember]').tap();
  ok(await focused() !== 'newMember', 'keyboard closed: adding does not refocus');
  await q.locator('#newMember').tap(); ok(await focused() === 'newMember', 'tapping the field focuses again');
  ok(!m.page.errs.filter(e => !/403|Failed to load/.test(e)).length, 'no errors on touch', m.page.errs);
  await m.ctx.close();
}
// 팝업: 입력칸에 자동 포커스 없음, 임시 멤버 창 간격
await p.evaluate(() => { const s = window.__rota.getState(); s.temps.push({ id: 'tmp_qqqqqqqqqqqq', name: '손님9', month: s.month, dates: [], roleIds: [s.roles[0].id] }); });
await nav(p, '설정'); await nav(p, '팀 관리');
if (await p.locator('.tcard').count()) await p.locator('.tcard').first().click();
await p.locator('button[data-fk="tedit:tmp_qqqqqqqqqqqq"]').click(); await p.waitForTimeout(300);
ok(await p.evaluate(() => !/INPUT|TEXTAREA/.test(document.activeElement.tagName)), 'popup opens without focusing an input');
const gp = await p.evaluate(() => { const f = [...document.querySelectorAll('.dlg-in .fld')], last = [...document.querySelectorAll('.dlg-in .pick')].pop(), acts = document.querySelector('.dlg-acts'); const lab = f.find(e => e.textContent === '오는 날'), pick = document.querySelector('#tmpDates'); return [pick.getBoundingClientRect().top - lab.getBoundingClientRect().bottom, acts.getBoundingClientRect().top - last.getBoundingClientRect().bottom]; });
ok(gp[0] <= 8 && Math.abs(gp[1] - 36) <= 1, 'temp dialog: label close to its value, buttons 36px below', gp);
await p.keyboard.press('Escape');
// 긴 팝업: 위·아래 여백 같고, 가운데만 스크롤, 스크롤 막대 보임
await p.evaluate(() => { const s = window.__rota.getState(); s.weekdays = [0,1,2,3,4,5,6]; });
await nav(p, '설정'); await nav(p, '팀 관리');
if (await p.locator('.tcard').count()) await p.locator('.tcard').first().click();
await p.locator('button[data-fk="tedit:tmp_qqqqqqqqqqqq"]').click(); await p.waitForTimeout(300);
const lg = await p.evaluate(() => { const d = document.querySelector('#dlg').getBoundingClientRect(), t = document.querySelector('#dlgTitle').getBoundingClientRect(), a = document.querySelector('.dlg-acts').getBoundingClientRect(), sc = document.querySelector('.dlg-scroll'); return [t.top - d.top, d.bottom - a.bottom, sc.scrollHeight > sc.clientHeight, !document.querySelector('.dlg-bar').hidden, d.height <= innerHeight * 0.87]; });
ok(Math.abs(lg[0] - lg[1]) <= 1 && lg[2] && lg[3] && lg[4], 'long popup: same top/bottom padding, inner scroll, scroll bar ready', lg);
const op = () => p.locator('.dlg-bar').evaluate(e => +getComputedStyle(e).opacity);
ok(await op() === 0, 'scroll bar hidden while still');
await p.locator('.dlg-scroll').hover(); await p.mouse.wheel(0, 200); await p.waitForTimeout(250);
const mid = await op(); await p.waitForTimeout(1600); const end = await op();
ok(mid > 0.9 && end === 0 && await p.locator('.dlg-bar').evaluate(e => getComputedStyle(e).backgroundColor) === 'rgba(0, 0, 0, 0)', 'bar shows while scrolling, fades after stop, no track color', [mid, end]);
await p.keyboard.press('Escape');
// 다른 삭제 확인 버튼도 빨간색
await nav(p, '팀 관리'); if (await p.locator('.tcard').count()) await p.locator('.tcard').first().click();
await p.locator('button[data-fk=teamdel]').click(); await p.waitForTimeout(300);
ok(await p.locator('dialog[open] .btn.fill').evaluate(e => getComputedStyle(e).backgroundColor) === 'rgb(179, 38, 30)', 'team delete confirm is red');
await p.locator('dialog[open] .btn.ghost').click();
await p.locator('button[data-fk^="medit:"]').first().click(); await p.locator('button[data-fk=mdel]').click(); await p.waitForTimeout(300);
ok(await p.locator('dialog[open] .btn.fill').evaluate(e => getComputedStyle(e).backgroundColor) === 'rgb(179, 38, 30)', 'member delete confirm is red');
await p.locator('dialog[open] .btn.ghost').click();
// 팀 삭제 버튼은 화면 아래 (목록이 길면 끝)
ok(await p.evaluate(() => { const b = document.querySelector('button[data-fk=teamdel]'); return !!b.closest('.bottom-act') && b.getBoundingClientRect().width > 300; }), 'team delete at the bottom, full width');
// 팀 상세: ← 팀 목록은 왼쪽, 팀원 창 항목 이름은 값에 붙음
await nav(p, '팀 관리'); if (await p.locator('.tcard').count()) await p.locator('.tcard').first().click();
ok(await p.evaluate(() => { const b = document.querySelector('button[data-fk=pback]').getBoundingClientRect(); return b.left < 30 && b.width < 150; }), 'back to team list is left aligned');
await p.locator('button[data-fk^="medit:"]').first().click(); await p.waitForTimeout(300);
const mg = await p.evaluate(() => { const f = [...document.querySelectorAll('.dlg-in .fld')]; const a = f[0], b = f[1]; return [a.nextElementSibling.getBoundingClientRect().top - a.getBoundingClientRect().bottom, b.nextElementSibling.getBoundingClientRect().top - b.getBoundingClientRect().bottom, b.getBoundingClientRect().top - document.querySelector('#editName').getBoundingClientRect().bottom]; });
ok(mg[0] <= 7 && mg[1] <= 7 && mg[2] >= 19, 'member dialog: labels close to their fields', mg);
await p.keyboard.press('Escape');
// 팀원 추가 안내는 팀 상세에서만, 링크 칸 위 안내, 삭제 문구, 확정 공유 글
{
  const st = makeStore(), x = await device(browser, st, { w: 360, h: 800, user: { uid: 'u1', email: 'a@b.c' } }), q = x.page;
  await q.goto(base); await q.waitForSelector('.tsw');
  await createTeam(q, { name: '안내팀', roles: ['접수'], members: ['가람', '나래'] });
  const add = async n => { await q.locator('#newMember').fill(n); await q.locator('button[data-fk=addmember]').click(); };
  const body = () => q.locator('main').innerText();
  for (const [n, how] of [['다온', 'back'], ['라온', 'hw']]) {
    await add(n); ok((await body()).includes(n + ' 님을 추가했어요'), 'added note on the team screen');
    if (how === 'back') await q.locator('button[data-fk=pback]').click(); else await q.evaluate(() => window.__appBack());
    ok(!(await body()).includes('추가했어요') && await q.locator('.tcard').count() > 0, 'note not carried to the team list (' + how + ')');
    await q.locator('.tcard', { hasText: '안내팀' }).click();
    ok(!(await body()).includes('추가했어요'), 'and gone when coming back');
  }
  await nav(q, '일정 조율'); await q.locator('button[data-fk=mklink]').click(); await q.waitForSelector('dialog[open]'); await closeDlg(q);
  // 링크 칸 위 안내: 만든 직후에는 없고, 날짜·팀원이 바뀌면 보여요
  const HINT = '수정된 정보가 있습니다. 아래 링크를 복사한 후 단톡방에 다시 공유해주세요.';
  const stub = () => q.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });
  const hint = () => q.locator('#redohint').count();
  const top16 = () => q.locator('#linkbox').evaluate(e => e.getBoundingClientRect().top - e.previousElementSibling.getBoundingClientRect().bottom);
  const bline = () => q.evaluate(() => { const s = window.__rota.getState(); return s.polls[s.month].base; });
  const copyRow = async () => { await stub(); await q.locator('#linkbox').click(); await q.waitForFunction(() => window.__copied); return q.evaluate(() => window.__copied); };
  const change = fn => q.evaluate(fn).then(async () => { await nav(q, '배정표'); await nav(q, '일정 조율'); });
  ok(!(await hint()) && Math.abs(await top16() - 16) <= 0.5 && (await bline()).dates.length > 0, 'no hint right after making the link, link field keeps 16px');
  ok(!(await body()).includes('답을 불러오는 중'), 'no loading text');
  const extra = await q.evaluate(() => { const s = window.__rota.getState(); return s.month + '-' + ['04', '05'].find(d => new Date(s.month + '-' + d).getDay() !== 0); });
  await change(`(() => { const s = window.__rota.getState(); s.extra[s.month] = ['${extra}']; })()`);
  ok(await hint() === 1 && (await q.locator('#redohint').innerText()) === HINT && await q.locator('#redohint').evaluate(e => e.className === 'hint attn'), 'added date: hint shows');
  const hg = await q.evaluate(() => { const h = document.querySelector('#redohint').getBoundingClientRect(), a = document.querySelector('#redohint').previousElementSibling.getBoundingClientRect(), l = document.querySelector('#linkbox').getBoundingClientRect(); return [h.top - a.bottom, l.top - h.bottom]; });
  ok(Math.abs(hg[0] - 16) <= 0.5 && Math.abs(hg[1] - 8) <= 0.5, 'hint: 16px above, 8px to the link field', hg);
  await q.locator('#redohint').evaluate(e => e.scrollIntoView({ block: 'center' })); await q.waitForTimeout(3200); await q.screenshot({ path: SHOT + 'off-link-hint.png' });
  const c1 = await copyRow(), day = +extra.slice(8);
  ok(new RegExp('\n수정된 정보가 있어요\.\n추가된 날: \\d+/' + day + '\\(.\\)\nhttp').test(c1) && !c1.includes('새 팀원'), 'copied text lists the added date', c1);
  await q.waitForTimeout(300);
  ok(!(await hint()) && !(await body()).includes('복사했어요') && (await q.locator('#toast.on').filter({ hasText: '복사' }).count()) === 0, 'after copy: hint gone, no note, no toast', await body());
  ok(!(await copyRow()).includes('수정된 정보'), 'next copy has no change lines');
  await change(() => { const s = window.__rota.getState(); s.members.push({ id: 'm_new1', name: '다솜', roleIds: [] }); s.members.splice(0, 1); s.extra[s.month] = []; });
  ok(await hint() === 1, 'member change: hint shows');
  const c2 = await copyRow();
  ok(c2.includes('빠진 날: ') && c2.includes('\n새 팀원: 다솜\n빠진 팀원: 가람\n'), 'copied text lists members and removed date', c2);
  await q.waitForTimeout(2500); await q.reload(); await q.waitForSelector('.tsw'); await nav(q, '일정 조율'); await q.waitForSelector('#linkbox');
  ok(!(await hint()) && (await bline()).members.m_new1 === '다솜', 'reload keeps the baseline, no hint');
  await change(() => { const s = window.__rota.getState(); s.members[0].name = '새이름'; });
  ok(!(await hint()), 'rename is not a change');
  await change(() => { const s = window.__rota.getState(); delete s.polls[s.month].base; s.members.push({ id: 'm_new2', name: '마루', roleIds: [] }); });
  ok(!(await hint()), 'old link without a baseline: no hint');
  ok(!(await copyRow()).includes('수정된 정보') && !!(await bline()), 'first copy of an old link sets the baseline');
  // 배정표: 열린 링크가 있으면 보내기
  await q.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });
  await nav(q, '배정표');
  const send = q.locator('button[data-fk=plansendlink]');
  ok((await send.innerText()).trim() === '답 받는 링크 보내기' && !(await q.locator('button[data-fk=planmklink], button[data-fk=undo]').count()) && await send.evaluate(e => e.classList.contains('ghost') && e.classList.contains('wide')), 'send-link button on 배정표 (canShare false)', await body());
  ok(!(await q.locator('button[data-fk=share]').count()), 'no share button before any answer');
  await q.evaluate(() => window.scrollTo(0, 9999)); await q.waitForTimeout(3200); await q.screenshot({ path: SHOT + 'plan-send-link.png' });
  const expected = await q.evaluate(() => window.__rota.pollShareText(window.__rota.getState().month));
  await send.click(); await q.waitForFunction(() => window.__copied);
  ok(await q.evaluate(() => window.__copied) === expected && (await body()).includes('링크와 문구를 복사했어요'), 'copies the same text as 일정 조율');
  const ng = await q.evaluate(() => { const n = document.querySelector('#linknote'), b = document.querySelector('[data-fk=plansendlink]'); return [n.getBoundingClientRect().top - b.getBoundingClientRect().bottom, n.textContent]; });
  ok(ng[0] >= 5.5 && ng[0] <= 8.5 && ng[1].includes('복사했어요'), 'send note right below the button', ng);
  await q.locator('#linknote').evaluate(e => e.scrollIntoView({ block: 'center' })); await q.waitForTimeout(3200); await q.screenshot({ path: SHOT + 'plan-send-note.png' });
  await nav(q, '일정 조율'); await nav(q, '배정표'); ok(!(await q.locator('#linknote').count()), 'note cleared on the next action');
  // 링크가 없으면 만들기
  await nav(q, '일정 조율'); await q.locator('button[data-fk=dellink]').click(); await q.locator('dialog[open] .btn.fill').click(); await q.waitForSelector('button[data-fk=mklink]');
  await nav(q, '배정표');
  const mk = q.locator('button[data-fk=planmklink]');
  ok((await mk.innerText()).trim() === '답 받는 링크 만들기' && !(await send.count()), 'make-link button on 배정표');
  await q.evaluate(() => window.scrollTo(0, 9999)); await q.waitForTimeout(3200); await q.screenshot({ path: SHOT + 'plan-make-link.png' });
  await mk.click(); await q.waitForSelector('dialog[open]');
  ok((await q.locator('dialog[open] h2').innerText()) === '답 받는 링크 만들기', 'dialog title = button label');
  await closeDlg(q);
  ok(await send.count() === 1 && await q.locator('nav button[aria-current=page]').innerText() === '배정표', 'stays on 배정표, button becomes 보내기');
  // 공유를 마친 달에는 없어요
  const share = await q.evaluate(() => { const R = window.__rota, s = R.getState(); s.polls[s.month].status = 'confirmed'; return R.pollShareText(s.month); });
  await nav(q, '일정 조율'); ok(!(await q.locator('#redohint').count()) && await q.locator('#linkbox').evaluate(e => getComputedStyle(e).marginTop) === '16px', 'confirmed: no hint, link field keeps 16px');
  await nav(q, '배정표'); ok(!(await q.locator('button[data-fk=plansendlink], button[data-fk=planmklink]').count()), 'confirmed month: no link button');
  ok(share.includes('배정이 나왔어요.\n링크에서 내 배정 날짜를 확인 후 캘린더 앱에 저장해주세요.'), 'confirmed link share text', share);
  await nav(q, '팀 관리'); if (!(await q.locator('button[data-fk=teamdel]').count())) await q.locator('.tcard', { hasText: '안내팀' }).click();
  await q.locator('button[data-fk=teamdel]').click();
  const dt = await q.locator('dialog[open]').innerText();
  ok(!dt.includes('되돌리기') && dt.includes('지울까요?'), 'team delete text without undo sentence', dt);
  ok(q.errs.length === 0, 'no errors', q.errs);
  await x.ctx.close();
}
// 배정표 링크 만들기: 예시 팀에는 없고, 로그인 전이면 로그인한 뒤 배정표에서 이어져요
{
  const x = await device(browser, makeStore(), { w: 360, h: 800 }), q = x.page;
  await q.goto(base); await q.waitForSelector('.tsw');
  ok(!(await q.locator('button[data-fk=planmklink], button[data-fk=plansendlink]').count()), 'sample team: no link button');
  await createTeam(q, { name: '로그인팀', roles: ['접수'], members: ['가람'] });
  await nav(q, '배정표'); await q.locator('button[data-fk=planmklink]').click();
  await q.evaluate(() => { window.__nextSignIn = { uid: 'u9', email: 'z@b.c' }; });
  await q.locator('dialog[open] button[data-fk=login-go]').click();
  await q.waitForSelector('dialog[open] button[data-fk=sharecopy]');
  ok((await q.locator('dialog[open] h2').innerText()) === '답 받는 링크 만들기' && await q.locator('nav button[aria-current=page]').innerText() === '배정표', 'after sign-in the link is made from 배정표');
  ok(q.errs.filter(e => !/403|Failed to load/.test(e)).length === 0, 'no errors', q.errs);
  await x.ctx.close();
}
// 팀 목록: 제목과 '0개 팀 · 00명' 사이 4px
await nav(p, '설정'); await nav(p, '팀 관리'); if (await p.locator('button[data-fk=pback]').count()) await p.locator('button[data-fk=pback]').click();
ok(await p.evaluate(() => { const h = document.querySelector('main .top h1').getBoundingClientRect(), s = document.querySelector('main .top .sub').getBoundingClientRect(); return Math.abs((s.top - h.bottom) - 4) <= 1; }), 'team list: subline 4px below the title');
// 인원 조정: 첫 줄 위에도 구분선, 구분선은 위아래 가운데
await nav(p, '배정표'); await p.locator('.cal-d.has, .cal-d').filter({ has: p.locator('.s') }).first().click().catch(() => {});
if (await p.locator('#daycard [data-fk^="need:"]').count()) {
  await p.locator('#daycard [data-fk^="need:"]').click(); await p.waitForTimeout(300);
  const nd = await p.evaluate(() => { const rows = [...document.querySelectorAll('.need-list .need-row')]; const cs = getComputedStyle(rows[0]); const a = rows[0].getBoundingClientRect(), b = rows[1].getBoundingClientRect(); return [cs.borderTopWidth, Math.round(b.top - a.bottom), cs.paddingTop === cs.paddingBottom]; });
  ok(nd[0] === '1px' && nd[1] === 0 && nd[2], 'need popup: divider above first row, centred dividers', nd);
  await p.keyboard.press('Escape');
}
// ✕로 날짜를 뺄 때도 배정된 사람이 있으면 먼저 물어봐요
await nav(p, '배정표');
{ const d = await p.evaluate(() => { const st = window.__rota.getState(); return Object.keys(st.plan).find(k => Object.values(st.plan[k]).some(a => a.some(x => x && x.m != null)) && k.startsWith(st.month)); });
  if (d) { await p.locator('button[data-fk="cal:' + d + '"]').click(); await p.locator('button[data-fk="rm:' + d + '"]').click(); await p.waitForTimeout(200);
    ok((await p.locator('dialog[open]').count()) === 1 && (await p.locator('dialog[open]').innerText()).includes('되돌릴 수 없어요'), '✕ on a date with people asks first');
    await p.locator('dialog[open] .btn.ghost').click(); } }
summary(); await browser.close(); srv.close();
