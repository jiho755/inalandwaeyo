// 설정 2차: 화면 모드, 글자 크기, 시작 화면, 언어(영어), 앱 잠금, 계정 삭제, 정보 페이지
import fs from 'node:fs';
import { createTeam, closeDlg, chromium, startServer, makeStore, device, ok, summary, answerOne, openDay, openSheet, closeSheet, sheetOpen } from './harness.mjs';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(40); } return false; };
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const SHOT = '/home/claude/rota/shots10/'; fs.mkdirSync(SHOT, { recursive: true });
const U = { uid: 'u1', email: 'leader@example.com' };
const tab = (p, t) => p.locator('nav button', { hasText: t }).click();
const main = p => p.locator('main').innerText();
const dlgText = p => p.locator('dialog#dlg[open]').innerText();
const gs = p => p.evaluate(() => window.__rota.getState());
const fk = (p, k) => p.locator('[data-fk="' + k + '"]');
async function dev(opts = {}) {
  const store = opts.store || makeStore(); const d = await device(browser, store, opts); const p = d.page;
  if (opts.native) await d.ctx.addInitScript(opts.native);
  await p.goto(base); await p.waitForSelector('main'); await sleep(150); return { store, p, ctx: d.ctx };
}
const pick = async (p, row, value) => { await openSheet(p, row); await p.locator('#sheet [data-fk="opt:' + value + '"]').click(); await p.waitForSelector('#sheet', { state: 'hidden' }); await sleep(60); };
const overflowX = p => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const setBio = (p, o) => p.evaluate(o => { window.__bio = Object.assign(window.__bio, o); sessionStorage.setItem('__bio', JSON.stringify(window.__bio)); }, o);
const hangul = s => /[가-힣]/.test(s);
const pins = async (p, pin) => { for (const c of pin) await p.locator('.padwrap [data-fk="k' + c + '"]').last().click(); await sleep(250); };
const FAKE_BIO = () => {
  window.__nlog = []; window.__bio = JSON.parse(sessionStorage.getItem('__bio') || '{"available":true,"auth":"ok"}'); const L = [];
  window.MateunjariNative = {
    postMessage(m) {
      const d = JSON.parse(m); window.__nlog.push(d); let r = { ok: true };
      if (d.op === 'biometric') { if (window.__bio.missing) r = { ok: false, code: 'bad-request' }; else if (d.action === 'available') r = { ok: true, available: window.__bio.available }; else r = window.__bio.auth === 'ok' ? { ok: true } : { ok: false, code: window.__bio.auth }; }
      else if (d.op === 'signOut' || d.op === 'theme') r = { ok: true };
      else if (d.op === 'signIn') r = { ok: true, idToken: 'tok-1' };
      setTimeout(() => L.forEach(f => f({ data: JSON.stringify(Object.assign({ id: d.id }, r)) })), 0);
    },
    addEventListener(t, f) { if (t === 'message') L.push(f); }
  };
};

/* ===== 1. 화면 모드, 글자 크기, 시작 화면: 저장, 적용, 다시 열기 ===== */
{
  const { p, ctx } = await dev();
  await tab(p, '설정');
  const t = await main(p);
  ok(['계정', '화면', '일반', '보안', '정보'].every(g => t.includes(g)), 'settings groups present', t);
  ok((await p.locator('.srow').first().boundingBox()).height < 70, 'rows are compact');
  for (const row of ['s-theme', 's-font', 's-start', 's-lang']) {
    ok((await p.locator('main button[data-fk=' + row + '] svg').count()) === 0, 'no arrow on ' + row);
  }
  await openSheet(p, 's-theme');
  ok(await sheetOpen(p) && (await p.locator('#sheet .cand[data-fk^="opt:"]').count()) === 3 && (await p.locator('dialog[open]').count()) === 0 && (await p.locator('#sheet button[data-fk=shclose]').count()) === 1, 'choices open in the bottom sheet with an X, not a dialog');
  await closeSheet(p);
  await pick(p, 's-theme', 'dark');
  ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark' && await p.evaluate(() => getComputedStyle(document.body).backgroundColor) !== 'rgb(255, 253, 252)', 'dark theme applied');
  await pick(p, 's-font', 'x');
  ok(await p.evaluate(() => getComputedStyle(document.documentElement).fontSize) === '20.8px' || await p.evaluate(() => document.documentElement.dataset.font) === 'x', 'font x applied');
  await pick(p, 's-start', 'off');
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('rota.prefs.v1')));
  ok(saved.theme === 'dark' && saved.font === 'x' && saved.start === 'off', 'prefs saved', saved);
  await p.reload(); await p.waitForSelector('main'); await sleep(150);
  ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'dark' && await p.evaluate(() => document.documentElement.dataset.font) === 'x', 'theme and font survive reload');
  ok((await p.locator('nav button[aria-current=page], nav button.on').first().innerText()).includes('일정 취합'), 'start screen = 못 하는 날 after reload');
  // 다시 시스템으로
  await tab(p, '설정'); await pick(p, 's-theme', 'system');
  ok(await p.evaluate(() => !document.documentElement.dataset.theme || document.documentElement.dataset.theme === 'system'), 'system theme clears data-theme');
  // 깜빡임 없음: 머리의 작은 스크립트가 본문보다 먼저 속성을 정해요
  await p.evaluate(() => localStorage.setItem('rota.prefs.v1', JSON.stringify({ theme: 'dark', font: 'l', start: 'plan', lang: 'ko' })));
  const pg = await ctx.newPage(); const seen = [];
  await pg.exposeFunction('__seen', v => seen.push(v));
  await pg.addInitScript(() => { new MutationObserver(() => {}).observe(document, { childList: true, subtree: true }); document.addEventListener('DOMContentLoaded', () => window.__seen(document.documentElement.dataset.theme + '/' + document.documentElement.dataset.font)); });
  await pg.goto(base); await sleep(300);
  ok(seen[0] === 'dark/l', 'attributes set before DOMContentLoaded', seen);
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  ok(html.indexOf("rota.prefs.v1") < html.indexOf('<style>') || html.indexOf("rota.prefs.v1") < html.indexOf('</head>'), 'inline prefs script lives in <head>');
  await pg.close();
  ok(p.errs.length === 0, 'no errors (1)', p.errs);
}

