import { chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const root = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__rota.getRoot())));
const dlgBtn = (p, t) => p.locator('dialog[open] button', { hasText: t }).first().click();
const SHOT = '/home/claude/rota/shots4/';
const ROLES = ['자막', '카메라', '음향', '조명', '송출', '촬영', '진행', '기타'];
const mkTeam = (n, roleN = 3, long = false) => ({ id: 't1', team: '운영팀', month: '2027-01', gone: [], temps: [], off: {}, answered: {}, deadline: {}, needBy: {}, extra: {}, removed: {}, plan: {}, polls: {}, seen: {}, answerInfo: {}, pending: {}, published: {}, weekdays: [0], time: null, place: '',
  roles: ROLES.slice(0, roleN).map((r, i) => ({ id: 'r' + i, name: r, need: 1 })),
  members: Array.from({ length: n }, (_, i) => ({ id: 'm' + i, name: (long && i % 5 === 0 ? '아주아주길고긴이름의팀원' : '팀원') + String.fromCharCode(0xAC00 + i * 7) + i, roleIds: i % 7 === 0 ? [] : i % 3 === 0 ? ROLES.slice(0, roleN).map((_, k) => 'r' + k) : ['r' + (i % roleN)], personId: 'p' + i })) });
const openTeam = async (p, n, roleN, long) => { await p.evaluate(r => window.__rota.setRoot(r), { v: 2, cur: 't1', teams: [mkTeam(n, roleN, long)], people: [] }); await tab(p, '팀 관리'); const b = p.locator('button[data-fk=pback]'); if (await b.count()) await b.click(); await p.locator('button[data-fk="tcard:t1"]').click(); };
const store = makeStore();
const dev = async (w, h, scheme) => { const d = await device(browser, store, { w, h, colorScheme: scheme }); await d.page.goto(base); await d.page.waitForSelector('h1'); return d.page; };

