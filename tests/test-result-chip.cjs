/* Result chips (owner, 4 Dec 2026): how it ended in place of W and L, everywhere. */
const assert = require('assert');
const C = require('../assets/result-chip.js');
const cases = [['W', 'KO R2', 'KO'], ['W', 'TKO R1', 'TKO'], ['W', 'RTD R7', 'TKO'], ['L', 'UD 12', 'DEC'], ['L', 'SD 10', 'DEC'],
  ['W', 'MD', 'DEC'], ['W', 'PTS 8', 'DEC'], ['L', 'TD', 'DEC'], ['W', 'Decision', 'DEC'], ['W', 'DQ R5', 'DQ'],
  ['W', 'KO/TKO (Punches)', 'KO/TKO'], ['W', 'Submission (Rear-Naked Choke)', 'SUB'], ['L', 'Unanimous decision', 'DEC'],
  ['W', 'TKO (round not verified)', 'TKO'], ['W', 'Stoppage', 'KO/TKO'], ['W', 'Doctor stoppage', 'TKO'],
  ['D', 'MD 12', 'DRAW'], ['NC', 'No contest (revised)', 'NC'], ['W', '', 'W'], ['L', 'Something else', 'L'], ['WIN', 'KO', 'KO']];
for (const [o, m, want] of cases) assert.strictEqual(C.code(o, m), want, o + ' ' + m);
assert.strictEqual(C.label('W', 'TKO R1'), 'Win by TKO');
assert.strictEqual(C.label('L', 'UD'), 'Loss by decision');
assert.strictEqual(C.label('D', 'SD'), 'Draw');
assert.deepStrictEqual(['W', 'L', 'D', 'NC'].map(C.kind), ['w', 'l', 'd', 'nc']);
console.log('result chips: ok');
