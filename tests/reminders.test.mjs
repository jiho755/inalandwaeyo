// 저녁 7시 알림: 눌러서 열기(안 한 사람에게 보낼 글, 그날 배정)와 설정의 켬/끔
import { createTeam, chromium, startServer, makeStore, device, openSheet, closeSheet, sheetOpen, ok, summary } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(40); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' };
const FAKE_NATIVE = () => {
  window.__nlog = []; window.__nreply = () => ({ ok: true }); const L = [];
  window.MateunjariNative = {
    postMessage(m) { const d = JSON.parse(m); window.__nlog.push(d); const r = window.__nreply(d); setTimeout(() => L.forEach(f => f({ data: JSON.stringify(Object.assign({ id: d.id }, r)) })), 0); },
    addEventListener(t, f) { if (t === 'message') L.push(f); }
  };
};
async function dev(o = {}) {
  const store = o.store || makeStore(); const d = await device(browser, store, { user: U, ...o });
  if (o.native !== false) await d.ctx.addInitScript(FAKE_NATIVE);
  await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const p = d.page; if (o.open !== false) { await p.goto(base); await p.waitForSelector('nav button'); }
  return { store, p, ctx: d.ctx };
}
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const nav = (p, t) => p.locator('nav button[data-tab="' + t + '"]').click();
const onTab = p => p.evaluate(() => document.querySelector('nav button[aria-current=page]').dataset.tab);
const sel = p => p.evaluate(() => { const s = window.__rota.getState(); return [s.team, s.month]; });
const dlgOpen = p => p.locator('dialog#dlg[open]').count();
const nudgeOpen = p => p.evaluate(() => document.getElementById('dlg').open && !!document.getElementById('nudgeDlg'));
const preText = p => p.locator('dialog#dlg[open] pre').innerText();
const closeNudge = async p => { if (await dlgOpen(p)) await p.keyboard.press('Escape'); };
const ready = p => until(() => p.evaluate(() => window.__rota.sync.ready));
const local = p => p.evaluate(() => localStorage.getItem('rota.v2') || localStorage.getItem('rota.v1'));
const cloud = store => { const d = store.get('leaders/u1'); return d ? d.json : ''; };
const saved = async (p, store) => until(async () => cloud(store) === await p.evaluate(() => window.__rota.serRoot()));
// 휠을 돌려 가운데에 맞추고 저장해요
const spin = (p, k, i) => p.evaluate(async ([k, i]) => { const w = document.querySelector('#sheet [data-fk=' + k + ']'); w.scrollTop = i * w.firstElementChild.getBoundingClientRect().height; await new Promise(r => setTimeout(r, 120)); }, [k, i]);
const wheelOn = p => p.evaluate(() => [...document.querySelectorAll('#sheet .wheel')].map(w => [w.querySelector('.on').textContent, Math.round(w.scrollTop / w.firstElementChild.getBoundingClientRect().height)]).flat().join());
const setNotify = async (p, row, d, h) => { await openSheet(p, row); if (d) { await spin(p, 'nd', d - 1); await spin(p, 'nh', h - 6); } await fk(p, d ? 'nt-ok' : 'nt-off').click(); await p.waitForFunction(() => document.getElementById('sheet').hidden); };
let rid = 0;
const answer = (store, pid, mid, name) => store.handle(null, 'write', { ops: [{ op: 'set', path: 'polls/' + pid + '/responses/' + mid, data: { name, off: [], at: { $st: ++rid } } }] });

// 팀 둘(각자 링크 하나). 지금 고른 팀은 둘째 팀이에요
async function setup(o = {}) {
  const t = await dev(o), p = t.p;
  await ready(p);
  const make = async (name, reset) => {
    await createTeam(p, { name, roles: ['음향'], members: ['민수', '지영'], reset });
    await nav(p, 'off');
    await p.locator('button[data-fk=mklink]').click();
    await p.waitForSelector('#linkbox');
    await sleep(300);
    if (await dlgOpen(p)) { await p.keyboard.press('Escape'); await until(async () => !(await dlgOpen(p))); }
    return p.evaluate(() => { const s = window.__rota.getState(), m = s.month; return { tid: s.id, team: s.team, month: m, pid: s.polls[m].id, dates: window.__rota.monthDates(s, m), ids: s.members.map(x => x.id) }; });
  };
  t.a = await make('미디어팀', true);
  t.b = await make('찬양팀', false);
  await until(() => !!t.store.get('polls/' + t.a.pid) && !!t.store.get('polls/' + t.b.pid));
  await saved(p, t.store);
  return t;
}

