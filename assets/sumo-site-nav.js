/* Sumo area navigation (owner, 23 Nov 2026: sport first, then section; Sumo uses the same sections).
   The header markup is in each sumo page. This script:
   - records Sumo as the last sport, and saves the sport when Boxing or MMA is chosen, so the main site opens in that area;
   - marks the current section (Overview, Fights, Fighters, Analysis) and shows only that
     section's sumo pages in the row below it;
   - builds the phone bottom tab bar, matching the main site and the desktop section row: Overview, News,
     Fights, Fighters, Analysis (the top bar is assets/phone-nav.js).
   Sumo has no Fight Talk posts yet, so that section is left out here. */
(() => {
  'use strict';
  const KEY = 'befn-selected-sport-v1.0.3';
  /* Sumo is now the reader's last sport, so opening the site itself lands on Sumo's Overview
     (owner, 2 Dec 2026: the all-sports front page is retired; assets/global-sport-v1.0.3.js). */
  try { localStorage.setItem('befn-last-sport-v1', 'sumo'); } catch (_) { /* private mode */ }
  const SECTIONS = [
    ['overview', 'Overview', 'sumo.html#home', 'home'],
    ['news', 'News', 'index.html#news/sumo', 'news'],
    ['fights', 'Fights', 'sumo.html#basho', 'fights'],
    ['fighters', 'Fighters', 'sumo.html#rikishi', 'fighters'],
    ['analysis', 'Analysis', 'sumo-stories.html', 'analysis']
  ];
  /* The same icons as the main site's tab bar (assets/nav-icons.js, owner 1 Dec 2026): Overview is the house
     everywhere, not the News page icon it used to borrow. */
  const glyph = key => (window.BEFNNavIcons ? window.BEFNNavIcons.svg(key) : '');

  /* Which section and sumo page the reader is on. */
  function where() {
    const file = (location.pathname.split('/').pop() || 'sumo.html').toLowerCase();
    if (file.startsWith('sumo-stables')) return { section: 'fighters', page: 'stables' };
    if (file.startsWith('sumo-stories')) return { section: 'analysis', page: 'stories' };
    const page = decodeURIComponent(location.hash.slice(1)).split(/[/?]/)[0] || 'home';
    if (page === 'basho') return { section: 'fights', page: 'basho' };
    if (page === 'matchups') return { section: 'fights', page: 'matchups' };
    if (page === 'h2h' || page === 'headtohead') return { section: 'fights', page: 'h2h' };
    if (page === 'rikishi' || page === 'profile') return { section: 'fighters', page: 'rikishi' };
    if (page === 'banzuke') return { section: 'fighters', page: 'banzuke' };
    if (page === 'changes') return { section: 'fighters', page: 'changes' };
    if (page === 'review') return { section: 'analysis', page: 'review' };
    if (page === 'insights') return { section: 'analysis', page: 'insights' };
    if (page === 'predict') return { section: 'analysis', page: 'predict' };
    if (page === 'kimarite') return { section: 'analysis', page: 'kimarite' };
    return { section: 'overview', page: 'home' };
  }

  /* The section is known from the address alone, before any markup exists: put it on <html> at once so
     assets/sumo-area-nav.css shows only this section's pages from the first paint (30 Nov 2026: the whole row
     of twelve pages used to show, then vanish, while the main Sumo script loaded). */
  document.documentElement.dataset.sumoAt = where().section;

  function mark(el, on) {
    el.classList.toggle('active', on);
    if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
  }

  function sync() {
    const here = where();
    document.documentElement.dataset.sumoAt = here.section;
    document.querySelectorAll('[data-sumo-section]').forEach(a => mark(a, a.dataset.sumoSection === here.section));
    const sub = document.querySelector('[data-sumo-sub]');
    if (sub) {
      const links = [...sub.querySelectorAll('a[data-group]')];
      const shown = links.filter(a => a.dataset.group === here.section);
      links.forEach(a => {
        a.hidden = a.dataset.group !== here.section;
        mark(a, a.dataset.sumoPage === here.page);
      });
      /* A section with a single sumo page needs no second row. */
      sub.hidden = shown.length < 2;
      sub.dataset.section = here.section;
    }
  }

  /* Boxing and MMA belong to the main site: save the choice, then follow the link. */
  document.addEventListener('click', event => {
    const link = event.target.closest && event.target.closest('a[data-area]');
    if (!link) return;
    try { localStorage.setItem(KEY, link.dataset.area); } catch (_) { /* private mode: still navigate */ }
  });

  function phone() {
    /* The phone top bar (logo, sport tabs) comes from assets/phone-nav.js, as on the main site. */
    if (!document.querySelector('.befn-mobile-tabs')) {
      const dock = document.createElement('nav');
      dock.className = 'befn-mobile-tabs';
      dock.setAttribute('aria-label', 'Sumo sections');
      dock.innerHTML = SECTIONS.map(([key, label, href, ic]) =>
        '<a href="' + href + '" data-sumo-section="' + key + '">' + glyph(ic) + '<span>' + label + '</span></a>').join('');
      document.body.append(dock);
    }
  }

  /* Run as soon as the page has been read ("interactive"), not at DOMContentLoaded: that waits for the main
     Sumo module, which took 1.5 to 3 seconds, and the header showed its unfinished state until then. */
  /* Loaded in <head>: start the moment the row of sumo pages has been parsed (the element after it exists), so the
     bottom tabs and the current section are drawn at first paint. The tabs are moved to the end of <body> once the
     page has been read, for the keyboard order (they are fixed to the screen, so nothing moves). */
  let done = false;
  function init() { if (done) return; done = true; phone(); sync(); }
  const rowParsed = () => { const r = document.querySelector('[data-sumo-sub]'); return !!(r && r.nextElementSibling); };
  const toEnd = () => { const dock = document.querySelector('.befn-mobile-tabs'); if (dock && dock !== document.body.lastElementChild) document.body.append(dock); };
  if (document.readyState !== 'loading' || rowParsed()) init();
  else {
    const watch = new MutationObserver(() => { if (rowParsed()) { watch.disconnect(); init(); } });
    watch.observe(document, { childList: true, subtree: true });
    document.addEventListener('readystatechange', () => { if (document.readyState !== 'loading') { watch.disconnect(); init(); toEnd(); } });
  }
  window.addEventListener('hashchange', sync);
})();
