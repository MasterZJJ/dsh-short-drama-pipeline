import {fidelity} from './fidelity.js';
import {sceneGuide, coverageIssue, voiceBindings} from './scene-guide.js';
import { instructions, cutIssue, planFor, actionText, draftIssue } from './h3-prompt.js';
/**
 * 小说 → 漫剧老李（forest-laoli-h3）→ 项目的生成器。
 *
 * 这里只做三件事：
 *   1. 把 forest-laoli-h3 技能正文装进 system prompt（技能是唯一口径，不在代码里另写一套 H3 规则）；
 *   2. 分两段问默认模型：先「分场剧本 + 设定 + 资产/音色卡」，再逐场「H3 六段式分镜」；
 *   3. 把模型返回的 JSON 直接写进项目（brief / bible / assets / episode.script / episode.shots）。
 *
 * 模型调用、job 进度、HTTP 路由都在 index.js；本文件保持可单测（只依赖 store 的纯函数与传入的 askModel）。
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { arr, str, num, now, uid, SHOT_RESOLUTION_DEFAULT, findEpisode, normalizeVoiceGender, inferVoiceGender } from './store.js';

export const H3_SKILL_NAME = 'forest-laoli-h3';

// 中文每秒约四字；只计台词，给起声和动作反应合计预留两秒。
export function dialogueFloor(text) {
  let units = 0;
  for (const [, line] of str(text).matchAll(/<d>([\s\S]*?)<\/d>/gi)) {
    const speech = line.replace(/^\s*\[[^\]]+\]/, '').replace(/<[^>]*>/g, '');
    for (const token of speech.match(/[A-Za-z]+(?:'[A-Za-z]+)?|[\p{L}\p{N}]/gu) || []) {
      units += /^[A-Za-z]/.test(token) ? 1.6 : 1;
    }
  }
  return units ? Math.ceil(units / 4 + 2) : 0;
}

// 先区分画面与人声。动作描述按节拍计，不按字数计；人声可与画面同步。
export function planSegments(body) {
  const {lines,actions}=fidelity.parse(body);
  const speech=dialogueFloor(lines.map(l=>'<d>'+l.text+'</d>').join(''));
  // Count distinct clauses in action-dense sentences. Repeated static details
  // should not force additional clips. A recommendation is never a minimum.
  const clauses=new Set(actions.flatMap(a=>a.split(/[，,]/)).map(a=>a.trim()).filter(Boolean));
  const active=[...clauses].filter(c=>/冲|跳|跃|转身|撞|踢|刺|斩|举|抬|推|拉|掷|摔|坠|碎|裂|退|踏|扑|挥|爆|睁|消失|静止|停下|停[止住]|闪回|白光|切成|吞没|掠过/.test(c));
  const beats=Math.max(actions.length,active.length);
  const speechParts = Math.max(1, Math.ceil((speech - 2) / 9));
  const count = Math.max(speechParts, Math.ceil(beats / 5));
  const complex=active.length>=4 || (actions.length>=3 && lines.length>=2)
    || clauses.size>=7 || actions.some(x=>/闪回|骤然|瞬间|转场|切黑|黑场/.test(x));
  return {count,max:count===1 ? (complex?2:1) : count+1};
}

export function segmentGuide({count,max}) {
  return '建议 ' + count + ' 段，最多 ' + max + ' 段。按实际动作、对白与停顿确定段长。动作与场面是画面说明，不当作台词；旁白和画面可同时进行。每段4-11秒，换景别或机位可在同段切镜，能在11秒内拍完就只生成一段。';
}

export function mainSceneImage(project, asset, reservedId) {
  if (!asset || asset.kind !== 'scene') return asset;
  const candidates = arr(project.assets).filter(v => v.parentId === asset.id &&
    (v.kind === 'variant' || v.kind === 'angle') && v.imageFile && v.id !== reservedId);
  const label = v => {
    const name = str(v.name).trim();
    return (asset.name && name.startsWith(asset.name) ? name.slice(asset.name.length) : name)
      .replace(/^[\s·:：\-_|]+/, '').trim();
  };
  const flat = candidates.filter(v => /平视|eye[ _-]?level/i.test(label(v)) &&
    !/反向|回望|对向|反打|背面|侧面|俯|仰|鸟瞰|reverse|opposite|overhead/i.test(label(v)));
  return flat.find(v => /^(?:平视图|正向平视图|eye[ _-]?level)$/i.test(label(v))) || flat[0] || asset;
}

export function narrationLines(body) {
  return fidelity.parse(body).lines.filter(l=>l.off).map(l=>l.text);
}

export function narrationGuide(body) {
  const lines = narrationLines(body);
  if (!lines.length) return '';
  return '\n本场有明确旁白，即使空镜也必须发声。旁白不是后期另配的环境声。将下列原句按顺序各写一次，放在当前模式的动作描述字段中，使用 The off-screen narrator (S1) says in an off-screen voiceover: <d>[Chinese] 原句</d>。S1 仅作示例，按本段首次发声顺序确定说话人编号。旁白不占画面主体，不要新增人物，不让画中人对口型。voices 包含旁白音色。不要禁止人声。原句：\n' + lines.join('\n');
}

export function isNarrated(text) {
  const parts = str(text).split(/<\/d>/i);
  return parts.slice(0,-1).some(part => /(?:\bnarrator\b|\bvoice[ -]?over\b|off[ -]?screen (?:voice|narration)|旁白|画外音)/i.test(part.split(/<d>/i)[0].split('\n').pop()));
}

export function narratorCard(project) {
  const cards = arr(project.assets).filter(a => a.kind === 'voice' && /旁白|解说|画外音|narrator/i.test(a.name));
  return cards.find(a=>a.name==='旁白') || (cards.length===1 ? cards[0] : null);
}

// 仅处理模型新返回的分镜。单段缺旁白时按原文补齐，多段不猜测落点。
function setAction(six,value) { six[six.integrated_multimodal_description?'integrated_multimodal_description':'detailed_description']=value; }
export function ensureNarration(body, shots, sixMode=false) {
  const lines = narrationLines(body);
  if (!lines.length || !shots.length) return '';
  const prompts = shots.map(s => str(sixMode ? (s?.six?.detailed_description||s?.six?.integrated_multimodal_description) : s?.videoPrompt));
  const spoken = prompts.flatMap(t => [...t.matchAll(/<d>\s*(?:\[Chinese\])?\s*([\s\S]*?)<\/d>/gi)].map(m=>m[1].trim()));
  const clean = x=>x.replace(/<scenetrans>/gi,'').replace(/[\s\p{P}]/gu,'');
  const source=fidelity.parse(body).lines;
  if (!spoken.length && shots.length===1 && prompts[0].trim() && source.every(l=>l.off && l.name===source[0].name)) {
    const text = prompts[0];
    const at = text.search(/^\s*(?:overall_soundscape|non_diegetic_music)\s*:/im);
    const pos = at < 0 ? text.length : at;
    const cue = lines.map(line=>'The off-screen narrator (S1) says in an off-screen voiceover with brief pauses and a crisp finish: <d>[Chinese] ' + line + '</d>').join('\n');
    const out = text.slice(0,pos).trimEnd() + '\n' + cue + (pos<text.length ? '\n\n'+text.slice(pos).trimStart() : '');
    if (sixMode) setAction(shots[0].six,out);
    else shots[0].videoPrompt=out;
    return '';
  }
  const expected = clean(lines.join(''));
  const actual = clean(spoken.join(''));
  if (!actual.includes(expected) && !lines.every(line => actual.includes(clean(line)))) return '缺少或改写了旁白，请按原文补齐画外音';
  for (let i=0;i<shots.length;i++) {
    const text = prompts[i];
    if (!/<d>/i.test(text)) continue;
    const matches = [...text.matchAll(/<d>([\s\S]*?)<\/d>/gi)].filter(m => {
      const words = clean(m[1].replace(/^\s*\[Chinese\]/i,''));
      return words && expected.includes(words);
    });
    if (!matches.length) continue;
    const only = matches.length === (text.match(/<d>/gi)||[]).length;
    if (!only && !isNarrated(text)) return '请将旁白明确标为 off-screen narrator，与人物对白区分';
    if (only && !isNarrated(text)) {
      const out = text.replace(/<d>/gi,'The off-screen narrator says: <d>');
      if (sixMode) setAction(shots[i].six,out);
      else shots[i].videoPrompt=out;
    }
  }
  return '';
}

// 只从动作行推断明确的横向行进。转身、纵深移动或多人方向冲突时交给分镜师处理。
export function travelDirection(body) {
  const actions = str(body).replace(/<d>[\s\S]*?<\/d>/gi,'')
    .split(/\r?\n/).filter(line=>!(/^[^：:]{1,32}[：:]/.test(line) &&
       !/^\s*(?:动作|场面|画面|镜头|调度|走位|场景)/.test(line))).join('\n');
  if (/转身|折返|掉头|回头|转向|返回|转弯|迎面|相向|朝镜头|向镜头|走向远处|走向纵深|背对镜头|走向镜头|倒退/.test(actions)) return '';
  const ends = new Set();
  for (const m of actions.matchAll(/(?:自|从|由)(?:画面|屏幕)?([左右])(?:侧|边|端|方)?(?:向|往|至|到)(?:画面|屏幕)?([左右])(?:侧|边|端|方)?(?:缓缓|快步|轻快地)?(?:走|行|跑|穿|移|迈|奔|骑|驶)/g)) {
    if (m[1] !== m[2]) ends.add(m[2]);
  }
  for (const m of actions.matchAll(/(?:从|自|由)(?:画面|屏幕)([左右])(?:侧|边|端|方)?(?:缓缓|快步|轻快地)?(?:走|跑|迈|奔|骑|驶|步)(?:进|入|来)/g))
    ends.add(m[1]==='右'?'左':'右');
  for (const m of actions.matchAll(/(?:向|往|朝)(?:画面|屏幕)([左右])(?:侧|边|端|方)?(?:走|行|跑|移|迈|奔|骑|驶)/g)) ends.add(m[1]);
  return ends.size === 1 ? (ends.has('左') ? 'left' : 'right') : '';
}

export function travelGuide(body) {
  const dest = travelDirection(body);
  const base = '\n行走方向以观众画面为准，区分人物自身左右和画面左右。每次切镜都接上一步的朝向、步态及轴线；只有剧本明确转身时才改变行进方向。';
  if (!dest) return base;
  const from = dest==='left'?'right':'left';
  return base + '本场横向行进为 screen ' + from + ' to screen ' + dest +
    '。每个涉及行进的 [Shot N] 明写朝向 screen ' + dest + '，前方留白。侧向跟拍时相机同向移动，固定背景向 screen ' + from + ' 滑动。';
}

function travelConflict(text, dest) {
  const from = dest === 'left' ? 'right' : 'left';
  const action = str(text).replace(/<d>[\s\S]*?<\/d>/gi,'').split(/overall_soundscape:/i)[0];
  // 不把手持物、布景位置或背景反向滑动误判成人物行进。
  const motion = new RegExp('\\b(?:walks?|walking|runs?|running|strides?|striding|jogs?|jogging|travels?|traveling)\\s+(?:steadily\\s+)?(?:(?:from\\s+)?(?:screen[ -])?'+dest+'[ -]to[ -](?:screen[ -])?|(?:toward(?:s)?|to)\\s+(?:the\\s+)?screen[ -]|screen[ -])'+from+'\\b','i');
  return motion.test(action);
}

export function ensureTravel(body, shots, sixMode=false) {
  const dest = travelDirection(body);
  if (!dest) return '';
  const from = dest==='left'?'right':'left';
  const rule = 'Screen direction: continuous travel from screen ' + from + ' to screen ' + dest +
    '. Across every cut the moving subject faces screen ' + dest + ', with lead room on the ' + dest +
    '. Keep the camera on the same side of the path. During parallel tracking, the camera travels ' + dest +
    ' and stationary scenery drifts screen ' + from + '.';
  for (const shot of shots) {
    const value = str(sixMode ? (shot?.six?.detailed_description||shot?.six?.integrated_multimodal_description) : shot?.videoPrompt);
    if (!value.trim()) continue;
    if (travelConflict(value,dest)) return '人物行进方向与剧本冲突，请将各镜头统一为朝画面' + (dest==='left'?'左':'右') + '行进';
    if (value.includes(rule)) continue;
    const marker = /(?:detailed_description|integrated_multimodal_description)\s*:\s*/i.exec(value);
    const pos = marker ? marker.index + marker[0].length : 0;
    const out = value.slice(0,pos) + rule + '\n' + value.slice(pos);
    if (sixMode) setAction(shot.six,out);
    else shot.videoPrompt=out;
  }
  return '';
}

