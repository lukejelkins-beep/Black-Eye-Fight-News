// Totals boards and the Record book (owner, 30 Nov 2026): data/ufc-stats/totals.json, read by the Analysis boards.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const js=fs.readFileSync("assets/fighter-insights.js","utf8");
const block=js.slice(js.indexOf(" // UFC stats leaderboards (stage 5)"),js.indexOf(" function applyV3(f){"));
function sandbox(){
 const ctx={document:{querySelector:()=>null},fetch:()=>new Promise(()=>{}),
  escapeHTML:v=>String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"),
  norm:v=>String(v).toLowerCase().replace(/[^a-z0-9]/g,""),opponentPhoto:()=>"",ordinal:n=>n+"th",
  encodeURIComponent,Math,Number,String,Object,Array,formData:null,window:{},CustomEvent:class{}};
 return vm.runInNewContext(block+"\n({boardRows,boardValue,boardRowHTML,boardCardHTML,recordsHTML,totalsReady,state:boardState,"+
  "set:(d,t)=>{boardData=d;totalsData=t},how:howHTML,setAll:d=>{allData=shapeAll(d)},setEx:d=>{exChamps=new Map(Object.entries(d))},boardGridHTML,hub:()=>window.BEFNBoards})",ctx);
}
const data={schema:1,asOf:"2026-11-21",minFights:3,minCageSeconds:900,windows:{career:"UFC career",l12:"Last 12 months"},
 stats:[{id:"slpm",label:"Strikes landed/min",group:"Striking",unit:"rate",lowerIsBetter:false}],divisions:{lightweight:"Lightweight",welterweight:"Welterweight"},
 fighters:[["a-one","A One","lightweight",null,false],["b-two","B <Two>","welterweight",2,false],["c-three","C Three","lightweight",null,true]],
 rowFields:["fighter","statFights","slpm"],rows:{career:[],l12:[]},ratingFields:["fighter","overall","statFights"],ratings:[]};
const totals={schema:1,asOf:"2026-11-21",fighterCount:3,
 stats:[{id:"winsTotal",label:"UFC wins",group:"Results",unit:"count",basis:"fights"},
        {id:"controlTotal",label:"Control time",group:"Grappling",unit:"time",basis:"stat"}],
 rowFields:["fighter","fights","statFights","winsTotal","controlTotal"],
 rows:{career:[[0,12,9,8,3600],[1,20,5,8,8820],[2,4,4,0,61]],l12:[[0,2,2,1,0]]},
 facts:[{id:"control",big:"2h 27m",label:"in control of opponents",text:"{0} leads. Next: {1}, 1h 00m.",fighters:[1,0]},
        {id:"x",big:"1",label:"a",text:"{0}",fighters:[0]},{id:"y",big:"1",label:"b",text:"{0}",fighters:[0]},
        {id:"z",big:"1",label:"c",text:"{0}",fighters:[0]},{id:"w",big:"1",label:"d",text:"{0}",fighters:[2]}]};

