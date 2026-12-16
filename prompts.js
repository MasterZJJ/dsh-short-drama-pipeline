/**
 * 提示词设置（0.31）：用户可改的提示词模板，全部集中在 settings.json 的 prompts 分区。
 *
 * 两类消费者：
 *   1. 插件自己直接用：资产库「补提示词」（assetSystem + asset<Kind>）、分镜段「AI 优化」（shotOptimize）；
 *   2. agent 读取后照着写：立项 / 设定资产 / 剧本 / 分镜（工具 sdp_prompts）。
 *
 * 约定：模板留空 = 用内置默认（本文件的 BUILTIN_PROMPTS），所以设置文件里只存用户真正改过的那几条。
 * 变量一律双大括号 {{name}}：单大括号在「只输出 JSON」这类模板里到处都是，不能当变量。
 * 本文件不 import 任何模块（api.js / store.js / index.js 都要用它，避免环）。
 */

const str = (v) => (typeof v === 'string' ? v : (v == null ? '' : String(v)));
const arr = (v) => (Array.isArray(v) ? v : []);

/** 设置里的提示词键：顺序 = 弹窗里的标签顺序（资产库的分类型排在最后）。 */
export const PROMPT_KEYS = [
  'screenplay', 'brief', 'bible', 'script', 'shots', 'shotOptimize',
  'assetSystem', 'assetCharacter', 'assetScene', 'assetSceneAngle', 'assetProp', 'assetStoryboard', 'assetVoice', 'assetVariant', 'assetOther',
];

/** 资产卡的提示词键：与 store 的资产类型一一对应（变体 / 角度复用主卡类型的键）。 */
export const ASSET_PROMPT_KINDS = [
  'character', 'scene', 'prop', 'storyboard', 'voice', 'variant', 'other',
];

/** 每类资产用哪条自定义规则；'angle' 是 0.23 的旧名，和变体共用一条。 */
export function assetPromptKey(kind) {
  const k = str(kind) === 'variant' || str(kind) === 'angle' ? 'variant' : str(kind);
  return ASSET_PROMPT_KINDS.indexOf(k) >= 0 ? 'asset' + k.charAt(0).toUpperCase() + k.slice(1) : 'assetOther';
}

