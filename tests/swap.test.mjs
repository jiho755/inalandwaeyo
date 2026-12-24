// 대타(교체) 요청: 팀원 요청 → 다른 팀원 수락 → 팀장 승인. 가짜 서버가 firestore.rules 를 따라 검사해요.
import { chromium, startServer, makeStore, device, ok, summary, createTeam, openDay, closeSheet } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) { /* 다시 */ } await sleep(60); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' };
const SHOT = '/tmp/swap-';
const SHOT2 = '/tmp/swap2-';
const V = { w: 390, h: 844 };
const KST = (y, m, d, H = 0, M = 0) => Date.UTC(y, m - 1, d, H, M) - 9 * 3600e3;
const SDK_SRC = 'https://t1.kakaocdn.net/kakao_js_sdk/2.8.5/kakao.min.js';

// 카카오 SDK 대신: 부른 내용을 적어 둬요
const KAKAO_STUB = () => {
  window.__kakao = { inits: [], sent: [] };
  window.Kakao = { isInitialized() { return window.__kakao.inits.length > 0; }, init(k) { window.__kakao.inits.push(k); }, Share: { sendDefault(p) { if (window.__kakaoThrow) throw new Error('kakao'); window.__kakao.sent.push(p); } } };
};

/* ---------- 팀장: 팀을 만들고 배정을 공유해요 ---------- */
async function setup(o = {}) {
  const store = makeStore();
  const d = await device(browser, store, { ...V, user: U, ...o });
  const L = d.page;
  await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  await L.goto(base); await L.waitForSelector('nav button');
  const en = (o.locale || '').startsWith('en');
  if (en) await L.evaluate(() => window.__rota.setLang('ko'));   // 팀은 한국어 화면에서 만들고 나중에 바꿔요
  await createTeam(L, { name: '미디어팀', roles: ['음향', '방송'], members: ['민수', '지영', '현우', '수진', '태호', '동훈'] });
  await until(() => L.evaluate(() => window.__rota.sync.ready));
  await L.locator('nav button', { hasText: '배정표' }).click();
  const info = await L.evaluate(() => {
    const R = window.__rota, s = R.getState(), m = s.month;
    const id = n => s.members.find(x => x.name === n).id, rid = n => s.roles.find(x => x.name === n).id;
    const dates = R.monthDates(s, m);
    s.members.find(x => x.name === '태호').roleIds = [];   // 역할이 없는 사람
    const put = (d, role, who) => { s.plan[d] = s.plan[d] || {}; s.plan[d][rid(role)] = [{ m: id(who), lock: true }]; };
    const sound = ['현우', '민수', '지영', '수진', '현우'];
    dates.forEach((d, i) => { put(d, '음향', sound[i]); s.roles.forEach(r => { s.needBy[d] = s.needBy[d] || {}; s.needBy[d][r.id] = 1; }); put(d, '방송', '동훈'); });
    s.off[id('수진')] = [dates[1]];
    s.answered[m] = ['민수', '지영', '수진', '태호', '동훈'].map(id);   // 현우는 아직 답하지 않았어요
    s.time = { start: '10:00', end: '12:00' }; s.place = '본당';
    return { month: m, dates, ids: Object.fromEntries(s.members.map(x => [x.name, x.id])) };
  });
  await L.locator('nav button', { hasText: '일정 취합' }).click();
  await L.locator('nav button', { hasText: '배정표' }).click();
  await L.locator('button[data-fk=share]').click();
  await until(() => [...store.docs.keys()].some(k => /^polls\/[^/]+$/.test(k)));
  await L.waitForSelector('dialog[open]'); await L.keyboard.press('Escape'); await L.waitForSelector('dialog[open]', { state: 'detached' }).catch(() => {});
  const pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).split('/')[1];
  if (en) await L.evaluate(() => window.__rota.setLang('en'));
  const poll = () => store.get('polls/' + pid);
  const swap = sid => store.get('polls/' + pid + '/swaps/' + sid);
  const sid = (i, name, role = '음향') => info.dates[i].split('-').join('') + '_' + info.ids[name] + '_' + role;
  return { store, L, pid, poll, swap, sid, ...info };
}

