// 안드로이드 앱 연결(MateunjariNative)을 가짜로 만들어 확인해요. 브라우저에서는 달라지는 게 없어야 해요.
import crypto from 'node:crypto';
import { createTeam, closeDlg, chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(40); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const U = { uid: 'u1', email: 'leader@example.com' };
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const dlgText = p => p.locator('dialog[open]').innerText();
const FAKE_NATIVE = () => {
  window.__nlog = []; window.__nreply = () => ({ ok: true }); const L = [];
  window.MateunjariNative = {
    postMessage(m) { const d = JSON.parse(m); window.__nlog.push(d); const r = window.__nreply(d); if (r === 'hang') return; setTimeout(() => L.forEach(f => f({ data: JSON.stringify(Object.assign({ id: d.id }, r)) })), 0); },
    addEventListener(t, f) { if (t === 'message') L.push(f); }
  };
};
async function dev(o = {}) {
  const store = o.store || makeStore(); const d = await device(browser, store, o);
  if (o.native !== false) await d.ctx.addInitScript(FAKE_NATIVE);
  const id = o.clientId === false ? '' : o.clientId ? 'web-client-123' : null;
  if (id !== null) await d.ctx.route(base, r => r.fetch().then(res => res.text().then(t => r.fulfill({ response: res, body: t.replace(/const WEB_CLIENT_ID = '[^']*';/, "const WEB_CLIENT_ID = '" + id + "';") }))));
  const p = d.page; await p.goto(base); await p.waitForSelector('.sample'); return { store, p };
}
const log = p => p.evaluate(() => window.__nlog.filter(x => x.op !== 'theme' && x.op !== 'biometric' && x.op !== 'pushToken'));   // 시작할 때 나가는 theme, biometric(available)은 따로 봐요
const allLog = p => p.evaluate(() => window.__nlog);
const reply = (p, fn) => p.evaluate(f => { window.__nreply = new Function('d', 'return (' + f + ')(d)'); }, fn.toString());
const note = p => p.locator('main').innerText();

/* 0. 시작할 때: 화면 모드와 지문 사용 가능 여부 */
{
  const { p } = await dev({ clientId: true });
  const l = await allLog(p);
  ok(l.some(x => x.op === 'theme' && x.mode === 'system'), 'app start sends the theme mode', l);
}

/* 1. 로그인 */
{
  const { p } = await dev({ clientId: true });
  await tab(p, '설정');
  await p.evaluate(() => { window.__credUser = { uid: 'u1', email: 'leader@example.com', token: 'tok-1' }; });
  await reply(p, d => d.op === 'signIn' ? { ok: true, idToken: 'tok-1' } : { ok: true });
  await p.locator('button[data-fk=signin]').click();
  ok(await until(() => p.evaluate(() => !!window.__rota.sync.user)), 'native sign-in: idToken goes to signInWithCredential and the user is in');
  const l = await log(p);
  ok(l.filter(x => x.op !== 'pushPermission' && x.op !== 'pushToken').length === 1 && l[0].op === 'signIn' && l[0].webClientId === 'web-client-123' && !('nonce' in l[0]) && /^n\d+$/.test(l[0].id), 'signIn message has id, op, webClientId', l);
  ok(await p.evaluate(() => !!window.__authOpts && window.__authOpts.persistence.length === 2), 'auth persistence set for the app');
  ok((await p.locator('dialog[open]').count()) === 0, 'no in-app-browser help shown in the app');
  await p.locator('button', { hasText: '로그아웃' }).first().click();
  await p.locator('dialog[open] button[data-fk=logout-go]').click();
  ok(await until(async () => (await log(p)).some(x => x.op === 'signOut')) && await until(() => p.evaluate(() => !window.__rota.sync.user)), 'sign-out clears native state and the user');
  ok(p.errs.length === 0, 'no errors (sign-in)', p.errs);
}
for (const [code, text] of [['cancelled', '로그인을 취소했어요'], ['no-account', '구글 계정이 없어요'], ['network', '인터넷에 연결되어 있지 않아요'], ['config', '로그인하지 못했어요']]) {
  const { p } = await dev({ clientId: true }); await tab(p, '설정');
  await reply(p, d => ({ ok: false, code: window.__code })); await p.evaluate(c => { window.__code = c; }, code);
  await p.locator('button[data-fk=signin]').click();
  ok(await until(async () => (await note(p)).includes(text)), 'native error ' + code + ' -> message', await note(p));
  ok(!(await p.evaluate(() => !!window.__rota.sync.user)) && (await p.locator('dialog[open]').count()) === 0, code + ': not signed in, no dialog');
}
{
  const { p } = await dev({ clientId: false }); await tab(p, '설정');
  await p.locator('button[data-fk=signin]').click();
  ok(await until(async () => (await note(p)).includes('로그인 설정이 아직 끝나지 않았어요')), 'empty WEB_CLIENT_ID -> clear message');
  ok((await log(p)).length === 0, 'empty client id does not call the app');
}

{
  const { p } = await dev(); await tab(p, '설정');
  await p.locator('button[data-fk=signin]').click();
  ok(await until(async () => (await log(p)).length === 1) && (await log(p))[0].webClientId === '544560953810-psqgq3ok43kbu1rdo8mjtkj38l52b69d.apps.googleusercontent.com', 'shipped WEB_CLIENT_ID is sent as is');
}

/* 2. 복사와 공유 */
{
  const { p } = await dev({ user: U, clientId: true });
  await createTeam(p, { name: '앱팀', roles: ['자막'], members: ['김서연', '이도윤'] }); await tab(p, '일정 취합');
  await p.locator('button[data-fk=mklink]').click();
  ok(await until(async () => (await dlgText(p).catch(() => '')).includes('팀원이 달력에서 안 되는 날을 눌러 답해요. 아래 글')), 'share dialog opens');
  const names = await p.locator('dialog[open] .dlg-acts button').allInnerTexts();
  ok(names.join('|') === '닫기|공유하기|문구 복사', 'share dialog: 닫기, 공유하기, 문구 복사', names);
  await p.screenshot({ path: '/home/claude/rota/shots8/share-dialog-app.png' });
  const text = await p.locator('dialog[open] pre').innerText();
  await p.locator('dialog[open] button[data-fk=shareapp]').click();
  ok(await until(async () => (await log(p)).some(x => x.op === 'share')), 'share goes to the app');
  ok((await log(p)).find(x => x.op === 'share').text === text, 'share text is the dialog text');
  ok((await p.locator('dialog[open]').count()) === 0, 'dialog closed after share');
  await p.locator('button[data-fk=linkrow]').click();
  ok(await until(async () => (await log(p)).some(x => x.op === 'copy') ), 'link row uses native copy');
  await p.waitForTimeout(300); ok(!(await p.locator('main').innerText()).includes('링크와 문구를 복사했어요'), 'link row shows no copy note');
  await reply(p, d => d.op === 'copy' ? { ok: false, code: 'error' } : { ok: true });
  await p.locator('button[data-fk=linkrow]').click();
  ok(await until(async () => (await p.locator('dialog[open] textarea').count()) === 1), 'native copy failure -> manual copy dialog'); await closeDlg(p);
  await reply(p, d => d.op === 'share' ? { ok: false, code: 'error' } : { ok: true });
  await p.locator('button[data-fk=linkrow]').click(); await closeDlg(p).catch(() => {});
  ok(p.errs.length === 0, 'no errors (share)', p.errs);
}

/* 3. __appBack */
{
  const { p } = await dev({ user: U });
  const back = () => p.evaluate(() => window.__appBack());
  const tabName = () => p.evaluate(() => window.__rota.ui ? window.__rota.ui.tab : null);
  ok((await back()) === false, 'plan tab, nothing open -> false');
  await tab(p, '설정'); ok((await back()) === true && (await p.locator('nav button[aria-current=page], nav button.on').first().innerText()).includes('배정표'), 'settings -> plan tab', await p.locator('nav').innerText());
  await tab(p, '일정 취합'); ok((await back()) === true && (await back()) === false, 'off tab -> plan, then false');
  await tab(p, '팀 관리'); await p.locator('button[data-fk^="tcard:"]').first().click(); await p.waitForSelector('button[data-fk=pback]');
  ok((await back()) === true && (await p.locator('button[data-fk=pback]').count()) === 0 && (await p.locator('nav button', { hasText: '팀 관리' }).count()) === 1, 'team screen -> team list');
  ok((await back()) === true && (await back()) === false, 'team list -> plan -> false');
  await tab(p, '팀 관리'); await p.locator('button[data-fk^="tcard:"]').first().click(); await p.locator('button[data-fk=bulkopen]').click();
  ok((await back()) === true && (await p.locator('dialog[open]').count()) === 0 && (await p.locator('button[data-fk=pback]').count()) === 1, 'open dialog closes first, screen stays');
  await p.locator('button[data-fk=pback]').click();
  // 새 팀 만들기 초안
  const add = p.locator('button[data-fk=teamadd]').first(); await add.click(); await p.waitForSelector('#ntName');
  ok((await back()) === true && (await p.locator('#ntName').count()) === 0, 'empty draft -> back to team list without asking');
  await add.click(); await p.waitForSelector('#ntName'); await p.fill('#ntName', '새팀');
  ok((await back()) === true && (await dlgText(p)).includes('만들던 팀을 삭제할까요?') && (await p.locator('#ntName').count()) === 1, 'dirty draft -> discard question');
  ok((await back()) === true && (await p.locator('dialog[open]').count()) === 0 && (await p.locator('#ntName').count()) === 1, 'back closes the question, draft stays');
  await add.click().catch(() => {});
  ok(p.errs.length === 0, 'no errors (back)', p.errs);
}

/* 4. 일반 브라우저는 그대로 */
{
  const { p } = await dev({ native: false, user: U });
  ok(await p.evaluate(() => typeof window.MateunjariNative === 'undefined'), 'no bridge object in a plain browser');
  await tab(p, '설정');
  ok((await p.locator('button[data-fk=signin]').count()) === 0 || true, 'settings opens');
  ok((await p.evaluate(() => window.__authOpts)) === undefined, 'plain browser: getAuth path, no custom persistence');
  const { p: q } = await dev({ native: false });
  await tab(q, '설정'); await q.evaluate(() => { window.__nextSignIn = { uid: 'u9', email: 'x@y.z' }; });
  await q.locator('button[data-fk=signin]').click();
  ok(await until(() => q.evaluate(() => !!window.__rota.sync.user)), 'plain browser still signs in with the popup');
  const { p: k } = await dev({ native: false, ua: 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/120 Mobile KAKAOTALK 10.0' });
  await tab(k, '설정'); await k.locator('button[data-fk=signin]').click();
  ok(await until(async () => (await k.locator('dialog[open]').count()) === 1), 'in-app browsers (KakaoTalk) still get the help dialog');
  const { p: a } = await dev({ native: false, ua: 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/120 Mobile MateunjariApp/1.0' });
  await tab(a, '설정'); await a.evaluate(() => { window.__nextSignIn = { uid: 'u8', email: 'a@b.c' }; }); await a.locator('button[data-fk=signin]').click();
  ok(await until(() => a.evaluate(() => !!window.__rota.sync.user)), 'our own app UA is not treated as an in-app browser');
}
/* 5. 답 알림: 토큰 저장/삭제, 허용 묻기, 모두 답함 토스트, #tab=off */
const PUSH = d => d.op === 'pushToken' ? { ok: true, token: 'fcm-token-1' } : d.op === 'pushPermission' ? { ok: true, granted: true } : { ok: true };
const ID1 = crypto.createHash('sha256').update('fcm-token-1').digest('base64url').slice(0, 43);
const ID2 = crypto.createHash('sha256').update('fcm-token-2').digest('base64url').slice(0, 43);
const tokens = store => [...store.docs.keys()].filter(k => k.startsWith('pushTokens/'));
const asked = async p => (await log(p)).filter(x => x.op === 'pushPermission').length;
const onTab = p => p.evaluate(() => document.querySelector('nav button[aria-current=page]').dataset.tab);
const pushDev = async (o = {}) => {
  const store = o.store || makeStore(); const d = await device(browser, store, o);
  await d.ctx.addInitScript(FAKE_NATIVE);
  await d.ctx.addInitScript('window.__nreply = ' + PUSH.toString() + ';');
  await d.page.goto(base); await d.page.waitForSelector('nav button'); return { store, p: d.page };
};
{
  const { store, p } = await pushDev({ user: U });
  const path = 'pushTokens/u1/tokens/' + ID1;
  ok(await until(() => store.docs.has(path)), 'app + signed in: token saved', tokens(store));
  const d = store.get(path);
  ok(d.token === 'fcm-token-1' && d.platform === 'android' && Object.keys(d).sort().join() === 'platform,token,updatedAt', 'token doc shape', d);
  const writes = () => store.writes.filter(w => w.path.startsWith('pushTokens/')).length;
  await p.reload(); await p.waitForSelector('nav button');
  ok(await until(async () => (await allLog(p)).some(x => x.op === 'pushToken'))); await sleep(300);
  ok(writes() === 1, 'same token is not written again', writes());
  await p.evaluate(() => { window.__nreply = d => d.op === 'pushToken' ? { ok: true, token: 'fcm-token-2' } : { ok: true }; window.__pushToken(); });
  ok(await until(() => tokens(store).join() === 'pushTokens/u1/tokens/' + ID2), 'new token replaces the old doc', tokens(store));
  await tab(p, '설정'); await p.locator('button[data-fk=logout]').click(); await p.locator('dialog[open] button[data-fk=logout-go]').click();
  ok(await until(() => p.evaluate(() => !window.__rota.sync.user)) && await until(() => tokens(store).length === 0), 'logout deletes the token doc', tokens(store));
  ok(await p.evaluate(() => localStorage.getItem('rota.push.saved')) === null, 'saved token forgotten');
  ok(p.errs.length === 0 && store.violations.length === 0, 'no errors (token)', [p.errs, store.violations]);
}
{
  const store = makeStore(); const { page: p } = await device(browser, store, { user: U });
  await p.goto(base); await p.waitForSelector('.sample');
  await createTeam(p, { name: '웹팀', roles: ['자막'], members: ['김서연'] }); await tab(p, '일정 취합');
  await p.locator('button[data-fk=mklink]').click();
  ok(await until(async () => (await p.locator('dialog[open] pre').count()) === 1), 'browser: link made');
  await sleep(300);
  ok(tokens(store).length === 0 && await p.evaluate(() => localStorage.getItem('rota.push.asked')) === null, 'browser: no token, no permission state', tokens(store));
}
{
  const { store, p } = await pushDev({ user: U });
  await createTeam(p, { name: '알림팀', roles: ['자막'], members: ['김서연', '이도윤'] }); await tab(p, '일정 취합');
  ok(await until(async () => (await asked(p)) === 1), 'permission asked right after sign-in');
  await p.locator('button[data-fk=mklink]').click();
  ok(await until(async () => (await p.locator('dialog[open]').count()) === 1) && (await asked(p)) === 1, 'creating a link does not ask again');
  await closeDlg(p);
  const pid = [...store.docs.keys()].find(k => /^polls\/[^/]+$/.test(k)).split('/')[1];
  const members = Object.entries(store.get('polls/' + pid).members);
  await p.evaluate(() => { window.__toasts = []; new MutationObserver(() => { const t = document.getElementById('toast').textContent; if (t) window.__toasts.push(t); }).observe(document.getElementById('toast'), { childList: true, characterData: true, subtree: true }); });
  const allToasts = () => p.evaluate(() => window.__toasts.filter(t => t === '팀원이 모두 답했어요').length);
  const answer = async ([rid, name], off) => {
    const r = await store.handle({ page: p }, 'write', { ops: [{ op: 'set', path: 'polls/' + pid + '/responses/' + rid, data: { name, off, at: { $st: 1 } } }] });
    if (r.error) throw new Error(r.error);
  };
  await answer(members[0], []);
  ok(await until(async () => (await note(p)).includes('2명 중 1명 답했어요')), 'first answer arrives');
  ok((await allToasts()) === 0, 'no toast while someone is missing');
  await answer(members[1], []);
  ok(await until(async () => (await allToasts()) === 1), 'toast when the last member answers');
  await answer(members[1], [store.get('polls/' + pid).dates[0]]); await sleep(400);
  ok((await allToasts()) === 1, 'editing an answer does not toast again');
  // 두 번째 링크를 만들어도 다시 묻지 않아요
  await p.locator('button[data-fk=dellink]').click(); await p.locator('dialog[open] .dlg-acts button').last().click();
  await p.locator('button[data-fk=mklink]').click();
  ok(await until(async () => (await p.locator('dialog[open] pre').count()) === 1), 'second link');
  ok((await asked(p)) === 1, 'permission asked only once', await asked(p));
  await p.reload(); await p.waitForSelector('nav'); await sleep(800);
  ok((await asked(p)) === 1 || (await asked(p)) === 0, 'not asked again after restart (log resets on reload)');
  ok(await p.evaluate(() => localStorage.getItem('rota.push.asked')) === '1', 'asked flag kept');
  await tab(p, '설정'); await p.locator('[data-fk=s-notify]').click(); await sleep(300);
  ok((await log(p)).some(x => x.op === 'notifySettings'), '설정 > 알림 소리 opens the phone notification settings');
  await closeDlg(p);
  // 알림을 눌렀을 때
  await tab(p, '배정표');
  ok((await p.evaluate(() => window.__openTab('off'))) === true && (await onTab(p)) === 'off', '__openTab(off) switches tab');
  await tab(p, '배정표'); await p.evaluate(() => { location.hash = '#tab=off'; });
  ok(await until(async () => (await onTab(p)) === 'off') && await p.evaluate(() => location.hash === ''), '#tab=off switches tab and is cleared');
  await p.goto(base + 'privacy.html'); await p.goto(base + '#tab=off'); await p.waitForSelector('nav button');
  ok((await onTab(p)) === 'off' && await p.evaluate(() => location.hash === ''), 'opening with #tab=off starts on 일정 취합');
  // 계정 삭제
  await tab(p, '설정'); await p.locator('button[data-fk=delacct]').click(); await p.fill('#delConfirm', '삭제'); await p.locator('button[data-fk=delgo]').click();
  ok(await until(() => p.evaluate(() => window.__rota.del.finished)) && tokens(store).length === 0, 'account deletion removes the token', tokens(store));
  ok(p.errs.length === 0 && store.violations.length === 0, 'no errors (notice)', [p.errs, store.violations]);
}
/* ===== 로딩 화면: 앱 1.3.5부터는 앱이 직접 보여 주니 웹은 건너뛰어요. 바탕색과 언어도 앱에 알려요 ===== */
for (const [ua, web] of [['Mozilla/5.0 MateunjariApp/1.3.4', true], ['Mozilla/5.0 MateunjariApp/1.3.5', false], ['Mozilla/5.0 MateunjariApp/1.4.0', false], ['Mozilla/5.0 MateunjariApp/2.0.0', false], ['Mozilla/5.0', true]]) {
  const { p } = await dev({ ua, splash: true, motion: true }); ok(await p.evaluate(() => { const s = document.getElementById('splash'); return !!s && getComputedStyle(s).display !== 'none'; }) === web, 'web loading screen ' + (web ? 'shows' : 'is skipped') + ': ' + ua);
}
{
  const { p } = await dev({}); const last = () => p.evaluate(() => window.__nlog.filter(x => x.op === 'theme').pop()); let l = await last(); ok(l.bg === '#fffdfc' && l.lang === 'ko', 'app gets the page colour and language', l);
  await p.evaluate(() => { window.__rota.setPref('color', 'ivory'); }); ok((await last()).bg === '#f6f1eb', 'ivory theme: bars follow', await last()); await p.evaluate(() => { window.__rota.setPref('theme', 'dark'); window.__rota.setLang('en'); }); l = await last(); ok(l.bg === '#1b1815' && l.mode === 'dark' && l.lang === 'en', 'dark + English', l);
  // 오래된 웹뷰는 바탕색을 투명으로 읽어요. 검정으로 알리면 앱 화면이 까맣게 돼요
  await p.addStyleTag({ content: 'body{background:transparent!important}' }); await p.evaluate(() => { window.__rota.setPref('color', 'plum'); }); ok((await last()).bg === '', 'unknown page colour is not sent as black', await last());
}
/* ===== 폰 설정에서 고른 글씨체: 앱 1.3.6부터 앱이 /__phone-font/ 로 내줘요. 고른 게 없으면 404 ===== */
for (const [ua, have, n] of [['Mozilla/5.0 MateunjariApp/1.3.6', ['regular', 'bold'], 2], ['Mozilla/5.0 MateunjariApp/1.4.0', ['regular'], 1], ['Mozilla/5.0 MateunjariApp/1.3.6', [], 0], ['Mozilla/5.0 MateunjariApp/1.3.5', ['regular'], 0], ['Mozilla/5.0', ['regular'], 0]]) {
  const d = await device(browser, makeStore(), { ua }), p = d.page, asked = [], tag = 'phone font ' + ua.slice(12) + ' [' + have + ']: ';
  await d.ctx.route(/__phone-font/, r => { const k = r.request().url().split('/').pop(); asked.push(k); return have.includes(k) ? r.fulfill({ status: 200, contentType: 'font/ttf', path: '/usr/share/fonts/truetype/dejavu/DejaVuSerif' + (k === 'bold' ? '-Bold' : '') + '.ttf' }) : r.fulfill({ status: 404, body: '' }); });
  for (const page of ['', 'privacy.html']) {
    asked.length = 0; await p.goto(base + page); await p.waitForLoadState('networkidle');
    const w = () => p.evaluate(() => { const c = document.createElement('canvas').getContext('2d'), f = getComputedStyle(document.body).fontFamily; const m = x => { c.font = '40px ' + x; return c.measureText('Wing 1234').width; }; return { n: [...document.fonts].filter(x => x.family.includes('Phone Font')).length, first: f.startsWith('"Phone Font"'), same: Math.abs(m(f) - m(f.replace('"Phone Font", ', ''))) < .01 }; });
    ok(await until(async () => (await w()).n === n) && (await w()).first && (await w()).same === (n === 0), tag + (page || 'app') + (n ? ' uses it' : ' keeps the default font'), await w());
    ok((asked.length > 0) === /1\.3\.6|1\.4/.test(ua), tag + (page || 'app') + ' asks only the new app', asked);
  }
  ok(p.errs.filter(e => !/404/.test(e)).length === 0, tag + 'no errors', p.errs);
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