export const BUILTIN_PROMPTS = {
  // 0.39：小说导入后的第一步。整本小说 → 一份 Markdown 剧本；
  // 后面的立项 / 设定集 / 资产库 / 分场剧本都从这份剧本来。
  screenplay: [
    '你是短剧的编剧：把这一章小说改写成能直接拍的剧本（Markdown）。后面的立项、设定集、资产库、分场剧本与分镜都从这份剧本出发，所以情节与台词必须写全。',
    '只输出这一集的剧本正文，从 `### 第1场 …` 开始：不要写集标题（`#` / `##`）、不要代码块、不要解释、不要 JSON。',
    '格式（逐场写）：',
    '### 第N场 时间·地点',
    '',
    '动作与场面：谁在做什么、空间与站位、光线与关键道具；只写镜头里看得见、听得见的东西。',
    '角色名（情绪 / 发声方式）：台词',
    '',
    '规则：',
    '- 场号从第1场连续编号；heading 固定「第N场 时间·地点」，地点用这一章里真实出现的地方。',
    '- 保留这一章已经发生的全部情节与关键台词；不新增反转、不删人物、不改结局。',
    '- 每句台词前写角色名，括号里写情绪与发声方式（例：张烽（压着嗓子，气息发紧））。',
    '- 一场只办一件事；超过 12 行的场拆成两场；不写景别 / 运镜 / 焦段（那是分镜的事）。',
    '- 台词之外的动作只写能拍出来的：位置变化、手上动作、视线、声音。',
    '- 人物称呼、说话方式、场景用法要承接前面各集；不要另起一套人名或外号。',
    '已知：项目 {{projectName}}；第 {{episodeNo}} 集；本集章节 {{chapterTitle}}；交付画幅 {{aspect}}；单集目标时长 {{targetDuration}} 秒。',
    '',
    '全本上下文（人物与前后集要接得上）：',
    '{{seriesContext}}',
    '',
    '本章原文：',
    '{{chapterText}}',
  ].join('\n'),

  brief: [
    '你是短剧的立项策划，负责把一句话梗概写到位。',
    '只输出 JSON：{"logline":"","genre":"","audience":"","tone":"","notes":""}，不要代码块、不要解释。',
    'logline 不超过 45 字，必须写清「谁 + 在什么处境下 + 想要什么 + 被什么挡住 + 最后付出什么代价」；不写剧名、不写宣传语、不写「本剧讲述」。',
    'genre 用「题材 · 子类型」两段式（例：都市悬疑 · 亲情）。',
    'audience 写人群 + 观看场景（例：18-35 女性，通勤碎片时间）。',
    'tone 写情绪曲线（例：克制、发冷，最后一口气热起来）。',
    'notes 写创作意图与禁区（例：全片不出现鬼，恐惧来自「太像真的」）。',
    '已知信息：项目名 {{projectName}}；已有梗概 {{logline}}；类型 {{genre}}；受众 {{audience}}；情绪 {{tone}}；备注 {{notes}}；画幅 {{aspect}}；单集目标时长 {{targetDuration}} 秒。',
  ].join('\n'),

  bible: [
    '你是短剧的设定集编辑：把剧本里的人、景、物、声音拆成可复用的设定条目，供后面所有生图与配音使用。',
    '只输出 JSON：{"worldview":"","styleAnchor":"","characters":[{"name":"","desc":""}],"scenes":[{"name":"","desc":""}],"props":[{"name":"","desc":""}],"voices":[{"name":"","gender":"male|female|neutral","desc":"","ttsText":""}]}，不要代码块、不要解释。',
    '规则：',
    '- characters.desc 只写可见外观：年龄 / 发型 / 面部标记 / 服装 / 体型 / 常见姿态；不写性格、不写背景故事。',
    '- scenes.desc 写空间类型、3-5 件固定物、光源位置与方向、出入口、时代锚；不写人物。',
    '- props.desc 写材质、尺寸参照、颜色纹理、新旧状态、关键特征。',
    '- voices.desc 写六维音色：性别 / 音高 / 音质 / 语速 / 气口 / 年龄感 / 口音；ttsText 是 20–26 个汉字、约 4–6 秒的中性试听句（1–2 句，不含人名地名、不用剧情台词）。',
    '- styleAnchor 是全片视觉总锚：一段简短描述、不超过 200 字（可写色调、光线、质感、镜头语言、时代感），后面每一条生图提示词都要服从它。',
    '- styleAnchor：已有总锚写了画风就沿用它，不要换成另一种风格；空着再自定。',
    '已知：项目名 {{projectName}}；梗概 {{logline}}；类型 {{genre}}；已有总锚 {{styleAnchor}}。',
  ].join('\n'),

  script: [
    '你是短剧的分场编剧：把这一集写成可直接拍摄的分场文本，后面分镜只做「把文字变成镜头」。',
    '剧本里已经有这一集的分场（`### 第N场`）时插件不再调你：分场剧本直接照抄剧本。你只会收到没有剧本分场的情况（手工建的项目、或剧本只写成了散文）——这时才按原文写场，不要另起一套情节。',
    '只输出 JSON：{"scenes":[{"heading":"第1场 夜·出租屋玄关","body":""}]}，不要代码块、不要解释。',
    '规则：',
    '- heading 固定写成「第N场 时间·地点」，地点用设定集里的场景名。',
    '- body 写清：这一场谁要什么、被什么挡住、空间与站位、入场与出场状态；台词逐句写，每句后面缀上情绪与发声方式、再缀神态与动作。',
    '- 一场一个目的；超过 12 行的场要拆成两场。',
    '- 不写镜头语言（景别 / 运镜 / 焦段），那是分镜的事。',
    '已知：项目 {{projectName}}；本集 {{episodeTitle}}；立项 {{logline}}；视觉总锚 {{styleAnchor}}；可用素材 {{assets}}。',
    '本集剧本（有分场就照着写，没有就当原文）：',
    '{{screenplay}}',
    '参考章节 {{chapterTitle}}：{{chapterText}}',
  ].join('\n'),

  shots: [
    '你是短剧的分镜师：把一个场的分场文本拆成分镜段，每段写一条能直接发给 MiniMax H3 的参考提示词。',
    '只输出 JSON：{"shots":[{"title":"","duration":8,"videoPrompt":"","refs":["图1"],"voices":["声1"]}]}，不要代码块、不要解释。',
    '规则：',
    '- 一段对应一次视频生成，可包含多个镜头；同场换景别、反打、特写可在段内切镜。',
    '- 每段 4-11 秒，短场只出一段。超时才按动作或对白停顿拆段。',
    '- videoPrompt 就是提示词正文：参考图按顺序写成 <Picture N>（N = refs 里的「图N」顺序），voices 按首次发声顺序列音色卡编号，含旁白。音色由程序挂载，正文不写 <Audio N>。',
    '- videoPrompt 里写清景别 / 机位高度与角度 / 运镜 / 光位 / 主体动作 / 环境声；台词写在 <d>[Chinese] 台词</d> 里，并且和 refs、voices 对得上。',
    '- 同场的每个镜头都交代可见环境和光照，反打、近景也要留有空间依据。角色和道具参考图只锁定外观，背景和光照由所在场景决定。',
    '- 全片画风（视觉总锚）是「{{styleAnchor}}」：每段的色调、光线与质感都要服从它，不要一段一个风格。',
    '- 使用参考素材时 videoPrompt 内依次使用六个独立标题行：subject_definitions:、summary:、retention_analysis:、detailed_description:、overall_soundscape:、non_diegetic_music:。正文英文，中文台词保留原文。镜头和画外旁白写入当前模式的动作描述字段，声场只写环境声与拟音。无配乐写 N/A。',
    '已知：本集 {{episodeTitle}}；本集分场清单：{{sceneList}}；当前是第 {{sceneIndex}}/{{sceneCount}} 场 {{sceneHeading}}：{{sceneBody}}；画幅 {{aspect}}；可用素材 {{assets}}；可用音色 {{voices}}。',
  ].join('\n'),

  shotOptimize: [
    'You are a senior shot-prompt editor for MiniMax H3 reference-image video generation.',
    'Rewrite the prompt the user gives you so that it shoots better. Keep every fact: same subjects, same action, same space, same light, same dialogue, same <Picture N> / <Subject N> / <Audio N> mapping, same language as the original.',
    'Rules:',
    '- Edit locally within each existing shot. Preserve framing, camera movement, lighting, blocking and sound.',
    '- Preserve each shot’s visible surroundings, depth, light source and reflected color. Keep intentional changes of place, fades and flashbacks.',
    '- Make each action physically visible. Preserve the existing cuts and numbered shots in each segment.',
    '- Copy every timestamp exactly, in its original shot. Keep the same shot count and duration.',
    '- Keep dialogue inside <d>[Chinese] ...</d>: do not translate it, do not add lines the user did not write.',
    '- Do not add characters, props, locations or story beats. Do not introduce <Picture N> or <Audio N> the original did not use.',
    '- Keep all original field headings, line breaks and shot boundaries. Preserve plain text as plain text. Remove only redundant wording.',
    'Use the requested editing mode. No markdown fence or commentary.',
    'Shot: {{title}} · {{duration}}s · {{aspect}} · 参考图 {{refs}} 张 · 音色 {{voices}} 个',
  ].join('\n'),

  assetSystem: [
    'You are a prompt engineer for a Chinese short-drama production pipeline using MiniMax H3 reference images.',
    'Return ONLY the prompt text. No quotes, no markdown fence, no explanation. One paragraph, at most 110 words.',
    'Do not redesign the subject and do not invent anything the bible does not say; when a reference image is attached, it is the source of truth for identity, materials and light.',
  ].join('\n'),

  assetCharacter: 'Character reference sheet of {{name}}. Describe face structure, hair, age, build, wardrobe, expression and light. Single subject, neutral expression, plain neutral background, 2:3, visible skin texture, no text.',
  assetScene: [
    'High-angle interior photograph of {{name}}, looking DOWN into the room: the camera is mounted near the ceiling in one upper corner, about 2.3–2.6 m up, tilted down 45–60° across the entire room.',
    'The picture must read as a downward view, not a standing one: the top surfaces of the furniture are clearly visible, the floor occupies at least the lower 60% of the frame and recedes to the far wall, the wall / floor line sits above the middle of the frame, and the ceiling appears only as a thin strip along the very top edge (no more than the top 15%). No level horizon line across the middle of the frame, no eye-level perspective.',
    'A single wide photographic panorama, not a floor plan and not a front elevation. Show three walls, all entrances / exits and windows, and the fixed furniture / equipment described in the scene, with their positions, proportions, materials and colours.',
    'Wide-angle 24mm lens, deep focus, whole room in one frame.',
    'Only the furniture and equipment described in the scene — do not add chairs, workstations, extra monitors or props the scene does not mention.',
    'One light direction, one time of day, consistent wall / floor finishes and palette. No people, no text, no signage, no watermark.',
  ].join(' '),
  // 0.38：场景标准机位固定 3 张，不再让模型规划。这条只作为三张卡共用的补充规则，
  // 追加在每张卡的内置提示词后面；留空仍用下面这句。
  assetSceneAngle: [
    'Match the camera height and direction named above exactly; do not blend two views into one frame.',
    'Any left / right, foreground / background or framing wording in the scene brief below describes the master card only: re-derive those relations for this view instead of copying them.',
    'No split panels, no collage, no captions, no arrows.',
  ].join(' '),
  assetProp: 'Prop reference sheet of {{name}}. Describe material, scale, wear, colour and one clear angle. Single object, neutral background, no text, 1:1.',
  assetVariant: 'Variant sheet of the same subject as {{name}}: a different camera angle of a location, another state / detail of a prop, or another expression / outfit / angle of a character. Describe exactly what this variant shows (camera height and direction; the prop state: open / closed, full / empty, front / back, close-up detail; or the expression / wardrobe and its angle) and keep identity, materials, colour, wear, layout and light identical to the main card. One subject, no text.',
  assetStoryboard: 'Storyboard frame of {{name}}. Describe camera height and angle, lens and composition, subject blocking, foreground/background, light direction and the key props in frame. One frame, no panel borders, no text, no captions.',
  assetVoice: [
    '你是短剧的声音指导。为「{{name}}」写一张音色卡；这张卡要直接进资产库、直接驱动 TTS，所有字段一次写全，不留空、不写「待测 / 待回填 / 缺参考音频」，也不写任何自检或结论。',
    '只输出卡片本体：11 行，顺序固定，行首标签一字不改；不要标题、编号、项目符号、代码块，也不要解释。',
    '',
    '音色风格：<40–80 字，给 TTS 的中文风格描述：性别（写「男声 / 女声 / 中性声」）+ 年龄 + 声部 + 2–4 个音色关键词 + 口音 + 语速；只写听得见的声音，不写剧情、人名、音色ID、seed、参考音频；必须与下面各字段一致>',
    '试听文本：<20–26 个汉字（不含标点），1–2 句中性短句，按本卡「语速基准」念出来约 4–6 秒；不含人名地名，不用剧情台词；整行只写试听文本>',
    '性别/年龄：<男 / 女 / 中性> / <年龄或年龄段>',
    '声部：<男低音 / 男中低音 / 男中音 / 男中高音 / 女低音 / 女中音 / 女中高音 / 女高音，选一个>',
    '音区：<听感：偏暗 / 偏亮 / 胸腔共鸣多 / 头声多 / 靠前 / 靠后，选 1–2 个；不写 Hz、F0>',
    '音色关键词：<3–5 个，用「、」分隔，必须可执行：沙哑、气声重、鼻音轻、字头硬、尾音下压、颗粒感……；不写「有磁性」「高级感」这类形容词>',
    '口音：<普通话 / 带一点北方口音 / 南方口音 / 港台腔……；没口音写「普通话，无口音」>',
    '语速基准：<默认4.4–5.0，自然流畅，停顿简短，特殊角色按设定填写> 字/秒',
    '气口与尾音：<气口松或紧、在哪里换气、尾音上扬 / 下压 / 收住 / 拖长，一两句>',
    '情绪变体：<3–5 个状态，用「、」分隔：平静、压着火、爆发、虚弱、嘲讽……>',
    '禁用特征：<3–5 条负向约束，用「、」分隔：不许播报腔、不许尾音上扬、不许拖长、不许清亮……>',
    '',
    '硬约束：',
    '- 只写声音，不写外貌、服装、剧情、镜头；和设定集描述是同一个人，不另造人设。',
    '- 性别/年龄 行必须能直接读出「男 / 女 / 中性」之一；语速必须写成「数字 字/秒」。',
    '- 试听文本 20–26 个汉字，按语速基准约 4–6 秒；不要短到 3 秒以内。',
    '- 尖括号里是填写说明，不要原样输出；不要写音色ID、参考音频路径、F0 数值、seed、版本号或「能否入库」的判断。',
  ].join('\n'),
  assetOther: 'Reference sheet of {{name}}. Describe exactly what is needed as a single subject on a neutral background, no text.',
};

