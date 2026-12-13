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
  const spoken = [];
  let beats = 0;
  const visual = /^(?:动作|场面|场景|画面|环境|布景|时间|地点|人物|角色设定|服装|灯光|光线|光影|景别|镜头|机位|运镜|转场|出场|道具|特效|音效|音乐|拟音|字幕|屏幕|备注|描述|视觉|构图|氛围|背景|action\b|visual\b|camera\b|sfx\b)/i;
  for (const raw of str(body).split(/\r?\n/)) {
    const line = raw.replace(/^\s*[-*#>•\s]+/,'').replace(/\*\*/g,'').trim();
    if (!line) continue;
    const tag = line.match(/^([^：:\n]{1,40})[：:]\s*(.*)$/);
    const label = tag && tag[1].replace(/[（(][^）)]*[）)]/g,'').trim();
    const parts = [...line.matchAll(/<d>([\s\S]*?)<\/d>/gi)];
    if (parts.length) spoken.push(...parts.map(m=>m[1]));
    else if (label && !visual.test(label) && !/[，。；、！？,;!?]/.test(label) &&
             (/^(?:旁白|画外音|对白|台词|独白|解说|配音|VO\b)/i.test(label) || label.length <= 12)) {
      spoken.push(tag[2].replace(/[（(][^）)]*[）)]/g,''));
    } else {
      const action = label && visual.test(label) ? tag[2] : line;
      beats += action.split(/[。！？；;!?]+/).filter(x=>x.trim()).length;
    }
  }
  const speech = dialogueFloor(spoken.map(t=>'<d>'+t+'</d>').join(''));
  const speechParts = Math.max(1, Math.ceil((speech - 2) / 9));
  const count = Math.max(speechParts, Math.ceil(beats / 5));
  return { count, max: count === 1 ? 1 : count + 1 };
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
  const lines = [];
  for (const line of str(body).split(/\r?\n/)) {
    const m = line.replace(/\*\*/g,'').match(/^\s*[-•#\s]*(?:旁白|解说(?:词)?|画外音|narrator|V\.?O\.?)\s*(?:[（(【][^）)】]*[）)】])?\s*[：:]\s*(.+)$/i);
    if (m) {
      const words = m[1].trim().replace(/^<d>\s*(?:\[Chinese\])?\s*|<\/d>$/gi,'').replace(/^“(.*)”$/,'$1').trim();
      if (words) lines.push(words);
    }
  }
  return lines;
}

export function narrationGuide(body) {
  const lines = narrationLines(body);
  if (!lines.length) return '';
  return '\n本场有明确旁白，即使空镜也必须发声。旁白不是后期另配的环境声。将下列原句按顺序各写一次，放在 detailed_description 中，使用 The off-screen narrator (S1) says it in a clear, natural voice: <d>[Chinese] 原句</d>。旁白不占画面主体，不要新增人物，不让画中人对口型。voices 包含旁白音色。不要禁止人声。原句：\n' + lines.join('\n');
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
export function ensureNarration(body, shots, sixMode=false) {
  const lines = narrationLines(body);
  if (!lines.length || !shots.length) return '';
  const prompts = shots.map(s => str(sixMode ? s?.six?.detailed_description : s?.videoPrompt));
  const spoken = prompts.flatMap(t => [...t.matchAll(/<d>\s*(?:\[Chinese\])?\s*([\s\S]*?)<\/d>/gi)].map(m=>m[1].trim()));
  const clean = x=>x.replace(/[\s\p{P}]/gu,'');
  if (!spoken.length && shots.length===1 && prompts[0].trim()) {
    const text = prompts[0];
    const at = text.search(/^\s*(?:overall_soundscape|non_diegetic_music)\s*:/im);
    const pos = at < 0 ? text.length : at;
    const cue = lines.map(line=>'The off-screen narrator (S1) says it in a clear, natural voice with brief pauses and a crisp finish: <d>[Chinese] ' + line + '</d>').join('\n');
    const out = text.slice(0,pos).trimEnd() + '\n' + cue + (pos<text.length ? '\n\n'+text.slice(pos).trimStart() : '');
    if (sixMode) shots[0].six.detailed_description=out;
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
      if (sixMode) shots[i].six.detailed_description=out;
      else shots[i].videoPrompt=out;
    }
  }
  return '';
}

export function segmentIssue(text, duration) {
  if (dialogueFloor(text) > 11) return '台词超过11秒，请按语义拆段并保留原文';
  if (num(duration, 8) > 11) return '整段超过11秒，请重排段内镜头，每段最多11秒';
  const limit = Math.max(4, Math.round(num(duration,8)), dialogueFloor(text));
  for (const m of str(text).matchAll(/\bAt\s+(\d+):(\d+(?:\.\d+)?)/gi)) {
    if (Number(m[1])*60 + Number(m[2]) >= limit) return '镜头时间码必须小于本段时长';
  }
  return '';
}

// 保护台词及说话人顺序，并核对参考标记。允许改写镜头描述。
export function rewriteIssue(before, after) {
  if (isNarrated(before) && !isNarrated(after)) return '优化稿丢失了画外音标记，已保留原稿';
  const signature = text => str(text).match(/\[Shot\s+\d+\]|<d>[\s\S]*?<\/d>|<\/?d>|\(S\d+\)|<?\b(?:Picture|Audio|Subject)\s+\d+\b>?/gi) || [];
  const a = signature(before), b = signature(after);
  if (a.length !== b.length || a.some((v, i) => v !== b[i])) {
    return '优化稿改变了台词、说话人或参考编号，已保留原稿';
  }
  return '';
}

export const rewriteGuide = '保留原有旁白的 off-screen narrator 标记，不能改为画内角色发言。保留段内所有 [Shot N]、切镜顺序及原有镜头数量；段内可多镜头，总长最多11秒。逐字保留每个 <d> 台词块及其说话人，按原顺序原样保留 Subject、Picture、Audio 编号及 (S1) 等标记。沿用原有字段结构、人物外观、服装与空间关系。以眼神、呼吸和手部动作表现情绪，保留动作起点与落点。';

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
        "summary": "One visible sentence about what happens.",
        "retention_analysis": "The woman and the hallway are fully_preserved; the door is partially_preserved (it opens at the end).",
        "detailed_description": "[Shot 1] ... [Shot 2] At 00:04.000, ...",
        "overall_soundscape": "Room tone, rain on the window, a paper rustle. No music, no speech.",
        "non_diegetic_music": "None."
      },
      "refs": ["角色名", "场景名"],
      "voices": ["角色名"]
    }
  ]
}`;

/** H3 的六段式顺序与写作口径；拼在技能正文之后，避免模型漏字段。 */
const FORMAT_CONTRACT = `
【H3 六段式硬契约（字段名、顺序不可改）】
subject_definitions / summary / retention_analysis / detailed_description / overall_soundscape / non_diegetic_music

