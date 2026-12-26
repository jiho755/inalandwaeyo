'use strict';
// 팀장 폰으로 미리 보내는 알림이에요: 답장 마감 전, 모이는 날 전. 팀장이 고른 며칠 전, 몇 시(정시)에 보내요.
// 날짜와 배정 계산은 index.html 과 같아야 해요 (tests/daily-parity.test.mjs 가 맞춰 봐요).
const { send } = require('./notify');

const TITLE = '이날안돼요';
const BODY_MAX = 500, CHUNK = 10;
const HOUR = 19;   // 기본은 1일 전 오후 7시 (index.html 의 NOTI_* 와 같아요)
const isHour = h => Number.isInteger(h) && h >= 6 && h <= 23, isDay = d => Number.isInteger(d) && d >= 1 && d <= 7;
// 설정의 알림 값: false 는 끔(null), 숫자는 1일 전 그 시, { d, h } 는 d일 전 h시, 없거나 이상하면 기본값
function notiAt(v) {
  if (v === false) return null;
  const o = isHour(v) ? { d: 1, h: v } : v || {};
  return isDay(o.d) && isHour(o.h) ? { d: o.d, h: o.h } : { d: 1, h: HOUR };
}

const obj = v => (v && typeof v === 'object' ? v : {});
const arr = v => (Array.isArray(v) ? v : []);
const own = (o, k) => (Object.prototype.hasOwnProperty.call(obj(o), k) ? o[k] : undefined);

/* ---------- 날짜 ---------- */
const pad = n => String(n).padStart(2, '0');
const ymd = (y, m, d) => y + '-' + pad(m) + '-' + pad(d);
const monthOf = s => String(s).slice(0, 7);
const kstDate = ms => new Date(ms + 9 * 3600 * 1000).toISOString().slice(0, 10);
function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const timeKo = t => {
  const hh = +t.slice(0, 2), mm = +t.slice(3, 5);
  return (hh < 12 ? '오전 ' : '오후 ') + (hh % 12 || 12) + '시' + (mm ? ' ' + mm + '분' : '');
};
// 받침이 있으면 '이에요', 없으면 '예요'
const ieyo = w => { const c = w.charCodeAt(w.length - 1); return w + (c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '이에요' : '예요'); };

/* ---------- 배정표 계산 ---------- */
function weekdaysFor(t, month) {
  let days = t.weekdays;
  arr(t.wdFrom).forEach(e => { if (e && e.from <= month) days = e.days; });
  return arr(days);
}
function monthDates(t, month) {
  const [y, m] = month.split('-').map(Number), set = new Set(), wd = weekdaysFor(t, month);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  for (let d = 1; d <= last; d++) if (wd.includes(new Date(Date.UTC(y, m - 1, d)).getUTCDay())) set.add(ymd(y, m, d));
  arr(obj(t.extra)[month]).forEach(x => set.add(x));
  arr(obj(t.removed)[month]).forEach(x => set.delete(x));
  return [...set].sort();
}
function needFor(t, date, role) {
  const v = obj(obj(t.needBy)[date])[role.id];
  if (Number.isInteger(v) && v >= 0 && v <= 10) return v;
  return Number.isInteger(role.need) && role.need > 0 ? Math.min(role.need, 100) : 0;
}
function getSlots(t, date, role) {
  const a = arr(obj(obj(t.plan)[date])[role.id]), out = [];
  for (let i = 0; i < needFor(t, date, role); i++) { const s = a[i]; out.push(s ? { m: s.m == null ? null : s.m, lock: !!s.lock && s.m != null } : { m: null, lock: false }); }
  return out;
}
const rolesOf = t => arr(t.roles).filter(r => r && typeof r === 'object');
// 그날의 역할별 자리예요. [{ role, slots }]
const slotsOn = (t, date) => rolesOf(t).map(role => ({ role, slots: getSlots(t, date, role) }));
function nameOfId(t, id) {
  const is = x => x && x.id === id;
  const m = arr(t.members).find(is) || arr(t.gone).find(is) || arr(t.temps).find(is);
  return m && typeof m.name === 'string' ? m.name : null;
}
const nameOfSlot = (t, s) => (s.m == null ? null : nameOfId(t, s.m) || null);

