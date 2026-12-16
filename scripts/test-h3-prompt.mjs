import assert from 'node:assert/strict';
import {prepareVideo, localEdit, shotKey, instructions, draftIssue, cutIssue, planFor} from '../h3-prompt.js';
import {normalizeProject} from '../store.js';
import {rewriteIssue} from '../h3.js';
import {generateVideo} from '../api.js';
const settings={video:{baseUrl:'https://model.test',protocol:'h3'}};
const project={id:'p',brief:{h3Genre:'storyAd',h3Facts:'folded'},bible:{},assets:[
  ...['a','b','c'].map(id=>({id,name:id,imageFile:id+'.png',kind:'character'})),
  ...['v1','v2','v3'].map(id=>({id,name:id,audioFile:id+'.mp3',kind:'voice'}))
]};
const store={filePath:async(_,file)=>file,readFile:async(_,file)=>({data:Buffer.from(file)})};
const text=[
  'subject_definitions:','<Subject 1> is from <Picture 1> and <Picture 2>.','<Subject 2> is also from <Picture 1>.',
  'summary:','[reference generation] Two friends meet.',
  'retention_analysis:','<Subject 1> (appears in [Shot 1], [Shot 2]): fully_preserved - clothing.',
  'detailed_description:','Daylight.',
  '[Shot 1] <Subject 1> (S1) walks left and says: <d>[Chinese] 你好。</d>',
  '[Shot 2] At 00:04.000, <Subject 2> (S2) says: <d>[Chinese] 好久不见。</d>',
  '<Subject 1> (S1) says: <d>[Chinese] 是啊。</d> The phone shows "已连接".',
  'overall_soundscape:','Wind.','non_diegetic_music:','N/A'
].join('\n');
const shot={id:'s',duration:8,resolution:768,aspect:'',refIds:['a','b','c'],spaceRefId:'c',voiceIds:['v1','v2'],videoPrompt:text};
const run=(patch={},seconds=4,files=store)=>prepareVideo(files,settings,project,{...shot,...patch},async()=>({duration:seconds,hasAudio:true}));
const {preview:p,request}=await run();
assert.deepEqual(p.events.map(x=>x.id),['S1','S2','S1']);
assert.deepEqual(p.voices.map(x=>x.speaker),['S1','S2']);
assert.deepEqual(p.cuts,[{no:1,at:null},{no:2,at:4}]);
assert.equal(p.pictures[2].role,'layout only');
assert.match(p.prompt,/reference generation \+ audio reference/);
assert.match(p.prompt,/已连接/);
assert.doesNotMatch(p.prompt,/exactly one spoken line|No second voice|The speaker is|PRODUCTION NOTES/i);
assert.doesNotMatch(JSON.stringify(p),/base64|apiKey/);
assert.equal(request.prompt,p.prompt);
const realFetch=globalThis.fetch;
try {
  let seen=false;
  globalThis.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body);
    assert.equal(body.content[0].text,p.prompt);
    assert.equal(body.duration,p.duration);
    assert.deepEqual(body.content.slice(1).map(m=>m[m.type].url),[...request.referenceImages,...request.referenceAudios]);
    assert.deepEqual(body.content.slice(1).map(m=>m.role),['reference_image','reference_image','reference_image','reference_audio','reference_audio']);
    seen=true;
    throw Error('TEST END');
  };
  await assert.rejects(generateVideo(settings,request),/TEST END/);
  assert.ok(seen);
} finally {globalThis.fetch=realFetch;}
const only=await run({voiceIds:['v2'],voiceSpeakers:{v2:'S2'}});
assert.match(only.preview.prompt,/<Audio 1> supplies only the vocal timbre for \(S2\)/);
await assert.rejects(run({voiceIds:['v2']}),/指定/);
await assert.rejects(run({refIds:[],spaceRefId:''}),/单独音色/);
await assert.rejects(run({duration:12}),/11秒/);
await assert.rejects(run({videoPrompt:text.repeat(1)+'x'.repeat(12000)}),/截断/);
await assert.rejects(run({videoPrompt:text.replace('04.000','08.000')}),/时间码/);
await assert.rejects(run({},1),/2–15/);
await assert.rejects(run({voiceIds:['v1','v2','v3']},6),/合计超过/);
for(const file of ['b.png','v2.mp3']){
  await assert.rejects(run({},4,{...store,readFile:async(id,f)=>{if(f===file)throw Error('missing');return store.readFile(id,f);}}),/无法读取/);
}
const narration='[Shot 1] The off-screen narrator (S1) says in an off-screen voiceover: <d>[Chinese] 有些精彩，不需要很大。</d>';
const vo=(await run({videoPrompt:narration,voiceIds:['v1']})).preview;
assert.equal(vo.prompt.split('有些精彩').length,2);
assert.equal(vo.events[0].voiceover,true);
assert.doesNotMatch(vo.prompt,/no voice-over|No speech/i);
const crossing='[Shot 1] (S1) says <d>[Chinese] 轻巧一点，<scenetrans></d>\n[Shot 2] At 00:02.000, (S1) continues <d>[Chinese] <scenetrans>自由多一点。</d>';
assert.equal((await run({videoPrompt:crossing,voiceIds:['v1']})).preview.events.length,2);
await assert.rejects(run({videoPrompt:crossing.replace('<scenetrans>','')}),/跨镜/);
assert.ok(cutIssue('[Shot 1] [Shot 3] At 00:03.000, B.',8));
assert.equal(cutIssue(text,8),'');
assert.equal(draftIssue(text,3,2,['S1','S2']),'');
assert.ok(draftIssue(text.replace('summary:',''),3,2));
assert.ok(draftIssue(text,3,2,['S1','S3']));
const local=localEdit(text,'','');
const before=text.split('\n').find(l=>l.startsWith('[Shot 1]')).slice(9);
const patch=t=>JSON.stringify({edits:[{shotId:1,text:t}]});
const out=local.merge(patch(before.replace('walks','walks steadily')));
assert.equal(rewriteIssue(text,out,8),'');
assert.equal(out,text.replace('walks','walks steadily'));
for(const bad of ['wrong',patch(before.replace('left','right')),patch(before.replace('你好','您好')),patch(before.replace('S1','S2')),patch('new\nline')]) assert.throws(()=>local.merge(bad),/保留原稿/);
assert.match(instructions(project.brief),/剧情式广告.*folded/);
assert.doesNotMatch(instructions({h3Facts:'SECRET'}),/SECRET/);
const plan=planFor({handoffs:[{entry:'start',exit:'end'}],voiceSpeakers:['S1','S2']},{...shot,videoPrompt:p.prompt});
assert.equal(shotKey(plan),plan.promptPlan.source);
assert.notEqual(shotKey({...plan,duration:9}),plan.promptPlan.source);
const saved=normalizeProject({...project,episodes:[{id:'ep',shots:[plan]}]});
assert.equal(saved.brief.h3Genre,'storyAd');
assert.equal(saved.episodes[0].shots[0].voiceSpeakers.v2,'S2');
assert.equal(saved.episodes[0].shots[0].promptPlan.handoffs[0].exit,'end');
console.log('H3 PREVIEW / PAYLOAD / AUDIO / LOCAL EDIT OK');

