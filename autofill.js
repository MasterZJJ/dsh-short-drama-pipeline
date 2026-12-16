import {environment} from './environment.js';
import {fidelity} from './fidelity.js';
import {sceneGuide, coverageIssue, voiceBindings, bindingIssue, continuityHint} from './scene-guide.js';
import { referenceFields, cutList, instructions, localEdit, draftIssue, planFor, shotKey } from './h3-prompt.js';
/**
 * 一键自动完善（0.32）：导入小说后，用 DSH 文本模型 + 提示词设置里的七组模板，
 * 按「剧本 → 立项 → 设定集 → 资产库 → 分场剧本 → 分镜段 → 分镜完善」把整个项目跑一遍。
 *
 * 设计口径：
 *   - 只走提示词设置（prompts.js）里的模板，插件不另写一套创作规则；
 *   - 模型调用、job 进度、HTTP 路由都在 index.js，本文件保持可单测；
 *   - 每个阶段单独 try/catch：某一步失败不拖垮后面，最后统一返回 done / failed；
 *   - 资产库阶段只补文字提示词，不自动出图（出图仍然在资产库里手动点，避免一次烧掉大量生图额度）。
 */
import {
  arr, str, num, now, uid, assetCodeMap, findEpisode, layoutPrompt,
  inferVoiceGender, cleanVoiceText, SHOT_RESOLUTION_DEFAULT,
} from './store.js';
import {
  promptFor, renderTemplate, buildAssetPrompt, customPrompt, anchorSceneCamera, finishAssetPrompt,
  SCENE_ANGLE_SPECS, buildSceneAnglePrompt,
} from './prompts.js';
import {
  scriptMaterial, screenplayText, screenplaySection, parseScreenplayScenes, scenesToMarkdown,
  mergeScreenplay, coerceScenes, splitScreenplay,
} from './screenplay.js';
import { extractJson, ensureTravel, travelGuide, mainSceneImage, narrationGuide, ensureNarration, narratorCard, segmentGuide, planSegments, segmentIssue, dialogueFloor, rewriteIssue, rewriteGuide } from './h3.js';

/**
 * 阶段顺序 = 依赖顺序：剧本 → 立项 → 设定集 → 资产库 → 分场剧本 → 分镜段 → 分镜完善。
 * 0.39 起「剧本」排第一：小说导入后先把整本小说写成一份 Markdown 剧本，
 * 立项 / 设定集 / 资产库读它，分场剧本按集把它拆回结构化的场。
 */
export const AUTOFILL_STAGES = ['screenplay', 'brief', 'bible', 'assets', 'script', 'shots', 'shotOptimize'];

export const AUTOFILL_STAGE_LABEL = {
  screenplay: '剧本',
  brief: '立项',
  bible: '设定集',
  assets: '资产库',
  script: '分场剧本',
  shots: '分镜段',
  shotOptimize: '分镜完善',
};

/** 每个阶段在总进度里的大致权重；只跑其中几步时会按所选阶段重新归一。 */
const STAGE_WEIGHT = {
  screenplay: 0.10, brief: 0.05, bible: 0.10, assets: 0.16, script: 0.19, shots: 0.30, shotOptimize: 0.10,
};

const KIND_LABEL = {
  character: '角色', scene: '场景', prop: '道具',
  storyboard: '分镜', voice: '音色', other: '其他',
};
const BIBLE_BY_KIND = { character: 'characters', scene: 'scenes', prop: 'props', voice: 'voices' };

const MAX_SOURCE = 12000;
const MAX_STORY = 8000;
/** 旧 0.35–0.37 自动建的五张机位卡；命中这组时原地升级成 0.38 的三张标准机位，保留已有图片。 */
const LEGACY_SCENE_ANGLES = ['平视主视图', '180°反打', '正俯视', '侧向90°', '反向越肩'];
const LEGACY_ANGLE_KEYS = { '平视主视图': 'flat', '180°反打': 'reverse', '正俯视': 'top' };

const ASSET_SYSTEM_FALLBACK = 'You write production-ready prompts for a Chinese short-drama pipeline. Follow the user rules exactly and answer with the prompt text only. No quotes, no markdown, no explanation.';

/* ------------------------------------------------------------------ */
/* 小工具                                                              */
/* ------------------------------------------------------------------ */

function clip(text, max) {
  const s = str(text);
  return s.length > max ? s.slice(0, max) : s;
}

