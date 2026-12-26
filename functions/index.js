'use strict';
// v1 트리거를 써서 Firestore 데이터베이스 위치와 상관없이 동작해요.
const functions = require('firebase-functions/v1');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { handleResponseWrite, handleNewMember, handleSwapWrite, handleAckWrite, dropTokens } = require('./notify');
const { runDaily } = require('./daily');
const { playClient, handleClaim, refreshSubs, handleGift, dropSub } = require('./billing');

initializeApp();
const region = functions.region('asia-northeast3');
const deps = () => ({ db: getFirestore(), messaging: getMessaging(), FieldValue });
let play;
const billing = () => ({ db: getFirestore(), FieldValue, play: play || (play = playClient()), now: Date.now });

exports.notifyAllAnswered = region.firestore.document('polls/{pollId}/responses/{rid}')
  .onWrite((change, context) => Promise.all([
    handleResponseWrite(deps(), context.params.pollId, { rid: context.params.rid,
      before: change.before.exists ? change.before.data() : null, after: change.after.exists ? change.after.data() : null }),
    handleNewMember(deps(), context.params.pollId, context.params.rid,
      change.before.exists ? change.before.data() : null, change.after.exists ? change.after.data() : null)
  ]));

exports.notifySwap = region.firestore.document('polls/{pollId}/swaps/{sid}')
  .onWrite((change, context) => handleSwapWrite(deps(), context.params.pollId, context.params.sid,
    change.before.exists ? change.before.data() : null, change.after.exists ? change.after.data() : null));

// 맡은 사람이 모두 '배정 확인했어요'를 누르면 알려요
exports.notifyAllAcked = region.firestore.document('polls/{pollId}/acks/{mid}')
  .onWrite((change, context) => handleAckWrite(deps(), context.params.pollId, change.after.exists ? change.after.data() : null));

// 계정을 지우면 알림 토큰과 구독 기록을 지워요. 하나가 실패해도 다른 하나는 지워요
exports.dropPushTokens = region.auth.user().onDelete(async user => {
  const results = await Promise.allSettled([dropTokens(deps(), user.uid), dropSub(billing(), user.uid, user.email)]);
  const failed = results.find(r => r.status === 'rejected');
  if (failed) throw failed.reason;
});

// 앱이 올린 구매를 구글 플레이에 확인해요
exports.claimSub = region.firestore.document('subClaims/{uid}')
  .onWrite((change, context) => handleClaim(billing(), context.params.uid, change.after.exists ? change.after.data() : null));

// 무료로 드리는 플러스: gifts/{구글 메일} 문서를 만들면 켜고, 지우면 꺼요
const gift = on => (snap, context) => handleGift({ db: getFirestore(), auth: getAuth(), FieldValue }, context.params.email, on);
exports.giftOn = region.firestore.document('gifts/{email}').onCreate(gift(true));
exports.giftOff = region.firestore.document('gifts/{email}').onDelete(gift(false));

// 매시간 끝날 때가 된 구독과 하루 넘게 안 본 구독을 다시 확인해요
exports.refreshSubs = region.runWith({ timeoutSeconds: 300, maxInstances: 1 })
  .pubsub.schedule('25 * * * *').timeZone('Asia/Seoul').onRun(() => refreshSubs(billing()));

// 아침 6시부터 밤 11시까지 매시 정각(한국 시간): 그 시간을 고른 팀장에게 답장 마감 전·모이는 날 전 알림
exports.dailyNotices = region.runWith({ timeoutSeconds: 300, memory: '512MB', maxInstances: 1 })
  .pubsub.schedule('0 6-23 * * *').timeZone('Asia/Seoul').onRun(() => runDaily(deps()));
