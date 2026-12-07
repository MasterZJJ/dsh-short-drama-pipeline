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
  arr, str, num, now, uid, assetCodeMap, findEpisode,
  inferVoiceGender, cleanVoiceText, SHOT_RESOLUTION_DEFAULT,
} from './store.js';
import {
  promptFor, renderTemplate, buildAssetPrompt, customPrompt, anchorSceneCamera,
  SCENE_ANGLE_SPECS, buildSceneAnglePrompt,
} from './prompts.js';
import {
  screenplayText, screenplaySection, parseScreenplayScenes, scenesToMarkdown,
  mergeScreenplay, coerceScenes, splitScreenplay,
} from './screenplay.js';
import { extractJson } from './h3.js';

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
      rows.push((codes[a.id] ? codes[a.id] + ' ' : '') + (KIND_LABEL[kind] || kind) + ' ' + a.name);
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

/** 提示词里出现「切到 / 镜头切 / 转场」这类换机位说法时的切点。 */
const CUT_WORDS = ['切到', '切至', '镜头切', '画面切', '转场', '另一个镜头', '镜头转向'];

/**
 * 一条提示词里写了多个机位 → 按切点拆成多段（一段一个镜头）。
 * 切点落在台词 <d>…</d> 里就不拆：会把一句话劈成两半。
 */
