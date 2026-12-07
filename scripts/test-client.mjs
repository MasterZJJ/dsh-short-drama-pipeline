/**
 * Client smoke test: load the real Client bundle in a VM, register the panel, then
 * server-render every stage, the modals, bible binding, lightbox and audio in zh/en.
 */
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import React from 'react';
import { renderToString } from 'react-dom/server';

const clientPath = path.resolve(process.argv[2] || '../client.js');
const code = fs.readFileSync(clientPath, 'utf8');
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
  FileReader: class FileReader {}, fetch: async () => { throw new Error('no network in smoke'); },
  Math, Date, JSON, String, Number, Array, Object, RegExp, Error, Promise,
};
sandbox.globalThis = sandbox;
sandbox.self = sandbox;
vm.createContext(sandbox);
vm.runInContext(code, sandbox, { filename: clientPath });
if (!captured) throw new Error('ModuleLoader.load not called');

// 0.26：SSR 没有 DOM，但 React 元素就是普通对象——拦下 createElement 把元素树留下来，
// 需要验证点击行为时直接调元素的 onClick（事件参数自己造），不需要 jsdom。
const elementLog = [];
const ReactCapture = {
  ...React,
  createElement: (...args) => {
    const el = React.createElement(...args);
    elementLog.push(el);
    return el;
  },
};
const plugin = captured.factory((name) => {
  if (name === 'react') return ReactCapture;
  throw new Error('unexpected require: ' + name);
});
const registered = [];
const ctx = {
  locale: {
    register() {}, subscribe() { return () => {}; },
    getLocale() { return { locale: 'zh' }; },
  },
  effect(fn) { return fn(); },
  slots: { inject(name, fn) { fn(); }, register(opts, comp) { const r = { opts, comp }; registered.push(r); return r; } },
  sidebarRightTabs: { register() { return () => {}; } },
};
plugin.apply(ctx);
const main = registered.find((r) => r.opts && r.opts.name === 'main');
if (!main) throw new Error('main slot missing');
if (!registered.some((r) => r.opts && r.opts.id === 'short-drama-pipeline')) throw new Error('sidebar entry missing');

const api = window.__SDP_TEST_API__;
if (!api) throw new Error('test API missing');
const demo = api.demoProject();
demo.id = 'pr_smoke';
demo.rev = 1;
api.S.project = demo;
api.S.rev = 1;
api.S.episodeId = demo.episodes[0].id;
api.S.projects = [{ id: demo.id, name: demo.name, rev: 1, episodeCount: 1, assetCount: demo.assets.length }];
api.S.loading = false;
api.S.ready = true;
api.S.stage = 'brief';
// 0.33 画风预设：导入小说 / 立项 / 提示词设置共用的那一组（真实运行时由 stylesGet 拉取）
api.S.styles = {
  presets: [{ id: 'cinematic-real', name: '电影级写实', prompt: '35mm 质感，低饱和冷调。' }],
  defaults: [{ id: 'cinematic-real', name: '电影级写实', prompt: '35mm 质感，低饱和冷调。' }],
};

// v0.4.1: storyboard asset kind + shot link
const boardId = 'as_board';
demo.assets.push({
  id: boardId, kind: 'storyboard', name: '第1段 分镜', aspect: '9:16', refId: '',
  prompt: 'Storyboard frame, low angle.', negative: '', status: 'done', origin: 'manual',
  imageFile: 'board.png', imageMime: 'image/png', imageUrl: '/short-drama-pipeline/api/file?projectId=pr_smoke&file=board.png',
  audioFile: '', audioMime: '', voice: '', ttsText: '', source: null,
  createdAt: Date.now(), updatedAt: Date.now(),
});
demo.episodes[0].shots[0].storyboardIds = [boardId];
// 悬浮分镜坞：给第一段一个已生成视频，验证右侧成片区与下载链接
demo.episodes[0].shots[0].videoFile = 'sdp-shot-video.mp4';
demo.episodes[0].shots[0].videoUrl = '/short-drama-pipeline/api/file?projectId=pr_smoke&file=sdp-shot-video.mp4';

function render(label) {
  const html = renderToString(React.createElement(main.comp));
  if (!html.includes('sdp-page')) throw new Error(label + ': page root missing');
  if (html.length < 1500) throw new Error(label + ': suspicious render ' + html.length);
  console.log('rendered', label.padEnd(16), html.length, 'chars');
  return html;
}

for (const stage of ['screenplay', 'brief', 'bible', 'assets', 'script', 'shots', 'final']) {
  api.S.stage = stage;
  const stageHtml = render('stage ' + stage);
  // 0.21：阶段检查模块整体移除——任何阶段页都不再出现检查卡与「完成本阶段并继续」
  for (const gone of ['本阶段检查', '完成本阶段并继续', 'sdp-checks', 'sdp-headrow', 'sdp-progresschip', 'sdp-h1', 'sdp-lede']) {
    if (stageHtml.includes(gone)) throw new Error(stage + ' must not render ' + gone);
  }
  // 阶段页没有大标题，但读屏要能读到页面名
  if (!stageHtml.includes('sdp-sr-only')) throw new Error(stage + ' must keep a screen-reader heading');
}

// 0.39：剧本页——整本 Markdown 直接可编辑，也能切预览；空态给生成入口。
api.S.stage = 'screenplay';
const spEdit = render('stage screenplay');
if (!spEdit.includes('《门缝里的字条》剧本')) throw new Error('screenplay text must render');
if (!spEdit.includes('sdp-md-src')) throw new Error('screenplay editor missing');
if (!spEdit.includes('重新生成')) throw new Error('screenplay regenerate action missing');
api.S.spMode = 'preview';
const spPreview = render('stage screenplay preview');
if (!spPreview.includes('class="sdp-md"') || !spPreview.includes('第1场')) throw new Error('screenplay preview missing');
api.S.spMode = 'edit';
const spText = api.S.project.screenplay.text;
api.S.project.screenplay.text = '';
const spEmpty = render('stage screenplay empty');
if (!spEmpty.includes('生成整本剧本')) throw new Error('screenplay empty state missing');
api.S.project.screenplay.text = spText;

api.S.stage = 'shots';
const shotsBoard = render('shots params');
for (const label of ['时长（秒）', '比例', '分辨率', '参考提示词', '参考图', '参考音色', 'AI 翻译']) {
  if (!shotsBoard.includes(label)) throw new Error('shot field missing: ' + label);
}
if (!shotsBoard.includes('sdp-refchip-kind')) throw new Error('reference picker missing kind tags');
if (!shotsBoard.includes('sdp-refchip-kind">分镜</')) throw new Error('storyboard refs must be tagged 分镜');
if (shotsBoard.includes('六字段正文') || shotsBoard.includes('六字段') || shotsBoard.includes('sdp-six')) {
  throw new Error('six-field editor must be gone');
}
if (shotsBoard.includes('sdp-compose-bar') || shotsBoard.includes('主体（人物 / 场景 / 道具）')) {
  throw new Error('compose module must be gone');
}
if (shotsBoard.includes('分镜资产')) throw new Error('storyboard selector must be gone');
// 0.20：分镜段页去掉统计条 / 加段按钮 / 外层卡片框 / 阶段检查
for (const gone of ['sdp-stats', 'sdp-card', '本阶段检查', '完成本阶段并继续', '加一段']) {
  if (shotsBoard.includes(gone)) throw new Error('shots page must not render ' + gone);
}
if (!shotsBoard.includes('>视频</span>')) throw new Error('shot header must use text status badges');
for (const label of ['分镜列表', '视频生成', '成片预览', '下载', '重生成', '上移', '下移']) {
  if (!shotsBoard.includes(label)) throw new Error('shot dock missing: ' + label);
}
if (!/download="[^"]*\.mp4"/.test(shotsBoard)) throw new Error('dock download link missing');
if (!shotsBoard.includes('sdp-shotrail is-left') || !shotsBoard.includes('sdp-shotrail is-right')) throw new Error('side rails missing');
if (!shotsBoard.includes('sdp-shotsw')) throw new Error('three-column shots layout missing');
if ((shotsBoard.match(/class="sdp-shot"/g) || []).length !== 1) throw new Error('main column must render only the selected shot card');
if (!shotsBoard.includes('sdp-shotrail-dur')) throw new Error('shot list must show duration');
if (!shotsBoard.includes('sdp-shotrail-move')) throw new Error('shot list must offer move up/down');
// 0.21 排版统一：列表每行同一套网格（无缩略图也占位），参数是「字段名 + 控件」一行
if (!shotsBoard.includes('sdp-shotrail-main')) throw new Error('shot rail rows must use the unified grid');
const shotCount = demo.episodes[0].shots.length;
if ((shotsBoard.match(/sdp-shotrail-thumb/g) || []).length !== shotCount) {
  throw new Error('every shot row must keep a thumbnail slot (even without a video)');
}
// 0.27：段参数（时长 / 比例 / 分辨率）搬进段头，跟标题同一行靠右；正文里不再有参数行。
if (shotsBoard.includes('sdp-shot-params') || shotsBoard.includes('class="sdp-field is-inline"')) {
  throw new Error('shot params must live in the header, not in the body');
}
if (!shotsBoard.includes('sdp-shot-headtools')) throw new Error('shot header must carry the param group');
if ((shotsBoard.match(/class="sdp-shot-param"/g) || []).length !== 3) throw new Error('three header params expected');
for (const label of ['时长', '比例', '分辨率']) {
  if (!shotsBoard.includes('sdp-shot-param-label">' + label + '<')) throw new Error('header param label missing: ' + label);
}
if (shotsBoard.includes('sdp-shot-param-label">时长（秒）')) throw new Error('header duration label must be short');

