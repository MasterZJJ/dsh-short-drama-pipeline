/**
 * 剧本（整本 Markdown）— 0.39
 *
 * 小说导入后的第一件事：按「提示词设置 → 整本剧本」把整本小说改写成一份 Markdown 剧本；
 * 后面的立项 / 设定集 / 资产库 / 分场剧本都从这份剧本来，不再各自回小说原文里各写一套。
 *
 * 结构固定（用户手改之后仍然按这套口径对得上）：
 *
 *   # 《项目名》剧本
 *
 *   ## 第1集 · 章节标题
 *
 *   ### 第1场 夜·出租屋玄关
 *
 *   张烽（压着嗓子，气息发紧）：这剧情，我闭眼都能写。
 *
 * - `## 第N集` 是「集」的锚：分场剧本按它取这一集的正文，所以集号要连续；
 * - `### 第N场 时间·地点` 是「场」的锚：分场剧本直接按它拆回结构化的场（heading + body），
 *   不再另外调一次模型重写，用户改了剧本就等于改了分场；
 * - 其它 Markdown（标题、加粗、引用、列表）只是给人看的，解析时不影响取段落。
 *
 * 本文件零依赖：store / autofill / index 共用同一套解析口径。
 */

const str = (v) => (typeof v === 'string' ? v : (v == null ? '' : String(v)));
const arr = (v) => (Array.isArray(v) ? v : []);
const num = (v, d) => { const n = Number(v); return Number.isFinite(n) ? n : d; };

/** 剧本正文上限（字符）；超出的部分在保存时截掉，避免一个项目文件被撑爆。 */
export const SCREENPLAY_MAX = 400000;
/** 少于这个字数算「还没写」。 */
export const SCREENPLAY_MIN_CHARS = 30;

