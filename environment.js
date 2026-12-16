// Browser and host must agree on reference roles, layout text and review hints.
// Rebuild the client copy with scripts/sync-fidelity.mjs.
export function environmentRules() {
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
export const environment=environmentRules();
