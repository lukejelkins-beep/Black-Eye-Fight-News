/* One icon set for the phone bottom tab bar on every sport (owner, 1 Dec 2026: "consistency in icons
   across the site"). Used by assets/mobile-app.js (Boxing, MMA) and assets/sumo-site-nav.js
   (Sumo), so a section has the same picture wherever it appears: Overview is always the house, News the
   page, Fights the calendar, Fighters the person, Analysis the chart, Fight Talk the speech bubble, Watch the play screen.
   24 x 24 outline strokes; size and colour come from the tab bar CSS. */
(() => {
  'use strict';
  const paths = {
    home: '<path d="m3 10 9-7 9 7v11H3z"/><path d="M9 21v-7h6v7"/>',
    news: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 8h10M7 12h10M7 16h6"/>',
    fights: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M7 14h4"/>',
    fighters: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    analysis: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    watch: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="m10 9 5 3-5 3z"/>',
    social: '<path d="M21 11.5a8.4 8.4 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5A9 9 0 0 1 4 11.5 8.4 8.4 0 0 1 12.5 3a8.4 8.4 0 0 1 8.5 8.5Z"/>'
  };
  const svg = key => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (paths[key] || '') + '</svg>';
  window.BEFNNavIcons = Object.freeze({ paths: Object.freeze(paths), svg });
})();
