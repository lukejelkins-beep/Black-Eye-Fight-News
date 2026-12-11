/* Boxer profiles like the UFC ones (owner, 10 Dec 2026): data/boxing/careers/<slug>.json drawn by fighter-profile-a.js.
 * Every pro bout, newest first, the record and KOs from the bouts, world titles from the notes (regular and interim
 * belts left out), each bout's certification status, and CompuBox round by round when a punch-stats file exists. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const PA=require("../assets/fighter-profile-a.js");
const combat=(()=>{const w={};vm.runInNewContext(fs.readFileSync("assets/app-inline-1.js","utf8"),{window:w});return w.COMBAT_DATA;})();
const index=read("data/boxing/careers/index.json");
const career=s=>read("data/boxing/careers/"+s+".json");
const base={results:read("data/results.json"),upcoming:{events:[]},champions:combat.champions.boxing,today:"2026-12-10"};
const h={localImage:()=>"",portrait:"",src:"",news:"",newsOne:""};
const basic=s=>PA.basicProfile("boxing--"+s,{...base,careerIndex:index.boxers},"2026-12-10");

test("every career file follows from its bouts",()=>{
 for(const [slug,row] of Object.entries(index.boxers)){
  const c=career(slug);
  assert.equal(c.slug,slug);
  const w=c.bouts.filter(b=>b.result==="W").length,l=c.bouts.filter(b=>b.result==="L").length;
  assert.equal(c.record.w,w);assert.equal(c.record.l,l);
  assert.equal(c.bouts.at(-1).recordAfter.replace(/\s*\(.*\)$/,"").split("-").slice(0,2).join("-"),w+"-"+l,slug);
  assert.ok(c.bouts.every((b,i)=>b.no===i+1),slug);
  assert.ok(c.bouts.every(b=>["certified","conflict","single-source","official-unchecked"].includes(b.sources.status)),slug);
  // Nothing is called certified unless an official page was read and agreed.
  assert.equal(c.certification.certified,c.bouts.filter(b=>b.sources.status==="certified").length);
  assert.match(c.source.url,/^https:\/\/en\.wikipedia\.org\/wiki\//);
 }
});

test("Inoue: full record, four-division honours, career numbers",()=>{
 const f=basic("naoya-inoue");
 assert.ok(f,"a career makes a profile even before results load");
 const m=PA.model(f,null,{...base,career:career("naoya-inoue")});
 assert.equal(m.record,"33–0");assert.equal(m.recordSmall,"27 KOs");
 assert.equal(m.fights.length,33);
 assert.equal(m.fights[0].opponent,"Junto Nakatani");assert.equal(m.fights.at(-1).opponent,"Crison Omayao");
 assert.deepEqual(m.form,["W","W","W","W","W"]);
 assert.ok(m.meta.includes("Age 33")&&m.meta.includes("Orthodox")&&m.meta.includes("165 cm tall"),m.meta.join("|"));
 const divs=PA.worldTitleDivisions(m.career).map(d=>d.division);
 assert.deepEqual(divs,["light flyweight","super flyweight","bantamweight","super bantamweight"]);
 const html=PA.shellHTML({id:"boxing--naoya-inoue"},m,h);
 assert.match(html,/Undisputed champion/);assert.match(html,/World champion in 4 divisions/);
 assert.match(html,/Rounds boxed/);assert.match(html,/World title fights only/);assert.doesNotMatch(html,/<a\s+href=/);
 assert.doesNotMatch(html,/Not rated|undefined|NaN/);
});

test("Canelo: losses and draws, a regular belt is not a world title",()=>{
 const m=PA.model(basic("canelo-alvarez"),null,{...base,career:career("canelo-alvarez")});
 assert.equal(m.record,"64–3–2");
 const n=PA.careerNumbers(m.career);
 assert.equal(n.ko,39);assert.equal(n.bouts,69);
 // Rocky Fielding (2018) was for the WBA (Regular) belt: not a world title here.
 const fielding=m.career.bouts.find(b=>b.opponent==="Rocky Fielding");
 assert.deepEqual(fielding.titles,[]);
 // Bivol (2022) was a world title fight he lost.
 assert.equal(m.career.bouts.find(b=>b.opponent==="Dmitry Bivol").titles[0].kind,"for");
});

test("punch stats: round by round from a CompuBox file",()=>{
 const punch={boxer:"David Benavidez",bouts:[{date:"2026-12-05",opponent:"Michał Cieślak",compubox:{method:"TKO",roundsFought:2},
  boxer:{rounds:[{round:1,total:{landed:9,thrown:38},jabs:{landed:2,thrown:20},power:{landed:7,thrown:18}},{round:2,total:{landed:19,thrown:51},jabs:{landed:7,thrown:25},power:{landed:12,thrown:26}}],
   fight:{total:{landed:28,thrown:89},jabs:{landed:9,thrown:45},power:{landed:19,thrown:44}}},
  opponentStats:{rounds:[{round:1,total:{landed:12,thrown:53}},{round:2,total:{landed:10,thrown:49}}],fight:{total:{landed:22,thrown:102}}},
  source:{url:"https://example.org/report"}}]};
 const m=PA.model(basic("david-benavidez"),null,{...base,career:career("david-benavidez"),punch});
 const html=PA.careerStatsHTML(m);
 assert.match(html,/Punch stats/);assert.match(html,/<b>9<\/b><small>\/38<\/small>/);assert.match(html,/31%/);
 // No file: no section.
 assert.doesNotMatch(PA.careerStatsHTML({...m,punch:null}),/Punch stats/);
});

test("heights and reaches convert only when readable",()=>{
 assert.equal(PA.cmOf("5 ft 7+1/2 in"),"171 cm");assert.equal(PA.cmOf("78 in"),"198 cm");assert.equal(PA.cmOf("about 6 ft"),null);
 assert.equal(PA.ageOn("1993-04-10","2026-04-09"),32);assert.equal(PA.ageOn("1993-04-10","2026-04-10"),33);
});

test("every CompuBox boxer is in the punch-stats index, so each opens a profile (owner, 11 Dec 2026)",()=>{
 const files=fs.readdirSync("data/boxing/punch-stats").filter(f=>f.endsWith(".json")).map(f=>f.slice(0,-5)).sort();
 const idx=read("data/boxing/punch-stats-index.json").boxers;
 assert.deepEqual(Object.keys(idx).sort(),files,"run scripts/build-punch-stats-index.py");
 const f=PA.basicProfile("boxing--aaron-pryor",{...base,careerIndex:index.boxers,punchIndex:idx},"2026-12-10");
 assert.ok(f&&f.name,"a boxer with only CompuBox counts still gets a profile");
});
