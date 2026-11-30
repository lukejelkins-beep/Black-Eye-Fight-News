/* Fighter credentials, one design for every discipline (owner handover, 30 Nov 2026).
 * Data: data/ufc-credentials-display/<profile slug>.json, reader copies built from the 783-fighter research programme
 * by scripts/build-ufc-credentials-display.mjs. Display only: nothing here feeds a rating, score or leaderboard.
 *
 * Draws:
 *  - chips under the record in the profile header (the strongest settled credential per discipline), merged with the
 *    older source-linked credentials for any discipline the programme has nothing on;
 *  - a "Credentials" section on the Stats tab, beside Amateur career: every verified or claimed discipline with each
 *    claim and its source. Unknown disciplines draw nothing.
 * The same chip markup is used by fighter-insights.js for the older credentials, so there is one look everywhere. */
(function(root){
 'use strict';
 const DIR='data/ufc-credentials-display/';
 const INDEX_URL='data/ufc-credentials-display/index.json?v=20261130-cr1';
 const VER='20261130-cr1';
 const HERO_MAX=3,CLAIM_FOLD=3;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const safeURL=u=>/^https:\/\//i.test(u||'')?u:'';
 const slugify=s=>String(s||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase()
  .replace(/['’.]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 // UFC and other MMA profiles only: a boxer can share a name with a UFC fighter.
 const slugOf=f=>!f||f.basic||f.sport==='Boxing'?'':(f.statsSlug||slugify(f.name));

 // ---------- one chip ----------
 // claimed: weaker evidence, drawn as an outline. title: the full wording, for a pointer hover.
 function chipHTML(label,{claimed=false,kind='',title=''}={}){
  return '<span class="befn-cred'+(claimed?' is-claimed':'')+'"'+(kind?' data-kind="'+esc(kind)+'"':'')+
   (title?' title="'+esc(title)+'"':'')+'>'+esc(label)+(claimed?'<small>claimed</small>':'')+'</span>';
 }
 const listHTML=(chips,attrs='')=>chips.length?'<div class="befn-cred-list"'+attrs+'>'+chips.join('')+'</div>':'';

 // ---------- older source-linked credentials (fighter-insights.js credentialsFor) ----------
 const cap=s=>String(s||'').charAt(0).toUpperCase()+String(s||'').slice(1);
 const LEGACY_DISCIPLINE={bjj:'bjj',ncaa:'wrestling','olympic-judo':'judo',adcc:'grappling',sambo:'sambo',
  'golden-gloves':'boxing',olympics:'boxing',champion:'boxing'};
 function legacyLabel(c){
  const medal=c.medal?' · '+cap(c.medal)+' medal':'';
  switch(c.kind){
   case 'bjj':return 'BJJ '+c.belt+' belt';
   case 'ncaa':return 'Wrestling · NCAA D-'+c.division+medal;
   case 'olympic-judo':return 'Judo · Olympian'+medal+(c.medal&&c.medalCount>1?' ×'+c.medalCount:'');
   case 'adcc':return 'ADCC'+medal;
   case 'sambo':return 'Sambo'+medal;
   case 'golden-gloves':return 'Golden Gloves'+(c.level&&c.level!=='unspecified'?' · '+cap(c.level):'');
   case 'olympics':return 'Olympic boxing'+medal;
   case 'champion':return 'Former world champion';
   default:return 'Credential';
  }
 }
 const legacyChip=c=>chipHTML(legacyLabel(c),{kind:c.kind,title:c.detail||''});
 const legacyListHTML=list=>listHTML((list||[]).map(legacyChip));

 // ---------- programme records ----------
 // A discipline is "settled" for the header when nothing about it is disputed or still being checked.
 const unsettled=(rec,d)=>rec.identityUnclear||rec.conflict||rec.underReview||d.conflict||d.underReview;
 function heroChips(rec,legacy){
  const chips=[],covered=new Set();
  if(rec&&!rec.identityUnclear){
   for(const d of rec.disciplines){
    covered.add(d.key);
    // Disputed disciplines stay in the Credentials section, where both sides are shown.
    if(d.conflict||d.underReview)continue;
    chips.push(chipHTML(d.headline,{kind:d.key,claimed:d.status!=='verified'||unsettled(rec,d)}));
   }
  }
  for(const c of legacy||[]){
   if(covered.has(LEGACY_DISCIPLINE[c.kind]))continue;
   chips.push(legacyChip(c));
  }
  return chips.slice(0,HERO_MAX);
 }
 function heroHTML(rec,legacy,slug){
  return listHTML(heroChips(rec,legacy),' data-cred-hero="'+esc(slug||'')+'"'+(rec?' data-cred-full':''));
 }

 function tagsHTML(d){
  const t=[d.status==='verified'?'<span class="befn-cred-tag is-verified">Verified</span>':'<span class="befn-cred-tag">Claimed</span>'];
  if(d.conflict)t.push('<span class="befn-cred-tag is-dispute">Sources disagree</span>');
  if(d.underReview)t.push('<span class="befn-cred-tag is-quiet">Being checked</span>');
  if(d.singleSource)t.push('<span class="befn-cred-tag is-quiet">Single source</span>');
  return '<span class="befn-cred-tags">'+t.join('')+'</span>';
 }
 function claimHTML(c){
  const url=safeURL(c.url);
  const meta=[url?'<a href="'+esc(url)+'" target="_blank" rel="noopener">'+esc(c.source||'Source')+'</a>':esc(c.source||''),
   c.year?String(c.year):'',c.claimed?'<em>claimed by this source</em>':''].filter(Boolean).join('<span aria-hidden="true"> · </span>');
  return '<li><p>'+esc(c.text)+'</p><small>'+meta+'</small></li>';
 }
 function rowHTML(d){
  const shown=d.claims.slice(0,CLAIM_FOLD),rest=d.claims.slice(CLAIM_FOLD);
  const also=d.levels.filter(l=>l!==d.rank);
  // The discipline above its level ("Brazilian jiu-jitsu" / "Black belt"); with no named level, the discipline alone.
  const title=d.rank?'<small>'+esc(d.label)+'</small><b>'+esc(d.rank)+'</b>':'<b>'+esc(d.label)+'</b>';
  return '<li class="befn-cred-row" data-cred-discipline="'+esc(d.key)+'" data-cred-status="'+esc(d.status)+'"'+(d.conflict?' data-cred-conflict':'')+'>'+
   '<div class="befn-cred-head"><div>'+title+'</div>'+tagsHTML(d)+'</div>'+
   (also.length?'<p class="befn-cred-also">'+also.map(esc).join(' · ')+'</p>':'')+
   '<ol class="befn-cred-claims">'+shown.map(claimHTML).join('')+'</ol>'+
   (rest.length?'<details class="befn-cred-more"><summary>'+rest.length+' more '+(rest.length===1?'source':'sources')+'</summary>'+
    '<ol class="befn-cred-claims">'+rest.map(claimHTML).join('')+'</ol></details>':'')+'</li>';
 }
 function noticeHTML(rec){
  const n=[];
  if(rec.identityUnclear)n.push('The sources below may not all be about this fighter: the identity is not fully confirmed.');
  if(rec.conflict)n.push('Sources disagree on part of this record.');
  if(rec.underReview)n.push('Part of this record is still being checked.');
  return n.map(t=>'<p class="befn-cred-notice">'+esc(t)+'</p>').join('');
 }
 function sectionHTML(rec){
  if(!rec?.disciplines?.length)return '';
  return '<section class="befn-cred-card" data-befn-credentials data-cred-slug="'+esc(rec.slug)+'">'+
   '<h3>Credentials</h3>'+noticeHTML(rec)+
   '<ol class="befn-cred-rows">'+rec.disciplines.map(rowHTML).join('')+'</ol>'+
   '<p class="befn-cred-key"><b>Verified</b> a governing body’s records, or two independent outlets. '+
   '<b>Claimed</b> one outlet, or a source that is not independent.</p></section>';
 }

 // ---------- loading ----------
 let index=null,indexLoading=null;
 const records=new Map();
 const get=u=>typeof fetch==='function'?fetch(u).then(r=>r.ok?r.json():null).catch(()=>null):Promise.resolve(null);
 function loadIndex(){
  if(index)return Promise.resolve(index);
  return indexLoading||(indexLoading=get(INDEX_URL).then(d=>{index=new Set(d?.schema===1?d.slugs:[]);return index}));
 }
 function load(slug){
  if(!slug)return Promise.resolve(null);
  if(records.has(slug))return Promise.resolve(records.get(slug));
  return loadIndex().then(ix=>!ix.has(slug)?null:get(DIR+encodeURIComponent(slug)+'.json?v='+VER)).then(r=>{
   const rec=r?.schema===1&&r.slug===slug?r:null;records.set(slug,rec);return rec;
  });
 }
 const cached=slug=>records.get(slug)||null;

 // ---------- profile ----------
 let watched=null;
 const legacyFor=f=>root.BEFNFighterInsights?.credentialsFor?.(f)||[];
 function place(dialog,f,rec){
  let changed=false;
  const slug=slugOf(f);
  const top=dialog.querySelector('[data-befn-top-credentials]');
  if(top&&rec&&!top.querySelector('[data-cred-full]')){
   top.innerHTML=heroHTML(rec,legacyFor(f),slug);changed=true;
  }
  if(rec&&!dialog.querySelector('[data-befn-credentials]')){
   const html=sectionHTML(rec);
   const slot=dialog.querySelector('[data-befn-amateur-slot]'),body=dialog.querySelector('.befn-pro-body');
   if(slot){slot.insertAdjacentHTML('afterbegin',html);changed=true;}
   else if(body){body.insertAdjacentHTML('beforeend',html);changed=true;}
  }
  if(changed)root.BEFNProfileA?.absorb?.(dialog);
  return changed;
 }
 function apply(dialog,f,rec){
  watched?.disconnect();watched=null;
  if(!dialog)return false;
  dialog.querySelectorAll('[data-befn-credentials]').forEach(n=>n.remove());
  if(!rec)return false;
  place(dialog,f,rec);
  const content=dialog.querySelector('#fighter-dialog-content')||dialog;
  const name=f?.name;
  // fighter-insights.js and the profile layout redraw parts of the open profile when their data arrives.
  const observer=new MutationObserver(()=>{
   if(!dialog.open||dialog.querySelector('[data-profile-name], .befn-pro-id h2')?.textContent!==name){observer.disconnect();watched=null;return}
   place(dialog,f,rec);
  });
  observer.observe(content,{childList:true,subtree:true});
  watched=observer;
  return true;
 }
 // Called right after a profile renders; applies once the fighter's file arrives, if the same fighter is still open.
 function decorate(dialog,f){
  const slug=slugOf(f);
  if(!slug){apply(dialog,f,null);return Promise.resolve(false);}
  if(records.has(slug))return Promise.resolve(apply(dialog,f,records.get(slug)));
  const name=f?.name;
  return load(slug).then(rec=>{
   if(dialog?.open&&dialog.querySelector('[data-profile-name], .befn-pro-id h2')?.textContent===name)return apply(dialog,f,rec);
   return false;
  });
 }
 // Header chips with whatever is known now (the programme file, if it has arrived, else the older credentials).
 const topHTML=f=>{const slug=slugOf(f),rec=cached(slug);return rec?heroHTML(rec,legacyFor(f),slug):legacyListHTML(legacyFor(f));};

 const api={chipHTML,legacyLabel,legacyChip,legacyListHTML,heroChips,heroHTML,sectionHTML,slugOf,load,loadIndex,cached,decorate,topHTML,
  _records:records};
 root.BEFNCredentials=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
