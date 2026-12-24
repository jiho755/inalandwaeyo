// 한눈에 보기: 한 달 배정표 팝업, 이미지로 저장 (웹 내려받기, 앱 shareImage)
import fs from 'node:fs';
import { chromium, startServer, makeStore, device, createTeam, ok, summary, openDay, closeSheet } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], env: { ...process.env, LANG: 'C.UTF-8' } });   // 한글 내려받기 파일 이름이 깨지지 않게
const LONG = '남궁아름다운하늘별빛';
const ROLES = ['접수', '안내', '촬영', '자막', '음향'];
const MEMBERS = ['김서연', '이도윤', '박지우', '최민준', LONG, '강현우', '윤서아'];
const FAKE_NATIVE = () => {
  window.__nlog = []; window.__nreply = () => ({ ok: true }); const L = [];
  window.MateunjariNative = {
    postMessage(m) { const d = JSON.parse(m); window.__nlog.push(d); const r = window.__nreply(d); setTimeout(() => L.forEach(f => f({ data: JSON.stringify(Object.assign({ id: d.id }, r)) })), 0); },
    addEventListener(t, f) { if (t === 'message') L.push(f); }
  };
};
const APP_UA = v => 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/120 Mobile MateunjariApp/' + v;

async function open(o = {}, native = false) {
  const d = await device(browser, makeStore(), Object.assign({ w: 390, h: 844 }, o)), p = d.page;
  if (native) await d.ctx.addInitScript(FAKE_NATIVE);
  await p.goto(base); await p.waitForSelector('.tsw');
  await createTeam(p, { name: '미디어/팀', roles: ROLES, members: MEMBERS });
  await p.locator('nav button[data-tab=plan]').click();
  await p.locator('.cal-d').first().waitFor();
  await p.locator('main button', { hasText: /자동으로 채우기|Fill automatically/ }).first().click().catch(() => {});
  await p.evaluate(() => {
    const R = window.__rota, s = R.getState(), dates = R.monthDates(s, s.month);
    Object.assign(s.plan, R.autoAssign(s, s.month));
    // 첫 날은 안내 두 명, 음향 빈자리, 임시 멤버 한 명
    s.temps.push({ id: 'tmp_qqqqqqqqqqqq', name: '손님', month: s.month, dates: [dates[0]], roleIds: [s.roles[3].id] });
    s.needBy[dates[0]] = { [s.roles[1].id]: 2 };
    const m = i => ({ m: s.members[i].id, lock: true });
    s.plan[dates[0]] = { [s.roles[0].id]: [m(4)], [s.roles[1].id]: [m(1), m(2)], [s.roles[2].id]: [m(3)], [s.roles[3].id]: [{ m: 'tmp_qqqqqqqqqqqq', lock: true }], [s.roles[4].id]: [{ m: null, lock: false }] };
  });
  await redraw(p);
  return p;
}
const redraw = async p => { await p.locator('nav button[data-tab=settings]').click(); await p.locator('nav button[data-tab=plan]').click(); };
const btn = p => p.locator('button[data-fk=monthview]');
const save = p => p.locator('dialog[open] button[data-fk=mvsave]');
const toastText = p => p.locator('#toast').textContent();
const quiet = p => p.waitForFunction(() => !document.getElementById('toast').textContent);   // 앞선 안내가 사라질 때까지
const png = buf => ({ sig: buf.subarray(1, 4).toString(), w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) });

