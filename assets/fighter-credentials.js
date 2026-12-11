/* Fighter credentials, one design for every discipline (owner handover, 30 Nov 2026; owner follow-up the same day:
 * "move it to overview - remove repetition and make it clear").
 * Data, all display only (nothing here feeds a rating, score or leaderboard):
 *  - data/ufc-credentials-display/<profile slug>.json: the 783-fighter research programme (verified or claimed claims,
 *    each with its source), built by scripts/build-ufc-credentials-display.mjs;
 *  - data/ufc-amateur-credentials.json (assets/amateur-credentials.js): official results checked against the
 *    governing body's own records;
 *  - the older source-linked credentials in fighter-insights.js.
 * Draws one header chip per discipline (official result first, then the programme, then the older credential) and one
 * "Credentials" section on the Overview: a card per discipline with its official results and what outlets report.
 * Unknown disciplines draw nothing. The same chip markup is used by fighter-insights.js for fight snapshots. */
(function(root){
 'use strict';
 const DIR='data/ufc-credentials-display/';
 const INDEX_URL='data/ufc-credentials-display/index.json?v=20261130-cr3';
 const VER='20261130-cr3';
 // Everything under Details is already one tap away, so it is not folded again (owner, 5 Dec 2026).
 const HERO_MAX=3,CLAIM_FOLD=99,RESULT_FOLD=99;
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const safeURL=u=>/^https:\/\//i.test(u||'')?u:'';
 const slugify=s=>String(s||'').normalize('NFKD').replace(/[̀-ͯ]/g,'').toLowerCase()
  .replace(/['’.]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
 // UFC and other MMA profiles only: a boxer can share a name with a UFC fighter.
 const slugOf=f=>!f||f.basic||f.sport==='Boxing'?'':(f.statsSlug||slugify(f.name));

 // ---------- icons (owner, 11 Dec 2026: "a fitting, cool, visual, effective icon" for every credential) ----------
 // assets/credential-icons.js; when it has not loaded (an older cached page, a test) the old marks are drawn.
 const CI=()=>root.BEFNCredIcons||null;
 // coin: the medallion (owner's pick, 11 Dec 2026) for Honours and Credentials lines; chips and medal badges stay bare.
 const iconFor=(kind,label,cls,coin=false)=>CI()?CI().iconHTML(kind,{label,cls,coin}):'';

 // ---------- one chip ----------
 // claimed: weaker evidence, drawn as an outline. title: the full wording, for a pointer hover.
 // shine: the one chip that carries the light sweep (owner, 30 Nov 2026): an official gold in the header.
 // Every chip leads with its sport's icon (11 Dec 2026).
 function chipHTML(label,{claimed=false,kind='',title='',shine=false}={}){
  return '<span class="befn-cred'+(claimed?' is-claimed':'')+(shine?' is-shine':'')+'"'+(kind?' data-kind="'+esc(kind)+'"':'')+
   (title?' title="'+esc(title)+'"':'')+'>'+(kind?iconFor(kind,label):'')+esc(label)+(claimed?'<small>claimed</small>':'')+'</span>';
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

 // ---------- one model: programme + official results ----------
 // Owner's open rulings, settled 30 Nov 2026: Muay Thai and Sanda (wushu sanshou) count as kickboxing; amateur MMA and
 // other sports (taekwondo, karate, pankration, athletics) show only as official results, in their own cards.
 const SPORT_KEY={'Brazilian jiu-jitsu':'bjj','Submission grappling':'grappling','Grappling':'grappling','Wrestling':'wrestling',
  'Wrestling (Greco-Roman)':'wrestling','Judo':'judo','Combat sambo':'sambo','Sambo':'sambo','Muay Thai':'kickboxing',
  'Kickboxing':'kickboxing','Wushu':'kickboxing','Boxing':'boxing','Amateur MMA':'mma'};
 // A sport with no discipline (amateur MMA aside) gets its own card: "other:pankration", "other:taekwondo".
 const KEY_LC=Object.fromEntries([...Object.entries(SPORT_KEY).map(([k,v])=>[k.toLowerCase(),v]),['mma','mma'],['amateur mma','mma']]);
 const sportName=x=>String(x||'').trim();
 const keyOf=sport=>KEY_LC[sportName(sport).toLowerCase()]||'other:'+sportName(sport).toLowerCase();
 const LABEL={wrestling:'Wrestling',bjj:'Brazilian jiu-jitsu',grappling:'Submission grappling',judo:'Judo',sambo:'Sambo',
  kickboxing:'Kickboxing',boxing:'Boxing',mma:'Amateur MMA',other:'Other sports'};
 const ORDER=['wrestling','bjj','grappling','judo','sambo','kickboxing','boxing','mma'];
 const SHORT_SPORT={'Brazilian jiu-jitsu':'BJJ','Submission grappling':'Grappling','Wrestling (Greco-Roman)':'Wrestling','Wushu':'Sanda'};
 // "BJJ world champion" -> "World champion"; ADCC keeps its name ("ADCC world champion").
 const badgeRank=b=>cap(String(b.label||'').replace(/^BJJ\s+/,''));
 const badgeChip=b=>/^ADCC\b/.test(b.label)?b.label:(SHORT_SPORT[b.sport]||b.sport||'')+(b.sport?' · ':'')+badgeRank(b);
 const unsettled=(rec,d)=>!!(rec&&(rec.identityUnclear||rec.conflict||rec.underReview))||!!(d&&(d.conflict||d.underReview));

 function model(rec,amateur){
  const cards=new Map();
  const card=key=>{if(!cards.has(key))cards.set(key,{key,label:LABEL[key],rank:null,status:'claimed',results:[],claims:[],levels:[],
   conflict:false,underReview:false,singleSource:false,programme:null,badge:null});return cards.get(key)};
  for(const d of rec?.disciplines||[]){
   const c=card(d.key);
   Object.assign(c,{label:d.label,rank:d.rank||null,status:d.status,claims:d.claims,levels:d.levels||[],
    conflict:!!d.conflict,underReview:!!d.underReview,singleSource:!!d.singleSource,programme:d});
  }
  for(const r of amateur?.rows||[]){const c=card(keyOf(r.sport));c.results.push(r);c.status='verified';c.singleSource=false;}
  for(const b of amateur?.badges||[]){const c=cards.get(keyOf(b.sport));if(c&&!c.badge){c.badge=b;c.rank=badgeRank(b);}}
  // Titles with no discipline slot (owner Ruling 1, 30 Nov 2026): reported, each with its source, in the card of their
  // sport. They never make a card Verified on their own.
  for(const t of rec?.otherTitles||[]){
   const c=card(keyOf(t.body));c.claims=c.claims.concat([{text:t.title,url:t.url,source:t.source,year:t.year}]);
   if(!c.titleSport)c.titleSport=sportName(t.body);
  }
  for(const c of cards.values()){
   // A card names the sports it holds: "Taekwondo", "Muay Thai and Kickboxing", "Sanda", "Pankration".
   const sports=[...new Set(c.results.map(r=>r.sport==='Wushu'?'Sanda':r.sport))];
   if(c.key.startsWith('other:'))c.label=cap(sports[0]||c.titleSport||LABEL.other);
   if(c.key==='kickboxing'&&sports.length)c.label=sports.join(' and ');
   if(!c.programme&&!c.results.length)c.singleSource=new Set(c.claims.map(x=>{try{return new URL(x.url).hostname}catch(_){return x.url}})).size===1;
  }
  return {rec,amateur,cards};
 }

 // One item per discipline, three at most: official results first, then settled programme disciplines, then the older
 // credentials for anything else. A disputed or unconfirmed programme discipline is never shown in the header.
 // Each item: {kind, label (chip wording), title and sport (Honours row), medal, claimed, verified, shine, hint}.
 const MEDAL=['gold','silver','bronze'];
 function heroItems(rec,legacy,amateur){
  const m=model(rec,amateur),items=[],used=new Set();
  let shone=false;
  // Best medal first (gold, silver, bronze, then team places), so each sport shows its best official result and the
  // list reads strongest first; equal medals keep the data's order.
  const rank=b=>{const i=MEDAL.indexOf(b.medal);return i<0?MEDAL.length:i};
  const badges=(amateur?.badges||[]).map((b,i)=>[b,i]).sort((x,y)=>rank(x[0])-rank(y[0])||x[1]-y[1]).map(x=>x[0]);
  for(const b of badges){
   const k=keyOf(b.sport);if(used.has(k))continue;used.add(k);
   // The strongest official result, a gold (Olympic, world or ADCC champion), gets the sweep; one item at most.
   const shine=!shone&&b.medal==='gold';if(shine)shone=true;
   items.push({kind:k,label:badgeChip(b),title:/^ADCC\b/.test(b.label)?b.label:badgeRank(b),sport:sportName(b.sport),
    medal:MEDAL.includes(b.medal)?b.medal:'',claimed:false,verified:true,shine});
  }
  if(rec&&!rec.identityUnclear){
   for(const d of rec.disciplines){
    if(used.has(d.key))continue;used.add(d.key);
    if(d.conflict||d.underReview)continue;
    const claimed=d.status!=='verified'||unsettled(rec,d);
    items.push({kind:d.key,label:d.headline,title:d.rank||d.label||d.headline,sport:d.rank?d.label||'':'',medal:'',claimed,verified:!claimed});
   }
  }
  for(const c of legacy||[]){
   const k=LEGACY_DISCIPLINE[c.kind];if(used.has(k)||m.cards.has(k))continue;used.add(k);
   const label=legacyLabel(c),parts=label.split(' · ');
   items.push({kind:c.kind,label,title:parts.length>1?parts.slice(1).join(' · '):label,sport:parts.length>1?parts[0]:'',
    medal:MEDAL.includes(String(c.medal||'').toLowerCase())?String(c.medal).toLowerCase():'',claimed:false,verified:false,hint:c.detail||''});
  }
  return items.slice(0,HERO_MAX);
 }
 function heroChips(rec,legacy,amateur){
  return heroItems(rec,legacy,amateur).map(i=>i.hint!==undefined?chipHTML(i.label,{kind:i.kind,title:i.hint}):
   chipHTML(i.label,{kind:i.kind,claimed:i.claimed,shine:!!i.shine}));
 }

 // ---------- Honours rows (owner, 30 Nov 2026: option C "Honours board", with the belt and medal pictures) ----------
 // A medal picture for an official gold, silver or bronze; a steel tick for any other verified line; reported lines go
 // under their own label with a grey dash. Pictures: assets/img/honours/ (owner-supplied, see IMAGE-GUIDE.md).
 const IMG='assets/img/honours/';
 const absUrl=p=>typeof document!=='undefined'&&document.baseURI?new URL(p,document.baseURI).href:'/'+p;
 const MEDAL_WORD={gold:'Gold medal',silver:'Silver medal',bronze:'Bronze medal'};
 // badge: the sport's icon, drawn small on the medal (11 Dec 2026), so a medal still says which sport it was won in.
 function medalHTML(medal,{shine=false,size=56,badge=''}={}){
  // The mask url() is resolved where the custom property is used (inside assets/*.css), so it must be absolute or
  // the browser asks for assets/assets/img/... (404, no shine).
  return '<span class="befn-hon-pic is-medal is-'+esc(medal)+(shine?' is-shine':'')+'" style="--hon-mask:url('+esc(absUrl(IMG+'medal-'+medal+'.webp'))+')">'+
   '<img src="'+IMG+'medal-'+esc(medal)+'.webp" alt="'+esc(MEDAL_WORD[medal])+'" width="'+size+'" height="'+size+'" loading="lazy" decoding="async">'+badge+'</span>';
 }
 // Icons (11 Dec 2026): a medal keeps its picture with the sport as a badge; any other line shows the sport's medallion,
 // a steel coin (verified) or a dashed rim (reported). Without the icon file: the old tick and dash.
 function honourRowHTML(i){
  const icon=iconFor(i.kind,i.label||i.title,'',true);
  const mark=i.claimed?(icon?'<span class="befn-hon-mark is-out is-icon">'+icon+'</span>':'<span class="befn-hon-mark is-out" aria-hidden="true">–</span>'):
   i.medal?medalHTML(i.medal,{shine:!!i.shine,badge:iconFor(i.kind,i.label||i.title,'befn-ci-badge')}):
   icon?'<span class="befn-hon-mark is-tick is-icon">'+icon+'</span>':'<span class="befn-hon-mark is-tick" aria-hidden="true"></span>';
  const sub=[i.sport?esc(i.sport):'',i.verified?'<i>verified</i>':''].filter(Boolean).join(' · ');
  return '<div class="befn-hon-row'+(i.claimed?' is-reported':'')+'" data-kind="'+esc(i.kind)+'"'+(i.hint?' title="'+esc(i.hint)+'"':'')+'>'+mark+
   '<div class="befn-hon-text"><b>'+esc(i.title)+'</b>'+(sub?'<small>'+sub+'</small>':'')+'</div></div>';
 }
 function honoursHTML(items,attrs=''){
  if(!items.length)return '';
  const sure=items.filter(i=>!i.claimed),reported=items.filter(i=>i.claimed);
  return '<div class="befn-hon-list"'+attrs+'>'+sure.map(honourRowHTML).join('')+
   (reported.length?'<p class="befn-hon-sub">Reported, not verified</p>'+reported.map(honourRowHTML).join(''):'')+'</div>';
 }
 // full: drawn once every source has arrived; only then does a later redraw leave the rows alone.
 // Owner, 5 Dec 2026 ("reduce the words"): the hero lists two honours at most and only settled ones; claimed lines
 // are in the Credentials section, one tap away ("All credentials").
 const HERO_HONOURS=2;
 function heroHTML(rec,legacy,slug,amateur,full=true){
  // A claimed line stays when the roster holds its own source-linked credential for that sport (Joshua Van's BJJ),
  // so a credential the profile has always shown does not vanish; it is still marked claimed.
  const backed=new Set((legacy||[]).map(c=>LEGACY_DISCIPLINE[c.kind]).filter(Boolean));
  return honoursHTML(heroItems(rec,legacy,amateur).filter(i=>!i.claimed||backed.has(i.kind)).slice(0,HERO_HONOURS),' data-cred-hero="'+esc(slug||'')+'"'+(full?' data-cred-full':''));
 }

 // Owner, 5 Dec 2026: one tag, Verified or Claimed; the source links beside it show how many sources there are, so no
 // "Single source" tag. A dispute or a check in progress still says so.
 function tagsHTML(c){
  const t=[c.status==='verified'?'<span class="befn-cred-tag is-verified">Verified</span>':'<span class="befn-cred-tag">Claimed</span>'];
  if(c.conflict)t.push('<span class="befn-cred-tag is-dispute">Sources disagree</span>');
  if(c.underReview)t.push('<span class="befn-cred-tag is-quiet">Being checked</span>');
  return '<span class="befn-cred-tags">'+t.join('')+'</span>';
 }
 function claimHTML(c){
  const url=safeURL(c.url);
  const meta=[url?'<a href="'+esc(url)+'" target="_blank" rel="noopener">'+esc(c.source||'Source')+'</a>':esc(c.source||''),
   c.year?String(c.year):''].filter(Boolean).join('<span aria-hidden="true"> · </span>');
  return '<li><p>'+esc(c.text)+'</p><small>'+meta+'</small></li>';
 }
 // Quick links to where a line comes from (owner, 5 Dec 2026: "people can find where they were claimed or verified"):
 // the governing body's record first, then each outlet once. Three at most; the rest are under Details.
 const SRC_LINKS=3;
 function sourcesHTML(c){
  const seen=new Set(),links=[];
  const add=(name,url)=>{url=safeURL(url);const k=String(name||'').toLowerCase();if(!url||!k||seen.has(k))return;seen.add(k);links.push([name,url]);};
  const official=c.results.find(r=>safeURL(r.source?.url));
  if(official)add('Official result',official.source.url);
  for(const x of c.claims)add(x.source||'Source',x.url);
  if(!links.length)return '';
  const shown=links.slice(0,SRC_LINKS),more=links.length-shown.length;
  return '<span class="befn-cred-srcs">'+shown.map(([n,u])=>'<a href="'+esc(u)+'" target="_blank" rel="noopener">'+esc(n)+'</a>').join('<span aria-hidden="true"> · </span>')+
   (more>0?'<span aria-hidden="true"> · </span><span>+'+more+'</span>':'')+'</span>';
 }
 const fold=(items,n,html,word,list)=>{
  const shown=items.slice(0,n),rest=items.slice(n);
  return list(shown.map(html).join(''))+(rest.length?'<details class="befn-cred-more"><summary>'+rest.length+' more '+word(rest.length)+'</summary>'+
   list(rest.map(html).join(''))+'</details>':'');
 };
 function cardHTML(c){
  const am=root.BEFNAmateur;
  const mixed=new Set(c.results.map(r=>r.sport)).size>1;
  const also=c.results.length?[]:c.levels.filter(l=>l!==c.rank);
  // The discipline above its level ("Brazilian jiu-jitsu" / "Black belt"); with no named level, the discipline alone.
  const title=c.rank?'<small>'+esc(c.label)+'</small><b>'+esc(c.rank)+'</b>':'<b>'+esc(c.label)+'</b>';
  const results=c.results.length&&am?.rowHTML?(c.claims.length?'<h4 class="befn-cred-sub">Official results</h4>':'')+
   fold(c.results,RESULT_FOLD,r=>am.rowHTML(r,{sport:mixed}),n=>n===1?'result':'results',x=>'<ol class="befn-am-list">'+x+'</ol>'):'';
  const claims=c.claims.length?(c.results.length?'<h4 class="befn-cred-sub">Reported by</h4>':'')+
   fold(c.claims,CLAIM_FOLD,claimHTML,n=>n===1?'source':'sources',x=>'<ol class="befn-cred-claims">'+x+'</ol>'):'';
  // Owner, 5 Dec 2026 ("reduce the words"): one line per discipline (what, Verified or Claimed, where from); the official
  // results and what each outlet says are under Details.
  const detail=results+claims;
  const best=c.results.filter(r=>MEDAL.includes(r.medal)).sort((a,b)=>MEDAL.indexOf(a.medal)-MEDAL.indexOf(b.medal))[0];
  // Every line leads with a mark (11 Dec 2026): the best official medal with the sport as a badge, else the sport's icon.
  const badge=iconFor(c.key,c.label,'befn-ci-badge'),icon=iconFor(c.key,(c.rank?c.rank+' ':'')+c.label,'',true);
  const mark=best&&am?.placeHTML?am.placeHTML(best.medal,best.place).replace(/<\/span>$/,badge+'</span>'):
   icon?'<span class="befn-cred-icon">'+icon+'</span>':'';
  // The whole line opens the details (a source link inside it still opens that source).
  const line='<span class="befn-cred-head">'+mark+'<span class="befn-cred-what">'+title+'</span>'+tagsHTML(c)+
   (detail?'<span class="befn-cred-chev" aria-hidden="true"></span>':'')+'</span>'+
   (also.length?'<span class="befn-cred-also">'+also.map(esc).join(' · ')+'</span>':'')+sourcesHTML(c);
  return '<li class="befn-cred-row is-compact" data-cred-discipline="'+esc(c.key)+'" data-cred-status="'+esc(c.status)+'"'+(c.conflict?' data-cred-conflict':'')+'>'+
   (detail?'<details class="befn-cred-detail"><summary>'+line+'</summary><div class="befn-cred-body">'+detail+'</div></details>':line)+'</li>';
 }
 function noticeHTML(rec){
  const n=[];
  if(rec?.identityUnclear)n.push('The sources below may not all be about this fighter: the identity is not fully confirmed.');
  if(rec?.conflict)n.push('Sources disagree on part of this record.');
  if(rec?.underReview)n.push('Part of this record is still being checked.');
  return n.map(t=>'<p class="befn-cred-notice">'+esc(t)+'</p>').join('');
 }
 // Cards in header-chip order, then the rest: verified before claimed, then by discipline.
 function orderedCards(rec,amateur){
  const m=model(rec,amateur),out=[],seen=new Set();
  const take=k=>{if(!seen.has(k)&&m.cards.has(k)){seen.add(k);out.push(m.cards.get(k));}};
  for(const b of amateur?.badges||[])take(keyOf(b.sport));
  for(const d of rec?.disciplines||[])if(d.status==='verified')take(d.key);
  const keys=[...ORDER,...[...m.cards.keys()].filter(k=>k.startsWith('other:')).sort()];
  for(const k of keys)if(m.cards.get(k)?.status==='verified')take(k);
  for(const k of keys)take(k);
  return out;
 }
 function sectionHTML(rec,amateur){
  const cards=orderedCards(rec,amateur);
  if(!cards.length)return '';
  const results=cards.some(c=>c.results.length);
  return '<section class="befn-cred-card befn-pa-sec" data-befn-credentials data-cred-slug="'+esc(rec?.slug||'')+'">'+
   '<h3>Credentials</h3>'+noticeHTML(rec)+
   '<ol class="befn-cred-rows">'+cards.map(cardHTML).join('')+'</ol>'+
   // What Verified and Claimed mean goes to "About this profile" (owner, 5 Dec 2026: fewer words on the page).
   '<p data-pa-about hidden>Credentials: Verified means official results, a governing body’s records, or two independent outlets; '+
   'Claimed means one outlet, or a source that is not independent.</p>'+
   // Verification wording is staff text: the profile moves it to "About this profile" (DIRECTION rule 6).
   (results?'<p data-pa-about hidden>Official results: only results checked against the governing body’s own records appear, each with its source.</p>':'')+
   '</section>';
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
 const amateurFor=slug=>slug&&root.BEFNAmateur?.entryFor?.(slug)||null;
 const loadAmateur=()=>root.BEFNAmateur?.load?.()||Promise.resolve(null);

 // ---------- profile ----------
 let watched=null;
 const legacyFor=f=>root.BEFNFighterInsights?.credentialsFor?.(f)||[];
 function place(dialog,f,rec,amateur){
  let changed=false;
  const slug=slugOf(f);
  const top=dialog.querySelector('[data-befn-top-credentials]');
  if(top&&(rec||amateur)&&!top.querySelector('[data-cred-full]')){
   top.innerHTML=heroHTML(rec,legacyFor(f),slug,amateur);changed=true;
  }
  if(!dialog.querySelector('[data-befn-credentials]')){
   const html=sectionHTML(rec,amateur);
   const slot=dialog.querySelector('[data-befn-credentials-slot]'),body=dialog.querySelector('.befn-pro-body');
   if(html&&slot){slot.insertAdjacentHTML('beforeend',html);changed=true;}
   else if(html&&body){body.insertAdjacentHTML('beforeend',html);changed=true;}
  }
  if(changed)root.BEFNProfileA?.absorb?.(dialog);
  return changed;
 }
 const nameIn=dialog=>dialog.querySelector('[data-profile-name], .befn-pro-id h2')?.textContent;
 function apply(dialog,f,rec,amateur){
  watched?.disconnect();watched=null;
  if(!dialog)return false;
  dialog.querySelectorAll('[data-befn-credentials]').forEach(n=>n.remove());
  if(!rec&&!amateur)return false;
  place(dialog,f,rec,amateur);
  const content=dialog.querySelector('#fighter-dialog-content')||dialog;
  const name=f?.name;
  // fighter-insights.js and the profile layout redraw parts of the open profile when their data arrives.
  const observer=new MutationObserver(()=>{
   if(!dialog.open||nameIn(dialog)!==name){observer.disconnect();watched=null;return}
   place(dialog,f,rec,amateur);
  });
  observer.observe(content,{childList:true,subtree:true});
  watched=observer;
  return true;
 }
 // Called right after a profile renders; applies once the data arrives, if the same fighter is still open.
 function decorate(dialog,f){
  const slug=slugOf(f);
  if(!slug){apply(dialog,f,null,null);return Promise.resolve(false);}
  const name=f?.name;
  return Promise.all([load(slug),loadAmateur()]).then(([rec])=>{
   if(dialog?.open&&nameIn(dialog)===name)return apply(dialog,f,rec,amateurFor(slug));
   return false;
  });
 }
 // Header chips with whatever is known now (programme file and official results if they have arrived).
 const topHTML=f=>{
  const slug=slugOf(f),rec=cached(slug),am=amateurFor(slug);
  // Not marked full: decorate() redraws the chips once the programme file and the official results have both arrived.
  return heroHTML(rec,legacyFor(f),slug,am,false);
 };

 const api={iconFor,chipHTML,legacyLabel,legacyChip,legacyListHTML,model,heroItems,heroChips,heroHTML,honoursHTML,medalHTML,sectionHTML,slugOf,load,loadIndex,cached,decorate,topHTML,
  _records:records};
 root.BEFNCredentials=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