export function segmentIssue(text, duration) {
  if (dialogueFloor(text) > 11) return '台词超过11秒，请按语义拆段并保留原文';
  if (num(duration, 8) > 11) return '整段超过11秒，请重排段内镜头，每段最多11秒';
  const limit = Math.max(4, Math.round(num(duration,8)), dialogueFloor(text));
  return timingIssue(text, limit) || cutIssue(text,limit);
}

// retention_analysis 可复述同一个切点，只有动作描述使用连续的时间轴。
function timingIssue(text, limit) {
  const body = str(text).split(/^[ \t]*detailed_description[ \t]*:/im).pop()
    .split(/^[ \t]*(?:overall_soundscape|non_diegetic_music)[ \t]*:/im)[0]
    .replace(/<d>[\s\S]*?<\/d>/gi, '');
  let last = -1;
  for (const m of body.matchAll(/\bAt\s+(\d+):(\d+(?:\.\d+)?)/gi)) {
    const t = Number(m[1])*60 + Number(m[2]);
    if (t >= limit) return '镜头时间码必须小于本段时长';
    if (t <= last) return '镜头时间码必须严格递增';
    last = t;
  }
  return '';
}

function fieldLayout(text) {
  const re = new RegExp('^[ \\t]*(' + H3_KEYS.join('|') + ')[ \\t]*:[ \\t]*', 'gm');
  const fields = [...text.matchAll(re)];
  return fields.map((m,i) => {
    const body = text.slice(m.index+m[0].length, fields[i+1]?.index);
    return [m[1], /^\r?\n/.test(body), !!body.trim()];
  });
}

