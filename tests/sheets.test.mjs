// 아래에서 올라오는 시트들: 날짜 상세, 모이는 날, 팀장이 직접 고치기, 설정의 고르기. 그리고 시트·드롭다운의 움직임
import { createTeam, chromium, startServer, makeStore, device, ok, summary, openDay, openSheet, closeSheet, sheetOpen } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const gs = p => p.evaluate(() => window.__rota.getState());
const NAMES = ['김서연', '이도윤', '박지우', '최민준'];
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const mk = async (o = {}) => {
  const d = await device(browser, makeStore(), { w: 390, h: 844, date: new Date(2026, 11, 17, 12), ...o }), p = d.page;
  await p.goto(base); await p.waitForSelector('.tsw'); await createTeam(p, { name: '운영팀', roles: ['접수', '안내'], members: NAMES }); return d;
};

/* ===== 날짜 상세 ===== */
{
  const { page: p } = await mk(); await tab(p, '배정표');
  ok((await p.locator('#daycard').count()) === 0 && (await p.locator('.cal-d[aria-pressed=true]').count()) === 0, 'day: nothing open and nothing marked at first');
  await openDay(p, '2027-01-03');
  ok((await p.locator('#shTitle').innerText()).replace(/\s/g, '') === '1월3일일' && (await fk(p, 'cal:2027-01-03').getAttribute('aria-pressed')) === 'true', 'day: titled with the date, marked on the calendar');
  ok(await p.evaluate(() => document.querySelector('.app').inert && document.activeElement.id === 'shTitle'), 'day: page behind cannot be used');
  // 자리 고르기 팝업은 시트 위에, 고르면 시트로 돌아와요
  await p.locator('.slot').first().click(); ok((await p.locator('dialog[open]').count()) === 1 && await sheetOpen(p), 'day: picker opens over the sheet');
  await p.locator('dialog[open] .cand').first().click();
  ok((await p.locator('dialog[open]').count()) === 0 && await sheetOpen(p) && (await p.locator('.slot:not(.empty)').count()) === 1, 'day: back on the sheet with the person in place');
  // 뒤로가기: 팝업 먼저, 그다음 시트
  await p.locator('.slot').nth(1).click(); await p.evaluate(() => window.__appBack()); const a = [await p.locator('dialog[open]').count(), await sheetOpen(p)];
  await p.evaluate(() => window.__appBack()); ok(a[0] === 0 && a[1] && !(await sheetOpen(p)) && (await p.locator('h1').innerText()) === '배정표', 'day: back key closes the popup, then the sheet');
  ok((await p.locator('.cal-d[aria-pressed=true]').count()) === 0 && await p.evaluate(() => !document.querySelector('.app').inert && document.activeElement.dataset.fk === 'cal:2027-01-03'), 'day: mark gone, focus back on the date');
  // 자동으로 채우기 안내는 시트 안에
  await openDay(p, '2027-01-03'); await fk(p, 'dayauto').click();
  ok((await p.locator('#sheet .note.pn').innerText()) === '빈자리 없이 채웠어요.' && (await p.locator('main .note.pn').innerText()) === '' && (await fk(p, 'dayauto').count()) === 0, 'day: result note shows on the sheet');
  await closeSheet(p); ok((await p.locator('main .note.pn').innerText()) === '', 'day: note is gone after closing');
  // 배정된 날 삭제: 묻고, 지우면 시트도 닫혀요
  await openDay(p, '2027-01-03'); ok((await fk(p, 'rm:2027-01-03').innerText()) === '날짜 삭제', 'day: delete is a labelled button');
  await fk(p, 'rm:2027-01-03').click(); await p.locator('dialog[open] .btn.ghost').click(); ok(await sheetOpen(p), 'day: cancel keeps the sheet');
  await fk(p, 'rm:2027-01-03').click(); await p.locator('dialog[open] button.red').click();
  ok(!(await sheetOpen(p)) && (await fk(p, 'cal:2027-01-03').getAttribute('class')).includes('free'), 'day: deleting the date closes the sheet');
  // 모이는 날이 아닌 날: 추가하면 그 자리에서 배정으로 바뀌어요
  await fk(p, 'cal:2027-01-05').click(); await p.waitForSelector('#sheet.on'); ok((await p.locator('#sheet .btn.primary').innerText()) === '이 날 추가', 'day: other dates offer to add');
  const h0 = await p.evaluate(() => document.getElementById('sheet').offsetHeight); await fk(p, 'addday').click();
  ok(await sheetOpen(p) && (await p.locator('#sheet .slot').count()) === 2 && (await p.evaluate(() => document.getElementById('sheet').offsetHeight)) > h0 && (await p.locator('#sheet .note.pn').innerText()).startsWith('1월 5일을 추가했어요'), 'day: becomes the day after adding, taller');
  // 다른 탭으로 보내는 알림이 오면 시트는 닫혀요
  await p.evaluate(() => window.__openTab('off')); ok(!(await sheetOpen(p)) && (await p.locator('h1').innerText()) === '일정 취합' && await p.evaluate(() => !document.querySelector('.app').inert), 'opening a tab from a notice closes the sheet');
  ok(p.errs.length === 0, 'day: no errors', p.errs);
}

