// Shared MiniMax H3 writing rules, based on MiniMax-AI/MiniMax-H3 skills @199b7d0.
// The same serialized prompt and ordered attachments drive preview and submission.
import { createHash } from 'node:crypto';
import { probeMedia } from './render.js';
import { videoRoute, soraSeconds, h3Ratio, h3Resolution } from './api.js';
import {environment} from './environment.js';
import { layoutPrompt } from './store.js';

export const referenceFields = ['subject_definitions','summary','retention_analysis','detailed_description','overall_soundscape','non_diegetic_music'];
const headings = [...referenceFields,'integrated_multimodal_description'];
const headingRE = new RegExp('^[ \\t]*(' + headings.join('|') + ')[ \\t]*:[ \\t]*','gm');
export function fields(text) {
  const out = {};
  const found = [...text.matchAll(headingRE)];
  found.forEach((m,i) => { out[m[1]] = text.slice(m.index+m[0].length,found[i+1]?.index).trim(); });
  return out;
}
export function actionText(text) {
  const f=fields(text);
  return f.detailed_description ?? f.integrated_multimodal_description ?? text;
}
export function instructions(brief={},special=false) {
  const ad = ['product','storyAd'].includes(brief.h3Genre);
  return [
    'H3 写作规则 199b7d0 | 段内可切镜，每段4-11秒。以当前场为准，不按集长填充。英文描述，保留台词、歌词、可见文字原文。可见文字加双引号，JSON 内正确转义。',
    '有参考素材使用 Ref2VA 六字段：'+referenceFields.join(' → ')+'。每个标题加冒号独占一行。',
    special ? '本入口以 six 对象返回六字段，按所列素材名填写 refs。' :
      '确实无素材的纯文本段改用 T2VA 三字段 integrated_multimodal_description、overall_soundscape、non_diegetic_music。无图不能仅挂音色，缺少指定资产时不可自行改为纯文本。',
    'Picture 按 refs 位置编号，Subject 按画面内容独立编号。主体可引用多图，一图可定义多人。角色外观与场景、道具来源写入定义。分镜图直接定义 Picture 的构图用途和镜号。不要推断素材是首尾帧。',
    '每个 [Shot N] 独立写明所处环境、景深和光源作用，包括反打和人物近景。大全景交代空间规模，全景交代地标与站位，中景交代身后层次，近景保留可辨的虚化背景，特写写环境色、轮廓光和散景，大特写可只写受光与反射。不可为了交代环境拉远镜头。',
    '角色图仅锁定脸、头发、体型和服装，道具图仅锁定形状、比例、颜色与材质。忽略素材展示底、展示台、棚拍光和参考姿势，按当前场景重新布光。场景主图贯穿同场所有镜头，保持地标、空间、色调与光向；辅助图只给布局，不锁机位。换景、闪回、黑场、白光和明确的纯色背景遵从剧本。',
    'summary 以 [reference generation] 开始并说明引用用途。retention_analysis 每项写出镜号和保留关系 fully_preserved / partially_preserved / attribute_transfer / weak_reference。不要在此写 S 编号。',
    '六字段在首镜前交代风格、光位和空间，三字段在首镜内写。每镜独立成行。首镜 [Shot 1] 不加切点，后续 [Shot 2] At 00:03.500, the camera cuts to ... 按实际时间递增。交代上一镜动作落点、本镜起点和同步声，服从剧本转向。无后期配乐写 N/A。',
    '每位发声者按本段首次发声分配 (S1)、(S2) 等，跨镜沿用。已定义主体按 <Subject N> (Sx) 写。旁白 The off-screen narrator (Sx) says in an off-screen voiceover: <d>[Chinese] 原句</d>，空镜不加人。有画面对应角色时写闭唇。只在一句跨镜时于两侧用 <scenetrans> 并写明声音连续。不能截断原句。',
    'voices 只放实际声线参考，每个分镜对象额外返回 voiceSpeakers 数组，与 voices 一一对应，例如只有第二位有音色时 ["S2"]。正文不自行生成 Audio 标号，由程序读取附件后写入。另可返回 handoffs 数组，每镜一项 {"entry":"起点","exit":"落点"}，供剪辑衔接检查，不写进正文。',
    ad ? (brief.h3Genre==='product'?'产品广告：优先产品轮廓、功能动作和收尾构图。':'剧情式广告：产品变化由角色行为引出，兼顾反应与功能特写。')+
      '保持产品型号、结构与状态，不虚构功能或文案。只在本场需要时采用以下资料：'+JSON.stringify({facts:brief.h3Facts,screen:brief.h3Screen,voiceOnly:brief.h3VoiceOnly}) :
      '剧情短剧：用表演、视线、物件位置和声桥衔接，以本场已有动作和服装为准。',
  ].join('\n');
}