// 保护字段、时间码、台词及说话人顺序。老式单段稿不强制补六字段。
export function rewriteIssue(before, after, duration) {
  if (JSON.stringify(fieldLayout(str(before))) !== JSON.stringify(fieldLayout(str(after))))
    return '优化稿改变了字段结构或清空了字段，已保留原稿';
  const limit = Number(duration) || 11;
  const timing = limit > 11 ? '整段超过11秒' : timingIssue(after,limit);
  if (timing) return timing + '，已保留原稿';
  const actionMarkers = t => actionText(t).match(/\[Shot\s+\d+\]|<d>[\s\S]*?<\/d>|\(S\d+(?:,S\d+)*\)|\bAt\s+\d+:\d+(?:\.\d+)?/gi)||[];
  if (JSON.stringify(actionMarkers(before))!==JSON.stringify(actionMarkers(after))) return '镜头或台词归属变化，已保留原稿';
  const directions = t => str(t).match(/^Screen direction:.*$/gm) || [];
  if (JSON.stringify(directions(before)) !== JSON.stringify(directions(after)))
    return '优化稿改变了行进方向，已保留原稿';
  const lock = str(before).match(/^Screen direction: continuous travel from screen (?:left|right) to screen (left|right)\..*$/m);
  if (lock && (!str(after).includes(lock[0]) || travelConflict(after,lock[1]))) return '优化稿改变了行进方向，已保留原稿';
  if (isNarrated(before) && !isNarrated(after)) return '优化稿丢失了画外音标记，已保留原稿';
  const signature = text => str(text).match(/"[^"\n]*"|\[Shot\s+\d+\]|\b(?:At\s+)?\d+:\d{2}(?:\.\d+)?\b|\boff-screen narrator\b|<d>[\s\S]*?<\/d>|<\/?d>|\(S\d+\)|<?\b(?:Picture|Audio|Subject)\s+\d+\b>?/gi) || [];
  const a = signature(before), b = signature(after);
  if (a.length !== b.length || a.some((v, i) => v !== b[i])) {
    return '优化稿改变了镜头、时间码、台词、说话人或参考编号，已保留原稿';
  }
  return '';
}

export const rewriteGuide = '逐镜保留环境地标、景深、光源方向、人物轮廓光和道具反射，尤其不能删掉近景的场景线索。保留明确的换景、闪回、黑场与白光转场。原稿六字段标题、分行和顺序不变，普通正文不转格式。所有时间码逐字保留且归属原镜头，不增删、不挪动。逐字保留 Screen direction: 所在行及镜头之间的运动方向。保留原有旁白的 off-screen narrator 标记，不能改为画内角色发言。保留段内所有 [Shot N]、切镜顺序及原有镜头数量；段内可多镜头，总长最多11秒。逐字保留每个 <d> 台词块及其说话人，按原顺序原样保留 Subject、Picture、Audio 编号及 (S1) 等标记。沿用原有字段结构、人物外观、服装与空间关系。只润色已有表演和发声，不给空镜加人，不新增动作或强制定格。保留动作起点与落点。';

const SCRIPT_MARK = 'H3:SCRIPT';
const SHOTS_MARK = 'H3:SHOTS';

