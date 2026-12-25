// 일정 취합: 링크를 보낸 뒤의 상황을 배정표와 같은 모양의 카드 하나에 보여 줘요 (2026-12-26)
import { chromium, startServer, makeStore, device, ok, summary, createTeam, openSheet, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' }, NAMES = ['김서연', '이도윤', '박하준', '최지우'];
const fk = (p, k) => p.locator('[data-fk="' + k + '"]'), nav = (p, i) => p.locator('nav button').nth(i).click();
for (const [w, scheme, font] of [[390, 'light', 'm'], [360, 'dark', 'x'], [320, 'light', 'm']]) {
  const n = `${w} ${scheme} ${font}: `, store = makeStore(), d = await device(browser, store, { w, h: 844, user: U, colorScheme: scheme }), p = d.page; await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await d.ctx.addInitScript(f => { if (!localStorage.getItem('rota.prefs.v1')) localStorage.setItem('rota.prefs.v1', JSON.stringify({ font: f })); }, font);
  await p.goto(base); await p.waitForSelector('nav button'); await createTeam(p, { name: '미디어팀', roles: ['방송'], members: NAMES }); await until(() => p.evaluate(() => window.__rota.sync.ready)); await nav(p, 1);
  const card = async () => (await p.locator('#askcard').innerText()).split(/\n+/).map(x => x.trim()).filter(Boolean), again = async () => { await nav(p, 0); await nav(p, 1); };
  const set = fn => p.evaluate(src => { const R = window.__rota, s = R.getState(); (0, eval)('(' + src + ')')(s, R); }, fn.toString()).then(again), shot = k => p.locator('main').screenshot({ path: `/tmp/ask-${w}-${k}.png` });
  ok(!(await p.locator('#askcard').count()), n + 'no link, no answers: no card');
  await set(s => { s.answered[s.month] = [s.members[0].id]; }); ok((await card()).join('|') === '답 받는 중이에요.|4명 중 1명 답했어요|아직 안 한 사람: 이도윤, 박하준, 최지우', n + 'answers written by the leader before making a link', await card());
  await set(s => { s.answered = {}; }); await fk(p, 'mklink').click(); await p.waitForSelector('dialog[open]'); await p.keyboard.press('Escape');
  ok((await card()).join('|') === '답 받는 중이에요.|4명 중 0명 답했어요|아직 안 한 사람: 김서연, 이도윤, 박하준, 최지우|안 한 사람에게 보낼 문구 복사', n + 'collecting', await card()); await shot('open');
  const g = await p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), c = r('#askcard'), l = r('#linkbox'); return { gap: l.top - c.bottom, w: Math.abs(c.width - l.width), one: document.querySelectorAll('main #askcard').length, over: document.documentElement.scrollWidth - innerWidth, loose: [...document.querySelector('#askcard').parentElement.children].filter(e => e.tagName === 'P' && e.id !== 'dlstatus').length }; });
  ok(Math.abs(g.gap - (font === 'x' ? g.gap : 12)) < 1 && g.w < 1 && g.over <= 0 && !g.loose, n + 'card, then the link; no loose lines outside', g);
  // 날짜가 바뀌면 카드 안에 안내, 복사하면 사라지고 링크 칸은 그대로
  const y = () => p.locator('#linkbox').evaluate(e => Math.round(e.getBoundingClientRect().top + scrollY)), y0 = await y();
  await openSheet(p, 'gather'); await fk(p, 'wd:3').click(); await closeSheet(p); const y1 = await y(); ok((await card()).includes('수정된 정보가 있어요. 아래 링크를 복사한 뒤 단톡방에 다시 공유해 주세요.') || (await p.locator('#askcard #redohint').count()) === 1, n + 'changed dates: hint inside the card', await card()); await shot('redo');
  await p.locator('#linkbox').click(); ok(await until(async () => !(await p.locator('#redohint').count())) && Math.abs(await y() - y1) <= 1, n + 'copied: hint gone, link did not move', [y0, y1, await y()]); await again(); const y2 = await y(); ok(y2 < y1 && !(await p.locator('#askcard').getAttribute('style') || '').includes('min-height'), n + 'coming back: no leftover space', [y1, y2]);
  await set(s => { s.answered[s.month] = s.members.map(m => m.id); }); ok((await card()).join('|') === '모두 답했어요.|4명 중 4명 답했어요|배정표 메뉴로 이동해서 역할에 맞는 팀원을 설정해 주세요.', n + 'everyone answered', await card()); await shot('all');
  await set(s => { s.answered[s.month] = s.members.slice(0, 3).map(m => m.id); s.deadline[s.month] = '2026-12-17T09:00'; }); ok((await card()).join('|') === '마감돼서 더 이상 답을 받지 않아요.|4명 중 3명 답했어요|아직 안 한 사람: 최지우', n + 'deadline passed', await card()); await shot('closed');
  await set(s => { s.answered[s.month] = s.members.map(m => m.id); delete s.deadline[s.month]; }); await nav(p, 0); await fk(p, 'share').click(); await p.locator('dialog[open] .btn.fill').click(); await p.waitForSelector('dialog[open] #shareNote'); await p.keyboard.press('Escape');
  const look = () => p.evaluate(() => { const c = document.querySelector('main section.card:last-of-type'), a = getComputedStyle(c), t = getComputedStyle(c.querySelector('h3')); return [a.backgroundColor, a.borderRadius, a.borderColor, a.padding, t.fontSize, t.fontWeight, t.color].join(); }), L0 = await look();
  await nav(p, 1); ok((await card()).join('|') === '배정 결과를 공유했어요.|4명 중 4명 답했어요|더 이상 답을 받지 않아요.', n + 'shared', await card()); ok(await look() === L0, n + 'same look as the 배정표 card', [L0, await look()]); await shot('shared');
  await set(s => { s.place = '3층'; }); ok((await card()).join('|') === '더 이상 답을 받지 않아요.|4명 중 4명 답했어요', n + 'edited after sharing: does not say shared', await card());
  ok(!p.errs.filter(e => !/ERR_|accounts/.test(e)).length && !store.violations.length, n + 'no errors', [p.errs, store.violations]); await d.ctx.close();
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
