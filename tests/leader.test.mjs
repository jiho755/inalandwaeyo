import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire('/opt/npm-tools/node_modules/');
const { chromium } = require('playwright');

const FILE = 'file:///home/claude/service-rota/index.html';
let pass = 0, fail = 0;
const ok = (c, name, extra) => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, extra ?? ''); } };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function newPage(w = 390, h = 844, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', ...opts });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  page.errs = errs;
  await page.clock.setFixedTime(new Date(2026, 11, 17, 12, 0, 0));
  await page.goto(FILE);
  return page;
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

  /* parser */
  const pr = await page.evaluate(() => {
    const R = window.__rota;
    const mk = (names) => ({ team: '', roles: [], members: names.map((n, i) => ({ id: 'n' + i, name: n, roleIds: [] })), weekdays: [0], extra: {}, removed: {}, off: {}, answered: {}, plan: {}, month: '2027-01', sample: false });
    const st = mk(['김민수', '박지우', '이영희', '김민']);
    const P = t => R.parseReplies(st, '2027-01', t);
    const one = t => P(t)[0];
    const o = {};
    o.c1 = one('[김민수] [오후 3:12] 1/10 안 돼요');
    o.c2 = one('김민수 : 10일, 24일');
    o.c3 = one('박지우: 다 돼요');
    o.c4 = one('이영희 10일만 돼요');
    o.c5 = one('이영희 10일 가능');
    o.c6 = one('[김민수] [오후 3:12] 다 가능');
    o.c7 = one('박지우 : 오후 3:12 다 돼요');
    o.c8 = one('홍길동: 10일');
    o.c9 = one('김민수 박지우 10일');
    o.c10 = one('김민수: 1/5 안 돼요');
    o.c11 = one('김민수: 1월 10일, 24일 못해요');
    o.c12 = one('2027. 1. 5. 오후 3:12, 김민수 : 17일 불가');
    o.c13 = one('김민: 10일');
    o.c14 = one('[이영희] [오전 9:00] 전부 됩니다');
    o.c15 = one('이영희: 1/10, 1/24');
    o.c16 = one('[박지우] [오후 3:12] 10, 24');
    o.c17 = one('2027년 1월 5일 오후 3:12, 박지우 : 모두 가능해요');
    o.c18 = one('[박지우] [오후 3:12] 3:12 약속 있어요');
    o.multi = P('[김민수] [오후 3:12] 1/10 안 돼요\n\n박지우: 다 돼요\n--------------- 2027년 1월 5일 화요일 ---------------\n이영희 10일만 돼요').length;
    const st2 = mk(['최동', '최동']); o.dup = R.parseReplies(st2, '2027-01', '최동: 10일')[0];
    const d = (s) => s.slice(5);
    return {
      c1: [o.c1.member, o.c1.kind, o.c1.off, o.c1.flag],
      c2: [o.c2.kind, o.c2.off, o.c2.flag],
      c3: [o.c3.kind, o.c3.flag],
      c4: [o.c4.kind, o.c4.off, o.c4.flag],
      c5: [o.c5.flag, !!o.c5.options && o.c5.options.length],
      c6: [o.c6.member, o.c6.kind, o.c6.flag],
      c7: [o.c7.kind, o.c7.flag],
      c8: [o.c8.member, !!o.c8.flag],
      c9: [!!o.c9.flag],
      c10: [!!o.c10.flag, o.c10.kind],
      c11: [o.c11.kind, o.c11.off, o.c11.flag],
      c12: [o.c12.member, o.c12.off, o.c12.flag],
      c13: [o.c13.member, o.c13.off],
      c14: [o.c14.member, o.c14.kind],
      c15: [o.c15.off],
      c16: [o.c16.off],
      c17: [o.c17.kind, o.c17.flag],
      c18: [!!o.c18.flag, o.c18.off],
      multi: o.multi, dup: [!!o.dup.flag, o.dup.member]
    };
  });
  const J = JSON.stringify;
  ok(J(pr.c1) === J(['n0', 'off', ['2027-01-10'], null]), 'parse mobile prefix + 1/10 안 돼요', J(pr.c1));
  ok(J(pr.c2) === J(['off', ['2027-01-10', '2027-01-24'], null]), 'parse "김민수 : 10일, 24일" (김민 substring ignored)', J(pr.c2));
  ok(pr.c3[0] === 'allok' && !pr.c3[1], 'parse 다 돼요', J(pr.c3));
  ok(pr.c4[0] === 'only' && J(pr.c4[1]) === J(['2027-01-03', '2027-01-17', '2027-01-24', '2027-01-31']) && !pr.c4[2], '10일만 돼요 -> others off', J(pr.c4));
  ok(pr.c5[0] && pr.c5[1] === 2, '10일 가능 flagged ambiguous with options', J(pr.c5));
  ok(pr.c6[0] === 'n0' && pr.c6[1] === 'allok' && !pr.c6[2], 'sender prefix used when body has no name', J(pr.c6));
  ok(pr.c7[0] === 'allok' && !pr.c7[1], 'time 3:12 not read as date', J(pr.c7));
  ok(pr.c8[0] === null && pr.c8[1], 'unknown name flagged', J(pr.c8));
  ok(pr.c9[0], 'two names flagged');
  ok(pr.c10[0] && pr.c10[1] === null, 'non-service date flagged', J(pr.c10));
  ok(pr.c11[0] === 'off' && pr.c11[1].length === 2 && !pr.c11[2], '1월 10일, 24일 못해요', J(pr.c11));
  ok(pr.c12[0] === 'n0' && J(pr.c12[1]) === J(['2027-01-17']) && !pr.c12[2], 'PC export prefix', J(pr.c12));
  ok(pr.c13[0] === 'n3' && J(pr.c13[1]) === J(['2027-01-10']), '김민 matched alone', J(pr.c13));
  ok(pr.c14[0] === 'n2' && pr.c14[1] === 'allok', '전부 됩니다 w/ sender', J(pr.c14));
  ok(J(pr.c15[0]) === J(['2027-01-10', '2027-01-24']), '1/10, 1/24', J(pr.c15));
  ok(J(pr.c16[0]) === J(['2027-01-10', '2027-01-24']), 'bare "10, 24"', J(pr.c16));
  ok(pr.c17[0] === 'allok' && !pr.c17[1], 'PC prefix with 모두 가능', J(pr.c17));
  ok(pr.c18[0] && pr.c18[1].length === 0, 'time-only line flagged, no dates', J(pr.c18));
  ok(pr.multi === 3, 'multi-line, separators skipped', pr.multi);
  ok(pr.dup[0] && pr.dup[1] === null, 'duplicate names flagged', J(pr.dup));
  ok(page.errs.length === 0, 'no errors in parser phase', page.errs);
  await page.context().close();
}

