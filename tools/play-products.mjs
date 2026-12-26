// Google Play의 구독 상품을 만들어요: plus (월 3,900원 / 연 35,000원, 처음 구독하는 사람은 한 달 무료). 대한민국만.
// 이미 있는 것은 건드리지 않아요. 가격을 바꾸는 일은 여기서 하지 않아요. ACCESS_TOKEN(androidpublisher)이 있어야 해요
const PKG = 'com.zihozium.inalandwaeyo', PRODUCT = 'plus', OFFER = 'trial', KR = 'KR';
const PLANS = [{ id: 'monthly', period: 'P1M', won: '3900' }, { id: 'yearly', period: 'P1Y', won: '35000' }];
const BASE = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`;
async function api(method, path, body, okMissing) {
  const r = await fetch(BASE + path, { method, headers: { Authorization: 'Bearer ' + process.env.ACCESS_TOKEN, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(), d = t ? JSON.parse(t) : {};
  if (r.ok) return d;
  if (okMissing && r.status === 404) return null;
  throw new Error(`${method} ${path} → ${r.status} ${d.error ? d.error.message : t.slice(0, 300)}`);
}
const say = (...a) => console.log('RESULT', ...a);
// 가격 지역 목록의 버전. 가격 환산 답에 들어 있는데, 그 권한이 없으면 알려진 버전을 새것부터 써 봐요
let vers = ['2025/03', '2025/02', '2025/01', '2022/02'];
try { vers = [(await api('POST', '/pricing:convertRegionPrices', { price: { currencyCode: 'KRW', units: PLANS[0].won } })).regionVersion.version]; } catch (e) { say('지역 버전을 묻지 못했어요:', e.message); }
async function make(path, body) {
  for (const v of vers) {
    try { const d = await api('POST', path + '&regionsVersion.version=' + encodeURIComponent(v), body); vers = [v]; say('지역 버전', v); return d; }
    catch (e) { if (!/region/i.test(e.message) || v === vers[vers.length - 1]) throw e; say(v, e.message); }
  }
}
const ids = { packageName: PKG, productId: PRODUCT };
let sub = await api('GET', `/subscriptions/${PRODUCT}`, null, true);
if (!sub) {
  sub = await make(`/subscriptions?productId=${PRODUCT}`, { ...ids,
    listings: [{ languageCode: 'ko-KR', title: '플러스', description: '팀을 여러 개 만들고, 한 달 배정표를 자동으로 채우고, 대타 요청을 받을 수 있어요.', benefits: ['팀 여러 개', '이 달 자동으로 채우기', '대타 요청'] }],
    basePlans: PLANS.map(p => ({ basePlanId: p.id, autoRenewingBasePlanType: { billingPeriodDuration: p.period, gracePeriodDuration: 'P7D', accountHoldDuration: 'P30D' },
      regionalConfigs: [{ regionCode: KR, newSubscriberAvailability: true, price: { currencyCode: 'KRW', units: p.won } }] })) });
  say('상품을 만들었어요');
}
for (const p of PLANS) {
  const plan = (sub.basePlans || []).find(x => x.basePlanId === p.id);
  if (!plan) throw new Error('요금제가 없어요: ' + p.id);
  if (plan.state !== 'ACTIVE') { sub = await api('POST', `/subscriptions/${PRODUCT}/basePlans/${p.id}:activate`, { ...ids, basePlanId: p.id }); say(p.id, '켰어요'); }
  let offer = await api('GET', `/subscriptions/${PRODUCT}/basePlans/${p.id}/offers/${OFFER}`, null, true);
  if (!offer) {
    offer = await make(`/subscriptions/${PRODUCT}/basePlans/${p.id}/offers?offerId=${OFFER}`, { ...ids, basePlanId: p.id, offerId: OFFER,
      phases: [{ recurrenceCount: 1, duration: 'P1M', regionalConfigs: [{ regionCode: KR, free: {} }] }],
      targeting: { acquisitionRule: { scope: { thisSubscription: {} } } }, regionalConfigs: [{ regionCode: KR, newSubscriberAvailability: true }] });
    say(p.id, '무료 체험을 만들었어요');
  }
  if (offer.state !== 'ACTIVE') { await api('POST', `/subscriptions/${PRODUCT}/basePlans/${p.id}/offers/${OFFER}:activate`, { ...ids, basePlanId: p.id, offerId: OFFER }); say(p.id, '무료 체험을 켰어요'); }
}
const now = await api('GET', `/subscriptions/${PRODUCT}`);
for (const b of now.basePlans) {
  const c = (b.regionalConfigs || []).find(x => x.regionCode === KR), o = await api('GET', `/subscriptions/${PRODUCT}/basePlans/${b.basePlanId}/offers/${OFFER}`, null, true);
  say(b.basePlanId, b.state, b.autoRenewingBasePlanType.billingPeriodDuration, c.price.units, c.price.currencyCode, '| 무료', o ? o.phases[0].duration + ' ' + o.state : '없음', '| 지역', (b.regionalConfigs || []).map(x => x.regionCode).join());
}