if (!shotsBoard.includes('sdp-shot-headmain')) throw new Error('shot header must keep a clickable title area');
// 头部时长/比例/分辨率是控件（不是只读文字），跟随设定集的选项要给短标签，别把标题行挤爆。
if (!/sdp-shot-param[\s\S]*?<input[^>]*value="8"/.test(shotsBoard)) throw new Error('header duration must be an input');
if (!shotsBoard.includes('跟随 9:16')) throw new Error('header aspect must use the short follow label');
if (!/sdp-shot-param[\s\S]*?<select[^>]*aria-label="分辨率"/.test(shotsBoard)) throw new Error('header resolution must be a select');
// 0.28：段头不再承担「点标题栏收起 / 展开」，正文始终渲染。
const headToolsEl = elementLog.find((el) => el && el.props && el.props.className === 'sdp-shot-headtools');
if (!headToolsEl || typeof headToolsEl.props.onClick !== 'function') throw new Error('header tools must swallow clicks');
let headStopped = false;
headToolsEl.props.onClick({ stopPropagation: () => { headStopped = true; } });
if (!headStopped) throw new Error('header tools must call stopPropagation');
const headEl = elementLog.find((el) => el && el.props && el.props.className === 'sdp-shot-head');
if (!headEl) throw new Error('shot header missing');
if (typeof headEl.props.onClick === 'function') throw new Error('clicking the shot header must not collapse the card');
if (shotsBoard.includes('sdp-shot-chev')) throw new Error('collapse chevron must be gone');
if (!shotsBoard.includes('sdp-shot-body')) throw new Error('shot body must always render');
if (!shotsBoard.includes('第 6 步 / 共 7 步')) throw new Error('stage counter must use the real stage count');
if (shotsBoard.includes('class="sdp-dock')) throw new Error('old floating dock must be gone');
api.S.jobs = [{ id: 'job_dock', kind: 'video', targetId: demo.episodes[0].shots[0].id, status: 'running', progress: 0.42, message: '准备参考图' }];
const shotsRun = render('shots dock running');
if (!shotsRun.includes('42%')) throw new Error('dock progress percent missing');
if (!shotsRun.includes('准备参考图')) throw new Error('dock job message missing');
if (!shotsRun.includes('生成中')) throw new Error('dock running label missing');
api.S.jobs = [];
if (!api.shotAspect(demo, demo.episodes[0].shots[0])) throw new Error('shotAspect helper missing');

// 0.21：脚本导入整体下线（顶栏按钮、弹窗、TXT / 管理 按钮都不再渲染）
if (shotsBoard.includes('脚本导入')) throw new Error('script import button must be gone');
if (shotsBoard.includes('>TXT<')) throw new Error('top-bar TXT must be gone');
if (shotsBoard.includes('>管理<')) throw new Error('top-bar manage button must be gone');
if (!shotsBoard.includes('rows="22"')) throw new Error('prompt textarea must be 22 rows');
// 0.21：参考提示词框下面不再有说明行；页面底部不再有 dataLocal 脚注
if (shotsBoard.includes('导入时整段原文保留')) throw new Error('prompt hint line must be gone');
if (shotsBoard.includes('sdp-footnote')) throw new Error('page footnote must be gone');
if ((shotsBoard.match(/数据存在宿主机的项目目录/g) || []).length !== 1) throw new Error('dataLocal must stay only in the left rail');
if (!shotsBoard.includes('跟随 9:16')) throw new Error('default ratio must follow the project');
// 0.21：集数页签只显示当前集前后各 2 集（最多 5 个）
const manyEps = Array.from({ length: 23 }, (_, i) => ({ id: 'epx' + i, title: '第' + (i + 1) + '集' }));
const winOf = (i) => api.episodeTabWindow(manyEps, 'epx' + i).map((e) => e.id).join(',');
if (api.episodeTabWindow(manyEps, 'epx0').length !== 5) throw new Error('tab window must be 5');
if (winOf(0) !== 'epx0,epx1,epx2,epx3,epx4') throw new Error('tab window start: ' + winOf(0));
if (winOf(10) !== 'epx8,epx9,epx10,epx11,epx12') throw new Error('tab window middle: ' + winOf(10));
if (winOf(22) !== 'epx18,epx19,epx20,epx21,epx22') throw new Error('tab window end: ' + winOf(22));
if (api.episodeTabWindow(manyEps.slice(0, 3), 'epx1').length !== 3) throw new Error('short list must show all');
if (!api.episodeTabWindow(manyEps, 'nope').length) throw new Error('tab window must fall back to the first episode');
if (api.shotRefIds({ refIds: ['a', 'b'] }).join(',') !== 'a,b') throw new Error('shotRefIds order lost');
if (api.shotVoiceIds({ voiceIds: ['v1', 'v2'] }).length !== 2) throw new Error('shotVoiceIds helper missing');

// 0.5.0 自念段：提示词里出现 <d>…</d> 时切到「模型自念 + 音色参考」
demo.assets.push({
  id: 'as_voiceref', kind: 'voice', name: '林小满·声纹参考', aspect: '9:16', refId: '',
  prompt: '中低音，气声多。', negative: '', status: 'done', origin: 'generated',
  imageFile: '', imageMime: '', audioFile: 'ref.mp3', audioMime: 'audio/mpeg',
  voice: '', ttsText: '今天回来得晚了。', source: null, createdAt: Date.now(), updatedAt: Date.now(),
});
const shot0 = demo.episodes[0].shots[0];
shot0.videoPrompt = 'Night interior.\n(S1) says: <d>[Chinese] 妈？</d>';
shot0.voiceId = 'as_voiceref';
const voicedHtml = render('shots voiced');
if (!voicedHtml.includes('模型自念')) throw new Error('voiced badge missing');
if (!voicedHtml.includes('参考音色')) throw new Error('voice field missing');
if (!voicedHtml.includes('林小满·声纹参考')) throw new Error('voice card option missing');
shot0.videoPrompt = 'Storyboard frame, low angle.';
shot0.voiceId = '';
shot0.voiceIds = [];

