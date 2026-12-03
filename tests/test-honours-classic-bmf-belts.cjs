/* Honours belts (owner, 3 Dec 2026: "add these to fighters who won these belts (fighters who won belts prior to the new
 * design)"): a UFC title won before 19 Jan 2019, when the current belt was first awarded, shows the classic belt in its
 * own "Former UFC champion" row; the BMF title has its own row and picture for every fighter who has held it. */
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const PA=require("../assets/fighter-profile-a.js");
const read=p=>JSON.parse(fs.readFileSync(p,"utf8"));
const champs=read("data/ufc-former-champions.json").champions;
const fightsOf=slug=>{for(const d of ["fighters","departed"]){const p="data/ufc-stats/"+d+"/"+slug+".json";if(fs.existsSync(p))return read(p).fights;}return [];};
const rows=html=>[...html.matchAll(/<div class="befn-hon-row befn-hon-status ([^"]+)">/g)].map(m=>m[1]);
const former=slug=>PA.statusHTML({status:{type:"none",titles:PA.titleLines(champs[slug],fightsOf(slug),"")}});

test("a title won before 19 Jan 2019 shows the classic belt; later ones the current belt", () => {
 const hughes=former("matt-hughes");
 assert.deepEqual(rows(hughes),["is-former is-classic"]);
 assert.match(hughes,/ufc-belt-classic\.webp/);
 assert.doesNotMatch(hughes,/honours\/ufc-belt\.webp/);
 // Amanda Nunes: bantamweight 2016 and featherweight 2018 on the classic belt, bantamweight again 2022 on the new one.
 const nunes=former("amanda-nunes");
 assert.deepEqual(rows(nunes),["is-former is-classic","is-former"]);
 const [classic,legacy]=nunes.split('<div class="befn-hon-row befn-hon-status is-former">');
 assert.match(classic,/bantamweight.*won Jul 2016/is);assert.match(classic,/featherweight/i);
 assert.match(legacy,/bantamweight.*won again Jul 2022/is);assert.doesNotMatch(legacy,/featherweight/i);
 assert.match(legacy,/honours\/ufc-belt\.webp/);
});

test("the cut-off is the first award of the current belt, 19 Jan 2019", () => {
 const t={current:null,former:[{division:"flyweight",label:"Flyweight",wins:[{won:"2019-01-18",event:"X"},{won:"2019-01-19",event:"Y"}]}]};
 const html=PA.statusHTML({status:{type:"none",titles:t}});
 assert.deepEqual(rows(html),["is-former is-classic","is-former"]);
 assert.match(html.split("is-former\">")[1],/won again Jan 2019 · Y/);
});

test("BMF title: its own row with the BMF belt, current holder and defences", () => {
 const bmf=read("data/ufc-bmf-title.json");
 assert.equal(bmf.schema,1);
 assert.ok(bmf.fights.every(f=>fightsOf(f.winner).some(b=>b.outcome==="W"&&Math.abs(Date.parse(b.date)-Date.parse(f.date))<=2*864e5)),
  "every BMF win is a win in BEFN's own fight data");
 const html=PA.statusHTML({status:{type:"rank",rank:3,division:"Lightweight",bmf:{current:true,reigns:[{won:"2026-03-07",event:"UFC 326",defences:0}]}}});
 assert.deepEqual(rows(html),["is-bmf","is-rank"]);
 assert.match(html,/bmf-belt\.webp/);assert.match(html,/<b>BMF title<\/b><small><i>current<\/i> · won Mar 2026 · UFC 326<\/small>/);
 const past=PA.statusHTML({status:{type:"none",bmf:{current:false,reigns:[{won:"2024-04-13",event:"UFC 300",defences:1}]}}});
 assert.match(past,/won Apr 2024 · UFC 300 · 1 defence/);assert.doesNotMatch(past,/current/);
});
