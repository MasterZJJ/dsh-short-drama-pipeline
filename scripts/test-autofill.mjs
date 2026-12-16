/**
 * 自动完善（0.32）单测：真实 store + 假模型，覆盖六个阶段与阶段子集。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createStore } from '../store.js';
import {
  normalizeShotDraft, generateEpisodeShots, prepareScript, runAutoFill, normalizeStages, ensureSceneAngleCards, generateSceneShots, AUTOFILL_STAGES,
} from '../autofill.js';
import { scriptMaterial, splitScreenplay, composeScreenplay } from '../screenplay.js';
import { generateH3, dialogueFloor, rewriteIssue } from '../h3.js';

const sample = 'Picture 1 <Subject 1> (S1) <d>[Chinese] 明天早上，我们一起回家。</d>';
assert.equal(dialogueFloor(sample), 5);
assert.equal(dialogueFloor('Silent reaction'), 0);
assert.equal(dialogueFloor('<d>[Chinese] 一二三四</d><d>[Chinese] 五六七八</d>'), 4);
assert.equal(rewriteIssue(sample, 'Close-up. ' + sample), '');
for (const bad of [sample.slice(0, 40), sample.replace('明天', '今天'), sample.replace('S1', 'S2'), sample.replace('Picture 1', 'Picture 2')]) {
  assert.ok(rewriteIssue(sample, bad));
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdp-autofill-'));
const store = createStore(path.join(tmp, 'data'));
const project = await store.createProject('门缝里的字条');
await store.importNovel(project.id, {
  title: '门缝里的字条',
  text: [
    '第一章 门缝',
    '深夜，苏晚回到出租屋，发现门缝下压着一张字条。她加班到十一点，楼道里的声控灯又坏了，只能摸着扶手上楼。脚背先碰到那张纸，凉凉的，像谁刚从门缝里塞进来。她弯腰捡起来，借着手机灯展开，纸上只有一行字：别开门。',
    '',
    '第二章 字条',
    '她站在玄关里看了很久。字迹太熟了，起笔轻、收笔快，那是母亲的字。母亲三年前就去世了。她抬头看厨房，灶台干干净净，煤气阀关着。手机在这时震了一下，是房东：昨晚没人上楼，监控坏了。她低头，门缝下又滑进来一张纸。',
  ].join('\n'),
  createEpisodes: true,
});

const calls = [];
const askModel = {
  capability: async () => ({ ok: true, image: false, route: 'test/model' }),
  async complete({ system, promptFor }) {
    const user = promptFor();
    calls.push({ system, user });
    const all = String(system) + '\n' + String(user);
    if (/改写成能直接拍的剧本/.test(all)) {
      const chapter = /本章原文：\n([\s\S]*)$/.exec(all);
      const source = chapter ? chapter[1] : '';
      return { text: '### 第1场 夜·出租屋玄关\n\n苏晚深夜回到出租屋玄关，楼道一片昏暗。她俯身，捡起门缝下的字条。\n苏晚：这是什么？\n她展开字条，抬头望向房门，后退一步。\n苏晚（压着嗓子，气声发紧）：别开门。\n苏晚：谁？' };
    }
    if (/立项策划/.test(all)) {
      return { text: JSON.stringify({ logline: '苏晚在深夜的出租屋门缝下捡到一张字条，想查清是谁写的，却发现自己被锁在屋里。', genre: '都市悬疑 · 亲情', audience: '18-35 女性，通勤碎片时间', tone: '克制、发冷，最后一口气热起来', notes: '不出现鬼' }) };
    }
    if (/设定集编辑/.test(all)) {
      return { text: JSON.stringify({ worldview: '南方老城出租楼，声控灯坏了半年。', styleAnchor: '冷蓝灰、实拍质感、雨夜反光', characters: [{ name: '苏晚', desc: '26 岁，齐肩黑发，灰色针织衫' }, { name: '陈默', desc: '30 岁，寸头，黑色夹克' }], scenes: [{ name: '出租屋玄关', desc: '窄玄关，一扇防盗门，声控灯' }], props: [{ name: '字条', desc: '对折的便签纸，蓝色圆珠笔' }], voices: [{ name: '苏晚', desc: '女声，中低音，语速偏快，气声多' }] }) };
    }
    if (/分场编剧/.test(all)) {
      return { text: JSON.stringify({ scenes: [{ heading: '第1场 夜·出租屋玄关', body: '苏晚推门进来，低头看见门缝下的字条。' }] }) };
    }
    if (/分镜师/.test(all)) {
      return { text: JSON.stringify({ shots: [
        { title: '段01 门缝里的字条', duration: 8, videoPrompt: 'A medium shot of <Picture 1> in <Picture 2>, she comes home, bends and picks up the note. <d>[Chinese] 这是什么？</d>', coverage:[{id:'A1',quote:'comes home'},{id:'A2',quote:'picks up the note'}], refs: ['图1', '图2'], voices: ['声1'] },
        { title: '段02 抬头', duration: 8, videoPrompt: 'A close-up of <Picture 1>, she unfolds the note, looks up at the door and steps back. <d>[Chinese] 别开门。</d> <d>[Chinese] 谁？</d>', coverage:[{id:'A3',quote:'unfolds the note'}], refs: ['图1'], voices: ['声1'] },
      ] }) };
    }
    if (/prompt engineer/.test(all)) {
      return { text: 'PROMPT: ' + String(user).split('\n').find((x) => x.startsWith('Asset name:')) };
    }
    if (/shot-prompt editor/.test(all)) {
      const original = String(user).split('\n').slice(-1)[0];
      return { text: 'OPTIMIZED: ' + (original.includes('谁？') ? original.slice(0, 40) : original) };
    }
    throw new Error('unexpected model call: ' + String(system).slice(0, 80));
  },
};

const job = { progress: 0, message: '' };
const out = await runAutoFill(store, {
  projectId: project.id, stages: AUTOFILL_STAGES, scope: 'all', askModel, job,
});
assert.equal(out.done.length, 7, 'all seven stages should finish');
assert.equal(out.failed.length, 0, 'no stage should fail');
assert.ok(job.progress > 0.9, 'job progress should advance');

const fresh = await store.readProject(project.id);
assert.match(fresh.screenplay.text, /^# 《门缝里的字条》剧本/, 'screenplay has a document title');
assert.equal(splitScreenplay(fresh.screenplay.text).sections.length, 2, 'one screenplay section per chapter');
assert.match(fresh.screenplay.text, /### 第1场 夜·出租屋玄关/, 'screenplay keeps scene headings');
assert.ok(calls.some((c) => /本章原文：/.test(c.system) && /苏晚/.test(c.system)),
  'screenplay prompt must carry the chapter text');
assert.match(fresh.brief.logline, /苏晚/);
assert.equal(fresh.bible.characters.length, 2);
assert.equal(fresh.bible.scenes.length, 1);
assert.equal(fresh.bible.props.length, 1);
for (const a of fresh.assets) {
  if (a.kind === 'voice') assert.ok(!a.prompt.includes(fresh.bible.styleAnchor));
  else if (a.prompt) assert.ok(a.prompt.includes(fresh.bible.styleAnchor), a.kind);
}
assert.ok(fresh.assets.filter((a) => a.kind === 'character').every((a) => a.prompt), 'character cards have prompts');
assert.ok(fresh.assets.filter((a) => a.kind === 'voice').every((a) => a.prompt), 'voice cards have prompts');
const sceneCards = fresh.assets.filter((a) => a.kind === 'scene');
const angleCards = fresh.assets.filter((a) => a.kind === 'variant');
assert.equal(sceneCards.length, 1, 'one scene card');
assert.equal(angleCards.length, 3, 'scene card gets exactly three standard angle cards');
assert.ok(angleCards.every((a) => a.prompt && a.parentId === sceneCards[0].id), 'angle cards carry prompts and parent');
assert.match(angleCards[0].name, /平视图$/, 'first variant is the eye-level view');
assert.match(angleCards[1].name, /对向反向平视回望图$/, 'second variant is the reverse looking-back view');
assert.match(angleCards[2].name, /90°垂直正俯上帝视角$/, 'third variant is the vertical top-down view');
assert.deepEqual(angleCards[0].refIds, [sceneCards[0].id], 'eye-level view uses the scene master only');
assert.deepEqual(angleCards[1].refIds, [sceneCards[0].id, angleCards[0].id],
  'reverse view uses the scene master and the eye-level view');
assert.deepEqual(angleCards[2].refIds, [sceneCards[0].id, angleCards[0].id, angleCards[1].id],
  'top-down view uses all three earlier cards');
assert.match(angleCards[0].prompt, /building structure/i, 'prompt locks the building structure');
assert.match(angleCards[0].prompt, /door and window positions/i, 'prompt locks openings');
assert.match(angleCards[0].prompt, /furniture placement/i, 'prompt locks furniture');
assert.match(angleCards[0].prompt, /materials/i, 'prompt locks materials');
assert.match(angleCards[0].prompt, /colour tone/i, 'prompt locks colour tone');
assert.match(angleCards[0].prompt, /light direction/i, 'prompt locks light direction');
assert.match(angleCards[1].prompt, /180°/i, 'reverse prompt turns 180 degrees');
assert.match(angleCards[2].prompt, /90°/i, 'top-down prompt is 90 degrees');
assert.ok(angleCards.every((a) => !/45° 俯视斜角全景主图/.test(a.desc)), 'no legacy 45-degree master text');
assert.deepEqual(sceneCards[0].refIds, [], 'the 45° panoramic scene main is the anchor with no refs');
const ep = fresh.episodes.find((e) => e.chapterIndex === 1);
assert.ok(ep.script.scenes.length >= 1, 'script written');
assert.equal(ep.shots.length, 2, 'one scene becomes several shots');
assert.equal(ep.shots[0].refIds.length, 2, 'two reference images mapped');
assert.equal(ep.shots[0].voiceIds.length, 1, 'one voice mapped');
assert.equal(ep.shots[1].refIds.length, 1, 'the second shot keeps its own references');
assert.match(ep.shots[0].videoPrompt, /^OPTIMIZED:/, 'shot prompt refined');
assert.match(ep.shots[1].videoPrompt, /^A close-up.*谁？<\/d>$/, 'discard truncated rewrite');
assert.equal(normalizeStages('brief,shots').join(','), 'brief,shots');
assert.equal(normalizeStages('all').length, 7);

// 0.41.2：剧本里已有这一集的分场时，分场剧本照抄剧本——正文、场数、场头都不变，也不再调模型二次改写。
assert.ok(!calls.some((c) => /分场编剧/.test(c.system)), 'a screenplay with scenes must not be rewritten by the 分场 model');
assert.equal(ep.script.scenes[0].heading, '第1场 夜·出租屋玄关');
assert.match(ep.script.scenes[0].body, /苏晚（压着嗓子，气声发紧）：别开门。/, 'the scene body is copied from the screenplay');
assert.doesNotMatch(ep.script.scenes[0].body, /低头看见门缝下的字条/, 'the 分场 model output is not used when the screenplay already has scenes');

// 0.40：立项 / 设定集读剧本（不是小说原文），并且带全本集索引。
const briefCall = calls.find((c) => /立项策划/.test(c.system));
assert.ok(briefCall, 'brief prompt sent');
assert.match(briefCall.user, /剧本正文（节选）/, 'the brief reads the screenplay, not the raw novel');
assert.match(briefCall.user, /全本集索引/, 'the brief also sees the whole-novel index');
const bibleCall = calls.find((c) => /设定集编辑/.test(c.system));
assert.match(bibleCall.user, /剧本正文（节选）/, 'the bible reads the screenplay');

// 0.40：剧本阶段带上全本上下文，人物与称呼才能接上一集。
const screenplayCall = calls.find((c) => /改写成能直接拍的剧本/.test(c.system));
assert.match(screenplayCall.system, /全本上下文/, 'the screenplay prompt carries the series context');
assert.match(screenplayCall.system, /本剧其它集/, 'the series context lists the other episodes');

// 0.39：单集重生成剧本只替换那一集，别的集（含手改）原样保留。
const docNow = await store.readProject(project.id);
const sp = splitScreenplay(docNow.screenplay.text);
const edited = {
  name: docNow.name,
  head: sp.head,
  sections: sp.sections.map((s) => (s.no === 2
    ? { no: 2, title: '字条', body: '### 第1场 夜·出租屋玄关\n\n手工改过的第二集。' }
    : s)),
};
await store.mutateProject(project.id, (p) => { p.screenplay.text = composeScreenplay(edited); });
const ep1 = docNow.episodes.find((e) => e.chapterIndex === 1);
const outDoc = await runAutoFill(store, {
  projectId: project.id, stages: ['screenplay'], episodeId: ep1.id, scope: 'all', askModel,
  job: { progress: 0, message: '' },
});
assert.equal(outDoc.done.length, 1);
const mergedDoc = (await store.readProject(project.id)).screenplay.text;
assert.match(mergedDoc, /手工改过的第二集/, 'regenerating one episode keeps the other episode untouched');

// 0.39：一句话占位原文 + 已有分场时，直接把分场整理成剧本（不拿一句话硬编）。
const shortProj = await store.createProject('短章占位');
await store.importNovel(shortProj.id, {
  title: '短章占位', text: '第一章 一句话\n张烽躺在床上玩手机。', createEpisodes: true,
});
await store.mutateProject(shortProj.id, (p) => {
  p.episodes[0].script.scenes = [{
    id: 'sc_short', heading: '第1场 夜·现代公寓卧室',
    body: '张烽仰躺在床中央，右手举着手机，屏幕冷光打在脸上。他拇指快速上划，嘴角带笑。',
  }];
});
const callsBefore = calls.length;
const shortOut = await runAutoFill(store, {
  projectId: shortProj.id, stages: ['screenplay'], scope: 'all', askModel, job: { progress: 0, message: '' },
});
const shortDoc = (await store.readProject(shortProj.id)).screenplay.text;
assert.match(shortDoc, /### 第1场 夜·现代公寓卧室/, 'short chapter falls back to the existing scenes');
assert.equal(calls.length, callsBefore, 'short chapter with scenes must not call the model');
assert.match(shortOut.done[0].detail, /沿用已有分场 1 集/, 'the stage result says the existing scenes were reused');

// 0.41.1：导入时塞进来的原文草稿不算「已有分场」——原文再短也要改写成剧本，不能把小说原文当剧本。
const seedProj = await store.createProject('短章导入');
await store.importNovel(seedProj.id, {
  title: '短章导入',
  text: '第一章 门外\n深夜，苏晚加班回家，在门缝下捡到一张字条，上面写着：别开门。',
  createEpisodes: true,
});
const beforeSeed = calls.length;
const seedOut = await runAutoFill(store, {
  projectId: seedProj.id, stages: ['screenplay'], scope: 'all', askModel, job: { progress: 0, message: '' },
});
const seedDoc = (await store.readProject(seedProj.id)).screenplay.text;
assert.equal(calls.length, beforeSeed + 1, 'a short imported chapter still calls the model');
assert.match(seedDoc, /### 第1场 /, 'the imported short chapter is rewritten into scenes');
assert.doesNotMatch(seedDoc, /### 第一章 门外/, 'the raw import dump must not become the screenplay');
assert.match(seedOut.done[0].detail, /改写 1 集/, 'the stage result says the episode was rewritten');

// 只跑立项：不碰其它阶段。
const out2 = await runAutoFill(store, {
  projectId: project.id, stages: ['brief'], scope: 'first', askModel, job: { progress: 0, message: '' },
});
assert.equal(out2.done.length, 1);
assert.equal(out2.done[0].stage, 'brief');

// 切镜保留在同一段中。
import { planSegments, segmentIssue } from '../h3.js';
assert.equal(planSegments('她推门，抬头看向走廊。', 120).max,1);
assert.equal(planSegments('阿林：' + '字'.repeat(37), 10).count,2);
assert.equal(segmentIssue('<d>[Chinese] ' + '字'.repeat(36) + '</d>',11),'');
assert.match(segmentIssue('<d>[Chinese] ' + '字'.repeat(37) + '</d>',11),/超过11秒/);
assert.ok(rewriteIssue('[Shot 1] A [Shot 2] B','[Shot 1] A B'));
// 同一段的生成与优化共用时间轴，优化不能按篇幅重排六字段。
const sixCut = [
  'subject_definitions:', '<Subject 1> is a phone in <Picture 1>.',
  'summary:', 'The phone lights up.',
  'retention_analysis:', 'The display changes at 00:03.500.',
  'detailed_description:', '[Shot 1] Static wide.',
  '[Shot 2] At 00:03.500, cut to the display.',
  'The off-screen narrator (S1) says: <d>[Chinese] 亮了。</d>',
  'overall_soundscape:', 'Room tone.', 'non_diegetic_music:', 'N/A',
].join('\n');
const clearer = sixCut.replace('Static wide.', 'Static wide shot.');
assert.equal(rewriteIssue(sixCut, clearer, 8), '');
assert.equal(segmentIssue(sixCut,8),'');
for (const bad of [
  sixCut.replaceAll('\n',' '), sixCut.replace('retention_analysis:', ''),
  sixCut.replace('summary:\n','summary: '), sixCut.replace('Room tone.', ''),
  sixCut.replace('At 00:03.500, ', ''), sixCut.replace('At 00:03.500','At 00:04.000'),
  sixCut.replace('At 00:03.500','At 00:09.000'), sixCut.replace('off-screen narrator','actor'),
  sixCut.replace('The off-screen', 'At 00:04.000, the off-screen'),
]) assert.match(rewriteIssue(sixCut, bad, 8), /保留原稿/);
assert.match(rewriteIssue(sixCut,clearer,3.5), /时间码/);
assert.match(segmentIssue('At 00:04.000, A. At 00:03.000, B.',8),/递增/);
assert.equal(rewriteIssue('One paragraph.', 'One short paragraph.', 6),'');
const editDemo = await store.createProject('优化保护');
await store.mutateProject(editDemo.id,p=>{
  p.episodes[0].shots = [sixCut, sixCut, sixCut].map((videoPrompt,i)=>({
    id:'opt'+i, title:'opt'+i, videoPrompt, duration:i===2? 5:8,
  }));
});
let replyIndex = 0;
const editResult = await runAutoFill(store, {
  projectId:editDemo.id, stages:['shotOptimize'],
  askModel:{complete:async()=>({text:[JSON.stringify({edits:[{shotId:1,text:"Static wide shot."}]}), sixCut.replace('summary:', ''), sixCut.replace('At 00:03.500','At 00:07.000')][replyIndex++]})},
});
assert.match(editResult.done[0].detail, /保留原稿 2 段/);
assert.deepEqual((await store.readProject(editDemo.id)).episodes[0].shots.map(s=>s.videoPrompt),[clearer,sixCut,sixCut]);
const productScene = '动作与场面：' + '紫色光线扫过金属边缘，'.repeat(8) + '手机缓缓展开。屏幕亮起。\n旁白（画外音）：精彩就此展开。';
assert.deepEqual(planSegments(productScene), {count:1,max:1});
assert.equal(planSegments('动作：她抬头。\n旁白（画外音）：'+'字'.repeat(37)).count,2);
const multiCam = await store.createProject('多机位');
await store.importNovel(multiCam.id, {
  title: '多机位', text: '第一章 门缝\n苏晚推门进来，弯腰捡起字条。', createEpisodes: true,
});
const multiCamModel = {
  capability: async () => ({ ok: true, route: 'test/model' }),
  async complete({ system, promptFor }) {
    const user = promptFor();
    const all = String(system) + '\n' + String(user);
    if (/改写成能直接拍的剧本/.test(all)) {
      return { text: '### 第1场 夜·出租屋玄关\n\n苏晚推门进来，弯腰捡起字条。' };
    }
    if (/分场编剧/.test(all)) {
      return { text: JSON.stringify({ scenes: [{ heading: '第1场 夜·出租屋玄关', body: '苏晚推门进来，弯腰捡起字条。' }] }) };
    }
    if (/分镜师/.test(all)) {
      return { text: JSON.stringify({ shots: [
        { title: '段01', duration: 8, videoPrompt: 'A medium shot, she bends down. 切到：A close-up of the note.', refs: [], voices: [] },
      ] }) };
    }
    throw new Error('unexpected model call: ' + String(system).slice(0, 60));
  },
};
await runAutoFill(store, {
  projectId: multiCam.id, stages: ['screenplay', 'script', 'shots'], scope: 'all', askModel: multiCamModel,
  job: { progress: 0, message: '' },
});
const multiEp = (await store.readProject(multiCam.id)).episodes[0];
assert.equal(multiEp.shots.length, 1);
assert.match(multiEp.shots[0].videoPrompt, /A medium shot.*切到：A close-up/);
assert.equal(multiEp.shots[0].duration, 8);

// 0.41：单场生成分镜——只动这一场；场里没有段时接在最后，有段时原地替换，别的场原样保留。
const sceneProj = await store.createProject('单场生成');
await store.mutateProject(sceneProj.id, (p) => {
  const e = p.episodes[0];
  e.script.scenes = [
    { id: 'sc_one', heading: '第1场 夜·卧室', body: '李阳躺在床上刷手机，屏幕的光打在脸上。' },
    { id: 'sc_two', heading: '第2场 日·客厅', body: '母亲把字条压在水杯下面，转身离开。' },
  ];
  e.shots = [{ id: 'sh_other', sceneId: 'sc_two', duration: 6, videoPrompt: 'OTHER 客厅里的段。' }];
  e.stage = 'script';
});
const sceneCalls = [];
const sceneModel = {
  capability: async () => ({ ok: true, route: 'test/model' }),
  async complete({ system, promptFor }) {
    sceneCalls.push({ system, user: promptFor() });
    return { text: JSON.stringify({ shots: [
      { title: '段01', duration: 7, videoPrompt: 'A medium shot of the phone light. 切到：A close-up of his eyes.' },
    ] }) };
  },
};
const sceneJob = { progress: 0, message: '' };
const sceneOut = await generateSceneShots(store, {
  projectId: sceneProj.id, episodeId: sceneProj.episodes[0].id, sceneId: 'sc_one', askModel: sceneModel, job: sceneJob,
});
assert.equal(sceneOut.sceneNo, 1, 'result names the scene number');
assert.equal(sceneOut.replaced, 0, 'nothing to replace in a scene without shots');
assert.equal(sceneOut.shots, 1, 'the multi-camera prompt stays intact');
assert.match(sceneCalls[0].system, /第 1\/2 场/, 'the shots template sees this scene index and count');
assert.doesNotMatch(sceneCalls[0].user, /目标时长|这一场约/);
const spOne = await store.readProject(sceneProj.id);
const spOneEp = spOne.episodes[0];
assert.equal(spOneEp.stage, 'shots', 'the episode moves to the shots stage');
assert.equal(spOneEp.shots.filter((s) => s.sceneId === 'sc_two').length, 1, 'other scenes keep their shots');
assert.equal(spOneEp.shots.filter((s) => s.sceneId === 'sc_one').length, 1, 'this scene got the new shots');
assert.deepEqual(spOneEp.shots.map(s=>s.sceneId), ['sc_one','sc_two'], 'new shots precede the next scene');
assert.equal(spOneEp.shots[1].id, 'sh_other');
// 再跑同一场：替换掉这一场原来的段，位置不动，别的场还是不动。
await store.mutateProject(sceneProj.id,p=>{p.brief.targetDuration=480;});
const sceneOut2 = await generateSceneShots(store, {
  projectId: sceneProj.id, episodeId: spOneEp.id, sceneId: 'sc_one', askModel: sceneModel, job: { progress: 0, message: '' },
});
assert.deepEqual(sceneCalls[1],sceneCalls[0], "changing episode target must not change the shot prompt");
assert.equal(sceneOut2.replaced, 1, 'the previous shots of this scene are replaced');
const spTwo = await store.readProject(sceneProj.id);
assert.equal(spTwo.episodes[0].shots[1].id, 'sh_other', 'the other scene keeps its position after regeneration');
assert.equal(spTwo.episodes[0].shots.filter((s) => s.sceneId === 'sc_one').length, 1, 'regenerating a scene does not accumulate shots');

// 再跑一次资产库：已有的场景机位卡不能翻倍。
const out3 = await runAutoFill(store, {
  projectId: project.id, stages: ['assets'], scope: 'all', askModel, job: { progress: 0, message: '' },
});
assert.equal(out3.done.length, 1);
const again = await store.readProject(project.id);
assert.equal(again.assets.filter((a) => a.kind === 'variant').length, 3, 'angle cards are not duplicated');

// 0.38：旧版 5 张机位原地升级成 3 张标准机位（保留三张的图，删侧向 / 越肩，重挂母链）。
const legacy = await store.createProject('旧机位升级');
const legacyIds = { scene: 'as_legacy_scene', flat: 'as_legacy_flat', reverse: 'as_legacy_reverse', top: 'as_legacy_top', side: 'as_legacy_side', over: 'as_legacy_over' };
await store.mutateProject(legacy.id, (p) => {
  p.bible.scenes = [{ id: 'sc_legacy', name: '出租屋玄关', desc: '窄玄关，一扇防盗门，声控灯' }];
  p.assets.push({
    id: legacyIds.scene, kind: 'scene', name: '出租屋玄关', prompt: 'Bird’s-eye high-angle interior photograph.', aspect: '9:16',
  });
  [
    [legacyIds.flat, '平视主视图', 'flat.png'],
    [legacyIds.reverse, '180°反打', 'reverse.png'],
    [legacyIds.top, '正俯视', 'top.png'],
    [legacyIds.side, '侧向90°', 'side.png'],
    [legacyIds.over, '反向越肩', 'over.png'],
  ].forEach(([id, name, imageFile], i) => {
    p.assets.push({
      id, kind: 'variant', parentId: legacyIds.scene, name: '出租屋玄关 · ' + name,
      prompt: 'legacy prompt', aspect: '9:16', refIds: [legacyIds.scene],
      imageFile, imageMime: 'image/png', createdAt: Date.now() + i,
    });
  });
});
const legacySettings = await store.getSettings();
const up = await ensureSceneAngleCards(store, {
  projectId: legacy.id, settings: legacySettings, sceneAssetId: legacyIds.scene,
});
assert.equal(up.added, 0, 'legacy upgrade does not add cards');
assert.equal(up.upgraded, 3, 'three legacy cards are upgraded');
assert.equal(up.removed, 2, 'side and over-the-shoulder cards are removed');
const legacyFresh = await store.readProject(legacy.id);
const legacyVariants = legacyFresh.assets.filter((a) => a.kind === 'variant');
assert.equal(legacyVariants.length, 3, 'legacy set becomes exactly three cards');
assert.deepEqual(legacyVariants.map((a) => a.id), [legacyIds.flat, legacyIds.reverse, legacyIds.top],
  'the three kept cards keep their ids and order');
assert.equal(legacyVariants[0].imageFile, 'flat.png', 'eye-level image is preserved');
assert.equal(legacyVariants[1].imageFile, 'reverse.png', 'reverse image is preserved');
assert.equal(legacyVariants[2].imageFile, 'top.png', 'top-down image is preserved');
assert.deepEqual(legacyVariants[0].refIds, [legacyIds.scene], 'upgraded eye-level uses the scene master');
assert.deepEqual(legacyVariants[1].refIds, [legacyIds.scene, legacyIds.flat], 'upgraded reverse uses scene + eye-level');
assert.deepEqual(legacyVariants[2].refIds, [legacyIds.scene, legacyIds.flat, legacyIds.reverse], 'upgraded top uses all three');
assert.match(legacyVariants[0].name, /平视图$/, 'legacy eye-level is renamed');
assert.match(legacyVariants[1].name, /对向反向平视回望图$/, 'legacy reverse is renamed');
assert.match(legacyVariants[2].name, /90°垂直正俯上帝视角$/, 'legacy top is renamed');

const retryScene = complete => generateSceneShots(store, {
  projectId: sceneProj.id, episodeId: spOneEp.id, sceneId: 'sc_one', askModel: {...sceneModel, complete},
});
const response = videoPrompt => ({text: JSON.stringify({shots: [
  {videoPrompt, duration:4},
]})});
const stored = async () => (await store.readProject(sceneProj.id)).episodes[0].shots;
assert.match(sceneCalls[0].user,/建议 1 段，最多 1 段/);
let tries = 0;
await retryScene(async()=>({text: JSON.stringify({shots: ++tries===1 ?
  [{duration:5,videoPrompt:'A'},{duration:6,videoPrompt:'B'}] :
  [{duration:11,videoPrompt:'[Shot 1] A. [Shot 2] At 00:05.000, the camera cuts to B.'}]})}));
assert.equal(tries,2);
const oldShots = await stored();
assert.equal(oldShots.find(s=>s.sceneId==='sc_one').duration,11);
await assert.rejects(retryScene(async()=>({text:JSON.stringify({shots:[{duration:12,videoPrompt:'A'}]})})),/超过11秒/);
await assert.rejects(retryScene(async()=>response('[Shot 2] At 00:11.000, a cut')),/时间码/);
await assert.rejects(retryScene(async()=>response('<Picture 2>')), /超出本段引用范围/);
await assert.rejects(retryScene(async()=>response('<d>[Chinese] ' + '长'.repeat(37) + '</d>')), /超过11秒/);
assert.deepEqual(await stored(), oldShots);
await store.mutateProject(sceneProj.id,p=>{p.episodes[0].script.scenes[0].body='李阳：'+'字'.repeat(32);});
let attempts = 0;
await retryScene(async()=>response(++attempts === 1 ? '<d>未闭合' : '<d>[Chinese] ' + '字'.repeat(32) + '</d>'));
assert.equal(attempts, 2);
assert.equal((await stored()).find(s=>s.sceneId === 'sc_one').duration, 10);
const h3Run = n => generateH3(store, {
  projectId: sceneProj.id, episodeId: spOneEp.id, skill: {}, askModel: {
    async complete({system}) {
      const pack = system.includes('H3:SCRIPT')
        ? { scenes: [{ heading: '卧室', body: '她抬头。\n她：'+'字'.repeat(32) }] }
        : { shots: [{ duration: 4, six: { integrated_multimodal_description: '[Shot 1] (S1) <d>[Chinese] ' + '字'.repeat(n()) + '</d>',overall_soundscape:'Wind.',non_diegetic_music:'N/A' } }] };
      return { text: JSON.stringify(pack) };
    },
  },
});
const beforeH3 = await stored();
await assert.rejects(h3Run(() => 60), /11秒/);
assert.deepEqual(await stored(), beforeH3);
let h3Attempts = 0;
await h3Run(() => ++h3Attempts === 1 ? 60 : 32);
assert.equal(h3Attempts, 2);
assert.equal((await stored())[0].duration, 10);
const guideProject = await store.createProject('空间辅助图');
const guideEp = guideProject.episodes[0].id;
const imageData = Buffer.from('guide fixture');
const guideFile = await store.putFile(guideProject.id,'guide','image',imageData,'image/png');
await store.mutateProject(guideProject.id,p=>{
  p.episodes[0].script.scenes=[{id:'door',heading:'第1场 夜·卧室',body:'她推门。'}];
  p.assets=[
    {id:'room',kind:'scene',name:'卧室',imageFile:guideFile.file},
    {id:'reverseEye',kind:'variant',parentId:'room',name:'卧室 · 对向反向平视回望图',imageFile:guideFile.file},
    {id:'eye',kind:'variant',parentId:'room',name:'平视图',imageFile:guideFile.file},
    {id:'guide',kind:'variant',parentId:'room',name:'垂直正俯图',imageFile:guideFile.file}
  ];
});
async function tryGuide(mode, vision, expected, main='eye', omit=false) {
  await store.mutateProject(guideProject.id,p=>{p.episodes[0].script.scenes[0].spaceRefId=mode;});
  await generateSceneShots(store,{projectId:guideProject.id,episodeId:guideEp,sceneId:'door',askModel:{
    capability:async()=>({ok:true,image:vision}),
    async complete({image,promptFor,system}){
      assert.match(system,/每个 \[Shot N\] 独立写明/);
      assert.match(promptFor(Boolean(image)),/当前场景「卧室」/);
      if (vision && expected) assert.deepEqual(image.buffer,imageData);
      else assert.ok(!image);
      assert.equal(promptFor(Boolean(image)).includes('本场空间：'),!!expected);
      return {text:JSON.stringify({shots:['A'].map(title=>({title,videoPrompt:title+' <Picture 1>',refs:omit ? [] : ['卧室']}))})};
    }
  }});
  const episode=(await store.readProject(guideProject.id)).episodes[0];
  assert.equal(episode.script.scenes[0].spaceRefId || '',mode);
  for (const shot of episode.shots) {
    assert.deepEqual(shot.refIds,expected ? [main,expected] : [main]);
    assert.equal(shot.spaceRefId || '',expected);
    assert.equal(shot.videoPrompt.includes('Use <Picture 2> as the scene layout reference only.'),!!expected);
    assert.equal((shot.videoPrompt.match(/scene layout reference only/g)||[]).length,expected?1:0);
  }
}
await tryGuide('',true,'guide');
await tryGuide('eye',false,'eye','room');
await tryGuide('',false,'guide','eye',true);
await tryGuide('off',true,'');
await store.mutateProject(guideProject.id,p=>{p.assets.find(a=>a.id==='eye').imageFile='';});
await tryGuide('',false,'guide','room');
await assert.rejects(tryGuide('gone',true,''),/辅助图已不可用/);
console.log('SPACE GUIDE OK');
{
  const seed=await store.createProject('分场来源');
  const doc='# 短片\n## 设定\n无对白\n## 分镜剧本\n### 第一幕 雨夜\n旁白：听雨。\n### 第二幕 黎明\n天亮。\n## 导演说明\n不要拆入正文。\n';
  const project=await store.mutateProject(seed.id,p=>{
    p.screenplay.text=doc;
    p.bible.styleAnchor='ink wash';
  });
  const ep=project.episodes[0];
  const opts={mode:'ai',source:'auto',template:'自定义 {{chapterText}}'};
  const source=scriptMaterial(project,ep,opts);
  assert.equal(source.text,doc);
  assert.equal(source.acts,2);
  assert.equal(source.rows[1].body,'天亮。');
  const preview=prepareScript(project,ep,{},opts);
  assert.ok(preview.request.system.includes('自定义 '+doc));
  assert.ok(preview.request.system.includes('ink wash'));
  const args={projectId:seed.id,episodeId:ep.id,stages:['script']};
  await runAutoFill(store,{...args,scriptOptions:opts,askModel:{async complete(r){
    assert.equal(r.system,preview.request.system);
    assert.equal(r.promptFor(false),preview.request.prompt);
    return {text:JSON.stringify({scenes:[{heading:'雨',body:'旁白：听雨。'}]})};
  }}});
  const first=await store.readProject(seed.id);
  assert.equal(first.episodes[0].script.scenes.length,1);
  assert.equal(scriptMaterial(first,first.episodes[0],{source:'scenes'}).rows.length,1);
  await runAutoFill(store,{...args,scriptOptions:{mode:'copy'}});
  const second=await store.readProject(seed.id);
  assert.equal(second.episodes[0].script.scenes.length,2);
  assert.equal(second.screenplay.text,doc);
  assert.throws(()=>prepareScript(project,ep,{}, {mode:'copy',source:'custom',custom:'纯文字'}),/没有识别/);
  const multi={...project,episodes:[ep,{id:'e2',script:{scenes:[]}}],novel:{chapters:[{index:2,text:'小说正文'}]},screenplay:{text:'## 第一集\n甲\n## 第２集\n乙'}};
  assert.equal(scriptMaterial(multi,multi.episodes[1]).text,'乙');
  assert.equal(scriptMaterial(multi,ep,{source:'chapter',chapter:'2'}).text,'小说正文');
  assert.equal(scriptMaterial(multi,ep,{source:'custom',custom:'新文'}).text,'新文');
  assert.equal(scriptMaterial(multi,ep,{source:'full'}).text,multi.screenplay.text);
  console.log('SCRIPT MATERIAL + PREVIEW + MODEL-FREE COPY OK');
}
{
  const draft={refs:['图１','图1','图2'],voices:['声1','声1'],voiceSpeakers:['S1','S1'],
    videoPrompt:'[Shot 1] <Picture 2> <Picture 3> <Audio 2> <d>Picture 2</d>\n[Shot 3]: At ３.５s, cut.'};
  normalizeShotDraft(draft,ts=>ts.map(id=>({id})),id=>({id}));
  assert.equal(draft.videoPrompt,'[Shot 1] <Picture 1> <Picture 2> <Audio 1> <d>Picture 2</d>\n[Shot 2] At 00:03.500, cut.');
  assert.deepEqual(draft.voiceSpeakers,['S1']);
  assert.deepEqual(draft.refs,['图1','图2']);
  const seed=await store.createProject('逐场恢复');
  await store.mutateProject(seed.id,p=>{
    p.episodes[0].script.scenes=[1,2,3].map(i=>({id:'sc_'+i,heading:'第'+i+'场',body:'雨停了。'}));
    p.episodes[0].shots=[{id:'sh_keep',sceneId:'sc_2',videoPrompt:'old',videoFile:'keep.mp4'}];
  });
  let fail=true,stop=false,calls=0,conflict=false;
  async function run(sceneIds) {
    const job={};
    const askModel={capability:async()=>({ok:true}),complete:async req=>{
      calls++;
      const trace=job.traces.at(-1);
      if(stop) job.stopRequested=true;
      if(conflict) await store.mutateProject(seed.id,p=>{p.name='用户修改';});
      const prompt=req.promptFor(false);
      if(trace.calls.length>1) assert.match(prompt,/待修复的原稿/);
      if(trace.no===2 && !conflict) assert.match(prompt,/上一场末镜落点/);
      return {text:JSON.stringify({shots:[{duration:8,videoPrompt:'[Shot 1] Wide.\n[Shot 2] '+(fail && trace.no===2?'':'At 00：03.500')+', cut.',handoffs:[{exit:'left'},{exit:'right'}]}]})};
    }};
    const result=await generateEpisodeShots(store,{projectId:seed.id,episodeId:seed.episodes[0].id,
      baseRev:(await store.readProject(seed.id)).rev,replace:true,sceneIds,askModel,job});
    return result;
  }
  const partial=await run();
  assert.equal(partial.report.saved,2);
  assert.equal(partial.report.failed[0].no,2);
  assert.equal(partial.project.episodes[0].shots[1].videoFile,'keep.mp4');
  fail=false;calls=0;
  await run(['sc_2']);
  assert.equal(calls,1);
  stop=true;
  const paused=await run();
  assert.deepEqual(paused.report.remaining,['sc_2','sc_3']);
  stop=false;calls=0;
  const resumed=await run(paused.report.remaining);
  assert.equal(calls,2);
  assert.deepEqual(resumed.project.episodes[0].shots.map(s=>s.sceneId),['sc_1','sc_2','sc_3']);
  conflict=true;
  const guarded=await run();
  assert.equal(guarded.report.saved,0);
  assert.equal(guarded.project.name,'用户修改');
  console.log('SHOT NORMALIZATION + PARTIAL SAVE + RETRY + STOP + CONFLICT OK');
}
fs.rmSync(tmp, { recursive: true, force: true });
console.log('AUTOFILL TEST OK · model calls =', calls.length);

import {ensureNarration, isNarrated, narrationLines} from '../h3.js';
const voiceScene='动作与场面：灯光渐亮。\n旁白（画外音，画面无人物）：有些精彩，不需要很大。';
const originalVo = 'detailed_description:\n[Shot 1] Wide.\n\noverall_soundscape:\nWind.';
const silent=[{videoPrompt:originalVo}];
assert.equal(ensureNarration(voiceScene,silent),'');
const fixed=silent[0].videoPrompt;
assert.ok(isNarrated(fixed));
assert.match(fixed,/<d>\[Chinese\] 有些精彩，不需要很大。<\/d>\s+overall_soundscape:/);
assert.equal(ensureNarration(voiceScene,silent),'');
assert.equal(silent[0].videoPrompt,fixed);
assert.ok(ensureNarration(voiceScene,[{videoPrompt:'wide'},{videoPrompt:'close'}]));
assert.ok(ensureNarration(voiceScene,[{videoPrompt:'<d>[Chinese] 改了。</d>'}]));
assert.ok(rewriteIssue(fixed,fixed.replace('off-screen narrator','actor')));
const plainScene=[{videoPrompt:originalVo}];
ensureNarration('动作：起风。',plainScene);
assert.equal(plainScene[0].videoPrompt,originalVo);
const sixVo=[{six:{detailed_description:'[Shot 1] A door.'}}];
assert.equal(ensureNarration('旁白：门开了。',sixVo,true),'');
assert.ok(isNarrated(sixVo[0].six.detailed_description));
console.log('NARRATOR OK');

import {travelDirection,ensureTravel,travelGuide} from '../h3.js';
const street='动作与场面：白天，玻璃幕墙的街区。林夏自画面右侧走入，银灰短外套，步伐轻快；走了两步。\n旁白：轻巧一点，自由多一点。';
assert.equal(travelDirection(street),'left');
assert.equal(travelDirection('自画面左侧走入。'),'right');
assert.equal(travelDirection('她从右向左走。'),'left');
assert.equal(travelDirection('他从画面右侧走入，转身折返。'),'');
assert.equal(travelDirection('甲自画面左侧走入，乙自画面右侧走入。'),'');
assert.equal(travelDirection('旁白：他从画面右侧走入。\n动作：她抬起右手。'),'');
assert.match(travelGuide(street),/screen right to screen left/);
const walkingShots=[{videoPrompt:'subject_definitions:\nA\n\ndetailed_description:\n[Shot 1] walks right to left.\n[Shot 2] At 00:04.000, she looks at her right hand.'}];
assert.equal(ensureTravel(street,walkingShots),'');
const patched=walkingShots[0].videoPrompt;
assert.match(patched,/detailed_description:\nScreen direction: continuous travel from screen right to screen left/);
assert.match(patched,/scenery drifts screen right/);
assert.equal(ensureTravel(street,walkingShots),'');
assert.equal(patched,walkingShots[0].videoPrompt);
assert.ok(ensureTravel(street,[{videoPrompt:'she walks left to right'}]));
assert.ok(rewriteIssue(patched,patched.replace('walks right to left','walks left to right')));
assert.ok(rewriteIssue(patched,patched.replace(/^Screen direction:.*$/m,'')));
const movingSix=[{six:{detailed_description:'[Shot 1] Side view.'}}];
assert.equal(ensureTravel('从画面左侧跑入。',movingSix,true),'');
assert.match(movingSix[0].six.detailed_description,/faces screen right/);
console.log('SCREEN DIRECTION OK');
