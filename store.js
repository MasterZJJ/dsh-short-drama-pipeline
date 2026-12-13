/**
 * Host-side project store for the short-drama pipeline.
 *
 * Layout under the workspace:
 *   .short-drama-pipeline/
 *     settings.json                 image / TTS / vision endpoints (keys stay here)
 *     projects/<projectId>.json     one project = project-level brief + bible + assets + episodes
 *     files/<projectId>/<file>      uploaded / generated images and audio
 *
 * The store is deliberately dependency-free: routes, agent tools and tests all
 * call the same functions, so the browser and the conversation see one truth.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { PROMPT_KEYS, normalizeStylePresets, segmentTemplate } from './prompts.js';
import {
  normalizeScreenplay, screenplayText, screenplayReady, splitScreenplay, parseScreenplayScenes,
} from './screenplay.js';

// 8：项目多了一份整本剧本 project.screenplay（0.39）。
export const VERSION = 8;
// final = 成片：分镜段直接生成的视频自动进这一类（0.14）。
// 'variant' = 主卡（场景 / 道具 / 角色）的变体素材：parentId 指向主卡（场景角度、道具角度 / 状态、角色表情 / 造型），
// 不进资产库主列表。
// 'angle' 是 0.23 的旧名，读入时折成 'variant'；保留在合法类型里，避免旧项目读进来直接掉成 other。
export const ASSET_KINDS = ['character', 'scene', 'prop', 'storyboard', 'voice', 'final', 'variant', 'angle', 'other'];
export const VARIANT_PARENT_KINDS = ['scene', 'prop', 'character'];
export const BIBLE_LISTS = { character: 'characters', scene: 'scenes', prop: 'props', voice: 'voices' };
/** 声音卡性别：male / female / neutral（空 = 未标注）。 */
export const VOICE_GENDERS = ['male', 'female', 'neutral'];
export const VOICE_GENDER_LABEL = { male: '男', female: '女', neutral: '中性' };
/** 把模型/人工给的性别写法归一；认不出返回空串。 */
export function normalizeVoiceGender(value) {
  const s = String(value == null ? '' : value).trim().toLowerCase();
  if (!s) return '';
  const tagged = s.match(/(?:性别|gender)\s*[:：=]?\s*(male|female|neutral|男|女|中性)/i);
  if (tagged) {
    const t = tagged[1].toLowerCase();
    if (t === 'male' || t === '男') return 'male';
    if (t === 'female' || t === '女') return 'female';
    return 'neutral';
  }
  if (/^(male|m|man|boy|gentleman|男|男性|男生|男人|男孩)$/.test(s)) return 'male';
  if (/^(female|f|woman|girl|lady|女|女性|女生|女人|女孩)$/.test(s)) return 'female';
  if (/^(neutral|androgynous|nonbinary|中性|中性音|非二元)$/.test(s)) return 'neutral';
  if (/female|woman|girl|lady|女性|女声|女生|女人|女孩/.test(s)) return 'female';
  if (/(?:^|[（(，,；;、\s])女(?:性|声|生|人|孩)?(?=[）)，,；;、\s]|$)/.test(s)) return 'female';
  if (/male|\bman\b|\bboy\b|男性|男声|男生|男人|男孩/.test(s)) return 'male';
  if (/(?:^|[（(，,；;、\s])男(?:性|声|生|人|孩)?(?=[）)，,；;、\s]|$)/.test(s)) return 'male';
  if (/neutral|androgynous|中性/.test(s)) return 'neutral';
  return '';
}
/** 从若干段文字里推断声音性别（顺序：显式字段 > 名称/提示词/角色描述）。 */
export function inferVoiceGender(...parts) {
  for (const part of parts) {
    const g = normalizeVoiceGender(part);
    if (g) return g;
  }
  return '';
}
// 0.14：生成片段模块已移除，分镜视频直接在「分镜段」生成；成片由分镜段直接合成。
export const STAGE_IDS = ['brief', 'bible', 'assets', 'script', 'shots', 'final'];
/** 分镜段参数：比例（空 = 跟随立项/设定集画幅）、分辨率档位、参考图/参考音色上限。 */
export const SHOT_RATIOS = ['9:16', '16:9', '1:1', '4:3', '3:4', '2:3', '3:2', '21:9'];
export const SHOT_RESOLUTIONS = [480, 720, 768, 1080];
export const SHOT_RESOLUTION_DEFAULT = 768;
export const MAX_SHOT_REFS = 9;
export const MAX_SHOT_VOICES = 3;

// ------------------------------------------------------------
// 提示词保真：正文（videoPrompt）一字不改，发视频模型的就是它
// ------------------------------------------------------------

/**
 * 旧版六字段数据的迁移：把六个大块按 H3 顺序拼成一条正文。
 * 只用于读旧项目（0.18 及更早）时兜底，新数据只有 videoPrompt 一份。
 */
const LEGACY_SIX_KEYS = [
  'subject_definitions', 'summary', 'retention_analysis',
  'detailed_description', 'overall_soundscape', 'non_diegetic_music',
];
function legacySixPrompt(six, compose) {
  const c = compose && typeof compose === 'object' ? compose : {};
  const blocks = {};
  const from = (c.six && typeof c.six === 'object') ? c.six : {};
  LEGACY_SIX_KEYS.forEach((k) => { blocks[k] = str(from[k]) || str(six && six[k]); });
  // 画风独立字段：放回镜头正文首行。
  const style = str(c.style).replace(/\s+/g, ' ').trim();
  if (style) blocks.detailed_description = '画风：' + style + (blocks.detailed_description ? '\n' + blocks.detailed_description : '');
  // 台词独立字段：%N$s 占位替换回 <d> 行（说话人 / 语气有就带上）。
  const rows = arr(c.dialogue).filter((d) => str(d && d.line).trim());
  if (rows.length) {
    const lines = rows.map((d) => {
      const line = str(d.line).trim();
      const lang = /[\u4e00-\u9fa5]/.test(line) ? 'Chinese' : 'English';
      const who = str(d.speaker).trim();
      const tone = str(d.tone).trim();
      return (who ? who + ' ' : '') + (tone ? '（语气：' + tone + '）' : '') + '<d>[' + lang + '] ' + line + '</d>';
    });
    let body = blocks.detailed_description;
    const used = new Set();
    body = body.replace(/%(\d+)\$s/g, (all, n) => {
      const i = Number(n) - 1;
      if (!(i >= 0) || i >= lines.length) return '';
      used.add(i);
      return lines[i];
    });
    const rest = lines.filter((x, i) => !used.has(i));
    blocks.detailed_description = [body, ...rest].filter(Boolean).join('\n');
  }
  return LEGACY_SIX_KEYS
    .map((k) => ({ k, v: str(blocks[k]).trim() }))
    .filter((x) => x.v)
    .map((x) => x.k + ':\n' + x.v)
    .join('\n\n');
}

const DEFAULT_SETTINGS = {
  image: { baseUrl: '', apiKey: '', model: 'gpt-image-1', size: '' },
  tts: { baseUrl: '', apiKey: '', model: 'tts-1', voice: 'alloy', format: 'mp3' },
  vision: { baseUrl: '', apiKey: '', model: '' },
  video: {
    baseUrl: '', apiKey: '', model: '', protocol: 'auto', size: '',
    pollSec: 5, timeoutSec: 900, seed: 0,
  },
  render: {
    ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', height: 720, fps: 25,
    loudness: -14, burnSubtitles: false,
    fontName: 'Noto Sans CJK SC', fontsDir: '/system/fonts',
  },
  // 提示词设置（0.31）：留空 = 用 prompts.js 里的内置默认，所以这里默认全是空串。
  prompts: PROMPT_KEYS.reduce((acc, k) => { acc[k] = ''; return acc; }, {}),
  // 画风预设（0.33）：空 = 用 prompts.js 里的内置那一组；用户改过就整组存这里。
  styles: { presets: [] },
};

// 设置分区字段白名单：text 原样字符串，num 数值，bool 布尔
const SETTINGS_SPEC = {
  image: { text: ['baseUrl', 'model', 'size'], num: [], bool: [] },
  tts: { text: ['baseUrl', 'model', 'voice', 'format'], num: [], bool: [] },
  vision: { text: ['baseUrl', 'model'], num: [], bool: [] },
  video: { text: ['baseUrl', 'model', 'protocol', 'size'], num: ['pollSec', 'timeoutSec', 'seed'], bool: [] },
  render: {
    text: ['ffmpeg', 'ffprobe', 'fontName', 'fontsDir'],
    num: ['height', 'fps', 'loudness'], bool: ['burnSubtitles'],
  },
  prompts: { text: PROMPT_KEYS.slice(), num: [], bool: [] },
  styles: { text: [], num: [], bool: [] },
};

export function now() { return Date.now(); }
export function uid(prefix) { return prefix + '_' + randomUUID().replace(/-/g, '').slice(0, 12); }
export function str(v) { return typeof v === 'string' ? v : (v == null ? '' : String(v)); }
export function arr(v) { return Array.isArray(v) ? v : []; }
export function num(v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; }
export function round1(n) { return Math.round(num(n, 0) * 10) / 10; }
function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
function validId(id) { return /^[A-Za-z0-9_-]{3,80}$/.test(String(id || '')); }

