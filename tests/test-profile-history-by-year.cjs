/* Fights grouped by year and former-champion belts in Honours (owner, 1 Dec 2026).
 * assets/fighter-stats-profile.js: year groups, the year's W-L(-D), how a bout ended, the opponent's UFC record going in
 * (counted only from the opponent's own file, and only when that file can hold their whole UFC career).
 * assets/fighter-profile-a.js: title lines from data/ufc-former-champions.json, current title first, former belt without
 * the light sweep, above a ranking. Checked with the shipped data for Ilia Topuria, Alexander Volkanovski and
 * Islam Makhachev. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const SP=require("../assets/fighter-stats-profile.js");
const PA=require("../assets/fighter-profile-a.js");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const fighter=s=>read("data/ufc-stats/fighters/"+s+".json");
const champs=read("data/ufc-former-champions.json");

const bout=(boutId,date,outcome,extra)=>({boutId,date,outcome,opponent:"X",method:"dec",endRound:3,endTime:"5:00",...extra});

test("year groups: newest year first, newest fight first, with the year's record",()=>{
 const g=SP.yearGroups({fights:[bout("1","2023-03-01","W"),bout("2","2024-06-01","L"),bout("3","2024-01-10","W"),bout("4","2024-09-09","D"),bout("5","bad","W")]});
 assert.deepEqual(g.map(x=>x.year),["2024","2023"]);
 assert.deepEqual(g[0].fights.map(x=>x.boutId),["4","2","3"]);
 assert.equal(SP.tally(g[0]),"1–1–1");
 assert.equal(SP.tally(g[1]),"1–0");
 assert.equal(SP.tally({W:2,L:0,D:0,NC:1}),"2–0 · 1 NC");
 assert.deepEqual(SP.yearGroups({}),[]);
});

test("how a bout ended: round and time for a stoppage, rounds for a decision",()=>{
 assert.equal(SP.boutText({method:"ko",endRound:1,endTime:"2:27"}),"KO · R1 2:27");
 assert.equal(SP.boutText({method:"dec",methodDetail:"Unanimous",endRound:5,endTime:"5:00"}),"Decision (unanimous) · 5 rounds");
 assert.equal(SP.boutText({method:"draw",endRound:3}),"Draw · 3 rounds");
 assert.equal(SP.longDate("2025-06-29"),"29 Jun 2025");
});

test("opponent's record going in: only from their own file, never guessed",()=>{
 const me="me",fight={boutId:"9",date:"2024-05-01"};
 const opp={fights:[bout("9","2024-05-01","L",{opponentSlug:me}),bout("8","2023-01-01","W"),bout("7","2022-01-01","L"),bout("6","2021-01-01","NC"),bout("10","2025-01-01","W")]};
 assert.deepEqual(SP.recordThen(opp,fight,me),{W:1,L:1,D:0,NC:1,n:3});
 assert.equal(SP.recordThenText(SP.recordThen(opp,fight,me)),"UFC 1–1 (1 NC) going in");
 // The same bout dated a day apart in the other file still counts as this bout, not as an earlier fight.
 const shifted={fights:[bout("x","2024-04-30","L",{opponentSlug:me}),bout("8","2023-01-01","W")]};
 assert.equal(SP.recordThenText(SP.recordThen(shifted,fight,me)),"UFC 1–0 going in");
 // A debut says so.
 assert.equal(SP.recordThenText(SP.recordThen({fights:[bout("9","2024-05-01","L")]},fight,me)),"UFC debut");
 // The bout is not in their file: the two files disagree, so nothing is shown.
 assert.equal(SP.recordThen({fights:[bout("8","2023-01-01","W")]},fight,me),null);
 // A file that starts before 2002 may miss UFC fights from before November 2000: nothing is shown.
 assert.equal(SP.recordThen({fights:[bout("9","2024-05-01","L"),bout("1","2001-05-04","W")]},fight,me),null);
 assert.equal(SP.recordThen(null,fight,me),null);
 assert.equal(SP.recordThenText(null),"");
});

test("opponent records from the shipped files (Ilia Topuria's fights)",()=>{
 const ilia=fighter("ilia-topuria");
 const at=(opp,date)=>{const f=ilia.fights.find(x=>x.opponentSlug===opp&&x.date===date);return SP.recordThenText(SP.recordThen(fighter(opp),f,"ilia-topuria"));};
 // Volkanovski before UFC 298: his own file holds 13 UFC wins and 2 losses before 17 Feb 2024.
 const v=fighter("alexander-volkanovski").fights.filter(x=>x.date<"2024-02-17");
 assert.equal(at("alexander-volkanovski","2024-02-17"),"UFC "+v.filter(x=>x.outcome==="W").length+"–"+v.filter(x=>x.outcome==="L").length+" going in");
 assert.match(at("max-holloway","2024-10-26"),/^UFC \d+–\d+ going in$/);
});

test("title lines: one line per division, oldest first; the held division is split off as current",()=>{
 const entry={undisputed:[
  {division:"lightweight",label:"Lightweight",won:"2025-06-28",event:"UFC 317 Las Vegas, NV, US"},
  {division:"featherweight",label:"Featherweight",won:"2024-02-17",event:"UFC 298 Anaheim, CA, US"}],
  interim:[{division:"bantamweight",label:"Bantamweight",won:"2020-01-01",event:"UFC 1"}]};
 // The event comes from the fighter's own winning fight, even when the list dates the card a day earlier.
 const fights=[{date:"2025-06-29",event:"UFC 317: Topuria vs Oliveira",outcome:"W"},{date:"2024-02-17",event:"UFC 298: Volkanovski vs Topuria",outcome:"W"}];
 const t=PA.titleLines(entry,fights,"");
 assert.equal(t.current,null);
 assert.deepEqual(t.former.map(d=>[d.label,d.wins.map(w=>w.won+" "+w.event)]),
  [["Featherweight",["2024-02-17 UFC 298"]],["Lightweight",["2025-06-28 UFC 317"]]]);
 const c=PA.titleLines(entry,fights,"lightweight");
 assert.equal(c.current.label,"Lightweight");
 assert.deepEqual(c.former.map(d=>d.label),["Featherweight"]);
 // No fight dates it: a numbered event from the list, else no event at all (never the list's venue text).
 assert.equal(PA.titleEvent("2010-01-01","UFC 108 Las Vegas, NV, US",[]),"UFC 108");
 assert.equal(PA.titleEvent("2026-09-14","—",[]),"");
 assert.equal(PA.titleEvent("2023-03-04","UFC Fight Night Somewhere",[{date:"2023-03-05",event:"UFC Freedom 250",outcome:"W"}]),"UFC Freedom 250");
 // A loss on that date does not date a title win.
 assert.equal(PA.titleEvent("2023-03-04","",[{date:"2023-03-04",event:"UFC 285: X",outcome:"L"}]),"");
 assert.deepEqual(PA.titleLines(null,[],""),{current:null,former:[]});
});

test("Honours: current title first, former belt without the light sweep, then the ranking",()=>{
 const t={current:{label:"Welterweight",wins:[{won:"2025-11-15",event:"UFC 322"}]},
  former:[{label:"Lightweight",wins:[{won:"2022-10-22",event:"UFC 280"},{won:"2024-01-01",event:""}]}]};
 const champ=PA.statusHTML({status:{type:"champion",division:"Welterweight",titles:t}});
 assert.ok(champ.indexOf("UFC champion")<champ.indexOf("Former UFC champion"),"current title before the former one");
 assert.match(champ,/won Nov 2025 · UFC 322/);
 assert.match(champ,/Lightweight<\/span> <span><span class="befn-hon-win">won Oct 2022 · UFC 280<\/span> · <span class="befn-hon-win">from Jan 2024<\/span>/);
 const former=champ.slice(champ.indexOf("is-former"));
 assert.doesNotMatch(former,/is-shine/,"no light sweep on a former belt");
 assert.match(champ.slice(0,champ.indexOf("is-former")),/is-shine/,"the current belt keeps its sweep");
 const ranked=PA.statusHTML({status:{type:"rank",rank:1,division:"Lightweight",contender:false,titles:{current:null,former:t.former}}});
 assert.ok(ranked.indexOf("Former UFC champion")<ranked.indexOf("Ranked #1"),"former title above the ranking");
 assert.match(PA.statusHTML({status:{type:"none",titles:{current:null,former:t.former}}}),/^<div class="befn-hon-row befn-hon-status is-former">/);
 // Unchanged without title data.
 assert.equal(PA.statusHTML({status:{type:"champion",division:"Featherweight"}}),
  '<div class="befn-hon-row befn-hon-status is-champion"><span class="befn-hon-pic is-belt is-shine" style="--hon-mask:url(/assets/img/honours/ufc-belt.webp)"><img src="assets/img/honours/ufc-belt.webp" alt="UFC championship belt" width="84" height="54" decoding="async"></span><div class="befn-hon-text"><b>UFC champion</b><small>Featherweight · <i>current</i></small></div></div>');
});

test("shipped data: Topuria former in two divisions; Volkanovski and Makhachev as featherweight and welterweight holders",()=>{
 const lines=(slug,cur)=>{const s=fighter(slug);return PA.titleLines(champs.champions[slug],s.fights,cur?s.divisionSlug:"");};
 const ilia=lines("ilia-topuria",false);
 assert.equal(ilia.current,null);
 assert.deepEqual(ilia.former.map(d=>d.label+" "+d.wins.map(w=>w.won.slice(0,7)+" "+w.event).join()),["Featherweight 2024-02 UFC 298","Lightweight 2025-06 UFC 317"]);
 const volk=lines("alexander-volkanovski",true);
 assert.equal(volk.current.label,"Featherweight");
 assert.deepEqual(volk.current.wins.map(w=>w.event),["UFC 245","UFC 314"]);
 assert.equal(volk.former.length,0,"a former reign in the division held now is not a second belt");
 const islam=lines("islam-makhachev",true);
 assert.equal(islam.current.label,"Welterweight");
 assert.deepEqual(islam.former.map(d=>d.label),["Lightweight"]);
});