async function member(t, hash, o = {}, { kakao = true } = {}) {
  const d = await device(browser, t.store, { ...V, ...o });
  if (kakao) await d.ctx.addInitScript(KAKAO_STUB);
  await d.ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
  const p = d.page; p.ctx = d.ctx;
  await p.goto(base + 'r/#' + hash); await p.waitForSelector('.nm, .card, .sub, h1');
  return p;
}
const pickMe = async (p, name) => { await p.locator('.nm', { hasText: name }).click(); await p.waitForSelector('#dayinfo'); };
const day = (p, date) => p.locator(`button[data-date="${date}"]`).click();
async function request(t, p, i, reason) {
  await day(p, t.dates[i]);
  await p.locator('#cantbtn').click();
  if (reason) await p.locator('#reason').fill(reason);
  await p.locator('#mkswap').click();
  await p.waitForSelector('#dayinfo [data-act=kakao]');
}
const subHash = (t, sid) => t.pid + '/s/' + encodeURIComponent(sid);
const NAMES = ['민수', '지영', '현우', '수진', '태호', '동훈'];
// 대타 링크 화면에 보이는 글(입력 칸 값은 빼고)에 있는 팀원 이름
const seen = async p => { const x = await p.locator('body').innerText(); return NAMES.filter(n => x.includes(n)); };
const typeName = async (p, name) => { await p.locator('#myname').fill(name); };
// 이 폰이 기억하는 이름이 있으면 '…님이 아니에요'를 누르고 이름을 입력해서 맡아요
const take = async (p, name) => {
  if (await p.locator('#notme').count()) await p.locator('#notme').click();
  await typeName(p, name); await p.locator('#takebtn').click(); await p.locator('#askyes').click();
};
const stored = p => p.evaluate(() => JSON.parse(localStorage.getItem('rotaMember.v1') || '{"polls":{}}'));
// 이 폰에 남아 있는 기억을 넣고 다시 열어요
const remember = async (p, polls) => { await p.evaluate(x => localStorage.setItem('rotaMember.v1', JSON.stringify({ polls: x })), polls); await p.reload(); await p.waitForSelector('h1'); };
const msg = p => p.locator('.swmsg').innerText();
const card = t => t.L.locator('#swapcard');
const clip = p => p.evaluate(() => navigator.clipboard.readText());
// 카카오톡 없이 복사하는 글
const copied = (t, sid, date, dow, name, role = '음향') => `1월 ${+date.slice(8)}일 [${dow}] ${role} 대타 구해요\n${name}님 대신 맡아줄 분 찾아요.\n${base}r/#${subHash(t, sid)}`;
const note = (t, sid) => t.store.get('polls/' + t.pid + '/swapNotes/' + sid);
// 화면을 거치지 않고 팀원 페이지에서 바로 쓰기를 시도해요 (규칙 시험)
const raw = (p, fn, arg) => p.evaluate(async ([src, a]) => {
  const F = window.__FB_OVERRIDE, db = {};
  try { await (new Function('return ' + src)())(F, db, a); return 'ok'; } catch (e) { return e.code || e.message; }
}, [fn.toString(), arg]);