function cleanText(value) {
  return str(value)
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```\s*$/, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
}

/** 把界面传来的阶段数组 / 逗号串归一，顺序固定为依赖顺序。 */
export function normalizeStages(input) {
  const list = Array.isArray(input)
    ? input.map(str)
    : (typeof input === 'string' ? input.split(',') : []);
  const wanted = new Set(list.map((x) => x.trim()).filter(Boolean));
  if (wanted.has('all')) return AUTOFILL_STAGES.slice();
  return AUTOFILL_STAGES.filter((stage) => wanted.has(stage));
}

function mergeEntities(existing, incoming, prefix) {
  const current = arr(existing);
  const next = [];
  arr(incoming).forEach((raw) => {
    const name = str(raw && raw.name).trim();
    if (!name) return;
    const found = current.find((x) => str(x.name) === name);
    next.push(found
      ? Object.assign({}, found, { desc: str(raw && raw.desc).trim() || str(found.desc) })
      : { id: uid(prefix), name, desc: str(raw && raw.desc).trim() });
  });
  return next.length ? next : current;
}

function entityOf(project, asset) {
  const list = arr(project.bible[BIBLE_BY_KIND[asset.kind]]);
  return list.find((e) => e.id === asset.refId) || list.find((e) => e.name === asset.name) || null;
}

function variantShortName(scene, asset) {
  const name = str(asset && asset.name);
  const prefix = str(scene && scene.name) ? str(scene.name) + ' · ' : '';
  return prefix && name.indexOf(prefix) === 0 ? name.slice(prefix.length) : name;
}

/** 这张场景的变体卡是否正好是旧版自动建的五张机位卡。 */
function isLegacySceneAngleSet(scene, variants) {
  if (arr(variants).length !== LEGACY_SCENE_ANGLES.length) return false;
  const names = variants.map((a) => variantShortName(scene, a)).sort();
  return names.every((name, i) => name === LEGACY_SCENE_ANGLES.slice().sort()[i]);
}

function sceneAngleDesc(desc, spec) {
  return (desc ? clip(desc, 600) + ' ｜ ' : '')
    + '机位：' + spec.name + '；母版：' + spec.masters + '；按母版链生成。';
}

function sceneAnglePrompt(settings, project, scene, desc, spec) {
  return buildSceneAnglePrompt(settings, {
    key: spec.key,
    name: scene.name || '场景',
    desc,
    draft: scene.prompt,
    styleAnchor: project.bible && project.bible.styleAnchor,
    projectName: project.name,
  });
}

/** 在没有变体卡的场景上建 3 张标准机位：平视图 → 反向回望 → 90° 正俯，后一张引用前面所有卡。 */
async function createSceneAngleCards(store, { projectId, settings, sceneAsset, desc }) {
  const ids = SCENE_ANGLE_SPECS.map(() => uid('as'));
  const created = [];
  await store.mutateProject(projectId, (p) => {
    const scene = p.assets.find((a) => a.id === sceneAsset.id);
    if (!scene) return;
    SCENE_ANGLE_SPECS.forEach((spec, i) => {
      p.assets.push({
        id: ids[i], kind: 'variant', parentId: scene.id,
        name: (scene.name || '场景') + ' · ' + spec.name,
        desc: sceneAngleDesc(desc, spec),
        aspect: scene.aspect || p.brief.aspect || '9:16',
        prompt: sceneAnglePrompt(settings, p, scene, desc, spec),
        negative: '', status: 'todo', origin: 'manual',
        refId: '', imageFile: '', imageMime: '', audioFile: '', audioMime: '',
        voice: '', ttsText: '', gender: '',
        // 母版链：平视图引用主图；反向回望引用主图 + 平视图；正俯引用前三张。
        refIds: [scene.id].concat(ids.slice(0, i)),
        createdAt: now() + i, updatedAt: now(),
      });
      created.push(spec.name);
    });
    // 场景主图是几何基准，不引用任何变体卡。
    scene.refIds = arr(scene.refIds).filter((id) => id !== scene.id && !p.assets.some((a) => a.id === id && a.kind === 'variant'));
    scene.updatedAt = now();
  });
  return {
    added: created.length, upgraded: 0, removed: 0, names: created, masterId: sceneAsset.id,
  };
}

/** 旧 5 张机位原地升级：保留平视 / 反打 / 正俯的图，改名、改提示词、重挂母版链，删侧向与越肩。 */
async function upgradeSceneAngleCards(store, { projectId, settings, sceneAsset, variants, desc }) {
  const byKey = new Map();
  variants.forEach((a) => {
    const key = LEGACY_ANGLE_KEYS[variantShortName(sceneAsset, a)];
    if (key) byKey.set(key, a);
  });
  const extras = variants.filter((a) => !LEGACY_ANGLE_KEYS[variantShortName(sceneAsset, a)]);
  const removeIds = new Set(extras.map((a) => a.id));
  const names = [];
  const sceneId = sceneAsset.id;
  const flatId = byKey.get('flat') ? byKey.get('flat').id : '';
  const reverseId = byKey.get('reverse') ? byKey.get('reverse').id : '';
  const refsByKey = {
    flat: [sceneId],
    reverse: [sceneId, flatId].filter(Boolean),
    top: [sceneId, flatId, reverseId].filter(Boolean),
  };
  const orderBase = variants.length ? Math.min(...variants.map((a) => num(a.createdAt, now()))) : now();
  await store.mutateProject(projectId, (p) => {
    const scene = p.assets.find((a) => a.id === sceneId);
    if (!scene) return;
    if (removeIds.size) {
      p.assets = p.assets.filter((a) => !removeIds.has(a.id));
      p.episodes.forEach((ep) => ep.shots.forEach((shot) => {
        shot.refIds = arr(shot.refIds).filter((id) => !removeIds.has(id));
        shot.assetIds = arr(shot.assetIds).filter((id) => !removeIds.has(id));
        shot.storyboardIds = arr(shot.storyboardIds).filter((id) => !removeIds.has(id));
        shot.voiceIds = arr(shot.voiceIds).filter((id) => !removeIds.has(id));
      }));
    }
    SCENE_ANGLE_SPECS.forEach((spec, i) => {
      const old = byKey.get(spec.key);
      const card = old ? p.assets.find((a) => a.id === old.id) : null;
      if (!card) return;
      card.kind = 'variant';
      card.parentId = scene.id;
      card.name = (scene.name || '场景') + ' · ' + spec.name;
      card.desc = sceneAngleDesc(desc, spec);
      card.prompt = sceneAnglePrompt(settings, p, scene, desc, spec);
      card.aspect = scene.aspect || p.brief.aspect || card.aspect || '9:16';
      card.refIds = refsByKey[spec.key];
      card.createdAt = orderBase + i;
      card.updatedAt = now();
      names.push(spec.name);
    });
    scene.refIds = arr(scene.refIds).filter((id) => id !== scene.id && !p.assets.some((a) => a.id === id && a.kind === 'variant'));
    scene.updatedAt = now();
  });
  for (const a of extras) {
    if (a.imageFile) await store.deleteFile(projectId, a.imageFile);
    for (const f of arr(a.refFiles)) await store.deleteFile(projectId, f.file);
  }
  return {
    added: 0, upgraded: names.length, removed: extras.length, names,
    removedNames: extras.map((a) => variantShortName(sceneAsset, a)), masterId: sceneId,
  };
}

/**
 * 给一张场景卡补标准机位变体卡（0.38）：固定 3 张，依次以主图、主图 + 平视图、
 * 前三张为母版。已有自定义变体卡不动；正好是旧版 5 张时原地升级。
 */
export async function ensureSceneAngleCards(store, { projectId, settings, sceneAssetId }) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const sceneAsset = project.assets.find((a) => a.id === sceneAssetId && a.kind === 'scene');
  if (!sceneAsset) return { added: 0, upgraded: 0, removed: 0, names: [] };
  const variants = project.assets.filter((a) => a.kind === 'variant' && a.parentId === sceneAsset.id);
  if (variants.length && !isLegacySceneAngleSet(sceneAsset, variants)) {
    return { added: 0, upgraded: 0, removed: 0, names: [] };
  }
  const ent = entityOf(project, sceneAsset);
  const desc = ent ? ent.desc : (sceneAsset.desc || sceneAsset.prompt || '');
  if (variants.length) {
    return upgradeSceneAngleCards(store, {
      projectId, settings, sceneAsset, variants, desc,
    });
  }
  return createSceneAngleCards(store, {
    projectId, settings, sceneAsset, desc,
  });
}

/** 资产清单：给剧本 / 分镜模板里的 {{assets}} 用，优先资产库编号，其次设定集名字。 */
function assetsBrief(project) {
  const codes = assetCodeMap(project.assets);
  const rows = [];
  ['character', 'scene', 'prop', 'storyboard', 'other'].forEach((kind) => {
    project.assets.filter((a) => a.kind === kind).forEach((a) => {
      rows.push((codes[a.id] ? codes[a.id] + ' ' : '') + (KIND_LABEL[kind] || kind) + ' ' + a.name + (a.h3Role && ['product','storyAd'].includes(project.brief.h3Genre) ? ' ('+a.h3Role+')' : ''));
    });
  });
  if (rows.length) return rows.join('；');
  const names = [];
  [['characters', '角色'], ['scenes', '场景'], ['props', '道具']].forEach(([key, label]) => {
    arr(project.bible[key]).forEach((e) => { if (e.name) names.push(label + ' ' + e.name); });
  });
  return names.length ? '（资产库还没有卡片）' + names.join('；') : '（暂无）';
}

function voicesBrief(project) {
  const codes = assetCodeMap(project.assets);
  const rows = project.assets
    .filter((a) => a.kind === 'voice')
    .map((a) => (codes[a.id] ? codes[a.id] + ' ' : '') + '音色 ' + a.name);
  if (rows.length) return rows.join('；');
  const names = arr(project.bible.voices).map((e) => '音色 ' + e.name).filter((x) => x !== '音色 ');
  return names.length ? '（资产库还没有音色卡）' + names.join('；') : '（暂无）';
}

/** 这一集的集号（剧本按集号分段）：优先章节号，否则在项目里的顺序。 */
function episodeNo(project, ep) {
  const idx = arr(project.episodes).findIndex((x) => x.id === ep.id);
  const n = ep.chapterIndex != null ? num(ep.chapterIndex, 0) : (idx >= 0 ? idx + 1 : 0);
  return n > 0 ? n : (idx >= 0 ? idx + 1 : 1);
}

/** 整本剧本太长时取开头 + 结尾，别让立项 / 设定集只看见前几集。 */
function spreadClip(text, max) {
  const s = str(text);
  if (s.length <= max) return s;
  const head = Math.floor(max * 0.62);
  const tail = Math.max(0, max - head - 2);
  return s.slice(0, head) + '\n…\n' + s.slice(s.length - tail);
}

/**
 * 导入时 store.importNovel 会把这一章原文原样塞成「一场」当草稿（heading = 章节标题、body = 原文）。
 * 那不是写好的分场：剧本阶段必须把它当原文重新写一遍，否则剧本永远等于小说原文，
 * 页面上的「剧本」看着是绿的，实际一个字都没改写。
 */
function looksLikeNovelDump(scenes, chapterText) {
  const norm = (v) => str(v).replace(/\s+/g, '');
  const src = norm(chapterText);
  if (!src || !arr(scenes).length) return false;
  return norm(arr(scenes).map((s) => str(s && s.body)).join('')) === src;
}

/** 立项 / 设定集的材料：有剧本读剧本（整本小说的改编稿），没有剧本才回小说原文。 */
function storySource(project) {
  const doc = screenplayText(project);
  if (doc) return { label: '剧本正文（节选）', text: spreadClip(doc, MAX_STORY) };
  const chapters = arr(project.novel && project.novel.chapters);
  if (chapters.length) {
    let out = '';
    for (const c of chapters) {
      const piece = '第' + c.index + '章 ' + c.title + '\n' + str(c.text);
      if (out.length >= MAX_STORY) break;
      if (out.length + piece.length > MAX_STORY) {
        out += (out ? '\n\n' : '') + piece.slice(0, Math.max(0, MAX_STORY - out.length));
        break;
      }
      out += (out ? '\n\n' : '') + piece;
    }
    return { label: '小说原文（节选）', text: out };
  }
  const scenes = [];
  arr(project.episodes).forEach((ep) => {
    arr(ep.script && ep.script.scenes).forEach((s) => {
      scenes.push((str(s.heading) ? str(s.heading) + '\n' : '') + str(s.body));
    });
  });
  return { label: '已有分场（节选）', text: clip(scenes.join('\n\n'), MAX_STORY) };
}

/**
 * 全本集索引：每集一行（集号 · 标题 · 开头摘要）。
 * 立项 / 设定集只看剧本的节选会漏掉中段，整本索引让它们看见全剧的骨架。
 */
function screenplayIndex(project) {
  const doc = screenplayText(project);
  if (!doc) return '';
  const sections = splitScreenplay(doc).sections;
  if (!sections.length) return '';
  return sections.map((s) => {
    const digest = str(s.body).replace(/\s+/g, ' ').trim().slice(0, 160);
    return '- 第' + s.no + '集' + (s.title ? ' · ' + s.title : '') + (digest ? '：' + digest : '');
  }).join('\n');
}

/**
 * 全本上下文：给剧本阶段用。
 * 每一集都是单独一次模型调用，没有上下文就会各写各的（人名漂、称呼变、语气不一致）。
 */
function seriesContext(project, ep, no) {
  const parts = [];
  const others = arr(project.episodes)
    .filter((e) => e.id !== ep.id)
    .map((e) => '第' + episodeNo(project, e) + '集 ' + str(e.title))
    .filter(Boolean);
  if (others.length) parts.push('本剧其它集：' + others.join('；'));
  const doc = screenplayText(project);
  const written = doc
    ? splitScreenplay(doc).sections.filter((s) => s.no !== no)
      .map((s) => '第' + s.no + '集' + (s.title ? '·' + s.title : ''))
    : [];
  if (written.length) parts.push('已写成剧本的集：' + written.join('、'));
  const logline = str(project.brief.logline).trim();
  if (logline) parts.push('一句话梗概：' + logline);
  const chars = arr(project.bible.characters).map((c) => str(c.name)).filter(Boolean);
  if (chars.length) parts.push('已知角色：' + chars.join('、'));
  const anchor = str(project.bible.styleAnchor).trim();
  if (anchor) parts.push('全片视觉总锚：' + anchor);
  return parts.join('\n');
}

/** 本集分场清单（一行一场）：分镜模板的上下文，别让相邻两场互相看不见。 */
function sceneListBrief(scenes) {
  return arr(scenes)
    .map((s, i) => (i + 1) + '. ' + (str(s.heading) || ('第' + (i + 1) + '场')))
    .join('\n');
}

/** 这一集的原文：优先剧本里这一集的分节，其次对应章节，最后已有分场正文。 */
function episodeSource(project, ep) {
  const section = screenplaySection(screenplayText(project), episodeNo(project, ep));
  if (section && str(section.body).trim()) {
    return {
      title: str(section.title) || ep.title,
      text: str(section.body),
      chapter: null,
      section,
    };
  }
  const chapters = arr(project.novel && project.novel.chapters);
  if (ep.chapterIndex != null) {
    const chapter = chapters.find((c) => num(c.index) === num(ep.chapterIndex));
    if (chapter && str(chapter.text).trim()) {
      return { title: str(chapter.title) || ep.title, text: str(chapter.text), chapter };
    }
  }
  const body = arr(ep.script && ep.script.scenes)
    .map((s) => (str(s.heading) ? str(s.heading) + '\n' : '') + str(s.body))
    .join('\n\n')
    .trim();
  return { title: ep.title, text: body, chapter: null };
}

function targetEpisodes(project, { episodeId, scope }) {
  if (episodeId) {
    const ep = findEpisode(project, episodeId);
    return ep ? [ep] : [];
  }
  const all = arr(project.episodes);
  if (scope === 'first') {
    const withChapter = all.filter((e) => e.chapterIndex != null).sort((a, b) => num(a.chapterIndex) - num(b.chapterIndex));
    return [withChapter[0] || all[0]].filter(Boolean);
  }
  const withChapter = all.filter((e) => e.chapterIndex != null);
  return withChapter.length ? withChapter : all;
}

/* ------------------------------------------------------------------ */
/* 模型调用                                                            */
/* ------------------------------------------------------------------ */

const guideSuffix='\n附图仅用于理解同一空间。按场景实际地标、空间纵深、人物与环境的相对位置保持动线和光向。保留原场景已有的空间结构，不要复制辅助图的视角或改变剧本机位。';
async function askJson(askModel, { system, prompt, image, maxTokens = 6000, temperature = 0.5, trace,phase }) {
  let lastError = null;
  let ceiling = maxTokens;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const user = prompt + (attempt
      ? '\n\n上一次输出无法解析为 JSON。请只输出合法 JSON，不要代码块、不要解释。'
      : '');
    let text = '';
    const entry={system,prompt:user,maxTokens:ceiling,temperature,started:Date.now()};
    phase?.((trace?.errors.length?'AI 局部修复':'请求模型')+(attempt?' · 重试':''));
    trace?.calls.push(entry);
    try {
      const r = await askModel.complete({
        system, image, promptFor: used => { entry.usedImage=!!(used && image); return entry.prompt=user+(entry.usedImage ? guideSuffix : ''); }, maxTokens: ceiling, temperature,
        reasoningEffort: attempt ? undefined : 'off',
      });
      entry.raw=text = str(r && r.text);
      entry.ms=Date.now()-entry.started;
    } catch (e) {
      entry.error=String(e.message || e);
      entry.ms=Date.now()-entry.started;
      lastError = e;
      ceiling = Math.min(16000, Math.round(ceiling * 1.5));
      continue;
    }
    const obj = extractJson(text);
    if (obj && typeof obj === 'object') {
      if (trace) { try { JSON.parse(text); } catch { trace.fixes.push('提取 JSON 正文或清理尾逗号'); } }
      return obj;
    }
    entry.error='JSON 解析失败';
    lastError = new Error('模型返回的不是合法 JSON：' + text.replace(/\s+/g, ' ').slice(0, 160));
    ceiling = Math.min(16000, Math.round(ceiling * 1.5));
  }
  throw lastError || new Error('模型没有返回可解析的 JSON');
}

async function askText(askModel, { system, prompt, maxTokens = 2400, temperature = 0.5 }) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const r = await askModel.complete({
        system, promptFor: () => prompt, maxTokens, temperature,
        reasoningEffort: attempt ? undefined : 'off',
      });
      const text = cleanText(r && r.text);
      if (text) return text;
      lastError = new Error('模型没有返回文本');
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error('模型没有返回文本');
}

/* ------------------------------------------------------------------ */
/* 各阶段                                                              */
/* ------------------------------------------------------------------ */

/**
 * 剧本（0.39）：把整本小说改写成一份 Markdown 剧本，按集分段：
 *   ## 第N集 · 章节标题
 *   ### 第1场 时间·地点
 * 模型只写一集的场段，集标题与合并由插件负责，保证集号稳定、单集重生成不吃掉别的集。
 * 没有小说原文、或原文只是一句话占位（<80 字）而分场是**人手写的**（不是导入时塞进去的原文），
 * 直接把已有分场整理成剧本，不调模型；导入塞进来的原文草稿一律当原文重写。
 */
async function stageScreenplay(store, { projectId, settings, askModel, episodeId, scope, onProgress }) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const chapters = arr(project.novel && project.novel.chapters);
  const episodes = targetEpisodes(project, { episodeId, scope });
  if (!episodes.length) throw new Error('没有可写的集；先导入小说或新建一集');
  const targetSeconds = Math.max(10, num(project.brief.targetDuration, 60) || 60);
  const sections = [];
  const done = [];
  const copied = [];
  const skipped = [];
  for (let i = 0; i < episodes.length; i += 1) {
    const ep = episodes[i];
    const no = episodeNo(project, ep);
    const chapter = ep.chapterIndex != null
      ? chapters.find((c) => num(c.index, 0) === num(ep.chapterIndex, 0))
      : null;
    const chapterText = str(chapter && chapter.text).trim();
    const existing = arr(ep.script && ep.script.scenes)
      .map((s) => ({ heading: str(s.heading), body: str(s.body) }))
      .filter((s) => s.heading || s.body);
    // 导入时的原文草稿不算「已有分场」：只有人手写过的分场才允许在原文过短时直接沿用。
    const dumpedFromNovel = looksLikeNovelDump(existing, chapterText);
    const handWritten = existing.length > 0 && !dumpedFromNovel;
    // 80 字以下当作「一句话占位」：真实小说的章动辄上千字，这个门槛只用来兜住占位原文。
    const enoughSource = chapterText.replace(/\s+/g, '').length >= 80;
    let scenes = [];
    let title = str(chapter && chapter.title) || str(ep.title);
    if (chapterText && (enoughSource || !handWritten)) {
      const vars = {
        projectName: project.name,
        episodeNo: no,
        episodeTitle: ep.title,
        chapterTitle: title,
        // 长章不能只留开头：结尾的悬念、翻转都在后头。这里取「开头 + 结尾」。
        chapterText: spreadClip(chapterText, MAX_SOURCE),
        seriesContext: seriesContext(project, ep, no),
        aspect: project.brief.aspect,
        targetDuration: targetSeconds,
      };
      const system = renderTemplate(promptFor(settings, 'screenplay'), vars);
      const text = await askText(askModel, {
        system,
        prompt: '请把「' + title + '」这一章改写成第 ' + no + ' 集的剧本，只输出 `### 第N场 …` 的场段正文。'
          + '\n这一集是全剧第 ' + no + ' 集，人物称呼与说话方式要承接前面各集。'
          + '\n按事件因果推进，时间、地点或人物目标明显改变时分场。保留揭示顺序、关键台词和说话人。场尾用原文已有的动作或声音承接下一场，不预演下一集。'
          // 原文只有几十字时别让模型缩手缩脚：把这一章已有的动作、场面、台词补足，但不许凭空加戏。
          + (enoughSource ? '' : '\n这一章原文很短：只写这一章已经发生的事，把动作、场面与台词补足成能拍的场，'
            + '不要新增人物、地点或反转。'),
        maxTokens: 16000,
        temperature: 0.6,
      });
      scenes = coerceScenes(text);
      if (!scenes.length) { skipped.push(ep.title + '（模型没有返回场）'); continue; }
    } else {
      scenes = existing;
      if (!scenes.length) { skipped.push(ep.title + '（没有原文，也没有分场）'); continue; }
      title = str(ep.title) || title;
      copied.push(ep.title);
    }
    sections.push({ no, title, body: scenesToMarkdown(scenes) });
    done.push(ep.title);
    onProgress((i + 1) / episodes.length);
  }
  if (!sections.length) throw new Error('没有生成任何一集剧本：' + skipped.join('、'));
  let chars = 0;
  await store.mutateProject(projectId, (p) => {
    const merged = mergeScreenplay(screenplayText(p), sections, p.name);
    p.screenplay = Object.assign({}, p.screenplay, {
      title: p.name,
      text: merged,
      source: chapters.length ? 'novel' : 'manual',
      generatedAt: now(),
      updatedAt: now(),
    });
    chars = merged.replace(/\s+/g, '').length;
  });
  const parts = [];
  if (done.length - copied.length) parts.push('改写 ' + (done.length - copied.length) + ' 集');
  if (copied.length) parts.push('沿用已有分场 ' + copied.length + ' 集（没有原文或原文过短，未调模型：' + copied.join('、') + '）');
  parts.push(chars + ' 字');
  return parts.join(' · ')
    + (skipped.length ? '；跳过 ' + skipped.length + ' 集（' + skipped.join('；') + '）' : '');
}