/* ===== 일정 취합: 한 줄에 이름과 설정값 ===== */
for (const [w, h, font] of [[390, 844, 'm'], [320, 640, 'x']]) {
  const { page: p } = await mk({ w, h }); const n = w + ': '; await p.evaluate(f => window.__rota.setPref('font', f), font); await tab(p, '일정 취합');
  const row = k => fk(p, k).evaluate(e => { const r = e.getBoundingClientRect(), l = e.querySelector('.sl').getBoundingClientRect(), v = e.querySelector('.sv').getBoundingClientRect(), last = getComputedStyle(e.querySelector('.sv')); return { arrow: e.querySelectorAll('svg').length, gapR: Math.round(r.right - v.right), pad: Math.round(parseFloat(getComputedStyle(e).paddingRight)), align: last.textAlign, over: e.scrollWidth > e.clientWidth + 1 || l.right > v.left, h: r.height }; });
  for (const k of ['gather', 'hand', 'offdays']) { const r = await row(k); ok(!r.arrow && Math.abs(r.gapR - r.pad) <= 1 && r.align === 'right' && !r.over && r.h >= 44, n + k + ': no arrow, value on the right', r); }
  ok((await p.locator('#gsum').innerText()).replace(/\s+/g, ' ') === '2027년 1월 · 매주 일요일 · 시간과 장소 없음' && (await fk(p, 'hand').innerText()).includes('0/4명 답함') && (await fk(p, 'offdays').innerText()).includes('없음'), n + 'values', await p.locator('#gsum').innerText());
  // 모이는 날
  await openSheet(p, 'gather'); ok((await p.locator('#shTitle').innerText()) === '모이는 날' && (await p.locator('#gbody .wk .chip').count()) === 7, n + 'gather sheet');
  await fk(p, 'wd:3').click(); ok(await sheetOpen(p) && (await fk(p, 'wd:3').getAttribute('aria-pressed')) === 'true', n + 'weekday changes in place');
  await p.evaluate(() => { document.querySelector('.sh-scroll').scrollTop = 200; }); const y = () => fk(p, 'gd:2027-01-19').evaluate(e => Math.round(e.getBoundingClientRect().top));
  const y0 = await y(); await fk(p, 'gd:2027-01-19').click(); ok((await y()) === y0 && (await fk(p, 'gd:2027-01-19').getAttribute('aria-pressed')) === 'true', n + 'tapped date stays where it was', [y0, await y()]);
  await p.locator('#tStart').fill('14:00'); await p.locator('#tEnd').fill('16:00');
  // 적던 장소는 바로 닫아도 저장돼요
  await p.locator('#place').click(); await p.keyboard.type('2층'); await p.keyboard.press('Escape'); await sleep(80);
  ok(!(await sheetOpen(p)) && (await gs(p)).place === '2층' && (await p.locator('#gsum').innerText()).includes('2층') && (await p.locator('#gsum').innerText()).includes('14:00–16:00'), n + 'typed place is saved when the sheet closes', await p.locator('#gsum').innerText());
  // 직접 고치기
  await openSheet(p, 'hand'); await p.locator('#sheet .dbtn').first().click(); ok(await sheetOpen(p) && (await p.locator('#sheet .dbtn[aria-pressed=true]').count()) === 1, n + 'hand: marks a day');
  await closeSheet(p); ok((await fk(p, 'hand').innerText()).includes('1/4명 답함') && (await fk(p, 'offdays').innerText()).includes('1명'), n + 'values follow');
  // 이미 배정된 사람이면 안내와 배정표로 가기: 그 날이 바로 열려요
  const [mid, d] = await p.evaluate(() => { const R = window.__rota; R.fillMonth(); const s = R.getState(), d = R.monthDates(s, s.month)[1]; return [Object.values(s.plan[d])[0][0].m, d]; });
  await openSheet(p, 'hand'); await fk(p, 'sel:' + mid).click(); if ((await fk(p, 'off:' + d).getAttribute('aria-pressed')) === 'false') await fk(p, 'off:' + d).click();
  ok((await p.locator('#sheet .onote.attn').count()) === 1 && (await p.locator('main .onote').count()) === 0 && await fk(p, 'goplan').evaluate(e => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }), n + 'warning is on the sheet and in view', [await p.locator('#sheet .onote.attn').count(), await p.locator('main .onote').count(), await fk(p, 'goplan').evaluate(e => [e.getBoundingClientRect().top, e.getBoundingClientRect().bottom, innerHeight])]);
  await fk(p, 'goplan').click(); await p.waitForSelector('#sheet.on #daycard'); ok((await p.locator('#shTitle').innerText()).includes(+d.slice(8) + '일'), n + '배정표로 가기 opens that day');
  ok(p.errs.length === 0, n + 'no errors', p.errs);
}