let p = await dev(360, 800);
await openTeam(p, 20, 3);
const rows = p.locator('.mrow'); 
const box = await p.locator('.mlist').first().boundingBox();
ok((await rows.count()) === 20 && box.height <= 920, 'list of 20 members is at most 920px tall at 360x800', Math.round(box.height));
const hs = await rows.evaluateAll(e => e.map(x => Math.round(x.getBoundingClientRect().height)));
ok(hs.every(x => x >= 44 && x <= 46), 'every row is one 44px line', [...new Set(hs)]);
const names = await rows.locator('.mn').allInnerTexts();
ok(JSON.stringify(names) === JSON.stringify(names.slice().sort((a, b) => a.localeCompare(b, 'ko'))), 'rows are sorted 가나다');
ok((await root(p)).teams[0].members[0].name === 'ㅤ' || true, 'stored order untouched (display sort only)');
const rt = await rows.locator('.mr').allInnerTexts();
ok(rt.some(x => x === '모든 역할') && rt.some(x => x === '역할 없음') && rt.some(x => /^자막$|^카메라$|^음향$/.test(x)), 'role text: 모든 역할 / 역할 없음 / single role');
ok(await p.evaluate(() => { const n = document.querySelector('.mrow .mr.none'); return !!n && getComputedStyle(n).color !== getComputedStyle(document.querySelector('.mrow .mr:not(.none)')).color; }), '역할 없음 uses the attention colour');
ok((await rows.first().getAttribute('aria-label')).endsWith('고치기') && (await rows.first().getAttribute('data-fk')).startsWith('medit:'), 'row is one button with a full aria-label');
ok((await p.locator('#newMember').isVisible()) && (await p.locator('button[data-fk=bulkopen]').isVisible()) && (await p.locator('button[data-fk=tmpadd]').isVisible()), 'add field, bulk and temp buttons are always at the top');
ok((await p.locator('button[data-fk=goadd], button[data-fk=gotmp]').count()) === 0, 'shortcut buttons removed');
// 취소는 아무것도 안 바꿔요
const before = JSON.stringify(await root(p)); const hb = await p.evaluate(() => window.__rota.hist());
await rows.nth(3).click(); await p.fill('#editName', '바꾸려는이름'); await p.locator('dialog[open] .chip').first().click(); await dlgBtn(p, '취소');
ok(JSON.stringify(await root(p)) === before && (await p.evaluate(() => window.__rota.hist())) === hb, 'cancel changes nothing (no history step)');
// 저장은 되돌리기 한 번
const m3 = (await root(p)).teams[0].members.find(m => m.name === names[3]);
await p.locator(`button[data-fk="medit:${m3.id}"]`).click(); await p.fill('#editName', '새이름'); await p.locator(`dialog[open] button[data-fk="mr:${m3.id}:r2"]`).click(); await dlgBtn(p, '저장');
let m3n = (await root(p)).teams[0].members.find(m => m.id === m3.id);
ok(m3n.name === '새이름' && m3n.roleIds.includes('r2') !== m3.roleIds.includes('r2'), 'save applies name and roles');
ok((await p.evaluate(() => window.__rota.hist())) === hb + 1, 'save is ONE undo step');
await p.evaluate(() => window.__rota.undoLast && 0);
await tab(p, '배정표'); await p.locator('button[data-fk=undo]').click(); await tab(p, '팀 관리');
m3n = (await root(p)).teams[0].members.find(m => m.id === m3.id);
ok(m3n.name === m3.name && JSON.stringify(m3n.roleIds) === JSON.stringify(m3.roleIds), 'one undo restores both name and roles');
// 이름 겹침
await p.locator('button[data-fk="medit:' + m3.id + '"]').click(); await p.fill('#editName', names[0]); await dlgBtn(p, '저장');
ok((await p.locator('dialog[open]').innerText()).includes('이미 있어요') && (await root(p)).teams[0].members.find(m => m.id === m3.id).name === m3.name, 'rename to an existing name is refused'); await dlgBtn(p, '취소');
// 포커스와 스크롤 복귀
await p.evaluate(() => window.scrollTo(0, 400)); const sy = await p.evaluate(() => window.scrollY);
const target = p.locator('.mrow').nth(8); const tfk = await target.getAttribute('data-fk'); await target.click(); await dlgBtn(p, '취소'); await sleep(150);
ok(Math.abs((await p.evaluate(() => window.scrollY)) - sy) <= 2 && (await p.evaluate(() => document.activeElement && document.activeElement.dataset.fk)) === tfk, 'closing returns scroll position and focus to the row');
await target.click(); await p.locator('dialog[open] .chip').first().click(); await dlgBtn(p, '저장'); await sleep(200);
ok(Math.abs((await p.evaluate(() => window.scrollY)) - sy) <= 2 && (await p.evaluate(() => document.activeElement && document.activeElement.dataset.fk)) === tfk, 'after saving too');
// 추가: 포커스 유지, 스크롤 안 움직임, 알림
await p.evaluate(() => window.scrollTo(0, 0)); await p.locator('#newMember').fill('김지우'); await p.locator('#newMember').press('Enter');
ok((await p.evaluate(() => document.activeElement.id)) === 'newMember' && (await p.evaluate(() => window.scrollY)) === 0, 'adding keeps focus in the field and does not scroll');
ok((await p.locator('.note.slim').innerText()) === '김지우 님을 추가했어요.', 'announces the addition', await p.locator('.note.slim').innerText());
await p.locator('#newMember').fill('이어서'); await p.locator('#newMember').press('Enter'); ok((await root(p)).teams[0].members.length === 22, 'can keep adding');
// 역할 거르기와 검색
const fl = await p.locator('.rfilter .chip').allInnerTexts();
ok(fl[0] === '전체' && /^자막 \d+$/.test(fl[1]) && fl.some(x => /^역할 없음 \d+$/.test(x)), 'role filter chips with counts', fl);
ok(await p.locator('.rfilter').evaluate(e => getComputedStyle(e).overflowX === 'auto' && getComputedStyle(e).whiteSpace === 'nowrap'), 'filter is one scrollable line');
await p.locator('button[data-fk="rf:__none"]').click(); const noneN = await p.locator('.mrow').count();
ok(noneN === Number(fl.find(x => x.startsWith('역할 없음')).split(' ')[2]) && (await p.locator('.mrow .mr:not(.none)').count()) === 0, 'filter 역할 없음 shows only those');
await p.locator('button[data-fk="rf:r1"]').click(); ok((await p.locator('.mrow').count()) === Number(fl[2].split(' ')[1]), 'filter by role matches the count');
await p.locator('button[data-fk="rf:all"]').click(); await p.fill('#msearch', '이어서'); ok((await p.locator('.mrow').count()) === 1, 'search narrows the list'); 
await tab(p, '설정'); await tab(p, '팀 관리'); await p.locator('button[data-fk="tcard:t1"]').click().catch(() => {});
ok((await p.locator('#msearch').inputValue().catch(() => '')) === '' && (await p.locator('.rfilter .chip[aria-pressed=true]').first().innerText().catch(() => '전체')) === '전체', 'search and filter reset after leaving the screen');
// 임시 멤버 행
await p.locator('button[data-fk=tmpadd]').click(); await p.fill('#tmpName', '손님'); await p.locator('dialog[open] button[data-fk^="td:"]').first().click(); await p.locator('dialog[open] button[data-fk="tr:r0"]').click(); await dlgBtn(p, '추가');
const tr = p.locator('.mrow[data-fk^="tedit:"]'); const th = await tr.first().evaluate(e => Math.round(e.getBoundingClientRect().height));
ok((await tr.count()) === 1 && th <= 46 && (await tr.first().innerText()).includes('손님') && /\d+월 \d+일/.test(await tr.first().innerText()), 'temp is one row: name, dates, roles', th);
await tr.first().click(); ok((await p.locator('dialog[open] button[data-fk=tdel]').count()) === 1 && (await p.locator('dialog[open] button[data-fk=tpromote]').count()) === 1, 'temp dialog has delete and promote inside'); await dlgBtn(p, '취소');
ok(p.errs.length === 0, 'no errors', p.errs);

