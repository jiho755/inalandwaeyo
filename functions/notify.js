'use strict';
const { createHash } = require('node:crypto');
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

// 모두 답했다고 이미 알린 뒤에 팀원이 답을 다시 보내면(예: 날짜를 고치고 링크를 다시 공유한 뒤) 그 사람마다 알려요
function buildReanswerMessage(pollId, poll, rid, name) {
  const month = String(poll.month || '');
  return {
    notification: { title: TITLE, body: `[${poll.team || ''}] ${Number(month.slice(5, 7))}월 링크에 ${name}님이 답을 다시 보냈어요.` },
    android: { priority: 'high', notification: { channelId: 'answers', tag: `${pollId}_re_${rid}` } },
    data: { tab: 'off', pollId, month }
  };
}
const sameAnswer = (a, b) => !!a && !!b && JSON.stringify((a.off || []).slice().sort()) === JSON.stringify((b.off || []).slice().sort());

// 읽기와 상태 바꾸기를 한 트랜잭션에서 해요. 마지막 두 답이 동시에 와도 한 번만 보내요.
// 보내야 하면 { owner, message, sig }, 아니면 null. change = { rid, before, after } (바뀐 답, 없으면 '다시 보냄' 알림은 없어요)
async function claim({ db, FieldValue }, pollId, change) {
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
    if (state.done && state.sig === sig) {
      // 이미 모두 답했다고 알렸어요. 명단의 팀원이 답을 새로 보내거나 고쳐 보냈을 때만 그 사람을 알려요
      const c = change || {};
      if (!c.after || !(c.rid in members) || (c.before && sameAnswer(c.before, c.after) && c.before.at && c.after.at && String(c.before.at.toMillis ? c.before.at.toMillis() : c.before.at) === String(c.after.at.toMillis ? c.after.at.toMillis() : c.after.at))) return null;
      return { owner: poll.owner, message: buildReanswerMessage(pollId, poll, c.rid, members[c.rid] || c.after.name || ''), again: true };
    }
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

async function handleResponseWrite(deps, pollId, change) {
  const job = await claim(deps, pollId, change);
  if (!job) return false;
  try { await send(deps, job.owner, job.message); }
  catch (e) {
    if (job.again) throw e;   // 다시 보냄 알림은 상태를 건드리지 않아요
    // 보내지 못했으면 다음 답이 올 때 다시 시도해요
    await deps.db.doc(`notifyState/${pollId}`).set({ done: false }, { merge: true });
    throw e;
  }
  return true;
}

/* ---------- 대타 요청 알림 ---------- */
const millis = t => (t && typeof t.toMillis === 'function' ? t.toMillis() : String(t));
// 알릴 일: 새 요청(다시 연 것 포함) 'request', 누가 수락 'accept', 그 밖(팀장이 한 일, 삭제)은 null. 취소는 누가 했는지 열쇠 문서를 보고 따로 정해요
function swapEvent(before, after) {
  if (!after) return null;
  if (after.status === 'open' && (!before || millis(before.createdAt) !== millis(after.createdAt))) return 'request';
  if (before && before.status === 'open' && after.status === 'pending') return 'accept';
  return null;
}
const isCancel = (before, after) => !!before && !!after && (before.status === 'open' || before.status === 'pending') && after.status === 'cancelled';
// 요청한 폰의 취소는 같은 묶음에서 열쇠 문서를 다시 써서 두 시각이 같아요. 팀장의 닫기는 열쇠를 건드리지 않아요
const byRequester = (after, key) => !!(key && key.at && after.decidedAt) && millis(key.at) === millis(after.decidedAt);
const eulReul = w => { const c = w.charCodeAt(w.length - 1); return c >= 0xAC00 && c <= 0xD7A3 ? w + ((c - 0xAC00) % 28 ? '을' : '를') : w + '을(를)'; };
function buildSwapMessage(pollId, sid, poll, swap, kind) {
  const date = String(swap.date || ''), md = `${Number(date.slice(5, 7))}월 ${Number(date.slice(8, 10))}일`;
  const team = `[${poll.team || ''}]`, role = String(swap.role || '');
  const body = kind === 'cancel'
    ? `${team} ${swap.fromName}님이 ${md} ${role} 대타 요청을 취소했어요.`
    : kind === 'accept'
    ? `${team} ${swap.toName}님이 ${md} ${eulReul(role)} 대신하겠다고 했어요. 승인해 주세요.`
    : `${team} ${swap.fromName}님이 ${md} ${role} 대타를 요청했어요.`;
  return {
    notification: { title: TITLE, body },
    android: { priority: 'high', notification: { channelId: 'answers', tag: `${pollId}_${sid}` } },
    data: { tab: 'plan', pollId, month: String(poll.month || '') }
  };
}
// 바뀌기 전과 후만 보고 정해요 (따로 기억해 두지 않아요)
async function handleSwapWrite(deps, pollId, sid, before, after) {
  let kind = swapEvent(before, after);
  if (!kind && isCancel(before, after)) {
    const key = await deps.db.doc(`polls/${pollId}/swapKeys/${sid}`).get();
    if (key.exists && byRequester(after, key.data())) kind = 'cancel';
  }
  if (!kind) return false;
  const snap = await deps.db.doc(`polls/${pollId}`).get();
  if (!snap.exists) return false;
  const poll = snap.data();
  await send(deps, poll.owner, buildSwapMessage(pollId, sid, poll, after, kind));
  return true;
}

/* ---------- 링크로 새로 들어온 사람 ---------- */
// 명단에 없는 new_ 답이 처음 생길 때만 알려요 (고친 답, 지운 답, 이미 명단에 있는 사람은 아니에요)
async function handleNewMember(deps, pollId, rid, before, after) {
  if (before || !after || !/^new_[A-Za-z0-9]{20}$/.test(rid)) return false;
  const snap = await deps.db.doc(`polls/${pollId}`).get();
  if (!snap.exists) return false;
  const poll = snap.data();
  if (rid in (poll.members || {})) return false;
  await send(deps, poll.owner, {
    notification: { title: TITLE, body: `[${poll.team || ''}] ${after.name || ''}님이 링크로 들어와 답했어요.` },
    android: { priority: 'high', notification: { channelId: 'answers', tag: `${pollId}_${rid}` } },
    data: { tab: 'off', pollId, month: String(poll.month || '') }
  });
  return true;
}

/* ---------- 배정 확인 ---------- */
// 한 사람이 맡은 자리의 짧은 표시. 화면(index.html, r/index.html)의 dutySig 와 똑같아야 해요
function dutySig(assign, id) {
  const l = []; Object.keys(assign).forEach(d => assign[d].forEach(a => { if (a.memberId === id) l.push(d + '|' + a.role); }));
  let x = 5381; for (const ch of l.sort().join('\n')) x = ((x * 33) ^ ch.codePointAt(0)) >>> 0;
  return l.length ? x.toString(36) : '';
}
const kstDay = ms => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10);

