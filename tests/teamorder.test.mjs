// 팀 순서 바꾸기, 상단 고정
import { chromium, startServer, makeStore, device, ok, summary, createTeam } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });

const nav = (p, i) => p.locator('nav button').nth(i).click();
const names = p => p.evaluate(() => window.__rota.getRoot().teams.map(t => t.team));
const stored = p => p.evaluate(() => JSON.parse(window.__rota.serRoot()).teams.map(t => [t.team, t.pinned === true]));
const local = p => p.evaluate(() => { for (let i = 0; i < localStorage.length; i++) { try { const o = JSON.parse(localStorage.getItem(localStorage.key(i))); if (o && o.v === 2 && o.teams) return o.teams.map(t => [t.team, t.pinned === true]); } catch (e) { /* skip */ } } return null; });
const shown = p => p.locator('.tcard .tc-h b').allInnerTexts();
const card = (p, n) => p.locator('.tord', { has: p.locator('.tc-h b', { hasText: new RegExp('^' + n + '$') }) });
const is = async (p, want, label) => ok((await names(p)).join() === want && (await shown(p)).join() === want, label, [(await names(p)).join(), (await shown(p)).join()]);
const center = async loc => { const r = await loc.boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };

async function setup(opts) {
  const d = await device(browser, makeStore(), opts), p = d.page;
  await p.goto(base); await p.waitForSelector('.tsw');
  // 새 팀은 고정 안 한 팀 맨 위에 들어가요: 라→다→나→가 순서로 만들면 가·나·다·라가 돼요
  await createTeam(p, { name: '라팀' });
  for (const n of ['다팀', '나팀']) await createTeam(p, { name: n, reset: false });
  await createTeam(p, { name: '가팀', members: ['하나'], reset: false });
  await nav(p, 2); if (await p.locator('button[data-fk=pback]').count()) await p.locator('button[data-fk=pback]').click();
  return d;
}

