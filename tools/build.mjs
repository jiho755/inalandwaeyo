// 사용법: cd tools && npm install && npm run build
import { build } from 'esbuild';
const common = { bundle: true, minify: true, format: 'iife', target: ['es2020'], legalComments: 'none', logLevel: 'info', define: { 'process.env.NODE_ENV': '"production"' } };
await build({ ...common, entryPoints: ['leader-entry.js'], outfile: '../vendor/firebase-leader.js' });
await build({ ...common, entryPoints: ['member-entry.js'], outfile: '../vendor/firebase-member.js' });
