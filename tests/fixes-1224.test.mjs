// 2026-12-24 고침 모음: 고른 날 고리, 대타 사유 비공개, 덧붙이는 말, 새 팀원 배지, 팀 삭제 알림, 문구(삭제·님·대타), 배정을 바로 바꿀 때의 대타 요청
import fs from 'node:fs';
import { chromium, startServer, makeStore, device, ok, summary, createTeam, bulkAdd, openDay, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' }, V = { w: 390, h: 844 }, SHOT = '/tmp/f1224-';
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const nav = async (p, t) => { await closeSheet(p); await p.locator('nav button', { hasText: t }).click(); };
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
const clip = p => p.evaluate(() => navigator.clipboard.readText());
const dlgText = p => p.locator('dialog[open]').innerText();
const closed = p => until(async () => (await p.locator('dialog[open]').count()) === 0);
const esc = async p => { await p.keyboard.press('Escape'); await closed(p); };
const clean = async (p, name) => { const x = await p.locator('body').innerText(); ok(!/[가-힣A-Z] 님/.test(x.replace(/팀장 님/g, '')) && !x.includes('교체') && !x.includes('지울까'), 'wording: ' + name, x.match(/.{0,10}( 님|교체|지울까).{0,10}/)?.[0]); };

/* ---------- 소스 ---------- */
for (const f of ['index.html', 'r/index.html', 'en.js', 'functions/notify.js']) {
  const x = read(f);
  ok(!x.includes('지울까'), f + ': no 지울까');
  ok(!x.includes('교체'), f + ': no 교체');
  ok(!/[}\w가-힣] 님/.test(x), f + ': no spaced 님', x.match(/.{0,20} 님.{0,10}/)?.[0]);
}

async function setup() {
  const store = makeStore();
  const d = await device(browser, store, { ...V, user: U }), L = d.page;
  await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await L.goto(base); await L.waitForSelector('nav button');
  await createTeam(L, { name: '미디어팀', roles: ['음향', '방송'], members: ['민수', '지영', '현우', '수진'] });
  await until(() => L.evaluate(() => window.__rota.sync.ready));
  await nav(L, '배정표');
  const info = await L.evaluate(() => {
    const R = window.__rota, s = R.getState(), m = s.month, id = n => s.members.find(x => x.name === n).id, rid = n => s.roles.find(x => x.name === n).id;
    const dates = R.monthDates(s, m), who = ['민수', '민수', '지영', '지영', '현우'];
    dates.forEach((d, i) => { s.plan[d] = { [rid('음향')]: [{ m: id(who[i]), lock: true }], [rid('방송')]: [{ m: id('수진'), lock: true }] }; s.needBy[d] = Object.fromEntries(s.roles.map(r => [r.id, 1])); });
    s.answered[m] = s.members.map(x => x.id);
    return { month: m, dates, ids: Object.fromEntries(s.members.map(x => [x.name, x.id])), sound: rid('음향'), video: rid('방송') };
  });
  await nav(L, '일정 취합'); await nav(L, '배정표');
  const t = { store, L, ...info };
  t.pid = () => [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).split('/')[1];
  t.sid = (i, name, role = '음향') => info.dates[i].split('-').join('') + '_' + info.ids[name] + '_' + role;
  t.doc = (col, sid) => store.get('polls/' + t.pid() + '/' + col + '/' + sid);
  t.has = sid => ['swaps', 'swapKeys', 'swapNotes'].map(c => !!t.doc(c, sid));
  return t;
}
async function share(t) {
  await fk(t.L, 'share').click(); await t.L.waitForSelector('dialog[open] #shareNote');
}
async function member(t, hash, o = {}) {
  const d = await device(browser, t.store, { ...V, ...o });
  await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await d.page.goto(base + 'r/#' + hash); await d.page.waitForSelector('.nm, .card, .sub, h1');
  return d.page;
}
const pick = async (p, name) => { await p.locator('.nm', { hasText: name }).click(); await p.waitForSelector('#dayinfo'); };
async function request(t, p, i, reason, shot) {
  await p.locator(`button[data-date="${t.dates[i]}"]`).click(); await p.locator('#cantbtn').click();
  if (reason) await p.locator('#reason').fill(reason);
  if (shot) await p.screenshot({ path: SHOT + 'request-form.png', fullPage: true });
  await p.locator('#mkswap').click(); await p.waitForSelector('#dayinfo [data-act=copy]');
}