【照这个结构写（内容换成你的戏，格式不要变）】
subject_definitions:
<Subject 1> is the young man in Picture 1: twenty-eight, messy short hair, dark circles, a pilled grey hoodie, oil stains on his fingers. Image used to lock his appearance.
<Subject 2> is the machine in Picture 2: one metre tall, grey-white shell, a single movable index finger, a black glass panel for a head. Image used to lock the prop.
<Subject 3> is the laboratory in Picture 3: a cold blue-grey industrial room, one workbench at the centre, one door on the left, one shelf on the right. Image used to lock the space.

summary:
reference generation — The young man sets the pen down, turns to the machine and asks whether it will sign.

retention_analysis:
<Subject 1> (image): fully_preserved — face, hair, hoodie and oil stains retained.
<Subject 2> (image): partially_preserved — shell, finger and glass panel retained; the finger moves in shot 2.
<Subject 3> (image): fully_preserved — workbench, door, shelf and light position retained.

detailed_description:
Photoreal live-action, cold blue-grey palette. One hard pool of white light falls from the ceiling lamp onto the workbench, thin dust crosses the beam, a blurred steel shelf edge sits in the near foreground.
The camera stays on the same side of them throughout; <Subject 1> is on the left, <Subject 2> is on the right.
[Shot 1] Medium shot, 45-degree side angle, static; inside <Subject 3>, <Subject 1> sits at the workbench with a pen in his right hand, the pen tip above the signature line, his eyebrows drawn low; the door stays shut.
[Shot 2] At 00:03.500, the camera cuts to a medium close-up, slightly low angle, sliding forward 12 cm over two seconds on a rail; <Subject 1> lays the pen down and turns his head toward <Subject 2>, his jaw tight, his throat moving once in a swallow, and the man with a low, dry, slightly hoarse voice (S1) says it through his teeth, each syllable short and bitten off, the last word dropping under his breath: <d>[Chinese] 你到底签不签？</d> <Subject 2> stays still on the bench.

