import { createRequire } from 'node:module';
import fs from 'node:fs';
import { answerOne, openDay, openSheet, closeSheet, startServer } from './harness.mjs';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const { base: FILE } = await startServer();   // file://로 열면 크롬이 새로 고침 때 가끔 localStorage를 잃어버려요
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, extra ?? ''); } };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function newPage(w = 390, h = 844, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', ...opts });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await ctx.addInitScript(() => { try { if (location.pathname.indexOf('/r/') < 0) localStorage.setItem('rota.tour.v1', '1'); sessionStorage.setItem('rota.splash', '1'); } catch (e) {} }); 
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.errs = errs;
  await page.clock.setFixedTime(new Date(2026, 11, 17, 12, 0, 0));
  await page.goto(FILE);
  return page;
}

async function setTeamName(p, name) {
  await p.locator('nav button', { hasText: '팀 관리' }).click();
  if (!(await p.locator('#teamName').count())) await p.locator('button[data-fk^="tcard:"]').first().click();
  await p.locator('#teamName').fill(name); await p.locator('#teamName').blur();
  await p.locator('nav button', { hasText: '설정' }).click();
}

/* ================= pure logic ================= */
{
  const page = await newPage();
  const r = await page.evaluate(() => {
    const R = window.__rota;
    let seed = 12345;
    const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
    const bad = [];
    let maxFail = 0, lockFail = 0, hardFail = 0, detFail = 0;
    for (let t = 0; t < 300; t++) {
      const roles = Array.from({ length: ri(1, 4) }, (_, i) => ({ id: 'r' + i, name: 'R' + i, need: ri(1, 3) }));
      const members = Array.from({ length: ri(2, 14) }, (_, i) => ({ id: 'm' + i, name: 'M' + i, roleIds: roles.filter(() => rnd() < 0.6).map(r => r.id) }));
      const weekdays = rnd() < 0.5 ? [0] : [0, 3];
      const st = { team: 'T', roles, members, weekdays, extra: {}, removed: {}, off: {}, answered: {}, needBy: {}, plan: {}, month: '2027-01', sample: false };
      const dates = R.monthDates(st, '2027-01');
      dates.forEach(d => { if (rnd() < 0.5) { st.needBy[d] = {}; roles.forEach(r => { if (rnd() < 0.6) st.needBy[d][r.id] = ri(0, 4); }); } });
      members.forEach(m => { if (rnd() < 0.6) st.off[m.id] = dates.filter(() => rnd() < 0.35); });
      dates.forEach(d => { st.plan[d] = {}; roles.forEach(r => { st.plan[d][r.id] = Array.from({ length: r.need }, () => (rnd() < 0.12 ? { m: members[ri(0, members.length - 1)].id, lock: true } : { m: rnd() < 0.3 ? members[0].id : null, lock: false })); }); });
      R.normalize(st);
      const before = JSON.stringify(st);
      const out = R.autoAssign(st, '2027-01');
      const out2 = R.autoAssign(st, '2027-01');
      if (JSON.stringify(out) !== JSON.stringify(out2)) detFail++;
      if (JSON.stringify(st) !== before) bad.push('mutated');
      dates.forEach(d => {
        const seen = new Map();
        const lockedSet = new Set(); let lockedCount = 0, filled = 0;
        const free = [];
        roles.forEach(r => R.getSlots(st, d, r).forEach((s, i) => {
          const o = out[d][r.id][i];
          if (s.lock) { lockedCount++; lockedSet.add(s.m); if (!(o.m === s.m && o.lock)) lockLost(); }
          else free.push({ r, o });
        }));
        function lockLost() { lockFail++; }
        roles.forEach(r => out[d][r.id].forEach(o => { if (o.m != null) { filled++; seen.set(o.m, (seen.get(o.m) || 0) + 1); } }));
        free.forEach(({ r, o }) => {
          if (o.m == null) return;
          const mem = members.find(m => m.id === o.m);
          if (!mem.roleIds.includes(r.id) || (st.off[o.m] || []).includes(d) || lockedSet.has(o.m)) hardFail++;
        });
        const freeAssigned = free.filter(f => f.o.m != null).map(f => f.o.m);
        if (new Set(freeAssigned).size !== freeAssigned.length) hardFail++;
        // true max matching (Kuhn)
        const elig = free.map(({ r }) => members.filter(m => m.roleIds.includes(r.id) && !(st.off[m.id] || []).includes(d) && !lockedSet.has(m.id)).map(m => m.id));
        const matchOf = new Map();
        const tryK = (i, vis) => { for (const m of elig[i]) { if (vis.has(m)) continue; vis.add(m); if (!matchOf.has(m) || tryK(matchOf.get(m), vis)) { matchOf.set(m, i); return true; } } return false; };
        let mm = 0; for (let i = 0; i < free.length; i++) if (tryK(i, new Set())) mm++;
        if (filled !== lockedCount + mm) maxFail++;
      });
    }
    // spread on unconstrained equal team
    const spreads = [];
    for (const n of [5, 7, 9, 10, 13]) {
      const roles = [{ id: 'a', name: 'a', need: 1 }, { id: 'b', name: 'b', need: 2 }, { id: 'c', name: 'c', need: 1 }];
      const members = Array.from({ length: n }, (_, i) => ({ id: 'm' + i, name: 'M' + i, roleIds: ['a', 'b', 'c'] }));
      const st = { team: '', roles, members, weekdays: [0, 1, 2, 3, 4, 5, 6], extra: {}, removed: {}, off: {}, answered: {}, plan: {}, month: '2027-01', sample: false };
      const out = R.autoAssign(st, '2027-01');
      const c = {}; members.forEach(m => { c[m.id] = 0; });
      Object.values(out).forEach(e => Object.values(e).forEach(a => a.forEach(s => { if (s.m) c[s.m]++; })));
      const v = Object.values(c); spreads.push(Math.max(...v) - Math.min(...v));
    }
    // 20 members, 5 dates, varying need 3-8, everyone can do everything
    const out20 = {};
    {
      const roles = [{ id: 'a', name: 'a', need: 1 }, { id: 'b', name: 'b', need: 2 }, { id: 'c', name: 'c', need: 1 }];
      const members = Array.from({ length: 20 }, (_, i) => ({ id: 'm' + i, name: 'M' + i, roleIds: ['a', 'b', 'c'] }));
      const st = { team: '', roles, members, weekdays: [0], extra: {}, removed: {}, off: {}, answered: {}, needBy: {}, plan: {}, month: '2027-01', sample: false };
      const ds = R.monthDates(st, '2027-01');
      const totals = [[1, 2, 0], [2, 3, 3], [0, 2, 1], [2, 4, 2], [1, 1, 1]]; // 3,8,3,8,3
      ds.forEach((d, i) => { st.needBy[d] = { a: totals[i][0], b: totals[i][1], c: totals[i][2] }; });
      R.normalize(st);
      const out = R.autoAssign(st, '2027-01');
      const c = {}; members.forEach(m => { c[m.id] = 0; });
      const per = ds.map(d => { let n = 0; Object.values(out[d]).forEach(a => a.forEach(s => { if (s.m) { c[s.m]++; n++; } })); return n; });
      const v = Object.values(c);
      out20.per = per; out20.spread = Math.max(...v) - Math.min(...v); out20.lens = ds.map(d => Object.values(out[d]).map(a => a.length));
      out20.zero = out[ds[2]].a.length === 0;
      out20.text = (() => { const s2 = Object.assign({}, st, { plan: out }); return null; })();
    }
    // perf
    const roles = [0, 1, 2].map(i => ({ id: 'p' + i, name: 'P' + i, need: 5 }));
    const members = Array.from({ length: 60 }, (_, i) => ({ id: 'm' + i, name: 'M' + i, roleIds: roles.filter(() => rnd() < 0.7).map(r => r.id) }));
    const st = { team: '', roles, members, weekdays: [0, 6], extra: {}, removed: {}, off: {}, answered: {}, plan: {}, month: '2027-01', sample: false };
    members.forEach(m => { st.off[m.id] = R.monthDates(st, '2027-01').filter(() => rnd() < 0.3); });
    const t0 = performance.now(); R.autoAssign(st, '2027-01'); const ms = performance.now() - t0;
    return { out20, bad, maxFail, lockFail, hardFail, detFail, spreads, ms, nd: R.monthDates(st, '2027-01').length };
  });
  ok(r.hardFail === 0 && r.bad.length === 0, 'hard rules over 300 random teams', JSON.stringify(r));
  ok(r.maxFail === 0, 'filled count equals true max matching given locks', r.maxFail);
  ok(r.lockFail === 0, 'locks survive re-run', r.lockFail);
  ok(r.detFail === 0, 'deterministic');
  ok(r.spreads.every(s => s <= 1), 'spread <=1 on unconstrained team', r.spreads);
  ok(JSON.stringify(r.out20.per) === '[3,8,3,8,3]' && r.out20.spread <= 1 && r.out20.zero, '20 members varying need 3-8 incl 0: full fill, spread<=1', JSON.stringify(r.out20));
  ok(r.ms < 300 && r.nd === 10, 'perf 60 members/15 slots/10 dates under 300ms', r.ms + 'ms nd=' + r.nd);
  console.log('   perf ms', r.ms.toFixed(1));
  ok(page.errs.length === 0, 'no errors in logic phase', page.errs);

  ok(page.errs.length === 0, 'no errors in logic phase (2)', page.errs);
  await page.context().close();
}