/* ===== 1. 설정 줄 ===== */
{
  const { p: web } = await dev({ native: false }); await nav(web, 'settings'); await ready(web);
  ok((await fk(web, 's-ndl').count()) === 0 && (await fk(web, 's-neve').count()) === 0, 'plain browser: no reminder rows');
  const { p: out } = await dev({ user: null }); await nav(out, 'settings');
  ok((await fk(out, 's-ndl').count()) === 0 && (await fk(out, 's-neve').count()) === 0, 'app, signed out: no reminder rows');
  ok(web.errs.length === 0 && out.errs.length === 0, 'no errors (rows hidden)', [web.errs, out.errs]);
}
{
  const t = await setup(), { p, store } = t;
  await nav(p, 'settings');
  await until(async () => (await fk(p, 's-ndl').count()) === 1);
  const order = await p.evaluate(() => [...document.querySelectorAll('main .srow')].map(e => e.dataset.fk).filter(k => ['s-lang', 's-ndl', 's-neve', 's-notify'].includes(k)));
  ok(order.join() === 's-lang,s-ndl,s-neve,s-notify', 'rows sit between 언어 and 알림 소리', order);
  ok((await fk(p, 's-ndl').innerText()).replace(/\n/g, ' ') === '답장 마감 알림 1일 전 오후 7시' && (await fk(p, 's-neve').innerText()).replace(/\n/g, ' ') === '모임 알림 1일 전 오후 7시', 'both default to the day before, 7 PM');
  ok((await fk(p, 's-ndl').locator('svg').count()) === 0, 'no chevron');
  const before = await p.evaluate(() => window.__rota.serRoot()), cloudBefore = cloud(store);
  ok(!before.includes('notify') && !(await local(p)).includes('notify') && !cloudBefore.includes('notify') && before === cloudBefore, 'no notify key by default');
  await openSheet(p, 's-ndl');
  const sheet = await p.locator('#sheet').innerText();
  const items = await p.evaluate(() => [...document.querySelectorAll('#sheet .wheel')].map(w => [...w.children].map(x => x.textContent)));
  ok(items[0].join() === '1일 전,2일 전,3일 전,4일 전,5일 전,6일 전,7일 전' && items[1].length === 18 && items[1][0] === '오전 6시' && items[1][17] === '오후 11시' && sheet.includes('며칠 전, 몇 시에 알려 드릴까요?') && sheet.includes('알림 끄기') && (await wheelOn(p)) === '1일 전,0,오후 7시,13', 'wheels: 1 to 7 days, 6 AM to 11 PM, on the current value', [items, await wheelOn(p)]);
  // 화면이 뒤에서 다시 그려져도 돌려 둔 자리가 그대로예요
  await spin(p, 'nd', 4); await spin(p, 'nh', 2); await p.evaluate(() => window.__rota.bgRender()); await sleep(200); ok((await wheelOn(p)) === '5일 전,4,오전 8시,2', 'a background redraw keeps the wheels', await wheelOn(p));
  await fk(p, 'nh').focus(); await p.keyboard.press('ArrowDown'); await sleep(500); await p.locator('#sheet .wh-i', { hasText: '4일 전' }).click(); await sleep(500); ok((await wheelOn(p)) === '4일 전,3,오전 9시,3', 'arrow keys and tapping an item turn the wheel', await wheelOn(p));
  await p.waitForTimeout(400); await p.screenshot({ path: '/tmp/r-hours.png' });
  await closeSheet(p);
  ok(!(await local(p)).includes('notify') && (await fk(p, 's-ndl').innerText()).includes('1일 전 오후 7시'), 'closing without 저장 changes nothing');
  await setNotify(p, 's-neve');
  await setNotify(p, 's-ndl');
  ok((await fk(p, 's-ndl').innerText()).includes('끔') && (await fk(p, 's-neve').innerText()).includes('끔'), 'values show 끔');
  ok(await until(() => { const j = cloud(store); return !!j && JSON.stringify(JSON.parse(j).notify) === '{"dl":false,"eve":false}'; }), 'both off saved to the cloud doc', cloud(store));
  ok((await local(p)).includes('"notify":{"dl":false,"eve":false}'), 'saved on the phone', await local(p));
  await p.reload(); await p.waitForSelector('nav button'); await ready(p); await nav(p, 'settings');
  ok(await until(async () => (await fk(p, 's-ndl').count()) === 1) && (await fk(p, 's-ndl').innerText()).includes('끔') && (await fk(p, 's-neve').innerText()).includes('끔'), 'off survives reload');
  await openSheet(p, 's-ndl'); ok((await fk(p, 'nt-off').count()) === 0 && (await wheelOn(p)) === '1일 전,0,오후 7시,13', 'when off: only 저장, starting from the default'); await closeSheet(p); await setNotify(p, 's-ndl', 1, 19);
  ok(await until(() => JSON.stringify(JSON.parse(cloud(store)).notify) === '{"eve":false}'), 'only the off one is stored', cloud(store));
  await setNotify(p, 's-neve', 1, 9);
  ok(await until(() => JSON.stringify(JSON.parse(cloud(store)).notify) === '{"eve":9}') && (await fk(p, 's-neve').innerText()).includes('1일 전 오전 9시'), 'another hour is stored and shown', cloud(store));
  await p.reload(); await p.waitForSelector('nav button'); await ready(p); await nav(p, 'settings');
  ok(await until(async () => (await fk(p, 's-neve').count()) === 1) && (await fk(p, 's-neve').innerText()).includes('1일 전 오전 9시'), 'the hour survives reload');
  await setNotify(p, 's-neve', 3, 20);
  ok(await until(() => JSON.stringify(JSON.parse(cloud(store)).notify) === '{"eve":{"d":3,"h":20}}') && (await fk(p, 's-neve').innerText()).includes('3일 전 오후 8시'), 'days before are stored and shown', cloud(store));
  await p.reload(); await p.waitForSelector('nav button'); await ready(p); await nav(p, 'settings'); await until(async () => (await fk(p, 's-neve').count()) === 1); await openSheet(p, 's-neve'); await sleep(200);
  ok((await fk(p, 's-neve').innerText()).includes('3일 전 오후 8시') && (await wheelOn(p)) === '3일 전,2,오후 8시,14', 'survives reload, wheels start there', await wheelOn(p)); await closeSheet(p);
  await setNotify(p, 's-neve', 1, 19);
  ok(await until(() => cloud(store) === before) && await p.evaluate(() => window.__rota.serRoot()) === before && (await local(p)) === before, 'back to 7 PM: JSON is byte-identical');
  const g = await p.evaluate(() => { const R = window.__rota, base = JSON.parse(R.serRoot());
    const out = [{ dl: true, eve: 'no', x: false }, 'x', null, [], { dl: 0, eve: 24 }, { dl: '9', eve: 9.5 }, { dl: { d: 1, h: 19 }, eve: { d: 8, h: 9 } }, { dl: { d: 1, h: 9, x: 1 }, eve: { d: 2, h: 19, x: 1 } }, { eve: false, dl: 8, z: 1 }].map(n => { R.setRoot(Object.assign({}, base, { notify: n })); return JSON.stringify(R.getRoot().notify) || ''; });
    R.setRoot(base); return out; });
  ok(g.join('|') === '||||||' + '|{"dl":9,"eve":{"d":2,"h":19}}|{"dl":8,"eve":false}', 'garbage notify is dropped', g);
  ok(p.errs.length === 0 && store.violations.length === 0, 'no errors (settings)', [p.errs, store.violations]);
}