/* ---------- 문구 ---------- */
const prefix = t => { const n = String(t.team || '').trim(); return n ? `[${n}] ` : ''; };
function cap(body) {
  const c = Array.from(body);
  return c.length > BODY_MAX ? c.slice(0, BODY_MAX - 1).join('') + '…' : body;
}
// '내일' 또는 '3일 뒤(1월 13일)'
const dayWord = (d, date) => (d === 1 ? '내일' : `${d}일 뒤(${+date.slice(5, 7)}월 ${+date.slice(8, 10)}일)`);
function deadlineBody(t, month, deadline, names, d = 1) {
  const day = dayWord(d, deadline), when = deadline.length > 10 ? ieyo(day + ' ' + timeKo(deadline.slice(11, 16))) : day + (d === 1 ? '이에요' : '예요');
  const who = names.length > 3 ? `${names.slice(0, 3).join(', ')} 외 ${names.length - 3}명이` : `${names.join(', ')}님이`;
  return cap(`${prefix(t)}${Number(month.slice(5, 7))}월 답장 마감이 ${when}. ${who} 아직 답하지 않았어요.`);
}
function gatherBody(t, date, d = 1) {
  const day = dayWord(d, date);
  let blanks = 0;
  const roles = [];
  slotsOn(t, date).forEach(({ role, slots }) => {
    if (!slots.length) return;
    const names = slots.map(s => nameOfSlot(t, s)).filter(Boolean), empty = slots.length - names.length;
    blanks += empty;
    if (empty) names.push(empty > 1 ? `빈자리 ${empty}` : '빈자리');
    roles.push(`${String(role.name || '')} ${names.join(', ')}`);
  });
  const start = obj(t.time).start, place = String(t.place || '').trim();
  let head = prefix(t) + (typeof start === 'string' && /^\d{2}:\d{2}$/.test(start) ? `${day} ${timeKo(start)}에 모여요.` : `${day}${d === 1 ? '은' : '는'} 모이는 날이에요.`);
  if (place) head += ` 장소: ${place}.`;
  if (blanks) head += ` 빈자리가 ${blanks}개 있어요.`;
  return cap(roles.length ? head + '\n' + roles.join(' · ') : head);
}
const message = (tag, body, data) => ({
  notification: { title: TITLE, body },
  android: { priority: 'high', notification: { channelId: 'answers', tag } },
  data
});

/* ---------- 팀장 한 사람 ---------- */
const pollIdOf = (t, month) => { const id = obj(own(t.polls, month)).id; return typeof id === 'string' && id && !id.includes('/') ? id : null; };