// 마우스, 버튼, 고정
{
  const d = await setup({ w: 360, h: 800 }), p = d.page;
  await is(p, '가팀,나팀,다팀,라팀', 'start order, new teams on top of the unpinned ones');
  await p.locator('button[data-fk=reorder]').click();
  ok(await p.locator('.tord').count() === 4 && await p.locator('button[data-fk=teamadd]').count() === 0 && await p.locator('button[data-fk=orderdone]').count() === 1, 'edit mode: 완료 replaces 팀 추가');
  ok(await card(p, '가팀').locator('button[aria-label="위로"]').isDisabled() && await card(p, '라팀').locator('button[aria-label="아래로"]').isDisabled(), 'ends disabled');
  await card(p, '가팀').locator('.tc-h').click();
  ok(await p.locator('#teamName').count() === 0, 'card not clickable in edit mode');
  await card(p, '가팀').locator('button[aria-label="아래로"]').click();
  await is(p, '나팀,가팀,다팀,라팀', '↓ moves down');
  await card(p, '가팀').locator('button[aria-label="위로"]').click();
  await is(p, '가팀,나팀,다팀,라팀', '↑ moves up');
  ok(await p.evaluate(() => document.activeElement.getAttribute('aria-label')) === '아래로', 'focus stays on the other arrow at the end');
  ok((await local(p)).map(x => x[0]).join() === '가팀,나팀,다팀,라팀', 'saved right away');

  // 마우스로 끌기: 첫 카드를 셋째 자리로
  const a = await center(card(p, '가팀').locator('.tgrip')), c = await card(p, '다팀').boundingBox();
  await p.mouse.move(a.x, a.y); await p.mouse.down();
  await p.mouse.move(a.x, c.y + c.height / 2 + 12, { steps: 10 });
  ok(await p.locator('.tord.lift').count() === 1 && await p.locator('.tord-gap').count() === 1, 'lifted card and gap while dragging');
  await p.screenshot({ path: '/tmp/teamorder-middrag.png' });
  await p.mouse.up();
  await is(p, '나팀,다팀,가팀,라팀', 'mouse drag moves');
  ok(await p.locator('.tord-gap, .tord.lift').count() === 0, 'drag cleaned up');

  // Esc는 끌기만 취소해요
  const b = await center(card(p, '나팀').locator('.tgrip'));
  await p.mouse.move(b.x, b.y); await p.mouse.down(); await p.mouse.move(b.x, b.y + 250, { steps: 5 });
  await p.keyboard.press('Escape'); await p.mouse.up();
  await is(p, '나팀,다팀,가팀,라팀', 'Esc cancels drag');
  ok(await p.locator('.tord').count() === 4, 'still in edit mode after cancelling drag');

  // 고정
  await card(p, '라팀').locator('button[aria-label="상단 고정"]').click();
  await is(p, '라팀,나팀,다팀,가팀', 'pin jumps to top');
  ok(await card(p, '라팀').locator('button[aria-label="고정 풀기"][aria-pressed=true]').count() === 1, 'pin toggle pressed');
  await card(p, '가팀').locator('button[aria-label="상단 고정"]').click();
  await is(p, '라팀,가팀,나팀,다팀', 'second pin goes to end of pinned group');
  ok(await card(p, '가팀').locator('button[aria-label="아래로"]').isDisabled() && await card(p, '나팀').locator('button[aria-label="위로"]').isDisabled(), 'arrows stop at group boundary');

  // 경계는 끌어서 못 넘어요 (양쪽)
  for (const [n, dy, want] of [['다팀', -600, '라팀,가팀,다팀,나팀'], ['라팀', 600, '가팀,라팀,다팀,나팀']]) {
    const g = await center(card(p, n).locator('.tgrip'));
    await p.mouse.move(g.x, g.y); await p.mouse.down(); await p.mouse.move(g.x, g.y + dy, { steps: 12 }); await p.mouse.up();
    await is(p, want, 'drag cannot cross boundary: ' + n);
  }
  await card(p, '가팀').locator('button[aria-label="고정 풀기"]').click();
  await is(p, '라팀,가팀,다팀,나팀', 'unpin goes to start of unpinned');

  await p.locator('button[data-fk=orderdone]').click();
  ok(await p.locator('.tord').count() === 0 && await p.locator('button[data-fk=teamadd]').count() === 1, '완료 leaves edit mode');
  ok(await p.locator('.tcard .pinmark').count() === 1 && await p.locator('.tcard').first().locator('.pinmark').count() === 1, 'pin icon on pinned card');
  await p.screenshot({ path: '/tmp/teamorder-list.png' });

  await p.locator('button[data-fk=reorder]').click(); await p.keyboard.press('Escape');
  ok(await p.locator('.tord').count() === 0, 'Esc leaves edit mode');
  await p.locator('button[data-fk=reorder]').click(); await nav(p, 2);
  ok(await p.locator('.tord').count() === 0, '팀 관리 tab leaves edit mode');
  await p.locator('button[data-fk=reorder]').click(); await p.evaluate(() => window.__appBack());
  ok(await p.locator('.tord').count() === 0 && await p.locator('button[data-fk=reorder]').count() === 1, 'Android back leaves edit mode');
  await p.locator('button[data-fk=reorder]').click(); await nav(p, 0); await nav(p, 2);
  ok(await p.locator('.tord').count() === 0, 'other tab leaves edit mode');

  await p.reload(); await p.waitForSelector('nav'); await nav(p, 2);
  await is(p, '라팀,가팀,다팀,나팀', 'order persists after reload');
  ok(JSON.stringify(await stored(p)) === JSON.stringify([['라팀', true], ['가팀', false], ['다팀', false], ['나팀', false]]) && JSON.stringify(await local(p)) === JSON.stringify(await stored(p)), 'saved JSON has order and pinned', await local(p));

  for (const tab of [0, 1]) {
    await nav(p, tab);
    await p.locator('.tsw').click();
    ok((await p.locator('dialog[open] .cand .nm').allInnerTexts()).map(x => x.trim()).join() === '라팀,가팀,다팀,나팀' && await p.locator('dialog[open] .cand').first().locator('.pinmark').count() === 1 && await p.locator('dialog[open] .pinmark').count() === 1, 'picker order and pin, tab ' + tab);
    await p.locator('dialog[open] .cand', { hasText: '라팀' }).click();
    ok(await p.locator('.tsw .pinmark').count() === 1, 'picker button shows pin, tab ' + tab);
  }

  // 새 팀은 고정한 팀 바로 아래에, 삭제해도 나머지 순서는 그대로
  await createTeam(p, { name: '마팀', reset: false });
  ok((await names(p)).join() === '라팀,마팀,가팀,다팀,나팀', 'new team right under the pinned ones', await names(p));
  if (await p.locator('button[data-fk=pback]').count()) await p.locator('button[data-fk=pback]').click();
  ok(await p.locator('.tcard.newteam', { hasText: '마팀' }).count() === 1 && await p.locator('.tcard.newteam').count() >= 1 && (await p.locator('.tcard.newteam', { hasText: '마팀' }).evaluate(e => getComputedStyle(e, '::after').content)) === '"N"', 'new team card shows the red N');
  await p.evaluate(() => { const R = window.__rota, r = JSON.parse(R.serRoot()); r.teams.forEach(t => { if (t.createdAt) t.createdAt -= 3 * 864e5 + 1000; }); R.setRoot(r); });
  ok(await p.locator('.tcard.newteam').count() === 0, 'N goes away after 3 days');
  await p.locator('.tcard', { hasText: '마팀' }).click();
  await p.locator('button[data-fk=teamdel]').click(); await p.locator('dialog[open] .btn.fill').click();
  await p.locator('.tcard', { hasText: '가팀' }).click(); await p.locator('button[data-fk=teamdel]').click(); await p.locator('dialog[open] .btn.fill').click();
  ok((await names(p)).join() === '라팀,다팀,나팀', 'delete keeps order', await names(p));
  // 팀이 하나면 버튼이 없어요
  await p.evaluate(() => { const R = window.__rota, r = JSON.parse(R.serRoot()); r.teams = r.teams.slice(0, 1); R.setRoot(r); });
  ok(await p.locator('button[data-fk=reorder]').count() === 0, 'no button with one team');
  ok(p.errs.length === 0, 'no errors', p.errs);
  await d.ctx.close();
}

