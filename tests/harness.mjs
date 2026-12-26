import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
export const { chromium } = require('playwright');
const ROOT = path.resolve(new URL('..', import.meta.url).pathname);

/* ---------- 정적 서버 ---------- */
// 다른 시험은 팀을 여러 개 만들어서, 무료와 플러스를 나누지 않는 모습(live: false)으로 열어요. 나눈 모습은 plus-live.test.mjs 가 봐요
export function startServer({ live = false } = {}) {
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
  const srv = http.createServer((req, res) => {
    let p = decodeURIComponent(req.url.split(/[?#]/)[0]);
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || f.includes('node_modules') || f.includes('/tests/')) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' });
    res.end(!live && p === '/index.html' ? fs.readFileSync(f, 'utf8').replace('const PLUS_LIVE = true;', 'const PLUS_LIVE = false;') : fs.readFileSync(f));
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, base: 'http://127.0.0.1:' + srv.address().port + '/' })));
}

/* ---------- firestore.rules 를 그대로 옮긴 검사 (이 파일이 계약이에요) ---------- */
const isInt = v => typeof v === 'number' && Number.isInteger(v);
const isTs = v => v && typeof v === 'object' && '$ts' in v;
const isMap = v => v && typeof v === 'object' && !Array.isArray(v) && !('$ts' in v);
export function makeStore() {
  const docs = new Map();           // path -> {data, version}
  const listeners = new Map();      // id -> {page, path}
  const store = { docs, writes: [], violations: [], failNext: null, nowMs: null, calls: 0, listeners };
  // 가짜 서버 시계: 실제 오늘이 아니라 시험 날짜(2026-12-17 12:00 KST)부터 흘러가요. 예시 마감(12/20)이 지나도 시험이 깨지지 않게요.
  const t0 = Date.now(), clock = () => Date.UTC(2026, 11, 17, 3, 0, 0) + (Date.now() - t0);
  let reqNow = null; const now = () => store.nowMs ?? reqNow ?? clock();
  const resolve = v => v && typeof v === 'object' ? ('$st' in v ? { $ts: now() } : Array.isArray(v) ? v.map(resolve) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)]))) : v;
  const hasOnly = (o, keys) => Object.keys(o).every(k => keys.includes(k));
  const hasAll = (o, keys) => keys.every(k => k in o);
  const POLL_KEYS = ['owner', 'team', 'month', 'dates', 'deadline', 'closesAt', 'members', 'status', 'assignments', 'time', 'place', 'updatedAt', 'roles'];
  const PUB_KEYS = ['pool', 'wait'], MEMO_KEYS = ['memos'], SWAP_KEYS = ['swap'];   // swap: false 는 무료 팀장의 확정된 링크에만   // 배정이 확정된 링크에만 있어요. 메모는 하나라도 있을 때만
  function strictPoll(d, uid, tag) {      // 규칙보다 엄격한, 우리 코드가 실제로 보내야 하는 모양
    const bad = [];
    const want = d.status === 'confirmed' ? POLL_KEYS.concat(PUB_KEYS, 'memos' in d ? MEMO_KEYS : [], 'swap' in d ? SWAP_KEYS : []) : POLL_KEYS;
    if ('swap' in d && d.swap !== false) bad.push('swap');
    if (d.memos && !(Object.keys(d.memos).length && Object.entries(d.memos).every(([k, v]) => d.dates.includes(k) && typeof v === 'string' && v.trim() && v.length <= 200))) bad.push('memos');
    if (JSON.stringify(Object.keys(d).sort()) !== JSON.stringify([...want].sort())) bad.push('keys');
    if (d.pool && !Object.values(d.pool).every(r => Object.values(r).every(l => Array.isArray(l) && l.every(id => id in d.members)))) bad.push('pool');
    if (!(Array.isArray(d.roles) && d.roles.every(x => typeof x === 'string' && x.length >= 1 && x.length <= 20))) bad.push('roles');
    if (d.wait && !d.wait.every(id => id in d.members)) bad.push('wait');
    if (!(d.deadline === null || /^\d{4}-\d{2}-\d{2}(T([01]\d|2[0-3]):[0-5]\d)?$/.test(d.deadline))) bad.push('deadline');
    if (!isMap(d.assignments)) bad.push('assignments');
    if (!(d.time === null || (isMap(d.time) && /^\d{2}:\d{2}$/.test(d.time.start) && /^\d{2}:\d{2}$/.test(d.time.end)))) bad.push('time');
    if (typeof d.place !== 'string' || d.place.length > 60) bad.push('place');
    if (!Object.values(d.members).every(n => typeof n === 'string' && n.length >= 1 && n.length <= 20)) bad.push('member names');
    if (!d.dates.every(x => /^\d{4}-\d{2}-\d{2}$/.test(x) && x.startsWith(d.month))) bad.push('dates');
    if (d.closesAt !== null) { const p = d.deadline.slice(0, 10).split('-').map(Number), t = d.deadline.length > 10 ? d.deadline.slice(11).split(':').map(Number) : null; const wantMs = (t ? Date.UTC(p[0], p[1] - 1, p[2], t[0], t[1]) : Date.UTC(p[0], p[1] - 1, p[2] + 1)) - 9 * 3600e3; if (d.closesAt.$ts !== wantMs) bad.push('closesAt kst'); }
    Object.values(d.assignments).forEach(l => l.forEach(a => { if (!(hasOnly(a, ['role', 'memberId', 'name']) && typeof a.role === 'string' && a.memberId in d.members)) bad.push('assignment shape'); }));
    if (bad.length) store.violations.push(tag + ': ' + bad.join(','));
  }
  function pollOf(id) { const p = docs.get('polls/' + id); return p ? p.data : null; }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const affected = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => !same(a[k], b[k]));
  const within = (list, keys) => list.every(k => keys.includes(k));
  // swaps / swapKeys / swapNotes 규칙. after 는 이번 쓰기가 끝난 뒤의 모습 (getAfter)
  function checkSwap(kind, p, auth, data, after) {
    const seg = p.split('/'), leader = !!auth && auth.provider === 'google.com';
    const pd = pollOf(seg[1]), sid = seg[3], owner = !!(leader && pd && pd.owner === auth.uid);
    const swapPath = 'polls/' + seg[1] + '/swaps/' + sid, keyPath = 'polls/' + seg[1] + '/swapKeys/' + sid;
    const at = t => isTs(t) && t.$ts === now();
    if (seg[2] === 'swapNotes') {
      if (kind === 'get' || kind === 'list' || kind === 'delete') return owner;
      return same(Object.keys(data).sort(), ['at', 'reason']) && typeof data.reason === 'string' && data.reason.length >= 1 && data.reason.length <= 60 && at(data.at)
        && !!after.get(swapPath) && at(after.get(swapPath).data.createdAt);
    }
    if (seg[2] === 'swapKeys') {
      if (kind === 'get' || kind === 'list') return false;
      if (kind === 'delete') return owner;
      const ok0 = same(Object.keys(data).sort(), ['at', 'key']) && typeof data.key === 'string' && /^[A-Za-z0-9]{20,40}$/.test(data.key) && at(data.at);
      if (kind === 'create') return ok0 && /^[0-9]{8}_[A-Za-z0-9_-]{1,40}_[^/]{1,20}$/.test(sid) && !docs.has(swapPath) && after.has(swapPath);
      if (ok0 && data.key === docs.get(p).data.key) return true;
      // 끝난 요청을 다시 열 때만 새 열쇠로 바꿀 수 있어요
      const sw = docs.get(swapPath), sa = after.get(swapPath);
      const tsMs = t => (isTs(t) ? t.$ts : 0);
      const held = !!(pd && pd.assignments && (pd.assignments[sw && sw.data.date] || []).some(e => e.role === sw.data.role && e.memberId === sw.data.from && e.name === sw.data.fromName));
      return ok0 && !!sw && (['cancelled', 'done'].includes(sw.data.status) || now() >= tsMs(sw.data.expiresAt) || !held) && !!sa && sa.data.status === 'open';
    }
    if (kind === 'get' || kind === 'list') return true;
    if (kind === 'delete') return owner;
    if (!pd) return false;
    const d = data, old = kind === 'update' ? docs.get(p).data : null;
    const proved = () => !!after.get(keyPath) && at(after.get(keyPath).data.at);
    const slotHeld = s => (pd.assignments?.[s.date] || []).some(a => Object.keys(a).length === 3 && a.role === s.role && a.memberId === s.from && a.name === s.fromName);
    const KEYS = ['date', 'role', 'from', 'fromName', 'status', 'createdAt', 'expiresAt'];
    const validRequest = () => pd.status === 'confirmed' && pd.swap !== false && same(Object.keys(d).sort(), [...KEYS].sort()) && d.status === 'open'
      && /^\d{4}-\d{2}-\d{2}$/.test(d.date) && pd.dates.includes(d.date)
      && typeof d.role === 'string' && d.role.length >= 1 && d.role.length <= 20
      && /^[A-Za-z0-9_-]{1,40}$/.test(d.from) && typeof d.fromName === 'string' && d.fromName.length >= 1 && d.fromName.length <= 20
      && sid === d.date.split('-').join('') + '_' + d.from + '_' + d.role.split('/').join('-')
      && at(d.createdAt)
      && isTs(d.expiresAt) && d.expiresAt.$ts > now() && d.expiresAt.$ts <= Date.UTC(+d.date.slice(0, 4), +d.date.slice(5, 7) - 1, +d.date.slice(8)) + 39 * 3600e3
      && slotHeld(d);
    if (kind === 'create') return validRequest() && proved();
    const ch = affected(old, d);
    const accept = () => old.status === 'open' && d.status === 'pending' && within(ch, ['status', 'to', 'toName', 'acceptedAt'])
      && typeof d.to === 'string' && d.to !== old.from && pd.status === 'confirmed' && !!pd.pool?.[old.date]?.[old.role]?.includes(d.to)
      && d.to in pd.members && d.toName === pd.members[d.to] && at(d.acceptedAt) && now() < old.expiresAt.$ts && slotHeld(old);
    const cancel = () => ['open', 'pending'].includes(old.status) && d.status === 'cancelled' && within(ch, ['status', 'decidedAt']) && at(d.decidedAt) && proved();
    const decide = () => at(d.decidedAt) && ((old.status === 'pending' && d.status === 'done' && within(ch, ['status', 'decidedAt']))
      || (old.status === 'pending' && d.status === 'open' && !('to' in d) && !('toName' in d) && within(ch, ['status', 'to', 'toName', 'acceptedAt', 'decidedAt']))
      || (['open', 'pending'].includes(old.status) && d.status === 'cancelled' && within(ch, ['status', 'decidedAt'])));
    const reopen = () => (['cancelled', 'done'].includes(old.status) || now() >= old.expiresAt.$ts || !slotHeld(old)) && validRequest() && proved();
    return accept() || cancel() || (owner && decide()) || reopen();
  }
  function check(kind, p, auth, data, after = docs) {
    const seg = p.split('/'), leader = !!auth && auth.provider === 'google.com';
    if (seg[0] === 'polls' && ['swaps', 'swapKeys', 'swapNotes'].includes(seg[2]) && seg.length === 4) return checkSwap(kind, p, auth, data, after);
    if (seg[0] === 'leaders' && seg.length === 2) {
      const own = leader && auth.uid === seg[1];
      if (kind === 'get' || kind === 'delete') return own;
      return own && hasOnly(data, ['json', 'rev', 'updatedAt']) && typeof data.json === 'string' && data.json.length < 900000 && isInt(data.rev) && isTs(data.updatedAt) && data.updatedAt.$ts === now();
    }
    if (seg[0] === 'subs' && seg.length === 2) return kind === 'get' && leader && auth.uid === seg[1];
    if (seg[0] === 'subClaims' && seg.length === 2) return ['create', 'update'].includes(kind) && leader && auth.uid === seg[1] && same(Object.keys(data).sort(), ['at', 'token']) && typeof data.token === 'string' && data.token.length >= 20 && data.token.length <= 2000 && isTs(data.at) && data.at.$ts === now();
    if (seg[0] === 'pushTokens' && seg[2] === 'tokens' && seg.length === 4) {
      const own = leader && auth.uid === seg[1];
      if (kind === 'delete') return own;
      if (kind !== 'create' && kind !== 'update') return false;
      return own && /^[A-Za-z0-9_-]{16,64}$/.test(seg[3]) && hasOnly(data, ['token', 'platform', 'updatedAt']) && typeof data.token === 'string' && data.token.length < 4096
        && data.platform === 'android' && isTs(data.updatedAt) && data.updatedAt.$ts === now();
    }
    if (seg[0] === 'polls' && seg.length === 2) {
      const ex = docs.get(p), mine = leader && ex && ex.data.owner === auth.uid;
      if (kind === 'get') return true;
      if (kind === 'list') return !!mine;
      if (kind === 'delete') return !!mine;
      const d = data;
      const valid = leader && d.owner === auth.uid && hasOnly(d, POLL_KEYS.concat(PUB_KEYS, MEMO_KEYS, SWAP_KEYS)) && (!('swap' in d) || typeof d.swap === 'boolean') && (!('memos' in d) || (isMap(d.memos) && Object.keys(d.memos).length <= 31))
        && (!('pool' in d) || (isMap(d.pool) && Object.keys(d.pool).length <= 31)) && (!('wait' in d) || (Array.isArray(d.wait) && d.wait.length <= 200)) && (!('roles' in d) || (Array.isArray(d.roles) && d.roles.length <= 50)) && hasAll(d, ['owner', 'team', 'month', 'dates', 'closesAt', 'members', 'status', 'updatedAt'])
        && typeof d.team === 'string' && d.team.length <= 40 && typeof d.month === 'string' && /^[0-9]{4}-[0-9]{2}$/.test(d.month)
        && Array.isArray(d.dates) && d.dates.length >= 1 && d.dates.length <= 31 && (d.closesAt === null || isTs(d.closesAt))
        && isMap(d.members) && Object.keys(d.members).length <= 200 && ['open', 'confirmed'].includes(d.status) && isTs(d.updatedAt) && d.updatedAt.$ts === now();
      if (!valid) return false;
      if (kind === 'create') return /^[A-Za-z0-9]{20,40}$/.test(seg[1]);
      return !!mine;
    }
    if (seg[0] === 'polls' && seg[2] === 'acks' && seg.length === 4) {
      const pd = pollOf(seg[1]);
      if (kind === 'get' || kind === 'list' || kind === 'delete') return !!(leader && pd && pd.owner === auth.uid);
      return !!pd && pd.status === 'confirmed' && seg[3] in pd.members && same(Object.keys(data).sort(), ['at', 'duty']) && typeof data.duty === 'string' && /^[0-9a-z]{1,16}$/.test(data.duty) && isTs(data.at) && data.at.$ts === now();
    }
    if (seg[0] === 'polls' && seg[2] === 'responses' && seg.length === 4) {
      const pd = pollOf(seg[1]); const rid = seg[3];
      if (kind === 'get' || kind === 'list' || kind === 'delete') return !!(leader && pd && pd.owner === auth.uid);
      if (!pd) return false;
      const d = data;
      return pd.status === 'open' && (pd.closesAt === null || now() < pd.closesAt.$ts) && hasOnly(d, ['name', 'off', 'at', 'roles']) && hasAll(d, ['name', 'off', 'at'])
        && (!('roles' in d) || (/^new_[A-Za-z0-9]{20}$/.test(rid) && Array.isArray(d.roles) && d.roles.length >= 1 && d.roles.length <= 20 && Array.isArray(pd.roles) && d.roles.every(x => pd.roles.includes(x))))
        && typeof d.name === 'string' && d.name.length >= 1 && d.name.length <= 20 && Array.isArray(d.off) && d.off.length <= 31 && d.off.every(x => pd.dates.includes(x))
        && isTs(d.at) && d.at.$ts === now() && ((rid in pd.members && pd.members[rid] === d.name) || /^new_[A-Za-z0-9]{20}$/.test(rid));
    }
    return false;
  }
  function apply(ops, auth) { reqNow = clock(); try { return apply0(ops, auth); } finally { reqNow = null; } }
  function apply0(ops, auth) {
    // 문서 규칙마다 poll()을 읽으므로 한 요청에서 10개를 넘기면 거절 (규칙 get() 호출 한도 보수적으로)
    if (ops.filter(o => o.path.includes('/responses/')).length > 10) return { error: 'resource-exhausted' };
    // 규칙처럼: 모든 쓰기를 적용한 모습(after)을 먼저 만들고 하나씩 검사해요
    const after = new Map(docs), full = new Map();
    for (const o of ops) {
      const ex = docs.get(o.path);
      if (o.op === 'delete') { after.delete(o.path); continue; }
      if (o.op === 'update' && !ex) return { error: 'not-found' };
      const data = o.op === 'update' || (o.op === 'merge' && ex) ? { ...ex.data, ...resolve(o.data) } : resolve(o.data);
      full.set(o, data); after.set(o.path, { data });
    }
    for (const o of ops) {
      const ex = docs.get(o.path);
      const kind = o.op === 'delete' ? 'delete' : ex ? 'update' : 'create';
      if (!check(kind, o.path, auth, full.get(o) || null, after)) return { error: 'permission-denied' };
    }
    for (const o of ops) {
      const ex = docs.get(o.path);
      if (o.op === 'delete') docs.delete(o.path);
      else {
        const data = full.get(o);
        if (o.path.startsWith('polls/') && o.path.split('/').length === 2) strictPoll(data, auth.uid, 'write ' + o.path);
        if (o.path.startsWith('leaders/')) { if (Object.keys(data).sort().join() !== 'json,rev,updatedAt') store.violations.push('leader keys'); try { JSON.parse(data.json); } catch (e) { store.violations.push('leader json'); } }
        if (o.path.includes('/responses/') && !['at,name,off', 'at,name,off,roles'].includes(Object.keys(data).sort().join())) store.violations.push('response keys');
        docs.set(o.path, { data, version: (ex ? ex.version : 0) + 1 });
      }
      store.writes.push({ op: o.op, path: o.path, uid: auth && auth.uid, data: full.get(o) || null });
    }
    notify(ops.map(o => o.path));
    ops.forEach(o => { if (store.onClaim && o.path.startsWith('subClaims/')) setTimeout(() => store.onClaim(o.path.slice(10), full.get(o)), 0); });   // 시험이 대신 하는 서버 함수
    return {};
  }
  function listDocs(colPath) { const n = colPath.split('/').length + 1; return [...docs.entries()].filter(([p]) => p.startsWith(colPath + '/') && p.split('/').length === n).map(([p, v]) => ({ path: p, data: v.data })); }
  // 폰마다 듣기 번호를 1부터 세서, 폰 번호를 붙여 구분해요
  const pages = new Map(), keyOf = (page, id) => { if (!pages.has(page)) pages.set(page, pages.size + 1); return pages.get(page) + '/' + id; };
  function notify(paths) {
    for (const [, l] of listeners) {
      if (l.doc ? paths.includes(l.path) : paths.some(p => p.startsWith(l.path + '/'))) pushTo(l);
    }
  }
  function pushTo(l) { const one = docs.get(l.path), docsNow = l.doc ? (one ? [{ path: l.path, data: one.data }] : []) : listDocs(l.path); l.page.evaluate(([i, d]) => window.__fbPush && window.__fbPush(i, d), [l.id, docsNow]).catch(() => {}); }
  store.handle = async (source, op, a) => {
    store.calls++;
    if (store.failNext) { const f = store.failNext; store.failNext = null; return { error: f }; }
    const auth = a.uid ? { uid: a.uid, provider: a.provider } : null;
    switch (op) {
      case 'get': { if (!check('get', a.path, auth)) return { error: 'permission-denied' }; const v = docs.get(a.path); return { value: v ? { data: v.data, version: v.version } : null }; }
      case 'list': { if (!check('list', a.path.split('/').length === 2 ? a.path : a.path + '/x', auth)) { const seg = a.path.split('/'); if (seg[2] === 'responses') { if (!check('list', a.path + '/x', auth)) return { error: 'permission-denied' }; } else return { error: 'permission-denied' }; } return { value: listDocs(a.path) }; }
      case 'query': {   // polls 목록: owner == 내 uid 인 것만 (규칙: allow list if mine)
        const w = a.where && a.where[0];
        if (a.path !== 'polls' || !w || w.f !== 'owner' || w.op !== '==' || !auth || auth.provider !== 'google.com' || w.v !== auth.uid) return { error: 'permission-denied' };
        return { value: listDocs('polls').filter(d => d.data.owner === auth.uid) };
      }
      case 'write': { const r = apply(a.ops, auth); return r.error ? r : { value: null }; }
      case 'commit': {
        for (const rd of a.reads) { const v = docs.get(rd.path); if ((v ? v.version : 0) !== rd.version) return { value: { retry: true } }; }
        const r = apply(a.writes, auth); return r.error ? r : { value: {} };
      }
      case 'listen': {
        if (a.doc ? !check('get', a.path, auth) : !check('list', a.path + '/x', auth)) return { error: 'permission-denied' };
        const l = { id: a.id, page: source.page, path: a.path, doc: !!a.doc }; listeners.set(keyOf(source.page, a.id), l); setTimeout(() => pushTo(l), 0); return { value: null };
      }
      case 'unlisten': listeners.delete(keyOf(source.page, a.id)); return { value: null };
    }
    return { error: 'unimplemented' };
  };
  store.get = p => docs.get(p)?.data;
  // 서버가 적는 구독: { plan, state, until(ms), renews, trial, claimAt(ms), error }
  store.putSub = (uid, o) => { const ts = v => (v == null ? null : { $ts: v }), d = { plan: 'monthly', state: 'active', renews: true, trial: false, error: null, ...o }; docs.set('subs/' + uid, { data: { ...d, until: ts(d.until), claimAt: ts(d.claimAt), checkedAt: { $ts: now() } }, version: 1 }); notify(['subs/' + uid]); };
  store.putLeader = (uid, state, rev = 1) => docs.set('leaders/' + uid, { data: { json: JSON.stringify(state), rev, updatedAt: { $ts: now() } }, version: 1 });
  return store;
}

