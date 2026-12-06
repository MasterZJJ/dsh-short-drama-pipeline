/**
 * 自动完善（0.32）单测：真实 store + 假模型，覆盖六个阶段与阶段子集。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createStore } from '../store.js';
import { runAutoFill, normalizeStages, AUTOFILL_STAGES } from '../autofill.js';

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

fs.rmSync(tmp, { recursive: true, force: true });
console.log('AUTOFILL TEST OK · model calls =', calls.length);