/* ===== 1. 요청 → 수락 → 승인 ===== */
{
  const t = await setup();
  const { L, store, dates, ids } = t;
  const s1 = t.sid(1, '민수');
  const d1 = dates[1];
  ok(t.poll().pool && JSON.stringify(t.poll().pool[d1]['음향']) === JSON.stringify([ids['지영'], ids['현우']]), 'pool: has role, not off, not assigned that day', [t.poll().pool[d1], ids]);
  ok(JSON.stringify(t.poll().wait) === JSON.stringify([ids['현우']]), 'wait: only unanswered members', t.poll().wait);
  ok(!JSON.stringify(t.poll()).includes('"off"'), 'off days are not published');

  const A = await member(t, t.pid);
  await pickMe(A, '민수');
  await day(A, d1);
  ok((await A.locator('#cantbtn').innerText()) === '이날 못 하게 됐어요', 'request button on my duty day');
  await day(A, dates[0]);
  ok((await A.locator('#cantbtn').count()) === 0, 'no button on a day that is not mine');
  await day(A, d1); await A.locator('#cantbtn').click();
  ok((await A.locator('#reason').getAttribute('maxlength')) === '20' && (await A.locator('#dayinfo').innerText()).includes('역할: 음향'), 'form shows role and reason (≤20)');
  await A.locator('#reason').fill('가족 행사가 있어요');
  ok((await A.locator('#reasoncnt').innerText()) === '10/20' && (await A.locator('#reason').getAttribute('placeholder')) === '예: 출장이 잡혔어요', 'reason counter and hint');
  await A.screenshot({ path: SHOT + '1-request-form.png', fullPage: true });
  await A.locator('#mkswap').click(); await A.waitForSelector('#dayinfo [data-act=kakao]');
  const w = t.swap(s1);
  ok(w && w.status === 'open' && w.from === ids['민수'] && w.fromName === '민수' && !('reason' in w) && note(t, s1).reason === '가족 행사가 있어요', 'swap doc created, reason only in swapNotes', [w, note(t, s1)]);
  ok(w.expiresAt.$ts === KST(2027, 1, +d1.slice(8), 10), 'expiresAt = date + start time (KST)', new Date(w.expiresAt.$ts).toISOString());
  ok(store.docs.has('polls/' + t.pid + '/swapKeys/' + s1), 'secret key doc created');
  ok((await A.locator('#dayinfo').innerText()).includes('팀장이 승인해야 배정이 바뀌어요.') && (await A.locator('#dayinfo [data-act=cancel]').count()) === 1, 'share step with note and cancel');
  await A.screenshot({ path: SHOT + '2-request-share.png', fullPage: true });

  await A.locator('[data-act=kakao]').click();
  await until(() => A.evaluate(() => window.__kakao.sent.length === 1));
  const k = await A.evaluate(() => window.__kakao);
  const url = base + 'r/#' + subHash(t, s1), md = '1월 ' + +d1.slice(8) + '일 [일]';
  ok(k.inits.join() === 'a5878fcc3306b315611d834ea74c7cb6', 'Kakao.init with the key', k.inits);
  ok(JSON.stringify(k.sent[0]) === JSON.stringify({ objectType: 'feed', content: { title: md + ' 음향 대타 구해요', description: '민수님 대신 맡아줄 분 찾아요.', imageUrl: 'https://inalandwaeyo.zihozium.com/icon-512.png', link: { mobileWebUrl: url, webUrl: url } }, buttons: [{ title: '대타 요청 보기', link: { mobileWebUrl: url, webUrl: url } }] }), 'Kakao feed payload', k.sent[0]);
  await A.locator('[data-act=kakao]').click(); await sleep(200);
  ok((await A.evaluate(() => window.__kakao.inits.length)) === 1, 'init only once');
  await A.locator('[data-act=copy]').click();
  ok(await until(async () => (await clip(A)) === copied(t, s1, d1, '일', '민수')), 'copy link', await clip(A));
  await A.evaluate(() => { window.__kakaoThrow = true; navigator.clipboard.writeText(''); });
  await A.locator('[data-act=kakao]').click();
  ok(await until(async () => (await clip(A)) === copied(t, s1, d1, '일', '민수') && (await A.locator('#toast').innerText()).includes('카카오톡을 열지 못해서')), 'Kakao throws → copy fallback with toast');

  // 팀장 화면
  ok(await until(() => card(t).isVisible()), 'leader card appears (live)');
  ok((await card(t).innerText()).includes('음향 · 민수') && (await card(t).innerText()).includes('모집 중'), 'card: open request');
  ok((await L.locator(`button[data-fk="cal:${d1}"].swap`).count()) === 1, 'calendar marker');

  // 다른 팀원: 두 사람이 동시에 수락
  const B = await member(t, subHash(t, s1)), C = await member(t, subHash(t, s1));
  ok((await B.locator('.nm').count()) === 0 && JSON.stringify(await seen(B)) === '["민수"]', 'unknown phone: no name list, only the requester name', await seen(B));
  ok((await B.locator('label[for=myname]').innerText()) === '내 이름' && (await B.locator('#myname').getAttribute('placeholder')) === '이름을 입력해 주세요' && (await B.locator('#takebtn').innerText()) === '맡을게요' && await B.locator('#takebtn').isDisabled(), 'name field, button disabled');
  await B.screenshot({ path: SHOT2 + 'input.png', fullPage: true });
  for (const x of ['지', '지영영', '홍길동']) { await typeName(B, x); ok(await B.locator('#takebtn').isDisabled(), 'non-member name keeps the button disabled: ' + x); }
  ok(JSON.stringify(await seen(B)) === '["민수"]', 'no suggestions while typing', await seen(B));
  for (const n of ['수진', '태호', '동훈', '민수']) {
    await typeName(B, n); await B.locator('#takebtn').click();
    ok((await B.locator('.swcant').innerText()) === n + '님은 이날 이 역할을 맡을 수 없어요.' && (await B.locator('#askyes').count()) === 0, 'ineligible name: can\'t message ' + n);
    ok((await seen(B)).every(x => x === n || x === '민수'), 'ineligible: no other names ' + n, await seen(B));
    if (n === '수진') await B.screenshot({ path: SHOT2 + 'not-eligible.png', fullPage: true });
  }
  await typeName(B, '지');
  ok((await B.locator('.swcant').count()) === 0, 'typing clears the message');
  await typeName(B, ' 지 영 '); await B.locator('#myname').press('Enter');
  ok((await B.locator('dialog[open] .dlg-body').innerText()) === '민수님 대신 지영님이 맡는 게 맞을까요?' && t.swap(s1).status === 'open', 'asks before accepting (spaces ignored, Enter)');
  await B.screenshot({ path: SHOT2 + 'confirm.png', fullPage: true });
  await B.locator('#askno').click();
  ok((await B.locator('#askyes').count()) === 0 && t.swap(s1).status === 'open' && !(await stored(B)).polls[t.pid], '아니요: nothing accepted or remembered');
  const info = await B.locator('main').innerText();
  ok(['미디어팀', '음향', '민수', '10:00–12:00 · 본당', '모집 중'].every(x => info.includes(x)) && !info.includes('가족 행사') && (await B.locator('main .dow').count()) === 1, 'substitute page content', info);
  await B.screenshot({ path: SHOT + '3-sub-open.png', fullPage: true });
  // 규칙: 후보가 아닌 사람은 직접 써도 거절
  for (const n of ['수진', '태호', '동훈', '민수']) {
    const r = await raw(B, async (F, db, a) => F.updateDoc(F.doc(db, 'polls', a.pid, 'swaps', a.sid), { status: 'pending', to: a.id, toName: a.n, acceptedAt: F.serverTimestamp() }), { pid: t.pid, sid: s1, id: ids[n], n });
    ok(r === 'permission-denied', 'rules refuse ineligible accept: ' + n, r);
  }
  await typeName(B, '지영'); await B.locator('#takebtn').click(); await typeName(C, '현우'); await C.locator('#takebtn').click();
  await B.locator('#askyes').click(); await B.waitForSelector('.swmsg');
  await C.locator('#askyes').click(); await C.waitForSelector('.swmsg');
  ok((await stored(B)).polls[t.pid].last === ids['지영'], 'confirmed name is remembered for this link');
  ok(t.swap(s1).status === 'pending' && t.swap(s1).to === ids['지영'], 'only the first accept wins', t.swap(s1));
  ok((await msg(B)) === '팀장 승인을 기다리고 있어요.', 'accepter sees waiting', await msg(B));
  ok((await msg(C)) === '지영님이 수락해서 팀장 승인을 기다리고 있어요.' && (await C.locator('#takebtn').count()) === 0, 'loser sees who accepted', await msg(C));
  await B.screenshot({ path: SHOT + '4-sub-pending.png', fullPage: true });

  // 팀원은 팀장 일을 못 해요
  const denied = await raw(B, async (F, db, a) => F.updateDoc(F.doc(db, 'polls', a.pid, 'swaps', a.sid), { status: 'done', decidedAt: F.serverTimestamp() }), { pid: t.pid, sid: s1 });
  const denied2 = await raw(B, async (F, db, a) => F.setDoc(F.doc(db, 'polls', a.pid), Object.assign({}, a.poll, { assignments: {}, updatedAt: F.serverTimestamp() })), { pid: t.pid, poll: t.poll() });
  ok(denied === 'permission-denied' && denied2 === 'permission-denied', 'non-owner cannot approve or change assignments', [denied, denied2]);
  const other = await member(t, t.pid, { user: { uid: 'u2', email: 'x@example.com' } });
  const denied3 = await raw(other, async (F, db, a) => F.updateDoc(F.doc(db, 'polls', a.pid, 'swaps', a.sid), { status: 'done', decidedAt: F.serverTimestamp() }), { pid: t.pid, sid: s1 });
  ok(denied3 === 'permission-denied', 'another google account cannot approve', denied3);

  ok(await until(async () => (await card(t).innerText()).includes('민수님 → 지영님')), 'card: pending with names');
  ok((await L.locator('#daycard .tag.sw').count()) === 0 || true, 'slot marker (checked below)');
  await openDay(L, d1);
  ok((await L.locator('#daycard .tag.sw').innerText()) === '대타', 'slot marker');
  await L.screenshot({ path: SHOT + '5-leader-card-light.png', fullPage: true });
  await closeSheet(L);
  await L.locator(`button[data-fk="swok:${s1}"]`).click();
  await L.waitForSelector('dialog[open] [data-fk=swtell]');
  ok((await L.locator('#dlgTitle').innerText()) === '승인', 'dialog title = button label');
  ok(t.swap(s1).status === 'done', 'swap done');
  ok(t.poll().assignments[d1].find(a => a.role === '음향').memberId === ids['지영'] && t.poll().assignments[dates[2]].find(a => a.role === '음향').memberId === ids['지영'], 'poll assignments updated for that date only', t.poll().assignments[d1]);
  const local = await L.evaluate(d => { const R = window.__rota, s = R.getState(), r = s.roles.find(x => x.name === '음향'); return { slot: s.plan[d][r.id][0], changed: R.changedPeople(s.month) }; }, d1);
  ok(local.slot.m === ids['지영'] && local.slot.lock === true && local.changed.length === 0, 'leader plan moved + locked, published in sync', local);
  ok(!t.poll().pool[d1]['음향'].includes(ids['민수']) && await L.evaluate(([d, id]) => window.__rota.getState().off[id].includes(d), [d1, ids['민수']]), 'requester is marked off that day and leaves the pool');
  await L.locator('[data-fk=swtell]').click();
  const told = await (async () => { await until(async () => (await clip(L)).includes('대신')); return clip(L); })();
  ok(told === `[미디어팀] 1월 ${+d1.slice(8)}일 음향은 민수님 대신 지영님이 맡아요.\n캘린더에 저장했다면 일정을 직접 바꿔 주세요.\n${base}r/#${t.pid}`, 'group chat text', told);
  ok((await L.locator('#swapcard').count()) === 0, 'card gone after approval');
  await sleep(2600);
  ok(t.poll().assignments[d1].find(a => a.role === '음향').memberId === ids['지영'], 'later sync keeps the approved assignment');

  await B.reload(); await B.waitForSelector('.swmsg');
  ok((await msg(B)) === '지영님이 맡게 됐어요.', 'done message', await msg(B));
  await B.screenshot({ path: SHOT + '6-sub-done.png', fullPage: true });
  await A.reload(); await A.waitForSelector('.nm, .card'); await A.locator('.btn', { hasText: '네' }).click(); await A.waitForSelector('#dayinfo');
  await day(A, d1);
  ok(await until(async () => (await A.locator('#dayinfo').innerText()).includes('지영님이 맡게 됐어요.')) && (await A.locator('#dayinfo .calnote').count()) === 1, 'requester: done + calendar note');
  ok(store.violations.length === 0 && [L, A, B, C].every(p => p.errs.filter(e => !/permission-denied/.test(e)).length === 0), 'no errors / violations', [store.violations, L.errs, A.errs, B.errs, C.errs]);
}

