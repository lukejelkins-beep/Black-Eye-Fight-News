'use strict';
// MMA Overview and News, UFC first in layers (owner, 1 Dec 2026, decision 1).
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const countries={schema:1,fighters:{jackdellamaddalena:'au',carlosulberg:'nz',robertwhittaker:'au',islammakhachev:'ru',arman:'am',armantsarukyan:'am',israeladesanya:'ng'}};
const sandbox={window:{},fetch:async()=>({ok:true,json:async()=>countries})};
vm.runInNewContext(fs.readFileSync('assets/mma-filter.js','utf8'),sandbox);
const F=sandbox.window.BEFNMMAFilter;
const O=require('../assets/sport-overview.js');
const NF=require('../assets/news-front.js');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const h={esc,safeURL:x=>/^https:|^assets\/|^#/.test(x)?esc(x):'#',localImage:()=>''};

(async()=>{
 await F.ready;
 // ---- Stories ----
 const st=(title,source,extra)=>Object.assign({title,source:source||'Sherdog',sport:'mma',url:'https://example.com/'+encodeURIComponent(title),publishedAt:'2026-11-30T10:00:00Z'},extra||{});
 assert.equal(F.story(st('Damian Pinas gets new UFC 335 opponent')).promo,'ufc');
 assert.equal(F.story(st("Israel Adesanya: 'I love the state I'm in'")).promo,'ufc','A UFC-roster name with no promotion named is a UFC story');
 assert.equal(F.story(st('Conor McGregor wants one move added to the ruleset')).promo,'','The word "one" is not ONE Championship');
 assert.equal(F.story(st('How To Watch ONE SAMURAI 6 Live')).promo,'one');
 assert.equal(F.story(st('Full Card Revealed For The Inner Circle 41','ONE MMA')).promo,'one','ONE\'s own site counts as ONE');
 assert.equal(F.story(st('PFL interim champ Johnny Eblen getting bored')).promo,'pfl');
 assert.equal(F.layer(st('PFL interim champ Johnny Eblen getting bored')),'else','Routine other-promotion news leaves the main feed');
 assert.equal(F.layer(st('Robert Whittaker signs with PFL')),'main','An Australian stays in the main feed whatever the promotion');
 assert.equal(F.layer(st('Carlos Ulberg’s teammate wins at ONE 174')),'main','New Zealanders too');
 assert.equal(F.layer(st('Arman Tsarukyan and Henry Cejudo to compete in RAF Wrestling')),'big','Another promotion naming a UFC-roster fighter is a big name elsewhere');
 assert.equal(F.layer(st('Video: fighter smiles before slam knockout')),'main','General MMA stays');
 assert.deepEqual(Array.from(F.namesIn("Navajo Stirling's coach Eugene Bareman")),[],'Names not on the list are not matched');
 assert.deepEqual(Array.from(F.namesIn("Jack Della Maddalena's coach talks to Carlos Ulberg")),['Jack Della Maddalena','Carlos Ulberg']);

 // ---- Overview ----
 const now=Date.parse('2026-11-30T06:00:00Z');
 const ev=(id,date,promotion,fighters,note)=>({id,date,sport:'mma',promotion,title:promotion+' '+id,location:'Arena, City, Country',bouts:[{section:'main',fighters,division:'Lightweight',note}]});
 const events=[
  ev('ufc1','2026-12-05','UFC',['Israel Adesanya','Shara Magomedov'],''),
  ev('pfl1','2026-12-03','PFL',['Some One','Another Two'],''),
  ev('pflau','2026-12-04','PFL',['Robert Whittaker','Someone Else'],''),
  ev('ksw1','2026-12-10','KSW',['Adam K','Bart L'],'KSW Welterweight Championship'),
  ev('raf','2026-12-12','RIZIN',['Arman Tsarukyan','Z Z'],''),
  ev('far','2027-02-01','ONE Championship',['Far A','Far B'],'ONE World Championship'),
 ];
 const b=(id,eventId,a,c)=>({id,eventId,sport:'MMA',division:'Lightweight',fighters:[{name:a},{name:c}],winner:0,method:'KO/TKO',round:1});
 const results={results:[b('u','E1','Jiri Prochazka','Navajo Stirling'),b('c','E2','Nik Bagley','Bruno Souza'),b('p','E3','Vadim Nemkov','Sergei B'),b('p2','E3','Jack Della Maddalena','X Y')],
  events:[{id:'E1',name:'UFC Fight Night: Prochazka vs Stirling',date:'2026-11-21',status:'completed',mainBoutId:'u'},
   {id:'E2',name:'CW 213 London',date:'2026-11-14',status:'completed',mainBoutId:'c'},
   {id:'E3',name:'PFL Dubai',date:'2026-11-14',status:'completed',mainBoutId:'p'}]};
 const stories=[st('UFC 335 loses a fight'),st('PFL interim champ Johnny Eblen getting bored'),st('Arman Tsarukyan to compete in RAF Wrestling',null,{publishedAt:'2026-11-29T10:00:00Z'})];
 const ctx={area:'mma',now,events,results,stories,featured:{mma:[]},mmaFilter:F};
 const L=O.mmaLayers(ctx,F);
 assert.deepEqual(L.events.map(e=>e.id),['ufc1','pflau'],'Main layer: UFC cards and cards with an Australian or New Zealander');
 assert.deepEqual(L.results.events.map(e=>e.id),['E1','E3'],'Results: UFC, and other promotions only through a local fighter');
 assert.equal(L.results.events.find(e=>e.id==='E3').mainBoutId,'p2','A non-UFC event shows its local fighter\'s bout');
 assert.deepEqual(L.stories.map(a=>a.title),['UFC 335 loses a fight']);
 assert.deepEqual(L.elsewhere.map(x=>x.kind==='card'?x.event.id:x.story.title),['raf','Arman Tsarukyan to compete in RAF Wrestling'],'Big names: cards with UFC-roster names within 3 weeks, then stories; at most three');
 assert.ok(!L.elsewhere.some(x=>x.kind==='card'&&x.event.id==='ksw1'),'A title fight with no known name is not a big name (owner, 1 Dec 2026)');
 assert.equal(L.elsewhere[0].promo,'rizin','A card in the box opens the Fights page on its own promotion');
 const html=O.build(ctx,h);
 assert.match(html,/<h2>Big names elsewhere<\/h2><a href="#fights" data-mma-promo="else">Other promotions ›<\/a>/);
 assert.match(html,/data-mma-promo="rizin"/);
 assert.doesNotMatch(html,/data-mma-promo="ksw"/,'The KSW title fight with no known name is not shown');
 assert.doesNotMatch(html,/Some One vs Another Two/,'A routine non-UFC card is off the Overview');
 assert.doesNotMatch(html,/Nik Bagley/,'A routine non-UFC result is off the Overview');
 assert.match(html,/Robert Whittaker vs Someone Else/);
 assert.ok(html.indexOf('sov-else')>html.indexOf('Coming up')&&html.indexOf('sov-else')<html.indexOf('Latest news'),'The box sits after Coming up');
 // No box items: a plain Elsewhere link stays one tap away.
 const bare=O.build(Object.assign({},ctx,{events:[events[0]],stories:[]}),h);
 assert.match(bare,/<h2>Other promotions<\/h2><a href="#fights" data-mma-promo="else">/);
 // Top of the MMA Overview (owner, 1 Dec 2026): latest result, then the next UFC event as a hero, then the
 // biggest coming fight as a second hero in the same style; no "Next fight night" strip.
 const ppv=ev('ufc335','2026-12-12','UFC',['Charles Oliveira','Mateus Lopes'],'BMF title');
 const top=O.build(Object.assign({},ctx,{events:events.concat(ppv),featured:{mma:['ufc335']}}),h);
 const at=s=>top.indexOf(s);
 assert.doesNotMatch(top,/Next fight night/);
 assert.ok(at('Latest result')>-1&&at('Latest result')<at('<h1>Adesanya vs Magomedov'),'The latest result leads, then the next UFC event');
 assert.ok(at('<h1>Adesanya vs Magomedov')<at('<h2 class="sov-hero-t">Oliveira vs Lopes'),'The bigger PPV follows as a second hero');
 assert.equal((top.match(/<section class="sov-hero/g)||[]).length,2);
 assert.doesNotMatch(top.slice(at('<h1>Adesanya'),at('<h2 class="sov-hero-t">')),/Also coming up: [^<]*Oliveira/,'The first hero does not list the fight shown right below it');
 // When the next UFC event is also the biggest, there is one hero.
 assert.equal((O.build(Object.assign({},ctx,{featured:{mma:['ufc1']}}),h).match(/<section class="sov-hero/g)||[]).length,1);
 // No UFC event on the schedule: the next card in the main layer takes the hero.
 const noUfc=O.build(Object.assign({},ctx,{events:events.filter(e=>e.promotion!=='UFC')}),h);
 assert.match(noUfc,/<h1>Whittaker vs Else/);
 // Boxing is untouched.
 const box=O.build(Object.assign({},ctx,{area:'boxing'}),h);
 assert.doesNotMatch(box,/sov-else/);

 // ---- News page ----
 const page=NF.pageHTML({view:'mma',clusters:[],elsewhere:[stories[2]],promo:'main',now},h);
 assert.doesNotMatch(page,/UFC first|aria-label="MMA promotions"/,'No UFC first / Elsewhere switch (owner, 1 Dec 2026)');
 assert.match(page,/data-nwa-promo="else">All other promotions/,'The other promotions are one tap away from the box');
 assert.match(page,/Big names elsewhere/);
 const other=NF.pageHTML({view:'mma',clusters:[],elsewhere:[stories[2]],promo:'else',now},h);
 assert.doesNotMatch(other,/Big names elsewhere/);
 assert.match(other,/data-nwa-promo="main">‹ UFC news/,'And one tap back');
 assert.doesNotMatch(NF.pageHTML({view:'boxing',clusters:[],now},h),/nwa-promo/,'Boxing news has no promotion chips');
 const app=fs.readFileSync('assets/app-inline-2.js','utf8');
 assert.match(app,/const mmaLayer=a=>/);
 console.log('MMA Overview and News layers: UFC first, Australians, big names elsewhere, the rest one tap away passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
