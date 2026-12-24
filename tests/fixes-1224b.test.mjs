// 2026-12-24 두 번째 고침 모음: 공유 창 체크 위치, 팀원 고르기 창, 요청 취소 버튼, 결과 화면의 '대타 구해요', 작은 버튼 비율
import { chromium, startServer, makeStore, device, ok, summary, createTeam, openDay, openSheet, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' }, SHOT = '/tmp/f1224b-';
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const nav = async (p, t) => { await closeSheet(p); await p.locator('nav button', { hasText: t }).click(); };
const rect = l => l.evaluate(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; });
const css = (l, k) => l.evaluate((e, k) => getComputedStyle(e)[k], k);
const overflow = p => p.evaluate(() => {
  const wide = document.documentElement.scrollWidth - innerWidth;
  const clipped = [...document.querySelectorAll('button,.swh,.role .rn')].filter(e => e.offsetParent && !e.matches('.tsw,.linkrow') && (e.scrollWidth > e.clientWidth + 1) && getComputedStyle(e).overflow !== 'hidden').map(e => e.textContent.slice(0, 20));
  return { wide, clipped };
});

async function run(w, scheme, font) {
  const tag = `${w} ${scheme} ${font}`, shot = (p, n) => p.screenshot({ path: `${SHOT}${n}-${w}-${scheme}-${font}.png`, fullPage: true });
  const fits = async (p, n) => { const o = await overflow(p); ok(o.wide <= 0 && !o.clipped.length, `${tag}: no overflow/clipping: ${n}`, o); };
  const store = makeStore();
  const d = await device(browser, store, { w, h: 844, user: U, colorScheme: scheme }), L = d.page;
  await d.ctx.addInitScript(f => localStorage.setItem('rota.prefs.v1', JSON.stringify({ font: f })), font);
  await L.goto(base); await L.waitForSelector('nav button');
  await createTeam(L, { name: '미디어팀', roles: ['음향', 'CL3'], members: ['최지호', '권용수', '김민수', '이지영'] });
  await until(() => L.evaluate(() => window.__rota.sync.ready));
  await nav(L, '배정표');
  const t = await L.evaluate(() => {
    const R = window.__rota, s = R.getState(), m = s.month, dates = R.monthDates(s, m), id = n => s.members.find(x => x.name === n).id;
    const [a, b] = s.roles.map(r => r.id);
    dates.forEach(dt => { s.plan[dt] = { [a]: [{ m: id('최지호'), lock: true }], [b]: [{ m: id('김민수'), lock: true }, { m: id('이지영'), lock: false }] }; s.needBy[dt] = { [a]: 1, [b]: 2 }; });
    s.off[id('권용수')] = [dates[0]];
    s.answered[m] = s.members.map(x => x.id);
    return { dates, a, b, month: m, ids: Object.fromEntries(s.members.map(x => [x.name, x.id])) };
  });
  const [d0, d1, d2] = t.dates;
  await nav(L, '일정 취합'); await nav(L, '배정표');

  // 1. 공유 창: 체크가 입력 칸 바로 아래
  await fk(L, 'share').click(); await L.waitForSelector('dialog[open] #shareNote');
  const ta = await rect(L.locator('#shareNote')), box = await rect(L.locator('#shareKeep')), row = await rect(L.locator('label.chk')), btn = await rect(L.locator('dialog[open] .dlg-acts'));
  ok(box.y - ta.bottom >= 4 && box.y - ta.bottom <= 10 && Math.abs(box.x - ta.x) <= 1 && row.h >= 44 && btn.y - row.bottom >= 8, `${tag}: checkbox right under the textarea`, { gap: box.y - ta.bottom, dx: box.x - ta.x, row: row.h, below: btn.y - row.bottom });
  await L.locator('#shareNote').fill('10분 일찍 와 주세요'); ok(await fk(L, 'noteclear').isVisible(), `${tag}: clear-all shows with text`); await shot(L, 'share-note'); { const g = await L.evaluate(() => { const ta = document.querySelector('#shareNote').getBoundingClientRect(), lb = document.querySelector('label[for=shareNote]').getBoundingClientRect(), cb = document.querySelector('[data-fk=noteclear]').getBoundingClientRect(); return { lab: ta.top - lb.bottom, clr: ta.top - cb.bottom, ch: cb.height }; }); console.log('GAP', JSON.stringify(g)); ok(g.lab <= 5 && g.clr <= 5, `${tag}: note label sits close to the field`, g); }
  await fk(L, 'noteclear').click(); ok((await L.locator('#shareNote').inputValue()) === '' && !(await fk(L, 'noteclear').isVisible()), `${tag}: clear-all empties the note`);
  await shot(L, 'share');
  await L.keyboard.press('Escape'); await until(async () => !(await L.locator('dialog[open]').count()));
  await until(() => [...store.docs.keys()].some(k => /^polls\/[^/]+$/.test(k)));
  await sleep(2500);
  const pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).split('/')[1];

  // 2. 팀원 고르기 창
  await openDay(L, d0);
  await fk(L, `slot:${d0}:${t.b}:1`).click();
  const title = await L.locator('#dlgTitle').innerText();
  ok(title.endsWith('CL3') && !title.includes('번째'), `${tag}: title has no ordinal`, title);
  const order = await L.locator('dialog[open] .dlg-list > *').evaluateAll(e => e.map(x => x.classList.contains('offhead') ? '#' + x.textContent : (x.classList.contains('off') ? '-' : '+') + x.querySelector('.nm')?.textContent));
  const h = order.indexOf('#못 하는 날인 팀원선택은 가능합니다.');
  ok(h > 0 && order.slice(h + 1).join() === '-권용수' && order.slice(0, h).every(x => x[0] === '+') && order.length === 5, `${tag}: off-day member grouped at the bottom`, order);
  const off = fk(L, 'cand:' + t.ids['권용수']);
  const red = scheme === 'dark' ? 'rgb(255, 180, 171)' : 'rgb(179, 38, 30)';
  ok((await off.locator('.offline').innerText()) === '못 하는 날이에요' && (await css(off.locator('.offline'), 'color')) === red && !(await off.locator('.why', { hasText: '못 하는 날' }).count()), `${tag}: red line under the name`);
  ok((await fk(L, 'cand:' + t.ids['최지호']).innerText()).includes('같은 날 음향') && await off.isEnabled(), `${tag}: other-slot label kept, off member selectable`);
  // 못 하는 날인 팀원 카드도 다른 카드와 같은 모양, '이번 달 N번'은 카드 높이 가운데, '지난주에도 했어요'는 안 보여요
  const look = await L.evaluate(id => { const a = document.querySelector('dialog[open] .cand:not(.off):not([aria-pressed=true])'), o = document.querySelector('[data-fk="cand:' + id + '"]'), c = o.querySelector('.c'), cs = getComputedStyle;
    const cr = c.getBoundingClientRect(), nr = o.querySelector('.nm').getBoundingClientRect();
    return { same: cs(a).backgroundColor === cs(o).backgroundColor && cs(a).borderStyle === cs(o).borderStyle, mid: Math.abs((cr.top + cr.bottom) / 2 - (o.getBoundingClientRect().top + o.getBoundingClientRect().bottom) / 2) <= 2, last: /지난(주|번)에도 했어요/.test(document.querySelector('dialog[open]').textContent) }; }, t.ids['권용수']);
  ok(look.same && look.mid && !look.last, `${tag}: off card same style, count centred, no '지난주에도'`, look);
  await shot(L, 'slot');
  await off.click();
  const slot = fk(L, `slot:${d0}:${t.b}:1`);
  ok(await until(async () => (await slot.innerText()).includes('권용수') && (await slot.locator('.x').count()) === 1), `${tag}: chosen anyway, keeps the ! mark`);
  await slot.click(); await L.locator('dialog[open] button', { hasText: '비우기' }).click();

  // 3. 팀원 화면: 요청 만들기, 요청 취소 위치와 색
  const member = async name => {
    const m = await device(browser, store, { w, h: 844, colorScheme: scheme });
    await m.page.goto(base + 'r/#' + pid); await m.page.locator('.nm', { hasText: name }).click(); await m.page.waitForSelector('#dayinfo');
    return m.page;
  };
  await sleep(1500);
  const A = await member('최지호');
  const ask = async i => { await A.locator(`button[data-date="${t.dates[i]}"]`).click(); await A.locator('#cantbtn').click(); await A.locator('#mkswap').click(); await A.waitForSelector(`#dayinfo [data-act=cancel]`); };
  await ask(0); await ask(1); await ask(2);
  const cancel = A.locator('#dayinfo [data-act=cancel]'), info = await rect(A.locator('#dayinfo')), c = await rect(cancel);
  ok(info.right - c.right <= 24 && c.w < info.w / 2 && c.h >= 40 && (await css(cancel, 'color')) === red, `${tag}: 요청 취소 is right-aligned and red`, { info, c });
  await shot(A, 'mine-requester');
  await cancel.click();
  const yes = A.locator('#dayinfo [data-act=cancelyes]'), y = await rect(yes);
  ok(info.right - y.right <= 24 && y.w < info.w / 2 && (await css(yes, 'backgroundColor')) === red && (await yes.innerText()) === '확인' && y.x > (await rect(A.locator('#dayinfo .row.end button').first())).x, `${tag}: inline confirm on the right, red`, y);
  await yes.click();   // d2 요청은 취소
  const sid = (i) => t.dates[i].split('-').join('') + '_' + t.ids['최지호'] + '_음향';
  ok(await until(() => store.get(`polls/${pid}/swaps/${sid(2)}`).status === 'cancelled'), `${tag}: cancelled`);
  // d1 요청은 만료된 것으로
  store.docs.get(`polls/${pid}/swaps/${sid(1)}`).data.expiresAt = { $ts: Date.UTC(2026, 0, 1) };

  // 4. 다른 팀원의 결과 화면
  const B = await member('권용수');
  await B.waitForSelector('button.day.req');
  ok(!(await B.locator('#swlist').count()), `${tag}: no top card`);
  ok((await B.locator('button.day.req').evaluateAll(e => e.map(x => x.dataset.date))).join() === d0, `${tag}: calendar marker only on the active date`);
  for (const dt of [d1, d2]) { await B.locator(`button[data-date="${dt}"]`).click(); ok(!(await B.locator('#dayinfo').innerText()).includes('대타 구해요'), `${tag}: nothing for expired/cancelled ${dt}`); }
  await B.locator(`button[data-date="${d0}"]`).click();
  ok((await B.locator('#dayinfo').innerText()).includes('대타 구해요: 음향 · 최지호님'), `${tag}: day detail line`);
  await shot(B, 'mine-other');
  ok((await B.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `${tag}: member page no overflow`);
  const notes = await B.evaluate(async pid => { const F = window.__FB_OVERRIDE; const list = (await F.getDocs(F.collection({}, 'polls', pid, 'swaps'))).docs.length; let n; try { await F.getDocs(F.collection({}, 'polls', pid, 'swapNotes')); n = 'read'; } catch (e) { n = e.code; } return [list, n]; }, pid);
  ok(notes[0] === 3 && notes[1] === 'permission-denied', `${tag}: anonymous list of swaps works, swapNotes hidden`, notes);
  await B.locator('#dayinfo [data-act=view]').click();
  ok(await until(async () => (await B.locator('h1').innerText()) === '대타 요청' && B.url().endsWith('/s/' + encodeURIComponent(sid(0)))), `${tag}: 대타 요청 보기 opens the substitute screen`, B.url());
  await B.locator('a', { hasText: '배정 결과 보기' }).click();
  ok(await until(async () => (await B.locator('#dayinfo [data-act=view]').count()) === 1), `${tag}: back to the result without picking the name again`);
  await A.reload(); await A.locator('.btn', { hasText: '네' }).click();
  await A.waitForSelector('button.day.req'); await A.locator('#myonly').click();
  ok((await A.locator('dialog[open]').innerText()).includes('모집 중'), `${tag}: requester sees the status in 내 일정`);
  await A.locator('#mdclose').click();

  // 5. 작은 버튼 높이
  await nav(L, '일정 취합'); await nav(L, '배정표'); await L.waitForSelector('#swapcard');
  const rem = await L.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  const small = async (sel, label, max = 2.5) => {
    const hs = await L.locator(sel).evaluateAll(e => e.map(x => x.getBoundingClientRect().height));
    const top = Math.max(40, max * rem) + 1;
    ok(hs.length && hs.every(h => h >= 39.9 && h <= top), `${tag}: ${label} height 40..${Math.round(top)}`, hs);
  };
  for (const x of await L.locator('#swapcard .swhead[aria-expanded=false]').all()) await x.click();
  await small('#swapcard .swbody .btn', 'swap card buttons');
  await openDay(L, d0);
  await small('[data-fk=monthview], [data-fk^="need:"]', '한눈에 보기 / 인원 조정');
  await small('#daycard .slot:not(.bad)', 'name chips');
  const sr = await rect(L.locator('#swapcard .swrow').first()), last = await rect(L.locator('#swapcard .swrow').first().locator('.swbtns .btn').last());
  ok(sr.right - last.right <= 1, `${tag}: swap buttons aligned right`);
  if (await fk(L, 'republish').count()) { const h3 = await rect(L.locator('section.card h3', { hasText: '공유한 배정과 달라요' })), rb = await rect(fk(L, 'republish')); ok(rb.y >= h3.bottom - (font === 'm' ? 12 : 0), `${tag}: republish button clear of the title`, { h3, rb }); }
  await fits(L, 'plan'); await shot(L, 'plan');
  await nav(L, '일정 취합');
  // 모이는 날·직접 고치기는 '설정' 접기 버튼이 아니라 줄을 눌러 시트로 열어요
  const rows = await L.locator('main [data-fk=hand], main [data-fk=gather]').evaluateAll(l => l.map(e => { const r = e.getBoundingClientRect(), v = e.querySelector('.sv').getBoundingClientRect(); return { h: r.height, arrow: !!e.querySelector('svg'), gap: r.right - v.right, pad: parseFloat(getComputedStyle(e).paddingRight) }; }));
  ok(rows.length === 2 && rows.every(x => x.h >= 44 && !x.arrow && Math.abs(x.gap - x.pad) <= 1.5), `${tag}: setting rows are touch sized, no arrow, value on the right`, rows);
  await small('#deadline, #deadlineTime', 'date/time inputs', 2.75);
  await openSheet(L, 'gather');
  await small('#tStart, #tEnd', 'time inputs in the sheet', 2.75);
  await fits(L, '모이는 날 시트');
  await openSheet(L, 'hand');
  const cols = await L.locator('.mgrid').evaluate(e => getComputedStyle(e).gridTemplateColumns.split(' ').length);
  ok(cols === (w >= 520 ? 4 : 3), `${tag}: tile columns`, cols);
  const th = await L.locator('.mgrid .chip, .dgrid .dbtn').evaluateAll(e => e.map(x => x.getBoundingClientRect().height));
  ok(th.every(h => h >= 44 && h <= (font === 'x' ? 5.2 : 3.4) * rem), `${tag}: tiles compact`, th);
  const cut = await L.locator('.mgrid .chip span, .dgrid .dlab, .dgrid .dlab > span').evaluateAll(e => e.filter(x => { const b = x.closest('button').getBoundingClientRect(), r = x.getBoundingClientRect(); return x.scrollWidth > x.clientWidth + 1 || r.left < b.left + 1 || r.right > b.right - 1; }).map(x => x.textContent));
  ok(!cut.length, `${tag}: nothing cut off in the tiles`, cut);
  await fits(L, '일정 취합'); await shot(L, 'off');
  ok(!L.errs.filter(e => !/permission-denied|gsi|accounts\.google/.test(e)).length && !store.violations.length, `${tag}: no errors`, [L.errs, store.violations]);
}
await run(390, 'light', 'm');
await run(412, 'dark', 'm');
await run(390, 'light', 'x');
await run(412, 'dark', 'x');
await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
