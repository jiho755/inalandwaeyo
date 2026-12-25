// 고정 틀: 배정표·팀 관리·팀 상세는 아래 버튼이 제자리에 있고 가운데만 넘겨요
import { chromium, startServer, makeStore, device, createTeam, ok, summary } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errs = [];
async function dev(opts = {}, prefs) {
  const d = await device(browser, makeStore(), Object.assign({ w: 390, h: 844 }, opts));
  if (prefs) await d.ctx.addInitScript(v => localStorage.setItem('rota.prefs.v1', v), JSON.stringify(prefs));
  await d.page.goto(base); await d.page.waitForSelector('.tsw'); errs.push(d.page.errs);
  return d.page;
}
const nav = (p, k) => p.locator('nav [data-tab=' + k + ']').click();
const box = (p, sel) => p.locator(sel).first().evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height }; });
const info = p => p.evaluate(() => { const s = document.querySelector('.fscroll'); return { doc: document.documentElement.scrollHeight, vh: innerHeight, y: scrollY, fixed: document.body.classList.contains('fixed'), top: s ? s.scrollTop : null, ch: s ? s.clientHeight : null, sh: s ? s.scrollHeight : null, navTop: document.querySelector('nav').getBoundingClientRect().top }; });
const toEnd = p => p.evaluate(() => { const s = document.querySelector('.fscroll'); s.scrollTop = s.scrollHeight; });
const teams12 = p => p.evaluate(() => { const R = window.__rota, r = R.getRoot(), t = r.teams[0]; const list = []; for (let i = 0; i < 12; i++) list.push(Object.assign(JSON.parse(JSON.stringify(t)), { id: 't' + i, team: (i + 1) + '번 팀' })); R.setRoot(Object.assign(JSON.parse(JSON.stringify(r)), { teams: list, cur: 't0' })); });
const members30 = p => p.evaluate(() => { const R = window.__rota, s = JSON.parse(JSON.stringify(R.getRoot())), t = s.teams.find(x => x.id === s.cur); for (let i = 0; i < 30; i++) { const pid = 'px' + i, n = '팀원' + String(i).padStart(2, '0'); s.people.push({ id: pid, name: n }); t.members.push({ id: 'mx' + i, name: n, roleIds: t.roles.map(r => r.id), personId: pid }); } R.setRoot(s); });
// 버튼이 끝까지 넘겨도 그대로인지
async function pinned(p, sel, label) {
  const a = await box(p, sel), i = await info(p);
  await toEnd(p); await sleep(100);
  const b = await box(p, sel), j = await info(p);
  ok(i.fixed && i.doc <= i.vh, label + ': the document does not scroll', i);
  ok(j.top > 0 && j.sh > j.ch, label + ': the middle area scrolls', j);
  ok(Math.abs(a.top - b.top) < 0.5 && Math.abs(a.bottom - b.bottom) < 0.5 && b.bottom < j.navTop, label + ': the button stays put', [a, b]);
}

/* ===== 1. 팀 1개: 예전 자리(탭 바 위 1.75rem) ===== */
{
  const p = await dev(); await createTeam(p, { name: '우리팀' }); await p.locator('[data-fk=pback]').click();
  const b = await box(p, '[data-fk=teamadd]'), i = await info(p);
  ok(Math.abs(b.bottom - (i.navTop - 28)) <= 1.5 && i.doc <= i.vh, 'one team: 팀 추가 is at the bottom, above the tab bar', [b, i]);
  ok(!(await p.evaluate(() => document.querySelector('.frame').classList.contains('more'))), 'short list: no separator line');
  await p.screenshot({ path: '/tmp/fixbot-teams-short.png' });
}