function buildAckMessage(pollId, poll, count) {
  const month = String(poll.month || '');
  return {
    notification: { title: TITLE, body: `[${poll.team || ''}] ${Number(month.slice(5, 7))}월 배정을 맡은 ${count}명이 모두 확인했어요.` },
    android: { priority: 'high', notification: { channelId: 'answers', tag: `${pollId}_ack` } },
    data: { tab: 'plan', pollId, month }
  };
}

// 오늘 이후에 맡은 자리가 있는 사람이 모두 지금 배정을 확인했으면 한 번 알려요 (화면의 ackInfo 와 같은 기준).
// 배정을 고쳐 다시 공유하면 표시가 달라져서, 바뀐 사람까지 다시 확인했을 때 또 알려요
async function claimAcks({ db, FieldValue, now = Date.now }, pollId) {
  const stateRef = db.doc(`notifyState/${pollId}`);
  return db.runTransaction(async tx => {
    const pollSnap = await tx.get(db.doc(`polls/${pollId}`));
    if (!pollSnap.exists) return null;
    const poll = pollSnap.data(), members = poll.members || {}, assign = poll.assignments || {}, today = kstDay(now());
    if (poll.status !== 'confirmed') return null;
    const on = days => [...new Set(days.flatMap(d => assign[d].map(a => a.memberId)))].filter(id => id && Object.hasOwn(members, id));
    const days = Object.keys(assign), ids = on(days.filter(d => d >= today));
    if (!ids.length) return null;
    const acks = await tx.get(db.collection(`polls/${pollId}/acks`));
    const got = Object.fromEntries(acks.docs.map(d => [d.id, d.data().duty]));
    const stateSnap = await tx.get(stateRef);
    if (!ids.every(id => got[id] === dutySig(assign, id))) return null;
    // 날짜가 지나도 달라지지 않게 지난 날까지 모두 넣어요
    const ackSig = createHash('sha256').update(on(days).sort().map(id => id + ':' + dutySig(assign, id)).join(',')).digest('hex');
    if (stateSnap.exists && stateSnap.data().ackSig === ackSig) return null;
    tx.set(stateRef, { ackSig, ackAt: FieldValue.serverTimestamp() }, { merge: true });
    return { owner: poll.owner, message: buildAckMessage(pollId, poll, ids.length) };
  });
}
async function handleAckWrite(deps, pollId, after) {
  if (!after) return false;   // 링크를 지울 때 함께 지워지는 확인
  const job = await claimAcks(deps, pollId);
  if (!job) return false;
  try { await send(deps, job.owner, job.message); }
  catch (e) {   // 보내지 못했으면 다음 확인이 올 때 다시 시도해요
    await deps.db.doc(`notifyState/${pollId}`).set({ ackSig: '' }, { merge: true });
    throw e;
  }
  return true;
}

// 계정을 지우면 그 계정의 모든 기기 토큰을 지워요
async function dropTokens({ db }, uid) {
  const snap = await db.collection(`pushTokens/${uid}/tokens`).get();
  await Promise.all(snap.docs.map(d => d.ref.delete()));
}

module.exports = { send, dutySig, handleAckWrite, handleResponseWrite, handleNewMember, handleSwapWrite, dropTokens, buildMessage, buildReanswerMessage, buildSwapMessage, swapEvent };
