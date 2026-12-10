// Oddities boards (owner, 10 Dec 2026): data/ufc-stats/oddities.json, read by the Stats > Leaderboards page.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const js=fs.readFileSync("assets/fighter-insights.js","utf8");
const block=js.slice(js.indexOf(" // UFC stats leaderboards (stage 5)"),js.indexOf(" function applyV3(f){"));
function sandbox(){
 const ctx={document:{querySelector:()=>null},fetch:()=>new Promise(()=>{}),
  escapeHTML:v=>String(v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"),
  norm:v=>String(v).toLowerCase().replace(/[^a-z0-9]/g,""),opponentPhoto:()=>"",ordinal:n=>n+"th",
  encodeURIComponent,Math,Number,String,Object,Array,Map,Set,formData:null,window:{},CustomEvent:class{}};
 return vm.runInNewContext(block+"\n({boardRows,boardValue,boardCardHTML,boardGridHTML,state:boardState,"+
  "set:(d,o)=>{boardData=d;oddData=o}})",ctx);
}
const data={schema:1,asOf:"2026-12-05",minFights:3,minCageSeconds:900,windows:{career:"UFC career"},
 stats:[{id:"slpm",label:"Strikes",group:"Striking",unit:"rate",lowerIsBetter:false}],
 divisions:{lightweight:"Lightweight","womens-flyweight":"Women's Flyweight"},
 fighters:[["a-one","A One","lightweight",null,false],["b-two","B Two","womens-flyweight",null,false],["c-three","C Three","lightweight",null,false]],
 rowFields:["fighter","statFights","slpm"],rows:{career:[]},ratingFields:["fighter","overall","statFights"],ratings:[]};
const odd={schema:1,asOf:"2026-12-05",
 stats:[{id:"avgFightShort",label:"Shortest average fight",unit:"clock",lower:true,basis:"fights",minimum:5,about:"Average"},
        {id:"avgFightLong",label:"Longest average fight",unit:"clock",lower:false,basis:"fights",minimum:5,about:"Average"}],
 rows:{active:{fighters:["c-three","a-one","b-two","gone"],boards:{
  avgFightShort:[[0,122.3,9],[1,122.3,12],[2,300,6],[3,90,7]],avgFightLong:[[0,122.3,9],[2,300,6]]}}},
 counts:{active:{avgFightShort:{all:3,men:2,lightweight:2,women:1,"womens-flyweight":1},avgFightLong:{all:2}}},
 photos:{"a-one":["a","assets/img/action/a-one-sm.webp"],"c-three":["f","javascript:alert(1)"]}};

test("an Oddities board orders by its own direction, breaks ties on fights and skips unknown fighters",()=>{
 const api=sandbox();api.set(data,odd);
 Object.assign(api.state,{metric:"avgFightShort",window:"l12",division:"all",scope:"active"});
 const v=api.boardRows();
 assert.equal(v.isOdd,true);
 assert.deepEqual(JSON.parse(JSON.stringify(v.rows.map(r=>[r.f,r.rank]))),[[0,1],[2,2],[1,3]],"122.3 s twice: 12 fights before 9; lower first; 'gone' left off");
 assert.equal(v.total,3);
 api.state.metric="avgFightLong";
 assert.deepEqual([...api.boardRows().rows.map(r=>r.f)],[1,2]);
 api.state.metric="avgFightShort";api.state.division="lightweight";
 assert.deepEqual([...api.boardRows().rows.map(r=>r.f)],[0,2],"division filter applies");
});
test("times show as m:ss and the leader band uses only a listed local picture",()=>{
 const api=sandbox();api.set(data,odd);
 assert.equal(api.boardValue(122.3,"clock"),"2:02");
 assert.equal(api.boardValue(1144,"clock"),"19:04");
 Object.assign(api.state,{division:"all",scope:"active"});
 const card=api.boardCardHTML("avgFightShort",api.state,10);
 assert.match(card,/befn-bcard is-odd/);
 assert.match(card,/befn-odd-lead is-action".*a-one-sm\.webp.*<b>2:02<\/b><span>A One/);
 const long=api.boardCardHTML("avgFightLong",api.state,10);
 assert.match(long,/befn-odd-lead is-plain/,"c-three's bad path is ignored");
 assert.doesNotMatch(long,/javascript:/);
});
test("the grid gains an Oddities group only when the file matches the build",()=>{
 const api=sandbox();api.set(data,odd);
 Object.assign(api.state,{division:"all",scope:"active",window:"career",ratingWindow:"career"});
 assert.match(api.boardGridHTML(api.state),/data-group="Oddities"/);
 api.set(data,{...odd,asOf:"2026-11-01"});
 assert.doesNotMatch(api.boardGridHTML(api.state),/data-group="Oddities"/);
});
