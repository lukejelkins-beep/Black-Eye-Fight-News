/* Canonical URLs for the Fights page tabs (audit D02, 24 Nov 2026).
 *   #fights          Upcoming
 *   #fights/results  Results
 *   #fights/results/<id>  Results with that event's card open (the Overview's "Latest result", 2 Dec 2026)
 *   #fights/live/<id>  the automated live view of a UFC card while it is on (assets/live-event.js)
 * #calendar and #results are kept as aliases for old links and the Overview
 * buttons. Before this, every alias was rewritten to #fights, so a reload,
 * a second tab or a shared Results link always opened Upcoming.
 * Pure so tests run in Node. */
(function (root) {
  const VIEWS = { upcoming: '#fights', results: '#fights/results', live: '#fights/live' };
  function parse(hash) {
    const parts = String(hash || '').replace(/^#/, '').split('/');
    const dec = id => { try { return decodeURIComponent(id); } catch (_) { return id; } };
    const card = id => /^[a-z0-9_-]+$/i.test(dec(id)) ? { view: 'results', canonical: VIEWS.results + '/' + dec(id), id: dec(id) } : { view: 'results', canonical: VIEWS.results };
    if (parts[0] === 'results') return parts[1] ? card(parts.slice(1).join('/')) : { view: 'results', canonical: VIEWS.results };
    if (parts[0] === 'fights' && parts[1] === 'results' && parts[2]) return card(parts.slice(2).join('/'));
    if (parts[0] === 'calendar') return { view: 'upcoming', canonical: VIEWS.upcoming };
    if (parts[0] === 'fights' && parts[1] === 'live') {
      const id = parts.slice(2).join('/');
      return { view: 'live', canonical: '#fights/live' + (id ? '/' + id : ''), id: (() => { try { return decodeURIComponent(id); } catch (_) { return id; } })() };
    }
    if (parts[0] === 'fights') {
      const view = parts[1] === 'results' ? 'results' : 'upcoming';
      return { view, canonical: VIEWS[view] };
    }
    return null;
  }
  const hashFor = view => VIEWS[view] || VIEWS.upcoming;
  const api = { parse, hashFor };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BEFNFightsRoute = api;
})(typeof self !== 'undefined' ? self : this);
