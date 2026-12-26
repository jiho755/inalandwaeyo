'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { handleResponseWrite, handleNewMember, handleSwapWrite, handleAckWrite, dutySig, dropTokens, buildSwapMessage, swapEvent } = require('../notify');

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

/* ---------- 대타 요청 ---------- */
const at = ms => ({ toMillis: () => ms });
const sw = (over = {}) => ({ date: '2027-01-10', role: '음향', from: 'a', fromName: '민수', status: 'open', createdAt: at(1), ...over });

test('대타 알림은 새 요청과 수락에만 보내요', () => {
  assert.equal(swapEvent(null, sw()), 'request');
  assert.equal(swapEvent(sw({ status: 'cancelled' }), sw({ createdAt: at(2) })), 'request');
  assert.equal(swapEvent(sw(), sw({ status: 'pending', to: 'b', toName: '지영' })), 'accept');
  assert.equal(swapEvent(sw({ status: 'pending' }), sw()), null, '팀장 거절');
  assert.equal(swapEvent(sw({ status: 'pending' }), sw({ status: 'done' })), null, '팀장 승인');
  assert.equal(swapEvent(sw(), sw({ status: 'cancelled' })), null);
  assert.equal(swapEvent(sw({ status: 'pending' }), sw({ status: 'pending' })), null);
  assert.equal(swapEvent(sw(), null), null, '삭제');
});

test('대타 알림 문구와 데이터', () => {
  const p = poll({ status: 'confirmed' });
  const m = buildSwapMessage('p1', 's1', p, sw(), 'request');
  assert.equal(m.notification.body, '[미디어팀] 민수님이 1월 10일 음향 대타를 요청했어요.');
  assert.deepEqual(m.data, { tab: 'plan', pollId: 'p1', month: '2027-01' });
  assert.deepEqual(m.android.notification, { channelId: 'answers', tag: 'p1_s1' });
  assert.equal(buildSwapMessage('p1', 's1', p, sw({ toName: '지영' }), 'accept').notification.body, '[미디어팀] 지영님이 1월 10일 음향을 대신하겠다고 했어요. 승인해 주세요.');
  assert.ok(buildSwapMessage('p1', 's1', p, sw({ role: '안내', toName: '지영' }), 'accept').notification.body.includes('안내를 대신'));
});

test('대타 알림은 팀장 토큰으로 가요', async () => {
  const f = setup({}, { status: 'confirmed' });
  assert.equal(await handleSwapWrite(f, 'p1', 's1', null, sw()), true);
  assert.deepEqual(f.sent[0].tokens, ['tok-1']);
  assert.equal(await handleSwapWrite(f, 'p1', 's1', sw({ status: 'pending' }), sw()), false);
  assert.equal(await handleSwapWrite(f, 'nope', 's1', null, sw()), false);
  assert.equal(f.sent.length, 1);
});

test('링크로 새로 들어온 사람은 처음 만들어질 때 한 번 알려요', async () => {
  const f = setup(), rid = 'new_' + 'a'.repeat(20), answer = { name: '새내기', off: [], roles: ['접수'] };
  assert.equal(await handleNewMember(f, 'p1', rid, null, answer), true);
  assert.equal(f.sent[0].notification.body, '[미디어팀] 새내기님이 링크로 들어와 답했어요.');
  assert.equal(f.sent[0].android.notification.channelId, 'answers');
  assert.equal(f.sent[0].android.notification.tag, 'p1_' + rid);
  assert.deepEqual(f.sent[0].data, { tab: 'off', pollId: 'p1', month: '2027-01' });
});

test('고친 답, 지운 답, 명단에 있는 사람, new_ 가 아닌 답, 지워진 링크는 새 팀원 알림이 없어요', async () => {
  const rid = 'new_' + 'a'.repeat(20), answer = { name: '새내기', off: [] };
  const f = setup();
  assert.equal(await handleNewMember(f, 'p1', rid, answer, answer), false);
  assert.equal(await handleNewMember(f, 'p1', rid, answer, null), false);
  assert.equal(await handleNewMember(f, 'p1', 'a', null, answer), false);
  assert.equal(await handleNewMember(f, 'nope', rid, null, answer), false);
  const g = setup(undefined, { members: { [rid]: '새내기' } });
  assert.equal(await handleNewMember(g, 'p1', rid, null, answer), false);
  assert.equal(f.sent.length + g.sent.length, 0);
});

