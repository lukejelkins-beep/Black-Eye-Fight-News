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
 function titles(f){
  if(!f.reigns)return f.interimOnly?"Interim UFC champion":"";
  const divs=f.divisions.map(s=>DIV[s]||s).join(" and ");
  return (f.reigns===1?"UFC champion":f.reigns+"× UFC champion")+" · "+esc(divs)+
   (f.defences?" · "+f.defences+(f.defences===1?" defence":" defences"):"")+" · "+fmt(f.days)+" days";
 }
 const officialChip=e=>e.official?'<span class="hof-chip">UFC Hall of Fame</span>':"";
 const PARTS=[["title","Titles"],["peak","Peak BEFN score"],["champWins","Wins over champions"],["wins","UFC wins and finishes"],["bonuses","Bonuses"]];
 function why(e){
  const f=e.facts,note={title:f.reigns?f.reigns+(f.reigns===1?" reign, ":" reigns, ")+f.defences+" def., "+fmt(f.days)+" days":(f.interimOnly?"interim only":"none"),
   peak:f.peakScore!=null?n1(f.peakScore)+" at best":"not rated",champWins:f.championWins.length+(f.championWins.length===1?" champion":" champions"),
   wins:e.facts.ufcRecord+" UFC, "+f.finishes+" finishes",bonuses:f.bonuses+" since 2006"};
  return '<details class="hof-why"><summary>Why '+esc(e.name.split(" ").slice(-1)[0])+' is in</summary><dl>'+
   PARTS.map(([k,t])=>"<dt>"+t+" <small>"+esc(note[k])+"</small></dt><dd>"+n1(e.breakdown[k])+"</dd>").join("")+
   "<dt><b>Career score</b></dt><dd><b>"+n1(e.score)+"</b></dd></dl></details>";
 }

 function heroHTML(list){
  return '<ol class="hof-hero" aria-label="BEFN Greats, top five">'+list.map(e=>
   '<li><a class="hof-hero-pic" href="'+url(e.slug)+'" tabindex="-1" aria-hidden="true">'+face(e.slug,e.name,"l","hof-hero-face")+'</a>'+
   '<div class="hof-hero-body"><span class="hof-rank">'+e.rank+'</span><a class="hof-hero-name" href="'+url(e.slug)+'">'+esc(e.name)+belt(e)+'</a>'+
   '<span class="hof-hero-meta">'+esc(e.division||"")+" · "+esc(era(e))+'</span>'+
   '<span class="hof-hero-score"><b>'+n1(e.score)+'</b> career score</span></div></li>').join("")+"</ol>";
 }
 // Action photo per class card (owner, 6 Dec 2026: "Action tile for all 30 in class"), from the curated list; the
 // cut-out stays beside the name. A card without an approved photo keeps the plain layout.
 function actionFor(slug){
  const l=(st.data&&st.data.features)||[];
  return l.find(f=>f.slug===slug&&f.use!=="band")||l.find(f=>f.slug===slug)||null;
 }
 function cardHTML(e){
  const t=titles(e.facts);
  const pic=has(e.slug),act=actionFor(e.slug);
  return '<li class="hof-card'+(pic?"":" is-nopic")+(act?" has-action":"")+'">'+
   (act?'<a class="hof-card-action" href="'+url(e.slug)+'" tabindex="-1" aria-hidden="true"><img src="'+esc(act.src)+'" width="'+(act.width|0)+'" height="'+(act.height|0)+'" alt="" style="object-position:'+esc(act.focus||"50% 30%")+'" loading="lazy" decoding="async"><small class="hof-credit">Photo: '+esc(act.credit||"UFC")+"</small></a>":"")+(pic?'<a class="hof-card-pic" href="'+url(e.slug)+'" tabindex="-1" aria-hidden="true">'+face(e.slug,e.name,"s","hof-card-face")+'</a>':"")+
   '<div class="hof-card-body"><span class="hof-card-rank">'+e.rank+'</span>'+
   '<a class="hof-card-name" href="'+url(e.slug)+'">'+esc(e.name)+belt(e)+'</a>'+
   '<span class="fh-meta">'+esc(e.division||"")+" · "+esc(era(e))+' · <span class="hof-rec">'+esc(e.facts.ufcRecord.replace("-","–"))+' UFC</span></span>'+
   (t?'<span class="hof-titles">'+t+'</span>':"")+officialChip(e)+why(e)+'</div>'+
   '<span class="hof-card-score"><b>'+n1(e.score)+'</b><small>score</small></span></li>';
 }
 // Record wall (owner, 6 Dec 2026: "have some of the impressive records on display").
 function recordsHTML(list){
  if(!Array.isArray(list)||!list.length)return "";
  return '<section class="hof-sec"><h2>Record wall</h2><p class="fh-note">UFC records from BEFN data: fights since UFC 28 (November 2000), titles from every era.</p>'+
   '<ul class="hof-records">'+list.map(r=>'<li class="hof-record'+(has(r.slug)?"":" is-nopic")+'"><div class="hof-record-body">'+
    '<span class="fh-kicker">'+esc(r.label)+'</span><b class="hof-record-num">'+fmt(r.value)+'</b>'+
    '<a class="hof-record-name" href="'+url(r.slug)+'">'+esc(r.name)+'</a><span class="hof-record-note">'+esc(r.unit)+" · "+esc(r.note)+'</span></div>'+
    (has(r.slug)?'<a class="hof-record-pic" href="'+url(r.slug)+'" tabindex="-1" aria-hidden="true">'+face(r.slug,r.name,"s","hof-record-face")+"</a>":"")+"</li>").join("")+"</ul></section>";
 }
 // On course (owner, 6 Dec 2026: "Own section: On course"): active fighters past the class line, with a meter.
 function onCourseHTML(list,line){
  if(!Array.isArray(list)||!list.length)return "";
  const max=Math.max(...list.map(e=>e.score),line*2);
  return '<section class="hof-sec"><h2>On course for the Hall of Fame <span class="hof-count">'+list.length+'</span></h2>'+
   '<p class="fh-note">Active UFC fighters whose career score already passes the class line ('+n1(line)+'). They join the class when they retire.</p>'+
   courseList(list.slice(0,9),max,line)+(list.length>9?'<details class="hof-more"><summary>Show all '+list.length+'</summary>'+courseList(list.slice(9),max,line,10)+"</details>":"")+"</section>";
 }
 function courseList(list,max,line,start){
  const pct=v=>Math.max(2,Math.min(100,v/max*100)).toFixed(1)+"%";
  return '<ol class="hof-course"'+(start?' start="'+start+'"':"")+'>'+list.map(e=>'<li class="hof-course-card'+(has(e.slug)?"":" is-nopic")+'">'+
    (has(e.slug)?'<a class="hof-course-pic" href="'+url(e.slug)+'" tabindex="-1" aria-hidden="true">'+face(e.slug,e.name,"s","hof-course-face")+"</a>":"")+
    '<div class="hof-course-body"><a class="hof-card-name" href="'+url(e.slug)+'">'+esc(e.name)+belt(e)+'</a>'+
    '<span class="fh-meta">'+esc(e.division||"")+' · <span class="hof-rec">'+esc(e.facts.ufcRecord.replace("-","–"))+" UFC</span></span>"+
    (e.official?'<span class="hof-chip">UFC Hall of Fame</span>':"")+
    '<span class="hof-meter" role="img" aria-label="Career score '+n1(e.score)+', class line '+n1(line)+'"><i style="width:'+pct(e.score)+'"></i><s style="left:'+pct(line)+'"></s></span>'+
    '<span class="hof-course-score"><b>'+n1(e.score)+'</b> career score</span></div></li>').join("")+"</ol>";
 }
 // Featured legend band (owner, 6 Dec 2026): one large action photo with the fighter's big numbers. A different
 // feature on each visit, picked once per page load; nothing moves on the page (DIRECTION.md motion rule).
 function featureHTML(all){
  const list=(all||[]).filter(f=>f.use==="band"||(!f.use&&(f.width|0)>=1600));
  if(!list.length)return "";
  if(st.pick==null)st.pick=Math.floor(Math.random()*list.length);
  const f=list[st.pick%list.length],stat=(v,t)=>'<span class="hof-feat-stat"><b>'+v+"</b>"+t+"</span>";
  const tag=f.onCourse?"On course":"BEFN Greats #"+f.rank;
  return '<figure class="hof-feat"><img src="'+esc(f.src)+'" width="'+(f.width|0)+'" height="'+(f.height|0)+'" alt="'+esc(f.caption||f.name)+'" style="object-position:'+esc(f.focus||"50% 30%")+'" decoding="async" fetchpriority="high">'+
   '<figcaption class="hof-feat-body"><span class="hof-feat-tag">'+esc(tag)+'</span><a class="hof-feat-name" href="'+url(f.slug)+'">'+esc(f.name)+"</a>"+
   '<span class="hof-feat-stats">'+stat(n1(f.score),"career score")+(f.reigns?stat(f.defences,f.defences===1?"title defence":"title defences")+stat(fmt(f.days),"days as champion"):"")+
   stat(esc(String(f.ufcRecord).replace("-","–")),"UFC record")+"</span>"+
   '<small class="hof-credit">'+esc(f.caption?f.caption+". ":"")+"Photo: "+esc(f.credit||"UFC")+"</small></figcaption></figure>";
 }
 function befnHTML(g){
  const d=st.data;
  return featureHTML(d.features)+'<section class="hof-band">'+heroHTML(g.class.slice(0,5))+'</section>'+recordsHTML(d.records)+
   onCourseHTML(d.onCourse,g.line??(g.class[g.class.length-1]||{}).score??0)+
   '<section class="hof-sec"><h2>The rest of the class</h2><ol class="hof-grid" start="6">'+g.class.slice(5).map(cardHTML).join("")+"</ol></section>";
 }

 function officialHTML(d){
  const greats=new Map((d.befnGreats.class||[]).concat(d.befnGreats.nextUp||[]).map(e=>[e.slug,e.rank]));
  const by=w=>d.official.filter(r=>r.wing===w).sort((a,b)=>b.inducted-a.inducted||String(a.name||a.winner).localeCompare(String(b.name||b.winner)));
  let h="";
  for(const [w,title,line] of WINGS){
   const rows=by(w);if(!rows.length)continue;
   h+='<section class="hof-sec"><h2>'+title+' <span class="hof-count">'+rows.length+'</span></h2><p class="fh-note">'+line+'</p>';
   if(w==="fight")h+='<ul class="hof-fights">'+rows.map(r=>{
     const name=(s,n)=>s?'<a href="'+url(s)+'">'+esc(n)+"</a>":esc(n);
     return '<li><span class="hof-year">'+r.inducted+'</span><span class="hof-fight-body"><span class="hof-matchup"><b>'+name(r.winnerSlug,r.winner)+'</b> def. '+name(r.loserSlug,r.loser)+"</span>"+
      '<span class="fh-meta">'+esc(r.event)+" · "+esc(dateText(r.date))+"</span></span></li>";}).join("")+"</ul>";
   else if(w==="contributor")h+='<ul class="hof-people">'+rows.map(r=>'<li><span class="hof-year">'+r.inducted+'</span><b>'+esc(r.name)+"</b></li>").join("")+"</ul>";
   else h+='<ul class="hof-official">'+rows.map(r=>{
     const rank=r.slug&&greats.has(r.slug)&&greats.get(r.slug)<=d.befnGreats.classSize?'<span class="hof-chip is-befn">BEFN Greats #'+greats.get(r.slug)+"</span>":"";
     // photoSlug: a pre-UFC 28 inductee with no profile but a standard cut-out (build-ufc-hall-of-fame.py).
     const pic=r.slug||r.photoSlug;
     const inner=(has(pic)?face(pic,r.name,"s","hof-off-face"):"")+'<span class="hof-off-body"><b>'+esc(r.name)+'</b><span class="fh-meta">Inducted '+r.inducted+"</span>"+rank+"</span>";
     return '<li'+(has(pic)?"":' class="is-nopic"')+">"+(r.slug?'<a href="'+url(r.slug)+'">'+inner+"</a>":"<div>"+inner+"</div>")+"</li>";}).join("")+"</ul>";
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
 }
 function load(){
  if(st.data||st.loading)return;
  st.loading=true;
  Promise.all([fetch("data/ufc-hall-of-fame.json").then(r=>r.ok?r.json():null).catch(()=>null),
   window.BEFNCutoutStd?window.BEFNCutoutStd.load():null]).then(([d])=>{
   st.loading=false;st.data=d&&d.befnGreats&&Array.isArray(d.official)?d:null;
   document.querySelectorAll("[data-befn-hall-of-fame]").forEach(render);
  });
 }
 function scan(){
  document.querySelectorAll("[data-befn-hall-of-fame]").forEach(m=>{
   if(m.dataset.hofDone)return;
   m.dataset.hofDone="1";
   m.addEventListener("click",e=>{
    const t=e.target.closest("[data-hof-tab]");
    if(!t||st.tab===t.dataset.hofTab)return;
    st.tab=t.dataset.hofTab;render(m);m.querySelector('[data-hof-tab="'+st.tab+'"]')?.focus({preventScroll:true});
   });
   render(m);load();
  });
 }
 window.BEFNHallOfFame={scan};
 if(typeof MutationObserver!=="undefined")new MutationObserver(scan).observe(document.documentElement,{subtree:true,childList:true});
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",scan);else scan();
})();