// 分镜提示词：只渲染一个正文编辑框，值就是 videoPrompt
shot0.videoPrompt = 'subject_definitions:\n<Subject 1> 是 林小满。\n\ndetailed_description:\n[Shot 1] 她回头。<d>[Chinese] 妈？</d>';
const promptHtml = render('shots prompt body');
if (!promptHtml.includes('subject_definitions')) throw new Error('prompt body not rendered in the textarea');
if (!promptHtml.includes('[Shot 1] 她回头。')) throw new Error('prompt body content missing');
if (promptHtml.includes('六字段') || promptHtml.includes('按原文重拆') || promptHtml.includes('清空六块')) {
  throw new Error('six-field actions must be gone');
}
if (typeof api.composeShotPrompt === 'function' || typeof api.extractSixDialogue === 'function') {
  throw new Error('six-field helpers must be gone from the client export');
}
if (api.shotPromptText(shot0) !== shot0.videoPrompt) throw new Error('shotPromptText must return videoPrompt verbatim');
console.log('single prompt body ok');
shot0.videoPrompt = 'Storyboard frame, low angle.';

// batch plan: only missing + prompt-ready assets
const bp1 = api.assetBatchPlan([{ id: 'x', kind: 'character', prompt: 'p', imageFile: '' }], false);
if (bp1.pending !== 1 || bp1.todo.length !== 1) throw new Error('batch plan missing asset');
const bp2 = api.assetBatchPlan([{ id: 'x', kind: 'character', prompt: 'p', imageFile: 'a.png' }], false);
if (bp2.pending !== 0 || bp2.todo.length !== 0) throw new Error('batch plan must skip existing media');
const bp3 = api.assetBatchPlan([{ id: 'x', kind: 'character', prompt: '' }], false);
if (bp3.pending !== 0 || bp3.blocked !== 1) throw new Error('batch plan must block empty prompt');
const bp4 = api.assetBatchPlan([{ id: 'x', kind: 'voice', prompt: '', ttsText: 'hi', audioFile: '' }], false);
if (bp4.pending !== 1) throw new Error('batch plan must accept ttsText');
const bp5 = api.assetBatchPlan([{ id: 'x', kind: 'character', prompt: 'p', imageFile: 'a.png' }], true);
if (bp5.pending !== 1) throw new Error('force batch plan must include existing media');
const bp6 = api.assetBatchPlan([
  { id: 's', kind: 'storyboard', prompt: 'p', imageFile: '' },
  { id: 'o', kind: 'other', prompt: 'p', imageFile: '' },
], false);
if (bp6.pending !== 0 || bp6.todo.length !== 0) throw new Error('batch must skip storyboard/other kinds');
const bp7 = api.assetBatchPlan([
  { id: 'c', kind: 'character', prompt: 'p', imageFile: '' },
  { id: 's', kind: 'storyboard', prompt: 'p', imageFile: '' },
], false);
if (bp7.pending !== 1 || bp7.todo.length !== 1) throw new Error('batch must keep only character/scene/prop/voice');

// v0.4.5: 资产编辑器里的参考图选择
api.S.stage = 'assets';
demo.assets[2].imageFile = 'hall.png';
api.S.assetOpen = demo.assets[0].id;
const refUi = render('assets refs');
if (!refUi.includes('sdp-refpick')) throw new Error('reference picker missing');
if (!refUi.includes('参考图')) throw new Error('reference label missing');
if (!refUi.includes('上传参考图')) throw new Error('reference upload chip missing');
demo.assets[0].refIds = [demo.assets[2].id];
const refOn = render('assets refs on');
if (!refOn.includes('sdp-refchip is-on')) throw new Error('selected reference must be highlighted');

// v0.9.4: 声音卡编辑不带参考图（也没有「上传参考图」），上传按钮说的是音频
demo.assets[6].audioFile = 'demo.mp3';
api.S.assetOpen = demo.assets[6].id; // demo 第 7 张是声音卡
const voiceEditor = render('assets voice editor');
if (voiceEditor.includes('sdp-refpick')) throw new Error('voice card must not offer reference images');
if (voiceEditor.includes('上传参考图')) throw new Error('voice card must not offer reference upload');
if (!voiceEditor.includes('声音卡不需要参考图')) throw new Error('voice no-ref hint missing');
if (!voiceEditor.includes('上传音频')) throw new Error('voice card upload label must say audio');
if (voiceEditor.includes('负面提示词')) throw new Error('voice card must not show a negative prompt');
if (!voiceEditor.includes('重生成语音')) throw new Error('voice card with audio must offer regenerate');

// v0.9.4: 已有素材的卡提供「重新生成」，不是只能看不能改
demo.assets[0].imageFile = 'demo.png';
api.S.assetOpen = demo.assets[0].id; // 人物卡，已有图
const imageEditor = render('assets image regenerate');
if (!imageEditor.includes('重新生成')) throw new Error('image card must offer regenerate');
if (!imageEditor.includes('替换图片')) throw new Error('image card replace label missing');
if (!imageEditor.includes('上传参考图')) throw new Error('image card must keep the reference upload chip');
demo.assets[6].audioFile = '';

api.S.stage = 'bible';
const bibleHtml = render('stage bible bind');
if (!bibleHtml.includes('sdp-bindrow')) throw new Error('bible bind row missing');
if (!bibleHtml.includes('绑定资产')) throw new Error('bind label missing');

api.S.stage = 'assets';
demo.assets[0].imageFile = 'demo.png';
demo.assets[6].audioFile = 'demo.mp3';
demo.assets[0].aspect = '9:16';
const assetHtml = render('stage assets media');
if (!assetHtml.includes('sdp-thumb-ratio')) throw new Error('asset ratio badge missing');
// v0.9.5: 素材时间戳（让「重新生成」有可见证据）
demo.assets[0].imageAt = Date.now();
demo.assets[6].audioAt = Date.now();
const stamped = render('stage assets stamps');
if (!stamped.includes('🖼')) throw new Error('image stamp missing');
if (!stamped.includes('🎙')) throw new Error('audio stamp missing');
if (!/\d{2}:\d{2}:\d{2}/.test(stamped)) throw new Error('stamp must be HH:MM:SS');
// 2026-11-24：操作改图标按钮，和时间戳同一行靠右；删除收进卡片右上角、悬停才出现。
if (!assetHtml.includes('sdp-acard-meta')) throw new Error('asset meta row missing');
if (!assetHtml.includes('sdp-acard-tools')) throw new Error('asset icon tools missing');
if (!assetHtml.includes('sdp-acard-del')) throw new Error('asset delete overlay missing');
if (assetHtml.includes('sdp-acard-actions')) throw new Error('old asset action row must be gone');
if (assetHtml.includes('>放大查看<')) throw new Error('view-large text button must be gone (thumb click opens it)');
if (assetHtml.includes('>重新生成<') || assetHtml.includes('>AI 补提示词<')) throw new Error('asset tools must be icons, not text buttons');
if ((assetHtml.match(/sdp-acard-tool/g) || []).length < 3) throw new Error('asset card must render icon tools');
if (!/title="重新生成"/.test(assetHtml)) throw new Error('icon tool must keep its label in title');
if (!/\.sdp-acard:hover \.sdp-acard-del/.test(code)) throw new Error('delete must be hover-revealed');
if (!/@media \(hover:none\)/.test(code)) throw new Error('touch fallback for delete missing');
if (!stamped.includes('sdp-acard-meta')) throw new Error('stamp row must host the icon tools');
if (!assetHtml.includes('分镜')) throw new Error('storyboard asset filter/kind missing');
if (!assetHtml.includes('一键生成全部')) throw new Error('generate-all button missing');
if (!assetHtml.includes('全部重生成')) throw new Error('regenerate-all button missing');
if (!assetHtml.includes('<audio')) throw new Error('asset audio player missing');