test("a totals board counts everyone with the stat, breaks ties on fights and leaves zeros off",()=>{
 const api=sandbox();api.set(data,totals);
 Object.assign(api.state,{metric:"winsTotal",window:"career",division:"all"});
 const v=api.boardRows();
 assert.equal(v.isTotal,true);
 assert.deepEqual(v.rows.map(r=>[r.f,r.rank,r.n]),[[1,1,20],[0,2,12]],"8 wins each: more UFC fights first; n is every UFC fight; zero left off");
 api.state.metric="controlTotal";
 assert.deepEqual(api.boardRows().rows.map(r=>[r.f,r.n]),[[1,5],[0,9],[2,4]],"n is fights with full stats");
 api.state.division="lightweight";
 assert.deepEqual(api.boardRows().rows.map(r=>r.f),[0,2],"division filter applies");
});
test("totals follow the window and format counts and times",()=>{
 const api=sandbox();api.set(data,totals);
 Object.assign(api.state,{metric:"winsTotal",window:"l12",division:"all"});
 assert.deepEqual(api.boardRows().rows.map(r=>r.f),[0]);
 assert.equal(api.boardValue(3693,"count"),"3,693");
 assert.equal(api.boardValue(8820,"time"),"2h 27m");
 assert.equal(api.boardValue(2820,"time"),"47m");
 assert.equal(api.boardValue(3600,"time"),"1h 00m");
});
test("a totals card says what it counts, and a full-table row says how many fights",()=>{
 const api=sandbox();api.set(data,totals);
 Object.assign(api.state,{window:"career",division:"all"});
 assert.match(api.boardCardHTML("winsTotal",api.state,10),/is-total[\s\S]*Every UFC fight · \(n\) UFC fights/);
 assert.match(api.boardCardHTML("controlTotal",api.state,10),/Fights with full stats · \(n\) UFC fights with full stats[\s\S]*2h 27m/);
 assert.match(api.boardRowHTML({f:0,v:8,n:12,rank:1,basis:"fights"},"count"),/12 UFC fights ·/);
 assert.match(api.boardRowHTML({f:0,v:60,n:9,rank:1,basis:"stat"},"time"),/9 UFC fights with full stats/);
});
test("a totals file from another build is ignored rather than shown against the wrong names",()=>{
 const api=sandbox();
 api.set(data,{...totals,asOf:"2026-11-14"});
 assert.equal(api.totalsReady(),false);
 Object.assign(api.state,{metric:"winsTotal",window:"career",division:"all"});
 assert.notEqual(api.boardRows().isTotal,true);
 assert.equal(api.recordsHTML(api.state),"");
 api.set(data,{...totals,fighterCount:4});
 assert.equal(api.totalsReady(),false);
});
test("the record book links fighters, escapes names, shows only for all divisions and folds after two on phones",()=>{
 const api=sandbox();api.set(data,totals);
 api.state.recordsOpen=false;
 const html=api.recordsHTML({division:"all"});
 assert.match(html,/<strong>2h 27m<\/strong><span>in control of opponents<\/span><p><a href="#fighter\/ufc--b-two">B &lt;Two&gt;<\/a> leads\. Next: <a href="#fighter\/ufc--a-one">A One<\/a>, 1h 00m\.<\/p>/);
 // 5 facts: two on a phone, four on wider screens (owner, 1 Dec 2026, desktop option 3); each count in its own span.
 assert.match(html,/class="befn-records-more has-wide" data-records-more aria-expanded="false"><span class="is-phone">3 more records<\/span><span class="is-wide">1 more record<\/span></);
 assert.match(html,/<h3 id="befn-records-h">Record book<\/h3><\/div>/); // no scope line under the title (owner, 1 Dec 2026)
 assert.equal(api.recordsHTML({division:"lightweight"}),"","division pages have no roster-wide facts");
 api.set(data,{...totals,facts:[{id:"bad",big:"1",label:"x",text:"{0}",fighters:[9]}]});
 assert.equal(api.recordsHTML({division:"all"}),"","a fact naming an unknown fighter is dropped");
});
test("the page loads totals only for the Analysis boards, and the phone fold is CSS",()=>{
 assert.match(block,/fetch\("data\/ufc-stats\/totals\.json"\)/);
 assert.match(block,/loadTotals\(\);\s*if\(!boardData\)/);
 assert.doesNotMatch(block.slice(block.indexOf("window.BEFNBoards={")),/loadTotals/,"the hub never asks for totals");
 const css=fs.readFileSync("assets/ufc-stat-leaderboards.css","utf8");
 // Owner, 1 Dec 2026: two facts on a phone, then "N more records".
 assert.match(css,/\.befn-records:not\(\.is-open\) \.befn-record:nth-child\(n\+3\)\{display:none\}/);
});

// All-time (owner, 30 Nov 2026: every UFC fighter since UFC 28): data/ufc-stats/alltime.json.
const alltime={schema:1,asOf:"2026-11-21",from:"2000-11-17",minFights:3,minCageSeconds:900,
 fighterFields:["slug","name","divisionSlug","active"],
 fighters:[["a-one","A One","lightweight",true],["gone-legend","Gone Legend","welterweight",false]],
 divisions:{lightweight:"Lightweight",welterweight:"Welterweight"},
 rowFields:["fighter","statFights","slpm"],rows:[[0,9,4.1],[1,22,5.5]],
 totalStats:[{id:"winsTotal",label:"UFC wins",group:"Results",unit:"count",basis:"fights"}],
 totalFields:["fighter","fights","statFights","winsTotal"],totals:[[0,12,9,8],[1,22,22,19]],
 facts:[{id:"w",big:"19",label:"UFC wins",text:"{0} leads every UFC fighter since 2000. Next: {1}, 8.",fighters:[1,0]}]};