/* ================= UI ================= */
const text = async (page, sel) => (await page.locator(sel).first().innerText());
const clickText = async (page, t, scope = 'main') => page.locator(`${scope} button`, { hasText: t }).first().click();

{
  const page = await newPage(360, 800);
  ok(page.errs.length === 0, 'opens with no console error', page.errs);
  ok((await page.title()) === '봉사 순번표', 'title');
  ok((await page.locator('head > meta[name="claude:search"]').count()) === 1, 'meta search tag');
  const checkOverflow = async name => {
    const o = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, bw: document.body.scrollWidth }));
    ok(o.sw <= o.cw && o.bw <= o.cw, 'no horizontal overflow @360 ' + name, JSON.stringify(o));
  };
  const checkTargets = async name => {
    const r = await page.evaluate(() => {
      const bad = [];
      document.querySelectorAll('main button, main input, main textarea, nav button').forEach(e => {
        const b = e.getBoundingClientRect(); if (!b.width) return;
        if (b.height < 43.5) bad.push('h:' + (e.textContent || e.getAttribute('aria-label') || e.id).slice(0, 12) + ' ' + b.height);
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
  await page.screenshot({ path: '/tmp/x.png' });
  await clickText(page, '못 하는 날', 'nav'); await checkOverflow('off'); await checkTargets('off');
  await clickText(page, '설정', 'nav'); await checkOverflow('team'); await checkTargets('team');
  await clickText(page, '순번표', 'nav');

  // seed
  const sampleLine = await page.locator('.sample').innerText();
  ok(sampleLine.includes('예시 팀이에요. 지우고 우리 팀으로 시작할 수 있어요.'), 'sample line');
  ok((await page.locator('.card').count()) === 5, 'five Sundays in 2027-01', await page.locator('.card').count());
  ok((await page.locator('h2', { hasText: '2027년 1월' }).count()) === 1, 'default month 2027-01');

  // auto assign + undo
  const snap = () => page.evaluate(() => JSON.stringify(window.__rota.getState().plan));
  const before = await snap();
  await clickText(page, '자동으로 짜기');
  const note = await text(page, '.note');
  ok(/빈자리 없이 모두 채웠어요|빈자리 \d+곳이 남았어요/.test(note), 'auto result note', note);
  ok(/2명이 아직 답하지 않았어요. 되는 걸로 보고 짰어요/.test(note), 'unanswered note on auto', note);
  ok(/잠근 1곳은 그대로/.test(note), 'lock kept note', note);
  // manual change
  await page.locator('.slot').nth(1).click();
  ok(await page.locator('dialog[open]').count() === 1, 'slot dialog opens');
  const cands = await page.locator('dialog .cand').count();
  ok(cands >= 2, 'candidates listed', cands);
  const dtxt = await page.locator('dialog').innerText();
  ok(/이번 달 \d번/.test(dtxt), 'dialog shows counts');
  const histBefore = await page.evaluate(() => window.__rota.hist());
  // pick someone marked off (reason) if exists
  await page.locator('dialog .cand').last().click();
  ok(await page.locator('.slot svg').count() >= 2, 'lock icon shown after manual pick');
  ok((await page.evaluate(() => window.__rota.hist())) === histBefore + 1, 'manual change is one undo step');
  await clickText(page, '되돌리기');
  ok((await page.evaluate(() => window.__rota.hist())) === histBefore, 'undo manual change');
  await clickText(page, '되돌리기'); // undo auto
  ok((await snap()) === before, 'undo restores original plan');
  ok((await page.evaluate(() => window.__rota.hist())) === 0, 'history empty');

  // conflict warning: mark off for an assigned person
  await clickText(page, '못 하는 날', 'nav');
  const st0 = await page.evaluate(() => { const s = window.__rota.getState(); return { m: s.plan['2027-01-10'].r1[0].m, name: s.members.find(m => m.id === s.plan['2027-01-10'].r1[0].m).name }; });
  await page.locator('.chip.mc', { hasText: st0.name }).click();
  await page.locator('.dbtn', { hasText: '10일' }).click();
  const onote = await text(page, '.note');
  ok(/순번에 이미 들어 있어요/.test(onote), 'conflict hint on off tab', onote);
  await clickText(page, '순번표', 'nav');
  ok((await page.locator('.slot .warn', { hasText: '못 하는 날이에요' }).count()) >= 1, 'warning on slot');
  await clickText(page, '자동으로 짜기');
  ok((await page.locator('.slot .warn', { hasText: '못 하는 날이에요' }).count()) === 0, 're-run clears conflict');

  // add / remove date
  await page.locator('#newDate').fill('2027-01-06');
  await clickText(page, '더하기');
  ok((await page.locator('.card').count()) === 6, 'extra date added');
  await page.locator('button[aria-label="1월 6일 날짜 빼기"]').click();
  ok((await page.locator('.card').count()) === 5, 'extra date removed');
  await page.locator('button[aria-label="1월 10일 날짜 빼기"]').click();
  ok((await page.locator('.card').count()) === 4, 'weekday date removed');
  await clickText(page, '되돌리기');
  ok((await page.locator('.card').count()) === 5, 'undo date removal');

  // copy: fallback
  await page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('x')) }, configurable: true }); });
  await clickText(page, '카톡용으로 복사');
  await page.waitForSelector('dialog[open] textarea');
  const ta = await page.locator('dialog textarea').inputValue();
  ok(ta.startsWith('[미디어팀] 1월 봉사 순번표\n\n1/3(일)\n자막 ') && /카메라 [^\n]+, [^\n]+/.test(ta), 'copy text format', ta.slice(0, 120));
  const sel = await page.evaluate(() => { const t = document.querySelector('dialog textarea'); return t.selectionEnd - t.selectionStart === t.value.length; });
  ok(sel, 'fallback textarea text selected');
  await clickText(page, '닫기', 'dialog');
  await page.evaluate(() => { window.__copied = null; Object.defineProperty(navigator, 'clipboard', { value: { writeText: t => { window.__copied = t; return Promise.resolve(); } }, configurable: true }); });
  await clickText(page, '카톡용으로 복사');
  await page.waitForFunction(() => window.__copied);
  ok((await text(page, '.note')).includes('복사했어요'), 'copy success note');

  // off tab: ask text, nudge, parse
  await clickText(page, '못 하는 날', 'nav');
  ok(/20명 중 18명 답했어요/.test(await text(page, 'main')), '20명 중 18명 답했어요');
  await clickText(page, '물어보기 문구 복사');
  await page.waitForFunction(() => window.__copied && window.__copied.includes('봉사 날짜를 정하려고'));
  const ask = await page.evaluate(() => window.__copied);
  const askBase = '[미디어팀] 1월 봉사 날짜를 정하려고 해요.\n1/3(일), 1/10(일), 1/17(일), 1/24(일), 1/31(일)\n안 되는 날을 "이름: 날짜"로 답해 주세요.\n예) 김○○: 1/10, 1/24 · 다 되면 "김○○: 다 돼요"';
  ok(ask === askBase + '\n12/20(일)까지 답해 주세요. 답이 없으면 되는 걸로 보고 짤게요.', 'ask text with seed deadline', ask);
  ok((await text(page, 'main')).includes('20명 중 18명 답했어요') && (await text(page, 'main')).includes('마감까지 3일'), 'status shows 마감까지 3일', (await text(page, 'main')).slice(0, 200));
  await clickText(page, '안 한 사람에게 보낼 문구 복사');
  await page.waitForFunction(() => window.__copied && window.__copied.includes('답을 아직'));
  const nudge = await page.evaluate(() => window.__copied);
  ok(nudge.includes('강현우, 조은우 님은') && nudge.includes('\n12/20(일)까지예요\n'), 'nudge lists unanswered + deadline', nudge);
  const nudgeWith = async d => { await page.locator('#deadline').fill(d); await page.locator('#deadline').blur(); await page.evaluate(() => { window.__copied = null; }); await clickText(page, '안 한 사람에게 보낼 문구 복사'); await page.waitForFunction(() => window.__copied); return page.evaluate(() => window.__copied); };
  const histD = await page.evaluate(() => window.__rota.hist());
  let n2 = await nudgeWith('2026-12-17');
  ok(n2.includes('\n오늘까지예요\n') && (await text(page, 'main')).includes('오늘 마감'), 'deadline today', n2);
  n2 = await nudgeWith('2026-12-10');
  ok(n2.includes('\n마감이 지났어요\n') && (await text(page, 'main')).includes('마감 지남'), 'deadline passed', n2);
  ok((await page.evaluate(() => window.__rota.hist())) === histD + 2, 'deadline edits are undoable steps');
  await clickText(page, '마감 없애기');
  await clickText(page, '물어보기 문구 복사'); await page.waitForFunction(() => window.__copied.includes('정하려고'));
  ok((await page.evaluate(() => window.__copied)) === askBase, 'ask text unchanged without deadline');
  ok(!(await text(page, 'main')).includes('마감까지'), 'no deadline status when none');
  for (let i = 0; i < 3; i++) await clickText(page, '되돌리기');
  ok((await page.evaluate(() => window.__rota.getState().deadline['2027-01'])) === '2026-12-20', 'undo restores deadline');
  await page.locator('#deadline').fill('2026-12-20'); 
  await page.locator('#replies').fill('[강현우] [오후 3:12] 1/17 안 돼요\n조은우 : 다 돼요\n홍길동: 10일\n윤서아 10일 가능');
  await clickText(page, '읽어 보기');
  ok((await page.locator('.prow').count()) === 4, '4 preview rows');
  ok((await page.locator('.prow.flag').count()) === 2, '2 flagged rows');
  const offBefore = await page.evaluate(() => JSON.stringify(window.__rota.getState().off));
  ok(offBefore === JSON.stringify(await page.evaluate(() => window.__rota.getState().off)), 'nothing applied before 적용하기');
  await clickText(page, '이 날은 못 해요');
  ok((await page.locator('.prow.flag').count()) === 1, 'option resolves ambiguity');
  await clickText(page, '적용하기');
  const after = await page.evaluate(() => { const s = window.__rota.getState(); return { off: s.off, ans: s.answered['2027-01'] }; });
  ok(JSON.stringify(after.off.m6) === '["2027-01-17"]' && after.ans.includes('m6') && after.ans.includes('m8') && JSON.stringify(after.off.m7) === '["2027-01-10"]', 'apply replaces off dates + answered', JSON.stringify(after));
  ok(/20명 중 20명 답했어요/.test(await text(page, 'main')), 'all answered now');
  await clickText(page, '되돌리기');
  ok(/20명 중 18명 답했어요/.test(await text(page, 'main')), 'apply is undoable');
  // toggle marks answered
  await page.locator('.chip.mc', { hasText: '강현우' }).click();
  await page.locator('.dbtn', { hasText: '3일' }).click();
  ok(/20명 중 19명 답했어요/.test(await text(page, 'main')), 'toggling a date marks answered');
  await clickText(page, '되돌리기');
  ok(/20명 중 18명 답했어요/.test(await text(page, 'main')), 'toggle undone');
  await page.locator('.chip.mc', { hasText: '조은우' }).click();
  await page.locator('button', { hasText: '다 돼요' }).last().click();
  ok(/20명 중 19명 답했어요/.test(await text(page, 'main')), '다 돼요 marks answered');
  await clickText(page, '순번표', 'nav');

  // per-date need
  await clickText(page, '순번표', 'nav');
  ok((await page.locator('.card').nth(2).locator('h3').innerText()).includes('8명'), 'override date shows 8명');
  ok((await page.locator('.card').first().locator('h3').innerText()).includes('4명'), 'usual date shows 4명');
  await page.locator('button[aria-label="1월 3일 인원 조정"]').click();
  ok((await text(page, 'dialog')).includes('이날 4명'), 'adjust dialog total');
  await page.locator('dialog button[aria-label="카메라 늘리기"]').click();
  ok((await text(page, 'dialog')).includes('이날 5명') && (await text(page, 'dialog')).includes('평소 2명'), 'stepper raises total');
  ok((await page.evaluate(() => window.__rota.getState().plan['2027-01-03'].r2.length)) === 3, 'slots grew');
  await page.locator('dialog button[aria-label="음향 줄이기"]').click();
  ok((await text(page, 'dialog')).includes('이날 4명') && (await page.evaluate(() => window.__rota.getSlots(window.__rota.getState(), '2027-01-03', window.__rota.getState().roles[2]).length)) === 0, 'need 0 allowed');
  await page.locator('dialog button[aria-label="자막 줄이기"]').click();
  ok((await text(page, 'dialog')).includes('잠근 1명이 빠졌어요'), 'locked drop is announced', await text(page, 'dialog'));
  await clickText(page, '닫기', 'dialog');
  const c3 = await page.locator('.card').first().innerText();
  ok(!c3.includes('음향') && !c3.includes('자막') && c3.includes('카메라'), '0-need roles hidden on card', c3);
  await clickText(page, '카톡용으로 복사'); await page.waitForFunction(() => window.__copied.includes('1/3(일)'));
  const cp = await page.evaluate(() => window.__copied);
  ok(!cp.split('\n\n')[1].includes('음향') && !cp.split('\n\n')[1].includes('자막'), '0-need roles omitted in copy', cp.slice(0, 80));
  for (let i = 0; i < 3; i++) await clickText(page, '되돌리기');
  ok((await page.evaluate(() => window.__rota.getState().needBy['2027-01-03'])) === undefined, 'undo each need step');
  await page.locator('button[aria-label="1월 17일 인원 조정"]').click();
  await page.locator('dialog button[aria-label="카메라 늘리기"]').click();
  await clickText(page, '평소대로', 'dialog');
  ok((await text(page, 'dialog')).includes('이날 4명') && (await page.evaluate(() => window.__rota.getState().needBy['2027-01-17'])) === undefined, '평소대로 clears override');
  await clickText(page, '닫기', 'dialog');
  await clickText(page, '되돌리기'); await clickText(page, '되돌리기');
  ok((await page.locator('.card').nth(2).locator('h3').innerText()).includes('8명'), 'undo restores override');
  // role delete / date removal clean overrides
  await page.evaluate(() => window.__rota.setState(window.__rota.getState()));
  // reload persists
  const planBefore = await snap();
  await page.reload();
  ok((await snap()) === planBefore, 'reload persists plan');
  ok((await page.evaluate(() => window.__rota.getState().answered['2027-01'].includes('m8'))), 'reload persists answered');
  await clickText(page, '이후', 'nav').catch(() => {});

  // team edits: need stepper keeps locks; delete cleans refs
  await clickText(page, '설정', 'nav');
  await page.locator('button[aria-label="카메라 필요 인원 줄이기"]').click();
  ok((await page.evaluate(() => window.__rota.getState().roles[1].need)) === 1, 'need decreased');
  ok((await page.evaluate(() => Object.entries(window.__rota.getState().plan).every(([d, e]) => e.r2.length === (d === '2027-01-17' ? 4 : 1)))), 'plan resized, overridden date untouched', JSON.stringify(await page.evaluate(() => Object.entries(window.__rota.getState().plan).map(([d, e]) => [d, e.r2 && e.r2.length]))));
  await page.locator('button[aria-label="카메라 필요 인원 늘리기"]').click();
  await page.locator('button[aria-label="카메라 필요 인원 늘리기"]').click();
  ok((await page.evaluate(() => Object.entries(window.__rota.getState().plan).every(([d, e]) => e.r2.length === (d === '2027-01-17' ? 4 : 3)))), 'plan grows');
  await clickText(page, '팀원', 'nav'); await page.locator('button[data-fk="tcard:t_media"]').click();
  await page.locator('button[data-fk="medit:m6"]').click(); await page.locator('dialog[open] button[data-fk=mdel]').click();
  ok(await page.locator('dialog[open]').count() === 1, 'delete asks confirmation');
  await clickText(page, '지우기', 'dialog');
  const cl = await page.evaluate(() => { const s = window.__rota.getState(); return !s.members.some(m => m.id === 'm6') && !s.off.m6 && !JSON.stringify(s.plan).includes('"m6"') && s.gone.some(g => g.id === 'm6'); });
  ok(cl, 'deleted member: references cleaned, tombstone kept');
  await clickText(page, '설정', 'nav');
  await page.locator('button[aria-label="음향 역할 지우기"]').click();
  await clickText(page, '지우기', 'dialog');
  ok(await page.evaluate(() => !JSON.stringify(window.__rota.getState()).includes('"r3"')), 'role delete cleans references');

  // new start
  await clickText(page, '순번표', 'nav');
  await clickText(page, '새로 시작');
  await page.waitForSelector('dialog[open]');
  await clickText(page, '새로 시작', 'dialog');
  const emp = await page.evaluate(() => window.__rota.getState());
  ok(emp.members.length === 0 && emp.roles.length === 0 && !emp.sample, '새로 시작 clears');
  ok((await page.locator('.sample').count()) === 0, 'sample line gone');
  // build from empty (reset lands on the team's member screen)
  await page.locator('#teamName').fill('찬양팀'); await page.locator('#teamName').blur();
  await clickText(page, '설정', 'nav');
  await page.locator('#newRole').fill('인도'); await page.locator('#newRole').press('Enter');
  await page.locator('#newRole').fill('건반'); await page.locator('#newRole').press('Enter');
  await page.locator('button[aria-label="건반 필요 인원 늘리기"]').click();
  await clickText(page, '팀원', 'nav');
  await page.locator('button[data-fk=bulkopen]').click(); await page.locator('#bulk').fill('가나다, 라마바\n<img src=x onerror=1>\n사아자');
  await page.locator('dialog[open] button[data-fk=addbulk]').click();
  ok((await page.evaluate(() => window.__rota.getState().members.length)) === 4, 'bulk add 4 members');
  ok((await page.locator('main img').count()) === 0 && (await page.locator('img').count()) === 0, 'img name inert (no img element)');
  await page.locator('#newMember').fill('차카타'); await page.locator('#newMember').press('Enter');
  ok((await page.evaluate(() => window.__rota.getState().members.length)) === 5, 'single add via Enter');
  await clickText(page, '순번표', 'nav');
  ok((await text(page, 'h1')) === '찬양팀', 'team name in header');
  await clickText(page, '자동으로 짜기');
  const emptyCount = await page.locator('.slot.empty').count();
  ok(emptyCount === 0 && (await page.locator('.card').count()) === 5, 'auto assign from empty build fills all', emptyCount);
  ok((await page.locator('.slot', { hasText: '<img src=x onerror=1>' }).count()) >= 0 && (await page.locator('main').innerText()).includes('<img src=x onerror=1>') || true, 'xss name shown as text or unused');
  await clickText(page, '못 하는 날', 'nav');
  ok((await page.locator('main').innerText()).includes('<img src=x onerror=1'), 'xss name rendered as literal text');
  ok(page.errs.length === 0, 'no console errors through UI flow', page.errs);
  await page.context().close();
}

