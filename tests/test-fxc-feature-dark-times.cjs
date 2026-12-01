// The headline-fight card on the Fights page has a dark summary; its start-time values must not stay ink.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const css = fs.readFileSync(path.join(__dirname, '..', 'assets', 'fights-cards.css'), 'utf8');
const dark = css.match(/\.fxc-feature details\.upcoming-event>summary\.fxc-head\{[^}]*background:var\(--fx-dark\)/);
assert.ok(dark, 'feature summary is still the dark band this test guards');
const rule = css.match(/\.fxc-feature \.upcoming-hero-times :is\(([^)]*)\)\{color:#fff!important\}/);
assert.ok(rule, 'feature card start-time values are painted white');
assert.ok(rule[1].split(',').includes('strong'), 'the <strong> clock values are covered');
// Light cards keep the ink colour from fights-page.css.
const page = fs.readFileSync(path.join(__dirname, '..', 'assets', 'fights-page.css'), 'utf8');
assert.ok(/\.fights-unified \.upcoming-hero-times strong,[^{]*\{color:var\(--fp-ink\)\}/.test(page), 'light cards keep ink clock values');
console.log('test-fxc-feature-dark-times: ok');
