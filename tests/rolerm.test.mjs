// 배정표 날짜 카드: 그날 필요 없는 역할을 X로 빼기
import { chromium, startServer, makeStore, device, ok, summary, createTeam, openDay } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' };
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const nav = (p, t) => p.locator('nav button', { hasText: t }).click();
const box = l => l.evaluate(e => { const r = e.getBoundingClientRect(); return { cx: r.x + r.width / 2, cy: r.y + r.height / 2, right: r.right, w: r.width }; });

for (const [w, scheme, font] of [[390, 'light', 'm'], [412, 'dark', 'x']]) {
  const tag = `${w} ${scheme} ${font}`;
  const store = makeStore();
  const d = await device(browser, store, { w, h: 844, user: U, colorScheme: scheme }), L = d.page;
  await d.ctx.addInitScript(f => localStorage.setItem('rota.prefs.v1', JSON.stringify({ font: f })), font);
  await L.goto(base); await L.waitForSelector('nav button');
  await createTeam(L, { name: '미디어팀', roles: ['음향', 'CL1', 'CL2'], members: ['최지호', '김민수'] });
  await until(() => L.evaluate(() => window.__rota.sync.ready));
  await nav(L, '배정표');
  const t = await L.evaluate(() => {
    const R = window.__rota, s = R.getState(), m = s.month, dates = R.monthDates(s, m), id = n => s.members.find(x => x.name === n).id;
    const [a, b, c] = s.roles.map(r => r.id);
    s.plan[dates[0]] = { [a]: [{ m: id('최지호'), lock: true }], [b]: [{ m: id('김민수'), lock: true }] };
    return { d0: dates[0], a, b, c };
  });
  await nav(L, '일정 취합'); await nav(L, '배정표');
  await openDay(L, t.d0);
  // X가 역할 줄마다 있고, 시트 내용의 오른쪽 끝에서 배정 칸과 가운데를 맞춰요
  const edge = await L.locator('#sheet .sh-in').evaluate(e => e.getBoundingClientRect().right - parseFloat(getComputedStyle(e).paddingRight));
  for (const rid of [t.a, t.b, t.c]) {
    const x = fk(L, `rrm:${t.d0}:${rid}`), roleX = await box(x), slot = await box(x.locator('xpath=..').locator('.slot').first());
    // X 아이콘 버튼은 누르는 칸이 넓어 0.5rem 만큼 여백 쪽으로 나가요
    const rem = await L.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    ok(Math.abs(roleX.right - (edge + rem / 2)) <= 1 && slot.right <= roleX.right - roleX.w + 1, `${tag}: role X sits at the right edge of the sheet content`, [edge, rem, roleX, slot]);
    ok(Math.abs(roleX.cy - slot.cy) <= 1, `${tag}: role X is vertically centred on the slot button`, [roleX, slot]);
  }
  ok((await L.locator('#daycard .rrm').count()) === 3, `${tag}: one X per role row`);
  await L.screenshot({ path: `/tmp/rolerm-${w}-${scheme}-${font}.png` });
  // 아무도 없는 역할은 바로 빠지고 안내가 떠요
  await fk(L, `rrm:${t.d0}:${t.c}`).click();
  ok(await until(async () => (await L.locator('#daycard .role').count()) === 2), `${tag}: empty role removed right away`);
  ok(await L.evaluate(([d0, c]) => window.__rota.getState().needBy[d0][c] === 0, [t.d0, t.c]), `${tag}: need set to 0 for that day only`);
  ok(await until(async () => (await L.locator('.toast, #toast').innerText().catch(() => '')).includes('인원 조정에서 다시 넣을 수 있어요')), `${tag}: toast tells how to add it back`);
  // 배정된 사람이 있으면 먼저 물어봐요. 취소하면 그대로
  await fk(L, `rrm:${t.d0}:${t.a}`).click(); await L.waitForSelector('dialog[open]');
  const msg = await L.locator('dialog[open]').innerText();
  ok(msg.includes('역할 삭제') && msg.includes('음향을 삭제하면 최지호님 배정도 빠져요. 삭제할까요?'), `${tag}: confirm names the assigned person`, msg);
  await L.locator('dialog[open] .btn', { hasText: '취소' }).click();
  ok(await until(async () => !(await L.locator('dialog[open]').count()) && (await L.locator('#daycard .role').count()) === 2), `${tag}: cancel keeps the role`);
  await fk(L, `rrm:${t.d0}:${t.a}`).click(); await L.locator('dialog[open] .btn', { hasText: '삭제' }).last().click();
  ok(await until(async () => (await L.locator('#daycard .role').count()) === 1), `${tag}: confirm removes the role`);
  // 인원 조정에서 다시 넣을 수 있어요
  await fk(L, 'need:' + t.d0).click(); await L.waitForSelector('dialog[open]');
  ok((await L.locator('dialog[open]').innerText()).includes('음향'), `${tag}: removed role still listed in 인원 조정`);
  await d.ctx.close();
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
