'use strict';
// MMA Overview first phone screen (owner, 1 Dec 2026, quick win 3): next fight night, then the latest result.
const assert = require('node:assert/strict');
const O = require('../assets/sport-overview.js');
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = { esc, safeURL: x => /^https:|^assets\/|^#/.test(x) ? esc(x) : '#', localImage: () => '' };
const ev = (id, date, sport, fighters) => ({ id, date, sport, promotion: 'UFC', location: 'Arena, City, Country', bouts: [{ section: 'main', fighters, division: 'Middleweight', note: '' }] });
const events = [ev('u1', '2026-12-05', 'mma', ['Israel Adesanya', 'Shara Magomedov']), ev('b1', '2026-12-05', 'boxing', ['A B', 'C D'])];
const bout = (id, sport) => ({ id, sport, division: 'Light Heavyweight', fighters: [{ name: 'Navajo Stirling' }, { name: 'Jiri Prochazka' }], winner: 0, method: 'KO/TKO (punch)', round: 2 });
const results = { results: [bout('m1', 'MMA'), bout('x1', 'Boxing')], events: [
  { id: 'E1', name: 'UFC Fight Night', date: '2026-11-21', status: 'completed', mainBoutId: 'm1' },
  { id: 'E2', name: 'Boxing night', date: '2026-11-21', status: 'completed', mainBoutId: 'x1' }] };
const base = { events, results, featured: {}, stories: [] };

// Hero is the upcoming fight: the latest result follows the next fight night strip, before the hero.
let html = O.build(Object.assign({ area: 'mma', now: Date.parse('2026-11-30T06:00:00Z') }, base), h);
const next = html.indexOf('Next fight night'), last = html.indexOf('Latest result'), hero = html.indexOf('class="sov-hero');
assert.ok(next > -1 && last > next && hero > last, 'Next fight night, then Latest result, then the hero');
assert.match(html, /<a class="sov-next sov-last" href="#results"><span class="sov-k">Latest result<\/span><b>Navajo Stirling beat Jiri Prochazka<\/b><span class="sov-next-when">KO\/TKO R2 · Light Heavyweight · UFC Fight Night · Sat 21 Nov<\/span><\/a>/);
assert.equal(html.split('sov-last').length - 1, 1, 'Shown once');
// Hero is that result (within 3 days): no second copy.
html = O.build(Object.assign({ area: 'mma', now: Date.parse('2026-11-22T06:00:00Z') }, base), h);
assert.doesNotMatch(html, /sov-last/);
// Boxing and the all-sports front page are unchanged.
assert.doesNotMatch(O.build(Object.assign({ area: 'boxing', now: Date.parse('2026-11-30T06:00:00Z') }, base), h), /sov-last/);
assert.doesNotMatch(O.buildFront(Object.assign({ now: Date.parse('2026-11-30T06:00:00Z'), heroOrder: ['mma', 'boxing', 'sumo'] }, base), h), /sov-last/);
console.log('MMA Overview first screen: next fight night and latest result passed');