test("All-time boards read every fighter's career and link every fighter, including those who have left the UFC",()=>{
 const api=sandbox();api.set(data,totals);api.setAll(alltime);
 Object.assign(api.state,{scope:"alltime",metric:"winsTotal",window:"l12",division:"all"});
 const v=api.boardRows();
 assert.deepEqual(v.rows.map(r=>[r.f,r.v]),[[1,19],[0,8]],"career rows whatever window was pressed");
 api.state.metric="slpm";
 assert.deepEqual(api.boardRows().rows.map(r=>r.f),[1,0]);
 // The stats build writes a profile (data/ufc-stats/departed/) for every fighter in alltime.json.
 const html=api.boardRowHTML({f:1,v:5.5,n:22,rank:1},"rate");
 assert.match(html,/<a href="#fighter\/ufc--gone-legend">Gone Legend<\/a>/);
 assert.match(api.boardRowHTML({f:0,v:4.1,n:9,rank:2},"rate"),/href="#fighter\/ufc--a-one"/);
 const rec=api.recordsHTML({division:"all"});
 assert.doesNotMatch(rec,/Every UFC fighter since November 2000/);
 assert.match(rec,/<a href="#fighter\/ufc--gone-legend">Gone Legend<\/a> leads every UFC fighter since 2000/);
 api.set(data,{...totals,facts:[{id:"x",big:"1",label:"x",text:"{0}",fighters:[1]}]});
 api.state.scope="active";
 assert.doesNotMatch(api.recordsHTML({division:"all"}),/befn-name-plain/,"active fighters link as before");
});
test("All-time leaves out the ratings, and the hub always shows the active roster",()=>{
 const api=sandbox();api.set({...data,ratings:[[0,70,3]],ratingFields:["fighter","overall","statFights"]},totals);api.setAll(alltime);
 Object.assign(api.state,{scope:"alltime",window:"career",division:"all",ratingWindow:"career"});
 const grid=api.boardGridHTML(api.state);
 assert.doesNotMatch(grid,/<h3>Ratings<\/h3>/);
 assert.match(grid,/<h3>Totals<\/h3><span>UFC careers since November 2000/);
 assert.match(grid,/Gone Legend/);
 const hub=api.hub().cards("welterweight",["slpm"],5);
 assert.doesNotMatch(hub,/Gone Legend/,"the hub is never switched to all-time");
 assert.equal(api.state.scope,"alltime","and the page keeps its choice");
});
test("current and former UFC champions carry a small belt picture; everyone else does not",()=>{
 const api=sandbox();api.set({...data,fighters:[["a-one","A One","lightweight",null,true],["b-two","B <Two>","welterweight",2,false],["c-three","C Three","lightweight",null,false]]},totals);
 api.setEx({"a-one":{undisputed:[{division:"lightweight",label:"Lightweight",won:"2020-01-01"},{division:"welterweight",label:"Welterweight",won:"2016-01-01"}]},
  "b-two":{undisputed:[{label:"Middleweight",won:"2017-11-04"},{label:"Welterweight",won:"2006-11-18"},{label:"Welterweight",won:"2008-04-19"}]}});
 const row=api.boardRowHTML({f:1,v:8,n:12,rank:1,basis:"fights"},"count");
 assert.match(row,/<img class="befn-ex-champ" src="assets\/img\/honours\/ufc-belt.webp"[^>]*title="Former UFC champion · Welterweight 2006, 2008 · Middleweight 2017"/);
 // Owner, 1 Dec 2026: current champions get the belt too, in place of the Champion tag.
 const champ=api.boardRowHTML({f:0,v:8,n:12,rank:1,basis:"fights"},"count");
 assert.match(champ,/<img class="befn-ex-champ is-now"[^>]*title="UFC champion · Lightweight · Former champion · Welterweight 2016"/);
 assert.doesNotMatch(champ,/befn-board-tag is-champ|>Champion</);
 assert.doesNotMatch(api.boardRowHTML({f:2,v:8,n:12,rank:1,basis:"fights"},"count"),/befn-ex-champ/,"never a champion");
 Object.assign(api.state,{metric:"winsTotal",window:"career",division:"all"});
 assert.match(api.boardCardHTML("winsTotal",{window:"career",division:"all"},5),/B &lt;Two&gt;<\/a> <img class="befn-ex-champ"/,"top-10 cards too");
});
test("All-time boards mark a fighter no longer active with the year of their last UFC fight",()=>{
 const api=sandbox();api.set(data,totals);
 api.setAll({...alltime,fighterFields:[...alltime.fighterFields,"lastYear"],
  fighters:[["a-one","A One","lightweight",true,2026],["gone-legend","Gone Legend","welterweight",false,2016]]});
 Object.assign(api.state,{scope:"alltime",metric:"slpm",window:"career",division:"all"});
 assert.match(api.boardRowHTML({f:1,v:5.5,n:22,rank:1},"rate"),/Gone Legend<\/a> <span class="befn-retired" title="Last UFC fight in 2016">\(r\. 2016\)<\/span>/);
 assert.doesNotMatch(api.boardRowHTML({f:0,v:4.1,n:9,rank:2},"rate"),/befn-retired/,"active fighters carry no mark");
 assert.match(api.recordsHTML({division:"all"}),/Gone Legend<\/a> <span class="befn-retired"[^>]*>\(r\. 2016\)<\/span> leads/);
 assert.match(api.boardCardHTML("slpm",{scope:"alltime",window:"career",division:"all"},5),/Gone Legend<\/a><span class="befn-bc-n"[^>]*>\(22\)<\/span> <span class="befn-retired"[^>]*>\(r\. 2016\)/,"top-10 cards too");
 api.state.scope="active";
 assert.doesNotMatch(api.boardRowHTML({f:0,v:8,n:12,rank:1,basis:"fights"},"count"),/befn-retired/,"active boards are unchanged");
});

