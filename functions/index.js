'use strict';
// v1 트리거를 써서 Firestore 데이터베이스 위치와 상관없이 동작해요.
const functions = require('firebase-functions/v1');
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getMessaging } = require('firebase-admin/messaging');
const { handleResponseWrite, dropTokens } = require('./notify');

initializeApp();
const region = functions.region('asia-northeast3');
const deps = () => ({ db: getFirestore(), messaging: getMessaging(), FieldValue });

exports.notifyAllAnswered = region.firestore.document('polls/{pollId}/responses/{rid}')
  .onWrite((change, context) => handleResponseWrite(deps(), context.params.pollId));

exports.dropPushTokens = region.auth.user().onDelete(user => dropTokens(deps(), user.uid));
