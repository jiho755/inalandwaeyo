// 화면이 쓰는 Firebase 기능이 실제 묶음(vendor)에 다 있는지, 시험용 가짜가 실제에 없는 기능을 주지 않는지 봐요 (2026-12-26)
import fs from 'node:fs';
import { chromium, startServer, ok, summary } from './harness.mjs';
const { srv, base } = await startServer(), browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
for (const [page, vendor] of [['index.html', 'vendor/firebase-leader.js'], ['r/index.html', 'vendor/firebase-member.js']]) {
  const used = [...new Set([...read(page).matchAll(/\bF\.([a-zA-Z]\w*)/g)].map(m => m[1]))], p = await browser.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(base + 'terms.html'); await p.addScriptTag({ url: base + vendor });
  const real = await p.evaluate(() => Object.keys(window.FB).filter(k => window.FB[k] != null));
  ok(used.length > 5 && used.every(k => real.includes(k)), page + ': every Firebase part it uses is in ' + vendor, used.filter(k => !real.includes(k)));
  ok(!errs.length, vendor + ' loads without errors', errs);
  await p.addScriptTag({ content: read('tests/fakesdk.js') }); const fake = await p.evaluate(() => window.__FB_OVERRIDE ? Object.keys(window.__FB_OVERRIDE) : null).catch(() => null);
  if (page === 'index.html' && fake) ok(fake.every(k => real.includes(k) || k.startsWith('_')), 'the test stand-in offers nothing the real one lacks', fake.filter(k => !real.includes(k)));
  await p.close();
}
const bad = summary(); await browser.close(); srv.close(); process.exit(bad ? 1 : 0);
