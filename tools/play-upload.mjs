// 만든 AAB를 Play Console의 내부 테스트에 올려요. 쓰는 법: ACCESS_TOKEN=… node tools/play-upload.mjs 파일.aab 이름 출시노트.txt
import fs from 'node:fs';
const PKG = 'com.zihozium.inalandwaeyo', H = 'https://androidpublisher.googleapis.com', B = `/androidpublisher/v3/applications/${PKG}/edits`;
const [file, name, notes] = process.argv.slice(2);
async function api(method, url, body, type = 'application/json') {
  const r = await fetch(H + url, { method, headers: { Authorization: 'Bearer ' + process.env.ACCESS_TOKEN, 'Content-Type': type }, body: body && type === 'application/json' ? JSON.stringify(body) : body, ...(type === 'application/json' ? {} : { duplex: 'half' }) });
  const t = await r.text(), d = t ? JSON.parse(t) : {};
  if (!r.ok) throw new Error(`${r.status} ${d.error ? d.error.message : t.slice(0, 300)}`);
  return d;
}
const put = async status => {
  const edit = (await api('POST', B, {})).id, up = await api('POST', `/upload${B}/${edit}/bundles?uploadType=media`, fs.readFileSync(file), 'application/octet-stream');
  await api('PUT', `${B}/${edit}/tracks/internal`, { track: 'internal', releases: [{ name, versionCodes: [String(up.versionCode)], status, releaseNotes: [{ language: 'ko-KR', text: fs.readFileSync(notes, 'utf8').trim().slice(0, 500) }] }] });
  await api('POST', `${B}/${edit}:commit`);
  console.log('RESULT 내부 테스트에 올렸어요', name, up.versionCode, status);
};
// 한 번도 정식 출시하지 않은 앱은 초안으로만 올릴 수 있어요. 그때는 Play Console에서 출시를 눌러야 해요
try { await put('completed'); } catch (e) { console.log('RESULT', e.message); if (!/draft/i.test(e.message)) process.exit(1); await put('draft'); }