async function stageBrief(store, { projectId, settings, askModel, onProgress }) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const vars = {
    projectName: project.name,
    logline: project.brief.logline,
    genre: project.brief.genre,
    audience: project.brief.audience,
    tone: project.brief.tone,
    notes: project.brief.notes,
    aspect: project.brief.aspect,
    targetDuration: project.brief.targetDuration,
  };
  const system = renderTemplate(promptFor(settings, 'brief'), vars);
  const source = storySource(project);
  const index = screenplayIndex(project);
  const prompt = [
    source ? source.label + '：\n' + source.text : '',
    index ? '全本集索引（每集开头）：\n' + index : '',
    '请按 system 里说的 JSON 结构，输出整部短剧的立项。已有信息为空时从剧本提炼；已有信息不为空时保留其中仍然成立的部分。',
  ].filter(Boolean).join('\n\n');
  const obj = await askJson(askModel, { system, prompt, maxTokens: 1600, temperature: 0.6 });
  const brief = obj && obj.brief && typeof obj.brief === 'object' ? obj.brief : obj;
  let changed = 0;
  await store.mutateProject(projectId, (p) => {
    ['logline', 'genre', 'audience', 'tone', 'notes'].forEach((key) => {
      const v = str(brief && brief[key]).trim();
      if (v && v !== p.brief[key]) { p.brief[key] = v; changed += 1; }
    });
  });
  onProgress(1);
  return changed ? '写了 ' + changed + ' 个字段' : '已有信息无需修改';
}