// 0.24：变体卡（kind=variant + parentId；场景 = 角度，道具 = 角度 / 状态）
const sceneCard = demo.assets.find((a) => a.kind === 'scene');
const propCard = demo.assets.find((a) => a.kind === 'prop');
const charCard = demo.assets.find((a) => a.kind === 'character');
if (!sceneCard || !propCard || !charCard) throw new Error('demo scene/prop/character asset missing');
const mkVar = (id, parent, name, createdAt, kind) => ({
  id, kind: kind || 'variant', parentId: parent.id, name, aspect: parent.aspect || demo.brief.aspect, refId: '',
  prompt: 'Same set / same prop, different angle or state.', negative: '', status: 'todo', origin: 'manual',
  imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null,
  refIds: [], refFiles: [], createdAt, updatedAt: createdAt,
});
const sceneVarId = 'as_var_scene1';
const legacyVarId = 'as_var_legacy';
const propVarId = 'as_var_prop1';
const charVarId = 'as_var_char1';
demo.assets.push(mkVar(sceneVarId, sceneCard, '门厅 · 反打', Date.now()));
demo.assets.push(Object.assign(mkVar(legacyVarId, sceneCard, '门厅 · 俯视', Date.now() + 2), { kind: 'angle' }));
demo.assets.push(mkVar(propVarId, propCard, '字条 · 摊开', Date.now() + 4));
demo.assets.push(mkVar(charVarId, charCard, '林小满 · 微笑', Date.now() + 6));
if (api.assetCodeMap(demo.assets)[sceneVarId] !== '角1') throw new Error('scene variant code must be 角1');
if (api.assetCodeMap(demo.assets)[legacyVarId] !== '角2') throw new Error('legacy angle code must be 角2');
if (api.assetCodeMap(demo.assets)[propVarId] !== '变1') throw new Error('prop variant code must be 变1');
if (api.assetCodeMap(demo.assets)[charVarId] !== '变1') throw new Error('character variant code must be 变1 (per parent)');
if (api.cardVariants(demo, sceneCard.id).length !== 2) throw new Error('cardVariants must list scene variants');
if (api.cardVariants(demo, propCard.id).length !== 1) throw new Error('cardVariants must list prop variants');
if (api.cardVariants(demo, charCard.id).length !== 1) throw new Error('cardVariants must list character variants');
if (api.topAssets(demo).some((a) => a.id === sceneVarId)) throw new Error('topAssets must exclude variant cards');
if (api.isVariantAsset({ kind: 'angle' }) !== true) throw new Error('legacy angle must count as a variant');
api.S.assetOpen = '';
api.S.stage = 'assets';
const varList = render('stage assets variants');
if (varList.includes('门厅 · 反打')) throw new Error('variant card must stay out of the asset library grid');
if (!varList.includes('sdp-variantbtn')) throw new Error('scene / prop cards must offer the variant dialog button');
if (!/角度素材（2）/.test(varList)) throw new Error('scene variant button must show its count');
if (!/角度 \/ 状态（1）/.test(varList)) throw new Error('prop variant button must show its count');
if (!/表情 \/ 造型（1）/.test(varList)) throw new Error('character variant button must show its count');
if (!varList.includes('· ' + api.topAssets(demo).length + ' 张')) throw new Error('asset count must exclude variant cards');
// 场景弹窗
api.S.modal = 'variants';
api.S.variantFor = sceneCard.id;
const sceneVarModal = render('scene variant modal');
const sceneModalPart = sceneVarModal.slice(sceneVarModal.indexOf('sdp-modal'));
if (!sceneModalPart.includes('sdp-variantbar')) throw new Error('variant modal toolbar missing');
if (!sceneModalPart.includes('门厅 · 反打')) throw new Error('variant modal must list scene variants');
if (!sceneModalPart.includes('角1')) throw new Error('variant modal must show 角N codes');
if (!sceneModalPart.includes('新建变体卡')) throw new Error('variant modal must offer 新建变体卡');
if (!sceneModalPart.includes('角度素材')) throw new Error('scene variant modal title missing');
if (sceneModalPart.includes('sdp-variantbtn')) throw new Error('variant cards must not nest the variant button');
// 道具弹窗
api.S.variantFor = propCard.id;
const propVarModal = render('prop variant modal');
const propModalPart = propVarModal.slice(propVarModal.indexOf('sdp-modal'));
if (!propModalPart.includes('角度与状态')) throw new Error('prop variant modal title missing');
if (!propModalPart.includes('字条 · 摊开')) throw new Error('prop variant modal must list prop variants');
if (!propModalPart.includes('变1')) throw new Error('prop variant code 变1 missing');
if (!propModalPart.includes('合上')) throw new Error('prop variant hint must mention states');
// 角色弹窗
api.S.variantFor = charCard.id;
const charVarModal = render('character variant modal');
const charModalPart = charVarModal.slice(charVarModal.indexOf('sdp-modal'));
if (!charModalPart.includes('表情与造型')) throw new Error('character variant modal title missing');
if (!charModalPart.includes('林小满 · 微笑')) throw new Error('character variant modal must list character variants');
if (!charModalPart.includes('变1')) throw new Error('character variant code 变1 missing');
if (!charModalPart.includes('表情')) throw new Error('character variant hint must mention expressions');
// 编辑区：类型只读 + 父卡提示（场景 / 道具 / 角色各一套）
api.S.variantFor = propCard.id;
api.S.assetOpen = propVarId;
const propVarEditor = render('prop variant editor');
const propEditorPart = propVarEditor.slice(propVarEditor.indexOf('sdp-modal'));
if (!propEditorPart.includes('sdp-staticfield')) throw new Error('variant kind must be locked');
if (propEditorPart.includes('绑定设定集条目')) throw new Error('variant cards do not bind bible entries');
if (!propEditorPart.includes('变体素材（角度 / 状态）')) throw new Error('prop variant editor must name its parent');
api.S.variantFor = sceneCard.id;
api.S.assetOpen = sceneVarId;
const sceneVarEditor = render('scene variant editor');
const sceneEditorPart = sceneVarEditor.slice(sceneVarEditor.indexOf('sdp-modal'));
if (!sceneEditorPart.includes('的角度素材')) throw new Error('scene variant editor must name its parent');
api.S.variantFor = charCard.id;
api.S.assetOpen = charVarId;
const charVarEditor = render('character variant editor');
const charEditorPart = charVarEditor.slice(charVarEditor.indexOf('sdp-modal'));
if (!charEditorPart.includes('变体素材（表情 / 造型）')) throw new Error('character variant editor must name its parent');
api.S.modal = null;
api.S.variantFor = '';
api.S.assetOpen = '';

// 新建变体卡：命名 / 画幅 / 提示词跟主卡走，主卡图自动当参考图
api.S.hostVersion = '0.24.0';
const sceneBefore = api.cardVariants(demo, sceneCard.id).length;
api.addVariantCard(sceneCard);
const sceneAfter = api.cardVariants(demo, sceneCard.id);
if (sceneAfter.length !== sceneBefore + 1) throw new Error('addVariantCard must append one card');
const freshSceneVar = sceneAfter[sceneAfter.length - 1];
if (freshSceneVar.kind !== 'variant' || freshSceneVar.parentId !== sceneCard.id) throw new Error('new variant must be kind=variant with parentId');
if (!/角度 3/.test(freshSceneVar.name)) throw new Error('scene variant name must be numbered 角度 N');
if (freshSceneVar.aspect !== (sceneCard.aspect || demo.brief.aspect)) throw new Error('scene variant must inherit the scene aspect');
if (freshSceneVar.prompt !== sceneCard.prompt) throw new Error('scene variant must start from the scene prompt');
const propBefore = api.cardVariants(demo, propCard.id).length;
api.addVariantCard(propCard);
const propAfter = api.cardVariants(demo, propCard.id);
const freshPropVar = propAfter[propAfter.length - 1];
if (propAfter.length !== propBefore + 1) throw new Error('addVariantCard must append a prop variant');
if (!/变体 2/.test(freshPropVar.name)) throw new Error('prop variant name must be numbered 变体 N');
if (freshPropVar.aspect !== (propCard.aspect || demo.brief.aspect)) throw new Error('prop variant must inherit the prop aspect');
if (api.S.assetOpen !== freshPropVar.id) throw new Error('new prop variant must open its editor');
api.S.modal = 'variants';
api.S.variantFor = propCard.id;
const variantCreated = render('variant created');
if (!variantCreated.includes('变体 2')) throw new Error('created prop variant must render in the modal');
api.S.modal = null;
api.S.variantFor = '';
api.S.assetOpen = '';

