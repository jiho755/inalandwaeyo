// 저녁 알림(functions/daily.js)의 모이는 날·자리 계산이 화면(index.html)과 같은지 무작위 팀으로 맞춰 봐요
import { createRequire } from 'node:module';
import { chromium, startServer, makeStore, device, ok, summary } from './harness.mjs';
const { monthDates, slotsOn } = createRequire(import.meta.url)('../functions/daily.js');

let seed = 20261225;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const int = n => Math.floor(rnd() * n);
const some = (list, p) => list.filter(() => rnd() < p);
const MONTHS = ['2026-12', '2027-01', '2027-02', '2027-03', '2028-02'];
const pad = n => String(n).padStart(2, '0');
const days = m => Array.from({ length: new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate() }, (_, i) => m + '-' + pad(i + 1));
const week = [0, 1, 2, 3, 4, 5, 6];

function randomTeam() {
  const roles = Array.from({ length: int(5) }, (_, i) => ({ id: 'r' + i, name: '역할' + i, need: int(5) }));
  const t = { roles, weekdays: some(week, 0.2), extra: {}, removed: {}, needBy: {}, plan: {} };
  if (rnd() < 0.5) t.wdFrom = some(MONTHS, 0.4).map(from => ({ from, days: some(week, 0.25) }));
  MONTHS.forEach(m => {
    const all = days(m);
    if (rnd() < 0.5) t.extra[m] = some(all, 0.1);
    if (rnd() < 0.5) t.removed[m] = some(all, 0.2);
    all.forEach(d => {
      if (rnd() < 0.15) t.needBy[d] = Object.fromEntries(some(roles, 0.6).map(r => [r.id, int(5)]));
      if (rnd() < 0.4) t.plan[d] = Object.fromEntries(some(roles, 0.7).map(r => [r.id, Array.from({ length: int(7) }, () => {
        const k = rnd();
        return k < 0.15 ? null : k < 0.3 ? { m: null, lock: rnd() < 0.5 } : k < 0.35 ? {} : { m: 'm' + int(8), lock: rnd() < 0.3 };
      })]));
    });
  });
  return t;
}
const teams = Array.from({ length: 200 }, randomTeam);

const { srv, base } = await startServer();
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const d = await device(browser, makeStore(), {}), p = d.page;
await p.goto(base); await p.waitForFunction(() => window.__rota);
const web = await p.evaluate(([list, months]) => list.map(t => months.map(m => {
  const dates = window.__rota.monthDates(t, m);
  return { dates, slots: dates.map(d => t.roles.map(r => window.__rota.getSlots(t, d, r))) };
})), [teams, MONTHS]);
const server = teams.map(t => MONTHS.map(m => {
  const dates = monthDates(t, m);
  return { dates, slots: dates.map(d => slotsOn(t, d).map(x => x.slots)) };
}));

const diff = pick => teams.flatMap((t, i) => MONTHS.flatMap((m, k) => (JSON.stringify(pick(web[i][k])) === JSON.stringify(pick(server[i][k])) ? [] : [`team ${i} ${m}`]))).slice(0, 5);
const dd = diff(x => x.dates), ds = diff(x => x.slots);
ok(dd.length === 0, `monthDates matches for ${teams.length} teams × ${MONTHS.length} months`, dd);
ok(ds.length === 0, 'slots match on every gathering date', ds);
const n = web.flat().reduce((a, x) => a + x.slots.flat(2).length, 0);
ok(n > 10000, 'enough slots compared', n);
ok(p.errs.length === 0, 'no errors', p.errs);
const bad = summary(); await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