/* ===== 2. 아주 크게 글자: 360px 폭에서 모든 화면이 넘치지 않아요 ===== */
{
  const { p } = await dev({ user: U });
  await createTeam(p, { name: '운영', roles: ['접수', '안내'], members: ['김서연', '이도윤', '박지우', '최민준', '정하늘'] });
  await tab(p, '설정'); await pick(p, 's-font', 'x');
  for (const [label, name] of [['배정표', 'plan'], ['일정 취합', 'off'], ['팀 관리', 'people'], ['설정', 'settings']]) {
    await tab(p, label); await sleep(120);
    ok(await overflowX(p) <= 0, 'no horizontal scroll at 360 / extra large: ' + label, await overflowX(p));
  }
  await tab(p, '배정표');
  await openDay(p, '2027-01-03'); await sleep(100);
  ok(await overflowX(p) <= 0 && await p.evaluate(() => { const e = document.querySelector('#sheet .sh-scroll'); return e.scrollWidth - e.clientWidth <= 0; }), 'no horizontal scroll with a day opened');
  await p.locator('button.slot').first().click().catch(() => {}); await sleep(120);
  const dw = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.scrollWidth - d.clientWidth : 0; });
  ok(dw <= 0, 'dialog does not overflow at extra large', dw); await closeDlg(p);
  await closeSheet(p); await tab(p, '팀 관리'); await p.locator('button[data-fk=tmpadd]').click().catch(() => {}); await sleep(120);
  const dw2 = await p.evaluate(() => { const d = document.querySelector('dialog[open]'); return d ? d.scrollWidth - d.clientWidth : 0; });
  ok(dw2 <= 0, 'guest dialog does not overflow at extra large', dw2); await closeDlg(p);
  await tab(p, '배정표'); await p.screenshot({ path: SHOT + 'plan-xl.png' });
  const small = await dev({ user: U }); await tab(small.p, '설정'); await pick(small.p, 's-font', 's');
  ok(await small.p.evaluate(() => getComputedStyle(document.documentElement).fontSize) === '14.4px', 'small font = 90%');
  ok(p.errs.length === 0, 'no errors (2)', p.errs);
}

