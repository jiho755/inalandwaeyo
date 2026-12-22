import { chromium, startServer, makeStore, device, ok, summary, createTeam, closeDlg } from './harness.mjs';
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
// 팀원 추가 안내는 팀 상세에서만, 링크를 만든 뒤 추가한 팀원 안내, 삭제 문구, 확정 공유 글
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
  ok(!(await q.locator('#relink').count()), 'no relink hint right after making the link');
  await nav(q, '팀 관리'); if (!(await q.locator('#newMember').count())) await q.locator('.tcard', { hasText: '안내팀' }).click();
  await add('마루'); await nav(q, '일정 조율');
  ok((await q.locator('#relink').innerText()).includes('추가한 팀원도 이 링크에서 답할 수 있어요'), 'relink hint after adding a member');
  await q.reload(); await q.waitForSelector('.tsw'); await nav(q, '일정 조율');
  ok(await q.locator('#relink').count() === 1, 'relink hint survives reload');
  await q.locator('button[data-fk=dellink]').click(); await q.locator('dialog[open] .btn.fill').click();
  await q.locator('button[data-fk=mklink]').click(); await q.waitForSelector('dialog[open]'); await closeDlg(q);
  ok(!(await q.locator('#relink').count()), 'hint gone after remaking the link');
  const share = await q.evaluate(() => { const R = window.__rota, s = R.getState(); s.polls[s.month].status = 'confirmed'; return R.pollShareText(s.month); });
  ok(share.includes('배정이 나왔어요.\n링크에서 내 배정 날짜를 확인 후 캘린더 앱에 저장해주세요.'), 'confirmed link share text', share);
  await nav(q, '팀 관리'); if (!(await q.locator('button[data-fk=teamdel]').count())) await q.locator('.tcard', { hasText: '안내팀' }).click();
  await q.locator('button[data-fk=teamdel]').click();
  const dt = await q.locator('dialog[open]').innerText();
  ok(!dt.includes('되돌리기') && dt.includes('지울까요?'), 'team delete text without undo sentence', dt);
  ok(q.errs.length === 0, 'no errors', q.errs);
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
summary(); await browser.close(); srv.close();