const SCRIPT_SCHEMA = `{
  "brief": { "logline": "一句话故事", "genre": "题材", "audience": "受众", "tone": "情绪基调" },
  "bible": {
    "worldview": "世界观/核心设定（可空）",
    "styleAnchor": "全片视觉总锚，一段简短描述，<=200 字",
    "characters": [ { "name": "角色名", "desc": "只写可见外观：年龄/发型/面部标记/服装/体型" } ],
    "scenes": [ { "name": "场景名", "desc": "空间类型/3-5 件固定物/光源位置/出入口/时代锚" } ],
    "props": [ { "name": "道具名", "desc": "材质/尺寸参照/颜色纹理/新旧状态/关键特征" } ],
    "voices": [ { "name": "开口角色名", "gender": "male|female|neutral", "desc": "六维音色：性别/音高/音质/语速/气口/年龄感/口音", "ttsText": "中性试听句 20–26 个汉字，约 6–10 秒" } ]
  },
  "scenes": [
    { "heading": "第1场 夜·出租屋玄关", "body": "分场施工文本：冲突目标、空间与站位、入场/出场状态、台词（中文，每句台词带语气位：情绪 + 发声方式，后面接神态与动作）" }
  ],
  "assets": [
    { "kind": "character", "name": "角色名", "prompt": "英文生图提示词：单人三视图、中性表情、纯色背景" },
    { "kind": "scene", "name": "场景名", "prompt": "英文生图提示词：空镜、无人物、一个主视角" },
    { "kind": "prop", "name": "道具名", "prompt": "英文生图提示词：单物、纯色背景" },
    { "kind": "voice", "name": "开口角色名", "gender": "male|female|neutral", "prompt": "英文音色装配句：gender/pitch/timbre/pace/breath/age/accent", "ttsText": "中文中性试听句" }
  ]
}`;

const SHOTS_SCHEMA = `{
  "shots": [
    {
      "title": "段01 门缝里的字条",
      "duration": 8,
      "six": {
        "subject_definitions": "<Subject 1> is the young woman in Picture 1: ...",
        "summary": "[reference generation] One visible sentence about what happens.",
        "retention_analysis": "The woman and the hallway are fully_preserved; the door is partially_preserved (it opens at the end).",
        "detailed_description": "[Shot 1] ... [Shot 2] At 00:04.000, ...",
        "overall_soundscape": "Room tone, rain on the window, a paper rustle.",
        "non_diegetic_music": "N/A"
      },
      "refs": ["角色名", "场景名"],
      "voices": ["角色名"]
    }
  ]
}`;

function stripFence(text) {
  return String(text || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim();
}

/** 从模型输出里抠出第一个 JSON 对象；容忍代码块、前后解释与尾逗号。 */
export function extractJson(text) {
  const raw = stripFence(text);
  if (!raw) return null;
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  const body = raw.slice(start, end + 1);
  try { return JSON.parse(body); } catch { /* 继续尝试轻修复 */ }
  try { return JSON.parse(body.replace(/,\s*([}\]])/g, '$1')); } catch { /* 放弃 */ }
  return null;
}

function stripSkillFrontmatter(text) {
  const raw = String(text || '').replace(/^\uFEFF/, '');
  if (!raw.startsWith('---')) return raw.trim();
  const end = raw.indexOf('\n---', 3);
  if (end < 0) return raw.trim();
  const after = raw.slice(end + 4).replace(/^\r?\n/, '');
  return after.trim();
}

async function readSkillDir(dir) {
  if (!dir) return null;
  try {
    const text = await fs.readFile(path.join(dir, 'SKILL.md'), 'utf8');
    const content = stripSkillFrontmatter(text);
    if (content) return { name: H3_SKILL_NAME, content, basePath: dir };
  } catch { /* 目录不存在或不可读 */ }
  return null;
}

function skillRootDirs(cwd, extraBase) {
  const dirs = [];
  const push = (p) => { if (p && dirs.indexOf(p) < 0) dirs.push(p); };
  if (extraBase) push(path.join(extraBase, 'skills', H3_SKILL_NAME));
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh');
  // 宿主 skills 服务是「按 agent preset 作用域挂载」的：根上下文拿到的注册表
  // 可能是空的，所以必须再做一层文件系统兜底（真实踩到过 skill:false）。
  push(path.join(home, 'skills', H3_SKILL_NAME));
  push(path.join(os.homedir(), '.dsh', 'skills', H3_SKILL_NAME));
  push(path.join(os.homedir(), '.agents', 'skills', H3_SKILL_NAME));
  if (cwd) {
    push(path.join(cwd, '.dsh', 'skills', H3_SKILL_NAME));
    push(path.join(cwd, '.agents', 'skills', H3_SKILL_NAME));
  }
  return dirs;
}

/** 读取 forest-laoli-h3 技能正文：先走宿主 skills 注册表，再落到文件系统。 */
export async function loadH3Skill(ctx, cwd) {
  let skills = null;
  try { skills = ctx && typeof ctx.get === 'function' ? ctx.get('skills') : null; } catch { skills = null; }
  let base = '';
  if (skills && typeof skills.get === 'function') {
    let def = null;
    try { def = await skills.get(H3_SKILL_NAME, cwd ? { cwd } : {}); } catch { def = null; }
    if (def && str(def.content).trim()) {
      return {
        name: H3_SKILL_NAME,
        content: str(def.content).trim(),
        basePath: def.resourceBase && def.resourceBase.kind === 'directory' ? def.resourceBase.path : '',
        source: 'registry',
      };
    }
    if (def && def.resourceBase && def.resourceBase.kind === 'directory') base = def.resourceBase.path;
  }
  const dirs = skillRootDirs(cwd, base);
  for (const dir of dirs) {
    const hit = await readSkillDir(dir);
    if (hit) return Object.assign(hit, { source: 'filesystem' });
  }
  throw new Error('没找到 forest-laoli-h3 技能；已查 ' + dirs.join('、') + '。请确认技能已安装，或把 DSH_HOME 指到包含 skills/forest-laoli-h3 的目录');
}

