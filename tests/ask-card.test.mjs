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
  const lines = () => p.evaluate(() => { const c = document.querySelector('#askcard'), one = e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; }; return [c.querySelectorAll('h3, p').length, one(c.querySelector('h3')) + one(c.querySelector('p'))]; });
  const is = async (want, name) => { const c = await card(), l = await lines(); ok(c.join('|') === want && l[0] === 2 && (font === 'x' || w < 360 || l[1] === 2), n + name, [c, l]); };
  const BTN = '|안 한 사람에게 보낼 문구 복사', y = () => p.locator('#linkbox').evaluate(e => Math.round(e.getBoundingClientRect().top + scrollY));
  ok(!(await p.locator('#askcard').count()), n + 'no link, no answers: no card');
  await set(s => { s.answered[s.month] = [s.members[0].id]; }); await is('4명 중 1명 답했어요.|아직 안 한 사람: 이도윤, 박하준, 최지우', 'answers written by the leader before making a link');
  await set(s => { s.answered = {}; }); await fk(p, 'mklink').click(); await p.waitForSelector('dialog[open]'); await p.keyboard.press('Escape');
  await is('4명 중 0명 답했어요.|아직 안 한 사람: 김서연, 이도윤, 박하준, 최지우' + BTN, 'collecting'); await shot('open');
  const g = await p.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), c = r('#askcard'), l = r('#linkbox'); return { gap: l.top - c.bottom, w: Math.abs(c.width - l.width), over: document.documentElement.scrollWidth - innerWidth, loose: [...document.querySelector('#askcard').parentElement.children].filter(e => e.tagName === 'P' && e.id !== 'dlstatus').length }; });
  ok((font === 'x' || Math.abs(g.gap - 12) < 1) && g.w < 1 && g.over <= 0 && !g.loose, n + 'card, then the link; no loose lines outside', g);
  // 날짜가 바뀌면 카드 글이 다시 보내라는 안내로. 늘 두 줄이라 링크 칸은 움직이지 않아요
  await openSheet(p, 'gather'); await fk(p, 'wd:3').click(); await closeSheet(p); const y1 = await y(); await is('수정된 정보가 있어요.|아래 링크를 복사해 다시 공유해 주세요.' + BTN, 'changed dates'); await shot('redo');
  await p.locator('#linkbox').click(); ok(await until(async () => !(await p.locator('#askcard .redo').count())) && (font === 'x' || Math.abs(await y() - y1) <= 1), n + 'copied: back to the count, link did not move', [y1, await y()]);
  await set(s => { s.answered[s.month] = s.members.map(m => m.id); }); await is('4명 모두 답했어요.|배정표 메뉴에서 팀원을 설정해 주세요.', 'everyone answered'); await shot('all');
  await set(s => { s.answered[s.month] = s.members.slice(0, 3).map(m => m.id); s.deadline[s.month] = '2026-12-17T09:00'; }); await is('마감됐어요. 4명 중 3명 답했어요.|아직 안 한 사람: 최지우', 'deadline passed'); await shot('closed');
  // 사람이 많으면 세 명까지만 적고 나머지는 몇 명인지
  await set(s => { delete s.deadline[s.month]; for (let i = 0; i < 16; i++) s.members.push({ id: 'm_x' + i, name: '팀원' + String.fromCharCode(65 + i), roleIds: [], personId: 'p_x' + i }); s.answered[s.month] = s.members.slice(0, 12).map(m => m.id); }); await p.locator('#linkbox').click(); await until(async () => !(await p.locator('#askcard .redo').count()));
  await is('20명 중 12명 답했어요.|아직 안 한 사람: 팀원I, 팀원J, 팀원K 외 5명' + BTN, 'many people: three names and the rest as a number'); await shot('many');
  await set(s => { s.deadline[s.month] = '2026-12-17T09:00'; }); await is('마감됐어요. 20명 중 12명 답했어요.|아직 안 한 사람: 팀원I, 팀원J, 팀원K 외 5명', 'many people, closed');
  await set(s => { s.members.splice(4); s.answered[s.month] = s.members.map(m => m.id); delete s.deadline[s.month]; }); await nav(p, 0); await fk(p, 'share').click(); await p.locator('dialog[open] .btn.fill').click(); await p.waitForSelector('dialog[open] #shareNote'); await p.keyboard.press('Escape');
  const look = () => p.evaluate(() => { const c = document.querySelector('main section.card:last-of-type'), a = getComputedStyle(c), t = getComputedStyle(c.querySelector('h3')), b = getComputedStyle(c.querySelector('p')); return [a.backgroundColor, a.borderRadius, a.borderColor, a.padding, t.fontSize, t.fontWeight, t.color, b.fontSize, b.color].join(); }), L0 = await look();
  await nav(p, 1); await is('배정 결과를 공유했어요.|더 이상 답을 받지 않아요.', 'shared'); ok(await look() === L0, n + 'same look as the 배정표 card', [L0, await look()]); await shot('shared');
  await set(s => { s.place = '3층'; }); await is('더 이상 답을 받지 않아요.|4명 모두 답했어요.', 'edited after sharing: does not say shared');
  ok(!p.errs.filter(e => !/ERR_|accounts/.test(e)).length && !store.violations.length, n + 'no errors', [p.errs, store.violations]); await d.ctx.close();
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