test('요청한 폰이 취소하면 팀장에게 알려요 (열쇠 문서를 같은 시각에 다시 써요)', async () => {
  for (const status of ['open', 'pending']) {
    const f = setup({}, { status: 'confirmed' });
    f.docs.set('polls/p1/swapKeys/s1', { key: 'k', at: at(500) });
    assert.equal(await handleSwapWrite(f, 'p1', 's1', sw({ status }), sw({ status: 'cancelled', decidedAt: at(500) })), true);
    assert.equal(f.sent[0].notification.body, '[미디어팀] 민수님이 1월 10일 음향 대타 요청을 취소했어요.');
    assert.deepEqual(f.sent[0].data, { tab: 'plan', pollId: 'p1', month: '2027-01' });
    assert.deepEqual(f.sent[0].android.notification, { channelId: 'answers', tag: 'p1_s1' });
  }
});

test('팀장이 닫은 요청, 열쇠가 없는 요청, 이미 끝난 요청은 취소 알림이 없어요', async () => {
  const f = setup({}, { status: 'confirmed' });
  const closed = sw({ status: 'cancelled', decidedAt: at(900) });
  assert.equal(await handleSwapWrite(f, 'p1', 's1', sw(), closed), false, '열쇠 문서 없음');
  f.docs.set('polls/p1/swapKeys/s1', { key: 'k', at: at(500) });
  assert.equal(await handleSwapWrite(f, 'p1', 's1', sw(), closed), false, '팀장이 닫음');
  assert.equal(await handleSwapWrite(f, 'p1', 's1', sw({ status: 'pending' }), closed), false);
  assert.equal(await handleSwapWrite(f, 'p1', 's1', sw({ status: 'done' }), sw({ status: 'cancelled', decidedAt: at(500) })), false);
  assert.equal(f.sent.length, 0);
});

test('모두 답했다고 알린 뒤 팀원이 답을 다시 보내면 그 사람을 알려요', async () => {
  const f = setup();
  f.answer('a'); f.answer('b'); await f.run();
  const before = { off: [], at: 1 }, after = { off: ['2027-01-10'], at: 2 };
  f.docs.set('polls/p1/responses/b', after);
  assert.equal(await handleResponseWrite(f, 'p1', { rid: 'b', before, after }), true);
  assert.equal(f.sent.length, 2);
  assert.deepEqual(f.sent[1].notification, { title: '이날안돼요', body: '[미디어팀] 1월 링크에 나님이 답을 다시 보냈어요.' });
  assert.equal(f.sent[1].android.notification.tag, 'p1_re_b');
  assert.equal(f.docs.get('notifyState/p1').done, true);
});

test('같은 날짜로 다시 보내도(보낸 시각이 바뀌면) 알려요', async () => {
  const f = setup();
  f.answer('a'); f.answer('b'); await f.run();
  assert.equal(await handleResponseWrite(f, 'p1', { rid: 'a', before: { off: [], at: 1 }, after: { off: [], at: 5 } }), true);
  assert.equal(f.sent.length, 2);
});

test('내용과 시각이 그대로인 쓰기, 명단 밖 사람, 지운 답은 다시 알리지 않아요', async () => {
  const f = setup();
  f.answer('a'); f.answer('b'); await f.run();
  assert.equal(await handleResponseWrite(f, 'p1', { rid: 'a', before: { off: [], at: 1 }, after: { off: [], at: 1 } }), false);
  assert.equal(await handleResponseWrite(f, 'p1', { rid: 'zz', before: null, after: { off: [], at: 2 } }), false);
  assert.equal(await handleResponseWrite(f, 'p1', { rid: 'a', before: { off: [], at: 1 }, after: null }), false);
  assert.equal(f.sent.length, 1);
});

/* ---------- 배정 확인 ---------- */
const slot = (role, id) => ({ role, memberId: id, name: id });
function ackSetup(o, over = {}) {
  const f = setup(o, { status: 'confirmed', members: { a: '가', b: '나', c: '다' },
    assignments: { '2027-01-03': [slot('음향', 'a'), slot('영상', 'b')], '2027-01-10': [slot('음향', 'b'), slot('영상', null)] }, ...over });
  f.now = () => Date.parse('2026-12-26T06:00:00Z');
  f.ack = async (id, duty = dutySig(f.docs.get('polls/p1').assignments, id)) => {
    const d = { duty, at: 'NOW' }; f.docs.set('polls/p1/acks/' + id, d); return handleAckWrite(f, 'p1', d);
  };
  return f;
}

