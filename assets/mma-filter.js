/* MMA promotion filter for the Fights page (Upcoming and Results).
   Owner, 1 Dec 2026 (MMA site review, decision 1, filter B): MMA opens on the UFC; a three-way switch
   UFC · Australians · Elsewhere; Elsewhere holds All and the single promotions (PFL, ONE, KSW, RIZIN,
   Cage Warriors). "Australians" is any card, any promotion, with a fighter data/ufc-fighter-countries.json
   lists as Australian or New Zealander (au, nz). That list covers fighters on the UFC roster, so a former
   UFC fighter on a PFL card counts; an Australian who never fought in the UFC is not listed yet.
   Replaces the 24 Nov 2026 "All first" chip row. */
window.BEFNMMAFilter=(()=>{
 'use strict';
 const PROMOS={ufc:/\bufc\b|ultimate fighting championship/,one:/\bone\b|one championship/,pfl:/\bpfl\b|professional fighters league/,
  ksw:/\bksw\b/,rizin:/\brizin\b/,cw:/cage warriors|\bcw\b/};
 const ELSEWHERE=['pfl','one','ksw','rizin','cw'];
 const MODES=['ufc','au','else','all',...ELSEWHERE];
 const DEFAULT='ufc';
 const LABELS={ufc:'UFC',au:'Australian and New Zealand',else:'non-UFC',all:'MMA',one:'ONE Championship',pfl:'PFL',ksw:'KSW',rizin:'RIZIN',cw:'Cage Warriors'};
 const key=name=>String(name||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z]/g,'');
 let local=null;
 const ready=(typeof fetch==='function'?fetch('data/ufc-fighter-countries.json').then(r=>r.ok?r.json():null).catch(()=>null):Promise.resolve(null))
  .then(d=>{local=new Set(Object.entries(d&&d.fighters||{}).filter(([,cc])=>cc==='au'||cc==='nz').map(([k])=>k));return local;});
 const isLocal=name=>!!local&&local.has(key(name));
 const mode=m=>MODES.includes(m)?m:DEFAULT;
 const inElsewhere=m=>m==='else'||ELSEWHERE.includes(m);
 /* promotionText: the event's promotion (and name, for results); fighters: names on the card or bout. */
 function match(m,promotionText,fighters){
  m=mode(m);
  if(m==='all')return true;
  const text=String(promotionText||'').toLowerCase(),isUfc=PROMOS.ufc.test(text);
  if(m==='ufc')return isUfc;
  if(m==='au')return (fighters||[]).some(isLocal);
  if(m==='else')return !isUfc;
  return PROMOS[m].test(text);
 }
 return {PROMOS,ELSEWHERE,MODES,DEFAULT,LABELS,match,ready,isLocal,isReady:()=>!!local,mode,inElsewhere,key};
})();
