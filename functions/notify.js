'use strict';
// 팀원이 모두 답했는지 보고 팀장 폰에 알림을 보내요. db·messaging 은 밖에서 받아서 가짜로 시험할 수 있어요.

const TITLE = '이날안돼요';
const DEAD_TOKEN = ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'];

const signature = members => Object.keys(members).sort().join(',');

function buildMessage(pollId, poll, count) {
  const month = String(poll.month || '');
  return {
    notification: { title: TITLE, body: `[${poll.team || ''}] ${Number(month.slice(5, 7))}월 링크에 팀원 ${count}명이 모두 답했어요.` },
    android: { priority: 'high', notification: { channelId: 'answers', tag: pollId } },
    data: { tab: 'off', pollId, month }
  };
}

// 읽기와 상태 바꾸기를 한 트랜잭션에서 해요. 마지막 두 답이 동시에 와도 한 번만 보내요.
// 보내야 하면 { owner, message, sig }, 아니면 null.
async function claim({ db, FieldValue }, pollId) {
  const stateRef = db.doc(`notifyState/${pollId}`);
  return db.runTransaction(async tx => {
    const pollSnap = await tx.get(db.doc(`polls/${pollId}`));
    if (!pollSnap.exists) return null;
    const poll = pollSnap.data();
    if (poll.status !== 'open') return null;
    const members = poll.members || {};
    const ids = Object.keys(members);
    if (!ids.length) return null;
    const responses = await tx.get(db.collection(`polls/${pollId}/responses`));
    const answered = new Set(responses.docs.map(d => d.id));
    const stateSnap = await tx.get(stateRef);
    const state = stateSnap.exists ? stateSnap.data() : {};
    // 명단에 없는 사람의 답(new_…)은 세지 않아요
    if (!ids.every(id => answered.has(id))) {
      if (state.done) tx.set(stateRef, { done: false }, { merge: true });
      return null;
    }
    const sig = signature(members);
    if (state.done && state.sig === sig) return null;
    tx.set(stateRef, { done: true, sig, at: FieldValue.serverTimestamp() });
    return { owner: poll.owner, message: buildMessage(pollId, poll, ids.length), sig };
  });
}

async function send({ db, messaging }, owner, message) {
  const snap = await db.collection(`pushTokens/${owner}/tokens`).get();
  const list = snap.docs.map(d => ({ ref: d.ref, token: d.data().token })).filter(x => x.token);
  for (let i = 0; i < list.length; i += 500) {   // 한 번에 보낼 수 있는 최대치
    const part = list.slice(i, i + 500);
    const res = await messaging.sendEachForMulticast(Object.assign({ tokens: part.map(x => x.token) }, message));
    await Promise.all(res.responses.map((r, k) => (!r.success && r.error && DEAD_TOKEN.includes(r.error.code) ? part[k].ref.delete() : null)));
  }
}

async function handleResponseWrite(deps, pollId) {
  const job = await claim(deps, pollId);
  if (!job) return false;
  try { await send(deps, job.owner, job.message); }
  catch (e) {
    // 보내지 못했으면 다음 답이 올 때 다시 시도해요
    await deps.db.doc(`notifyState/${pollId}`).set({ done: false }, { merge: true });
    throw e;
  }
  return true;
}

// 계정을 지우면 그 계정의 모든 기기 토큰을 지워요
async function dropTokens({ db }, uid) {
  const snap = await db.collection(`pushTokens/${uid}/tokens`).get();
  await Promise.all(snap.docs.map(d => d.ref.delete()));
}

module.exports = { handleResponseWrite, dropTokens, buildMessage };
