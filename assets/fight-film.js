/* Fight film: the film wall (owner, design A, 24 Nov 2026).
   Clips are the publishers' own uploads. YouTube clips play in the page through the
   privacy-enhanced youtube-nocookie.com player, created only when the reader taps;
   publisher-site clips open on the publisher's site. No video is hosted or re-uploaded.
   Staff notes (Australian playback checks, sources, update time) live in the closed
   "About this film" panel at the foot of the page (DIRECTION rule 6). */
(function(root){
 'use strict';
 const FIRST_PAGE=12,PAGE=12,FEATURE_DAYS=7;
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const safe=x=>{try{const u=new URL(x,'https://example.invalid/');return u.protocol==='https:'?esc(u.href):'#'}catch{return '#'}};

 /* ---------- gates: unchanged rules for which clips may show ---------- */
 function isAuYoutube(v,now=Date.now()){
  return v.auAvailable===true&&['youtube-country-metadata','youtube-api-region-restriction'].includes(v.auVerification)&&
   !!v.auVerifiedAt&&now-Date.parse(v.auVerifiedAt)<48*3600000&&
   /^https:\/\/(i\.ytimg\.com|img\.youtube\.com)\//.test(v.thumbnail||'');
 }
 function isPublisherClip(v,now=Date.now()){
  if(v.sourceType!=='publisher-video-page'||v.verified!==true||v.category!=='combat'||!v.thumbnail||!v.url)return false;
  try{const u=new URL(v.url);return u.protocol==='https:'&&(
   (u.hostname==='www.ufc.com'&&/^\/video\/\d+$/.test(u.pathname))||
   (u.hostname==='www.mmafighting.com'&&u.pathname.startsWith('/ufc/')))
   &&now-Date.parse(v.date+'T12:00:00Z')<22*86400000}
  catch{return false}
 }
 function videoSport(v){
  if(['boxing','mma','grappling'].includes(v.sport))return v.sport;
  const title=String(v.title||''),publisher=String(v.publisher||''),discipline=String(v.discipline||'');
  if(/\b(?:ufc[\s-]*bjj|bjj|jiu[\s-]*jitsu|submission grappling|grappling match|adcc|ibjjf|no[\s-]*gi|greco[\s-]*roman|freestyle wrestling|wrestling|raf[\s-]*\d+)\b/i.test(title))return 'grappling';
  if(/BJJ|Wrestling/i.test(discipline)||(publisher!=='ONE Championship'&&/Grappling/.test(discipline)))return 'grappling';
  if(/\b(?:muay thai|kickboxing)\b/i.test(title)&&!/\b(?:mma|mixed martial arts|bjj|submission grappling)\b/i.test(title))return null;
  if(publisher==='ONE Championship')return /\b(?:mma|mixed martial arts)\b/i.test(title)?'mma':null;
  if(v.category==='boxing')return 'boxing';
  if(/\bboxing\b/i.test(title)&&!/ufc/i.test(publisher))return 'boxing';
  return 'mma';
 }

 /* ---------- pure helpers (unit-tested in tests/test-fight-film.cjs) ---------- */
 const EMOJI=/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}\u{FE0E}\u{FE0F}\u{200D}\u{20E3}]/gu;
 const ACRONYMS=new Set(['UFC','PFL','KSW','MMA','KO','TKO','CW','BJJ','ADCC','IBJJF','RAF','DAZN','WBC','WBA','IBF','WBO','IBO','GTA','II','III','IV','VI','USA','UK','UAE','BKFC','LFA','NYC','TV','HBO','WWE','NFL','NBA','OKTAGON','MSG','LW','HW','MW','WW','FW','BW']);
 const SMALL=new Set(['a','an','and','at','by','for','from','in','of','on','or','the','to','with']);
 const isCapsWord=w=>{const letters=w.replace(/[^\p{L}]/gu,'');return letters.length>=2&&letters===letters.toUpperCase()&&letters!==letters.toLowerCase()};
 const bare=w=>w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'').replace(/['’]S$/,'');
 function calm(part){
  const words=part.split(/(\s+)/);
  const idx=[];words.forEach((w,i)=>{if(w.trim())idx.push(i)});
  const caps=idx.map(i=>isCapsWord(words[i])&&!ACRONYMS.has(bare(words[i]).toUpperCase())&&!/^(?:VS\.?|V)$/i.test(bare(words[i])));
  idx.forEach((i,n)=>{
   const w=words[i],b=bare(w);
   if(/^vs$/i.test(b)&&/^[^\p{Ll}]*$/u.test(w)){words[i]=w.replace(/vs/i,'vs');return}
   if(b==='V'&&n>0&&n<idx.length-1){words[i]=w.replace('V','v');return}
   if(b==='A'&&caps[n-1]&&caps[n+1]){words[i]=w.replace('A','a');return}
   if(!caps[n])return;
   const run=(caps[n-1]||caps[n+1]||bare(w).length>=3);
   if(!run)return;
   const lower=w.toLowerCase();
   const lb=bare(lower);
   if(n>0&&SMALL.has(lb)&&caps[n-1]){words[i]=lower;return}
   words[i]=lower.replace(/^([^\p{L}\p{N}]*)(\p{L})/u,(m,pre,c)=>pre+c.toUpperCase());
  });
  return words.join('');
 }
 const BOILER=/^(?:(?:mma\s+|ufc\s+|full\s+card\s+|crazy\s+|fight\s+|match\s+)?highlights!?|(?:mma\s+)?(?:full|free)\s+(?:fight|match)(?:\s+(?:marathon|compilation))?|full\s+card)$/i;
 const tidy=s=>s.replace(/\s+/g,' ').replace(/^[\s\-–—:·,]+|[\s\-–—:·,]+$/g,'').trim();
 function tidyTitle(raw){
  const original=String(raw??'').trim();
  const cleaned=original.replace(/#[\p{L}\p{N}_]+/gu,' ').replace(EMOJI,' ');
  const parts=cleaned.split('|').map(tidy).filter(Boolean);
  if(!parts.length)return {main:tidy(original.replace(EMOJI,' '))||original,hook:'',original};
  const vs=/(^|\s)(?:vs\.?|v)(\s|$)/i;
  let mi=parts.findIndex(p=>vs.test(p));
  if(mi<0)mi=parts.findIndex(p=>!BOILER.test(p));
  if(mi<0)mi=0;
  const others=parts.filter((p,i)=>i!==mi&&!BOILER.test(p));
  const before=parts.slice(0,mi).filter(p=>!BOILER.test(p));
  const hook=before[0]||others[0]||'';
  const main=parts[mi].replace(/\s+[-–]\s+(?:official\s+|full\s+|fight\s+)*highlights$/i,'');
  return {main:calm(main),hook:hook?calm(hook.replace(/\s+[-–]\s+(?:official\s+|full\s+|fight\s+)*highlights$/i,'')):'',original};
 }
 function isShort(v){
  if(v?.isShort===true)return true; // the film collector asked YouTube (/shorts/<id> answers only for a Short)
  return /#shorts?\b/i.test(String(v?.title||''))||/^shorts?$/i.test(String(v?.kind||''))||/youtube\.com\/shorts\//i.test(String(v?.url||''));
 }
 const FINISH_WORDS=/\b(?:knock\s?outs?|k\.?o\.?s?|tko|submissions?|finish(?:es)?|stoppage|pins?)\b/i;
 /* Owner, 24 Nov 2026 ("Only real finishes lead"): a compilation of many knockouts is not a fight finish,
    so it is Highlights and never the big clip or "Latest finishes". */
 const COMPILATION=/\b(?:compilation|marathon|countdown|montage)\b|\bevery\s+(?:knock\s?out|k\.?o|finish|submission|stoppage)\b|\b(?:\d+|every|all|best|top|most|greatest|historic|forgotten)\b[^|]*?\b(?:knock\s?outs|k\.?o\.?s|finishes|submissions|stoppages|performances)\b/i;
 function isCompilation(v){return COMPILATION.test(String(v?.title||''));}
 function tagOf(v){
  const kind=String(v?.kind||''),title=String(v?.title||'');
  if(isCompilation(v))return /\b(?:full|free)\s+(?:fight|match)\b/i.test(title)&&!/\bcompilation\b/i.test(title)?'full':'highlights';
  if(v?.isFinish===true||/\b(?:KO|TKO|Submission|Pin)\b/i.test(kind))return 'finish';
  if(FINISH_WORDS.test(title)&&!/\b(?:media day|press conference|interview|weigh[\s-]?ins?|reacting|reaction|preview|predictions?)\b/i.test(title))return 'finish';
  if(/\b(?:full|free)\s+(?:fight|match)\b/i.test(title))return 'full';
  return 'highlights';
 }
 const TAG_LABEL={finish:'Finish',full:'Full fight',highlights:'Highlights'};
 function youtubeId(url){
  try{
   const u=new URL(url);
   let id='';
   if(/(^|\.)youtube\.com$/.test(u.hostname)&&u.pathname==='/watch')id=u.searchParams.get('v')||'';
   else if(u.hostname==='youtu.be')id=u.pathname.slice(1);
   return /^[\w-]{11}$/.test(id)?id:'';
  }catch{return ''}
 }
 const sortNewest=(a,b)=>(b.date||'').localeCompare(a.date||'')||(a.featuredOrder??999)-(b.featuredOrder??999);
 /* Every clip that may show for the sport: gated, sorted newest first, no shorts. */
 function pool(data,sport,now=Date.now(),opts){
  const sports=sport==='all'||!sport?['boxing','mma']:[sport];
  return (data?.videos||[]).filter(v=>v&&v.url&&['boxing','combat'].includes(v.category)&&(isAuYoutube(v,now)||isPublisherClip(v,now))&&(opts?.shorts===true||!isShort(v))&&sports.includes(videoSport(v)))
   .map((v,i)=>({v,i})).sort((a,b)=>sortNewest(a.v,b.v)||a.i-b.i).map(x=>x.v);
 }
 /* The big clip is the newest clip, or the newest finish from the last week if there is one. */
 function pickTop(list,now=Date.now()){
  const since=new Date(now-FEATURE_DAYS*86400000).toISOString().slice(0,10);
  const feature=list.find(v=>tagOf(v)==='finish'&&(v.date||'')>=since)||list[0]||null;
  const finishes=list.filter(v=>v!==feature&&tagOf(v)==='finish').slice(0,3);
  return {feature,finishes};
 }
 function publishers(list,max){
  const count=new Map();
  list.forEach(v=>{if(v.publisher)count.set(v.publisher,(count.get(v.publisher)||0)+1)});
  return [...count].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,max).map(x=>x[0]);
 }
 function filterList(list,type,chip){
  return list.filter(v=>(type==='all'||tagOf(v)===type)&&
   (chip==='all'||(chip.startsWith('sport:')?videoSport(v)===chip.slice(6):v.publisher===chip.slice(4))));
 }
 function shortDay(d){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(String(d||'')))return '';
  const x=new Date(d+'T12:00:00Z');
  return Number.isFinite(x.getTime())?x.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'}).replace(',',''):'';
 }

 /* ---------- markup ---------- */
 function thumbSrc(v,size){
  const t=String(v.thumbnail||'');
  return size==='big'?t:t.replace(/\/(maxresdefault|sddefault)\.jpg$/,'/hqdefault.jpg');
 }
 function fallbackFor(v,size){
  if(v.fallbackThumbnail)return v.fallbackThumbnail;
  const t=String(v.thumbnail||'');
  return size==='big'&&/\/maxresdefault\.jpg$/.test(t)?t.replace(/maxresdefault\.jpg$/,'hqdefault.jpg'):'';
 }
 function card(v,size='grid'){
  const t=tidyTitle(v.title),tag=tagOf(v),yt=youtubeId(v.url);
  const fb=fallbackFor(v,size);
  const portrait=v.thumbnailType==='portrait';
  const img=`<img loading="${size==='big'?'eager':'lazy'}" decoding="async" referrerpolicy="no-referrer" src="${safe(thumbSrc(v,size))}"${fb?` data-film-fallback="${safe(fb)}"`:''} alt=""${portrait?' class="is-portrait"':''}>`;
  const inner=`${img}<span class="ff-play" aria-hidden="true">▶</span><b class="ff-tag ff-tag-${tag}">${TAG_LABEL[tag]}</b>`;
  const where=yt?'YouTube':(v.publisher||'the publisher');
  const thumb=yt
   ?`<button type="button" class="ff-thumb" data-ff-play="${esc(yt)}" data-ff-title="${esc(t.main)}" aria-label="Play ${esc(t.original)}" title="${esc(t.original)}">${inner}</button>`
   :`<a class="ff-thumb" href="${safe(v.url)}" target="_blank" rel="noopener noreferrer" aria-label="Watch ${esc(t.original)} on ${esc(where)} (opens in a new tab)" title="${esc(t.original)}">${inner}</a>`;
  const Heading=size==='big'?'h2':'h3';
  return `<article class="ff-card ff-c-${size}" data-ff-tag="${tag}">${thumb}<div class="ff-body"><p class="ff-meta">${esc(v.publisher||'')}${v.publisher&&v.date?' · ':''}${esc(shortDay(v.date))}</p><${Heading} class="ff-title">${esc(t.main)}</${Heading}>${t.hook?`<p class="ff-hook">${esc(t.hook)}</p>`:''}<a class="ff-out" href="${safe(v.url)}" target="_blank" rel="noopener noreferrer" aria-label="Watch ${esc(t.original)} on ${esc(where)} (opens in a new tab)" title="${esc(t.original)}">Watch on ${esc(where)} <span aria-hidden="true">↗</span></a></div></article>`;
 }
 function bar(list,sport,state){
  const types=[['all','All'],['finish','Finishes'],['full','Full fights'],['highlights','Highlights']];
  const chips=[['all','All']];
  if(sport==='all')chips.push(['sport:boxing','Boxing'],['sport:mma','MMA']);
  publishers(list,sport==='all'?4:5).forEach(p=>chips.push(['pub:'+p,p]));
  return `<div class="ff-bar"><div class="ff-seg" role="group" aria-label="Type of film">${types.map(([k,l])=>`<button type="button" data-ff-type="${k}" aria-pressed="${state.type===k}"${state.type===k?' class="is-on"':''}>${l}</button>`).join('')}</div>`+
   `<div class="ff-chips" role="group" aria-label="${sport==='all'?'Sport and promotion':'Promotion'}">${chips.map(([k,l])=>`<button type="button" data-ff-chip="${esc(k)}" aria-pressed="${state.chip===k}"${state.chip===k?' class="is-on"':''}>${esc(l)}</button>`).join('')}</div></div>`;
 }
 function wall(list,hide,sport,state){
  let rows=filterList(list,state.type,state.chip);
  if(state.type==='all'&&state.chip==='all')rows=rows.filter(v=>!hide.has(v));
  const page=rows.slice(0,state.shown);
  const grid=page.length?`<div class="ff-grid">${page.map(v=>card(v,'grid')).join('')}</div>`:`<p class="ff-empty">No clips match these filters right now.</p>`;
  const more=rows.length>page.length?`<button type="button" class="ff-more" data-ff-more>More film</button>`:'';
  return bar(list,sport,state)+grid+more;
 }

 /* ---------- the live feed: UFC first, by card; every other promotion under "Other" (owner, 6 Dec 2026) ---------- */
 const LEAD='UFC';
 // UFC's own channels: the UFC itself and its 2026 US broadcaster's UFC channel (owner-pinned Santos KO, 7 Dec 2026).
 const isLead=v=>v?.publisher===LEAD||v?.publisher==='UFC on Paramount+';
 const CARD_DAYS=14,TILES=10;
 /* A finish tile must be the finish itself: not a reaction, a crowd or fan view, a press event or an anniversary post. */
 const NOT_THE_FINISH=/\b(?:react(?:s|ed|ing|ion)?|hyped|watching|crowd view|media day|press conference|interview|weigh[\s-]?ins?|preview|predictions?|on this day|onthisday|explains?)\b/i;
 const NOT_A_CARD=/^(?:highlights|bjj|fight pass|fight night|full fight|free fight|on paramount\+?|brasil|espa[nñ]ol|india|europe)\b/i;
 const cardKey=name=>name.toLowerCase().replace(/[^a-z0-9]/g,'');
 /* Which UFC card a clip belongs to. UFC tags its finish Shorts "#ufcsaudiarabia" and names the card in full-fight and
    reel titles ("| UFC Saudi Arabia", "From UFC Qatar"). Returns {key,name,named} or null. */
 function cardOf(v){
  if(!isLead(v))return null;
  const title=String(v.title||'');
  const named=[];
  const from=title.match(/\bfrom\s+(UFC\s+[^|#]+?)\s*(?:\||#|$)/i);
  if(from)named.push(from[1]);
  title.split('|').forEach(part=>{const m=part.trim().match(/^UFC\s+(.+)$/i);if(m&&!NOT_A_CARD.test(m[1].trim()))named.push('UFC '+m[1].trim())});
  for(const n of named){
   const name=n.replace(/\s+/g,' ').trim();
   if(/^UFC\s+(?:\d{3}|[\p{Lu}][\p{L}]+(?:\s+[\p{Lu}][\p{L}]+){0,3})$/u.test(name))return {key:cardKey(name),name,named:true};
  }
  const tag=title.match(/#ufc(\d{3}|[a-z]{3,})\b/i);
  if(tag&&!/^(?:fightpass|bjj|highlights|shorts?)$/i.test(tag[1])){
   const tail=tag[1];
   return {key:'ufc'+tail.toLowerCase(),name:'UFC '+(/^\d+$/.test(tail)?tail:tail.charAt(0).toUpperCase()+tail.slice(1).toLowerCase()),named:false};
  }
  return null;
 }
 const isFinishTile=v=>tagOf(v)==='finish'&&!isCompilation(v)&&!NOT_THE_FINISH.test(String(v.title||''));
 const isCardReel=v=>isCompilation(v)&&/\bevery\s+(?:knock\s?out|k\.?o|finish|submission|stoppage)\b/i.test(String(v.title||''));
 /* UFC cards from the last two weeks that have a finish or the card's reel, newest first. `list` includes Shorts. */
 function ufcCards(list,now=Date.now()){
  const since=new Date(now-CARD_DAYS*86400000).toISOString().slice(0,10);
  const groups=new Map();
  for(const v of list){
   const c=cardOf(v);if(!c)continue;
   const g=groups.get(c.key)||{key:c.key,name:c.name,named:c.named,finishes:[],reels:[],full:[],latest:''};
   if(c.named&&!g.named){g.name=c.name;g.named=true}
   if(isCardReel(v)||isFinishTile(v)){
    (isCardReel(v)?g.reels:g.finishes).push(v);
    if((v.date||'')>g.latest)g.latest=v.date||'';
   }else if(tagOf(v)==='full'&&!isShort(v))g.full.push(v);
   else continue;
   groups.set(c.key,g);
  }
  // An owner-pinned finish (the refresh job's pinned list) leads its card's row: the owner picked it as the one to see.
  for(const g of groups.values())g.finishes.sort((a,b)=>(b.pinned===true)-(a.pinned===true));
  return [...groups.values()].filter(g=>(g.finishes.length||g.reels.length)&&g.latest>=since)
   .sort((a,b)=>b.latest.localeCompare(a.latest)).slice(0,3);
 }
 /* Recent finishes for a sport with no lead promotion (boxing): the finish itself, Shorts included, last two weeks. */
 function recentFinishes(list,now=Date.now()){
  const since=new Date(now-CARD_DAYS*86400000).toISOString().slice(0,10);
  return list.filter(v=>isFinishTile(v)&&(v.date||'')>=since).slice(0,TILES);
 }
 /* opts.name / opts.meta replace the tidied title and the "publisher · date" line (Analysis names the bout). */
 function tile(v,opts){
  const t=tidyTitle(v.title),yt=youtubeId(v.url);
  const name=opts&&opts.name?opts.name:t.main;
  const meta=opts&&opts.meta?opts.meta:`${v.publisher||''}${v.publisher&&v.date?' · ':''}${shortDay(v.date)}`;
  const src=String(v.thumbnail||'').replace(/\/(maxresdefault|sddefault)\.jpg$/,'/hqdefault.jpg');
  const inner=`<img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${safe(src)}" alt=""><span class="ff-tile-shade" aria-hidden="true"></span><b class="ff-tag ff-tag-finish">Finish</b><span class="ff-tile-text"><span class="ff-tile-name">${esc(name)}</span><span class="ff-tile-meta">${esc(meta)}</span></span>`;
  const thumb=yt
   ?`<button type="button" class="ff-thumb" data-ff-play="${esc(yt)}" data-ff-title="${esc(t.main)}" aria-label="Play ${esc(t.original)}" title="${esc(t.original)}">${inner}</button>`
   :`<a class="ff-thumb" href="${safe(v.url)}" target="_blank" rel="noopener noreferrer" aria-label="Watch ${esc(t.original)} (opens in a new tab)" title="${esc(t.original)}">${inner}</a>`;
  return `<article class="ff-card ff-c-tile">${thumb}</article>`;
 }
 function tiles(list,heading){
  return list.length?`${heading?`<h3 class="ff-band-h">${heading}</h3>`:''}<div class="ff-tiles">${list.map(tile).join('')}</div>`:'';
 }
 function ufcBand(cards,state){
  if(!cards.length)return '';
  const c=cards.find(x=>x.key===state.card)||cards[0];
  const n=c.finishes.length;
  const switcher=cards.length>1?`<div class="ff-cards" role="group" aria-label="UFC cards">${cards.map(x=>`<button type="button" data-ff-card="${esc(x.key)}" aria-pressed="${x===c}"${x===c?' class="is-on"':''}>${esc(x.name)}</button>`).join('')}</div>`:'';
  const reel=c.reels[0];
  const full=c.full.slice(0,3);
  const lower=reel||full.length
   ?`<div class="ff-hero${reel&&full.length?'':' is-solo'}">${reel?card(reel,'big'):''}${full.length?`<div class="ff-side"><h3 class="ff-side-h">Full fights for this card</h3>${full.map(v=>card(v,'mini')).join('')}</div>`:''}</div>`:'';
  return `<section class="ff-band" aria-labelledby="ff-band-h"><div class="ff-band-head"><div><p class="ff-kicker">${c===cards[0]?'Latest UFC card':'UFC card'}</p><h2 class="ff-band-title" id="ff-band-h">${esc(c.name)}</h2>`+
   `<p class="ff-band-sub">${n?`${n} finish${n===1?'':'es'} so far`:'The card in one reel'} · ${esc(shortDay(c.latest))}</p></div>${switcher}</div>`+
   tiles(c.finishes.slice(0,TILES),'Every finish, newest first')+lower+`</section>`;
 }
 function sportBand(finishes,sport){
  if(!finishes.length)return '';
  const name=sport==='boxing'?'Boxing':sport==='grappling'?'Grappling':'Fight';
  return `<section class="ff-band" aria-labelledby="ff-band-h"><div class="ff-band-head"><div><p class="ff-kicker">Last two weeks</p><h2 class="ff-band-title" id="ff-band-h">${name} finishes</h2></div></div>`+
   tiles(finishes,'')+`</section>`;
 }
 /* Everything the page shows, worked out once so the wall can be redrawn on its own. */
 function feed(data,sport,now=Date.now(),s=state){
  const withShorts=pool(data,sport,now,{shorts:true});
  const list=withShorts.filter(v=>!isShort(v));
  const leadSport=sport==='mma'||sport==='all';
  const cards=leadSport?ufcCards(withShorts,now):[];
  const finishes=leadSport?[]:recentFinishes(withShorts,now);
  const inBand=new Set(cards.flatMap(c=>[...c.finishes,...c.reels,...c.full]).concat(finishes));
  const ufcRest=leadSport?list.filter(v=>isLead(v)&&!inBand.has(v)):[];
  const others=leadSport?list.filter(v=>!isLead(v)):list;
  return {withShorts,cards,finishes,ufcRest,others,inBand};
 }
 function otherSection(f,sport,s){
  if(!f.others.length)return '';
  const heading=sport==='mma'||sport==='all'?'Other promotions':'All film';
  return `<section class="ff-other" aria-labelledby="ff-other-h"><h2 class="ff-section-h" id="ff-other-h">${heading}</h2><div id="ff-wall" class="ff-wall">${wall(f.others,f.inBand,sport,s)}</div></section>`;
 }
 function about(data,now){
  const updated=data?.updatedAt&&Number.isFinite(Date.parse(data.updatedAt))
   ?(root.FightTime?.localDateTime?root.FightTime.localDateTime(data.updatedAt):new Date(data.updatedAt).toUTCString()):'';
  const sources=Array.isArray(data?.sources)?data.sources:[];
  return `<details class="ff-about"><summary>About this film</summary><div class="ff-about-body">
   <p>Every clip is the publisher's own upload. BEFN does not host or re-upload fight footage. YouTube clips play through YouTube's privacy-enhanced player, which loads only when you tap play.</p>
   <p>YouTube clips are listed only after a check that they can be played in Australia (YouTube region data) and that the thumbnail is the video's own. Clips on publisher sites, such as UFC.com and MMA Fighting, open on that site; AU playback for those has not been independently verified. YouTube Shorts appear only as finish tiles, when the Short is the finish itself.</p>
   ${sources.length?`<p><strong>Sources:</strong> ${sources.map(esc).join('; ')}.</p>`:''}
   ${updated?`<p><strong>Updated:</strong> ${esc(updated)}</p>`:''}
  </div></details>`;
 }
 function freshState(sport){return {sport,type:'all',chip:'all',shown:FIRST_PAGE,card:''}}
 let state=freshState('all');
 function content(data,sport,now=Date.now(),st=null){
  const s=st||state;
  const f=feed(data,sport,now,s);
  if(!f.withShorts.length)return `<p class="ff-empty">No clips to show right now. Check back after the next card.</p>`+about(data,now);
  const band=f.cards.length?ufcBand(f.cards,s):sportBand(f.finishes,sport);
  const more=f.ufcRest.length?`<section class="ff-more-lead" aria-labelledby="ff-lead-h"><h2 class="ff-section-h" id="ff-lead-h">More from UFC</h2><div class="ff-grid">${f.ufcRest.slice(0,4).map(v=>card(v,'grid')).join('')}</div></section>`:'';
  const classic=sport==='mma'||sport==='all'?`<section class="ff-classic" aria-labelledby="ff-classic-h"><div class="ff-classic-head"><h2 class="ff-section-h" id="ff-classic-h">Classic stoppages</h2></div><p class="ff-classic-sub">Knockouts and submissions from the UFC's highlight reels. Each plays once as it comes into view; tap to replay.</p><div class="befn-ko-grid ff-classic-grid" data-ff-classic></div></section>`+
   /* By technique, moved here from Analysis (menu B, owner, 8 Dec 2026: every clip in the Watch tab). */
   `<section class="ff-tech" id="ff-tech" aria-label="Knockouts and submissions by technique"><div data-ko-techniques></div></section>`:'';
  return `<div id="ff-band">${band}</div>`+more+classic+otherSection(f,sport,s)+about(data,now);
 }

 /* ---------- the film feed on result rows (owner, 6 Dec 2026: "utilise the relevant videos in the feed for the results card") ----------
    One clip per completed bout, from the same gated pool (Australian playback, the video's own thumbnail; Shorts allowed):
    for a KO, TKO or submission, the finish itself (a clip whose title names the winner, not a reaction or a reel); otherwise,
    or if there is none, highlights and then the full fight, both naming the two fighters. Published from the day before the
    fight to 14 days after. No match, no clip: never an unrelated video. */
 const foldName=x=>String(x??'').normalize('NFKD').replace(/[̀-ͯ]/g,'').replace(/[łŁ]/g,'l').replace(/[øØ]/g,'o').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 function names(title,name){
  const t=' '+foldName(title)+' ',n=foldName(name);
  if(!n)return false;
  if(t.includes(' '+n+' '))return true;
  const last=n.split(' ').pop();
  return last.length>=4&&t.includes(' '+last+' ');
 }
 function clipForResult(r,list){
  const fs=r?.fighters||[];
  if(fs.length!==2||!/^\d{4}-\d{2}-\d{2}$/.test(String(r.date||''))||!Array.isArray(list))return null;
  const fight=Date.parse(r.date+'T12:00:00Z');
  const near=list.filter(v=>{const d=Date.parse((v.date||'')+'T12:00:00Z');return Number.isFinite(d)&&d>=fight-86400000&&d<=fight+14*86400000&&youtubeId(v.url)});
  const both=v=>names(v.title,fs[0].name)&&names(v.title,fs[1].name);
  const won=Number.isInteger(r.winner)&&fs[r.winner]?fs[r.winner].name:'';
  const finished=/\b(?:ko|tko|knockout|submission|stoppage)\b/i.test(String(r.method||''));
  const byNearest=(a,b)=>Math.abs(Date.parse(a.date)-fight)-Math.abs(Date.parse(b.date)-fight);
  const pick=(kind,test)=>{const v=near.filter(test).sort(byNearest)[0];return v?{video:v,id:youtubeId(v.url),kind,short:isShort(v),publisher:v.publisher||''}:null};
  return (finished&&won?pick('finish',v=>isFinishTile(v)&&names(v.title,won)):null)||
   pick('highlights',v=>!isShort(v)&&!isCompilation(v)&&tagOf(v)!=='full'&&both(v)&&!NOT_THE_FINISH.test(String(v.title||''))&&!/\bfull\s+card\b/i.test(String(v.title||'')))||
   pick('full',v=>!isShort(v)&&tagOf(v)==='full'&&both(v)&&!isCompilation(v));
 }

 /* ---------- Classic stoppages (owner, 6-7 Dec 2026, renamed from "Classic knockouts" on 7 Dec): four of BEFN's finish clips
    (assets/ko-clips.js, knockouts and submissions, newest first), a different four each
    day, with "More classics" for the next four. The clips play once in view and replay on tap (ko-clips.js wires them). ---------- */
 const CLASSIC=4;
 function classicPick(list,offset,now=Date.now()){
  if(!list.length)return [];
  const start=(Math.floor(now/86400000)*CLASSIC+offset)%list.length;
  return Array.from({length:Math.min(CLASSIC,list.length)},(_,i)=>list[(start+i)%list.length]);
 }
 let classicOffset=0;
 function fillClassic(){
  const host=root.document?.querySelector('[data-ff-classic]');
  const K=root.BEFNKoClips;
  if(!host||!K)return;
  K.load().then(()=>{
   if(!host.isConnected)return;
   const list=K.all();
   if(!list.length){host.closest('.ff-classic')?.remove();return}
  if(K.fillTechniques)K.fillTechniques(host.closest('.ff')||root.document);
   host.innerHTML=classicPick(list,classicOffset).map(c=>K.html(c,{credit:false})).join('');
   const sec=host.closest('.ff-classic');
   if(sec&&!sec.querySelector('[data-ff-classic-more]'))host.insertAdjacentHTML('afterend','<div class="ff-classic-foot"><button type="button" class="ff-more" data-ff-classic-more>More classics</button></div>');
  });
 }

 /* ---------- browser runtime ---------- */
 let data=null,pending=null,failed=false,lastAttempt=0;
 const currentSport=()=>{const s=root.BEFNSport?.get?.()||'all';return ['all','boxing','mma','grappling'].includes(s)?s:'all'};
 function body(){
  const sport=currentSport();
  if(state.sport!==sport)state=freshState(sport);
  if(!data)return `<div class="ff-loading" role="status">${failed?'Fight film is unavailable right now. Please try again shortly.':'Loading fight film…'}</div>`;
  return content(data,sport);
 }
 function update(){
  const el=root.document?.getElementById('fight-film-content');
  if(el){el.innerHTML=body();fillClassic()}
 }
 function updateWall(focusSel){
  const el=root.document?.getElementById('ff-wall');
  if(!el||!data)return update();
  const sport=currentSport();
  const f=feed(data,sport);
  el.innerHTML=wall(f.others,f.inBand,sport,state);
  if(focusSel){const f=el.querySelector(focusSel);if(f)f.focus()}
 }
 async function load(){
  if(pending)return pending;
  lastAttempt=Date.now();
  pending=(async()=>{
   let latest=null;
   for(const path of ['https://raw.githubusercontent.com/lukejelkins-beep/Black-Eye-Fight-News/main/data/fight-film.json','data/fight-film.json']){
    try{
     const response=await fetch(path+'?t='+Math.floor(Date.now()/300000),{cache:'no-store',signal:AbortSignal.timeout(12000)});
     if(!response.ok)continue;
     const d=await response.json();
     if(Array.isArray(d.videos)&&d.videos.every(v=>v&&['boxing','combat'].includes(v.category)&&typeof v.url==='string')){latest=d;break}
    }catch{}
   }
   const old=JSON.stringify(data);
   if(latest){data=latest;failed=false}else failed=true;
   pending=null;
   if(old!==JSON.stringify(data)||failed)update();
  })();
  return pending;
 }
 function render(){
  if(!data&&!pending)load();
  else if(Date.now()-lastAttempt>300000&&!pending)load();
  if(root.requestAnimationFrame)root.requestAnimationFrame(fillClassic);
  return `<div class="frame film-page ff"><div id="fight-film-content">${body()}</div></div>`;
 }
 function play(btn){
  const id=btn.getAttribute('data-ff-play');
  if(!/^[\w-]{11}$/.test(id||''))return;
  const doc=root.document;
  const frame=doc.createElement('iframe');
  frame.src='https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&rel=0';
  frame.title=btn.getAttribute('data-ff-title')||'YouTube video';
  frame.setAttribute('allow','autoplay; encrypted-media; picture-in-picture');
  frame.setAttribute('allowfullscreen','');
  frame.setAttribute('referrerpolicy','strict-origin-when-cross-origin');
  const box=doc.createElement('div');
  box.className='ff-thumb ff-player';
  box.appendChild(frame);
  btn.closest('.ff-card')?.classList.add('is-playing');
  btn.replaceWith(box);
  frame.focus();
 }
 if(root.document){
  const doc=root.document;
  doc.addEventListener('click',e=>{
   const t=e.target.closest?.('[data-ff-play],[data-ff-card],[data-ff-type],[data-ff-chip],[data-ff-more],[data-ff-classic-more]');
   if(!t||!t.closest('.ff'))return;
   if(t.hasAttribute('data-ff-play')){e.preventDefault();play(t);return}
   if(t.hasAttribute('data-ff-classic-more')){classicOffset+=CLASSIC;fillClassic();doc.querySelector('[data-ff-classic]')?.focus?.();return}
   if(t.hasAttribute('data-ff-card')){
    state.card=t.getAttribute('data-ff-card');
    const band=doc.getElementById('ff-band');
    if(band&&data){const f=feed(data,currentSport());band.innerHTML=f.cards.length?ufcBand(f.cards,state):'';band.querySelector(`[data-ff-card="${CSS.escape(state.card)}"]`)?.focus()}
    return;
   }
   if(t.hasAttribute('data-ff-type')){state.type=t.getAttribute('data-ff-type');state.shown=FIRST_PAGE;updateWall(`[data-ff-type="${state.type}"]`);return}
   if(t.hasAttribute('data-ff-chip')){state.chip=t.getAttribute('data-ff-chip');state.shown=FIRST_PAGE;updateWall(`[data-ff-chip="${CSS.escape(state.chip)}"]`);return}
   if(t.hasAttribute('data-ff-more')){
    const before=doc.querySelectorAll('#ff-wall .ff-card').length;
    state.shown+=PAGE;updateWall(null);
    const next=doc.querySelectorAll('#ff-wall .ff-card')[before];
    (next?.querySelector('.ff-thumb')||doc.querySelector('#ff-wall [data-ff-more]'))?.focus();
   }
  });
  doc.addEventListener('error',e=>{
   const img=e.target;
   if(!img.matches?.('.ff-thumb img'))return;
   // A blocked image falls back to the sourced alternative once; otherwise the card is hidden,
   // never shown with a made-up picture.
   const alternate=img.getAttribute('data-film-fallback');
   if(alternate&&!img.dataset.filmFallbackTried){img.dataset.filmFallbackTried='yes';img.src=alternate;return}
   const c=img.closest('.ff-card');
   if(c)c.hidden=true;
  },true);
  setInterval(()=>{if(!doc.hidden&&root.location?.hash.startsWith('#highlights'))load()},300000);
  doc.addEventListener('visibilitychange',()=>{if(!doc.hidden&&root.location?.hash.startsWith('#highlights')&&Date.now()-lastAttempt>300000)load()});
 }
 const api={render,load,data:()=>data,clipForResult,tile,classicPick,tidyTitle,isShort,tagOf,youtubeId,pool,pickTop,publishers,filterList,cardOf,ufcCards,recentFinishes,content:(d,sport,now)=>content(d,sport,now,freshState(sport))};
 root.FightFilm=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
