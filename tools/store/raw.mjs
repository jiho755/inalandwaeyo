// 스토어 그림에 넣을 진짜 앱 화면을 찍어요 (가짜 서버, 지어낸 이름). 쓰는 법: node tools/store/raw.mjs /tmp/store/raw
import { chromium, startServer, makeStore, device, createTeam, openSheet, closeSheet, openDay, setGather } from '../../tests/harness.mjs';
const OUT = process.argv[2] || '/tmp/store/raw', W = 390, H = 692, sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } throw new Error('기다리던 화면이 안 나와요: ' + fn); };
const { srv, base } = await startServer(), browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--lang=ko-KR'], env: { ...process.env, LANGUAGE: 'ko_KR', LANG: 'ko_KR.UTF-8' } }), store = makeStore();
const sharp = { newContext: o => browser.newContext({ ...o, deviceScaleFactor: 2.5 }) };
const open = async o => { const d = await device(sharp, store, { w: W, h: H, ...o }); await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write']); return d.page; };
const shot = async (p, k) => { await p.evaluate(() => { const t = document.getElementById('toast'); if (t) t.classList.remove('on'); if (document.activeElement) document.activeElement.blur(); }); await sleep(350); await p.evaluate(() => { const w = document.createTreeWalker(document.body, 4); while (w.nextNode()) { const n = w.currentNode; if (n.data.includes('http://127.0.0.1')) n.data = n.data.replace(/http:\/\/127\.0\.0\.1:\d+/, 'https://inalandwaeyo.zihozium.com'); } document.querySelectorAll('input').forEach(e => { if (e.value.includes('127.0.0.1')) e.value = e.value.replace(/http:\/\/127\.0\.0\.1:\d+/, 'https://inalandwaeyo.zihozium.com'); }); }); await p.screenshot({ path: `${OUT}/${k}.png` }); };
const L = await open({ user: { uid: 'u1', email: 'leader@example.com' } }), fk = k => L.locator('[data-fk="' + k + '"]'), nav = i => L.locator('nav button').nth(i).click();
await L.goto(base); await L.waitForSelector('nav button');
const NAMES = ['김서연', '이도윤', '박지우', '최민준', '정하은', '강현우'];
await createTeam(L, { name: '봄빛 봉사팀', roles: ['접수', '안내', '촬영'], members: NAMES, weekdays: [0] }); await until(() => L.evaluate(() => window.__rota.sync.ready));
await L.evaluate(() => { const s = window.__rota.getState(); s.roles[1].need = 2; s.members.forEach(m => { delete m.joinedAt; }); delete s.createdAt; });
await nav(1); await setGather(L, { start: '10:00', end: '12:00', place: '2층 로비' }); await closeSheet(L);
await fk('mklink').click(); await L.waitForSelector('dialog[open]'); await L.keyboard.press('Escape');
const pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).slice(6), dates = store.get('polls/' + pid).dates;
// 팀원들이 답해요
const phone = {};
async function answer(name, idx, snap) {
  const p = phone[name] = await open(); await p.goto(base + 'r/#' + pid); await p.waitForSelector('.nm'); await p.locator('.nm', { hasText: name }).click(); await p.waitForSelector('table.cal, #next');
  if (await p.locator('#next').count()) { await p.locator('#next').click(); await p.waitForSelector('table.cal'); }
  for (const i of idx) await p.locator(`[data-date="${dates[i]}"]`).click(); if (snap) await shot(p, snap);
  await p.click('#sendbtn'); await sleep(150); if (await p.locator('dialog[open]').count()) await p.locator('dialog[open] button').last().click(); await p.waitForSelector('h1:has-text("답을 보냈어요")');
}
await answer('김서연', [1, 3], 'member'); await answer('이도윤', []); await answer('박지우', [2]); await answer('최민준', [0]);
await until(() => L.locator('#askcard').innerText().then(t => t.includes('4명 답했어요'))); await L.evaluate(() => { const s = window.__rota.getState(); s.deadline[s.month] = '2026-12-24T18:00'; }); await nav(0); await nav(1); await shot(L, 'gather');
await answer('정하은', [4]); await answer('강현우', []); await sleep(400);
await nav(0); await fk('fillmonth').click().catch(async () => L.locator('button', { hasText: '이 달 자동으로 채우기' }).first().click()); await sleep(200); if (await L.locator('dialog[open]').count()) await L.locator('dialog[open] button').last().click(); await sleep(500);
await openDay(L, dates[0]); await shot(L, 'day'); await closeSheet(L); await sleep(300); await shot(L, 'plan');
await L.locator('button', { hasText: '전체 일정 보기' }).click(); await L.waitForSelector('dialog[open]'); await shot(L, 'all'); await L.keyboard.press('Escape');
await nav(0); await fk('share').click(); await L.locator('dialog[open] .btn.fill').last().click(); await sleep(400); await L.keyboard.press('Escape'); await sleep(300);
const M = phone['이도윤']; await M.reload(); await M.waitForSelector('.nm, #dayinfo, .btn'); await sleep(300); if (await M.locator('.btn', { hasText: '네' }).count()) await M.locator('.btn', { hasText: '네' }).first().click(); await M.waitForSelector('#dayinfo'); await shot(M, 'mine');
// 대타를 구하고, 다른 팀원이 그 링크를 열어요
await M.locator('#cantbtn').click(); await sleep(200); await M.locator('#mkswap').click(); await M.waitForSelector('#dayinfo [data-act=kakao]');
const sid = [...store.docs.keys()].find(k => k.includes('/swaps/')).split('/').pop(), S = await open(); await S.goto(base + 'r/#' + pid + '/s/' + sid); await sleep(800); await shot(S, 'swap');
await browser.close(); srv.close(); process.exit();
