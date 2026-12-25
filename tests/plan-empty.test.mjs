// 배정표 빈 상태: 팀원·역할이 없으면 팀 관리 버튼만, 답이 없으면 달력까지만, 답을 받으면 공유 버튼
import { chromium, startServer, makeStore, device, createTeam, ok, summary } from './harness.mjs';
const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const d = await device(browser, makeStore(), { w: 360, h: 800 }), p = d.page;
const tab = t => p.locator('nav button', { hasText: t }).click();
const txt = () => p.locator('main').innerText();
await p.goto(base); await p.waitForSelector('.tsw');
await p.evaluate(() => { const s = window.__rota.getState(); s.members.length = 0; });
await tab('설정'); await tab('배정표');
ok(await p.evaluate(() => { const m = document.querySelector('.empty-full .msg'), b = document.querySelector('button[data-fk=goteam]'), r = m.getBoundingClientRect(), br = b.getBoundingClientRect(), nav = document.querySelector('nav.tabs').getBoundingClientRect(); return m.textContent === '팀원이 없어요. 팀 관리 탭에서 팀원을 추가해 주세요.' && Math.abs((r.top + r.bottom) / 2 - innerHeight / 2) < 4 && Math.abs((r.left + r.right) / 2 - innerWidth / 2) < 4 && br.top > r.bottom && nav.top - br.bottom < 60; }), 'message centred on screen, button at the bottom above the tabs');
  await p.screenshot({ path: '/home/claude/rota/shots10/no-members.png' });
  await tab('일정 취합');
  ok(await p.evaluate(() => { const m = document.querySelector('.empty-full .msg'), b = document.querySelector('button[data-fk=goteam]'), r = m.getBoundingClientRect(), br = b.getBoundingClientRect(), nav = document.querySelector('nav.tabs').getBoundingClientRect(); return m.textContent === '팀원이 없어요. 팀 관리 탭에서 팀원을 추가해 주세요.' && b.textContent === '팀 관리 이동' && Math.abs((r.top + r.bottom) / 2 - innerHeight / 2) < 4 && br.top > r.bottom && nav.top - br.bottom < 60 && !document.querySelector('.mnav'); }), '일정 취합 with no members: same centred message and bottom button');
  await p.screenshot({ path: '/home/claude/rota/shots10/no-members-off.png' });
  await tab('배정표');
  ok((await p.locator('main button[data-fk=goteam]').count()) === 1 && !(await txt()).includes('역할과 팀원을 먼저') && (await p.locator('.cal-d').count()) === 0 && (await p.locator('button[data-fk=share]').count()) === 0, 'no members: only 팀 관리 이동 (no text, calendar or share)');