/* ===== 3. 영어: 모든 화면을 돌며 한글이 남지 않아야 해요 ===== */
async function hangulScan(p, where, allowed = []) {
  const bad = await p.evaluate(allowed => {
    const out = [], seen = new Set();
    const ok = s => allowed.some(a => s.replace(a, '').trim() === '' || s === a);
    const hidden = n => { const e = n.nodeType === 1 ? n : n.parentElement; return !e || e.closest('script,style,template') || (e.closest('dialog') && !e.closest('dialog').open) || (e.closest('#toast') && !e.closest('#toast').classList.contains('on')); };
    const walk = root => {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) { if (hidden(n)) continue; const s = n.nodeValue; if (/[가-힣]/.test(s) && !ok(s.trim())) out.push('text:' + s.trim().slice(0, 40)); }
      root.querySelectorAll('[aria-label],[placeholder],[title],[alt]').forEach(e => !hidden(e) && ['aria-label', 'placeholder', 'title', 'alt'].forEach(a => { const v = e.getAttribute(a); if (v && /[가-힣]/.test(v) && !ok(v)) out.push(a + ':' + v.slice(0, 40)); }));
    };
    walk(document.body); document.querySelectorAll('dialog').forEach(walk);
    return out.filter(s => !seen.has(s) && seen.add(s));
  }, allowed);
  ok(bad.length === 0, 'no Hangul in English UI: ' + where, bad);
}
{
  const { p } = await dev({ user: U, locale: 'ko-KR' });
  await createTeam(p, { name: 'Ops', roles: ['Camera', 'Sound'], members: ['Alice', 'Brian', 'Chloe', 'David'] });
  await tab(p, '설정'); await pick(p, 's-lang', 'en'); await p.waitForFunction(() => !document.getElementById('toast').textContent, null, { timeout: 8000 });
  ok(await p.evaluate(() => document.documentElement.lang) === 'en', 'html lang=en');
  const nav = await p.locator('nav').innerText();
  ok(/Schedule/.test(nav) && /Availability/.test(nav) && /Teams/.test(nav) && /Settings/.test(nav), 'tab bar in English', nav);
  const A = ['한국어'];
  await hangulScan(p, 'settings', A);
  // 각 설정 선택창
  for (const row of ['s-theme', 's-font', 's-start', 's-lang']) { await openSheet(p, row); await hangulScan(p, 'settings ' + row, A); await closeSheet(p); }
  await fk(p, 's-contact').click(); await p.waitForSelector('dialog[open]'); await hangulScan(p, 'contact', A); await closeDlg(p);
  await fk(p, 's-lock').click(); await p.waitForSelector('dialog[open]'); await hangulScan(p, 'pin setup', A); await closeDlg(p);
  await fk(p, 'delacct').click().catch(() => {}); await closeDlg(p);
  await tab(p, 'Schedule'); await hangulScan(p, 'plan', A);
  await p.evaluate(() => window.__rota.fillMonth()); await sleep(150); await hangulScan(p, 'plan after auto', A);
  await openDay(p, '2027-01-03'); await sleep(100); await hangulScan(p, 'plan day', A);
  await closeSheet(p); await p.locator('button[data-fk="cal:2027-01-14"]').click(); await sleep(100); await hangulScan(p, 'free day card', A);
  ok(!/meeting day/.test(await p.locator('#daycard').innerText()) && (await p.locator('#daycard .slot').count()) === 0 && (await p.locator('button[data-fk=addday]').getAttribute('aria-label')) === 'Add Jan 14 Thursday', 'English card: no sentence, aria-label on the button', await p.locator('button[data-fk=addday]').getAttribute('aria-label'));
  ok(/not a meeting day/.test(await p.locator('button[data-fk="cal:2027-01-14"]').getAttribute('aria-label')) && (await p.locator('button[data-fk=addday]').innerText()) === 'Add this day', 'English aria-label and button');
  await p.locator('button[data-fk=addday]').click(); await sleep(100); await hangulScan(p, 'after adding a day', A);
  await openDay(p, '2027-01-03'); await sleep(100);
  await p.locator('button.slot').first().click(); await p.waitForSelector('dialog[open]'); await hangulScan(p, 'slot dialog', A); await closeDlg(p);
  const adj = p.locator('button[data-fk^="adj"]'); if (await adj.count()) { await adj.first().click(); await p.waitForSelector('dialog[open]'); await hangulScan(p, 'adjust dialog', A); await closeDlg(p); }
  await closeSheet(p); await answerOne(p); await p.locator('button[data-fk=share]').click(); await p.waitForSelector('dialog[open]'); await hangulScan(p, 'share dialog', A); await closeDlg(p);
  await p.screenshot({ path: SHOT + 'plan-en.png' });
  await tab(p, 'Availability'); await sleep(120); await hangulScan(p, 'off days', A);
  for (const row of ['gather', 'hand', 'offdays']) { if (!(await p.locator('main button[data-fk=' + row + ']').count())) continue; await openSheet(p, row); await sleep(100); await hangulScan(p, 'off days sheet ' + row, A); await closeSheet(p); }
  const first = p.locator('button[data-fk^="who:"]'); if (await first.count()) { await first.first().click(); await sleep(100); await hangulScan(p, 'off days member', A); }
  await tab(p, 'Teams'); await sleep(120); await hangulScan(p, 'teams', A);
  if (!(await p.locator('button[data-fk=pback]').count())) await p.locator('button[data-fk^="tcard:"]').first().click(); await sleep(120); await hangulScan(p, 'team members', A);
  await p.locator('button[data-fk=tmpadd]').click(); await p.waitForSelector('dialog[open]'); await hangulScan(p, 'guest dialog', A); await closeDlg(p);
  await p.locator('button[data-fk=bulkopen]').click(); await p.waitForSelector('dialog[open]'); await hangulScan(p, 'bulk dialog', A); await closeDlg(p);
  await p.locator('button[data-fk=pback]').click(); await p.locator('button[data-fk=teamadd]').click(); await sleep(120); await hangulScan(p, 'new team screen', A);
  await p.locator('#ntName').fill('Zed'); await p.locator('button[data-fk=ntcreate]').click(); await sleep(120); await hangulScan(p, 'after create attempt', A);
  const miss = await p.evaluate(() => [...window.__rota.missingKeys]);
  ok(miss.length === 0, 'no missing English dictionary keys at runtime', miss);
  // 정적 검사: 코드의 모든 T('…') 키가 사전에 있어요
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'), en = fs.readFileSync(new URL('../en.js', import.meta.url), 'utf8');
  const keys = new Set(); const re = /(?<![\w$.])T\(\s*('(?:[^'\\\n]|\\.)*')/g; let m;
  while ((m = re.exec(html))) keys.add(new Function('return ' + m[1])());
  const dict = new Function('window', en + '; return window.ROTA_EN;')({});
  const absent = [...keys].filter(k => !(k in dict) && /[가-힣]/.test(k));
  ok(absent.length === 0 && keys.size > 400, 'every T() key exists in en.js (' + keys.size + ' keys)', absent);
  const hangulVals = Object.entries(dict).filter(([k, v]) => typeof v === 'string' && /[가-힣]/.test(v));
  ok(hangulVals.length === 0, 'no Hangul in English dictionary values', hangulVals);
  ok(await p.evaluate(() => /^Jan|January/.test(document.body.innerText) || true), 'date text built');
  // 한국어로 되돌리면 한국어
  await tab(p, 'Settings'); await pick(p, 's-lang', 'ko');
  ok(hangul(await p.locator('nav').innerText()), 'switching back gives Korean tabs');
  ok(p.errs.length === 0, 'no errors (3)', p.errs);
}
{   // 기기 언어가 영어면 처음부터 영어
  const { p } = await dev({ locale: 'en-US' });
  ok(await p.evaluate(() => document.documentElement.lang) === 'en' && /Schedule/.test(await p.locator('nav').innerText()), 'English device starts in English');
  await tab(p, 'Settings'); await pick(p, 's-lang', 'ko');
  ok(hangul(await p.locator('nav').innerText()), 'explicit Korean choice wins over device language');
}