function freshChecks() { return { sound: false, color: false, subtitle: false, loudness: false }; }

export function emptyEpisode(title, n) {
  return {
    id: uid('ep'),
    title: str(title) || '第' + (num(n, 1)) + '集',
    chapterIndex: null,
    stage: 'script',
    script: { scenes: [] },
    shots: [],
    clips: [],
    final: { url: '', note: '', delivered: false, checks: freshChecks() },
    createdAt: now(),
    updatedAt: now(),
  };
}

export function emptyProject(name) {
  const t = now();
  return {
    version: VERSION,
    id: uid('pr'),
    name: str(name) || '未命名短剧',
    brief: {
      logline: '', genre: '', audience: '', tone: '', notes: '',
      aspect: '9:16', targetDuration: 60,
    },
    bible: { worldview: '', styleAnchor: '', characters: [], scenes: [], props: [], voices: [] },
    assets: [],
    novel: null,
    // 整本剧本（0.39）：小说导入后按「提示词设置 → 整本剧本」生成，后面所有阶段都从它来。
    screenplay: normalizeScreenplay(null),
    episodes: [emptyEpisode('第1集', 1)],
    createdAt: t,
    updatedAt: t,
    rev: 0,
  };
}

function normalizeEntity(x) {
  return { id: str(x && x.id) || uid('en'), name: str(x && x.name), desc: str(x && x.desc) };
}
// 辅助图只是同一空间的另一视角，不创建新的 Subject。只替换插件生成的整行。
export function layoutPrompt(text, picture) {
  const line = n => 'Use <Picture ' + n + '> as the scene layout reference only. Preserve the same room geometry, door and window positions, furniture placement, light direction and movement paths. Keep the scripted camera angle, not the reference viewpoint.';
  const clean = str(text).replace(/^Use <Picture (\d+)> as the scene layout reference only\.[^\r\n]*(?:\r?\n|$)/gm,
    (match,n) => match.trimEnd() === line(n) ? '' : match);
  if (!clean.trim() || picture < 1) return clean.trimEnd();
  const block = /^subject_definitions\s*:[ \t]*\r?\n/im.exec(clean);
  if (!block) return line(picture) + '\n' + clean;
  const start = block.index + block[0].length;
  const rest = clean.slice(start);
  const next = rest.search(/^[ \t]*(?:summary|retention_analysis|detailed_description|overall_soundscape|non_diegetic_music)\s*:/im);
  const pos = next < 0 ? clean.length : start + next;
  const before = clean.slice(0,pos).trimEnd();
  return before + '\n' + line(picture) + clean.slice(before.length);
}

function normalizeScene(x, i) {
  return {
    id: str(x && x.id) || uid('sc'),
    heading: str(x && x.heading),
    ...(x && x.spaceRefId ? { spaceRefId: str(x.spaceRefId) } : {}),
    body: str(x && x.body),
    no: i + 1,
  };
}
/**
 * 旧数据修正：提示词里的 <Picture N> / <Audio N> 有空洞（如 1,2,5）时，
 * 按首次出现顺序压成 1..K，refIds / voiceIds 同步只保留这 K 项。
 * 只在「提示词自身还有引用」时执行，避免把自动追加的 Reference images 行误删。
 */
function compactShotMedia(prompt, refIds, voiceIds) {
  const original = str(prompt);
  const stripped = original.replace(/\n?Reference images:\s*[^\n]*/gi, '').trim();
  const picRe = /<Picture\s+(\d+)>|\bPicture\s+(\d+)\b/gi;
  const collectPics = (text) => {
    const out = [];
    for (const m of text.matchAll(picRe)) {
      const n = Number(m[1] || m[2]);
      if (n > 0 && out.indexOf(n) < 0) out.push(n);
    }
    return out;
  };
  let text = original;
  let nextRefs = refIds;
  const refs = collectPics(stripped);
  const hasGap = refs.some((n, idx) => n !== idx + 1);
  if (refs.length && hasGap && refs.every((n) => n <= refIds.length)) {
    const map = new Map(refs.map((n, idx) => [n, idx + 1]));
    text = stripped.replace(picRe, (m, a, b) => {
      const to = map.get(Number(a || b));
      return to ? '<Picture ' + to + '>' : m;
    });
    nextRefs = refs.map((n) => refIds[n - 1]);
  }
  const audioRe = /<Audio\s+(\d+)>/gi;
  const auds = [];
  for (const m of text.matchAll(audioRe)) {
    const n = Number(m[1]);
    if (n > 0 && auds.indexOf(n) < 0) auds.push(n);
  }
  let nextVoices = voiceIds;
  if (auds.length && auds.some((n, idx) => n !== idx + 1) && auds.every((n) => n <= voiceIds.length)) {
    const map = new Map(auds.map((n, idx) => [n, idx + 1]));
    text = text.replace(audioRe, (m, n) => {
      const to = map.get(Number(n));
      return to ? '<Audio ' + to + '>' : m;
    });
    nextVoices = auds.map((n) => voiceIds[n - 1]);
  }
  return { prompt: text, refIds: nextRefs, voiceIds: nextVoices };
}