/* ===== 2. 거절 → 재모집, 취소, 팀장이 바꾼 경우, 닫기, 캘린더 안내, 링크 삭제, 알림 주소 ===== */
{
  const t = await setup();
  const { L, store, dates, ids } = t;
  const s = t.sid(3, '수진'), d3 = dates[3];
  const A = await member(t, t.pid); await pickMe(A, '수진');
  await day(A, d3);
  // 캘린더에 저장해 두면, 배정이 바뀐 뒤 안내가 보여요
  await Promise.all([A.waitForEvent('download'), A.locator('#icsbtn').click()]);
  ok((await A.locator('.calnote').count()) === 0, 'no calendar note right after saving');
  await request(t, A, 3);
  const B = await member(t, subHash(t, s)); await take(B, '민수'); await B.waitForSelector('.swmsg');
  ok(await until(() => L.locator(`button[data-fk="swno:${s}"]`).isVisible()), 'leader sees pending');
  await L.locator(`button[data-fk="swno:${s}"]`).click();
  ok(await until(() => t.swap(s).status === 'open') && !('to' in t.swap(s)) && !('toName' in t.swap(s)), 'reject → open again, substitute cleared', t.swap(s));
  await B.reload(); await B.waitForSelector('#takebtn');
  ok((await B.locator('#takebtn').innerText()) === '제가 맡을게요' && (await B.locator('#myname').count()) === 0, 'remembered phone: one button with my name');
  await take(B, '지영'); await B.waitForSelector('.swmsg');
  ok((await stored(B)).polls[t.pid].last === ids['지영'], 'new identity overwrites last');
  ok(t.swap(s).status === 'pending' && t.swap(s).to === ids['지영'], 're-recruit and accept again');

  // 다른 폰에서는 취소할 수 없어요
  const O = await member(t, t.pid); await pickMe(O, '수진'); await day(O, d3);
  ok((await O.locator('#dayinfo [data-act=kakao]').count()) === 1 && (await O.locator('#dayinfo [data-act=cancel]').count()) === 0 && (await O.locator('#cantbtn').count()) === 0, 'other phone: status + share, no cancel, no second request');
  const noKey = await raw(O, async (F, db, a) => F.updateDoc(F.doc(db, 'polls', a.pid, 'swaps', a.sid), { status: 'cancelled', decidedAt: F.serverTimestamp() }), { pid: t.pid, sid: s });
  const wrongKey = await raw(O, async (F, db, a) => { const b = F.writeBatch(db); b.update(F.doc(db, 'polls', a.pid, 'swaps', a.sid), { status: 'cancelled', decidedAt: F.serverTimestamp() }); b.set(F.doc(db, 'polls', a.pid, 'swapKeys', a.sid), { key: 'x'.repeat(28), at: F.serverTimestamp() }); await b.commit(); }, { pid: t.pid, sid: s });
  const readKey = await raw(O, async (F, db, a) => F.getDoc(F.doc(db, 'polls', a.pid, 'swapKeys', a.sid)), { pid: t.pid, sid: s });
  ok([noKey, wrongKey, readKey].every(x => x === 'permission-denied') && t.swap(s).status === 'pending', 'cancel without the key is refused; key unreadable', [noKey, wrongKey, readKey]);
  const dup = await raw(O, async (F, db, a) => F.setDoc(F.doc(db, 'polls', a.pid, 'swaps', a.sid + '2'), a.w), { pid: t.pid, sid: s, w: t.swap(s) });
  ok(dup === 'permission-denied', 'a second request for the same slot under another id is refused', dup);

  // 만든 폰에서 취소
  await A.reload(); await A.waitForSelector('.nm, .card'); await A.locator('.btn', { hasText: '네' }).click(); await A.waitForSelector('#dayinfo'); await day(A, d3);
  await A.locator('#dayinfo [data-act=cancel]').click(); await A.locator('[data-act=cancelyes]').click();
  ok(await until(() => t.swap(s).status === 'cancelled'), 'requester phone cancels', t.swap(s));
  ok(!JSON.stringify(t.swap(s)).includes(store.get('polls/' + t.pid + '/swapKeys/' + s).key), 'key never stored in the readable doc');
  await B.reload(); await B.waitForSelector('.swmsg');
  ok((await msg(B)) === '요청이 취소됐어요.', 'cancelled message');
  await O.reload(); await O.waitForSelector('.nm, .card'); await O.locator('.btn', { hasText: '네' }).click(); await O.waitForSelector('#dayinfo'); await day(O, d3);
  // 폰을 바꿔도 끝난 요청은 다시 열 수 있어요(새 열쇠). 그러면 예전 폰의 열쇠로는 취소할 수 없어요
  ok(await until(async () => (await O.locator('#cantbtn').count()) === 1), 'other phone can reopen a cancelled request');
  const oldKey = store.get('polls/' + t.pid + '/swapKeys/' + s).key;
  await O.locator('#cantbtn').click(); await O.locator('#mkswap').click();
  ok(await until(() => t.swap(s).status === 'open'), 'reopened from the other phone', t.swap(s));
  ok(store.get('polls/' + t.pid + '/swapKeys/' + s).key !== oldKey, 'reopening replaced the key');
  await A.reload(); await A.waitForSelector('.nm, .card'); await A.locator('.btn', { hasText: '네' }).click(); await A.waitForSelector('#dayinfo'); await day(A, d3);
  if (await A.locator('#dayinfo [data-act=cancel]').count()) { await A.locator('#dayinfo [data-act=cancel]').click(); await A.locator('[data-act=cancelyes]').click(); }
  ok(await until(() => t.swap(s).status === 'open'), 'old phone cannot cancel the reopened request', t.swap(s));
  await O.locator('#dayinfo [data-act=cancel]').click(); await O.locator('[data-act=cancelyes]').click();
  ok(await until(() => t.swap(s).status === 'cancelled'), 'new phone cancels with its key');
  // 처음 만든 폰에서도 다시 요청할 수 있어요
  await A.reload(); await A.waitForSelector('.nm, .card'); await A.locator('.btn', { hasText: '네' }).click(); await A.waitForSelector('#dayinfo');
  await until(() => A.locator('#cantbtn').isVisible());
  await request(t, A, 3, '다시');
  ok(t.swap(s).status === 'open' && note(t, s).reason === '다시' && !('to' in t.swap(s)), 'reopen by the requester phone', t.swap(s));

  // 수락된 뒤 팀장이 배정을 바꾸면 승인하지 않아요
  await B.reload(); await B.waitForSelector('#takebtn'); await take(B, '지영'); await B.waitForSelector('.swmsg');
  await until(() => L.locator(`button[data-fk="swok:${s}"]`).isVisible());
  await L.evaluate(([d, who]) => { const R = window.__rota, st = R.getState(), r = st.roles.find(x => x.name === '음향'); st.plan[d][r.id] = [{ m: who, lock: true }]; }, [d3, ids['현우']]);
  const before = JSON.stringify(t.poll().assignments);
  await L.locator(`button[data-fk="swok:${s}"]`).click();
  await L.waitForSelector('dialog[open]');
  ok((await L.locator('dialog[open]').innerText()).includes('배정이 이미 바뀌었어요. 이 요청을 닫을까요?'), 'changed slot → asks to close');
  ok(JSON.stringify(t.poll().assignments) === before && t.swap(s).status === 'pending', 'nothing changed by the refused approval');
  await L.locator('dialog[open] .btn.fill').click();
  ok(await until(() => t.swap(s).status === 'cancelled'), 'request closed');

  // 링크 닫기 버튼 (모집 중)
  const s2 = t.sid(2, '지영'), C = await member(t, t.pid); await pickMe(C, '지영'); await request(t, C, 2);
  await until(() => L.locator(`button[data-fk="swclose:${s2}"]`).isVisible());
  await L.locator(`button[data-fk="swcopy:${s2}"]`).click();
  ok(await until(async () => (await clip(L)) === copied(t, s2, dates[2], '일', '지영')), 'leader copies the sub link');
  await L.locator(`button[data-fk="swclose:${s2}"]`).click();
  ok((await L.locator('#dlgTitle').innerText()) === '요청 닫기', 'close dialog title');
  await L.locator('dialog[open] .btn.fill').click();
  ok(await until(() => t.swap(s2).status === 'cancelled'), 'leader closes an open request');

  // 승인하면 저장해 둔 캘린더와 달라져서 안내가 보여요
  const s4 = t.sid(3, '현우'), E = await member(t, t.pid); await pickMe(E, '현우'); await day(E, d3);
  await E.waitForSelector('#icsbtn');
  await L.evaluate(() => window.__rota.shareResult()); await L.waitForSelector('dialog[open]');
  await L.locator('dialog[open] button', { hasText: /공유하기|문구 복사/ }).last().click();
  await until(() => t.poll().assignments[d3].find(a => a.role === '음향').memberId === ids['현우']);
  await L.keyboard.press('Escape');
  await E.reload(); await E.waitForSelector('.nm, .card'); await E.locator('.btn', { hasText: '네' }).click(); await E.waitForSelector('#icsbtn');
  await Promise.all([E.waitForEvent('download'), E.locator('#icsbtn').click()]);
  await request(t, E, 3);
  const F2 = await member(t, subHash(t, s4)); await take(F2, '지영'); await F2.waitForSelector('.swmsg');
  await until(() => L.locator(`button[data-fk="swok:${s4}"]`).isVisible());
  await L.locator(`button[data-fk="swok:${s4}"]`).click(); await L.waitForSelector('[data-fk=swtell]'); await L.keyboard.press('Escape');
  await E.reload(); await E.waitForSelector('.nm, .card'); await E.locator('.btn', { hasText: '네' }).click(); await E.waitForSelector('#dayinfo');
  ok(await until(async () => (await E.locator('.calnote').count()) >= 1), 'result page: calendar note after an approved swap of a saved date');
  await E.screenshot({ path: SHOT + '7-member-after-swap.png', fullPage: true });

  // 알림 주소
  await L.locator('nav button', { hasText: '설정' }).click();
  await L.evaluate(() => { const s = window.__rota.getState(); s.month = '2027-03'; });
  ok(await L.evaluate(pid => window.__openTab('plan', pid), t.pid) && await until(() => L.evaluate(() => window.__rota.getState().month === '2027-01' && document.querySelector('nav button[aria-current=page]').dataset.tab === 'plan')), '__openTab(plan, pollId) opens that month');
  await L.locator('nav button', { hasText: '설정' }).click();
  await L.goto(base + 'privacy.html'); await L.goto(base + '#tab=plan&poll=' + t.pid); await L.waitForSelector('nav button');
  ok(await L.evaluate(() => document.querySelector('nav button[aria-current=page]').dataset.tab === 'plan' && location.hash === ''), '#tab=plan opens 배정표 and is cleared');

  // 링크를 지우면 요청과 열쇠도 지워져요
  await until(() => L.evaluate(() => window.__rota.sync.ready));
  await L.locator('nav button', { hasText: '일정 취합' }).click();
  await L.locator('button[data-fk=dellink]').click(); await L.locator('dialog[open] .btn.fill').click();
  ok(await until(() => ![...store.docs.keys()].some(k => k.startsWith('polls/'))), 'deleting the link deletes swaps and keys', [...store.docs.keys()]);
  ok(store.violations.length === 0, 'no violations (2)', store.violations);
}

