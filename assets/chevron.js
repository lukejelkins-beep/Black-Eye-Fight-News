/* One chevron for every expand / collapse control on the Fights page (owner, 1 Dec 2026): the full card, the
 * results card's Card / Close, the fight snapshot, the "In numbers" extras and the round statistics. A single
 * stroke in currentColor; CSS turns it 180 degrees when its <details> is open (assets/fight-cards-polish.css),
 * with no transition. Decorative: the <summary> text says what the control does. */
(function (root) {
  'use strict';
  const svg = '<svg class="befn-chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">' +
    '<path d="M3.5 6l4.5 4.5L12.5 6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  if (typeof module === 'object' && module.exports) module.exports = svg;
  else root.BEFNChevron = svg;
})(typeof window !== 'undefined' ? window : globalThis);
