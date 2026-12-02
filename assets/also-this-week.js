/* "Also this week" (owner, 2 Dec 2026, when the all-sports front page was retired): one compact line on each
 * sport's Overview naming a major event in ANOTHER sport within the next 10 days, at most one, nothing when there
 * is none. Example: "Also this week: Fury vs Joshua · Boxing · Fri 11 Dec".
 *
 * "Major" is the rule the retired front page's hero used to pick each sport's headliner, applied to the next 10 days:
 *  - boxing and MMA: BEFNSportOverview.bigUpcoming (the owner's headline list, data/sport-overview-featured.json,
 *    else the strongest title fight on a card's main event), kept only when it really is one of those two: on the
 *    owner's list, or a title fight by its own card note (titleScore 2 or more; an eliminator is not). bigUpcoming's
 *    last fallback, "the soonest card", is not major and shows nothing;
 *  - sumo: a Makuuchi basho (the front page's sumo hero), from its day 1 to day 15.
 * When more than one sport qualifies, the soonest is shown (a basho under way counts as today), then the owner's
 * list. The Sumo Overview takes boxing and MMA only (assets/sumo.js asks for the line with area 'sumo').
 * Pure functions so tests run in Node; in the browser it needs window.BEFNSportOverview. */
(function (root) {
  'use strict';

  const DAYS = 10;
  const SPORT = { boxing: 'Boxing', mma: 'MMA', sumo: 'Sumo' };
  const ORDER = ['boxing', 'mma', 'sumo'];

  /* ---------- sumo calendar (moved from the front page code in sport-overview.js) ---------- */
  const SUMO_MONTH = { '01': 'January', '03': 'March', '05': 'May', '07': 'July', '09': 'September', '11': 'November' };
  const SUMO_PLACE = { '01': 'Tokyo', '03': 'Osaka', '05': 'Tokyo', '07': 'Nagoya', '09': 'Tokyo', '11': 'Fukuoka' };
  /* A basho starts on the second Sunday of its month. */
  function bashoStart(id) {
    const y = Number(String(id).slice(0, 4)), m = Number(String(id).slice(4, 6));
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return new Date(Date.UTC(y, m - 1, 1 + ((7 - first) % 7) + 7)).toISOString().slice(0, 10);
  }
  const nextBashoId = id => { let y = Number(String(id).slice(0, 4)), m = Number(String(id).slice(4, 6)) + 2; if (m > 12) { m -= 12; y++; } return y + String(m).padStart(2, '0'); };
  /* The latest finished basho and the one after it, from data/sumo/basho-archive/index.json and banzuke-release-dates.json. */
  function sumoSummary(index, releases, now) {
    const done = ((index && index.basho) || []).filter(b => b && /^\d{6}$/.test(b.bashoId) && b.endDate && Date.parse(b.endDate) <= now && b.makuuchiChampion)
      .sort((a, b) => a.bashoId.localeCompare(b.bashoId));
    const last = done[done.length - 1];
    if (!last) return null;
    const nextId = nextBashoId(last.bashoId), rel = releases && releases.releases && releases.releases[nextId];
    const r = last.makuuchiChampionRecord;
    return {
      last: { id: last.bashoId, name: SUMO_MONTH[last.bashoId.slice(4)] + ' basho', place: SUMO_PLACE[last.bashoId.slice(4)], end: last.endDate.slice(0, 10),
        champion: last.makuuchiChampion, championId: last.makuuchiChampionId, rank: last.makuuchiChampionRank || '', record: r ? r.wins + '–' + r.losses : '' },
      next: { id: nextId, name: SUMO_MONTH[nextId.slice(4)] + ' basho', place: SUMO_PLACE[nextId.slice(4)], start: bashoStart(nextId), banzuke: rel && rel.date ? String(rel.date).slice(0, 10) : '' }
    };
  }

  const fmt = date => new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
  const surname = name => { const p = String(name || '').replace(/\s+(Jr\.?|Sr\.?)$/i, '').trim().split(/\s+/); return p.length > 1 ? p[p.length - 1] : p[0] || ''; };

  /* The major fight of one sport in the next DAYS days, or null. O is BEFNSportOverview. */
  function majorFight(O, ctx, sport) {
    const now = ctx.now, events = (ctx.events || []).filter(e => e && /^\d{4}-\d{2}-\d{2}$/.test(e.date || '') && O.daysUntil(e.date, now) <= DAYS);
    const e = O.bigUpcoming(events, sport, ctx.featured, now);
    if (!e) return null;
    const featured = ((ctx.featured && ctx.featured[sport]) || []).includes(e.id);
    if (!featured && O.titleScore(e.bouts[0]) < 2) return null;
    return { sport, featured, days: O.daysUntil(e.date, now), date: e.date, id: e.id,
      title: e.bouts[0].fighters.map(surname).join(' vs '), href: 'index.html?sport=' + sport + '#fights' };
  }

  /* The Makuuchi basho on now or starting in the next DAYS days, or null. */
  function majorBasho(O, ctx) {
    const s = sumoSummary(ctx.sumoIndex, ctx.sumoReleases, ctx.now);
    if (!s) return null;
    const n = O.daysUntil(s.next.start, ctx.now);
    if (n > DAYS || n < -14) return null;
    return { sport: 'sumo', featured: false, days: Math.max(0, n), date: s.next.start, day: n <= 0 ? 1 - n : 0,
      title: s.next.name + ', ' + s.next.place, href: 'sumo.html#home' };
  }

  /* ctx: { now, events, featured, sumoIndex, sumoReleases }. area: the Overview it is drawn on. */
  function pick(ctx, area, O) {
    O = O || root.BEFNSportOverview;
    if (!O || !ctx) return null;
    const found = ORDER.filter(s => s !== area).map(s => (s === 'sumo' ? majorBasho(O, ctx) : majorFight(O, ctx, s))).filter(Boolean);
    found.sort((a, b) => a.days - b.days || (b.featured === true) - (a.featured === true) || ORDER.indexOf(a.sport) - ORDER.indexOf(b.sport));
    return found[0] || null;
  }

  /* The line, in the Overview's white strip style (.sov-next, as "Latest result"). A boxing or MMA link carries
     data-area so the main site switches sport in place (assets/global-sport-v1.0.3.js); Sumo pages follow the href. */
  function html(x, h) {
    if (!x) return '';
    const esc = h && h.esc ? h.esc : s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const when = x.day ? 'on now, day ' + x.day : fmt(x.date);
    const go = x.sport === 'sumo' ? '' : ' data-area="' + x.sport + '" data-area-hash="#fights"';
    return '<a class="sov-next sov-also sov-also-' + x.sport + '" href="' + x.href + '"' + go + '><span class="sov-k">Also this week</span><b>' + esc(x.title) + '</b>' +
      '<span class="sov-next-when">' + esc(SPORT[x.sport] + ' · ' + when) + '</span></a>';
  }

  /* ---------- Sumo Overview (sumo.html): load what the line needs once, then fill the slot sumo.js leaves ---------- */
  let sumoLine = null, started = false;
  function cached() { return sumoLine || ''; }
  function fill() { if (typeof document === 'undefined') return; document.querySelectorAll('[data-also-week]').forEach(el => { if (el.innerHTML !== cached()) el.innerHTML = cached(); }); }
  function loadForSumo() {
    if (started || typeof fetch !== 'function') return; started = true;
    const get = u => fetch(u).then(r => (r.ok ? r.json() : null)).catch(() => null);
    Promise.all([get('data/upcoming-cards.json'), get('data/sport-overview-featured.json')]).then(([u, f]) => {
      sumoLine = html(pick({ now: Date.now(), events: u && Array.isArray(u.events) ? u.events : [], featured: f }, 'sumo'));
      fill();
    });
  }
  if (typeof document !== 'undefined' && document.documentElement && document.documentElement.dataset.befnArea === 'sumo') loadForSumo();

  const api = { DAYS, pick, html, majorFight, majorBasho, sumoSummary, bashoStart, cached, fill };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BEFNAlsoThisWeek = api;
})(typeof window !== 'undefined' ? window : globalThis);