test('맡은 사람이 모두 배정을 확인하면 한 번 알려요 (맡은 자리가 없는 사람은 안 기다려요)', async () => {
  const f = ackSetup();
  assert.equal(await f.ack('a'), false);
  assert.equal(await f.ack('b'), true);
  assert.deepEqual(f.sent, [{
    tokens: ['tok-1'],
    notification: { title: '이날안돼요', body: '[미디어팀] 1월 배정을 맡은 2명이 모두 확인했어요.' },
    android: { priority: 'high', notification: { channelId: 'answers', tag: 'p1_ack' } },
    data: { tab: 'plan', pollId: 'p1', month: '2027-01' }
  }]);
  assert.equal(await f.ack('b'), false, '다른 폰에서 또 눌러도');
  f.now = () => Date.parse('2027-01-05T06:00:00Z');
  assert.equal(await f.ack('b'), false, '첫 날이 지난 뒤에 또 눌러도');
  assert.equal(f.sent.length, 1);
});

test('마지막 두 확인이 동시에 와도 한 번만 보내요', async () => {
  const f = ackSetup();
  assert.deepEqual((await Promise.all([f.ack('a'), f.ack('b')])).filter(Boolean).length, 1);
  assert.equal(f.sent.length, 1);
});

test('배정이 바뀌면 바뀐 사람이 다시 확인했을 때 또 알려요', async () => {
  const f = ackSetup();
  await f.ack('a'); await f.ack('b');
  const p = f.docs.get('polls/p1');
  f.docs.set('polls/p1', { ...p, assignments: { ...p.assignments, '2027-01-10': [slot('음향', 'c')] } });
  assert.equal(await f.ack('c'), false, 'b 의 배정도 바뀌었어요');
  assert.equal(await f.ack('b'), true);
  assert.equal(f.sent.length, 2);
  assert.match(f.sent[1].notification.body, /맡은 3명이/);
});

test('지난 날에만 맡았던 사람은 기다리지 않아요. 모두 지났거나, 답 받는 중이거나, 지운 확인은 알리지 않아요', async () => {
  const f = ackSetup();
  f.now = () => Date.parse('2027-01-03T15:30:00Z');   // 한국은 1월 4일
  assert.equal(await f.ack('b'), true);
  assert.match(f.sent[0].notification.body, /맡은 1명이/);
  const g = ackSetup();
  g.now = () => Date.parse('2027-02-01T00:00:00Z');
  await g.ack('a'); await g.ack('b');
  const h = ackSetup({}, { status: 'open' });
  await h.ack('a'); await h.ack('b');
  const k = ackSetup();
  k.docs.set('polls/p1/acks/a', { duty: dutySig(k.docs.get('polls/p1').assignments, 'a') });
  k.docs.set('polls/p1/acks/b', { duty: dutySig(k.docs.get('polls/p1').assignments, 'b') });
  assert.equal(await handleAckWrite(k, 'p1', null), false);
  assert.equal(await handleAckWrite(k, 'nope', { duty: 'x' }), false);
  assert.equal(g.sent.length + h.sent.length + k.sent.length, 0);
});

test('배정 확인 알림도 보내지 못하면 다음에 다시 시도하고, 모두 답함 기록은 그대로 둬요', async () => {
  const f = ackSetup({ throwSend: true });
  f.docs.set('notifyState/p1', { done: true, sig: 'a,b,c' });
  await f.ack('a');
  await assert.rejects(f.ack('b'));
  const st = f.docs.get('notifyState/p1');
  assert.deepEqual([st.done, st.sig, st.ackSig], [true, 'a,b,c', '']);
});

test('배정 표시 계산은 팀장 앱, 팀원 화면, 서버가 똑같아요', () => {
  const fs = require('node:fs'), path = require('node:path');
  const of = file => /\nfunction dutySig\(assign, id\) \{[\s\S]*?\n\}/.exec(fs.readFileSync(path.join(__dirname, file), 'utf8'))[0];
  assert.equal(of('../notify.js'), of('../../index.html'));
  assert.equal(of('../notify.js'), of('../../r/index.html'));
});
