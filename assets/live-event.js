/* Automated live view for a UFC card while it is on (owner, 1 Dec 2026: "Live event page: automated only. Results
 * appear as the feed delivers them, with no BEFN round scoring and no staffed desk.").
 *
 * Window: a UFC card in data/upcoming-cards.json with official segment start times is live from its first segment
 * start until AFTER_MAIN_MS after its main card starts (the same rule as scripts/refresh-live-results.py), unless the
 * finished card is already in data/results.json. While live, the MMA Overview shows a "Live now" entry and the Fights
 * page a "Live now" tab, both leading to #fights/live/<event id>.
 *
 * The live view: the card in its official order, by segment (Main card, Prelims, Early prelims) with Australian start
 * times, each bout Upcoming (its segment has not started), No result yet (it has, and the feed has nothing), or the
 * feed's result (winner, method, round, time); the BEFN pick logged before the fight (assets/fight-predictions.js)
 * with Correct / Missed once the result is in; and "Updated HH:MM · UFC.com" from the feed's last successful check.
 * Results come only from data/live-results.json (scripts/refresh-live-results.py) or a completed row in
 * data/results.json. Nothing is inferred and nothing is scored.
 *
 * Updates: data/live-results.json every 60 s, only while the live view is on screen, the tab is visible and the card
 * is live; no timer otherwise. Both copies (GitHub raw and the site) are read through assets/feed-cache.js with
 * cache: 'no-store' and a one-minute ?t= bucket; sw.js never handles /data/ or another origin, so the service worker
 * cannot serve a stale copy. After the window the view falls back to the normal Results card.
 *
 * Pure builders are exported for tests (tests/test-live-event.cjs). */