/* ===== 설정 ===== */
{
  const { page: p } = await mk(); await tab(p, '설정');
  await p.waitForTimeout(200);   // 저절로 다시 그리는 것이 끝난 뒤에 재요
  for (const k of ['s-theme', 's-font', 's-start', 's-lang']) ok(await fk(p, k).evaluate(e => { const v = e.querySelector('.sv').getBoundingClientRect(), r = e.getBoundingClientRect(); return !e.querySelector('svg') && Math.abs(r.right - v.right - parseFloat(getComputedStyle(e).paddingRight)) <= 1; }), 'settings ' + k + ': no arrow, value at the right edge');
  ok((await fk(p, 's-lock').locator('svg').count()) === 1, 'settings: other rows keep the arrow');
  await fk(p, 's-font').click(); ok(await sheetOpen(p) && (await p.locator('dialog[open]').count()) === 0 && (await p.locator('#sheet .cand[aria-pressed=true]').innerText()).includes('보통'), 'font: opens as a sheet');
  await fk(p, 'opt:l').click(); ok(!(await sheetOpen(p)) && (await fk(p, 's-font').innerText()).includes('크게') && await p.evaluate(() => document.documentElement.dataset.font === 'l'), 'font: choosing applies and closes');
  await fk(p, 's-lang').click(); await fk(p, 'opt:en').click(); await p.waitForFunction(() => document.querySelector('h1').innerText === 'Settings').catch(() => {}); ok((await p.locator('h1').innerText()) === 'Settings' && !(await sheetOpen(p)), 'language: applies and closes');
  ok(p.errs.length === 0, 'settings: no errors', p.errs);
}