// 角色变体：0.24 宿主上不建卡（父卡白名单还没有角色），0.25 起才建
api.S.hostVersion = '0.24.0';
const charBeforeGate = api.cardVariants(demo, charCard.id).length;
api.addVariantCard(charCard);
if (api.cardVariants(demo, charCard.id).length !== charBeforeGate) throw new Error('character variant must be blocked on a 0.24 host');
api.S.hostVersion = '0.25.0';
api.addVariantCard(charCard);
const charAfter = api.cardVariants(demo, charCard.id);
if (charAfter.length !== charBeforeGate + 1) throw new Error('addVariantCard must append a character variant on 0.25');
const freshCharVar = charAfter[charAfter.length - 1];
if (!/变体 2/.test(freshCharVar.name)) throw new Error('character variant name must be numbered 变体 N');
if (freshCharVar.aspect !== (charCard.aspect || demo.brief.aspect)) throw new Error('character variant must inherit the character aspect');
api.S.modal = 'variants';
api.S.variantFor = charCard.id;
const charCreated = render('character variant created');
if (!charCreated.includes('变体 2')) throw new Error('created character variant must render in the modal');
api.S.modal = null;
api.S.variantFor = '';
api.S.assetOpen = '';

// 0.26：分镜参考图按「主体」选——chip 上显示主体 · 变体名，变体不再单独占一格；
// 点开主卡是浮层（主体本身 / 各张变体），换图保持原来的 <Picture N> 位置。
const shot0Read = demo.episodes[0].shots[0];
const refsBeforeVariant = (shot0Read.refIds || []).slice();
const group = api.refGroup(demo, freshSceneVar);
if (!group.parent || group.parent.id !== sceneCard.id) throw new Error('variant must resolve to its parent subject');
if (group.ids.length !== 1 + api.cardVariants(demo, sceneCard.id).length) throw new Error('subject group must be parent + variants');
if (api.refGroup(demo, sceneCard).ids.join() !== group.ids.join()) throw new Error('parent and variant must share one subject group');
// 换图不挪位置：<Picture N> 不跳号；取消就是把这个主体从参考图里去掉。
if (JSON.stringify(api.nextRefIds(['a', propCard.id, 'c'], [propCard.id, propVarId], propVarId, 9)) !== JSON.stringify(['a', propVarId, 'c'])) {
  throw new Error('switching to a variant must keep the reference slot');
}
if (JSON.stringify(api.nextRefIds(['a', propCard.id, 'c'], [propCard.id, propVarId], '', 9)) !== JSON.stringify(['a', 'c'])) {
  throw new Error('clearing a subject must remove its reference slot');
}
if (api.nextRefIds(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], ['z1', 'z2'], 'z2', 9) !== null) {
  throw new Error('over the 9-image limit must be refused, not truncated');
}
if (api.refAssetLabel(demo, freshSceneVar) !== '出租屋玄关 · 角度 3') throw new Error('variant label must read 主体 · 变体');
const renamedVar = Object.assign({}, freshSceneVar, { name: '反打镜头' });
if (api.refAssetLabel(demo, renamedVar) !== '出租屋玄关 · 反打镜头') throw new Error('renamed variant must still show its subject');
shot0Read.refIds = [freshSceneVar.id];
api.S.stage = 'shots';
api.S.episodeId = demo.episodes[0].id;
const shotVarRef = render('shot variant ref');
if (!shotVarRef.includes('has-var') || !shotVarRef.includes('is-var')) throw new Error('subject chip with a variant must be marked');
if (!shotVarRef.includes('出租屋玄关 · 角度 3')) throw new Error('variant card must be pickable as a shot reference');
if (!shotVarRef.includes('sdp-refchip-caret')) throw new Error('subject chip must advertise its variant list');
if (!shotVarRef.includes('张变体卡')) throw new Error('subject chip title must count variants in words');
if (/shotsRef[A-Za-z]+/.test(shotVarRef)) throw new Error('shot ref UI must not leak raw locale keys');
// 变体不单独成 chip：网格里没有「变体」类型的格子，变体名挂在父卡那一格里。
if (shotVarRef.includes('sdp-refchip-kind\">变体<')) throw new Error('variant must not get its own chip');
if (!shotVarRef.includes('sdp-refchip-name\">出租屋玄关 · 角度 3')) throw new Error('subject chip must carry the variant name');
if ((shotVarRef.match(/ is-var/g) || []).length !== 1) throw new Error('only the subject chip of the chosen variant may be marked');
// 点开浮层：主体本身 + 各张变体、当前选中项打勾、能去「管理变体卡」。
api.S.refPick = {
  shotId: shot0Read.id, parentId: sceneCard.id,
  rect: { left: 900, top: 560, right: 1100, bottom: 600, width: 200, height: 40 },
};
const shotRefPick = render('shot variant picker');
if (!shotRefPick.includes('sdp-refpop')) throw new Error('variant picker popover missing');
if (!shotRefPick.includes('选择参考图：出租屋玄关')) throw new Error('picker title must name the subject');
if (!shotRefPick.includes('主体本身')) throw new Error('picker must offer the subject itself');
if (!shotRefPick.includes('管理变体卡')) throw new Error('picker must link to variant management');
if (!shotRefPick.includes('sdp-refrow is-on')) throw new Error('picker must mark the current selection');
if (!shotRefPick.includes('出租屋玄关 · 角度 3')) throw new Error('picker must list the selected variant');
if (!/left:\d+px/.test(shotRefPick)) throw new Error('picker must anchor to the chip');
api.S.refPick = { shotId: '', parentId: '', rect: null };
// 没有变体的主卡：浮层给空态，不让人以为点坏了。
const loneProp = demo.assets.find((a) => a.kind === 'prop' && !api.cardVariants(demo, a.id).length);
if (loneProp) {
  api.S.refPick = { shotId: shot0Read.id, parentId: loneProp.id, rect: { left: 10, top: 10, right: 100, bottom: 50, width: 90, height: 40 } };
  const shotRefEmpty = render('shot variant picker empty');
  if (!shotRefEmpty.includes('还没有变体卡')) throw new Error('empty variant picker must explain itself');
  api.S.refPick = { shotId: '', parentId: '', rect: null };
}
// 0.26：点击链路——用拦下来的 React 元素直接调 handler（SSR 没有 DOM）。
const findEls = (cls) => elementLog.filter((el) => el && el.props
  && typeof el.props.className === 'string'
  && (' ' + el.props.className + ' ').indexOf(' ' + cls + ' ') >= 0);
const openPickerFor = (parentId) => {
  api.S.refPick = {
    shotId: shot0Read.id, parentId,
    rect: { left: 620, top: 480, right: 820, bottom: 520, width: 200, height: 40 },
  };
  elementLog.length = 0;
  render('refpick rows');
  return findEls('sdp-refrow');
};
shot0Read.refIds = [charVarId];
api.S.refPick = { shotId: '', parentId: '', rect: null };
elementLog.length = 0;
render('refpick chip');
const refChip = findEls('sdp-refchip').find((el) => el.props.className.indexOf('has-var') >= 0
  && /林小满/.test(String(el.props.title || '')));