async function stageBible(store, { projectId, settings, askModel, onProgress }) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const vars = {
    projectName: project.name,
    logline: project.brief.logline,
    genre: project.brief.genre,
    styleAnchor: project.bible.styleAnchor,
  };
  const system = renderTemplate(promptFor(settings, 'bible'), vars);
  const source = storySource(project);
  const index = screenplayIndex(project);
  const known = [['characters', '角色'], ['scenes', '场景'], ['props', '道具'], ['voices', '声音']]
    .map(([key, label]) => label + '：' + (arr(project.bible[key]).map((x) => x.name).join('、') || '（空）'))
    .join('；');
  const prompt = [
    source ? source.label + '：\n' + source.text : '',
    index ? '全本集索引（每集开头）：\n' + index : '',
    '已有设定（同名条目保留原来的 id，描述可以补全）：' + known,
    '请按 system 里说的 JSON 结构输出设定集。',
  ].filter(Boolean).join('\n\n');
  const obj = await askJson(askModel, { system, prompt, maxTokens: 8000, temperature: 0.55 });
  const bible = obj && obj.bible && typeof obj.bible === 'object' ? obj.bible : obj;
  await store.mutateProject(projectId, (p) => {
    if (str(bible.worldview).trim()) p.bible.worldview = str(bible.worldview).trim();
    if (str(bible.styleAnchor).trim()) p.bible.styleAnchor = str(bible.styleAnchor).trim();
    p.bible.characters = mergeEntities(p.bible.characters, bible.characters, 'en');
    p.bible.scenes = mergeEntities(p.bible.scenes, bible.scenes, 'en');
    p.bible.props = mergeEntities(p.bible.props, bible.props, 'en');
    p.bible.voices = mergeEntities(p.bible.voices, bible.voices, 'en');
  });
  const fresh = await store.readProject(projectId);
  onProgress(1);
  return '角色 ' + arr(fresh.bible.characters).length + ' · 场景 ' + arr(fresh.bible.scenes).length
    + ' · 道具 ' + arr(fresh.bible.props).length + ' · 声音 ' + arr(fresh.bible.voices).length;
}

async function fillOneAssetPrompt(store, { projectId, assetId, settings, askModel }) {
  const project = await store.readProject(projectId);
  const asset = project && project.assets.find((a) => a.id === assetId);
  if (!asset) return '';
  const ent = entityOf(project, asset);
  // 变体卡（0.49.1）：和宿主的补词同口径——本卡 desc 是机位 / 状态，主卡的设定描述单独取。
  const parentAsset = asset.parentId ? project.assets.find((a) => a.id === asset.parentId) : null;
  const parentEnt = parentAsset ? entityOf(project, parentAsset) : null;
  const parent = parentAsset ? {
    kind: parentAsset.kind,
    name: parentAsset.name,
    prompt: str(parentAsset.prompt).trim(),
    desc: parentEnt ? parentEnt.desc : str(parentAsset.desc),
  } : null;
  const built = buildAssetPrompt({
    settings,
    kind: asset.kind,
    name: asset.name,
    desc: parentAsset ? str(asset.desc) : (ent ? ent.desc : (asset.desc || asset.name)),
    styleAnchor: project.bible.styleAnchor,
    projectName: project.name,
    hasImage: false,
    draft: '',
    parent,
    h3Role: str(asset.h3Role),
  });
  let text = await askText(askModel, {
    system: customPrompt(settings, 'assetSystem') || ASSET_SYSTEM_FALLBACK,
    prompt: built.system,
    maxTokens: 16000,
    temperature: 0.6,
  });
  if (asset.kind === 'scene') text = anchorSceneCamera(text);
  text = finishAssetPrompt(text, asset.kind, project.bible.styleAnchor);
  await store.mutateProject(projectId, (p) => {
    const a = p.assets.find((x) => x.id === assetId);
    if (!a) return;
    a.prompt = text;
    // 音色卡的试听句：模板写「试听样句 / 试听文本：…」，顺手回填到 ttsText，
    // 这样资产库的播放器不用用户再抄一遍。
    if (a.kind === 'voice' && !str(a.ttsText).trim()) {
      const m = text.match(/(?:试听样句|试听文本|试听台词|样句)\s*[:：]\s*([^\n]+)/);
      if (m) a.ttsText = cleanVoiceText(m[1]).slice(0, 300);
    }
    a.updatedAt = now();
  });
  return text;
}

async function stageAssets(store, { projectId, settings, askModel, onProgress }) {
  let added = 0;
  await store.mutateProject(projectId, (p) => {
    // 不用 syncAssets 的无脑补卡：它只按 refId 认，手工建过同名卡的项目会多出一张空卡。
    // 这里按 refId 或同名匹配，已有卡只补 refId，尽量不复制用户已经做过的资产。
    [['character', 'characters'], ['scene', 'scenes'], ['prop', 'props'], ['voice', 'voices']]
      .forEach(([kind, key]) => {
        arr(p.bible[key]).forEach((ent) => {
          const found = p.assets.find((a) => a.kind === kind
            && (a.refId === ent.id || (!a.refId && a.name === ent.name)));
          if (found) {
            if (!found.refId) found.refId = ent.id;
            return;
          }
          p.assets.push({
            id: uid('as'), kind, refId: ent.id, name: ent.name,
            prompt: '', status: 'todo', origin: 'manual',
            gender: kind === 'voice' ? inferVoiceGender(ent.name, ent.desc) : '',
            ttsText: '',
          });
          added += 1;
        });
      });
  });
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const targets = project.assets.filter((a) => ['character', 'scene', 'prop', 'voice'].indexOf(a.kind) >= 0
    && !str(a.prompt).trim());
  let filled = 0;
  for (let i = 0; i < targets.length; i += 1) {
    const asset = targets[i];
    await fillOneAssetPrompt(store, { projectId, assetId: asset.id, settings, askModel });
    filled += 1;
    onProgress((i + 1) / targets.length * 0.8);
  }
  // 场景机位：每张场景卡补 3 张标准机位（平视 / 反向回望 / 90° 正俯），
  // 分镜换机位时直接选这些卡当参考图，不让视频模型凭空想象主图以外的视角。
  const angleDone = [];
  const angleFailed = [];
  const current = await store.readProject(projectId);
  const scenes = current.assets.filter((a) => a.kind === 'scene');
  for (const scene of scenes) {
    try {
      const r = await ensureSceneAngleCards(store, { projectId, settings, sceneAssetId: scene.id });
      if (r.added) angleDone.push((scene.name || '场景') + ' 建 ' + r.added + ' 张');
      else if (r.upgraded) {
        angleDone.push((scene.name || '场景') + ' 升级 ' + r.upgraded + ' 张'
          + (r.removed ? '，清理旧机位 ' + r.removed + ' 张' : ''));
      }
    } catch (e) {
      angleFailed.push((scene.name || '场景') + '：' + String((e && e.message) || e));
    }
  }
  onProgress(1);
  if (!targets.length && !angleDone.length && !angleFailed.length) {
    return '资产卡已齐，提示词都已填' + (added ? '（新建 ' + added + ' 张）' : '');
  }
  return (added ? '新建 ' + added + ' 张，' : '')
    + (filled ? '补提示词 ' + filled + ' 张（不自动出图）' : '提示词都已填')
    + (angleDone.length ? '；场景机位 ' + angleDone.join('、') : '')
    + (angleFailed.length ? '；机位失败 ' + angleFailed.length + ' 个场景（' + angleFailed.join('；') + '）' : '');
}

export function prepareScript(project, ep, settings, options) {
  if (!ep) throw Error('找不到当前集');
  if (options.rev != null && options.rev !== project.rev) throw Error('项目已更新，请重新打开分场窗口');
  const source = scriptMaterial(project,ep,options);
  if (!source.text) throw Error('所选来源没有可读素材，请切换来源');
  if (options.mode==='copy') {
    if (!source.rows.length) throw Error('没有识别到带正文的场或幕，请选择 AI 智能分场');
    return {mode:'copy',rows:source.rows};
  }
  if (options.mode!=='ai') throw Error('请选择分场方式');
  const brief=project.brief || {};
  const bible=project.bible || {};
  const assets=[assetsBrief(project),voicesBrief(project)].filter(Boolean).join('\n');
  const vars={projectName:project.name,episodeTitle:ep.title,logline:brief.logline,
    styleAnchor:bible.styleAnchor,assets,screenplay:source.text,
    chapterTitle:source.chapterTitle || ep.title,chapterText:source.text};
  const template=typeof options.template==='string'
    ? promptFor({prompts:{script:options.template}},'script') : promptFor(settings,'script');
  const context = [
    '【本次分场优先规则】以下模板如有冲突，以本段为准。保留原有对白、旁白、画外音及归属，保留关键动作、时间轴、幕序和创作意图。依剧情、时空与动作决定拆分或合并，不强凑场数和台词，不把创作说明写成剧情。只输出 JSON {"scenes":[{"heading":"场头","body":"正文"}]}。',
    '【立项】'+JSON.stringify(brief),
    '【项目画风】'+str(bible.styleAnchor),
    '【设定集】'+JSON.stringify({worldview:bible.worldview,...Object.fromEntries(['characters','scenes','props','voices'].map(k=>[k,arr(bible[k]).map(x=>({name:x.name,desc:x.desc}))]))}),
    '【资产库】'+assets,
    '【分场模板】\n'+renderTemplate(template,vars),
  ];
  if (!/\{\{\s*(screenplay|chapterText)\s*\}\}/.test(template)) context.push('【所选素材】\n'+source.text);
  return {mode:'ai',request:{system:context.join('\n\n'),
    prompt:'请根据所选素材为《'+project.name+'》的「'+ep.title+'」生成分场。目标时长 '+num(brief.targetDuration,60)+' 秒仅供参考。只输出约定的 JSON。',
    maxTokens:8000,temperature:0.6}};
}

async function runSelectedScript(store,project,ep,settings,options,askModel,onProgress) {
  const prepared=prepareScript(project,ep,settings,options);
  const copy=prepared.mode==='copy';
  const rows=copy ? prepared.rows : arr((await askJson(askModel,prepared.request))?.scenes);
  if (!rows.length || rows.some(s=>typeof s?.body!=='string' || !s.body.trim()))
    throw Error('分场结果为空或缺少正文，未覆盖原分场');
  await store.mutateProject(project.id,p=>{
    if (p.rev!==project.rev) throw Error('生成期间项目已修改，已保留原分场，请重新预览');
    const target=findEpisode(p,ep.id);
    const prev=target.script.scenes;
    target.script.scenes=rows.map((s,i)=>{
      const heading=str(s.heading).trim() || '第'+(i+1)+'场';
      const old=prev.length===rows.length && prev[i]?.heading===heading ? prev[i] : null;
      return {...(old || {id:uid('sc')}),heading,body:s.body,no:i+1};
    });
    const kept=new Set(target.script.scenes.map(s=>s.id));
    for (const shot of arr(target.shots)) if (!kept.has(shot.sceneId)) shot.sceneId='';
  });
  onProgress(1);
  return (copy?'按原文提取':'AI 生成')+rows.length+' 场';
}