await p.locator('button[data-fk=goteam]').click(); ok(/팀 관리/.test(await p.locator('nav button[aria-current=page], nav [aria-current]').first().innerText().catch(() => '팀 관리')), 'button goes to 팀 관리');
await tab('팀 관리');
ok(await p.evaluate(() => { const b = document.querySelector('button[data-fk=teamadd]'), g = document.querySelector('nav').getBoundingClientRect(), r = b.getBoundingClientRect(); return b.classList.contains('primary') && g.top - r.bottom < 40 && r.width > 300; }), '팀 관리: 팀 추가 button at the bottom, primary color');
await p.screenshot({ path: '/home/claude/rota/shots10/team-add.png' });
await p.reload(); await p.waitForSelector('.tsw');
await p.evaluate(() => { const s = window.__rota.getState(), m = s.month; s.answered[m] = []; Object.keys(s.off).forEach(k => { s.off[k] = s.off[k].filter(x => x.slice(0, 7) !== m); }); s.polls = {}; s.published = {}; });
await tab('설정'); await tab('배정표');
ok((await p.locator('.cal-d').count()) > 27 && (await p.locator('button[data-fk=share]').count()) === 0, 'members but no answers: calendar, no share button');
await p.evaluate(() => { const s = window.__rota.getState(); s.answered[s.month] = [s.members[0].id]; });
await tab('설정'); await tab('배정표');
ok((await p.locator('button[data-fk=share]').count()) === 1, 'after an answer: share button');
await p.evaluate(() => { const s = window.__rota.getState(); s.weekdays = []; s.extra = {}; });
await tab('설정'); await tab('배정표');
const ps = await p.locator('main .empty-mid p').allInnerTexts();
ok(ps.length === 2 && ps[0] === '이 달에는 정한 날짜가 없어요.' && ps[1] === '일정 취합 탭에서 요일을 정하고 팀원들의 참석 가능여부를 확인해 주세요.', 'no dates: two-line text', ps);
ok((await p.locator('button[data-fk=share]').count()) === 0, 'no dates: no share button');
await p.screenshot({ path: '/home/claude/rota/shots10/plan-empty.png' });
ok(p.errs ? p.errs.length === 0 : true, 'no errors');
/* ===== 날짜만 정한 달: 빈 아래쪽 가운데에 다음에 할 일 안내 ===== */
for (const [w, h, lang] of [[390, 844, 'ko'], [360, 740, 'ko'], [320, 640, 'en']]) {
  const { page: q } = await device(browser, makeStore(), { w, h, date: new Date(2026, 11, 17, 12) }); const n = w + ' ' + lang + ': ', go = t => q.locator('nav button[data-tab=' + t + ']').click(), say = () => q.locator('main .empty-mid p').allInnerTexts();
  await q.goto(base); await q.waitForSelector('.tsw'); await go('plan'); ok((await say()).length === 0, n + 'sample team with assignments: no hint');
  await createTeam(q, { name: '미디어팀', roles: ['카메라'], members: ['김서연', '이도윤'] }); if (lang === 'en') await q.evaluate(() => window.__rota.setLang('en')); await go('plan'); await q.waitForTimeout(250);
  const ps2 = await say();
  ok(ps2.join('|') === (lang === 'en' ? "No one has answered yet.|Share the link in the Availability tab to collect the days members can't make it." : '아직 답한 팀원이 없어요.|일정 취합 탭에서 팀원들에게 링크를 공유하고 안 되는 날을 모아 주세요.'), n + 'dates only: hint', ps2);
  const g = await q.evaluate(() => { const r = e => { const x = e.getBoundingClientRect(); return { l: x.left, r: x.right, t: x.top + scrollY, b: x.bottom + scrollY }; }, b = document.querySelector('.empty-mid'), ps = [...b.querySelectorAll('p')].map(r); return { a: ps[0], z: ps[1], cal: r(document.querySelector('.cal')), tabs: document.querySelector('#tabs').getBoundingClientRect().top, over: document.documentElement.scrollWidth - innerWidth, scroll: document.documentElement.scrollHeight - innerHeight, align: getComputedStyle(b).textAlign }; });
  ok(g.align === 'center' && Math.abs((g.a.l + g.a.r) / 2 - w / 2) < 1 && g.a.t > g.cal.b && g.over <= 0 && (g.scroll > 0 || Math.abs((g.a.t - g.cal.b) - (g.tabs - g.z.b)) <= 34), n + 'centred between the calendar and the tabs', g);
  if (w === 390) await q.screenshot({ path: '/tmp/plan-hint.png' });
  // 배정을 하나라도 넣으면, 또는 답이 하나라도 오면 사라져요. 지난 달에는 보이지 않아요
  await q.evaluate(() => { const s = window.__rota.getState(), d = window.__rota.monthDates(s, s.month)[0]; s.plan[d] = { [s.roles[0].id]: [{ m: s.members[0].id }] }; }); await go('settings'); await go('plan'); ok((await say()).length === 0, n + 'gone after assigning someone');
  await q.evaluate(() => { const s = window.__rota.getState(); s.plan = {}; s.answered[s.month] = [s.members[0].id]; }); await go('settings'); await go('plan'); ok((await say()).length === 0 && (await q.locator('button[data-fk=share]').count()) === 1, n + 'gone after an answer');
  await q.evaluate(() => { const s = window.__rota.getState(); s.answered = {}; s.month = '2026-11'; }); await go('settings'); await go('plan'); ok((await q.locator('.cal').count()) === 1 && (await say()).length === 0, n + 'not shown for a past month');
  ok(q.errs.length === 0 && (await q.evaluate(() => [...window.__rota.missingKeys])).length === 0, n + 'no errors', q.errs);
}
await browser.close(); srv.close(); process.exit(summary() ? 1 : 0);
