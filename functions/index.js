'use strict';
// v1 트리거를 써서 Firestore 데이터베이스 위치와 상관없이 동작해요.
const functions = require('firebase-functions/v1');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { handleResponseWrite, handleNewMember, handleSwapWrite, dropTokens } = require('./notify');
const { runDaily } = require('./daily');

initializeApp();
const region = functions.region('asia-northeast3');
const deps = () => ({ db: getFirestore(), messaging: getMessaging(), FieldValue });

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

exports.dropPushTokens = region.auth.user().onDelete(user => dropTokens(deps(), user.uid));

// 아침 6시부터 밤 11시까지 매시 정각(한국 시간): 그 시간을 고른 팀장에게 답장 마감 전날·모이는 날 전날 알림
exports.dailyNotices = region.runWith({ timeoutSeconds: 300, memory: '512MB', maxInstances: 1 })
  .pubsub.schedule('0 6-23 * * *').timeZone('Asia/Seoul').onRun(() => runDaily(deps()));