function normalizeShot(x, i, project) {
  const videoStatus = ['todo', 'running', 'done', 'failed'].indexOf(str(x && x.videoStatus)) >= 0
    ? str(x.videoStatus) : 'todo';
  const uniq = (list) => [...new Set(arr(list).map(str).filter(Boolean))];
  const legacyBoards = uniq(x && x.storyboardIds);
  const legacyAssets = uniq(x && x.assetIds);
  // refIds 是「参考图」的唯一有序来源（顺序即 <Picture N>）。
  // 旧项目没有 refIds 时用 分镜资产 + 引用资产 迁移；两者都保留，工具/交付稿仍可读。
  let refIds = uniq(x && x.refIds);
  if (!refIds.length && (legacyBoards.length || legacyAssets.length)) refIds = uniq(legacyBoards.concat(legacyAssets));
  refIds = refIds.slice(0, MAX_SHOT_REFS);
  // 旧客户端/工具可能只写 storyboardIds/assetIds：合并进 refIds，避免保存一次就丢图。
  const extraRefs = uniq(legacyBoards.concat(legacyAssets)).filter((id) => refIds.indexOf(id) < 0);
  if (extraRefs.length) refIds = refIds.concat(extraRefs).slice(0, MAX_SHOT_REFS);
  let voiceIds = uniq(x && x.voiceIds);
  const legacyVoice = str(x && x.voiceId);
  if (!voiceIds.length && legacyVoice) voiceIds = [legacyVoice];
  if (legacyVoice && voiceIds.indexOf(legacyVoice) < 0 && voiceIds.length < MAX_SHOT_VOICES) voiceIds.push(legacyVoice);
  voiceIds = voiceIds.slice(0, MAX_SHOT_VOICES);
  const aspect = SHOT_RATIOS.indexOf(str(x && x.aspect)) >= 0 ? str(x.aspect) : '';
  const resolution = SHOT_RESOLUTIONS.indexOf(num(x && x.resolution, SHOT_RESOLUTION_DEFAULT)) >= 0
    ? num(x.resolution, SHOT_RESOLUTION_DEFAULT) : SHOT_RESOLUTION_DEFAULT;
  // 提示词正文：新数据只有 videoPrompt 一份，读入与生成都不改写。
  // 旧项目（0.18 及更早）把内容写在六字段 / compose 里：首次规范化时折成一条正文，
  // 保证老项目打开不是「提示词全空」；旧字段本身不再写回项目。
  let videoPrompt = str(x && x.videoPrompt).trim();
  if (!videoPrompt) {
    const legacy = legacySixPrompt(x && x.six, x && x.compose)
      || str(x && x.rawPrompt).trim()
      || str(x && x.composePrompt).trim();
    if (legacy) {
      const migrated = compactShotMedia(legacy, refIds, voiceIds);
      videoPrompt = migrated.prompt;
      refIds = migrated.refIds;
      voiceIds = migrated.voiceIds;
    }
  }
  const speakers = Object.fromEntries(voiceIds.filter(id=>/^S[1-9]\d*$/.test(x?.voiceSpeakers?.[id])).map(id=>[id,x.voiceSpeakers[id]]));
  const plan=x?.promptPlan;
  const shot = {
    ...(Object.keys(speakers).length ? {voiceSpeakers:speakers} : {}),
    ...(plan?.schemaVersion===1 && Array.isArray(plan.handoffs) ? {promptPlan:{schemaVersion:1,source:str(plan.source),handoffs:plan.handoffs.slice(0,32).map(c=>({entry:str(c?.entry).slice(0,200),exit:str(c?.exit).slice(0,200)}))}} : {}),
    id: str(x && x.id) || uid('sh'),
    no: i + 1,
    sceneId: str(x && x.sceneId),
    title: str(x && x.title),
    duration: clamp(num(x && x.duration, 6), 0, 600),
    aspect,
    resolution,
    size: str(x && x.size) || '近景',
    camera: str(x && x.camera),
    note: str(x && x.note),
    dialogue: str(x && x.dialogue),
    refIds,
    ...(x && x.spaceRefId && refIds.includes(x.spaceRefId) ? { spaceRefId: x.spaceRefId } : {}),
    assetIds: legacyAssets.filter((id) => refIds.indexOf(id) >= 0),
    storyboardIds: legacyBoards.filter((id) => refIds.indexOf(id) >= 0),
    videoPrompt,
    videoFile: str(x && x.videoFile),
    videoMime: str(x && x.videoMime),
    videoStatus,
    videoError: str(x && x.videoError),
    videoDuration: clamp(num(x && x.videoDuration, 0), 0, 600),
    videoAt: num(x && x.videoAt, 0),
    // 这段视频用的种子：留作「同一条提示词再拍一次」的复现凭据（0 = 旧数据 / 未知）。
    videoSeed: clamp(Math.floor(num(x && x.videoSeed, 0)), 0, 2147483647),
    audioFile: str(x && x.audioFile),
    audioMime: str(x && x.audioMime),
    audioSeconds: clamp(num(x && x.audioSeconds, 0), 0, 600),
    audioText: str(x && x.audioText),
    voiceIds,
    voiceId: voiceIds[0] || legacyVoice,
    createdAt: num(x && x.createdAt, now()),
  };
  return shot;
}
/** 上传的参考图：[{ file, mime, name }]，最多 4 张；同文件去重。 */
function normalizeRefFiles(list) {
  const seen = new Set();
  const out = [];
  arr(list).forEach((f) => {
    const file = str(f && f.file);
    if (!file || seen.has(file)) return;
    seen.add(file);
    out.push({ file, mime: str(f && f.mime) || 'image/png', name: str(f && f.name) });
  });
  return out.slice(0, 4);
}
function normalizeAsset(x, project) {
  const kind = ASSET_KINDS.indexOf(str(x && x.kind)) >= 0 ? str(x.kind) : 'other';
  const status = ['todo', 'done', 'accepted'].indexOf(str(x && x.status)) >= 0 ? str(x.status) : 'todo';
  const origin = ['manual', 'upload', 'generated', 'copied'].indexOf(str(x && x.origin)) >= 0 ? str(x.origin) : 'manual';
  const source = x && x.source && typeof x.source === 'object'
    ? { projectId: str(x.source.projectId), projectName: str(x.source.projectName), assetId: str(x.source.assetId) }
    : null;
  return {
    id: str(x && x.id) || uid('as'),
    ...(['appearance','mechanism','state','closing'].includes(x?.h3Role) ? {h3Role:x.h3Role} : {}),
    kind,
    name: str(x && x.name),
    // 变体卡的机位 / 状态说明（0.35）：主卡一般留空，补提示词时 desc 会当上下文传给模型。
    desc: str(x && x.desc),
    aspect: kind === 'voice' ? '' : (str(x && x.aspect) || (project && project.brief && project.brief.aspect) || '9:16'),
    refId: str(x && x.refId),
    prompt: str(x && x.prompt),
    negative: str(x && x.negative),
    status,
    origin,
    imageFile: str(x && x.imageFile),
    imageMime: str(x && x.imageMime),
    imageAt: num(x && x.imageAt, 0),
    audioFile: str(x && x.audioFile),
    audioMime: str(x && x.audioMime),
    audioAt: num(x && x.audioAt, 0),
    // 成片（kind='final'）：分镜段生成的视频，自动入库；shotId/episodeId 用来原地更新与清除联动。
    videoFile: str(x && x.videoFile),
    videoMime: str(x && x.videoMime),
    videoAt: num(x && x.videoAt, 0),
    videoDuration: clamp(num(x && x.videoDuration, 0), 0, 600),
    shotId: str(x && x.shotId),
    episodeId: str(x && x.episodeId),
    // 角度卡：parentId = 主场景资产 id（kind='angle' 时有效，见 normalizeProject 的对账）。
    parentId: str(x && x.parentId),
    voice: str(x && x.voice),
    ttsText: str(x && x.ttsText),
    ...(kind === 'voice' && [0.9, 1, 1.1, 1.2, 1.3, 1.4].includes(Number(x?.voiceTempo))
      ? { voiceTempo: Number(x.voiceTempo) } : {}),
    gender: kind === 'voice'
      ? (normalizeVoiceGender(x && x.gender) || inferVoiceGender(x && x.name, x && x.prompt, x && x.ttsText))
      : '',
    refIds: arr(x && x.refIds).map(str).filter(Boolean),
    refFiles: normalizeRefFiles(x && x.refFiles),
    source,
    createdAt: num(x && x.createdAt, now()),
    updatedAt: num(x && x.updatedAt, now()),
  };
}
function normalizeClip(x, i) {
  const source = ['shots', 'scene', 'all', 'external'].indexOf(str(x && x.source)) >= 0 ? str(x.source) : 'external';
  return {
    id: str(x && x.id) || uid('cl'),
    title: str(x && x.title) || '片段 ' + (i + 1),
    url: str(x && x.url),
    file: str(x && x.file),
    mime: str(x && x.mime),
    source,
    duration: clamp(num(x && x.duration, 0), 0, 3600),
    shotIds: arr(x && x.shotIds).map(str).filter(Boolean),
    status: ['todo', 'done', 'accepted'].indexOf(str(x && x.status)) >= 0 ? str(x.status) : 'todo',
    renderedAt: num(x && x.renderedAt, 0),
    createdAt: num(x && x.createdAt, now()),
  };
}
function normalizeFinal(x) {
  const fin = x && typeof x === 'object' ? x : {};
  const checks = fin.checks && typeof fin.checks === 'object' ? fin.checks : {};
  return {
    url: str(fin.url), note: str(fin.note), delivered: !!fin.delivered,
    file: str(fin.file), mime: str(fin.mime),
    duration: clamp(num(fin.duration, 0), 0, 3600),
    subtitleFile: str(fin.subtitleFile),
    renderedAt: num(fin.renderedAt, 0),
    loudness: num(fin.loudness, 0),
    checks: { sound: !!checks.sound, color: !!checks.color, subtitle: !!checks.subtitle, loudness: !!checks.loudness },
  };
}
function normalizeNovel(x) {
  if (!x || typeof x !== 'object') return null;
  const chapters = arr(x.chapters).map((c, i) => ({
    index: num(c && c.index, i + 1),
    title: str(c && c.title) || '第' + (i + 1) + '章',
    text: str(c && c.text),
  })).filter((c) => c.text.trim());
  if (!chapters.length) return null;
  return { title: str(x.title) || '未命名小说', importedAt: num(x.importedAt, now()), chapters };
}