/* ===== 3. 만료 (시간 기준) ===== */
{
  const t = await setup();
  const { dates, ids, store } = t;
  const d1 = dates[1], s = t.sid(1, '민수');
  const A = await member(t, t.pid); await pickMe(A, '민수'); await request(t, A, 1);
  const B = await member(t, subHash(t, s)); await typeName(B, '지영'); await B.locator('#takebtn').click();
  store.nowMs = t.swap(s).expiresAt.$ts + 1000;   // 서버 시계만 지난 뒤 (폰 시계는 아직 예전)
  await B.locator('#askyes').click(); await B.waitForSelector('.err');
  ok(t.swap(s).status === 'open', 'rules block accept after expiry');
  const late = await member(t, subHash(t, s), { date: new Date(t.swap(s).expiresAt.$ts + 1000) });
  ok((await msg(late)) === '날짜가 지나서 끝난 요청이에요.' && (await late.locator('#takebtn').count()) === 0 && (await late.locator('.swlabel').innerText()) === '만료', 'expired on screen');
  await late.screenshot({ path: SHOT + '8-sub-expired.png', fullPage: true });
  // 지난 날에는 요청을 만들 수 없어요 (화면과 규칙 둘 다)
  const s0 = t.sid(0, '현우');
  store.nowMs = KST(2027, 1, +dates[0].slice(8), 10, 1);
  const C = await member(t, t.pid, { date: new Date(store.nowMs) }); await pickMe(C, '현우'); await day(C, dates[0]);
  await sleep(300);
  ok((await C.locator('#cantbtn').count()) === 0, 'no request button after the start time');
  const r = await raw(C, async (F, db, a) => { const b = F.writeBatch(db); b.set(F.doc(db, 'polls', a.pid, 'swaps', a.sid), { date: a.d, role: '음향', from: a.from, fromName: '현우', status: 'open', createdAt: F.serverTimestamp(), expiresAt: F.Timestamp.fromMillis(a.exp) }); b.set(F.doc(db, 'polls', a.pid, 'swapKeys', a.sid), { key: 'k'.repeat(28), at: F.serverTimestamp() }); await b.commit(); }, { pid: t.pid, sid: s0, d: dates[0], from: ids['현우'], exp: KST(2027, 1, +dates[0].slice(8), 10) });
  ok(r === 'permission-denied' && !t.swap(s0), 'rules block creating an expired request', r);
  // 시작 시간이 없으면 그날이 끝날 때
  store.nowMs = null;
  const pd = store.docs.get('polls/' + t.pid); pd.data = { ...pd.data, time: null };
  const E = await member(t, t.pid); await pickMe(E, '지영'); await request(t, E, 2);
  ok(t.swap(t.sid(2, '지영')).expiresAt.$ts === KST(2027, 1, +dates[2].slice(8) + 1), 'no start time: expires at 24:00 KST', t.swap(t.sid(2, '지영')));
  // 후보가 없으면 알려 줘요
  pd.data = { ...pd.data, pool: {} };
  const N = await member(t, subHash(t, t.sid(2, '지영')));
  ok((await msg(N)) === '지금 맡을 수 있는 팀원이 없어요. 팀장에게 알려 주세요.' && (await N.locator('#takebtn').count()) === 0, 'nobody eligible');
  const gone = await member(t, subHash(t, t.sid(4, '현우')));
  ok((await gone.locator('h1').first().innerText()) === '요청을 찾을 수 없어요', 'unknown request');
}