/* ===== 2. 안 한 사람에게 보내기 ===== */
{
  const t = await setup(), { p, store, a, b } = t;
  await p.evaluate(() => window.__rota.setCur(window.__rota.getRoot().teams[0].id));
  await p.evaluate(id => window.__rota.setCur(id), b.tid);
  await nav(p, 'plan');
  // 켜져 있을 때: 다른 팀과 달을 골라요
  await p.evaluate(() => { window.__rota.getState().month = '2027-03'; });
  ok(await p.evaluate(a => window.__openTab('off', a.pid, a.tid, 'nudge'), a) === true, '__openTab returns true');
  ok(await until(() => nudgeOpen(p)), 'nudge dialog opens from __openTab');
  ok((await sel(p)).join() === a.team + ',' + a.month && (await onTab(p)) === 'off', 'selects the other team and month', await sel(p));
  const txt = await preText(p);
  ok(txt.includes('민수, 지영님') && txt.includes(a.pid) && (await p.locator('#dlgTitle').innerText()) === '안 한 사람에게 보내기' && (await p.locator('dialog#dlg').innerText()).includes('마감 전에 아직 답하지 않은 사람에게 보내 보세요.'), 'title, message and text', txt);
  // 문구 복사
  await fk(p, 'nudgecopy').click();
  ok(await until(async () => (await p.evaluate(() => navigator.clipboard.readText().catch(() => ''))) === txt || (await p.evaluate(() => window.__nlog.some(x => x.op === 'copy')))), '문구 복사 copies');
  ok((await p.evaluate(() => window.__nlog.filter(x => x.op === 'copy').map(x => x.text))).join() === txt && (await dlgOpen(p)) === 0, 'copied text is the shown text');
  ok(await until(async () => (await p.locator('main').innerText()).includes('안 한 사람에게 보낼 글을 복사했어요.')), 'copy note on 일정 취합');
  ok((await fk(p, 'nudge').count()) === 1, 'the old copy button is still there');
  // 공유하기 (다른 알림이 새로 오면 앞 창은 닫고 새로 열어요)
  await p.evaluate(a => window.__openTab('off', a.pid, '', 'nudge'), a);
  await until(() => nudgeOpen(p));
  await p.evaluate(b => window.__openTab('off', b.pid, '', 'nudge'), b);
  ok(await until(async () => (await nudgeOpen(p)) && (await preText(p)).includes(b.pid)), 'a newer notice replaces the older one');
  const txt2 = await preText(p);
  await fk(p, 'nudgeapp').click();
  ok(await until(() => p.evaluate(t => window.__nlog.some(x => x.op === 'share' && x.text === t), txt2)), '공유하기 calls the bridge');
  // 늦게 온 답은 글에서 빠져요 (해시로 처음 여는 경우)
  await answer(store, a.pid, a.ids[0], '민수');
  await p.goto(base + 'privacy.html'); await p.goto(base + '#tab=off&poll=' + a.pid + '&act=nudge');
  await p.waitForSelector('nav button');
  ok(await until(() => nudgeOpen(p)), 'cold start hash opens the dialog');
  const late = await preText(p);
  ok(!late.includes('민수') && late.includes('지영님'), 'late answer is reflected', late);
  ok((await sel(p)).join() === a.team + ',' + a.month && await p.evaluate(() => location.hash === ''), 'team selected, hash cleared');
  // 320px
  await p.setViewportSize({ width: 320, height: 640 });
  const wide = await p.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth, ...['#dlg', '#dlg .dlg-scroll', '#dlg .dlg-acts'].map(q => { const e = document.querySelector(q); return e.scrollWidth - e.clientWidth; })]);
  ok(wide.every(v => v <= 0), '320px: no horizontal overflow', wide);
  await p.screenshot({ path: '/tmp/nudge-320.png' });
  await p.setViewportSize({ width: 360, height: 800 });
  await closeNudge(p);
  // 해시가 바뀌는 경우
  await nav(p, 'plan');
  await p.evaluate(b => { location.hash = '#tab=off&poll=' + b.pid + '&team=' + b.tid + '&act=nudge'; }, b);
  ok(await until(() => nudgeOpen(p)) && (await sel(p))[0] === b.team, 'hashchange opens it too');
  await closeNudge(p);
  // 손으로 다른 곳에 가면 그만둬요
  await openSheet(p, 'gather');
  await p.evaluate(a => window.__openTab('off', a.pid, '', 'nudge'), a);
  ok((await sheetOpen(p)) === false, 'an open sheet is closed by the notice');
  await nav(p, 'settings'); await sleep(800);
  await nav(p, 'off'); await sleep(800);
  ok((await dlgOpen(p)) === 0, 'leaving the tab by hand cancels');
  // 모두 답했으면 열지 않아요
  await answer(store, a.pid, a.ids[1], '지영');
  await until(() => p.evaluate(a => (window.__rota.teamById(a.tid).answered[a.month] || []).length === 2, a));
  await p.evaluate(a => window.__openTab('off', a.pid, '', 'nudge'), a);
  await sleep(1200);
  ok((await dlgOpen(p)) === 0 && (await sel(p))[0] === a.team && (await onTab(p)) === 'off', 'everyone answered: no dialog');
  // 마감이 지난 링크
  await p.evaluate(b => { window.__rota.setCur(b.tid); const s = window.__rota.getState(); s.month = b.month; s.deadline[b.month] = '2026-12-16'; window.__rota.giveAllRoles(); }, b);
  await p.evaluate(b => window.__openTab('off', b.pid, '', 'nudge'), b);
  await sleep(1200);
  ok((await dlgOpen(p)) === 0, 'closed deadline: no dialog');
  // 모르는 링크는 탭만 열어요
  await nav(p, 'plan');
  await p.evaluate(() => window.__openTab('off', 'Z'.repeat(24), '', 'nudge')); await sleep(800);
  ok((await dlgOpen(p)) === 0 && (await onTab(p)) === 'off', 'unknown poll: tab only');
  ok(p.errs.length === 0 && store.violations.length === 0, 'no errors (nudge)', [p.errs, store.violations]);
}

