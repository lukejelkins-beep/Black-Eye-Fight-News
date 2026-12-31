/* BEFN fighter profile, design A "One profile" (owner, 2026-11-25).
 * One layout for UFC, boxing and other MMA (PFL, ONE, KSW, RIZIN, Cage Warriors):
 *   top bar (Back, sport and division, close) · hero (picture, name, record, rank pills, next fight) and, on the right,
 *   the BEFN rating or recent form with the last five · tabs Overview / Fights / Stats / News (only those
 *   with content) · a closed "About this profile" at the foot for provenance and verification notes (DIRECTION rule 6).
 * Fail closed: every field comes from data BEFN holds (the roster, the UFC stats build, data/results.json,
 * data/upcoming-cards.json, the title tracker); a missing field is left out, never shown as a placeholder.
 * The UFC depth (ratings, round by round, compare, amateur career) is still drawn by assets/fighter-insights.js; this
 * file moves those sections into the Fights and Stats tabs each time that file re-renders them.
 * Owner, 28 Nov 2026 ("cut the noise"): the Overview shows only the latest fight, Compare is merged into Stats.
 * Other-MMA and boxers without a roster profile open as #fighter/mma--<slug> and #fighter/boxing--<slug>: a basic
 * profile from results and upcoming cards only. */
(function(root){
 "use strict";
 const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
 const slugOf=n=>String(n||"").normalize("NFKD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"");
 const initials=n=>String(n||"").split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join("")||"•";
 const MONTHS=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
 // "2026-06-15" -> "15 Jun 2026"; anything else ("12 Sep 2026") is shown as written.
 const dateText=v=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v||""));return m?(+m[3])+" "+MONTHS[+m[2]-1]+" "+m[1]:String(v||"");};
 const dayKey=v=>{const m=/^(\d{4}-\d{2}-\d{2})/.exec(String(v||""));if(m)return m[1];const t=Date.parse(String(v||"")+" 12:00 UTC");return Number.isFinite(t)?new Date(t).toISOString().slice(0,10):"";};
 const host=u=>{try{return new URL(u).hostname.replace(/^www\./,"")}catch(_){return ""}};
 const cap=s=>{s=String(s||"").trim();return s?s[0].toUpperCase()+s.slice(1):""};
 // Legacy roster rows sometimes prefix an opponent with their initials ("MM Mark Magsayo").
 const dropInitials=n=>{const m=/^([A-Z]{2,3})\s+(.+)$/.exec(String(n||"").trim());return m&&initials(m[2])===m[1].slice(0,2)?m[2]:String(n||"").trim();};

 // ---------- promotions ----------
 function promoName(s){
  const t=String(s||"");
  if(/\bUFC\b|^ufc-/i.test(t))return "UFC";
  if(/^ONE\b|^one-/i.test(t))return "ONE";
  if(/\bPFL\b|^pfl-/i.test(t))return "PFL";
  if(/\bKSW\b|^ksw-/i.test(t))return "KSW";
  if(/RIZIN/i.test(t))return "RIZIN";
  if(/cage warriors|^CW\b|^cage-/i.test(t))return "Cage Warriors";
  return t.trim();
 }
 // The sport a profile id belongs to (for the page behind a deep link): "mma", "boxing" or "".
 function sportOfId(id){
  const k=String(id||"").split("--")[0];
  if(/^(ufc|mma|mma-[a-z-]+)$/.test(k))return "mma";
  if(/^(boxing|boxing-[a-z-]+)$/.test(k))return "boxing";
  return "";
 }

 // ---------- records and fights ----------
 function parseRecord(r){
  const m=/^\s*(\d+)\s*[–-]\s*(\d+)(?:\s*[–-]\s*(\d+))?/.exec(String(r||""));
  if(!m)return null;
  const kos=/\((\d+)\s*KOs?\)/i.exec(String(r||""));
  return {w:+m[1],l:+m[2],d:m[3]?+m[3]:0,text:m[1]+"–"+m[2]+(m[3]&&m[3]!=="0"?"–"+m[3]:""),kos:kos?+kos[1]:null};
 }
 function outcomeOf(r,i){
  const m=String(r.method||"").toLowerCase();
  if(/no contest/.test(m))return "NC";
  if(/\bdraw\b/.test(m))return "D";
  if(Number.isInteger(r.winner))return r.winner===i?"W":"L";
  return "";
 }
 function methodOf(r){
  const m=cap(r.method);
  if(!m)return "";
  if(/decision|points|draw/i.test(m)||!r.round)return m;
  return m+" · R"+r.round+(r.time?" "+r.time:"");
 }
 const letter=o=>{const r=String(o||"").toUpperCase();return r==="W"||r==="WIN"?"W":r==="L"||r==="LOSS"?"L":r==="NC"||r==="NO CONTEST"?"NC":r==="D"||r==="DRAW"?"D":"";};

 // Every result BEFN holds for this fighter, newest first. kind "mma" leaves UFC events out (UFC has its own profile).
 function fightsFor(slug,kind,results){
  const sport=kind==="boxing"?"Boxing":"MMA",out=[];
  for(const r of (results&&results.results)||[]){
   if(!r||r.sport!==sport||!Array.isArray(r.fighters)||r.fighters.length!==2)continue;
   const promotion=kind==="mma"?promoName(r.eventId||r.event):"";
   if(kind==="mma"&&promotion==="UFC")continue;
   const i=r.fighters.findIndex(x=>x&&slugOf(x.name)===slug);
   if(i<0)continue;
   const outcome=outcomeOf(r,i);
   if(!outcome)continue;
   const me=r.fighters[i],opp=r.fighters[1-i];
   out.push({date:r.date,opponent:opp&&opp.name||"",outcome,method:methodOf(r),event:(root.BEFNEventTitle||(x=>x))(r.event||""),
    promotion,division:r.division||"",name:me.name,record:me.record||"",recordSource:me.recordSource||"",
    rank:me.rank||"",rankSource:me.rankSource||""});
  }
  return out.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
 }
 // Whole days from one "YYYY-MM-DD" to another; null when either is not a plain date.
 function daysBetween(a,b){
  const t=v=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v||""));return m?Date.UTC(+m[1],m[2]-1,+m[3]):NaN;};
  const d=Math.round((t(b)-t(a))/864e5);return Number.isFinite(d)?d:null;
 }
 // "Sat 5 Dec 2026" for a plain date, else dateText.
 const WEEKDAYS=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
 function dayDateText(v){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v||""));
  return m?WEEKDAYS[new Date(Date.UTC(+m[1],m[2]-1,+m[3])).getUTCDay()]+" "+dateText(v):dateText(v);
 }
 // "Today", "Tomorrow", "In 6 days", "In 3 weeks", "In 2 months"; "" when unknown.
 function countdownText(days){
  if(days==null||days<0)return "";
  if(days===0)return "Today";if(days===1)return "Tomorrow";
  if(days<14)return "In "+days+" days";
  if(days<60)return "In "+Math.round(days/7)+" weeks";
  return "In "+Math.round(days/30.44)+" months";
 }
 // The next announced bout on or after today, from data/upcoming-cards.json.
 function nextFightFor(slug,kind,upcoming,today){
  let best=null;
  for(const e of (upcoming&&upcoming.events)||[]){
   if(!e||String(e.sport||"").toLowerCase()!==kind||!(String(e.date)>=today))continue;
   for(const b of e.bouts||[]){
    const i=(b.fighters||[]).findIndex(n=>slugOf(n)===slug);
    if(i<0)continue;
    if(!best||String(e.date)<best.date)best={date:String(e.date),days:daysBetween(today,String(e.date)),opponent:b.fighters[1-i]||"",event:e.title||"",
     promotion:promoName(e.promotion),division:b.division||"",reported:b.status==="reported",
     name:b.fighters[i],record:(b.records||[])[i]||"",recordSource:(b.recordSources||[])[i]||""};
   }
  }
  return best;
 }
 // Belts a boxer holds in the title tracker (COMBAT_DATA.champions.boxing). Interim and vacant entries are left out.
 function boxingBelts(slug,champions){
  const out=[];
  for(const d of champions||[])for(const [org,xs] of Object.entries((d&&d.belts)||{}))for(const x of xs||[]){
   if(!x||!x.name||/vacant/i.test(x.name)||/interim/i.test(x.status||"")||slugOf(x.name)!==slug)continue;
   out.push({org:org==="Ring"?"The Ring":org,division:d.division,regular:/regular/i.test(x.status||""),name:x.name});
  }
  return out;
 }
 // ---------- boxing careers (owner, 10 Dec 2026: "boxer profiles just like the mma ones") ----------
 // data/boxing/careers/<slug>.json (scripts/build-boxing-careers.py): every pro bout from the boxer's Wikipedia record
 // table, each with its certification status (Wikipedia + an official commission or sanctioning-body result).
 const BOX_METHOD={UD:"Unanimous decision",SD:"Split decision",MD:"Majority decision",PTS:"Points",TD:"Technical decision",RTD:"Corner retirement",DQ:"Disqualification"};
 function careerMethod(b){
  if(["UD","SD","MD","PTS"].includes(b.method))return b.method+(b.scheduledRounds?" "+b.scheduledRounds:"");
  return b.method+" · R"+b.round+(b.time?" "+b.time:"");
 }
 // World titles in a bout: the notes BEFN's build read ("Won WBC and WBO super bantamweight titles").
 const titleText=b=>(b.notes||[]).filter(n=>/\btitles?\b/.test(n)&&/^(Won|Retained|Lost|For)\b/.test(n)).join(" · ");
 function careerFights(c){
  return (c&&c.bouts||[]).slice().reverse().map(b=>({date:b.date,opponent:b.opponent,outcome:b.result,method:careerMethod(b),
   event:b.venue||"",record:b.recordAfter.replace(/-/g,"–"),titles:titleText(b),world:(b.titles||[]).length>0,cert:b.sources&&b.sources.status||"single-source",
   official:b.sources&&b.sources.official||[]}));
 }
 // Age in whole years on a "YYYY-MM-DD" day.
 function ageOn(birth,today){
  const a=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(birth||"")),t=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(today||""));
  if(!a||!t)return null;
  return (+t[1])-(+a[1])-((+t[2]<+a[2]||(+t[2]===+a[2]&&+t[3]<+a[3]))?1:0);
 }
 // "5 ft 7+1/2 in" -> "171 cm"; "78 in" -> "198 cm". Anything else: null (never guessed).
 function cmOf(v){
  const m=/^(?:(\d+) ft\s*)?(\d+)(?:\+1\/2)? in$/.exec(String(v||"").trim());
  if(!m)return null;
  const inches=(+(m[1]||0))*12+(+m[2])+(/\+1\/2/.test(v)?0.5:0);
  return Math.round(inches*2.54)+" cm";
 }
 // Divisions in which the boxer won a world title (WBA, WBC, IBF, WBO or The Ring; regular and interim belts excluded).
 function worldTitleDivisions(c){
  const out=[];
  for(const b of c&&c.bouts||[])for(const t of b.titles||[])if(t.kind==="won"&&t.division){
   let d=out.find(x=>x.division===t.division);
   if(!d){d={division:t.division,orgs:[],won:b.date};out.push(d);}
   for(const o of t.orgs)if(!d.orgs.includes(o))d.orgs.push(o);
  }
  return out;
 }
 function careerNumbers(c){
  const bs=c&&c.bouts||[],r=c&&c.record||{};
  const world=bs.filter(b=>(b.titles||[]).length);
  const wl=xs=>xs.filter(b=>b.result==="W").length+"–"+xs.filter(b=>b.result==="L").length+(xs.some(b=>b.result==="D")?"–"+xs.filter(b=>b.result==="D").length:"");
  // Rounds boxed: a full round for every round of a decision, the stopping round for a stoppage.
  const rounds=bs.reduce((n,b)=>n+(+b.round||0),0);
  const dec=bs.filter(b=>b.result==="W"&&["UD","SD","MD","PTS","TD"].includes(b.method)).length;
  const kos=bs.filter(b=>b.result==="W"&&["KO","TKO","RTD"].includes(b.method));
  const early=kos.filter(b=>b.round<=3).length;
  const lossKo=bs.filter(b=>b.result==="L"&&["KO","TKO","RTD"].includes(b.method)).length;
  return {bouts:bs.length,w:r.w||0,l:r.l||0,d:r.d||0,ko:r.ko||0,dec,early,lossKo,rounds,world:world.length,worldWL:wl(world),
   debut:bs.length?bs[0].date:"",koRate:r.w?Math.round((r.ko||0)/r.w*100):null,avgKoRound:kos.length?(kos.reduce((n,b)=>n+b.round,0)/kos.length):null};
 }
 // Basic profile for #fighter/mma--<slug> or #fighter/boxing--<slug>. null when BEFN holds nothing on the name.
 function basicProfile(id,d,today){
  const m=/^(mma|boxing)--([a-z0-9-]+)$/.exec(String(id||""));
  if(!m||!d)return null;
  const kind=m[1],slug=m[2];
  const fights=fightsFor(slug,kind,d.results);
  const next=nextFightFor(slug,kind,d.upcoming,today);
  const belts=kind==="boxing"?boxingBelts(slug,d.champions):[];
  // Owner, 11 Dec 2026 ("use all of this data"): a boxer with CompuBox counts but no career file still gets a profile.
  const careerName=kind==="boxing"&&d.careerIndex&&d.careerIndex[slug]?d.careerIndex[slug].name:
   kind==="boxing"&&d.punchIndex&&d.punchIndex[slug]?d.punchIndex[slug].name:"";
  if(!fights.length&&!next&&!belts.length&&!careerName)return null;
  const name=careerName||(fights[0]&&fights[0].name)||(next&&next.name)||(belts[0]&&belts[0].name);
  // Record: only a sourced one that is current, i.e. after the newest result BEFN holds, else going into the next fight.
  // An older result's record is stale once a later fight is held without one, so it is not used.
  const https=u=>/^https:\/\//.test(u||"");
  let rec=null;
  if(fights[0]&&fights[0].record&&https(fights[0].recordSource))rec={text:fights[0].record,source:fights[0].recordSource,note:"after the "+dateText(fights[0].date)+" fight"};
  else if(next&&next.record&&https(next.recordSource))rec={text:next.record,source:next.recordSource,note:"going into "+next.event};
  const parsed=rec&&parseRecord(rec.text);
  const promotion=kind==="mma"?((fights[0]&&fights[0].promotion)||(next&&next.promotion)||""):"";
  const division=String((fights[0]&&fights[0].division)||(next&&next.division)||(belts[0]&&belts[0].division)||"").replace(/\s+MMA$/i,"");
  const ranked=fights.find(x=>x.rank&&/^https:\/\//.test(x.rankSource));
  return {id,basic:true,kind,slug,name,sport:kind==="boxing"?"Boxing":"MMA",promotion,division,
   record:parsed?rec.text:"",recordSource:parsed?rec.source:"",recordNote:parsed?rec.note:"",
   fights,next,belts,rank:ranked?{text:String(ranked.rank),source:ranked.rankSource,date:ranked.date}:null,
   latest:fights.slice(0,5).map(x=>({date:x.date,opponent:x.opponent,outcome:x.outcome,method:x.method}))};
 }
 // The profile id a card name opens. A roster or UFC profile wins; otherwise a basic one when BEFN holds the name.
 function idFor(name,kind){const s=slugOf(name);return s&&(kind==="mma"||kind==="boxing")?kind+"--"+s:"";}

 // ---------- UFC titles ----------
 // Undisputed UFC reigns (data/ufc-former-champions.json, via fighter-insights.js) as Honours lines (owner, 1 Dec 2026:
 // "former champion and the belt and weight class(es)"). One line per division, oldest first, each win with its month and
 // the event of the fight that won it, taken from the fighter's own UFC fights (a win within two days of the reign's
 // start, since sources date some cards a day apart); failing that, a numbered UFC event the list names; else no event.
 // The division the fighter holds now (currentDiv) is split off as "current". Interim reigns are never shown.
 const ISO=/^\d{4}-\d{2}-\d{2}$/;
 function titleEvent(won,listed,fights){
  const t=Date.parse(won+"T12:00:00Z");
  const f=(fights||[]).find(x=>x&&x.outcome==="W"&&x.event&&ISO.test(String(x.date))&&Math.abs(Date.parse(x.date+"T12:00:00Z")-t)<=2*864e5);
  const num=s=>(/\bUFC (\d+)\b/.exec(String(s||""))||[])[0]||"";
  if(f)return num(f.event)||(root.BEFNEventTitle||(x=>x))(f.event);
  return num(listed);
 }
 function titleLines(entry,fights,currentDiv){
  const by=new Map();
  const reigns=(entry&&Array.isArray(entry.undisputed)?entry.undisputed:[]).filter(r=>r&&ISO.test(String(r.won||""))&&r.division&&r.label);
  for(const r of reigns.sort((a,b)=>String(a.won).localeCompare(String(b.won)))){
   if(!by.has(r.division))by.set(r.division,{division:r.division,label:String(r.label),wins:[]});
   by.get(r.division).wins.push({won:r.won,event:titleEvent(r.won,r.event,fights),
    days:Number.isInteger(r.days)?r.days:null,defences:Number.isInteger(r.defences)?r.defences:null,incumbent:r.incumbent===true});
  }
  const current=currentDiv&&by.get(currentDiv)||null;
  if(current)by.delete(currentDiv);
  return {current,former:[...by.values()]};
 }
 // "won Feb 2024 · UFC 298"; "won again Dec 2018 · UFC 232"; "from Sep 2026" when no fight or event dates it.
 const monthOf=d=>MONTHS[+String(d).slice(5,7)-1]+" "+String(d).slice(0,4);
 // The UFC's current ("Legacy") belt was first awarded on 19 Jan 2019 (UFC Fight Night: Cejudo vs Dillashaw). A title won
 // before then shows the classic belt it was won with (owner, 3 Dec 2026: "fighters who won belts prior to the new design").
 const LEGACY_BELT_FROM="2019-01-19";
 const isClassic=won=>String(won||"")<LEGACY_BELT_FROM;
 // Days held and defences (owner, 4 Dec 2026: "include title reign in days held on the fighter profiles"), from the list
// of UFC champions: "won Oct 2010 · UFC 121 · 385 days", "… · 896 days · 2 defences". A reign held now counts its days to
// today; a reign whose length the list does not give shows none.
const reignDaysNow=w=>w.incumbent&&ISO.test(String(w.won||""))?Math.max(0,Math.floor((Date.now()-Date.parse(w.won+"T00:00:00Z"))/864e5)):w.days;
const reignText=w=>{
 const d=reignDaysNow(w),n=w.defences;
 return (Number.isInteger(d)?" · "+d.toLocaleString("en-AU")+(d===1?" day":" days"):"")+(Number.isInteger(n)&&n>0?" · "+n+(n===1?" defence":" defences"):"");
};
const winText=(w,again)=>(w.event?(again?"won again ":"won ")+monthOf(w.won)+" · "+w.event:"from "+monthOf(w.won))+reignText(w);

 // ---------- the model ----------
 function winLoss(list){
  const w=list.filter(x=>x==="W").length,l=list.filter(x=>x==="L").length,d=list.filter(x=>x==="D").length;
  return w+"–"+l+(d?"–"+d:"");
 }
 // f: the profile object; ins: BEFNFighterInsights.modelFor(f) (UFC depth, boxing ratings); x: extra data.
 function model(f,ins,x){
  x=x||{};
  const today=x.today||new Date().toISOString().slice(0,10);
  const ufc=!!(ins&&ins.ufc);
  const kind=f.basic?f.kind:f.sport==="Boxing"?"boxing":"mma";
  const slug=f.slug||slugOf(f.name);
  const promotion=ufc?"UFC":f.basic?f.promotion:"";
  const division=(ufc&&ins.division)||f.division||"";
  // Fights: UFC from the stats build or reviewed rows; boxing roster rows plus any newer result BEFN holds; basic from results.
  let fights,newer=null;
  const career=kind==="boxing"&&x.career&&x.career.slug===slug?x.career:null;
  if(career)fights=careerFights(career);
  else if(ufc)fights=ins.recent.map(r=>({...r}));
  else if(f.basic)fights=f.fights.map(r=>({...r}));
  else{
   const roster=(f.latest||[]).filter(r=>r&&r.opponent&&letter(r.outcome||r.result)).map(r=>({date:r.date,opponent:dropInitials(r.opponent),
    outcome:letter(r.outcome||r.result),method:r.method||"",event:""}));
   const newest=roster.length?dayKey(roster[0].date):"";
   const later=x.results?fightsFor(slug,kind,x.results).filter(r=>!newest||r.date>newest):[];
   fights=later.concat(roster);
   newer=later[0]||null;
  }
  const recent=fights.slice(0,5);
  // Record: a newer sourced result moves a roster boxer to the record that result carries (as on the Boxing hub).
  // A departed fighter's "UFC record 2007–2021" or "UFC record since 2000" (owner 30 Nov, 9 Dec 2026) keeps its own wording.
  let record=f.record||"",recordLabel=f.basic?"pro record":/^UFC record/i.test(f.recordLabel||"")?f.recordLabel:"pro record";
  let recordSource=f.recordSource||"",recordNote=f.recordNote||"";
  if(career){
   // The full career wins over the roster and the results (owner, 10 Dec 2026): every pro bout, newest first.
   const r=career.record;
   record=r.w+"–"+r.l+(r.d?"–"+r.d:"")+(r.nc?" ("+r.nc+" NC)":"")+" ("+r.ko+" KOs)";recordLabel="pro record";
   recordSource=career.source&&career.source.url||"";recordNote="";
  }
  else if(!ufc&&!f.basic&&newer&&newer.record&&/^https:\/\//.test(newer.recordSource)){
   record=newer.record;recordSource=newer.recordSource;recordNote="after the "+dateText(newer.date)+" fight";
  }
  const rec=parseRecord(record);
  // Pills: ranks and titles first (gold), then Unbeaten, then the rest. Never a label the data does not hold.
  const gold=[],plain=[];
  const belts=kind==="boxing"?boxingBelts(slug,x.champions):[];
  if(ufc)for(const p of ins.pills)(p.gold?gold:plain).push(p);
  for(const b of belts)gold.push({text:b.org+(b.regular?" (regular)":"")+" champion",gold:true});
  if(f.basic&&f.rank)plain.push({text:"Ranked "+f.rank.text});
  if(!ufc&&!f.basic&&kind==="boxing"&&["Contender","Prospect"].includes(f.category))plain.push({text:f.category});
  // A boxer with a full career gets the UFC hero (owner, 10 Dec 2026, "just like the mma ones"): titles in Honours, one
  // plain line (age, stance, height, reach) under the record, no pills.
  const unbeaten=rec&&rec.l===0&&rec.w>0&&!(rec.d>0)?[{text:"Unbeaten",gold:!gold.length}]:[];
  let pills=gold.concat(unbeaten,plain);
  // UFC (owner, 30 Nov 2026, "Honours board"): the title or official rank is the first Honours row, with the belt
  // picture for a champion; stage, Unbeaten and age move to one plain line under the record. No pills.
  let status=null;const meta=[];
  if(ufc){
   const stage=ins.pills.find(p=>p.stage||["Contender","Prospect"].includes(p.text));
   // The rank's own division ("UFC #4 Light Heavyweight"): a fighter who has moved up keeps his old ranking under it.
   const ranked=ins.pills.map(p=>/^UFC #(\d+)\s(.*)$/.exec(p.text)).find(Boolean);
   const champ=ins.pills.some(p=>p.text==="Champion");
   if(champ)status={type:"champion",division};
   else if(ranked)status={type:"rank",rank:+ranked[1],division:ranked[2]||division,contender:!!stage&&stage.text==="Title contender"};
   // Former UFC titles (owner, 1 Dec 2026): first in Honours, under a current title and above a ranking.
   const t=ins.titles?titleLines(ins.titles.entry,ins.titles.fights,champ?ins.divisionSlug:""):null;
   if(t&&(t.current||t.former.length))status={...(status||{type:"none"}),titles:t};
   // BMF title (owner, 3 Dec 2026): its own row with the BMF belt, after the UFC titles.
   if(ins.bmf&&Array.isArray(ins.bmf.reigns)&&ins.bmf.reigns.length)status={...(status||{type:"none"}),bmf:ins.bmf};
   // Owner, 5 Dec 2026 ("avoid duplication"): "Contender" says nothing a title or official rank row in Honours does not.
   const placed=status&&(status.type==="rank"||status.type==="champion"||status.titles);
   if(stage&&!(status&&status.contender)&&!(placed&&stage.text==="Contender"))meta.push(stage.text);
   // The Fighters hub's form badges ("On fire", "Cooling"), so the profile says what the leaderboards say.
   for(const b of ins.badges||[])meta.push(b);
   if(unbeaten.length)meta.push("Unbeaten");
   for(const p of ins.pills)if(/^Age \d+$/.test(p.text))meta.push(p.text);
   pills=[];
  }
  if(career){
   const fx=career.facts||{},age=ageOn(fx.birth_date,today);
   const cur=belts.filter(b=>!b.regular);
   const won=worldTitleDivisions(career);
   const curDiv=cur.length?String(cur[0].division||"").toLowerCase():"";
   status={type:cur.length?"box-champion":"none",boxing:{current:cur,former:won.filter(d=>d.division!==curDiv),undisputed:["WBA","WBC","IBF","WBO"].every(o=>cur.some(b=>b.org===o)),
    divisions:won.length}};
   if(unbeaten.length)meta.push("Unbeaten");
   if(age!==null)meta.push("Age "+age);
   if(fx.stance)meta.push(fx.stance);
   const ht=cmOf(fx.height),rc=cmOf(fx.reach);
   if(ht)meta.push(ht+" tall");if(rc)meta.push(rc+" reach");
   pills=[];
  }
  // Owner, 5 Dec 2026: the UFC record sits beside the pro record in the hero ("21–6 pro record · 14–4 UFC") instead of
  // repeating the record in a tile.
  const ufcRec=ufc?ins.keyNumbers.find(k=>/^UFC record/.test(k.label)):null;
  const ufcRecText=ufcRec&&rec&&ufcRec.value!==rec.text?ufcRec.value+" UFC"+(/since 2000/.test(ufcRec.label)?" since 2000":""):"";
  const next=nextFightFor(slug,kind,x.upcoming,today);
  const formRows=recent.filter(r=>r.outcome);
  const form=formRows.map(r=>r.outcome),formMethods=formRows.map(r=>r.method||"");
  // Key numbers: four at most, each only when the data holds it. The record is in the hero, so never a tile.
  // UFC: leaderboard placings first (keysHTML), and a key number a placing already shows is left out.
  let keys=[];
  // All-time records first (owner, 5 Dec 2026), then the current boards; four tiles at most.
  const records=ufc&&Array.isArray(ins.records)?ins.records.map(r=>({...r,record:true})):[];
  const placings=records.concat(ufc&&Array.isArray(ins.placings)?ins.placings:[]).slice(0,4);
  if(ufc){
   const placed=new Set(placings.map(p=>p.id));
   const KEY_ID={"Finish rate":"finishRate","Rounds won on the cards":"roundWinRate"};
   keys=ins.keyNumbers.filter(k=>!/^UFC record/.test(k.label)&&!placed.has(KEY_ID[k.label])).slice(0,Math.max(0,4-placings.length));
  }
  else if(career){
   const n=careerNumbers(career);
   if(n.koRate!==null)keys.push({value:n.koRate+"%",label:"Wins by KO"});
   if(n.world)keys.push({value:n.worldWL,label:"World title fights"});
   const won=worldTitleDivisions(career).length;
   if(won)keys.push({value:String(won),label:won===1?"Division with a world title":"Divisions with a world title"});
   keys.push({value:String(n.rounds),label:"Rounds boxed"});
  }
  else{
   if(rec&&rec.kos!==null&&rec.w>0)keys.push({value:Math.round(rec.kos/rec.w*100)+"%",label:"KO rate"});
   // No "Last N fights" tile: the hero's Recent form already shows it (owner, 5 Dec 2026).
   const finishes=recent.filter(r=>r.outcome==="W"&&/\b(?:t?ko|knockout|submission|stoppage|rtd)\b/i.test(r.method)).length;
   if(form.length>1&&f.basic)keys.push({value:String(finishes),label:"Wins inside the distance, last "+form.length});
   if(belts.length)keys.push({value:String(belts.length),label:belts.length===1?"Title held":"Titles held"});
  }
  const about=[];
  if(ufc)about.push(...ins.about);
  if(career){
   const cc=career.certification||{};
   about.push("Fights: every professional bout from the "+career.name+" Wikipedia record table (CC BY-SA), read "+dateText(career.retrieved)+"; the record column was checked against the results bout by bout.");
   about.push("Certified bouts: "+(cc.certified||0)+" of "+(cc.bouts||0)+" (BoxRec, used with permission, or a commission or sanctioning-body result, in agreement)."+
    (cc.conflicts?" Sources disagree on "+cc.conflicts+" "+(cc.conflicts===1?"bout":"bouts")+".":"")+
    (cc.officialUnchecked?" Official result pages found for "+cc.officialUnchecked+" more, not yet read.":""));
   about.push("World titles: WBA, WBC, IBF, WBO and The Ring; regular and interim belts are not counted.");
   if(career.facts&&career.facts.height)about.push("Age, stance, height and reach: Wikipedia.");
   if(x.punch&&Array.isArray(x.punch.bouts)&&x.punch.bouts.length)about.push("Punch stats: CompuBox round-by-round counts for "+x.punch.bouts.length+(x.punch.bouts.length===1?" fight":" fights")+", used with permission.");
  }
  if(recordSource&&rec&&!career)about.push("Record "+(recordNote?recordNote+", ":"")+"from "+host(recordSource)+".");
  if(f.basic&&!career){
 if(f.fights.length)about.push("Fights: the results BEFN holds for "+(f.promotion||(kind==="boxing"?"boxing":"MMA"))+" events, from official results pages.");
   if(f.rank)about.push("Rank: from "+host(f.rank.source)+", as of "+dateText(f.rank.date)+".");
  }
  if(!ufc&&!f.basic&&!career){
   about.push("Fights and record from BEFN’s "+(kind==="boxing"?"boxing":"MMA")+" roster, reviewed 7 Nov 2026"+(newer?", with later results from official results pages":"")+".");
   const srcs=(f.sources||[]).map(s=>host(s&&s.url)).filter(h=>h&&!/google\./.test(h));
   if(srcs.length)about.push("Sources checked: "+[...new Set(srcs)].join(", ")+".");
  }
  if(belts.length)about.push("Titles: BEFN’s title tracker (WBA, WBC, IBF, WBO and The Ring).");
  if(next)about.push("Next fight: from the "+(next.promotion||"promoter")+" card BEFN lists"+(next.reported?" (reported, not yet confirmed by the promoter)":"")+".");
  return {kind,ufc,basic:!!f.basic,name:f.name,slug,promotion,division,
   crumb:[kind==="boxing"?"Boxing":"MMA",kind==="boxing"?"":promotion,division].filter(Boolean).join(" · "),
   eyebrow:[kind==="boxing"?"Boxing":promotion||"MMA",division].filter(Boolean).join(" · "),
   record:rec?rec.text:"",recordSmall:rec&&rec.kos!==null?rec.kos+" KOs":rec?recordLabel+(ufcRecText?" · "+ufcRecText:""):"",placings,
   pills,status,meta,next,rating:ufc?ins.rating:null,ratingHistory:ufc?ins.ratingHistory:null,careerHighs:ufc?ins.careerHighs||null:null,atPeak:ufc?ins.atPeak||null:null,form,formMethods,formLabel:ufc?ins.formLabel:career?"Last "+form.length+" fights":form.length===1?"Last recorded fight":"Last "+form.length+" recorded fights",
   keyNumbers:keys,recent,fights,skills:ufc?ins.skills:(ins&&ins.ratings||[]).map(r=>({label:r.label,score:r.score})),
   credentials:ins&&ins.credentials||"",about,career,punch:x.punch&&Array.isArray(x.punch.bouts)?x.punch:null};
 }

 // ---------- HTML ----------
 const chip=o=>'<b class="befn-pa-chip is-'+(o==="W"?"w":o==="L"?"l":o==="NC"?"nc":"d")+'">'+esc(o)+'</b>';
 // Result tile for the last-five strip (owner, 29 Nov 2026): green win, red loss, grey draw, outlined no contest, with
 // the method under W and L. A UFC stoppage the stats build has classified arrives as "KO" or "TKO" (alone or before " · R2 4:58") and keeps
 // that word (owner, 29 Nov 2026); any other stoppage wording, including UFCStats' own, still reads KO/TKO.
 // Boxing codes (career fights, owner 10 Dec 2026): UD, SD, MD, PTS and TD are decisions; RTD counts as TKO (result-chip rule).
 const methodShort=t=>{t=String(t||"").trim();if(/^(UD|SD|MD|PTS|TD)\b/.test(t))return "DEC";if(/^RTD\b/.test(t))return "TKO";const split=/^(KO|TKO)(?=$| ·)/.exec(t);return split?split[1]:/\bdq\b|disqualif/i.test(t)?"DQ":/sub/i.test(t)?"SUB":/ko|tko|stoppage|doctor/i.test(t)?"KO/TKO":/dec/i.test(t)?"DEC":"";};
 const tile=(o,method)=>{const k=o==="W"?"w":o==="L"?"l":o==="NC"?"nc":"d",how=(o==="W"||o==="L")?methodShort(method):"";
  // Colour says win or loss (owner, 29 Nov 2026), so the tile shows only how: DEC, KO/TKO, SUB; DRAW and NC say themselves.
  // "KO/TKO" is too wide for a phone-width tile, so it may break after the slash onto two lines (is-wrap).
  const text=k==="d"?"DRAW":k==="nc"?"NC":how||o,wrap=text==="KO/TKO";
  return '<span class="befn-pa-tile is-'+k+(wrap?' is-wrap':'')+'">'+(wrap?'KO/<wbr>TKO':esc(text))+'</span>';};
 const tileWords=(o,method)=>(o==="W"?"Win":o==="L"?"Loss":o==="NC"?"No contest":"Draw")+((o==="W"||o==="L")&&methodShort(method)?" by "+({DEC:"decision",SUB:"submission",KO:"KO",TKO:"TKO","KO/TKO":"KO or TKO",DQ:"disqualification"}[methodShort(method)]):"");
 function oppFace(name,h){
  const url=(h.localImage&&h.localImage(name,"thumb"))||"";
  return '<span class="befn-pa-face" aria-hidden="true"><i>'+esc(initials(name))+'</i>'+
   (url?'<img src="'+esc(url)+'" alt="" loading="lazy" onerror="this.remove()">':'')+'</span>';
 }
 function fightRow(r,h,full){
  const meta=[r.method,dateText(r.date),r.event].filter(Boolean).join(" · ");
  // The row's chip says how it ended (owner, 1 Dec 2026), like the last-five tiles; its colour gives the result.
  const how=r.outcome==="NC"?"NC":(r.outcome==="W"||r.outcome==="L")&&methodShort(r.method)||r.outcome;
  return '<li class="befn-pa-fight"><b class="befn-pa-chip is-'+(r.outcome==="W"?"w":r.outcome==="L"?"l":r.outcome==="NC"?"nc":"d")+'" aria-label="'+esc(tileWords(r.outcome,r.method))+'">'+esc(how)+'</b>'+oppFace(r.opponent,h)+
   '<span class="befn-pa-fight-main"><strong>vs '+esc(r.opponent)+'</strong>'+(meta?'<small>'+esc(meta)+'</small>':'')+
   (full&&r.titles?'<small class="befn-pa-ftitle">'+esc(r.titles)+'</small>':'')+
   (full&&r.record?'<small>Record after: '+esc(r.record)+'</small>':'')+'</span>'+
   (r.band?'<em class="befn-pa-band is-'+esc(r.band.toLowerCase())+'">'+esc(r.band)+' opponent</em>':'')+'</li>';
 }
 // The last five lead to the Fights tab (owner, 5 Dec 2026: the separate "Latest fight" box repeated them), when there is one.
 const hasFightsTab=m=>m.ufc||m.fights.length>1;
 function formWrapHTML(m,chips){
  if(!chips)return "";
  const label='<span class="befn-pa-formlabel">'+esc(m.formLabel)+(hasFightsTab(m)?' <b aria-hidden="true">›</b>':'')+'</span>';
  return hasFightsTab(m)?'<button type="button" class="befn-pa-formwrap is-link" data-pa-tab="fights" aria-label="'+esc(m.formLabel+", newest first: "+m.form.map((o,i)=>tileWords(o,(m.formMethods||[])[i])).join(", ")+". Open all fights")+'">'+chips+label+'</button>':
   '<div class="befn-pa-formwrap">'+chips+label+'</div>';
 }
 function sideHTML(m){
  if(!m.rating&&!m.form.length)return "";
  const chips=m.form.length?'<span class="befn-pa-form" role="img" aria-label="'+esc(m.formLabel+", newest first: "+m.form.map((o,i)=>tileWords(o,(m.formMethods||[])[i])).join(", "))+'">'+m.form.map((o,i)=>tile(o,(m.formMethods||[])[i])).join("")+'</span>':"";
  if(m.rating){
   const r=m.rating,who=r.pool==="women"?"woman":"man",group=r.pool==="women"?"women":r.pool==="men"?"men":"fighters";
   // Scoring rule book (owner, 28 Nov 2026): the rating is the chance to beat an average UFC fighter of the same sex;
   // under 3 measured fights nobody is rated (one minimum everywhere); 3 or 4 is marked Early.
   if(r.provisional)return '<aside class="befn-pro-score befn-pa-score is-unrated" aria-label="BEFN rating"><span class="befn-pa-label">BEFN rating</span>'+
    '<div class="befn-pa-scoreline"><strong class="befn-v3-score befn-pa-notyet">Not rated yet</strong>'+
    '<p class="befn-pa-standing">'+esc(Number.isInteger(r.fights)?r.fights:0)+' of 3 UFC fights with full statistics</p></div>'+
    formWrapHTML(m,chips)+'</aside>';
   // One score (owner, 29 Nov 2026: "Gane is an 80"): the BEFN rating as a whole number out of 100, with the fighter's
   // place in their division under it. What the number means is in "How the rating works", not repeated here.
   // One decimal (owner, 29 Nov 2026): whole numbers left many fighters looking tied.
   const score=Number.isFinite(r.value)?r.value.toFixed(1):r.value;
   // A fighter who has left the UFC (owner, 30 Nov 2026): the score after their last UFC fight and their career high,
   // never a place in today's division.
   // Owner, 2 Dec 2026: lead with the career peak ("the BEFN rating should be their peak career rating" for retired
   // fighters), as in search and on the all-time board; the score after their last UFC fight sits under it.
   if(r.retired&&m.careerHighs&&m.careerHighs.score&&Number.isFinite(+m.careerHighs.score[0])){
    const hi=m.careerHighs.score,peak=(+hi[0]).toFixed(1);
    return '<aside class="befn-pro-score befn-pa-score" aria-label="Career-peak BEFN score '+esc(peak)+' out of 100"><span class="befn-pa-label">BEFN career peak</span>'+
     '<div class="befn-pa-scoreline"><strong class="befn-v3-score">'+esc(peak)+'<small>/100</small></strong>'+
     '<p class="befn-pa-standing">Reached '+esc(monthYear(hi[1]))+'</p>'+
     // Owner, 3 Dec 2026: the peak only ("rather than have their scores at retirement"); the final score stays on the chart.
     (m.atPeak&&m.atPeak.rank?'<p class="befn-pa-standing befn-pa-divrank"><b>#'+esc(m.atPeak.rank)+' of '+esc(m.atPeak.rankOf)+' rated UFC '+(r.pool==="women"?"women":"men")+' then</b></p>':'')+'</div>'+
     formWrapHTML(m,chips)+'</aside>';
   }
   if(r.retired){
    const hi=m.careerHighs&&m.careerHighs.score;
    return '<aside class="befn-pro-score befn-pa-score" aria-label="BEFN score '+esc(score)+' out of 100 at their last UFC fight"><span class="befn-pa-label">BEFN score at last UFC fight</span>'+
     '<div class="befn-pa-scoreline"><strong class="befn-v3-score">'+esc(score)+'<small>/100</small></strong>'+
     (r.asOfFight?'<p class="befn-pa-standing">After '+esc(monthYear(r.asOfFight))+'</p>':'')+
     (hi?'<p class="befn-pa-standing befn-pa-divrank"><b>Career high '+esc((+hi[0]).toFixed(1))+' · '+esc(monthYear(hi[1]))+'</b></p>':'')+'</div>'+
     formWrapHTML(m,chips)+'</aside>';
   }
   return '<aside class="befn-pro-score befn-pa-score" aria-label="BEFN score '+esc(score)+' out of 100"><span class="befn-pa-label">BEFN score'+(Number.isInteger(r.fights)&&r.fights<5?' · <em class="befn-early">Early</em>':'')+'</span>'+
    '<div class="befn-pa-scoreline"><strong class="befn-v3-score">'+esc(score)+'<small>/100</small></strong>'+
    (r.divRank&&r.divOf&&m.division?'<p class="befn-pa-standing befn-pa-divrank"><b>#'+esc(r.divRank)+' of '+esc(r.divOf)+' '+esc(divWord(m.division,true))+'</b></p>':'')+
    (Number.isInteger(r.fights)&&r.fights<5?'<p class="befn-pa-standing befn-pa-early-note">Early: '+esc(r.fights)+' UFC fights with full statistics, so it can move more</p>':'')+'</div>'+
    formWrapHTML(m,chips)+'</aside>';
  }
  return '<aside class="befn-pro-score befn-pa-score is-form" aria-label="Recent form"><span class="befn-pa-label">Recent form</span>'+
   '<div class="befn-pa-scoreline"><strong class="befn-v3-score">'+esc(winLoss(m.form))+'</strong></div>'+
   formWrapHTML(m,chips)+'</aside>';
 }
 function pillsHTML(m,h){
  // A current champion keeps the word "Champion" beside the belt: the belt alone read as a weight class (MMA panel, 29 Nov 2026).
  const pills=m.pills.map(p=>'<span class="befn-pa-pill'+(p.gold?' is-gold':'')+(p.stage?' befn-form-chip is-'+esc(p.stage):'')+'">'+esc(p.text)+'</span>').join("");
  const belts=m.status&&m.status.type==="champion"?"":(h.belts||"");
  return (pills||belts)?'<div class="befn-pa-pills">'+pills+belts+'</div>':"";
 }
 // Next-fight box in the hero, only when a bout is booked (owner, 28 Nov 2026: no line when nothing is booked;
 // 29 Nov 2026: a box rather than a line). Opponent big, then the day and a countdown, then the card.
 function nextHTML(m){
  const n=m.next;
  if(!n)return "";
  // The event title is shown unless it only repeats this matchup ("Adesanya vs Magomedov"); then the promotion.
  const repeats=n.event&&slugOf(n.event).includes(slugOf(n.opponent).split("-").pop());
  const card=repeats?(n.promotion||""):(n.event||n.promotion||"");
  const when=[dayDateText(n.date),countdownText(n.days)].filter(Boolean).join(" · ");
  return '<section class="befn-pa-next" aria-label="Next fight">'+
   '<p class="befn-pa-next-head"><span>Next fight</span>'+(n.reported?'<em>Reported, not confirmed</em>':'')+'</p>'+
   '<p class="befn-pa-next-opp">vs '+esc(n.opponent)+'</p>'+
   '<p class="befn-pa-next-when">'+esc(when)+'</p>'+
   (card||n.division?'<p class="befn-pa-next-card">'+esc([card,n.division].filter(Boolean).join(" · "))+'</p>':'')+
   '</section>';
 }
 // Leaderboard placings (owner, 5 Dec 2026: "incorporate some of the leaderboards info"): a statistics board, UFC career,
 // where the fighter is top 10 in their division or the whole UFC, as a tile that opens that board on the Analysis page.
 function placeHTML(p){
  // An all-time record: its place among every UFC fighter since 2000, opening the All-time board.
  if(p.record)return '<a class="befn-pa-place is-record" href="#analysis" data-board-division="all" data-board-scope="alltime" data-board-metric="'+esc(p.id)+'"'+
   ' aria-label="'+esc("#"+p.rank+" all-time, "+p.label+", "+p.value+" since "+p.since+". Open the leaderboard")+'">'+
   '<b>#'+esc(p.rank)+'<em>All-time</em></b><span>'+esc(p.label)+'</span><small>'+esc(p.value+(p.since?" · since "+p.since:""))+'</small></a>';
  const inDiv=p.div&&p.div.rank<=10,head=inDiv?p.div:p.all;
  const scope=inDiv?(p.divName||"Division"):"All UFC";
  const also=inDiv&&p.all&&p.all.rank<=25?"#"+p.all.rank+" in the UFC":"";
  return '<a class="befn-pa-place" href="#analysis" data-board-division="'+esc(inDiv?p.division:"all")+'" data-board-metric="'+esc(p.id)+'"'+
   ' aria-label="'+esc("#"+head.rank+" "+scope+", "+p.label+(also?", "+also:"")+". Open the leaderboard")+'">'+
   '<b>#'+esc(head.rank)+'<em>'+esc(scope)+'</em></b><span>'+esc(p.label)+'</span>'+
   '<small>'+esc([head.value,also].filter(Boolean).join(" · "))+'</small></a>';
 }
 function keysHTML(m){
  const tiles=(m.placings||[]).map(placeHTML).concat(m.keyNumbers.map(k=>'<div><b>'+esc(k.value)+'</b><span>'+esc(k.label)+'</span></div>'));
  return tiles.length?'<div class="befn-pa-keys">'+tiles.join("")+'</div>':"";
 }
 function skillsHTML(m){
  if(!m.skills.length)return "";
  const pct=m.ufc;
  // Owner, 28 Nov 2026: "Remove the noise please - just needs to say 'skills'".
  // Rule 2: everything that is not the rating is a percentile and says so. Rule 3: none under 3 measured fights.
  const group=m.rating?.pool==="women"?"women":"men";
  if(pct&&m.rating?.provisional)return '<section class="befn-pa-sec befn-pa-skills"><h3>Percentiles</h3><p class="befn-pa-note">Striking, wrestling, grappling and results percentiles appear after 3 UFC fights with full statistics.</p></section>';
  // Percentiles print as a plain number (87 = better than 87 in 100); only the win chance carries "%" (owner, 28 Nov 2026).
  // Retired: the percentiles at their career peak (owner, 3 Dec 2026), else after their last UFC fight.
  const then=m.rating&&m.rating.retired,peakAt=then&&m.atPeak&&m.atPeak.date;
  const when=peakAt?'at their peak, '+monthYear(peakAt)+', better than this many in 100 rated UFC '+group+' then':then?'at their last UFC fight, better than this many in 100 rated UFC '+group+' then':'better than this many in 100 rated UFC '+group;
  return '<section class="befn-pa-sec befn-pa-skills"><h3>'+(pct?'Percentiles <small>'+esc(when)+'</small>':'BEFN ratings')+'</h3>'+
   m.skills.map(s=>s.note?'<div class="befn-pa-meter is-note"><div><span>'+esc(s.label)+'</span><b>—</b></div><small>'+esc(s.note)+'</small></div>':'<div class="befn-pa-meter"><div><span>'+esc(s.label)+'</span><b>'+(pct?esc(Math.max(1,Math.min(99,Math.round(+s.score)))):esc(s.score)+' / 100')+'</b></div>'+
    '<i role="meter" aria-label="'+esc(s.label)+'" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+esc(s.score)+'"><s style="width:'+Math.max(2,Math.min(100,+s.score))+'%"></s></i></div>').join("")+
   (pct?'<p class="befn-pa-note"><button type="button" class="befn-pa-link" data-pa-tab="stats" data-pa-open-how>How the rating works</button></p>':'')+'</section>';
 }
 // How the rating is built (rule 5, nothing hidden): results and skills, then age, then height, in points of win chance.
 function buildHTML(m){
  const r=m.rating,p=r&&!r.provisional&&!r.retired&&r.parts;
  if(!p)return "";
  const sg=v=>(v>0?'+':v<0?'−':'±')+Math.abs(v).toFixed(1);
  const row=(l,v,n)=>'<div class="befn-pa-bu"><span>'+esc(l)+'</span><b>'+esc(v)+'</b><small>'+esc(n)+'</small></div>';
  return '<section class="befn-pa-sec befn-pa-build"><h3>How the rating is built</h3>'+
   row('Results and skills',p.base.toFixed(1),'Who they beat and how, and their measured striking, wrestling and grappling')+
   row('Age',sg(p.age),'Fighters past 31 win less often than their record suggests; younger ones more')+
   row('Height',sg(p.height),'Taller or shorter than the average in the division')+
   // One name and one unit (owner, 5 Dec 2026): the hero's "BEFN score 80.2/100", not "BEFN rating 80.2%".
   '<div class="befn-pa-bu is-total"><span>BEFN score</span><b>'+esc(p.total.toFixed(1))+'<small>/100</small></b></div>'+
   '<details class="befn-pa-why"><summary>Why this number moves without a fight</summary><p>Every rating is re-measured each week against the whole roster. '+
   'A year or more out of the cage pulls a rating back toward average, the age effect grows each birthday, and new results for past opponents change what beating them was worth.</p></details></section>';
 }
 // Career highs (owner, 30 Nov 2026, retired fighters): the best BEFN score, skill and results percentiles and rank
 // they reached while rated, each with its date; as of then, against the UFC fighters active at the time.
 function highsHTML(m){
  const h=m.careerHighs;
  if(!h||!(m.rating&&m.rating.retired))return "";
  const when=x=>monthYear(x);
  const row=(l,v,n)=>'<div class="befn-pa-bu"><span>'+esc(l)+'</span><b>'+esc(v)+'</b><small>'+esc(n)+'</small></div>';
  const pct=(k,l)=>h[k]?row(l,String(Math.max(1,Math.min(99,Math.round(+h[k][0])))),when(h[k][1])):"";
  const rows=(h.score?row("BEFN score",(+h.score[0]).toFixed(1),when(h.score[1])):"")+
   (h.rank?row("Best rank","#"+h.rank[0]+(h.rank[1]?" of "+h.rank[1]:""),when(h.rank[2])+" · all rated UFC "+(m.rating.pool==="women"?"women":"men")):"")+
   pct("striking","Striking")+pct("wrestling","Wrestling")+pct("grappling","Grappling")+pct("results","Results");
  return rows?'<section class="befn-pa-sec befn-pa-build befn-pa-highs"><h3>Career highs <small>best while rated</small></h3>'+rows+'</section>':"";
 }
 function ordinal(n){n=+n;const t=n%100,o=n%10;return n+(t>=11&&t<=13?"th":o===1?"st":o===2?"nd":o===3?"rd":"th");}
 // Score history (owner, 29 Nov 2026): the BEFN score after every UFC fight, on a time axis, with the peak marked.
 // One series, so no legend; the heading names it. Points before the fighter was rated (under 3 measured fights) are a
 // grey dashed line and never the peak. The line is drawn in a 100x100 box stretched to fit; dots and labels are HTML so
 // they stay round and readable at any width. A list of the points is there for screen readers.
 const monthYear=d=>new Date(d+"T12:00:00Z").toLocaleDateString("en-GB",{month:"short",year:"numeric",timeZone:"UTC"});
 function historyHTML(m){
  const hst=m.ratingHistory||m.rating?.history,pts=(hst&&hst.points||[]).filter(p=>Number.isFinite(p[1]));
  const historical=hst&&hst.basis==="ufc-archive";
  if(!pts.length||(!historical&&pts.length<2))return "";
  const t=pts.map(p=>Date.parse(p[0]+"T12:00:00Z")),t0=t[0],t1=t[t.length-1],span=Math.max(1,t1-t0);
  const vals=pts.map(p=>p[1]),lo=Math.max(0,Math.min(46,Math.floor(Math.min(...vals))-4)),hi=Math.min(100,Math.max(54,Math.ceil(Math.max(...vals))+4));
  const X=i=>pts.length===1?50:((t[i]-t0)/span)*100,Y=v=>(1-(v-lo)/(hi-lo))*100;
  const line=(idx)=>idx.map(i=>X(i).toFixed(2)+","+Y(pts[i][1]).toFixed(2)).join(" ");
  const firstRated=pts.findIndex(p=>p[2]);
  const pre=firstRated===-1?pts.map((_,i)=>i):pts.slice(0,firstRated+1).map((_,i)=>i);
  const post=firstRated===-1?[]:pts.map((_,i)=>i).slice(firstRated);
  const peak=hst.peak,pi=peak?pts.findIndex(p=>p[0]===peak[0]&&p[1]===peak[1]):-1,last=pts.length-1;
  const dot=(i,cls)=>'<span class="befn-pa-hdot '+cls+'" style="left:'+X(i).toFixed(2)+'%;top:'+Y(pts[i][1]).toFixed(2)+'%"></span>';
  const word={W:"W",L:"L",D:"Draw",NC:"NC"};
  const data=pts.map((p,i)=>[X(i).toFixed(2),Y(p[1]).toFixed(2),monthYear(p[0]),p[1].toFixed(1),p[2]?1:0,
   (p[3]?(word[p[3]]||p[3])+(p[5]?" vs "+p[5]:""):i===pts.length-1&&!historical?"today":"")+(p[4]?" · title fight":"")]);
  // A dot per fight (owner, 29 Nov 2026): green win, red loss, grey draw or no contest; a dark ring marks a title fight.
  const rdots=pts.map((p,i)=>!p[3]?'':'<span class="befn-pa-rdot is-'+(p[3]==="W"?"w":p[3]==="L"?"l":"d")+(p[4]?" is-title":"")+'" style="left:'+X(i).toFixed(2)+'%;top:'+Y(p[1]).toFixed(2)+'%"></span>').join("");
  const anyTitle=pts.some(p=>p[4]);
  return '<section class="befn-pa-sec befn-pa-hist"><h3>BEFN score after each UFC fight</h3>'+
   (peak?'<p class="befn-pa-peak">Peak <b>'+esc(peak[1].toFixed(1))+'</b> · '+esc(monthYear(peak[0]))+' <span>'+(m.rating?.retired?'Final ':historical?'Last fight ':'Now ')+esc(pts[last][1].toFixed(1))+'</span></p>':'')+
   '<div class="befn-pa-chart" data-pa-chart=\''+esc(JSON.stringify(data))+'\' aria-hidden="true">'+
    '<svg viewBox="0 0 100 100" preserveAspectRatio="none">'+
     (lo<50&&hi>50?'<line class="befn-pa-havg" x1="0" x2="100" y1="'+Y(50).toFixed(2)+'" y2="'+Y(50).toFixed(2)+'"/>':'')+
     (pre.length>1?'<polyline class="befn-pa-hpre" points="'+line(pre)+'"/>':'')+
     (post.length>1?'<polyline class="befn-pa-hline" points="'+line(post)+'"/>':'')+
    '</svg>'+
    (lo<50&&hi>50?'<span class="befn-pa-havg-k" style="top:'+Y(50).toFixed(2)+'%">50 avg</span>':'')+
    rdots+(pi>-1?dot(pi,"is-peak"):'')+(!pts[last][3]&&pi!==last?dot(last,"is-now"):'')+
    '<span class="befn-pa-hguide" hidden></span><span class="befn-pa-htip" hidden></span>'+
   '</div>'+
   '<div class="befn-pa-haxis"><span>'+esc(monthYear(pts[0][0]))+'</span>'+(last?'<span>'+esc(monthYear(pts[last][0]))+'</span>':'')+'</div>'+
   '<p class="befn-pa-hkey"><span><i class="befn-pa-rdot is-w"></i>Win</span><span><i class="befn-pa-rdot is-l"></i>Loss</span>'+
    (pts.some(p=>p[3]&&p[3]!=="W"&&p[3]!=="L")?'<span><i class="befn-pa-rdot is-d"></i>Draw or no contest</span>':'')+
    (anyTitle?'<span><i class="befn-pa-rdot is-w is-title"></i>Title fight</span>':'')+'<span><i class="befn-pa-hdot is-peak"></i>Peak</span></p>'+
   '<ul class="befn-sr">'+pts.map((p,i)=>'<li>'+esc(monthYear(p[0]))+': '+esc(p[1].toFixed(1))+(data[i][5]?', '+esc(data[i][5]):'')+(p[2]?'':' (not yet rated)')+'</li>').join("")+'</ul></section>';
 }
 function overviewHTML(m,h){
  // Owner, 5 Dec 2026 ("avoid duplication of information"): with a Fights tab the last five in the hero lead there, so
  // no "Latest fight" box; it stays only for a profile whose one fight has no tab of its own. "How the rating is
  // built" is on the Stats tab. Score chart and percentiles side by side on a wide screen.
  const fights=m.recent.length&&!fightsPanelHTML(m,h)?'<section class="befn-pa-sec befn-pa-recent"><h3>Latest fight</h3><ul class="befn-pa-fights">'+fightRow(m.recent[0],h)+'</ul></section>':"";
  const hist=historyHTML(m),skills=highsHTML(m)+skillsHTML(m);
  const parts=[hist,fights,skills].filter(Boolean);
  return keysHTML(m)+(parts.length?'<div class="befn-pa-two'+(parts.length>1?'':' is-one')+'">'+parts.join("")+'</div>':"");
 }
 const overviewNewsHTML=h=>h.newsOne?'<div class="befn-pa-news1">'+h.newsOne+(h.news&&h.news!==h.newsOne?'<button type="button" class="befn-pa-more" data-pa-tab="news">All news ›</button>':"")+'</div>':"";
 // The Overview is redrawn as data arrives, so the credentials (assets/fighter-credentials.js, owner 30 Nov 2026: on the
 // Overview) get their own slot between the fighter's numbers and the news, which a redraw leaves alone.
 // Knockout clips (assets/ko-clips.js, owner 6 Dec 2026) have their own slot too, after the numbers.
 // Action photo (owner, 7 Dec 2026: the site was "too headshot heavy"): one landscape UFC.com photo of the fighter in
 // the cage, from data/ufc-action-photo-register.json, at the top of the Overview. No photo held: nothing is drawn.
 // Boxers (owner, 8 Dec 2026) use the same register's "boxing" map and assets/img/action-boxing/.
 function actionHTML(m){
  const box=m&&m.kind==="boxing",reg=box?data.actionBoxing:m&&m.ufc?data.action:null;
  const a=m&&m.slug&&reg?reg[m.slug]:null;
  if(!a||!/^[a-z0-9-]+$/.test(m.slug))return "";
  const base=(box?"assets/img/action-boxing/":"assets/img/action/")+m.slug;
  return '<figure class="befn-pa-action"><img src="'+base+'.webp" srcset="'+base+'-sm.webp 800w, '+base+'.webp '+Math.min(1600,+a.sourceWidth||1600)+'w" sizes="(max-width: 760px) calc(100vw - 32px), 760px" alt="'+esc(m.name)+' in action" loading="lazy" decoding="async">'+'</figure>';
 }
 const overviewPanelHTML=(m,h)=>'<div data-pa-action>'+actionHTML(m)+'</div><div class="befn-pa-ov" data-pa-ov>'+overviewHTML(m,h)+'</div>'+
  '<div class="befn-pa-ov befn-pa-ko" data-befn-ko-slot></div><div class="befn-pa-creds" data-befn-credentials-slot></div><div class="befn-pa-ov" data-pa-ov-news>'+overviewNewsHTML(h)+'</div>';
 function fightsPanelHTML(m,h){
  if(m.ufc)return (h.reign||"")+'<div class="befn-pa-deep" data-pa-deep="fights"></div>';
  // A non-UFC Fights tab only when it holds more than the one fight on the Overview.
  if(m.fights.length<=1)return "";
  if(m.career)return careerFightsHTML(m,h);
  return '<section class="befn-pa-sec"><h3>'+(m.basic?'Fights BEFN holds':'Recent results')+'</h3><ul class="befn-pa-fights is-full">'+m.fights.map(r=>fightRow(r,h,true)).join("")+'</ul></section>';
 }
 // Career Fights tab: every pro bout, newest first, title fights marked; "World title fights only" narrows the list.
 function careerFightsHTML(m,h){
  // Certification lives in "About this profile" (DIRECTION rule 6: verification notes never lead a public page).
  const n=careerNumbers(m.career);
  return '<section class="befn-pa-sec befn-pa-career"><h3>Pro fights <small>'+esc(n.bouts)+' bouts</small></h3>'+
   (n.world?'<label class="befn-pa-only"><input type="checkbox" data-pa-world-only> World title fights only ('+esc(n.world)+')</label>':'')+
   '<ul class="befn-pa-fights is-full">'+m.fights.map(r=>fightRow(r,h,true).replace('<li class="befn-pa-fight"','<li class="befn-pa-fight'+(r.world?' is-world':'')+'"')).join("")+'</ul></section>';
 }
 // Career Stats tab: how the wins came, then round-by-round punch stats where CompuBox counted the fight.
 function careerStatsHTML(m){
  if(!m.career)return punchHTML(m);  // CompuBox counts but no career file yet (owner, 11 Dec 2026): the punch stats alone
  const n=careerNumbers(m.career);
  const row=(l,v,note)=>'<div class="befn-pa-bu"><span>'+esc(l)+'</span><b>'+esc(v)+'</b>'+(note?'<small>'+esc(note)+'</small>':'')+'</div>';
  const pct=(a,b)=>b?Math.round(a/b*100)+"%":"–";
  const bars=[["KO or TKO",n.ko],["Decision",n.dec],["Other",Math.max(0,n.w-n.ko-n.dec)]].filter(x=>x[1]>0);
  const how='<div class="befn-pa-wins" role="img" aria-label="'+esc(bars.map(b=>b[1]+" by "+b[0]).join(", "))+'">'+bars.map(b=>'<span class="is-'+(b[0]==="KO or TKO"?"ko":b[0]==="Decision"?"dec":"other")+'" style="flex:'+b[1]+'"><b>'+esc(b[1])+'</b> '+esc(b[0])+'</span>').join("")+'</div>';
  const career='<section class="befn-pa-sec befn-pa-build"><h3>Career numbers</h3>'+how+
   row("Wins inside the distance",pct(n.ko,n.w),n.ko+" of "+n.w+" wins")+
   (n.early?row("Finished in rounds 1–3",String(n.early),"of "+n.ko+" stoppage wins"):"")+
   (n.avgKoRound?row("Average stoppage round",n.avgKoRound.toFixed(1),""):"")+
   row("World title fights",n.worldWL,"WBA, WBC, IBF, WBO or The Ring at stake")+
   row("Stopped",String(n.lossKo),n.l?n.l+(n.l===1?" loss":" losses")+" in all":"never lost")+
   row("Rounds boxed",String(n.rounds),"over "+n.bouts+" pro fights since "+dateText(n.debut))+'</section>';
  return career+punchHTML(m);
 }
 // Round by round (CompuBox, data/boxing/punch-stats/<slug>.json from the punch-stats pilot): each counted fight as a
 // row of rounds, landed of thrown, with the opponent's line under it. Nothing counted: the section is left out.
 function punchHTML(m){
  const p=m.punch;
  if(!p||!p.bouts.length)return "";
  const fights=p.bouts.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const cell=(x,y)=>x?'<td><b>'+esc(x.landed)+'</b><small>/'+esc(x.thrown)+'</small></td>':'<td>–</td>';
  const one=f=>{
   const me=f.boxer&&f.boxer.rounds||[],op=f.opponentStats&&f.opponentStats.rounds||[];
   const rounds=me.map(r=>r.round);
   const t=f.boxer&&f.boxer.fight||{},o=f.opponentStats&&f.opponentStats.fight||{};
   const acc=x=>x&&x.thrown?Math.round(x.landed/x.thrown*100)+"%":"–";
   const max=Math.max(1,...me.map(r=>r.total.thrown),...op.map(r=>r.total.thrown));
   const bar=(r,cls)=>'<i class="'+cls+'" style="height:'+Math.round(r.total.thrown/max*100)+'%"><s style="height:'+(r.total.thrown?Math.round(r.total.landed/r.total.thrown*100):0)+'%"></s></i>';
   return '<details class="befn-pa-punch"'+(f===fights[0]?' open':'')+'><summary><span>vs '+esc(f.opponent)+'</span><small>'+esc(dateText(f.date))+(f.compubox&&f.compubox.method?' · '+esc(f.compubox.method)+(f.compubox.roundsFought?' R'+esc(f.compubox.roundsFought):''):'')+'</small></summary>'+
    '<div class="befn-pa-pkeys"><div><b>'+esc(t.total?t.total.landed:"–")+'</b><span>landed · '+esc(acc(t.total))+'</span></div><div><b>'+esc(t.power?t.power.landed:"–")+'</b><span>power landed · '+esc(acc(t.power))+'</span></div><div><b>'+esc(o.total?o.total.landed:"–")+'</b><span>taken · opp. '+esc(acc(o.total))+'</span></div></div>'+
    '<div class="befn-pa-pchart" aria-hidden="true">'+me.map((r,i)=>'<span>'+bar(r,"is-me")+(op[i]?bar(op[i],"is-op"):"")+'<em>'+esc(r.round)+'</em></span>').join("")+'</div>'+
    '<p class="befn-pa-pkey"><span><i class="is-me"></i>'+esc(m.name.split(" ").slice(-1)[0])+'</span><span><i class="is-op"></i>'+esc(f.opponent.split(" ").slice(-1)[0])+'</span> Bar: thrown · dark part: landed</p>'+
    '<div class="befn-pa-ptable"><table><caption class="befn-sr">Punches landed of thrown, round by round</caption><thead><tr><th scope="col">Round</th>'+rounds.map(r=>'<th scope="col">'+esc(r)+'</th>').join("")+'</tr></thead><tbody>'+
     [["Total","total"],["Jabs","jabs"],["Power","power"]].map(([l,k])=>'<tr><th scope="row">'+esc(l)+'</th>'+me.map(r=>cell(r[k])).join("")+'</tr>').join("")+
     '<tr class="is-op"><th scope="row">Opp. total</th>'+op.map(r=>cell(r.total)).join("")+'</tr></tbody></table></div>'+
    '</details>';
  };
  // Source and permission go in About, never as a link on the page (rule 6).
  return '<section class="befn-pa-sec befn-pa-punches"><h3>Punch stats <small>round by round · '+esc(fights.length)+(fights.length===1?' fight':' fights')+' counted by CompuBox</small></h3>'+fights.map(one).join("")+'</section>';
 }
 // Instagram (owner, 9 Dec 2026): the latest post and reel, drawn into its slot by assets/fighter-instagram.js; no item, no tab.
 const TABS=[["overview","Overview"],["fights","Fights"],["stats","Stats"],["news","News"],["instagram","Instagram"]];
 // The whole dialog body. h: {portrait, src, news, newsOne, belts, reign}.
 function shellHTML(f,m,h){
  const panels={overview:overviewPanelHTML(m,h),fights:fightsPanelHTML(m,h),
   // A boxer's career may arrive after the first paint, so boxing always has the slot (an empty one hides the tab).
   stats:(m.kind==="boxing"?'<div data-pa-boxstats>'+careerStatsHTML(m)+'</div>':'')+(m.career?'':m.ufc||!m.basic?'<div data-pa-build>'+buildHTML(m)+'</div><div class="befn-pa-deep" data-pa-deep="stats"></div>':""),
   news:h.news||"",instagram:'<div data-befn-ig-slot></div>'};
  return '<div class="befn-pro befn-pa" data-pa-kind="'+esc(m.kind)+'" data-pa-id="'+esc(f.id)+'">'+
   '<div class="befn-pro-bar befn-pa-bar"><button type="button" class="befn-pro-back befn-pa-back" data-close-fighter>← Back</button>'+
   '<span class="befn-pro-crumb befn-pa-crumb">'+esc(m.crumb)+'</span>'+
   '<button type="button" class="befn-pro-close befn-pa-close" id="closeFighter" aria-label="Close fighter profile">×</button></div>'+
   '<header class="befn-pro-hero befn-pa-hero">'+
    '<div class="befn-pro-photo befn-pa-pic" data-pa-pic>'+h.portrait+'</div>'+
    '<div class="befn-pro-id befn-pa-who" data-pa-who>'+whoHTML(m,h)+'</div>'+
    honoursCellHTML(m)+
    // The next-fight box is its own hero cell so a phone can give it the full width under the picture row.
    '<div class="befn-pa-nextslot" data-pa-next>'+nextHTML(m)+'</div>'+
    '<div class="befn-pro-rating befn-pa-side" data-befn-pro-rating data-pa-side>'+sideHTML(m)+'</div>'+
   '</header>'+
   '<nav class="befn-pa-tabs" role="tablist" aria-label="Profile sections">'+TABS.map(([k,l],i)=>
    '<button type="button" role="tab" id="befn-pa-tab-'+k+'" data-pa-tab="'+k+'" aria-controls="befn-pa-panel-'+k+'" aria-selected="'+(i===0)+'" tabindex="'+(i===0?0:-1)+'"'+
    (panels[k]?'':' hidden')+'>'+l+'</button>').join("")+'</nav>'+
   '<div class="befn-pro-body befn-pa-body">'+TABS.map(([k],i)=>'<section class="befn-pa-panel" role="tabpanel" id="befn-pa-panel-'+k+'" aria-labelledby="befn-pa-tab-'+k+'" data-pa-panel="'+k+'"'+(i===0?'':' hidden')+'>'+panels[k]+'</section>').join("")+
   '<div class="befn-pa-src" hidden>'+(h.src||"")+'</div></div>'+
   '<details class="befn-pa-about"><summary>About this profile</summary><ul data-pa-about-list>'+m.about.map(a=>'<li>'+esc(a)+'</li>').join("")+'</ul></details>'+
   '</div>';
 }
 // Where Sherdog lists a UFC fighter as training now (data/ufc-fighter-gyms.json, used with Sherdog's permission, 28 Nov 2026).
 // Not the gym at the time of any fight, so the label says "Trains at". No entry: no line, never a placeholder.
 function gymsOf(m){
  const g=m&&m.ufc&&typeof data!=="undefined"&&data.gyms?data.gyms[foldName(m.name)]:null;
  return Array.isArray(g)&&g.length?g:null;
 }
 function divWord(division,plural){
  const w=String(division).trim().toLowerCase().replace(/^women['’]s\s+/,"women’s ");
  return plural?w.replace(/weight$/,"weights"):w;
 }
 function gymHTML(m){
  const g=gymsOf(m);
  return g?'<p class="befn-pa-gym">Trains at: <b>'+g.map(esc).join(", ")+'</b></p>':"";
 }
 function whoHTML(m,h){
  // No eyebrow (owner, 5 Dec 2026): the top bar already names the sport, promotion and division.
  return '<h2 data-profile-name>'+esc(m.name)+'</h2>'+
   (m.record?'<div class="befn-pa-record"><strong>'+esc(m.record)+'</strong><span>'+esc(m.recordSmall)+'</span></div>':'')+
   pillsHTML(m,h)+metaHTML(m)+gymHTML(m);
 }
 function metaHTML(m){
  return m.meta&&m.meta.length?'<p class="befn-pa-meta">'+m.meta.map(esc).join(' <span aria-hidden="true">·</span> ')+'</p>':"";
 }
 // Honours (owner, 30 Nov 2026: option C, "I like it"): the UFC title (the belt picture) or official rank first, then
 // the credentials that assets/fighter-credentials.js draws into [data-befn-top-credentials]. Empty: not shown.
 const HON_IMG="assets/img/honours/";
 // A mask url() resolves inside assets/*.css, so it must be absolute (else assets/assets/img/... 404s).
 const absUrl=p=>typeof document!=="undefined"&&document.baseURI?new URL(p,document.baseURI).href:"/"+p;
 // Boxing Honours (owner, 10 Dec 2026): the belts held now (BEFN's title tracker), then every division in which the
 // career shows a world title won. No belt pictures: those are the UFC's own (DIRECTION, medal and belt exception).
 const ORG_ORDER=["WBA","WBC","IBF","WBO","The Ring"];
 function boxingStatusHTML(b){
  const orgs=xs=>ORG_ORDER.filter(o=>xs.includes(o)).join(" · ");
  let html="";
  // Icons (owner, 11 Dec 2026): a world title shows a championship belt in outline (assets/credential-icons.js, not the
  // UFC's belt picture); a current champion's tile carries the number of belts held. Without the icon file: as before.
  const CI=typeof window!=="undefined"&&window.BEFNCredIcons;
  const beltTile=n=>CI?'<span class="befn-hon-mark is-icon is-title">'+CI.iconHTML("title",{coin:true})+(n?'<span class="befn-hon-count" aria-hidden="true">'+esc(n)+'</span>':'')+'</span>':
   n?'<span class="befn-hon-mark is-rank" aria-hidden="true">'+esc(n)+'</span>':'<span class="befn-hon-mark is-tick" aria-hidden="true"></span>';
  if(b.current.length){
   const held=[...new Set(b.current.map(x=>x.org))],div=b.current[0].division||"";
   html+='<div class="befn-hon-row befn-hon-status is-champion is-boxing">'+beltTile(held.filter(o=>o!=="The Ring").length||held.length)+
    '<div class="befn-hon-text"><b>'+(b.undisputed?'Undisputed champion':'World champion')+'</b><small>'+esc(orgs(held))+(div?' · '+esc(cap(divWord(div))):'')+' · <i>current</i></small></div></div>';
  }
  const all=b.divisions;
  if(all>1||(!b.current.length&&all)){
   const list=b.former.map(d=>cap(d.division)+" ("+orgs(d.orgs)+")");
   html+='<div class="befn-hon-row befn-hon-status is-former is-boxing">'+beltTile(0)+
    '<div class="befn-hon-text"><b>'+(all>1?'World champion in '+all+' divisions':'Former world champion')+'</b>'+(list.length?'<small>'+(b.current.length?'Also ':'')+esc(list.join(" · "))+'</small>':'')+'</div></div>';
  }
  return html;
 }
 function statusHTML(m){
  const s=m.status;
  if(!s)return "";
  if(s.boxing)return boxingStatusHTML(s.boxing);
  const div=s.division?divWord(s.division):"",t=s.titles;
  const belt=shine=>'<span class="befn-hon-pic is-belt'+(shine?' is-shine" style="--hon-mask:url('+absUrl(HON_IMG+'ufc-belt.webp')+')"':'"')+'><img src="'+HON_IMG+'ufc-belt.webp" alt="UFC championship belt" width="84" height="54" decoding="async"></span>';
  const classicBelt='<span class="befn-hon-pic is-belt"><img src="'+HON_IMG+'ufc-belt-classic.webp" alt="UFC classic championship belt" width="84" height="54" decoding="async"></span>';
  const bmfBelt='<span class="befn-hon-pic is-belt is-bmf"><img src="'+HON_IMG+'bmf-belt.webp" alt="UFC BMF belt" width="84" height="54" decoding="async"></span>';
  // The current reign first; an earlier reign in the same division under it.
  const cur=t&&t.current?'<small class="befn-hon-reign">'+t.current.wins.slice().reverse().map((w,i)=>esc(i?"earlier reign, "+winText(w):winText(w))).join('<br>')+'</small>':'';
  // Former titles (owner, 1 Dec 2026): the same belt picture with no light sweep, so current and former read differently.
  // Titles won before 19 Jan 2019 sit in their own row with the classic belt; a division can appear in both rows.
  const formerRow=(pic,classic)=>{
   const divs=(t&&t.former||[]).map(d=>({label:d.label,wins:d.wins.map((w,i)=>({w,again:i>0})).filter(x=>isClassic(x.w.won)===classic)})).filter(d=>d.wins.length);
   return divs.length?'<div class="befn-hon-row befn-hon-status is-former'+(classic?' is-classic':'')+'">'+pic+
    '<div class="befn-hon-text"><b>Former UFC champion</b><ul class="befn-hon-reigns">'+divs.map(d=>
     '<li><span class="befn-hon-div">'+esc(cap(divWord(d.label)))+'</span> <span>'+d.wins.map(x=>'<span class="befn-hon-win">'+esc(winText(x.w,x.again))+'</span>').join('')+'</span></li>').join('')+'</ul></div></div>':'';
  };
  const bmf=s.bmf&&s.bmf.reigns.length?'<div class="befn-hon-row befn-hon-status is-bmf">'+bmfBelt+'<div class="befn-hon-text"><b>BMF title</b><small>'+
   (s.bmf.current?'<i>current</i> · ':'')+s.bmf.reigns.slice().reverse().map(r=>esc(winText(r))).join('<br>')+'</small></div></div>':'';
  const former=formerRow(classicBelt,true)+formerRow(belt(false),false)+bmf;
  if(s.type==="champion")return '<div class="befn-hon-row befn-hon-status is-champion">'+belt(true)+
   '<div class="befn-hon-text"><b>UFC champion</b><small>'+(div?esc(cap(div))+' · ':'')+'<i>current</i></small>'+cur+'</div></div>'+former;
  if(s.type!=="rank")return former;
  return former+'<div class="befn-hon-row befn-hon-status is-rank"><span class="befn-hon-mark is-rank" aria-hidden="true">#'+esc(s.rank)+'</span>'+
   '<div class="befn-hon-text"><b>'+(s.contender?'Title contender':'Ranked #'+esc(s.rank))+'</b><small>UFC '+esc(div||"")+' ranking</small></div></div>';
 }
 function honoursCellHTML(m){
  return '<section class="befn-pa-honours" data-pa-honours aria-label="Honours"><h3 class="befn-hon-head"><span>Honours</span>'+
   '<button type="button" class="befn-hon-more" data-pa-tab="overview" data-pa-open-creds>All credentials <span aria-hidden="true">→</span></button></h3>'+
   '<div data-pa-status>'+statusHTML(m)+'</div><div class="befn-top-credentials" data-befn-top-credentials></div></section>';
 }

 // ---------- browser ----------
 const data={results:null,upcoming:null,cuts:{ufc:null,boxing:null,mma:null},countries:null,gyms:null,loading:null,loaded:false};
 const basics=new Map();
 function load(){
  if(data.loading||typeof fetch!=="function")return data.loading||Promise.resolve();
  const get=u=>fetch(u).then(r=>r.ok?r.json():null).catch(()=>null);
  // Results and upcoming cards come through the page's shared feed download (assets/feed-cache.js), the same copy the
  // Results and Fights pages use, instead of a second download of each (results.json is 1.9 MB; speed, 20 Dec 2026).
  const F=root.BEFNFeed;
  const feed=(p,ok,o)=>F&&F.newest?F.newest(p,ok,o).catch(()=>null):get(p);
  data.loading=Promise.all([feed("data/results.json",c=>Array.isArray(c.events)&&Array.isArray(c.results)&&!c.results.some(r=>r.fighters?.length!==2),{bucketMs:30000,timeoutMs:12000,stamp:()=>0}),
   feed("data/upcoming-cards.json",c=>Array.isArray(c.events),{timeoutMs:14000,stamp:d=>Date.parse(d.lastCheckedAt||d.reviewedAt)||0}),get("data/ufc-cutout-register.json"),
   get("data/boxing-cutout-register.json"),get("data/mma-cutout-register.json"),get("data/ufc-fighter-countries.json"),get("data/ufc-fighter-gyms.json"),root.BEFNCutoutStd?root.BEFNCutoutStd.load():null,get("data/ufc-action-photo-register.json"),get("data/boxing/careers/index.json"),get("data/boxing/punch-stats-index.json")]).then(([r,u,c1,c2,c3,cc,gg,,ap,ci,pi])=>{
   data.careerIndex=ci&&ci.schema===1&&ci.boxers||null;
   data.punchIndex=pi&&pi.schema===1&&pi.boxers||null;
   data.action=ap&&ap.schema===1&&ap.photos||null;
   data.actionBoxing=ap&&ap.schema===1&&ap.boxing||null;
   data.countries=cc&&cc.schema===1&&cc.fighters||null;
   data.gyms=gg&&gg.schema===1&&gg.fighters||null;
   data.results=r&&Array.isArray(r.results)?r:null;data.upcoming=u&&Array.isArray(u.events)?u:null;
   data.cuts={ufc:c1&&c1.cutouts||null,boxing:c2&&c2.cutouts||null,mma:c3&&c3.cutouts||null};
   data.loaded=true;
   // Fight snapshots drawn before this load lack the basic-profile buttons; removing them lets fighter-insights redraw them.
   if(root.document)for(const el of root.document.querySelectorAll(".befn-fight-snapshot"))if(el.querySelector(".befn-snapshot-links:not([data-pa])"))el.remove();
   const d=root.document&&root.document.querySelector("#fighterDialog");
   if(d&&d.open&&d.querySelector(".befn-pa"))layout(d,true);
  });
  return data.loading;
 }
 const todayKey=()=>new Date().toISOString().slice(0,10);
 // A boxer's full career and CompuBox counts, fetched when the profile opens (one file each, not the whole roster).
 const careers=new Map();
 function careerFor(slug){
  const hasCareer=!!(data.careerIndex&&data.careerIndex[slug]),hasPunch=!!(data.punchIndex&&data.punchIndex[slug]);
  if((!hasCareer&&!hasPunch)||!/^[a-z0-9-]+$/.test(slug))return {};
  if(careers.has(slug))return careers.get(slug)||{};
  careers.set(slug,null);
  const get=u=>fetch(u).then(r=>r.ok?r.json():null).catch(()=>null);
  Promise.all([hasCareer?get("data/boxing/careers/"+slug+".json"):null,hasPunch?get("data/boxing/punch-stats/"+slug+".json"):null]).then(([c,p])=>{
   careers.set(slug,{career:c&&c.schema===1&&Array.isArray(c.bouts)?c:null,punch:p&&Array.isArray(p.bouts)?p:null});
   const d=root.document&&root.document.querySelector("#fighterDialog");
   if(d&&d.open&&d.querySelector(".befn-pa"))layout(d,true);
  });
  return {};
 }
 function extraFor(f){
  const kind=f.basic?f.kind:f.sport==="Boxing"?"boxing":"mma";
  const c=kind==="boxing"?careerFor(f.slug||slugOf(f.name)):{};
  return {results:data.results,upcoming:data.upcoming,champions:champions(),today:todayKey(),career:c.career||null,punch:c.punch||null};
 }
 const champions=()=>(root.COMBAT_DATA&&root.COMBAT_DATA.champions&&root.COMBAT_DATA.champions.boxing)||[];
 // For openFighter: the basic profile, or null while results load (ready() runs once they have).
 function basicFor(id,ready){
  if(!/^(mma|boxing)--[a-z0-9-]+$/.test(String(id||"")))return null;
  if(basics.has(id))return basics.get(id);
  if(!data.loaded){load().then(()=>{if(basicFor(id))ready&&ready();});return null;}
  const f=basicProfile(id,{results:data.results,upcoming:data.upcoming,champions:champions(),careerIndex:data.careerIndex,punchIndex:data.punchIndex},todayKey());
  if(f)basics.set(id,f);
  return f;
 }
 // Hero picture (owner decision 7, 1 Dec 2026): the fighter's standard cut-out at 224x280 (assets/cutout-std.js), from the
 // sport's own set. A fighter without one leaves the space empty: no photograph, no initials, no "Photo unavailable".
 function pictureFor(f,m){
  const S=root.BEFNCutoutStd,sets=m.kind==="boxing"?["boxing"]:m.ufc?["ufc","champion"]:["mma"],src=S&&m.slug?S.first(sets,m.slug,"l"):"";
  if(src)return {src,cut:true};
  // Boxers only (owner, 31 Dec 2026): no cut-out, so the registered boxing photo fills the same slot with soft edges.
  const photo=m.kind==="boxing"&&root.BEFNLocalImages?root.BEFNLocalImages.url(f.name,"portrait"):"";
  return photo.startsWith("assets/img/boxing/")?{src:photo,cut:true,photo:true}:null;
 }
 function portraitHTML(name,pic){
  if(!pic)return '<div class="befn-pa-portrait is-empty" aria-hidden="true"></div>';
  return '<div class="befn-portrait-slot befn-pa-portrait" data-fighter-portrait="'+esc(name)+'" data-portrait-state="fallback">'+
   '<div class="befn-portrait-fallback" role="img" aria-label="Photograph unavailable for '+esc(name)+'"><strong aria-hidden="true">'+esc(initials(name))+'</strong><span aria-hidden="true">Photo unavailable</span></div>'+
   (pic?'<img loading="eager" src="'+esc(pic.src)+'" alt="Photograph of '+esc(name)+'"'+(pic.photo?' class="befn-pa-boxphoto"':'')+(pic.cut?'':' referrerpolicy="no-referrer"')+'>':'')+'</div>';
 }
 // Flag backdrop, option P2 "dark band" (owner, 24 Nov 2026, kept for design A on 25 Nov): a UFC fighter shown as a
 // cut-out stands over a faded half of their flag (data/ufc-fighter-countries.json, as shown on UFC telecasts). No
 // country held or no cut-out: the plain dark band.
 const foldName=s=>String(s==null?"":s).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
 function heroFlag(hero,f,m,pic){
  if(!hero)return;
  const cc=m.ufc&&pic&&pic.cut&&data.countries?data.countries[foldName(f.name)]:null;
  const ok=/^[a-z]{2}(-[a-z]{3})?$/.test(cc||"");
  const old=hero.querySelector(":scope>.befn-pa-flag");
  if(old&&ok&&old.dataset.cc===cc)return;
  if(old)old.remove();
  if(!ok)return;
  hero.insertAdjacentHTML("afterbegin",'<div class="befn-pa-flag" aria-hidden="true" data-cc="'+esc(cc)+'"><img src="assets/img/flags/'+esc(cc)+'.svg" alt="" onerror="this.parentNode.remove()"></div>');
 }
 const ctxFor=dialog=>dialog&&dialog._paCtx;
 // Related news is read when drawn, so a profile opened before the news feed loads gains its News tab when it does.
 const newsFor=c=>({news:c&&c.newsFn?c.newsFn(3):"",newsOne:c&&c.newsFn?c.newsFn(1):""});
 // Render the dialog for f. ctx: {f, esc, localImage, src, news, newsOne, belts, reign} from openFighter.
 function render(dialog,f,ctx){
  load();
  const ins=!f.basic&&root.BEFNFighterInsights&&root.BEFNFighterInsights.modelFor?root.BEFNFighterInsights.modelFor(f):null;
  const m=model(f,ins,extraFor(f));
  const pic=pictureFor(f,m);
  const h={...ctx,...newsFor(ctx),portrait:portraitHTML(f.name,pic)};
  dialog._paCtx={...ctx,f};
  dialog.querySelector("#fighter-dialog-content").innerHTML=shellHTML(f,m,h);
  const hero=dialog.querySelector(".befn-pa-hero");
  hero.classList.toggle("has-cutout",!!(pic&&pic.cut));
  hero.classList.toggle("no-pic",!pic);
  hero.dataset.paPicSrc=pic?pic.src:"";
  heroFlag(hero,f,m,pic);
  dialog.dataset.paTab="overview";
  layout(dialog);
  return m;
 }
 // Re-draw the parts that depend on data arriving later, and move fighter-insights' sections into the tabs.
 function layout(dialog,refreshHero){
  const pa=dialog&&dialog.querySelector(".befn-pa"),c=ctxFor(dialog);
  if(!pa||!c)return;
  const f=c.f;
  const ins=!f.basic&&root.BEFNFighterInsights&&root.BEFNFighterInsights.modelFor?root.BEFNFighterInsights.modelFor(f):null;
  const m=model(f,ins,extraFor(f));
  const h={...c,...newsFor(c)};
  // Hero: name column, side panel, picture (a cut-out may arrive after the first paint).
  const who=pa.querySelector("[data-pa-who]"),side=pa.querySelector("[data-pa-side]");
  const whoNew=whoHTML(m,h);
  if(who.dataset.paHtml!==whoNew){who.innerHTML=whoNew;who.dataset.paHtml=whoNew;}
  // The Honours cell keeps the credential rows fighter-credentials.js draws; only the title or rank row is redrawn.
  const status=pa.querySelector("[data-pa-status]"),statusNew=statusHTML(m);
  if(status&&status.dataset.paHtml!==statusNew){status.innerHTML=statusNew;status.dataset.paHtml=statusNew;}
  const sideNew=sideHTML(m);
  if(side.dataset.paHtml!==sideNew){side.innerHTML=sideNew;side.dataset.paHtml=sideNew;}
  const nextSlot=pa.querySelector("[data-pa-next]"),nextNew=nextHTML(m);
  if(nextSlot&&nextSlot.dataset.paHtml!==nextNew){nextSlot.innerHTML=nextNew;nextSlot.dataset.paHtml=nextNew;}
  const pic=pictureFor(f,m),hero=pa.querySelector(".befn-pa-hero");
  if(pic&&hero.dataset.paPicSrc!==pic.src){
   hero.dataset.paPicSrc=pic.src;hero.classList.toggle("has-cutout",pic.cut);hero.classList.remove("no-pic");
   pa.querySelector("[data-pa-pic]").innerHTML=portraitHTML(f.name,pic);
  }
  heroFlag(hero,f,m,pic);
  pa.dataset.paCrumb=m.crumb;pa.querySelector(".befn-pa-crumb").textContent=m.crumb;
  // Overview and the plain Fights list follow the model too.
  for(const [sel,html] of [['[data-pa-boxstats]',careerStatsHTML(m)],['[data-pa-action]',actionHTML(m)],['[data-pa-ov]',overviewHTML(m,h)],['[data-pa-ov-news]',overviewNewsHTML(h)],['[data-pa-build]',buildHTML(m)]]){
   const ov=pa.querySelector(sel);
   if(ov&&ov.dataset.paHtml!==html){ov.innerHTML=html;ov.dataset.paHtml=html;}
  }
  const np=pa.querySelector('[data-pa-panel="news"]');if(np.dataset.paHtml!==h.news){np.innerHTML=h.news;np.dataset.paHtml=h.news;}
  if(!m.ufc){const fp=pa.querySelector('[data-pa-panel="fights"]'),fNew=fightsPanelHTML(m,h);if(fp.dataset.paHtml!==fNew){fp.innerHTML=fNew;fp.dataset.paHtml=fNew;}}
  distribute(pa,m);
  absorb(dialog,m.about);
  if(root.BEFNFinishClips)root.BEFNFinishClips.decorate(dialog);
  if(root.BEFNKoClips)root.BEFNKoClips.decorateProfile(dialog);
  if(root.BEFNInstagram)root.BEFNInstagram.decorate(dialog,m);
  tabsVisible(pa);
  select(pa,dialog.dataset.paTab||"overview",false);
 }
 const DEEP={overview:"fights",fights:"fights",bonuses:"fights",ratings:"stats",stats:"stats",profile:"stats",titles:"stats",compare:"stats"};
 function distribute(pa,m){
  const ins=pa.querySelector(".befn-pa-src .befn-profile-insights");
  if(!ins||!ins.children.length)return;
  for(const slot of pa.querySelectorAll("[data-pa-deep]"))slot.replaceChildren();
  const about=[];
  for(const n of ins.querySelectorAll("[data-pa-about],.bsp-career-note")){about.push(n.textContent.trim());n.remove();}
  for(const sec of [...ins.querySelectorAll("[data-pro-section]")]){
   const k=sec.dataset.proSection;
   // Boxing and older roster profiles: the Overview already shows the ratings.
   if(!m.ufc&&k==="ratings")continue;
   // Credentials are shown as badges in the hero, so the older credentials block is not repeated.
   if(k==="profile")continue;
   let node=sec;
   if(k==="overview"){node=sec.querySelector(".bsp-latest");if(!node)continue;}
   if(m.ufc&&k==="ratings")node=driversOnly(sec);
   const slot=pa.querySelector('[data-pa-deep="'+DEEP[k]+'"]');
   if(slot&&node)slot.appendChild(node);
  }
  // Stats tab: the numbers first, then what drives each rating.
  const st=pa.querySelector('[data-pa-deep="stats"]'),dr=st&&st.querySelector(':scope>[data-pro-section="ratings"]');
  if(dr)st.appendChild(dr);
  mergeLatest(pa);
  // The career line inside the full UFC history ("verified to …") is staff text: it moves to About.
  for(const sum of pa.querySelectorAll(".befn-pa-body .bsp-history>summary")){
   const small=sum.querySelector("small");
   if(small&&/verified|on record/i.test(sum.textContent)){
    about.push(sum.textContent.replace(/\s+/g," ").trim());
    const n=sum.parentNode.querySelectorAll(":scope>ul>li").length;
    sum.innerHTML="Earlier UFC fights <small>"+n+(n===1?" fight":" fights")+"</small>";
   }
  }
  ins.replaceChildren();
  pa._paDeepAbout=about;
 }
 // UFC ratings on the Stats tab (owner, 28 Nov 2026): the bars are on the Overview already, so here each skill opens to
 // what drives it, and the method note sits behind "How the rating works". Results and Form have no drivers.
 function driversOnly(sec){
  const doc=sec.ownerDocument,out=doc.createElement("section");
  out.className="befn-pro-card befn-pa-drivers";out.dataset.proSection="ratings";
  let html="";
  for(const meter of sec.querySelectorAll(".befn-pro-meter")){
   const d=meter.querySelector(".befn-pro-drivers ul");if(!d)continue;
   const label=meter.querySelector(".befn-pro-meter-head span"),val=meter.querySelector(".befn-pro-meter-head b"),hint=meter.querySelector(".befn-pro-meter-hint");
   html+='<details class="befn-pa-driver"><summary><span>'+esc(label&&label.textContent)+'</span>'+(hint?'<small>'+esc(hint.textContent)+'</small>':'')+
    '<b>'+esc(val&&val.textContent)+'</b></summary><ul>'+d.innerHTML+'</ul></details>';
  }
  const note=sec.querySelector(".befn-pro-note");
  if(!html&&!note)return null;
  out.innerHTML=(html?'<header><h3>What drives each rating</h3></header>'+html:'')+
   (note?'<details class="befn-pa-how" data-pa-how><summary>How the rating works</summary><p>'+esc(note.textContent)+'</p></details>':'');
  return out;
 }
 // "Latest bout" (owner, 25 Nov 2026: it took a lot of space on desktop and repeated the first fight): its numbers
 // (sig. strikes, takedowns, control) go inside the first Recent fights row when that row is the same bout, and the
 // separate box is dropped. If the rows do not match (or are missing), the box stays as it was.
 function mergeLatest(pa){
  const box=pa.querySelector('[data-pa-deep="fights"] > .bsp-latest');
  if(!box)return;
  const first=pa.querySelector('[data-pa-deep="fights"] .befn-pro-fight-list > li');
  const main=first&&first.querySelector(".befn-pro-fight-main");
  const opp=s=>String(s||"").replace(/^\s*vs\.?\s+/i,"").replace(/\s+/g," ").trim().toLowerCase();
  const boxOpp=opp(box.querySelector(".bsp-latest-main strong")&&box.querySelector(".bsp-latest-main strong").textContent);
  const rowOpp=opp(main&&main.querySelector(".befn-v3-opponent")&&main.querySelector(".befn-v3-opponent").textContent);
  if(!main||!boxOpp||boxOpp!==rowOpp)return;
  const nums=box.querySelector(".bsp-latest-stats");
  if(nums){nums.classList.add("is-inline");main.appendChild(nums);}
  box.remove();
 }
 // Notes marked data-pa-about anywhere in the body (the amateur card adds one later) go to "About this profile".
 function absorb(dialog,base){
  const pa=dialog&&dialog.querySelector(".befn-pa");
  if(!pa)return;
  const extra=[];
  for(const n of pa.querySelectorAll(".befn-pa-body [data-pa-about]")){extra.push(n.textContent.trim());n.remove();}
  pa._paAmateurAbout=(pa._paAmateurAbout||[]).concat(extra);
  const list=pa.querySelector("[data-pa-about-list]");
  const lines=[...new Set([...(base||pa._paBaseAbout||[]),...(pa._paDeepAbout||[]),...pa._paAmateurAbout].filter(Boolean))];
  if(base)pa._paBaseAbout=base;
  const html=lines.map(a=>"<li>"+esc(a)+"</li>").join("");
  if(list&&list.dataset.paHtml!==html){list.innerHTML=html;list.dataset.paHtml=html;}
  const about=pa.querySelector(".befn-pa-about");if(about)about.hidden=!lines.length;
  tabsVisible(pa);
 }
 function tabsVisible(pa){
  let shown=0;
  for(const b of pa.querySelectorAll("[data-pa-tab]")){
   if(b.closest(".befn-pa-panel"))continue;
   const panel=pa.querySelector('[data-pa-panel="'+b.dataset.paTab+'"]');
   const has=b.dataset.paTab==="overview"||!!(panel&&[...panel.children].some(el=>el.children.length||el.textContent.trim()));
   b.hidden=!has;if(has)shown++;
  }
  // A lone Overview tab is not a choice: the bar is left out.
  const bar=pa.querySelector(".befn-pa-tabs");if(bar)bar.hidden=shown<2;
  const cur=pa.closest("dialog");
  if(cur&&pa.querySelector('[role="tab"][data-pa-tab="'+cur.dataset.paTab+'"]')?.hidden)select(pa,"overview",false);
 }
 function select(pa,tab,focus){
  const btn=pa.querySelector('[role="tab"][data-pa-tab="'+tab+'"]');
  if(!btn||btn.hidden)tab="overview";
  const dialog=pa.closest("dialog");if(dialog)dialog.dataset.paTab=tab;
  for(const b of pa.querySelectorAll('[role="tab"][data-pa-tab]')){
   const on=b.dataset.paTab===tab;b.setAttribute("aria-selected",String(on));b.tabIndex=on?0:-1;b.classList.toggle("is-on",on);
   if(on&&focus)b.focus({preventScroll:true});
  }
  for(const p of pa.querySelectorAll("[data-pa-panel]"))p.hidden=p.dataset.paPanel!==tab;
 }
 if(root.document){
  // Score chart hover: a guide line and the nearest fight's month and score. Touch works the same way (pointer events).
  const hist=e=>{
   const c=e.target.closest?.(".befn-pa-chart");
   if(!c)return;
   let data;try{data=JSON.parse(c.dataset.paChart||"[]");}catch{return}
   const box=c.getBoundingClientRect(),x=(e.clientX-box.left)/box.width*100;
   let best=data[0];for(const d of data)if(Math.abs(d[0]-x)<Math.abs(best[0]-x))best=d;
   const g=c.querySelector(".befn-pa-hguide"),tip=c.querySelector(".befn-pa-htip");
   g.hidden=tip.hidden=false;g.style.left=best[0]+"%";
   tip.textContent=best[2]+" · "+best[3]+(best[5]?" · "+best[5]:"")+(best[4]?"":" (not yet rated)");
   tip.style.left=Math.min(78,Math.max(22,+best[0]))+"%";
  };
  root.document.addEventListener("pointermove",hist);
  root.document.addEventListener("pointerdown",hist);
  root.document.addEventListener("pointerleave",e=>{const c=e.target.closest?.(".befn-pa-chart");if(c)c.querySelectorAll(".befn-pa-hguide,.befn-pa-htip").forEach(x=>x.hidden=true);},true);
  root.document.addEventListener("click",e=>{
   const b=e.target.closest&&e.target.closest("#fighterDialog [data-pa-tab]");
   if(!b)return;
   const pa=b.closest(".befn-pa");if(!pa)return;
   e.preventDefault();
   select(pa,b.dataset.paTab,b.getAttribute("role")!=="tab");
   const tabs=pa.querySelector(".befn-pa-tabs"),dialog=pa.closest("dialog");
   // Bring the tab bar to the top of the dialog when the reader was further down.
   if(tabs&&dialog&&tabs.getBoundingClientRect().top<dialog.getBoundingClientRect().top)tabs.scrollIntoView({block:"start"});
   // "How the rating works" on the Overview opens the note on the Stats tab.
   const how=b.hasAttribute("data-pa-open-how")&&pa.querySelector("[data-pa-how]");
   if(how){how.open=true;how.scrollIntoView({block:"nearest"});}
   // "All credentials" in the Honours list: the Credentials section on the Overview.
   const creds=b.hasAttribute("data-pa-open-creds")&&pa.querySelector("[data-befn-credentials]");
   if(creds)creds.scrollIntoView({block:"start"});
  });
  // "World title fights only" on a boxer's Fights tab.
  root.document.addEventListener("change",e=>{
   const cb=e.target.closest&&e.target.closest("#fighterDialog [data-pa-world-only]");
   if(!cb)return;
   const list=cb.closest(".befn-pa-career").querySelector(".befn-pa-fights");
   if(list)list.classList.toggle("is-world-only",cb.checked);
  });
  // Leaderboard placings need data/ufc-stats/leaderboards.json: an open profile redraws its tiles when it arrives.
  if(typeof root.addEventListener==="function")root.addEventListener("befn:boards",()=>{
   const d=root.document.querySelector("#fighterDialog[open]");if(d&&d.querySelector(".befn-pa"))layout(d);
  });
  root.document.addEventListener("keydown",e=>{
   const tab=e.target.closest&&e.target.closest('#fighterDialog .befn-pa-tabs [role="tab"]');
   if(!tab)return;
   const tabs=[...tab.parentNode.querySelectorAll('[role="tab"]:not([hidden])')],i=tabs.indexOf(tab);
   const next={ArrowRight:(i+1)%tabs.length,ArrowLeft:(i-1+tabs.length)%tabs.length,Home:0,End:tabs.length-1}[e.key];
   if(next===undefined)return;
   e.preventDefault();select(tab.closest(".befn-pa"),tabs[next].dataset.paTab,true);
  });
 }
 const api={careerFights,careerNumbers,worldTitleDivisions,ageOn,cmOf,careerStatsHTML,punchHTML,boxingStatusHTML,titleLines,titleEvent,statusHTML,slugOf,promoName,sportOfId,parseRecord,dateText,daysBetween,countdownText,dayDateText,nextHTML,dropInitials,pictureFor,fightsFor,nextFightFor,boxingBelts,basicProfile,idFor,model,shellHTML,
  render,layout,absorb,basicFor,load,select,_data:data};
 root.BEFNProfileA=api;
 if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