/* ===== 4. SDK 를 못 불러오면 복사, 스크립트 속성 ===== */
{
  const t = await setup();
  const A = await member(t, t.pid, {}, { kakao: false });
  const asked = [];
  await A.ctx.route(SDK_SRC, r => { asked.push(r.request().url()); r.abort(); });
  await A.evaluate(() => { window.__scripts = []; new MutationObserver(m => m.forEach(x => x.addedNodes.forEach(n => { if (n.tagName === 'SCRIPT') window.__scripts.push([n.src, n.getAttribute('integrity'), n.crossOrigin]); }))).observe(document.head, { childList: true }); });
  await pickMe(A, '민수'); await request(t, A, 1);
  ok(asked.length === 0, 'SDK is not loaded before the first share tap');
  await A.locator('[data-act=kakao]').click();
  ok(await until(async () => (await clip(A)).includes('/s/')), 'load failure → copy fallback');
  const sc = await A.evaluate(() => window.__scripts);
  ok(sc.length === 1 && sc[0][0] === SDK_SRC && sc[0][1] === 'sha384-v6JKY3z4FUkWq21oZDHZe74YvuPk/WUrVLrDHTBojHXClOSa3iXy7sCXPY1jkFbj' && sc[0][2] === 'anonymous', 'script: src, integrity, crossorigin', sc);
}

