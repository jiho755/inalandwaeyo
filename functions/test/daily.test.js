'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { kstDate, addDays, monthDates, slotsOn, deadlineBody, gatherBody, runDaily } = require('../daily');

// 메모리에서 도는 가짜 admin (notify.test.js 것에 collectionGroup 을 더했어요)
function fake({ fail = {} } = {}) {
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
    collectionGroup: name => ({ async get() { return { docs: [...docs.keys()].filter(p => { const s = p.split('/'); return s.length % 2 === 0 && s[s.length - 2] === name; }).map(snap) }; } }),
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
      sent.push(m);
      return { responses: m.tokens.map(t => (fail[t] ? { success: false, error: { code: fail[t] } } : { success: true })) };
    }
  };
  return { db, messaging, sent, docs, FieldValue: { serverTimestamp: () => 'NOW' } };
}

// 2027-01-09(토) 19:00 KST. 내일은 1월 10일(일)이에요
const NOW = Date.parse('2027-01-09T19:00:00+09:00');
const team = (over = {}) => ({
  id: 't1', team: '미디어팀', weekdays: [0],
  roles: [{ id: 'r1', name: '카메라', need: 2 }, { id: 'r2', name: '자막', need: 1 }, { id: 'r3', name: '음향', need: 3 }],
  members: [{ id: 'a', name: '김서연' }, { id: 'b', name: '이도윤' }, { id: 'c', name: '박지우' }],
  plan: { '2027-01-10': { r1: [{ m: 'a' }, { m: 'b' }], r3: [{ m: 'c' }] } },
  ...over
});
const dlTeam = (over = {}) => team({ weekdays: [], deadline: { '2027-01': '2027-01-10' }, polls: { '2027-01': { id: 'p1', status: 'open' } }, ...over });
const MEMBERS = { a: '김서연', b: '이도윤', c: '박지우' };
function setup(teams, { root = {}, poll = {}, fail } = {}) {
  const f = fake({ fail });
  f.leader = (uid, ts, extra = {}) => {
    f.docs.set('leaders/' + uid, { json: JSON.stringify({ v: 2, teams: ts, ...extra }) });
    f.docs.set(`pushTokens/${uid}/tokens/d1`, { token: uid + '-tok' });
  };
  f.leader('u1', teams, root);
  f.docs.set('polls/p1', { owner: 'u1', status: 'open', members: MEMBERS, ...poll });
  f.run = (now = NOW) => runDaily(f, now);
  f.bodies = () => f.sent.map(m => m.notification.body);
  return f;
}