/* ===== 덧붙이는 말, 고른 날, 사유, 배정 바로 바꾸기 ===== */
{
  const t = await setup(); const { L, dates } = t;
  // 배정결과 공유: 기본 글은 보기만, 아래에 덧붙이는 말
  await share(t);
  const base0 = await L.locator('dialog[open] .pre').innerText();
  ok((await L.locator('dialog[open] label[for=shareNote]').innerText()) === '추가로 적을 말 (선택)' && (await L.locator('#shareNote').getAttribute('maxlength')) === '300' && !(await L.locator('#shareKeep').isChecked()) && (await L.locator('#shareNote').inputValue()) === '', 'result share: empty note, unchecked');
  await L.locator('#shareNote').fill('  10분 일찍 와 주세요  '); await L.locator('#shareKeep').check();
  await L.screenshot({ path: SHOT + 'share-note.png' });
  await fk(L, 'sharecopy').click();
  ok(await until(async () => (await clip(L)) === base0 + '\n\n10분 일찍 와 주세요'), 'copied = default + blank line + note', await clip(L));
  await until(() => L.evaluate(() => window.__rota.sync.status === 'saved' || window.__rota.sync.ready));
  await sleep(2500);
  await L.reload(); await L.waitForSelector('nav button'); await until(() => L.evaluate(() => window.__rota.sync.ready)); await nav(L, '배정표');
  await share(t);
  ok((await L.locator('#shareNote').inputValue()) === '10분 일찍 와 주세요' && await L.locator('#shareKeep').isChecked(), 'result note remembered after reload');
  await L.locator('#shareKeep').uncheck(); await fk(L, 'sharecopy').click();
  ok(await until(async () => (await clip(L)).endsWith('\n\n10분 일찍 와 주세요')), 'unchecked still sends the note this time');
  await share(t);
  ok((await L.locator('#shareNote').inputValue()) === '' && !(await L.locator('#shareKeep').isChecked()), 'unchecked clears the saved note');
  await fk(L, 'sharecopy').click();
  ok(await until(async () => (await clip(L)) === base0), 'empty note: default text only', await clip(L));

  // 고른 날 고리 (밝게·어둡게)
  const d1 = dates[1];
  for (const scheme of ['light', 'dark']) {
    const M = await member(t, t.pid(), { colorScheme: scheme }); await pick(M, '민수');
    const style = d => M.locator(`button[data-date="${d}"]`).evaluate(e => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return { shadow: c.boxShadow, bg: c.backgroundColor, border: c.borderTopWidth, w: r.width, h: r.height, x: r.x, y: r.y }; });
    const off = await style(d1);
    for (const [i, kind] of [[1, 'assigned'], [2, 'other']]) {
      await M.locator(`button[data-date="${dates[i]}"]`).click(); await sleep(250);
      const on = await style(dates[i]);
      ok(on.shadow.includes('4px') && on.shadow.split('rgb').length === 3 && on.border === '1px', scheme + ': ring with a gap on the ' + kind + ' date', on);
    }
    const sel = await style(dates[2]), un = await style(d1);
    ok(un.shadow === 'none' && un.w === off.w && un.h === off.h && un.x === off.x && un.y === off.y, scheme + ': unselected has no ring, grid does not move', [off, un]);
    const ring = sel.shadow.match(/rgb\([^)]*\)/g)[1];
    ok(ring !== un.bg, scheme + ': ring colour differs from the assigned fill', [ring, un.bg]);
    await M.locator(`button[data-date="${d1}"]`).click(); await sleep(250);
    await M.screenshot({ path: SHOT + 'selected-' + scheme + '.png', fullPage: true });
  }

  // 대타 요청: 사유는 팀장만
  const s1 = t.sid(1, '민수'), s0 = t.sid(0, '민수');
  const A = await member(t, t.pid()); await pick(A, '민수');
  await A.locator(`button[data-date="${d1}"]`).click(); await A.locator('#cantbtn').click();
  ok((await A.locator('label[for=reason]').innerText()) === '이유 (안 적어도 돼요. 작성시 팀장에게만 보여집니다.)', 'reason label');
  await A.locator('.btn', { hasText: '그만두기' }).click();
  await request(t, A, 1, '비밀 사유예요', true);
  ok(!('reason' in t.doc('swaps', s1)) && t.doc('swapNotes', s1).reason === '비밀 사유예요', 'reason not in the public doc');
  await clean(A, 'member result page with request');
  await A.locator('#dayinfo [data-act=copy]').click();
  const md = `1월 ${+d1.slice(8)}일 [일]`, url = base + 'r/#' + t.pid() + '/s/' + encodeURIComponent(s1);
  const want = `${md} 음향 대타 구해요\n민수님 대신 맡아줄 분 찾아요.\n${url}`;
  ok(await until(async () => (await clip(A)) === want), 'requester copy text', await clip(A));
  const B = await member(t, t.pid() + '/s/' + encodeURIComponent(s1));
  ok(!(await B.locator('body').innerText()).includes('비밀 사유'), 'substitute page hides the reason');
  await clean(B, 'substitute page');
  const denied = await B.evaluate(async ([pid, sid]) => { const F = window.__FB_OVERRIDE; try { await F.getDoc(F.doc({}, 'polls', pid, 'swapNotes', sid)); return 'ok'; } catch (e) { return e.code; } }, [t.pid(), s1]);
  ok(denied === 'permission-denied', 'link holders cannot read the note', denied);
  ok(await until(async () => (await L.locator('#swapcard').innerText()).includes('비밀 사유예요')), 'leader card shows the reason');
  ok((await L.locator('#swapcard h3').innerText()) === '대타 요청', 'card title');
  await L.screenshot({ path: SHOT + 'leader-card.png', fullPage: true });
  await clean(L, 'leader plan with request');
  await fk(L, 'swcopy:' + s1).click();
  ok(await until(async () => (await clip(L)) === want), 'leader copy text', await clip(L));
  await request(t, A, 0);
  ok(!t.doc('swapNotes', s0) && await until(async () => (await L.locator('#swapcard .swrow').count()) === 2), 'no reason → no note');

  // 팀장이 배정을 바로 바꾸기: 취소하면 그대로
  const slot = (i, m) => L.evaluate(([d, r]) => window.__rota.getState().plan[d]?.[r]?.[0]?.m ?? null, [dates[i], t.sound]);
  await openDay(L, d1); await fk(L, `slot:${d1}:${t.sound}:0`).click(); await fk(L, 'cand:' + t.ids['현우']).click();
  await L.waitForSelector('dialog[open] [data-fk=swdrop]');
  ok((await L.locator('#dlgTitle').innerText()) === '대타 확인' && (await L.locator('dialog[open] .dlg-scroll').innerText()).trim() === '민수님 대신 현우님이 맡는 게 맞을까요?' && (await L.locator('dialog[open] .dlg-acts button').allInnerTexts()).join() === '취소,확인', 'direct change dialog');
  await L.screenshot({ path: SHOT + 'direct-change.png' });
  await fk(L, 'swkeep').click(); await closed(L);
  ok(await slot(1) === t.ids['민수'] && t.has(s1).join() === 'true,true,true' && (await L.locator('#swapcard .swrow').count()) === 2, '취소 keeps everything');
  // 요청이 없는 자리(방송)는 묻지 않아요
  await fk(L, `slot:${d1}:${t.video}:0`).click(); await fk(L, 'cand:' + t.ids['현우']).click(); await sleep(200);
  ok((await L.locator('dialog[open]').count()) === 0, 'other slot: no dialog');
  // 확인: 바꾸고 요청을 지워요
  await fk(L, `slot:${d1}:${t.sound}:0`).click(); await fk(L, 'cand:' + t.ids['지영']).click(); await fk(L, 'swdrop').click();
  ok(await until(() => t.has(s1).join() === 'false,false,false') && await slot(1) === t.ids['지영'], '확인 applies and deletes swap, key and note', t.has(s1));
  ok(await until(async () => (await L.locator('#swapcard .swrow').count()) === 1) && !!t.doc('swaps', s0), 'only that request is removed');

  // 비우기, 인원 줄이기, 날짜 빼기, 팀원 삭제: 모두 먼저 물어요
  await openDay(L, dates[0]);
  await fk(L, `slot:${dates[0]}:${t.sound}:0`).click(); await L.locator('dialog[open] button', { hasText: '비우기' }).click();
  ok((await dlgText(L)).includes('민수님의') && (await dlgText(L)).includes('자리를 바꾸는 게 맞을까요?'), 'clearing a slot asks'); await fk(L, 'swkeep').click(); await closed(L);
  await fk(L, 'need:' + dates[0]).click(); await fk(L, 'nd:' + t.sound).click();
  ok((await dlgText(L)).includes('맞을까요?'), 'lowering the head count asks'); await fk(L, 'swkeep').click();
  ok(await until(async () => (await L.locator('#dlgTitle').innerText()) === '인원 조정') && await slot(0) === t.ids['민수'], '취소 returns to 인원 조정'); await esc(L);
  await fk(L, 'rm:' + dates[0]).click(); await L.locator('dialog[open] .btn.fill').click();
  await until(() => fk(L, 'swdrop').count()); await fk(L, 'swkeep').click(); await closed(L);
  ok(await slot(0) === t.ids['민수'] && (await L.evaluate(d => window.__rota.monthDates(window.__rota.getState(), '2027-01').includes(d), dates[0])), 'removing the date: 취소 keeps the date');
  await nav(L, '팀 관리'); if (await L.locator('.tcard').count()) await L.locator('.tcard').first().click();
  await fk(L, 'medit:' + t.ids['민수']).click(); await fk(L, 'mdel').click(); await L.locator('dialog[open] .btn.fill').click();
  await until(() => fk(L, 'swdrop').count());
  ok((await dlgText(L)).includes('맞을까요?'), 'deleting the member asks'); await fk(L, 'swkeep').click(); await closed(L);
  ok((await L.evaluate(id => window.__rota.getState().members.some(m => m.id === id), t.ids['민수'])), 'member kept');

  // 다른 곳에서 바뀐 요청은 끝난 요청으로 보이고 삭제만 있어요
  await L.evaluate(([d, r, m]) => { window.__rota.getState().plan[d][r] = [{ m, lock: true }]; }, [dates[0], t.sound, t.ids['현우']]);
  await nav(L, '배정표');
  const row = L.locator('#swapcard .swrow');
  if ((await row.locator('.swhead').getAttribute('aria-expanded')) === 'false') await row.locator('.swhead').click();
  ok((await row.innerText()).includes('배정이 바뀌어 끝난 요청') && (await row.locator('.swbody button').allInnerTexts()).join() === '삭제', 'stale request: only 삭제', await row.innerText());
  ok((await L.locator('.cal-d.swap').count()) === 0, 'stale request has no calendar mark');
  await fk(L, 'swdel:' + s0).click();
  ok((await dlgText(L)).includes('대타 요청건을 삭제할까요?'), 'stale delete confirms'); await L.locator('dialog[open] .btn.fill').click();
  ok(await until(async () => !t.doc('swaps', s0) && (await L.locator('#swapcard').count()) === 0), 'stale request deleted');

  // 링크를 지우면 메모도 지워져요
  await request(t, await (async () => { const M = await member(t, t.pid()); await pick(M, '지영'); return M; })(), 2, '메모');
  await nav(L, '일정 취합'); await fk(L, 'dellink').click();
  ok((await dlgText(L)).includes('링크를 삭제할까요?') && (await L.locator('#dlgTitle').innerText()) === '링크 삭제', 'link delete wording');
  await L.locator('dialog[open] .btn.fill').click();
  ok(await until(() => ![...t.store.docs.keys()].some(k => k.startsWith('polls/'))), 'link delete removes swapNotes too', [...t.store.docs.keys()]);
  ok(t.store.violations.length === 0 && L.errs.filter(e => !/permission-denied/.test(e)).length === 0, 'no errors', [t.store.violations, L.errs]);
}

