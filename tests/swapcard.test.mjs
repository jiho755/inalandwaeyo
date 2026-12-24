// 팀장 배정표의 대타 요청 카드: 한 줄씩 접히는 목록 (펼침 기본값, 상태별 버튼, 다시 그려도 유지, 영어)
import { chromium, startServer, makeStore, device, ok, summary, createTeam } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' }, SHOT = '/tmp/swapcard-';
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const nav = (p, i) => p.locator('nav button').nth(i).click();   // 0 배정표, 1 일정 취합
const LONG = 'Family event again!!';   // 새 요청의 사유는 20자까지

async function setup({ w = 390, scheme = 'light', font = 'm' } = {}) {
  const store = makeStore();
  const d = await device(browser, store, { w, h: 844, user: U, colorScheme: scheme }), L = d.page;
  await d.ctx.addInitScript(f => { if (!localStorage.getItem('rota.prefs.v1')) localStorage.setItem('rota.prefs.v1', JSON.stringify({ font: f })); }, font);
  await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await L.goto(base); await L.waitForSelector('nav button');
  await createTeam(L, { name: 'Media', roles: ['Sound', 'Video'], members: ['Amy', 'Ben', 'Cody', 'Dana', 'Elliot'] });
  await until(() => L.evaluate(() => window.__rota.sync.ready));
  await nav(L, 0);
  const t = await L.evaluate(() => {
    const R = window.__rota, s = R.getState(), m = s.month, id = n => s.members.find(x => x.name === n).id, rid = n => s.roles.find(x => x.name === n).id;
    const dates = R.monthDates(s, m), who = ['Amy', 'Ben', 'Cody', 'Amy', 'Ben'];
    dates.forEach((dt, i) => { s.plan[dt] = { [rid('Sound')]: [{ m: id(who[i]), lock: true }], [rid('Video')]: [{ m: id('Elliot'), lock: true }] }; s.needBy[dt] = Object.fromEntries(s.roles.map(r => [r.id, 1])); });
    s.answered[m] = s.members.map(x => x.id);
    return { dates, sound: rid('Sound'), ids: Object.fromEntries(s.members.map(x => [x.name, x.id])) };
  });
  await nav(L, 1); await nav(L, 0);
  await fk(L, 'share').click(); await L.waitForSelector('dialog[open] #shareNote'); await L.keyboard.press('Escape');
  await until(() => [...store.docs.keys()].some(k => /^polls\/[^/]+$/.test(k)));
  await sleep(1500);
  const pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).split('/')[1];
  Object.assign(t, { store, L, pid });
  t.sid = (i, name) => t.dates[i].split('-').join('') + '_' + t.ids[name] + '_Sound';
  t.swap = sid => store.get('polls/' + pid + '/swaps/' + sid);
  t.page = async hash => { const m = await device(browser, store, { w, h: 844, colorScheme: scheme }); await m.page.goto(base + 'r/#' + hash); await m.page.waitForSelector('.nm, .card, .sub, h1'); return m.page; };
  t.ask = async (i, name, reason) => {
    const p = await t.page(pid);
    await p.locator('.nm', { hasText: name }).click(); await p.waitForSelector('#dayinfo');
    await p.locator(`button[data-date="${t.dates[i]}"]`).click(); await p.locator('#cantbtn').click();
    if (reason) await p.locator('#reason').fill(reason);
    await p.locator('#mkswap').click(); await p.waitForSelector('#dayinfo [data-act=cancel]');
  };
  t.take = async (i, name, sub) => {
    const p = await t.page(pid + '/s/' + encodeURIComponent(t.sid(i, name)));
    await p.locator('#myname').fill(sub); await p.locator('#takebtn').click(); await p.locator('#askyes').click(); await p.waitForSelector('.swmsg');
  };
  return t;
}
const rows = L => L.locator('#swapcard .swrow');
const row = (L, sid) => L.locator(`#swapcard .swrow[data-sid="${sid}"]`);
const expanded = (L, sid) => row(L, sid).locator('.swhead').getAttribute('aria-expanded');
const buttons = async (L, sid) => (await row(L, sid).locator('.swbody button').allInnerTexts()).join();
const md = d => '1월 ' + +d.slice(8) + '일';
const height = l => l.evaluate(e => e.getBoundingClientRect().height);
const sizes = L => L.evaluate(() => ({ wide: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('#swapcard button')].map(e => e.getBoundingClientRect()).filter(r => r.height < 39.9 || r.width < 39.9).length, out: [...document.querySelectorAll('#swapcard button, #swapcard .tag')].filter(e => e.getBoundingClientRect().right > document.querySelector('#swapcard').getBoundingClientRect().right + 0.5).length }));
const toast = L => L.locator('#toast').innerText();
const openAll = async L => { const c = L.locator('#swapcard .swhead[aria-expanded=false]'); while (await c.count()) await c.first().click(); };