if (!refChip) throw new Error('subject chip with variants must render');
if (refChip.props.className.indexOf('is-var') < 0) throw new Error('variant-selected chip must be marked');
refChip.props.onClick({ currentTarget: { getBoundingClientRect: () => ({ left: 620, top: 480, right: 820, bottom: 520, width: 200, height: 40 }) } });
if (!api.S.refPick || api.S.refPick.parentId !== charCard.id) throw new Error('clicking a subject chip must open its variant picker');
if (api.S.refPick.shotId !== shot0Read.id) throw new Error('picker must belong to the shot that opened it');
let pickRows = openPickerFor(charCard.id);
if (pickRows.length < 2) throw new Error('picker must list the subject and its variants');
const mainRowEl = pickRows.find((r) => r.props.title === '林小满');
const varRowEl = pickRows.find((r) => /微笑/.test(String(r.props.title || '')));
if (!mainRowEl || !varRowEl) throw new Error('picker rows must name the subject and each variant');
if (mainRowEl.props['aria-selected'] !== false) throw new Error('subject row must not look selected when a variant is chosen');
if (varRowEl.props['aria-selected'] !== true) throw new Error('chosen variant row must be checked');
mainRowEl.props.onClick();
if (shot0Read.refIds.join() !== [charCard.id].join()) throw new Error('choosing the subject itself must replace its variant');
if (api.S.refPick.parentId) throw new Error('picker must close after a choice');
pickRows = openPickerFor(charCard.id);
pickRows.find((r) => /微笑/.test(String(r.props.title || ''))).props.onClick();
if (shot0Read.refIds.join() !== [charVarId].join()) throw new Error('choosing a variant must replace the subject');
pickRows = openPickerFor(charCard.id);
pickRows.find((r) => /微笑/.test(String(r.props.title || ''))).props.onClick();
if (shot0Read.refIds.length !== 0) throw new Error('clicking the checked row again must clear the reference');
// 点浮层的关闭按钮 / 「管理变体卡」都有出口
pickRows = openPickerFor(charCard.id);
const manageBtn = findEls('sdp-btn').find((b) => b.props.children === '管理变体卡');
if (!manageBtn) throw new Error('picker must offer variant management');
manageBtn.props.onClick();
if (api.S.modal !== 'variants' || api.S.variantFor !== charCard.id) throw new Error('variant management must open the subject modal');
api.S.modal = null;
api.S.variantFor = '';
api.S.refPick = { shotId: '', parentId: '', rect: null };
shot0Read.refIds = refsBeforeVariant;
api.S.stage = 'assets';

api.S.lightbox = { src: 'data:image/png;base64,AA==', title: 'demo' };
const lightboxHtml = render('lightbox');
if (!lightboxHtml.includes('sdp-lightbox')) throw new Error('lightbox missing');
api.S.lightbox = null;

// v0.4 media: shot video/voice players, running job progress, final timeline.
const ep0 = demo.episodes[0];
if (api.speechText('(S1) says: <d>[Chinese] 妈？</d><d>[English] Mom?</d>') !== '妈？') throw new Error('speechText zh pick failed');
if (api.speechText('(S1) says: 我回来了。') !== '我回来了。') throw new Error('speechText plain failed');
const plan0 = api.episodePlan(ep0);
if (plan0.shots.length !== ep0.shots.length) throw new Error('episodePlan shot count');
if (plan0.shots[0].start !== 0) throw new Error('episodePlan first start');
ep0.shots[0].videoFile = 'shot-1.mp4';
ep0.shots[0].videoUrl = '/short-drama-pipeline/api/file?projectId=pr_smoke&file=shot-1.mp4';
ep0.shots[0].audioFile = 'line-1.mp3';
ep0.shots[0].audioUrl = '/short-drama-pipeline/api/file?projectId=pr_smoke&file=line-1.mp3';
ep0.shots[0].audioSeconds = 1.2;
ep0.shots[0].voiceId = '';
// 分镜段：左侧列表要显示「已生成」、视频缩略、清除/重生成；右侧要有播放器
api.S.stage = 'shots';
api.S.episodeId = ep0.id;
const shotsMedia = render('shots media');
if (!shotsMedia.includes('<video')) throw new Error('shot video element missing');
if (!shotsMedia.includes('sdp-shotrail-thumb')) throw new Error('left rail video thumb missing');
if (!shotsMedia.includes('已生成')) throw new Error('left rail done state missing');
if (!shotsMedia.includes('一键生成全部')) throw new Error('batch generate button missing');
if (!shotsMedia.includes('清除视频')) throw new Error('clear-video action missing');
if (shotsMedia.includes('生成片段')) throw new Error('clips stage must be gone');

api.S.jobs = [{
  id: 'job_smoke', kind: 'video', status: 'running', progress: 0.42, message: '第1段：生成中',
  episodeId: ep0.id, projectId: 'pr_smoke', targetId: ep0.shots[0].id, startedAt: Date.now(),
}];
ep0.shots[0].videoFile = '';
ep0.shots[0].videoUrl = '';
ep0.shots[0].videoStatus = 'running';
const runningHtml = render('shots running');
if (!runningHtml.includes('sdp-shotvideo-progress')) throw new Error('job progress missing');
ep0.shots[0].videoStatus = 'done';
ep0.shots[0].videoFile = 'shot-1.mp4';
ep0.shots[0].videoUrl = '/short-drama-pipeline/api/file?projectId=pr_smoke&file=shot-1.mp4';
api.S.jobs = [];

ep0.final.file = 'final-ep.mp4';
ep0.final.fileUrl = '/short-drama-pipeline/api/file?projectId=pr_smoke&file=final-ep.mp4';
ep0.final.subtitleFile = 'final-ep.srt';
ep0.final.subtitleUrl = '/short-drama-pipeline/api/file?projectId=pr_smoke&file=final-ep.srt';
ep0.final.duration = 14;
api.S.stage = 'final';
const finalMedia = render('final media');
if (!finalMedia.includes('sdp-timeline')) throw new Error('final timeline missing');
if (!finalMedia.includes('<video')) throw new Error('final video player missing');
if (!finalMedia.includes('final-ep.srt')) throw new Error('subtitle link missing');

api.S.hostVersion = '0.3.0';
const staleHost = render('stale host banner');
if (!staleHost.includes('宿主仍是旧版本')) throw new Error('stale host banner missing');
api.S.hostVersion = '0.4.0';
const variantHostBanner = render('variant host banner');
if (!variantHostBanner.includes('变体素材需要重启一次宿主')) throw new Error('variant host banner missing');
api.S.hostVersion = '0.24.0';
const variantHostReady = render('variant host ready');
if (variantHostReady.includes('变体素材需要重启一次宿主')) throw new Error('variant host banner must disappear on 0.24.0');

api.S.h3Info = { model: true, skill: true, route: 'deepseek/deepseek-flash' };
api.S.stage = 'script';
const scriptH3 = render('script h3 button');
if (!scriptH3.includes('漫剧老李生成')) throw new Error('per-episode H3 button missing');
api.S.modal = 'novel';
const novelModal = render('modal novel');
if (novelModal.includes('用漫剧老李 H3 生成') || novelModal.includes('sdp-h3box')) throw new Error('novel import must not offer H3 generation');
if (novelModal.includes('重试检测') || novelModal.includes('forest-laoli-h3')) throw new Error('H3 skill probe UI must be gone from novel import');
if (!novelModal.includes('导入并完善')) throw new Error('auto-complete import label missing');
if (!novelModal.includes('导入后自动完善')) throw new Error('auto-complete toggle missing');
for (const label of ['剧本', '立项', '设定集', '资产库', '分场剧本', '分镜段', '分镜完善']) {
  if (!novelModal.includes(label)) throw new Error('auto-complete stage missing: ' + label);
}
if (!novelModal.includes('deepseek/deepseek-flash')) throw new Error('auto-complete must show the DSH text model');
if (!novelModal.includes('全部导入集') || !novelModal.includes('仅第 1 集')) throw new Error('auto-complete scope missing');
if (!novelModal.includes('不自动出图')) throw new Error('asset stage note missing');
// 0.33 / 0.33.1：导入时选画风 / 画幅——和「选择文件」按钮同一行（不再放分辨率）
const novelRowAt = novelModal.indexOf('sdp-novel-row');
if (novelRowAt < 0) throw new Error('import spec row missing');
const novelRowHtml = novelModal.slice(novelRowAt, novelRowAt + 1400);
for (const label of ['选择 TXT / MD 文件', '按章节自动建集', '画风', '比例', '电影级写实', '9:16 · 竖屏', '16:9 · 横屏']) {
  if (!novelRowHtml.includes(label)) throw new Error('import spec row missing: ' + label);
}
if (!novelModal.includes('写进设定集的风格锚')) throw new Error('import spec hint missing');
if (novelRowHtml.includes('跟随默认（768P）') || novelRowHtml.includes('480P')) {
  throw new Error('import row must pick aspect ratio, not resolution');
}
api.S.modal = 'manage'; render('modal manage');
api.S.modal = 'settings'; render('modal settings');
// 设置弹窗的内容是打开后异步拉取的，SSR 只能拿到骨架；协议下拉里必须有 MiniMax H3 v2 这一档
if (!code.includes("value: 'h3'")) throw new Error('H3 protocol option missing in settings');
if (!code.includes('settingsProtocolH3')) throw new Error('H3 protocol label missing in settings');