async function deadlineMessage(db, uid, t, month, deadline, d) {
  const id = pollIdOf(t, month);
  if (!id || t.polls[month].status !== 'open') return null;
  const snap = await db.doc(`polls/${id}`).get();
  if (!snap.exists) return null;
  const poll = obj(snap.data());
  if (poll.owner !== uid || poll.status !== 'open') return null;
  const members = obj(poll.members);
  const responses = await db.collection(`polls/${id}/responses`).get();
  const answered = new Set(arr(own(t.answered, month)));
  responses.docs.forEach(d => {
    answered.add(d.id);
    const to = own(t.alias, d.id);   // 합쳐진 옛 id 로 온 답
    if (to) answered.add(to);
  });
  // 화면의 팀원 순서대로 불러요
  const order = arr(t.members).map(m => obj(m).id);
  const rank = k => { const i = order.indexOf(k); return i < 0 ? order.length : i; };
  const names = Object.keys(members)
    .filter(k => !answered.has(k) && !arr(own(t.off, k)).some(d => monthOf(d) === month))
    .sort((a, b) => rank(a) - rank(b))
    .map(k => String(members[k]));
  if (!names.length) return null;
  return message(`${id}_dl`, deadlineBody(t, month, deadline, names, d), { tab: 'off', pollId: id, month, act: 'nudge' });
}
function gatherMessage(t, date, d) {
  const month = monthOf(date), dates = monthDates(t, month);
  if (!dates.includes(date)) return null;
  // 그 달에 아무도 배정하지 않은 팀(쓰지 않는 팀)은 조르지 않아요
  if (!dates.some(d => slotsOn(t, d).some(r => r.slots.some(s => nameOfSlot(t, s))))) return null;
  const data = { tab: 'plan', month, team: String(t.id), act: 'day-' + date }, id = pollIdOf(t, month);
  if (id) data.pollId = id;
  return message(`${t.id}_eve`, gatherBody(t, date, d), data);
}
function parseRoot(json) {
  // 해석 오류 글에는 자료 내용(이름)이 섞일 수 있어서 바꿔서 던져요
  try { return obj(JSON.parse(json)); } catch (e) { throw Object.assign(new Error('bad leader json'), { code: 'bad-json' }); }
}
async function noticeLeader(deps, uid, today, hour) {
  const snap = await deps.db.doc(`leaders/${uid}`).get();
  if (!snap.exists) return 0;
  const root = parseRoot(obj(snap.data()).json);
  if (root.v !== 2 || !Array.isArray(root.teams)) return 0;
  const due = v => { const at = notiAt(v); return at && at.h === hour ? { d: at.d, date: addDays(today, at.d) } : null; };
  const notify = obj(root.notify), dl = due(notify.dl), eve = due(notify.eve);
  if (!dl && !eve) return 0;
  // 구독이 끝나 무료로 쓸 팀을 골랐으면 나머지 팀은 보기만 해서 알리지 않아요
  const free = root.teams.some(t => t && t.id === root.free) ? root.free : null;
  let count = 0;
  const push = async m => { if (m) { await send(deps, uid, m); count++; } };
  for (const t of root.teams) {
    if (!t || typeof t !== 'object' || t.sample || (free && t.id !== free)) continue;
    if (dl) {
      for (const [month, deadline] of Object.entries(obj(t.deadline))) {
        if (!/^\d{4}-\d{2}$/.test(month) || typeof deadline !== 'string' || deadline.slice(0, 10) !== dl.date) continue;
        await push(await deadlineMessage(deps.db, uid, t, month, deadline, dl.d));
      }
    }
    if (eve) await push(gatherMessage(t, eve.date, eve.d));
  }
  return count;
}

/* ---------- 매시 정각 ---------- */
async function runDaily(deps, nowMs = Date.now()) {
  const { db, FieldValue } = deps;
  const kst = new Date(nowMs + 2 * 60e3 + 9 * 3600e3).toISOString();   // 몇 초 일찍 불려도 그 시로 봐요
  const slot = kst.slice(0, 13), hour = +kst.slice(11, 13), today = kst.slice(0, 10);
  // 예약 실행이 겹치거나 다시 돼도 한 시간에 한 번만 보내요
  const stateRef = db.doc('notifyState/daily');
  const first = await db.runTransaction(async tx => {
    const snap = await tx.get(stateRef);
    if (snap.exists && snap.data().slot === slot) return false;
    tx.set(stateRef, { slot, at: FieldValue.serverTimestamp() });
    return true;
  });
  if (!first) return 0;
  const tokens = await db.collectionGroup('tokens').get();
  const uids = [...new Set(tokens.docs.map(d => d.ref.path).filter(p => p.startsWith('pushTokens/')).map(p => p.split('/')[1]))];
  let total = 0;
  for (let i = 0; i < uids.length; i += CHUNK) {
    await Promise.all(uids.slice(i, i + CHUNK).map(async uid => {
      try { const n = await noticeLeader(deps, uid, today, hour); total += n; }
      catch (e) { console.error('daily notice failed', e.code || e.message); }   // 한 계정이 잘못돼도 나머지는 보내요
    }));
  }
  console.log('daily notices', slot, 'leaders', uids.length, 'sent', total);   // 이름이나 계정은 남기지 않아요
  return total;
}

module.exports = { kstDate, addDays, monthDates, slotsOn, deadlineBody, gatherBody, runDaily };
