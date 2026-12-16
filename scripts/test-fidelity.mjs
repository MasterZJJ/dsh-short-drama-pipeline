import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createStore} from '../store.js';
import {generateSceneShots} from '../autofill.js';
import {planSegments,narrationLines} from '../h3.js';
import {fidelity as f} from '../fidelity.js';
import {sceneGuide,continuityHint,coverageIssue,bindingIssue} from '../scene-guide.js';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
execFileSync(process.execPath,[fileURLToPath(new URL('./sync-fidelity.mjs',import.meta.url)),'--check']);

const scene=f.parse('甲（小声）：「天亮了。」\n乙：快走。\n甲：快走。');
const d=t=>'<d>[Chinese] '+t+'</d>';
const compare=(...lines)=>f.compare(scene,lines.map(d)).issues.map(x=>x.reason).join(' ');
assert.equal(compare('天亮了','快走','快走'),'');
assert.match(compare('快走','天亮了','快走'),/顺序/);
assert.match(compare('天亮了','快走'),/漏台词/);
assert.match(compare('天亮了','快走','快走','快走'),/重复/);
assert.match(compare('天亮了','快走','快跑'),/改写/);
assert.equal(compare('天<scenetrans>','<scenetrans>亮了','快走','快走'),'');
assert.equal(f.compare(f.parse('她推门。'),[d('是谁')]).issues.length,1);
assert.deepEqual(narrationLines('空灵女声（吟唱）：「一。」\n神秘男声：二。\n童声：三。\n甲（画外）：四。'),['一。','二。','三。','四。']);
assert.deepEqual(f.parse('画面：水面有波纹。\n音效：水声。\n字幕：春天。').lines,[]);
assert.equal(f.parse('他走开了。甲（低声）：“回家。”').lines[0].text,'回家。');
assert.match(bindingIssue([{id:'S1',line:{name:'甲'}},{id:'S1',line:{name:'乙'}}],[],[]),/说话人/);
assert.doesNotMatch(continuityHint('画面左侧，叫道「快跑」，踩碎石头。'),/快跑|踩碎/);
assert.match(continuityHint('画面左侧，叫道「快跑」'),/左侧/);
assert.equal(planSegments('她抬头。').max,1);
assert.ok(planSegments('他冲出大门，跳上马车，转身，挥手告别，随后跃下。').max>1);
const actions=f.parse('他转身。他举杯。画面切黑。');
const coverage=['turns','lifts cup','fades to black'].map((quote,i)=>({id:'A'+(i+1),quote}));
assert.equal(coverageIssue(actions,[{coverage}],['He turns and lifts cup. Frame fades to black.']),'');
assert.match(coverageIssue(actions,[{coverage}],['He turns and lifts cup.']),/A3/);
assert.match(coverageIssue(actions,[{coverage}],['He lifts cup then turns. Frame fades to black.']),/A2/);
assert.match(coverageIssue(actions,[{coverage:coverage.slice(0,2)}],['He turns and lifts cup.']),/缺少动作/);
assert.equal(f.reviewActions(f.parse('天空亮如白昼，所有声音瞬间消失。'),['[Shot 1] Bright as daylight. All sounds stop.']).length,0);
assert.match(f.reviewActions(f.parse('往事闪回。他饮尽杯中茶。'),['He drinks tea.','A flashback.'])[0].reason,/顺序/);

// Multi-cut event in one video segment. Both excerpts must still be present.
{
  const source=f.parse('他抬起手。他打开窗。花瓣飞起，落在水面上。');
  const first='the petals scatter',last='the petals settle on the water';
  const body='[Shot 1] He raises his hand and opens the window, '+first+'.\n[Shot 2] At 00:04.500, close up; '+last+'.';
  const check=(quote,text=body)=>coverageIssue(source,[{coverage:[
    {id:'A1',quote:'raises his hand'},{id:'A2',quote:'opens the window'},{id:'A3',quote}
  ]}],[text]);
  for(const quote of [[first,last],first+'; '+last,first+'；'+last]) assert.equal(check(quote),'');
  for(const quote of [[last,first],[],[first,''],[first,'missing'],first+'; '+first,[first,'opens the window']])
    assert.match(check(quote),/A3/);
  assert.match(check([first,last],body.replace(last,'')+'\noverall_soundscape:\n'+last),/第2处/);
  assert.match(check([first,last],body.replace(last,d(last))),/第2处/);
  assert.match(check([first,last],body.replace(first,'')),/第1处/);
  assert.match(check([first,last],body.replace(last,'the petals sink')),/第2处/);
}

