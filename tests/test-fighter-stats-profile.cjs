/* Stage 4 profile sections (assets/fighter-stats-profile.js): reader-safe output and contracts. */
const assert=require("node:assert/strict");
const sp=require("../assets/fighter-stats-profile.js");
const fields=["sigLanded","sigAttempted","takedowns","knockdowns","controlSec"];
const own=(s,t,k,c)=>[s,s+5,t,k,c],opp=(s,t,k,c)=>[s,s+4,t,k,c];
const stats={
 slug:"test-fighter",name:"Test Fighter",division:"Welterweight",divisionSlug:"welterweight",roundFields:fields,
 windows:{
  career:{fights:3,W:2,L:1,D:0,NC:0,finishRate:.5,winsBy:{ko:1,sub:0,dec:1},judging:{roundsScored:6,roundsWon:4,roundWinRate:.6667},rates:{diffPm:.4}},
  last5:{fights:3,W:2,L:1,D:0,NC:0,statFights:3,winsBy:{ko:1,sub:0},rates:{slpm:4.2,strAcc:.51,kd15:.3,td15:1.2,tdDef:.8,ctrlShare:.2,
   target:{head:.6,body:.25,leg:.15},position:{distance:.7,clinch:.2,ground:.1},paceRetention:.9}},
  l12:{fights:0,rates:{}},
  l36:{fights:3,statFights:3,rates:{slpm:4.2,sapm:2.5,strAcc:.51,strDef:.6,td15:1.2,tdDef:.8,ctrlShare:.2,kd15:.3}}
 },
 fights:[
  {boutId:"9",date:"2026-08-01",opponent:"Alpha Bravo",outcome:"W",method:"dec",methodDetail:"Split",endRound:3,endTime:"5:00",event:"Polymarket UFC 999: A vs B",
   rounds:[[1,300,own(10,1,0,60),opp(8,0,0,0)],[2,300,own(12,0,1,0),opp(9,1,0,30)],[3,300,own(7,0,0,0),opp(11,0,0,0)]],
   scorecards:{judges:[{judge:"J One",rounds:[[1,10,9],[2,10,9],[3,9,10]],total:[29,28]}]}},
  {boutId:"8",date:"2026-03-01",opponent:"Charlie Delta",outcome:"L",method:"ko",endRound:1,endTime:"2:10",rounds:[]}
 ]
};
const divisions={schema:1,minFights:3,rateFields:["slpm","sapm","strAcc","strDef","td15","tdDef","ctrlShare","kd15"],
 divisions:{welterweight:{label:"Welterweight",fighters:24,rates:[3.9,3.4,.5,.55,1.4,.7,.19,.25]}}};

// Matching: by bout id, else by opponent and date within one day.
assert.equal(sp.findFight(stats,{boutId:"9"}).opponent,"Alpha Bravo");
assert.equal(sp.findFight(stats,{date:"2026-03-02",opponent:"Charlie  Delta"}).boutId,"8");
assert.equal(sp.findFight(stats,{date:"2026-03-05",opponent:"Charlie Delta"}),null,"never matches beyond one day");
assert.equal(sp.methodText(stats.fights[0]),"Decision (split)");
assert.equal(sp.methodText(stats.fights[1]),"KO · R1 2:10");
assert.equal(sp.methodText({...stats.fights[1],method:"tko"}),"TKO · R1 2:10");
assert.equal(sp.methodText({...stats.fights[1],method:"ko_tko"}),"KO/TKO · R1 2:10","an unclassified stoppage keeps the lumped label");

const glance=sp.glance(stats);
assert.match(glance,/2–1/);assert.match(glance,/50%/);
// Rounds won needs 27 scored judge-rounds (owner, 1 Dec 2026): 6 is too few, so the tile says so instead of a share.
assert.doesNotMatch(glance,/67%/);assert.match(glance,/Not enough judged fights \(6 scored rounds\)/);
const judged={...stats,windows:{...stats.windows,career:{...stats.windows.career,judging:{roundsScored:27,roundsWon:18,roundWinRate:.6667}}}};
assert.match(sp.glance(judged),/67%<\/strong><span>Rounds won on the cards/);
assert.match(sp.glance({...judged,departed:true}),/Strike difference per min/,"retired fighters show strike difference");
// A departed fighter names the years of a fully held UFC career; one who fought before UFC 28 keeps "since 2000" (9 Dec 2026).
assert.match(sp.glance({...stats,departed:true,ufcDebut:"2007-10-20",lastFight:"2021-06-12"}),/UFC record 2007–2021/);
assert.match(sp.glance({...stats,departed:true,ufcDebut:"2021-01-20",lastFight:"2021-06-12"}),/UFC record 2021</);
assert.match(sp.glance({...stats,departed:true,ufcDebut:null,lastFight:"2006-11-18"}),/UFC record since 2000/);
assert.match(glance,/Latest bout/);assert.match(glance,/<b>29–28<\/b> sig\. strikes/,"latest bout sums its rounds");

const detail=sp.fightDetail(stats,{boutId:"9"});
assert.match(detail,/R1/);assert.match(detail,/J One/);
assert.match(detail,/class="is-won">10–9/);assert.match(detail,/class="is-lost">9–10/,"fighter's score first");
assert.match(sp.fightDetail(stats,{boutId:"8"}),/not recorded/,"a fight without rounds says so");
assert.equal(sp.fightDetail(stats,{boutId:"404"}),"","unknown fights render nothing");

// Stats + Compare in one table (owner, 28 Nov 2026): each number beside the division average (last 36 months).
const solo=sp.statsPanel(stats);
assert.match(solo,/bsp-table is-solo/,"no division file: the fighter's numbers alone");
assert.doesNotMatch(solo,/average/);
const panel=sp.statsPanel(stats,null,divisions);
assert.match(panel,/aria-pressed="true">Last 5/);
assert.match(panel,/2–1 · 1 KO · 0 TKO · 0 sub/,"window record in the table head");
assert.doesNotMatch(panel,/KO\/TKO/,"no lumped count when every stoppage is classified");
assert.match(panel,/<span>Test<\/span><span>Welterweight<\/span>/,"columns: fighter, division");
assert.match(panel,/Sig\. strikes landed \/ min[^]*?4\.20<\/b><span class="bsp-row-avg">3\.90/,"last-5 number beside the 36-month average");
assert.match(panel,/is-better/);
assert.match(panel,/Welterweight average: 24 fighters with 3\+ UFC fights in the last 36 months/);
assert.match(panel,/Where strikes land/);assert.match(panel,/90%/);
assert.match(panel,/Strike defence[^]*?—<\/b><span class="bsp-row-avg">55%/,"a missing number stays —");
assert.doesNotMatch(panel,/Submission attempts/,"a row with neither number is left out");

const cmp=sp.compare(stats,divisions);
assert.match(cmp,/Welterweight average/);
assert.match(cmp,/is-own is-better[^]*?2\.50/,"lower absorbed strikes is marked better");
assert.equal(sp.compare({...stats,divisionSlug:"flyweight"},divisions),"","no average, no section");

const history=sp.history(stats,["9"]);
assert.match(history,/Full UFC history/);assert.doesNotMatch(history,/Alpha Bravo/,"rows already shown are skipped");

for(const html of [glance,detail,panel,cmp,history]){
 assert.doesNotMatch(html,/<a\s+href=/i,"no external or research links on reader sections");
 assert.doesNotMatch(html,/verification|source|review queue/i,"no research wording");
}
console.log("PASS fighter stats profile sections");