overall_soundscape:
Low room tone, a faint electrical hum, one soft click of a pen on metal, a chair creaking once.

non_diegetic_music:
None.

【台词的发声位 · 每句台词都要有情绪语气】
- 结构：the <角色> with a <音高/音质/年龄感> voice (Sx) says it <音量/气口> <语速与咬字> <情绪落点>: <d>[Chinese] 台词</d>
- 「says it」后面必须跟 2-3 个**可听见**的发声动作：音量（压着嗓子 / 几乎贴耳 / 提到更高一截）、气口（憋住气 / 换气声 / 气不够用）、语速与咬字（一字一顿 / 短促连击 / 拖长尾音）、情绪落点（把话按下去 / 顶出来 / 说到一半咽回去 / 尾音落下或抬起）。全部写成物理描述。
- 禁心理词（angry / sad / nervous / 心如死灰 / 感到愤怒）、禁比喻、禁否定词、禁音乐词；这句台词的情绪只能靠「它是怎么被说出来的」来体现。
- 同一段内同一说话人的**音色短语**（音高 / 音质 / 年龄感 + (Sx)）一字不改；变的是**情绪与语速**。同一说话人两句台词的发声位不许雷同。
- 发声位配方（照这个结构用，换成这一句的情绪；配方里出现的都是可听见的物理描述，直接抄句式、换情绪）：
  【怒】
  · 压着火的狠劲：says it through his teeth, each syllable short and bitten off, the last word dropped under his breath
  · 爆发式怒：says it loud in one hard rush, the voice pushed up from the chest, the last word tearing off
  · 咆哮：says it at the top of the voice, the words tearing out of the throat, the last syllable cracking
  · 越平静越狠：says it slow and level, each word set down on its own, the ending settling flat and hard
  【哭 / 战栗】
  · 强忍眼泪：says it in a thin voice held tight, the edges of the words shaking, the last one pinched shut
  · 崩溃大哭：says it with the voice breaking in the middle, the words running wet, the last one coming out as breath alone
  · 哽咽（咽回去）：says it with the throat closing, the words half swallowed, the last one trailing into a breath
  · 边哭边硬撑：says it with the voice shaking between breaths, the words coming out in pieces, the last one holding on
  · 怕到发抖：says it fast and thin, the voice trembling on every word, the last one jumping away
  【其他高频】
  · 疲惫麻木：says it flat and tired, the words running out of air, the last one trailing away
  · 强撑镇定：says it evenly on a held breath, the words placed down flat, the last one trailing into the room tone
  · 急切：says it fast with the breath running out, the words piling on top of each other
  · 心虚躲闪：says it half to one side, the words coming out in pieces, the last one let go early
  · 冷判宣判：says it slow and level, each word set down on its own, the ending settling flat
  · 嘲讽：says it lightly with the words held back, the last one landing with a small bite
  · 央求：says it low and unsteady, the words pushed out one by one, the last one held open
  · 认了泄气：says it with the air gone out of it, the words sinking lower, the ending left open
  · 机械（机器 / 播报）：says it in the same flat register, each word equal in weight, the last one landing with a click