test("All-time career highs: their own group, the year of the high beside the name, never in the active view",()=>{
 const api=sandbox();api.set(data,totals);
 const withHighs={...alltime,totalStats:[...alltime.totalStats,{id:"scoreHigh",label:"Peak BEFN score",group:"Career highs",unit:"chance",basis:"high"}],
  totalFields:[...alltime.totalFields,"scoreHigh","scoreHighYear"],totals:[[0,12,9,8,71.5,2025],[1,22,22,19,95.3,2017]]};
 api.setAll(withHighs);
 Object.assign(api.state,{scope:"alltime",metric:"scoreHigh",window:"l12",division:"all",ratingWindow:"career"});
 const v=api.boardRows();
 assert.deepEqual(v.rows.map(r=>[r.f,r.v,r.n]),[[1,95.3,2017],[0,71.5,2025]],"n is the year of the high");
 assert.match(api.boardRowHTML({f:1,v:95.3,n:2017,rank:1,basis:"high"},"chance"),/Peak in 2017/);
 const grid=api.boardGridHTML(api.state);
 assert.match(grid,/<h3>Career highs<\/h3>/);
 assert.match(grid,/<span class="befn-bc-n" title="Reached in 2017">peak 2017<\/span>/,"the card says peak YEAR, not a bracket that reads like (r. YEAR)");
 const totalsGroup=grid.slice(grid.indexOf("<h3>Totals</h3>"));
 assert.doesNotMatch(totalsGroup.slice(0,totalsGroup.indexOf("</section></div></section>")+1),/Peak BEFN score/,"highs are not in Totals");
 api.state.scope="active";
 assert.doesNotMatch(api.boardGridHTML(api.state),/Career highs/);
});

// Owner, 1 Dec 2026: group chips (phones show one group), no definitions under the groups, one "How the numbers work"
// dropdown, a Current roster / All-time switch, Division and Period menus, and the full table opened from "All N".
test("boards: group chips, one group on, definitions only in How the numbers work",()=>{
 const api=sandbox();api.set(data,totals);
 Object.assign(api.state,{scope:"active",window:"career",division:"all",group:""});
 let grid=api.boardGridHTML(api.state);
 assert.match(grid,/<div class="befn-bchips" role="group" aria-label="Board groups"><button type="button" data-board-group="Ratings" aria-pressed="true">Ratings<\/button><button type="button" data-board-group="Totals" aria-pressed="false">/);
 assert.match(grid,/<section class="befn-bgroup is-on" data-group="Ratings">/,"the first group is on by default");
 assert.doesNotMatch(grid,/befn-bgroup-key|befn-board-rule/,"no definitions under the groups");
 api.state.group="Totals";grid=api.boardGridHTML(api.state);
 assert.match(grid,/<section class="befn-bgroup is-on" data-group="Totals">/);
 assert.doesNotMatch(grid,/<section class="befn-bgroup is-on" data-group="Ratings">/);
 const how=api.how("This board's rule.");
 assert.match(how,/^<details class="befn-board-how"><summary>How the numbers work<\/summary><dl><dt>This board<\/dt><dd>This board's rule\.<\/dd><dt>BEFN score<\/dt>/);
 assert.match(how,/<dt>Beside each name<\/dt>/);
 assert.match(block,/\["active","Current roster"\],\["alltime","All-time"\]/);
 assert.match(block,/id="befn-board-window"/,"the Period menu");
 assert.doesNotMatch(block,/\[\["grid","Top 10s"\],\["table","Full table"\]\]/,"no Top 10s / Full table switch");
 assert.match(block,/data-board-view="grid">‹ Back to top 10s/);
});
