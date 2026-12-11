// node --test tests/test-credential-icons.cjs
// Every credential a fighter profile can list has its own icon (owner, 11 Dec 2026), and the icons reach the
// chips, the Honours rows and the Credentials section.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const I=require('../assets/credential-icons.js');

test('every sport and kind in the published credentials data has a sport icon, not the fallback medal',()=>{
 const dir=path.join(root,'data/ufc-credentials-display');
 const kinds=new Set();
 for(const f of fs.readdirSync(dir)){
  if(f==='index.json')continue;
  const r=JSON.parse(fs.readFileSync(path.join(dir,f),'utf8'));
  for(const d of r.disciplines||[])kinds.add(d.key);
  for(const t of r.otherTitles||[])kinds.add('other:'+String(t.body).toLowerCase());
 }
 const am=JSON.parse(fs.readFileSync(path.join(root,'data/ufc-amateur-credentials.json'),'utf8'));
 for(const v of Object.values(am.fighters))for(const r of v.rows||[])kinds.add(String(r.sport).toLowerCase());
 // The older source-linked kinds in assets/fighter-insights.js.
 for(const k of ['bjj','ncaa','olympic-judo','adcc','sambo','golden-gloves','olympics','champion'])kinds.add(k);
 const missing=[...kinds].filter(k=>I.keyFor(k)==='medal');
 assert.deepEqual(missing,[],'kinds with no icon: '+missing.join(', '));
});

test('the icon follows the sport, not only the card key',()=>{
 assert.equal(I.keyFor('kickboxing','Muay Thai'),'muaythai');
 assert.equal(I.keyFor('kickboxing','Muay Thai and Kickboxing'),'kickboxing');
 assert.equal(I.keyFor('kickboxing','Sanda'),'kickboxing');
 assert.equal(I.keyFor('other:kyokushin karate'),'karate');
 assert.equal(I.keyFor('other:pro mma'),'cage');
 assert.equal(I.keyFor('champion'),'title');
 for(const [k,v] of [['Shukun-sho','star'],['Kanto-sho','flame'],['Gino-sho','target'],['yusho','trophy']])assert.equal(I.keyFor(k),v);
});