/* ===== 움직임 ===== */
{
  const { page: p } = await mk({ motion: true });
  await createTeam(p, { name: '공연팀', roles: ['접수'], members: NAMES.slice(0, 2), reset: false }); await tab(p, '배정표');
  const trace = (sel, act, how, ms = 650) => p.evaluate(([sel, act, how, ms]) => new Promise(r => { const out = [], t0 = performance.now(); document.querySelector(act).click(); const f = () => { const e = document.querySelector(sel); out.push([performance.now() - t0, !e || e.hidden ? null : how === 'top' ? e.getBoundingClientRect().top : getComputedStyle(e).clipPath === 'none' ? 0 : (m => m ? +m[1] : 0)(/([\d.]+)%/.exec(getComputedStyle(e).clipPath))]); if (performance.now() - t0 < ms) requestAnimationFrame(f); else r(out); }; requestAnimationFrame(f); }), [sel, act, how, ms]);
  const at = (tr, t) => tr.reduce((a, b) => Math.abs(b[0] - t) < Math.abs(a[0] - t) ? b : a)[1];
  let tr = await trace('#sheet', '.cal-d:not(.free)', 'top'), end = tr[tr.length - 1][1], vh = 844;
  ok(at(tr, 20) > vh - 60 && at(tr, 100) < at(tr, 20) && at(tr, 300) - end < 40 && at(tr, 300) - end >= 1 && tr.every((x, i) => !i || x[1] <= tr[i - 1][1] + 0.5), 'sheet rises and settles gently', [at(tr, 20), at(tr, 100), at(tr, 300), end]);
  tr = await trace('#sheet', '[data-fk=shclose]', 'top', 450);
  ok(at(tr, 60) - end < 60 && at(tr, 200) > at(tr, 60) + 40 && tr[tr.length - 1][1] === null, 'sheet speeds up as it leaves', [at(tr, 60), at(tr, 200)]);
  tr = await trace('.tdrop', '.tsw', 'clip', 500);
  ok(at(tr, 20) > 80 && at(tr, 120) < 70 && at(tr, 120) > 5 && tr[tr.length - 1][1] === 0, 'team list unfolds', [at(tr, 20), at(tr, 120)]);
  // 펼친 채 화면을 새로 그려도 다시 펼쳐지지 않아요
  await p.evaluate(() => window.__rota.setPref('theme', 'light')); ok(await p.locator('.tdrop').evaluate(e => getComputedStyle(e).animationName) === 'none', 'redraw does not replay it');
  await p.keyboard.press('Escape'); ok(await p.evaluate(() => { const g = document.querySelector('.tdrop.out'); return !!g && g.inert && !g.querySelector('[data-fk]') && document.querySelector('.tsw').getAttribute('aria-expanded') === 'false'; }), 'folds away as a picture only'); await sleep(260); ok((await p.locator('.tdrop').count()) === 0, 'gone after folding');
  // 닫히는 중에 바로 다시 열기
  await p.locator('.cal-d:not(.free)').first().click(); await sleep(550); await p.locator('[data-fk=shclose]').click(); await sleep(60); await p.evaluate(() => document.querySelectorAll('.cal-d:not(.free)')[1].click()); await sleep(700);
  ok(await sheetOpen(p) && (await p.locator('#shTitle').innerText()).includes('10일') && await p.evaluate(() => Math.abs(document.getElementById('sheet').getBoundingClientRect().bottom - innerHeight) < 1), 'reopening while closing works');
  ok(p.errs.length === 0, 'motion: no errors', p.errs);
}
/* ===== 키보드: 장소 칸을 누르면 시트는 제자리에 있고 칸만 한 방향으로 올라와요 ===== */
for (const steps of [[480], [780, 660, 540, 480]]) {
  const { page: p } = await mk({ motion: true, touch: true }); await tab(p, '일정 취합'); await openSheet(p, 'gather'); await sleep(700); const n = 'keyboard (' + steps.length + ' steps): ';
  await p.evaluate(() => { const s = document.querySelector('.sh-scroll'); s.scrollTop = 9999; window.__tr = []; const f = () => { const r = document.getElementById('place').getBoundingClientRect(); window.__tr.push([Math.round(document.getElementById('sheet').getBoundingClientRect().top), Math.round(r.top)]); window.__raf = requestAnimationFrame(f); }; f(); });
  await p.locator('#place').tap(); await sleep(100); for (const h of steps) await p.setViewportSize({ width: 390, height: h }); await sleep(900);
  const r = await p.evaluate(() => { cancelAnimationFrame(window.__raf); const t = window.__tr, b = document.getElementById('place').getBoundingClientRect(); return { tops: [...new Set(t.map(x => x[0]))], back: t.filter((x, i) => i && x[1] > t[i - 1][1] + 1).length, moved: new Set(t.map(x => x[1])).size, bottom: b.bottom, vh: innerHeight, on: document.activeElement.id }; });
  ok(r.tops.length === 1, n + 'the sheet does not jump', r.tops); ok(r.back === 0 && r.moved > 4, n + 'the field glides one way only', r); ok(r.bottom <= r.vh - 8 && r.bottom > r.vh - 60 && r.on === 'place', n + 'the field ends right above the keyboard', r);
  await p.setViewportSize({ width: 390, height: 844 }); await sleep(500); ok(await p.evaluate(t => { const s = document.getElementById('sheet').getBoundingClientRect(); return Math.round(s.top) === t && Math.abs(s.bottom - innerHeight) < 1; }, r.tops[0]), n + 'back to the same place when it goes away'); ok(p.errs.length === 0, n + 'no errors', p.errs);
}
/* 움직임 줄이기를 켠 폰에서는 바로 열리고 닫혀요 */
{
  const { page: p } = await mk(); await tab(p, '배정표');
  ok(await p.evaluate(() => { document.querySelector('.cal-d:not(.free)').click(); const s = document.getElementById('sheet'); const a = Math.abs(s.getBoundingClientRect().bottom - innerHeight) < 1; document.querySelector('[data-fk=shclose]').click(); return a && s.hidden; }), 'reduced motion: no animation');
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