/* ===== 2. 팀 12개 ===== */
for (const scheme of ['light', 'dark']) {
  const p = await dev({ colorScheme: scheme }); await teams12(p); await nav(p, 'people');
  await p.waitForFunction(() => document.querySelector('.frame').classList.contains('more'), null, { timeout: 2000 }).catch(() => {});
  ok(await p.evaluate(() => document.querySelector('.frame').classList.contains('more')), scheme + ' long list: separator line while more is below');
  await p.screenshot({ path: '/tmp/fixbot-teams-long-' + scheme + '.png' });
  await pinned(p, '[data-fk=teamadd]', scheme + ' 12 teams');
  ok(!(await p.evaluate(() => document.querySelector('.frame').classList.contains('more'))), scheme + ' at the end the line goes away');
  if (scheme === 'dark') continue;
  // 저절로 다시 그려도 보던 자리 그대로
  await p.evaluate(() => { document.querySelector('.fscroll').scrollTop = 200; window.__rota.setStatus('saved'); });
  ok((await info(p)).top === 200, 'scroll position survives a background re-render', await info(p));
  await nav(p, 'people'); ok((await info(p)).top === 0, 'tapping the tab again goes to the top');
  await toEnd(p); await nav(p, 'plan'); await nav(p, 'people'); ok((await info(p)).top === 0, 'switching tabs starts at the top');
  // 손으로 넘길 때만 막대가 보여요
  await p.mouse.move(190, 400); await p.mouse.wheel(0, 300); await sleep(250);
  const bar = await p.evaluate(() => { const b = document.querySelector('.fmid > .fbar'); return { hidden: b.hidden, on: b.classList.contains('on'), pbar: getComputedStyle(document.getElementById('pbar')).display }; });
  ok(!bar.hidden && bar.on && bar.pbar === 'none', 'own fading bar, page bar hidden', bar);
  await toEnd(p); await p.locator('[data-fk=teamadd]').click(); ok((await p.locator('#ntName').count()) === 1, '팀 추가 works after scrolling');
  const c = await box(p, '[data-fk=ntcreate]'), k = await info(p);
  ok(k.fixed && k.doc <= k.vh && Math.abs(c.bottom - (k.navTop - 28)) <= 1.5, '팀 만들기 is pinned at the bottom too', [c, k]);
  // 일정 취합·설정은 예전처럼 화면 전체
  await p.locator('[data-fk=ntback]').click(); await nav(p, 'settings');
  ok(await p.evaluate(() => !document.body.classList.contains('framed') && !document.body.classList.contains('fixed')), '설정 keeps the page scroll');
}

/* ===== 3. 팀 상세, 팀원 30명 ===== */
for (const scheme of ['light', 'dark']) {
  const p = await dev({ colorScheme: scheme }); await createTeam(p, { name: '우리팀', roles: ['안내', '음향'] }); await members30(p);
  await p.screenshot({ path: '/tmp/fixbot-team-long-' + scheme + '.png' });
  await pinned(p, '[data-fk=teamdel]', scheme + ' 30 members');
  if (scheme === 'dark') continue;
  await p.evaluate(() => { document.querySelector('.fscroll').scrollTop = 0; });
  await p.locator('#newMember').click(); await p.locator('#newMember').pressSequentially('새사람');
  await p.evaluate(() => window.__rota.setStatus('saved'));
  ok((await p.locator('#newMember').inputValue()) === '새사람' && (await p.evaluate(() => document.activeElement.id)) === 'newMember', 'typed text and focus survive a re-render');
  await p.locator('#newMember').press('Enter'); await sleep(200);
  const f = await box(p, '#newMember'), m = await box(p, '.fscroll');
  ok((await p.locator('.mrow', { hasText: '새사람' }).count()) === 1 && f.top >= m.top && f.bottom <= m.bottom && (await p.evaluate(() => document.activeElement.id)) === 'newMember', 'adding a member keeps the field focused and visible', [f, m]);
  await p.locator('#msearch').fill('팀 원 0');
  ok((await p.locator('.mlist .mrow[data-fk^="medit:"]').count()) === 10, 'member search ignores spaces');
  await p.locator('#msearch').fill('');
  await p.evaluate(() => { const s = document.querySelector('.fscroll'); s.scrollTop = 500; }); await p.locator('.mrow').nth(12).scrollIntoViewIfNeeded(); const y = (await info(p)).top;
  await p.locator('.mrow').nth(12).click(); await p.locator('dialog[open] [data-fk=medit-cancel]').click(); await sleep(150);
  ok(Math.abs((await info(p)).top - y) <= 2, 'closing the edit dialog keeps the position', [y, (await info(p)).top]);
  // 낮은 화면(가로 등)에서는 화면 전체를 넘기고, 다시 커지면 고정해요
  await p.setViewportSize({ width: 390, height: 420 }); await sleep(200);
  let i = await info(p); ok(!i.fixed && i.doc > i.vh && i.y > 0, 'very short screen falls back to page scroll at the same place', i);
  await p.setViewportSize({ width: 390, height: 844 }); await sleep(200);
  i = await info(p); ok(i.fixed && i.top > 0 && i.doc <= i.vh, 'and is pinned again when taller', i);
}