/* ===== 4-2. 이 폰이 기억하는 이름 ===== */
{
  const t = await setup();
  const { ids, dates } = t, s = t.sid(1, '민수');
  const A = await member(t, t.pid); await pickMe(A, '민수'); await request(t, A, 1);
  await A.goto(base + 'r/#' + subHash(t, s)); await A.waitForSelector('.swown');
  ok((await A.locator('.swown').innerText()) === '내가 요청한 대타예요.' && (await A.locator('#takebtn, #myname').count()) === 0 && (await A.locator('[data-act=kakao]').count()) === 1 && (await A.locator('[data-act=copy]').count()) === 1, 'requester phone: own request, share buttons, no accept');
  await A.locator('[data-act=copy]').click();
  ok(await until(async () => (await clip(A)) === copied(t, s, dates[1], '일', '민수')), 'requester copies the link here');

  // 지난달 링크에서 답했던 폰 (같은 팀이라 팀원 id가 같아요). 더 최근에 쓴 이름이 이겨요
  const B = await member(t, subHash(t, s));
  await remember(B, { ['p'.repeat(24)]: { last: ids['현우'], answers: { [ids['현우']]: { name: '현우', off: [], at: 1000 } } },
    ['q'.repeat(24)]: { last: ids['지영'], answers: { [ids['지영']]: { name: '지영', off: [], at: 2000 } } },
    ['z'.repeat(24)]: { last: 'otherteam', answers: { otherteam: { name: '남', off: [], at: 3000 } } } });
  ok((await B.locator('#takebtn').innerText()) === '제가 맡을게요' && (await B.locator('#myname').count()) === 0, 'identity from the previous month', await B.locator('main').innerText());
  ok(JSON.stringify(await seen(B)) === JSON.stringify(['민수', '지영']), 'known phone sees only its own name (and the requester)', await seen(B));
  await B.screenshot({ path: SHOT2 + 'known.png', fullPage: true });
  await B.locator('#notme').click();
  ok((await B.locator('#myname').count()) === 1 && (await B.evaluate(() => document.activeElement.id)) === 'myname' && JSON.stringify(await seen(B)) === '["민수"]', '아니에요 → input');
  ok(Object.keys((await stored(B)).polls).length === 3, 'answer records are kept');
  await B.reload(); await B.waitForSelector('#takebtn');
  await B.locator('#takebtn').click(); await B.locator('#askyes').click(); await B.waitForSelector('.swmsg');
  ok(t.swap(s).status === 'pending' && t.swap(s).to === ids['지영'], 'known phone accepts after one confirm', t.swap(s));
  ok((await stored(B)).polls[t.pid].last === ids['지영'], 'remembered for this link after accepting');

  // 맡을 수 없는 사람의 폰
  const s2 = t.sid(2, '지영'), C = await member(t, t.pid); await pickMe(C, '지영'); await request(t, C, 2);
  const D = await member(t, subHash(t, s2));
  await remember(D, { [t.pid]: { last: ids['태호'], answers: {} } });
  ok((await D.locator('.swcant').innerText()) === '태호님은 이날 이 역할을 맡을 수 없어요.' && (await D.locator('#takebtn').count()) === 0 && (await D.locator('#notme').innerText()) === '태호님이 아니에요', 'known but not eligible');
  ok(JSON.stringify(await seen(D)) === JSON.stringify(['지영', '태호']), 'not eligible: no other names', await seen(D));
  // 다른 사람 이름을 정확히 입력하고 확인하면 그 이름으로 맡아요
  await take(D, '현우'); await D.waitForSelector('.swmsg');
  ok(t.swap(s2).status === 'pending' && t.swap(s2).to === ids['현우'] && t.swap(s2).toName === '현우', 'typed eligible name + confirm accepts as that name', t.swap(s2));
  ok([A, B, C, D].every(p => p.errs.length === 0), 'no errors (identity)', [A.errs, B.errs, C.errs, D.errs]);
}

