// 배정표: 상황 카드와 노란 안내는 늘 두 줄 (2026-12-26)
import { chromium, startServer, makeStore, device, ok, summary, createTeam } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' }, NAMES = ['김서연', '이도윤', '박하준', '최지우', '정민서', '강예린', '윤서준'];
const fk = (p, k) => p.locator('[data-fk="' + k + '"]'), nav = (p, i) => p.locator('nav button').nth(i).click();
for (const [w, scheme, font] of [[390, 'light', 'm'], [360, 'light', 'm'], [360, 'dark', 'x']]) {
  const n = `${w} ${scheme} ${font}: `, big = font === 'x', store = makeStore(), d = await device(browser, store, { w, h: 844, user: U, colorScheme: scheme }), p = d.page;
  await d.ctx.addInitScript(f => { if (!localStorage.getItem('rota.prefs.v1')) localStorage.setItem('rota.prefs.v1', JSON.stringify({ font: f })); }, font);
  await p.goto(base); await p.waitForSelector('nav button'); await createTeam(p, { name: '미디어팀', roles: ['방송', '자막'], members: NAMES }); await until(() => p.evaluate(() => window.__rota.sync.ready)); await nav(p, 0);
  const t = await p.evaluate(() => { const R = window.__rota, s = R.getState(), ds = R.monthDates(s, s.month), m = i => s.members[i].id; s.members.forEach(x => { x.roleIds = s.roles.map(r => r.id); });
    ds.forEach((x, i) => { s.plan[x] = { [s.roles[0].id]: [{ m: m(i % 7), lock: true }], [s.roles[1].id]: [{ m: m((i + 4) % 7), lock: true }] }; }); s.answered[s.month] = s.members.map(x => x.id); return { ds, ids: s.members.map(x => x.id), r: s.roles.map(x => x.id) }; });
  await nav(p, 1); await nav(p, 0); await fk(p, 'share').click(); await p.waitForSelector('dialog[open] #shareNote'); await p.keyboard.press('Escape'); await until(() => [...store.docs.keys()].some(k => /^polls\/[^/]+$/.test(k)));
  const pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).split('/')[1];
  const lines = q => p.evaluate(q => { const c = document.querySelector(q), rows = e => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].filter(x => x.width).map(x => Math.round(x.top))).size; }; return c.querySelector('h3') ? [rows(c.querySelector('h3')) + rows(c.querySelector('p')), c.querySelectorAll('h3, p').length, c.querySelector('p').scrollWidth <= c.querySelector('p').clientWidth] : [rows(c), 2, true]; }, q);
  const text = async q => (await p.locator(q).innerText()).split(/\n+/).map(x => x.trim()).filter(Boolean).slice(0, 2).join('|');
  const two = async (want, name, q = '#plancard') => { const x = await text(q), l = await lines(q); ok((want instanceof RegExp ? want.test(x) : x === want) && l[1] === 2 && l[2] && (big || l[0] === 2), n + name, [x, l]); await sleep(200); await p.locator(q).screenshot({ path: `/tmp/pc-${w}-${font}-${name.replace(/\W+/g, '-')}.png` }).catch(() => {}); };
  await until(async () => (await text('#plancard')).includes('아직')); await two('배정 결과를 공유했어요.|아직 확인한 사람이 없어요.', 'nobody yet');
  // 확인한 사람 수를 바꿔 가며
  const ack = async i => { const c = await device(browser, store, { w: 390, h: 844 }), q = c.page; await q.goto(base + 'r/#' + pid); await q.locator('.nm', { hasText: NAMES[i] }).click(); await q.locator('#ackbtn').click(); await q.waitForSelector('#acked'); await c.ctx.close(); };
  await ack(0); await until(async () => (await text('#plancard')).startsWith('7명 중 1명')); await two(w === 360 ? /^7명 중 1명이 확인했어요\.\|아직 확인 안 한 사람: 이도윤(, 박하준(, 최지우)?)? 외 \d명$/ : '7명 중 1명이 확인했어요.|아직 확인 안 한 사람: 이도윤, 박하준, 최지우 외 3명', 'many left');
  if (!big) { for (const i of [1, 2]) await ack(i); await until(async () => (await text('#plancard')).startsWith('7명 중 3명')); await two(/^7명 중 3명이 확인했어요\.\|아직 확인 안 한 사람: 최지우, 정민서, 강예린(, 윤서준| 외 1명)$/, 'four left'); for (const i of [3, 4, 5, 6]) await ack(i); await until(async () => (await text('#plancard')).includes('모두')); await two('배정 결과를 공유했어요.|맡은 7명이 모두 확인했어요.', 'all'); }
  // 공유한 뒤 바꿨을 때: 두 사람, 여러 사람
  const swap = list => p.evaluate(([list, t]) => { const s = window.__rota.getState(); list.forEach(([d, r, m]) => { s.plan[t.ds[d]][t.r[r]][0] = { m: t.ids[m], lock: true }; }); }, [list, t]).then(async () => { await nav(p, 1); await nav(p, 0); });
  await swap([[0, 0, 1]]); await two(/^공유한 배정과 달라요\|(바뀐 사람: )?김서연(, 이도윤| 외 1명)$/, 'two changed'); { const o = await p.evaluate(() => { const h = document.querySelector('#plancard h3'), r = document.createRange(); r.selectNodeContents(h); const b = document.querySelector('[data-fk=republish]').getBoundingClientRect(); return [...r.getClientRects()].some(x => x.right > b.left && x.bottom - 3 > b.top); }); ok(!o, n + 'share again button does not cover the title'); await p.evaluate(() => { document.querySelector('nav').style.visibility = 'hidden'; document.querySelector('#toast').style.visibility = 'hidden'; }); await p.locator('#plancard').screenshot({ path: `/tmp/pc-${w}-${font}-B.png` }).catch(() => {}); await p.evaluate(() => { document.querySelector('nav').style.visibility = ''; }); }
  await swap([[1, 0, 2], [2, 0, 3], [3, 0, 6]]); await two(/^공유한 배정과 달라요\|(바뀐 사람: )?김서연(, 이도윤)?(, 박하준)? 외 \d명$/, 'many changed');
  // 못 하는 날과 겹칠 때의 노란 안내
  await p.evaluate(t => { const s = window.__rota.getState(); s.off[t.ids[4]] = [t.ds[0]]; s.plan[t.ds[0]][t.r[1]][0].lock = false; }, t); await nav(p, 1); await nav(p, 0); await two('못 하는 날과 겹치는 자리가 1곳 있어요.|이 달 자동으로 채우기를 눌러 바꿔 주세요.', 'conflict auto', '.planbot .note.attn');
  await p.evaluate(t => { window.__rota.getState().plan[t.ds[0]][t.r[1]][0].lock = true; }, t); await nav(p, 1); await nav(p, 0); await two('못 하는 날과 겹치는 자리가 1곳 있어요.|안 되는 사람을 눌러 직접 바꿔 주세요.', 'conflict by hand', '.planbot .note.attn');
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), n + 'nothing sticks out'); ok(!p.errs.filter(e => !/ERR_|accounts/.test(e)).length && !store.violations.length, n + 'no errors', [p.errs, store.violations]); await d.ctx.close();
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
