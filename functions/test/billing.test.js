'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { playClient, toSub, handleClaim, refreshSubs, handleGift, dropSub, sha256 } = require('../billing');

const NOW = Date.parse('2027-01-10T00:00:00Z'), HOUR = 3600e3, DAY = 24 * HOUR;
const iso = t => new Date(t).toISOString();
const ts = t => ({ toMillis: () => t });
console.log = console.error = () => {};

// 메모리에서 도는 가짜 db. 트랜잭션은 한 번에 하나씩, 쓰기 뒤의 읽기는 막아요
function fakeDb() {
  const docs = new Map(), fail = new Set();
  const ref = path => ({
    path,
    async get() { return snap(path); },
    async set(data, o) { docs.set(path, o && o.merge ? { ...docs.get(path), ...data } : { ...data }); },
    async update(data) { if (!docs.has(path)) throw new Error('no doc'); docs.set(path, { ...docs.get(path), ...data }); },
    async delete() { docs.delete(path); }
  });
  const snap = path => ({ id: path.split('/').pop(), ref: ref(path), exists: docs.has(path), data: () => docs.get(path) });
  const query = (col, field, op, value, after, max = Infinity) => ({
    startAfter: s => query(col, field, op, value, s.ref.path, max),
    limit: n => query(col, field, op, value, after, n),
    async get() {
      if (fail.has(value)) throw new Error('query failed');
      const match = v => (op === 'in' ? value.includes(v) : v === value);
      const paths = [...docs.keys()].sort()
        .filter(p => p.startsWith(col + '/') && match(docs.get(p)[field]) && (!after || p > after));
      return { docs: paths.slice(0, max).map(snap) };
    }
  });
  let lock = Promise.resolve();
  const db = {
    doc: ref,
    collection: col => ({ where: (f, op, v) => query(col, f, op, v) }),
    runTransaction(fn) {
      const run = lock.then(async () => {
        const writes = [];
        const out = await fn({
          get: r => { assert.equal(writes.length, 0, 'read after write'); return r.get(); },
          set: (r, d, o) => writes.push([r, d, o])
        });
        for (const [r, d, o] of writes) await r.set(d, o);
        return out;
      });
      lock = run.catch(() => {});
      return run;
    }
  };
  return { db, docs, fail };
}

// answers: 토큰 → API 답, 또는 오류 상태 번호
function setup(answers = {}) {
  const f = fakeDb();
  const calls = { get: [], ack: [] };
  let running = 0;
  f.answers = answers;
  f.calls = calls;
  f.peak = 0;
  f.ackFails = false;
  f.clock = NOW;
  f.now = () => f.clock;
  f.FieldValue = { serverTimestamp: () => ts(f.clock) };
  f.play = {
    async get(token) {
      calls.get.push(token);
      f.peak = Math.max(f.peak, ++running);
      await new Promise(r => setImmediate(r));
      running--;
      const a = f.answers[token];
      if (a === undefined || typeof a === 'number') throw Object.assign(new Error('x'), { status: a === undefined ? 404 : a });
      return a;
    },
    async acknowledge(token) {
      calls.ack.push(token);
      if (f.ackFails) throw Object.assign(new Error('x'), { status: 500 });
    }
  };
  f.claim = (uid, token, at = f.clock) => handleClaim(f, uid, { token, at: ts(at) });
  f.sub = uid => f.docs.get('subs/' + uid);
  f.token = t => f.docs.get('subTokens/' + sha256(t));
  return f;
}
function api({ state = 'ACTIVE', until = NOW + 30 * DAY, plan = 'monthly', offer, phase, renews = true, ack = 'ACKNOWLEDGED', account, linked, product = 'plus' } = {}) {
  return {
    subscriptionState: 'SUBSCRIPTION_STATE_' + state,
    acknowledgementState: 'ACKNOWLEDGEMENT_STATE_' + ack,
    lineItems: [{
      productId: product, expiryTime: iso(until), autoRenewingPlan: { autoRenewEnabled: renews },
      offerDetails: { basePlanId: plan, ...(offer && { offerId: offer }) }, ...(phase && { offerPhase: phase })
    }],
    ...(account && { externalAccountIdentifiers: { obfuscatedExternalAccountId: account } }),
    ...(linked && { linkedPurchaseToken: linked })
  };
}
const until = s => s.until.getTime();