// Only enforce the full schema on newly generated structured prompts. Existing
// free text remains editable and retains its own field layout.
export function draftIssue(text,nImages,nVoices,speakerIds) {
  const f=fields(text);
  const names=[...text.matchAll(headingRE)].map(m=>m[1]);
  if(!names.length) return '';
  const expected=nImages?referenceFields:['integrated_multimodal_description','overall_soundscape','non_diegetic_music'];
  if(names.join()!==expected.join() || names.some(k=>!f[k])) return '请按素材用途完整输出'+(nImages?'六':'三')+'字段，标题顺序固定';
  if(!cutList(text).length) return '缺少 [Shot 1]';
  if(speakerIds!==undefined && (!Array.isArray(speakerIds)||speakerIds.length!==nVoices||
    new Set(speakerIds).size!==speakerIds.length||speakerIds.some(id=>!/^S[1-9]\d*$/.test(id)||!speechEvents(text).some(e=>e.id.split(',').includes(id))))) return '请核对 voiceSpeakers 与实际发声人的对应关系';
  for(const m of text.matchAll(/<Subject (\d+)>/gi)) {
    if(!f.subject_definitions?.includes(m[0])) return '未定义的主体 '+m[0];
  }
  try {checkRefs(text,nImages,nVoices);} catch(e){return e.message;}
  return '';
}
export function cutList(text) {
  const action=actionText(text).replace(/<d>[\s\S]*?<\/d>/gi,'');
  return [...action.matchAll(/\[Shot\s+(\d+)\](?:\s+At\s+(\d+):(\d+(?:\.\d+)?))?/gi)]
    .map(m=>({no:+m[1],at:m[2]===undefined?null:+m[2]*60+Number(m[3])}));
}
export function cutIssue(text,duration) {
  const cuts=cutList(text);
  for(const [i,c] of cuts.entries()) {
    if(c.at!==null && c.at>=duration) return '镜头时间码必须小于本段时长';
    if(c.no!==i+1) return '镜头编号须从 Shot 1 连续递增';
    if(!i && c.at!==null) return '首镜不应带切镜时间码';
    if(i && (c.at===null || c.at<=(cuts[i-1].at??0))) return '后续镜头时间码缺失或未严格递增';
  }
  return '';
}
export function speechEvents(text) {
  const body=actionText(text);
  const events=[];
  let pos=0,shot=1;
  for(const m of body.matchAll(/<d>([\s\S]*?)<\/d>/gi)){
    const prefix=body.slice(pos,m.index);
    const lastCut=[...prefix.matchAll(/\[Shot\s+(\d+)\]/gi)].at(-1);
    if(lastCut) shot=Number(lastCut[1]);
    const cue=prefix.slice(lastCut?.index??0);
    const id=[...cue.matchAll(/\((S\d+(?:,S\d+)*)\)/g)].at(-1)?.[1]||'';
    const voiceover=/narrator|voice[ -]?over|off-screen (voice|narration)|旁白|画外音/i.test(cue);
    events.push({shot,id,voiceover,line:m[1].replace(/^\s*\[[^\]]+\]\s*/,'').trim()});
    pos=m.index+m[0].length;
  }
  return events;
}
export function shotKey(s) {
  return createHash('sha256').update(JSON.stringify([s.videoPrompt,s.duration,s.aspect,s.resolution,s.refIds,s.spaceRefId,s.voiceIds,s.voiceSpeakers||{}])).digest('hex');
}
export function planFor(raw,shot) {
  const handoffs=Array.isArray(raw.handoffs)?raw.handoffs.slice(0,32).map(x=>({
    entry:String(x?.entry||'').slice(0,200),exit:String(x?.exit||'').slice(0,200)
  })):[];
  const voiceSpeakers = {};
  for(const [i,id] of shot.voiceIds.entries()) {
    const value=raw.voiceSpeakers?.[i];
    if(/^S[1-9]\d*$/.test(value)) voiceSpeakers[id]=value;
  }
  const events=speechEvents(shot.videoPrompt);
  const narrator=events.find(e=>e.voiceover && e.id);
  if(narrator && raw.narratorId && shot.voiceIds.includes(raw.narratorId)) voiceSpeakers[raw.narratorId]=narrator.id;
  shot.voiceSpeakers=voiceSpeakers;
  if(handoffs.length) shot.promptPlan={schemaVersion:1,handoffs,source:shotKey(shot)};
  return shot;
}
function checkRefs(text,images,audios) {
  for(const m of text.matchAll(/<?\b(Picture|Audio)\s+(\d+)\b>?/gi)){
    if(+m[2]<1||+m[2]>(m[1].toLowerCase()==='audio'?audios:images))
      throw Error(m[1]+' '+m[2]+' 超出实际发送范围，请核对绑定');
  }
}
function speakerMap(text,events,voices,bindings) {
  if(!voices.length) return [];
  const ids=[...new Set(events.flatMap(x=>x.id.split(',')).filter(Boolean))];
  const f=fields(text);
  const mapped=voices.map((v,i)=>{
    const def=(f.subject_definitions||'').split('\n').find(s=>s.trim().startsWith('<Audio '+(i+1)+'>'));
    const explicit=def?.match(/\((S\d+)\)/)?.[1];
    const selected=bindings?.[v.id];
    if(explicit && selected && explicit!==selected) throw Error('音色 '+v.name+' 与正文说话人冲突');
    const speaker=selected||explicit||(ids.length===voices.length && events.every(e=>e.id)?ids[i]:null);
    if(speaker && !ids.includes(speaker)) throw Error('音色 '+v.name+' 对应的 '+speaker+' 没有发声');
    if(!speaker && (ids.length>1 || (events.length>1 && voices.length>1))) throw Error('请为音色 '+v.name+' 指定对应的说话人编号');
    return speaker||'';
  });
  if(new Set(mapped.filter(Boolean)).size!==mapped.filter(Boolean).length) throw Error('多张音色卡绑定了同一说话人，请检查');
  return mapped;
}

