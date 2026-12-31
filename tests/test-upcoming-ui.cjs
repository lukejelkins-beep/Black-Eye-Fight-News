const fs=require('fs'),vm=require('vm'),assert=require('node:assert/strict');
const fixture={reviewedAt:'2099-01-01',events:[{
 id:'example-test-2099',date:'2099-01-01',sport:'boxing',promotion:'Publisher',
 title:'Agit Kabayel vs Nelson Hysa',location:'Germany',
 source:'https://example.org/event',
 poster:{url:'https://example.org/poster.jpg',source:'https://example.org/event',credit:'Event promoter'},
 posterPortrait:{url:'https://example.org/portrait-poster.jpg',source:'https://example.org/event'},
 bouts:[
  {id:'b1',section:'main',fighters:['Agit Kabayel','Nelson Hysa'],records:['27-0 (19 KOs)','25-0 (23 KOs)'],division:'Heavyweight',source:'https://example.org/b1'},
  {id:'b2',section:'undercard',fighters:['Kevin Saszik','Patrick Korte'],records:['11-0 (5 KOs)',null],division:'Heavyweight',source:'https://example.org/b2'}
 ]
}]};
const source=fs.readFileSync('assets/upcoming-cards.js','utf8');
const handlers={};
const document={
 addEventListener:(name,fn)=>{handlers[name]=fn;},
 getElementById:(id)=>id==='fighter-portrait-registry'?{textContent:'{"fighters":{}}'}:null,
 querySelectorAll:()=>[]
};
const sandbox={
 window:{},document,location:{hash:''},
 URL,Date,Intl,console,
 AbortSignal:{timeout:()=>undefined},
 requestAnimationFrame:undefined,
 setInterval:()=>0,
 fetch:async()=>({ok:true,json:async()=>fixture})
};
vm.runInNewContext(fs.readFileSync('assets/local-time.js','utf8'),sandbox);
vm.runInNewContext(source,sandbox,{timeout:5000});
(async()=>{
 assert(sandbox.window.UpcomingCards);
 await sandbox.window.UpcomingCards.load();
 const html=sandbox.window.UpcomingCards.render('boxing');
 assert(html.includes('27-0 (19 KOs)'),'Source record displayed under fighter');
 assert(html.includes('25-0 (23 KOs)'),'Both fighters records displayed');
 // Owner, 14 Dec 2026: a fighter without a sourced record shows no record line (no "Record not verified" warning).
 assert(!html.includes('Record not verified')&&!html.includes('is-unverified'),'Unknown record is left blank, never invented');
 assert(html.includes('upcoming-fighter-record'),'Record UI is a distinct line under fighter name');
 assert(html.includes('upcoming-hero-media'),'Event poster thumbnail displayed');
 assert(html.includes('upcoming-schedule-row'),'Compact event row required');
 // Owner, 24 Nov 2026: cards are grouped by week, and each card carries its own date.
 assert(/upcoming-list-heading">(Headline fight|This week|Next week|Later)</.test(html),'Week grouping required');
 assert(/upcoming-row-kicker">[A-Z][a-z]{2}, \d{1,2} [A-Z][a-z]{2}/.test(html),'Each card shows its date');
 assert(html.includes('upcoming-hero-poster'),'Official poster is displayed ahead of the event details');
 assert(html.indexOf('upcoming-hero-poster')<html.indexOf('upcoming-hero-content'),'Poster must sit above event details');
 assert(html.includes('portrait-poster.jpg'),'Sourced portrait poster displayed');
 assert(html.includes('Undercard / order TBC'),'Named undercard has own tab');
 assert(html.includes('Kevin Saszik'),'Named undercard pairing remains visible');
 assert(html.includes('Heavyweight'),'The weight class remains visible');
 assert(html.includes('Fight card'),'Expanding a card shows its bouts');
 assert(html.includes('is-main-event'),'Main bout receives the shared Results main-event style');
 assert(html.includes('result-featured-bout-label'),'Featured-bout label reuses Results markup');
 assert(html.includes('MAIN EVENT'),'Main event is labelled');
 assert(!html.includes('result-win-tick'),'Upcoming bouts never display completed-result winner ticks');
 assert(!html.includes('is-completed'),'Upcoming bouts never impersonate results');

 for(const removed of ['Announced pairing','Reported pairing','Bout source','Event source','Poster source','Other artwork','Local scheduled start','upcoming-event-note','upcoming-bout-note','upcoming-record-source']){
  assert(!html.includes(removed),'Upcoming fixture UI must hide verbose metadata: '+removed);
 }
 // Owner decision 2, quick win 5 (1 Dec 2026): one quiet source line per card is the only link.
 assert(/<p class="upcoming-source">Card from <a href="https:\/\/example\.org\/event" target="_blank" rel="noopener">example\.org<\/a>/.test(html),'Each card names and links its source');
 assert(!html.replace(/<p class="upcoming-source">[\s\S]*?<\/p>/g,'').includes('<a href='),'Apart from the source line, upcoming card previews stay display-only');
 // Owner, 31 Dec 2026: warn when neither boxing schedule has been read for three days, and credit Boxerbook.
 const ago=days=>new Date(Date.now()-days*86400000).toISOString();
 const listing=async(stamps,sport='boxing')=>{Object.assign(fixture,stamps);await sandbox.window.UpcomingCards.load(true);return sandbox.window.UpcomingCards.render(sport)};
 assert(!html.includes('Boxing cards last checked'),'No warning without check times');
 assert((await listing({scheduleLastCheckedAt:ago(5),secondScheduleLastCheckedAt:ago(4)})).includes('Boxing cards last checked'),'Old list warns');
 assert(!sandbox.window.UpcomingCards.render('mma').includes('Boxing cards last checked'),'Only where boxing is listed');
 assert(!(await listing({secondScheduleLastCheckedAt:ago(0.1)})).includes('Boxing cards last checked'),'One fresh source is enough');
 fixture.events[0].bouts[1].source='https://boxerbook.com/bout/1';
 assert((await listing({})).includes('data from <a href="https://boxerbook.com"'),'Boxerbook data is credited with a link');
 console.log('Upcoming card UI: sourced records, unknown fallbacks, event poster and verified undercard sections passed');
})().catch(e=>{console.error(e);process.exitCode=1});