async function stageScript(store, { projectId, settings, askModel, episodeId, scope, onProgress, scriptOptions }) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const episodes = targetEpisodes(project, { episodeId, scope });
  if (!episodes.length) throw new Error('没有可写的集；先导入小说或新建一集');
  const done = [];
  const skipped = [];
  if (scriptOptions) return runSelectedScript(store,project,findEpisode(project,episodeId),settings,scriptOptions,askModel,onProgress);
  const synced = [];
  const chapters = arr(project.novel && project.novel.chapters);
  for (let i = 0; i < episodes.length; i += 1) {
    const ep = episodes[i];
    const no = episodeNo(project, ep);
    const screenplay = screenplayText(project);
    const section = screenplay ? screenplaySection(screenplay, no) : null;
    // 剧本里已经有这一集（## 第N集 → ### 第N场）：分场必须跟剧本一一对应。
    const fromDoc = section ? parseScreenplayScenes(section.body) : [];
    const source = episodeSource(project, ep);
    if (!section && project.episodes.length===1 && screenplay && !splitScreenplay(screenplay).sections.length) source.text=screenplay;
    if (!source.text && !fromDoc.length) { skipped.push(ep.title + '（没有原文）'); continue; }
    // 0.41.2：剧本里已经有这一集的分场时，分场剧本就是它的结构化结果——正文照抄、场数照抄，
    // 不再让模型二次改写（模型会顺手补戏、换台词，剧本与分场就对不上了）。
    if (fromDoc.length) {
      let outScenes = [];
      await store.mutateProject(projectId, (p) => {
        const e = findEpisode(p, ep.id);
        if (!e) return;
        const prev = arr(e.script.scenes);
        const sameShape = prev.length === fromDoc.length;
        outScenes = fromDoc.map((s, idx) => {
          const heading = str(s.heading).trim() || ('第' + (idx + 1) + '场');
          // 场数与场头都没变时沿用原来的场 id，重跑一次不会把分镜挂的场冲掉。
          const keep = sameShape && prev[idx] && str(prev[idx].heading) === heading ? prev[idx].id : '';
          return { id: keep || uid('sc'), ...(keep && prev[idx].sceneAssetId ? {sceneAssetId:prev[idx].sceneAssetId} : {}), ...(keep && prev[idx].spaceRefId ? { spaceRefId: prev[idx].spaceRefId } : {}), heading, body: str(s.body), no: idx + 1 };
        });
        e.script.scenes = outScenes;
        const keptIds = new Set(outScenes.map((s) => s.id));
        arr(e.shots).forEach((s) => { if (s.sceneId && !keptIds.has(s.sceneId)) s.sceneId = ''; });
      });
      done.push(ep.title);
      synced.push(ep.title);
      onProgress((i + 1) / episodes.length);
      continue;
    }
    // 「参考章节」要真的是小说那一章；没有章节原文时才退回剧本正文。
    const chapter = ep.chapterIndex != null
      ? chapters.find((c) => num(c.index) === num(ep.chapterIndex))
      : null;
    const novelText = str(chapter && chapter.text).trim();
    const vars = {
      projectName: project.name,
      episodeTitle: ep.title,
      logline: project.brief.logline,
      styleAnchor: project.bible.styleAnchor,
      assets: assetsBrief(project),
      // 走到这里说明剧本里没有这一集的分场（手工项目、或剧本只写成了散文），按原文写。
      screenplay: str(source.text),
      chapterTitle: str(chapter && chapter.title) || str(section && section.title) || ep.title,
      chapterText: novelText ? clip(novelText, MAX_SOURCE) : clip(str(source.text), MAX_SOURCE),
    };
    const system = renderTemplate(promptFor(settings, 'script'), vars);
    const ask = (extra) => askJson(askModel, {
      system,
      prompt: '请为《' + ep.title + '》写分场剧本，只输出 system 里约定的 JSON：{"scenes":[...]}。'
        + '\n本集目标时长 ' + Math.max(10, num(project.brief.targetDuration, 60) || 60)
        + ' 秒，按这个时长控制场数与正文长度。按时空变化和行动目标分场，保留原台词顺序与归属，前场离开时的物件和人物状态要与后场一致。'
        + (extra || ''),
      maxTokens: 8000,
      temperature: 0.6,
    });
    const obj = await ask('');
    const scenes = arr(obj && obj.scenes);
    if (!scenes.length) throw new Error(ep.title + '：模型没有返回分场');
    await store.mutateProject(projectId, (p) => {
      const e = findEpisode(p, ep.id);
      if (!e) return;
      e.script.scenes = scenes.map((s, idx) => ({
        id: uid('sc'),
        heading: str(s && s.heading).trim() || ('第' + (idx + 1) + '场'),
        body: str(s && s.body),
        no: idx + 1,
      }));
      // 分场换了，旧分镜的 sceneId 不再指向任何一场：清空，避免分镜页按场筛选时错位。
      arr(e.shots).forEach((s) => { s.sceneId = ''; });
    });
    done.push(ep.title);
    onProgress((i + 1) / episodes.length);
  }
  if (!done.length) throw new Error('没有写成任何一集：' + skipped.join('、'));
  const parts = [];
  if (done.length - synced.length) parts.push('模型写了 ' + (done.length - synced.length) + ' 集');
  if (synced.length) parts.push('按剧本拆成 ' + synced.length + ' 集（正文照抄剧本，未二次改写）');
  return parts.join('；') + (skipped.length ? '，跳过 ' + skipped.length + ' 集' : '');
}

function resolveRefToken(project, codes, token) {
  const text = str(token).trim().replace(/^[「『【\[]|[」』】\]]$/g, '');
  if (!text) return null;
  const picture = text.match(/^<?\s*(?:Picture|Image)\s*(\d+)\s*>?$/i);
  if (picture) {
    const code = '图' + picture[1];
    return project.assets.find((a) => codes[a.id] === code) || null;
  }
  const m = text.match(/^(图|镜|声)\s*(\d+)$/);
  if (m) {
    const code = m[1] + m[2];
    return project.assets.find((a) => codes[a.id] === code) || null;
  }
  return project.assets.find((a) => a.name === text
    && a.kind !== 'variant' && a.kind !== 'angle' && a.kind !== 'final') || null;
}

function resolveVoiceToken(project, codes, token) {
  const text = str(token).trim().replace(/^[「『【\[]|[」』】\]]$/g, '');
  if (!text) return null;
  const audio = text.match(/^<?\s*Audio\s*(\d+)\s*>?$/i);
  if (audio) {
    const code = '声' + audio[1];
    return project.assets.find((a) => a.kind === 'voice' && codes[a.id] === code) || null;
  }
  const m = text.match(/^声\s*(\d+)$/);
  if (m) {
    const code = '声' + m[1];
    return project.assets.find((a) => a.kind === 'voice' && codes[a.id] === code) || null;
  }
  return project.assets.find((a) => a.kind === 'voice' && a.name === text) || null;
}

function spaceChoices(project, scene) {
  const groups = arr(project.assets).filter(a => a.kind === 'scene' && a.name).map(parent => {
    const cards = arr(project.assets).filter(a => a.parentId === parent.id &&
      (a.kind === 'variant' || a.kind === 'angle') && a.imageFile);
    const rank = a => /俯|鸟瞰|top.down|overhead/i.test(a.name) ? 0 : /反向|回望|reverse/i.test(a.name) ? 1 : 2;
    cards.sort((a,b) => rank(a) - rank(b) || (a.createdAt || 0) - (b.createdAt || 0));
    return { parent, cards };
  });
  const norm = text => str(text).normalize('NFKC').replace(/\s+/g,'').toLowerCase();
  const heading = norm(scene.heading);
  const matches = groups.filter(g => norm(g.parent.name) && heading.includes(norm(g.parent.name)));
  // 同名或包含多个地点的场头不盲选；如“客厅”和“老宅客厅”只取较具体者。
  const best = matches.filter(g => !matches.some(other => other !== g &&
    norm(other.parent.name) !== norm(g.parent.name) && norm(other.parent.name).includes(norm(g.parent.name))));
  const choices = groups.filter(g=>!scene.sceneAssetId || g.parent.id===scene.sceneAssetId).flatMap(g => g.cards.map(card => ({card, parent:g.parent})));
  const parent = scene.sceneAssetId ? groups.find(g=>g.parent.id===scene.sceneAssetId)?.parent : best.length === 1 ? best[0].parent : null;
  const preferred = mainSceneImage(project, parent);
  const auto = parent ? choices.find(x => x.parent.id === parent.id && x.card.id !== preferred.id) : null;
  const chosen = scene.spaceRefId ? choices.find(x => x.card.id === scene.spaceRefId) : auto;
  const primary = mainSceneImage(project, parent, chosen?.card.id);
  return { choices, auto, chosen, parent, primary };
}

/**
 * 给一个分场写分镜段（0.41）：整集跑（stageShots）和场头「生成分镜」单场跑都走这一段，
 * 所以提示词变量、建议段数、多机位切点拆分只有一个口径，两个入口不会长出两种结果。
 * 一个数组元素是一段视频，保留其中的全部镜头。
 */
