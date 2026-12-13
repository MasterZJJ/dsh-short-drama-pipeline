/**
 * Host half of the short-drama pipeline.
 *
 * Owns the project files, the OpenAI-compatible media calls, the browser RPC
 * routes and the conversation-side tools. The browser half is a view over this
 * store; the agent and the UI therefore read and write the same project.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  createStore, normalizeProject, layoutPrompt, emptyEpisode, findEpisode, assetCodeMap, assetTitle,
  assetMissing, syncAssets, checkStage, buildExportText, episodeStats, splitChapters, voiceModeLine,
  BIBLE_LISTS, STAGE_IDS, SHOT_RATIOS, SHOT_RESOLUTIONS, SHOT_RESOLUTION_DEFAULT,
  MAX_SHOT_REFS, MAX_SHOT_VOICES, VOICE_GENDER_LABEL, normalizeVoiceGender, inferVoiceGender,
  now, uid, str, arr, num, round1,
  shotSpeechText, cleanVoiceText, estimateSpeechSeconds, timelinePlan, buildSrt, renderFrame,
} from './store.js';
import { generateImage, generateVideo, synthesizeSpeech, fillPrompt, imageSizeForAspect } from './api.js';
import {
  PROMPT_KEYS, PROMPT_VARS, BUILTIN_PROMPTS, buildAssetPrompt,
  customPrompt, promptFor, renderTemplate, anchorSceneCamera,
  BUILTIN_STYLES, stylePresetsOf, styleById,
} from './prompts.js';
import { renderMovie, probeMedia, checkTools } from './render.js';
import { isNarrated, H3_SKILL_NAME, loadH3Skill, generateH3, extractJson, rewriteIssue, rewriteGuide } from './h3.js';
import {
  runAutoFill, normalizeStages, AUTOFILL_STAGES, AUTOFILL_STAGE_LABEL, ensureSceneAngleCards,
  generateSceneShots,
} from './autofill.js';
import {
  screenplayText, screenplayChars, splitScreenplay,
} from './screenplay.js';

export const inject = ['webServer', 'tools'];

const API_BASE = '/short-drama-pipeline/api';
const VERSION = '0.42.0';
const MAX_REF_IMAGES = MAX_SHOT_REFS;

function resolveCwd(ctx) {
  try {
    const wd = typeof ctx.get === 'function' ? ctx.get('workingDirectory') : null;
    if (wd && wd.defaultDirectory) return String(wd.defaultDirectory);
  } catch { /* 旧宿主没有 workingDirectory */ }
  return process.cwd();
}
function resolveRoot(ctx) {
  return path.join(resolveCwd(ctx), '.short-drama-pipeline');
}
async function readBody(req, limit) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > limit) throw new Error('请求体过大（上限 ' + Math.round(limit / 1024 / 1024) + 'MB）');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function sendJson(res, code, obj) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(obj));
}
function currentEpisode(project, episodeId) {
  if (episodeId) {
    const ep = findEpisode(project, episodeId);
    if (!ep) throw new Error('集不存在: ' + episodeId);
    return ep;
  }
  return project.episodes[0];
}
function entityOf(project, kind, refId) {
  const list = BIBLE_LISTS[kind] ? project.bible[BIBLE_LISTS[kind]] : [];
  return arr(list).find((x) => x.id === refId) || null;
}
function truncate(s, n) {
  const t = String(s || '');
  return t.length > n ? t.slice(0, n) + '…' : t;
}
function findShot(ep, shotId) { return arr(ep.shots).find((s) => s.id === shotId) || null; }

/**
 * 这一段实际会送给视频模型的参考图（顺序即 <Picture N> 的序号）：
 * 只认 shot.refIds 的顺序（旧项目由 storyboardIds + assetIds 迁移）；跳过没有图片的、去重、最多 9 张。
 * 不再自动补场景图：参考图由用户在资产库里明确勾选，避免悄悄改变 <Picture N> 编号。
 */
function orderedRefAssets(project, ep, shot) {
  const out = [];
  const seen = new Set();
  const ids = arr(shot.refIds).length
    ? arr(shot.refIds)
    : arr(shot.storyboardIds).concat(arr(shot.assetIds));
  for (const id of ids) {
    if (out.length >= MAX_REF_IMAGES) break;
    if (seen.has(id)) continue;
    seen.add(id);
    const a = project.assets.find((x) => x.id === id);
    if (!a || !a.imageFile) continue;
    out.push(a);
  }
  return out;
}

/** 本段所在场的标题与设定集描述，以及对应的场景资产（按名字匹配）。 */
function sceneContext(project, ep, shot) {
  const scene = arr(ep && ep.script && ep.script.scenes).find((s) => s.id === shot.sceneId);
  if (!scene) return null;
  const name = String(scene.heading || '').split('·').pop().trim();
  const bibleScene = arr(project.bible.scenes).find((b) => b.name && (scene.heading || '').includes(b.name)) || null;
  const asset = bibleScene
    ? project.assets.find((a) => a.kind === 'scene' && a.refId === bibleScene.id && a.imageFile)
    : project.assets.find((a) => a.kind === 'scene' && a.name && name.includes(a.name) && a.imageFile);
  return { heading: scene.heading || '', desc: bibleScene ? bibleScene.desc : '', asset: asset || null };
}

function refLegend(project, refs) {
  const codes = assetCodeMap(project.assets);
  return refs.map((a, i) => (i + 1) + ' = ' + (codes[a.id] || a.id) + ' ' + assetTitle(project, a) + ' (' + a.kind + ')').join('; ');
}

async function referenceDataUrls(store, project, ep, shot) {
  const out = [];
  for (const a of orderedRefAssets(project, ep, shot)) {
    try {
      const f = await store.readFile(project.id, a.imageFile);
      out.push('data:' + (a.imageMime || f.mime || 'image/png') + ';base64,' + f.data.toString('base64'));
    } catch { /* 附件缺失不阻断生成 */ }
  }
  return out;
}

/** 音色参考：声音资产卡的试听音频，按 voiceIds 顺序最多 3 条（<Audio 1..3>）。 */
async function voiceReferenceDataUrls(store, project, shot) {
  const ids = arr(shot.voiceIds).length ? arr(shot.voiceIds) : (str(shot.voiceId) ? [str(shot.voiceId)] : []);
  const out = [];
  for (const id of ids.slice(0, MAX_SHOT_VOICES)) {
    const a = project.assets.find((x) => x.kind === 'voice' && x.id === id && x.audioFile);
    if (!a) continue;
    try {
      const f = await store.readFile(project.id, a.audioFile);
      out.push('data:' + (a.audioMime || f.mime || 'audio/mpeg') + ';base64,' + f.data.toString('base64'));
    } catch { /* 附件缺失不阻断生成 */ }
  }
  return out;
}

/**
 * 拼出这一段的视频提示词；shot.videoPrompt 是唯一来源，原样发出。
 *
 * 导入时整段原文（<d> 台词 / <Audio N> / 声场 / 音乐）一字不改，
 * 生成时也只做「加图例、制作说明、音频口径」这些外层拼装，绝不重写正文。
 * <Picture N> 直接对应 shot.refIds 的第 N 张（导入时按原编号补齐到 1..max）。
 *
 * 关键：提示词里的中文（场标题、Beat、机位、景别）是**制作说明**，不是台词。
 * H3 这类带音频的视频模型会把提示词里的中文念出来，所以：
 *   - 视觉与表演写在最前；
 *   - 制作说明单独成块并明确“不朗读、不上屏”；
 *   - 覆盖词里没有 <d> 时，音频只允许环境声与拟音，对白由 TTS 后期加，避免双重人声；
 *   - 覆盖词里有 <d> 时反过来：只许这一句出声，并可挂声音资产卡当音色参考。
 */
function shotVideoPrompt(project, ep, shot) {
  const scene = sceneContext(project, ep, shot);
  const refs = orderedRefAssets(project, ep, shot);
  const promptText = layoutPrompt(str(shot.videoPrompt).trim(), shot.spaceRefId ? refs.findIndex(a => a.id === shot.spaceRefId) + 1 : 0);
  // 提示词里写了 <d>…</d> = 这一段让视频模型自己出声（B 方案）。
  const voiced = /<d>[\s\S]*?<\/d>/i.test(promptText);
  // 挂了声音资产卡（且卡里有试听音频）= 有音色参考可送，模型按它定声线。
  const voiceIds = arr(shot.voiceIds).length ? arr(shot.voiceIds) : (str(shot.voiceId) ? [str(shot.voiceId)] : []);
  const voiceAssets = (voiced ? voiceIds : [])
    .map((id) => project.assets.find((a) => a.kind === 'voice' && a.id === id && a.audioFile))
    .filter(Boolean)
    .slice(0, MAX_SHOT_VOICES);
  const aspect = str(shot.aspect) || project.brief.aspect || '9:16';
  const visual = [];
  visual.push(promptText);
  visual.push('One video segment, ' + round1(shot.duration) + ' seconds total. Follow all scripted shots and cuts in order within this duration.');
  if (refs.length) {
    visual.push('Reference images, in the order provided: ' + refLegend(project, refs) + '.');
    visual.push('In the text above, "Picture N" and "<Picture N>" both refer to reference image N in this list, and a <Subject N> defined by Picture M must be the content of reference image M: keep those faces, wardrobes and locations, and do not swap their roles. Only the reference images the text actually cites are used; do not substitute one for another.');
  }
  if (voiceAssets.length) {
    visual.push('Voice references: ' + voiceAssets.map((a, i) => '<Audio ' + (i + 1) + '>').join(', ')
      + ' are attached voice samples; use them only as timbre references for the speaker(s) in this shot.'
      + ' Speak only the tagged lines quoted above, keeping the timbre of the voice reference: same register, same breathiness, same voice colour.'
      + ' The emotion, urgency, breath and ending of that line come from the delivery written in the shot text above; deliver it with that feeling instead of a flat reading.'
      + ' Do not reuse any word from the samples.'
      + (voiceAssets[0].gender ? ' The speaker is ' + voiceAssets[0].gender + '.' : ''));
  }
  const boardRefs = refs.filter((a) => a && a.kind === 'storyboard');
  if (boardRefs.length) {
    visual.push('Follow the storyboard reference image for composition, framing and blocking; keep its camera height and angle.');
  }
  if (project.bible.styleAnchor) visual.push('Overall visual anchor: ' + project.bible.styleAnchor);
  visual.push('Keep the faces, wardrobe and location of the reference images unchanged.');
  visual.push('No subtitles, captions, watermarks, emoji, production labels or crew notes on screen; only handwritten text explicitly described above may appear on a prop.');

  // 覆盖词里写了 <d>…</d> = 这一段让视频模型自己出声（B 方案）。
  // 此时不能继续发“不开口”的音频禁令，否则两条指令互相抵消；同时撤掉最容易
  // 被顺口念出来的中文 Beat，只留场与机位。
  const notes = ['PRODUCTION NOTES — instructions for the crew only. Never spoken aloud, never written on screen, never shown as captions:'
    + (voiced ? ' all Chinese text in this prompt is crew notation unless it is inside <d>…</d>; the only spoken words in this shot are those <d>…</d> lines.' : '')];
  if (scene && scene.heading) notes.push('- Scene: ' + scene.heading + (scene.desc ? ' — ' + scene.desc : ''));
  // 分镜段只有一条提示词正文：景别/机位/Beat 不再作为隐藏字段塞进制作说明。
  const ambience = '';
  const narrated = voiced && isNarrated(promptText);
  const audio = narrated
    ? 'AUDIO: Speak every tagged line exactly once in the written order. Narration is off-screen Mandarin voice-over. Never show the narrator or lip-sync the narration to a visible character. Keep any separately scripted on-screen dialogue with its own speaker. Use only the tagged words. No extra speech, music or subtitles.'
    : voiced
    ? 'AUDIO: exactly one spoken line in this shot — the <d>[Chinese]…</d> line quoted above, in Mandarin, by the on-screen subject, in the voice described above'
      + (voiceAssets.length ? ', matched to the timbre of the voice reference(s)' : '') + '. '
      + 'It is spoken with the volume, breath, pace and emotional landing written in the shot text, not in a flat neutral reading. '
      + 'Everything else is diegetic ambience and foley' + ambience + '. '
      + 'No second voice, no voice-over, no narration, no reading of any Chinese text on screen or in the notes, no music, no subtitles.'
    : 'AUDIO: diegetic ambience and foley only' + ambience + '. No speech, no voice-over, no narration, no reading of any text aloud. Do not voice the production notes above. Dialogue is recorded separately and added in post.';
  return [...visual, '', ...notes, '', audio].join('\n').slice(0, 12000);
}

async function setShotVideoState(store, projectId, episodeId, shotId, patch) {
  return store.mutateProject(projectId, (p) => {
    const ep = findEpisode(p, episodeId);
    const s = ep && ep.shots.find((x) => x.id === shotId);
    if (s) Object.assign(s, patch);
  });
}

async function runShotVideo(store, { projectId, episodeId, shotId, job }) {
  const settings = await store.getSettings();
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const ep = currentEpisode(project, episodeId);
  const shot = findShot(ep, shotId);
  if (!shot) throw new Error('分镜段不存在: ' + shotId);
  const no = ep.shots.indexOf(shot) + 1;
  if (shot.duration > 11) throw new Error('第' + no + '段超过11秒，请缩短或拆段后再生成');
  if (!str(shot.videoPrompt).trim()) {
    throw new Error('第' + no + '段没有参考提示词，先补提示词');
  }
  // <Picture N> 按 shot.refIds 顺序编号；中间有一张还没图就静默跳过会让编号整体前移。
  const missingRefs = arr(shot.refIds)
    .map((id) => project.assets.find((a) => a.id === id))
    .filter((a) => a && !a.imageFile);
  if (missingRefs.length) {
    throw new Error('第' + no + '段参考图还没图：' + missingRefs.map((a) => a.name).join('、')
      + '；先到资产库生成/上传，再生成视频（否则 <Picture N> 会错位）');
  }
  // 提示词里的 <Picture N> 最大编号必须落在已挂的参考图里，否则模型会去认一张不存在的图。
  const promptPics = [...str(shot.videoPrompt).matchAll(/<Picture\s+(\d+)>/gi)]
    .map((m) => Number(m[1]))
    .filter((n) => n > 0);
  const maxPic = promptPics.length ? Math.max(...promptPics) : 0;
  if (maxPic > arr(shot.refIds).length) {
    throw new Error('第' + no + '段提示词引用了 Picture ' + maxPic + '，但只挂了 '
      + arr(shot.refIds).length + ' 张参考图：这段是旧版压缩数据（编号被改过），'
      + '请对该目录重新「扫描目录 → 导入」一次（同标题段原地刷新），或手动按编号补齐参考图');
  }
  await setShotVideoState(store, projectId, ep.id, shotId, { videoStatus: 'running', videoError: '' });
  job.message = '第' + no + '段：准备参考图';
  const refs = await referenceDataUrls(store, project, ep, shot);
  if (shot.spaceRefId && refs.length !== arr(shot.refIds).length)
    throw new Error('参考图读取不完整，请检查场景辅助图和其他参考图后重试');
  const prompt = shotVideoPrompt(project, ep, shot);
  const voiceRefs = /<d>[\s\S]*?<\/d>/i.test(str(shot.videoPrompt))
    ? await voiceReferenceDataUrls(store, project, shot)
    : [];
  if (voiceRefs.length) job.message = '第' + no + '段：准备参考图 + 音色参考';
  const result = await generateVideo(settings, {
    prompt,
    duration: num(shot.duration, 8),
    aspect: str(shot.aspect) || project.brief.aspect || '9:16',
    resolution: num(shot.resolution, SHOT_RESOLUTION_DEFAULT),
    referenceImages: refs,
    referenceAudios: voiceRefs,
    onProgress: (p, message) => {
      job.progress = Math.max(0, Math.min(0.98, num(p, 0)));
      job.message = '第' + no + '段：' + (message || '生成中');
    },
  });
  const put = await store.putFile(projectId, shotId, 'video', result.buffer, result.mime);
  const probed = await probeMedia(await store.filePath(projectId, put.file), settings.render.ffprobe);
  const old = shot.videoFile;
  const duration = round1(probed.duration > 0 ? probed.duration : num(shot.duration, 0));
  let updated = await setShotVideoState(store, projectId, ep.id, shotId, {
    videoFile: put.file,
    videoMime: put.mime,
    videoStatus: 'done',
    videoError: '',
    videoDuration: duration,
    videoAt: now(),
  });
  // 生成的视频同时进资产库「成片」：同一段原地更新，重新生成不会堆一堆重复卡。
  updated = await syncFinalAsset(store, projectId, updated, ep, shotId, put.file, put.mime, duration);
  if (old && old !== put.file) await store.deleteFile(projectId, old);
  return { project: updated, shot: (findEpisode(updated, ep.id).shots.find((s) => s.id === shotId)) };
}

/** 把一段的分镜视频写进资产库「成片」（kind='final'），按 episodeId+shotId 原地更新。 */
async function syncFinalAsset(store, projectId, project, ep, shotId, file, mime, duration) {
  if (!arr(project.assets).length) project.assets = arr(project.assets);
  return store.mutateProject(projectId, (p) => {
    const shot = findShot(findEpisode(p, ep.id), shotId);
    if (!shot) return;
    const no = findEpisode(p, ep.id).shots.indexOf(shot) + 1;
    const name = '第' + no + '段' + (str(shot.title) ? ' · ' + str(shot.title) : '') + ' · 成片';
    let asset = arr(p.assets).find((a) => a.kind === 'final' && a.shotId === shotId && a.episodeId === ep.id);
    if (asset) {
      asset.videoFile = file;
      asset.videoMime = mime;
      asset.videoAt = now();
      asset.videoDuration = duration;
      asset.name = str(asset.name).trim() || name;
      asset.status = 'done';
      asset.updatedAt = now();
      return;
    }
    asset = {
      id: uid('as'), kind: 'final', name,
      aspect: str(shot.aspect) || str(p.brief && p.brief.aspect) || '9:16',
      refId: '', prompt: '', negative: '', status: 'done', origin: 'generated',
      imageFile: '', imageMime: '', imageAt: 0,
      audioFile: '', audioMime: '', audioAt: 0,
      videoFile: file, videoMime: mime, videoAt: now(), videoDuration: duration,
      voice: '', ttsText: '', gender: '',
      refIds: [], refFiles: [], source: null,
      shotId, episodeId: ep.id,
      createdAt: now(), updatedAt: now(),
    };
    p.assets.push(asset);
  });
}

async function runVideoBatch(store, { projectId, episodeId, shotIds, force, job }) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const ep = currentEpisode(project, episodeId);
  const wanted = arr(shotIds).map(str).filter(Boolean);
  const list = wanted.length ? ep.shots.filter((s) => wanted.includes(s.id)) : ep.shots;
  if (!list.length) throw new Error('这一集没有分镜段');
  const done = [];
  const skipped = [];
  const failed = [];
  for (let i = 0; i < list.length; i += 1) {
    const shot = list[i];
    const no = ep.shots.indexOf(shot) + 1;
    job.message = '第 ' + (i + 1) + '/' + list.length + ' 段（全片第' + no + '段）';
    if (shot.videoFile && !force) { skipped.push(no); continue; }
    try {
      await runShotVideo(store, { projectId, episodeId: ep.id, shotId: shot.id, job });
      done.push(no);
    } catch (e) {
      const message = String((e && e.message) || e);
      failed.push({ no, message });
      await setShotVideoState(store, projectId, ep.id, shot.id, { videoStatus: 'failed', videoError: message });
    }
  }
  const fresh = await store.readProject(projectId);
  const out = {
    project: store.decorate(fresh),
    done, skipped, failed,
    shots: fresh.episodes.find((e) => e.id === ep.id).shots.length,
  };
  if (!done.length && failed.length) throw new Error('全部失败：' + failed.map((f) => '第' + f.no + '段 ' + f.message).join('；'));
  return out;
}

