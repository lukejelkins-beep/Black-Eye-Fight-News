/* Upcoming Overview cards are dated and counted down by the reader's day of the main card (owner, 3 Dec 2026: "the date
   is wrong its on sunday in aus so in 3 days"), not the venue's calendar date. */
const assert = require('assert');
// The browser helpers the page has: the reader's day (here Sydney) and the Fights page's main-card day.
global.FightTime = { dayKey: d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Australia/Sydney', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d) };
global.UpcomingCards = { auDay: e => e.segments ? FightTime.dayKey(new Date(e.segments[0].startAt)) : e.date };
const O = require('../assets/sport-overview.js');
// Riyadh, Sat 5 Dec at the venue; main card 20:00 UTC = Sun 6 Dec 07:00 in Sydney. Now: Thu 3 Dec 21:49 in Sydney.
const riyadh = { id: 'r', date: '2026-12-05', segments: [{ section: 'main', startAt: '2026-12-05T20:00:00Z' }] };
const now = Date.parse('2026-12-03T10:49:00Z');
assert.strictEqual(O.evDay(riyadh), '2026-12-06');
assert.strictEqual(O.daysUntil(O.evDay(riyadh), now), 3, 'Sunday in Sydney is in 3 days');
// No published start time: the venue date stays.
assert.strictEqual(O.evDay({ id: 'x', date: '2026-12-11' }), '2026-12-11');
// Fights page headline kicker uses the same day as its countdown.
const src = require('fs').readFileSync(require('path').join(__dirname, '../assets/upcoming-cards.js'), 'utf8');
assert.ok(/const day=new Date\(auDay\(e\)\+'T12:00:00Z'\)/.test(src), 'Fights card date is the reader\'s day');
assert.ok(/return \{render,load,valid,auDay\}/.test(src));
console.log('overview local day ok');