// Steady light may be established before the action in the same segment.
{
  const light='金色晨光自画面右侧斜射，拉长两人影子';
  const script=line=>f.parse('他起身。她抬头。'+line+'。她挥手。');
  const rows=['stands up','looks up','sunlight casts long shadows','waves'].map((quote,i)=>({id:'A'+(i+1),quote}));
  const text='[Shot 1] sunlight casts long shadows. [Shot 2] He stands up. [Shot 3] She looks up and waves.';
  const check=(body,source=light,coverage=rows)=>coverageIssue(script(source),[{coverage}],[body]);
  assert.match(sceneGuide(script(light)),/A3 是持续光照/);
  assert.equal(check(text),'');
  assert.equal(check(text,'清冷的月光从左上方洒下'),'');
  const dark=text.replace(rows[2].quote,'');
  assert.equal(check(dark+' '+rows[2].quote),'');
  assert.match(check(dark.replace('waves','')+' '+rows[2].quote),/A4/);
  assert.match(check(text.replace('stands up','waves and stands up').replace('and waves.','.')),/A4/);
  assert.match(check(text.replace('stands up','looks up').replace('She looks up','She stands up')),/A2/);
  for(const invalid of [dark,rows[2].quote+' '+dark,dark+d(rows[2].quote),dark+'\noverall_soundscape:\n'+rows[2].quote])
    assert.match(check(invalid),/A3 .*光照摘录/);
  for(const line of ['灯光骤然熄灭','晨光从右侧斜射，孩子抬头','晨光从右侧斜射后消失','白光吞没画面','金色晨光下孩子抬头'])
    assert.match(check(text,line),/A3 .*未按序/);
  assert.match(check(text,light,[...rows.slice(0,3),rows[2],rows[3]]),/重复/);
  assert.match(check(text,light,rows.filter(r=>r.id!=='A3')),/漏拍/);
  assert.match(coverageIssue(script(light),[{coverage:rows.slice(0,2)},{coverage:rows.slice(2)}],
    [text,'[Shot 1] She waves.']),/A3 .*第2段/);
}

const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sdp-fidelity-'));
try {
  const store=createStore(dir),p=await store.createProject('回声');
  await store.mutateProject(p.id,q=>{
    q.assets=[{id:'a',kind:'voice',name:'旁白'},{id:'b',kind:'voice',name:'空灵女声'}];
    const e=q.episodes[0];
    e.script.scenes=[
      {id:'s1',heading:'清晨',body:'男孩：屋外下雨了。'},
      {id:'s2',heading:'傍晚',body:'她抬头。\n空灵女声（轻声）：「风停了。」'},
      {id:'s3',heading:'深夜',body:'母亲：今晚没月亮。'},
    ];
    e.shots=[{id:'old',sceneId:'s2',videoFile:'old.mp4',videoPrompt:'keep'}];
  });
  const call=complete=>generateSceneShots(store,{projectId:p.id,sceneId:'s2',askModel:{complete}});
  const reply=word=>({text:JSON.stringify({shots:[{duration:7,voices:['旁白'],voiceSpeakers:['S1'],
    videoPrompt:'[Shot 1] She looks up. The off-screen narrator (S1) says: '+d(word)}]})});
  const before=await store.readProject(p.id);
  await assert.rejects(call(async()=>reply('屋外下雨了。')),/修复后仍未通过/);
  assert.deepEqual(await store.readProject(p.id),before);
  let n=0;
  await call(async({system,promptFor})=>{
    const prompt=promptFor(false);
    if(!n++) {
      assert.doesNotMatch(system+prompt,/屋外下雨|今晚没月亮/);
      assert.match(prompt,/D1 空灵女声/);
      return reply('屋外下雨了。');
    }
    assert.match(prompt,/待修复的原稿/);
    return reply('风停了。');
  });
  const saved=(await store.readProject(p.id)).episodes[0].shots[0];
  assert.equal(n,2);
  assert.deepEqual(saved.voiceIds,['b']);
  assert.equal(saved.voiceSpeakers.b,'S1');
  assert.doesNotMatch(saved.videoPrompt,/屋外下雨|coverage/);
  await store.mutateProject(p.id,q=>{
    q.episodes[0].script.scenes[1].body='她转身。\n她举杯。\n甲：「晚安。」\n画面切黑。';
  });
  const complex=async({promptFor})=>{
    assert.match(promptFor(false),/A3 画面切黑/);
    return {text:JSON.stringify({shots:[
      {videoPrompt:'[Shot 1] She turns and lifts cup. (S1) says '+d('晚安。'),duration:8,coverage:coverage.slice(0,2)},
      {videoPrompt:'[Shot 1] The image fades to black.',duration:4,coverage:coverage.slice(2)}
    ]})};
  };
  await call(complex);
  const previous=await store.readProject(p.id);
  assert.equal(previous.episodes[0].shots.length,2);
  await assert.rejects(call(async req=>{
    const x=JSON.parse((await complex(req)).text);
    x.shots.pop();
    return {text:JSON.stringify(x)};
  }),/A3/);
  assert.deepEqual(await store.readProject(p.id),previous);
} finally { fs.rmSync(dir,{recursive:true,force:true}); }
console.log('SCENE FIDELITY OK');