/* 웹: 밝은 모드와 어두운 모드 */
for (const mode of ['light', 'dark']) {
  const p = await open({ colorScheme: mode });
  ok(await btn(p).innerText() === '전체 일정 보기' && await btn(p).evaluate(e => e.classList.contains('ghost')), mode + ': secondary button');
  await quiet(p);
  await p.screenshot({ path: '/tmp/monthview-tab-' + mode + '.png' });
  await btn(p).click(); await p.waitForSelector('dialog[open]');
  ok(await p.locator('#dlgTitle').innerText() === '전체 일정 보기', mode + ': dialog title');
  const head = await p.locator('.mvtable thead th').allInnerTexts();
  ok(head.join() === ['날짜', ...ROLES].join(), mode + ': header matches roles', head);
  const dates = await p.evaluate(() => { const R = window.__rota, s = R.getState(); return R.monthDates(s, s.month); });
  ok(await p.locator('.mvtable tbody tr').count() === dates.length, mode + ': a row per date');
  const first = await p.locator('.mvtable tbody tr').first().locator('th,td').allInnerTexts();
  ok(/1월 3일\s*일/.test(first[0]) && first[1] === LONG && first[2].split('\n').join() === '이도윤,박지우' && first[3] === '최민준' && /^손님\s*임시$/.test(first[4]) && first[5] === '–', mode + ': names in the right cells', first);
  ok(await p.locator('.mvtable tbody th .dlab > .sun:first-child').count() === dates.length, mode + ': Sundays are red');
  const sc = await p.evaluate(() => { const w = document.querySelector('.mvwrap'); w.scrollLeft = 9999; const a = w.getBoundingClientRect(), th = document.querySelector('.mvtable tbody th').getBoundingClientRect(); const r = { over: w.scrollWidth > w.clientWidth, stick: Math.abs(th.left - a.left) <= 2, page: document.documentElement.scrollWidth }; w.scrollLeft = 0; return r; });
  ok(sc.over && sc.stick && sc.page <= 390, mode + ': table scrolls inside the dialog, date column stays', sc);
  await p.screenshot({ path: '/tmp/monthview-dialog-' + mode + '.png' });
  const [dl] = await Promise.all([p.waitForEvent('download'), save(p).click()]);
  ok(dl.suggestedFilename() === '미디어_팀-2027-01-배정표.png', mode + ': file name', dl.suggestedFilename());
  const file = '/tmp/monthview-image-' + mode + '.png'; await dl.saveAs(file);
  const info = png(fs.readFileSync(file));
  ok(info.sig === 'PNG' && info.w >= 1200 && info.h > 300, mode + ': crisp PNG', info);
  ok(await toastText(p) === '이미지를 저장했어요.' && await p.locator('dialog[open]').count() === 0, mode + ': toast after download');
  ok(p.errs.length === 0, mode + ': no errors', p.errs);
}

/* 배정표에서 역할을 삭제하면 한눈에 보기와 이미지에도 반영돼요 */
{
  const p = await open();
  const d0 = await p.evaluate(() => { const R = window.__rota, s = R.getState(); return R.monthDates(s, s.month)[0]; });
  const cell = async i => (await p.locator('.mvtable tbody tr').first().locator('td').nth(i).innerText()).trim();
  await openDay(p, d0);
  // 음향은 빈자리라 바로, 촬영은 최민준이 있어 물어보고 삭제돼요
  const rid = i => p.evaluate(i => window.__rota.getState().roles[i].id, i);
  await p.locator('button[data-fk="rrm:' + d0 + ':' + (await rid(4)) + '"]').click();
  await p.locator('button[data-fk="rrm:' + d0 + ':' + (await rid(2)) + '"]').click(); await p.locator('dialog[open] button.red').click();
  await closeSheet(p); await btn(p).click(); await p.waitForSelector('dialog[open] .mvtable');
  ok(await cell(2) === '' && await cell(4) === '' && await cell(0) === LONG, 'deleted roles are blank that day', [await cell(2), await cell(4)]);
  ok(await p.locator('.mvtable thead th').count() === 6, 'columns stay while other dates use the role');
  await p.screenshot({ path: '/tmp/monthview-off.png' });
  const [dl] = await Promise.all([p.waitForEvent('download'), save(p).click()]); await dl.saveAs('/tmp/monthview-off-image.png');
  // 이 달 내내 쓰지 않는 역할은 칸째 빠져요
  await p.evaluate(() => { const R = window.__rota, s = R.getState(); R.monthDates(s, s.month).forEach(d => { s.needBy[d] = Object.assign({}, s.needBy[d], { [s.roles[4].id]: 0 }); }); });
  await redraw(p); await btn(p).click(); await p.waitForSelector('dialog[open] .mvtable');
  ok((await p.locator('.mvtable thead th').allInnerTexts()).join() === ['날짜', ...ROLES.slice(0, 4)].join(), 'a role unused all month loses its column');
  ok(p.errs.length === 0, 'role off: no errors', p.errs);
}

