'use strict';
// News labels (owner, 1 Dec 2026, quick win 6): a date and a promotion, else sport, label on every MMA and boxing
// story. The promotion comes only from what the story says; headlines are shown unchanged.
const assert = require('node:assert/strict');
const L = require('../assets/news-labels.js');
const NF = require('../assets/news-front.js');
const O = require('../assets/sport-overview.js');
const RN = require('../assets/related-news.js');
const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = { esc, safeURL: x => /^https:|^assets\/|^#/.test(x) ? esc(x) : '#', localImage: () => '' };
const st = (sport, title, extra) => Object.assign({ sport, title, source: 'Sherdog', url: 'https://example.com/' + encodeURIComponent(title), publishedAt: '2026-11-30T10:00:00Z' }, extra || {});

// Labels: only what the story says.
assert.deepEqual(L.label(st('mma', 'Damian Pinas gets new UFC 335 opponent')), { sport: 'MMA', promotion: 'UFC' });
assert.equal(L.label(st('mma', 'Conor McGregor wants one move added')).promotion, '', 'The word "one" is not ONE');
assert.equal(L.label(st('mma', "Israel Adesanya: 'I love the state I'm in'")).promotion, '', 'No promotion is guessed from a name');
assert.equal(L.label(st('mma', 'How To Watch ONE SAMURAI 6 Live')).promotion, 'ONE');
assert.equal(L.label(st('mma', 'Full Card Revealed For The Inner Circle 41', { source: 'ONE MMA' })).promotion, 'ONE', 'A promotion\'s own site');
assert.equal(L.label(st('mma', 'Eblen getting bored', { summaryPoints: ['PFL interim champion Johnny Eblen …'] })).promotion, 'PFL', 'First summary line');
assert.equal(L.label(st('mma', 'Eblen getting bored', { summaryPoints: ['Nothing here.', 'PFL later.'] })).promotion, '', 'Only the first summary line');
assert.equal(L.label(st('boxing', 'Bob Arum Blocks Matchroom From Hijacking Shakur Stevenson')).promotion, 'Matchroom');
assert.deepEqual(L.label(st('boxing', 'Tyson Fury cleared to fight')), { sport: 'Boxing', promotion: '' }, 'Sport only when no promotion is named');
assert.equal(L.label(st('boxing', 'UFC star talks boxing')).promotion, '', 'Boxing stories use boxing promoters only');
assert.equal(L.label(st('boxing', 'Fighters look at the top rank')).promotion, '', 'Promoter names are matched with their capitals');
assert.equal(L.shortDate('2026-11-30T10:00:00Z', 'Australia/Melbourne'), 'Mon 30 Nov');

// News page: the promotion after the sport; the sport alone for no promotion; headline text untouched.
const title = 'Unbeaten heavyweight’s fight disappears from UFC lineup';
const page = NF.pageHTML({ view: 'all', now: Date.parse('2026-11-30T12:00:00Z'),
  clusters: [st('mma', title), st('boxing', 'Tyson Fury cleared to fight')].map(story => ({ story, others: [], size: 1 })) }, h);
assert.match(page, /<span class="nwa-sport nwa-sp-mma">MMA<\/span><span class="nwa-dot" aria-hidden="true">·<\/span><span class="nwa-promo-tag">UFC<\/span>/);
assert.match(page, /<span class="nwa-sport nwa-sp-boxing">Boxing<\/span><span class="nwa-dot" aria-hidden="true">·<\/span><span class="nwa-src">/);
assert.ok(page.includes('>' + title + '</h3>'), 'The headline is shown as published');
assert.equal((page.match(/<time datetime="2026-11-30T10/g) || []).length, 2, 'Every story has its date');

// Overview and front page cards: promotion or sport, publisher, date.
const ctx = { area: 'mma', now: Date.parse('2026-11-30T12:00:00Z'), events: [], results: { results: [], events: [] }, stories: [st('mma', title), st('mma', 'Video: slam knockout')] };
const ov = O.build(ctx, h);
assert.match(ov, /<span class="sov-ev">UFC · Sherdog · [A-Z][a-z]{2} 30 Nov<\/span><strong>Unbeaten heavyweight’s fight disappears from UFC lineup<\/strong>/);
assert.match(ov, /<span class="sov-ev">MMA · Sherdog · [A-Z][a-z]{2} 30 Nov<\/span>/, 'No promotion named: the sport');
const fp = O.buildFront(Object.assign({}, ctx, { heroOrder: ['mma', 'boxing', 'sumo'] }), h);
assert.match(fp, /fp-mma">MMA<\/span><span class="sov-ev">UFC · Sherdog · [A-Z][a-z]{2} 30 Nov<\/span>/);
assert.match(fp, /fp-mma">MMA<\/span><span class="sov-ev">Sherdog · [A-Z][a-z]{2} 30 Nov<\/span>/, 'The front page tag already names the sport');

// Related news on profiles and cards.
const rn = RN.relatedHTML([{ story: st('mma', 'Navajo Stirling at UFC 335'), matched: ['Navajo Stirling'] }, { story: st('boxing', 'Fury talks'), matched: ['Tyson Fury'] }], h);
assert.match(rn, /<span class="rn-promo">UFC<\/span> · <span class="rn-source">/);
assert.match(rn, /<span class="rn-promo">Boxing<\/span> · <span class="rn-source">/);
console.log('News labels: promotion or sport and date on every MMA and boxing story passed');