// These instructions exist only on the request copy. They never change the
// editable prompt, handoff hash or reference order.
function referenceNotes(refs) {
  const notes=[];
  if(refs.character.length) notes.push(refs.character.join(', ')+': character identity, hair, build and wardrobe only. Follow scripted poses.');
  if(refs.prop.length) notes.push(refs.prop.join(', ')+': prop shape, proportions, color and material only.');
  if(refs.character.length || refs.prop.length) notes.push('Discard character and prop sheet backdrops, display stands and studio lighting. Relight subjects in the scripted setting.');
  if(refs.scene.length) notes.push(refs.scene.join(', ')+': use the matching location for every shot there, including reverse angles and close-ups. Preserve spatial depth, palette and light direction. Follow scripted changes of place, flashbacks, light changes, solid backgrounds and transitions.');
  return notes;
}
function locationCue(info) {
  const cues=[];
  if(/树干|主干|tree trunk/i.test(info)) cues.push('tree trunk');
  if(/云海|云层|cloud sea|sea of clouds/i.test(info)) cues.push('layered clouds');
  if(/悬崖|崖顶|cliff/i.test(info)) cues.push('cliff contours');
  if(/石柱|stone pillars?/i.test(info)) cues.push('stone columns');
  if(/村落|村庄|village/i.test(info)) cues.push('village silhouettes');
  return cues.slice(0,2).join(' and ');
}
function reinforceCuts(text,refs) {
  if(!refs.scene.length || refs.places.size!==1 || !(refs.character.length || refs.prop.length)) return text;
  const action=actionText(text);
  const heading=[...text.matchAll(headingRE)].find(m=>['integrated_multimodal_description','detailed_description'].includes(m[1]));
  const start=text.indexOf(action,heading?heading.index+heading[0].length:0);
  if(!action || start<0) return text;
  const source=refs.scene.join(', ');
  const cue=locationCue(refs.info);
  const preamble=action.split(/\[Shot\s+\d+\]/i)[0];
  // Only reuse explicitly stated lighting. Never infer a new source from the genre.
  const fire=preamble.match(/\b(?:crimson|red-gold|golden|orange|scarlet) (?:divine )?fire\b/i)?.[0];
  const illumination=fire ? ' Let the established '+fire+' cast rim light and colored reflections on visible surfaces.' :
    ' Carry the scene light direction and color into contours and surface reflections.';
  const updated=action.replace(/<d>[\s\S]*?<\/d>|\[Shot\s+\d+\](?:<d>[\s\S]*?<\/d>|(?!\[Shot\s+\d+\])[\s\S])*/gi,full=>{
    if(!full.startsWith('[')) return full;
    const body=full;
    const c=environment.inspect(body);
    if(c.change || !c.near || (c.lit && (c.located || c.tight))) return full;
    const backdrop=c.tight || c.located ? '' : ' Retain the softly defocused '+(cue||'location landmarks')+' behind the subject where visible.';
    const lighting=c.lit?'':illumination;
    const anchor=' Match the setting and light of '+source+' at this framing.'+backdrop+lighting;
    return full.trimEnd()+anchor+full.slice(full.trimEnd().length);
  });
  return text.slice(0,start)+updated+text.slice(start+action.length);
}

