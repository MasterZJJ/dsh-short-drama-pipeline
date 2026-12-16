// Pure checks also used by the standalone browser bundle (scripts/sync-fidelity.mjs).
export function sceneFidelity() {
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
export const fidelity=sceneFidelity();