// Only rewrite unambiguous notation outside spoken lines. Never guess missing cut times.
export function normalizeShotDraft(item, resolveImages, resolveVoice) {
  const changes=[];
  if (!item || typeof item.videoPrompt!=='string') return changes;
  const outside=(text,fn)=>text.split(/(<d>[\s\S]*?<\/d>)/gi).map((s,i)=>i%2?s:fn(s)).join('');
  let text=outside(item.videoPrompt,s=>s.replace(/[［【]Shot\s*([０-９\d]+)[］】]/gi,'[Shot $1]')
    .replace(/\[Shot\s*([０-９\d]+)\]/gi,(_,n)=>'[Shot '+Number(n.normalize('NFKC'))+']')
    .replace(/(\[Shot \d+\])[\s:：,，—-]*At\s+([０-９\d]+[：:][０-９\d]+(?:[.．][０-９\d]+)?|[０-９\d]+(?:[.．][０-９\d]+)?\s*(?:seconds?|secs?|s|秒))(?=[\s,，。;；]|$)/gi,
      (_,tag,raw)=>{
        const value=raw.normalize('NFKC').replace(/\s*(?:seconds?|secs?|s|秒)$/i,'');
        const [m,sec]=value.includes(':')?value.split(':'):['0',value];
        if (+sec>=60) return _;
        const [whole,fraction='']=sec.split('.');
        return tag+' At '+m.padStart(2,'0')+':'+whole.padStart(2,'0')+'.'+fraction.padEnd(3,'0');
      }));
  if (text!==item.videoPrompt) changes.push('统一镜号和时间码格式');
  const keys=[...text.matchAll(/^[ \t]*(subject_definitions|summary|retention_analysis|detailed_description|overall_soundscape|non_diegetic_music|integrated_multimodal_description)\s*[:：]/gm)];
  if (keys.length===6 && !text.slice(0,keys[0].index).trim() && referenceFields.every(k=>keys.some(m=>m[1]===k))
      && (keys.some((m,i)=>m[1]!==referenceFields[i] || m[0].endsWith('：')))) {
    const map=new Map(keys.map((m,i)=>[m[1],text.slice(m.index+m[0].length,keys[i+1]?.index).trim()]));
    text=referenceFields.map(k=>k+':\n'+map.get(k)).join('\n\n');
    changes.push('整理六字段');
  }
  const cuts=cutList(text);
  const ns=cuts.map(c=>c.no);
  if (ns.length && new Set(ns).size===ns.length && ns.some((n,i)=>n!==i+1) &&
      ns.every((n,i)=>!i || n>ns[i-1]) && [...text.matchAll(/\[Shot (\d+)\]/g)].every(m=>ns.includes(+m[1]))) {
    text=outside(text,s=>s.replace(/\[Shot (\d+)\]/g,(_,n)=>'[Shot '+(ns.indexOf(+n)+1)+']'));
    changes.push('同步连续镜号');
  }
  for (const [key,label] of [['refs','Picture'],['voices','Audio']]) {
    if (!Array.isArray(item[key])) continue;
    const tokens=item[key].map(v=>typeof v==='string' && /^(?:图|声|镜|<?(?:Picture|Audio))\s*[０-９\d]+>?$/i.test(v.trim()) ? v.trim().normalize('NFKC') : v);
    if (tokens.some((v,i)=>v!==item[key][i])) changes.push('规范素材编号');
    item[key]=tokens;
    const assets=key==='refs'?resolveImages(tokens):tokens.map(resolveVoice);
    if (assets.some(a=>!a)) continue;
    const keep=[],ids=[];
    const positions=assets.map((a,i)=>{
      if (!ids.includes(a.id)) { ids.push(a.id); keep.push(i); }
      return ids.indexOf(a.id)+1;
    });
    if (keep.length===assets.length) continue;
    if (key==='voices' && item.voiceSpeakers!==undefined) {
      const sp=item.voiceSpeakers;
      if (!Array.isArray(sp) || sp.length!==tokens.length || sp.some((v,i)=>v!==sp[keep[positions[i]-1]])) continue;
      item.voiceSpeakers=keep.map(i=>sp[i]);
    }
    item[key]=keep.filter(i=>i<tokens.length).map(i=>tokens[i]);
    text=outside(text,s=>s.replace(new RegExp('\\b'+label+'\\s+(\\d+)\\b','gi'),(m,n)=>positions[+n-1]?label+' '+positions[+n-1]:m));
    changes.push(label+' 去重并同步编号');
  }
  item.videoPrompt=text;
  return changes;
}

