/* MMA promotion filter for the Fights page (Upcoming and Results).
   Owner, 1 Dec 2026 (MMA site review, decision 1, filter B): MMA opens on the UFC; Elsewhere holds All and
   the single promotions (PFL, ONE, KSW, RIZIN, Cage Warriors). Replaces the 24 Nov 2026 "All first" chip row.
   Owner, 1 Dec 2026 (later the same day, from a phone): the "Australians" option is removed, so the switch is
   two-way, UFC | Elsewhere. A saved or linked "au" falls back to the UFC (mode()). Australian and New Zealand
   fighters (data/ufc-fighter-countries.json, au and nz; fighters on the UFC roster list, so a former UFC
   fighter on a PFL card counts, an Australian who never fought in the UFC does not) stay findable through a
   small "AUS" / "NZ" marker beside their name on every bout (localTag()), and the MMA Overview keeps their
   cards and results in its main layer (hasLocal()).
   The same layers order the MMA Overview and the MMA news (story(), layer()): UFC first; Australians and
   New Zealanders whatever the promotion; at most three "Big names elsewhere"; the rest one tap away. */
window.BEFNMMAFilter=(()=>{
 'use strict';
 const PROMOS={ufc:/\bufc\b|ultimate fighting championship/,one:/\bone\b|one championship/,pfl:/\bpfl\b|professional fighters league/,
  ksw:/\bksw\b/,rizin:/\brizin\b/,cw:/cage warriors|\bcw\b/};
 const ELSEWHERE=['pfl','one','ksw','rizin','cw'];
 const MODES=['ufc','else','all',...ELSEWHERE];
 const DEFAULT='ufc';
 const LABELS={ufc:'UFC',else:'non-UFC',all:'MMA',one:'ONE Championship',pfl:'PFL',ksw:'KSW',rizin:'RIZIN',cw:'Cage Warriors'};
 const key=name=>String(name||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z]/g,'');
 let local=null,roster=null;
 const ready=(typeof fetch==='function'?fetch('data/ufc-fighter-countries.json').then(r=>r.ok?r.json():null).catch(()=>null):Promise.resolve(null))
  .then(d=>{const all=Object.entries(d&&d.fighters||{});roster=new Set(all.map(([k])=>k));local=new Map(all.filter(([,cc])=>cc==='au'||cc==='nz'));return local;});
 const isLocal=name=>!!local&&local.has(key(name));
 /* Any Australian or New Zealander among these names (the Overview's main layer). */
 const hasLocal=fighters=>(fighters||[]).some(isLocal);
 /* The marker beside a local fighter's name on a bout: 'AUS', 'NZ' or ''. */
 const localCode=name=>{const cc=local&&local.get(key(name));return cc==='au'?'AUS':cc==='nz'?'NZ':'';};
 const localTag=name=>{const c=localCode(name);return c?'<abbr class="befn-local" title="'+(c==='AUS'?'Australian':'New Zealander')+'">'+c+'</abbr>':'';};
 /* On the UFC roster list (the same file: Wikipedia's list of current UFC fighters, so a fighter who has
    since left can still be on it). */
 const isRoster=name=>!!roster&&roster.has(key(name));
 const mode=m=>MODES.includes(m)?m:DEFAULT;
 const inElsewhere=m=>m==='else'||ELSEWHERE.includes(m);
 /* promotionText: the event's promotion (and name, for results); fighters: names on the card or bout. */
 function match(m,promotionText,fighters){
  m=mode(m);
  if(m==='all')return true;
  const text=String(promotionText||'').toLowerCase(),isUfc=PROMOS.ufc.test(text);
  if(m==='ufc')return isUfc;
  if(m==='else')return !isUfc;
  return PROMOS[m].test(text);
 }
 /* ---- Stories (news). A story's promotion comes from its own headline and first summary line, never
    guessed: the promotion named in the text; with none named, a fighter on the UFC roster list makes it
    a UFC story; otherwise it is general MMA (''), which stays in the main feed. ONE needs capitals ("ONE
    Samurai"), so the word "one" in a headline is not ONE Championship. */
 const STORY={ufc:/\bUFC\b|Ultimate Fighting Championship|Dana White'?s Contender Series|\bDWCS\b/i,pfl:/\bPFL\b|Professional Fighters League|\bBellator\b/i,
  one:/\bONE\b|\bONE Championship\b|\bOne Championship\b/,ksw:/\bKSW\b/,rizin:/\bRIZIN\b/i,cw:/\bCage Warriors\b/i,bkfc:/\bBKFC\b|Bare Knuckle Fighting Championship/i,raf:/\bRAF\b|Real American Freestyle/};
 const STORY_LABELS={ufc:'UFC',pfl:'PFL',one:'ONE',ksw:'KSW',rizin:'RIZIN',cw:'Cage Warriors',bkfc:'BKFC',raf:'RAF'};
 /* Names in a text: runs of two or three capitalised words, looked up in the roster list. */
 function namesIn(text){
  const words=String(text||'').replace(/[’]/g,"'").split(/[^\p{L}'-]+/u).map(w=>w.replace(/'s$/,'').replace(/^['-]+|['-]+$/g,'')),out=[];
  for(let i=0;i<words.length;i++)for(const n of [3,2]){
   const run=words.slice(i,i+n);
   if(run.length<n||!run.every(w=>/^\p{Lu}/u.test(w)))continue;
   const name=run.join(' ');
   if(isRoster(name)&&!out.includes(name)){out.push(name);i+=n-1;break;}
  }
  return out;
 }
 function story(a){
  const title=String(a&&a.title||''),first=a&&Array.isArray(a.summaryPoints)?String(a.summaryPoints[0]||''):'';
  const names=namesIn(title+' · '+first),local=names.some(isLocal);
  const named=t=>STORY.ufc.test(t)?'ufc':Object.keys(STORY).find(k=>STORY[k].test(t))||'';
  /* The headline first, then the publisher (ONE's, Cage Warriors' or the UFC's own site), then the first summary line. */
  let promo=named(title)||named(String(a&&a.source||''))||named(first);
  if(!promo&&names.length)promo='ufc';
  return {promo,label:STORY_LABELS[promo]||'',names,local};
 }
 /* main: UFC, any Australian or New Zealander, or general MMA; big: another promotion's story that names a
    fighter on the UFC roster list; else: the rest of the other promotions. */
 function layer(a){
  const s=story(a);
  return s.promo==='ufc'||s.promo===''||s.local?'main':s.names.length?'big':'else';
 }
 return {PROMOS,ELSEWHERE,MODES,DEFAULT,LABELS,STORY_LABELS,match,ready,isLocal,hasLocal,localCode,localTag,isRoster,isReady:()=>!!local,mode,inElsewhere,key,namesIn,story,layer};
})();