import {layoutPrompt} from '../store.js';
import {environment} from '../environment.js';
{
  const world={...project,brief:{},assets:[...project.assets,
    {id:'place',kind:'scene',name:'云海'},
    {id:'wide',parentId:'place',kind:'variant',desc:'树干与云层',imageFile:'wide.png'},
    {id:'map',parentId:'place',kind:'variant',imageFile:'map.png'},
    {id:'actor',parentId:'a',kind:'variant',imageFile:'actor.png'},
    {id:'cup',kind:'prop',imageFile:'cup.png'},
    {id:'cupSide',kind:'variant',parentId:'cup',imageFile:'side.png'},
    {id:'other',kind:'scene',name:'卧室',imageFile:'other.png'}]};
  const old='Use <Picture 4> as the scene layout reference only. Preserve the same room geometry, door and window positions, furniture placement, light direction and movement paths. Keep the scripted camera angle, not the reference viewpoint.';
  const source=text.replace('summary:',old+'\nsummary:').replace('Daylight.','Golden fire shines from above.')
    .replace('At 00:04.000,','At 00:04.000, medium close-up,');
  const testShot={...shot,refIds:['actor','cupSide','wide','map'],spaceRefId:'map',videoPrompt:source};
  const go=patch=>prepareVideo(store,settings,world,{...testShot,...patch},async()=>({duration:4,hasAudio:true}));
  const savedBefore=JSON.stringify(testShot);
  const {preview,request}=await go({});
  assert.equal(preview.prompt,request.prompt);
  assert.equal(JSON.stringify(testShot),savedBefore);
  assert.ok(preview.warnings.some(t=>t.includes('镜头 2')));
  assert.match(preview.prompt,/<Picture 1>: character identity/);
  assert.match(preview.prompt,/<Picture 2>: prop shape/);
  assert.match(preview.prompt,/Match the setting and light of <Picture 3>.*tree trunk and layered clouds.*Golden fire/);
  assert.match(preview.prompt,/Picture 4> as the scene layout reference only.*cloud layers/);
  assert.doesNotMatch(preview.prompt,/room geometry|furniture/);
  assert.equal(preview.prompt.match(/scene layout reference only/g).length,1);
  assert.deepEqual(preview.cuts,p.cuts);
  assert.deepEqual(preview.events,p.events);
  assert.deepEqual(preview.voices,p.voices);
  assert.deepEqual(request.referenceImages.map(x=>Buffer.from(x.split(',')[1],'base64').toString()),['actor.png','side.png','wide.png','map.png']);
  assert.equal(normalizeProject({...world,episodes:[{id:'ep',shots:[testShot]}]}).episodes[0].shots[0].videoPrompt,source);
  assert.equal(layoutPrompt(source,0),text.replace('Daylight.','Golden fire shines from above.').replace('At 00:04.000,','At 00:04.000, medium close-up,'));
  assert.match(layoutPrompt(source,3,'卧室'),/Picture 3> as the scene layout reference only.*room geometry/);
  assert.match(layoutPrompt(source,2,'悬崖'),/terrain, landmarks/);
  const custom='Use <Picture 1> as the scene layout reference only. Keep this custom line.';
  assert.equal(layoutPrompt(custom,0),custom);
  const swapped=(await go({refIds:['wide','actor','cupSide'],spaceRefId:''})).preview.prompt;
  assert.match(swapped,/Match the setting and light of <Picture 1>/);
  assert.doesNotMatch(swapped,/scene layout reference only/);
  assert.doesNotMatch((await go({refIds:[...testShot.refIds,'other']})).preview.prompt,/Match the setting and light of/);
  for(const change of ['flashback','fade to black','white light swallows the frame','纯黑','画面切黑','白光吞没画面']){
    const result=await go({videoPrompt:source.replace('medium close-up,','medium close-up, '+change+',')});
    assert.doesNotMatch(result.preview.prompt,/Match the setting and light of/);
    assert.ok(!result.preview.warnings.some(w=>w.includes('镜头 2')));
  }
  const macro=(await go({videoPrompt:source.replace('medium close-up','extreme close-up')})).preview.prompt;
  assert.match(macro,/colored reflections/);
  assert.doesNotMatch(macro,/defocused/);
  const nearLimit=await go({videoPrompt:'[Shot 1] Close-up. '+ 'x'.repeat(11200),voiceIds:[]});
  assert.ok(nearLimit.preview.prompt.length<=12000);
  assert.match(nearLimit.preview.warnings.join(''),/长度上限/);
  const protectedLine='Close-up with a red glow against blurred clouds.';
  const protectedText=text.replace(before,protectedLine);
  assert.equal(localEdit(protectedText,'','').merge(patch('Close-up of her face.')),protectedText);
  assert.equal(environment.review('[Shot 1] Extreme close-up with reflected light.',environment.references(world,testShot)).length,0);
  console.log('SCENE REFERENCES / NEAR SHOTS / TRANSITIONS / LIMIT OK');
}
