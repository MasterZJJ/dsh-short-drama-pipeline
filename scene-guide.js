import {fidelity} from './fidelity.js';

// Only static attributes cross a scene boundary. Never pass free-form handoffs.
export function continuityHint(exit) {
  const states=String(exit||'').replace(/<d>[\s\S]*?<\/d>|[“「『"][^”」』"]*[”」』"]/gi,'').match(/(?:画面|站在|位于|面朝|朝向|视线向|光从)(?:左侧|右侧|左方|右方|左|右|中央|中间|前方|后方)|(?:左手|右手|双手)(?:握|持|拿|举)(?:着)?[\p{Script=Han}]{1,5}(?=[，。、；\s]|$)|逆光|侧光|顶光|背光|\b(?:left|right|center|backlit)\b/giu);
  return states?.length?'上一场末镜落点（仅时空连续时参考静态方位，不复演）：'+[...new Set(states)].slice(0,6).join('、'):'';
}

export function sceneGuide(script) {
  const guide=['本场唯一剧情清单，按下列顺序拍摄，A 是画面或声音事件，D 是发声。逐句保留原文、说话人和情绪，禁止增删、复述、提前或调换。没有 D 时不要编台词。画外音与同名声卡对应，不能替换为通用旁白。不要把清单编号写入视频提示词。',...script.order];
  if(needsEvidence(script)) guide.push('每段在 shots 对象内另加 coverage 数组，如 [{"id":"A1","quote":"the door swings open"}]。每项逐字摘录本段动作描述中实际描写该事件的连续短语。一个动作跨多个镜头时，仍只写一个编号，quote 改为按镜头先后排列的原文短语数组，如 {"id":"A2","quote":["the petals scatter","the petals settle on the water"]}。只摘录画面动作（不含镜号和台词），从 [Shot 1] 起摘录，不取开场风格说明，每个 A 编号全场依次出现一次，按原文顺序排列。每句内的全部动作、转场及场尾声画变化都须明确写出，不能用概括代替。D 由程序从 <d> 核对，不放进 coverage。');
  const lights=script.actions.flatMap((a,i)=>steadyLighting(a)?['A'+(i+1)]:[]);
  if(lights.length && needsEvidence(script))
    guide.push(lights.join('、')+' 是持续光照，可在同段较早的镜头中交代。仍按清单顺序填写 coverage，逐字摘录该镜的光照和投影描写。人物动作、光线变化和转场仍须按剧情顺序。');
  return '\n'+guide.join('\n');
}
function needsEvidence(script) {
  return script.actions.length>=3 || (script.actions.length>0 && script.lines.length>=2)
    || script.actions.some(a=>a.length>60 || /闪回|转场|切黑|黑场|白光|骤然|瞬间/.test(a));
}

// Only standalone, directional light descriptions qualify. Mixed action
// sentences and changes in light must keep their place on the timeline.
function steadyLighting(text) {
  const [light,shadow,...rest]=text.replace(/\s+/g,'').split(/[，,]/);
  if(rest.length) return false;
  const cast=/^(?:拉长|投下|映出)了?(?:[他她]们?|两人|二人|人物|人们|树木)?的?(?:细长的?|长长的?)?(?:影子|身影|投影|阴影|长影)$/;
  if(shadow!==undefined && !cast.test(shadow)) return false;
  const source=/^(?:(?:光线|灯光)[：:])?(?:(?:金色|金黄|暖色|冷色|柔和|微弱|清冷|明亮|昏黄|淡淡)的?)?(?:晨光|阳光|日光|月光|夕阳|灯光|光线|天光|余晖)/;
  const direction=/^(?:自|从|由)(?:画面|镜头)?(?:[左右][上下]?|[上下前后])(?:侧|方|边|角)?(?:斜射|照射|照入|射入|洒入|洒下|照来|打来|投来)(?:进来|而来|入)?$/;
  return source.test(light) && direction.test(light.replace(source,''));
}

// A single script event can span cuts. Match the entire quote first, then
// support the semicolon-joined excerpts returned by older model responses.
// Each fragment must occur in this segment after the preceding one.
function matchExcerpt(body,offset,value) {
  const normalize=s=>typeof s==='string'?s.trim().toLowerCase().replace(/\s+/g,' '):'';
  const quote=normalize(value);
  if(quote && fidelity.clean(quote).length>=2) {
    const at=body.indexOf(quote,offset);
    if(at>=0) return {end:at+quote.length};
  }
  const parts=Array.isArray(value)?value:quote.split(/[;；]/);
  if(!parts.length) return {missing:1};
  for(const [i,part] of parts.entries()) {
    const phrase=normalize(part);
    const at=body.indexOf(phrase,offset);
    if(fidelity.clean(phrase).length<2 || at<0) return {missing:i+1};
    offset=at+phrase.length;
  }
  return {end:offset};
}

export function coverageIssue(script,shots,texts) {
  if(!needsEvidence(script)) return '';
  const positions=new Map();
  const {bindings}=fidelity.compare(script,texts);
  let next=0;
  for(const [i,shot] of shots.entries()) {
    const action=fidelity.actionBody(texts[i]);
    const first=action.search(/\[Shot\s+1\]/i);
    const body=action.slice(Math.max(0,first)).replace(/<d>[\s\S]*?<\/d>|\[Shot\s+\d+\]/gi,'\n')
      .toLowerCase().replace(/\s+/g,' ');
    for(const e of bindings[i]) {
      const id='D'+(e.lineIndex+1);
      if(!positions.has(id)) positions.set(id,i);
    }
    let offset=0;
    if(shot.coverage!=null && !Array.isArray(shot.coverage)) return 'coverage 必须是数组';
    for(const row of shot.coverage||[]) {
      const id='A'+(next+1);
      if(next>=script.actions.length || row?.id!==id)
        return '动作漏拍、重复或乱序，应按 A1 至 A'+script.actions.length+' 顺序，检查 '+id;
      const lighting=steadyLighting(script.actions[next]);
      const match=matchExcerpt(body,lighting?0:offset,row.quote);
      if(match.missing && lighting)
        return id+' 在第'+(i+1)+'段的第'+match.missing+'处光照摘录未匹配。请从本段 [Shot 1] 起的任一镜逐字摘录，不能只写在开场说明里。核对「'+script.actions[next]+'」';
      if(match.missing)
        return id+' 在第'+(i+1)+'段的第'+match.missing+'处摘录未按序匹配。跨镜请将 quote 写成原文短语数组，逐项复制各镜动作，保留正确正文。核对「'+script.actions[next]+'」';
      positions.set(id,i);
      if(!lighting) offset=match.end;
      next++;
    }
  }
  if(next<script.actions.length) return '缺少动作依据，请补拍并提供 coverage：'+script.actions.slice(next).map((a,i)=>'A'+(next+i+1)+' '+a).join(' / ');
  let previous=0;
  for(const entry of script.order) {
    const id=entry.split(' ')[0],segment=positions.get(id);
    if(segment<previous) return entry+' 提前到了第'+(segment+1)+'段，请按剧本顺序排列动作和台词';
    previous=segment??previous;
  }
  return '';
}

// Match explicitly named voices before generic narration. Never change saved assets.
export function voiceBindings(events,cards,generic) {
  const required=[];
  for(const {line,id} of events) {
    const same=cards.filter(c=>c.kind==='voice' && c.name?.trim()===line.name);
    const asset=same.length===1?same[0]:line.off && /^(旁白|画外音|解说词?|narrator|V\.?O\.?)$/i.test(line.name)?generic:null;
    if(asset && !required.some(x=>x.asset.id===asset.id && x.id===id)) required.push({asset,id});
  }
  return required;
}
export function bindingIssue(bindings,voices,ids) {
  const byId=new Map(),byName=new Map();
  for(const {line,id} of bindings) {
    if(!id || /^(对白|台词|独白)$/.test(line.name)) continue;
    if((byId.has(id)&&byId.get(id)!==line.name)||(byName.has(line.name)&&byName.get(line.name)!==id))
      return '请核对说话人 '+line.name+' 与 '+id+' 的对应关系，每人一个稳定编号';
    byId.set(id,line.name);
    byName.set(line.name,id);
  }
  for(const {asset,id} of voices) {
    const index=ids.findIndex(x=>x.asset?.id===asset.id);
    if(index<0 || (id && ids[index].id!==id)) return '请绑定「'+asset.name+'」同名音色并核对 voiceSpeakers '+(id||'');
  }
  return '';
}