/* 날짜가 없으면 버튼이 없어요 */
{
  const p = await open();
  await p.evaluate(() => { const s = window.__rota.getState(); s.weekdays = []; s.wdFrom = []; s.extra = {}; });
  await redraw(p);
  ok(await btn(p).count() === 0, 'hidden with no dates');
}

/* 영어 */
{
  const p = await open();
  await p.evaluate(() => window.__rota.setLang('en'));
  await p.evaluate(() => { const s = window.__rota.getState(); s.team = 'Media'; s.roles.forEach((r, i) => { r.name = 'Role' + i; }); s.members.forEach((m, i) => { m.name = 'Person' + i; }); s.temps[0].name = 'Visitor'; });
  await redraw(p);
  ok(await btn(p).innerText() === 'Full schedule', 'en: button');
  await btn(p).click(); await p.waitForSelector('dialog[open]');
  const text = await p.locator('dialog[open]').innerText();
  ok(!/[가-힣]/.test(text) && text.includes('Save as image') && text.includes('Date'), 'en: no Hangul in dialog', text);
  const [dl] = await Promise.all([p.waitForEvent('download'), save(p).click()]);
  await dl.saveAs('/tmp/monthview-image-en.png');
  ok(await toastText(p) === 'Image saved.', 'en: toast');
  ok((await p.evaluate(() => [...window.__rota.missingKeys || []])).length === 0, 'en: no missing keys');
}

/* 휴대폰 브라우저: 공유 창, 취소하면 아무 일 없고, 실패하면 내려받아요 */
{
  const p = await open({ touch: true });
  await p.evaluate(() => { window.__shared = []; window.__shareErr = null; navigator.canShare = () => true; navigator.share = d => { window.__shared.push({ n: d.files[0].name, type: d.files[0].type, title: d.title }); return window.__shareErr ? Promise.reject(Object.assign(new Error('x'), { name: window.__shareErr })) : Promise.resolve(); }; });
  let downloads = 0; p.on('download', () => downloads++);
  await quiet(p); await btn(p).click(); await save(p).click();
  const s = await p.evaluate(() => window.__shared);
  ok(s.length === 1 && s[0].n.endsWith('-배정표.png') && s[0].type === 'image/png' && s[0].title === '미디어/팀 · 2027년 1월 배정표', 'touch: native share sheet', s);
  await p.evaluate(() => { window.__shareErr = 'AbortError'; }); await save(p).click(); await p.waitForTimeout(400);
  ok(downloads === 0 && await p.locator('dialog[open]').count() === 1 && await toastText(p) === '', 'touch: cancel does nothing');
  await p.evaluate(() => { window.__shareErr = 'NotAllowedError'; });
  await Promise.all([p.waitForEvent('download'), save(p).click()]);
  ok(downloads === 1, 'touch: share failure falls back to download');
}

/* 안드로이드 앱 */
{
  const p = await open({ ua: APP_UA('1.3.3') }, true);
  const calls = () => p.evaluate(() => window.__nlog.filter(x => x.op === 'shareImage'));
  await quiet(p); await btn(p).click(); await save(p).click(); await p.waitForTimeout(200);
  const c = await calls();
  ok(c.length === 1 && c[0].name === '미디어_팀-2027-01-배정표.png' && /^iVBOR[A-Za-z0-9+/]+={0,2}$/.test(c[0].data), 'app: shareImage with name and base64', c.map(x => [x.name, x.data.slice(0, 20)]));
  ok(await p.locator('dialog[open]').count() === 1 && await toastText(p) === '', 'app: nothing extra on success');
  await p.evaluate(() => { window.__nreply = () => ({ ok: false, code: 'bad-request' }); });
  await save(p).click(); await p.waitForTimeout(200);
  ok(await toastText(p) === '앱을 새 버전으로 바꾸면 쓸 수 있어요.', 'app: unknown op shows update toast', await toastText(p));
}
{
  // 1.3.2 이하는 큰 메시지에 답하지 않아서 보내지 않고 바로 알려요
  const p = await open({ ua: APP_UA('1.3.2') }, true);
  await btn(p).click(); await save(p).click(); await p.waitForTimeout(200);
  ok(await toastText(p) === '앱을 새 버전으로 바꾸면 쓸 수 있어요.' && (await p.evaluate(() => window.__nlog.filter(x => x.op === 'shareImage').length)) === 0, 'old app: update toast, nothing sent');
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