/* ---------- 기기(브라우저 컨텍스트) 하나 ---------- */
const FAKE = fs.readFileSync(new URL('./fakesdk.js', import.meta.url), 'utf8');
export async function device(browser, store, { w = 360, h = 800, date = new Date(2026, 11, 17, 12), user = null, sdk = true, ua, colorScheme, tz, clock = false, locale = 'ko-KR', touch = false, tour = false, motion = false, splash = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, locale, timezoneId: tz, acceptDownloads: true, userAgent: ua, colorScheme, hasTouch: touch, isMobile: touch, permissions: [], reducedMotion: motion ? 'no-preference' : 'reduce' });   // 움직임은 그것을 보는 시험(motion: true)에서만 켜요
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  if (sdk) {
    await ctx.exposeBinding('__fbCall', (source, op, a) => store.handle(source, op, a));
    if (user) await ctx.addInitScript(u => { if (!localStorage.getItem('__fbUser')) localStorage.setItem('__fbUser', JSON.stringify({ uid: u.uid, email: u.email, providerData: [{ providerId: 'google.com' }] })); }, user);
    await ctx.addInitScript(FAKE);
  }
  // 첫 실행 가이드는 기본으로 끄고, 가이드를 보는 검사에서만 켜요
  if (!tour) await ctx.addInitScript(() => { try { if (location.pathname.indexOf('/r/') < 0) localStorage.setItem('rota.tour.v1', '1'); } catch (e) { /* ignore */ } });
  if (!splash) await ctx.addInitScript(() => { try { sessionStorage.setItem('rota.splash', '1'); } catch (e) { /* ignore */ } });   // 로딩 화면은 그것을 보는 시험에서만 켜요
  const page = await ctx.newPage();
  page.errs = [];
  page.on('pageerror', e => page.errs.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') page.errs.push('console: ' + m.text()); });
  if (clock) await page.clock.install({ time: date }); else await page.clock.setFixedTime(date);
  return { ctx, page };
}
let pass = 0, fail = 0;
export const ok = (c, name, extra) => { if (c) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, extra === undefined ? '' : (typeof extra === 'string' ? extra : JSON.stringify(extra))); } };
export const summary = () => { console.log(`\n${pass} passed, ${fail} failed`); return fail; };

