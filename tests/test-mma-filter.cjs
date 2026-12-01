'use strict';
// MMA promotion filter (owner, 1 Dec 2026, filter B): UFC first; UFC | Elsewhere (the Australians option was removed
// the same day; local fighters get an AUS / NZ marker instead).
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const countries={schema:1,fighters:{jackdellamaddalena:'au',carlosulberg:'nz',islammakhachev:'ru',robertwhittaker:'au'}};
const sandbox={window:{},fetch:async url=>{assert.equal(url,'data/ufc-fighter-countries.json');return {ok:true,json:async()=>countries};}};
vm.runInNewContext(fs.readFileSync('assets/mma-filter.js','utf8'),sandbox);
const f=sandbox.window.BEFNMMAFilter;

(async()=>{
 assert.equal(f.DEFAULT,'ufc','MMA opens on the UFC');
 assert.equal(f.mode('nonsense'),'ufc','Unknown modes fall back to the UFC');
 assert.equal(f.isReady(),false);
 assert.equal(f.hasLocal(['Jack Della Maddalena']),false,'Before the country list loads, nobody is local');
 assert.equal(f.localTag('Jack Della Maddalena'),'');
 await f.ready;
 assert.equal(f.isReady(),true);

 // UFC
 assert.equal(f.match('ufc','ufc fight night',['A','B']),true);
 assert.equal(f.match('ufc','pfl',['A','B']),false);
 // Australians is no longer a mode: a saved or linked "au" falls back to the UFC.
 assert.equal(f.MODES.includes('au'),false);
 assert.equal(f.mode('au'),'ufc','A saved "au" opens on the UFC');
 assert.equal(f.match('au','pfl',['Robert Whittaker']),false,'"au" behaves as UFC');
 assert.equal(f.match('au','ufc fight night',[]),true);
 // Local fighters, any promotion (accents, spacing and case ignored): the marker and the Overview's main layer.
 assert.equal(f.hasLocal(['Islam Makhachev','Jack Della Maddalena']),true);
 assert.equal(f.hasLocal(['Robert  Whittaker','Someone']),true,'An Australian on a PFL card counts');
 assert.equal(f.hasLocal(['Islam Makhachev','Someone']),false);
 assert.equal(f.localCode('Jack Della Maddalena'),'AUS');
 assert.equal(f.localCode('Carlos Ulberg'),'NZ','New Zealanders count');
 assert.equal(f.localCode('Islam Makhachev'),'');
 assert.equal(f.localTag('Carlos Ulberg'),'<abbr class="befn-local" title="New Zealander">NZ</abbr>');
 assert.equal(f.localTag('Islam Makhachev'),'');
 // Elsewhere
 assert.equal(f.match('else','pfl',[]),true);
 assert.equal(f.match('else','one championship',[]),true);
 assert.equal(f.match('else','ufc',[]),false,'Elsewhere leaves the UFC out');
 assert.equal(f.match('pfl','pfl',[]),true);
 assert.equal(f.match('pfl','ksw',[]),false);
 assert.equal(f.match('cw','cage warriors',[]),true);
 assert.equal(f.match('all','ufc',[]),true);
 assert.equal(f.inElsewhere('else'),true);
 assert.equal(f.inElsewhere('rizin'),true);
 assert.equal(f.inElsewhere('ufc'),false);

 // The Fights page builds the switch and opens on UFC.
 const app=fs.readFileSync('assets/app-inline-2.js','utf8');
 assert.match(app,/promotion:window\.BEFNMMAFilter\?\.DEFAULT\|\|'ufc'/);
 assert.match(app,/\[\['ufc','UFC'\],\['else','Other'\]\]\.map\(seg\)/); // owner, 1 Dec 2026: "perhaps it should be 'other'"
 assert.doesNotMatch(app,/Australians'\]/,'No Australians option on the switch');
 assert.match(app,/fightDesk\.promotion=mf\.mode\(fightDesk\.promotion\)/,'An old "au" falls back when the switch is drawn');
 assert.match(app,/\[\['else','All'\],\['pfl','PFL'\],\['one','ONE'\],\['ksw','KSW'\],\['rizin','RIZIN'\],\['cw','Cage Warriors'\]\]/);
 const html=fs.readFileSync('index.html','utf8');
 assert.ok(html.indexOf('assets/mma-filter.js')>-1&&html.indexOf('assets/mma-filter.js')<html.indexOf('assets/results.js'),'Filter loads before Results and Upcoming');
 console.log('MMA filter: UFC | Elsewhere, au falls back to UFC, AUS / NZ markers, single promotions passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