【写死的规则】
- 六段正文一律英文；只有 <d> 内保留中文台词。台词只能来自本场剧本，一字不改。
- detailed_description 开场先写：风格 + 光位（光源/方向/光质）+ 空气介质（尘/烟/雾）+ 前景遮挡，再写正向越轴不变式，再进 [Shot]。
- 每个 [Shot] 的行头必须写：景别 + 机位角度 + 运镜（static / the camera holds still / the camera cuts to / sliding forward N cm over N seconds on a rail）；分号后只写可见动作与状态。
- 所有人物、场景、道具在正文一律用 <Subject N>，不许用“the young man / the machine”这类普通名词代替已定义主体；定义了就必须在本段正文出现。
- 首镜写 [Shot 1]；后续写 [Shot 2] At 00:03.500, 时间严格递增且小于本段时长；切镜只用 the camera cuts to / the shot cuts to。
- 每段内部可有一个或多个 [Shot]；一个 [Shot] 只做一个主要动作；文戏 70% 用固定机位。
- 门窗状态必须显式写（the door stays shut / the door hangs open），人不许穿过门洞；画外敲门等动作只放 overall_soundscape，不写进正文。
- 情绪只写眉/眼/口/颌的可见动作（画面描写层）；不写 angry / sad / nervous / 比喻 / 心理动词 / 否定词 / 音乐词。台词的情绪走上面的【发声位】，不写进画面动作。
- overall_soundscape 只写环境声与拟音，不写人声、不写音乐；non_diegetic_music 固定 "None."。
- 参考图编号 <Picture N> 与本段 refs 数组顺序一一对应；refs 最多 5 个，按实际使用顺序列。
- 末镜最后一句写 the camera holds still and the frame holds for one second. 做定格。
`;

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
    FORMAT_CONTRACT,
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

async function loadH3Example(skill) {
  const base = str(skill && skill.basePath);
  if (!base) return '';
  try {
    const text = await fs.readFile(path.join(base, 'references', 'examples.md'), 'utf8');
    const start = text.indexOf('## 样例一');
    const end = text.indexOf('## 样例二');
    if (start < 0) return '';
    let chunk = text.slice(start, end > start ? end : start + 5200).trim();
    const note = chunk.indexOf('**这一段做对了什么**');
    if (note > 0) chunk = chunk.slice(0, note).trim();
    return chunk.replace(/^```[a-z]*\s*$/gim, '').replace(/^```\s*$/gm, '').trim();
  } catch { return ''; }
}

export function buildShotsSystem(skill, example) {
  return [
    '你是「漫剧老李 / forest-laoli-h3」的 H3 分镜执行器。下面的技能全文是硬规则，必须遵守。',
    '<skill>',
    str(skill && skill.content),
    '</skill>',
    FORMAT_CONTRACT,
    example ? '【技能自带官方样例（只照结构；画幅、风格、人物以本项目的视觉锚与参考主体为准，内容不要照抄）】\n' + example : '',
    '【任务标记：' + SHOTS_MARK + '】',
    '把用户给出的一场戏写成可直接投 H3 Ref2VA 的分镜段。',
    '只输出一个 JSON 对象：不要 Markdown 代码块、不要解释、不要注释、不要在 JSON 前后加任何字。',
    'JSON 结构必须严格如下：',
    SHOTS_SCHEMA,
    '注意：上面 JSON 里的字段值只是占位，实际六段内容必须按【照这个结构写】的密度写满；schema 不是长度上限。',
    '硬要求：',
    '1) 每段4-11秒，按本场内容决定时长，允许段内多镜头。',
    '2) six 的六个字段必须全部有值，正文英文；只有 <d> 里保留中文台词。',
    '3) 台词只能来自本场剧本，原文一字不改；没有台词的段 overall_soundscape 只写环境声与拟音。',
    '4) refs 只能从用户列出的参考主体里选，按 <Picture N> 的使用顺序排，最多 5 个；角色 + 场景优先，道具按需。',
    '5) 不要写 <Audio N>；不要把段标题、场标题、制作说明写进 detailed_description。',
    '6) 不要写“不要越轴”“镜头不要动”这类否定句；要写正向不变式（The camera stays on the same side of them throughout.）。',
    '7) 每段只完成一个主要动作；台词段以 the camera holds still + 换嘴切镜为主。',
    '台词按每秒约四个汉字，另留两秒给气口和反应。每段不超过36字，长句在语义停顿处跨段衔接，不删字。保持人物服装、视线、持物手和运动方向连续。',
    '8) non_diegetic_music 固定 "None."；overall_soundscape 禁人声、禁音乐。',
    '9) 每句 <d> 前必须写发声位：says it + 2-3 个可听见的发声动作（音量、气口、语速咬字、情绪落点）。只写音色与语速（says at a slow pace）算不合格——那样模型会平着念。',
    '10) 同一说话人：音色短语（音高/音质/年龄感 + (Sx)）全段一字不改；发声位（情绪与语速）逐句变化，同一个人的两句台词不许用同一句发声位。',
    '11) 本场剧本里每句台词的语气位要落到发声位上：剧本写「压着火，一字一顿」，发声位就写成 through his teeth, each syllable short and bitten off 这类可听见的物理描述。',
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
  lines.push(segmentGuide(planSegments(scene.body)) + narrationGuide(scene.body));
  lines.push('可用参考主体（refs 只能从这里选；名字必须原样复制）：');
  characters.forEach((c) => lines.push('- ' + c.name + '（角色）' + (c.desc ? '：' + c.desc : '')));
  assets.forEach((a) => lines.push('- ' + a.name + '（' + (a.kind === 'scene' ? '场景' : a.kind === 'prop' ? '道具' : '参考') + '）'));
  lines.push('');
  lines.push('每段的 six.subject_definitions 里，<Subject N> 必须对应 refs 数组的第 N 项（<Picture N>）；正文里也只用 <Subject N> 指代它们。');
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
  H3_KEYS.forEach((k) => { six[k] = str(source && source[k]).trim(); });
  return six;
}
/** 六个大块 → 一条 H3 提示词正文（空块跳过、顺序固定）。 */
function sixPromptText(six) {
  return H3_KEYS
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
      if (!six.detailed_description || !six.summary) return;
      const sceneIndex = Math.max(0, Math.min(sceneIds.length - 1, num(group.scene, 1) - 1));
      const refAssets = [];
      arr(raw && raw.refs).forEach((name) => {
        const parent = byName.get(str(name).trim())
          || p.assets.find((a) => a.kind !== 'voice' && a.name === str(name).trim());
        const asset = mainSceneImage(p, parent);
        if (asset && refAssets.indexOf(asset) < 0 && refAssets.length < 9) refAssets.push(asset);
      });
      const voiceIds = [];
      arr(raw && raw.voices).forEach((name) => {
        const asset = p.assets.find((a) => a.kind === 'voice' && a.name === str(name).trim() && a.audioFile);
        if (asset && voiceIds.indexOf(asset.id) < 0 && voiceIds.length < 3) voiceIds.push(asset.id);
      });
      const narrator = isNarrated(six.detailed_description) && narratorCard(p);
      if (narrator && !voiceIds.includes(narrator.id) && voiceIds.length < 3) voiceIds.push(narrator.id);
      shots.push({
        id: uid('sh'),
        no: shots.length + 1,
        sceneId: sceneIds[sceneIndex] || '',
        title: str(raw && raw.title).trim() || ('第' + (shots.length + 1) + '段'),
        duration: Math.min(11, Math.max(4, num(raw && raw.duration, 8), dialogueFloor(six.detailed_description))),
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
      });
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
  const example = await loadH3Example(skill);
  const shotsSystem = buildShotsSystem(skill, example);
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
      const invalid = result => !arr(result?.shots).length || result.shots.length > max ||
        ensureNarration(sceneList[si].body, result.shots, true) ||
        result.shots.some(shot => segmentIssue(shot?.six?.detailed_description, shot?.duration));
      let out = await askJson(askModel, request);
      if (invalid(out)) {
        out = await askJson(askModel, { ...request, user: request.user + '\n请修正段数或时长：最多' + max + '段，每段最多11秒、36字对白，允许段内切镜。' });
        if (invalid(out)) throw new Error('第' + (si + 1) + '场段数或时间不符合要求，每段最多11秒');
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
