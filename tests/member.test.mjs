import { chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(50); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const store = makeStore();
const txt = (p, s) => p.locator(s).first().innerText();
const overflow = async (p, name) => { const o = await p.evaluate(() => ({ s: document.documentElement.scrollWidth, c: document.documentElement.clientWidth })); ok(o.s <= o.c, 'no horizontal overflow @360 ' + name, JSON.stringify(o)); };
const SHOT = '/home/claude/rota/shots2/';
const PID = 'MemberTestPoll0123456789';
const NAMES = ['김서연','이도윤','박지우','최민준','정하은','강현우','윤서아','조은우','한지민','오세훈','서지안','문하준','신예린','권도현','황수아','안유진','송민재','류하윤','홍지호','전다은'];
const members = Object.fromEntries(NAMES.map((n, i) => ['m' + i, n]));
const poll = (over = {}) => ({ owner: 'u1', team: '운영팀', month: '2027-01', dates: ['2027-01-03','2027-01-08','2027-01-10','2027-01-17','2027-01-24','2027-01-31'], deadline: '2026-12-20', closesAt: { $ts: Date.UTC(2026, 11, 21) - 9 * 3600e3 }, members, status: 'open', assignments: {}, time: null, place: '', updatedAt: { $ts: 1 }, ...over });
const put = (id, d) => store.docs.set('polls/' + id, { data: d, version: 1 });
put(PID, poll());
async function mpage(hash = PID, o = {}) { const d = await device(browser, store, { w: 360, h: 800, ...o }); await d.page.goto(base + 'r/' + (hash ? '#' + hash : '')); await d.page.waitForSelector('.nm, .err, h1'); return d.page; }
/* pure */
{
  const page = await mpage();
  const r = await page.evaluate(() => { const M = window.__member; return { jan: M.calendarModel('2027-01'), feb: M.calendarModel('2026-02'), may: M.calendarModel('2027-05') }; });
  ok(r.jan.first === 5 && r.jan.weeks.length === 6 && r.jan.weeks[0][5] === 1 && r.jan.weeks[5][0] === 31, '2027-01 model: 1/1 Friday, 6 rows');
  ok(r.feb.weeks.length === 4 && r.feb.days === 28 && r.feb.weeks[0][0] === 1, '28-day month in 4 rows');
  ok(r.may.weeks.length === 6 && r.may.first === 6, '6-row month');
  const ics = await page.evaluate(() => {
    const M = window.__member;
    const team = '가나다라마바사아자차카타파하'.repeat(4) + ', 쉼표; 세미콜론\\';
    return M.buildIcs({ team, memberId: 'm1', name: '김', duties: [{ date: '2027-01-03', role: '접수, 촬영;' }, { date: '2027-01-17', role: '안내' }], time: { start: '09:00', end: '12:00' }, place: '본당, 2층', now: new Date(Date.UTC(2026, 11, 17, 3, 4, 5)) });
  });
  const lines = ics.split('\r\n');
  ok(!/[^\r]\n/.test(ics) && ics.endsWith('\r\n') && lines[lines.length - 1] === '', 'ICS uses CRLF only');
  ok(lines.every(l => Buffer.byteLength(l) <= 75), 'ICS lines <=75 octets', lines.filter(l => Buffer.byteLength(l) > 75).length);
  ok(!ics.includes('\uFFFD'), 'no split multibyte char');
  const unf = ics.replace(/\r\n /g, '');
  ok(unf.includes('SUMMARY:' + '가나다라마바사아자차카타파하'.repeat(4) + '\\, 쉼표\\; 세미콜론\\\\ · 접수\\, 촬영\\;'), 'ICS text escaped + unfolds', unf.split('\r\n').find(l => l.startsWith('SUMMARY')));
  ok(unf.includes('DTSTAMP:20261217T030405Z') && unf.includes('DTSTART;TZID=Asia/Seoul:20270103T090000') && unf.includes('DTEND;TZID=Asia/Seoul:20270103T120000') && unf.includes('TZID:Asia/Seoul') && (unf.match(/BEGIN:VALARM/g) || []).length === 2 && unf.includes('TRIGGER:-P1D'), 'ICS times, TZID, alarms');
  const uids = unf.match(/UID:[^\r]+/g);
  const ics2 = await page.evaluate(() => window.__member.buildIcs({ team: '가', memberId: 'm1', duties: [{ date: '2027-01-03', role: 'a' }], time: null, place: '', now: new Date() }));
  ok(new Set(uids).size === 2 && /UID:rota-[a-z0-9]+-20270103-m1@/.test(uids[0]), 'UIDs unique and ascii', uids.join());
  ok(ics2.includes('DTSTART;VALUE=DATE:20270103') && ics2.includes('DTEND;VALUE=DATE:20270104'), 'all-day ICS exclusive end');
  ok(page.errs.length === 0, 'no errors (pure)', page.errs);
  await page.context().close();
}

/* contrast */
{
  const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const pairs = [['#b3261e', '#fffdfc'], ['#b3261e', '#f2e6ee'], ['#1d5fae', '#fffdfc'], ['#1d5fae', '#f2e6ee'], ['#ff9d96', '#1a1418'], ['#ff9d96', '#3d2837'], ['#8fc2ff', '#1a1418'], ['#8fc2ff', '#3d2837'], ['#ffffff', '#5b2a4e'], ['#2b1025', '#d9a5c9'], ['#6a5864', '#f8f2f5'], ['#c5b4be', '#2f252c']];
  const bad = pairs.filter(([a, b]) => cr(a, b) < 4.5).map(p => p.join('/') + ' ' + cr(...p).toFixed(2));
  ok(bad.length === 0, 'AA contrast for calendar colours both themes', bad);
}
/* ===== calendar + answering ===== */
{
  const page = await mpage();
  ok((await txt(page, 'h1')) === '[운영팀] 1월 일정', 'heading');
  ok((await txt(page, 'header .sub')).includes('12월 20일') && (await txt(page, 'header .sub')).includes('까지 답해 주세요') && (await page.locator('header .sub .dow').innerText()) === '일', 'deadline line (date + weekday badge)');
  ok((await page.locator('.nm').count()) === 20, '20 names');
  const mainTxt = await page.locator('main').innerText();
  ok(!mainTxt.includes('답했어요') && !/\d+명/.test(mainTxt), 'no who-answered, no counts');
  await overflow(page, 'who');
  await page.fill('#search', '서연'); ok((await page.locator('.nm').count()) === 1, 'search filters'); await page.fill('#search', '');
  await page.locator('.nm', { hasText: '김서연' }).click(); await page.waitForSelector('table.cal');
  await overflow(page, 'pick');
  ok((await page.locator('th').allInnerTexts()).join('') === '일월화수목금토', 'weekday header');
  const geo = await page.evaluate(() => { const cell = d => document.querySelector(`[data-date="${d}"]`).closest('td').cellIndex; return { c1: cell('2027-01-01'), c3: cell('2027-01-03'), rows: document.querySelectorAll('tbody tr').length, days: document.querySelectorAll('tbody .day').length, svc: document.querySelectorAll('button.day.svc').length }; });
  ok(geo.c1 === 5 && geo.c3 === 0 && geo.rows === 6 && geo.days === 31 && geo.svc === 6, 'Jan 2027 grid placement', JSON.stringify(geo));
  const sizes = await page.evaluate(() => [...document.querySelectorAll('button.day')].map(b => { const r = b.getBoundingClientRect(); return [r.width, r.height]; }));
  ok(sizes.every(([w, h]) => w >= 44 && h >= 44), 'cells >=44px at 360');
  ok(await page.evaluate(() => [...document.querySelectorAll('button.day .l')].every(l => l.scrollWidth <= l.parentElement.clientWidth + 1)), 'labels fit in cells');
  await page.locator('[data-date="2027-01-13"]').click({ force: true });
  ok((await txt(page, '#sumline')) === '아직 고른 날이 없어요' && (await txt(page, '#sendbtn')) === '다 돼요', 'non-service day inert; button says 다 돼요');
  const b10 = page.locator('[data-date="2027-01-10"]');
  await b10.click(); ok((await b10.getAttribute('aria-pressed')) === 'true' && (await b10.innerText()).includes('안 돼요'), 'toggle on + label');
  ok((await txt(page, '#sumline')).includes('1월 10일') && (await page.locator('#sumline .dow.sun').count()) > 0 && (await txt(page, '#sendbtn')) === '보내기', 'summary + 보내기');
  await b10.click(); ok((await b10.getAttribute('aria-pressed')) === 'false', 'toggle undo');
  await b10.focus(); await page.keyboard.press('Tab');
  ok(await page.evaluate(() => document.activeElement.dataset.date) === '2027-01-17', 'Tab moves between service dates only');
  await page.keyboard.press('Space'); ok((await page.locator('[data-date="2027-01-17"]').getAttribute('aria-pressed')) === 'true', 'Space toggles');
  await page.screenshot({ path: SHOT + 'm-2-pick.png' });
  { const g = await page.evaluate(() => { const c = document.querySelector('table.cal').getBoundingClientRect(), s = document.getElementById('sumline').getBoundingClientRect(), bar = document.querySelector('.bar'); return [Math.round(s.top - c.bottom), getComputedStyle(bar).borderTopWidth, document.documentElement.scrollHeight <= innerHeight || document.documentElement.scrollHeight - innerHeight < 2 || (document.querySelector('.app').getBoundingClientRect().height > innerHeight)]; });
    ok(g[0] >= 38 && g[1] === '0px' && g[2], 'member page: summary 32px lower, no divider, no forced extra height', g); }
  { await page.setViewportSize({ width: 360, height: 560 }); await page.waitForTimeout(300);
    ok(!(await page.locator('#pbar').count()), 'member page: only the browser scroll bar (no second bar)');
    const y0 = await page.evaluate(() => scrollY); await page.mouse.move(180, 300); await page.mouse.wheel(0, 300); await page.waitForTimeout(300);
    ok(await page.evaluate(() => scrollY) > y0, 'member page scrolls'); await page.mouse.wheel(0, -600); await page.setViewportSize({ width: 360, height: 800 }); await page.waitForTimeout(300); }
  await page.click('#sendbtn'); await page.waitForSelector('h1:has-text("답을 보냈어요")');
  ok((await page.locator('main').innerText()).includes('1월 17일'), 'done shows what was sent');
  await page.screenshot({ path: SHOT + 'm-3-done.png' });
  ok(store.get('polls/' + PID + '/responses/m0').off.join() === '2027-01-17', 'stored');
  // device memory
  await page.reload(); await page.waitForSelector('h1');
  ok((await page.locator('main').innerText()).includes('김서연님이 맞으신가요?'), 'device remembers the name after reload'); await page.getByRole('button', { name: '네' }).click();
  ok((await page.locator('main').innerText()).includes('1월 17일'), 'and shows own answer', (await page.locator('main').innerText()).slice(0, 200));
  await page.getByRole('button', { name: '고치기' }).click();
  ok((await page.locator('[data-date="2027-01-17"]').getAttribute('aria-pressed')) === 'true', 'edit prefilled');
  await page.locator('[data-date="2027-01-17"]').click(); await page.locator('[data-date="2027-01-24"]').click(); await page.click('#sendbtn'); await page.waitForSelector('h1:has-text("답을 보냈어요")');
  ok(store.get('polls/' + PID + '/responses/m0').off.join() === '2027-01-24', 'edit replaces');
  ok(page.errs.length === 0, 'no console errors (flow)', page.errs);
}
/* ===== failure + retry, new name, xss ===== */
{
  const page = await mpage();
  await page.locator('.nm', { hasText: '이도윤' }).click(); await page.waitForSelector('table.cal'); await page.locator('[data-date="2027-01-03"]').click();
  store.failNext = 'unavailable'; await page.click('#sendbtn');
  ok(await until(async () => (await page.locator('main').innerText()).includes('보내지 못했어요') || (await page.locator('main').innerText()).includes('불안정')), 'failure shows message');
  ok((await page.locator('[data-date="2027-01-03"]').getAttribute('aria-pressed')) === 'true', 'choices kept after failure');
  await page.click('#sendbtn'); ok(await until(async () => (await page.locator('h1').innerText()).includes('답을 보냈어요')), 'retry works');
  await page.getByRole('button', { name: '다른 사람 이름으로 답하기' }).click();
  await page.waitForSelector('.nm');
  ok((await page.locator('#addopen, #newname').count()) === 0 && !(await page.locator('main').innerText()).includes('목록에 이름이 없어요'), 'no add-my-name button');
  await page.fill('#search', '없는사람');
  ok((await page.locator('.names').innerText()).includes('찾는 이름이 없어요. 팀장님께 말씀해 주세요.'), 'unknown name: ask the leader');
  const xid = 'XssPoll0123456789012345'; put(xid, poll({ members: { m0: '<img src=x onerror=window.__x=1>' } }));
  const x = await mpage(xid); await x.locator('.nm').click(); await x.waitForSelector('table.cal');
  ok(!(await x.evaluate(() => window.__x)) && (await x.locator('main img').count()) === 0 && (await x.locator('main').innerText()).includes('<img src=x'), 'xss name stays text');
  ok(page.errs.length === 0 && x.errs.length === 0, 'no console errors (failure/search)', [page.errs, x.errs]);
}
/* ===== confirmed view ===== */
{
  const id = 'ConfirmedPoll0123456789';
  put(id, poll({ status: 'confirmed', time: { start: '09:00', end: '12:00' }, place: '본당 2층', assignments: { '2027-01-03': [{ role: '접수', memberId: 'm0', name: '김서연' }, { role: '촬영', memberId: 'm0', name: '김서연' }], '2027-01-17': [{ role: '안내', memberId: 'm0', name: '김서연' }, { role: '안내', memberId: 'm1', name: '이도윤' }] } }));
  const page = await mpage(id);
  await page.locator('.nm', { hasText: '김서연' }).click(); await page.waitForSelector('.day.mine');
  ok((await page.locator('.day.mine').count()) === 2 && (await page.locator('.duty').count()) === 0, 'my dates marked, no duty card on the page');
  await page.click('#myonly');
  ok((await page.locator('dialog[open] .duty').count()) === 2, 'duty list in the popup');
  ok((await page.locator('.duty .d').first().innerText()) === '1월 3일일 · 접수, 촬영' && (await page.locator('.duty .d .dow.sun').first().innerText()) === '일', 'same-day roles merged, date label with weekday badge', await page.locator('.duty .d').first().innerText());
  ok((await page.locator('.duty a').count()) === 0 && !(await page.locator('main').innerText()).includes('구글'), 'no google calendar button');
  await page.click('#mdclose');
  await overflow(page, 'confirmed');
  await page.screenshot({ path: SHOT + 'm-4-mine.png' });
  const dl = page.waitForEvent('download'); await page.click('#icsbtn'); const f = await dl; const body = (await import('node:fs')).readFileSync(await f.path(), 'utf8');
  ok(body.startsWith('BEGIN:VCALENDAR') && (body.match(/BEGIN:VEVENT/g) || []).length === 2 && body.includes('LOCATION:본당 2층') && body.includes('DTSTART;TZID=Asia/Seoul:20270103T090000'), 'downloaded ics valid');
  ok(body.includes('접수') && body.includes('안내') && !body.includes('이도윤') && (body.match(/SUMMARY:/g) || []).length === 2, 'ics holds only my own duties');
  ok((await page.locator('details, summary, .all').count()) === 0 && !(await page.locator('main').innerText()).includes('전체 배정 보기'), 'no full schedule list');
  ok((await page.locator('button[data-date]').count()) === 6 && (await page.locator('button[data-date="2027-01-03"]').getAttribute('aria-pressed')) === 'true' && (await page.locator('#dayinfo').innerText()).includes('1월 3일'), 'every meeting date is a button, my next one is open');
  await page.locator('button[data-date="2027-01-24"]').click(); ok((await page.locator('#dayinfo').innerText()).includes('이 날은 아직 배정된 사람이 없어요.'), 'a meeting date with no one assigned says so');
  await page.locator('button[data-date="2027-01-03"]').click();
  await page.click('button[data-date="2027-01-17"]');
  const info = await page.locator('#dayinfo').innerText();
  ok(info.includes('1월 17일') && info.includes('안내 김서연, 이도윤') && (await page.locator('#dayinfo .me').allInnerTexts()).join() === '김서연', 'tapping a date shows that day, me highlighted', info);
  ok((await page.locator('button[data-date="2027-01-17"]').getAttribute('aria-pressed')) === 'true' && await page.evaluate(() => document.activeElement.dataset.date) === '2027-01-17', 'selected and focus kept');
  ok(await page.evaluate(() => document.querySelector('#dayinfo').previousElementSibling.matches('table.cal')), 'detail right below the calendar');
  await overflow(page, 'day detail');
  await page.screenshot({ path: '/home/claude/rota/shots13/member-mine-day.png', fullPage: true });
  await page.getByRole('button', { name: '이름 다시 고르기' }).click(); await page.locator('.nm', { hasText: '박지우' }).click();
  ok((await page.locator('button[data-date]').count()) === 6 && (await page.locator('.day.mine').count()) === 0 && (await page.locator('#dayinfo .me').count()) === 0, 'no duty: can still look at assigned dates');
  ok((await page.locator('main').innerText()).includes('이번 달은 맡은 자리가 없어요.'), 'no duty message');
  for (const [ua, label, hint] of [['Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1', '아이폰 캘린더에 모두 넣기', '모두 추가'], ['Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36', '파일 받기', '받은 파일을 열고 캘린더를 골라 주세요.']]) {
    const q = await mpage(id, { ua }); await q.locator('.nm', { hasText: '김서연' }).click(); await q.waitForSelector('.day.mine');
    ok((await q.locator('#icsbtn').innerText()) === label && (await q.locator('main').innerText()).includes(hint), 'calendar button for ' + label);
  }
  // KakaoTalk in-app browser
  const kp = await mpage(id, { ua: 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36 KAKAOTALK 10.0.0' });
  await kp.locator('.nm', { hasText: '김서연' }).click(); await kp.waitForSelector('.day.mine');
  ok((await kp.locator('#icsbtn').count()) === 0 && (await kp.locator('#openext').getAttribute('href')) === 'kakaotalk://web/openExternal?url=' + encodeURIComponent(kp.url() + '.m0.cal') && (await kp.locator('#copylink, #linkbox').count()) === 0 && (await kp.locator('#kakaonote p').innerText()) === '배정결과를 캘린더 앱에 저장할 수 있어요.' && (await kp.locator('.duty a').count()) === 0, 'KakaoTalk: note + add-to-calendar only, ics hidden');
  await kp.screenshot({ path: SHOT + 'm-5-kakao.png', fullPage: true }); await kp.screenshot({ path: '/home/claude/rota/shots13/member-kakao.png', fullPage: true });
  {
    const ext = decodeURIComponent((await kp.locator('#openext').getAttribute('href')).split('url=')[1]);
    const q = await mpage(id); await q.goto('about:blank'); await q.goto(ext); await q.waitForSelector('#savelist');
    ok((await q.locator('body').innerText()).includes('김서연님'), 'external link opens my schedule without picking a name');
    ok((await q.locator('#icsbtn').count()) === 1 && q.url().endsWith('#' + id), 'calendar button there, name removed from the address', q.url());
    // 캘린더 저장 화면에는 내 일정 목록과 파일 받기만 있어요
    const parts = await q.evaluate(() => ({ cal: document.querySelectorAll('table.cal').length, who: [...document.querySelectorAll('button')].some(b => /이름 다시 고르기|내 일정만 보기|이날 못 하게 됐어요/.test(b.textContent)), info: !!document.querySelector('#dayinfo'), duties: document.querySelectorAll('#savelist .duty').length, hint: !!document.querySelector('#icsbtn + .hint') }));
    ok(!parts.cal && !parts.who && !parts.info && parts.duties > 0 && parts.hint, 'save screen shows only my schedule, the file button and its hint', parts);
    await q.screenshot({ path: SHOT + 'm-5b-save.png', fullPage: true });
    await q.goto('about:blank'); await q.goto(ext.replace('.m0', '.zzz')); await q.waitForSelector('button');
    ok((await q.locator('.day.mine').count()) === 0 && !(await q.locator('body').innerText()).includes('undefined'), 'unknown member id falls back to picking a name');
    ok(q.errs.length === 0, 'no errors with external link', q.errs);
  }
  ok(page.errs.length === 0 && kp.errs.length === 0, 'no console errors (confirmed)', [page.errs, kp.errs]);
}
/* ===== states: closed, gone, invalid, dark, other month shapes ===== */
{
  const closed = 'ClosedPoll012345678901234'; put(closed, poll({ closesAt: { $ts: 1 } }));
  store.nowMs = null;
  const page = await mpage(closed);
  await page.locator('.nm', { hasText: '김서연' }).click().catch(() => {});
  ok((await page.locator('main').innerText()).includes('마감이 지났어요'), 'closed poll says so');
  const g = await mpage('NoSuchPoll01234567890123'); ok((await g.locator('main').innerText()).includes('지워진 링크예요'), 'deleted/unknown poll page');
  const iv = await mpage('bad!'); ok((await iv.locator('main').innerText()).includes('링크를 열 수 없어요'), 'invalid link page');
  await iv.screenshot({ path: SHOT + 'm-6-invalid.png' });
  const fb = await device(browser, store, { w: 360, h: 800, colorScheme: 'dark' }); await fb.page.goto(base + 'r/#' + PID); await fb.page.waitForSelector('.nm');
  await fb.page.screenshot({ path: SHOT + 'm-7-dark-who.png' }); await fb.page.locator('.nm', { hasText: '박지우' }).click(); await fb.page.waitForSelector('table.cal'); await fb.page.locator('[data-date="2027-01-10"]').click();
  await fb.page.screenshot({ path: SHOT + 'm-8-dark-pick.png' }); await overflow(fb.page, 'dark pick');
  for (const [m, dates] of [['2026-02', ['2026-02-01', '2026-02-08', '2026-02-15', '2026-02-22']], ['2027-05', ['2027-05-02', '2027-05-30']]]) {
    const id = 'Month' + m.replace('-', '') + 'abcdefghijklmn'; put(id, poll({ month: m, dates, deadline: null, closesAt: null }));
    const mp = await mpage(id); await mp.locator('.nm').first().click(); await mp.waitForSelector('table.cal');
    ok(await mp.locator('button.day.svc').count() === dates.length, m + ' service dates', await mp.locator('button.day.svc').count());
    await overflow(mp, m);
  }
  ok(fb.page.errs.length === 0 && page.errs.length === 0, 'no console errors (states)', [fb.page.errs, page.errs]);
}
ok(store.violations.length === 0, 'writes match rules', store.violations);
await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
