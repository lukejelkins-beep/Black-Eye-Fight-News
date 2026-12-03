/* Phone navigation, option B (owner, 24 Nov 2026), shared by index.html and the Sumo pages.
   One slim top bar: "BEFN" (the current sport's Overview, 2 Dec 2026) and the Boxing / MMA / Sumo tabs.
   The sections stay in the bottom tab bar (assets/mobile-app.js on the main site,
   assets/sumo-site-nav.js on Sumo). The top bar slides away while you scroll down and comes back as
   soon as you scroll up. Desktop is untouched: everything here is hidden above 760 px.
   The hamburger menu is gone (owner, 1 Dec 2026): everything in it was already in the top bar, the
   bottom tabs or the page-pill row. Alerts and Install now sit in the page footer, and only where
   the page offers them. */
(() => {
  'use strict';
  const PHONE = window.matchMedia('(max-width:760px)');

  function build() {
    const rail = document.querySelector('.sh .navrail');
    if (!rail || rail.querySelector('.befn-phonebar')) return;
    const bar = document.createElement('div'); bar.className = 'befn-phonebar';
    const brand = document.querySelector('.sh .sh-brand');
    const home = document.createElement('a'); home.className = 'befn-phonebar-brand';
    home.href = brand ? brand.getAttribute('href') : '#home'; home.dataset.home = '';
    home.setAttribute('aria-label', (brand && brand.getAttribute('aria-label')) || 'Black Eye Fight News: this sport\u2019s overview');
    home.innerHTML = 'BE<i>FN</i>';
    const sports = document.createElement('nav'); sports.className = 'befn-phonebar-sports'; sports.setAttribute('aria-label', 'Sports');
    document.querySelectorAll('.sh .sh-areas a').forEach(a => sports.append(a.cloneNode(true)));
    bar.append(home, sports); rail.append(bar);
    /* The main site marks the current sport on its own header links; mirror it here. */
    const sync = () => {
      /* The area shown: Boxing or MMA, or Sumo while Sumo News is open (BEFNSport.shown, owner 3 Dec 2026). */
      const now = window.BEFNSport ? (window.BEFNSport.shown ? window.BEFNSport.shown() : window.BEFNSport.get()) : null;
      sports.querySelectorAll('a').forEach(a => {
        /* Sumo's own link is current on Sumo pages and on Sumo News. */
        const on = a.dataset.area ? a.dataset.area === now : (!now || (a.dataset.areaLink === 'sumo' && now === 'sumo'));
        if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
      });
    };
    if (window.BEFNSport) { sync(); document.addEventListener('befn:sport-change', sync); window.addEventListener('hashchange', sync); }
  }

  /* Alerts and Install, in the footer, on pages that have them (the main site). Nothing is drawn
     where neither exists, so Sumo shows no empty row. */
  function footerActions() {
    const footer = document.querySelector('footer');
    if (!footer) return;
    const have = () => ({ alerts: !!(window.BEFNAlerts && window.BEFNAlerts.open), install: document.querySelector('.befn-install-button') });
    const draw = () => {
      const row = footer.querySelector('.befn-footer-actions');
      const now = have();
      if (!now.alerts && !now.install) { if (row) row.remove(); return; }
      if (row && row.dataset.alerts === String(now.alerts) && row.dataset.install === String(!!now.install)) return;
      if (row) row.remove();
      const el = document.createElement('div'); el.className = 'befn-footer-actions';
      el.dataset.alerts = String(now.alerts); el.dataset.install = String(!!now.install);
      if (now.alerts) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Alerts';
        b.addEventListener('click', () => window.BEFNAlerts.open()); el.append(b);
      }
      if (now.install) {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Install app';
        b.addEventListener('click', () => { const i = document.querySelector('.befn-install-button'); if (i) i.click(); }); el.append(b);
      }
      footer.append(el);
    };
    draw();
    /* The install button and alerts script arrive after first paint; look again for a few seconds. */
    let tries = 0; const t = setInterval(() => { draw(); if (++tries > 12) clearInterval(t); }, 500);
  }

  /* Slide the top bar away while reading down; bring it back on any scroll up, near the top,
     or when something in it has focus. */
  function autoHide() {
    const head = document.querySelector('.sh');
    if (!head) return;
    let last = window.scrollY, ticking = false;
    const update = () => {
      ticking = false;
      const y = window.scrollY, dy = y - last;
      const hide = PHONE.matches && !head.contains(document.activeElement);
      if (y < 80 || dy < -4 || !hide) head.classList.remove('is-away');
      else if (dy > 6) head.classList.add('is-away');
      if (Math.abs(dy) > 4) last = y;
    };
    window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
    head.addEventListener('focusin', () => head.classList.remove('is-away'));
    window.addEventListener('hashchange', () => head.classList.remove('is-away'));
  }

  /* As soon as the page has been read, not at DOMContentLoaded, which on Sumo waits for the main Sumo module:
     the phone top bar was an empty dark strip for up to 3 seconds (30 Nov 2026). */
  /* Loaded in <head> on the Sumo pages: build the bar the moment the header has been parsed (its next sibling
     exists), so it is there at first paint. */
  let done = false;
  function init() { if (done) return; done = true; build(); autoHide(); window.addEventListener('load', footerActions, { once: true }); if (document.readyState === 'complete') footerActions(); }
  const headerParsed = () => { const h = document.querySelector('.sh'); return !!(h && h.nextElementSibling); };
  if (document.readyState !== 'loading' || headerParsed()) init();
  else {
    const watch = new MutationObserver(() => { if (headerParsed()) { watch.disconnect(); init(); } });
    watch.observe(document, { childList: true, subtree: true });
    document.addEventListener('readystatechange', () => { if (document.readyState !== 'loading') { watch.disconnect(); init(); } });
  }
})();