async function shotsForScene({
  store, project, ep, scenes, scene, si, settings, askModel, startNo, trace, preview, phase=()=>{},
}) {
  const codes = assetCodeMap(project.assets);
  const {chosen, parent, primary} = spaceChoices(project, scene);
  if (scene.sceneAssetId && !parent) throw Error('关联场景已失效，请重新选择场景资产');
  // 模型按主卡名称或图号引用。原位替换，避免移动其他 Picture 编号。
  const resolveImages = tokens => {
    const refs = arr(tokens).map(t => mainSceneImage(project, resolveRefToken(project, codes, t), chosen?.card.id));
    if (scene.sceneAssetId && primary) {
      const mapped = refs.map(a=>a && (a.kind==='scene' || project.assets.some(x=>x.id===a.parentId && x.kind==='scene')) ? primary : a);
      if (!mapped.includes(primary)) mapped.push(primary);
      return mapped;
    }
    if (primary && primary !== parent && !refs.some(a => a && (a.kind === 'scene' || a.parentId === parent.id ||
        project.assets.some(p => p.id === a.parentId && p.kind === 'scene')))) refs.push(primary);
    return refs;
  };
  const mainHint = scene.sceneAssetId ? '\n本场固定关联场景「'+parent.name+'」，每段 refs 只引用这一处场景主卡，保留一个场景图位置。'
    : primary && primary !== parent
    ? '\n主场景使用「' + parent.name + '」的正向平视图。每段 refs 用场景主卡编号引用该场景，程序在原位挂载平视图。平视图用于确定场景外观，辅助图只用于空间关系。'
    : '';
  if (!chosen && scene.spaceRefId && scene.spaceRefId !== 'off')
    throw new Error('场景辅助图已不可用，请重新选择、自动匹配或关闭辅助图');
  let image;
  if (chosen && askModel.capability && (await askModel.capability())?.image) {
    const file = await store.readFile(project.id, chosen.card.imageFile);
    image = { buffer:file.data, mime:chosen.card.imageMime || file.mime, name:chosen.card.imageFile };
  }
  const location=parent || chosen?.parent;
  const locationInfo=environment.sceneInfo(primary || chosen?.card,location);
  const locationDesc=primary?.desc || location?.desc || chosen?.card?.desc
    || arr(project.bible.scenes).find(x=>x.name===location?.name)?.desc;
  const setting=location ? '\n当前场景「'+location.name+'」的环境与光源（仅取与本场剧本一致的描述）：'
    + clip(locationDesc||scene.body.split('\n')[0],400).split('｜')[0].trim().replace(/[。]+$/,'')
    + '。每次切镜以此空间为基准，按景别写出可见背景、光向、人物受光与物体反射。剧本明确换景或转场时切换到相应环境。' : '';
  const spatial = chosen ? '\n本场空间：' + chosen.parent.name + '。辅助机位：' + chosen.card.name
    + '。辅助图由程序另行挂载，不在 refs 里重复列，不为它编图号。正常引用场景主卡和人物，最多使用8张参考图。各段保持空间布局、光向和人物进出方向一致。' : '';
  const script=fidelity.parse(scene.body);
  const plan = planSegments(scene.body);
  const maxShots = plan.max;
  const vars = {
    episodeTitle: ep.title,
    sceneHeading: str(scene.heading),
    sceneBody: clip(scene.body, MAX_SOURCE),
    sceneList: sceneListBrief(scenes),
    sceneIndex: si + 1,
    sceneCount: scenes.length,
    aspect: project.brief.aspect,
    assets: assetsBrief(project),
    voices: voicesBrief(project),
    styleAnchor: project.bible.styleAnchor,
  };
  const system = renderTemplate(promptFor(settings, 'shots'), vars) + '\n' + instructions(project.brief);
  const prior=si>0 ? ep.shots.filter(s=>s.sceneId===scenes[si-1].id).at(-1) : null;
  const exit=prior && prior.promptPlan?.source===shotKey(prior) ? prior.promptPlan.handoffs?.at(-1)?.exit : '';
  const continuity = continuityHint(exit);
  const cast = ['characters', 'voices'].flatMap(key => arr(project.bible[key])
    .filter(e => e.name && e.desc && vars.sceneBody.includes(e.name))
    .map(e => e.name + '：' + str(e.desc).slice(0, 130))).slice(0, 10);
  const direction = (cast.length ? '\n本场人物与音色设定（仅供保持一致）：' + cast.join('；') : '')
    + '\n开镜交代人物相对位置，后续镜头从上一段的动作落点接起。换景别要服务于信息揭示或反应，保持服装、持物手、光向与视线匹配。'
    + '\n台词每秒约四个汉字，另留两秒给气口和反应；每段最多36字，过长在语义停顿处拆段。按开口顺序绑定 voices，编号仅限本段，不把素材库编号当作本段序号。'
    + (continuity ? '\n邻场仅供衔接，不拍其中的事件和台词。时空连续时沿用人物位置、视线与道具状态。\n' + continuity : '')
    + '\n只拍当前场。按动作起点、变化和落点安排镜头，换镜要有新信息，保持轴线和视线方向。按台词长度留出停顿和反应，逐句核对说话者，不重说、不漏掉场尾。输出前核对图像引用按本段 refs 从 1 编号。音色按 voices 顺序挂载，正文无需另写 Audio 标签。';
  const request = (extra) => ({
    system, image,
    prompt: '请为「' + (str(scene.heading) || '第' + (si + 1) + '场') + '」写分镜段，只输出 system 里约定的 JSON：{"shots":[...]}。'
      + '\n' + segmentGuide(plan) + narrationGuide(scene.body) + travelGuide(scene.body) + sceneGuide(script)
      + '\n段数按视频片段计，不按镜头计。一个 videoPrompt 可有多个镜头，在对应模式的动作字段内依次写 [Shot 1]、[Shot 2] At 00:03.500, the camera cuts to ...，时间码按实际节奏递增且小于段长。换机位、景别和说话人均不必另起一段。' + direction + setting + spatial + mainHint
      + (extra || ''),
    maxTokens: 8000,
    temperature: extra ? 0.2 : 0.55,
  });
  const first=request('');
  const imageName=image?.name || '';
  if (preview) return {system,prompt:first.prompt+(image ? guideSuffix : ''),imageName,guide:chosen?.card.name || '',primary:primary?.name || '',maxTokens:first.maxTokens,temperature:first.temperature};
  if (trace) Object.assign(trace,{imageName,guide:chosen?.card.name || '',primary:primary?.name || ''});
  const ask=extra=>askJson(askModel,{...request(extra),trace,phase});
  function check(list) {
    if (list.length > maxShots) return '分镜超出 ' + maxShots + ' 段，请合并重复动作';
    if (!list.length) return '至少需要一段分镜';
    if (list.some(item=>!item || typeof item!=='object')) return '分镜必须为对象';
    for (const [i,item] of list.entries()) {
      const changes=normalizeShotDraft(item,resolveImages,t=>resolveVoiceToken(project,codes,t));
      if (changes.length) trace?.fixes.push('第'+(i+1)+'段 · '+changes.join('、'));
    }
    const narrationError = ensureNarration(scene.body,list);
    if (narrationError) return narrationError;
    const movementError = ensureTravel(scene.body,list);
    if (movementError) return movementError;
    for (const [i, item] of list.entries()) {
      const label = '第' + (i + 1) + '段';
      const text = str(item?.videoPrompt).trim();
      if (!text) return label + '缺少 videoPrompt';
      if (item.refs!=null && !Array.isArray(item.refs) || item.voices!=null && !Array.isArray(item.voices)) return label+'的 refs 和 voices 必须为数组';
      if (/<\/?d>/i.test(text.replace(/<d>[\s\S]*?<\/d>/gi, ''))) return label + '台词标签不完整';
      const timing = segmentIssue(text, item.duration);
      if (timing) return label + timing;
      const refs = resolveImages(item.refs);
      const voices = arr(item.voices).map(t => resolveVoiceToken(project, codes, t));
      const structureIssue=draftIssue(text,refs.length,voices.length,item.voiceSpeakers);
      if(structureIssue) return label+structureIssue;
      if (chosen && refs.length >= 9 && !refs.includes(chosen.card))
        return label + '请为场景辅助图留一位，refs 最多8张';
      if (refs.some(a => !a || a.kind === 'voice') || refs.length > 9 || new Set(refs).size !== refs.length)
        return label + '参考图不存在、重复或超过9张，请核对素材编号';
      if (voices.some(a => !a) || voices.length > 3 || new Set(voices).size !== voices.length)
        return label + '音色不存在、重复或超过3个，请核对声号';
      for (const [, kind, n] of text.matchAll(/<?\b(Picture|Audio)\s+(\d+)\b>?/gi)) {
        if (+n < 1 || +n > (kind.toLowerCase() === 'audio' ? voices : refs).length)
          return label + kind + ' ' + n + ' 超出本段引用范围';
      }
    }
    const texts=list.map(x=>x.videoPrompt);
    const result=fidelity.compare(script,texts);
    if(result.issues.length) return '本场原文不符：'+result.issues.map(x=>x.reason).join('、');
    const missing=coverageIssue(script,list,texts);
    if(missing) return missing;
    for(const [i,item] of list.entries()) {
      const events=result.bindings[i];
      const required=voiceBindings(events,project.assets,narratorCard(project));
      const selected=arr(item.voices).map((t,k)=>({asset:resolveVoiceToken(project,codes,t),id:item.voiceSpeakers?.[k]}));
      // A single unambiguous speaker needs no model call to attach the correct card.
      if(required.length===1 && events.every(e=>e.line.name===events[0].line.name)
          && !/\bAudio\s+\d+/i.test(texts[i]) && selected.length<=1) {
        const {asset,id}=required[0];
        item.voices=[codes[asset.id]||asset.name];
        if(id) item.voiceSpeakers=[id];
        selected[0]=required[0];
      }
      const wrong=bindingIssue(events,required,selected);
      if(wrong) return '本场音色不符：'+wrong;
    }
    return '';
  }
  let capped=arr((await ask(''))?.shots);
  phase('校验分镜');
  let issue=check(capped);
  if (issue) {
    const firstIssue=issue;
    trace?.errors.push(issue);
    const original=JSON.stringify({shots:capped});
    const correction='\n上次输出有误：'+issue+'。以本场剧情清单为准，删除初稿误加的台词和动作，补齐漏项，保留正确段落、人物归属和有效引用。返回修复后的完整 JSON，最多 '+maxShots+' 段。每段从 [Shot 1] 起，后续必须写 [Shot 2] At 00:03.500, ...，切点大于零且严格递增、小于段长。不要照抄示例时间。\n待修复的原稿：\n'+original;
    const fixed=arr((await ask(correction))?.shots);
    phase('复核修复结果');
    // Only accept changes to the flagged segment if its neighbours were already valid.
    const bad=firstIssue.match(/^第(\d+)段/);
    const unmodified=fixed.slice();
    if (bad && fixed.length===capped.length) {
      for (let i=0;i<fixed.length;i++) if (i!==Number(bad[1])-1) fixed[i]=capped[i];
    }
    issue=check(fixed);
    // More than one segment can need correction. Only import the next flagged segment.
    const accepted=new Set([Number(bad?.[1])]);
    while (issue && bad && fixed.length===capped.length) {
      const n=Number(issue.match(/^第(\d+)段/)?.[1]);
      if (!n || accepted.has(n) || !unmodified[n-1]) break;
      accepted.add(n);
      fixed[n-1]=unmodified[n-1];
      issue=check(fixed);
    }
    // If the local repair uncovered a scene-wide error, validate the complete
    // corrected scene instead of forcing erroneous neighbouring lines back in.
    if(issue && bad && /本场原文|本场音色|旁白|动作|coverage|提前到了/.test(issue) && !check(unmodified)) {
      fixed.splice(0,fixed.length,...unmodified);
      issue='';
    }
    if (issue) throw Error('修复后仍未通过：'+issue);
    capped=fixed;
  }
  const shots = [];
  capped.forEach(raw => {
    const videoPrompt = str(raw.videoPrompt).trim();
    const refIds = resolveImages(raw.refs).map(a => a.id);
    const voiceIds = [];
    arr(raw && raw.voices).forEach((token) => {
      const asset = resolveVoiceToken(project, codes, token);
      if (asset && voiceIds.indexOf(asset.id) < 0 && voiceIds.length < 3) voiceIds.push(asset.id);
    });
    if (chosen && !refIds.includes(chosen.card.id)) refIds.push(chosen.card.id);
    const baseTitle = str(raw && raw.title).trim() || ('第' + (startNo + shots.length + 1) + '段');
    const total = num(raw && raw.duration, 8);
    shots.push(planFor(raw,{
      id: uid('sh'),
      sceneId: scene.id,
      title: baseTitle,
      duration: Math.min(11, Math.max(4, Math.round(total), dialogueFloor(videoPrompt))),
      aspect: '',
      resolution: SHOT_RESOLUTION_DEFAULT,
      refIds,
      ...(chosen ? {spaceRefId:chosen.card.id} : {}),
      assetIds: [],
      storyboardIds: [],
      voiceIds,
      voiceId: voiceIds[0] || '',
      videoPrompt: chosen ? layoutPrompt(videoPrompt, refIds.indexOf(chosen.card.id) + 1, locationInfo) : videoPrompt,
      note: '',
      dialogue: '',
      size: '近景',
      camera: '',
    }));
  });
  return { shots, split: 0 };
}

// Save each scene via the same path as the single-scene button.
export async function generateEpisodeShots(store,{projectId,episodeId,baseRev,replace,sceneIds,askModel,job}) {
  const project=await store.readProject(projectId);
  const ep=project && findEpisode(project,episodeId);
  if (!ep || project.rev!==baseRev) throw Error('项目已更新，请刷新后再生成分镜');
  const covered=new Set(ep.shots.map(s=>s.sceneId));
  const targets=ep.script.scenes.map((scene,si)=>({scene,si})).filter(({scene})=>
    (!sceneIds || sceneIds.includes(scene.id)) && (replace || !covered.has(scene.id)));
  if (!targets.length) throw Error('没有待生成的场次');
  const report=job.report={total:targets.length,saved:0,savedIds:[],failed:[],remaining:targets.map(x=>x.scene.id),replace,shots:0};
  let rev=baseRev;
  for (const [i,{scene,si}] of targets.entries()) {
    if (job.stopRequested) break;
    const label=(i+1)+'/'+targets.length+' · '+(scene.heading || '第'+(si+1)+'场');
    job.message=label;
    try {
      const result=await generateSceneShots(store,{projectId,episodeId,sceneId:scene.id,askModel,job,baseRev:rev,batchLabel:label});
      report.shots+=result.shots;
      report.saved++;
      report.savedIds.push(scene.id);
      job.savedRev=rev=result.project.rev;
    } catch(e) {
      const error=String(e.message || e);
      report.failed.push({id:scene.id,no:si+1,heading:scene.heading,error});
      if (e.code==='PROJECT_CHANGED') job.stopRequested=true;
    }
    report.remaining.shift();
    job.progress=(i+1)/targets.length;
  }
  report.stopped=!!job.stopRequested;
  if (!report.saved && report.failed.length && !report.stopped) throw Error('未生成分镜 · '+report.failed[0].error);
  return {project:store.decorate(await store.readProject(projectId)),scenes:report.saved,shots:report.shots,report};
}

async function stageShots(store, { projectId, settings, askModel, episodeId, scope, onProgress }) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const episodes = targetEpisodes(project, { episodeId, scope });
  if (!episodes.length) throw new Error('没有可写分镜的集');
  const done = [];
  let totalShots = 0;
  for (let ei = 0; ei < episodes.length; ei += 1) {
    const ep = episodes[ei];
    const scenes = arr(ep.script && ep.script.scenes);
    if (!scenes.length) continue;
    const built = [];
    for (let si = 0; si < scenes.length; si += 1) {
      const r = await shotsForScene({
        store, project, ep, scenes, scene: scenes[si], si,
        settings, askModel, startNo: built.length,
      });
      if (!r.shots.length) throw new Error(ep.title + ' 第' + (si + 1) + '场：模型没有返回分镜');
      built.push(...r.shots);
    }
    if (!built.length) throw new Error(ep.title + '：没有可用的分镜（videoPrompt 全空）');
    await store.mutateProject(projectId, (p) => {
      const e = findEpisode(p, ep.id);
      if (!e) return;
      e.shots = built;
      e.stage = 'shots';
    });
    totalShots += built.length;
    done.push(ep.title);
    onProgress((ei + 1) / episodes.length);
  }
  if (!done.length) throw new Error('没有可写分镜的集：这些集还没有分场剧本');
  return '写了 ' + done.length + ' 集 / ' + totalShots + ' 段';
}

