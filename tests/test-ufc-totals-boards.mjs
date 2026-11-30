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
  encodeURIComponent,Math,Number,String,Object,Array,formData:null};
 return vm.runInNewContext(block+"\n({boardRows,boardValue,boardRowHTML,boardCardHTML,recordsHTML,totalsReady,state:boardState,"+
  "set:(d,t)=>{boardData=d;totalsData=t}})",ctx);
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

test("a totals board counts everyone with the stat, ranks ties together and leaves zeros off",()=>{
 const api=sandbox();api.set(data,totals);
 Object.assign(api.state,{metric:"winsTotal",window:"career",division:"all"});
 const v=api.boardRows();
 assert.equal(v.isTotal,true);
 assert.deepEqual(v.rows.map(r=>[r.f,r.rank,r.n]),[[0,1,12],[1,1,20]],"ties share first; n is every UFC fight; zero left off");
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
test("the record book links fighters, escapes names, shows only for all divisions and folds after four on phones",()=>{
 const api=sandbox();api.set(data,totals);
 api.state.recordsOpen=false;
 const html=api.recordsHTML({division:"all"});
 assert.match(html,/<strong>2h 27m<\/strong><span>in control of opponents<\/span><p><a href="#fighter\/ufc--b-two">B &lt;Two&gt;<\/a> leads\. Next: <a href="#fighter\/ufc--a-one">A One<\/a>, 1h 00m\.<\/p>/);
 assert.match(html,/data-records-more aria-expanded="false">1 more record</);
 assert.match(html,/of the 3 fighters active/);
 assert.equal(api.recordsHTML({division:"lightweight"}),"","division pages have no roster-wide facts");
 api.set(data,{...totals,facts:[{id:"bad",big:"1",label:"x",text:"{0}",fighters:[9]}]});
 assert.equal(api.recordsHTML({division:"all"}),"","a fact naming an unknown fighter is dropped");
});
test("the page loads totals only for the Analysis boards, and the phone fold is CSS",()=>{
 assert.match(block,/fetch\("data\/ufc-stats\/totals\.json"\)/);
 assert.match(block,/loadTotals\(\);\s*if\(!boardData\)/);
 assert.doesNotMatch(block.slice(block.indexOf("window.BEFNBoards={")),/loadTotals/,"the hub never asks for totals");
 const css=fs.readFileSync("assets/ufc-stat-leaderboards.css","utf8");
 assert.match(css,/\.befn-records:not\(\.is-open\) \.befn-record:nth-child\(n\+5\)\{display:none\}/);
});