export async function bulkAdd(page, text) { await page.locator('button[data-fk=bulkopen]').click(); await page.locator('#bulk').fill(text); await page.locator('dialog[open] button[data-fk=addbulk]').click(); }

export const syncStatus = p => p.evaluate(() => window.__rota.sync.status);
export async function setTeamName(p, name, toSettings = false) {
  await p.locator('nav button', { hasText: '팀 관리' }).click();
  if (!(await p.locator('#teamName').count())) await p.locator('button[data-fk^="tcard:"]').first().click();
  await p.locator('#teamName').fill(name); await p.locator('#teamName').blur();
  if (toSettings) await p.locator('nav button', { hasText: '설정' }).click();
}
/* 아래에서 올라오는 시트: 배정표의 날짜 상세, 모이는 날, 팀장이 직접 고치기, 날짜별로 못 하는 팀원, 설정의 고르기 */
export const sheetOpen = p => p.evaluate(() => { const s = document.getElementById('sheet'); return !s.hidden && s.classList.contains('on'); });
export async function closeSheet(p) { if (await sheetOpen(p)) { await p.locator('#sheet button[data-fk=shclose]').click(); await p.waitForFunction(() => document.getElementById('sheet').hidden); } }
// 배정표에서 날짜 상세 열기. d를 안 주면 오늘 이후 첫 모이는 날 (예전에 처음부터 펼쳐져 있던 날)
export async function openDay(p, d) {
  await closeSheet(p);
  if ((await p.locator('nav button[aria-current=page]').getAttribute('data-tab')) !== 'plan') await p.locator('nav button[data-tab=plan]').click();
  if (!d) d = await p.evaluate(() => { const R = window.__rota, s = R.getState(), l = R.monthDates(s, s.month), n = new Date(), t = [n.getFullYear(), String(n.getMonth() + 1).padStart(2, '0'), String(n.getDate()).padStart(2, '0')].join('-'); return l.find(x => x >= t) || l[0]; });
  await p.locator('button[data-fk="cal:' + d + '"]').click(); await p.waitForSelector('#sheet.on #daycard');
}
export async function openSheet(p, fk) { await closeSheet(p); await p.locator('main button[data-fk="' + fk + '"]').click(); await p.waitForSelector('#sheet.on'); }

