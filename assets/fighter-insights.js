/* BEFN Fighter Insights — one read-only profile model for boxing and MMA.
 * Every score is derived from recorded evidence; missing ratings stay unrated.
 * This module augments profile dialogs and fight cards, never replaces live results. */
(function(){
 "use strict";
 const engine=window.BEFNPowerIndex;
 const classifier=window.BEFNUfcClassifier;
 if(!engine)return;
 const escapeHTML=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 const norm=engine.normalize;
 const profiles=(window.COMBAT_DATA?.fighters||[]);
 // Individually source-reviewed UFC records always override old previews,
 // regardless of asynchronous fetch completion order.
 const isReviewedUfc=f=>f?.championReview===true||f?.reviewedUfcProfile===true;
 // Legacy MMA scouting labels predate the evidence-backed UFC classifier.
 // Preserve all legacy cards but do not display old curated tags as algorithmic.
 for(const fighter of profiles){
  if(fighter?.sport==="MMA"&&["Prospect","Contender"].includes(fighter.category)){
   fighter.category="Unassessed";
   fighter.classification={label:"Unassessed",score:null,eligible:false,
    reason:"Historical scouting entry; pending a complete individually sourced UFC-only record."};
  }
 }
 const byId=new Map(profiles.map(f=>[f.id,f]));
 const byName=new Map();
 for(const f of profiles){const k=norm(f.name);if(!byName.has(k))byName.set(k,f)}
 let ufcV3=null;
 let v3Population=null;
 let v3Opponents=null;
 const isUfcProfile=f=>f?.sport==="MMA"&&(f?.organisation==="UFC"||f?.organization==="UFC"||f?.championReview===true||f?.reviewedUfcProfile===true||(typeof f?.meta==="string"&&/\bUFC\s*:|\bPromotion:\s*UFC\b/.test(f.meta)));
 const v3For=f=>!f?.statsSlug&&isUfcProfile(f)&&ufcV3?.schema>=4?ufcV3.fighters[norm(f.name)]:null;
 const stats=new Map();
 const trackedUfcStats=new Map();
 const openSnapshots=new Set();
 const selectedTabs=new Map();
 const sampleEvidence=new Map();
 const roundObservations=new Map();
 const levels={red:"red",orange:"orange",gold:"gold",green:"green"};
 const profileFor=name=>byName.get(norm(name))||sampleEvidence.get(norm(name))||null;
 const sourceText=f=>[f?.meta||"",...(f?.analysis||[])].join(" ");
 // Only source-linked, explicitly entered credentials qualify. NCAA division
 // participation is separate from NCAA tournament medals/individual titles.
 const permitted={
  Boxing:new Set(["champion","golden-gloves","olympics"]),
  MMA:new Set(["ncaa","bjj","adcc","sambo","golden-gloves","olympic-judo"])
 };
 const medalIcon={gold:1,silver:1,bronze:1}; // the medals a credential may carry
 const beltColors={white:"#ececec",blue:"#2875cf",purple:"#843fc8",brown:"#89512d",black:"#181a1e"};
 const validSource=x=>/^https:\/\//i.test(x||"")&&!/google\.com\/search/i.test(x);
 function credentialsFor(f){
  if(!f)return [];
  const allowed=permitted[f.sport]||permitted.MMA;
  const out=[],seen=new Set();
  for(const c of (Array.isArray(f.credentials)?f.credentials:[])){
   if(!c||!allowed.has(c.kind)||!validSource(c.source)||seen.has(c.kind==="ncaa"?c.kind+":"+c.division:c.kind))continue;
   if(c.kind==="ncaa"&&(!["I","II","III"].includes(c.division)||(c.medal&&!medalIcon[c.medal])))continue;
   if(c.kind==="olympic-judo"&&(c.participated!==true||
      (c.medal&&!medalIcon[c.medal])||
      (c.medalCount!==undefined&&(!Number.isInteger(c.medalCount)||c.medalCount<1||c.medalCount>15))||
      (!c.medal&&c.medalCount)))continue;
   if(c.kind==="bjj"&&!Object.keys(beltColors).includes(c.belt))continue;
   if(["adcc","sambo","olympics"].includes(c.kind)&&!medalIcon[c.medal])continue;
   if(c.kind==="golden-gloves"&&!["national","junior","regional","state","unspecified"].includes(c.level))continue;
   seen.add(c.kind==="ncaa"?c.kind+":"+c.division:c.kind);
   out.push({...c,detail:String(c.detail||"").trim()});
  }
  return out;
 }
 // One chip design for every credential (owner handover, 30 Nov 2026): assets/fighter-credentials.js draws it for the
 // research programme and for these older source-linked credentials alike. The older icon tiles (belt bar, NCAA box,
 // judo and medal emoji) are retired.
 const CR=()=>window.BEFNCredentials;
 const credentialsHTML=f=>{
  const list=credentialsFor(f);
  // Design A (owner, 2026-11-25): an empty list renders nothing, never "No credentials listed".
  return list.length&&CR()?CR().legacyListHTML(list):'';
 };
 function historyFor(f){
  return engine.normalizeHistory((f?.latest||[]).map(x=>({
   date:x.date,opponent:x.opponent,method:x.method,result:x.outcome||x.result
  })));
 }
 function statRecord(f){return stats.get(norm(f?.name))||null}
 function ratingsFor(f,sportHint){
  const sport=f?.sport||sportHint||"MMA";
  if(sport==="Boxing")return engine.evaluateBoxing(f);
  // Prefer the individually researched and linked UFC 334 observations over
  // the older general scouting feed; keep completed-round evidence separate.
  const archival=statRecord(f);
  const verified=f?.verifiedStats;
  // Reviewed UFC profiles must never fall back to other promotions'
  // statistical samples merely because a category is missing.
  const strictlyUfc=f?.championReview===true||f?.reviewedUfcProfile===true;
  const sourceRecord=verified?{stats:verified,recent:{fights:verified.sampleBouts}}:
    strictlyUfc?{stats:null,recent:{fights:0}}:archival;
  const evidence=strictlyUfc?null:f?.performanceEvidence;
  // Source-verified credentials contribute only to matching measured skills.
  // The shared model caps stacking and never creates an absent statistic.
  const input={...(sourceRecord||{}),credentials:credentialsFor(f)};
  if(evidence)input.performanceEvidence=evidence;
  return engine.evaluate(input,historyFor(f));
 }
 // The chip says how the fight ended where the method is known (owner, 4 Dec 2026), its colour the result.
 function resultSymbol(outcome,method){
  const text=String(outcome||"").toLowerCase(),RC=globalThis.BEFNResultChip;
  const code=RC?RC.code(outcome,method):"";
  if(text==="w"||text==="win")return [code||"W","is-win"];
  if(text==="l"||text==="loss")return [code||"L","is-loss"];
  if(text==="nc"||text==="no contest")return ["NC","is-no-contest"];
  return [RC?"DRAW":"D","is-draw"];
 }
 function formHTML(f){
  const h=historyFor(f);
  if(!h.length)return '<span class="befn-credential-empty">Recent results not yet available</span>';
  return '<div class="befn-profile-form">'+h.map(x=>{
   const [symbol,klass]=resultSymbol(x.result,x.method);
   return '<span class="befn-power-result '+klass+'" title="'+escapeHTML((x.date||"")+" · "+(x.opponent||""))+'" aria-label="'+escapeHTML(globalThis.BEFNResultChip?globalThis.BEFNResultChip.label(x.result,x.method):x.result)+'">'+symbol+'</span>';
  }).join("")+'</div>';
 }
 function performanceMeter(m,reverse,tier){
  const valid=Number.isInteger(m.score)&&m.score>=0&&m.score<=100;
  const type=tier||(valid&&levels[engine.level(m.score)]?engine.level(m.score):"unrated");
  return '<span class="befn-power-track is-'+type+(reverse?' befn-bar-left':'')+'" '+
   (valid?'role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+m.score+'"':
    'role="img" aria-label="Not rated: insufficient evidence"')+
   ' title="'+escapeHTML(m.label)+': '+(valid?m.score+' / 100':'Not rated')+'">'+(valid?'<span class="befn-power-fill" style="--power-width:'+m.score+'%"></span>':'')+'</span>';
 }
 function ordinal(n){
  const t=n%100,o=n%10;
  return n+(t>=11&&t<=13?'th':o===1?'st':o===2?'nd':o===3?'rd':'th');
 }
 function profileMetric(m,tier){
  return '<div class="befn-power-metric"><div class="befn-power-metric-label">'+
   '<span>'+escapeHTML(m.label)+'</span><b'+(m.score===null?' class="is-unrated"':'')+'>'+
   (m.score===null?'Not rated':m.percentile?ordinal(m.score)+' pct':m.score+' / 100')+'</b></div>'+
   performanceMeter(m,false,tier)+'</div>';
 }
 function trackedMetric(v,format){
  if(!Number.isInteger(v))return "—";
  if(format==="time"){
   const sign=v<0?"−":v>0?"+":"";
   const absolute=Math.abs(v);
   return sign+Math.floor(absolute/60)+":"+String(absolute%60).padStart(2,"0");
  }
  if(format==="duration"){
   return Math.floor(v/60)+":"+String(v%60).padStart(2,"0");
  }
  return (v>0&&format==="signed"?"+":"")+v.toLocaleString("en-AU");
 }
 function trackedMetricHTML(f){
  if(!f||f.sport!=="MMA")return "";
  const d=trackedUfcStats.get(norm(f.name));
  if(!d||!Number.isInteger(d.trackedBouts)||d.trackedBouts<1)return "";
  const rows=[
   ["Total strikes landed","totalLanded"],
   ["Total strikes received","totalAbsorbed"],
   ["Total strike differential","totalStrikeDifferential","signed"],
   ["Significant strikes landed","sigLanded"],
   ["Significant strikes received","sigAbsorbed"],
   ["Significant strike differential","sigStrikeDifferential","signed"],
   ["Control time","controlSec","duration"],
   ["Control differential","controlDifferentialSec","time"],
   ["Knockdowns","knockdowns"],
   ["Takedowns landed","takedowns"],
   ["Submission attempts","subAttempts"]
  ];
  const cell=([label,key,format])=>{
   const entry=d.totals?.[key];
   const covered=Number.isInteger(entry?.coveredBouts)?entry.coveredBouts:0;
   return '<div class="befn-postfight-stat"><span>'+escapeHTML(label)+'</span>'+
    '<strong>'+escapeHTML(trackedMetric(entry?.value,format))+'</strong>'+
    '<small>'+covered+'/'+d.trackedBouts+' tracked UFC bouts</small></div>';
  };
  // Coverage must be measured against the most recent *reviewed UFC fights*,
  // not just the subset of archived bouts that happened to have round metrics.
  // UFCalendar dates may use the following calendar day in another timezone.
  const latestUfc=isReviewedUfc(f)?(f.latest||[]).filter(x=>x?.date&&x?.opponent).slice(0,5):[];
  const trackedBouts=(d.recentBouts||[]).filter(x=>x?.date&&x?.opponent);
  const matchedBout=b=>trackedBouts.find(x=>{
   if(norm(x.opponent)!==norm(b.opponent))return false;
   const a=Date.parse(String(x.date)+"T00:00:00Z");
   const z=Date.parse(String(b.date)+"T00:00:00Z");
   return Number.isFinite(a)&&Number.isFinite(z)&&Math.abs(a-z)<=86400000;
  });
  const coveredLatest=latestUfc.filter(matchedBout).length;
  const coveragePanel=latestUfc.length?
   '<details class="befn-postfight-history befn-recent-five-coverage" data-befn-recent-five="'+
    escapeHTML(f.id)+'"><summary>Latest UFC fights: '+coveredLatest+'/'+latestUfc.length+
    ' with round statistics</summary><ul>'+
    latestUfc.map(b=>'<li class="befn-postfight-bout"><span><b>'+escapeHTML(b.opponent)+
     '</b><small>'+escapeHTML(b.date)+' · '+escapeHTML(b.method||"UFC result")+'</small></span>'+
     '<span><small>'+(matchedBout(b)?'Round statistics available':'Statistics unavailable')+
     '</small></span></li>').join('')+
   '</ul></details>':"";
  const recent=trackedBouts.slice(0,5);
  const fightRows=recent.map(b=>{
   const m=b.metrics||{};
   const delta=m.totalStrikeDifferential;
   return '<li class="befn-postfight-bout"><span><b>'+escapeHTML(b.opponent)+
    '</b><small>'+escapeHTML(b.date)+' · '+escapeHTML((globalThis.BEFNEventTitle||(x=>x))(b.event||"UFC"))+'</small></span>'+
    '<span><b>'+escapeHTML(trackedMetric(m.totalLanded))+' total strikes</b>'+
    '<small>Difference '+escapeHTML(trackedMetric(delta,"signed"))+
    ' · Control '+escapeHTML(trackedMetric(m.controlSec,"duration"))+'</small></span></li>';
  }).join("");
  const lastReviewed=String(f.latest?.[0]?.date||"").slice(0,10);
  const pending=lastReviewed&&d.lastFightDate>lastReviewed;
  return '<section class="befn-profile-block" data-pro-section="stats" data-befn-postfight="'+escapeHTML(f.id)+
   '"><h3>Tracked UFC fight statistics</h3><div class="befn-profile-body">'+
   '<p class="befn-score-note"><b>'+d.trackedBouts+' UFC bouts in this sample</b> · not career totals.</p>'+
   (pending?'<p class="befn-postfight-warning">Latest result pending an update.</p>':"")+
   coveragePanel+
   '<div class="befn-postfight-grid">'+rows.map(cell).join("")+'</div>'+
   (fightRows?'<details class="befn-postfight-history"><summary>Show per-fight strike and control observations</summary>'+
    '<ul>'+fightRows+'</ul></details>':"")+
   '</div></section>';
 }


 function classificationHTML(f){
  if(f?.sport!=="MMA"||!f.classification)return "";
  const c=f.classification;
  const category=String(c.label||"");
  // Design A: "Unassessed" (and an empty label) is never shown to readers.
  if(!category||/^(Unassessed|Roster)$/.test(category))return "";
  const score=Number.isFinite(c.score)&&!["Champion","Unassessed"].includes(category)?
   '<span class="befn-scout-score">'+escapeHTML(String(c.score))+' / 100</span>':"";
  return '<section class="befn-profile-block befn-scout-classification" data-befn-classification="'+
   escapeHTML(f.id||"")+'"><h3>Scouting</h3><div class="befn-profile-body">'+
   '<p><strong>'+escapeHTML(category)+'</strong> '+score+'</p></div></section>';
 }

 // All UFC fighters share the approved visual shell before deep stats arrive.
 // No made-up Overall or leaderboard rank; preserve existing verified skill bars.
 function renderUfcStructure(f){
  const fights=latestRows(f);
  const reviewed=isReviewedUfc(f);
  // The Fighters hub stage chip (formTagsHTML) replaces the older classifier label wherever a Form entry exists.
  const verifiedTag=!formEntry(statsFor(f))&&reviewed&&["Contender","Prospect"].includes(f.category)&&f.classification?.label===f.category?
   '<div class="befn-v3-status befn-scout-classification"><span>'+escapeHTML(f.category)+'</span></div>':'';
  const decided=fights.filter(x=>!['NC','NO CONTEST'].includes(String(x.outcome||x.result||'').toUpperCase()));
  const win=decided.filter(x=>['W','WIN'].includes(String(x.outcome||x.result||'').toUpperCase())).length;
  const loss=decided.filter(x=>['L','LOSS'].includes(String(x.outcome||x.result||'').toUpperCase())).length;
  const draw=decided.filter(x=>['D','DRAW'].includes(String(x.outcome||x.result||'').toUpperCase())).length;
  const methodsComplete=reviewed&&decided.length&&decided.every(x=>
    !['W','WIN'].includes(String(x.outcome||x.result||'').toUpperCase())||
    /KO|TKO|SUB|CHOKE|ARMBAR|DEC|UD|SD|MD/i.test(x.method||''));
  const countFinish=pattern=>methodsComplete?decided.filter(x=>
    ['W','WIN'].includes(String(x.outcome||x.result||'').toUpperCase())&&pattern.test(x.method||'')).length:'—';
  const recentRecord=(reviewed||f.statsSlug)&&decided.length?win+'–'+loss+(draw?'–'+draw:''):'—';
  const metric=[['Record',recentRecord,reviewed?decided.length+' fights':'Awaiting review'],
    ['KO/TKO wins',countFinish(/KO|TKO/i),reviewed?decided.length+' fights':'Awaiting review'],
    ['Submission wins',countFinish(/SUB|CHOKE|ARMBAR/i),reviewed?decided.length+' fights':'Awaiting review'],
    ...['Sig. strikes/min','Strike accuracy','Knockdowns/15 min','Takedowns/15 min',
       'TD defence','Control/15 min'].map(label=>[label,'—','Stats pending'])];
  const ratings=ratingsFor(f).filter(x=>x&&typeof x.label==='string').slice(0,5);
  const known=ratings.length?ratings:[{label:'Striking',score:null},{label:'Wrestling',score:null},
   {label:'Grappling',score:null},{label:'Defence',score:null},{label:'Recent Form',score:null}];
  const history=fights.map(x=>{
   const [symbol,klass]=resultSymbol(x.outcome||x.result,x.method);
   return '<li class="'+klass+'">'+opponentPhoto(x.opponent)+
    '<div class="befn-pro-fight-main"><strong class="befn-v3-opponent">'+escapeHTML(x.opponent)+'</strong>'+
    '<span class="befn-v3-method">'+escapeHTML(x.method||'Method unavailable')+'</span>'+
    '<time class="befn-v3-date">'+escapeHTML(x.date||'Date unavailable')+'</time></div>'+
    '<div class="befn-pro-fight-side"><span class="befn-power-result '+klass+'">'+symbol+'</span></div>'+
    (window.BEFNStatsProfile&&statsFor(f)?window.BEFNStatsProfile.fightDetail(statsFor(f),{date:x.date,opponent:x.opponent}):'')+'</li>';
  }).join('');
  const pills=fights.map(x=>{const [s,k]=resultSymbol(x.outcome||x.result,x.method);return '<span class="befn-power-result '+k+'">'+s+'</span>'}).join('');
  // UFC fighters outside the old V3 snapshot use the stats build directly when
  // their file exists: v2 ratings (if eligible) and the stats sections.
  const stats=statsFor(f),SP=window.BEFNStatsProfile,v2=(stats?.ratings?.eligible||stats?.ratings?.provisional)?stats.ratings:null;
  // The stats build's own numbers, unaltered: the UFC stats page shows the same
  // ones. Credentials are displayed, but their points stay off (#106, release R4).
  const v2Score=id=>{
   if(id==='form'){const e=formEntry(stats);return formShown(e)?e.form:null;}
   // 2-decimal score when the stats build publishes it (owner, 28 Nov 2026), else the whole percentile.
   if(id==='results')return Number.isFinite(v2.results?.score)?v2.results.score:Number.isFinite(v2.results?.percentile)?v2.results.percentile:null;
   const fine=v2.skills?.[id]?.score,base=v2.skills?.[id]?.roster;
   return Number.isFinite(fine)?fine:Number.isFinite(base)?base:null;
  };
  const v2Overall=Number.isFinite(v2?.overall)?v2.overall:null;
  const v2Meters=v2?V2_METERS.map(([id,label])=>{
   const sc=v2Score(id),d=SKILL_IDS.includes(id)?v2.skills?.[id]?.division:null;
   const hint=id==='form'?formHint(stats):id==='results'?RESULTS_HINT:
    Number.isFinite(d)&&stats.division?betterThanIn(sc,v2.pool,d,stats.division):null;
   return proMeter(label,sc,'pctile',scoreTier(sc),hint,SKILL_IDS.includes(id)?driversHTML(v2.skills?.[id]?.drivers):'');
  }).join(''):'';
  const matched=SP&&stats?fights.map(x=>SP.findFight(stats,{date:x.date,opponent:x.opponent})?.boutId).filter(Boolean):[];
  const tier=scoreTier(headlineBar(v2));
  // Only bars with a value (design A); while the stats file loads there are none, and the card is left out.
  const structureMeters=v2?v2Meters:(ratedByBuild(f)?'':known.map(m=>proMeter(m.label,Number.isFinite(m.score)?m.score:null,false,scoreTier(Number.isFinite(m.score)?m.score:null))).join(''));
  return '<section class="befn-profile-insights befn-pro-insights'+(v2?'':' befn-v3-pending')+'" data-befn-profile="'+escapeHTML(f.id)+'" aria-label="UFC fighter profile">'+
   '<aside class="befn-pro-score is-'+(v2Overall===null?'unrated':tier)+'" aria-label="Overall fighter rating"><span class="befn-pro-tag">BEFN rating'+(v2?.provisional?' · provisional':'')+'</span>'+
   '<strong class="befn-v3-score">'+(v2Overall===null?noScore(stats):headlineHTML(v2Overall))+'</strong>'+
   '<span class="befn-pro-progress" aria-hidden="true"><span style="width:'+(headlineBar(v2)||0)+'%"></span></span>'+
   (v2Overall===null?'':rankHTML(v2)+'<p class="befn-pro-hint">'+RATING_HINT+'</p>')+formTagsHTML(stats)+
   verifiedTag+
   (pills?'<div class="befn-pro-form"><span>Last '+fights.length+' UFC'+' · '+escapeHTML(recentRecord)+'</span><div>'+pills+'</div></div>':'')+
   '</aside>'+
   (SP&&stats?proSection('overview','At a glance','UFC career',SP.glance(stats)):'')+
   '<div class="befn-pro-grid">'+
   (structureMeters?proSection('ratings','Ratings',v2?(v2.provisional?'Provisional · percentile vs. UFC roster':'Percentile vs. UFC '+(v2.pool?poolWord(v2.pool):'roster')):'Percentile vs. UFC roster','<div class="befn-pro-meters">'+structureMeters+'</div>'+
    (v2?.provisional?'<p class="befn-pro-note">'+escapeHTML(provisionalNote(v2))+'</p>':v2?'<p class="befn-pro-note">'+escapeHTML(ratingsNote(v2.pool))+'</p>':'')):
    (stats?.departed?departedNote(stats):stats?.ratings?'<p class="befn-pro-note" data-pa-about>Unrated: a rating needs '+stats.ratings.sample.minimum+
     ' UFC fights with full round statistics, and this fighter has '+stats.ratings.sample.statFights+'.</p>':''))+
   // With the stats file: every UFC fight grouped by year (owner, 1 Dec 2026, quick win 7).
   (SP?.yearGroups&&stats?.fights?.length?proSection('fights','Fights by year',stats.fights.length+(stats.fights.length===1?' UFC fight':' UFC fights')+' · newest first',yearsHTML(stats,[])):
   proSection('fights','Recent fights','Up to five recorded UFC fights',
    (history?'<ul class="befn-v3-fights befn-pro-fight-list">'+history+'</ul>':'')+
    (SP&&stats?SP.history(stats,matched,careerFor(stats)):'')))+
   '</div>'+
   // Stats and Compare are one table (owner, 28 Nov 2026): the fighter beside the division average.
   proSection('stats',SP&&stats?statsTitle(stats):'Recent performance',SP&&stats?'':'Per-fight averages appear once UFC statistics are recorded',
    SP&&stats?SP.statsPanel(stats,SP.periodMode(stats,careerList,careerFlags),statsDivisions):
    '<div class="befn-pro-tiles">'+metric.map(([label,value,note])=>'<div><strong>'+escapeHTML(String(value))+'</strong>'+
    '<span>'+escapeHTML(label)+'</span><small>'+escapeHTML(note)+'</small></div>').join('')+'</div>')+
   bonusSection(stats)+
   '</section>';
 }
 function renderProfile(f){
  const kind=f.sport==="Boxing"?"Boxing credentials":"Combat & grappling credentials";
  const v3=v3For(f);
  if(v3)return renderV3Profile(f,v3,kind);
  if(isUfcProfile(f))return renderUfcStructure(f);
  const metrics=ratingsFor(f);
  const medallist=credentialsFor(f).some(x=>x.kind==="champion");
  const reviewedChampion=f.sport==="MMA"&&f.organisation==="UFC"&&
    f.category==="Champion"&&f.championReview===true&&
    validSource(f.review?.championStatusSource);
  // Design A (owner, 2026-11-25): no "No title history listed" or "No credentials listed"; an empty section is left out.
  const title=reviewedChampion?"UFC "+String(f.division||"")+" champion":
    medallist?"Former world champion":
    f.sport!=="Boxing"&&/former\s+UFC\s+[\w\s-]{0,25}champion/i.test(sourceText(f))?"Former UFC champion":"";
  const rated=metrics.filter(m=>Number.isInteger(m.score)&&m.score>=0&&m.score<=100);
  const creds=credentialsHTML(f);
  return '<section class="befn-profile-insights" data-befn-profile="'+escapeHTML(f.id)+
   '" aria-label="Fighter performance insights">'+
   (rated.length?'<section class="befn-profile-block" data-pro-section="ratings"><h3>Fighter ratings</h3><div class="befn-profile-body">'+
   '<div class="befn-power-bars">'+rated.map(m=>profileMetric(m)).join("")+'</div></div></section>':'')+
   trackedMetricHTML(f)+classificationHTML(f)+
   (creds?'<section class="befn-profile-block" data-pro-section="profile"><h3>'+escapeHTML(kind)+'</h3><div class="befn-profile-body">'+creds+'</div></section>':'')+
   (title?'<section class="befn-profile-block" data-pro-section="titles"><h3>Championship history</h3><div class="befn-profile-body"><p>'+escapeHTML(title)+'</p></div></section>':'')+'</section>';
 }
 // Rating model 2026-11: the headline is a rating (1500 = median established UFC fighter), not out of 100. Its bar
 // and colour use the fighter's percentile on that rating; the number itself is shown as is.
 const RATING_HINT="The BEFN score, out of 100: 50 is an average UFC fighter of the same sex, and it is their chance in 100 to beat that fighter. Women and men are rated as separate pools. Built from results against opponent strength and measured skills, adjusted for age and height.";
 // One rule text for every ratings board (scoring rule book, owner 28 Nov 2026).
 const RATING_RULE=()=>"A fighter is rated after 3 UFC fights with full round-by-round statistics, on every board and profile; Early marks a rating built on 3 or 4. "+
  "A time window shows how far each rating moved, for everyone who fought in it. Skill, Results and Form numbers are percentiles: 87 means better than 87 in 100 "+
  "rated UFC fighters of the same sex (Form: active fighters, recent fights). The BEFN score is out of 100, with 50 the average; only win chances between two fighters use %. UFC #7 is the official UFC ranking, a media vote; BEFN rates from results and statistics, so the order can differ.";
 // Women and men are rated as separate pools (2026-11-26): ranks, percentiles and the 50 mark are each within the fighter's pool.
 const poolWord=p=>p==="women"?"women":p==="men"?"men":"fighters";
 // Form in one line (panel, 28 Nov 2026: Form was the least clear number on every round).
 const FORM_LINE="Form is how well a fighter has gone in their recent UFC fights, against other active fighters; the BEFN rating is their whole UFC career";
 const RESULTS_HINT="Who they beat and how: stronger opponents and finishes count more";
 // Each skill includes its own defence (2026-11-24), so there is no separate Defence bar for rated fighters.
 const SKILL_IDS=['striking','wrestling','grappling'];
 const V2_METERS=[['results','Results'],['striking','Striking'],['wrestling','Wrestling'],['grappling','Grappling'],['form','Form']];
 function ratingsNote(pool){
  return 'Results and skill ratings are percentiles against the '+(statsMeta?.ratedByPool?.[pool]||statsMeta?.rated||'all rated')+' rated UFC '+poolWord(pool)+'. '+
   'Results come from every UFC fight, weighting wins over strong opponents and finishes. Skills use the whole UFC career, '+
   'recent fights counting most, and each includes its own defence: what a fighter stops counts as well as what they land. Recent form is out of 100.';
 }
 // Display option A (owner, 2026-11-24): a score out of 100 (50 = average) and the overall rank under it.
 const formEntry=stats=>(stats&&formData?.fighters?.[stats.slug])||null;
 // One rule for every surface (assets/form-rule.js, QA audit C01).
 const formShown=e=>window.BEFNFormRule?window.BEFNFormRule.shown(e):(!!e&&e.certified===true&&Number.isFinite(e.form));
 const formHint=stats=>{
  const e=formEntry(stats);
  if(!e)return FORM_LINE;
  if(e.certified!==true)return 'Form not shown until this record is certified';
  if(!formShown(e))return 'Limited data: fewer than 3 UFC fights in 36 months';
  return 'Going better right now than '+pctileText(e.form)+' in 100 active UFC fighters. '+FORM_LINE;
 };
 const STAGE_CLASS={"Champion":"champ","Title contender":"title","Contender":"contender","Slipping":"slipping",
  "Rising star":"rising","Prospect":"prospect","Breakout":"breakout","Inactive":"inactive","Established":"established"};
 const BADGE_CLASS={"On fire":"fire","Cooling":"cooling","Inactive risk":"risk","Out injured":"injured"};
 // Stage chip, badges and "UFC #n · form #m", the same as the Fighters hub (handover section 7).
 function formTagsHTML(stats){
  const e=formEntry(stats);
  if(!e)return '';
  const chips=['<span class="befn-form-chip is-'+(STAGE_CLASS[e.stage]||'established')+'">'+escapeHTML(e.stage)+'</span>']
   .concat((e.badges||[]).map(b=>'<span class="befn-form-chip is-'+(BADGE_CLASS[b]||'risk')+'">'+escapeHTML(b)+'</span>'));
  const ranks=Number.isInteger(e.rank)&&e.rank>=1&&e.rank<=15&&Number.isInteger(e.formRank)?
   '<p class="befn-form-ranks">UFC #'+e.rank+' · form #'+e.formRank+'</p>':'';
  const why=(e.why||[]).length?'<p class="befn-form-why">'+escapeHTML(e.why.join(' · '))+'</p>':'';
  return '<div class="befn-form-tags">'+chips.join('')+'</div>'+ranks+why;
 }
 const headlineBar=r=>Number.isFinite(r?.overall)?r.overall:null;
 // A skill or results rating printed as a 2-decimal score ("99.92"), not "99th" (owner, 28 Nov 2026).
 // Scoring rule book, rule 2 (owner, 28 Nov 2026; format changed by the owner after the third panel round): every number
 // that is not the rating is a percentile, printed the same way on every tab and board as a plain whole number from 1 to
 // 99 ("87" = better than 87 in 100). Only a win chance carries "%", so the two can no longer be confused.
 const pctileText=v=>String(Math.max(1,Math.min(99,Math.round(v))));
 const divPlural=division=>String(division).toLowerCase().replace(/(weight)$/,'$1s');
 // Both comparison groups in one line, so the roster number and the division number are never read as a contradiction.
 const betterThanIn=(roster,pool,d,division)=>'Better than '+pctileText(roster)+' in 100 rated UFC '+poolWord(pool)+' · '+pctileText(d)+' in 100 '+divPlural(division);
 const hasFine=(r,id)=>id==='results'?Number.isFinite(r?.results?.score):Number.isFinite(r?.skills?.[id]?.score);
 // Overall and Form to 2 decimal places on every page (assets/form-rule.js score()).
 const dec2=v=>window.BEFNFormRule?.score?window.BEFNFormRule.score(v):Number(v).toFixed(2);
 const headlineHTML=v=>Number(v).toFixed(1)+'<small>%</small>';
 const rankHTML=r=>Number.isInteger(r?.overallRank)&&Number.isInteger(r?.rankOf)?
  '<p class="befn-pro-standing"><strong>#'+r.overallRank+'</strong> of '+r.rankOf+' rated UFC '+poolWord(r.pool)+'</p>':'';
 function scoreTier(value){
  return value===null?'unrated':value>=90?'legendary':value>=80?'emerald':value>=70?'lime':value>=50?'amber':'red';
 }
 function metricValue(row,type){
  if(type==='count')return String(row.value);
  return type==='pct'?Math.round(row.value)+'%':row.value.toFixed(1);
 }

 const highlightGroups={slpm:'Striking',sapm:'Defence',diff:'Striking',kd:'Power',td:'Wrestling',control:'Control',net:'Control',sub:'Grappling',acc:'Striking',tdDef:'Defence',ko:'Power',submission:'Grappling'};
 function renderPerformanceHighlights(f,v3){
  if(!ufcV3||ufcV3.schema<4||v3.recent.filter(b=>b.outcome!=='NC').length<3)return '';
  const choices=ufcV3.boards.flatMap(b=>{
   const m=v3.metrics?.[b.id];if(!m||m.bouts<3||m.bouts>5||!Number.isFinite(m.value))return [];
   if(b.type==='count'&&(m.value<1||m.value!==countFromRecent(v3,b.id)))return [];
   const division=null; // old V3 division ranks are not used (see badge note below)
   const all=Number.isInteger(m.rank)?m.rank:null;
   if(![division,all].some(n=>n!==null&&n>=1&&n<=30))return [];
   const divisionSize=m.divisionEligible||m.divisionalEligible||0;
   const strength=Math.min(division&&divisionSize>=3?division/divisionSize:Infinity,all&&b.eligible>=3?all/b.eligible:Infinity);
   const value=['control','net'].includes(b.id)?(m.value<0?'−':'')+Math.floor(Math.abs(m.value)/60)+':'+String(Math.round(Math.abs(m.value)%60)).padStart(2,'0'):metricValue(m,b.type==='def'?'pct':b.type);
   return [{id:b.id,label:b.label,group:highlightGroups[b.id]||'Other',value,division,all,strength,best:Math.min(division||Infinity,all||Infinity)}];
  }).sort((a,b)=>a.strength-b.strength||a.best-b.best);
  const selected=[],counts={};
  for(const x of choices){if(selected.length>=4)break;if((counts[x.group]||0)>=2)continue;selected.push(x);counts[x.group]=(counts[x.group]||0)+1}
  if(!selected.length)return '';
  return '<section class="befn-performance-highlights" aria-label="Performance highlights"><header><h3>Performance Highlights</h3><small>Top 30 · Recent UFC performance</small></header>'+
   '<div class="befn-highlight-grid">'+selected.map(x=>'<div class="befn-highlight-slot"><div class="befn-highlight-card '+(x.best<=3?'is-podium':x.best<=10?'is-elite':'')+'">'+
    '<span>'+escapeHTML(x.label)+'</span><strong>'+escapeHTML(x.value)+'</strong><footer>'+
    // Old V3 division ranks came from a 20-fighter division list ("#1 of 2");
    // only UFC-wide ranks are shown until the leaderboards use official divisions.

    (x.all&&x.all<=30?'<b class="'+(x.all<=10?'is-gold':'')+'">#'+x.all+' All UFC</b>':'')+
    '</footer></div></div>').join('')+'</div></section>';
 }
 // KO/TKO or submission wins among the fights a V3 entry lists, by the build's own rule (snake case read as words).
 function countFromRecent(v3,id){
  return (v3?.recent||[]).filter(b=>b&&b.outcome==='W'&&(id==='ko'?/\b(?:ko|tko|knockout)\b/:/\bsubmission\b|\btap(?:ped)?\b/)
   .test(String(b.method||'').toLowerCase().replace(/_/g,' '))).length;
 }
 function v3Context(){
  if(!ufcV3)return {population:null,opponents:null};
  if(!v3Population)v3Population=engine.buildV3Population(ufcV3);
  if(!v3Opponents)v3Opponents=engine.buildOpponentQuality(ufcV3,v3Population);
  return {population:v3Population,opponents:v3Opponents};
 }
 // Only positive bands are shown; a weaker or unknown opponent gets no chip.
 const opponentBand=q=>!Number.isFinite(q)?null:q>=.75?'Elite':q>=.6?'Strong':null;
 function opponentPhoto(name){
  const local=window.BEFNLocalImages?.url?.(name,'thumb');
  const known=byName.get(norm(name))?.photo;
  const url=[local,known].find(u=>typeof u==='string'&&/^(https:\/\/|assets\/|\/assets\/)/.test(u));
  const initials=String(name||'').split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase();
  return '<span class="befn-pro-opp-photo" aria-hidden="true"><b>'+escapeHTML(initials)+'</b>'+
   (url?'<img src="'+escapeHTML(url)+'" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">':'')+'</span>';
 }
 const statsTitle=stats=>statsDivisions?.divisions?.[stats.divisionSlug]?'Numbers vs '+statsDivisions.divisions[stats.divisionSlug].label:'Numbers';
 function proSection(id,title,note,body,extra){
  return '<section class="befn-pro-card befn-pro-'+id+(extra?' '+extra:'')+'" data-pro-section="'+id+'">'+
   '<header><h3>'+escapeHTML(title)+'</h3>'+(note?'<small>'+escapeHTML(note)+'</small>':'')+'</header>'+body+'</section>';
 }
 function proMeter(label,score,percentile,tier,hint,extra){
  const valid=Number.isFinite(score);
  // Design A (owner, 2026-11-25): a rating with no value is omitted, never shown as "Not rated".
  if(!valid)return '';
  return '<div class="befn-pro-meter is-'+tier+'">'+
   '<div class="befn-pro-meter-head"><span>'+escapeHTML(label)+'</span><b'+(valid?'':' class="is-unrated"')+'>'+
   (valid?(percentile==='pctile'?pctileText(score):percentile==='plain'?dec2(score):percentile?ordinal(score)+' <small>pct</small>':score+' <small>/ 100</small>'):'Not rated')+'</b></div>'+
   '<span class="befn-pro-track" '+(valid?'role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+score+'"':
    'role="img" aria-label="Not rated: insufficient evidence"')+' title="'+escapeHTML(label)+'"><span style="width:'+
   (valid?Math.max(2,Math.min(100,score)):0)+'%"></span></span>'+
   (hint?'<small class="befn-pro-meter-hint">'+escapeHTML(hint)+'</small>':'')+(extra||'')+'</div>';
 }
 // Phase 3 step 2: last-five tiles for announced UFC bouts (data/ufc-card-snapshots.json, built hourly).
 let cardSnapshots=null;
 fetch("data/ufc-card-snapshots.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d?.schema!==1||!d.fighters)return;
  cardSnapshots=d;
  for(const el of document.querySelectorAll(".befn-fight-snapshot:not([data-tiles])"))el.remove();
  schedule();
 }).catch(()=>{});
 // Attribute scores are on for readers. Kill switch: BEFN_FEATURES.snapshotScores=false or ?snapshotScores=off.
 // The file is not requested while the switch is off.
 let cardScores=null;
 if(window.BEFNSnapshotTiles?.scoresEnabled(window))fetch("data/ufc-card-scores.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d?.schema!==1||!Array.isArray(d.events))return;
  cardScores=d;
  for(const el of document.querySelectorAll(".befn-fight-snapshot:not([data-scores])"))el.remove();
  schedule();
 }).catch(()=>{});
 // Scores tab (owner, 28 Nov 2026): the BEFN ratings from each fighter's profile, with the card's last-five Power under
 // "More scores". The ratings come from data/ufc-stats/leaderboards.json (the profile's numbers, 2 decimals) and Form
 // from data/ufc-fighter-form.json under the profile's rule. That file is fetched when a snapshot is first opened, not
 // with the page, so the Fights page is no heavier; the snapshot redraws with the tab once it arrives.
 let ratingIndex=null;
 function ratingsByName(T){
  if(ratingIndex||!boardData)return ratingIndex;
  const f=boardData.ratingFields||[],at=k=>f.indexOf(k);
  ratingIndex=new Map();
  for(const row of boardData.ratings||[]){
   const who=boardData.fighters[row[at("fighter")]];if(!who)continue;
   const v=k=>Number.isFinite(row[at(k)])?row[at(k)]:null;
   ratingIndex.set(T.fold(who[1]),{slug:who[0],chance:v("overall"),pool:row[at("pool")]||null,results:v("resultsScore"),striking:v("strikingScore"),wrestling:v("wrestlingScore"),grappling:v("grapplingScore")});
  }
  return ratingIndex;
 }
 function scoresFor(article,names){
  const T=window.BEFNSnapshotTiles;
  if(!T||!T.ratingsHTML)return "";
  const card=article.closest("#upcoming-cards-root [data-upcoming-card]");
  if(!card)return "";
  const idx=ratingsByName(T);
  if(!idx)return "";
  const sides=names.map(n=>{
   const r=idx.get(T.fold(n));if(!r)return null;
   const e=formData?.fighters?.[r.slug];
   return {...r,form:formShown(e)?e.form:null};
  });
  const power=cardScores?T.lookupScores(cardScores,card.dataset.upcomingCard||"",names):null;
  // Rule 6: head to head is always a chance. Each published rating is a chance against the pool average, so the chance
  // A beats B is the logistic of the difference of their log-odds (the pool slope cancels). Same pool only.
  const lo=c=>Math.log(c/(100-c)),[a,b]=sides;
  const h2h=a&&b&&Number.isFinite(a.chance)&&Number.isFinite(b.chance)&&a.pool&&a.pool===b.pool?100/(1+Math.exp(-(lo(a.chance)-lo(b.chance)))):null;
  return T.ratingsHTML({sides,power,h2h},names,{esc:escapeHTML});
 }
 function tilePair(article,names){
  const T=window.BEFNSnapshotTiles;
  if(!T||!cardSnapshots)return null;
  if(!article.closest("#upcoming-cards-root"))return null;
  const card=article.closest("[data-upcoming-card]");
  return T.lookup(cardSnapshots,card?.dataset?.upcomingCard||"",names);
 }
 function tilesFor(article,names){
  const T=window.BEFNSnapshotTiles,pair=tilePair(article,names);
  return pair?T.html(pair[0],pair[1],{esc:escapeHTML}):"";
 }
 // Phase 3 redesign (layout B): tale of the tape from data/ufc-fighter-tape.json and cutouts from data/ufc-cutout-register.json.
 // Both are optional. Without them the snapshot still renders, with dashes and photo discs instead.
 let fighterTape=null,cutoutRegister=null,fighterCountries=null,tapeEdges=null;
 // History edges under Age and Reach (owner, 14 Dec 2026): data/ufc-tape-edges.json, optional like the tape.
 fetch("data/ufc-tape-edges.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d?.schema!==1)return;
  tapeEdges=d;
  for(const el of document.querySelectorAll(".befn-fight-snapshot[data-b]:not([data-edges])"))el.remove();
  schedule();
 }).catch(()=>{});
 fetch("data/ufc-fighter-tape.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d?.schema!==1||!d.fighters)return;
  fighterTape=d;
  for(const el of document.querySelectorAll(".befn-fight-snapshot[data-b]:not([data-tape])"))el.remove();
  schedule();
 }).catch(()=>{});
 // Read with the standard cut-out list (assets/cutout-std.js), so a snapshot drawn with data-cuts has its standard figures.
 Promise.all([fetch("data/ufc-cutout-register.json").then(r=>r.ok?r.json():null),window.BEFNCutoutStd?window.BEFNCutoutStd.load():null]).then(([d])=>{
  if(!d?.cutouts)return;
  cutoutRegister=d.cutouts;
  for(const el of document.querySelectorAll(".befn-fight-snapshot[data-b]:not([data-cuts])"))el.remove();
  schedule();heroCutout();
 }).catch(()=>{});
 // Gym under each fighter's form on upcoming UFC cards. Optional: without the file the card is unchanged. Re-render when it arrives.
 let fighterGyms=null;
 fetch("data/ufc-fighter-gyms.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d?.schema!==1||!d.fighters)return;
  fighterGyms=d.fighters;
  for(const el of document.querySelectorAll(".befn-fight-snapshot[data-b]:not([data-gyms])"))el.remove();
  schedule();
 }).catch(()=>{});
 // Flag on the cutout disc. Optional: a fighter with no country keeps the red disc. Re-render when it arrives.
 fetch("data/ufc-fighter-countries.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d?.schema!==1||!d.fighters)return;
  fighterCountries=d.fighters;
  for(const el of document.querySelectorAll(".befn-fight-snapshot[data-b]:not([data-flags])"))el.remove();
  schedule();heroCutout(true);
 }).catch(()=>{});
 // Boxing face-off (owner, 24 Nov 2026): boxing cutouts from data/boxing-cutout-register.json. Optional, like the UFC ones.
 let boxingCutouts=null;
 Promise.all([fetch("data/boxing-cutout-register.json").then(r=>r.ok?r.json():null),window.BEFNCutoutStd?window.BEFNCutoutStd.load():null]).then(([d])=>{
  if(!d?.cutouts)return;
  boxingCutouts=d.cutouts;
  for(const el of document.querySelectorAll('.befn-fight-snapshot[data-sport="boxing"]:not([data-bcuts])'))el.remove();
  schedule();
 }).catch(()=>{});
 // Snapshot figure (owner decision 7, 1 Dec 2026): the UFC fighter's standard cut-out (assets/cutout-std.js), else null,
 // which leaves the space empty (no photo in a disc, no flag disc).
 function figureFor(entry,name){
  const slug=entry?.slug,url=slug&&window.BEFNCutoutStd?window.BEFNCutoutStd.first(["ufc","champion"],slug,"l"):"";
  return url?{cutout:url}:null;
 }
 const formLetters=p=>latestRows(p).map(x=>{
  const r=String(x.outcome||x.result||"").toUpperCase().trim();
  return r==="W"||r==="WIN"?"W":r==="L"||r==="LOSS"?"L":r==="NC"||r==="NO CONTEST"?"NC":"D";
 });
 // How each of those fights ended, for the result chips (owner, 4 Dec 2026: KO, TKO, SUB, DEC in place of W and L).
 const formMethods=p=>latestRows(p).map(x=>x.method||"");
 // Ratings v2: per-fighter files from scripts/build-ufc-stats.py, loaded on
 // demand (names.json maps display names to provider slugs).
 const statsNames=new Map(),statsCache=new Map(),statsPending=new Set();
 let statsMeta=null,statsDivisions=null;
 fetch("data/ufc-stats/divisions.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d?.schema===1&&d.divisions){statsDivisions=d;update();}
 }).catch(()=>{});
 // One Form score for the profile and the Fighters hub (docs/design/FIGHTERS-HUB-FORM.md, owner 2026-11-24):
 // data/ufc-fighter-form.json, built by scripts/build-ufc-fighter-form.py. Form is a percentile among active UFC
 // fighters; it is shown beside the BEFN rating (Overall), never compared with it.
 let formData=null;
 fetch("data/ufc-fighter-form.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d?.schema!==1||!d.fighters)return;
  formData=d;update();
  if(boardData)window.dispatchEvent(new CustomEvent("befn:boards"));
 }).catch(()=>{});
 const namesLoading=fetch("data/ufc-stats/names.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d?.schema!==1||!d.names)return;
  statsMeta=d;
  for(const [k,v] of Object.entries(d.names))statsNames.set(k,v);
  applyOverall();update();
 }).catch(()=>{});
 // R2 verified career view: both files are tiny; the flag is OFF in the repository.
 let careerFlags=null,careerList=null;
 fetch("data/ufc-v4-flags.json").then(r=>r.ok?r.json():null).then(d=>{careerFlags=d;}).catch(()=>{})
  .then(()=>(careerFlags?.verifiedCareerView===true||careerFlags?.periodViews===true)?fetch("data/ufc-v4-certified-careers.json").then(r=>r.ok?r.json():null).then(d=>{careerList=d;}).catch(()=>{}):null)
  .then(()=>update());
 // Bonus counts per fighter slug (scripts/build-ufc-bonuses.py). Optional: no file, no section.
 let bonusDoc=null;
 fetch("data/ufc-bonuses.json").then(r=>r.ok?r.json():null).then(d=>{bonusDoc=d;update();}).catch(()=>{});
 const bonusSection=stats=>{const b=window.BEFNStatsProfile?.bonuses?.(stats?.slug,bonusDoc,k=>window.BEFNCutoutStd?window.BEFNCutoutStd.first(['ufc','champion'],k,'s'):'');return b?proSection('bonuses','Bonuses','Fight and Performance of the Night',b):'';};
 const careerFor=stats=>window.BEFNStatsProfile.careerState(stats,careerList,careerFlags);
 // Overall (all-promotion) records from scripts/build-ufc-overall-records.py. A fighter without one
 // keeps showing the UFC record, labelled as that.
 const overallRecords=new Map();
 let overallLoaded=false;
 const sharedNames=new Set();
 const overallLoading=fetch("data/ufc-overall-records.json").then(r=>r.ok?r.json():null).then(d=>{
  if(d?.schema!==1||!d.records)return;
  for(const [k,v] of Object.entries(d.records))overallRecords.set(k,v);
  for(const n of d.sharedNames||[])sharedNames.add(n);
 }).catch(()=>{}).then(()=>{overallLoaded=true;applyOverall();update();});
 const recordText=r=>r.W+"–"+r.L+(r.D?"–"+r.D:"")+(r.NC?" ("+r.NC+" NC)":"");
 // The saved profile records (the reviewed files and the older roster) are from the day each was checked and go stale
 // after the next fight. Where the stats build holds the fighter, the header and cards use the overall record
 // instead (saved record plus UFC fights since). A name two fighters share is never matched on the name alone.
 function applyOverall(){
  if(!overallLoaded||!statsMeta)return;
  for(const f of profiles){
   if(!isUfcProfile(f)||f.recordLabel==="Overall record")continue;
   const key=norm(f.name);
   if(sharedNames.has(key))continue;
   const o=overallRecords.get(f.statsSlug||statsNames.get(key));
   if(o){f.record=recordText(o);f.recordLabel="Overall record";}
  }
  const open=document.querySelector("#fighterDialog .befn-pro-record");
  const cur=open&&document.querySelector("#fighterDialog .befn-profile-insights[data-befn-profile]");
  const pf=cur&&byId.get(cur.dataset.befnProfile);
  if(pf&&pf.recordLabel==="Overall record"){open.querySelector("strong").textContent=pf.record;open.querySelector("span").textContent=pf.recordLabel;}
 }
 // A fighter the stats build holds takes a rating from that build or from
 // nowhere; until names.json has loaded we do not yet know, so show no number.
 const ratedByBuild=f=>!!f?.statsSlug||!statsMeta||statsNames.has(norm(f?.name));
 const noScore=stats=>stats?'Unrated':'—';
 // A fighter who has left the UFC (owner, 30 Nov 2026: profiles for every fighter since UFC 28) is never rated: BEFN
 // rates the active roster only. Their file holds UFC fights since UFC 28 alone, so the record says so.
 const departedNote=stats=>'<p class="befn-pro-note" data-pa-about>'+(stats?.ratings?
  'The BEFN rating here is the one after their last UFC fight, worked out today\'s way from every UFC fight since November 2000; percentiles and ranks are against the UFC fighters active at that time.':
  'Not rated: fewer than 3 UFC fights with full statistics.')+
  ' The record, fights and statistics cover UFC fights since November 2000 (UFC 28) only.</p>';
 // A fighter with one or two measured fights is rated provisionally (scripts/ufc_ratings.py): the same percentiles,
 // placed against the established roster, and clearly tagged. They are never counted in the roster or a leaderboard.
 const provisionalNote=r=>'Provisional: based on '+r.sample.statFights+' measured UFC '+(r.sample.statFights===1?'fight':'fights')+
  '. A full rating needs '+(r.sample.minimum||3)+'. Percentiles are placed against the '+(statsMeta?.ratedByPool?.[r.pool]||statsMeta?.rated||'rated')+' established UFC '+poolWord(r.pool)+' and do not change theirs.';
 // A fighter's stats file: data/ufc-stats/fighters/ for the active roster, departed/ for fighters who have left the UFC
 // (owner, 30 Nov 2026). The folder the name list points to is tried first, then the other one.
 const statsSlugAliases=new Map([["aleksei-kunchenko","alexey-kunchenko"],["philip-de-fries","phil-de-fries"]]);
 const canonicalStatsSlug=slug=>statsSlugAliases.get(slug)||slug;
 function fetchStatsFile(slug){
  slug=canonicalStatsSlug(slug);
  const active=[...statsNames.values()].includes(slug);
  const dirs=active?["fighters","departed"]:["departed","fighters"];
  const get=dir=>fetch("data/ufc-stats/"+dir+"/"+encodeURIComponent(slug)+".json").then(r=>r.ok?r.json():null).catch(()=>null);
  return get(dirs[0]).then(d=>d||get(dirs[1]));
 }
 // Fights grouped by year (owner, 1 Dec 2026, quick win 7; mock-up "Fight history grouped by year"). Newest year first,
 // each with its W-L(-D) for the year; the newest two years open, older ones closed (the reader's choice is kept while
 // the profile redraws). A row: result, opponent (a link when BEFN has their profile), the opponent's UFC record going
 // in when their own file allows it, how and when it ended, event and date, and the round-by-round totals.
 // No referee: the stats build does not hold one. bands: [[boutId,{q,band}]] for the recent fights only, as before.
 // The opponent's name opens their profile (owner, 4 Dec 2026: "i should be able to tap these names and get to their
 // profile"). Every slug the stats build gives an opponent has a profile file (departed fighters included); a name with no
 // slug stays plain text. A plain link, as DIRECTION.md asks of fighter names.
 const oppName=b=>b.opponentSlug&&/^[a-z0-9-]+$/.test(String(b.opponentSlug))?
  '<a class="befn-opp-link" href="#fighter/ufc--'+encodeURIComponent(b.opponentSlug)+'">'+escapeHTML(b.opponent)+'</a>':escapeHTML(b.opponent);
 const yearsOpen=new Map();  // stats slug -> Map(year -> open)
 function yearsHTML(stats,bands){
  const SP=window.BEFNStatsProfile,slug=stats.slug,band=new Map(bands||[]);
  const keep=yearsOpen.get(slug)||new Map();
  const row=b=>{
   const [symbol,klass]=resultSymbol(b.outcome,STATS_METHOD[b.method]||b.method);
   const opp=b.opponentSlug&&statsCache.has(b.opponentSlug)?SP.recordThenText(SP.recordThen(statsCache.get(b.opponentSlug),b,slug)):null;
   const rec=opp===null&&b.opponentSlug?'<small class="bsp-yr-opp" data-opp-rec="'+escapeHTML(b.opponentSlug+'|'+b.boutId)+'" hidden></small>':
    opp?'<small class="bsp-yr-opp">'+escapeHTML(opp)+'</small>':'';
   const bd=band.get(String(b.boutId)),ev=b.event?(globalThis.BEFNEventTitle||(t=>t))(b.event):'';
   return '<li class="'+klass+'">'+opponentPhoto(b.opponent)+
    '<div class="befn-pro-fight-main"><span class="bsp-yr-who"><strong class="befn-v3-opponent befn-nm">'+oppName(b)+'</strong>'+rec+'</span>'+
    '<span class="befn-v3-method">'+escapeHTML(SP.boutText(b))+'</span>'+
    '<span class="bsp-yr-ev">'+(ev?escapeHTML(ev)+' · ':'')+'<time class="befn-v3-date" datetime="'+escapeHTML(b.date)+'">'+escapeHTML(SP.longDate(b.date))+'</time></span></div>'+
    '<div class="befn-pro-fight-side"><span class="befn-power-result '+klass+'">'+symbol+'</span>'+
    (bd?.band?'<small class="befn-pro-opp is-'+bd.band.toLowerCase()+'" title="Opponent strength: '+Math.round(bd.q*100)+'th percentile">'+bd.band+' opp.</small>':'')+
    '</div>'+SP.fightDetail(stats,{boutId:b.boutId,date:b.date,opponent:b.opponent})+'</li>';
  };
  const groups=SP.yearGroups(stats);
  return '<div class="bsp-years">'+groups.map((g,i)=>{
   const open=keep.has(g.year)?keep.get(g.year):i<2,n=g.fights.length;
   const tone=g.W>g.L?'is-w':g.L>g.W?'is-l':'is-d';
   return '<details class="bsp-yr" data-year="'+g.year+'" data-yr-slug="'+escapeHTML(slug)+'"'+(open?' open':'')+'>'+
    '<summary><span class="bsp-yr-y">'+g.year+'</span><span class="bsp-yr-sum">'+n+(n===1?' fight':' fights')+' · <b class="'+tone+'">'+escapeHTML(SP.tally(g))+'</b></span></summary>'+
    '<ul class="befn-v3-fights befn-pro-fight-list">'+g.fights.map(row).join('')+'</ul></details>';
  }).join('')+'</div>'+
   // The career line (verified or on record) still goes to "About this profile"; every fight is listed above.
   SP.history(stats,(stats.fights||[]).map(b=>b.boutId),careerFor(stats));
 }
 // Opponents' records going in: their files are fetched only for the years that are open, once each, and the rows are
 // filled in place (no redraw, so an open round-by-round panel stays open).
 const oppAsked=new Set();
 function fillOppRecords(){
  const SP=window.BEFNStatsProfile;if(!SP?.recordThen)return;
  for(const el of document.querySelectorAll('#fighterDialog .bsp-yr[open] [data-opp-rec]')){
   const [opp,bout]=el.dataset.oppRec.split('|'),self=el.closest('.bsp-yr')?.dataset.yrSlug;
   if(statsCache.has(opp)){
    const fight=statsCache.get(self)?.fights?.find(x=>String(x.boutId)===bout);
    const t=SP.recordThenText(SP.recordThen(statsCache.get(opp),fight,self));
    el.removeAttribute('data-opp-rec');
    if(t){el.textContent=t;el.hidden=false;}else el.remove();
    continue;
   }
   if(oppAsked.has(opp))continue;
   oppAsked.add(opp);
   fetchStatsFile(opp).then(d=>{if(!statsCache.has(opp))statsCache.set(opp,d?.schema===1?d:null);fillOppRecords();}).catch(()=>{});
  }
 }
 document.addEventListener('toggle',e=>{
  const d=e.target;
  if(!d?.classList?.contains('bsp-yr'))return;
  const slug=d.dataset.yrSlug;
  if(!yearsOpen.has(slug))yearsOpen.set(slug,new Map());
  yearsOpen.get(slug).set(d.dataset.year,d.open);
  if(d.open)fillOppRecords();
 },true);
 function statsFor(f){
  const slug=f?.statsSlug||statsNames.get(norm(f?.name));
  if(!slug)return null;
  if(statsCache.has(slug))return statsCache.get(slug);
  if(!statsPending.has(slug)){
   statsPending.add(slug);
   fetchStatsFile(slug)
    .then(d=>{statsCache.set(slug,d?.schema===1?d:null);update();})
    .catch(()=>statsCache.set(slug,null));
  }
  return null;
 }
 // #fighter/ufc--<slug> reaches every fighter in the stats build. The reviewed
 // profile opens where one exists and the name is unambiguous; otherwise the
 // page is made from that fighter's own stats file and nothing else. These are
 // not added to the Fighters directory, and certify nothing.
 // A departed fighter whose whole UFC career is held reads "UFC record 2007–2021" (owner, 9 Dec 2026: Demian Maia read
 // "since 2000"); one who also fought before UFC 28 keeps "UFC record since 2000" (no ufcDebut in the stats file).
 const departedRecordLabel=d=>{const a=String(d?.ufcDebut||"").slice(0,4),b=String(d?.lastFight||"").slice(0,4);
  return /^\d{4}$/.test(a)?"UFC record "+a+(/^\d{4}$/.test(b)&&b!==a?"–"+b:""):"UFC record since 2000";};
 const statsProfiles=new Map();
 const STATS_METHOD={ko:"KO",tko:"TKO",ko_tko:"KO/TKO",sub:"Submission",dec:"Decision",draw:"Draw",nc:"No contest",dq:"DQ"};
 function statsProfile(id,ready){
  const slug=canonicalStatsSlug(/^ufc--([a-z0-9-]+)$/.exec(id||"")?.[1]);
  if(!slug)return null;
  if(statsMeta&&overallLoaded&&statsCache.get(slug)){
   const d=statsCache.get(slug),known=byName.get(norm(d.name));
   if(known&&isUfcProfile(known)&&statsNames.get(norm(d.name))===slug)return known;
   if(!statsProfiles.has(slug)){
    const c=d.windows?.career||{},ranked=Number.isInteger(d.officialRank)&&d.officialRank>0;
    // A departed fighter carries the profile slug, so the hero finds the cut-out the photo runner made under it.
    const f={id:"ufc--"+slug,statsSlug:slug,...(d.departed?{slug}:{}),noPortrait:statsNames.get(norm(d.name))!==slug,name:d.name,sport:"MMA",organisation:"UFC",division:d.division||"",credentials:[],
     category:d.champion?"Champion":ranked?"Ranked #"+d.officialRank:d.departed?"Former UFC fighter":"UFC fighter",
     recordLabel:overallRecords.has(slug)?"Overall record":d.departed?departedRecordLabel(d):"UFC record",
     record:overallRecords.has(slug)?recordText(overallRecords.get(slug)):c.fights?recordText(c):"",
     latest:(d.fights||[]).slice(0,5).map(b=>({date:b.date,opponent:b.opponent,outcome:b.outcome,method:STATS_METHOD[b.method]||""}))};
    statsProfiles.set(slug,f);byId.set(f.id,f);
   }
   const f=statsProfiles.get(slug);
   if(id!==f.id)byId.set(id,f);
   return f;
  }
  Promise.all([namesLoading,overallLoading]).then(()=>fetchStatsFile(slug)).then(d=>{
   if(d?.schema!==1||!statsMeta)return;
   statsCache.set(slug,d);ready?.();
  }).catch(()=>{});
  return null;
 }
 function driverValue(d){
  if(!Number.isFinite(d.value))return 'not measured';
  return d.unit==='pct'?Math.round(d.value*100)+'%':d.value.toFixed(2);
 }
 function driversHTML(drivers){
  const rows=(drivers||[]).filter(d=>d&&d.label);
  if(!rows.length)return '';
  return '<details class="befn-pro-drivers"><summary>What drives this</summary><ul>'+rows.map(d=>
   '<li><span>'+escapeHTML(d.label)+'</span><b>'+escapeHTML(driverValue(d))+'</b>'+
   '<small>'+(Number.isFinite(d.score)?d.score+'/100':'—')+' · '+Math.round(d.weight*100)+'% of rating</small></li>').join('')+
   '</ul></details>';
 }
 function renderV3Profile(f,v3,kind){
  const fresh=freshRows(f);
  if(fresh)v3={...v3,recent:fresh};
  // The V3 build ships metrics only; ratings come from the shared engine
  // unless a reviewed score has been stored in the data file.
  const ctx=v3Context();
  const computed=engine.evaluateV3(v3,{asOf:ufcV3?.asOf,credentials:[],
   population:ctx.population,opponents:ctx.opponents});
  const computedById=Object.fromEntries(computed.ratings.map(r=>[r.id,r]));
  const stored=id=>Number.isFinite(v3.technical?.[id]?.score);
  const technicalScore=id=>stored(id)?v3.technical[id].score:
   Number.isFinite(computedById[id]?.score)?computedById[id].score:null;
  const isPercentileV1=id=>!stored(id)&&computedById[id]?.scale==="percentile";
  // Ratings v2 (whole UFC career, recency-weighted, roster + division percentiles)
  // replace the last-five V3 ratings as soon as the fighter's stats file loads.
  const stats=statsFor(f),v2=(stats?.ratings?.eligible||stats?.ratings?.provisional)?stats.ratings:null;
  const SP=window.BEFNStatsProfile;
  // The stats build's own numbers, unaltered: the UFC stats page shows the same
  // ones. Credentials are displayed, but their points stay off (#106, release R4).
  const v2Score=id=>{
   if(id==='form'){const e=formEntry(stats);return formShown(e)?e.form:null;}
   // 2-decimal score when the stats build publishes it (owner, 28 Nov 2026), else the whole percentile.
   if(id==='results')return Number.isFinite(v2.results?.score)?v2.results.score:Number.isFinite(v2.results?.percentile)?v2.results.percentile:null;
   const fine=v2.skills?.[id]?.score,base=v2.skills?.[id]?.roster;
   return Number.isFinite(fine)?fine:Number.isFinite(base)?base:null;
  };
  const technicalScoreV1=technicalScore;
  const built=ratedByBuild(f);
  const ratingScore=id=>v2?v2Score(id):built?null:technicalScoreV1(id);
  const isPercentile=id=>v2?'pctile':!built&&isPercentileV1(id);
  const score=v2?(Number.isFinite(v2.overall)?v2.overall:null):built?null:Number.isFinite(v3.power)?v3.power:computed.overall;
  const tier=scoreTier(v2?headlineBar(v2):score);
  // Six bars once rated, and also while the stats file is still loading (same layout, empty), so nothing jumps.
  const ratings=v2||(built&&!stats)?V2_METERS:[['striking','Striking'],['wrestling','Wrestling'],['grappling','Grappling'],['defence','Defence'],['form','Recent Form']];
  const readableLabels={
   slpm:'Significant strikes landed per minute',sapm:'Significant strikes absorbed per minute',
   diff:'Net significant strikes per 15 min',kd:'Knockdowns per 15 min',
   td:'Takedowns per 15 min',control:'Control time per 15 min',
   net:'Net control time per 15 min',sub:'Submission attempts per 15 min',
   acc:'Significant strike accuracy',tdDef:'Takedown defence',
   ko:'KO/TKO wins',submission:'Submission wins'
  };
  const qualifiedRank=m=>{
   const qualified=v3.recent.filter(x=>x.outcome!=='NC').length>=3&&m.bouts>=3;
   return qualified&&ufcV3.schema>=4&&Number.isInteger(m.rank)?m.rank:null;
  };
  const statRows=ufcV3.boards.filter(b=>v3.metrics[b.id]).map(b=>{
   const m=v3.metrics[b.id];
   const rank=qualifiedRank(m);
   const topTen=Number.isInteger(rank)&&rank>=1&&rank<=10;
   const label=readableLabels[b.id]||b.label;
   const value=b.id==='control'||b.id==='net'
    ?(m.value<0?'−':'')+Math.floor(Math.abs(m.value)/60)+':'+String(Math.round(Math.abs(m.value)%60)).padStart(2,'0')
    :metricValue(m,b.type==='def'?'pct':b.type);
   return '<li class="'+(topTen?'is-top-ten':'')+'"><span>'+escapeHTML(label)+'</span><strong>'+escapeHTML(value)+'</strong>'+
    (topTen?'<b class="befn-v3-top-ten">TOP 10 · UFC-WIDE</b>':'')+
    '<small>'+(rank?'UFC-wide rank #'+rank+' of '+b.eligible+' eligible':'Ranking requires at least 3 measured UFC fights and recalculation')+
    ' · '+m.bouts+' recorded '+(m.bouts===1?'fight':'fights')+'</small></li>';
  }).join('');
  const decided=v3.recent.filter(b=>['W','L','D'].includes(b.outcome));
  const record=['W','L','D'].map(x=>decided.filter(b=>b.outcome===x).length);
  const recordText=decided.length?record[0]+'–'+record[1]+(record[2]?'–'+record[2]:''):'—';
  // Fixed nine-tile Recent Performance layout. Never invent missing metrics.
  const tiles=[[recordText,'Record',decided.length?decided.length+' fights':'Results unavailable']];
  for(const [id,label] of [
   ['ko','KO/TKO wins'],['submission','Submission wins'],
   ['slpm','Sig. strikes/min'],['acc','Strike accuracy'],
   ['kd','Knockdowns/15 min'],['td','Takedowns/15 min'],
   ['tdDef','TD defence'],['control','Control/15 min']
  ]){
   let metric=v3.metrics?.[id];
   const measured=metric&&Number.isFinite(metric.value)&&
    Number.isInteger(metric.bouts)&&metric.bouts>=1&&metric.bouts<=5;
   let value='—';
   if(measured&&(id==='ko'||id==='submission')&&metric.value!==countFromRecent(v3,id))metric={...metric,value:countFromRecent(v3,id)};
   if(measured){
    value=id==='control'?(metric.value<0?'−':'')+
     Math.floor(Math.abs(metric.value)/60)+':'+
     String(Math.round(Math.abs(metric.value)%60)).padStart(2,'0'):
     metricValue(metric,id==='ko'||id==='submission'?'count':
      id==='tdDef'||id==='acc'?'pct':'rate');
   }
   const rank=measured?qualifiedRank(metric):null;
   tiles.push([value,label,measured?metric.bouts+' of '+Math.min(5,v3.recent.length)+' fights':'Stats unavailable',
    Number.isInteger(rank)&&rank<=30?'#'+rank+' in UFC':null]);
  }
  const form=computedById.form;
  const strength=new Map(v2?(v2.form?.opponents||[]).map(o=>[norm(o.opponent),o.strength]):
   (form?.opponents||[]).map(o=>[norm(o.opponent)+':'+(o.date||''),o.quality]));
  const rosterSize=ctx.population?.skills?.striking?.values?.length;
  const pills=v3.recent.map(b=>{const [s,k]=resultSymbol(b.outcome);return '<span class="befn-power-result '+k+'">'+s+'</span>'}).join('');
  const scorePanel='<aside class="befn-pro-score is-'+tier+'" aria-label="Overall fighter rating">'+
   '<span class="befn-pro-tag">BEFN rating'+(v2?.provisional?' · provisional':'')+'</span>'+
   '<strong class="befn-v3-score">'+(score===null?(built?noScore(stats):'Unrated'):v2?headlineHTML(score):score+'<small>/100</small>')+'</strong>'+
   '<span class="befn-pro-progress" aria-hidden="true"><span style="width:'+(score===null?0:v2?headlineBar(v2)||0:Math.max(0,Math.min(100,score)))+'%"></span></span>'+
   (v2&&score!==null?rankHTML(v2)+'<p class="befn-pro-hint">'+RATING_HINT+'</p>':'')+(v2?formTagsHTML(stats):'')+
   // One classification: the Fighters hub stage chip replaces the older label wherever a Form entry exists.
   '<div class="befn-v3-status befn-scout-classification">'+
   (v3.category!=='Champion'&&!formEntry(stats)?'<span>'+escapeHTML(v3.category)+'</span>':'')+
   (v3.officialRank&&!(formEntry(stats)?.formRank)?'<small>UFC division #'+v3.officialRank+'</small>':'')+'</div>'+
   (pills?'<div class="befn-pro-form"><span>Last '+v3.recent.length+' UFC · '+escapeHTML(recordText)+'</span><div>'+pills+'</div></div>':'')+
   '</aside>';
  const divisionLabel=stats?.division||null;
  const ratingsBody='<div class="befn-pro-meters">'+ratings.map(([id,label])=>{
    const s=ratingScore(id);
    let hint=id==='form'&&v2?formHint(stats):id==='form'&&ctx.opponents?'Weighted to recent fights and opponent strength':id==='results'?RESULTS_HINT:null;
    if(v2&&SKILL_IDS.includes(id)){
     const d=v2.skills?.[id]?.division;
     if(Number.isFinite(d)&&divisionLabel)hint=betterThanIn(s,v2.pool,d,divisionLabel);
    }
    return proMeter(label,s,isPercentile(id),scoreTier(s),hint,v2&&SKILL_IDS.includes(id)?driversHTML(v2.skills?.[id]?.drivers):'');
   }).join('')+'</div>'+
   (v2?.provisional?'<p class="befn-pro-note">'+escapeHTML(provisionalNote(v2))+'</p>':v2?'<p class="befn-pro-note">'+escapeHTML(ratingsNote(v2.pool))+'</p>':
   built?(stats?.departed?departedNote(stats):stats?.ratings?'<p class="befn-pro-note">Unrated: a rating needs '+stats.ratings.sample.minimum+
    ' UFC fights with full round statistics, and this fighter has '+stats.ratings.sample.statFights+'.</p>':''):
   computed.scale==="percentile"?'<p class="befn-pro-note">Skill ratings are percentiles against '+
    (rosterSize||'all rated')+' UFC fighters, from their last five recorded UFC fights. Recent form is out of 100.</p>':'');
  const fightCards='<ul class="befn-v3-fights befn-pro-fight-list">'+v3.recent.map(b=>{
   const [symbol,klass]=resultSymbol(b.outcome);
   const q=v2?strength.get(norm(b.opponent)):strength.get(norm(b.opponent)+':'+(b.date||''));
   const band=opponentBand(q);
   return '<li class="'+klass+'">'+opponentPhoto(b.opponent)+
    '<div class="befn-pro-fight-main"><strong class="befn-v3-opponent">'+oppName(b)+'</strong>'+
    '<span class="befn-v3-method">'+escapeHTML((b.method||'Method unavailable').replaceAll('_',' '))+'</span>'+
    '<time class="befn-v3-date">'+escapeHTML(b.date||'Date unavailable')+'</time></div>'+
    '<div class="befn-pro-fight-side"><span class="befn-power-result '+klass+'">'+symbol+'</span>'+
    (band?'<small class="befn-pro-opp is-'+band.toLowerCase()+'" title="Opponent strength: '+Math.round(q*100)+'th percentile">'+band+' opp.</small>':'')+
    '</div>'+(SP&&stats?SP.fightDetail(stats,{boutId:b.boutId,date:b.date,opponent:b.opponent}):'')+'</li>';
  }).join('')+'</ul>'+(SP&&stats?SP.history(stats,v3.recent.map(b=>b.boutId),careerFor(stats)):'');
  // With the stats file the Fights tab is every UFC fight grouped by year (owner, 1 Dec 2026, quick win 7).
  const byYear=SP?.yearGroups&&stats?.fights?.length?yearsHTML(stats,v3.recent.map(b=>{
   const q=v2?strength.get(norm(b.opponent)):strength.get(norm(b.opponent)+':'+(b.date||''));
   return [String(b.boutId),{q,band:opponentBand(q)}];
  })):'';
  const statsBody=SP&&stats?SP.statsPanel(stats,SP.periodMode(stats,careerList,careerFlags),statsDivisions):'<div class="befn-pro-tiles">'+tiles.map(([value,label,sample,rank])=>
   '<div><strong>'+escapeHTML(value)+'</strong><span>'+escapeHTML(label)+'</span><small>'+escapeHTML(sample)+'</small>'+
   (rank?'<b class="befn-pro-rank">'+escapeHTML(rank)+'</b>':'')+'</div>').join('')+'</div>';
  return '<section class="befn-profile-insights befn-pro-insights" data-befn-profile="'+escapeHTML(f.id)+'" aria-label="UFC fighter profile">'+
   scorePanel+
   (SP&&stats?proSection('overview','At a glance','UFC career',SP.glance(stats)):'')+
   '<div class="befn-pro-grid">'+
   (ratingsBody.includes('befn-pro-meter ')?proSection('ratings','Ratings',rosterSize?'Percentile vs. UFC roster':'UFC ratings',ratingsBody):
    (built&&stats?.departed?departedNote(stats):built&&stats?.ratings&&!v2?'<p class="befn-pro-note" data-pa-about>Unrated: a rating needs '+stats.ratings.sample.minimum+
     ' UFC fights with full round statistics, and this fighter has '+stats.ratings.sample.statFights+'.</p>':''))+
   (byYear?proSection('fights','Fights by year',stats.fights.length+(stats.fights.length===1?' UFC fight':' UFC fights')+' · newest first',byYear):
    proSection('fights','Recent fights','Last five UFC bouts',fightCards))+
   '</div>'+
   // With the stats file, one table against the division average; the older last-five highlights and rank list only without it.
   proSection('stats',SP&&stats?statsTitle(stats):'Recent performance',SP&&stats?'':'Per-fight averages, last five UFC bouts',statsBody+
    (SP&&stats?'':renderPerformanceHighlights(f,v3))+
    (statRows&&!(SP&&stats)?'<details class="befn-v3-statistics befn-v3-rank-full"><summary>All recent statistics</summary><ul class="befn-v3-rank-tiles">'+statRows+'</ul></details>':''))+
   bonusSection(stats)+
   '</section>';
 }
 // UFC stats leaderboards (stage 5): data/ufc-stats/leaderboards.json from the stats build.
 // Ratings are career-based; every other board uses the chosen window. A row needs
 // the file's minimum of complete-stat UFC fights and cage time in that window.
 // Two views (owner, 28 Nov 2026: "leaderboards for each of the ratings and then an area for striking, grappling etc
 // with top 10 on each"): "Top 10s" shows every board as a compact card, grouped; "Full table" is the one long board.
 // The same cards are used on each division page of the Fighters hub (window.BEFNBoards), so the two areas agree.
 // Former UFC champions (owner, 1 Dec 2026: "a little icon for former champions in stats/leaderboards"): a small belt
 // picture beside anyone who has held an undisputed UFC title and is not champion now. data/ufc-former-champions.json
 // comes from scripts/build-ufc-former-champions.py; until it arrives (or if it fails) the boards simply show no belts.
 let exChamps=null,exChampsAsked=false,exChampsAsOf="";
 // BMF title (owner, 3 Dec 2026: "add these to fighters who won these belts"): data/ufc-bmf-title.json lists every fight
 // for it in order; the BMF belt picture goes in the winners' Honours.
 let bmfFights=null,bmfAsOf="";
 function loadExChamps(){
  if(exChampsAsked)return;
  exChampsAsked=true;
  fetch("data/ufc-bmf-title.json").then(r=>r.ok?r.json():null).then(d=>{
   if(d?.schema!==1||!Array.isArray(d.fights))return;
   bmfFights=d.fights.filter(x=>x&&/^\d{4}-\d{2}-\d{2}$/.test(String(x.date||""))&&x.winner).sort((a,b)=>String(a.date).localeCompare(String(b.date)));
   bmfAsOf=typeof d.asOf==="string"?d.asOf:"";
   if(document.querySelector("#fighterDialog[open] .befn-profile-insights[data-befn-profile]"))update();
  }).catch(()=>{});
  fetch("data/ufc-former-champions.json").then(r=>r.ok?r.json():null).then(d=>{
   if(d?.schema!==1||!d.champions)return;
   exChamps=new Map(Object.entries(d.champions).filter(([,c])=>Array.isArray(c.undisputed)&&c.undisputed.length));
   exChampsAsOf=typeof d.asOf==="string"?d.asOf:"";
   const root=document.querySelector("[data-befn-v3-leaderboards]");if(root?.dataset.ready)showBoard(root);
   // An open profile gains its title lines in Honours (owner, 1 Dec 2026).
   if(document.querySelector("#fighterDialog[open] .befn-profile-insights[data-befn-profile]"))update();
  }).catch(()=>{});
 }
 // A fighter's BMF reigns: each win that started one, the defences after it, and whether they hold it now.
 function bmfFor(slug){
  if(!bmfFights?.length)return null;
  const reigns=[];
  bmfFights.forEach((x,i)=>{
   const prev=bmfFights[i-1];
   if(x.winner!==slug)return;
   if(prev&&prev.winner===slug&&reigns.length)reigns[reigns.length-1].defences++;
   else reigns.push({won:x.date,event:String(x.event||""),defences:0});
  });
  return reigns.length?{reigns,current:bmfFights[bmfFights.length-1].winner===slug}:null;
 }
 // The belt follows the name of current and former UFC champions (owner, 1 Dec 2026: current champions get it too,
 // in place of the Champion and C tags). The All-time view has no champion flag, so it asks the active roster.
 // UFC record beside a name, in the site's usual form: "22–1", "14–5–1", "22–1 (1 NC)" (draws and no contests only
 // when there are any).
 const boardRecord=x=>Array.isArray(x)&&x.length===4?x[0]+"–"+x[1]+(x[2]?"–"+x[2]:"")+(x[3]?" ("+x[3]+" NC)":""):"";
 const champNow=slug=>boardData?.fighters.find(f=>f[0]===slug&&f[4])||null;
 const exChampMark=x=>{
  if(!x)return "";
  const now=x[4]?x:champNow(x[0]);
  const c=exChamps?.get(x[0]);
  if(!now&&!c)return "";
  const nowLabel=now?(boardData?.divisions?.[now[2]]||""):"";
  const by=new Map();
  // Former reigns; the current division's newest reign is the one being held now.
  const reigns=[...(c?.undisputed||[])].sort((p,q)=>String(p.won).localeCompare(String(q.won)));
  const held=now?reigns.filter(r=>r.division===now[2]).pop():null;
  reigns.filter(r=>r!==held).forEach(r=>{if(!by.has(r.label))by.set(r.label,[]);by.get(r.label).push(String(r.won||"").slice(0,4));});
  const former=[...by].map(([d,y])=>d+" "+[...new Set(y)].join(", ")).join(" · ");
  const t=now?"UFC champion"+(nowLabel?" · "+nowLabel:"")+(former?" · Former champion · "+former:""):"Former UFC champion · "+former;
  return ' <img class="befn-ex-champ'+(now?' is-now':'')+'" src="assets/img/honours/ufc-belt.webp" width="19" height="12" alt="'+escapeHTML(t)+'" title="'+escapeHTML(t)+'">';
 };
 function loadBoards(){
  loadExChamps();
  if(boardData||boardLoading||boardFailed)return;
  boardLoading=true;
  fetch("data/ufc-stats/leaderboards.json").then(r=>r.ok?r.json():null).then(d=>{
   boardLoading=false;
   if(d?.schema===1&&Array.isArray(d.fighters)&&d.rows)boardData=d;else boardFailed=true;
   boardDone();
  }).catch(()=>{boardLoading=false;boardFailed=true;boardDone();});
 }
 // Totals boards and the Record book (owner, 30 Nov 2026: "cool facts on the boards - career totals as well") come from
 // data/ufc-stats/totals.json, kept apart from leaderboards.json so profiles and the hub never download them. Only the
 // Analysis boards ask for it; until it arrives (or if it fails) the page simply has no Totals group.
 let totalsData=null,totalsLoading=false,totalsFailed=false;
 function loadTotals(){
  if(totalsData||totalsLoading||totalsFailed)return;
  totalsLoading=true;
  fetch("data/ufc-stats/totals.json").then(r=>r.ok?r.json():null).then(d=>{
   totalsLoading=false;
   if(d?.schema===1&&d.rows&&Array.isArray(d.stats))totalsData=d;else totalsFailed=true;
   totalsDone();
  }).catch(()=>{totalsLoading=false;totalsFailed=true;});
 }
 // Oddities (owner, 10 Dec 2026: "other cool unusual leaderboards ... shortest average fight time and longest average
 // fight time"): data/ufc-stats/oddities.json from scripts/ufc_oddities.py, whole UFC career only, for both the current
 // roster and All-time. Rows are keyed by slug; a file from another build than leaderboards.json is ignored.
 let oddData=null,oddLoading=false,oddFailed=false;
 function loadOdd(){
  if(oddData||oddLoading||oddFailed)return;
  oddLoading=true;
  fetch("data/ufc-stats/oddities.json").then(r=>r.ok?r.json():null).then(d=>{
   oddLoading=false;
   if(d?.schema===1&&Array.isArray(d.stats)&&d.rows?.active)oddData=d;else oddFailed=true;
   const root=document.querySelector("[data-befn-v3-leaderboards]");
   if(root?.dataset.ready&&oddReady()){addOddOptions(root);showBoard(root);}
  }).catch(()=>{oddLoading=false;oddFailed=true;});
 }
 const oddReady=()=>!!(oddData&&boardData&&oddData.asOf===boardData.asOf);
 const oddStat=id=>oddReady()?oddData.stats.find(t=>t.id===id)||null:null;
 const ODD="Oddities";
 function addOddOptions(root){
  const metric=root.querySelector("#befn-board-metric");
  if(!metric||!oddReady()||metric.querySelector('optgroup[data-odd]'))return;
  const g=document.createElement("optgroup");g.label=ODD;g.dataset.odd="true";
  g.innerHTML=oddData.stats.map(t=>'<option value="'+escapeHTML(t.id)+'"'+(t.activeOnly?' data-active-only':'')+'>'+escapeHTML(t.label)+'</option>').join("");
  metric.appendChild(g);metric.value=boardState.metric;
 }
 // An Oddities board's rows in the current view: slugs matched to the view's fighters, then the usual scope, order and
 // shared places. The file keeps the top 30 for all, men and women and the top 10 in each division (the page's needs).
 function oddRows(st,stat){
  const d=BD(),pool=allOn()?"alltime":"active",src=oddData.rows[pool];
  if(!d._slugIx)d._slugIx=new Map(d.fighters.map((f,i)=>[f[0],i]));
  const rows=[];
  for(const [i,v,n] of src.boards[stat.id]||[]){
   const f=d._slugIx.get(src.fighters[i]);
   if(f===undefined||!Number.isFinite(v)||!inBoardScope(d.fighters[f][2],st.division))continue;
   rows.push({f,v,n,basis:stat.basis});
  }
  const lower=!!stat.lower;
  rows.sort((a,b)=>(lower?a.v-b.v:b.v-a.v)||(b.n||0)-(a.n||0)||String(d.fighters[a.f][1]).localeCompare(d.fighters[b.f][1]));
  let rank=0,prev=null;
  rows.forEach((r,i)=>{const key=r.v+"|"+r.n;if(prev===null||key!==prev)rank=i+1;r.rank=rank;prev=key;});
  const total=oddData.counts?.[pool]?.[stat.id]?.[st.division]??rows.length;
  return {rows,unit:stat.unit,lower,label:stat.label,total,isRating:false,isOdd:true,basis:stat.basis,about:stat.about,ratingWindow:"career",minimum:stat.minimum,formLoading:false};
 }
 // m:ss, for average fight and finish times.
 const clockValue=v=>{const t=Math.round(v),m=Math.floor(t/60);return m+":"+String(t%60).padStart(2,"0");};
 // The leader band on an Oddities card (owner: more action and full-body shots, fewer headshots): the #1's profile
 // action photo, else their full-body cut-out. Both registers record source and rights; oddities.json names a picture
 // only for fighters who lead a board somewhere. No picture: the band is plain, with the number and name.
 function oddLeadHTML(view){
  const top=view.rows[0];
  if(!top)return "";
  const name=BD().fighters[top.f][1],pic=oddData?.photos?.[BD().fighters[top.f][0]];
  const ok=Array.isArray(pic)&&/^assets\/img\/(action|fullbody-cutouts)\/[a-z0-9-]+\.webp$/.test(pic[1]);
  return '<div class="befn-odd-lead'+(ok?(pic[0]==="a"?' is-action':' is-cut'):' is-plain')+'" aria-hidden="true">'+
   (ok?'<img src="'+escapeHTML(pic[1])+'" alt="" loading="lazy" decoding="async">':'')+
   '<span class="befn-odd-lead-txt"><b>'+escapeHTML(boardValue(top.v,view.unit))+'</b><span>'+escapeHTML(name)+'</span></span></div>';
 }
 // Fighter positions in totals.json are those of the leaderboards.json from the same build: a file from another build
 // (one cached, the other fresh) is ignored rather than shown against the wrong names.
 // All-time (owner, 30 Nov 2026: every UFC fighter since UFC 28, "Start from 2000"): data/ufc-stats/alltime.json, loaded
 // only when "All-time" is pressed. It is reshaped into the same form as leaderboards.json and totals.json, and the
 // board drawing reads the current view through BD() and TD(); search, ratings, "Who wins?" and the hub always read the
 // active roster (boardData, totalsData). Ratings, time windows and movers belong to the active roster only.
 let allData=null,allLoading=false,allFailed=false,forceActive=false;
 const allOn=()=>boardState.scope==="alltime"&&!!allData&&!forceActive;
 const BD=()=>allOn()?allData.view:boardData;
 const TD=()=>allOn()?allData.totals:totalsData;
 function loadAll(){
  if(allData||allLoading||allFailed)return;
  allLoading=true;
  const redraw=()=>{const root=document.querySelector("[data-befn-v3-leaderboards]");if(root?.dataset.ready)showBoard(root);};
  fetch("data/ufc-stats/alltime.json").then(r=>r.ok?r.json():null).then(d=>{
   allLoading=false;
   if(d?.schema===1&&Array.isArray(d.fighters)&&Array.isArray(d.rows)&&boardData)allData=shapeAll(d);else allFailed=true;
   redraw();
  }).catch(()=>{allLoading=false;allFailed=true;redraw();});
 }
 function shapeAll(d){
  const fighters=d.fighters.map(f=>[f[0],f[1],f[2],null,false,!!f[3],Number.isInteger(f[4])?f[4]:null,Array.isArray(f[5])?f[5]:null]);
  return {view:{schema:1,asOf:d.asOf,minFights:d.minFights,minCageSeconds:d.minCageSeconds,from:d.from,
    windows:{career:"UFC careers since November 2000"},stats:boardData.stats,divisions:d.divisions,
    fighterFields:["slug","name","divisionSlug","officialRank","champion","active","lastYear","record"],fighters,rowFields:d.rowFields,
    rows:{career:d.rows},ratingFields:boardData.ratingFields,ratings:[],ratingWindows:{},ratingChange:{}},
   totals:{schema:1,asOf:d.asOf,fighterCount:fighters.length,stats:d.totalStats,rowFields:d.totalFields,rows:{career:d.totals},facts:d.facts}};
 }
 // A name with no profile file behind it is plain text, not a link.
 let activeSlugs=null;
 const hasProfile=slug=>{
  if(!boardData)return true;
  if(!activeSlugs)activeSlugs=new Set(boardData.fighters.map(f=>f[0]));
  // Every fighter in alltime.json has a profile file (the stats build writes one for each departed fighter too).
  if(allData&&!allData.slugs)allData.slugs=new Set(allData.view.fighters.map(f=>f[0]));
  return activeSlugs.has(slug)||!!allData?.slugs.has(slug);
 };
 const totalsReady=()=>!!(TD()&&BD()&&TD().asOf===BD().asOf&&TD().fighterCount===BD().fighters.length);
 const totalStat=id=>totalsReady()?TD().stats.find(t=>t.id===id):null;
 function totalsDone(){
  const root=document.querySelector("[data-befn-v3-leaderboards]");
  if(!root||!root.dataset.ready||!totalsReady())return;
  addTotalsOptions(root);showBoard(root);
 }
 function addTotalsOptions(root){
  const metric=root.querySelector("#befn-board-metric");
  if(!metric||!totalsReady()||metric.querySelector('optgroup[data-totals]'))return;
  const opts=list=>list.map(t=>'<option value="'+escapeHTML(t.id)+'">'+escapeHTML(t.label)+'</option>').join("");
  const g=document.createElement("optgroup");g.label="Totals";g.dataset.totals="true";
  g.innerHTML=opts(totalsData.stats.filter(t=>t.group!==LOSING));
  metric.appendChild(g);
  const lose=totalsData.stats.filter(t=>t.group===LOSING);
  if(lose.length){const l=document.createElement("optgroup");l.label=LOSING;l.dataset.totals="true";l.innerHTML=opts(lose);metric.appendChild(l);}
  metric.value=boardState.metric;
 }
 // The All-time view's career-high boards in the full-table menu, usable only there (as Ratings are only on the roster).
 // "Fights as #1" boards: what being #1 meant on each (overall BEFN rating, or one skill's score).
 const TOP_SKILL={strikingOneFights:"striking",grapplingOneFights:"grappling",wrestlingOneFights:"wrestling",resultsOneFights:"results"};
 const TOP_WHAT=id=>TOP_SKILL[id]?"the best in "+TOP_SKILL[id]:"BEFN’s #1 overall";
 const TOP_NOTE=id=>TOP_SKILL[id]?"Best "+TOP_SKILL[id]+" after a UFC fight":"Top rated man or woman after a UFC fight";
 const HIGH_IDS=()=>allData?allData.totals.stats.filter(t=>t.group==="Career highs").map(t=>t.id):[];
 function addHighsOptions(root,on){
  const metric=root.querySelector("#befn-board-metric");
  if(!metric||!allData)return;
  let g=metric.querySelector('optgroup[data-highs]');
  if(!g&&HIGH_IDS().length){
   g=document.createElement("optgroup");g.label="Career highs (All-time)";g.dataset.highs="true";
   g.innerHTML=allData.totals.stats.filter(t=>t.group==="Career highs").map(t=>'<option value="'+escapeHTML(t.id)+'">'+escapeHTML(t.label)+'</option>').join("");
   metric.appendChild(g);metric.value=boardState.metric;
  }
  if(g)g.disabled=!on;
 }
 const boardWaiters=[];
 function boardDone(){
  // Card snapshots drawn before the ratings arrived are redrawn with the Scores tab (open ones stay open).
  // (typeof: the leaderboard tests load these functions without the snapshot code.)
  if(boardData&&typeof schedule==="function"){
   for(const el of document.querySelectorAll(".befn-fight-snapshot[data-b]:not([data-ratings])"))el.remove();
   schedule();
  }
  renderV3Boards();boardWaiters.splice(0).forEach(fn=>{try{fn()}catch(_){}});if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("befn:boards"));}
 function renderV3Boards(){
  const root=document.querySelector("[data-befn-v3-leaderboards]");
  if(!root||root.dataset.ready)return;
  loadTotals();
  if(!boardData){
   loadBoards();
   const msg=boardFailed?"UFC statistics are not published yet. Leaderboards will appear when they are ready.":"Loading UFC statistics…";
   if(root.dataset.status!==(boardFailed?"failed":"pending")){
    root.dataset.status=boardFailed?"failed":"pending";
    root.innerHTML='<p class="befn-board-placeholder">'+msg+'</p>';
   }
   return;
  }
  root.dataset.ready="true";
  loadOdd();
  const groups={};
  for(const s of boardData.stats)(groups[s.group]=groups[s.group]||[]).push(s);
  const divs=Object.entries(boardData.divisions);
  root.innerHTML='<label class="befn-board-field befn-board-search"><span>Find a fighter</span>'+
   '<input id="befn-board-search" class="field" type="search" autocomplete="off" placeholder="Search '+boardData.fighters.length+' UFC fighters"></label>'+
   // Controls (owner, 1 Dec 2026): a plain two-way switch for who is on the boards, then Division and Period menus. Top
   // 10s are the default; "All N ›" on a card opens that board's full table, with the board menu and a way back.
   '<div class="befn-board-scope befn-scope-switch" role="group" aria-label="Which fighters">'+
   [["active","Current roster"],["alltime","All-time"]].map(([k,l])=>'<button type="button" data-board-scope="'+k+'" aria-pressed="false">'+l+'</button>').join("")+'</div>'+
   '<div class="befn-board-bar">'+
   '<label class="befn-board-field befn-board-metric-field"><span>Leaderboard</span><select id="befn-board-metric" class="field" aria-label="Choose UFC leaderboard">'+
   '<optgroup label="Ratings">'+BOARD_RATINGS.map(([id,l])=>'<option value="'+id+'">'+escapeHTML(l)+'</option>').join("")+'</optgroup>'+
   Object.entries(groups).map(([g,list])=>'<optgroup label="'+escapeHTML(g)+'">'+list.map(s=>
    '<option value="'+escapeHTML(s.id)+'">'+escapeHTML(s.label)+'</option>').join("")+'</optgroup>').join("")+
   '</select></label>'+
   '<label class="befn-board-field"><span>Division</span><select id="befn-board-division" class="field" aria-label="Choose division">'+
   '<option value="all">All divisions</option><option value="men">All men</option><option value="women">All women</option>'+
   divs.map(([k,l])=>'<option value="'+escapeHTML(k)+'">'+escapeHTML(l)+'</option>').join("")+'</select></label>'+
   '<label class="befn-board-field befn-board-windows"><span>Period</span><select id="befn-board-window" class="field" aria-label="Choose period">'+
   [...BOARD_WINDOW_ORDER.filter(k=>boardData.windows[k]),...Object.keys(boardData.windows).filter(k=>!BOARD_WINDOW_ORDER.includes(k))]
    .map(k=>'<option value="'+escapeHTML(k)+'">'+escapeHTML(boardData.windows[k])+'</option>').join("")+'</select></label>'+
   '</div><div class="befn-v3-board-results" aria-live="polite"></div>';
  const metric=root.querySelector("#befn-board-metric"),division=root.querySelector("#befn-board-division");
  metric.value=boardState.metric;division.value=boardState.division;
  if(division.value!==boardState.division){boardState.division="all";division.value="all";}
  const search=root.querySelector("#befn-board-search");
  search.value=boardState.query;
  search.addEventListener("input",()=>{boardState.query=search.value;showBoard(root);});
  metric.addEventListener("change",()=>{boardState.metric=metric.value;showBoard(root);});
  division.addEventListener("change",()=>{boardState.division=division.value;showBoard(root);});
  root.addEventListener("toggle",e=>{if(e.target.matches?.(".befn-board-how"))boardState.howOpen=e.target.open;},true);
  const period=root.querySelector("#befn-board-window");
  period.value=boardState.window;
  period.addEventListener("change",()=>{boardState.window=period.value;boardState.ratingWindow=period.value;showBoard(root);});
  root.addEventListener("click",e=>{
   const w=e.target.closest("[data-board-window]"),v=e.target.closest("[data-board-view]"),open=e.target.closest("[data-board-open]");
   const more=e.target.closest("[data-records-more]"),sc=e.target.closest("[data-board-scope]"),chip=e.target.closest("[data-board-group]");
   const extra=e.target.closest("[data-country-goat-open],[data-country-open]");
   if(extra){
    boardState.countryGoatOpen=extra.dataset.countryGoatOpen;
    boardState.countryOpen=extra.dataset.countryOpen;
    boardState.view="country-goat";
    showBoard(root);root.scrollIntoView({block:"start"});return;
   }
   if(chip){boardState.group=chip.dataset.boardGroup;showBoard(root);return;}
   const dot=e.target.closest("[data-bdot]");
   if(dot){
    const grid=dot.closest(".befn-bgroup")?.querySelector(".befn-bgrid"),cards=grid?[...grid.querySelectorAll(".befn-bcard")]:[];
    const card=cards[+dot.dataset.bdot];
    if(card){grid.scrollTo({left:card.offsetLeft-grid.offsetLeft,behavior:"auto"});syncDots(grid);}
    return;
   }
   if(sc){
    boardState.scope=sc.dataset.boardScope;
    // Ratings are the active roster's only: All-time opens on a statistics board.
    if(boardState.scope==="alltime"){const os=oddStat(boardState.metric);if(!totalStat(boardState.metric)&&!(os&&!os.activeOnly)&&!boardData.stats.some(x=>x.id===boardState.metric))boardState.metric="slpm";metric.value=boardState.metric;loadAll();}
    // Career highs are All-time only: back on the active roster their board falls back to the BEFN score.
    else if(HIGH_IDS().includes(boardState.metric)){boardState.metric="overall";metric.value="overall";}
    showBoard(root);return;
   }
   if(more){boardState.recordsOpen=!boardState.recordsOpen;const sec=more.closest(".befn-records");
    sec.classList.toggle("is-open",boardState.recordsOpen);more.setAttribute("aria-expanded",String(boardState.recordsOpen));
    more.innerHTML=recordsMoreLabel(sec.querySelectorAll(".befn-record").length);return;}
   if(w){boardState.window=w.dataset.boardWindow;boardState.ratingWindow=w.dataset.boardWindow;showBoard(root);}
   else if(v){boardState.view=v.dataset.boardView;showBoard(root);root.scrollIntoView({block:"start",behavior:"smooth"});}
   else if(open){boardState.metric=open.dataset.boardOpen;boardState.view="table";metric.value=boardState.metric;showBoard(root);
    root.scrollIntoView({block:"start",behavior:"smooth"});}
  });
  addTotalsOptions(root);addOddOptions(root);
  showBoard(root);
  // Arriving from a hub link: go to the boards. The Analysis top section fills in after this, so settle twice.
  if(boardState.jump){boardState.jump=false;const go=()=>root.closest(".befn-boards-unified")?.scrollIntoView({block:"start"});[80,700].forEach(ms=>setTimeout(go,ms));}
 }
 let boardData=null,boardLoading=false,boardFailed=false;
 // ratingWindow: the window the Ratings cards are rebuilt for. It stays "career" (the headline BEFN rating) until a window
 // button is pressed, and the Fighters hub always asks for career.
 // Panel, 28 Nov 2026: the page opened with "Last 36 months" pressed while the Ratings showed the career rating (31 of 50
 // noticed). It now opens on UFC career for every board, so the pressed button always matches what is shown.
 const boardState={metric:"overall",window:"career",ratingWindow:"career",division:"all",query:"",view:"grid",jump:false,recordsOpen:false,scope:"active",group:""};
 // The Period menu: whole career first, then the recent windows.
 const BOARD_WINDOW_ORDER=["career","last5","l12","l24","l36"];
 // A link from a Fighters hub division page opens these boards on that division.
 if(typeof document.addEventListener==="function")document.addEventListener("click",e=>{
  const a=e.target.closest?.("a[data-board-division]");
  if(!a)return;
  boardState.division=a.dataset.boardDivision;boardState.query="";boardState.jump=true;
  // A profile's all-time record tile opens the All-time boards (owner, 5 Dec 2026); other links the current roster.
  if(a.dataset.boardScope==="alltime"&&boardData){boardState.scope="alltime";loadAll();}
  else if(boardState.scope==="alltime")boardState.scope="active";
  if(a.dataset.boardMetric){boardState.metric=a.dataset.boardMetric;boardState.view="table";}else boardState.view="grid";
 });
 // Scoring rule book (owner, 28 Nov 2026): one minimum everywhere. A rating needs 3 UFC fights with full statistics on
 // profiles and every board alike; 3 or 4 is marked Early (walk-forward test: 3-4 fights predict almost as well as 5+).
 const BOARD_RATING_MIN_FIGHTS=3,EARLY_UNDER=5;
 const BOARD_RATINGS=[["overall","BEFN score","chance"],["results","Results rating","pct"],["striking","Striking rating","pct"],
  ["grappling","Grappling rating","pct"],["wrestling","Wrestling rating","pct"],["form","Form","pctile"]];
 // Card order for the Top 10s view and the hub: the headline ratings first.
 const BOARD_RATING_ORDER=["overall","form","results","striking","grappling","wrestling"];
 function boardValue(v,unit){
  if(!Number.isFinite(v))return "—";
  if(unit==="pct")return Math.round(v*100)+"%";
  if(unit==="clock")return clockValue(v);
  if(unit==="signed")return (v>0?"+":v<0?"−":"")+Math.abs(v).toFixed(2);
  if(unit==="score")return dec2(v);
  // The BEFN score (owner, 29 Nov 2026): the same number as the profile, one decimal, no "%".
  if(unit==="chance")return v.toFixed(1);
  if(unit==="pctile")return String(Math.max(1,Math.min(99,Math.round(v))));
  if(unit==="change")return (v>0?"+":v<0?"−":"±")+Math.abs(v).toFixed(1)+" pts";
  if(unit==="ordinal")return ordinal(Math.round(v));
  if(unit==="count")return String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g,",");
  // Time totals in seconds: "2h 27m", or "47m" under an hour.
  if(unit==="time"){const m=Math.round(v/60),h=Math.floor(m/60);return h?h+"h "+String(m%60).padStart(2,"0")+"m":m+"m";}
  return v.toFixed(2);
 }
 const boardPool=div=>String(div||"").startsWith("womens-")?"women":"men";
 const inBoardScope=(div,scope)=>scope==="all"||(scope==="men"||scope==="women"?boardPool(div)===scope:div===scope);
 function boardRows(s=boardState){
  const d=BD(),st=allOn()?{...s,window:"career"}:s;
  const fighters=d.fighters,rating=BOARD_RATINGS.find(r=>r[0]===st.metric);
  let rows,unit,lower=false,label,sampleIndex;
  // Form is "right now" whatever the window, and an older file without ratingWindows has only the career rating.
  // Rule 4: a time window shows how far the one tested rating moved (ratingChange), never a second rating built from the
  // window. Percentiles stay career and Form stays right now, whatever window is pressed.
  const ratingWindow=rating&&st.metric==="overall"&&st.ratingWindow&&st.ratingWindow!=="career"&&d.ratingChange?.[st.ratingWindow]?st.ratingWindow:"career";
  if(rating&&ratingWindow!=="career"){
   const ch=d.ratingChange[ratingWindow];
   rows=ch.rows.map(r=>({f:r[0],v:r[1],n:r[2]}));
   const mov=rows.filter(r=>inBoardScope(fighters[r.f][2],st.division));
   mov.sort((a,b)=>b.v-a.v||String(fighters[a.f][1]).localeCompare(fighters[b.f][1]));
   let rank=0,prev=null;
   mov.forEach((r,i)=>{if(prev===null||r.v!==prev)rank=i+1;r.rank=rank;prev=r.v;});
   return {rows:mov,unit:"change",lower:false,label:"Biggest movers",total:mov.length,isRating:true,isChange:true,ratingWindow,from:ch.from,minimum:1,formLoading:false};
  }
  const odd=!rating&&oddStat(st.metric);
  if(odd)return oddRows(st,odd);
  const total=!rating&&totalStat(st.metric);
  if(total){
   // Totals: everyone with a UFC fight in the window, no minimum; a zero is not a place on the board.
   const t=TD(),col=t.rowFields.indexOf(total.id),nCol=t.rowFields.indexOf(total.basis==="high"?total.id+"Year":total.basis==="stat"?"statFights":"fights");
   rows=(t.rows[st.window]||[]).map(r=>({f:r[0],v:r[col],n:r[nCol],basis:total.basis})).filter(r=>r.v>0&&inBoardScope(fighters[r.f][2],st.division));
   // Equal totals: more fights first, except career highs, whose bracket is a year.
   const byFights=total.basis!=="high";
   rows.sort((a,b)=>b.v-a.v||(byFights?(b.n||0)-(a.n||0):0)||String(fighters[a.f][1]).localeCompare(fighters[b.f][1]));
   let rank=0,prev=null;
   rows.forEach((r,i)=>{const key=byFights?r.v+"|"+r.n:r.v;if(prev===null||key!==prev)rank=i+1;r.rank=rank;prev=key;});
   return {rows,unit:total.unit,lower:false,label:total.label,total:rows.length,isRating:false,isTotal:true,basis:total.basis,ratingWindow:"career",minimum:1,formLoading:false};
  }
  if(rating){
   const col=d.ratingFields.indexOf(st.metric);
   sampleIndex=d.ratingFields.indexOf("statFights");
   const rankCol=d.ratingFields.indexOf("overallRank"),poolCol=d.ratingFields.indexOf("pool");
   // The score out of 100 is rounded, so the overall board is ordered by the stored rank (full-precision rating).
   // Form is the one Form score (data/ufc-fighter-form.json), the same number as the profile and the hub.
   const formOf=i=>{const e=formData?.fighters?.[d.fighters[i][0]];return formShown(e)?e.form:null;};
   const formCount=i=>{const e=formData?.fighters?.[d.fighters[i][0]];return Array.isArray(e?.fights)?e.fights.length:null;};
   // Skill and Results boards print the 2-decimal score when the file carries it (owner, 28 Nov 2026), so fighters
   // who share a whole percentile no longer tie; an older file falls back to the whole percentile.
   const fineCol=rating[2]==="pct"?d.ratingFields.indexOf(st.metric+"Score"):-1;
   rows=(ratingWindow==="career"?d.ratings:d.ratingWindows[ratingWindow]).map(r=>({f:r[0],v:st.metric==="form"?(formData?formOf(r[0]):null):fineCol>=0&&Number.isFinite(r[fineCol])?r[fineCol]:r[col],n:r[sampleIndex],k:st.metric==="overall"&&rankCol>=0?r[rankCol]:null,p:poolCol>=0?r[poolCol]:null,c:st.metric==="form"?formCount(r[0]):null}));
   // Rule 2: every rating board but the BEFN rating is a percentile, shown as a whole percentage (order keeps the fine value).
   unit=rating[2]==="chance"?"chance":"pctile";label=rating[1];
  }else{
   const stat=d.stats.find(s=>s.id===st.metric)||d.stats[0];
   const col=d.rowFields.indexOf(stat.id);
   rows=(d.rows[st.window]||[]).map(r=>({f:r[0],v:r[col],n:r[1]}));
   unit=stat.unit;lower=!!stat.lowerIsBetter;label=stat.label;
  }
  const minimum=rating&&ratingWindow==="career"?Math.max(d.minFights,BOARD_RATING_MIN_FIGHTS):d.minFights;
  rows=rows.filter(r=>Number.isFinite(r.v)&&r.n>=minimum&&inBoardScope(fighters[r.f][2],st.division));
  // Ranks run inside a pool (women, men), so a board that mixes pools is ordered by score instead.
  const ranked=rows.length&&rows.every(r=>Number.isInteger(r.k))&&new Set(rows.map(r=>r.p)).size<=1;
  // Equal values: more fights first (owner, 1 Dec 2026: no knockdowns absorbed in 20 fights beats none in 3), and only
  // an equal value over an equal number of fights shares a place. Ratings keep their own order.
  const byFights=!rating;
  rows.sort((a,b)=>(ranked?a.k-b.k:0)||(lower?a.v-b.v:b.v-a.v)||(byFights?(b.n||0)-(a.n||0):0)||String(fighters[a.f][1]).localeCompare(fighters[b.f][1]));
  let rank=0,prev=null;
  rows.forEach((r,i)=>{const key=ranked?r.k:byFights?r.v+"|"+r.n:r.v;if(prev===null||key!==prev)rank=i+1;r.rank=rank;prev=key;});
  return {rows,unit,lower,label,total:rows.length,isRating:!!rating,ratingWindow,minimum,formLoading:!!rating&&st.metric==="form"&&!formData};
 }
 // Photos are matched on name, so two fighters with one name get initials.
 const boardPhoto=name=>BD().fighters.filter(f=>norm(f[1])===norm(name)).length>1?
  '<span class="befn-pro-opp-photo" aria-hidden="true"><b>'+escapeHTML(name.split(/\s+/).map(x=>x[0]).slice(0,2).join(""))+'</b></span>':opponentPhoto(name);
 // Fighters no longer on the active roster (no UFC fight in three years) carry the year of their last UFC fight.
 const retiredMark=x=>x&&x[5]===false&&Number.isInteger(x[6])?' <span class="befn-retired" title="Last UFC fight in '+x[6]+'">(r. '+x[6]+')</span>':'';
 const boardLink=(slug,name)=>hasProfile(slug)?'<a href="#fighter/ufc--'+encodeURIComponent(slug)+'">'+escapeHTML(name)+'</a>':
  '<span class="befn-name-plain">'+escapeHTML(name)+'</span>';
 // Name search covers everyone in the build, including those below a board's minimum.
 function searchRows(query){
  const q=norm(query);
  if(q.length<2)return null;
  const col=boardData.ratingFields.indexOf("overall"),rated=new Map(boardData.ratings.map(r=>[r[0],r[col]]));
  return boardData.fighters.map((f,i)=>({slug:f[0],name:f[1],div:f[2],score:rated.get(i)??null}))
   .filter(f=>norm(f.name).includes(q)).sort((a,b)=>a.name.localeCompare(b.name));
 }
 function searchHTML(found){
  return '<div class="befn-board-result-head"><h3>Fighter search</h3><p>'+found.length+(found.length===1?' fighter':' fighters')+
   ' · All divisions · BEFN score'+(found.length>30?' · Showing 30, type more of the name':'')+'</p></div>'+
   (found.length?'<ol class="befn-board-list is-search">'+found.slice(0,30).map(f=>'<li><span class="befn-board-place"></span>'+
    boardPhoto(f.name)+'<span class="befn-board-name">'+boardLink(f.slug,f.name)+
    (boardData.divisions[f.div]?'<small>'+escapeHTML(boardData.divisions[f.div])+'</small>':'')+'</span>'+
    '<strong class="befn-board-value">'+(Number.isFinite(f.score)?f.score.toFixed(1):'Not rated yet')+'</strong></li>').join("")+'</ol>':
    '<p class="befn-board-placeholder">No UFC fighter with statistics matches that name.</p>');
 }
 function boardRowHTML(r,unit){
  const [slug,name,div,officialRank,champion]=BD().fighters[r.f];
  const who=boardLink(slug,name)+exChampMark(BD().fighters[r.f])+retiredMark(BD().fighters[r.f]);
  const division=BD().divisions[div]||"";
  const tag=champion?'':Number.isInteger(officialRank)&&officialRank>0?
   '<b class="befn-board-tag">UFC #'+officialRank+'</b>':'';
  return '<li class="'+(r.rank<=3?'befn-board-podium':r.rank<=10?'befn-board-topten':'')+'">'+
   '<span class="befn-board-place">'+r.rank+'</span>'+boardPhoto(name)+
   '<span class="befn-board-name">'+who+tag+(unit==="chance"&&r.n<EARLY_UNDER?'<em class="befn-early">Early</em>':'')+'<small>'+(boardRecord(BD().fighters[r.f][7])?boardRecord(BD().fighters[r.f][7])+' · ':'')+(unit==="change"?r.n+' UFC '+(r.n===1?'fight':'fights')+' since then':r.basis==="high"?'Peak in '+r.n:r.basis==="finishes"?r.n+' finish '+(r.n===1?'win':'wins'):(r.basis==="fights"||r.basis==="top")?r.n+' UFC '+(r.n===1?'fight':'fights'):r.n+' UFC '+(r.n===1?'fight':'fights')+' with full stats')+(division?' · <a href="#fighters" data-hub-division="'+escapeHTML(div)+'">'+escapeHTML(division)+'</a>':'')+'</small></span>'+
   '<strong class="befn-board-value">'+escapeHTML(boardValue(r.v,unit))+'</strong></li>';
 }
 const shortDivision=div=>String(BD().divisions[div]||"").replace("Women's ","W ").replace("Light Heavyweight","Light heavy");
 const scopeLabel=scope=>scope==="all"?"All divisions":scope==="men"?"All men":scope==="women"?"All women":BD().divisions[scope]||"Division";
 // One compact top-N card. In a single division the official rank tag replaces the division name.
 // opts.link: a link to the full table on the Analysis page (hub); otherwise a button that opens it in place.
 function boardCardHTML(metric,s,n,opts={}){
  const view=boardRows({...s,metric});
  const stat=BD().stats.find(x=>x.id===metric);
  const single=s.division!=="all"&&s.division!=="men"&&s.division!=="women";
  const note=view.isOdd?view.about:view.isRating?(view.isChange?"Points of win chance gained or lost since "+view.from+", fighters who fought since":
   metric==="overall"?"Out of 100 · 50 is an average UFC "+(s.division==="women"||String(s.division).startsWith("womens-")?"woman":s.division==="all"?"fighter":"man"):
   (metric==="form"?"Recent fights · better than this many in 100":"Career · better than this many in 100")):
   view.isTotal?(view.basis==="high"?"Best while rated, after any UFC fight":view.basis==="top"?TOP_NOTE(metric):view.basis==="fights"?"Every UFC fight":"Fights with full stats"):
   (stat?.unit==="pct"?"Share":stat?.unit==="signed"?"Per minute, + is better":"Rate")+(view.lower?" · lower is better":"");
  const countNote=view.isOdd?"UFC record beside the name":view.isTotal&&view.basis==="high"?"peak (year reached)":Array.isArray(BD().fighters[0]?.[7])?"UFC record beside the name":view.isChange?"(n) fights since":metric==="form"?"(n) recent fights":view.isTotal&&view.basis==="high"?"peak (year reached)":(view.isTotal&&(view.basis==="fights"||view.basis==="top"))?"(n) UFC fights":"(n) UFC fights with full stats";
  const rows=view.rows.slice(0,n);
  const body=rows.length?'<ol>'+rows.map(r=>{
   const [slug,name,div,officialRank,champion]=BD().fighters[r.f];
   const tag=single?(champion?'':Number.isInteger(officialRank)&&officialRank>0?'<i>UFC #'+officialRank+'</i>':''):
    '<a class="befn-bc-div" href="#fighters" data-hub-division="'+escapeHTML(div)+'">'+escapeHTML(shortDivision(div))+'</a>';
   const early=metric==="overall"&&!view.isChange&&Number.isFinite(r.n)&&r.n<EARLY_UNDER?'<em class="befn-early">Early</em>':'';
   const c=Number.isFinite(r.c)?r.c:r.n;
   // A career high's bracket is the year it was reached: "peak 2017", so it does not read like the "(r. 2017)" beside it.
   // The bracket is the UFC record (owner, 1 Dec 2026); the fights counted on this board move to the tooltip.
   const rec=boardRecord(BD().fighters[r.f][7]);
   const counted=Number.isFinite(c)?c+' '+(c===1?'fight':'fights')+' counted on this board':'';
   const count=r.basis==="high"&&Number.isFinite(c)?'<span class="befn-bc-n" title="Reached in '+c+'">peak '+c+'</span>':
    rec?'<span class="befn-bc-n" title="UFC record'+(counted?' · '+counted:'')+'">'+rec+'</span>':
    Number.isFinite(c)?'<span class="befn-bc-n" title="'+counted+'">('+c+')</span>':'';
   return '<li'+(r.rank<=3?' class="is-top"':'')+'><span class="befn-bc-place">'+r.rank+'</span><span class="befn-bc-name">'+boardLink(slug,name)+exChampMark(BD().fighters[r.f])+count+retiredMark(BD().fighters[r.f])+tag+early+'</span>'+
    '<b class="befn-bc-value">'+escapeHTML(boardValue(r.v,view.unit))+'</b></li>';
  }).join("")+'</ol>':'<p class="befn-bc-empty">'+(view.formLoading?'Loading Form…':'No fighters qualify yet.')+'</p>';
  const more=view.total>n?(opts.link?'<a class="befn-bc-more" href="#analysis" data-board-division="'+escapeHTML(s.division)+'" data-board-metric="'+escapeHTML(metric)+'">All '+view.total+' ›</a>':
   '<button type="button" class="befn-bc-more" data-board-open="'+escapeHTML(metric)+'">All '+view.total+' ›</button>'):'';
  // No line under the title (owner, 3 Dec 2026: "remove the noise and just have a calculations area"): what the number
  // is stays in the title's tooltip, and every definition is in "How the numbers work".
  return '<section class="befn-bcard'+(view.isRating?' is-rating':view.isTotal?' is-total':view.isOdd?' is-odd':'')+'"><header><h4 title="'+escapeHTML(note+" · "+countNote)+'">'+escapeHTML(view.label)+'</h4></header>'+(view.isOdd?oddLeadHTML(view):'')+body+more+'</section>';
 }
 // Phones swipe one board at a time (owner, 4 Dec 2026: "can we have the boards swipe right", answered "Swipe between
 // boards"): each group is a row of full-width cards with dots under it, the current one in the accent colour; a dot
 // jumps to its board. Wider screens keep the grid and hide the dots (ufc-stat-leaderboards.css).
 const dotsHTML=n=>n>1?'<div class="befn-bdots" role="group" aria-label="Boards in this group">'+
  Array.from({length:n},(_,i)=>'<button type="button" data-bdot="'+i+'" aria-label="Board '+(i+1)+' of '+n+'"'+(i?'':' aria-current="true"')+'></button>').join("")+'</div>':'';
 function syncDots(grid){
  const dots=grid?.parentElement?.querySelector(":scope>.befn-bdots");
  if(!dots||!grid.clientWidth)return;
  const cards=[...grid.querySelectorAll(".befn-bcard")];
  if(!cards.length)return;
  const x=grid.scrollLeft,at=cards.reduce((best,c,i)=>Math.abs(c.offsetLeft-grid.offsetLeft-x)<Math.abs(cards[best].offsetLeft-grid.offsetLeft-x)?i:best,0);
  dots.querySelectorAll("[data-bdot]").forEach((d,i)=>{if(i===at)d.setAttribute("aria-current","true");else d.removeAttribute("aria-current");});
 }
 let dotFrame=0;
 if(typeof document!=="undefined"&&typeof document.addEventListener==="function")document.addEventListener("scroll",e=>{
  const g=typeof Element!=="undefined"&&e.target instanceof Element&&e.target.matches("[data-befn-v3-leaderboards] .befn-bgroup .befn-bgrid")?e.target:null;
  if(!g||dotFrame)return;
  dotFrame=requestAnimationFrame(()=>{dotFrame=0;syncDots(g);});
 },true);
 const countryRegion=new Intl.DisplayNames(["en-AU"],{type:"region"});
 const countryName=code=>({"gb-eng":"England","gb-sct":"Scotland","gb-wls":"Wales","gb-nir":"Northern Ireland",
  unknown:"Unknown country"})[code]||countryRegion.of(code.toUpperCase());
 const countryPct=value=>value.toFixed(1)+"%";
 const countryGoatPool=s=>s.division==="women"||s.division.startsWith("womens-")?"women":"men";
 const countryGoat=()=>totalsData?.asOf===boardData?.asOf?totalsData?.countryGoat:null;
 const countryGoatLink=(slug,name)=>'<a href="#fighter/ufc--'+encodeURIComponent(slug)+'">'+escapeHTML(name)+'</a>';
 function countryGoatBoards(s){
  const data=countryGoat();
  const pool=data?.pools[countryGoatPool(s)];
  if(!pool)return {};
  const countryTitles={fighters:"Fighters by country",champions:"Champions by country",
   conversion:"Champion conversion rate",average:"Best average rating by country"};
  const boards={};
  for(const [id,label] of Object.entries(countryTitles)){
   boards["country-"+id]={label,rows:pool.countries[id],country:id,
    caption:id==="average"?"Average of available career peaks.":""};
  }
  // No All-time greats group: the All-time view's Career highs already rank "Peak BEFN score" (owner, 5 Dec 2026).
  return boards;
 }
 function countryGoatRow(s,board,key,i){
  const data=countryGoat(),pool=data.pools[countryGoatPool(s)];
  let name,detail,value;
  if(board.country){
   const row=pool.countryRows[key],label=escapeHTML(countryName(key));
   const flag=/^[a-z]{2}(?:-[a-z]{3})?$/.test(key)?
    '<img class="befn-board-flag" src="assets/img/flags/'+key+'.svg" alt="" loading="lazy">':"";
   name=board.country==="fighters"?'<button type="button" class="befn-country-link" data-country-open="'+key+'">'+label+'</button>':label;
   name=flag+name;
   const best=data.fighters[row.best];
   if(board.country==="fighters"){
    detail=countryPct(row.share)+' of fighters · '+row.champions+' champions'+(best?
     '<br>Best: '+countryGoatLink(row.best,best.name)+' '+best.score.toFixed(1):"");
    value=row.fighters+' fighters';
   }else if(board.country==="champions"){
    detail=row.reigns+' reigns · '+row.defences+' defences · '+row.current+' current';
    value=row.champions+' champions';
   }else{
    detail=row.fighters+' fighters'+(board.country==="conversion"?' · '+row.champions+' champions':"");
    value=board.country==="conversion"?countryPct(row.conversion):row.average.toFixed(1);
   }
  }else{
   const fighter=data.fighters[key];
   name=countryGoatLink(key,fighter.name)+exChampMark([key,fighter.name,fighter.divisions[0],null,fighter.current])+
    (fighter.active?' <span class="befn-retired">Active</span>':retiredMark([key,fighter.name,null,null,false,false,fighter.lastYear]));
   const divisions=fighter.divisions.map(div=>data.divisions[div]).join(", ");
   detail=[boardRecord(fighter.record),escapeHTML(divisions),escapeHTML(fighter.date)].filter(Boolean).join(" · ");
   value=fighter.score===null?"Unrated":fighter.score.toFixed(1);
  }
  return '<li'+(i<3?' class="is-top"':'')+'><span class="befn-bc-place">'+(i+1)+'</span>'+
   '<span class="befn-bc-name"><span class="befn-board-item">'+name+'</span><small>'+detail+
   '</small></span><b class="befn-bc-value">'+value+'</b></li>';
 }
 const countryGoatCaption=board=>board.caption?'<small>'+escapeHTML(board.caption)+'</small>':"";
 function countryGoatCard(s,id,board){
  return '<section class="befn-bcard befn-country-goat"><header><h4>'+escapeHTML(board.label)+'</h4>'+countryGoatCaption(board)+'</header>'+
   (board.rows.length?'<ol>'+board.rows.slice(0,10).map((key,i)=>countryGoatRow(s,board,key,i)).join("")+'</ol>'+
   '<button type="button" class="befn-bc-more" data-country-goat-open="'+id+'">All '+board.rows.length+
   ' ›</button>':'<p class="befn-bc-empty">No fighters qualify yet.</p>')+'</section>';
 }
 function countryGoatTable(s){
  const boards=countryGoatBoards(s),pool=countryGoat()?.pools[countryGoatPool(s)];
  const country=pool?.countryRows[s.countryOpen];
  const board=country?{label:countryName(s.countryOpen)+" UFC fighters",rows:country.members}:boards[s.countryGoatOpen];
  const back=country?'<button type="button" class="befn-board-back" data-country-goat-open="country-fighters">‹ Back to countries</button>':"";
  return '<button type="button" class="befn-board-back" data-board-view="grid">‹ Back to top 10s</button>'+back+
   (board?'<section class="befn-bcard befn-country-goat"><header><h4>'+escapeHTML(board.label)+'</h4>'+countryGoatCaption(board)+'</header>'+
   '<ol>'+board.rows.map((key,i)=>countryGoatRow(s,board,key,i)).join("")+'</ol></section>':
   '<p class="befn-board-placeholder">This list is unavailable for the selected division.</p>');
 }
 const LOSING="Losing records";
 function boardGridHTML(s){
  const groups={};
  // Finishing (2 boards) and Pace (1) share a row so no group is a lone card.
  for(const x of BD().stats){const g=x.group==="Finishing"||x.group==="Pace"?"Finishing and pace":x.group;(groups[g]=groups[g]||[]).push(x.id);}
  const win=allOn()?BD().windows.career:boardData.windows[s.window]||"";
  // Phones (panel, 28 Nov 2026: 35 of 50 missed boards off to the side): the first two boards of a group stack in full
  // view and only the rest scroll sideways, under a line saying how many more there are. On wider screens the two
  // wrappers are display:contents, so every card sits in the one grid as before.
  // Phones show one group at a time, picked from a row of chips (owner, 1 Dec 2026); wider screens show every group.
  // The definitions that sat under each group heading are in "How the numbers work" below the boards.
  const sec=(title,sub,cards,extra)=>{
   const lead=cards.slice(0,2),rest=cards.slice(2);
   return '<section class="befn-bgroup" data-group="'+escapeHTML(title)+'"><div class="befn-bgroup-head"><h3>'+escapeHTML(title)+'</h3><span>'+escapeHTML(sub)+'</span></div>'+(extra?.intro||'')+
    '<div class="befn-bgrid" style="--cols:'+([13,14].includes(cards.length)?4:cards.length>5?(cards.length%4===0||cards.length===7?4:3):cards.length)+'">'+
    '<div class="befn-blead">'+lead.join("")+'</div>'+
    (rest.length?'<p class="befn-brail-hint" aria-hidden="true">'+rest.length+' more '+(rest.length===1?'board':'boards')+' · swipe ›</p><div class="befn-brail">'+rest.join("")+'</div>':'')+
    '</div>'+dotsHTML(cards.length)+(extra&&extra.after||'')+'</section>';
  };
  const rw=s.ratingWindow&&s.ratingWindow!=="career"&&boardData.ratingChange?.[s.ratingWindow]?s.ratingWindow:"career";
  // A window adds its own "Who moved" section above the Ratings, which stay on the whole career (panels, 28 Nov 2026:
  // replacing the rating board lost the ranking for 45 of 50; tucking the movers into the phone swipe row hid them).
  const career={...s,ratingWindow:"career"};
  // "Who wins?" follows the Ratings group at full width (owner, 8 Dec 2026: the fight-night card is too big for a board slot).
  const ratingCards=BOARD_RATING_ORDER.map(id=>boardCardHTML(id,career,10));
  const moved=rw!=="career"?'<section class="befn-bgroup befn-bgroup-moved" data-group="Ratings"><div class="befn-bgroup-head"><h3>Who moved</h3><span>'+
   escapeHTML(boardData.windows[rw]+" · "+scopeLabel(s.division))+'</span></div><p class="befn-bgroup-key">How much each BEFN rating rose or fell since '+
   escapeHTML(boardData.ratingChange[rw].from)+', in points of win chance, for fighters who fought since. The ratings below always use the whole UFC career.</p>'+
   '<div class="befn-bgrid" style="--cols:1">'+boardCardHTML("overall",{...s,ratingWindow:rw},10)+'</div></section>':'';
  // With a window pressed, the head says plainly that the ratings did not change (panel round 4: 41 of 50 asked).
  // Career highs (owner, 1 Dec 2026): All-time only, their own group; the Totals group keeps the counts.
  const highs=totalsReady()?TD().stats.filter(t=>t.group==="Career highs"):[];
  const highsSec=highs.length?sec("Career highs","Best while rated, after any UFC fight since 2000 · "+scopeLabel(s.division),highs.map(t=>boardCardHTML(t.id,{...s,window:"career"},10))):'';
  const totals=totalsReady()?sec("Totals",win+" · "+scopeLabel(s.division),TD().stats.filter(t=>t.group!=="Career highs"&&t.group!==LOSING).map(t=>boardCardHTML(t.id,s,10))):'';
  // Losing records (owner, 4 Dec 2026: "negative records as well"): the same total boards, in their own group after Totals.
  const losing=totalsReady()?TD().stats.filter(t=>t.group===LOSING):[];
  const losingSec=losing.length?sec(LOSING,win+" · "+scopeLabel(s.division),losing.map(t=>boardCardHTML(t.id,s,10))):'';
  const stats=Object.entries(groups).map(([g,ids])=>sec(g,win+(s.division==="all"?"":" · "+scopeLabel(s.division)),ids.map(id=>boardCardHTML(id,allOn()?{...s,window:"career"}:s,10)))).join("");
  // Oddities (owner, 10 Dec 2026) follow the Ratings (All-time: lead), always over the whole UFC career.
  const odd=oddReady()?sec(ODD,(allOn()?"UFC careers since 2000":"UFC career")+" · "+scopeLabel(s.division),oddData.stats.filter(t=>!(allOn()&&t.activeOnly)).map(t=>boardCardHTML(t.id,{...s,window:"career"},10))):'';
  const body=allOn()?odd+highsSec+totals+losingSec+stats:
   moved+sec("Ratings",scopeLabel(s.division)+" · UFC career",ratingCards)+odd+totals+losingSec+stats;
  const boards=countryGoatBoards(s),pool=countryGoat()?.pools[countryGoatPool(s)];
  const cards=prefix=>Object.entries(boards).filter(([id])=>id.startsWith(prefix))
   .map(([id,board])=>countryGoatCard(s,id,board));
  const sex=countryGoatPool(s)==="women"?"Women":"Men";
  const additions=pool?
   sec("Countries",sex,cards("country-"),{intro:'<p class="befn-bgroup-key">'+pool.champions+
    ' UFC champions from '+pool.fighters+' fighters since 2000 — '+countryPct(pool.fighters?100*pool.champions/pool.fighters:0)+
    ' of fighters ever become champion.</p>'}):"";
  return recordsHTML(s)+groupChips(body+additions);
 }
 // The chip row over the groups: one chip per group in page order; the chosen one (or the first) is shown on phones.
 function groupChips(body){
  const names=[...new Set([...body.matchAll(/<section class="befn-bgroup[^"]*" data-group="([^"]+)"/g)].map(m=>m[1]))];
  if(!names.length)return body;
  const on=names.map(n=>n.replace(/&amp;/g,"&")).includes(boardState.group)?boardState.group:names[0].replace(/&amp;/g,"&");
  const chips='<div class="befn-bchips" role="group" aria-label="Board groups">'+names.map(n=>'<button type="button" data-board-group="'+n+'" aria-pressed="'+(n.replace(/&amp;/g,"&")===on)+'">'+n+'</button>').join("")+'</div>';
  return chips+body.replace(/<section class="befn-bgroup([^"]*)" data-group="([^"]+)"/g,(m,c,g)=>'<section class="befn-bgroup'+c+(g.replace(/&amp;/g,"&")===on?' is-on':'')+'" data-group="'+g+'"');
 }
 // Record book: facts from the stats build (totals.json), about the whole roster, so only with "All divisions". Phones
 // show the first four and a button for the rest; wider screens show them all.
 // Phones show two facts, wider screens one row of four (owner, 1 Dec 2026, desktop option 3); the rest open with the button.
 const RECORDS_PHONE=2,RECORDS_WIDE=4;
 const moreWord=k=>k+" more "+(k===1?"record":"records");
 const recordsMoreLabel=n=>boardState.recordsOpen?"Fewer records":'<span class="is-phone">'+moreWord(n-RECORDS_PHONE)+'</span>'+
  (n>RECORDS_WIDE?'<span class="is-wide">'+moreWord(n-RECORDS_WIDE)+'</span>':'');
 function recordsHTML(s){
  if(!totalsReady()||s.division!=="all"||!Array.isArray(TD().facts)||!TD().facts.length)return "";
  const facts=TD().facts.filter(f=>Array.isArray(f.fighters)&&f.fighters.every(i=>BD().fighters[i]));
  if(!facts.length)return "";
  const line=f=>escapeHTML(f.text).replace(/\{(\d)\}/g,(m,i)=>{const x=BD().fighters[f.fighters[+i]];return x?boardLink(x[0],x[1])+exChampMark(x)+retiredMark(x):m;});
  return '<section class="befn-records'+(boardState.recordsOpen?' is-open':'')+'" aria-labelledby="befn-records-h"><div class="befn-records-head">'+
   '<h3 id="befn-records-h">Record book</h3></div>'+
   '<ol class="befn-records-list">'+facts.map(f=>'<li class="befn-record"><strong>'+escapeHTML(f.big)+'</strong><span>'+escapeHTML(f.label)+'</span><p>'+line(f)+'</p></li>').join("")+'</ol>'+
   (facts.length>RECORDS_PHONE?'<button type="button" class="befn-records-more'+(facts.length>RECORDS_WIDE?' has-wide':'')+'" data-records-more aria-expanded="'+boardState.recordsOpen+'">'+recordsMoreLabel(facts.length)+'</button>':'')+
   '</section>';
 }
 // "Who wins?" (owner, 8 Dec 2026: the fight-night card, any two rated fighters past or present, a weight edge across
 // divisions, no percentage) is drawn by assets/who-wins.js into this mount, full width at the foot of the boards.
 function compareHTML(s){
  return '<section class="befn-compare befn-ww" data-who-wins aria-labelledby="ww-h"></section>';
 }
 // "How the numbers work" (owner, 1 Dec 2026): every definition in one closed dropdown under the boards, instead of a
 // key under each group heading and a paragraph at the foot. A full table adds its own rule first.
 function howHTML(board){
  const item=(t,d)=>'<dt>'+t+'</dt><dd>'+d+'</dd>';
  return '<details class="befn-board-how"'+(boardState.howOpen?' open':'')+'><summary>How the numbers work</summary><dl>'+
   (board?item("This board",board):'')+
   item("BEFN score","Out of 100; 50 is an average UFC fighter of the same sex.")+
   item("Other ratings, 1 to 99","Better than that many in 100 rated UFC fighters of the same sex. Form uses active fighters’ recent fights.")+
   item("Who is rated","After 3 UFC fights with full round-by-round statistics; <em class=\"befn-early\">Early</em> marks a rating built on 3 or 4.")+
   item("Beside each name","The fighter’s UFC record, with draws and no contests only when there are any. A belt marks a current or former UFC champion; (r. 2017) a fighter whose last UFC fight was in 2017.")+
   item("Statistics boards","Need "+BD().minFights+" UFC fights with full statistics and "+Math.round(BD().minCageSeconds/60)+" minutes in the cage in the period. An equal value goes to the fighter with more fights.")+
   item("Totals","Wins and finishes count every UFC fight; strikes, knockdowns, takedowns and control time count fights with full statistics.")+
   item("Losing records","Losses and stoppages count every UFC fight. Losses in a row run oldest fight first: a win or a draw ends a run, a no contest neither adds to it nor ends it. Times knocked down, times taken down and time controlled by opponents count fights with full statistics.")+
   item(ODD,"Whole UFC career, whatever the Period. Average fight and finish times and the decision shares need 5 UFC fights (4 finish wins for the fastest finisher), timed from the opening bell to the finish or final horn; no contests are left out. Strike-target shares need 5 fights with full statistics and 300 significant strikes landed. Bonuses cover the current roster only.")+
   item("Rates and shares","Rates are per minute in the cage; shares are a percentage of attempts. Where less is better (strikes absorbed, for example) the lowest leads.")+
   (allOn()?item("Career highs","The best each fighter reached while rated, after any UFC fight since November 2000, worked out today’s way. “Fights as” boards count the UFC fights after which a fighter was the top rated man or woman, overall or in one skill."):
    item("Period","Changes the statistics and totals, and adds Who moved to the Ratings; the ratings themselves always use the whole UFC career."))+
   item("UFC #","The official UFC ranking, a media vote. BEFN rates from results and statistics, so the order can differ.")+
   '</dl><p>Updated '+escapeHTML(BD().asOf)+'.</p></details>';
 }
 function showBoard(root){
  const results=root.querySelector(".befn-v3-board-results");
  const windows=root.querySelector(".befn-board-windows"),metricField=root.querySelector(".befn-board-metric-field");
  const grid=boardState.view==="grid";
  const view=boardRows();
  const found=searchRows(boardState.query);
  root.classList.toggle("is-grid",grid&&!found);
  const wantAll=boardState.scope==="alltime";
  if(windows)windows.hidden=!!found||wantAll||boardState.view==="country-goat"||(!grid&&view.isRating&&boardState.metric==="form");
  if(metricField)metricField.hidden=grid||!!found||boardState.view==="country-goat";
  const periodSel=root.querySelector("#befn-board-window");if(periodSel)periodSel.value=boardState.window;
  root.querySelectorAll("[data-board-scope]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.boardScope===boardState.scope)));
  const ratingGroup=root.querySelector('#befn-board-metric optgroup[label="Ratings"]');
  if(ratingGroup)ratingGroup.disabled=wantAll;
  addHighsOptions(root,wantAll);
  root.querySelectorAll("#befn-board-metric option[data-active-only]").forEach(o=>{o.disabled=wantAll;});
  root.querySelectorAll("[data-board-view]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.boardView===boardState.view)));
  if(found){results.innerHTML=searchHTML(found);return;}
  if(boardState.view==="country-goat"){
   results.innerHTML=countryGoatTable(boardState);
   return;
  }
  if(wantAll&&!allData){
   results.innerHTML='<p class="befn-board-placeholder">'+(allFailed?'All-time statistics are not available right now.':'Loading every UFC fighter since 2000…')+'</p>';
   return;
  }
  root.querySelectorAll("[data-board-window]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.boardWindow===boardState.window)));
  if(grid){
   // "Who wins?" sits at the foot of the page, after the boards and their key (owner, 9 Dec 2026).
   results.innerHTML=boardGridHTML(boardState)+howHTML("")+compareHTML(boardState);
   // The Period menu never changes the Ratings, so phones hide it while the Ratings chip is on (owner, 9 Dec 2026:
   // "Does this date selector actually change any of the results??"). Who moved keeps the window it shows in its heading.
   // Oddities are whole-career boards too (owner, 10 Dec 2026), so the same goes for their chip.
   root.classList.toggle("is-ratings-on",["Ratings",ODD].includes(results.querySelector(".befn-bgroup.is-on")?.dataset.group));
   mountWhoWins(results);
   return;
  }
  const scope=scopeLabel(boardState.division);
  const when=view.isOdd?(allOn()?BD().windows.career:"UFC career"):view.isRating?(view.isChange?"Change since "+view.from+", fighters who fought since":view.ratingWindow==="career"?"Whole UFC career, recent fights count most":"UFC career"):allOn()?BD().windows.career:boardData.windows[boardState.window];
  const display=view.rows.slice(0,30);
  results.innerHTML='<button type="button" class="befn-board-back" data-board-view="grid">‹ Back to top 10s</button>'+
   '<div class="befn-board-result-head"><h3>'+escapeHTML(view.label)+'</h3><p>'+
   escapeHTML(scope)+' · '+escapeHTML(when)+' · '+view.total+' qualifying fighters'+(view.lower?' · Lower is better':'')+'</p>'+
   (boardState.metric==="overall"?'<p>'+(view.isChange?'Biggest movers: points of win chance gained or lost. For the best rated, press UFC career.':RATING_HINT)+'</p>':'')+'</div>'+
   (boardState.metric==="overall"&&!view.isChange?compareHTML(boardState):'')+
   (display.length?'<ol class="befn-board-list">'+display.map(r=>boardRowHTML(r,view.unit)).join("")+'</ol>':
    (view.formLoading?'<p class="befn-board-placeholder">Loading Form…</p>':'<p class="befn-board-placeholder">No fighters qualify for this board yet.</p>'))+
   howHTML((view.isRating?'':view.isOdd?escapeHTML(view.about)+(view.minimum>1?' Needs '+view.minimum+' '+(view.basis==="finishes"?'finish wins':view.basis==="stat"?'UFC fights with full statistics and 300 significant strikes landed':'UFC fights')+'.':''):view.isTotal?(view.basis==="high"?'The best BEFN score each fighter reached while rated, after any UFC fight since UFC 28, worked out today’s way from every UFC fight since 2000 against the fighters active at the time.':view.basis==="top"?'Counts the UFC fights after which the fighter was '+TOP_WHAT(boardState.metric)+' among all established UFC fighters of their sex, since UFC 28, worked out today’s way.':view.basis==="fights"?'Counts every UFC fight in this window.':
    'Counts UFC fights with full round-by-round statistics in this window; a fighter\'s earliest fights may not have them.'):'A fighter needs '+view.minimum+' UFC fights with full round-by-round statistics and '+
    Math.round(BD().minCageSeconds/60)+' minutes in the cage in this window.'));
  mountWhoWins(results);
 }
 function mountWhoWins(el){
  if(typeof window!=="undefined"&&window.BEFNWhoWins)window.BEFNWhoWins.mount(el,{boardData,division:boardState.division});
 }
 // Shared with the Fighters hub: the rating cards for one division, from the same data and rules as the Analysis page.
 if(typeof window!=="undefined")window.BEFNBoards={
  ready:()=>!!boardData,
  failed:()=>boardFailed,
  load(fn){if(boardData||boardFailed){fn&&fn();return;}if(fn)boardWaiters.push(fn);loadBoards();},
  cards(division,metrics,n){
   if(!boardData)return "";
   const s={...boardState,division,window:"l36",ratingWindow:"career"};
   forceActive=true;
   try{return (metrics||BOARD_RATING_ORDER).map(m=>boardCardHTML(m,s,n||5,{link:true})).join("");}finally{forceActive=false;}
  }
 };
 function applyV3(f){
  const record=v3For(f);
  // A schema-4 statistical snapshot never supersedes an independently
  // reviewed fighter's source-verified classification or UFC record.
  if(record&&!isReviewedUfc(f)){
   f.category=record.category;
   f.classification={...f.classification,label:record.category,score:record.trajectory,version:3};
  }
 }
 function getName(article,side){
  const el=article.querySelectorAll(".result-contender-info > strong")[side];
  if(!el)return "";
  const nodes=[...el.childNodes].filter(x=>x.nodeType===3).map(x=>x.textContent).join(" ").trim();
  if(nodes)return nodes;
  // Name already linked: read the name, not the AUS / NZ marker or the rank and tier tags beside it.
  const copy=el.cloneNode(true);copy.querySelectorAll(".befn-local,.result-fighter-rank,.result-fighter-tier").forEach(x=>x.remove());
  return copy.textContent.replace(/\s+#\d+\s*$/,"").trim();
 }
 function sportFor(article,a,b){
  if(a?.sport)return a.sport;
  if(b?.sport)return b.sport;
  const explicit=article.closest("[data-befn-sport]")?.dataset?.befnSport;
  if(explicit)return explicit==="boxing"?"Boxing":"MMA";
  const root=article.closest("#upcoming-cards-root");
  const sport=root?.dataset?.upcomingSport ||window.BEFNSport?.get()||"";
  return sport==="boxing"?"Boxing":"MMA";
 }
 function matchupKey(article,names){
  const card=article.closest("[data-upcoming-card],[data-result-event]");
  const id=card?.dataset?.upcomingCard||card?.dataset?.resultEvent||"";
  return id+":"+names.map(norm).join(":");
 }

 const secTime=s=>Number.isInteger(s)&&s>=0?
  Math.floor(s/60)+":"+String(s%60).padStart(2,"0"):"—";
 const plainDate=str=>String(str||"").replace(/^\s+/,"");
 // Last five UFC fights. Where the stats build holds the fighter, they come from its file (kept current by the
 // results import); the reviewed profile's "latest" and the V3 snapshot are from the day each was checked and miss
 // a fight since. A name two fighters share is never matched on the name alone.
 function isSharedName(key){try{return sharedNames.has(key)}catch(e){return false}}   // sharedNames is declared further down
 function freshRows(f){
  if(!f||!isUfcProfile(f)||(!f.statsSlug&&isSharedName(norm(f.name))))return null;
  const s=statsFor(f),SP=window.BEFNStatsProfile;
  if(!s?.fights?.length)return null;
  return s.fights.slice(0,5).map(b=>({date:b.date,opponent:b.opponent,outcome:b.outcome,boutId:b.boutId,
   method:SP?.methodText?SP.methodText(b):""}));
 }
 function latestRows(f){
  const fresh=freshRows(f);
  if(fresh)return fresh;
  if(!f||!Array.isArray(f.latest))return [];
  return f.latest.filter(x=>x&&x.opponent&&/^(W|L|D|NC|WIN|LOSS|DRAW|NO CONTEST)$/i.test(String(x.outcome||x.result||"")))
    .slice(0,5);
 }
 function shortRecord(f){
  return f?.record?String(f.record).replace(/\s*\([^()]*KOs?\)/i,""):"Record unavailable";
 }
 function outcomeTag(item){
  const result=String(item.outcome||item.result||"").toUpperCase().trim();
  const mark=result==="W"||result==="WIN"?"W":result==="L"||result==="LOSS"?"L":result==="NC"||result==="NO CONTEST"?"NC":"D";
  const className=mark==="W"?"is-win":mark==="L"?"is-loss":mark==="NC"?"is-no-contest":"is-draw";
  // One chip (owner, 4 Dec 2026): it says how the fight ended (KO, TKO, KO/TKO where the source does not say which, SUB,
  // DEC), the colour gives the result; the letter only where the method is unknown.
  const RC=globalThis.BEFNResultChip,text=RC?RC.code(mark,item.method):mark;
  return '<span class="befn-history-outcome '+className+'" aria-label="'+escapeHTML(RC?RC.label(mark,item.method):mark)+'"><b>'+escapeHTML(text)+'</b></span>';
 }
 // Read exact elapsed bout time from BEFN's UFC statistical archive when older
 // scouting summaries omitted cageSec. Only match the same opponent and date.
 function historyCageSeconds(row,officialFights){
  const saved=Number.isInteger(row?.cageSec)&&row.cageSec>=0?row.cageSec:null;
  // Normalise letters such as Polish ł that NFKD does not decompose.
  const matchName=value=>norm(String(value||"").replace(/[łŁ]/g,"l").replace(/[øØ]/g,"o").replace(/[đĐðÐ]/g,"d"));
  const opponent=matchName(row?.opponent);
  const rawDate=String(row?.date||"").trim();
  const monthYear=rawDate.match(/^([A-Za-z]+)\s+(\d{4})$/);
  const monthIndex=monthYear?["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"].indexOf(monthYear[1].slice(0,3).toLowerCase()):-1;
  const time=monthYear?NaN:Date.parse(rawDate);
  const fight=Array.isArray(officialFights)?officialFights.find(b=>{
   if(!Number.isInteger(b?.seconds)||b.seconds<0||!opponent)return false;
   const other=matchName(b.opponent);
   // Legacy rows sometimes prefix a fighter with two initials, e.g. "CU Carlos Ulberg".
   if(!other||!(opponent===other||(opponent.endsWith(other)&&opponent.length-other.length<=3)))return false;
   const eventDate=String(b.date||"");
   if(monthYear)return monthIndex>=0&&eventDate.slice(0,7)===monthYear[2]+"-"+String(monthIndex+1).padStart(2,"0");
   const boutTime=Date.parse(eventDate);
   return Number.isFinite(time)&&Number.isFinite(boutTime)&&Math.abs(time-boutTime)<=86400000;
  }):null;
  return fight?fight.seconds:saved;
 }
 function fightHistoryColumn(f,heading){
  const fights=latestRows(f);
  const official=f?.sport==="MMA"?statsFor(f):null;
  return '<section class="befn-history-side"><div class="befn-history-fighter"><b>'+escapeHTML(heading)+'</b>'+
   '<span>'+escapeHTML(f?shortRecord(f):"Profile not yet available")+'</span></div>'+
   '<div class="befn-history-table-head" aria-hidden="true"><span>Result / opponent</span><span>Cage time</span></div>'+
   (fights.length?fights.map(h=>
    '<div class="befn-history-fight">'+outcomeTag(h)+
    '<div class="befn-history-desc"><small>'+escapeHTML(plainDate(h.date))+'</small>'+
    '<strong>'+escapeHTML(h.opponent)+'</strong>'+
    '<span>'+escapeHTML(h.method||"Method not recorded")+'</span></div>'+
    '<div class="befn-history-duration" title="Total cage time, not control time" aria-label="Total cage time '+escapeHTML(secTime(historyCageSeconds(h,official?.fights)))+'">'+
    '<strong>'+escapeHTML(secTime(historyCageSeconds(h,official?.fights)))+'</strong></div></div>').join(""):
    '<p class="befn-history-empty">Last five verified results not yet available.</p>')+'</section>';
 }
 const lastFivePanel=(f,names)=>{
  return '<section class="befn-history-two befn-history-with-cage" aria-label="Last five fights and cage time side-by-side">'+
   fightHistoryColumn(f[0],names[0])+fightHistoryColumn(f[1],names[1])+'</section>'+
   '<p class="befn-snapshot-disclaimer befn-history-cage-note">'+
   'Cage time is total elapsed fight time; — means exact duration unavailable.'+
   '</p>';
 };
 const availableNumber=(v,digits)=>{
  return typeof v==="number"&&Number.isFinite(v)?v.toFixed(digits??0):"—";
 };
 const referenceStat=(f,key)=>{
  // Screenshot comparison figures are illustrative and never treated as sourced observations.
  const data=statRecord(f)?.stats;
  if(!data)return null;
  const map={sigLandedPerMin:"slpm",sigAbsorbedPerMin:"sapm",sigAccuracy:"strAcc"};
  const val=data[map[key]];
  return typeof val==="number"&&Number.isFinite(val)?val:null;
 };
 function statsPanel(f,names){
  const rows=[
   ["Striking",null],
   ["Significant strikes / min","sigLandedPerMin","rate"],
   ["Strikes absorbed / min","sigAbsorbedPerMin","rate"],
   ["Striking accuracy","sigAccuracy","percent"],
   ["Total strikes landed (tracked)","totalLanded","count"],
   ["Total strike differential (tracked)","totalStrikeDifferential","signed"],
   ["Significant strike differential (tracked)","sigStrikeDifferential","signed"],
   ["Knockdowns landed","knockdowns","count"],
   ["Grappling",null],
   ["Control time","controlSec","time"],
   ["Takedowns landed","takedowns","count"],
   ["Takedowns defended","takedownsDefended","count"],
   ["Submission attempts","submissionAttempts","count"]
  ];
  const body=rows.map(([label,key,fmt])=>{
   if(!key)return '<h4 class="befn-history-stat-heading">'+escapeHTML(label)+'</h4>';
   const values=f.map(x=>{
    const d=trackedUfcStats.get(norm(x?.name));
    const field=key==="knockdowns"?"knockdowns":
     key==="controlSec"?"controlSec":
     key==="takedowns"?"takedowns":
     key==="submissionAttempts"?"subAttempts":key;
    const entry=d?.totals?.[field];
    if(Number.isInteger(entry?.value))return entry.value;
    return referenceStat(x,key);
   });
   const value=x=>x===null?"—":fmt==="rate"?availableNumber(x,2):
    fmt==="percent"?availableNumber(x)+"%":fmt==="time"?secTime(x):
    fmt==="signed"?trackedMetric(x,"signed"):String(x);
   return '<div class="befn-history-stat"><b>'+escapeHTML(value(values[0]))+'</b>'+
    '<span>'+escapeHTML(label)+'</span><b>'+escapeHTML(value(values[1]))+'</b></div>';
  }).join("");
  return '<section class="befn-history-stats"><div class="befn-history-stats-head"><strong>'+
    escapeHTML(names[0])+'</strong><span>Last five / available sample</span><strong>'+escapeHTML(names[1])+'</strong></div>'+
    body+'<p class="befn-snapshot-disclaimer">— indicates unavailable statistics.</p></section>';
 }
 const inchesText=inches=>typeof inches==="number"&&Number.isFinite(inches)?
  Math.floor(inches/12)+"′"+(inches%12===0?0:Math.round((inches%12)*10)/10)+"″":"—";
 function talePanel(f,names){
  const rows=[
   ["Age",x=>Number.isInteger(x?.tale?.age)?String(x.tale.age):"—",false],
   ["Height",x=>inchesText(x?.tale?.heightIn),false],
   ["Arm reach",x=>inchesText(x?.tale?.reachIn),false],
   ["Professional record",x=>x?.record?shortRecord(x):"—",false],
   ["UFC record",x=>x?.tale?.ufcRecord||"—",false],
   ["Record outside UFC",x=>x?.taleReference?.recordOutsideUFC||"—",true],
   ["UFC title fights",x=>x?.taleReference?.ufcTitleFights||"—",true],
   ["Total finishes",x=>x?.taleReference?.totalFinishes||"—",true],
   ["KO/TKO",x=>x?.taleReference?.koTko||"—",true],
   ["Submission",x=>x?.taleReference?.submissions||"—",true],
   ["Unanimous decisions",x=>x?.taleReference?.unanimousDecisions||"—",true],
   ["Split decisions",x=>x?.taleReference?.splitDecisions||"—",true]
  ];
  return '<details class="befn-tale"><summary>Tale of the Tape <span>Age · height · reach · career</span></summary>'+
   '<div class="befn-history-stats-head"><strong>'+escapeHTML(names[0])+'</strong><span>Comparison</span><strong>'+escapeHTML(names[1])+'</strong></div>'+
   rows.filter(row=>!row[2]).map(([label,fn,ref])=>{
    const values=f.map(x=>fn(x));
    if(values.every(v=>v==="—"))return "";
    return '<div class="befn-history-stat"><b>'+escapeHTML(values[0])+'</b><span>'+escapeHTML(label)+'</span><b>'+escapeHTML(values[1])+'</b></div>';
   }).join("")+

   '</details>';
 }
 // Layout B panels (UFC upcoming cards): Stats (last-five tiles), Scores (BEFN ratings, once loaded), Fights.
 function bTabs(article,names){
  const tabs=[["stats","Stats"]];
  if(scoresFor(article,names))tabs.push(["scores","Scores"]);
  tabs.push(["fights","Fights"]);
  return tabs;
 }
 function bPanel(id,article,names,f){
  if(id==="scores")return scoresFor(article,names);
  if(id==="fights"){
   const sides=f.map((p,i)=>'<div><h4>'+escapeHTML(names[i])+' · recent form</h4>'+formHTML(p)+
    (credentialsHTML(p)?'<h4 style="margin-top:12px!important">Credentials</h4>'+credentialsHTML(p):'')+'</div>').join("");
   return lastFivePanel(f,names)+'<div class="befn-snapshot-extra">'+sides+'</div>';
  }
  return tilesFor(article,names)+'<details class="sb-totals"><summary>Tracked totals</summary>'+statsPanel(f,names)+'</details>';
 }
 function renderSnapshotB(article,names,f,pair){
  const B=window.BEFNSnapshotB,T=window.BEFNSnapshotTiles;
  const key=matchupKey(article,names);
  const tapeFor=i=>fighterTape?.fighters?.[T.fold(names[i])]||{};
  const side=i=>({...(pair[i]||{}),tape:tapeFor(i)});
  // Record: the profile's, else the one the card row already shows, so a fighter without a profile still has one.
  const rowRecord=i=>article.querySelectorAll(".result-contender-info .upcoming-fighter-record")[i]?.textContent.trim()||"";
  // Rank, champion and tier tags from the card row travel with the name, since the open snapshot hides that row.
  const rowTags=i=>{const c=article.querySelectorAll(".result-contender-info")[i];return c?[...c.querySelectorAll(".result-fighter-rank,.result-fighter-tier")].map(x=>x.textContent.trim()).filter(Boolean):[]};
  const sides=names.map((n,i)=>({name:n,record:f[i]?.record?shortRecord(f[i]):rowRecord(i)||"—",form:formLetters(f[i]),formMethods:formMethods(f[i]),fig:figureFor(pair[i],n),tags:rowTags(i),gym:fighterGyms?.[T.fold(n)]||null}));
  const shared=pair[0]?.division&&pair[0].division===pair[1]?.division?pair[0].division:"";
  const tabs=bTabs(article,names),stored=selectedTabs.get(key);
  const active=tabs.some(t=>t[0]===stored)?stored:"stats";
  const label=article.querySelector(".result-featured-bout-label")?.textContent.trim()||"";
  const billing=label?label.charAt(0).toUpperCase()+label.slice(1).toLowerCase():"";
  const division=shared||article.querySelector(".result-bout-division")?.textContent.trim()||"";
  const rounds=article.querySelector(".result-bout-rounds")?.textContent.trim()||"";
  const reported=/reported/i.test(article.querySelector(".upcoming-matchup-status")?.textContent||"")?"Reported":"";
  const h={esc:escapeHTML,today:new Date(),division,billing,rounds,status:reported,edges:tapeEdges};
  const buttons=profileLinks(f,names,article);
  return '<details class="befn-fight-snapshot" data-snapshot-key="'+escapeHTML(key)+'" data-b="1" data-tiles="1"'+
   (fighterTape?' data-tape="1"':'')+(tapeEdges?' data-edges="1"':'')+(cutoutRegister?' data-cuts="1"':'')+(fighterCountries?' data-flags="1"':'')+(fighterGyms?' data-gyms="1"':'')+(cardScores?' data-scores="1"':'')+(boardData?' data-ratings="1"':'')+' '+(openSnapshots.has(key)?'open':'')+'>'+
   '<summary>'+SNAP_SUMMARY+'</summary><div class="befn-snapshot-body">'+
   B.tapeHTML(sides,side(0),side(1),h)+
   B.analysisHTML(B.analysisLines(side(0),side(1),names,h.today),h)+
   B.tabsHTML(tabs,active,h)+
   '<div class="sb-panel">'+bPanel(active,article,names,f)+'</div>'+
   buttons+
   '<p class="befn-snapshot-disclaimer">— indicates unavailable data.</p></div></details>';
 }
 // Finished UFC bout on the Results page: the same face-off (owner, 24 Nov 2026), led by the result. Records are the
 // records after the fight, age is age on fight night. No pre-fight analysis or last-five form: we hold no numbers
 // frozen at fight time, and today's last five can include later fights.
 function slugOf(name){return String(name||"").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");}
 // Finished UFC bout (owner, 25 Nov 2026: design D "Poster" with the X insight cards, assets/snapshot-result.js): borderless
 // cutouts on a dark stage led by the result, the finish video when BEFN holds an official clip, a written analysis built
 // from this fight and each fighter's previous fights, this fight's statistics with the notable ones marked, and the last
 // five up to this fight. Everything after the hero is built from data/ufc-stats/fighters/<slug>.json; a part with no data
 // is left out and the older recent-fight tables take the last-five place.
 let clipsReady=false;
 // Every fight snapshot opens with the same toggle (owner, 1 Dec 2026): the label and the shared chevron (assets/chevron.js).
 const SNAP_SUMMARY='<span>Fight snapshot</span>'+(window.BEFNChevron||'');
 function renderResultB(article,names,f){
  const R=window.BEFNSnapshotResult,B=window.BEFNSnapshotB;
  const key=matchupKey(article,names);
  // the fight day is in the event id, at the end ("ufc-x-y-2026-11-07") or in the middle ("ufc-archive-2026-10-10-ufc-fight-night-...")
  const day=/(?:^|-)(\d{4}-\d{2}-\d{2})(?:-|$)/.exec(article.closest("[data-result-event]")?.dataset?.resultEvent||"");
  const dateISO=day?day[1]:"";
  const contenders=[...article.querySelectorAll(".result-matchup .result-contender")];
  const winner=contenders.findIndex(c=>c.classList.contains("is-winner"));
  const record=i=>{const el=contenders[i]?.querySelector(".result-bout-record");return el?[...el.childNodes].filter(x=>x.nodeType===3).map(x=>x.textContent).join("").trim():"";};
  const label=article.querySelector(".result-featured-bout-label")?.textContent.trim()||"";
  const resultText=article.querySelector(".result-matchup-result strong")?.textContent.trim()||"";
  const stats=names.map((n,i)=>statsFor({name:n,statsSlug:f[i]?.statsSlug}));
  const model=dateISO&&stats[0]&&stats[1]?R.analyse(stats[0],stats[1],names,dateISO,winner):null;
  const sides=names.map((n,i)=>({name:n,record:record(i)||"—",note:record(i)?"after the fight":"",fig:figureFor({slug:slugOf(n)},n),initials:B.initialsOf(n)}));
  // headline and kicker: from the stats record when held, else from the result text on the card row
  const [methodDetail="",rest=""]=resultText.split(" · ");
  const rd=/R(\d+)\s*([\d:]+)?/.exec(rest);
  const short=R.shortNames(names);
  const methodWord=model?({ko:"KO",tko:"TKO",ko_tko:"KO/TKO",sub:"submission",dec:"decision"}[model.fight.method]||""):/^ko/i.test(methodDetail)?"KO/TKO":/^sub/i.test(methodDetail)?"submission":methodDetail.replace(/\s*\(.*$/,"").toLowerCase();
  const paren=/\(([^)]+)\)/.exec(methodDetail)?.[1]||"";
  // Inside a result row (owner, 1 Dec 2026) the row above already shows both photos, names, records, the result, the
  // division and the rounds, so the open snapshot adds only what is new: the BEFN pick review, the tale of the tape,
  // the finish video, the analysis, the statistics and the last five. The poster hero is kept only for a bout drawn
  // without that row.
  const inRow=!!article.querySelector(":scope > .result-matchup .result-contender");
  const hero=inRow?"":R.heroHTML(sides,{winner:winner>=0?winner:null,
   kicker:model?"Final · Round "+model.fight.endRound+(model.fight.endTime?" · "+model.fight.endTime:""):rd?"Final · Round "+rd[1]+(rd[2]?" · "+rd[2]:""):"Final",
   headline:winner>=0?short[winner]+(methodWord?" wins by "+methodWord:" wins"):(methodDetail.replace(/\s*\(.*$/,"")||"Draw"),
   sub:paren?paren.charAt(0).toUpperCase()+paren.slice(1):"",
   chip:[label?label.charAt(0).toUpperCase()+label.slice(1).toLowerCase():"",article.querySelector(".result-bout-division")?.textContent.trim()||"",article.querySelector(".result-bout-rounds")?.textContent.trim()||""]});
  // finish video: a KO/TKO or submission win with an official clip that passed the Australian playback check
  let video="";
  const FC=window.BEFNFinishClips;
  if(FC&&winner>=0&&dateISO){
   FC.load().then(()=>{if(!clipsReady){clipsReady=true;update();}});
   const clip=FC.forBout({fighter:names[winner],opponent:names[1-winner],date:dateISO,outcome:"W",method:model?(["ko","tko","ko_tko"].includes(model.fight.method)?"KO/TKO":model.fight.method==="sub"?"Submission":""):methodDetail});
   if(clip)video=R.videoHTML(clip,sides,FC.LABEL,winner);
  }
  const lastFive=stats[0]&&stats[1]&&dateISO?R.lastFiveHTML([R.lastFive(stats[0],dateISO),R.lastFive(stats[1],dateISO)],names):"";
  // tale of the tape: age on fight night, then today's listed height, reach and stance (data/ufc-fighter-tape.json)
  const T=window.BEFNSnapshotTiles;
  const tapeOf=n=>({tape:(T&&fighterTape?.fighters?.[T.fold(n)])||{}});
  const tape=dateISO?R.tapeHTML(B.tapeRows(tapeOf(names[0]),tapeOf(names[1]),new Date(dateISO+"T12:00:00Z")),B):"";
  // BEFN pick review: only a pick logged before the fight (data/ufc-prediction-log.json, assets/fight-predictions.js).
  const eventId=article.closest("[data-result-event]")?.dataset?.resultEvent||"";
  const P=window.BEFNPredictions;
  const pick=P&&P.reviewFor&&/^ufc-/i.test(eventId)&&openSnapshots.has(key)?P.reviewFor(eventId,names,{winner:winner>=0?winner:null,status:article.dataset.resultStatus||"",kind:article.dataset.resultKind||""},()=>update()):"";
  const left=tape+video+(model?R.analysisHTML(model):"");
  const right=(model?R.statsHTML(model):"")+(lastFive||historyHTML(f,names,key));
  return '<details class="befn-fight-snapshot sb-result-snap sr-snap" data-snapshot-key="'+escapeHTML(key)+'" data-b="1" data-sr="'+(model?"1":"0")+'"'+
   (fighterTape?' data-tape="1"':'')+(cutoutRegister?' data-cuts="1"':'')+(fighterCountries?' data-flags="1"':'')+' '+(openSnapshots.has(key)?'open':'')+'>'+
   '<summary>'+SNAP_SUMMARY+'</summary><div class="befn-snapshot-body sr-body'+(inRow?' is-in-row':'')+'">'+hero+pick+
   '<div class="sr-layout"><div class="sr-col">'+left+'</div><div class="sr-col">'+right+profileLinks(f,names,article)+'</div></div>'+
   '<p class="befn-snapshot-disclaimer">— indicates unavailable data.</p></div></details>';
 }
 // Closed card row: the standard cut-out is drawn by the row itself (assets/upcoming-cards.js, owner decision 7 of
 // 1 Dec 2026), so the row no longer swaps in a cut-out on a flag disc here.
 // Ratings bars (Power, Defence, ...) for the older snapshot and the boxing face-off.
 function metricRows(f,sport){
  const rows=f.map(x=>ratingsFor(x,sport)),labels=rows[0].map(x=>x.label);
  return labels.map((label,i)=>{
   const m0=rows[0][i],m1=rows[1][i];
   return '<div class="befn-snapshot-metric">'+
    '<b>'+(m0.score===null?'—':m0.score)+'</b>'+performanceMeter(m0,true)+
    '<span class="befn-snapshot-metric-label">'+escapeHTML(label)+'</span>'+
    performanceMeter(m1,false)+'<b>'+(m1.score===null?'—':m1.score)+'</b></div>';
  }).join("");
 }
 const anyRated=(f,sport)=>f.some(x=>x&&ratingsFor(x,sport).some(m=>Number.isInteger(m.score)));
 // Boxing face-off (owner picked it from the 24 Nov 2026 handover): the UFC face-off on boxing cards and on finished
 // boxing bouts in Results. Most boxers on a card have no BEFN profile, so it is built from what the card row already
 // shows (names, records, rank tags, photo) plus a boxing cutout where data/boxing-cutout-register.json keeps one.
 // We hold no boxing tape (age, height, reach): the tape shows only a stance a BEFN profile states, and there are no
 // analysis lines (those compare UFC fight numbers). Ratings, credentials and the last five appear only on a card and
 // only for a boxer with a profile. A finished bout shows the face-off and result alone: a profile's ratings and last
 // five are from the day it was reviewed and can predate the bout (its record can disagree with the result's).
 function boxingFightsColumn(p,name){
  const B=window.BEFNSnapshotB,fights=p?latestRows(p):[];
  return '<section class="befn-history-side"><div class="befn-history-fighter"><b>'+escapeHTML(name)+'</b>'+
   '<span>'+escapeHTML(p?shortRecord(p):"No BEFN profile yet")+'</span></div>'+
   (fights.length?fights.map(h=>'<div class="befn-history-fight">'+outcomeTag(h)+
    '<div class="befn-history-desc"><small>'+escapeHTML(plainDate(h.date))+'</small>'+
    '<strong>'+escapeHTML(B.dropInitials(h.opponent))+'</strong>'+
    '<span>'+escapeHTML(h.method||"Method not recorded")+'</span></div></div>').join(""):
    '<p class="befn-history-empty">'+(p?'Last five results not yet available.':'')+'</p>')+'</section>';
 }
 function renderBoxingB(article,names,f){
  const B=window.BEFNSnapshotB,key=matchupKey(article,names);
  const finished=article.matches(".is-completed")&&!!article.closest("#results-content [data-result-event]");
  const contenders=[...article.querySelectorAll(".result-matchup .result-contender")];
  const rowSrc=i=>contenders[i]?.querySelector(".result-photo > img")?.getAttribute("src")||"";
  const winner=finished?contenders.findIndex(c=>c.classList.contains("is-winner")):-1;
  const day=/(\d{4}-\d{2}-\d{2})$/.exec(article.closest("[data-result-event]")?.dataset?.resultEvent||"");
  const today=finished&&day?new Date(day[1]+"T12:00:00Z"):new Date();
  // Record: on Results, the one the row shows with its own context ("after fight", "before fight", ...); on a card,
  // the profile's, else the row's. KOs move to the small line so the big figure stays short.
  const recordOf=i=>{
   if(finished){
    const el=contenders[i]?.querySelector(".result-bout-record");
    if(!el||el.classList.contains("is-unverified"))return {record:"—",note:""};
    const r=B.splitKOs([...el.childNodes].filter(x=>x.nodeType===3).map(x=>x.textContent).join("").trim());
    return {record:r.record||"—",note:[r.kos,el.querySelector("small")?.textContent.trim()].filter(Boolean).join(" · ")};
   }
   const r=B.splitKOs(f[i]?.record||contenders[i]?.querySelector(".upcoming-fighter-record")?.textContent.trim()||"");
   return {record:r.record||"—",note:r.kos};
  };
  const rowTags=i=>contenders[i]?[...contenders[i].querySelectorAll(".result-fighter-rank,.result-fighter-tier")].map(x=>x.textContent.trim()).filter(Boolean):[];
  const sides=names.map((n,i)=>{
   const r=recordOf(i);
   return {name:n,record:r.record,note:r.note,form:finished?[]:formLetters(f[i]),formMethods:finished?[]:formMethods(f[i]),
    fig:B.boxingFigure(slugOf(n),boxingCutouts,rowSrc(i)),tags:finished?(i===winner?["Won"]:[]):rowTags(i)};
  });
  const side=i=>({tape:{stance:B.stanceOf(f[i]?.meta)}});
  const label=article.querySelector(".result-featured-bout-label")?.textContent.trim()||"";
  const result=[article.querySelector(".result-matchup-result strong")?.textContent.trim(),
   article.querySelector(".result-matchup-result .result-matchup-scores")?.textContent.trim()].filter(Boolean).join(" · ");
  const h={esc:escapeHTML,today,winner:winner>=0?winner:null,
   billing:label?label.charAt(0).toUpperCase()+label.slice(1).toLowerCase():"",
   division:article.querySelector(".result-bout-division")?.textContent.trim()||"",
   rounds:article.querySelector(".result-bout-rounds")?.textContent.trim()||"",
   status:!finished&&/reported/i.test(article.querySelector(".upcoming-matchup-status")?.textContent||"")?"Reported":"",
   result:finished?result:""};
  const any=f.some(Boolean);
  const bars=!finished&&anyRated(f,"Boxing")?'<div class="befn-snapshot-bars">'+metricRows(f,"Boxing")+'</div>':"";
  const creds=!finished&&f.some(p=>p&&credentialsFor(p).length)?'<div class="befn-snapshot-extra">'+
   f.map((p,i)=>'<div>'+(p?'<h4>'+escapeHTML(names[i])+' · credentials</h4>'+credentialsHTML(p):'')+'</div>').join("")+'</div>':"";
  const fights=!finished&&any?'<section class="befn-recent-history" aria-label="Last five fights"><h3 class="befn-comparison-heading">Last five fights</h3>'+
   '<section class="befn-history-two">'+boxingFightsColumn(f[0],names[0])+boxingFightsColumn(f[1],names[1])+'</section></section>':"";
  const buttons=profileLinks(f,names,article);
  return '<details class="befn-fight-snapshot sb-boxing'+(finished?' sb-result-snap':'')+'" data-snapshot-key="'+escapeHTML(key)+'" data-b="1" data-sport="boxing"'+
   (boxingCutouts?' data-bcuts="1"':'')+' '+(openSnapshots.has(key)?'open':'')+'>'+
   '<summary>'+SNAP_SUMMARY+'</summary><div class="befn-snapshot-body">'+
   B.tapeHTML(sides,side(0),side(1),h)+bars+creds+fights+
   buttons+
   '<p class="befn-snapshot-disclaimer">— indicates unavailable data.</p></div></details>';
 }
 // Profile buttons under a snapshot. A roster profile wins; a UFC fighter in the stats build opens #fighter/ufc--<slug>;
 // other MMA (PFL, ONE, KSW, RIZIN, Cage Warriors) and boxers without a roster profile open the basic profile
 // (#fighter/mma--<slug>, #fighter/boxing--<slug>, assets/fighter-profile-a.js) once BEFN's results and cards are loaded
 // and hold the name. data-pa marks links drawn after that load, so earlier ones are redrawn.
 function profileLinks(f,names,article){
  const PA=window.BEFNProfileA,ready=!!PA?._data?.loaded;
  if(PA&&!ready)PA.load();
  const card=article.closest("[data-upcoming-card],[data-result-event]");
  const cardId=card?.dataset?.upcomingCard||card?.dataset?.resultEvent||"";
  const sport=sportFor(article,f[0],f[1]),ufcCard=sport==="MMA"&&/^ufc-/i.test(cardId);
  return '<div class="befn-snapshot-links" data-portrait-ignore'+(ready?' data-pa="1"':'')+'>'+f.map((p,i)=>{
   const name=p?.name||names[i];let id=p?.id||"";
   if(!id&&ufcCard){const k=norm(names[i]),slug=statsNames.get(k);if(slug&&!isSharedName(k))id="ufc--"+slug;}
   if(!id&&ready&&!ufcCard){const cand=PA.idFor(names[i],sport==="Boxing"?"boxing":"mma");if(cand&&PA.basicFor(cand))id=cand;}
   return id?'<button type="button" data-fighter="'+escapeHTML(id)+'" aria-label="Open '+escapeHTML(name)+' full fighter profile">'+escapeHTML(name)+' profile</button>':
    '<span class="befn-link-unavailable">Profile not yet available</span>';
  }).join("")+'</div>';
 }

 // Name links (owner, 30 Nov 2026: "anywhere I see fighters names it should take me to their fighter profile").
 // fighterIdFor is the lookup profileLinks uses: a roster profile, else a UFC stats-build profile (never on a name two
 // fighters share), else a basic profile once BEFN's results and cards are loaded and hold the name. linkNames finds the
 // places that draw a fighter's name as plain text and wraps it in <a href="#fighter/<id>">. It runs after every render
 // (these panels redraw as innerHTML) and again when the data a lookup needs arrives; a name with no profile stays text.
 function fighterIdFor(name,ctx){
  const k=norm(name);if(!k)return "";
  const p=profileFor(name);if(p?.id)return p.id;
  if(ctx.ufc){const slug=statsNames.get(k);if(slug&&!isSharedName(k))return "ufc--"+slug;}
  const PA=window.BEFNProfileA;
  if(PA?._data?.loaded&&(ctx.kind==="mma"||ctx.kind==="boxing")){const c=PA.idFor(name,ctx.kind);if(c&&PA.basicFor(c))return c;}
  return "";
 }
 const NAME_SELECTORS=[".result-contender-info > strong",".sb-name",".upcoming-hero-fighter-name",".befn-snapshot-head strong",
  ".befn-history-stats-head strong",".befn-history-fighter b",".befn-pa-fight-main strong",".befn-pa-next-opp",".rn-names",".befn-nm",".sr-name",".sr-l5c > header > b",".fp-past-n"].join(",");
 function nameContext(el){
  const dlg=el.closest("#fighterDialog");
  if(dlg){
   const f=dlg._paCtx?.f,boxing=/^boxing--/.test(String(f?.id||""))||f?.sport==="Boxing";
   return {kind:boxing?"boxing":"mma",ufc:!boxing};
  }
  const card=el.closest("[data-upcoming-card],[data-result-event]");
  const id=card?.dataset?.upcomingCard||card?.dataset?.resultEvent||"";
  const boxing=sportFor(el,null,null)==="Boxing";
  return {kind:boxing?"boxing":"mma",ufc:!boxing&&(!card||/^ufc-/i.test(id))};
 }
 // One name inside a text node: "Name", "vs Name", or a comma list ("A, B"). Returns true if anything was linked.
 function linkTextNode(node,ctx){
  const raw=node.nodeValue,lead=/^\s*(?:vs\.?\s+)?/i.exec(raw)[0],body=raw.slice(lead.length).replace(/\s+$/,"");
  if(!body||body.length>80)return false;
  const parts=body.split(/,\s+/),ids=parts.map(n=>fighterIdFor(n,ctx));
  if(!ids.some(Boolean))return false;
  const frag=document.createDocumentFragment();
  if(lead)frag.append(lead);
  parts.forEach((n,i)=>{
   if(i)frag.append(", ");
   if(!ids[i]){frag.append(n);return;}
   const a=document.createElement("a");a.className="befn-name-link";a.href="#fighter/"+encodeURIComponent(ids[i]);a.textContent=n;frag.append(a);
  });
  const tail=raw.slice(lead.length+body.length);if(tail)frag.append(tail);
  node.replaceWith(frag);
  return true;
 }
 // Speed (20 Dec 2026): linking names needs the basic-profile data (results, cut-out registers, countries, gyms,
 // action photos: about 200 KB over the wire, 3 MB to parse). It loads once the page has finished loading and the
 // phone is idle, so it no longer competes with the news and cards on screen. Opening a profile or a snapshot
 // still loads it straight away (PA.load() elsewhere), and names are linked as soon as it arrives.
 let profileLinksAsked=false;
 function loadProfileLinksLater(PA){
  if(profileLinksAsked)return;
  profileLinksAsked=true;
  const go=()=>{const run=()=>PA.load?.()?.then?.(scheduleLinkNames);
   typeof requestIdleCallback==="function"?requestIdleCallback(run,{timeout:3000}):setTimeout(run,1500);};
  document.readyState==="complete"?go():window.addEventListener("load",go,{once:true});
 }
 function linkNames(root){
  const scope=root&&root.querySelectorAll?root:document;
  const PA=window.BEFNProfileA;if(PA&&!PA._data?.loaded)loadProfileLinksLater(PA);
  for(const el of scope.querySelectorAll(NAME_SELECTORS)){
   if(el.closest("a,button,[data-fighter]")||el.querySelector(":scope > a.befn-name-link"))continue;
   let ctx=null;
   for(const n of [...el.childNodes]){
    if(n.nodeType!==3||!n.nodeValue.trim())continue;
    ctx=ctx||nameContext(el);
    if(linkTextNode(n,ctx))break;
   }
  }
 }
 let linkTimer=0;
 function scheduleLinkNames(){
  if(linkTimer||typeof requestAnimationFrame!=="function")return;
  linkTimer=requestAnimationFrame(()=>{linkTimer=0;try{linkNames(document)}catch(e){}try{fillOppRecords()}catch(e){}});
 }
 if(typeof MutationObserver==="function"&&document.body){
  new MutationObserver(scheduleLinkNames).observe(document.body,{childList:true,subtree:true});
  scheduleLinkNames();
 }
 window.BEFNFighterId=(name,hint)=>fighterIdFor(name,{kind:hint?.kind||"",ufc:!!hint?.ufc});
 function renderSnapshot(article){
  const names=[getName(article,0),getName(article,1)];
  if(names.some(x=>!x))return "";
  const f=names.map(profileFor),sport=sportFor(article,f[0],f[1]);
  if(window.BEFNSnapshotB&&sport==="MMA"){
   const pair=tilePair(article,names);
   if(pair&&tilesFor(article,names))return renderSnapshotB(article,names,f,pair);
   if(article.matches(".is-completed")&&article.closest("#results-content [data-result-event]"))return renderResultB(article,names,f);
  }
  if(window.BEFNSnapshotB?.boxingFigure&&sport==="Boxing"&&(article.closest("#upcoming-cards-root")||
   (article.matches(".is-completed")&&article.closest("#results-content [data-result-event]"))))return renderBoxingB(article,names,f);
  const metricHTML=metricRows(f,sport);
  const sides=f.map((p,i)=>
   '<div><h4>'+escapeHTML(names[i])+' · recent form</h4>'+formHTML(p)+
   (credentialsHTML(p)?'<h4 style="margin-top:12px!important">Credentials</h4>'+credentialsHTML(p):'')+
   '</div>'
  ).join("");
  const buttons=profileLinks(f,names,article);
  const key=matchupKey(article,names);
  const historyTab=historyHTML(f,names,key);
  const tiles=tilesFor(article,names),scores=scoresFor(article,names);
  return '<details class="befn-fight-snapshot" data-snapshot-key="'+escapeHTML(key)+'"'+(tiles?' data-tiles="1"':'')+(scores?' data-scores="1"':'')+' '+(openSnapshots.has(key)?'open':'')+'>'+
   '<summary>'+SNAP_SUMMARY+'</summary>'+
   '<div class="befn-snapshot-body">'+
   '<div class="befn-snapshot-head"><div><strong>'+escapeHTML(names[0])+'</strong>'+
   '</div><div><strong>'+escapeHTML(names[1])+'</strong></div></div>'+
   tiles+scores+
   '<div class="befn-snapshot-bars">'+metricHTML+'</div>'+
   '<div class="befn-snapshot-extra">'+sides+'</div>'+
   historyTab+talePanel(f,names)+
   buttons+
   '<p class="befn-snapshot-disclaimer">— indicates unavailable data.</p>'+
   '</div></details>';
 }
 // Recent fight history (last five fights / stats tabs), shared by the older snapshot and the result face-off.
 function historyHTML(f,names,key){
  const active=selectedTabs.get(key)==="stats"?"stats":"fights";
  const tabOptions=[["fights","Last 5 Fights"],["stats","Stats"]];
  return '<section class="befn-recent-history" aria-label="Recent fight history">'+
   '<h3 class="befn-comparison-heading">Recent fight history</h3>'+
   '<div class="befn-history-tabs" role="tablist" aria-label="Choose fight history view">'+
   tabOptions.map(([id,label])=>
    '<button type="button" role="tab" data-befn-history-tab="'+id+
    '" aria-selected="'+String(active===id)+'" class="'+(active===id?'is-active':'')+'">'+label+'</button>'
   ).join("")+'</div>'+
   '<div class="befn-history-panel">'+(active==="stats"?statsPanel(f,names):lastFivePanel(f,names))+'</div></section>';
 }
 let timer=null;
 // Speed (28 Nov 2026): a closed fight snapshot goes into the page as its summary line only. The Fights page held
 // about 17,500 elements inside closed snapshots; the body is now drawn, fresh, the first time a snapshot is opened.
 // An open snapshot (or one the reader had open) is drawn in full as before.
 function lazySnapshot(html){
  if(!html)return html;
  const key=(html.match(/data-snapshot-key="([^"]*)"/)||[])[1];
  if(key!==undefined&&openSnapshots.has(key.replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">")))return html;
  const end=html.indexOf("</summary>");
  if(!/^<details\b/.test(html)||end<0)return html;
  return html.slice(0,8)+' data-lazy="1"'+html.slice(8,end+10)+"</details>";
 }
 function fillSnapshot(el){
  loadProfileData();   // the panel redraws with the post-fight totals when they arrive (update())
  const article=el.closest("article.result-bout-compact");
  const html=article&&renderSnapshot(article);
  if(!html){el.removeAttribute("data-lazy");return;}
  const hadFocus=el.contains(document.activeElement);
  el.outerHTML=html;
  if(hadFocus)article.querySelector(':scope > .befn-fight-snapshot > summary')?.focus({preventScroll:true});
 }
 let profileDataAsked=false;
 const wantsProfileData=()=>String(window.location?.hash||"").startsWith("#fighter/")||
  !!document.querySelector?.("#fighterDialog[open],#fighterGrid,.befn-fight-snapshot[open],.befn-history");
 function hydrate(){
  if(!profileDataAsked&&wantsProfileData())loadProfileData();
  renderV3Boards();
  for(const article of document.querySelectorAll("article.result-bout-compact")){
   if(article.querySelector(":scope > .befn-fight-snapshot"))continue;
   const html=lazySnapshot(renderSnapshot(article));
   if(html)article.insertAdjacentHTML("beforeend",html);
  }
 }
 function schedule(){
  if(timer!==null)return;
  timer=requestAnimationFrame(()=>{timer=null;hydrate()});
 }
 // Sumo-style profile shell: lift the rating panel into the hero slot and
 // show only the section tabs whose sections exist for this fighter.
 // Profile hero, option P2 "dark band" (owner, 24 Nov 2026): a UFC fighter with a cutout stands in a dark band over a
 // faded half of their flag. The cutout is shown through the profile's own portrait frame (its image is swapped for the
 // cutout), so the frame's loaded / "Photo unavailable" fallback states keep working as before. Everyone else keeps the
 // photo hero. `force` redraws once the country list arrives.
 function heroCutout(force){
  // Design A draws its own hero picture (assets/fighter-profile-a.js).
  if(document.querySelector('#fighterDialog .befn-pa'))return;
  const hero=document.querySelector('#fighterDialog.befn-pro-dialog .befn-pro-hero');
  const name=hero?.querySelector('.befn-pro-id h2')?.textContent.trim()||"";
  const frame=hero?.querySelector('.befn-pro-photo [data-fighter-portrait]');
  if(!hero||!name||!frame)return;
  const slug=/^UFC\b/.test(hero.querySelector('.befn-pro-eyebrow')?.textContent||"")?slugOf(name):"";
  // Only the standard cut-out is published (the old assets/img/ufc-cutouts folder is a pipeline source, 1 Dec 2026).
  const src=slug&&cutoutRegister?.[slug]?.ok===true?window.BEFNCutoutStd?.url('ufc',slug,'l')||'':'';
  if(!src){hero.classList.remove('has-cut');hero.querySelector(':scope > .befn-hero-cut')?.remove();return;}
  if(hero.dataset.cut===slug&&!force)return;
  hero.dataset.cut=slug;
  const cc=fighterCountries?.[window.BEFNSnapshotTiles?.fold(name)||""];
  hero.querySelector(':scope > .befn-hero-cut')?.remove();
  hero.classList.add('has-cut');
  hero.insertAdjacentHTML('afterbegin','<div class="befn-hero-cut" aria-hidden="true">'+
   (/^[a-z]{2}(-[a-z]{3})?$/.test(cc||"")?'<img class="befn-hero-flag" src="assets/img/flags/'+cc+'.svg" alt="" onerror="this.remove()">':'')+'</div>');
  let img=frame.querySelector('img');
  if(!img){img=document.createElement('img');img.alt='Photograph of '+name;frame.appendChild(img);}
  if(img.getAttribute('src')!==src){frame.classList.remove('is-loaded');img.classList.remove('is-error');img.removeAttribute('referrerpolicy');img.src=src;}
 }
 // Profile design A "One profile" (owner, 2026-11-25): the hero, the Overview and the tabs are drawn by
 // assets/fighter-profile-a.js from this model. Every field is from data BEFN holds; a missing one is left out.
 const PRETTY_METHOD={ko_tko:"KO/TKO",submission:"Submission",decision_unanimous:"Decision (unanimous)",decision_split:"Decision (split)",
  decision_majority:"Decision (majority)",draw:"Draw",no_contest:"No contest",dq:"DQ"};
 // Leaderboard placings on the profile (owner, 5 Dec 2026: "incorporate some of the leaderboards info"): every
 // statistics board, UFC career window, active roster, where the fighter is top 10 in their division or the whole UFC,
 // ranked by boardRows exactly as the Analysis boards rank them. Best place first; a lower-is-better board (fewest
 // strikes absorbed) after an equal place on a board of what they do.
 const PLACE_LABEL={slpm:"Strikes landed per minute",diffPm:"Strike difference per minute",strAcc:"Strike accuracy",
  kd15:"Knockdowns per 15 minutes",td15:"Takedowns per 15 minutes",tdAcc:"Takedown accuracy",sub15:"Submission attempts per 15 minutes",
  ctrlShare:"Control time",sapm:"Fewest strikes absorbed",strDef:"Strike defence",tdDef:"Takedown defence",
  kdAbs15:"Fewest knockdowns absorbed",ctrlAgainstShare:"Least time controlled",finishRate:"Finish rate",
  roundWinRate:"Rounds won on the cards",paceRetention:"Output after round 1"};
 const placingCache=new Map();
 // All-time records (owner, 5 Dec 2026): top-3 places on the All-time career totals since UFC 28, from the small
 // data/ufc-stats/records.json the stats build writes, so a profile never downloads alltime.json.
 let recordsData=null,recordsAsked=false;
 function loadRecords(){
  if(recordsAsked||typeof fetch!=="function")return;
  recordsAsked=true;
  fetch("data/ufc-stats/records.json").then(r=>r.ok?r.json():null).then(d=>{
   if(d?.schema!==1||!d.fighters||!d.stats)return;
   recordsData=d;
   if(typeof window!=="undefined")window.dispatchEvent(new CustomEvent("befn:boards"));
  }).catch(()=>{});
 }
 function recordsFor(slug){
  if(!recordsData){loadRecords();return [];}
  return (recordsData.fighters[slug]||[]).filter(r=>Array.isArray(r)&&recordsData.stats[r[0]]&&Number.isInteger(r[1]))
   .sort((a,b)=>a[1]-b[1]).map(([id,rank,v])=>({id,rank,label:recordsData.stats[id].label,value:boardValue(v,recordsData.stats[id].unit),
    since:String(recordsData.from||"").slice(0,4)}));
 }
 function placingsFor(slug,divSlug){
  if(!boardData||!slug)return [];
  const key=slug+"|"+(divSlug||"");
  if(placingCache.has(key))return placingCache.get(key);
  const fi=boardData.fighters.findIndex(x=>x[0]===slug),out=[];
  if(fi>=0){
   forceActive=true;
   try{
    for(const st of boardData.stats){
     const at=division=>{
      const v=boardRows({...boardState,scope:"active",metric:st.id,window:"career",ratingWindow:"career",division});
      const r=v.rows.find(x=>x.f===fi);
      return r?{rank:r.rank,of:v.total,value:boardValue(r.v,v.unit)}:null;
     };
     const div=divSlug&&boardData.divisions[divSlug]?at(divSlug):null,all=at("all");
     if((div&&div.rank<=10)||(all&&all.rank<=10))out.push({id:st.id,label:PLACE_LABEL[st.id]||st.label,lower:!!st.lowerIsBetter,
      division:divSlug||"",divName:boardData.divisions[divSlug]||"",div,all});
    }
   }finally{forceActive=false;}
  }
  const best=p=>Math.min(p.div&&p.div.rank<=10?p.div.rank:99,p.all&&p.all.rank<=10?p.all.rank:99);
  out.sort((a,b)=>best(a)-best(b)||(a.lower-b.lower)||((a.all?.rank??999)-(b.all?.rank??999)));
  placingCache.set(key,out);
  return out;
 }
 function modelFor(f){
  if(!f)return null;
  if(!isUfcProfile(f)){
   const ratings=ratingsFor(f).filter(m=>Number.isInteger(m.score)&&m.score>=0&&m.score<=100).map(m=>({label:m.label,score:m.score}));
   return {ufc:false,ratings,credentials:credentialsHTML(f)};
  }
  const stats=statsFor(f),SP=window.BEFNStatsProfile;
  const v2=(stats?.ratings?.eligible||stats?.ratings?.provisional)?stats.ratings:null,e=formEntry(stats);
  const v3=v3For(f);
  let rows=freshRows(f);
  if(!rows)rows=v3?(v3.recent||[]).map(b=>({...b,method:PRETTY_METHOD[b.method]||String(b.method||"").replaceAll("_"," ")})):latestRows(f);
  const strength=new Map(v2?(v2.form?.opponents||[]).map(o=>[norm(o.opponent),o.strength]):[]);
  const eventOf=b=>{const x=stats?.fights?.find(y=>(b.boutId&&String(y.boutId)===String(b.boutId))||(y.date===b.date&&norm(y.opponent)===norm(b.opponent)));return x?.event?(globalThis.BEFNEventTitle||(t=>t))(x.event):"";};
  const letter=o=>{const r=String(o||"").toUpperCase();return r==="W"||r==="WIN"?"W":r==="L"||r==="LOSS"?"L":r==="NC"||r==="NO CONTEST"?"NC":"D";};
  const recent=rows.slice(0,5).map(b=>({outcome:letter(b.outcome||b.result),opponent:b.opponent,method:b.method||"",date:b.date||"",
   event:eventOf(b),band:opponentBand(strength.get(norm(b.opponent)))}));
  const c=stats?.windows?.career,l5=stats?.windows?.last5;
  const ROUNDS_WON_MIN=27;
  const keyNumbers=[];
  if(c?.fights)keyNumbers.push({value:recordText(c),label:stats?.departed?departedRecordLabel(stats):"UFC record"});
  if(c?.W&&Number.isFinite(c.finishRate))keyNumbers.push({value:Math.round(c.finishRate*100)+"%",label:"Finish rate"});
  const l5ko=["ko","tko","ko_tko"].map(k=>l5?.winsBy?.[k]).filter(Number.isInteger);
  if(l5?.fights>=3&&Number.isInteger(l5.winsBy?.ko))keyNumbers.push({value:String(l5ko.reduce((a,b)=>a+b,0)),label:"KO/TKO wins in last "+l5.fights});
  // Retired fighters (owner, 30 Nov 2026): the judges' scorecards cover only the archived fights, a few of a long career,
  // so their tiles show the strike difference instead of a share of rounds won that would misread as the career's.
  // Owner, 1 Dec 2026 (Gray Maynard showed "100%" from one judged fight): the share needs 27 scored judge-rounds,
  // three judged three-round fights (owner's pick), the same floor as the Rounds won board; below that the tile says so instead.
  if(c?.judging&&Number.isFinite(c.judging.roundWinRate)&&!stats?.departed)keyNumbers.push(c.judging.roundsScored>=ROUNDS_WON_MIN?
   {value:Math.round(c.judging.roundWinRate*100)+"%",label:"Rounds won on the cards"}:{value:"—",label:"Rounds won: not enough judged fights"});
  else if(Number.isFinite(c?.rates?.diffPm))keyNumbers.push({value:(c.rates.diffPm>0?"+":"")+c.rates.diffPm.toFixed(2),label:"Strike difference per min"});
  const skills=[];
  // A retired fighter's percentiles are the ones from their career peak (owner, 3 Dec 2026), the night the peak BEFN
  // score was reached (atPeak, from the stats build), not those after their last UFC fight.
  const atPeak=v2?.retired&&stats?.atPeak;
  if(atPeak){
   for(const [id,label] of [["results","Results"],["striking","Striking"],["wrestling","Wrestling"],["grappling","Grappling"]])
    if(Number.isFinite(atPeak[id]))skills.push({label,score:atPeak[id],percentile:false});
  }else if(v2){
   // Results first (owner, 28 Nov 2026: the Overview's Skills list shows every rating; the Stats tab no longer repeats the bars).
   const rf=v2.results?.score,rv=Number.isFinite(rf)?rf:v2.results?.percentile;
   if(Number.isFinite(rv))skills.push({label:"Results",score:rv,percentile:!Number.isFinite(rf)});
   for(const [id,label] of [["striking","Striking"],["wrestling","Wrestling"],["grappling","Grappling"]]){
    const fine=v2.skills?.[id]?.score,v=Number.isFinite(fine)?fine:v2.skills?.[id]?.roster;
    if(Number.isFinite(v))skills.push({label,score:v,percentile:!Number.isFinite(fine)});
   }
   // Form is a 2-decimal score (25 Nov 2026), so it prints as "94.74", never "94.74th pct".
   if(formShown(e))skills.push({label:"Form",score:e.form,percentile:false});
   // Owner, 7 Dec 2026 (Nunes, one UFC fight in 3 years): a certified record whose Form is limited says why instead of a gap.
   else if(e&&e.certified===true)skills.push({label:"Form",note:"Needs 3 UFC fights in 3 years"});
  }
  const pills=[];
  const champion=stats?.champion===true||(isReviewedUfc(f)&&f.category==="Champion");
  if(champion)pills.push({text:"Champion",gold:true});
  else if(Number.isInteger(stats?.officialRank)&&stats.officialRank>0&&stats.division)pills.push({text:"UFC #"+stats.officialRank+" "+stats.division,gold:true});
  // A fighter who has moved division (owner, 5 Dec 2026: Pereira) is unranked where he fights now; his official
  // ranking keeps its own division ("UFC #4 Light Heavyweight"), never the new one.
  else if(Number.isInteger(stats?.officialRanking?.rank)&&stats.officialRanking.rank>0&&stats.officialRanking.division)
   pills.push({text:"UFC #"+stats.officialRanking.rank+" "+stats.officialRanking.division,gold:true});
  // Panel, 28 Nov 2026: "Established" beside "Not rated yet" read as a contradiction, so a fighter below the rating
  // minimum gets no Established stage pill (other stages, such as Prospect, still show).
  const notRatedYet=!!stats?.ratings&&stats.ratings.eligible===false;
  // Owner, 5 Dec 2026: when that "Established" is hidden, a reviewed Contender or Prospect shows its own label instead
  // of no stage at all (Lucas Fernando, 2 UFC fights).
  const hiddenEstablished=notRatedYet&&e?.stage==="Established";
  if(e?.stage&&e.stage!=="Champion"&&!hiddenEstablished)pills.push({text:e.stage,stage:STAGE_CLASS[e.stage]||"established"});
  else if((!e||hiddenEstablished)&&isReviewedUfc(f)&&["Contender","Prospect"].includes(f.category)&&f.classification?.label===f.category)pills.push({text:f.category});
  if(Number.isInteger(e?.age)&&e.age>15&&e.age<60)pills.push({text:"Age "+e.age});
  // A fighter who has left the UFC (owner, 30 Nov 2026): the plain line under the record says so, and when.
  const dateLong=d=>{const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(String(d||""));
   return m?(+m[3])+" "+["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+m[2]-1]+" "+m[1]:"";};
  if(stats?.departed)pills.push({text:"Left the UFC"+(stats.lastFight?" · last fight "+dateLong(stats.lastFight):""),stage:"departed"});
  const about=[];
  if(stats?.departed&&v2)about.push("BEFN rating: the one after their last UFC fight ("+dateLong(v2.asOfFight||stats.lastFight)+"), worked out today’s way from every UFC fight since November 2000. Percentiles, ranks and career highs are against the UFC fighters active at the time.");
  if(stats?.departed)about.push("Record, fights and statistics: UFC fights since November 2000 (UFC 28) only.");
  if(stats)about.push("UFC fight statistics are from UFCStats round data, as of "+stats.asOf+".");
  if(pills.some(x=>/^UFC #\d/.test(x.text)))about.push("Rank: the official UFC rankings (ufc.com) as the stats build of "+stats.asOf+" holds them.");
  if(pills.some(x=>/^Age /.test(x.text)))about.push("Age: from the birth date UFCStats lists.");
  if(e?.stage)about.push("Stage (for example “Title contender”) and Form are BEFN’s own, from UFC results only; they are not predictions.");
  // UFC titles for the Honours list (owner, 1 Dec 2026: "former champion and the belt and weight class(es)"): the fighter's
  // undisputed reigns from data/ufc-former-champions.json and the fights that date them. Drawn by fighter-profile-a.js.
  loadExChamps();
  const titleEntry=stats?.slug&&exChamps?.get(stats.slug)||null;
  if(titleEntry)about.push("UFC titles: the list of UFC champions on English Wikipedia (facts only), as of "+(exChampsAsOf||"its last check")+"; events from the fights BEFN holds.");
  const bmf=stats?.slug?bmfFor(stats.slug):null;
  if(bmf)about.push("BMF title: every fight for it, from CBS Sports’ title history checked against the fights BEFN holds, as of "+(bmfAsOf||"its last check")+".");
  return {ufc:true,division:stats?.division||f.division||"",divisionSlug:stats?.divisionSlug||"",
   titles:titleEntry?{entry:titleEntry,fights:(stats.fights||[]).map(b=>({date:b.date,event:b.event||"",outcome:b.outcome}))}:null,
   bmf,
   rating:v2&&Number.isFinite(v2.overall)?{value:v2.overall,rank:Number.isInteger(v2.overallRank)?v2.overallRank:null,
    of:Number.isInteger(v2.rankOf)?v2.rankOf:null,pool:v2.pool||null,provisional:!!v2.provisional,
    // Scoring rule book: the build-up in points of win chance, the 12-month move, and the measured fights behind it.
    parts:v2.winParts||null,change:Number.isFinite(v2.change?.l12)?v2.change.l12:null,
    fights:Number.isInteger(v2.sample?.statFights)?v2.sample.statFights:null,
    // Place in their own division (owner, 29 Nov 2026): rank, size and chance to beat that division's average.
    divRank:Number.isInteger(v2.divisionRank)?v2.divisionRank:null,divOf:Number.isInteger(v2.divisionOf)?v2.divisionOf:null,
    divWin:Number.isFinite(v2.divisionWin)?v2.divisionWin:null,
    // A fighter who has left the UFC (owner, 30 Nov 2026): the rating as it stood after their last UFC fight.
    retired:!!v2.retired,asOfFight:v2.asOfFight||null}:null,
   ratingHistory:stats?.ratingHistory||null,
   form:recent.map(x=>x.outcome),formLabel:recent.length===1?"Last UFC fight":"Last "+recent.length+" UFC fights",
   keyNumbers,recent,skills,pills,about,credentials:credentialsHTML(f),
   // Fighters hub form badges and leaderboard placings (owner, 5 Dec 2026). A fighter who has left the UFC has neither.
   badges:stats?.departed?[]:(e?.badges||[]).filter(b=>typeof b==="string"&&b),
   placings:stats?.departed?[]:(boardData?placingsFor(stats?.slug,stats?.divisionSlug):(loadBoards(),[])),
   // All-time records stay with a fighter who has left the UFC: they are career totals.
   records:stats?.slug?recordsFor(stats.slug):[],
   careerHighs:stats?.careerHighs||null,atPeak:atPeak||null,
   statsReady:!!stats||!ratedByBuild(f)};
 }
 function layoutProDialog(){
  const dialog=document.querySelector('#fighterDialog.befn-pro-dialog');
  if(dialog?.querySelector('.befn-pa')&&window.BEFNProfileA){window.BEFNProfileA.layout(dialog);return true;}
  const slot=dialog?.querySelector('[data-befn-pro-rating]');
  if(!slot)return false;
  heroCutout();
  const panel=dialog.querySelector('.befn-pro-body .befn-pro-score, .befn-pro-body .befn-v3-hero');
  if(panel)slot.replaceChildren(panel);
  else if(!slot.children.length)slot.innerHTML=heroFallback(byId.get(dialog.querySelector('[data-befn-profile]')?.dataset.befnProfile));
  for(const btn of dialog.querySelectorAll('[data-pro-jump]'))
   btn.hidden=!dialog.querySelector('[data-pro-section="'+btn.dataset.proJump+'"]');
  return true;
 }
 function heroFallback(f){
  const rows=(f?.latest||[]).slice(0,5);
  const decided=rows.filter(x=>!['NC','NO CONTEST'].includes(String(x.outcome||x.result||'').toUpperCase()));
  const count=k=>decided.filter(x=>String(x.outcome||x.result||'').toUpperCase().startsWith(k)).length;
  const pills=rows.map(x=>{const [s,k]=resultSymbol(x.outcome||x.result);return '<span class="befn-power-result '+k+'">'+s+'</span>'}).join('');
  return '<aside class="befn-pro-score is-unrated" aria-label="Recent form"><span class="befn-pro-tag">Recent form</span>'+
   '<strong class="befn-v3-score">'+(decided.length?count('W')+'–'+count('L')+(count('D')?'–'+count('D'):''):'—')+'</strong>'+
   '<p>'+(rows.length?'Last '+rows.length+' recorded fights':'Recent results not yet available')+'</p>'+
   (pills?'<div class="befn-pro-form"><div>'+pills+'</div></div>':'')+'</aside>';
 }
 document.addEventListener('click',e=>{
  const btn=e.target.closest?.('[data-pro-jump]');
  if(!btn)return;
  const dialog=btn.closest('#fighterDialog');
  const target=dialog?.querySelector('[data-pro-section="'+btn.dataset.proJump+'"]');
  if(!target)return;
  e.preventDefault();
  target.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
 });
 function layoutV3Dialog(){
  if(layoutProDialog())return;
  const dialog=document.querySelector('#fighterDialog.befn-v3-dialog');
  const profile=dialog?.querySelector('.befn-profile-insights.befn-v3');
  const bio=dialog?.querySelector('.dialog-bio');
  const meta=bio?.querySelector('.befn-bio-meta');
  if(!profile||!bio||!meta)return;
  const hero=profile.querySelector(':scope > .befn-v3-hero');
  const technical=profile.querySelector(':scope > .befn-v3-technical');
  // Async profile refreshes rebuild the profile. Remove stale moved panels.
  if(hero){meta.querySelectorAll(':scope > .befn-v3-hero').forEach(el=>el.remove());meta.append(hero);}
  if(technical){bio.querySelectorAll(':scope > .befn-v3-technical').forEach(el=>el.remove());bio.append(technical);}
 }
 function update(){
  renderV3Boards();
  const top=document.querySelector("#fighterDialog [data-befn-top-credentials]");
  const current=document.querySelector("#fighterDialog .befn-profile-insights[data-befn-profile]");
  const fighter=current&&byId.get(current.dataset.befnProfile);
  if(top&&fighter)top.innerHTML=CR()?.topHTML(fighter)||"";
  for(const el of document.querySelectorAll(".befn-profile-insights[data-befn-profile]")){
   const f=byId.get(el.dataset.befnProfile);
   if(f){
    if(isUfcProfile(f))el.closest(".dialog-content")?.querySelector("[data-befn-legacy-results]")?.remove();
    el.outerHTML=renderProfile(f);
   }
  }
  for(const el of document.querySelectorAll(".befn-fight-snapshot")){
   if(el.open)openSnapshots.add(el.dataset.snapshotKey);
   const article=el.closest("article.result-bout-compact");
   if(article){const html=lazySnapshot(renderSnapshot(article));if(html)el.outerHTML=html}
  }
  layoutV3Dialog();
  schedule();
 }

 document.addEventListener("click",e=>{
  const btn=e.target.closest?.("[data-befn-history-tab]");
  if(!btn)return;
  const snap=btn.closest(".befn-fight-snapshot");
  if(!snap)return;
  const key=snap.dataset.snapshotKey;
  const id=btn.dataset.befnHistoryTab;
  if(!["fights","stats","scores"].includes(id))return;
  selectedTabs.set(key,id);
  for(const tab of snap.querySelectorAll("[data-befn-history-tab]")){
   const active=tab.dataset.befnHistoryTab===id;
   tab.classList.toggle("is-active",active);
   tab.setAttribute("aria-selected",String(active));
  }
  const article=snap.closest("article.result-bout-compact");
  if(!article)return;
  const names=[getName(article,0),getName(article,1)];
  const f=names.map(profileFor);
  const panel=snap.querySelector(".sb-panel,.befn-history-panel");
  if(panel)panel.innerHTML=snap.dataset.b?bPanel(id,article,names,f):id==="stats"?statsPanel(f,names):lastFivePanel(f,names);
 },true);
 document.addEventListener("toggle",event=>{
  const el=event.target;
  if(!el?.matches?.(".befn-fight-snapshot"))return;
  if(el.open)openSnapshots.add(el.dataset.snapshotKey);
  else openSnapshots.delete(el.dataset.snapshotKey);
  if(el.open&&el.dataset.lazy)fillSnapshot(el);
  // The ratings for the Scores tab load on the first open of a UFC card snapshot (see scoresFor).
  if(el.open&&el.dataset.b&&!boardData)loadBoards();
 },true);
 const mount=document.getElementById("main")||document.body;
 if(mount&&typeof MutationObserver!=="undefined")new MutationObserver(schedule).observe(mount,{subtree:true,childList:true});
 window.addEventListener("befn:round-previews-ready",event=>{
  const aggregate=engine.aggregateRoundPreviews?.(event.detail?.events);
  if(!(aggregate instanceof Map))return;
  let added=0;
  for(const [key,observation] of aggregate){
   roundObservations.set(key,observation);
   const fighter=byName.get(key)||sampleEvidence.get(key);
   if(!fighter||fighter.sport!=="MMA"||isReviewedUfc(fighter))continue;
   fighter.performanceEvidence=observation;
   added++;
  }
  if(added)update();
 });
 window.BEFNFighterInsights={renderProfile,statsProfile,modelFor,credentialsFor,ratingsFor,renderSnapshot,profileFor,hydrate,layoutV3Dialog,heroFallback,topCredentials:f=>CR()?.topHTML(f)||"",hasV3:isUfcProfile};
 // The router runs before this deferred file, so replay a shared profile link.
 if(String(window.location?.hash||"").startsWith("#fighter/ufc--"))window.dispatchEvent(new Event("hashchange"));
 schedule();

 fetch("data/fighter-comparison-sample.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(data=>{
  if(!data||data.schema!==1||!data.fighters)return;
  for(const fighter of Object.values(data.fighters)){
   if(!fighter?.name||!fighter.id)continue;
   const key=norm(fighter.name);
   const existing=byName.get(key);
   if(existing){
    if(isReviewedUfc(existing)){
     sampleEvidence.set(key,existing);
     continue;
    }
    // Preserve canonical editorial records, photos, and citations; add only
    // reference comparison dimensions and independently supplied timing data.
    // Do not overwrite the newer, source-checked card credentials with an
    // older comparison sample, regardless of which fetch resolves first.
    if(!existing.verifiedStats&&Array.isArray(fighter.credentials))
     existing.credentials=[...(existing.credentials||[]),...fighter.credentials.filter(x=>
      !(existing.credentials||[]).some(y=>y.kind===x.kind&&y.division===x.division))];
    if(fighter.tale)existing.tale=fighter.tale;
    existing.taleReference=fighter.taleReference;
    existing.statsReference=fighter.statsReference;
    existing.reference=fighter.reference;
    if(!existing.verifiedStats&&Array.isArray(fighter.credentials)){
     // Source-linked preview-only credentials, deduplicated by category.
     const current=Array.isArray(existing.credentials)?existing.credentials:[];
     for(const c of fighter.credentials){
      if(!current.some(x=>x.kind===c.kind&&x.division===c.division))current.push(c);
     }
     existing.credentials=current;
    }
    if(!existing.verifiedStats && Array.isArray(fighter.latest)&&Array.isArray(existing.latest)){
     // Do not overwrite curated, source-checked cage times with earlier
     // screenshot-derived comparison examples.
     for(const item of existing.latest){
      const same=fighter.latest.find(x=>norm(item.opponent)===norm(x.opponent)||norm(item.opponent).includes(norm(x.opponent)));
      if(same&&Number.isInteger(same.cageSec))item.cageSec=same.cageSec;
     }
    }
   }else{
    const p={...fighter,photo:"",report:"mma-contenders",sources:[{label:"Official UFC athlete biography",url:fighter.source}],analysis:[],verificationNote:"Biographical details from UFC; example fight-by-fight times from supplied comparison screenshot need independent verification."};
    profiles.push(p);byId.set(p.id,p);byName.set(key,p);
   }
   const target=byName.get(key);
   if(roundObservations.has(key)&&target?.sport==="MMA"&&!isReviewedUfc(target))
    target.performanceEvidence=roundObservations.get(key);
   sampleEvidence.set(key,target);
  }
  update();
 }).catch(()=>{});
 fetch("data/ufc334-fighter-evidence.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(data=>{
  if(!data||data.schema!==1||data.eventId!=="ufc-334-2026-11-14"||!data.fighters)return;
  for(const item of Object.values(data.fighters)){
   if(!item?.name||item.sport!=="MMA"||!validSource(item.source))continue;
   const key=norm(item.name);
   let fighter=byName.get(key);
   if(isReviewedUfc(fighter)){
    // Never overwrite authoritative UFC-only bouts with event preview results.
    sampleEvidence.set(key,fighter);
    continue;
   }
   if(!fighter){
    fighter={...item,latest:[],analysis:[],photo:"",report:"mma-contenders",
     category:item.category||"Featured card",
     meta:"Upcoming at UFC 334. Stats are descriptive, not an ability prediction.",
     sources:[{label:"Fighter statistics and verified results",url:item.source}],
     verificationNote:"Research snapshot checked "+data.reviewedOn+
       "; incomplete categories remain unrated."};
    profiles.push(fighter);
    byName.set(key,fighter);
    byId.set(fighter.id,fighter);
   }else{
    if(!Array.isArray(fighter.sources))fighter.sources=[];
    if(!fighter.sources.some(x=>x.url===item.source))
     fighter.sources.push({label:"UFC 334 research and statistical source",url:item.source});
   }
   if(!fighter.championReview&&item.verifiedStats&&validSource(item.verifiedStats.source)&&
      Number.isInteger(item.verifiedStats.sampleBouts))
    fighter.verifiedStats=item.verifiedStats;
   if(!fighter.championReview&&Array.isArray(item.credentials)){
    const original=Array.isArray(fighter.credentials)?fighter.credentials:[];
    for(const c of item.credentials){
     if(!c||!validSource(c.source))continue;
     const i=original.findIndex(x=>x.kind===c.kind&&x.division===c.division);
     // Replace older preview references with newly checked primary evidence.
     if(i>=0)original[i]=c;else original.push(c);
    }
    fighter.credentials=original;
   }
   // Curated verified result summaries replace screenshot-only timing examples
   // only for this card, never for unrelated fighter records.
   if(!fighter.championReview&&Array.isArray(item.latest)&&item.latest.length)
    fighter.latest=item.latest.map(x=>({...x}));
   const round=roundObservations.get(key);
   if(round&&!isReviewedUfc(fighter))fighter.performanceEvidence=round;
   sampleEvidence.set(key,fighter);
  }
  update();
 }).catch(()=>{});
 // UFC champions are the first fully researched athlete cohort.
 // This may resolve before or after the UFC 334 card sample: the reviewed
 // champion profile is authoritative for its UFC-only statistics and history.
 fetch("data/ufc-champion-profiles.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{
  if(!d||d.schema!==1||d.scope!=="ufc-champions"||
    !Array.isArray(d.divisions)||d.divisions.length!==11||!d.fighters)return;
  for(const source of Object.values(d.fighters)){
   if(!source?.name||source.organisation!=="UFC"||source.sport!=="MMA"||
      source.category!=="Champion"||!validSource(source.source)||!source.review?.credentialsChecked)continue;
   const key=norm(source.name);
   let target=byName.get(key);
   if(!target){
    target={...source,photo:"",report:"mma-champions",
     sources:[],analysis:[]};
    profiles.push(target);byName.set(key,target);
   }
   // The champion ID is canonical for links in the Champions and Fighters pages.
   if(target.id!==source.id){
    byId.delete(target.id);
    target.id=source.id;
   }
   byId.set(source.id,target);
   target.organisation="UFC";
   target.sport="MMA";target.category="Champion";
   target.division=source.division;target.record=source.record;
   target.meta=source.meta;target.review=source.review;
   target.verificationNote=source.verificationNote;
   target.latest=source.latest.map(x=>({...x}));
   // Review notes are editorial working text; keep them off public cards.
   // The card summary is the public part of the meta line ("Reigning UFC
   // Welterweight champion"), never the reviewer's verification note.
   target.reviewNotes=source.review?.notes||[];
   const headline=String(source.meta||"").split(" · ")[0].trim();
   target.analysis=[headline||("UFC "+source.division+" champion")];
   target.sources=[
    {label:"Official UFC athlete biography & fight history",url:source.source},
    {label:"UFC-only statistics and sample size",url:source.statSource},
    {label:"UFC titleholders",url:d.sources?.champions}
   ].filter(x=>validSource(x.url));
   for(const c of source.credentials||[]){
    if(validSource(c?.source)&&!target.sources.some(x=>x.url===c.source))
     target.sources.push({label:"Credential: "+c.kind,url:c.source});
   }
   target.credentials=(source.credentials||[]).filter(c=>validSource(c.source)).map(x=>({...x}));
   const covered=source.verifiedStats;
   if(covered&&covered.scope==="ufc-only"&&validSource(covered.source)&&
      Number.isInteger(covered.sampleBouts)&&covered.sampleBouts>=2)
    target.verifiedStats={...covered};
   target.championReview=true;
   target.classification=classifier?.classify(source,engine)||{label:"Champion",score:null,
    reason:"Dated verified UFC titleholder",eligible:true};
   applyV3(target);
   // Independently reviewed UFC stats must not inherit partial preview
   // observations, even when the preview fetched before this champion cohort.
   delete target.performanceEvidence;
   sampleEvidence.set(key,target);
  }
  update();
  window.dispatchEvent(new CustomEvent("befn:champion-profiles-ready",{detail:{count:11}}));
 }).catch(()=>{});
 // Progressive UFC-only scouting roll-out: cards are added ONLY from reviewed
 // cohorts. The five-minute GitHub queue is never published as fighter data.
 const reviewedFiles=["data/ufc-ranked-profiles.json",
   "data/ufc-contender-profiles.json","data/ufc-prospect-profiles.json",
   "data/ufc-roster-profiles.json"];
 Promise.all(reviewedFiles.map(url=>fetch(url,{cache:"no-store"})
   .then(r=>r.ok?r.json():null).catch(()=>null))).then(cohorts=>{
  let count=0;
  const duplicates=new Set();
  const champions=new Set((window.COMBAT_DATA?.champions?.mma||[]).map(x=>norm(x.name)));
  for(const d of cohorts){
   if(!d||d.schema!==1||d.scope!=="ufc-only"||!d.fighters)continue;
   for(const source of Object.values(d.fighters)){
    if(!source?.id||!source?.name||!source?.division||!source?.record||
       source.organisation!=="UFC"||source.sport!=="MMA"||
       !["Contender","Prospect","Roster"].includes(source.category)||
       !validSource(source.source)||!source.review?.credentialsChecked||
       !Array.isArray(source.review.notes)||!source.review.notes.length||
       !Array.isArray(source.latest)||!source.latest.length||
       !Array.isArray(source.credentials))continue;
    // Source-review is necessary but not sufficient: the BEFN algorithm
    // independently classifies every athlete, with no division quotas.
    const classified=classifier?.classify(source,engine);
    if(!classified||(!classified.eligible&&source.category!=="Roster")||
       (classified.eligible&&!["Contender","Prospect","Roster"].includes(classified.label)))continue;
    const key=norm(source.name);
    if(duplicates.has(key)||champions.has(key))continue;
    if(!source.latest.every(x=>x?.opponent&&x?.method&&
       /^\d{4}-\d{2}-\d{2}$/.test(String(x.date||""))&&
       ["W","L","D","NC"].includes(x.outcome)))continue;
    duplicates.add(key);
    let target=byName.get(key);
    if(target?.championReview===true)continue;
    if(!target){
     target={...source,photo:"",report:"mma-contenders",analysis:[]};
     profiles.push(target);
     byName.set(key,target);
    }else if(target.id!==source.id){
     byId.delete(target.id);
    }
    target.id=source.id;
    byId.set(source.id,target);
    target.organisation="UFC";target.sport="MMA";
    target.category=classified.eligible?classified.label:"Unassessed";
    target.classification=classified;
    target.division=source.division;
    target.record=source.record;
    target.reviewedUfcProfile=true;
    applyV3(target);
    target.review=source.review;
    target.meta=source.meta||("UFC · individually reviewed "+source.review.checkedAt);
    // Legacy scouting snapshots can contain past "upcoming" fights. A
    // completed result must never remain displayed as a future booking.
    // Only independently verified future fixtures from the reviewed profile
    // are permitted here; otherwise make the unknown status explicit.
    target.next=source.nextVerified===true&&typeof source.next==="string"?
      source.next:"Not currently verified";
    // Keep a public scouting blurb if one exists; review notes are internal.
    target.reviewNotes=[...source.review.notes];
    const publicBlurb=(target.analysis||[]).filter(x=>typeof x==="string"&&x.trim()&&
     !source.review.notes.includes(x));
    target.analysis=publicBlurb.length?publicBlurb:["UFC "+source.division];
    target.latest=source.latest.map(x=>({...x}));
    target.verificationNote=source.verificationNote||"Checked UFC evidence. Incomplete metrics remain unrated.";
    target.credentials=source.credentials.filter(c=>validSource(c?.source)).map(c=>({...c}));
    target.sources=[
     {label:"Official UFC fighter biography",url:source.source},
     {label:"UFC statistical sample",url:source.verifiedStats?.source}
    ].filter(x=>validSource(x.url));
    for(const c of target.credentials)if(!target.sources.some(x=>x.url===c.source))
     target.sources.push({label:"Credential: "+c.kind,url:c.source});
    const checked=source.verifiedStats;
    if(checked&&checked.scope==="ufc-only"&&validSource(checked.source)&&
       Number.isInteger(checked.sampleBouts)&&checked.sampleBouts>=2)
     target.verifiedStats={...checked};
    else delete target.verifiedStats;
    // Do not let partial UFC/PFL round snapshots override reviewed UFC-only rates.
    delete target.performanceEvidence;
    if(source.photoRightsVerified===true&&validSource(source.photo))
      target.photo=source.photo;
    sampleEvidence.set(key,target);
    count++;
   }
  }
  if(count){
   update();
   // The main page's router owns the profile grid, while this module owns
   // shared fighter data. Re-render only when viewing the fighter grid.
   if(document.querySelector("#fighterGrid"))
     window.dispatchEvent(new Event("hashchange"));
   window.dispatchEvent(new CustomEvent("befn:reviewed-ufc-profiles-ready",
     {detail:{count}}));
  }
 }).catch(()=>{});


 // Speed (28 Nov 2026): the post-fight totals (6.8 MB) and the V3 snapshot (1.7 MB) are only used by fighter profiles,
 // the old all-sports fighter grid and opened fight snapshots, so they load the first time one of those is on screen
 // instead of on every page, and are cached by the browser for up to an hour.
 function loadProfileData(){
 if(profileDataAsked)return;
 profileDataAsked=true;
 const hour=Math.floor(Date.now()/3600000);
 // Live-derived post-fight sample totals are independent of the career-wide
 // rating snapshot; they must not silently replace a longer audited sample.
 fetch("data/ufc-postfight-metrics.json?h="+hour)
  .then(r=>r.ok?r.json():null).then(d=>{
   if(!d||d.schema!==1||d.scope!=="ufc-only"||!d.fighters)return;
   let added=0;
   for(const value of Object.values(d.fighters)){
    if(!value?.name||!Array.isArray(value.recentBouts)||
       !Number.isInteger(value.trackedBouts)||value.trackedBouts<1)continue;
    if(!value.recentBouts.every(b=>b?.boutId&&b?.opponent&&
       /^\d{4}-\d\d-\d\d$/.test(String(b.date||""))))continue;
    trackedUfcStats.set(norm(value.name),value);added++;
   }
   if(added){
    update();
    window.dispatchEvent(new CustomEvent("befn:ufc-postfight-stats-ready",
      {detail:{count:added}}));
   }
  }).catch(()=>{});

 fetch("data/ufc-fighter-v3.json?h="+hour).then(r=>r.ok?r.json():null).then(data=>{
  if(![3,4].includes(data?.schema)||!Array.isArray(data.boards)||!data.fighters)return;
  ufcV3=data;
  v3Population=null;
  v3Opponents=null;
  for(const f of profiles)applyV3(f);
  if(document.querySelector('#fighterGrid'))window.dispatchEvent(new Event('hashchange'));
  update();
 }).catch(()=>{});
 }
 window.addEventListener("hashchange",()=>{if(!profileDataAsked&&wantsProfileData())loadProfileData();});
 document.addEventListener("click",e=>{if(!profileDataAsked&&e.target.closest?.("[data-fighter],a[href^='#fighter/']"))loadProfileData();},true);
 if(wantsProfileData())loadProfileData();
 fetch("data/fighter-intelligence.json",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(d=>{
  if(!d||!Array.isArray(d.fighters))return;
  for(const rec of d.fighters){if(rec?.organisation==="UFC"&&rec.name)stats.set(norm(rec.name),rec)}
  update();
 }).catch(()=>{});
})();