// 터치, 긴 목록의 자동 넘김, 좁은 화면
for (const [w, scheme] of [[360, 'light'], [320, 'dark']]) {
  const d = await setup({ w, h: 640, touch: true, colorScheme: scheme }), p = d.page;
  await p.locator('button[data-fk=reorder]').click();
  await p.screenshot({ path: '/tmp/teamorder-edit-' + scheme + '.png' });
  ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, w + ' no overflow');
  ok(await p.locator('.tord .icon-btn, .tgrip').evaluateAll(l => l.every(e => e.offsetWidth >= 44 && e.offsetHeight >= 44)), w + ' touch targets');
  const cdp = await d.ctx.newCDPSession(p);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const a = await center(card(p, '가팀').locator('.tgrip')), c = await card(p, '나팀').boundingBox();
  const to = c.y + c.height / 2 + 12;
  await touch('touchStart', a.x, a.y);
  for (let i = 1; i <= 8; i++) await touch('touchMove', a.x, a.y + (to - a.y) * i / 8);
  await p.waitForSelector('.tord.lift');
  await touch('touchEnd');
  await is(p, '나팀,가팀,다팀,라팀', w + ' touch drag moves');

  // 끝 가까이 대고 있으면 저절로 넘겨서 맨 아래까지 가요
  for (const n of ['마팀', '바팀', '사팀', '아팀']) await createTeam(p, { name: n, reset: false });
  await nav(p, 2); await nav(p, 2);
  await p.locator('button[data-fk=reorder]').click();
  await p.locator('.fscroll').evaluate(e => e.scrollTop = 0);
  const g = await center(card(p, '아팀').locator('.tgrip')), box = await p.locator('.fscroll').boundingBox();   // 새 팀은 위에 쌓여서 맨 위 카드는 아팀
  await touch('touchStart', g.x, g.y);
  await touch('touchMove', g.x, g.y + 40);
  await touch('touchMove', g.x, box.y + box.height - 4);
  await p.waitForFunction(() => { const s = document.querySelector('.fscroll'); return s.scrollTop >= s.scrollHeight - s.clientHeight - 1; }, null, { timeout: 5000 }).catch(() => {});
  ok(await p.locator('.fscroll').evaluate(e => e.scrollTop > 100), w + ' auto-scrolls near the edge');
  await touch('touchEnd');
  ok((await names(p)).at(-1) === '아팀', w + ' dropped at the end after auto-scroll', await names(p));
  ok(p.errs.length === 0, 'no errors', p.errs);
  await d.ctx.close();
}

// 영어
{
  const d = await setup({ w: 360, h: 800 }), p = d.page;
  await p.evaluate(() => { const R = window.__rota, r = JSON.parse(R.serRoot()); ['Alpha', 'Bravo', 'Charlie', 'Delta'].forEach((n, i) => { r.teams[i].team = n; r.teams[i].members.forEach(m => { m.name = 'Sam'; }); }); r.people.forEach(x => { x.name = 'Sam'; }); R.setLang('en'); R.setRoot(r); });
  const leak = () => p.evaluate(() => { const bad = [], re = /[가-힣]/; document.querySelectorAll('main, nav, dialog[open]').forEach(el => { if (re.test(el.innerText)) bad.push(el.innerText); el.querySelectorAll('[aria-label]').forEach(x => { if (re.test(x.getAttribute('aria-label'))) bad.push(x.getAttribute('aria-label')); }); }); return bad; });
  await p.locator('button[data-fk=reorder]').click();
  await p.locator('.tord button[aria-label="Pin to top"]').last().click();
  ok((await leak()).length === 0, 'en edit mode no Hangul', await leak());
  await p.screenshot({ path: '/tmp/teamorder-edit-en.png' });
  await p.locator('button[data-fk=orderdone]').click();
  ok((await leak()).length === 0, 'en list no Hangul', await leak());
  await nav(p, 0); await p.locator('.tsw').click();
  ok((await leak()).length === 0, 'en picker no Hangul', await leak());
  ok((await p.evaluate(() => [...window.__rota.missingKeys])).length === 0, 'no missing keys', await p.evaluate(() => [...window.__rota.missingKeys]));
  ok(p.errs.length === 0, 'no errors', p.errs);
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
