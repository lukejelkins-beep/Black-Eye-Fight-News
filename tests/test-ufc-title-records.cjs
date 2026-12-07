/* UFC title reigns (owner, 4 Dec 2026: "include title reign in days held on the fighter profiles" and "more leaderboard
 * tables about days as champion, defences etc"): days held and defences in a profile's Honours lines, and the four title
 * record lists on the MMA Analysis page, from data/ufc-former-champions.json. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const PA=require("../assets/fighter-profile-a.js");
const FA=require("../assets/fight-analysis.js");
const doc=JSON.parse(fs.readFileSync("data/ufc-former-champions.json","utf8"));
const honours=entry=>PA.statusHTML({status:{type:"none",titles:PA.titleLines(entry,[],"")}});

test("Honours: each reign with its days and defences, one line each",()=>{
 const html=honours(doc.champions["cain-velasquez"]);
 assert.match(html,/won Oct 2010 · UFC 121 · 385 days<\/span><span class="befn-hon-win">won again Dec 2012 · UFC 155 · 896 days · 2 defences/);
 assert.doesNotMatch(html,/0 defences/,"no defences is not spelled out");
});

test("Honours: a reign held now counts its days to today; an unknown length shows none",()=>{
 const won=new Date(Date.now()-100*864e5).toISOString().slice(0,10);
 const now=honours({undisputed:[{division:"heavyweight",label:"Heavyweight",won,event:"UFC 999",days:3,defences:1,incumbent:true}]});
 assert.match(now,/· 100 days · 1 defence</);
 const unknown=honours({undisputed:[{division:"heavyweight",label:"Heavyweight",won:"1997-12-21",event:"UFC Japan",days:null,defences:0}]});
 assert.doesNotMatch(unknown,/days/);
});

test("title records: calendar days (two belts at once count once), defences, longest reign, reigns",()=>{
 const r=FA.titleRecords(doc,Date.parse("2026-12-04T12:00:00Z"),10);
 const nunes=r.days.find(x=>x.name==="Amanda Nunes");
 // 1,981 + 325 days at bantamweight, plus the featherweight days she held alone (Dec 2021 to Jul 2022), not + 1,634.
 assert.ok(nunes.days>2306&&nunes.days<2306+1634,String(nunes.days));
 assert.equal(r.defences[0].name,"Jon Jones");assert.equal(r.defences[0].defences,12);
 assert.equal(r.longest[0].name,"Anderson Silva");assert.equal(r.longest[0].days,2457);
 assert.equal(r.reigns[0].name,"Randy Couture");assert.equal(r.reigns[0].reigns,5);
 assert.ok(r.reigns.every(x=>x.reigns>1));
});

test("title records: a fighter the stats do not know is listed with no profile link",()=>{
 const d={champions:{},unmatched:[{name:"Old Champ",division:"light-heavyweight",won:"1997-12-21",days:700,defences:4,interim:false}]};
 const r=FA.titleRecords(d,Date.now(),10);
 assert.equal(r.days[0].slug,"");assert.equal(r.days[0].divisions[0],"Light Heavyweight");
 const html=FA.titleRecordsHTML({face:()=>""},r);
 assert.match(html,/<b>Old Champ<\/b>/);assert.doesNotMatch(html,/#fighter\/ufc--old/);
});

test("title records: names with a profile link to it",()=>{
 const r=FA.titleRecords(doc,Date.parse("2026-12-04T12:00:00Z"),10);
 assert.match(FA.titleRecordsHTML({face:()=>""},r),/<a href="#fighter\/ufc--anderson-silva">Anderson Silva<\/a>/);
});

test("title records: one tabbed section, top 5 shown, the rest folded",()=>{
 const r=FA.titleRecords(doc,Date.parse("2026-12-04T12:00:00Z"),10);
 const html=FA.titleRecordsHTML({face:()=>""},r);
 assert.match(html,/role="tablist"/);
 assert.equal((html.match(/data-tr-tab=/g)||[]).length,r.reigns.length?4:3);
 assert.equal((html.match(/data-tr-panel="\d" hidden/g)||[]).length,(r.reigns.length?4:3)-1);
 if(r.days.length>5)assert.match(html,/data-fold-btn="fa-tr-0"/);
});