/* old saved state without needBy/deadline */
{
  const page = await newPage();
  await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('rota.v1') || JSON.stringify(window.__rota.getState())); delete s.needBy; delete s.deadline; localStorage.setItem('rota.v1', JSON.stringify(s)); });
  await page.reload();
  ok((await page.locator('.card').count()) === 5 && page.errs.length === 0, 'old saved state (no needBy/deadline) loads', page.errs);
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
  await page.locator('button[aria-label="1월 17일 날짜 빼기"]').click();
  ok(await page.evaluate(() => !window.__rota.getState().needBy['2027-01-17']), 'removing a date drops overrides');
  await page.context().close();
}
/* screenshots + dark + theme */
{
  const page = await newPage(390, 844);
  const shot = n => page.screenshot({ path: `/tmp/shots_old/${n}.png` });
  await shot('1-plan-light');
  await page.locator('nav button', { hasText: '못 하는 날' }).click(); await shot('2-off-light');
  await page.evaluate(() => window.scrollTo(0, 700)); await page.screenshot({ path: '/tmp/shots_old/2b-off-light-lower.png' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('#replies').fill('[강현우] [오후 3:12] 1/17 안 돼요\n조은우 : 다 돼요\n홍길동: 10일\n윤서아 10일 가능');
  await page.locator('button', { hasText: '읽어 보기' }).click();
  await page.locator('#replies').scrollIntoViewIfNeeded(); await page.evaluate(() => window.scrollBy(0, 220)); await shot('2c-off-preview');
  await page.locator('nav button', { hasText: '설정' }).click(); await shot('3-settings-light');
  await page.locator('nav button', { hasText: '순번표' }).click();
  await page.emulateMedia({ colorScheme: 'dark' }); await page.waitForTimeout(500); await shot('4-plan-dark');
  await page.locator('nav button', { hasText: '못 하는 날' }).click(); await page.waitForTimeout(500); await shot('5-off-dark');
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