/**
 * 音色卡 → TTS 风格（0.35.1）：音色卡是一张制作 spec，不能整段塞给 TTS。
 * 这里只挑 TTS 听得懂的部分（性别 / 年龄 / 声部 / 音色关键词 / 口音 / 语速 / 禁用特征），
 * 拼成 100–300 字的风格描述；音色ID、参考音频、F0 数值、seed、版本、台本都丢掉。
 */
function voiceSpecLines(prompt) {
  const map = {};
  str(prompt).split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([^:：]{1,14})\s*[:：]\s*(.+)$/);
    if (!m) return;
    const key = m[1].replace(/\s+/g, '');
    const val = m[2].trim();
    if (key && val && !map[key]) map[key] = val;
  });
  return map;
}

/** BreezeTTS 2 在「短风格」下的自然语速（字/秒，实测）：用来把音色卡的 4.2 字/秒换算成 speed。 */
const VOICE_TTS_BASE_CPS = 6.5;

function voiceRateOf(text) {
  const m = str(text).match(/([\d.]+)\s*字\s*\/\s*秒/);
  if (!m) return 0;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function voiceRateWord(text) {
  const n = voiceRateOf(text);
  if (!n) return '';
  if (n < 3.2) return '语速很慢';
  if (n < 3.9) return '语速偏慢';
  if (n < 4.8) return '语速适中偏慢';
  return '语速偏快';
}

/** 把音色卡 prompt 压成 TTS 可用的短风格；优先读模板里显式写的「音色风格：」行。 */
export function voiceStyleOf(asset) {
  const prompt = str(asset && asset.prompt).trim();
  if (!prompt) return '';
  const explicit = prompt.match(/^\s*(?:音色风格|TTS\s*风格|风格描述|音色提示词|voice\s*style)\s*[:：]\s*(.+)$/im);
  if (explicit && explicit[1].trim()) return explicit[1].trim().slice(0, 300);
  const f = voiceSpecLines(prompt);
  const sexAge = str(f['性别/年龄'] || f['性别'] || '');
  const gender = normalizeVoiceGender(sexAge) || normalizeVoiceGender(asset && asset.gender);
  const ageMatch = sexAge.match(/\/\s*([^/，。]+)/);
  const age = str(f['年龄'] || (ageMatch ? ageMatch[1] : '')).trim().replace(/^年龄\s*/, '');
  // 0.37.1：音色卡可以直接写「声部：男中低音」；旧卡的「音区：… → 声部」也继续认。
  const tone = str(f['声部'] || '');
  const legacyTone = str(f['音区'] || '');
  const legacyPart = legacyTone.split('→').pop().trim();
  const rawPart = tone || (legacyTone.includes('→') ? legacyPart : '');
  const usablePart = rawPart && !/待|未测|未录|待定|Hz|F0|\d/i.test(rawPart)
    ? rawPart.replace(/[（(][男女]声[）)]/g, '').trim()
    : '';
  const keywordList = str(f['音色关键词'] || '')
    .replace(/[；;]/g, '、')
    .split('、').map((x) => x.trim()).filter((x) => x && !/^语速|口音/.test(x));
  const accent = str(f['口音'] || '')
    .replace(/^(?:汉语|中文)\s*[/／]?\s*/, '')
    .replace(/^标准普通话\s*[/／]\s*/, '普通话，')
    .trim();
  const rate = voiceRateWord(f['语速基准'] || f['语速']);
  const breath = str(f['气口与尾音'] || f['气口'] || '').trim().replace(/[。；;]+$/, '');
  const negatives = str(f['禁用特征'] || '')
    .replace(/[；;]/g, '、')
    .split('、').map((x) => x.trim().replace(/^(?:不许|不要|不用|禁止)/, ''))
    .filter(Boolean);
  const parts = [];
  if (gender) parts.push(VOICE_GENDER_LABEL[gender] + '声');
  if (age) parts.push(age);
  if (usablePart) parts.push(usablePart);
  const keywords = keywordList
    .filter((x) => x !== usablePart && !(usablePart && x.includes(usablePart)))
    .filter((x) => !(breath && breath.replace(/\s+/g, '').includes(x.replace(/\s+/g, ''))))
    .join('、');
  if (keywords) parts.push(keywords);
  if (breath) parts.push(breath);
  if (accent) parts.push(accent);
  if (rate) parts.push(rate);
  let style = parts.filter(Boolean).join('，');
  if (!style) {
    // 没有 schema 字段：退回首段可读描述，去掉「试听文本 / 试听样句」尾巴。
    style = prompt
      .replace(/(?:试听文本|试听样句|试听)\s*[:：][\s\S]*$/, '')
      .split(/\n{2,}/).map((x) => x.trim()).find((x) => x && !/^(?:##|[一二三四五六七八九十]+、)/.test(x)) || '';
    style = style.replace(/\s+/g, ' ').trim().slice(0, 240);
  }
  if (style && !/[。.]$/.test(style)) style += '。';
  if (negatives.length) style += '不要' + negatives.join('，也不要') + '。';
  return style.slice(0, 320);
}

/**
 * 音色卡 → { voice, instructions }：
 * - 卡片自己填了音色（preset 或一段中文风格）就用它当基底，把音色卡的风格追加成表演要求；
 * - 没填就把音色卡的风格直接当 voice（桥接层会把中文当风格描述），不再被全局默认音色带成女声。
 */
export function voiceTtsParams(asset, settings) {
  const style = voiceStyleOf(asset);
  const picked = str(asset && asset.voice).trim();
  // 音色卡的「语速基准」是有效语速（字/秒）；按实测自然语速换算成桥接层的 speed，
  // 卡上没写具体数字（待实测）就不干预，沿用设置里的全局语速。
  const f = voiceSpecLines(asset && asset.prompt);
  const rate = voiceRateOf(f['语速基准'] || f['语速']);
  const globalSpeed = Number(settings && settings.tts && settings.tts.speed);
  const global = Number.isFinite(globalSpeed) && globalSpeed > 0 ? globalSpeed : 1;
  // 桥接器会在风格合成后再次变速。自动模式只补偿慢速卡，不推高已有快语速。
  const hasRate = rate >= 2 && rate <= 8;
  const base = hasRate ? Math.min(1.15, Math.max(0.55, rate / VOICE_TTS_BASE_CPS * global)) : global;
  const tempo = Number(asset && asset.voiceTempo);
  const manual = [0.9, 1, 1.1, 1.2, 1.3, 1.4].includes(tempo);
  const auto = hasRate && base < 1 ? Math.min(1, base * 1.2) : base;
  const speed = manual || hasRate ? Math.round((manual ? base * tempo : auto) * 100) / 100 : undefined;
  if (picked) return { voice: picked, instructions: style && style !== picked ? style : '', speed };
  return { voice: style || str(settings && settings.tts && settings.tts.voice), instructions: '', speed };
}

async function ttsShot(store, { projectId, episodeId, shotId, text, voiceAssetId, align }) {
  const settings = await store.getSettings();
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const ep = currentEpisode(project, episodeId);
  const shot = findShot(ep, shotId);
  if (!shot) throw new Error('分镜段不存在: ' + shotId);
  const no = ep.shots.indexOf(shot) + 1;
  const input = str(text).trim() || shotSpeechText(shot);
  if (!input) throw new Error('第' + no + '段没有台词，无法配音（参考提示词里写 <d>[Chinese] …</d> 也能取到）');
  if (/<d>[\s\S]*?<\/d>/i.test(str(shot.videoPrompt))) {
    throw new Error('第' + no + '段「视频提示词」里已经写了 <d>…</d> 让模型自己出声，再配音会变成两个人念同一句；要配音请先清空该段提示词');
  }
  const voiceAsset = (voiceAssetId ? project.assets.find((a) => a.id === voiceAssetId) : null)
    || project.assets.find((a) => a.kind === 'voice' && a.id === str(arr(shot.voiceIds)[0] || shot.voiceId))
    || null;
  if (voiceAssetId && !voiceAsset) throw new Error('音色资产不存在: ' + voiceAssetId);
  const params = voiceAsset
    ? voiceTtsParams(voiceAsset, settings)
    : { voice: settings.tts.voice, instructions: '' };
  const result = await synthesizeSpeech(settings, {
    text: input, voice: params.voice, instructions: params.instructions, speed: params.speed,
  });
  // 与上一版逐字节相同 = 台词/音色没变、TTS 后端命中缓存；别重写文件，也别假报“已重配”。
  const same = await audioSameAsBefore(store, projectId, shot.audioFile, result.buffer);
  if (same) {
    const untouched = await store.mutateProject(projectId, (p) => {
      const e = findEpisode(p, ep.id);
      const s = e && e.shots.find((x) => x.id === shotId);
      if (!s) return;
      s.audioText = input;
      if (voiceAssetId) { s.voiceIds = [voiceAssetId]; s.voiceId = voiceAssetId; }
    });
    const freshSame = findEpisode(untouched, ep.id);
    return { project: untouched, shot: freshSame.shots.find((s) => s.id === shotId), seconds: num(shot.audioSeconds, 0), no, same: true };
  }
  const put = await store.putFile(projectId, shotId, 'audio', result.buffer, result.mime);
  const probed = await probeMedia(await store.filePath(projectId, put.file), settings.render.ffprobe);
  const seconds = round1(probed.duration > 0 ? probed.duration : estimateSpeechSeconds(input));
  const old = shot.audioFile;
  const updated = await store.mutateProject(projectId, (p) => {
    const e = findEpisode(p, ep.id);
    const s = e && e.shots.find((x) => x.id === shotId);
    if (!s) return;
    s.audioFile = put.file;
    s.audioMime = put.mime;
    s.audioSeconds = seconds;
    s.audioText = input;
    if (voiceAssetId) { s.voiceIds = [voiceAssetId]; s.voiceId = voiceAssetId; }
    if (align !== false) s.duration = Math.min(11, round1(Math.max(num(s.duration, 0), seconds + 0.3)));
  });
  if (old && old !== put.file) await store.deleteFile(projectId, old);
  const fresh = findEpisode(updated, ep.id);
  return { project: updated, shot: fresh.shots.find((s) => s.id === shotId), seconds, no, same: false };
}

async function buildClip(store, { projectId, episodeId, clipId, sceneId, title, job }) {
  const settings = await store.getSettings();
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const ep = currentEpisode(project, episodeId);
  const existing = clipId ? arr(ep.clips).find((c) => c.id === clipId) : null;
  if (clipId && !existing) throw new Error('片段不存在: ' + clipId);
  let shots;
  let source;
  let titleText = str(title);
  if (existing) {
    shots = ep.shots.filter((s) => arr(existing.shotIds).includes(s.id));
    source = existing.source === 'external' ? 'shots' : existing.source;
  } else if (sceneId) {
    shots = ep.shots.filter((s) => s.sceneId === sceneId);
    source = 'scene';
    const si = ep.script.scenes.findIndex((s) => s.id === sceneId);
    titleText = titleText || ('场' + (si + 1) + ' · ' + (ep.script.scenes[si] ? ep.script.scenes[si].heading : '') + ' · ' + shots.length + ' 段');
  } else {
    shots = ep.shots;
    source = 'all';
    titleText = titleText || ('全集 · ' + shots.length + ' 段');
  }
  if (!shots.length) throw new Error(existing ? '这条片段没有关联分镜段' : '这一集没有分镜段');
  const missing = shots.filter((s) => !s.videoFile);
  if (missing.length) {
    throw new Error('这些段还没有视频：' + missing.map((s) => '第' + (ep.shots.indexOf(s) + 1) + '段').join('、'));
  }
  const id = existing ? existing.id : uid('cl');
  const file = id + '-clip.mp4';
  const cwd = await store.filesDirFor(projectId);
  const frame = renderFrame(project.brief.aspect, settings.render.height);
  const cues = [];
  let cursor = 0;
  const inputs = shots.map((s) => {
    const start = cursor;
    const duration = round1(Math.max(0.2, num(s.duration, 0.2)));
    cursor += duration;
    const speech = shotSpeechText(s);
    if (speech) cues.push({ start: start + 0.1, end: Math.max(start + 0.6, start + duration - 0.1), text: speech });
    return {
      path: path.join(cwd, s.videoFile),
      duration,
      audioPath: s.audioFile ? path.join(cwd, s.audioFile) : '',
    };
  });
  job.message = '合成 ' + shots.length + ' 段';
  const rendered = await renderMovie({
    inputs,
    output: path.join(cwd, file),
    cwd,
    width: frame.width,
    height: frame.height,
    fps: settings.render.fps,
    srtText: buildSrt(cues),
    srtName: id + '.srt',
    burn: false,
    loudness: settings.render.loudness,
    ffmpeg: settings.render.ffmpeg,
    ffprobe: settings.render.ffprobe,
    onProgress: (p, message) => { job.progress = num(p, 0); job.message = message; },
  });
  const updated = await store.mutateProject(projectId, (p) => {
    const e = findEpisode(p, ep.id);
    if (!e) return;
    let clip = clipId ? e.clips.find((c) => c.id === clipId) : null;
    if (!clip) {
      clip = { id, title: titleText || '片段', url: '', file: '', mime: '', source, duration: 0, shotIds: [], status: 'todo', renderedAt: 0, createdAt: now() };
      e.clips.push(clip);
    }
    clip.title = titleText || clip.title;
    clip.file = file;
    clip.mime = 'video/mp4';
    clip.source = source;
    clip.duration = round1(rendered.duration);
    clip.shotIds = shots.map((s) => s.id);
    clip.status = 'done';
    clip.renderedAt = now();
  });
  return { project: updated, clipId: id, duration: round1(rendered.duration), file };
}

async function renderFinal(store, { projectId, episodeId, burnSubtitles, height, fps, loudness, job }) {
  const settings = await store.getSettings();
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const ep = currentEpisode(project, episodeId);
  const plan = timelinePlan(ep);
  if (!plan.shots.length) throw new Error('这一集没有分镜段');
  const missing = plan.shots.filter((s) => !s.video);
  if (missing.length) {
    throw new Error('还有 ' + missing.length + ' 段没有视频：' + missing.map((s) => '第' + s.no + '段').join('、'));
  }
  const cwd = await store.filesDirFor(projectId);
  const frame = renderFrame(project.brief.aspect, num(height, settings.render.height));
  const file = 'final-' + ep.id + '.mp4';
  const srtName = 'final-' + ep.id + '.srt';
  const cues = plan.shots
    .filter((s) => s.speech)
    .map((s) => ({ start: s.start + 0.1, end: Math.max(s.start + 0.6, s.end - 0.1), text: s.speech }));
  const inputs = ep.shots.map((s) => ({
    path: path.join(cwd, s.videoFile),
    duration: round1(Math.max(0.2, num(s.duration, 0.2))),
    audioPath: s.audioFile ? path.join(cwd, s.audioFile) : '',
  }));
  const burn = burnSubtitles == null ? !!settings.render.burnSubtitles : !!burnSubtitles;
  job.message = '合成 ' + inputs.length + ' 段';
  const rendered = await renderMovie({
    inputs,
    output: path.join(cwd, file),
    cwd,
    width: frame.width,
    height: frame.height,
    fps: num(fps, settings.render.fps),
    srtText: buildSrt(cues),
    srtName,
    burn,
    loudness: num(loudness, settings.render.loudness),
    fontName: settings.render.fontName,
    fontsDir: settings.render.fontsDir,
    ffmpeg: settings.render.ffmpeg,
    ffprobe: settings.render.ffprobe,
    onProgress: (p, message) => { job.progress = num(p, 0); job.message = message; },
  });
  const updated = await store.mutateProject(projectId, (p) => {
    const e = findEpisode(p, ep.id);
    if (!e) return;
    e.final.file = file;
    e.final.mime = 'video/mp4';
    e.final.duration = round1(rendered.duration);
    e.final.subtitleFile = rendered.srtName ? srtName : '';
    e.final.renderedAt = now();
    e.final.loudness = num(loudness, settings.render.loudness);
  });
  if (rendered.burnError) {
    const note = '字幕烧录失败，已输出外挂 SRT：' + srtName + '（' + truncate(rendered.burnError, 200) + '）';
    await store.mutateProject(projectId, (p) => {
      const e = findEpisode(p, ep.id);
      if (e && !str(e.final.note).includes('字幕烧录失败')) e.final.note = str(e.final.note) ? (e.final.note + '\n' + note) : note;
    });
  }
  const finalProject = await store.readProject(projectId);
  return {
    project: store.decorate(finalProject),
    file,
    srt: rendered.srtName ? srtName : '',
    duration: round1(rendered.duration),
    burned: rendered.burned,
    burnError: rendered.burnError,
  };
}

function timelineText(project, ep) {
  const plan = timelinePlan(ep);
  const L = [];
  L.push('《' + project.name + '》 / ' + ep.title + ' · 时间轴');
  L.push('总时长 ' + plan.total + ' 秒 · 镜头 ' + plan.counts.shots + ' 段 · 有视频 ' + plan.counts.video
    + ' · 有配音 ' + plan.counts.audio + ' / 有台词 ' + plan.counts.speech);
  if (plan.groups.length) {
    L.push('');
    plan.groups.forEach((g) => {
      L.push('场' + (g.no || '?') + ' ' + g.title + '（' + g.start + '–' + g.end + ' 秒）');
      g.shots.forEach((s) => {
        L.push('  - 第' + s.no + '段 ' + s.start + '–' + s.end + ' 秒｜' + (s.size || '—')
          + '｜' + (s.video ? '🎬' : '⬜') + '｜' + (s.audioSeconds ? '🎙 ' + s.audioSeconds + ' 秒' : '无声')
          + (s.speech ? '｜「' + truncate(s.speech, 36) + '」' : ''));
      });
    });
  }
  if (plan.warnings.length) {
    L.push('');
    L.push('⚠️ 对账提醒 ' + plan.warnings.length + ' 项：');
    plan.warnings.slice(0, 20).forEach((w) => L.push('  - ' + w));
  }
  return L.join('\n');
}

// ============================================================
// 资产操作（浏览器 RPC 与会话工具共用）
// ============================================================
async function copyAsset(store, { toProjectId, fromProjectId, assetId }) {
  const source = await store.readProject(fromProjectId);
  if (!source) throw new Error('来源项目不存在');
  const src = source.assets.find((a) => a.id === assetId);
  if (!src) throw new Error('来源资产不存在');
  const target = await store.readProject(toProjectId);
  if (!target) throw new Error('目标项目不存在');
  const existing = target.assets.find((a) => a.source && a.source.projectId === source.id && a.source.assetId === src.id);
  if (existing) return { project: store.decorate(target), asset: existing, existed: true };
  const newId = uid('as');
  let imageFile = '';
  let imageMime = '';
  let audioFile = '';
  let audioMime = '';
  if (src.imageFile) {
    const r = await store.copyFileBetween(source.id, target.id, newId, src.imageFile, 'image', src.imageMime);
    imageFile = r.file; imageMime = r.mime;
  }
  if (src.audioFile) {
    const r = await store.copyFileBetween(source.id, target.id, newId, src.audioFile, 'audio', src.audioMime);
    audioFile = r.file; audioMime = r.mime;
  }
  const list = BIBLE_LISTS[src.kind] ? target.bible[BIBLE_LISTS[src.kind]] : [];
  const match = arr(list).find((x) => x.name === src.name);
  const asset = {
    id: newId, kind: src.kind, name: src.name, desc: src.desc, aspect: src.aspect, refId: match ? match.id : '',
    prompt: src.prompt, negative: src.negative, status: src.status, origin: 'copied',
    imageFile, imageMime, imageAt: imageFile ? now() : 0, audioFile, audioMime, audioAt: audioFile ? now() : 0,
    voice: src.voice, voiceTempo: src.voiceTempo, ttsText: src.ttsText, refIds: [], refFiles: [],
    source: { projectId: source.id, projectName: source.name, assetId: src.id },
    createdAt: now(), updatedAt: now(),
  };
  const project = await store.mutateProject(toProjectId, (p) => { p.assets.push(asset); });
  return { project, asset: project.assets.find((a) => a.id === newId), existed: false };
}

/**
 * 删除资产：主场景卡连同挂在它下面的角度卡一起删（附件文件也删），并从分镜引用里摘掉。
 * RPC 的 assetDelete 与 sdp_assets delete 共用这一份，避免两处逻辑走味。
 */
async function deleteAssetCascade(store, projectId, assetId) {
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const target = project.assets.find((a) => a.id === assetId);
  if (!target) throw new Error('资产不存在');
  const ids = new Set([assetId]);
  project.assets.forEach((a) => {
    if ((a.kind === 'variant' || a.kind === 'angle') && a.parentId === assetId) ids.add(a.id);
  });
  const removed = project.assets.filter((a) => ids.has(a.id));
  const updated = await store.mutateProject(projectId, (proj) => {
    proj.assets = proj.assets.filter((a) => !ids.has(a.id));
    proj.episodes.forEach((ep) => ep.shots.forEach((shot) => {
      shot.refIds = arr(shot.refIds).filter((id) => !ids.has(id));
      shot.assetIds = arr(shot.assetIds).filter((id) => !ids.has(id));
      shot.storyboardIds = arr(shot.storyboardIds).filter((id) => !ids.has(id));
      shot.voiceIds = arr(shot.voiceIds).filter((id) => !ids.has(id));
      if (ids.has(str(shot.voiceId))) shot.voiceId = arr(shot.voiceIds)[0] || '';
    }));
  });
  for (const a of removed) {
    if (a.imageFile) await store.deleteFile(projectId, a.imageFile);
    if (a.audioFile) await store.deleteFile(projectId, a.audioFile);
    if (a.videoFile) await store.deleteFile(projectId, a.videoFile);
    for (const f of arr(a.refFiles)) await store.deleteFile(projectId, f.file);
  }
  return { project: updated, removed };
}

/** DSH 宿主的默认模型路由；任一服务缺失返回 null，调用方回落到识图接口。 */

function defaultModelServices(ctx) {
  try {
    const llm = ctx.get('llm');
    const picker = ctx.get('agentDefaultModel');
    const sel = picker && typeof picker.currentSelection === 'function' ? picker.currentSelection() : null;
    if (!llm || !sel || !sel.provider || !sel.model) return null;
    return { llm, sel };
  } catch {
    return null;
  }
}

/** 默认模型是否可用、能否读图。 */
async function defaultModelCapability(ctx) {
  const svc = defaultModelServices(ctx);
  if (!svc) return { ok: false, image: false, route: '' };
  let info = null;
  try { info = await svc.llm.resolveModelInfo(svc.sel.provider, svc.sel.model); } catch { /* 拿不到能力就按纯文本 */ }
  const image = !!(info && Array.isArray(info.inputModalities) && info.inputModalities.includes('image'));
  return { ok: true, image, route: svc.sel.provider + '/' + svc.sel.model };
}

/** 用默认模型做一次性补词；返回 null 表示宿主没有默认模型。 */
async function askDefaultModel(ctx, { system, promptFor, image, maxTokens, reasoningEffort, temperature }) {
  const svc = defaultModelServices(ctx);
  if (!svc) return null;
  const content = [];
  let usedImage = false;
  if (image && image.buffer && image.buffer.length) {
    const attachments = ctx.get('attachments');
    if (attachments && typeof attachments.saveImage === 'function') {
      try {
        const ref = await attachments.saveImage({
          data: image.buffer, mediaType: image.mime || 'image/png', name: image.name || 'reference.png',
        });
        content.push({ type: 'image', attachment: ref });
        usedImage = true;
      } catch { /* 附件存不进去就按纯文本问 */ }
    }
  }
  content.unshift({ type: 'text', text: promptFor(usedImage) });
  // temperature / maxTokens 必须进 prepared config：call.stream() 会逐字段比对，流式参数再改就报
  // “prepared LLM call config changed before adapter dispatch”。
  const prepared = {
    provider: svc.sel.provider, model: svc.sel.model, maxTokens: Math.max(64, num(maxTokens, 16000)), temperature: num(temperature, 0.4),
  };
  // H3 的 JSON 调用关掉思考链：deepseek-flash 这类模型会把 6000 token 全用在推理上，
  // 正文一个字都不剩，适配器只报「默认模型没有返回文本」。
  if (reasoningEffort) prepared.reasoningEffort = reasoningEffort;
  const call = await svc.llm.prepareCall(prepared);
  const messages = [{
    id: randomUUID(), role: 'user', source: { kind: 'sdp-fill-prompt' }, content,
  }];
  let text = '';
  let failure = null;
  let finishKind = '';
  for await (const chunk of call.stream({ ...call.config, system, messages })) {
    if (chunk.type === 'text-delta') text += chunk.text;
    else if (chunk.type === 'finish' && chunk.reason) {
      finishKind = String(chunk.reason.kind || '');
      if (finishKind === 'error') failure = chunk.reason.failure;
    }
  }
  if (failure) throw new Error('默认模型调用失败：' + (failure.message || failure.code || '未知错误'));
  const out = text.trim();
  if (!out) {
    throw new Error(finishKind === 'max-tokens'
      ? '默认模型把 ' + num(prepared.maxTokens, 0) + ' 个输出 token 用完了，没有留下正文（finish: max-tokens）'
      : '默认模型没有返回文本' + (finishKind ? '（finish: ' + finishKind + '）' : ''));
  }
  return { text: out, usedImage };
}

/**
 * 参考提示词的 AI 翻译：只返回译文，绝不写回项目。
 * 走 DSH 默认模型；宿主没有默认模型时明确报错（识图接口不做翻译兜底）。
 */
async function translatePromptText(ctx, { text, target }) {
  const input = str(text).trim();
  if (!input) throw new Error('参考提示词为空，没有可翻译的内容');
  if (input.length > 8000) throw new Error('参考提示词太长（上限 8000 字），先精简再翻译');
  const toEn = str(target) !== 'zh';
  const system = toEn
    ? 'You are a professional translator for AI video-generation prompts. Translate the user text into natural, precise English. Preserve line breaks and all control tokens exactly: <Picture N>, <Subject N>, <Audio N>, <d>…</d>, time codes, numbers and camera terms. Keep character and place names consistent (pinyin is fine). Do not add explanations, notes, quotes or Markdown fences. Output only the translated prompt.'
    : 'You are a professional translator for AI video-generation prompts. Translate the user text into natural, precise Simplified Chinese. Preserve line breaks and all control tokens exactly: <Picture N>, <Subject N>, <Audio N>, <d>…</d>, time codes, numbers and camera terms. Keep character and place names consistent. Do not add explanations, notes, quotes or Markdown fences. Output only the translated prompt.';
  const promptFor = () => (toEn ? 'Translate this prompt into English:\n\n' : 'Translate this prompt into Simplified Chinese:\n\n') + input;
  const r = await askDefaultModel(ctx, { system, promptFor, maxTokens: 16000 });
  if (!r) throw new Error('AI 翻译需要 DSH 默认模型：请先在宿主里选择一个默认模型；译文只显示，不会覆盖原文');
  const out = String(r.text || '')
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
  if (!out) throw new Error('默认模型没有返回译文');
  return { text: out, target: toEn ? 'en' : 'zh' };
}

/**
 * 分镜段「AI 优化」：按「提示词设置 → 分镜优化」的模板重写一条参考提示词。
 * 只返回文本，写回由用户点「应用」决定（和 AI 翻译同一条口径：不直接覆盖原文）。
 * 模板在宿主侧渲染：{{title}} / {{duration}} / {{aspect}} / {{refs}} / {{voices}} / {{maxWords}}；
 * 原文作为 user 消息单独附上，所以模板里不用再写一遍。
 */
async function optimizePromptText(ctx, { text, settings, vars, guideNumber }) {
  const input = layoutPrompt(str(text).trim(), 0);
  if (!input) throw new Error('参考提示词为空，没有可优化的内容');
  if (input.length > 8000) throw new Error('参考提示词太长（上限 8000 字），先精简再优化');
  const tpl = promptFor(settings || {}, 'shotOptimize');
  const system = renderTemplate(tpl, Object.assign({ maxWords: 220 }, vars || {}));
  const userText = rewriteGuide + '\n参考提示词原文：\n\n' + input;
  const r = await askDefaultModel(ctx, {
    system, promptFor: () => userText, maxTokens: 16000, temperature: 0.5,
  });
  if (!r) throw new Error('AI 优化需要 DSH 默认模型：请先在宿主里选择一个默认模型');
  const out = String(r.text || '')
    .replace(/^```[a-z]*\s*/i, '')
    .replace(/```\s*$/, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim();
  if (!out) throw new Error('默认模型没有返回优化稿');
  const issue = rewriteIssue(input, out);
  if (issue) throw new Error(issue);
  return { text: layoutPrompt(out, guideNumber || 0) };
}


async function generateAsset(store, { projectId, assetId }) {
  const settings = await store.getSettings();
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const asset = project.assets.find((a) => a.id === assetId);
  if (!asset) throw new Error('资产不存在');
  if (!str(asset.prompt).trim()) throw new Error('资产没有提示词，先补提示词再生成');
  // 0.38：场景标准机位按「主图 → 平视图 → 反向回望 → 90° 正俯」的母版链生成。
  // 任何一张母版还没图，后面那张就推不出来，直接拦住并点名缺哪张。
  if (asset.kind === 'variant' && asset.parentId) {
    const parent = project.assets.find((a) => a.id === asset.parentId && a.kind === 'scene');
    if (parent) {
      const missing = arr(asset.refIds)
        .map((id) => project.assets.find((a) => a.id === id))
        .filter((a) => a && !a.imageFile);
      if (missing.length) {
        throw new Error('先给母版生成图片：' + missing.map((a) => a.name || a.id).join('、')
          + '。场景标准机位按「场景主图 → 平视图 → 对向反向平视回望图 → 90°垂直正俯上帝视角」的顺序生成，前一张没图就推不出后一张。');
      }
    }
  }
  const aspect = asset.aspect || project.brief.aspect || '9:16';
  const referenceImages = await readReferenceImages(store, project, asset);
  const result = await generateImage(settings, {
    prompt: asset.prompt, kind: asset.kind, aspect, projectName: project.name,
    styleAnchor: project.bible.styleAnchor,
    referenceImages,
  });
  const put = await store.putFile(projectId, assetId, 'image', result.buffer, result.mime);
  const old = asset.imageFile;
  const updated = await store.mutateProject(projectId, (p) => {
    const a = p.assets.find((x) => x.id === assetId);
    if (!a) return;
    a.imageFile = put.file;
    a.imageMime = put.mime;
    a.imageAt = now();
    a.status = 'done';
    a.updatedAt = now();
  });
  if (old && old !== put.file) await store.deleteFile(projectId, old);
  return {
    project: updated, asset: updated.assets.find((a) => a.id === assetId),
    size: imageSizeForAspect(aspect, settings.image.size), refs: referenceImages.length,
  };
}

/** 读出资产的参考图（最多 4 张）；悬空引用与没有图片的卡直接跳过。 */
async function readReferenceImages(store, project, asset) {
  const out = [];
  const ids = arr(asset.refIds).filter((id) => id !== asset.id).slice(0, 4);
  for (const id of ids) {
    const ref = project.assets.find((a) => a.id === id);
    if (!ref || !ref.imageFile) continue;
    try {
      const f = await store.readFile(project.id, ref.imageFile);
      if (f && f.data && f.data.length) out.push({ buffer: f.data, mime: ref.imageMime || f.mime || 'image/png' });
    } catch { /* 文件缺失就跳过这张参考图 */ }
  }
  for (const rf of arr(asset.refFiles)) {
    if (out.length >= 4) break;
    try {
      const f = await store.readFile(project.id, rf.file);
      if (f && f.data && f.data.length) out.push({ buffer: f.data, mime: rf.mime || f.mime || 'image/png' });
    } catch { /* 文件缺失就跳过 */ }
  }
  return out.slice(0, 4);
}

/**
 * 从声音卡的提示词里找一句可朗读的试听文本。
 * AI 补词会要求“最后附一句试听文本”，常见写法是 `试听文本：…` 或引号句。
 */
function voiceSample(text) {
  const s = str(text);
  if (!s) return '';
  const labelled = s.match(/(?:试听样句|试听文本|试听台词|样句)\s*[:：]\s*([^\n]{2,300})/);
  if (labelled) return cleanVoiceText(labelled[1]);
  const quoted = s.match(/[「“『]([^」”』]{2,120})[」”』]/g);
  if (quoted && quoted.length) return stripQuotes(quoted[quoted.length - 1].slice(1, -1));
  return '';
}
function stripQuotes(v) {
  return str(v).replace(/^[\s"'“”「」『』]+|[\s"'“”「」『』]+$/g, '').trim();
}

async function ttsAsset(store, { projectId, assetId, text }) {
  const settings = await store.getSettings();
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const asset = project.assets.find((a) => a.id === assetId);
  if (!asset) throw new Error('资产不存在');
  const isVoice = asset.kind === 'voice';
  const rawInput = str(text).trim() || str(asset.ttsText).trim()
    || (isVoice ? voiceSample(asset.prompt) : str(asset.prompt).trim());
  const input = isVoice ? cleanVoiceText(rawInput) : rawInput;
  if (!input) {
    throw new Error(isVoice
      ? '没有试听文本：声音卡请在卡片里填「试听文本」（提示词是音色设计，不会被念出来）'
      : '没有可朗读的文本：先填试听文本或提示词');
  }
  const params = isVoice
    ? voiceTtsParams(asset, settings)
    : { voice: str(asset.voice) || settings.tts.voice, instructions: '' };
  const result = await synthesizeSpeech(settings, {
    text: input, voice: params.voice, instructions: params.instructions, speed: params.speed,
  });
  // 重生成出来跟上一版逐字节相同 = 参数没变、后端命中缓存。
  // 这时不要换文件、不要谎报“已生成新音频”：如实告诉用户，并给出真正会变的三个参数。
  const same = await audioSameAsBefore(store, projectId, asset.audioFile, result.buffer);
  if (same) {
    const untouched = await store.mutateProject(projectId, (p) => {
      const a = p.assets.find((x) => x.id === assetId);
      if (!a) return;
      a.ttsText = input;
      // 老卡没有 audioAt（0.9.5 之前生成的）时补一个：至少让卡片能显示“这一版是什么时候确认的”。
      if (!num(a.audioAt, 0)) a.audioAt = now();
      a.updatedAt = now();
    });
    return { project: untouched, asset: untouched.assets.find((a) => a.id === assetId), same: true };
  }
  const put = await store.putFile(projectId, assetId, 'audio', result.buffer, result.mime);
  const old = asset.audioFile;
  const updated = await store.mutateProject(projectId, (p) => {
    const a = p.assets.find((x) => x.id === assetId);
    if (!a) return;
    a.audioFile = put.file;
    a.audioMime = put.mime;
    a.ttsText = input;
    a.audioAt = now();
    a.updatedAt = now();
  });
  if (old && old !== put.file) await store.deleteFile(projectId, old);
  return { project: updated, asset: updated.assets.find((a) => a.id === assetId), same: false };
}

/** 新音频是否与这张卡现有的音频完全一致；旧文件缺失/读不到时按“不一致”处理。 */
async function audioSameAsBefore(store, projectId, oldFile, buffer) {
  if (!oldFile || !buffer || !buffer.length) return false;
  try {
    const prev = await store.readFile(projectId, oldFile);
    return !!(prev && prev.data && prev.data.length === buffer.length && prev.data.equals(buffer));
  } catch {
    return false;
  }
}


/**
 * 资产补词：system 由「通用指令 + 分类型规则 + 上下文行」拼成，前两段用户可以在
 * 「提示词设置 → 资产库」里改（0.31）；没有自定义时用 prompts.js 的内置默认。
 */
async function fillAssetPrompt(store, { projectId, assetId, append, askModel }) {
  const settings = await store.getSettings();
  const project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const asset = project.assets.find((a) => a.id === assetId);
  if (!asset) throw new Error('资产不存在');
  let imageBuffer = null;
  let imageMime = '';
  if (asset.imageFile) {
    const f = await store.readFile(projectId, asset.imageFile);
    imageBuffer = f.data;
    imageMime = asset.imageMime || f.mime;
  }
  const ent = entityOf(project, asset.kind, asset.refId);
  const name = assetTitle(project, asset);
  const desc = ent ? ent.desc : (asset.desc || asset.name);
  const styleAnchor = project.bible.styleAnchor;

  // 默认模型（DSH 宿主的 llm + agentDefaultModel）优先；没有挂载时才回落到设置里的识图接口
  let text = '';
  let usedImage = false;
  let modelError = null;
  if (askModel) {
    try {
      const caps = await askModel.capability();
      if (caps.ok) {
        const res = await askModel.complete({
          // 宿主默认模型这条路的 system 只放一句口径（正文在 promptFor 里），
          // 用户改了「通用指令」就把那一段顶上去；没改沿用原来这句。
          system: customPrompt(settings, 'assetSystem')
            || 'You write production-ready prompts for a Chinese short-drama pipeline. Follow the user rules exactly and answer with the prompt text only. No quotes, no markdown, no explanation.',
          image: (imageBuffer && caps.image)
            ? { buffer: imageBuffer, mime: imageMime, name: (name || 'reference') + '-' + assetId }
            : null,
          maxTokens: 16000,
          promptFor: (hasImage) => buildAssetPrompt({
            settings, kind: asset.kind, name, desc, styleAnchor, projectName: project.name, hasImage,
            draft: str(asset.prompt).trim(),
          }).system,
        });
        if (res && res.text) { text = res.text; usedImage = !!res.usedImage; }
      }
    } catch (e) {
      modelError = e;
    }
  }
  if (!text) {
    try {
      text = await fillPrompt(settings, {
        kind: asset.kind,
        name,
        desc,
        styleAnchor,
        projectName: project.name,
        imageBuffer,
        imageMime,
        draft: str(asset.prompt).trim(),
      });
    } catch (e) {
      if (modelError) {
        throw new Error('默认模型与识图接口都没成功：' + String(modelError.message || modelError) + ' / ' + String(e.message || e));
      }
      throw e;
    }
  }
  if (asset.kind === 'scene') text = anchorSceneCamera(text);
  const updated = await store.mutateProject(projectId, (p) => {
    const a = p.assets.find((x) => x.id === assetId);
    if (!a) return;
    a.prompt = append && a.prompt ? (a.prompt + '\n' + text) : text;
    // 音色卡补词时顺手把「试听样句 / 试听文本」抄进试听文本，省得用户再手填。
    if (a.kind === 'voice' && !str(a.ttsText).trim()) {
      const m = text.match(/(?:试听样句|试听文本|试听台词|样句)\s*[:：]\s*([^\n]+)/);
      if (m) a.ttsText = cleanVoiceText(m[1]).slice(0, 300);
    }
    a.updatedAt = now();
  });
  // 场景卡补完主图提示词，顺手补齐 3 张标准机位卡（平视 / 反向回望 / 90° 正俯）；
  // 已有自定义变体卡就跳过；正好是旧版 5 张时原地升级。
  let angle = { added: 0, upgraded: 0, removed: 0, names: [] };
  if (asset.kind === 'scene') {
    try {
      angle = await ensureSceneAngleCards(store, { projectId, settings, sceneAssetId: assetId });
    } catch { /* 机位规划失败不影响主卡提示词；自动完善的资产阶段会再试一次 */ }
  }
  const fresh = (angle.added || angle.upgraded) ? await store.readProject(projectId) : updated;
  return {
    project: fresh, asset: fresh.assets.find((a) => a.id === assetId), text,
    hadImage: !!imageBuffer, usedImage, viaModel: !modelError && !!text,
    angleAdded: angle.added, angleUpgraded: angle.upgraded, angleRemoved: angle.removed,
  };
}

// ============================================================
// 文本视图（给会话侧工具）
// ============================================================
function projectText(project) {
  const L = [];
  L.push('《' + project.name + '》 id=' + project.id + ' rev=' + project.rev);
  const screenplay = screenplayText(project);
  L.push('剧本（整本 Markdown）：' + (screenplay
    ? screenplayChars(project) + ' 字 · ' + splitScreenplay(screenplay).sections.length + ' 集'
    : '未生成'));
  L.push('一句话：' + (project.brief.logline || '（未填）'));
  L.push('类型 / 观众 / 情绪：' + [project.brief.genre, project.brief.audience, project.brief.tone].map((x) => x || '—').join(' / '));
  L.push('画幅 / 目标时长：' + project.brief.aspect + ' / ' + project.brief.targetDuration + ' 秒');
  if (screenplay) {
    const preview = screenplay.length > 2400 ? screenplay.slice(0, 1200) + '\n…（中间省略）…\n' + screenplay.slice(-1000) : screenplay;
    L.push('剧本正文（节选；整本用 sdp_get_screenplay 或 sdp_export）：');
    L.push(preview);
  }
  L.push('世界观：' + truncate(project.bible.worldview, 400));
  L.push('画风 / 风格锚：' + (project.bible.styleAnchor || '—'));
  L.push('角色（' + project.bible.characters.length + '）：');
  project.bible.characters.forEach((x) => L.push('  - [' + x.id + '] ' + (x.name || '未命名') + ' — ' + truncate(x.desc, 200)));
  L.push('场景（' + project.bible.scenes.length + '）：');
  project.bible.scenes.forEach((x) => L.push('  - [' + x.id + '] ' + (x.name || '未命名') + ' — ' + truncate(x.desc, 160)));
  L.push('道具（' + project.bible.props.length + '）：');
  project.bible.props.forEach((x) => L.push('  - [' + x.id + '] ' + (x.name || '未命名')));
  L.push('声音（' + project.bible.voices.length + '）：');
  project.bible.voices.forEach((x) => L.push('  - [' + x.id + '] ' + (x.name || '未命名') + ' — ' + truncate(x.desc, 120)));
  const codes = assetCodeMap(project.assets);
  const variantN = project.assets.filter((a) => a.kind === 'variant' || a.kind === 'angle').length;
  L.push('资产（项目级，' + (project.assets.length - variantN) + ' 张卡'
    + (variantN ? ' + ' + variantN + ' 张变体' : '') + '）：');
  project.assets.forEach((a) => {
    L.push('  - [' + (codes[a.id] || '?') + '] ' + a.kind + ' ' + assetTitle(project, a) + ' id=' + a.id
      + ' status=' + a.status + (a.gender ? ' gender=' + VOICE_GENDER_LABEL[a.gender] : '')
      + ' aspect=' + (a.aspect || '—') + (a.imageFile ? ' image=有' : ' image=无') + (a.audioFile ? ' audio=有' : '')
      + (a.parentId ? ' variant-of=' + a.parentId : '')
      + (a.source ? ' source=' + a.source.projectName : ''));
    L.push('      prompt: ' + truncate(a.prompt, 600));
  });
  L.push('小说：' + (project.novel ? project.novel.title + ' · ' + project.novel.chapters.length + ' 章' : '未导入'));
  L.push('集（' + project.episodes.length + '）：');
  project.episodes.forEach((ep) => {
    const st = episodeStats(ep);
    const plan = timelinePlan(ep);
    const checks = ['script', 'shots', 'final'].map((s) => s + '=' + (checkStage(project, s, ep).ok ? '✓' : '×')).join(' ');
    L.push('  - ' + ep.title + ' id=' + ep.id + ' chapter=' + (ep.chapterIndex == null ? '—' : ep.chapterIndex)
      + ' stage=' + ep.stage + ' 场=' + st.scenes + ' 段=' + st.shots + ' 秒=' + st.seconds
      + ' 视频=' + plan.counts.video + '/' + plan.counts.shots
      + ' 配音=' + plan.counts.audio + '/' + plan.counts.speech + ' ' + checks);
  });
  return L.join('\n');
}
/** 参考提示词与参考图顺序的一致性检查（只提示，不改稿）。 */
export function shotRefWarnings(shot, refs) {
  const out = [];
  const prompt = String(shot.videoPrompt || '');
  const all = prompt;
  if (!refs.length) {
    if (/Picture\s+\d+/i.test(all)) out.push('⚠️ 提示词引用了 Picture N，但本段没有带图的参考图，视频拿不到参考图。');
    return out;
  }
  // 图槽引用两种写法都认：`<Picture N>` 与 `in Picture N`（H3 官方样例用后者）。
  if (!/Picture\s+\d+/i.test(all)) {
    out.push('⚠️ 本段挂了 ' + refs.length + ' 张参考图，但参考提示词里没有用 Picture N 引用，模型不知道各图职责。');
  }
  // <Subject N> 必须与 Picture N 同槽：只看定义行（`<Subject N> is ...`），正文里的调用不算。
  const defLines = all.split('\n').filter((l) => /^\s*<Subject\s+\d+>\s+(is|was)\b/i.test(l));
  const seenSubject = new Set();
  defLines.forEach((line) => {
    const nums = [...line.matchAll(/<Subject\s+(\d+)>/gi)].map((m) => Number(m[1]));
    const pics = [...line.matchAll(/Picture\s+(\d+)/gi)].map((m) => Number(m[1]));
    nums.forEach((n) => {
      if (seenSubject.has(n)) return;
      seenSubject.add(n);
      if (!pics.length) {
        out.push('⚠️ <Subject ' + n + '> 的定义行没写 Picture ' + n + '：模型无法确认它对应第 ' + n + ' 张参考图。');
      } else if (!pics.includes(n)) {
        out.push('⚠️ <Subject ' + n + '> 的定义行写的是 Picture ' + pics.join('/') + '，与第 ' + n + ' 张参考图对不上。');
      }
    });
  });
  const maxPic = Math.max(0, ...[...all.matchAll(/Picture\s+(\d+)/gi)].map((m) => Number(m[1])));
  if (maxPic > refs.length) out.push('⚠️ 提示词引用了 Picture ' + maxPic + '，但本段只有 ' + refs.length + ' 张参考图，序号越界。');
  const voiceCount = arr(shot.voiceIds).length || (str(shot.voiceId) ? 1 : 0);
  const maxAudio = Math.max(0, ...[...all.matchAll(/<Audio\s+(\d+)>/gi)].map((m) => Number(m[1])));
  if (maxAudio > voiceCount) out.push('⚠️ 提示词引用了 <Audio ' + maxAudio + '>，但本段只选了 ' + voiceCount + ' 个参考音色。');
  return out;
}

/**
 * 台词发声位体检：每句 <d> 前要有可听见的情绪语气，同一说话人逐句不许雷同。
 * 只写音色与语速（says at a slow pace）= 模型会把这句平着念，这是短剧最常见的废片原因。
 */
// 只有语速的说法（at a slow pace / at a quick clipped pace / at an even pace）= 没有情绪语气。
const PACE_ONLY = /^at\s+(a|an)\s+[a-z ]*pace$/i;
// 可听见的发声动作：音量 / 气口 / 语速咬字 / 尾音 / 情绪落点。
const DELIVERY_CUE = /\b(whisper|whispers|half|breath|breathy|breathe|breathing|inhale|exhale|teeth|press|pressed|pressing|push|pushing|pushed|drop|dropped|dropping|sink|sinking|sank|thin|tight|tighten|tightens|tightened|broken|breaks|breaking|strain|strained|choke|chokes|choked|swallow|swallowed|shout|shouts|shouting|yell|scream|murmur|murmurs|mutter|mutters|drawl|hesitat|stutter|falter|loud|soft|hard|sharp|flat|hoarse|caught|catching|run out|running out|piling|stack|laid down|placed down|set down|trailing|trails off|trail off|syllable|syllables|edge|edges|trembl|shak|quaver|rushed|hurried|fast|rough|hushed|urgent|gritted|pitched|torn|click|slower|slowed|held|beat|longer|level|equal|register|spaced|evenly|uneven|unsteady|crack|cracking|weight)\b/i;
export function shotDeliveryWarnings(shot) {
  const out = [];
  const prompt = String(shot.videoPrompt || '');
  if (!/<d>[\s\S]*?<\/d>/i.test(prompt)) return out;
  const bySpeaker = new Map();
  prompt.split('\n').forEach((line) => {
    const re = /<d>/gi;
    let m;
    while ((m = re.exec(line))) {
      const before = line.slice(0, m.index);
      const verbs = [...before.matchAll(/\b(says|speaks|voices|narrates|sings)\b/gi)];
      if (!verbs.length) continue;
      const verb = verbs[verbs.length - 1];
      const clause = before.slice(verb.index).replace(/\s*:\s*$/, '').trim();
      const tail = clause.slice(verb[0].length).replace(/[:\s]+$/, '').trim();
      // 说话人编号写在音色短语里（… voice (S1)），位于动词之前，所以从前半段取。
      const heads = [...before.slice(0, verb.index).matchAll(/\(S(\d+)\)/gi)].map((m) => m[1]);
      const sid = heads.length ? heads[heads.length - 1] : ((clause.match(/\(S(\d+)\)/i) || [])[1] || '?');
      if (!bySpeaker.has(sid)) bySpeaker.set(sid, []);
      bySpeaker.get(sid).push(tail);
    }
  });
  bySpeaker.forEach((tails, sid) => {
    if (!tails.length) return;
    const isFlat = (t) => PACE_ONLY.test(t.trim()) || !DELIVERY_CUE.test(t);
    const flat = tails.filter((t) => !/off-screen voiceover/i.test(t) && isFlat(t));
    if (flat.length) {
      out.push('⚠️ S' + sid + ' 有 ' + flat.length + '/' + tails.length + ' 句台词没有可听见的发声语气（例：' + flat[0] + '）：模型会把这些句平着念。发声位要写清音量/气口/语速咬字/情绪落点。');
    }
    const counter = new Map();
    tails.forEach((t) => {
      const k = t.toLowerCase();
      if (k) counter.set(k, (counter.get(k) || 0) + 1);
    });
    const dup = [...counter.entries()].find(([, c]) => c >= 2);
    if (dup) {
      out.push('⚠️ S' + sid + ' 有 ' + dup[1] + ' 句台词用了同一句发声位（' + dup[0] + '）：情绪没有变化，逐句换写法。');
    }
  });
  return out;
}
function episodeText(project, ep) {
  const L = [];
  const codes = assetCodeMap(project.assets);
  const st = episodeStats(ep);
  L.push('《' + project.name + '》 / ' + ep.title + ' id=' + ep.id + ' chapter=' + (ep.chapterIndex == null ? '—' : ep.chapterIndex));
  L.push('统计：场 ' + st.scenes + ' · 段 ' + st.shots + ' · ' + st.seconds + ' 秒 · stage=' + ep.stage);
  L.push('');
  L.push('## 分场剧本');
  if (!ep.script.scenes.length) L.push('（空）');
  ep.script.scenes.forEach((s, i) => {
    L.push('### 场' + (i + 1) + ' [' + s.id + '] ' + (s.heading || ''));
    L.push(s.body || '');
    L.push('');
  });
  L.push('## 分镜段');
  if (!ep.shots.length) L.push('（空）');
  ep.shots.forEach((s, i) => {
    const scene = ep.script.scenes.find((x) => x.id === s.sceneId);
    L.push('【第' + (i + 1) + '段' + (s.title ? ' · ' + s.title : '') + '】id=' + s.id + ' 时长=' + s.duration + '秒 比例=' + (s.aspect || project.brief.aspect || '—')
      + ' 分辨率=' + (s.resolution || SHOT_RESOLUTION_DEFAULT) + 'P'
      + ' 归场=' + (scene ? '场' + (ep.script.scenes.indexOf(scene) + 1) : '未归场')
      + ' 视频=' + (s.videoFile ? '有' : '无')
      + ' 配音=' + (s.audioSeconds ? s.audioSeconds + '秒' : '无'));
    const refs = orderedRefAssets(project, ep, s);
    L.push('参考图顺序（<Picture N> 按此编号）：' + (refs.length ? refLegend(project, refs) : '无'));
    const voices = arr(s.voiceIds).map((id) => project.assets.find((a) => a.id === id)).filter(Boolean);
    L.push('参考音色：' + (voices.length
      ? voices.map((a, n) => '<Audio ' + (n + 1) + '> ' + (codes[a.id] || a.id) + ' ' + assetTitle(project, a)).join('；')
      : '无'));
    L.push(...shotRefWarnings(s, refs));
    L.push(...shotDeliveryWarnings(s));
    if (s.note) L.push('中文一句话：' + s.note);
    if (s.dialogue) {
      L.push('台词：' + s.dialogue);
      L.push(voiceModeLine(project, s));
    }
    L.push('参考提示词：');
    L.push(str(s.videoPrompt) || '（空）');
    L.push('');
  });
  L.push('## 时间轴');
  L.push(timelineText(project, ep).split('\n').slice(1).join('\n'));
  L.push('');
  L.push('## 片段');
  ep.clips.forEach((c) => L.push('- [' + c.id + '] ' + c.title + '｜' + c.duration + '秒｜' + c.status
    + '｜' + (c.file || c.url || '—')));
  L.push('## 成片');
  L.push('- URL：' + (ep.final.url || '—'));
  if (ep.final.file) L.push('- 文件：' + ep.final.file + (ep.final.duration ? '（' + ep.final.duration + ' 秒）' : ''));
  if (ep.final.subtitleFile) L.push('- 字幕：' + ep.final.subtitleFile);
  L.push('- 交付：' + (ep.final.delivered ? '是' : '否'));
  if (ep.final.note) L.push('- 说明：' + ep.final.note);
  return L.join('\n');
}
function statusText(project, episodeId) {
  const L = [];
  L.push('《' + project.name + '》');
  const PROJECT_LABEL = { screenplay: '剧本', brief: '立项', bible: '设定集', assets: '资产库' };
  ['screenplay', 'brief', 'bible', 'assets'].forEach((stage) => {
    const c = checkStage(project, stage);
    L.push((c.ok ? '✅' : '⬜') + ' 项目·' + (PROJECT_LABEL[stage] || stage) + ' ' + c.checks.filter((x) => x.ok).length + '/' + c.checks.length
      + (c.ok ? '' : '：缺 ' + c.checks.filter((x) => !x.ok).map((x) => x.label).join('、')));
  });
  const eps = episodeId ? [currentEpisode(project, episodeId)] : project.episodes;
  eps.forEach((ep) => {
    const plan = timelinePlan(ep);
    L.push('— ' + ep.title + '（' + ep.id + '）');
    L.push('  🎬 视频 ' + plan.counts.video + '/' + plan.counts.shots + ' · 🎙 配音 '
      + plan.counts.audio + '/' + plan.counts.speech + ' · ⏱ ' + plan.total + ' 秒');
    ['script', 'shots', 'final'].forEach((stage) => {
      const c = checkStage(project, stage, ep);
      L.push('  ' + (c.ok ? '✅' : '⬜') + ' ' + stage + ' ' + c.checks.filter((x) => x.ok).length + '/' + c.checks.length
        + (c.ok ? '' : '：缺 ' + c.checks.filter((x) => !x.ok).map((x) => x.label).join('、')));
    });
  });
  return L.join('\n');
}

// ============================================================
// 插件入口
// ============================================================
export function apply(ctx) {
  const root = resolveRoot(ctx);
  const store = createStore(root);
  store.ensure().catch(() => { /* 首次请求会再建 */ });

  // ---------- 后台任务（视频生成 / 片段合成 / 成片渲染） ----------
  const jobs = new Map();
  const jobQueues = new Map();
  const lastPrune = new Map();
  const JOB_KEEP = 40;
  let toolCache = null;
  async function toolInfo() {
    if (!toolCache) {
      const settings = await store.getSettings();
      toolCache = await checkTools(settings.render);
    }
    return toolCache;
  }
  function publicJob(job) {
    const out = {};
    Object.keys(job).forEach((k) => { if (k !== 'promise') out[k] = job[k]; });
    return out;
  }
  function pruneJobs() {
    if (jobs.size <= JOB_KEEP) return;
    const finished = [...jobs.values()].filter((j) => j.status !== 'running').sort((a, b) => a.startedAt - b.startedAt);
    while (jobs.size > JOB_KEEP && finished.length) jobs.delete(finished.shift().id);
  }
  function startJob(kind, meta, runner) {
    const job = {
      id: uid('job'), kind, status: 'running', progress: 0, message: '排队中', error: '',
      startedAt: now(), finishedAt: 0, projectId: '', episodeId: '', targetId: '', result: null,
    };
    Object.assign(job, meta || {});
    jobs.set(job.id, job);
    const prev = jobQueues.get(job.projectId) || Promise.resolve();
    const chain = prev.then(() => runner(job));
    jobQueues.set(job.projectId, chain.catch(() => { /* 队列继续 */ }));
    job.promise = chain.then((result) => {
      job.result = result || null;
      job.status = 'done';
      job.progress = 1;
      job.message = '完成';
    }).catch((e) => {
      job.status = 'failed';
      job.error = String((e && e.message) || e);
      job.message = '失败';
    }).finally(() => {
      job.finishedAt = now();
      pruneJobs();
    });
    return job;
  }
  function waitJob(job, timeoutMs) {
    const deadline = Date.now() + Math.max(1000, timeoutMs);
    return new Promise((resolve) => {
      const tick = () => {
        if (job.status !== 'running' || Date.now() > deadline) { resolve(publicJob(job)); return; }
        setTimeout(tick, 400);
      };
      tick();
    });
  }
  function jobSummary(job) {
    if (job.status === 'running') return '⏳ 仍在处理（' + Math.round(job.progress * 100) + '%）：' + job.message + '（job=' + job.id + '）';
    if (job.status === 'failed') return '❌ 任务失败：' + job.error;
    return '✅ 任务完成（' + job.kind + '）';
  }
  function jobTargetText(job) {
    const r = job.result || {};
    if (job.kind === 'video') {
      return '视频：完成 ' + arr(r.done).length + ' 段，复用 ' + arr(r.skipped).length + ' 段，失败 ' + arr(r.failed).length + ' 段'
        + (arr(r.failed).length ? '（' + r.failed.map((f) => '第' + f.no + '段 ' + f.message).join('；') + '）' : '');
    }
    if (job.kind === 'clip') return '片段：' + (r.file || '') + ' · ' + (r.duration || 0) + ' 秒';
    if (job.kind === 'clips') {
      return '按场片段：' + arr(r.clips).map((c) => c.title + '（' + c.duration + ' 秒）').join('；')
        + (arr(r.failed).length ? '｜失败 ' + arr(r.failed).join('；') : '');
    }
    if (job.kind === 'h3') {
      return '漫剧老李：生成 ' + num(r.episodes, 0) + ' 集 / ' + num(r.shots, 0) + ' 段';
    }
    if (job.kind === 'autofill') {
      const done = arr(r.done).map((x) => x.label).join('、');
      return '自动完善：完成 ' + arr(r.done).length + ' 步' + (done ? '（' + done + '）' : '')
        + (arr(r.failed).length ? '；失败 ' + arr(r.failed).map((f) => f.label + ' — ' + f.message).join('；') : '');
    }
    if (job.kind === 'shots') {
      return '第' + num(r.sceneNo, 0) + '场 ' + str(r.sceneHeading)
        + '：生成 ' + num(r.shots, 0) + ' 段分镜'
        + (num(r.replaced, 0) ? '，替换掉原来的 ' + r.replaced + ' 段' : '')
        + (num(r.split, 0) ? '；按切点拆出 ' + r.split + ' 段' : '');
    }
    if (job.kind === 'final') {
      return '成片：' + (r.file || '') + ' · ' + (r.duration || 0) + ' 秒'
        + (r.srt ? '｜字幕 ' + r.srt + (r.burned ? '（已烧录）' : '（外挂）') : '')
        + (r.burnError ? '｜烧录失败：' + truncate(r.burnError, 120) : '');
    }
    return '';
  }

  const askModel = {
    capability: () => defaultModelCapability(ctx),
    complete: (req) => askDefaultModel(ctx, req),
  };
  const methods = {
    async ping() {
      await store.ensure();
      const list = await store.listProjects();
      const fill = await askModel.capability();
      return {
        ok: true, version: VERSION, root, projectCount: list.length, render: await toolInfo(),
        fillPrompt: fill.ok
          ? { via: 'default-model', route: fill.route, image: fill.image }
          : { via: 'fallback', route: '', image: false },
      };
    },
    async settingsGet() {
      return { settings: store.publicSettings(await store.getSettings()) };
    },
    async settingsSave(args) {
      const settings = await store.saveSettings(args && args.settings);
      return { settings };
    },
    async projectsList() {
      return { projects: await store.listProjects() };
    },
    async projectGet(args) {
      const id = str(args && args.id);
      const p = await store.readProject(id);
      if (!p) throw new Error('项目不存在');
      return { project: store.decorate(p), rev: p.rev };
    },
    async projectCreate(args) {
      const p = await store.createProject(str(args && args.name) || '未命名短剧');
      return { project: p, rev: p.rev };
    },
    async projectSave(args) {
      const id = str(args && args.id);
      if (!id) throw new Error('缺少项目 id');
      const r = await store.saveProject(id, args.project, args.baseRev);
      const last = lastPrune.get(id) || 0;
      if (!r.conflict && Date.now() - last > 5 * 60 * 1000
        && ![...jobs.values()].some((j) => j.projectId === id && j.status === 'running')) {
        lastPrune.set(id, Date.now());
        store.pruneFiles(id).catch(() => { /* 清理失败不影响保存 */ });
      }
      return r;
    },
    async projectDelete(args) {
      await store.deleteProject(str(args && args.id));
      return { ok: true };
    },
    async novelImport(args) {
      // 导入时选的画风 / 画幅（0.33）：画风按预设 id 取正文，也接受直接传一段描述。
      const settings = await store.getSettings();
      const preset = styleById(stylePresetsOf(settings), str(args && args.styleId));
      const style = str(args && args.style).trim() || (preset ? preset.prompt : '');
      const r = await store.importNovel(str(args && args.id), {
        text: str(args && args.text), title: str(args && args.title), createEpisodes: args && args.createEpisodes !== false,
        aspect: str(args && args.aspect),
        style,
      });
      const projectId = str(args && args.id);
      const stages = normalizeStages(args && args.stages);
      let job = null;
      if (stages.length) {
        // 导入和分章先落盘；自动完善放后台任务，HTTP 立刻返回，前端轮询 job 进度。
        job = startJob('autofill', { projectId, episodeId: str(args && args.episodeId), targetId: '' },
          (j) => runAutoFill(store, {
            projectId,
            episodeId: str(args && args.episodeId),
            stages,
            scope: str(args && args.scope) || 'all',
            askModel,
            job: j,
          }));
      }
      return { project: r.project, chapters: r.chapters, created: r.created, job: job ? publicJob(job) : null };
    },
    async autoFill(args) {
      const projectId = str(args && args.projectId);
      const project = await store.readProject(projectId);
      if (!project) throw new Error('项目不存在');
      const stages = normalizeStages(args && args.stages);
      if (!stages.length) throw new Error('没有选择要完善的阶段');
      const job = startJob('autofill', { projectId, episodeId: str(args && args.episodeId), targetId: '' },
        (j) => runAutoFill(store, {
          projectId,
          episodeId: str(args && args.episodeId),
          stages,
          scope: str(args && args.scope) || 'all',
          askModel,
          job: j,
        }));
      return { job: publicJob(job) };
    },
    /**
     * 单场生成分镜（0.41）：分场剧本每一场场头的「生成分镜」按钮。
     * 只动这一场：一场可出一段或多段，每段可多镜头；这一场原来的段被替换，别的场不受影响。
     */
    async sceneShots(args) {
      const projectId = str(args && args.projectId);
      const p = await store.readProject(projectId);
      if (!p) throw new Error('项目不存在');
      const ep = currentEpisode(p, str(args && args.episodeId));
      const sceneId = str(args && args.sceneId);
      const scene = arr(ep.script && ep.script.scenes).find((s) => s.id === sceneId);
      if (!scene) throw new Error('分场不存在: ' + sceneId);
      if (!str(scene.body).trim()) throw new Error('这一场还是空的：先写正文再生成分镜');
      const cap = await defaultModelCapability(ctx);
      if (!cap.ok) throw new Error('生成分镜需要 DSH 默认模型：请先在 DSH 里选择一个文本模型');
      const job = startJob('shots', { projectId, episodeId: ep.id, targetId: sceneId },
        (j) => generateSceneShots(store, { projectId, episodeId: ep.id, sceneId, askModel, job: j }));
      return { job: publicJob(job) };
    },
    async h3Info() {
      const cap = await defaultModelCapability(ctx);
      const out = {
        model: cap.ok, route: cap.route || '', skill: false, name: H3_SKILL_NAME, error: '',
        autofill: { stages: AUTOFILL_STAGES, labels: AUTOFILL_STAGE_LABEL },
      };
      try {
        await loadH3Skill(ctx, resolveCwd(ctx));
        out.skill = true;
      } catch (e) {
        out.error = String((e && e.message) || e);
      }
      return out;
    },
    async h3Probe() {
      const cap = await defaultModelCapability(ctx);
      if (!cap.ok) throw new Error('没有 DSH 默认模型');
      const r = await askDefaultModel(ctx, {
        system: 'You are a connectivity probe. Reply with exactly: OK',
        promptFor: () => 'Reply with exactly: OK',
        maxTokens: 64,
        reasoningEffort: 'off',
      });
      return { ok: true, text: r.text, route: cap.route };
    },
    async h3Generate(args) {
      const projectId = str(args && args.projectId);
      const project = await store.readProject(projectId);
      if (!project) throw new Error('项目不存在');
      const cap = await defaultModelCapability(ctx);
      if (!cap.ok) throw new Error('漫剧老李生成需要 DSH 默认模型：请先在宿主里选择一个默认模型');
      const skill = await loadH3Skill(ctx, resolveCwd(ctx));
      const count = Math.max(1, Math.min(50, num(args && args.count, 1)));
      const episodeId = str(args && args.episodeId);
      const job = startJob('h3', { projectId, episodeId, targetId: '' }, (j) => generateH3(store, {
        projectId, count, episodeId, askModel, skill, job: j,
      }));
      return { job: publicJob(job) };
    },
    async assetCopy(args) {
      const r = await copyAsset(store, {
        toProjectId: str(args && args.toProjectId),
        fromProjectId: str(args && args.fromProjectId),
        assetId: str(args && args.assetId),
      });
      return { project: r.project, asset: r.asset, existed: r.existed };
    },
    async assetGenerate(args) {
      const r = await generateAsset(store, { projectId: str(args && args.projectId), assetId: str(args && args.assetId) });
      return { project: r.project, asset: r.asset, size: r.size };
    },
    async assetTTS(args) {
      const r = await ttsAsset(store, { projectId: str(args && args.projectId), assetId: str(args && args.assetId), text: str(args && args.text) });
      return { project: r.project, asset: r.asset, same: !!r.same };
    },
    async assetFillPrompt(args) {
      const r = await fillAssetPrompt(store, { projectId: str(args && args.projectId), assetId: str(args && args.assetId), append: !!args.append, askModel });
      return { project: r.project, asset: r.asset, text: r.text };
    },
    async translatePrompt(args) {
      return translatePromptText(ctx, { text: str(args && args.text), target: str(args && args.target) });
    },
    async promptsGet() {
      const settings = await store.getSettings();
      const pub = store.publicSettings(settings);
      return {
        prompts: pub.prompts || {},
        defaults: BUILTIN_PROMPTS,
        placeholders: PROMPT_VARS,
        keys: PROMPT_KEYS,
      };
    },
    /** 画风预设（0.33）：预设组 + 内置那一组，导入小说与立项的画风下拉都用它。 */
    async stylesGet() {
      const settings = await store.getSettings();
      return { presets: stylePresetsOf(settings), defaults: BUILTIN_STYLES };
    },
    /** 整组保存画风；传空数组 = 用回内置那一组。 */
    async stylesSave(args) {
      const presets = Array.isArray(args && args.presets) ? args.presets : [];
      const settings = await store.saveSettings({ styles: { presets } });
      return { presets: stylePresetsOf(settings), defaults: BUILTIN_STYLES };
    },
    async optimizePrompt(args) {
      const settings = await store.getSettings();
      const projectId = str(args && args.projectId);
      const project = projectId ? await store.readProject(projectId) : null;
      const ep = project ? currentEpisode(project, str(args && args.episodeId)) : null;
      const shot = ep ? findShot(ep, str(args && args.shotId)) : null;
      const refCount = shot
        ? (arr(shot.refIds).length || (arr(shot.storyboardIds).length + arr(shot.assetIds).length))
        : '';
      const voiceCount = shot ? (arr(shot.voiceIds).length || (shot.voiceId ? 1 : 0)) : '';
      return optimizePromptText(ctx, {
        guideNumber: shot?.spaceRefId ? arr(shot.refIds).indexOf(shot.spaceRefId) + 1 : 0,
        text: str(args && args.text),
        settings,
        vars: {
          title: shot ? str(shot.title) : '',
          duration: shot ? num(shot.duration, 0) : '',
          aspect: shot ? (str(shot.aspect) || str(project && project.brief && project.brief.aspect)) : '',
          refs: refCount,
          voices: voiceCount,
          episode: ep ? str(ep.title) : '',
        },
      });
    },
    async assetRefDelete(args) {
      const projectId = str(args && args.projectId);
      const assetId = str(args && args.assetId);
      const file = str(args && args.file);
      if (!file) throw new Error('缺少参考图文件名');
      const before = await store.readProject(projectId);
      const had = before && before.assets.some((a) => a.id === assetId && arr(a.refFiles).some((f) => f.file === file));
      const updated = await store.mutateProject(projectId, (proj) => {
        const a = proj.assets.find((x) => x.id === assetId);
        if (!a) throw new Error('资产不存在');
        a.refFiles = arr(a.refFiles).filter((f) => f.file !== file);
        a.updatedAt = now();
      });
      if (had) await store.deleteFile(projectId, file);
      return { project: updated };
    },
    async assetDelete(args) {
      const r = await deleteAssetCascade(store, str(args && args.projectId), str(args && args.assetId));
      return { project: r.project, removed: r.removed.length };
    },
    async videoGenerate(args) {
      const projectId = str(args && args.projectId);
      const p = await store.readProject(projectId);
      if (!p) throw new Error('项目不存在');
      const ep = currentEpisode(p, str(args && args.episodeId));
      const shotId = str(args && args.shotId);
      const shot = findShot(ep, shotId);
      if (!shot) throw new Error('分镜段不存在: ' + shotId);
      const job = startJob('video', { projectId, episodeId: ep.id, targetId: shotId },
        (j) => runShotVideo(store, { projectId, episodeId: ep.id, shotId, job: j }).catch(async (e) => {
          await setShotVideoState(store, projectId, ep.id, shotId, {
            videoStatus: 'failed', videoError: String((e && e.message) || e),
          });
          throw e;
        }));
      return { job: publicJob(job) };
    },
    async videoClear(args) {
      const projectId = str(args && args.projectId);
      const p = await store.readProject(projectId);
      if (!p) throw new Error('项目不存在');
      const ep = currentEpisode(p, str(args && args.episodeId));
      const shotId = str(args && args.shotId);
      const shot = findShot(ep, shotId);
      if (!shot) throw new Error('分镜段不存在: ' + shotId);
      const file = str(shot.videoFile);
      const assetFiles = [];
      const updated = await store.mutateProject(projectId, (proj) => {
        const e = findEpisode(proj, ep.id);
        const s = e && findShot(e, shotId);
        if (s) {
          s.videoFile = '';
          s.videoMime = '';
          s.videoDuration = 0;
          s.videoAt = 0;
          s.videoStatus = 'todo';
          s.videoError = '';
        }
        // 资产库里这一段对应的「成片」卡一起删掉，避免清完视频还留一张空壳。
        proj.assets = arr(proj.assets).filter((a) => {
          const linked = a.kind === 'final' && a.shotId === shotId && a.episodeId === ep.id;
          if (linked) {
            if (a.videoFile) assetFiles.push(a.videoFile);
            if (a.imageFile) assetFiles.push(a.imageFile);
          }
          return !linked;
        });
      });
      if (file) await store.deleteFile(projectId, file);
      for (const f of assetFiles) if (f !== file) await store.deleteFile(projectId, f);
      return { project: updated, removed: !!file };
    },
    async videoBatch(args) {
      const projectId = str(args && args.projectId);
      const p = await store.readProject(projectId);
      if (!p) throw new Error('项目不存在');
      const ep = currentEpisode(p, str(args && args.episodeId));
      const shotIds = arr(args && args.shotIds).map(str).filter(Boolean);
      const job = startJob('video', { projectId, episodeId: ep.id, targetId: '' },
        (j) => runVideoBatch(store, { projectId, episodeId: ep.id, shotIds, force: !!(args && args.force), job: j }));
      return { job: publicJob(job) };
    },
    async shotTTS(args) {
      const r = await ttsShot(store, {
        projectId: str(args && args.projectId),
        episodeId: str(args && args.episodeId),
        shotId: str(args && args.shotId),
        text: str(args && args.text),
        voiceAssetId: str(args && args.voiceAssetId),
        align: args && args.align,
      });
      return { project: r.project, shot: r.shot, seconds: r.seconds, same: !!r.same };
    },
    async shotTTSBatch(args) {
      const projectId = str(args && args.projectId);
      const project = await store.readProject(projectId);
      if (!project) throw new Error('项目不存在');
      const ep = currentEpisode(project, str(args && args.episodeId));
      const wanted = arr(args && args.shotIds).map(str).filter(Boolean);
      const list = wanted.length ? ep.shots.filter((s) => wanted.includes(s.id)) : ep.shots;
      const done = [];
      const skipped = [];
      const failed = [];
      for (const shot of list) {
        const no = ep.shots.indexOf(shot) + 1;
        if (!shotSpeechText(shot)) { skipped.push({ no, reason: '无台词' }); continue; }
        if (shot.audioFile && !(args && args.force)) { skipped.push({ no, reason: '已有配音' }); continue; }
        try {
          await ttsShot(store, {
            projectId, episodeId: ep.id, shotId: shot.id, text: '',
            voiceAssetId: str(args && args.voiceAssetId), align: args && args.align,
          });
          done.push(no);
        } catch (e) {
          failed.push({ no, message: String((e && e.message) || e) });
        }
      }
      const fresh = await store.readProject(projectId);
      return { project: store.decorate(fresh), done, skipped, failed };
    },
    async clipBuild(args) {
      const projectId = str(args && args.projectId);
      const p = await store.readProject(projectId);
      if (!p) throw new Error('项目不存在');
      const ep = currentEpisode(p, str(args && args.episodeId));
      const job = startJob('clip', { projectId, episodeId: ep.id, targetId: str(args && args.clipId) },
        (j) => buildClip(store, {
          projectId, episodeId: ep.id,
          clipId: str(args && args.clipId), sceneId: str(args && args.sceneId),
          title: str(args && args.title), job: j,
        }));
      return { job: publicJob(job) };
    },
    async finalRender(args) {
      const projectId = str(args && args.projectId);
      const p = await store.readProject(projectId);
      if (!p) throw new Error('项目不存在');
      const ep = currentEpisode(p, str(args && args.episodeId));
      const job = startJob('final', { projectId, episodeId: ep.id, targetId: '' },
        (j) => renderFinal(store, {
          projectId, episodeId: ep.id,
          burnSubtitles: args && args.burnSubtitles,
          height: args && args.height, fps: args && args.fps, loudness: args && args.loudness,
          job: j,
        }));
      return { job: publicJob(job) };
    },
    async jobGet(args) {
      const job = jobs.get(str(args && args.jobId));
      if (!job) throw new Error('任务不存在或已清理: ' + str(args && args.jobId));
      return { job: publicJob(job) };
    },
    async jobsList(args) {
      const projectId = str(args && args.projectId);
      const out = [...jobs.values()]
        .filter((j) => !projectId || j.projectId === projectId)
        .sort((a, b) => b.startedAt - a.startedAt)
        .map((j) => {
          const { result, ...rest } = publicJob(j);
          return Object.assign(rest, { hasResult: !!result });
        });
      return { jobs: out };
    },
    async timeline(args) {
      const p = await store.readProject(str(args && args.projectId));
      if (!p) throw new Error('项目不存在');
      const ep = currentEpisode(p, str(args && args.episodeId));
      return { plan: timelinePlan(ep), text: timelineText(p, ep) };
    },
    async renderTools() {
      const settings = await store.getSettings();
      return { tools: await checkTools(settings.render), settings: store.publicSettings(settings) };
    },
    async exportText(args) {
      const p = await store.readProject(str(args && args.projectId));
      if (!p) throw new Error('项目不存在');
      const ep = currentEpisode(p, str(args && args.episodeId));
      return { text: buildExportText(p, ep) };
    },
  };

  // ---------- 路由 ----------
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: API_BASE + '/rpc',
    async handler(req, res) {
      try {
        if (req.method !== 'POST') { sendJson(res, 405, { error: '仅接受 POST' }); return; }
        const raw = await readBody(req, 32 * 1024 * 1024);
        const body = JSON.parse(raw.toString('utf8') || '{}');
        const method = str(body.method);
        if (!Object.hasOwn(methods, method)) throw new Error('未知操作: ' + method);
        const result = await methods[method](body.args || {});
        sendJson(res, 200, result);
      } catch (e) {
        sendJson(res, 400, { error: String((e && e.message) || e) });
      }
    },
  }), 'sdp: rpc route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: API_BASE + '/upload',
    async handler(req, res) {
      try {
        if (req.method !== 'POST') { sendJson(res, 405, { error: '仅接受 POST' }); return; }
        const u = new URL(req.url, 'http://localhost');
        const projectId = str(u.searchParams.get('projectId'));
        const assetId = str(u.searchParams.get('assetId'));
        const kindRaw = str(u.searchParams.get('kind'));
        const kind = kindRaw === 'audio' ? 'audio' : kindRaw === 'ref' ? 'ref' : 'image';
        const project = await store.readProject(projectId);
        if (!project) throw new Error('项目不存在');
        if (!project.assets.some((a) => a.id === assetId)) throw new Error('资产不存在，请先创建资产卡');
        const data = await readBody(req, 80 * 1024 * 1024);
        if (!data.length) throw new Error('空文件');
        const mime = str(u.searchParams.get('mime')) || (req.headers['content-type'] || '').split(';')[0]
          || (kind === 'audio' ? 'audio/mpeg' : 'image/png');
        if (kind === 'ref') {
          // 参考图：独立文件，挂到 asset.refFiles，不覆盖主图
          if (!/^image\//i.test(mime)) throw new Error('参考图必须是图片');
          const prevRefs = arr((project.assets.find((a) => a.id === assetId) || {}).refFiles);
          if (prevRefs.length >= 4) throw new Error('最多 4 张参考图，先移除一张');
          const putRef = await store.putRefFile(projectId, assetId, data, mime);
          const name = str(u.searchParams.get('name')).slice(0, 120);
          const updated = await store.mutateProject(projectId, (p) => {
            const a = p.assets.find((x) => x.id === assetId);
            if (!a) return;
            a.refFiles = arr(a.refFiles).concat([{ file: putRef.file, mime: putRef.mime, name }]).slice(0, 4);
            a.updatedAt = now();
          });
          sendJson(res, 200, { ok: true, project: updated, asset: updated.assets.find((a) => a.id === assetId) });
          return;
        }
        const put = await store.putFile(projectId, assetId, kind, data, mime);
        const old = project.assets.find((a) => a.id === assetId);
        const updated = await store.mutateProject(projectId, (p) => {
          const a = p.assets.find((x) => x.id === assetId);
          if (!a) return;
          if (kind === 'audio') { a.audioFile = put.file; a.audioMime = put.mime; a.audioAt = now(); }
          else {
            a.imageFile = put.file; a.imageMime = put.mime; a.imageAt = now();
            a.origin = a.origin === 'copied' ? 'copied' : 'upload';
            a.status = a.status === 'accepted' ? 'accepted' : 'done';
          }
          a.updatedAt = now();
        });
        if (old) {
          const prev = kind === 'audio' ? old.audioFile : old.imageFile;
          if (prev && prev !== put.file) await store.deleteFile(projectId, prev);
        }
        const asset = updated.assets.find((a) => a.id === assetId);
        sendJson(res, 200, { ok: true, project: updated, asset });
      } catch (e) {
        sendJson(res, 400, { error: String((e && e.message) || e) });
      }
    },
  }), 'sdp: upload route');

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: API_BASE + '/file',
    async handler(req, res) {
      try {
        if (req.method !== 'GET' && req.method !== 'HEAD') { res.statusCode = 405; res.end('仅接受 GET'); return; }
        const u = new URL(req.url, 'http://localhost');
        const projectId = str(u.searchParams.get('projectId'));
        const file = str(u.searchParams.get('file'));
        const r = await store.readFile(projectId, file);
        res.statusCode = 200;
        res.setHeader('content-type', r.mime);
        res.setHeader('content-length', r.data.length);
        res.setHeader('cache-control', 'private, no-store');
        if (req.method === 'HEAD') { res.end(); return; }
        res.end(r.data);
      } catch (e) {
        res.statusCode = 404;
        res.end('not found');
      }
    },
  }), 'sdp: file route');

  // ---------- 会话工具 ----------
  const out = (extra) => ({
    schema: {
      type: 'object',
      properties: Object.assign({ ok: { type: 'boolean' }, text: { type: 'string' } }, extra || {}),
      required: ['ok', 'text'],
      additionalProperties: true,
    },
    render: (args, value) => [{ type: 'text', text: String((value && value.text) || '') }],
  });
  const FAIL = (e) => ({ ok: false, text: '❌ ' + String((e && e.message) || e) });
  const assetProps = {
    kind: { type: 'string', enum: ['character', 'scene', 'prop', 'storyboard', 'voice', 'variant', 'angle', 'other'], description: '资产类型；variant = 变体卡（场景角度 / 道具角度与状态，必须带 parentId；angle 是旧名，仍接受）' },
    parentId: { type: 'string', description: '变体卡所属的主卡 id（场景 / 道具 / 角色；传了它即按变体卡创建）' },
    name: { type: 'string' },
    desc: { type: 'string', description: '变体卡的机位 / 状态说明（一般不用手填；场景机位卡会自动写入，补提示词时当上下文）' },
    aspect: { type: 'string', description: '画幅比例，如 9:16 / 16:9 / 1:1；缺省跟随项目立项画幅' },
    refId: { type: 'string', description: '绑定到设定集条目 id（可空）' },
    prompt: { type: 'string' },
    negative: { type: 'string' },
    status: { type: 'string', enum: ['todo', 'done', 'accepted'] },
    voice: { type: 'string', description: 'TTS 音色（voice 卡用）' },
    gender: { type: 'string', enum: ['', 'male', 'female', 'neutral'], description: '声音卡性别（voice 卡用）' },
    ttsText: { type: 'string', description: '试听文本' },
    refIds: { type: 'array', items: { type: 'string' }, description: '参考图资产 id 列表（最多 4 张，生成时作为 /images/edits 输入）' },
  };

  const TOOLS = [
    {
      name: 'sdp_list_projects',
      description: '列出短剧流水线项目（项目级共享设定/资产 + 每集独立剧本/分镜/片段/成片）。关键词可选。',
      parameters: { type: 'object', properties: { keyword: { type: 'string' } }, additionalProperties: false },
      output: out({ count: { type: 'integer' } }),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const list = await store.listProjects();
          const kw = str(args && args.keyword).toLowerCase();
          const rows = list.filter((p) => !kw || p.name.toLowerCase().includes(kw));
          const text = rows.length
            ? rows.map((p) => '- 《' + p.name + '》 id=' + p.id + ' · ' + p.episodeCount + ' 集 · ' + p.assetCount + ' 资产'
              + (p.novelTitle ? ' · 小说《' + p.novelTitle + '》' + p.chapterCount + '章' : '') + ' · rev=' + p.rev).join('\n')
            : '还没有项目。用 sdp_create_project 创建。';
          return { ok: true, text, count: rows.length };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_create_project',
      description: '创建短剧项目（项目级：立项、设定集、资产库；自动带第 1 集）。先用 sdp_list_projects 查重。',
      parameters: {
        type: 'object',
        properties: { name: { type: 'string' }, logline: { type: 'string' }, genre: { type: 'string' }, aspect: { type: 'string' } },
        required: ['name'], additionalProperties: false,
      },
      output: out({ projectId: { type: 'string' } }),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const project = await store.createProject(str(args && args.name));
          if (args && (args.logline || args.genre || args.aspect)) {
            await store.mutateProject(project.id, (p) => {
              if (args.logline) p.brief.logline = str(args.logline);
              if (args.genre) p.brief.genre = str(args.genre);
              if (args.aspect) p.brief.aspect = str(args.aspect);
            });
          }
          return { ok: true, projectId: project.id, text: '✅ 已创建《' + project.name + '》 id=' + project.id + '。项目级内容用 sdp_update_project；每集内容用 sdp_update_episode。' };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_get_project',
      description: '读一个项目的项目级内容（剧本 / 立项 / 设定集 / 资产库 / 集清单 / 小说章节）。写之前先读，拿到条目 id。整本剧本较长时正文只给节选，要全文用 sdp_get_screenplay。',
      parameters: { type: 'object', properties: { projectId: { type: 'string' } }, required: ['projectId'], additionalProperties: false },
      output: out({ projectId: { type: 'string' }, rev: { type: 'integer' } }),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const p = await store.readProject(str(args && args.projectId));
          if (!p) throw new Error('项目不存在');
          return { ok: true, projectId: p.id, rev: p.rev, text: projectText(p) };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_get_episode',
      description: '读某一集的完整内容：分场剧本正文、分镜段（含镜头 id / 时长 / 比例 / 分辨率 / 提示词正文 / 参考图顺序 / 参考音色 / 生成产物）、片段、成片。',
      parameters: {
        type: 'object', properties: { projectId: { type: 'string' }, episodeId: { type: 'string' } },
        required: ['projectId'], additionalProperties: false,
      },
      output: out({ episodeId: { type: 'string' } }),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const p = await store.readProject(str(args && args.projectId));
          if (!p) throw new Error('项目不存在');
          const ep = currentEpisode(p, str(args && args.episodeId));
          return { ok: true, episodeId: ep.id, text: episodeText(p, ep) };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_get_screenplay',
      description: '读整本剧本（Markdown）。传 episodeId 只读那一集的分节（## 第N集），不传读全文。剧本是 0.39 新增的项目级内容：小说导入后按「提示词设置 → 整本剧本」生成，立项 / 设定集 / 资产库 / 分场剧本都从它来。',
      parameters: {
        type: 'object', properties: { projectId: { type: 'string' }, episodeId: { type: 'string' } },
        required: ['projectId'], additionalProperties: false,
      },
      output: out({ chars: { type: 'integer' } }),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const p = await store.readProject(str(args && args.projectId));
          if (!p) throw new Error('项目不存在');
          const text = screenplayText(p);
          if (!text) throw new Error('这个项目还没有剧本：先 sdp_autofill stages=["screenplay"]，或在「剧本」页点生成');
          const episodeId = str(args && args.episodeId);
          if (episodeId) {
            const ep = currentEpisode(p, episodeId);
            const idx = arr(p.episodes).findIndex((x) => x.id === ep.id);
            const no = ep.chapterIndex != null ? num(ep.chapterIndex, 0) : idx + 1;
            const section = splitScreenplay(text).sections.find((s) => s.no === no);
            if (!section) throw new Error('剧本里没有第 ' + no + ' 集的分节');
            return {
              ok: true, chars: section.body.replace(/\s+/g, '').length,
              text: '## 第' + no + '集' + (section.title ? ' · ' + section.title : '') + '\n\n' + section.body,
            };
          }
          return { ok: true, chars: screenplayChars(p), text };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_update_project',
      description: '更新项目级内容（剧本 / 立项 / 设定集）。设定集数组按 id 或同名更新，不传的条目保留；新增条目不写 id。要删条目用 removeBible 传 id。注意「画风」就是设定集的视觉总锚 bible.styleAnchor，只有这一个字段，没有独立的 brief 画风。screenplay.text 会整份替换剧本（Markdown，保留 `## 第N集` 与 `### 第N场` 两级标题；分场剧本按这两级标题对齐）。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          name: { type: 'string' },
          screenplay: {
            type: 'object',
            properties: {
              text: { type: 'string', description: '整本剧本 Markdown（整份替换）；两级标题：## 第N集 · 标题 / ### 第N场 时间·地点' },
              title: { type: 'string' },
            },
            additionalProperties: false,
          },
          brief: {
            type: 'object',
            properties: {
              logline: { type: 'string' }, genre: { type: 'string' }, audience: { type: 'string' },
              tone: { type: 'string' }, notes: { type: 'string' }, aspect: { type: 'string' },
              targetDuration: { type: 'number' },
            },
            additionalProperties: false,
          },
          bible: {
            type: 'object',
            properties: {
              worldview: { type: 'string' }, styleAnchor: { type: 'string', description: '视觉总锚，也就是立项里的「画风」：色调 / 光线 / 质感 / 镜头语言' },
              characters: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, desc: { type: 'string' } }, additionalProperties: false } },
              scenes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, desc: { type: 'string' } }, additionalProperties: false } },
              props: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, desc: { type: 'string' } }, additionalProperties: false } },
              voices: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, desc: { type: 'string' } }, additionalProperties: false } },
            },
            additionalProperties: false,
          },
          removeBible: {
            type: 'object',
            properties: {
              characters: { type: 'array', items: { type: 'string' } },
              scenes: { type: 'array', items: { type: 'string' } },
              props: { type: 'array', items: { type: 'string' } },
              voices: { type: 'array', items: { type: 'string' } },
            },
            additionalProperties: false,
          },
        },
        required: ['projectId'], additionalProperties: false,
      },
      output: out({ rev: { type: 'integer' } }),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const id = str(args && args.projectId);
          const updated = await store.mutateProject(id, (p) => {
            if (args.name != null) p.name = str(args.name);
            if (args.screenplay && typeof args.screenplay === 'object') {
              const text = args.screenplay.text;
              if (text != null) {
                p.screenplay = Object.assign({}, p.screenplay, {
                  title: args.screenplay.title != null ? str(args.screenplay.title) : p.name,
                  text: str(text),
                  source: 'manual',
                  updatedAt: now(),
                });
              } else if (args.screenplay.title != null) {
                p.screenplay.title = str(args.screenplay.title);
                p.screenplay.updatedAt = now();
              }
            }
            if (args.brief && typeof args.brief === 'object') {
              ['logline', 'genre', 'audience', 'tone', 'notes', 'aspect'].forEach((k) => {
                if (args.brief[k] != null) p.brief[k] = str(args.brief[k]);
              });
              if (args.brief.targetDuration != null) p.brief.targetDuration = Math.max(0, num(args.brief.targetDuration, 0));
            }
            if (args.bible && typeof args.bible === 'object') {
              if (args.bible.worldview != null) p.bible.worldview = str(args.bible.worldview);
              if (args.bible.styleAnchor != null) p.bible.styleAnchor = str(args.bible.styleAnchor);
              Object.entries(BIBLE_LISTS).forEach(([kind, listKey]) => {
                const incoming = args.bible[listKey];
                if (!Array.isArray(incoming)) return;
                incoming.forEach((item) => {
                  const list = p.bible[listKey];
                  let found = item.id ? list.find((x) => x.id === item.id) : null;
                  if (!found && item.name) found = list.find((x) => x.name === item.name);
                  if (found) {
                    if (item.name != null) found.name = str(item.name);
                    if (item.desc != null) found.desc = str(item.desc);
                  } else {
                    list.push({ id: str(item.id) || uid(kind.slice(0, 2)), name: str(item.name), desc: str(item.desc) });
                  }
                });
              });
            }
            if (args.removeBible && typeof args.removeBible === 'object') {
              Object.entries(BIBLE_LISTS).forEach(([kind, listKey]) => {
                const ids = arr(args.removeBible[listKey]).map(str);
                if (!ids.length) return;
                p.bible[listKey] = p.bible[listKey].filter((x) => !ids.includes(x.id));
              });
            }
          });
          return { ok: true, rev: updated.rev, text: '✅ 项目已更新（rev=' + updated.rev + '）\n' + projectText(updated) };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_update_episode',
      description: '更新某一集：标题 / 章节号 / 阶段 / 分场剧本 / 分镜段 / 成片（0.14 起无「生成片段」阶段，clips 为旧字段兼容保留）。script.scenes、shots 是整组替换（先 sdp_get_episode 取全再改）。分镜段：aspect 空 = 跟随立项画幅；resolution 480/720/768/1080（默认 768）；refIds 是参考图顺序（最多 9 张，<Picture N> 按它编号）；voiceIds 最多 3 个（<Audio N>）；videoPrompt 就是提示词正文（唯一来源，整段原样发给视频模型）。旧字段 assetIds/storyboardIds/voiceId 仍接受，会合入 refIds/voiceIds；旧版的 six / compose / rawPrompt 字段不再支持。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          episodeId: { type: 'string' },
          title: { type: 'string' },
          chapterIndex: { type: 'number' },
          stage: { type: 'string', enum: STAGE_IDS },
          script: {
            type: 'object',
            properties: { scenes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, heading: { type: 'string' }, body: { type: 'string' } }, additionalProperties: false } } },
            additionalProperties: false,
          },
          shots: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' }, sceneId: { type: 'string' },
                title: { type: 'string', description: '段标题（导入时来自文件名/清单；只读展示）' },
                duration: { type: 'number' },
                aspect: { type: 'string', enum: [''].concat(SHOT_RATIOS), description: '比例；空 = 跟随立项/设定集画幅' },
                resolution: { type: 'number', enum: SHOT_RESOLUTIONS, description: '分辨率档位（短边像素），默认 768' },
                size: { type: 'string' }, camera: { type: 'string' }, note: { type: 'string' },
                dialogue: { type: 'string' },
                refIds: { type: 'array', items: { type: 'string' }, maxItems: MAX_SHOT_REFS, description: '参考图资产 id，按 <Picture N> 顺序；最多 9 张' },
                assetIds: { type: 'array', items: { type: 'string' }, description: '旧字段：参考图中的普通资产（会合入 refIds）' },
                storyboardIds: { type: 'array', items: { type: 'string' }, description: '旧字段：参考图中的分镜资产（会合入 refIds）' },
                videoPrompt: { type: 'string', description: '提示词正文（唯一来源，整段原样发给视频模型；台词写在 <d>…</d>，参考图写 <Picture N>）' },
                voiceIds: { type: 'array', items: { type: 'string' }, maxItems: MAX_SHOT_VOICES, description: '参考音色资产 id，最多 3 个，按 <Audio N> 顺序' },
                voiceId: { type: 'string', description: '旧字段：单个音色/参考音色 id（会合入 voiceIds）' },
              },
              additionalProperties: false,
            },
          },
          clips: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' }, title: { type: 'string' }, url: { type: 'string' },
                duration: { type: 'number' }, shotIds: { type: 'array', items: { type: 'string' } },
                status: { type: 'string', enum: ['todo', 'done', 'accepted'] },
              },
              additionalProperties: false,
            },
          },
          final: {
            type: 'object',
            properties: {
              url: { type: 'string' }, note: { type: 'string' }, delivered: { type: 'boolean' },
              checks: { type: 'object', properties: { sound: { type: 'boolean' }, color: { type: 'boolean' }, subtitle: { type: 'boolean' }, loudness: { type: 'boolean' } }, additionalProperties: false },
            },
            additionalProperties: false,
          },
        },
        required: ['projectId'], additionalProperties: false,
      },
      output: out({ episodeId: { type: 'string' }, rev: { type: 'integer' } }),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const p = await store.readProject(str(args && args.projectId));
          if (!p) throw new Error('项目不存在');
          const ep = currentEpisode(p, str(args && args.episodeId));
          const updated = await store.mutateProject(p.id, (proj) => {
            const target = findEpisode(proj, ep.id);
            if (!target) return;
            if (args.title != null) target.title = str(args.title);
            if (args.chapterIndex != null) target.chapterIndex = Number.isFinite(Number(args.chapterIndex)) ? Number(args.chapterIndex) : null;
            if (args.stage && STAGE_IDS.includes(args.stage)) target.stage = args.stage;
            if (args.script && Array.isArray(args.script.scenes)) {
              target.script.scenes = args.script.scenes.map((s, i) => ({
                id: str(s.id) || uid('sc'), heading: str(s.heading), body: str(s.body), no: i + 1,
              }));
            }
            if (Array.isArray(args.shots)) {
              const prev = new Map(target.shots.map((s) => [s.id, s]));
              target.shots = args.shots.map((s, i) => {
                const old = prev.get(str(s.id)) || null;
                const legacyRefs = (s.storyboardIds != null || s.assetIds != null)
                  ? [...new Set(arr(s.storyboardIds).concat(arr(s.assetIds)).map(str).filter(Boolean))]
                  : (old ? arr(old.refIds) : []);
                const refIds = s.refIds != null
                  ? [...new Set(arr(s.refIds).map(str).filter(Boolean))]
                  : legacyRefs;
                const legacyVoices = s.voiceId != null ? [str(s.voiceId)].filter(Boolean) : (old ? arr(old.voiceIds) : []);
                const voiceIds = s.voiceIds != null
                  ? [...new Set(arr(s.voiceIds).map(str).filter(Boolean))]
                  : legacyVoices;
                const aspect = s.aspect != null
                  ? (SHOT_RATIOS.indexOf(str(s.aspect)) >= 0 ? str(s.aspect) : '')
                  : (old ? str(old.aspect) : '');
                const resolution = s.resolution != null
                  ? (SHOT_RESOLUTIONS.indexOf(num(s.resolution, SHOT_RESOLUTION_DEFAULT)) >= 0 ? num(s.resolution, SHOT_RESOLUTION_DEFAULT) : SHOT_RESOLUTION_DEFAULT)
                  : (old ? num(old.resolution, SHOT_RESOLUTION_DEFAULT) : SHOT_RESOLUTION_DEFAULT);
                return {
                  id: str(s.id) || uid('sh'), no: i + 1, sceneId: str(s.sceneId), title: str(s.title),
                  duration: Math.max(0, num(s.duration, 6)), aspect, resolution,
                  size: str(s.size) || '近景', camera: str(s.camera),
                  note: str(s.note), dialogue: str(s.dialogue),
                  refIds, assetIds: refIds.filter((id) => !arr(s.storyboardIds).includes(id)),
                  storyboardIds: refIds.filter((id) => arr(s.storyboardIds).includes(id)),
                  videoPrompt: s.videoPrompt != null ? str(s.videoPrompt) : (old ? old.videoPrompt : ''),
                  voiceIds,
                  voiceId: voiceIds[0] || (s.voiceIds == null && s.voiceId != null ? str(s.voiceId) : ''),
                  // 生成产物由生成工具维护：整组替换分镜时保留原段已生成的文件
                  videoFile: old ? old.videoFile : '',
                  videoMime: old ? old.videoMime : '',
                  videoStatus: old ? old.videoStatus : 'todo',
                  videoError: old ? old.videoError : '',
                  videoDuration: old ? old.videoDuration : 0,
                  videoAt: old ? old.videoAt : 0,
                  audioFile: old ? old.audioFile : '',
                  audioMime: old ? old.audioMime : '',
                  audioSeconds: old ? old.audioSeconds : 0,
                  audioText: old ? old.audioText : '',
                  createdAt: old ? old.createdAt : now(),
                };
              });
            }
            if (Array.isArray(args.clips)) {
              const prevClips = new Map(target.clips.map((c) => [c.id, c]));
              target.clips = args.clips.map((c, i) => {
                const old = prevClips.get(str(c.id)) || null;
                return {
                  id: str(c.id) || uid('cl'), title: str(c.title) || '片段 ' + (i + 1), url: str(c.url),
                  duration: Math.max(0, num(c.duration, 0)), shotIds: arr(c.shotIds).map(str),
                  status: ['todo', 'done', 'accepted'].includes(c.status) ? c.status : 'todo',
                  file: old ? old.file : '', mime: old ? old.mime : '',
                  source: old ? old.source : 'external',
                  renderedAt: old ? old.renderedAt : 0,
                  createdAt: old ? old.createdAt : now(),
                };
              });
            }
            if (args.final && typeof args.final === 'object') {
              if (args.final.url != null) target.final.url = str(args.final.url);
              if (args.final.note != null) target.final.note = str(args.final.note);
              if (args.final.delivered != null) target.final.delivered = !!args.final.delivered;
              if (args.final.checks && typeof args.final.checks === 'object') {
                ['sound', 'color', 'subtitle', 'loudness'].forEach((k) => {
                  if (args.final.checks[k] != null) target.final.checks[k] = !!args.final.checks[k];
                });
              }
            }
          });
          const saved = findEpisode(updated, ep.id);
          return { ok: true, episodeId: ep.id, rev: updated.rev, text: '✅ 已更新 ' + saved.title + '（rev=' + updated.rev + '）\n' + episodeText(updated, saved) };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_manage_episodes',
      description: '管理集：create（新建空集）、delete、reorder（order 传集的 id 数组）、fromChapter（按小说章节建集，chapterIndex 从 1 起）。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          action: { type: 'string', enum: ['create', 'delete', 'reorder', 'fromChapter'] },
          episodeId: { type: 'string' },
          title: { type: 'string' },
          chapterIndex: { type: 'number' },
          order: { type: 'array', items: { type: 'string' } },
        },
        required: ['projectId', 'action'], additionalProperties: false,
      },
      output: out({ episodeId: { type: 'string' }, rev: { type: 'integer' } }),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const id = str(args && args.projectId);
          const action = str(args && args.action);
          let createdId = '';
          const updated = await store.mutateProject(id, (p) => {
            if (action === 'create') {
              const ep = emptyEpisode(str(args.title) || '第' + (p.episodes.length + 1) + '集', p.episodes.length + 1);
              p.episodes.push(ep);
              createdId = ep.id;
            } else if (action === 'delete') {
              p.episodes = p.episodes.filter((e) => e.id !== str(args.episodeId));
              if (!p.episodes.length) p.episodes.push(emptyEpisode('第1集', 1));
            } else if (action === 'reorder') {
              const order = arr(args.order).map(str);
              p.episodes.sort((a, b) => {
                const ia = order.indexOf(a.id);
                const ib = order.indexOf(b.id);
                return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
              });
            } else if (action === 'fromChapter') {
              if (!p.novel) throw new Error('还没有导入小说');
              const idx = num(args.chapterIndex, 1);
              const ch = p.novel.chapters.find((c) => c.index === idx);
              if (!ch) throw new Error('章节不存在: ' + idx);
              const existing = p.episodes.find((e) => e.chapterIndex === idx);
              if (existing) { createdId = existing.id; return; }
              const ep = emptyEpisode(ch.title, p.episodes.length + 1);
              ep.chapterIndex = idx;
              ep.title = ch.title;
              ep.script.scenes = [{ id: uid('sc'), heading: ch.title, body: ch.text, no: 1 }];
              p.episodes.push(ep);
              createdId = ep.id;
            }
          });
          return { ok: true, episodeId: createdId, rev: updated.rev, text: '✅ 已' + action + '（rev=' + updated.rev + '）\n' + projectText(updated) };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_assets',
      description: '项目级资产库操作。action=list/add/update/sync/import/generate/tts/fillPrompt/delete。kind 支持 character/scene/prop/storyboard/voice/variant/other；storyboard 是分镜资产，可被分镜段 refIds 引用（旧字段 storyboardIds 仍兼容）。variant = 变体卡：必须带 asset.parentId（场景卡 = 角度素材；道具卡 = 角度 / 状态；角色卡 = 表情 / 造型），不进资产库主列表、不占「图N」编号与资产闸门，编号按父卡 角N（场景）/ 变N（道具 / 角色）；删除主卡会连带删掉它的变体卡。import 会连同提示词与附件一起从另一个项目复制（一对一）；generate 用已配置的生图接口；tts 用已配置的语音接口；fillPrompt 用 DSH 默认模型按 H3 规范补提示词（没有默认模型时回落到设置里的识图接口）；给场景卡 fillPrompt 时如果这张场景还没有变体卡，会固定建 3 张标准机位卡：平视图（主图）、对向反向平视回望图（主图 + 平视图）、90°垂直正俯上帝视角（前三张），无需 DSH 模型；旧版 5 张机位会自动升级。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          action: { type: 'string', enum: ['list', 'add', 'update', 'sync', 'import', 'generate', 'tts', 'fillPrompt', 'delete'] },
          assetId: { type: 'string' },
          fromProjectId: { type: 'string' },
          append: { type: 'boolean' },
          text: { type: 'string' },
          asset: { type: 'object', properties: assetProps, additionalProperties: false },
        },
        required: ['projectId', 'action'], additionalProperties: false,
      },
      output: out({ assetId: { type: 'string' }, rev: { type: 'integer' } }),
      timeoutMs: 180000,
      async execute(args) {
        try {
          const projectId = str(args && args.projectId);
          const action = str(args && args.action);
          const project = await store.readProject(projectId);
          if (!project) throw new Error('项目不存在');
          if (action === 'list') {
            const codes = assetCodeMap(project.assets);
            const text = project.assets.length
              ? project.assets.map((a) => '[' + (codes[a.id] || '?') + '] ' + a.kind + ' ' + assetTitle(project, a) + ' id=' + a.id
                + ' status=' + a.status + (a.gender ? ' gender=' + VOICE_GENDER_LABEL[a.gender] : '') + (a.imageFile ? ' image=有' : '') + (a.audioFile ? ' audio=有' : '')
                + (arr(a.refIds).length + arr(a.refFiles).length ? ' refs=' + (arr(a.refIds).length + arr(a.refFiles).length) : '')
                + (a.parentId ? ' variant-of=' + a.parentId : '')
                + (a.source ? ' source=' + a.source.projectName : '') + '\n  prompt: ' + a.prompt).join('\n')
              : '资产库为空。';
            return { ok: true, text, rev: project.rev };
          }
          if (action === 'import') {
            const r = await copyAsset(store, {
              toProjectId: projectId, fromProjectId: str(args.fromProjectId), assetId: str(args.assetId),
            });
            return {
              ok: true, assetId: r.asset ? r.asset.id : '', rev: r.project.rev,
              text: (r.existed ? '♻️ 该项目已有这张卡的副本：' : '✅ 已连同提示词与附件复制资产：')
                + (r.asset ? assetTitle(r.project, r.asset) + ' id=' + r.asset.id : '') + '\n' + projectText(r.project),
            };
          }
          if (action === 'generate') {
            const r = await generateAsset(store, { projectId, assetId: str(args.assetId) });
            return { ok: true, assetId: str(args.assetId), rev: r.project.rev, text: '✅ 已生成图片（' + r.size + '），资产 id=' + args.assetId };
          }
          if (action === 'tts') {
            const r = await ttsAsset(store, { projectId, assetId: str(args.assetId), text: str(args.text) });
            return {
              ok: true, assetId: str(args.assetId), rev: r.project.rev, same: !!r.same,
              text: r.same
                ? '⚠️ 与上一版逐字节相同（试听文本 / 音色 / 音色提示词都没变，TTS 后端会命中缓存）；改「音色提示词」或换「音色」再生成，文件未变：' + (r.asset && r.asset.audioFile)
                : '✅ 已生成语音，资产 id=' + args.assetId,
            };
          }
          if (action === 'fillPrompt') {
            const r = await fillAssetPrompt(store, { projectId, assetId: str(args.assetId), append: !!args.append, askModel });
            return {
              ok: true, assetId: str(args.assetId), rev: r.project.rev,
              text: '✅ 已补提示词（' + (r.usedImage ? '依据图片识别' : (r.hadImage ? '依据设定集，默认模型不支持图片' : '依据设定集')) + '）：\n' + r.text
                + (r.angleAdded ? '\n场景机位：已建 ' + r.angleAdded + ' 张标准机位卡（平视图 / 对向反向平视回望图 / 90°垂直正俯上帝视角），可在场景卡的「变体」弹窗里看。' : '')
                + (r.angleUpgraded ? '\n场景机位：旧 5 张机位卡已升级为新的 3 张标准机位'
                  + (r.angleRemoved ? '，清理了 ' + r.angleRemoved + ' 张多余机位（侧向 / 越肩）' : '') + '。' : ''),
            };
          }
          if (action === 'sync') {
            let added = 0;
            const updated = await store.mutateProject(projectId, (p) => { added = syncAssets(p); });
            return { ok: true, rev: updated.rev, text: '✅ 已补齐 ' + added + ' 张资产卡。\n' + projectText(updated) };
          }
          if (action === 'delete') {
            const r = await deleteAssetCascade(store, projectId, str(args.assetId));
            const extra = r.removed.length > 1 ? '（连同 ' + (r.removed.length - 1) + ' 张角度卡）' : '';
            return { ok: true, rev: r.project.rev, text: '✅ 已删除资产 ' + str(args.assetId) + extra };
          }
          // add / update
          const patch = (args.asset && typeof args.asset === 'object') ? args.asset : {};
          if (action === 'add') {
            const parentId = str(patch.parentId);
            const wantsVariant = patch.kind === 'variant' || patch.kind === 'angle' || !!parentId;
            if (wantsVariant && !parentId) throw new Error('变体卡需要 parentId（主场景 / 道具资产 id）');
            if (!parentId && !patch.kind) throw new Error('add 需要 asset.kind');
            const parentAsset = parentId ? project.assets.find((a) => a.id === parentId) : null;
            if (parentId && !parentAsset) throw new Error('父卡不存在: ' + parentId);
            if (parentId && ['scene', 'prop', 'character'].indexOf(parentAsset.kind) < 0) {
              throw new Error('变体卡的父卡必须是场景 / 道具 / 角色，当前是 ' + parentAsset.kind);
            }
            const parentName = parentAsset ? assetTitle(project, parentAsset) : '';
            const suffix = parentAsset && parentAsset.kind === 'scene' ? ' · 角度' : ' · 变体';
            const id = uid('as');
            const updated = await store.mutateProject(projectId, (p) => {
              p.assets.push({
                id, kind: parentId ? 'variant' : patch.kind, parentId,
                name: str(patch.name) || (parentId ? (parentName + suffix) : ''),
                desc: str(patch.desc),
                aspect: str(patch.aspect) || (parentAsset && parentAsset.aspect) || p.brief.aspect,
                refId: str(patch.refId), prompt: str(patch.prompt),
                negative: str(patch.negative), status: patch.status || 'todo', origin: 'manual',
                imageFile: '', imageMime: '', audioFile: '', audioMime: '',
                voice: str(patch.voice), ttsText: str(patch.ttsText), gender: str(patch.gender),
                refIds: arr(patch.refIds).map(str).filter(Boolean), source: null,
                createdAt: now(), updatedAt: now(),
              });
            });
            return { ok: true, assetId: id, rev: updated.rev, text: '✅ 已新增资产卡 id=' + id + '\n' + projectText(updated) };
          }
          const assetId = str(args.assetId);
          if (!assetId) throw new Error('update 需要 assetId');
          const updated = await store.mutateProject(projectId, (p) => {
            const a = p.assets.find((x) => x.id === assetId);
            if (!a) throw new Error('资产不存在');
            ['kind', 'name', 'desc', 'aspect', 'refId', 'prompt', 'negative', 'status', 'voice', 'ttsText', 'gender'].forEach((k) => {
              if (patch[k] != null) a[k] = str(patch[k]);
            });
            if (patch.parentId != null) {
              a.parentId = str(patch.parentId);
              if (a.parentId) a.kind = 'variant';
            }
            if (Array.isArray(patch.refIds)) a.refIds = patch.refIds.map(str).filter(Boolean);
            a.updatedAt = now();
          });
          return { ok: true, assetId, rev: updated.rev, text: '✅ 已更新资产 id=' + assetId + '\n' + projectText(updated) };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_import_novel',
      description: '导入小说全文，按「第N章 / Chapter N」分章；默认每一章建一集。导入后按「提示词设置」跑完整条流水线：剧本 → 立项 → 设定集 → 资产库 → 分场剧本 → 分镜 → 分镜完善（默认七步全跑；stages 传数组就只跑其中几步，stages=[] 只导入不生成）。剧本阶段把整本小说改写成 Markdown 剧本（## 第N集 / ### 第N场），立项 / 设定集读它，资产库从设定集建卡，分场剧本直接从剧本拆成结构化的场（正文、场数照抄剧本，不再二次改写，也不调模型），分镜按「分镜」模板把每个分场拆成多个镜头（段内可切镜，每段最多11秒）。可选传画风（styleId，或直接给 style 描述；写进设定集的视觉总锚，也就是立项里的「画风」）与画幅（aspect）。默认等流水线跑完返回；wait:false 只排队并返回 jobId。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' }, text: { type: 'string' }, title: { type: 'string' },
          createEpisodes: { type: 'boolean' },
          styleId: { type: 'string', description: '画风预设 id（提示词设置 → 画风）；选中后写进设定集视觉总锚 bible.styleAnchor' },
          style: { type: 'string', description: '直接给一段画风描述（覆盖 styleId 的正文）' },
          aspect: { type: 'string', enum: SHOT_RATIOS, description: '交付画幅（9:16 / 16:9 / 1:1 …），写进立项' },
          stages: {
            type: 'array', items: { type: 'string', enum: AUTOFILL_STAGES },
            description: '导入后要跑的阶段；不传 = 七步全跑；[] = 只导入不生成',
          },
          episodeId: { type: 'string', description: '只处理这一集（分场剧本 / 分镜段 / 分镜完善 用）' },
          scope: { type: 'string', enum: ['all', 'first'], description: '全部集 / 只第 1 集' },
          wait: { type: 'boolean', description: '默认 true 等流水线跑完；false 立刻返回 jobId' },
          timeoutSec: { type: 'number', description: '等待上限，默认 900 秒' },
        },
        required: ['projectId', 'text'], additionalProperties: false,
      },
      output: out({ created: { type: 'integer' }, chapters: { type: 'integer' }, jobId: { type: 'string' } }),
      timeoutMs: 900000,
      async execute(args) {
        try {
          const settings = await store.getSettings();
          const preset = styleById(stylePresetsOf(settings), str(args.styleId));
          const projectId = str(args.projectId);
          const r = await store.importNovel(str(args.projectId), {
            text: str(args.text), title: str(args.title), createEpisodes: args.createEpisodes !== false,
            aspect: str(args.aspect),
            style: str(args.style).trim() || (preset ? preset.prompt : ''),
          });
          const lines = r.chapters.map((c) => '- 第' + c.index + '章 ' + c.title + '（' + c.chars + ' 字）');
          // 导入之后按顺序跑完整条流水线（剧本 → 立项 → 设定集 → 资产库 → 分场 → 分镜 → 分镜完善）。
          const wanted = args.stages === undefined ? AUTOFILL_STAGES.slice() : arr(args.stages).map(str);
          const stages = normalizeStages(wanted);
          if (!stages.length) {
            return {
              ok: true, created: r.created, chapters: r.chapters.length,
              text: '✅ 已导入 ' + r.chapters.length + ' 章，新建 ' + r.created + ' 集（未跑自动完善）：\n' + lines.join('\n') + '\n\n' + projectText(r.project),
            };
          }
          const job = startJob('autofill', { projectId, episodeId: str(args.episodeId), targetId: '' },
            (j) => runAutoFill(store, {
              projectId,
              episodeId: str(args.episodeId),
              stages,
              scope: str(args.scope) || 'all',
              askModel,
              job: j,
            }));
          const order = stages.map((s) => AUTOFILL_STAGE_LABEL[s] || s).join(' → ');
          if (args.wait === false) {
            return {
              ok: true, created: r.created, chapters: r.chapters.length, jobId: job.id,
              text: '✅ 已导入 ' + r.chapters.length + ' 章，新建 ' + r.created + ' 集；⏳ 流水线已排队（job=' + job.id + '）：' + order,
            };
          }
          const done = await waitJob(job, Math.max(1000, num(args.timeoutSec, 900)) * 1000);
          const doneLines = arr(done.result && done.result.done).map((d) => '✅ ' + d.label + '：' + d.detail);
          arr(done.result && done.result.failed).forEach((f) => doneLines.push('❌ ' + f.label + '：' + f.message));
          return {
            ok: done.status !== 'failed', created: r.created, chapters: r.chapters.length, jobId: job.id,
            text: '✅ 已导入 ' + r.chapters.length + ' 章，新建 ' + r.created + ' 集；流水线（' + order + '）：'
              + '\n' + (doneLines.length ? doneLines.join('\n') : '（' + (done.message || done.status) + '）')
              + '\n\n' + projectText(done.result ? done.result.project : r.project),
          };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_autofill',
      description: '用 DSH 文本模型 + 提示词设置，把项目自动完善一遍：剧本 / 立项 / 设定集 / 资产库 / 分场剧本 / 分镜段 / 分镜完善。stages 不传 = 七步全跑；只传其中几项（如 ["screenplay"]）就只改那几步。剧本阶段把整本小说按「提示词设置 → 整本剧本」写成一份 Markdown 剧本（## 第N集 / ### 第N场）；立项、设定集读这份剧本（并附全本集索引）；资产库从设定集建卡；分场剧本直接从剧本拆出来——正文、场数、场头都照抄剧本，不再二次改写也不调模型，改完剧本重跑一次就跟上；剧本里没有这一集的分场时才按「分场剧本」模板写；分镜段按「分镜」模板按内容生成分镜段，短场一段，段内可含多个镜头，每段总长不超过11秒；分镜完善逐段按「分镜完善」模板改写。没有小说原文的集直接把已有分场整理成剧本。资产库阶段只补文字提示词，不自动出图；场景卡还会固定补 3 张标准机位卡（平视图 / 对向反向平视回望图 / 90°垂直正俯上帝视角），旧版 5 张机位自动升级。默认等任务跑完返回；wait:false 只排队。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          episodeId: { type: 'string', description: '只处理这一集（分场剧本 / 分镜段 / 分镜完善 用）' },
          stages: {
            type: 'array', items: { type: 'string', enum: AUTOFILL_STAGES },
            description: '要完善的阶段；不传 = 全部七步',
          },
          scope: { type: 'string', enum: ['all', 'first'], description: '全部集 / 只第 1 集' },
          wait: { type: 'boolean', description: '默认 true 等完成；false 立刻返回 jobId' },
          timeoutSec: { type: 'number', description: '等待上限，默认 600 秒' },
        },
        required: ['projectId'], additionalProperties: false,
      },
      output: out({ jobId: { type: 'string' } }),
      timeoutMs: 900000,
      async execute(args) {
        try {
          const projectId = str(args.projectId);
          const project = await store.readProject(projectId);
          if (!project) throw new Error('项目不存在');
          const stages = normalizeStages(args.stages && args.stages.length ? args.stages : AUTOFILL_STAGES);
          if (!stages.length) throw new Error('没有选择要完善的阶段');
          const job = startJob('autofill', { projectId, episodeId: str(args.episodeId), targetId: '' },
            (j) => runAutoFill(store, {
              projectId,
              episodeId: str(args.episodeId),
              stages,
              scope: str(args.scope) || 'all',
              askModel,
              job: j,
            }));
          if (args.wait === false) {
            return { ok: true, jobId: job.id, text: '⏳ 已开始自动完善（job=' + job.id + '）：' + stages.map((s) => AUTOFILL_STAGE_LABEL[s]).join(' → ') };
          }
          const done = await waitJob(job, Math.max(1000, num(args.timeoutSec, 600)) * 1000);
          if (done.status === 'failed') return { ok: false, jobId: job.id, text: '❌ 自动完善失败：' + done.error };
          if (done.status === 'running') {
            return { ok: true, jobId: job.id, text: '⏳ 仍在处理（' + Math.round(num(done.progress, 0) * 100) + '%）：' + done.message + '（job=' + job.id + '）' };
          }
          const r = done.result || {};
          const lines = arr(r.done).map((d) => '✅ ' + d.label + '：' + d.detail);
          arr(r.failed).forEach((f) => lines.push('❌ ' + f.label + '：' + f.message));
          return {
            ok: true, jobId: job.id,
            text: '自动完善完成：\n' + lines.join('\n') + '\n\n' + projectText(r.project),
          };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_generate_video',
      description: '为分镜段落生成真实视频：按段调用已配置的视频接口（MiniMax H3 v2 原生协议，或 task / sora 两种 OpenAI 兼容协议），按该段的 时长/比例/分辨率/参考提示词/参考图/参考音色 组装请求，产物落盘并回填 shot.videoFile。参考提示词里写了 <d>…</d> 且 voiceIds 指向有试听音频的声音卡时，卡内音频会作为音色参考（<Audio 1..3>）随请求发出。默认等全部完成后返回；传 wait:false 只排队。先用 sdp_status 看哪些段有参考提示词。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          episodeId: { type: 'string' },
          shotIds: { type: 'array', items: { type: 'string' }, description: '只生成这些段；不传 = 全片' },
          force: { type: 'boolean', description: '已有视频也重生成' },
          wait: { type: 'boolean', description: '默认 true；false 只返回 jobId' },
          timeoutSec: { type: 'number', description: '等待上限，默认 600 秒' },
        },
        required: ['projectId'], additionalProperties: false,
      },
      output: out({ jobId: { type: 'string' }, video: { type: 'integer' } }),
      timeoutMs: 900000,
      async execute(args) {
        try {
          const projectId = str(args && args.projectId);
          const p = await store.readProject(projectId);
          if (!p) throw new Error('项目不存在');
          const ep = currentEpisode(p, str(args && args.episodeId));
          const shotIds = arr(args && args.shotIds).map(str).filter(Boolean);
          const job = startJob('video', { projectId, episodeId: ep.id, targetId: '' },
            (j) => runVideoBatch(store, { projectId, episodeId: ep.id, shotIds, force: !!(args && args.force), job: j }));
          if (args && args.wait === false) {
            return { ok: true, jobId: job.id, text: '⏳ 已排队生成视频（job=' + job.id + '）。用 jobsList/jobGet 查看进度。' };
          }
          const finished = await waitJob(job, Math.min(14 * 60 * 1000, num(args && args.timeoutSec, 600) * 1000));
          if (finished.status === 'running') {
            return { ok: true, jobId: job.id, text: jobSummary(finished) + '\n（任务仍在宿主后台运行，稍后再查）' };
          }
          if (finished.status === 'failed') return { ok: false, jobId: job.id, text: '❌ ' + finished.error };
          const fresh = await store.readProject(projectId);
          const ep2 = findEpisode(fresh, ep.id) || currentEpisode(fresh);
          const plan = timelinePlan(ep2);
          const lines = plan.shots.map((s) => '第' + s.no + '段 ' + (s.video ? '🎬 有视频 ' + s.videoDuration + ' 秒' : '⬜ 无视频')
            + (s.videoStatus === 'failed' ? '（失败：' + truncate(s.videoError, 120) + '）' : ''));
          return {
            ok: true, jobId: job.id, video: plan.counts.video,
            text: jobSummary(finished) + '\n' + jobTargetText(finished) + '\n\n' + lines.join('\n'),
          };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_shot_tts',
      description: '按分镜段生成配音（TTS）：优先从 dialogue 的 <d> 里取中文台词，没有 dialogue 时从参考提示词的 <d>…</d> 取；写回 shot.audioFile/audioSeconds，并按需把 shot.duration 对齐到配音长度。默认跳过已有配音；force 可重配（台词与音色没变时后端返回同一段音频，会如实报“未变”而不是假装重配）。提示词里已让视频模型自己出声（含 <d>…</d>）的段会跳过——那种段再配音就是两个人念同一句。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          episodeId: { type: 'string' },
          shotIds: { type: 'array', items: { type: 'string' } },
          voiceAssetId: { type: 'string', description: '声音资产 id；不传用段上 voiceIds[0] 或项目默认音色' },
          force: { type: 'boolean' },
          align: { type: 'boolean', description: '默认 true：镜头时长不短于配音 + 0.3 秒' },
        },
        required: ['projectId'], additionalProperties: false,
      },
      output: out({ done: { type: 'integer' } }),
      timeoutMs: 600000,
      async execute(args) {
        try {
          const projectId = str(args && args.projectId);
          const project = await store.readProject(projectId);
          if (!project) throw new Error('项目不存在');
          const ep = currentEpisode(project, str(args && args.episodeId));
          const wanted = arr(args && args.shotIds).map(str).filter(Boolean);
          const list = wanted.length ? ep.shots.filter((s) => wanted.includes(s.id)) : ep.shots;
          const done = [];
          const skipped = [];
          const failed = [];
          for (const shot of list) {
            const no = ep.shots.indexOf(shot) + 1;
            if (!shotSpeechText(shot)) { skipped.push('第' + no + '段（无台词）'); continue; }
            if (/<d>[\s\S]*?<\/d>/i.test(str(shot.videoPrompt))) { skipped.push('第' + no + '段（提示词已让模型自己出声）'); continue; }
            if (shot.audioFile && !(args && args.force)) { skipped.push('第' + no + '段（已有配音）'); continue; }
            try {
              const r = await ttsShot(store, {
                projectId, episodeId: ep.id, shotId: shot.id, text: '',
                voiceAssetId: str(args && args.voiceAssetId), align: args && args.align,
              });
              if (r.same) skipped.push('第' + no + '段（后端口径一致：台词与音色没变，返回同一段音频，文件未变）');
              else done.push('第' + no + '段 ' + r.seconds + ' 秒（镜头 ' + r.shot.duration + ' 秒）');
            } catch (e) {
              failed.push('第' + no + '段：' + String((e && e.message) || e));
            }
          }
          const fresh = await store.readProject(projectId);
          const plan = timelinePlan(findEpisode(fresh, ep.id));
          const text = ['✅ 配音完成 ' + done.length + ' 段，跳过 ' + skipped.length + ' 段，失败 ' + failed.length + ' 段']
            .concat(done.map((x) => '- ' + x))
            .concat(skipped.map((x) => '- 跳过 ' + x))
            .concat(failed.map((x) => '- ❌ ' + x))
            .concat(plan.warnings.length ? ['', '⚠️ 对账：'].concat(plan.warnings.slice(0, 10).map((w) => '- ' + w)) : [])
            .join('\n');
          return { ok: failed.length === 0, done: done.length, text };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_render',
      description: 'ffmpeg 合成：target=clips 按场拼片段，target=final 直接合成成片（含对白混音、字幕、响度归一），target=both 先片段后成片。默认等待完成；需要所有相关段已有视频。',
      parameters: {
        type: 'object',
        properties: {
          projectId: { type: 'string' },
          episodeId: { type: 'string' },
          target: { type: 'string', enum: ['clips', 'final', 'both'] },
          sceneIds: { type: 'array', items: { type: 'string' }, description: 'clips 模式指定场；不传 = 所有场' },
          burnSubtitles: { type: 'boolean', description: '成片是否烧字幕（默认取设置）' },
          height: { type: 'number', description: '输出高度，默认 720' },
          wait: { type: 'boolean' },
          timeoutSec: { type: 'number' },
        },
        required: ['projectId'], additionalProperties: false,
      },
      output: out({ jobId: { type: 'string' }, file: { type: 'string' } }),
      timeoutMs: 900000,
      async execute(args) {
        try {
          const projectId = str(args && args.projectId);
          const p = await store.readProject(projectId);
          if (!p) throw new Error('项目不存在');
          const ep = currentEpisode(p, str(args && args.episodeId));
          const target = ['clips', 'final', 'both'].includes(str(args && args.target)) ? str(args.target) : 'final';
          const sceneIds = arr(args && args.sceneIds).map(str).filter(Boolean);
          const job = startJob(target === 'clips' ? 'clips' : 'final', { projectId, episodeId: ep.id, targetId: '' }, async (j) => {
            let clips = null;
            if (target === 'clips' || target === 'both') {
              const project = await store.readProject(projectId);
              const current = currentEpisode(project, ep.id);
              const scenes = sceneIds.length ? sceneIds : current.script.scenes.map((s) => s.id);
              const built = [];
              const failed = [];
              for (let i = 0; i < scenes.length; i += 1) {
                j.message = '按场合集 ' + (i + 1) + '/' + scenes.length;
                try {
                  const r = await buildClip(store, { projectId, episodeId: ep.id, sceneId: scenes[i], job: j });
                  built.push(r);
                } catch (e) {
                  failed.push(String((e && e.message) || e));
                }
              }
              clips = { clips: built, failed };
              j.progress = target === 'both' ? 0.5 : 1;
            }
            if (target === 'final' || target === 'both') {
              const r = await renderFinal(store, {
                projectId, episodeId: ep.id,
                burnSubtitles: args && args.burnSubtitles,
                height: args && args.height,
                job: j,
              });
              return Object.assign({}, r, clips ? { clips: clips.clips, clipFailed: clips.failed } : {});
            }
            const fresh = await store.readProject(projectId);
            const freshEp = currentEpisode(fresh, ep.id);
            return {
              project: store.decorate(fresh),
              clips: clips.clips.map((c) => {
                const clip = freshEp.clips.find((x) => x.id === c.clipId) || {};
                return { clipId: c.clipId, title: clip.title, duration: c.duration, file: c.file };
              }),
              failed: clips.failed,
            };
          });
          if (args && args.wait === false) {
            return { ok: true, jobId: job.id, text: '⏳ 已排队合成（job=' + job.id + '）' };
          }
          const finished = await waitJob(job, Math.min(14 * 60 * 1000, num(args && args.timeoutSec, 900) * 1000));
          if (finished.status === 'running') return { ok: true, jobId: job.id, text: jobSummary(finished) };
          if (finished.status === 'failed') return { ok: false, jobId: job.id, text: '❌ ' + finished.error };
          const result = finished.result || {};
          return {
            ok: true, jobId: job.id, file: result.file || '',
            text: jobSummary(finished) + '\n' + jobTargetText(finished)
              + (result.failed && result.failed.length ? '\n失败：' + result.failed.join('；') : '')
              + '\n\n用 sdp_status 复核闸门，再 sdp_export 导出交付稿。',
          };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_timeline',
      description: '看这一集的时间轴：每段起止、配音长度与镜头时长对账、按场分组、缺视频/缺配音提醒。生成视频与配音前后都值得看一眼。',
      parameters: { type: 'object', properties: { projectId: { type: 'string' }, episodeId: { type: 'string' } }, required: ['projectId'], additionalProperties: false },
      output: out({ total: { type: 'number' }, warnings: { type: 'integer' } }),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const p = await store.readProject(str(args && args.projectId));
          if (!p) throw new Error('项目不存在');
          const ep = currentEpisode(p, str(args && args.episodeId));
          const plan = timelinePlan(ep);
          return { ok: true, total: plan.total, warnings: plan.warnings.length, text: timelineText(p, ep) };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_status',
      description: '看项目与各集的阶段闸门（剧本/立项/设定集/资产/分场剧本/分镜/成片）。宣称完成前先调它。',
      parameters: { type: 'object', properties: { projectId: { type: 'string' }, episodeId: { type: 'string' } }, required: ['projectId'], additionalProperties: false },
      output: out({}),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const p = await store.readProject(str(args.projectId));
          if (!p) throw new Error('项目不存在');
          const tools = await toolInfo();
          const renderLine = tools.ffmpeg.ok && tools.ffprobe.ok
            ? '🎞 ffmpeg / ffprobe 可用'
            : '⚠️ ffmpeg / ffprobe 不可用：' + truncate((tools.ffmpeg.error || tools.ffprobe.error || '未知'), 160);
          return { ok: true, text: statusText(p, str(args.episodeId)) + '\n' + renderLine };
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_prompts',
      description: '提示词设置（短剧流水线的自定义提示词模板）。key：screenplay 整本剧本（小说导入后第一步，输出 Markdown 剧本）/ brief 立项 / bible 设定资产 / script 分场剧本 / shots 分镜 / shotOptimize 分镜优化 / assetSystem 资产通用指令 / assetCharacter 角色 / assetScene 场景 / assetSceneAngle 场景机位补充规则 / assetProp 道具 / assetStoryboard 分镜图 / assetVoice 音色 / assetVariant 变体与角度 / assetOther 其它。action=get 读当前值（空字符串 = 用内置默认，返回里同时给出内置文本对照）；action=list 列出全部键、内置默认、可用变量与「画风预设」清单；action=set 写 key=text（text 传空 = 清空、用回内置）；action=reset 等于 set 成空。asset* 与 shotOptimize、screenplay 由插件自己直接用（资产库补提示词 / 场景标准机位卡 / 分镜段 AI 优化 / 导入后的整本剧本）；brief / bible / script / shots 由你（agent）在写立项、设定、剧本、分镜前读取并照着写——用户说「按我的剧本提示词写」时，先 get 再动笔。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['get', 'list', 'set', 'reset'] },
          key: { type: 'string' },
          text: { type: 'string' },
        },
        required: ['action'],
        additionalProperties: false,
      },
      output: out({}),
      timeoutMs: 20000,
      async execute(args) {
        try {
          const action = str(args && args.action) || 'get';
          const key = str(args && args.key);
          const settings = await store.getSettings();
          if (action === 'list') {
            const lines = ['## 提示词键（空 = 用内置默认）'];
            PROMPT_KEYS.forEach((k) => {
              const custom = customPrompt(settings, k);
              const first = String(BUILTIN_PROMPTS[k] || '').split('\n')[0];
              const vars = arr(PROMPT_VARS[k]);
              lines.push('- ' + k + '（' + (custom ? '已自定义 ' + custom.length + ' 字' : '内置默认') + '）'
                + (vars.length ? ' 变量：' + vars.map((v) => '{{' + v + '}}').join(' ') : '')
                + '\n  内置：' + truncate(first, 120));
            });
            lines.push('', 'plugin 直接用：asset* / shotOptimize / screenplay（自动完善与剧本页）；agent 用：brief / bible / script / shots。');
            lines.push('', '## 画风预设（提示词设置 → 画风；导入小说 / 立项的下拉用它）');
            stylePresetsOf(settings).forEach((s) => {
              lines.push('- ' + s.id + ' · ' + s.name + '：' + truncate(s.prompt, 90));
            });
            lines.push('选中后写进设定集的视觉总锚（= 立项里的「画风」）：sdp_update_project 的 bible.styleAnchor；导入时也可以直接传 styleId 给 sdp_import_novel。');
            return { ok: true, text: lines.join('\n') };
          }
          if (action === 'get' || action === 'reset') {
            const keys = key ? [key] : PROMPT_KEYS;
            if (key && PROMPT_KEYS.indexOf(key) < 0) throw new Error('未知提示词键：' + key + '（可用：' + PROMPT_KEYS.join(' / ') + '）');
            if (action === 'reset') {
              await store.saveSettings({ prompts: { [key]: '' } });
              return { ok: true, text: '✅ 已清空 ' + key + '，回到内置默认' };
            }
            const lines = [];
            keys.forEach((k) => {
              const custom = customPrompt(settings, k);
              lines.push('## ' + k + (custom ? '（自定义）' : '（内置默认，留空）'));
              lines.push(custom || str(BUILTIN_PROMPTS[k]));
              const vars = arr(PROMPT_VARS[k]);
              if (vars.length) lines.push('变量：' + vars.map((v) => '{{' + v + '}}').join(' '));
              lines.push('');
            });
            return { ok: true, text: lines.join('\n').trim() };
          }
          if (action === 'set') {
            if (PROMPT_KEYS.indexOf(key) < 0) throw new Error('未知提示词键：' + key + '（可用：' + PROMPT_KEYS.join(' / ') + '）');
            const text = str(args && args.text);
            const saved = await store.saveSettings({ prompts: { [key]: text } });
            return {
              ok: true,
              text: '✅ 已' + (text.trim() ? '更新' : '清空') + ' ' + key + (text.trim() ? '（' + text.trim().length + ' 字）' : '，回到内置默认')
                + '\n已存：' + truncate(str(saved.prompts && saved.prompts[key]) || '（内置默认）', 160),
            };
          }
          throw new Error('未知 action：' + action + '（可用 get / list / set / reset）');
        } catch (e) { return FAIL(e); }
      },
    },
    {
      name: 'sdp_export',
      description: '导出某一集的 H3 交付稿（立项 + 设定集 + 分场剧本 + 资产卡 + 分镜段 + 片段 + 成片）。',
      parameters: { type: 'object', properties: { projectId: { type: 'string' }, episodeId: { type: 'string' } }, required: ['projectId'], additionalProperties: false },
      output: out({}),
      timeoutMs: 30000,
      async execute(args) {
        try {
          const p = await store.readProject(str(args.projectId));
          if (!p) throw new Error('项目不存在');
          const ep = currentEpisode(p, str(args.episodeId));
          return { ok: true, text: buildExportText(p, ep) };
        } catch (e) { return FAIL(e); }
      },
    },
  ];

  for (const def of TOOLS) {
    ctx.effect(() => ctx.tools.register(def), 'sdp: tool ' + def.name);
  }
}