export function buildScriptSystem(skill) {
  return [
    '你是「漫剧老李 / forest-laoli-h3」的短剧改编执行器。下面的技能全文是硬规则，必须遵守；与你的习惯冲突时以技能为准。',
    '<skill>',
    str(skill && skill.content),
    '</skill>',
    '【任务标记：' + SCRIPT_MARK + '】',
    '把用户给出的这一章小说改编成短剧的一集，输出剧本层 + 资产层的一次性施工数据。',
    '只输出一个 JSON 对象：不要 Markdown 代码块、不要解释、不要注释、不要在 JSON 前后加任何字。',
    'JSON 结构必须严格如下（字段名照抄，未知的可选字段留空字符串，不要新增字段）：',
    SCRIPT_SCHEMA,
    '硬要求：',
    '1) 一集 2-4 场；开场 3 秒内出事，不许环境铺垫；本集结尾留一个强钩子。',
    '2) 台词驱动：填充率 80-90%，单句 <=15 字，用带刺的活人话；每句台词写成「角色（语气位）："台词"」并补神态与动作。语气位写清这句的情绪与发声方式（例：压着火，一字一顿 / 急，喘着 / 哑声，几乎贴耳 / 尾音发颤），分镜层要靠它转成发声指令。',
    '3) 只给开口角色建 voice 卡；不开口的角色不要建 voice 卡。',
    '4) assets 必须覆盖 bible 里出现的每个角色/场景/道具（一人一张角色卡 + 一张 voice 卡）；只从剧本抽，不凭想象补。',
    '5) 角色生图提示词：单人、正面/侧面/背面三视图或正面全身、中性表情、纯色背景；场景：空镜、无人物；道具：单物、纯背景。',
    '6) voice 卡必须写 gender（male / female / neutral）；prompt 写英文六维装配句（含性别）；ttsText 是中性试听句，不许用剧情台词，不许含人名地名。',
    '7) 所有中文台词保留原文，不要改写；分场 body 是给分镜看的施工文本，不是文学描写。',
    '8) 不要输出 brief 里没有依据的设定；不确定就留空。',
  ].join('\n');
}

export function buildScriptUser({ project, episode, chapter, targetDuration, aspect, previous }) {
  const lines = [];
  lines.push('项目：' + str(project && project.name));
  lines.push('目标单集时长：' + Math.max(30, num(targetDuration, 60)) + ' 秒；画幅：' + (aspect || '9:16') + '。');
  if (episode && str(episode.title)) lines.push('本集标题：' + str(episode.title));
  if (previous && (previous.characters.length || previous.scenes.length)) {
    lines.push('已有设定（必须保持人物/场景连续，不要改名）：'
      + '人物：' + (previous.characters.join('、') || '无')
      + '；场景：' + (previous.scenes.join('、') || '无')
      + '；道具：' + (previous.props.join('、') || '无'));
  }
  lines.push('');
  lines.push(chapter && str(chapter.title) ? '小说章节：' + str(chapter.title) : '小说文本：');
  lines.push('<chapter>');
  lines.push(str(chapter && chapter.text));
  lines.push('</chapter>');
  lines.push('');
  lines.push('现在按上面的 JSON 结构输出这一集的剧本与资产。');
  return lines.join('\n');
}

export function buildShotsSystem(skill, example, brief={}) {
  return [
    '你是短剧分镜师。保留剧本与视觉风格。把本场转换为可直接生成的分镜。只输出合法 JSON。',
    '【任务标记：'+SHOTS_MARK+'】', SHOTS_SCHEMA,
    instructions(brief,true),
    '确实无参考时，six 改为含 integrated_multimodal_description、overall_soundscape 和 non_diegetic_music 的对象。',
    '示例是数据结构占位。声音短语保持稳定，按语境写气口、力度和咬字。明确保留视线、轴线、道具状态及持物手。',
  ].join('\n');
}

export function buildShotsUser({ scene, sceneNo, sceneCount, characters, assets, styleAnchor, sceneDesc, props }) {
  const lines = [];
  lines.push('本场：' + str(scene.heading) + '（第 ' + sceneNo + '/' + sceneCount + ' 场）');
  if (str(styleAnchor).trim()) lines.push('本集视觉锚（只用于氛围，不要写进 subject_definitions）：' + str(styleAnchor).trim());
  if (str(sceneDesc).trim()) lines.push('本场空间（固定物/出入口/光位，写空间锚点时用）：' + str(sceneDesc).trim());
  if (arr(props).length) {
    lines.push('本场可用道具：' + arr(props).map((p) => p.name + (p.desc ? '（' + p.desc + '）' : '')).join('；'));
  }
  lines.push('本场施工文本：');
  lines.push('<scene>');
  lines.push(str(scene.body));
  lines.push('</scene>');
  lines.push('');
  lines.push(segmentGuide(planSegments(scene.body)) + narrationGuide(scene.body) + travelGuide(scene.body));
  lines.push(sceneGuide(fidelity.parse(scene.body)));
  lines.push('可用参考主体（refs 只能从这里选；名字必须原样复制）：');
  characters.forEach((c) => lines.push('- ' + c.name + '（角色）' + (c.desc ? '：' + c.desc : '')));
  assets.forEach((a) => lines.push('- ' + a.name + '（' + (a.kind === 'scene' ? '场景' : a.kind === 'prop' ? '道具' : '参考') + '）'));
  lines.push('');
  lines.push('每个 Picture 对应 refs 中的实际位置。Subject 的来源在定义中注明，正文按内容引用。');
  lines.push('现在输出本场分镜 JSON。');
  return lines.join('\n');
}