/* ===== 3. 그날 배정 ===== */
{
  const t = await setup(), { p, store, a, b, ctx } = t;
  const day = a.dates[1];
  const dayTitle = () => p.locator('#shTitle').innerText();
  const opened = async () => (await sheetOpen(p)) && (await p.locator('#sheet #daycard').count()) === 1 && (await dayTitle()).includes(String(+day.slice(8)));
  const reset = async () => { await closeSheet(p); await p.evaluate(b => { window.__rota.setCur(b.tid); window.__rota.getState().month = '2027-03'; }, b); await nav(p, 'settings'); };
  for (const [name, args] of [['poll+team', [a.pid, a.tid]], ['teamId only', ['', a.tid]], ['pollId only', [a.pid, '']]]) {
    await reset();
    await p.evaluate(([pid, tid, d]) => window.__openTab('plan', pid, tid, 'day-' + d), [...args, day]);
    ok(await until(opened) && (await onTab(p)) === 'plan' && (await sel(p)).join() === a.team + ',' + a.month, 'day opens: ' + name, await sel(p));
  }
  await reset();
  await p.evaluate(d => window.__openTab('plan', '', 't_nothing', 'day-' + d), day); await sleep(900);
  ok((await onTab(p)) === 'plan' && !(await sheetOpen(p)) && (await sel(p))[0] === b.team, 'unknown team: nothing breaks');
  await reset();
  await p.evaluate(a => window.__openTab('plan', '', a.tid, 'day-2027-01-05'), a); await sleep(900);
  ok(!(await sheetOpen(p)) && (await sel(p))[0] === a.team, 'a date that is not a gathering date: no sheet');
  // 틀린 act와 해시
  for (const act of ['nudge', 'day-2027-13-45', 'day-x', 'boom']) {
    await reset();
    await p.evaluate(([tid, x]) => window.__openTab('plan', '', tid, x), [a.tid, act]); await sleep(500);
    ok((await onTab(p)) === 'plan' && !(await sheetOpen(p)) && (await dlgOpen(p)) === 0 && (await sel(p)).join() === b.team + ',2027-03', 'ignored act ' + act);
  }
  await reset();
  await p.evaluate(a => { location.hash = '#tab=plan&team=' + a.tid + '&act=boom'; }, a); await sleep(500);
  ok((await onTab(p)) === 'settings', 'malformed hash is ignored');
  // 예전 모양
  await p.evaluate(() => history.replaceState(null, '', location.pathname));
  await p.evaluate(a => window.__openTab('off', a.pid), a); await sleep(500);
  ok((await onTab(p)) === 'off' && (await dlgOpen(p)) === 0 && (await sel(p)).join() === b.team + ',2027-03', 'plain off with a poll keeps team and month');
  await p.evaluate(a => window.__openTab('plan', a.pid, '', ''), a); await sleep(500);
  ok((await onTab(p)) === 'plan' && !(await sheetOpen(p)) && (await sel(p)).join() === a.team + ',' + a.month, 'plain plan with a poll selects it');
  // 처음 열 때
  await p.goto(base + 'privacy.html'); await p.goto(base + '#tab=plan&poll=' + a.pid + '&team=' + a.tid + '&act=day-' + day);
  await p.waitForSelector('nav button');
  ok(await until(opened) && await p.evaluate(() => location.hash === ''), 'cold start opens the day, hash cleared');
  ok(p.errs.length === 0 && store.violations.length === 0, 'no errors (day)', [p.errs, store.violations]);
  // 이 폰에 아직 자료가 없을 때: 계정 자료를 받은 뒤에 열려요
  const fresh = await dev({ store, open: false });
  await fresh.p.goto(base + '#tab=plan&team=' + a.tid + '&act=day-' + day);
  ok(await until(async () => (await sheetOpen(fresh.p)) && (await fresh.p.locator('#sheet #daycard').count()) === 1) && (await sel(fresh.p))[0] === a.team, 'cold start before cloud data: retries and opens');
  const fresh2 = await dev({ store, open: false });
  await fresh2.p.goto(base + '#tab=off&poll=' + a.pid + '&act=nudge');
  ok(await until(() => nudgeOpen(fresh2.p)) && (await sel(fresh2.p)).join() === [a.team, a.month].join(), 'cold start before cloud data: nudge opens too', await sel(fresh2.p));
  await fresh2.p.waitForTimeout(400); await fresh2.p.screenshot({ path: '/tmp/r-nudge.png' }); await closeNudge(fresh2.p); await nav(fresh2.p, 'settings'); await sleep(300); await fresh2.p.screenshot({ path: '/tmp/r-set.png', fullPage: true });
  await openSheet(fresh2.p, 's-ndl'); await sleep(500); await fresh2.p.screenshot({ path: '/tmp/r-sheet.png' });
  ok(fresh.p.errs.length === 0, 'no errors (fresh phone)', fresh.p.errs);
}

