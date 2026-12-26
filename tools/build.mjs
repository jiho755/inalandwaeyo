// 사용법: cd tools && npm install && npm run build
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const slim = { name: 'slim', setup(b) { b.onResolve({ filter: /^re2js$/ }, () => ({ path: fileURLToPath(new URL('re2js-none.js', import.meta.url)) })); } };
const common = { bundle: true, minify: true, format: 'iife', target: ['es2020'], legalComments: 'none', logLevel: 'info', plugins: [slim], define: { 'process.env.NODE_ENV': '"production"' } };
await build({ ...common, entryPoints: ['leader-entry.js'], outfile: '../vendor/firebase-leader.js' });
await build({ ...common, entryPoints: ['member-entry.js'], outfile: '../vendor/firebase-member.js' });
