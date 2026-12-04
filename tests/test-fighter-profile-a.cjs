/* Fighter profile design A "One profile" (owner, 2026-11-25): assets/fighter-profile-a.js with the shipped data.
 * No placeholders ("Not rated", "No … listed"), never "Unassessed", a plain "Back" label, a basic profile for other
 * MMA from results and upcoming cards, and the deep-link route that puts the sport's Fighters hub behind a profile. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const PA=require("../assets/fighter-profile-a.js");
const app=fs.readFileSync("assets/app-inline-2.js","utf8");
const combat=(()=>{const w={};vm.runInNewContext(fs.readFileSync("assets/app-inline-1.js","utf8"),{window:w});return w.COMBAT_DATA;})();
const data={results:read("data/results.json"),upcoming:read("data/upcoming-cards.json"),champions:combat.champions.boxing};
// The Kabayel tests below are about the code, not today's schedule: the schedule bot drops a card once it has been held
// (Kabayel vs Hysa, 28 Nov 2026, left data/upcoming-cards.json on 29 Nov and turned release readiness red), so they use
// this fixed copy of that card when the live file no longer has it.
if(!data.upcoming.events.some(e=>e.id==="kabayel-hysa-2026-11-28"))data.upcoming.events.push({id:"kabayel-hysa-2026-11-28",
 sport:"Boxing",date:"2026-11-28",title:"Kabayel vs Hysa",bouts:[{fighters:["Agit Kabayel","Nelson Hysa"],division:"Heavyweight",
 records:["27-0 (19 KOs)","25-0 (23 KOs)"]}]});
const PLACEHOLDERS=/Not rated|No credentials listed|No title history listed|No championship history listed|Unassessed|Fighter Scout|Recent results unavailable/;
const h={localImage:()=>"",portrait:"<div data-fighter-portrait></div>",src:"",news:"",newsOne:""};
const tick=()=>new Promise(r=>setImmediate(r));
function insights(fighters){
 const el={dataset:{},querySelector:()=>null,querySelectorAll:()=>[],addEventListener(){}};
 const document={...el,body:el,getElementById:()=>null,createElement:()=>({...el})};
 const window={COMBAT_DATA:{fighters,champions:combat.champions},BEFNPowerIndex:require("../assets/fighter-power-index.js"),
  addEventListener(){},dispatchEvent(){},location:{hash:""},BEFNStatsProfile:require("../assets/fighter-stats-profile.js"),
  BEFNUfcClassifier:{classify:s=>({label:s.category,score:null,eligible:false,version:2})}};
 const fetch=async url=>{const p=String(url).split("?")[0];return fs.existsSync(p)?{ok:true,json:async()=>read(p)}:{ok:false,json:async()=>null};};
 vm.runInNewContext(fs.readFileSync("assets/fighter-insights.js","utf8"),
  {window,document,fetch,console,URL,CustomEvent:class{},setTimeout:()=>0,clearTimeout(){},requestAnimationFrame:()=>0});
 return window.BEFNFighterInsights;
}

test("the back label is plain Back, never Fighter Scout or UFC stats",()=>{
 const html=PA.shellHTML({id:"x"},PA.model({id:"x",name:"A B",sport:"Boxing",record:"1-0",latest:[]},null,{...data,today:"2026-11-25"}),h);
 assert.match(html,/class="befn-pro-back befn-pa-back" data-close-fighter>← Back</);
 assert.doesNotMatch(app,/Fighter Scout|'← UFC stats'/);
});

test("boxing profiles hold no placeholder and no empty section",async()=>{
 const ins=insights(combat.fighters.map(f=>({...f})));
 for(let i=0;i<10;i++)await tick();
 const boxers=combat.fighters.filter(f=>f.sport==="Boxing");
 assert(boxers.length>50);
 for(const f of boxers){
  const src=ins.renderProfile(f);
  assert.doesNotMatch(src,PLACEHOLDERS,f.id+" fighter-insights section");
  const m=PA.model(f,ins.modelFor(f),{...data,today:"2026-11-25"});
  const html=PA.shellHTML(f,m,{...h,src});
  assert.doesNotMatch(html.replace(src,""),PLACEHOLDERS,f.id+" shell");
  for(const s of m.skills)assert(Number.isInteger(s.score),f.id+" rating without a value: "+s.label);
 }
 // Andres Cortes: Power has a value and is shown; the unrated four are left out.
 const cortes=combat.fighters.find(f=>f.id==="boxing-contenders--andres-cortes");
 const m=PA.model(cortes,ins.modelFor(cortes),{...data,today:"2026-11-25"});
 assert.deepEqual(m.skills.map(s=>s.label),["Power"]);
 assert.equal(m.record,"26–0");assert.equal(m.recordSmall,"13 KOs");
 assert(m.pills.some(p=>p.text==="Unbeaten"));
 assert.equal(m.recent[0].opponent,"Mark Magsayo","initials prefix dropped");
});

test("an older MMA roster fighter is never labelled Unassessed",async()=>{
 const ins=insights(combat.fighters.map(f=>({...f})));
 for(let i=0;i<10;i++)await tick();
 const legacy=combat.fighters.filter(f=>f.sport==="MMA");
 for(const f of legacy){
  const m=PA.model(f,ins.modelFor(f),{...data,today:"2026-11-25"});
  assert(!m.pills.some(p=>/Unassessed|Roster/.test(p.text)),f.id);
  assert.doesNotMatch(PA.shellHTML(f,m,h),PLACEHOLDERS,f.id);
 }
});

test("other MMA: a basic profile from results and cards, with only sourced fields",()=>{
 const f=PA.basicProfile("mma--vadim-nemkov",data,"2026-11-25");
 assert(f,"Vadim Nemkov is in data/results.json");
 assert.equal(f.promotion,"PFL");assert.equal(f.division,"Heavyweight");
 assert.match(f.record,/^20[–-]3/);assert.match(f.recordSource,/^https:\/\//);
 assert.equal(f.fights[0].opponent,"Sergei Bilostenniy");assert.equal(f.fights[0].outcome,"L");
 const m=PA.model(f,null,{...data,today:"2026-11-25"});
 assert.equal(m.crumb,"MMA · PFL · Heavyweight");assert.equal(m.eyebrow,"PFL · Heavyweight");
 assert.equal(m.rating,null);assert.deepEqual(m.skills,[]);
 const html=PA.shellHTML(f,m,h);
 assert.match(html,/<h2 data-profile-name>Vadim Nemkov<\/h2>/);
 // Nothing booked: no "Next fight" line at all (owner, 28 Nov 2026: cut the noise).
 assert.doesNotMatch(html,/Next fight/);
 // The Overview shows one latest fight; a single fight needs no Fights tab or "All fights" link.
 assert.match(html,/<h3>Latest fight<\/h3>/);assert.equal((html.match(/class="befn-pa-fight"/g)||[]).length,1);
 assert.doesNotMatch(html,/All fights/);
 assert.match(html,/About this profile/);assert.match(html,/from schedule\.fightmag\.com/);
 assert.doesNotMatch(html,PLACEHOLDERS);
 // Staff text sits only inside the closed About details, after the body.
 assert(html.indexOf("from schedule.fightmag.com")>html.indexOf('<details class="befn-pa-about">'));
 // UFC fights are left out of the other-MMA profile; unknown names have no profile.
 for(const r of data.results.results.filter(r=>r.sport==="MMA"&&/^ufc-/.test(r.eventId)).slice(0,20))
  assert.equal(PA.basicProfile("mma--"+PA.slugOf(r.fighters[0].name),data,"2026-11-25")?.fights.some(x=>x.promotion==="UFC")??false,false);
 assert.equal(PA.basicProfile("mma--nobody-at-all",data,"2026-11-25"),null);
 // Every other-MMA name on a results card opens a profile.
 const others=data.results.results.filter(r=>r.sport==="MMA"&&!/^ufc-/.test(r.eventId));
 assert(others.length>50);
 for(const r of others)for(const x of r.fighters)assert(PA.basicProfile(PA.idFor(x.name,"mma"),data,"2026-11-25"),x.name);
});

test("a boxing champion without a roster entry opens from the title tracker and cards",()=>{
 const f=PA.basicProfile("boxing--agit-kabayel",data,"2026-11-25");
 assert(f);const m=PA.model(f,null,{...data,today:"2026-11-25"});
 assert(m.pills.some(p=>p.text==="WBC champion"&&p.gold));
 assert.equal(m.next.opponent,"Nelson Hysa");
 assert.match(m.record,/^2[78]–0$/);   // 27–0 before his 28 Nov win over Hysa reached data/results.json, 28–0 after
});

test("next fight comes from upcoming cards on or after today, else not announced",()=>{
 const n=PA.nextFightFor("agit-kabayel","boxing",data.upcoming,"2026-11-25");
 assert.equal(n.date,"2026-11-28");assert.equal(n.days,3);
 assert.equal(PA.nextFightFor("agit-kabayel","boxing",data.upcoming,"2026-11-29"),null);
});

test("next-fight box: opponent, day and countdown, card; nothing when not booked",()=>{
 assert.equal(PA.daysBetween("2026-11-29","2026-12-05"),6);assert.equal(PA.daysBetween("2026-11-29","x"),null);
 assert.equal(PA.countdownText(0),"Today");assert.equal(PA.countdownText(1),"Tomorrow");
 assert.equal(PA.countdownText(6),"In 6 days");assert.equal(PA.countdownText(21),"In 3 weeks");
 assert.equal(PA.countdownText(62),"In 2 months");assert.equal(PA.countdownText(null),"");
 assert.equal(PA.dayDateText("2026-12-05"),"Sat 5 Dec 2026");
 const next={date:"2026-12-05",days:6,opponent:"Sharabutdin Magomedov",event:"UFC Fight Night: Adesanya vs Magomedov",promotion:"UFC",division:"Middleweight"};
 const html=PA.nextHTML({next});
 assert.match(html,/<section class="befn-pa-next" aria-label="Next fight">/);
 assert.match(html,/>vs Sharabutdin Magomedov</);assert.match(html,/Sat 5 Dec 2026 · In 6 days/);
 // The event title only repeats the matchup, so the box names the promotion instead.
 assert.match(html,/>UFC · Middleweight</);assert.doesNotMatch(html,/Reported/);
 const other=PA.nextHTML({next:{...next,opponent:"Someone Else",event:"UFC 335: Oliveira vs Lopes",division:"",reported:true}});
 assert.match(other,/>UFC 335: Oliveira vs Lopes</);assert.match(other,/Reported, not confirmed/);
 assert.equal(PA.nextHTML({next:null}),"");
});

test("deep links: the route puts the sport's Fighters hub behind a profile and closing lands there",()=>{
 assert.equal(PA.sportOfId("ufc--ilia-topuria"),"mma");
 assert.equal(PA.sportOfId("mma--vadim-nemkov"),"mma");
 assert.equal(PA.sportOfId("mma-contenders--x"),"mma");
 assert.equal(PA.sportOfId("boxing-contenders--andres-cortes"),"boxing");
 assert.equal(PA.sportOfId("boxing--agit-kabayel"),"boxing");
 const navAt=app.indexOf("function navigate(){"),nav=app.slice(navAt,app.indexOf("\ndocument.addEventListener('click'",navAt));
 // A fresh deep link: switch to the profile's sport, render its Fighters hub, then open the profile.
 assert.match(nav,/if\(location\.hash\.startsWith\('#fighter\/'\)\)\{const fid=/);
 assert.match(nav,/if\(pageShown&&main\.children\.length\)\{openFighter\(fid\);return;\}/);
 assert.match(nav,/window\.BEFNSport\.set\(sp\)/);
 assert.match(nav,/key='fighters';pageHash='#fighters';/);
 assert.doesNotMatch(nav,/key='leaderboards'/,"a UFC profile no longer swaps the page behind it");
 // Closing gives the address back to the page behind.
 assert.match(app,/location\.hash\.startsWith\('#fighter\/'\)&&\(!shownFighterId\|\|decodeURIComponent\(location\.hash\.slice\(9\)\)===shownFighterId\)\)history\.replaceState\(null,'',pageHash\|\|'#fighters'\)/,
 "closing resets the address only while it still names the closed profile (a profile opened in the same moment is kept)");
assert.match(app,/function openFighter\(id\)\{shownFighterId=id;/);
 // Data that loads later opens a profile the reader is still waiting for (the deep link or a click).
 assert.match(app,/PA\?\.basicFor\?\.\(id,retry\)/);
});

test("the KO/TKO count in Performance Highlights cannot contradict the fights",()=>{
 const js=fs.readFileSync("assets/fighter-insights.js","utf8");
 assert.match(js,/if\(b\.type==='count'&&\(m\.value<1\|\|m\.value!==countFromRecent\(v3,b\.id\)\)\)return \[\];/);
});

test("a UFC fighter with a Sherdog gym shows one 'Trains at' line, and nobody else gets a placeholder",()=>{
 // data/ufc-fighter-gyms.json (used with Sherdog's permission, 28 Nov 2026): where Sherdog lists the fighter as training now.
 const base=PA.model({id:"x",name:"Islam Makhachev",sport:"Boxing",record:"1-0",latest:[]},null,{...data,today:"2026-11-26"});
 const ufc={...base,ufc:true},other={...base,ufc:false};
 const keep=PA._data.gyms;
 try{
  PA._data.gyms={islammakhachev:["Eagles MMA","American Kickboxing Academy"],janedoe:["Some Gym"]};
  const withGym=PA.shellHTML({id:"x"},ufc,h);
  assert.match(withGym,/<p class="befn-pa-gym">Trains at: <b>Eagles MMA, American Kickboxing Academy<\/b><\/p>/);
  assert.equal((withGym.match(/befn-pa-gym/g)||[]).length,1);
  assert.doesNotMatch(PA.shellHTML({id:"x"},other,h),/befn-pa-gym/,"only UFC profiles show the line");
  assert.doesNotMatch(PA.shellHTML({id:"x"},{...ufc,name:"Nobody Listed"},h),/befn-pa-gym|Trains at/,"no entry: no line, no placeholder");
  PA._data.gyms=null;
  assert.doesNotMatch(PA.shellHTML({id:"x"},ufc,h),/befn-pa-gym/,"data not loaded: no line");
  PA._data.gyms={islammakhachev:["<b>x</b>"]};
  assert.doesNotMatch(PA.shellHTML({id:"x"},ufc,h),/<b>x<\/b>/,"gym names are escaped");
 }finally{PA._data.gyms=keep;}
});

test("the saved gym file is keyed by folded name and every entry is a non-empty list of names",()=>{
 const g=read("data/ufc-fighter-gyms.json");
 assert.equal(g.schema,1);
 assert.ok(Object.keys(g.fighters).length>500);
 for(const [k,v] of Object.entries(g.fighters)){
  assert.match(k,/^[a-z0-9]+$/);
  assert.ok(Array.isArray(v)&&v.length&&v.every(x=>typeof x==="string"&&x.trim()),k);
 }
});

test("last-five tiles keep KO and TKO apart; an unclassified stoppage stays KO/TKO",()=>{
 const m=PA.model({id:"x",name:"A B",sport:"Boxing",record:"3-1",latest:[]},null,{...data,today:"2026-11-25"});
 m.form=["W","L","W","W"];m.formMethods=["KO · R1 2:10","TKO · R3 3:01","KO/TKO · R2 4:58","KO (punch)"];
 const html=PA.shellHTML({id:"x"},m,h);
 const tiles=[...html.matchAll(/class="befn-pa-tile is-[a-z]+(?: is-wrap)?">(.*?)<\/span>/g)].map(x=>x[1].replace("<wbr>",""));
 assert.equal((html.match(/is-wrap">KO\/<wbr>TKO</g)||[]).length,2,"only the lumped label may wrap, after the slash");
 assert.deepEqual(tiles,["KO","TKO","KO/TKO","KO/TKO"],"only the stats build's own KO or TKO wording is split");
 assert.match(html,/Win by KO, Loss by TKO, Win by KO or TKO, Win by KO or TKO/);
});

test("UFC Honours: the belt picture for a champion, a rank square otherwise, and no pills in the hero",()=>{
 // Owner, 30 Nov 2026: option C "Honours board" with the belt and medal pictures ("Yep i like it").
 const ins={ufc:true,division:"Women's Bantamweight",recent:[],keyNumbers:[],skills:[],about:[],rating:null,formLabel:"",
  pills:[{text:"Champion",gold:true},{text:"Age 36"}]};
 const f={id:"ufc--kh",name:"Kayla Harrison",sport:"MMA",record:"20-1",latest:[]};
 const champ=PA.model(f,ins,{...data,today:"2026-11-30"});
 assert.deepEqual(champ.pills,[]);
 assert.equal(champ.status.type,"champion");
 assert.deepEqual(champ.meta,["Age 36"]);
 const html=PA.shellHTML(f,champ,{...h,belts:'<div class="befn-title-belts"></div>'});
 assert.match(html,/data-pa-honours/);
 assert.match(html,/<img src="assets\/img\/honours\/ufc-belt.webp" alt="UFC championship belt"/);
 assert.match(html,/<b>UFC champion<\/b><small>Women’s bantamweight · <i>current<\/i>/);
 assert.doesNotMatch(html,/befn-pa-pill|befn-title-belts/,"the title is not repeated as a pill");
 assert.match(html,/<p class="befn-pa-meta">Age 36<\/p>/);
 const ranked=PA.model(f,{...ins,pills:[{text:"UFC #1 Women's Flyweight",gold:true},{text:"Title contender",stage:"title"},{text:"Age 38"}]},{...data,today:"2026-11-30"});
 assert.equal(ranked.status.rank,1);
 const rh=PA.shellHTML(f,ranked,h);
 assert.match(rh,/befn-hon-mark is-rank" aria-hidden="true">#1</);
 assert.match(rh,/<b>Title contender<\/b>/);
 assert.doesNotMatch(rh,/ufc-belt\.webp/);
 assert.deepEqual(ranked.meta,["Age 38"],"the contender stage is said once, in the rank row");
 const unranked=PA.model(f,{...ins,pills:[{text:"Prospect",stage:"prospect"},{text:"Age 24"}]},{...data,today:"2026-11-30"});
 assert.equal(unranked.status,null);
 assert.deepEqual(unranked.meta,["Prospect","Age 24"]);
 // Boxing keeps its title pills: the belt picture is the UFC belt.
 const boxer=PA.model({id:"b",name:"A B",sport:"Boxing",record:"1-0",latest:[]},null,{...data,today:"2026-11-30"});
 assert.equal(boxer.status,null);
});

test("a retired fighter's profile leads with the career peak and its place then, never today's place",()=>{
 // Owner, 30 Nov 2026: "create befn, striking, grappling etc ratings for all retired fighters and give them the career highs".
 const history={points:[["2006-01-01",80,1,"W",0,"A"],["2007-06-01",88,1,"W",1,"B"],["2009-03-01",75,1,"L",1,"C"]],peak:["2007-06-01",88]};
 const rating={value:75,pool:"men",provisional:false,retired:true,asOfFight:"2009-03-01",divRank:1,divOf:40,history,
  parts:{base:70,age:0,height:0,total:75},fights:6};
 const ins={ufc:true,division:"Welterweight",recent:[],keyNumbers:[],about:[],formLabel:"",pills:[],rating,
  skills:[{label:"Striking",score:80,percentile:false}],
  careerHighs:{score:[88,"2007-06-01"],striking:[95.25,"2007-06-01"],grappling:[60,"2009-03-01"],rank:[2,320,"2007-06-01"]},
  atPeak:{date:"2007-06-01",results:91,striking:95.25,wrestling:70,grappling:55,rank:2,rankOf:320}};
 const f={id:"ufc--old-champ",name:"Old Champ",sport:"MMA",record:"12-3",latest:[]};
 const m=PA.model(f,ins,{...data,today:"2026-11-30"});
 const html=PA.shellHTML(f,m,h);
 // Owner, 2 Dec 2026: the headline is the career peak. Owner, 3 Dec 2026: the peak only, with the place it gave then
 // ("rather than have their scores at retirement"); the percentiles are the peak night's.
 assert.match(html,/BEFN career peak<\/span><div class="befn-pa-scoreline"><strong class="befn-v3-score">88\.0/);
 assert.match(html,/Reached Jun 2007/);
 assert.doesNotMatch(html,/At last UFC fight/);
 assert.match(html,/#2 of 320 rated UFC men then/);
 assert.match(html,/Percentiles <small>at their peak, Jun 2007, better than this many in 100 rated UFC men then/);
 // No career high on file: the score after the last UFC fight stays the headline.
 const noHigh=PA.shellHTML(f,PA.model(f,{...ins,careerHighs:{...ins.careerHighs,score:null}},{...data,today:"2026-11-30"}),h);
 assert.match(noHigh,/BEFN score at last UFC fight/);
 assert.match(noHigh,/After Mar 2009/);
 assert.doesNotMatch(html,/#1 of 40/,"no place in today's division");
 assert.doesNotMatch(html,/How the rating is built|moves without a fight/,"nothing about weekly re-measuring");
 assert.match(html,/<h3>Career highs/);
 assert.match(html,/<span>Best rank<\/span><b>#2 of 320<\/b>/);
 assert.match(html,/<span>Striking<\/span><b>95<\/b><small>Jun 2007<\/small>/);
 // Without an atPeak on file the percentiles say they are from the last UFC fight, as before.
 const noPeak=PA.shellHTML(f,PA.model(f,{...ins,atPeak:null},{...data,today:"2026-11-30"}),h);
 assert.match(noPeak,/at their last UFC fight, better than this many in 100 rated UFC men then/);
 assert.match(html,/Final 75\.0/);
 const active=PA.shellHTML(f,PA.model(f,{...ins,rating:{...rating,retired:false},careerHighs:null},{...data,today:"2026-11-30"}),h);
 assert.doesNotMatch(active,/Career highs|at last UFC fight/,"active fighters are unchanged");
});

test("a single eligible archive score is shown even without a current rating",()=>{
 const f={id:"ufc--archive-fighter",name:"Archive Fighter",sport:"MMA",record:"3-0",latest:[]};
 const ratingHistory={basis:"ufc-archive",points:[["2002-03-22",72,1,"W",0,"Opponent"]],peak:["2002-03-22",72]};
 const ins={ufc:true,recent:[],keyNumbers:[],about:[],pills:[],skills:[],ratingHistory};
 const html=PA.shellHTML(f,PA.model(f,ins,{...data,today:"2026-12-04"}),h);
 assert.match(html,/BEFN score after each UFC fight/);
 assert.match(html,/Last fight 72\.0/);
 assert.match(html,/Mar 2002: 72\.0, W vs Opponent/);
});
