/**
 * Host-side integration test: real apply() with mocked Cordis services.
 * Exercises the same store, tools and route table the Harness will load.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { apply, voiceStyleOf, voiceTtsParams } from '../index.js';
import { loadH3Skill } from '../h3.js';
import {
  createStore, splitChapters, buildExportText, checkStage, assetCodeMap, cleanVoiceText,
  dialogueSpeech, dialogueSpeaker, timelinePlan, buildSrt, srtTime, renderFrame, arr, normalizeProject, STAGE_IDS,
} from '../store.js';
import {
  buildFillPrompt, joinApi, imageSizeFor, imageSizeForAspect, soraSeconds, videoSizeForAspect,
  generateImage, synthesizeSpeech, generateVideo,
} from '../api.js';
import { buildAssetPrompt } from '../prompts.js';

const png1x1 = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000154a24f5f0000000049454e44ae426082', 'hex');
const tmp = fs.mkdtempSync(path.join(process.cwd(), '.test-tmp-'));
const tools = new Map();
const routes = [];
const effects = [];
// v0.4.7: AI 补提示词走 DSH 默认模型；测试里用可替换的假服务
let hostLlm = null;
let hostPicker = null;
let hostAttachments = null;
let hostSkills = null;
const ctx = {
  get(name) {
    if (name === 'workingDirectory') return { defaultDirectory: tmp };
    if (name === 'llm') return hostLlm;
    if (name === 'agentDefaultModel') return hostPicker;
    if (name === 'attachments') return hostAttachments;
    if (name === 'skills') return hostSkills;
    return null;
  },
  effect(fn) { const d = fn(); effects.push(d); return d; },
  webServer: {
    register(route) { routes.push(route); return () => {}; },
  },
  tools: {
    register(def) { tools.set(def.name, def); return () => {}; },
  },
};
apply(ctx);

assert.equal(routes.length, 3, 'three HTTP routes');
assert.deepEqual(routes.map((r) => r.path).sort(), [
  '/short-drama-pipeline/api/file',
  '/short-drama-pipeline/api/rpc',
  '/short-drama-pipeline/api/upload',
]);
for (const name of [
  'sdp_list_projects', 'sdp_create_project', 'sdp_get_project', 'sdp_get_episode',
  'sdp_update_project', 'sdp_update_episode', 'sdp_manage_episodes', 'sdp_assets',
  'sdp_import_novel', 'sdp_autofill', 'sdp_status', 'sdp_export',
  'sdp_generate_video', 'sdp_shot_tts', 'sdp_render', 'sdp_timeline',
]) {
  assert.ok(tools.has(name), 'tool missing: ' + name);
}
console.log('routes + tools registered:', routes.length, 'routes,', tools.size, 'tools');

async function run(name, args) {
  const tool = tools.get(name);
  const value = await tool.execute(args, {});
  assert.ok(value && typeof value.text === 'string', name + ' must return text');
  return value;
}

// 1. create + project-level brief/bible
const created = await run('sdp_create_project', { name: '门缝里的字条', logline: '门缝下的字条', genre: '悬疑' });
const pid = created.projectId;
if (!pid) console.log('CREATE FAILED:', created, 'tmp=', tmp);
assert.ok(pid);
const upd = await run('sdp_update_project', {
  projectId: pid,
  bible: {
    worldview: '南方老城出租楼，声控灯坏了半年。',
    styleAnchor: '低饱和冷调，室内单一窗光',
    characters: [
      { name: '林小满', desc: '28 岁，短发，米色风衣' },
      { name: '母亲', desc: '45 岁，齐肩碎发，藏蓝针织' },
    ],
    scenes: [{ name: '出租屋玄关', desc: '狭窄，旧瓷砖，门缝下一线灯' }],
    voices: [{ name: '林小满', desc: '中低音，气声多，尾音收住' }],
  },
});
assert.match(upd.text, /林小满/);

// 2. assets: add a character card, bind it, add a voice card
const store = createStore(path.join(tmp, '.short-drama-pipeline'));
let project = await store.readProject(pid);
const lin = project.bible.characters[0];
const addA = await run('sdp_assets', {
  projectId: pid, action: 'add',
  asset: { kind: 'character', name: '林小满', refId: lin.id, prompt: 'Character reference sheet of Lin Xiaoman, 28, short black hair, 2:3.' },
});
assert.ok(addA.assetId);
const addV = await run('sdp_assets', {
  projectId: pid, action: 'add',
  asset: { kind: 'voice', name: '林小满', refId: project.bible.voices[0].id, prompt: '中低音，气声多。', ttsText: '妈？' },
});
project = await store.readProject(pid);
assert.equal(project.assets.find((a) => a.id === addA.assetId).aspect, '9:16', 'asset aspect defaults to project aspect');
const sync = await run('sdp_assets', { projectId: pid, action: 'sync' });
assert.match(sync.text, /已补齐/);
project = await store.readProject(pid);
assert.ok(project.assets.length >= 4, 'sync creates cards for missing bible entries');
const codes = assetCodeMap(project.assets);
assert.equal(codes[addA.assetId], '图1');
assert.equal(codes[addV.assetId], '声1');

// v0.4.1: storyboard asset kind, numbered 镜1
const addB = await run('sdp_assets', {
  projectId: pid, action: 'add',
  asset: { kind: 'storyboard', name: '第1段 分镜', prompt: 'Storyboard frame, low angle, she crouches by the door.' },
});
assert.ok(addB.assetId);
project = await store.readProject(pid);
assert.equal(project.assets.find((a) => a.id === addB.assetId).kind, 'storyboard');
assert.equal(assetCodeMap(project.assets)[addB.assetId], '镜1');
assert.equal(project.assets.find((a) => a.id === addB.assetId).aspect, '9:16', 'storyboard aspect follows project');
// 参考图必须有图；先给这两张卡落一张 1x1 PNG，后面的 refIds 才不会被规范化清掉
for (const id of [addA.assetId, addB.assetId]) {
  const put = await store.putFile(pid, id, 'image', png1x1, 'image/png');
  await store.mutateProject(pid, (p) => {
    const a = p.assets.find((x) => x.id === id);
    if (a) { a.imageFile = put.file; a.imageMime = put.mime; }
  });
}

// 3. novel import: two chapters, first reuses the blank first episode
const novelText = [
  '第一章 门缝',
  '林小满加班回来，脚背碰到一张对折的字条。',
  '',
  '第二章 字迹',
  '手机灯下，字迹和母亲一模一样。',
].join('\n');
const imported = await run('sdp_import_novel', { projectId: pid, text: novelText, title: '门缝里的字条' });
assert.equal(imported.chapters, 2);
assert.equal(imported.created, 1, 'first chapter should reuse blank episode');
project = await store.readProject(pid);
assert.equal(project.episodes.length, 2);
assert.deepEqual(project.episodes.map((e) => e.chapterIndex), [1, 2]);
assert.match(project.episodes[0].script.scenes[0].body, /对折的字条/);
assert.equal(project.episodes[0].title, '第一章 门缝');

// 3.5 剧本（整本 Markdown，0.39）：写 / 读 / 状态 / 导出
const spText = [
  '# 《门缝里的字条》剧本',
  '',
  '## 第1集 · 第一章 门缝',
  '',
  '### 第1场 夜·出租屋玄关',
  '',
  '林小满蹲下，指尖先碰到纸的凉。',
  '',
  '## 第2集 · 第二章 字迹',
  '',
  '### 第1场 夜·出租屋玄关',
  '',
  '手机灯下，字迹和母亲一模一样。',
].join('\n');
const spUpd = await run('sdp_update_project', { projectId: pid, screenplay: { text: spText } });
assert.match(spUpd.text, /剧本（整本 Markdown）：\d+ 字 · 2 集/);
assert.equal((await run('sdp_get_screenplay', { projectId: pid })).text, spText, 'screenplay is stored verbatim');
const spOne = await run('sdp_get_screenplay', { projectId: pid, episodeId: project.episodes[1].id });
assert.match(spOne.text, /^## 第2集/, 'one episode reads only its own section');
assert.equal(checkStage(await store.readProject(pid), 'screenplay').ok, true, 'screenplay gate passes');
assert.match((await run('sdp_status', { projectId: pid })).text, /项目·剧本/);

// 4. episode content: scenes + shot prompt body
const ep1 = project.episodes[0];
const epUpd = await run('sdp_update_episode', {
  projectId: pid, episodeId: ep1.id,
  script: {
    scenes: [
      { id: ep1.script.scenes[0].id, heading: '夜 / 内 · 玄关', body: '她蹲下，指尖先碰到纸的凉。' },
      { heading: '夜 / 内 · 楼道', body: '她追到转角，防火门合上。' },
    ],
  },
  shots: [{
    sceneId: ep1.script.scenes[0].id, duration: 8, size: '近景', camera: '手持下压',
    note: '指尖碰到纸', dialogue: '',
    aspect: '16:9', resolution: 1080, refIds: [addA.assetId, addB.assetId], voiceIds: [addV.assetId],
    assetIds: [addA.assetId], storyboardIds: [addB.assetId],
    videoPrompt: 'Low angle, she crouches and picks up the paper. <Subject 1> is in <Picture 1>.',
  }],
});
assert.match(epUpd.text, /crouches and picks up the paper/);
project = await store.readProject(pid);
const ep1Shot = project.episodes[0].shots[0];
assert.equal(ep1Shot.aspect, '16:9', 'shot aspect saved');
assert.equal(ep1Shot.resolution, 1080, 'shot resolution saved');
assert.deepEqual(ep1Shot.refIds, [addA.assetId, addB.assetId], 'refIds keeps explicit order');
assert.deepEqual(ep1Shot.voiceIds, [addV.assetId], 'voiceIds saved');
assert.equal(ep1Shot.voiceId, addV.assetId, 'voiceId mirrors first voice');

// 0.9.6: 原文一字不改，读项目不重排编号、不收缩绑定
const compactProject = JSON.parse(JSON.stringify(project));
const compactImgIds = ['rp1', 'rp2', 'rp3', 'rp4', 'rp5'];
const compactVoiceIds = ['rv1', 'rv2'];
compactImgIds.forEach((id, n) => compactProject.assets.push({ id, kind: 'prop', name: 'RP' + (n + 1), prompt: 'rp' }));
compactVoiceIds.forEach((id, n) => compactProject.assets.push({ id, kind: 'voice', name: 'RV' + (n + 1), prompt: 'rv' }));
const compactShot = compactProject.episodes[0].shots[0];
compactShot.refIds = compactImgIds;
compactShot.assetIds = [];
compactShot.storyboardIds = [];
compactShot.voiceIds = compactVoiceIds;
compactShot.voiceId = compactVoiceIds[0];
const compactPrompt = '<Subject 1> is in <Picture 1>. <Subject 2> is in <Picture 2>. <Subject 3> is in <Picture 5>. <Audio 2>.\nReference images: <Picture 1>, <Picture 2>, <Picture 3>, <Picture 4>, <Picture 5>.';
compactShot.videoPrompt = compactPrompt;
const compactedProject = normalizeProject(compactProject);
const compactedShot = compactedProject.episodes[0].shots[0];
assert.equal(compactedShot.videoPrompt, compactPrompt, 'original prompt is stored and read back verbatim');
assert.deepEqual(compactedShot.refIds, compactImgIds, 'refIds are not re-ordered by the reader');
assert.deepEqual(compactedShot.voiceIds, compactVoiceIds, 'voiceIds are not re-ordered by the reader');
assert.equal(Object.prototype.hasOwnProperty.call(compactedShot, 'videoPromptModel'), false, 'no derived prompt is stored');
assert.deepEqual(ep1Shot.storyboardIds, [addB.assetId], 'storyboardIds projected from refIds');
assert.deepEqual(ep1Shot.assetIds, [addA.assetId], 'assetIds projected from refIds');

// 5. gates + export
const status = await run('sdp_status', { projectId: pid, episodeId: ep1.id });
assert.match(status.text, /script/);
const exp = await run('sdp_export', { projectId: pid, episodeId: ep1.id });
for (const m of ['## 剧本', '## 立项', '## 设定集', '## 分场剧本', '## 资产卡', '## 分镜段', '【第1段']) {
  assert.ok(exp.text.includes(m), 'export missing ' + m);
}
project = await store.readProject(pid);
assert.equal(checkStage(project, 'script', project.episodes[0]).ok, true);
assert.equal(checkStage(project, 'final', project.episodes[0]).ok, false);

// 6. cross-project asset copy: prompt + attachment must both arrive
const a2 = await run('sdp_create_project', { name: '第二部' });
// 给源资产挂一张假图
const img = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000154a24f5f0000000049454e44ae426082', 'hex');
const put = await store.putFile(pid, addA.assetId, 'image', img, 'image/png');
await store.mutateProject(pid, (p) => {
  const a = p.assets.find((x) => x.id === addA.assetId);
  a.imageFile = put.file; a.imageMime = put.mime;
});
project = await store.readProject(pid);
const copied = await run('sdp_assets', {
  projectId: a2.projectId, action: 'import', fromProjectId: pid, assetId: addA.assetId,
});
assert.match(copied.text, /复制资产/);
const target = await store.readProject(a2.projectId);
const clone = target.assets.find((a) => a.source && a.source.assetId === addA.assetId);
assert.ok(clone, 'copied asset exists');
assert.equal(clone.prompt, project.assets.find((a) => a.id === addA.assetId).prompt, 'prompt copied one-to-one');
assert.equal(clone.aspect, '9:16', 'aspect copied one-to-one');
assert.ok(clone.imageFile, 'attachment copied');
const got = await store.readFile(a2.projectId, clone.imageFile);
assert.equal(got.data.length, img.length);
console.log('cross-project copy ok:', clone.id, clone.imageFile);

// 7. store-level novel splitting and gates
const noHeading = splitChapters('第一段。\n\n第二段。', '无题');
assert.equal(noHeading.length, 1);
assert.equal(noHeading[0].title, '无题');
assert.equal(buildFillPrompt({ kind: 'character', name: '林小满', desc: '短发', hasImage: true }).includes('attached reference image'), true);
{
  // v0.4.8: 补词要带上用户已经输入的提示词草稿
  const withDraft = buildFillPrompt({ kind: 'character', name: '林小满', draft: '穿米色风衣站在玄关，手里捏着一张字条' });
  assert.ok(withDraft.includes('穿米色风衣站在玄关，手里捏着一张字条'), 'draft is sent to the model');
  assert.match(withDraft, /user already typed this draft/i, 'draft rule present');
  // 视频接口：完整端点不再二次拼接；根地址按 sora / task 拼
  const { videoRoute } = await import('../api.js');
  const full = videoRoute('http://127.0.0.1:8189/v1/video/generations', 'sora');
  assert.equal(full.createUrl, 'http://127.0.0.1:8189/v1/video/generations');
  assert.equal(full.mode, 'task', 'full generations endpoint is task semantics');
  assert.deepEqual(full.pollUrls('abc'), ['http://127.0.0.1:8189/v1/video/generations/abc']);
  const sora = videoRoute('https://x.test/v1/', 'sora');
  assert.equal(sora.createUrl, 'https://x.test/v1/videos');
  assert.deepEqual(sora.pollUrls('t1'), ['https://x.test/v1/videos/t1']);
  const task = videoRoute('https://x.test/v1', 'task');
  assert.equal(task.createUrl, 'https://x.test/v1/videos/generations');
  assert.equal(task.pollUrls('t1')[0], 'https://x.test/v1/videos/generations/t1');
  // MiniMax H3 v2：桥接根地址 / 沿用过来的 /v1 / 完整端点三种写法都拼到同一个 v2 路径
  const { h3Ratio, h3Resolution } = await import('../api.js');
  const h3 = videoRoute('http://127.0.0.1:8099', 'h3');
  assert.equal(h3.mode, 'h3');
  assert.equal(h3.createUrl, 'http://127.0.0.1:8099/v2/video_generation');
  assert.deepEqual(h3.pollUrls('h3_1'), ['http://127.0.0.1:8099/v2/query/video_generation/h3_1?response_format=flat']);
  assert.equal(h3.contentUrl('h3_1'), 'http://127.0.0.1:8099/v2/files/h3_1.mp4');
  const h3v1 = videoRoute('http://127.0.0.1:8099/v1', 'h3');
  assert.equal(h3v1.createUrl, 'http://127.0.0.1:8099/v2/video_generation', '/v1 is dropped for H3');
  const h3full = videoRoute('http://127.0.0.1:8099/v2/video_generation', 'h3');
  assert.equal(h3full.fullEndpoint, true);
  assert.equal(h3full.createUrl, 'http://127.0.0.1:8099/v2/video_generation');
  assert.equal(h3full.pollUrls('x')[0], 'http://127.0.0.1:8099/v2/query/video_generation/x?response_format=flat');
  assert.equal(h3Ratio('9:16'), '9:16');
  assert.equal(h3Ratio('2:3'), '3:4', 'unsupported ratio snaps to the nearest H3 tier');
  assert.equal(h3Ratio('3:2'), '4:3');
  assert.equal(h3Ratio('16:9'), '16:9');
  assert.equal(h3Ratio(''), '16:9');
  assert.equal(h3Resolution(768, ''), '768P');
  assert.equal(h3Resolution(1080, ''), '2K');
  assert.equal(h3Resolution(1080, '768P'), '768P', 'size override wins');
  console.log('draft + video route ok');
}
assert.equal(joinApi('https://x.test/v1/', '/images/generations'), 'https://x.test/v1/images/generations');
assert.equal(imageSizeFor('scene', ''), '1536x1024');
assert.equal(imageSizeForAspect('9:16', ''), '1024x1536');
assert.equal(imageSizeForAspect('16:9', ''), '1536x1024');
assert.equal(imageSizeForAspect('1:1', ''), '1024x1024');
assert.equal(imageSizeForAspect('9:16', '768x1024'), '768x1024');

// 7b. v0.4.5：参考图（/images/edits multipart）、TTS instructions/speed、refIds 规范化
{
  const calls = [];
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, init) => {
      calls.push({ url: String(url), init });
      return new Response(JSON.stringify({ data: [{ b64_json: Buffer.from('img').toString('base64') }] }), {
        status: 200, headers: { 'content-type': 'application/json' },
      });
    };
    const settings = {
      image: { baseUrl: 'https://img.test/v1', apiKey: 'k', model: 'gpt-image-1', size: '' },
      tts: { baseUrl: 'https://tts.test/v1', apiKey: 'k', model: 'tts-1', voice: 'alloy', format: 'mp3', speed: 1.3 },
    };
    const refs = [
      { buffer: Buffer.from('PNG-BYTES'), mime: 'image/png' },
      { buffer: Buffer.from('JPG-BYTES'), mime: 'image/jpeg' },
    ];
    const img = await generateImage(settings, { prompt: 'a character', aspect: '9:16', referenceImages: refs });
    assert.ok(img.buffer.length > 0, 'edits result decoded');
    assert.equal(calls[0].url, 'https://img.test/v1/images/edits', 'refs go to /images/edits');
    assert.ok(calls[0].init.body instanceof FormData, 'edits body is multipart');
    const form = calls[0].init.body;
    assert.equal(form.get('model'), 'gpt-image-1');
    assert.equal(form.get('size'), '1024x1536');
    assert.equal(form.get('n'), '1');
    assert.equal(form.getAll('image[]').length, 2, 'one file per reference image');
    assert.equal(form.getAll('image[]')[0].type, 'image/png');
    assert.equal(form.getAll('image[]')[1].type, 'image/jpeg');
    assert.equal(calls[0].init.headers.authorization, 'Bearer k');
    assert.equal(calls[0].init.headers['content-type'], undefined, 'multipart must not set content-type');

    await generateImage(settings, { prompt: 'a scene', aspect: '1:1' });
    assert.equal(calls[1].url, 'https://img.test/v1/images/generations', 'no refs -> generations');
    assert.equal(typeof calls[1].init.body, 'string', 'generations stays JSON');

    calls.length = 0;
    const audio = await synthesizeSpeech(settings, { text: '妈？', voice: 'nova', instructions: '苍老男性，沙哑，语速缓慢' });
    assert.ok(audio.buffer.length > 0);
    assert.equal(calls[0].url, 'https://tts.test/v1/audio/speech');
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.input, '妈？', 'input is the spoken line only');
    assert.equal(body.instructions, '苍老男性，沙哑，语速缓慢', 'voice design goes to instructions');
    assert.equal(body.speed, 1.3, 'speed from settings');
    assert.equal(body.voice, 'nova');

    calls.length = 0;
    await synthesizeSpeech(settings, { text: '妈？', voice: 'nova', speed: 0.65 });
    const body2 = JSON.parse(calls[0].init.body);
    assert.equal(body2.speed, 0.65, 'per-call speed overrides the global speed');
    assert.equal(body2.instructions, undefined, 'no instructions when not passed');

    // 0.35.1 音色卡 → TTS 短风格：只留人设字段，制作元数据不进请求
    const voiceStyle = voiceStyleOf({
      prompt: [
        '音色ID: VO-ZJJ-A', '角色: 周建军', '性别/年龄: 男 / 35岁左右',
        '音区: 实测中位 F0 108 Hz / p10 92 Hz → 男中低音',
        '语速基准: 4.2 字/秒（有效语速）', '音色关键词: 金属共鸣、轻度沙哑、语速稳',
        '口音: 汉语普通话，无口音', '禁用特征: 不许拖尾音、不许播音腔',
        '参考音频: refs/VO-ZJJ-A/calm.wav', '生成参数: model=breeze-tts-2, seed=20280417',
      ].join('\n'),
    });
    assert.match(voiceStyle, /男声/);
    assert.match(voiceStyle, /男中低音/);
    assert.match(voiceStyle, /语速适中偏慢/);
    assert.doesNotMatch(voiceStyle, /VO-ZJJ|108 Hz|seed|calm\.wav/, 'production metadata stays out of the TTS style');
    // 0.37.1 新卡片格式：声部 / 气口与尾音直接可读，不再依赖 F0 与箭头
    const slowCard = {kind:'voice',prompt:'音色风格：中性声，舒缓均匀。\n语速基准：4.0 字/秒'};
    const params = voiceTtsParams(slowCard,{});
    assert.equal(params.speed,0.74);
    assert.equal(voiceTtsParams({...slowCard,voiceTempo:1},{}).speed,0.62);
    assert.equal(voiceTtsParams({...slowCard,voiceTempo:1.3},{}).speed,0.8);
    assert.equal(voiceTtsParams({prompt:'自然'},{}).speed,undefined);
    assert.equal(voiceTtsParams({prompt:'语速基准：6.5 字/秒'},{}).speed,1);
    const savedCard=normalizeProject({assets:[{...slowCard,voiceTempo:1.1}]}).assets[0];
    assert.equal(savedCard.voiceTempo,1.1);
    const voiceStyle2 = voiceStyleOf({
      prompt: [
        '性别/年龄: 女 / 28岁', '声部: 女中高音', '音色关键词: 清亮、气声轻',
        '口音: 普通话，无口音', '语速基准: 4.5 字/秒', '气口与尾音: 气口浅，尾音上扬',
        '禁用特征: 不许压低',
      ].join('\n'),
    });
    assert.match(voiceStyle2, /女声/);
    assert.match(voiceStyle2, /女中高音/);
    assert.match(voiceStyle2, /气口浅/, 'breath and tail line reaches the TTS style');
    assert.equal(cleanVoiceText('样句: “我叫周建军。” / “三千二百一十七块，一分不少。"'), '我叫周建军。三千二百一十七块，一分不少。');
  } finally {
    globalThis.fetch = realFetch;
  }

  // refIds: 只保留本项目其它资产，自引用与悬空 id 清掉
  const proj = normalizeProject({
    name: 'ref test',
    assets: [
      { id: 'as_a', kind: 'character', refIds: ['as_a', 'as_b', 'as_missing'], refFiles: [{ file: 'a.png', name: 'a' }, { file: 'a.png' }, { file: '' }] },
      { id: 'as_b', kind: 'scene', refIds: [] },
    ],
  });
  assert.deepEqual(proj.assets[0].refIds, ['as_b'], 'self/dangling refs dropped');
  assert.deepEqual(proj.assets[0].refFiles.map((f) => f.file), ['a.png'], 'refFiles deduped and cleaned');
  assert.deepEqual(proj.assets[1].refIds, []);
  console.log('refs + tts params ok');
}

// 7c. MiniMax H3 v2 协议：请求体是 content 数组，轮询带 response_format=flat，产物从 /v2/files 下载
{
  const calls = [];
  const realFetch = globalThis.fetch;
  let taskNo = 0;
  try {
    globalThis.fetch = async (url, init) => {
      const u = String(url);
      calls.push({ url: u, init });
      const json = (obj) => new Response(JSON.stringify(obj), { status: 200, headers: { 'content-type': 'application/json' } });
      if (u.endsWith('/v2/video_generation') && init && init.method === 'POST') {
        taskNo += 1;
        return json({ task_id: 'h3_task' + taskNo, base_resp: { status_code: 0, status_msg: 'success' } });
      }
      if (/\/v2\/query\/video_generation\/h3_task\d+\?response_format=flat$/.test(u)) {
        const id = u.match(/h3_task\d+/)[0];
        return json({ id, model: 'MiniMax-H3', status: 'succeeded', content: { url: 'http://127.0.0.1:8099/v2/files/' + id + '.mp4' } });
      }
      if (/\/v2\/files\/h3_task\d+\.mp4$/.test(u)) {
        return new Response(Buffer.from('MP4-BYTES'), { status: 200, headers: { 'content-type': 'video/mp4' } });
      }
      throw new Error('unexpected fetch ' + u);
    };
    const settings = {
      video: { baseUrl: 'http://127.0.0.1:8099', apiKey: 'k3', model: 'MiniMax-H3', protocol: 'h3', size: '', pollSec: 1, timeoutSec: 20 },
    };
    const out = await generateVideo(settings, {
      prompt: '雨夜街头，女孩回头',
      duration: 6, aspect: '9:16', resolution: 1080,
      referenceImages: ['data:image/png;base64,AAA', 'data:image/png;base64,BBB'],
      referenceAudios: ['data:audio/mpeg;base64,CCC'],
    });
    assert.equal(out.buffer.toString(), 'MP4-BYTES', 'H3 artifact downloaded');
    assert.equal(calls[0].url, 'http://127.0.0.1:8099/v2/video_generation', 'H3 create endpoint');
    assert.equal(calls[0].init.headers.authorization, 'Bearer k3');
    assert.equal(calls[0].init.headers['content-type'], 'application/json');
    const body = JSON.parse(calls[0].init.body);
    assert.equal(body.model, 'MiniMax-H3');
    assert.equal(body.resolution, '2K', '1080 -> 2K');
    assert.equal(body.ratio, '9:16');
    assert.equal(body.duration, 6);
    assert.equal(body.generate_audio, true);
    // 0.49.2：每次请求都带种子——不带种子时 H3 桥接的模板种子是固定值，同一段
    // 「重生成」发出去的请求逐字节相同，服务端直接回上一次的成片（看起来像没重跑）。
    assert.ok(Number.isInteger(body.seed) && body.seed > 0, 'H3 request must carry a seed');
    assert.equal(out.seed, body.seed, 'the seed used must come back with the artifact');
    assert.equal(body.content[0].type, 'text');
    assert.equal(body.content[0].text, '雨夜街头，女孩回头', 'prompt travels verbatim');
    const imgs = body.content.filter((c) => c.type === 'image_url');
    assert.equal(imgs.length, 2, 'one content item per reference image');
    assert.equal(imgs[0].role, 'reference_image');
    assert.equal(imgs[1].image_url.url, 'data:image/png;base64,BBB', 'reference order preserved');
    const auds = body.content.filter((c) => c.type === 'audio_url');
    assert.equal(auds.length, 1, 'voice sample travels as reference_audio');
    assert.equal(auds[0].role, 'reference_audio');
    assert.match(calls[1].url, /\/v2\/query\/video_generation\/h3_task1\?response_format=flat$/, 'flat polling');
    assert.match(calls[2].url, /\/v2\/files\/h3_task1\.mp4$/, 'content.url downloaded');
    assert.equal(body.prompt, undefined, 'H3 body has no OpenAI prompt field');
    assert.equal(body.aspect_ratio, undefined, 'H3 body has no OpenAI aspect_ratio field');

    // 比例 H3 没有时挑最接近的一档；没有参考图时参考音色不下发（H3 不收孤立音频）
    await assert.rejects(generateVideo(settings,{prompt:'voice', duration:6,referenceAudios:['data:audio/mpeg;base64,CCC']}),/单独音色/);
    await assert.rejects(generateVideo(settings,{prompt:'long', duration:12}),/11秒/);
    const out2 = await generateVideo(settings, {
      prompt: '室内，两人对坐',
      duration: 11, aspect: '2:3', resolution: 768,
      referenceImages: [],
      referenceAudios: [],
    });
    const body2 = JSON.parse(calls[3].init.body);
    assert.equal(body2.ratio, '3:4', '2:3 snaps to 3:4');
    assert.equal(body2.resolution, '768P');
    assert.equal(body2.duration, 11, 'H3 respects 11s');
    assert.equal(body2.content.filter((c) => c.type === 'audio_url').length, 0, 'no orphan audio refs');
    assert.equal(out2.buffer.toString(), 'MP4-BYTES');
    assert.ok(body2.seed > 0 && body2.seed !== body.seed, 'a fresh seed per run: regenerate is a new render');
    // 接口设置里填了固定种子就照用（对照 / 复现一次好看的渲染）。
    const fixedSeed = await generateVideo({ video: { ...settings.video, seed: 12345 } }, {
      prompt: '固定种子', duration: 6, aspect: '9:16', resolution: 768, referenceImages: [], referenceAudios: [],
    });
    const body3 = JSON.parse(calls[6].init.body);
    assert.equal(body3.seed, 12345, 'a configured seed is respected');
    assert.equal(fixedSeed.seed, 12345, 'a configured seed is reported back');
  } finally {
    globalThis.fetch = realFetch;
  }
  console.log('minimax h3 protocol ok');
}

// 8. settings never return the key
const saved = await store.saveSettings({ image: { baseUrl: 'https://x.test/v1', model: 'img', apiKey: 'secret' } });
assert.equal(saved.image.keySet, true);
assert.equal(saved.image.apiKey, undefined);
const raw = JSON.parse(fs.readFileSync(path.join(tmp, '.short-drama-pipeline', 'settings.json'), 'utf8'));
assert.equal(raw.image.apiKey, 'secret');
const cleared = await store.saveSettings({ image: { apiKey: '' } });
assert.equal(cleared.image.keySet, true, 'empty key keeps the existing one');
const cleared2 = await store.saveSettings({ image: { clearKey: true } });
assert.equal(cleared2.image.keySet, false);

// 9. file route lookup rejects traversal
await assert.rejects(() => store.readFile(pid, '../settings.json'));

// 10. HTTP routes: RPC dispatch, upload, file read
function mockReq(opts) {
  const o = opts || {};
  const body = o.body || Buffer.alloc(0);
  return {
    url: o.url || '/', method: o.method || 'POST', headers: o.headers || {},
    async *[Symbol.asyncIterator]() { if (body.length) yield body; },
  };
}
function mockRes() {
  const chunks = [];
  const headers = {};
  return {
    statusCode: 200, headers,
    setHeader(k, v) { headers[String(k).toLowerCase()] = v; },
    end(chunk) { if (chunk != null) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))); },
    get body() { return Buffer.concat(chunks).toString('utf8'); },
    get bytes() { return Buffer.concat(chunks); },
  };
}
async function rpc(method, args) {
  const route = routes.find((r) => r.path.endsWith('/rpc'));
  const res = mockRes();
  await route.handler(mockReq({ body: Buffer.from(JSON.stringify({ method, args })) }), res);
  const body = JSON.parse(res.body);
  assert.equal(res.statusCode, 200, method + ' status ' + res.statusCode + ' ' + res.body);
  return body;
}
const ping = await rpc('ping', {});
assert.equal(ping.ok, true);
assert.match(ping.root, /short-drama-pipeline/);
const listed = await rpc('projectsList', {});
assert.ok(listed.projects.some((x) => x.id === pid));
const gotProject = await rpc('projectGet', { id: pid });
assert.equal(gotProject.project.id, pid);
assert.ok(gotProject.rev >= 1);
const savedRpc = await rpc('projectSave', { id: a2.projectId, project: (await store.readProject(a2.projectId)), baseRev: (await store.readProject(a2.projectId)).rev });
assert.equal(savedRpc.conflict, undefined);

// upload a real PNG through the route, then read it back byte-for-byte
const upProject = await store.readProject(pid);
const upAsset = upProject.assets.find((a) => a.id === addA.assetId);
assert.ok(upAsset);
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000154a24f5f0000000049454e44ae426082', 'hex');
const upRoute = routes.find((r) => r.path.endsWith('/upload'));
const upRes = mockRes();
await upRoute.handler(mockReq({
  url: '/short-drama-pipeline/api/upload?projectId=' + encodeURIComponent(pid) + '&assetId=' + encodeURIComponent(addA.assetId) + '&kind=image&mime=image%2Fpng',
  headers: { 'content-type': 'image/png' }, body: png,
}), upRes);
assert.equal(upRes.statusCode, 200, upRes.body);
const uploaded = JSON.parse(upRes.body);
assert.ok(uploaded.asset.imageFile);
const fileRoute = routes.find((r) => r.path.endsWith('/file'));
const fileRes = mockRes();
await fileRoute.handler(mockReq({
  method: 'GET',
  url: '/short-drama-pipeline/api/file?projectId=' + encodeURIComponent(pid) + '&file=' + encodeURIComponent(uploaded.asset.imageFile),
}), fileRes);
assert.equal(fileRes.statusCode, 200);
assert.equal(fileRes.bytes.length, png.length);
assert.deepEqual(fileRes.bytes, png);
assert.equal(fileRes.headers['cache-control'], 'private, no-store');

// v0.9.4: 重新上传/重新生成必须换文件名（同名会让浏览器一直显示旧素材，看起来“没法重新生成”）
{
  const oldName = uploaded.asset.imageFile;
  const sameAgain = await store.putFile(pid, addA.assetId, 'image', png, 'image/png');
  assert.notEqual(sameAgain.file, oldName, 'two writes of the same asset get different file names');
  const reRes = mockRes();
  await upRoute.handler(mockReq({
    url: '/short-drama-pipeline/api/upload?projectId=' + encodeURIComponent(pid) + '&assetId=' + encodeURIComponent(addA.assetId) + '&kind=image&mime=image%2Fpng',
    headers: { 'content-type': 'image/png' }, body: png,
  }), reRes);
  assert.equal(reRes.statusCode, 200, reRes.body);
  const reuploaded = JSON.parse(reRes.body);
  assert.notEqual(reuploaded.asset.imageFile, oldName, 're-upload must land on a new file name');
  await assert.rejects(() => store.readFile(pid, oldName), 'replaced media file is deleted from disk');
}

// v0.9.4: 片段/成片是固定文件名，URL 要带渲染时间戳，重渲染后浏览器才肯刷新
{
  const dec = store.decorate({
    id: 'pr_deco', assets: [], novel: null,
    episodes: [{
      id: 'ep_deco', shots: [], clips: [{ id: 'cl_1', file: 'cl_1-clip.mp4', renderedAt: 111 }],
      final: { file: 'final-ep_deco.mp4', renderedAt: 222, subtitleFile: 'final-ep_deco.srt' },
    }],
  });
  const epDec = dec.episodes[0];
  assert.match(epDec.clips[0].fileUrl, /&v=111/, 'clip url carries the render stamp');
  assert.match(epDec.final.fileUrl, /&v=222/, 'final url carries the render stamp');
  assert.match(epDec.final.subtitleUrl, /&v=222/, 'subtitle url carries the render stamp');
}

// v0.4.6: 参考图上传（kind=ref）——独立文件、不覆盖主图、最多 4 张、可单独删除
const refUrl = (n) => '/short-drama-pipeline/api/upload?projectId=' + encodeURIComponent(pid)
  + '&assetId=' + encodeURIComponent(addA.assetId) + '&kind=ref&mime=image%2Fpng&name=' + encodeURIComponent(n);
const refRes = mockRes();
await upRoute.handler(mockReq({ url: refUrl('face.png'), headers: { 'content-type': 'image/png' }, body: png }), refRes);
assert.equal(refRes.statusCode, 200, refRes.body);
const refUp = JSON.parse(refRes.body);
assert.equal(refUp.asset.refFiles.length, 1);
assert.equal(refUp.asset.refFiles[0].name, 'face.png');
const liveMain = (await store.readProject(pid)).assets.find((a) => a.id === addA.assetId).imageFile;
assert.equal(refUp.asset.imageFile, liveMain, 'reference upload must not replace the main image');
assert.notEqual(refUp.asset.refFiles[0].file, liveMain);
for (let i = 2; i <= 4; i++) {
  const r = mockRes();
  await upRoute.handler(mockReq({ url: refUrl('r' + i + '.png'), headers: { 'content-type': 'image/png' }, body: png }), r);
  assert.equal(r.statusCode, 200, 'reference ' + i + ' accepted');
}
const fifth = mockRes();
await upRoute.handler(mockReq({ url: refUrl('r5.png'), headers: { 'content-type': 'image/png' }, body: png }), fifth);
assert.equal(fifth.statusCode, 400, 'fifth reference must be rejected');
const refFileRes = mockRes();
await fileRoute.handler(mockReq({
  method: 'GET',
  url: '/short-drama-pipeline/api/file?projectId=' + encodeURIComponent(pid) + '&file=' + encodeURIComponent(refUp.asset.refFiles[0].file),
}), refFileRes);
assert.deepEqual(refFileRes.bytes, png, 'reference image readable through the file route');
const refDel = await rpc('assetRefDelete', { projectId: pid, assetId: addA.assetId, file: refUp.asset.refFiles[0].file });
const afterRefDel = refDel.project.assets.find((a) => a.id === addA.assetId);
assert.equal(afterRefDel.refFiles.length, 3, 'one reference removed');
const keptRef = afterRefDel.refFiles[0] && afterRefDel.refFiles[0].file;
assert.ok(keptRef, 'remaining reference file recorded');
await assert.rejects(() => store.readFile(pid, refUp.asset.refFiles[0].file), 'reference file deleted from disk');
console.log('reference upload ok');

// RPC error path
const bad = mockRes();
await routes.find((r) => r.path.endsWith('/rpc')).handler(mockReq({ body: Buffer.from(JSON.stringify({ method: 'nope' })) }), bad);
assert.equal(bad.statusCode, 400);
assert.match(bad.body, /未知操作/);


// ============================================================
// 11. v0.4：设置、时间轴、台词抽取
// ============================================================
const savedV = await store.saveSettings({
  tts: { baseUrl: 'https://t.test/v1', model: 'tts-1', voice: 'alloy', apiKey: 'tk' },
  video: { baseUrl: 'https://v.test/v1', model: 'vid-model', apiKey: 'vk', protocol: 'task', pollSec: 1, timeoutSec: 60 },
  render: { height: 480, fps: 24, burnSubtitles: false, loudness: -16 },
});
assert.equal(savedV.video.protocol, 'task');
assert.equal(savedV.video.keySet, true);
assert.equal(savedV.video.apiKey, undefined, 'video key never leaves the host');
assert.equal(savedV.video.pollSec, 1);
assert.equal(savedV.render.height, 480);
assert.equal(savedV.render.fps, 24);
assert.equal(savedV.render.burnSubtitles, false);
const badProtocol = await store.saveSettings({ video: { protocol: 'nonsense' } });
assert.equal(badProtocol.video.protocol, 'auto', 'unknown protocol falls back to auto');
const h3Protocol = await store.saveSettings({ video: { protocol: 'h3' } });
assert.equal(h3Protocol.video.protocol, 'h3', 'h3 protocol is accepted');
// 后面的视频任务用例仍按 task 协议跑，这里切回来
assert.equal((await store.saveSettings({ video: { protocol: 'task' } })).video.protocol, 'task');

assert.equal(dialogueSpeech('(S1) says: <d>[Chinese] 妈？</d><d>[English] Mom?</d>'), '妈？');
assert.equal(dialogueSpeech('(S1) says: 我回来了。'), '我回来了。');
assert.equal(dialogueSpeech(''), '');
assert.equal(dialogueSpeaker('(S1) says: <d>妈？</d>'), 'S1');
assert.equal(srtTime(1.5), '00:00:01,500');
assert.equal(buildSrt([{ start: 0, end: 1.2, text: '妈？' }]).includes('00:00:01,200 --> '), false);
assert.match(buildSrt([{ start: 0, end: 1.2, text: '妈？' }]), /00:00:00,000 --> 00:00:01,200/);
assert.deepEqual(renderFrame('9:16', 720), { width: 406, height: 720 });
assert.deepEqual(renderFrame('9:16', 480), { width: 270, height: 480 });
assert.deepEqual(renderFrame('16:9', 720), { width: 1280, height: 720 });
assert.equal(soraSeconds(3), '4');
assert.equal(soraSeconds(8), '8');
assert.equal(soraSeconds(15), '12');
assert.equal(videoSizeForAspect('9:16'), '720x1280');

const ep2 = await store.readProject(pid);
const e1 = ep2.episodes[0];
const shot2Scenes = e1.script.scenes;
await run('sdp_update_episode', {
  projectId: pid, episodeId: e1.id,
  shots: [
    {
      id: e1.shots[0].id, sceneId: shot2Scenes[0].id, duration: 8, size: '近景', camera: '手持',
      note: '她蹲下', dialogue: '(S1) says: <d>[Chinese] 妈？</d>',
      assetIds: [addA.assetId, addB.assetId], storyboardIds: [addB.assetId],
      videoPrompt: 'Storyboard frame, low angle, she crouches by the door. <Subject 1> in <Picture 1>.',
    },
    {
      sceneId: shot2Scenes[1] ? shot2Scenes[1].id : shot2Scenes[0].id, duration: 6, size: '中景', camera: '固定',
      note: '她追到楼道', dialogue: '(S1) says: <d>[Chinese] 等等。</d>',
      videoPrompt: 'She runs to the corner as the fire door closes.',
    },
  ],
});
project = await store.readProject(pid);
assert.equal(project.episodes[0].shots.length, 2);
const firstShot = project.episodes[0].shots[0];
assert.deepEqual(firstShot.storyboardIds, [addB.assetId], 'storyboard id kept in its own field');
assert.equal(firstShot.assetIds.includes(addB.assetId), false, 'storyboard asset moved out of assetIds');

const tlRpc = await rpc('timeline', { projectId: pid, episodeId: project.episodes[0].id });
assert.equal(tlRpc.plan.total, 14);
assert.equal(tlRpc.plan.counts.shots, 2);
assert.equal(tlRpc.plan.counts.video, 0);
assert.match(tlRpc.text, /时间轴/);
assert.ok(tlRpc.plan.warnings.some((w) => w.includes('还没有视频')));

// ============================================================
// 12. 真实媒体生成（mock 接口）+ ffmpeg 片段/成片
// ============================================================
const boardPng = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000154a24f5f0000000049454e44ae426082', 'hex');
const boardPut = await store.putFile(pid, addB.assetId, 'image', boardPng, 'image/png');
await store.mutateProject(pid, (p) => {
  const a = p.assets.find((x) => x.id === addB.assetId);
  a.imageFile = boardPut.file;
  a.imageMime = boardPut.mime;
  a.status = 'done';
});
project = await store.readProject(pid);

const mediaDir = path.join(tmp, 'media');
fs.mkdirSync(mediaDir, { recursive: true });
function makeMedia(name, args) {
  const file = path.join(mediaDir, name);
  execFileSync('ffmpeg', ['-y'].concat(args).concat([file]), { stdio: 'ignore' });
  return fs.readFileSync(file);
}
let videoBytes = null;
let audioBytes = null;
try {
  videoBytes = makeMedia('shot.mp4', ['-f', 'lavfi', '-i', 'color=c=0x223344:s=180x320:d=1', '-r', '25', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-movflags', '+faststart']);
  audioBytes = makeMedia('line.mp3', ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'libmp3lame', '-q:a', '6']);
} catch (e) {
  console.log('ffmpeg unavailable, media tests skipped:', String(e.message || e).slice(0, 120));
}
if (videoBytes && audioBytes) {
  const realFetch = globalThis.fetch;
  function fakeJson(obj, status) {
    return {
      ok: (status || 200) < 300, status: status || 200,
      headers: { get: () => 'application/json' },
      async json() { return obj; },
      async text() { return JSON.stringify(obj); },
    };
  }
  function fakeBin(buf, mime) {
    return {
      ok: true, status: 200, headers: { get: () => mime },
      async arrayBuffer() { return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength); },
      async json() { throw new Error('not json'); },
      async text() { return ''; },
    };
  }
  let videoPosts = 0;
  const videoBodies = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    const method = String((init && init.method) || 'GET').toUpperCase();
    if (method === 'POST' && u.endsWith('/videos/generations')) {
      videoPosts += 1;
      try { videoBodies.push(JSON.parse(String((init && init.body) || '{}'))); } catch { videoBodies.push({}); }
      return fakeJson({ task_id: 'task_' + videoPosts, status: 'queued' });
    }
    if (u.includes('/videos/generations/task_')) {
      return fakeJson({ task_id: 'task', status: 'completed', data: [{ url: 'https://cdn.test/v.mp4' }] });
    }
    if (u === 'https://cdn.test/v.mp4') return fakeBin(videoBytes, 'video/mp4');
    if (u.endsWith('/audio/speech')) return fakeBin(audioBytes, 'audio/mpeg');
    throw new Error('unexpected fetch: ' + u);
  };
  try {
    async function waitJobRpc(jobId, ms) {
      // 真机（Termux）在高负载下跑视频批处理会超过 40 秒；给足 90 秒再判超时。
      const deadline = Date.now() + (ms || 90000);
      while (Date.now() < deadline) {
        const r = await rpc('jobGet', { jobId });
        if (r.job.status !== 'running') return r.job;
        await new Promise((res) => setTimeout(res, 300));
      }
      throw new Error('job timeout: ' + jobId);
    }

    const started = await rpc('videoBatch', { projectId: pid, episodeId: project.episodes[0].id, force: true });
    assert.equal(started.job.status, 'running');
    const videoJob = await waitJobRpc(started.job.id);
    assert.equal(videoJob.status, 'done', 'video job: ' + (videoJob.error || ''));
    project = await store.readProject(pid);
    assert.equal(project.episodes[0].shots.filter((s) => s.videoFile).length, 2, 'both shots got a video');
    assert.equal(project.episodes[0].shots[0].videoStatus, 'done');
    assert.ok(project.episodes[0].shots[0].videoDuration > 0);

    // 0.14：生成片段阶段已移除；视频生成后自动进资产库「成片」
    assert.equal(STAGE_IDS.includes('clips'), false, 'clips stage removed');
    const finals = project.assets.filter((a) => a.kind === 'final');
    assert.equal(finals.length, 2, 'each shot video becomes one final asset');
    finals.forEach((a) => {
      assert.ok(a.videoFile, 'final asset has a video file');
      assert.equal(a.episodeId, project.episodes[0].id, 'final asset linked to episode');
      const shot = project.episodes[0].shots.find((s) => s.id === a.shotId);
      assert.ok(shot, 'final asset linked to a shot');
      assert.equal(shot.videoFile, a.videoFile, 'final asset points at the shot video');
    });

    // 清除视频：镜头清空 + 成片资产删除 + 文件删掉
    const clearShot = project.episodes[0].shots[0];
    const clearedFile = clearShot.videoFile;
    const cleared = await rpc('videoClear', { projectId: pid, episodeId: project.episodes[0].id, shotId: clearShot.id });
    assert.equal(cleared.removed, true, 'clear reports a removed video');
    project = await store.readProject(pid);
    assert.equal(project.episodes[0].shots[0].videoFile, '', 'shot video cleared');
    assert.equal(project.episodes[0].shots[0].videoStatus, 'todo', 'shot status back to todo');
    assert.equal(project.assets.filter((a) => a.kind === 'final' && a.shotId === clearShot.id).length, 0, 'linked final asset removed');
    assert.equal(fs.existsSync(path.join(tmp, '.short-drama-pipeline', 'files', pid, clearedFile)), false, 'video file deleted');

    // 重新生成：成片资产按 shotId 原地重建（不重复堆卡）
    const regen = await rpc('videoGenerate', { projectId: pid, episodeId: project.episodes[0].id, shotId: clearShot.id });
    const regenJob = await waitJobRpc(regen.job.id);
    assert.equal(regenJob.status, 'done', 'regenerate: ' + (regenJob.error || ''));
    project = await store.readProject(pid);
    assert.equal(project.assets.filter((a) => a.kind === 'final').length, 2, 'regenerate restores exactly one final asset per shot');
    assert.ok(project.episodes[0].shots[0].videoFile, 'video restored');
    const firstBody = videoBodies.find((b) => String(b.prompt || '').includes('storyboard'))
      || videoBodies.find((b) => String(b.image_url || '').startsWith('data:image/'));
    assert.ok(firstBody, 'storyboard prompt/reference reached the video request');
    assert.match(String(firstBody.image_url), /^data:image\/png;base64,/, 'storyboard image sent as image_url');
    assert.match(String(firstBody.prompt), /diegetic ambience and foley only/i, 'video prompt carries the audio rule');
    assert.match(String(firstBody.prompt), /No speech, no voice-over, no narration, no reading of any text aloud/i, 'production notes must never be voiced');
    assert.doesNotMatch(String(firstBody.prompt), /PRODUCTION NOTES|她蹲下/, 'production metadata stays out of generation');

    const tts = await rpc('shotTTS', { projectId: pid, episodeId: project.episodes[0].id, shotId: project.episodes[0].shots[0].id });
    assert.ok(tts.project.episodes[0].shots[0].audioFile, 'tts wrote an audio file');
    assert.ok(tts.seconds > 0.5, 'tts measured seconds: ' + tts.seconds);
    assert.equal(tts.project.episodes[0].shots[0].audioText, '妈？');
    {
      const again = await rpc('shotTTS', { projectId: pid, episodeId: project.episodes[0].id, shotId: project.episodes[0].shots[0].id });
      assert.equal(again.same, true, 'identical shot take must report same:true');
      assert.equal(again.project.episodes[0].shots[0].audioFile, tts.project.episodes[0].shots[0].audioFile, 'identical shot take must not rewrite the file');
    }

    // v0.9.5: 声音卡「重生成」——参数没变时后端返回同一段音频，必须如实回 same 且不换文件/不刷时间
    {
      const first = await rpc('assetTTS', { projectId: pid, assetId: addV.assetId });
      const a1 = first.project.assets.find((a) => a.id === addV.assetId);
      assert.ok(a1.audioFile, 'asset tts wrote audio');
      assert.ok(a1.audioAt > 0, 'asset tts stamps audioAt');
      assert.equal(first.same, false, 'first take is a real change');
      const again = await rpc('assetTTS', { projectId: pid, assetId: addV.assetId });
      const a2 = again.project.assets.find((a) => a.id === addV.assetId);
      assert.equal(again.same, true, 'identical take must report same:true');
      assert.equal(a2.audioFile, a1.audioFile, 'identical take must not rewrite the file');
      assert.equal(a2.audioAt, a1.audioAt, 'identical take must not bump the stamp');
      const tool = await run('sdp_assets', { projectId: pid, action: 'tts', assetId: addV.assetId });
      assert.match(tool.text, /与上一版逐字节相同/, 'agent tool must report the cached take honestly');
    }

    const clipJob = await rpc('clipBuild', { projectId: pid, episodeId: project.episodes[0].id, sceneId: project.episodes[0].shots[0].sceneId });
    const clipDone = await waitJobRpc(clipJob.job.id);
    assert.equal(clipDone.status, 'done', 'clip job: ' + (clipDone.error || ''));
    project = await store.readProject(pid);
    assert.equal(project.episodes[0].clips.length, 1);
    const clip = project.episodes[0].clips[0];
    assert.ok(clip.file, 'clip file written');
    assert.ok(Math.abs(clip.duration - 8) < 1.5, 'clip duration ~8s, got ' + clip.duration);
    assert.ok(fs.existsSync(path.join(tmp, '.short-drama-pipeline', 'files', pid, clip.file)));

    const renderJob = await rpc('finalRender', { projectId: pid, episodeId: project.episodes[0].id, burnSubtitles: false, height: 480 });
    const renderDone = await waitJobRpc(renderJob.job.id, 90000);
    assert.equal(renderDone.status, 'done', 'render job: ' + (renderDone.error || ''));
    assert.ok(renderDone.result && renderDone.result.file, 'render result has a file');
    project = await store.readProject(pid);
    const final = project.episodes[0].final;
    assert.ok(final.file, 'final.file');
    assert.ok(final.subtitleFile, 'final.subtitleFile');
    assert.ok(Math.abs(final.duration - 14) < 1.6, 'final duration ~14s, got ' + final.duration);
    const filesDir = path.join(tmp, '.short-drama-pipeline', 'files', pid);
    assert.ok(fs.existsSync(path.join(filesDir, final.file)));
    assert.ok(fs.existsSync(path.join(filesDir, final.subtitleFile)));
    const srt = fs.readFileSync(path.join(filesDir, final.subtitleFile), 'utf8');
    assert.match(srt, /妈？/);
    assert.match(srt, /等等。/);

    const exp2 = await run('sdp_export', { projectId: pid, episodeId: project.episodes[0].id });
    for (const m of ['## 时间轴', '### 字幕', '## 生成片段', '## 成片', 'final-', '参考图（<Picture N> 按此顺序）：1 = 镜1']) {
      assert.ok(exp2.text.includes(m), 'export missing ' + m);
    }
    const status2 = await run('sdp_status', { projectId: pid, episodeId: project.episodes[0].id });
    assert.match(status2.text, /🎬 视频 2\/2/);
    const tlAfter = await run('sdp_timeline', { projectId: pid, episodeId: project.episodes[0].id });
    assert.match(tlAfter.text, /🎬/);
    assert.equal(tlAfter.total, 14);

    // 片段/成片任务完成后，job.result.project 必须能直接替换客户端状态
    assert.ok(renderDone.result.project && renderDone.result.project.episodes, 'job carries the updated project');

    // ============================================================
    // 12b. 自念段（B 方案）：放行一句人声 + 音色参考随请求发出 + 配音被拒
    // ============================================================
    const voiceAudioPut = await store.putFile(pid, addV.assetId, 'audio', audioBytes, 'audio/mpeg');
    await store.mutateProject(pid, (p) => {
      const a = p.assets.find((x) => x.id === addV.assetId);
      a.audioFile = voiceAudioPut.file;
      a.audioMime = voiceAudioPut.mime;
      a.name = '林小满·声纹参考';
      const s = p.episodes[0].shots[1];
      s.voiceId = addV.assetId;
      s.videoPrompt = 'Night interior, medium close-up. She reads the note, then speaks.\n'
        + '(S1) says: <d>[Chinese] 等等。</d>\nNo captions on screen.';
    });
    const shotB = (await store.readProject(pid)).episodes[0].shots[1];
    const voicedBatch = await rpc('videoBatch', {
      projectId: pid, episodeId: project.episodes[0].id, shotIds: [shotB.id], force: true,
    });
    const voicedJob = await waitJobRpc(voicedBatch.job.id);
    assert.equal(voicedJob.status, 'done', 'voiced video job: ' + (voicedJob.error || ''));
    const voicedBody = videoBodies[videoBodies.length - 1];
    assert.ok(Array.isArray(voicedBody.audios) && voicedBody.audios.length === 1, 'voice reference sent as audios');
    assert.ok(String(voicedBody.audios[0]).startsWith('data:audio/mpeg;base64,'), 'voice reference is a data URL');
    const voicedPrompt = String(voicedBody.prompt);
    assert.match(voicedPrompt,/Speak every tagged line exactly once/);
    assert.doesNotMatch(voicedPrompt,/exactly one spoken line|no second voice/i);
    const preview = await rpc('previewShotRequest',{projectId:pid,episodeId:project.episodes[0].id,shotId:shotB.id});
    assert.equal(preview.prompt,voicedPrompt);
    assert.doesNotMatch(JSON.stringify(preview),/base64,|apiKey/);
    assert.match(voicedPrompt, /Voice references: <Audio 1>[^\n]*are attached voice samples/i, 'prompt names the audio reference');
    assert.equal(/No speech, no voice-over/i.test(voicedPrompt), false, 'voiced shot must not forbid speech');
    assert.equal(/Dialogue is recorded separately/i.test(voicedPrompt), false, 'voiced shot must not say post-dub');

    await store.mutateProject(pid, p=>{
      p.episodes[0].shots[1].videoPrompt='The off-screen narrator (S1) says: <d>[Chinese] 等等。</d>';
    });
    const narrBatch=await rpc('videoBatch',{projectId:pid,episodeId:project.episodes[0].id,shotIds:[shotB.id],force:true});
    const narrJob=await waitJobRpc(narrBatch.job.id);
    assert.equal(narrJob.status,'done');
    const narrBody=videoBodies.at(-1);
    assert.equal(narrBody.audios.length,1);
    assert.match(narrBody.prompt,/Narration is off-screen Mandarin/);
    assert.doesNotMatch(narrBody.prompt,/no narration|no voice-over|by the on-screen subject/i);
    await store.mutateProject(pid,p=>{p.episodes[0].shots[1].videoPrompt=shotB.videoPrompt;});
    const ttsBlocked = await run('sdp_shot_tts', { projectId: pid, episodeId: project.episodes[0].id, shotIds: [shotB.id] });
    assert.match(ttsBlocked.text, /模型自己出声/, 'batch dubbing skips the voiced shot');
    assert.equal(((await store.readProject(pid)).episodes[0].shots[1].audioFile || ''), '', 'voiced shot gets no dub');

    // 面板禁用是第一道闸，服务端单段 RPC 是第二道
    const ttsRes = mockRes();
    await routes.find((r) => r.path.endsWith('/rpc')).handler(mockReq({
      body: Buffer.from(JSON.stringify({
        method: 'shotTTS',
        args: { projectId: pid, episodeId: project.episodes[0].id, shotId: shotB.id },
      })),
    }), ttsRes);
    assert.equal(ttsRes.statusCode, 400, 'single shotTTS must be rejected');
    assert.match(JSON.parse(ttsRes.body).error, /模型自己出声/);

    const tlVoiced = await run('sdp_timeline', { projectId: pid, episodeId: project.episodes[0].id });
    assert.equal(/第2段有台词但还没配音/.test(tlVoiced.text), false, 'voiced shot is not reported as missing dub');

    const epVoiced = await run('sdp_get_episode', { projectId: pid, episodeId: project.episodes[0].id });
    assert.match(epVoiced.text, /出声：模型自念（音色参考 声1/, 'export line shows the voice reference');

    // 自念 + 已有配音 = 双重人声，必须报出来；清掉后恢复
    await store.mutateProject(pid, (p) => {
      const s = p.episodes[0].shots[1];
      s.audioFile = 'fake-dub.mp3';
      s.audioSeconds = 1;
    });
    const tlDouble = await run('sdp_timeline', { projectId: pid, episodeId: project.episodes[0].id });
    assert.match(tlDouble.text, /又挂了配音/, 'double voice is flagged');
    await store.mutateProject(pid, (p) => {
      const s = p.episodes[0].shots[1];
      s.audioFile = '';
      s.audioSeconds = 0;
    });

    // v0.6: 参考图 9 张 + 参考音色 3 条，且 768p/比例按段下发
    const refIds9 = [];
    for (let i = 0; i < 9; i += 1) {
      const a = await run('sdp_assets', { projectId: pid, action: 'add', asset: { kind: 'prop', name: '参考' + (i + 1), prompt: 'prop ' + i } });
      const put = await store.putFile(pid, a.assetId, 'image', boardPng, 'image/png');
      await store.mutateProject(pid, (p) => {
        const x = p.assets.find((y) => y.id === a.assetId);
        x.imageFile = put.file; x.imageMime = put.mime;
      });
      refIds9.push(a.assetId);
    }
    const voiceIds3 = [addV.assetId];
    for (let i = 0; i < 2; i += 1) {
      const v = await run('sdp_assets', { projectId: pid, action: 'add', asset: { kind: 'voice', name: '音色' + (i + 2), prompt: 'voice', ttsText: '测试' } });
      const put = await store.putFile(pid, v.assetId, 'audio', audioBytes, 'audio/mpeg');
      await store.mutateProject(pid, (p) => {
        const x = p.assets.find((y) => y.id === v.assetId);
        x.audioFile = put.file; x.audioMime = put.mime;
      });
      voiceIds3.push(v.assetId);
    }
    await store.mutateProject(pid, (p) => {
      const shot = p.episodes[0].shots[1];
      shot.refIds = refIds9;
      shot.voiceIds = voiceIds3;
      shot.voiceId = voiceIds3[0];
      shot.aspect = '16:9';
      shot.resolution = 768;
    });
    const maxBatch = await rpc('videoBatch', {
      projectId: pid, episodeId: project.episodes[0].id, shotIds: [shotB.id], force: true,
    });
    const maxJob = await waitJobRpc(maxBatch.job.id);
    assert.equal(maxJob.status, 'done', 'max refs video job: ' + (maxJob.error || ''));
    const maxBody = videoBodies[videoBodies.length - 1];
    assert.equal(Array.isArray(maxBody.images) && maxBody.images.length, 9, 'nine reference images sent');
    assert.equal(maxBody.image, undefined, 'single image alias must not duplicate the batch');
    assert.equal(Array.isArray(maxBody.audios) && maxBody.audios.length, 3, 'three voice references sent');
    assert.equal(maxBody.resolution, '768p', 'shot resolution 768p sent');
    assert.equal(maxBody.size, '1366x768', '16:9 at 768 short side');
    assert.match(String(maxBody.prompt), /Reference images, in the order provided:/i);
    assert.match(String(maxBody.prompt), /9 = /, 'reference legend lists the ninth image');
    assert.match(String(maxBody.prompt), /<Audio 3>/i, 'third voice reference named');
    console.log('nine refs + three voices + 768p ok');
    console.log('voiced shot (self-speech + voice reference) ok');
  } finally {
    globalThis.fetch = realFetch;
  }
} else {
  console.log('media tests skipped');
}

// 13. 未引用文件清理：孤儿删除，被引用的成片保留
const orphan = await store.putNamedFile(pid, 'orphan-old.mp4', Buffer.from('orphan'));
// The filesystem may have sub-millisecond timestamps newer than Date.now().
fs.utimesSync(path.join(tmp,'.short-drama-pipeline','files',pid,orphan.file),1,1);
const pruned = await store.pruneFiles(pid, { minAgeMs: 0 });
assert.ok(pruned.removed >= 1, 'orphan removed');
assert.equal(fs.existsSync(path.join(tmp, '.short-drama-pipeline', 'files', pid, orphan.file)), false);
const pPruned = await store.readProject(pid);
assert.ok(fs.existsSync(path.join(tmp, '.short-drama-pipeline', 'files', pid, pPruned.episodes[0].final.file)), 'referenced final kept');
assert.ok(fs.existsSync(path.join(tmp, '.short-drama-pipeline', 'files', pid, keptRef)), 'asset reference image kept by prune');

// 13b. 删除分镜资产会清掉分镜段的 storyboardIds
const delBoard = await rpc('assetDelete', { projectId: pid, assetId: addB.assetId });
const pDelBoard = await store.readProject(pid);
assert.equal(pDelBoard.assets.some((a) => a.id === addB.assetId), false, 'board asset deleted');
assert.equal(pDelBoard.episodes[0].shots.some((s) => arr(s.storyboardIds).includes(addB.assetId)), false, 'board refs cleared');

// 14. 工具层错误路径与 ffmpeg 状态
const badVideo = await run('sdp_generate_video', { projectId: pid, shotIds: ['sh_missing'] });
assert.equal(badVideo.ok, false, 'invalid shot must fail');
const pAfter = await store.readProject(pid);
const secondEp = pAfter.episodes[1];
if (secondEp && secondEp.shots.length === 0) {
  const badRender = await run('sdp_render', { projectId: pid, episodeId: secondEp.id });
  assert.equal(badRender.ok, false, 'empty episode render must fail');
}
const statusTools = await run('sdp_status', { projectId: pid, episodeId: pAfter.episodes[0].id });
assert.match(statusTools.text, /ffmpeg/);

// 15. AI 补提示词：默认模型优先（带图），没有默认模型时回落识图接口
const fillCalls = [];
const fillAsset = (await store.readProject(pid)).assets.find((a) => a.id === addA.assetId);
assert.ok(fillAsset && fillAsset.imageFile, 'fill test asset has an image');
hostPicker = { currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) };
hostLlm = {
  resolveModelInfo: async () => ({ provider: 'deepseek', id: 'deepseek-chat', name: 'DeepSeek', inputModalities: ['text', 'image'] }),
  prepareCall: async (config) => ({
    config,
    // 复刻 LlmRuntime 的检查：流式参数里的 provider/model/reasoningEffort/temperature/maxTokens
    // 必须与 prepared config 逐字段一致，否则真实宿主会抛 INVALID_PREPARED_CALL。
    stream: (options) => (async function* () {
      const same = ['provider', 'model', 'reasoningEffort', 'temperature', 'maxTokens']
        .every((k) => options[k] === config[k]);
      if (!same) throw new Error('prepared LLM call config changed before adapter dispatch');
      fillCalls.push(options);
      yield { type: 'text-delta', index: 0, text: 'FILLED ' };
      yield { type: 'text-delta', index: 0, text: 'BY DEFAULT MODEL' };
      yield { type: 'finish', reason: { kind: 'stop' } };
    })(),
  }),
};
hostAttachments = {
  saveImage: async (input) => ({ id: 'att_fake', mediaType: input.mediaType, byteLength: input.data.length, width: 1, height: 1 }),
};
const filled = await rpc('assetFillPrompt', { projectId: pid, assetId: addA.assetId });
assert.equal(filled.text, 'FILLED BY DEFAULT MODEL\nProject visual style: ' + (await store.readProject(pid)).bible.styleAnchor, 'fill uses the default model');
const filledProject = await store.readProject(pid);
assert.equal(filledProject.assets.find((a) => a.id === addA.assetId).prompt, filled.text);
assert.equal(fillCalls.length, 1, 'one model call');
assert.equal(fillCalls[0].provider, 'deepseek');
assert.equal(fillCalls[0].model, 'deepseek-chat');
assert.ok(fillCalls[0].system && fillCalls[0].system.includes('prompt'), 'system prompt sent');
const fillContent = fillCalls[0].messages[0].content;
assert.equal(fillContent[0].type, 'text');
assert.ok(fillContent.some((b) => b.type === 'image'), 'image attached because the model declares image input');

assert.match(fillContent[0].text, /Visual style:/);
const stylePreview = await rpc('assetStylePreview', {projectId:pid, assetId:addA.assetId});
assert.equal(stylePreview.text, filled.text);
assert.equal((await store.readProject(pid)).rev, filledProject.rev);
// 15.4 变体卡补词（0.50）：按主卡的提示词设置（道具 / 角色）+ 母版卡提示词 + 本卡现有提示词拼 system
{
  const propAdd = await run('sdp_assets', {
    projectId: pid, action: 'add',
    asset: { kind: 'prop', name: '怀表', prompt: 'Brass pocket watch, patina on the lid.' },
  });
  const propVar = await run('sdp_assets', {
    projectId: pid, action: 'add',
    asset: {
      parentId: propAdd.assetId, name: '怀表 · 表盖打开',
      desc: '表盖打开，露出表盘与指针', prompt: 'Open pocket watch, inner lid and hands visible.',
    },
  });
  fillCalls.length = 0;
  await rpc('assetFillPrompt', { projectId: pid, assetId: propVar.assetId });
  const variantSystem = fillCalls[0].messages[0].content[0].text;
  assert.match(variantSystem, /Rule for the master card \(prop\)/, 'variant fill takes the prop rule from the master card');
  assert.match(variantSystem, /Prop reference sheet of 怀表/, 'the prop rule is rendered with the master card name');
  assert.match(variantSystem, /Brass pocket watch, patina on the lid\./, 'master card prompt is passed in');
  assert.match(variantSystem, /表盖打开，露出表盘与指针/, 'the card’s own state note is passed in');
  assert.match(variantSystem, /Open pocket watch, inner lid and hands visible\./, 'the card’s existing prompt is kept as content');
  // 0.49.2：道具变体沿用道具卡那张卡的版式（视图 / 排列 / 背景 / 光线），只换状态
  assert.match(variantSystem, /SAME kind of card as the master card, for the same object in another state/);
  assert.match(variantSystem, /it overrides any general one-view rule above/, 'the prop layout wins over the one-view rule');
  assert.match(variantSystem, /same views in the same order, same layout, same light, same background/);
  assert.match(variantSystem, /This is the exact card format to follow/, 'master prompt is labelled as the format to follow');
  assert.doesNotMatch(variantSystem, /ONE variant of that master card/, 'prop variants are not reduced to a single hero view');
  const unitProp = buildAssetPrompt({
    settings: {}, kind: 'variant', name: '怀表 · 表盖打开', desc: '表盖打开',
    hasImage: true, draft: 'Open pocket watch.',
    parent: { kind: 'prop', name: '怀表', prompt: 'Brass pocket watch.', desc: '黄铜怀表，表壳有磨痕' },
  });
  assert.match(unitProp.system, /黄铜怀表，表壳有磨痕/, 'master card bible description is passed in');
  assert.match(unitProp.system, /superseded by the master rule/, 'a single-view draft is superseded for prop sheets');
  // 角色变体仍是一张图一个变化（表情 / 造型本身就是单张），不套角色卡的转身图
  const unitChar = buildAssetPrompt({
    settings: {}, kind: 'variant', name: '周建军 · 微笑', desc: '轻微笑',
    hasImage: true,
    parent: { kind: 'character', name: '周建军', prompt: 'Character turnaround sheet.' },
  });
  assert.match(unitChar.system, /ONE variant of that master card/, 'character variants stay one image, one view');
  // 场景变体走「场景机位」那条；主场景规则钉死 45° 俯角，会把平视图 / 反打钉回俯拍，不能混进来
  const unitScene = buildAssetPrompt({
    settings: {}, kind: 'variant', name: '控制室 · 俯视', desc: '机位：90° 正俯',
    hasImage: true,
    parent: { kind: 'scene', name: '控制室', prompt: 'Control room, wide shot.' },
  });
  assert.match(unitScene.system, /Angle rule shared by every card of this location/, 'scene variants use the scene angle rule');
  assert.doesNotMatch(unitScene.system, /looking DOWN into the room/, 'scene master camera rule stays on the master card');
  const unitRole = buildAssetPrompt({
    settings: {}, kind: 'variant', name: '怀表 · 表盖打开', hasImage: false, h3Role: 'mechanism',
    parent: { kind: 'prop', name: '怀表', prompt: 'Brass pocket watch.' },
  });
  assert.match(unitRole.system, /Reference use in the ad: function and structure/, 'reference use reaches the prompt');
}

// 15.5 提示词设置（0.31）：设置分区、自定义提示词真的进 system、agent 工具能读写
const promptMeta = await rpc('promptsGet');
for (const key of ['brief', 'bible', 'script', 'shots', 'shotOptimize', 'assetSystem',
  'assetCharacter', 'assetScene', 'assetProp', 'assetStoryboard', 'assetVoice', 'assetVariant', 'assetOther']) {
  assert.equal(typeof promptMeta.defaults[key], 'string', 'builtin default missing: ' + key);
  assert.equal(promptMeta.prompts[key], '', 'prompts start empty (= builtin): ' + key);
  assert.ok(Array.isArray(promptMeta.placeholders[key]), 'placeholder list missing: ' + key);
}
assert.ok(promptMeta.defaults.brief.includes('{{projectName}}'), 'builtin brief prompt keeps its variables');
assert.ok(promptMeta.defaults.assetVoice.includes('音色'), 'builtin voice rule present');
assert.ok(promptMeta.defaults.assetVoice.includes('4–6 秒'));
assert.ok(promptMeta.defaults.assetVoice.includes('20–26 个汉字'), 'builtin voice rule keeps 20–26 characters');
// 音色卡的补词 prompt 不混入生图口径（参考图 / 视觉总锚），并要求只输出成品卡
const voiceBuild = buildAssetPrompt({
  settings: {}, kind: 'voice', name: '林小满', desc: '女声，中低音，气声多',
  styleAnchor: '冷蓝灰', projectName: '门缝里的字条', hasImage: false, draft: '',
});
assert.doesNotMatch(voiceBuild.system, /attached image|visual anchor/i, 'voice prompt carries no image-card language');
assert.match(voiceBuild.system, /TTS/, 'voice prompt names its consumer');
assert.match(voiceBuild.system, /finished card/, 'voice prompt forbids extra sections');
const savedPrompt = await run('sdp_prompts', { action: 'set', key: 'assetCharacter', text: 'MARKER-CHAR {{name}} :: 只写轮廓。' });
assert.match(savedPrompt.text, /已更新 assetCharacter/);
await run('sdp_prompts', { action: 'set', key: 'assetSystem', text: 'MARKER-SYS 通用指令。' });
const afterSet = await rpc('promptsGet');
assert.equal(afterSet.prompts.assetCharacter, 'MARKER-CHAR {{name}} :: 只写轮廓。', 'custom prompt persisted');
assert.ok(afterSet.prompts.assetScene === '', 'other prompt keys untouched (single-key merge)');
const promptRead = await run('sdp_prompts', { action: 'get', key: 'assetCharacter' });
assert.match(promptRead.text, /MARKER-CHAR/, 'agent tool reads the custom prompt');
assert.match(promptRead.text, /自定义/, 'agent tool marks it custom');
const promptList = await run('sdp_prompts', { action: 'list' });
assert.match(promptList.text, /assetVoice/, 'list shows every key');
assert.match(promptList.text, /已自定义/, 'list marks the edited key');

// 自定义的角色规则替换掉内置那条，{{name}} 换成资产名，草稿也带上
fillCalls.length = 0;
const filledCustom = await rpc('assetFillPrompt', { projectId: pid, assetId: addA.assetId });
assert.equal(filledCustom.text, filled.text);
const customCall = fillCalls[fillCalls.length - 1];
const customSystem = customCall.messages[0].content[0].text;
assert.match(customSystem, /MARKER-CHAR 林小满/, 'custom rule rendered with the asset name');
assert.equal(customSystem.includes('Character reference sheet of'), false, 'custom rule replaces the builtin one');
assert.match(customCall.system, /MARKER-SYS/, 'custom global instruction reaches the system slot');
await run('sdp_prompts', { action: 'reset', key: 'assetCharacter' });
await run('sdp_prompts', { action: 'reset', key: 'assetSystem' });
assert.equal((await rpc('promptsGet')).prompts.assetCharacter, '', 'reset clears back to builtin');
const restoredCall = (await rpc('assetFillPrompt', { projectId: pid, assetId: addA.assetId }), fillCalls[fillCalls.length - 1]);
assert.match(restoredCall.messages[0].content[0].text, /Character reference sheet of 林小满/, 'builtin rule comes back after reset');

// 15.6 画风预设（0.33）：设置里整组存、导入小说写进立项、工具能读写
const styles0 = await rpc('stylesGet');
assert.ok(Array.isArray(styles0.presets) && styles0.presets.length >= 4, 'builtin style presets ship');
assert.ok(styles0.presets.every((s) => s.id && s.name && s.prompt), 'style preset needs id / name / prompt');
assert.deepEqual(styles0.presets, styles0.defaults, 'empty settings fall back to the builtin styles');
const savedStyles = await rpc('stylesSave', {
  presets: [
    { id: 'ink', name: '水墨测试', prompt: 'STYLE-MARKER 宣纸与墨色。' },
    { id: 'ink', name: '重名第二条', prompt: '重名 id 会被去重。' },
    { name: '只有名字' },
  ],
});
assert.equal(savedStyles.presets.length, 3, 'three styles saved');
assert.notEqual(savedStyles.presets[0].id, savedStyles.presets[1].id, 'duplicate ids are made unique');
assert.equal(savedStyles.presets[0].name, '水墨测试');
assert.equal(savedStyles.presets[2].name, '只有名字', 'name-only preset kept (empty prompt allowed)');
assert.deepEqual((await rpc('promptsGet')).styles, undefined, 'styles are not mixed into prompts');

// 导入小说时选画风 + 画幅 → 画风写进设定集视觉总锚（= 立项画风），画幅写进立项
const styleProject = (await rpc('projectCreate', { name: '画风测试' })).project;
const styleImport = await rpc('novelImport', {
  id: styleProject.id,
  text: '第1章 起点\n林小雨在雨里等车。\n第2章 转折\n她决定离开。',
  styleId: 'ink', aspect: '16:9',
});
assert.equal(styleImport.chapters.length, 2, 'two chapters imported');
assert.equal(styleImport.created, 1, 'first chapter reuses the placeholder episode');
const styleProj = await store.readProject(styleProject.id);
assert.equal(styleProj.bible.styleAnchor, 'STYLE-MARKER 宣纸与墨色。', 'picked style lands in the bible style anchor');
assert.equal(styleProj.brief.aspect, '16:9', 'picked aspect lands in the brief');
assert.equal(Object.prototype.hasOwnProperty.call(styleProj.brief, 'style'), false, 'no separate brief.style any more');
assert.equal(Object.prototype.hasOwnProperty.call(styleProj.brief, 'resolution'), false, 'no brief.resolution any more');
const styleProjectText = await run('sdp_get_project', { projectId: styleProject.id });
assert.match(styleProjectText.text, /画风 \/ 风格锚：STYLE-MARKER/, 'project view shows the style anchor as the art style');

// agent 工具：画风就是 bible.styleAnchor，只改这一处
await run('sdp_update_project', {
  projectId: styleProject.id,
  bible: { styleAnchor: '重写的画风' },
});
assert.equal((await store.readProject(styleProject.id)).bible.styleAnchor, '重写的画风');

// 整项目保存一轮：画风不丢
const styleRoundTripProject = await store.readProject(styleProject.id);
const styleSaved = await rpc('projectSave', {
  id: styleProject.id, project: styleRoundTripProject, baseRev: styleRoundTripProject.rev,
});
assert.equal(styleSaved.project.bible.styleAnchor, '重写的画风');

// 空数组 = 恢复内置那一组
const styleRestored = await rpc('stylesSave', { presets: [] });
assert.deepEqual(styleRestored.presets, styles0.defaults, 'empty presets restore the builtin styles');

// 分镜优化：模板变量渲染 + 只返回文本、不写回项目
await run('sdp_prompts', { action: 'set', key: 'shotOptimize', text: 'OPT {{title}} / {{duration}}s / {{aspect}} / {{refs}} refs' });
const optEp = (await store.readProject(pid)).episodes[0];
const optShot = optEp.shots[0];
const beforeOpt = optShot.videoPrompt;
fillCalls.length = 0;
const unsafeOpt = mockRes();
await routes.find((r) => r.path.endsWith('/rpc')).handler(mockReq({
  body: Buffer.from(JSON.stringify({ method: 'optimizePrompt', args: { text: '<Picture 1> <d>[Chinese] 等等。</d>' } })),
}), unsafeOpt);
assert.equal(unsafeOpt.statusCode, 400);
assert.match(unsafeOpt.body, /保留原稿/);
const opt = await rpc('optimizePrompt', {
  text: 'A quiet room.', projectId: pid, episodeId: optEp.id, shotId: optShot.id,
});
assert.equal(opt.text, 'FILLED BY DEFAULT MODEL', 'optimize returns the model text');
const optCall = fillCalls[fillCalls.length - 1];
assert.match(optCall.system, /^OPT /, 'custom shot-optimize template is the system prompt');
assert.match(optCall.system, new RegExp('' + Math.round(optShot.duration) + 's'), 'duration is rendered into the template');
assert.match(optCall.messages[0].content[0].text, /参考提示词原文/, 'original prompt is sent as the user message');
assert.equal((await store.readProject(pid)).episodes[0].shots[0].videoPrompt, beforeOpt, 'optimize never writes back');
await run('sdp_prompts', { action: 'reset', key: 'shotOptimize' });
const optEmpty = mockRes();
await routes.find((r) => r.path.endsWith('/rpc')).handler(mockReq({
  body: Buffer.from(JSON.stringify({ method: 'optimizePrompt', args: { text: '  ' } })),
}), optEmpty);
assert.equal(optEmpty.statusCode, 400, 'empty prompt optimize must fail');
const badPromptKey = await run('sdp_prompts', { action: 'set', key: 'nope', text: 'x' });
assert.equal(badPromptKey.ok, false, 'unknown prompt key must fail');
console.log('prompt settings ok');

// AI 翻译：只返回译文，绝不写回参考提示词
const beforeTranslate = (await store.readProject(pid)).episodes[0].shots[0].videoPrompt;
const tr = await rpc('translatePrompt', { text: '雨夜，她蹲下捡起字条。', target: 'en' });
assert.equal(tr.target, 'en', 'translate target');
assert.equal(tr.text, 'FILLED BY DEFAULT MODEL', 'translate uses the default model');
assert.equal((await store.readProject(pid)).episodes[0].shots[0].videoPrompt, beforeTranslate, 'translation must not overwrite the prompt');
const trEmpty = mockRes();
await routes.find((r) => r.path.endsWith('/rpc')).handler(mockReq({
  body: Buffer.from(JSON.stringify({ method: 'translatePrompt', args: { text: '   ' } })),
}), trEmpty);
assert.equal(trEmpty.statusCode, 400, 'empty prompt translate must fail');
console.log('translate prompt ok');

// 旧版六字段数据：读项目时一次性折成一条提示词正文（旧字段不再写回）
const legacyProject = await store.readProject(pid);
const legacySource = legacyProject.episodes[0].shots[0];
const legacyRaw = {
  id: legacySource.id, sceneId: legacySource.sceneId, title: legacySource.title,
  duration: 4, refIds: legacySource.refIds.slice(), voiceIds: legacySource.voiceIds.slice(),
  videoPrompt: '',
  six: {
    subject_definitions: '<Subject 1> 是 <Picture 1> 中的 林小满：短发。',
    summary: '一段约 4 秒的连续镜头：她回头。',
    retention_analysis: '保持脸与发型。',
    detailed_description: '[Shot 1] 0.0s–4.0s：近景，她回头。台词：<d>[Chinese] 妈？</d>',
    overall_soundscape: '楼道回声、纸箱摩擦。',
    non_diegetic_music: '无（不生成背景音乐）。',
  },
  compose: {
    mode: 'six', fieldsEdited: true, style: '35mm 胶片颗粒',
    six: {
      subject_definitions: '<Subject 1> 是 <Picture 1> 中的 林小满：短发。',
      summary: '一段约 4 秒的连续镜头：她回头。',
      retention_analysis: '保持脸与发型。',
      detailed_description: '[Shot 1] 0.0s–4.0s：近景，她回头。\n台词：%1$s',
      overall_soundscape: '楼道回声、纸箱摩擦。',
      non_diegetic_music: '无（不生成背景音乐）。',
    },
    dialogue: [{ speaker: '<Subject 1>', tone: '低声压着气', line: '妈？' }],
  },
};
const migratedProject = normalizeProject(Object.assign({}, legacyProject, {
  episodes: [Object.assign({}, legacyProject.episodes[0], { shots: [legacyRaw] })],
}));
const migratedShot = migratedProject.episodes[0].shots[0];
assert.match(migratedShot.videoPrompt, /^subject_definitions:/, 'legacy six fields fold into one prompt body');
assert.match(migratedShot.videoPrompt, /画风：35mm 胶片颗粒/, 'legacy style line is kept on the body');
assert.match(migratedShot.videoPrompt, /<d>\[Chinese\] 妈？<\/d>/, 'legacy dialogue is kept as a <d> line');
assert.equal(migratedShot.videoPrompt.includes('%1$s'), false, 'no placeholder survives migration');
assert.equal(Object.prototype.hasOwnProperty.call(migratedShot, 'six'), false, 'legacy six field is dropped');
assert.equal(Object.prototype.hasOwnProperty.call(migratedShot, 'compose'), false, 'legacy compose field is dropped');
console.log('legacy six migration ok');

// 工具写提示词正文：videoPrompt 整段保存、原样读回，不再接受 six / compose
const plainProj = await store.readProject(pid);
const plainEp = plainProj.episodes[0];
const plainTarget = plainEp.shots[0];
const plainPrompt = 'subject_definitions:\n<Subject 1> 是 林小满。\n\ndetailed_description:\n[Shot 1] 她回头。\n台词：<d>[Chinese] 妈？</d>';
await run('sdp_update_episode', {
  projectId: pid, episodeId: plainEp.id,
  shots: plainEp.shots.map((s) => Object.assign(
    { id: s.id, sceneId: s.sceneId, duration: s.duration, title: s.title, refIds: s.refIds, voiceIds: s.voiceIds, videoPrompt: s.videoPrompt },
    s.id === plainTarget.id ? { videoPrompt: plainPrompt } : {},
  )),
});
const plainAfter = (await store.readProject(pid)).episodes[0].shots.find((s) => s.id === plainTarget.id);
assert.equal(plainAfter.videoPrompt, plainPrompt, 'videoPrompt is stored and read back verbatim');
assert.equal(Object.prototype.hasOwnProperty.call(plainAfter, 'six'), false, 'no six field on new shots');
assert.equal(Object.prototype.hasOwnProperty.call(plainAfter, 'compose'), false, 'no compose field on new shots');
assert.ok(checkStage(await store.readProject(pid), 'shots', (await store.readProject(pid)).episodes[0]).ok, 'prompt body passes the shots gate');
console.log('plain prompt body ok');

// 默认模型不可用时回落识图接口；两者都没有就报错
hostLlm = null;
const fillFail = mockRes();
await routes.find((r) => r.path.endsWith('/rpc')).handler(mockReq({
  body: Buffer.from(JSON.stringify({ method: 'assetFillPrompt', args: { projectId: pid, assetId: addA.assetId } })),
}), fillFail);
assert.equal(fillFail.statusCode, 400, 'no model + no vision must fail');
assert.match(JSON.parse(fillFail.body).error, /识图|默认模型/, 'error names the missing provider');
console.log('fill prompt via default model ok');

// 16.5 森林老李技能：根上下文的 skills 注册表可能为空，必须能落到文件系统
const fakeHome = fs.mkdtempSync(path.join(process.cwd(), '.test-dsh-home-'));
fs.mkdirSync(path.join(fakeHome, 'skills', 'forest-laoli-h3'), { recursive: true });
fs.writeFileSync(path.join(fakeHome, 'skills', 'forest-laoli-h3', 'SKILL.md'), [
  '---',
  'name: forest-laoli-h3',
  'description: fake skill',
  '---',
  '',
  '# fake H3 skill body',
].join('\n'));
const oldDshHome = process.env.DSH_HOME;
process.env.DSH_HOME = fakeHome;
try {
  const fsSkill = await loadH3Skill({ get: () => null }, tmp);
  assert.equal(fsSkill.source, 'filesystem', 'skill falls back to the filesystem');
  assert.match(fsSkill.content, /fake H3 skill body/, 'frontmatter stripped');
  assert.ok(fsSkill.basePath.endsWith('forest-laoli-h3'), 'resource base kept');
} finally {
  process.env.DSH_HOME = oldDshHome;
  fs.rmSync(fakeHome, { recursive: true, force: true });
}
console.log('h3 skill filesystem fallback ok');

// 17. 小说 → 漫剧老李：默认模型分两段生成，直接写进项目
const h3Proj = await run('sdp_create_project', { name: 'H3 生成测试', logline: '', genre: '' });
const h3Pid = h3Proj.projectId;
const h3Novel = [
  '第一章 门缝',
  '林小满加班回来，脚背碰到一张对折的字条。',
  '',
  '第二章 字迹',
  '手机灯下，字迹和母亲一模一样。',
].join('\n');
await run('sdp_import_novel', { projectId: h3Pid, text: h3Novel, title: '门缝里的字条' });
hostSkills = {
  get: async (name) => {
    assert.equal(name, 'forest-laoli-h3');
    return { name, content: 'FAKE forest-laoli-h3 SKILL: six fields, 4-15s, <d> dialogue.', resourceBase: { kind: 'opaque' } };
  },
};

const h3Script = JSON.stringify({
  brief: { logline: '门缝里的字条', genre: '悬疑', audience: '短剧用户', tone: '冷' },
  bible: {
    worldview: '南方老城出租楼。',
    styleAnchor: '低饱和冷调，室内单一窗光',
    characters: [{ name: '林小满', desc: '28 岁，短发，米色风衣' }],
    scenes: [{ name: '出租屋玄关', desc: '狭窄，旧瓷砖，门缝下一线灯' }],
    props: [{ name: '字条', desc: '对折的白色便签，边角起毛' }],
    voices: [{ name: '林小满', gender: 'female', desc: '中低音，气声多，尾音收住', ttsText: '楼道里的灯又坏了' }],
  },
  scenes: [
    { heading: '第1场 夜·出租屋玄关', body: '林小满蹲下捡起字条。林小满（低声）："妈？"' },
    { heading: '第2场 夜·玄关灯下', body: '她把字条凑到手机灯下。林小满（发抖）："这字……"' },
  ],
  assets: [
    { kind: 'character', name: '林小满', prompt: 'Character sheet, Lin Xiaoman, 28, short black hair, 3 views, neutral.' },
    { kind: 'scene', name: '出租屋玄关', prompt: 'Empty narrow hallway, old tiles, one shaft of light under the door.' },
    { kind: 'prop', name: '字条', prompt: 'A folded white note, worn edges, single object, plain background.' },
    { kind: 'voice', name: '林小满', gender: 'female', prompt: 'low pitch, slightly hoarse, slow even pace, soft breath, late twenties, standard Mandarin', ttsText: '楼道里的灯又坏了' },
  ],
});
const h3Shot = JSON.stringify({
  shots: [{
    title: '段01 门缝里的字条',
    duration: 8,
    six: {
      subject_definitions: '<Subject 1> is the young woman in Picture 1: short black hair, beige trench coat. <Subject 2> is the narrow hallway in Picture 2: old tiles.',
      summary: 'She crouches and picks up a folded note from the floor.',
      retention_analysis: 'The woman and the hallway are fully_preserved; the note is partially_preserved.',
      detailed_description: '[Shot 1] The camera holds still; she crouches on the old tiles, her fingertips touch the folded note, and she says in a low quiet voice: <d>[Chinese] 妈？</d> The camera holds still and the frame holds for one second.',
      overall_soundscape: 'Room tone, a distant elevator hum, paper rustle.',
      non_diegetic_music: 'None.',
    },
    refs: ['林小满', '出租屋玄关', '字条'],
    voices: ['林小满'],
  }],
});
let h3Calls = 0;
hostLlm = {
  resolveModelInfo: async () => ({ provider: 'deepseek', id: 'deepseek-chat', name: 'DeepSeek', inputModalities: ['text'] }),
  prepareCall: async (config) => ({
    config,
    stream: (options) => (async function* () {
      h3Calls += 1;
      const marker = options.system.includes('H3:SHOTS') ? 'shots' : 'script';
      const text = marker === 'shots' ? (h3Calls%3===0?h3Shot.replace('妈？','这字……'):h3Shot) : h3Script;
      yield { type: 'text-delta', index: 0, text };
      yield { type: 'finish', reason: { kind: 'stop' } };
    })(),
  }),
};
const h3Info = await rpc('h3Info', {});
assert.equal(h3Info.model, true, 'h3Info sees the default model');
assert.equal(h3Info.skill, true, 'h3Info finds the skill');
const startedH3 = await rpc('h3Generate', { projectId: h3Pid, count: 1 });
assert.ok(startedH3.job && startedH3.job.id, 'h3Generate returns a job');
let h3Job = null;
for (let i = 0; i < 120; i += 1) {
  h3Job = (await rpc('jobGet', { jobId: startedH3.job.id })).job;
  if (h3Job.status !== 'running') break;
  await new Promise((r) => setTimeout(r, 30));
}
assert.equal(h3Job.status, 'done', 'h3 job done: ' + h3Job.error);
assert.equal(h3Job.result.episodes, 1, 'one episode generated');
assert.ok(h3Job.result.shots >= 2, 'scenes produced shots');
assert.equal(h3Calls, 3, 'one script call + one shot call per scene');
const h3Project = await store.readProject(h3Pid);
assert.equal(h3Project.brief.logline, '门缝里的字条', 'brief written');
assert.ok(h3Project.bible.characters.some((c) => c.name === '林小满'), 'bible character written');
assert.ok(h3Project.bible.styleAnchor.includes('冷调'), 'style anchor written');
const h3Ep = h3Project.episodes.find((e) => e.chapterIndex === 1);
assert.equal(h3Ep.script.scenes.length, 2, 'scene script replaced');
assert.ok(h3Ep.shots.length >= 2, 'shots written');
assert.equal(h3Ep.stage, 'shots', 'episode moved to shots stage');
const h3Shot0 = h3Ep.shots[0];
assert.ok(h3Shot0.videoPrompt.includes('<d>[Chinese]'), 'dialogue kept in the H3 prompt body');
assert.match(h3Shot0.videoPrompt, /^subject_definitions:/, 'H3 six blocks are flattened into one prompt body');
assert.match(h3Shot0.videoPrompt, /overall_soundscape:/, 'soundscape stays in the prompt body');
assert.equal(Object.prototype.hasOwnProperty.call(h3Shot0, 'six'), false, 'no six field on H3 shots');
assert.equal(h3Shot0.refIds.length, 3, 'picture slots mounted in order');
assert.equal(h3Project.assets.find((a) => a.kind === 'voice' && a.name === '林小满').gender, 'female', 'H3 voice card keeps gender');
const h3Assets = h3Project.assets;
const h3Char = h3Assets.find((a) => a.kind === 'character' && a.name === '林小满');
const h3Scene = h3Assets.find((a) => a.kind === 'scene' && a.name === '出租屋玄关');
const h3Prop = h3Assets.find((a) => a.kind === 'prop' && a.name === '字条');
const h3Voice = h3Assets.find((a) => a.kind === 'voice' && a.name === '林小满');
assert.ok(h3Char && h3Scene && h3Prop && h3Voice, 'four asset kinds created');
assert.equal(h3Voice.ttsText, '楼道里的灯又坏了', 'voice audition text kept');
assert.equal(h3Char.refId, h3Project.bible.characters.find((c) => c.name === '林小满').id, 'asset bound to bible entity');
assert.deepEqual(h3Shot0.refIds, [h3Char.id, h3Scene.id, h3Prop.id], 'refIds follow <Picture N> order');
assert.equal(h3Shot0.voiceIds.length, 0, 'voice card without audio is not hard-mounted');
// 连续生成两集：第二集复用已有人物/场景卡，不重复建
const startedTwo = await rpc('h3Generate', { projectId: h3Pid, count: 2 });
let twoJob = null;
for (let i = 0; i < 160; i += 1) {
  twoJob = (await rpc('jobGet', { jobId: startedTwo.job.id })).job;
  if (twoJob.status !== 'running') break;
  await new Promise((r) => setTimeout(r, 20));
}
assert.equal(twoJob.status, 'done', 'two-episode job done: ' + twoJob.error);
assert.equal(twoJob.result.episodes, 2, 'two episodes generated');
const pTwo = await store.readProject(h3Pid);
assert.equal(pTwo.assets.filter((a) => a.kind === 'character' && a.name === '林小满').length, 1, 'character card reused');
assert.ok(pTwo.episodes.find((e) => e.chapterIndex === 2).shots.length >= 2, 'second episode got shots');

// 缺图时必须明确报错，而不是让 <Picture 1..3> 静默前移
const pTwoEp1 = pTwo.episodes.find((e) => e.chapterIndex === 1);
const missingRefJob = await rpc('videoGenerate', { projectId: h3Pid, episodeId: pTwoEp1.id, shotId: pTwoEp1.shots[0].id });
let missingRef = null;
for (let i = 0; i < 60; i += 1) {
  missingRef = (await rpc('jobGet', { jobId: missingRefJob.job.id })).job;
  if (missingRef.status !== 'running') break;
  await new Promise((r) => setTimeout(r, 20));
}
assert.equal(missingRef.status, 'failed', 'video generation fails when refs have no image');
assert.match(missingRef.error, /参考图/, 'error names the missing reference images');

// 提示词正文：工具写入即原样保存，旧版六字段/rawPrompt 数据在读取时迁移
const cpCreate = await run('sdp_create_project', { name: '提示词正文' });
const cpId = cpCreate.projectId;
let cp = await store.readProject(cpId);
const cpEp = cp.episodes[0];
const bodyText = 'subject_definitions:\n<Subject 1> 是 <Picture 1> 中的 陈老。\n\ndetailed_description:\n[Shot 1] 陈老弯腰。台词：<d>[Chinese] 开元二十一年。癸酉。</d>';
await run('sdp_update_episode', {
  projectId: cpId, episodeId: cpEp.id,
  shots: [{ id: 'sh_body_1', duration: 3.5, videoPrompt: bodyText }],
});
cp = await store.readProject(cpId);
assert.equal(cp.episodes[0].shots[0].videoPrompt, bodyText, 'body saved verbatim');
assert.ok(checkStage(cp, 'shots', cp.episodes[0]).ok, 'prompt body passes the shots gate');
assert.equal(cp.episodes[0].shots[0].refIds.length, 0, 'no implicit refs');

// 旧版：videoPrompt 为空、内容在 six / compose 里 → 读项目时折成正文
await store.mutateProject(cpId, (proj) => {
  const s2 = proj.episodes[0].shots[0];
  s2.videoPrompt = '';
  s2.rawPrompt = 'RAW SNAPSHOT ONLY';
  s2.six = {};
  s2.compose = { mode: 'raw', six: {}, originalPrompt: '', fieldsEdited: false };
});
cp = await store.readProject(cpId);
const legacy = cp.episodes[0].shots[0];
assert.equal(legacy.videoPrompt, 'RAW SNAPSHOT ONLY', 'legacy rawPrompt falls back to the body');
assert.equal(Object.prototype.hasOwnProperty.call(legacy, 'rawPrompt'), false, 'rawPrompt is dropped after migration');
assert.equal(Object.prototype.hasOwnProperty.call(legacy, 'compose'), false, 'compose is dropped after migration');

hostLlm = null;
const noModel = mockRes();
await routes.find((r) => r.path.endsWith('/rpc')).handler(mockReq({
  body: Buffer.from(JSON.stringify({ method: 'h3Generate', args: { projectId: h3Pid, count: 1 } })),
}), noModel);
assert.equal(noModel.statusCode, 400, 'h3Generate without default model fails');
assert.match(JSON.parse(noModel.body).error, /默认模型/, 'error names the missing model');
console.log('h3 novel generation ok');

// 0.24：变体卡（kind='variant' + parentId；场景 = 角度，道具 = 角度 / 状态）
{
  const ap = await run('sdp_create_project', { name: '变体素材测试' });
  const apid = ap.projectId;
  const scene = await run('sdp_assets', {
    projectId: apid, action: 'add',
    asset: { kind: 'scene', name: '控制室', prompt: 'Control room, wide shot.' },
  });
  const prop = await run('sdp_assets', {
    projectId: apid, action: 'add',
    asset: { kind: 'prop', name: '怀表', prompt: 'Brass pocket watch.', aspect: '1:1' },
  });
  const character = await run('sdp_assets', {
    projectId: apid, action: 'add',
    asset: { kind: 'character', name: '周建军', prompt: 'Character reference sheet, 2:3.', aspect: '2:3' },
  });
  const sceneId = scene.assetId;
  const propId = prop.assetId;
  const charId = character.assetId;
  // kind='angle' 是 0.23 的旧名，工具仍接受；kind 可省（传 parentId 即按变体卡建）
  const a1 = await run('sdp_assets', {
    projectId: apid, action: 'add',
    asset: { kind: 'angle', parentId: sceneId, name: '控制室 · 反打', prompt: 'Reverse shot of the same control room.' },
  });
  const a2 = await run('sdp_assets', {
    projectId: apid, action: 'add',
    asset: { kind: 'variant', parentId: sceneId, name: '控制室 · 俯视', prompt: '' },
  });
  const p1 = await run('sdp_assets', {
    projectId: apid, action: 'add',
    asset: { parentId: propId, name: '怀表 · 表盖合上', prompt: 'Closed brass pocket watch.' },
  });
  const p2 = await run('sdp_assets', {
    projectId: apid, action: 'add',
    asset: { parentId: propId, name: '怀表 · 表盖打开', prompt: 'Open pocket watch, inner lid and hands visible.' },
  });
  const c1 = await run('sdp_assets', {
    projectId: apid, action: 'add',
    asset: { parentId: charId, name: '周建军 · 微笑', prompt: 'Same character, slight smile.' },
  });
  assert.ok(a1.assetId && a2.assetId && p1.assetId && p2.assetId && c1.assetId);
  let ap2 = await store.readProject(apid);
  const v1 = ap2.assets.find((a) => a.id === a1.assetId);
  assert.equal(v1.kind, 'variant', 'legacy angle normalizes to variant');
  assert.equal(v1.parentId, sceneId, 'parentId kept');
  assert.equal(v1.aspect, ap2.brief.aspect, 'scene variant inherits the project aspect');
  const pv1 = ap2.assets.find((a) => a.id === p1.assetId);
  assert.equal(pv1.kind, 'variant', 'prop variants are variant cards too');
  assert.equal(pv1.parentId, propId);
  assert.equal(pv1.aspect, '1:1', 'prop variant inherits the prop aspect');
  const cv1 = ap2.assets.find((a) => a.id === c1.assetId);
  assert.equal(cv1.kind, 'variant', 'character variants are variant cards');
  assert.equal(cv1.parentId, charId);
  assert.equal(cv1.aspect, '2:3', 'character variant inherits the character aspect');
  const master = await store.putFile(apid,propId,'image',Buffer.from('test'),'image/png');
  const prepared = await store.mutateProject(apid,p=>{p.assets.find(a=>a.id===propId).imageFile=master.file;});
  const originalFetch=globalThis.fetch;
  let refCount=0;
  try {
    globalThis.fetch=async(url,opts)=>{
      assert.match(String(url),/images\/edits/);
      refCount=opts.body.getAll('image[]').length;
      return Response.json({data:[{b64_json:Buffer.from('mock').toString('base64')}]});
    };
    const req={projectId:apid,assetId:p1.assetId,variantBatch:true,baseRev:prepared.rev};
    const generated=await rpc('assetGenerate',req);
    assert.equal(refCount,1);
    assert.ok(generated.asset.imageFile);
    await assert.rejects(rpc('assetGenerate',{...req,baseRev:generated.project.rev}),/已有图片/);
    await assert.rejects(rpc('assetGenerate',{...req,baseRev:generated.project.rev,assetId:c1.assetId}),/参考图文件不可用/);
  } finally {globalThis.fetch=originalFetch;}
  const vcodes = assetCodeMap(ap2.assets);
  assert.equal(vcodes[a1.assetId], '角1', 'scene variants numbered 角N');
  assert.equal(vcodes[a2.assetId], '角2');
  assert.equal(vcodes[p1.assetId], '变1', 'prop variants numbered 变N');
  assert.equal(vcodes[p2.assetId], '变2');
  assert.equal(vcodes[c1.assetId], '变1', 'character variants numbered 变N per parent');
  assert.equal(vcodes[charId], '图1', '图N numbers by kind order: characters before scenes');
  assert.equal(vcodes[sceneId], '图2');
  assert.equal(vcodes[propId], '图3');
  assert.ok(checkStage(ap2, 'assets').ok, 'empty variant prompt must not fail the assets gate');
  assert.match(buildFillPrompt({ kind: 'variant', name: '怀表 · 表盖打开', hasImage: true }), /Variant sheet/, 'fill prompt uses the variant rule');
  assert.equal((await store.listProjects()).find((p) => p.id === apid).assetCount, 3, 'project asset count ignores variant cards');
  const listed = await run('sdp_assets', { projectId: apid, action: 'list' });
  assert.match(listed.text, /variant-of=/, 'agent listing marks variant cards');
  const exportText = buildExportText(ap2, ap2.episodes[0]);
  assert.match(exportText, /## 变体素材/);
  assert.match(exportText, /道具角度 \/ 状态/);
  assert.match(exportText, /怀表 · 表盖打开/);
  assert.match(exportText, /角色表情 \/ 造型/);
  assert.match(exportText, /周建军 · 微笑/);
  assert.match(exportText, /变1/);
  // 变体卡必须有父卡，父卡必须是场景 / 道具
  const badNoParent = await run('sdp_assets', { projectId: apid, action: 'add', asset: { kind: 'variant', name: '没有父卡' } });
  assert.match(badNoParent.text, /parentId/, 'variant without parentId is rejected');
  const voice = await run('sdp_assets', { projectId: apid, action: 'add', asset: { kind: 'voice', name: '声音', prompt: 'x', ttsText: 'x' } });
  const badParent = await run('sdp_assets', { projectId: apid, action: 'add', asset: { parentId: voice.assetId, name: '错父卡' } });
  assert.match(badParent.text, /场景 \/ 道具 \/ 角色/, 'variant parent must be scene, prop or character');
  // 读入规范化：旧 angle 迁移、孤儿 / 错父卡 / 套娃退回普通卡
  const legacy = normalizeProject({ name: 'legacy', assets: [
    { id: 'as_p', kind: 'scene', name: '场景' },
    { id: 'as_v', kind: 'angle', parentId: 'as_p', name: '旧角度卡' },
  ] });
  assert.equal(legacy.assets[1].kind, 'variant', 'legacy angle migrates to variant on load');
  assert.equal(legacy.assets[1].parentId, 'as_p');
  const orphan = normalizeProject({ name: 'orphan', assets: [
    { id: 'as_none', kind: 'variant', parentId: 'as_missing', name: '孤儿' },
    { id: 'as_x', kind: 'scene', parentId: 'as_none', name: '普通卡' },
  ] });
  assert.equal(orphan.assets[0].kind, 'other');
  assert.equal(orphan.assets[0].parentId, '');
  assert.equal(orphan.assets[1].parentId, '', 'non-variant cards never keep parentId');
  const wrong = normalizeProject({ name: 'wrong', assets: [
    { id: 'as_sb', kind: 'storyboard', name: '分镜' },
    { id: 'as_v', kind: 'variant', parentId: 'as_sb', name: '错父卡' },
  ] });
  assert.equal(wrong.assets[1].kind, 'other', 'variant under a storyboard falls back to a normal card');
  const nest = normalizeProject({ name: 'nest', assets: [
    { id: 'as_s', kind: 'prop', name: '道具' },
    { id: 'as_b', kind: 'variant', parentId: 'as_s', name: '变B' },
    { id: 'as_c', kind: 'variant', parentId: 'as_b', name: '变C' },
  ] });
  assert.equal(nest.assets[1].kind, 'variant');
  assert.equal(nest.assets[2].kind, 'other', 'variant cards cannot nest');
  // 删除主卡：连带它的变体卡一起删
  await run('sdp_assets', { projectId: apid, action: 'delete', assetId: sceneId });
  ap2 = await store.readProject(apid);
  assert.ok(!ap2.assets.some((a) => a.id === sceneId || a.id === a1.assetId || a.id === a2.assetId), 'scene variants deleted with the scene');
  assert.ok(ap2.assets.some((a) => a.id === propId), 'prop card survives');
  await run('sdp_assets', { projectId: apid, action: 'delete', assetId: propId });
  ap2 = await store.readProject(apid);
  assert.ok(!ap2.assets.some((a) => a.parentId === propId), 'prop variants deleted with the prop');
  assert.ok(ap2.assets.some((a) => a.id === charId), 'character card survives');
  await run('sdp_assets', { projectId: apid, action: 'delete', assetId: charId });
  ap2 = await store.readProject(apid);
  assert.ok(!ap2.assets.some((a) => a.parentId === charId), 'character variants deleted with the character');
  console.log('variant cards ok');
}

// 0.41：分场剧本场头「生成分镜」——只替换这一场，别的场原样保留；短场一段，段内可切镜
{
  const sp = await run('sdp_create_project', { name: '单场分镜' });
  const spid = sp.projectId;
  const spBefore = await store.readProject(spid);
  const spEp = spBefore.episodes[0];
  await run('sdp_update_episode', {
    projectId: spid, episodeId: spEp.id,
    script: {
      scenes: [
        { id: 'sc_a', heading: '第1场 夜·卧室', body: '李阳躺在床上刷手机，拇指划过屏幕，界面上的数字从 03 跳到 02。' },
        { id: 'sc_b', heading: '第2场 日·客厅', body: '母亲把字条压在水杯下面，转身看向门口。' },
      ],
    },
    shots: [
      { id: 'sh_old_a', sceneId: 'sc_a', duration: 5, videoPrompt: 'OLD-A 这一场旧的段，会被替换。' },
      { id: 'sh_keep_b', sceneId: 'sc_b', duration: 6, videoPrompt: 'KEEP-B 客厅：母亲把手收回。' },
    ],
  });
  const sceneShotsJson = JSON.stringify({
    shots: [
      { title: '手机光', duration: 11, videoPrompt: '[Shot 1] Close-up of the phone lighting his face. [Shot 2] At 00:05.000, 镜头切到半掩的房门。' },
    ],
  });
  let sceneShotsSystem = '';
  hostLlm = {
    resolveModelInfo: async () => ({ provider: 'deepseek', id: 'deepseek-chat', name: 'DeepSeek', inputModalities: ['text'] }),
    prepareCall: async (config) => ({
      config,
      stream: (options) => (async function* () {
        sceneShotsSystem = String(options.system || '');
        yield { type: 'text-delta', index: 0, text: sceneShotsJson };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })(),
    }),
  };
  await store.mutateProject(spid,p=>{
    p.assets.push({id:'as_room',name:'手选布景',kind:'scene',prompt:'room',imageFile:'room.png'});
    p.episodes[0].script.scenes[0].sceneAssetId='as_room';
  });
  const startedScene = await rpc('sceneShots', { projectId: spid, episodeId: spEp.id, sceneId: 'sc_a' });
  assert.ok(startedScene.job && startedScene.job.id, 'sceneShots returns a job');
  let sceneJob = null;
  for (let i = 0; i < 100; i += 1) {
    sceneJob = (await rpc('jobGet', { jobId: startedScene.job.id })).job;
    if (sceneJob.status !== 'running') break;
    await new Promise((r) => setTimeout(r, 20));
  }
  assert.equal(sceneJob.status, 'done', 'scene shots job done: ' + sceneJob.error);
  assert.equal(sceneJob.result.sceneNo, 1, 'result names the scene');
  assert.equal(sceneJob.result.shots, 1, 'two cameras share one segment');
  assert.equal(sceneJob.result.replaced, 1, 'the old shot of this scene was replaced');
  const spAfter = await store.readProject(spid);
  const spAfterEp = spAfter.episodes[0];
  assert.equal(spAfterEp.stage, 'shots', 'episode moves to the shots stage');
  const aShots = spAfterEp.shots.filter((x) => x.sceneId === 'sc_a');
  const bShots = spAfterEp.shots.filter((x) => x.sceneId === 'sc_b');
  assert.equal(aShots.length, 1, 'short scene gets one segment');
  assert.equal(bShots.length, 1, 'other scenes keep their shots');
  assert.equal(bShots[0].id, 'sh_keep_b', 'other scene shots are untouched');
  assert.equal(spAfterEp.shots[0].sceneId, 'sc_a', 'new shots take the old slot instead of appending after later scenes');
  assert.ok(!spAfterEp.shots.some((x) => x.id === 'sh_old_a'), 'the replaced shot is gone');
  assert.match(aShots[0].videoPrompt, /\[Shot 2\].*镜头切到/);
  assert.equal(aShots[0].duration,11);
  assert.match(sceneShotsSystem, /第 1\/2 场/, 'the shots template sees this scene index and count');
  assert.equal(spAfterEp.script.scenes[0].sceneAssetId,'as_room');
  assert.deepEqual(aShots[0].refIds,['as_room']);
  await store.mutateProject(spid,p=>{
    const e=p.episodes[0];
    e.script.scenes.splice(1,0,{id:'sc_mid',heading:'补戏',body:'李阳躺在床上刷手机，拇指划过屏幕，界面上的数字从 03 跳到 02。'});
    e.shots[1].videoFile='existing.mp4';
  });
  const inserted=await rpc('sceneShots',{projectId:spid,episodeId:spEp.id,sceneId:'sc_mid'});
  let state;
  for(let i=0;i<100;i++){
    state=(await rpc('jobGet',{jobId:inserted.job.id})).job;
    if(state.status!=='running') break;
    await new Promise(r=>setTimeout(r,20));
  }
  assert.equal(state.status,'done',state.error);
  const afterInsert=(await store.readProject(spid)).episodes[0];
  assert.deepEqual(afterInsert.shots.map(s=>s.sceneId),['sc_a','sc_mid','sc_b']);
  assert.equal(afterInsert.shots[0].id,aShots[0].id);
  assert.equal(afterInsert.shots[2].id,'sh_keep_b');
  assert.equal(afterInsert.shots[2].videoFile,'existing.mp4');
  const beforePreview=(await store.readProject(spid)).rev;
  const previewArgs={projectId:spid,episodeId:spEp.id,scriptOptions:{source:'custom',custom:'第一幕 雨夜\n有人敲门。\n第二幕 清晨\n天亮。',mode:'ai',template:'TEST {{chapterText}}'}};
  const preview=await rpc('previewScriptRequest',previewArgs);
  assert.ok(preview.request.system.includes('TEST 第一幕 雨夜'));
  previewArgs.scriptOptions.mode='copy';
  assert.equal((await rpc('previewScriptRequest',previewArgs)).rows.length,2);
  assert.equal((await store.readProject(spid)).rev,beforePreview);
  console.log('scene shots + insert + script preview ok');
  const waitBatch=async replace=>{
    const baseRev=(await store.readProject(spid)).rev;
    const r=await rpc('episodeShots',{projectId:spid,episodeId:spEp.id,baseRev,replace});
    for(let i=0;i<200;i++) {
      const j=(await rpc('jobGet',{jobId:r.job.id})).job;
      if(j.status!=='running') return j;
      await new Promise(resolve=>setTimeout(resolve,25));
    }
    throw Error('batch timeout');
  };
  await store.mutateProject(spid,p=>{p.episodes[0].shots.splice(1,1);});
  const missing=await waitBatch(false);
  assert.equal(missing.status,'done',missing.error);
  assert.equal(missing.result.scenes,1);
  const merged=missing.result.project.episodes[0].shots;
  assert.deepEqual(merged.map(s=>s.sceneId),['sc_a','sc_mid','sc_b']);
  assert.equal(merged[2].videoFile,'existing.mp4');
  const all=await waitBatch(true);
  assert.equal(all.status,'done',all.error);
  assert.equal(all.result.scenes,3);
  assert.deepEqual(all.result.project.episodes[0].shots.map(s=>s.sceneId),['sc_a','sc_mid','sc_b']);
  const empty=await store.mutateProject(spid,p=>{p.episodes[0].script.scenes[1].body='';});
  const partial=await waitBatch(true);
  assert.equal(partial.report.saved,2);
  assert.equal(partial.report.failed[0].id,'sc_mid');
  assert.equal((await store.readProject(spid)).rev,empty.rev+2);
  assert.equal(partial.result.project.episodes[0].shots[1].id,empty.episodes[0].shots[1].id);
  const detail=await rpc('shotTaskDetails',{projectId:spid,jobId:partial.id});
  assert.equal(detail.traces.length,3);
  assert.ok(detail.traces[0].calls[0].raw);
  assert.ok(!partial.traces);
  const scenePreview=await rpc('previewSceneShots',{projectId:spid,episodeId:spEp.id,sceneId:'sc_a'});
  assert.ok(scenePreview.prompt.includes('第1场'));
  assert.equal((await store.readProject(spid)).rev,empty.rev+2);
  console.log('episode shots ok');

  hostLlm = null;
  const sceneNoModel = mockRes();
  await routes.find((r) => r.path.endsWith('/rpc')).handler(mockReq({
    body: Buffer.from(JSON.stringify({ method: 'sceneShots', args: { projectId: spid, episodeId: spAfterEp.id, sceneId: 'sc_b' } })),
  }), sceneNoModel);
  assert.equal(sceneNoModel.statusCode, 400, 'sceneShots without a default model fails');
  assert.match(JSON.parse(sceneNoModel.body).error, /默认模型/, 'error names the missing model');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('HOST TEST OK');
