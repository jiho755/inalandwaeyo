// firestore.rules 시험. 에뮬레이터 안에서 돌려요 (저장소 루트에서):
//   npx -y firebase-tools@14 emulators:exec --only firestore --project demo-inalandwaeyo "cd rules-test && npm test"
// 쓰는 모양은 index.html(팀장)과 r/index.html(팀원)이 실제로 쓰는 것과 같게 맞춰요.
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  Timestamp, collection, deleteDoc, doc, getDoc, getDocs, query, runTransaction,
  serverTimestamp, setDoc, setLogLevel, updateDoc, where, writeBatch,
} from 'firebase/firestore';

setLogLevel('silent');   // 거절되는 쓰기마다 나오는 경고를 숨겨요

const OWNER = 'leaderUid';
const PID = 'Abcdefghij1234567890';
const Y = new Date().getUTCFullYear() + 1;   // 늘 앞날이에요. 월·일 앞의 0도 함께 확인해요
const MONTH = `${Y}-01`, D1 = `${Y}-01-05`, D2 = `${Y}-01-12`;
const CAM = '카메라', SND = '음향/조명';
const KEY1 = 'K'.repeat(28), KEY2 = 'N'.repeat(28);

// r/index.html 의 swapId(), expiryMs() (시작 시간 10:00, 한국 시간)
const swapId = (date, mid, role) => date.split('-').join('') + '_' + mid + '_' + role.split('/').join('-');
const dayUtc = date => { const [y, m, d] = date.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const expiryMs = date => dayUtc(date) + (10 - 9) * 3600e3;
const SID = swapId(D1, 'm1', CAM);

let env, owner, other, anon;

before(async () => {
  const firestore = { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') };
  // emulators:exec 는 FIRESTORE_EMULATOR_HOST 를 넣어 줘요. 없으면 기본 주소로 붙어 보고, 못 붙으면 바로 실패해요
  if (!process.env.FIRESTORE_EMULATOR_HOST) Object.assign(firestore, { host: '127.0.0.1', port: 8080 });
  try {
    env = await initializeTestEnvironment({ projectId: 'demo-inalandwaeyo', firestore });
  } catch (e) {
    const at = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
    throw new Error(`Firestore 에뮬레이터(${at})에 연결하지 못했어요: ${e.message}${e.cause ? ` (${e.cause.code || e.cause.message})` : ''}`, { cause: e });
  }
  const google = { firebase: { sign_in_provider: 'google.com' } };
  owner = env.authenticatedContext(OWNER, google).firestore();
  other = env.authenticatedContext('otherUid', google).firestore();
  anon = env.unauthenticatedContext().firestore();
});
after(async () => { if (env) await env.cleanup(); });
beforeEach(async () => {
  assert.ok(env, 'Firestore 에뮬레이터에 연결하지 못했어요');
  await env.clearFirestore();
  await seedPoll();
});

/* ---------- 자료 모양 ---------- */
// index.html 의 pollData()
const pollDoc = (over = {}) => ({
  owner: OWNER, team: '미디어팀', month: MONTH, dates: [D1, D2], deadline: null, closesAt: null,
  members: { m1: '민수', m2: '지영', m3: '현우', m4: '서연' }, status: 'confirmed',
  assignments: { [D1]: [{ role: CAM, memberId: 'm1', name: '민수' }, { role: SND, memberId: 'm2', name: '지영' }] },
  time: { start: '10:00', end: '12:00' }, place: '본당', updatedAt: serverTimestamp(),
  pool: { [D1]: { [CAM]: ['m3', 'm4'], [SND]: ['m3'] } }, wait: ['m4'],
  ...over,
});
// r/index.html 의 swapCreate()
const request = (over = {}) => ({
  date: D1, role: CAM, from: 'm1', fromName: '민수', status: 'open',
  createdAt: serverTimestamp(), expiresAt: Timestamp.fromMillis(expiryMs(D1)), ...over,
});
const acceptance = (over = {}) => ({ status: 'pending', to: 'm3', toName: '현우', acceptedAt: serverTimestamp(), ...over });

const pollRef = (db, pid = PID) => doc(db, 'polls', pid);
const swapRef = (db, sid = SID) => doc(db, 'polls', PID, 'swaps', sid);
const keyRef = (db, sid = SID) => doc(db, 'polls', PID, 'swapKeys', sid);
const respRef = (db, rid) => doc(db, 'polls', PID, 'responses', rid);
const noteRef = (db, sid = SID) => doc(db, 'polls', PID, 'swapNotes', sid);
const note = (over = {}) => ({ reason: '가족 행사', at: serverTimestamp(), ...over });

// reason 을 주면 r/index.html 처럼 사유 문서도 같은 묶음에 써요
function create(db, { sid = SID, req = {}, key = KEY1, reason } = {}) {
  const b = writeBatch(db);
  b.set(swapRef(db, sid), request(req));
  b.set(keyRef(db, sid), { key, at: serverTimestamp() });
  if (reason !== undefined) b.set(noteRef(db, sid), note({ reason }));
  return b.commit();
}
const accept = (db, over, sid = SID) => updateDoc(swapRef(db, sid), acceptance(over));
function cancel(db, key = KEY1) {
  const b = writeBatch(db);
  b.update(swapRef(db), { status: 'cancelled', decidedAt: serverTimestamp() });
  b.set(keyRef(db), { key, at: serverTimestamp() });
  return b.commit();
}
// index.html 의 swapDecide(): 읽은 문서를 통째로 다시 써요
function decide(db, status, extra = {}) {
  return runTransaction(db, async tx => {
    const d = (await tx.get(swapRef(db))).data();
    const next = { ...d, status, decidedAt: serverTimestamp(), ...extra };
    if (status === 'open') { delete next.to; delete next.toName; delete next.acceptedAt; }
    tx.set(swapRef(db), next);
  });
}
// index.html 의 swapApprove(): 링크 갱신과 요청 완료를 한 번에
function approve(db) {
  return runTransaction(db, async tx => {
    const d = (await tx.get(swapRef(db))).data();
    await tx.get(pollRef(db));
    tx.set(pollRef(db), pollDoc({
      assignments: { [D1]: [{ role: CAM, memberId: 'm3', name: '현우' }, { role: SND, memberId: 'm2', name: '지영' }] },
      pool: { [D1]: { [CAM]: ['m4'], [SND]: [] } },
    }));
    tx.set(swapRef(db), { ...d, status: 'done', decidedAt: serverTimestamp() });
  });
}

/* ---------- 미리 넣기 (규칙 없이) ---------- */
const seed = fn => env.withSecurityRulesDisabled(ctx => fn(ctx.firestore()));
const seedPoll = (over = {}) => seed(db => setDoc(pollRef(db), pollDoc(over)));
const seedSwap = (over = {}, sid = SID, key = KEY1) => seed(async db => {
  const past = Timestamp.fromMillis(Date.now() - 3600e3);
  await setDoc(swapRef(db, sid), { ...request(), createdAt: past, ...over });
  await setDoc(keyRef(db, sid), { key, at: past });
});
const PENDING = { status: 'pending', to: 'm3', toName: '현우', acceptedAt: Timestamp.fromMillis(Date.now() - 60e3) };
const expired = () => Timestamp.fromMillis(Date.now() - 60e3);
async function stored(ref) {
  let data;
  await seed(async db => { data = (await getDoc(doc(db, ref))).data(); });
  return data;
}
const swapData = () => stored(`polls/${PID}/swaps/${SID}`);

/* ---------- 명단에 없는 사람의 답 (이름과 역할) ---------- */
describe('responses: new_ 답의 roles', () => {
  const NEW_RID = 'new_' + 'a'.repeat(20);
  const answer = (over = {}) => ({ name: '새내기', off: [D1], at: serverTimestamp(), roles: [CAM], ...over });
  beforeEach(() => seedPoll({ status: 'open', assignments: {}, roles: [CAM, SND] }));
  test('링크의 역할 중에서 고른 새 사람의 답은 된다 (다시 고쳐도)', async () => {
    await assertSucceeds(setDoc(respRef(anon, NEW_RID), answer()));
    await assertSucceeds(setDoc(respRef(anon, NEW_RID), answer({ roles: [CAM, SND], off: [] })));
  });
  test('링크에 없는 역할은 거절', async () => {
    await assertFails(setDoc(respRef(anon, NEW_RID), answer({ roles: ['없는역할'] })));
  });
  test('명단의 팀원 답에 roles 가 있으면 거절', async () => {
    await assertFails(setDoc(respRef(anon, 'm1'), answer({ name: '민수' })));
  });
  test('roles 가 비었거나 목록이 아니면 거절', async () => {
    await assertFails(setDoc(respRef(anon, NEW_RID), answer({ roles: [] })));
    await assertFails(setDoc(respRef(anon, NEW_RID), answer({ roles: CAM })));
  });
  test('roles 가 없는 링크에는 roles 를 보낼 수 없다', async () => {
    await seedPoll({ status: 'open', assignments: {} });
    await assertFails(setDoc(respRef(anon, NEW_RID), answer()));
  });
  test('roles 가 있는 링크를 만들 수 있고, 목록이 아니거나 50개를 넘으면 거절', async () => {
    await assertSucceeds(setDoc(pollRef(owner), pollDoc({ roles: [CAM, SND], members: {}, assignments: {}, pool: {}, wait: [] })));
    await assertFails(setDoc(pollRef(owner), pollDoc({ roles: CAM })));
    await assertFails(setDoc(pollRef(owner), pollDoc({ roles: Array.from({ length: 51 }, (_, i) => 'r' + i) })));
  });
});

/* ---------- polls ---------- */
describe('polls', () => {
  const NEW = 'Zyxwvutsrq0987654321';
  test('팀장은 pool, wait 가 있는 링크를 만들고 고칠 수 있다', async () => {
    await assertSucceeds(setDoc(pollRef(owner, NEW), pollDoc()));
    await assertSucceeds(setDoc(pollRef(owner), pollDoc({ place: '교육관' })));
  });
  test('pool, wait 가 없는 답 받기 링크도 만들 수 있다 (마감 시각 포함)', async () => {
    const d = pollDoc({ status: 'open', assignments: {}, deadline: `${Y}-01-01T21:00`, closesAt: Timestamp.fromMillis(dayUtc(D1)) });
    delete d.pool; delete d.wait;
    await assertSucceeds(setDoc(pollRef(owner, NEW), d));
  });
  test('모르는 필드가 있으면 만들기·고치기 모두 거절', async () => {
    await assertFails(setDoc(pollRef(owner, NEW), pollDoc({ extra: 1 })));
    await assertFails(setDoc(pollRef(owner), pollDoc({ extra: 1 })));
  });
  test('pool, wait 의 종류가 틀리면 거절', async () => {
    await assertFails(setDoc(pollRef(owner), pollDoc({ pool: ['m3'] })));
    await assertFails(setDoc(pollRef(owner), pollDoc({ wait: 'm4' })));
  });
  test('다른 팀장과 로그인 안 한 사람은 고치거나 지울 수 없다', async () => {
    await assertFails(setDoc(pollRef(other), pollDoc()));
    await assertFails(setDoc(pollRef(other), pollDoc({ owner: 'otherUid' })));
    await assertFails(setDoc(pollRef(anon), pollDoc()));
    await assertFails(deleteDoc(pollRef(other)));
    await assertFails(deleteDoc(pollRef(anon)));
  });
  test('주소를 알면 읽고, 목록은 팀장 본인 것만', async () => {
    await assertSucceeds(getDoc(pollRef(anon)));
    await assertSucceeds(getDocs(query(collection(owner, 'polls'), where('owner', '==', OWNER))));
    await assertFails(getDocs(collection(anon, 'polls')));
    await assertFails(getDocs(query(collection(other, 'polls'), where('owner', '==', OWNER))));
  });
});

/* ---------- 요청 만들기 ---------- */
describe('swaps: 만들기', () => {
  test('맡은 자리면 로그인 없이 요청과 열쇠를 함께 만들 수 있다', async () => {
    await assertSucceeds(create(anon));
  });
  test('역할에 / 가 있으면 id 에서 - 로 바뀐 모양으로 만든다', async () => {
    await assertSucceeds(create(anon, { sid: swapId(D1, 'm2', SND), req: { role: SND, from: 'm2', fromName: '지영' } }));
  });
  test('열쇠 문서 없이는 거절', async () => {
    await assertFails(setDoc(swapRef(anon), request()));
  });
  test('열쇠 문서만 만들면 거절', async () => {
    await assertFails(setDoc(keyRef(anon), { key: KEY1, at: serverTimestamp() }));
  });
  test('열쇠 모양이 틀리면 거절', async () => {
    await assertFails(create(anon, { key: 'short' }));
  });
  test('맡지 않은 자리(역할, 팀원, 이름이 다름, 배정 없는 날)는 거절', async () => {
    await assertFails(create(anon, { sid: swapId(D1, 'm1', SND), req: { role: SND } }));
    await assertFails(create(anon, { sid: swapId(D1, 'm3', CAM), req: { from: 'm3', fromName: '현우' } }));
    await assertFails(create(anon, { req: { fromName: '다른이름' } }));
    await assertFails(create(anon, { sid: swapId(D2, 'm1', CAM), req: { date: D2, expiresAt: Timestamp.fromMillis(expiryMs(D2)) } }));
  });
  test('id 가 날짜_요청자_역할과 다르면 거절', async () => {
    await assertFails(create(anon, { sid: swapId(D2, 'm1', CAM) }));
    await assertFails(create(anon, { sid: swapId(D1, 'm2', CAM) }));
    await assertFails(create(anon, { sid: `${D1}_m1_${CAM}` }));
  });
  test("답을 받는 중('open')인 링크에서는 거절", async () => {
    await seedPoll({ status: 'open' });
    await assertFails(create(anon));
  });
  test('만료 시각이 지났으면 거절', async () => {
    await assertFails(create(anon, { req: { expiresAt: expired() } }));
  });
  test('만료 시각은 날짜의 UTC 0시 + 39시간까지', async () => {
    const max = dayUtc(D1) + 39 * 3600e3;
    await assertFails(create(anon, { req: { expiresAt: Timestamp.fromMillis(max + 1000) } }));
    await assertSucceeds(create(anon, { req: { expiresAt: Timestamp.fromMillis(max) } }));
  });
  test('요청 문서에는 사유를 넣을 수 없다', async () => {
    await assertFails(create(anon, { req: { reason: '가족 행사' } }));
  });
  test('모르는 필드나 open 이 아닌 상태는 거절', async () => {
    await assertFails(create(anon, { req: { extra: 1 } }));
    await assertFails(create(anon, { req: { to: 'm3', toName: '현우' } }));
    await assertFails(create(anon, { req: { status: 'pending' } }));
  });
  test('모집 중이거나 승인 대기인 자리에 다시 만들 수 없다', async () => {
    await assertSucceeds(create(anon));
    await assertFails(create(anon));
    await assertFails(create(anon, { key: KEY2 }));
    await seedSwap(PENDING);
    await assertFails(create(anon));
    await assertFails(create(anon, { key: KEY2 }));
  });
});

/* ---------- 수락 ---------- */
describe('swaps: 수락', () => {
  test('후보인 팀원은 모집 중인 요청을 수락할 수 있다', async () => {
    await assertSucceeds(create(anon));
    await assertSucceeds(accept(anon));
  });
  test('후보가 아닌 팀원, 요청자 본인은 거절', async () => {
    await seedSwap();
    await assertFails(accept(anon, { to: 'm2', toName: '지영' }));
    await assertFails(accept(anon, { to: 'm1', toName: '민수' }));
  });
  test('이름이 팀원 명단과 다르면 거절', async () => {
    await seedSwap();
    await assertFails(accept(anon, { toName: '서연' }));
  });
  test('한 사람이 수락하면 다음 사람은 거절', async () => {
    await seedSwap();
    await assertSucceeds(accept(anon));
    await assertFails(accept(anon, { to: 'm4', toName: '서연' }));
  });
  test('만료된 요청은 거절', async () => {
    await seedSwap({ expiresAt: expired() });
    await assertFails(accept(anon));
  });
  test('다른 필드를 함께 바꾸면 거절', async () => {
    await seedSwap();
    await assertFails(accept(anon, { reason: '바꿈' }));
    await assertFails(accept(anon, { extra: 1 }));
    await assertFails(accept(anon, { expiresAt: Timestamp.fromMillis(dayUtc(D2)) }));
  });
  test('그 사이 배정이 바뀌었으면 거절', async () => {
    await seedSwap();
    await seedPoll({ assignments: { [D1]: [{ role: CAM, memberId: 'm4', name: '서연' }] } });
    await assertFails(accept(anon));
  });
  test('후보 정보(pool)가 없으면 거절', async () => {
    await seedSwap();
    const d = pollDoc(); delete d.pool; delete d.wait;
    await seed(db => setDoc(pollRef(db), d));
    await assertFails(accept(anon));
  });
});

/* ---------- 요청한 폰의 취소 ---------- */
describe('swaps: 취소', () => {
  test('맞는 열쇠로 모집 중·승인 대기 요청을 취소할 수 있다', async () => {
    await assertSucceeds(create(anon));
    await assertSucceeds(cancel(anon));
    await seedSwap(PENDING);
    await assertSucceeds(cancel(anon));
  });
  test('틀린 열쇠는 거절', async () => {
    await seedSwap();
    await assertFails(cancel(anon, KEY2));
    assert.equal((await swapData()).status, 'open');
  });
  test('열쇠 문서를 같이 쓰지 않으면 거절', async () => {
    await seedSwap();
    await assertFails(updateDoc(swapRef(anon), { status: 'cancelled', decidedAt: serverTimestamp() }));
  });
  test('완료된 요청은 취소할 수 없다', async () => {
    await seedSwap({ ...PENDING, status: 'done' });
    await assertFails(cancel(anon));
  });
});

/* ---------- 다시 열기와 열쇠 ---------- */
describe('swaps: 다시 열기, 열쇠', () => {
  test('취소한 요청은 새 열쇠로 다시 열 수 있고, 옛 열쇠는 더 안 통한다', async () => {
    await assertSucceeds(create(anon));
    await assertSucceeds(cancel(anon));
    await assertSucceeds(create(anon, { key: KEY2 }));
    await assertFails(cancel(anon, KEY1));
    await assertSucceeds(cancel(anon, KEY2));
  });
  test('완료·만료된 요청도 자리를 맡고 있으면 다시 열 수 있다', async () => {
    await seedSwap({ ...PENDING, status: 'done', decidedAt: expired() });
    await assertSucceeds(create(anon, { key: KEY2 }));
    await seedSwap({ expiresAt: expired() });
    await assertSucceeds(create(anon, { key: KEY2 }));
  });
  test('모집 중·승인 대기 요청의 열쇠는 혼자 바꿀 수 없다', async () => {
    await seedSwap();
    await assertFails(setDoc(keyRef(anon), { key: KEY2, at: serverTimestamp() }));
    await seedSwap(PENDING);
    await assertFails(setDoc(keyRef(anon), { key: KEY2, at: serverTimestamp() }));
  });
  test('끝난 요청이라도 다시 열지 않으면 열쇠를 바꿀 수 없다', async () => {
    await seedSwap({ status: 'cancelled' });
    await assertFails(setDoc(keyRef(anon), { key: KEY2, at: serverTimestamp() }));
  });
  test('열쇠 문서는 아무도 읽을 수 없다', async () => {
    await seedSwap();
    for (const db of [anon, owner, other]) {
      await assertFails(getDoc(keyRef(db)));
      await assertFails(getDocs(collection(db, 'polls', PID, 'swapKeys')));
    }
  });
  // 확인이 필요한 곳: 팀장이 이름을 고치면 앱은 옛 요청을 '끝난 요청'(stale)으로 보고 새 열쇠로 다시 여는데,
  test('이름이 바뀌어 끝난 요청을 새 열쇠로 다시 열 수 있다', async () => {
    await seedSwap();
    await seedPoll({
      members: { m1: '김민수', m2: '지영', m3: '현우', m4: '서연' },
      assignments: { [D1]: [{ role: CAM, memberId: 'm1', name: '김민수' }] },
    });
    await assertSucceeds(create(anon, { req: { fromName: '김민수' }, key: KEY2 }));
  });
});

/* ---------- 팀장의 결정 ---------- */
describe('swaps: 팀장 결정', () => {
  test('승인: 승인 대기 → 완료 (링크 갱신과 함께)', async () => {
    await seedSwap(PENDING);
    await assertSucceeds(approve(owner));
    assert.equal((await swapData()).status, 'done');
  });
  test('거절: 승인 대기 → 모집 중, 수락한 사람 지움. 다시 수락할 수 있다', async () => {
    await seedSwap(PENDING);
    await assertSucceeds(decide(owner, 'open'));
    const d = await swapData();
    assert.equal(d.status, 'open');
    assert.ok(!('to' in d) && !('toName' in d) && !('acceptedAt' in d));
    await assertSucceeds(accept(anon, { to: 'm4', toName: '서연' }));
    await assertSucceeds(approve(owner));
  });
  test('닫기: 모집 중·승인 대기 → 취소', async () => {
    await seedSwap();
    await assertSucceeds(decide(owner, 'cancelled'));
    await seedSwap(PENDING);
    await assertSucceeds(decide(owner, 'cancelled'));
  });
  test('다른 팀장과 로그인 안 한 사람은 승인·거절·닫기를 할 수 없다', async () => {
    for (const db of [other, anon]) {
      await seedSwap(PENDING);
      await assertFails(updateDoc(swapRef(db), { status: 'done', decidedAt: serverTimestamp() }));
      await assertFails(decide(db, 'open'));
      await assertFails(updateDoc(swapRef(db), { status: 'cancelled', decidedAt: serverTimestamp() }));
      await seedSwap();
      await assertFails(updateDoc(swapRef(db), { status: 'cancelled', decidedAt: serverTimestamp() }));
    }
  });
  test('승인하면서 맡는 사람을 바꾸면 거절', async () => {
    await seedSwap(PENDING);
    await assertFails(decide(owner, 'done', { to: 'm4', toName: '서연' }));
  });
  test('수락한 사람이 없는 요청은 승인할 수 없다', async () => {
    await seedSwap();
    await assertFails(decide(owner, 'done'));
  });
});

/* ---------- 읽기와 지우기 ---------- */
describe('swapNotes: 대타 요청 사유', () => {
  test('요청을 만들 때 함께 쓸 수 있고, 60자까지', async () => {
    await assertFails(create(anon, { reason: '가'.repeat(61) }));
    await assertFails(create(anon, { reason: '' }));
    await assertSucceeds(create(anon, { reason: '가'.repeat(60) }));
  });
  test('팀장만 읽고 목록을 볼 수 있다', async () => {
    await assertSucceeds(create(anon, { reason: '가족 행사' }));
    await assertSucceeds(getDoc(noteRef(owner)));
    await assertSucceeds(getDocs(collection(owner, 'polls', PID, 'swapNotes')));
    for (const db of [anon, other]) {
      await assertFails(getDoc(noteRef(db)));
      await assertFails(getDocs(collection(db, 'polls', PID, 'swapNotes')));
    }
  });
  test('요청을 만들거나 다시 여는 묶음이 아니면 쓸 수 없다', async () => {
    await assertFails(setDoc(noteRef(anon), note()));
    await seedSwap();
    await assertFails(setDoc(noteRef(anon), note()));
    await assertFails(setDoc(noteRef(owner), note()));
    const b = writeBatch(anon);
    b.update(swapRef(anon), acceptance());
    b.set(noteRef(anon), note());
    await assertFails(b.commit());
  });
  test('취소한 요청을 다시 열 때 사유를 바꿀 수 있다', async () => {
    await seedSwap({ status: 'cancelled' });
    await seed(db => setDoc(noteRef(db), { reason: '예전 사유', at: Timestamp.fromMillis(Date.now() - 3600e3) }));
    await assertSucceeds(create(anon, { key: KEY2, reason: '새 사유' }));
    assert.equal((await stored(`polls/${PID}/swapNotes/${SID}`)).reason, '새 사유');
  });
  test('팀장 본인만 지울 수 있고, 요청·열쇠와 함께 지울 수 있다', async () => {
    await assertSucceeds(create(anon, { reason: '가족 행사' }));
    await assertFails(deleteDoc(noteRef(anon)));
    await assertFails(deleteDoc(noteRef(other)));
    const b = writeBatch(owner);
    b.delete(swapRef(owner)); b.delete(keyRef(owner)); b.delete(noteRef(owner));
    await assertSucceeds(b.commit());
  });
  test('사유가 남아 있는 예전 요청도 수락·승인·닫기가 된다', async () => {
    await seedSwap({ reason: '예전 사유' });
    await assertSucceeds(accept(anon));
    await assertSucceeds(decide(owner, 'open'));
    await assertSucceeds(accept(anon));
    await assertSucceeds(approve(owner));
    await seedSwap({ reason: '예전 사유' });
    await assertSucceeds(cancel(anon));
  });
});

describe('swaps: 읽기, 지우기', () => {
  test('요청은 누구나 읽고 목록도 볼 수 있다. 사유와 열쇠는 아니다', async () => {
    await seedSwap();
    await assertSucceeds(getDoc(swapRef(anon)));
    await assertSucceeds(getDoc(swapRef(anon, swapId(D2, 'm1', CAM))));   // 없는 요청도 읽기는 돼요
    await assertSucceeds(getDocs(collection(owner, 'polls', PID, 'swaps')));
    // 링크를 가진 사람은 목록도 읽어요 (결과 화면의 '대타 구해요'). 사유와 열쇠는 여전히 막혀요
    await assertSucceeds(getDocs(collection(anon, 'polls', PID, 'swaps')));
    await assertSucceeds(getDocs(collection(other, 'polls', PID, 'swaps')));
    await assertFails(getDocs(collection(anon, 'polls', PID, 'swapNotes')));
    await assertFails(getDocs(collection(other, 'polls', PID, 'swapNotes')));
    await assertFails(getDocs(collection(anon, 'polls', PID, 'swapKeys')));
  });
  test('팀장 본인만 지울 수 있다', async () => {
    await seedSwap();
    await assertFails(deleteDoc(swapRef(anon)));
    await assertFails(deleteDoc(swapRef(other)));
    await assertFails(deleteDoc(keyRef(anon)));
    await assertFails(deleteDoc(keyRef(other)));
    await assertSucceeds(deleteDoc(swapRef(owner)));
    await assertSucceeds(deleteDoc(keyRef(owner)));
  });
  test('링크 지우기: 요청·열쇠 5쌍을 한 묶음으로 지운 뒤 링크를 지운다', async () => {
    const sids = [1, 2, 3, 4, 5].map(n => swapId(D1, `x${n}`, CAM));
    for (const sid of sids) await seedSwap({}, sid);
    const b = writeBatch(owner);
    sids.forEach(sid => { b.delete(swapRef(owner, sid)); b.delete(keyRef(owner, sid)); });
    await assertSucceeds(b.commit());
    await assertSucceeds(deleteDoc(pollRef(owner)));
  });
});

/* ---------- 팀원 답 ---------- */
describe('responses', () => {
  const answer = (over = {}) => ({ name: '민수', off: [D2], at: serverTimestamp(), ...over });
  const open = () => seedPoll({ status: 'open', assignments: {} });
  test('답을 받는 중이면 로그인 없이 쓰고 고칠 수 있다', async () => {
    await open();
    await assertSucceeds(setDoc(respRef(anon, 'm1'), answer()));
    await assertSucceeds(setDoc(respRef(anon, 'm1'), answer({ off: [] })));
    await assertSucceeds(setDoc(respRef(anon, `new_${'a'.repeat(20)}`), answer({ name: '새사람' })));
  });
  test('이름이 명단과 다르거나 없는 날짜면 거절', async () => {
    await open();
    await assertFails(setDoc(respRef(anon, 'm1'), answer({ name: '지영' })));
    await assertFails(setDoc(respRef(anon, 'm1'), answer({ off: [`${Y}-02-01`] })));
  });
  test('배정이 확정됐거나 마감이 지났으면 거절', async () => {
    await assertFails(setDoc(respRef(anon, 'm1'), answer()));
    await seedPoll({ status: 'open', assignments: {}, closesAt: expired() });
    await assertFails(setDoc(respRef(anon, 'm1'), answer()));
  });
  test('읽기와 지우기는 팀장 본인만', async () => {
    await open();
    await assertSucceeds(setDoc(respRef(anon, 'm1'), answer()));
    await assertFails(getDoc(respRef(anon, 'm1')));
    await assertFails(getDocs(collection(anon, 'polls', PID, 'responses')));
    await assertFails(getDocs(collection(other, 'polls', PID, 'responses')));
    await assertSucceeds(getDocs(collection(owner, 'polls', PID, 'responses')));
    await assertFails(deleteDoc(respRef(anon, 'm1')));
    await assertSucceeds(deleteDoc(respRef(owner, 'm1')));
  });
});

/* ---------- leaders, pushTokens ---------- */
describe('polls: 날짜별 메모', () => {
  test('배정 결과와 함께 올릴 수 있고, 목록 모양이 아니거나 31개를 넘으면 거절', async () => {
    await assertSucceeds(setDoc(pollRef(owner), pollDoc({ memos: { [D1]: '특송 있음, 30분 일찍' } })));
    await assertFails(setDoc(pollRef(owner), pollDoc({ memos: '메모' })));
    await assertFails(setDoc(pollRef(owner), pollDoc({ memos: Object.fromEntries(Array.from({ length: 32 }, (_, i) => ['d' + i, 'x'])) })));
    await assertFails(setDoc(pollRef(anon), pollDoc({ memos: { [D1]: '남이 적은 메모' } })));
  });
});

describe('acks: 배정 확인했어요', () => {
  const ackRef = (db, mid) => doc(db, 'polls', PID, 'acks', mid);
  const ack = (over = {}) => ({ duty: '1a2b3c', at: serverTimestamp(), ...over });
  test('공유한 뒤에는 로그인 없이 쓰고, 배정이 바뀌면 다시 쓸 수 있다', async () => {
    await assertSucceeds(setDoc(ackRef(anon, 'm1'), ack()));
    await assertSucceeds(setDoc(ackRef(anon, 'm1'), ack({ duty: 'zz9' })));
  });
  test('명단에 없는 사람, 답을 받는 중인 링크, 없는 링크는 거절', async () => {
    await assertFails(setDoc(ackRef(anon, 'm9'), ack()));
    await assertFails(setDoc(doc(anon, 'polls', 'Zz' + PID, 'acks', 'm1'), ack()));
    await env.withSecurityRulesDisabled(c => setDoc(pollRef(c.firestore()), pollDoc({ status: 'open' })));
    await assertFails(setDoc(ackRef(anon, 'm1'), ack()));
  });
  test('모양이 틀리면 거절', async () => {
    await assertFails(setDoc(ackRef(anon, 'm1'), ack({ name: '민수' })));
    await assertFails(setDoc(ackRef(anon, 'm1'), { duty: '1a2b3c' }));
    await assertFails(setDoc(ackRef(anon, 'm1'), ack({ duty: '' })));
    await assertFails(setDoc(ackRef(anon, 'm1'), ack({ duty: 'a'.repeat(17) })));
    await assertFails(setDoc(ackRef(anon, 'm1'), ack({ duty: '카메라' })));
    await assertFails(setDoc(ackRef(anon, 'm1'), ack({ at: Timestamp.fromMillis(Date.now() - 60000) })));
  });
  test('읽기와 지우기는 팀장 본인만', async () => {
    await assertSucceeds(setDoc(ackRef(anon, 'm1'), ack()));
    const list = db => getDocs(collection(db, 'polls', PID, 'acks'));
    for (const db of [anon, other]) { await assertFails(getDoc(ackRef(db, 'm1'))); await assertFails(list(db)); await assertFails(deleteDoc(ackRef(db, 'm1'))); }
    assert.equal((await assertSucceeds(list(owner))).size, 1);
    await assertSucceeds(deleteDoc(ackRef(owner, 'm1')));
  });
});

describe('leaders', () => {
  const data = () => ({ json: '{}', rev: 1, updatedAt: serverTimestamp() });
  test('본인만 쓰고 읽고 지운다', async () => {
    const ref = db => doc(db, 'leaders', OWNER);
    await assertSucceeds(setDoc(ref(owner), data()));
    await assertSucceeds(getDoc(ref(owner)));
    for (const db of [other, anon]) {
      await assertFails(getDoc(ref(db)));
      await assertFails(setDoc(ref(db), data()));
      await assertFails(deleteDoc(ref(db)));
    }
    await assertFails(setDoc(ref(owner), { ...data(), extra: 1 }));
    await assertSucceeds(deleteDoc(ref(owner)));
  });
});

describe('pushTokens', () => {
  const data = () => ({ token: 't'.repeat(100), platform: 'android', updatedAt: serverTimestamp() });
  test('본인만 쓰고 지우며, 아무도 읽지 못한다', async () => {
    const ref = db => doc(db, 'pushTokens', OWNER, 'tokens', 'd'.repeat(32));
    await assertSucceeds(setDoc(ref(owner), data()));
    await assertFails(getDoc(ref(owner)));
    await assertFails(setDoc(ref(other), data()));
    await assertFails(setDoc(ref(anon), data()));
    await assertFails(deleteDoc(ref(other)));
    await assertSucceeds(deleteDoc(ref(owner)));
  });
});

/* ---------- 대타 요청 끄기 (swap) ---------- */
describe('polls: swap', () => {
  const off = () => seedPoll({ swap: false });
  test('팀장은 swap 이 있는 링크를 만들고 고칠 수 있고, bool 이 아니면 거절', async () => {
    await assertSucceeds(setDoc(pollRef(owner), pollDoc({ swap: false })));
    await assertSucceeds(setDoc(pollRef(owner), pollDoc({ swap: true })));
    await assertSucceeds(setDoc(pollRef(owner), pollDoc()));
    await assertFails(setDoc(pollRef(owner), pollDoc({ swap: 'no' })));
    await assertFails(setDoc(pollRef(owner), pollDoc({ swap: null })));
  });
  test('swap 이 없거나 true 면 요청할 수 있다', async () => {
    await assertSucceeds(create(anon));
    await seedPoll({ swap: true });
    await assertSucceeds(create(anon, { sid: swapId(D1, 'm2', SND), req: { role: SND, from: 'm2', fromName: '지영' } }));
  });
  test('swap 이 false 면 새 요청은 거절', async () => {
    await off();
    await assertFails(create(anon));
    await assertFails(create(anon, { reason: '가족 행사' }));
  });
  test('swap 이 false 면 끝난 요청을 다시 열 수 없다', async () => {
    await off();
    for (const over of [{ status: 'cancelled' }, { ...PENDING, status: 'done' }, { expiresAt: expired() }]) {
      await seedSwap(over);
      await assertFails(create(anon, { key: KEY2 }));
    }
  });
  test('swap 이 false 여도 이미 있는 요청은 수락·승인·거절·닫기·취소가 된다', async () => {
    await off();
    await seedSwap();
    await assertSucceeds(accept(anon));
    await assertSucceeds(decide(owner, 'open'));
    await assertSucceeds(decide(owner, 'cancelled'));
    await seedSwap();
    await assertSucceeds(cancel(anon));
    await seedSwap(PENDING);
    await assertSucceeds(updateDoc(swapRef(owner), { status: 'done', decidedAt: serverTimestamp() }));
  });
});

/* ---------- 구독 ---------- */
describe('subs, subClaims, subTokens', () => {
  const password = () => env.authenticatedContext(OWNER, { firebase: { sign_in_provider: 'password' } }).firestore();
  const sub = () => ({ plan: 'monthly', state: 'active', until: Timestamp.fromMillis(dayUtc(D1)), renews: true, trial: false, checkedAt: serverTimestamp(), claimAt: null, error: null });
  const claim = (over = {}) => ({ token: 't'.repeat(100), at: serverTimestamp(), ...over });
  const subRef = db => doc(db, 'subs', OWNER);
  const claimRef = db => doc(db, 'subClaims', OWNER);

  test('subs 는 팀장 본인만 읽는다', async () => {
    await assertSucceeds(getDoc(subRef(owner)));   // 아직 없어도 읽기는 돼요
    await seed(db => setDoc(subRef(db), sub()));
    await assertSucceeds(getDoc(subRef(owner)));
    for (const db of [other, anon, password()]) await assertFails(getDoc(subRef(db)));
    await assertFails(getDocs(collection(owner, 'subs')));
  });
  test('subs 는 아무도 쓰거나 지우지 못한다', async () => {
    await assertFails(setDoc(subRef(owner), sub()));
    await seed(db => setDoc(subRef(db), sub()));
    await assertFails(updateDoc(subRef(owner), { until: Timestamp.fromMillis(dayUtc(D2)) }));
    await assertFails(deleteDoc(subRef(owner)));
  });
  test('subClaims 는 팀장 본인이 만들고 다시 쓸 수 있다 (토큰 20~2000자)', async () => {
    await assertSucceeds(setDoc(claimRef(owner), claim({ token: 't'.repeat(20) })));
    await assertSucceeds(setDoc(claimRef(owner), claim({ token: 't'.repeat(2000) })));
  });
  test('이미 적은 subClaims 는 시각만 새로 적을 수 있다 (구독 다시 확인)', async () => {
    await assertFails(updateDoc(claimRef(owner), { at: serverTimestamp() }));   // 산 적이 없으면 안 돼요
    await assertSucceeds(setDoc(claimRef(owner), claim()));
    await assertSucceeds(updateDoc(claimRef(owner), { at: serverTimestamp() }));
    for (const db of [other, anon]) await assertFails(updateDoc(claimRef(db), { at: serverTimestamp() }));
  });
  test('subClaims 의 모양이 틀리면 거절', async () => {
    for (const bad of [claim({ token: 't'.repeat(19) }), claim({ token: 't'.repeat(2001) }), claim({ token: 123 }),
      claim({ at: Timestamp.fromMillis(Date.now() - 60000) }), claim({ extra: 1 }), { token: 't'.repeat(100) }, { at: serverTimestamp() }]) {
      await assertFails(setDoc(claimRef(owner), bad));
    }
  });
  test('subClaims 는 남이 쓸 수 없고, 아무도 읽거나 지우지 못한다', async () => {
    for (const db of [other, anon, password()]) await assertFails(setDoc(claimRef(db), claim()));
    await assertSucceeds(setDoc(claimRef(owner), claim()));
    for (const db of [owner, other, anon]) {
      await assertFails(getDoc(claimRef(db)));
      await assertFails(deleteDoc(claimRef(db)));
    }
    await assertFails(getDocs(collection(owner, 'subClaims')));
  });
  test('subTokens 는 모두 거절', async () => {
    const ref = db => doc(db, 'subTokens', 'a'.repeat(64));
    await seed(db => setDoc(ref(db), { uid: OWNER, token: 't'.repeat(100), at: serverTimestamp() }));
    for (const db of [owner, anon]) {
      await assertFails(getDoc(ref(db)));
      await assertFails(setDoc(ref(db), { uid: OWNER }));
      await assertFails(deleteDoc(ref(db)));
      await assertFails(getDocs(query(collection(db, 'subTokens'), where('uid', '==', OWNER))));
    }
  });
});
