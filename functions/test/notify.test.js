'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { handleResponseWrite, dropTokens } = require('../notify');

// 메모리에서 도는 가짜 admin. 트랜잭션은 한 번에 하나씩 처리해요.
function fake({ fail = {}, throwSend = false } = {}) {
  const docs = new Map(), sent = [];
  const ref = path => ({
    path,
    async get() { return snap(path); },
    async set(data, o) { docs.set(path, o && o.merge ? { ...docs.get(path), ...data } : { ...data }); },
    async delete() { docs.delete(path); }
  });
  const snap = path => ({ id: path.split('/').pop(), ref: ref(path), exists: docs.has(path), data: () => docs.get(path) });
  const col = path => ({
    async get() {
      const n = path.split('/').length + 1;
      return { docs: [...docs.keys()].filter(p => p.startsWith(path + '/') && p.split('/').length === n).map(snap) };
    }
  });
  let lock = Promise.resolve();
  const db = {
    doc: ref,
    collection: col,
    runTransaction(fn) {
      const run = lock.then(async () => {
        const writes = [];
        const out = await fn({ get: r => r.get(), set: (r, d, o) => writes.push([r, d, o]) });
        for (const [r, d, o] of writes) await r.set(d, o);
        return out;
      });
      lock = run.catch(() => {});
      return run;
    }
  };
  const messaging = {
    async sendEachForMulticast(m) {
      if (throwSend) throw new Error('send failed');
      sent.push(m);
      return { responses: m.tokens.map(t => (fail[t] ? { success: false, error: { code: fail[t] } } : { success: true })) };
    }
  };
  return { db, messaging, sent, docs, FieldValue: { serverTimestamp: () => 'NOW' } };
}
const poll = (over = {}) => ({ owner: 'u1', team: '미디어팀', month: '2027-01', status: 'open', members: { a: '가', b: '나' }, ...over });
function setup(o, p) {
  const f = fake(o);
  f.docs.set('polls/p1', poll(p));
  f.docs.set('pushTokens/u1/tokens/t1', { token: 'tok-1' });
  f.answer = rid => f.docs.set('polls/p1/responses/' + rid, { off: [] });
  f.run = () => handleResponseWrite(f, 'p1');
  return f;
}

test('아직 다 답하지 않으면 보내지 않아요', async () => {
  const f = setup();
  f.answer('a');
  assert.equal(await f.run(), false);
  assert.equal(f.sent.length, 0);
  assert.equal(f.docs.has('notifyState/p1'), false);
});

test('모두 답하면 한 번 보내요', async () => {
  const f = setup();
  f.answer('a'); f.answer('b');
  assert.equal(await f.run(), true);
  assert.deepEqual(f.sent[0], {
    tokens: ['tok-1'],
    notification: { title: '이날안돼요', body: '[미디어팀] 1월 링크에 팀원 2명이 모두 답했어요.' },
    android: { priority: 'high', notification: { channelId: 'answers', tag: 'p1' } },
    data: { tab: 'off', pollId: 'p1', month: '2027-01' }
  });
  assert.deepEqual(f.docs.get('notifyState/p1'), { done: true, sig: 'a,b', at: 'NOW' });
});

test('같은 상태에서 다시 불려도 또 보내지 않아요', async () => {
  const f = setup();
  f.answer('a'); f.answer('b');
  await f.run(); await f.run();
  assert.equal(f.sent.length, 1);
});

test('마지막 두 답이 동시에 와도 한 번만 보내요', async () => {
  const f = setup();
  f.answer('a'); f.answer('b');
  await Promise.all([f.run(), f.run()]);
  assert.equal(f.sent.length, 1);
});

test('팀원이 늘고 다시 모두 답하면 또 보내요', async () => {
  const f = setup();
  f.answer('a'); f.answer('b');
  await f.run();
  f.docs.set('polls/p1', poll({ members: { a: '가', b: '나', c: '다' } }));
  await f.run();
  assert.equal(f.docs.get('notifyState/p1').done, false);
  assert.equal(f.sent.length, 1);
  f.answer('c');
  await f.run();
  assert.equal(f.sent.length, 2);
  assert.match(f.sent[1].notification.body, /팀원 3명/);
});

test('답이 지워졌다가 다시 들어오면 또 보내요', async () => {
  const f = setup();
  f.answer('a'); f.answer('b'); await f.run();
  f.docs.delete('polls/p1/responses/b'); await f.run();
  f.answer('b'); await f.run();
  assert.equal(f.sent.length, 2);
});

test('확정된 링크, 지워진 링크, 빈 명단은 아무것도 하지 않아요', async () => {
  for (const p of [{ status: 'confirmed' }, { members: {} }]) {
    const f = setup({}, p);
    f.answer('a'); f.answer('b');
    assert.equal(await f.run(), false);
    assert.equal(f.sent.length, 0);
  }
  const g = setup();
  g.docs.delete('polls/p1');
  assert.equal(await g.run(), false);
});

test('명단에 없는 new_ 답은 세지 않아요', async () => {
  const f = setup();
  f.answer('a'); f.answer('new_abcdefghij0123456789');
  assert.equal(await f.run(), false);
  f.answer('b');
  assert.equal(await f.run(), true);
  assert.match(f.sent[0].notification.body, /팀원 2명/);
});

test('못 쓰게 된 토큰만 지워요', async () => {
  const f = setup({ fail: { gone: 'messaging/registration-token-not-registered', bad: 'messaging/invalid-registration-token', busy: 'messaging/internal-error' } });
  for (const t of ['gone', 'bad', 'busy']) f.docs.set('pushTokens/u1/tokens/' + t, { token: t });
  f.answer('a'); f.answer('b');
  await f.run();
  assert.deepEqual([...f.docs.keys()].filter(k => k.startsWith('pushTokens/')).sort(), ['pushTokens/u1/tokens/busy', 'pushTokens/u1/tokens/t1']);
});

test('보내기가 실패하면 다음에 다시 시도해요', async () => {
  const f = setup({ throwSend: true });
  f.answer('a'); f.answer('b');
  await assert.rejects(f.run());
  assert.equal(f.docs.get('notifyState/p1').done, false);
});

test('토큰이 없으면 보내지 않아요', async () => {
  const f = setup();
  f.docs.delete('pushTokens/u1/tokens/t1');
  f.answer('a'); f.answer('b');
  await f.run();
  assert.equal(f.sent.length, 0);
});

test('계정을 지우면 그 계정의 토큰만 지워요', async () => {
  const f = setup();
  f.docs.set('pushTokens/u1/tokens/t2', { token: 'tok-2' });
  f.docs.set('pushTokens/u2/tokens/t3', { token: 'tok-3' });
  await dropTokens(f, 'u1');
  assert.deepEqual([...f.docs.keys()].filter(k => k.startsWith('pushTokens/')), ['pushTokens/u2/tokens/t3']);
});
