// 역할마다 하루 인원 정하기: 팀 추가 화면, 역할 고치기, 지난달은 그대로, 줄일 때 확인 (2026-12-26)
import { chromium, startServer, makeStore, device, ok, summary, createTeam, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const NAMES = ['김서연', '이도윤', '박하준', '최지우', '정하은'];
for (const [w, scheme, font, lang] of [[390, 'light', 'm', 'ko'], [360, 'dark', 'x', 'ko'], [320, 'light', 'm', 'en']]) {
  const n = `${w} ${scheme} ${font} ${lang}: `, d = await device(browser, makeStore(), { w, h: 844, user: { uid: 'u1', email: 'a@b.c' }, colorScheme: scheme }), p = d.page, errs = []; p.on('pageerror', e => errs.push(e.message));
  await d.ctx.addInitScript(f => { if (!localStorage.getItem('rota.prefs.v1')) localStorage.setItem('rota.prefs.v1', JSON.stringify(f)); }, { font, lang });
  const fk = k => p.locator('[data-fk="' + k + '"]'), nav = i => p.locator('nav button').nth(i).click(), gs = () => p.evaluate(() => window.__rota.getState()), ko = lang === 'ko', shot = k => p.screenshot({ path: `/tmp/need-${w}-${k}.png` });
  const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.need-row')].filter(e => e.offsetParent).every(e => e.scrollWidth <= e.clientWidth + 14));
  await p.goto(base); await p.waitForSelector('nav button');
  /* 1. 팀 추가 화면 */
  await nav(2); await fk('teamadd').click(); ok(!(await p.locator('#ntRoleList').count()), n + 'no roles: no list');
  await p.fill('#ntName', '찬양팀'); for (const r of ['인도', '보컬', '아주긴역할이름을적어봐요']) { await p.fill('#ntRole', r); await p.locator('#ntRole').press('Enter'); }
  const rows = p.locator('#ntRoleList .need-row'), num = i => rows.nth(i).locator('output').innerText(); ok(await rows.count() === 3 && /^1/.test(await num(0)), n + 'roles start at 1', await num(0));
  const plus = i => rows.nth(i).locator('[data-fk^="nu:"]'), minus = i => rows.nth(i).locator('[data-fk^="nd:"]');
  ok(await minus(1).isDisabled(), n + 'cannot go below 1'); await plus(1).click(); await plus(1).click(); await minus(1).click(); await plus(1).click(); ok(/^3/.test(await num(1)), n + 'stepper counts', await num(1));
  for (let i = 0; i < 9; i++) await plus(2).click(); ok(/^10/.test(await num(2)) && await plus(2).isDisabled(), n + 'up to 10'); ok(await fits(), n + 'rows fit the screen'); await shot('new');
  const sz = await plus(0).boundingBox(); ok(sz.width >= 44 && sz.height >= 44, n + 'buttons are big enough to tap', sz);
  await rows.nth(2).locator('[data-fk^="ntrd:"]').click(); ok(await rows.count() === 2 && /^3/.test(await num(1)), n + 'removing a role keeps the other numbers');
  for (const m of NAMES) { await p.fill('#ntMember', m); await p.locator('#ntMember').press('Enter'); } ok(/^3/.test(await num(1)), n + 'numbers stay while adding members');
  await fk('ntcreate').click(); await p.waitForSelector('#newRole'); ok((await gs()).roles.map(r => r.name + r.need).join() === '인도1,보컬3', n + 'team made with those numbers', (await gs()).roles);
  /* 2. 팀 화면의 칩과 역할 고치기 */
  const chips = () => p.locator('.rolechips [data-fk^="role:"]').allInnerTexts(); ok((await chips()).map(x => x.replace(/\s+/g, ' ').trim()).join() === (ko ? '인도 1명,보컬 3명' : '인도 1 person,보컬 3 people'), n + 'chips show the number', await chips());
  await p.evaluate(() => { window.__rota.useWeekdays([0]); window.__rota.giveAllRoles(); }); await nav(0); await nav(2); if (await p.locator('.tcard').count()) await p.locator('.tcard').filter({ hasText: '찬양팀' }).click(); await shot('team');
  const [r1, r2] = (await gs()).roles.map(r => r.id), ids = (await gs()).members.map(m => m.id), month = (await gs()).month, prev = await p.evaluate(() => { const [y, m] = window.__rota.getState().month.split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); });
  // 지난달(이번 달)과 이 달에 사람을 넣어 두고, 하루는 따로 2명으로
  const [pd, md] = await p.evaluate(([prev, month, r1, r2, ids]) => { const R = window.__rota, s = R.getState(), a = R.monthDates(s, prev), b = R.monthDates(s, month), sl = i => ({ m: ids[i], lock: false }); a.forEach(d => { s.plan[d] = { [r1]: [sl(0)], [r2]: [sl(1), sl(2), sl(3)] }; }); b.forEach(d => { s.plan[d] = { [r1]: [sl(0)], [r2]: [sl(1), sl(2), sl(3)] }; }); s.needBy[b[1]] = { [r2]: 2 }; R.normalize(s); return [a, b]; }, [prev, month, r1, r2, ids]);
  const slots = (d, r) => p.evaluate(([d, r]) => { const R = window.__rota, s = R.getState(); return R.getSlots(s, d, s.roles.find(x => x.id === r)).map(x => x.m); }, [d, r]);
  const dlg = p.locator('dialog[open]'), open = async r => { await fk('role:' + r).click(); await p.waitForSelector('dialog[open] [data-fk="nu:need"]'); await sleep(60); };
  // 고정 멤버를 먼저 정하고, 인원을 늘리면 서브 칸이 사라져요
  await open(r1); ok(await fk('rsub').isVisible(), n + 'one a day: backup box shown'); await fk('rfix').click(); await fk('rfix:' + ids[0]).click(); await sleep(230); await fk('rsub').click(); await fk('rsub:' + ids[4]).click(); await sleep(230); await shot('dlg1');
  await fk('nu:need').click(); ok(!(await fk('rsub').isVisible()) && (await dlg.innerText()).includes(ko ? '2명까지 고를 수 있어요.' : '2'), n + 'two a day: no backup box, up to two fixed'); await fk('rfix').click(); await fk('rfix:' + ids[1]).click(); await sleep(60); await p.mouse.click(3, 3); await sleep(240); ok((await fk('rfix').innerText()).trim() === '김서연, 이도윤', n + 'two fixed members');
  if (ko) ok((await dlg.innerText()).includes(`${+month.slice(0, 4)}년 ${+month.slice(5)}월부터 적용돼요. 따로 정한 날은 그대로예요.`), n + 'says from which month'); await shot('dlg2');
  await fk('nd:need').click(); ok((await fk('rfix').innerText()).trim() === '김서연' && await fk('rsub').isVisible(), n + 'back to one: only the first stays'); await fk('nu:need').click(); ok((await fk('rfix').innerText()).trim() === '김서연, 이도윤', n + 'up again: the second comes back');
  await fk('rname-ok').click(); await sleep(80); let s = await gs(), role = s.roles.find(r => r.id === r1); ok(role.need === 2 && role.fix.join() === [ids[0], ids[1]].join() && !role.sub && !(await dlg.count()), n + 'saved', role);
  ok((await slots(pd[0], r1)).length === 1 && (await slots(md[0], r1)).join() === ids[0] + ',' && (await chips())[0].includes('2'), n + 'this month as it was, next month gets an empty spot', [await slots(pd[0], r1), await slots(md[0], r1)]);
  ok((await slots(pd[0], r2)).length === 3, n + 'other roles untouched');
  // 줄이면 빠지는 자리를 알려 주고 물어봐요
  await open(r2); await p.fill('#roleName', '노래'); await fk('nd:need').click(); await fk('nd:need').click(); await fk('rname-ok').click(); const ask = await dlg.innerText(), k = (md.length - 1) * 2; ok(ask.includes(ko ? `배정된 ${k}자리가 배정표에서 빠져요.` : `removes ${k} assigned spots`), n + 'asks before dropping people', [ask, k]); await shot('ask');
  await fk('nl-no').click(); await sleep(80); ok(await p.locator('#roleName').inputValue() === '노래' && /^1/.test(await dlg.locator('output').innerText()) && (await gs()).roles[1].need === 3, n + 'cancel goes back with what I typed'); await fk('rname-ok').click(); await fk('nl-ok').click(); await sleep(100);
  s = await gs(); ok(s.roles[1].need === 1 && s.roles[1].name === '노래' && (await slots(md[0], r2)).length === 1 && (await slots(md[1], r2)).length === 2 && (await slots(pd[0], r2)).length === 3, n + 'cut: next month 1, the day set apart stays 2, this month stays 3', [await slots(md[0], r2), await slots(md[1], r2), await slots(pd[0], r2)]);
  // 이름만 고치면 인원 기록을 만들지 않아요
  const nb = JSON.stringify(s.needBy); await open(r2); await p.fill('#roleName', '보컬'); await fk('rname-ok').click(); await sleep(60); ok(JSON.stringify((await gs()).needBy) === nb && (await gs()).roles[1].name === '보컬', n + 'renaming only: no headcount records added');
  await p.reload(); await p.waitForSelector('nav button'); ok((await gs()).roles.map(r => r.need).join() === '2,1' && (await slots(pd[0], r2)).length === 3, n + 'kept after opening again');
  ok(!errs.length, n + 'no page errors', errs); await d.ctx.close();
}
// 보고 있는 달이 한참 뒤여도 다음 달부터 적용돼요
{
  const d = await device(browser, makeStore(), { w: 390, h: 844, user: { uid: 'u1', email: 'a@b.c' } }), p = d.page; await p.goto(base); await p.waitForSelector('nav button'); await createTeam(p, { name: '미디어팀', roles: ['방송'], members: NAMES });
  const month = await p.evaluate(() => { const s = window.__rota.getState(), m = s.month; window.__m0 = m; s.month = (+m.slice(0, 4) + 1) + m.slice(4); return m; }); await p.locator('[data-fk^="role:"]').first().click(); await p.locator('[data-fk="nu:need"]').click(); ok((await p.locator('dialog[open]').innerText()).includes(`${+month.slice(0, 4)}년 ${+month.slice(5)}월부터`), 'far month in view: still from next month', await p.locator('dialog[open]').innerText());
}
await browser.close(); srv.close(); summary();