/** 集标题行：`## 第1集 · 夜·出租屋` / `## 第1集：……` / `## 第1集`。 */
const SECTION_RE = /^\s*##\s*第\s*([\d０-９零〇一二两三四五六七八九十百]+)\s*集\s*(?:[·・:：\-—|｜]\s*)?(.*)$/;
function episodeNumber(label) {
  const digits = label.normalize('NFKC').replace(/[〇两零一二三四五六七八九]/g,
    c => c === '〇' ? '0' : c === '两' ? '2' : String('零一二三四五六七八九'.indexOf(c)));
  if (/^\d+$/.test(digits)) return Number(digits);
  const m = digits.match(/^(?:([1-9])百)?0?(?:([1-9]?)十)?(\d)?$/);
  if (!m) return null;
  return Number(m[1] || 0) * 100 + (m[2] === undefined ? 0 : Number(m[2] || 1) * 10) + Number(m[3] || 0);
}
export function scriptMaterial(project, ep, options = {}) {
  const doc = String(project.screenplay?.text || '').trim() ? String(project.screenplay.text) : '';
  const index = project.episodes.findIndex(e=>e.id===ep.id);
  const no = Number(ep.chapterIndex)>0 ? Number(ep.chapterIndex) : index+1;
  const chapters = project.novel?.chapters || [];
  const chapter = chapters.find(c=>Number(c.index)===Number(options.chapter || no));
  const sections = [];
  let current;
  for (const line of doc.split(/\r?\n/)) {
    const m = line.match(/^\s*##\s*第\s*([\d０-９零〇一二两三四五六七八九十百]+)\s*集/);
    if (m) {
      current = {no:episodeNumber(m[1]), lines:[]};
      sections.push(current);
    } else if (current) current.lines.push(line);
  }
  const section = sections.find(s=>s.no===no);
  const single = project.episodes.length===1 && sections.length<=1;
  const scenes = ep.script?.scenes || [];
  const sources = {
    full:doc,
    episode:section ? section.lines.join('\n').trim() : single && !sections.length ? doc : '',
    chapter:String(chapter?.text || '').trim(),
    scenes:scenes.map((s,i)=>'### '+(s.heading || '第'+(i+1)+'场')+'\n\n'+s.body).join('\n\n').trim(),
    custom:String(options.custom || '').trim(),
  };
  const key = !options.source || options.source==='auto'
    ? single && doc ? 'full' : sources.episode ? 'episode' : sources.chapter ? 'chapter' : 'scenes'
    : options.source;
  if (!Object.hasOwn(sources,key)) throw Error('未知素材来源');
  const text=sources[key];
  const lines=text.split(/\r?\n/);
  const named=/^\s*(?:#{1,6}\s*)?(?:\*\*|__|【|\[)?((?:第\s*[\d０-９零〇一二两三四五六七八九十百]+\s*[幕场]|场\s*\d+)(?=$|[\s:：·、.。—\-】\]*_]).*)$/;
  const explicit=lines.some(line=>named.test(line));
  let part;
  let acts=0;
  const parts=[];
  for (const line of lines) {
    const match=line.match(named) || (!explicit && line.match(/^\s*#{3,4}\s+(.+)$/));
    if (match) {
      const heading=match[1].replace(/\*\*|__/g,'').replace(/[】\]]$/,'').trim();
      if (/^第[^场幕]*幕/.test(heading)) acts++;
      part={heading,body:[]};
      parts.push(part);
    } else if (/^\s*#{1,2}\s+/.test(line)) part=null;
    else if (part) part.body.push(line);
  }
  const rows=key==='scenes' ? scenes.map(({heading,body})=>({heading,body}))
    : parts.map(s=>({heading:s.heading,body:s.body.join('\n').trim()})).filter(s=>s.body);
  return {key,text,no,rows,acts,chapterTitle:key==='chapter'?chapter?.title:''};
}

/** 场标题行：`### 第1场 夜·出租屋玄关`（容错：`####` 也当场标题）。 */
const SCENE_RE = /^#{3,4}\s*(.+?)\s*#*\s*$/;
/** 没有 ### 时的兜底场号行：`第1场 …` / `场1 …`（允许加粗、方括号、井号前缀）。 */
const LOOSE_SCENE_RE = /^\s*(?:#{1,6}\s*)?(?:\*\*|__|【|\[)?\s*((?:第\s*[\d一二三四五六七八九十百]+\s*场|场\s*\d+)[^#*\n]*?)\s*(?:\*\*|__|】|\])?\s*$/;

/** 读入时的清洗：只认 text / title / source / 时间戳四个字段。 */
export function normalizeScreenplay(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const text = str(s.text);
  const source = str(s.source);
  return {
    title: str(s.title),
    text: text.length > SCREENPLAY_MAX ? text.slice(0, SCREENPLAY_MAX) : text,
    source: ['novel', 'manual', ''].indexOf(source) >= 0 ? source : '',
    updatedAt: num(s.updatedAt, 0),
    generatedAt: num(s.generatedAt, 0),
  };
}

/** 项目 / 文本都能传：返回 trim 过的剧本正文。 */
export function screenplayText(project) {
  if (typeof project === 'string') return project.trim();
  return str(project && project.screenplay && project.screenplay.text).trim();
}

/** 正文字数（去空白），和分场剧本的「字」口径一致。 */
export function screenplayChars(project) {
  return screenplayText(project).replace(/\s+/g, '').length;
}

/** 有正文、且字数过线（或已经能拆出场）就算剧本写好。 */
export function screenplayReady(project) {
  const text = screenplayText(project);
  if (!text) return false;
  return screenplayChars(text) >= SCREENPLAY_MIN_CHARS || parseScreenplayScenes(text).length > 0;
}

/** 把整本剧本拆成 { head, sections:[{ no, title, body }] }；body 不含 `## 第N集` 那行。 */
export function splitScreenplay(text) {
  const lines = str(text).split(/\r?\n/);
  const head = [];
  const sections = [];
  let cur = null;
  lines.forEach((line) => {
    const m = line.match(SECTION_RE);
    if (m && episodeNumber(m[1]) !== null) {
      cur = { no: episodeNumber(m[1]), title: str(m[2]).trim(), body: [] };
      sections.push(cur);
      return;
    }
    if (cur) cur.body.push(line);
    else head.push(line);
  });
  return {
    head: head.join('\n').trim(),
    sections: sections.map((s) => ({ no: s.no, title: s.title, body: s.body.join('\n').trim() })),
  };
}

export function screenplaySections(text) {
  return splitScreenplay(text).sections;
}

/** 找某一集的剧本段（按集号）；没有这一集返回 null。 */
export function screenplaySection(text, no) {
  const want = num(no, 0);
  if (!want) return null;
  return splitScreenplay(text).sections.find((s) => s.no === want) || null;
}

/** 把一集 / 一个场段拆成结构化的场：[{ heading, body }]。 */
export function parseScreenplayScenes(sectionText) {
  const lines = str(sectionText).split(/\r?\n/);
  const scenes = [];
  let cur = null;
  lines.forEach((line) => {
    // 兼容粘贴的场号，要求场号后有分隔符，避免把“第一场雨”误当成场头。
    const trimmed = line.trimStart();
    const m = trimmed.match(SCENE_RE) ||
      trimmed.match(/^(?:\*\*|__|【|\[)?((?:第\s*[\d０-９零〇一二两三四五六七八九十百]+\s*场|场\s*\d+)(?=$|[\s:：·、.。—\-】\]*_]).*)$/);
    if (m) {
      cur = { heading: cleanHeading(m[1]), body: [] };
      scenes.push(cur);
      return;
    }
    if (cur) cur.body.push(line);
  });
  return scenes
    .map((s) => ({ heading: s.heading, body: s.body.join('\n').trim() }))
    .filter((s) => s.heading || s.body);
}

function cleanHeading(value) {
  return str(value)
    .replace(/\*\*|__/g, '')
    .replace(/^[【\[]|[】\]]$/g, '')
    .trim();
}

function stripFence(text) {
  return str(text)
    .replace(/^\s*```[a-zA-Z]*\s*\n?/, '')
    .replace(/\n?```\s*$/, '')
    .trim();
}

/**
 * 模型输出的兜底解析：先按 `###` 拆；模型偷懒写成「第N场 …」行时按行拆；
 * 连场号都没有的单段正文，就当一场正文（compose 时补一个场号）。
 */
export function coerceScenes(text) {
  const raw = stripFence(text);
  if (!raw.trim()) return [];
  const strict = parseScreenplayScenes(raw);
  if (strict.length) return strict;
  const lines = raw.split(/\r?\n/);
  const scenes = [];
  let cur = null;
  lines.forEach((line) => {
    const m = line.match(LOOSE_SCENE_RE);
    if (m) {
      cur = { heading: cleanHeading(m[1]), body: [] };
      scenes.push(cur);
      return;
    }
    if (cur) cur.body.push(line);
  });
  const loose = scenes
    .map((s) => ({ heading: s.heading, body: s.body.join('\n').trim() }))
    .filter((s) => s.heading || s.body);
  if (loose.length) return loose;
  return [{ heading: '', body: raw.trim() }];
}

/** 结构化的场 → 剧本正文里的 `### 第N场 …` 段。 */
export function scenesToMarkdown(scenes) {
  const list = arr(scenes)
    .map((s, i) => ({
      heading: str(s && s.heading).trim() || ('第' + (i + 1) + '场'),
      body: str(s && s.body).trim(),
    }))
    .filter((s) => s.heading || s.body);
  return list
    .map((s) => '### ' + s.heading + (s.body ? '\n\n' + s.body : ''))
    .join('\n\n')
    .trim();
}

/** 一集 = { no, title, body }；body 是场段。 */
export function composeScreenplay({ name, head, sections }) {
  const list = arr(sections)
    .filter((s) => s && num(s.no, 0) > 0)
    .map((s) => ({
      no: num(s.no, 0),
      title: str(s.title).trim(),
      body: str(s.body).trim(),
    }))
    .sort((a, b) => a.no - b.no);
  const title = '# 《' + (str(name).trim() || '未命名短剧') + '》剧本';
  const parts = list.map((s) => '## 第' + s.no + '集' + (s.title ? ' · ' + s.title : '') + (s.body ? '\n\n' + s.body : ''));
  return [str(head).trim() || title].concat(parts).filter(Boolean).join('\n\n') + '\n';
}

/**
 * 合并：只替换这几集，其它集和文档开头（用户可能在标题下面写了说明）原样保留。
 * 整本重生成和单集重生成都走它，避免单集生成把别的集吃掉。
 */
export function mergeScreenplay(existingText, incoming, name) {
  const cur = splitScreenplay(existingText);
  const map = new Map();
  cur.sections.forEach((s) => map.set(s.no, s));
  arr(incoming).forEach((s) => {
    const no = num(s && s.no, 0);
    if (!no) return;
    map.set(no, { no, title: str(s.title).trim(), body: str(s.body).trim() });
  });
  if (!map.size) return str(existingText);
  return composeScreenplay({
    name,
    head: cur.head,
    sections: [...map.values()].sort((a, b) => a.no - b.no),
  });
}

/** 剧本文本里出现的集号（升序），给「哪些集还没有剧本」用。 */
export function screenplayEpisodeNos(text) {
  return splitScreenplay(text).sections.map((s) => s.no).filter((n) => n > 0);
}