/**
 * 单个分场生成分镜（0.41）：分场剧本每一场场头的「生成分镜」按钮走这里。
 * 一次调用只动这一场——生成的分镜替换掉这一场原来的段，别的场的段原样保留、位置不变；
 * 一个分场可生成一段或多段，每段允许多个镜头。
 */
function assertShotRevision(p,rev) {
  if (rev!=null && p.rev!==rev) throw Object.assign(Error('项目已修改，保留已保存分镜，暂停后续场次'),{code:'PROJECT_CHANGED'});
}
export async function generateSceneShots(store,options) {
  const {job,sceneId,batchLabel,preview}=options;
  const trace={sceneId,started:Date.now(),calls:[],errors:[],fixes:[]};
  if (job) {
    if (!job.traces) Object.defineProperty(job,'traces',{value:[]});
    job.traces.push(trace);
  }
  const phase=step=>{
    trace.phase=step;
    if (job) job.message=(batchLabel || trace.heading || '分镜')+' · '+step;
  };
  try {
    phase('读取素材');
    const result=await runScene(store,{...options,trace,phase});
    trace.shots=result.shots;
    phase(preview?'已预览':'已保存');
    return result;
  } catch(e) {
    trace.errors.push(String(e.message || e));
    trace.failedAt=trace.phase;
    phase('失败');
    throw e;
  } finally { trace.ms=Date.now()-trace.started; }
}

async function runScene(store, {
  projectId, episodeId, sceneId, askModel, job, baseRev, batchLabel, preview,trace,phase,
}) {
  if (!askModel || typeof askModel.complete !== 'function') {
    throw new Error('生成分镜需要 DSH 文本模型');
  }
  const cap = typeof askModel.capability === 'function' ? await askModel.capability() : { ok: true };
  if (!preview && (!cap || !cap.ok)) throw new Error('生成分镜需要 DSH 默认模型：请先在 DSH 里选择一个文本模型');
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  assertShotRevision(project,baseRev);
  const ep = episodeId ? findEpisode(project,str(episodeId)) : project.episodes[0];
  if (!ep) throw new Error('没有可写分镜的集');
  const scenes = arr(ep.script && ep.script.scenes);
  const si = scenes.findIndex((s) => s.id === str(sceneId));
  if (si < 0) throw new Error('这一场已经不在了：刷新页面试试');
  const scene = scenes[si];
  trace.heading=scene.heading;
  trace.no=si+1;
  if (!str(scene.body).trim()) throw new Error('第' + (si + 1) + '场还是空的：先写这一场的正文，再生成分镜');

  const settings = await store.getSettings();
  if (job && !batchLabel) job.progress=0.08;
  const r = await shotsForScene({
    store, project, ep, scenes, scene, si,
    settings, askModel, startNo: 0, trace, phase, preview,
  });
  if (preview) return r;
  if (!r.shots.length) throw new Error('第' + (si + 1) + '场：模型没有返回可用的分镜（videoPrompt 全空）');
  const replaced = arr(ep.shots).filter((s) => s.sceneId === scene.id).length;
  if (job && !batchLabel) job.progress=0.92;
  phase('保存分镜');

  const sid = scene.id;
  const updated = await store.mutateProject(projectId, (p) => {
    assertShotRevision(p,project.rev);
    const e = findEpisode(p, ep.id);
    if (!e) throw new Error('集已经不在了');
    if (!arr(e.script.scenes).some((s) => s.id === sid)) throw new Error('这一场已经被删掉了');
    // 重生成保留原位。首次拆镜插到后续场次的第一段前，原有段之间的顺序不变。
    const first = arr(e.shots).findIndex((s) => s.sceneId === sid);
    const rest = arr(e.shots).filter((s) => s.sceneId !== sid);
    const later = new Set(e.script.scenes.slice(e.script.scenes.findIndex(s=>s.id===sid)+1).map(s=>s.id));
    const next = rest.findIndex(s=>later.has(s.sceneId));
    const at = first >= 0 ? Math.min(first, rest.length) : next >= 0 ? next : rest.length;
    rest.splice(at, 0, ...r.shots);
    e.shots = rest;
    e.stage = 'shots';
  });
  return {
    project: updated,
    episodeId: ep.id,
    sceneNo: si + 1,
    sceneHeading: str(scene.heading),
    shots: r.shots.length,
    replaced,
    split: r.split,
  };
}

async function stageShotOptimize(store, { projectId, settings, askModel, episodeId, scope, onProgress }) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const episodes = targetEpisodes(project, { episodeId, scope });
  if (!episodes.length) throw new Error('没有可完善的集');
  let total = 0;
  episodes.forEach((ep) => { total += arr(ep.shots).filter((s) => str(s.videoPrompt).trim()).length; });
  if (!total) throw new Error('这些集还没有分镜提示词');
  let index = 0;
  let changed = 0;
  let rejected = 0;
  for (const ep of episodes) {
    const updates = [];
    for (const shot of arr(ep.shots)) {
      const source = str(shot.videoPrompt).trim();
      const editable = layoutPrompt(source, 0);
      if (!editable) continue;
      const vars = {
        title: str(shot.title),
        duration: num(shot.duration, 0),
        aspect: str(shot.aspect) || str(project.brief.aspect),
        refs: arr(shot.refIds).length,
        voices: arr(shot.voiceIds).length,
        maxWords: 550,
      };
      const edit=localEdit(editable,renderTemplate(promptFor(settings,'shotOptimize'),vars),rewriteGuide);
      const reply=await askText(askModel,{system:edit.system,prompt:edit.prompt,maxTokens:4000,temperature:0.3});
      try {
        const text=edit.merge(reply);
        if(!text || rewriteIssue(editable,text,shot.duration)) rejected++;
        else if(text!==editable) updates.push({id:shot.id,key:shotKey(shot),text});
      } catch { rejected++; }
      index += 1;
      onProgress(index / total);
    }
    if (updates.length) {
      await store.mutateProject(projectId, (p) => {
        const e = findEpisode(p, ep.id);
        if (!e) return;
        updates.forEach((u) => {
          const s = e.shots.find((x) => x.id === u.id);
          // 优化期间用户可能手改过这一段：原文变了就不覆盖。
          if (s && shotKey(s)===u.key) {
            s.videoPrompt = layoutPrompt(u.text,s.spaceRefId ? s.refIds.indexOf(s.spaceRefId)+1 : 0,environment.references(p,s).info);
            changed++;
          } else rejected++;
        });
      });
    }
  }
  return '完善 ' + changed + '/' + total + ' 段' + (rejected ? '，优化校验未通过，保留原稿 ' + rejected + ' 段' : '');
}

const RUNNERS = {
  screenplay: stageScreenplay,
  brief: stageBrief,
  bible: stageBible,
  assets: stageAssets,
  script: stageScript,
  shots: stageShots,
  shotOptimize: stageShotOptimize,
};

/**
 * 跑一轮自动完善。job 只用来写 progress / message；返回值由 index.js 存进 job.result。
 */
export async function runAutoFill(store, {
  projectId, episodeId, stages, scope, askModel, job, scriptOptions,
}) {
  const selected = normalizeStages(stages);
  if (!selected.length) throw new Error('没有选择要完善的阶段');
  if (scriptOptions && (!episodeId || selected.length!==1 || selected[0]!=='script')) throw Error('请只选择当前集分场');
  const local=scriptOptions?.mode==='copy';
  if (!local && (!askModel || typeof askModel.complete !== 'function')) {
    throw new Error('自动完善需要 DSH 文本模型');
  }
  const cap = !local && typeof askModel.capability === 'function' ? await askModel.capability() : { ok: true };
  if (!cap || !cap.ok) throw new Error('自动完善需要 DSH 默认模型：请先在 DSH 里选择一个文本模型');
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const settings = await store.getSettings();

  const totalWeight = selected.reduce((sum, stage) => sum + STAGE_WEIGHT[stage], 0) || 1;
  const weights = {};
  selected.forEach((stage) => { weights[stage] = STAGE_WEIGHT[stage] / totalWeight; });

  const done = [];
  const failed = [];
  let base = 0;
  for (let i = 0; i < selected.length; i += 1) {
    const stage = selected[i];
    const label = AUTOFILL_STAGE_LABEL[stage] || stage;
    if (job) {
      job.message = '第 ' + (i + 1) + '/' + selected.length + ' 步 · ' + label;
      job.progress = Math.min(0.99, base);
    }
    const onProgress = (fraction) => {
      if (!job) return;
      const f = Math.max(0, Math.min(1, num(fraction, 0)));
      job.progress = Math.min(0.99, base + weights[stage] * f);
    };
    try {
      const detail = await RUNNERS[stage](store, {
        projectId, settings, askModel, scriptOptions, episodeId: str(episodeId), scope: str(scope) || 'all', onProgress,
      });
      done.push({ stage, label, detail });
      if (job) job.message = label + '：' + detail;
    } catch (e) {
      failed.push({ stage, label, message: String((e && e.message) || e) });
      if (job) job.message = label + ' 失败：' + String((e && e.message) || e);
    }
    base += weights[stage];
    if (job) job.progress = Math.min(0.99, base);
  }

  const final = await store.readProject(projectId);
  if (!final) throw new Error('项目已被删除，自动完善中止');
  if (!done.length) {
    throw new Error('全部阶段失败：' + failed.map((f) => f.label + ' — ' + f.message).join('；'));
  }
  return {
    project: store.decorate(final),
    stages: selected,
    done,
    failed,
  };
}
