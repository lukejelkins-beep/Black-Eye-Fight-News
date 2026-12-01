/* Reasons for fights taken off a card (owner, 1 Dec 2026): an editorial list, data/removed-bout-reasons.json.
   A reason is shown only from a valid record (linked https report, real date, source name) that matches a
   pairing already in the "Off this card" box; otherwise the box is unchanged. */
process.env.TZ='Australia/Melbourne';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const ROOT=path.join(__dirname,'..');
const at=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const day=at(7);
const good={fighters:['Carli Judice','Maycee Barber'],reason:'Barber withdrew for an undisclosed reason',sourceName:'Heavy',
 sourceUrl:'https://heavy.com/sports/ufc/maycee-barber-out-of-ufc-335/',reportedAt:'2026-11-07',addedBy:'editor',addedAt:'2026-12-01'};

(async()=>{
 const {validateRemovedBoutReasons}=await import(path.join(ROOT,'scripts/validate-removed-bout-reasons.mjs'));
 const check=(records,opts)=>validateRemovedBoutReasons({schema:1,events:{'ufc-x':{removedBouts:records}}},{today:'2026-12-01',...opts});
 assert.deepEqual(check([good]).errors,[],'A complete record is valid');
 const {sourceUrl,...noUrl}=good;
 assert(check([noUrl]).errors.some(e=>/sourceUrl/.test(e)),'A record without a source URL is rejected');
 assert(check([{...good,sourceUrl:'http://heavy.com/x'}]).errors.some(e=>/sourceUrl/.test(e)),'A non-https source URL is rejected');
 assert(check([{...good,sourceUrl:'heavy.com'}]).errors.some(e=>/sourceUrl/.test(e)),'A source that is not a URL is rejected');
 const {reportedAt,...noDate}=good;
 assert(check([noDate]).errors.some(e=>/reportedAt/.test(e)),'A record without a report date is rejected');
 assert(check([{...good,reportedAt:'2026-11-31'}]).errors.some(e=>/reportedAt/.test(e)),'An impossible date is rejected');
 assert(check([{...good,reportedAt:'7 Nov 2026'}]).errors.some(e=>/reportedAt/.test(e)),'A free-text date is rejected');
 assert(check([{...good,reportedAt:'2026-12-05',addedAt:'2026-12-05'}]).errors.some(e=>/future/.test(e)),'A report dated in the future is rejected');
 assert(check([{...good,sourceName:''}]).errors.some(e=>/sourceName/.test(e)),'A record without a source name is rejected');
 assert(check([{...good,reason:''}]).errors.some(e=>/reason/.test(e)),'A record without a reason is rejected');
 assert(check([{...good,reason:'He said "my hand is broken" today'}]).errors.some(e=>/quotation/.test(e)),'Quotations are rejected');
 assert(check([{...good,reason:'x'.repeat(161)}]).errors.some(e=>/160/.test(e)),'Long reasons are rejected');
 assert(check([good,{...good,fighters:['Maycee Barber','Carli Judice']}]).errors.some(e=>/duplicate/.test(e)),'Duplicate pairings are rejected');
 assert(check([{...good,fighters:['TBA','Carli Judice']}]).errors.some(e=>/TBA/.test(e)),'Placeholder fighters are rejected');
 assert(check([good],{eventIds:new Set(['other'])}).warnings.length===1,'An event not on the cards is a warning, not an error');

 // The published file itself passes.
 const published=JSON.parse(fs.readFileSync(path.join(ROOT,'data/removed-bout-reasons.json'),'utf8'));
 assert.deepEqual(validateRemovedBoutReasons(published).errors,[],'data/removed-bout-reasons.json is valid');

 // The page: a valid matching record adds the reason line; anything else leaves the box as it was.
 const ufc={id:'test-ufc',date:day,title:'UFC Test',sport:'mma',promotion:'UFC',location:'Arena',source:'https://www.ufc.com/event/ufc-test',
  bouts:[{id:'m',section:'main',fighters:['Fighter One','Fighter Two'],source:'https://www.ufc.com/event/ufc-test'},
         {id:'p',section:'prelims',fighters:['Donte Johnson','Cesar Almeida'],source:'https://www.ufc.com/event/ufc-test'}]};
 const research={schema:1,generatedAt:'2026-12-01T02:12:06+00:00',events:{r:{org:'ufc',status:'announced',slug:'ufc-test',date:day,bouts:[
  {id:'1',a:'Fighter One',b:'Fighter Two',status:'announced'},{id:'2',a:'Donte Johnson',b:'Cesar Almeida',status:'announced'},
  {id:'3',a:'Maycee Barber',b:'Carli Judice',status:'cancelled'},{id:'4',a:'Joe Pyfer',b:'Bo Nickal',status:'cancelled'},
  {id:'5',a:'Third Alpha',b:'Third Beta',status:'cancelled'}]}}};
 const reasons={schema:1,events:{'test-ufc':{removedBouts:[
  good,
  {...good,fighters:['Joe Pyfer','Bo Nickal'],reason:'Moved to another card',sourceUrl:undefined},
  {...good,fighters:['Third Alpha','Third Beta'],reason:'Undated reason',reportedAt:''},
  {...good,fighters:['Not Removed','Fighter One'],reason:'Not in the box'}]},
  'other-event':{removedBouts:[{...good,fighters:['Joe Pyfer','Bo Nickal'],reason:'Wrong event'}]}}};
 const render=async files=>{
  const sandbox={
   window:{BEFNSport:{get:()=>'mma'},BEFNFightsUI:{view:'upcoming',promotion:'all',query:''}},
   document:{hidden:false,addEventListener(){},getElementById:()=>null,querySelectorAll(){return []}},
   URL,Date,Intl,console,location:{hash:'#fights'},setInterval(){},requestAnimationFrame(){},AbortSignal,navigator:{language:'en-AU'},
   fetch:async url=>{const k=Object.keys(files).find(k=>String(url).includes(k));return k&&files[k]?{ok:true,json:async()=>files[k]}:{ok:false,json:async()=>null}}
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT,'assets/local-time.js'),'utf8'),sandbox);
  vm.runInNewContext(fs.readFileSync(path.join(ROOT,'assets/upcoming-cards.js'),'utf8'),sandbox);
  await sandbox.window.UpcomingCards.load();
  const html=sandbox.window.UpcomingCards.render('mma');
  return html.slice(html.indexOf('upcoming-cancelled'),html.indexOf('</details>'));
 };
 const base={'upcoming-cards.json':{reviewedAt:day,events:[ufc]},'ufcalendar-card-enhancements':research};
 const without=await render(base);
 assert(without.includes('Off this card')&&!without.includes('upcoming-cancelled-why'),'No reasons file: the box is unchanged');
 const box=await render({...base,'removed-bout-reasons':reasons});
 const items=box.split('<li>').slice(1);
 const barber=items.find(x=>x.includes('Maycee Barber'));
 assert(/<span class="upcoming-cancelled-why">Barber withdrew for an undisclosed reason — <a href="https:\/\/heavy\.com\/sports\/ufc\/maycee-barber-out-of-ufc-335\/" target="_blank" rel="noopener">Heavy, 7 Nov( 2026)?<\/a><\/span>/.test(barber),'A valid record shows the reason with its linked source and date: '+barber);
 assert(!box.includes('Moved to another card'),'A record without a source URL is not shown');
 assert(!box.includes('Undated reason'),'A record without a report date is not shown');
 assert(!box.includes('Not in the box'),'A record for a pairing not in the box is not shown');
 assert(!box.includes('Wrong event'),'A record for another event is not shown');
 assert.equal((box.match(/upcoming-cancelled-why/g)||[]).length,1,'Exactly one reason line');
 assert.equal(box.replace(/<span class="upcoming-cancelled-why">[^]*?<\/a><\/span>/g,''),without,'Apart from the reason line, the box is unchanged');
 const broken=await render({...base,'removed-bout-reasons':{schema:2,events:reasons.events}});
 assert.equal(broken,without,'A file with an unknown schema is ignored');
 console.log('Removed bout reasons: passed');
})().catch(e=>{console.error(e);process.exitCode=1});