/* ---------- 답 바꾸기 ---------- */
test('API 답을 구독 상태로 바꿔요', () => {
  assert.deepEqual(toSub(api({ plan: 'yearly', offer: 'trial' })),
    { plan: 'yearly', state: 'active', until: new Date(NOW + 30 * DAY), renews: true, trial: true });
  const states = { ACTIVE: 'active', IN_GRACE_PERIOD: 'grace', ON_HOLD: 'hold', PAUSED: 'paused', CANCELED: 'canceled',
    EXPIRED: 'expired', PENDING: 'pending', PENDING_PURCHASE_CANCELED: 'none', UNSPECIFIED: 'none' };
  for (const [from, to] of Object.entries(states)) assert.equal(toSub(api({ state: from })).state, to);
});

test('무료 기간은 지금 단계가 있으면 그것으로 봐요', () => {
  assert.equal(toSub(api({ offer: 'trial', phase: { basePrice: {} } })).trial, false);
  assert.equal(toSub(api({ phase: { freeTrial: {} } })).trial, true);
  assert.equal(toSub(api()).trial, false);
});

test('plus 가 아니면 null, 빠진 칸은 비워요', () => {
  assert.equal(toSub(api({ product: 'other' })), null);
  assert.equal(toSub({}), null);
  assert.deepEqual(toSub({ lineItems: [{ productId: 'plus' }] }), { plan: null, state: 'none', until: null, renews: false, trial: false });
});

test('줄이 여러 개면 가장 늦게 끝나는 plus 를 봐요', () => {
  const a = api();
  a.lineItems.push(api({ plan: 'yearly', until: NOW + 300 * DAY }).lineItems[0], api({ product: 'x', until: NOW + 900 * DAY }).lineItems[0]);
  assert.equal(toSub(a).plan, 'yearly');
});

test('play 클라이언트는 정해진 주소를 부르고, 오류에는 상태 번호만 남겨요', async () => {
  const seen = [];
  const ok = playClient({ async request(o) { seen.push(o); return { data: { a: 1 } }; } });
  assert.deepEqual(await ok.get('tok/1'), { a: 1 });
  await ok.acknowledge('tok/1');
  const base = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/com.zihozium.inalandwaeyo/purchases';
  assert.equal(seen[0].url, base + '/subscriptionsv2/tokens/tok%2F1');
  assert.equal(seen[0].method, 'GET');
  assert.equal(seen[1].url, base + '/subscriptions/plus/tokens/tok%2F1:acknowledge');
  assert.equal(seen[1].method, 'POST');
  const bad = playClient({ async request() { throw Object.assign(new Error('secret-token'), { response: { status: 410 } }); } });
  await assert.rejects(bad.get('t'), e => e.status === 410 && !/secret/.test(e.message));
  const net = playClient({ async request() { throw new Error('offline'); } });
  await assert.rejects(net.get('t'), e => e.status === 0);
});

/* ---------- claim ---------- */
test('확인한 구독을 적고 토큰을 묶어요', async () => {
  const f = setup({ t1: api({ account: sha256('u1'), ack: 'PENDING' }) });
  await f.claim('u1', 't1', NOW - 5);
  const s = f.sub('u1');
  assert.deepEqual([s.plan, s.state, until(s), s.renews, s.trial, s.error], ['monthly', 'active', NOW + 30 * DAY, true, false, null]);
  assert.equal(s.claimAt.toMillis(), NOW - 5);
  assert.equal(s.checkedAt.toMillis(), NOW);
  assert.equal(f.token('t1').uid, 'u1');
  assert.equal(f.token('t1').token, 't1');
  assert.deepEqual(f.calls.ack, ['t1']);
  assert.equal(f.token('t1').ackPending, false);
});

test('지워진 claim 은 아무것도 하지 않아요', async () => {
  const f = setup();
  await handleClaim(f, 'u1', null);
  assert.equal(f.docs.size, 0);
});

