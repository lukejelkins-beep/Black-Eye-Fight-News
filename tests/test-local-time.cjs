'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const helper=fs.readFileSync('assets/local-time.js','utf8');
const upcoming=fs.readFileSync('assets/upcoming-cards.js','utf8');
const html=require('./helpers/read-index.cjs')();

// Validate embedded JS too; node --check cannot inspect script tags in HTML.
for(const script of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)){
 if(/\bsrc\s*=|type\s*=\s*["']application\/json/i.test(script[1]))continue;
 if(script[2].trim())new vm.Script(script[2],{filename:'index.html inline script'});
}
assert.match(html,/assets\/local-time\.js/);
assert.ok(html.indexOf('assets/local-time.js')<html.indexOf('assets/upcoming-cards.js'));

const fixed='2026-11-08T04:00:00Z';
class TestDate extends Date{
 constructor(...args){super(...(args.length?args:[fixed]));}
 static now(){return Date.parse(fixed);}
}
const sample={reviewedAt:'2026-11-08',lastCheckedAt:'2026-11-08T02:00:00Z',events:[
 {id:'et-sample',date:'2026-11-14',sport:'mma',title:'Eastern sample',promotion:'UFC',location:'New York',
  startLabel:'Main card 9 pm ET',source:'https://example.com',bouts:[{id:'et-bout',section:'main',fighters:['A','B']}]},
 {id:'dubai-sample',date:'2026-11-14',sport:'mma',title:'Dubai sample',promotion:'UFC',location:'Dubai',
  startLabel:'Prelims from 6 pm GST; main card 10 pm GST',source:'https://example.com',
  bouts:[{id:'db-bout',section:'main',fighters:['C','D']}]},
 // Official per-segment starts from the UFC event page (scripts/refresh-upcoming-cards.py); prelims has no time.
 {id:'numbered-sample',date:'2026-12-12',sport:'mma',title:'UFC 335: Sample vs Sample',promotion:'UFC',location:'Las Vegas',
  source:'https://www.ufc.com/event/ufc-335',segments:[{section:'main',startAt:'2026-12-13T02:00:00Z'},{section:'early',startAt:'2026-12-12T22:00:00Z'}],
  bouts:[{id:'n1',section:'main',fighters:['E','F']},{id:'n2',section:'prelims',fighters:['G','H']},{id:'n3',section:'early',fighters:['I','J']}]}
]};

async function runForZone(tz,language='en-AU'){
 process.env.TZ=tz;
 const sandbox={
  window:{},navigator:{language},Intl,Date:TestDate,URL,
  document:{addEventListener(){},querySelectorAll(){return []},getElementById(){return null}},
  location:{hash:'#calendar'},setInterval(){},requestAnimationFrame(){},
  AbortSignal:{timeout(){return null}},
  fetch:async()=>({ok:true,json:async()=>sample}),
 };
 vm.createContext(sandbox);
 vm.runInContext(helper,sandbox,{filename:'assets/local-time.js'});
 const clock=sandbox.window.FightTime;
 assert.equal(clock.zone,tz);
 assert.equal(clock.instant('2026-11-14'),null,'A date-only value is not a time');
 assert.equal(clock.instant('2026-11-14T21:00:00'),null,'An unzoned datetime is ambiguous');
 assert.ok(clock.venueDay('2026-11-14').includes('14'),'Venue dates must not jump days');
 assert.equal(clock.startReached('2026-11-14T21:00:00-05:00',TestDate.parse('2026-11-15T02:00:00Z')),true);
 assert.match(clock.relative('2026-11-14T21:00:00-05:00',TestDate.parse('2026-11-15T01:00:00Z')),/Starts in 1h/);
 vm.runInContext(upcoming,sandbox,{filename:'assets/upcoming-cards.js'});
 await sandbox.window.UpcomingCards.load();
 const markup=sandbox.window.UpcomingCards.render('mma');
 assert.match(markup,/Eastern sample/);
 assert.match(markup,/Dubai sample/);
 assert.match(markup,/data-upcoming-start/);
 return {clock,markup};
}
(async()=>{
 const mel=await runForZone('Australia/Melbourne');
 assert.match(mel.clock.localDateTime('2026-11-14T21:00:00-05:00'),/15 Nov 2026/);
 assert.match(mel.clock.localClock('2026-11-14T21:00:00-05:00'),/1:00/);
 assert.match(mel.markup,/1:00/);
 assert.match(mel.markup,/5:00/);
 const la=await runForZone('America/Los_Angeles');
 assert.match(la.clock.localDateTime('2026-11-14T21:00:00-05:00'),/14 Nov 2026/);
 assert.match(la.clock.localClock('2026-11-14T21:00:00-05:00'),/6:00/);
 assert.match(la.markup,/6:00/);
 const london=await runForZone('Europe/London');
 assert.match(london.clock.localDateTime('2026-11-14T21:00:00-05:00'),/15 Nov 2026/);

 // Watch in Australia: official segment times win, channels follow UFC's Australian guide.
 const strip=mel.markup.slice(mel.markup.indexOf('numbered-sample'));
 assert.match(strip,/Watch in Australia/);
 assert.match(strip,/how-to-watch-ufc-in-australia-2026/);
 assert.match(strip,/Main card<\/span><strong class="upcoming-watch-time">1:00\s?pm</i,'Main card at 1 pm Melbourne time; the kicker already names the day');
 assert.match(strip,/upcoming-watch-zone">AEDT</,'Zone named once beside Watch in Australia');
 assert.match(strip,/upcoming-hero-start">Main card <strong>1:00\s?pm AEDT/i,'Header names the official main card start once, with its zone');
 assert.match(strip,/upcoming-row-kicker">Sun, 13 Dec/,'Kicker names the Melbourne day');
 assert.match(strip,/Main Event PPV \(Foxtel, Kayo\)/,'Numbered main card is Main Event PPV');
 assert.match(strip,/Prelims<\/span><span class="upcoming-watch-channel">Paramount\+ · Network 10/,'Prelims has no published time, so none is shown');
 assert.match(strip,/Early prelims<\/span><strong class="upcoming-watch-time">9:00\s?am</i);
 assert.doesNotMatch(strip.slice(0,strip.indexOf('</details>')),/13 Dec, \d/,'No start repeats the date');
 assert.doesNotMatch(strip,/TBC/,'No placeholder text');
 const card=id=>(mel.markup.match(new RegExp('<details[^>]*data-upcoming-card="'+id+'"[\\s\\S]*?</details>'))||[''])[0];
 const fightNight=card('et-sample');
 assert.ok(fightNight,'Fight Night sample card rendered');
 assert.match(fightNight,/upcoming-watch-channel">Paramount\+</,'Fight Night main card is on Paramount+');
 assert.doesNotMatch(fightNight,/Main Event PPV/);

 // A Melbourne reader whose browser is set to US English sees AEDT, not GMT+11.
 const us=await runForZone('Australia/Melbourne','en-US');
 assert.match(us.clock.localClock('2026-11-14T21:00:00-05:00'),/AEDT/);
 assert.doesNotMatch(us.clock.localClock('2026-11-14T21:00:00-05:00'),/GMT/);
 const perth=await runForZone('Australia/Perth','en-US');
 assert.match(perth.clock.localClock('2026-11-14T21:00:00-05:00'),/AWST/);
 const auckland=await runForZone('Pacific/Auckland','en-US');
 assert.match(auckland.clock.localClock('2026-11-14T21:00:00-05:00'),/NZDT/);
 const usLa=await runForZone('America/Los_Angeles','en-US');
 assert.match(usLa.clock.localClock('2026-11-14T21:00:00-05:00'),/PST/,'Other zones keep their own label');
 console.log('Local-time display checks passed (Melbourne, Los Angeles, London, AU/NZ zone names, Watch in Australia).');
})().catch(error=>{console.error(error);process.exitCode=1});
