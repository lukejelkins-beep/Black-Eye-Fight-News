'use strict';
// BEFN pick review on finished bouts (owner, 1 Dec 2026): only a pick logged before the fight, scored from the result.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const P = require('../assets/fight-predictions.js');
const log = JSON.parse(fs.readFileSync(__dirname + '/fixtures/ufc-prediction-log-review.json', 'utf8'));
const ev = 'ufc-test-2026-12-05';
const done = (winner, kind, status = 'completed') => ({ winner, kind, status });

// Correct: favourite won, called a finish and it was a finish. Names in the result's order, accents and case ignored.
let r = P.pickReview(log, ev, ['Bravo Two', 'ALPHA ONE'], done(1, 'ko'));
assert.equal(r.name, 'Alpha One'); assert.equal(r.pct, 59); assert.equal(r.correct, true);
assert.deepEqual(r.finish, { early: true, pct: 55, happened: true, correct: true });
let html = P.reviewHTML(r);
assert.match(html, /BEFN pick/); assert.match(html, /<b>One 59%<\/b>/); assert.match(html, /55% ends early · it ended early/);
assert.equal((html.match(/is-right">Correct/g) || []).length, 2);

// Missed: the underdog won; called the distance (62%) and it went the distance.
r = P.pickReview(log, ev, ['Charlie Three', 'Delta Four'], done(1, 'dec'));
assert.equal(r.correct, false);
assert.deepEqual(r.finish, { early: false, pct: 62, happened: false, correct: true });
html = P.reviewHTML(r);
assert.match(html, /<b>Three 71%<\/b>/); assert.match(html, /is-wrong">Missed/); assert.match(html, /62% goes the distance · it went the distance/);

// The log's own score wins over the row: Hotel Eight won by submission, BEFN had Golf Seven and the distance.
r = P.pickReview(log, ev, ['Golf Seven', 'Hotel Eight'], done(0, 'dec'));
assert.equal(r.correct, false); assert.equal(r.finish.happened, true); assert.equal(r.finish.correct, false);

// An unknown method (DQ) gives a winner verdict but no ends-early verdict.
r = P.pickReview(log, ev, ['Echo Five', 'Foxtrot Six'], done(1, 'dq'));
assert.equal(r.correct, true); assert.equal(r.finish.happened, null); assert.equal(r.finish.correct, null);
assert.equal((P.reviewHTML(r).match(/fp-verdict/g) || []).length, 1);

// Draw and no contest: the pick is shown, no verdict at all.
for (const res of [done(null, 'draw', 'draw'), done(null, 'nc', 'no_contest'), done(0, 'draw', 'completed')]) {
  r = P.pickReview(log, ev, ['Echo Five', 'Foxtrot Six'], res);
  assert.equal(r.void, true); assert.equal(r.correct, null); assert.equal(r.finish.correct, null);
  assert.doesNotMatch(P.reviewHTML(r), /fp-verdict/); assert.match(P.reviewHTML(r), /no verdict, no winner/);
}
// A no contest the log already scored (winner null).
r = P.pickReview(log, ev, ['India Nine', 'Juliet Ten'], done(0, 'ko'));
assert.equal(r.void, true); assert.doesNotMatch(P.reviewHTML(r), /fp-verdict/);

// No logged pick: nothing at all (an earlier event, another bout, or no log).
assert.equal(P.pickReview(log, 'ufc-qatar-2026-11-21', ['Jiri Prochazka', 'Navajo Stirling'], done(1, 'ko')), null);
assert.equal(P.pickReview(log, ev, ['Alpha One', 'Somebody Else'], done(0, 'ko')), null);
assert.equal(P.pickReview(null, ev, ['Alpha One', 'Bravo Two'], done(0, 'ko')), null);
assert.equal(P.reviewHTML(null), '');
// Before a result there is nothing to review.
assert.equal(P.pickReview(log, ev, ['Alpha One', 'Bravo Two'], null), null);

// The key matches scripts/update-ufc-prediction-log.py (sorted folded names) and the real log starts 26 Nov 2026.
assert.equal(P.logKey('e', ['Zoë B', 'Ann A']), 'e|anna|zoeb');
const real = JSON.parse(fs.readFileSync(__dirname + '/../data/ufc-prediction-log.json', 'utf8'));
assert.ok(real.since >= '2026-11-26' && real.entries.every(e => e.key === P.logKey(e.eventId, e.fighters)));
assert.equal(P.methodKind('KO/TKO (Punch)'), 'ko'); assert.equal(P.methodKind('Submission (rear-naked choke)'), 'sub');
assert.equal(P.methodKind('Unanimous decision'), 'dec'); assert.equal(P.methodKind('Draw'), 'other');
console.log('BEFN pick review: correct, missed, no pick, draw and no contest passed');