test('이미 확인했거나 쓸 수 없는 상태면 acknowledge 하지 않아요', async () => {
  const f = setup({ t1: api(), t2: api({ state: 'PENDING', ack: 'PENDING' }), t3: api({ state: 'EXPIRED', ack: 'PENDING', until: NOW - 1 }) });
  for (const [u, t] of [['a', 't1'], ['b', 't2'], ['c', 't3']]) await f.claim(u, t);
  assert.equal(f.calls.ack.length, 0);
});

test('유예 기간과 해지 예약도 acknowledge 해요', async () => {
  const f = setup({ t1: api({ state: 'IN_GRACE_PERIOD', ack: 'PENDING' }), t2: api({ state: 'CANCELED', ack: 'PENDING', renews: false }) });
  await f.claim('a', 't1'); await f.claim('b', 't2');
  assert.deepEqual(f.calls.ack, ['t1', 't2']);
});

test('acknowledge 가 실패해도 구독은 남고, 다음 확인 때 다시 해요', async () => {
  const f = setup({ t1: api({ ack: 'PENDING' }) });
  f.ackFails = true;
  await f.claim('u1', 't1');
  assert.equal(f.sub('u1').state, 'active');
  assert.equal(f.token('t1').ackPending, true);
  f.ackFails = false;
  f.clock += HOUR;
  assert.equal(await refreshSubs(f), 1);
  assert.equal(f.calls.ack.length, 2);
  assert.equal(f.token('t1').ackPending, false);
});

test('살 때의 계정 표시가 달라도 아직 묶이지 않은 토큰이면 써요 (계정을 지우고 다시 만든 사람)', async () => {
  const f = setup({ t1: api({ account: sha256('old-uid'), ack: 'PENDING' }) });
  await f.claim('u1', 't1');
  assert.deepEqual([f.sub('u1').state, f.sub('u1').error, f.token('t1').uid], ['active', null, 'u1']);
  assert.equal(f.calls.ack.length, 1);
  // 이미 묶인 토큰은 다른 계정이 쓸 수 없어요
  await f.claim('u2', 't1');
  assert.deepEqual([f.sub('u2').state, f.sub('u2').error, f.token('t1').uid], ['none', 'other-account', 'u1']);
});

test('계정 표시가 없으면 먼저 쓴 계정에만 묶여요', async () => {
  const f = setup({ t1: api({ ack: 'PENDING' }) });
  await Promise.all([f.claim('u1', 't1'), f.claim('u2', 't1')]);
  assert.equal(f.token('t1').uid, 'u1');
  assert.equal(f.sub('u1').state, 'active');
  assert.deepEqual([f.sub('u2').state, f.sub('u2').error], ['none', 'other-account']);
  assert.equal(f.calls.ack.length, 1);
});

test('잘못된 토큰은 invalid, 그 밖의 실패는 retry', async () => {
  for (const [status, error] of [[400, 'invalid'], [404, 'invalid'], [410, 'invalid'], [401, 'retry'], [403, 'retry'], [500, 'retry'], [0, 'retry']]) {
    const f = setup({ t1: status });
    await f.claim('u1', 't1');
    assert.equal(f.sub('u1').error, error, String(status));
    assert.equal(f.token('t1'), undefined);
  }
  const f = setup({ t1: api({ product: 'other' }) });
  await f.claim('u1', 't1');
  assert.equal(f.sub('u1').error, 'invalid');
  await f.claim('u2', 123);
  assert.equal(f.sub('u2').error, 'invalid');
});

test('오류는 있던 구독을 지우지 않아요', async () => {
  const f = setup({ t1: api(), t2: 500, t3: api(), t4: api({ product: 'other' }) });
  await f.claim('u2', 't3');   // 남의 것이 된 토큰
  await f.claim('u1', 't1');
  for (const t of ['t2', 't3', 't4', 'nothing']) {
    f.clock += 1000;
    await f.claim('u1', t);
    const s = f.sub('u1');
    assert.deepEqual([s.plan, s.state, until(s)], ['monthly', 'active', NOW + 30 * DAY]);
    assert.notEqual(s.error, null);
    assert.equal(s.claimAt.toMillis(), f.clock);
  }
  await f.claim('u1', 't1');
  assert.equal(f.sub('u1').error, null);
});

