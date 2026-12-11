/* Quick win 5 (owner decision 2, 1 Dec 2026): cancelled fights only from the feed's own "cancelled"
   status, never with an invented reason; a source and "last checked" line on every card. */
process.env.TZ='Australia/Melbourne';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const at=n=>new Date(Date.now()+n*86400000).toISOString().slice(0,10);
const day=at(7),later=at(40);
const ufc={
 id:'test-ufc',date:day,title:'UFC Test',sport:'mma',promotion:'UFC',location:'Arena',
 source:'https://www.ufc.com/event/ufc-test',sourceLastCheckedAt:'2026-12-01T07:51:15+00:00',
 bouts:[
  {id:'m',section:'main',fighters:['Fighter One','Fighter Two'],division:'Heavyweight',source:'https://www.ufc.com/event/ufc-test'},
  {id:'c',section:'main',fighters:['Maycee Barber','New Opponent'],division:'Flyweight',source:'https://www.ufc.com/event/ufc-test'},
  {id:'p',section:'prelims',fighters:['Donte Johnson','Cesar Almeida'],division:'Middleweight',source:'https://www.ufc.com/event/ufc-test'},
  {id:'k',section:'prelims',fighters:['Kept Alpha','Kept Beta'],division:'Lightweight',source:'https://www.ufc.com/event/ufc-test'}
 ]
};
const moved={id:'test-ufc-later',date:later,title:'UFC Fight Night: Pyfer vs Nickal',sport:'mma',promotion:'UFC',location:'Arena',
 source:'https://www.ufc.com/event/later',bouts:[{id:'x',section:'main',fighters:['Joe Pyfer','Bo Nickal'],source:'https://www.ufc.com/event/later'}]};
const boxing={id:'test-box',date:day,title:'Box Test',sport:'boxing',promotion:'Matchroom',location:'Hall',
 source:'https://www.matchroomboxing.com/news/x',verifiedAt:'2026-11-12',
 bouts:[{id:'b',section:'main',fighters:['Boxer One','Boxer Two'],source:'https://danrafael.substack.com/p/x'}]};
const canonical={reviewedAt:day,events:[ufc,moved,boxing]};
const research={schema:1,generatedAt:'2026-12-01T02:12:06+00:00',events:{r:{
 org:'ufc',status:'announced',slug:'ufc-test',date:day,
 bouts:[
  {id:'1',a:'Fighter One',b:'Fighter Two',section:'main',status:'announced'},
  {id:'2',a:'Donte Johnson',b:'Cesar Almeida',section:'prelims',status:'announced'},
  {id:'3',a:'Joe Pyfer',b:'Bo Nickal',section:'main',status:'cancelled'},
  {id:'4',a:'Maycee Barber',b:'Carli Judice',section:'main',status:'cancelled'},
  {id:'5',a:'TBA TBA',b:'Someone Else',section:'prelims',status:'cancelled'},
  {id:'6',a:'Kept Alpha',b:'Kept Beta',section:'prelims',status:'cancelled'},
  {id:'7',a:'Rebook One',b:'Rebook Two',section:'prelims',status:'cancelled'},
  {id:'8',a:'Rebook One',b:'Rebook Two',section:'prelims',status:'announced'},
  {id:'9',a:'Stale Withdrawn',b:'Donte Johnson',section:'prelims'}
 ]}}};
const sandbox={
 window:{BEFNSport:{get:()=> 'mma'},BEFNFightsUI:{view:'upcoming',promotion:'all',query:''}},
 document:{hidden:false,addEventListener(){},getElementById:id=>id==='fighter-portrait-registry'?{textContent:'{"fighters":{}}'}:null,querySelectorAll(){return []}},
 URL,Date,Intl,console,location:{hash:'#fights'},setInterval(){},requestAnimationFrame(){},AbortSignal,
 navigator:{language:'en-AU'},
 fetch:async url=>({ok:true,json:async()=>String(url).includes('ufcalendar-card-enhancements')?research:canonical})
};
vm.runInNewContext(fs.readFileSync('assets/local-time.js','utf8'),sandbox);
vm.runInNewContext(fs.readFileSync('assets/upcoming-cards.js','utf8'),sandbox);
(async()=>{
 await sandbox.window.UpcomingCards.load();
 const html=sandbox.window.UpcomingCards.render('mma');
 const card=html.slice(html.indexOf('data-upcoming-card="test-ufc"'),html.indexOf('data-upcoming-card="test-ufc-later"')>html.indexOf('data-upcoming-card="test-ufc"')?html.indexOf('data-upcoming-card="test-ufc-later"'):undefined);
 const box=card.slice(card.indexOf('upcoming-cancelled'));
 assert(card.includes('Off this card'),'Pairings taken off the card are listed under "Off this card"');
 assert(/<s><span class="befn-nm">Joe Pyfer<\/span> vs <span class="befn-nm">Bo Nickal<\/span><\/s><span>Now on UFC Fight Night: Pyfer vs Nickal, /.test(box),'A pairing on another card says where it is now');
 assert(box.includes('<span class="befn-nm">Maycee Barber</span> now faces <span class="befn-nm">New Opponent</span>'),'A fighter still on the card shows the new opponent');
 assert(!box.includes('TBA'),'Placeholder names are never listed');
 assert(!box.includes('Kept Alpha'),'A pairing still on the verified card is never called cancelled');
 assert(!box.includes('Rebook One'),'A pairing rebooked on the same card is not listed');
 assert(!box.includes('Stale Withdrawn'),'A bout without a cancelled status is not listed');
 assert(!/injur|illness|withdrew|reason/i.test(box),'No reason is invented');
 assert(box.includes('href="https://www.ufcalendar.com/events/ufc-test"'),'The cancellation source is linked');
 assert(html.includes('Full card · 4 bouts'),'The verified card itself is unchanged');
 assert(/<p class="upcoming-source">Card from <a href="https:\/\/www\.ufc\.com\/event\/ufc-test" target="_blank" rel="noopener">UFC\.com<\/a> · checked 1 Dec, 6:51\s?pm AEDT<\/p>/i.test(card),'Source and last-checked time in the reader\'s zone: '+(card.match(/<p class="upcoming-source">.*?<\/p>/)||[''])[0]);
 const later=html.slice(html.indexOf('data-upcoming-card="test-ufc-later"'));
 assert(/Card from <a [^>]+>UFC\.com<\/a><\/p>/.test(later),'A card never read automatically names its source without a time');
 assert(!later.includes('Off this card'),'No off-this-card box without data');
 const box2=sandbox.window.UpcomingCards.render('boxing');
 assert(/Card from <a href="https:\/\/www\.matchroomboxing\.com\/news\/x"[^>]*>Matchroom<\/a> \+ 1 more source · verified 12 Nov<\/p>/.test(box2),'Other bout sources are counted; editorial date when never checked: '+(box2.match(/<p class="upcoming-source">.*?<\/p>/)||[''])[0]);
 console.log('Upcoming cancelled fights and source stamps: passed');
})().catch(e=>{console.error(e);process.exitCode=1});