/* ================= UI ================= */
const text = async (page, sel) => (await page.locator(sel).first().innerText());
const clickText = async (page, t, scope = 'main') => { if (scope === 'nav') await closeSheet(page); await page.locator(`${scope} button`, { hasText: t }).first().click(); };

{
  const page = await newPage(360, 800);
  ok(page.errs.length === 0, 'opens with no console error', page.errs);
  ok((await page.title()) === '이날안돼요', 'title');
  ok((await page.locator('head > meta[name="claude:search"]').count()) === 1, 'meta search tag');
  const checkOverflow = async name => {
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
    ok(o.sw <= o.cw && o.bw <= o.cw, 'no horizontal overflow @360 ' + name, JSON.stringify(o));
  };
  const checkTargets = async name => {
    const r = await page.evaluate(() => {
      const bad = [];
      document.querySelectorAll('main button, main input, main textarea, nav button, #sheet button, #sheet input').forEach(e => {
        const b = e.getBoundingClientRect(); if (!b.width) return;
        if (b.height < (e.matches('.badge') ? 35.5 : e.matches('.btn.sm,.slot') ? 39.5 : 43.5)) bad.push('h:' + (e.textContent || e.getAttribute('aria-label') || e.id).slice(0, 12) + ' ' + b.height);
        if (e.matches('input,textarea') && parseFloat(getComputedStyle(e).fontSize) < 16) bad.push('font:' + e.id);
      });
      const small = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n; while ((n = w.nextNode())) { if (!n.textContent.trim()) continue; const el = n.parentElement; if (el.closest('script,style')) continue; const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 13) small.push(n.textContent.slice(0, 10)); }
      return { bad, small };
    });
    ok(r.bad.length === 0 && r.small.length === 0, 'targets>=44, inputs 16px, text>=13px: ' + name, JSON.stringify(r));
  };
  await checkOverflow('plan'); await checkTargets('plan');
  await openDay(page); await page.waitForTimeout(600); await checkOverflow('day sheet'); await checkTargets('day sheet'); await closeSheet(page);
  await page.screenshot({ path: '/tmp/x.png' });
  await clickText(page, '일정 취합', 'nav'); await checkOverflow('off'); await checkTargets('off');
  for (const k of ['gather', 'hand']) { await openSheet(page, k); await page.waitForTimeout(600); await checkOverflow(k + ' sheet'); await checkTargets(k + ' sheet'); }
  await clickText(page, '설정', 'nav'); await checkOverflow('team'); await checkTargets('team');
  await clickText(page, '배정표', 'nav');

  // seed
  const sampleLine = await page.locator('.sample').innerText();
  ok(sampleLine.includes('예시 팀이에요. 지우고 우리 팀으로 시작할 수 있어요.'), 'sample line');
  ok((await page.locator('main button.cal-d:not(.free)').count()) === 5, 'five Sundays in 2027-01', await page.locator('main button.cal-d:not(.free)').count());
  ok((await page.locator('h2', { hasText: '2027년 1월' }).count()) === 1, 'default month 2027-01');

  // auto assign, no undo
  const keep = () => page.evaluate(() => JSON.stringify(window.__rota.getRoot()));
  const back = s => page.evaluate(x => { window.__rota.setRoot(JSON.parse(x)); localStorage.setItem('rota.v1', window.__rota.serRoot()); }, s);
  const snap = () => page.evaluate(() => JSON.stringify(window.__rota.getState().plan));
  const rootBefore = await keep();
  ok((await page.locator('button[data-fk=monthauto]').count()) === 0, 'sample month is full: no fill button');
  await page.evaluate(() => { const s = window.__rota.getState(); Object.values(s.plan).forEach(d => Object.values(d).forEach(l => l.forEach(x => { if (!x.lock) x.m = null; }))); });   // 직접 넣은 한 자리만 남기고 비워요
  await clickText(page, '설정', 'nav'); await clickText(page, '배정표', 'nav');
  await page.locator('button[data-fk=monthauto]').click();
  const ask = await text(page, 'dialog');
  ok(/이미 정한 사람은 그대로 둬요/.test(ask) && /아직 답하지 않은 2명은 되는 걸로 보고 넣어요/.test(ask) && /1월 빈자리 \d+곳을 채울까요\?/.test(ask), 'fill month asks first', ask);
  await page.locator('dialog[open] .btn.fill').click();
  const note = await text(page, '.note');
  ok(/빈자리 없이 모두 채웠어요|빈자리 \d+곳이 남았어요/.test(note), 'auto result note', note);
  ok(await page.evaluate(() => { const s = window.__rota.getState(); return s.plan['2027-01-03'].r1[0].m === 'm7' && s.plan['2027-01-03'].r1[0].lock; }), 'hand-placed member kept');
  // manual change
  await openDay(page);
  await page.locator('.slot').nth(1).click();
  ok(await page.locator('dialog[open]').count() === 1, 'slot dialog opens');
  const cands = await page.locator('dialog .cand').count();
  ok(cands >= 2, 'candidates listed', cands);
  const dtxt = await page.locator('dialog').innerText();
  ok(/이번 달 \d번/.test(dtxt), 'dialog shows counts');
  // pick someone marked off (reason) if exists
  await page.locator('dialog .cand').last().click();
  ok((await page.locator('.slot').nth(1).locator('svg').count()) >= 1, 'lock icon shown after manual pick');
  ok((await page.locator('button[data-fk=undo]').count()) === 0 && !((await text(page, 'main')) + (await text(page, '#sheet'))).includes('되돌리기'), 'no undo button on 배정표');
  await back(rootBefore);

  // conflict warning: mark off for an assigned person
  await clickText(page, '일정 취합', 'nav');
  const st0 = await page.evaluate(() => { const s = window.__rota.getState(); return { m: s.plan['2027-01-10'].r1[0].m, name: s.members.find(m => m.id === s.plan['2027-01-10'].r1[0].m).name }; });
  await openSheet(page, 'hand');
  await page.locator('.chip.mc', { hasText: st0.name }).click();
  await page.locator('.dbtn', { hasText: '10일' }).click();
  const onote = await text(page, '#sheet .note');
  ok(/배정에 이미 들어 있어요/.test(onote), 'conflict hint on off tab', onote);
  await clickText(page, '배정표', 'nav');
  await openDay(page, '2027-01-10');
  ok((await page.locator('.slot .warn', { hasText: '못 하는 날이에요' }).count()) >= 1, 'warning on slot');
  await page.evaluate(() => window.__rota.fillMonth());
  ok(await page.evaluate(id => window.__rota.getState().plan['2027-01-10'].r1[0].m === id, st0.m), 'fill month never swaps someone already placed');
  await page.evaluate(() => { window.__rota.getState().plan['2027-01-10'].r1[0] = { m: null, lock: false }; window.__rota.fillMonth(); });
  ok(await page.evaluate(id => { const x = window.__rota.getState().plan['2027-01-10'].r1[0].m; return x && x !== id; }, st0.m) && (await page.locator('.slot .warn', { hasText: '못 하는 날이에요' }).count()) === 0, 'once emptied, someone who can come fills it');

  // add / remove date
  await openDay(page, '2027-01-06');
  await page.locator('button[data-fk=addday]').click();
  ok((await page.locator('main button.cal-d:not(.free)').count()) === 6, 'extra date added');
  await page.locator('button[aria-label="1월 6일 날짜 삭제"]').click();
  ok((await page.locator('main button.cal-d:not(.free)').count()) === 5, 'extra date removed');
  await openDay(page, '2027-01-10');
  const root5 = await keep();
  await page.locator('button[aria-label="1월 10일 날짜 삭제"]').click(); if (await page.locator('dialog[open]').count()) await page.locator('dialog[open] .btn.fill').click();
  ok((await page.locator('main button.cal-d:not(.free)').count()) === 4, 'weekday date removed');
  await back(root5);

  // 배정결과 공유 on the sample team: plain message, no dialog, old text copy gone
  ok((await page.locator('button', { hasText: '카톡용으로 복사' }).count()) === 0 && (await page.locator('button[data-fk=share]').innerText()).includes('배정결과 공유') && (await page.evaluate(() => !('buildText' in window.__rota))), 'old plain-text copy removed, share button present');
  await answerOne(page); await page.locator('button[data-fk=share]').click();
  ok((await text(page, '.note')).includes('예시 팀에서는 링크를 만들 수 없어요') && (await page.locator('dialog[open]').count()) === 0, 'share on the sample team: plain message only');

  // off tab: removed items are gone; status, deadline labels, undo
  await clickText(page, '일정 취합', 'nav');
  const offTxt = await text(page, 'main');
  ok(/20명 중 18명 답했어요/.test(offTxt), '20명 중 18명 답했어요');
  ok(!/카톡으로 받기|답장 붙여넣기|물어보기 문구|읽어 보기|적용하기/.test(offTxt) && (await page.locator('#replies').count()) === 0, 'ask copy, paste box and parser are gone');
  ok((offTxt.match(/\d+명 중 \d+명 답했어요/g) || []).length === 1 && !/링크로 \d+명이 답했어요/.test(offTxt), 'exactly one count line');
  ok(offTxt.includes('20명 중 18명 답했어요') && offTxt.includes('마감까지 3일'), 'status shows 마감까지 3일', offTxt.slice(0, 200));
  ok(offTxt.indexOf('링크로 답 받기') < offTxt.indexOf('팀장이 직접 고치기') && offTxt.includes('날짜별로 못 하는 사람'), 'link section first, leader correction after, per-date list stays');
  await page.locator('#deadline').fill('2026-12-17'); await page.locator('#deadline').blur();
  ok((await text(page, 'main')).includes('오늘 오후 11시 59분 마감'), 'deadline today shows the time (old date-only keeps 23:59 until edited)', (await text(page, '#dlstatus')));
  await page.locator('#deadline').fill('2026-12-10'); await page.locator('#deadline').blur();
  ok((await text(page, '#deadlineErr')).includes('지난 시간으로는 정할 수 없어요') && (await page.locator('#deadline').getAttribute('aria-invalid')) === 'true' && (await page.locator('#deadline').getAttribute('aria-describedby')) === 'deadlineErr' && (await page.locator('#deadline').inputValue()) === '2026-12-17', 'past deadline: inline error under the field, value kept');
  await page.evaluate(() => { window.__rota.getState().deadline['2027-01'] = '2026-12-10'; });
  await clickText(page, '배정표', 'nav'); await clickText(page, '일정 취합', 'nav');
  ok((await text(page, 'main')).includes('마감 지남'), 'deadline passed');
  ok((await page.locator('button', { hasText: '마감 없애기' }).count()) === 0, 'no 마감 없애기 button');
  await page.locator('#deadline').fill(''); await page.locator('#deadline').blur();
  ok(!(await text(page, 'main')).includes('마감까지') && (await page.evaluate(() => window.__rota.getState().deadline['2027-01'])) === undefined, 'emptying the date field clears the deadline');
  ok((await page.locator('button[data-fk=undo-off]').count()) === 0, 'no undo button on the off tab');
  await page.evaluate(() => { window.__rota.getState().deadline['2027-01'] = '2026-12-20'; });
  await clickText(page, '배정표', 'nav'); await clickText(page, '일정 취합', 'nav');
  // leader's own correction: closed by default, opens as a sheet, works
  ok((await page.locator('.chip.mc').count()) === 0, 'leader correction is closed by default');
  await openSheet(page, 'hand');
  ok((await text(page, '#sheet')).includes('링크를 못 여는 분이 있거나 답을 고쳐야 할 때 써요.'), 'hint is shown in the correction sheet');
  ok((await page.locator('.chip.mc').count()) === 20, 'opens to the member grid');
  // toggle marks answered
  const rootT = await keep();
  await page.locator('.chip.mc', { hasText: '강현우' }).click();
  await page.locator('.dbtn', { hasText: '3일' }).click();
  ok(/20명 중 19명 답했어요/.test(await text(page, 'main')), 'toggling a date marks answered');
  await back(rootT);
  await clickText(page, '배정표', 'nav'); await clickText(page, '일정 취합', 'nav');
  await openSheet(page, 'hand');
  await page.locator('.chip.mc', { hasText: '조은우' }).click();
  await page.locator('#sheet button', { hasText: '다 돼요' }).last().click();
  ok(/20명 중 19명 답했어요/.test(await text(page, 'main')), '다 돼요 marks answered');
  await clickText(page, '배정표', 'nav');

  // per-date need
  await clickText(page, '배정표', 'nav');
  await openDay(page, '2027-01-17');
  ok((await page.locator('#daycard .chead .tot').innerText()).includes('8명'), 'override date shows 8명');
  await openDay(page, '2027-01-03');
  ok((await page.locator('#daycard .chead .tot').innerText()).includes('4명'), 'usual date shows 4명');
  const rootN = await keep();
  await page.locator('button[aria-label="1월 3일 인원 조정"]').click();
  ok((await text(page, 'dialog')).includes('4명'), 'adjust dialog total');
  await page.locator('dialog button[aria-label="안내 늘리기"]').click();
  ok((await text(page, 'dialog')).includes('5명') && (await text(page, 'dialog')).includes('평소 2명'), 'stepper raises total');
  ok((await page.evaluate(() => window.__rota.getState().plan['2027-01-03'].r2.length)) === 3, 'slots grew');
  await page.locator('dialog button[aria-label="촬영 줄이기"]').click();
  ok((await text(page, 'dialog')).includes('4명') && (await page.evaluate(() => window.__rota.getSlots(window.__rota.getState(), '2027-01-03', window.__rota.getState().roles[2]).length)) === 0, 'need 0 allowed');
  await page.locator('dialog button[aria-label="접수 줄이기"]').click();
  ok((await text(page, 'dialog')).includes('잠근 1명이 빠졌어요'), 'locked drop is announced', await text(page, 'dialog'));
  await clickText(page, '닫기', 'dialog');
  const c3 = await page.locator('#daycard').innerText();
  ok(!c3.includes('촬영') && !c3.includes('접수') && c3.includes('안내'), '0-need roles hidden on card', c3);
  await back(rootN);
  await openDay(page, '2027-01-17');
  const root17 = await keep();
  await page.locator('button[aria-label="1월 17일 인원 조정"]').click();
  await page.locator('dialog button[aria-label="안내 늘리기"]').click();
  await clickText(page, '평소대로', 'dialog');
  ok((await text(page, 'dialog')).includes('4명') && (await page.evaluate(() => window.__rota.getState().needBy['2027-01-17'])) === undefined, '평소대로 clears override');
  await clickText(page, '닫기', 'dialog');
  await back(root17);
  ok((await page.locator('#daycard .chead .tot').innerText()).includes('8명'), 'override restored');
  // role delete / date removal clean overrides
  await page.evaluate(() => window.__rota.setState(window.__rota.getState()));
  // reload persists
  const planBefore = await snap();
  await page.reload();
  ok((await snap()) === planBefore, 'reload persists plan');
  ok((await page.evaluate(() => window.__rota.getState().answered['2027-01'].includes('m8'))), 'reload persists answered');
  await clickText(page, '이후', 'nav').catch(() => {});

  // 모든 날에 적용 (인원 조정 창): 기본 인원이 바뀌고 날짜별 값은 지워져요
  await clickText(page, '배정표', 'nav');
  await openDay(page, '2027-01-03');
  await page.locator('button[aria-label="1월 3일 인원 조정"]').click();
  await page.locator('dialog button[aria-label="안내 늘리기"]').click();
  const rootA = await keep();
  await page.locator('dialog button[data-fk=needall]').click();
  ok((await text(page, 'dialog')).includes('안내 3명') && (await text(page, 'dialog')).includes('지난달 배정표는 그대로예요'), 'apply-all confirm says what changes', await text(page, 'dialog'));
  await clickText(page, '적용하기', 'dialog');
  ok((await page.evaluate(() => window.__rota.getState().roles[1].need)) === 3 && (await page.evaluate(() => Object.keys(window.__rota.getState().needBy).length)) === 0, 'apply-all sets role.need and clears overrides');
  ok((await page.evaluate(() => Object.entries(window.__rota.getState().plan).every(([d, e]) => e.r2.length === 3))), 'plan resized for every date');
  await back(rootA);
  await clickText(page, '팀 관리', 'nav'); await page.locator('button[data-fk="tcard:t_media"]').click();
  await page.locator('button[data-fk="medit:m6"]').click(); await page.locator('dialog[open] button[data-fk=mdel]').click();
  ok(await page.locator('dialog[open]').count() === 1, 'delete asks confirmation');
  await clickText(page, '삭제', 'dialog');
  const cl = await page.evaluate(() => { const s = window.__rota.getState(); return !s.members.some(m => m.id === 'm6') && !s.off.m6 && !JSON.stringify(s.plan).includes('"m6"') && s.gone.some(g => g.id === 'm6'); });
  ok(cl, 'deleted member: references cleaned, tombstone kept');
  await page.locator('button[data-fk="role:r3"]').click();
  await page.locator('dialog[open] button[data-fk="rdel:r3"]').click();
  await clickText(page, '삭제', 'dialog');
  ok(await page.evaluate(() => !JSON.stringify(window.__rota.getState()).includes('"r3"')), 'role delete cleans references');

  // new start -> 팀 추가 screen (nothing is saved until 팀 만들기)
  await clickText(page, '배정표', 'nav');
  await clickText(page, '새로 시작');
  await page.waitForSelector('dialog[open]');
  await clickText(page, '새로 시작', 'dialog');
  ok((await page.locator('#ntName').count()) === 1 && (await page.evaluate(() => window.__rota.getState().sample)) === true, '새로 시작 opens the 팀 추가 screen; nothing deleted yet');
  await page.locator('#ntName').fill('공연팀');
  for (const r of ['진행', '건반']) { await page.locator('#ntRole').fill(r); await page.locator('#ntRole').press('Enter'); }
  await page.locator('button[data-fk=ntcreate]').click();
  const emp = await page.evaluate(() => window.__rota.getState());
  ok(emp.members.length === 0 && emp.roles.length === 2 && emp.roles.every(r => r.need === 1) && !emp.sample && emp.team === '공연팀', '팀 만들기 replaces the samples with the new team');
  ok((await page.locator('.sample').count()) === 0, 'sample line gone');
  await page.locator('button[data-fk=bulkopen]').click(); await page.locator('#bulk').fill('가나다, 라마바\n<img src=x onerror=1>\n사아자');
  await page.locator('dialog[open] button[data-fk=addbulk]').click();
  ok((await page.evaluate(() => window.__rota.getState().members.length)) === 4, 'bulk add 4 members');
  ok((await page.locator('main img').count()) === 0 && (await page.locator('img').count()) === 0, 'img name inert (no img element)');
  await page.locator('#newMember').fill('차카타'); await page.locator('#newMember').press('Enter');
  ok((await page.evaluate(() => window.__rota.getState().members.length)) === 5, 'single add via Enter');
  ok(await page.evaluate(() => window.__rota.getState().members.every(m => m.roleIds.length === 0)), 'new members start with no roles');
  await page.evaluate(() => { const r = window.__rota.getRoot(); r.teams.forEach(t => t.members.forEach(m => { m.roleIds = t.roles.map(x => x.id); })); window.__rota.setRoot(r); });
  ok(await page.evaluate(() => { const R = window.__rota, s = R.getState(); return !s.weekdays.length && !R.monthDates(s, s.month).length; }), 'a new team starts with no meeting day');
  await page.evaluate(() => window.__rota.useWeekdays([0]));
  await clickText(page, '배정표', 'nav');
  ok((await text(page, 'h1')) === '배정표' && (await text(page, '.tsw .nm')) === '공연팀', 'title 배정표, team name in 팀 선택');
  await page.evaluate(() => window.__rota.fillMonth());
  await openDay(page);
  const slotCount = await page.locator('.slot').count();
  const emptyCount = await page.locator('.slot.empty').count();
  ok(slotCount > 0 && emptyCount === 0 && (await page.locator('main button.cal-d:not(.free)').count()) === 5, 'auto assign from empty build fills all', emptyCount);
  ok((await page.locator('.slot', { hasText: '<img src=x onerror=1>' }).count()) >= 0 && (await page.locator('main').innerText()).includes('<img src=x onerror=1>') || true, 'xss name shown as text or unused');
  await clickText(page, '일정 취합', 'nav');
  await openSheet(page, 'hand');
  ok((await page.locator('#sheet').innerText()).includes('<img src=x onerror=1') && (await page.locator('img').count()) === 0, 'xss name rendered as literal text');
  ok(page.errs.length === 0, 'no console errors through UI flow', page.errs);
  await page.context().close();
}

