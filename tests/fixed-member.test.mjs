// 역할마다 정하는 고정 멤버와 서브 고정 멤버: 자동 채우기 규칙, 역할 고치기 창
import { chromium, startServer, makeStore, device, ok, summary, createTeam, openDay } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' };
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const nav = (p, t) => p.locator('nav button', { hasText: t }).click();
const NAMES = ['김서연', '이도윤', '박하준', '최지우', '정민서', '강예린'];
async function start(opt = {}, prefs) {
  const store = makeStore(), d = await device(browser, store, { w: 390, h: 844, user: U, ...opt }), L = d.page;
  if (prefs) await d.ctx.addInitScript(f => localStorage.setItem('rota.prefs.v1', f), JSON.stringify(prefs));
  await L.goto(base); await L.waitForSelector('nav button');
  if (!prefs || prefs.lang !== 'en') { await createTeam(L, { name: '미디어팀', roles: ['방송', '카메라', '자막'], members: NAMES }); await until(() => L.evaluate(() => window.__rota.sync.ready)); await L.evaluate(() => window.__rota.giveAllRoles()); }
  return { store, d, L };
}
/* ---------- 규칙 ---------- */
{
  const { d, L } = await start();
  // set(팀 고치기) → 이달 전체를 채운 결과를 이름으로. 화면의 자료는 건드리지 않아요
  const run = (fn, arg) => L.evaluate(([src, arg, names]) => {
    const R = window.__rota, s = JSON.parse(JSON.stringify(R.getState())), id = n => s.members.find(x => x.name === n).id, role = n => s.roles.find(r => r.name === n);
    const dates = R.monthDates(s, s.month);
    (0, eval)('(' + src + ')')({ s, id, role, dates, arg }); R.normalize(s);
    const out = R.autoAssign(s, s.month), nm = Object.fromEntries(s.members.concat(s.temps).map(m => [m.id, m.name])), cnt = Object.fromEntries(names.map(n => [n, 0]));
    const days = dates.map(x => Object.fromEntries(s.roles.map(r => [r.name, out[x][r.id].map(y => { if (y.m && cnt[nm[y.m]] != null) cnt[nm[y.m]]++; return nm[y.m] || null; })])));
    return { days, cnt, fx: JSON.stringify(out).includes('fx'), lock: Object.values(out).flatMap(o => Object.values(o).flat()).map(y => y.lock), roles: s.roles };
  }, [fn.toString(), arg, NAMES]);
  const whole = r => r.days.every(x => { const l = Object.values(x).flat(); return l.every(Boolean) && new Set(l).size === l.length; });

  let r = await run(({ s, id, role }) => { role('방송').fix = [id('김서연')]; });
  ok(r.days.length >= 4 && r.days.every(x => x['방송'][0] === '김서연'), 'fixed member takes the role every day', r.days);
  ok(whole(r) && !r.fx && r.lock.every(x => x === false), 'no gaps, nobody twice a day, not locked, no scratch field left', r);
  const rest = NAMES.slice(1).map(n => r.cnt[n]); ok(r.cnt['김서연'] === r.days.length && Math.max(...rest) - Math.min(...rest) <= 1, 'the others share the rest evenly', r.cnt);

  r = await run(({ s, id, role, dates }) => { role('방송').fix = [id('김서연')]; role('방송').sub = id('이도윤'); s.off[id('김서연')] = [dates[1], dates[2]]; });
  ok(r.days.every((x, i) => x['방송'][0] === (i === 1 || i === 2 ? '이도윤' : '김서연')) && whole(r), 'backup steps in only on days the fixed member is off', r.days.map(x => x['방송']));

  r = await run(({ s, id, role, dates }) => { role('방송').fix = [id('김서연')]; role('방송').sub = id('이도윤'); s.off[id('김서연')] = [dates[1]]; s.off[id('이도윤')] = [dates[1]]; });
  ok(!['김서연', '이도윤', null].includes(r.days[1]['방송'][0]) && r.days[0]['방송'][0] === '김서연' && whole(r), 'both off: someone else fills in', r.days[1]);

  r = await run(({ s, id, role, dates }) => { role('방송').fix = [id('김서연')]; s.off[id('김서연')] = [dates[1]]; });
  ok(r.days[1]['방송'][0] && r.days[1]['방송'][0] !== '김서연' && whole(r), 'no backup set: someone else fills in', r.days[1]);

  // 두 명이 필요한 역할: 한 명만 고정하면 나머지 한 명은 돌아가며. 서브는 쓰지 않아요
  r = await run(({ s, id, role, dates }) => { const b = role('방송'); b.need = 2; b.fix = [id('김서연')]; b.sub = id('이도윤'); s.off[id('김서연')] = [dates[1]]; });
  ok(r.days.every((x, i) => i === 1 ? !x['방송'].includes('김서연') : x['방송'][0] === '김서연') && new Set(r.days.map(x => x['방송'][1])).size > 1 && whole(r), 'two needed: one fixed, the other rotates', r.days.map(x => x['방송']));
  r = await run(({ s, id, role }) => { const b = role('방송'); b.need = 2; b.fix = [id('김서연'), id('이도윤')]; });
  ok(r.days.every(x => x['방송'].join() === '김서연,이도윤') && whole(r), 'two needed: both fixed', r.days.map(x => x['방송']));
  // 평소 한 명인데 그날만 두 명
  r = await run(({ s, id, role, dates }) => { const b = role('방송'); b.fix = [id('김서연')]; b.sub = id('이도윤'); s.needBy[dates[0]] = { [b.id]: 2 }; s.needBy[dates[1]] = { [b.id]: 2 }; s.off[id('김서연')] = [dates[1]]; });
  ok(r.days[0]['방송'][0] === '김서연' && r.days[0]['방송'][1] && r.days[1]['방송'][0] === '이도윤' && r.days[1]['방송'][1] && whole(r), 'one more needed that day: fixed first, the rest rotates', r.days.slice(0, 2));

  // 팀장이 직접 넣은 자리가 먼저예요
  r = await run(({ s, id, role, dates }) => { const b = role('방송'); b.fix = [id('김서연')]; b.sub = id('이도윤'); s.plan[dates[0]] = { [b.id]: [{ m: id('박하준'), lock: true }] }; s.plan[dates[1]] = { [role('자막').id]: [{ m: id('김서연'), lock: true }] }; });
  ok(r.days[0]['방송'][0] === '박하준' && r.days[1]['자막'][0] === '김서연' && r.days[1]['방송'][0] === '이도윤' && whole(r), 'hand-placed people stay; the backup covers when the fixed member is placed elsewhere', r.days.slice(0, 2));
  // 한 사람이 두 역할에 고정: 하루에 한 역할만. 다른 역할의 고정 멤버를 서브로 뺏지 않아요
  r = await run(({ s, id, role }) => { role('방송').fix = [id('김서연')]; role('카메라').fix = [id('김서연')]; role('카메라').sub = id('이도윤'); });
  ok(r.days.every(x => x['방송'][0] === '김서연' && x['카메라'][0] === '이도윤') && whole(r), 'fixed in two roles: one role a day, backup covers the other', r.days);
  r = await run(({ s, id, role, dates }) => { role('방송').fix = [id('김서연')]; role('방송').sub = id('이도윤'); role('카메라').fix = [id('이도윤')]; s.off[id('김서연')] = [dates[0]]; });
  ok(r.days[0]['카메라'][0] === '이도윤' && !['이도윤', '김서연'].includes(r.days[0]['방송'][0]) && whole(r), 'a backup is not taken away from their own fixed role', r.days[0]);
  // 임시 멤버: 다른 자리가 있으면 거기로, 없으면 고정 멤버 자리에
  const tmp = roles => run(({ s, id, role, dates, arg }) => { role('방송').fix = [id('김서연')]; s.temps.push({ id: 'tmp_a', name: '임시', month: s.month, dates: [dates[0]], roleIds: arg.map(n => role(n).id) }); }, roles);
  r = await tmp(['방송', '자막']); ok(r.days[0]['방송'][0] === '김서연' && r.days[0]['자막'][0] === '임시' && whole(r), 'guest takes a free role first', r.days[0]);
  r = await tmp(['방송']); ok(r.days[0]['방송'][0] === '임시' && r.days[1]['방송'][0] === '김서연' && whole(r), 'guest registered only for that role takes it that day', r.days[0]);
  // 역할을 안 맡게 되거나 명단에서 빠지면 고정도 풀려요
  r = await run(({ s, id, role }) => { const b = role('방송'); b.fix = [id('김서연')]; b.sub = id('이도윤'); const m = s.members.find(x => x.name === '김서연'); m.roleIds = m.roleIds.filter(x => x !== b.id); });
  ok(!('fix' in r.roles[0]) && !('sub' in r.roles[0]) && r.days.every(x => x['방송'][0] !== '김서연') && whole(r), 'losing the role clears the setting', r.roles[0]);
  r = await run(({ s, id, role }) => { const b = role('방송'); b.fix = [id('김서연')]; b.sub = id('이도윤'); s.members.find(x => x.name === '이도윤').roleIds = []; });
  ok(r.roles[0].fix.length === 1 && !('sub' in r.roles[0]), 'backup losing the role clears only the backup', r.roles[0]);
  r = await run(() => {}); ok(whole(r) && r.roles.every(x => Object.keys(x).join() === 'id,name,need'), 'without the setting: same saved shape and no gaps', r.roles[0]);
  await d.ctx.close();
}
/* ---------- 역할 고치기 창 ---------- */
for (const [scheme, font, color] of [['light', 'm', 'plum'], ['dark', 'x', 'plum'], ['light', 'm', 'navy']]) {
  const tag = `${scheme} ${font} ${color}`, { d, L } = await start({ colorScheme: scheme }, { font, color });
  await nav(L, '팀 관리'); await L.locator('main .tcard, main [data-fk^="topen"]').first().click(); await L.waitForSelector('[data-fk^="role:"]');
  const role = () => L.evaluate(() => window.__rota.getState().roles[0]), id = n => L.evaluate(n => window.__rota.getState().members.find(m => m.name === n).id, n);
  const rid = (await role()).id, A = await id('김서연'), B = await id('이도윤');
  const openIt = async () => { await fk(L, 'role:' + rid).click(); await L.waitForSelector('dialog[open] [data-fk=rfix]'); await sleep(60); };
  await openIt();
  ok((await fk(L, 'rfix').innerText()).trim() === '정하지 않음' && await fk(L, 'rsub').isDisabled(), `${tag}: nothing set at first; backup waits for a fixed member`);
  await L.screenshot({ path: `/tmp/fix-${scheme}-${color}-0.png` });
  await fk(L, 'rfix').click(); await sleep(450);
  const g = await L.evaluate(() => { const l = document.querySelector('dialog .tdrop').getBoundingClientRect(), b = document.querySelector('[data-fk=rfix]').getBoundingClientRect(); return { l: [l.left, l.right, l.top, l.bottom], b: [b.left, b.right, b.top, b.bottom], h: innerHeight, n: document.querySelectorAll('dialog .topt').length, hit: !!document.elementFromPoint(l.left + 30, l.bottom - 20).closest('.tdrop') }; });
  ok(Math.abs(g.l[0] - g.b[0]) < 1.5 && Math.abs(g.l[1] - g.b[1]) < 1.5 && (g.l[2] >= g.b[3] || g.l[3] <= g.b[2]) && g.l[2] >= 0 && g.l[3] <= g.h && g.hit && g.n === 7, `${tag}: list opens next to the box, same width, inside the screen, not cut off`, g);
  await L.screenshot({ path: `/tmp/fix-${scheme}-${color}-1.png` });
  // 밖을 누르거나 뒤로 가면 목록만 닫혀요
  await L.mouse.click(5, 5); await sleep(260); ok(await L.locator('dialog[open]').count() === 1 && await L.locator('.tdrop').count() === 0 && !(await L.locator('dialog.picking').count()), `${tag}: tapping outside closes only the list`);
  await fk(L, 'rfix').click(); ok(await L.evaluate(() => window.__appBack()) === true, `${tag}: back handled`); await sleep(260); ok(await L.locator('dialog[open]').count() === 1 && await L.locator('.tdrop').count() === 0, `${tag}: back closes only the list`);
  await fk(L, 'rfix').click(); await L.keyboard.press('Escape'); await sleep(260); ok(await L.locator('dialog[open]').count() === 1 && await L.locator('.tdrop').count() === 0, `${tag}: Esc closes only the list`);
  await fk(L, 'rfix').click(); await fk(L, 'rfix:' + A).click(); await sleep(260);
  ok((await fk(L, 'rfix').innerText()).trim() === '김서연' && !(await fk(L, 'rsub').isDisabled()) && await L.locator('.tdrop').count() === 0, `${tag}: picked, list closed, backup ready`);
  await fk(L, 'rsub').click(); await sleep(420); ok(await fk(L, 'rsub:' + A).count() === 0, `${tag}: the fixed member is not offered as backup`);
  if (font === 'x') { const c = await L.evaluate(() => { const l = document.querySelector('dialog .tdrop'), r = l.getBoundingClientRect(), part = [...l.children].find(e => { const q = e.getBoundingClientRect(); return q.top < r.bottom - 8 && q.bottom > r.bottom + 8; }); return [l.scrollHeight > l.clientHeight + 2, !!part]; }); ok(!c[0] || c[1], `${tag}: a list that is cut shows half a row, so it is clear there is more`, c); }
  const g2 = await L.evaluate(() => { const l = document.querySelector('dialog .tdrop').getBoundingClientRect(); return [l.top, l.bottom, innerHeight]; }); ok(g2[0] >= 0 && g2[1] <= g2[2], `${tag}: backup list stays inside the screen`, g2);
  await L.screenshot({ path: `/tmp/fix-${scheme}-${color}-2.png` });
  await fk(L, 'rsub:' + B).click(); await sleep(260); await L.screenshot({ path: `/tmp/fix-${scheme}-${color}-3.png` });
  // 취소하면 저장하지 않아요
  await L.locator('dialog[open] .btn', { hasText: '취소' }).click(); ok(!('fix' in await role()), `${tag}: cancel saves nothing`);
  await openIt(); await fk(L, 'rfix').click(); await fk(L, 'rfix:' + A).click(); await sleep(220); await fk(L, 'rsub').click(); await fk(L, 'rsub:' + B).click(); await sleep(220); await fk(L, 'rname-ok').click(); await sleep(80);
  let r = await role(); ok(r.fix.join() === A && r.sub === B && !(await L.locator('dialog[open]').count()), `${tag}: saved`, r);
  await L.reload(); await L.waitForSelector('nav button'); r = await role(); ok(r.fix && r.fix.join() === A && r.sub === B, `${tag}: kept after reload`, r);
  if (scheme === 'light' && color === 'plum') {
    // 배정표에서 이 날 자동으로 채우기
    await nav(L, '배정표'); const ds = await L.evaluate(() => { const R = window.__rota, s = R.getState(); return R.monthDates(s, s.month); });
    await L.evaluate(([a, x]) => { const R = window.__rota; R.getState().off[a] = [x]; R.normalize(R.getState()); R.save && R.save(); }, [A, ds[1]]);
    const who = x => L.evaluate(([x, rid]) => { const R = window.__rota, s = R.getState(); const y = R.getSlots(s, x, s.roles.find(r => r.id === rid))[0]; const m = s.members.find(z => z.id === y.m); return m && m.name; }, [x, rid]);
    await openDay(L, ds[0]); await fk(L, 'dayauto').click(); ok(await until(async () => await who(ds[0]) === '김서연'), 'day fill: fixed member goes in', await who(ds[0]));
    await fk(L, 'shclose').click(); await sleep(400); await openDay(L, ds[1]); await fk(L, 'dayauto').click(); ok(await until(async () => await who(ds[1]) === '이도윤'), 'day fill on a day off: backup goes in', await who(ds[1]));
    await fk(L, 'shclose').click(); await sleep(400); await nav(L, '팀 관리'); if (!(await L.locator('[data-fk^="role:"]').count())) await L.locator('main .tcard, main [data-fk^="topen"]').first().click(); await L.waitForSelector('[data-fk^="role:"]');
    // 다른 역할에도 고정하면 알려 줘요
    const r2 = await L.evaluate(() => window.__rota.getState().roles[1].id);
    await fk(L, 'role:' + r2).click(); await fk(L, 'rfix').click(); ok((await fk(L, 'rfix:' + A).innerText()).includes('방송 고정'), 'list shows who is already fixed elsewhere');
    await fk(L, 'rfix:' + A).click(); await sleep(220); ok((await L.locator('dialog[open]').innerText()).includes('김서연님은 방송에도 고정돼 있어요. 하루에 한 역할에만 들어가요.'), 'note about being fixed in two roles'); await L.screenshot({ path: '/tmp/fix-dup.png' });
    await L.locator('dialog[open] .btn', { hasText: '취소' }).click();
    // 두 명이 필요한 역할은 두 명까지
    await L.evaluate(() => { window.__rota.getState().roles[2].need = 2; });
    const r3 = await L.evaluate(() => window.__rota.getState().roles[2].id), C = await id('박하준'), D = await id('최지우');
    await fk(L, 'role:' + r3).click(); ok(!(await fk(L, 'rsub').isVisible()) && (await L.locator('dialog[open]').innerText()).includes('2명까지 고를 수 있어요.'), 'two needed: no backup, up to two');
    await fk(L, 'rfix').click(); await fk(L, 'rfix:' + C).click(); await fk(L, 'rfix:' + D).click(); ok(await L.locator('.tdrop').count() === 1 && await fk(L, 'rfix:' + B).isDisabled(), 'stays open; full after two'); await sleep(420); await L.screenshot({ path: '/tmp/fix-two.png' });
    await L.mouse.click(5, 5); await sleep(260); ok((await fk(L, 'rfix').innerText()).trim() === '박하준, 최지우', 'shows both names'); await fk(L, 'rname-ok').click(); await sleep(60);
    ok((await L.evaluate(() => window.__rota.getState().roles[2])).fix.join() === [C, D].join(), 'two saved in order');
    // 정하지 않음으로 되돌리기
    await fk(L, 'role:' + rid).click(); await fk(L, 'rfix').click(); await fk(L, 'rfix:none').click(); await sleep(220); ok(await fk(L, 'rsub').isDisabled() && (await fk(L, 'rsub').innerText()).trim() === '정하지 않음', 'clearing the fixed member clears the backup'); await fk(L, 'rname-ok').click(); await sleep(60);
    ok(Object.keys(await role()).join() === 'id,name,need', 'cleared: saved shape back to before', await role());
    // 아무도 맡지 않는 역할
    await L.evaluate(() => { const s = window.__rota.getState(); s.members.forEach(m => { m.roleIds = m.roleIds.filter(x => x !== s.roles[1].id); }); });
    await fk(L, 'role:' + r2).click(); ok(await fk(L, 'rfix').isDisabled() && (await L.locator('dialog[open]').innerText()).includes('이 역할을 맡는 팀원이 없어요.'), 'no one has the role: says what to do'); await L.screenshot({ path: '/tmp/fix-none.png' });
  }
  ok(d.page.errs ? d.page.errs.length === 0 : true, `${tag}: no errors`, d.page.errs);
  await d.ctx.close();
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
