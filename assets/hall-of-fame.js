/* UFC Hall of Fame (MMA), route #hall-of-fame (owner, 5 Dec 2026: "Both, two tiers"; first BEFN class approved as is).
 *
 * Data: data/ufc-hall-of-fame.json (scripts/build-ufc-hall-of-fame.py): the official UFC Hall of Fame by wing, and the
 * BEFN Greats class ranked by BEFN's career score with each fighter's points. Mounts into [data-befn-hall-of-fame],
 * which the router draws inside the Fighters area. Reuses the Fighters hub band, Men/Women-style toggle, standard
 * cut-outs (assets/cutout-std.js), the former-champion belt picture and the "How it's calculated" dropdown.
 */
(function(){
 "use strict";
 const DIV={"flyweight":"Flyweight","bantamweight":"Bantamweight","featherweight":"Featherweight","lightweight":"Lightweight",
  "welterweight":"Welterweight","middleweight":"Middleweight","light-heavyweight":"Light heavyweight","heavyweight":"Heavyweight",
  "womens-strawweight":"Women's strawweight","womens-flyweight":"Women's flyweight","womens-bantamweight":"Women's bantamweight",
  "womens-featherweight":"Women's featherweight"};
 const WINGS=[["modern","Modern wing","Fighters whose UFC careers began in the modern era"],
  ["pioneer","Pioneer wing","Fighters who built the sport in its early years"],
  ["fight","Fight wing","The greatest fights in UFC history"],
  ["contributor","Contributors","The people behind the scenes"]];
 const st={data:null,loading:false,tab:"befn",pick:null};
 const esc=v=>String(v==null?"":v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const url=slug=>"#fighter/ufc--"+encodeURIComponent(slug);
 const yr=d=>d?String(d).slice(0,4):"";
 // The site's retired marker, as on the boards and search: "r. 2020" = last UFC fight in 2020. The stats window opens at
 // UFC 28 (Nov 2000), so a first-fight year would be wrong for anyone who debuted before it.
 const era=e=>yr(e.lastFight)?"r. "+yr(e.lastFight):"";
 const n1=v=>Number(v).toFixed(1);
 const fmt=v=>Number(v).toLocaleString("en-AU");
 const dateText=d=>d?new Date(d+"T12:00:00Z").toLocaleDateString("en-AU",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}):"";

 function face(slug,name,size,cls){
  const S=window.BEFNCutoutStd,u=slug&&S?S.first?S.first(["ufc","champion"],slug,size):S.url("ufc",slug,size):"";
  return u?'<img class="befn-std fh-face '+cls+'" src="'+esc(u)+'" alt="'+esc(name)+'" loading="lazy" decoding="async">'
   :'<span class="fh-face '+cls+' hof-noface" aria-hidden="true"></span>';
 }
 const has=slug=>{const S=window.BEFNCutoutStd;return !!(slug&&S&&(S.first?S.first(["ufc","champion"],slug,"s"):S.url("ufc",slug,"s")));};
 const belt=e=>e.facts.reigns?'<img class="befn-ex-champ" src="assets/img/honours/ufc-belt.webp" width="19" height="12" alt="Former UFC champion" title="Former UFC champion">':"";

 // Action photo per class card (owner, 6 Dec 2026: "Action tile for all 30 in class"), from the curated list; the
 // cut-out stays beside the name. A card without an approved photo keeps the plain layout.
 function actionFor(slug){
  const l=(st.data&&st.data.features)||[];
  return l.find(f=>f.slug===slug&&f.use!=="band")||l.find(f=>f.slug===slug)||null;
 }
 // Folded lists (owner, 7 Dec 2026, mixed layout A + C: "a lot of scrolling"): the first n items of a list, the rest
 // in a second list of the same kind behind one "Show all" button (assets/jump-row.js opens it).
 function foldList(key,cls,items,n,start){
  const open=(start&&start>1?' start="'+start+'"':"");
  if(items.length<=n)return '<'+'ol class="'+cls+'"'+open+">"+items.join("")+"</ol>";
  const label="Show all "+items.length;
  return '<ol class="'+cls+'"'+open+">"+items.slice(0,n).join("")+"</ol>"+
   '<ol class="'+cls+' befn-fold-more" start="'+((start||1)+n)+'" hidden data-fold="'+key+'">'+items.slice(n).join("")+"</ol>"+
   '<button type="button" class="befn-foldbtn" data-fold-btn="'+key+'" data-fold-label="'+label+'" aria-expanded="false">'+label+"</button>";
 }
 function jumpRow(items){
  return '<nav class="befn-jump hof-jump" aria-label="Jump to a section"><div class="befn-jumprow">'+items.map(([sel,t])=>'<button type="button" data-jump-to="'+sel+'">'+t+"</button>").join("")+"</div></nav>";
 }
 // Record wall (owner, 6 Dec 2026: "have some of the impressive records on display").
 function recordsHTML(list){
  if(!Array.isArray(list)||!list.length)return "";
  return '<section class="hof-sec" id="hof-s-records"><h2>Record wall</h2><p class="fh-note">UFC records from BEFN data: fights since UFC 28 (November 2000), titles from every era.</p>'+
   foldList("hof-records","hof-records",list.map(r=>'<li class="hof-record'+(has(r.slug)?"":" is-nopic")+'"><div class="hof-record-body">'+
    '<span class="fh-kicker">'+esc(r.label)+'</span><b class="hof-record-num">'+fmt(r.value)+'</b>'+
    '<a class="hof-record-name" href="'+url(r.slug)+'">'+esc(r.name)+'</a><span class="hof-record-note">'+esc(r.unit)+" · "+esc(r.note)+'</span></div>'+
    (has(r.slug)?'<a class="hof-record-pic" href="'+url(r.slug)+'" tabindex="-1" aria-hidden="true">'+face(r.slug,r.name,"s","hof-record-face")+"</a>":"")+"</li>"),6)+"</section>";
 }
 // On course (owner, 6 Dec 2026: "Own section: On course"): active fighters past the class line, with a meter.
 function onCourseHTML(list,line){
  if(!Array.isArray(list)||!list.length)return "";
  const max=Math.max(...list.map(e=>e.score),line*2);
  return '<section class="hof-sec" id="hof-s-course"><h2>On course for the Hall of Fame <span class="hof-count">'+list.length+'</span></h2>'+
   '<p class="fh-note">Active UFC fighters whose career score already passes the class line ('+n1(line)+'). They join the class when they retire.</p>'+
   foldList("hof-course","hof-course",courseItems(list,max,line),6)+"</section>";
 }
 function courseItems(list,max,line){
  const pct=v=>Math.max(2,Math.min(100,v/max*100)).toFixed(1)+"%";
  return list.map(e=>'<li class="hof-course-card'+(has(e.slug)?"":" is-nopic")+'">'+
    (has(e.slug)?'<a class="hof-course-pic" href="'+url(e.slug)+'" tabindex="-1" aria-hidden="true">'+face(e.slug,e.name,"s","hof-course-face")+"</a>":"")+
    '<div class="hof-course-body"><a class="hof-card-name" href="'+url(e.slug)+'">'+esc(e.name)+belt(e)+'</a>'+
    '<span class="fh-meta">'+esc(e.division||"")+' · <span class="hof-rec">'+esc(e.facts.ufcRecord.replace("-","–"))+" UFC</span></span>"+
    (e.official?'<span class="hof-chip">UFC Hall of Fame</span>':"")+
    '<span class="hof-meter" role="img" aria-label="Career score '+n1(e.score)+', class line '+n1(line)+'"><i style="width:'+pct(e.score)+'"></i><s style="left:'+pct(line)+'"></s></span>'+
    '<span class="hof-course-score"><b>'+n1(e.score)+'</b> career score</span></div></li>');
 }
 // Featured legend band (owner, 6 Dec 2026): one large action photo with the fighter's big numbers. A different
 // feature on each visit, picked once per page load; nothing moves on the page (DIRECTION.md motion rule).
 // Legends wall (owner, 7 Dec 2026: "looks really basic and headshotty"; picked "A with B's KO row" from the mock-ups):
 // the top five as a full-width swipe of action photos with big numbers, a row of Hall of Famers' finishes from the
 // knockout and submission clips, the record wall, On course, then 6 to 30 as a wall of action-photo tiles. A fighter
 // without an approved action photo gets a dark tile with their standard cut-out instead. Nothing moves by itself: the
 // swipe is a native scroller with Previous/Next buttons (DIRECTION.md motion rule); clips follow assets/ko-clips.js.
 function bandFor(slug){
  const l=(st.data&&st.data.features)||[];
  return l.find(f=>f.slug===slug&&f.use==="band")||null;
 }
 function swipeHTML(list){
  const stat=(v,t)=>'<span class="hof-feat-stat"><b>'+v+"</b>"+t+"</span>";
  return '<section class="hof-swipe" id="hof-s-top" aria-label="BEFN Greats, top five" aria-roledescription="carousel">'+
   '<div class="hof-swipe-track" data-hof-track tabindex="0">'+list.map((e,i)=>{
    const f=e.facts,ph=bandFor(e.slug);
    const pic=ph?'<img class="hof-swipe-img" src="'+esc(ph.src)+'" width="'+(ph.width|0)+'" height="'+(ph.height|0)+'" alt="'+esc(ph.caption||e.name)+'" style="--hof-pos:'+esc(ph.focus||"50% 30%")+(ph.focusPhone?";--hof-pos-m:"+esc(ph.focusPhone):"")+'"'+(i?' loading="lazy"':' fetchpriority="high"')+' decoding="async">'
     :'<span class="hof-swipe-cut">'+face(e.slug,e.name,"l","hof-swipe-face")+"</span>";
    return '<article class="hof-slide'+(ph?"":" is-cutout")+'" aria-roledescription="slide" aria-label="'+(i+1)+" of "+list.length+'">'+pic+
     '<div class="hof-slide-body"><span class="hof-slide-rank">'+e.rank+'</span><a class="hof-feat-name" href="'+url(e.slug)+'">'+esc(e.name)+"</a>"+
     '<span class="hof-feat-stats">'+stat(n1(e.score),"career score")+(f.reigns?stat(fmt(f.days),"days as champion")+stat(f.defences,f.defences===1?"title defence":"title defences"):"")+
     stat(esc(String(f.ufcRecord).replace("-","–")),"UFC record")+"</span></div></article>";}).join("")+"</div>"+
   '<div class="hof-swipe-nav"><button type="button" data-hof-step="-1" aria-label="Previous legend">‹</button>'+
   '<span class="hof-swipe-count" data-hof-count aria-live="polite">1 / '+list.length+'</span><button type="button" data-hof-step="1" aria-label="Next legend">›</button></div></section>';
 }
 function momentsHTML(d){
  const K=window.BEFNKoClips;if(!K||!K.all().length)return "";
  const rank=new Map(d.befnGreats.class.map(e=>[e.slug,e.rank]));
  d.official.forEach(r=>{if(r.slug&&!rank.has(r.slug))rank.set(r.slug,100);});
  const clips=K.all().filter(c=>rank.has(c.winnerSlug)).sort((a,b)=>rank.get(a.winnerSlug)-rank.get(b.winnerSlug)||String(b.date).localeCompare(String(a.date)));
  const seen=new Set(),pick=[];
  for(const c of clips){if(seen.has(c.winnerSlug))continue;seen.add(c.winnerSlug);pick.push(c);}
  if(!pick.length)return "";
  return '<section class="hof-moments-band" id="hof-s-moments"><div class="hof-sec"><h2>Moments that made them</h2><p class="fh-note">Hall of Famers’ finishes from BEFN’s clip library.</p></div>'+
   '<div class="hof-moments">'+pick.map(c=>'<div class="hof-moment">'+K.html(c)+"</div>").join("")+"</div></section>";
 }
 function tileHTML(e){
  const act=actionFor(e.slug),pic=act?'<img src="'+esc(act.src)+'" width="'+(act.width|0)+'" height="'+(act.height|0)+'" alt="" style="object-position:'+esc(act.focus||"50% 30%")+'" loading="lazy" decoding="async">'
   :face(e.slug,e.name,"m","hof-tile-face");
  return '<li class="hof-tile'+(act?"":" is-cutout")+'"><a href="'+url(e.slug)+'">'+pic+'<span class="hof-tile-rank">'+e.rank+"</span>"+
   '<span class="hof-tile-body"><b>'+esc(e.name)+"</b><span>"+esc(e.division||"")+' · <span class="hof-rec">'+n1(e.score)+"</span></span>"+
   (e.official?'<span class="hof-chip">UFC Hall of Fame</span>':"")+"</span></a></li>";
 }
 function befnHTML(g){
  const d=st.data;
  const moments=momentsHTML(d);
  const jumps=[["#hof-s-top","Top 5"],moments?["#hof-s-moments","Moments"]:null,(d.records||[]).length?["#hof-s-records","Records"]:null,
   (d.onCourse||[]).length?["#hof-s-course","On course"]:null,["#hof-s-class","6 to "+g.class.length]].filter(Boolean);
  return jumpRow(jumps)+swipeHTML(g.class.slice(0,5))+moments+recordsHTML(d.records)+
   onCourseHTML(d.onCourse,g.line??(g.class[g.class.length-1]||{}).score??0)+
   '<section class="hof-sec" id="hof-s-class"><h2>The class, 6 to '+g.class.length+'</h2><p class="fh-note">Tap a fighter for their profile. “How it’s calculated” below explains the score.</p>'+
   foldList("hof-class","hof-wall",g.class.slice(5).map(tileHTML),10,6)+"</section>";
 }

 // Official inductees as photo tiles, like the BEFN Greats wall (owner, 8 Dec 2026: "The ufc hof area now looks very
 // headshotty ... The befn one looks way better"). Picture order: the curated Hall of Fame photo, the profile action
 // photo (data/ufc-action-photo-register.json), a KO still from BEFN's clip library, then the standard cut-out on a
 // dark tile. Sources stay in those registers; no caption on the image.
 function offPic(slug){
  if(!slug)return null;
  const f=actionFor(slug);
  if(f)return {src:f.src,w:f.width,h:f.height,focus:f.focus};
  const a=st.action&&st.action[slug];
  if(a&&(a.fileSm||a.file))return {src:a.fileSm||a.file,w:0,h:0,focus:a.focus};
  const K=window.BEFNKoClips,c=K&&K.forFighter?K.forFighter(slug).find(x=>x.still):null;
  if(c)return {src:c.still,w:640,h:360,focus:c.focus||"50% 40%"};
  return null;
 }
 function offTileHTML(r,greats,size){
  const pic=r.slug||r.photoSlug,act=offPic(pic),cut=!act&&has(pic);
  const img=act?'<img src="'+esc(act.src)+'"'+(act.w?' width="'+(act.w|0)+'" height="'+(act.h|0)+'"':"")+' alt="" style="object-position:'+esc(act.focus||"50% 30%")+'" loading="lazy" decoding="async">'
   :cut?face(pic,r.name,"m","hof-tile-face"):"";
  const rank=r.slug&&greats.has(r.slug)&&greats.get(r.slug)<=size?'<span class="hof-chip">BEFN Greats #'+greats.get(r.slug)+"</span>":"";
  const inner=img+'<span class="hof-tile-rank hof-tile-year">'+r.inducted+"</span>"+
   '<span class="hof-tile-body"><b>'+esc(r.name)+"</b>"+rank+"</span>";
  return '<li class="hof-tile'+(act?"":cut?" is-cutout":" is-nopic")+'">'+(r.slug?'<a href="'+url(r.slug)+'">'+inner+"</a>":"<div>"+inner+"</div>")+"</li>";
 }
 /* Fight wing as a swiper (owner, 8 Dec 2026: "embed the fights in the fight wing ... maybe make them a swiper").
  Each slide plays the bout: BEFN's own finish clip when it holds one (play-once MP4, assets/ko-clips.js), else an
  official YouTube upload from data/ufc-finish-clips.json behind the Australian-playback gate (assets/fighter-finish-clips.js),
  loaded only when tapped (youtube-nocookie). No video: the winner's photo and a plain line. */
 const KIND={"full-fight":"Full fight",highlights:"Highlights",finish:"The finish"};
 function fightVideo(r){
  const K=window.BEFNKoClips,c=K&&K.all?K.all().find(x=>x.date===r.date&&x.winnerSlug===r.winnerSlug&&x.loserSlug===r.loserSlug):null;
  if(c){const h=K.html(c,{caption:false});if(h)return {html:h,label:/sub/i.test(c.method||"")?"The submission":"The finish"};}
  const F=window.BEFNFinishClips,y=F&&F.boutVideo?F.boutVideo({fighter:r.winner,opponent:r.loser,date:r.date}):null;
  if(y)return {label:(KIND[y.kind]||"Video")+(y.publisher&&y.publisher!=="UFC"?" · "+y.publisher:""),
   html:'<button type="button" class="hof-yt" data-hof-yt="'+esc(y.id)+'" data-hof-yt-title="'+esc(y.title||r.winner+" vs "+r.loser)+'" aria-label="Play '+esc((KIND[y.kind]||"video").toLowerCase()+": "+r.winner+" vs "+r.loser)+'">'+
    '<img src="https://i.ytimg.com/vi/'+esc(y.id)+'/maxresdefault.jpg" data-hof-fb="'+esc(y.thumbnail)+'" alt="" width="1280" height="720" loading="lazy" decoding="async"><i aria-hidden="true"></i></button>'};
  return null;
 }
 function fightSwipeHTML(rows){
  const name=(s,n)=>s?'<a href="'+url(s)+'">'+esc(n)+"</a>":esc(n);
  return '<section class="hof-swipe hof-fightswipe" aria-roledescription="carousel" aria-label="Fight wing">'+
   '<div class="hof-swipe-track" data-hof-track tabindex="0">'+rows.map((r,i)=>{
    const v=fightVideo(r),pic=v?null:offPic(r.winnerSlug);
    const media=v?v.html:pic?'<img class="hof-fight-still" src="'+esc(pic.src)+'" alt="" style="object-position:'+esc(pic.focus||"50% 30%")+'" loading="lazy" decoding="async">':"";
    return '<div class="hof-slide hof-fight-slide" role="group" aria-roledescription="slide" aria-label="'+(i+1)+" of "+rows.length+'">'+
     '<div class="hof-fight-media">'+media+"</div>"+
     '<div class="hof-fight-info"><span class="hof-fight-year">Inducted '+r.inducted+"</span>"+
     '<p class="hof-feat-name hof-fight-names">'+name(r.winnerSlug,r.winner)+' <small>def.</small> '+name(r.loserSlug,r.loser)+"</p>"+
     '<p class="hof-fight-meta">'+esc(r.event)+" · "+esc(dateText(r.date))+(v?" · "+esc(v.label):" · No official video yet")+"</p></div></div>";
   }).join("")+"</div>"+
   '<div class="hof-swipe-nav"><button type="button" data-hof-step="-1" aria-label="Previous fight">‹</button>'+
   '<span class="hof-swipe-count" data-hof-count aria-live="polite">1 / '+rows.length+'</span><button type="button" data-hof-step="1" aria-label="Next fight">›</button></div></section>';
 }
 function playYT(b){
  const id=b.dataset.hofYt;if(!/^[\w-]{11}$/.test(id||""))return;
  const f=document.createElement("iframe");
  f.src="https://www.youtube-nocookie.com/embed/"+id+"?autoplay=1&rel=0";
  f.title=b.dataset.hofYtTitle||"YouTube video";
  f.setAttribute("allow","autoplay; encrypted-media; picture-in-picture");f.setAttribute("allowfullscreen","");
  f.setAttribute("referrerpolicy","strict-origin-when-cross-origin");f.className="hof-yt-frame";
  b.replaceWith(f);f.focus();
 }
 function officialHTML(d){
  const greats=new Map((d.befnGreats.class||[]).concat(d.befnGreats.nextUp||[]).map(e=>[e.slug,e.rank]));
  const by=w=>d.official.filter(r=>r.wing===w).sort((a,b)=>b.inducted-a.inducted||String(a.name||a.winner).localeCompare(String(b.name||b.winner)));
  let h=jumpRow(WINGS.filter(([w])=>by(w).length).map(([w,title])=>["#hof-w-"+w,title.replace(" wing","")]));
  for(const [w,title,line] of WINGS){
   const rows=by(w);if(!rows.length)continue;
   h+='<section class="hof-sec" id="hof-w-'+w+'"><h2>'+title+' <span class="hof-count">'+rows.length+'</span></h2><p class="fh-note">'+line+'</p>';
   if(w==="fight")h+=fightSwipeHTML(rows);
   else if(w==="contributor")h+='<ul class="hof-people">'+rows.map(r=>'<li><span class="hof-year">'+r.inducted+'</span><b>'+esc(r.name)+"</b></li>").join("")+"</ul>";
   else h+=foldList("hof-off-"+w,"hof-wall hof-offwall",rows.map(r=>offTileHTML(r,greats,d.befnGreats.classSize)),10);
   h+="</section>";
  }
  return h;
 }

 function howHTML(d){
  const p=d.befnGreats.points,item=(t,x)=>"<dt>"+t+"</dt><dd>"+x+"</dd>";
  return '<details class="befn-board-how fh-how"><summary>How it’s calculated</summary><dl>'+
   item("BEFN Greats","BEFN’s own Hall of Fame: the "+d.befnGreats.classSize+" highest career scores among fighters who have left the UFC or not fought in it for 24 months. Fights since UFC 28 (November 2000) count.")+
   item("Titles",p.reign+" points per undisputed UFC title reign, "+p.defence+" per successful defence, "+p.per100Days+" per 100 days as champion, "+p.interimOnly+" for an interim title only, and "+p.multiDivision+" more for titles in two divisions.")+
   item("Peak BEFN score",p.peakFactor+" × the fighter’s best BEFN score out of 100.")+
   item("Wins over champions",p.championWin+" points for each UFC win over a fighter who held an undisputed UFC title at any time.")+
   item("UFC wins and finishes",p.win+" per UFC win and "+p.finish+" more for each knockout or submission.")+
   item("Bonuses",p.bonus+" per fight-night bonus since 2006.")+
   item("On course","Fighters still active in the UFC whose career score, worked out the same way, is already at or above the 30th place in the class.")+
   item("Record wall","The best mark in BEFN’s data for each record. Wins and finishes count fights since UFC 28 (November 2000); title reigns count every era; bonuses count from 2006.")+
   item("UFC Hall of Fame","The UFC’s own Hall of Fame, from the Modern, Pioneer, Fight and Contributors wings.")+
   "</dl><p>BEFN data of "+esc(dateText(d.asOf))+".</p></details>";
 }

 function render(mount){
  const d=st.data;
  let h='<div class="fh-top"><h2>Hall of Fame</h2><span class="fh-links"><a class="fh-find" href="#fighters">Fighters hub&nbsp;›</a></span></div>';
  if(!d){mount.innerHTML=h+'<p class="fh-note hof-pad">'+(st.loading?"Loading the Hall of Fame…":"The Hall of Fame is unavailable right now.")+"</p>";return;}
  const g=d.befnGreats,offN=d.official.length;
  h+='<div class="fh-sexrow fh-controls hof-controls"><div class="fh-sex hof-tabs" role="tablist" aria-label="Hall of Fame list">'+
   [["befn","BEFN Greats"],["official","UFC Hall of Fame"]].map(([k,n])=>'<button type="button" role="tab" data-hof-tab="'+k+'" aria-selected="'+(st.tab===k)+'">'+n+"</button>").join("")+
   '</div><p class="fh-note">'+(st.tab==="befn"?"The "+g.classSize+" greatest by BEFN career score":offN+" inductees, by wing")+"</p></div>";
  h+=st.tab==="befn"?befnHTML(g):officialHTML(d);
  h+=howHTML(d);
  mount.innerHTML=h;
  wireSwipe(mount);
 }
 function load(){
  if(st.data||st.loading)return;
  st.loading=true;
  Promise.all([fetch("data/ufc-hall-of-fame.json").then(r=>r.ok?r.json():null).catch(()=>null),
   window.BEFNCutoutStd?window.BEFNCutoutStd.load():null,window.BEFNKoClips?window.BEFNKoClips.load():null,window.BEFNFinishClips?window.BEFNFinishClips.load():null,
   fetch("data/ufc-action-photo-register.json").then(r=>r.ok?r.json():null).catch(()=>null)]).then(([d,,,,act])=>{
   st.loading=false;st.action=(act&&act.photos)||{};st.data=d&&d.befnGreats&&Array.isArray(d.official)?d:null;
   document.querySelectorAll("[data-befn-hall-of-fame]").forEach(render);
  });
 }
 function step(sec,dir){
  const t=sec&&sec.querySelector("[data-hof-track]");if(!t)return;
  const w=t.clientWidth||1,i=Math.round(t.scrollLeft/w),n=t.children.length,j=Math.max(0,Math.min(n-1,i+dir));
  t.children[j]&&t.scrollTo({left:j*w,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});
 }
 function wireSwipe(m){
  m.querySelectorAll(".hof-swipe").forEach(sec=>{
   const t=sec.querySelector("[data-hof-track]"),c=sec.querySelector("[data-hof-count]");if(!t||!c)return;
   t.addEventListener("scroll",()=>{c.textContent=(Math.round(t.scrollLeft/(t.clientWidth||1))+1)+" / "+t.children.length;},{passive:true});
   t.addEventListener("keydown",e=>{if(e.key==="ArrowRight"||e.key==="ArrowLeft"){e.preventDefault();step(sec,e.key==="ArrowRight"?1:-1);}});
  });
 }
 function scan(){
  document.querySelectorAll("[data-befn-hall-of-fame]").forEach(m=>{
   if(m.dataset.hofDone)return;
   m.dataset.hofDone="1";
   m.addEventListener("click",e=>{
    const b=e.target.closest("[data-hof-step]");
    if(b){step(b.closest(".hof-swipe"),+b.dataset.hofStep);return;}
    const y=e.target.closest("[data-hof-yt]");
    if(y){e.preventDefault();playYT(y);return;}
    const t=e.target.closest("[data-hof-tab]");
    if(!t||st.tab===t.dataset.hofTab)return;
    st.tab=t.dataset.hofTab;render(m);m.querySelector('[data-hof-tab="'+st.tab+'"]')?.focus({preventScroll:true});
   });
   /* YouTube stills: the 1280px frame, else (404, or YouTube's 120px grey stand-in) the checked thumbnail from the data. */
   const fb=e=>{const i=e.target;if(i.dataset&&i.dataset.hofFb&&(e.type==="error"||i.naturalWidth<=120)){i.src=i.dataset.hofFb;delete i.dataset.hofFb;}};
   m.addEventListener("load",fb,true);m.addEventListener("error",fb,true);
   render(m);load();
  });
 }
 window.BEFNHallOfFame={scan};
 if(typeof MutationObserver!=="undefined")new MutationObserver(scan).observe(document.documentElement,{subtree:true,childList:true});
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",scan);else scan();
})();