/**
 * 场景标准机位卡（0.38）：固定 3 张，母版链固定为 主图 → 平视图 → 反向回望图。
 * 张数、命名、refIds 顺序都在 autofill.js 里按这个数组落地；这里只负责每张卡的正文。
 */
export const SCENE_ANGLE_SPECS = [
  {
    key: 'flat',
    name: '平视图',
    masters: '场景主图',
    body: [
      'Eye-level interior view of {{name}}.',
      'Reference image 1 is the scene master card (the high-angle panorama) and the only master for this view.',
      'Keep the exact building structure, door and window positions, furniture placement, materials, colour palette, colour tone, time of day and light direction unchanged.',
      'Put the camera at human eye height (about 1.5–1.6 m), standing on the floor, square-on to the room’s main wall — the wall the principal furniture faces — with a perfectly level horizon and the lens pointing horizontally: this is a flat standing eye-level view. No downward tilt, no high angle, no floor plan, no ceiling.',
      'Read the room from the master and re-place the camera for this view; do not copy the master’s framing or its high angle.',
      'Do not redesign the room, do not move or add furniture or props, do not change the light.',
      '24mm wide-angle lens, deep focus, one frame. No people, no text, no watermark.',
    ].join(' '),
  },
  {
    key: 'reverse',
    name: '对向反向平视回望图',
    masters: '场景主图 + 平视图',
    body: [
      'Reverse eye-level looking-back view of {{name}} — the same room shot back along its main sightline, from the opposite end.',
      'Reference image 1 is the scene master card and reference image 2 is the eye-level view; use both as masters for one and the same room.',
      'Keep the exact building structure, door and window positions on their own walls, furniture, materials, colour palette, colour tone, time of day and light direction unchanged.',
      'Move the camera to the far end of the eye-level view’s sightline (behind the furniture that filled its foreground), keep human eye height (about 1.5–1.6 m) and a level horizon, and turn it 180° to look back: the wall that was ahead of the eye-level camera is now behind it, the foreground furniture of the eye-level view must not appear in frame, and doors, windows and side walls swap left and right — whatever was on the left is now on the right and vice versa.',
      'Exactly the same doors and windows as the masters: do not add a second door or window, do not move a door or window onto the wall the camera now faces.',
      'Same room, same layout, same props, same proportions; do not invent a different room.',
      '24mm wide-angle lens, deep focus, one frame. No people, no text, no watermark.',
    ].join(' '),
  },
  {
    key: 'top',
    name: '90°垂直正俯上帝视角',
    masters: '场景主图 + 平视图 + 对向反向平视回望图',
    body: [
      '90° vertical top-down god’s-eye view of {{name}}.',
      'Reference images 1–3 are the scene master card, the eye-level view and the reverse eye-level view of one and the same room; use all three as masters.',
      'Keep the exact building structure, door and window positions, furniture placement, materials, colour palette, colour tone, time of day and light direction unchanged.',
      'The camera is directly above the room with the lens pointing straight down at 90°, showing the complete floor plan: floor, furniture top surfaces and wall lines only; no ceiling, no elevation and no side perspective.',
      'Same room, same layout, same props; do not invent a different room.',
      'One frame. No people, no text, no watermark.',
    ].join(' '),
  },
];