/* ===== 4. 앱 잠금 뒤에서 기다려요 ===== */
{
  const t = await setup(), { p, store, a } = t;
  const pins = async pin => { for (const c of pin) await p.locator('.padwrap [data-fk="k' + c + '"]').last().click(); await sleep(250); };
  await nav(p, 'settings'); await fk(p, 's-lock').click(); await pins('1234'); await pins('1234');
  await until(async () => (await dlgOpen(p)) === 0 && !!(await p.evaluate(() => localStorage.getItem('rota.lock.v1'))));
  await p.goto(base + 'privacy.html'); await p.goto(base + '#tab=off&poll=' + a.pid + '&act=nudge');
  await p.waitForSelector('#lockdlg[open]'); await sleep(1500);
  ok((await dlgOpen(p)) === 0, 'nothing opens while locked');
  await pins('1234');
  ok(await until(() => nudgeOpen(p)), 'opens after unlocking');
  ok(p.errs.length === 0 && store.violations.length === 0, 'no errors (lock)', [p.errs, store.violations]);
}

/* ===== 5. 영어 ===== */
{
  const t = await setup(), { p, a } = t;
  await p.evaluate(() => window.__rota.setLang('en'));
  await p.setViewportSize({ width: 320, height: 640 });
  await nav(p, 'settings');
  ok((await fk(p, 's-ndl').innerText()).includes('Reply deadline reminder') && (await fk(p, 's-neve').innerText()).includes('Meeting day reminder'), 'English rows');
  await openSheet(p, 's-neve');
  { const x = await p.locator('#sheet').innerText(); ok(x.includes('How many days before, and what time?') && x.includes('1 day before') && x.includes('2 days before') && x.includes('7 PM') && (await fk(p, 's-neve').innerText()).includes('1 day before, 7 PM'), 'English wheels', x); }
  await p.evaluate(() => window.__rota.setPref('font', 'x')); await sleep(300);
  ok((await wheelOn(p)).startsWith('1 day before,0,7 PM,13') && await p.evaluate(() => [...document.querySelectorAll('#sheet .wh-i, #sheet .btn, #sheet .wheel')].every(b => b.scrollWidth <= b.clientWidth) && document.querySelector('#sheet .sh-in').scrollWidth <= document.querySelector('#sheet .sh-in').clientWidth), '320px, largest font: wheels fit', await wheelOn(p)); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/r-hours-en.png' });
  await p.evaluate(() => window.__rota.setPref('font', 'm'));
  await closeSheet(p);
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, '320px settings: no overflow');
  await p.evaluate(a => window.__openTab('off', a.pid, '', 'nudge'), a);
  ok(await until(() => nudgeOpen(p)), 'English dialog opens');
  const all = await p.locator('dialog#dlg').innerText();
  ok((await p.locator('#dlgTitle').innerText()) === "Send to people who haven't answered" && all.includes('before the deadline') && all.includes('Copy text') && all.includes('Share'), 'English dialog', all);
  ok((await p.evaluate(() => [...document.querySelectorAll('#dlg, #dlg .dlg-scroll, #dlg .dlg-acts')].every(e => e.scrollWidth <= e.clientWidth))), '320px English dialog: no overflow');
  ok((await p.evaluate(() => [...window.__rota.missingKeys])).length === 0, 'no missing English keys');
  ok(p.errs.length === 0, 'no errors (English)', p.errs);
}

await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
