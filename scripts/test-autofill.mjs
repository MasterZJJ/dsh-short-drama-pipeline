/**
 * 自动完善（0.32）单测：真实 store + 假模型，覆盖六个阶段与阶段子集。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createStore } from '../store.js';
import {
  runAutoFill, normalizeStages, ensureSceneAngleCards, AUTOFILL_STAGES, splitMultiCamera,
} from '../autofill.js';
import { splitScreenplay, composeScreenplay } from '../screenplay.js';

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
      return { text: '### 第1场 夜·出租屋玄关\n\n' + source.slice(0, 40) + '\n\n苏晚（压着嗓子，气声发紧）：别开门。' };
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
        { title: '段01 门缝里的字条', duration: 8, videoPrompt: 'A medium shot of <Picture 1> in <Picture 2>, she looks down. <d>[Chinese] 这是什么？</d>', refs: ['图1', '图2'], voices: ['声1'] },
        { title: '段02 抬头', duration: 8, videoPrompt: 'A close-up of <Picture 1>, she looks up at the door. <d>[Chinese] 谁？</d>', refs: ['图1'], voices: ['声1'] },
      ] }) };
    }
    if (/prompt engineer/.test(all)) {
      return { text: 'PROMPT: ' + String(user).split('\n').find((x) => x.startsWith('Asset name:')) };
    }
    if (/shot-prompt editor/.test(all)) {
      return { text: 'OPTIMIZED: ' + String(user).split('\n').slice(-1)[0].slice(0, 40) };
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
assert.equal(normalizeStages('brief,shots').join(','), 'brief,shots');
assert.equal(normalizeStages('all').length, 7);

// 0.40：分场阶段按「提示词设置 → 分场剧本」的模板走，剧本里已有的分场只整理、不另写。
const scriptCall = calls.find((c) => /分场编剧/.test(c.system));
assert.ok(scriptCall, 'scene script must follow the 分场 prompt template');
assert.match(scriptCall.system, /### 第1场 夜·出租屋玄关/, 'the scene script prompt carries this episode of the screenplay');
assert.equal(ep.script.scenes[0].heading, '第1场 夜·出租屋玄关');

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
await runAutoFill(store, {
  projectId: shortProj.id, stages: ['screenplay'], scope: 'all', askModel, job: { progress: 0, message: '' },
});
const shortDoc = (await store.readProject(shortProj.id)).screenplay.text;
assert.match(shortDoc, /### 第1场 夜·现代公寓卧室/, 'short chapter falls back to the existing scenes');
assert.equal(calls.length, callsBefore, 'short chapter with scenes must not call the model');

// 只跑立项：不碰其它阶段。
const out2 = await runAutoFill(store, {
  projectId: project.id, stages: ['brief'], scope: 'first', askModel, job: { progress: 0, message: '' },
});
assert.equal(out2.done.length, 1);
assert.equal(out2.done[0].stage, 'brief');

// 0.40：一条提示词里写了多个机位 → 按切点拆成多段（一段一个镜头）。
assert.deepEqual(splitMultiCamera('中景，手持。切到：特写，她抬头。'), ['中景，手持。', '特写，她抬头。'],
  'a cut marker splits the prompt into two shots');
assert.deepEqual(splitMultiCamera('中景，手持，不切。'), ['中景，手持，不切。'], 'a single camera stays one shot');
assert.deepEqual(splitMultiCamera('<d>[Chinese] 她说：切到这里</d>'), ['<d>[Chinese] 她说：切到这里</d>'],
  'a cut inside dialogue is not split');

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
assert.equal(multiEp.shots.length, 2, 'a prompt with two cameras becomes two shots');
assert.match(multiEp.shots[0].videoPrompt, /^A medium shot/, 'the first shot keeps the first camera');
assert.match(multiEp.shots[1].videoPrompt, /^A close-up/, 'the second shot keeps the second camera');
assert.match(multiEp.shots[1].note, /拆/, 'the split is recorded in the shot note');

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

fs.rmSync(tmp, { recursive: true, force: true });
console.log('AUTOFILL TEST OK · model calls =', calls.length);
