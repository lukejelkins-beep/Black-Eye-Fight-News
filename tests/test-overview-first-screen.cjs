'use strict';
// Top of the boxing and MMA Overviews (owner, 1 Dec 2026): the latest result strip, then the next fight night as a
// poster hero, then the biggest coming fight as a second hero. Same layout on both sports; no "Next fight night" strip.
const assert = require('node:assert/strict');
const O = require('../assets/sport-overview.js');
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = { esc, safeURL: x => /^https:|^assets\/|^#/.test(x) ? esc(x) : '#', localImage: () => '' };
const ev = (id, date, sport, fighters, promotion) => ({ id, date, sport, promotion: promotion || 'UFC', location: 'Arena, City, Country', bouts: [{ section: 'main', fighters, division: 'Middleweight', note: '' }] });
const events = [ev('u1', '2026-12-05', 'mma', ['Israel Adesanya', 'Shara Magomedov']), ev('b1', '2026-12-04', 'boxing', ['Adam Azim', 'Gabriel Valenzuela'], 'BOXXER'),
  ev('b2', '2026-12-11', 'boxing', ['Tyson Fury', 'Anthony Joshua'], 'Netflix')];
const bout = (id, sport, a, b) => ({ id, sport, division: 'Heavyweight', fighters: [{ name: a }, { name: b }], winner: 0, method: 'KO/TKO (punch)', round: 2 });
const results = { results: [bout('m1', 'MMA', 'Navajo Stirling', 'Jiri Prochazka'), bout('x1', 'Boxing', 'Agit Kabayel', 'Nelson Hysa')], events: [
  { id: 'E1', name: 'UFC Fight Night', date: '2026-11-21', status: 'completed', mainBoutId: 'm1' },
  { id: 'E2', name: 'Kabayel vs Hysa', date: '2026-11-28', status: 'completed', mainBoutId: 'x1' }] };
const base = { events, results, featured: { boxing: ['b2'] }, stories: [] };
const order = (html, marks) => marks.map(m => html.indexOf(m)).every((i, k, a) => i > -1 && (k === 0 || i > a[k - 1]));

// MMA: Latest result, then the next UFC event as the hero.
let html = O.build(Object.assign({ area: 'mma', now: Date.parse('2026-11-30T06:00:00Z') }, base), h);
assert.doesNotMatch(html, /Next fight night/);
assert.ok(order(html, ['Latest result', '<h1>Adesanya vs Magomedov']), 'Latest result, then the next UFC event');
assert.match(html, /<a class="sov-next sov-last" href="#fights\/results\/E1"><span class="sov-k">Latest result<\/span><b>Navajo Stirling beat Jiri Prochazka<\/b><span class="sov-next-when">KO\/TKO R2 · Heavyweight · UFC Fight Night · Sat 21 Nov<\/span><\/a>/);
assert.equal(html.split('sov-last').length - 1, 1, 'Shown once');
// A result one day old is still the strip, not the hero.
html = O.build(Object.assign({ area: 'mma', now: Date.parse('2026-11-22T06:00:00Z') }, base), h);
assert.match(html, /sov-last/); assert.doesNotMatch(html, /stops Prochazka/);

// Boxing, the same way, three days after Kabayel–Hysa: strip, the next card's hero, then the featured fight.
html = O.build(Object.assign({ area: 'boxing', now: Date.parse('2026-12-01T06:00:00Z') }, base), h);
assert.doesNotMatch(html, /Next fight night/); assert.doesNotMatch(html, /Kabayel stops Hysa/);
assert.ok(order(html, ['Agit Kabayel beat Nelson Hysa', '<h1>Azim vs Valenzuela', '<h2 class="sov-hero-t">Fury vs Joshua']), 'boxing: strip, next card, featured fight');
assert.equal((html.match(/<section class="sov-hero/g) || []).length, 2);
assert.ok((html.match(/Also coming up/g) || []).length <= 1, '"Also coming up" appears once at most, on the first hero');

// The all-sports front page is unchanged.
assert.doesNotMatch(O.buildFront(Object.assign({ now: Date.parse('2026-11-30T06:00:00Z'), heroOrder: ['mma', 'boxing', 'sumo'] }, base), h), /sov-last/);
console.log('Overview top: latest result strip, next card hero, biggest fight hero, on boxing and MMA passed');
