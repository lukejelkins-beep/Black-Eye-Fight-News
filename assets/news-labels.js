/* Promotion labels for news stories (owner, 1 Dec 2026, MMA site review quick win 6: "names-first
 * headlines with a date and promotion on every story"). BEFN shows publishers' headlines as they are, so
 * the label comes only from what the story itself says: the promotion its headline names, else its
 * publisher when that is the promotion's own site (ONE, Cage Warriors, UFC), else its first summary line.
 * Nothing is inferred from fighter names. When no promotion is named the label is the sport alone.
 * MMA: UFC, PFL (Bellator), ONE, KSW, RIZIN, Cage Warriors, BKFC, RAF. "ONE" must be in capitals, so
 * the word "one" in a headline is not ONE Championship. Boxing: the promoters named in the story.
 * Pure: the page and the tests call label(story). */
(function (root) {
  'use strict';
  const SPORT = { boxing: 'Boxing', mma: 'MMA' };
  const MMA = [
    ['UFC', /\bUFC\b|Ultimate Fighting Championship|Dana White'?s Contender Series|\bDWCS\b/i],
    ['PFL', /\bPFL\b|Professional Fighters League|\bBellator\b/i],
    ['ONE', /\bONE\b|\bOne Championship\b/],
    ['KSW', /\bKSW\b/],
    ['RIZIN', /\bRIZIN\b/i],
    ['Cage Warriors', /\bCage Warriors\b/i],
    ['BKFC', /\bBKFC\b|Bare Knuckle Fighting Championship/i],
    ['RAF', /\bRAF\b|Real American Freestyle/]
  ];
  const BOXING = [
    ['Matchroom', /\bMatchroom\b/i],
    ['Top Rank', /\bTop Rank\b/],
    ['Queensberry', /\bQueensberry\b/i],
    ['PBC', /\bPBC\b|Premier Boxing Champions/i],
    ['Golden Boy', /\bGolden Boy\b/],
    ['Riyadh Season', /\bRiyadh Season\b/i],
    ['Zuffa Boxing', /\bZuffa Boxing\b/i],
    ['MVP', /\bMost Valuable Promotions\b/i],
    ['Boxxer', /\bBoxxer\b/i],
    ['Misfits', /\bMisfits Boxing\b/i],
    ['No Limit', /\bNo Limit Boxing\b|\bNo Limit Promotions\b/i],
    ['Wasserman', /\bWasserman\b/i]
  ];
  const named = (list, text) => { const t = String(text || ''); const hit = list.find(([, re]) => re.test(t)); return hit ? hit[0] : ''; };
  /* { sport: 'MMA' | 'Boxing' | '', promotion: 'UFC' | … | '' } */
  function label(a) {
    const s = String(a && a.sport || '').toLowerCase(), list = s === 'mma' ? MMA : s === 'boxing' ? BOXING : null;
    if (!list) return { sport: SPORT[s] || '', promotion: '' };
    const first = Array.isArray(a.summaryPoints) ? a.summaryPoints[0] : '';
    return { sport: SPORT[s], promotion: named(list, a.title) || named(list, a.source) || named(list, first) };
  }
  /* The story's date in the visitor's own time zone: "Tue 1 Dec". */
  function shortDate(iso, tz) {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) return '';
    const o = { weekday: 'short', day: 'numeric', month: 'short' };
    if (tz) o.timeZone = tz;
    return new Date(t).toLocaleDateString('en-GB', o).replace(',', '');
  }
  const api = { label, shortDate, MMA, BOXING };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BEFNNewsLabels = api;
})(typeof window !== 'undefined' ? window : globalThis);
