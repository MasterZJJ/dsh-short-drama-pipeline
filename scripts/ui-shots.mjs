/**
 * 分镜段页截图（开发用）：用真实 client.js + 真实 DSH 主题 + 宿主里的真实项目渲染
 * 「分镜段」页，再交给 chromium 截图，用来核对三栏排版。
 *
 *   node scripts/ui-shots.mjs                     # 取 127.0.0.1:3080 上第一个项目（分镜段页）
 *   SDP_STAGE=script node scripts/ui-shots.mjs     # 换个阶段页截图
 *   SDP_EP_IDX=10 node scripts/ui-shots.mjs        # 选中第 11 集（看集数页签窗口）
 *   SDP_PROJECT=<json 文件> node scripts/ui-shots.mjs
 *   SDP_FILTER=scene SDP_STAGE=assets node scripts/ui-shots.mjs   # 资产库只看某一类
 *   SDP_OPEN=3 SDP_STAGE=assets node scripts/ui-shots.mjs          # 展开第 4 张资产卡的编辑区
 *   SDP_VARIANTS=1 SDP_STAGE=assets node scripts/ui-shots.mjs      # 打开第一张有变体卡的主卡（场景 / 道具）的变体弹窗
 *   SDP_REFPICK=1 node scripts/ui-shots.mjs                        # 分镜段：打开第一张有变体卡的主卡的参考图浮层
 *   SDP_STAGE=assets SDP_MODAL=assetGen node scripts/ui-shots.mjs   # 生成资产卡窗口（0.47，配 SDP_TAB=source|prompt）
 *   SDP_OUT=sdp-tmp/shots.png SDP_W=1630 SDP_H=905 node scripts/ui-shots.mjs
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import React from 'react';
import { renderToString } from 'react-dom/server';
import { BUILTIN_PROMPTS, PROMPT_KEYS, PROMPT_VARS } from '../prompts.js';

const repo = path.resolve(import.meta.dirname, '..');
const out = process.env.SDP_OUT || path.join(repo, 'scripts/.preview/shots-live.png');
const host = process.env.SDP_HOST || 'http://127.0.0.1:3080';
const W = Number(process.env.SDP_W || 1630);
const H = Number(process.env.SDP_H || 905);
const code = fs.readFileSync(path.join(repo, 'client.js'), 'utf8');

function themeClientPath() {
  const given = process.env.DSH_UI_THEME;
  const candidates = [];
  if (given) candidates.push(given, path.join(given, 'lib/client.js'));
  candidates.push(
    path.join(os.homedir(), 'dsh-experiment/dsh-rc5/node_modules/@deepseek-ai/dsh-client-ui-theme/lib/client.js'),
    path.join(os.homedir(), '.dsh-v021/node_modules/@deepseek-ai/dsh-client-ui-theme/lib/client.js'),
  );
  const hit = candidates.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } });
  if (!hit) throw new Error('找不到 dsh-client-ui-theme/lib/client.js，请用 DSH_UI_THEME=<包目录> 指定');
  return hit;
}
function dshThemeCss() {
  const src = fs.readFileSync(themeClientPath(), 'utf8');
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
const EXTRA_TOKENS = `
body{
  --dsw-elevation-stroke-color: var(--dsw-alias-border-l3);
  --dsw-elevation-stroke: 0 0 0 .5px var(--dsw-elevation-stroke-color);
  --dsw-elevation-soft: var(--dsw-elevation-stroke), 0 4px 16px 0 #00000008, 0 0 24px 0 #00000008;
  --dsw-font-family-brand: "Montserrat", ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Noto Sans CJK SC", sans-serif;
  --dsw-font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Noto Sans CJK SC", sans-serif;
}`;
function pluginCss() {
  const slice = (marker) => {
    const i = code.indexOf(marker);
    if (i < 0) throw new Error('client.js 结构变了：找不到 ' + marker);
    const start = i + marker.length;
    return code.slice(start, code.indexOf('`;', start));
  };
  return slice('const CSS = `') + '\n' + slice('const CSS_EXTRA = `') + '\n' + slice('const CSS_DSH = `');
}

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

async function loadProject() {
  if (process.env.SDP_PROJECT) {
    const parsed = JSON.parse(fs.readFileSync(process.env.SDP_PROJECT, 'utf8'));
    return parsed.project || parsed;
  }
  const list = await fetch(host + '/short-drama-pipeline/api/rpc', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method: 'projectsList', args: {} }),
  }).then((r) => r.json());
  const projects = (list && (list.projects || list)) || [];
  const id = process.env.SDP_ID || (projects[0] && projects[0].id);
  if (!id) throw new Error('宿主里没有项目');
  const r = await fetch(host + '/short-drama-pipeline/api/rpc', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ method: 'projectGet', args: { id } }),
  }).then((x) => x.json());
  return r.project;
}

const demo = await loadProject();
const eps = demo.episodes || [];
const epIdx = Number(process.env.SDP_EP_IDX);
const ep = (Number.isFinite(epIdx) && eps[epIdx]) || eps.find((e) => e.shots.length) || eps[0];
api.S.project = demo;
api.S.rev = demo.rev || 1;
api.S.episodeId = ep.id;
api.S.projects = [{ id: demo.id, name: demo.name, rev: demo.rev || 1, episodeCount: demo.episodes.length, assetCount: demo.assets.length }];
api.S.loading = false;
api.S.ready = true;
api.S.hostVersion = process.env.SDP_VERSION
  || JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).version;
api.S.stage = process.env.SDP_STAGE || 'shots';
if (process.env.SDP_FILTER) api.S.assetFilter = process.env.SDP_FILTER;
if (process.env.SDP_OPEN) {
  const open = demo.assets[Number(process.env.SDP_OPEN)];
  if (open) api.S.assetOpen = open.id;
}
if (process.env.SDP_REFPICK) {
  const hasVariant = (a) => demo.assets.some((b) => (b.kind === 'variant' || b.kind === 'angle') && b.parentId === a.id);
  const parent = demo.assets.find((a) => (a.kind === 'scene' || a.kind === 'prop' || a.kind === 'character') && hasVariant(a));
  const firstShot = ep.shots[0];
  if (parent && firstShot) {
    api.S.refPick = {
      shotId: firstShot.id, parentId: parent.id,
      rect: { left: 840, top: 560, right: 1040, bottom: 600, width: 200, height: 40 },
    };
  }
}
if (process.env.SDP_VARIANTS) {
  const hasVariant = (a) => demo.assets.some((b) => (b.kind === 'variant' || b.kind === 'angle') && b.parentId === a.id);
  const parent = demo.assets.find((a) => (a.kind === 'scene' || a.kind === 'prop' || a.kind === 'character') && hasVariant(a))
    || demo.assets.find((a) => a.kind === 'character')
    || demo.assets.find((a) => a.kind === 'prop')
    || demo.assets.find((a) => a.kind === 'scene');
  if (parent) { api.S.modal = 'variants'; api.S.variantFor = parent.id; }
}
// SDP_MODAL=screenplayGen / briefGen / bibleGen / assetGen / scriptGen：拍生成窗口（0.45 / 0.46 / 0.47 / 0.48）。提示词由宿主 promptsGet 提供。
if (process.env.SDP_MODAL) {
  api.S.modal = process.env.SDP_MODAL;
  if (['screenplayGen', 'briefGen', 'bibleGen', 'assetGen', 'scriptGen'].indexOf(process.env.SDP_MODAL) >= 0) {
    try {
      const pr = await fetch(host + '/short-drama-pipeline/api/rpc', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ method: 'promptsGet', args: {} }),
      }).then((r) => {
        if (!r.ok) throw new Error('promptsGet ' + r.status);
        return r.json();
      });
      api.S.prompts = {
        prompts: pr.prompts || {}, defaults: pr.defaults || {},
        placeholders: pr.placeholders || {}, keys: pr.keys || [],
      };
    } catch {
      // 宿主要求登录时拿不到提示词：退回插件内置默认，截图照样能拍。
      api.S.prompts = {
        prompts: {}, defaults: BUILTIN_PROMPTS,
        placeholders: PROMPT_VARS, keys: PROMPT_KEYS,
      };
    }
  }
  // SDP_TAB=source 拍素材页（briefGen / bibleGen / assetGen / scriptGen）。
  if (process.env.SDP_TAB) {
    api.S.spGenTab = process.env.SDP_TAB;
    api.S.genTabBrief = process.env.SDP_TAB;
    api.S.genTabBible = process.env.SDP_TAB;
    api.S.genTabAsset = process.env.SDP_TAB;
    api.S.genTabScript = process.env.SDP_TAB;
  }
}

const html = renderToString(React.createElement(main.comp));
// SDP_REFPICK 的浮层在 SSR 里没有真实的点击坐标：截图前按 chip 的实际位置摆好，
// 这样看到的就是浏览器里点开时的样子（浮层贴 chip、下方不够高就翻上去）。
const refPickFix = process.env.SDP_REFPICK ? `<script>
(() => {
  const pop = document.querySelector('.sdp-refpop');
  const chip = document.querySelector('.sdp-refchip.has-var');
  if (!pop || !chip) return;
  const r = chip.getBoundingClientRect();
  const w = pop.offsetWidth || 340;
  pop.style.left = Math.max(12, Math.min(r.left, window.innerWidth - w - 12)) + 'px';
  const above = ${process.env.SDP_REFPICK_ABOVE ? 'true' : '(window.innerHeight - r.bottom < 320 && r.top > 340)'};
  if (above) {
    pop.style.top = 'auto';
    pop.style.bottom = (window.innerHeight - r.top + 8) + 'px';
  } else {
    pop.style.bottom = 'auto';
    pop.style.top = (r.bottom + 8) + 'px';
  }
})();
</script>` : '';
const probe = process.env.SDP_MEASURE ? `<script>
(() => {
  const out = {};
  const sel = ['.sdp-shotsw', '.sdp-shotsw-main', '.sdp-shot', '.sdp-shot-body',
    '.sdp-refpick', '.sdp-shotrail', '.sdp-shotrail-list', '.sdp-shot-params', '.sdp-shot-toolbar'];
  for (const q of sel) {
    const el = document.querySelector(q);
    if (!el) { out[q] = 'missing'; continue; }
    out[q] = { w: el.clientWidth, sw: el.scrollWidth, h: el.clientHeight, sh: el.scrollHeight };
  }
  const rows = [...document.querySelectorAll('.sdp-shotrail-row')].map((r) => {
    const g = (q) => { const e = r.querySelector(q); return e ? Math.round(e.getBoundingClientRect().left) : null; };
    return { dur: g('.sdp-shotrail-dur'), state: g('.sdp-shotrail-state'), name: g('.sdp-shotrail-name'), h: Math.round(r.getBoundingClientRect().height) };
  });
  out.rows = rows;
  document.documentElement.setAttribute('data-measure', JSON.stringify(out));
})();
</script>` : '';
const page = `<!doctype html>
<html lang="zh"><head><meta charset="utf-8">
<base href="${host}/">
<style>${dshThemeCss()}</style>
<style>${pluginCss()}</style>
<style>${EXTRA_TOKENS}
html,body{height:100%;margin:0}
.sdp-page{height:100%}
</style></head>
<body${process.env.SDP_DARK ? ' data-ds-dark-theme' : ''}>${html}${refPickFix}${probe}</body></html>`;

fs.mkdirSync(path.dirname(out), { recursive: true });
const htmlPath = out.replace(/\.png$/, '.html');
fs.writeFileSync(htmlPath, page);
const browser = process.env.SDP_CHROMIUM || 'chromium-browser';
execFileSync(browser, [
  '--headless=new', '--no-sandbox', '--disable-gpu', ...(process.env.SDP_SCROLLBARS ? [] : ['--hide-scrollbars']),
  `--window-size=${W},${H}`, `--screenshot=${out}`, 'file://' + htmlPath,
], { stdio: 'inherit' });
console.log((process.env.SDP_STAGE || 'shots') + ' →', out);