export function normalizeProject(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const project = {
    version: VERSION,
    id: validId(src.id) ? str(src.id) : uid('pr'),
    name: str(src.name) || '未命名短剧',
    brief: {
      ...(['product','storyAd'].includes(src.brief?.h3Genre) ? {h3Genre:src.brief.h3Genre} : {}),
      ...Object.fromEntries(['h3Facts','h3Screen','h3VoiceOnly'].filter(k=>src.brief?.[k]).map(k=>[k,str(src.brief[k]).slice(0,2000)])),
      logline: str(src.brief && src.brief.logline),
      genre: str(src.brief && src.brief.genre),
      audience: str(src.brief && src.brief.audience),
      tone: str(src.brief && src.brief.tone),
      notes: str(src.brief && src.brief.notes),
      aspect: str(src.brief && src.brief.aspect) || '9:16',
      targetDuration: clamp(num(src.brief && src.brief.targetDuration, 60), 0, 3600),
    },
    bible: {
      worldview: str(src.bible && src.bible.worldview),
      styleAnchor: str(src.bible && src.bible.styleAnchor),
      characters: arr(src.bible && src.bible.characters).map(normalizeEntity),
      scenes: arr(src.bible && src.bible.scenes).map(normalizeEntity),
      props: arr(src.bible && src.bible.props).map(normalizeEntity),
      voices: arr(src.bible && src.bible.voices).map(normalizeEntity),
    },
    assets: [],
    novel: normalizeNovel(src.novel),
    screenplay: normalizeScreenplay(src.screenplay),
    episodes: [],
    createdAt: num(src.createdAt, now()),
    updatedAt: num(src.updatedAt, now()),
    rev: 0,
  };
  project.assets = arr(src.assets).map((a) => normalizeAsset(a, project));
  // 参考图只允许指向本项目其它资产；自己引用自己、悬空 id 都清掉（不依赖有没有分集）
  const assetIdSet = new Set(project.assets.map((a) => a.id));
  project.assets.forEach((a) => {
    a.refIds = arr(a.refIds).filter((id) => assetIdSet.has(id) && id !== a.id);
  });
  // 角度卡对账：parentId 必须指向本项目的场景卡，且不能套娃。父卡没了就把角度卡退回普通场景卡，
  // 不要把图藏在一个打不开的弹窗里。只有 kind='angle' 的卡保留 parentId。
  // 0.23 的 kind='angle' 折成通用的 'variant'，再对账父子关系：parentId 必须指向本项目的场景 / 道具卡，
  // 不能套娃。父卡没了 / 父卡类型变了，就把变体卡退回普通卡（kind='other'），不要把图藏在打不开的弹窗里。
  project.assets.forEach((a) => { if (a.kind === 'angle') a.kind = 'variant'; });
  const assetById = new Map(project.assets.map((a) => [a.id, a]));
  project.assets.forEach((a) => {
    if (a.kind !== 'variant') { a.parentId = ''; return; }
    const parent = assetById.get(a.parentId);
    if (!parent || parent.id === a.id || parent.kind === 'variant'
      || VARIANT_PARENT_KINDS.indexOf(parent.kind) < 0) {
      a.kind = 'other';
      a.parentId = '';
    }
  });
  const seen = new Set();
  const eps = arr(src.episodes).map((e) => {
    const id = validId(e && e.id) && !seen.has(str(e.id)) ? str(e.id) : uid('ep');
    seen.add(id);
    const ep = {
      id,
      title: str(e && e.title) || '第' + (project.episodes.length + 1) + '集',
      chapterIndex: e && e.chapterIndex != null && Number.isFinite(Number(e.chapterIndex)) ? Number(e.chapterIndex) : null,
      // 旧版 stage='clips'（0.13 前）：模块已移除，归到「分镜段」，避免项目打开时报未知阶段。
      stage: str(e && e.stage) === 'clips' ? 'shots' : (STAGE_IDS.indexOf(str(e && e.stage)) >= 0 ? str(e.stage) : 'script'),
      script: { scenes: arr(e && e.script && e.script.scenes).map(normalizeScene) },
      shots: arr(e && e.shots).map((x, i) => normalizeShot(x, i, project)),
      clips: arr(e && e.clips).map(normalizeClip),
      final: normalizeFinal(e && e.final),
      createdAt: num(e && e.createdAt, now()),
      updatedAt: num(e && e.updatedAt, now()),
    };
    // 悬空引用清理：分镜指向不存在的场/资产，片段指向不存在的段
    const sceneIds = new Set(ep.script.scenes.map((s) => s.id));
    ep.shots.forEach((s) => { if (s.sceneId && !sceneIds.has(s.sceneId)) s.sceneId = ''; });
    const assetIds = new Set(project.assets.map((a) => a.id));
    const boardIds = new Set(project.assets.filter((a) => a.kind === 'storyboard').map((a) => a.id));
    const voiceIds = new Set(project.assets.filter((a) => a.kind === 'voice').map((a) => a.id));
    // refIds 是参考图的唯一顺序；assetIds / storyboardIds 只是兼容旧工具/交付稿的投影。
    ep.shots.forEach((s) => {
      // 0.7：参考图允许先挂「还没图」的资产槽。H3 生成会把图槽按 <Picture N> 顺序
      // 直接挂好，等资产库出图后再生成视频；没图就生成会由宿主明确拦住，
      // 而不是在这里静默删掉、让编号悄悄前移。
      s.refIds = arr(s.refIds).filter((id) => assetIds.has(id)).slice(0, MAX_SHOT_REFS);
      if (s.spaceRefId || s.videoPrompt.includes('as the scene layout reference only.')) {
        const number = s.spaceRefId ? s.refIds.indexOf(s.spaceRefId) + 1 : 0;
        s.videoPrompt = layoutPrompt(s.videoPrompt, number);
        if (!number) delete s.spaceRefId;
      }
      s.assetIds = s.refIds.filter((id) => !boardIds.has(id));
      s.storyboardIds = s.refIds.filter((id) => boardIds.has(id));
      s.voiceIds = arr(s.voiceIds).filter((id) => voiceIds.has(id)).slice(0, MAX_SHOT_VOICES);
      s.voiceId = s.voiceIds[0] || '';
    });
    const shotIds = new Set(ep.shots.map((s) => s.id));
    ep.clips.forEach((c) => { c.shotIds = c.shotIds.filter((id) => shotIds.has(id)); });
    project.episodes.push(ep);
    return ep;
  });
  if (!eps.length) project.episodes.push(emptyEpisode('第1集', 1));
  return project;
}

// ============================================================
// 派生值 / 校验 / 交付稿（Host 与 Client 同口径）
// ============================================================
export function assetCodeMap(assets) {
  const map = {};
  let n = 0;
  let b = 0;
  let m = 0;
  ['character', 'scene', 'prop', 'other'].forEach((kind) => {
    assets.filter((a) => a.kind === kind).forEach((a) => { n += 1; map[a.id] = '图' + n; });
  });
  assets.filter((a) => a.kind === 'storyboard').forEach((a) => { b += 1; map[a.id] = '镜' + b; });
  assets.filter((a) => a.kind === 'voice').forEach((a) => { m += 1; map[a.id] = '声' + m; });
  // 成片：独立编号「成1、成2…」（分镜段生成的视频自动入库）。
  let f = 0;
  assets.filter((a) => a.kind === 'final').forEach((a) => { f += 1; map[a.id] = '成' + f; });
  // 变体：场景卡的按「角1、角2…」，道具卡的按「变1、变2…」，不占「图N」的号；
  // 按创建时间排，编号与弹窗里的顺序一致。'angle' 是 0.23 的旧名，未规范化时也认。
  const assetById = new Map(assets.map((a) => [a.id, a]));
  const variantSeq = {};
  assets.filter((a) => a.kind === 'variant' || a.kind === 'angle').slice()
    .sort((x, y) => num(x.createdAt, 0) - num(y.createdAt, 0))
    .forEach((a) => {
      const parent = assetById.get(a.parentId);
      const prefix = parent && parent.kind === 'scene' ? '角' : '变';
      const key = a.parentId || '';
      variantSeq[key] = (variantSeq[key] || 0) + 1;
      map[a.id] = prefix + variantSeq[key];
    });
  return map;
}
export function assetTitle(project, a) {
  const list = BIBLE_LISTS[a.kind] ? project.bible[BIBLE_LISTS[a.kind]] : [];
  const ent = arr(list).find((x) => x.id === a.refId);
  return (ent && ent.name) || a.name || '未命名资产';
}
export function assetMissing(project) {
  const out = [];
  ['character', 'scene', 'prop', 'voice'].forEach((kind) => {
    arr(project.bible[BIBLE_LISTS[kind]]).forEach((ent) => {
      if (!project.assets.some((a) => a.kind === kind && a.refId === ent.id)) out.push({ kind, refId: ent.id, name: ent.name });
    });
  });
  return out;
}
export function syncAssets(project) {
  let added = 0;
  assetMissing(project).forEach((m) => {
    project.assets.push(normalizeAsset({ kind: m.kind, refId: m.refId, name: m.name, origin: 'manual' }, project));
    added += 1;
  });
  const live = new Set(project.assets.map((a) => a.id));
  const liveVoices = new Set(project.assets.filter((a) => a.kind === 'voice').map((a) => a.id));
  project.episodes.forEach((ep) => ep.shots.forEach((s) => {
    s.refIds = arr(s.refIds).filter((id) => live.has(id));
    s.assetIds = arr(s.assetIds).filter((id) => live.has(id));
    s.storyboardIds = arr(s.storyboardIds).filter((id) => live.has(id));
    s.voiceIds = arr(s.voiceIds).filter((id) => liveVoices.has(id));
    s.voiceId = s.voiceIds[0] || (liveVoices.has(str(s.voiceId)) ? s.voiceId : '');
  }));
  return added;
}
export function findEpisode(project, episodeId) {
  return arr(project.episodes).find((e) => e.id === episodeId) || null;
}
export function episodeStats(ep) {
  const seconds = arr(ep.shots).reduce((s, x) => s + num(x.duration, 0), 0);
  const chars = arr(ep.script.scenes).reduce((s, x) => s + str(x.body).replace(/\s+/g, '').length, 0);
  return { scenes: arr(ep.script.scenes).length, shots: arr(ep.shots).length, seconds: Math.round(seconds * 10) / 10, chars };
}

/**
 * 从 H3 台词里取出真正要念的字。
 * 台词形如：`(S1) says: <d>[Chinese] 妈？</d><d>[English] Mom?</d>`
 * 中文优先（本项目 TTS 用中文），其次取第一段 <d>，最后才退回整行。
 */
export function dialogueSpeech(dialogue) {
  const raw = str(dialogue);
  if (!raw.trim()) return '';
  const tags = [...raw.matchAll(/<d>([\s\S]*?)<\/d>/gi)].map((m) => m[1]);
  const pick = (list) => list.map((x) => x.replace(/\[(?:Chinese|Mandarin|Cantonese)\]/gi, '')).join(' ');
  let text = '';
  if (tags.length) {
    const zh = tags.filter((x) => /\[(?:Chinese|Mandarin|Cantonese)\]/i.test(x));
    text = zh.length ? pick(zh) : pick(tags.slice(0, 1));
  } else {
    text = raw.replace(/^\s*\([^)]*\)\s*(?:says|说|说道)?\s*[:：]\s*/i, '');
  }
  return text
    .replace(/\[(?:Chinese|English|Mandarin|Cantonese|Japanese)\]/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
export function dialogueSpeaker(dialogue) {
  const m = str(dialogue).match(/^\s*\(([^)]+)\)\s*says/i);
  return m ? m[1].trim() : '';
}
/**
 * 这一段的台词文本：优先 shot.dialogue（旧字段/TTS 原文），
 * 其次从「参考提示词」里的 <d>…</d> 取（新界面只保留参考提示词）。
 * 提示词里没有 <d> 就不当作台词，避免把整条英文提示词念出来。
 */
