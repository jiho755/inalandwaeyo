// 어느 자료를 쓸까요(고르고 확인, 자료 초기화), 로딩 화면, 테마 색상 6가지, 링크 칸 자리 (2026-12-25)
import { answerOne, createTeam, chromium, startServer, makeStore, device, ok, summary, openDay, openSheet, closeSheet, sheetOpen } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 7000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(60); } return false; };
const tab = (p, t) => p.locator('nav button', { hasText: t }).click(), fk = (p, k) => p.locator('[data-fk="' + k + '"]'), gs = p => p.evaluate(() => window.__rota.getState());
const U = { uid: 'u1', email: 'leader@example.com' }, D = new Date(2026, 11, 17, 12), NAMES = ['김서연', '이도윤', '박지우'];
const cloudHas = (store, t) => until(() => (store.get('leaders/u1') || { json: '' }).json.includes(t));
const dlgOpen = p => p.locator('dialog[open]').count();

/* ===== 자료 고르기 ===== */
const clash = async (o = {}) => {
  const store = makeStore(), { page: p } = await device(browser, store, { w: 390, h: 844, user: U, date: D, ...o });
  await p.goto(base); await p.waitForSelector('.tsw'); await createTeam(p, { name: '폰팀', roles: ['접수'], members: NAMES }); await cloudHas(store, '폰팀');
  await tab(p, '일정 취합'); await fk(p, 'mklink').click(); await p.waitForSelector('dialog[open]'); await p.keyboard.press('Escape'); await until(() => [...store.docs.keys()].some(k => k.startsWith('polls/')));
  const pid = Object.values((await gs(p)).polls)[0].id; await cloudHas(store, pid);
  store.putLeader('u1', { v: 2, teams: [{ id: 't1', team: '계정팀', roles: [], members: [{ id: 'a', name: '가' }] }, { id: 't2', team: '둘째팀', roles: [], members: [] }], people: [] }, 99);
  await tab(p, '팀 관리'); if (!(await p.locator('#newMember').count())) await p.locator('[data-fk^="tcard:"]').first().click(); await p.locator('#newMember').fill('부딪힘'); await fk(p, 'addmember').click(); await p.waitForSelector('[data-fk=choice-ok]');
  return { p, store, pid };
};
for (const [w, font] of [[390, 'm'], [320, 'x']]) {
  const { p } = await clash({ w }); const n = w + ': '; await p.evaluate(f => window.__rota.setPref('font', f), font);
  const t = (await p.locator('dialog[open] .dlg-scroll').innerText()).replace(/\n+/g, '\n');
  ok(t.startsWith('구글 계정에 먼저 저장한 자료가 있어요.\n원하는 자료 또는 초기 상태 옵션을 선택한 다음 확인 버튼을 눌러 주세요.') && !t.includes('한쪽만') && !t.includes('다른 기기'), n + 'guide text on two lines', t.slice(0, 90));
  ok((await p.locator('dialog[open] .fld').allInnerTexts()).join() === '이 폰 자료,계정에 저장된 자료,자료 초기화' && (await fk(p, 'choice-reset').innerText()).trim() === '저장된 자료가 모두 지워지고 초기 상태로 돌아갑니다.', n + 'three options in order');
  ok(await p.evaluate(() => [...document.querySelectorAll('.pickcard .cw')].every(e => { const c = e.closest('.pickcard').getBoundingClientRect(), r = e.getBoundingClientRect(); return /^마지막 저장 일시 : \d+월 \d+일 \d\d:\d\d$/.test(e.textContent) && c.right - r.right < 18 && c.bottom - r.bottom < 18 && r.left - c.left > 16; })) && (await p.locator('.pickcard .cw').count()) === 2, n + 'saved time sits at the bottom right');
  ok(await p.evaluate(() => { const c = [...document.querySelectorAll('.pickcard')].map(e => getComputedStyle(e)); return new Set(c.map(x => x.backgroundColor + x.borderColor)).size === 1 && document.querySelector('[data-fk=choice-ok]').disabled; }), n + 'no option stands out before choosing');
  await fk(p, 'choice-local').click(); await fk(p, 'choice-cloud').click(); ok((await p.locator('[role=radio][aria-checked=true]').count()) === 1 && (await fk(p, 'choice-cloud').getAttribute('aria-checked')) === 'true' && !(await fk(p, 'choice-ok').isDisabled()) && (await dlgOpen(p)) === 1, n + 'tapping a card only selects it');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('dialog[open]').scrollWidth <= document.querySelector('dialog[open]').clientWidth + 1), n + 'no overflow');
  await fk(p, 'choice-ok').click(); ok(await until(async () => (await gs(p)).team === '계정팀') && (await dlgOpen(p)) === 0, n + 'account data is used'); ok(p.errs.length === 0, n + 'no errors', p.errs);
}
{ const { p, store } = await clash(); await fk(p, 'choice-local').click(); await fk(p, 'choice-ok').click(); ok(await cloudHas(store, '부딪힘') && (await gs(p)).team === '폰팀' && (await dlgOpen(p)) === 0, 'phone data is used and saved'); }
{
  const { p, store, pid } = await clash(); await fk(p, 'choice-reset').click(); await fk(p, 'choice-ok').click();
  ok((await p.locator('#dlgTitle').innerText()) === '자료 초기화' && (await p.locator('dialog[open]').innerText()).includes('되돌릴 수 없어요'), 'reset asks once more'); await p.locator('dialog[open] .btn.ghost').click(); ok((await fk(p, 'choice-reset').getAttribute('aria-checked')) === 'true' && (await gs(p)).team === '폰팀', '취소 goes back to choosing, nothing deleted');
  await fk(p, 'choice-ok').click(); await p.evaluate(() => window.__appBack()); ok((await fk(p, 'choice-ok').count()) === 1, 'back key returns to choosing');
  // 지우다 실패하면 이유를 보여 주고 다시 고를 수 있어요
  await fk(p, 'choice-ok').click(); await p.evaluate(() => { window.__fbOffline = true; }); await p.locator('dialog[open] button.red').click(); ok(await until(async () => (await p.locator('dialog[open] .err').count()) === 1) && !!store.get('polls/' + pid), 'offline: says so, stays on the choice', await p.locator('dialog[open]').innerText()); await p.evaluate(() => { window.__fbOffline = false; });
  await fk(p, 'choice-ok').click(); await p.locator('dialog[open] button.red').click(); ok(await until(async () => (await dlgOpen(p)) === 0), 'reset finishes');
  const s = await p.evaluate(() => ({ sample: window.__rota.getRoot().teams.every(t => t.sample), saved: localStorage.getItem('rota.v1'), st: window.__rota.sync.status })), cloud = store.get('leaders/u1').json;
  ok(s.sample && !/폰팀|계정팀|부딪힘/.test(s.saved + cloud) && ![...store.docs.keys()].some(k => k.startsWith('polls/')) && s.st === 'saved', 'phone, account and links are all back to the start', [[...store.docs.keys()], s.st]);
  await p.reload(); await p.waitForSelector('.tsw'); await until(() => p.evaluate(() => window.__rota.sync.ready)); ok((await dlgOpen(p)) === 0 && (await p.locator('.sample').count()) === 1, 'no question again after reopening'); ok(p.errs.filter(e => !/offline|network|Failed/i.test(e)).length === 0, 'reset: no errors', p.errs);
}

