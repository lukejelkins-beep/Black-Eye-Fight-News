/* BEFN fighter profile, stats sections (stage 4).
 * Renders from one fighter's file built by scripts/build-ufc-stats.py
 * (data/ufc-stats/fighters/<slug>.json) and data/ufc-stats/divisions.json.
 * Reader-facing only: no sources, research notes or verification text.
 * Missing numbers stay "—"; nothing is estimated. */
(function(scope){
 "use strict";
 const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const norm=s=>String(s||"").normalize("NFKD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
 const eventTitle=t=>(scope.BEFNEventTitle||(x=>x))(t);
 const WINDOWS=[["last5","Last 5"],["l12","12 months"],["l36","36 months"],["career","Career"]];
 const PERIOD_VIEWS=[["last5","Last 5"],["last10","Last 10"],["career","Career"]];
 // ko = knocked out, tko = stopped by referee/doctor/corner, ko_tko = a stoppage not yet classified as either
 const METHOD={ko:"KO",tko:"TKO",ko_tko:"KO/TKO",sub:"Submission",dec:"Decision",draw:"Draw",nc:"No contest",dq:"DQ"};
 const cache=new Map();      // slug -> stats file (for the window switcher)
 const selected=new Map();   // slug -> chosen window

 const num=(v,dp=2)=>Number.isFinite(v)?v.toFixed(dp):"—";
 const pct=v=>Number.isFinite(v)?Math.round(v*100)+"%":"—";
 const clock=s=>Number.isFinite(s)?Math.floor(s/60)+":"+String(Math.round(s%60)).padStart(2,"0"):"—";
 const record=w=>w&&w.fights?w.W+"–"+w.L+(w.D?"–"+w.D:"")+(w.NC?" ("+w.NC+" NC)":""):"—";
 function methodText(f){
  const base=METHOD[f.method]||"Result";
  const detail=f.method==="dec"&&f.methodDetail?" ("+String(f.methodDetail).toLowerCase()+")":"";
  const when=f.method!=="dec"&&f.method!=="draw"&&f.endRound?" · R"+f.endRound+(f.endTime?" "+f.endTime:""):"";
  return base+detail+when;
 }
 function fieldIndex(stats){
  const idx={};(stats.roundFields||[]).forEach((k,i)=>idx[k]=i);return idx;
 }
 function sumRounds(stats,fight,key){
  const i=fieldIndex(stats)[key];
  if(i===undefined||!fight.rounds?.length)return [null,null];
  let own=0,opp=0;
  for(const r of fight.rounds){
   if(!Number.isInteger(r[2][i])||!Number.isInteger(r[3][i]))return [null,null];
   own+=r[2][i];opp+=r[3][i];
  }
  return [own,opp];
 }

 // A departed fighter whose whole UFC career is held reads "UFC record 2007–2021" (owner, 9 Dec 2026: Demian Maia read
 // "since 2000"); one who also fought before UFC 28 keeps "UFC record since 2000" (no ufcDebut in the stats file).
 const departedRecordLabel=d=>{const a=String(d?.ufcDebut||"").slice(0,4),b=String(d?.lastFight||"").slice(0,4);
  return /^\d{4}$/.test(a)?"UFC record "+a+(/^\d{4}$/.test(b)&&b!==a?"–"+b:""):"UFC record since 2000";};
 // ---- Overview: three big numbers and the latest bout ----
 function glance(stats){
  const c=stats.windows?.career||{};
  const big=[
   [record(c),stats.departed?departedRecordLabel(stats):"UFC record",c.fights?c.fights+" UFC fights":""],
   [Number.isFinite(c.finishRate)?Math.round(c.finishRate*100)+"%":"—","Finish rate",c.W?"of "+c.W+" UFC wins":"No UFC wins yet"],
   // 27 scored judge-rounds (three judged three-round fights) before a share is shown (owner, 1 Dec 2026)
   c.judging&&!stats.departed?(c.judging.roundsScored>=27?[Math.round(c.judging.roundWinRate*100)+"%","Rounds won on the cards",c.judging.roundsScored+" scored rounds"]:
    ["—","Rounds won on the cards","Not enough judged fights ("+c.judging.roundsScored+" scored rounds)"]):
    [num(c.rates?.diffPm),"Strike difference per min","Landed minus absorbed"]
  ];
  return '<div class="bsp-big">'+big.map(([v,l,s])=>'<div><strong>'+esc(v)+'</strong><span>'+esc(l)+'</span>'+
   (s?'<small>'+esc(s)+'</small>':'')+'</div>').join("")+'</div>'+latestBout(stats);
 }
 function latestBout(stats){
  const f=(stats.fights||[])[0];
  if(!f)return "";
  const [sig,sigO]=sumRounds(stats,f,"sigLanded"),[td,tdO]=sumRounds(stats,f,"takedowns"),[ct,ctO]=sumRounds(stats,f,"controlSec");
  const klass=f.outcome==="W"?"is-win":f.outcome==="L"?"is-loss":"is-draw";
  return '<div class="bsp-latest '+klass+'"><span class="bsp-tag">Latest bout</span>'+
   '<div class="bsp-latest-main"><span class="befn-power-result '+klass+'">'+esc(f.outcome)+'</span>'+
   '<div><strong>vs '+esc(f.opponent)+'</strong><small>'+esc(methodText(f))+' · '+esc(f.date)+'</small>'+
   (f.event?'<small>'+esc(eventTitle(f.event))+'</small>':'')+'</div></div>'+
   (sig!==null?'<div class="bsp-latest-stats"><span><b>'+sig+'–'+sigO+'</b> sig. strikes</span>'+
    (td!==null?'<span><b>'+td+'–'+tdO+'</b> takedowns</span>':'')+
    (ct!==null?'<span><b>'+clock(ct)+'</b> control</span>':'')+'</div>':'')+
   '</div>';
 }

 // ---- Round-by-round detail and scorecards (inside a fight row) ----
 function findFight(stats,{boutId,date,opponent}){
  const fights=stats?.fights||[];
  if(boutId){const hit=fights.find(f=>String(f.boutId)===String(boutId));if(hit)return hit;}
  const day=Date.parse(String(date||"")+"T00:00:00Z"),who=norm(opponent);
  return fights.find(f=>norm(f.opponent)===who&&Number.isFinite(day)&&
   Math.abs(Date.parse(f.date+"T00:00:00Z")-day)<=86400000)||null;
 }
 function roundBars(stats,fight){
  const idx=fieldIndex(stats);
  const rows=fight.rounds||[];
  if(!rows.length)return '<p class="bsp-none">Round statistics were not recorded for this fight.</p>';
  const max=Math.max(1,...rows.flatMap(r=>[r[2][idx.sigLanded],r[3][idx.sigLanded]].filter(Number.isInteger)));
  const bar=(v,side)=>'<span class="bsp-bar is-'+side+'"><span style="width:'+(Number.isInteger(v)?Math.round(100*v/max):0)+'%"></span></span>';
  const pair=(a,b)=>(Number.isInteger(a)?a:"—")+"–"+(Number.isInteger(b)?b:"—");
  return '<div class="bsp-rounds" role="table" aria-label="Significant strikes landed and absorbed by round">'+
   '<div class="bsp-round-key" role="row"><span role="columnheader" aria-label="Round">Rd</span><span role="columnheader">Landed</span><span role="columnheader">Absorbed</span></div>'+
   rows.map(r=>{
    const o=r[2],x=r[3];
    return '<div class="bsp-round" role="row"><b role="cell">R'+r[0]+'</b>'+
     '<span role="cell" class="bsp-pair">'+bar(o[idx.sigLanded],"own")+'<em>'+(Number.isInteger(o[idx.sigLanded])?o[idx.sigLanded]:"—")+'</em></span>'+
     '<span role="cell" class="bsp-pair">'+bar(x[idx.sigLanded],"opp")+'<em>'+(Number.isInteger(x[idx.sigLanded])?x[idx.sigLanded]:"—")+'</em></span>'+
     '<small role="cell">TD '+pair(o[idx.takedowns],x[idx.takedowns])+' · KD '+pair(o[idx.knockdowns],x[idx.knockdowns])+
     ' · Control '+clock(o[idx.controlSec])+'–'+clock(x[idx.controlSec])+'</small></div>';
   }).join("")+'</div>';
 }
 function scorecards(fight){
  const judges=fight.scorecards?.judges||[];
  if(!judges.length)return "";
  const rounds=Math.max(...judges.map(j=>j.rounds.length));
  return '<div class="bsp-cards"><span class="bsp-tag">Judges’ scorecards</span><div class="bsp-cards-scroll"><table>'+
   '<thead><tr><th scope="col">Judge</th>'+Array.from({length:rounds},(_,i)=>'<th scope="col">R'+(i+1)+'</th>').join("")+
   '<th scope="col">Total</th></tr></thead><tbody>'+judges.map(j=>{
    const won=j.total?.[0]>j.total?.[1];
    return '<tr><th scope="row">'+esc(j.judge||"Judge")+'</th>'+Array.from({length:rounds},(_,i)=>{
     const r=j.rounds[i];if(!r)return '<td>—</td>';
     return '<td class="'+(r[1]>r[2]?'is-won':r[1]<r[2]?'is-lost':'')+'">'+r[1]+'–'+r[2]+'</td>';
    }).join("")+'<td class="'+(won?'is-won':'is-lost')+'"><b>'+esc((j.total||[]).join("–"))+'</b></td></tr>';
   }).join("")+'</tbody></table></div><small class="bsp-note">This fighter’s score first.</small></div>';
 }
 function fightDetail(stats,ref){
  const fight=findFight(stats,ref);
  if(!fight)return "";
  return '<details class="bsp-detail"><summary>Round by round</summary>'+roundBars(stats,fight)+scorecards(fight)+'</details>';
 }

 // ---- Full UFC history ----
 // R2 verified career view (release tracker #171). Fail closed and OFF by default: only when the flag is on, the
 // fighter is in the independently certified list, and the fights BEFN holds are exactly the certified number
 // (no fight missing, none extra) is the history called a verified career. Anyone else is labelled as the
 // fights on record, never as a full career. Pure: callers pass the two small data files.
 function careerState(stats,certified,flags){
  if(flags?.verifiedCareerView!==true)return {view:"off"};
  const all=stats?.fights||[],key=certified?.statsAliases?.[stats?.slug]||stats?.slug;
  if(certified?.schema!==1||certified.approved!==783||!/^\d{4}-\d{2}-\d{2}$/.test(certified?.certifiedThrough||""))return {view:"on",verified:false,reason:"no_certified_list"};
  // The owner-approved extension cohort (24 Nov 2026) has its own list and its own evidence cutoff.
  const ext=certified.extension,inExt=certified.certified?.[key]==null&&ext?.certified?.[key]!=null&&
   Number.isSafeInteger(ext.approved)&&/^\d{4}-\d{2}-\d{2}$/.test(ext.certifiedThrough||"");
  let want=inExt?ext.certified[key]:certified.certified?.[key],through=inExt?ext.certifiedThrough:certified.certifiedThrough;
  // The weekly rolling certification (owner standing rule, 24 Nov 2026) carries its own count and cutoff per fighter:
  // a newcomer it certified, or a certified fighter rolled forward after a new fight.
  const roll=certified.rolling,rn=roll?.certified?.[key],rt=roll?.certifiedThrough?.[key];
  if(Number.isSafeInteger(rn)&&/^\d{4}-\d{2}-\d{2}$/.test(rt||"")){want=rn;through=rt;}
  if(!Number.isSafeInteger(want))return {view:"on",verified:false,reason:"not_certified"};
  // The certificate covers the official fights up to its evidence cutoff. A fight after that day is newer, not a gap.
  const covered=all.filter(f=>String(f.date)<=through),later=all.length-covered.length;
  if(covered.length!==want)return {view:"on",verified:false,reason:"count_mismatch"};
  const ids=new Set(all.map(f=>String(f.boutId)));
  if(ids.size!==all.length||all.some(f=>!f.date||!f.opponent||!["W","L","D","NC"].includes(f.outcome)))
   return {view:"on",verified:false,reason:"invalid_bouts"};
  return {view:"on",verified:true,count:want,later,through};
 }
 function history(stats,skipBoutIds,career){
  const skip=new Set((skipBoutIds||[]).map(String));
  const rows=(stats.fights||[]).filter(f=>!skip.has(String(f.boutId)));
  const n=(stats.fights||[]).length;
  if(!rows.length){
   // Every fight is already in the recent list above; the career status still has to be said, in one line.
   return career?.view==="on"&&n?'<p class="bsp-career-note'+(career.verified?' is-verified':'')+'">'+
    (career.verified?'Verified UFC career · '+career.count+' official '+(career.count===1?'fight':'fights')+' · independently verified to '+career.through+(career.later?' · '+career.later+' newer':''):
     'UFC fights on record · '+n+' · full career not yet independently verified')+'</p>':"";
  }
  const title=career?.view!=="on"?'Full UFC history <small>'+n+' fights</small>':
   career.verified?'Verified UFC career <small>'+career.count+' official fights · independently verified to '+career.through+(career.later?' · '+career.later+' newer':'')+'</small>':
   'UFC fights on record <small>'+n+' · full career not yet independently verified</small>';
  return '<details class="bsp-history'+(career?.verified?' is-verified':'')+'"><summary>'+title+'</summary><ul>'+
   rows.map(f=>{
    const klass=f.outcome==="W"?"is-win":f.outcome==="L"?"is-loss":"is-draw";
    return '<li class="'+klass+'"><div class="bsp-history-row"><span class="befn-power-result '+klass+'">'+esc(f.outcome)+'</span>'+
     '<div><strong>'+esc(f.opponent)+'</strong><small>'+esc(methodText(f))+' · '+esc(f.date)+'</small></div></div>'+
     fightDetail(stats,{boutId:f.boutId})+'</li>';
   }).join("")+'</ul></details>';
 }

 // ---- Stats with a window switcher ----
 // R3 period views (release tracker #171), OFF by default (periodViews in data/ufc-v4-flags.json). Only for a fighter
 // whose full UFC career is independently verified and matches the certificate (the R2 rule): the switcher is then
 // Last 5 / Last 10 / Career, a "Last N" view only when the fighter has N official fights (never a shorter window under
 // a longer name, never an older fight substituted), and a no-contest holds its chronological slot. Anyone else keeps
 // the existing switcher unchanged.
 const periods=new Map();    // slug -> period mode
 function periodMode(stats,certified,flags){
  if(flags?.periodViews!==true)return {on:false};
  const c=careerState(stats,certified,{verifiedCareerView:true});
  return c.verified?{on:true,total:(stats.fights||[]).length}:{on:false,reason:c.reason};
 }
 function views(stats,period){
  // A fighter who has left the UFC has nothing in the last 12 or 36 months: only Last 5 and Career.
  if(!period?.on)return stats.departed?WINDOWS.filter(([k])=>k!=="l12"&&k!=="l36"):WINDOWS;
  const n=(stats.fights||[]).length;
  return PERIOD_VIEWS.filter(([k])=>k==="career"||n>=(k==="last10"?10:5));
 }
 // divisions: data/ufc-stats/divisions.json (optional). With it, each number sits beside the division average.
 function statsPanel(stats,period,divisions){
  cache.set(stats.slug,stats);
  periods.set(stats.slug,period||{on:false});
  if(divisions)divs.set(stats.slug,divisions);
  return '<div class="bsp-stats" data-bsp-stats="'+esc(stats.slug)+'">'+statsInner(stats)+'</div>';
 }
 const divs=new Map();       // slug -> divisions file
 // Head, body and legs, like distance, clinch and ground, must add up to the
 // strikes landed. Some archived rounds do not, so their shares would be false.
 function breakdownsSound(stats){
  const i=fieldIndex(stats),parts=[["headLanded","bodyLanded","legLanded"],["distanceLanded","clinchLanded","groundLanded"]];
  return (stats.fights||[]).every(f=>(f.rounds||[]).every(r=>[r[2],r[3]].every(side=>parts.every(keys=>{
   const v=keys.map(k=>side[i[k]]);
   return !v.every(Number.isInteger)||v[0]+v[1]+v[2]===side[i.sigLanded];
  }))));
 }
 // Stats + Compare in one table (owner, 28 Nov 2026: "Merge Stats + Compare"). The fighter's number for the chosen
 // window beside the division average, which is always the last 36 months (the only window divisions.json holds) and
 // says so. Missing numbers stay "—"; a row with neither number is left out.
 const TABLE=[["Striking",[["slpm","Sig. strikes landed / min","rate"],["sapm","Sig. strikes absorbed / min","rate",true],
   ["strAcc","Strike accuracy","pct"],["strDef","Strike defence","pct"],["kd15","Knockdowns / 15 min","rate"]]],
  ["Grappling",[["td15","Takedowns / 15 min","rate"],["tdAcc","Takedown accuracy","pct"],["tdDef","Takedown defence","pct"],
   ["ctrlShare","Control time","pct",false,"Share of fight time"],["sub15","Submission attempts / 15 min","rate"]]]];
 function divisionOf(stats){
  const d=divs.get(stats.slug),div=d?.divisions?.[stats.divisionSlug],fields=d?.rateFields||[];
  if(!div||!Array.isArray(div.rates))return null;
  return {label:div.label,fighters:div.fighters,avg:k=>{const i=fields.indexOf(k);return i<0?null:div.rates[i];}};
 }
 function statsInner(stats){
  const period=periods.get(stats.slug),list=views(stats,period);
  const chosen=selected.get(stats.slug);
  const key=list.some(([k])=>k===chosen)?chosen:list[0][0];
  const w=stats.windows?.[key]||{};const r=w.rates||{};
  const div=divisionOf(stats);
  const first=(stats.name||"").split(/\s+/)[0]||"Fighter";
  const by=w.winsBy||{};
  const summary=w.fights?[record(w),(by.ko??0)+" KO",(by.tko??0)+" TKO",by.ko_tko?by.ko_tko+" KO/TKO":"",(by.sub??0)+" sub",
   w.statFights?(w.fights>w.statFights?w.statFights+" of "+w.fights+" with stats":""):"no stats"].filter(Boolean).join(" · "):"No fights in this window";
  const row=([k,name,unit,lower,sub])=>{
   const v=r[k],a=div?div.avg(k):null,show=unit==="pct"?pct:num;
   if(!Number.isFinite(v)&&!Number.isFinite(a))return "";
   const has=Number.isFinite(v),cmp=has&&Number.isFinite(a);
   const better=cmp&&(lower?v<=a:v>=a),max=Math.max(has?v:0,Number.isFinite(a)?a:0)*1.25||1;
   return '<div class="bsp-row"><span class="bsp-row-label">'+esc(name)+(lower?'<small>Lower is better</small>':sub?'<small>'+esc(sub)+'</small>':'')+'</span>'+
    '<b class="bsp-row-own">'+show(v)+'</b>'+(div?'<span class="bsp-row-avg">'+show(a)+'</span>':'')+
    '<span class="bsp-row-bar" aria-hidden="true"><span class="'+(cmp?(better?'is-better':'is-worse'):'')+'" style="width:'+Math.round(100*(has?v:0)/max)+'%"></span>'+
    (Number.isFinite(a)?'<i style="left:'+Math.round(100*a/max)+'%"></i>':'')+'</span></div>';
  };
  const groups=TABLE.map(([g,rows])=>{const body=rows.map(row).join("");return body?'<div class="bsp-group">'+esc(g)+'</div>'+body:"";}).join("");
  const bars=(title,obj,labels)=>obj?'<div class="bsp-split"><span class="bsp-tag">'+esc(title)+'</span>'+
   labels.map(([k,l])=>'<div class="bsp-split-row"><span>'+esc(l)+'</span><span class="bsp-bar is-own"><span style="width:'+
    Math.round((obj[k]||0)*100)+'%"></span></span><b>'+pct(obj[k])+'</b></div>').join("")+'</div>':"";
  const pace=Number.isFinite(r.paceRetention)?'<div class="bsp-pace"><span class="bsp-tag">Pace</span><strong>'+
   Math.round(r.paceRetention*100)+'%</strong><small>Output after round 1, compared with round 1'+
   (r.paceRetention>=1?' (keeps or raises the pace)':' (slows after round 1)')+'</small></div>':"";
  const split=bars("Where strikes land",r.target,[["head","Head"],["body","Body"],["leg","Legs"]])+
   bars("Where strikes are thrown",r.position,[["distance","Distance"],["clinch","Clinch"],["ground","Ground"]])+pace;
  return '<div class="bsp-windows" role="group" aria-label="Time window">'+list.map(([k,l])=>
   '<button type="button" data-bsp-window="'+k+'" aria-pressed="'+(k===key)+'">'+esc(l)+'</button>').join("")+'</div>'+
   '<div class="bsp-table'+(div?'':' is-solo')+'"><div class="bsp-table-head"><span>'+esc(summary)+'</span><span>'+esc(first)+'</span>'+
   (div?'<span>'+esc(div.label)+'</span>':'')+'</div>'+groups+'</div>'+
   (div?'<p class="bsp-note">'+esc(div.label)+' average: '+esc(div.fighters)+' fighters with 3+ UFC fights in the last 36 months. Green: better than average.</p>':'')+
   (split?'<details class="bsp-more"><summary>Where strikes land and pace</summary><div class="bsp-split-grid">'+split+'</div></details>':'');
 }
 if(typeof document!=="undefined")document.addEventListener("click",e=>{
  const btn=e.target.closest?.("[data-bsp-window]");
  if(!btn)return;
  const box=btn.closest("[data-bsp-stats]");
  const stats=box&&cache.get(box.dataset.bspStats);
  if(!stats)return;
  selected.set(stats.slug,btn.dataset.bspWindow);
  box.innerHTML=statsInner(stats);
  box.querySelector('[data-bsp-window="'+btn.dataset.bspWindow+'"]')?.focus({preventScroll:true});
 });

 // ---- Compare with the division average (last 36 months) ----
 const COMPARE=[["slpm","Sig. strikes landed/min","rate",false],["sapm","Sig. strikes absorbed/min","rate",true],
  ["strAcc","Strike accuracy","pct",false],["strDef","Strike defence","pct",false],
  ["td15","Takedowns/15 min","rate",false],["tdDef","Takedown defence","pct",false],
  ["ctrlShare","Control time","pct",false],["kd15","Knockdowns/15 min","rate",false]];
 function compare(stats,divisions){
  const div=divisions?.divisions?.[stats.divisionSlug];
  const w=stats.windows?.l36;
  if(!div||!w||(w.statFights||0)<1)return "";
  const few=(w.statFights||0)<(divisions.minFights||3);
  const fields=divisions.rateFields||[];
  const avg=k=>div.rates[fields.indexOf(k)];
  const rows=COMPARE.filter(([k])=>Number.isFinite(w.rates?.[k])&&Number.isFinite(avg(k)));
  if(!rows.length)return "";
  return '<div class="bsp-compare"><div class="bsp-compare-key"><span class="is-own">'+esc(stats.name)+'</span>'+
   '<span class="is-avg">'+esc(div.label)+' average</span></div>'+rows.map(([k,label,unit,lowerBetter])=>{
    const me=w.rates[k],them=avg(k),max=Math.max(me,them)||1;
    const better=lowerBetter?me<them:me>them;
    const show=unit==="pct"?pct:num;
    return '<div class="bsp-compare-row"><span class="bsp-compare-label">'+esc(label)+
     (lowerBetter?' <small>lower is better</small>':'')+'</span>'+
     '<div class="bsp-compare-bars"><span class="bsp-bar is-own'+(better?' is-better':'')+'"><span style="width:'+Math.round(100*me/max)+'%"></span></span><b>'+show(me)+'</b>'+
     '<span class="bsp-bar is-avg"><span style="width:'+Math.round(100*them/max)+'%"></span></span><b>'+show(them)+'</b></div></div>';
   }).join("")+'<small class="bsp-note">'+(few?'Based on '+w.statFights+' measured UFC '+(w.statFights===1?'fight':'fights')+' in the last 36 months: a small sample. ':'Last 36 months. ')+
   'Average of '+div.fighters+' '+esc(div.label)+' fighters with 3+ UFC fights in that time.</small></div>';
 }

 // ---- Bonuses (Fight / Performance of the Night) ----
 // From data/ufc-bonuses.json (scripts/build-ufc-bonuses.py). Counts are facts; money is an ESTIMATE from
 // the rate table in the bonus file and is shown only for the awards that have a sourced amount. A fighter with no
 // bonus gets no section (nothing is claimed about them).
 const KIND_LABEL={fotn:"Fight of the Night",potn:"Performance of the Night",kotn:"Knockout of the Night",sotn:"Submission of the Night"};
 const usd=n=>"$"+Math.round(n).toLocaleString("en-US");
 const rateText=doc=>(doc.rates||[]).map(x=>usd(x.amount)+" per award from "+(x.from>="2026"?"January 2026":x.from.slice(0,4))).join(", ");
 // cutoutFor(slug) -> the opponent's standard 96x120 cut-out url or "" (owner decision 7, 1 Dec 2026; the caller knows
 // the list). No cut-out: the same 96x120 space is left empty (no initials).
 function bonuses(slug,doc,cutoutFor){
  const r=doc?.schema===1?doc.fighters?.[slug]:null;
  if(!r||!r.total)return "";
  const priced=r.total-(r.unpriced||0);
  const tiles=[[String(r.total),"Bonuses",""],[String(r.fotn),"Fight of the Night",""],[String(r.potn),"Performance of the Night",""]];
  const old=(r.kotn||0)+(r.sotn||0);
  if(old)tiles.push([String(old),"Knockout / Submission of the Night","Awarded before 2014"]);
  if(priced>0)tiles.push([usd(r.estimate),"Estimated bonus earnings",r.unpriced?priced+" of "+r.total+" bonuses priced":"Estimate"]);
  const chip=k=>'<span class="bsp-chip is-'+k+'">'+esc(KIND_LABEL[k])+'</span>';
  const rows=(r.bouts||[]).map(b=>{
   const url=b.opponentSlug&&cutoutFor?cutoutFor(b.opponentSlug):"";
   const klass=b.outcome==="W"?"is-win":b.outcome==="L"?"is-loss":"is-draw";
   return '<li class="'+klass+'"><span class="befn-power-result '+klass+'" aria-label="'+(b.outcome==="W"?"Win":b.outcome==="L"?"Loss":"Result")+'">'+esc(b.outcome||"–")+'</span>'+
   '<div class="bsp-bonus-info"><strong>'+esc(b.opponent)+'</strong><small>'+esc(b.date)+' · '+esc(eventTitle(b.event))+'</small></div>'+
   '<div class="bsp-bonus-kinds">'+(b.kinds||[]).map(chip).join("")+
   '<span class="bsp-bonus-est">'+(b.est?esc(usd(b.est)):"—")+'</span></div>'+
   (url?'<img class="befn-std befn-std-s bsp-cut" src="'+esc(url)+'" alt="" width="96" height="120" loading="lazy">':'<span class="bsp-cut is-none" aria-hidden="true"></span>')+'</li>';}).join("");
  return '<div class="befn-pro-tiles bsp-bonus-tiles">'+tiles.map(([v,l,sm])=>'<div><strong>'+esc(v)+'</strong><span>'+esc(l)+'</span>'+
   (sm?'<small>'+esc(sm)+'</small>':'')+'</div>').join("")+'</div>'+
   '<details class="bsp-history"><summary>Bonus history <small>'+r.bouts.length+(r.bouts.length===1?' fight':' fights')+'</small></summary><ul class="bsp-bonus-list">'+rows+'</ul></details>'+
   '<small class="bsp-note">Earnings are an estimate: '+rateText(doc)+'. Earlier awards varied by event and are counted but not priced, '+
   'and special-event amounts and the $25,000 finish bonus are not included.</small>';
 }

 // ---- Fights grouped by year (owner, 1 Dec 2026: quick win 7, "fight history grouped by year") ----
 // Pure helpers; fighter-insights.js draws the rows. Every number comes from the fighter files of the stats build.
 const MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
 // "2025-06-29" -> "29 Jun 2025"; anything else is shown as written.
 const longDate=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d||""));return m?(+m[3])+" "+MONTHS[+m[2]-1]+" "+m[1]:String(d||"");};
 // Newest year first, each with its fights (newest first) and its W, L, D and NC counts. Fights without a date are left out.
 function yearGroups(stats){
  const by=new Map();
  for(const f of [...(stats?.fights||[])].sort((a,b)=>String(b.date).localeCompare(String(a.date)))){
   const y=/^(\d{4})-\d{2}-\d{2}$/.exec(String(f?.date||""))?.[1];
   if(!y)continue;
   if(!by.has(y))by.set(y,{year:y,fights:[],W:0,L:0,D:0,NC:0});
   const g=by.get(y);g.fights.push(f);
   if(["W","L","D","NC"].includes(f.outcome))g[f.outcome]++;
  }
  return [...by.values()];
 }
 // "1–0", "2–1–1", "1–0 · 1 NC".
 const tally=g=>g.W+"–"+g.L+(g.D?"–"+g.D:"")+(g.NC?" · "+g.NC+" NC":"");
 // How the bout ended: "KO · R1 2:27", "Decision (unanimous) · 3 rounds".
 function boutText(f){
  const base=methodText(f);
  return (f.method==="dec"||f.method==="draw")&&Number.isInteger(f.endRound)&&f.endRound>0?base+" · "+f.endRound+(f.endRound===1?" round":" rounds"):base;
 }
 // The opponent's UFC record going into this fight, counted from the opponent's own file (never copied from elsewhere).
 // null when it cannot be counted honestly: no file, the bout is not in it (the two files disagree), or the file starts
 // before 2002, so the opponent may have UFC fights before November 2000 that BEFN does not hold.
 const DAY=864e5,day=d=>Date.parse(String(d||"")+"T12:00:00Z");
 function recordThen(opp,fight,selfSlug){
  const all=Array.isArray(opp?.fights)?opp.fights:null;
  if(!all||!all.length||!fight||!/^\d{4}-\d{2}-\d{2}$/.test(String(fight.date||"")))return null;
  if(all.some(x=>!/^\d{4}-\d{2}-\d{2}$/.test(String(x?.date||""))||String(x.date)<"2002-01-01"))return null;
  // The same bout: its ID, or this fighter within two days (some cards are dated a day apart in different sources).
  const same=x=>String(x.boutId)===String(fight.boutId)||(!!selfSlug&&x.opponentSlug===selfSlug&&Math.abs(day(x.date)-day(fight.date))<=2*DAY);
  if(!all.some(same))return null;
  const r={W:0,L:0,D:0,NC:0,n:0};
  for(const x of all)if(String(x.date)<String(fight.date)&&!same(x)&&["W","L","D","NC"].includes(x.outcome)){r[x.outcome]++;r.n++;}
  return r;
 }
 const recordThenText=r=>!r?"":r.n===0?"UFC debut":"UFC "+r.W+"–"+r.L+(r.D?"–"+r.D:"")+(r.NC?" ("+r.NC+" NC)":"")+" going in";

 const api={bonuses,periodMode,careerState,breakdownsSound,glance,fightDetail,history,statsPanel,compare,findFight,methodText,
  yearGroups,tally,boutText,recordThen,recordThenText,longDate};
 scope.BEFNStatsProfile=api;
 if(typeof module==="object"&&module?.exports)module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
