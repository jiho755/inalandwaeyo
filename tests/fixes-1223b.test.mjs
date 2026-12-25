// N1~N4, 한눈에 보기 S1~S5: 날짜·시간 칸 입력 보존, 누른 버튼 안 먹히기, 요일 고정, 표 머리글, 빈자리, 두 번 누르기, 영어 예시
import fs from 'node:fs';
import { chromium, startServer, makeStore, device, ok, summary, createTeam, openSheet, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], env: { ...process.env, LANG: 'C.UTF-8' } });
const gs = p => p.evaluate(() => window.__rota.getState());
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const tab = async (p, k) => { await closeSheet(p); await p.locator('nav button[data-tab=' + k + ']').click(); };
const HANGUL = /[가-힣]/;
async function dev(o = {}, font) {
  const d = await device(browser, makeStore(), o);
  if (font) await d.ctx.addInitScript(f => localStorage.setItem('rota.prefs.v1', JSON.stringify({ font: f })), font);
  await d.page.goto(base); await d.page.waitForSelector('.tsw');
  return d;
}
async function gather(o) {
  const { page: p, ctx } = await dev(o);
  await createTeam(p, { name: '입력팀', roles: ['접수'], members: ['가나'] });
  await tab(p, 'off');
  await openSheet(p, 'gather');
  return { p, ctx };
}
const saved = p => p.evaluate(() => window.__rota.setStatus('saved'));
const keys = async (p, s) => { for (const c of s) { await p.keyboard.press(c); await sleep(40); } };
// 시험 Chrome의 칸 순서: 시간은 시 · 분 · AM/PM, 날짜는 월 · 일 · 연. 포커스를 주면 첫 칸이에요
const hourField = (p, sel) => p.locator(sel).focus();

/* N1 · N4 시간 */
{
  const { p } = await gather();
  await hourField(p, '#tStart');
  await p.evaluate(() => { window.__node = document.querySelector('#tStart'); });
  await keys(p, '07');
  await saved(p); await sleep(100);
  ok(await p.evaluate(() => window.__node.isConnected), 'N1: no background re-render while typing a time');
  await keys(p, '30a');
  ok(await p.locator('#tStart').inputValue() === '07:30', 'N1: 07:30 typed into empty field survives setStatus', await p.locator('#tStart').inputValue());
  await p.locator('#shTitle').click(); await sleep(100);
  ok(await p.locator('#tStart').inputValue() === '07:30' && await p.evaluate(() => !window.__node.isConnected), 'N1: queued render runs after leaving the field');

  await p.locator('#tStart').fill('10:00'); await p.locator('#tEnd').fill('12:00'); await p.locator('#shTitle').click(); await sleep(100);
  ok((await gs(p)).time.start === '10:00', 'N4: setup 10:00');
  await hourField(p, '#tStart');
  await p.evaluate(() => { window.__node = document.querySelector('#tStart'); });
  await keys(p, '0745');
  ok((await gs(p)).time.start === '07:45', 'N4: typed 0745 over 10:00 is saved as 07:45', (await gs(p)).time);
  ok(await p.evaluate(() => window.__node.isConnected && document.activeElement === window.__node), 'N4: no re-render while focused');
  await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.locator('#shTitle').click(); await sleep(150);
  ok((await p.locator('#gsum').innerText()).includes('07:45–12:00'), 'N4: summary updates after blur', await p.locator('#gsum').innerText());

  // 고르기 창처럼 키를 누르지 않고 바뀌면 바로 저장하고 바로 그려요
  await p.locator('#tStart').fill('08:00'); await sleep(50);
  ok((await gs(p)).time.start === '08:00' && (await p.locator('#gsum').innerText()).includes('08:00'), 'N4: picker-style change saves and shows at once');

  /* N1 날짜 (마감 칸은 시트 밖, 화면에 있어요) */
  await closeSheet(p);
  await p.locator('#deadline').focus();
  await keys(p, '01'); await saved(p); await keys(p, '15'); await saved(p); await keys(p, '202'); await saved(p); await keys(p, '7'); await saved(p);
  ok(await p.locator('#deadline').inputValue() === '2027-01-15', 'N1: typed date survives setStatus', await p.locator('#deadline').inputValue());
  await p.locator('h1').first().click(); await sleep(150);
  ok((await gs(p)).deadline['2027-01'] === '2027-01-15T21:00', 'N4: typed date is saved', (await gs(p)).deadline);
  // 지난 날짜를 적으면 칸을 벗어날 때 되돌리고 알려요
  await p.locator('#deadline').focus(); await keys(p, '01152020');
  await p.locator('h1').first().click(); await sleep(150);
  ok((await gs(p)).deadline['2027-01'] === '2027-01-15T21:00' && await p.locator('#deadline').inputValue() === '2027-01-15' && (await p.locator('#deadlineErr').innerText()).includes('지난 시간'), 'N4: a past typed date is rejected on blur', [await p.locator('#deadline').inputValue(), (await gs(p)).deadline]);
  ok(p.errs.length === 0, 'N1: no errors', p.errs);
}

