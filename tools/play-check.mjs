// github-deploy 계정이 Play에서 무엇까지 할 수 있는지 봐요. 고치던 것은 지우고 끝내서 스토어는 바뀌지 않아요. 쓰는 법: ACCESS_TOKEN=… node tools/play-check.mjs
const PKG = 'com.zihozium.inalandwaeyo', A = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`;
async function api(name, method, path, body) {
  const r = await fetch(A + path, { method, headers: { Authorization: 'Bearer ' + process.env.ACCESS_TOKEN, 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) }), t = await r.text(); let d = {}; try { d = t ? JSON.parse(t) : {}; } catch (e) { /* 글이 아니에요 */ }
  console.log('CHECK', r.ok ? '됨' : '안 됨', name, r.status, r.ok ? '' : (d.error && d.error.message) || ''); return r.ok ? d : null;
}
await api('구독 상품 보기', 'GET', '/subscriptions');
const e = await api('고치기 시작', 'POST', '/edits', {});
if (e) {
  const t = await api('내부 테스트 보기', 'GET', `/edits/${e.id}/tracks/internal`);
  if (t) { console.log('CHECK 지금 내부 테스트', (t.releases || []).map(r => `${r.name} ${r.status}`).join(', ')); await api('내부 테스트 고치기 (저장 안 함)', 'PUT', `/edits/${e.id}/tracks/internal`, t); await api('확정해도 되는지 (저장 안 함)', 'POST', `/edits/${e.id}:validate`); }
  const all = await api('모든 트랙 보기', 'GET', `/edits/${e.id}/tracks`);
  if (all) (all.tracks || []).forEach(x => console.log('CHECK 트랙', x.track, (x.releases || []).map(r => `${r.name} ${r.status}${r.countryTargeting ? ' ' + JSON.stringify(r.countryTargeting) : ''}`).join(', ') || '비어 있음'));
  await api('고치던 것 지우기', 'DELETE', `/edits/${e.id}`);
}