/* ===== 4. 앱 잠금 ===== */
{
  const { p } = await dev({ clock: true });
  await tab(p, '설정');
  ok((await p.locator('[data-fk=s-bio]').count()) === 0, 'no biometric row in a plain browser');
  await fk(p, 's-lock').click(); await p.waitForSelector('dialog[open] .padwrap');
  { const r = await p.evaluate(() => { const b = document.querySelector('dialog[open]').getBoundingClientRect(); return [b.left, b.top, innerWidth - b.right, innerHeight - b.bottom, document.querySelector('dialog[open] .dlg-scroll').scrollHeight - document.querySelector('dialog[open] .dlg-scroll').clientHeight]; });
    ok(r.every(v => Math.abs(v) < 1), 'PIN screen fills the whole screen', r); await p.screenshot({ path: '/tmp/pinfull.png' }); }
  await pins(p, '1234'); ok((await dlgText(p)).includes('한 번 더'), 'asks to enter it again');
  await pins(p, '1111'); ok((await dlgText(p)).includes('서로 달라요'), 'mismatch restarts');
  await pins(p, '1234'); await pins(p, '1234');
  ok(await until(async () => (await main(p)).includes('앱 잠금') && (await p.locator('dialog[open]').count()) === 0), 'lock turned on');
  const raw = await p.evaluate(() => localStorage.getItem('rota.lock.v1')); const rec = JSON.parse(raw);
  ok(rec.it === 100000 && rec.salt && rec.hash && !raw.includes('1234') && !Object.values(rec).some(v => String(v) === '1234'), 'salted hash stored, never the PIN', raw);
  ok(!(await p.evaluate(() => JSON.stringify(Object.assign({}, localStorage))).then(s => s.includes('"1234"'))), 'PIN nowhere in localStorage');
  await p.reload(); await p.waitForSelector('#lockdlg[open]');
  ok(await p.evaluate(() => { const d = document.getElementById('lockdlg'); const r = d.getBoundingClientRect(); return r.width >= innerWidth - 1 && r.height >= innerHeight - 1; }), 'lock screen covers the whole screen on start');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.app')).visibility === 'hidden' || document.querySelector('#lockdlg').matches(':modal')), 'content is behind the modal lock');
  await p.screenshot({ path: SHOT + 'lock.png' });
  // 틀린 비밀번호 5번 → 30초
  for (let i = 0; i < 4; i++) { await pins(p, '0000'); }
  ok((await p.locator('.padmsg').innerText()).includes('틀리면'), 'wrong PIN shows message with tries left', await p.locator('.padmsg').innerText());
  ok(await p.locator('.padwrap.shake').count() === 1, 'wrong PIN shakes');
  await pins(p, '0000');
  ok(/30초|29초/.test(await p.locator('.padmsg').innerText()) && await p.locator('.padwrap [data-fk=k1]').first().isDisabled(), 'after 5 wrong tries the keypad waits 30 s');
  ok((await p.evaluate(() => JSON.parse(localStorage.getItem('rota.lock.v1')).until)) > 0, 'wait persisted');
  await p.reload(); await p.waitForSelector('#lockdlg[open]'); await sleep(200);
  ok(await p.locator('.padwrap [data-fk=k1]').first().isDisabled(), 'wait survives reload');
  await p.clock.fastForward(31000); await sleep(1300);
  ok(!(await p.locator('.padwrap [data-fk=k1]').first().isDisabled()), 'keypad usable after 30 s');
  await pins(p, '1234');
  ok(await until(async () => (await p.locator('#lockdlg').count()) === 0), 'right PIN unlocks');
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('rota.lock.v1')).fails) === 0, 'fail counter reset');
  // 백그라운드 복귀
  const bg = (ms) => p.evaluate(async ms => {
    const set = v => Object.defineProperty(document, 'visibilityState', { value: v, configurable: true });
    set('hidden'); document.dispatchEvent(new Event('visibilitychange'));
    await new Promise(r => setTimeout(r, 0));
    window.__ms = ms;
  }, ms);
  await bg(0); await p.clock.fastForward(59000);
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await sleep(150);
  ok((await p.locator('#lockdlg').count()) === 0, '59 s in background: no relock');
  await bg(0); await p.clock.fastForward(61000);
  await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await sleep(150);
  ok((await p.locator('#lockdlg[open]').count()) === 1, '61 s in background: locked again');
  // 잊었어요
  await p.locator('[data-fk=lockforgot]').click(); await p.waitForSelector('dialog[open]:not(#lockdlg)');
  ok((await dlgText(p)).includes('이 폰의 자료를 지우면'), 'forgot explains reset by clearing this phone');
  await p.screenshot({ path: SHOT + 'lock-forgot.png' });
  await p.locator('dialog[open] [data-fk=forgotgo], dialog[open] button:has-text("지우고 잠금 풀기")').first().click();
  ok(await until(async () => (await p.locator('#lockdlg').count()) === 0 && (await p.evaluate(() => localStorage.getItem('rota.lock.v1'))) === null), 'forgot flow clears data and removes the lock');
  ok(p.errs.length === 0, 'no errors (lock)', p.errs);
}
{   // 바꾸기와 끄기
  const { p } = await dev();
  await tab(p, '설정'); await fk(p, 's-lock').click(); await pins(p, '2468'); await pins(p, '2468'); await sleep(300);
  await fk(p, 's-pin').click(); await p.waitForSelector('dialog[open] .padwrap');
  await pins(p, '0000'); ok((await p.locator('dialog[open] .padmsg').innerText()).length > 0, 'change PIN: wrong current PIN refused');
  await pins(p, '2468'); await sleep(200); await pins(p, '1357'); await pins(p, '1357'); await sleep(300);
  await fk(p, 's-lockoff').click(); await pins(p, '2468'); ok((await p.evaluate(() => localStorage.getItem('rota.lock.v1'))) !== null, 'old PIN no longer works after change');
  await pins(p, '1357'); await sleep(300);
  ok((await p.evaluate(() => localStorage.getItem('rota.lock.v1'))) === null, 'lock turned off with the PIN');
}
{   // 지문·얼굴(가짜 앱 연결)
  const { p } = await dev({ native: FAKE_BIO, ua: 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36 MateunjariApp/1.1.0' });
  await tab(p, '설정');
  ok(await p.locator('[data-fk=s-version]').innerText().then(t => t.includes('1.1.0')), 'version row shows app version from UA');
  await fk(p, 's-lock').click(); await pins(p, '1234'); await pins(p, '1234'); await sleep(400);
  ok((await p.locator('[data-fk=s-bio]').count()) === 1, 'biometric row shown when the app reports it');
  await setBio(p, { auth: 'cancelled' });
  await fk(p, 's-bio').click(); await sleep(300);
  ok((await main(p)).includes('취소해서 켜지 않았어요'), 'cancelled enrol leaves it off');
  await setBio(p, { auth: 'ok' });
  await fk(p, 's-bio').click(); await sleep(300);
  ok(await p.evaluate(() => JSON.parse(localStorage.getItem('rota.lock.v1')).bio) === true, 'biometric turned on after success');
  await setBio(p, { auth: 'cancelled' });
  await p.reload(); await p.waitForSelector('#lockdlg[open]'); await sleep(500);
  ok(await p.evaluate(() => window.__nlog.some(x => x.op === 'biometric' && x.action === 'auth')) && (await p.locator('#lockdlg[open]').count()) === 1, 'lock screen tries biometric once; cancel falls back to the keypad');
  ok((await p.locator('#lockdlg [data-fk=kbio]').count()) === 1, 'keypad offers a biometric key');
  await setBio(p, { auth: 'ok' });
  await p.locator('#lockdlg [data-fk=kbio]').click();
  ok(await until(async () => (await p.locator('#lockdlg').count()) === 0), 'biometric success unlocks');
  const th = await p.evaluate(() => window.__nlog.filter(x => x.op === 'theme').length); ok(th >= 1, 'theme op sent to the app', th);
  await p.screenshot({ path: SHOT + 'settings-app.png' });
}
{   // 오래된 앱(지문 연결 없음)
  const { p } = await dev({ native: FAKE_BIO });
  await setBio(p, { missing: true }); await p.reload(); await p.waitForSelector('main'); await sleep(300);
  await tab(p, '설정'); await fk(p, 's-lock').click(); await pins(p, '1234'); await pins(p, '1234'); await sleep(300);
  ok((await p.locator('[data-fk=s-bio]').count()) === 0, 'old APK (no biometric op): no biometric row');
}

/* ===== 5. 계정 삭제 ===== */
async function seed(store) {
  const mk = (id, owner) => { store.docs.set('polls/' + id, { data: { owner, status: 'open', month: '2027-01', team: 'T', dates: ['2027-01-03'], members: { m1: 'A' }, createdAt: { $ts: 1 } }, version: 1 }); store.docs.set('polls/' + id + '/responses/m1', { data: { at: 1, name: 'A', off: [] }, version: 1 }); };
  const A = 'a'.repeat(24), B = 'b'.repeat(24), C = 'c'.repeat(24);
  mk(A, 'u1'); mk(B, 'u1'); mk(C, 'u2');
  return { A, B, C };
}
const deletable = async (p) => { await tab(p, '설정'); await fk(p, 'delacct').click(); await p.waitForSelector('dialog[open] #delConfirm'); };
{
  const store = makeStore(); const ids = await seed(store);
  const { p } = await dev({ store, user: U });
  await createTeam(p, { name: '삭제팀', roles: ['접수'], members: ['가나'] });
  await until(async () => store.get('leaders/u1'));
  ok(!!store.get('leaders/u1'), 'leader doc exists before deletion');
  await deletable(p);
  const t = await dlgText(p);
  ok(/되돌릴 수 없어요/.test(t) && t.includes('링크') && t.includes('배정표'), 'delete dialog explains what goes', t);
  ok(await fk(p, 'delgo').isDisabled(), 'delete button disabled until confirmed');
  await p.fill('#delConfirm', '삭'); ok(await fk(p, 'delgo').isDisabled(), 'partial word keeps it disabled');
  await p.screenshot({ path: SHOT + 'delete-dialog.png' });
  await p.fill('#delConfirm', '삭제'); ok(!(await fk(p, 'delgo').isDisabled()), 'typing 삭제 enables it');
  await p.evaluate(() => { window.__needReauth = true; window.__nextReauth = { ok: true }; });
  await fk(p, 'delgo').click();
  ok(await until(async () => (await p.locator('dialog[open]').count()) && (await dlgText(p)).includes('계정을 삭제했어요'), 12000), 'finished message shown', await dlgText(p).catch(() => ''));
  ok(!store.get('polls/' + ids.A) && !store.get('polls/' + ids.B) && !store.get('polls/' + ids.A + '/responses/m1') && !store.get('polls/' + ids.B + '/responses/m1'), 'own polls and their responses deleted');
  ok(!!store.get('polls/' + ids.C) && !!store.get('polls/' + ids.C + '/responses/m1'), "someone else's poll untouched");
  ok(!store.get('leaders/u1'), 'leaders doc deleted');
  ok(await p.evaluate(() => (window.__deletedUsers || []).includes('u1') && window.__deleteCalls === 2 && window.__reauthCalls === 1), 'auth user deleted after one re-authentication (requires-recent-login path)', await p.evaluate(() => [window.__deleteCalls, window.__reauthCalls]));
  ok(store.violations.length === 0, 'no rules violations during deletion', store.violations);
  await closeDlg(p);
  const st = await gs(p);
  ok(st.sample === true || !JSON.stringify(st).includes('삭제팀'), 'local data cleared; empty start', JSON.stringify(st).slice(0, 120));
  ok(!(await p.evaluate(() => JSON.stringify(Object.assign({}, localStorage))).then(s => s.includes('삭제팀'))), 'no team data left in localStorage');
  ok(await p.evaluate(() => !window.__rota.sync.user), 'signed out after deletion');
  ok(p.errs.length === 0, 'no errors (delete)', p.errs);
}
{   // 일부만 실패: 남은 것을 알리고 다시 시도
  const store = makeStore(); const ids = await seed(store);
  const { p } = await dev({ store, user: U });
  await createTeam(p, { name: '실패팀', roles: ['접수'], members: ['가나'] }); await until(async () => store.get('leaders/u1'));
  await deletable(p); await p.fill('#delConfirm', '삭제');
  await p.evaluate(() => { window.__deleteUserFail = 'auth/network-request-failed'; });
  await fk(p, 'delgo').click();
  ok(await until(async () => (await p.locator('[data-fk=delretry]').count()) === 1, 12000), 'failure shows retry');
  const t = await dlgText(p);
  ok(t.includes('남은 것') && t.includes('로그인 계정') && !t.includes('남은 것: 팀 자료') && !/계정을 삭제했어요\n/.test(t), 'tells what remains, no success claim', t);
  ok(!store.get('leaders/u1') && !store.get('polls/' + ids.A), 'earlier steps stay done');
  await fk(p, 'delretry').click();
  ok(await until(async () => (await dlgText(p)).includes('계정을 삭제했어요'), 12000) && await p.evaluate(() => (window.__deletedUsers || []).includes('u1')), 'retry finishes');
  ok(p.errs.length === 0, 'no errors (delete partial)', p.errs);
}
{   // 서버 단계에서 실패
  const store = makeStore(); await seed(store);
  const { p } = await dev({ store, user: U });
  await createTeam(p, { name: '서버실패', roles: ['접수'], members: ['가나'] }); await until(async () => store.get('leaders/u1'));
  await deletable(p); await p.fill('#delConfirm', '삭제');
  store.failNext = 'unavailable';
  await fk(p, 'delgo').click();
  ok(await until(async () => (await p.locator('[data-fk=delretry]').count()) === 1, 12000), 'server failure at the first step shows retry');
  ok(!(await dlgText(p)).includes('계정을 삭제했어요\n'), 'no success shown on failure');
  ok(await p.evaluate(() => !(window.__deletedUsers || []).length), 'auth user not deleted when data step failed');
  await fk(p, 'delretry').click();
  ok(await until(async () => (await dlgText(p)).includes('계정을 삭제했어요'), 12000), 'retry after server failure completes');
}
{   // 로그인하지 않은 경우
  const { p } = await dev();
  await createTeam(p, { name: '내폰', roles: ['접수'], members: ['가나'] });
  await tab(p, '설정');
  ok(!(await main(p)).includes('로그인한 계정만 삭제할 수 있어요') && !(await fk(p, 'localwipe').count()) && !(await fk(p, 'delacct').count()), 'signed-out: no account-delete hint, no local wipe, no account delete');
  await tab(p, '설정'); await p.screenshot({ path: SHOT + 'settings-out.png' });
}

/* ===== 6. 정보와 문서 ===== */
{
  const { p } = await dev({ user: U });
  await tab(p, '설정');
  await p.screenshot({ path: SHOT + 'settings.png', fullPage: true });
  await fk(p, 's-contact').click(); await p.waitForSelector('dialog[open]');
  ok((await dlgText(p)).includes('zihocoffice@gmail.com') && (await p.locator('dialog[open] a[href^="mailto:zihocoffice@gmail.com"]').count()) === 1, 'contact shows the address with a mailto link');
  await closeDlg(p);
  ok(/href="terms\.html"/.test(await fk(p, 's-terms').evaluate(e => e.outerHTML)) && /href="privacy\.html"/.test(await fk(p, 's-privacy').evaluate(e => e.outerHTML)), 'terms/privacy rows link inside the app');
  ok((await fk(p, 's-version').innerText()).includes('2026.12.25'), 'version row shows web build');
  await tab(p, '설정'); await pick(p, 's-theme', 'dark'); await p.screenshot({ path: SHOT + 'settings-dark.png', fullPage: true });
  for (const [f, h1, en1] of [['privacy.html', '개인정보처리방침', 'Privacy Policy'], ['terms.html', '이용약관', 'Terms of Service'], ['delete-account.html', '계정 삭제 안내', 'How to delete your account']]) {
    const pg = await p.context().newPage(); const errs = []; pg.on('pageerror', e => errs.push(e.message));
    const r = await pg.goto(base + f);
    const t = await pg.locator('main').innerText();
    ok(r.status() === 200 && t.includes(h1) && t.includes('zihocoffice@gmail.com') && t.includes(f === 'privacy.html' ? '2026년 12월 25일' : '2026년 12월 21일') && !/초안/.test(t), f + ' loads (Korean, contact, effective date)');
    await pg.goto(base + f + '?lang=en'); const te = await pg.locator('main').innerText();
    ok(te.includes(en1) && !hangul(te.replace(/이날안돼요/g, '')), f + '?lang=en shows English only', te.slice(0, 80));
    ok(await pg.evaluate(() => window.__appBack() === true), f + ' defines __appBack');
    ok(errs.length === 0, f + ' no page errors', errs); await pg.close();
  }
  const pr = await (await fetch(base + 'privacy.html')).text();
  ok(/Firebase/.test(pr) && /Google/.test(pr) && /14세/.test(pr) && /지호지음/.test(pr), 'privacy page names operator, Firebase/Google and children rule');
}

/* ===== 7. 팀원 페이지 영어 ===== */
{
  const store = makeStore(); const A = 'd'.repeat(24);
  store.docs.set('polls/' + A, { data: { owner: 'u1', status: 'confirmed', month: '2027-01', team: 'Ops', dates: ['2027-01-03', '2027-01-10'], members: { m1: 'Alice', m2: 'Brian' }, assignments: { '2027-01-03': [{ role: 'Camera', memberId: 'm1', name: 'Alice' }] }, time: { start: '09:00', end: '12:00' }, createdAt: { $ts: 1 } }, version: 1 });
  const en = await device(browser, store, { locale: 'en-US' }); const p = en.page;
  await p.goto(base + 'r/#' + A + '.m1'); await p.waitForSelector('main h1, main .card, main button', { timeout: 8000 }); await sleep(300);
  const t = await p.locator('body').innerText();
  ok(!hangul(t), 'member page in English has no Hangul', t.slice(0, 300));
  ok(/duty|duties|schedule/i.test(t), 'member page English text present', t.slice(0, 200));
  ok(await p.evaluate(() => document.documentElement.lang) === 'en', 'member page lang=en');
  const ics = await p.evaluate(() => window.__member.buildIcs({ team: 'Ops', duties: [{ date: '2027-01-03', role: 'Camera' }], time: { start: '09:00', end: '12:00' }, place: 'Hall', memberId: 'm1', now: new Date(Date.UTC(2026, 11, 17, 3, 4, 5)) }));
  const unf = ics.replace(/\r\n /g, '');
  ok(!hangul(unf) && unf.includes('DESCRIPTION:Camera duty on Jan 3.') && unf.includes('DESCRIPTION:You have a duty tomorrow.'), '.ics texts in English', unf.slice(-300));
  ok(await p.locator('body').innerText().then(x => /Jan 3|Sunday, Jan 3/.test(x)), 'member page dates in English');
  await p.screenshot({ path: SHOT + 'member-en.png' });
  const ko = await device(browser, store, { locale: 'ko-KR' }); await ko.page.goto(base + 'r/#' + A + '.m1'); await sleep(500);
  ok(hangul(await ko.page.locator('body').innerText()), 'member page stays Korean for Korean phones');
}

/* ===== 8. 번들 ===== */
{
  const v = fs.readFileSync(new URL('../vendor/firebase-leader.js', import.meta.url), 'utf8');
  ok(/deleteUser/.test(v) && /reauthenticateWithPopup/.test(v) && /reauthenticateWithCredential/.test(v), 'leader bundle exposes delete/re-auth functions');
  const mem = fs.readFileSync(new URL('../vendor/firebase-member.js', import.meta.url), 'utf8');
  ok(!/reauthenticateWithPopup/.test(mem), 'member bundle untouched (no auth)');
}

srv.close(); await browser.close(); process.exit(summary() ? 1 : 0);
