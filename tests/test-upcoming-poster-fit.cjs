/* Regression coverage for mixed image ratios, missing posters and fallbacks. */
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const source=fs.readFileSync('assets/upcoming-cards.js','utf8');
const styles=fs.readFileSync('assets/upcoming-cards.css','utf8');

const schedule=JSON.parse(fs.readFileSync('data/upcoming-cards.json','utf8'));
const scheduleById=new Map(schedule.events.map(e=>[e.id,e]));
// Cards whose thumbnail went missing once. A finished card is cleared out of Upcoming by
// the results job, so each is checked only while it is still on the schedule; pinning an id
// outright fails for everyone once the card has happened (it did, on 2026-11-22).
const poster=e=>e&&(e.posterPortrait?.url||e.posterList?.url);
const preferredIds=['ufc-334-2026-11-14','ufc-qatar-2026-11-21','ufc-335-2026-12-12',
 'pfl-dubai-2026-11-14','kabayel-hysa-2026-11-28'];
for(const id of preferredIds){
 const e=scheduleById.get(id);
 if(e) assert(poster(e),'Missing approved event thumbnail '+id);
}
// Not every card has a poster we may use, but the cache going empty is a real failure.
assert(schedule.events.some(poster),'No event in the schedule has an approved thumbnail');
assert(!JSON.stringify(schedule).includes('s.yimg.com/lo/mysterio/api/'),
 'Rate-limited image transformation URLs must not be preferred poster sources');

const photoNames={'Fighter One':{photo:'https://example.com/one.jpg'},'Fighter Two':{photo:'https://example.com/two.jpg'}};
// Sample cards are dated from today: fixed dates fell into the past and the page rightly dropped them (1 Dec 2026).
const inDays=n=>new Date(Date.now()+n*864e5).toISOString().slice(0,10);
const input={reviewedAt:'2026-11-08',events:[
 {id:'wp',sport:'boxing',date:inDays(2),title:'Wide poster',promotion:'Test',location:'Test',source:'https://example.com',
  poster:{url:'https://schedule.fightmag.com/wp-content/uploads/2026/08/show-696x392.jpg',source:'https://example.com'},
  posterList:{url:'https://example.com/square-poster.jpg',source:'https://example.com/source'},bouts:[{section:'main',fighters:['Fighter One','Fighter Two']}]},
 {id:'missing',sport:'boxing',date:inDays(3),title:'No poster',promotion:'Test',location:'Test',source:'https://example.com',bouts:[{section:'main',fighters:['Fighter One','Fighter Two']}]}
]};
const handlers={};
const doc={addEventListener(name,fn){handlers[name]=fn},getElementById(id){
 return id==='fighter-portrait-registry'?{textContent:JSON.stringify({fighters:photoNames})}:null
},querySelectorAll(){return []}};
const sandbox={window:{},document:doc,URL,Date,console,location:{hash:'#calendar'},setInterval(){},
 AbortSignal:{timeout:()=>undefined},fetch:async()=>({ok:true,json:async()=>input})};
vm.runInNewContext(fs.readFileSync('assets/local-time.js','utf8'),sandbox);
vm.runInNewContext(source,sandbox);
(async()=>{
 await sandbox.window.UpcomingCards.load();
 const html=sandbox.window.UpcomingCards.render('boxing');
 assert(html.includes('src="https://example.com/square-poster.jpg"'),'Verified square poster should take priority');
 assert(!html.includes('show.jpg'),'Landscape banner should not override the headliner portrait');
 // Owner, 24 Nov 2026: with no poster, a photo card shows both main-event fighters.
 assert(/data-upcoming-card="missing"[\s\S]*?fxc-pair[\s\S]*?upcoming-hero-fighter-slot fxc-side[\s\S]*?fxc-vs[\s\S]*?upcoming-hero-fighter-slot fxc-side/.test(html),'A missing poster shows both main-event fighters');
 // Owner decision 7 (1 Dec 2026, standard cut-outs, #683): with no poster each side shows the fighter's standard cut-out,
 // and a fighter without one leaves the space empty: no sourced photo, no fallback chain, no initials.
 const missing=html.slice(html.indexOf('data-upcoming-card="missing"'),html.indexOf('</details>',html.indexOf('data-upcoming-card="missing"')));
 assert(!missing.includes('one.jpg')&&!missing.includes('data-upcoming-fighter-options'),'No standard cut-out: the side stays empty');
 assert(html.includes('data-upcoming-poster-candidates='),'Original and backup image candidates retained');
 assert(html.includes('upcoming-hero-fighter-slot'),'Portrait fallback available');
 assert(html.indexOf('upcoming-hero-poster')<html.indexOf('upcoming-hero-content'),'Artwork above event copy');
 assert(html.includes('upcoming-schedule-row')&&html.includes('data-upcoming-panel='),'Expandable event details retained');
 assert(styles.includes('object-fit:contain!important'),'Poster thumbnail must not crop');
 assert(html.includes('upcoming-schedule-row'),'Compact fixture row required');
 assert(styles.includes('object-fit:contain!important'),'Images never cropped to cover');
 assert(!/\.upcoming-hero-poster\s*\{[^}]*object-fit:cover/.test(styles),'Posters must never use cover cropping');
 const classes=new Set(),props={};
 const hero={classList:{add:x=>classes.add(x),remove:x=>classes.delete(x)}};
 const media={style:{setProperty:(k,v)=>{props[k]=v}}};
 const img={
  naturalWidth:1159,naturalHeight:420,hidden:false,dataset:{},src:'https://example.com/poster.jpg',
  matches:q=>q==='.upcoming-hero-poster',closest:q=>q==='.upcoming-hero'?hero:q==='.upcoming-hero-media'?media:null
 };
 handlers.load({target:img});
 assert.equal(props['--poster-ratio'],'1159 / 420');
 assert.equal(props['--poster-native-width'],'1159px');
 assert(classes.has('is-poster-ready'),'Valid wide posters must display');
 img.naturalWidth=500;img.naturalHeight=800;
 handlers.load({target:img});
 assert.equal(props['--poster-ratio'],'500 / 800','Portrait image ratio preserved');
 img.naturalWidth=180;img.naturalHeight=90;img.dataset={};
 handlers.load({target:img});
 assert(img.hidden,'Undersized images fall back instead of being upscaled');
 // A supposed portrait that is actually landscape must be rejected,
 // allowing the single-fighter fallback instead of a stretched event banner.
 img.hidden=false;img.naturalWidth=960;img.naturalHeight=540;
 img.dataset={upcomingPosterCandidates:JSON.stringify([
  {url:'https://example.com/claimed-portrait.jpg',kind:'portrait'}]),upcomingPosterIndex:'0'};
 handlers.load({target:img});
 assert(img.hidden,'Wrong-shape event poster should fall back to the headliner');
 assert(classes.has('is-artwork-missing'),'Fighter fallback activated for a wrong-shape poster');
 console.log('Poster QA passed: wide/portrait/native-size rendering, unavailable art, image backup and card accordion');
})().catch(e=>{console.error(e);process.exitCode=1});