/* ===== 동작 ===== */
{
  const t = await setup();
  const { L, dates } = t;
  const s0 = t.sid(0, 'Amy'), s1 = t.sid(1, 'Ben'), s2 = t.sid(2, 'Cody'), s3 = t.sid(3, 'Amy');
  await t.ask(0, 'Amy', LONG);
  ok(await until(async () => (await rows(L).count()) === 1) && await expanded(L, s0) === 'true' && await buttons(L, s0) === '링크 복사,닫기', 'a single request starts expanded', await buttons(L, s0));
  await row(L, s0).locator('.swhead').click();
  ok(await expanded(L, s0) === 'false' && (await row(L, s0).locator('.swbody').count()) === 0, 'tap collapses');
  await row(L, s0).locator('.swhead').click();
  ok(await expanded(L, s0) === 'true' && (await L.evaluate(() => document.activeElement.dataset.fk)) === 'swrow:' + s0, 'tap expands, focus kept');

  await t.ask(1, 'Ben'); await t.ask(2, 'Cody', 'Trip');
  ok(await until(async () => (await rows(L).count()) === 3), 'three rows');
  ok(await expanded(L, s0) === 'true' && await expanded(L, s1) === 'false' && await expanded(L, s2) === 'false', 'new open requests start collapsed; the one already shown stays open');
  const h0 = await row(L, s1).locator('.swhead').innerText();
  ok(h0.includes(md(dates[1])) && h0.includes('Sound · Ben님') && h0.includes('모집 중') && !h0.includes('→'), 'collapsed open row', h0);
  const hh = await height(row(L, s1));
  ok(hh >= 44 && hh <= 46 && (await row(L, s1).locator('svg').count()) === 1, 'collapsed row is one 44px line with a chevron', hh);
  ok((await row(L, s1).locator('.tag.st-open').count()) === 1, 'open chip tint');

  await t.take(2, 'Cody', 'Dana');
  ok(await until(async () => await expanded(L, s2) === 'true'), 'turning pending expands the row');
  const h2 = await row(L, s2).locator('.swhead').innerText();
  ok(h2.includes('Sound · Cody님 → Dana님') && h2.includes('승인 대기') && (await row(L, s2).locator('.tag.st-pending').count()) === 1, 'pending row', h2);
  ok(await buttons(L, s2) === '승인,거절' && (await row(L, s2).locator('.swwhy').innerText()) === 'Trip', 'pending buttons and reason');

  // 다시 그려도 그대로
  await row(L, s2).locator('.swhead').click(); await row(L, s1).locator('.swhead').click();
  await L.evaluate(() => window.__rota.setPref('theme', 'light'));
  await t.ask(3, 'Amy');
  ok(await until(async () => (await rows(L).count()) === 4) && await expanded(L, s0) === 'true' && await expanded(L, s1) === 'true' && await expanded(L, s2) === 'false' && await expanded(L, s3) === 'false', 'expansion survives background re-renders');
  await nav(L, 1); await nav(L, 0);
  ok(await expanded(L, s1) === 'true' && await expanded(L, s2) === 'false', 'and switching tabs');
  ok((await row(L, s1).locator('.swwhy').count()) === 0, 'no reason → no reason line');
  // 예전 요청의 사유는 60자까지라서 긴 글도 한 줄로 잘려요
  const cut = await row(L, s0).locator('.swwhy').evaluate(e => { const old = e.textContent; e.textContent = 'x '.repeat(60); const r = [e.scrollWidth > e.clientWidth, e.getBoundingClientRect().height]; e.textContent = old; return r; });
  ok(cut[0] && cut[1] < 30, 'long reason is one line with ellipsis', cut);
  let z = await sizes(L);
  ok(z.wide <= 0 && !z.small && !z.out, '390: no overflow, tap targets ≥40', z);

  // 링크 복사 / 닫기
  await fk(L, 'swcopy:' + s1).click();
  ok(await until(async () => (await L.evaluate(() => navigator.clipboard.readText())).includes('/s/' + encodeURIComponent(s1))), 'link copy');
  ok((await fk(L, 'swclose:' + s1).getAttribute('aria-label')) === '요청 닫기', 'close label for screen readers');
  await fk(L, 'swclose:' + s1).click();
  ok((await L.locator('#dlgTitle').innerText()) === '요청 닫기' && t.swap(s1).status === 'open', 'close asks first');
  await L.locator('dialog[open] .btn.fill').click();
  ok(await until(async () => t.swap(s1).status === 'cancelled' && (await rows(L).count()) === 3) && (await toast(L)).includes('요청을 닫았어요.'), 'closed');

  // 거절 / 승인
  await row(L, s2).locator('.swhead').click();
  await fk(L, 'swno:' + s2).click();
  ok(await until(async () => t.swap(s2).status === 'open' && await buttons(L, s2) === '링크 복사,닫기') && await expanded(L, s2) === 'true', 'reject → open again, row stays open');
  await t.take(2, 'Cody', 'Dana');
  await until(() => fk(L, 'swok:' + s2).isVisible());
  await fk(L, 'swok:' + s2).click(); await L.waitForSelector('[data-fk=swtell]'); await L.keyboard.press('Escape');
  ok(await until(async () => t.swap(s2).status === 'done' && (await rows(L).count()) === 2), 'approve');

  // 배정이 바뀌어 끝난 요청
  await L.evaluate(([d, r, m]) => { window.__rota.getState().plan[d][r] = [{ m, lock: true }]; }, [dates[3], t.sound, t.ids['Dana']]);
  await nav(L, 1); await nav(L, 0);
  ok(await expanded(L, s3) === 'false' && (await row(L, s3).locator('.tag.st-stale').innerText()) === '끝난 요청', 'stale row: neutral chip');
  await row(L, s3).locator('.swhead').click();
  ok(await buttons(L, s3) === '삭제' && (await row(L, s3).locator('.swwhy').innerText()) === '배정이 바뀌어 끝난 요청', 'stale: only delete');
  await fk(L, 'swdel:' + s3).click();
  ok((await L.locator('dialog[open]').innerText()).includes('대타 요청건을 삭제할까요?') && !!t.swap(s3), 'delete asks first');
  await L.locator('dialog[open] .btn.fill').click();
  ok(await until(async () => !t.swap(s3) && (await rows(L).count()) === 1), 'stale deleted');
  ok(!L.errs.length, 'no page errors', L.errs);
}