/* ===== 로딩 화면 ===== */
for (const [name, o] of [['new', {}], ['signed in', { user: U }], ['english', { locale: 'en-US' }]]) {
  const { page: p } = await device(browser, makeStore(), { w: 390, h: 844, date: D, splash: true, motion: true, ...o }); const t0 = Date.now(); await p.addInitScript(() => { const t = setInterval(() => { if (window.__splash0 && document.body && window.__rota && !document.getElementById('splash')) { window.__splashGone = performance.now(); clearInterval(t); } }, 5); }); await p.goto(base, { waitUntil: 'commit' }); await p.waitForSelector('#splash svg');
  ok(await p.evaluate(() => { const r = document.getElementById('splash').getBoundingClientRect(), b = document.querySelector('#splash .dt').getBoundingClientRect(); return r.width === innerWidth && r.height === innerHeight && Math.abs(b.left + b.width / 2 - innerWidth / 2) < 1 && document.elementFromPoint(200, 780).closest('#splash') !== null; }) && (await p.locator('#splash').innerText()).trim() === '', 'splash ' + name + ': covers the screen, only the calendar face');
  await p.waitForSelector('#splash', { state: 'detached' }); const ms = Date.now() - t0; await p.waitForFunction(() => window.__splashGone); const own = await p.evaluate(() => window.__splashGone - window.__splash0); ok(own > 850 && own < 1150 && (await p.locator('.tsw').count()) === 1, 'splash ' + name + ': gone within a second', [own, ms]);
  await p.reload(); ok(await p.evaluate(() => { const s = document.getElementById('splash'); return !s || getComputedStyle(s).display === 'none'; }), 'splash ' + name + ': not again on reload'); ok(p.errs.length === 0, 'splash ' + name + ': no errors', p.errs);
}