/* ===== 4. 배정표 ===== */
for (const scheme of ['light', 'dark']) {
  const p = await dev({ colorScheme: scheme, user: { uid: 'u1', email: 'a@b.com' } }); await createTeam(p, { name: '우리팀', roles: ['안내', '음향', '영상', '자막'] }); await members30(p);
  await p.evaluate(() => { const R = window.__rota, s = R.getState(); s.roles.forEach(r => r.need = 4); s.weekdays[s.month] = [0]; R.fillMonth(); });
  await nav(p, 'plan');
  await p.evaluate(() => { const s = window.__rota.getState(), m = s.month; s.answered[m] = [s.members[0].id]; }); await nav(p, 'plan');
  const link = 'button[data-fk=share]';   // 배정표에는 답 받는 링크 버튼이 없어서 배정결과 공유 버튼으로 봐요
  await p.screenshot({ path: '/tmp/fixbot-plan-long-' + scheme + '.png' });
  // 배정표는 고정하지 않아요: 화면 전체가 넘어가고 버튼은 내용 끝(달력 아래)에 붙어요. 날짜 카드는 시트로 옮겨서 낮은 화면으로 넘길 거리를 만들어요
  await p.setViewportSize({ width: 390, height: 420 }); await sleep(200);
  const pl = await p.evaluate(sel => { const b = document.querySelector(sel), c = document.querySelector('main button[data-fk^="cal:"]'), sh = document.querySelector('[data-fk=share]');
    return { frame: !!document.querySelector('main .frame'), fixed: document.body.classList.contains('fixed'), doc: document.documentElement.scrollHeight, vh: innerHeight,
      after: !!(b && c && (c.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)) && !document.getElementById('daycard') && !document.querySelector('[data-fk=planmklink],[data-fk=plansendlink]'), top: b && b.getBoundingClientRect().top }; }, link);
  ok(!pl.frame && !pl.fixed && pl.doc > pl.vh, scheme + ' 배정표 scrolls as a whole page', pl);
  ok(pl.after, scheme + ' share button follows the calendar, no day card in the page, no link button', pl);
  await p.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await sleep(150);
  const top2 = await p.evaluate(sel => document.querySelector(sel).getBoundingClientRect().top, link);
  ok(top2 < pl.top - 20, scheme + ' share button moves with the page', [pl.top, top2]);
  await p.screenshot({ path: '/tmp/fixbot-plan-long-end-' + scheme + '.png' });
  await p.locator('[data-fk=mnext]').click(); await sleep(150); ok((await p.evaluate(() => scrollY)) === 0, scheme + ' changing month starts at the top');
}

/* ===== 5. 320×640, 가장 큰 글자 / 넓은 화면 ===== */
for (const [w, h, font, tag] of [[320, 640, 'x', '320x'], [1280, 800, 'm', 'wide']]) {
  const p = await dev({ w, h }, { font }); await teams12(p);
  for (const [k, sel] of [['people', '.fmid']]) {
    await nav(p, k); const m = await box(p, sel), i = await info(p);
    ok(i.fixed ? m.h >= 160 && i.doc <= i.vh : i.doc >= i.vh, tag + ' ' + k + ': enough room in the middle (or page scroll)', [m, i]);
    ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, tag + ' ' + k + ': no sideways overflow');
    await p.screenshot({ path: '/tmp/fixbot-' + tag + '-' + k + '.png' });
  }
  await nav(p, 'plan'); ok(!(await p.locator('main .frame').count()), tag + ' plan: no fixed frame'); await p.screenshot({ path: '/tmp/fixbot-' + tag + '-plan.png' });
  await nav(p, 'people'); await p.locator('.tcard').first().click(); await p.screenshot({ path: '/tmp/fixbot-' + tag + '-team.png' });
}
ok(errs.every(e => !e.length), 'no errors', errs.flat());
const bad = summary(); await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