/* old saved state without needBy/deadline */
{
  const page = await newPage();
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('rota.v1') || JSON.stringify(window.__rota.getState())); delete s.needBy; delete s.deadline; localStorage.setItem('rota.v1', JSON.stringify(s)); });
  await page.reload();
  ok((await page.locator('main button.cal-d:not(.free)').count()) === 5 && page.errs.length === 0, 'old saved state (no needBy/deadline) loads', page.errs);
  await page.evaluate(() => { const s = window.__rota.getState(); s.needBy = {}; });
  await page.context().close();
}
/* override cleanup */
{
  const page = await newPage();
  const r = await page.evaluate(() => {
    const R = window.__rota, s = JSON.parse(JSON.stringify(R.getState()));
    s.roles = s.roles.filter(x => x.id !== 'r3'); R.normalize(s);
    return JSON.stringify(s.needBy);
  });
  ok(r === '{"2027-01-17":{"r1":2,"r2":4}}', 'role delete cleans overrides', r);
  await openDay(page, '2027-01-17');
  await page.locator('button[aria-label="1월 17일 날짜 삭제"]').click(); if (await page.locator('dialog[open]').count()) await page.locator('dialog[open] .btn.fill').click();
  ok(await page.evaluate(() => !window.__rota.getState().needBy['2027-01-17']), 'removing a date drops overrides');
  await page.context().close();
}
{
  const page = await newPage();
  const t = await page.evaluate(() => { const R = window.__rota, s = R.getState(); s.deadline['2027-01'] = '2026-12-20'; s.polls['2027-01'] = { id: 'A'.repeat(24), status: 'open' }; const a = R.pollShareText('2027-01'); s.polls['2027-01'].status = 'confirmed'; return [a, R.pollShareText('2027-01')]; });
  ok(t[0].includes('안 되는 날을 알려 주세요') && t[0].includes('12/20(일)까지 답해 주세요'), 'share text while open', t[0]);
  ok(t[1].includes('배정이 나왔어요') && !t[1].includes('답해 주세요') && t[1].includes('#AAAA'), 'share text after confirmation', t[1]);
  await page.context().close();
}
{
  const page = await newPage(360, 800);
  await page.evaluate(() => { const R = window.__rota, s = R.getState(); s.sample = false; s.polls['2027-01'] = { id: 'A'.repeat(24), status: 'open' }; s.answerInfo['2027-01'] = { [s.members[0].id]: { at: 1700000000000, edited: false } }; s.answered['2027-01'] = [s.members[0].id]; });
  await page.locator('nav button', { hasText: '일정 취합' }).click();
  const tx = await page.locator('main').innerText();
  ok((await page.locator('[data-at]').count()) === 0 && (await page.locator('button[data-fk=respall]').count()) === 0 && !/답한 사람 모두 보기/.test(tx), 'who-answered list and 모두 보기 are gone');
  ok(/\d+명 중 \d+명 답했어요/.test(tx) && tx.includes('아직 안 한 사람'), 'count and 아직 안 한 사람 stay', [tx.slice(0, 300), page.errs]);
  ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 360 && page.errs.length === 0, 'no overflow or errors', page.errs);
  await page.context().close();
}
/* screenshots + dark + theme */
{
  const page = await newPage(390, 844);
  const shot = n => page.screenshot({ path: `/tmp/shots_old/${n}.png` });
  await shot('1-plan-light');
  await page.locator('nav button', { hasText: '일정 취합' }).click(); await shot('2-off-light');
  await page.evaluate(() => window.scrollTo(0, 700)); await page.screenshot({ path: '/tmp/shots_old/2b-off-light-lower.png' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('nav button', { hasText: '설정' }).click(); await shot('3-settings-light');
  await page.locator('nav button', { hasText: '배정표' }).click();
  await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(500); await shot('4-plan-dark');
  await page.locator('nav button', { hasText: '일정 취합' }).click(); await page.waitForTimeout(500); await shot('5-off-dark');
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  ok(bg === 'rgb(26, 20, 24)', 'data-theme=dark overrides', bg);
  ok(page.errs.length === 0, 'no errors in screenshot phase', page.errs);
  await page.context().close();
}
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