/* ===== 테마 색상 ===== */
{
  const { page: p } = await device(browser, makeStore(), { w: 390, h: 844, date: D }); await p.goto(base); await p.waitForSelector('.tsw'); await tab(p, '설정');
  ok((await fk(p, 's-color').innerText()).includes('자두 (기본)') && (await fk(p, 's-color').locator('svg').count()) === 0, 'theme color row: value on the right, no arrow'); await fk(p, 's-color').click(); ok((await p.locator('#sheet .cand').allInnerTexts()).map(x => x.trim()).join() === '자두 (기본),네이비,더스티 블루,샌드 베이지,아이보리,소프트 화이트', 'default and five more');
  await fk(p, 'opt:dusty').click(); ok(!(await sheetOpen(p)) && (await fk(p, 's-color').innerText()).includes('더스티 블루') && await p.evaluate(() => document.documentElement.dataset.color === 'dusty' && document.querySelector('meta[name=theme-color]').content === '#5a728a'), 'choosing applies'); await p.reload(); ok(await p.evaluate(() => document.documentElement.dataset.color === 'dusty'), 'kept after reopening');
  const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => x / 255).map(x => x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
  for (const th of ['light', 'dark']) for (const c of ['plum', 'navy', 'dusty', 'sand', 'ivory', 'white']) {
    await p.evaluate(([th, c]) => { window.__rota.setPref('theme', th); window.__rota.setPref('color', c); }, [th, c]);
    const v = await p.evaluate(() => { const g = k => { const e = document.createElement('i'); e.style.color = 'var(--' + k + ')'; document.body.append(e); const x = getComputedStyle(e).color; e.remove(); return x; }; return Object.fromEntries(['bg', 'surface', 'soft', 'text', 'muted', 'plum', 'plum-fill', 'on-plum', 'plum-soft', 'acc-bg', 'acc-ink'].map(k => [k, g(k)])); });
    const low = [['text', 'bg'], ['muted', 'bg'], ['muted', 'soft'], ['muted', 'plum-soft'], ['plum', 'bg'], ['plum', 'surface'], ['plum', 'plum-soft'], ['on-plum', 'plum-fill']].filter(([a, b]) => cr(v[a], v[b]) < 4.5 && !(c === 'sand' && th === 'light' && a === 'on-plum'));   // 샌드 베이지 버튼의 흰 글자는 사용자가 정한 색이에요 (대비 1.9) 
    ok(!low.length, 'readable: ' + th + ' ' + c, low);
  }
  ok(p.errs.length === 0, 'color: no errors', p.errs);
}

/* ===== 링크 칸은 안내가 있든 없든 제자리, 달 이동 줄은 투명 ===== */
for (const [w, font] of [[390, 'm'], [320, 'x']]) {
  const { page: p } = await device(browser, makeStore(), { w, h: 844, user: U, date: D }); const n = w + ': '; await p.goto(base); await p.waitForSelector('.tsw'); await createTeam(p, { name: '링크팀', roles: ['접수'], members: NAMES }); await p.evaluate(f => window.__rota.setPref('font', f), font);
  for (const t of ['배정표', '일정 취합']) { await tab(p, t); if (t === '배정표') ok(await p.locator('.mnav').first().evaluate(e => getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)'), n + t + ': month bar is transparent'); }
  await fk(p, 'mklink').click(); await p.waitForSelector('dialog[open]'); await p.keyboard.press('Escape'); const y = () => fk(p, 'linkrow').evaluate(e => e.getBoundingClientRect().top + scrollY), y0 = await y(), none = await p.locator('#askcard .redo').count();
  await openSheet(p, 'gather'); await fk(p, 'wd:3').click(); await closeSheet(p); const y1 = await y(), shown = await p.locator('#askcard .redo').count(); await fk(p, 'linkrow').click(); await until(async () => (await p.locator('#askcard .redo').count()) === 0); if (await dlgOpen(p)) await p.keyboard.press('Escape');
  ok(none === 0 && shown === 1 && (w === 320 || y0 === y1) && (await y()) === y1, n + 'link field stays where it is when the hint comes and goes', [y0, y1, await y()]);   // 320px 큰 글자에서는 요일이 늘며 '모이는 날' 줄이 두 줄이 돼요 ok(p.errs.length === 0, n + 'no errors', p.errs);
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
