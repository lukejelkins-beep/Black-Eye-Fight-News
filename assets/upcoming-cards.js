/* Sourced future boxing/MMA cards; never assign unverified fights to prelims. */
window.UpcomingCards=(()=>{
 'use strict';
 let feed=null,error='',loading=null,lastCheck=0,newsStories=null,cutouts={},featured=null,reasons=null;
 const opened=new Set(),active=new Map();
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const href=x=>{if(/^assets\/img\/[a-z0-9-]+\/[a-z0-9-]+\.webp$/.test(String(x)))return esc(x);try{const u=new URL(x);return u.protocol==='https:'?esc(u.href):'#'}catch{return '#'}};
 const localDate=()=>window.FightTime.dayKey(new Date());
 const fmtDate=x=>window.FightTime.venueDay(x);
 const fmtTime=x=>window.FightTime.localDateTime(x);
 let catalog=null;
 function registry(){
  if(catalog)return catalog;
  try{
   const node=document.getElementById('fighter-portrait-registry');
   catalog=JSON.parse(node.textContent).fighters||{};
  }catch{catalog={}}
  return catalog;
 }
 function sourcePhoto(name){
  const local=window.BEFNLocalImages?window.BEFNLocalImages.url(name,'thumb'):'';
  if(local)return local;
  const fighters=registry();
  const item=fighters[name]||Object.entries(fighters).find(([k])=>k.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()===name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase())?.[1];
  const src=item?.photo||'';
  return /^https:\/\//.test(src)?src:'';
 }
 function initials(name){
  return String(name||'').trim().split(/\s+/).filter(Boolean).slice(0,2).map(part=>part[0].toUpperCase()).join('')||'?';
 }
 /* Bout rows: the fighter's standard cut-out (owner decision 7, 1 Dec 2026; assets/cutout-std.js), 96x120 with no disc,
    frame or flag behind it. A fighter without one leaves the 96x120 space empty: no photo, no initials. UFC cards read
    the UFC set, other MMA cards the other promotions' set first, boxing cards the boxing set.
    Boxing only (owner, 31 Dec 2026): a boxer with a registered photo but no standard cut-out shows that photo instead,
    cropped to the same slot (boxPhoto); one with neither still leaves the space empty. */
 function boxPhoto(name,e,size){
  if(!/box/i.test(String(e&&e.sport||'')))return '';
  const src=window.BEFNLocalImages?window.BEFNLocalImages.url(name,'portrait'):'',wh=size==='m'?[192,240]:[96,120];
  return src.startsWith('assets/img/boxing/')?'<img class="upcoming-box-photo upcoming-box-photo-'+size+'" src="'+esc(src)+'" alt="" width="'+wh[0]+'" height="'+wh[1]+'" loading="lazy" decoding="async" onerror="this.remove()">':'';
 }
 function stdSlot(name,e){
  const S=window.BEFNCutoutStd,k=String(name||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[łŁ]/g,'l').replace(/[øØ]/g,'o').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const text=[e&&e.sport,e&&e.promotion,e&&e.title,e&&e.name].filter(Boolean).join(' ');
  const sets=/box/i.test(String(e&&e.sport||''))?['boxing']:/\bufc\b/i.test(text)?['ufc']:['mma','ufc'];
  const set=S?sets.find(x=>S.has(x,k)):'';
  return '<span class="upcoming-std befn-std-slot befn-std-slot-s" data-portrait-ignore>'+(set?S.img(set,k,'s',''):boxPhoto(name,e,'s'))+'</span>';
 }
 function fighterRecord(b,index){
  const record=Array.isArray(b.records)?b.records[index]:null;
  // Records are editorially sourced as W-L or W-L-D (optionally with KOs).
  // Never mistake rankings, rankings placeholders or unverified text for a record.
  if(typeof record!=='string'||!/^[0-9]{1,3}\s*[-–]\s*[0-9]{1,3}(?:\s*[-–]\s*[0-9]{1,2})?(?:\s*\([0-9]{1,3}\s*KOs?\))?$/.test(record.trim()))return '';
  return record.replace(/–/g,'-').replace(/\s+/g,' ').trim();
 }
 function fighterLabels(b,index,name,event){
  const normal=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const supplied=Array.isArray(b.fighterMeta)?b.fighterMeta[index]||{}:{};
  const profile=(window.COMBAT_DATA?.fighters||[]).find(f=>normal(f.name)===normal(name)&&String(f.sport||'').toLowerCase()===String(event.sport||'').toLowerCase());
  const classification=String(supplied.classification||b.fighterTiers?.[index]||profile?.category||'').toLowerCase();
  const tierEvidence=supplied.classificationSource||b.fighterTierSources?.[index]||(profile?.sources?.length?'scouting archive':'');
  const tier=['contender','prospect'].includes(classification)&&tierEvidence?
   '<span class="result-fighter-tier is-'+classification+'">'+classification.toUpperCase()+'</span>':'';
  const rank=Number(supplied.rank??b.ranks?.[index]),rankSource=supplied.rankSource||b.rankSources?.[index];
  const champion=supplied.champion===true&&supplied.championSource;
  const rankLabel=champion?'<span class="result-fighter-rank is-champion">CHAMPION</span>':
   Number.isInteger(rank)&&rank>=1&&rank<=15&&rankSource?'<span class="result-fighter-rank" title="Source-verified divisional ranking">#'+rank+'</span>':'';
  /* AUS / NZ marker (owner, 1 Dec 2026: the Australians filter is gone; local fighters stay findable on their bouts). */
  const local=String(event.sport||'').toLowerCase()==='mma'&&window.BEFNMMAFilter?.localTag?window.BEFNMMAFilter.localTag(name):'';
  return {rankLabel,tier,local};
 }
 function contender(name,right,record,labels,e){
  // No sourced record: no line at all (owner, 14 Dec 2026: "Fill sourced records, else blank"). MMA records come from
  // scripts/upcoming_two_source_records.py only when BEFN's saved record and ESPN agree.
  const detail=record?'<span class="upcoming-fighter-record" aria-label="Professional record '+esc(record)+'">'+esc(record)+'</span>':'';
  return '<div class="result-contender result-contender-'+(right?'right':'left')+'">'+(!right?stdSlot(name,e):'')+
   '<div class="result-contender-info"><strong>'+esc(name)+(labels.local?' '+labels.local:'')+(labels.rankLabel?' '+labels.rankLabel:'')+'</strong>'+detail+labels.tier+'</div>'+(right?stdSlot(name,e):'')+'</div>';
 }
 function flag(code,side){
  const c=String(code||'').toLowerCase();
  if(!/^(?:[a-z]{2}|gb-(?:eng|sct|wls))$/.test(c))return '';
  return '<img class="result-corner-flag result-corner-flag-'+side+'" src="https://flagcdn.com/'+c+'.svg" alt="" aria-hidden="true" decoding="async" loading="lazy" referrerpolicy="no-referrer">';
 }
 function featuredPosition(b,event){
  const note=String(b.note||''),rows=event.bouts.filter(x=>x.section==='main');
  const unknown=/\b(?:bout order|card order|main card order|placement)\b.{0,28}(?:tbc|unconfirmed|unknown)/i.test(String(event.note||''));
  const coMain=/\bco[\s-]?main\b|\bco[\s-]?feature\b/i.test(note);
  const main=(b.isMain===true||(/\bmain event\b/i.test(note)&&!coMain)||(!unknown&&rows[0]===b))&&!coMain;
  const co=coMain||(!main&&!unknown&&rows.length>1&&rows[1]===b);
  return {main,coMain:!main&&co};
 }
 function bout(b,event){
  const countries=Array.isArray(b.countries)?b.countries:[];
  const f=Array.isArray(b.fighters)?b.fighters:[];
  const first=f[0]||'Fighter TBC',second=f[1]||'Fighter TBC';
  const provisional=event.sourceStatus==='reported'||b.status==='reported';
  const position=featuredPosition(b,event),label=position.main?'MAIN EVENT':position.coMain?'CO-MAIN EVENT':'';
  const foundRounds=String(b.note||'').match(/\b(\d{1,2})\s*rounds?\b/i);
  const rounds=Number.isInteger(b.scheduledRounds)&&b.scheduledRounds>0?b.scheduledRounds:foundRounds?Number(foundRounds[1]):null;
  const roundText=rounds?'<span class="result-bout-rounds">'+rounds+' rounds</span>':'';
  return '<article class="result-bout result-bout-compact upcoming-bout'+(position.main?' is-main-event':'')+(position.coMain?' is-co-main-event':'')+'" aria-label="'+esc(first+' versus '+second)+'">'+
   '<div class="result-matchup">'+(label?'<span class="result-featured-bout-label">'+label+'</span>':'')+
   flag(countries[0],'left')+flag(countries[1],'right')+'<span class="result-matchup-vs-watermark" aria-hidden="true">VS</span>'+
   '<span class="upcoming-matchup-status">'+esc(provisional?'REPORTED':'SCHEDULED')+'</span>'+
   contender(first,false,fighterRecord(b,0),fighterLabels(b,0,first,event),event)+
   contender(second,true,fighterRecord(b,1),fighterLabels(b,1,second,event),event)+'</div>'+
   '<div class="result-bout-detail"><span class="result-bout-division">'+esc(b.division||'Weight class not confirmed')+'</span>'+roundText+'</div>'+
   (/^ufc/i.test(event.promotion||'')?'<span class="fp-ref" data-fp-ev="'+esc(event.id)+'" data-fp-bout="'+esc(b.id||'')+'" data-fp-names="'+esc(f.join('|'))+'"></span>':'')+'</article>';
 }
 /* MMA promotions for the Fights chips (owner, 24 Nov 2026: "All" first). Shared with results.js. */
 const PROMOTIONS={ufc:/\bufc\b|ultimate fighting championship/,one:/\bone\b|one championship/,pfl:/\bpfl\b|professional fighters league/,
  ksw:/\bksw\b/,rizin:/\brizin\b/,cw:/cage warriors|\bcw\b/};
 window.BEFNPromotions=PROMOTIONS;
 const groups=[['main','Main Card'],['prelims','Prelims'],['early','Early Prelims'],['undercard','Undercard / order TBC'],['announced','Announced / order TBC']];

 function heroWhen(e){
  const date=window.FightTime.instant(e.startAt);
  return '<span class="upcoming-hero-date">'+esc(date?window.FightTime.localDate(e.startAt):fmtDate(e.date))+'</span>'+
   '<span class="upcoming-hero-clock">'+(date?esc(window.FightTime.localClock(e.startAt)):'')+'</span>';
 }
 function heroFighters(e){
  const main=e.bouts.find(b=>b.section==='main')||e.bouts[0];
  const names=(main?.fighters||[]).slice(0,2);
  const options=names.map(name=>{
   const custom=e.fighterFallback;
   const fallback=custom?.name===name&&/^https:\/\//i.test(custom.url||'')?custom.url:'';
   return {name,src:sourcePhoto(name)||fallback};
  }).filter(f=>f.src);
  const first=options[0]||{name:names[0]||'Main event',src:''};
  return '<span class="upcoming-hero-fighter-slot upcoming-hero-fighter-slot-single">'+
   '<span class="upcoming-hero-fighter-initials" aria-hidden="true">'+esc(initials(first.name))+'</span>'+
   (first.src?'<img class="upcoming-hero-fighter" src="'+href(first.src)+'" data-upcoming-fighter-options="'+esc(JSON.stringify(options))+'" data-upcoming-fighter-index="0" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">':'')+
   '<span class="upcoming-hero-fighter-name">'+esc(first.name)+'</span></span>';
 }
 /* No poster: both main-event fighters (owner, 24 Nov 2026) as their standard cut-outs at 192x240 (owner decision 7,
    1 Dec 2026; assets/cutout-std.js). A fighter without one leaves the space empty: no photo, no initials. */
 function heroPair(e){
  const main=e.bouts.find(b=>b.section==='main')||e.bouts[0],S=window.BEFNCutoutStd;
  return (main?.fighters||[]).slice(0,2).map((name,i)=>{
   const k=String(name||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[łŁ]/g,'l').replace(/[øØ]/g,'o').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
   const c=cutouts[k],box=/box/i.test(String(e.sport||''))&&S&&S.has('boxing',k);
   const src=box?S.url('boxing',k,'l'):c&&c.ok===true&&S?S.url(S.setOf(c.dir),k,'l'):'';
   return (i?'<span class="fxc-vs" aria-hidden="true">vs</span>':'')+'<span class="upcoming-hero-fighter-slot fxc-side is-std">'+
    (src?'<img class="befn-std befn-std-m" src="'+esc(src)+'" alt="" width="192" height="240" loading="lazy" decoding="async" onerror="this.remove()">':boxPhoto(name,e,'m'))+
    '<span class="upcoming-hero-fighter-name">'+esc(name)+'</span></span>';
  }).join('');
 }
 /* Prefer a full-size original from FIGHTMAG's WordPress feed, retaining the
    sourced thumbnail as an automatic fallback when the original is unavailable. */
 function posterUrls(url){
  if(!/^https:\/\//i.test(url||''))return {primary:'',backup:''};
  const original=String(url);
  try{
   const u=new URL(original);
   if(u.hostname==='schedule.fightmag.com'&&u.pathname.includes('/wp-content/uploads/')){
    const path=u.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.(?:jpe?g|png|webp)$)/i,'');
    if(path!==u.pathname){u.pathname=path;return {primary:u.href,backup:original}}
   }
  }catch{}
  return {primary:original,backup:''};
 }

 /* Prefer portrait event art; keep sourced landscape artwork, then fighter photos.
    Validate the candidate's actual dimensions after it loads. */
 function posterCandidates(e){
  const items=[],seen=new Set();
  // BEFN-hosted copy of the official poster first (scripts/cache-event-posters.py).
  const own=(window.BEFNLocalPosters||{})[e.id]?.portrait?.url;
  if(own){items.push({url:own,kind:'portrait'});seen.add(own)}
  for(const candidate of [e.posterPortrait?.url,e.posterList?.url]){
   if(typeof candidate==='string'&&/^https:\/\//i.test(candidate)&&!seen.has(candidate)){
    items.push({url:candidate,kind:'portrait'});seen.add(candidate);
   }
  }
  // Official landscape key art BEFN holds comes after any portrait or square poster; it is shown
  // whole, at its own shape (owner, 24 Nov 2026: posters first, formatted correctly).
  const wide=(window.BEFNLocalPosters||{})[e.id]?.landscape?.url;
  if(wide&&!seen.has(wide))items.push({url:wide,kind:'landscape'});
  return items;
 }
 // Only convert explicit source times. No guessed ring-walk or unverified start hours.
 function etInstant(date,hour,minute){
  const want=Date.UTC(+date.slice(0,4),+date.slice(5,7)-1,+date.slice(8),hour,minute);
  let current=want;
  try{
   for(let tries=0;tries<3;tries++){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hourCycle:'h23',
     year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).formatToParts(new Date(current)).map(x=>[x.type,x.value]));
    current+=want-Date.UTC(+parts.year,+parts.month-1,+parts.day,+parts.hour,+parts.minute);
   }
   return new Date(current);
  }catch{return null}
 }
 /* Official segment starts read from the UFC event page by scripts/refresh-upcoming-cards.py. */
 function segmentInstant(e,part){
  const s=Array.isArray(e.segments)?e.segments.find(x=>x&&x.section===part):null;
  return s?window.FightTime.instant(s.startAt):null;
 }
 /* Where each part of a UFC card is shown in Australia, from UFC's own guide (checked 1 Dec 2026, page dated
    15 Jan 2026): numbered main cards are PPV on Main Event (Foxtel, Kayo); numbered prelims are on Paramount+
    and Network 10; Fight Night main cards and prelims are on Paramount+; every early prelims is on Paramount+
    and UFC Fight Pass. Other promotions get no channel line until a source like this exists for them. */
 const AU_WATCH_SOURCE='https://www.ufc.com/news/how-to-watch-ufc-in-australia-2026';
 const AU_WATCH={
  numbered:{main:'Main Event PPV (Foxtel, Kayo)',prelims:'Paramount+ · Network 10',early:'Paramount+ · UFC Fight Pass'},
  fightNight:{main:'Paramount+',prelims:'Paramount+',early:'Paramount+ · UFC Fight Pass'}
 };
 function auChannels(e,part){
  if(!/^ufc$/i.test(String(e.promotion||'').trim()))return '';
  const numbered=/^UFC\s+\d+\b/i.test(String(e.title||'').trim());
  return AU_WATCH[numbered?'numbered':'fightNight'][part]||'';
 }
 function watchStrip(e){
  if(!/^ufc$/i.test(String(e.promotion||'').trim()))return '';
  const parts=[['main','Main card'],['prelims','Prelims'],['early','Early prelims']].filter(([key])=>
   segmentInstant(e,key)||e.bouts.some(b=>b.section===key));
  if(!parts.length)return '';
  const clock=d=>startClock(e,d,false);
  const rows=parts.map(([key,label])=>{
   const at=segmentInstant(e,key)||(key==='main'?publishedInstant(e):key==='prelims'?publishedInstant(e,'prelims'):null);
   return '<li class="upcoming-watch-row'+(key==='main'?' is-main':'')+'"><span class="upcoming-watch-part">'+esc(label)+'</span>'+
    (at?'<strong class="upcoming-watch-time">'+esc(clock(at))+'</strong>':'')+
    '<span class="upcoming-watch-channel">'+esc(auChannels(e,key))+'</span></li>';
  }).join('');
  return '<div class="upcoming-watch" aria-label="Where to watch in Australia"><div class="upcoming-watch-head"><strong>Watch in Australia</strong>'+
   (zoneLabel(e)?'<span class="upcoming-watch-zone">'+esc(zoneLabel(e))+'</span>':'')+
   '<a href="'+href(AU_WATCH_SOURCE)+'" target="_blank" rel="noopener">UFC guide</a></div><ul class="upcoming-watch-list">'+rows+'</ul></div>';
 }
 function publishedInstant(e,part='main'){
  const official=segmentInstant(e,part);
  if(official)return official;
  const verified=window.FightTime.instant(e.startAt);
  if(verified&&part!=='prelims')return verified;
  const text=String(e.startLabel||'');
  const isPrelim=part==='prelims';
  const gulf=text.match(isPrelim?/prelims(?:\s+from)?\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)\s*GST/i:/main card\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)\s*GST/i);
  const hour=m=>(+m[1]%12)+(m[3].toLowerCase()==='pm'?12:0);
  if(gulf)return new Date(e.date+'T'+String(hour(gulf)).padStart(2,'0')+':'+(gulf[2]||'00')+':00+04:00');
  if(isPrelim){
    const east=text.match(/prelims(?:\s+from)?\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)\s*(?:US\s*)?(?:Eastern|ET)\b/i);
    return east?etInstant(e.date,hour(east),+(east[2]||0)):null;
   }
  const et=text.match(/^(?:main card|broadcast|wynn records network broadcast)\s*(?:from\s*)?(\d{1,2})(?::(\d\d))?\s*(am|pm)\s*(?:US\s*)?(?:Eastern|ET)\b/i);
  return et?etInstant(e.date,hour(et),+(et[2]||0)):null;
 }
 /* Each fact once (owner, 10 Dec 2026): the card's kicker already names the reader's day of the
    main card, so a start on that same day shows the clock alone, and the zone is named once
    (after the main card in the header, beside "Watch in Australia" in the box). A start on
    another local day still names its day. */
 function startClock(e,d,withZone){
  const day=window.FightTime.dayKey(d)!==auDay(e)?d.toLocaleDateString(window.FightTime.locale,{weekday:'short',day:'numeric',month:'short'})+', ':'';
  const full=window.FightTime.localClock(d.toISOString()),zone=zoneLabel(e);
  return day+(withZone||!zone||!full.endsWith(' '+zone)?full:full.slice(0,-zone.length-1));
 }
 function zoneLabel(e){
  const main=publishedInstant(e);
  if(!main)return '';
  const plain=main.toLocaleTimeString(window.FightTime.locale,{hour:'numeric',minute:'2-digit'}),full=window.FightTime.localClock(main.toISOString());
  return full.startsWith(plain+' ')?full.slice(plain.length+1):'';
 }
 function auDay(e){
  const date=publishedInstant(e);
  return date?window.FightTime.dayKey(date):e.date;
 }
 function rowTimes(e){
  const main=publishedInstant(e),prelims=publishedInstant(e,'prelims');
  if(!main)return '';
  const label=segmentInstant(e,'main')||/main\s*card/i.test(e.startLabel||'')?'Main card':/broadcast/i.test(e.startLabel||'')?'Broadcast':'Event start';
  // Once open, "Watch in Australia" lists every start, so only the countdown stays up here (fights-page.css).
  return (prelims?'<span class="upcoming-hero-start">Prelims <strong>'+esc(startClock(e,prelims,false))+'</strong></span><span class="upcoming-dot upcoming-hero-start">·</span>':'')+
   '<span class="upcoming-hero-start">'+label+' <strong>'+esc(startClock(e,main,true))+'</strong></span>'+
   '<span class="upcoming-time-countdown'+(window.FightTime.startReached(main.toISOString())?' is-reached':'')+'" data-upcoming-start="'+esc(main.toISOString())+'">'+esc(window.FightTime.relative(main.toISOString()))+'</span>';
 }
 // Latest three headlines that name a fighter on this card (exact or close spelling only; see related-news.js).
 function relatedNewsHTML(e){
  const rn=window.BEFNRelatedNews;if(!rn||!Array.isArray(newsStories))return '';
  const names=e.bouts.flatMap(b=>Array.isArray(b.fighters)?b.fighters:[]);
  return rn.relatedHTML(rn.relatedNews(newsStories,names,3),{esc,safeURL:href},{showNames:true,when:iso=>new Date(iso).toLocaleDateString('en-AU',{day:'numeric',month:'short'})});
 }
 /* Source and "last checked" stamp (owner decision 2, quick win 5, 1 Dec 2026). The time is the
    refresher's last successful read of the event's source page (sourceLastCheckedAt), in the
    reader's time zone; a card never read automatically shows its editorial verifiedAt date. */
 const SOURCE_NAMES={'ufc.com':'UFC.com','onefc.com':'ONE Championship','kswmma.com':'KSW','boxxer.com':'BOXXER',
  'matchroomboxing.com':'Matchroom','premierboxingchampions.com':'PBC','salitapromotions.com':'Salita Promotions',
  'netflix.com':'Netflix','boxingscene.com':'BoxingScene','chasecenter.com':'Chase Center','espn.com':'ESPN',
  'ufcalendar.com':'UFCalendar','en.wikipedia.org':'Wikipedia','pflmma.com':'PFL','danrafael.substack.com':'Dan Rafael','boxerbook.com':'Boxerbook'};
 const sourceHost=u=>{try{const x=new URL(u);return x.protocol==='https:'?x.hostname.replace(/^www\./,''):''}catch{return ''}};
 function stampTime(iso){
  const d=new Date(iso);if(!Number.isFinite(d.getTime()))return '';
  return d.toLocaleDateString(window.FightTime.locale,{day:'numeric',month:'short'})+', '+window.FightTime.localClock(d.toISOString());
 }
 function sourceLine(e){
  const own=sourceHost(e.source);if(!own)return '';
  const others=new Set(e.bouts.map(b=>sourceHost(b.source)).filter(h=>h&&h!==own)).size;
  const checked=e.sourceLastCheckedAt?stampTime(e.sourceLastCheckedAt):'';
  const verified=!checked&&/^\d{4}-\d\d-\d\d$/.test(e.verifiedAt||'')?new Date(e.verifiedAt+'T12:00:00Z').toLocaleDateString(window.FightTime.locale,{day:'numeric',month:'short',timeZone:'UTC'}):'';
  return '<p class="upcoming-source">Card from <a href="'+href(e.source)+'" target="_blank" rel="noopener">'+esc(SOURCE_NAMES[own]||own)+'</a>'+
   (others?' + '+others+' more source'+(others>1?'s':''):'')+
   /* Boxerbook's terms: credit with a link wherever its data shows. */
   (own!=='boxerbook.com'&&e.bouts.some(b=>sourceHost(b.source)==='boxerbook.com')?' · data from <a href="https://boxerbook.com" target="_blank" rel="noopener">Boxerbook</a>':'')+
   (checked?' · checked '+esc(checked):verified?' · verified '+esc(verified):'')+'</p>';
 }
 /* Reasons for fights taken off a card (owner, 1 Dec 2026): an editorial list, data/removed-bout-reasons.json,
    one record per pairing with a linked, dated news report. A reason shows only when the record matches a
    pairing already in the box and passes the same checks as scripts/validate-removed-bout-reasons.mjs. */
 const realDay=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
 function validReason(r){
  if(!r||!Array.isArray(r.fighters)||r.fighters.length!==2||!r.fighters.every(x=>typeof x==='string'&&x.trim()))return false;
  if(typeof r.reason!=='string'||r.reason.trim().length<8||r.reason.length>160||/["“”«»<>\n]/.test(r.reason))return false;
  if(typeof r.sourceName!=='string'||!r.sourceName.trim()||r.sourceName.length>40)return false;
  try{if(new URL(r.sourceUrl).protocol!=='https:')return false}catch{return false}
  return realDay(r.reportedAt)&&r.reportedAt<=new Date().toISOString().slice(0,10);
 }
 function reasonFor(id,key){
  const list=reasons&&reasons.schema===1&&reasons.events&&reasons.events[id]&&reasons.events[id].removedBouts;
  return Array.isArray(list)?list.find(r=>validReason(r)&&matchup(r)===key)||null:null;
 }
 function reportDay(s){
  const d=new Date(s+'T12:00:00Z'),opts={day:'numeric',month:'short',timeZone:'UTC'};
  if(String(d.getUTCFullYear())!==localDate().slice(0,4))opts.year='numeric';
  return d.toLocaleDateString('en-AU',opts);
 }
 /* Cancelled fights (quick win 5): only pairings UFCalendar marks "cancelled" on a card that matches
    a verified BEFN card (attachCancellations). The feed holds no reason; one shows only from the editorial list above. A pairing
    now listed on another card says so; a fighter still on this card shows the new opponent. */
 function cancelledHTML(e){
  if(!Array.isArray(e.cancelled)||!e.cancelled.length)return '';
  const nm=n=>'<span class="befn-nm">'+esc(n)+'</span>';
  const rows=e.cancelled.map(c=>{
   const key=matchup(c),notes=[];
   const moved=(feed?.events||[]).find(x=>x.id!==e.id&&Array.isArray(x.bouts)&&x.bouts.some(b=>matchup(b)===key));
   if(moved)notes.push('Now on '+esc((globalThis.BEFNEventTitle||(x=>x))(moved.title))+', '+esc(new Date(moved.date+'T12:00:00Z').toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'})));
   else for(const f of c.fighters){
    const n=normalizeFighter(f),b=e.bouts.find(b=>Array.isArray(b.fighters)&&b.fighters.some(x=>normalizeFighter(x)===n));
    const opp=b&&b.fighters.find(x=>normalizeFighter(x)!==n);
    if(opp)notes.push(nm(f)+' now faces '+nm(opp));
   }
   const why=reasonFor(e.id,key);
   return '<li><s>'+nm(c.fighters[0])+' vs '+nm(c.fighters[1])+'</s>'+(notes.length?'<span>'+notes.join(' · ')+'</span>':'')+
    (why?'<span class="upcoming-cancelled-why">'+esc(why.reason)+' — <a href="'+href(why.sourceUrl)+'" target="_blank" rel="noopener">'+esc(why.sourceName)+', '+esc(reportDay(why.reportedAt))+'</a></span>':'')+'</li>';
  }).join('');
  return '<div class="upcoming-cancelled"><strong class="upcoming-cancelled-head">Off this card</strong><ul>'+rows+'</ul>'+
   '<p class="upcoming-source">Source: <a href="'+href(e.cancelledSource)+'" target="_blank" rel="noopener">UFCalendar</a></p></div>';
 }
 function eventCard(e){
  const sections=groups.map(([key,label])=>({key,label,rows:e.bouts.filter(b=>b.section===key)})).filter(g=>g.rows.length);
  // Show the actual fight-card sections only; Main Card is first by default.
  const choices=sections;
  const selected=choices.find(g=>g.key===active.get(e.id))||choices[0];
  const tabs=choices.length>1?'<div class="result-card-tabs upcoming-tabs befn-seg" role="group" aria-label="'+esc((globalThis.BEFNEventTitle||(x=>x))(e.title))+' sections">'+choices.map(g=>
   '<button type="button" class="result-card-tab befn-seg-btn'+(g.key===selected.key?' is-active':'')+'" data-upcoming-tab="'+esc(e.id)+'" data-upcoming-section="'+esc(g.key)+'" aria-controls="upcoming-'+esc(e.id)+'-'+g.key+'" aria-pressed="'+String(g.key===selected.key)+'"><span class="befn-seg-label">'+esc(g.label)+'</span><small class="befn-seg-n">'+g.rows.length+'</small></button>').join('')+'</div>':
   '<div class="upcoming-single-section">'+esc(selected?.label||'Announced bouts')+'</div>';
  const panels=sections.map(g=>'<div id="upcoming-'+esc(e.id)+'-'+esc(g.key)+'" class="result-bouts upcoming-fights" data-upcoming-panel="'+esc(g.key)+'" role="list" aria-label="'+esc(g.label)+'" '+(g.key===selected.key?'':'hidden')+'>'+g.rows.map(b=>'<div role="listitem">'+bout(b,e)+'</div>').join('')+'</div>').join('');
  const artCandidates=posterCandidates(e),first=artCandidates[0],art=first?(/^assets\//.test(first.url)?esc(first.url):href(first.url)):'';
  const known=(window.BEFNLocalPosters||{})[e.id]?.[first?.kind==='landscape'?'landscape':'portrait'];
  const ratio=known&&known.width&&known.height&&first&&known.url===first.url?' style="--poster-ratio:'+known.width+' / '+known.height+'"':'';
  const media='<span class="upcoming-hero-media fxc-media"'+ratio+' aria-hidden="true"><span class="upcoming-hero-fallback fxc-pair">'+heroPair(e)+'</span>'+
   (first?'<img class="upcoming-hero-poster" src="'+art+'" data-upcoming-poster-candidates="'+esc(JSON.stringify(artCandidates))+'" data-upcoming-poster-index="0" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">':'')+'</span>';
  const main=e.bouts.find(b=>b.section==='main')||e.bouts[0]||{};
  const note=String(main.note||'').split('·')[0].trim();
  const showNote=note&&!/tbc|pending|awaiting|reported|^main event$|headline|confirmed/i.test(note);
  const titleFight=/title|championship/i.test(main.note||'')&&!/eliminator/i.test(main.note||'');
  const records=Array.isArray(main.records)&&main.records.some(Boolean)?(main.records.map(r=>r?String(r).split(' (')[0]:'record n/a').join(' · ')):'';
  const day=new Date(auDay(e)+'T12:00:00Z').toLocaleDateString('en-AU',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});   // the reader's day of the main card, as the countdown (owner, 3 Dec 2026)
  const n=Math.round((Date.parse(auDay(e)+'T00:00:00Z')-Date.parse(localDate()+'T00:00:00Z'))/86400000);
  const summary='<summary class="upcoming-event-summary upcoming-hero upcoming-schedule-row fxc-head'+(art?' has-poster':' is-artwork-missing')+'">'+media+
   '<span class="fxc-days">'+(n<=0?'Today':n===1?'Tomorrow':n+'d')+'</span>'+(titleFight?'<span class="fxc-belt">Title fight</span>':'')+
   '<span class="upcoming-hero-content fxc-body"><span class="upcoming-row-kicker">'+esc(day)+' · '+esc(e.promotion)+(window.BEFNSport?.get()==='all'&&String(e.promotion).toLowerCase()!==String(e.sport).toLowerCase()?' · '+esc(e.sport==='mma'?'MMA':'BOXING'):'')+'</span>'+
   '<strong class="upcoming-hero-title">'+esc((globalThis.BEFNEventTitle||(x=>x))(e.title))+'</strong>'+
   '<span class="fxc-line">'+esc([main.division,showNote?note:''].filter(Boolean).join(' · '))+'</span>'+
   (records?'<span class="fxc-records">'+esc(records)+'</span>':'')+
   '<span class="upcoming-hero-times">'+rowTimes(e)+'</span>'+
   '<span class="upcoming-hero-location">'+esc(e.location||'Venue TBC')+'</span>'+
   (e.sourceStatus==='reported'?'<span class="upcoming-row-provisional">Reported · UFC confirmation pending</span>':'')+
   '<span class="fxc-more">Full card · '+e.bouts.length+(e.bouts.length===1?' bout':' bouts')+' <span class="upcoming-row-chevron" aria-hidden="true">'+(window.BEFNChevron||'⌄')+'</span></span></span></summary>';
  // The compact header shows the main start. When expanded, a UFC card opens with
  // "Watch in Australia" (each segment's start and Australian channel, owner decision
  // 1 Dec 2026), then the card itself, without long editorial notes. Source URLs
  // remain in the underlying JSON; only the UFC viewing guide is linked.
  return '<details class="result-event upcoming-event" data-upcoming-card="'+esc(e.id)+'" data-befn-sport="'+esc(e.sport)+'" '+(opened.has(e.id)?'open':'')+'>'+summary+
   '<div class="upcoming-expanded">'+watchStrip(e)+sourceLine(e)+'<div class="upcoming-card-bar"><strong>Fight card</strong></div>'+tabs+panels+cancelledHTML(e)+relatedNewsHTML(e)+'</div></details>';
 }
 /* Warn when neither boxing schedule has been read for three days (owner, 31 Dec 2026). lastCheckedAt only says the job ran. */
 const BOXING_STALE_MS=3*86400000;
 function boxingStale(sport){
  if(sport!=='boxing'&&sport!=='all')return '';
  const read=Math.max(...[feed.scheduleLastCheckedAt,feed.secondScheduleLastCheckedAt].map(x=>Date.parse(x)||0));
  if(!read||Date.now()-read<BOXING_STALE_MS)return '';
  return '<p class="upcoming-feed-warning" role="status">Boxing cards last checked '+esc(new Date(read).toLocaleDateString(window.FightTime.locale,{day:'numeric',month:'short'}))+'. Later changes may be missing.</p>';
 }
 function listingRaw(sport){
  if(!feed)return '<div class="upcoming-loading" role="status">'+(error?'Upcoming card feed unavailable. Please reload to try again.':'Loading announced fight cards…')+'</div>';
  const today=localDate(),recent=window.FightTime.dayKey(new Date(Date.now()-2*86400000));
  const query=String(window.BEFNFightsUI?.query||'').trim().toLowerCase();
  const filter=window.BEFNMMAFilter;
  const promo=window.BEFNFightsUI?.promotion||(filter?filter.DEFAULT:'all');
  const events=feed.events.filter(e=>{
   if((sport!=='all'&&e.sport!==sport)||!Array.isArray(e.bouts)||!e.bouts.length)return false;
   if(sport==='mma'){
    const name=String(e.promotion||'').toLowerCase();
    /* UFC | Elsewhere (assets/mma-filter.js). */
    if(filter?!filter.match(promo,name,e.bouts.flatMap(b=>b.fighters||[])):(promo!=='all'&&!PROMOTIONS[promo]?.test(name)))return false;
   }
   if(query&&!String([e.title,e.promotion,e.location,...e.bouts.flatMap(b=>b.fighters||[])].join(' ')).toLowerCase().includes(query))return false;
   const t=publishedInstant(e);
   return t?t.getTime()>Date.now()-36*3600000:e.date>=recent;
  }).sort((a,b)=>auDay(a).localeCompare(auDay(b))||a.title.localeCompare(b.title));
  /* The headline fight leads (the Overview's rule, owner's headline list first), then the cards by week. */
  const lead=(sport==='boxing'||sport==='mma')&&!query&&window.BEFNSportOverview?window.BEFNSportOverview.bigUpcoming(events,sport,featured,Date.now()):null;
  const rest=events.filter(e=>e!==lead);
  const daysOut=e=>Math.round((Date.parse(auDay(e)+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000);
  function section(label,items,cls){
   if(!items.length)return '';
   return '<section class="upcoming-list-group'+(cls?' '+cls:'')+'"><h3 class="upcoming-list-heading">'+esc(label)+'</h3><div class="fxc-grid">'+items.map(eventCard).join('')+'</div></section>';
  }
  return '<div class="upcoming-schedule" id="fxc-schedule">'+
   (error?'<p class="upcoming-feed-warning">Latest refresh failed; showing saved listings.</p>':'')+boxingStale(sport)+
   (lead?section('Headline fight',[lead],'fxc-feature'):'')+
   section('This week',rest.filter(e=>daysOut(e)<=7))+
   section('Next week',rest.filter(e=>daysOut(e)>7&&daysOut(e)<=14))+
   section('Later',rest.filter(e=>daysOut(e)>14))+
   (events.length?'':'<p class="upcoming-empty">No upcoming fight cards confirmed in this category.</p>')+
   '<details class="compact-note"><summary>Schedule and timing notes</summary><p>Exact published start times display in your local time zone. Date-only events retain venue dates; matchups and bout order can change. Records are shown when verified. Reviewed: '+esc(feed.reviewedAt||'not confirmed')+'.</p></details></div>';
 }
 /* Portrait fallback: verify Wikimedia page title before using a thumbnail. */
 const portraitQueries=new Map(),portraitQueue=[],portraitTried=new Set();
 let portraitConcurrent=0;
 const normalName=name=>String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+\([^)]*\)$/,'').trim();
 function wikiPortrait(name){
  const key=normalName(name);
  if(portraitQueries.has(key))return portraitQueries.get(key);
  const query=(async()=>{
   try{
    const url='https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages&pithumbsize=240&titles='+encodeURIComponent(name);
    const response=await fetch(url,{mode:'cors'});
    if(!response.ok)return '';
    const page=Object.values((await response.json()).query?.pages||{})[0];
    if(!page||page.missing!==undefined||normalName(page.title)!==key)return '';
    const photo=page.thumbnail?.source||'';
    return /^https:\/\//.test(photo)?photo:'';
   }catch{return ''}
  })();
  portraitQueries.set(key,query);
  return query;
 }
 function hydratePortraits(){
  if(!document.querySelectorAll)return;
  document.querySelectorAll('.upcoming-event[open] .upcoming-photo[data-upcoming-photo-name]').forEach(el=>{
   if(el.querySelector('img:not([hidden])'))return;
   const name=el.dataset.upcomingPhotoName;
   const key=normalName(name);
   if(!name||portraitTried.has(key))return;
   portraitTried.add(key);portraitQueue.push({name,key});
  });
  function pump(){
   while(portraitConcurrent<3&&portraitQueue.length){
    const item=portraitQueue.shift();portraitConcurrent++;
    wikiPortrait(item.name).then(src=>{
     if(!src)return;
     document.querySelectorAll('.upcoming-photo[data-upcoming-photo-name]').forEach(el=>{
      if(normalName(el.dataset.upcomingPhotoName)!==item.key||el.querySelector('img:not([hidden])'))return;
      const img=document.createElement('img');
      img.alt='Photograph of '+item.name;img.loading='lazy';img.referrerPolicy='no-referrer';img.decoding='async';img.src=src;
      img.onload=()=>{const label=el.querySelector('.result-photo-missing');if(label)label.hidden=true};
      img.onerror=()=>{img.remove();const label=el.querySelector('.result-photo-missing');if(label)label.hidden=false};
      el.prepend(img);
     });
    }).catch(()=>{}).finally(()=>{portraitConcurrent--;pump()});
   }
  }
  pump();
 }
 function listing(sport){return listingRaw(sport)}
 function render(sport){const markup='<div id="upcoming-cards-root" data-local-day="'+localDate()+'" data-upcoming-sport="'+esc(sport)+'">'+listing(sport)+'</div>';if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{hydratePortraits();reconcileHeroImages()});return markup}
 function refreshCountdowns(){
  document.querySelectorAll('.upcoming-time-countdown[data-upcoming-start]').forEach(el=>{
   const next=window.FightTime.relative(el.dataset.upcomingStart);
   if(el.textContent!==next)el.textContent=next;
   const reached=window.FightTime.startReached(el.dataset.upcomingStart);
   el.classList.toggle('is-reached',reached);
   if(reached&&!el.dataset.recheckedAtStart){
    el.dataset.recheckedAtStart='1';
    if(Date.now()-lastCheck>30000)load();
   }
  });
  const root=document.getElementById('upcoming-cards-root');
  if(root&&root.dataset.localDay!==localDate()){root.dataset.localDay=localDate();update()}
 }
 function update(){
  const root=document.getElementById('upcoming-cards-root');
  if(!root)return;
  root.innerHTML=listing(root.dataset.upcomingSport||'mma');root.dataset.localDay=localDate();
  hydratePortraits();reconcileHeroImages();
 }
 function valid(d){return d&&Array.isArray(d.events)&&d.events.every(e=>typeof e.id==='string'&&typeof e.date==='string'&&typeof e.title==='string'&&Array.isArray(e.bouts)&&e.bouts.every(b=>Array.isArray(b.fighters)&&b.fighters.length===2));}
 function normalizeFighter(x){return String(x||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'')}
 function matchup(b){return Array.isArray(b?.fighters)?b.fighters.map(normalizeFighter).sort().join(':'):''}
 function mergeUfcResearch(source,external){
  if(!valid(source)||!external||external.schema!==1||!external.events||typeof external.events!=='object')return source;
  const merged={...source,events:source.events.map(e=>({...e,bouts:e.bouts.map(b=>({...b}))}))};
  const upcoming=Object.values(external.events).filter(e=>
   e&&e.org==='ufc'&&e.status!=='completed'&&Array.isArray(e.bouts)&&e.bouts.length>=2&&typeof e.date==='string')
   .map(e=>({...e,bouts:e.bouts.filter(b=>b&&b.status!=='cancelled').map(b=>({
     ...b,fighters:[b.a,b.b],isMain:b.main,isTitle:b.titleFight
   }))}));
  const today=new Date().toISOString().slice(0,10);
  for(const remote of upcoming){
   if(remote.date<today||remote.date>new Date(Date.now()+120*86400000).toISOString().slice(0,10))continue;
   const options=merged.events.filter(e=>e.sport==='mma'&&String(e.promotion).toLowerCase()==='ufc'
      &&Math.abs(Date.parse(e.date+'T12:00:00Z')-Date.parse(remote.date+'T12:00:00Z'))<=86400000);
   const score=e=>{
     const all=new Set(e.bouts.map(matchup));
     return remote.bouts.filter(b=>all.has(matchup(b))).length;
   };
   options.sort((a,b)=>score(b)-score(a));
   const existing=options.find(e=>score(e)>=2);
   if(existing){
    // Editorially verified fight cards are authoritative. Supplemental
    // research can enrich matching bouts, never insert stale replacements.
    for(const bout of remote.bouts){
     if(!Array.isArray(bout.fighters)||bout.fighters.length!==2||!bout.fighters.every(Boolean))continue;
     const matched=existing.bouts.find(b=>matchup(b)===matchup(bout));
     if(matched){
       // Keep official card section placement over supplemental research.
       if(!matched.division&&bout.division)matched.division=bout.division;
       if(!matched.note&&bout.isTitle)matched.note='Title fight';
       continue;
     }
     // New pairings require official confirmation before publication.
     // Otherwise a cancelled fight can be re-added after editorial removal.
     continue;
    }
    continue;
   }
   // A genuinely new UFC event must have a reliable dated fight card and main event.
   if(remote.bouts.length<3||!remote.bouts.some(b=>b.isMain))continue;
   if(options.length)continue; // Never duplicate an existing UFC event with uncertain matching.
   merged.events.push({id:'ufcalendar-'+remote.id,date:remote.date,sport:'mma',promotion:'UFC',title:remote.title,
    location:remote.location||'',source:'https://www.ufcalendar.com/events/'+encodeURIComponent(remote.slug),
    startAt:remote.mainAt||remote.startAt,bouts:remote.bouts.filter(b=>b.fighters?.length===2).map(b=>({
      id:'ufcalendar-'+b.id,section:['main','prelims','early'].includes(b.section)?b.section:'other',
      fighters:b.fighters,division:b.division||'',note:b.isTitle?'Title fight':'',
      source:'https://www.ufcalendar.com/events/'+encodeURIComponent(remote.slug)}))});
  }
  return merged;
 }
 // UFCalendar lists pairings taken off a card as status "cancelled". Attach them to the one verified
 // BEFN card they belong to (same promotion, date within a day, at least two live pairings in common),
 // leaving out placeholder names, pairings still on BEFN's card and pairings rebooked on the same card.
 const CANCEL_ORGS={ufc:/^ufc$/i,pfl:/^pfl$/i};
 const placeholderName=n=>!String(n||'').trim()||/^(tba|tbd)\b/i.test(String(n).trim());
 function attachCancellations(source,external){
  if(!valid(source)||!external||external.schema!==1||!external.events||typeof external.events!=='object')return source;
  const out={...source,events:source.events.map(e=>{const x={...e};delete x.cancelled;delete x.cancelledSource;return x})};
  for(const remote of Object.values(external.events)){
   const org=remote&&CANCEL_ORGS[remote.org];
   if(!org||remote.status==='completed'||!Array.isArray(remote.bouts)||typeof remote.date!=='string'||typeof remote.slug!=='string')continue;
   const gone=remote.bouts.filter(b=>b&&b.status==='cancelled'&&!placeholderName(b.a)&&!placeholderName(b.b));
   if(!gone.length)continue;
   const live=new Set(remote.bouts.filter(b=>b&&b.status!=='cancelled').map(b=>matchup({fighters:[b.a,b.b]})));
   const day=Date.parse(remote.date+'T12:00:00Z');
   const matches=out.events.filter(e=>e.sport==='mma'&&org.test(String(e.promotion||'').trim())&&
    Math.abs(Date.parse(e.date+'T12:00:00Z')-day)<=86400000&&e.bouts.filter(b=>live.has(matchup(b))).length>=2);
   if(matches.length!==1)continue;
   const e=matches[0],onCard=new Set(e.bouts.map(matchup)),seen=new Set();
   const list=gone.map(b=>({fighters:[b.a,b.b],division:b.division||''})).filter(c=>{
    const k=matchup(c);if(onCard.has(k)||live.has(k)||seen.has(k))return false;seen.add(k);return true});
   if(!list.length)continue;
   e.cancelled=list;e.cancelledSource='https://www.ufcalendar.com/events/'+encodeURIComponent(remote.slug);
  }
  return out;
 }
 async function load(){
  if(loading)return loading;
  loading=(async()=>{
   const json=u=>fetch(u).then(r=>r.ok?r.json():null).catch(()=>null);
   Promise.all([json('data/ufc-cutout-register.json'),json('data/boxing-cutout-register.json'),json('data/sport-overview-featured.json'),json('data/mma-cutout-register.json'),window.BEFNCutoutStd?window.BEFNCutoutStd.load():null]).then(([u,b,f,m])=>{
    const next={};
    /* PFL, ONE, KSW, RIZIN and Cage Warriors cut-outs (photo runner, 24 Nov 2026) sit in their own folder. */
    for(const [dir,reg] of [['ufc',u],['boxing',b],['mma',m]])for(const [k,v] of Object.entries(reg?.cutouts||{}))if(v)next[k]=next[k]&&next[k].dir!==dir?{ok:false}:{...v,dir};
    cutouts=next;featured=f;
    if(feed&&location.hash.startsWith('#fights')&&window.BEFNFightsUI?.view!=='results'){const root=document.getElementById('upcoming-cards-root');if(root)root.innerHTML=listing(root.dataset.upcomingSport||'all');}
   });
   try{
    // Shared with the rest of the page (assets/feed-cache.js); same check and same "newest" rule as before.
    const next=await (window.BEFNFeed?window.BEFNFeed.newest:(p,ok)=>fetch(p+'?t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>d&&(!ok||ok(d))?d:null).catch(()=>null))('data/upcoming-cards.json',valid,{timeoutMs:14000,stamp:d=>Date.parse(d.lastCheckedAt||d.reviewedAt)||0});
    if(!next)throw Error('No source available');
    let enriched=next;
    try{
      const bonus=await (window.BEFNFeed?window.BEFNFeed.local:p=>fetch(p,{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null))('data/ufcalendar-card-enhancements.json',{timeoutMs:9000});
      if(bonus)enriched=attachCancellations(mergeUfcResearch(next,bonus),bonus);
    }catch{}
    let reasonsChanged=false;
    try{
     const why=await (window.BEFNFeed?window.BEFNFeed.local:p=>fetch(p,{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null))('data/removed-bout-reasons.json',{timeoutMs:9000});
     if(why&&why.schema===1&&JSON.stringify(why)!==JSON.stringify(reasons)){reasons=why;reasonsChanged=true}
    }catch{}
    let newsChanged=false;
    try{
     const fresh=await (window.BEFNFeed?window.BEFNFeed.newest:(p,ok)=>fetch(p+'?t='+Date.now(),{cache:'no-store'}).then(r=>r.ok?r.json():null).then(d=>d&&(!ok||ok(d))?d:null).catch(()=>null))('data/news-live.json',d=>Array.isArray(d.articles),{timeoutMs:9000,stamp:d=>Date.parse(d.lastSuccessfulAt)||0});
     if(fresh&&JSON.stringify(fresh.articles)!==JSON.stringify(newsStories)){newsStories=fresh.articles;newsChanged=true}
    }catch{}
    if(!feed||JSON.stringify(feed)!==JSON.stringify(enriched)||newsChanged||reasonsChanged){feed=enriched;update()}
    error='';
   }catch{error='unavailable';if(!feed)update()}
   finally{lastCheck=Date.now();loading=null}
  })();
  return loading;
 }
 document.addEventListener('click',event=>{
  const button=event.target.closest?.('button[data-upcoming-tab]');
  if(!button)return;
  const card=button.closest('details[data-upcoming-card]');if(!card)return;
  const selected=button.dataset.upcomingSection;active.set(card.dataset.upcomingCard,selected);
  card.querySelectorAll('button[data-upcoming-tab]').forEach(b=>{const on=b.dataset.upcomingSection===selected;b.classList.toggle('is-active',on);b.setAttribute('aria-pressed',on?'true':'false')});
  card.querySelectorAll('[data-upcoming-panel]').forEach(panel=>{panel.hidden=panel.dataset.upcomingPanel!==selected});
 },false);
 document.addEventListener('toggle',event=>{
  const el=event.target;if(!el.matches?.('details[data-upcoming-card]'))return;
  if(el.open){opened.add(el.dataset.upcomingCard);hydratePortraits()}else opened.delete(el.dataset.upcomingCard);
 },true);


 function showPosterFallback(img){
  const hero=img.closest('.upcoming-hero');if(!hero)return;
  let candidates=[];
  try{candidates=JSON.parse(img.dataset.upcomingPosterCandidates||'[]')}catch{}
  const next=(Number(img.dataset.upcomingPosterIndex)||0)+1;
  hero.classList.remove('is-poster-ready','is-portrait-art');
  if(next<candidates.length){
   img.dataset.upcomingPosterIndex=String(next);
   img.hidden=false;
   img.src=candidates[next].url;
   return;
  }
  img.hidden=true;
  hero.classList.add('is-artwork-missing');
 }
 function posterReady(img){
  const hero=img.closest('.upcoming-hero'),media=img.closest('.upcoming-hero-media');
  if(!hero||!media)return;
  const w=img.naturalWidth,h=img.naturalHeight;
  let candidates=[];
  try{candidates=JSON.parse(img.dataset.upcomingPosterCandidates||'[]')}catch{}
  const active=candidates[Number(img.dataset.upcomingPosterIndex)||0];
  // Do not mislabel a landscape banner as a portrait poster. Move on to the
  // wider artwork, or the two-fighter fallback if no valid image remains.
  if(!w||!h||Math.min(w,h)<170||Math.max(w,h)<420||
     (active?.kind==='portrait'&&w/h>1.07)){showPosterFallback(img);return}
  media.style.setProperty('--poster-ratio',w+' / '+h);
  media.style.setProperty('--poster-native-width',w+'px');
  hero.classList.remove('is-artwork-missing');
  hero.classList.add('is-poster-ready');
  if(w/h<=0.91)hero.classList.add('is-portrait-art');
  else hero.classList.remove('is-portrait-art');
 }
 function fighterHeroFailed(img){
  const slot=img.closest('.upcoming-hero-fighter-slot');if(!slot)return;
  let options=[];
  try{options=JSON.parse(img.dataset.upcomingFighterOptions||'[]')}catch{}
  const next=(Number(img.dataset.upcomingFighterIndex)||0)+1;
  slot.classList.remove('has-photo');
  if(next<options.length){
   img.dataset.upcomingFighterIndex=String(next);
   const name=slot.querySelector?.('.upcoming-hero-fighter-name');
   const initialsNode=slot.querySelector?.('.upcoming-hero-fighter-initials');
   if(name)name.textContent=options[next].name;
   if(initialsNode)initialsNode.textContent=initials(options[next].name);
   img.hidden=false;img.src=options[next].src;return;
  }
  img.hidden=true;
 }
 function fighterHeroReady(img){
  const slot=img.closest('.upcoming-hero-fighter-slot');if(!slot)return;
  const w=img.naturalWidth,h=img.naturalHeight;
  if(Math.min(w,h)<95||w/h>1.8||w/h<0.34){fighterHeroFailed(img);return}
  img.hidden=false;slot.classList.add('has-photo');
 }
 function reconcileHeroImages(){
  document.querySelectorAll?.('.upcoming-hero-poster,.upcoming-hero-fighter').forEach(img=>{
   if(!img.complete)return;
   if(img.naturalWidth&&img.naturalHeight){
    if(img.matches('.upcoming-hero-poster'))posterReady(img);
    else fighterHeroReady(img);
   } // A deferred lazy image is not a failed image; wait for its load/error event.
  });
 }
 document.addEventListener('load',event=>{
  const img=event.target;
  if(img.matches?.('.upcoming-hero-poster')){posterReady(img);return}
  if(img.matches?.('.upcoming-hero-fighter')){fighterHeroReady(img);return}
  if(!img.matches?.('.upcoming-photo img'))return;
  const box=img.closest('.upcoming-photo');if(!box)return;
  if(img.naturalWidth<48||img.naturalHeight<48||img.naturalWidth/img.naturalHeight>1.9){
   img.hidden=true;
   const fallback=box.querySelector('.result-photo-missing');if(fallback)fallback.hidden=false;
   return;
  }
  img.classList.toggle('upcoming-photo-tall',img.naturalHeight/img.naturalWidth>1.7);
  const fallback=box.querySelector('.result-photo-missing');if(fallback)fallback.hidden=true;
 },true);
 document.addEventListener('error',event=>{
  const img=event.target;
  if(img.matches?.('.upcoming-hero-poster')){showPosterFallback(img);return}
  if(img.matches?.('.upcoming-hero-fighter')){fighterHeroFailed(img);return;}
  if(!img.matches?.('.upcoming-photo img'))return;
  img.hidden=true;const missing=img.parentElement.querySelector('.result-photo-missing');if(missing)missing.hidden=false;
  const el=img.parentElement,name=el?.dataset.upcomingPhotoName;
  if(name&&!portraitTried.has(normalName(name)))hydratePortraits();
 },true);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&location.hash.startsWith('#fights')&&window.BEFNFightsUI?.view==='upcoming'&&Date.now()-lastCheck>15*60*1000)load()});
 setInterval(()=>{if(!document.hidden&&location.hash.startsWith('#fights')&&window.BEFNFightsUI?.view==='upcoming')load()},15*60*1000);
 setInterval(()=>{if(!document.hidden&&location.hash.startsWith('#fights')&&window.BEFNFightsUI?.view==='upcoming')refreshCountdowns()},15000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshCountdowns()});
 load();
 return {render,load,valid,auDay};
})();
