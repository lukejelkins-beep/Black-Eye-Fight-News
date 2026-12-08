/* Top 10s leaderboard cards, the men/women scope and the Fighters hub Top 15 sort (owner, 28 Nov 2026). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
const js=fs.readFileSync("assets/fighter-insights.js","utf8");
const hub=fs.readFileSync("assets/fighters-hub.js","utf8");
const block=js.slice(js.indexOf(" // UFC stats leaderboards (stage 5)"),js.indexOf(" function applyV3(f){"));
function boards(){
 const ctx={document:{querySelector:()=>null},fetch:()=>new Promise(()=>{}),
  escapeHTML:v=>String(v).replace(/</g,"&lt;").replace(/>/g,"&gt;"),norm:v=>String(v).toLowerCase(),
  opponentPhoto:()=>"",ordinal:n=>n+"th",dec2:v=>v.toFixed(2),formShown:()=>false,formData:null,RATING_HINT:"",
  encodeURIComponent,Math,Number,String,Object,Array,Set};
 return vm.runInNewContext(block+"\n({boardRows,boardCardHTML,boardRowHTML,boardGridHTML,state:boardState,set:d=>{boardData=d}})",ctx);
}
const data={schema:1,asOf:"2026-11-21",minFights:3,minCageSeconds:900,windows:{l36:"Last 36 months"},
 stats:[{id:"slpm",label:"Strikes landed",group:"Striking",unit:"rate"},{id:"fin",label:"Finishes",group:"Finishing",unit:"pct"},
  {id:"pace",label:"Pace",group:"Pace",unit:"pct"}],
 divisions:{lightweight:"Lightweight","womens-flyweight":"Women's Flyweight"},
 fighters:[["a","Alpha One","lightweight",2,false],["b","Bravo Two","womens-flyweight",0,true],["c","Charlie Three","lightweight",null,false],
  ["d","Delta Four","lightweight",5,false]],
 rowFields:["fighter","statFights","slpm","fin","pace"],
 rows:{l36:[[0,5,6,.5,1],[1,5,7,.4,1],[2,5,5,.3,1],[3,5,4,.2,1]]},
 ratingFields:["fighter","overall","striking","grappling","wrestling","form","results","statFights","overallRank","pool"],
 ratings:[[0,80,.9,.5,.5,null,.5,6,2,"men"],[1,90,.8,.5,.5,null,.5,6,1,"women"],[2,85,.7,.5,.5,null,.5,6,1,"men"],[3,70,.6,.5,.5,null,.5,6,3,"men"]]};

test("men and women scopes keep each pool apart and rank by the stored rank",()=>{
 const b=boards();b.set(data);
 let v=b.boardRows({metric:"overall",window:"l36",division:"men"});
 assert.deepEqual(v.rows.map(r=>[r.f,r.rank]),[[2,1],[0,2],[3,3]]);
 v=b.boardRows({metric:"slpm",window:"l36",division:"women"});
 assert.deepEqual(v.rows.map(r=>r.f),[1]);
});
test("a card shows the top N, links to the full table only when there is more, and tags ranks inside a division",()=>{
 const b=boards();b.set(data);
 const s={metric:"overall",window:"l36",division:"lightweight"};
 const html=b.boardCardHTML("overall",s,2);
 assert.equal((html.match(/<li/g)||[]).length,2);
 assert.match(html,/data-board-open="overall">All 3 ›/);
 assert.match(html,/Charlie Three<\/a><\/span>|Charlie Three<\/a>/);
 assert.match(html,/<i>UFC #2<\/i>/,"official rank tag inside a division, said as the UFC ranking");
 assert.doesNotMatch(b.boardCardHTML("overall",s,5),/All 3/,"no 'All' link when every row is shown");
 const hubCard=b.boardCardHTML("overall",s,1,{link:true});
 assert.match(hubCard,/href="#analysis" data-board-division="lightweight" data-board-metric="overall"/);
 assert.doesNotMatch(hubCard,/https?:/);
});
test("the Top 10s grid leads with ratings and folds Finishing and Pace into one group",()=>{
 const b=boards();b.set(data);
 const html=b.boardGridHTML({metric:"overall",window:"l36",division:"all"});
 const heads=[...html.matchAll(/<div class="befn-bgroup-head"><h3>([^<]+)</g)].map(m=>m[1]);
 assert.deepEqual(heads,["Ratings","Striking","Finishing and pace"]);
 // "Who wins?" (owner, 8 Dec 2026) is its own full-width section after the Ratings group, drawn by assets/who-wins.js.
 const mount=html.indexOf('data-who-wins');
 assert.ok(mount>html.indexOf('">Form</h4>'),"Who wins? follows the rating cards");
 assert.ok(mount<html.indexOf('<h3>Striking</h3>'),"and comes before the statistics groups");
 assert.equal(html.indexOf('befn-compare'),html.indexOf('<section class="befn-compare befn-ww" data-who-wins')+16,"no longer a card in the Ratings grid");
});
test("Top 15 rows write the move out: UFC #5 → Form #1, arrow only when it differs by 3 or more",()=>{
 const start=hub.indexOf(" function ladderRow(f){"),end=hub.indexOf(" function render(mount){");
 const ctx={esc:v=>String(v),url:f=>"#"+f.name,img:()=>"",last5:()=>"",chip:()=>"",form:f=>f.form,ovr:f=>f.overall};
 const row=vm.runInNewContext(hub.slice(start,end)+"\n(ladderRow)",ctx);
 const f=(rank,formRank,extra={})=>({name:"N",rank,formRank,form:80,overall:60,certified:true,stage:"Contender",badges:[],...extra});
 const up=row(f(5,1));
 assert.match(up,/fh-mvtext is-up">▲ UFC #5 → Form #1</,"ahead of their rank");
 assert.match(up,/fh-lfr"><span class="fh-mv is-up">▲ <\/span>Form #1</,"desktop column keeps the arrow beside the form rank");
 assert.doesNotMatch(up,/fh-lrank">#5<span/,"no bare arrow beside the UFC rank");
 assert.match(row(f(1,6)),/fh-mvtext is-down">▼ UFC #1 → Form #6</);
 const near=row(f(4,3));
 assert.match(near,/fh-mvtext">UFC #4 → Form #3</,"small gaps are written out with no arrow");
 assert.doesNotMatch(near,/▲|▼/);
 assert.doesNotMatch(row(f(0,null,{champion:true,stage:"Champion"})),/UFC #/,"champions have no form rank");
});
test("Top 15 sort: natural order per column, blanks last, champion first by rank",()=>{
 const start=hub.indexOf(" const STAGE_ORDER="),end=hub.indexOf(" // Rating boards shown on each division page");
 const ctx={st:{sort:{key:"rank",dir:1}},window:{},Number};
 const api=vm.runInNewContext(hub.slice(start,end)+"\n({sortLadder,st})",ctx);
 const f=(name,rank,form,overall,formRank,extra={})=>({name,rank,form,overall,formRank,certified:true,stage:"Contender",...extra});
 const list=[f("C",3,70,60,2),f("A",1,null,80,null,{certified:false}),f("Champ",0,90,85,null,{champion:true,stage:"Champion"}),f("B",2,95,70,1)];
 assert.deepEqual(api.sortLadder(list).map(x=>x.name),["Champ","A","B","C"]);
 ctx.st.sort={key:"form",dir:1};
 assert.deepEqual(api.sortLadder(list).map(x=>x.name),["B","Champ","C","A"],"highest Form first, uncertified last");
 ctx.st.sort={key:"form",dir:-1};
 assert.deepEqual(api.sortLadder(list).map(x=>x.name),["C","Champ","B","A"],"reversed, blanks still last");
 ctx.st.sort={key:"formRank",dir:1};
 assert.deepEqual(api.sortLadder(list).map(x=>x.name),["B","C","Champ","A"]);
 ctx.st.sort={key:"name",dir:1};
 assert.deepEqual(api.sortLadder(list).map(x=>x.name),["A","B","C","Champ"]);
});
test("skill and Results boards order by the fine score and print a plain whole number (scoring rule book)",()=>{
 const b=boards();
 const fine=JSON.parse(JSON.stringify(data));
 fine.ratingFields.push("strikingScore","grapplingScore","wrestlingScore","resultsScore");
 // two fighters share a whole percentile; the score separates them
 fine.ratings=[[0,80,.9,.5,.5,null,.5,6,2,"men",99.41,50,50,50],[2,85,.9,.5,.5,null,.5,6,1,"men",99.92,50,50,50],[3,70,.6,.5,.5,null,.5,6,3,"men",60.1,50,50,50]];
 b.set(fine);
 const v=b.boardRows({metric:"striking",window:"l36",division:"men"});
 assert.deepEqual(v.rows.map(r=>[r.f,r.rank,r.v]),[[2,1,99.92],[0,2,99.41],[3,3,60.1]]);
 assert.equal(v.unit,"pctile","a percentile, printed as a plain whole number");
 const html=b.boardCardHTML("striking",{metric:"striking",window:"l36",division:"men"},3);
 assert.match(html,/befn-bc-value">99</);assert.doesNotMatch(html,/99th|99\.92|99%/);
 assert.match(html,/<h4 title="Career · better than this many in 100[^"]*">/,"the percentile is explained in the title's tooltip");
 assert.doesNotMatch(html,/<\/h4><small>/,"no line under the card title (owner, 3 Dec 2026)");
});
test("each card row shows the UFC record; without one, (n), the fights behind it in the chosen window",()=>{
 const b=boards();
 const win=JSON.parse(JSON.stringify(data));
 win.windows={l12:"Last 12 months",career:"UFC career"};
 win.rows={l12:[[0,3,6,.5,1],[2,4,5,.3,1]],career:[[0,9,6,.5,1],[2,12,5,.3,1]]};
 b.set(win);
 const card=w=>b.boardCardHTML("slpm",{metric:"slpm",window:w,division:"all"},5);
 assert.match(card("l12"),/Alpha One<\/a><span class="befn-bc-n" title="3 fights counted on this board">\(3\)<\/span>/);
 assert.match(card("career"),/Alpha One<\/a><span class="befn-bc-n" title="9 fights counted on this board">\(9\)<\/span>/,"the count follows the window");
 assert.match(card("career"),/Charlie Three<\/a><span class="befn-bc-n"[^>]*>\(12\)</);
 assert.match(card("l12"),/title="Rate · \(n\) UFC fights with full stats"/,"the title's tooltip says what the number is");
 // Owner, 1 Dec 2026: the UFC record replaces the count; draws and no contests only when there are any.
 win.fighters=win.fighters.map((f,i)=>[...f.slice(0,5),true,null,[[22,1,0,1],[3,0,0,0],[14,5,1,0],[1,1,0,0]][i]||[0,0,0,0]]);
 b.set(win);
 assert.match(card("career"),/Alpha One<\/a><span class="befn-bc-n" title="UFC record · 9 fights counted on this board">22–1 \(1 NC\)<\/span>/);
 assert.match(card("career"),/Charlie Three<\/a><span class="befn-bc-n"[^>]*>14–5–1<\/span>/);
 assert.match(card("career"),/title="[^"]*UFC record beside the name"/);
 // The full table has room for both: the record, then the fights counted.
 assert.match(b.boardRowHTML({f:0,v:6,n:9,rank:1},"rate"),/<small>22–1 \(1 NC\) · 9 UFC fights with full stats/);
});
