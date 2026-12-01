/* Fights tab URLs survive reload and sharing (audit D02). */
const assert = require('assert');
const R = require('../assets/fights-route.js');
const cases = [
  ['#fights', 'upcoming', '#fights'],
  ['#fights/results', 'results', '#fights/results'],
  ['#fights/upcoming', 'upcoming', '#fights'],
  ['#fights/nonsense', 'upcoming', '#fights'],
  ['#results', 'results', '#fights/results'],
  ['#calendar', 'upcoming', '#fights'],
];
for (const [hash, view, canonical] of cases) assert.deepStrictEqual(R.parse(hash), { view, canonical }, hash);
for (const hash of ['', '#', '#home', '#news', '#champions', '#fighter/ufc--x', '#resultsx']) assert.strictEqual(R.parse(hash), null, hash);
// The canonical URL for each tab parses back to that tab, so a reload lands where the reader was.
for (const view of ['upcoming', 'results']) assert.strictEqual(R.parse(R.hashFor(view)).view, view);
assert.strictEqual(R.hashFor('bogus'), '#fights');
// #fights/results/<event id> opens Results with that card (the Overview's Latest result, 2 Dec 2026).
assert.deepStrictEqual(R.parse('#fights/results/ufc-cortes-walker-2026-11-07'), { view: 'results', canonical: '#fights/results/ufc-cortes-walker-2026-11-07', id: 'ufc-cortes-walker-2026-11-07' });
assert.deepStrictEqual(R.parse('#results/E1'), { view: 'results', canonical: '#fights/results/E1', id: 'E1' });
assert.deepStrictEqual(R.parse('#fights/results/%3Cx%3E'), { view: 'results', canonical: '#fights/results' }, 'an unusual id is dropped');
console.log('fights route: ok');
