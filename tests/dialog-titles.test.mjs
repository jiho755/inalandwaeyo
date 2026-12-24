import { chromium, startServer, makeStore, device, ok, summary, createTeam, answerOne, openDay, closeSheet } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const d = await device(browser, makeStore(), { w: 360, h: 800, user: { uid: 'u1', email: 'a@example.com' } }), p = d.page;
await p.goto(base); await p.waitForSelector('.tsw');
const nav = async t => { await closeSheet(p); await p.locator('nav button', { hasText: t }).click(); };
const title = () => p.locator('dialog[open] #dlgTitle').innerText();
const lastText = () => p.evaluate(() => document.querySelector('dialog[open] .dlg-scroll').innerText.trim());
const close = async () => { await p.keyboard.press('Escape'); await p.waitForSelector('dialog[open]', { state: 'detached', timeout: 1000 }).catch(() => {}); };
// 누른 버튼의 글자 = 팝업 제목, 확인 팝업은 본문 끝이 묻는 문장
async function check(btn, label, question) {
  await btn.click(); await p.waitForSelector('dialog[open]');
  ok(await title() === label, label + ': title is the button label', await title());
  if (question) { const t = await lastText(); ok(t.endsWith(question) && t.split('?').length === 2, label + ': ends with one question', t); }
}
const row = fk => p.locator('button[data-fk="' + fk + '"]');

// 예시 팀
await check(row('reset'), '새로 시작', '새로 시작할까요?'); await close();
await createTeam(p, { name: '미디어팀', roles: ['접수'], members: ['김가', '이나'] });
await check(row('teamdel'), '팀 삭제', '미디어팀을 삭제할까요?'); await close();
await p.locator('button[data-fk^="medit:"]').first().click();
await check(row('mdel'), '팀원 삭제', '님을 삭제할까요?'); await close();
await p.locator('button[data-fk^="role:"]').first().click();
await check(p.locator('dialog[open] button[data-fk^="rdel:"]'), '역할 삭제', '접수 역할을 삭제할까요?'); await close();
await p.evaluate(() => { const s = window.__rota.getState(); s.temps.push({ id: 'tmp_qqqqqqqqqqqq', name: '손님', month: s.month, dates: [], roleIds: [s.roles[0].id] }); });
await nav('설정'); await nav('팀 관리'); if (await p.locator('.tcard').count()) await p.locator('.tcard').first().click();
await row('tedit:tmp_qqqqqqqqqqqq').click();
await check(row('tdel'), '임시 멤버 삭제', '손님님을 삭제할까요?'); await close();
await row('tedit:tmp_qqqqqqqqqqqq').click();
await check(row('tpromote'), '정식 팀원으로 바꾸기', '손님님을 정식 팀원으로 바꿀까요?'); await close();

// 배정표
await nav('배정표');
await openDay(p);
await check(p.locator('#sheet button[data-fk^="need:"]'), '인원 조정');
await check(row('needall'), '모든 날에 적용', '모든 날에 적용할까요?'); await close();
await closeSheet(p); await answerOne(p);
await check(row('share'), '배정결과 공유', '그래도 공유할까요?'); await close();

// 링크
await nav('일정 취합');
await p.waitForFunction(() => window.__rota.sync.ready);
await check(row('mklink'), '링크 만들기'); await close();
await check(row('dellink'), '링크 삭제', '링크를 삭제할까요?'); await close();

// 설정 줄
await nav('설정');
// 고르기는 아래에서 올라오는 시트로 열려요: 누른 줄의 글자 = 시트 제목
for (const [fk, label] of [['s-theme', '화면 모드'], ['s-font', '글자 크기'], ['s-start', '시작 화면'], ['s-lang', '언어']]) {
  await row(fk).click(); await p.waitForSelector('#sheet.on');
  const t = await p.locator('#sheet #shTitle').innerText();
  ok(t === label && !(await p.locator('dialog[open]').count()), label + ': title is the button label', t); await closeSheet(p);
}
for (const [fk, label] of [['s-contact', '문의하기'], ['s-lock', '앱 잠금'], ['logout', '로그아웃']]) { await check(row(fk), label); await close(); }
await check(row('delacct'), '계정 삭제', '계정을 삭제할까요?'); await close();

ok(!d.page.errs.filter(e => !/403|Failed to load/.test(e)).length, 'no errors', d.page.errs);
const bad = summary(); await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
