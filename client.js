window.__ModuleLoader__.load({
  id: '@local/dsh-short-drama-pipeline',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback } = React;

    const NS = 'short-drama-pipeline';
    const PANEL_ID = 'short-drama-pipeline';
    const PKG_ID = '@local/dsh-short-drama-pipeline';
    const API_BASE = '/short-drama-pipeline/api';
    const LS_ACTIVE = 'dsh-sdp:active-project';
    const LS_LEGACY = 'dsh-sdp:db:v1';
    let CTX = null;

    // ============================================================
    // 文案（中文为主；英文覆盖主要界面，长提示回退中文）
    // ============================================================
    const DICT_ZH = {
      panel: '短剧流水线',
      tagline: '项目级设定 · 集级生产',
      project: '项目',
      episode: '集',
      newEpisode: '新一集',
      manage: '管理与备份',
      exportTxt: '导出交付稿',
      settings: '接口设置',
      // ---------- 提示词设置（0.31） ----------
      prompts: '提示词设置',
      promptsTitle: '提示词设置',
      promptsTabScreenplay: '整本剧本',
      promptsTabBrief: '立项',
      promptsTabBible: '设定资产',
      promptsTabScript: '分场剧本',
      promptsTabShots: '分镜',
      promptsTabShotOptimize: '分镜优化',
      promptsTabAsset: '资产库',
      promptsTabStyle: '画风',
      promptsDescScreenplay: '小说导入后的第一步：把整章小说改写成 Markdown 剧本（## 第N集 / ### 第N场）；立项、设定集、资产库读它，分场剧本照抄它拆出来的场。可插入 {{seriesContext}} 给这一集接上前面各集。',
      promptsDescBrief: '写立项时用：项目名 + 已知信息 → 一句话梗概 / 类型 / 受众 / 情绪 / 备注。',
      promptsDescBible: '写设定集时用：把剧本里的人、景、物、声音拆成可复用的设定条目。',
      promptsDescScript: '写分场剧本时用：剧本里没有这一集的分场时才走这条模板（手工建的项目 / 剧本只写成了散文）——把原文写成「第N场 时间·地点」的分场文本。剧本里已有分场时插件直接照抄剧本、不调模型。可插入 {{screenplay}} 取这一集的剧本正文。',
      promptsDescShots: '拆分镜时用：短场优先一段，段内可切镜，每段总长4-11秒，每段一条 H3 参考提示词。可插入 {{sceneList}} {{sceneIndex}} {{sceneCount}}。',
      promptsDescShotOptimize: '分镜段「AI 优化」用：重写一条参考提示词，只改写法、不换戏、不改台词，保留段内切镜。',
      promptsDescAsset: '资产库「补提示词」用：先一段通用指令，再按资产类型分开的规则；变体卡会叠加主卡类型那条（道具 / 角色）或「场景机位」那条，再并上母版卡提示词与本卡现有提示词；道具变体按道具卡那张卡的整套版式重画，只换状态。场景卡补完后会固定建 3 张标准机位卡（平视图 / 对向反向平视回望图 / 90° 垂直正俯上帝视角），「场景机位」这条只作为三张卡共用的补充规则。',
      promptsDescStyle: '画风预设：导入小说 / 立项里选画风时用的那一组。选中后写进立项的画风字段，全片生图与视频都按它走。',
      promptsWherePlugin: '插件直接使用',
      promptsWhereAgent: 'agent 写这一阶段前读取',
      promptsWhereBoth: 'agent 与生成窗口都用',
      promptsWhereStyle: '导入 / 立项 下拉的数据源',
      promptsVarsLabel: '可插入变量',
      promptsVarInsert: '点一下插入到光标处',
      promptsBuiltinState: '内置默认',
      promptsCustomState: '已自定义',
      promptsLoadDefault: '填入内置默认',
      promptsReset: '清空（用回内置）',
      promptsCount: '{n} 字',
      promptsEmptyHint: '留空 = 用内置默认；点「填入内置默认」可以先看着内置那条改。',
      promptsKindCharacter: '角色',
      promptsKindScene: '场景',
      promptsKindSceneAngle: '场景机位补充规则',
      promptsKindProp: '道具',
      promptsKindStoryboard: '分镜',
      promptsKindVoice: '音色',
      promptsKindVariant: '变体',
      promptsKindOther: '其他',
      promptsBuiltinPreview: '内置默认（现在就按这条走）',
      promptsAssetSystem: '通用指令',
      promptsAgentHint: '提示词存在设置的 settings.json 里（只有改过的才存）。agent 通过工具 sdp_prompts 读写，改完不用重启 Harness。',
      promptsChanged: '这个分组有自定义',
      stylePresetCount: '{n} 个画风',
      styleAdd: '新增画风',
      styleRestore: '恢复内置画风',
      styleRemove: '删除',
      styleEmpty: '还没有画风预设。点「新增画风」加一条，或「恢复内置画风」用回内置那一组。',
      styleNamePh: '画风名（例：电影级写实）',
      stylePromptPh: '画风描述：色调 / 光线 / 质感 / 镜头语言 / 时代感……（选这个画风时代入立项）',
      styleSaved: '画风已保存',
      styleSavedHint: '改完自动保存；导入小说与立项的画风下拉立刻用新的一组。',
      shotsOptimize: 'AI 优化',
      shotsOptimizing: '优化中…',
      shotsOptimized: 'AI 优化稿',
      shotsOptimizeHint: '预览用；点「应用」才会覆盖这一段的参考提示词',
      shotsOptimizeStale: '原文已修改，可重新优化',
      shotsOptimizeApply: '应用',
      shotsOptimizeApplied: '已应用优化稿',
      shotsOptimizeEmpty: '参考提示词为空，没有可优化的内容',
      novel: '小说导入',
      close: '关闭',
      cancel: '取消',
      delete: '删除',
      confirmDelete: '再点一次删除',
      add: '添加',
      up: '上移',
      down: '下移',
      copy: '复制',
      copied: '已复制',
      switchTo: '切换',
      save: '保存',
      saved: '已保存',
      saving: '保存中…',
      loading: '加载中…',
      loadFailed: '加载失败',
      retry: '重试',
      emptyPage: '还没有项目',
      createFirst: '新建项目',
      sample: '载入示例',
      conflictTitle: '对话侧已更新这个项目',
      conflictBody: '你本地还有未保存的修改。选择载入云端版本，或用本地覆盖云端。',
      loadCloud: '载入云端',
      overwriteCloud: '本地覆盖',
      synced: '已同步对话侧更新',
      deleteProject: '删除项目',
      deleteEpisode: '删除这一集',
      stageRail: '制作阶段',
      projectGroup: '项目共享',
      episodeGroup: '当前这一集',
      progressLabel: '完成度',
      scenes: '场',
      segments: '段',
      seconds: '秒',
      items: '条',
      checkSceneBody: '每场都有正文',
      checkPrompt: '参考卡都有提示词（分镜卡可空）',
      checkShotLength: '每段不超过 11 秒',
      assetKind: '资产类型',
      unsaved: '未保存',
      stageScreenplay: '剧本',
      stageBrief: '立项',
      stageBible: '设定集',
      stageAssets: '资产库',
      stageScript: '分场剧本',
      stageShots: '分镜段',
      stageClips: '生成片段',
      stageFinal: '成片交付',
      descScreenplay: '整本剧本（Markdown）。点「导入小说」选一个 .txt / .md 或直接粘贴正文，导入后按「提示词设置 → 整本剧本」生成；立项 / 设定集 / 资产库 / 分场剧本都从它来，也能在这里直接改。',
      descBrief: '一句话、观众与交付规格。项目级：所有集共用。',
      descBible: '世界观、风格锚与人物/场景/道具/声音。项目级：所有集共用。',
      descAssets: '项目级资产库。可上传、生图、TTS、AI 补提示词，也可从其他项目连提示词和附件一起复制。',
      descScript: '本集分场。一集对应小说的一章；一章可以拆成多个分场。',
      descShots: '本集分镜段：时长、比例、分辨率、参考提示词（正文）、参考图（≤9 张）、参考音色（≤3 个）。',
      descClips: '本集真实生成的视频片段；一段视频可覆盖多个段。',
      descFinal: '本集合成、自检、交付。',
      // ---------- 剧本（0.39） ----------
      spTitle: '剧本',
      spSub: '{chars} 字 · {eps} 集',
      spSubFromNovel: '来自小说',
      spSubManual: '手写 / 由分场剧本整理',
      spGenerate: '生成剧本',
      spGenTitle: '生成剧本',
      spGenIntro: '按下面这条提示词把小说改写成剧本（## 第N集 / ### 第N场）。这条就是「提示词设置 → 整本剧本」里那一份（所有项目共用）：在这里改完自动保存，两边是同一份。',
      spGenPromptLabel: '剧本提示词（提示词设置 → 整本剧本）',
      spGenOverwrite: '已有剧本会被整份覆盖（含手改）；再点一次确认。',
      spGenArmed: '确认覆盖并生成',
      spGenNoSource: '还没有小说原文、也没有已有分场——先点「导入小说」，导入完再回来生成。',
      spGenSceneHint: '没有小说原文，会按已有分场整理成剧本（不调模型）。',
      spGenModel: '用 DSH 默认文本模型（{model}）生成。',
      spGenBusy: '生成中…',
      spGenTabPrompt: '剧本提示词',
      spGenTabImport: '导入小说',
      spGenGoImport: '去导入小说',
      genTabSource: '素材',
      genSourceNow: '这次会读',
      genSourceScreenplay: '剧本正文',
      genSourceNovel: '小说原文',
      genSourceScenes: '已有分场',
      genSourceNone: '还没有素材',
      genSourceMeta: '{chars} 字 · {eps} 集 · 附全本集索引',
      genSourceNovelMeta: '{n} 章 · {chars} 字',
      genSourceSceneMeta: '{n} 场',
      genSourceRange: '过长时宿主只取节选：剧本取开头 + 结尾，小说原文 / 已有分场取开头；剧本还会附全本集索引（每集约 160 字摘要）。',
      genSourceBriefNote: '立项会保留已有信息里仍然成立的部分；画幅、单集时长与画风这三项不由它改。',
      genSourceBibleNote: '世界观与风格锚会被重写；角色 / 场景 / 道具 / 声音按同名合并、保留已有 id，剧本里没出现的手写条目不动。',
      genSourceNoSource: '还没有可读的素材：先把剧本写出来，或导入一本小说。',
      genSourceEntities: '现有条目：角色 {c} · 场景 {s} · 道具 {p} · 声音 {v}',
      genSourcePreviewLabel: '正文预览（只读）',
      genGoSource: '去素材页',
      genGoImport: '导入小说',
      genNeedSource: '还没有剧本 / 小说原文 / 已有分场：先去导入小说或写剧本，再回来生成。',
      spImportNovel: '导入小说',
      spImportNovelTitle: '导入小说，生成剧本',
      spImportNovelRun: '导入并生成剧本',
      spImportNovelHint: '只跑「剧本」这一步：小说按「第N章」分章（每章建一集），再按「提示词设置 → 整本剧本」把每一章改写成剧本；立项 / 设定集 / 资产库 / 分场剧本之后再补。',
      spImportNovelModel: '用 DSH 文本模型（{model}）按「提示词设置 → 整本剧本」生成。',
      spImportNovelStarted: '已导入 {n} 章，正在按「提示词设置 → 整本剧本」生成剧本',
      spEmptyNoNovel: '还没有导入小说。点「生成剧本」打开窗口（默认就在「导入小说」页），选一个 .txt / .md 或直接粘贴正文——导入后按「剧本提示词」把每一章改写成剧本。',
      spEmptyHasNovel: '还没有剧本，但小说已经导入。点「生成剧本」会先落在「导入小说」页：切到「剧本提示词」看一眼那条提示词（可以当场改），再点生成；要换小说就在导入页重新选。',
      spTextPlaceholder: '直接在这里粘贴或输入整本剧本（Markdown）。例：\n# 《剧名》剧本\n\n## 第1集 · 集名\n\n### 第1场 日·内景 —— 地点\n\n人物与动作……\n\n（停手后自动保存）',
      spWriteHint: '也可以点右上角「生成剧本」：让 AI 按「提示词设置 → 整本剧本」写，或在窗口的「导入小说」页导入小说。',
      spStarted: '已开始生成剧本',
      spEdit: '编辑',
      spPreview: '预览',
      spCopy: '复制 Markdown',
      spDownload: '下载 .md',
      spRunning: '正在生成剧本：{msg}',
      spNoModel: '生成剧本需要 DSH 默认模型：请先在 Harness 里选一个文本模型。',
      spHint: '两级标题别删：「## 第N集」定集，「### 第N场」定场；分场剧本按这两级标题取段落。',
      spSectionsCheck: '按集分节（## 第N集）',
      spScenesCheck: '按场分段（### 第N场）',
      briefGenerate: '生成立项',
      briefGenerating: '生成中…',
      briefBusy: '自动完善进行中：{msg}',
      briefStarted: '已开始生成设定项',
      briefGenTitle: '生成立项',
      briefGenIntro: '点「生成立项」按下面这条提示词读剧本，写回一句话梗概 / 类型 / 受众 / 情绪 / 禁区；这条就是「提示词设置 → 立项」里那一份（所有项目共用），改完自动保存，两边是同一份。',
      briefGenTabPrompt: '立项提示词',
      briefGenPromptLabel: '立项提示词（提示词设置 → 立项）',
      briefGenOverwrite: '这五项里已经有内容：生成会改写已有字段（模型只写它认为仍成立的值；画幅 / 单集时长 / 画风不动）。',
      novelScriptNote: '第一步会先按「提示词设置 → 整本剧本」把小说写成一份 Markdown 剧本；立项 / 设定集 / 资产库 / 分场剧本都从剧本走。',
      briefLogline: '一句话梗概',
      briefLoglinePh: '谁，在什么处境下，想要什么，被什么挡住，最后付出什么代价。',
      briefGenre: '类型 / 题材',
      briefGenrePh: '都市悬疑 · 亲情',
      briefAudience: '目标观众',
      briefAudiencePh: '18–35 女性，通勤碎片时间',
      briefTone: '情绪落点',
      briefTonePh: '克制、发冷，最后一下心口发热',
      briefNotes: '创作意图 / 禁区',
      briefNotesPh: '这部剧必须保住什么、绝不能出现什么。',
      briefSpec: '交付规格',
      briefAspect: '画幅',
      briefTarget: '单集目标时长（秒）',
      briefStyle: '画风',
      briefStyleHint: '就是设定集里的「风格锚」，同一份内容。选预设会覆盖下面的描述；留空 = 不指定。',
      briefStylePh: '电影级写实：35mm 质感，低饱和冷调，柔和方向光……',
      briefStyleNone: '不指定',
      briefStylePick: '选预设会覆盖下面的画风描述',
      briefStyleApplied: '已套用画风「{name}」',
      briefStyleCustom: '自定义（手写）',
      bibleWorld: '世界观与核心设定',
      bibleWorldPh: '年代、地点、核心规则、主线暗线。写能被镜头看见的部分。',
      bibleStyle: '风格锚',
      bibleStylePh: '低饱和冷调，室内单一窗光，皮肤保留颗粒（≤200 字）',
      bibleStyleHint: '一句话总锚，进所有生成请求的总控；立项里的「画风」就是它。',
      bibleGenerate: '生成设定集',
      bibleGenerating: '生成中…',
      bibleBusy: '自动完善进行中：{msg}',
      bibleStarted: '已开始生成设定集',
      bibleGenTitle: '生成设定集',
      bibleGenIntro: '点「生成设定集」按下面这条提示词读剧本，写出世界观、风格锚与角色 / 场景 / 道具 / 声音；这条就是「提示词设置 → 设定资产」里那一份（所有项目共用），改完自动保存，两边是同一份。',
      bibleGenTabPrompt: '设定集提示词',
      bibleGenPromptLabel: '设定集提示词（提示词设置 → 设定资产）',
      bibleGenOverwrite: '世界观或条目已经有内容：生成会重写世界观与风格锚，角色 / 场景 / 道具 / 声音按同名合并（保留已有 id，剧本里没出现的条目不动）。',
      characters: '角色',
      scenesList: '场景',
      props: '道具',
      voices: '声音',
      addCharacter: '加角色',
      addScene: '加场景',
      addProp: '加道具',
      addVoice: '加声音',
      namePh: '名称',
      descPh: '外观 / 空间 / 材质 / 用途——写成能直接进提示词的样子',
      voiceDescPh: '音色、年龄感、发声节奏、口音、试听句',
      emptyCharacters: '还没有角色。至少一个主角，故事才有人替观众疼。',
      emptyScenes: '还没有场景。先写这部剧真正要拍的几个地方。',
      emptyProps: '道具可后补；只在它承担剧情作用时建卡。',
      emptyVoices: '声音卡决定对白的“人味”。至少给主角建一张。',
      assetKindStoryboard: '分镜',
      shotsStoryboard: '分镜资产',
      shotsStoryboardHint: '选已画/已生成的分镜图；视频生成会优先拿它当构图与机位参考。',
      shotsStoryboardEmpty: '还没有分镜资产。点右侧新建一张，或去资产库添加。',
      shotsStoryboardNew: '新建分镜资产',
      shotsStoryboardNewName: '第{n}段 分镜',
      shotsStoryboardCreated: '已新建分镜资产；去资产库上传或生成画面',
      shotsBoardPromptFilled: '已把分镜提示词填入视频提示词',
      shotsBoardPromptKept: '已保留你手写的视频提示词',
      shotsBoardPromptCleared: '已清空分镜提示词',
      shotsBoardNoPrompt: '选中的分镜还没有提示词',
      shotsBoardUsePrompt: '用分镜提示词',
      genAll: '一键生成全部',
      genAllN: '一键生成全部（{n}）',
      genAllRunning: '批量生成中 {done}/{total}',
      genAllCurrent: '当前：{name}',
      genAllStop: '停止',
      genAllDone: '批量完成：成功 {done}，跳过 {skipped}，失败 {failed}',
      genAllStopped: '已停止：成功 {done}',
      genAllNoPrompt: '{n} 个资产还没有提示词，先补词再生成',
      genAllNoWork: '没有需要生成的资产',
      genAllAllReady: '所有资产都已有素材；需要覆盖请点「全部重生成」',
      genAllSkipNoPrompt: '缺提示词',
      genAllSkipNoText: '缺试听文本',
      genAllSkipHas: '已有素材',
      genAllKindHint: '只批量生成人物 / 场景 / 道具 / 声音；分镜与其他类型请单张生成',
      assetRefs: '参考图',
      assetRefsHint: '生成时作为参考图（最多 4 张），用于保持人物 / 场景 / 道具一致；需要生图接口支持 /images/edits',
      assetRefsNone: '还没有可用参考图：先给别的资产生成或上传一张图',
      assetRefsMax: '最多 4 张参考图',
      assetRefsUpload: '＋ 上传参考图',
      assetRefsUploaded: '上传图',
      assetRefsRemove: '移除参考图',
      settingsSpeed: '语速',
      regenAll: '全部重生成',
      regenAllConfirm: '再点一次确认重生成（会覆盖现有素材）',

      hostOldTitle: '宿主仍是旧版本',
      hostOldBody: 'v0.4 的视频生成、配音与合成需要重启 Harness 才会生效；重启后刷新本页。',
      hostBoardBody: '分镜资产需要宿主 0.4.1：重启 Harness 后可用。',
      mediaTitle: '镜头素材（视频与配音）',
      mediaHint: '逐段生成视频、逐段配音；两样齐了再拼片段或合成成片。',
      mediaEmpty: '这一集还没有分镜段。先去「分镜段」建段。',
      mediaGenerate: '生成视频',
      mediaRegenerate: '重生成',
      mediaVideoReady: '视频已就绪',
      mediaVideoFailed: '生成失败',
      mediaVideoRunning: '生成中',
      mediaTTS: '配音',
      videoShort: '视频',
      audioShort: '配音',
      yesShort: '有',
      shotsTimelineStart: '起',
      shotsTimelineEnd: '止',
      mediaVoice: '音色',
      mediaAudioReady: '配音就绪',
      mediaNoSpeech: '无台词',
      mediaBatchVideo: '生成全部视频',
      mediaBatchTTS: '全部配音',
      mediaAudioSeconds: '配音 {n} 秒',
      mediaOverAudio: '配音超出镜头',
      mediaJobProgress: '任务进行中',
      mediaStale: '任务已中断，可重试',
      clipsBuildScene: '按场拼接',
      clipsBuildAll: '全集拼接',
      clipsBuildHint: '把有视频的段按顺序拼成片段（含对白混音）。',
      clipsRebuild: '重新合成',
      clipsRendered: '已合成',
      clipsNeedVideo: '有段缺视频',
      finalRender: '合成成片',
      finalRendering: '正在合成…',
      finalRenderHint: '按时间轴拼接全部段：对白混音、字幕、响度归一；不加入背景音乐。',
      finalBurn: '烧录字幕',
      finalHeight: '输出高度',
      finalFile: '成片文件',
      finalSubtitle: '字幕文件',
      finalDownloadSrt: '下载 SRT',
      finalNeedVideo: '还有 {n} 段没有视频',
      finalTimelineTitle: '时间轴',
      finalTimelineWarn: '{n} 项对账提醒',
      finalTimelineOk: '时间轴对账通过',
      settingsVideo: '视频生成',
      settingsVideoHint: 'MiniMax H3 v2：Base URL 填桥接地址（例如 http://127.0.0.1:8099），模型填 MiniMax-H3，创建走 /v2/video_generation，轮询走 /v2/query/video_generation/{id}，产物从 /v2/files 下载；参考图与参考音色按 content 数组发送，比例按最接近的 16:9 / 4:3 / 1:1 / 3:4 / 9:16 / 21:9 发送，1080 及以上落 2K。OpenAI 兼容接口：task 走 /videos/generations 轮询，sora 走 /videos + /content；auto 先试 task，接口不支持再试 sora。Base URL 也可以是完整端点（例如 http://127.0.0.1:8189/v1/video/generations），这时直接 POST 它、按 /{id} 轮询，协议选择会被忽略。',
      settingsVideoSeedHint: '种子留空 / 0 = 每次生成换一个随机种子，同一段点「重生成」才是真的重跑（H3 桥接的模板种子是固定值，不带种子会直接拿到上一次的成片）；填固定值则每次都按它渲染，方便对照。',
      settingsProtocol: '协议',
      settingsProtocolAuto: 'auto（先 task 后 sora）',
      settingsProtocolTask: 'task',
      settingsProtocolSora: 'sora',
      settingsProtocolH3: 'MiniMax H3 v2',
      settingsModelPh: 'MiniMax-H3 / sora-2',
      settingsSizePhH3: '2K / 768P / 720x1280，留空按分段分辨率',
      settingsSizePhVideo: '720x1280 / 留空按画幅',
      settingsPollSec: '轮询间隔（秒）',
      settingsTimeoutSec: '超时（秒）',
      settingsSeed: '种子',
      settingsSeedPh: '留空 / 0 = 每次随机',
      settingsRender: 'ffmpeg 渲染',
      settingsRenderHint: '本机 ffmpeg 负责片段拼接、对白混音、字幕与响度归一。',
      settingsFfmpeg: 'ffmpeg 路径',
      settingsFfprobe: 'ffprobe 路径',
      settingsHeight: '输出高度',
      settingsFps: '帧率',
      settingsLoudness: '响度 LUFS',
      settingsBurn: '默认烧录字幕',
      settingsFont: '字幕字体',
      settingsFontsDir: '字体目录',
      renderOk: 'ffmpeg / ffprobe 可用',
      renderMissing: 'ffmpeg 或 ffprobe 不可用：{msg}',
      jobQueued: '排队中',
      jobRunning: '处理中',
      jobDone: '已完成',
      jobFailed: '失败',
      shotVoice: '音色',
      shotVoiceTTS: '后期配音',
      shotVoiceSelf: '模型自念',
      shotVoiceTTSHint: '配音用这张卡的音色；只有提示词里写了 <d>…</d>，才会把它当音色参考一起送进视频模型。',
      shotVoiceSelfHint: '提示词里有 <d>…</d>：这句由视频模型自己念，顺手把这张卡当 <Audio 1> 音色参考；不要再点配音。',
      shotVoiceNoSample: '暂无试听音频',
      shotVoiceBoth: '提示词已让模型自己念，又挂了配音：成片会两个人念同一句。',
      scriptHeadingPh: '夜 / 内 · 出租屋玄关',
      scriptBodyPh: '写连续可见的行动与准确归属的声音。不要用事件摘要代替经过。',
      scriptEstimate: '按内容定时长 · 每段最多 11 秒',
      scriptEmpty: '可手动新增分场剧本，或点击「生成分场剧本」按剧本拆场。',
      scriptEmptyTitle: '还没有分场',
      scriptScene: '场',
      scriptHint: '「生成分场剧本」默认使用 AI，可切换为按原有结构拆分。手动新增一场不会改写其他场次。',
      scriptGen: '生成分场剧本',
      scriptGenerating: '生成中…',
      scriptGenTitle: '生成分场剧本',
      scriptGenTabPrompt: '分场提示词',
      scriptGenPromptLabel: '分场剧本提示词（提示词设置 → 分场剧本）',
      scriptGenIntro: '点「生成分场剧本」按下面这条提示词整理这一集的分场：剧本里已经有这一集的分场时，宿主直接照抄剧本（场数、场头、正文都不变，不调模型）；剧本没写这一集时，才用这条模板把原文写成「第N场 时间·地点」。这条就是「提示词设置 → 分场剧本」里那一份（所有项目共用），改完自动保存，两边是同一份。',
      scriptGenOverwriteDoc: '这一集已有 {n} 场：生成会按剧本重新对齐分场（场头与正文照抄剧本）；场头变了的场会换成新 id，挂在上面的分镜会退回未分场。',
      scriptGenOverwriteModel: '这一集已有 {n} 场：生成会按原文重写这一集的分场，原来的场与分镜对应会被替换。',
      scriptGenEntities: '这一集现有：{n} 场 · {s} 段分镜',
      scriptGenSourceDoc: '剧本 · 第{n}集',
      scriptGenSourceDocMeta: '本集剧本里有 {m} 场：生成逐场照抄，不调模型。',
      scriptGenSourceProseMeta: '剧本里这一集只有正文、还没写成场：生成按「分场剧本」提示词把它拆成场。',
      scriptGenSourceChapter: '小说第{n}章 · {t}',
      scriptGenSourceChapterMeta: '剧本里没有这一集的分场：生成按「分场剧本」提示词把这一章写成场。',
      scriptGenSourceScenes: '这一集已有的分场',
      scriptGenSourceScenesMeta: '剧本里没有这一集的分场、也没有章节原文：生成只是把这些场再整理一遍。',
      scriptGenFromDocNote: '剧本里已有这一集的分场：生成结果与剧本逐场一致（正文、场头、场数都照抄），不会二次创作；改完剧本再生成一次就跟上。',
      scriptGenFromSourceNote: '剧本里还没有这一集的分场：这次会按「提示词设置 → 分场剧本」把原文写成场，模型可能调整场数与措辞。',
      scriptGenNoModel: '按剧本逐场照抄，不调用模型。',
      scriptGenRangeSource: '原文超过长度上限时宿主只取开头；场数与措辞由模型按提示词决定。',
      scriptGenNeedSource: '这一集还没有可读的原文：剧本里没有这一集的分场，也没有章节原文、已有分场。先去写剧本（或导入小说），再回来生成。',
      scriptGenGoScreenplay: '去剧本页',
      scriptGenStarted: '已开始生成分场剧本',
      scriptRunning: '生成分场剧本中：{msg}',
      sceneShots: '生成分镜',
      sceneShotsHint: '短场优先生成一段，段内可切换景别和机位，每段总时长不超过11秒。',
      sceneShotsRunning: '生成中 {p}%',
      sceneShotsQueued: '已开始生成分镜',
      sceneShotsReplaceConfirm: '这一场已有分镜：再点一次，换成新生成的',
      sceneShotsReplaceShort: '替换 {n} 段?',
      sceneShotsDone: '第 {s} 场已生成 {n} 段分镜',
      sceneShotsCount: '{n} 段分镜',
      chapter: '本章',
      chapterSource: '小说章节',
      viewChapter: '查看本章原文',
      hideChapter: '收起原文',
      splitScenes: '按空行拆场',
      splitConfirm: '再点一次：用本章原文重建分场',
      loadChapter: '载入本章',
      pickChapter: '选择章节',
      noChapter: '未关联章节',
      chapterLoaded: '已载入本章',
      chapterEmpty: '还没有导入小说',
      assetsNew: '新建资产卡',
      assetsSync: '补齐设定集资产卡',
      // ---------- 生成资产卡窗口（0.47） ----------
      assetGenTitle: '生成资产卡',
      assetGenTabPrompt: '资产提示词',
      assetGenPromptLabel: '资产提示词（提示词设置 → 资产库）',
      assetGenPromptIntro: '这几条和「提示词设置 → 资产库」是同一份：先选要改的那一类，改完自动保存，生成用的就是刚改的这一版。',
      assetGenSource: '设定集（角色 / 场景 / 道具 / 声音）',
      assetGenSourceMeta: '角色 {c} · 场景 {s} · 道具 {p} · 声音 {v}；资产库现有场景卡 {n} 张',
      assetGenPlanNew: '新建 {n} 张卡：{names}',
      assetGenPlanNewNone: '没有缺的卡',
      assetGenPlanFill: '补提示词 {n} 张（只补空的，已有提示词不动）',
      assetGenPlanFillNone: '没有要补提示词的卡',
      assetGenPlanAngles: '场景机位：{n} 张场景卡各建 3 张标准机位卡（平视图 → 对向反向平视回望图 → 90° 垂直正俯上帝视角），按母版链挂参考图',
      assetGenPlanAnglesNone: '场景机位：都已建好',
      assetGenPlanUpgrade: '旧版 5 张机位：{n} 张场景原地升级成 3 张标准机位（保留已有的图）',
      assetGenNote: '只跑「资产库」这一步：先建缺的卡，再逐张补文字提示词，最后给场景卡建标准机位；不自动出图，分镜与成片不动。',
      assetGenWarnFill: '已有 {n} 张卡还没有提示词：这次会按「提示词设置 → 资产库」给它们补上（不会改写已有提示词）。',
      assetGenWarnUpgrade: '{n} 张场景还是旧版 5 张机位：这次会原地升级成 3 张标准机位。',
      assetGenNoBible: '设定集里还没有角色 / 场景 / 道具 / 声音条目——先去「设定集」生成条目，再来补齐资产卡。',
      assetGenGoBible: '去设定集',
      assetGenNothing: '资产卡、提示词与场景机位都已齐，没有要补齐的内容。',
      assetGenGenerate: '生成资产卡',
      assetGenArmed: '确认补提示词并生成',
      assetGenGenerating: '生成中…',
      assetGenStarted: '已开始生成资产卡（建卡 + 补提示词 + 场景机位）',
      assetGenBusy: '资产卡生成中：{msg}',
      assetsImport: '从其他项目导入',
      assetsFilterAll: '全部',
      assetsSearch: '搜索名称或提示词…',
      assetsEmpty: '资产库还是空的。可以新建、上传图片、AI 生成，或从其他项目复制。',
      assetsOnlyFinal: '资产库里还没有素材卡；分镜段生成的成片在「成片」分组里。',
      assetsFinalHint: '成片是分镜视频的镜像，不算素材，不计入「全部」',
      assetsFinalNoNew: '成片由分镜段生成，这里不新建',
      assetsNeeded: '还缺 {n} 张卡',
      assetsCovered: '设定集条目都有卡',
      assetPrompt: '画面提示词',
      assetPromptVoice: '音色提示词',
      assetPromptPh: 'Character reference sheet, single subject, neutral expression, plain background…',
      assetNegative: '负面提示词',
      assetRef: '绑定设定集条目',
      assetUnbound: '不绑定（独立资产）',
      assetStatus: '状态',
      bindAsset: '绑定资产',
      unbindAsset: '不绑定',
      newBoundAsset: '新建并绑定',
      viewLarge: '放大查看',
      assetEdit: '编辑',
      assetEditTitle: '编辑资产 · {name}',
      assetEditHint: '改完直接关窗口就行，改动会自动保存。',
      assetCollapse: '收起',
      aspect: '画幅',
      aspectHint: '默认跟随立项画幅；生图尺寸按它走',
      openAsset: '打开资产',
      lightboxClose: '关闭',
      statusTodo: '待生成',
      statusDone: '已生成',
      statusAccepted: '已接受',
      assetUpload: '上传图片',
      assetReplace: '替换图片',
      assetUploadAudio: '上传音频',
      assetReplaceAudio: '替换音频',
      assetGenerate: 'AI 生图',
      assetRegenerate: '重新生成',
      assetFill: 'AI 补提示词',
      assetTTS: '生成语音',
      assetTTSAgain: '重生成语音',
      assetVoiceNoRefs: '声音卡不需要参考图：音色由「提示词 + 性别 + 试听文本」决定；要参考音色就直接「上传音频」（会在配音时作为音色参考）。',
      assetVoicePresetHint: '留空 = 用设置里的默认音色。常见预设：alloy / echo / fable / onyx / nova / shimmer（换一个会直接改变声线）。',
      assetTTSSame: '新音频和上一版逐字节相同：试听文本 / 音色 / 音色提示词都没变，语音后端会命中缓存，不会出第二版。改「音色提示词」、换「音色」，或改「试听文本」再点重生成。',
      assetStampImage: '🖼 {t}',
      assetStampAudio: '🎙 {t}',
      shotTTSSame: '这一段的新配音和上一版逐字节相同：台词与音色没变，语音后端命中缓存。改台词（提示词里的 <d>）或换参考音色再试。',
      assetVoiceTTSHint: '试听文本是这张卡真正会念出来的句子；提示词只描述音色设计。',
      assetTTSLabel: '试听文本',
      assetTTSPh: '妈？',
      assetVoice: '音色',
      assetVoicePh: 'alloy / 女声-温柔',
      assetGender: '性别',
      assetGenderUnset: '未标注',
      genderMale: '男',
      genderFemale: '女',
      genderNeutral: '中性',
      assetAudio: '语音附件',
      assetSource: '来源：{name}',
      assetKindCharacter: '人物',
      assetKindScene: '场景',
      assetKindProp: '道具',
      assetKindVoice: '声音',
      assetKindOther: '其他',
      assetKindVariant: '变体',
      variantsOpenScene: '角度素材（{n}）',
      variantsOpenProp: '角度 / 状态（{n}）',
      variantsOpenCharacter: '表情 / 造型（{n}）',
      variantsTitleScene: '「{name}」的角度素材',
      variantsTitleProp: '「{name}」的角度与状态',
      variantsTitleCharacter: '「{name}」的表情与造型',
      variantsHintScene: '场景标准机位固定 3 张：平视图 → 对向反向平视回望图 → 90° 垂直正俯上帝视角。后一张以前面所有卡为母版，生成顺序不能颠倒；先出场景主图，再按顺序生成。手改机位卡上的「AI 补提示词」按「提示词设置 → 资产库 → 场景机位」+ 本卡机位说明 + 现有提示词补全。',
      variantsHintProp: '同一道具的不同角度与状态：表盖合上 / 打开、盒子满 / 空、正面 / 背面、字口或边角特写…每张都是独立的图，不会覆盖主道具图；新建时会把主道具图挂成参考图，写清视角或状态再生成。「AI 补提示词」按「提示词设置 → 资产库 → 道具」那整套版式（视图、排列、背景、光线）+ 主卡提示词 + 本卡状态重画一张，只换状态、不换东西。',
      variantsHintCharacter: '同一角色的不同表情、服装与角度：喜怒哀乐、正 / 侧 / 背面、日常服 / 戏服、手部或配饰特写…每张都是独立的图，不会覆盖主角色图；新建时会把主角色图挂成参考图，写清表情 / 造型再生成。「AI 补提示词」按「提示词设置 → 资产库 → 角色」+ 主卡提示词 + 本卡现有提示词补全。',
      variantsNew: '新建变体卡',
      variantsEmptyScene: '还没有标准机位卡。给场景卡「补提示词」会自动建好平视图 / 对向反向平视回望图 / 90° 垂直正俯上帝视角 3 张，并按母版链挂好参考图；也可以手动新建，但生成前要保证母版已有图。',
      variantsEmptyProp: '还没有角度 / 状态卡。新建一张，写清视角或状态（合上 / 打开、满 / 空、正面 / 背面、细节特写）再生成；也可以直接上传现成的照片。',
      variantsEmptyCharacter: '还没有表情 / 造型卡。新建一张，写清表情或造型（微笑 / 落泪 / 侧脸 / 戏服 / 特写）再生成；也可以直接上传现成的照片。',
      variantsCount: '{n} 张变体卡',
      variantsDeleteHint: '变体卡只在主卡（场景 / 道具 / 角色）的弹窗里出现，不进资产库主列表；删除主卡会连同它的变体卡一起删。',
      variantNameScene: '{name} · 角度 {n}',
      variantNameProp: '{name} · 变体 {n}',
      variantNameCharacter: '{name} · 变体 {n}',
      variantAdded: '已新建变体卡：写清视角、状态或表情再生成',
      variantKindLocked: '变体卡固定为「变体」类型，跟着主卡走',
      variantOfScene: '属于「{name}」的角度素材；不进资产库主列表，删主场景卡会一起删。',
      variantOfProp: '属于「{name}」的变体素材（角度 / 状态）；不进资产库主列表，删主道具卡会一起删。',
      variantOfCharacter: '属于「{name}」的变体素材（表情 / 造型）；不进资产库主列表，删主角色卡会一起删。',
      deleteWithVariants: '删除（连同 {n} 张变体卡）',
      hostOldVariants: '宿主仍是旧代码：执行 sv restart dsh-web 重启后再用变体素材',
      hostVariantTitle: '变体素材需要重启一次宿主',
      hostVariantBody: '界面已经更新，但宿主进程还在跑旧代码（<0.24）：在终端执行 sv restart dsh-web，重启后刷新本页，场景 / 道具卡的变体按钮才能建卡与保存。',
      hostOldCharacterVariants: '角色变体需要宿主 0.25：执行 sv restart dsh-web 重启后再建卡',
      hostOldSceneShots: '单场生成分镜需要宿主 0.41：执行 sv restart dsh-web 重启后再用',
      assetUploading: '上传中…',
      assetGenerating: '生成中…',
      assetFilling: '识别中…',
      assetTTSing: '合成中…',
      assetNoPrompt: '先写提示词或上传图片让模型补',
      assetAutoFilled: '已按图片识别补全提示词',
      assetImported: '已连同提示词和附件导入',
      assetDeleteHint: '删除资产卡会同时删除附件；引用它的分镜会解除引用。',
      assetPickTitle: '从其他项目导入资产',
      assetPickHint: '选中的资产会把提示词与附件一对一复制到本项目。',
      assetPickSource: '来源项目',
      assetPickEmpty: '这个项目还没有资产。',
      assetPickImport: '导入本卡',
      assetPickDone: '已导入',
      settingsTitle: '接口设置',
      settingsImage: '生图接口',
      settingsTTS: '语音接口',
      settingsVision: '识图 / 提示词补全（兜底）',
      settingsBaseUrl: 'Base URL',
      settingsBaseUrlPh: 'https://api.openai.com/v1',
      settingsApiKey: 'API Key',
      settingsApiKeySaved: '已保存（留空不修改）',
      settingsModel: '模型',
      settingsSize: '尺寸（留空按资产类型）',
      settingsVoice: '默认音色',
      settingsFormat: '音频格式',
      settingsHint: '兼容 OpenAI：生图 /images/generations，语音 /audio/speech，识图 /chat/completions，视频 /videos/generations 或 /videos。Key 只存在宿主机；ffmpeg 负责本机合成。',
      settingsVisionHint: 'AI 补提示词默认用 DSH 默认模型（默认模型支持图片时会连同资产图一起识别）。这里只配 OpenAI 兼容的兜底识图接口，可留空。',
      settingsClearKey: '清除已保存的 Key',
      settingsSaved: '设置已保存',
      dataRoot: '数据目录',
      dataRootHint: '项目 JSON、附件与密钥都在这个目录；备份就是拷走它。',
      novelTitle: '导入小说',
      novelHint: '按「第N章 / Chapter N」自动分章；默认每章建一集，整章正文放进该集剧本的第一场。',
      novelFile: '选择 TXT / MD 文件',
      novelText: '小说全文',
      novelTextPh: '把整本小说粘贴进来，或选择文件…',
      novelName: '小说名称',
      novelCreateEpisodes: '按章节自动建集',
      novelStyle: '画风',
      novelAspect: '比例',
      novelSpecHint: '画风写进设定集的风格锚（= 立项里的画风），画幅写进立项；导入后都还能改。',
      novelStyleEmpty: '还没有画风预设：去「提示词设置 → 画风」加一组，或先不指定。',
      novelImport: '导入并分章',
      novelImportAuto: '导入并完善',
      novelImported: '已导入 {n} 章，新建 {m} 集',
      novelNoText: '先粘贴或选择小说文件',
      novelAutoFill: '导入后自动完善',
      novelAutoFillHint: '用 DSH 文本模型（{model}）按「提示词设置」把勾选的阶段一次跑完；一个都不勾 = 只导入分章。',
      novelAutoFillStages: '要完善的阶段',
      novelAutoFillAll: '全选',
      novelAutoFillNone: '清空',
      novelAutoFillScope: '应用范围',
      novelAutoFillScopeAll: '全部导入集',
      novelAutoFillScopeFirst: '仅第 1 集',
      novelAutoFillShot: '分镜完善',
      novelAutoFillAssetNote: '资产库阶段只补文字提示词，不自动出图；分镜完善会逐段重写参考提示词。',
      novelAutoFillWarn: '注意：勾选的阶段会写回项目——分场剧本、分镜段会按这次生成整集替换，已有同阶段内容会被覆盖。',
      novelAutoFillEmpty: '至少勾一个阶段，或取消「导入后自动完善」只做导入。',
      novelStarted: '已开始自动完善，进度见页面顶部',
      autofillTitle: '自动完善进行中',
      autofillProgress: '{p}% · {msg}',
      autofillDone: '自动完善完成：{done} 步',
      autofillDoneFailed: '自动完善完成：{done} 步，失败 {failed} 步',
      autofillNeedModel: '自动完善需要 DSH 文本模型：先在 DSH 里选一个默认模型。',
      settingsTextModelTitle: 'DSH 文本模型',
      settingsTextModel: '自动完善 / 补提示词 / AI 优化都走这个模型：{model}。在 DSH 的模型设置里切换，改完不用重启插件。',
      h3StartedOne: '已开始生成这一集，进度见剧本页',
      h3EpisodeBtn: '漫剧老李生成',
      h3EpisodeConfirm: '会替换本集分场与分镜，继续？',
      h3JobRunning: '漫剧老李 · {p}% · {msg}',
      h3Done: '漫剧老李已生成 {episodes} 集、{shots} 段',
      manageProjects: '项目',
      manageEpisodes: '本项目的集',
      newProject: '新建项目',
      newProjectPh: '项目名称',
      newEpisodePh: '集标题（可留空）',
      exportProject: '导出项目 JSON',
      importProject: '导入项目 JSON',
      projectImported: '项目已导入',
      dataLocal: '数据存在宿主机的项目目录；换设备时整目录拷走即可。',
      stageOf: '第 {n} 步 / 共 {total} 步',
      episodeTabsHint: '只显示当前集前后各 2 集（最多 {n} 个）',
      voice: '声音',
      off: '未填',
      chars: '字',
      emptyTitle: '这一集还是空的',
      addFirst: '从第一步开始',
      allStagesDone: '七步已齐',
      help: '怎么用',
      helpTitle: '怎么用',
      helpBody: '项目级：立项、设定集、资产库（所有集共用）。集级：分场剧本、分镜段、成片交付；分镜视频直接在「分镜段」生成（可一键生成全部），生成结果自动进资产库「成片」。资产可以上传让模型识图补提示词，也可以生图、TTS，或从其他项目连提示词带附件复制。小说按章导入后，一集对应一章，一章可拆多场。',
      shotsAdd: '加一段',
      shotsCurrent: '第 {n}/{total} 段',
      shotsEmpty: '还没有分段。每段只填 时长 / 比例 / 分辨率 / 参考提示词 / 参考图 / 参考音色。',
      shotsHintAdd: '一段可包含多个镜头，总时长不超过 11 秒。',
      shotsNote: '中文一句话（给剧组看）',
      shotsNotePh: '她蹲下去捡那张字条，指尖先碰到纸的凉。',
      shotsDialogue: '台词 / 画内文字',
      shotsDialoguePh: '(S1) says: <d>[Chinese] 原句</d>',
      shotsSize: '景别',
      shotsCamera: '运镜',
      shotsCameraPh: '缓慢下摇 / 手持近景 / 固定',
      shotsDuration: '时长（秒）',
      shotsAspect: '比例',
      shotsAspectFollow: '跟随设定集（{x}）',
      shotsAspectFollowShort: '跟随 {x}',
      shotsDurationShort: '时长',
      shotsAspectHint: '默认跟随立项/设定集画幅，单段可覆盖',
      shotsResolution: '分辨率',
      shotsResolutionHint: '短边像素，默认 768',
      shotsRefPrompt: '参考提示词',
      shotsRefPromptPh: '写这一段的画面、动作、光线、声音；中文提示词可点「AI 翻译」看英文版。',

      dockList: '分镜列表',
      batchAll: '一键生成全部',
      batchAllHint: '按顺序生成所有还没有视频的分镜段：生成好一段自动切到下一段',
      batchRunning: '生成中…',
      batchStep: '正在生成第 {i}/{total} 段',
      batchSummary: '本轮完成 {done} 段，失败 {failed} 段',
      batchNote: '{done} 成功 · {failed} 失败 · 共 {total} 段',
      batchCancel: '停止',
      batchCancelling: '正在停止：当前这段生成完就停',
      batchDone: '批量生成结束：成功 {done} 段，失败 {failed} 段',
      batchNothing: '所有分镜段都已有视频；要重做请用每段的「重新生成」',
      optAll: '一键优化全部',
      optAllHint: '按「提示词设置 → 分镜优化」逐段重写参考提示词，并直接写回每一段（不换戏、不改台词、不动参考图与音色）',
      optRunning: '优化中…',
      optStep: '正在优化第 {i}/{total} 段',
      optSummary: '已优化 {done} 段 · 跳过 {skipped} · 失败 {failed}',
      optNote: '{done} 成功 · {skipped} 跳过 · {failed} 失败 · 共 {total} 段',
      optStop: '停止',
      optStopping: '正在停止：这一段优化完就停',
      optDone: '优化完成：成功 {done} 段，跳过 {skipped} 段',
      optDoneFailed: '优化结束：成功 {done} 段，失败 {failed} 段，跳过 {skipped} 段',
      optStopped: '已停止：成功 {done} 段，跳过 {skipped} 段',
      optNothing: '列表里没有可优化的分段',
      optEmpty: '模型没有返回优化稿，这一段保持原样',
      shotStateDone: '已生成',
      shotStateRunning: '生成中',
      shotStateFailed: '失败',
      shotStateTodo: '待生成',
      shotClearVideo: '清除视频',
      shotVideoCleared: '已清除该段视频（资产库里的成片卡一并删除）',
      assetKindFinal: '成片',
      dockVideoTitle: '视频生成',
      dockGenerate: '生成视频',
      dockQueued: '已提交生成，进度会实时刷新',
      dockNoVideo: '还没有视频',
      dockVideoReady: '成片预览',
      dockDownload: '下载',
      dockVideoSeed: '种子 ',

      shotsTranslate: 'AI 翻译',
      shotsTranslating: '翻译中…',
      shotsTranslateTo: '译成',
      shotsToEnglish: '英文',
      shotsToChinese: '中文',
      shotsTranslated: 'AI 译文',
      shotsTranslateHint: '只显示译文，不会覆盖原文',
      shotsTranslateStale: '原文已修改，可重新翻译',
      shotsRefImages: '参考图',
      shotsRefImagesShort: '图',
      shotsRefImagesHint: '从资产库选图，最多 9 张；带变体的卡点开可选主体本身或某张变体，选中顺序即 <Picture N>',
      shotsRefCount: '{n}/{max} 张',
      shotsRefFull: '参考图最多 9 张',
      shotsRefNoImage: '缺图',
      shotsRefImagesEmpty: '资产库里还没有带图的资产，先去资产库生成或上传。',
      shotsRefVariantPick: '选择参考图：{name}',
      shotsRefVariantSub: '点选主体本身或其中一张变体；再点已选中的一项可取消',
      shotsRefVariantMain: '主体本身',
      shotsRefVariantEmpty: '还没有变体卡',
      shotsRefVariantEmptyHint: '在「管理变体卡」里新建一张，写清机位 / 状态 / 表情再生成；也可以直接上传现成的图。',
      shotsRefVariantManage: '管理变体卡',
      shotsRefVariantDone: '完成',
      shotsRefVariantOpen: '点开选择主体 / 变体',
      shotsRefVoice: '参考音色',
      shotsRefVoiceShort: '音',
      shotVoiceSelfShort: '自念',
      shotsRefVoiceHint: '从声音资产选，最多 3 个；提示词里有 <d> 台词时按 <Audio N> 作为声线参考',
      shotsRefVoiceCount: '{n}/{max} 个',
      shotsRefVoiceFull: '参考音色最多 3 个',
      shotsVoiceNoSample: '无试听',
      shotsVoiceEmpty: '资产库里还没有声音资产，先去资产库做一张声音卡。',
      shotsPromptEmpty: '提示词未填',
      shotsRefs: '引用资产',
      shotsScene: '归场',
      shotsUnsorted: '未归场',
      shotsSummaryField: 'summary',
      shotsSummaryHint: '一段话讲清这一段发生了什么。',
      shotsRetention: 'retention_analysis',
      shotsRetentionHint: '观众为什么看下去：必须保住的识别点、可读信息与连续性。',
      shotsDetail: 'detailed_description',
      shotsDetailHint: '按真实播放顺序写构图、人物关系、连续动作、持物、反应、机位与声音。',
      shotsSound: 'overall_soundscape',
      shotsSoundHint: '环境音与拟音；没有台词的段不写人声。',
      shotsMusic: 'non_diegetic_music',
      shotsMusicHint: '本项目一律 N/A（不加 BGM）。',
      clipsAdd: '加一条片段',
      clipsEmpty: '还没有真实产物。这里只记录已生成的文件，不记录“计划中”。',
      clipsTitle: '片段名称',
      clipsTitlePh: '场1 · 段落 1–2',
      clipsUrl: '视频 URL / 文件路径',
      clipsDuration: '时长（秒）',
      clipsShots: '覆盖段',
      clipsHint: '状态只写事实：待生成 / 已生成 / 已接受。未看到的片子不标已接受。',
      finalUrl: '成片 URL / 文件路径',
      finalNote: '交付说明',
      finalNotePh: '画幅、时长、字幕、响度、平台版本各一句。',
      finalDelivered: '已交付',
      finalChecks: '交付自检',
      checkSound: '对白与音效清晰，无爆音',
      checkColor: '跨镜调色一致，没有跳色',
      checkSubtitle: '字幕在安全区内，不压脸',
      checkLoudness: '响度达标（约 -14 LUFS）',
      finalExport: '导出 H3 交付稿',
      finalCopy: '复制交付稿',
      finalEmpty: '成片还没登记。至少写下交付说明，别让下一棒靠猜。',
      guideDesc: '项目级设定与资产 + 每集独立剧本/分镜/片段/成片，支持小说分章、资产复用、生图与 TTS。',
      toastDeleted: '已删除',
      projectName: '项目名称',
      episodeTitle: '集标题',
      exportEmpty: '当前集没有可导出的内容',
      notReady: '数据还没加载好',
      settingsRequired: '先到「接口设置」填好 Base URL 与模型',
      copiedHint: '交付稿已复制',
      source: '来源',
      closeEsc: '关闭',
      noAssets: '没有资产',
      projectAssets: '项目资产',
      currentProject: '当前项目',
      allProjects: '全部项目',
      pickOtherProject: '选择另一个项目',
      importNeedsProject: '先选择来源项目',
      uploadTooBig: '文件太大（上限 80MB）',
      uploadKeptPrompt: '保留原提示词，可点「AI 补提示词」重写',
      uploadFailed: '上传失败',
      genFailed: '生成失败',
      fillFailed: '补提示词失败',
      ttsFailed: '语音生成失败',
      rpcFailed: '宿主请求失败',
      offlineHint: '宿主 RPC 不可用：请确认插件已加载且页面已刷新。',
      select: '选择',
      apply: '应用',
      chapterPickHint: '这一集没有关联章节。可以导入小说后在这里选一章。',
      rebuildScenes: '重建分场',
      rebuildConfirm: '再点一次：替换当前分场',
      episodeChapter: '第 {n} 章',
      unlinked: '未关联',
      assetsCount: '{n} 张',
      filter: '筛选',
      note: '备注',
      test: '测试',
    };

    const DICT_EN = {
      panel: 'Short drama pipeline',
      tagline: 'Project bible · episode production',
      project: 'Project',
      episode: 'Episode',
      newEpisode: 'New episode',
      manage: 'Manage',
      exportTxt: 'Export script',
      settings: 'API settings',
      prompts: 'Prompts',
      promptsTitle: 'Prompts',
      promptsTabScreenplay: 'Screenplay',
      promptsTabBrief: 'Brief',
      promptsTabBible: 'Bible',
      promptsTabScript: 'Scene script',
      promptsTabShots: 'Shots',
      promptsTabShotOptimize: 'Shot optimize',
      promptsTabAsset: 'Assets',
      promptsTabStyle: 'Style',
      promptsDescScreenplay: 'First step after importing a novel: rewrite the chapter as a Markdown screenplay (## Episode N / ### Scene N); brief, bible and assets read it, and the scene script copies its scenes verbatim. {{seriesContext}} gives this episode the earlier episodes for continuity.',
      promptsDescBrief: 'Used when writing the brief: project name + known facts → logline / genre / audience / tone / notes.',
      promptsDescBible: 'Used when writing the bible: split people, places, props and voices into reusable entries.',
      promptsDescScript: 'Only used when the screenplay has no scenes for this episode (hand-made project, or a prose-only screenplay): turn the source into scene blocks. When the screenplay already has scenes, the plugin copies them verbatim and never calls the model. {{screenplay}} carries the episode script.',
      promptsDescShots: 'Use one 4–11 s segment for short scenes. Each segment can include several shots and cuts. {{sceneList}} {{sceneIndex}} {{sceneCount}} are available.',
      promptsDescShotOptimize: 'Used by the shot "AI optimize" button: rewrite one prompt, same story and cuts.',
      promptsDescAsset: 'Used by "fill prompt" in the asset library: one global instruction plus per-kind rules. A variant card additionally takes the master card rule (prop / character) or the scene angle rule, plus the master card prompt and the prompt already on the card; a prop variant redraws the master card’s own card format for the new state. A scene card always gets the three standard angle cards (eye-level / reverse looking-back / 90° top-down); "Scene angles" is only the shared extra rule appended to all three.',
      promptsDescStyle: 'Art-style presets: the list behind the Style picker in Import a novel and Brief. The chosen style is written into the brief and governs every image and video generation.',
      promptsWherePlugin: 'used by the plugin',
      promptsWhereAgent: 'read by the agent',
      promptsWhereBoth: 'Agent + generate dialog',
      promptsWhereStyle: 'source for the Import / Brief picker',
      promptsVarsLabel: 'Variables',
      promptsVarInsert: 'Click to insert at the cursor',
      promptsBuiltinState: 'built-in',
      promptsCustomState: 'custom',
      promptsLoadDefault: 'Load built-in text',
      promptsReset: 'Clear (use built-in)',
      promptsCount: '{n} chars',
      promptsEmptyHint: 'Empty = built-in default. Load the built-in text to edit from a copy.',
      promptsKindCharacter: 'Character',
      promptsKindScene: 'Scene',
      promptsKindSceneAngle: 'Scene angle rule',
      promptsKindProp: 'Prop',
      promptsKindStoryboard: 'Storyboard',
      promptsKindVoice: 'Voice',
      promptsKindVariant: 'Variant',
      promptsKindOther: 'Other',
      promptsBuiltinPreview: 'Built-in default (used right now)',
      promptsAssetSystem: 'Global rule',
      promptsAgentHint: 'Prompts live in settings.json (only edited ones are stored). The agent reads them through the sdp_prompts tool; no restart needed.',
      promptsChanged: 'This group has a custom prompt',
      stylePresetCount: '{n} style(s)',
      styleAdd: 'Add style',
      styleRestore: 'Restore built-in styles',
      styleRemove: 'Delete',
      styleEmpty: 'No style presets yet. Add one, or restore the built-in set.',
      styleNamePh: 'Style name (e.g. Cinematic realism)',
      stylePromptPh: 'Style description: palette / light / texture / lens language / period… (written into the brief when picked)',
      styleSaved: 'Styles saved',
      styleSavedHint: 'Saved automatically; the Import and Brief pickers use the new list right away.',
      shotsOptimize: 'AI optimize',
      shotsOptimizing: 'Optimizing…',
      shotsOptimized: 'AI rewrite',
      shotsOptimizeHint: 'Preview only; press Apply to replace this shot prompt',
      shotsOptimizeStale: 'Original changed; optimize again',
      shotsOptimizeApply: 'Apply',
      shotsOptimizeApplied: 'Rewrite applied',
      shotsOptimizeEmpty: 'The shot prompt is empty',
      novel: 'Import novel',
      close: 'Close',
      cancel: 'Cancel',
      delete: 'Delete',
      confirmDelete: 'Click again to delete',
      add: 'Add',
      up: 'Up',
      down: 'Down',
      copy: 'Copy',
      copied: 'Copied',
      switchTo: 'Switch',
      save: 'Save',
      saved: 'Saved',
      saving: 'Saving…',
      loading: 'Loading…',
      loadFailed: 'Load failed',
      retry: 'Retry',
      emptyPage: 'No projects yet',
      createFirst: 'New project',
      sample: 'Load sample',
      conflictTitle: 'This project changed in the conversation',
      conflictBody: 'You also have unsaved local edits. Load the cloud version or overwrite it.',
      loadCloud: 'Load cloud',
      overwriteCloud: 'Overwrite cloud',
      synced: 'Synced conversation changes',
      deleteProject: 'Delete project',
      deleteEpisode: 'Delete episode',
      stageRail: 'Production',
      projectGroup: 'Shared by the project',
      episodeGroup: 'This episode',
      progressLabel: 'Progress',
      scenes: 'scenes',
      segments: 'segments',
      seconds: 's',
      items: 'items',
      stageScreenplay: 'Screenplay',
      stageBrief: 'Brief',
      stageBible: 'Bible',
      stageAssets: 'Assets',
      stageScript: 'Scene script',
      stageShots: 'Storyboard segments',
      stageClips: 'Clips',
      stageFinal: 'Final cut',
      descBrief: 'Logline, audience and delivery spec. Project-level: shared by every episode.',
      descBible: 'World, style anchor, characters, locations, props and voices. Project-level.',
      descAssets: 'Project-level asset library: upload, generate, TTS, AI prompt fill, or copy a card with its prompt and attachment from another project.',
      descScript: 'This episode follows one novel chapter; a chapter may split into several scenes.',
      descShots: 'Episode segments: duration, aspect, resolution, reference prompt, reference images (max 9) and voice references (max 3). ',
      descClips: 'Real clips for this episode; one clip may cover several segments.',
      descFinal: 'Conform, self-check and deliver this episode.',
      descScreenplay: 'Whole-novel screenplay in Markdown. Click “Import novel”, pick a .txt / .md or paste the text, and it is written from Prompts → Screenplay; brief, bible, assets and the scene script all come from it. Editable here.',
      spTitle: 'Screenplay',
      spSub: '{chars} chars · {eps} episodes',
      spSubFromNovel: 'from the novel',
      spSubManual: 'hand-written / assembled from scenes',
      spGenerate: 'Generate screenplay',
      spGenTitle: 'Generate screenplay',
      spGenIntro: 'Rewrite the novel with the prompt below (## Episode N / ### Scene N). It is the same prompt as Prompts → Screenplay (shared by every project): edits save automatically and stay in sync.',
      spGenPromptLabel: 'Screenplay prompt (Prompts → Screenplay)',
      spGenOverwrite: 'An existing screenplay will be fully overwritten (manual edits included); click again to confirm.',
      spGenArmed: 'Overwrite and generate',
      spGenNoSource: 'No novel text and no scenes yet — import a novel first, then generate.',
      spGenSceneHint: 'No novel text; the existing scenes are assembled into the screenplay (no model call).',
      spGenModel: 'Written by the DSH text model ({model}).',
      spGenBusy: 'Generating…',
      spGenTabPrompt: 'Screenplay prompt',
      spGenTabImport: 'Import novel',
      spGenGoImport: 'Import a novel',
      genTabSource: 'Source',
      genSourceNow: 'Reads',
      genSourceScreenplay: 'Screenplay',
      genSourceNovel: 'Novel text',
      genSourceScenes: 'Existing scenes',
      genSourceNone: 'No source yet',
      genSourceMeta: '{chars} chars · {eps} episodes · whole-series index',
      genSourceNovelMeta: '{n} chapters · {chars} chars',
      genSourceSceneMeta: '{n} scenes',
      genSourceRange: 'When too long the host clips: the screenplay keeps its beginning + ending, novel text / scenes keep the beginning; a screenplay also gets a whole-series index (about 160 chars per episode).',
      genSourceBriefNote: 'The brief keeps the existing information that still holds; aspect, target duration and art style are not touched.',
      genSourceBibleNote: 'The world and style anchor are rewritten; characters / locations / props / voices merge by name, keep their ids, and hand-written entries the screenplay never mentions stay.',
      genSourceNoSource: 'No readable source yet: write the screenplay or import a novel first.',
      genSourceEntities: 'Existing: {c} characters · {s} locations · {p} props · {v} voices',
      genSourcePreviewLabel: 'Script preview (read-only)',
      genGoSource: 'Source tab',
      genGoImport: 'Import novel',
      genNeedSource: 'No screenplay, novel text or scenes yet — import a novel or write the screenplay first.',
      spImportNovel: 'Import novel',
      spImportNovelTitle: 'Import a novel, write the screenplay',
      spImportNovelRun: 'Import and write screenplay',
      spImportNovelHint: 'Only the Screenplay step runs: the novel is split on “第N章” (one episode per chapter), then every chapter is rewritten with Prompts → Screenplay. Brief, bible, assets and scene scripts can follow later.',
      spImportNovelModel: 'Written by the DSH text model ({model}) with the Prompts → Screenplay template.',
      spImportNovelStarted: 'Imported {n} chapters; writing the screenplay from Prompts → Screenplay.',
      spEmptyNoNovel: 'No novel imported. Click “Generate screenplay” (it opens on the “Import novel” tab): choose a .txt / .md or paste the text — each chapter is then rewritten with the screenplay prompt.',
      spEmptyHasNovel: 'No screenplay yet, but the novel is imported. Click “Generate screenplay”; it opens on “Import novel”, so switch to “Screenplay prompt” to check the template (editable right there), then generate.',
      spTextPlaceholder: 'Paste or type the whole screenplay here (Markdown). Example:\n# Screenplay of “Title”\n\n## Episode 1 · title\n\n### Scene 1 Day · Interior — location\n\nCharacters and action…\n\n(saves automatically when you stop typing)',
      spWriteHint: 'You can also click “Generate screenplay”: let the model write it from Prompts → Screenplay, or import a novel on its “Import novel” tab.',
      spStarted: 'Screenplay generation started',
      spEdit: 'Edit',
      spPreview: 'Preview',
      spCopy: 'Copy Markdown',
      spDownload: 'Download .md',
      spRunning: 'Generating screenplay: {msg}',
      spNoModel: 'Generating the screenplay needs a DSH default model; pick a text model in Harness first.',
      spHint: 'Keep the two heading levels: "## Episode N" marks the episode, "### Scene N" marks the scene; the scene script slices them.',
      spSectionsCheck: 'episode sections (## Episode N)',
      spScenesCheck: 'scene blocks (### Scene N)',
      briefGenerate: 'Generate brief',
      briefGenerating: 'Generating…',
      briefBusy: 'Auto-complete running: {msg}',
      briefStarted: 'Generating the brief',
      briefGenTitle: 'Generate brief',
      briefGenIntro: 'Press “Generate brief” to read the screenplay with the prompt below and write logline / genre / audience / tone / red lines. This is the same prompt as Prompts → Brief (shared by every project): edits save automatically and stay in sync.',
      briefGenTabPrompt: 'Brief prompt',
      briefGenPromptLabel: 'Brief prompt (Prompts → Brief)',
      briefGenOverwrite: 'These fields already have content: generating rewrites the existing values (the model keeps what still holds; aspect / target duration / art style stay untouched).',
      novelScriptNote: 'Step one rewrites the novel as a Markdown screenplay from Prompts → Screenplay; brief, bible, assets and the scene script all follow it.',
      briefLogline: 'Logline',
      briefLoglinePh: 'Who, in what situation, wants what, blocked by what, and what it costs.',
      briefGenre: 'Genre',
      briefAudience: 'Audience',
      briefTone: 'Emotional payoff',
      briefNotes: 'Intent / red lines',
      briefSpec: 'Delivery spec',
      briefAspect: 'Aspect ratio',
      briefTarget: 'Target episode length (s)',
      briefStyle: 'Art style',
      briefStyleHint: 'This is the bible style anchor — the same single value. Picking a preset overwrites the text below; empty = unspecified.',
      briefStylePh: 'Cinematic realism: 35mm texture, low-saturation cool grade, soft directional light…',
      briefStyleNone: 'Unspecified',
      briefStylePick: 'Picking a preset overwrites the style text below',
      briefStyleApplied: 'Applied style "{name}"',
      briefStyleCustom: 'Custom (hand-written)',
      bibleWorld: 'World and premise',
      bibleStyle: 'Style anchor',
      bibleStyleHint: 'One sentence used by every generation request; the Brief stage calls it "Art style".',
      bibleGenerate: 'Generate bible',
      bibleGenerating: 'Generating…',
      bibleBusy: 'Auto-complete running: {msg}',
      bibleStarted: 'Bible generation started',
      bibleGenTitle: 'Generate bible',
      bibleGenIntro: 'Press “Generate bible” to read the screenplay with the prompt below and write the world, style anchor, characters, locations, props and voices. This is the same prompt as Prompts → Bible (shared by every project): edits save automatically and stay in sync.',
      bibleGenTabPrompt: 'Bible prompt',
      bibleGenPromptLabel: 'Bible prompt (Prompts → Bible)',
      bibleGenOverwrite: 'The world or entities already have content: generating rewrites the world and style anchor, and merges characters / locations / props / voices by name (existing ids stay, entries the screenplay never mentions stay).',
      characters: 'Characters',
      scenesList: 'Locations',
      props: 'Props',
      voices: 'Voices',
      addCharacter: 'Add character',
      addScene: 'Add location',
      addProp: 'Add prop',
      addVoice: 'Add voice',
      namePh: 'Name',
      descPh: 'Look / space / material / purpose, ready for a prompt',
      voiceDescPh: 'Timbre, age, rhythm, accent, audition line',
      scriptHeadingPh: 'Night / interior · entryway',
      scriptBodyPh: 'Visible action and correctly attributed sound.',
      scriptScene: 'Scene',
      scriptEmpty: 'No scenes yet. Use “Generate scene script” to rebuild them from the screenplay, or split the chapter text by blank lines.',
      scriptEmptyTitle: 'No scenes yet',
      scriptHint: 'Generate scenes with AI or extract existing headings locally. Adding one scene keeps all others intact.',
      scriptGen: 'Generate scene script',
      scriptGenerating: 'Generating…',
      scriptGenTitle: 'Generate scene script',
      scriptGenTabPrompt: 'Scene prompt',
      scriptGenPromptLabel: 'Scene script prompt (Prompts → Scene script)',
      scriptGenIntro: 'Press “Generate scene script” to rebuild this episode from the screenplay with the prompt below. When the screenplay already has scenes for this episode they are copied verbatim (same scene count, headings and bodies; no model call). Only when the screenplay has no scenes for this episode does this template write them from the source. This is the same prompt as Prompts → Scene script (shared by every project): edits save automatically and stay in sync.',
      scriptGenOverwriteDoc: 'This episode already has {n} scenes: generating re-aligns them to the screenplay (headings and bodies copied verbatim). Scenes whose headings change get new ids, and shots attached to them drop back to unassigned.',
      scriptGenOverwriteModel: 'This episode already has {n} scenes: generating rewrites them from the source; the old scene/shot links are replaced.',
      scriptGenEntities: 'This episode: {n} scene(s) · {s} shot(s)',
      scriptGenSourceDoc: 'Screenplay · episode {n}',
      scriptGenSourceDocMeta: '{m} scene(s) in the screenplay for this episode: copied verbatim, no model call.',
      scriptGenSourceProseMeta: 'This episode has screenplay prose but no scenes yet: the Scene script prompt splits it into scenes.',
      scriptGenSourceChapter: 'Novel chapter {n} · {t}',
      scriptGenSourceChapterMeta: 'The screenplay has no scenes for this episode: the Scene script prompt writes them from this chapter.',
      scriptGenSourceScenes: 'Existing scenes of this episode',
      scriptGenSourceScenesMeta: 'No screenplay scenes and no chapter text: generating just reorganizes these scenes.',
      scriptGenFromDocNote: 'The screenplay already has scenes for this episode: the result matches it scene by scene (bodies, headings and count copied verbatim) with no second rewrite; regenerate after editing the screenplay to catch up.',
      scriptGenFromSourceNote: 'The screenplay has no scenes for this episode: this run writes them from the source with Prompts → Scene script, so the model may change the scene count and wording.',
      scriptGenNoModel: 'Copied from the screenplay scene by scene; no model call.',
      scriptGenRangeSource: 'Past the length limit the host keeps only the beginning of the source; the model decides the scene count and wording from the prompt.',
      scriptGenNeedSource: 'This episode has no readable source yet: no scenes in the screenplay, no chapter text and no existing scenes. Write the screenplay (or import a novel) first.',
      scriptGenGoScreenplay: 'Go to screenplay',
      scriptGenStarted: 'Scene script generation started',
      scriptRunning: 'Generating scene script: {msg}',
      sceneShots: 'Generate shots',
      sceneShotsHint: 'Short scenes use one segment. Each segment can contain multiple shots, up to 11 seconds total.',
      sceneShotsRunning: 'Generating {p}%',
      sceneShotsQueued: 'Shot generation started',
      sceneShotsReplaceConfirm: 'This scene already has shots: click again to replace them',
      sceneShotsReplaceShort: 'Replace {n}?',
      sceneShotsDone: 'Scene {s}: {n} segment(s) generated',
      sceneShotsCount: '{n} shot(s)',
      chapter: 'Chapter',
      chapterSource: 'Novel chapter',
      viewChapter: 'View chapter text',
      hideChapter: 'Hide chapter text',
      splitScenes: 'Split into scenes',
      loadChapter: 'Load chapter',
      pickChapter: 'Pick chapter',
      noChapter: 'No chapter linked',
      assetsNew: 'New asset',
      assetsSync: 'Create missing cards',
      // ---------- generate asset cards dialog (0.47) ----------
      assetGenTitle: 'Generate asset cards',
      assetGenTabPrompt: 'Asset prompts',
      assetGenPromptLabel: 'Asset prompts (Prompts → Assets)',
      assetGenPromptIntro: 'These are the same prompts as Prompts → Assets: pick a kind, edit it, and it autosaves — generation uses the latest text.',
      assetGenSource: 'Bible (characters / scenes / props / voices)',
      assetGenSourceMeta: 'Characters {c} · Scenes {s} · Props {p} · Voices {v}; scene cards in the library: {n}',
      assetGenPlanNew: 'Create {n} cards: {names}',
      assetGenPlanNewNone: 'No missing cards',
      assetGenPlanFill: 'Fill prompts on {n} cards (empty ones only)',
      assetGenPlanFillNone: 'Every card already has a prompt',
      assetGenPlanAngles: 'Scene angles: 3 standard angle cards for each of {n} scene cards (eye-level → reverse looking-back → 90° top-down), chained by their master references',
      assetGenPlanAnglesNone: 'Scene angles: all built',
      assetGenPlanUpgrade: 'Legacy 5-angle sets: {n} scenes upgraded in place to the 3 standard angles (existing images kept)',
      assetGenNote: 'Runs only the Assets step: create missing cards, fill empty prompts, then build the standard scene angles. No images are generated; shots and the final cut stay untouched.',
      assetGenWarnFill: '{n} cards have no prompt yet: generation fills them from Prompts → Assets (existing prompts are never rewritten).',
      assetGenWarnUpgrade: '{n} scenes still use the legacy 5-angle set: they are upgraded in place to the 3 standard angles.',
      assetGenNoBible: 'The bible has no characters / scenes / props / voices yet — generate the bible first, then come back to fill in asset cards.',
      assetGenGoBible: 'Go to bible',
      assetGenNothing: 'Cards, prompts and scene angles are all in place — nothing to fill in.',
      assetGenGenerate: 'Generate asset cards',
      assetGenArmed: 'Confirm and generate',
      assetGenGenerating: 'Generating…',
      assetGenStarted: 'Asset card generation started (cards + prompts + scene angles)',
      assetGenBusy: 'Generating asset cards: {msg}',
      assetsImport: 'Import from project',
      assetsFilterAll: 'All',
      assetsSearch: 'Search name or prompt…',
      assetsEmpty: 'The library is empty. Create, upload, generate, or copy from another project.',
      assetsOnlyFinal: 'No reference assets yet. Rendered final cuts live under Final.',
      assetsFinalHint: 'Final cuts mirror storyboard videos, so they are not counted as assets.',
      assetsFinalNoNew: 'Final cuts come from the storyboard stage; do not create one here.',
      assetPrompt: 'Visual prompt',
      assetPromptVoice: 'Voice prompt',
      assetNegative: 'Negative prompt',
      assetRef: 'Bind to bible entry',
      assetUnbound: 'Unbound',
      assetStatus: 'Status',
      bindAsset: 'Bind asset',
      unbindAsset: 'Unbound',
      newBoundAsset: 'Create and bind',
      viewLarge: 'View large',
      assetEdit: 'Edit',
      assetEditTitle: 'Edit asset · {name}',
      assetEditHint: 'Close the dialog when you are done — changes are saved automatically.',
      assetCollapse: 'Collapse',
      aspect: 'Aspect',
      aspectHint: 'Follows the project aspect by default; image size uses it',
      openAsset: 'Open asset',
      lightboxClose: 'Close',
      statusTodo: 'To generate',
      statusDone: 'Generated',
      statusAccepted: 'Accepted',
      assetUpload: 'Upload image',
      assetReplace: 'Replace image',
      assetUploadAudio: 'Upload audio',
      assetReplaceAudio: 'Replace audio',
      assetGenerate: 'Generate image',
      assetRegenerate: 'Regenerate',
      assetFill: 'AI fill prompt',
      assetTTS: 'Generate voice',
      assetTTSAgain: 'Regenerate voice',
      assetVoiceNoRefs: 'Voice cards take no reference images: the timbre comes from the prompt, gender and audition line. When you need a reference timbre, upload an audio file (it is sent as the timbre reference when voicing).',
      assetVoicePresetHint: 'Empty = the default voice from settings. Common presets: alloy / echo / fable / onyx / nova / shimmer (switching one changes the timbre outright).',
      assetTTSSame: 'The new audio is byte-identical to the previous take: audition text, voice and voice prompt are unchanged, so the TTS backend hits its cache and never returns a second take. Edit the voice prompt, switch the voice, or change the audition text, then regenerate.',
      assetStampImage: '🖼 {t}',
      assetStampAudio: '🎙 {t}',
      shotTTSSame: 'This line re-synthesized byte-identically: the dialogue and voice did not change, so the TTS backend hit its cache. Edit the <d> line or pick another voice, then retry.',
      assetVoiceTTSHint: 'The audition text is the line this card actually speaks; the prompt only describes the timbre design.',
      assetTTSLabel: 'Audition text',
      assetVoice: 'Voice',
      assetGender: 'Gender',
      assetGenderUnset: 'Unset',
      genderMale: 'Male',
      genderFemale: 'Female',
      genderNeutral: 'Neutral',
      assetAudio: 'Audio',
      assetSource: 'From: {name}',
      assetKindCharacter: 'Character',
      assetKindScene: 'Location',
      assetKindProp: 'Prop',
      assetKindVoice: 'Voice',
      assetKindOther: 'Other',
      assetKindVariant: 'Variant',
      variantsOpenScene: 'Angle shots ({n})',
      variantsOpenProp: 'Angles / states ({n})',
      variantsOpenCharacter: 'Expressions / looks ({n})',
      variantsTitleScene: 'Angle shots · {name}',
      variantsTitleProp: 'Angles & states · {name}',
      variantsTitleCharacter: 'Expressions & looks · {name}',
      variantsHintScene: 'Three standard scene angles: eye-level view → reverse eye-level looking-back view → 90° vertical top-down god’s-eye view. Each later card uses all earlier cards as masters, so keep the generation order and generate the scene master first. AI fill prompt on an angle card follows Prompts → Assets → Scene angles, the card’s own angle note and its current prompt.',
      variantsHintProp: 'Different angles and states of the same prop: lid closed / open, full / empty, front / back, close-up details… Each is its own image and never overwrites the main prop card. New cards use the main prop image as a reference image; describe the angle or state before generating. AI fill prompt follows Prompts → Assets → Prop as a whole card format (views, layout, background, light) plus the master card prompt, and redraws that card for this state only.',
      variantsHintCharacter: 'Different expressions, outfits and angles of the same character: happy / angry / sad, front / side / back, everyday clothes / costume, hand or accessory close-ups… Each is its own image and never overwrites the main character card. New cards use the main character image as a reference image; describe the expression / look before generating. AI fill prompt follows Prompts → Assets → Character plus the master card prompt and this card’s own prompt.',
      variantsNew: 'New variant card',
      variantsEmptyScene: 'No standard angle cards yet. “Fill prompt” on the scene card creates the eye-level / reverse looking-back / 90° top-down cards with the master chain already wired; you can also add one manually, but its masters must have images before generating.',
      variantsEmptyProp: 'No angle / state cards yet. Add one, describe the angle or state (closed / open, full / empty, front / back, detail close-up) and generate — or upload an existing photo.',
      variantsEmptyCharacter: 'No expression / look cards yet. Add one, describe the expression or look (smile / tears / profile / costume / close-up) and generate — or upload an existing photo.',
      variantsCount: '{n} variant cards',
      variantsDeleteHint: 'Variant cards only live in the main card dialog and stay out of the asset library; deleting the main card deletes its variant cards too.',
      variantNameScene: '{name} · Angle {n}',
      variantNameProp: '{name} · Variant {n}',
      variantNameCharacter: '{name} · Variant {n}',
      variantAdded: 'Variant card added — describe the angle, state or expression, then generate',
      variantKindLocked: 'Variant cards are always kind “Variant” and follow their main card',
      variantOfScene: 'Angle shot of “{name}”; not listed in the asset library, deleted together with the main scene card.',
      variantOfProp: 'Variant shot of “{name}” (angle / state); not listed in the asset library, deleted together with the main prop card.',
      variantOfCharacter: 'Variant shot of “{name}” (expression / look); not listed in the asset library, deleted together with the main character card.',
      deleteWithVariants: 'Delete (with {n} variant cards)',
      hostOldVariants: 'Host is still on older code: run sv restart dsh-web, then use variant cards',
      hostVariantTitle: 'Variant cards need one host restart',
      hostVariantBody: 'The UI is updated but the host process still runs older code (<0.24). Run sv restart dsh-web in a terminal, then reload this page: only then can the scene / prop-card variant button create and save cards.',
      hostOldCharacterVariants: 'Character variants need host 0.25: run sv restart dsh-web first',
      hostOldSceneShots: 'Generating shots for one scene needs host 0.41: run sv restart dsh-web first',
      assetUploading: 'Uploading…',
      assetGenerating: 'Generating…',
      assetFilling: 'Reading…',
      assetTTSing: 'Synthesizing…',
      assetNoPrompt: 'Write a prompt or upload an image first',
      assetAutoFilled: 'Prompt filled from the uploaded image',
      assetImported: 'Prompt and attachment copied',
      assetPickTitle: 'Import assets from another project',
      assetPickHint: 'The selected card is copied with its prompt and attachment, one to one.',
      assetPickSource: 'Source project',
      assetPickEmpty: 'This project has no assets.',
      assetPickImport: 'Import card',
      settingsTitle: 'API settings',
      settingsImage: 'Image API',
      settingsTTS: 'TTS API',
      settingsVision: 'Vision / prompt fill (fallback)',
      settingsBaseUrl: 'Base URL',
      settingsApiKey: 'API key',
      settingsApiKeySaved: 'Saved (leave blank to keep)',
      settingsModel: 'Model',
      settingsSize: 'Size (blank = per kind)',
      settingsVoice: 'Default voice',
      settingsFormat: 'Audio format',
      settingsHint: 'OpenAI-compatible: image /images/generations, TTS /audio/speech, vision /chat/completions, video /videos/generations or /videos. Keys stay on the host; ffmpeg renders locally.',
      settingsClearKey: 'Clear saved key',
      settingsSaved: 'Settings saved',
      dataRoot: 'Data directory',
      novelTitle: 'Import a novel',
      novelHint: 'Splits on “第N章 / Chapter N”; each chapter becomes an episode and its full text becomes the first scene.',
      novelFile: 'Choose TXT / MD file',
      novelText: 'Novel text',
      novelTextPh: 'Paste the whole novel or choose a file…',
      novelName: 'Novel title',
      novelCreateEpisodes: 'Create episodes per chapter',
      novelStyle: 'Art style',
      novelAspect: 'Aspect',
      novelSpecHint: 'The style fills the bible style anchor (the Brief stage shows it as "Art style"); the aspect goes into the brief. Both stay editable.',
      novelStyleEmpty: 'No style presets yet: add a set under Prompt settings → Style, or leave it unspecified.',
      novelImport: 'Import and split',
      novelImportAuto: 'Import and complete',
      novelImported: 'Imported {n} chapters, created {m} episodes',
      novelNoText: 'Paste or choose a novel file first',
      novelAutoFill: 'Auto-complete after import',
      novelAutoFillHint: 'Runs the checked stages with the DSH text model ({model}) and the Prompt settings templates. Check nothing to import without generating.',
      novelAutoFillStages: 'Stages to complete',
      novelAutoFillAll: 'Select all',
      novelAutoFillNone: 'Clear',
      novelAutoFillScope: 'Scope',
      novelAutoFillScopeAll: 'All imported episodes',
      novelAutoFillScopeFirst: 'First episode only',
      novelAutoFillShot: 'Refine shots',
      novelAutoFillAssetNote: 'The asset stage only writes text prompts, never generates images; Refine shots rewrites every shot prompt.',
      novelAutoFillWarn: 'Heads-up: checked stages write back to the project. Scene scripts and shots are replaced per episode, so existing content in those stages is overwritten.',
      novelAutoFillEmpty: 'Check at least one stage, or turn off auto-complete to import only.',
      novelStarted: 'Auto-complete started; watch the banner at the top',
      autofillTitle: 'Auto-complete running',
      autofillProgress: '{p}% · {msg}',
      autofillDone: 'Auto-complete finished: {done} stage(s)',
      autofillDoneFailed: 'Auto-complete finished: {done} stage(s), {failed} failed',
      autofillNeedModel: 'Auto-complete needs a DSH text model. Pick a default model in DSH first.',
      settingsTextModelTitle: 'DSH text model',
      settingsTextModel: 'Auto-complete, prompt fill and AI optimize all use this model: {model}. Switch it in the DSH model settings; no plugin restart needed.',
      h3StartedOne: 'Started generating this episode; progress is on the Script stage',
      h3EpisodeBtn: 'Generate with H3',
      h3EpisodeConfirm: 'This replaces the scene script and shots of this episode. Continue?',
      h3JobRunning: 'forest-laoli-h3 · {p}% · {msg}',
      h3Done: 'forest-laoli-h3 generated {episodes} episode(s), {shots} shot(s)',
      manageProjects: 'Projects',
      manageEpisodes: 'Episodes',
      newProject: 'New project',
      newProjectPh: 'Project name',
      newEpisodePh: 'Episode title (optional)',
      exportProject: 'Export project JSON',
      importProject: 'Import project JSON',
      projectImported: 'Project imported',
      dataLocal: 'Project JSON, attachments and keys live in the host data directory.',
      stageOf: 'Step {n} of {total}',
      episodeTabsHint: 'Only the current episode and two on each side (max {n})',
      voice: 'Voice',
      off: 'empty',
      chars: 'chars',
      emptyTitle: 'This episode is empty',
      addFirst: 'Start at step one',
      allStagesDone: 'All seven steps complete',
      help: 'How it works',
      helpTitle: 'How it works',
      helpBody: 'Project-level: brief, bible, assets. Episode-level: scene script, storyboard segments, final cut. Shot videos are generated right on the storyboard stage (with Generate all); every render also lands in the asset library as a Final asset. Assets can be uploaded and read by a vision model, generated, voiced with TTS, or copied from another project. Import a novel to map one chapter to one episode.',
      shotsAdd: 'Add segment',
      shotsCurrent: 'Segment {n}/{total}',
      shotsEmpty: 'No segments yet. Each segment only needs duration, aspect, resolution, reference prompt, reference images and voice references.',
      shotsNote: 'One-line note',
      shotsDialogue: 'Dialogue / on-screen text',
      shotsSize: 'Shot size',
      shotsCamera: 'Camera',
      shotsDuration: 'Duration (s)',
      shotsAspect: 'Aspect',
      shotsAspectFollow: 'Follow project ({x})',
      shotsAspectFollowShort: 'Follow {x}',
      shotsDurationShort: 'Duration',
      shotsAspectHint: 'Follows the project aspect by default; override per segment',
      shotsResolution: 'Resolution',
      shotsResolutionHint: 'Short side in px; 768 by default',
      shotsRefPrompt: 'Reference prompt',
      shotsRefPromptPh: 'Describe the shot, action, light and sound. Use AI translate to preview an English version.',

      dockList: 'Segments',
      batchAll: 'Generate all',
      batchAllHint: 'Generate every shot without a video, in order: each finished shot jumps to the next',
      batchRunning: 'Running…',
      batchStep: 'Generating {i}/{total}',
      batchSummary: 'Done {done}, failed {failed}',
      batchNote: '{done} done · {failed} failed · {total} total',
      batchCancel: 'Stop',
      batchCancelling: 'Stopping after the current shot',
      batchDone: 'Batch finished: {done} done, {failed} failed',
      batchNothing: 'Every shot already has a video; use Regenerate on a shot to redo it',
      optAll: 'Optimize all',
      optAllHint: 'Rewrite every shot prompt with Prompts → Shot optimize and write it straight back (same story, same dialogue, same references)',
      optRunning: 'Optimizing…',
      optStep: 'Optimizing {i}/{total}',
      optSummary: 'Optimized {done} · skipped {skipped} · failed {failed}',
      optNote: '{done} done · {skipped} skipped · {failed} failed · {total} total',
      optStop: 'Stop',
      optStopping: 'Stopping after the current shot',
      optDone: 'Optimize finished: {done} done, {skipped} skipped',
      optDoneFailed: 'Optimize finished: {done} done, {failed} failed, {skipped} skipped',
      optStopped: 'Stopped: {done} done, {skipped} skipped',
      optNothing: 'No shots to optimize',
      optEmpty: 'The model returned no rewrite; this shot is left unchanged',
      shotStateDone: 'Done',
      shotStateRunning: 'Rendering',
      shotStateFailed: 'Failed',
      shotStateTodo: 'No video',
      shotClearVideo: 'Clear video',
      shotVideoCleared: 'Video cleared (its Final asset was removed too)',
      assetKindFinal: 'Final',
      dockVideoTitle: 'Video',
      dockGenerate: 'Generate video',
      dockQueued: 'Queued; progress updates live',
      dockNoVideo: 'No video yet',
      dockVideoReady: 'Preview',
      dockDownload: 'Download',
      dockVideoSeed: 'seed ',

      shotsTranslate: 'AI translate',
      shotsTranslating: 'Translating…',
      shotsTranslateTo: 'To',
      shotsToEnglish: 'English',
      shotsToChinese: 'Chinese',
      shotsTranslated: 'AI translation',
      shotsTranslateHint: 'Preview only; the original prompt is never overwritten',
      shotsTranslateStale: 'Prompt changed; translate again for a fresh preview',
      shotsRefImages: 'Reference images',
      shotsRefImagesShort: 'Img',
      shotsRefImagesHint: 'Pick from the asset library, up to 9; cards with variants open a list where you pick the subject itself or one variant. The order is <Picture N>',
      shotsRefCount: '{n}/{max} images',
      shotsRefFull: 'Up to 9 reference images',
      shotsRefNoImage: 'no image yet',
      shotsRefImagesEmpty: 'No image assets yet. Generate or upload one in the asset library first.',
      shotsRefVariantPick: 'Reference image: {name}',
      shotsRefVariantSub: 'Pick the subject itself or one of its variants; click the checked row again to clear it',
      shotsRefVariantMain: 'the subject itself',
      shotsRefVariantEmpty: 'No variant cards yet',
      shotsRefVariantEmptyHint: 'Create one under “Manage variant cards”, describe the camera angle / state / expression and generate — or upload an existing image.',
      shotsRefVariantManage: 'Manage variant cards',
      shotsRefVariantDone: 'Done',
      shotsRefVariantOpen: 'Open to pick the subject or a variant',
      shotsRefVoice: 'Voice references',
      shotsRefVoiceShort: 'Aud',
      shotVoiceSelfShort: 'Self',
      shotsRefVoiceHint: 'Pick voice assets, up to 3; when the prompt has a <d> line they are sent as <Audio N> timbre references',
      shotsRefVoiceCount: '{n}/{max} voices',
      shotsRefVoiceFull: 'Up to 3 voice references',
      shotsVoiceNoSample: 'no sample',
      shotsVoiceEmpty: 'No voice assets yet. Create one in the asset library first.',
      shotsPromptEmpty: 'prompt empty',
      shotsRefs: 'Referenced assets',
      shotsScene: 'Scene',
      shotsUnsorted: 'Unassigned',
      clipsAdd: 'Add clip',
      clipsEmpty: 'No real outputs yet.',
      clipsTitle: 'Clip name',
      clipsUrl: 'Video URL / file path',
      clipsDuration: 'Duration (s)',
      clipsShots: 'Covers segments',
      clipsHint: 'Record facts only.',
      finalUrl: 'Final cut URL / file path',
      finalNote: 'Delivery note',
      finalDelivered: 'Delivered',
      finalChecks: 'Delivery self-check',
      checkSound: 'Dialogue and effects clean',
      checkColor: 'Consistent grade',
      checkSubtitle: 'Subtitles inside safe area',
      checkLoudness: 'Loudness on target',
      finalExport: 'Export H3 script',
      finalCopy: 'Copy script',
      guideDesc: 'Project bible and assets plus per-episode script, board, clips and final cut; novel chapters, reusable assets, image generation and TTS.',
      toastDeleted: 'Deleted',
      settingsRequired: 'Fill Base URL and model in API settings first',
      source: 'Source',
      select: 'Select',
      apply: 'Apply',
      assetsCount: '{n} assets',
      checkSceneBody: 'Every scene has a body',
      checkPrompt: 'Every reference card has a prompt (storyboard may be blank)',
      checkShotLength: 'Every segment is 11s or shorter',
      assetKind: 'Asset kind',
      unsaved: 'Unsaved',
      assetPromptPh: 'Character reference sheet, single subject, neutral expression, plain background…',
      assetTTSPh: 'Mother?',
      assetVoicePh: 'alloy / warm female',
      assetsCovered: 'All bible entries have cards',
      assetsNeeded: '{n} cards missing',
      bibleStylePh: 'Low-saturation cool grade, single window light, visible skin grain (≤40 chars)',
      bibleWorldPh: 'Era, place, rules, main and hidden lines. Only what the camera can see.',
      briefAudiencePh: 'Women 18–35, commuting fragments',
      briefGenrePh: 'Urban mystery · family',
      briefNotesPh: 'What this drama must protect, and what must never appear.',
      briefTonePh: 'Restrained and cold, then one warm ache',
      chapterLoaded: 'Chapter loaded',
      chapterPickHint: 'This episode has no chapter. Import a novel, then pick one here.',
      clipsTitlePh: 'Scene 1 · segments 1–2',
      dataRootHint: 'Project JSON, attachments and keys live here; copy the directory to back up.',
      episodeChapter: 'Chapter {n}',
      finalEmpty: 'No final cut logged yet. At least write the delivery note.',
      finalNotePh: 'Aspect, duration, subtitles, loudness and platform versions, one line each.',
      offlineHint: 'Host RPC unavailable: check that the plugin is loaded and refresh the page.',
      projectName: 'Project name',
      rpcFailed: 'Host request failed',
      scriptEmpty: 'No scenes yet. Start from the chapter text and split it by blank lines.',
      scriptEstimate: 'Content-based timing · 11 s max per segment',
      settingsBaseUrlPh: 'https://api.openai.com/v1',
      settingsVisionHint: 'Prompt fill uses the DSH default model by default (with the asset image when that model accepts image input). Configure an OpenAI-compatible vision endpoint here only as a fallback; it may stay empty.',
      shotsCameraPh: 'Slow tilt down / handheld close / locked off',
      shotsDetail: 'detailed_description',
      shotsDetailHint: 'Composition, spatial relations, continuous action, handling, reactions, camera and sound in playback order.',
      shotsDialoguePh: '(S1) says: <d>[Chinese] line</d>',
      shotsHintAdd: 'Several shots can share one segment of up to 11 seconds.',
      shotsMusic: 'non_diegetic_music',
      shotsMusicHint: 'Always N/A in this project (no BGM).',
      shotsNotePh: 'She crouches for the note; her fingertip meets the cold paper first.',
      shotsRetention: 'retention_analysis',
      shotsRetentionHint: 'Why keep watching: anchors to preserve, readable information, continuity.',
      shotsSound: 'overall_soundscape',
      shotsSoundHint: 'Ambience and foley; no human voice in a segment without dialogue.',
      shotsSummaryField: 'summary',
      shotsSummaryHint: 'One paragraph on what happens in this segment.',
      splitConfirm: 'Click again to rebuild scenes from this chapter',
      uploadFailed: 'Upload failed',
      uploadTooBig: 'File too large (80MB limit)',
      uploadKeptPrompt: 'kept the existing prompt; use AI fill to rewrite it',
      emptyCharacters: 'No characters yet. At least one lead gives the audience someone to ache for.',
      emptyScenes: 'No locations yet. List the few places this drama actually shoots in.',
      emptyProps: 'Props can come later; make a card only when one carries plot.',
      emptyVoices: 'Voice cards decide how dialogue feels human.',
      assetKindStoryboard: 'Storyboard',
      shotsStoryboard: 'Storyboard assets',
      shotsStoryboardHint: 'Pick a drawn or generated board; video generation uses it first for framing and camera.',
      shotsStoryboardEmpty: 'No storyboard assets yet. Create one on the right, or add it in Assets.',
      shotsStoryboardNew: 'New storyboard asset',
      shotsStoryboardNewName: 'Shot {n} board',
      shotsStoryboardCreated: 'Storyboard asset created; upload or generate its frame in Assets',
      shotsBoardPromptFilled: 'Storyboard prompt copied into the video prompt',
      shotsBoardPromptKept: 'Kept your edited video prompt',
      shotsBoardPromptCleared: 'Cleared the storyboard prompt',
      shotsBoardNoPrompt: 'The selected storyboard has no prompt yet',
      shotsBoardUsePrompt: 'Use board prompt',
      genAll: 'Generate all',
      genAllN: 'Generate all ({n})',
      genAllRunning: 'Generating {done}/{total}',
      genAllCurrent: 'Current: {name}',
      genAllStop: 'Stop',
      genAllDone: 'Batch done: {done} ok, {skipped} skipped, {failed} failed',
      genAllStopped: 'Stopped: {done} ok',
      genAllNoPrompt: '{n} assets still need a prompt before they can be generated',
      genAllNoWork: 'Nothing to generate',
      genAllAllReady: 'Every asset already has media; use Regenerate all to overwrite',
      genAllSkipNoPrompt: 'no prompt',
      genAllSkipNoText: 'no voice text',
      genAllSkipHas: 'already has media',
      genAllKindHint: 'Batch covers characters / scenes / props / voices only; generate storyboards and other kinds one by one',
      assetRefs: 'Reference images',
      assetRefsHint: 'Sent as reference images (max 4) to keep character / scene / prop consistency; the image API must support /images/edits',
      assetRefsNone: 'No reference image yet: generate or upload one on another asset first',
      assetRefsMax: 'Up to 4 reference images',
      assetRefsUpload: '+ Upload reference',
      assetRefsUploaded: 'upload',
      assetRefsRemove: 'Remove reference',
      settingsSpeed: 'Speed',
      regenAll: 'Regenerate all',
      regenAllConfirm: 'Click again to regenerate everything (overwrites current media)',

      hostOldTitle: 'Host is still on the old version',
      hostOldBody: 'Video generation, voice and rendering from v0.4 need a Harness restart; restart it, then reload this page.',
      hostBoardBody: 'Storyboard assets need host 0.4.1: restart Harness first.',
      mediaTitle: 'Shot media (video and voice)',
      mediaHint: 'Generate a video per segment and a TTS line per segment; build clips or the final cut once both exist.',
      mediaEmpty: 'No storyboard segments yet. Add them in the storyboard tab first.',
      mediaGenerate: 'Generate video',
      mediaRegenerate: 'Regenerate',
      mediaVideoReady: 'Video ready',
      mediaVideoFailed: 'Generation failed',
      mediaVideoRunning: 'Generating',
      mediaTTS: 'Voice',
      videoShort: 'Video',
      audioShort: 'Voice',
      yesShort: 'Yes',
      shotsTimelineStart: 'Start',
      shotsTimelineEnd: 'End',
      mediaVoice: 'Voice',
      mediaAudioReady: 'Voice ready',
      mediaNoSpeech: 'No line',
      mediaBatchVideo: 'Generate all videos',
      mediaBatchTTS: 'Voice all lines',
      mediaAudioSeconds: 'Voice {n}s',
      mediaOverAudio: 'Voice longer than shot',
      mediaJobProgress: 'Job running',
      mediaStale: 'Job was interrupted; retry',
      clipsBuildScene: 'Build per scene',
      clipsBuildAll: 'Build whole episode',
      clipsBuildHint: 'Concatenate segments with video in order, with dialogue mixed in.',
      clipsRebuild: 'Re-render',
      clipsRendered: 'Rendered',
      clipsNeedVideo: 'Some segments have no video',
      finalRender: 'Render final cut',
      finalRendering: 'Rendering…',
      finalRenderHint: 'Assemble every segment on the timeline: dialogue mix, subtitles, loudness normalisation. No background music.',
      finalBurn: 'Burn subtitles',
      finalHeight: 'Output height',
      finalFile: 'Final file',
      finalSubtitle: 'Subtitle file',
      finalDownloadSrt: 'Download SRT',
      finalNeedVideo: '{n} segments still have no video',
      finalTimelineTitle: 'Timeline',
      finalTimelineWarn: '{n} timeline checks',
      finalTimelineOk: 'Timeline checks pass',
      settingsVideo: 'Video generation',
      settingsVideoHint: 'MiniMax H3 v2: point the Base URL at the bridge (e.g. http://127.0.0.1:8099) and set the model to MiniMax-H3; create posts /v2/video_generation, polling hits /v2/query/video_generation/{id}, and the file is downloaded from /v2/files. Reference images and voice samples travel in the H3 content array, the shot ratio is mapped to the nearest 16:9 / 4:3 / 1:1 / 3:4 / 9:16 / 21:9, and 1080+ becomes 2K. OpenAI-compatible: task polls /videos/generations, sora uses /videos + /content; auto tries task first. The Base URL may also be a full endpoint (e.g. http://127.0.0.1:8189/v1/video/generations); then it is POSTed as-is and polled at /{id}, and the protocol choice is ignored.',
      settingsVideoSeedHint: 'An empty seed / 0 picks a new random seed per run, so regenerating a shot really re-renders it (the H3 bridge template uses a fixed seed, and without one the previous clip comes back). Set a fixed value to reproduce a take.',
      settingsProtocol: 'Protocol',
      settingsProtocolAuto: 'auto (task, then sora)',
      settingsProtocolTask: 'task',
      settingsProtocolSora: 'sora',
      settingsProtocolH3: 'MiniMax H3 v2',
      settingsModelPh: 'MiniMax-H3 / sora-2',
      settingsSizePhH3: '2K / 768P / 720x1280 — empty follows the shot resolution',
      settingsSizePhVideo: '720x1280 / empty follows the aspect',
      settingsPollSec: 'Poll interval (s)',
      settingsTimeoutSec: 'Timeout (s)',
      settingsSeed: 'Seed',
      settingsSeedPh: 'empty / 0 = new seed per run',
      settingsRender: 'ffmpeg render',
      settingsRenderHint: 'Local ffmpeg concatenates clips, mixes dialogue, burns subtitles and normalises loudness.',
      settingsFfmpeg: 'ffmpeg path',
      settingsFfprobe: 'ffprobe path',
      settingsHeight: 'Output height',
      settingsFps: 'Frame rate',
      settingsLoudness: 'Loudness LUFS',
      settingsBurn: 'Burn subtitles by default',
      settingsFont: 'Subtitle font',
      settingsFontsDir: 'Fonts directory',
      renderOk: 'ffmpeg and ffprobe available',
      renderMissing: 'ffmpeg or ffprobe unavailable: {msg}',
      jobQueued: 'Queued',
      jobRunning: 'Running',
      jobDone: 'Done',
      jobFailed: 'Failed',
      shotVoice: 'Voice',
      shotVoiceTTS: 'post-dubbed',
      shotVoiceSelf: 'spoken by model',
      shotVoiceTTSHint: 'This card voices the TTS line; it is only sent to the video model as a timbre reference when the prompt contains <d>…</d>.',
      shotVoiceSelfHint: 'The prompt contains <d>…</d>: the video model speaks this line and uses this card as the <Audio 1> timbre reference. Do not dub it again.',
      shotVoiceNoSample: 'no sample yet',
      shotVoiceBoth: 'The model already speaks this line and a dub is attached: the final cut would say it twice.',
    };

    function hostLang() {
      try {
        const fn = CTX && CTX.locale && (CTX.locale.getLocale || CTX.locale.getSnapshot);
        const snap = typeof fn === 'function' ? fn.call(CTX.locale) : null;
        const id = snap && (snap.locale || snap.id || snap.lang);
        if (id) return String(id).toLowerCase().startsWith('en') ? 'en' : 'zh';
      } catch { /* ignore */ }
      return 'zh';
    }
    function T(key) {
      const d = hostLang() === 'en' ? DICT_EN : DICT_ZH;
      const v = d && d[key] != null ? d[key] : DICT_ZH[key];
      return v == null ? key : v;
    }
    function TF(key, vars) {
      return String(T(key)).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? String(vars[k]) : m));
    }
    const CSS = `
.sdp-page{
  /* 皮肤跟随 DSH：颜色一律取自 DSH 主题变量（DSH 白 → 插件白，DSH 深 → 插件深）。
     变量缺失时（非 DSH 宿主）回落到中性白/黑，不再用暖纸色。 */
  --sdp-bg: var(--dsw-alias-bg-base, #fff);
  --sdp-surface: var(--dsw-alias-bg-layer-1, #fff);
  --sdp-surface-2: var(--dsw-alias-bg-module-platform, #f5f6f7);
  --sdp-ink: var(--dsw-alias-label-primary, #0f1115);
  --sdp-ink2: var(--dsw-alias-label-secondary, #43454a);
  --sdp-ink3: var(--dsw-alias-label-tertiary, #8b909a);
  --sdp-line: var(--dsw-alias-border-l2, rgba(0,0,0,.08));
  --sdp-line2: var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  --sdp-accent: var(--dsw-alias-brand-primary, #0f1115);
  --sdp-accent-ink: var(--dsw-alias-brand-text, #0f1115);
  --sdp-accent-hover: var(--dsw-alias-button-primary-hover, #43454a);
  --sdp-accent-fg: var(--dsw-alias-label-primary-foreground, #fff);
  --sdp-accent-soft: color-mix(in srgb, var(--sdp-accent) 9%, transparent);
  --sdp-hover: var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));
  --sdp-focus: var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6));
  --sdp-ok: var(--dsw-alias-state-success-primary, #22c55e);
  --sdp-ok-soft: color-mix(in srgb, var(--sdp-ok) 14%, transparent);
  --sdp-warn: var(--dsw-alias-state-warn-primary, #f59e0b);
  --sdp-warn-label: var(--dsw-alias-state-warn-label, #d97706);
  --sdp-warn-soft: color-mix(in srgb, var(--sdp-warn) 16%, transparent);
  --sdp-danger: var(--dsw-alias-state-error-primary, #ec1313);
  --sdp-danger-soft: color-mix(in srgb, var(--sdp-danger) 12%, transparent);
  --sdp-shadow: var(--dsw-elevation-soft, 0 0 0 .5px rgba(0,0,0,.06), 0 4px 16px rgba(0,0,0,.04));
  --sdp-shadow-sm: 0 0 0 .5px rgba(0,0,0,.05), 0 1px 2px rgba(0,0,0,.04);
  --sdp-serif: var(--dsw-font-family-brand, -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif);
  --sdp-sans: var(--dsw-font-family, -apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif);
  --sdp-radius: var(--dsw-radius-lg, 16px);
  container-type: inline-size; container-name: sdp;
  position: relative; height: 100%; display: flex; flex-direction: column;
  background: var(--sdp-bg); color: var(--sdp-ink);
  font-family: var(--sdp-sans); font-size: 14px; line-height: 1.55;
  overflow: hidden;
}
.sdp-page *{box-sizing:border-box;}
.sdp-page ::selection{background:var(--sdp-accent-soft);color:var(--sdp-ink);}
.sdp-top{
  flex:none; display:flex; align-items:center; gap:10px; flex-wrap:wrap;
  padding:9px 16px; border-bottom:1px solid var(--sdp-line);
  background:linear-gradient(180deg, color-mix(in srgb, var(--sdp-surface) 92%, transparent), var(--sdp-bg));
  position:relative; z-index:30;
}
.sdp-brand{display:flex; align-items:center; gap:9px; flex:none; min-width:0;}
.sdp-mark{
  width:30px; height:30px; border-radius:9px; flex:none; overflow:hidden;
  background:var(--sdp-accent); color:var(--sdp-accent-fg); display:grid; place-items:center;
  box-shadow:0 4px 12px color-mix(in srgb, var(--sdp-accent) 22%, transparent);
}
.sdp-mark svg{width:24px;height:24px;display:block;}
.sdp-brandtext{display:flex; flex-direction:column; min-width:0;}
.sdp-brandname{font-family:var(--sdp-serif); font-size:16px; font-weight:700; letter-spacing:.02em; line-height:1.15;}
.sdp-tagline{font-size:10.5px; color:var(--sdp-ink3); letter-spacing:.06em; white-space:nowrap;}
.sdp-sep{width:1px; height:22px; background:var(--sdp-line); flex:none;}
.sdp-projectbtn{
  display:inline-flex; align-items:center; gap:8px; height:32px; max-width:260px;
  padding:0 10px; border:1px solid var(--sdp-line2); border-radius:9px;
  background:var(--sdp-surface); color:var(--sdp-ink); font:inherit; font-size:12.5px;
  cursor:pointer; flex:none;
}
.sdp-projectbtn:hover{border-color:var(--sdp-accent);}
.sdp-projectbtn .sdp-pname{font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-caret{color:var(--sdp-ink3); font-size:10px;}
.sdp-tabs{display:flex; align-items:center; gap:4px; min-width:0; overflow-x:auto; scrollbar-width:none; flex:1 1 200px;}
.sdp-tabs::-webkit-scrollbar{display:none;}
.sdp-tab{
  height:30px; padding:0 11px; border-radius:8px; border:1px solid transparent;
  background:transparent; color:var(--sdp-ink2); font:inherit; font-size:12.5px;
  cursor:pointer; white-space:nowrap; flex:none; max-width:180px; overflow:hidden; text-overflow:ellipsis;
}
.sdp-tab:hover{background:var(--sdp-hover); color:var(--sdp-ink);}
.sdp-tab.is-active{background:var(--sdp-surface); border-color:var(--sdp-line2); color:var(--sdp-ink); font-weight:600; box-shadow:var(--sdp-shadow);}
.sdp-tab.is-add{color:var(--sdp-ink3);}
.sdp-actions{display:flex; align-items:center; gap:6px; margin-left:auto; flex:none;}
.sdp-btn{
  display:inline-flex; align-items:center; justify-content:center; gap:6px;
  height:30px; padding:0 11px; border-radius:8px; border:1px solid var(--sdp-line2);
  background:var(--sdp-surface); color:var(--sdp-ink); font:inherit; font-size:12.5px;
  cursor:pointer; white-space:nowrap; flex:none; transition:background .15s,border-color .15s,color .15s;
}
.sdp-btn:hover{background:var(--sdp-hover); border-color:var(--sdp-line2);}
.sdp-btn:disabled{opacity:.45; cursor:default; background:var(--sdp-surface); border-color:var(--sdp-line);}
.sdp-btn.is-primary{background:var(--sdp-accent); border-color:var(--sdp-accent); color:var(--sdp-accent-fg); font-weight:600;}
.sdp-btn.is-primary:hover{background:var(--sdp-accent-hover); border-color:var(--sdp-accent-hover);}
.sdp-btn.is-primary:disabled{background:var(--sdp-accent); border-color:var(--sdp-accent); color:var(--sdp-accent-fg);}
.sdp-btn.is-ghost{background:transparent; border-color:transparent; color:var(--sdp-ink2);}
.sdp-btn.is-ghost:hover{background:var(--sdp-hover); color:var(--sdp-ink);}
.sdp-btn.is-tiny{height:24px; padding:0 7px; font-size:11.5px; border-radius:7px;}
.sdp-btn.is-danger{color:var(--sdp-danger); border-color:color-mix(in srgb, var(--sdp-danger) 35%, var(--sdp-line2));}
.sdp-btn.is-danger:hover{background:var(--sdp-danger-soft); border-color:color-mix(in srgb, var(--sdp-danger) 55%, var(--sdp-line2));}
.sdp-iconbtn{
  width:26px; height:26px; padding:0; border-radius:7px; border:1px solid transparent;
  background:transparent; color:var(--sdp-ink3); font:inherit; font-size:14px; line-height:1;
  cursor:pointer; flex:none; display:inline-flex; align-items:center; justify-content:center;
}
.sdp-iconbtn:hover{background:var(--sdp-hover); color:var(--sdp-ink);}
.sdp-iconbtn.is-danger:hover{background:var(--sdp-danger-soft); color:var(--sdp-danger);}

.sdp-body{flex:1; display:flex; min-height:0;}
.sdp-rail{
  flex:none; width:238px; overflow:auto; padding:14px 10px 24px;
  border-right:1px solid var(--sdp-line);
  background:color-mix(in srgb, var(--sdp-surface-2) 45%, var(--sdp-bg));
}
.sdp-rail-head{display:flex; align-items:baseline; justify-content:space-between; padding:2px 8px 10px;}
.sdp-rail-title{font-size:11px; font-weight:700; letter-spacing:.14em; color:var(--sdp-ink3); text-transform:uppercase;}
.sdp-rail-progress{font-size:11px; color:var(--sdp-ink2); font-variant-numeric:tabular-nums;}
.sdp-bar{height:3px; border-radius:2px; background:var(--sdp-line); overflow:hidden; margin:0 8px 12px;}
.sdp-bar > i{display:block; height:100%; background:var(--sdp-accent); border-radius:2px; transition:width .25s;}
.sdp-stageitem{
  display:grid; grid-template-columns:26px 1fr auto; align-items:center; gap:8px;
  width:100%; padding:9px 8px; margin-bottom:2px; border-radius:10px;
  border:1px solid transparent; background:transparent; color:var(--sdp-ink); font:inherit;
  cursor:pointer; text-align:left; position:relative;
}
.sdp-stageitem:hover{background:var(--sdp-surface);}
.sdp-stageitem.is-active{background:var(--sdp-surface); border-color:var(--sdp-line2); box-shadow:var(--sdp-shadow);}
.sdp-stageitem.is-active::before{content:""; position:absolute; left:-1px; top:9px; bottom:9px; width:3px; border-radius:3px; background:var(--sdp-accent);}
.sdp-stageitem .sdp-num{
  width:26px; height:26px; border-radius:8px; display:grid; place-items:center;
  font-size:10.5px; font-weight:700; color:var(--sdp-ink3); background:var(--sdp-surface-2);
  border:1px solid transparent; font-variant-numeric:tabular-nums;
}
.sdp-stageitem.is-done .sdp-num{background:var(--sdp-ok-soft); color:var(--sdp-ok); border-color:color-mix(in srgb, var(--sdp-ok) 32%, transparent);}
.sdp-stageitem.is-active .sdp-num{color:var(--sdp-accent); background:var(--sdp-accent-soft);}
.sdp-stagename{font-size:13px; font-weight:600; line-height:1.25; display:flex; align-items:center; gap:5px;}
.sdp-stagesub{font-size:10.5px; color:var(--sdp-ink3); line-height:1.3; margin-top:1px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-stagebadge{
  font-size:10px; color:var(--sdp-ink3); background:var(--sdp-surface-2);
  border-radius:20px; padding:1px 7px; white-space:nowrap; font-variant-numeric:tabular-nums;
}
.sdp-stageitem.is-done .sdp-stagebadge{color:var(--sdp-ok); background:var(--sdp-ok-soft);}
.sdp-rail-stat{margin:14px 8px 0; padding-top:12px; border-top:1px dashed var(--sdp-line2);}
.sdp-rail-statrow{display:flex; justify-content:space-between; font-size:11.5px; color:var(--sdp-ink3); padding:2px 0;}
.sdp-rail-statrow b{color:var(--sdp-ink2); font-weight:600; font-variant-numeric:tabular-nums;}
.sdp-rail-note{font-size:10.5px; color:var(--sdp-ink3); line-height:1.5; margin:12px 8px 0;}

.sdp-main{flex:1; min-width:0; overflow:auto; padding:24px clamp(16px,3vw,40px) 72px;}
.sdp-inner{max-width:1000px; margin:0 auto;}
.sdp-stage-head{margin-bottom:20px;}
.sdp-eyebrow{font-size:10.5px; letter-spacing:.2em; color:var(--sdp-accent); font-weight:700; text-transform:uppercase; display:flex; align-items:center; gap:8px;}
.sdp-eyebrow::after{content:""; flex:1; height:1px; background:linear-gradient(90deg, var(--sdp-line2), transparent);}

.sdp-card{
  border:1px solid var(--sdp-line); border-radius:var(--sdp-radius);
  background:var(--sdp-surface); box-shadow:var(--sdp-shadow);
  margin-bottom:16px; overflow:hidden;
}
.sdp-card-head{
  display:flex; align-items:flex-start; gap:10px; flex-wrap:wrap;
  padding:13px 16px 11px; border-bottom:1px solid var(--sdp-line);
  background:linear-gradient(180deg, color-mix(in srgb, var(--sdp-surface-2) 35%, transparent), transparent);
}
.sdp-card-title{font-family:var(--sdp-serif); font-size:15px; font-weight:700; line-height:1.3;}
.sdp-card-sub{font-size:11.5px; color:var(--sdp-ink3); margin-top:2px; line-height:1.45;}
.sdp-card-actions{margin-left:auto; display:flex; align-items:center; gap:5px; flex-wrap:wrap;}
.sdp-card-body{padding:14px 16px 16px;}
.sdp-card-body.is-flush{padding:0;}

.sdp-field{margin-bottom:13px;}
.sdp-field:last-child{margin-bottom:0;}
.sdp-label{display:flex; align-items:baseline; gap:7px; font-size:11.5px; font-weight:600; color:var(--sdp-ink2); margin-bottom:5px; letter-spacing:.02em;}
.sdp-label .sdp-opt{font-weight:400; color:var(--sdp-ink3); font-size:10.5px;}
.sdp-hint{font-size:10.5px; color:var(--sdp-ink3); margin-top:4px; line-height:1.5;}
.sdp-input,.sdp-textarea,.sdp-select{
  width:100%; border:1px solid var(--sdp-line2); border-radius:9px;
  background:color-mix(in srgb, var(--sdp-surface) 85%, var(--sdp-bg));
  color:var(--sdp-ink); font:inherit; font-size:13px; padding:7px 10px;
  outline:none; transition:border-color .15s, box-shadow .15s;
}
.sdp-input{height:34px;}
.sdp-textarea{min-height:64px; resize:vertical; line-height:1.6;}
.sdp-select{height:34px; padding-right:6px; cursor:pointer;}
.sdp-input:focus,.sdp-textarea:focus,.sdp-select:focus{border-color:var(--sdp-focus); box-shadow:0 0 0 3px color-mix(in srgb, var(--sdp-focus) 18%, transparent);}
.sdp-input::placeholder,.sdp-textarea::placeholder{color:color-mix(in srgb, var(--sdp-ink3) 72%, transparent);}
.sdp-input.is-serif{font-family:var(--sdp-serif); font-size:14px; font-weight:600;}
.sdp-grid2{display:grid; grid-template-columns:1fr 1fr; gap:0 16px;}
.sdp-grid3{display:grid; grid-template-columns:repeat(3,1fr); gap:0 14px;}
.sdp-inline{display:flex; align-items:center; gap:8px;}
.sdp-inline > .sdp-input{flex:1;}
.sdp-count{font-size:10.5px; color:var(--sdp-ink3); font-variant-numeric:tabular-nums; white-space:nowrap;}

.sdp-empty{
  border:1px dashed var(--sdp-line2); border-radius:12px; padding:26px 18px;
  text-align:center; color:var(--sdp-ink3); background:color-mix(in srgb, var(--sdp-surface) 50%, transparent);
}
.sdp-empty-title{font-family:var(--sdp-serif); font-size:15px; color:var(--sdp-ink2); font-weight:700; margin-bottom:4px;}
.sdp-empty-hint{font-size:12px; line-height:1.6; max-width:520px; margin:0 auto;}

.sdp-rows{display:flex; flex-direction:column; gap:8px;}
.sdp-row{
  display:flex; flex-direction:column; gap:0; align-items:stretch;
  padding:8px; border:1px solid var(--sdp-line); border-radius:10px;
  background:color-mix(in srgb, var(--sdp-surface-2) 22%, transparent);
}
.sdp-row .sdp-input{height:32px;}
.sdp-row .sdp-textarea{min-height:58px;}
.sdp-row-actions{display:flex; align-items:center; gap:2px; padding-top:2px; justify-content:flex-end;}
.sdp-order{display:flex; flex-direction:column; gap:1px;}

.sdp-scenes{display:flex; flex-direction:column; gap:12px;}
.sdp-scene{border:1px solid var(--sdp-line); border-radius:12px; background:color-mix(in srgb, var(--sdp-surface-2) 16%, var(--sdp-surface)); overflow:hidden;}
.sdp-scene-head{display:grid; grid-template-columns:auto 1fr auto; align-items:center; gap:8px; padding:8px 10px; border-bottom:1px solid var(--sdp-line);}
.sdp-scene-no{font-family:var(--sdp-serif); font-size:12px; font-weight:700; color:var(--sdp-accent); letter-spacing:.04em; white-space:nowrap;}
.sdp-scene .sdp-textarea{border:none; border-radius:0; background:transparent; padding:10px 12px; min-height:88px;}
.sdp-scene .sdp-textarea:focus{box-shadow:inset 0 0 0 2px var(--sdp-accent-soft);}
.sdp-scene-foot{display:flex; justify-content:space-between; gap:8px; padding:5px 12px 8px; font-size:10.5px; color:var(--sdp-ink3); border-top:1px dashed var(--sdp-line);}

.sdp-inner.is-wide{max-width:none;}
.sdp-shotsw{
  display:grid; grid-template-columns:240px minmax(0,860px) 300px;
  gap:20px; align-items:start; justify-content:center;
  margin:0 auto;
}
.sdp-shotsw-main{min-width:0; width:100%;}
.sdp-shotrail{
  position:sticky; top:0; align-self:start; max-height:calc(100vh - 96px); overflow:auto;
  background:color-mix(in srgb, var(--sdp-surface) 94%, transparent);
  border:1px solid var(--sdp-line); box-shadow:var(--sdp-shadow-sm);
  display:flex; flex-direction:column; min-height:0;
}
.sdp-shotrail.is-left{border-radius:12px;}
.sdp-shotrail.is-right{border-radius:12px;}
.sdp-shotrail-head{
  display:flex; align-items:center; gap:7px; padding:8px 10px; flex:none;
  border-bottom:1px solid var(--sdp-line); font-size:11.5px; color:var(--sdp-ink);
  position:sticky; top:0; background:var(--sdp-surface); z-index:1;
}
.sdp-shotrail-head b{font-weight:700;}
.sdp-shotrail-count{min-width:18px; padding:0 5px; border-radius:9px; background:var(--sdp-surface-2); color:var(--sdp-ink3); font-size:10px; text-align:center; font-variant-numeric:tabular-nums; margin-left:auto;}
.sdp-shotrail-list{display:flex; flex-direction:column; gap:1px; padding:4px; flex:1; min-height:0; overflow:auto;}
.sdp-shotrail-row{display:flex; align-items:center; gap:5px; width:100%; padding:5px 7px; border-radius:8px; font-size:11px; color:var(--sdp-ink2); cursor:pointer; user-select:none;}
.sdp-shotrail-batch{margin-left:auto; padding:2px 7px; border:1px solid var(--sdp-line2); border-radius:7px; background:var(--sdp-surface); color:var(--sdp-accent-ink); font-size:10px; font-weight:600; cursor:pointer; white-space:nowrap;}
.sdp-shotrail-batch:hover:not(:disabled){background:var(--sdp-accent-soft);}
.sdp-shotrail-batch:disabled{opacity:.55; cursor:default;}
.sdp-shotrail-thumb{width:36px; height:21px; flex:0 0 auto; border-radius:4px; object-fit:cover; background:var(--sdp-surface-2);}
.sdp-shotrail-state{font-size:9.5px; color:var(--sdp-ink3); white-space:nowrap;}
.sdp-shotrail-state.is-ok{color:var(--sdp-ok);}
.sdp-shotrail-state.is-run{color:var(--sdp-warn-label);}
.sdp-shotrail-state.is-fail{color:var(--sdp-danger);}
.sdp-shotrail-act{display:flex; gap:2px;}
.sdp-shotrail-mv.is-danger:hover{color:var(--sdp-danger); border-color:var(--sdp-danger);}
.sdp-batchbar{margin:6px 6px 2px; padding:7px 8px; border:1px solid var(--sdp-line); border-radius:9px; background:var(--sdp-surface-2);}
.sdp-batchbar.is-running{border-color:var(--sdp-accent); background:var(--sdp-accent-soft);}
.sdp-batchbar-head{display:flex; align-items:center; gap:6px; font-size:10.5px; color:var(--sdp-ink2);}
.sdp-batchbar-head b{flex:1; min-width:0; font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-batchbar-x{padding:1px 6px; border:1px solid var(--sdp-line2); border-radius:6px; background:var(--sdp-surface); color:var(--sdp-ink3); font-size:10px; cursor:pointer;}
.sdp-batchbar-bar{height:5px; margin:6px 0 4px; border-radius:4px; background:var(--sdp-line); overflow:hidden;}
.sdp-batchbar-bar i{display:block; height:100%; background:var(--sdp-accent); transition:width .3s ease;}
.sdp-batchbar-note{font-size:10px; color:var(--sdp-ink3); font-variant-numeric:tabular-nums;}
.sdp-acard-video{width:100%; height:100%; object-fit:cover; border-radius:8px; background:#000;}
.sdp-shotvideo-clear{padding:2px 7px; border:1px solid var(--sdp-line2); border-radius:6px; background:var(--sdp-surface); color:var(--sdp-ink3); font-size:10px; cursor:pointer; margin-left:6px;}
.sdp-shotvideo-clear:hover{color:var(--sdp-danger); border-color:var(--sdp-danger);}
.sdp-shotrail-row:focus-visible{outline:2px solid var(--sdp-focus); outline-offset:-2px;}
.sdp-shotrail-row:hover{background:var(--sdp-hover);}
.sdp-shotrail-row.is-active{background:var(--sdp-accent-soft); color:var(--sdp-accent-ink); font-weight:600;}
.sdp-shotrail-no{width:18px; text-align:right; color:var(--sdp-ink3); font-variant-numeric:tabular-nums;}
.sdp-shotrail-row.is-active .sdp-shotrail-no{color:var(--sdp-accent);}
.sdp-shotrail-name{flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-shotrail-dot{width:12px; text-align:center; font-size:10px; color:var(--sdp-ink3);}
.sdp-shotrail-dur{font-size:10px; color:var(--sdp-ink3); font-variant-numeric:tabular-nums; white-space:nowrap;}
.sdp-shotrail-move{display:flex; gap:2px; opacity:.55;}
.sdp-shotrail-row:hover .sdp-shotrail-move,.sdp-shotrail-row.is-active .sdp-shotrail-move{opacity:1;}
.sdp-shotrail-mv{width:15px; height:16px; padding:0; border:1px solid var(--sdp-line2); border-radius:4px; background:var(--sdp-surface); color:var(--sdp-ink3); font-size:9px; line-height:1; cursor:pointer;}
.sdp-shotrail-mv:hover:not(:disabled){background:var(--sdp-hover); color:var(--sdp-ink);}
.sdp-shotrail-mv:disabled{opacity:.3; cursor:default;}
.sdp-shotrail-empty{padding:14px 10px; font-size:10.5px; color:var(--sdp-ink3);}
.sdp-shotvideo{display:flex; flex-direction:column; gap:7px; padding:9px 10px 12px;}
.sdp-shotvideo-title{font-size:11px; font-weight:700; color:var(--sdp-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-shotvideo-status{font-size:10.5px; color:var(--sdp-ink3); line-height:1.45;}
.sdp-shotvideo-status.is-fail{color:var(--sdp-warn-label);}
.sdp-shotvideo-progress{display:flex; flex-direction:column; gap:3px; font-size:10px; color:var(--sdp-ink3);}
.sdp-shotvideo-bar{height:6px; border-radius:99px; background:var(--sdp-surface-2); overflow:hidden;}
.sdp-shotvideo-bar i{display:block; height:100%; border-radius:99px; background:var(--sdp-accent); transition:width .4s ease;}
.sdp-shotvideo-actions{display:flex; flex-direction:column; gap:6px;}
.sdp-shotvideo-player{display:flex; flex-direction:column; gap:5px; margin-top:2px;}
.sdp-shotvideo-video{width:100%; max-height:320px; border-radius:9px; background:#000;}
.sdp-shotvideo-bar2{display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:10.5px; color:var(--sdp-ink3);}
.sdp-shotvideo-download{color:var(--sdp-accent); font-weight:600; text-decoration:none; white-space:nowrap;}
.sdp-shotvideo-download:hover{text-decoration:underline;}
.sdp-shotvideo-empty{font-size:10.5px; color:var(--sdp-ink3); padding:18px 8px; text-align:center; border:1px dashed var(--sdp-line2); border-radius:9px; background:var(--sdp-bg);}
@container sdp (max-width: 1120px){
  .sdp-shotsw{grid-template-columns:1fr; margin:0;}
  .sdp-shotsw-main{padding:0;}
  .sdp-shotrail{position:static; max-height:none;}
  .sdp-shotrail.is-left{border:1px solid var(--sdp-line); border-radius:12px; margin-bottom:14px;}
  .sdp-shotrail.is-right{border:1px solid var(--sdp-line); border-radius:12px; margin-top:14px;}
  .sdp-shotrail-list{max-height:280px; flex:none;}
}
.sdp-chips{display:flex; flex-wrap:wrap; gap:5px;}
.sdp-chip{
  display:inline-flex; align-items:center; gap:4px; height:24px; padding:0 8px;
  border-radius:20px; border:1px solid var(--sdp-line2); background:var(--sdp-surface);
  color:var(--sdp-ink2); font:inherit; font-size:11px; cursor:pointer; white-space:nowrap;
}
.sdp-chip:hover{border-color:var(--sdp-ink3);}
.sdp-chip.is-on{background:var(--sdp-accent-soft); border-color:color-mix(in srgb, var(--sdp-accent) 30%, transparent); color:var(--sdp-accent-ink); font-weight:600;}
.sdp-chip.is-static{cursor:default;}
.sdp-code{font-size:10px; font-weight:700; letter-spacing:.03em; color:var(--sdp-ink3); font-variant-numeric:tabular-nums;}
.sdp-chip.is-on .sdp-code{color:var(--sdp-accent);}

.sdp-asset{display:grid; grid-template-columns:96px 1fr; gap:12px; padding:12px; border:1px solid var(--sdp-line); border-radius:12px; margin-bottom:10px; background:color-mix(in srgb, var(--sdp-surface-2) 14%, var(--sdp-surface));}
.sdp-thumb{width:96px; aspect-ratio:2/3; border-radius:8px; border:1px solid var(--sdp-line2); background:var(--sdp-surface-2); overflow:hidden; display:grid; place-items:center; color:var(--sdp-ink3); font-size:10px; text-align:center; padding:6px;}
.sdp-thumb img{width:100%; height:100%; object-fit:cover; display:block;}
.sdp-asset-main{min-width:0;}
.sdp-asset-head{display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:7px;}
.sdp-asset-name{font-size:13.5px; font-weight:700;}
.sdp-asset .sdp-textarea{min-height:58px; font-size:12px;}
.sdp-status{height:28px; border-radius:7px; font-size:11.5px; padding:0 8px; border:1px solid var(--sdp-line2); background:var(--sdp-surface); color:var(--sdp-ink2);}
.sdp-status.is-done{color:var(--sdp-ok); border-color:color-mix(in srgb, var(--sdp-ok) 32%, transparent); background:var(--sdp-ok-soft);}
.sdp-status.is-accepted{color:var(--sdp-ok); background:color-mix(in srgb, var(--sdp-ok) 20%, transparent); border-color:color-mix(in srgb, var(--sdp-ok) 45%, transparent);}

.sdp-shots{display:flex; flex-direction:column; gap:10px;}
.sdp-shot{border:1px solid var(--sdp-line); border-radius:12px; background:var(--sdp-surface); overflow:hidden; box-shadow:var(--sdp-shadow-sm);}
.sdp-shot-head{display:flex; align-items:center; gap:9px; padding:9px 12px; cursor:pointer; user-select:none;}
.sdp-shot-no{font-family:var(--sdp-serif); font-size:13px; font-weight:700; color:var(--sdp-accent); white-space:nowrap;}
.sdp-shot-title{font-size:11px; font-weight:600; color:var(--sdp-ink2); max-width:160px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-shot-meta{display:flex; align-items:center; gap:7px; flex-wrap:wrap; font-size:11px; color:var(--sdp-ink3); min-width:0;}
.sdp-shot-note{font-size:11.5px; color:var(--sdp-ink3); overflow:hidden; text-overflow:ellipsis; white-space:nowrap; flex:1; min-width:60px;}
.sdp-shot-body{padding:2px 12px 12px; border-top:1px dashed var(--sdp-line);}

.sdp-stats{display:flex; flex-wrap:wrap; gap:18px; padding:12px 16px; border:1px solid var(--sdp-line); border-radius:12px; background:color-mix(in srgb, var(--sdp-surface) 65%, transparent); margin-bottom:16px;}
.sdp-stat{display:flex; flex-direction:column; gap:1px;}
.sdp-stat b{font-family:var(--sdp-serif); font-size:19px; line-height:1.1; font-variant-numeric:tabular-nums;}
.sdp-stat span{font-size:10px; color:var(--sdp-ink3); letter-spacing:.08em; text-transform:uppercase;}
.sdp-stat.is-warn b{color:var(--sdp-warn-label);}

.sdp-toggle{display:flex; align-items:center; gap:8px; font-size:12.5px; color:var(--sdp-ink2); cursor:pointer; padding:5px 0;}
.sdp-toggle input{width:15px; height:15px; accent-color:var(--sdp-ok);}

.sdp-modal{position:absolute; inset:0; z-index:80; display:flex; align-items:center; justify-content:center; padding:18px; background:var(--dsw-alias-bg-mask-1, rgba(0,0,0,.32)); backdrop-filter:blur(2px);}
.sdp-modal-card{width:min(640px,100%); max-height:min(84vh,760px); display:flex; flex-direction:column; background:var(--sdp-bg); border:1px solid var(--sdp-line2); border-radius:18px; box-shadow:0 30px 80px rgba(0,0,0,.28); overflow:hidden;}
.sdp-modal-head{display:flex; align-items:center; gap:10px; padding:14px 18px; border-bottom:1px solid var(--sdp-line);}
.sdp-modal-title{font-family:var(--sdp-serif); font-size:17px; font-weight:700;}
.sdp-modal-body{padding:16px 18px 20px; overflow:auto;}
.sdp-modal-section{margin-bottom:18px;}
.sdp-modal-section:last-child{margin-bottom:0;}
.sdp-modal-label{font-size:10.5px; letter-spacing:.14em; color:var(--sdp-ink3); font-weight:700; text-transform:uppercase; margin-bottom:8px;}
.sdp-listrow{display:flex; align-items:center; gap:8px; padding:6px 8px; border:1px solid var(--sdp-line); border-radius:9px; margin-bottom:6px; background:var(--sdp-surface);}
.sdp-listrow.is-active{border-color:var(--sdp-accent); box-shadow:0 0 0 2px var(--sdp-accent-soft);}
.sdp-listrow .sdp-input{height:30px; flex:1; min-width:0; border-color:transparent; background:transparent; padding:0 6px; font-size:13px;}
.sdp-listrow .sdp-input:focus{border-color:var(--sdp-line2); background:var(--sdp-surface); box-shadow:none;}
.sdp-listrow .sdp-pick{flex:1; min-width:0; text-align:left; border:none; background:transparent; font:inherit; font-size:12.5px; color:var(--sdp-ink2); cursor:pointer; padding:4px 6px; border-radius:6px;}
.sdp-listrow .sdp-pick:hover{background:var(--sdp-hover); color:var(--sdp-ink);}
.sdp-newrow{display:flex; gap:7px; margin-top:8px;}
.sdp-newrow .sdp-input{flex:1; height:32px;}

.sdp-toast{
  position:absolute; left:50%; bottom:22px; transform:translateX(-50%);
  background:var(--sdp-ink); color:var(--sdp-bg); font-size:12.5px;
  padding:8px 16px; border-radius:20px; box-shadow:0 10px 30px rgba(0,0,0,.22);
  z-index:90; pointer-events:none; max-width:80%;
}
.sdp-help{border:1px solid var(--sdp-line); border-radius:12px; padding:12px 14px; background:color-mix(in srgb, var(--sdp-surface-2) 30%, transparent); margin-bottom:18px;}
.sdp-help-title{font-size:12px; font-weight:700; color:var(--sdp-ink2); margin-bottom:4px;}
.sdp-help-body{font-size:12px; color:var(--sdp-ink2); line-height:1.7;}
.sdp-footnote{font-size:10.5px; color:var(--sdp-ink3); margin-top:18px; line-height:1.6;}

.sdp-page :focus-visible{outline:2px solid var(--sdp-focus); outline-offset:2px;}
.sdp-btn:focus-visible,.sdp-tab:focus-visible,.sdp-stageitem:focus-visible,.sdp-chip:focus-visible{outline:2px solid var(--sdp-focus); outline-offset:1px;}

@container sdp (max-width: 820px){
  .sdp-body{flex-direction:column;}
  .sdp-rail{width:auto; border-right:none; border-bottom:1px solid var(--sdp-line); padding:8px 8px 6px; display:flex; flex-direction:column; max-height:168px;}
  .sdp-rail-head{padding:0 4px 6px;}
  .sdp-bar{margin:0 4px 8px;}
  .sdp-stageitem{display:inline-flex; width:auto; margin:0 4px 4px 0; padding:6px 9px; grid-template-columns:auto auto;}
  .sdp-stageitem .sdp-num{width:22px; height:22px; border-radius:7px;}
  .sdp-stageitem .sdp-stagesub{display:none;}
  .sdp-stageitem .sdp-stagebadge{display:none;}
  .sdp-rail-stat,.sdp-rail-note{display:none;}
  .sdp-rail-list{display:flex; flex-wrap:wrap; overflow:auto;}
  .sdp-main{padding:16px 14px 60px;}
  .sdp-grid2,.sdp-grid3{grid-template-columns:1fr;}
  .sdp-row-main{grid-template-columns:1fr;}
  .sdp-bindselect{width:100%;}
  .sdp-bindaudio{width:100%;}
  .sdp-boundname{max-width:100%;}
  .sdp-asset{grid-template-columns:72px 1fr;}
  .sdp-thumb{width:72px;}
}
@media (max-width: 900px){
  .sdp-body{flex-direction:column;}
  .sdp-rail{width:auto; border-right:none; border-bottom:1px solid var(--sdp-line); padding:8px 8px 6px; display:flex; flex-direction:column; max-height:168px;}
  .sdp-rail-head{padding:0 4px 6px;}
  .sdp-bar{margin:0 4px 8px;}
  .sdp-stageitem{display:inline-flex; width:auto; margin:0 4px 4px 0; padding:6px 9px; grid-template-columns:auto auto;}
  .sdp-stageitem .sdp-num{width:22px; height:22px; border-radius:7px;}
  .sdp-stageitem .sdp-stagesub{display:none;}
  .sdp-stageitem .sdp-stagebadge{display:none;}
  .sdp-rail-stat,.sdp-rail-note{display:none;}
  .sdp-rail-list{display:flex; flex-wrap:wrap; overflow:auto;}
  .sdp-main{padding:16px 14px 60px;}
  .sdp-grid2,.sdp-grid3{grid-template-columns:1fr;}
  .sdp-row{grid-template-columns:1fr;}
  .sdp-asset{grid-template-columns:72px 1fr;}
  .sdp-thumb{width:72px;}
}
@media (max-width: 620px){
  .sdp-top{padding:8px 10px; gap:7px;}
  .sdp-tagline,.sdp-brandtext{display:none;}
  .sdp-projectbtn{max-width:44vw;}
  .sdp-actions .sdp-btn span.sdp-btnlabel{display:none;}
  .sdp-card-head{padding:11px 12px 9px;}
  .sdp-card-body{padding:12px;}
  .sdp-asset{grid-template-columns:1fr;}
  .sdp-thumb{width:100%; aspect-ratio:16/9;}
}
/* 深浅色不做本地覆盖：一律由 DSH 主题变量切换（body[data-ds-dark-theme] 会自动改变量值），
   否则会出现“DSH 是浅色、插件却跟着系统切深色”的错位。 */
`;    const CSS_EXTRA = `
/* v0.4：镜头素材、视频、进度、时间轴 */
.sdp-media{display:flex; flex-direction:column; gap:10px;}
.sdp-media-row{border:1px solid var(--sdp-line); border-radius:12px; padding:10px 11px; background:color-mix(in srgb, var(--sdp-surface-2) 12%, var(--sdp-surface));}
.sdp-media-head{display:flex; align-items:center; gap:8px; flex-wrap:wrap;}
.sdp-media-title{font-size:12.5px; font-weight:600; min-width:64px;}
.sdp-media-meta{font-size:11px; color:var(--sdp-ink3);}
.sdp-media-main{display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.15fr); gap:10px; margin-top:8px; align-items:start;}
.sdp-video{width:100%; max-height:230px; border-radius:10px; background:#0b0b0b; display:block;}
.sdp-video-empty{border:1px dashed var(--sdp-line2); border-radius:10px; padding:18px 10px; text-align:center; font-size:11.5px; color:var(--sdp-ink3);}
.sdp-audio-line{display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-top:6px;}
.sdp-audio-line audio{flex:1 1 180px; min-width:120px; height:34px;}
.sdp-badge{display:inline-flex; align-items:center; gap:4px; font-size:10.5px; font-weight:600; padding:2px 7px; border-radius:99px; border:1px solid var(--sdp-line2); color:var(--sdp-ink2); background:var(--sdp-surface);}
.sdp-badge.is-ok{color:var(--sdp-ok); border-color:color-mix(in srgb, var(--sdp-ok) 40%, var(--sdp-line2)); background:var(--sdp-ok-soft);}
.sdp-badge.is-warn{color:var(--sdp-warn-label); border-color:color-mix(in srgb, var(--sdp-warn) 40%, var(--sdp-line2)); background:var(--sdp-warn-soft);}
.sdp-progress{height:6px; border-radius:99px; background:var(--sdp-line); overflow:hidden; margin-top:8px;}
.sdp-progress>i{display:block; height:100%; background:var(--sdp-accent); transition:width .5s;}
.sdp-timeline{width:100%; border-collapse:collapse; font-size:11.5px; margin-top:8px;}
.sdp-timeline th,.sdp-timeline td{text-align:left; padding:5px 6px; border-bottom:1px solid var(--sdp-line); white-space:nowrap;}
.sdp-timeline th{font-size:10px; letter-spacing:.08em; text-transform:uppercase; color:var(--sdp-ink3); font-weight:700;}
.sdp-timeline td.is-num{font-variant-numeric:tabular-nums;}
.sdp-warnbox{border:1px solid color-mix(in srgb, var(--sdp-warn) 40%, var(--sdp-line)); background:var(--sdp-warn-soft); color:var(--sdp-warn-label); border-radius:10px; padding:8px 10px; font-size:11.5px; line-height:1.6; margin-top:8px;}
.sdp-okbox{border:1px solid color-mix(in srgb, var(--sdp-ok) 35%, var(--sdp-line)); background:var(--sdp-ok-soft); color:var(--sdp-ok); border-radius:10px; padding:8px 10px; font-size:11.5px; margin-top:8px;}
.sdp-settings-sub{font-size:11px; color:var(--sdp-ink3); margin:-2px 0 6px;}
@media (max-width: 720px){ .sdp-media-main{grid-template-columns:1fr;} }
/* 参考图选择（资产生成 /images/edits） */
.sdp-refpick{display:flex; flex-wrap:wrap; gap:6px; padding:2px 0 4px; align-items:center;}
.sdp-refchip{display:inline-flex; align-items:center; gap:5px; flex:none; max-width:160px; padding:3px 8px 3px 3px; border:1px solid var(--sdp-line2); border-radius:9px; background:var(--sdp-surface); color:var(--sdp-ink2); font:inherit; font-size:10.5px; cursor:pointer; white-space:nowrap;}
.sdp-refchip img{width:22px; height:22px; object-fit:cover; border-radius:6px; display:block; background:var(--sdp-surface-2);}
.sdp-refchip span{overflow:hidden; text-overflow:ellipsis;}
.sdp-refchip:hover{border-color:var(--sdp-ink3);}
.sdp-refchip.is-on{border-color:var(--sdp-accent); background:var(--sdp-accent-soft); color:var(--sdp-accent-ink); font-weight:600;}
.sdp-refchip.is-add{border-style:dashed; color:var(--sdp-ink3); padding:3px 9px;}
.sdp-refchip.is-add:hover{color:var(--sdp-ink); border-color:var(--sdp-ink3);}
.sdp-refchip.is-file{padding-right:3px;}
.sdp-refx{border:none; background:transparent; color:var(--sdp-ink3); font:inherit; font-size:13px; line-height:1; padding:0 3px; cursor:pointer; border-radius:4px;}
.sdp-refx:hover{color:var(--sdp-danger); background:var(--sdp-danger-soft);}
.sdp-refchip-ph{width:22px; height:22px; flex:none; display:grid; place-items:center; border-radius:6px; background:var(--sdp-surface-2); color:var(--sdp-ink3); font-size:12px;}
.sdp-chip.is-off{opacity:.48;}
.sdp-translate-bar{display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-top:7px;}
.sdp-translate-hint{font-size:10.5px; color:var(--sdp-ink3);}
.sdp-translate-bar .sdp-select{width:auto; min-width:86px; height:28px;}
.sdp-translate{margin-top:8px; border:1px solid color-mix(in srgb, var(--sdp-accent) 22%, var(--sdp-line)); border-radius:9px; background:color-mix(in srgb, var(--sdp-accent-soft) 60%, var(--sdp-surface)); padding:8px 10px;}
.sdp-translate.is-stale{opacity:.66;}
.sdp-translate-head{display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:10.5px; color:var(--sdp-ink3); margin-bottom:6px;}
.sdp-translate-head b{font-size:11px; color:var(--sdp-ink2);}
.sdp-translate-stale{color:var(--sdp-warn-label);}
.sdp-translate-copy,.sdp-translate-x{margin-left:auto; border:1px solid var(--sdp-line2); background:var(--sdp-surface); color:var(--sdp-ink2); font:inherit; font-size:10px; line-height:1; padding:4px 7px; border-radius:6px; cursor:pointer;}
.sdp-translate-x{margin-left:0;}
.sdp-translate-copy:hover,.sdp-translate-x:hover{background:var(--sdp-surface-2); color:var(--sdp-ink);}
.sdp-translate-body{white-space:pre-wrap; font-size:12px; line-height:1.65; color:var(--sdp-ink); user-select:text; word-break:break-word; max-height:280px; overflow:auto;}
.sdp-batchbar{display:flex; align-items:center; gap:10px; flex-wrap:wrap; padding:7px 10px; margin-bottom:10px; border:1px solid var(--sdp-line); border-radius:8px; background:var(--sdp-surface-2);}
/* v0.4.1：分镜资产缩略图 */
.sdp-boardpreviews{display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;}
.sdp-boardthumb{position:relative; width:112px; border:1px solid var(--sdp-line2); border-radius:8px; overflow:hidden; padding:0; background:var(--sdp-surface); cursor:zoom-in;}
.sdp-boardthumb img{width:100%; height:100%; object-fit:cover; display:block;}
.sdp-boardthumb .sdp-code{position:absolute; left:4px; top:4px; background:rgba(0,0,0,.62); color:#fff; padding:0 4px; border-radius:4px; font-size:9px;}
/* v0.2：项目级/集级分层、资产库、设置、冲突条 */
.sdp-rail-group{font-size:9.5px; letter-spacing:.16em; color:var(--sdp-ink3); font-weight:700; text-transform:uppercase; margin:10px 8px 5px;}
.sdp-rail-group:first-of-type{margin-top:2px;}
.sdp-toolbar{display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:14px;}
.sdp-toolbar .sdp-search{flex:1 1 200px; min-width:140px; height:32px; border:1px solid var(--sdp-line2); border-radius:9px; background:var(--sdp-surface); color:var(--sdp-ink); font:inherit; font-size:12.5px; padding:0 10px; outline:none;}
.sdp-toolbar .sdp-search:focus{border-color:var(--sdp-focus); box-shadow:0 0 0 3px color-mix(in srgb, var(--sdp-focus) 18%, transparent);}
.sdp-filters{display:flex; gap:4px; flex-wrap:wrap;}
.sdp-filter{height:28px; padding:0 10px; border-radius:20px; border:1px solid var(--sdp-line2); background:transparent; color:var(--sdp-ink2); font:inherit; font-size:11.5px; cursor:pointer; white-space:nowrap;}
.sdp-filter:hover{border-color:var(--sdp-ink3);}
.sdp-filter.is-on{background:var(--sdp-ink); border-color:var(--sdp-ink); color:var(--sdp-bg); font-weight:600;}
.sdp-asset-grid{display:grid; grid-template-columns:repeat(auto-fill,minmax(250px,1fr)); gap:12px;}
.sdp-acard{border:1px solid var(--sdp-line); border-radius:13px; background:var(--sdp-surface); overflow:hidden; display:flex; flex-direction:column; min-width:0; box-shadow:var(--sdp-shadow-sm);}
.sdp-acard-thumb{aspect-ratio:4/3; background:var(--sdp-surface-2); position:relative; overflow:hidden; display:grid; place-items:center; cursor:pointer;}
.sdp-acard-thumb img{width:100%; height:100%; object-fit:cover; display:block;}
.sdp-acard-thumb .sdp-thumb-code{font-family:var(--sdp-serif); font-size:22px; font-weight:700; color:var(--sdp-ink3); opacity:.7;}
.sdp-acard-thumb .sdp-thumb-kind{position:absolute; left:7px; top:7px; background:rgba(0,0,0,.62); color:#fff; font-size:9.5px; letter-spacing:.08em; padding:2px 6px; border-radius:20px; backdrop-filter:blur(3px);}
.sdp-acard-thumb .sdp-thumb-source{position:absolute; right:7px; top:7px; background:color-mix(in srgb, var(--sdp-surface) 92%, transparent); color:var(--sdp-ink2); font-size:9px; padding:2px 6px; border-radius:20px; max-width:70%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-acard-body{padding:9px 11px 10px; display:flex; flex-direction:column; gap:6px; min-width:0; flex:1;}
.sdp-acard-head{display:flex; align-items:center; gap:6px; min-width:0;}
.sdp-acard-name{font-size:13px; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-acard-prompt{font-size:11px; color:var(--sdp-ink2); line-height:1.5; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; min-height:33px;}
.sdp-acard-audio{width:100%; height:30px; margin-top:2px;}
/* 资产编辑弹窗里的表单：下边距大一点、提示词框更高。 */
.sdp-assetedit .sdp-field{margin-bottom:14px;}
.sdp-assetedit .sdp-field:last-child{margin-bottom:0;}
.sdp-assetedit .sdp-textarea{font-size:12.5px; line-height:1.6;}
.sdp-assetedit .sdp-prompt-area{min-height:150px;}
.sdp-assetedit .sdp-grid3{gap:0 16px;}
.sdp-assetedit .sdp-refpick{gap:8px;}
/* 编辑弹窗：左边预览（点图放大）+ 右边表单；窄屏时预览收到上面一行。 */
.sdp-assetdlg{display:grid; grid-template-columns:220px minmax(0,1fr); gap:18px; align-items:start;}
.sdp-assetdlg-thumb{width:100%; border:1px solid var(--sdp-line2); border-radius:10px; overflow:hidden; background:var(--sdp-surface-2); padding:0; display:grid; place-items:center; aspect-ratio:4/3; cursor:zoom-in;}
.sdp-assetdlg-thumb img{width:100%; height:100%; object-fit:contain; display:block;}
.sdp-assetdlg-thumb.is-empty{font-family:var(--sdp-serif); font-size:26px; font-weight:700; color:var(--sdp-ink3); opacity:.7; cursor:default;}
.sdp-assetdlg-audio{width:100%; margin-top:8px; height:32px;}
.sdp-assetdlg-video{width:100%; border-radius:10px; background:#000; display:block;}
@media (max-width:760px){
  .sdp-assetdlg{grid-template-columns:1fr;}
  .sdp-assetdlg-thumb{max-width:200px;}
}
.sdp-source{font-size:9.5px; color:var(--sdp-accent-ink); background:var(--sdp-accent-soft); border-radius:20px; padding:1px 7px; white-space:nowrap; max-width:150px; overflow:hidden; text-overflow:ellipsis;}
.sdp-busy{display:inline-flex; align-items:center; gap:5px; font-size:11px; color:var(--sdp-ink3);}
.sdp-spinner{width:12px; height:12px; border:2px solid var(--sdp-line2); border-top-color:var(--sdp-accent); border-radius:50%; display:inline-block; animation:sdp-spin .7s linear infinite;}
@keyframes sdp-spin{to{transform:rotate(360deg);}}
.sdp-banner{border:1px solid color-mix(in srgb, var(--sdp-danger) 35%, var(--sdp-line)); background:var(--sdp-danger-soft); color:var(--sdp-danger); border-radius:12px; padding:10px 13px; margin-bottom:16px; display:flex; align-items:center; gap:10px; flex-wrap:wrap; font-size:12px;}
.sdp-banner b{font-size:12.5px;}
.sdp-banner .sdp-banner-actions{margin-left:auto; display:flex; gap:6px;}
.sdp-banner.is-info{border-color:var(--sdp-line2); background:var(--sdp-surface-2); color:var(--sdp-ink2);}
.sdp-epbar{display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:9px 12px; border:1px solid var(--sdp-line); border-radius:11px; background:color-mix(in srgb, var(--sdp-surface-2) 25%, transparent); margin-bottom:14px; font-size:12px; color:var(--sdp-ink2);}
.sdp-epbar b{color:var(--sdp-ink);}
.sdp-epbar .sdp-epbar-actions{margin-left:auto; display:flex; gap:5px; flex-wrap:wrap;}
.sdp-chaptertext{white-space:pre-wrap; line-height:1.8; font-size:12.5px; color:var(--sdp-ink2); max-height:260px; overflow:auto; padding:10px 12px; border:1px dashed var(--sdp-line2); border-radius:9px; background:var(--sdp-bg); margin-top:9px;}
.sdp-fieldrow{display:grid; grid-template-columns:1fr 1fr; gap:0 12px;}
.sdp-settings-sec{border:1px solid var(--sdp-line); border-radius:12px; padding:13px 14px; margin-bottom:12px; background:color-mix(in srgb, var(--sdp-surface-2) 18%, var(--sdp-surface));}
.sdp-settings-sec h4{margin:0 0 10px; font-family:var(--sdp-serif); font-size:14px;}
.sdp-setting-grid{display:grid; grid-template-columns:150px 1fr; gap:7px 10px; align-items:center; font-size:12px;}
.sdp-setting-grid label{color:var(--sdp-ink2);}
.sdp-setting-grid .sdp-input{height:32px;}
.sdp-settings-note{font-size:10.5px; color:var(--sdp-ink3); line-height:1.55; margin-top:9px;}
.sdp-checkline{display:flex; align-items:center; gap:7px; font-size:11.5px; color:var(--sdp-ink2); margin-top:7px;}
.sdp-modal-wide .sdp-modal-card{width:min(860px,100%);}
.sdp-pick-grid{display:grid; grid-template-columns:repeat(auto-fill,minmax(150px,1fr)); gap:9px; max-height:48vh; overflow:auto; padding:2px;}
.sdp-pickcard{border:1px solid var(--sdp-line); border-radius:10px; overflow:hidden; background:var(--sdp-surface); cursor:pointer; display:flex; flex-direction:column;}
.sdp-pickcard:hover{border-color:var(--sdp-accent);}
.sdp-pickcard.is-on{border-color:var(--sdp-accent); box-shadow:0 0 0 2px var(--sdp-accent-soft);}
.sdp-pickcard .sdp-pickthumb{aspect-ratio:4/3; background:var(--sdp-surface-2); display:grid; place-items:center; overflow:hidden;}
.sdp-pickcard .sdp-pickthumb img{width:100%; height:100%; object-fit:cover;}
.sdp-pickcard .sdp-pickmeta{padding:6px 8px; font-size:10.5px; color:var(--sdp-ink2); display:flex; flex-direction:column; gap:2px; min-width:0;}
.sdp-pickcard .sdp-pickmeta b{font-size:11.5px; color:var(--sdp-ink); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-empty-page{height:100%; display:flex; align-items:center; justify-content:center; padding:30px;}
.sdp-empty-page-card{max-width:460px; text-align:center;}
.sdp-empty-page-card h2{font-family:var(--sdp-serif); font-size:24px; margin:0 0 8px;}
.sdp-empty-page-card p{color:var(--sdp-ink2); font-size:13px; line-height:1.7; margin:0 0 16px;}
.sdp-loading{height:100%; display:grid; place-items:center; color:var(--sdp-ink3); font-size:13px; gap:10px;}
.sdp-errorbox{max-width:620px; margin:60px auto; border:1px solid color-mix(in srgb, var(--sdp-danger) 35%, var(--sdp-line)); background:var(--sdp-danger-soft); color:var(--sdp-danger); border-radius:12px; padding:16px; font-size:12.5px; line-height:1.7;}
.sdp-statusline{font-size:10.5px; color:var(--sdp-ink3); white-space:nowrap;}
.sdp-acard .sdp-status{height:24px; font-size:10.5px; padding:0 6px;}
.sdp-chapterpill{display:inline-flex; align-items:center; gap:4px; height:22px; padding:0 8px; border-radius:20px; background:var(--sdp-accent-soft); color:var(--sdp-accent-ink); font-size:10.5px; font-weight:600; white-space:nowrap;}
.sdp-asset-count{font-size:10.5px; color:var(--sdp-ink3);}
@media (max-width: 900px){
  .sdp-asset-grid{grid-template-columns:repeat(auto-fill,minmax(160px,1fr));}
  .sdp-setting-grid{grid-template-columns:1fr;}
  .sdp-pick-grid{grid-template-columns:repeat(auto-fill,minmax(120px,1fr));}
}
.sdp-thumb-refs{position:absolute;left:7px;bottom:7px;background:rgba(0,0,0,.55);color:#fff;font-size:9px;padding:1px 6px;border-radius:20px;letter-spacing:.04em;}
.sdp-thumb-ratio{position:absolute;right:7px;bottom:7px;background:rgba(0,0,0,.55);color:#fff;font-size:9px;padding:1px 6px;border-radius:20px;letter-spacing:.04em;}
.sdp-row-main{display:grid;grid-template-columns:minmax(140px,180px) minmax(0,1fr) auto;gap:8px;align-items:center;width:100%;min-width:0;}
.sdp-row-main > *{min-width:0;}
/* 设定集条目：名称与描述同一行、同一高度（描述仍是 textarea，可手动往下拖高）。 */
.sdp-row-main .sdp-input,
.sdp-row-main .sdp-textarea{height:32px; min-height:32px;}
.sdp-row-main .sdp-textarea{padding:4px 10px; line-height:22px;}
.sdp-bindrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 0 2px;border-top:1px dashed var(--sdp-line);margin-top:7px;}
.sdp-bindlabel{font-size:10px;letter-spacing:.1em;color:var(--sdp-ink3);font-weight:700;text-transform:uppercase;}
.sdp-bindselect{width:190px;height:28px;font-size:11.5px;padding:0 7px;}
.sdp-bound{display:flex;align-items:center;gap:7px;flex-wrap:wrap;min-width:0;}
.sdp-bindthumb{width:44px;height:44px;flex:none;border-radius:7px;border:1px solid var(--sdp-line2);background:var(--sdp-surface-2);overflow:hidden;padding:0;cursor:zoom-in;display:grid;place-items:center;}
.sdp-bindthumb img{width:100%;height:100%;object-fit:contain;display:block;}
.sdp-boundname{font-size:11.5px;color:var(--sdp-ink2);max-width:170px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.sdp-bindaudio{height:28px;width:220px;max-width:64vw;}
.sdp-lightbox{position:absolute;inset:0;z-index:120;background:var(--dsw-alias-bg-mask-photo, rgba(0,0,0,.88));display:flex;align-items:center;justify-content:center;padding:14px;cursor:zoom-out;}
.sdp-lightbox img{max-width:96%;max-height:88%;object-fit:contain;border-radius:6px;background:#0b0b0b;box-shadow:0 30px 90px rgba(0,0,0,.55);}
.sdp-lightbox-close{position:absolute;right:14px;top:12px;width:34px;height:34px;border-radius:50%;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.08);color:#fff;font-size:18px;line-height:1;cursor:pointer;display:grid;place-items:center;}
.sdp-lightbox-close:hover{background:rgba(255,255,255,.18);}
.sdp-lightbox-cap{position:absolute;left:16px;bottom:14px;color:#fff;font-size:12px;max-width:80%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.85;}
.sdp-acard-thumb img{object-fit:contain;background:var(--sdp-surface-2);}
@media (max-width: 900px){
  .sdp-row-main{grid-template-columns:1fr;}
  .sdp-bindselect{width:100%;}
  .sdp-bindaudio{width:100%;}
}
/* 深色不需要单独覆盖：banner / errorbox / source / chapterpill 都走主题变量。 */
.sdp-segbtn{border:0; background:transparent; color:var(--sdp-ink2); font:inherit; font-size:11.5px; padding:5px 12px; cursor:pointer;}
.sdp-segbtn.is-on{background:var(--sdp-ink); color:var(--sdp-bg); font-weight:600;}
.sdp-segbtn.is-disabled{opacity:.45; cursor:not-allowed;}
.sdp-chip-img{width:18px; height:18px; border-radius:4px; object-fit:cover; flex:none;}
.sdp-chip-img.is-ph{display:grid; place-items:center; background:var(--sdp-surface-2); color:var(--sdp-ink3); font-size:11px; line-height:1;}
.sdp-chip-x{margin-left:auto; padding:0 3px; border:0; background:transparent; color:var(--sdp-ink3); font-size:11px; cursor:pointer; line-height:1;}
.sdp-chip-x:hover{color:var(--sdp-danger);}
.sdp-style-area{min-height:52px;}
@media (max-width:720px){
}
`;

const CSS_DSH = `
/* ==========================================================================
   DSH-native skin (0.20)
   目标：视觉语言对齐 DSH 自身的页面 / 设置面板：
   - 页面标题 20/28 500，说明 13/20，小节标题 16/24 500
   - 卡片 = layer-2 填充 + 0.5px l4 描边 + 20px 圆角，无投影
   - 输入 32px / 圆角 12 / 0.5px l4；按钮 32px / 圆角 12
   - 悬停一律 interactive-bg-hover；不再用自造的渐变、阴影和装饰色
   ========================================================================== */
.sdp-page{
  --sdp-radius: var(--dsw-radius-lg, 16px);
  --sdp-serif: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Noto Sans CJK SC", sans-serif);
  --sdp-sans: var(--dsw-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Noto Sans CJK SC", sans-serif);
  --sdp-accent-soft: var(--dsw-alias-bg-module-platform, #f5f6f7);
  --sdp-shadow: none;
  --sdp-shadow-sm: none;
  font-size:14px; line-height:22px;
}

/* ---------- 顶栏：一条 52px 的页面头，不再做渐变和品牌墙 ---------- */
.sdp-top{
  height:52px; min-height:52px; padding:0 20px; gap:10px; flex-wrap:nowrap;
  background:var(--dsw-alias-bg-base, #fff); background-image:none;
  border-bottom:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  box-shadow:none;
}
.sdp-brand{gap:8px;}
.sdp-mark{
  width:28px; height:28px; border-radius:8px; background:transparent;
  color:var(--dsw-alias-label-primary, #0f1115); box-shadow:none;
}
.sdp-mark svg{width:22px; height:22px;}
.sdp-brandname{
  font-family:var(--sdp-sans); font-size:14px; font-weight:500;
  line-height:22px; letter-spacing:0;
}
.sdp-tagline{display:none;}
.sdp-sep{display:none;}
.sdp-projectbtn{
  height:30px; padding:0 10px; max-width:210px; border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:10px; background:transparent; font-size:13px;
}
.sdp-projectbtn:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06)); border-color:var(--dsw-alias-border-l3, rgba(0,0,0,.12));}
.sdp-projectbtn .sdp-pname{font-weight:500;}
.sdp-caret{font-size:9px; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-tabs{
  flex:0 1 auto; gap:2px; padding:3px; border-radius:10px;
  background:var(--dsw-alias-bg-module-platform, #f5f6f7);
}
.sdp-tab{
  height:28px; padding:0 10px; border:0; border-radius:8px; background:transparent;
  color:var(--dsw-alias-label-secondary, #43454a); font-size:12.5px;
}
.sdp-tab:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06)); color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-tab.is-active{
  background:var(--dsw-alias-bg-layer-1, #fff); border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  color:var(--dsw-alias-label-primary, #0f1115); font-weight:500;
  box-shadow:0 1px 2px #0000000f;
}
.sdp-tab.is-add{height:28px; padding:0 8px; border:0; background:transparent; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-actions{gap:2px;}
.sdp-actions .sdp-btn{
  height:28px; padding:0 9px; border-color:transparent; background:transparent;
  border-radius:8px; font-size:12px; color:var(--dsw-alias-label-secondary, #43454a);
}
.sdp-actions .sdp-btn:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06)); color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-statusline{font-size:11px; color:var(--dsw-alias-label-tertiary, #8b909a); padding-right:4px;}

/* ---------- 基础控件：DSH 的 32px / 12px 圆角 / 0.5px 描边 ---------- */
.sdp-btn{
  height:32px; padding:0 12px; border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:var(--dsw-radius-md, 12px); background:transparent;
  color:var(--dsw-alias-label-primary, #0f1115); font-size:13px; font-weight:400;
}
.sdp-btn:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
.sdp-btn.is-primary{
  background:var(--dsw-alias-button-primary-fill, #0f1115); border-color:transparent;
  color:var(--dsw-alias-label-primary-foreground, #fff);
}
.sdp-btn.is-primary:hover{background:var(--dsw-alias-button-primary-hover, #43454a);}
.sdp-btn.is-primary:disabled{opacity:.45;}
.sdp-btn.is-ghost{border-color:transparent; background:transparent;}
.sdp-btn.is-ghost:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
.sdp-btn.is-tiny{height:28px; padding:0 10px; border-radius:var(--dsw-radius-sm, 8px); font-size:12px;}
.sdp-btn.is-danger{border-color:color-mix(in srgb, var(--dsw-alias-state-error-primary, #ec1313) 55%, transparent); color:var(--dsw-alias-state-error-primary, #ec1313);}
.sdp-iconbtn{
  width:28px; height:28px; border:0; border-radius:8px; background:transparent;
  color:var(--dsw-alias-label-secondary, #43454a);
}
.sdp-iconbtn:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06)); color:var(--dsw-alias-label-primary, #0f1115);}

.sdp-label{
  display:flex; align-items:baseline; gap:7px; margin-bottom:4px;
  font-size:12px; font-weight:400; letter-spacing:0; color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-hint{font-size:11.5px; line-height:17px; color:var(--dsw-alias-label-tertiary, #8b909a); margin-top:4px;}
.sdp-input,.sdp-textarea,.sdp-select{
  min-height:32px; padding:0 10px; border:.5px solid var(--dsw-alias-border-l4, rgba(0,0,0,.16));
  border-radius:var(--dsw-radius-md, 12px); background:var(--dsw-alias-bg-layer-1, #fff);
  color:var(--dsw-alias-label-primary, #0f1115); font-size:13px; line-height:20px;
  transition:border-color .12s;
}
.sdp-textarea{padding:7px 10px; line-height:1.6;}
.sdp-input:focus,.sdp-textarea:focus,.sdp-select:focus{
  border-color:var(--dsw-alias-state-business-primary, #4176e6); box-shadow:none; outline:none;
}
.sdp-input::placeholder,.sdp-textarea::placeholder{color:var(--dsw-alias-label-dimmed, #a2a4a6);}
.sdp-select{height:32px; padding-right:24px;}

/* ---------- 左侧阶段栏：DSH 侧栏行（40px / 12px 圆角 / 悬停填充） ---------- */
.sdp-rail{
  width:236px; padding:18px 12px 20px;
  border-right:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  background:var(--dsw-alias-bg-base, #fff);
}
.sdp-rail-head{padding:0 8px; margin-bottom:8px;}
.sdp-rail-title{font-size:12px; font-weight:500; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-rail-progress{font-size:12px; color:var(--dsw-alias-label-tertiary, #8b909a); font-variant-numeric:tabular-nums;}
.sdp-bar{height:2px; margin:0 8px 10px; border-radius:1px; background:var(--dsw-alias-border-l3, rgba(0,0,0,.12));}
.sdp-bar>i{background:var(--dsw-alias-state-business-primary, #4176e6);}
.sdp-rail-group{
  padding:14px 8px 4px; font-size:11px; letter-spacing:0;
  color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-stageitem{
  grid-template-columns:20px minmax(0,1fr) auto; gap:9px;
  height:36px; padding:0 8px; margin-bottom:1px; border:0; border-radius:10px;
}
.sdp-stageitem:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
.sdp-stageitem.is-active{
  background:var(--dsw-alias-bg-module-platform, #f5f6f7); border-color:transparent; box-shadow:none;
}
.sdp-stageitem.is-active::before{display:none;}
.sdp-num{
  width:20px; height:20px; border-radius:6px; background:transparent;
  font-size:11px; font-weight:500; color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-stageitem.is-done .sdp-num{background:transparent; color:var(--dsw-alias-state-success-primary, #22c55e);}
.sdp-stagename{font-size:13.5px; line-height:20px; font-weight:400;}
.sdp-stageitem.is-active .sdp-stagename{font-weight:500;}
.sdp-stagesub{display:none;}
.sdp-stagebadge{
  padding:0; border:0; background:transparent; font-size:11px; font-weight:400;
  color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-stageitem.is-done .sdp-stagebadge{color:var(--dsw-alias-label-tertiary, #8b909a);}
/* 旧层的绿色胶囊（圆角 20px、无内边距）会压住计数文字，看着像被裁；这里统一成纯文字。 */
.sdp-stagebadge,
.sdp-stageitem.is-done .sdp-stagebadge{background:transparent; border:0; border-radius:0; padding:0;}
.sdp-rail-stat{margin-top:16px; padding-top:10px; border-top:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));}
.sdp-rail-statrow{padding:2px 8px; font-size:12px; color:var(--dsw-alias-label-secondary, #43454a);}
.sdp-rail-statrow b{font-weight:500; color:var(--dsw-alias-label-primary, #0f1115); font-variant-numeric:tabular-nums;}
.sdp-rail-note{padding:10px 8px 0; font-size:11px; line-height:16px; color:var(--dsw-alias-label-tertiary, #8b909a);}

/* ---------- 主区：DSH 的 960 内容列 ---------- */
.sdp-main{padding:28px 32px 56px;}
.sdp-main.is-wide{padding:0;}
.sdp-inner{max-width:880px;}
.sdp-inner.is-wide{max-width:none; padding:0;}
.sdp-stage-head{margin-bottom:16px;}
.sdp-eyebrow{
  font-size:12px; line-height:18px; letter-spacing:0; text-transform:none;
  font-weight:400; color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-eyebrow::after{display:none;}
.sdp-sr-only{
  position:absolute; width:1px; height:1px; padding:0; margin:-1px;
  overflow:hidden; clip:rect(0 0 0 0); white-space:nowrap; border:0;
}

/* ---------- 卡片：设置卡片材质，不再用投影 ---------- */
.sdp-card{
  margin-bottom:24px; border:.5px solid var(--dsw-alias-border-l4, rgba(0,0,0,.16));
  border-radius:var(--dsw-radius-xl, 20px); background:var(--dsw-alias-bg-layer-2, #fff);
  box-shadow:none;
}
.sdp-card-head{
  padding:16px 18px 0; border-bottom:0; background:none;
  align-items:flex-start; gap:12px;
}
.sdp-card-title{font-family:var(--sdp-sans); font-size:16px; line-height:24px; font-weight:500;}
.sdp-card-sub{font-size:12px; line-height:18px; color:var(--dsw-alias-label-tertiary, #8b909a); margin-top:2px;}
.sdp-card-actions{display:flex; align-items:center; gap:6px; flex-wrap:wrap;}
.sdp-card-body{padding:14px 18px 18px;}
.sdp-card-body.is-flush{padding:0;}

/* ---------- 统计：DSH 的 18/500 数字 + 11px 标签 ---------- */
.sdp-stats{
  gap:32px; padding:0 0 18px; margin-bottom:24px; border:0; border-bottom:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:0; background:transparent;
}
.sdp-stat{gap:2px;}
.sdp-stat b{font-family:var(--sdp-sans); font-size:18px; line-height:24px; font-weight:500;}
.sdp-stat span{font-size:11px; line-height:16px; letter-spacing:0; text-transform:none; color:var(--dsw-alias-label-tertiary, #8b909a);}

/* ---------- 分镜工作区：三条 0.5px 分隔的列，不做浮动卡片 ---------- */
.sdp-shotsw{
  grid-template-columns:244px minmax(0,1fr) 264px; gap:16px;
  justify-content:stretch; width:100%; max-width:none; margin:0;
}
.sdp-shotsw-main{padding:24px 28px 56px; min-width:0;}
.sdp-shotrail{
  position:sticky; top:0; max-height:100vh; overflow:auto;
  padding:18px 8px; border:0; border-radius:0;
  background:transparent; box-shadow:none;
}
.sdp-shotrail.is-right{border:0;}
.sdp-shotrail-head{
  padding:0 8px 10px; border-bottom:0; background:transparent; font-size:12px;
  font-weight:500; color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-shotrail-head b{font-size:12px; font-weight:500; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-shotrail-count{font-size:11px; color:var(--dsw-alias-label-tertiary, #8b909a); font-weight:400;}
.sdp-shotrail-batch{
  height:24px; padding:0 8px; border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:6px; background:transparent; color:var(--dsw-alias-label-secondary, #43454a);
  font-size:11px; font-weight:400;
}
.sdp-shotrail-batch:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
/* 分镜列表卡头：标题一行、两个批量按钮一行（窄栏也放得下）；右栏「视频生成」仍是单行标题。 */
.sdp-shotrail.is-left .sdp-shotrail-head{
  display:flex; flex-direction:column; align-items:stretch; gap:8px;
  /* 卡头两行且吸顶：给一层不透明底，列表滚动时不会从按钮底下透出来。 */
  background:var(--dsw-alias-bg-base, #fff); z-index:2;
}
.sdp-shotrail-headline{display:flex; align-items:baseline; gap:7px; min-width:0;}
.sdp-shotrail-headline .sdp-shotrail-count{margin-left:0;}
.sdp-shotrail-headline{flex-wrap:wrap;}
.sdp-space-choice{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px;margin:8px 0;font-size:12px;color:var(--sdp-ink2);}
.sdp-space-choice img{width:76px;height:46px;object-fit:contain;border-radius:6px;background:var(--sdp-surface-2);}
.sdp-space-choice label{display:flex;align-items:center;gap:8px;flex:1 1 255px;min-width:0;white-space:nowrap;}
.sdp-space-choice select{flex:1;min-width:0;padding:6px;border:1px solid var(--sdp-line2);border-radius:7px;background:var(--sdp-surface);color:var(--sdp-ink);font:inherit;}
.sdp-space-choice span{flex:1 1 200px;}
.sdp-qc-open{margin-left:auto;}
.sdp-qc{font-size:14px;line-height:1.6;color:var(--sdp-ink);overflow-wrap:anywhere;}
.sdp-qc-note{font-size:12px;color:var(--sdp-ink2);margin:5px 0 14px;}
.sdp-qc section{border-top:1px solid var(--sdp-line);padding:12px 0;}
.sdp-qc-line,.sdp-qc-foot{display:flex;align-items:center;gap:10px;justify-content:space-between;}
.sdp-qc-line button{flex-shrink:0;}
.sdp-qc ul{margin:4px 0 0;padding-left:20px;font-size:13px;color:var(--sdp-ink2);}
.sdp-qc li::marker{color:#cd892a;}
.sdp-qc-foot{position:sticky;bottom:0;flex-wrap:wrap;justify-content:flex-end;padding:12px 0;background:var(--dsw-alias-bg-layer-2,#fff);border-top:1px solid var(--sdp-line);}
.sdp-shotrail-acts{display:flex; align-items:center; gap:6px;}
.sdp-shotrail-acts .sdp-shotrail-batch{margin-left:0; flex:1 1 0; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-shotrail-row.is-opt{background:var(--dsw-alias-bg-module-platform, #f5f6f7);}
/* 「一键优化全部」的逐段进度：和视频批量的条分开，互不覆盖。 */
.sdp-optbar{margin:0 0 4px; padding:7px 8px; border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); border-radius:8px; background:var(--dsw-alias-bg-layer-1, #fff);}
.sdp-optbar.is-running{border-color:var(--dsw-alias-state-business-primary, #4176e6);}
.sdp-optbar-head{display:flex; align-items:center; gap:6px; font-size:10.5px; color:var(--dsw-alias-label-secondary, #43454a);}
.sdp-optbar-head b{flex:1; min-width:0; font-weight:500; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-optbar-x{padding:1px 6px; border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); border-radius:6px; background:transparent; color:var(--dsw-alias-label-tertiary, #8b909a); font-size:10px; cursor:pointer;}
.sdp-optbar-x:hover{color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-optbar-bar{height:4px; margin:6px 0 4px; border-radius:3px; background:var(--dsw-alias-bg-module-platform, #f5f6f7); overflow:hidden;}
.sdp-optbar-bar i{display:block; height:100%; background:var(--dsw-alias-state-business-primary, #4176e6); transition:width .3s ease;}
.sdp-optbar-note{font-size:10px; color:var(--dsw-alias-label-tertiary, #8b909a); font-variant-numeric:tabular-nums; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-shotrail-list{padding-top:6px; gap:1px;}
/* 每一行都是同一套网格：段号 | 缩略图（没有视频也占位）| 标题 + 时长/状态 | 上移下移。
   所有列宽固定，所以有没有缩略图、时长是一位还是两位，行与行都对得齐。
   重新生成 / 清除视频仍在右栏（生成的入口只留一处，列表只负责导航与排序）。 */
.sdp-shotrail-row{
  position:relative; display:grid; grid-template-columns:16px 36px minmax(0,1fr) 38px;
  grid-template-rows:auto auto; column-gap:6px; align-items:center;
  min-height:44px; padding:4px 8px; border-radius:8px; font-size:12px;
  color:var(--dsw-alias-label-secondary, #43454a);
}
.sdp-shotrail-row:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
.sdp-shotrail-row.is-active{background:var(--dsw-alias-bg-module-platform, #f5f6f7); color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-shotrail-no{
  grid-column:1; grid-row:1 / span 2; justify-self:end;
  width:16px; height:16px; border-radius:4px; background:transparent;
  display:inline-flex; align-items:center; justify-content:center;
  font-size:11px; font-variant-numeric:tabular-nums; color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-shotrail-row.is-active .sdp-shotrail-no{background:var(--dsw-alias-bg-layer-1, #fff); color:var(--dsw-alias-label-primary, #0f1115); border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));}
.sdp-shotrail-thumb{
  grid-column:2; grid-row:1 / span 2; width:36px; height:24px; border-radius:4px;
  object-fit:cover; background:var(--dsw-alias-bg-module-platform, #f5f6f7);
}
.sdp-shotrail-thumb.is-empty{background:var(--dsw-alias-bg-module-platform, #f5f6f7); opacity:.5;}
.sdp-shotrail-main{grid-column:3; grid-row:1 / span 2; min-width:0; display:flex; flex-direction:column;}
.sdp-shotrail-name{font-size:12.5px; line-height:18px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;}
.sdp-shotrail-meta{display:flex; align-items:center; gap:6px; min-width:0; line-height:16px; color:var(--dsw-alias-label-tertiary, #8b909a);}
/* 时长与状态各占固定宽度：8 秒 / 10 秒、已生成 / 失败 都从同一列开始，行行对齐。 */
.sdp-shotrail-dur{flex:0 0 26px; text-align:left; font-size:10.5px; font-variant-numeric:tabular-nums; white-space:nowrap;}
.sdp-shotrail-state{flex:0 0 42px; font-size:10.5px; white-space:nowrap;}
.sdp-shotrail-state.is-ok{color:var(--dsw-alias-state-success-primary, #22c55e);}
.sdp-shotrail-state.is-run{color:var(--dsw-alias-state-business-primary, #4176e6);}
.sdp-shotrail-state.is-fail{color:var(--dsw-alias-state-error-primary, #ec1313);}
.sdp-shotrail-dot{width:10px; font-size:8px; text-align:center;}
.sdp-shotrail-move{grid-column:4; grid-row:1 / span 2; justify-self:end; display:flex; align-items:center; gap:2px;}
.sdp-shotrail-mv{
  width:18px; height:18px; border:0; border-radius:5px; background:transparent;
  color:var(--dsw-alias-label-tertiary, #8b909a); font-size:11px; line-height:1;
}
.sdp-shotrail-mv:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06)); color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-shotrail-empty{padding:16px 8px; font-size:12px; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-shotvideo{padding:4px 4px 0; gap:10px;}
.sdp-shotvideo-title{font-size:14px; line-height:20px; font-weight:500;}
.sdp-shotvideo-status{font-size:12px; line-height:18px; color:var(--dsw-alias-label-secondary, #43454a);}
.sdp-shotvideo-status.is-fail{color:var(--dsw-alias-state-error-primary, #ec1313);}
.sdp-shotvideo-actions .sdp-btn{width:100%;}
.sdp-shotvideo-empty{
  padding:24px 14px; border:.5px dashed var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:12px; font-size:12px; line-height:18px; color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-shotvideo-video{border-radius:10px;}
.sdp-shotvideo-download,.sdp-shotvideo-clear{
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); border-radius:8px;
  background:transparent; color:var(--dsw-alias-label-secondary, #43454a);
  font-size:11px; padding:4px 8px;
}

/* ---------- 分镜段卡片 ---------- */
.sdp-shot{
  border:.5px solid var(--dsw-alias-border-l4, rgba(0,0,0,.16));
  border-radius:var(--dsw-radius-xl, 20px); background:var(--dsw-alias-bg-layer-2, #fff);
  box-shadow:none;
}
.sdp-shot-head{
  gap:12px; flex-wrap:wrap; padding:10px 14px;
  border-bottom:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  background:transparent;
}
.sdp-shot-body{padding:16px; border-top:0;}
/* 段参数（0.27）：时长 / 比例 / 分辨率直接排进段头右侧，跟「第 N 段 + 标题」同一行；
   左边是标题与状态角标，右边靠右对齐，容器窄了整组折到下一行（仍靠右）。 */
.sdp-shot-headmain{display:flex; align-items:center; gap:9px; min-width:0; flex:0 1 auto;}
.sdp-shot-headtools{display:flex; align-items:center; gap:10px; flex-wrap:wrap; justify-content:flex-end; margin-left:auto; cursor:default;}
.sdp-shot-param{display:flex; align-items:center; gap:6px; white-space:nowrap;}
.sdp-shot-param-label{font-size:11px; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-shot-head .sdp-input,
.sdp-shot-head .sdp-select{height:28px; min-height:28px; border-radius:var(--dsw-radius-sm, 8px); font-size:12px; padding:0 8px;}
.sdp-shot-head .sdp-select{padding-right:22px;}
.sdp-shot-head .sdp-input{width:52px; text-align:center; font-variant-numeric:tabular-nums;}
.sdp-shot-actions{display:flex; align-items:center; gap:2px;}
.sdp-shot-head .sdp-shot-no{font-size:12px; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-shot-title{font-size:13px; font-weight:500;}
.sdp-shot-meta{font-size:11px; gap:6px;}

/* ---------- 资产 / 场景 / 表单行 ---------- */
.sdp-asset{
  padding:14px; border:.5px solid var(--dsw-alias-border-l4, rgba(0,0,0,.16));
  border-radius:var(--dsw-radius-lg, 16px); background:var(--dsw-alias-bg-layer-1, #fff);
  margin-bottom:10px;
}
.sdp-thumb{
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); border-radius:10px;
  background:var(--dsw-alias-bg-module-platform, #f5f6f7);
}
.sdp-row{
  padding:12px; border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:12px; background:transparent;
}
.sdp-scene{
  border:.5px solid var(--dsw-alias-border-l4, rgba(0,0,0,.16));
  border-radius:var(--dsw-radius-lg, 16px); background:var(--dsw-alias-bg-layer-1, #fff);
}
.sdp-listrow{
  padding:6px 8px; border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:10px; background:transparent;
}
.sdp-listrow.is-active{background:var(--dsw-alias-bg-module-platform, #f5f6f7);}
.sdp-chip{
  height:26px; padding:0 9px; border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:8px; background:transparent; font-size:11.5px;
}
.sdp-chip:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
.sdp-chip.is-on{
  background:var(--dsw-alias-bg-module-platform, #f5f6f7);
  border-color:var(--dsw-alias-label-secondary, #43454a); color:var(--dsw-alias-label-primary, #0f1115);
}
/* 分镜段的参考图选择：等宽网格自动换行，不会横向溢出；
   资产编辑卡里的参考图仍是原样的行内小卡（最多 4 张，还带上传/移除）。 */
.sdp-refpick.is-grid{
  display:grid; grid-template-columns:repeat(auto-fill, minmax(186px, 1fr));
  gap:6px; align-items:stretch; padding:2px 0 4px;
}
.sdp-refpick.is-grid .sdp-refchip{
  display:flex; align-items:center; justify-content:flex-start; gap:5px;
  width:100%; max-width:none; min-width:0; padding:3px 5px 3px 3px; text-align:left;
}
.sdp-refpick.is-grid .sdp-refchip>.sdp-refchip-name{flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis;}
.sdp-refchip-kind{
  flex:none; padding:0 3px; border-radius:4px; line-height:16px;
  font-size:10px; color:var(--dsw-alias-label-tertiary, #8b909a);
  background:var(--dsw-alias-bg-module-platform, #f5f6f7);
}
.sdp-refchip-no{flex:none; font-size:10.5px; color:var(--dsw-alias-label-tertiary, #8b909a); font-variant-numeric:tabular-nums;}
.sdp-refchip{
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); border-radius:8px;
  background:transparent;
}
.sdp-refchip.is-on{background:var(--dsw-alias-bg-module-platform, #f5f6f7); border-color:var(--dsw-alias-label-secondary, #43454a); color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-badge{
  padding:0 6px; height:20px; border-radius:6px; border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  background:transparent; font-size:10.5px; font-weight:400; color:var(--dsw-alias-label-secondary, #43454a);
}
.sdp-badge.is-ok{background:var(--sdp-ok-soft); border-color:transparent; color:var(--dsw-alias-state-success-primary, #22c55e);}
.sdp-badge.is-warn{background:var(--sdp-warn-soft); border-color:transparent; color:var(--sdp-warn-label);}
.sdp-warnbox,.sdp-okbox{border-width:.5px; border-radius:10px; font-size:12px; line-height:18px;}
.sdp-banner{
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); border-radius:12px;
  background:var(--dsw-alias-bg-module-platform, #f5f6f7); color:var(--dsw-alias-label-secondary, #43454a);
  padding:12px 14px; font-size:12.5px;
}
.sdp-banner b{font-size:13px; font-weight:500; color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-help{border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); border-radius:12px; background:var(--dsw-alias-bg-module-platform, #f5f6f7);}
.sdp-footnote{font-size:11px; color:var(--dsw-alias-label-tertiary, #8b909a);}

/* ---------- 弹窗：DSH 设置面板材质 ---------- */
.sdp-modal{
  background:var(--dsw-alias-bg-mask-1, rgba(0,0,0,.32));
  backdrop-filter:var(--dsw-mask-blur, blur(10px));
}
.sdp-modal-card{
  width:min(680px,100%); max-height:min(82vh,780px);
  background:var(--dsw-alias-bg-layer-2, #fff);
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:var(--dsw-radius-xl, 20px);
  box-shadow:var(--dsw-elevation-prominent, 0 24px 64px rgba(0,0,0,.24));
}
.sdp-modal-head{padding:16px 20px; border-bottom:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));}
.sdp-modal-title{font-family:var(--sdp-sans); font-size:16px; line-height:24px; font-weight:500;}
.sdp-modal-body{padding:16px 20px 20px;}
.sdp-modal-label{font-size:12px; color:var(--dsw-alias-label-tertiary, #8b909a); margin-bottom:4px;}
.sdp-modal-section{border-top:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); padding:16px 0;}
.sdp-toast{
  background:var(--dsw-alias-label-primary, #0f1115); color:var(--dsw-alias-bg-base, #fff);
  font-size:13px; padding:9px 15px; border-radius:12px;
  box-shadow:0 10px 30px rgba(0,0,0,.18);
}

/* ---------- 资产筛选 / 行选中：DSH 的分段控件与行填充 ---------- */
.sdp-filters{gap:2px; padding:3px; width:fit-content; border-radius:10px; background:var(--dsw-alias-bg-module-platform, #f5f6f7);}
.sdp-filter{
  height:26px; padding:0 9px; border:0; border-radius:8px; background:transparent;
  color:var(--dsw-alias-label-secondary, #43454a); font-size:12px;
}
.sdp-filter:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
.sdp-filter.is-on{
  background:var(--dsw-alias-bg-layer-1, #fff); border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  color:var(--dsw-alias-label-primary, #0f1115); font-weight:500; box-shadow:0 1px 2px #0000000d;
}
.sdp-listrow.is-active{border-color:var(--dsw-alias-border-l3, rgba(0,0,0,.12)); box-shadow:none;}
.sdp-listrow .sdp-input{height:30px; border-color:transparent; background:transparent;}
.sdp-listrow .sdp-input:focus{border-color:var(--dsw-alias-state-business-primary, #4176e6); background:var(--dsw-alias-bg-layer-1, #fff);}
.sdp-scene-head .sdp-input{height:32px;}
@media(max-width:850px){.sdp-scene-head{grid-template-columns:auto minmax(0,1fr)}.sdp-scene-head>div:last-child{grid-column:1/-1;flex-wrap:wrap}}
.sdp-newrow .sdp-input{height:32px;}

/* ---------- 进度 / 表格 / 勾选：DSH 的单色强调 ---------- */
.sdp-bar>i{background:var(--dsw-alias-label-primary, #0f1115);}
.sdp-progress{height:4px; border-radius:2px;}
.sdp-progress>i{background:var(--dsw-alias-label-primary, #0f1115);}
.sdp-toggle input{accent-color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-timeline{font-size:12px; line-height:18px;}
.sdp-timeline th{
  padding:8px 6px; border-bottom:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  font-size:11px; font-weight:500; letter-spacing:0; text-transform:none;
  color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-timeline td{padding:8px 6px; border-bottom:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));}

/* ---------- 空态 / 错误 / 焦点 ---------- */
.sdp-empty-page-card{
  width:min(460px,100%); padding:32px 28px; text-align:center;
  background:var(--dsw-alias-bg-layer-2, #fff); border:.5px solid var(--dsw-alias-border-l4, rgba(0,0,0,.16));
  border-radius:var(--dsw-radius-xl, 20px); box-shadow:none;
}
.sdp-empty-page-card h2{font-family:var(--sdp-sans); font-size:20px; line-height:28px; font-weight:500; margin:0 0 8px;}
.sdp-empty-page-card p{color:var(--dsw-alias-label-secondary, #43454a); font-size:13px; line-height:20px; margin:0 0 20px;}
.sdp-errorbox{
  background:var(--dsw-alias-bg-layer-2, #fff); border:.5px solid var(--dsw-alias-border-l4, rgba(0,0,0,.16));
  color:var(--dsw-alias-label-primary, #0f1115); border-radius:var(--dsw-radius-xl, 20px);
  padding:20px; font-size:13px; line-height:20px;
}
.sdp-btn:focus-visible,.sdp-iconbtn:focus-visible,.sdp-tab:focus-visible,.sdp-stageitem:focus-visible,
.sdp-chip:focus-visible,.sdp-filter:focus-visible,.sdp-shotrail-row:focus-visible,.sdp-shotrail-batch:focus-visible{
  outline:2px solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary, #4176e6));
  outline-offset:2px;
}


/* ---------- 资产卡操作区（0.22.1）----------
   时间戳和操作同一行：左边「🖼 13:16:29」，右边图标按钮（编辑 / 生成 / 补提示词 / 替换）。
   删除收进卡片右上角，平时 opacity:0 + pointer-events:none，悬停或键盘 Tab 聚焦才出现；
   触屏没有 hover，就常显删除、并把右上角来源标签让开 27px。 */
.sdp-acard{position:relative;}
.sdp-acard-del{
  position:absolute; right:6px; top:6px; z-index:4;
  opacity:0; pointer-events:none; transition:opacity .12s ease;
}
.sdp-acard:hover .sdp-acard-del{opacity:1; pointer-events:auto;}
/* 键盘 Tab 进卡片也给出删除（鼠标点选控件不算，保持「只悬停才出现」）。 */
.sdp-acard:has(:focus-visible) .sdp-acard-del{opacity:1; pointer-events:auto;}
.sdp-acard-del .sdp-iconbtn{
  width:24px; height:24px; border-radius:50%;
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  background:color-mix(in srgb, var(--dsw-alias-bg-layer-2, #fff) 88%, transparent);
  color:var(--dsw-alias-label-secondary, #43454a);
  backdrop-filter:blur(4px);
}
.sdp-acard:hover .sdp-thumb-source{opacity:0;}
.sdp-thumb-source{transition:opacity .12s ease;}
.sdp-acard-meta{display:flex; align-items:center; gap:8px; min-height:24px; margin-top:auto; padding-top:2px;}
.sdp-acard-meta .sdp-media-meta{min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-variant-numeric:tabular-nums;}
.sdp-acard-tools{display:flex; align-items:center; gap:1px; margin-left:auto; flex:none;}
.sdp-acard-tools .sdp-iconbtn{
  width:24px; height:24px; border-radius:6px;
  color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-acard-tools .sdp-iconbtn:hover{
  color:var(--dsw-alias-label-primary, #0f1115);
  background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));
}
.sdp-acard-tools .sdp-iconbtn.is-on{
  color:var(--dsw-alias-label-primary, #0f1115);
  background:var(--dsw-alias-bg-module-platform, #f5f6f7);
}
.sdp-acard-tools .sdp-iconbtn:disabled{opacity:.4; cursor:default; background:transparent;}
.sdp-ico{display:block; flex:none;}

/* ---------- 场景 / 道具 / 角色的变体弹窗（0.24.0，角色 0.25）---------- */
.sdp-variantbar{display:flex; align-items:center; gap:8px; margin:8px 0 10px; flex-wrap:wrap;}
.sdp-variantbar-actions{margin-left:auto; display:flex; gap:6px; flex-wrap:wrap;}
.sdp-staticfield{
  min-height:32px; padding:0 10px; display:flex; align-items:center;
  border:.5px solid var(--dsw-alias-border-l4, rgba(0,0,0,.16));
  border-radius:var(--dsw-radius-md, 12px);
  background:var(--dsw-alias-bg-module-platform, #f5f6f7);
  color:var(--dsw-alias-label-tertiary, #8b909a); font-size:13px;
}
@media (hover:none){
  .sdp-acard-del{opacity:1; pointer-events:auto;}
  .sdp-acard-thumb .sdp-thumb-source{right:34px;}
}

/* ---------- 分镜段参考图：带变体的主卡点开选主体 / 变体（0.26.0）----------
   参考图网格里一张主卡只占一格：主卡有变体时，点开浮层选「主体本身」或其中一张变体，
   chip 上显示「主体 · 变体」的名字；同一个主体换图不挪位置，<Picture N> 不会跳号。 */
.sdp-refchip{position:relative;}
.sdp-refchip-caret{flex:none; margin-left:auto; padding-left:2px; font-size:9px; line-height:16px; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-refchip.is-on .sdp-refchip-caret{color:var(--dsw-alias-label-secondary, #43454a);}
.sdp-refpop{
  position:fixed; z-index:70; display:flex; flex-direction:column; gap:8px;
  padding:10px;
  background:var(--dsw-alias-bg-layer-2, #fff);
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:var(--dsw-radius-lg, 16px);
  box-shadow:var(--dsw-elevation-prominent, 0 24px 64px rgba(0,0,0,.24));
}
.sdp-refpop-head{padding:0 2px;}
.sdp-refpop-title{
  font-size:13px; line-height:18px; font-weight:500; color:var(--dsw-alias-label-primary, #0f1115);
  overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
}
.sdp-refpop-sub{font-size:11px; line-height:16px; color:var(--dsw-alias-label-tertiary, #8b909a); margin-top:2px;}
.sdp-refpop-list{display:flex; flex-direction:column; gap:2px; min-height:0; overflow:auto; padding:2px;}
.sdp-refrow{
  display:flex; align-items:center; gap:8px; width:100%; padding:6px; border:0; border-radius:10px;
  background:transparent; text-align:left; cursor:pointer;
}
.sdp-refrow:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
.sdp-refrow.is-on{background:var(--dsw-alias-bg-module-platform, #f5f6f7);}
.sdp-refrow-thumb{
  flex:none; width:32px; height:32px; border-radius:8px; overflow:hidden;
  display:grid; place-items:center; background:var(--dsw-alias-bg-module-platform, #f5f6f7);
  color:var(--dsw-alias-label-tertiary, #8b909a); font-size:12px;
}
.sdp-refrow-thumb img{width:100%; height:100%; object-fit:cover; display:block;}
.sdp-refrow-main{flex:1; min-width:0; display:flex; flex-direction:column; gap:1px;}
.sdp-refrow-name{
  font-size:12px; line-height:17px; color:var(--dsw-alias-label-primary, #0f1115);
  overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
}
.sdp-refrow-meta{font-size:10.5px; line-height:15px; color:var(--dsw-alias-label-tertiary, #8b909a); font-variant-numeric:tabular-nums;}
.sdp-refrow-check{flex:none; width:16px; text-align:center; font-size:12px; color:var(--dsw-alias-state-business-primary, #4176e6);}
.sdp-refpop-empty{padding:8px 6px 4px; font-size:11.5px; line-height:17px; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-refpop-empty b{display:block; font-size:12px; font-weight:500; color:var(--dsw-alias-label-secondary, #43454a); margin-bottom:2px;}
.sdp-refpop-foot{display:flex; align-items:center; gap:6px; padding-top:6px; border-top:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));}
.sdp-refpop-foot .sdp-btn:first-child{margin-right:auto;}

/* ---------- 分镜段「AI 优化稿」（0.31）：外观和译文同一套，只把「应用」做成实心按钮，一眼分开「看」和「写回」。 */
.sdp-translate-apply{
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  background:var(--dsw-alias-label-primary, #0f1115); color:var(--dsw-alias-bg-base, #fff);
  font:inherit; font-size:10px; line-height:1; padding:4px 8px; border-radius:6px; cursor:pointer;
}
.sdp-translate-apply:hover{opacity:.86;}
.sdp-translate.is-opt{border-color:color-mix(in srgb, var(--dsw-alias-label-primary, #0f1115) 26%, var(--dsw-alias-border-l3, rgba(0,0,0,.12)));}

/* ---------- 提示词设置（0.31）：左边分组、右边编辑器 ---------- */
/* 固定高度：切分组、输入、内置默认出现 / 收起都不让窗口跳；高度由变量给，编辑器 flex 吃掉剩下的。 */
.sdp-pset{
  display:grid; grid-template-columns:168px minmax(0,1fr); gap:16px; align-items:stretch;
  height:clamp(340px, 60vh, 560px);
  max-height:calc(82vh - 100px);
}
.sdp-pset-nav{
  align-self:start; display:flex; flex-direction:column; gap:2px; padding:3px;
  border-radius:10px; background:var(--dsw-alias-bg-module-platform, #f5f6f7);
}
.sdp-pset-tab{
  display:flex; align-items:center; gap:6px; height:30px; padding:0 10px;
  border:0; border-radius:8px; background:transparent; text-align:left; cursor:pointer;
  color:var(--dsw-alias-label-secondary, #43454a); font:inherit; font-size:12.5px; line-height:18px;
}
.sdp-pset-tab:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06)); color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-pset-tab.is-on{
  background:var(--dsw-alias-bg-layer-1, #fff); border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  color:var(--dsw-alias-label-primary, #0f1115); font-weight:500; box-shadow:0 1px 2px #0000000d;
}
.sdp-pset-dot{flex:none; width:5px; height:5px; margin-left:auto; border-radius:50%; background:var(--dsw-alias-state-business-primary, #4176e6);}
.sdp-pset-body{display:flex; flex-direction:column; gap:10px; min-width:0; min-height:0;}
.sdp-pset-head{display:flex; align-items:flex-start; gap:10px;}
.sdp-pset-title{font-size:14px; line-height:22px; font-weight:500; color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-pset-sub{font-size:11.5px; line-height:17px; color:var(--dsw-alias-label-tertiary, #8b909a); margin-top:2px;}
.sdp-pset-where{
  flex:none; margin-left:auto; padding:2px 8px; border-radius:99px;
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  background:var(--dsw-alias-bg-module-platform, #f5f6f7);
  color:var(--dsw-alias-label-tertiary, #8b909a); font-size:11px; line-height:16px; white-space:nowrap;
}
.sdp-pset-kinds{display:flex; flex-wrap:wrap; align-items:center; gap:4px;}
.sdp-pset-kind{
  height:26px; padding:0 9px; border:.5px solid transparent; border-radius:8px; cursor:pointer;
  background:var(--dsw-alias-bg-module-platform, #f5f6f7);
  color:var(--dsw-alias-label-secondary, #43454a); font:inherit; font-size:12px; line-height:18px;
}
.sdp-pset-kind:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
.sdp-pset-kind.is-on{
  background:var(--dsw-alias-bg-layer-1, #fff); border-color:var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  color:var(--dsw-alias-label-primary, #0f1115); font-weight:500;
}
.sdp-pset-kindsep{width:1px; height:16px; margin:0 4px; background:var(--dsw-alias-border-l3, rgba(0,0,0,.12));}
.sdp-pset-vars{display:flex; flex-wrap:wrap; align-items:center; gap:4px; font-size:11px; line-height:16px; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-pset-var{
  height:22px; padding:0 7px; border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:6px; background:transparent; cursor:pointer;
  color:var(--dsw-alias-label-secondary, #43454a);
  font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:10.5px; line-height:20px;
}
.sdp-pset-var:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
.sdp-pset .sdp-textarea{flex:1 1 auto; min-height:80px; resize:none; font-size:12.5px; line-height:1.7;}
.sdp-pset-foot{display:flex; align-items:center; gap:6px; flex-wrap:wrap;}
.sdp-pset-count{margin-left:auto; font-size:11px; color:var(--dsw-alias-label-tertiary, #8b909a); font-variant-numeric:tabular-nums;}
.sdp-pset-note{font-size:11px; line-height:16px; color:var(--dsw-alias-label-tertiary, #8b909a);}
/* 除编辑框外都别被压扁：高度不够时优先牺牲编辑框，而不是把变量行 / 收尾按钮挤没。 */
.sdp-pset-head,.sdp-pset-kinds,.sdp-pset-vars,.sdp-pset-foot,.sdp-pset-note{flex:none;}
.sdp-pset-default{
  flex:none; border:.5px dashed var(--dsw-alias-border-l3, rgba(0,0,0,.12)); border-radius:10px;
  padding:8px 10px; background:var(--dsw-alias-bg-module-platform, #f5f6f7);
}
.sdp-pset-default-label{font-size:11px; line-height:16px; color:var(--dsw-alias-label-tertiary, #8b909a); margin-bottom:4px;}
.sdp-pset-default-body{
  white-space:pre-wrap; font-size:11.5px; line-height:1.65;
  color:var(--dsw-alias-label-secondary, #43454a);
  max-height:min(128px, 18vh); overflow:auto;
}
.sdp-pset-status{font-size:11px; color:var(--dsw-alias-label-tertiary, #8b909a);}
/* 画风预设（0.33）：一条一张小卡（名字 + 描述），列表自己滚。 */
.sdp-style-editor{display:flex; flex-direction:column; gap:8px; min-width:0; overflow:auto; max-height:min(54vh, 520px); padding-right:2px;}
.sdp-style-row{
  display:flex; flex-direction:column; gap:6px; padding:10px;
  border:.5px solid var(--dsw-alias-border-l2, rgba(0,0,0,.08)); border-radius:10px;
  background:var(--dsw-alias-bg-layer-2, #fff);
}
.sdp-style-rowhead{display:flex; align-items:center; gap:8px;}
.sdp-style-rowhead .sdp-input{flex:1 1 auto; min-width:0;}
.sdp-style-row .sdp-textarea{min-height:52px;}
.sdp-style-editor .sdp-hint{padding:10px 0;}
/* 导入小说：文件按钮 / 自动建集 / 画风 / 比例同一行（0.33.1）。 */
.sdp-novel-row{display:flex; gap:8px; align-items:center; flex-wrap:wrap;}
.sdp-novel-row .sdp-checkline{margin-top:0;}
.sdp-novel-spec-gap{flex:1 1 auto; min-width:0;}
.sdp-novel-spec-item{display:inline-flex; align-items:center; gap:6px; font-size:12px; min-width:0;}
.sdp-novel-spec-label{color:var(--dsw-alias-label-secondary, #43454a); white-space:nowrap;}
.sdp-novel-spec-item .sdp-select{height:28px; padding:0 8px; font-size:12px;}
.sdp-brief-style{display:flex; flex-direction:column; gap:6px;}
/* 生成窗口（0.45 / 0.46）：上面内容区吃掉剩余高度，下面提示 / 主按钮固定；0.46.2 起素材页可预览剧本正文。 */
.sdp-spgen{
  display:flex; flex-direction:column; gap:10px;
  height:clamp(360px, 62vh, 600px); max-height:calc(82vh - 120px);
  /* 极矮的窗口里宁可整窗滚动，也不让主按钮被挤出卡片。 */
  overflow:auto;
}
.sdp-spgen-editor{display:flex; flex-direction:column; gap:8px; flex:1 1 auto; min-height:0;}
.sdp-spgen-editorlabel{flex:none; font-size:12.5px; line-height:18px; font-weight:500; color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-spgen-editor .sdp-textarea{flex:1 1 0; min-height:120px; resize:none; font-size:12.5px; line-height:1.7;}
.sdp-spgen-foot{flex:none; display:flex; flex-wrap:wrap; align-items:center; gap:8px; margin-top:auto; padding-top:2px;}
.sdp-spgen-model{
  flex:1 1 auto; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
  font-size:11px; line-height:16px; color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-spgen-tabs{flex:none; display:flex; gap:2px; padding:3px; border-radius:10px; width:fit-content; background:var(--dsw-alias-bg-module-platform, #f5f6f7);}
.sdp-spgen-tab{
  height:28px; padding:0 12px; border:0; border-radius:8px; background:transparent; cursor:pointer;
  color:var(--dsw-alias-label-secondary, #43454a); font:inherit; font-size:12.5px; line-height:18px;
}
.sdp-spgen-tab:hover{background:var(--dsw-alias-interactive-bg-hover, rgba(38,49,72,.06));}
.sdp-spgen-tab.is-on{
  background:var(--dsw-alias-bg-layer-1, #fff); border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  color:var(--dsw-alias-label-primary, #0f1115); font-weight:500; box-shadow:0 1px 2px #0000000d;
}
.sdp-spgen-pane{display:flex; flex-direction:column; gap:8px; flex:1 1 auto; min-height:0;}
.sdp-spgen-pane .sdp-spgen-preview{min-height:110px;}
.sdp-spgen-pane .sdp-textarea{min-height:120px;}
.sdp-spgen-source{
  flex:none; display:flex; flex-direction:column; gap:6px; padding:12px 14px;
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); border-radius:12px;
  background:var(--dsw-alias-bg-module-platform, #f5f6f7);
}
.sdp-spgen-source-row{display:flex; align-items:baseline; gap:8px; font-size:12.5px; line-height:20px;}
.sdp-spgen-source-label{font-size:11px; color:var(--dsw-alias-label-tertiary, #8b909a);}
.sdp-spgen-source-value{font-weight:500; color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-spgen-source-meta{font-size:11.5px; line-height:17px; color:var(--dsw-alias-label-secondary, #43454a); font-variant-numeric:tabular-nums;}
/* 资产窗口「这次会做什么」（0.47）：新建 / 补提示词 / 场景机位各一行，跟在来源说明下面。 */
.sdp-assetgen-plan{display:flex; flex-direction:column; gap:4px; margin-top:2px;}
.sdp-assetgen-row{display:flex; gap:6px; align-items:flex-start; font-size:11.5px; line-height:17px; color:var(--dsw-alias-label-secondary, #43454a);}
.sdp-assetgen-dot{flex:none; width:14px; text-align:center; color:var(--dsw-alias-label-tertiary, #8b909a);}
/* 素材页的剧本正文预览（0.46.2）：头栏固定，正文自己滚，只读。 */
.sdp-spgen-preview{
  flex:1 1 0; min-height:0; display:flex; flex-direction:column; overflow:hidden;
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); border-radius:12px;
  background:var(--dsw-alias-bg-layer-1, #fff);
}
.sdp-spgen-preview-head{
  flex:none; display:flex; align-items:center; gap:8px; padding:7px 14px;
  border-bottom:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.1));
  background:var(--dsw-alias-bg-module-platform, #f5f6f7);
  font-size:11px; line-height:16px; letter-spacing:.02em;
  color:var(--dsw-alias-label-tertiary, #8b909a);
}
.sdp-spgen-preview-body{flex:1 1 0; min-height:0; overflow:auto; padding:12px 16px 6px;}
.sdp-spgen-preview .sdp-md{max-width:none; padding:0; font-size:13.5px; line-height:1.85;}
.sdp-spgen-preview .sdp-md h2{font-size:18px; line-height:26px; margin:2px 0 10px;}
.sdp-spgen-preview .sdp-md h3{font-size:14.5px; line-height:22px; margin:16px 0 6px; padding-top:8px;}
.sdp-spgen-preview .sdp-md h4{font-size:13px; line-height:20px; margin:12px 0 4px;}
/* 矮屏（横屏手机 / 分屏窗口）：固定框里先保编辑框能写，内置默认让位。 */
@media (max-height: 620px){
  .sdp-pset .sdp-textarea{min-height:64px;}
  .sdp-spgen-editor .sdp-textarea{min-height:72px;}
  .sdp-spgen-preview{min-height:72px;}
  .sdp-pset-default-body{max-height:min(96px, 16vh);}
}
@media (max-width: 760px){
  /* 窄屏不锁高度：一列排下来固定高度会把编辑框挤没，改成给正文一个下限。 */
  .sdp-pset{grid-template-columns:minmax(0,1fr); height:auto; max-height:none;}
  .sdp-pset-nav{flex-direction:row; flex-wrap:wrap;}
  .sdp-pset-tab{height:28px; padding:0 9px;}
  .sdp-pset-body{min-height:min(52vh, 420px);}
  .sdp-pset .sdp-textarea{min-height:150px;}
  .sdp-spgen{height:auto; max-height:none;}
  .sdp-spgen-editor .sdp-textarea{min-height:150px;}
  /* 窄屏不锁窗高，预览给一个固定高度，别被 min-height 压成一条。 */
  .sdp-spgen-preview{flex:none; height:min(38vh, 320px);}
}

/* ---------- 窄屏 ---------- */
@media (max-width: 1180px){
  .sdp-shotsw{grid-template-columns:minmax(0,1fr); }
  .sdp-shotrail,.sdp-shotrail.is-right{position:static; max-height:none; border:0; padding:14px 16px;}
  .sdp-shotsw-main{padding:20px 20px 40px;}
  /* 上下排时列表铺满会拉得太散：限宽到 560，行还是原来那一套网格。 */
  .sdp-shotrail.is-left{max-width:560px;}
}
@media (max-width: 900px){
  .sdp-top{height:auto; padding:8px 12px; flex-wrap:wrap;}
  .sdp-tab.is-add{display:none;}
  .sdp-body{flex-direction:column;}
  .sdp-rail{width:auto; border-right:0; border-bottom:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); padding:10px 12px; overflow:visible;}
  .sdp-rail-list{display:flex; flex-wrap:wrap; gap:4px;}
  .sdp-rail-group{display:none;}
  .sdp-stageitem{width:auto;}
  .sdp-rail-stat,.sdp-rail-note{display:none;}
  .sdp-main{padding:20px 16px 48px;}
  .sdp-inner{max-width:none;}
  .sdp-actions{width:100%; margin-left:0; flex-wrap:wrap;}
  .sdp-stats{gap:22px;}
  /* 窄屏：卡片最小 200（一行 4 个图标按钮 + 时间戳要 176），图标再收到 22px、去掉间距。 */
  .sdp-asset-grid{grid-template-columns:repeat(auto-fill,minmax(200px,1fr));}
  .sdp-acard-tools{gap:0;}
  .sdp-acard-tools .sdp-iconbtn{width:22px; height:22px;}
}
@media (max-width: 620px){
  /* 窄屏：参数组占满一整行，标签留在控件左边，仍靠右对齐。 */
  .sdp-shot-headtools{width:100%; gap:8px;}
  .sdp-shot-headtools .sdp-shot-actions{margin-left:auto;}
}

/* ---------- 导入后自动完善（0.32） ---------- */
.sdp-autofill{
  margin-top:14px; padding:12px 14px;
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:12px; background:var(--dsw-alias-bg-module-platform, #f5f6f7);
}
.sdp-autofill-toggle{font-size:12.5px;}
.sdp-autofill-toggle b{font-weight:500; color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-autofill-head{
  display:flex; align-items:center; justify-content:space-between; gap:10px;
  margin:12px 0 8px; font-size:12px; color:var(--dsw-alias-label-secondary, #43454a);
}
.sdp-autofill-head-actions{display:flex; gap:8px;}
.sdp-autofill-mini{
  border:0; background:transparent; padding:0; cursor:pointer;
  font-size:12px; color:var(--dsw-alias-state-business-primary, #4176e6);
}
.sdp-autofill-mini:hover{text-decoration:underline;}
.sdp-autofill-grid{display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px 12px;}
.sdp-autofill-grid .sdp-checkline{font-size:12.5px; margin:0;}
.sdp-autofill-scope{display:flex; align-items:center; gap:10px; margin:12px 0 8px; font-size:12px;}
.sdp-autofill .sdp-hint{margin-top:6px;}
.sdp-autofill-banner{color:var(--dsw-alias-label-secondary, #43454a);}
@media (max-width: 520px){
  .sdp-autofill-grid{grid-template-columns:repeat(2,minmax(0,1fr));}
}

/* ---------- 剧本（0.39）：整本 Markdown 的编辑 / 预览 ---------- */
.sdp-spmode{
  display:inline-flex; align-items:center; padding:2px;
  border:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12));
  border-radius:8px; background:var(--dsw-alias-bg-module-platform, #f5f6f7);
}
.sdp-spmode-btn{
  border:0; background:transparent; padding:3px 10px; border-radius:6px;
  font:inherit; font-size:12px; line-height:18px; cursor:pointer;
  color:var(--dsw-alias-label-secondary, #43454a);
}
.sdp-spmode-btn.is-on{
  background:var(--dsw-alias-bg-base, #fff); color:var(--dsw-alias-label-primary, #0f1115);
  font-weight:500; box-shadow:0 1px 2px rgba(0,0,0,.06);
}
.sdp-sp-scope{width:104px;}
.sdp-md-src{
  min-height:560px; tab-size:2;
  font-family:var(--dsw-alias-font-family-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size:12.5px; line-height:1.8;
}
.sdp-speditor .sdp-hint{margin-top:6px;}
.sdp-md{max-width:820px; padding:2px 2px 10px; font-size:14px; line-height:1.9; color:var(--dsw-alias-label-primary, #0f1115);}
.sdp-md h2{font-family:var(--sdp-sans); font-size:22px; line-height:30px; margin:6px 0 12px;}
.sdp-md h3{
  font-family:var(--sdp-sans); font-size:17px; line-height:25px;
  margin:24px 0 8px; padding-top:10px; border-top:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.1));
}
.sdp-md h4{font-size:14.5px; line-height:22px; font-weight:600; margin:16px 0 6px;}
.sdp-md h5{font-size:13px; line-height:20px; font-weight:500; margin:12px 0 4px; color:var(--dsw-alias-label-secondary, #43454a);}
.sdp-md p{margin:0 0 10px;}
.sdp-md blockquote{
  margin:0 0 10px; padding:2px 0 2px 12px;
  border-left:2px solid var(--dsw-alias-border-l3, rgba(0,0,0,.16));
  color:var(--dsw-alias-label-secondary, #43454a);
}
.sdp-md ul{margin:0 0 10px; padding-left:20px;}
.sdp-md li{margin:2px 0;}
.sdp-md hr{border:0; border-top:.5px solid var(--dsw-alias-border-l3, rgba(0,0,0,.12)); margin:18px 0;}
@media (max-width: 520px){
  .sdp-sp-scope{width:92px;}
  .sdp-md-src{min-height:420px;}
}
`;

    // ============================================================
    // 宿主 RPC 与本地状态
    // ============================================================
    const S = {
      ready: false, loading: true, loadingProject: false, error: '',
      projects: [], project: null, rev: 0, episodeId: '',
      dirty: false, saving: false, conflict: null,
      stage: 'brief', modal: null, help: false,
      assetFilter: 'all', assetSearch: '', assetOpen: '', variantFor: '',
      // 分镜段参考图的变体选择浮层：{ shotId, parentId, rect }，rect 是 chip 的视口坐标。
      refPick: { shotId: '', parentId: '', rect: null },
      pickProjectId: '', pickProject: null, pickBusy: '',
      busy: {}, toast: null, root: '', settings: null,
      // 提示词设置（0.31）：{ prompts, defaults, placeholders, keys }，打开弹窗时拉一次；
      // 选中的分组 / 资产类型也放这里（和 assetFilter 一样，关掉弹窗再打开还停在原地）。
      prompts: null, promptsLoading: false, promptsError: '',
      promptTab: 'brief', promptAssetKey: 'assetCharacter',
      // 画风预设（0.33）：{ presets, defaults }，导入小说 / 立项下拉共用。
      styles: null,
      novelText: '', novelTitle: '', novelCreate: true, lightbox: null,
      jobs: [], renderInfo: null, h3Info: null, hostVersion: '', textRoute: '',
      batch: { running: false, done: 0, total: 0, skipped: 0, failed: 0, current: '', stop: false },
    };
    const subs = new Set();
    function emit() { subs.forEach((fn) => { try { fn(); } catch { /* 单个订阅者崩不影响其他 */ } }); }
    function useStore() {
      const [, force] = React.useReducer((x) => x + 1, 0);
      useEffect(() => {
        subs.add(force);
        return () => { subs.delete(force); };
      }, []);
    }
    let toastTimer = 0;
    function toast(msg) {
      S.toast = String(msg || '');
      emit();
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { S.toast = null; emit(); }, 3200);
    }
    async function api(method, args) {
      let res;
      try {
        res = await fetch(API_BASE + '/rpc', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ method, args: args || {} }),
        });
      } catch (e) {
        throw new Error(T('rpcFailed') + '：' + ((e && e.message) || e));
      }
      let body = null;
      const raw = await res.text();
      try { body = JSON.parse(raw); } catch { /* 非 JSON */ }
      if (!body) throw new Error(T('offlineHint'));
      // A failed job is a successful details response. Its error explains the
      // failure, and its traces still contain the model drafts.
      const taskDetails=method==='shotTaskDetails' && Array.isArray(body.traces);
      if (!res.ok || (body.error && !taskDetails)) {
        const msg = String(body.error || ('HTTP ' + res.status));
        throw new Error(/未知操作/.test(msg) ? (msg + '（宿主仍是旧代码：重启 Harness 后 v0.4 功能生效）') : msg);
      }
      return body;
    }
    function uid(prefix) { return prefix + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4); }
    function str(v) { return typeof v === 'string' ? v : (v == null ? '' : String(v)); }
    function arr(v) { return Array.isArray(v) ? v : []; }
    function num(v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; }
    function uniq(list) { return [...new Set(arr(list).map(str).filter(Boolean))]; }
    function shotAspect(project, shot) {
      return (shot && SHOT_RATIOS.indexOf(str(shot.aspect)) >= 0) ? str(shot.aspect)
        : (project && project.brief && project.brief.aspect) || '9:16';
    }
    function shotResolution(shot) {
      const n = num(shot && shot.resolution, SHOT_RESOLUTION_DEFAULT);
      return SHOT_RESOLUTIONS.indexOf(n) >= 0 ? n : SHOT_RESOLUTION_DEFAULT;
    }
    function shotRefIds(shot) {
      const ids = uniq(shot && shot.refIds);
      return ids.length ? ids.slice(0, MAX_SHOT_REFS)
        : uniq(arr(shot && shot.storyboardIds).concat(arr(shot && shot.assetIds))).slice(0, MAX_SHOT_REFS);
    }
    function shotVoiceIds(shot) {
      const ids = uniq(shot && shot.voiceIds);
      return (ids.length ? ids : uniq(shot && shot.voiceId ? [shot.voiceId] : [])).slice(0, MAX_SHOT_VOICES);
    }
    /** 分镜提示词：videoPrompt 是唯一来源，原文原样发给视频模型。 */
    function shotPromptText(shot) {
      return str(shot && shot.videoPrompt).trim();
    }

    /**
     * 「一键优化全部」要逐段跑的队列：只收有正文的段（空段直接跳过，不算失败），
     * 顺序就是列表顺序；和单段「AI 优化」同一条宿主 RPC（optimizePrompt）。
     */
    function shotOptimizeQueue(ep) {
      return arr(ep && ep.shots)
        .map((s) => ({ id: s.id, text: shotPromptText(s) }))
        .filter((x) => !!x.text);
    }

    /**
     * 「一键优化全部」的循环：submit(shotId) 负责调宿主并写回，这里只管顺序、跳过与停止。
     * 段与段之间才检查停止（模型调用不能中断）；某段失败就记一次、继续下一段。
     * 返回 { total, all, done, failed, skipped, stopped, error }，进度通过 onProgress 推。
     */
    async function runOptimizeAll(ep, submit, opts) {
      const hooks = opts || {};
      const queue = shotOptimizeQueue(ep);
      const all = arr(ep && ep.shots).length;
      const stats = {
        total: queue.length, all, done: 0, failed: 0, skipped: all - queue.length, stopped: false, error: '',
      };
      if (!queue.length) return stats;
      for (let i = 0; i < queue.length; i += 1) {
        if (hooks.stopped && hooks.stopped()) { stats.stopped = true; break; }
        const item = queue[i];
        if (hooks.onProgress) hooks.onProgress({ ...stats, index: i + 1, currentId: item.id });
        try {
          await submit(item.id);
          stats.done += 1;
        } catch (e) {
          stats.failed += 1;
          stats.error = String((e && e.message) || e);
        }
        if (hooks.onProgress) hooks.onProgress({ ...stats, index: i + 1, currentId: '' });
      }
      return stats;
    }

    function shotSpeech(shot) {
      const direct = speechText(shot && shot.dialogue);
      if (direct) return direct;
      const prompt = shotPromptText(shot);
      return /<d>[\s\S]*?<\/d>/i.test(prompt) ? speechText(prompt) : '';
    }
    /** 保存参考图时同时维护旧字段，保证旧工具/交付稿仍能读。 */
    // 辅助图只是同一空间的另一视角，不创建新的 Subject。只替换插件生成的整行。
    // BEGIN environmentRules (generated by scripts/sync-fidelity.mjs)
    function environmentRules() {
      const layouts={
        generic:'spatial relationships, landmark scale, light direction and movement paths',
        interior:'room geometry, openings, furniture positions, light direction and movement paths',
        exterior:'terrain, landmarks, horizon, depth, light direction and movement paths',
        sky:'relative scale of landmarks, cloud layers, depth, light direction and movement paths',
      };
      const legacy='room geometry, door and window positions, furniture placement, light direction and movement paths';
      const line=(n,features)=>'Use <Picture '+n+'> as the scene layout reference only. Preserve the same '+features+'. Keep the scripted camera angle, not the reference viewpoint.';
      function classify(info) {
        if(/云海|云层|天幕|天际|云端|cloud sea|sea of clouds|cloudscape/i.test(info)) return 'sky';
        if(/户外|室外|外景|山崖|悬崖|街道|村落|森林|荒野|开放空间|outdoor|exterior|cliff|forest|street/i.test(info)) return 'exterior';
        if(/室内|内景|卧室|客厅|厨房|房间|办公室|走廊|家具|indoor|interior|bedroom|kitchen|living room/i.test(info)) return 'interior';
        return 'generic';
      }
      function layoutPrompt(text,picture,info='',keepExisting=false) {
        let existing='';
        const clean=String(text||'').replace(/^Use <Picture (\d+)> as the scene layout reference only\.[^\r\n]*(?:\r?\n|$)/gm,(match,n)=>{
          const features=[legacy,...Object.values(layouts)].find(x=>line(n,x)===match.trimEnd());
          if(!features) return match;
          if(keepExisting && Number(n)===picture) existing=features;
          return '';
        });
        if(!clean.trim() || picture<1) return clean.trimEnd();
        const guide=line(picture,existing || layouts[classify(info)]);
        const block=/^subject_definitions\s*:[ \t]*\r?\n/im.exec(clean);
        if(!block) return guide+'\n'+clean;
        const start=block.index+block[0].length;
        const next=clean.slice(start).search(/^[ \t]*(?:summary|retention_analysis|detailed_description|overall_soundscape|non_diegetic_music)\s*:/im);
        const before=clean.slice(0,next<0?clean.length:start+next).trimEnd();
        return before+'\n'+guide+clean.slice(before.length);
      }
      function sceneInfo(asset,parent) {
        return [parent?.name,asset?.name,asset?.desc,parent?.desc].filter(Boolean).join(' ');
      }
      function references(project,shot,ids=shot.refIds||[]) {
        const assets=new Map((project.assets||[]).map(a=>[a.id,a]));
        const groups={character:[],prop:[],scene:[],guide:[],info:'',places:new Set()};
        ids.forEach((id,i)=>{
          const a=assets.get(id);
          if(!a) return;
          const base=assets.get(a.parentId)||a;
          const role=id===shot.spaceRefId?'guide':base.kind;
          if(!['scene','character','prop','guide'].includes(role)) return;
          if(role==='prop' && ['product','storyAd'].includes(project.brief?.h3Genre) &&
            ['mechanism','state','closing'].includes(a.h3Role)) return;
          groups[role].push('<Picture '+(i+1)+'>');
          if(role==='scene' || role==='guide') {
            groups.info+=' '+sceneInfo(a,base);
            groups.places.add(base.id);
          }
        });
        return groups;
      }

      const transition=/闪回|转场|换景|白光.{0,12}(?:吞没|淹没|充满|覆盖)|切黑|黑场|纯白|纯黑|白场|白闪|淡出|flash[ -]?back|white[ -]?out|blackout|(?:cut|fade|dissolve)\w* (?:to|into) (?:a |the )?(?:white|black|another|different|new location)|(?:white|black) (?:frame|screen)|flash of white|fade\w* to (?:darkness|white|black)|(?:frame|screen).{0,18}(?:black|white)|white (?:light|glare).{0,50}(?:fill|swallow|flood)|studio backdrop|plain (?:gray|grey|white) background|纯色背景|摄影棚/i;
      const light=/光|倒影|反射|映出|阴影|散景|\b(?:sun|moon|fire|back|day|sky|rim|candle)?light(?:s|ing)?\b|backlit|rim[- ]lit|glow|illuminat|reflec|highlight|shadow|bokeh|silhouette|sunlit|gleam|glint/i;
      const place=/背景|身后|场景|云海|树干|天幕|窗外|街道|山崖|室内|\b(?:environment|background|backdrop|clouds?|trunk|sky|horizon|landscape|terrain|wall|doorway|street|room|window|same (?:setting|space|location))\b/i;
      const detail=/大特写|微距|极近|extreme close[- ]?up|\bECU\b|\bmacro\b|insert shot/i;
      const close=/近景|特写|半身|close[- ]?up|close shot|\b(?:MCU|CU)\b|bust shot|tight (?:shot|framing)|portrait/i;
      function inspect(text) {
        const visual=text.replace(/<d>[\s\S]*?<\/d>/gi,'').replace(/"[^"\n]*"/g,'');
        const tight=detail.test(visual);
        const near=tight||close.test(visual);
        return {tight,near,change:transition.test(visual),lit:light.test(visual),located:place.test(visual)};
      }
      function review(text,refs,en=false) {
        if(!refs.scene.length || (!refs.character.length && !refs.prop.length)) return [];
        const action=String(text||'').split(/^\s*(?:detailed_description|integrated_multimodal_description)\s*:/im).pop()
          .split(/^\s*(?:overall_soundscape|non_diegetic_music)\s*:/im)[0];
        const warnings=[];
        for(const m of action.matchAll(/\[Shot\s+(\d+)\]([\s\S]*?)(?=\[Shot\s+\d+\]|$)/gi)){
          const c=inspect(m[2]);
          if(c.change || !c.near || (c.tight?c.lit:c.lit&&c.located)) continue;
          const missing=c.tight||c.located?'环境光或反射':c.lit?'场景背景':'场景背景和环境光';
          warnings.push(en?'Shot '+m[1]+': Check background and reflected light in this close-up.':
            '镜头 '+m[1]+' · 近景未识别到'+missing+'，请核对是否会带入素材底色');
        }
        return warnings;
      }
      return {layoutPrompt,references,sceneInfo,inspect,review,classify};
    }
    const environment=environmentRules();
    const {layoutPrompt}=environment;
    // END environmentRules

    function setShotRefs(shot, project, ids) {
      shot.refIds = uniq(ids).slice(0, MAX_SHOT_REFS);
      if (shot.spaceRefId || str(shot.videoPrompt).includes('as the scene layout reference only.')) {
        shot.videoPrompt = layoutPrompt(shot.videoPrompt, shot.spaceRefId ? shot.refIds.indexOf(shot.spaceRefId)+1 : 0,environment.references(project,shot).info);
      }
      shot.storyboardIds = shot.refIds.filter((id) => {
        const a = project.assets.find((x) => x.id === id);
        return a && a.kind === 'storyboard';
      });
      shot.assetIds = shot.refIds.filter((id) => shot.storyboardIds.indexOf(id) < 0);
    }
    function setShotVoices(shot, ids) {
      shot.voiceIds = uniq(ids).slice(0, MAX_SHOT_VOICES);
      shot.voiceId = shot.voiceIds[0] || '';
      if(shot.voiceSpeakers) shot.voiceSpeakers=Object.fromEntries(Object.entries(shot.voiceSpeakers).filter(([id])=>shot.voiceIds.includes(id)));
    }
    function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
    function fmt(n) { return String(Math.round(Number(n || 0) * 10) / 10); }
    function round1(n) { return Math.round(num(n, 0) * 10) / 10; }
    // 素材时间戳（HH:MM:SS）：让「重新生成」有可见证据，而不是只有一个 toast。
    function clock(ts) {
      const n = num(ts, 0);
      if (!n) return '';
      const d = new Date(n);
      const p = (v) => String(v).padStart(2, '0');
      return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
    }
    function moveIn(list, i, dir) {
      const j = i + dir;
      if (j < 0 || j >= list.length) return false;
      const t = list[i]; list[i] = list[j]; list[j] = t;
      return true;
    }
    function fileUrl(projectId, file) {
      if (!file) return '';
      return API_BASE + '/file?projectId=' + encodeURIComponent(projectId) + '&file=' + encodeURIComponent(file);
    }
    function openLightbox(src, title) {
      if (!src) return;
      S.lightbox = { src, title: title || '' };
      emit();
    }
    function closeLightbox() { S.lightbox = null; emit(); }

    // ============================================================
    // 项目模型派生（与宿主同口径）
    // ============================================================
    const PROJECT_STAGES = [
      // 0.39：剧本排第一——小说导入后先生成整本剧本，后面三个阶段都从剧本走。
      { id: 'screenplay', n: 1, title: 'stageScreenplay', desc: 'descScreenplay', level: 'project' },
      { id: 'brief', n: 2, title: 'stageBrief', desc: 'descBrief', level: 'project' },
      { id: 'bible', n: 3, title: 'stageBible', desc: 'descBible', level: 'project' },
      { id: 'assets', n: 4, title: 'stageAssets', desc: 'descAssets', level: 'project' },
    ];
    // 0.14：去掉「生成片段」阶段；分镜视频直接在「分镜段」生成，成片直接由分镜段合成。
    const EPISODE_STAGES = [
      { id: 'script', n: 5, title: 'stageScript', desc: 'descScript', level: 'episode' },
      { id: 'shots', n: 6, title: 'stageShots', desc: 'descShots', level: 'episode' },
      { id: 'final', n: 7, title: 'stageFinal', desc: 'descFinal', level: 'episode' },
    ];
    const STAGES = PROJECT_STAGES.concat(EPISODE_STAGES);
    const STAGE_IDS = STAGES.map((s) => s.id);
    const BIBLE_LISTS = { character: 'characters', scene: 'scenes', prop: 'props', voice: 'voices' };
    // 'variant'：主卡（场景 / 道具 / 角色）的变体素材——场景角度、道具角度 / 状态、角色表情 / 造型。parentId 指主卡，
    // 不进资产库主列表，只在主卡的弹窗里出现；'angle' 是 0.23 的旧名，客户端也认。
    const ASSET_KINDS = ['character', 'scene', 'prop', 'storyboard', 'voice', 'final', 'variant', 'other'];
    // 资产库主列表/筛选/新建卡能选的类型（变体卡只能从场景 / 道具 / 角色卡的弹窗里建）
    const LIBRARY_KINDS = ASSET_KINDS.filter((k) => k !== 'variant');
    // 批量生成只覆盖参考图类资产：分镜/其他资产一律单张生成
    const BATCH_ASSET_KINDS = ['character', 'scene', 'prop', 'voice'];
    // 变体弹窗里的批量生成：只跑变体卡
    const VARIANT_KINDS = ['variant'];
    // 哪些主卡能挂变体素材（场景 = 角度；道具 = 角度 / 状态；角色 = 表情 / 造型）
    const VARIANT_PARENT_KINDS = ['scene', 'prop', 'character'];
    function isVariantAsset(a) { return !!a && (a.kind === 'variant' || a.kind === 'angle'); }
    // 变体文案按主卡类型分三套：variantsOpenScene / Prop / Character
    function variantKindTag(kind) {
      if (kind === 'scene') return 'Scene';
      if (kind === 'prop') return 'Prop';
      return 'Character';
    }
    // 参考图角标用的类型名：跟设定集同一套叫法（角色 / 场景 / 道具 / 分镜）。
    const REF_KIND_LABEL = {
      character: 'characters', scene: 'scenesList', prop: 'props',
      storyboard: 'assetKindStoryboard', voice: 'voices', variant: 'assetKindVariant', angle: 'assetKindVariant', other: 'assetKindOther',
    };
    const KIND_META = {
      character: { label: 'assetKindCharacter', aspect: '2:3', usage: '角色参考' },
      scene: { label: 'assetKindScene', aspect: '16:9', usage: '场景参考' },
      prop: { label: 'assetKindProp', aspect: '1:1', usage: '道具参考' },
      storyboard: { label: 'assetKindStoryboard', aspect: '16:9', usage: '分镜参考' },
      voice: { label: 'assetKindVoice', aspect: '—', usage: '音色设计' },
      final: { label: 'assetKindFinal', aspect: '9:16', usage: '分镜视频（自动入库）' },
      variant: { label: 'assetKindVariant', aspect: '16:9', usage: '同卡变体' },
      angle: { label: 'assetKindVariant', aspect: '16:9', usage: '同卡变体' },
      other: { label: 'assetKindOther', aspect: '1:1', usage: '参考' },
    };
    // 分镜段参数（与宿主 store.js 同口径）
    const SHOT_RATIOS = ['9:16', '16:9', '1:1', '4:3', '3:4', '2:3', '3:2', '21:9'];
    const SHOT_RESOLUTIONS = [480, 720, 768, 1080];
    const SHOT_RESOLUTION_DEFAULT = 768;
    // 导入小说 / 立项里的画幅短标签：常用三档带方向，其余只写比例。
    const NOVEL_ASPECT_LABEL = { '9:16': '9:16 · 竖屏', '16:9': '16:9 · 横屏', '1:1': '1:1 · 方形' };
    // 立项「画风」下拉里代表「手写的、不匹配任何预设」的那一项。
    const STYLE_CUSTOM = '__custom__';
    const MAX_SHOT_REFS = 9;
    const MAX_SHOT_VOICES = 3;

    function hostVersionAtLeast(major, minor, patch) {
      const m = String(S.hostVersion || '').match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
      if (!m) return false;
      const v = [Number(m[1]), Number(m[2]), Number(m[3] || 0)];
      const want = [major, minor, patch || 0];
      for (let i = 0; i < 3; i += 1) {
        if (v[i] > want[i]) return true;
        if (v[i] < want[i]) return false;
      }
      return true;
    }
    function hostNeedsRestart() { return !hostVersionAtLeast(0, 4, 0); }
    function hostSupportsStoryboard() { return hostVersionAtLeast(0, 4, 1); }
    function hostSupportsVariants() { return hostVersionAtLeast(0, 24, 0); }
    function hostSupportsCharacterVariants() { return hostVersionAtLeast(0, 25, 0); }
    function currentProject() { return S.project; }
    function currentEpisode() {
      const p = S.project;
      if (!p) return null;
      return arr(p.episodes).find((e) => e.id === S.episodeId) || p.episodes[0] || null;
    }
    function assetTitle(project, a) {
      const list = BIBLE_LISTS[a.kind] ? project.bible[BIBLE_LISTS[a.kind]] : [];
      const ent = arr(list).find((x) => x.id === a.refId);
      return (ent && ent.name) || a.name || '未命名';
    }
    function findEntity(project, kind, refId) {
      const list = BIBLE_LISTS[kind] ? project.bible[BIBLE_LISTS[kind]] : [];
      return arr(list).find((x) => x.id === refId) || null;
    }
    function assetCodeMap(assets) {
      const map = {};
      let n = 0;
      let b = 0;
      let m = 0;
      ['character', 'scene', 'prop', 'other'].forEach((kind) => {
        assets.filter((a) => a.kind === kind).forEach((a) => { n += 1; map[a.id] = '图' + n; });
      });
      assets.filter((a) => a.kind === 'storyboard').forEach((a) => { b += 1; map[a.id] = '镜' + b; });
      assets.filter((a) => a.kind === 'voice').forEach((a) => { m += 1; map[a.id] = '声' + m; });
      // 成片：独立编号「成1、成2…」。
      let f = 0;
      assets.filter((a) => a.kind === 'final').forEach((a) => { f += 1; map[a.id] = '成' + f; });
      // 变体：场景卡的按「角1、角2…」，道具卡的按「变1、变2…」，不占「图N」的号；
      // 按创建时间排，编号与弹窗里的顺序一致。
      const byId = new Map(assets.map((a) => [a.id, a]));
      const variantSeq = {};
      assets.filter(isVariantAsset).slice()
        .sort((x, y) => num(x.createdAt, 0) - num(y.createdAt, 0))
        .forEach((a) => {
          const parent = byId.get(a.parentId);
          const prefix = parent && parent.kind === 'scene' ? '角' : '变';
          const key = a.parentId || '';
          variantSeq[key] = (variantSeq[key] || 0) + 1;
          map[a.id] = prefix + variantSeq[key];
        });
      return map;
    }
    function topAssets(project) { return arr(project && project.assets).filter((a) => !isVariantAsset(a)); }
    /** 资产库「素材」：排掉变体卡与成片卡。成片是分镜视频的镜像，不是可复用素材，不进「全部」与左栏计数。 */
    function libraryAssets(project) { return topAssets(project).filter((a) => a.kind !== 'final'); }
    function cardVariants(project, parentId) {
      return arr(project && project.assets)
        .filter((a) => isVariantAsset(a) && a.parentId === parentId)
        .sort((x, y) => num(x.createdAt, 0) - num(y.createdAt, 0));
    }
    /** 分镜段参考图里的「同一个主体」：一张主卡 + 它的变体卡。
     *  同一个主体在参考图里只占一格（选变体就换掉主体），避免同一张脸 / 同一个场景重复占位。 */
    function refGroup(project, asset) {
      if (!asset) return { parent: null, ids: [] };
      const parent = isVariantAsset(asset)
        ? arr(project.assets).find((a) => a.id === asset.parentId) || null
        : (VARIANT_PARENT_KINDS.indexOf(asset.kind) >= 0 ? asset : null);
      if (!parent) return { parent: null, ids: [asset.id] };
      return { parent, ids: [parent.id].concat(cardVariants(project, parent.id).map((a) => a.id)) };
    }
    /** 给一个主体换参考图：位置保持不变（<Picture N> 不跳号），chosenId 为空即移除；
     *  超出上限返回 null，由调用方提示，不静默截断。 */
    function nextRefIds(refIds, groupIds, chosenId, max) {
      const list = arr(refIds);
      const ids = arr(groupIds);
      const at = list.findIndex((id) => ids.indexOf(id) >= 0);
      const rest = list.filter((id) => ids.indexOf(id) < 0);
      if (!chosenId) return rest;
      if (rest.length >= max) return null;
      const pos = at >= 0 ? Math.min(at, rest.length) : rest.length;
      return rest.slice(0, pos).concat(chosenId, rest.slice(pos));
    }
    /** 参考图 chip / 浮层里的名字：变体写成「主体 · 变体名」，弹窗里改名后也看得出属于谁。 */
    function refAssetLabel(project, asset) {
      if (!asset) return '';
      if (!isVariantAsset(asset)) return assetTitle(project, asset);
      const parent = arr(project.assets).find((a) => a.id === asset.parentId);
      const pn = parent ? assetTitle(project, parent) : '';
      const vn = assetTitle(project, asset);
      if (!pn || vn.indexOf(pn) === 0) return vn;
      return pn + ' · ' + vn;
    }
    /** 参考图浮层的位置：贴着 chip 展开；下方不够高就翻到上方，左右不越出视口。
     *  这里只做个初值（在 SSR / 首帧就能看见大致位置），真实高度与容器偏移由 RefVariantPicker 挂载后校正。 */
    function refPickStyle(rect) {
      const vw = (typeof window !== 'undefined' && window.innerWidth) || 1024;
      const vh = (typeof window !== 'undefined' && window.innerHeight) || 768;
      const w = Math.min(340, Math.max(240, vw - 24));
      const style = { width: w + 'px', maxHeight: Math.max(200, Math.min(420, vh - 24)) + 'px' };
      if (!rect) return Object.assign(style, { left: '12px', top: '12px' });
      style.left = Math.round(Math.max(12, Math.min(rect.left, vw - w - 12))) + 'px';
      const below = rect.bottom + 8;
      style.top = Math.round((vh - below < 330 && rect.top > 340) ? Math.max(12, rect.top - 328) : below) + 'px';
      return style;
    }
    /** 设定集条目对应的资产卡：先按 refId 认，退一步认同名的未绑定卡——
     *  宿主资产阶段就是这么认的（手工建过同名卡的项目不会再复制一张空卡）。 */
    function bibleCardOf(project, kind, ent) {
      return arr(project && project.assets).find((a) => a.kind === kind
        && (a.refId === ent.id || (!a.refId && a.name === ent.name))) || null;
    }
    function assetMissing(project) {
      const out = [];
      ['character', 'scene', 'prop', 'voice'].forEach((kind) => {
        arr(project.bible[BIBLE_LISTS[kind]]).forEach((ent) => {
          if (!bibleCardOf(project, kind, ent)) out.push({ kind, refId: ent.id, name: ent.name });
        });
      });
      return out;
    }
    // 0.35–0.37 的那组机位卡（宿主 0.38 起原地升级成 3 张标准机位）。
    const LEGACY_SCENE_ANGLES = ['平视主视图', '180°反打', '正俯视', '侧向90°', '反向越肩'];
    function variantShortName(scene, a) {
      const name = str(a && a.name);
      const prefix = str(scene && scene.name) ? str(scene.name) + ' · ' : '';
      return prefix && name.indexOf(prefix) === 0 ? name.slice(prefix.length) : name;
    }
    function isLegacySceneAngleSet(scene, variants) {
      if (arr(variants).length !== LEGACY_SCENE_ANGLES.length) return false;
      const names = variants.map((a) => variantShortName(scene, a)).sort();
      return names.every((name, i) => name === LEGACY_SCENE_ANGLES.slice().sort()[i]);
    }
    /**
     * 「生成资产卡」这次会做什么：缺的卡 / 空提示词的卡 / 场景标准机位。
     * 和宿主 autofill 的 assets 阶段同口径：按 refId 或同名认卡、只补空提示词、
     * 没有变体卡的场景建 3 张、旧版 5 张机位原地升级。
     */
    function assetGenPlan(project) {
      const entries = [];
      ['character', 'scene', 'prop', 'voice'].forEach((kind) => {
        arr(project.bible[BIBLE_LISTS[kind]]).forEach((ent) => {
          entries.push({ kind, refId: ent.id, name: ent.name, hasCard: !!bibleCardOf(project, kind, ent) });
        });
      });
      const missing = entries.filter((x) => !x.hasCard);
      const cards = arr(project.assets);
      const emptyPrompt = cards.filter((a) => BIBLE_LISTS[a.kind] && !str(a.prompt).trim());
      const scenes = cards.filter((a) => a.kind === 'scene');
      let angleNew = 0;
      let angleUpgrade = 0;
      scenes.forEach((s) => {
        const variants = cardVariants(project, s.id);
        if (!variants.length) angleNew += 1;
        else if (isLegacySceneAngleSet(s, variants)) angleUpgrade += 1;
      });
      const work = missing.length + emptyPrompt.length + angleNew + angleUpgrade;
      return { entries, missing, emptyPrompt, scenes: scenes.length, angleNew, angleUpgrade, work };
    }
    function episodeStats(ep) {
      const seconds = arr(ep.shots).reduce((s, x) => s + num(x.duration, 0), 0);
      const chars = arr(ep.script.scenes).reduce((s, x) => s + str(x.body).replace(/\s+/g, '').length, 0);
      return { scenes: arr(ep.script.scenes).length, shots: arr(ep.shots).length, seconds: Math.round(seconds * 10) / 10, chars };
    }
    function checkStage(project, stage, ep) {
      const checks = [];
      const add = (ok, label) => checks.push({ ok: !!ok, label });
      const e = ep || currentEpisode();
      if (stage === 'screenplay') {
        const text = str(project.screenplay && project.screenplay.text).trim();
        const sections = text.match(/^##\s*第\s*\d+\s*集/mg) || [];
        const scenes = text.match(/^###\s+\S/mg) || [];
        add(text.replace(/\s+/g, '').length >= 30, T('spTitle'));
        add(sections.length >= 1, T('spSectionsCheck'));
        add(scenes.length >= 1, T('spScenesCheck'));
      } else if (stage === 'brief') {
        add(str(project.brief.logline).trim(), T('briefLogline'));
        add(str(project.brief.genre).trim() || str(project.brief.tone).trim(), T('briefGenre') + ' / ' + T('briefTone'));
        add(num(project.brief.targetDuration, 0) > 0, T('briefTarget'));
        add(!!str(project.brief.aspect).trim(), T('briefAspect'));
      } else if (stage === 'bible') {
        add(str(project.bible.worldview).trim(), T('bibleWorld'));
        add(str(project.bible.styleAnchor).trim(), T('bibleStyle'));
        add(project.bible.characters.length >= 1, T('characters'));
        add(project.bible.scenes.length >= 1, T('scenesList'));
      } else if (stage === 'assets') {
        const missing = assetMissing(project);
        // 变体卡是主卡（场景 / 道具 / 角色）的附属素材，不算资产库的「一张卡」，也不参与提示词闸门。
        const cards = topAssets(project);
        add(cards.length >= 1, T('stageAssets'));
        add(missing.length === 0, T('assetsCovered'));
        add(cards.length >= 1 && cards.every((a) => a.kind === 'storyboard' || a.kind === 'final' || str(a.prompt).trim()), T('checkPrompt'));
      } else if (stage === 'script') {
        const scenes = e ? arr(e.script.scenes) : [];
        add(scenes.length >= 1, T('scenes'));
        add(scenes.length >= 1 && scenes.every((s) => str(s.body).replace(/\s+/g, '').length >= 10), T('checkSceneBody'));
      } else if (stage === 'shots') {
        const shots = e ? arr(e.shots) : [];
        add(shots.length >= 1, T('segments'));
        add(shots.length >= 1 && shots.every((s) => num(s.duration, 0) > 0), T('shotsDuration'));
        add(shots.length >= 1 && shots.every((s) => !!shotPromptText(s)), T('shotsRefPrompt'));
        add(shots.every((s) => num(s.duration, 0) <= 11), T('checkShotLength'));
      } else if (stage === 'final') {
        const fin = e ? e.final : {};
        add(!!(str(fin.url).trim() || str(fin.note).trim()), T('finalNote'));
        add(!!fin.delivered, T('finalDelivered'));
      }
      return { checks, ok: checks.length > 0 && checks.every((c) => c.ok) };
    }
    function stageBadge(project, stage, ep) {
      if (stage === 'screenplay') {
        const chars = str(project.screenplay && project.screenplay.text).replace(/\s+/g, '').length;
        if (!chars) return '—';
        return chars >= 1000 ? (Math.round(chars / 100) / 10) + 'k' : String(chars);
      }
      if (stage === 'brief') return [project.brief.logline, project.brief.genre, project.brief.audience, project.brief.tone].filter((x) => str(x).trim()).length + '/4';
      if (stage === 'bible') return project.bible.characters.length + ' / ' + project.bible.scenes.length;
      if (stage === 'assets') {
        const missing = assetMissing(project).length;
        return missing ? '−' + missing : String(libraryAssets(project).length);
      }
      if (!ep) return '';
      if (stage === 'script') return ep.script.scenes.length + ' ' + T('scenes');
      if (stage === 'shots') return ep.shots.length + ' ' + T('segments');
      if (stage === 'final') return ep.final.delivered ? '✓' : (str(ep.final.url) || str(ep.final.note) ? '…' : '—');
      return '';
    }
    function chapterOf(project, ep) {
      if (!project.novel || !ep || ep.chapterIndex == null) return null;
      return project.novel.chapters.find((c) => c.index === ep.chapterIndex) || null;
    }
    function sanitizeFilename(s) {
      return String(s || 'short-drama').replace(/[\\/:*?"<>|\n\r]+/g, '_').slice(0, 60);
    }
    function downloadText(filename, text) {
      try {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1500);
      } catch (e) { toast(String((e && e.message) || e)); }
    }
    async function copyText(text) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(text);
        else {
          const ta = document.createElement('textarea');
          ta.value = text; document.body.appendChild(ta); ta.select();
          document.execCommand('copy'); ta.remove();
        }
        toast(T('copied'));
      } catch (e) { toast(String((e && e.message) || e)); }
    }

    // ============================================================
    // 保存 / 载入 / 外部更新
    // ============================================================
    let saveTimer = 0;
    let editSeq = 0;
    function replaceProject(p) {
      if (!p) return;
      S.project = p;
      S.rev = num(p.rev, S.rev);
      S.dirty = false;
      S.saving = false;
      S.conflict = null;
      if (!arr(p.episodes).some((e) => e.id === S.episodeId)) S.episodeId = (p.episodes[0] && p.episodes[0].id) || '';
      if (S.assetOpen && !arr(p.assets).some((a) => a.id === S.assetOpen)) S.assetOpen = '';
      emit();
    }
    function touch() {
      if (!S.project) return;
      S.dirty = true;
      editSeq += 1;
      emit();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => { saveNow().catch(() => { /* toast 已提示 */ }); }, 800);
    }
    function mutate(fn) {
      if (!S.project) return;
      fn(S.project);
      S.project.updatedAt = Date.now();
      touch();
    }
    async function saveNow(baseRev) {
      if (!S.project || S.saving) return null;
      clearTimeout(saveTimer);
      const seq = editSeq;
      const payload = JSON.parse(JSON.stringify(S.project));
      S.saving = true;
      emit();
      try {
        const r = await api('projectSave', { id: S.project.id, project: payload, baseRev: baseRev != null ? baseRev : S.rev });
        if (r.conflict) {
          S.conflict = { rev: r.rev, project: r.project };
          S.dirty = false;
          emit();
          return r;
        }
        S.rev = r.rev;
        if (editSeq === seq) S.dirty = false;
        else saveTimer = setTimeout(() => { saveNow().catch(() => {}); }, 500);
        const list = S.projects.find((p) => p.id === S.project.id);
        if (list) { list.rev = r.rev; list.updatedAt = Date.now(); list.name = S.project.name; }
        return r;
      } catch (e) {
        toast(String((e && e.message) || e));
        S.dirty = true;
        return null;
      } finally {
        S.saving = false;
        emit();
      }
    }
    async function flush() {
      clearTimeout(saveTimer);
      if (S.conflict) throw new Error(T('conflictTitle'));
      while (S.saving) await new Promise((r) => setTimeout(r, 80));
      if (S.dirty) await saveNow();
      while (S.saving) await new Promise((r) => setTimeout(r, 80));
      if (S.dirty || S.conflict) throw new Error(T('conflictTitle'));
    }
    async function openProject(id) {
      S.loadingProject = true;
      S.error = '';
      emit();
      try {
        const r = await api('projectGet', { id });
        S.project = r.project;
        S.rev = r.rev;
        S.episodeId = S.project.episodes[0] ? S.project.episodes[0].id : '';
        S.dirty = false; S.conflict = null; S.assetOpen = '';
        localStorage.setItem(LS_ACTIVE, id);
        const hit = S.projects.find((p) => p.id === id);
        if (hit) { hit.rev = r.rev; }
      } catch (e) {
        S.error = String((e && e.message) || e);
      } finally {
        S.loadingProject = false;
        emit();
      }
    }
    async function refreshProjects() {
      try {
        const r = await api('projectsList');
        S.projects = r.projects || [];
        emit();
      } catch { /* 保留旧列表 */ }
    }
    async function createProject(name, initial) {
      const r = await api('projectCreate', { name: name || T('newProject') });
      let project = r.project;
      if (initial) {
        const doc = Object.assign({}, initial, { id: project.id, rev: r.rev });
        const saved = await api('projectSave', { id: project.id, project: doc, baseRev: r.rev });
        project = saved.project || project;
      }
      await refreshProjects();
      await openProject(project.id);
      S.stage = 'brief';
      emit();
      return project;
    }
    let booting = false;
    async function boot() {
      if (booting) return;
      booting = true;
      S.loading = true; S.error = '';
      emit();
      try {
        const ping = await api('ping');
        S.root = ping.root || '';
        S.hostVersion = ping.version || '';
        S.renderInfo = ping.render || null;
        S.textRoute = (ping.fillPrompt && ping.fillPrompt.route) || '';
        try { S.h3Info = await api('h3Info'); } catch { S.h3Info = null; }
        try { S.styles = await api('stylesGet'); } catch { /* 旧宿主没有画风预设：下拉只剩「不指定」 */ }
        const list = await api('projectsList');
        S.projects = list.projects || [];
        if (!S.projects.length) {
          const legacy = loadLegacyProject();
          if (legacy) {
            const r = await api('projectCreate', { name: legacy.name || '迁移项目' });
            await api('projectSave', { id: r.project.id, project: Object.assign({}, legacy, { id: r.project.id }), baseRev: r.rev });
            localStorage.setItem(LS_LEGACY + ':migrated', '1');
            S.projects = (await api('projectsList')).projects || [];
          } else {
            const demo = demoProject();
            const r = await api('projectCreate', { name: demo.name });
            const saved = await api('projectSave', { id: r.project.id, project: Object.assign({}, demo, { id: r.project.id }), baseRev: r.rev });
            S.projects = (await api('projectsList')).projects || [];
            if (saved.project) { /* 保留 */ }
          }
        }
        let pid = '';
        try { pid = localStorage.getItem(LS_ACTIVE) || ''; } catch { /* ignore */ }
        if (!S.projects.some((p) => p.id === pid)) pid = S.projects[0].id;
        const r = await api('projectGet', { id: pid });
        S.project = r.project;
        S.rev = r.rev;
        S.episodeId = r.project.episodes[0] ? r.project.episodes[0].id : '';
        S.ready = true;
      } catch (e) {
        S.error = String((e && e.message) || e);
      } finally {
        S.loading = false;
        booting = false;
        emit();
      }
      startPoll();
      refreshJobs(false).then(() => {
        if (arr(S.jobs).some((j) => j.status === 'running')) ensureJobPolling();
      });
    }
    let pollTimer = 0;
    function startPoll() {
      clearInterval(pollTimer);
      pollTimer = setInterval(pollTick, 5000);
    }
    async function pollTick() {
      if (!S.ready || !S.project || S.loadingProject) return;
      try {
        const list = (await api('projectsList')).projects || [];
        S.projects = list;
        const cur = list.find((p) => p.id === S.project.id);
        if (!cur) { emit(); return; }
        if (cur.rev !== S.rev && !S.dirty && !S.saving && !S.conflict) {
          const r = await api('projectGet', { id: cur.id });
          S.project = r.project;
          S.rev = r.rev;
          if (!arr(r.project.episodes).some((e) => e.id === S.episodeId)) S.episodeId = r.project.episodes[0] ? r.project.episodes[0].id : '';
          toast(T('synced'));
        }
        emit();
      } catch { /* 网络抖动忽略 */ }
    }
    function blankEpisode(title) {
      return {
        id: uid('ep'), title: title || '第1集', chapterIndex: null, stage: 'script',
        script: { scenes: [] }, shots: [], clips: [],
        final: { url: '', note: '', delivered: false, checks: { sound: false, color: false, subtitle: false, loudness: false } },
        createdAt: Date.now(), updatedAt: Date.now(),
      };
    }
    function stageDone(stage) {
      const p = S.project;
      if (!p) return false;
      return checkStage(p, stage, currentEpisode()).ok;
    }
    function nav(stage) {
      if (!STAGE_IDS.includes(stage)) return;
      S.stage = stage;
      S.modal = null;
      emit();
    }
    function selectEpisode(id) {
      S.episodeId = id;
      S.assetOpen = '';
      emit();
    }

    // ============================================================
    // 旧版数据迁移与示例
    // ============================================================
    function loadLegacyProject() {
      try {
        if (localStorage.getItem(LS_LEGACY + ':migrated') === '1') return null;
        const raw = JSON.parse(localStorage.getItem(LS_LEGACY) || 'null');
        if (!raw || !Array.isArray(raw.projects) || !raw.projects.length) return null;
        const old = raw.projects[0];
        const first = old.episodes && old.episodes[0];
        if (!first) return null;
        const project = demoProject();
        project.name = old.name || '迁移项目';
        project.id = '';
        project.brief = Object.assign(project.brief, first.brief || {});
        project.bible = Object.assign(project.bible, first.bible || {});
        project.assets = arr(first.assets).map((a) => {
          const bl = { character: 'characters', scene: 'scenes', prop: 'props', voice: 'voices' }[a.kind];
          const ent = bl ? arr(first.bible && first.bible[bl]).find((x) => x.id === a.refId) : null;
          return {
          id: a.id || uid('as'), kind: a.kind || 'other', name: a.name || (ent && ent.name) || '',
          aspect: (first.brief && first.brief.aspect) || '9:16', refId: a.refId || '', prompt: a.prompt || '', negative: '',
          status: a.status || 'todo', origin: 'manual',
          imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null,
          createdAt: Date.now(), updatedAt: Date.now(),
          };
        });
        project.episodes = arr(old.episodes).map((e, i) => ({
          id: uid('ep'), title: e.title || '第' + (i + 1) + '集', chapterIndex: null,
          stage: STAGE_IDS.includes(e.stage) ? e.stage : 'script',
          script: { scenes: arr(e.scenes).map((s, j) => ({ id: s.id || uid('sc'), heading: s.heading || '', body: s.body || '', no: j + 1 })) },
          shots: arr(e.shots).map((s, j) => ({
            id: s.id || uid('sh'), no: j + 1, sceneId: s.sceneId || '', duration: num(s.duration, 6),
            size: s.size || '近景', camera: s.camera || '', note: s.note || '', dialogue: s.dialogue || '',
            assetIds: arr(s.assetIds), videoPrompt: str(s.videoPrompt),
          })),
          clips: arr(e.clips), final: e.final || { url: '', note: '', delivered: false, checks: {} },
        }));
        if (!project.episodes.length) project.episodes = demoProject().episodes;
        return project;
      } catch { return null; }
    }
    function demoProject() {
      // 示例段：一条提示词正文（六段式排版，空块跳过）。
      const promptOf = (a, b, c, d, e, f) => [
        ['subject_definitions', a], ['summary', b], ['retention_analysis', c],
        ['detailed_description', d], ['overall_soundscape', e], ['non_diegetic_music', f],
      ].filter((x) => str(x[1]).trim()).map((x) => x[0] + ':\n' + str(x[1]).trim()).join('\n\n');
      const epId = uid('ep');
      const sc1 = uid('sc');
      const sc2 = uid('sc');
      const sc3 = uid('sc');
      const chLin = uid('ch');
      const chMom = uid('ch');
      const scHall = uid('sx');
      const scCorr = uid('sx');
      const scRoom = uid('sx');
      const prNote = uid('pp');
      const vcLin = uid('vc');
      const aLin = uid('as');
      const aMom = uid('as');
      const aHall = uid('as');
      const aCorr = uid('as');
      const aRoom = uid('as');
      const aNote = uid('as');
      const aVoice = uid('as');
      return {
        version: 2,
        id: '',
        name: '门缝里的字条',
        brief: {
          logline: '独居女孩每晚在门缝下收到一张字条，字迹和已故母亲一模一样。',
          genre: '都市悬疑 · 亲情', audience: '18–35 女性，通勤碎片时间',
          tone: '克制、发冷，最后一下心口发热',
          notes: '全片不出现鬼。恐惧来自“太像真的”。结尾必须让观众想点下一集。',
          aspect: '9:16', targetDuration: 60,
        },
        bible: {
          worldview: '南方老城的一栋七层出租楼，声控灯坏了半年。楼里住着夜班的人、独居的人和不想被找到的人。母亲三年前去世。',
          styleAnchor: '低饱和冷调，室内单一窗光，皮肤保留颗粒',
          characters: [
            { id: chLin, name: '林小满', desc: '28 岁，短发，米色风衣，眼下有淡青，动作轻，习惯先看门缝再看锁。' },
            { id: chMom, name: '母亲', desc: '45 岁（照片/闪回），齐肩碎发别在耳后，藏蓝针织开衫，笑纹明显。' },
          ],
          scenes: [
            { id: scHall, name: '出租屋玄关', desc: '狭窄，旧瓷砖，一个鞋架；门缝下有一条走廊灯的白线。' },
            { id: scCorr, name: '楼道', desc: '声控灯忽明忽暗，防火门掉漆，转角处有一小片暖光。' },
            { id: scRoom, name: '出租屋卧室', desc: '清晨，冷蓝窗光，叠好的毯子，架上一张母亲的照片。' },
          ],
          props: [{ id: prNote, name: '字条', desc: '普通便签纸，对折两次，蓝黑墨水手写字，纸角有一点起毛。' }],
          voices: [{ id: vcLin, name: '林小满', desc: '女性，28 岁，中低音，气声偏多，语速偏慢，尾音收住；试听：妈？' }],
        },
        assets: [
          { id: aLin, kind: 'character', name: '林小满', refId: chLin, prompt: 'Character reference sheet of Lin Xiaoman, a 28-year-old Chinese woman, short black hair, tired but clear eyes, beige trench coat over a grey knit, minimal makeup, neutral expression, plain warm-grey background, soft single window light, visible skin texture, 2:3.', negative: '', status: 'accepted', origin: 'manual', imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null, createdAt: Date.now(), updatedAt: Date.now() },
          { id: aMom, kind: 'character', name: '母亲', refId: chMom, prompt: 'Character reference sheet of a 45-year-old Chinese woman, shoulder-length hair tucked behind one ear, navy knit cardigan, gentle smile lines, photograph-like realism, plain background, 2:3.', negative: '', status: 'done', origin: 'manual', imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null, createdAt: Date.now(), updatedAt: Date.now() },
          { id: aHall, kind: 'scene', name: '出租屋玄关', refId: scHall, prompt: 'Empty interior location sheet: a narrow rented-apartment entryway at night, worn tile, one shoe rack, a thin line of corridor light under the door, no people, cool shadows with one warm edge, 16:9.', negative: '', status: 'accepted', origin: 'manual', imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null, createdAt: Date.now(), updatedAt: Date.now() },
          { id: aCorr, kind: 'scene', name: '楼道', refId: scCorr, prompt: 'Empty interior location: a dim stairwell corridor at night, one flickering ceiling light, fire door at the end, peeling paint, no people, 16:9.', negative: '', status: 'done', origin: 'manual', imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null, createdAt: Date.now(), updatedAt: Date.now() },
          { id: aRoom, kind: 'scene', name: '出租屋卧室', refId: scRoom, prompt: 'Empty interior location: a small rented apartment in early morning, folded blanket, a framed photo on the shelf, cold blue window light, no people, 16:9.', negative: '', status: 'done', origin: 'manual', imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null, createdAt: Date.now(), updatedAt: Date.now() },
          { id: aNote, kind: 'prop', name: '字条', refId: prNote, prompt: 'Prop reference: a small folded note on plain paper, soft creases, handwritten Chinese characters in blue-black ink, macro detail, neutral background, 1:1.', negative: '', status: 'done', origin: 'manual', imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null, createdAt: Date.now(), updatedAt: Date.now() },
          { id: aVoice, kind: 'voice', name: '林小满', refId: vcLin, prompt: '女性，28 岁，中低音，气声偏多，语速偏慢，尾音收住。试听：妈？', negative: '', status: 'accepted', origin: 'manual', imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: 'alloy', ttsText: '妈？', source: null, createdAt: Date.now(), updatedAt: Date.now() },
        ],
        novel: null,
        screenplay: {
          title: '门缝里的字条',
          text: [
            '# 《门缝里的字条》剧本',
            '',
            '## 第1集 · 门缝',
            '',
            '### 第1场 夜 / 内 · 出租屋玄关',
            '',
            '林小满加班回来，摸黑换鞋。脚背碰到一张对折的字条。',
            '',
            '林小满（压着嗓子，气声发紧）：妈？',
            '',
            '### 第2场 夜 / 内 · 楼道',
            '',
            '她拿着字条冲出门，楼道只有一盏忽明忽暗的灯。',
            '',
            '### 第3场 晨 / 内 · 出租屋',
            '',
            '天亮。她把字条压在母亲的照片旁边。门缝下又滑进来一张纸。',
          ].join('\n'),
          source: 'novel',
          updatedAt: Date.now(),
          generatedAt: Date.now(),
        },
        episodes: [{
          id: epId, title: '第1集 门缝', chapterIndex: null, stage: 'shots',
          script: {
            scenes: [
              { id: sc1, heading: '夜 / 内 · 出租屋玄关', body: '林小满加班回来，摸黑换鞋。脚背碰到一张对折的字条。她打开手机灯，纸上是母亲的字：“别忘了关煤气。” 她抬头看厨房——灶台干干净净，煤气阀关着。', no: 1 },
              { id: sc2, heading: '夜 / 内 · 楼道', body: '她拿着字条冲出门，楼道只有一盏忽明忽暗的灯。楼下传来脚步声。她追到转角，只看见一扇合上的防火门，门缝里还留着一点光。', no: 2 },
              { id: sc3, heading: '晨 / 内 · 出租屋', body: '天亮。她把字条压在母亲的照片旁边。手机响了，是房东：“昨晚没人上楼，监控坏了。” 她低头，门缝下又滑进来一张纸。', no: 3 },
            ],
          },
          shots: [
            {
              id: uid('sh'), sceneId: sc1, duration: 8, size: '近景', camera: '手持微微下压',
              note: '她蹲下，指尖先碰到纸的凉。', dialogue: '', assetIds: [aLin, aHall, aNote],
              videoPrompt: promptOf(
                '<Subject 1> is Lin Xiaoman, 28, short black hair, beige trench coat. <Picture 1> is her dim entryway at night. <Picture 2> is a folded note on the tile.',
                'Lin Xiaoman comes home, crouches, and finds a folded note by the door.',
                'Keep the note and her fingertips in the same frame; the audience must read her hesitation before the paper.',
                'Low handheld angle near the floor. <Subject 1> steps in, stops, crouches; her fingertip touches the folded paper first, then she picks it up. The kitchen light stays off; only the corridor light under the door draws a thin line across the tile.',
                'Refrigerator hum, distant traffic, a key still in the lock, paper sliding on tile.', 'N/A',
              ),
            },
            {
              id: uid('sh'), sceneId: sc1, duration: 10, size: '特写', camera: '固定，浅景深',
              note: '母亲的字。“别忘了关煤气。”', dialogue: '(S1) says: <d>[Chinese] 妈？</d>', assetIds: [aLin, aNote],
              videoPrompt: promptOf(
                '<Subject 1> is Lin Xiaoman. <Picture 1> is the note in her hand, handwriting readable. <Audio 1> is her breathing.',
                'She reads the note under her phone light. The handwriting is her mother\'s.',
                'The audience must read the handwriting with her; hold long enough to compare it to memory, not long enough to solve it.',
                '<Subject 1> lifts the note into the phone light. Her thumb smooths one crease. Her breathing stops for half a beat, then resumes. The focus racks from her eyes to the ink, then back. She says one word, barely voiced.',
                'Phone vibration, paper crease, a held breath, the corridor light buzzing beyond the door.', 'N/A',
              ),
            },
            {
              id: uid('sh'), sceneId: sc2, duration: 9, size: '全景', camera: '跟拍，向右甩',
              note: '她追到转角，只看到一扇合上的防火门。', dialogue: '', assetIds: [aLin, aCorr],
              videoPrompt: promptOf(
                '<Subject 1> is Lin Xiaoman, coat open, note in her left hand. <Picture 1> is the stairwell corridor.',
                'She runs out into the corridor and reaches the corner just as a fire door closes.',
                'The sound of footsteps must arrive before the visual, so the audience leans in; the closing door pays it off without showing anyone.',
                '<Subject 1> pushes the door open and runs down the corridor, hand on the rail. The ceiling light stutters. She reaches the corner; the fire door at the end is already closed, a thin warm line under it. She stops, breathing hard, and looks back the way she came.',
                'Running footsteps below, a door latch, the ceiling light buzzing, her breath.', 'N/A',
              ),
            },
            {
              id: uid('sh'), sceneId: sc3, duration: 7, size: '中近景', camera: '固定，缓慢推近',
              note: '清晨，第二张纸从门缝滑进来。', dialogue: '', assetIds: [aLin, aRoom, aNote],
              videoPrompt: promptOf(
                '<Subject 1> is Lin Xiaoman in morning light, hair loose. <Picture 1> is the bedroom shelf with her mother\'s photo. <Picture 2> is a note sliding under the door.',
                'At dawn she sets the first note beside her mother\'s photo. The phone rings. A second note slides in under the door.',
                'The photo and the new note must both stay in frame at the end, so the audience feels the repetition before the cut.',
                'Morning. <Subject 1> places the folded note against the photo frame and squares it with one finger. Her phone buzzes; she does not pick up. Off-screen, paper slides on tile. She turns her head slowly toward the door. The camera pushes in until the photo and the new note share the frame.',
                'Birds outside, a phone buzzing on the table, paper sliding on tile, a neighbour\'s kettle.', 'N/A',
              ),
            },
          ],
          clips: [],
          final: { url: '', note: '', delivered: false, checks: { sound: false, color: false, subtitle: false, loudness: false } },
          createdAt: Date.now(), updatedAt: Date.now(),
        }],
        createdAt: Date.now(), updatedAt: Date.now(), rev: 0,
      };
    }

    // ============================================================
    // 资产操作（宿主调用）
    // ============================================================
    function setBusy(assetId, kind) {
      if (kind) S.busy[assetId] = kind;
      else delete S.busy[assetId];
      emit();
    }
    function pickAsset(projectId, assetId) {
      const p = S.project;
      return p && p.assets.find((a) => a.id === assetId);
    }
    function assetHasOutput(a) {
      if (a.kind === 'voice') return !!a.audioFile;
      if (a.kind === 'final') return !!a.videoFile;
      return !!a.imageFile;
    }
    function assetCanGenerate(a) {
      return a.kind === 'voice'
        ? !!(str(a.ttsText).trim() || str(a.prompt).trim())
        : !!str(a.prompt).trim();
    }
    function assetBatchPlan(assets, force, kinds) {
      const allow = arr(kinds).length ? kinds : BATCH_ASSET_KINDS;
      const eligible = arr(assets).filter((a) => allow.indexOf(a.kind) >= 0);
      const todo = eligible.filter((a) => force || !assetHasOutput(a));
      const ready = todo.filter(assetCanGenerate);
      return { todo, ready, pending: ready.length, blocked: todo.length - ready.length };
    }
    async function assetOp(method, args, busyKind) {
      const id = args && args.assetId;
      if (id && busyKind) setBusy(id, busyKind);
      try {
        await flush();
        const r = await api(method, args);
        if (r.project) replaceProject(r.project);
        return r;
      } finally {
        if (id) setBusy(id, null);
      }
    }
    async function generateAsset(asset) {
      if (!str(asset.prompt).trim()) { toast(T('assetNoPrompt')); return; }
      try {
        const r = await assetOp('assetGenerate', { projectId: S.project.id, assetId: asset.id }, 'gen');
        toast('✅ ' + T('assetGenerate') + (r.size ? ' · ' + r.size : '')
          + (r.asset && r.asset.imageAt ? ' · ' + clock(r.asset.imageAt) : ''));
      } catch (e) { toast(String((e && e.message) || e)); }
    }
    async function fillAsset(asset) {
      try {
        const r = await assetOp('assetFillPrompt', { projectId: S.project.id, assetId: asset.id }, 'fill');
        toast('✅ ' + T('assetFill') + '\n' + String(r.text || '').slice(0, 160));
      } catch (e) { toast(String((e && e.message) || e)); }
    }
    async function ttsAsset(asset) {
      try {
        const r = await assetOp('assetTTS', { projectId: S.project.id, assetId: asset.id, text: str(asset.ttsText).trim() }, 'tts');
        // same=true：后端对相同参数命中了缓存，返回逐字节相同的音频。别报“成功”，告诉用户改什么。
        if (r && r.same) toast('⚠️ ' + T('assetTTSSame'));
        else toast('✅ ' + T('assetTTS') + (r && r.asset && r.asset.audioAt ? ' · ' + clock(r.asset.audioAt) : ''));
      } catch (e) { toast(String((e && e.message) || e)); }
    }
    async function generateAllAssets(force, assets, kinds) {
      if (S.batch.running) return;
      const p = S.project;
      if (!p) return;
      // assets 不传 = 整个资产库；变体弹窗会传入它自己的变体卡列表与 kinds=['variant']。
      const scope = assets ? arr(assets) : p.assets;
      const plan = assetBatchPlan(scope, force, kinds);
      if (!plan.todo.length) { toast(T('genAllNoWork')); return; }
      if (!plan.pending) { toast(T('genAllNoWork')); return; }
      // 先用公开设置做一次预检，避免一口气跑出 N 条“接口未配置”
      const ready = plan.todo.filter(assetCanGenerate);
      const needImage = ready.some((a) => a.kind !== 'voice');
      const needTts = ready.some((a) => a.kind === 'voice');
      try {
        const st = (await api('settingsGet')).settings || {};
        S.settings = st;
        const imgOk = st.image && st.image.baseUrl && st.image.model;
        const ttsOk = st.tts && st.tts.baseUrl && st.tts.model;
        if ((needImage && !imgOk) || (needTts && !ttsOk)) { toast(T('settingsRequired')); return; }
      } catch { /* 设置查询失败就交给具体生成报错 */ }
      const projectId = p.id;
      S.batch = {
        running: true, done: 0, total: plan.todo.length, skipped: 0, failed: 0,
        current: '', stop: false, force: !!force,
      };
      emit();
      let done = 0;
      let skipped = 0;
      let failed = 0;
      for (const item of plan.todo) {
        if (S.batch.stop || S.conflict) break;
        if (!S.project || S.project.id !== projectId) break;
        const fresh = arr(S.project.assets).find((x) => x.id === item.id);
        if (!fresh) {
          skipped += 1;
          S.batch.skipped = skipped;
          S.batch.current = item.id;
          emit();
          continue;
        }
        const name = assetTitle(S.project, fresh);
        const isVoice = fresh.kind === 'voice';
        const text = str(fresh.ttsText).trim() || str(fresh.prompt).trim();
        if (!force && assetHasOutput(fresh)) {
          skipped += 1;
          S.batch.skipped = skipped;
          S.batch.current = name + ' · ' + T('genAllSkipHas');
          emit();
          continue;
        }
        if (!assetCanGenerate(fresh)) {
          skipped += 1;
          S.batch.skipped = skipped;
          S.batch.current = name + ' · ' + (isVoice ? T('genAllSkipNoText') : T('genAllSkipNoPrompt'));
          emit();
          continue;
        }
        S.batch.current = name;
        emit();
        try {
          if (isVoice) await assetOp('assetTTS', { projectId, assetId: fresh.id, text }, 'tts');
          else await assetOp('assetGenerate', { projectId, assetId: fresh.id }, 'gen');
          done += 1;
        } catch (e) {
          failed += 1;
          S.batch.failed = failed;
          toast('❌ ' + name + '：' + String((e && e.message) || e));
          if (S.conflict) break;
        }
        S.batch.done = done;
        emit();
      }
      const stopped = S.batch.stop || !!S.conflict;
      S.batch.running = false;
      S.batch.stop = false;
      S.batch.current = '';
      emit();
      toast(stopped ? TF('genAllStopped', { done }) : TF('genAllDone', { done, skipped, failed }));
    }
    async function uploadRefImage(asset, file) {
      if (!file) return;
      if (file.size > 20 * 1024 * 1024) { toast(T('uploadTooBig')); return; }
      setBusy(asset.id, 'ref');
      try {
        await flush();
        const q = '?projectId=' + encodeURIComponent(S.project.id) + '&assetId=' + encodeURIComponent(asset.id)
          + '&kind=ref&mime=' + encodeURIComponent(file.type || 'image/png')
          + '&name=' + encodeURIComponent(String(file.name || '').slice(0, 120));
        const res = await fetch(API_BASE + '/upload' + q, {
          method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file,
        });
        const raw = await res.text();
        let body = null;
        try { body = JSON.parse(raw); } catch { /* ignore */ }
        if (!res.ok || !body || body.error) throw new Error((body && body.error) || ('HTTP ' + res.status));
        if (body.project) replaceProject(body.project);
      } catch (e) {
        toast(String((e && e.message) || e));
      } finally {
        setBusy(asset.id, null);
      }
    }
    async function removeRefFile(asset, file) {
      try {
        await flush();
        const r = await api('assetRefDelete', { projectId: S.project.id, assetId: asset.id, file });
        if (r.project) replaceProject(r.project);
      } catch (e) {
        toast(String((e && e.message) || e));
      }
    }
    async function uploadAsset(asset, file) {
      if (!file) return;
      if (file.size > 80 * 1024 * 1024) { toast(T('uploadTooBig')); return; }
      const kind = file.type.startsWith('audio') || asset.kind === 'voice' ? 'audio' : 'image';
      setBusy(asset.id, 'upload');
      try {
        await flush();
        const q = '?projectId=' + encodeURIComponent(S.project.id) + '&assetId=' + encodeURIComponent(asset.id)
          + '&kind=' + kind + '&mime=' + encodeURIComponent(file.type || '');
        const res = await fetch(API_BASE + '/upload' + q, {
          method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file,
        });
        const raw = await res.text();
        let body = null;
        try { body = JSON.parse(raw); } catch { /* ignore */ }
        if (!res.ok || !body || body.error) throw new Error((body && body.error) || ('HTTP ' + res.status));
        if (body.project) replaceProject(body.project);
        setBusy(asset.id, null);
        const fresh = S.project && S.project.assets.find((a) => a.id === asset.id);
        if (kind === 'image' && fresh && !str(fresh.prompt).trim()) {
          await fillAsset(fresh);
          toast(T('assetAutoFilled'));
        } else {
          toast('✅ ' + T('assetUpload') + (kind === 'image' && fresh && str(fresh.prompt).trim() ? ' · ' + T('uploadKeptPrompt') : ''));
        }
      } catch (e) {
        toast(T('uploadFailed') + '：' + String((e && e.message) || e));
      } finally {
        setBusy(asset.id, null);
      }
    }
    async function deleteAsset(asset) {
      try {
        await flush();
        const r = await api('assetDelete', { projectId: S.project.id, assetId: asset.id });
        if (r.project) replaceProject(r.project);
        toast(T('toastDeleted'));
      } catch (e) { toast(String((e && e.message) || e)); }
    }
    /** 打开主卡（场景 / 道具 / 角色）的变体弹窗：同一场景的不同机位、同一道具的角度 / 状态、同一角色的表情 / 造型。
     *  宿主还是 0.23 时也允许打开：0.23 的 angle 卡按变体卡展示（只读浏览 / 生成 / 删除都还行），
     *  新建与保存新格式由 addVariantCard 的版本闸拦住。 */
    function openVariantModal(card) {
      if (!card) return;
      S.modal = 'variants';
      S.variantFor = card.id;
      emit();
    }
    /** 在某个主卡下新建一张变体卡：名字/画幅/提示词从主卡带过来，主卡图默认当参考图。 */
    function addVariantCard(parent) {
      if (!hostSupportsVariants()) { toast(T('hostOldVariants')); return; }
      if (!parent || !S.project) return;
      // 角色变体的父卡白名单是 0.25 才加的：宿主还停在 0.24 时先别建，免得被规范化吞掉。
      if (parent.kind === 'character' && !hostSupportsCharacterVariants()) {
        toast(T('hostOldCharacterVariants'));
        return;
      }
      const id = uid('as');
      let created = false;
      mutate((proj) => {
        const p0 = proj.assets.find((a) => a.id === parent.id);
        if (!p0) return;
        const n = proj.assets.filter((a) => isVariantAsset(a) && a.parentId === p0.id).length + 1;
        proj.assets.push({
          id, kind: 'variant', parentId: p0.id,
          name: TF('variantName' + variantKindTag(p0.kind), { name: assetTitle(proj, p0), n }),
          aspect: p0.aspect || proj.brief.aspect, refId: '',
          prompt: p0.prompt || '', negative: '',
          status: 'todo', origin: 'manual',
          refIds: p0.imageFile ? [p0.id] : [], refFiles: [],
          imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null,
          createdAt: Date.now(), updatedAt: Date.now(),
        });
        created = true;
      });
      if (!created) return;
      S.assetOpen = id;
      emit();
      toast(T('variantAdded'));
    }
    async function importAsset(fromProjectId, assetId) {
      try {
        await flush();
        const r = await api('assetCopy', { toProjectId: S.project.id, fromProjectId, assetId });
        if (r.project) replaceProject(r.project);
        toast(T('assetImported'));
        return r;
      } catch (e) { toast(String((e && e.message) || e)); return null; }
    }
    async function loadPickProject(id) {
      S.pickProjectId = id;
      S.pickProject = null;
      S.pickBusy = id;
      emit();
      try {
        const r = await api('projectGet', { id });
        S.pickProject = r.project;
      } catch (e) { toast(String((e && e.message) || e)); }
      finally { S.pickBusy = ''; emit(); }
    }
    async function loadSettings() {
      try {
        const r = await api('settingsGet');
        S.settings = r.settings;
        emit();
      } catch (e) { toast(String((e && e.message) || e)); }
    }
    async function saveSettings(patch) {
      try {
        const r = await api('settingsSave', { settings: patch });
        S.settings = r.settings;
        toast(T('settingsSaved'));
        return true;
      } catch (e) { toast(String((e && e.message) || e)); return false; }
    }
    // ---------- 提示词设置（0.31）：和接口设置分开，因为它有自己的自动保存 ----------
    async function loadPrompts() {
      if (S.promptsLoading) return S.prompts;
      S.promptsLoading = true;
      try {
        const r = await api('promptsGet');
        S.prompts = {
          prompts: r.prompts || {},
          defaults: r.defaults || {},
          placeholders: r.placeholders || {},
          keys: r.keys || [],
        };
        S.promptsError = '';
        emit();
        return S.prompts;
      } catch (e) {
        S.promptsError = String((e && e.message) || e);
        emit();
        return null;
      } finally {
        S.promptsLoading = false;
      }
    }
    /** 只写一个键：宿主按白名单合并，别的键不动；空串 = 用回内置默认。 */
    async function flushPromptSetting(key, text) {
      try {
        const r = await api('settingsSave', { settings: { prompts: { [key]: str(text) } } });
        const next = (r.settings && r.settings.prompts) || {};
        if (S.prompts) S.prompts.prompts = Object.assign({}, S.prompts.prompts, next);
        if (S.settings) S.settings = Object.assign({}, S.settings, { prompts: S.prompts ? S.prompts.prompts : next });
        emit();
        return true;
      } catch (e) { toast(String((e && e.message) || e)); return false; }
    }
    function openPrompts() {
      if (S.modal !== 'prompts') { S.modal = 'prompts'; emit(); }
      if (!S.prompts) loadPrompts();
    }
    // ---------- 画风预设（0.33）：提示词设置 → 画风，导入小说与立项共用同一个下拉 ----------
    async function loadStyles(force) {
      if (S.styles && !force) return S.styles;
      try {
        S.styles = await api('stylesGet');
        emit();
      } catch { /* 旧宿主没有画风预设：下拉只剩「不指定」 */ }
      return S.styles;
    }
    function stylePresets() { return arr(S.styles && S.styles.presets); }
    function styleOptions() {
      return [{ value: '', label: T('briefStyleNone') }]
        .concat(stylePresets().map((x) => ({ value: x.id, label: x.name || x.prompt.slice(0, 12) })));
    }
    function stylePresetOf(id) {
      const key = str(id);
      return stylePresets().find((x) => x.id === key) || null;
    }
    async function saveStyles(presets) {
      const r = await api('stylesSave', { presets: arr(presets) });
      S.styles = { presets: arr(r.presets), defaults: arr(r.defaults) };
      emit();
      return S.styles;
    }
    async function exportEpisode(ep) {
      try {
        await flush();
        const r = await api('exportText', { projectId: S.project.id, episodeId: ep.id });
        downloadText(sanitizeFilename(S.project.name + '_' + ep.title) + '.txt', r.text || '');
      } catch (e) { toast(String((e && e.message) || e)); }
    }

    // ============================================================
    // 后台任务（视频 / 片段 / 成片）与时间轴派生
    // ============================================================
    function speechText(dialogue) {
      const raw = str(dialogue);
      if (!raw.trim()) return '';
      const tags = [...raw.matchAll(/<d>([\s\S]*?)<\/d>/gi)].map((m) => m[1]);
      let text;
      if (tags.length) {
        const zh = tags.filter((x) => /\[(?:Chinese|Mandarin|Cantonese)\]/i.test(x));
        text = (zh.length ? zh : tags.slice(0, 1)).join(' ');
      } else {
        text = raw.replace(/^\s*\([^)]*\)\s*(?:says|说|说道)?\s*[:：]\s*/i, '');
      }
      return text
        .replace(/\[(?:Chinese|English|Mandarin|Cantonese|Japanese)\]/gi, '')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
    }
    function episodePlan(ep) {
      let cursor = 0;
      const shots = arr(ep && ep.shots).map((s, i) => {
        const start = Math.round(cursor * 10) / 10;
        const duration = Math.round(Math.max(0, num(s.duration, 0)) * 10) / 10;
        cursor += duration;
        const audioSeconds = Math.round(num(s.audioSeconds, 0) * 10) / 10;
        return {
          id: s.id, no: i + 1, sceneId: s.sceneId,
          start, end: Math.round(cursor * 10) / 10, duration,
          speech: speechText(s.dialogue), audioSeconds,
          video: !!s.videoFile, audio: !!s.audioFile,
          over: audioSeconds > 0 && audioSeconds > duration + 0.05,
        };
      });
      return {
        total: Math.round(cursor * 10) / 10,
        shots,
        video: shots.filter((s) => s.video).length,
        audio: shots.filter((s) => s.audio).length,
        speech: shots.filter((s) => s.speech).length,
        warnings: shots.filter((s) => !s.video || s.over).length,
      };
    }
    function jobStatusLabel(job) {
      if (!job) return '';
      if (job.status === 'running') return T('mediaJobProgress') + ' · ' + Math.round(num(job.progress, 0) * 100) + '%';
      if (job.status === 'failed') return T('mediaVideoFailed');
      if (job.status === 'done') return T('jobDone');
      return job.status;
    }
    let seenJobs = null;
    async function refreshJobs(showToast) {
      if (!S.project) return;
      let list;
      const projectId=S.project.id;
      try {
        const r = await api('jobsList', {projectId});
        if (S.project?.id!==projectId) return;
        list = arr(r.jobs);
        const running=list.find(j=>j.targetId==='episodeShots' && j.status==='running' && j.savedRev>S.rev);
        if (running && !S.dirty && !S.saving && !S.conflict) {
          const fresh=await api('projectGet',{id:projectId});
          if (S.project?.id!==projectId) return;
          if (!S.dirty && !S.saving && !S.conflict && fresh.rev>S.rev) replaceProject(fresh.project);
        }
      } catch { return; }
      if (seenJobs === null) seenJobs = new Set(list.filter((j) => j.status !== 'running').map((j) => j.id));
      const newlyFinished = list.filter((j) => j.status !== 'running' && !seenJobs.has(j.id));
      newlyFinished.forEach((j) => seenJobs.add(j.id));
      S.jobs = list;
      emit();
      for (const j of newlyFinished) {
        try {
          const r = await api('jobGet', { jobId: j.id });
          const job = r.job;
          if (job && job.result && job.result.project) {
            // 有未保存修改时不要用任务结果整份覆盖本地：交给冲突条处理，
            // 否则用户刚输入的内容会被静默吃掉。
            if (job.result.project.id!==S.project?.id || job.result.project.rev<S.rev) continue;
            if (!S.dirty && !S.saving && !S.conflict) replaceProject(job.result.project);
            else toast(T('conflictTitle'));
          }
          if (job?.targetId==='episodeShots' && S.project?.id===job.projectId) {
            toast(job.status==='failed' ? '❌ '+job.error : uiText('已生成分镜 · ','Shots ready · ')+job.result.scenes+uiText(' 场 / ',' scenes / ')+job.result.shots+uiText(' 段 · 失败 ',' segments · Failed ')+(job.report?.failed.length||0));
          } else if (showToast !== false || job?.kind==='shots') {
            const okMsg = job && job.kind === 'h3'
              ? TF('h3Done', { episodes: num(job.result && job.result.episodes, 0), shots: num(job.result && job.result.shots, 0) })
              : job && job.kind === 'autofill'
                ? TF(num(job.result && job.result.failed && job.result.failed.length, 0) ? 'autofillDoneFailed' : 'autofillDone', {
                  done: num(job.result && job.result.done && job.result.done.length, 0),
                  failed: num(job.result && job.result.failed && job.result.failed.length, 0),
                })
                : job && job.kind === 'shots'
                  ? TF('sceneShotsDone', {
                    s: num(job.result && job.result.sceneNo, 0),
                    n: num(job.result && job.result.shots, 0),
                  })
                  : ('✅ ' + T('jobDone')
                    + (job && job.kind === 'final' && job.result && job.result.file ? ' · ' + job.result.file : ''));
            toast(job && job.status === 'failed' ? ('❌ ' + job.error) : okMsg);
          }
        } catch { /* 结果已被清理时忽略 */ }
      }
    }
    let jobTimer = 0;
    function ensureJobPolling() {
      if (jobTimer) return;
      jobTimer = setInterval(async () => {
        if (!S.project) return;
        await refreshJobs(false);
        if (!arr(S.jobs).some((j) => j.status === 'running')) {
          clearInterval(jobTimer);
          jobTimer = 0;
        }
      }, 2600);
    }
    async function runJob(method, args) {
      await flush();
      const r = await api(method, args);
      if (r.job) {
        S.jobs = [r.job].concat(arr(S.jobs).filter((j) => j.id !== r.job.id));
        if (seenJobs) seenJobs.delete(r.job.id);
        emit();
        ensureJobPolling();
      }
      return r;
    }
    function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
    /** 等一个任务结束（批量生成用）：返回 job 或 null（被清理/网络失败）。 */
    async function waitJobDone(jobId) {
      for (let i = 0; i < 1800; i += 1) {
        try {
          const r = await api('jobGet', { jobId });
          const j = r && r.job;
          if (!j || j.status !== 'running') return j || null;
        } catch { return null; }
        await sleep(2000);
      }
      return null;
    }
    function episodeJobs(ep, kind) {
      return arr(S.jobs).filter((j) => j.episodeId === ep.id && (!kind || j.kind === kind));
    }
    // ============================================================
    // 基础组件
    // ============================================================
    function MarkIcon(props) {
      const size = (props && props.size) || 22;
      return h('svg', { width: size, height: size, viewBox: '0 0 64 64', fill: 'none', 'aria-hidden': true },
        h('path', { d: 'M13 25h38v24a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V25Z', fill: 'currentColor', opacity: .22 }),
        h('path', { d: 'M13 25h38v24a3 3 0 0 1-3 3H16a3 3 0 0 1-3-3V25Z', stroke: 'currentColor', strokeWidth: 3, strokeLinejoin: 'round' }),
        h('path', { d: 'M13 25l3-9h32l3 9', stroke: 'currentColor', strokeWidth: 3, strokeLinejoin: 'round' }),
        h('path', { d: 'M23 16.5l-2 8.5M33 16.5l-2 8.5M43 16.5l-2 8.5', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' }),
        h('path', { d: 'M20 36h12M20 43h20M20 50h8', stroke: 'currentColor', strokeWidth: 3, strokeLinecap: 'round' }),
      );
    }
    // 图标按钮用的线性图标（24 网格、随字色）；卡片上的操作只留图标，文案进 title / aria-label。
    const ICON_PATHS = {
      pen: ['M21.17 6.81a1 1 0 0 0-3.99-3.99L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z', 'm15 5 4 4'],
      refresh: ['M23 4v6h-6', 'M20.49 15a9 9 0 1 1-2.12-9.36L23 10'],
      sparkles: ['M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0L14.06 8.5A2 2 0 0 0 15.5 9.94l6.14 1.58a.5.5 0 0 1 0 .96L15.5 14.06a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z', 'M20 3v4', 'M22 5h-4'],
      image: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M9 7a2 2 0 1 0 0 4 2 2 0 1 0 0-4', 'm21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21'],
      upload: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm17 8-5-5-5 5', 'M12 3v12'],
      download: ['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'm7 10 5 5 5-5', 'M12 15V3'],
      mic: ['M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z', 'M19 10v1a7 7 0 0 1-14 0v-1', 'M12 18v4', 'M8 22h8'],
      wave: ['M4 9v6', 'M8 6v12', 'M12 3v18', 'M16 6v12', 'M20 9v6'],
      layers: ['m12 2-10 5 10 5 10-5-10-5z', 'm2 17 10 5 10-5', 'm2 12 10 5 10-5'],
    };
    function Ico(props) {
      const size = props.size || 15;
      return h('svg', {
        className: 'sdp-ico', width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': 'true', focusable: 'false',
      }, (ICON_PATHS[props.name] || []).map((d, i) => h('path', { key: i, d })));
    }
    function Btn(props) {
      return h('button', {
        type: 'button',
        className: 'sdp-btn' + (props.variant ? ' is-' + props.variant : '') + (props.tiny ? ' is-tiny' : ''),
        onClick: props.onClick, disabled: props.disabled, title: props.title, 'aria-label': props.title,
      }, props.children);
    }
    function IconBtn(props) {
      return h('button', {
        type: 'button', className: 'sdp-iconbtn' + (props.danger ? ' is-danger' : ''),
        title: props.title, 'aria-label': props.title, disabled: props.disabled,
        onClick: (e) => { e.stopPropagation(); if (props.onClick) props.onClick(e); },
      }, props.children);
    }
    function DeleteBtn(props) {
      const [armed, setArmed] = useState(false);
      useEffect(() => {
        if (!armed) return undefined;
        const t = setTimeout(() => setArmed(false), 2600);
        return () => clearTimeout(t);
      }, [armed]);
      return h(IconBtn, {
        danger: true, title: armed ? T('confirmDelete') : (props.title || T('delete')),
        onClick: () => { if (armed) { props.onDelete(); setArmed(false); } else setArmed(true); },
      }, armed ? '✓' : '×');
    }
    /** 资产卡右下角的图标操作：文案只进 title / aria-label（悬停给出说明），图标随字色。 */
    function CardTool(props) {
      const cls = 'sdp-iconbtn sdp-acard-tool' + (props.on ? ' is-on' : '') + (props.extraClass ? ' ' + props.extraClass : '');
      const body = props.busy ? h('i', { className: 'sdp-spinner' }) : h(Ico, { name: props.icon });
      if (props.href) {
        return h('a', { className: cls, href: props.href, download: props.download, title: props.title, 'aria-label': props.title }, body);
      }
      return h('button', {
        type: 'button', className: cls, title: props.title, 'aria-label': props.title,
        disabled: !!props.disabled,
        onClick: (e) => { e.stopPropagation(); if (props.onClick) props.onClick(e); },
      }, body);
    }
    function ArmBtn(props) {
      const [armed, setArmed] = useState(false);
      useEffect(() => {
        if (!armed) return undefined;
        const t = setTimeout(() => setArmed(false), 2600);
        return () => clearTimeout(t);
      }, [armed]);
      return h(Btn, {
        tiny: true, variant: armed ? 'primary' : (props.variant || undefined),
        onClick: () => { if (armed) { props.onClick(); setArmed(false); } else setArmed(true); },
        title: armed ? (props.confirm || T('confirmDelete')) : props.title,
        disabled: !!props.disabled,
      }, armed ? (props.confirmShort || '✓') : props.children);
    }
    function MoveBtns(props) {
      return h('div', { className: 'sdp-order' },
        h(IconBtn, { title: T('up'), disabled: props.first, onClick: props.onUp }, '↑'),
        h(IconBtn, { title: T('down'), disabled: props.last, onClick: props.onDown }, '↓'),
      );
    }
    function Card(props) {
      return h('section', { className: 'sdp-card' + (props.className ? ' ' + props.className : '') },
        (props.title || props.actions)
          ? h('header', { className: 'sdp-card-head' },
            h('div', null,
              props.title ? h('div', { className: 'sdp-card-title' }, props.title) : null,
              props.sub ? h('div', { className: 'sdp-card-sub' }, props.sub) : null,
            ),
            props.actions ? h('div', { className: 'sdp-card-actions' }, props.actions) : null,
          )
          : null,
        h('div', { className: 'sdp-card-body' + (props.flush ? ' is-flush' : '') }, props.children),
      );
    }
    function Field(props) {
      // hintAsTitle：字段与控件排在同一行时（分镜段参数），说明不占版面，挂成悬停提示。
      return h('div', {
        className: 'sdp-field' + (props.className ? ' ' + props.className : ''),
        title: props.hintAsTitle && props.hint ? props.hint : undefined,
      },
        props.label ? h('label', { className: 'sdp-label' }, props.label, props.side || null) : null,
        props.children,
        props.hint && !props.hintAsTitle ? h('div', { className: 'sdp-hint' }, props.hint) : null,
      );
    }
    function TextInput(props) {
      return h('input', {
        className: 'sdp-input' + (props.serif ? ' is-serif' : '') + (props.className ? ' ' + props.className : ''),
        value: props.value == null ? '' : props.value,
        placeholder: props.placeholder || '',
        onChange: (e) => props.onChange(e.target.value),
        'aria-label': props.label || props.placeholder || '',
        list: props.list,
        maxLength: props.maxLength, type: props.type || 'text', inputMode: props.inputMode,
        min: props.min, step: props.step,
      });
    }
    function TextArea(props) {
      return h('textarea', {
        ref: props.inputRef,
        className: 'sdp-textarea' + (props.className ? ' ' + props.className : ''),
        value: props.value == null ? '' : props.value,
        placeholder: props.placeholder || '',
        rows: props.rows || 3,
        onChange: (e) => props.onChange(e.target.value),
        'aria-label': props.label || props.placeholder || '',
      });
    }
    function Select(props) {
      return h('select', {
        className: 'sdp-select' + (props.className ? ' ' + props.className : ''),
        value: props.value, onChange: (e) => props.onChange(e.target.value),
        'aria-label': props.label || '',
      }, props.options.map((o) => h('option', { key: o.value, value: o.value }, o.label)));
    }
    function Empty(props) {
      return h('div', { className: 'sdp-empty' },
        h('div', { className: 'sdp-empty-title' }, props.title),
        h('div', { className: 'sdp-empty-hint' }, props.hint),
      );
    }
    function Stat(props) {
      return h('div', { className: 'sdp-stat' + (props.warn ? ' is-warn' : '') },
        h('b', null, props.value), h('span', null, props.label),
      );
    }
    function Spinner(props) {
      return h('span', { className: 'sdp-busy' }, h('i', { className: 'sdp-spinner' }), props.label || '');
    }
    function StatusSelect(props) {
      return h('select', {
        className: 'sdp-status is-' + props.value, value: props.value,
        onChange: (e) => props.onChange(e.target.value), 'aria-label': T('assetStatus'),
      },
        h('option', { value: 'todo' }, T('statusTodo')),
        h('option', { value: 'done' }, T('statusDone')),
        h('option', { value: 'accepted' }, T('statusAccepted')),
      );
    }

    // ============================================================
    // 项目级：剧本（整本 Markdown，0.39）
    // ============================================================
    /** 行内加粗 **x** → <strong>；其余原样输出（不解析 HTML，避免把用户内容当标签）。 */
    function renderInline(text) {
      return str(text).split(/(\*\*[^*]+\*\*)/g).map((part, i) => (
        part.length > 4 && part.slice(0, 2) === '**' && part.slice(-2) === '**'
          ? h('strong', { key: i }, part.slice(2, -2))
          : part
      ));
    }
    /**
     * 极简 Markdown 预览：标题 / 段落 / 列表 / 引用 / 分隔线 / 加粗。
     * 只服务「剧本」页的预览，不做完整 Markdown（不解析表格、代码块、链接）。
     */
    function renderMarkdown(text) {
      const out = [];
      let para = [];
      let list = null;
      let quote = [];
      let k = 0;
      const flush = () => {
        if (para.length) { out.push(h('p', { key: 'p' + (k++) }, renderInline(para.join(' ')))); para = []; }
        if (list) {
          out.push(h('ul', { key: 'u' + (k++) }, list.map((x, i) => h('li', { key: i }, renderInline(x)))));
          list = null;
        }
        if (quote.length) { out.push(h('blockquote', { key: 'q' + (k++) }, renderInline(quote.join(' ')))); quote = []; }
      };
      str(text).split(/\r?\n/).forEach((line) => {
        const t = line.trim();
        if (!t) { flush(); return; }
        const head = t.match(/^(#{1,4})\s+(.*)$/);
        if (head) {
          flush();
          const level = Math.min(4, head[1].length + 1);
          out.push(h('h' + level, { key: 'h' + (k++) }, renderInline(head[2])));
          return;
        }
        if (/^(-{3,}|\*{3,})$/.test(t)) { flush(); out.push(h('hr', { key: 'hr' + (k++) })); return; }
        const li = t.match(/^[-*·]\s+(.*)$/);
        if (li) {
          if (para.length) flush();
          if (!list) list = [];
          list.push(li[1]);
          return;
        }
        if (t.charAt(0) === '>') {
          if (para.length || list) flush();
          quote.push(t.slice(1).trim());
          return;
        }
        if (list || quote.length) flush();
        para.push(t);
      });
      flush();
      return out;
    }

    function ScreenplayStage(props) {
      const { project } = props;
      const doc = str(project.screenplay && project.screenplay.text);
      const chars = doc.replace(/\s+/g, '').length;
      const job = arr(S.jobs).find((j) => j.kind === 'autofill' && j.status === 'running'
        && j.projectId === project.id);
      const mode = S.spMode === 'preview' ? 'preview' : 'edit';
      // 0.42：还没剧本时，第一步是「导入小说」——导入后立刻按「提示词设置 → 整本剧本」生成。
      const hasNovel = arr(project.novel && project.novel.chapters).length > 0;
      const hasScenes = arr(project.episodes).some((e) => arr(e && e.script && e.script.scenes).length > 0);
      const setMode = (v) => { S.spMode = v; emit(); };
      // 0.45：生成剧本统一走弹窗——提示词就在窗口里改，选范围、点生成也在窗口里，卡片头只剩一个入口。
      // 0.45.1：导入小说也搬进同一个窗口（第二个 tab），卡片头不再单独放「导入小说」。
      // 0.46.1：窗口默认落在「导入小说」页（页签排在最左），提示词页只看 / 改提示词。
      const openGen = () => {
        S.spGenTab = 'novel';
        S.modal = 'screenplayGen';
        emit();
      };
      const setText = (v) => mutate((p) => {
        p.screenplay = Object.assign({}, p.screenplay, {
          text: v,
          updatedAt: Date.now(),
          source: str(p.screenplay && p.screenplay.source) || 'manual',
        });
      });
      const sub = doc
        ? TF('spSub', { chars, eps: arr(project.episodes).length })
          + ' · ' + T(str(project.screenplay.source) === 'novel' ? 'spSubFromNovel' : 'spSubManual')
        : T('descScreenplay');
      return h('div', null,
        job ? h('div', { className: 'sdp-warnbox' }, TF('spRunning', { msg: job.message || '' })) : null,
        h(Card, {
          title: T('stageScreenplay'),
          sub,
          actions: h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
            h('div', { className: 'sdp-spmode' },
              h('button', {
                type: 'button', className: 'sdp-spmode-btn' + (mode === 'edit' ? ' is-on' : ''),
                onClick: () => setMode('edit'),
              }, T('spEdit')),
              h('button', {
                type: 'button', className: 'sdp-spmode-btn' + (mode === 'preview' ? ' is-on' : ''),
                onClick: () => setMode('preview'),
              }, T('spPreview')),
            ),
            doc ? h(Btn, { tiny: true, onClick: () => copyText(doc) }, T('spCopy')) : null,
            doc ? h(Btn, {
              tiny: true,
              onClick: () => downloadText(sanitizeFilename(project.name + '-剧本') + '.md', doc),
            }, T('spDownload')) : null,
            // 0.45：按钮名固定「生成剧本」——点了先弹窗，提示词在窗口里改，再生成。
            h(Btn, {
              tiny: true, variant: doc ? undefined : 'primary', disabled: !!job, onClick: openGen,
            }, T('spGenerate')),
          ),
        },
          // 0.48.2：空剧本时也直接摊开输入框——粘贴 / 手打就能落成剧本，
          // 不必先「导入小说」；导入与 AI 生成仍走卡头的「生成剧本」窗口。
          mode === 'preview'
            ? (doc
              ? h('div', { className: 'sdp-md' }, renderMarkdown(doc))
              : h(Empty, {
                title: hasNovel ? T('spGenerate') : T('spImportNovelTitle'),
                hint: hasNovel ? T('spEmptyHasNovel') : T('spEmptyNoNovel'),
              }))
            : h('div', { className: 'sdp-speditor' },
              h(TextArea, {
                value: doc, rows: 26, className: 'sdp-md-src',
                placeholder: T('spTextPlaceholder'),
                label: T('stageScreenplay'),
                onChange: setText,
              }),
              // 提示只挂在框下面：结构固定，第一次敲字时输入框不会被重挂、光标不丢。
              doc ? null : h('div', { className: 'sdp-hint' }, T('spWriteHint')),
            ),
          h('div', { className: 'sdp-hint', style: { marginTop: '8px' } }, T('spHint')),
        ),
      );
    }

    // ============================================================
    // 生成类窗口的共用件（0.46）
    // 剧本 / 立项 / 设定集三个生成窗口都是「提示词 tab + 素材 tab + 确认后生成」：
    // 提示词的读写、自动保存、变量 chip、页签与页脚走下面这套，行为保持一致。
    // ============================================================

    /** 项目里有没有可读的素材（顺序与宿主 storySource 一致：剧本 → 小说 → 已有分场）。 */
    function hasStorySource(p) {
      return !!str(p && p.screenplay && p.screenplay.text).trim()
        || arr(p && p.novel && p.novel.chapters).length > 0
        || arr(p && p.episodes).some((e) => arr(e && e.script && e.script.scenes).length > 0);
    }

    /** 提示词状态文案：正在保存 / 已保存 / 已自定义 / 内置默认。 */
    function promptStatusText(prompt) {
      if (!prompt) return '';
      return prompt.status === 'saving' ? T('saving')
        : prompt.status === 'saved' ? T('saved')
          : (prompt.custom ? T('promptsCustomState') : T('promptsBuiltinState'));
    }

    /**
     * 提示词草稿：读 / 写 settings.prompts[key]，输入停下 0.7 秒自动保存，关窗补存。
     * 生成前调 savePending()，保证用的是刚改的那一版；taRef 给变量 chip 插到光标处用。
     * onEdit 用来在改提示词时收掉「确认覆盖」的待确认状态。
     */
    function usePromptDraft(key, onEdit) {
      // 0.47：草稿跟着 key 走——资产窗口里可以在几种资产提示词之间切换，
      // 换一条就得显示那一条的正文，不能把上一条的草稿留在编辑框里。
      const [draftState, setDraftState] = useState({ key: '', text: null });
      const [status, setStatus] = useState('');
      const pending = useRef(null);
      const timer = useRef(0);
      const taRef = useRef(null);
      useEffect(() => { if (!S.prompts) loadPrompts(); }, []);
      // 关窗时把还没落盘的那一次补上：自动保存只在输入停下 0.7 秒后才触发。
      useEffect(() => () => {
        if (timer.current) clearTimeout(timer.current);
        const p = pending.current;
        pending.current = null;
        if (p) flushPromptSetting(p.key, p.text);
      }, []);
      const data = S.prompts;
      const stored = (data && data.prompts) || {};
      const defaults = (data && data.defaults) || {};
      const draft = draftState.key === key ? draftState.text : null;
      const text = draft != null ? draft : str(stored[key] || '');
      const custom = !!str(stored[key] || '').trim();
      const vars = arr(data && data.placeholders && data.placeholders[key]);
      const setText = (v) => {
        setDraftState({ key, text: v });
        pending.current = { key, text: v };
        setStatus('saving');
        if (onEdit) onEdit();
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          timer.current = 0;
          const p = pending.current;
          pending.current = null;
          if (p) flushPromptSetting(p.key, p.text).then((ok) => setStatus(ok ? 'saved' : ''));
        }, 700);
      };
      const insertVar = (name) => {
        const el = taRef.current;
        const at = el && typeof el.selectionStart === 'number' ? el.selectionStart : text.length;
        const token = '{{' + name + '}}';
        setText(text.slice(0, at) + token + text.slice(at));
        if (el) {
          setTimeout(() => {
            try { el.focus(); el.selectionStart = el.selectionEnd = at + token.length; } catch { /* 忽略 */ }
          }, 0);
        }
      };
      const savePending = async () => {
        if (timer.current) { clearTimeout(timer.current); timer.current = 0; }
        const p = pending.current;
        pending.current = null;
        if (p) await flushPromptSetting(p.key, p.text);
      };
      return { key, data, defaults, text, custom, vars, status, setText, insertVar, savePending, taRef };
    }

    /** 生成窗口外壳：标题 + 状态 + 页签 + 固定高度内容区。 */
    function GenDialog(props) {
      return h(Modal, {
        title: props.title, wide: true, onClose: props.onClose,
        headActions: props.statusText ? h('span', { className: 'sdp-pset-status' }, props.statusText) : null,
      },
        h('div', { className: 'sdp-spgen' },
          h('div', { className: 'sdp-spgen-tabs', role: 'tablist' },
            props.tabs.map((t) => h('button', {
              key: t.id, type: 'button', role: 'tab', 'aria-selected': props.tab === t.id,
              className: 'sdp-spgen-tab' + (props.tab === t.id ? ' is-on' : ''),
              onClick: () => props.onTab(t.id),
            }, t.label)),
          ),
          props.children,
        ),
      );
    }

    /** 提示词编辑块：变量 / 编辑框 / 内置默认 / 收尾按钮 / 存储说明。 */
    function GenPromptEditor(props) {
      const prompt = props.prompt;
      if (!prompt.data) {
        return S.promptsError
          ? h('div', { className: 'sdp-warnbox' },
            S.promptsError,
            h('div', { style: { marginTop: '8px' } },
              h(Btn, {
                tiny: true,
                onClick: () => { S.promptsError = ''; emit(); loadPrompts(); },
              }, T('retry'))),
          )
          : h(Spinner, { label: T('loading') });
      }
      const fallback = str(prompt.defaults[prompt.key] || '');
      return h('div', { className: 'sdp-spgen-editor' },
        h('div', { className: 'sdp-spgen-editorlabel' }, props.label),
        prompt.vars.length
          ? h('div', { className: 'sdp-pset-vars' },
            h('span', null, T('promptsVarsLabel')),
            prompt.vars.map((v) => h('button', {
              key: v, type: 'button', className: 'sdp-pset-var',
              title: T('promptsVarInsert'), onClick: () => prompt.insertVar(v),
            }, '{{' + v + '}}')),
          )
          : null,
        h(TextArea, {
          inputRef: prompt.taRef, value: prompt.text, rows: 13,
          placeholder: T('promptsEmptyHint'),
          onChange: prompt.setText,
        }),
        // 空着的时候把「现在就按这条走」的内置默认摊开，省得用户点开才知道默认写了什么。
        prompt.text.trim() ? null : h('div', { className: 'sdp-pset-default' },
          h('div', { className: 'sdp-pset-default-label' }, T('promptsBuiltinPreview')),
          h('div', { className: 'sdp-pset-default-body' }, fallback),
        ),
        h('div', { className: 'sdp-pset-foot' },
          h(Btn, { tiny: true, onClick: () => prompt.setText(fallback) }, T('promptsLoadDefault')),
          h(Btn, { tiny: true, onClick: () => prompt.setText('') }, T('promptsReset')),
          h(Btn, { tiny: true, onClick: () => copyText(prompt.text) }, T('copy')),
          h('span', { className: 'sdp-pset-count' }, TF('promptsCount', { n: prompt.text.length })),
        ),
        // 剧本生成窗口只要「提示词可读可改」，存储说明这类附注留在立项 / 设定集窗口里。
        props.note === false ? null : h('div', { className: 'sdp-pset-note' }, T('promptsAgentHint')),
      );
    }

    /**
     * 「素材」页签：这次生成会读哪份材料、有多少、会怎么截、合并规则是什么。
     * 只读项目数据；预览的是整份剧本，不是模型实际收到的节选。
     * 0.46.2 起可以带一段只读的剧本正文预览（preview）；页脚由调用方给（actions / modelText），
     * 立项 / 设定集都在素材页直接放生成按钮。
     */
    function StageSourceTab(props) {
      const project = S.project || {};
      const doc = str(project.screenplay && project.screenplay.text).trim();
      const chars = doc.replace(/\s+/g, '').length;
      const sections = (doc.match(/^##\s*第\s*\d+\s*集/gm) || []).length;
      const chapters = arr(project.novel && project.novel.chapters);
      const chapterChars = chapters.reduce((n, c) => n + str(c && c.text).replace(/\s+/g, '').length, 0);
      const scenes = arr(project.episodes).reduce((n, e) => n + arr(e && e.script && e.script.scenes).length, 0);
      // 0.47：资产窗口的素材不是剧本而是设定集，来源行 / 范围说明由调用方给。
      const custom = !!props.source;
      const kind = custom ? 'custom' : (doc ? 'screenplay' : (chapters.length ? 'novel' : (scenes ? 'scenes' : '')));
      const meta = custom ? str(props.source.meta || '')
        : kind === 'screenplay' ? TF('genSourceMeta', { chars, eps: sections })
          : kind === 'novel' ? TF('genSourceNovelMeta', { n: chapters.length, chars: chapterChars })
            : kind === 'scenes' ? TF('genSourceSceneMeta', { n: scenes })
              : '';
      return h('div', { className: 'sdp-spgen-pane',style:{overflowY:'auto'} },
        h('div', { className: 'sdp-spgen-source' },
          h('div', { className: 'sdp-spgen-source-row' },
            h('span', { className: 'sdp-spgen-source-label' }, T('genSourceNow')),
            h('span', { className: 'sdp-spgen-source-value' },
              kind === 'custom' ? props.source.label
                : kind === 'screenplay' ? T('genSourceScreenplay')
                  : kind === 'novel' ? T('genSourceNovel')
                    : kind === 'scenes' ? T('genSourceScenes')
                      : T('genSourceNone')),
          ),
          meta ? h('div', { className: 'sdp-spgen-source-meta' }, meta) : null,
          props.extra || null,
        ),
        props.warn || null,
        props.preview ? h('div', { className: 'sdp-spgen-preview' },
          h('div', { className: 'sdp-spgen-preview-head' }, T('genSourcePreviewLabel')),
          h('div', {
            className: 'sdp-spgen-preview-body', tabIndex: 0,
            role: 'region', 'aria-label': T('genSourcePreviewLabel'),
          },
            h('div', { className: 'sdp-md' }, renderMarkdown(props.preview)),
          ),
        ) : null,
        // 说明放在正文后面：页签下面第一眼就是剧本本身，节选 / 合并规则当脚注读。
        props.rangeNote === '' ? null : h('div', { className: 'sdp-hint' }, props.rangeNote || T('genSourceRange')),
        props.note ? h('div', { className: 'sdp-hint' }, props.note) : null,
        custom || kind ? null : h('div', { className: 'sdp-warnbox' }, T('genSourceNoSource')),
        h('div', { className: 'sdp-spgen-foot' },
          h('span', { className: 'sdp-spgen-model' }, props.modelText || ''),
          props.actions,
        ),
      );
    }

    /**
     * 剧本卡头「生成剧本」弹窗。
     * 0.45：提示词就在生成窗口里改（自动保存，和「提示词设置 → 整本剧本」同一份）。
     * 0.45.1：再分「剧本提示词 / 导入小说」两个 tab，导入小说也收进这个窗口。
     * 0.46.1：导入小说排到左边并作为打开窗口的默认页；窗口下半截的范围 / 覆盖说明撤掉，
     *         提示词页只留提示词本身（可读可改）与生成按钮，范围固定全部集。
     */
    function ScreenplayGenModal() {
      const project = S.project || {};
      const doc = str(project.screenplay && project.screenplay.text);
      const hasNovel = arr(project.novel && project.novel.chapters).length > 0;
      const hasScenes = arr(project.episodes).some((e) => arr(e && e.script && e.script.scenes).length > 0);
      const job = arr(S.jobs).find((j) => j.kind === 'autofill' && j.status === 'running'
        && j.projectId === project.id);
      // 打开窗口默认落在「导入小说」；只有窗口内主动切到提示词页时才记住那一页。
      const [tab, setTabState] = useState(() => (S.spGenTab === 'prompt' ? 'prompt' : 'novel'));
      const [armed, setArmed] = useState(false);
      const prompt = usePromptDraft('screenplay', () => setArmed(false));
      const close = () => { S.modal = null; emit(); };
      const setTab = (v) => { S.spGenTab = v; setTabState(v); setArmed(false); };
      useEffect(() => {
        if (!armed) return undefined;
        const t = setTimeout(() => setArmed(false), 2600);
        return () => clearTimeout(t);
      }, [armed]);
      const model = (S.h3Info && S.h3Info.route) || S.textRoute || '';
      const canRun = !!project.id && !job && (hasNovel || hasScenes || !!doc);
      const run = async () => {
        if (!canRun) return;
        // 已有剧本时先要一次确认，别让手改的那份被悄悄冲掉。
        if (doc && !armed) { setArmed(true); return; }
        await prompt.savePending();
        try {
          await runJob('autoFill', { projectId: project.id, stages: ['screenplay'], scope: 'all' });
          toast(T('spStarted'));
          S.modal = null;
          emit();
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      return h(GenDialog, {
        title: T('spGenTitle'), onClose: close, tab,
        tabs: [{ id: 'novel', label: T('spGenTabImport') }, { id: 'prompt', label: T('spGenTabPrompt') }],
        onTab: setTab,
        // 「已自定义 / 内置默认」说的是那条提示词，只在提示词页显示。
        statusText: tab === 'prompt' ? promptStatusText(prompt) : '',
      },
        tab === 'novel'
          ? h(ScreenplayImportTab, { beforeRun: prompt.savePending })
          : h(React.Fragment, null,
            h('div', { className: 'sdp-hint' }, T('spGenIntro')),
            job ? h('div', { className: 'sdp-warnbox' }, TF('spRunning', { msg: job.message || '' })) : null,
            h(GenPromptEditor, { prompt, label: T('spGenPromptLabel'), note: false }),
            !hasNovel && hasScenes ? h('div', { className: 'sdp-hint' }, T('spGenSceneHint')) : null,
            !canRun && !job
              ? h('div', { className: 'sdp-warnbox' },
                T('spGenNoSource'),
                h('div', { style: { marginTop: '8px' } },
                  h(Btn, { tiny: true, onClick: () => setTab('novel') }, T('spGenGoImport'))),
              )
              : null,
            h('div', { className: 'sdp-spgen-foot' },
              h('span', { className: 'sdp-spgen-model' }, model ? TF('spGenModel', { model }) : ''),
              h(Btn, { onClick: close }, T('cancel')),
              h(Btn, {
                variant: 'primary', disabled: !canRun || !!job, onClick: run,
                title: doc ? T('spGenOverwrite') : undefined,
              }, job ? T('spGenBusy') : (armed ? T('spGenArmed') : T('spGenerate'))),
            ),
          ),
      );
    }

    /**
     * 生成剧本窗口 →「导入小说」tab（0.45.1）。
     * 只跑「剧本」这一步：小说按「第N章」分章（每章建一集），导入后按「剧本提示词」把每一章改写成剧本，
     * 立项 / 设定集 / 资产库 / 分场剧本之后再补。正文留在 S.novelText 里，关窗再打开不用重贴。
     */
    function ScreenplayImportTab(props) {
      const project = S.project || {};
      const [text, setText] = useState(S.novelText || '');
      const [title, setTitle] = useState(S.novelTitle || '');
      const [busy, setBusy] = useState(false);
      const fileRef = useRef(null);
      const model = (S.h3Info && S.h3Info.route) || S.textRoute || '';
      const onFile = (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          const body = String(r.result || '');
          setText(body);
          S.novelText = body;
          if (!title) {
            const name = f.name.replace(/\.[^.]+$/, '');
            setTitle(name);
            S.novelTitle = name;
          }
        };
        r.readAsText(f);
      };
      const run = async () => {
        if (!text.trim()) { toast(T('novelNoText')); return; }
        setBusy(true);
        try {
          // 提示词那一页可能还有没落盘的编辑：先存完再导入，生成用的就是刚改的那一版。
          if (props.beforeRun) await props.beforeRun();
          S.novelText = text;
          S.novelTitle = title;
          const imported = await api('novelImport', {
            // 剧本按集写：必须有集才有剧本可写，分章建集强制打开（控件上已置灰勾选）。
            id: project.id, text, title: title || project.name,
            createEpisodes: true, stages: ['screenplay'], scope: 'all',
          });
          if (imported.project) replaceProject(imported.project);
          await refreshProjects();
          if (imported.job) {
            S.jobs = [imported.job].concat(arr(S.jobs).filter((j) => j.id !== imported.job.id));
            ensureJobPolling();
          }
          const target = imported.project && imported.project.episodes.find((e) => e.chapterIndex === 1);
          if (target) S.episodeId = target.id;
          // 0.39：默认落在「剧本」页——导入后第一步就是生成整本剧本，用户能看着它长出来。
          S.stage = 'screenplay';
          toast(imported.job
            ? TF('spImportNovelStarted', { n: (imported.chapters || []).length })
            : TF('novelImported', { n: (imported.chapters || []).length, m: imported.created || 0 }));
          S.modal = null;
          emit();
        } catch (e) {
          toast(String((e && e.message) || e));
        } finally {
          setBusy(false);
        }
      };
      return h('div', { className: 'sdp-spgen-pane' },
        h('div', { className: 'sdp-hint' }, T('spImportNovelHint')),
        h(Field, { label: T('novelName') },
          h(TextInput, {
            value: title, placeholder: project.name || T('novelName'),
            onChange: (v) => { setTitle(v); S.novelTitle = v; },
          }),
        ),
        h(Field, { label: T('novelText') },
          h(TextArea, {
            value: text, rows: 10, placeholder: T('novelTextPh'),
            onChange: (v) => { setText(v); S.novelText = v; },
          }),
        ),
        h('div', { className: 'sdp-novel-row' },
          h(Btn, { onClick: () => fileRef.current && fileRef.current.click() }, T('novelFile')),
          h('input', { ref: fileRef, type: 'file', accept: '.txt,.md,text/plain', style: { display: 'none' }, onChange: onFile }),
          h('label', { className: 'sdp-checkline', title: T('spImportNovelHint') },
            h('input', { type: 'checkbox', checked: true, disabled: true }),
            T('novelCreateEpisodes'),
          ),
        ),
        h('div', { className: 'sdp-spgen-foot' },
          h('span', { className: 'sdp-spgen-model' }, model ? TF('spGenModel', { model }) : ''),
          h(Btn, { onClick: () => { S.modal = null; emit(); } }, T('cancel')),
          h(Btn, { variant: 'primary', disabled: busy || !text.trim(), onClick: run },
            busy ? T('loading') : T('spImportNovelRun')),
        ),
      );
    }

    // ============================================================
    // 项目级：立项
    // ============================================================
    function BriefStage(props) {
      const p = props.project;
      const set = (k, v) => mutate((proj) => { proj.brief[k] = v; });
      const setStyle = (v) => mutate((proj) => { proj.bible.styleAnchor = v; });
      useEffect(() => { if (!S.styles) loadStyles(); }, []);
      // 立项的「画风」就是设定集的视觉总锚（bible.styleAnchor），只有这一份内容。
      const anchor = str(p.bible.styleAnchor);
      const matched = stylePresets().find((x) => str(x.prompt).trim() === anchor.trim());
      const stylePick = matched ? matched.id : (anchor.trim() ? STYLE_CUSTOM : '');
      const styleOpts = styleOptions();
      if (stylePick === STYLE_CUSTOM) styleOpts.push({ value: STYLE_CUSTOM, label: T('briefStyleCustom') });
      // 选预设 = 把它的描述写进总锚；选「不指定」= 清空；选「自定义」= 什么都不动（保持手写内容）。
      const pickStyle = (id) => {
        if (id === STYLE_CUSTOM) return;
        const preset = stylePresetOf(id);
        setStyle(preset ? preset.prompt : '');
        if (preset) toast(TF('briefStyleApplied', { name: preset.name }));
      };
      // 0.43：立项卡头从「剧本」入口换成「生成设定项」——立项是紧接着剧本的一步，
      // 直接在原地按「提示词设置 → 立项」把字段生出来，比先跳去剧本页顺手。
      const job = arr(S.jobs).find((j) => j.kind === 'autofill' && j.status === 'running'
        && j.projectId === p.id);
      const briefFilled = ['logline', 'genre', 'audience', 'tone', 'notes']
        .some((k) => str(p.brief[k]).trim());
      const openGen = () => {
        // 0.46.2：窗口固定先落在「素材」页——先看清这次读的剧本正文，再决定要不要改提示词。
        S.genTabBrief = 'source';
        S.modal = 'briefGen';
        emit();
      };
      return h('div', null,
        job ? h('div', { className: 'sdp-warnbox' }, TF('briefBusy', { msg: job.message || '' })) : null,
        h(Card, {
          title: T('stageBrief'),
          sub: T('descBrief'),
          // 0.46：卡头只留一个「生成立项」——点了先开窗（提示词 / 素材 / 确认），不再在卡上两击确认。
          actions: h(Btn, {
            tiny: true, variant: briefFilled ? undefined : 'primary', disabled: !!job,
            onClick: openGen,
          }, T('briefGenerate')),
        },
          h(Field, { label: T('projectName') },
            h(TextInput, { value: p.name, serif: true, onChange: (v) => mutate((proj) => { proj.name = v; }) }),
          ),
          h(Field, {label:'创作模式 · H3',hint:'用于新分镜，不改已有作品'},
            h(Select,{value:p.brief.h3Genre||'drama',onChange:v=>set('h3Genre',v),options:[
              {value:'drama',label:'剧情短剧'},{value:'product',label:'产品广告'},{value:'storyAd',label:'剧情式商业广告'}
            ]})),
          ['product','storyAd'].includes(p.brief.h3Genre) ? h('div',null,
            [['h3Facts','已确认的产品事实与状态'],['h3Screen','允许上屏的原文'],['h3VoiceOnly','仅用于旁白的文案']].map(([k,label])=>
              h(Field,{key:k,label},h(TextArea,{rows:2,value:p.brief[k]||'',onChange:v=>set(k,v)})))) : null,
          h(Field, { label: T('briefLogline'), hint: T('briefLoglinePh') },
            h(TextArea, { value: p.brief.logline, rows: 3, placeholder: T('briefLoglinePh'), onChange: (v) => set('logline', v) }),
          ),
          h('div', { className: 'sdp-grid2' },
            h(Field, { label: T('briefGenre') },
              h(TextInput, { value: p.brief.genre, placeholder: T('briefGenrePh'), onChange: (v) => set('genre', v) }),
            ),
            h(Field, { label: T('briefAudience') },
              h(TextInput, { value: p.brief.audience, placeholder: T('briefAudiencePh'), onChange: (v) => set('audience', v) }),
            ),
          ),
          h(Field, { label: T('briefTone') },
            h(TextInput, { value: p.brief.tone, placeholder: T('briefTonePh'), onChange: (v) => set('tone', v) }),
          ),
          h(Field, { label: T('briefNotes') },
            h(TextArea, { value: p.brief.notes, rows: 2, placeholder: T('briefNotesPh'), onChange: (v) => set('notes', v) }),
          ),
        ),
        h(Card, { title: T('briefSpec') },
          h('div', { className: 'sdp-grid2' },
            h(Field, { label: T('briefAspect') },
              h(Select, {
                value: p.brief.aspect, onChange: (v) => set('aspect', v),
                options: [{ value: '9:16', label: '9:16 · 竖屏' }, { value: '16:9', label: '16:9 · 横屏' }, { value: '1:1', label: '1:1 · 方形' }],
              }),
            ),
            h(Field, { label: T('briefTarget') },
              h(TextInput, {
                type: 'number', min: 0, step: 5, value: p.brief.targetDuration, inputMode: 'numeric',
                onChange: (v) => set('targetDuration', clamp(num(v, 0), 0, 3600)),
              }),
            ),
          ),
          h(Field, { label: T('briefStyle'), hint: T('briefStyleHint') },
            h('div', { className: 'sdp-brief-style' },
              h(Select, {
                label: T('briefStyle'), value: stylePick, onChange: pickStyle,
                options: styleOpts,
              }),
              h(TextArea, {
                value: anchor, rows: 2, placeholder: T('briefStylePh'),
                onChange: setStyle,
              }),
            ),
          ),
        ),
      );
    }

    // ============================================================
    // 项目级：设定集
    // ============================================================
    const ENTITY_META = {
      character: { list: 'characters', title: 'characters', add: 'addCharacter', empty: 'emptyCharacters' },
      scene: { list: 'scenes', title: 'scenesList', add: 'addScene', empty: 'emptyScenes' },
      prop: { list: 'props', title: 'props', add: 'addProp', empty: 'emptyProps' },
      voice: { list: 'voices', title: 'voices', add: 'addVoice', empty: 'emptyVoices' },
    };
    function BindAssetRow(props) {
      const { project, kind, entity } = props;
      const meta = ENTITY_META[kind];
      const list = project.assets.filter((a) => a.kind === kind);
      const bound = list.find((a) => a.refId === entity.id) || null;
      const bind = (id) => mutate((p) => {
        p.assets.forEach((a) => {
          if (a.kind === kind && a.refId === entity.id && a.id !== id) a.refId = '';
        });
        if (!id) return;
        const a = p.assets.find((x) => x.id === id);
        if (!a) return;
        a.kind = kind;
        a.refId = entity.id;
        if (!a.name) {
          const ent = p.bible[meta.list].find((x) => x.id === entity.id);
          if (ent) a.name = ent.name;
        }
        if (!a.aspect) a.aspect = p.brief.aspect;
      });
      const create = () => {
        const id = uid('as');
        mutate((p) => {
          p.assets.unshift({
            id, kind, name: entity.name || '', aspect: p.brief.aspect, refId: entity.id,
            prompt: '', negative: '', status: 'todo', origin: 'manual',
            imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null,
            createdAt: Date.now(), updatedAt: Date.now(),
          });
        });
        S.stage = 'assets';
        S.assetOpen = id;
        emit();
      };
      return h('div', { className: 'sdp-bindrow' },
        h('span', { className: 'sdp-bindlabel' }, T('bindAsset')),
        h('select', {
          className: 'sdp-select sdp-bindselect', value: bound ? bound.id : '',
          onChange: (e) => bind(e.target.value), 'aria-label': T('bindAsset'),
        },
          h('option', { value: '' }, T('unbindAsset')),
          list.map((a) => h('option', { key: a.id, value: a.id }, assetTitle(project, a))),
        ),
        bound
          ? h('div', { className: 'sdp-bound' },
            bound.imageFile
              ? h('button', {
                type: 'button', className: 'sdp-bindthumb', title: T('viewLarge'),
                onClick: () => openLightbox(fileUrl(project.id, bound.imageFile), assetTitle(project, bound)),
              }, h('img', { src: fileUrl(project.id, bound.imageFile), alt: assetTitle(project, bound) }))
              : null,
            h('span', { className: 'sdp-boundname' }, assetTitle(project, bound)),
            bound.audioFile
              ? h('audio', { className: 'sdp-bindaudio', controls: true, preload: 'none', src: fileUrl(project.id, bound.audioFile) })
              : null,
            h(Btn, { tiny: true, onClick: () => { S.stage = 'assets'; S.assetOpen = bound.id; emit(); } }, T('openAsset')),
          )
          : h('div', { className: 'sdp-bound' },
            h('span', { className: 'sdp-count' }, T('unbindAsset')),
            h(Btn, { tiny: true, onClick: create }, '+ ' + T('newBoundAsset')),
          ),
      );
    }
    function EntityList(props) {
      const { project, kind } = props;
      const meta = ENTITY_META[kind];
      const list = project.bible[meta.list] || [];
      const add = () => mutate((p) => { p.bible[meta.list].push({ id: uid(kind.slice(0, 2)), name: '', desc: '' }); });
      const setField = (id, k, v) => mutate((p) => {
        const it = p.bible[meta.list].find((y) => y.id === id);
        if (it) it[k] = v;
      });
      const del = (id) => mutate((p) => {
        p.bible[meta.list] = p.bible[meta.list].filter((y) => y.id !== id);
        const gone = new Set(p.assets.filter((a) => a.kind === kind && a.refId === id).map((a) => a.id));
        p.assets = p.assets.filter((a) => !gone.has(a.id));
        p.episodes.forEach((ep) => ep.shots.forEach((s) => { s.assetIds = arr(s.assetIds).filter((x) => !gone.has(x)); }));
      });
      const move = (id, dir) => mutate((p) => {
        const i = p.bible[meta.list].findIndex((y) => y.id === id);
        if (i >= 0) moveIn(p.bible[meta.list], i, dir);
      });
      return h(Card, {
        title: T(meta.title),
        sub: list.length ? list.length + ' ' + T('items') : '',
        actions: h(Btn, { tiny: true, onClick: add }, '+ ' + T(meta.add)),
      },
        list.length === 0
          ? h(Empty, { title: T(meta.add), hint: T(meta.empty) })
          : h('div', { className: 'sdp-rows' }, list.map((it, i) => h('div', { className: 'sdp-row', key: it.id },
            h('div', { className: 'sdp-row-main' },
              h(TextInput, { value: it.name, placeholder: T('namePh'), onChange: (v) => setField(it.id, 'name', v) }),
              h(TextArea, {
                value: it.desc, rows: 1,
                placeholder: kind === 'voice' ? T('voiceDescPh') : T('descPh'),
                onChange: (v) => setField(it.id, 'desc', v),
              }),
              h('div', { className: 'sdp-row-actions' },
                h(MoveBtns, { first: i === 0, last: i === list.length - 1, onUp: () => move(it.id, -1), onDown: () => move(it.id, 1) }),
                h(DeleteBtn, { onDelete: () => del(it.id) }),
              ),
            ),
            h(BindAssetRow, { project, kind, entity: it }),
          ))),
      );
    }
    function BibleStage(props) {
      const p = props.project;
      // 0.44：设定集卡头也放一个「生成设定集」，跟 0.43 立项的「生成设定项」同一个套路——
      // 只请求 autoFill 的 bible 阶段，宿主按「提示词设置 → 设定集」读剧本生成，
      // 同名条目合并（已有的 id 与手写描述不会被清掉）。
      const job = arr(S.jobs).find((j) => j.kind === 'autofill' && j.status === 'running'
        && j.projectId === p.id);
      const hasSource = !!str(p.screenplay && p.screenplay.text).trim()
        || arr(p.novel && p.novel.chapters).length > 0
        || arr(p.episodes).some((e) => arr(e && e.script && e.script.scenes).length > 0);
      const filled = !!str(p.bible && p.bible.worldview).trim()
        || ['characters', 'scenes', 'props', 'voices'].some((k) => arr(p.bible[k]).length > 0);
      const openGen = () => {
        // 0.46.3：和立项窗口一致，先落在「素材」页——先看清读的剧本正文，再决定要不要改提示词。
        S.genTabBible = 'source';
        S.modal = 'bibleGen';
        emit();
      };
      return h('div', null,
        job ? h('div', { className: 'sdp-warnbox' }, TF('bibleBusy', { msg: job.message || '' })) : null,
        h(Card, {
          title: T('bibleWorld'),
          sub: T('descBible'),
          // 0.46：卡头只留一个「生成设定集」——点了先开窗（提示词 / 素材 / 确认），不再在卡上两击确认。
          actions: h(Btn, {
            tiny: true, variant: filled ? undefined : 'primary', disabled: !!job, onClick: openGen,
          }, T('bibleGenerate')),
        },
          h(Field, { label: T('bibleWorld') },
            h(TextArea, { value: p.bible.worldview, rows: 4, placeholder: T('bibleWorldPh'), onChange: (v) => mutate((x) => { x.bible.worldview = v; }) }),
          ),
          h(Field, {
            label: T('bibleStyle'), hint: T('bibleStyleHint'),
            side: h('span', { className: 'sdp-count' }, String((p.bible.styleAnchor || '').length) + '/200'),
          },
            h(TextInput, {
              value: p.bible.styleAnchor, maxLength: 200, placeholder: T('bibleStylePh'),
              onChange: (v) => mutate((x) => { x.bible.styleAnchor = v; }),
            }),
          ),
        ),
        h(EntityList, { project: p, kind: 'character' }),
        h(EntityList, { project: p, kind: 'scene' }),
        h(EntityList, { project: p, kind: 'prop' }),
        h(EntityList, { project: p, kind: 'voice' }),
      );
    }
    // ============================================================
    // 项目级：资产库
    // ============================================================
    function Modal(props) {
      // Esc 关窗（资产编辑 / 变体 / 设置 / 导入小说共用）。
      useEffect(() => {
        if (typeof window === 'undefined' || !window.addEventListener) return undefined;
        const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Esc') props.onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, []);
      return h('div', {
        className: 'sdp-modal' + (props.wide ? ' sdp-modal-wide' : ''),
        onClick: (e) => { if (e.target === e.currentTarget) props.onClose(); },
      },
        h('div', { className: 'sdp-modal-card', role: 'dialog', 'aria-modal': 'true', 'aria-label': props.title },
          h('header', { className: 'sdp-modal-head' },
            h('div', { className: 'sdp-modal-title' }, props.title),
            h('div', { style: { marginLeft: 'auto', display: 'flex', gap: '6px' } }, props.headActions, h(Btn, { variant: 'ghost', onClick: props.onClose }, T('close'))),
          ),
          h('div', { className: 'sdp-modal-body' }, props.children),
        ),
      );
    }

    function safePrompt(prompt, n) {
      const t = str(prompt);
      return t.length > n ? t.slice(0, n) + '…' : t;
    }

    /**
     * 资产编辑表单：名称 / 类型 / 画幅 / 绑定设定集 / 提示词 / 负面提示词 / 参考图，
     * 声音卡换成音色、性别、试听文本。
     * 资产库与变体弹窗点「编辑」都进同一个弹窗（变体卡的那层叠在变体弹窗上），
     * 卡片本身不再展开。
     */
    function AssetEditor(props) {
      const { project, asset, codes } = props;
      const isVoice = asset.kind === 'voice';
      const isVariantCard = isVariantAsset(asset);
      const variantParent = isVariantCard ? project.assets.find((a) => a.id === asset.parentId) : null;
      const variantParentName = variantParent ? assetTitle(project, variantParent) : '';
      const aspect = isVoice ? '' : (asset.aspect || project.brief.aspect || '9:16');
      const refList = BIBLE_LISTS[asset.kind] ? arr(project.bible[BIBLE_LISTS[asset.kind]]) : [];
      const busy = S.busy[asset.id] || '';
      const set = (k, v) => mutate((p) => {
        const a = p.assets.find((x) => x.id === asset.id);
        if (!a) return;
        a[k] = v;
        if (k === 'kind') a.refId = '';
      });
      return h('div', { className: 'sdp-assetedit' },
        (asset.kind==='prop'||variantParent?.kind==='prop') ? h(Field,{label:'广告中的参考用途'},
          h(Select,{value:asset.h3Role||'',onChange:v=>set('h3Role',v),options:[
            {value:'',label:'按剧本判断'},{value:'appearance',label:'产品外观'},{value:'mechanism',label:'功能与结构'},
            {value:'state',label:'当前状态'},{value:'closing',label:'结尾构图'}
          ]})):null,
        h('div', { className: 'sdp-grid3' },
          h(Field, { label: T('namePh') },
            h(TextInput, { value: asset.name, placeholder: T('namePh'), onChange: (v) => set('name', v) }),
          ),
          h(Field, { label: T('assetKind') },
            isVariantCard
              ? h('div', { className: 'sdp-staticfield', title: T('variantKindLocked') }, T('assetKindVariant'))
              : h(Select, {
                value: asset.kind,
                onChange: (v) => {
                  if (v === 'storyboard' && hostNeedsRestart()) { toast(T('hostOldBody')); return; }
                  set('kind', v);
                },
                // 成片卡没有编辑入口（0.30.1）：类型里不再提供「成片」，免得把素材卡改成成片后改不回来。
                options: LIBRARY_KINDS.filter((k) => k !== 'final' || asset.kind === 'final')
                  .map((k) => ({ value: k, label: T(KIND_META[k].label) })),
              }),
          ),
          h(Field, { label: T('aspect'), hint: isVoice ? '—' : T('aspectHint'), hintAsTitle: true },
            isVoice
              ? null
              : h(Select, {
                value: aspect, onChange: (v) => set('aspect', v),
                options: [{ value: '9:16', label: '9:16' }, { value: '16:9', label: '16:9' }, { value: '1:1', label: '1:1' }, { value: '2:3', label: '2:3' }, { value: '3:4', label: '3:4' }, { value: '21:9', label: '21:9' }],
              }),
          ),
        ),
        isVariantCard
          ? h('div', { className: 'sdp-hint' }, TF(
            'variantOf' + variantKindTag(variantParent ? variantParent.kind : ''),
            { name: variantParentName || '—' },
          ))
          : h(Field, { label: T('assetRef') },
            h(Select, {
              value: asset.refId || '', onChange: (v) => set('refId', v),
              options: [{ value: '', label: T('assetUnbound') }].concat(refList.map((x) => ({ value: x.id, label: x.name || x.id }))),
            }),
          ),
        h(Field, {
          label: isVoice ? T('assetPromptVoice') : T('assetPrompt'),
          hint: [aspect, KIND_META[asset.kind].usage].filter(Boolean).join(' · '),
        },
          h(TextArea, {
            value: asset.prompt, rows: 8, className: 'sdp-prompt-area',
            placeholder: isVoice ? T('voiceDescPh') : T('assetPromptPh'),
            onChange: (v) => set('prompt', v),
          }),
        ),
        isVoice ? null : h(Field, { label: T('assetNegative') },
          h(TextArea, { value: asset.negative, rows: 3, placeholder: 'lowres, bad anatomy, watermark, text…', onChange: (v) => set('negative', v) }),
        ),
        // 参考图只服务生图：声音卡的音色由「提示词 + 性别 + 试听文本」决定，
        // 需要参考音色就上传音频（主附件），不给声音卡挂参考图。
        isVoice
          ? h('div', { className: 'sdp-hint' }, T('assetVoiceNoRefs'))
          : (() => {
            const others = project.assets.filter((x) => x.id !== asset.id && x.imageFile);
            const sel = arr(asset.refIds);
            const files = arr(asset.refFiles);
            const full = sel.length + files.length >= 4;
            const add = full ? null : h('label', { className: 'sdp-refchip is-add', title: T('assetRefsUpload') },
              h('input', {
                type: 'file', accept: 'image/*', style: { display: 'none' },
                onChange: (e) => {
                  const f = e.target.files && e.target.files[0];
                  e.target.value = '';
                  if (f) uploadRefImage(asset, f);
                },
              }),
              h('span', null, T('assetRefsUpload')),
            );
            return h(Field, { label: T('assetRefs'), hint: T('assetRefsHint') },
              h('div', { className: 'sdp-refpick' },
                others.map((x) => h('button', {
                  type: 'button', key: x.id,
                  className: 'sdp-refchip' + (sel.indexOf(x.id) >= 0 ? ' is-on' : ''),
                  title: assetTitle(project, x),
                  onClick: () => {
                    if (sel.indexOf(x.id) >= 0) { set('refIds', sel.filter((i) => i !== x.id)); return; }
                    if (full) { toast(T('assetRefsMax')); return; }
                    set('refIds', sel.concat(x.id));
                  },
                },
                  h('img', { src: fileUrl(project.id, x.imageFile), alt: '', loading: 'lazy' }),
                  h('span', null, (codes[x.id] || '') + (assetTitle(project, x) ? ' ' + assetTitle(project, x) : '')),
                )),
                files.map((f) => h('span', { className: 'sdp-refchip is-file', key: f.file, title: f.name || f.file },
                  h('img', { src: fileUrl(project.id, f.file), alt: '', loading: 'lazy' }),
                  h('span', null, f.name || T('assetRefsUploaded')),
                  h('button', {
                    type: 'button', className: 'sdp-refx', title: T('assetRefsRemove'),
                    onClick: () => removeRefFile(asset, f.file),
                  }, '×'),
                )),
                add,
              ),
              (!sel.length && !files.length && !others.length) ? h('div', { className: 'sdp-hint' }, T('assetRefsNone')) : null,
            );
          })(),
        asset.kind === 'voice' ? h('div', { className: 'sdp-fieldrow' },
          h(Field, { label: T('assetGender') },
            h(Select, {
              value: asset.gender || '', onChange: (v) => set('gender', v),
              options: [
                { value: '', label: T('assetGenderUnset') },
                { value: 'male', label: T('genderMale') },
                { value: 'female', label: T('genderFemale') },
                { value: 'neutral', label: T('genderNeutral') },
              ],
            }),
          ),
          h(Field, { label: T('assetVoice'), hint: T('assetVoicePresetHint') },
            h(TextInput, { value: asset.voice, placeholder: T('assetVoicePh'), onChange: (v) => set('voice', v) }),
          ),
          h(Field, { label: hostLang()==='en' ? 'Voice speed' : '音色卡语速',
            hint: hostLang()==='en' ? 'Auto speeds up slow cards by up to 20%. Regenerate to apply. 1.0× restores the original rate.'
              : '自动模式给慢速卡提速最多 20%。倍率相对原卡语速，1.0× 恢复原速。重生成语音后生效。' },
            h(Select, { label: hostLang()==='en' ? 'Voice speed' : '音色卡语速',
              value: asset.voiceTempo ? String(asset.voiceTempo) : '',
              onChange: v => set('voiceTempo', v ? Number(v) : 0),
              options: [{value:'',label:hostLang()==='en'?'Auto':'自动'}].concat(
                [0.9,1,1.1,1.2,1.3,1.4].map(v=>({value:String(v),label:v.toFixed(1)+'×'}))),
            }),
          ),
          h(Field, { label: T('assetTTSLabel'), hint: T('assetVoiceTTSHint') },
            h(TextInput, { value: asset.ttsText, placeholder: T('assetTTSPh'), onChange: (v) => set('ttsText', v) }),
          ),
        ) : null,
        busy ? h('div', { className: 'sdp-hint' }, h(Spinner, { label: busy === 'gen' ? T('assetGenerating') : busy === 'fill' ? T('assetFilling') : busy === 'tts' ? T('assetTTSing') : T('assetUploading') })) : null,
      );
    }

    function AssetCard(props) {
      const { project, asset } = props;
      const codes = props.codes;
      const expanded = S.assetOpen === asset.id;
      const busy = S.busy[asset.id] || '';
      const fileRef = useRef(null);
      const code = codes[asset.id] || '';
      // 声音卡不是图片，不套立项画幅，也不需要参考图（refIds / refFiles 只服务生图）。
      const isVoice = asset.kind === 'voice';
      const isFinal = asset.kind === 'final';
      // 变体卡：属于某张场景 / 道具 / 角色卡的变体素材，不出现在资产库主列表。
      const isVariantCard = isVariantAsset(asset);
      const variantCount = (!isVariantCard && VARIANT_PARENT_KINDS.indexOf(asset.kind) >= 0)
        ? cardVariants(project, asset.id).length : 0;
      const aspect = isVoice ? '' : (asset.aspect || project.brief.aspect || '9:16');
      const thumbStyle = aspect ? { aspectRatio: String(aspect).replace(':', ' / ') } : undefined;
      const refCount = isVoice ? 0 : arr(asset.refIds).length + arr(asset.refFiles).length;
      const image = fileUrl(project.id, asset.imageFile);
      const audio = fileUrl(project.id, asset.audioFile);
      const video = fileUrl(project.id, asset.videoFile);
      const hasMedia = isVoice ? !!asset.audioFile : (isFinal ? !!asset.videoFile : !!asset.imageFile);
      const set = (k, v) => mutate((p) => {
        const a = p.assets.find((x) => x.id === asset.id);
        if (!a) return;
        a[k] = v;
        if (k === 'kind') a.refId = '';
      });
      const accept = isVoice ? 'audio/*' : 'image/*';
      // 素材时间戳（生成/上传的可见证据）。2026-11-24：它和操作按钮并成一行。
      const stamp = [
        image && asset.imageAt ? TF('assetStampImage', { t: clock(asset.imageAt) }) : '',
        audio && asset.audioAt ? TF('assetStampAudio', { t: clock(asset.audioAt) }) : '',
      ].filter(Boolean).join(' · ');
      return h('article', { className: 'sdp-acard' },
        // 删除只在悬停 / 键盘聚焦卡片时出现在右上角；平时不占视觉（见 CSS 的 .sdp-acard-del）。
        h('div', { className: 'sdp-acard-del' }, h(DeleteBtn, {
          title: variantCount ? TF('deleteWithVariants', { n: variantCount }) : undefined,
          onDelete: () => deleteAsset(asset),
        })),
        h('div', {
          className: 'sdp-acard-thumb',
          style: thumbStyle,
          title: image ? T('viewLarge') : '',
          onClick: () => {
            // 成片卡没有编辑入口：点卡片 / 缩略图都不弹窗口，视频用自己的播放器操作。
            if (isFinal) return;
            if (image) { openLightbox(image, assetTitle(project, asset)); return; }
            // 没图的空卡：点缩略图也直接进编辑窗口。
            S.assetOpen = asset.id;
            emit();
          },
        },
          isFinal && video
            ? h('video', { className: 'sdp-acard-video', src: video, controls: true, preload: 'metadata', muted: true })
            : image ? h('img', { src: image, alt: assetTitle(project, asset), loading: 'lazy', style: { objectFit: 'contain' } })
              : h('div', { className: 'sdp-thumb-code' }, code || '＋'),
          h('span', { className: 'sdp-thumb-kind' }, T(KIND_META[asset.kind].label)),
          h('span', { className: 'sdp-thumb-ratio' }, aspect || '—'),
          refCount ? h('span', { className: 'sdp-thumb-refs', title: T('assetRefs') }, '◧ ' + refCount) : null,
          asset.source ? h('span', { className: 'sdp-thumb-source', title: asset.source.projectName }, '⧉ ' + (asset.source.projectName || '')) : null,
        ),
        h('div', { className: 'sdp-acard-body' },
          h('div', { className: 'sdp-acard-head' },
            h('span', { className: 'sdp-code' }, code),
            h('span', { className: 'sdp-acard-name', title: assetTitle(project, asset) }, assetTitle(project, asset)),
            asset.kind === 'voice' && asset.gender
              ? h('span', { className: 'sdp-badge' }, T('gender' + asset.gender.charAt(0).toUpperCase() + asset.gender.slice(1)))
              : null,
            h('div', { style: { marginLeft: 'auto' } },
              // 成片卡的状态是自动的（生成成功即完成），不像素材卡那样需要手动改：
              // 这一格直接放下载按钮，点一下就把这段视频存下来（0.30.2）。
              isFinal
                ? (video ? h('div', { className: 'sdp-acard-tools' }, h(CardTool, {
                  icon: 'download', title: T('dockDownload'), href: video, download: 'final-' + asset.id + '.mp4',
                })) : null)
                : h(StatusSelect, { value: asset.status, onChange: (v) => set('status', v) }),
            ),
          ),
          // 成片卡不是素材：没有提示词，也不需要有；不渲染「先写提示词」与编辑 / 下载这一行（0.30.1）。
          isFinal ? null : h('div', { className: 'sdp-acard-prompt' }, asset.prompt || h('span', { style: { color: 'var(--sdp-warn)' } }, T('assetNoPrompt'))),
          audio ? h('audio', { className: 'sdp-acard-audio', controls: true, src: audio, preload: 'none' }) : null,
          // 一行收尾：左边时间戳、右边图标操作（编辑 / 生成 / 补提示词 / 替换），删除在卡片右上角。
          isFinal ? null : h('div', { className: 'sdp-acard-meta' },
            stamp ? h('span', { className: 'sdp-media-meta' }, stamp) : null,
            h('div', { className: 'sdp-acard-tools' },
              h(CardTool, {
                icon: 'pen', on: expanded, title: T('assetEdit'),
                onClick: () => { S.assetOpen = asset.id; emit(); },
              }),
              isVoice
                ? h(CardTool, {
                  icon: 'mic', title: hasMedia ? T('assetTTSAgain') : T('assetTTS'),
                  busy: busy === 'tts', disabled: !!busy, onClick: () => ttsAsset(asset),
                })
                : h(CardTool, {
                  icon: 'refresh', title: hasMedia ? T('assetRegenerate') : T('assetGenerate'),
                  busy: busy === 'gen', disabled: !!busy, onClick: () => generateAsset(asset),
                }),
              h(CardTool, {
                icon: 'sparkles', title: T('assetFill'),
                busy: busy === 'fill', disabled: !!busy, onClick: () => fillAsset(asset),
              }),
              h(CardTool, {
                icon: isVoice ? (asset.audioFile ? 'wave' : 'upload') : (asset.imageFile ? 'image' : 'upload'),
                title: isVoice
                  ? (asset.audioFile ? T('assetReplaceAudio') : T('assetUploadAudio'))
                  : (asset.imageFile ? T('assetReplace') : T('assetUpload')),
                busy: busy === 'upload', disabled: !!busy,
                onClick: () => { if (fileRef.current) fileRef.current.click(); },
              }),
              // 场景卡的「角度素材」、道具卡的「角度 / 状态」：点开是变体卡片列表（变体卡自己不显示这个按钮）。
              (!isVariantCard && VARIANT_PARENT_KINDS.indexOf(asset.kind) >= 0)
                ? h(CardTool, {
                  icon: 'layers', extraClass: 'sdp-variantbtn',
                  title: TF('variantsOpen' + variantKindTag(asset.kind), { n: variantCount }),
                  onClick: () => openVariantModal(asset),
                })
                : null,
            ),
            h('input', {
              ref: fileRef, type: 'file', accept, style: { display: 'none' },
              onChange: (e) => { const f = e.target.files && e.target.files[0]; e.target.value = ''; if (f) uploadAsset(asset, f); },
            }),
          ),
        ),
      );
    }

    /**
     * 卡片右上角的「编辑」窗口：点铅笔直接弹出，不用再把卡片撑开。
     * 资产库里的卡与变体弹窗里的卡共用这一个窗口；从变体弹窗打开时叠在它上面（`stacked`），
     * 关掉回到变体弹窗。其它弹窗（设置 / 导入小说…）开着时不弹。
     */
    function AssetEditorModal() {
      const p = S.project;
      const asset = (p && S.assetOpen) ? arr(p.assets).find((a) => a.id === S.assetOpen) : null;
      if (!asset) return null;
      // 变体卡只从它自己的变体弹窗里打开：那层列表先让位给编辑窗口，关掉再回来。
      const variant = isVariantAsset(asset);
      const variantContext = S.modal === 'variants' && variant && asset.parentId === S.variantFor;
      if (variant ? !variantContext : !!S.modal) return null;
      const codes = assetCodeMap(p.assets);
      const close = () => { S.assetOpen = ''; emit(); };
      const setStatus = (v) => mutate((proj) => {
        const a = proj.assets.find((x) => x.id === asset.id);
        if (a) a.status = v;
      });
      const label = (codes[asset.id] ? codes[asset.id] + ' ' : '') + assetTitle(p, asset);
      const isVoice = asset.kind === 'voice';
      const image = isVoice ? '' : fileUrl(p.id, asset.imageFile);
      const audio = fileUrl(p.id, asset.audioFile);
      const video = fileUrl(p.id, asset.videoFile);
      const aspect = isVoice ? '' : (asset.aspect || p.brief.aspect || '9:16');
      return h(Modal, {
        title: TF('assetEditTitle', { name: label }),
        wide: true,
        onClose: close,
        headActions: h(StatusSelect, { value: asset.status, onChange: setStatus }),
      },
        h('div', { className: 'sdp-hint', style: { marginBottom: '14px' } }, T('assetEditHint')),
        // 左边留一张预览：改提示词时不用关窗就能看到这张卡现在的图 / 听到声音。
        h('div', { className: 'sdp-assetdlg' },
          h('div', { className: 'sdp-assetdlg-side' },
            image
              ? h('button', {
                type: 'button', className: 'sdp-assetdlg-thumb', title: T('viewLarge'),
                style: aspect ? { aspectRatio: String(aspect).replace(':', ' / ') } : undefined,
                onClick: () => openLightbox(image, label),
              }, h('img', { src: image, alt: label, loading: 'lazy' }))
              : (video
                ? h('video', { className: 'sdp-assetdlg-video', src: video, controls: true, muted: true, preload: 'metadata' })
                : h('div', { className: 'sdp-assetdlg-thumb is-empty' }, codes[asset.id] || '＋')),
            audio ? h('audio', { className: 'sdp-assetdlg-audio', controls: true, preload: 'none', src: audio }) : null,
          ),
          h('div', { className: 'sdp-assetdlg-main' }, h(AssetEditor, { project: p, asset, codes })),
        ),
      );
    }

    function AssetPickerModal() {
      const other = S.projects.filter((p) => p.id !== S.project.id);
      useEffect(() => {
        if (!other.length) return;
        if (!S.pickProjectId || !other.some((p) => p.id === S.pickProjectId)) loadPickProject(other[0].id);
        else if (!S.pickProject) loadPickProject(S.pickProjectId);
      }, []);
      return h(Modal, {
        title: T('assetPickTitle'), wide: true, onClose: () => { S.modal = null; S.pickProject = null; emit(); },
      },
        h('div', { className: 'sdp-hint', style: { marginBottom: '10px' } }, T('assetPickHint')),
        other.length === 0
          ? h(Empty, { title: T('assetPickTitle'), hint: T('assetPickEmpty') })
          : h('div', null,
            h(Field, { label: T('assetPickSource') },
              h(Select, {
                value: S.pickProjectId, onChange: (v) => loadPickProject(v),
                options: other.map((p) => ({ value: p.id, label: p.name })),
              }),
            ),
            S.pickBusy ? h(Spinner, { label: T('loading') }) : null,
            S.pickProject ? h('div', { className: 'sdp-pick-grid' }, topAssets(S.pickProject).map((a) => h('div', {
              key: a.id, className: 'sdp-pickcard', title: a.prompt || '',
            },
              h('div', { className: 'sdp-pickthumb' },
                a.imageFile ? h('img', { src: fileUrl(S.pickProject.id, a.imageFile), alt: a.name || '', loading: 'lazy' })
                  : h('span', { className: 'sdp-thumb-code', style: { fontSize: '16px' } }, T(KIND_META[a.kind] ? KIND_META[a.kind].label : 'assetKindOther')),
              ),
              h('div', { className: 'sdp-pickmeta' },
                h('b', null, assetTitle(S.pickProject, a)),
                h('span', null, safePrompt(a.prompt, 48) || '—'),
                h(Btn, {
                  tiny: true, variant: 'primary',
                  onClick: async () => { await importAsset(S.pickProject.id, a.id); },
                }, T('assetPickImport')),
              ),
            ))) : null,
            S.pickProject && !topAssets(S.pickProject).length ? h(Empty, { title: T('assetPickEmpty'), hint: '' }) : null,
          ),
      );
    }

    /** 批量生成进度条（资产库与角度弹窗共用）。 */
    const variantTypes = ['character','scene','prop'];
    const uiText = (zh,en) => hostLang() === 'en' ? en : zh;
    function variantPlan(project, kinds, force, retry) {
      const byId = new Map(project.assets.map(a=>[a.id,a]));
      const rows = project.assets.filter(a=>isVariantAsset(a) && kinds.includes(byId.get(a.parentId)?.kind)
        && (!retry || retry.includes(a.id)));
      const todo = new Map(rows.filter(a=>force || !a.imageFile).map(a=>[a.id,a]));
      const ordered = [], blocked = [], seen = new Map(), active = new Set();
      function visit(a) {
        if (seen.has(a.id)) return seen.get(a.id);
        if (active.has(a.id)) return uiText('参考图循环依赖','Circular reference');
        active.add(a.id);
        const parent = byId.get(a.parentId);
        const deps = [...new Set([a.parentId,...arr(a.refIds)])];
        let reason = !str(a.prompt).trim() ? uiText('缺少提示词','Missing prompt')
          : !parent?.imageFile ? uiText('缺少主卡图片 · ','Missing master · ') + parent?.name
          : deps.length + arr(a.refFiles).length > 4 ? uiText('参考图超过 4 张','Over four references') : '';
        for (const id of deps) {
          if (reason) break;
          const ref = byId.get(id);
          if (todo.has(id)) {
            const error = visit(ref);
            if (error) reason = (ref.name || id) + ' · ' + error;
          } else if (!ref?.imageFile) reason = uiText('缺少参考图 · ','Missing reference · ') + (ref?.name || id);
        }
        active.delete(a.id);
        seen.set(a.id,reason);
        const row = {id:a.id,name:a.name || a.id,deps,reason,source:JSON.stringify([a.parentId,a.refIds,a.refFiles,a.prompt,a.imageFile])};
        (reason ? blocked : ordered).push(row);
        return reason;
      }
      for (const a of todo.values()) visit(a);
      return {ordered,blocked,existing:rows.filter(a=>a.imageFile).length, count:rows.length};
    }
    function closeExtra() { S.modal = ''; emit(); }
    async function runVariants(project,plan,force) {
      if (S.batch.running || styleRun || S.project !== project || !plan.ordered.length) return;
      const job = S.batch = {running:true,variants:true,initialBlocked:plan.blocked.length,done:0,total:plan.ordered.length,failed:0,skipped:plan.blocked.length,current:'',stop:false};
      const failed = [], skipped = plan.blocked.slice(), unavailable = new Set();
      S.variantReport = null;
      closeExtra();
      const same = () => S.project?.id === project.id;
      try {
        await flush();
        const settings = (await api('settingsGet')).settings;
        if (!settings?.image?.baseUrl || !settings.image.model) throw Error(T('settingsRequired'));
        for (const item of plan.ordered) {
          if (!same() || job.stop || S.conflict) break;
          job.current = item.name;
          const a = S.project.assets.find(x=>x.id===item.id);
          const missing = item.deps.find(id=>unavailable.has(id) || !S.project.assets.find(x=>x.id===id)?.imageFile);
          const changed = !a || item.source!==JSON.stringify([a.parentId,a.refIds,a.refFiles,a.prompt,a.imageFile]);
          if (changed || missing || S.busy[item.id] || (!force && a.imageFile)) {
            if (changed || missing || S.busy[item.id]) unavailable.add(item.id);
            skipped.push({...item,reason:missing ? uiText('前置参考图未完成','Dependency failed') : uiText('卡片已更改或正在处理','Changed or busy')});
            job.skipped++; emit(); continue;
          }
          setBusy(item.id,'gen');
          try {
            await flush();
            if (!same() || job.stop) break;
            const seq = editSeq;
            const r = await api('assetGenerate',{projectId:project.id,assetId:item.id,variantBatch:true,force,baseRev:S.rev});
            if (same() && seq===editSeq && !S.dirty && !S.saving && !S.conflict && S.rev+1===r.project.rev) replaceProject(r.project);
            else if (same()) {
              // Preserve edits made during generation. Merge only the generated file fields.
              if (S.saving || S.conflict || S.rev + 1 !== r.project.rev) throw Error(T('conflictTitle'));
              const local = S.project.assets.find(x=>x.id===item.id);
              if (local) for (const k of ['imageFile','imageMime','imageAt','status','imageUrl']) local[k]=r.asset[k];
              S.rev=r.project.rev;
            }
            job.done++;
          } catch(e) {
            failed.push({...item,reason:String(e.message || e)});
            unavailable.add(item.id); job.failed++;
            if (S.conflict || String(e.message).includes(T('conflictTitle'))) break;
          } finally { setBusy(item.id,null); }
        }
      } catch(e) { job.error=String(e.message || e); }
      finally {
        job.running=false;
        S.variantReport={projectId:project.id,force,failed,skipped,done:job.done,error:job.error,
          left:job.total-job.done-job.failed-(job.skipped-plan.blocked.length)};
        if (same() && !S.modal) S.modal='variantReport';
        emit();
      }
    }
    function VariantBatchModal({project,report}) {
      const [kinds,setKinds]=useState(variantTypes);
      const [force,setForce]=useState(false);
      const t=uiText;
      const plan=variantPlan(project,kinds,force);
      const rows=report ? [...report.failed,...report.skipped] : plan.blocked;
      const retry=report && variantPlan(project,variantTypes,report.force,report.failed.map(a=>a.id));
      const counts=variantTypes.map(k=>variantPlan(project,[k],true).count);
      return h(Modal,{title:report?t('变种卡生成结果','Variant results'):t('一键生成所有变种卡','Generate all variants'),onClose:closeExtra},
        h('div',{className:'sdp-field'},project.name),
        report ? h('div',{className:'sdp-field'},
          t('成功 ','Created ')+report.done+t(' · 失败 ',' · Failed ')+report.failed.length+t(' · 跳过 ',' · Skipped ')+report.skipped.length+t(' · 未执行 ',' · Remaining ')+report.left,
          report.error && h('div',{className:'sdp-warnbox'},report.error))
        : h('div',null,
          h('div',{className:'sdp-toolbar'},variantTypes.map((k,i)=>h('label',{key:k},
            h('input',{type:'checkbox',checked:kinds.includes(k),onChange:e=>setKinds(e.target.checked?[...kinds,k]:kinds.filter(x=>x!==k))}),
            [t('角色','Characters'),t('场景','Scenes'),t('道具','Props')][i]+' · '+counts[i]))),
          h(Field,{label:t('生成方式','Mode')},h(Select,{value:force?'all':'missing',onChange:v=>setForce(v==='all'),options:[
            {value:'missing',label:t('仅生成缺图的变种卡','Missing images only')},{value:'all',label:t('重新生成全部选中变种卡','Regenerate all selected variants')}]})),
          h('div',{className:force?'sdp-warnbox':'sdp-hint'},t('已有图片 ','Existing ')+plan.existing+t(' · 可生成 ',' · Ready ')+plan.ordered.length+t(' · 受阻 ',' · Blocked ')+plan.blocked.length),
          plan.blocked.length>0 && h('div',{className:'sdp-hint'},
            t('缺少主卡图片 ','Missing master ')+plan.blocked.filter(x=>x.reason.startsWith(t('缺少主卡图片','Missing master'))).length
            +t(' · 缺少提示词 ',' · Missing prompt ')+plan.blocked.filter(x=>x.reason===t('缺少提示词','Missing prompt')).length),
          h('p',null,force?t('将替换选中范围内成功生成的旧图，使用生图接口可能计费。','Successful results replace old images. Charges may apply.'):t('保留已有图片，按参考图顺序生成。生图接口可能计费。','Keep existing images. Generate in dependency order. Charges may apply.'))),
        rows.map(x=>h('div',{key:x.id,className:'sdp-hint'},(report && report.failed.includes(x)?t('失败 · ','Failed · '):t('跳过 · ','Skip · '))+x.name+' — '+x.reason)),
        h('div',{className:'sdp-toolbar',style:{marginTop:'16px'}},
          h(Btn,{onClick:closeExtra},report?t('关闭','Close'):t('取消','Cancel')),
          report ? report.failed.length>0 && h(Btn,{variant:'primary',disabled:!!styleRun || !retry.ordered.length,onClick:()=>runVariants(project,retry,report.force)},t('重试失败项 · ','Retry failed · ')+retry.ordered.length)
          : h(Btn,{variant:'primary',disabled:!plan.ordered.length,onClick:()=>runVariants(project,plan,force)},(force?t('确认重新生成 · ','Confirm regeneration · '):t('开始生成 · ','Generate · '))+plan.ordered.length)));
    }
    function BatchBar() {
      if (!S.batch.running) return null;
      return h('div', { className: 'sdp-batchbar' },
        h(Spinner, { label: TF('genAllRunning', { done: S.batch.variants ? S.batch.done+S.batch.failed+S.batch.skipped-S.batch.initialBlocked : S.batch.done, total: S.batch.total }) }),
        S.batch.variants && h('progress',{max:S.batch.total,value:S.batch.done+S.batch.failed+S.batch.skipped-S.batch.initialBlocked,style:{width:'90px'}}),
        S.batch.variants && h('span',null,uiText('成功 ','Done ')+S.batch.done+uiText(' · 失败 ',' · Failed ')+S.batch.failed+uiText(' · 跳过 ',' · Skipped ')+S.batch.skipped),
        h('span', { className: 'sdp-media-meta' }, TF('genAllCurrent', { name: S.batch.current || '—' })),
        h(Btn, { tiny: true, disabled:S.batch.stop,onClick: () => { S.batch.stop = true; emit(); } }, S.batch.stop ? uiText('当前请求结束后停止','Stopping after this request') : T('genAllStop')),
      );
    }

    /**
     * 主卡（场景 / 道具 / 角色）的变体素材：同一场景的不同机位（反打、俯视、越肩…），
     * 同一道具的不同角度 / 状态（合上、打开、满、空、细节特写…），
     * 或同一角色的不同表情 / 服装 / 角度（喜怒哀乐、正 / 侧 / 背、戏服…）。
     * 布局与功能跟资产库的卡片一致（生成 / 补提示词 / 替换 / 编辑 / 删除），
     * 但变体卡只活在这个弹窗里，不进资产库主列表。
     */
    function VariantModal() {
      const p = S.project;
      const parent = p ? p.assets.find((a) => a.id === S.variantFor) : null;
      useEffect(() => {
        // 主卡被删掉时，弹窗跟着关，不要留一层空遮罩。
        if (!parent) { S.modal = null; S.variantFor = ''; emit(); }
      }, [!!parent]);
      if (!p || !parent) return null;
      const tag = variantKindTag(parent.kind);
      const variants = cardVariants(p, parent.id);
      // 正在编辑其中一张变体卡：列表先收起来（编辑窗口是单独一层），关掉后自然回到这里。
      if (S.assetOpen && variants.some((v) => v.id === S.assetOpen)) return null;
      const codes = assetCodeMap(p.assets);
      const name = assetTitle(p, parent);
      const plan = assetBatchPlan(variants, false, VARIANT_KINDS);
      const forcePlan = assetBatchPlan(variants, true, VARIANT_KINDS);
      const close = () => { S.modal = null; S.variantFor = ''; S.assetOpen = ''; emit(); };
      return h(Modal, {
        title: TF('variantsTitle' + tag, { name }),
        wide: true,
        onClose: close,
        headActions: h(Btn, { variant: 'primary', onClick: () => addVariantCard(parent) }, '+ ' + T('variantsNew')),
      },
        h('div', { className: 'sdp-hint' }, T('variantsHint' + tag)),
        h('div', { className: 'sdp-variantbar' },
          h('span', { className: 'sdp-count' }, TF('variantsCount', { n: variants.length })),
          h('div', { className: 'sdp-variantbar-actions' },
            h(Btn, {
              tiny: true, disabled: S.batch.running || !plan.pending,
              onClick: () => generateAllAssets(false, variants, VARIANT_KINDS),
            }, TF('genAllN', { n: plan.pending })),
            h(ArmBtn, {
              tiny: true, disabled: S.batch.running || !forcePlan.pending,
              onClick: () => generateAllAssets(true, variants, VARIANT_KINDS),
              confirm: T('regenAllConfirm'), confirmShort: '✓',
            }, T('regenAll')),
          ),
        ),
        h(BatchBar),
        variants.length === 0
          ? h(Empty, { title: T('variantsNew'), hint: T('variantsEmpty' + tag) })
          : h('div', { className: 'sdp-asset-grid' }, variants.map((a) => h(AssetCard, { key: a.id, project: p, asset: a, codes }))),
        h('div', { className: 'sdp-hint', style: { marginTop: '12px' } }, T('variantsDeleteHint')),
      );
    }

    let styleRun = null;
    function styleTargets(p) {
      return arr(p.assets).filter(a => !['voice', 'final'].includes(a.kind) && str(a.prompt).trim())
        .sort((a,b) => Number(!!a.parentId) - Number(!!b.parentId));
    }
    async function optimizeAssetStyles(p) {
      if (styleRun || S.batch.running || S.project !== p) return;
      const style = str(p.bible.styleAnchor).trim();
      const todo = styleTargets(p).map(a => ({ id:a.id, prompt:a.prompt, name:a.name, desc:a.desc, image:a.imageFile }));
      if (!style || !todo.length) return;
      const run = styleRun = { done:0, total:todo.length, stop:false };
      const en = hostLang() === 'en';
      let saved = 0, skipped = 0, failed = 0, error = '';
      const valid = () => !run.stop && S.project && S.project.id === p.id && str(S.project.bible.styleAnchor).trim() === style;
      const unchanged = t => {
        const a = valid() && S.project.assets.find(x => x.id === t.id);
        return a && !S.busy[t.id] && a.prompt === t.prompt && a.name === t.name && a.desc === t.desc && a.imageFile === t.image;
      };
      emit();
      try {
        for (const t of todo) {
          if (!valid()) break;
          await flush();
          if (!unchanged(t)) { skipped++; run.done++; emit(); continue; }
          let result;
          try {
            result = await api('assetStylePreview', {projectId:p.id, assetId:t.id});
            if (!str(result.text).trim()) throw new Error(en ? 'Empty response' : '模型返回为空');
          } catch(e) {
            failed++; error = t.name + ' · ' + String(e.message || e);
            run.done++; emit();
            continue;
          }
          if (!valid()) break;
          if (unchanged(t)) {
            mutate(proj => {
              const a = proj.assets.find(x => x.id === t.id);
              a.prompt = result.text;
              a.updatedAt = Date.now();
            });
            await flush();
            saved++;
          } else skipped++;
          run.done++; emit();
        }
      } catch(e) { error = String(e.message || e); }
      finally {
        styleRun = null; emit();
        toast((en ? 'Saved ' : '已保存 ') + saved + '/' + todo.length + (en ? ' · skipped ' : ' · 跳过 ') + skipped
          + (en ? ' · failed ' : ' · 失败 ') + failed + (run.done < todo.length ? (en ? ' · stopped' : ' · 已停止') : '') + (error ? '\n' + error : ''));
      }
    }
    function AssetsStage(props) {
      const p = props.project;
      const codes = assetCodeMap(p.assets);
      const enStyle = hostLang() === 'en';
      const styleCount = styleTargets(p).length;
      const hasStyle = !!str(p.bible.styleAnchor).trim();
      // 主列表只放「卡」：变体素材（场景角度 / 道具角度与状态）挂在主卡里，不进资产库，也不占筛选计数与批量生成。
      const cards = topAssets(p);
      // 成片卡（kind='final'）是分镜视频的镜像，不是可复用素材：「全部」只列素材卡，
      // 成片仍然留在自己的「成片」分组里（能播放 / 下载 / 删），不计入「全部」与左栏「资产库」的数字。
      const libCards = libraryAssets(p);
      const finalCount = cards.length - libCards.length;
      const missing = assetMissing(p).length;
      const query = S.assetSearch.trim().toLowerCase();
      const pool = S.assetFilter === 'all' ? libCards : cards;
      const list = pool.filter((a) => {
        if (S.assetFilter !== 'all' && a.kind !== S.assetFilter) return false;
        if (!query) return true;
        return (assetTitle(p, a) + ' ' + a.prompt + ' ' + a.name).toLowerCase().includes(query);
      });
      const counts = LIBRARY_KINDS.reduce((m, k) => { m[k] = cards.filter((a) => a.kind === k).length; return m; }, {});
      const batchPlan = assetBatchPlan(cards, false);
      const batchForce = assetBatchPlan(cards, true);
      const variantsAll=variantPlan(p,variantTypes,false);
      const nonBatch = cards.filter((a) => BATCH_ASSET_KINDS.indexOf(a.kind) < 0).length;
      const addAsset = () => {
        const kind = S.assetFilter === 'all' ? 'character' : S.assetFilter;
        if (kind === 'storyboard' && hostNeedsRestart()) { toast(T('hostOldBody')); return; }
        const id = uid('as');
        mutate((proj) => {
          proj.assets.unshift({
            id, kind, name: '', aspect: proj.brief.aspect, refId: '', prompt: '', negative: '', status: 'todo', origin: 'manual',
            imageFile: '', imageMime: '', audioFile: '', audioMime: '', voice: '', ttsText: '', source: null,
            createdAt: Date.now(), updatedAt: Date.now(),
          });
        });
        S.assetOpen = id;
        emit();
      };
      // 0.47：补齐从「一键建空卡」改成生成窗口——素材页看清会建哪些卡、补哪些提示词、
      // 给哪些场景建标准机位，确认后交给宿主 assets 阶段跑（补提示词与场景机位都在那一步）。
      const assetJob = arr(S.jobs).find((j) => j.kind === 'autofill' && j.status === 'running'
        && j.projectId === p.id);
      const openAssetGen = () => {
        S.genTabAsset = 'source';
        S.modal = 'assetGen';
        emit();
      };
      const openPicker = () => {
        const other = S.projects.filter((x) => x.id !== p.id);
        if (!other.length) { toast(T('assetPickEmpty')); return; }
        S.modal = 'assetPick';
        S.pickProjectId = other[0].id;
        S.pickProject = null;
        emit();
      };
      return h('div', null,
        h(Card, {
          title: T('stageAssets'),
          sub: (missing ? TF('assetsNeeded', { n: missing }) : T('assetsCovered')) + ' · ' + TF('assetsCount', { n: libCards.length }),
          actions: h('div', { style: { display: 'flex', gap: '5px', flexWrap: 'wrap' } },
            h(Btn, {
              tiny: true, variant: 'primary', onClick: addAsset,
              disabled: S.assetFilter === 'final',
              title: S.assetFilter === 'final' ? T('assetsFinalNoNew') : undefined,
            }, '+ ' + T('assetsNew')),
            h(Btn, { tiny: true, onClick: openAssetGen, disabled: !!assetJob || !!styleRun || S.batch.running }, T('assetsSync')),
            styleRun ? h(Btn, { tiny:true, disabled:styleRun.stop, onClick:() => {styleRun.stop = true; emit();} },
              (styleRun.stop ? (enStyle ? 'Stopping ' : '正在停止 ') : (enStyle ? 'Stop style pass ' : '停止画风优化 ')) + styleRun.done + '/' + styleRun.total)
              : h(ArmBtn, { key:p.id + ':' + styleCount, onClick:() => optimizeAssetStyles(p),
                disabled:!!assetJob || S.batch.running || !hasStyle || !styleCount,
                title:hasStyle ? (enStyle ? 'All existing visual prompts including variants. Images stay unchanged.' : '处理全项目已有视觉提示词，含变体和机位，保留图片') : (enStyle ? 'Set project style first' : '请先在立项填写画风'),
                confirmShort:(enStyle ? 'Confirm AI rewrite · ' : '确认 AI 改写全部提示词 · ') + styleCount,
              }, (enStyle ? 'Apply project style · ' : '按项目画风批量优化 · ') + styleCount),
            h(Btn, { tiny: true, onClick: openPicker }, T('assetsImport')),
            h(Btn, {
              tiny: true, onClick: () => generateAllAssets(false),
              disabled: !!styleRun || S.batch.running || !batchPlan.pending,
            }, TF('genAllN', { n: batchPlan.pending })),
            h(Btn,{tiny:true, disabled:!!styleRun || !!assetJob || S.batch.running || !variantsAll.count,
              onClick:()=>{S.modal='variantBatch';emit();}},uiText('一键生成所有变种卡 · ','Generate all variants · ')+(variantsAll.count-variantsAll.existing)),
            S.variantReport?.projectId===p.id && !S.batch.running && h(Btn,{tiny:true,onClick:()=>{S.modal='variantReport';emit();}},uiText('查看生成结果','View results')),
            h(ArmBtn, {
              tiny: true, onClick: () => generateAllAssets(true),
              disabled: !!styleRun || S.batch.running || !batchForce.pending,
              confirm: T('regenAllConfirm'), confirmShort: '✓',
            }, T('regenAll')),
          ),
        },
          h(BatchBar),
          (nonBatch ? h('div', { className: 'sdp-hint' }, T('genAllKindHint')) : null),
          (batchPlan.blocked ? h('div', { className: 'sdp-hint' }, TF('genAllNoPrompt', { n: batchPlan.blocked })) : null),
          h('div', { className: 'sdp-toolbar' },
            h('div', { className: 'sdp-filters' },
              h('button', {
                type: 'button', className: 'sdp-filter' + (S.assetFilter === 'all' ? ' is-on' : ''),
                onClick: () => { S.assetFilter = 'all'; emit(); },
              }, T('assetsFilterAll') + ' ' + libCards.length),
              LIBRARY_KINDS.map((k) => h('button', {
                key: k, type: 'button', className: 'sdp-filter' + (S.assetFilter === k ? ' is-on' : ''),
                title: k === 'final' ? T('assetsFinalHint') : undefined,
                onClick: () => { S.assetFilter = k; emit(); },
              }, T(KIND_META[k].label) + ' ' + counts[k])),
            ),
            h('input', {
              className: 'sdp-search', value: S.assetSearch, placeholder: T('assetsSearch'),
              onChange: (e) => { S.assetSearch = e.target.value; emit(); },
            }),
          ),
          (S.assetFilter === 'all' ? libCards.length === 0 : cards.length === 0)
            ? h(Empty, {
              title: T('assetsNew'),
              hint: (S.assetFilter === 'all' && finalCount) ? T('assetsOnlyFinal') : T('assetsEmpty'),
            })
            : (list.length === 0
              ? h(Empty, { title: T('assetsFilterAll'), hint: T('assetsSearch') })
              : h('div', { className: 'sdp-asset-grid' }, list.map((a) => h(AssetCard, { key: a.id, project: p, asset: a, codes })))),
        ),
        h('div', { className: 'sdp-footnote' }, T('descAssets')),
      );
    }
    // ============================================================
    // 集级：分场剧本
    // ============================================================
    function ChapterBar(props) {
      const { project, ep } = props;
      const [openText, setOpenText] = useState(false);
      const chapter = chapterOf(project, ep);
      const chapters = project.novel ? project.novel.chapters : [];
      const loadChapter = (idx) => {
        const ch = chapters.find((c) => c.index === Number(idx));
        if (!ch) return;
        mutate((p) => {
          const e = p.episodes.find((x) => x.id === ep.id);
          if (!e) return;
          e.chapterIndex = ch.index;
          e.title = e.title || ch.title;
          if (!e.script.scenes.length) {
            e.script.scenes = [{ id: uid('sc'), heading: ch.title, body: ch.text, no: 1 }];
          }
        });
        toast(T('chapterLoaded'));
      };
      const split = () => {
        if (!chapter) return;
        const paras = str(chapter.text).split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean);
        const list = paras.length > 1 ? paras : [str(chapter.text).trim()];
        mutate((p) => {
          const e = p.episodes.find((x) => x.id === ep.id);
          if (!e) return;
          e.script.scenes = list.map((body, i) => ({
            id: uid('sc'),
            heading: chapter.title + (i ? ' · ' + (i + 1) : ''),
            body, no: i + 1,
          }));
        });
        toast(T('splitScenes') + ' · ' + list.length);
      };
      if (!chapter) {
        return h('div', { className: 'sdp-epbar' },
          h('span', null, T('noChapter') + ' · ' + T('chapterPickHint')),
          h('div', { className: 'sdp-epbar-actions' },
            chapters.length
              ? h(Select, {
                value: '', onChange: (v) => { if (v) loadChapter(v); },
                options: [{ value: '', label: T('pickChapter') }].concat(chapters.map((c) => ({ value: String(c.index), label: '第' + c.index + '章 ' + c.title }))),
              })
              : h(Btn, { tiny: true, onClick: () => { S.novelMode = null; S.modal = 'novel'; emit(); } }, T('novel')),
          ),
        );
      }
      return h('div', { className: 'sdp-epbar' },
        h('span', { className: 'sdp-chapterpill' }, TF('episodeChapter', { n: ep.chapterIndex }) + ' ' + chapter.title),
        h('span', null, String(chapter.text.length) + ' ' + T('chars')),
        h('div', { className: 'sdp-epbar-actions' },
          h(Btn, { tiny: true, onClick: () => setOpenText(!openText) }, openText ? T('hideChapter') : T('viewChapter')),
          h(ArmBtn, {
            tiny: true, onClick: split, title: T('splitScenes'), confirm: T('splitConfirm'), confirmShort: '✓ ' + T('splitScenes'),
          }, T('splitScenes')),
        ),
        openText ? h('div', { className: 'sdp-chaptertext' }, chapter.text) : null,
      );
    }

    /**
     * 剧本里这一集的原文（`## 第N集` 到下一个 `## ` 之前），含集标题那一行。
     * 口径与宿主 episodeNo 一致：有 chapterIndex 用章号，否则用集在列表里的序号。
     */
    // Standalone client mirror of screenplay.js. Parity checked in test-client.
    function episodeNumber(label) {
      const digits = label.normalize('NFKC').replace(/[〇两零一二三四五六七八九]/g,
        c => c === '〇' ? '0' : c === '两' ? '2' : String('零一二三四五六七八九'.indexOf(c)));
      if (/^\d+$/.test(digits)) return Number(digits);
      const m = digits.match(/^(?:([1-9])百)?0?(?:([1-9]?)十)?(\d)?$/);
      if (!m) return null;
      return Number(m[1] || 0) * 100 + (m[2] === undefined ? 0 : Number(m[2] || 1) * 10) + Number(m[3] || 0);
    }
    function scriptMaterial(project, ep, options = {}) {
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

    function mainSceneImage(project, asset, reservedId) {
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

    function SpaceChoice({ project, scene, disabled, onChange }) {
      const {choices, auto, chosen, primary, parent} = spaceChoices(project, scene);
      const en = hostLang() === 'en';
      const label = en ? 'Scene guide' : '场景辅助图';
      const name = x => x.card.name.startsWith(x.parent.name) ? x.card.name : x.parent.name + ' · ' + x.card.name;
      const missing = scene.spaceRefId && scene.spaceRefId !== 'off' && !chosen;
      return h('div',{className:'sdp-space-choice'},
        primary && h('span', {style:{flexBasis:'100%'}},
          (en?'Main scene · ':'主场景 · ') + (primary === parent ? parent.name + (en?' (master)':'（主卡）') : name({parent,card:primary}))),
        chosen && h('img',{src:chosen.card.imageUrl || fileUrl(project.id,chosen.card.imageFile), alt:name(chosen),loading:'lazy'}),
        h('label',null,label,
          h('select',{ value:scene.spaceRefId || '', disabled, onChange:e=>onChange(e.target.value), 'aria-label':label },
            h('option',{value:''},(en?'Auto · ':'自动 · ') + (auto ? name(auto) : en?'No match':'未匹配')),
            h('option',{value:'off'},en?'Off':'不使用'),
            missing && h('option',{value:scene.spaceRefId, disabled:true},en?'Unavailable, select again':'图片失效，请重选'),
            choices.map(x=>h('option',{key:x.card.id,value:x.card.id},name(x))))),
        h('span',null,chosen ? (en?'One extra image per new shot. Vision models also see it during planning.':'新分镜每段多挂 1 张图，支持识图的模型拆镜时也会看图。')
          : scene.spaceRefId === 'off' ? (en?'Disabled for this scene':'本场已关闭')
          : choices.length ? (en?'Select a scene variant':'请手选对应场景的变种图')
          : (en?'Add an image to a scene variant first':'请先在场景资产的变种卡中生成或上传图片')) );
    }

    function insertScene(ep, draft, position) {
      const scenes=ep.script.scenes;
      const i=position==='end' ? scenes.length : scenes.findIndex(s=>s.id===position.slice(2));
      if (i<0) return null;
      const row={id:uid('sc'),heading:str(draft.heading).trim(),body:str(draft.body).trim(),
        sceneAssetId:draft.sceneAssetId || '',spaceRefId:draft.spaceRefId || ''};
      scenes.splice(i+(position.startsWith('a:')?1:0),0,row);
      scenes.forEach((s,n)=>{s.no=n+1;});
      return row;
    }
    function SceneBinding({project,scene,onChange}) {
      const t=uiText;
      const cards=project.assets.filter(a=>a.kind==='scene' && a.name);
      return h(Field,{label:t('关联场景资产','Scene asset')},h(Select,{value:scene.sceneAssetId || '',onChange,
        options:[{value:'',label:t('自动匹配场景','Match by heading')},
          ...(scene.sceneAssetId && !cards.some(a=>a.id===scene.sceneAssetId)?[{value:scene.sceneAssetId,label:t('场景已失效，请重选','Unavailable, select again')}]:[]),
          ...cards.map(a=>({value:a.id,label:a.name}))]}));
    }
    function NewSceneModal({project,ep}) {
      const t=uiText;
      const [draft,setDraft]=useState({heading:'',body:''});
      const [pos,setPos]=useState(S.scenePosition || 'end');
      const [saving,setSaving]=useState(false);
      const options=[{value:'end',label:t('在最后一场之后','End of episode')}];
      ep.script.scenes.forEach((s,i)=>{
        const name=(i+1)+' · '+s.heading;
        options.push({value:'b:'+s.id,label:t('之前 · ','Before · ')+name},{value:'a:'+s.id,label:t('之后 · ','After · ')+name});
      });
      const add=async()=>{
        if (saving || S.modal!=='newScene' || !draft.body.trim()) return;
        setSaving(true);
        try {
          await flush();
          if (S.modal!=='newScene' || currentEpisode()!==ep || S.project!==project) return;
          if (!options.some(o=>o.value===pos)) { toast(t('插入位置已变更','Position changed')); return; }
          let row;
          mutate(()=>{row=insertScene(ep,draft,pos);});
          closeExtra();
          setTimeout(()=>document.getElementById?.('sdp-scene-'+row.id)?.scrollIntoView?.({block:'center'}),80);
          await flush();
        } catch(e) {toast(String(e.message || e));}
        finally {setSaving(false);}
      };
      return h(Modal,{title:t('新增分场剧本','Add scene'),onClose:closeExtra},
        h(Field,{label:t('所属集数','Episode')},ep.title || String(project.episodes.indexOf(ep)+1)),
        h(Field,{label:t('插入位置','Insert at')},h(Select,{value:pos,options,onChange:setPos})),
        h(Field,{label:t('分场标题','Heading')},h(TextInput,{value:draft.heading,placeholder:T('scriptHeadingPh'),onChange:heading=>setDraft({...draft,heading})})),
        h(SceneBinding,{project,scene:draft,onChange:sceneAssetId=>setDraft({...draft,sceneAssetId,spaceRefId:''})}),
        h(SpaceChoice,{project,scene:draft,onChange:spaceRefId=>setDraft({...draft,spaceRefId})}),
        h(Field,{label:t('分场剧本正文（必填）','Scene body (required)')},h(TextArea,{rows:7,value:draft.body,placeholder:T('scriptBodyPh'),onChange:body=>setDraft({...draft,body})})),
        h('div',{className:'sdp-toolbar'},h(Btn,{onClick:closeExtra},t('取消','Cancel')),
          h(Btn,{variant:'primary',disabled:saving || !draft.body.trim(),onClick:add},t('确认新增','Add scene'))));
    }
    function ScriptStage(props) {
      const { project, ep } = props;
      const h3Job = arr(S.jobs).find((j) => j.kind === 'h3' && j.status === 'running'
        && j.projectId === project.id && (!j.episodeId || j.episodeId === ep.id));
      const [confirmShots,setConfirmShots]=useState('');
      const [starting,setStarting]=useState(false);
      const covered=new Set(ep.shots.map(s=>s.sceneId));
      const missing=ep.script.scenes.filter(s=>!covered.has(s.id));
      const videos=ep.shots.filter(s=>s.videoFile).length;
      const newScene = id => { S.scenePosition=id?'a:'+id:'end'; S.modal='newScene'; emit(); };
      const genJob = arr(S.jobs).find((j) => j.kind === 'autofill' && j.status === 'running'
        && j.projectId === project.id && (!j.episodeId || j.episodeId === ep.id));
      const allBusy=starting || !!genJob || !!h3Job || arr(S.jobs).some(j=>j.projectId===project.id &&
        j.episodeId===ep.id && j.status==='running' && ['shots','video'].includes(j.kind));
      const batchJob=genJob?.targetId==='episodeShots' ? genJob : null;
      const [details,setDetails]=useState(null);
      const t=uiText;
      const tasks=arr(S.jobs).filter(j=>j.projectId===project.id && j.episodeId===ep.id && (j.targetId==='episodeShots'||j.kind==='shots'));
      const last=batchJob || tasks.find(j=>j.targetId==='episodeShots');
      const report=last?.report;
      const showDetails=async (scene,job)=>{
        try {
          if (scene) await flush();
          const data=scene ? await api('previewSceneShots',{projectId:project.id,episodeId:ep.id,sceneId:scene.id})
            : await api('shotTaskDetails',{projectId:project.id,jobId:job.id});
          if (S.project?.id===project.id && currentEpisode()?.id===ep.id) setDetails({data,job,scene});
        } catch(e) {toast(String(e.message || e));}
      };
      const stop=async()=>{
        try {
          await api('stopEpisodeShots',{projectId:project.id,jobId:batchJob.id});
          batchJob.stopRequested=true; emit();
        } catch(e) {toast(String(e.message || e));}
      };
      const pre=text=>h('pre',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:'12px',maxHeight:'45vh',overflow:'auto'}},text);
      const panel=details && h(Modal,{wide:true,title:details.scene?t('预览分镜生成请求','Preview shot request'):t('分镜任务详情','Shot generation details'),
        onClose:()=>setDetails(null)},
        details.scene ? h('div',null,
          h('p',null,details.scene.heading+' · '+(details.data.primary||'—')+' · '+t('辅助图 ','Guide ')+(details.data.guide||'—')),
          pre('System\n'+details.data.system+'\n\nUser\n'+details.data.prompt+'\n\n'+JSON.stringify({image:details.data.imageName,maxTokens:details.data.maxTokens,temperature:details.data.temperature})))
        : h('div',null,
          h('div',{className:'sdp-toolbar'},
            h(Btn,{tiny:true,onClick:()=>showDetails(null,details.job)},t('刷新详情','Refresh')),
            tasks.length>1 && h(Select,{value:details.job.id,onChange:id=>showDetails(null,tasks.find(j=>j.id===id)),
              options:tasks.map(j=>({value:j.id,label:new Date(j.startedAt).toLocaleTimeString()+' · '+(j.kind==='shots'?t('单场','Scene'):t('批量','Batch'))+' · '+j.message}))})),
          details.data.error && h('div',{className:'sdp-warnbox'},details.data.error),
          details.data.report && details.data.status!=='running' && h('div',{className:'sdp-toolbar'},
            details.data.report.failed.length>0 && h(ArmBtn,{disabled:allBusy,confirm:t('使用原生成方式','Use original mode'),confirmShort:t('确认重试','Confirm retry'),
              onClick:()=>{setDetails(null);startAll(details.data.report.replace,details.data.report.failed.map(f=>f.id));}},t('重试此任务失败场次','Retry failed scenes')),
            details.data.report.remaining.length>0 && h(ArmBtn,{disabled:allBusy,confirm:t('使用原生成方式','Use original mode'),confirmShort:t('确认继续','Confirm resume'),
              onClick:()=>{setDetails(null);startAll(details.data.report.replace,details.data.report.remaining);}},t('继续此任务剩余场次','Resume remaining scenes'))),
          details.data.report?.replace && h('div',{className:'sdp-hint'},t('此任务为替换模式，重试或继续会替换成功场次的当前分镜和视频绑定。','Replace mode overwrites the current shots and video links of successful scenes.')),
          arr(details.data.traces).map((x,i)=>h('details',{key:i,open:!!x.failedAt,style:{padding:'10px 0'}},
            h('summary',{style:{cursor:'pointer'}},(x.heading||x.sceneId)+' · '+x.phase+' · '+((x.ms??(Date.now()-x.started))/1000).toFixed(1)+'s · '+t('重试 ','Retries ')+Math.max(0,x.calls.length-1)),
            h('p',null,[x.failedAt,x.primary,x.guide,...x.fixes,...x.errors].filter(Boolean).join(' · ')),
            x.calls.map((call,k)=>h('details',{key:k},h('summary',{style:{cursor:'pointer'}},t('请求 ','Request ')+(k+1)+' · '+(call.ms??'…')+' ms'),
              pre('System\n'+call.system+'\n\nUser\n'+call.prompt+'\n\n'+JSON.stringify({image:call.usedImage?x.imageName:'',maxTokens:call.maxTokens,temperature:call.temperature})+'\n\n'+t('原始返回','Raw response')+'\n'+(call.raw||'')+'\n'+(call.error||''))))))));
      const startAll=async (replace,sceneIds)=>{
        if (allBusy) return;
        setStarting(true);
        try {
          await flush();
          if (S.project!==project || currentEpisode()!==ep) return;
          await runJob('episodeShots',{projectId:project.id,episodeId:ep.id,baseRev:S.rev,replace,sceneIds});
          setConfirmShots('');
          toast(T('sceneShotsQueued'));
        } catch(e) {toast(String(e.message || e));}
        finally {setStarting(false);}
      };
      const openGen = () => {
        S.genTabScript = 'source';
        S.modal = 'scriptGen';
        emit();
      };
      const h3Ready = !!(S.h3Info && S.h3Info.model && S.h3Info.skill);
      useEffect(() => {
        if (S.h3Info) return undefined;
        let alive = true;
        api('h3Info').then((r) => {
          if (!alive) return;
          S.h3Info = r;
          emit();
        }).catch((e) => {
          if (!alive) return;
          S.h3Info = { model: false, skill: false, error: String((e && e.message) || e) };
          emit();
        });
        return () => { alive = false; };
      }, []);
      const startH3 = async () => {
        try {
          await runJob('h3Generate', { projectId: project.id, episodeId: ep.id });
          toast(T('h3StartedOne'));
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      // 0.41：场头「生成分镜」——只跑这一场，每段可含多个镜头。
      const sceneShotJob = (sceneId) => arr(S.jobs).find((j) => j.kind === 'shots'
        && j.targetId === sceneId && j.status === 'running') || null;
      const genShots = async (scene) => {
        // 不用页面里缓存的 h3Info / hostVersion 做前置判断（那可能是几小时前 boot 时拿到的旧状态）：
        // 直接让宿主判断能不能跑，缺模型 / 旧宿主由宿主和 api() 的报错来说。
        try {
          await runJob('sceneShots', { projectId: project.id, episodeId: ep.id, sceneId: scene.id });
          toast(T('sceneShotsQueued'));
        } catch (e) {
          const msg = String((e && e.message) || e);
          toast(/未知操作/.test(msg) ? T('hostOldSceneShots') : msg);
        }
      };
      const setBody = (id, v) => mutate((p) => {
        const e = p.episodes.find((x) => x.id === ep.id);
        const s = e && e.script.scenes.find((y) => y.id === id);
        if (s) s.body = v;
      });
      const setHeading = (id, v) => mutate((p) => {
        const e = p.episodes.find((x) => x.id === ep.id);
        const s = e && e.script.scenes.find((y) => y.id === id);
        if (s) s.heading = v;
      });
      const del = (id) => mutate((p) => {
        const e = p.episodes.find((x) => x.id === ep.id);
        if (!e) return;
        e.script.scenes = e.script.scenes.filter((y) => y.id !== id);
        e.shots.forEach((s) => { if (s.sceneId === id) s.sceneId = ''; });
      });
      const move = (id, dir) => mutate((p) => {
        const e = p.episodes.find((x) => x.id === ep.id);
        const i = e ? e.script.scenes.findIndex((y) => y.id === id) : -1;
        if (i >= 0) moveIn(e.script.scenes, i, dir);
      });
      return h('div', null,
        h3Job ? h('div', { className: 'sdp-warnbox' }, TF('h3JobRunning', {
          p: Math.round(num(h3Job.progress, 0) * 100), msg: h3Job.message || '',
        })) : null,
        panel,
        confirmShots===ep.id && h(Modal,{title:uiText('一键生成所有分镜','Generate all shots'),onClose:()=>setConfirmShots('')},
          h('p',null,ep.title+' · '+ep.script.scenes.length+uiText(' 场，已有 ',' scenes, ')+ep.shots.length+uiText(' 段分镜',' existing segments')),
          h('div',{className:'sdp-warnbox'},uiText('逐场替换成功场次的分镜，可能移除原有的 '+videos+' 个视频绑定。失败场次和未关联段保留。只生成分镜文字。','Successful scenes replace their old shots and video links. Failed scenes and unassigned shots stay intact.')),
          h('div',{className:'sdp-toolbar'},
            h(Btn,{disabled:allBusy,onClick:()=>setConfirmShots('')},T('cancel')),
            h(Btn,{disabled:allBusy || !missing.length,variant:'primary',onClick:()=>startAll(false)},uiText('只补缺少分镜的场次 · ','Fill missing scenes · ')+missing.length),
            h(Btn,{disabled:allBusy,onClick:()=>startAll(true)},uiText('确认重新生成全部','Replace all shots')))),
        tasks.length>0 && h('div',{className:'sdp-toolbar'},
          report && h('span',null,(report.stopped?t('已停止 · ','Stopped · '):'')+t('已保存 ','Saved ')+report.saved+'/'+report.total+t(' 场 · 失败 ',' scenes · Failed ')+report.failed.length+t(' · 待处理 ',' · Pending ')+report.remaining.length),
          h(Btn,{tiny:true,onClick:()=>showDetails(null,tasks[0])},t('分镜任务详情','Shot details')),
          batchJob && h(Btn,{tiny:true,disabled:batchJob.stopRequested,onClick:stop},batchJob.stopRequested?t('当前场结束后停止','Stopping after scene'):t('停止生成','Stop')),
          !batchJob && report?.failed.length>0 && h(ArmBtn,{tiny:true,disabled:allBusy,onClick:()=>startAll(report.replace,report.failed.map(f=>f.id)),confirmShort:t('确认重试失败场次','Confirm retry'),confirm:t('成功后替换对应场次','Replace on success')},t('一键重试失败场次','Retry failed scenes')),
          !batchJob && report?.remaining.length>0 && h(ArmBtn,{tiny:true,disabled:allBusy,onClick:()=>startAll(report.replace,report.remaining),confirmShort:t('确认继续','Confirm resume'),confirm:t('沿用上次生成方式','Use previous mode')},t('继续未完成场次','Resume remaining'))),
        !batchJob && report?.replace && (report.failed.length>0 || report.remaining.length>0) && h('div',{className:'sdp-hint'},t('重试或继续沿用替换模式，仅成功场次替换当前分镜和视频绑定。','Retry and resume replace current shots and video links only on success.')),
        !batchJob && report?.failed.map(f=>h('div',{key:f.id,className:'sdp-warnbox'},(f.heading||f.no)+' · '+f.error)),
        !batchJob && last?.error && !report?.failed.length && h('div',{className:'sdp-warnbox'},last.error),
        batchJob ? h('div',{className:'sdp-warnbox'},uiText('正在生成分镜 · ','Generating shots · ')+batchJob.message)
          : genJob ? h('div', { className: 'sdp-warnbox' }, TF('scriptRunning', { msg: genJob.message || '' })) : null,
        h(ChapterBar, { project, ep }),
        h(Card, {
          title: T('stageScript'), sub: T('scriptHint'),
          actions: h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
            h3Ready ? h(ArmBtn, {
              tiny: true, disabled: allBusy, onClick: startH3,
              title: T('h3EpisodeBtn'), confirm: T('h3EpisodeConfirm'), confirmShort: '✓ ' + T('h3EpisodeBtn'),
            }, T('h3EpisodeBtn')) : null,
            h(Btn, {
              tiny:true, disabled:!!genJob || !!h3Job, onClick:()=>newScene(),
            },uiText('＋新增分场剧本','+ Add scene')),
            h(Btn, {
              tiny: true, variant: ep.script.scenes.length ? undefined : 'primary',
              disabled: !!genJob, onClick: openGen,
            }, T('scriptGen')),
            h(Btn,{tiny:true,variant:'primary',disabled:allBusy || !ep.script.scenes.length,
              title:uiText('按本集分场顺序生成分镜文字，不生成视频','Generate text for this episode, without video'),
              onClick:()=>ep.shots.length ? setConfirmShots(ep.id) : startAll(false)},
              batchJob ? uiText('分镜生成中…','Generating…') : uiText('一键生成所有分镜','Generate all shots')),
          ),
        },
          ep.script.scenes.length === 0
            ? h(Empty, { title: T('scriptEmptyTitle'), hint: T('scriptEmpty') })
            : h('div', { className: 'sdp-scenes' }, ep.script.scenes.map((s, i) => {
              const shotJob = sceneShotJob(s.id);
              const latest=tasks.find(j=>j.targetId===s.id || j.report?.savedIds?.includes(s.id));
              const failed=latest?.kind==='shots' && latest.status==='failed' && latest.error;
              const mine = arr(ep.shots).filter((x) => x.sceneId === s.id);
              const pct = shotJob ? Math.max(1, Math.round(num(shotJob.progress, 0) * 100)) : 0;
              const shotsLabel = shotJob ? TF('sceneShotsRunning', { p: pct }) : T('sceneShots');
              // 这一场已经有分镜时先上二次确认：再点一次才用新结果替换，避免误点把改好的段冲掉。
              const shotsBtn = shotJob
                ? h(Btn, { tiny: true, disabled: true, title: shotsLabel }, shotsLabel)
                : mine.length
                  ? h(ArmBtn, {
                    tiny: true, disabled:!!batchJob || starting, onClick: () => genShots(s), title: T('sceneShotsHint'),
                    confirm: T('sceneShotsReplaceConfirm'), confirmShort: TF('sceneShotsReplaceShort', { n: mine.length }),
                  }, T('sceneShots'))
                  : h(Btn, { tiny: true, disabled:!!batchJob || starting, onClick: () => genShots(s), title: T('sceneShotsHint') }, T('sceneShots'));
              return h('div', { className: 'sdp-scene', key: s.id, id:'sdp-scene-'+s.id },
                h('div', { className: 'sdp-scene-head' },
                  h('span', { className: 'sdp-scene-no' }, T('scriptScene') + ' ' + String(i + 1).padStart(2, '0')),
                  h(TextInput, { value: s.heading, placeholder: T('scriptHeadingPh'), onChange: (v) => setHeading(s.id, v) }),
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: '2px' } },
                    h(Btn,{tiny:true,onClick:()=>showDetails(s)},t('预览分镜请求','Preview request')),
                    shotsBtn,
                    h(Btn,{tiny:true,disabled:!!genJob || !!h3Job,onClick:()=>newScene(s.id)},uiText('在此后新增','Insert after')),
                    h(MoveBtns, { first: i === 0, last: i === ep.script.scenes.length - 1, onUp: () => move(s.id, -1), onDown: () => move(s.id, 1) }),
                    h(DeleteBtn, { onDelete: () => del(s.id) }),
                  ),
                ),
                failed && h('div',{className:'sdp-warnbox'},
                  h('div',null,t('上次单场生成失败 · ','Last attempt failed · ')+failed),
                  h(Btn,{tiny:true,onClick:()=>showDetails(null,latest)},t('查看本场失败详情','Inspect failed attempt'))),
                h(TextArea, { value: s.body, rows: 4, placeholder: T('scriptBodyPh'), onChange: (v) => setBody(s.id, v) }),
                !shotJob && !genJob && h(SceneBinding,{project,scene:s,onChange:id=>mutate(()=>{s.sceneAssetId=id;s.spaceRefId='';})}),
                h(SpaceChoice, {project, scene:s, disabled:!!shotJob || !!genJob, onChange:value=>mutate(p=>{
                  const episode = p.episodes.find(x=>x.id === ep.id);
                  const row = episode && episode.script.scenes.find(y=>y.id === s.id);
                  if (row) row.spaceRefId = value;
                })}),
                h('div', { className: 'sdp-scene-foot' },
                  h('span', null, String(str(s.body).replace(/\s+/g, '').length) + ' ' + T('chars')
                    + (mine.length ? ' · ' + TF('sceneShotsCount', { n: mine.length }) : '')),
                  h('span', null, T('scriptEstimate')),
                ),
              );
            })),
        ),
      );
    }

    // ============================================================
    // 集级：分镜段（段参数 + 参考提示词 + 参考图 / 参考音色）
    // ============================================================
    /**
     * 分镜段「参考图」的变体选择浮层（0.26.0）：带变体的主卡（场景 / 道具 / 角色）点开后，
     * 选「主体本身」或它的一张变体卡；同一个主体在参考图里只占一格，换图不挪位置。
     * 浮层贴着 chip 用 fixed 定位，点外面 / Esc / 「完成」关闭，不挡分镜页其它区域。
     */
    function RefVariantPicker(props) {
      const { project, parent, refIds, rect, onChoose, onClose, onManage } = props;
      const boxRef = useRef(null);
      const variants = cardVariants(project, parent.id);
      useEffect(() => {
        // fixed 的参照不一定是视口（浮层落在带 filter / transform 的容器里会整体偏移）：
        // 量一次「实际位置 - 写的 left/top」，把偏移减掉，再按真实高度决定贴上还是翻下。
        const el = boxRef.current;
        if (!el || !rect) return;
        const vw = (typeof window !== 'undefined' && window.innerWidth) || 1024;
        const vh = (typeof window !== 'undefined' && window.innerHeight) || 768;
        const box = el.getBoundingClientRect();
        const w = box.width || 340;
        const h = box.height || 0;
        const offX = box.left - (parseFloat(el.style.left) || 0);
        const offY = box.top - (parseFloat(el.style.top) || 0);
        const left = Math.max(12, Math.min(rect.left, vw - w - 12));
        let top = rect.bottom + 8;
        if (top + h > vh - 12 && rect.top - h - 8 >= 12) top = rect.top - h - 8;
        top = Math.max(12, Math.min(top, Math.max(12, vh - h - 12)));
        el.style.left = Math.round(left - offX) + 'px';
        el.style.top = Math.round(top - offY) + 'px';
      }, [parent.id, variants.length]);
      useEffect(() => {
        const onDown = (e) => {
          const t = e.target;
          // 点浮层本身或某个 chip（换一个主体）都不关，chip 自己会把浮层切过去 / 关掉。
          if (t && t.closest && (t.closest('.sdp-refpop') || t.closest('.sdp-refchip'))) return;
          onClose();
        };
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        document.addEventListener('pointerdown', onDown, true);
        document.addEventListener('keydown', onKey);
        return () => {
          document.removeEventListener('pointerdown', onDown, true);
          document.removeEventListener('keydown', onKey);
        };
      }, [parent.id]);
      const codes = assetCodeMap(project.assets);
      const selectedId = refIds.indexOf(parent.id) >= 0 ? parent.id
        : ((variants.find((v) => refIds.indexOf(v.id) >= 0) || {}).id || '');
      const row = (asset, note) => {
        const on = selectedId === asset.id;
        const src = asset.imageUrl || fileUrl(project.id, asset.imageFile);
        const meta = [codes[asset.id] || '', note, src ? '' : T('shotsRefNoImage')].filter(Boolean).join(' · ');
        return h('button', {
          key: asset.id, type: 'button', role: 'option', 'aria-selected': on,
          className: 'sdp-refrow' + (on ? ' is-on' : ''),
          title: refAssetLabel(project, asset),
          onClick: () => onChoose(on ? '' : asset.id),
        },
          h('span', { className: 'sdp-refrow-thumb' }, src ? h('img', { src, alt: '', loading: 'lazy' }) : '＋'),
          h('span', { className: 'sdp-refrow-main' },
            h('span', { className: 'sdp-refrow-name' }, refAssetLabel(project, asset) || T('assetKindOther')),
            meta ? h('span', { className: 'sdp-refrow-meta' }, meta) : null,
          ),
          h('span', { className: 'sdp-refrow-check', 'aria-hidden': 'true' }, on ? '✓' : ''),
        );
      };
      const name = assetTitle(project, parent);
      return h('div', {
        className: 'sdp-refpop', role: 'dialog', ref: boxRef,
        'aria-label': TF('shotsRefVariantPick', { name }),
        style: refPickStyle(rect),
      },
        h('div', { className: 'sdp-refpop-head' },
          h('div', { className: 'sdp-refpop-title' }, TF('shotsRefVariantPick', { name })),
          h('div', { className: 'sdp-refpop-sub' }, T('shotsRefVariantSub')),
        ),
        h('div', { className: 'sdp-refpop-list' },
          row(parent, T('shotsRefVariantMain')),
          variants.map((v) => row(v, '')),
          variants.length ? null : h('div', { className: 'sdp-refpop-empty' },
            h('b', null, T('shotsRefVariantEmpty')),
            h('div', null, T('shotsRefVariantEmptyHint')),
          ),
        ),
        h('div', { className: 'sdp-refpop-foot' },
          h(Btn, { tiny: true, onClick: onManage }, T('shotsRefVariantManage')),
          h(Btn, { tiny: true, onClick: onClose }, T('shotsRefVariantDone')),
        ),
      );
    }

    function shotEditKey(s) {
      return JSON.stringify([shotPromptText(s),s.duration,s.aspect,s.resolution,shotRefIds(s),s.spaceRefId,shotVoiceIds(s),s.voiceSpeakers||{}]);
    }
    function RequestPreview({data,project,close}) {
      return h('section',{className:'sdp-translate',style:{padding:'12px',overflowWrap:'anywhere'}},
        h('div',{className:'sdp-translate-head'},h('b',null,'提交前预览 · '+data.mode+' / '+data.protocol),
          h(Btn,{tiny:true,onClick:()=>copyText(data.prompt)},T('copy')),h(Btn,{tiny:true,onClick:close},T('close'))),
        h('div',null,data.duration+' 秒 · '+data.aspect+' · '+data.resolution+' · '+data.prompt.length+' 字符'),
        data.warnings.map((w,i)=>h('p',{key:i,style:{color:'var(--sdp-warn-label)'}},w)),
        h('div',{style:{display:'flex',flexWrap:'wrap',gap:'10px',margin:'10px 0'}},data.pictures.map(pic=>{
          const a=project.assets.find(x=>x.id===pic.id);
          return h('div',{key:pic.id,style:{maxWidth:'125px'}},
            a?.imageFile?h('img',{alt:a.name,src:fileUrl(project.id,a.imageFile),style:{width:'100%',height:'72px',objectFit:'contain'}}):null,
            h('div',null,'图 '+pic.number+' · '+pic.name),h('small',null,pic.role));
        })),
        data.voices.map(v=>h('div',{key:v.id},'Audio '+v.number+' · '+v.name+' → '+(v.speaker||'未指定')+(v.seconds?' · '+v.seconds+'s':''))),
        data.cuts.map(c=>h('p',{key:c.no},'镜头 '+c.no+' · '+(c.at||0)+' 秒'+(c.entry||c.exit?'　'+c.entry+' → '+c.exit:''))),
        data.events.map((e,i)=>h('div',{key:i},'镜头 '+e.shot+' · '+(e.id||'未编号')+(e.voiceover?' 画外音':'')+'　'+e.line)),
        h('div',{className:'sdp-translate-body',style:{whiteSpace:'pre-wrap',maxHeight:'360px',overflow:'auto'}},data.prompt),
        h('small',null,'显示插件发往接口的正文与附件顺序，不含桥接服务后续处理。'));
    }
    function ShotCard(props) {
      const { project, ep, shot, index, total } = props;
      // 主区只渲染选中的这一段；切换段时按 key 重新挂载。
      const [translated, setTranslated] = useState('');
      const [translatedFor, setTranslatedFor] = useState('');
      const [transTarget, setTransTarget] = useState('en');
      const [translatedTarget, setTranslatedTarget] = useState('en');
      const [translating, setTranslating] = useState(false);
      // 「AI 优化」：和翻译一样只出预览，点「应用」才写回 videoPrompt（0.31）。
      const [optimized, setOptimized] = useState('');
      const [changes,setChanges]=useState([]);
      const [preview,setPreview]=useState(null);
      const [checking,setChecking]=useState(false);
      const editKey=shotEditKey(shot);
      const requestKey=JSON.stringify([editKey,project.brief.aspect,project.bible.styleAnchor,S.settings?.video?.protocol,project.assets.map(a=>[a.id,a.imageFile,a.audioFile,a.h3Role,a.name])]);
      const checkRequest=async()=>{
        setChecking(true);
        try{
          await flush();
          const data=await api('previewShotRequest',{projectId:project.id,episodeId:ep.id,shotId:shot.id});
          setPreview({key:requestKey,data});
        }catch(e){setPreview(null);toast(String(e.message||e));}
        finally{setChecking(false);}
      };
      const [optimizedFor, setOptimizedFor] = useState('');
      const [optimizing, setOptimizing] = useState(false);
      // 切到别的段 / 关掉面板时把参考图浮层收掉，不要留在下一次切回来时又自己弹出来。
      useEffect(() => () => {
        if (S.refPick && S.refPick.shotId === shot.id) S.refPick = { shotId: '', parentId: '', rect: null };
      }, [shot.id]);
      const voiceIds = shotVoiceIds(shot);
      // 已选但还没图的参考主体也要显示：H3 生成的段会先把图槽按顺序挂上，
      // 等资产库出图后才能生成视频（宿主会拦住缺图，避免 <Picture N> 错位）。
      // 变体卡不单独占一格：它跟主卡合成一个「主体」，点主卡 chip 在浮层里选主体 / 变体。
      const allRefs = shotRefIds(shot);
      const space = project.assets.find(a => a.id === shot.spaceRefId && allRefs.includes(a.id));
      const refIds = space ? allRefs.filter(id => id !== space.id) : allRefs;
      const limit = MAX_SHOT_REFS - (space ? 1 : 0);
      const writeRefs = (s,p,next) => setShotRefs(s,p,space ? next.concat(space.id) : next);
      const refCards = project.assets.filter((a) => {
        if (a.kind === 'voice' || isVariantAsset(a)) return false;
        if (a.imageFile || a.imageUrl || refIds.indexOf(a.id) >= 0) return true;
        return cardVariants(project, a.id).some((v) => v.imageFile || v.imageUrl || refIds.indexOf(v.id) >= 0);
      });
      const pick = S.refPick && S.refPick.shotId === shot.id ? S.refPick : null;
      const pickParent = pick ? project.assets.find((a) => a.id === pick.parentId) || null : null;
      const voiceAssets = project.assets.filter((a) => a.kind === 'voice');
      // 分镜提示词只有一条正文：videoPrompt。
      const promptText = shotPromptText(shot);
      const activeText = promptText;
      const voiced = /<d>[\s\S]*?<\/d>/i.test(promptText);
      const stale = !!translated && (translatedFor !== activeText || translatedTarget !== transTarget);
      const optStale = !!optimized && optimizedFor !== editKey;
      const shotIn = (p) => {
        const e = p.episodes.find((x) => x.id === ep.id);
        return e ? e.shots.find((y) => y.id === shot.id) || null : null;
      };
      const set = (k, v) => mutate((p) => {
        const s = shotIn(p);
        if (s) s[k] = v;
      });
      const move = (dir) => mutate((p) => {
        const e = p.episodes.find((x) => x.id === ep.id);
        const i = e ? e.shots.findIndex((y) => y.id === shot.id) : -1;
        if (i >= 0) moveIn(e.shots, i, dir);
      });
      const del = () => mutate((p) => {
        const e = p.episodes.find((x) => x.id === ep.id);
        if (!e) return;
        e.shots = e.shots.filter((y) => y.id !== shot.id);
        e.clips.forEach((c) => { c.shotIds = arr(c.shotIds).filter((id) => id !== shot.id); });
      });
      const toggleRef = (id) => {
        if (refIds.indexOf(id) >= 0) {
          const next = refIds.filter((x) => x !== id);
          mutate((p) => {
            const s = shotIn(p);
            if (s) writeRefs(s, p, next);
          });
          return;
        }
        if (refIds.length >= limit) { toast(T('shotsRefFull')); return; }
        const next = refIds.concat(id);
        mutate((p) => {
          const s = shotIn(p);
          if (s) writeRefs(s, p, next);
        });
      };
      /** 在浮层里给某个主体选参考图：chosenId 为空即取消；换图保持原来的 <Picture N> 位置。 */
      const chooseSubjectRef = (card, chosenId) => {
        const group = refGroup(project, card);
        if (space && chosenId === space.id) { toast(hostLang()==='en'?'Already attached as scene guide':'已作为场景辅助图挂载'); return; }
        const next = nextRefIds(refIds, group.ids, chosenId, limit);
        if (!next) { toast(T('shotsRefFull')); return; }
        mutate((p) => {
          const s = shotIn(p);
          if (s) writeRefs(s, p, next);
        });
        S.refPick = { shotId: '', parentId: '', rect: null };
        emit();
      };
      const openRefPick = (card, ev) => {
        const r = ev.currentTarget.getBoundingClientRect();
        S.refPick = {
          shotId: shot.id, parentId: card.id,
          rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
        };
        emit();
      };
      const closeRefPick = () => {
        S.refPick = { shotId: '', parentId: '', rect: null };
        emit();
      };
      const toggleVoice = (id) => {
        if (voiceIds.indexOf(id) >= 0) {
          const next = voiceIds.filter((x) => x !== id);
          mutate((p) => {
            const s = shotIn(p);
            if (s) setShotVoices(s, next);
          });
          return;
        }
        const card = project.assets.find((a) => a.id === id);
        if (!card || !card.audioFile) { toast(T('shotsVoiceNoSample')); return; }
        if (voiceIds.length >= MAX_SHOT_VOICES) { toast(T('shotsRefVoiceFull')); return; }
        const next = voiceIds.concat(id);
        mutate((p) => {
          const s = shotIn(p);
          if (s) setShotVoices(s, next);
        });
      };
      const translate = async () => {
        const text = activeText.trim();
        if (!text) { toast(T('shotsPromptEmpty')); return; }
        setTranslating(true);
        try {
          const r = await api('translatePrompt', { text, target: transTarget });
          setTranslated(str(r.text));
          setTranslatedFor(text);
          setTranslatedTarget(transTarget);
        } catch (e) {
          toast(String((e && e.message) || e));
        } finally {
          setTranslating(false);
        }
      };
      const optimize = async () => {
        const text = activeText.trim();
        if (!text) { toast(T('shotsOptimizeEmpty')); return; }
        setOptimizing(true);
        try {
          await flush();
          const r = await api('optimizePrompt', { text, projectId: project.id, episodeId: ep.id, shotId: shot.id });
          setOptimized(str(r.text));
          setOptimizedFor(editKey);
          setChanges(r.changes||[]);
        } catch (e) {
          toast(String((e && e.message) || e));
        } finally {
          setOptimizing(false);
        }
      };
      const applyOptimized = () => {
        if(optStale){toast(T('shotsOptimizeStale'));return;}
        const text = optimized.trim();
        if (!text) return;
        mutate((p) => {
          const s = shotIn(p);
          if (s && shotEditKey(s)===optimizedFor) s.videoPrompt = text;
        });
        setOptimized('');
        setOptimizedFor('');
        toast(T('shotsOptimizeApplied'));
      };

      return h('article', { id: 'sdp-shot-' + shot.id, className: 'sdp-shot' },
        // 段头不再承担「点标题栏收起 / 展开」：片段始终展开，避免误点把正文收起来（0.28）。
        h('div', { className: 'sdp-shot-head' },
          // 左半边：段号 + 标题 + 状态角标（时长 / 比例 / 分辨率已经是右侧的控件，不再重复成文字）。
          h('div', { className: 'sdp-shot-headmain' },
            h('span', { className: 'sdp-shot-no' }, '第' + (index + 1) + '段'),
            h('span', { className: 'sdp-shot-meta' },
              shot.title ? h('span', { className: 'sdp-shot-title', title: shot.title }, shot.title) : null,
              shot.videoFile ? h('span', { className: 'sdp-badge is-ok' }, T('videoShort')) : null,
              voiced ? h('span', { className: 'sdp-badge', title: T('shotVoiceSelf') }, T('shotVoiceSelfShort')) : null,
              shot.audioFile ? h('span', { className: 'sdp-badge is-ok' }, T('audioShort')) : null,
              refIds.length ? h('span', { className: 'sdp-badge', title: T('shotsRefImages') }, T('shotsRefImagesShort') + ' ' + allRefs.length) : null,
              voiceIds.length ? h('span', { className: 'sdp-badge', title: T('shotsRefVoice') }, T('shotsRefVoiceShort') + ' ' + voiceIds.length) : null,
              promptText.trim() ? null : h('span', { style: { color: 'var(--sdp-warn-label)' } }, T('shotsPromptEmpty')),
            ),
          ),
          // 右半边：段参数直接放在段头，跟标题同一行靠右；点控件不往段头冒泡（以后加段头交互也不会误触）。
          h('div', { className: 'sdp-shot-headtools', onClick: (e) => e.stopPropagation() },
            h('div', { className: 'sdp-shot-param', title: T('shotsDuration') },
              h('span', { className: 'sdp-shot-param-label' }, T('shotsDurationShort')),
              h(TextInput, {
                type: 'number', min: 1, max: 11, step: 0.5, value: shot.duration, inputMode: 'decimal',
                label: T('shotsDuration'),
                onChange: (v) => set('duration', clamp(num(v, 0), 0, 11)),
              }),
            ),
            h('div', { className: 'sdp-shot-param', title: T('shotsAspectHint') },
              h('span', { className: 'sdp-shot-param-label' }, T('shotsAspect')),
              h(Select, {
                label: T('shotsAspect'),
                value: shot.aspect || '', onChange: (v) => set('aspect', v),
                options: [{ value: '', label: TF('shotsAspectFollowShort', { x: project.brief.aspect || '9:16' }) }]
                  .concat(SHOT_RATIOS.map((x) => ({ value: x, label: x }))),
              }),
            ),
            h('div', { className: 'sdp-shot-param', title: T('shotsResolutionHint') },
              h('span', { className: 'sdp-shot-param-label' }, T('shotsResolution')),
              h(Select, {
                label: T('shotsResolution'),
                value: String(shotResolution(shot)), onChange: (v) => set('resolution', num(v, SHOT_RESOLUTION_DEFAULT)),
                options: SHOT_RESOLUTIONS.map((n) => ({ value: String(n), label: n + 'P' })),
              }),
            ),
            h('div', { className: 'sdp-shot-actions' },
              h(IconBtn, { title: T('up'), disabled: index === 0, onClick: () => move(-1) }, '↑'),
              h(IconBtn, { title: T('down'), disabled: index === total - 1, onClick: () => move(1) }, '↓'),
              h(DeleteBtn, { onDelete: del }),
            ),
          ),
        ),
        h('div', { className: 'sdp-shot-body' },
          h(Field, { label: T('shotsRefPrompt') },
            space && h('div',{className:'sdp-hint'},(hostLang()==='en'?'Scene layout reference':'场景辅助图') + ' · <Picture ' + (allRefs.indexOf(space.id)+1) + '> · ' + refAssetLabel(project,space)),
            h(TextArea, {
              value: promptText, rows: 22, placeholder: T('shotsRefPromptPh'),
              onChange: (v) => mutate((p) => {
                const s = shotIn(p);
                if (s) s.videoPrompt = v;
              }),
            }),
            h('div',{style:{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'8px',margin:'8px 0'}},
              h(Btn,{tiny:true,onClick:checkRequest,disabled:checking||!activeText.trim()},checking?'核对附件中…':'预览最终请求'),
              voiced ? voiceIds.map(id=>{
                const a=voiceAssets.find(v=>v.id===id);
                const ids=[...new Set(activeText.match(/\bS[1-9]\d*\b/g)||[])];
                return h('label',{key:id},a?.name||'音色',h(Select,{value:shot.voiceSpeakers?.[id]||'',options:[{value:'',label:'按发声顺序'},...ids.map(v=>({value:v,label:v}))],
                  onChange:v=>set('voiceSpeakers',{...shot.voiceSpeakers,[id]:v})}));
              }):null),
            preview ? (preview.key===requestKey?h(RequestPreview,{data:preview.data,project,close:()=>setPreview(null)}):
              h('small',null,'正文或引用已变更，请重新预览。')):null,
            h('div', { className: 'sdp-translate-bar' },
              h('div', { style: { marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '5px' } },
                h(Btn, {
                  tiny: true, disabled: !activeText.trim(), onClick: () => copyText(activeText),
                }, T('copy')),
                h(Select, {
                  value: transTarget, onChange: setTransTarget,
                  options: [
                    { value: 'en', label: T('shotsToEnglish') },
                    { value: 'zh', label: T('shotsToChinese') },
                  ],
                }),
                h(Btn, {
                  tiny: true, variant: 'primary', onClick: translate,
                  disabled: translating || !activeText.trim(),
                }, translating ? T('shotsTranslating') : T('shotsTranslate')),
                h(Btn, {
                  tiny: true, onClick: optimize,
                  disabled: optimizing || !activeText.trim(),
                  title: T('promptsTabShotOptimize'),
                }, optimizing ? T('shotsOptimizing') : T('shotsOptimize')),
              ),
            ),
            translated ? h('div', { className: 'sdp-translate' + (stale ? ' is-stale' : '') },
              h('div', { className: 'sdp-translate-head' },
                h('b', null, T('shotsTranslated')),
                h('span', null, T('shotsTranslateHint')),
                stale ? h('span', { className: 'sdp-translate-stale' }, T('shotsTranslateStale')) : null,
                h('button', {
                  type: 'button', className: 'sdp-translate-copy',
                  onClick: () => copyText(translated),
                }, T('copy')),
                h('button', {
                  type: 'button', className: 'sdp-translate-x', title: T('close'),
                  onClick: () => { setTranslated(''); setTranslatedFor(''); },
                }, '×'),
              ),
              h('div', {
                className: 'sdp-translate-body',
                lang: translatedTarget === 'en' ? 'en' : 'zh-CN',
              }, translated),
            ) : null,
            optimized ? h('div', { className: 'sdp-translate is-opt' + (optStale ? ' is-stale' : '') },
              h('div', { className: 'sdp-translate-head' },
                h('b', null, T('shotsOptimized')),
                h('span', null, T('shotsOptimizeHint')),
                optStale ? h('span', { className: 'sdp-translate-stale' }, T('shotsOptimizeStale')) : null,
                h('button', {
                  type: 'button', className: 'sdp-translate-copy',
                  onClick: () => copyText(optimized),
                }, T('copy')),
                h('button', {
                  type: 'button', className: 'sdp-translate-apply',
                  onClick: applyOptimized, disabled:optStale,
                }, T('shotsOptimizeApply')),
                h('button', {
                  type: 'button', className: 'sdp-translate-x', title: T('close'),
                  onClick: () => { setOptimized(''); setOptimizedFor(''); },
                }, '×'),
              ),
              changes.length ? changes.slice().reverse().map(c=>h('div',{key:c.shotId,style:{padding:'8px',whiteSpace:'pre-wrap'}},
                h('b',null,'镜头 '+c.shotId),h('div',{style:{opacity:0.7}},'原　'+c.before),h('div',null,'改　'+c.after),
                h(Btn,{tiny:true,disabled:optStale,onClick:()=>{
                  const body=layoutPrompt(activeText,0);
                  if(body.slice(c.start,c.start+c.before.length)!==c.before) return toast(T('shotsOptimizeStale'));
                  const next=body.slice(0,c.start)+c.after+body.slice(c.start+c.before.length);
                  mutate(p=>{const t=shotIn(p);if(t && shotEditKey(t)===optimizedFor)t.videoPrompt=layoutPrompt(next,space?allRefs.indexOf(space.id)+1:0,environment.references(p,t).info);});
                  setOptimized('');setOptimizedFor('');
                }},'仅应用此镜'))) : h('div',{className:'sdp-translate-body'},optimized),
            ) : null,
          ),
          h(Field, {
              label: T('shotsRefImages'),
              hint: T('shotsRefImagesHint'),
              side: h('span', { className: 'sdp-asset-count' }, TF('shotsRefCount', { n: allRefs.length, max: MAX_SHOT_REFS })),
            },
              space && h('div',{className:'sdp-space-choice'},
                h('img',{src:space.imageUrl || fileUrl(project.id,space.imageFile),alt:space.name}),
                h('span',null,(hostLang()==='en'?'Scene guide':'场景辅助图') + ' · Picture ' + (allRefs.indexOf(space.id)+1) + ' · ' + refAssetLabel(project,space)),
                h(Btn,{tiny:true,onClick:()=>mutate(p=>{
                  const s=shotIn(p);
                  if (s) { delete s.spaceRefId; setShotRefs(s,p,refIds); }
                })},hostLang()==='en'?'Remove':'移除')),
              refCards.length === 0
                ? h('div', { className: 'sdp-hint' }, T('shotsRefImagesEmpty'))
                : h('div', { className: 'sdp-refpick is-grid' }, refCards.map((a) => {
                  const variants = cardVariants(project, a.id);
                  const chosen = refIds.indexOf(a.id) >= 0 ? a
                    : (variants.find((v) => refIds.indexOf(v.id) >= 0) || null);
                  const at = chosen ? refIds.indexOf(chosen.id) : -1;
                  const src = chosen
                    ? (chosen.imageUrl || fileUrl(project.id, chosen.imageFile))
                    : (a.imageUrl || fileUrl(project.id, a.imageFile));
                  const isVariant = !!(chosen && isVariantAsset(chosen));
                  const pickOpen = !!(pick && pickParent && pickParent.id === a.id);
                  const title = [
                    refAssetLabel(project, chosen || a) || T('assetKindOther'),
                    // 变体的名字里已经带主体，再补类型只会重复；类型角标给没选变体的卡片看。
                    isVariant ? '' : T(REF_KIND_LABEL[a.kind] || 'assetKindOther'),
                    variants.length ? TF('variantsCount', { n: variants.length }) : '',
                    variants.length ? T('shotsRefVariantOpen') : '',
                  ].filter(Boolean).join(' · ');
                  return h('button', {
                    key: a.id, type: 'button',
                    className: 'sdp-refchip' + (chosen ? ' is-on' : '')
                      + (variants.length ? ' has-var' : '') + (isVariant ? ' is-var' : ''),
                    title,
                    'aria-haspopup': variants.length ? 'dialog' : undefined,
                    'aria-expanded': variants.length ? pickOpen : undefined,
                    onClick: (e) => {
                      // 没有变体的卡还是点一下选中 / 再点一下取消；有变体的卡点开浮层选主体或变体。
                      if (!variants.length) { toggleRef(a.id); return; }
                      if (pickOpen) { closeRefPick(); return; }
                      openRefPick(a, e);
                    },
                  },
                    src
                      ? h('img', { src, alt: '', loading: 'lazy' })
                      : h('span', { className: 'sdp-refchip-ph' }, '＋'),
                    at >= 0 ? h('span', { className: 'sdp-refchip-no' }, String(at + 1) + ' ·') : null,
                    // 选了变体的格子不再标类型：名字已经是「主体 · 变体」，再挂「角色 / 场景」只会把名字挤掉。
                    isVariant ? null
                      : h('span', { className: 'sdp-refchip-kind' }, T(REF_KIND_LABEL[a.kind] || 'assetKindOther')),
                    h('span', { className: 'sdp-refchip-name' },
                      (refAssetLabel(project, chosen || a) || T('assetKindOther'))
                      + (src ? '' : ' · ' + T('shotsRefNoImage'))),
                    variants.length
                      ? h('span', { className: 'sdp-refchip-caret', 'aria-hidden': 'true' }, '▾')
                      : null,
                  );
                })),
            ),
          h(Field, {
            label: T('shotsRefVoice'),
            hint: T('shotsRefVoiceHint'),
            side: h('span', { className: 'sdp-asset-count' }, TF('shotsRefVoiceCount', { n: voiceIds.length, max: MAX_SHOT_VOICES })),
          },
            voiceAssets.length === 0
              ? h('div', { className: 'sdp-hint' }, T('shotsVoiceEmpty'))
              : h('div', { className: 'sdp-chips' }, voiceAssets.map((a) => {
                const at = voiceIds.indexOf(a.id);
                const has = !!a.audioFile;
                return h('button', {
                  key: a.id, type: 'button',
                  className: 'sdp-chip' + (at >= 0 ? ' is-on' : '') + (has ? '' : ' is-off'),
                  title: has ? assetTitle(project, a) : T('shotsVoiceNoSample'),
                  onClick: () => toggleVoice(a.id),
                },
                  at >= 0 ? h('span', { className: 'sdp-refchip-no' }, String(at + 1) + ' ·') : null,
                  assetTitle(project, a)
                  + (has ? '' : ' · ' + T('shotsVoiceNoSample')));
              })),
          ),
        ),
        pick && pickParent ? h(RefVariantPicker, {
          project, parent: pickParent, refIds, rect: pick.rect,
          onChoose: (chosenId) => chooseSubjectRef(pickParent, chosenId),
          onClose: closeRefPick,
          onManage: () => {
            closeRefPick();
            S.assetOpen = '';
            openVariantModal(pickParent);
          },
        }) : null,
      );
    }

    // ============================================================
    // 分镜段三栏：左侧「分镜列表」，中间「选中段详情」，
    // 右侧「生成视频 + 实时进度 + 成片播放/下载」。
    // ============================================================
    // 点击时按当前草稿计算。只检查可观察的引用和文本，不请求模型。
    // BEGIN sceneFidelity (generated by scripts/sync-fidelity.mjs)
    function sceneFidelity() {
      const clean = s => String(s || '').replace(/<[^>]+>|\[Chinese\]/gi,'').normalize('NFKC').replace(/[\s\p{P}]/gu,'');
      const vo = /^(?:旁白|解说(?:词)?|画外音|narrator|V\.?O\.?|.{0,10}(?:男声|女声|童声|人声|声音))$/i;
      const visual = /^(?:动作|场面|场景|画面|环境|布景|时间|地点|人物|角色设定|服装|灯光|光线|光影|景别|镜头|机位|运镜|转场|出场|道具|特效|音效|音乐|拟音|字幕|屏幕|备注|描述|视觉|构图|氛围|背景|闪回|音响|action\b|visual\b|camera\b|sfx\b)/i;
      function parse(body) {
        const lines=[], actions=[], order=[];
        function action(raw) {
          for (const part of raw.split(/[。！？；;!?]+|[，,](?=(?:日月|天地|(?:所有|一切)?声音|(?:一只|一双)?.{0,6}眼.{0,6}睁开|.{0,8}闪回|画面切|镜头切|骤然|瞬间|突然|随后|紧接着))/)) {
            const text=part.trim();
            if (!clean(text)) continue;
            actions.push(text);
            order.push('A'+actions.length+' '+text);
          }
        }
        function speak(name,words,off) {
          const text=words.trim().replace(/^<d>\s*(?:\[Chinese\])?\s*|<\/d>$/gi,'').replace(/^[「『“"](.*)[」』”"]$/,'$1').trim();
          if (!clean(text)) return;
          lines.push({name,text,off});
          order.push('D'+lines.length+' '+name+(off?'（画外）':'')+'「'+text+'」');
        }
        for (let raw of String(body||'').replace(/([」”』"])\s*(?=[\p{L}·]{1,12}(?:[（(][^）)]*[）)])?\s*[：:])/gu,'$1\n').split(/\r?\n/)) {
          raw=raw.replace(/\*\*/g,'').replace(/^[\s•#>*-]+/,'').trim();
          // Separate an inline speaker after an action without splitting quoted dialogue.
          const inline=raw.match(/^(.+[。！？；])\s*([^，。！？；：:\n]{1,16}(?:[（(][^）)]*[）)])?\s*[：:]\s*[「“"『].*)$/);
          if(inline) {action(inline[1]);raw=inline[2];}
          const m=raw.match(/^([^：:\n]{1,50})[：:]\s*(.+)$/);
          const name=m?.[1].replace(/[（(【][^）)】]*[）)】]/g,'').trim() || '';
          const label=name && (!visual.test(name) || vo.test(name)) && !/[，。；、！？,;!?]/.test(name) && !/闪回|写着|一行字|显示|出现字幕/.test(name) && name.length<=14;
          const off=!!label && (vo.test(name)||/画外|旁白|[（(]V\.?O\.?/i.test(m[1]));
          const tags=[...raw.matchAll(/<d>(.*?)<\/d>/gi)];
          if(tags.length) {
            if(!label) action(raw.replace(/<d>.*?<\/d>/gi,''));
            for(const t of tags) speak(label?name:'对白',t[1],off);
          } else if(label) {
            const quoted=m[2].match(/^[「“『"]([^」”』"]+)[」”』"](.*)$/);
            if(quoted && !/^[「“『"]/.test(quoted[2].trim())) {
              speak(name,quoted[1],off);
              if(quoted[2].trim()) action(quoted[2]);
            } else speak(name,m[2].replace(/^[（(][^）)]*[）)]\s*/,''),off);
          }
          else action(raw);
        }
        return {lines,actions,order};
      }
      function actionBody(text) {
        return String(text||'').split(/^\s*(?:detailed_description|integrated_multimodal_description)\s*:/im).pop()
          .split(/^\s*(?:overall_soundscape|non_diegetic_music)\s*:/im)[0];
      }
      function events(text) {
        const source=actionBody(text);
        const result=[];
        let start=0;
        for(const m of source.matchAll(/<d>([\s\S]*?)<\/d>/gi)) {
          const cue=source.slice(start,m.index).split(/\[Shot \d+\]/i).pop();
          const id=[...cue.matchAll(/\((S\d+)\)/g)].at(-1)?.[1];
          result.push({text:m[1].replace(/^\s*\[Chinese\]\s*/i,'').trim(),id,
            off:/narrator|voice[ -]?over|off[ -]?screen (?:voice|narration)|旁白|画外音/i.test(cue)});
          start=m.index+m[0].length;
        }
        return result;
      }
      // Allow one long sentence to span cuts, but keep each speaker's line boundary.
      function compare(script,texts,neighbours=[]) {
        const issues=[],bindings=texts.map(()=>[]);
        const actual=texts.flatMap((t,i)=>events(t).map(e=>({...e,i})));
        const expected=script.lines;
        const remaining=expected.map(l=>clean(l.text));
        let cursor=0;
        for (let k=0;k<actual.length;k++) {
          const a=actual[k];
          let word=clean(a.text);
          let j=remaining.indexOf(word);
          if(j<0 && word && remaining[cursor]?.startsWith(word)) {
            let end=k;
            while(remaining[cursor]!==word && remaining[cursor].startsWith(word) && end+1<actual.length)
              word+=clean(actual[++end].text);
            if(remaining[cursor]===word) j=cursor;
            else word=clean(a.text);
          }
          if(j<0) {
            const foreign=neighbours.find(n=>n.lines.some(l=>clean(l.text)===word));
            const duplicate=expected.findIndex(l=>clean(l.text)===word);
            const reason=duplicate>=0?'重复台词 · '+expected[duplicate].name+'「'+a.text+'」':
              (foreign?'串入第'+foreign.no+'场台词':'多出或改写台词')+'「'+a.text+'」';
            issues.push({i:a.i,reason});
            continue;
          }
          if(j!==cursor) issues.push({i:a.i,reason:'台词顺序不符，应先说「'+expected[cursor].text+'」'});
          const line=expected[j];
          let spoken='';
          do {
            const event=actual[k];
            bindings[event.i].push({...event,line,lineIndex:j});
            if(line.off && !event.off) issues.push({i:event.i,reason:line.name+'缺画外音标记「'+line.text+'」'});
            spoken+=clean(event.text);
            if(spoken===word) break;
            k++;
          } while(k<actual.length);
          remaining[j]=null;
          while(cursor<remaining.length && remaining[cursor]===null) cursor++;
        }
        remaining.forEach((word,j)=>{
          if(word) issues.push({i:null,reason:'漏台词 · '+expected[j].name+'「'+expected[j].text+'」'});
        });
        return {issues,bindings};
      }

      // Bilingual cues are advisory for old prompts. Do not infer meaning from a summary or dialogue.
      const cues=[
        [/眼[^。；，]{0,8}睁开|睁开[^。；，]{0,6}眼/,/眼.{0,8}睁开|睁开.{0,6}眼|eyes?\b.{0,32}(?:open|unseal)|open\w*.{0,25}\beyes?\b/i],
        [/亮如白昼|亮如白日/,/白昼|白日|daylight|midday|broad day|bright as day|daytime/i],
        [/日月.{0,6}(?:停|静止)/,/日月.{0,8}停|(?:sun|moon|celestial).{0,90}(?:still|stop|halt|freez|froze|suspend|motionless)|(?:still|stop|halt|freez|froze|suspend|motionless).{0,90}(?:sun|moon|celestial)/i],
        [/(?:声音|声响).{0,6}消失|万籁俱寂|骤然无声/,/无声|静默|消失|silenc|silent|mute|(?:audio|sound).{0,35}(?:cut|drop|cease|stop|vanish|die|gone)/i],
        [/闪回/,/闪回|flash[ -]?back|memory|cut to the past|回忆/i],
        [/饮尽|一饮而尽/,/饮尽|一饮而尽|drink\w*|drain\w*|gulp\w*|empties/i],
        [/黑场|切黑|淡出至黑/,/黑场|切黑|淡出至黑|blackout|(?:cut|fade|go|turn)\w*.{0,16}black/i],
        [/白光.{0,8}吞没/,/白光|white[ -]?out|white (?:light|flash|glare)|blinding/i],
        [/开门|推门/,/开门|推门|door.{0,20}(?:open|swing)|(?:open|push)\w*.{0,24}door/i],
        [/关门|门合上/,/关门|门合上|door.{0,20}(?:shut|clos|slam)|(?:shut|clos|slam)\w*.{0,24}door/i],
      ];
      function reviewActions(script,texts) {
        const issues=[];
        const bodies=texts.map(t=>actionBody(t).replace(/<d>[\s\S]*?<\/d>/gi,''));
        let last=-1;
        for(const part of script.actions.flatMap(a=>a.split(/[，,]/))) {
          for(const [src,target] of cues) {
            if(!src.test(part)) continue;
            const sound=/声音|声响|万籁|无声/.test(part);
            const found=bodies.flatMap((body,i)=>{
              const shot=body.indexOf('[Shot 1]');
              const content=shot<0 || /闪回/.test(part) ? body : ' '.repeat(shot)+body.slice(shot);
              const text=sound?content+'\n'+(String(texts[i]).split(/overall_soundscape:/i)[1]||''):content;
              return [...text.matchAll(new RegExp(target.source,'gi'))].map(m=>[i,m.index]);
            });
            const hit=found.find(([i,pos])=>i*1e7+pos>=last);
            if(hit) last=hit[0]*1e7+hit[1];
            else issues.push({i:found[0]?.[0]??null,reason:(found.length?'疑似顺序颠倒':'未匹配关键动作')+'，请核对「'+part.trim()+'」'});
          }
        }
        return issues;
      }
      return {parse,clean,events,actionBody,compare,reviewActions};
    }
    const fidelity=sceneFidelity();
    // END sceneFidelity
    function shotReview(project, ep, scope, en) {
      const say = (zh, english) => en ? english : zh;
      const assets = new Map(arr(project.assets).map(a => [a.id, a]));
      const scenes = arr(ep.script && ep.script.scenes);
      const byScene = new Map(scenes.map(s => [s.id, []]));
      const scripts=scenes.map((s,i)=>({...fidelity.parse(s.body),no:i+1}));
      const rows = [], seen = new Map();
      let count = 0, seconds = 0;
      const all = arr(ep.shots);
      all.forEach((s, i) => {
        if (byScene.has(s.sceneId)) byScene.get(s.sceneId).push(s);
        const text = shotPromptText(s);
        const key = text.toLowerCase().replace(/\s+/g, ' ');
        const prev = seen.get(key);
        if (key && !prev) seen.set(key, i + 1);
        if (scope === 'batch' ? s.videoFile : scope !== 'all' && scope !== s.id) return;
        count++;
        const duration = num(s.duration, 0);
        seconds += duration;
        const issues = [];
        const add = (zh, english) => issues.push(say(zh, english));
        if (!text) add('缺少视频提示词', 'Missing video prompt');
        if (duration < 4 || duration > 11) add('分镜段总时长应为 4–11 秒', 'Outside the segment range of 4–11 s');
        if (prev) add('提示词与第 ' + prev + ' 段相同，请核对是否重复', 'Same prompt as shot ' + prev);
        if (scenes.length && !byScene.has(s.sceneId)) add('未关联有效分场', 'Not linked to a valid scene');
        const refs = shotRefIds(s), voices = shotVoiceIds(s);
        issues.push(...environment.review(text,environment.references(project,s,refs),en));
        const linked = new Set();
        refs.forEach((id, j) => {
          const a = assets.get(id);
          if (!a || a.kind === 'voice' || !a.imageFile)
            add('图 ' + (j+1) + ' 缺少可用图片', 'Missing image for Picture ' + (j+1));
          if (a) { linked.add(id); if (a.parentId) linked.add(a.parentId); }
        });
        voices.forEach((id, j) => {
          const a = assets.get(id);
          if (!a || a.kind !== 'voice' || !a.audioFile)
            add('音色 ' + (j+1) + ' 缺少音频', 'Missing audio for voice ' + (j+1));
        });
        for (const [, kind, n] of text.matchAll(/<?\b(Picture|Audio)\s+(\d+)\b>?/gi)) {
          if (+n < 1 || +n > (kind.toLowerCase() === 'audio' ? voices : refs).length)
            add(kind + ' ' + n + ' 超出绑定范围', kind + ' ' + n + ' is out of range');
        }
        const tags = [...text.matchAll(/<d>([\s\S]*?)<\/d>/gi)];
        if (/<\/?d>/i.test(text.replace(/<d>[\s\S]*?<\/d>/gi, '')))
          add('台词标签不完整，请检查 <d> 和 </d>', 'Check unpaired <d> tags');
        const lines = tags.length ? tags.map(m => m[1]) : [shotSpeech(s)];
        let units = 0;
        for (const line of lines) {
          const speech = line.replace(/^\s*\[[^\]]+\]/, '').replace(/<[^>]*>/g, '');
          for (const token of speech.match(/[A-Za-z]+(?:'[A-Za-z]+)?|[\p{L}\p{N}]/gu) || [])
            units += /^[A-Za-z]/.test(token) ? 1.6 : 1;
        }
        const need = Math.ceil(units / 4 + 2);
        if (units && need > duration)
          add('台词预计需 ' + need + ' 秒，当前 ' + duration + ' 秒。' + (need > 11 ? '建议拆段' : '建议延长'),
            'Speech needs about ' + need + ' s, currently ' + duration + ' s. ' + (need > 11 ? 'Split this shot' : 'Extend this shot'));
        if (units && !voices.length) add('有台词，未绑定参考音色', 'Dialogue without a reference voice');
        const speakers = new Set(text.match(/\(S\d+\)/gi) || []);
        if (voices.length && speakers.size > voices.length && !voices.every(id=>s.voiceSpeakers?.[id])) add('说话人数量多于参考音色', 'More speakers than voices');
        const visual = text.replace(/<d>[\s\S]*?<\/d>/gi, '');
        for (const a of assets.values()) {
          if (a.kind === 'character' && a.name && a.name.length > 1 && visual.includes(a.name) && !linked.has(a.id))
            add('提及「' + a.name + '」，请核对角色参考图', 'Check character reference for ' + a.name);
        }
        if (issues.length) rows.push({ id:s.id, title:say('第 ' + (i+1) + ' 段', 'Shot ' + (i+1)) + (s.title ? ' · ' + s.title : ''), issues:[...new Set(issues)] });
      });
      if (scope === 'all' || scope === 'batch') scenes.forEach((scene, i) => {
        const shots = byScene.get(scene.id);
        const title = scene.heading || say('第 ' + (i+1) + ' 场', 'Scene ' + (i+1));
        if (!shots.length) {
          rows.push({title, issues:[say('本场没有分镜，请检查是否漏场', 'No shots for this scene')]});
          return;
        }
        if (scope === 'batch' && shots.every(s => s.videoFile)) return;
        const texts=shots.map(s=>shotPromptText(s) || s.dialogue || '');
        const script=scripts[i];
        const neighbours=scripts.filter(other=>Math.abs(other.no-script.no)===1);
        const {issues,bindings}=fidelity.compare(script,texts,neighbours);
        issues.push(...fidelity.reviewActions(script,texts));
        bindings.forEach((events,index)=>{
          for(const {line,id} of events) {
            const cards=[...assets.values()].filter(a=>a.kind==='voice' && a.name===line.name);
            if(cards.length!==1) continue;
            const s=shots[index], key=cards[0].id;
            if(!arr(s.voiceIds).includes(key) || (id && s.voiceSpeakers?.[key] && s.voiceSpeakers[key]!==id))
              issues.push({i:index,reason:say('请核对音色 · ','Check voice · ')+line.name});
          }
        });
        const grouped=new Map();
        for(const issue of issues) {
          const key=issue.i;
          if(!grouped.has(key)) grouped.set(key,new Set());
          grouped.get(key).add(issue.reason);
        }
        for(const [index,problems] of grouped) {
          const shot=shots[index??0];
          const suffix=index==null?say(' · 全场',' · Scene'):say(' · 第 '+(all.indexOf(shot)+1)+' 段',' · Shot '+(all.indexOf(shot)+1));
          rows.push({title:title+suffix,id:shot.id,issues:[...problems]});
        }
      });
      return {rows, count, seconds:Math.round(seconds * 10) / 10};
    }

    function ReviewPanel({ report, onClose, onGo, onProceed, en }) {
      const say = (zh, english) => en ? english : zh;
      const {rows, count, seconds} = report;
      return h(Modal, { title:say('分镜质量检查','Shot quality check'), onClose },
        h('div', { className:'sdp-qc' },
          h('strong', null, count + say(' 段 · ',' shots · ') + seconds + say(' 秒 · ',' s · ') +
            (rows.length ? rows.length + say(' 处待核对',' entries to review') : say('未发现明显问题','No obvious issues'))),
          h('div', {className:'sdp-qc-note'}, say('本地估算，每秒约 4 字，另留 2 秒。按分场核对台词、音色和部分关键动作。动作采用中英文关键词匹配，可能漏报或误报，请对照原文确认。','Local estimate at 4 Chinese characters/s plus 2 s. Checks lines, voices and selected action cues. Verify keyword matches against the script.')),
          rows.map((row,i) => h('section', {key:i},
            h('div', {className:'sdp-qc-line'}, h('b',null,row.title),
              h(Btn,{tiny:true,onClick:()=>onGo(row.id)},row.id ? say('查看分镜','View shot') : say('查看分场','View scenes'))),
            h('ul',null,row.issues.map((msg,j)=>h('li',{key:j},msg))))),
          onProceed && h('div',{className:'sdp-qc-foot'},
            h(Btn,{onClick:onClose},say('返回修改','Back to edit')),
            h(Btn,{variant:'primary',onClick:onProceed},say('仍然生成 ','Generate anyway · ') + count + say(' 段',' shots')))));
    }


    function ShotListRail(props) {
      const { ep, selectedId, onSelect, batch, onBatch, onCancel, opt, onOptimizeAll, onCancelOpt } = props;
      const move = (id, dir) => mutate((p) => {
        const e = p.episodes.find((x) => x.id === ep.id);
        if (!e) return;
        const i = e.shots.findIndex((x) => x.id === id);
        const j = i + dir;
        if (i < 0 || j < 0 || j >= e.shots.length) return;
        const tmp = e.shots[i];
        e.shots[i] = e.shots[j];
        e.shots[j] = tmp;
      });
      const videoState = (s) => {
        if (s.videoFile) return 'ok';
        if (s.videoStatus === 'running') return 'run';
        if (arr(S.jobs).some((j) => j.kind === 'video' && j.targetId === s.id && j.status === 'running')) return 'run';
        if (s.videoStatus === 'failed') return 'fail';
        return 'todo';
      };
      const pct = batch && batch.total ? Math.round(((batch.done + batch.failed) / batch.total) * 100) : 0;
      // 进度按「列表里的段数」算：空段一开工就算跳过，所以 skipped 也要进分子。
      const optPct = opt && opt.all
        ? Math.min(100, Math.round(((opt.done + opt.failed + opt.skipped) / opt.all) * 100))
        : 0;
      const optBusy = !!(opt && opt.running);
      const batchBusy = !!(batch && batch.running);
      return h('aside', { className: 'sdp-shotrail is-left', 'aria-label': T('dockList') },
        h('div', { className: 'sdp-shotrail-head' },
          h('div', { className: 'sdp-shotrail-headline' },
            h('b', null, T('dockList')),
            h('span', { className: 'sdp-shotrail-count' }, ep.shots.length),
            h('span', {className:'sdp-qc-open'}, h(Btn,{tiny:true,onClick:props.onReview},hostLang()==='en'?'Check shots':'质量检查')),
          ),
          // 两个批量按钮并排一行：优化只重写提示词，生成只补缺视频的段；互斥运行。
          h('div', { className: 'sdp-shotrail-acts' },
            h('button', {
              type: 'button', className: 'sdp-shotrail-batch',
              disabled: optBusy || batchBusy, onClick: onOptimizeAll, title: T('optAllHint'),
            }, optBusy ? T('optRunning') : T('optAll')),
            h('button', {
              type: 'button', className: 'sdp-shotrail-batch' + (batchBusy ? ' is-running' : ''),
              disabled: optBusy || batchBusy, onClick: onBatch, title: T('batchAllHint'),
            }, batchBusy ? T('batchRunning') : T('batchAll')),
          ),
        ),
        opt
          ? h('div', {
            className: 'sdp-optbar' + (opt.running ? ' is-running' : ''),
            role: 'status', 'aria-live': 'polite',
          },
            h('div', { className: 'sdp-optbar-head' },
              h('b', null, opt.running
                ? TF('optStep', { i: opt.index, total: opt.total })
                : TF('optSummary', { done: opt.done, skipped: opt.skipped, failed: opt.failed })),
              opt.running
                ? h('button', { type: 'button', className: 'sdp-optbar-x', onClick: onCancelOpt }, T('optStop'))
                : h('button', {
                  type: 'button', className: 'sdp-optbar-x',
                  onClick: () => { if (props.onDismissOpt) props.onDismissOpt(); },
                }, '×'),
            ),
            h('div', { className: 'sdp-optbar-bar' }, h('i', { style: { width: optPct + '%' } })),
            h('div', {
              className: 'sdp-optbar-note', title: opt.error || '',
            }, TF('optNote', { done: opt.done, skipped: opt.skipped, failed: opt.failed, total: opt.all })
              + (opt.error ? ' · ' + opt.error : '')),
          )
          : null,
        batch
          ? h('div', { className: 'sdp-batchbar' + (batch.running ? ' is-running' : '') },
            h('div', { className: 'sdp-batchbar-head' },
              h('b', null, batch.running
                ? TF('batchStep', { i: batch.index, total: batch.total })
                : TF('batchSummary', { done: batch.done, failed: batch.failed })),
              batch.running
                ? h('button', { type: 'button', className: 'sdp-batchbar-x', onClick: onCancel }, T('batchCancel'))
                : h('button', {
                  type: 'button', className: 'sdp-batchbar-x',
                  onClick: () => { if (props.onDismissBatch) props.onDismissBatch(); },
                }, '×'),
            ),
            h('div', { className: 'sdp-batchbar-bar' }, h('i', { style: { width: pct + '%' } })),
            h('div', { className: 'sdp-batchbar-note' }, TF('batchNote', { done: batch.done, failed: batch.failed, total: batch.total })),
          )
          : null,
        h('div', { className: 'sdp-shotrail-list', role: 'listbox', 'aria-label': T('dockList') }, ep.shots.map((s, i) => {
          const st = videoState(s);
          const active = s.id === selectedId;
          return h('div', {
            key: s.id, role: 'option', 'aria-selected': active, tabIndex: 0,
            className: 'sdp-shotrail-row' + (active ? ' is-active' : '') + (optBusy && opt.currentId === s.id ? ' is-opt' : ''),
            title: s.title || '',
            onClick: () => onSelect(s.id),
            onKeyDown: (e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(s.id); }
            },
          },
            h('span', { className: 'sdp-shotrail-no' }, i + 1),
            s.videoFile
              ? h('video', {
                className: 'sdp-shotrail-thumb', src: s.videoUrl || '', muted: true, preload: 'metadata',
                title: T('mediaVideoReady'),
              })
              : h('span', { className: 'sdp-shotrail-thumb is-empty', 'aria-hidden': 'true' }),
            h('span', { className: 'sdp-shotrail-main' },
              h('span', { className: 'sdp-shotrail-name' }, s.title || (T('segments') + ' ' + (i + 1))),
              h('span', { className: 'sdp-shotrail-meta' },
                h('span', { className: 'sdp-shotrail-dur' }, fmt(s.duration) + T('seconds')),
                h('span', { className: 'sdp-shotrail-state is-' + st },
                  st === 'ok' ? T('shotStateDone') : st === 'run' ? T('shotStateRunning') : st === 'fail' ? T('shotStateFailed') : T('shotStateTodo')),
                h('span', {
                  className: 'sdp-shotrail-dot is-' + st,
                  title: st === 'ok' ? T('mediaVideoReady') : st === 'run' ? T('mediaVideoRunning') : st === 'fail' ? T('mediaVideoFailed') : T('dockNoVideo'),
                }, st === 'ok' ? '●' : st === 'run' ? '…' : st === 'fail' ? '!' : '·'),
              ),
            ),
            h('span', { className: 'sdp-shotrail-move' },
              h('button', {
                type: 'button', className: 'sdp-shotrail-mv', title: T('up'), 'aria-label': T('up'),
                disabled: i === 0,
                onClick: (e) => { e.stopPropagation(); move(s.id, -1); },
              }, '↑'),
              h('button', {
                type: 'button', className: 'sdp-shotrail-mv', title: T('down'), 'aria-label': T('down'),
                disabled: i === ep.shots.length - 1,
                onClick: (e) => { e.stopPropagation(); move(s.id, 1); },
              }, '↓'),
            ),
          );
        })),
        ep.shots.length ? null : h('div', { className: 'sdp-shotrail-empty' }, T('shotsEmpty')),
      );
    }

    function ShotVideoRail(props) {
      const { project, ep, shot, onClear } = props;
      if (!shot) return null;
      const index = ep.shots.indexOf(shot);
      const job = arr(S.jobs)
        .filter((j) => j.kind === 'video' && j.targetId === shot.id)
        .sort((a, b) => num(b.startedAt, 0) - num(a.startedAt, 0))[0] || null;
      const running = shot.videoStatus === 'running' || !!(job && job.status === 'running');
      const pct = running ? Math.max(2, Math.min(100, Math.round(num(job && job.progress, 0) * 100))) : 0;
      const videoUrl = shot.videoFile ? (shot.videoUrl || '') : '';
      const failed = !running && !videoUrl && shot.videoStatus === 'failed';
      const gen = () => props.onReview(shot.id);
      return h('aside', { className: 'sdp-shotrail is-right', 'aria-label': T('dockVideoTitle') },
        h('div', { className: 'sdp-shotrail-head' },
          h('b', null, T('dockVideoTitle')),
          h('span', { className: 'sdp-shotrail-count' }, T('segments') + ' ' + (index + 1)),
        ),
        h('div', { className: 'sdp-shotvideo' },
          h('div', { className: 'sdp-shotvideo-title' }, shot.title || (T('segments') + ' ' + (index + 1))),
          h('div', { className: 'sdp-shotvideo-status' + (failed ? ' is-fail' : '') },
            running ? (job && job.message ? job.message : T('mediaVideoRunning'))
              : videoUrl ? T('mediaVideoReady')
                : failed ? (shot.videoError || T('mediaVideoFailed'))
                  : T('dockNoVideo')),
          running ? h('div', { className: 'sdp-shotvideo-progress' },
            h('div', { className: 'sdp-shotvideo-bar' }, h('i', { style: { width: pct + '%' } })),
            h('span', null, pct + '%'),
          ) : null,
          h('div', { className: 'sdp-shotvideo-actions' },
            h(Btn, {
              variant: 'primary', disabled: running, onClick: gen,
            }, running ? T('mediaVideoRunning') : videoUrl ? T('mediaRegenerate') : T('dockGenerate')),
          ),
          videoUrl
            ? h('div', { className: 'sdp-shotvideo-player' },
              h('video', { className: 'sdp-shotvideo-video', controls: true, preload: 'metadata', src: videoUrl }),
              h('div', { className: 'sdp-shotvideo-bar2' },
                h('span', null, T('dockVideoReady')
                  + (shot.videoSeed ? ' · ' + T('dockVideoSeed') + shot.videoSeed : '')),
                h('a', {
                  className: 'sdp-shotvideo-download', href: videoUrl,
                  download: String(shot.title || ('shot-' + (index + 1))).replace(/[\\/:*?"<>|]+/g, '-') + '.mp4',
                }, '⬇ ' + T('dockDownload')),
                h('button', {
                  type: 'button', className: 'sdp-shotvideo-clear', title: T('shotClearVideo'),
                  onClick: () => { if (onClear) onClear(shot.id); },
                }, T('shotClearVideo')),
              ),
            )
            : h('div', { className: 'sdp-shotvideo-empty' }, failed ? (shot.videoError || T('mediaVideoFailed')) : T('dockNoVideo')),
        ),
      );
    }

    function ShotsWorkspace(props) {
      const [review, setReview] = useState(null);
      const { project, ep, notices } = props;
      const [selId, setSelId] = useState('');
      const [batch, setBatch] = useState(null);
      const batchRun = useRef(false);
      const batchCancel = useRef(false);
      const [opt, setOpt] = useState(null);
      const optRun = useRef(false);
      const optCancel = useRef(false);
      const shot = ep.shots.find((x) => x.id === selId) || ep.shots[0] || null;

      const refresh = async () => {
        try {
          const r = await api('projectGet', { id: project.id });
          if (r && r.project) replaceProject(r.project);
        } catch { /* 下一次轮询会补上 */ }
      };
      const generateShot = async (shotId) => {
        const r = await runJob('videoGenerate', { projectId: project.id, episodeId: ep.id, shotId });
        const j = r && r.job ? await waitJobDone(r.job.id) : null;
        if (j && j.result && j.result.project) replaceProject(j.result.project);
        else await refresh();
        return j;
      };
      const clearVideo = async (shotId) => {
        try {
          const r = await api('videoClear', { projectId: project.id, episodeId: ep.id, shotId });
          if (r && r.project) replaceProject(r.project);
          toast(T('shotVideoCleared'));
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      // 一键生成：逐段生成 → 成功就自动切到下一段；已生成的段跳过。
      const startBatch = async (approved) => {
        if (batchRun.current || optRun.current) return;
        const todo = ep.shots.filter((s) => !s.videoFile);
        if (!todo.length) { toast(T('batchNothing')); return; }
        if (approved !== true && checkBefore('batch')) return;
        batchRun.current = true;
        batchCancel.current = false;
        setOpt(null);
        let done = 0;
        let failed = 0;
        setBatch({ running: true, total: todo.length, index: 0, done, failed, currentId: '' });
        for (let i = 0; i < todo.length; i += 1) {
          if (batchCancel.current) break;
          const s = todo[i];
          setSelId(s.id);
          setBatch({ running: true, total: todo.length, index: i + 1, done, failed, currentId: s.id });
          try {
            const j = await generateShot(s.id);
            if (j && j.status === 'done') done += 1; else failed += 1;
          } catch { failed += 1; }
          setBatch({ running: true, total: todo.length, index: i + 1, done, failed, currentId: '' });
        }
        batchRun.current = false;
        setBatch({ running: false, total: todo.length, index: todo.length, done, failed, currentId: '' });
        toast(TF('batchDone', { done, failed }));
      };
      const cancelBatch = () => {
        if (!batchRun.current) return;
        batchCancel.current = true;
        toast(T('batchCancelling'));
      };
      // 一键优化全部：逐段按「提示词设置 → 分镜优化」重写正文并直接写回。
      // 和单段「AI 优化」同一条 RPC（optimizePrompt），只省掉「预览 → 应用」那一步。
      const optimizeShotText = async (shotId) => {
        const s = ep.shots.find((x) => x.id === shotId);
        const source = shotPromptText(s);
        if (!source) return '';
        const key=shotEditKey(s);
        await flush();
        const r = await api('optimizePrompt', {
          text: source, projectId: project.id, episodeId: ep.id, shotId,
        });
        const out = str(r && r.text).trim();
        if (!out) throw new Error(T('optEmpty'));
        // 优化期间用户可能手改过这一段：原文变了就不覆盖（和宿主分镜完善同一条口径）。
        mutate((p) => {
          const e = p.episodes.find((x) => x.id === ep.id);
          const t = e && e.shots.find((y) => y.id === shotId);
          if (t && shotEditKey(t) === key) t.videoPrompt = out;
          else throw Error(T('shotsOptimizeStale'));
        });
        return out;
      };
      const startOptimizeAll = async () => {
        if (optRun.current || batchRun.current) return;
        const queue = shotOptimizeQueue(ep);
        if (!queue.length) { toast(T('optNothing')); return; }
        optRun.current = true;
        optCancel.current = false;
        setBatch(null);
        const stats0 = {
          total: queue.length, all: ep.shots.length, done: 0, failed: 0,
          skipped: ep.shots.length - queue.length, stopped: false, error: '',
        };
        setOpt({ running: true, ...stats0, index: 0, currentId: '' });
        const stats = await runOptimizeAll(ep, optimizeShotText, {
          stopped: () => optCancel.current,
          onProgress: (p) => setOpt({ running: true, ...p }),
        });
        optRun.current = false;
        setOpt({ running: false, ...stats, index: stats.total, currentId: '' });
        toast(TF(stats.stopped ? 'optStopped' : stats.failed ? 'optDoneFailed' : 'optDone', {
          done: stats.done, failed: stats.failed, skipped: stats.skipped,
        }));
      };
      const cancelOptimize = () => {
        if (!optRun.current) return;
        optCancel.current = true;
        toast(T('optStopping'));
      };
      const en = hostLang() === 'en';
      const checkBefore = scope => {
        const report = shotReview(project, ep, scope, en);
        if (scope !== 'all' && !report.rows.length) return false;
        setReview({scope, report});
        return true;
      };
      const submitOne = async shotId => {
        if (!ep.shots.some(s => s.id === shotId)) return;
        try {
          await runJob('videoGenerate', { projectId: project.id, episodeId: ep.id, shotId });
          toast(T('dockQueued'));
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      const reviewOne = id => { if (!checkBefore(id)) submitOne(id); };
      const closeReview = () => setReview(null);
      const proceed = () => {
        closeReview();
        if (review.scope === 'batch') startBatch(true);
        else submitOne(review.scope);
      };
      const panel = review && h(ReviewPanel, { report:review.report, en, onClose:closeReview,
        onProceed:review.scope === 'all' ? null : proceed,
        onGo:id => {
          closeReview();
          if (id) setSelId(id);
          else { S.stage = 'script'; emit(); }
        },
      });
      if (!ep.shots.length) {
        return h(React.Fragment, null,
          h(StageHead, { project, ep, stage: 'shots' }),
          arr(ep.script && ep.script.scenes).length > 0 &&
            h(Btn, { onClick:() => checkBefore('all') }, en ? 'Check shots' : '质量检查'),
          h(ShotsStage, { project, ep }),
          panel,
        );
      }
      const rail = {
        ep,
        onReview: () => checkBefore('all'),
        selectedId: shot ? shot.id : '',
        onSelect: setSelId,
        batch,
        onBatch: startBatch,
        onCancel: cancelBatch,
        onDismissBatch: () => setBatch(null),
        opt,
        onOptimizeAll: startOptimizeAll,
        onCancelOpt: cancelOptimize,
        onDismissOpt: () => setOpt(null),
      };
      return h('div', { className: 'sdp-shotsw' },
        h(ShotListRail, rail),
        h('div', { className: 'sdp-shotsw-main' },
          notices || null,
          h(StageHead, { project, ep, stage: 'shots' }),
          h(ShotsStage, { project, ep, selectedId: shot ? shot.id : '', onSelect: setSelId }),
        ),
        h(ShotVideoRail, { project, ep, shot, onClear: clearVideo, onReview: reviewOne }),
        panel,
      );
    }

    function ShotsStage(props) {
      const { project, ep, selectedId } = props;
      const index = ep.shots.findIndex((s) => s.id === selectedId);
      const shot = index >= 0 ? ep.shots[index] : (ep.shots[0] || null);
      if (!shot) {
        return h(Empty, { title: T('shotsEmpty'), hint: T('shotsHintAdd') });
      }
      return h('div', { className: 'sdp-shots' },
        h(ShotCard, {
          key: shot.id, project, ep, shot, index: ep.shots.indexOf(shot), total: ep.shots.length,
        }),
      );
    }

    // ============================================================

    function FinalStage(props) {
      const { project, ep } = props;
      const stats = episodeStats(ep);
      const plan = episodePlan(ep);
      const defaults = (S.settings && S.settings.render) || {};
      const [burn, setBurn] = useState(!!defaults.burnSubtitles);
      const [height, setHeight] = useState(num(defaults.height, 720) || 720);
      const active = arr(S.jobs).filter((j) => j.episodeId === ep.id && j.kind === 'final' && j.status === 'running');
      const missing = plan.shots.filter((s) => !s.video).length;
      const setFinal = (k, v) => mutate((p) => {
        const e = p.episodes.find((x) => x.id === ep.id);
        if (e) e.final[k] = v;
      });
      const setCheck = (k, v) => mutate((p) => {
        const e = p.episodes.find((x) => x.id === ep.id);
        if (e) { e.final.checks = e.final.checks || {}; e.final.checks[k] = v; }
      });
      const copyScript = async () => {
        try {
          await flush();
          const r = await api('exportText', { projectId: project.id, episodeId: ep.id });
          await copyText(r.text || '');
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      const render = async () => {
        try {
          await runJob('finalRender', { projectId: project.id, episodeId: ep.id, burnSubtitles: burn, height: num(height, 720) });
          toast(T('finalRendering'));
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      return h('div', null,
        h('div', { className: 'sdp-stats' },
          h(Stat, { value: ep.script.scenes.length, label: T('scenes') }),
          h(Stat, { value: ep.shots.length, label: T('segments') }),
          h(Stat, { value: plan.video + '/' + plan.shots.length, label: T('videoShort'), warn: plan.video < plan.shots.length }),
          h(Stat, { value: plan.audio + '/' + plan.speech, label: T('audioShort'), warn: plan.audio < plan.speech }),
          h(Stat, { value: ep.final.delivered ? '✓' : '—', label: T('finalDelivered'), warn: !ep.final.delivered }),
        ),
        h(Card, { title: T('finalRender'), sub: T('finalRenderHint') },
          h('div', { className: 'sdp-grid3' },
            h(Field, { label: T('finalBurn') },
              h('label', { className: 'sdp-toggle' },
                h('input', { type: 'checkbox', checked: burn, onChange: (e) => setBurn(e.target.checked) }),
                T('finalBurn'),
              ),
            ),
            h(Field, { label: T('finalHeight') },
              h(TextInput, { type: 'number', min: 240, step: 30, value: height, inputMode: 'numeric', onChange: (v) => setHeight(clamp(num(v, 720), 240, 2160)) }),
            ),
            h(Field, { label: T('finalTimelineTitle') },
              h('div', { className: 'sdp-media-meta' }, fmt(plan.total) + T('seconds') + ' · ' + plan.shots.length + ' ' + T('segments')),
            ),
          ),
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' } },
            h(Btn, { variant: 'primary', onClick: render, disabled: missing > 0 || active.length > 0 },
              active.length ? T('finalRendering') : T('finalRender')),
          ),
          missing > 0 ? h('div', { className: 'sdp-warnbox' }, TF('finalNeedVideo', { n: missing })) : null,
          active.map((j) => h('div', { key: j.id, style: { marginTop: '10px' } },
            h('div', { className: 'sdp-media-meta' }, jobStatusLabel(j) + (j.message ? ' · ' + j.message : '')),
            h('div', { className: 'sdp-progress' }, h('i', { style: { width: Math.round(num(j.progress, 0) * 100) + '%' } })),
          )),
          ep.final.fileUrl
            ? h('div', { style: { marginTop: '12px' } },
              h('video', { className: 'sdp-video', controls: true, preload: 'metadata', src: ep.final.fileUrl }),
              h('div', { className: 'sdp-audio-line', style: { marginTop: '8px' } },
                h('a', { className: 'sdp-btn is-tiny', href: ep.final.fileUrl, download: true }, T('finalFile')),
                ep.final.subtitleUrl ? h('a', { className: 'sdp-btn is-tiny', href: ep.final.subtitleUrl, download: true }, T('finalDownloadSrt')) : null,
                h('span', { className: 'sdp-media-meta' }, T('finalFile') + '：' + (ep.final.file || '—')
                  + (ep.final.duration ? ' · ' + fmt(ep.final.duration) + T('seconds') : '')),
              ),
            )
            : null,
        ),
        h(Card, {
          title: T('finalTimelineTitle'),
          sub: plan.warnings ? TF('finalTimelineWarn', { n: plan.warnings }) : T('finalTimelineOk'),
        },
          h('table', { className: 'sdp-timeline' },
            h('thead', null, h('tr', null, ['#', T('shotsTimelineStart'), T('shotsTimelineEnd'), T('seconds'), T('audioShort'), T('videoShort')].map((x) => h('th', { key: x }, x)))),
            h('tbody', null, plan.shots.map((s) => h('tr', { key: s.id },
              h('td', { className: 'is-num' }, '第' + s.no + '段'),
              h('td', { className: 'is-num' }, fmt(s.start)),
              h('td', { className: 'is-num' }, fmt(s.end)),
              h('td', { className: 'is-num' }, fmt(s.duration)),
              h('td', { className: 'is-num', style: s.over ? { color: 'var(--sdp-warn-label)' } : null }, s.audioSeconds ? fmt(s.audioSeconds) : '—'),
              h('td', null, s.video ? T('yesShort') : '—'),
            ))),
          ),
          plan.warnings
            ? h('div', { className: 'sdp-warnbox' },
              plan.shots.filter((s) => !s.video || s.over).slice(0, 8).map((s) => h('div', { key: s.id },
                '第' + s.no + '段' + (s.over ? '：' + T('mediaOverAudio') : '：' + T('clipsNeedVideo')))),
            )
            : h('div', { className: 'sdp-okbox' }, T('finalTimelineOk')),
        ),
        h(Card, { title: T('stageFinal'), sub: T('descFinal') },
          h(Field, { label: T('finalUrl') },
            h(TextInput, { value: ep.final.url, placeholder: 'https://… 或 /path/to/final.mp4', onChange: (v) => setFinal('url', v) }),
          ),
          h(Field, { label: T('finalNote') },
            h(TextArea, { value: ep.final.note, rows: 3, placeholder: T('finalNotePh'), onChange: (v) => setFinal('note', v) }),
          ),
          h('label', { className: 'sdp-toggle' },
            h('input', { type: 'checkbox', checked: !!ep.final.delivered, onChange: (e) => setFinal('delivered', e.target.checked) }),
            T('finalDelivered'),
          ),
        ),
        h(Card, { title: T('finalChecks') },
          ['sound', 'color', 'subtitle', 'loudness'].map((k) => h('label', { className: 'sdp-toggle', key: k },
            h('input', {
              type: 'checkbox', checked: !!(ep.final.checks && ep.final.checks[k]),
              onChange: (e) => setCheck(k, e.target.checked),
            }),
            T({ sound: 'checkSound', color: 'checkColor', subtitle: 'checkSubtitle', loudness: 'checkLoudness' }[k]),
          )),
        ),
        h(Card, { title: T('exportTxt') },
          h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
            h(Btn, { variant: 'primary', onClick: () => exportEpisode(ep) }, T('finalExport')),
            h(Btn, { onClick: copyScript }, T('finalCopy')),
          ),
          str(ep.final.note).trim() ? null : h('div', { className: 'sdp-hint', style: { marginTop: '8px' } }, T('finalEmpty')),
        ),
      );
    }

    // ============================================================
    // 设置 / 小说 / 管理
    // ============================================================
    function SettingsModal() {
      const [form, setForm] = useState(null);
      const [keys, setKeys] = useState({ image: '', tts: '', vision: '', video: '' });
      const [clear, setClear] = useState({ image: false, tts: false, vision: false, video: false });
      useEffect(() => {
        api('settingsGet').then((r) => {
          const next = JSON.parse(JSON.stringify(r.settings || {}));
          next.video = next.video || { baseUrl: '', model: '', keySet: false, protocol: 'auto', size: '', pollSec: 5, timeoutSec: 900, seed: 0 };
          next.render = next.render || {
            ffmpeg: 'ffmpeg', ffprobe: 'ffprobe', height: 720, fps: 25, loudness: -14,
            burnSubtitles: false, fontName: 'Noto Sans CJK SC', fontsDir: '/system/fonts',
          };
          setForm(next);
        }).catch((e) => toast(String(e.message || e)));
      }, []);
      if (!form) {
        return h(Modal, { title: T('settingsTitle'), onClose: () => { S.modal = null; emit(); } }, h(Spinner, { label: T('loading') }));
      }
      const setSec = (sec, k, v) => setForm((f) => {
        const next = JSON.parse(JSON.stringify(f));
        next[sec][k] = v;
        return next;
      });
      const save = async () => {
        const patch = {};
        ['image', 'tts', 'vision', 'video'].forEach((sec) => {
          patch[sec] = Object.assign({}, form[sec], { apiKey: keys[sec] || '' });
          if (clear[sec]) patch[sec].clearKey = true;
        });
        if (form.render) patch.render = Object.assign({}, form.render);
        const ok = await saveSettings(patch);
        if (ok) { S.modal = null; emit(); }
      };
      const keyField = (sec) => h('div', null,
        h(TextInput, {
          value: keys[sec], type: 'password',
          placeholder: form[sec].keySet ? T('settingsApiKeySaved') : '',
          onChange: (v) => setKeys((k) => Object.assign({}, k, { [sec]: v })),
        }),
        h('label', { className: 'sdp-checkline' },
          h('input', { type: 'checkbox', checked: clear[sec], onChange: (e) => setClear((c) => Object.assign({}, c, { [sec]: e.target.checked })) }),
          T('settingsClearKey'),
        ),
      );
      const section = (sec, title, fields, note) => h('div', { className: 'sdp-settings-sec' },
        h('h4', null, title),
        h('div', { className: 'sdp-setting-grid' },
          h('label', null, T('settingsBaseUrl')),
          h(TextInput, { value: form[sec].baseUrl, placeholder: T('settingsBaseUrlPh'), onChange: (v) => setSec(sec, 'baseUrl', v) }),
          h('label', null, T('settingsApiKey')),
          keyField(sec),
          h('label', null, T('settingsModel')),
          h(TextInput, { value: form[sec].model, onChange: (v) => setSec(sec, 'model', v) }),
          fields || null,
        ),
        note ? h('div', { className: 'sdp-settings-note' }, note) : null,
      );
      return h(Modal, {
        title: T('settingsTitle'), onClose: () => { S.modal = null; emit(); },
        headActions: h(Btn, { variant: 'primary', onClick: save }, T('save')),
      },
        h('div', { className: 'sdp-hint', style: { marginBottom: '12px' } }, T('settingsHint')),
        h('div', { className: 'sdp-settings-sec' },
          h('h4', null, T('settingsTextModelTitle')),
          h('div', { className: 'sdp-settings-note' }, TF('settingsTextModel', {
            model: (S.h3Info && S.h3Info.route) || S.textRoute || '—',
          })),
        ),
        section('image', T('settingsImage'),
          [h('label', null, T('settingsSize')),
          h(TextInput, { value: form.image.size, placeholder: '1024x1536 / 留空按类型', onChange: (v) => setSec('image', 'size', v) })]),
        section('tts', T('settingsTTS'),
          [h('label', null, T('settingsVoice')),
          h(TextInput, { value: form.tts.voice, placeholder: 'alloy', onChange: (v) => setSec('tts', 'voice', v) }),
          h('label', null, T('settingsFormat')),
          h(TextInput, { value: form.tts.format, placeholder: 'mp3', onChange: (v) => setSec('tts', 'format', v) }),
          h('label', null, T('settingsSpeed')),
          h(TextInput, {
            value: form.tts.speed == null ? '' : String(form.tts.speed), placeholder: '1',
            onChange: (v) => setSec('tts', 'speed', v),
          })]),
        section('vision', T('settingsVision'),
          [h('label', null, ''),
          h('div', { className: 'sdp-hint' }, T('settingsVisionHint'))], T('settingsVisionHint')),
        section('video', T('settingsVideo'),
          [h('label', null, T('settingsProtocol')),
          h(Select, {
            value: form.video.protocol || 'auto',
            onChange: (v) => setSec('video', 'protocol', v),
            options: [
              { value: 'auto', label: T('settingsProtocolAuto') },
              { value: 'task', label: T('settingsProtocolTask') },
              { value: 'sora', label: T('settingsProtocolSora') },
              { value: 'h3', label: T('settingsProtocolH3') },
            ],
          }),
          h('label', null, T('settingsSize')),
          h(TextInput, {
            value: form.video.size || '',
            placeholder: T(form.video.protocol === 'h3' ? 'settingsSizePhH3' : 'settingsSizePhVideo'),
            onChange: (v) => setSec('video', 'size', v),
          }),
          h('label', null, T('settingsPollSec')),
          h(TextInput, { type: 'number', min: 1, step: 1, value: form.video.pollSec, onChange: (v) => setSec('video', 'pollSec', num(v, 5)) }),
          h('label', null, T('settingsTimeoutSec')),
          h(TextInput, { type: 'number', min: 30, step: 30, value: form.video.timeoutSec, onChange: (v) => setSec('video', 'timeoutSec', num(v, 900)) }),
          h('label', null, T('settingsSeed')),
          h(TextInput, {
            type: 'number', min: 0, step: 1, value: form.video.seed || '',
            placeholder: T('settingsSeedPh'),
            onChange: (v) => setSec('video', 'seed', Math.max(0, Math.floor(num(v, 0)))),
          })],
          T('settingsVideoHint') + ' ' + T('settingsVideoSeedHint')),
        h('div', { className: 'sdp-settings-sec' },
          h('h4', null, T('settingsRender')),
          h('div', { className: 'sdp-setting-grid' },
            h('label', null, T('settingsFfmpeg')),
            h(TextInput, { value: form.render.ffmpeg || '', placeholder: 'ffmpeg', onChange: (v) => setSec('render', 'ffmpeg', v) }),
            h('label', null, T('settingsFfprobe')),
            h(TextInput, { value: form.render.ffprobe || '', placeholder: 'ffprobe', onChange: (v) => setSec('render', 'ffprobe', v) }),
            h('label', null, T('settingsHeight')),
            h(TextInput, { type: 'number', min: 240, step: 30, value: form.render.height, onChange: (v) => setSec('render', 'height', num(v, 720)) }),
            h('label', null, T('settingsFps')),
            h(TextInput, { type: 'number', min: 12, step: 1, value: form.render.fps, onChange: (v) => setSec('render', 'fps', num(v, 25)) }),
            h('label', null, T('settingsLoudness')),
            h(TextInput, { type: 'number', min: -40, step: 1, value: form.render.loudness, onChange: (v) => setSec('render', 'loudness', num(v, -14)) }),
            h('label', null, T('settingsFont')),
            h(TextInput, { value: form.render.fontName || '', onChange: (v) => setSec('render', 'fontName', v) }),
            h('label', null, T('settingsFontsDir')),
            h(TextInput, { value: form.render.fontsDir || '', placeholder: '/system/fonts', onChange: (v) => setSec('render', 'fontsDir', v) }),
            h('label', null, T('settingsBurn')),
            h('label', { className: 'sdp-checkline' },
              h('input', { type: 'checkbox', checked: !!form.render.burnSubtitles, onChange: (e) => setSec('render', 'burnSubtitles', e.target.checked) }),
              T('settingsBurn'),
            ),
          ),
          h('div', { className: 'sdp-settings-note' }, T('settingsRenderHint')),
          S.renderInfo && S.renderInfo.ffmpeg && S.renderInfo.ffprobe && S.renderInfo.ffmpeg.ok && S.renderInfo.ffprobe.ok
            ? h('div', { className: 'sdp-okbox' }, T('renderOk') + ' · ' + String(S.renderInfo.ffmpeg.version || '').slice(0, 60))
            : h('div', { className: 'sdp-warnbox' }, TF('renderMissing', {
              msg: (S.renderInfo && S.renderInfo.ffmpeg && S.renderInfo.ffmpeg.error)
                || (S.renderInfo && S.renderInfo.ffprobe && S.renderInfo.ffprobe.error)
                || (S.renderInfo ? '?' : '宿主未重启：旧版本 ping 不返回 ffmpeg 状态'),
            })),
        ),
        h('div', { className: 'sdp-settings-sec' },
          h('h4', null, T('dataRoot')),
          h('div', { className: 'sdp-hint', style: { wordBreak: 'break-all' } }, S.root || '—'),
          h('div', { className: 'sdp-settings-note' }, T('dataRootHint')),
        ),
      );
    }

    // ============================================================
    // 提示词设置（0.31）
    // 六页：立项 / 设定资产 / 剧本 / 分镜 / 分镜优化 / 资产库（通用指令 + 每类资产一条规则）。
    // 留空 = 宿主 prompts.js 里的内置默认，所以 settings.json 只存真改过的那几条。
    // ============================================================
    const PROMPT_TABS = [
      { id: 'screenplay', label: 'promptsTabScreenplay', desc: 'promptsDescScreenplay', where: 'promptsWherePlugin' },
      { id: 'brief', label: 'promptsTabBrief', desc: 'promptsDescBrief', where: 'promptsWhereBoth' },
      { id: 'bible', label: 'promptsTabBible', desc: 'promptsDescBible', where: 'promptsWhereBoth' },
      { id: 'script', label: 'promptsTabScript', desc: 'promptsDescScript', where: 'promptsWhereAgent' },
      { id: 'shots', label: 'promptsTabShots', desc: 'promptsDescShots', where: 'promptsWhereAgent' },
      { id: 'shotOptimize', label: 'promptsTabShotOptimize', desc: 'promptsDescShotOptimize', where: 'promptsWherePlugin' },
      { id: 'asset', label: 'promptsTabAsset', desc: 'promptsDescAsset', where: 'promptsWherePlugin' },
      { id: 'style', label: 'promptsTabStyle', desc: 'promptsDescStyle', where: 'promptsWhereStyle' },
    ];
    // 资产库分类型的「规则」：文案用「角色 / 音色」这类说法（和资产库里的人物卡是同一类，只是这里按提示词口径叫）
    const ASSET_PROMPT_KEYS = [
      { kind: 'character', key: 'assetCharacter', label: 'promptsKindCharacter' },
      { kind: 'scene', key: 'assetScene', label: 'promptsKindScene' },
      { kind: 'sceneAngle', key: 'assetSceneAngle', label: 'promptsKindSceneAngle' },
      { kind: 'prop', key: 'assetProp', label: 'promptsKindProp' },
      { kind: 'storyboard', key: 'assetStoryboard', label: 'promptsKindStoryboard' },
      { kind: 'voice', key: 'assetVoice', label: 'promptsKindVoice' },
      { kind: 'variant', key: 'assetVariant', label: 'promptsKindVariant' },
      { kind: 'other', key: 'assetOther', label: 'promptsKindOther' },
    ];

    /**
     * 画风预设编辑器（0.33）：提示词设置 → 画风。一条 = 名字 + 画风描述。
     * 自动保存（0.7 秒防抖），切页 / 关窗时把还没落盘的那一次补上。
     */
    function StyleEditor() {
      const [draft, setDraft] = useState(null);
      const [status, setStatus] = useState('');
      const timer = useRef(0);
      const pending = useRef(null);
      useEffect(() => { if (!S.styles) loadStyles(); }, []);
      useEffect(() => () => {
        if (timer.current) clearTimeout(timer.current);
        const p = pending.current;
        pending.current = null;
        if (p) saveStyles(p).catch(() => { /* 关窗时的补存失败不打扰 */ });
      }, []);
      const list = draft != null ? draft : stylePresets();
      const commit = (next) => {
        setDraft(next);
        pending.current = next;
        setStatus('saving');
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          timer.current = 0;
          const p = pending.current;
          pending.current = null;
          if (!p) return;
          saveStyles(p)
            .then(() => setStatus('saved'))
            .catch((e) => { setStatus(''); toast(String((e && e.message) || e)); });
        }, 700);
      };
      const update = (i, patch) => commit(list.map((x, j) => (j === i ? Object.assign({}, x, patch) : x)));
      const remove = (i) => commit(list.filter((x, j) => j !== i));
      const add = () => commit(list.concat([{ id: uid('style'), name: '', prompt: '' }]));
      const restore = () => commit(arr(S.styles && S.styles.defaults).map((x) => Object.assign({}, x)));
      return h('div', { className: 'sdp-style-editor' },
        list.length
          ? list.map((x, i) => h('div', { className: 'sdp-style-row', key: x.id || i },
            h('div', { className: 'sdp-style-rowhead' },
              h(TextInput, { value: x.name, placeholder: T('styleNamePh'), onChange: (v) => update(i, { name: v }) }),
              h(Btn, { tiny: true, onClick: () => remove(i) }, T('styleRemove')),
            ),
            h(TextArea, {
              rows: 2, value: x.prompt, placeholder: T('stylePromptPh'),
              onChange: (v) => update(i, { prompt: v }),
            }),
          ))
          : h('div', { className: 'sdp-hint' }, T('styleEmpty')),
        h('div', { className: 'sdp-pset-foot' },
          h(Btn, { tiny: true, onClick: add }, T('styleAdd')),
          h(Btn, { tiny: true, onClick: restore }, T('styleRestore')),
          h('span', { className: 'sdp-pset-count' }, TF('stylePresetCount', { n: list.length })),
          status === 'saving' ? h('span', { className: 'sdp-pset-status' }, T('saving')) : null,
          status === 'saved' ? h('span', { className: 'sdp-pset-status' }, T('saved')) : null,
        ),
        h('div', { className: 'sdp-pset-note' }, T('styleSavedHint')),
      );
    }

    function PromptSettingsModal() {
      const tab = str(S.promptTab) || 'brief';
      const assetKey = str(S.promptAssetKey) || 'assetCharacter';
      // 草稿只放「这次打开窗口里改过的键」，没改的仍然读宿主值，省得两边打同步。
      const [draft, setDraft] = useState({});
      const [status, setStatus] = useState('');
      // 换页时把「已保存」收掉：状态说的是当前这一条，不是上一次操作。
      const setTab = (id) => { S.promptTab = id; setStatus(''); emit(); };
      const setAssetKey = (key) => { S.promptAssetKey = key; setStatus(''); emit(); };
      const taRef = useRef(null);
      const timer = useRef(0);
      const pending = useRef(null);
      const close = () => { S.modal = null; emit(); };
      useEffect(() => {
        if (!S.prompts) loadPrompts();
      }, []);
      // 关窗时把还没落盘的那一次补上：自动保存只在输入停下 0.7 秒后才触发。
      useEffect(() => () => {
        if (timer.current) clearTimeout(timer.current);
        const p = pending.current;
        pending.current = null;
        if (p) flushPromptSetting(p.key, p.text);
      }, []);
      const data = S.prompts;
      if (!data) {
        return h(Modal, { title: T('promptsTitle'), wide: true, onClose: close },
          S.promptsError
            ? h('div', null,
              h('div', { className: 'sdp-warnbox' }, S.promptsError),
              h('div', { style: { marginTop: '10px' } },
                h(Btn, { tiny: true, onClick: () => { S.promptsError = ''; emit(); loadPrompts(); } }, T('retry'))),
            )
            : h(Spinner, { label: T('loading') }),
        );
      }
      const stored = data.prompts || {};
      const defaults = data.defaults || {};
      const activeKey = tab === 'asset' ? assetKey : tab;
      const isStyleTab = tab === 'style';
      const valueOf = (k) => (draft[k] != null ? draft[k] : str(stored[k] || ''));
      const text = valueOf(activeKey);
      const changed = (k) => !!str(stored[k] || '').trim();
      const setText = (k, v) => {
        setDraft((d) => Object.assign({}, d, { [k]: v }));
        pending.current = { key: k, text: v };
        setStatus('saving');
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          timer.current = 0;
          const p = pending.current;
          pending.current = null;
          if (p) flushPromptSetting(p.key, p.text).then((ok) => setStatus(ok ? 'saved' : ''));
        }, 700);
      };
      const insertVar = (name) => {
        const el = taRef.current;
        const at = el && typeof el.selectionStart === 'number' ? el.selectionStart : text.length;
        const token = '{{' + name + '}}';
        setText(activeKey, text.slice(0, at) + token + text.slice(at));
        if (el) {
          setTimeout(() => {
            try { el.focus(); el.selectionStart = el.selectionEnd = at + token.length; } catch { /* 忽略 */ }
          }, 0);
        }
      };
      // 一个分组里任何一条被改过就打个点，不用逐页点开找。
      const groupChanged = (t) => (t.id === 'asset'
        ? ['assetSystem'].concat(ASSET_PROMPT_KEYS.map((x) => x.key)).some(changed)
        : t.id === 'style' ? styleChanged() : changed(t.id));
      // 画风整组是数组：和内置那一组一样就算「内置默认」。
      const styleChanged = () => {
        const def = arr(S.styles && S.styles.defaults);
        return JSON.stringify(stylePresets()) !== JSON.stringify(def);
      };
      const meta = PROMPT_TABS.find((t) => t.id === tab) || PROMPT_TABS[0];
      const vars = arr((data.placeholders || {})[activeKey]);
      const nav = h('div', { className: 'sdp-pset-nav', role: 'tablist' },
        PROMPT_TABS.map((t) => h('button', {
          key: t.id, type: 'button', role: 'tab', 'aria-selected': tab === t.id,
          className: 'sdp-pset-tab' + (tab === t.id ? ' is-on' : ''),
          title: groupChanged(t) ? T('promptsChanged') : undefined,
          onClick: () => setTab(t.id),
        },
          h('span', null, T(t.label)),
          groupChanged(t) ? h('span', { className: 'sdp-pset-dot', 'aria-hidden': 'true' }) : null,
        )),
      );
      const kinds = tab === 'asset'
        ? h('div', { className: 'sdp-pset-kinds' },
          ASSET_PROMPT_KEYS.map((it) => h('button', {
            key: it.key, type: 'button',
            className: 'sdp-pset-kind' + (assetKey === it.key ? ' is-on' : ''),
            onClick: () => setAssetKey(it.key),
          }, T(it.label))),
          h('span', { className: 'sdp-pset-kindsep', 'aria-hidden': 'true' }),
          h('button', {
            type: 'button',
            className: 'sdp-pset-kind' + (assetKey === 'assetSystem' ? ' is-on' : ''),
            onClick: () => setAssetKey('assetSystem'),
          }, T('promptsAssetSystem')),
        )
        : null;
      return h(Modal, {
        title: T('promptsTitle'), wide: true, onClose: close,
        headActions: h('span', { className: 'sdp-pset-status' },
          status === 'saving' ? T('saving')
            : status === 'saved' ? T('saved')
              : ((isStyleTab ? styleChanged() : changed(activeKey)) ? T('promptsCustomState') : T('promptsBuiltinState'))),
      },
        h('div', { className: 'sdp-pset' },
          nav,
          h('div', { className: 'sdp-pset-body' },
            h('div', { className: 'sdp-pset-head' },
              h('div', { style: { minWidth: '0' } },
                h('div', { className: 'sdp-pset-title' }, T(meta.label)),
                h('div', { className: 'sdp-pset-sub' }, T(meta.desc)),
              ),
              h('div', { className: 'sdp-pset-where' }, T(meta.where)),
            ),
            kinds,
            isStyleTab
              ? h(StyleEditor)
              : h(React.Fragment, null,
                vars.length
                  ? h('div', { className: 'sdp-pset-vars' },
                    h('span', null, T('promptsVarsLabel')),
                    vars.map((v) => h('button', {
                      key: v, type: 'button', className: 'sdp-pset-var',
                      title: T('promptsVarInsert'), onClick: () => insertVar(v),
                    }, '{{' + v + '}}')),
                  )
                  : null,
                ['shots','shotOptimize'].includes(activeKey)?h('div',{style:{padding:'10px 0',lineHeight:1.6}},
                  h('b',null,'H3 共用规则 · 199b7d0'),
                  h('div',null,'参考生成六字段，纯文本三字段。4–11 秒，段内可切镜。图片按挂载顺序，音色按发声人绑定。'),
                  h('small',null,activeKey==='shots'?'本页编辑镜头和表演偏好，项目创作模式在立项页设置。':'结构化分镜仅改镜头行，保留时间、台词和引用。普通旧稿使用全文审核。'),
                  /(?:一段只能一个镜头|每段最多一句|不切镜|4[-–]15 秒|at most 220 words|不超过 220 词)/i.test(text)?
                    h('p',{style:{color:'var(--sdp-warn-label)'}},'自定义模板可能与段长、多镜头或对白规则冲突，请核对。'):null):null,
                h(TextArea, {
                  inputRef: taRef, value: text, rows: 15,
                  placeholder: T('promptsEmptyHint'),
                  onChange: (v) => setText(activeKey, v),
                }),
                // 空着的时候把「现在就按这条走」的内置默认摊开，省得用户点开才知道默认写了什么。
                text.trim() ? null : h('div', { className: 'sdp-pset-default' },
                  h('div', { className: 'sdp-pset-default-label' }, T('promptsBuiltinPreview')),
                  h('div', { className: 'sdp-pset-default-body' }, str(defaults[activeKey] || '')),
                ),
                h('div', { className: 'sdp-pset-foot' },
                  h(Btn, { tiny: true, onClick: () => setText(activeKey, str(defaults[activeKey] || '')) }, T('promptsLoadDefault')),
                  h(Btn, { tiny: true, onClick: () => setText(activeKey, '') }, T('promptsReset')),
                  h(Btn, { tiny: true, onClick: () => copyText(text) }, T('copy')),
                  h('span', { className: 'sdp-pset-count' }, TF('promptsCount', { n: text.length })),
                ),
                h('div', { className: 'sdp-pset-note' }, T('promptsAgentHint')),
              ),
          ),
        ),
      );
    }

    /**
     * 立项卡头「生成立项」弹窗（0.46）。
     * 和剧本窗口同一套：提示词 tab 就是「提示词设置 → 立项」那条，素材 tab 看清读什么，
     * 已有内容时主按钮先要一次确认，再发 autoFill（stages: ['brief']）。
     */
    function BriefGenModal() {
      const p = S.project || {};
      const job = arr(S.jobs).find((j) => j.kind === 'autofill' && j.status === 'running'
        && j.projectId === p.id);
      const hasSource = hasStorySource(p);
      const doc = str(p.screenplay && p.screenplay.text).trim();
      const filled = ['logline', 'genre', 'audience', 'tone', 'notes'].some((k) => str(p.brief[k]).trim());
      const [tab, setTabState] = useState(() => (S.genTabBrief === 'prompt' ? 'prompt' : 'source'));
      const [armed, setArmed] = useState(false);
      const prompt = usePromptDraft('brief', () => setArmed(false));
      const close = () => { S.modal = null; emit(); };
      const setTab = (v) => { S.genTabBrief = v; setTabState(v); setArmed(false); };
      const goImport = () => { S.spGenTab = 'novel'; S.modal = 'screenplayGen'; emit(); };
      useEffect(() => {
        if (!armed) return undefined;
        const t = setTimeout(() => setArmed(false), 2600);
        return () => clearTimeout(t);
      }, [armed]);
      const model = (S.h3Info && S.h3Info.route) || S.textRoute || '';
      const canRun = !!p.id && !job && hasSource;
      const run = async () => {
        if (!canRun) return;
        // 五项里已有内容时先要一次确认，别让手写的立项被悄悄改写。
        if (filled && !armed) { setArmed(true); return; }
        await prompt.savePending();
        try {
          await runJob('autoFill', { projectId: p.id, stages: ['brief'], scope: 'all' });
          toast(T('briefStarted'));
          S.modal = null;
          emit();
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      return h(GenDialog, {
        title: T('briefGenTitle'), onClose: close, tab,
        // 0.46.2：「素材」排到最左并作为打开窗口的默认页——先读来源，再改提示词。
        tabs: [{ id: 'source', label: T('genTabSource') }, { id: 'prompt', label: T('briefGenTabPrompt') }],
        onTab: setTab,
        statusText: tab === 'prompt' ? promptStatusText(prompt) : '',
      },
        tab === 'source'
          ? h(StageSourceTab, {
            // 已有内容时警告框已经把「哪些会改 / 哪些不动」说全了，脚注就不再重复。
            note: filled ? '' : T('genSourceBriefNote'),
            preview: doc,
            modelText: model ? TF('spGenModel', { model }) : '',
            warn: h(React.Fragment, null,
              job ? h('div', { className: 'sdp-warnbox' }, TF('briefBusy', { msg: job.message || '' })) : null,
              filled ? h('div', { className: 'sdp-warnbox' }, T('briefGenOverwrite')) : null,
            ),
            // 0.46.2：主按钮就放在素材页页脚——“去剧本页”换成「生成立项」。
            actions: h(React.Fragment, null,
              h(Btn, { onClick: close }, T('cancel')),
              h(Btn, {
                variant: hasSource ? 'primary' : undefined,
                disabled: !canRun || !!job, onClick: run,
              }, job ? T('briefGenerating') : (armed ? T('spGenArmed') : T('briefGenerate'))),
              hasSource ? null : h(Btn, { variant: 'primary', onClick: goImport }, T('genGoImport')),
            ),
          })
          : h(React.Fragment, null,
            h('div', { className: 'sdp-hint' }, T('briefGenIntro')),
            job ? h('div', { className: 'sdp-warnbox' }, TF('briefBusy', { msg: job.message || '' })) : null,
            h(GenPromptEditor, { prompt, label: T('briefGenPromptLabel') }),
            filled ? h('div', { className: 'sdp-warnbox' }, T('briefGenOverwrite')) : null,
            !hasSource
              ? h('div', { className: 'sdp-warnbox' },
                T('genNeedSource'),
                h('div', { style: { marginTop: '8px' } },
                  h(Btn, { tiny: true, onClick: () => setTab('source') }, T('genGoSource'))),
              )
              : null,
            h('div', { className: 'sdp-spgen-foot' },
              h('span', { className: 'sdp-spgen-model' }, model ? TF('spGenModel', { model }) : ''),
              h(Btn, { onClick: close }, T('cancel')),
              h(Btn, {
                variant: 'primary', disabled: !canRun || !!job, onClick: run,
              }, job ? T('briefGenerating') : (armed ? T('spGenArmed') : T('briefGenerate'))),
            ),
          ),
      );
    }

    /**
     * 设定集卡头「生成设定集」弹窗（0.46 / 0.46.3）。
     * 和立项窗口同一套：素材页排最左、默认选中，直接只读预览剧本正文，页脚就是「生成设定集」；
     * 提示词 tab = 「提示词设置 → 设定资产」；素材 tab 额外列出已有条目数，说明同名合并规则。
     */
    function BibleGenModal() {
      const p = S.project || {};
      const job = arr(S.jobs).find((j) => j.kind === 'autofill' && j.status === 'running'
        && j.projectId === p.id);
      const hasSource = hasStorySource(p);
      const doc = str(p.screenplay && p.screenplay.text).trim();
      const filled = !!str(p.bible && p.bible.worldview).trim()
        || ['characters', 'scenes', 'props', 'voices'].some((k) => arr(p.bible[k]).length > 0);
      const [tab, setTabState] = useState(() => (S.genTabBible === 'prompt' ? 'prompt' : 'source'));
      const [armed, setArmed] = useState(false);
      const prompt = usePromptDraft('bible', () => setArmed(false));
      const close = () => { S.modal = null; emit(); };
      const setTab = (v) => { S.genTabBible = v; setTabState(v); setArmed(false); };
      const goImport = () => { S.spGenTab = 'novel'; S.modal = 'screenplayGen'; emit(); };
      useEffect(() => {
        if (!armed) return undefined;
        const t = setTimeout(() => setArmed(false), 2600);
        return () => clearTimeout(t);
      }, [armed]);
      const model = (S.h3Info && S.h3Info.route) || S.textRoute || '';
      const canRun = !!p.id && !job && hasSource;
      const run = async () => {
        if (!canRun) return;
        // 世界观 / 条目已有内容时先要一次确认（条目按同名合并，但世界观与风格锚会重写）。
        if (filled && !armed) { setArmed(true); return; }
        await prompt.savePending();
        try {
          await runJob('autoFill', { projectId: p.id, stages: ['bible'], scope: 'all' });
          toast(T('bibleStarted'));
          S.modal = null;
          emit();
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      const counts = h('div', { className: 'sdp-spgen-source-meta' },
        TF('genSourceEntities', {
          c: arr(p.bible.characters).length, s: arr(p.bible.scenes).length,
          p: arr(p.bible.props).length, v: arr(p.bible.voices).length,
        }));
      return h(GenDialog, {
        title: T('bibleGenTitle'), onClose: close, tab,
        tabs: [{ id: 'source', label: T('genTabSource') }, { id: 'prompt', label: T('bibleGenTabPrompt') }],
        onTab: setTab,
        statusText: tab === 'prompt' ? promptStatusText(prompt) : '',
      },
        tab === 'source'
          ? h(StageSourceTab, {
            // 已有条目时警告框已经写明同名合并规则，脚注就不再重复。
            note: filled ? '' : T('genSourceBibleNote'), extra: counts,
            preview: doc,
            modelText: model ? TF('spGenModel', { model }) : '',
            warn: h(React.Fragment, null,
              job ? h('div', { className: 'sdp-warnbox' }, TF('bibleBusy', { msg: job.message || '' })) : null,
              filled ? h('div', { className: 'sdp-warnbox' }, T('bibleGenOverwrite')) : null,
            ),
            actions: h(React.Fragment, null,
              h(Btn, { onClick: close }, T('cancel')),
              h(Btn, {
                variant: hasSource ? 'primary' : undefined,
                disabled: !canRun || !!job, onClick: run,
              }, job ? T('bibleGenerating') : (armed ? T('spGenArmed') : T('bibleGenerate'))),
              hasSource ? null : h(Btn, { variant: 'primary', onClick: goImport }, T('genGoImport')),
            ),
          })
          : h(React.Fragment, null,
            h('div', { className: 'sdp-hint' }, T('bibleGenIntro')),
            job ? h('div', { className: 'sdp-warnbox' }, TF('bibleBusy', { msg: job.message || '' })) : null,
            h(GenPromptEditor, { prompt, label: T('bibleGenPromptLabel') }),
            filled ? h('div', { className: 'sdp-warnbox' }, T('bibleGenOverwrite')) : null,
            !hasSource
              ? h('div', { className: 'sdp-warnbox' },
                T('genNeedSource'),
                h('div', { style: { marginTop: '8px' } },
                  h(Btn, { tiny: true, onClick: () => setTab('source') }, T('genGoSource'))),
              )
              : null,
            h('div', { className: 'sdp-spgen-foot' },
              h('span', { className: 'sdp-spgen-model' }, model ? TF('spGenModel', { model }) : ''),
              h(Btn, { onClick: close }, T('cancel')),
              h(Btn, {
                variant: 'primary', disabled: !canRun || !!job, onClick: run,
              }, job ? T('bibleGenerating') : (armed ? T('spGenArmed') : T('bibleGenerate'))),
            ),
          ),
      );
    }

    // 「生成资产卡」提示词页能改的那几条：通用指令 + assets 阶段真正会用到的几类规则。
    // 「场景机位」是 3 张标准机位卡共用的补充规则（0.38），不单独占一张卡。
    const ASSET_GEN_PROMPTS = [
      { key: 'assetSystem', label: 'promptsAssetSystem' },
      { key: 'assetCharacter', label: 'promptsKindCharacter' },
      { key: 'assetScene', label: 'promptsKindScene' },
      { key: 'assetSceneAngle', label: 'promptsKindSceneAngle' },
      { key: 'assetProp', label: 'promptsKindProp' },
      { key: 'assetVoice', label: 'promptsKindVoice' },
    ];

    /**
     * 资产库卡头「补齐设定集资产卡」→「生成资产卡」窗口（0.47）。
     * 和立项 / 设定集窗口同一套：素材页排最左、默认选中，页脚就是「生成资产卡」；
     * 提示词页 = 「提示词设置 → 资产库」那几条（同一份、自动保存）。
     * 执行的是宿主 autoFill 的 assets 阶段：建缺的卡 → 补空提示词 → 每张场景卡建 3 张标准机位变体卡。
     */
    function AssetGenModal() {
      const p = S.project || {};
      const job = arr(S.jobs).find((j) => j.kind === 'autofill' && j.status === 'running'
        && j.projectId === p.id);
      const plan = assetGenPlan(p);
      const hasBible = plan.entries.length > 0;
      const [tab, setTabState] = useState(() => (S.genTabAsset === 'prompt' ? 'prompt' : 'source'));
      const [armed, setArmed] = useState(false);
      // 记在 S 上：关窗再打开还停在刚改的那一类提示词上。
      const [assetKey, setAssetKey] = useState(() => (ASSET_GEN_PROMPTS.some((x) => x.key === S.assetGenKey)
        ? S.assetGenKey : 'assetSystem'));
      const prompt = usePromptDraft(assetKey, () => setArmed(false));
      const close = () => { S.modal = null; emit(); };
      const setTab = (v) => { S.genTabAsset = v; setTabState(v); setArmed(false); };
      const goBible = () => { S.stage = 'bible'; S.modal = null; emit(); };
      useEffect(() => {
        if (!armed) return undefined;
        const t = setTimeout(() => setArmed(false), 2600);
        return () => clearTimeout(t);
      }, [armed]);
      const model = (S.h3Info && S.h3Info.route) || S.textRoute || '';
      const canRun = !!p.id && !job && hasBible && plan.work > 0;
      // 会给已有卡写东西时才要第二次确认：补空提示词 / 升级旧版机位；只建新卡不用确认。
      const needConfirm = plan.emptyPrompt.length > 0 || plan.angleUpgrade > 0;
      const run = async () => {
        if (!canRun) return;
        if (needConfirm && !armed) { setArmed(true); return; }
        await prompt.savePending();
        try {
          await runJob('autoFill', { projectId: p.id, stages: ['assets'], scope: 'all' });
          toast(T('assetGenStarted'));
          S.modal = null;
          emit();
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      const actions = (withGo) => h(React.Fragment, null,
        h(Btn, { onClick: close }, T('cancel')),
        h(Btn, {
          variant: canRun ? 'primary' : undefined,
          disabled: !canRun || !!job, onClick: run,
        }, job ? T('assetGenGenerating') : (armed ? T('assetGenArmed') : T('assetGenGenerate'))),
        withGo && !hasBible
          ? h(Btn, { variant: 'primary', onClick: goBible }, T('assetGenGoBible'))
          : null,
      );
      // 「这次会做什么」：新建 / 补提示词 / 场景机位各一行，写在来源卡里。
      const planBlock = h('div', { className: 'sdp-assetgen-plan' },
        h('div', { className: 'sdp-assetgen-row' },
          h('span', { className: 'sdp-assetgen-dot', 'aria-hidden': 'true' }, '＋'),
          h('span', null, plan.missing.length
            ? TF('assetGenPlanNew', {
              n: plan.missing.length,
              names: plan.missing.map((m) => m.name).slice(0, 8).join('、') + (plan.missing.length > 8 ? '…' : ''),
            })
            : T('assetGenPlanNewNone')),
        ),
        h('div', { className: 'sdp-assetgen-row' },
          h('span', { className: 'sdp-assetgen-dot', 'aria-hidden': 'true' }, '✎'),
          h('span', null, plan.emptyPrompt.length
            ? TF('assetGenPlanFill', { n: plan.emptyPrompt.length })
            : T('assetGenPlanFillNone')),
        ),
        h('div', { className: 'sdp-assetgen-row' },
          h('span', { className: 'sdp-assetgen-dot', 'aria-hidden': 'true' }, '⌖'),
          h('span', null,
            (plan.angleNew || plan.angleUpgrade) ? [
              plan.angleNew ? TF('assetGenPlanAngles', { n: plan.angleNew }) : '',
              plan.angleUpgrade ? TF('assetGenPlanUpgrade', { n: plan.angleUpgrade }) : '',
            ].filter(Boolean).join('；') : T('assetGenPlanAnglesNone')),
        ),
      );
      const counts = TF('assetGenSourceMeta', {
        c: arr(p.bible.characters).length, s: arr(p.bible.scenes).length,
        p: arr(p.bible.props).length, v: arr(p.bible.voices).length,
        n: plan.scenes,
      });
      return h(GenDialog, {
        title: T('assetGenTitle'), onClose: close, tab,
        // 素材页排最左并默认选中：先看清这次会建哪些卡、补哪些提示词，再决定要不要改提示词。
        tabs: [{ id: 'source', label: T('genTabSource') }, { id: 'prompt', label: T('assetGenTabPrompt') }],
        onTab: setTab,
        statusText: tab === 'prompt' ? promptStatusText(prompt) : '',
      },
        tab === 'source'
          ? h(StageSourceTab, {
            source: { label: T('assetGenSource'), meta: counts },
            extra: planBlock,
            // 资产阶段不读剧本正文，那句「素材范围」的说明就别搬过来。
            rangeNote: '',
            note: T('assetGenNote'),
            warn: h(React.Fragment, null,
              job ? h('div', { className: 'sdp-warnbox' }, TF('assetGenBusy', { msg: job.message || '' })) : null,
              hasBible ? null : h('div', { className: 'sdp-warnbox' }, T('assetGenNoBible')),
              plan.emptyPrompt.length
                ? h('div', { className: 'sdp-warnbox' }, TF('assetGenWarnFill', { n: plan.emptyPrompt.length }))
                : null,
              plan.angleUpgrade
                ? h('div', { className: 'sdp-warnbox' }, TF('assetGenWarnUpgrade', { n: plan.angleUpgrade }))
                : null,
              hasBible && !plan.work && !job ? h('div', { className: 'sdp-hint' }, T('assetGenNothing')) : null,
            ),
            actions: actions(true),
            modelText: model ? TF('spGenModel', { model }) : '',
          })
          : h(React.Fragment, null,
            h('div', { className: 'sdp-hint' }, T('assetGenPromptIntro')),
            job ? h('div', { className: 'sdp-warnbox' }, TF('assetGenBusy', { msg: job.message || '' })) : null,
            h('div', { className: 'sdp-pset-kinds' },
              ASSET_GEN_PROMPTS.map((it) => h('button', {
                key: it.key, type: 'button',
                className: 'sdp-pset-kind' + (assetKey === it.key ? ' is-on' : ''),
                onClick: () => { S.assetGenKey = it.key; setAssetKey(it.key); setArmed(false); emit(); },
              }, T(it.label)))),
            h(GenPromptEditor, { prompt, label: T('assetGenPromptLabel') }),
            hasBible
              ? null
              : h('div', { className: 'sdp-warnbox' },
                T('assetGenNoBible'),
                h('div', { style: { marginTop: '8px' } },
                  h(Btn, { tiny: true, onClick: goBible }, T('assetGenGoBible')))),
            h('div', { className: 'sdp-spgen-foot' },
              h('span', { className: 'sdp-spgen-model' }, model ? TF('spGenModel', { model }) : ''),
              actions(false),
            ),
          ),
      );
    }

    /**
     * 分场剧本卡头「生成分场剧本」弹窗（0.48）。
     * 和立项 / 设定集窗口同一套：素材页排最左、默认选中，页脚就是「生成分场剧本」；
     * 提示词页 = 「提示词设置 → 分场剧本」。执行的是宿主 autoFill 的 script 阶段：
     * 默认 AI 分场，显式选择原文拆分时才跳过模型。
     */
    function ScriptGenModal() {
      const p = S.project || {};
      const ep = currentEpisode();
      const job = arr(S.jobs).find((j) => j.kind === 'autofill' && j.status === 'running'
        && j.projectId === p.id && (!j.episodeId || (ep && j.episodeId === ep.id)));
      const t=uiText;
      const [choice,setChoice]=useState({source:'auto',mode:'ai',custom:''});
      const [result,setResult]=useState(null);
      const [busy,setBusy]=useState(false);
      const [armed,setArmed]=useState(false);
      const [tab,setTabState]=useState(()=>S.genTabScript==='prompt'?'prompt':'source');
      const invalidate=()=>{setArmed(false);setResult(null);};
      const change=diff=>{invalidate();setChoice({...choice,...diff});};
      const prompt=usePromptDraft('script',invalidate);
      const chapters=arr(p.novel?.chapters);
      const material=scriptMaterial(p,ep,choice);
      const scenes=arr(ep.script.scenes);
      const copy=choice.mode==='copy';
      const hasSource=!!material.text;
      const valid=hasSource && (!copy || material.rows.length>0);
      const labels={auto:t('自动识别','Automatic'),full:t('完整剧本','Full screenplay'),
        episode:TF('scriptGenSourceDoc',{n:material.no}),chapter:t('小说章节原文','Novel chapter'),
        scenes:T('scriptGenSourceScenes'),custom:t('自定义输入','Custom text')};
      const close=()=>{S.modal=null;emit();};
      const setTab=v=>{setTabState(v);setArmed(false);};
      const args=()=>({projectId:p.id,episodeId:ep.id,scriptOptions:{
        source:choice.source,mode:choice.mode,custom:choice.source==='custom'?choice.custom:'',
        chapter:choice.source==='chapter'?choice.chapter:undefined,
        template:prompt.data?prompt.text:undefined,rev:S.rev}});
      const request=async generate=>{
        if (!valid || busy || job) return;
        if (generate && scenes.length && !armed) {setArmed(true);return;}
        setBusy(true);
        try {
          if (generate && !copy) await prompt.savePending();
          await flush();
          if (S.project!==p || currentEpisode()!==ep || S.modal!=='scriptGen') return;
          const input=args();
          if (generate) {
            if (result && result.key!==JSON.stringify(input)) throw Error(t('素材或设置已变化，请重新预览','Source changed. Preview again.'));
            await runJob('autoFill',{...input,stages:['script'],scope:'all'});
            toast(T('scriptGenStarted')); close();
          } else {
            const data=await api('previewScriptRequest',input);
            setResult({key:JSON.stringify(input),data});
            setTab('request');
          }
        } catch(e) {toast(String(e.message || e));}
        finally {setBusy(false);}
      };
      useEffect(()=>{
        if (!armed) return;
        const timer=setTimeout(()=>setArmed(false),4000);
        return ()=>clearTimeout(timer);
      },[armed]);
      const meta=(material.chapterTitle ? material.chapterTitle+' · ' : '')+material.text.length+t(' 字符',' characters')+' · '+
        (material.acts ? material.acts+t(' 幕',' acts') : material.rows.length+t(' 场',' scenes'))+
        ' · '+TF('scriptGenEntities',{n:scenes.length,s:arr(ep.shots).length});
      const picker=h(React.Fragment,null,
        h('div',{className:'sdp-toolbar'},
          h(Field,{label:t('素材来源','Source')},h(Select,{value:choice.source,
            options:Object.entries(labels).map(([value,label])=>({value,label})),
            onChange:source=>change({source,chapter:source==='chapter' ? String((chapters.find(c=>c.index===material.no)||chapters[0])?.index || '') : undefined})})),
          choice.source==='chapter' && chapters.length>0 && h(Field,{label:t('章节','Chapter')},
            h(Select,{value:choice.chapter,options:chapters.map(c=>({value:String(c.index),label:c.index+' · '+c.title})),onChange:chapter=>change({chapter})})),
          h(Field,{label:t('生成方式','Method')},h(Select,{value:choice.mode,onChange:mode=>change({mode}),
            options:[{value:'ai',label:t('AI 智能分场','AI scene breakdown')},{value:'copy',label:t('按原有结构拆分（不调用模型）','Extract scenes without AI')}]}))),
        choice.source==='custom' && h(TextArea,{value:choice.custom,rows:5,placeholder:t('粘贴素材，仅用于本次分场','Paste source for this run'),onChange:custom=>change({custom})}));
      const warn=h(React.Fragment,null,
        job && h('div',{className:'sdp-warnbox'},TF('scriptRunning',{msg:job.message||''})),
        scenes.length>0 && h('div',{className:'sdp-warnbox'},t('这一集已有 '+scenes.length+' 场。确认后会覆盖分场。场数和对应场头不变时沿用原绑定，其余旧分镜会解除场次关联。','This replaces existing scenes. Changed headings or counts may detach shots.')),
        !valid && h('div',{className:'sdp-warnbox'},!hasSource?t('这一集还没有可读的原文，请切换素材来源或粘贴正文。','No source. Select another source or paste text.'):t('没有识别到带正文的场或幕，请改用 AI 智能分场。','No scene headings with text. Use AI.')));
      const actions=h(React.Fragment,null,h(Btn,{onClick:close},T('cancel')),
        !hasSource && h(Btn,{onClick:()=>{S.stage='screenplay';close();}},T('scriptGenGoScreenplay')),
        h(Btn,{disabled:!valid||busy||!!job,onClick:()=>request(false)},copy?t('预览拆分结果','Preview scenes'):t('预览最终请求','Preview request')),
        h(Btn,{variant:'primary',disabled:!valid||busy||!!job,onClick:()=>request(true)},job?T('scriptGenerating'):armed?T('spGenArmed'):T('scriptGen')));
      const modelText=copy?T('scriptGenNoModel'):t('AI 分场可能产生费用','AI charges may apply');
      const preview=result?.data;
      const view=preview?.request;
      return h(GenDialog,{title:T('scriptGenTitle'),onClose:close,tab,onTab:setTab,
        tabs:[{id:'source',label:T('genTabSource')},{id:'prompt',label:T('scriptGenTabPrompt')},
          ...(result?[{id:'request',label:copy?t('拆分结果','Scenes'):t('最终请求','Request')}]:[])],
        statusText:tab==='prompt'?promptStatusText(prompt):''},
        tab==='source' ? h(StageSourceTab,{source:{label:labels[material.key],meta},extra:picker,
          preview:material.text,rangeNote:'',note:copy?t('仅提取带正文的场或幕，生成前可预览。','Only scenes with text are extracted.'):t('使用所选素材、立项、画风、设定集和资产清单。','Uses selected text, brief, style, bible and assets.'),
          warn,modelText,actions})
        : h(React.Fragment,null,
          tab==='request' && preview ? h('div',{className:'sdp-spgen-preview-body',style:{overflow:'auto',flex:1}},
            h('pre',{style:{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}},view?
              'System · '+view.system.length+'\n'+view.system+'\n\nUser\n'+view.prompt+'\n\nmaxTokens = '+view.maxTokens+' · temperature = '+view.temperature
              : arr(preview.rows).map((s,i)=>(i+1)+' · '+s.heading+'\n'+s.body).join('\n\n')))
          : h(React.Fragment,null,h('div',{className:'sdp-hint'},t('AI 分场使用此共享模板，修改会自动保存。原文拆分不使用模板。','Shared AI template. Edits autosave. Local extraction ignores this template.')),
            h(GenPromptEditor,{prompt,label:T('scriptGenPromptLabel')})),
          warn,h('div',{className:'sdp-spgen-foot'},h('span',{className:'sdp-spgen-model'},modelText),actions)));
    }


    // 导入后的自动完善阶段：顺序与宿主 autofill.js 一致，标签沿用左侧阶段栏的叫法。
    const NOVEL_AUTOFILL_STAGES = [
      { id: 'screenplay', label: 'stageScreenplay' },
      { id: 'brief', label: 'stageBrief' },
      { id: 'bible', label: 'stageBible' },
      { id: 'assets', label: 'stageAssets' },
      { id: 'script', label: 'stageScript' },
      { id: 'shots', label: 'stageShots' },
      { id: 'shotOptimize', label: 'novelAutoFillShot' },
    ];

    function NovelModal() {
      // 0.42：从「剧本」页进来时只做一件事——导入小说，紧接着按「提示词设置 → 整本剧本」生成剧本。
      const spOnly = S.novelMode === 'screenplay';
      const [text, setText] = useState(S.novelText || '');
      const [title, setTitle] = useState(S.novelTitle || '');
      const [createEpisodes, setCreateEpisodes] = useState(true);
      // 导入时顺手定画风 / 画幅（0.33）：画风写进设定集的视觉总锚，画幅写进立项。
      // 画风默认显示当前项目已经用的那一条预设；不选就一直保留原值。
      const curBrief = (S.project && S.project.brief) || {};
      const curAnchor = str(S.project && S.project.bible && S.project.bible.styleAnchor).trim();
      const curPreset = stylePresets().find((x) => str(x.prompt).trim() === curAnchor);
      const [styleTouch, setStyleTouch] = useState(null);
      const styleId = styleTouch != null ? styleTouch : (curPreset ? curPreset.id : '');
      const [aspect, setAspect] = useState(() => (SHOT_RATIOS.indexOf(str(curBrief.aspect)) >= 0 ? str(curBrief.aspect) : '9:16'));
      const [auto, setAuto] = useState(true);
      const [stages, setStages] = useState(() => NOVEL_AUTOFILL_STAGES.reduce((acc, it) => {
        acc[it.id] = spOnly ? it.id === 'screenplay' : true;
        return acc;
      }, {}));
      const [scope, setScope] = useState('all');
      const [busy, setBusy] = useState(false);
      const fileRef = useRef(null);
      const picked = NOVEL_AUTOFILL_STAGES.filter((it) => stages[it.id]).map((it) => it.id);
      const runStages = spOnly ? ['screenplay'] : (auto ? picked : []);
      const model = (S.h3Info && S.h3Info.route) || S.textRoute || '';
      useEffect(() => { if (!S.styles) loadStyles(); }, []);
      const onFile = (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!f) return;
        const r = new FileReader();
        r.onload = () => {
          setText(String(r.result || ''));
          if (!title) setTitle(f.name.replace(/\.[^.]+$/, ''));
        };
        r.readAsText(f);
      };
      const run = async () => {
        if (!text.trim()) { toast(T('novelNoText')); return; }
        setBusy(true);
        try {
          // 提示词那一页可能还有没落盘的编辑：先存完再导入，生成用的就是刚改的那一版。
          if (props.beforeRun) await props.beforeRun();
          S.novelText = text; S.novelTitle = title;
          const imported = await api('novelImport', {
            // 剧本模式必须有集才有剧本可写：分章建集强制打开（控件上已置灰勾选）。
            id: S.project.id, text, title: title || S.project.name,
            createEpisodes: spOnly ? true : createEpisodes,
            styleId, aspect, stages: runStages, scope: spOnly ? 'all' : scope,
          });
          if (imported.project) replaceProject(imported.project);
          await refreshProjects();
          if (imported.job) {
            S.jobs = [imported.job].concat(arr(S.jobs).filter((j) => j.id !== imported.job.id));
            ensureJobPolling();
          }
          const target = imported.project && imported.project.episodes.find((e) => e.chapterIndex === 1);
          if (target) {
            S.episodeId = target.id;
            // 0.39：默认落在「剧本」页——导入后第一步就是生成整本剧本，用户能看着它长出来。
            S.stage = spOnly || (auto && picked.includes('screenplay')) ? 'screenplay'
              : (auto && picked.includes('brief') ? 'brief' : 'script');
          }
          toast(imported.job
            ? (spOnly
              ? TF('spImportNovelStarted', { n: (imported.chapters || []).length })
              : T('novelStarted'))
            : TF('novelImported', { n: (imported.chapters || []).length, m: imported.created || 0 }));
          S.modal = null;
          S.novelMode = null;
          emit();
        } catch (e) {
          toast(String((e && e.message) || e));
        } finally {
          setBusy(false);
        }
      };
      return h(Modal, {
        title: spOnly ? T('spImportNovelTitle') : T('novelTitle'),
        onClose: () => { S.modal = null; S.novelMode = null; emit(); },
        headActions: h(Btn, {
          variant: 'primary', onClick: run, disabled: busy,
        }, busy ? T('loading') : (spOnly ? T('spImportNovelRun') : (auto && picked.length ? T('novelImportAuto') : T('novelImport')))),
      },
        h('div', { className: 'sdp-hint', style: { marginBottom: '10px' } }, spOnly ? T('spImportNovelHint') : T('novelHint')),
        h(Field, { label: T('novelName') },
          h(TextInput, { value: title, placeholder: T('novelName'), onChange: setTitle }),
        ),
        h(Field, { label: T('novelText') },
          h(TextArea, { value: text, rows: 12, placeholder: T('novelTextPh'), onChange: setText }),
        ),
        h('div', { className: 'sdp-novel-row' },
          h(Btn, { onClick: () => fileRef.current && fileRef.current.click() }, T('novelFile')),
          h('input', { ref: fileRef, type: 'file', accept: '.txt,.md,text/plain', style: { display: 'none' }, onChange: onFile }),
          h('label', { className: 'sdp-checkline', title: spOnly ? T('spImportNovelHint') : undefined },
            h('input', {
              type: 'checkbox', checked: spOnly ? true : createEpisodes, disabled: spOnly,
              onChange: (e) => setCreateEpisodes(e.target.checked),
            }),
            T('novelCreateEpisodes'),
          ),
          spOnly ? null : h(React.Fragment, null,
            h('span', { className: 'sdp-novel-spec-gap', 'aria-hidden': 'true' }),
            h('label', { className: 'sdp-novel-spec-item' },
              h('span', { className: 'sdp-novel-spec-label' }, T('novelStyle')),
              h(Select, { label: T('novelStyle'), value: styleId, onChange: setStyleTouch, options: styleOptions() }),
            ),
            h('label', { className: 'sdp-novel-spec-item' },
              h('span', { className: 'sdp-novel-spec-label' }, T('novelAspect')),
              h(Select, {
                label: T('novelAspect'), value: aspect, onChange: setAspect,
                options: SHOT_RATIOS.map((r) => ({ value: r, label: NOVEL_ASPECT_LABEL[r] || r })),
              }),
            ),
          ),
        ),
        spOnly ? null : h('div', { className: 'sdp-hint', style: { margin: '6px 0 8px' } }, T('novelSpecHint')),
        spOnly || stylePresets().length ? null : h('div', { className: 'sdp-hint', style: { margin: '-4px 0 8px' } }, T('novelStyleEmpty')),
        spOnly
          ? h(React.Fragment, null,
            model
              ? h('div', { className: 'sdp-hint', style: { marginTop: '8px' } }, TF('spImportNovelModel', { model }))
              : h('div', { className: 'sdp-warnbox' }, T('autofillNeedModel')),
          )
          : h('div', { className: 'sdp-autofill' },
          h('label', { className: 'sdp-checkline sdp-autofill-toggle' },
            h('input', { type: 'checkbox', checked: auto, onChange: (e) => setAuto(e.target.checked) }),
            h('b', null, T('novelAutoFill')),
          ),
          auto ? h(React.Fragment, null,
            h('div', { className: 'sdp-autofill-head' },
              h('span', null, T('novelAutoFillStages')),
              h('div', { className: 'sdp-autofill-head-actions' },
                h('button', {
                  type: 'button', className: 'sdp-autofill-mini',
                  onClick: () => setStages(NOVEL_AUTOFILL_STAGES.reduce((acc, it) => { acc[it.id] = true; return acc; }, {})),
                }, T('novelAutoFillAll')),
                h('button', {
                  type: 'button', className: 'sdp-autofill-mini',
                  onClick: () => setStages(NOVEL_AUTOFILL_STAGES.reduce((acc, it) => { acc[it.id] = false; return acc; }, {})),
                }, T('novelAutoFillNone')),
              ),
            ),
            h('div', { className: 'sdp-autofill-grid' }, NOVEL_AUTOFILL_STAGES.map((it) => h('label', {
              key: it.id, className: 'sdp-checkline',
            },
              h('input', {
                type: 'checkbox', checked: !!stages[it.id],
                onChange: (e) => setStages((s) => Object.assign({}, s, { [it.id]: e.target.checked })),
              }),
              T(it.label),
            ))),
            h('div', { className: 'sdp-hint' }, T('novelScriptNote')),
            h('div', { className: 'sdp-autofill-scope' },
              h('span', null, T('novelAutoFillScope')),
              h(Select, {
                value: scope, onChange: setScope,
                options: [
                  { value: 'all', label: T('novelAutoFillScopeAll') },
                  { value: 'first', label: T('novelAutoFillScopeFirst') },
                ],
              }),
            ),
            model
              ? h('div', { className: 'sdp-hint' }, TF('novelAutoFillHint', { model }))
              : h('div', { className: 'sdp-warnbox' }, T('autofillNeedModel')),
            h('div', { className: 'sdp-hint' }, T('novelAutoFillAssetNote')),
            h('div', { className: 'sdp-warnbox' }, T('novelAutoFillWarn')),
          ) : null,
        ),
      );
    }


    function ManageModal() {
      const [name, setName] = useState('');
      const [epTitle, setEpTitle] = useState('');
      const [busy, setBusy] = useState(false);
      const fileRef = useRef(null);
      const project = S.project;
      const create = async () => {
        if (!name.trim()) return;
        setBusy(true);
        try {
          await createProject(name.trim());
          setName('');
          toast(T('saved'));
        } catch (e) { toast(String((e && e.message) || e)); }
        finally { setBusy(false); }
      };
      const renameProject = async (id, value) => {
        if (!value.trim()) return;
        if (project && id === project.id) { mutate((p) => { p.name = value; }); return; }
        try {
          const r = await api('projectGet', { id });
          const doc = Object.assign({}, r.project, { name: value });
          await api('projectSave', { id, project: doc, baseRev: r.rev });
          await refreshProjects();
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      const removeProject = async (id) => {
        try {
          await api('projectDelete', { id });
          await refreshProjects();
          if (project && id === project.id) {
            if (S.projects.length) await openProject(S.projects[0].id);
            else { S.project = null; S.ready = true; emit(); }
          }
          emit();
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      const addEpisode = () => {
        if (!project) return;
        const ep0 = blankEpisode(epTitle.trim() || '第' + (project.episodes.length + 1) + '集');
        mutate((p) => { p.episodes.push(ep0); });
        S.episodeId = ep0.id;
        setEpTitle('');
        emit();
      };
      const exportProject = async (id) => {
        try {
          const r = await api('projectGet', { id });
          downloadText(sanitizeFilename(r.project.name) + '.json', JSON.stringify(r.project, null, 2));
        } catch (e) { toast(String((e && e.message) || e)); }
      };
      const onImport = (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = '';
        if (!f) return;
        const r = new FileReader();
        r.onload = async () => {
          try {
            const parsed = JSON.parse(String(r.result || ''));
            const items = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.projects) ? parsed.projects : [parsed]);
            let lastId = '';
            for (const item of items) {
              if (!item || typeof item !== 'object') continue;
              const cr = await api('projectCreate', { name: str(item.name) || '导入项目' });
              const doc = Object.assign({}, item, { id: cr.project.id });
              await api('projectSave', { id: cr.project.id, project: doc, baseRev: cr.rev });
              lastId = cr.project.id;
            }
            await refreshProjects();
            if (lastId) await openProject(lastId);
            toast(T('projectImported'));
            emit();
          } catch (err) { toast(String((err && err.message) || err)); }
        };
        r.readAsText(f);
      };
      const loadSample = async () => {
        setBusy(true);
        try {
          await createProject('门缝里的字条', demoProject());
          S.modal = null;
          toast(T('sample'));
          emit();
        } catch (e) { toast(String((e && e.message) || e)); }
        finally { setBusy(false); }
      };
      return h(Modal, {
        title: T('manage'), wide: true, onClose: () => { S.modal = null; emit(); },
        headActions: h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
          h(Btn, { onClick: loadSample, disabled: busy }, T('sample')),
          h(Btn, { onClick: () => fileRef.current && fileRef.current.click() }, T('importProject')),
          h('input', { ref: fileRef, type: 'file', accept: '.json,application/json', style: { display: 'none' }, onChange: onImport }),
        ),
      },
        h('section', { className: 'sdp-modal-section' },
          h('div', { className: 'sdp-modal-label' }, T('manageProjects')),
          S.projects.map((p) => h('div', { key: p.id, className: 'sdp-listrow' + (project && p.id === project.id ? ' is-active' : '') },
            h(TextInput, { value: p.id === (project && project.id) ? project.name : p.name, onChange: (v) => renameProject(p.id, v) }),
            h('span', { className: 'sdp-count' }, p.episodeCount + ' ' + T('episode') + ' · ' + p.assetCount + ' ' + T('items')),
            p.id === (project && project.id) ? null : h(Btn, { tiny: true, onClick: () => openProject(p.id) }, T('switchTo')),
            h(Btn, { tiny: true, onClick: () => exportProject(p.id) }, 'JSON'),
            h(DeleteBtn, { onDelete: () => removeProject(p.id) }),
          )),
          h('div', { className: 'sdp-newrow' },
            h(TextInput, { value: name, placeholder: T('newProjectPh'), onChange: setName }),
            h(Btn, { onClick: create, disabled: !name.trim() || busy }, '+ ' + T('add')),
          ),
        ),
        project ? h('section', { className: 'sdp-modal-section' },
          h('div', { className: 'sdp-modal-label' }, T('manageEpisodes') + ' · ' + project.name),
          project.episodes.map((ep) => h('div', { key: ep.id, className: 'sdp-listrow' + (ep.id === S.episodeId ? ' is-active' : '') },
            h(TextInput, {
              value: ep.title,
              onChange: (v) => mutate((p) => { const e = p.episodes.find((x) => x.id === ep.id); if (e) e.title = v; }),
            }),
            ep.chapterIndex != null ? h('span', { className: 'sdp-count' }, TF('episodeChapter', { n: ep.chapterIndex })) : null,
            ep.id === S.episodeId ? null : h(Btn, { tiny: true, onClick: () => { selectEpisode(ep.id); } }, T('switchTo')),
            h(DeleteBtn, {
              onDelete: () => {
                mutate((p) => {
                  p.episodes = p.episodes.filter((x) => x.id !== ep.id);
                  if (!p.episodes.length) p.episodes.push(blankEpisode('第1集'));
                });
                if (S.episodeId === ep.id) S.episodeId = currentProject().episodes[0].id;
                emit();
              },
            }),
          )),
          h('div', { className: 'sdp-newrow' },
            h(TextInput, { value: epTitle, placeholder: T('newEpisodePh'), onChange: setEpTitle }),
            h(Btn, { onClick: addEpisode }, '+ ' + T('add')),
          ),
        ) : null,
        h('section', { className: 'sdp-modal-section' },
          h('div', { className: 'sdp-modal-label' }, T('dataRoot')),
          h('div', { className: 'sdp-hint', style: { wordBreak: 'break-all' } }, S.root || '—'),
          h('div', { className: 'sdp-hint' }, T('dataLocal')),
        ),
      );
    }

    // ============================================================
    // 页面
    // ============================================================
    function PanelIcon(props) {
      return h('span', { style: { display: 'inline-flex', color: 'currentColor' } },
        h(MarkIcon, { size: (props && props.size) || 18 }),
      );
    }
    // 阶段页不再有大标题与说明（0.21 起连带阶段检查一起移除），只留一行
    // 「第 N 步 / 共 M 步」；页面标题只给读屏，进度看左侧阶段栏，闸门看 sdp_status。
    function StageHead(props) {
      const { stage } = props;
      const meta = STAGES.find((s) => s.id === stage) || STAGES[0];
      return h('div', { className: 'sdp-stage-head' },
        h('h1', { className: 'sdp-sr-only' }, T(meta.title)),
        h('div', { className: 'sdp-eyebrow' }, TF('stageOf', { n: meta.n, total: STAGES.length })),
      );
    }
    function Rail(props) {
      const { project, ep } = props;
      const done = STAGES.filter((s) => checkStage(project, s.id, ep).ok).length;
      const item = (s) => {
        const chk = checkStage(project, s.id, ep);
        return h('button', {
          key: s.id, type: 'button',
          className: 'sdp-stageitem' + (S.stage === s.id ? ' is-active' : '') + (chk.ok ? ' is-done' : ''),
          onClick: () => nav(s.id),
          title: T(s.desc),
        },
          h('span', { className: 'sdp-num' }, chk.ok ? '✓' : String(s.n).padStart(2, '0')),
          h('span', { className: 'sdp-stagename' }, T(s.title)),
          h('span', { className: 'sdp-stagebadge' }, stageBadge(project, s.id, ep)),
        );
      };
      return h('aside', { className: 'sdp-rail' },
        h('div', { className: 'sdp-rail-head' },
          h('span', { className: 'sdp-rail-title' }, T('stageRail')),
          h('span', { className: 'sdp-rail-progress' }, done + '/' + STAGES.length),
        ),
        h('div', { className: 'sdp-bar' }, h('i', { style: { width: (done / STAGES.length * 100) + '%' } })),
        h('div', { className: 'sdp-rail-list' },
          h('div', { className: 'sdp-rail-group' }, T('projectGroup')),
          PROJECT_STAGES.map(item),
          h('div', { className: 'sdp-rail-group' }, T('episodeGroup')),
          EPISODE_STAGES.map(item),
        ),
        h('div', { className: 'sdp-rail-stat' },
          h('div', { className: 'sdp-rail-statrow' }, h('span', null, T('scenes')), h('b', null, ep ? ep.script.scenes.length : 0)),
          h('div', { className: 'sdp-rail-statrow' }, h('span', null, T('segments')), h('b', null, ep ? ep.shots.length : 0)),
          h('div', { className: 'sdp-rail-statrow' }, h('span', null, T('seconds')), h('b', null, ep ? fmt(episodeStats(ep).seconds) : 0)),
          h('div', { className: 'sdp-rail-statrow' }, h('span', null, T('stageAssets')), h('b', null, libraryAssets(project).length)),
        ),
        h('div', { className: 'sdp-rail-note' }, T('dataLocal')),
      );
    }
    function Lightbox() {
      const box = S.lightbox;
      useEffect(() => {
        if (!box) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') closeLightbox(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [box]);
      if (!box) return null;
      return h('div', {
        className: 'sdp-lightbox',
        onClick: (e) => { if (e.target === e.currentTarget) closeLightbox(); },
      },
        h('button', { type: 'button', className: 'sdp-lightbox-close', title: T('lightboxClose'), onClick: closeLightbox }, '×'),
        h('img', { src: box.src, alt: box.title }),
        box.title ? h('div', { className: 'sdp-lightbox-cap' }, box.title) : null,
      );
    }
    function Page() {
      useStore();
      const mounted = useRef(false);
      useEffect(() => {
        if (mounted.current) return;
        mounted.current = true;
        if (S.ready && S.project) return;
        boot();
      }, []);
      if (S.loading) return h('div', { className: 'sdp-page' }, h('div', { className: 'sdp-loading' }, h(Spinner, { label: T('loading') })));
      if (S.error) {
        return h('div', { className: 'sdp-page' },
          h('div', { className: 'sdp-errorbox' },
            h('div', { style: { fontWeight: 700, marginBottom: '6px' } }, T('loadFailed')),
            h('div', { style: { wordBreak: 'break-word' } }, S.error),
            h('div', { style: { marginTop: '12px' } },
              h(Btn, { variant: 'primary', onClick: () => { S.error = ''; boot(); } }, T('retry')),
            ),
          ),
        );
      }
      if (!S.project) {
        return h('div', { className: 'sdp-page' },
          h('header', { className: 'sdp-top' },
            h('div', { className: 'sdp-brand' },
              h('div', { className: 'sdp-mark' }, h(MarkIcon, { size: 24 })),
              h('div', { className: 'sdp-brandtext' },
                h('div', { className: 'sdp-brandname' }, T('panel')),
                h('div', { className: 'sdp-tagline' }, T('tagline')),
              ),
            ),
          ),
          h('div', { className: 'sdp-empty-page' },
            h('div', { className: 'sdp-empty-page-card' },
              h('h2', null, T('emptyPage')),
              h('p', null, T('descBrief')),
              h('div', { style: { display: 'flex', gap: '8px', justifyContent: 'center', flexWrap: 'wrap' } },
                h(Btn, { variant: 'primary', onClick: () => createProject(T('newProject')) }, T('createFirst')),
                h(Btn, { onClick: () => createProject('门缝里的字条', demoProject()) }, T('sample')),
              ),
            ),
          ),
          S.modal ? h(ManageModal) : null,
          S.toast ? h('div', { className: 'sdp-toast' }, S.toast) : null,
        );
      }
      const project = S.project;
      const ep = currentEpisode();
      const content = {
        screenplay: () => h(ScreenplayStage, { project }),
        brief: () => h(BriefStage, { project }),
        bible: () => h(BibleStage, { project }),
        assets: () => h(AssetsStage, { project }),
        script: () => (ep ? h(ScriptStage, { project, ep }) : null),
        shots: () => (ep ? h(ShotsStage, { project, ep }) : null),
        final: () => (ep ? h(FinalStage, { project, ep }) : null),
      }[S.stage] || (() => null);
      const saveLabel = S.conflict ? T('conflictTitle') : S.saving ? T('saving') : S.dirty ? T('unsaved') : T('saved');
      const addEpisode = () => {
        const ep0 = blankEpisode('第' + (project.episodes.length + 1) + '集');
        mutate((p) => { p.episodes.push(ep0); });
        S.episodeId = ep0.id;
        S.stage = 'script';
        emit();
      };
      const autoJob = arr(S.jobs).find((j) => j.kind === 'autofill'
        && j.projectId === project.id && j.status === 'running');
      const notices = h(React.Fragment, null,
        autoJob ? h('div', { className: 'sdp-banner sdp-autofill-banner' },
          h('div', { style: { flex: '1 1 100%' } },
            h('b', null, T('autofillTitle')),
            h('div', null, TF('autofillProgress', {
              p: Math.round(num(autoJob.progress, 0) * 100),
              msg: autoJob.message || '',
            })),
            h('div', { className: 'sdp-bar', style: { margin: '8px 0 0' } },
              h('i', { style: { width: Math.round(num(autoJob.progress, 0) * 100) + '%' } })),
          ),
        ) : null,
        S.conflict ? h('div', { className: 'sdp-banner' },
          h('div', null, h('b', null, T('conflictTitle')), h('div', null, T('conflictBody'))),
          h('div', { className: 'sdp-banner-actions' },
            h(Btn, { tiny: true, onClick: () => { replaceProject(S.conflict.project); toast(T('synced')); } }, T('loadCloud')),
            h(Btn, {
              tiny: true, variant: 'primary',
              onClick: async () => {
                const rv = S.conflict.rev;
                S.conflict = null; emit();
                const r = await saveNow(rv);
                if (r && !r.conflict) toast(T('saved'));
              },
            }, T('overwriteCloud')),
          ),
        ) : null,
        hostNeedsRestart()
          ? h('div', { className: 'sdp-banner' },
            h('div', null, h('b', null, T('hostOldTitle')), h('div', null, T('hostOldBody'))),
          )
          : (!str(S.hostVersion) || hostSupportsVariants()
            ? null
            : h('div', { className: 'sdp-banner' },
              h('div', null, h('b', null, T('hostVariantTitle')), h('div', null, T('hostVariantBody'))),
            )),
        S.help ? h('div', { className: 'sdp-help' },
          h('div', { className: 'sdp-help-title' }, T('helpTitle')),
          h('div', { className: 'sdp-help-body' }, T('helpBody')),
        ) : null,
      );
      return h('div', { className: 'sdp-page' },
        h('header', { className: 'sdp-top' },
          h('div', { className: 'sdp-brand' },
            h('div', { className: 'sdp-mark' }, h(MarkIcon, { size: 24 })),
            h('div', { className: 'sdp-brandtext' },
              h('div', { className: 'sdp-brandname' }, T('panel')),
              h('div', { className: 'sdp-tagline' }, T('tagline')),
            ),
          ),
          h('div', { className: 'sdp-sep' }),
          h('button', { type: 'button', className: 'sdp-projectbtn', onClick: () => { S.modal = 'manage'; emit(); } },
            h('span', { className: 'sdp-pname' }, project.name),
            h('span', { className: 'sdp-caret' }, '▾'),
          ),
          h('div', { className: 'sdp-tabs', role: 'tablist', title: TF('episodeTabsHint', { n: 5 }) }, episodeTabWindow(project.episodes, S.episodeId).map((e) => h('button', {
            key: e.id, type: 'button', role: 'tab', 'aria-selected': e.id === S.episodeId,
            className: 'sdp-tab' + (e.id === S.episodeId ? ' is-active' : ''),
            onClick: () => selectEpisode(e.id),
          }, e.title))),
          h('button', { type: 'button', className: 'sdp-tab is-add', onClick: addEpisode }, '+ ' + T('episode')),
          h('div', { className: 'sdp-actions' },
            h('span', { className: 'sdp-statusline' }, saveLabel),
            h(Btn, { onClick: () => { S.novelMode = null; S.modal = 'novel'; emit(); } }, T('novel')),
            h(Btn, { onClick: openPrompts }, T('prompts')),
            h(Btn, { onClick: () => { S.modal = 'settings'; emit(); loadSettings(); } }, T('settings')),
            h(Btn, { onClick: () => { S.help = !S.help; emit(); } }, '?'),
          ),
        ),
        h('div', { className: 'sdp-body' },
          h(Rail, { project, ep }),
          h('main', { className: 'sdp-main' + (S.stage === 'shots' && ep ? ' is-wide' : '') },
            h('div', { className: 'sdp-inner' + (S.stage === 'shots' && ep ? ' is-wide' : '') },
              S.stage === 'shots' && ep
                ? h(ShotsWorkspace, { key:project.id + "/" + ep.id, project, ep, notices })
                : h(React.Fragment, null,
                  notices,
                  h(StageHead, { project, ep, stage: S.stage }),
                  content(),
                ),
            ),
          ),
        ),
        S.modal === 'settings' ? h(SettingsModal) : null,
        S.modal === 'prompts' ? h(PromptSettingsModal) : null,
        S.modal === 'screenplayGen' ? h(ScreenplayGenModal) : null,
        S.modal === 'briefGen' ? h(BriefGenModal) : null,
        S.modal === 'bibleGen' ? h(BibleGenModal) : null,
        S.modal === 'variantBatch' && S.project ? h(VariantBatchModal,{project:S.project}) : null,
        S.modal === 'variantReport' && S.variantReport?.projectId===S.project?.id ? h(VariantBatchModal,{project:S.project,report:S.variantReport}) : null,
        S.modal === 'newScene' && currentEpisode() ? h(NewSceneModal,{project:S.project,ep:currentEpisode()}) : null,
        S.modal === 'assetGen' ? h(AssetGenModal) : null,
        S.modal === 'scriptGen' && currentEpisode() ? h(ScriptGenModal,{key:currentEpisode().id}) : null,
        S.modal === 'novel' ? h(NovelModal) : null,
        S.modal === 'manage' ? h(ManageModal) : null,
        S.modal === 'assetPick' ? h(AssetPickerModal) : null,
        S.modal === 'variants' ? h(VariantModal) : null,
        h(AssetEditorModal),
        h(Lightbox),
        S.toast ? h('div', { className: 'sdp-toast' }, S.toast) : null,
      );
    }

    class PanelErrorBoundary extends React.Component {
      constructor(props) { super(props); this.state = { err: null }; }
      static getDerivedStateFromError(err) { return { err }; }
      render() {
        if (this.state.err) {
          return h('div', { className: 'sdp-page', style: { padding: '28px' } },
            h('div', { style: { fontFamily: 'var(--sdp-serif)', fontSize: '20px', marginBottom: '8px' } }, '短剧流水线渲染出错'),
            h('pre', { style: { whiteSpace: 'pre-wrap', fontSize: '12px', color: 'var(--sdp-ink2)' } }, String((this.state.err && this.state.err.stack) || this.state.err)),
            h('button', { type: 'button', className: 'sdp-btn is-primary', style: { marginTop: '14px' }, onClick: () => this.setState({ err: null }) }, '重试'),
          );
        }
        return this.props.children;
      }
    }
    /** 集数页签只显示当前集前后各 2 集（最多 5 个）；集数不足时全显示。 */
    function episodeTabWindow(episodes, activeId) {
      const list = arr(episodes);
      const size = 5;
      if (list.length <= size) return list;
      const found = list.findIndex((e) => e.id === activeId);
      const idx = found >= 0 ? found : 0;
      const from = Math.min(Math.max(0, idx - 2), list.length - size);
      return list.slice(from, from + size);
    }

    function PanelRoot() { return h(PanelErrorBoundary, null, h(Page)); }

    // ============================================================
    // 插件入口
    // ============================================================
    return {
      inject: ['slots', 'locale', 'sidebarRightTabs'],
      apply(ctx) {
        CTX = ctx;
        ctx.effect(() => ctx.locale.register(NS, { zh: DICT_ZH, en: DICT_EN }), 'sdp: dictionaries');
        ctx.effect(() => {
          const el = document.createElement('style');
          el.id = 'dsh-sdp-styles';
          el.textContent = CSS + CSS_EXTRA + CSS_DSH;
          document.head.appendChild(el);
          return () => el.remove();
        }, 'sdp: styles');
        ctx.effect(() => ctx.locale.subscribe(() => emit()), 'sdp: locale');
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist', id: PANEL_ID, order: 120, label: () => T('panel'), locale: NS,
        }, PanelIcon));
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main', key: PANEL_ID, locale: NS,
        }, PanelRoot));
        if (ctx.sidebarRightTabs && typeof ctx.sidebarRightTabs.register === 'function') {
          ctx.effect(() => ctx.sidebarRightTabs.register({
            id: PKG_ID, kind: PANEL_ID, multiple: false, title: () => T('panel'),
            guide: [{ id: 'open', order: 40, title: () => T('panel'), description: () => T('guideDesc'), icon: PanelIcon }],
          }), 'sdp: right-pane tab');
        }
        try {
          ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab', key: PKG_ID, locale: NS,
          }, PanelRoot));
          ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({
            name: 'sidebar.right.pane.tab.title', key: PKG_ID, locale: NS,
          }, () => h('span', { style: { fontWeight: 600 } }, T('panel'))));
        } catch { /* 旧 runner 没有右栏页签槽位 */ }
        if (typeof window !== 'undefined' && window.__SDP_TEST__) {
          window.__SDP_TEST_API__ = {
            api, Page, PanelRoot, ScreenplayStage, BriefStage, BibleStage, AssetsStage, ScriptStage, ShotsStage, FinalStage,
            StageHead, Rail, checkStage, demoProject, currentEpisode, S, replaceProject, emit,
            episodePlan, speechText, refreshJobs, assetBatchPlan, scriptMaterial, variantPlan, runVariants, VariantBatchModal, insertScene, NewSceneModal, optimizeAssetStyles, shotPromptText,
            shotEditKey, RequestPreview, shotOptimizeQueue, shotReview, ReviewPanel, spaceChoices, SpaceChoice, layoutPrompt,
            runOptimizeAll,
            assetCodeMap, topAssets, libraryAssets, cardVariants, addVariantCard, isVariantAsset,
            refGroup, nextRefIds, refAssetLabel, RefVariantPicker,
            shotAspect, shotResolution, shotRefIds, shotVoiceIds, shotSpeech, SHOT_RATIOS, SHOT_RESOLUTIONS,
            episodeTabWindow,
          };
        }
      },
    };
  },
});
