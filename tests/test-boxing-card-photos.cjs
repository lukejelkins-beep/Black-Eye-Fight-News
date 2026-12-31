/* Boxing cards (owner, 31 Dec 2026): a boxer without a standard cut-out shows their registered boxing photo in the same
   slot; a boxer with neither leaves it empty; a photo filed under another sport never stands in. */
const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict'),path=require('path');
const root=path.join(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
const day=new Date(Date.now()+3*864e5).toISOString().slice(0,10);
const bout=(id,section,a,b)=>({id,section,fighters:[a,b],source:'https://example.org/'+id});
const card=(id,sport)=>({id,date:day,sport,promotion:sport==='mma'?'UFC':'Test',title:id,location:'Test',source:'https://example.org',
 bouts:[bout(id+'1','main','Cut Out','Photo Only'),bout(id+'2','undercard','Nobody Known','Other Sport')]});
const feed={reviewedAt:'2099-01-01',events:[card('box','boxing'),card('cage','mma')]};
const photos={'Photo Only':'assets/img/boxing/photo-only-','Other Sport':'assets/img/ufc/other-sport-'};
const cut={'boxing':['cut-out']};
const window={BEFNLocalImages:{url:(n,k)=>photos[n]?photos[n]+k+'.webp':''},
 BEFNCutoutStd:{load:async()=>{},has:(s,k)=>(cut[s]||[]).includes(k),setOf:d=>d,url:(s,k)=>'std/'+s+'/'+k+'.webp',
  img:(s,k)=>'<img class="befn-std" src="std/'+s+'/'+k+'-sm.webp">'}};
const sandbox={window,URL,Date,Intl,console,AbortSignal:{timeout:()=>undefined},setInterval:()=>0,
 document:{addEventListener(){},getElementById:id=>id==='fighter-portrait-registry'?{textContent:'{"fighters":{}}'}:null,querySelectorAll:()=>[]},
 fetch:async()=>({ok:true,json:async()=>feed})};
vm.runInNewContext(read('assets/local-time.js'),sandbox);
vm.runInNewContext(read('assets/upcoming-cards.js'),sandbox);
(async()=>{
 await window.UpcomingCards.load();
 const html=window.UpcomingCards.render('boxing');
 assert(html.includes('std/boxing/cut-out-sm.webp')&&html.includes('src="std/boxing/cut-out.webp"'),'the cut-out comes first, in the row and in the headline pair');
 assert(html.includes('upcoming-box-photo-s" src="assets/img/boxing/photo-only-portrait.webp"'),'no cut-out: the photo fills the row slot');
 assert(html.includes('upcoming-box-photo-m" src="assets/img/boxing/photo-only-portrait.webp"'),'and the headline slot');
 assert(!html.includes('other-sport'),'a photo from another sport never stands in for a boxer');
 assert(/befn-std-slot-s" data-portrait-ignore><\/span>/.test(html),'a boxer with neither leaves the slot empty');
 assert(!window.UpcomingCards.render('mma').includes('upcoming-box-photo'),'other sports are unchanged');
 // The boxer's profile: cut-out first, then the same registered photo, then nothing. MMA profiles are unchanged.
 const PA=require('../assets/fighter-profile-a.js');
 globalThis.BEFNCutoutStd={first:(sets,slug)=>slug==='cut-out'?'std/cut-out.webp':''};
 globalThis.BEFNLocalImages={url:n=>({'Cut Out':'assets/img/boxing/cut-out.webp','Photo Only':'assets/img/boxing/photo-only.webp','Other Sport':'assets/img/ufc/other-sport.webp'})[n]||''};
 const pic=(name,slug,kind='boxing')=>PA.pictureFor({name},{kind,slug});
 assert.equal(pic('Cut Out','cut-out').src,'std/cut-out.webp');
 assert.equal(pic('Photo Only','photo-only').src,'assets/img/boxing/photo-only.webp');
 assert.equal(pic('Other Sport','other-sport'),null);
 assert.equal(pic('Nobody','nobody'),null);
 assert.equal(pic('Photo Only','photo-only','mma'),null);
 // Two boxers never share one photograph: the same file under two names means at least one is the wrong person.
 const seen=new Map();
 for(const r of JSON.parse(read('data/boxing-image-register.json')).images){
  if(!r.sha256)continue;
  assert(!seen.has(r.sha256),r.id+' and '+seen.get(r.sha256)+' have the same photograph');seen.set(r.sha256,r.id);
 }
 console.log('boxing card photos: ok');
})().catch(e=>{console.error(e);process.exit(1)});
