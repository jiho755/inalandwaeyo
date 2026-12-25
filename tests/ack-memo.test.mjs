// 배정 확인했어요(팀원 → 팀장)와 날짜별 메모(팀장 → 팀원)
import { chromium, startServer, makeStore, device, ok, summary, createTeam, openDay } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' };
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const nav = (p, i) => p.locator('nav button').nth(i).click();
const NAMES = ['김서연', '이도윤', '박하준', '최지우'];
const errs = [];
async function setup({ w = 390, scheme = 'light', font = 'm', memo } = {}) {
  const store = makeStore(), d = await device(browser, store, { w, h: 844, user: U, colorScheme: scheme }), L = d.page;
  await d.ctx.addInitScript(f => { if (!localStorage.getItem('rota.prefs.v1')) localStorage.setItem('rota.prefs.v1', JSON.stringify({ font: f })); }, font);
  await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await L.goto(base); await L.waitForSelector('nav button');
  await createTeam(L, { name: '미디어팀', roles: ['방송', '자막'], members: NAMES });
  await until(() => L.evaluate(() => window.__rota.sync.ready)); await nav(L, 0);
  const t = await L.evaluate(memo => {
    const R = window.__rota, s = R.getState(), id = n => s.members.find(x => x.name === n).id, dates = R.monthDates(s, s.month), who = ['김서연', '이도윤', '김서연', '이도윤', '김서연'];
    dates.forEach((dt, i) => { s.plan[dt] = { [s.roles[0].id]: [{ m: id(who[i]), lock: true }], [s.roles[1].id]: [{ m: id('박하준'), lock: true }] }; });
    s.answered[s.month] = s.members.map(x => x.id); if (memo) s.memo = { [dates[0]]: memo };
    return { dates, ids: Object.fromEntries(s.members.map(x => [x.name, x.id])), roles: s.roles.map(r => r.id) };
  }, memo);
  await nav(L, 1); await nav(L, 0);
  t.share = async () => { await fk(L, 'share').click(); await L.waitForSelector('dialog[open] #shareNote'); await L.keyboard.press('Escape'); await L.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {}); };
  await t.share(); await until(() => [...store.docs.keys()].some(k => /^polls\/[^/]+$/.test(k)));
  t.pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).split('/')[1];
  t.poll = () => store.docs.get('polls/' + t.pid).data; t.ack = n => (store.docs.get('polls/' + t.pid + '/acks/' + t.ids[n]) || {}).data;
  t.open = async (name, o = {}) => { const m = await device(browser, store, { w, h: 844, colorScheme: scheme, ...o }), p = m.page; p.ctx = m.ctx; await p.goto(base + 'r/#' + t.pid); await p.waitForSelector('.nm'); await p.locator('.nm', { hasText: name }).click(); await p.waitForSelector('.cal'); return p; };
  t.done = async (...ps) => { [L, ...ps].forEach(p => errs.push(...p.errs)); if (store.violations.length) errs.push(...store.violations); for (const p of ps) await p.ctx.close(); await d.ctx.close(); };
  return Object.assign(t, { store, L, d });
}
// 몇 명이 확인했는지 적힌 줄: 일부만 확인했으면 제목, 아니면 둘째 줄
const line = async L => { const l = (await L.locator('#plancard').innerText()).split(/\n+/).filter(Boolean); return /^\d/.test(l[0]) ? l[0].replace(/\.$/, '') : l[1]; };
const card = L => L.locator('.planbot section.card').innerText();
/* ===== 확인 ===== */
{
  const t = await setup(), { L } = t;
  ok(await until(async () => (await line(L)) === '아직 확인한 사람이 없어요.') && !(await fk(L, 'acknudge').count()), 'right after sharing: says where it will show', await card(L));
  await L.screenshot({ path: '/tmp/ak-L0.png' });
  const A = await t.open('김서연');
  ok(await A.locator('#ackbtn').innerText() === '배정 확인했어요' && !(await A.locator('#icsbtn').getAttribute('class')).includes('fill') && !(await A.locator('#acked').count()), 'member: one strong button at the bottom');
  const g = await A.evaluate(() => { const b = document.getElementById('ackbtn').getBoundingClientRect(); return [b.bottom, innerHeight, b.width]; }); ok(g[0] <= g[1] && g[2] > 340, 'member: button is on screen without scrolling', g);
  await A.screenshot({ path: '/tmp/ak-A0.png' });
  await A.locator('#ackbtn').click(); ok(await until(async () => (await A.locator('#toast').innerText()) === '배정을 확인했어요. 팀장님께도 보여요.') && !(await A.locator('#ackbtn').count()) && (await A.locator('#acked').innerText()).trim() === '확인했어요' && (await A.locator('#icsbtn').getAttribute('class')).includes('fill'), 'member: confirmed, button gone, calendar button strong again');
  await A.screenshot({ path: '/tmp/ak-A1.png' });
  ok(JSON.stringify(Object.keys(t.ack('김서연')).sort()) === '["at","duty"]' && /^[0-9a-z]{1,16}$/.test(t.ack('김서연').duty), 'only a short mark and the time are saved', t.ack('김서연'));
  ok(await until(async () => (await line(L)) === '3명 중 1명이 확인했어요') && (await card(L)).includes('아직 확인 안 한 사람: 이도윤, 박하준') && !(await card(L)).includes('최지우'), 'leader: live count and names; people without duty are not counted', await card(L));
  await L.screenshot({ path: '/tmp/ak-L1.png' });
  await fk(L, 'acknudge').click(); const clip = await L.evaluate(() => navigator.clipboard.readText());
  ok(clip.startsWith("[미디어팀] 1월 배정을 아직 확인하지 않은 분이 있어요.\n이도윤, 박하준님은 링크에서 내 배정을 보고 '배정 확인했어요'를 눌러 주세요.\nhttp") && clip.endsWith('#' + t.pid), 'leader: text to send', clip);
  await A.reload(); await A.waitForSelector('.nm, .cal, .btn'); if (await A.locator('.btn', { hasText: '네' }).count()) await A.locator('.btn', { hasText: /^네$/ }).click(); await A.waitForSelector('.cal'); ok(!(await A.locator('#ackbtn').count()) && await A.locator('#acked').count() === 1, 'member: still confirmed after reopening');
  // 맡은 자리가 없는 사람에게는 버튼이 없어요
  const D = await t.open('최지우'); ok(!(await D.locator('#ackbtn').count()) && (await D.locator('main').innerText()).includes('이번 달은 맡은 자리가 없어요.'), 'member without duty: no button');
  const C = await t.open('박하준'), B = await t.open('이도윤'); await C.locator('#ackbtn').click(); ok(await until(async () => (await line(L)) === '3명 중 2명이 확인했어요'), 'second person counted');
  // 배정이 바뀌면 바뀐 사람만 다시: 김서연 1/3 → 이도윤. 이도윤은 옛 화면을 열어 둔 채예요
  await L.evaluate(([d, r, m]) => { const s = window.__rota.getState(); s.plan[d][r][0] = { m, lock: true }; }, [t.dates[0], t.roles[0], t.ids['이도윤']]); await nav(L, 1); await nav(L, 0);
  ok((await card(L)).includes('공유한 배정과 달라요') && !(await card(L)).includes('확인했어요'), 'changed but not shared again: no count');
  await fk(L, 'republish').click(); await L.waitForSelector('dialog[open] #shareNote'); await L.keyboard.press('Escape');
  ok(await until(async () => (await line(L)) === '3명 중 1명이 확인했어요') && (await card(L)).includes('아직 확인 안 한 사람: 김서연, 이도윤'), 'after sharing again only changed people must confirm again', await card(L));
  await B.locator('#ackbtn').click(); ok(await until(async () => (await B.locator('#toast').innerText()) === '배정이 바뀌었어요. 다시 확인해 주세요.') && !t.ack('이도윤') && (await B.locator('.day.mine').count()) === 3 && await B.locator('#ackbtn').count() === 1, 'old screen: shows the new schedule first, does not confirm the old one');
  await B.locator('#ackbtn').click(); ok(await until(async () => (await line(L)) === '3명 중 2명이 확인했어요'), 'then confirms');
  await A.reload(); await A.waitForSelector('.nm, .cal, .btn'); if (await A.locator('.btn', { hasText: /^네$/ }).count()) await A.locator('.btn', { hasText: /^네$/ }).click(); await A.waitForSelector('#ackbtn');
  ok((await A.locator('#bar').innerText()).startsWith('배정이 바뀌었어요. 다시 확인해 주세요.'), 'changed person is told it changed'); await A.screenshot({ path: '/tmp/ak-A2.png' });
  await A.locator('#ackbtn').click(); ok(await until(async () => (await line(L)) === '맡은 3명이 모두 확인했어요.') && !(await fk(L, 'acknudge').count()), 'everyone confirmed'); await L.screenshot({ path: '/tmp/ak-L2.png' });
  // 공유한 뒤 장소만 바꾸면 '공유했어요'는 숨고 확인 현황은 남아요
  await L.evaluate(() => { window.__rota.getState().place = '3층'; }); await nav(L, 1); await nav(L, 0); const c = await card(L); ok(c.startsWith('배정 확인') && !c.includes('공유했어요') && c.includes('모두 확인했어요'), 'edited after sharing: still shows who confirmed', c);
  // 인터넷이 끊기면 그대로 다시 누를 수 있어요
  const C2 = await t.open('박하준'); t.store.failNext = 'unavailable'; await C2.locator('#ackbtn').click(); ok(await until(async () => (await C2.locator('#toast').innerText()).includes('다시 눌러 주세요')) && await C2.locator('#ackbtn').isEnabled(), 'failure: says so and can be tapped again', await C2.locator('#toast').innerText());
  // 링크를 지우면 확인 기록도 지워요
  await nav(L, 1); await fk(L, 'dellink').click(); await L.locator('dialog[open] .btn', { hasText: '삭제' }).last().click(); ok(await until(() => ![...t.store.docs.keys()].some(k => k.startsWith('polls/'))), 'deleting the link removes the confirmations', [...t.store.docs.keys()]);
  await t.done(A, B, C2, C, D);
}
/* ===== 메모 ===== */
{
  const t = await setup(), { L } = t, d0 = t.dates[0], d1 = t.dates[1], URL1 = 'https://example.com/conti?x=1';
  ok(!('memos' in t.poll()), 'no memo: nothing extra on the link');
  await openDay(L, d0); await L.screenshot({ path: '/tmp/mm-L0.png' }); await fk(L, 'memo').click(); ok(await L.locator('#dlgTitle').innerText() === '메모 넣기' && (await L.locator('dialog[open]').innerText()).includes('저장하면 팀원이 보는 배정 결과에도 나와요.'), 'add dialog');
  await L.locator('#memoText').fill('특송 있음, 30분 일찍 모여요\n콘티 ' + URL1 + '.'); await L.waitForTimeout(100); await L.screenshot({ path: '/tmp/mm-L1.png' }); await fk(L, 'memo-ok').click();
  ok((await fk(L, 'memo').innerText()).startsWith('특송 있음, 30분 일찍 모여요') && await L.evaluate(d => window.__rota.getState().memo[d].length, d0) > 20, 'memo shows on the day sheet'); await L.screenshot({ path: '/tmp/mm-L2.png' });
  await fk(L, 'shclose').click(); await sleep(350); ok((await fk(L, 'cal:' + d0).getAttribute('aria-label')).includes('메모 있음') && await L.locator('.cal-d.memo').count() === 1, 'calendar marks the day'); await L.screenshot({ path: '/tmp/mm-L3.png' });
  ok(await until(() => t.poll().memos && t.poll().memos[d0].startsWith('특송')), 'goes to the shared link by itself', t.poll().memos);
  const A = await t.open('김서연'); ok(await A.locator('#dayinfo .memo').innerText().then(x => x.includes('특송 있음, 30분 일찍 모여요\n콘티 ')) && await A.locator('.day.memo').count() === 1, 'member sees it on the day', await A.locator('#dayinfo').innerText());
  const a = A.locator('#dayinfo .memo a'); ok(await a.getAttribute('href') === URL1 && (await a.getAttribute('rel')).includes('noopener') && await a.getAttribute('target') === '_blank', 'address is a link, without the trailing dot', await a.getAttribute('href')); await A.screenshot({ path: '/tmp/mm-A0.png' });
  await A.locator('#myonly').click(); ok(await A.locator('dialog .duty .memo').count() === 1, 'also in my schedule'); await A.screenshot({ path: '/tmp/mm-A1.png' }); await A.locator('#mdclose').click();
  const ics = await A.evaluate(() => { const d = window.__member.getApp().data; return window.__member.buildIcs({ team: 't', memberId: 'x', duties: [{ date: d.dates[0], role: 'r' }, { date: d.dates[1], role: 'r' }], time: null, place: '', memos: d.memos }).replace(/\r\n /g, ''); }); ok(ics.split('특송 있음\\, 30분 일찍 모여요\\n콘티').length === 2, 'calendar file has the memo on that day only');
  // 메모만으로는 다시 확인하지 않아도 돼요
  await A.locator('#ackbtn').click(); await until(() => t.ack('김서연')); await openDay(L, d1); await fk(L, 'memo').click(); await L.locator('#memoText').fill('<b>굵게</b> javascript:alert(1)'); await fk(L, 'memo-ok').click(); await fk(L, 'shclose').click(); await until(() => t.poll().memos[d1]);
  ok(await until(async () => (await line(L)) === '3명 중 1명이 확인했어요'), 'a memo does not ask people to confirm again', await card(L));
  const B = await t.open('이도윤'); ok((await B.locator('#dayinfo .memo').innerText()).endsWith('<b>굵게</b> javascript:alert(1)') && !(await B.locator('#dayinfo .memo b, #dayinfo .memo a').count()), 'memo is shown as plain text');
  // 고치기, 지우기, 취소
  await openDay(L, d0); await fk(L, 'memo').click(); ok(await L.locator('#dlgTitle').innerText() === '메모 고치기' && (await L.locator('#memoText').inputValue()).startsWith('특송'), 'edit dialog'); await fk(L, 'memoclear').click(); await L.locator('dialog[open] .btn', { hasText: '취소' }).click(); ok((await fk(L, 'memo').innerText()).startsWith('특송'), 'cancel keeps it');
  await fk(L, 'memo').click(); await fk(L, 'memoclear').click(); await fk(L, 'memo-ok').click(); ok((await fk(L, 'memo').innerText()).trim() === '메모 넣기' && await until(() => !(d0 in t.poll().memos)), 'clearing removes it everywhere');
  await L.reload(); await L.waitForSelector('nav button'); ok(await L.evaluate(([a, b]) => { const m = window.__rota.getState().memo; return !(a in m) && !!m[b]; }, [d0, d1]), 'kept after reload');
  await openDay(L, d1); await fk(L, 'memo').click(); await fk(L, 'memoclear').click(); await fk(L, 'memo-ok').click(); ok(await until(() => !('memos' in t.poll())) && await L.evaluate(() => !('memo' in window.__rota.getState())), 'last one removed: back to the old shape');
  await t.done(A, B);
}
/* ===== 답 받는 중에는 메모를 올리지 않아요 ===== */
{
  const store = makeStore(), d = await device(browser, store, { w: 390, h: 844, user: U }), L = d.page; await L.goto(base); await L.waitForSelector('nav button');
  await createTeam(L, { name: '미디어팀', roles: ['방송'], members: NAMES }); await until(() => L.evaluate(() => window.__rota.sync.ready)); await nav(L, 0);
  const d0 = await L.evaluate(() => { const R = window.__rota; return R.monthDates(R.getState(), R.getState().month)[0]; }); await openDay(L, d0); await fk(L, 'memo').click(); ok((await L.locator('dialog[open]').innerText()).includes('배정 결과를 공유하면 팀원에게도 보여요.'), 'before sharing: says when members see it'); await L.locator('#memoText').fill('준비물 확인'); await fk(L, 'memo-ok').click(); await fk(L, 'shclose').click();
  await nav(L, 1); await fk(L, 'mklink').click(); await L.waitForSelector('dialog[open] #shareNote'); const p = [...store.docs.entries()].find(([k]) => /^polls\/[^/]+$/.test(k))[1].data; ok(p.status === 'open' && !('memos' in p), 'collecting answers: memo stays private'); errs.push(...L.errs, ...store.violations); await d.ctx.close();
}
/* ===== 지난 배정, 모양 ===== */
for (const [w, scheme, font] of [[360, 'dark', 'x'], [360, 'light', 'l'], [320, 'light', 'm']]) {
  const t = await setup({ w, scheme, font, memo: '특송 있음, 30분 일찍 모여요. 아주아주긴단어가이어져도화면밖으로나가지않아야해요아주아주긴단어' }), { L } = t, A = await t.open('김서연'); await A.locator('#ackbtn').click(); await until(async () => (await line(L)).startsWith('3명 중 1명'));
  const wide = p => p.evaluate(() => document.documentElement.scrollWidth - innerWidth); await L.evaluate(() => window.scrollTo(0, 9999)); await L.screenshot({ path: `/tmp/ak-${w}-${font}-L.png` }); await A.screenshot({ path: `/tmp/ak-${w}-${font}-A.png` });
  const btn = await L.evaluate(() => { const b = document.querySelector('[data-fk=acknudge]'); return b.scrollWidth - b.clientWidth; });
  ok(await wide(L) <= 0 && await wide(A) <= 0 && btn <= 1, `${w} ${scheme} ${font}: fits`, [await wide(L), await wide(A), btn]);
  await openDay(L, t.dates[0]); await sleep(100); await L.screenshot({ path: `/tmp/ak-${w}-${font}-D.png` }); ok(await wide(L) <= 0, `${w} ${scheme} ${font}: day sheet fits`); await t.done(A);
}
{
  const t = await setup(); const A = await t.open('김서연', { date: new Date(2027, 1, 3, 12) }); ok(!(await A.locator('#ackbtn').count()), 'all duties past: no button'); await t.done(A);
  const E = await device(browser, t.store, { w: 390, h: 844, locale: 'en-US' }); await E.page.goto(base + 'r/#' + t.pid); await E.page.locator('.nm', { hasText: '김서연' }).click(); ok(await E.page.locator('#ackbtn').innerText() === "I've checked it", 'member page in English'); await E.ctx.close();
}
ok(!errs.filter(e => !/accounts\.google|ERR_|unavailable/.test(e)).length, 'no errors, valid shapes', errs);
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