function compose(text,events,pictures,voices,speakers,duration,style,refs,warnings) {
  const f=fields(text);
  const structured=referenceFields.every(k=>Object.hasOwn(f,k));
  const voiceLines=voices.map((v,i)=>'<Audio '+(i+1)+'> supplies only the vocal timbre'+
    (speakers[i]?' for ('+speakers[i]+')':'')+'.');
  if(structured && voices.length){
    const missing=voiceLines.filter((_,i)=>!f.subject_definitions.includes('<Audio '+(i+1)+'>'));
    if(missing.length) f.subject_definitions+='\n'+missing.join('\n');
    const extra=voices.map((_,i)=>'<Audio '+(i+1)+'>').filter(t=>!f.retention_analysis.includes(t));
    if(extra.length) f.retention_analysis+='\n'+extra.map(t=>t+': reference - vocal timbre only.').join('\n');
    f.summary=f.summary.replace(/^(?:\[reference generation\]|reference generation\s*[—-])\s*/i,'[reference generation + audio reference] ');
    if(!f.summary.startsWith('[')) f.summary='[reference generation + audio reference] '+f.summary;
    const applied=new Set();
    f.detailed_description=f.detailed_description.replace(/<d>[\s\S]*?<\/d>|\((S\d+)\)/g,(mark,id)=>{
      if(!id) return mark;
      const i=speakers.indexOf(id);
      if(i<0 || applied.has(id) || f.detailed_description.includes('<Audio '+(i+1)+'>')) return mark;
      applied.add(id);
      return mark+', with the timbre of <Audio '+(i+1)+'>,';
    });
    text=referenceFields.map(k=>k+':\n'+f[k]).join('\n\n');
  }
  const notes=['One '+duration+'-second video. Follow the scripted shots and cuts in order.'];
  if(pictures.length && !structured) notes.push('Reference images, in the order provided: '+pictures.map((p,i)=>(i+1)+' = '+p.role).join('; ')+'.');
  for(const pic of pictures) {
    if(['appearance','mechanism','state','closing'].includes(pic.role)) notes.push('Use <Picture '+pic.number+'> for '+({appearance:'product appearance',mechanism:'functional details',state:'the scripted product state',closing:'the closing composition'})[pic.role]+'.');
  }
  if(style && !structured && !f.integrated_multimodal_description) notes.push('Visual style: '+style);
  if(voices.length) {
    if(!structured) notes.push('Voice references: '+voices.map((_,i)=>'<Audio '+(i+1)+'>').join(', ')+' are attached voice samples. '+voiceLines.join(' '));
    notes.push('Use voice samples for timbre only. Follow the scripted delivery. Never copy sample words.');
  }
  notes.push('Show only explicitly scripted visible text in its original language. No automatic captions or production labels.');
  if(events.length){
    notes.push('Speak every tagged line exactly once in order, in its indicated language. Keep each voice with its assigned speaker. Continue split lines across cuts without repetition.');
    if(events.some(e=>e.voiceover)) notes.push('Narration is off-screen Mandarin voice-over for Chinese lines. Keep any scripted on-screen speech separate. Never show the narrator or lip-sync narration.');
  }else notes.push('No speech, no voice-over, no narration, no reading of any text aloud. '+(f.non_diegetic_music?'Follow the specified soundscape and music.':'Diegetic ambience and foley only.'));
  const original=[text,...notes].join('\n');
  const roleNotes=referenceNotes(refs);
  let prompt=[reinforceCuts(text,refs),...roleNotes,...notes].join('\n');
  // Optional continuity guidance must never turn a valid old submission into
  // an over-limit request. Keep the original script and mandatory instructions.
  if(prompt.length>12000 && original.length<=12000) {
    prompt=[text,...roleNotes,...notes].join('\n');
    if(prompt.length>12000) prompt=original;
    warnings.push('提示词接近长度上限，已省略部分环境补充说明，原稿未截断');
  }
  if(prompt.length>12000) throw Error('最终请求超过本地 12000 字符限制 '+(prompt.length-12000)+' 字符，请精简后再提交。原稿未截断');
  return prompt;
}