// 0.31 / 0.39 提示词设置：七页签（多一整本剧本）、资产库分类型、变量 chip、自定义小圆点
api.S.modal = 'prompts';
api.S.promptTab = 'brief';
api.S.promptAssetKey = 'assetCharacter';
api.S.prompts = {
  prompts: { brief: '自定义立项：{{projectName}} 必须写清代价。', assetVoice: '中文音色规则：低音、气声。', screenplay: '自定义剧本：{{chapterText}}' },
  defaults: { brief: '内置立项：写清谁 + 想要什么 + 付什么代价。', assetVoice: '内置音色：六维音色。', screenplay: '内置剧本：把这一章写成剧本。' },
  placeholders: { brief: ['projectName', 'logline'], assetVoice: ['name', 'desc'], screenplay: ['chapterTitle', 'chapterText'] },
  keys: ['brief'],
};
elementLog.length = 0;
const promptsModal = render('modal prompts');
for (const label of ['提示词设置', '整本剧本', '立项', '设定资产', '分场剧本', '分镜', '分镜优化', '资产库']) {
  if (!promptsModal.includes(label)) throw new Error('prompts modal tab missing: ' + label);
}
if (!promptsModal.includes('自定义立项')) throw new Error('custom prompt must load into the editor');
if (!promptsModal.includes('{{projectName}}')) throw new Error('variable chip missing');
if (!promptsModal.includes('sdp-pset-dot')) throw new Error('customized group needs a dot');
if (!promptsModal.includes('agent 写这一阶段前读取')) throw new Error('brief prompts must say who reads them');
if (!promptsModal.includes('填入内置默认')) throw new Error('load-builtin button missing');
api.S.promptTab = 'screenplay';
const promptsScreenplay = render('modal prompts screenplay');
if (!promptsScreenplay.includes('自定义剧本') || !promptsScreenplay.includes('{{chapterText}}')) {
  throw new Error('screenplay prompt tab must load its template and variables');
}
api.S.promptTab = 'brief';
api.S.promptTab = 'asset';
elementLog.length = 0;
const promptsAssets = render('modal prompts assets');
for (const label of ['人物', '场景', '道具', '分镜', '音色', '变体', '其他', '通用指令']) {
  if (!promptsAssets.includes(label)) throw new Error('asset prompt kind missing: ' + label);
}
if (!promptsAssets.includes('插件直接使用')) throw new Error('asset prompts must say the plugin uses them');
api.S.promptAssetKey = 'assetVoice';
const promptsVoice = render('modal prompts voice');
if (!promptsVoice.includes('中文音色规则')) throw new Error('voice prompt must load into the editor');
if (!promptsVoice.includes('{{name}}')) throw new Error('voice prompt variables missing');
// 0.33 画风预设：提示词设置里整组编辑，导入小说 / 立项共用同一个下拉
api.S.promptTab = 'style';
const promptsStyle = render('modal prompts style');
for (const label of ['画风', '电影级写实', '35mm 质感', '新增画风', '恢复内置画风', '1 个画风', '导入 / 立项 下拉的数据源']) {
  if (!promptsStyle.includes(label)) throw new Error('style preset tab missing: ' + label);
}
if (promptsStyle.includes('填入内置默认')) throw new Error('style tab must not show the prompt-template footer');
api.S.promptTab = 'brief';
api.S.promptAssetKey = 'assetCharacter';
api.S.modal = null;
api.S.prompts = null;
// 顶栏入口与分镜段的「AI 优化」按钮
api.S.stage = 'shots';
const shotsOptimize = render('shots optimize');
if (!shotsOptimize.includes('AI 优化')) throw new Error('shot AI optimize button missing');
if (!shotsOptimize.includes('提示词设置')) throw new Error('prompts settings entry missing in the top bar');
// 0.33：立项页能改画风（预设下拉 + 描述）和默认分辨率
api.S.stage = 'brief';
api.S.project.bible.styleAnchor = '35mm 质感，低饱和冷调。';
const briefStyle = render('brief style');
for (const label of ['画风', '35mm 质感，低饱和冷调。', '电影级写实', '就是设定集里的「风格锚」']) {
  if (!briefStyle.includes(label)) throw new Error('brief style spec missing: ' + label);
}
// 画风就是设定集的总锚：手写内容不匹配任何预设时，下拉显示「自定义（手写）」
api.S.project.bible.styleAnchor = '自己写的画风：冷蓝、硬光';
const briefStyleCustom = render('brief style custom');
for (const label of ['自己写的画风：冷蓝、硬光', '自定义（手写）']) {
  if (!briefStyleCustom.includes(label)) throw new Error('brief custom style missing: ' + label);
}
if (briefStyleCustom.includes('默认分辨率')) throw new Error('brief must not show a default resolution field');
api.S.project.bible.styleAnchor = '低饱和冷调，室内单一窗光，皮肤保留颗粒';
api.S.stage = 'brief';
api.S.modal = 'assetPick';
api.S.projects = [api.S.projects[0], { id: 'pr_other', name: '另一个项目', rev: 1, episodeCount: 1, assetCount: 0 }];
api.S.pickProject = demo;
api.S.pickProjectId = 'pr_other';
render('modal assetPick');
api.S.modal = null;

// 0.30：成片卡不算素材——「全部」只列素材卡，成片留在「成片」分组里。
const finalAsset = {
  id: 'as_final_1', kind: 'final', name: '第1段 · 成片', aspect: '9:16', refId: '',
  prompt: '', negative: '', status: 'done', origin: 'generated',
  imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null,
  videoFile: 'sh1-video.mp4', videoMime: 'video/mp4', videoAt: Date.now(), videoDuration: 5,
  shotId: ep0.shots[0].id, episodeId: ep0.id,
  createdAt: Date.now(), updatedAt: Date.now(),
};
demo.assets.push(finalAsset);
const libCount = api.libraryAssets(demo).length;
const finalCount = api.topAssets(demo).filter((a) => a.kind === 'final').length;
if (finalCount !== 1) throw new Error('libraryAssets must leave final cuts out of the reference count');
if (libCount === api.topAssets(demo).length) throw new Error('libraryAssets must exclude final cuts');
api.S.stage = 'assets';
api.S.assetFilter = 'all';
api.S.assetOpen = '';
const assetsAll = render('assets all without finals');
if (!/class="sdp-filter is-on">全部 \d+</.test(assetsAll)) throw new Error('all filter must stay active');
if (!assetsAll.includes('>全部 ' + libCount + '<')) throw new Error('all chip must count only reference assets');
if (assetsAll.includes('>全部 ' + api.topAssets(demo).length + '<')) throw new Error('all chip must not count final cuts');
if (!assetsAll.includes('· ' + libCount + ' 张')) throw new Error('asset header must count only reference assets');
if (assetsAll.includes('第1段 · 成片')) throw new Error('final cut card must stay out of the all list');
if (!assetsAll.includes('>成片 ' + finalCount + '<')) throw new Error('final filter chip must keep showing final cuts');
if (!assetsAll.includes('成片是分镜视频的镜像')) throw new Error('final filter chip must explain why it is not counted');
if (!assetsAll.includes('<span>资产库</span><b>' + libCount + '</b>')) throw new Error('left rail must count reference assets only');
api.S.assetFilter = 'final';
const assetsFinalOnly = render('assets final filter');
if (!assetsFinalOnly.includes('第1段 · 成片')) throw new Error('final filter must still list final cuts');
if (!assetsFinalOnly.includes('<video')) throw new Error('final card must render its video player');
if (assetsFinalOnly.includes('sdp-acard-prompt')) throw new Error('final card must not render the prompt row');
if (assetsFinalOnly.includes('sdp-acard-meta')) throw new Error('final card must not render the bottom tools row');
if (assetsFinalOnly.includes('class="sdp-status ')) throw new Error('final card must not render the status select');
if (assetsFinalOnly.includes('先写提示词')) throw new Error('final card must not ask for a prompt');
if (!assetsFinalOnly.includes('sdp-acard-tool')) throw new Error('final card must keep a download button');
if (!assetsFinalOnly.includes('title="下载"')) throw new Error('final card download button must be labelled 下载');
if (!assetsFinalOnly.includes('download="final-as_final_1.mp4"')) throw new Error('final card download must save the segment video');
if (!assetsFinalOnly.includes('sdp-acard-del')) throw new Error('final card must keep its delete button');
const finalThumb = findEls('sdp-acard-thumb')[0];
if (!finalThumb) throw new Error('final card thumb missing');
api.S.assetOpen = '';
finalThumb.props.onClick();
if (api.S.assetOpen) throw new Error('clicking a final card must not open the asset editor');
const newBtns = findEls('sdp-btn').filter((b) => String(b.props.children).indexOf('新建资产卡') >= 0);
const newBtn = newBtns[newBtns.length - 1];
if (!newBtn || !newBtn.props.disabled) throw new Error('new-asset button must be disabled under the final filter');
api.S.assetFilter = 'all';
const projectWithOnlyFinals = Object.assign({}, demo, { assets: [finalAsset] });
const savedProject = api.S.project;
api.S.project = projectWithOnlyFinals;
const assetsOnlyFinals = render('assets only finals');
if (!assetsOnlyFinals.includes('还没有素材卡')) throw new Error('empty library with only final cuts must explain where they went');
api.S.project = savedProject;