test('한국 날짜와 날짜 더하기', () => {
  assert.equal(kstDate(Date.parse('2026-12-31T19:00:00+09:00')), '2026-12-31');
  assert.equal(kstDate(Date.parse('2026-12-31T23:59:59+09:00')), '2026-12-31');
  assert.equal(kstDate(Date.parse('2026-12-31T15:00:00Z')), '2027-01-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
});

test('모이는 날과 자리 계산', () => {
  assert.deepEqual(monthDates(team({ extra: { '2027-01': ['2027-01-06'] }, removed: { '2027-01': ['2027-01-03'] } }), '2027-01'),
    ['2027-01-06', '2027-01-10', '2027-01-17', '2027-01-24', '2027-01-31']);
  assert.deepEqual(monthDates(team({ wdFrom: [{ from: '2027-02', days: [6] }] }), '2027-02'), ['2027-02-06', '2027-02-13', '2027-02-20', '2027-02-27']);
  assert.deepEqual(monthDates({}, '2027-01'), []);
  assert.deepEqual(slotsOn(team(), '2027-01-10').map(x => x.slots.map(s => s.m)), [['a', 'b'], [null], ['c', null, null]]);
});

test('마감 문구: 시간이 있고 없고, 세 명까지와 더 많을 때', () => {
  const t = team();
  assert.equal(deadlineBody(t, '2027-01', '2027-01-10', ['김서연', '이도윤']), '[미디어팀] 1월 답장 마감이 내일이에요. 김서연, 이도윤님이 아직 답하지 않았어요.');
  assert.equal(deadlineBody(t, '2027-01', '2027-01-10T18:00', ['김서연']), '[미디어팀] 1월 답장 마감이 내일 오후 6시예요. 김서연님이 아직 답하지 않았어요.');
  assert.equal(deadlineBody(t, '2027-01', '2027-01-10T09:30', ['가', '나', '다']), '[미디어팀] 1월 답장 마감이 내일 오전 9시 30분이에요. 가, 나, 다님이 아직 답하지 않았어요.');
  assert.equal(deadlineBody({ team: ' ' }, '2027-12', '2027-12-01', ['김서연', '이도윤', '박지우', '라', '마', '바', '사']), '12월 답장 마감이 내일이에요. 김서연, 이도윤, 박지우 외 4명이 아직 답하지 않았어요.');
});

test('모이는 날 문구: 시간·장소·빈자리', () => {
  assert.equal(gatherBody(team({ time: { start: '09:00', end: '10:00' }, place: '본당' }), '2027-01-10'),
    '[미디어팀] 내일 오전 9시에 모여요. 장소: 본당. 빈자리가 3개 있어요.\n카메라 김서연, 이도윤 · 자막 빈자리 · 음향 박지우, 빈자리 2');
  const full = team({ team: '', place: '  ', needBy: { '2027-01-10': { r2: 0, r3: 1 } } });
  assert.equal(gatherBody(full, '2027-01-10'), '내일은 모이는 날이에요.\n카메라 김서연, 이도윤 · 음향 박지우');
  assert.equal(gatherBody(team({ roles: [] }), '2027-01-10'), '[미디어팀] 내일은 모이는 날이에요.');
  assert.equal(gatherBody(team({ members: [{ id: 'a', name: '김서연' }], gone: [{ id: 'b', name: '이도윤' }] }), '2027-01-10').split('\n')[1],
    '카메라 김서연, 이도윤 · 자막 빈자리 · 음향 빈자리 3', '지워져서 이름이 없는 자리는 빈자리');
  const long = gatherBody(team({ roles: Array.from({ length: 60 }, (_, i) => ({ id: 'x' + i, name: '아주긴역할이름' + i, need: 1 })) }), '2027-01-10');
  assert.equal(long.length, 500);
  assert.ok(long.endsWith('…'));
});

test('마감 전날 알림의 모양', async () => {
  const f = setup([dlTeam()]);
  assert.equal(await f.run(), 1);
  assert.deepEqual(f.sent[0], {
    tokens: ['u1-tok'],
    notification: { title: '이날안돼요', body: '[미디어팀] 1월 답장 마감이 내일이에요. 김서연, 이도윤, 박지우님이 아직 답하지 않았어요.' },
    android: { priority: 'high', notification: { channelId: 'answers', tag: 'p1_dl' } },
    data: { tab: 'off', pollId: 'p1', month: '2027-01', act: 'nudge' }
  });
  assert.deepEqual(f.docs.get('notifyState/daily'), { slot: '2027-01-09T19', at: 'NOW' });
});

test('모이는 날 전날 알림의 모양', async () => {
  const f = setup([team()]);
  assert.equal(await f.run(), 1);
  assert.deepEqual(f.sent[0], {
    tokens: ['u1-tok'],
    notification: { title: '이날안돼요', body: '[미디어팀] 내일은 모이는 날이에요. 빈자리가 3개 있어요.\n카메라 김서연, 이도윤 · 자막 빈자리 · 음향 박지우, 빈자리 2' },
    android: { priority: 'high', notification: { channelId: 'answers', tag: 't1_eve' } },
    data: { tab: 'plan', month: '2027-01', team: 't1', act: 'day-2027-01-10' }
  });
  const g = setup([team({ polls: { '2027-01': { id: 'p1', status: 'confirmed' } } })]);
  await g.run();
  assert.equal(g.sent[0].data.pollId, 'p1');
});

test('해와 달이 바뀔 때는 다음 달 자료를 써요', async () => {
  const f = setup([team({ weekdays: [], extra: { '2027-01': ['2027-01-01'] }, plan: { '2027-01-01': { r2: [{ m: 'a' }] } } })]);
  assert.equal(await f.run(Date.parse('2026-12-31T19:00:00+09:00')), 1);
  assert.equal(f.sent[0].data.month, '2027-01');
  assert.equal(f.sent[0].data.act, 'day-2027-01-01');
});

test('답한 사람(답 문서, 합쳐진 id, 새 사람, 직접 표시, 못 하는 날)은 빼요', async () => {
  const members = { a: '가', b: '나', c: '다', d: '라', new_x: '새' };
  const f = setup([dlTeam({ alias: { old: 'a' }, answered: { '2027-01': ['b'] }, off: { c: ['2027-01-17'], d: ['2027-02-07'] } })], { poll: { members } });
  f.docs.set('polls/p1/responses/old', {});
  f.docs.set('polls/p1/responses/new_x', {});
  await f.run();
  assert.deepEqual(f.bodies(), ['[미디어팀] 1월 답장 마감이 내일이에요. 라님이 아직 답하지 않았어요.']);
});

test('보낼 것이 없는 마감', async () => {
  const cases = [
    [dlTeam({ answered: { '2027-01': ['a', 'b', 'c'] } })],
    [dlTeam(), { poll: { members: {} } }],
    [dlTeam(), { poll: { status: 'confirmed' } }],
    [dlTeam(), { poll: { owner: 'u9' } }],
    [dlTeam({ polls: { '2027-01': { id: 'gone', status: 'open' } } })],
    [dlTeam({ polls: { '2027-01': { id: 'p1', status: 'confirmed' } } })],
    [dlTeam({ polls: {} })],
    [dlTeam({ deadline: { '2027-01': '2027-01-09' } })],
    [dlTeam({ deadline: { '2027-01': '2027-01-11T00:00' } })],
    [dlTeam(), { root: { notify: { dl: false } } }],
    [dlTeam({ sample: true })]
  ];
  for (const [t, o] of cases) {
    const f = setup([t], o);
    assert.equal(await f.run(), 0, JSON.stringify([t, o]));
    assert.equal(f.sent.length, 0);
  }
});

test('보낼 것이 없는 모이는 날, 그리고 알림 끄기', async () => {
  const cases = [
    [team({ plan: {} })],
    [team({ plan: { '2027-01-10': { r1: [{ m: 'zz' }] } } })],
    [team({ removed: { '2027-01': ['2027-01-10'] } })],
    [team({ sample: true })],
    [team(), { root: { notify: { eve: false } } }],
    [{}],
    [null]
  ];
  for (const [t, o] of cases) {
    const f = setup([t], o);
    assert.equal(await f.run(), 0, JSON.stringify([t, o]));
  }
  // 같은 달 다른 날에만 배정이 있어도 알려요
  assert.equal(await setup([team({ plan: { '2027-01-17': { r1: [{ m: 'a' }] } } })]).run(), 1);
  // 한쪽만 꺼요
  const both = dlTeam({ weekdays: [0] });
  const f = setup([both], { root: { notify: { dl: false } } });
  assert.equal(await f.run(), 1);
  assert.equal(f.sent[0].android.notification.tag, 't1_eve');
  assert.equal(await setup([both]).run(), 2);
});

test('여러 기기에 가고, 못 쓰게 된 토큰은 지워요', async () => {
  const f = setup([team()], { fail: { gone: 'messaging/registration-token-not-registered' } });
  f.docs.set('pushTokens/u1/tokens/d2', { token: 'gone' });
  assert.equal(await f.run(), 1);
  assert.deepEqual(f.sent[0].tokens, ['u1-tok', 'gone']);
  assert.equal(f.docs.has('pushTokens/u1/tokens/d2'), false);
  assert.equal(f.docs.has('pushTokens/u1/tokens/d1'), true);
});

test('한 계정의 자료가 깨져도 다른 팀장에게는 보내고, 로그에 이름이 없어요', async t => {
  const logs = [];
  t.mock.method(console, 'error', (...a) => logs.push(a.join(' ')));
  const f = setup([team()]);
  f.docs.set('leaders/u1', { json: '{"teams": 김서연' });
  for (let i = 2; i <= 25; i++) f.leader('u' + i, [team()]);
  f.docs.set('pushTokens/nobody/tokens/d1', { token: 'x' });
  assert.equal(await f.run(), 24);
  assert.deepEqual(logs, ['daily notice failed bad-json']);
});

test('같은 시간의 두 번째 실행은 보내지 않고, 다음 날은 다시 보내요', async () => {
  const f = setup([team({ weekdays: [0, 1] })]);
  assert.equal(await f.run(), 1);
  assert.equal(await f.run(NOW + 20e3), 0);
  assert.equal(await f.run(NOW + 3600e3), 0);
  assert.equal(f.sent.length, 1);
  assert.equal(await f.run(NOW + 24 * 3600e3), 1);
  assert.equal(f.sent[1].data.act, 'day-2027-01-11');
});

const at = hhmm => Date.parse(`2027-01-09T${hhmm}+09:00`);
test('고른 시간에만 보내요', async () => {
  const both = team({ deadline: { '2027-01': '2027-01-10' }, polls: { '2027-01': { id: 'p1', status: 'open' } } });
  const f = setup([both], { root: { notify: { dl: 9, eve: 22 } } });
  const got = {};
  for (let h = 6; h <= 23; h++) { const n = await f.run(at(String(h).padStart(2, '0') + ':00:00')); if (n) got[h] = f.sent[f.sent.length - 1].data.act; }
  assert.deepEqual(got, { 9: 'nudge', 22: 'day-2027-01-10' });
  // 하나는 끄고 하나는 기본 시간
  const g = setup([both], { root: { notify: { dl: false } } });
  assert.equal(await g.run(at('09:00:00')), 0);
  assert.equal(await g.run(at('19:00:00')), 1);
  assert.equal(g.sent[0].data.act, 'day-2027-01-10');
});
test('몇 초 일찍 불려도 그 시간으로 보고, 이상한 값은 기본 시간이에요', async () => {
  assert.equal(await setup([team()]).run(at('18:59:57')), 1);
  assert.equal(await setup([team()]).run(at('19:40:00')), 1);
  assert.equal(await setup([team()]).run(at('18:00:00')), 0);
  for (const eve of [true, '9', 5, 24, 9.5, null, {}]) {
    assert.equal(await setup([team()], { root: { notify: { eve } } }).run(), 1, String(eve));
    assert.equal(await setup([team()], { root: { notify: { eve } } }).run(at('09:00:00')), 0, String(eve));
  }
  assert.equal(await setup([team()], { root: { notify: { eve: 6 } } }).run(at('06:00:00')), 1);
  assert.equal(await setup([team()], { root: { notify: { eve: 23 } } }).run(at('23:00:05')), 1);
});

test('며칠 전에 알릴지 고를 수 있어요', async () => {
  const both = team({ deadline: { '2027-01': '2027-01-10' }, polls: { '2027-01': { id: 'p1', status: 'open' } } });
  const f = setup([both], { root: { notify: { dl: { d: 3, h: 9 }, eve: { d: 7, h: 20 } } } });
  const got = [];
  for (let day = 1; day <= 10; day++) for (let h = 6; h <= 23; h++) {
    const n = await f.run(Date.parse(`2027-01-${String(day).padStart(2, '0')}T${String(h).padStart(2, '0')}:00:00+09:00`));
    if (n) got.push(day + '일 ' + h + '시 ' + f.sent[f.sent.length - 1].data.act);
  }
  // 1월 10일 마감은 7일에, 일요일(3·10·17일) 모임은 7일 전 일요일에
  assert.deepEqual(got, ['3일 20시 day-2027-01-10', '7일 9시 nudge', '10일 20시 day-2027-01-17']);
  assert.equal(f.bodies()[1], '[미디어팀] 1월 답장 마감이 3일 뒤(1월 10일)예요. 김서연, 이도윤, 박지우님이 아직 답하지 않았어요.');
  assert.match(f.bodies()[0], /^\[미디어팀\] 7일 뒤\(1월 10일\)는 모이는 날이에요\. 빈자리가 3개 있어요\.\n/);
});
test('며칠 뒤 문구: 시간이 있을 때, 달이 바뀔 때, 이상한 값', async () => {
  const t = team({ time: { start: '09:00', end: '10:00' }, place: '본당' });
  assert.match(gatherBody(t, '2027-01-10', 2), /^\[미디어팀\] 2일 뒤\(1월 10일\) 오전 9시에 모여요\. 장소: 본당\./);
  assert.equal(deadlineBody(t, '2027-01', '2026-12-28T18:00', ['김서연'], 5), '[미디어팀] 1월 답장 마감이 5일 뒤(12월 28일) 오후 6시예요. 김서연님이 아직 답하지 않았어요.');
  const f = setup([team({ plan: { '2027-01-03': { r1: [{ m: 'a' }] } } })], { root: { notify: { eve: { d: 4, h: 19 } } } });
  assert.equal(await f.run(Date.parse('2026-12-30T19:00:00+09:00')), 1);
  assert.equal(f.sent[0].data.act, 'day-2027-01-03');
  for (const eve of [{ d: 0, h: 19 }, { d: 8, h: 9 }, { d: 2 }, { h: 9 }, { d: 2, h: 5 }, { d: '2', h: 9 }, [2, 9]]) assert.equal(await setup([team()], { root: { notify: { eve } } }).run(), 1, JSON.stringify(eve));
});

test('무료로 쓸 팀을 골랐으면 나머지 팀은 알리지 않아요. 없는 팀을 가리키면 모두 알려요', async () => {
  const two = () => [team(), team({ id: 't2', team: '찬양팀' })];
  const all = setup(two()); await all.run();
  const one = setup(two(), { root: { free: 't2' } }); await one.run();
  const gone = setup(two(), { root: { free: 'zz' } }); await gone.run();
  assert.equal(all.sent.length, 2);
  assert.equal(one.sent.length, 1);
  assert.match(one.sent[0].notification.body, /찬양팀/);
  assert.equal(gone.sent.length, 2);
});
