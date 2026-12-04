/**
 * 皮肤预览（开发用）：把真实 client.js 的 CSS 和真实 DSH 主题变量拼在一起，
 * SSR 渲染七个阶段，输出浅色/深色两套 HTML 与截图命令。
 *
 *   node scripts/theme-preview.mjs
 *   SDP_PREVIEW_DIR=/tmp/sdp-preview node scripts/theme-preview.mjs
 *
 * DSH 主题 CSS 自动从已安装的 dsh-client-ui-theme 里取；
 * 找不到时用 DSH_UI_THEME 指定该包目录（或它的 lib/client.js）。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import React from 'react';
import { renderToString } from 'react-dom/server';

const repo = path.resolve(import.meta.dirname, '..');
const out = process.env.SDP_PREVIEW_DIR || path.join(repo, 'scripts', '.preview');
const code = fs.readFileSync(path.join(repo, 'client.js'), 'utf8');

/* ---------- 真实 DSH 主题 ---------- */
function themeClientPath() {
  const given = process.env.DSH_UI_THEME;
  const candidates = [];
  if (given) candidates.push(given, path.join(given, 'lib/client.js'));
  candidates.push(
    path.join(os.homedir(), 'dsh-experiment/dsh-rc5/node_modules/@deepseek-ai/dsh-client-ui-theme/lib/client.js'),
    path.join(os.homedir(), '.dsh-v021/node_modules/@deepseek-ai/dsh-client-ui-theme/lib/client.js'),
  );
  const hit = candidates.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } });
  if (!hit) {
    throw new Error('找不到 dsh-client-ui-theme/lib/client.js，请用 DSH_UI_THEME=<包目录> 指定');
  }
  return hit;
}

function dshThemeCss() {
  const src = fs.readFileSync(themeClientPath(), 'utf8');
  // 0.2.2 起是模板字符串（反引号）；旧版本是普通字符串（双引号）。
  const m = /design_platform_css_default\s*=\s*([`"])/.exec(src);
  if (!m) throw new Error('主题包结构变了：找不到 design_platform_css_default');
  const quote = m[1];
  const start = m.index + m[0].length;
  let end = start;
  while (end < src.length) {
    if (src[end] === '\\') { end += 2; continue; }
    if (src[end] === quote) break;
    end += 1;
  }
  return src.slice(start, end)
    .replace(new RegExp('\\\\' + quote, 'g'), quote)
    .replace(/\\n/g, '\n');
}

// DSH 的字体/阴影变量在另一份样式表里；预览时补同样的值，避免 fallback 掩盖问题
const EXTRA_TOKENS = `
body{
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l3);
  --dsw-elevation-stroke: 0 0 0 .5px var(--dsw-elevation-stroke-color);
  --dsw-elevation-soft: var(--dsw-elevation-stroke), 0 4px 16px 0 #00000008, 0 0 24px 0 #00000008;
  --dsw-font-family-brand: "Montserrat", ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Noto Sans CJK SC", sans-serif;
  --dsw-font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Noto Sans CJK SC", sans-serif;
}`;

/* ---------- 插件 CSS ---------- */
function pluginCss() {
  const slice = (marker) => {
    const i = code.indexOf(marker);
    if (i < 0) throw new Error('client.js 结构变了：找不到 ' + marker);
    const start = i + marker.length;
    return code.slice(start, code.indexOf('`;', start));
  };
  return slice('const CSS = `') + '\n' + slice('const CSS_EXTRA = `') + '\n' + slice('const CSS_DSH = `');
}

/* ---------- 加载真实 client.js ---------- */
const store = new Map();
const localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const document = {
  createElement: () => ({ style: {}, textContent: '', setAttribute() {}, appendChild() {}, remove() {}, click() {} }),
  head: { appendChild() {} },
  body: { appendChild() {}, removeChild() {} },
};
let captured = null;
const window = {
  __ModuleLoader__: { load: (def) => { captured = def; } },
  __SDP_TEST__: true,
  addEventListener() {}, removeEventListener() {},
  localStorage, document, navigator: { clipboard: { writeText: async () => {} } },
};
const sandbox = {
  window, document, localStorage, navigator: window.navigator, console,
  setTimeout, clearTimeout, setInterval, clearInterval,
  Blob: class Blob {}, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
  FileReader: class FileReader {}, fetch: async () => { throw new Error('no network'); },
  Math, Date, JSON, String, Number, Array, Object, RegExp, Error, Promise,
};
sandbox.globalThis = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: 'client.js' });
if (!captured) throw new Error('ModuleLoader.load not called');

const plugin = captured.factory((name) => {
  if (name === 'react') return React;
  throw new Error('unexpected require: ' + name);
});
const registered = [];
plugin.apply({
  locale: { register() {}, subscribe() { return () => {}; }, getLocale() { return { locale: 'zh' }; } },
  effect(fn) { return fn(); },
  slots: { inject(name, fn) { fn(); }, register(opts, comp) { const r = { opts, comp }; registered.push(r); return r; } },
  sidebarRightTabs: { register() { return () => {}; } },
});
const main = registered.find((r) => r.opts && r.opts.name === 'main');
const api = window.__SDP_TEST_API__;
const demo = api.demoProject();
demo.id = 'pr_preview';
demo.rev = 1;
api.S.project = demo;
api.S.rev = 1;
api.S.episodeId = demo.episodes[0].id;
api.S.projects = [{ id: demo.id, name: demo.name, rev: 1, episodeCount: 1, assetCount: demo.assets.length }];
api.S.loading = false;
api.S.ready = true;
api.S.hostVersion = '0.20.0';

const theme = dshThemeCss();
const css = pluginCss();
const page = (body, dark) => `<!doctype html>
<html lang="zh"><head><meta charset="utf-8">
<style>${theme}</style>
<style>${css}</style>
<style>${EXTRA_TOKENS}
html,body{height:100%;margin:0}
.sdp-page{height:100%}
</style></head>
<body${dark ? ' data-ds-dark-theme' : ''}>
${body}
</body></html>`;

fs.mkdirSync(out, { recursive: true });
const stages = ['brief', 'bible', 'assets', 'script', 'shots', 'clips', 'final'];
for (const stage of stages) {
  api.S.stage = stage;
  const html = renderToString(React.createElement(main.comp));
  fs.writeFileSync(path.join(out, `${stage}-light.html`), page(html, false));
  if (['assets', 'shots', 'final'].includes(stage)) {
    fs.writeFileSync(path.join(out, `${stage}-dark.html`), page(html, true));
  }
}
// 弹窗：设置 / 管理
api.S.stage = 'assets';
for (const modal of ['settings', 'manage']) {
  api.S.modal = modal;
  const html = renderToString(React.createElement(main.comp));
  fs.writeFileSync(path.join(out, `${modal}-light.html`), page(html, false));
  fs.writeFileSync(path.join(out, `${modal}-dark.html`), page(html, true));
}
console.log('preview →', out);
console.log(`截图示例：chromium-browser --headless=new --no-sandbox --disable-gpu --hide-scrollbars \\
  --window-size=1280,900 --screenshot=shots-light.png file://${path.join(out, 'shots-light.html')}`);
