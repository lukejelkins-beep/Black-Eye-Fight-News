'use strict';
// MMA promotion filter (owner, 1 Dec 2026, filter B): UFC first; UFC · Australians · Elsewhere.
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
 assert.equal(f.match('au','ufc',['Jack Della Maddalena']),false,'Before the country list loads, nobody is local');
 await f.ready;
 assert.equal(f.isReady(),true);

 // UFC
 assert.equal(f.match('ufc','ufc fight night',['A','B']),true);
 assert.equal(f.match('ufc','pfl',['A','B']),false);
 // Australians: any promotion, by fighter (accents, spacing and case ignored)
 assert.equal(f.match('au','ufc',['Islam Makhachev','Jack Della Maddalena']),true);
 assert.equal(f.match('au','pfl',['Robert  Whittaker','Someone']),true,'An Australian on a PFL card counts');
 assert.equal(f.match('au','ufc',['Carlos Ulberg']),true,'New Zealanders count');
 assert.equal(f.match('au','ufc',['Islam Makhachev','Someone']),false);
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
 assert.equal(f.inElsewhere('au'),false);
 assert.equal(f.inElsewhere('ufc'),false);

 // The Fights page builds the switch and opens on UFC.
 const app=fs.readFileSync('assets/app-inline-2.js','utf8');
 assert.match(app,/promotion:window\.BEFNMMAFilter\?\.DEFAULT\|\|'ufc'/);
 assert.match(app,/\[\['ufc','UFC'\],\['au','Australians'\],\['else','Elsewhere'\]\]/);
 assert.match(app,/\[\['else','All'\],\['pfl','PFL'\],\['one','ONE'\],\['ksw','KSW'\],\['rizin','RIZIN'\],\['cw','Cage Warriors'\]\]/);
 const html=fs.readFileSync('index.html','utf8');
 assert.ok(html.indexOf('assets/mma-filter.js')>-1&&html.indexOf('assets/mma-filter.js')<html.indexOf('assets/results.js'),'Filter loads before Results and Upcoming');
 console.log('MMA filter: UFC first, Australians across promotions, Elsewhere and single promotions passed');
})().catch(e=>{console.error(e);process.exitCode=1;});