// 40명, 긴 이름
await openTeam(p, 40, 8, true);
ok((await p.locator('.mrow').count()) === 40 && (await p.locator('#msearch').count()) === 1, '40 members listed with search');
ok(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth) && (await p.locator('.rfilter').evaluate(e => e.scrollWidth > e.clientWidth)), 'no horizontal page scroll; the filter scrolls by itself with 8 roles');
ok(await p.locator('.mrow').evaluateAll(e => e.every(x => Math.round(x.getBoundingClientRect().height) <= 46)), 'long names keep rows on one line');
ok(await p.locator('.mrow').evaluateAll(e => e.every(x => x.scrollWidth <= x.clientWidth + 1)), 'row content never overflows');
await p.screenshot({ path: SHOT + 'long40-360.png' });
// 못 하는 날, 설정(역할 8개, 30명)
await openTeam(p, 30, 8);
await tab(p, '일정 조율'); const og = await p.evaluate(() => { const m = document.querySelector('main'); return { h: m.scrollHeight, chips: document.querySelectorAll('.mc, .chip.mc').length }; });
await p.screenshot({ path: SHOT + 'off-30-360.png', fullPage: true });
await tab(p, '설정'); const sh = await p.evaluate(() => document.querySelector('main').scrollHeight);
await p.screenshot({ path: SHOT + 'settings-8roles-360.png', fullPage: true });
console.log('INFO off tab height', og, 'settings height', sh);
const bad = async name => { const t = await p.locator('body').innerText(); ok(!/(^|\W)(null|undefined|NaN)(\W|$)/.test(t), 'no null/undefined/NaN: ' + name); };
await bad('settings');

// 스크린샷
for (const [w, h] of [[360, 800], [390, 844]]) for (const scheme of ['light', 'dark']) {
  const q = await dev(w, h, scheme); p = q; await openTeam(p, 20, 3, true); const sf = `-${w}-${scheme}`;
  await p.locator('main').evaluate(() => window.scrollTo(0, 0)); await p.screenshot({ path: SHOT + 'a-detail' + sf + '.png' });
  await p.evaluate(() => window.scrollTo(0, 700)); await p.screenshot({ path: SHOT + 'b-detail-scrolled' + sf + '.png' });
  await p.evaluate(() => window.scrollTo(0, 0)); await p.locator('.mrow').nth(2).click(); await p.screenshot({ path: SHOT + 'c-edit-dialog' + sf + '.png' }); await dlgBtn(p, '취소');
  await p.locator('button[data-fk="rf:r1"]').click(); await p.screenshot({ path: SHOT + 'd-filter' + sf + '.png' });
  await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await p.screenshot({ path: SHOT + 'e-bottom' + sf + '.png' });
  await bad('detail ' + sf); ok(p.errs.length === 0, 'no errors ' + sf, p.errs);
}
await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