export async function prepareVideo(store,settings,project,shot,probe=probeMedia) {
  const protocol=videoRoute(settings.video.baseUrl||'',settings.video.protocol).mode;
  const duration=Number(shot.duration);
  if(!(duration>0 && duration<=11)) throw Error('时长无效或超过11秒，请调整分镜');
  if(protocol==='h3' && duration<4) throw Error('H3 段长须为 4–11 秒');
  const seconds=protocol==='sora'?Number(soraSeconds(duration)):Math.round(duration);
  if(seconds>11) throw Error('当前接口会将段长扩展到12秒，请缩短或换接口');
  const refs=shot.refIds||[];
  const guide=shot.spaceRefId?refs.indexOf(shot.spaceRefId)+1:0;
  if(shot.spaceRefId&&!guide) throw Error('缺少已指定的场景辅助图');
  const environmentRefs=environment.references(project,shot,refs);
  const text=layoutPrompt(String(shot.videoPrompt||'').trim(),guide,environmentRefs.info);
  if(!text) throw Error('缺少提示词正文');
  const events=speechEvents(text);
  const ids=events.length?(shot.voiceIds||[]):[];
  if(refs.length>9||ids.length>3||new Set(refs).size!==refs.length||new Set(ids).size!==ids.length) throw Error('附件重复或超出 9 图、3 音色限制');
  if(protocol==='h3' && !refs.length && ids.length) throw Error('当前 H3 桥接不支持单独音色，请补参考图或取消音色');
  if(protocol==='sora' && (ids.length||refs.length>1)) throw Error('Sora 接口只支持一张参考图且不支持音色');
  const issue=cutIssue(text,Math.min(duration,seconds));
  if(issue) throw Error(issue);
  if(/<\/?d>/i.test(text.replace(/<d>[\s\S]*?<\/d>/gi,''))) throw Error('台词标签不完整');
  checkRefs(text,refs.length,ids.length);
  const warnings=environment.review(text,environmentRefs);
  if(duration!==seconds) warnings.push('当前接口将 '+duration+' 秒映射为 '+seconds+' 秒');
  const structure=fields(text);
  if(structure.integrated_multimodal_description && refs.length) warnings.push('三字段稿绑定了参考图，请核对是否需要重新生成六字段稿');
  if(structure.subject_definitions && !refs.length) warnings.push('六字段稿未挂参考图，请检查是否缺少资产');
  if(!events.length && shot.voiceIds?.length) warnings.push('未找到发声台词，本段不发送音色附件');
  if((text.match(/<d>/gi)||[]).length!==events.length) throw Error('台词必须放在镜头描述字段内');
  const split=events.map(e=>e.line);
  for(let i=0;i<split.length;i++){
    const prev=split[i-1]?.endsWith('<scenetrans>')||false;
    if(prev!==split[i].startsWith('<scenetrans>') || (prev && (events[i].id!==events[i-1].id || events[i].shot<=events[i-1].shot))) throw Error('跨镜台词缺少配对标记，或说话人发生变化');
  }
  if(split.at(-1)?.endsWith('<scenetrans>')) throw Error('末句跨镜台词缺少后半句');
  const load=async(id,i,kind)=>{
    const img=kind==='image';
    const a=project.assets.find(a=>a.id===id);
    const label=(img?'参考图 ':'音色 ')+(i+1)+' '+(a?.name||id);
    const file=a?.[kind+'File'];
    if(!file || (a.kind==='voice')===img) throw Error(label+' 缺失，请检查资产卡');
    let data;
    try { data=await store.readFile(project.id,file); } catch { throw Error(label+' 文件无法读取，已停止提交'); }
    if(!data.data?.length) throw Error(label+' 文件为空');
    const url='data:'+(a[kind+'Mime']||data.mime||(img?'image/png':'audio/mpeg'))+';base64,'+data.data.toString('base64');
    const role=img?(id===shot.spaceRefId?'layout only':a.kind==='storyboard'?'storyboard composition':(['product','storyAd'].includes(project.brief.h3Genre)&&a.h3Role)||a.kind):'timbre';
    const info={id,name:a.name,role,number:i+1};
    if(!img && protocol==='h3') {
      const meta=await probe(await store.filePath(project.id,file),settings.render?.ffprobe);
      info.seconds=meta.duration;
      if(!meta.duration || meta.hasAudio===false) throw Error(label+' 无法验证音频时长，请检查文件和 ffprobe');
      else if(meta.duration<2 || meta.duration>15) throw Error(label+' 为 '+meta.duration+' 秒，H3 音色需 2–15 秒');
    }
    return {info,url};
  };
  const images=await Promise.all(refs.map((id,i)=>load(id,i,'image')));
  const audios=await Promise.all(ids.map((id,i)=>load(id,i,'audio')));
  const pictures=images.map(x=>x.info),voices=audios.map(x=>x.info);
  if(voices.reduce((sum,x)=>sum+(x.seconds||0),0)>15.00001) throw Error('音色参考合计超过15秒，请缩短或重选');
  const speakers=speakerMap(text,events,voices,shot.voiceSpeakers);
  voices.forEach((v,i)=>{v.speaker=speakers[i];if(!v.speaker)warnings.push(v.name+' 缺少明确的 S 编号，请核对旧稿');});
  const prompt=compose(text,events,pictures,voices,speakers,seconds,project.bible?.styleAnchor,environmentRefs,warnings);
  checkRefs(prompt,images.length,audios.length);
  const aspect=shot.aspect||project.brief.aspect||'9:16';
  const resolution=Number(shot.resolution)||768;
  const plan=shot.promptPlan;
  const cuts=cutList(text);
  if(plan && plan.source!==shotKey(shot)) warnings.push('手改后旧衔接记录已失效，本次按当前正文提交');
  if(plan && plan.source===shotKey(shot)) cuts.forEach((c,i)=>Object.assign(c,plan.handoffs[i]));
  const preview={mode:refs.length||ids.length?'Ref2VA':'T2VA',protocol,duration:seconds,pictures,voices,events,cuts,prompt,warnings,
    aspect:protocol==='h3'?h3Ratio(aspect):aspect,resolution:protocol==='h3'?h3Resolution(resolution,settings.video.size):resolution};
  return {preview,request:{prompt,duration:seconds,aspect,resolution,referenceImages:images.map(x=>x.url),referenceAudios:audios.map(x=>x.url)}};
}