// 0.29：资产库点「编辑」直接弹窗（不再把卡片撑开）；变体弹窗里的编辑叠在变体弹窗上一层。
api.S.modal = null;
api.S.variantFor = '';
api.S.assetOpen = '';
api.S.stage = 'assets';
elementLog.length = 0;
const assetsPlain = render('assets editor closed');
if (assetsPlain.includes('sdp-acard-editor')) throw new Error('asset card must not expand the editor inline by default');
const penTool = findEls('sdp-acard-tool').find((el) => el.props.title === '编辑');
if (!penTool) throw new Error('asset card must render an edit tool');
penTool.props.onClick({ stopPropagation() {} });
if (api.S.assetOpen !== demo.assets[0].id) throw new Error('edit tool must open that asset');
elementLog.length = 0;
const assetsEditModal = render('assets edit modal');
if (!assetsEditModal.includes('sdp-modal')) throw new Error('edit must open a dialog');
if (!assetsEditModal.includes('编辑资产 · ')) throw new Error('dialog title must say 编辑资产');
if (!/编辑资产 · (图|角|变)\d+ 林小满/.test(assetsEditModal)) throw new Error('dialog title must name the asset with its code');
if (!assetsEditModal.includes('sdp-assetedit')) throw new Error('dialog must use the shared edit form');
if (assetsEditModal.includes('sdp-acard-editor')) throw new Error('dialog must replace the inline editor');
if (!assetsEditModal.includes('参考图')) throw new Error('dialog must keep the reference picker');
if (!assetsEditModal.includes('改完直接关窗口')) throw new Error('dialog must explain that it autosaves');
// 0.30.1：类型下拉里不再提供「成片」，免得把素材卡改成成片后再也打不开编辑。
const kindSelect = findEls('sdp-select').find((el) => (el.props.children || []).some
  && (el.props.children || []).some((o) => o && o.props && o.props.value === 'final'));
if (kindSelect) throw new Error('editor kind select must not offer 成片');
// 左边预览：点图进灯箱（改提示词时还能看这张卡现在的样子）
const dlgThumb = findEls('sdp-assetdlg-thumb').find((el) => el.props.onClick);
if (!dlgThumb) throw new Error('editor dialog must preview the asset');
dlgThumb.props.onClick();
if (!api.S.lightbox) throw new Error('clicking the preview must open the lightbox');
api.S.lightbox = null;
const dlgClose = elementLog.find((el) => el && el.props && typeof el.props.className === 'string'
  && el.props.className.indexOf('sdp-btn') >= 0 && el.props.children === '关闭');
if (!dlgClose) throw new Error('editor dialog must offer 关闭');
dlgClose.props.onClick({});
if (api.S.assetOpen !== '') throw new Error('closing the dialog must clear the open asset');
// 点遮罩也关（只看 target === currentTarget 的点击）
elementLog.length = 0;
penTool.props.onClick({ stopPropagation() {} });
render('assets edit modal mask');
const dlgMask = findEls('sdp-modal')[0];
if (!dlgMask || typeof dlgMask.props.onClick !== 'function') throw new Error('editor dialog must render a mask');
const fakeTarget = {};
dlgMask.props.onClick({ target: fakeTarget, currentTarget: fakeTarget });
if (api.S.assetOpen !== '') throw new Error('clicking the mask must close the editor dialog');
// 变体卡：编辑同样弹窗（列表先让位），关掉回到变体列表。
api.S.modal = 'variants';
api.S.variantFor = propCard.id;
api.S.assetOpen = propVarId;
elementLog.length = 0;
const variantDlg = render('variant edit dialog');
if (variantDlg.includes('sdp-acard-editor')) throw new Error('variant cards must not expand the editor inline');
if (!/编辑资产 · 变1 字条 · 摊开/.test(variantDlg)) throw new Error('variant edit dialog must name the variant with its code');
if (!variantDlg.includes('sdp-staticfield')) throw new Error('variant kind must stay locked in the dialog');
if (!variantDlg.includes('变体素材（角度 / 状态）')) throw new Error('variant edit dialog must name its parent');
if (variantDlg.includes('绑定设定集条目')) throw new Error('variant cards do not bind bible entries');
if (variantDlg.includes('角度与状态')) throw new Error('variant list must give way to the edit dialog');
const closeBtns = elementLog.filter((el) => el && el.props && typeof el.props.className === 'string'
  && el.props.className.indexOf('sdp-btn') >= 0 && el.props.children === '关闭');
const varDlgClose = closeBtns[closeBtns.length - 1];
if (!varDlgClose) throw new Error('variant edit dialog must offer 关闭');
varDlgClose.props.onClick({});
if (api.S.assetOpen !== '') throw new Error('closing the variant edit dialog must clear the open asset');
if (api.S.modal !== 'variants') throw new Error('closing the variant edit dialog must keep the variant modal open');
const backToVariants = render('variant list back');
if (!backToVariants.includes('角度与状态')) throw new Error('closing the edit dialog must bring the variant list back');
// 变体卡没有变体弹窗托底时不弹编辑窗口（否则资产库页会莫名多一层）。
api.S.modal = null;
api.S.variantFor = '';
api.S.assetOpen = propVarId;
const loneVariant = render('variant without modal');
if (loneVariant.includes('编辑资产 · ')) throw new Error('variant editor must require its variant modal');
if (loneVariant.includes('sdp-acard-editor')) throw new Error('no card may expand the editor inline');
api.S.modal = null;
api.S.variantFor = '';
api.S.assetOpen = '';
if (!code.includes("e.key === 'Escape'")) throw new Error('dialogs must close on Esc');

// English locale must render without crashing and show English labels.
api.S.stage = 'assets';
const assetsEn = render('assets en');
if (!assetsEn.includes('sdp-asset-grid')) throw new Error('assets grid missing in English');
api.S.stage = 'shots';
ctx.locale.getLocale = () => ({ locale: 'en' });
render('English shots');
api.S.stage = 'assets';
const en = render('English assets');
if (!en.includes('Short drama pipeline')) throw new Error('English title missing');
if (!en.includes('Assets')) throw new Error('English stage title missing');

// Gates: demo should pass screenplay/brief/bible/assets/script/shots, fail final.
ctx.locale.getLocale = () => ({ locale: 'zh' });
const gates = {};
for (const stage of ['screenplay', 'brief', 'bible', 'assets', 'script', 'shots', 'final']) {
  gates[stage] = api.checkStage(demo, stage, demo.episodes[0]).ok;
}
console.log('gates', gates);
for (const s of ['screenplay', 'brief', 'bible', 'assets', 'script', 'shots']) if (!gates[s]) throw new Error('demo should pass ' + s);
if (gates.final) throw new Error('empty final must fail');

console.log('CLIENT SMOKE OK');