async function askJson(askModel, { system, user, maxTokens }) {
  let lastError = null;
  let ceiling = maxTokens;
  let effort = 'off';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const promptFor = () => user + (attempt ? '\n\n上一次输出无法解析为 JSON。请只输出合法 JSON，不要代码块、不要解释。' : '');
    let out = '';
    try {
      const r = await askModel.complete({ system, promptFor, maxTokens: ceiling, reasoningEffort: effort });
      out = str(r && r.text);
    } catch (e) {
      lastError = e;
      // 第一次关思考；模型不支持 off 或仍被截断时，第二次退回默认思考并把额度加五成。
      effort = '';
      ceiling = Math.min(16000, Math.round(ceiling * 1.5));
      continue;
    }
    const obj = extractJson(out);
    if (obj && typeof obj === 'object') return obj;
    lastError = new Error('模型返回的不是合法 JSON：' + out.replace(/\s+/g, ' ').slice(0, 160));
    ceiling = Math.min(16000, Math.round(ceiling * 1.5));
  }
  throw lastError || new Error('模型没有返回可解析的 JSON');
}

function entityList(pack, key) {
  return arr(pack && pack.bible && pack.bible[key])
    .map((x) => ({ name: str(x && x.name).trim(), desc: str(x && x.desc).trim() }))
    .filter((x) => x.name);
}

function upsertEntity(list, item) {
  if (!item || !item.name) return null;
  let found = list.find((x) => x.name === item.name);
  if (!found) {
    found = { id: uid('en'), name: item.name, desc: item.desc || '' };
    list.push(found);
  } else if (!str(found.desc).trim() && item.desc) {
    found.desc = item.desc;
  }
  return found;
}

function assetKindOf(value) {
  const kind = str(value).toLowerCase();
  if (kind === 'character' || kind === 'scene' || kind === 'prop' || kind === 'voice') return kind;
  return '';
}

function findAsset(p, kind, name) {
  const clean = str(name).trim();
  if (!clean) return null;
  return p.assets.find((a) => a.kind === kind && a.name === clean) || null;
}

function ensureAsset(p, { kind, name, prompt, aspect, refId, ttsText, gender }) {
  const clean = str(name).trim();
  if (!clean) return null;
  let asset = findAsset(p, kind, clean);
  if (!asset) {
    asset = {
      id: uid('as'), kind, name: clean, aspect: kind === 'voice' ? '' : (aspect || p.brief.aspect || '9:16'),
      refId: refId || '', prompt: str(prompt).trim(), negative: '', status: 'todo', origin: 'manual',
      imageFile: '', imageMime: '', audioFile: '', audioMime: '',
      voice: '', ttsText: str(ttsText).trim(),
      gender: kind === 'voice' ? (normalizeVoiceGender(gender) || inferVoiceGender(clean, prompt, ttsText)) : '',
      refIds: [], refFiles: [], source: null, createdAt: now(), updatedAt: now(),
    };
    p.assets.push(asset);
  } else {
    if (!str(asset.prompt).trim() && str(prompt).trim()) asset.prompt = str(prompt).trim();
    if (!str(asset.ttsText).trim() && str(ttsText).trim()) asset.ttsText = str(ttsText).trim();
    if (kind === 'voice' && !str(asset.gender).trim()) {
      asset.gender = normalizeVoiceGender(gender) || inferVoiceGender(clean, prompt, ttsText);
    }
    if (!str(asset.refId).trim() && refId) asset.refId = refId;
    if (kind !== 'voice' && !str(asset.aspect).trim()) asset.aspect = aspect || p.brief.aspect || '9:16';
  }
  return asset;
}

// 模型侧仍按 H3 六段式输出（技能口径），入库时拍平成一条提示词正文。
const H3_KEYS = [
  'subject_definitions', 'summary', 'retention_analysis',
  'detailed_description', 'overall_soundscape', 'non_diegetic_music',
];
function normalizeSix(source) {
  const six = {};
  [...H3_KEYS,'integrated_multimodal_description'].forEach((k) => { six[k] = str(source && source[k]).trim(); });
  return six;
}
/** 六个大块 → 一条 H3 提示词正文（空块跳过、顺序固定）。 */
function sixPromptText(six) {
  return (six.integrated_multimodal_description ? ['integrated_multimodal_description','overall_soundscape','non_diegetic_music'] : H3_KEYS)
    .map((k) => ({ k, v: str(six && six[k]).trim() }))
    .filter((x) => x.v)
    .map((x) => x.k + ':\n' + x.v)
    .join('\n\n');
}