export async function setGather(p, { start, end, place, days }) {
  await p.locator('nav button', { hasText: '일정 취합' }).click();
  if (!(await p.locator('#tStart').count())) await openSheet(p, 'gather');
  if (start != null) await p.locator('#tStart').fill(start); if (end != null) await p.locator('#tEnd').fill(end);
  if (place != null) { await p.locator('#place').fill(place); await p.locator('#place').blur(); }
  await closeSheet(p);
}

// 팀 추가 화면으로 팀 만들기 (reset=true: 예시 팀에서 '새로 시작'으로 들어가요)
export async function createTeam(p, { name = '미디어팀', roles = [], members = [], reset = true, allRoles = true, weekdays = [0] } = {}) {
  const nav = t => p.locator('nav button', { hasText: t }).click();
  if (reset) { await nav('배정표'); await p.locator('main button', { hasText: '새로 시작' }).first().click(); await p.locator('dialog[open] button', { hasText: '새로 시작' }).click(); }
  else { await nav('팀 관리'); const b = p.locator('button[data-fk=pback]'); if (await b.count()) await b.click(); await p.locator('button[data-fk=teamadd]').click(); }
  await p.locator('#ntName').fill(name);
  for (const r of roles) { await p.locator('#ntRole').fill(r); await p.locator('#ntRole').press('Enter'); }
  for (const m of members) { await p.locator('#ntMember').fill(m); await p.locator('#ntMember').press('Enter'); }
  await p.locator('button[data-fk=ntcreate]').click();
  await p.waitForSelector('#newMember');
  if (weekdays) await p.evaluate(d => window.__rota.useWeekdays(d), weekdays);   // 새 팀은 모이는 요일이 비어 있어요. 시험은 매주 일요일로 시작해요 (weekdays: null이면 빈 채로)
  if (allRoles) await p.evaluate(() => window.__rota.giveAllRoles());   // 새 팀원은 역할이 비어 시작해요. 시험은 기존처럼 모든 역할을 줘요
}
export async function addRole(p, name) {
  await p.locator('nav button', { hasText: '팀 관리' }).click();
  if (!(await p.locator('#newRole').count())) await p.locator('button[data-fk^="tcard:"]').first().click();
  await p.locator('#newRole').fill(name); await p.locator('#newRole').press('Enter');
}
export async function closeDlg(p) {
  try { await p.waitForSelector('dialog[open]', { timeout: 3000 }); await p.keyboard.press('Escape'); await p.waitForSelector('dialog[open]', { state: 'detached', timeout: 2000 }).catch(() => {}); } catch (e) { /* no dialog */ }
}

// 배정결과 공유 버튼은 답을 하나라도 받은 달에만 보여요: 시험에서는 첫 팀원이 답한 것으로 해 두고 화면을 다시 그려요
export async function answerOne(p) {
  const need = await p.evaluate(() => { const R = window.__rota, s = R.getState(), m = s.month; if (!s.members.length || document.querySelector('button[data-fk=share]')) return false; s.answered[m] = [...new Set([...(s.answered[m] || []), s.members[0].id])]; return true; });
  if (need) { const cur = p.locator('nav button[aria-current=page], nav button[aria-selected=true]'); await p.locator('nav button').nth(1).click(); await p.locator('nav button').nth(0).click(); }
}