test('늦게 처리된 옛 claim 은 claimAt 과 오류를 덮지 않아요', async () => {
  const f = setup({ t1: api(), t2: 500 });
  await f.claim('u1', 't1', NOW);
  await f.claim('u1', 't2', NOW - 10);
  assert.equal(f.sub('u1').error, null);
  await f.claim('u1', 't1', NOW - 10);
  assert.equal(f.sub('u1').claimAt.toMillis(), NOW);
});

test('옛 구독을 올려도 더 오래가는 구독이 남아요', async () => {
  const f = setup({ long: api({ plan: 'yearly', until: NOW + 300 * DAY }), short: api({ state: 'CANCELED', until: NOW + DAY }), dead: api({ state: 'EXPIRED', until: NOW - DAY }) });
  await f.claim('u1', 'long');
  await f.claim('u1', 'short');
  await f.claim('u1', 'dead');
  assert.deepEqual([f.sub('u1').plan, f.sub('u1').state], ['yearly', 'active']);
});

test('같은 토큰이 환불 등으로 끝나면 상태가 내려가요', async () => {
  const f = setup({ t1: api() });
  await f.claim('u1', 't1');
  f.answers.t1 = api({ state: 'EXPIRED', until: NOW - 1 });
  await f.claim('u1', 't1');
  assert.equal(f.sub('u1').state, 'expired');
});

test('요금제를 바꾸면 옛 토큰을 빼요', async () => {
  const f = setup({ old: api({ until: NOW + 300 * DAY }), neu: api({ plan: 'yearly', until: NOW + 20 * DAY, linked: 'old' }) });
  await f.claim('u1', 'old');
  await f.claim('u1', 'neu');
  assert.equal(f.token('old').retired, true);
  assert.equal(f.sub('u1').plan, 'yearly');
  // 뺀 토큰은 다시 올려도 살아나지 않고, 다른 계정이 가져갈 수도 없어요
  f.answers.old = api({ until: NOW + 300 * DAY, ack: 'PENDING' });
  await f.claim('u1', 'old');
  assert.equal(f.sub('u1').plan, 'yearly');
  assert.equal(f.calls.ack.length, 0);
  await f.claim('u2', 'old');
  assert.equal(f.sub('u2').error, 'other-account');
});

test('결제 대기 중인 변경과 남의 토큰은 빼지 않아요', async () => {
  const f = setup({ old: api(), wait: api({ state: 'PENDING', linked: 'old' }), mine: api({ linked: 'old' }) });
  await f.claim('u1', 'old');
  await f.claim('u1', 'wait');
  assert.equal(f.token('old').retired, undefined);
  assert.equal(f.sub('u1').state, 'active');
  await f.claim('u2', 'mine');
  assert.equal(f.token('old').retired, undefined);
});

/* ---------- 예약 확인 ---------- */
const seed = (f, uid, over = {}, checked = f.clock) => {
  const sub = { plan: 'monthly', state: 'active', until: new Date(NOW + 30 * DAY), renews: true, trial: false, ...over };
  f.docs.set('subs/' + uid, { ...sub, checkedAt: ts(checked), claimAt: ts(1), error: null });
  f.docs.set('subTokens/' + sha256('t-' + uid), { uid, token: 't-' + uid, at: ts(1), ...sub });
};

test('끝날 때가 됐거나 하루 넘게 안 본 구독만 확인해요', async () => {
  const f = setup();
  seed(f, 'soon', { until: new Date(NOW + HOUR) });
  seed(f, 'past', { state: 'hold', until: new Date(NOW - DAY) });
  seed(f, 'stale', {}, NOW - DAY);
  seed(f, 'wait', { state: 'pending', until: null }, NOW - DAY);
  seed(f, 'fresh');
  seed(f, 'fresh-wait', { state: 'pending', until: null });
  seed(f, 'ended', { state: 'expired', until: new Date(NOW - DAY) }, NOW - 9 * DAY);
  seed(f, 'nothing', { state: 'none', until: null }, NOW - 9 * DAY);
  for (const u of ['soon', 'past', 'stale', 'wait']) f.answers['t-' + u] = api();
  assert.equal(await refreshSubs(f), 4);
  assert.deepEqual(f.calls.get.sort(), ['t-past', 't-soon', 't-stale', 't-wait']);
  assert.equal(f.sub('past').state, 'active');
  assert.equal(f.sub('past').claimAt.toMillis(), 1);
});