function applyPack(p, episodeId, pack, sceneShots, { aspect }) {
  const brief = (pack && pack.brief) || {};
  if (!str(p.brief.logline).trim() && str(brief.logline).trim()) p.brief.logline = str(brief.logline).trim();
  if (!str(p.brief.genre).trim() && str(brief.genre).trim()) p.brief.genre = str(brief.genre).trim();
  if (!str(p.brief.audience).trim() && str(brief.audience).trim()) p.brief.audience = str(brief.audience).trim();
  if (!str(p.brief.tone).trim() && str(brief.tone).trim()) p.brief.tone = str(brief.tone).trim();
  if (aspect) p.brief.aspect = aspect;
  const bible = (pack && pack.bible) || {};
  if (!str(p.bible.worldview).trim() && str(bible.worldview).trim()) p.bible.worldview = str(bible.worldview).trim();
  if (!str(p.bible.styleAnchor).trim() && str(bible.styleAnchor).trim()) p.bible.styleAnchor = str(bible.styleAnchor).trim();

  const entities = {};
  [['characters', 'characters'], ['scenes', 'scenes'], ['props', 'props'], ['voices', 'voices']].forEach(([key]) => {
    entities[key] = [];
    entityList(pack, key).forEach((item) => {
      const e = upsertEntity(p.bible[key], item);
      if (e) entities[key].push(e);
    });
  });

  // 资产卡：先补齐剧本抽出来的四类卡，再把 refId 绑到设定集条目。
  const assets = arr(pack && pack.assets);
  const byName = new Map();
  assets.forEach((a) => {
    const kind = assetKindOf(a && a.kind);
    const name = str(a && a.name).trim();
    if (!kind || !name) return;
    const bucket = kind === 'character' ? entities.characters
      : kind === 'scene' ? entities.scenes
        : kind === 'prop' ? entities.props : entities.voices;
    const entity = bucket.find((x) => x.name === name) || null;
    const asset = ensureAsset(p, {
      kind, name, prompt: a.prompt, aspect: a.aspect, ttsText: a.ttsText, gender: a.gender,
      refId: entity ? entity.id : '',
    });
    // 参考图名表只放非声音卡：同名角色 + 音色卡时，<Picture N> 不能指到音色卡。
    if (asset && kind !== 'voice') byName.set(name, asset);
  });
  // 兜底：模型只写了 bible.voices、没写 assets 里的声音卡时，仍建一张声音卡。
  arr(pack && pack.bible && pack.bible.voices).forEach((v) => {
    const name = str(v && v.name).trim();
    if (!name || p.assets.some((a) => a.kind === 'voice' && a.name === name)) return;
    const entity = entities.voices.find((x) => x.name === name) || null;
    ensureAsset(p, { kind: 'voice', name, prompt: v && v.desc, ttsText: v && v.ttsText, gender: v && (v.gender || v.desc), refId: entity ? entity.id : '' });
  });

  const ep = findEpisode(p, episodeId);
  if (!ep) throw new Error('目标集不存在');
  const scenes = arr(pack && pack.scenes)
    .map((s) => ({ heading: str(s && s.heading).trim(), body: str(s && s.body).trim() }))
    .filter((s) => s.heading || s.body);
  if (!scenes.length) throw new Error('模型没有返回分场（scenes 为空）');
  ep.script.scenes = scenes.map((s, i) => ({
    id: uid('sc'),
    heading: s.heading || (ep.title + ' · 第' + (i + 1) + '场'),
    body: s.body,
    no: i + 1,
  }));
  const sceneIds = ep.script.scenes.map((s) => s.id);
  const shots = [];
  arr(sceneShots).forEach((group) => {
    arr(group && group.shots).forEach((raw) => {
      const six = normalizeSix(raw && raw.six);
      const action=six.detailed_description||six.integrated_multimodal_description;
      if (!action) return;
      const sceneIndex = Math.max(0, Math.min(sceneIds.length - 1, num(group.scene, 1) - 1));
      const refAssets = [];
      arr(raw && raw.refs).forEach((name) => {
        const parent = byName.get(str(name).trim())
          || p.assets.find((a) => a.kind !== 'voice' && a.name === str(name).trim());
        const asset = mainSceneImage(p, parent);
        if (asset && refAssets.indexOf(asset) < 0 && refAssets.length < 9) refAssets.push(asset);
      });
      if(refAssets.length!==arr(raw.refs).length) throw Error("参考图缺失、重复或超过9张，请核对主体");
      const voiceIds = [], voiceSpeakers=[];
      arr(raw && raw.voices).forEach((name,i) => {
        const asset = p.assets.find((a) => a.kind === 'voice' && a.name === str(name).trim() && a.audioFile);
        if (asset && voiceIds.indexOf(asset.id) < 0 && voiceIds.length < 3) { voiceIds.push(asset.id); voiceSpeakers.push(raw.voiceSpeakers?.[i]); }
      });
      const script=fidelity.parse(ep.script.scenes[sceneIndex]?.body);
      const events=fidelity.events(action).map(e=>({...e,line:script.lines.find(l=>fidelity.clean(l.text)===fidelity.clean(e.text))})).filter(e=>e.line);
      const needed=voiceBindings(events,p.assets.filter(a=>a.audioFile),narratorCard(p));
      if(needed.length===1 && events.every(e=>e.line.name===events[0].line.name) && needed[0].asset.audioFile) {
        voiceIds.length=0;
        voiceSpeakers.length=0;
      }
      for (const {asset,id} of needed) {
        if(!asset.audioFile) continue;
        const at=voiceIds.indexOf(asset.id);
        if(at>=0) { if(id) voiceSpeakers[at]=id; continue; }
        if(voiceIds.length>=3) throw Error('音色没有空位，请检查本段音色');
        voiceIds.push(asset.id);
        voiceSpeakers.push(id);
      }
      shots.push(planFor({...raw,voiceSpeakers},{
        id: uid('sh'),
        no: shots.length + 1,
        sceneId: sceneIds[sceneIndex] || '',
        title: str(raw && raw.title).trim() || ('第' + (shots.length + 1) + '段'),
        duration: Math.min(11, Math.max(4, num(raw && raw.duration, 8), dialogueFloor(action))),
        aspect: '',
        resolution: SHOT_RESOLUTION_DEFAULT,
        refIds: refAssets.map((a) => a.id),
        assetIds: [],
        storyboardIds: [],
        voiceIds,
        voiceId: voiceIds[0] || '',
        videoPrompt: sixPromptText(six),
        note: refAssets.length ? '图槽：' + refAssets.map((a, i) => (i + 1) + ' ' + a.name).join(' / ') : '',
        dialogue: '',
        size: '近景',
        camera: '',
      }));
    });
  });
  if (!shots.length) throw new Error('模型没有返回可用分镜（six.detailed_description 为空）');
  ep.shots = shots;
  ep.stage = 'shots';
  p.updatedAt = now();
  return { episodeId: ep.id, shots: shots.length, scenes: scenes.length };
}

function targetEpisodes(project, { count, episodeId }) {
  if (episodeId) {
    const ep = findEpisode(project, episodeId);
    if (!ep) throw new Error('集不存在：' + episodeId);
    return [ep];
  }
  const withChapter = arr(project.episodes)
    .filter((e) => e.chapterIndex != null)
    .sort((a, b) => num(a.chapterIndex) - num(b.chapterIndex));
  const list = withChapter.length ? withChapter : arr(project.episodes);
  return list.slice(0, Math.max(1, num(count, 1)));
}

