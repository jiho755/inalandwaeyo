// 날짜별로 못 하는 팀원: 빨간 점은 열어 보면 사라지고, 못 하는 날이 새로 생기면 다시 보여요 (2026-12-26)
import { chromium, startServer, makeStore, device, ok, summary, createTeam, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const store = makeStore(), U = { uid: 'u1', email: 'a@b.c' };
const lead = await device(browser, store, { w: 390, h: 844, user: U, clock: false }), L = lead.page, errs = []; L.on('pageerror', e => errs.push(e.message));
await L.goto(base); await L.waitForSelector('.sample'); await createTeam(L, { name: '미디어팀', roles: ['카메라'], members: ['김서연', '이도윤', '박하준'] });
await until(() => L.evaluate(() => window.__rota.sync.ready));
const fk = k => L.locator('[data-fk="' + k + '"]'), nav = i => L.locator('nav button').nth(i).click();
await nav(1); await fk('mklink').click(); await L.waitForSelector('dialog[open]'); await L.keyboard.press('Escape');
const pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).slice(6), dates = store.get('polls/' + pid).dates;
const dot = () => fk('offdays').evaluate(e => e.classList.contains('rdot')), val = () => fk('offdays').locator('.sv').innerText(), look = async () => { await fk('offdays').click(); await L.waitForSelector('#sheet:not([hidden])'); await sleep(350); await closeSheet(L); await sleep(100); };
const phones = {};
async function answer(name, idx) {
  let p = phones[name];
  if (!p) { p = phones[name] = (await device(browser, store, { w: 360, h: 800 })).page; await p.goto(base + 'r/#' + pid); await p.waitForSelector('.nm'); await p.locator('.nm', { hasText: name }).click(); const nx = p.locator('#next, #pick, #start'); if (!(await p.locator('table.cal').count()) && await nx.count()) await nx.first().click(); await p.waitForSelector('table.cal'); }
  else { await p.getByRole('button', { name: '고치기' }).click(); await p.waitForSelector('table.cal'); }
  for (const i of idx) await p.locator(`[data-date="${dates[i]}"]`).click();
  await p.click('#sendbtn'); if (await p.locator('dialog[open]').count()) await p.locator('dialog[open] button').last().click(); await p.waitForSelector('h1:has-text("답을 보냈어요")');
}
ok(!(await dot()) && await val() === '없음', 'nobody unavailable: no dot');
await answer('김서연', [0]); ok(await until(dot) && await val() === '1명', 'someone cannot come: dot', await val());
ok((await fk('offdays').innerText()).includes('새 답이 있어요') || (await fk('offdays').textContent()).includes('새 답이 있어요'), 'dot is read out too');
await nav(0); await nav(1); ok(await dot(), 'going to another tab does not clear it');
await fk('hand').click(); await closeSheet(L); ok(await dot(), 'opening 팀장이 직접 고치기 does not clear it');
await sleep(2000); const saved = () => L.evaluate(() => localStorage.getItem('rota.sync.v1')), m0 = await saved();
await look(); ok(!(await dot()) && await val() === '1명', 'opened it: dot gone, the count stays', await val());
await sleep(1800); ok(!!m0 && await saved() === m0, 'looking does not change or re-save the shared data', [m0, await saved()]);
await nav(0); await nav(1); ok(!(await dot()), 'still gone after changing tabs');
await L.reload(); await L.waitForSelector('nav button'); await nav(1); await sleep(500); ok(!(await dot()), 'still gone after opening the app again');
await answer('이도윤', []); ok(await until(() => L.locator('#askcard').innerText().then(t => t.includes('3명 중 2명'))) && !(await dot()), 'an answer with no unavailable day: no dot');
await answer('김서연', [1]); ok(await until(dot), 'the same person adds another day: dot again'); await look(); ok(!(await dot()), 'seen again');
await answer('김서연', [1]); await until(() => L.evaluate(() => Object.values(window.__rota.getState().off)[0].length === 1)); await sleep(300); ok(!(await dot()), 'took a day back: no dot');
await answer('김서연', [1]); ok(await until(dot), 'cannot come after all: dot'); await look();
// 열어 둔 사이에 온 답은 화면에 바로 보이니 닫아도 점이 없어요
await fk('offdays').click(); await sleep(350); await answer('박하준', [2]); ok(await until(async () => (await L.locator('#sheet').innerText()).includes('박하준')), 'open sheet shows the new answer'); await closeSheet(L); await sleep(100); ok(!(await dot()) && await val() === '2명', 'answer that came while open: no dot after closing', await val());
// 달과 팀은 따로
await L.evaluate(() => { const R = window.__rota, s = R.getState(), [y, m] = s.month.split('-').map(Number); s.month = m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0'); s.off[s.members[1].id] = [R.monthDates(s, s.month)[0]]; }); await nav(0); await nav(1); ok(await dot(), 'another month: its own dot');
await look(); await L.evaluate(() => { const s = window.__rota.getState(), [y, m] = s.month.split('-').map(Number); s.month = m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); }); await nav(0); await nav(1); ok(!(await dot()), 'back to the first month: still seen');
ok(!errs.length, 'no page errors', errs);
await browser.close(); srv.close(); summary();