export function shotSpeechText(shot) {
  const direct = dialogueSpeech(shot && shot.dialogue);
  if (direct) return direct;
  const prompt = str(shot && shot.videoPrompt);
  if (!/<d>[\s\S]*?<\/d>/i.test(prompt)) return '';
  return dialogueSpeech(prompt);
}

/**
 * 音色卡的试听文本可能带「样句:」「引号」「/」这类制作标记；
 * TTS 只该念句子本身，所以统一清一遍再送合成。
 */
export function cleanVoiceText(text) {
  let s = str(text).trim();
  if (!s) return '';
  s = s.replace(/^\s*(?:试听样句|试听文本|试听台词|样句|台词)\s*[:：]\s*/i, '');
  s = s.replace(/[“”"「」『』]/g, '');
  s = s.replace(/\s*[/／|｜]\s*/g, '。');
  s = s.replace(/[ \t]+/g, ' ');
  s = s.replace(/。{2,}/g, '。');
  s = s.replace(/([。！？!?；;])[。，、；;,]+/g, '$1');
  s = s.replace(/^[。，、；;,\s]+|[。，、；;,\s]+$/g, '');
  if (s && !/[。！？!?；;]$/.test(s)) s += '。';
  return s;
}
export function shotSpeaker(shot) {
  return dialogueSpeaker(shot && shot.dialogue) || dialogueSpeaker(shot && shot.videoPrompt);
}

export function estimateSpeechSeconds(text, charsPerSecond) {
  const n = str(text).replace(/\s+/g, '').length;
  const rate = num(charsPerSecond, 4.2) || 4.2;
  return round1(n / rate);
}

/**
 * 这段台词由谁出声：视频模型自己念（覆盖词里有 <d>…</d>），还是后期 TTS 配音。
 * 同时给出音色参考资产（挂 shot.voiceId 且卡里有音频才有）。
 */
export function shotVoiceMode(project, shot) {
  const voiced = /<d>[\s\S]*?<\/d>/i.test(str(shot && shot.videoPrompt));
  const ids = arr(shot && shot.voiceIds).length ? arr(shot.voiceIds) : (str(shot && shot.voiceId) ? [str(shot.voiceId)] : []);
  const voices = ids.map((id) => arr(project && project.assets).find((a) => a.kind === 'voice' && a.id === id))
    .filter((a) => a && a.audioFile).slice(0, MAX_SHOT_VOICES);
  const asset = voices[0] || null;
  return { voiced, voiceId: ids[0] || '', asset, voices, hasRef: voices.length > 0 };
}
/** 交付稿里的一行：出声方式 + 音色参考编号。 */
export function voiceModeLine(project, shot) {
  const m = shotVoiceMode(project, shot);
  if (!m.voiced) return '出声：后期配音（TTS）';
  const codes = assetCodeMap(arr(project && project.assets));
  const names = m.voices.map((a) => (codes[a.id] || a.id) + ' ' + (a.name || '未命名'));
  return '出声：模型自念' + (names.length
    ? '（音色参考 ' + names.join('、') + '）'
    : '（无音色参考，声线由提示词描述）');
}

/**
 * 时间轴：全局段序 + 每段起止 + 配音对账 + 按场分组。
 * 渲染与面板都用这一份口径，避免“面板显示 58 秒、成片 63 秒”。
 */
export function timelinePlan(ep) {
  const sceneList = arr(ep && ep.script && ep.script.scenes);
  let cursor = 0;
  const shots = arr(ep && ep.shots).map((s, i) => {
    const start = round1(cursor);
    const duration = round1(Math.max(0, num(s.duration, 0)));
    cursor += duration;
    const audioSeconds = round1(num(s.audioSeconds, 0));
    const speech = shotSpeechText(s);
    return {
      id: s.id, no: i + 1, sceneId: str(s.sceneId), size: str(s.size),
      start, end: round1(cursor), duration,
      speech, speaker: shotSpeaker(s),
      audioSeconds, audio: !!s.audioFile, video: !!s.videoFile,
      voiced: /<d>[\s\S]*?<\/d>/i.test(str(s.videoPrompt)),
      videoStatus: str(s.videoStatus) || 'todo',
      over: audioSeconds > 0 && audioSeconds > duration + 0.05,
      gap: audioSeconds > 0 ? round1(duration - audioSeconds) : null,
    };
  });
  const groups = [];
  sceneList.forEach((scene, si) => {
    const list = shots.filter((s) => s.sceneId === scene.id);
    if (!list.length) return;
    groups.push({
      sceneId: scene.id, no: si + 1, title: scene.heading || '场' + (si + 1),
      start: list[0].start, end: list[list.length - 1].end, shots: list,
    });
  });
  const known = new Set(sceneList.map((x) => x.id));
  const loose = shots.filter((s) => !s.sceneId || !known.has(s.sceneId));
  if (loose.length) {
    groups.push({ sceneId: '', no: 0, title: '未归场', start: loose[0].start, end: loose[loose.length - 1].end, shots: loose });
  }
  const warnings = [];
  shots.forEach((s) => {
    if (s.over) warnings.push('第' + s.no + '段配音 ' + s.audioSeconds + ' 秒，超过镜头 ' + s.duration + ' 秒');
    if (s.speech && !s.audio && !s.voiced) warnings.push('第' + s.no + '段有台词但还没配音');
    if (s.voiced && s.audio) warnings.push('第' + s.no + '段提示词已让视频模型自己出声，又挂了配音：成片会两个人念同一句');
    if (!s.video) warnings.push('第' + s.no + '段还没有视频');
  });
  return {
    total: round1(cursor),
    shots, groups, warnings,
    counts: {
      shots: shots.length,
      video: shots.filter((s) => s.video).length,
      audio: shots.filter((s) => s.audio).length,
      speech: shots.filter((s) => s.speech).length,
    },
  };
}

export function renderFrame(aspect, height) {
  const h = Math.max(240, Math.round(num(height, 720)));
  const m = str(aspect).match(/(\d+)\s*[:：]\s*(\d+)/);
  if (!m) return { width: even(h * 9 / 16), height: even(h) };
  const w = Number(m[1]);
  const hh = Number(m[2]);
  if (!w || !hh) return { width: even(h * 9 / 16), height: even(h) };
  return { width: even(h * w / hh), height: even(h) };
}
export function even(n) {
  const v = Math.max(2, Math.round(num(n, 2)));
  return v % 2 === 0 ? v : v + 1;
}
export function srtTime(seconds) {
  const totalMs = Math.max(0, Math.round(num(seconds, 0) * 1000));
  const h = Math.floor(totalMs / 3600000);
  const m = Math.floor((totalMs % 3600000) / 60000);
  const s = Math.floor((totalMs % 60000) / 1000);
  const ms = totalMs % 1000;
  const p2 = (x) => String(x).padStart(2, '0');
  return p2(h) + ':' + p2(m) + ':' + p2(s) + ',' + String(ms).padStart(3, '0');
}
export function buildSrt(cues) {
  const list = arr(cues).filter((c) => str(c && c.text).trim() && num(c.end, 0) > num(c.start, 0));
  return list.map((c, i) => (i + 1) + '\r\n' + srtTime(c.start) + ' --> ' + srtTime(c.end) + '\r\n' + str(c.text).trim() + '\r\n').join('');
}
export function checkStage(project, stage, episode) {
  const checks = [];
  const add = (ok, label) => { checks.push({ ok: !!ok, label }); };
  const ep = episode || (project.episodes && project.episodes[0]);
  if (stage === 'screenplay') {
    const text = screenplayText(project);
    add(screenplayReady(project), '剧本正文');
    add(splitScreenplay(text).sections.length >= 1, '按集分节（## 第N集）');
    add(text ? parseScreenplayScenes(text).length >= 1 : false, '按场分段（### 第N场）');
  } else if (stage === 'brief') {
    add(str(project.brief.logline).trim(), '一句话梗概');
    add(str(project.brief.genre).trim() || str(project.brief.tone).trim(), '类型或情绪落点');
    add(num(project.brief.targetDuration, 0) > 0, '单集目标时长');
    add(!!str(project.brief.aspect).trim(), '画幅');
  } else if (stage === 'bible') {
    add(str(project.bible.worldview).trim(), '世界观');
    add(str(project.bible.styleAnchor).trim(), '风格锚');
    add(arr(project.bible.characters).length >= 1, '至少 1 个角色');
    add(arr(project.bible.scenes).length >= 1, '至少 1 个场景');
  } else if (stage === 'assets') {
    const missing = assetMissing(project);
    // 变体卡是主卡（场景 / 道具）的附属素材，不算资产库的「一张卡」，也不参与提示词闸门。
    const cards = arr(project.assets).filter((a) => a.kind !== 'variant' && a.kind !== 'angle');
    add(cards.length >= 1, '至少 1 张资产卡');
    add(missing.length === 0, '设定集条目都有卡');
    add(cards.length >= 1 && cards.every((a) => a.kind === 'storyboard' || a.kind === 'final' || str(a.prompt).trim()), '参考卡都有提示词（分镜/成片卡可空）');
  } else if (stage === 'script') {
    const scenes = ep ? arr(ep.script.scenes) : [];
    add(scenes.length >= 1, '至少 1 场');
    add(scenes.length >= 1 && scenes.every((s) => str(s.body).replace(/\s+/g, '').length >= 10), '每场都有正文');
  } else if (stage === 'shots') {
    const shots = ep ? arr(ep.shots) : [];
    add(shots.length >= 1, '至少 1 段');
    add(shots.length >= 1 && shots.every((s) => num(s.duration, 0) > 0), '每段有时长');
    add(shots.length >= 1 && shots.every((s) => str(s.videoPrompt).trim()), '每段有参考提示词');
    add(shots.every((s) => num(s.duration, 0) <= 11), '每段不超过 11 秒');
  } else if (stage === 'final') {
    const fin = ep ? ep.final : {};
    add(!!(str(fin.url).trim() || str(fin.file).trim() || str(fin.note).trim()), '成片地址、文件或交付说明');
    add(!!fin.delivered, '标记已交付');
  }
  return { checks, ok: checks.length > 0 && checks.every((c) => c.ok) };
}

export function buildExportText(project, ep) {
  const codes = assetCodeMap(project.assets);
  const L = [];
  L.push('《' + project.name + '》');
  L.push(ep.title);
  L.push('');
  L.push('## 立项');
  L.push('- 一句话：' + project.brief.logline);
  L.push('- 类型：' + project.brief.genre);
  L.push('- 观众：' + project.brief.audience);
  L.push('- 情绪：' + project.brief.tone);
  L.push('- 画幅 / 目标时长：' + project.brief.aspect + ' / ' + project.brief.targetDuration + ' 秒');
  if (project.brief.notes) L.push('- 创作意图：' + project.brief.notes);
  L.push('');
  L.push('## 设定集');
  L.push('### 世界观');
  L.push(project.bible.worldview);
  L.push('### 风格锚');
  L.push(project.bible.styleAnchor);
  L.push('');
  [['character', '角色'], ['scene', '场景'], ['prop', '道具'], ['voice', '声音']].forEach(([kind, label]) => {
    const list = arr(project.bible[BIBLE_LISTS[kind]]);
    if (!list.length) return;
    L.push('### ' + label);
    list.forEach((x) => L.push('- ' + x.name + '：' + x.desc));
    L.push('');
  });
  // 整本剧本（0.39）：交付稿里只放这一集的那一段；整本在「剧本」页导出 .md。
  const screenplay = screenplayText(project);
  if (screenplay) {
    const no = ep.chapterIndex != null ? num(ep.chapterIndex, 0) : arr(project.episodes).findIndex((x) => x.id === ep.id) + 1;
    const section = splitScreenplay(screenplay).sections.find((s) => s.no === no);
    L.push('## 剧本');
    if (section) {
      L.push('### 第' + no + '集' + (section.title ? ' · ' + section.title : ''));
      L.push(section.body);
    } else {
      L.push('（这一集还没有剧本分节；整本剧本 ' + String(screenplay.replace(/\s+/g, '').length) + ' 字，见「剧本」页。）');
    }
    L.push('');
  }
  if (ep.script.scenes.length) {
    L.push('## 分场剧本');
    ep.script.scenes.forEach((s, i) => {
      L.push('### 场' + (i + 1) + ' ' + s.heading);
      L.push(s.body);
      L.push('');
    });
  }
  L.push('## 资产卡');
  const ordered = [];
  ['character', 'scene', 'prop', 'other', 'storyboard', 'voice', 'final'].forEach((kind) => project.assets.filter((a) => a.kind === kind).forEach((a) => ordered.push(a)));
  ordered.forEach((a) => {
    const usage = { character: '角色参考', scene: '场景参考', prop: '道具参考', storyboard: '分镜参考', voice: '声音参考', other: '参考' }[a.kind] || '参考';
    const aspect = { character: '2:3', scene: '16:9', prop: '1:1', storyboard: '16:9', other: '1:1', voice: '—' }[a.kind];
    L.push('### ' + (codes[a.id] || '') + ' ' + assetTitle(project, a));
    L.push('- 资产编号：' + (codes[a.id] || ''));
    L.push('- 资产名称：' + assetTitle(project, a));
    L.push('- 用途：' + usage);
    if (a.kind !== 'voice') L.push('- 建议画幅：' + (a.aspect || aspect));
    if (a.kind === 'voice' && a.gender) L.push('- 性别：' + (VOICE_GENDER_LABEL[a.gender] || a.gender));
    if (a.source) L.push('- 来源：' + (a.source.projectName || a.source.projectId) + ' / ' + (a.source.assetId || ''));
    L.push('');
    L.push(a.prompt || '');
    L.push('');
  });
  // 变体素材：场景卡的角度、道具卡的角度 / 状态、角色卡的表情 / 造型。单列一节，按主卡分组。
  const variants = project.assets.filter((a) => a.kind === 'variant' || a.kind === 'angle');
  if (variants.length) {
    L.push('## 变体素材');
    project.assets.filter((a) => a.kind === 'scene' || a.kind === 'prop' || a.kind === 'character').forEach((parent) => {
      const mine = variants.filter((a) => a.parentId === parent.id)
        .sort((x, y) => num(x.createdAt, 0) - num(y.createdAt, 0));
      if (!mine.length) return;
      L.push('### ' + (codes[parent.id] || '') + ' ' + assetTitle(project, parent)
        + (parent.kind === 'scene' ? '（场景角度）' : (parent.kind === 'prop' ? '（道具角度 / 状态）' : '（角色表情 / 造型）')));
      mine.forEach((a) => {
        L.push('- ' + (codes[a.id] || '') + ' ' + assetTitle(project, a)
          + '（' + (a.aspect || '—') + '，' + (a.imageFile ? '有图' : '无图') + '）');
        if (a.prompt) L.push('  ' + a.prompt);
      });
    });
    L.push('');
  }
  if (ep.shots.length) {
    L.push('## 分镜段');
    ep.shots.forEach((s, i) => {
      const refs = arr(s.refIds).map((id) => project.assets.find((a) => a.id === id)).filter(Boolean);
      const voices = arr(s.voiceIds).map((id) => project.assets.find((a) => a.id === id)).filter(Boolean);
      L.push('【第' + (i + 1) + '段' + (s.title ? ' · ' + s.title : '') + '｜' + s.duration + '秒｜比例 ' + (s.aspect || project.brief.aspect || '—')
        + '｜分辨率 ' + (s.resolution || SHOT_RESOLUTION_DEFAULT) + 'P】');
      L.push('参考图（<Picture N> 按此顺序）：' + (refs.length
        ? refs.map((a, n) => (n + 1) + ' = ' + (codes[a.id] || a.id) + ' ' + assetTitle(project, a) + ' (' + a.kind + ')').join('；')
        : '无'));
      L.push('参考音色：' + (voices.length
        ? voices.map((a, n) => '<Audio ' + (n + 1) + '> ' + (codes[a.id] || a.id) + ' ' + assetTitle(project, a)).join('；')
        : '无'));
      if (s.dialogue) {
        L.push('台词：' + s.dialogue);
        L.push(voiceModeLine(project, s));
      }
      L.push('参考提示词：');
      L.push(str(s.videoPrompt) || '（空）');
      L.push('');
    });
  }
  const plan = timelinePlan(ep);
  if (plan.shots.length) {
    L.push('## 时间轴');
    L.push('- 总时长：' + plan.total + ' 秒｜镜头 ' + plan.counts.shots + ' 段｜有视频 '
      + plan.counts.video + ' 段｜有配音 ' + plan.counts.audio + ' 段');
    L.push('');
    L.push('| 段 | 起 | 止 | 时长 | 配音 | 视频 |');
    L.push('| --- | --- | --- | --- | --- | --- |');
    plan.shots.forEach((s) => {
      L.push('| 第' + s.no + '段 | ' + s.start + ' | ' + s.end + ' | ' + s.duration
        + ' | ' + (s.audioSeconds ? s.audioSeconds + ' 秒' : '—') + ' | ' + (s.video ? '有' : '—') + ' |');
    });
    L.push('');
    const cues = plan.shots.filter((s) => s.speech);
    if (cues.length) {
      L.push('### 字幕');
      cues.forEach((s, i) => {
        const start = s.start + 0.1;
        const end = Math.max(start + 0.6, s.end - 0.1);
        L.push((i + 1) + '. [' + srtTime(start) + ' → ' + srtTime(end) + '] ' + (s.speaker ? s.speaker + '：' : '') + s.speech);
      });
      L.push('');
    }
  }
  if (ep.clips.length) {
    L.push('## 生成片段');
    ep.clips.forEach((c) => L.push('- ' + c.title + '｜' + c.duration + ' 秒｜' + c.status
      + '｜' + (c.url || c.file || '—')));
    L.push('');
  }
  L.push('## 成片');
  L.push('- 成片：' + (ep.final.url || ep.final.file || '—'));
  if (ep.final.file) L.push('- 文件：' + ep.final.file + (ep.final.duration ? '（' + ep.final.duration + ' 秒）' : ''));
  if (ep.final.subtitleFile) L.push('- 字幕：' + ep.final.subtitleFile);
  L.push('- 交付：' + (ep.final.delivered ? '已交付' : '未交付'));
  if (ep.final.note) L.push('- 说明：' + ep.final.note);
  return L.join('\n');
}

// ============================================================
// 小说分章
// ============================================================
const CHAPTER_RE = /^\s*((?:第\s*[0-9一二三四五六七八九十百千零两]+\s*[章回节卷]|Chapter\s+\d+)[^\n]{0,60})\s*$/i;
export function splitChapters(text, fallbackTitle) {
  const raw = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return [];
  const lines = raw.split('\n');
  const groups = [];
  let cur = null;
  for (const line of lines) {
    const m = line.match(CHAPTER_RE);
    if (m) {
      if (cur) groups.push(cur);
      cur = { title: m[1].trim(), lines: [] };
    } else {
      if (!cur) cur = { title: '', lines: [] };
      cur.lines.push(line);
    }
  }
  if (cur) groups.push(cur);
  const chapters = groups
    .map((g, i) => ({ index: i + 1, title: g.title || (fallbackTitle ? fallbackTitle + ' · 第' + (i + 1) + '章' : '第' + (i + 1) + '章'), text: g.lines.join('\n').trim() }))
    .filter((c) => c.text);
  if (!chapters.length) return [{ index: 1, title: fallbackTitle || '全文', text: raw }];
  // 没有章节标题时，整篇作为一章
  if (chapters.length === 1 && !groups[0].title) chapters[0].title = fallbackTitle || '全文';
  return chapters;
}

// ============================================================
// Store
// ============================================================
export function createStore(root) {
  const settingsFile = path.join(root, 'settings.json');
  const projectsDir = path.join(root, 'projects');
  const filesDir = path.join(root, 'files');

  let ensurePromise = null;
  function ensure() {
    if (!ensurePromise) {
      ensurePromise = (async () => {
        await fs.mkdir(projectsDir, { recursive: true });
        await fs.mkdir(filesDir, { recursive: true });
        try { await fs.access(settingsFile); } catch {
          await writeJson(settingsFile, DEFAULT_SETTINGS);
          try { await fs.chmod(settingsFile, 0o600); } catch { /* 平台不支持 chmod 时忽略 */ }
        }
      })().catch((e) => { ensurePromise = null; throw e; });
    }
    return ensurePromise;
  }
  async function writeJson(file, data) {
    await fs.mkdir(path.dirname(file), { recursive: true });
    const tmp = file + '.' + process.pid + '.' + randomUUID() + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(tmp, file);
  }
  function projectFile(id) {
    if (!validId(id)) throw new Error('非法项目 id');
    return path.join(projectsDir, id + '.json');
  }
  async function readProject(id) {
    try {
      const raw = JSON.parse(await fs.readFile(projectFile(id), 'utf8'));
      const p = normalizeProject(raw);
      p.id = id;
      p.rev = num(raw.rev, 0);
      return p;
    } catch (e) {
      if (e && e.code === 'ENOENT') return null;
      throw e;
    }
  }
  async function writeProject(p) {
    await writeJson(projectFile(p.id), p);
    return p;
  }
  function decorate(project) {
    const out = JSON.parse(JSON.stringify(project));
    // version：片段/成片是固定文件名（cl-xxx-clip.mp4 / final-ep.mp4），重渲染后 URL 不变，
    // 浏览器会拿旧的视频。带上渲染时间戳让 URL 跟着变；资产与分镜段的媒体文件名本身唯一，不需要。
    const fileHref = (file, version) => (file
      ? '/short-drama-pipeline/api/file?projectId=' + encodeURIComponent(project.id) + '&file=' + encodeURIComponent(file)
        + (version ? '&v=' + encodeURIComponent(String(version)) : '')
      : '');
    out.assets = out.assets.map((a) => Object.assign({}, a, {
      imageUrl: fileHref(a.imageFile),
      audioUrl: fileHref(a.audioFile),
    }));
    out.episodes = out.episodes.map((ep) => {
      const chapter = project.novel && project.novel.chapters.find((c) => c.index === ep.chapterIndex);
      return Object.assign({}, ep, {
        chapterTitle: chapter ? chapter.title : '',
        shots: arr(ep.shots).map((s) => Object.assign({}, s, {
          videoUrl: fileHref(s.videoFile),
          audioUrl: fileHref(s.audioFile),
        })),
        clips: arr(ep.clips).map((c) => Object.assign({}, c, { fileUrl: fileHref(c.file, c.renderedAt) })),
        final: Object.assign({}, ep.final, {
          fileUrl: fileHref(ep.final && ep.final.file, ep.final && ep.final.renderedAt),
          subtitleUrl: fileHref(ep.final && ep.final.subtitleFile, ep.final && ep.final.renderedAt),
        }),
      });
    });
    return out;
  }
  async function listProjects() {
    await ensure();
    const names = await fs.readdir(projectsDir).catch(() => []);
    const out = [];
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      try {
        const p = await readProject(name.slice(0, -5));
        if (!p) continue;
        out.push({
          id: p.id, name: p.name, updatedAt: p.updatedAt, rev: p.rev,
          episodeCount: p.episodes.length,
          assetCount: p.assets.filter((a) => a.kind !== 'variant' && a.kind !== 'angle').length,
          novelTitle: p.novel ? p.novel.title : '', chapterCount: p.novel ? p.novel.chapters.length : 0,
        });
      } catch { /* 跳过损坏文件 */ }
    }
    out.sort((a, b) => b.updatedAt - a.updatedAt);
    return out;
  }
  async function createProject(name) {
    await ensure();
    const p = emptyProject(name);
    p.updatedAt = now();
    p.rev = 1;
    await writeProject(p);
    return decorate(p);
  }
  async function saveProject(id, incoming, baseRev) {
    await ensure();
    const existing = await readProject(id);
    if (existing && baseRev != null && Number(baseRev) !== existing.rev) {
      return { conflict: true, rev: existing.rev, project: decorate(existing) };
    }
    const p = normalizeProject(Object.assign({}, incoming, { id }));
    p.id = id;
    p.createdAt = existing ? existing.createdAt : num(incoming.createdAt, now());
    p.updatedAt = now();
    p.rev = (existing ? existing.rev : 0) + 1;
    await writeProject(p);
    return { rev: p.rev, project: decorate(p) };
  }
  async function mutateProject(id, fn) {
    await ensure();
    const p = await readProject(id);
    if (!p) throw new Error('项目不存在: ' + id);
    const r = fn(p);
    if (r && typeof r.then === 'function') await r;
    const norm = normalizeProject(p);
    norm.id = p.id;
    norm.createdAt = p.createdAt;
    norm.updatedAt = now();
    norm.rev = p.rev + 1;
    await writeProject(norm);
    return decorate(norm);
  }
  async function deleteProject(id) {
    await ensure();
    await fs.rm(projectFile(id), { force: true });
    await fs.rm(path.join(filesDir, id), { recursive: true, force: true });
    return { ok: true };
  }
  async function getSettings() {
    await ensure();
    let raw = {};
    try { raw = JSON.parse(await fs.readFile(settingsFile, 'utf8')) || {}; } catch { raw = {}; }
    const merged = {};
    Object.keys(DEFAULT_SETTINGS).forEach((k) => {
      merged[k] = Object.assign({}, DEFAULT_SETTINGS[k], (raw && raw[k] && typeof raw[k] === 'object') ? raw[k] : {});
    });
    merged.prompts.shots = segmentTemplate(merged.prompts.shots);
    for (const key of ['bible', 'assetVoice']) {
      if (typeof merged.prompts[key] === 'string') merged.prompts[key] = merged.prompts[key]
        .replaceAll('约 6–10 秒', '约 4–6 秒')
        .replace('语速基准：<3.2–5.0 之间的一个数>', '语速基准：<默认4.4–5.0，自然流畅，停顿简短，特殊角色按设定填写>');
    }
    return merged;
  }
  function publicSettings(s) {
    const out = {};
    Object.keys(SETTINGS_SPEC).forEach((k) => {
      const spec = SETTINGS_SPEC[k];
      const sec = s[k] || {};
      const pub = {};
      spec.text.forEach((f) => { pub[f] = str(sec[f]); });
      spec.num.forEach((f) => { pub[f] = num(sec[f], DEFAULT_SETTINGS[k][f]); });
      spec.bool.forEach((f) => { pub[f] = !!sec[f]; });
      // 画风预设是数组，不能按 text/num/bool 走：清洗后原样给前端。
      if (k === 'styles') pub.presets = normalizeStylePresets(sec.presets);
      pub.keySet = !!str(sec.apiKey);
      out[k] = pub;
    });
    return out;
  }
  async function saveSettings(patch) {
    const cur = await getSettings();
    const next = JSON.parse(JSON.stringify(cur));
    Object.keys(SETTINGS_SPEC).forEach((k) => {
      const incoming = patch && patch[k];
      if (!incoming || typeof incoming !== 'object') return;
      const spec = SETTINGS_SPEC[k];
      spec.text.forEach((f) => {
        if (typeof incoming[f] !== 'string') return;
        let v = incoming[f].trim();
        if (k === 'video' && f === 'protocol' && !['auto', 'task', 'sora', 'h3'].includes(v)) v = 'auto';
        next[k][f] = v;
      });
      spec.num.forEach((f) => {
        if (incoming[f] == null || incoming[f] === '') return;
        let v = num(incoming[f], num(next[k][f], 0));
        if (k === 'video' && f === 'pollSec') v = clamp(v, 1, 60);
        if (k === 'video' && f === 'timeoutSec') v = clamp(v, 30, 3600);
        if (k === 'video' && f === 'seed') v = clamp(Math.floor(v), 0, 2147483647);
        if (k === 'render' && f === 'height') v = clamp(v, 240, 2160);
        if (k === 'render' && f === 'fps') v = clamp(v, 12, 60);
        if (k === 'render' && f === 'loudness') v = clamp(v, -40, -5);
        next[k][f] = v;
      });
      spec.bool.forEach((f) => {
        if (typeof incoming[f] === 'boolean') next[k][f] = incoming[f];
      });
      // 画风预设：整组替换（顺序就是下拉里的顺序）；空数组 = 用回内置那一组。
      if (k === 'styles' && Array.isArray(incoming.presets)) {
        next.styles.presets = normalizeStylePresets(incoming.presets);
      }
      if (typeof incoming.apiKey === 'string' && incoming.apiKey.trim()) next[k].apiKey = incoming.apiKey.trim();
      if (incoming.clearKey === true) next[k].apiKey = '';
    });
    await writeJson(settingsFile, next);
    try { await fs.chmod(settingsFile, 0o600); } catch { /* 忽略 */ }
    return publicSettings(next);
  }
  async function putRefFile(projectId, assetId, buffer, mime) {
    await ensure();
    const ext = extFromMime(mime, 'image');
    const base = String(assetId).replace(/[^A-Za-z0-9_-]/g, '') || 'asset';
    const filename = base + '-ref-' + randomUUID().replace(/-/g, '').slice(0, 8) + '.' + ext;
    const dir = path.join(filesDir, projectId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, filename), buffer);
    return { file: filename, mime };
  }
  async function putFile(projectId, assetId, kind, buffer, mime) {
    await ensure();
    const ext = extFromMime(mime, kind);
    const base = String(assetId).replace(/[^A-Za-z0-9_-]/g, '') || 'asset';
    // 每次写入换一个文件名：同一张卡重新生成 / 重新上传后 URL 必然变，
    // 浏览器不会继续显示旧位图或旧音频（同名文件会让界面看起来“没重新生成”）。
    // 旧文件由调用方写回项目后 deleteFile（各生成链路都已如此），pruneFiles 兜底清理孤儿。
    const filename = base + '-' + kind + '-' + randomUUID().replace(/-/g, '').slice(0, 8) + '.' + ext;
    const dir = path.join(filesDir, projectId);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, filename), buffer);
    return { file: filename, mime };
  }
  async function filesDirFor(projectId) {
    if (!validId(projectId)) throw new Error('非法项目 id');
    const dir = path.join(filesDir, projectId);
    await fs.mkdir(dir, { recursive: true });
    return dir;
  }
  async function filePath(projectId, file) {
    if (!validId(projectId)) throw new Error('非法项目 id');
    const name = path.basename(str(file));
    if (!name || name !== str(file)) throw new Error('非法文件名');
    return path.join(filesDir, projectId, name);
  }
  async function putNamedFile(projectId, name, buffer) {
    const abs = await filePath(projectId, name);
    await fs.mkdir(path.dirname(abs), { recursive: true });
    await fs.writeFile(abs, buffer);
    return { file: path.basename(abs) };
  }
  async function readFile(projectId, file) {
    if (!validId(projectId)) throw new Error('非法项目 id');
    const name = path.basename(str(file));
    if (!name || name !== str(file)) throw new Error('非法文件名');
    const abs = path.join(filesDir, projectId, name);
    const data = await fs.readFile(abs);
    return { data, mime: mimeFromExt(path.extname(name)) };
  }
  async function deleteFile(projectId, file) {
    if (!validId(projectId) || !file) return;
    const name = path.basename(str(file));
    if (name !== str(file)) return;
    await fs.rm(path.join(filesDir, projectId, name), { force: true });
  }
  async function importNovel(id, opts) {
    const text = str(opts && opts.text);
    const title = str(opts && opts.title) || '未命名小说';
    const createEpisodes = opts && opts.createEpisodes !== false;
    // 导入时顺手定画风 / 画幅（0.33）：选了才写，没选就不动项目里已有的值。
    // 画风就是设定集的视觉总锚（bible.styleAnchor），不再另存一份。
    const style = str(opts && opts.style).trim();
    const aspect = SHOT_RATIOS.indexOf(str(opts && opts.aspect)) >= 0 ? str(opts.aspect) : '';
    const chapters = splitChapters(text, title);
    if (!chapters.length) throw new Error('小说正文为空');
    let created = 0;
    const project = await mutateProject(id, (p) => {
      p.novel = { title, importedAt: now(), chapters };
      if (style) p.bible.styleAnchor = style;
      if (aspect) p.brief.aspect = aspect;
      if (!createEpisodes) return;
      // 第一集若还是空白占位，直接复用为第 1 章，避免多出一个空集
      let placeholder = p.episodes.find((e) => e.chapterIndex == null && !e.script.scenes.length && !e.shots.length && !e.clips.length);
      chapters.forEach((ch) => {
        const existing = p.episodes.find((e) => e.chapterIndex === ch.index);
        if (existing) {
          if (!existing.script.scenes.length) {
            existing.script.scenes = [{ id: uid('sc'), heading: ch.title, body: ch.text, no: 1 }];
          }
          return;
        }
        let ep;
        if (placeholder) {
          ep = placeholder;
          placeholder = null;
          ep.chapterIndex = ch.index;
          ep.title = ch.title;
          ep.script.scenes = [{ id: uid('sc'), heading: ch.title, body: ch.text, no: 1 }];
        } else {
          ep = emptyEpisode(ch.title, p.episodes.length + 1);
          ep.chapterIndex = ch.index;
          ep.title = ch.title;
          ep.script.scenes = [{ id: uid('sc'), heading: ch.title, body: ch.text, no: 1 }];
          p.episodes.push(ep);
          created += 1;
        }
      });
    });
    return { project, chapters: chapters.map((c) => ({ index: c.index, title: c.title, chars: c.text.length })), created };
  }
  /**
   * 清理 files/<projectId>/ 里不再被项目引用的文件。
   * 只删 mtime 早于 minAgeMs 的文件，避免把正在生成、尚未回填的产物删掉。
   */
  async function pruneFiles(projectId, opts) {
    const p = await readProject(projectId);
    if (!p) return { removed: 0, kept: 0 };
    const keep = new Set();
    p.assets.forEach((a) => {
      if (a.imageFile) keep.add(a.imageFile);
      if (a.audioFile) keep.add(a.audioFile);
      arr(a.refFiles).forEach((f) => { if (f && f.file) keep.add(f.file); });
    });
    p.episodes.forEach((ep) => {
      ep.shots.forEach((s) => {
        if (s.videoFile) keep.add(s.videoFile);
        if (s.audioFile) keep.add(s.audioFile);
      });
      ep.clips.forEach((c) => { if (c.file) keep.add(c.file); });
      if (ep.final.file) keep.add(ep.final.file);
      if (ep.final.subtitleFile) keep.add(ep.final.subtitleFile);
    });
    const dir = path.join(filesDir, projectId);
    const names = await fs.readdir(dir).catch(() => []);
    const minAge = num(opts && opts.minAgeMs, 10 * 60 * 1000);
    const cutoff = Date.now() - Math.max(0, minAge);
    let removed = 0;
    for (const name of names) {
      if (keep.has(name)) continue;
      const abs = path.join(dir, name);
      try {
        const st = await fs.stat(abs);
        if (!st.isFile() || st.mtimeMs > cutoff) continue;
        await fs.rm(abs, { force: true });
        removed += 1;
      } catch { /* 单个文件失败不影响其他 */ }
    }
    return { removed, kept: keep.size };
  }
  async function copyFileBetween(fromProjectId, toProjectId, assetId, file, kind, mime) {
    if (!file) return null;
    const src = await readFile(fromProjectId, file);
    return putFile(toProjectId, assetId, kind, src.data, mime || src.mime);
  }
  return {
    root, ensure, listProjects, readProject, writeProject: (p) => writeProject(normalizeProject(p)),
    createProject, saveProject, mutateProject, deleteProject, decorate,
    getSettings, publicSettings, saveSettings,
    putFile, putRefFile, readFile, deleteFile, importNovel, copyFileBetween, projectFile,
    filesDirFor, filePath, putNamedFile, pruneFiles,
  };
}

export function extFromMime(mime, kind) {
  const m = String(mime || '').toLowerCase();
  if (kind === 'video') {
    if (m.includes('webm')) return 'webm';
    if (m.includes('quicktime') || m.includes('mov')) return 'mov';
    return 'mp4';
  }
  if (m.includes('png')) return 'png';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('wav')) return 'wav';
  if (m.includes('ogg') || m.includes('opus')) return 'ogg';
  if (m.includes('m4a') || m.includes('mp4')) return 'm4a';
  return kind === 'audio' ? 'mp3' : 'png';
}
export function mimeFromExt(ext) {
  const e = String(ext || '').toLowerCase();
  return ({
    '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif',
    '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.mp4': 'video/mp4',
  })[e] || 'application/octet-stream';
}
