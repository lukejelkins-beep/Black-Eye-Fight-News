/* UFC Fight and Performance of the Night for one result (owner decisions 2026-12-01, quick wins 1 and 4).
   Reads data/ufc-bonuses.json (scripts/build-ufc-bonuses.py: the UFC Stats bonus flags placed on BEFN's fighter files),
   the same file the profiles' Bonuses section uses. A bout gets a bonus only when one of its fighters holds a saved bonus
   bout on the same date (+/- 1 day: UFCStats uses US dates) against the other corner. No file or no match: no bonus. */
(function(root){
 'use strict';
 const LABEL={fotn:'Fight of the Night',potn:'Performance of the Night',kotn:'Knockout of the Night',sotn:'Submission of the Night'};
 const ORDER=['fotn','potn','kotn','sotn'];
 const DAY=86400000;
 const fold=s=>String(s||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').replace(/[łŁ]/g,'l').replace(/[øØ]/g,'o').toLowerCase().replace(/[^a-z0-9]/g,'');
 const slug=s=>String(s||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').replace(/[łŁ]/g,'l').replace(/[øØ]/g,'o').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 const surname=s=>fold(String(s||'').trim().split(/\s+/).slice(-1)[0]);
 const dayOf=d=>Date.parse(String(d||'').slice(0,10)+'T00:00:00Z');
 const isUFC=r=>r&&r.sport==='MMA'&&/\bufc\b/i.test(String(r.event||''));
 const sameOpponent=(b,name)=>Boolean(name)&&(b.opponentSlug===slug(name)||fold(b.opponent)===fold(name)||(surname(b.opponent)&&surname(b.opponent)===surname(name)));
 /* Pure: the bonuses `doc` holds for result `r`, as [{kind,label,fighter}] in a fixed order. `fighter` is the credited
    winner for a performance bonus and '' for Fight of the Night (both corners). */
 function forBout(doc,r){
  const fighters=doc&&doc.fighters;
  if(!fighters||typeof fighters!=='object'||!isUFC(r)||!Array.isArray(r.fighters)||r.fighters.length!==2)return [];
  const when=dayOf(r.date);if(!Number.isFinite(when))return [];
  const found=new Map();
  r.fighters.forEach((f,i)=>{
   const entry=fighters[slug(f&&f.name)],other=r.fighters[1-i]&&r.fighters[1-i].name;
   for(const b of (entry&&Array.isArray(entry.bouts)?entry.bouts:[])){
    if(Math.abs(dayOf(b.date)-when)>DAY||!sameOpponent(b,other))continue;
    for(const k of b.kinds||[]){if(!LABEL[k])continue;if(k==='fotn'){if(!found.has(k))found.set(k,'');}else if(!found.has(k))found.set(k,f.name)}
   }
  });
  return ORDER.filter(k=>found.has(k)).map(k=>({kind:k,label:LABEL[k],fighter:found.get(k)}));
 }
 let doc=null,tried=false,pending=null;const listeners=new Set();
 function load(){
  if(doc||tried)return Promise.resolve(doc);
  if(pending)return pending;
  pending=fetch('data/ufc-bonuses.json').then(r=>r.ok?r.json():null).then(d=>{
   tried=true;
   if(d&&d.fighters&&typeof d.fighters==='object'){doc=d;listeners.forEach(fn=>{try{fn()}catch{}})}
   return doc;
  }).catch(()=>{tried=true;return null}).finally(()=>{pending=null});
  return pending;
 }
 const api={LABEL,forBout,load,get:r=>forBout(doc,r),ready:()=>Boolean(doc),onLoad:fn=>listeners.add(fn),asOf:()=>doc&&doc.asOf||''};
 if(typeof module==='object'&&module.exports)module.exports=api;
 if(root)root.BEFNBonusLookup=api;
})(typeof window==='object'?window:null);