test('여러 쪽을 끝까지 보고, 한 번에 조금씩 해요', async () => {
  const f = setup();
  for (let i = 0; i < 230; i++) { const u = 'u' + String(i).padStart(3, '0'); seed(f, u, {}, NOW - DAY); f.answers['t-' + u] = api(); }
  assert.equal(await refreshSubs(f), 230);
  assert.equal(f.calls.get.length, 230);
  assert.equal(f.peak, 5);
});

test('한 계정이 실패해도 나머지는 확인해요', async () => {
  const f = setup();
  for (const u of ['a', 'b', 'c']) seed(f, u, {}, NOW - DAY);
  f.answers['t-a'] = 500;
  f.answers['t-b'] = api({ state: 'ON_HOLD', until: NOW - 1 });
  f.answers['t-c'] = api();
  f.fail.add('c');
  await refreshSubs(f);
  assert.deepEqual([f.sub('a').state, f.sub('a').error, until(f.sub('a'))], ['active', 'retry', NOW + 30 * DAY]);
  assert.equal(f.sub('b').state, 'hold');
  assert.equal(f.sub('c').checkedAt.toMillis(), NOW - DAY);
});

test('다시 되면 retry 는 지우고, claim 의 오류는 남겨요', async () => {
  const f = setup();
  for (const [u, error] of [['a', 'retry'], ['b', 'other-account']]) {
    seed(f, u, {}, NOW - DAY);
    f.docs.get('subs/' + u).error = error;
    f.answers['t-' + u] = api();
  }
  await refreshSubs(f);
  assert.equal(f.sub('a').error, null);
  assert.equal(f.sub('b').error, 'other-account');
});

test('같은 토큰으로 다시 물으면 Play에서 해지한 것이 바로 보여요', async () => {
  const f = setup({ t1: api() });
  await f.claim('u1', 't1');
  assert.deepEqual([f.sub('u1').state, f.sub('u1').renews], ['active', true]);
  f.answers.t1 = api({ state: 'CANCELED', renews: false });
  f.clock += 60e3;
  await f.claim('u1', 't1', f.clock);
  assert.deepEqual([f.sub('u1').state, f.sub('u1').renews, f.sub('u1').claimAt.toMillis()], ['canceled', false, f.clock]);
});

test('살 때 구글에 묻지 못한 구매는 매시간 다시 물어서 켜요', async () => {
  const f = setup({ t1: 401 });
  f.docs.set('subClaims/u1', { token: 't1', at: ts(NOW) });
  await f.claim('u1', 't1');
  assert.deepEqual([f.sub('u1').state, f.sub('u1').error, f.token('t1')], ['none', 'retry', undefined]);
  f.clock += HOUR;
  await refreshSubs(f);   // 아직 권한이 없어요
  assert.deepEqual([f.sub('u1').state, f.sub('u1').error], ['none', 'retry']);
  f.answers.t1 = api({ ack: 'PENDING' });
  f.clock += HOUR;
  await refreshSubs(f);
  assert.deepEqual([f.sub('u1').state, f.sub('u1').error, f.token('t1').uid, f.sub('u1').claimAt.toMillis()], ['active', null, 'u1', NOW]);
  assert.equal(f.calls.ack.length, 1);
  // 계정을 지운 사람 것은 건너뛰어요
  f.docs.set('subs/gone', { state: 'none', error: 'retry' });
  await refreshSubs(f);
  assert.equal(f.docs.has('subTokens/' + sha256('gone')), false);
});

test('오류 기록에는 상태와 이유 이름만 남겨요', async () => {
  const play = playClient({ request: async () => { throw Object.assign(new Error('https://x/tokens/SECRET'), { response: { status: 401, data: { error: { errors: [{ reason: 'permissionDenied', message: 'SECRET' }] } } } }); } });
  await assert.rejects(play.get('SECRET'), e => e.status === 401 && e.reason === 'permissionDenied' && !JSON.stringify([e.message, e]).includes('SECRET'));
});