test('BJJ and judo belts take the belt colour from the wording; other icons take none',()=>{
 assert.match(I.iconHTML('bjj',{label:'BJJ black belt'}),/data-ci-belt="black".*--ci-belt:#181a1e;--ci-bar:#b3001b/);
 assert.match(I.iconHTML('bjj',{label:'BJJ purple belt'}),/--ci-belt:#843fc8;--ci-bar:#14181c/);
 assert.match(I.iconHTML('judo',{label:'Judo brown belt'}),/data-ci-belt="brown"/);
 assert.doesNotMatch(I.iconHTML('kickboxing',{label:'Kickboxing black belt'}),/--ci-belt/);
 assert.doesNotMatch(I.iconHTML('bjj',{label:'BJJ'}),/--ci-belt/);
});

test('icons are decorative: hidden from screen readers, outline strokes only, no emoji',()=>{
 for(const key of Object.keys(I.paths)){
  const html=I.iconHTML(key);
  assert.match(html,/aria-hidden="true"/);
  assert.match(html,/stroke="currentColor"/);
  assert.doesNotMatch(html,/[\u{1F300}-\u{1FAFF}]/u);
 }
});

test('chips, Honours rows and the Credentials section draw the sport icon',()=>{
 globalThis.BEFNCredIcons=I;
 delete require.cache[require.resolve('../assets/fighter-credentials.js')];
 const CR=require('../assets/fighter-credentials.js');
 assert.match(CR.chipHTML('BJJ black belt',{kind:'bjj'}),/data-ci="bjj"/);
 assert.match(CR.legacyListHTML([{kind:'golden-gloves',level:'national'}]),/data-ci="boxing"/);
 const rec={schema:1,slug:'x',disciplines:[
  {key:'bjj',label:'Brazilian jiu-jitsu',rank:'Black belt',headline:'BJJ black belt',status:'verified',claims:[{text:'Black belt',url:'https://a.example/x',source:'A'}],levels:[]},
  {key:'wrestling',label:'Wrestling',headline:'Wrestling',status:'claimed',claims:[{text:'Wrestled',url:'https://b.example/x',source:'B'}],levels:[]}]};
 const amateur={badges:[{sport:'Combat sambo',label:'World champion',medal:'gold'}],
  rows:[{sport:'Combat sambo',medal:'gold',place:1,edition:'Worlds',year:2019}]};
 const hero=CR.honoursHTML(CR.heroItems(rec,[],amateur));
 assert.match(hero,/is-medal[^>]*>.*data-ci="sambo"/s,'a medal carries its sport as a badge');
 assert.match(hero,/befn-hon-mark is-tick is-icon"><span class="befn-ci is-coin" data-ci="bjj"/);
 assert.match(hero,/befn-hon-mark is-out is-icon"><span class="befn-ci is-coin" data-ci="wrestling"/);
 globalThis.BEFNAmateur={rowHTML:()=>'<li></li>',placeHTML:m=>'<span class="befn-cred-place is-medal is-'+m+'"><img alt=""></span>'};
 const section=CR.sectionHTML(rec,amateur);
 assert.match(section,/befn-cred-place is-medal is-gold"><img alt=""><span class="befn-ci befn-ci-badge" data-ci="sambo"/);
 assert.match(section,/befn-cred-icon"><span class="befn-ci is-coin" data-ci="bjj" data-ci-belt="black"/);
 delete globalThis.BEFNAmateur;
});

test('without the icon file the old marks are drawn, so a stale cached page still works',()=>{
 delete globalThis.BEFNCredIcons;
 delete require.cache[require.resolve('../assets/fighter-credentials.js')];
 const CR=require('../assets/fighter-credentials.js');
 assert.doesNotMatch(CR.chipHTML('BJJ black belt',{kind:'bjj'}),/befn-ci/);
 const rec={schema:1,slug:'x',disciplines:[{key:'bjj',label:'Brazilian jiu-jitsu',rank:'Black belt',headline:'BJJ black belt',status:'verified',claims:[],levels:[]}]};
 assert.match(CR.honoursHTML(CR.heroItems(rec,[],null)),/befn-hon-mark is-tick" aria-hidden="true"><\/span>/);
});

test('pages load the icon file before the scripts that use it',()=>{
 const index=fs.readFileSync(path.join(root,'index.html'),'utf8');
 assert.ok(index.indexOf('assets/credential-icons.js')>-1&&index.indexOf('assets/credential-icons.js')<index.indexOf('assets/fighter-credentials.js'));
 assert.match(index,/assets\/credential-icons\.css/);
 const sumo=fs.readFileSync(path.join(root,'sumo.html'),'utf8');
 assert.ok(sumo.indexOf('assets/credential-icons.js')>-1&&sumo.indexOf('assets/credential-icons.js')<sumo.indexOf('src="assets/sumo.js'));
 const sumoJs=fs.readFileSync(path.join(root,'assets/sumo.js'),'utf8');
 assert.match(sumoJs,/credIcon\('yusho',\{tag:'i'\}\)/);
 assert.match(sumoJs,/iconHTML\?\.\(kind,\{coin:true,\.\.\.opts\}\)/);
 assert.match(sumoJs,/careerInfoTile\(k,v,'',credIcon\(k\)\)/);
 const profile=fs.readFileSync(path.join(root,'assets/fighter-profile-a.js'),'utf8');
 assert.match(profile,/CI\.iconHTML\("title",\{coin:true\}\)/);
});

test('the sumo career strip icon is an <i>, so the strip still has one span per label',()=>{
 const CI=require('../assets/credential-icons.js');
 const html=CI.iconHTML('yusho',{tag:'i'});
 assert.match(html,/^<i class="befn-ci" data-ci="trophy"[^>]*>.*<\/i>$/);
 assert.doesNotMatch(html,/<span/);
 assert.match(CI.iconHTML('yusho'),/^<span class="befn-ci"/);
});

test('the medallion: rim, dotted ring and the icon struck small in the middle; chips and medal badges stay bare',()=>{
 const CI=require('../assets/credential-icons.js');
 const c=CI.iconHTML('boxing',{coin:true});
 assert.match(c,/^<span class="befn-ci is-coin" data-ci="boxing"/);
 assert.match(c,/<circle class="ci-rim"[^>]*style="fill:var\(--ci-face,none\)"/);
 assert.match(c,/<circle class="ci-dots"/);
 assert.match(c,/<g transform="translate\(6\.5 6\.5\) scale\(\.458\)"/);
 assert.doesNotMatch(CI.iconHTML('boxing'),/ci-rim|is-coin/);
 const CR=require('../assets/fighter-credentials.js');
 assert.doesNotMatch(CR.chipHTML('Golden Gloves',{kind:'boxing'}),/is-coin/);
});
