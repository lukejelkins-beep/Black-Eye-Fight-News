/* Fighters hub (MMA): one Form score with the BEFN Overall beside it.
 *
 * Design: docs/design/FIGHTERS-HUB-FORM.md section 6 (canvas "B v4" at 390 px and "Desktop · Fighters hub" at 1280 px).
 * Data: data/ufc-fighter-form.json (scripts/build-ufc-fighter-form.py), the same file the profile reads, so Form,
 * stage and badges are identical everywhere. Overall is the BEFN rating carried in that file.
 * Mounts into any [data-befn-fighters-hub] element that the Fighters page renders when the sport is MMA.
 */
(function(){
 "use strict";
 const DIVS=[["flyweight","Flyweight"],["bantamweight","Bantamweight"],["featherweight","Featherweight"],
  ["lightweight","Lightweight"],["welterweight","Welterweight"],["middleweight","Middleweight"],
  ["light-heavyweight","Light heavyweight"],["heavyweight","Heavyweight"],["womens-strawweight","Women's strawweight"],
  ["womens-flyweight","Women's flyweight"],["womens-bantamweight","Women's bantamweight"],
  ["womens-featherweight","Women's featherweight"]];
 const LABEL=Object.fromEntries(DIVS);
 const SHORT=s=>(LABEL[s]||"").replace("Women's ","W ").replace("Light heavyweight","Light heavy");
 const STAGE={"Champion":"is-champion","Title contender":"is-title","Contender":"is-contender","Slipping":"is-slipping",
  "Rising star":"is-rising","Prospect":"is-prospect","Breakout":"is-breakout","Established":"is-established",
  "Inactive":"is-inactive"};
 const st={data:null,cuts:null,champs:null,view:"overall",sex:"men",loading:false,sort:{key:"rank",dir:1},q:"",former:null,formerLoading:false,fb:null,open:new Set()};
 // Search inside the hub (owner, 28 Nov 2026): every fighter in the Form file, matched as you type; no page change.
 // Owner, 2 Dec 2026: search also finds every former UFC fighter since UFC 28 (Nov 2000), e.g. Quinton Jackson. They come
 // from data/ufc-stats/alltime.json (rows: slug, name, divisionSlug, active, lastYear, [W,L,D,NC]), loaded on the first
 // search only, and every one has a profile file in data/ufc-stats/departed/.
 function loadFormer(){
  if(st.former||st.formerLoading)return;
  st.formerLoading=true;
  // former-search.json (scripts/build-ufc-stats.py) adds each one's career-high BEFN score and the year reached.
  const get=u=>fetch(u).then(r=>r.ok?r.json():null).catch(()=>null);
  Promise.all([get("data/ufc-stats/alltime.json"),get("data/ufc-stats/former-search.json")]).then(([d,sc])=>{
   const scores=sc?.fighters||{};
   const active=new Set(Object.values(st.data?.fighters||{}).map(f=>f.slug));
   st.former=(d?.fighters||[]).filter(r=>Array.isArray(r)&&r[0]&&r[1]&&!r[3]&&!active.has(r[0]))
    .map(r=>({slug:r[0],name:r[1],division:r[2],lastYear:r[4],record:r[5],former:true,
     peak:scores[r[0]]?.[0]??null,peakYear:scores[r[0]]?.[1]??null}));
   st.formerLoading=false;
   document.querySelectorAll("[data-befn-fighters-hub] [data-fh-results]").forEach(b=>{b.innerHTML=resultsHTML();});
  });
 }
 const fold=v=>String(v||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
 function resultsHTML(){
  const q=fold(st.q);
  if(q.length<2||!st.data)return "";
  loadFormer();
  const hits=Object.values(st.data.fighters).concat(st.former||[]).filter(f=>fold(f.name).includes(q))
   .sort((a,b)=>(fold(a.name).startsWith(q)?0:1)-(fold(b.name).startsWith(q)?0:1)||(a.rank??99)-(b.rank??99)||(a.former?1:0)-(b.former?1:0)||a.name.localeCompare(b.name));
  if(!hits.length)return st.formerLoading?'<p class="fh-note">Searching every UFC fighter since 2000…</p>':'<p class="fh-note">No UFC fighter matches “'+esc(st.q)+'”.</p>';
  return '<ul class="fh-hits">'+hits.slice(0,12).map(f=>f.former?formerHit(f):'<li><a href="'+url(f)+'"><span class="fh-hit-body"><b>'+esc(f.name)+'</b>'+
   '<span class="fh-meta">'+esc(SHORT(f.division)||"")+(f.champion?" · Champion":f.rank?" · #"+f.rank:"")+(rec(f)?" · "+rec(f):"")+'</span></span>'+
   '<span class="fh-hit-num"><b class="fh-red">'+form(f)+'</b><small>form</small></span><span class="fh-hit-num"><b>'+ovr(f)+'</b><small>rating</small></span></a></li>').join("")+"</ul>"+
   (hits.length>12?'<p class="fh-note">'+hits.length+' matches; showing 12. Type more of the name.</p>':"");
 }
 // Owner, 2 Dec 2026: a former fighter reads like the leaderboards: name, then "(r. 2015)" for the year of their last
 // UFC fight, and their career-high BEFN score with "peak <year>", as on the all-time board. No Form: it describes recent
 // results, which a former fighter has none of. Never rated (under 3 UFC fights): "–".
 function formerHit(f){
  const r=Number.isInteger(f.lastYear)?' <span class="befn-retired" title="Last UFC fight in '+f.lastYear+'">(r. '+f.lastYear+')</span>':"";
  return '<li><a href="'+url(f)+'"><span class="fh-hit-body"><b>'+esc(f.name)+r+'</b>'+
   '<span class="fh-meta">'+esc(SHORT(f.division)||"")+(SHORT(f.division)&&rec(f)?" · ":"")+rec(f)+'</span></span>'+
   '<span class="fh-hit-num" aria-hidden="true"></span>'+
   '<span class="fh-hit-num"><b>'+(Number.isFinite(f.peak)?f.peak.toFixed(1):"–")+'</b><small>'+(f.peakYear?"peak "+esc(f.peakYear):"rating")+'</small></span></a></li>';
 }
 // Top 15 sort (owner, 28 Nov 2026: "when looking at champ and top 15 can we sort the columns?").
 // dir 1 is the natural order of each column: UFC rank and form rank low first, Form and Overall high first.
 const STAGE_ORDER=["Champion","Title contender","Contender","Breakout","Rising star","Prospect","Established","Slipping","Inactive"];
 const SORTS=[["rank","Rank",f=>f.rank,1],["name","Fighter",f=>f.name,1],["stage","Stage",f=>f.certified?STAGE_ORDER.indexOf(f.stage):null,1],
  ["form","Form",f=>formShownF(f)?f.form:null,-1],["overall","Rating",f=>f.overall,-1],["formRank","Form #",f=>f.formRank||null,1]];
 const formShownF=f=>window.BEFNFormRule?window.BEFNFormRule.shown(f):(f.certified===true&&Number.isFinite(f.form));
 function sortLadder(list){
  const [key,,get,nat]=SORTS.find(x=>x[0]===st.sort.key)||SORTS[0];
  const dir=nat*st.sort.dir;
  return list.slice().sort((a,b)=>{
   const x=get(a),y=get(b),nx=x==null||x===-1,ny=y==null||y===-1;
   if(nx||ny)return nx&&ny?a.rank-b.rank:nx?1:-1;   // fighters without a value always sit at the bottom
   const c=typeof x==="string"?x.localeCompare(y):x-y;
   return c*dir||a.rank-b.rank;
  });
 }
 // Rating boards shown on each division page; the same cards as the Analysis page (window.BEFNBoards in fighter-insights.js).
 const DIV_BOARDS=["overall","form","striking","grappling","wrestling","results"];

 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
 const url=f=>"#fighter/ufc--"+encodeURIComponent(f.slug);
 // Form and Overall to 2 decimal places (assets/form-rule.js score()), the same on every page.
 const dec2=v=>window.BEFNFormRule?.score?window.BEFNFormRule.score(v):Number(v).toFixed(2);
 // The BEFN rating is a chance to beat an average UFC fighter of the same sex (scoring rule book, 28 Nov 2026).
 const ovr=f=>f.overall==null?"not rated yet":Number(f.overall).toFixed(1);
 // Scoring rule book, rule 2: Form is a percentile, printed as a plain whole number like every other percentile (owner, 28 Nov 2026).
 const form=f=>(window.BEFNFormRule?window.BEFNFormRule.shown(f):(f.certified===true&&Number.isFinite(f.form)))?String(Math.max(1,Math.min(99,Math.round(f.form)))):"–";
 // Always says UFC: profiles also show a pro record, and an unlabelled "12–2" read as a third record (MMA panel, 29 Nov 2026).
 const rec=f=>{const r=f.record;if(!r)return "";return r[0]+"–"+r[1]+(r[2]?"–"+r[2]:"")+(r[3]?" ("+r[3]+" NC)":"")+" UFC";};
 const dateText=d=>d?new Date(d+"T12:00:00Z").toLocaleDateString("en-AU",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"}):"";

 // Standard cut-outs (owner decision 7, 1 Dec 2026; assets/cutout-std.js): every tile shows the fighter's standard
 // cut-out at one of the three sizes (set in fighters-hub.css), with no photo, silhouette or greyed "slipping" fighter.
 // A fighter without one leaves the space empty. Compact list rows carry no picture (the rankings mock-up).
 function img(f,cls){
  const S=window.BEFNCutoutStd,u=S?S.first(["ufc","champion"],f.slug,"l"):"";
  return u?'<img class="befn-std fh-face'+(cls?" "+cls:"")+'" src="'+esc(u)+'" alt="'+esc(f.name)+'" loading="lazy" decoding="async">':'<span class="fh-face fh-std-empty'+(cls?" "+cls:"")+'" aria-hidden="true"></span>';
 }
 // The champion card and the division tiles: the champion's standard head-and-shoulders cut-out too (owner, 1 Dec 2026:
 // "Use their standard head-and-shoulders cut-outs"; the belt shows in Honours).
 const fitImg=(f,set,o,cls)=>img(f,cls);
 function silhouette(cls){
  const s=document.createElement("span");
  s.className="fh-face fh-none"+(cls?" "+cls:"");s.setAttribute("aria-hidden","true");
  s.innerHTML='<svg viewBox="0 0 90 120"><circle cx="45" cy="38" r="22"/><path d="M4 120c0-30 18-50 41-50s41 20 41 50z"/></svg>';
  return s;
 }
 // Full-body cut-outs (owner, 7 Dec 2026: "less headshot heavy"; mixed layout A + C): the swipe rails show the
 // fighter's full-body cut-out from data/fullbody-cutout-register.json, else the standard head cut-out.
 function fbImg(f){
  if(!(st.fb&&st.fb.has(f.slug)))return actImg(f)||img(f,"fh-fb-head");
  return '<img class="fh-fb" src="assets/img/fullbody-cutouts/'+esc(f.slug)+'.webp" alt="'+esc(f.name)+'" loading="lazy" decoding="async">';
 }
 // Action photos (owner, 8 Dec 2026: the hub "is headshot heavy and could use a design uplift"): the profile action
 // photo from data/ufc-action-photo-register.json fills a tile; sources stay in that register, no caption on the image.
 function actImg(f){
  const a=st.act&&st.act[f.slug],src=a&&(a.fileSm||a.file);
  return src&&/^assets\/img\/action\/[a-z0-9-]+\.webp$/.test(src)?'<img class="fh-act" src="'+esc(src)+'" alt="'+esc(f.name)+'" loading="lazy" decoding="async">':"";
 }
 // A photo tile: action photo, else full-body cut-out, else the standard cut-out, on a dark card; text over the foot.
 function ptile(f,cls,top,line,foot){
  const a=actImg(f),pic=a||(st.fb&&st.fb.has(f.slug)?'<img class="fh-fb" src="assets/img/fullbody-cutouts/'+esc(f.slug)+'.webp" alt="'+esc(f.name)+'" loading="lazy" decoding="async">':img(f,"fh-pt-head"));
  return '<a class="fh-pt'+(a?"":" is-cut")+(cls?" "+cls:"")+'" href="'+url(f)+'"><span class="fh-pt-pic">'+pic+"</span>"+
   (top?'<span class="fh-pt-top">'+top+"</span>":"")+'<span class="fh-pt-body"><span class="fh-name">'+esc(f.name)+'</span><span class="fh-pt-line">'+line+"</span>"+(foot||"")+"</span></a>";
 }
 // Long lists show their first few and fold the rest behind one button; the choice survives a redraw.
 function foldList(key,items,n,word){
  if(items.length<=n)return items.join("");
  const open=st.open.has(key);
  return items.slice(0,n).join("")+'<div class="fh-more"'+(open?"":" hidden")+' data-fh-more-box="'+key+'">'+items.slice(n).join("")+"</div>"+
   '<button type="button" class="fh-morebtn" data-fh-more="'+key+'" data-fh-label="'+esc("Show all "+items.length+(word?" "+word:""))+'" aria-expanded="'+open+'">'+(open?"Show fewer":"Show all "+items.length+(word?" "+word:""))+"</button>";
 }
 // Result chips (owner, 1 Dec 2026): colour gives the result, the chip says how it ended (KO, TKO, SUB, DEC...).
 const L5M={ko:"KO",tko:"TKO",ko_tko:"KO/TKO",sub:"SUB",dec:"DEC",dq:"DQ",draw:"DRAW",nc:"NC"};
 const L5W={KO:"KO",TKO:"TKO","KO/TKO":"KO or TKO",SUB:"submission",DEC:"decision",DQ:"disqualification"};
 const l5text=(o,m)=>o==="NC"?"NC":L5M[m]||(o==="D"?"D":o);
 const l5word=(o,m)=>(o==="W"?"Win":o==="L"?"Loss":o==="NC"?"No contest":"Draw")+((o==="W"||o==="L")&&L5W[L5M[m]]?" by "+L5W[L5M[m]]:"");
 const last5=f=>{const ms=f.last5Methods||[];return '<span class="fh-l5" title="Last five fights, newest on the left" aria-label="Last five, newest first: '+esc((f.last5||[]).map((o,i)=>l5word(o,ms[i])).join(", "))+'">'+
  (f.last5||[]).map((o,i)=>'<b class="is-'+(o==="W"?"w":o==="L"?"l":"d")+'">'+esc(l5text(o,ms[i]))+"</b>").join("")+"</span>";};
 const nums=f=>'<span class="fh-nums">Form <b class="fh-red">'+form(f)+"</b> · Score <b>"+ovr(f)+"</b></span>";
 const chip=f=>'<span class="fh-chip '+(STAGE[f.stage]||"")+'">'+esc(f.stage)+"</span>";

 // ---- selections (section 6). Certified fighters only; the Overall tab has no champions.
 function pool(){
  const all=Object.values(st.data.fighters).filter(f=>f.certified);
  return all.filter(f=>f.women===(st.sex==="women"));
 }
 const byForm=(a,b)=>(b.form??-1)-(a.form??-1)||(b.points??-1)-(a.points??-1)||a.name.localeCompare(b.name);
 const formShown=f=>window.BEFNFormRule?window.BEFNFormRule.shown(f):(f.certified===true&&Number.isFinite(f.form));
 const scored=f=>formShown(f)&&!f.injured&&f.stage!=="Inactive";

 function overall(){
  const P=pool().filter(f=>!f.champion);
  const hot=P.filter(scored).sort(byForm);
  const podium=hot.slice(0,3);
  const fire=P.filter(f=>f.badges.includes("On fire")&&!podium.includes(f)).sort(byForm);
  const ranked=P.filter(f=>f.formRank&&f.rank>=1&&f.rank<=15);
  const ahead=ranked.filter(f=>f.rank>f.formRank).sort((a,b)=>(b.rank-b.formRank)-(a.rank-a.formRank)||byForm(a,b)).slice(0,4);
  const behind=ranked.filter(f=>f.formRank>f.rank).sort((a,b)=>(b.formRank-b.rank)-(a.formRank-a.rank)||a.rank-b.rank).slice(0,4);
  const rising=P.filter(f=>f.stage==="Rising star").sort(byForm);
  const breakout=P.filter(f=>f.stage==="Breakout").sort(byForm);
  const slipping=P.filter(f=>f.stage==="Slipping").sort((a,b)=>a.rank-b.rank||a.name.localeCompare(b.name));
  const pulse=DIVS.filter(([s])=>s.startsWith("womens")===(st.sex==="women")&&st.data.divisions[s]?.top5Form!=null)
   .map(([s])=>({slug:s,...st.data.divisions[s]})).sort((a,b)=>b.top5Form-a.top5Form);
  // Caps keep the page short (desktop shows these as grids): 12 on fire, 9 rising stars, 8 breakouts, 8 slipping.
  return {podium,fire:fire.slice(0,12),ahead,behind,rising:rising.slice(0,9),breakout:breakout.slice(0,8),
   slipping:slipping.slice(0,8),pulse};
 }

 function podiumHTML(list){
  if(!list.length)return "";
  const order=list.length===3?[list[1],list[0],list[2]]:list;
  // Hottest three as photo tiles, the leader wide across the top (owner, 8 Dec 2026, menu B review).
  return '<section class="fh-sec fh-hot" id="fh-s-hot">'+head("Hottest right now")+'<div class="fh-hotgrid">'+
   list.map((f,i)=>ptile(f,i?"":"is-lead",'<b>'+form(f)+'</b><small>form</small>',esc(SHORT(f.division))+" · "+(f.rank?"#"+f.rank:"unranked")+" · score "+ovr(f))).join("")+"</div></section>";
 }
 const head=(t,sub,icon)=>'<div class="fh-head">'+(icon||"")+'<h2>'+t+"</h2>"+(sub?'<span>'+sub+"</span>":"")+"</div>";
 const FLAME='<svg class="fh-flame" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9z"/></svg>';

 function fireHTML(list){
  if(!list.length)return "";
  return '<section class="fh-sec" id="fh-s-fire">'+head("On fire","",FLAME)+'<div class="fh-rail fh-fbrail">'+
   list.map(f=>fbCard(f,'<b>'+form(f)+'</b><small>form</small>',esc(SHORT(f.division))+" · "+(f.rank?"#"+f.rank:"Unranked"))).join("")+
   "</div></section>";
 }

 // One tall dark card: full-body cut-out, a number top right, name and one line under it.
 function fbCard(f,num,line,extra){
  return '<a class="fh-fbcard'+(extra?" "+extra:"")+'" href="'+url(f)+'"><span class="fh-fbpic">'+fbImg(f)+"</span>"+
   (num?'<span class="fh-fbnum">'+num+"</span>":"")+'<span class="fh-fbbody"><span class="fh-name">'+esc(f.name)+'</span><span class="fh-fbline">'+line+"</span></span></a>";
 }
 // UFC champions as a swipe rail of full-body cut-outs, heaviest division first (replaces the head-and-shoulders tiles).
 function champsHTML(){
  const order=DIVS.map(d=>d[0]).reverse();
  const list=Object.values(st.data.fighters).filter(f=>f.champion&&f.women===(st.sex==="women"))
   .sort((a,b)=>order.indexOf(a.division)-order.indexOf(b.division));
  if(!list.length)return "";
  return '<section class="fh-sec fh-champrail" id="fh-s-champs">'+head("UFC champions")+'<div class="fh-rail fh-fbrail">'+
   list.map(f=>fbCard(f,"",'<b class="fh-fbdiv">'+esc(LABEL[f.division]||"")+"</b> · "+esc(rec(f)),"is-champ")).join("")+"</div></section>";
 }
 function dumb(f,up){
  const pos=r=>((r-1)/14*100).toFixed(2)+"%";
  const lo=Math.min(f.rank,f.formRank),gap=Math.abs(f.rank-f.formRank);
  return '<a class="fh-rv '+(up?"is-up":"is-down")+'" href="'+url(f)+'">'+'<span class="fh-rv-body">'+
   '<span class="fh-rv-top"><b>'+esc(f.name)+'</b><span>'+(up?"▲ ":"▼ ")+gap+" places</span></span>"+
   '<span class="fh-track" aria-hidden="true"><i class="fh-line"></i><i class="fh-span" style="left:'+pos(lo)+";width:"+(gap/14*100).toFixed(2)+'%"></i>'+
   '<i class="fh-ring" style="left:'+pos(f.rank)+'"></i><i class="fh-dot" style="left:'+pos(f.formRank)+'"></i></span>'+
   '<span class="fh-soft">'+esc(SHORT(f.division))+" · UFC #"+f.rank+" → form #"+f.formRank+" · score "+ovr(f)+"</span></span></a>";
 }
 function rankVsFormHTML(ahead,behind){
  if(!ahead.length&&!behind.length)return "";
  return '<section class="fh-panel fh-rvf" id="fh-s-rvf"><div class="fh-head is-dark"><h2>Rank vs form</h2>'+

   '<span class="fh-key"><span><i class="fh-ring"></i>UFC rank</span><span><i class="fh-dot"></i>Form rank</span></span></div>'+
   '<div class="fh-rv-groups">'+
   (ahead.length?'<div class="fh-rv-group"><span class="fh-kicker is-green">Fighting above their rank</span>'+foldList("rvf-up",ahead.map(f=>dumb(f,true)),2)+"</div>":"")+
   (behind.length?'<div class="fh-rv-group"><span class="fh-kicker is-blue">Ranked above their form</span>'+foldList("rvf-down",behind.map(f=>dumb(f,false)),2)+"</div>":"")+
   "</div></section>";
 }

 function risingHTML(list){
  if(!list.length)return "";
  return '<section class="fh-sec fh-padded" id="fh-s-rising">'+head("Rising stars")+'<div class="fh-ptwall">'+
   foldList("rising",list.map(f=>ptile(f,"",'<b>'+form(f)+'</b><small>form</small>',esc(SHORT(f.division))+" · "+rec(f),last5(f))),4)+"</div></section>";
 }
 function breakoutHTML(list){
  if(!list.length)return "";
  return '<section class="fh-sec fh-padded" id="fh-s-breakout">'+head("Breakout")+'<div class="fh-ptwall">'+
   foldList("breakout",list.map(f=>ptile(f,"",'<b>'+form(f)+'</b><small>form</small>',esc(SHORT(f.division))+" · "+rec(f),last5(f))),4)+"</div></section>";
 }
 function slippingHTML(list){
  if(!list.length)return "";
  return '<section class="fh-sec" id="fh-s-slip">'+head("Slipping")+'<div class="fh-rail fh-fbrail">'+
   list.map(f=>fbCard(f,'<b>'+form(f)+'</b><small>form</small>',esc(SHORT(f.division))+" · UFC #"+f.rank+(f.why?.[0]?'<span class="fh-fbwhy">'+esc(f.why[0])+"</span>":""),"is-slip")).join("")+
   "</div></section>";
 }
 function pulseHTML(list){
  if(!list.length)return "";
  const d=list.map(p=>p.top5Form),lo=Math.min(...d),hi=Math.max(...d);
  const mix=t=>{const a=[42,30,34],b=[179,0,27];return "rgb("+a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(",")+")";};
  return '<section class="fh-sec fh-padded" id="fh-s-pulse">'+head("Division pulse")+'<div class="fh-pulse">'+
   foldList("pulse",list.map((p,i)=>{
    const t=hi===lo?1:(p.top5Form-lo)/(hi-lo),h=p.hottest,f=h&&st.data.fighters[h.slug];
    return '<div class="fh-tile'+(i===0?" is-top":"")+'" style="background:linear-gradient(135deg,'+mix(t)+" 0%,"+mix(Math.max(0,t-.35))+' 100%)">'+
     (f?'<a class="fh-tile-pic is-fit'+(actImg(f)?" is-act":"")+'" href="'+url(f)+'" aria-label="'+esc(f.name)+' profile">'+(actImg(f)||fitImg(f,"fighter",{head:62,crown:12}))+"</a>":"")+
     '<div class="fh-tile-body"><button type="button" data-fh-div="'+esc(p.slug)+'"><span class="fh-tag">'+(i===0?"Hottest division":"#"+(i+1))+
     "</span><span>"+esc(LABEL[p.slug])+"</span></button>"+
     '<span class="fh-depth">'+dec2(p.top5Form)+'</span><span class="fh-soft">Top-5 form</span>'+
     '<span class="fh-counts"><span>'+p.onFire+" on fire</span><span>▲ "+p.rising+" rising</span><span>▼ "+p.slipping+" slipping</span></span>"+
     (f?'<a class="fh-tile-name" href="'+url(f)+'">'+esc(f.name)+" · "+form(f)+"</a>":"")+"</div></div>";
   }),4,"divisions")+'</div></section>';
 }

 // ---- division tab
 function divisionHTML(div){
  const all=Object.values(st.data.fighters).filter(f=>f.division===div);
  const champ=all.find(f=>f.champion);
  const ladder=all.filter(f=>f.rank>=1&&f.rank<=15).sort((a,b)=>a.rank-b.rank);
  const next=all.filter(f=>f.certified&&["Rising star","Prospect","Breakout"].includes(f.stage)).sort(byForm);
  let h="";
  if(champ)h+='<section class="fh-champ"><div class="fh-champ-body"><span class="fh-kicker">'+esc(LABEL[div])+" champion</span>"+
   '<a class="fh-champ-name" href="'+url(champ)+'">'+esc(champ.name)+"</a>"+
   '<span class="fh-soft">'+rec(champ)+"</span>"+last5(champ)+
   '<span class="fh-champ-form"><b class="fh-red">'+form(champ)+'</b><span class="fh-soft">Form</span></span>'+
   '<span class="fh-champ-ovr">Score <b>'+ovr(champ)+"</b></span>"+badgesHTML(champ)+"</div>"+
   '<a class="fh-champ-pic is-fit" href="'+url(champ)+'">'+fitImg(champ,"champion",{head:58,crown:16})+"</a></section>";
  // The champion sits in the table as "C" so the champion and the top 15 sort together.
  if(ladder.length)h+='<section class="fh-sec fh-padded">'+head((champ?"Champion and top 15":"Top 15"),"")+ladderSortHTML()+
   '<div class="fh-ladder" role="table" aria-label="'+esc(LABEL[div])+' top 15"><div class="fh-ladder-head" role="row">'+
   sortHead("rank")+'<span role="columnheader"></span>'+SORTS.slice(1).map(x=>sortHead(x[0])).join("")+"</div>"+
   sortLadder(champ?[champ,...ladder]:ladder).map(ladderRow).join("")+"</div></section>";
  h+=divBoardsHTML(div);
  if(next.length)h+='<section class="fh-sec fh-padded">'+head("Coming through","")+
   '<div class="fh-next">'+next.map(f=>'<a class="fh-nextcard" href="'+url(f)+'"><span class="fh-pic">'+img(f)+'</span><span class="fh-body">'+
    '<span class="fh-stage-text">'+esc(f.stage)+'</span><span class="fh-name">'+esc(f.name)+'</span><span class="fh-meta">'+rec(f)+"</span>"+nums(f)+
    "</span></a>").join("")+"</div></section>";
  return h||'<p class="fh-note fh-padded">No ranked fighters in this division yet.</p>';
 }
 function sortHead(key){
  const [k,label]=SORTS.find(x=>x[0]===key),on=st.sort.key===k;
  const nat=SORTS.find(x=>x[0]===k)[3],asc=on?(nat*st.sort.dir)>0:null;
  return '<span role="columnheader" aria-sort="'+(on?(asc?"ascending":"descending"):"none")+'"><button type="button" class="fh-sort'+(on?" is-on":"")+
   '" data-fh-sort="'+k+'">'+label+(on?'<i aria-hidden="true">'+(asc?"▲":"▼")+"</i>":"")+"</button></span>";
 }
 // Phones hide the column headings, so the same sorts sit in a chip row.
 function ladderSortHTML(){
  return '<div class="fh-sortrow" role="group" aria-label="Sort the top 15"><span>Sort</span>'+SORTS.filter(x=>x[0]!=="stage").map(([k,l])=>
   '<button type="button" class="fh-sort'+(st.sort.key===k?" is-on":"")+'" data-fh-sort="'+k+'" aria-pressed="'+(st.sort.key===k)+'">'+l+
   (st.sort.key===k?'<i aria-hidden="true">'+(SORTS.find(x=>x[0]===k)[3]*st.sort.dir>0?"▲":"▼")+"</i>":"")+"</button>").join("")+"</div>";
 }
 function divBoardsHTML(div){
  const B=window.BEFNBoards;
  if(!B||B.failed())return "";
  const body=B.ready()?B.cards(div,DIV_BOARDS,5):'<p class="fh-note">Loading leaderboards…</p>';
  if(!B.ready())B.load();
  return '<section class="fh-sec fh-padded fh-boards">'+head("Division leaderboards","")+
   '<div class="befn-bgrid is-hub">'+body+'</div>'+
   '<a class="fh-boards-all" href="#analysis" data-board-division="'+esc(div)+'">Striking, grappling and defence leaders ›</a></section>';
 }
 function badgesHTML(f){
  return (f.badges||[]).length?'<span class="fh-badges">'+f.badges.map(b=>'<span class="fh-badge is-'+b.toLowerCase().replace(/\s+/g,"-")+'">'+esc(b)+"</span>").join("")+"</span>":"";
 }
 function ladderRow(f){
  const fire=f.badges?.includes("On fire"),cool=f.badges?.includes("Cooling");
  const mv=f.formRank&&f.rank?f.rank-f.formRank:0,rk=f.champion?'<abbr title="Champion">C</abbr>':"#"+f.rank;
  // Owner, 28 Nov 2026: "form and form rank is confusing". The move is written out ("UFC #5 → Form #1") instead of a bare
  // ▲/▼ beside the rank; the arrow stays as a colour cue when the form rank differs from the UFC rank by 3 or more.
  const mvClass=mv>2?" is-up":mv<-2?" is-down":"",glyph=mv>2?"▲ ":mv<-2?"▼ ":"";
  const moved=f.formRank&&f.rank&&!f.champion?'<span class="fh-mv fh-mvtext'+mvClass+'">'+glyph+"UFC #"+f.rank+" → Form #"+f.formRank+"</span>":"";
  const bar=fire?"is-fire":f.stage==="Slipping"?"is-slip":"";
  if(!f.certified)
   return '<a class="fh-lrow" href="'+url(f)+'"><span class="fh-lrank">'+rk+"</span>"+
    '<span class="fh-lname"><b>'+esc(f.name)+'</b><span class="fh-meta">Form not shown until this record is certified</span></span></a>';
  return '<a class="fh-lrow'+(f.stage==="Slipping"?" is-slip":"")+(f.champion?" is-champ":"")+'" href="'+url(f)+'"><span class="fh-lrank">'+rk+"</span>"+
   '<span class="fh-lname"><b>'+esc(f.name)+"</b>"+last5(f)+moved+"</span>"+
   '<span class="fh-lstage">'+chip(f)+"</span>"+
   '<span class="fh-lbar"><i><i class="'+bar+'" style="width:'+(f.form||0)+'%"></i></i><span class="'+(fire?"fh-red":cool?"is-blue":"")+'">'+
    (fire?"On fire · ":cool?"Cooling · ":"")+"Form "+form(f)+'<span class="fh-ovr-inline"> · Ovr '+ovr(f)+"</span></span></span>"+
   '<span class="fh-lovr">'+ovr(f)+'<small> rating</small></span>'+
   '<span class="fh-lfr">'+(f.formRank?(glyph?'<span class="fh-mv'+mvClass+'">'+glyph+"</span>":"")+"Form #"+f.formRank:f.champion?"champion":f.injured?"injured":"–")+"</span></a>";
 }

 // "How it's calculated" (owner, 3 Dec 2026: "remove the noise and just have a calculations area where one can go and find
 // out how its calculated"): every definition the hub used to print beside its numbers, in one closed dropdown at the foot.
 let howOpen=false;
 function howHTML(d){
  const item=(t,x)=>"<dt>"+t+"</dt><dd>"+x+"</dd>";
  return '<details class="befn-board-how fh-how"'+(howOpen?" open":"")+"><summary>How it’s calculated</summary><dl>"+
   item("Form","How a fighter is going right now, from their recent UFC fights: 1 to 99, better than that many in 100 active UFC fighters of the same sex.")+
   item("Score","The BEFN score out of 100 from the whole UFC career: 50 is an average UFC fighter of the same sex.")+
   item("Who is listed","Champions are left out of Hottest right now, Rank vs form, On fire, Rising stars, Breakout and Slipping; each division page leads with its champion.")+
   item("Rank vs form","Ranked #1 to #15 fighters whose form rank in their division is furthest above or below their official UFC rank. UFC rank is a media vote; BEFN rates from results and statistics.")+
   item("On fire","Form 90 or more, won the last three UFC fights and fought in the last 12 months.")+
   item("Rising stars","Unranked, 3 to 6 UFC fights, debut in the last three years, at most one loss, won their last fight, Form 74 or more.")+
   item("Breakout","Unranked, Form 79 or more, won the last fight and three of the last four, 10 or fewer UFC fights.")+
   item("Slipping","Ranked #1 to #15 but failing the form check, for example losing their last fight and four of the last five.")+
   item("Division pulse","The average Form of each division’s ranked #1 to #5.")+
   item("Last five","Results read newest on the left; the colour gives the result and the letters how it ended.")+
   "</dl><p>BEFN data of "+esc(dateText(d.asOf))+(d.rankingDate?" · UFC ranks of "+esc(dateText(d.rankingDate)):"")+".</p></details>";
 }

 // Finishes (owner, 8 Dec 2026: clips "across the site", hub included): the latest BEFN clip of each fighter the hub
 // already features (champions, Hottest, On fire, Rising, Breakout), newest first, as a swipe rail on a dark band.
 function finishesHTML(o){
  const K=window.BEFNKoClips;if(!K||!K.all().length)return "";
  const champs=Object.values(st.data.fighters).filter(f=>f.champion&&f.women===(st.sex==="women"));
  const want=new Set([...champs,...o.podium,...o.fire,...o.rising,...o.breakout].map(f=>f.slug));
  const seen=new Set(),pick=[];
  for(const c of K.all()){if(!want.has(c.winnerSlug)||seen.has(c.winnerSlug))continue;seen.add(c.winnerSlug);pick.push(c);if(pick.length>=10)break;}
  if(pick.length<2)return "";
  return '<section class="fh-sec fh-clips" id="fh-s-clips">'+head("Their finishes")+'<div class="fh-cliprail">'+
   pick.map(c=>'<div class="fh-clip">'+K.html(c,{credit:false})+"</div>").join("")+"</div></section>";
 }

 function render(mount){
  const d=st.data;
  if(!d){mount.innerHTML='<p class="fh-note">'+(st.loading?"Loading Form…":"Form data is unavailable right now.")+"</p>";return;}
  // A division opened from elsewhere (a tile, a link on Analysis) sets Men / Women to match, so the menu shows it.
  if(st.view!=="overall")st.sex=st.view.startsWith("womens")?"women":"men";
  const pills=[["overall","Score"],...DIVS.filter(([s])=>Object.values(d.fighters).some(f=>f.division===s&&(f.champion||f.rank)))];
  let h='<div class="fh-top"><h2>Fighters hub</h2><span class="fh-links"><a class="fh-find" href="#analysis" data-board-division="'+(st.view==="overall"?st.sex:esc(st.view))+'">Leaderboards&nbsp;›</a>'+
   '</span></div>'+
   '<label class="fh-search"><span class="fh-sr">Find a UFC fighter</span><input type="search" data-fh-q autocomplete="off" placeholder="Find any UFC fighter since 2000" value="'+esc(st.q)+'"></label>'+
   '<div class="fh-results" data-fh-results aria-live="polite">'+resultsHTML()+'</div>'+
   // One control row (owner, 3 Dec 2026: "I like the drop down box for divisions as its neater"): Men / Women, then a
   // division menu holding only that sex's divisions; "All divisions" is the overview (was the "Score" chip).
   '<div class="fh-sexrow fh-controls"><div class="fh-sex" role="tablist" aria-label="Men or women">'+
    [["men","Men"],["women","Women"]].map(([k,n])=>'<button type="button" role="tab" data-fh-sex="'+k+'" aria-selected="'+(st.sex===k)+'">'+n+"</button>").join("")+
    '</div><label class="fh-divsel"><span class="fh-sr">Division</span><select data-fh-divsel>'+
    pills.filter(([s])=>s==="overall"||s.startsWith("womens")===(st.sex==="women")).map(([s,n])=>
     '<option value="'+s+'"'+(st.view===s?" selected":"")+">"+esc(s==="overall"?"All divisions":n.replace(/^Women's (.)/,(m,c)=>c.toUpperCase()))+"</option>").join("")+
    "</select></label></div>";
  if(st.view==="overall"){
   const o=overall();
   // Each fighter once on the page (owner, 8 Dec 2026: "duplication in many places"): Hottest, then On fire, Rising,
   // Breakout skip anyone an earlier section already shows.
   {const seen=new Set();for(const k of ["podium","fire","rising","breakout"]){o[k]=(o[k]||[]).filter(f=>!seen.has(f.slug));o[k].forEach(f=>seen.add(f.slug));}}
   const clipsH=finishesHTML(o);o.clipsN=clipsH?1:0;
   // Pinned jump row (owner, 7 Dec 2026, mixed layout A + C): one tap to any section; it stays under the top bar.
   const jumps=[["champs","Champions",1],["hot","Hottest",o.podium.length],["rvf","Rank vs form",o.ahead.length+o.behind.length],["clips","Finishes",o.clipsN],["fire","On fire",o.fire.length],
    ["rising","Rising",o.rising.length],["breakout","Breakout",o.breakout.length],["slip","Slipping",o.slipping.length],["pulse","Divisions",o.pulse.length]].filter(j=>j[2]);
   h+='<nav class="fh-jump" aria-label="Jump to a section"><div class="fh-jumprow">'+jumps.map((j,i)=>'<button type="button" data-fh-jump="'+j[0]+'"'+(i?"":' aria-current="true"')+">"+j[1]+"</button>").join("")+"</div></nav>";
   // The UFC champions (owner, 3 Dec 2026: moved here from Analysis), now a rail of full-body cut-outs.
   h+=champsHTML();
   h+=podiumHTML(o.podium)+'<div class="fh-grid-a">'+rankVsFormHTML(o.ahead,o.behind)+"</div>"+
    clipsH+fireHTML(o.fire)+'<div class="fh-grid-b">'+risingHTML(o.rising)+breakoutHTML(o.breakout)+"</div>"+
    slippingHTML(o.slipping)+pulseHTML(o.pulse);
  }else h+=divisionHTML(st.view);
  h+=howHTML(d);
  mount.innerHTML=h;
  watchJumps(mount);
 }
 // Marks the jump chip of the section in view.
 let jumpObs=null;
 function watchJumps(mount){
  if(jumpObs){jumpObs.disconnect();jumpObs=null;}
  const row=mount.querySelector(".fh-jumprow");
  if(!row||typeof IntersectionObserver==="undefined")return;
  jumpObs=new IntersectionObserver(es=>{
   const hit=es.filter(e=>e.isIntersecting).sort((a,b)=>a.boundingClientRect.top-b.boundingClientRect.top)[0];
   if(!hit)return;
   const k=hit.target.id.replace("fh-s-","");
   row.querySelectorAll("[data-fh-jump]").forEach(b=>{const on=b.dataset.fhJump===k;b.toggleAttribute("aria-current",on);if(on)b.setAttribute("aria-current","true");});
   const b=row.querySelector('[data-fh-jump="'+k+'"]');if(b)row.scrollTo({left:b.offsetLeft-16,behavior:"auto"});
  },{rootMargin:"-120px 0px -60% 0px"});
  mount.querySelectorAll('[id^="fh-s-"]').forEach(s=>jumpObs.observe(s));
 }

 function bind(mount){
  if(mount.dataset.fhBound)return;
  mount.dataset.fhBound="1";
  mount.addEventListener("change",e=>{
   if(!e.target.matches("[data-fh-divsel]"))return;
   st.q="";st.view=e.target.value;st.sort={key:"rank",dir:1};render(mount);
   mount.querySelector("[data-fh-divsel]")?.focus({preventScroll:true});
  });
  mount.addEventListener("toggle",e=>{if(e.target.matches?.(".fh-how"))howOpen=e.target.open;},true);
  mount.addEventListener("input",e=>{
   if(!e.target.matches("[data-fh-q]"))return;
   st.q=e.target.value;
   const box=mount.querySelector("[data-fh-results]");if(box)box.innerHTML=resultsHTML();
  });
  mount.addEventListener("click",e=>{
   const jump=e.target.closest("[data-fh-jump]"),more=e.target.closest("[data-fh-more]");
   if(jump){mount.querySelector("#fh-s-"+jump.dataset.fhJump)?.scrollIntoView({block:"start",behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"auto":"smooth"});return;}
   if(more){
    const k=more.dataset.fhMore,box=mount.querySelector('[data-fh-more-box="'+k+'"]'),open=!st.open.has(k);
    if(open)st.open.add(k);else st.open.delete(k);
    if(box)box.hidden=!open;more.setAttribute("aria-expanded",open);
    more.textContent=open?"Show fewer":more.dataset.fhLabel;
    return;
   }
   const div=e.target.closest("[data-fh-div]"),sex=e.target.closest("[data-fh-sex]"),sort=e.target.closest("[data-fh-sort]");
   if(sort){
    const k=sort.dataset.fhSort,inPhoneRow=!!sort.closest(".fh-sortrow");
    st.sort=st.sort.key===k?{key:k,dir:-st.sort.dir}:{key:k,dir:1};
    render(mount);
    mount.querySelector((inPhoneRow?".fh-sortrow ":".fh-ladder-head ")+'[data-fh-sort="'+k+'"]')?.focus({preventScroll:true});
    return;
   }
   if(div){/* A division choice starts fresh: an old search would leave its results above the new page. */st.q="";st.view=div.dataset.fhDiv;st.sort={key:"rank",dir:1};render(mount);mount.scrollIntoView({block:"start"});}
   else if(sex){if(st.sex!==sex.dataset.fhSex){st.sex=sex.dataset.fhSex;st.view="overall";st.q="";}render(mount);}
  });
 }
 function load(){
  if(st.data||st.loading)return;
  st.loading=true;
  Promise.all([fetch("data/ufc-fighter-form.json").then(r=>r.ok?r.json():null).catch(()=>null),
   fetch("data/ufc-cutout-register.json").then(r=>r.ok?r.json():null).catch(()=>null),
   fetch("data/ufc-champion-photo-register.json").then(r=>r.ok?r.json():null).catch(()=>null),
   window.BEFNCutoutFit?window.BEFNCutoutFit.load():null,window.BEFNCutoutStd?window.BEFNCutoutStd.load():null,
   fetch("data/fullbody-cutout-register.json").then(r=>r.ok?r.json():null).catch(()=>null),
   fetch("data/ufc-action-photo-register.json").then(r=>r.ok?r.json():null).catch(()=>null),
   window.BEFNKoClips?window.BEFNKoClips.load():null]).then(([f,c,b,,,fb,ap])=>{
   st.act=(ap&&ap.photos)||{};
   st.fb=new Set(Object.entries(fb?.cutouts||{}).filter(([k,v])=>v&&v.ok!==false&&/^[a-z0-9-]+$/.test(k)).map(([k])=>k));
   st.loading=false;st.data=f&&f.fighters?f:null;st.cuts=c?.cutouts||{};
   st.belts={};for(const p of b?.photos||[]){const file=p?.cutout?.file;if(p?.slug&&/^assets\/img\/ufc-champions\/cutout\/[a-z0-9-]+\.webp$/.test(file||""))st.belts[p.slug]=file;}
   document.querySelectorAll("[data-befn-fighters-hub]").forEach(render);
  });
 }
 function scan(){
  document.querySelectorAll("[data-befn-fighters-hub]").forEach(m=>{
   if(m.dataset.fhDone)return;
   m.dataset.fhDone="1";bind(m);render(m);load();
  });
 }
 window.BEFNFightersHub={silhouette,scan};
 // Division names elsewhere (Analysis champions, leaderboard cards) open that division here in one tap.
 document.addEventListener("click",e=>{
  const a=e.target.closest?.("a[data-hub-division]");
  if(!a)return;
  const div=a.dataset.hubDivision;
  if(LABEL[div]){st.view=div;st.sort={key:"rank",dir:1};st.sex=div.startsWith("womens")?"women":"men";st.q="";}
  try{window.BEFNSport?.set?.("mma")}catch(_){}
  document.querySelectorAll("[data-befn-fighters-hub]").forEach(m=>{if(m.dataset.fhDone)render(m);});
 });
 // Leaderboard data (or Form) arrived after a division page was drawn: redraw it.
 window.addEventListener("befn:boards",()=>{if(st.data&&st.view!=="overall")document.querySelectorAll("[data-befn-fighters-hub]").forEach(render);});
 if(typeof MutationObserver!=="undefined")new MutationObserver(scan).observe(document.documentElement,{subtree:true,childList:true});
 if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",scan);else scan();
})();