// New prompts are patched one physical shot line at a time. Legacy free text
// still goes through the original full-text review and the host's rewriteIssue.
export function localEdit(source,template,guide) {
  const changes=[];
  const f=fields(source);
  const action=f.detailed_description||f.integrated_multimodal_description;
  const segments=[];
  if(action) {
    const offset=source.indexOf(action,source.indexOf(f.detailed_description?'detailed_description:':'integrated_multimodal_description:'));
    for(const m of action.matchAll(/^(\[Shot\s+(\d+)\](?:\s+At\s+\d+:\d+\.\d+,)?[ \t]*)([^\r\n]+)/gmi)){
      segments.push({shotId:Number(m[2]),start:offset+m.index+m[1].length,text:m[3]});
    }
  }
  if(segments.length && (segments.length!==cutList(source).length || segments.some((m,i)=>m.shotId!==i+1))) {
    throw Error('请检查镜头编号，每镜另起一行后再优化。原稿已保留');
  }
  if(!segments.length){
    return {changes,system:template+'\n旧稿全文模式，只返回完整正文。',prompt:guide+'\n参考提示词原文：\n\n'+source,merge:out=>out};
  }
  const system=template.replace(/^(?:只输出(?:改写|润色|优化)|Output only the rewritten prompt text).*$/gm,'')+'\n局部编辑模式：原文只读。仅返回 JSON {"edits":[{"shotId":1,"text":"该镜行内完整描述，省略行首镜号和切点"}]}。只处理下列可编辑行，没必要改的行省略。禁止换行、改编号、方向、持物手、开合状态及台词块。';
  const prompt=guide+'\n参考提示词原文：\n\n'+source+'\n可编辑行：'+JSON.stringify(segments.map(({shotId,text})=>({shotId,text})));
  return {system,prompt,changes,merge(reply) {
    const fail=()=>{throw Error('局部优化结果不合规，已保留原稿');};
    let patch;
    try {patch=JSON.parse(reply);} catch {fail();}
    if(!Array.isArray(patch?.edits) || Object.keys(patch).length!==1) fail();
    const seen=new Set();
    const locked=s=>JSON.stringify(s.match(/"[^"]*"|<d>[\s\S]*?<\/d>|<[^>]+>|\(S\d+(?:,S\d+)*\)|\d+:\d+(?:\.\d+)?|\b(?:left|right|folded|unfolded|open|closed|screen-left|screen-right|off-screen|narrator|voiceover)\b|[左右]|<scenetrans>|<cutoff>/gi)||[]);
    for(const item of patch.edits){
      const line=segments.find(x=>x.shotId===item?.shotId);
      if(!line||seen.has(item.shotId)||typeof item.text!=='string'||Object.keys(item).some(k=>!['shotId','text'].includes(k))) fail();
      seen.add(item.shotId);
      const text=item.text.trim();
      if(!text||/[\r\n]|\[Shot\s|Screen direction:|(?:subject_definitions|overall_soundscape|non_diegetic_music):/i.test(text)||locked(text)!==locked(line.text)) fail();
      // Ignore just an edit that would strip a close-up of its last
      // environment cue. Other valid edits can still be applied.
      const prior=environment.inspect(line.text),next=environment.inspect(text);
      if(prior.near && !prior.change && ((prior.lit && !next.lit) || (prior.located && !next.located))) continue;
      if(text!==line.text) changes.push({shotId:line.shotId,start:line.start,before:line.text,after:text});
    }
    return changes.sort((a,b)=>b.start-a.start).reduce((s,c)=>s.slice(0,c.start)+c.after+s.slice(c.start+c.before.length),source);
  }};
}
