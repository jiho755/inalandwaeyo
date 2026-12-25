// 배정표: 이 달 자동으로 채우기 (빈자리만, 오늘부터, 정한 사람은 그대로)
import { chromium, startServer, makeStore, device, ok, summary, createTeam } from './harness.mjs';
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
  await L.goto(base); await L.waitForSelector('nav button'); await createTeam(L, { name: '미디어팀', roles: ['방송', '카메라', '자막'], members: NAMES });
  await until(() => L.evaluate(() => window.__rota.sync.ready)); await L.evaluate(() => window.__rota.giveAllRoles()); await nav(L, '배정표'); await L.waitForSelector('[data-fk=monthauto]');
  return { d, L };
}
const plan = L => L.evaluate(() => { const R = window.__rota, s = R.getState(), nm = Object.fromEntries(s.members.map(m => [m.id, m.name])); return Object.fromEntries(R.monthDates(s, s.month).map(d => [d, Object.fromEntries(s.roles.map(r => [r.name, R.getSlots(s, d, r).map(x => (nm[x.m] || null) + (x.lock ? '*' : ''))]))])); });
const cells = p => Object.values(p).flatMap(d => Object.values(d).flat());
const patch = (L, fn, arg) => L.evaluate(([src, arg]) => { const R = window.__rota, s = R.getState(); (0, eval)('(' + src + ')')({ R, s, dates: R.monthDates(s, s.month), id: n => s.members.find(x => x.name === n).id, role: n => s.roles.find(r => r.name === n), arg }); R.normalize(s); }, [fn.toString(), arg]).then(async () => { await nav(L, '설정'); await nav(L, '배정표'); });
{
  const { d, L } = await start();
  // 자리: 달력 위 같은 줄, 왼쪽은 채우기 오른쪽은 전체 일정 보기
  const pos = await L.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), a = r('[data-fk=monthauto]'), b = r('[data-fk=monthview]'), c = r('.cal'); return { same: Math.abs(a.top - b.top) < 1, l: a.left - c.left, r: c.right - b.right, above: c.top - a.bottom, gap: b.left - a.right }; });
  ok(pos.same && Math.abs(pos.l) < 2 && Math.abs(pos.r) < 2 && pos.above > 0 && pos.gap >= 8, 'button sits left of the overview button, right above the calendar', pos);
  await L.screenshot({ path: '/tmp/mf-0.png' });
  await fk(L, 'monthauto').click(); let t = await L.locator('dialog[open]').innerText(); await L.screenshot({ path: '/tmp/mf-1.png' });
  const n = cells(await plan(L)).length;
  ok(t.includes('이 달 자동으로 채우기') && t.includes('아직 아무도 답하지 않아서 모두 되는 걸로 보고 넣어요. 1월 빈자리 ' + n + '곳을 채울까요?') && !t.includes('이미 정한'), 'asks first; says nobody has answered', t);
  await L.locator('dialog[open] .btn', { hasText: '취소' }).click(); ok(cells(await plan(L)).every(x => x === 'null'), 'cancel fills nothing');
  // 직접 넣은 사람, 자동으로 들어간 사람 모두 그대로 두고 빈자리만. 고정 멤버와 서브도 그대로 돼요
  await patch(L, ({ s, dates, id, role }) => {
    s.plan[dates[0]] = { [role('방송').id]: [{ m: id('박하준'), lock: true }] }; s.plan[dates[1]] = { [role('자막').id]: [{ m: id('강예린'), lock: false }] };
    role('방송').fix = [id('김서연')]; role('방송').sub = id('이도윤'); s.off[id('김서연')] = [dates[2]]; s.answered[s.month] = ['김서연', '이도윤', '박하준', '최지우'].map(id);
  });
  await fk(L, 'monthauto').click(); t = await L.locator('dialog[open]').innerText();
  ok(t.includes('이미 정한 사람은 그대로 둬요. 아직 답하지 않은 2명은 되는 걸로 보고 넣어요. 1월 빈자리 ' + (n - 2) + '곳을 채울까요?'), 'says who stays, who has not answered and how many', t); await L.screenshot({ path: '/tmp/mf-2.png' });
  await L.locator('dialog[open] .btn', { hasText: '채우기' }).click(); await sleep(150);
  const p = await plan(L), days = Object.values(p);
  ok(p[Object.keys(p)[0]]['방송'][0] === '박하준*' && p[Object.keys(p)[1]]['자막'][0] === '강예린', 'people already placed stay', p);
  ok(days.slice(1).every((x, i) => x['방송'][0] === (i === 1 ? '이도윤' : '김서연')), 'fixed member on every open day, backup on the day off', days.map(x => x['방송'][0]));
  ok(cells(p).every(x => x !== 'null') && days.every(x => { const l = Object.values(x).flat().map(y => y.replace('*', '')); return new Set(l).size === l.length; }), 'every slot filled, nobody twice a day', p);
  ok((await L.locator('main .note.pn').innerText()) === '빈자리 없이 모두 채웠어요.' && !(await fk(L, 'monthauto').count()) && await fk(L, 'monthview').count() === 1, 'note; button gone when nothing is open');
  const r = await L.evaluate(() => { const b = document.querySelector('[data-fk=monthview]').getBoundingClientRect(), c = document.querySelector('.cal').getBoundingClientRect(); return c.right - b.right; }); ok(Math.abs(r) < 2, 'overview button stays on the right', r); await L.screenshot({ path: '/tmp/mf-3.png' });
  // 못 채운 자리가 있으면 이유를
  await patch(L, ({ s, dates, id }) => { s.members.forEach(m => { s.off[m.id] = [dates[3]]; }); s.plan[dates[3]] = {}; });
  await fk(L, 'monthauto').click(); await L.locator('dialog[open] .btn', { hasText: '채우기' }).click(); await sleep(120);
  ok((await L.locator('main .note.pn').innerText()) === '빈자리 3곳이 남았어요. 그날 되는 팀원이 모자라요.' && await fk(L, 'monthauto').count() === 1, 'left-over slots: how many and why', await L.locator('main .note.pn').innerText());
  await patch(L, ({ s, dates, role }) => { s.members.forEach(m => { delete s.off[m.id]; m.roleIds = m.roleIds.filter(x => x !== role('자막').id); }); s.plan[dates[3]] = {}; });
  await fk(L, 'monthauto').click(); await L.locator('dialog[open] .btn', { hasText: '채우기' }).click(); await sleep(120);
  ok((await L.locator('main .note.pn').innerText()).includes('맡을 수 있는 팀원이 없는 역할이 있어요'), 'role without members: says so', await L.locator('main .note.pn').innerText());
  /* 자동으로 들어갔는데 못 하는 날이 된 사람 */
  const note = () => L.locator('main .note.pn').innerText(), yes = async () => { await L.locator('dialog[open] .btn.fill').click(); await sleep(120); }, ask = async () => { await fk(L, 'monthauto').click(); return L.locator('dialog[open]').innerText(); };
  const reset = `s.members.forEach(m => { m.roleIds = s.roles.map(r => r.id); delete s.off[m.id]; }); s.roles.forEach(r => { delete r.fix; delete r.sub; }); s.answered[s.month] = s.members.map(m => m.id);`;
  const set = (rows, off = {}, fix = {}) => L.evaluate(([reset, rows, off, fix]) => { const R = window.__rota, s = R.getState(), ds = R.monthDates(s, s.month), id = n => s.members.find(x => x.name === n).id; (0, eval)('(s => {' + reset + '})')(s);
    ds.forEach((d, k) => { s.plan[d] = Object.fromEntries(s.roles.map((r, i) => { const v = (rows[k] || rows[0])[i]; return [r.id, [v ? { m: id(v.replace('*', '')), lock: v.endsWith('*') } : { m: null, lock: false }]]; })); });
    Object.entries(off).forEach(([n, l]) => { s.off[id(n)] = l.map(i => ds[i]); }); if (fix.main) { s.roles[0].fix = [id(fix.main)]; if (fix.sub) s.roles[0].sub = id(fix.sub); } R.normalize(s); }, [reset, rows, off, fix]).then(async () => { await nav(L, '설정'); await nav(L, '배정표'); });
  const row = async i => Object.values(Object.values(await plan(L))[i]).flat().join();
  const X = ['김서연', '이도윤', '박하준'];
  await set([X]); ok(!(await fk(L, 'monthauto').count()), 'all filled and everyone can come: no button');
  const warn = async () => (await L.locator('.planbot .note.attn').allInnerTexts()).join();
  await set([X], { 김서연: [1, 3] }); ok(await warn() === '못 하는 날과 겹치는 자리가 2곳 있어요. 이 달 자동으로 채우기를 누르거나, 안 되는 사람을 눌러 직접 바꿔 주세요.', 'the yellow note points to the button', await warn()); await L.screenshot({ path: '/tmp/mf-6.png' }); t = await ask(); await L.screenshot({ path: '/tmp/mf-4.png' });
  ok(t.includes('못 하는 날이 된 자리 2곳은 다른 팀원으로 바꿔요. 나머지는 그대로 둬요. 1월 배정을 바꿀까요?') && t.includes('바꾸기') && !t.includes('빈자리'), 'someone can no longer come: button shows, says how many change', t);
  await yes(); let a1 = await row(1), a3 = await row(3);
  ok([a1, a3].every(x => { const l = x.split(','); return !['김서연', '이도윤', '박하준', 'null'].includes(l[0]) && l[1] === '이도윤' && l[2] === '박하준'; }) && await row(0) === X.join() && await row(2) === X.join() && await row(4) === X.join(), 'only those two slots change, to people who can come', [a1, a3]);
  ok(await note() === '못 하는 날이 된 자리를 모두 바꿨어요.' && !(await fk(L, 'monthauto').count()), 'note; button gone', await note());
  // 직접 넣은 사람은 못 하는 날이어도 그대로
  await set([X, ['김서연*', '이도윤', '박하준']], { 김서연: [1] }); ok(!(await fk(L, 'monthauto').count()), 'only a hand-placed person is off: nothing to do automatically'); ok(await warn() === '못 하는 날과 겹치는 자리가 1곳 있어요. 안 되는 사람을 눌러 직접 바꿔 주세요.', 'and the note asks to change them by hand', await warn());
  await set([X, ['김서연*', '이도윤', '박하준'], X], { 김서연: [1], 박하준: [1] }); t = await ask(); ok(t.includes('자리 1곳은'), 'hand-placed person is not counted', t); await yes(); a1 = await row(1); ok(a1.startsWith('김서연*,이도윤,') && !a1.endsWith('박하준') && !a1.endsWith('null'), 'hand-placed stays, the automatic one changes', a1);
  // 빈자리와 같이
  await set([X, [null, '이도윤', '박하준']], { 이도윤: [1] }); t = await ask(); ok(t.includes('못 하는 날이 된 자리 1곳은 다른 팀원으로 바꿔요. 나머지는 그대로 둬요. 1월 빈자리 1곳을 채울까요?'), 'both at once', t); await yes();
  a1 = await row(1); ok(!a1.includes('null') && !a1.includes('이도윤') && a1.endsWith('박하준') && await note() === '빈자리를 모두 채우고, 못 하는 날이 된 자리도 바꿨어요.', 'both done', [a1, await note()]);
  // 바꿀 사람이 없으면 원래 사람을 그대로
  await set([X], Object.fromEntries(NAMES.filter(n => !['이도윤', '박하준'].includes(n)).map(n => [n, [1]]))); await ask(); await yes();
  ok(await row(1) === X.join() && await note() === '못 하는 날이 된 자리 1곳은 바꾸지 못했어요. 그날 되는 팀원이 모자라요.' && await fk(L, 'monthauto').count() === 1, 'nobody can come: the person stays and it says so', [await row(1), await note()]); ok(!(await warn()).includes('이 달 자동으로'), 'after it could not: only by hand', await warn()); await L.screenshot({ path: '/tmp/mf-5.png' });
  // 고정 멤버가 못 하게 되면 서브. 서브가 그날 다른 역할이면 옮기고 그 자리를 채워요
  await set([X], { 김서연: [1] }, { main: '김서연', sub: '최지우' }); await ask(); await yes(); ok(await row(1) === '최지우,이도윤,박하준', 'fixed member off: backup steps in', await row(1));
  await set([X], { 김서연: [1] }, { main: '김서연', sub: '이도윤' }); t = await ask(); ok(t.includes('서브 고정 멤버가 그날 맡은 다른 자리도 바뀔 수 있어요.'), 'says the backup may move', t); await yes(); a1 = (await row(1)).split(',');
  ok(a1[0] === '이도윤' && !['이도윤', '김서연', '박하준', 'null'].includes(a1[1]) && a1[2] === '박하준' && await row(0) === X.join(), 'backup moves over and their old slot is filled', a1);
  await set([X, ['김서연', '이도윤*', '박하준']], { 김서연: [1] }, { main: '김서연', sub: '이도윤' }); await ask(); await yes(); a1 = (await row(1)).split(','); ok(a1[1] === '이도윤*' && !['김서연', 'null'].includes(a1[0]), 'backup placed by hand elsewhere stays there', a1);
  // 서브를 옮기면 그 자리를 채울 사람이 없을 때는 옮기지 않아요
  await set([X], { 김서연: [1] }, { main: '김서연', sub: '이도윤' }); await patch(L, ({ s, role, id }) => { s.members.forEach(m => { if (m.name !== '이도윤') m.roleIds = m.roleIds.filter(x => x !== role('카메라').id); }); }); await ask(); await yes(); a1 = (await row(1)).split(',');
  ok(a1[1] === '이도윤' && !['김서연', '이도윤', 'null'].includes(a1[0]), 'backup is not moved if that would leave a gap', a1);
  // 지난 날짜는 채우지 않고, 지난 달에는 버튼이 없어요
  await set([X]); await patch(L, ({ R, s }) => { s.plan = {}; s.off = {}; s.month = '2026-11'; }); ok(!(await fk(L, 'monthauto').count()) && await fk(L, 'monthview').count() === 1, 'past month: no fill button');
  const cur = await L.evaluate(() => { const x = new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); });
  await patch(L, ({ R, s, arg }) => { s.members.forEach(m => { m.roleIds = s.roles.map(r => r.id); }); s.month = arg; const td = new Date(), last = new Date(td.getFullYear(), td.getMonth() + 1, 0).getDate(), k = x => arg + '-' + String(x).padStart(2, '0'); s.weekdays = []; delete s.wdFrom; s.extra[arg] = [k(1), k(last)]; s.removed = {}; }, cur);
  const today = await L.evaluate(() => new Date().getDate()); await fk(L, 'monthauto').click(); await L.locator('dialog[open] .btn', { hasText: '채우기' }).click(); await sleep(120); const q = await plan(L), ks = Object.keys(q);
  ok(ks.length === 2 && (today === 1 || Object.values(q[ks[0]]).flat().every(x => x === 'null')) && Object.values(q[ks[1]]).flat().every(x => x !== 'null'), 'this month: only from today on', q);
  ok(!d.page.errs || !d.page.errs.length, 'no errors', d.page.errs); await d.ctx.close();
}
for (const [w, scheme, font] of [[320, 'light', 'm'], [360, 'dark', 'x'], [360, 'light', 'l']]) {
  const { d, L } = await start({ w, h: 720, colorScheme: scheme }, { font });
  const g = await L.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(), a = r('[data-fk=monthauto]'), b = r('[data-fk=monthview]'); return { over: document.documentElement.scrollWidth > innerWidth, hit: !(a.right <= b.left || a.bottom <= b.top), lines: [a.height, b.height], row: Math.abs(a.top - b.top) < 1 }; });
  ok(!g.over && !g.hit && Math.abs(g.lines[0] - g.lines[1]) < 1 && (font === 'x' || w < 360 || g.row), `${w} ${scheme} ${font}: fits, no overlap`, g); await L.screenshot({ path: `/tmp/mf-${w}-${font}.png` }); await d.ctx.close();
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
