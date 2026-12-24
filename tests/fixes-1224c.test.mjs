// 2026-12-24 세 번째 고침 모음: 내 일정 팝업, 시간·장소, 삭제 버튼, 필터 인원 수, 대타 확인, 글자 수 정렬, 비밀번호 점, 요청 취소 버튼
import fs from 'node:fs';
import { chromium, startServer, makeStore, device, ok, summary, createTeam, openDay, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' }, SHOT = '/tmp/f1224c-';
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const nav = async (p, t) => { await closeSheet(p); await p.locator('nav button', { hasText: t }).click(); };
const rect = l => l.evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; });
const css = (l, k) => l.evaluate((e, k) => getComputedStyle(e)[k], k);
const closed = p => until(async () => !(await p.locator('dialog[open]').count()));
const overflow = p => p.evaluate(() => {
  const wide = document.documentElement.scrollWidth - innerWidth;
  const clipped = [...document.querySelectorAll('button')].filter(e => e.offsetParent && !e.matches('.tsw,.linkrow') && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'hidden').map(e => e.textContent.slice(0, 20));
  return { wide, clipped };
});
const META = '08:00–17:00 · 향군타워 16층';

async function run(w, scheme, font) {
  const tag = `${w} ${scheme} ${font}`, shot = (p, n) => p.screenshot({ path: `${SHOT}${n}-${w}-${scheme}-${font}.png` });
  const fits = async (p, n) => { const o = await overflow(p); ok(o.wide <= 0 && !o.clipped.length, `${tag}: no overflow/clipping: ${n}`, o); };
  const red = scheme === 'dark' ? 'rgb(255, 180, 171)' : 'rgb(179, 38, 30)';
  const isRed = async (l, name) => ok((await l.innerText()) === '삭제' && (await css(l, 'backgroundColor')) === red, `${tag}: ${name}: red 삭제`, [await l.innerText(), await css(l, 'backgroundColor')]);
  const store = makeStore();
  const d = await device(browser, store, { w, h: 844, user: U, colorScheme: scheme }), L = d.page;
  await d.ctx.addInitScript(f => localStorage.setItem('rota.prefs.v1', JSON.stringify({ font: f })), font);
  await L.goto(base); await L.waitForSelector('nav button');
  await createTeam(L, { name: '미디어팀', roles: ['음향', 'CL1'], members: ['최지호', '권용수', '김민수', '이지영'] });
  await until(() => L.evaluate(() => window.__rota.sync.ready));
  await nav(L, '배정표');
  const t = await L.evaluate(() => {
    const R = window.__rota, s = R.getState(), m = s.month, dates = R.monthDates(s, m), id = n => s.members.find(x => x.name === n).id;
    const [a, b] = s.roles.map(r => r.id);
    dates.forEach(dt => { s.plan[dt] = { [a]: [{ m: id('최지호'), lock: true }], [b]: [{ m: id('김민수'), lock: true }] }; s.needBy[dt] = { [a]: 1, [b]: 1 }; });
    s.answered[m] = s.members.map(x => x.id);
    s.members.find(x => x.name === '이지영').roleIds = [];
    s.members.find(x => x.name === '권용수').roleIds = [a, b];
    s.time = { start: '08:00', end: '17:00' }; s.place = '향군타워 16층';
    return { dates, a, b, month: m, ids: Object.fromEntries(s.members.map(x => [x.name, x.id])) };
  });
  await nav(L, '일정 취합'); await nav(L, '배정표');

  // 3. 시간·장소 (날짜 카드는 날짜를 누르면 올라오는 시트에 있어요)
  await openDay(L);
  ok((await L.locator('#daycard .gmeta').innerText()) === META, `${tag}: time/place on the day card`);
  await shot(L, 'daycard'); await fits(L, 'plan');
  await closeSheet(L); await fits(L, 'plan (sheet closed)');
  await fk(L, 'monthview').click(); await L.waitForSelector('dialog[open] .mvtable');
  ok((await L.locator('dialog[open] .mvmeta').innerText()) === META, `${tag}: time/place in the month dialog`);
  await shot(L, 'month');
  if (w === 390 && scheme === 'light' && font === 'm') {
    await L.evaluate(() => { const o = CanvasRenderingContext2D.prototype.fillText; window.__drawn = []; CanvasRenderingContext2D.prototype.fillText = function (s, ...a) { window.__drawn.push(s); return o.call(this, s, ...a); }; });
    const dl = L.waitForEvent('download'); await fk(L, 'mvsave').click(); const file = await dl; await file.saveAs(SHOT + 'month-image.png');
    ok(fs.statSync(SHOT + 'month-image.png').size > 5000 && await L.evaluate(m => window.__drawn.includes(m), META), `${tag}: PNG made, with the time/place line`);
  }
  await L.keyboard.press('Escape'); await closed(L);

  // 링크 만들기 (배정결과 공유)
  await fk(L, 'share').click(); await L.waitForSelector('dialog[open] #shareNote'); await L.keyboard.press('Escape'); await closed(L);
  await until(() => [...store.docs.keys()].some(k => /^polls\/[^/]+$/.test(k)));
  await sleep(2500);
  const pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).split('/')[1];

  // 1·2. 팀원 화면
  const member = async name => {
    const m = await device(browser, store, { w, h: 844, colorScheme: scheme });
    await m.ctx.addInitScript(f => { if (f !== 'm') document.addEventListener('DOMContentLoaded', () => { document.body.style.fontSize = '20px'; }); }, font);
    await m.page.goto(base + 'r/#' + pid); await m.page.locator('.nm', { hasText: name }).click(); await m.page.waitForSelector('#dayinfo');
    return m.page;
  };
  const A = await member('최지호');
  const txt = () => A.locator('main').innerText();
  ok(!(await txt()).includes('내가 맡은 자리') && !(await A.locator('.duty').count()) && (await A.locator('#icsbtn').count()) === 1, `${tag}: no 내가 맡은 자리 card, page save button kept`);
  const mb = await rect(A.locator('#myonly')), cal = await rect(A.locator('table.cal'));
  ok(mb.bottom <= cal.y && cal.right - mb.right <= 4 && mb.h >= 40 && mb.w < cal.w / 2, `${tag}: small right-aligned button above the calendar`, { mb, cal });

  // 8. 글자 수 가운데 (요청 만들기)
  await A.locator(`button[data-date="${t.dates[0]}"]`).click(); await A.locator('#cantbtn').click();
  const ib = await rect(A.locator('#reason')), cb = await rect(A.locator('#reasoncnt'));
  ok(Math.abs((ib.y + ib.h / 2) - (cb.y + cb.h / 2)) <= 1, `${tag}: counter centred on the input`, { ib, cb });
  await A.locator('.cntwrap').screenshot({ path: `${SHOT}counter-${w}-${scheme}-${font}.png` });
  await A.locator('#mkswap').click(); await A.waitForSelector('#dayinfo [data-act=cancel]');
  ok(!(await A.locator('#swlist').count()) && (await A.locator('button.day.req').count()) === 1, `${tag}: no top card, calendar dot stays`);

  // 10. 요청 취소 확인 버튼
  await A.locator('#dayinfo [data-act=cancel]').click();
  const no = A.locator('[data-act=cancelno]'), yes = A.locator('[data-act=cancelyes]'), n1 = await rect(no), y1 = await rect(yes);
  ok((await no.innerText()) === '취소' && (await yes.innerText()) === '확인' && n1.x < y1.x && Math.abs(n1.y - y1.y) < 2 && (await css(yes, 'backgroundColor')) === red, `${tag}: 취소 / red 확인`, { n1, y1 });
  await shot(A, 'cancel');
  await no.click();
  ok((await A.locator('#dayinfo [data-act=cancel]').count()) === 1, `${tag}: 취소 keeps the request`);

  // 1. 팝업
  await A.locator('#myonly').click();
  const md = A.locator('dialog[open]');
  ok((await md.locator('h2').innerText()) === '내 일정' && (await md.locator('.duty').count()) === t.dates.length, `${tag}: popup lists my dates`);
  ok((await md.locator('.duty .m').first().innerText()) === META && (await md.locator('.duty .d').first().innerText()).includes('음향') && (await md.locator('.duty .dow').count()) === t.dates.length, `${tag}: role, badge, time and place`);
  ok((await md.locator('.duty').first().innerText()).includes('모집 중') && (await md.locator('.tag').count()) === 1, `${tag}: my request chip`);
  ok((await md.locator('#mdics').count()) === 1 && (await md.locator('#mdclose').innerText()) === '닫기', `${tag}: popup buttons`);
  await shot(A, 'mine-popup'); await fits(A, 'popup');
  const dl = A.waitForEvent('download'); await md.locator('#mdics').click(); ok((await dl).suggestedFilename().endsWith('.ics') && await closed(A), `${tag}: popup saves the calendar file`);
  await A.locator('#myonly').click(); await A.keyboard.press('Escape'); ok(await closed(A), `${tag}: Esc closes`);
  await A.locator('#myonly').click(); await A.mouse.click(4, 4); ok(await closed(A), `${tag}: backdrop closes`);
  await A.locator('#myonly').click(); await A.locator('#mdclose').click(); ok(await closed(A), `${tag}: 닫기 closes`);
  const E = await member('이지영');
  await E.locator('#myonly').click();
  ok((await E.locator('dialog[open]').innerText()).includes('이번 달은 맡은 자리가 없어요.') && !(await E.locator('#mdics').count()), `${tag}: empty popup`);

  // 7. 대타 요청 화면
  const sid = [...store.docs.keys()].find(k => k.includes('/swaps/')).split('/')[3];
  const status = () => store.docs.get('polls/' + pid + '/swaps/' + sid).data.status;
  // 음향을 맡을 수 있는 팀원의 폰에서 열어요
  const can = store.docs.get('polls/' + pid).data.pool[t.dates[0]]['음향'];
  const who = ['이지영', '권용수'].find(n => can.includes(t.ids[n]));
  const C = await member(who);
  await C.goto(base + 'r/#' + pid + '/s/' + encodeURIComponent(sid)); await C.waitForSelector('#takebtn');
  ok((await C.locator('#takebtn').innerText()) === '제가 맡을게요' && (await C.locator('#notme').innerText()) === who + '님이 아니에요', `${tag}: 제가 맡을게요 + not-me link`);
  await C.locator('#takebtn').click();
  const ask = C.locator('dialog[open]');
  ok((await ask.locator('h2').innerText()) === '대타 확인' && (await ask.locator('.dlg-body').innerText()) === `최지호님 대신 ${who}님이 맡는 게 맞을까요?` && (await ask.locator('.row button').allInnerTexts()).join() === '취소,확인', `${tag}: confirm popup`);
  await shot(C, 'take'); await fits(C, 'take popup');
  await ask.locator('#askno').click(); await closed(C); await sleep(300);
  ok(status() === 'open', `${tag}: 취소 does nothing`);
  // 이름을 직접 적는 경로도 같은 팝업 하나
  await C.locator('#notme').click(); await C.locator('#myname').fill(who); await C.locator('#takebtn').click();
  ok((await C.locator('dialog[open] h2').innerText()) === '대타 확인' && !(await C.locator('#takenote').innerText()).includes('맞나요'), `${tag}: typed name uses the same popup`);
  await C.locator('#askyes').click();
  ok(await until(() => status() === 'pending') && await closed(C), `${tag}: 확인 accepts`);

  // 4·5. 삭제 버튼
  await L.bringToFront();
  await L.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await nav(L, '일정 취합'); await nav(L, '배정표');
  ok(await until(async () => (await L.locator('#swapcard').innerText()).includes('승인 대기'), 15000), `${tag}: leader sees the request`);
  await fk(L, `swno:${sid}`).click();
  await until(async () => (await fk(L, 'swclose:' + sid).count()) === 1 && await fk(L, 'swclose:' + sid).isEnabled());
  ok((await fk(L, 'swclose:' + sid).innerText()) === '닫기' && (await css(fk(L, 'swclose:' + sid), 'color')) === red, `${tag}: card button stays red 닫기`);
  await fk(L, 'swclose:' + sid).click();
  ok((await L.locator('#dlgTitle').innerText()) === '요청 닫기', `${tag}: title kept`);
  await isRed(L.locator('dialog[open] .dlg-acts .btn.fill'), 'close request'); await shot(L, 'close-request');
  await L.keyboard.press('Escape'); await closed(L);

  await nav(L, '일정 취합'); await fk(L, 'dellink').click();
  await isRed(L.locator('dialog[open] .dlg-acts .btn.fill'), 'delete link'); await L.keyboard.press('Escape'); await closed(L);

  // 6. 역할 필터
  await nav(L, '팀 관리'); await L.locator('button', { hasText: '미디어팀' }).first().click().catch(() => {});
  await L.waitForSelector('.rfilter');
  const chips = await L.locator('.rfilter .chip').allInnerTexts();
  ok(chips.join() === '전체,음향,CL1,역할 없음', `${tag}: chips without counts`, chips);
  const count = () => L.locator('.mcount').innerText();
  const rows = () => L.locator('.mrow').count();
  ok((await count()) === '4명', `${tag}: all count`);
  for (const [key, label] of [[t.a, '음향'], [t.b, 'CL1'], ['__none', '역할 없음']]) {
    await fk(L, 'rf:' + key).click();
    ok((await count()) === `${await rows()}명`, `${tag}: count follows ${label}`, await count());
  }
  await shot(L, 'filter'); await fits(L, 'filter');
  await fk(L, 'rf:all').click();
  await fk(L, 'teamdel').click(); ok((await L.locator('#dlgTitle').innerText()) === '팀 삭제', `${tag}: team title`);
  await isRed(L.locator('dialog[open] .dlg-acts .btn.fill'), 'delete team'); await L.keyboard.press('Escape'); await closed(L);
  // 검색 중이면 걸러진 수
  for (let i = 0; i < 12; i++) { await fk(L, 'newMember').fill('새사람' + i); await fk(L, 'addmember').click(); }
  await L.locator('#msearch').fill('새사람1');
  ok((await count()) === '3명', `${tag}: count follows the search`, await count());

  // 설정: 계정 삭제, 비밀번호 점
  await nav(L, '설정'); await fk(L, 'delacct').click();
  await L.locator('#delConfirm').fill('삭제');
  await isRed(L.locator('dialog[open] [data-fk=delgo]'), 'delete account'); await L.keyboard.press('Escape'); await closed(L);
  await fk(L, 's-lock').click();
  await L.waitForSelector('dialog[open] .dot');
  await L.locator('[data-fk=k1]').click();
  const dot = L.locator('dialog[open] .dot').nth(1), on = L.locator('dialog[open] .dot').first(), r = await rect(dot);
  const vars = await L.evaluate(() => { const c = v => { const e = document.createElement('i'); e.style.color = `var(${v})`; document.body.append(e); const x = getComputedStyle(e).color; e.remove(); return x; }; return { muted: c('--muted'), text: c('--text') }; });
  ok(r.w >= 8 && r.w <= 18 && (await css(dot, 'borderTopColor')) === vars.muted && parseFloat(await css(dot, 'borderTopWidth')) <= 1.5 && (await css(on, 'backgroundColor')) === vars.text, `${tag}: light PIN dots`, { r, w: await css(dot, 'borderTopWidth') });
  await shot(L, 'pin'); await L.keyboard.press('Escape');
  ok(!store.violations.length, `${tag}: no rule violations`, store.violations);
}

for (const [w, scheme, font] of [[390, 'light', 'm'], [412, 'dark', 'm'], [390, 'dark', 'x'], [412, 'light', 'x']]) await run(w, scheme, font);
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
