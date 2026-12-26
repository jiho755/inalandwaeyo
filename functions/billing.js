'use strict';
// 구글 플레이 구독(플러스)을 확인해서 subs/{uid} 에 적어요. db·play·now 는 밖에서 받아서 가짜로 시험할 수 있어요.
// 구매 토큰과 API 답 전체는 로그에 남기지 않아요.
const { createHash } = require('node:crypto');
const { GoogleAuth } = require('google-auth-library');

const PACKAGE = 'com.zihozium.inalandwaeyo', PRODUCT = 'plus';
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}/purchases`;
const HOUR = 3600e3, PAGE = 100, CHUNK = 5;

const STATES = {
  SUBSCRIPTION_STATE_ACTIVE: 'active', SUBSCRIPTION_STATE_IN_GRACE_PERIOD: 'grace', SUBSCRIPTION_STATE_ON_HOLD: 'hold',
  SUBSCRIPTION_STATE_PAUSED: 'paused', SUBSCRIPTION_STATE_CANCELED: 'canceled', SUBSCRIPTION_STATE_EXPIRED: 'expired',
  SUBSCRIPTION_STATE_PENDING: 'pending', SUBSCRIPTION_STATE_PENDING_PURCHASE_CANCELED: 'none'
};
const GRANTS = ['active', 'grace', 'canceled'];
const LIVE = [...GRANTS, 'hold', 'paused', 'pending'];   // 다시 확인할 상태
const EMPTY = { plan: null, state: 'none', until: null, renews: false, trial: false };

/* ---------- 플레이 API ---------- */
function playClient(auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/androidpublisher'] })) {
  async function call(url, more) {
    try { return (await auth.request({ url, timeout: 20000, ...more })).data; }
    // 원래 오류에는 토큰이 든 주소가 있어서 상태 번호와 이유 이름만 남겨요
    catch (e) {
      const err = (e.response && e.response.data && e.response.data.error) || {}, first = (err.errors || [])[0] || {};
      throw Object.assign(new Error('play api failed'), { status: (e.response && e.response.status) || e.status || 0, reason: String(first.reason || err.status || '').slice(0, 60) });
    }
  }
  return {
    get: token => call(`${API}/subscriptionsv2/tokens/${encodeURIComponent(token)}`, { method: 'GET' }),
    acknowledge: token => call(`${API}/subscriptions/${PRODUCT}/tokens/${encodeURIComponent(token)}:acknowledge`, { method: 'POST', data: {} })
  };
}
const errorCode = e => ([400, 404, 410].includes(e && e.status) ? 'invalid' : 'retry');

/* ---------- 계산 ---------- */
const sha256 = s => createHash('sha256').update(s).digest('hex');
const ms = t => (t == null ? null : typeof t.toMillis === 'function' ? t.toMillis() : new Date(t).getTime());
const grants = (s, now) => GRANTS.includes(s.state) && ms(s.until) > now;

// API 답 → { plan, state, until, renews, trial }. plus 상품이 아니면 null
function toSub(api) {
  const items = ((api && api.lineItems) || []).filter(i => i.productId === PRODUCT);
  if (!items.length) return null;
  const item = items.reduce((a, b) => ((Date.parse(b.expiryTime) || 0) > (Date.parse(a.expiryTime) || 0) ? b : a));
  const offer = item.offerDetails || {}, until = Date.parse(item.expiryTime);
  return {
    plan: ['monthly', 'yearly'].includes(offer.basePlanId) ? offer.basePlanId : null,
    state: STATES[api.subscriptionState] || 'none',
    until: Number.isNaN(until) ? null : new Date(until),
    renews: !!(item.autoRenewingPlan && item.autoRenewingPlan.autoRenewEnabled),
    // offerId 는 무료 기간이 끝나도 남을 수 있어서, 지금 단계(offerPhase)가 있으면 그것을 봐요
    trial: item.offerPhase ? !!item.offerPhase.freeTrial : offer.offerId === 'trial'
  };
}

// 쓸 수 있는 것 중 가장 오래가는 것, 없으면 살아 있는 상태, 그다음 끝난 것
function best(list, now) {
  const rank = s => (grants(s, now) ? 4 : ['hold', 'paused', 'pending'].includes(s.state) ? 3 : LIVE.includes(s.state) ? 2 : s.state === 'expired' ? 1 : 0);
  const top = list.slice().sort((a, b) => rank(b) - rank(a) || (ms(b.until) || 0) - (ms(a.until) || 0))[0] || EMPTY;
  return { plan: top.plan, state: top.state, until: top.until, renews: top.renews, trial: top.trial };
}

/* ---------- 저장 ---------- */
const tokenRef = (db, token) => db.doc(`subTokens/${sha256(token)}`);
const tokensOf = (db, uid) => db.collection('subTokens').where('uid', '==', uid);
// 늦게 처리된 옛 claim 이 새 claim 의 결과를 덮지 않게 해요
const olderClaim = (claimAt, prev) => claimAt != null && ms(prev.claimAt) > ms(claimAt);

async function setError({ db, FieldValue }, uid, error, claimAt) {
  const ref = db.doc(`subs/${uid}`);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const prev = snap.exists ? snap.data() : {};
    if (olderClaim(claimAt, prev)) return;
    tx.set(ref, { ...EMPTY, ...prev, error, claimAt: claimAt || null, checkedAt: FieldValue.serverTimestamp() });
  });
}

// 토큰 하나의 확인 결과를 적고(처음이면 이 계정에 묶어요) subs/{uid} 를 다시 골라요.
// 다른 계정에 묶인 토큰이면 null, 아니면 { ack: 지금 확인(acknowledge)해야 하는지 }
async function save(deps, uid, token, sub, { pending, linked, claimAt } = {}) {
  const { db, FieldValue, now } = deps;
  const ref = tokenRef(db, token), subRef = db.doc(`subs/${uid}`);
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    const old = snap.exists ? snap.data() : {};
    if (snap.exists && old.uid !== uid) return null;
    if (!snap.exists && claimAt === undefined) return null;   // 예약 확인 중에 계정을 지웠으면 다시 만들지 않아요
    // 결제 대기 중인 요금제 바꾸기는 옛 구독이 아직 살아 있어서 그대로 둬요
    const oldRef = linked && linked !== token && !['pending', 'none'].includes(sub.state) ? tokenRef(db, linked) : null;
    const oldSnap = oldRef ? await tx.get(oldRef) : null;
    const retire = !!(oldSnap && oldSnap.exists && oldSnap.data().uid === uid);
    const mine = await tx.get(tokensOf(db, uid));
    const subSnap = await tx.get(subRef);
    const prev = subSnap.exists ? subSnap.data() : {};

    const ack = !old.retired && !!pending && grants(sub, now());
    const next = { ...old, uid, token, at: old.at || FieldValue.serverTimestamp(), ...sub, ackPending: ack };
    const others = mine.docs.filter(d => d.ref.path !== ref.path && !(retire && d.ref.path === oldRef.path)).map(d => d.data());
    const usable = [next, ...others].filter(t => !t.retired && t.state);
    tx.set(ref, next);
    // 지우지 않고 표시만 해요. 지우면 옛 토큰을 다른 계정이 다시 묶을 수 있어요
    if (retire) tx.set(oldRef, { retired: true, ackPending: false }, { merge: true });
    const scheduled = claimAt === undefined;
    const fresh = !scheduled && !olderClaim(claimAt, prev);
    // 예약 확인은 '다시 시도' 오류만 지우고, claim 의 결과 오류는 그대로 둬요
    const clear = fresh || (scheduled && prev.error === 'retry');
    tx.set(subRef, {
      ...(prev.gift ? { gift: true } : {}), ...best(usable, now()), error: clear ? null : prev.error || null,
      claimAt: fresh ? claimAt : prev.claimAt || null,
      checkedAt: FieldValue.serverTimestamp()
    });
    return { ack };
  });
}

// 확인하지 못해도 구독은 남아요. ackPending 이 남아 다음 예약 확인 때 다시 해요
async function acknowledge({ db, play }, token) {
  try {
    await play.acknowledge(token);
    await tokenRef(db, token).update({ ackPending: false });
  } catch (e) { console.error('acknowledge failed', e.status || e.code || ''); }
}

/* ---------- 앱이 올린 구매 ---------- */
// subClaims/{uid} 에 쓰인 { token, at }
async function handleClaim(deps, uid, claim) {
  if (!claim) return;
  const claimAt = claim.at || null, token = claim.token;
  if (typeof token !== 'string' || !token) return setError(deps, uid, 'invalid', claimAt);
  let api;
  try { api = await deps.play.get(token); }
  catch (e) {
    console.error('play check failed', e.status || '', e.reason || '');
    return setError(deps, uid, errorCode(e), claimAt);
  }
  const sub = toSub(api);
  if (!sub) return setError(deps, uid, 'invalid', claimAt);
  // 살 때의 계정 표시(obfuscatedExternalAccountId)는 보지 않아요. 계정을 지우고 다시 만든 사람도 남은 구독을 써야 해서요.
  // 토큰 하나는 한 계정에만 묶이니(subTokens) 여러 계정이 나눠 쓸 수는 없어요
  const done = await save(deps, uid, token, sub, {
    claimAt, linked: api.linkedPurchaseToken, pending: api.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING'
  });
  if (!done) return setError(deps, uid, 'other-account', claimAt);
  if (done.ack) await acknowledge(deps, token);
  console.log('claim saved', sub.state, done.ack ? 'acknowledged' : '');   // 누구 것인지는 남기지 않아요
}

/* ---------- 매시 다시 확인 ---------- */
async function refreshUser(deps, uid) {
  const { db, play, FieldValue, now } = deps;
  const mine = await tokensOf(db, uid).get();
  let failed = false;
  for (const d of mine.docs) {
    const t = d.data();
    if (t.retired || !(LIVE.includes(t.state) || t.ackPending)) continue;
    let api;
    try { api = await play.get(t.token); }
    catch (e) {
      console.error('play check failed', e.status || '', e.reason || '');
      if (errorCode(e) === 'retry') failed = true;
      // 구글에서 사라졌고 기간도 지났으면 끝난 것으로 봐요
      else if (!(ms(t.until) > now())) await save(deps, uid, t.token, { ...best([t], now()), state: 'expired', renews: false, trial: false });
      continue;
    }
    const sub = toSub(api);
    if (!sub) continue;
    const done = await save(deps, uid, t.token, sub, {
      linked: api.linkedPurchaseToken, pending: api.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING'
    });
    if (done && done.ack) await acknowledge(deps, t.token);
  }
  const ref = db.doc(`subs/${uid}`);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return;
    const patch = { checkedAt: FieldValue.serverTimestamp() };
    if (failed && !snap.data().error) patch.error = 'retry';
    tx.set(ref, patch, { merge: true });
  });
}

// 조건 하나짜리 조회만 써요 (복합 색인이 필요 없어요)
async function eachPage(query, fn) {
  for (let last = null; ;) {
    const snap = await (last ? query.startAfter(last) : query).limit(PAGE).get();
    await fn(snap.docs);
    if (snap.docs.length < PAGE) return;
    last = snap.docs[snap.docs.length - 1];
  }
}

async function refreshSubs(deps) {
  const { db, now } = deps;
  const done = new Set();
  let failures = 0;
  async function run(uids) {
    const todo = [...new Set(uids)].filter(uid => uid && !done.has(uid));
    todo.forEach(uid => done.add(uid));
    for (let i = 0; i < todo.length; i += CHUNK) {
      await Promise.all(todo.slice(i, i + CHUNK).map(async uid => {
        try { await refreshUser(deps, uid); }
        catch (e) { failures++; console.error('sub refresh failed', e.code || e.name); }   // 한 계정이 잘못돼도 나머지는 확인해요
      }));
    }
  }
  const due = s => (s.until != null && ms(s.until) <= now() + HOUR) || !(ms(s.checkedAt) > now() - 24 * HOUR);
  await eachPage(db.collection('subs').where('state', 'in', LIVE), docs => run(docs.filter(d => due(d.data())).map(d => d.id)));
  await eachPage(db.collection('subTokens').where('ackPending', '==', true), docs => run(docs.map(d => d.data().uid)));
  // 살 때 구글에 묻지 못한 구매는 앱을 다시 열지 않아도 여기서 다시 물어요 (사흘 안에 확인하지 못하면 구글이 환불해요)
  await eachPage(db.collection('subs').where('error', '==', 'retry'), async docs => {
    for (const d of docs) {
      try { const c = await db.doc(`subClaims/${d.id}`).get(); if (c.exists) await handleClaim(deps, d.id, c.data()); }
      catch (e) { failures++; console.error('claim retry failed', e.code || e.name); }
    }
  });
  console.log('sub refresh', 'checked', done.size, 'failed', failures);
  return done.size;
}

/* ---------- 무료로 드리는 플러스 ---------- */
// Firebase 콘솔에서 gifts/{구글 메일} 문서를 만들면 켜지고 지우면 꺼져요. 결제와는 따로라서 구독이 끝나도 그대로예요.
// 화면에서는 아무도 읽거나 쓸 수 없어요 (규칙에 없는 자리). 잘 됐는지는 그 문서의 state 에 적어요
async function handleGift({ db, auth, FieldValue }, email, on) {
  const note = state => db.doc(`gifts/${email}`).set({ state, at: FieldValue.serverTimestamp() }, { merge: true });
  let uid;
  try { uid = (await auth.getUserByEmail(email.trim().toLowerCase())).uid; }
  catch (e) {
    if (!['auth/user-not-found', 'auth/invalid-email'].includes(e.code)) throw e;
    if (on) await note('이 메일로 로그인한 계정이 없어요. 앱에서 한 번 로그인한 뒤 이 문서를 지우고 다시 만들어 주세요');
    return false;
  }
  const ref = db.doc(`subs/${uid}`);
  await db.runTransaction(async tx => {
    const snap = await tx.get(ref), prev = snap.exists ? snap.data() : null;
    if (!on && !prev) return;
    tx.set(ref, { ...EMPTY, error: null, claimAt: null, ...prev, gift: on, checkedAt: FieldValue.serverTimestamp() });
  });
  if (on) await note('켜짐');
  return true;
}

/* ---------- 계정 지우기 ---------- */
async function dropSub({ db }, uid, email) {
  if (email) await db.doc(`gifts/${email}`).delete();
  await db.doc(`subClaims/${uid}`).delete();
  const snap = await tokensOf(db, uid).get();
  await Promise.all(snap.docs.map(d => d.ref.delete()));
  await db.doc(`subs/${uid}`).delete();
}

module.exports = { playClient, toSub, handleClaim, refreshSubs, handleGift, dropSub, sha256 };