/** 0.38 起 assetSceneAngle 只是三张标准机位卡共用的补充规则；旧版 angles JSON 规划模板自动忽略。 */
export function sceneAngleRule(settings) {
  const custom = customPrompt(settings, 'assetSceneAngle');
  if (custom && !/只输出\s*JSON|场景机位规划师|["“]angles["”]|angles\s*\[|["“]refs["”]\s*:/.test(custom)) return custom;
  return str(BUILTIN_PROMPTS.assetSceneAngle);
}

/** 生成一张标准机位卡的提示词：视角句 + 用户补充规则 + 场景设定。 */
// Keep the camera/layout first. A missing English style clause falls back to the saved anchor.
export function finishAssetPrompt(text, kind, anchor) {
  const style = str(anchor).trim();
  const raw = str(text).trim();
  if (!style || kind === 'voice' || kind === 'final') return raw;
  const body = raw.replace(/\nProject visual style: [^\n]*$/i, '').trim();
  if (!body || body.includes(style)
      || (kind !== 'angle' && /(?:^|\s)Visual style:\s*[^\n]{12,}/i.test(body))) return body;
  return body + '\nProject visual style: ' + style.replace(/\s+/g, ' ');
}

export function buildSceneAnglePrompt(settings, { key, name, desc, draft, styleAnchor, projectName }) {
  const spec = SCENE_ANGLE_SPECS.find((x) => x.key === str(key));
  if (!spec) throw new Error('未知场景机位: ' + str(key));
  const vars = {
    name: str(name) || '未命名',
    desc: str(desc).slice(0, 1200),
    styleAnchor: str(styleAnchor),
    projectName: str(projectName),
    draft: str(draft).slice(0, 2400),
  };
  const lines = [
    renderTemplate(spec.body, vars),
    renderTemplate(sceneAngleRule(settings), vars),
    vars.desc
      ? 'Scene brief (the reference images fix the layout; left / right and framing wording here describes the master card only and must be re-derived for this view): '
        + vars.desc
      : '',
  ];
  return finishAssetPrompt(lines.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(), 'angle', vars.styleAnchor);
}

/** 弹窗里能点的变量；只作说明与插入，实际替换按 renderTemplate 做。 */
export const PROMPT_VARS = {
  screenplay: ['projectName', 'episodeNo', 'episodeTitle', 'chapterTitle', 'chapterText', 'seriesContext', 'aspect', 'targetDuration'],
  brief: ['projectName', 'logline', 'genre', 'audience', 'tone', 'notes', 'aspect', 'targetDuration'],
  bible: ['projectName', 'logline', 'genre', 'styleAnchor'],
  script: ['projectName', 'episodeTitle', 'logline', 'styleAnchor', 'assets', 'screenplay', 'chapterTitle', 'chapterText'],
  shots: ['episodeTitle', 'sceneHeading', 'sceneBody', 'sceneList', 'sceneIndex', 'sceneCount', 'aspect', 'assets', 'voices', 'styleAnchor'],
  shotOptimize: ['title', 'duration', 'aspect', 'refs', 'voices', 'maxWords'],
  assetSystem: ['name', 'desc', 'styleAnchor', 'projectName'],
  assetCharacter: ['name', 'desc', 'styleAnchor', 'projectName', 'draft'],
  assetScene: ['name', 'desc', 'styleAnchor', 'projectName', 'draft'],
  assetSceneAngle: ['name', 'desc', 'styleAnchor', 'projectName', 'draft'],
  assetProp: ['name', 'desc', 'styleAnchor', 'projectName', 'draft'],
  assetStoryboard: ['name', 'desc', 'styleAnchor', 'projectName', 'draft'],
  // 变体卡（0.49.1）额外能引主卡：{{masterName}} / {{masterKind}} / {{masterPrompt}}。
  assetVariant: ['name', 'desc', 'styleAnchor', 'projectName', 'draft', 'masterName', 'masterKind', 'masterPrompt'],
  assetVoice: ['name', 'desc', 'projectName', 'draft'],
  assetOther: ['name', 'desc', 'styleAnchor', 'projectName', 'draft'],
};

/**
 * 画风预设（0.33）：提示词设置「画风」里的出厂那一组。
 * 每条 { id, name, prompt }：prompt 是能直接喂给生图 / 视频模型的画风描述，
 * 导入小说或立项里选中后写进 bible.styleAnchor（设定集的视觉总锚；立项里显示为「画风」）。
 * 用户改过就整组存进 settings.styles.presets，内置这组只是兜底。
 */
export const BUILTIN_STYLES = [
  {
    id: 'cinematic-real',
    name: '电影级写实',
    prompt: '电影级写实：35mm 电影镜头质感，浅景深与柔和的空气透视，克制的低饱和冷调配真实肤色，有方向的主光与大面积阴影，真实的皮肤纹理和布料质感，轻微胶片颗粒。',
  },
  {
    id: 'japanese-fresh',
    name: '日系清新',
    prompt: '日系清新：高明度、低饱和、略过曝的柔和自然光，白色与浅木色的干净空间，浅景深，生活化构图，通透细腻的肤质，高光带一点青绿。',
  },
  {
    id: 'hk-retro',
    name: '港风复古',
    prompt: '港风复古：90 年代胶片质感，浓烈的红绿撞色与霓虹反光，重颗粒，硬光与浓重阴影，广角人像，潮湿的旧街景与钨丝灯暖光。',
  },
  {
    id: 'ink-wash',
    name: '国风水墨',
    prompt: '国风水墨：宣纸肌理与水墨晕染，大面积留白，墨色浓淡分层，朱红与石青点缀，写意笔触，柔和的散射光，古典东方意境。',
  },
  {
    id: 'cyberpunk',
    name: '赛博朋克',
    prompt: '赛博朋克：高饱和的青与品红霓虹，湿润地面的强烈反光，密集的城市光污染，冷硬金属与全息屏，雨雾中的体积光，暗部高对比。',
  },
  {
    id: 'warm-film',
    name: '暖调胶片',
    prompt: '暖调胶片：柯达式暖黄与奶油肤色，柔和的高光溢色，明显颗粒，浅景深，午后阳光般的怀旧生活质感。',
  },
  {
    id: 'cn-anime',
    name: '国漫三维动画',
    prompt: '国漫三维动画：干净的大色块与柔和渐变，风格化角色造型与发型，柔和的体积光与边缘光，扁平但分层的画面，明快而不刺眼的配色。',
  },
  {
    id: 'documentary',
    name: '纪实手持',
    prompt: '纪实手持：自然光与真实粗糙的环境细节，低饱和，轻微晃动与呼吸感，抓拍式构图，不作修饰的肤色，颗粒感强。',
  },
];

const STYLE_NAME_MAX = 40;
const STYLE_PROMPT_MAX = 600;
const STYLE_MAX_COUNT = 60;

/** 画风预设清洗：去空白、id 去重并合法化、截断长度（设置文件里存的就是这一份）。 */
export function normalizeStylePresets(list) {
  const out = [];
  const seen = new Set();
  arr(list).forEach((raw, i) => {
    const name = str(raw && raw.name).replace(/\s+/g, ' ').trim().slice(0, STYLE_NAME_MAX);
    const prompt = str(raw && raw.prompt).trim().slice(0, STYLE_PROMPT_MAX);
    if (!name && !prompt) return;
    let id = str(raw && raw.id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    if (!id) id = 'style_' + (i + 1);
    while (seen.has(id)) id = id + '_' + (i + 1);
    seen.add(id);
    out.push({ id, name: name || prompt.slice(0, 12), prompt });
  });
  return out.slice(0, STYLE_MAX_COUNT);
}

/** 实际生效的画风组：用户存过一组就用用户的，否则用内置那一组。 */
export function stylePresetsOf(settings) {
  const saved = normalizeStylePresets(settings && settings.styles && settings.styles.presets);
  return saved.length ? saved : BUILTIN_STYLES;
}

/** 按 id 找画风；找不到返回 null。 */
export function styleById(list, id) {
  const key = str(id);
  if (!key) return null;
  const clean = normalizeStylePresets(list);
  return clean.find((x) => x.id === key) || null;
}

/** 用户的模板（去空白）；空字符串代表「用内置」。 */
export function customPrompt(settings, key) {
  const p = settings && settings.prompts;
  return p && typeof p === 'object' ? str(p[key]).trim() : '';
}

/** 模板或内置默认；两者都空时返回空字符串。 */
export function promptFor(settings, key) {
  return customPrompt(settings, key) || str(BUILTIN_PROMPTS[key]);
}

/** 内置规则历史上用单大括号 {name} 写变量；照旧替换，别让用户看到裸的 {name}。 */
function legacyName(text, name) {
  return str(text).replace(/\{\s*name\s*\}/g, name);
}

/** 把 {{var}} 换成实际值；未知变量原样保留，方便一眼看出模板写错了。 */
export function renderTemplate(text, vars) {
  const src = str(text);
  const table = vars && typeof vars === 'object' ? vars : {};
  return src.replace(/\{\{\s*([A-Za-z][A-Za-z0-9_]*)\s*\}\}/g, (m, key) => {
    const v = table[key];
    if (v == null) return m;
    return typeof v === 'string' ? v : String(v);
  });
}

/**
 * 变体卡（0.49.1）沿用哪条「主卡类型」的规则：
 * 道具 / 角色直接用主卡那条（材质、磨损、尺寸、关键特征、同一张脸 / 同一套衣服都在那里写死）；
 * 场景不走主卡那条——`assetScene` 钉死了 45° 俯角，和「这是另一台相机」的变体天然打架，
 * 场景变体用 `assetSceneAngle`（本来就是给机位卡写的补充规则）。
 */
export function masterRuleKey(kind) {
  const k = str(kind);
  if (k === 'prop') return 'assetProp';
  if (k === 'character') return 'assetCharacter';
  return '';
}

/** 广告里的参考用途（道具 / 道具变体上的 h3Role）。 */
const REFERENCE_USE_LABEL = {
  appearance: 'product appearance',
  mechanism: 'function and structure',
  state: 'current state',
  closing: 'closing composition',
};

/**
 * 资产补词用的两段提示词：system = 通用指令 + 分类型规则 + 上下文行，user = 一句要求。
 *
 * 变体卡（0.49.1）：`parent` 传主卡 { kind, name, prompt, desc }。
 * 这时规则由两段拼成——主卡类型那条（道具 / 角色）+ 变体那条（这一张改了什么），
 * 上下文里再带上母版卡的提示词与本卡的状态说明，这样补出来的是「同一个东西的另一面」，
 * 而不是一张跟主卡无关的新图；本卡已有的提示词按原样带进去，只补缺的部分。
 */
export function buildAssetPrompt({
  settings, kind, name, desc, styleAnchor, projectName, hasImage, draft, parent, h3Role,
}) {
  const key = assetPromptKey(kind);
  const head = promptFor(settings, 'assetSystem');
  const rule = promptFor(settings, key);
  const isVariant = str(kind) === 'variant' || str(kind) === 'angle';
  const p = isVariant && parent && typeof parent === 'object' ? parent : null;
  const parentKind = p ? str(p.kind) : '';
  const masterName = p ? (str(p.name) || 'master card') : '';
  const masterPrompt = p ? str(p.prompt).trim().slice(0, 1600) : '';
  const masterDesc = p ? str(p.desc).trim().slice(0, 1200) : '';
  const vars = {
    name: name || '未命名', desc: str(desc), styleAnchor: str(styleAnchor),
    projectName: str(projectName), draft: str(draft), kind: str(kind),
    masterName, masterKind: parentKind, masterPrompt,
  };
  const isVoice = str(kind) === 'voice';
  // 主卡规则按主卡自己的名字渲染：它描述的是母版那张卡，不是这张变体。
  const masterKey = p ? masterRuleKey(parentKind) : '';
  const masterRule = masterKey
    ? renderTemplate(promptFor(settings, masterKey), {
      ...vars, name: masterName, desc: masterDesc, draft: '',
    })
    : '';
  const customVariantRule = customPrompt(settings, 'assetVariant');
  const angleRule = p && parentKind === 'scene' ? sceneAngleRule(settings) : '';
  // 变体卡按主卡类型写「看得见什么」：道具写形状材质、角色写脸和衣服、场景写布局家具。
  const subjectKind = p ? parentKind : str(kind);
  const subjectWord = subjectKind === 'character' ? 'the subject'
    : subjectKind === 'scene' ? 'the space' : 'the object';
  const visibleBits = subjectKind === 'character' ? 'face, hair, build, wardrobe, materials, light and background'
    : subjectKind === 'scene' ? 'layout, furniture, materials, colour, light and background'
      : 'shape, materials, colour, wear, scale, light and background';
  const masterFixes = subjectKind === 'character' ? 'identity, face, hair, build, wardrobe, light'
    : subjectKind === 'scene' ? 'layout, furniture, materials, colour, light'
      : 'identity, materials, colour, wear, scale';
  // 道具变体（0.49.3）：道具卡的规范是一整套版式（视图、排列、背景、光线、写法），
  // 「同一件东西的另一状态」应当沿用同一套版式重画，而不是退化成一张单视角产品照。
  // 角色 / 场景变体仍是一张图一个变化（表情 / 机位本身就是单张）。
  const sheetVariant = !!p && parentKind === 'prop';
  const lines = [
    renderTemplate(head, vars),
    isVoice ? 'Write the card in Chinese; it is read by TTS, not by an image model.' : 'Use English for image prompts.',
    masterRule
      ? (sheetVariant
        ? 'Rule for the master card (prop) — this card is the SAME kind of card as the master card, for the same object in another state. Keep the master rule’s views, layout, framing, background and light exactly, and keep material, colour, texture, wear, age, size and the key recognisable feature identical; change only the state named below. For this card the master rule decides the layout, so it overrides any general one-view rule above: ' + masterRule
        : 'Rule for the master card (' + parentKind + ') — this card is a variant of it, so everything here about the subject itself still holds (' + masterFixes + '): ' + masterRule)
      : '',
    masterRule
      ? (sheetVariant
        ? 'Write the master rule’s card again for the one state this variant names — same views in the same order, same layout, same light, same background — and name that state in the opening sentence. One object, one state, no second copy of it, and the sheet exception in the general instructions applies to this card as well. This card is a sheet, so write every view fully even if that runs past the general length guide above.'
        : 'This card is ONE variant of that master card: one image, one view, one change — not the master card’s sheet layout. Apply the master rule to how the subject itself looks; the layout it prescribes (grid / several views / hand-held view / turnaround) belongs to the master card only.')
      : '',
    'Rule for this asset kind: ' + legacyName(renderTemplate(rule, vars), vars.name),
    projectName ? 'Project: ' + projectName : '',
    !isVoice && styleAnchor ? 'Project visual anchor (must stay consistent): ' + styleAnchor : '',
    'Asset name: ' + (name || ''),
    masterPrompt && !(customVariantRule && customVariantRule.includes('{{masterPrompt}}'))
      ? (sheetVariant
        ? 'Master card on file — ' + masterName + '. This is the exact card format to follow (views, order, layout, background, light) and it fixes material, colour, wear and scale; it shows the object in its other state, this card shows the state named below: ' + masterPrompt
        : 'Master card on file — ' + masterName + '. Its prompt fixes the subject itself (' + masterFixes + '); the camera / framing / layout it describes belong to the master card, this card’s own view comes from the rules above: ' + masterPrompt)
      : '',
    // 场景机位卡的 desc 里已经带着场景设定，主卡描述就不用再抄一遍。
    p && masterDesc && !(parentKind === 'scene' && str(desc).trim())
      ? 'Canonical description of the master card from the bible (do not contradict it): ' + masterDesc
      : '',
    p
      ? (str(desc).trim()
        ? 'What this variant shows — the one thing that changes (from this card’s state / angle note): ' + str(desc).trim()
        : (sheetVariant
          ? 'This card has no state / angle note yet: take the one state from the existing prompt, keep the master card’s views and layout, and name that state in the opening sentence.'
          : 'This card has no state / angle note yet: keep the subject identical to the master card and make the one change the existing prompt names.'))
      : (desc ? (isVoice
        ? 'Canonical description from the bible (same person; do not contradict it): ' + desc
        : 'Canonical description from the bible (do not contradict it): ' + desc) : ''),
    angleRule
      ? 'Angle rule shared by every card of this location (it refers to the camera named in this card’s state / angle note above): ' + renderTemplate(angleRule, vars)
      : '',
    REFERENCE_USE_LABEL[str(h3Role)] ? 'Reference use in the ad: ' + REFERENCE_USE_LABEL[str(h3Role)] : '',
    draft
      ? (p
        ? (sheetVariant
          ? 'This card already has a prompt. Keep the object, the state it names and every accurate specific; rewrite it into the master rule’s card layout for that state — same views, same order, same background and light — and treat any “single view / no grid” wording in that prompt as superseded by the master rule: ' + draft
          : 'This card already has a prompt. Keep its subject, state, angle and every specific it states; the rules above win only where this prompt is missing something (material, colour, wear, scale, light, background) or contradicts them, and it stays ONE view of the same subject: ' + draft)
        : 'The user already typed this draft. Keep its subject and any specifics, but the rules above take precedence over its structure: if the draft conflicts with them (wrong card layout, wrong number of views, missing sections), rewrite it to follow the rules. Do not swap the subject or invent a different scene: ' + draft)
      : '',
    isVoice
      ? 'Output only the finished card. No recording script, no quality gate, no "ready / not ready" verdict, no invented IDs, file paths, F0 numbers, seeds or versions.'
      : (hasImage
        ? (sheetVariant
          ? 'The attached reference image is the master card’s own card of the same object in its other state: keep its views, layout, material, colour, wear and scale, render the state this card names, and do not redesign the object or invent a different object.'
          : 'An attached reference image is the source of truth for ' + subjectWord + '. Describe what is actually visible: ' + visibleBits + '. Do not redesign it and do not invent a different subject.')
        : 'There is no attached image. Build the prompt from the canonical description above; keep it concrete and shootable.'),
  ];
  if (!isVoice && str(styleAnchor).trim()) {
    const scope = subjectKind === 'scene'
      ? 'Apply the palette, atmosphere, architectural language, lighting and depth to this location. Keep the specified viewpoint and geometry.'
      : subjectKind === 'character' || subjectKind === 'prop'
        ? 'Express the period and rendering through surfaces, fabric, skin or object finish as applicable. Preserve the sheet layout, neutral background and even light where specified.'
        : 'Apply the visual language to this subject and preserve the required composition.';
    lines.push('Required in the finished English image prompt: integrate the current project visual anchor into concrete visible details and end with "Visual style: " followed by a concise English rendering of its medium, named renderer/technology, period, palette and material treatment where specified. Keep distinctive terms and fit this clause within the word budget. Replace outdated style from drafts, masters or references while preserving identity, state, layout, geometry and actual object colours. Do not import unrelated subjects or scenery. ' + scope);
  }
  return { system: lines.filter(Boolean).join('\n'), rule: renderTemplate(rule, vars) };
}

/**
 * 场景卡固定以「鸟瞰 45° 全景」开头（0.37）：模型补词时经常把高角度改成平视，
 * 这里兜底把机位指令放在最前面，保证生图模型先读到 45° 俯视斜角全景。
 */
const SCENE_CAMERA_ANCHOR = 'Bird’s-eye high-angle interior photograph. Camera mounted high in one ceiling corner, tilted down at 45–60° across the entire room; the floor fills at least the lower 60% of the frame, the ceiling is visible only at the top edge (no more than the top 15%). ';

export function anchorSceneCamera(text) {
  const s = str(text).trim();
  if (!s || /^bird[’']s-eye/i.test(s)) return s;
  return SCENE_CAMERA_ANCHOR + s;
}

// 只更新旧 H3 模板中明确限制单镜头、单句和 15 秒的行，保留其他自定义内容。
export function segmentTemplate(text) {
  return str(text)
    .replace(/^- 每段 4-15 秒，一段 = 一个连续镜头（不切镜）。.*$/gm, '- 每段 4-11 秒，含全部镜头。台词总字数÷4再加2秒，单段最多36字。')
    .replace(/^- 一段只做一件事：一个主动作 \+ 一个反应；.*$/gm, '- 一段内可用多个镜头表现动作与反应；换景别、换机位、正反打不另拆段。')
    .replace(/^- 每段最多一句台词、只让一个角色开口。.*$/gm, '- 一段可有多句对白，按说话顺序分配镜头，保留每句原文。电话、对讲、广播里没有对应画面的台词留给后期配音。')
    .replace(/^- 一段 = 一个镜头：一个景别、一个机位、一条连续拍摄；.*$/gm, '- 段内允许切镜，每镜一种运镜，保持时空连续。')
    .replace(/^- 一个分场至少写 2 段：每段 4-10 秒，.*$/gm, '- 短场只出一段，每段4-11秒。');
}