/* N3 마우스와 터치 */
for (const touch of [false, true]) {
  const mode = touch ? 'touch' : 'mouse';
  const { p } = await gather({ touch, w: 390, h: 844 });
  const press = async l => { for (let i = 0; ; i++) { try { await l.scrollIntoViewIfNeeded(); break; } catch (e) { if (i > 4) throw e; await sleep(80); } }   // 미뤄 둔 다시 그리기와 겹치면 한 번 더
    if (touch) await l.tap(); else await l.click(); };
  const type = async v => { await press(p.locator('#place')); await p.locator('#place').press('Control+a'); await p.keyboard.type(v); };
  const before = await fk(p, 'wd:3').getAttribute('aria-pressed');
  await type('회의실'); await press(fk(p, 'wd:3')); await sleep(150);
  ok(await fk(p, 'wd:3').getAttribute('aria-pressed') !== before && (await gs(p)).place === '회의실', mode + ': N3 weekday chip toggles and place saved', [(await gs(p)).place, await fk(p, 'wd:3').getAttribute('aria-pressed')]);
  const m = (await gs(p)).month;
  // 달 넘기기는 시트 안에 있어요. 적던 칸에서 X를 한 번 눌러 닫고 저장한 뒤, 다시 열어 다음 달을 눌러요
  await type('소망실'); await press(fk(p, 'shclose')); await p.waitForFunction(() => document.getElementById('sheet').hidden);
  ok((await gs(p)).place === '소망실', mode + ': N3 X works at once while typing and place saved', (await gs(p)).place);
  await openSheet(p, 'gather'); await press(fk(p, 'mnext')); await sleep(150);
  ok((await gs(p)).month !== m && (await gs(p)).place === '소망실', mode + ': N3 next month works and place saved', [(await gs(p)).month, (await gs(p)).place]);
  // 시간 칸에 적다가 버튼을 눌러도 한 번에 눌려요
  await p.locator('#tStart').fill('10:00'); await p.locator('#tEnd').fill('12:00');
  await hourField(p, '#tStart'); await keys(p, '09');
  const b2 = await fk(p, 'wd:5').getAttribute('aria-pressed');
  await press(fk(p, 'wd:5')); await sleep(150);
  ok(await fk(p, 'wd:5').getAttribute('aria-pressed') !== b2 && (await gs(p)).time.start === '09:00', mode + ': N3 chip works right after typing a time', (await gs(p)).time);
  // 누른 뒤에는 뒤에서 다시 그리기가 다시 돼요
  await p.evaluate(() => { window.__node = document.querySelector('#gsum'); }); await sleep(500); await saved(p); await sleep(50);
  ok(await p.evaluate(() => !window.__node.isConnected), mode + ': background render runs again after a tap');
  ok(p.errs.length === 0, mode + ': no errors', p.errs);
}