(function (root) {
  'use strict';
  const AFTER_MAIN_MS = 6 * 3600 * 1000;
  const POLL_MS = 60 * 1000;
  const SECTIONS = { main: 'Main card', prelims: 'Prelims', early: 'Early prelims' };
  const ORDER = ['main', 'prelims', 'early'];
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fold = t => String(t || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').toLowerCase().replace(/[^a-z0-9]/g, '');
  const pairKey = names => (names || []).map(fold).sort().join('|');
  const slugOf = n => String(n || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const surname = n => String(n || '').trim().split(/\s+/).pop();
  const ms = t => { const v = Date.parse(t); return Number.isFinite(v) && /(?:Z|[+-]\d{2}:\d{2})$/.test(String(t)) ? v : NaN; };

  /* ---------- state (pure) ---------- */
  const inScope = card => !!card && /^UFC\b/i.test(String(card.promotion || ''));
  function segmentsOf(card) {
    const out = [];
    for (const s of (card && card.segments) || []) if (s && SECTIONS[s.section] && Number.isFinite(ms(s.startAt))) out.push({ section: s.section, label: SECTIONS[s.section], startAt: s.startAt, start: ms(s.startAt) });
    return out.sort((a, b) => a.start - b.start);
  }
  function windowOf(card) {
    if (!inScope(card)) return null;
    const segs = segmentsOf(card);
    if (!segs.length) return null;
    const main = segs.find(s => s.section === 'main') || segs[segs.length - 1];
    return { start: segs[0].start, mainStart: main.start, end: main.start + AFTER_MAIN_MS };
  }
  /* The finished card's row set in data/results.json, by event id, else by date and the headline pair. */
  function finishedEvent(results, card) {
    const events = (results && results.events) || [];
    const own = events.find(e => e && e.id === card.id);
    if (own) return String(own.status || '').toLowerCase() === 'completed' ? own : null;
    const head = card.bouts && card.bouts[0] && pairKey(card.bouts[0].fighters);
    if (!head) return null;
    const row = ((results && results.results) || []).find(r => r && r.date === card.date && pairKey((r.fighters || []).map(f => f.name)) === head);
    const ev = row && events.find(e => e.id === row.eventId);
    return ev && String(ev.status || '').toLowerCase() === 'completed' ? ev : null;
  }
  /* 'before' | 'live' | 'after' | 'none' (not in scope, or no official times). */
  function stateOf(card, now, results) {
    const w = windowOf(card);
    if (!w) return 'none';
    if (now < w.start) return 'before';
    if (now >= w.end || finishedEvent(results, card)) return 'after';
    return 'live';
  }
  const liveCards = (upcoming, now, results) => ((upcoming && upcoming.events) || []).filter(c => stateOf(c, now, results) === 'live').sort((a, b) => windowOf(a).start - windowOf(b).start);
  function currentSegment(card, now) {
    const segs = segmentsOf(card).filter(s => s.start <= now);
    return segs.length ? segs[segs.length - 1] : null;
  }
  /* The next time a card's live state changes by the clock alone (a window opens or closes), or null. */
  function nextBoundary(upcoming, now) {
    let next = null;
    for (const c of (upcoming && upcoming.events) || []) {
      const w = windowOf(c);
      if (!w) continue;
      for (const t of [w.start, w.end].concat(segmentsOf(c).map(s => s.start))) if (t > now && (next === null || t < next)) next = t;
    }
    return next;
  }
  /* The feed's result for a bout: data/live-results.json first, else a completed row in data/results.json. Only a row
   * with a winner index and a completed status counts; anything else is no result. */
  function resultFor(card, bout, live, results) {
    const want = pairKey(bout.fighters);
    const ev = ((live && live.events) || []).find(e => e && e.id === card.id);
    const lr = ev && (ev.results || []).find(r => r && (r.boutId === bout.id || pairKey(r.fighters) === want));
    if (lr && lr.status === 'completed' && (lr.winner === 0 || lr.winner === 1) && pairKey(lr.fighters) === want) {
      const winner = bout.fighters.map(fold).indexOf(fold(lr.fighters[lr.winner]));
      if (winner >= 0) return { winner, method: lr.method || '', round: lr.round || null, time: lr.time || '', source: lr.source || '', status: 'completed' };
    }
    const fin = finishedEvent(results, card), id = fin ? fin.id : card.id;
    const rr = ((results && results.results) || []).find(r => r && r.eventId === id && pairKey((r.fighters || []).map(f => f.name)) === want);
    if (rr && ['completed', 'draw', 'no_contest'].includes(String(rr.status || '').toLowerCase())) {
      const st = String(rr.status).toLowerCase();
      const name = st === 'completed' && (rr.winner === 0 || rr.winner === 1) ? rr.fighters[rr.winner].name : '';
      return { winner: name ? bout.fighters.map(fold).indexOf(fold(name)) : null, method: rr.method || '', round: rr.round || null, time: rr.time || '', source: rr.source || '', status: st };
    }
    return null;
  }
  function methodKind(method, status) {
    const m = String(method || '').toLowerCase();
    if (status === 'draw' || /draw/.test(m)) return ['draw', 'Draw'];
    if (status === 'no_contest' || /no contest/.test(m)) return ['nc', 'No contest'];
    if (/sub/.test(m)) return ['sub', 'SUB'];
    if (/\b(t?ko|knockout|stoppage|rtd|retire|doctor)/.test(m)) return ['ko', 'KO/TKO'];
    if (/split/.test(m)) return ['dec', 'Split dec'];
    if (/majority/.test(m)) return ['dec', 'Maj dec'];
    if (/decision/.test(m)) return ['dec', 'DEC'];
    return ['', 'Result'];
  }
  const sourceName = url => { try { const h = new URL(url).hostname.replace(/^www\./, ''); return h === 'ufc.com' ? 'UFC.com' : h === 'ufcstats.com' ? 'UFCStats' : /wikipedia\.org$/.test(h) ? 'Wikipedia' : h; } catch { return ''; } };

  /* Everything the live view shows, from the three files and the clock. */
  function model(card, now, live, results) {
    if (!card) return null;
    const state = stateOf(card, now, results), segs = segmentsOf(card), cur = state === 'live' ? currentSegment(card, now) : null;
    const ev = ((live && live.events) || []).find(e => e && e.id === card.id) || null;
    const groups = [];
    const firstStart = segs.length ? segs[0].start : null;
    for (const section of ORDER.concat(['other'])) {
      const bouts = (card.bouts || []).filter(b => Array.isArray(b.fighters) && b.fighters.length === 2 && (section === 'other' ? !SECTIONS[b.section] : b.section === section));
      if (!bouts.length) continue;
      const seg = segs.find(s => s.section === section) || null;
      // A section with no official time of its own counts as started once the card has started.
      const start = seg ? seg.start : firstStart;
      groups.push({
        section, label: section === 'other' ? 'Also on the card' : SECTIONS[section], startAt: seg ? seg.startAt : null,
        current: !!(cur && cur.section === section),
        bouts: bouts.map((b, i) => {
          const res = resultFor(card, b, live, results);
          const st = res ? 'result' : start !== null && now >= start ? 'awaiting' : 'upcoming';
          return { id: b.id, fighters: b.fighters.slice(), division: b.division || '', position: section === 'main' && i === 0 ? 'Main event' : section === 'main' && i === 1 ? 'Co-main event' : '', state: st, result: res };
        })
      });
    }
    const all = groups.flatMap(g => g.bouts), done = all.filter(b => b.state === 'result').length;
    const sources = [...new Set(all.map(b => b.result && sourceName(b.result.source)).filter(Boolean))];
    return {
      id: card.id, title: card.title || '', location: card.location || '', state, current: cur, groups, done, total: all.length,
      checkedAt: ev && ev.checkedAt || null, feedDelayed: !!(ev && ev.feedDelayed), source: sources.join(', ') || 'UFC.com'
    };
  }

  /* ---------- markup (pure; h = { clock(iso) -> text, pic(name) -> html, pick(eventId, names, result) -> html }) ---------- */
  const H0 = { clock: iso => new Date(iso).toISOString().slice(11, 16) + ' UTC', pic: () => '', pick: () => '' };
  function stampText(m, h) {
    if (m.checkedAt) return 'Updated ' + h.clock(m.checkedAt) + ' · ' + m.source + (m.feedDelayed ? ' · source not answering, last results kept' : '');
    return 'Waiting for the first results from ' + m.source;
  }
  function boutHTML(m, b, h) {
    const r = b.result, win = r && (r.winner === 0 || r.winner === 1) ? r.winner : -1;
    const name = (n, i) => '<span class="lv-name' + (win === i ? ' is-winner' : '') + '"><b>' + esc(n) + '</b>' + (win === i ? '<span class="lv-w" aria-label="winner">W</span>' : '') + '</span>';
    let state;
    if (b.state === 'result') {
      const [kind, chip] = methodKind(r.method, r.status), when = [r.round ? 'R' + r.round : '', r.time || ''].filter(Boolean).join(' · ');
      state = '<span class="lv-state is-result"><span class="lv-chip is-' + kind + '">' + esc(chip) + '</span>' + (when ? '<span class="lv-when">' + esc(when) + '</span>' : '') + '</span>';
    } else state = '<span class="lv-state is-' + b.state + '">' + (b.state === 'awaiting' ? 'No result yet' : 'Upcoming') + '</span>';
    const ctx = [b.position, b.division].filter(Boolean).join(' · ');
    const label = b.fighters.join(' versus ') + (b.state === 'result' ? (win >= 0 ? '; ' + b.fighters[win] + ' won' : '; ' + methodKind(r.method, r.status)[1]) : b.state === 'awaiting' ? '; no result yet' : '; upcoming');
    const pickResult = b.state === 'result' ? { winner: win >= 0 ? win : null, status: r.status, kind: methodKind(r.method, r.status)[0] } : { status: 'scheduled' };
    return '<li class="lv-bout is-' + b.state + (b.position === 'Main event' ? ' is-main-event' : '') + '" data-lv-bout="' + esc(b.id || '') + '" aria-label="' + esc(label) + '">' +
      '<div class="lv-row">' + '<span class="lv-pic">' + h.pic(b.fighters[0]) + '</span>' +
      '<div class="lv-mid">' + (ctx ? '<span class="lv-ctx">' + esc(ctx) + '</span>' : '') + '<span class="lv-names">' + name(b.fighters[0], 0) + '<i class="lv-vs">vs</i>' + name(b.fighters[1], 1) + '</span>' + state + '</div>' +
      '<span class="lv-pic">' + h.pic(b.fighters[1]) + '</span></div>' + (h.pick(m.id, b.fighters, pickResult) || '') + '</li>';
  }
  function viewHTML(m, h) {
    h = Object.assign({}, H0, h || {});
    if (!m) return '<div class="lv-empty" role="status">Loading the live card…</div>';
    const segLine = m.state === 'live' ? (m.current ? 'Now: ' + m.current.label : 'Card under way') : m.state === 'before' ? 'Not started yet' : 'Event finished · full results card to follow';
    const groups = m.groups.map(g => '<section class="lv-seg' + (g.current ? ' is-current' : '') + '" aria-label="' + esc(g.label) + '">' +
      '<h3 class="lv-seg-h"><span>' + esc(g.label) + '</span>' + (g.startAt ? '<span class="lv-seg-t">' + esc(h.clock(g.startAt)) + '</span>' : '') + (g.current ? '<span class="lv-on">On now</span>' : '') + '</h3>' +
      '<ol class="lv-list">' + g.bouts.map(b => boutHTML(m, b, h)).join('') + '</ol></section>').join('');
    return '<div class="lv' + (m.state === 'live' ? ' is-live' : '') + '" data-live-event="' + esc(m.id) + '">' +
      '<header class="lv-head"><p class="lv-k">' + (m.state === 'live' ? '<span class="lv-flag">Live now</span>' : '') + '<span>' + esc(segLine) + '</span></p>' +
      '<h2 class="lv-title">' + esc(m.title) + '</h2>' +
      '<p class="lv-sub">' + esc([m.location, m.done + ' of ' + m.total + ' results in'].filter(Boolean).join(' · ')) + '</p>' +
      '<p class="lv-stamp" role="status" aria-live="polite">' + esc(stampText(m, h)) + '</p></header>' + groups +
      '<p class="lv-note">Results appear as UFC.com publishes them, usually within a few minutes. No round-by-round scoring. Times are your local time.</p></div>';
  }
  function entryHTML(card, now, h) {
    h = Object.assign({}, H0, h || {});
    const cur = currentSegment(card, now);
    return '<a class="lv-entry" href="#fights/live/' + esc(encodeURIComponent(card.id)) + '">' +
      '<span class="lv-entry-k">Live now</span><b class="lv-entry-t">' + esc(card.title || '') + '</b>' +
      '<span class="lv-entry-s">' + esc(cur ? cur.label + ' · started ' + h.clock(cur.startAt) : 'Under way') + '</span>' +
      '<span class="lv-entry-go">Follow live ›</span></a>';
  }

  /* ---------- browser ---------- */
  const st = { upcoming: null, live: null, results: null, liveAt: 0, timer: null, rerender: null, shownIds: '' };
  const isBrowser = typeof document !== 'undefined' && typeof location !== 'undefined';
  const feed = () => root.BEFNFeed;
  const helpers = () => ({
    clock: iso => (root.FightTime && root.FightTime.localClock(iso)) || H0.clock(iso),
    pic: name => { const S = root.BEFNCutoutStd, k = slugOf(name); return '<span class="befn-std-slot befn-std-slot-s">' + (S && S.has('ufc', k) ? S.img('ufc', k, 's', '') : '') + '</span>'; },
    pick: (eventId, names, result) => root.BEFNPredictions && root.BEFNPredictions.reviewFor ? root.BEFNPredictions.reviewFor(eventId, names, result, () => refreshView()) : ''
  });
  const validUpcoming = d => d && Array.isArray(d.events);
  const validLive = d => d && d.schema === 1 && Array.isArray(d.events);
  const okResults = d => d && Array.isArray(d.events) && Array.isArray(d.results);
  function loadUpcoming() {
    const F = feed();
    if (!F) return Promise.resolve(st.upcoming);
    return F.newest('data/upcoming-cards.json', validUpcoming, { bucketMs: 5 * 60 * 1000, timeoutMs: 12000 }).then(d => { if (d) st.upcoming = d; return st.upcoming; });
  }
  function loadResults() {
    const F = feed();
    if (!F) return Promise.resolve(st.results);
    const newest = x => Math.max(0, ...((x && x.events) || []).map(e => Date.parse(e.checkedAt) || 0));
    return F.newest('data/results.json', okResults, { bucketMs: 10 * 60 * 1000, timeoutMs: 15000, stamp: newest }).then(d => { if (d) st.results = d; return st.results; });
  }
  function loadLive() {
    const F = feed();
    if (!F) return Promise.resolve(st.live);
    return F.newest('data/live-results.json', validLive, { bucketMs: POLL_MS, timeoutMs: 12000, fresh: true, stamp: d => Date.parse(d.updatedAt) || 0 })
      .then(d => { if (d && (!st.live || (Date.parse(d.updatedAt) || 0) >= (Date.parse(st.live.updatedAt) || 0))) st.live = d; st.liveAt = Date.now(); return st.live; });
  }
  const liveId = () => { const p = String(location.hash || '').replace(/^#/, '').split('/'); if (p[0] !== 'fights' || p[1] !== 'live') return null; try { return decodeURIComponent(p.slice(2).join('/')); } catch (_) { return p.slice(2).join('/'); } };
  const onLiveView = () => liveId() !== null;
  function cardFor(id, now) {
    const events = (st.upcoming && st.upcoming.events) || [];
    if (id) return events.find(e => e.id === id) || null;
    return liveCards(st.upcoming, now, st.results)[0] || null;
  }
  /* Whether #fights/live/<id> has something to show: a card that is live, about to be, or finished but not yet in Results. */
  function shows(id) {
    if (!st.upcoming) return true; // still loading: show the loading line, not Results
    const card = cardFor(id, Date.now());
    return !!card && stateOf(card, Date.now(), st.results) !== 'none' && !finishedEvent(st.results, card);
  }
  function live(now) { return st.upcoming ? liveCards(st.upcoming, now === undefined ? Date.now() : now, st.results) : []; }
  function render(id) {
    if (!st.upcoming) start();
    const card = st.upcoming ? cardFor(id, Date.now()) : null;
    const html = viewHTML(card ? model(card, Date.now(), st.live, st.results) : null, helpers());
    if (isBrowser) setTimeout(arm, 0);
    return '<div id="lv-root">' + html + '</div>';
  }
  function refreshView() {
    if (!isBrowser) return;
    const el = document.getElementById('lv-root');
    if (!el) return;
    const card = cardFor(liveId(), Date.now());
    const html = viewHTML(card ? model(card, Date.now(), st.live, st.results) : null, helpers());
    if (el.innerHTML !== html) el.innerHTML = html;
  }
  /* The page decides how to redraw itself when a card goes live or ends (assets/app-inline-2.js). */
  function changed() {
    const ids = live().map(c => c.id).join(',');
    const was = st.shownIds;
    st.shownIds = ids;
    if (ids !== was && typeof st.rerender === 'function') st.rerender();
    else refreshView();
  }
  async function poll() {
    await Promise.all([loadLive(), loadUpcoming()]);
    changed();
  }
  /* One timer at most: the next poll while the live view is on screen and live, else the next window boundary. */
  function arm() {
    if (!isBrowser) return;
    clearTimeout(st.timer); st.timer = null;
    if (document.hidden || !st.upcoming) return;
    const now = Date.now();
    const card = onLiveView() ? cardFor(liveId(), now) : null;
    if (card && stateOf(card, now, st.results) === 'live') {
      st.timer = setTimeout(() => { st.timer = null; if (onLiveView() && !document.hidden) poll().finally(arm); else arm(); }, Math.max(0, st.liveAt + POLL_MS - now));
      return;
    }
    const next = nextBoundary(st.upcoming, now);
    if (next !== null && next - now < 12 * 3600 * 1000) st.timer = setTimeout(() => { st.timer = null; changed(); arm(); }, next - now + 1000);
  }
  let started = null;
  function start() {
    if (started || !isBrowser) return started;
    started = Promise.all([loadUpcoming(), loadResults()]).then(() => {
      st.shownIds = live().map(c => c.id).join(',');
      if (typeof st.rerender === 'function' && (st.shownIds || onLiveView())) st.rerender();
      if (onLiveView()) return poll();
    }).finally(arm);
    return started;
  }
  if (isBrowser) {
    document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(st.timer); st.timer = null; } else if (onLiveView() && Date.now() - st.liveAt >= POLL_MS) poll().finally(arm); else arm(); });
    root.addEventListener && root.addEventListener('hashchange', () => { if (onLiveView() && Date.now() - st.liveAt >= POLL_MS) poll().finally(arm); else arm(); });
  }
  const api = {
    AFTER_MAIN_MS, POLL_MS, inScope, segmentsOf, windowOf, stateOf, liveCards, currentSegment, nextBoundary, resultFor, finishedEvent, methodKind, model, viewHTML, entryHTML,
    start, render, shows, live, setRerender: fn => { st.rerender = fn; }, helpers, _st: st
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BEFNLiveEvent = api;
  if (isBrowser) { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start(); }
})(typeof window !== 'undefined' ? window : globalThis);
