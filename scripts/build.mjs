import esbuild from 'esbuild';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const pkg = JSON.parse(readFileSync(resolve(rootDir, 'package.json'), 'utf8'));

const USERSCRIPT_BANNER = `// ==UserScript==
// @name         OrderTable inline 快速選位助手 (QuickSelect)
// @namespace    https://github.com/En5ui/OrderTable-QuickSelect
// @version      ${pkg.version}
// @description  在 inline 線上訂位頁面的「一鍵填表 (Alt+Q)」正上方新增單次手動觸發「⚡ 快速選位」按鈕，以貼近人類操作節奏依序選取大人／小孩人數、目標日期（支援跨月切換）與優先／備援桌型。絕不自動輪詢刷單或繞過任何驗證。
// @author       En5ui
// @match        https://inline.app/booking/*
// @match        https://*.inline.app/booking/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @updateURL    https://raw.githubusercontent.com/En5ui/OrderTable-QuickSelect/main/src/userscript.user.js
// @downloadURL  https://raw.githubusercontent.com/En5ui/OrderTable-QuickSelect/main/src/userscript.user.js
// @run-at       document-idle
// ==/UserScript==
`;

const watchMode = process.argv.includes('--watch');

/** @type {import('esbuild').BuildOptions} */
const buildOptions = {
  entryPoints: [resolve(rootDir, 'src/index.ts')],
  outfile: resolve(rootDir, 'src/userscript.user.js'),
  bundle: true,
  format: 'iife',
  target: ['chrome110', 'firefox115', 'safari16'],
  charset: 'utf8',
  minify: false,
  legalComments: 'inline',
  banner: {
    js: USERSCRIPT_BANNER,
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
};

if (watchMode) {
  const ctx = await esbuild.context(buildOptions);
  await ctx.watch();
  console.log('[OrderTable-QuickSelect] Watching src/**/*.ts -> src/userscript.user.js ...');
} else {
  await esbuild.build(buildOptions);
  console.log('[OrderTable-QuickSelect] Built src/userscript.user.js successfully.');
}