/* N2 */
{
  const { p } = await gather();
  const goMonth = async want => { if (!(await p.locator('#sheet [data-fk=mnext]').count())) await openSheet(p, 'gather'); for (let i = 0; i < 12 && (await gs(p)).month !== want; i++) await fk(p, (await gs(p)).month < want ? 'mnext' : 'mprev').click(); };
  await goMonth('2027-03'); await openSheet(p, 'gather'); await fk(p, 'wd:3').click(); await fk(p, 'wd:3').click();
  ok(!('wdFrom' in (await gs(p))) || !(await gs(p)).wdFrom, 'N2: tap and undo leaves no wdFrom', (await gs(p)).wdFrom);
  await goMonth('2027-01'); await openSheet(p, 'gather'); await fk(p, 'wd:6').click(); await fk(p, 'wd:0').click();
  for (const m of ['2027-01', '2027-02', '2027-03', '2027-04']) {
    await goMonth(m); await openSheet(p, 'gather');
    ok(await fk(p, 'wd:6').getAttribute('aria-pressed') === 'true' && await fk(p, 'wd:0').getAttribute('aria-pressed') === 'false', 'N2: ' + m + ' is Saturday only');
  }
}

/* S1 · S3 · S4 */
const ROLES = ['접수', '안내', '촬영', '자막', '음향'];
async function month(o, font) {
  const { page: p } = await dev(o, font);
  await createTeam(p, { name: '미디어팀', roles: ROLES, members: ['김서연', '이도윤', '박지우', '최민준', '강현우'] });
  await p.evaluate(() => {
    const R = window.__rota, s = R.getState(), d = R.monthDates(s, s.month);
    Object.assign(s.plan, R.autoAssign(s, s.month));
    s.needBy[d[0]] = { [s.roles[1].id]: 2, [s.roles[2].id]: 2, [s.roles[4].id]: 0 };
    const m = i => ({ m: s.members[i].id, lock: true });
    s.plan[d[0]] = { [s.roles[0].id]: [m(0)], [s.roles[1].id]: [m(1)], [s.roles[2].id]: [], [s.roles[3].id]: [m(3)] };
  });
  await tab(p, 'settings'); await tab(p, 'plan');
  return p;
}
for (const scheme of ['light', 'dark']) {
  const p = await month({ w: 320, h: 640, colorScheme: scheme }, 'x');
  await fk(p, 'monthview').click(); await p.waitForSelector('dialog[open]');
  const first = await p.locator('.mvtable tbody tr').first().locator('td').allInnerTexts();
  ok(first[1].split('\n').join() === '이도윤' && first[2] === '–' && first[4] === '' && !first.join().includes('빈자리'), scheme + ': an empty slot shows –, a role not needed that day is blank', first);
  ok(await p.evaluate(() => [...document.querySelectorAll('.mvtable td, .mvtable th')].every(x => getComputedStyle(x).textAlign === 'center' && getComputedStyle(x).verticalAlign === 'middle')), scheme + ': every cell is centred');
  await p.screenshot({ path: '/tmp/fix2-dialog-' + scheme + '.png' });
  const r = await p.evaluate(() => {
    const w = document.querySelector('.mvwrap'), sc = w.parentElement, head = () => document.querySelector('.mvtable thead th:nth-child(2)'), corner = document.querySelector('.mvtable thead th');
    w.scrollTop = 200; w.scrollLeft = 150;
    const a = w.getBoundingClientRect(), h = head().getBoundingClientRect(), c = corner.getBoundingClientRect(), d = document.querySelector('.mvtable tbody tr:last-child th').getBoundingClientRect(), dlg = document.getElementById('dlg').getBoundingClientRect(), hit = document.elementFromPoint(c.left + 5, c.top + 5);
    return { y: w.scrollTop, x: w.scrollLeft, headTop: h.top - a.top, cornerL: c.left - a.left, cornerT: c.top - a.top, dateL: d.left - a.left, outer: sc.scrollHeight - sc.clientHeight, inside: a.bottom <= dlg.bottom, cornerHit: corner === hit || corner.contains(hit), bg: getComputedStyle(corner).backgroundColor };
  });
  ok(r.y > 0 && r.x > 0 && Math.abs(r.headTop) <= 2 && Math.abs(r.cornerT) <= 2 && Math.abs(r.cornerL) <= 2 && Math.abs(r.dateL) <= 2 && r.outer <= 1 && r.inside && r.cornerHit && !/rgba\(.*, 0\)/.test(r.bg), scheme + ': S1 header and date column stay in one scroll box', r);
  await p.screenshot({ path: '/tmp/fix2-dialog-' + scheme + '-scrolled.png' });
  let downloads = 0; p.on('download', () => downloads++);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('button[data-fk=mvsave]').dblclick()]);
  await dl.saveAs('/tmp/fix2-image-' + scheme + '.png'); await sleep(500);
  ok(downloads === 1 && fs.statSync('/tmp/fix2-image-' + scheme + '.png').size > 5000, scheme + ': S4 double click, one download; image made', downloads);
  ok(p.errs.length === 0, scheme + ': no errors', p.errs);
}
{
  const p = await month({ touch: true, w: 390, h: 844 });
  await p.evaluate(() => { window.__n = 0; window.__end = null; navigator.canShare = () => true; navigator.share = () => { window.__n++; return new Promise((res, rej) => { window.__end = e => e ? rej(Object.assign(new Error('x'), { name: e })) : res(); }); }; });
  let downloads = 0; p.on('download', () => downloads++);
  await p.waitForFunction(() => !document.getElementById('toast').textContent);
  await fk(p, 'monthview').click();
  const btn = p.locator('button[data-fk=mvsave]');
  await btn.evaluate(b => { b.click(); b.click(); });
  ok(await p.evaluate(() => window.__n) === 1 && await btn.isDisabled(), 'S4: second activation ignored, button disabled');
  await p.evaluate(() => window.__end('InvalidStateError')); await sleep(300);
  ok(downloads === 0 && !(await btn.isDisabled()) && await p.locator('#toast').textContent() === '' && await p.locator('dialog[open]').count() === 1, 'S4: InvalidStateError acts like cancel', [downloads, await btn.isDisabled(), await p.locator('#toast').textContent()]);
  await p.evaluate(() => { navigator.share = () => { throw Object.assign(new Error('x'), { name: 'InvalidStateError' }); }; });
  await btn.click(); await sleep(300);
  ok(downloads === 0 && !(await btn.isDisabled()), 'S4: thrown InvalidStateError too');
}

/* S2 · S5 영어 */
{
  const { page: p } = await dev({ locale: 'en-US' });
  const names = await p.evaluate(() => window.__rota.getRoot().teams.flatMap(t => [t.team, ...t.roles.map(r => r.name), ...t.members.map(m => m.name)]).concat(window.__rota.getRoot().people.map(x => x.name)));
  ok(!names.some(n => HANGUL.test(n)) && names.includes('Media Team') && names.includes('Reception'), 'S5: English sample names', names.filter(n => HANGUL.test(n)));
  const dup = await p.evaluate(() => window.__rota.getRoot().teams.some(t => new Set(t.members.map(m => m.name)).size !== t.members.length));
  ok(!dup, 'S5: names unique within a team');
  await tab(p, 'plan'); await fk(p, 'monthview').click();
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('button[data-fk=mvsave]').click()]);
  ok(dl.suggestedFilename() === 'Media Team-2027-01-assignments.png', 'S2: English file name', dl.suggestedFilename());
  await dl.saveAs('/tmp/fix2-image-en.png');
  ok((await p.evaluate(() => [...window.__rota.missingKeys])).length === 0, 'en: no missing keys');
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
