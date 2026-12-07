/**
 * 自动完善（0.32）单测：真实 store + 假模型，覆盖六个阶段与阶段子集。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createStore } from '../store.js';
import { runAutoFill, normalizeStages, ensureSceneAngleCards, AUTOFILL_STAGES } from '../autofill.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdp-autofill-'));
const store = createStore(path.join(tmp, 'data'));
const project = await store.createProject('门缝里的字条');
await store.importNovel(project.id, {
  title: '门缝里的字条',
  text: '第一章 门缝\n深夜，苏晚回到出租屋，发现门缝下压着一张字条。\n\n第二章 字条\n字条上只有一行字：别开门。',
  createEpisodes: true,
});

const calls = [];
const askModel = {
  capability: async () => ({ ok: true, image: false, route: 'test/model' }),
  async complete({ system, promptFor }) {
    const user = promptFor();
    calls.push({ system, user });
    const all = String(system) + '\n' + String(user);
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
      return { text: JSON.stringify({ shots: [{ title: '段01 门缝里的字条', duration: 8, videoPrompt: 'A medium shot of <Picture 1> in <Picture 2>, she looks down. <d>[Chinese] 这是什么？</d>', refs: ['图1', '图2'], voices: ['声1'] }] }) };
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
assert.equal(out.done.length, 6, 'all six stages should finish');
assert.equal(out.failed.length, 0, 'no stage should fail');
assert.ok(job.progress > 0.9, 'job progress should advance');

const fresh = await store.readProject(project.id);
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
assert.equal(ep.shots.length, 1, 'one shot written');
assert.equal(ep.shots[0].refIds.length, 2, 'two reference images mapped');
assert.equal(ep.shots[0].voiceIds.length, 1, 'one voice mapped');
assert.match(ep.shots[0].videoPrompt, /^OPTIMIZED:/, 'shot prompt refined');
assert.equal(normalizeStages('brief,shots').join(','), 'brief,shots');
assert.equal(normalizeStages('all').length, 6);

// 只跑立项：不碰其它阶段。
const out2 = await runAutoFill(store, {
  projectId: project.id, stages: ['brief'], scope: 'first', askModel, job: { progress: 0, message: '' },
});
assert.equal(out2.done.length, 1);
assert.equal(out2.done[0].stage, 'brief');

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
