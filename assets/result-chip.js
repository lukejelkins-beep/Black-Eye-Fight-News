/* Result chips (owner, 1 Dec 2026, extended 4 Dec 2026: "anywhere on the website there is w or l icons i need them to
 * have green red or grey for ko sub tko dec"). The colour gives the result (win green, loss blood red, draw and no
 * contest grey) and the chip says how it ended. One rule for every page that still drew a bare W or L.
 *   BEFNResultChip.code('W', 'KO R2')  -> 'KO'     code('L', 'UD 12') -> 'DEC'   code('D', 'MD') -> 'DRAW'
 *   BEFNResultChip.kind('W') -> 'w'  ('L' 'l', 'D' 'd', 'NC' 'nc')
 *   BEFNResultChip.label('W', 'TKO R1') -> 'Win by TKO'
 * A method the rule cannot read leaves the letter (W, L), never a guess. */
(function (root) {
  'use strict';
  const norm = o => {
    const t = String(o || '').trim().toUpperCase();
    return t === 'WIN' ? 'W' : t === 'LOSS' ? 'L' : t === 'DRAW' ? 'D' : t === 'NO CONTEST' ? 'NC' : t;
  };
  function how(method) {
    const m = String(method || '').toUpperCase();
    if (!m) return '';
    if (/\bDQ\b|DISQUALIF/.test(m)) return 'DQ';
    if (/\bSUB\b|SUBMISSION|CHOKE|ARMBAR|TAP\b|TAPPED|\bSUB_/.test(m)) return 'SUB';
    if (/KO\/TKO|KO_TKO/.test(m)) return 'KO/TKO';
    if (/\bTKO\b|TECHNICAL KNOCKOUT|\bRTD\b|RETIRE|CORNER|DOCTOR/.test(m)) return 'TKO';
    if (/\bKO\b|KNOCKOUT/.test(m)) return 'KO';
    if (/STOPPAGE/.test(m)) return 'KO/TKO';
    if (/DEC|\bUD\b|\bSD\b|\bMD\b|\bTD\b|\bPTS\b|POINTS/.test(m)) return 'DEC';
    return '';
  }
  function code(outcome, method) {
    const o = norm(outcome);
    if (o === 'NC') return 'NC';
    if (o === 'D') return 'DRAW';
    return (o === 'W' || o === 'L') && how(method) || o || '';
  }
  const kind = outcome => { const o = norm(outcome); return o === 'W' ? 'w' : o === 'L' ? 'l' : o === 'NC' ? 'nc' : 'd'; };
  const WORDS = { KO: 'KO', TKO: 'TKO', 'KO/TKO': 'KO or TKO', SUB: 'submission', DEC: 'decision', DQ: 'disqualification' };
  function label(outcome, method) {
    const o = norm(outcome), h = how(method);
    return (o === 'W' ? 'Win' : o === 'L' ? 'Loss' : o === 'NC' ? 'No contest' : 'Draw') + ((o === 'W' || o === 'L') && WORDS[h] ? ' by ' + WORDS[h] : '');
  }
  const api = { code, kind, label, how };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BEFNResultChip = api;
})(typeof window !== 'undefined' ? window : globalThis);