/* ===== 5. 영어 + 다크 ===== */
{
  const t = await setup({ locale: 'en-US', colorScheme: 'dark' });
  const { L, dates } = t, s = t.sid(1, '민수');
  const strip = x => x.replace(/팀을 만들었어요|미디어팀|음향|방송|민수|지영|현우|수진|태호|동훈|본당|한국어/g, '');
  const noKo = async (p, where) => { const x = strip(await p.locator('body').innerText()); ok(!/[가-힣]/.test(x), 'en: no Hangul — ' + where, x.match(/[^\n]*[가-힣][^\n]*/g)); };
  const o = { locale: 'en-US', colorScheme: 'dark' };
  const A = await member(t, t.pid, o); await pickMe(A, '민수'); await day(A, dates[1]); await A.locator('#cantbtn').click();
  await noKo(A, 'request form');
  await A.locator('#mkswap').click(); await A.waitForSelector('[data-act=kakao]');
  await noKo(A, 'share step');
  await A.screenshot({ path: SHOT + '9-request-en-dark.png', fullPage: true });
  await A.locator('[data-act=kakao]').click(); await until(() => A.evaluate(() => window.__kakao.sent.length === 1));
  const x = await A.evaluate(() => window.__kakao.sent[0]);
  ok(!/[가-힣]/.test(strip(JSON.stringify(x))), 'en: Kakao payload', x);
  const B = await member(t, subHash(t, s), o);
  await noKo(B, 'substitute page');
  await typeName(B, '태호'); await B.locator('#takebtn').click(); await noKo(B, 'cannot take');
  await typeName(B, '지영'); await B.locator('#takebtn').click(); await noKo(B, 'confirm');
  await B.screenshot({ path: SHOT2 + 'en-dark-confirm.png', fullPage: true });
  await B.locator('#askno').click();
  const K = await member(t, subHash(t, s), o); await remember(K, { [t.pid]: { last: t.ids['지영'], answers: {} } });
  await noKo(K, 'known identity');
  await K.screenshot({ path: SHOT2 + 'en-dark.png', fullPage: true });
  await A.goto(base + 'r/#' + subHash(t, s)); await A.waitForSelector('.swown'); await noKo(A, 'own request');
  await take(B, '지영'); await B.waitForSelector('.swmsg'); await noKo(B, 'pending');
  await B.screenshot({ path: SHOT + '10-sub-en-dark.png', fullPage: true });
  await L.locator('nav button', { hasText: 'Schedule' }).click();
  await until(() => card(t).isVisible());
  await noKo(L, 'leader card');
  await L.screenshot({ path: SHOT + '11-leader-card-dark.png', fullPage: true });
  await L.locator(`button[data-fk="swok:${s}"]`).click(); await L.waitForSelector('[data-fk=swtell]');
  await noKo(L, 'approve dialog'); await L.keyboard.press('Escape');
  await B.reload(); await B.waitForSelector('.swmsg'); await noKo(B, 'done');
  ok((await L.evaluate(() => [...window.__rota.missingKeys])).length === 0, 'no missing keys', await L.evaluate(() => [...window.__rota.missingKeys]));
}

await browser.close(); srv.close();
process.exit(summary() ? 1 : 0);