/* ===== 답 받는 링크의 덧붙이는 말, 새 팀원 배지, 팀 삭제 ===== */
{
  const t = await setup(); const { L } = t;
  await nav(L, '일정 취합'); await fk(L, 'mklink').click(); await L.waitForSelector('dialog[open] #shareNote');
  const base0 = await L.locator('dialog[open] .pre').innerText();
  await L.locator('#shareNote').fill('꼭 답해 주세요'); await L.locator('#shareKeep').check(); await fk(L, 'sharecopy').click();
  ok(await until(async () => (await clip(L)) === base0 + '\n\n꼭 답해 주세요'), 'answer link share with note', await clip(L));
  ok((await L.evaluate(() => window.__rota.getState().shareNote)).ask === '꼭 답해 주세요', 'saved for the answer link only');
  await L.evaluate(() => navigator.clipboard.writeText('')); await fk(L, 'linkrow').click();
  ok(await until(async () => (await clip(L)).endsWith('\n\n꼭 답해 주세요')), 'direct copy also carries the saved note', await clip(L));
  await nav(L, '배정표'); await share(t);
  ok((await L.locator('#shareNote').inputValue().catch(() => null)) === '', 'result note is separate');
  await esc(L);
  await sleep(2500); await L.reload(); await L.waitForSelector('nav button');
  ok((await L.evaluate(() => window.__rota.getState().shareNote?.ask)) === '꼭 답해 주세요', 'answer note survives reload');

  // 새 팀원 배지
  await nav(L, '팀 관리'); if (await L.locator('.tcard').count()) await L.locator('.tcard').first().click();
  await L.locator('#newMember').fill('하나'); await fk(L, 'addmember').click();
  await bulkAdd(L, '두리, 세나');
  const badged = () => L.locator('.mrow:has(.tag.newm) .mn').allInnerTexts();
  ok((await badged()).length === 7, 'badge for members added in 팀 만들기, one by one and in bulk', await badged());
  await L.evaluate(() => { const s = window.__rota.getState(); s.members.find(m => m.name === '하나').joinedAt = Date.now() - 40 * 864e5; delete s.members.find(m => m.name === '두리').joinedAt; });
  await nav(L, '설정'); await nav(L, '팀 관리'); if (await L.locator('.tcard').count()) await L.locator('.tcard').first().click();
  ok((await badged()).length === 5 && !(await badged()).some(n => n === '하나' || n === '두리'), 'badge ends when the month changes; no backfill', await badged());

  // 팀 삭제 토스트
  await fk(L, 'teamdel').click();
  ok((await dlgText(L)).includes('미디어팀을 삭제할까요?'), 'team delete wording');
  await L.locator('dialog[open] .btn.fill').click();
  ok(await until(async () => (await L.locator('#toast').innerText()) === '팀을 삭제했어요.'), 'team delete toast', await L.locator('#toast').innerText());
}
ok(true, 'done');
await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