/* ===== 모양: 밝게·어둡게, 390·412, 가장 큰 글자, 영어 ===== */
for (const [w, scheme, font] of [[390, 'light', 'm'], [390, 'dark', 'm'], [390, 'light', 'x'], [412, 'dark', 'x']]) {
  const t = await setup({ w, scheme, font });
  const { L, dates } = t, tag = `${w} ${scheme} ${font}`;
  await t.ask(0, 'Amy', LONG); await t.ask(1, 'Ben', 'Trip'); await t.ask(2, 'Cody', 'Sick'); await t.take(1, 'Ben', 'Dana');
  await L.evaluate(([d, r, m]) => { window.__rota.getState().plan[d][r] = [{ m, lock: true }]; }, [dates[2], t.sound, t.ids['Dana']]);
  await nav(L, 1); await nav(L, 0);
  await until(async () => (await rows(L).count()) === 3 && (await L.locator('#swapcard .st-pending').count()) === 1);
  await openAll(L);
  await L.locator('#toast').evaluate(e => { e.style.display = 'none'; }).catch(() => {});
  let z = await sizes(L);
  ok(z.wide <= 0 && !z.small && !z.out, tag + ': all expanded fits', z);
  await L.screenshot({ path: `${SHOT}all-${w}-${scheme}-${font}.png` });
  await row(L, t.sid(0, 'Amy')).locator('.swhead').click(); await row(L, t.sid(2, 'Cody')).locator('.swhead').click();
  z = await sizes(L);
  ok(z.wide <= 0 && !z.small && !z.out, tag + ': mixed fits', z);
  await L.screenshot({ path: `${SHOT}mixed-${w}-${scheme}-${font}.png` });
  await openAll(L);
  await L.evaluate(() => window.__rota.setLang('en'));
  await L.waitForSelector('#swapcard');
  await openAll(L);
  const x = await L.locator('#swapcard').evaluate(e => e.innerText + ' ' + [...e.querySelectorAll('[aria-label]')].map(n => n.getAttribute('aria-label')).join(' '));
  ok(!/[가-힣]/.test(x) && ['Open', 'Waiting for approval', 'Ended', 'Ben → Dana', 'Copy link', 'Close', 'Approve', 'Reject', 'Delete'].every(s => x.includes(s)), tag + ': English, no Hangul', x);
  z = await sizes(L);   // 화면 전체 폭은 보지 않아요: 영어 큰 글자에서는 카드 밖의 '바뀐 배정 다시 공유' 버튼이 넘쳐요
  ok(z.wide <= 0 && !z.small && !z.out && await L.locator('#swapcard').evaluate(e => e.scrollWidth <= e.clientWidth), tag + ': English fits', z);
  await L.screenshot({ path: `${SHOT}en-${w}-${scheme}-${font}.png` });
  ok(!L.errs.length, tag + ': no page errors', L.errs);
}

await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