export function splitMultiCamera(text) {
  const s = str(text);
  if (!s) return [];
  const marks = [];
  CUT_WORDS.forEach((word) => {
    let at = s.indexOf(word);
    while (at >= 0) {
      marks.push({ at, word });
      at = s.indexOf(word, at + word.length);
    }
  });
  if (!marks.length) return [s];
  marks.sort((a, b) => a.at - b.at);
  for (const mark of marks) {
    const before = s.slice(0, mark.at);
    const open = (before.match(/<d>/g) || []).length;
    const close = (before.match(/<\/d>/g) || []).length;
    if (open !== close) return [s];
  }
  const chunks = [];
  let start = 0;
  marks.forEach((mark) => {
    const piece = s.slice(start, mark.at).trim();
    if (piece) chunks.push(piece);
    start = mark.at + mark.word.length;
  });
  const tail = s.slice(start).replace(/^[\s:：,，、-]+/, '').trim();
  if (tail) chunks.push(tail);
  return chunks.length > 1 ? chunks : [s];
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

async function askJson(askModel, { system, prompt, maxTokens = 6000, temperature = 0.5 }) {
  let lastError = null;
  let ceiling = maxTokens;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const user = prompt + (attempt
      ? '\n\n上一次输出无法解析为 JSON。请只输出合法 JSON，不要代码块、不要解释。'
      : '');
    let text = '';
    try {
      const r = await askModel.complete({
        system, promptFor: () => user, maxTokens: ceiling, temperature,
        reasoningEffort: attempt ? undefined : 'off',
      });
      text = str(r && r.text);
    } catch (e) {
      lastError = e;
      ceiling = Math.min(16000, Math.round(ceiling * 1.5));
      continue;
    }
    const obj = extractJson(text);
    if (obj && typeof obj === 'object') return obj;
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
 * 没有小说原文、或原文只是一句话占位（<80 字）而分场已经写得像样的集，
 * 直接把已有分场整理成剧本，不调模型。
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
  const skipped = [];
  for (let i = 0; i < episodes.length; i += 1) {
    const ep = episodes[i];
    const no = episodeNo(project, ep);
    const chapter = ep.chapterIndex != null
      ? chapters.find((c) => num(c.index, 0) === num(ep.chapterIndex, 0))
      : null;
    const chapterText = str(chapter && chapter.text).trim();
    // 已有分场：原文是「一句话占位」（几十字）而分场已经写得像样时，直接从分场整理，
    // 别让模型拿一句话硬编一整集；原文够长才走「小说 → 剧本」。
    const existing = arr(ep.script && ep.script.scenes)
      .map((s) => ({ heading: str(s.heading), body: str(s.body) }))
      .filter((s) => s.heading || s.body);
    // 80 字以下当作「一句话占位」：真实小说的章动辄上千字，这个门槛只用来兜住占位原文。
    const enoughSource = chapterText.replace(/\s+/g, '').length >= 80;
    let scenes = [];
    let title = str(chapter && chapter.title) || str(ep.title);
    if (chapterText && (enoughSource || !existing.length)) {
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
          + '\n这一集是全剧第 ' + no + ' 集，人物称呼与说话方式要承接前面各集。',
        maxTokens: 16000,
        temperature: 0.6,
      });
      scenes = coerceScenes(text);
      if (!scenes.length) { skipped.push(ep.title + '（模型没有返回场）'); continue; }
    } else {
      scenes = existing;
      if (!scenes.length) { skipped.push(ep.title + '（没有原文，也没有分场）'); continue; }
      title = str(ep.title) || title;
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
  return '写了 ' + done.length + ' 集 · ' + chars + ' 字'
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
  const built = buildAssetPrompt({
    settings,
    kind: asset.kind,
    name: asset.name,
    desc: ent ? ent.desc : (asset.desc || asset.name),
    styleAnchor: project.bible.styleAnchor,
    projectName: project.name,
    hasImage: false,
    draft: '',
  });
  let text = await askText(askModel, {
    system: customPrompt(settings, 'assetSystem') || ASSET_SYSTEM_FALLBACK,
    prompt: built.system,
    maxTokens: 16000,
    temperature: 0.6,
  });
  if (asset.kind === 'scene') text = anchorSceneCamera(text);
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

async function stageScript(store, { projectId, settings, askModel, episodeId, scope, onProgress }) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const episodes = targetEpisodes(project, { episodeId, scope });
  if (!episodes.length) throw new Error('没有可写的集；先导入小说或新建一集');
  const done = [];
  const skipped = [];
  const synced = [];
  const mismatched = [];
  const chapters = arr(project.novel && project.novel.chapters);
  for (let i = 0; i < episodes.length; i += 1) {
    const ep = episodes[i];
    const no = episodeNo(project, ep);
    const screenplay = screenplayText(project);
    const section = screenplay ? screenplaySection(screenplay, no) : null;
    // 剧本里已经有这一集（## 第N集 → ### 第N场）：分场必须跟剧本一一对应。
    const fromDoc = section ? parseScreenplayScenes(section.body) : [];
    const source = episodeSource(project, ep);
    if (!source.text && !fromDoc.length) { skipped.push(ep.title + '（没有原文）'); continue; }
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
      // 分场阶段的模板自己写明：剧本里已有这一集时只整理，不另起一套情节。
      screenplay: fromDoc.length ? scenesToMarkdown(fromDoc) : str(source.text),
      chapterTitle: str(chapter && chapter.title) || str(section && section.title) || ep.title,
      chapterText: novelText ? clip(novelText, MAX_SOURCE) : (fromDoc.length ? '' : clip(str(source.text), MAX_SOURCE)),
    };
    const system = renderTemplate(promptFor(settings, 'script'), vars);
    const ask = (extra) => askJson(askModel, {
      system,
      prompt: '请为《' + ep.title + '》写分场剧本，只输出 system 里约定的 JSON：{"scenes":[...]}。'
        + '\n本集目标时长 ' + Math.max(10, num(project.brief.targetDuration, 60) || 60)
        + ' 秒，按这个时长控制场数与正文长度。'
        + (fromDoc.length
          ? '\n本集剧本已经分了 ' + fromDoc.length + ' 场：只把它们整理成 JSON，不要另起一套情节，'
            + '不要合并或拆散场，场数必须是 ' + fromDoc.length + '。'
          : '')
        + (extra || ''),
      maxTokens: 8000,
      temperature: 0.6,
    });
    let scenes = [];
    try {
      const obj = await ask('');
      scenes = arr(obj && obj.scenes);
      // 剧本有分场时场数必须对得上；对不上再问一次。
      if (fromDoc.length && scenes.length && scenes.length !== fromDoc.length) {
        const retry = await ask('\n注意：场数必须是 ' + fromDoc.length + '，与本集剧本一一对应。');
        const again = arr(retry && retry.scenes);
        if (again.length === fromDoc.length) scenes = again;
      }
    } catch (e) {
      // 模型这一集失败：剧本里已经有分场就直接拆回来，不让这一集空着。
      if (!fromDoc.length) throw e;
      scenes = fromDoc.map((s) => ({ heading: s.heading, body: s.body }));
      synced.push(ep.title);
    }
    if (!scenes.length) {
      if (!fromDoc.length) throw new Error(ep.title + '：模型没有返回分场');
      scenes = fromDoc.map((s) => ({ heading: s.heading, body: s.body }));
    }
    if (fromDoc.length && scenes.length !== fromDoc.length) {
      mismatched.push(ep.title + '（模型 ' + scenes.length + ' 场 → 按剧本 ' + fromDoc.length + ' 场）');
      scenes = fromDoc.map((s) => ({ heading: s.heading, body: s.body }));
    }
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
  if (done.length) parts.push('模型写了 ' + done.length + ' 集');
  if (synced.length) parts.push('模型失败，按剧本拆回 ' + synced.length + ' 集');
  if (mismatched.length) parts.push('场数与剧本不一致：' + mismatched.join('、'));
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

async function stageShots(store, { projectId, settings, askModel, episodeId, scope, onProgress }) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const episodes = targetEpisodes(project, { episodeId, scope });
  if (!episodes.length) throw new Error('没有可写分镜的集');
  const codes = assetCodeMap(project.assets);
  const done = [];
  let totalShots = 0;
  let splitShots = 0;
  const targetSeconds = Math.max(10, num(project.brief.targetDuration, 60) || 60);
  for (let ei = 0; ei < episodes.length; ei += 1) {
    const ep = episodes[ei];
    const scenes = arr(ep.script && ep.script.scenes);
    if (!scenes.length) continue;
    // 按本集目标时长给每一场一个段数口径：模板只写「每段 4-10 秒」，
    // 模型很容易一场写七八段，把 60 秒的集撑到三四分钟。这里把建议段数说清楚，并设上限兜底。
    const perScene = targetSeconds / scenes.length;
    const guideShots = Math.max(2, Math.round(perScene / 8));
    const maxShots = guideShots + 1;
    const sceneList = sceneListBrief(scenes);
    const built = [];
    for (let si = 0; si < scenes.length; si += 1) {
      const scene = scenes[si];
      const vars = {
        episodeTitle: ep.title,
        sceneHeading: str(scene.heading),
        sceneBody: clip(scene.body, MAX_SOURCE),
        sceneList,
        sceneIndex: si + 1,
        sceneCount: scenes.length,
        aspect: project.brief.aspect,
        assets: assetsBrief(project),
        voices: voicesBrief(project),
        styleAnchor: project.bible.styleAnchor,
      };
      const system = renderTemplate(promptFor(settings, 'shots'), vars);
      const ask = (extra) => askJson(askModel, {
        system,
        prompt: '请为「' + (str(scene.heading) || '第' + (si + 1) + '场') + '」写分镜段，只输出 system 里约定的 JSON：{"shots":[...]}。'
          + '\n本集目标时长 ' + targetSeconds + ' 秒，共 ' + scenes.length + ' 场；这一场约 '
          + Math.round(perScene) + ' 秒，建议 ' + guideShots + ' 段，最多 ' + maxShots + ' 段。'
          + '\n一段就是一个镜头：固定景别、固定机位、一条连续拍摄；这一场至少要写 2 段。'
          + (extra || ''),
        maxTokens: 8000,
        temperature: 0.55,
      });
      const first = await ask('');
      let rawShots = arr(first && first.shots);
      // 一个分场至少两个分镜：模型只给一段时再问一次。
      if (rawShots.length < 2) {
        const retry = await ask('\n注意：这一场至少要写 2 段，每段一个镜头（一个机位、一条连续拍摄）。');
        const more = arr(retry && retry.shots);
        if (more.length > rawShots.length) rawShots = more;
      }
      if (!rawShots.length) throw new Error(ep.title + ' 第' + (si + 1) + '场：模型没有返回分镜');
      const capped = rawShots.slice(0, maxShots);
      // 一条提示词里写了多个机位 → 拆成多段，每段一个镜头。
      const expanded = [];
      capped.forEach((raw) => {
        const text = str(raw && raw.videoPrompt).trim();
        if (!text) return;
        const chunks = splitMultiCamera(text);
        chunks.forEach((chunk, idx) => {
          expanded.push({ raw, chunk, parts: chunks.length, part: idx + 1 });
        });
      });
      expanded.forEach((item) => {
        const raw = item.raw;
        const videoPrompt = item.chunk;
        if (item.parts > 1) splitShots += 1;
        const refIds = [];
        arr(raw && raw.refs).forEach((token) => {
          const asset = resolveRefToken(project, codes, token);
          if (asset && refIds.indexOf(asset.id) < 0 && refIds.length < 9) refIds.push(asset.id);
        });
        const voiceIds = [];
        arr(raw && raw.voices).forEach((token) => {
          const asset = resolveVoiceToken(project, codes, token);
          if (asset && voiceIds.indexOf(asset.id) < 0 && voiceIds.length < 3) voiceIds.push(asset.id);
        });
        const baseTitle = str(raw && raw.title).trim() || ('第' + (built.length + 1) + '段');
        const total = num(raw && raw.duration, 8);
        built.push({
          id: uid('sh'),
          sceneId: scene.id,
          title: item.parts > 1 ? (baseTitle + '（' + item.part + '/' + item.parts + '）') : baseTitle,
          duration: Math.min(15, Math.max(4, Math.round(total / item.parts))),
          aspect: '',
          resolution: SHOT_RESOLUTION_DEFAULT,
          refIds,
          assetIds: [],
          storyboardIds: [],
          voiceIds,
          voiceId: voiceIds[0] || '',
          videoPrompt,
          note: item.parts > 1 ? '提示词里写了 ' + item.parts + ' 个机位，已按切点拆成 ' + item.parts + ' 段（一段一个镜头）' : '',
          dialogue: '',
          size: '近景',
          camera: '',
        });
      });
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
  return '写了 ' + done.length + ' 集 / ' + totalShots + ' 段（一段一个镜头）'
    + (splitShots ? '；按切点拆出 ' + splitShots + ' 段' : '');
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
  for (const ep of episodes) {
    const updates = [];
    for (const shot of arr(ep.shots)) {
      const source = str(shot.videoPrompt).trim();
      if (!source) continue;
      const vars = {
        title: str(shot.title),
        duration: num(shot.duration, 0),
        aspect: str(shot.aspect) || str(project.brief.aspect),
        refs: arr(shot.refIds).length,
        voices: arr(shot.voiceIds).length,
        maxWords: 220,
      };
      const system = renderTemplate(promptFor(settings, 'shotOptimize'), vars);
      const text = await askText(askModel, {
        system,
        prompt: '参考提示词原文（只改写法：不换戏、不加人物、不改台词、不改 <Picture N> 的对应关系）：\n\n' + source,
        maxTokens: 2400,
        temperature: 0.5,
      });
      if (text && text !== source) updates.push({ id: shot.id, source, text });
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
          if (s && str(s.videoPrompt).trim() === u.source) { s.videoPrompt = u.text; changed += 1; }
        });
      });
    }
  }
  return '完善 ' + changed + '/' + total + ' 段';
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
  projectId, episodeId, stages, scope, askModel, job,
}) {
  const selected = normalizeStages(stages);
  if (!selected.length) throw new Error('没有选择要完善的阶段');
  if (!askModel || typeof askModel.complete !== 'function') {
    throw new Error('自动完善需要 DSH 文本模型');
  }
  const cap = typeof askModel.capability === 'function' ? await askModel.capability() : { ok: true };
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
        projectId, settings, askModel, episodeId: str(episodeId), scope: str(scope) || 'all', onProgress,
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