function sourceTextFor(project, ep) {
  const chapters = arr(project.novel && project.novel.chapters);
  const chapter = ep.chapterIndex != null ? chapters.find((c) => num(c.index) === num(ep.chapterIndex)) : null;
  if (chapter && str(chapter.text).trim()) return { chapter, text: str(chapter.text).trim() };
  const body = arr(ep.script && ep.script.scenes).map((s) => (str(s.heading) ? str(s.heading) + '\n' : '') + str(s.body)).join('\n\n').trim();
  return { chapter: null, text: body };
}

/**
 * 跑一集或多集：每集 = 1 次剧本/资产调用 + 每场 1 次分镜调用。
 * 进度直接写到 job 上（job.progress / job.message），由宿主 job 轮询读走。
 */
export async function generateH3(store, { projectId, count, episodeId, askModel, skill, job }) {
  let project = await store.readProject(projectId);
  if (!project) throw new Error('项目不存在');
  const targets = targetEpisodes(project, { count, episodeId });
  if (!targets.length) throw new Error('没有可生成的集；先导入小说或新建一集');
  const aspect = str(project.brief.aspect) || '9:16';
  const targetDuration = num(project.brief.targetDuration, 60) || 60;
  const scriptSystem = buildScriptSystem(skill);
  const shotsSystem = buildShotsSystem(skill, null, project.brief);
  let totalShots = 0;
  const doneEpisodes = [];

  for (let ei = 0; ei < targets.length; ei += 1) {
    if (ei > 0) project = await store.readProject(projectId);
    const ep = targets[ei];
    const base = ei / targets.length;
    const slice = 1 / targets.length;
    const source = sourceTextFor(project, ep);
    if (!source.text) throw new Error('第' + (ei + 1) + '集没有原文或分场，无法生成');
    if (job) {
      job.message = '第' + (ei + 1) + '/' + targets.length + '集：写分场剧本与资产';
      job.progress = Math.max(0.02, base + slice * 0.05);
    }
    const previous = {
      characters: arr(project.bible.characters).map((x) => x.name).filter(Boolean),
      scenes: arr(project.bible.scenes).map((x) => x.name).filter(Boolean),
      props: arr(project.bible.props).map((x) => x.name).filter(Boolean),
    };
    const pack = await askJson(askModel, {
      system: scriptSystem,
      user: buildScriptUser({ project, episode: ep, chapter: source.chapter, targetDuration, aspect, previous }),
      maxTokens: 6000,
    });
    const sceneList = arr(pack && pack.scenes);
    if (!sceneList.length) throw new Error('第' + (ei + 1) + '集：模型没返回分场');
    const characters = entityList(pack, 'characters');
    const props = entityList(pack, 'props');
    const bibleScenes = entityList(pack, 'scenes');
    const refPool = [];
    arr(pack && pack.assets).forEach((a) => {
      const kind = assetKindOf(a && a.kind);
      const name = str(a && a.name).trim();
      if (kind && kind !== 'voice' && name && !refPool.some((x) => x.name === name)) {
        refPool.push({ name, kind });
      }
    });
    const sceneShots = [];
    for (let si = 0; si < sceneList.length; si += 1) {
      if (job) {
        job.message = '第' + (ei + 1) + '/' + targets.length + '集：第' + (si + 1) + '/' + sceneList.length + '场分镜';
        job.progress = Math.min(0.98, base + slice * (0.25 + 0.7 * (si / sceneList.length)));
      }
      const {max} = planSegments(sceneList[si].body);
      const request = {
        system: shotsSystem,
        user: buildShotsUser({
          scene: sceneList[si], sceneNo: si + 1, sceneCount: sceneList.length,
          characters,
          assets: refPool.filter((a) => !characters.some((c) => c.name === a.name)),
          styleAnchor: str(pack && pack.bible && pack.bible.styleAnchor),
          sceneDesc: (bibleScenes.find((b) => str(sceneList[si].heading).includes(b.name)) || {}).desc || '',
          props,
        }),
        maxTokens: 8000,
      };
      const script=fidelity.parse(sceneList[si].body);
      const contentIssue=shots=>{
        const texts=shots.map(s=>sixPromptText(normalizeSix(s?.six)));
        return fidelity.compare(script,texts).issues.map(x=>x.reason).join('、') || coverageIssue(script,shots,texts);
      };
      const invalid = result => !arr(result?.shots).length || result.shots.length > max ||
        ensureNarration(sceneList[si].body, result.shots, true) ||
        ensureTravel(sceneList[si].body, result.shots, true) ||
        contentIssue(result.shots) || result.shots.some(shot => {
          const text=sixPromptText(normalizeSix(shot?.six));
          return !text || segmentIssue(text,shot.duration) || draftIssue(text,arr(shot.refs).length,arr(shot.voices).length,shot.voiceSpeakers);
        });
      let out = await askJson(askModel, request);
      const issue=invalid(out);
      if (issue) {
        out = await askJson(askModel, { ...request, user: request.user + (typeof issue==='string'?'\n'+issue:'') + '\n请核对素材、镜号、发声与字段结构，有图六字段，无图三字段。最多' + max + '段，每段最多11秒、36字对白，允许段内切镜。' });
        const failed=invalid(out);
        if (failed) throw new Error('第' + (si + 1) + '场结构、引用或时长不合格，每段最多11秒'+(typeof failed==='string'?'：'+failed:''));
      }
      sceneShots.push({ scene: si + 1, shots: arr(out && out.shots) });
    }
    let stats = null;
    await store.mutateProject(projectId, (p) => { stats = applyPack(p, ep.id, pack, sceneShots, { aspect }); });
    totalShots += num(stats && stats.shots, 0);
    doneEpisodes.push(ep.id);
    if (job) job.progress = Math.min(0.99, base + slice);
  }
  const updated = await store.readProject(projectId);
  const outProject = store && typeof store.decorate === 'function' ? store.decorate(updated) : updated;
  return { project: outProject, episodes: doneEpisodes.length, shots: totalShots };
}