test('구글에서 사라진 토큰은 기간이 지난 뒤에 끝난 것으로 해요', async () => {
  const f = setup();
  seed(f, 'past', { until: new Date(NOW - 1) });
  seed(f, 'future', {}, NOW - DAY);
  f.answers['t-past'] = 410;
  await refreshSubs(f);
  assert.deepEqual([f.sub('past').state, f.sub('past').renews, f.sub('past').error], ['expired', false, null]);
  assert.deepEqual([f.sub('future').state, f.sub('future').error], ['active', null]);
  assert.equal(f.sub('future').checkedAt.toMillis(), NOW);
});

/* ---------- 계정 지우기 ---------- */
test('계정을 지우면 그 계정의 구독 기록을 모두 지워요', async () => {
  const f = setup({ a: api(), b: api({ linked: 'a' }), c: api() });
  await f.claim('u1', 'a'); await f.claim('u1', 'b'); await f.claim('u2', 'c');
  f.docs.set('subClaims/u1', { token: 'b' });
  await dropSub(f, 'u1');
  assert.deepEqual([...f.docs.keys()].sort(), ['subTokens/' + sha256('c'), 'subs/u2']);
});

/* ---------- 무료로 드리는 플러스 ---------- */
const withAuth = f => Object.assign(f, { auth: { getUserByEmail: async m => { if (m === 'a@b.c') return { uid: 'u1' }; throw Object.assign(new Error('x'), { code: m === 'down@b.c' ? 'app/network' : 'auth/user-not-found' }); } } });

test('메일 문서를 만들면 플러스가 켜지고 지우면 꺼져요', async () => {
  const f = withAuth(setup());
  f.docs.set('gifts/A@b.c', {});
  assert.equal(await handleGift(f, 'A@b.c', true), true);
  assert.deepEqual([f.sub('u1').gift, f.sub('u1').state, f.sub('u1').error, f.docs.get('gifts/A@b.c').state], [true, 'none', null, '켜짐']);
  f.docs.delete('gifts/A@b.c');
  assert.equal(await handleGift(f, 'A@b.c', false), true);
  assert.equal(f.sub('u1').gift, false);
  assert.equal(f.docs.has('gifts/A@b.c'), false, '지운 문서를 다시 만들지 않아요');
});

test('무료로 드린 표시는 구독을 사고, 확인에 실패하고, 끝나도 남아요', async () => {
  const f = withAuth(setup({ t1: api({ until: NOW + HOUR }), t2: 503 }));
  await handleGift(f, 'a@b.c', true);
  await f.claim('u1', 't1');
  assert.deepEqual([f.sub('u1').gift, f.sub('u1').state], [true, 'active']);
  f.answers.t1 = api({ state: 'EXPIRED', until: NOW + HOUR, renews: false });
  f.clock = NOW + 2 * HOUR; await refreshSubs(f);
  assert.deepEqual([f.sub('u1').gift, f.sub('u1').state], [true, 'expired']);
  await f.claim('u1', 't2');
  assert.deepEqual([f.sub('u1').gift, f.sub('u1').error], [true, 'retry']);
  // 이미 산 사람에게 드리거나 거둬도 산 것은 그대로예요
  const g = withAuth(setup({ t1: api() }));
  await g.claim('u1', 't1'); await handleGift(g, 'a@b.c', true); await handleGift(g, 'a@b.c', false);
  assert.deepEqual([g.sub('u1').gift, g.sub('u1').state, g.sub('u1').renews], [false, 'active', true]);
});

test('계정이 없는 메일은 까닭을 적고, 잠깐의 오류는 다시 던져요', async () => {
  const f = withAuth(setup());
  assert.equal(await handleGift(f, 'no@b.c', true), false);
  assert.match(f.docs.get('gifts/no@b.c').state, /로그인한 계정이 없어요/);
  assert.equal(await handleGift(f, 'gone@b.c', false), false);
  assert.equal(f.docs.has('gifts/gone@b.c'), false);
  await assert.rejects(handleGift(f, 'down@b.c', true));
});

test('계정을 지우면 메일이 적힌 문서도 지워요', async () => {
  const f = withAuth(setup());
  await handleGift(f, 'a@b.c', true);
  await dropSub(f, 'u1', 'a@b.c');
  assert.deepEqual([f.docs.has('gifts/a@b.c'), f.docs.has('subs/u1')], [false, false]);
});
