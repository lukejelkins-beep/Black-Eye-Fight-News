/* Fight predictions (owner, 26 Nov 2026): model estimates for bouts on announced UFC cards.
 * A page in the Analysis area (#predictions, one section per card, #predictions/<event>--<bout> scrolls to a bout) and a
 * compact reference on each fight card that links to it.
 * Data: data/ufc-fight-predictions.json (scripts/build-ufc-fight-predictions.py) and data/ufc-prediction-model.json (the
 * public track record, scripts/ufc-prediction-calibrate.py). Women and men are separate rating pools, each with its own
 * record. Always labelled a model estimate, never advice; the BEFN rating itself stays descriptive (docs/design/DECISIONS.md).
 * Market odds (owner, 29 Nov 2026): where a card has a recent betting-market line, the winner estimate blends it with the
 * rating (bout.basis "market+rating"). Readers see one estimate and a note saying so, never the market's own number.
 * Pure builders are exported for tests. Fills [data-befn-predictions] and the .fp-ref placeholders on fight cards. */
(function (root) {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fold = t => String(t || '').normalize('NFKD').replace(/[^\x00-\x7f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const surname = n => String(n || '').trim().split(/\s+/).pop();
  const fmt = d => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '');
  const DAY = 86400000;
  const METHODS = [['ko', 'KO/TKO'], ['sub', 'Submission'], ['dec', 'Decision']];
  const dayKey = ms => new Date(ms).toISOString().slice(0, 10);
  const anchor = (eventId, boutId) => 'fp-' + eventId + '--' + boutId;

  /* Whole-number percentages that add up to 100 (largest remainder). */
  function wholePercents(values) {
    const raw = values.map(v => v * 100), floor = raw.map(Math.floor);
    let left = 100 - floor.reduce((a, b) => a + b, 0);
    raw.map((v, i) => [v - floor[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { floor[i]++; left--; } });
    return floor;
  }

  /* The bout a card shows: by event and bout id, else by the two names (cards merged from another feed). */
  function lookup(data, eventId, boutId, names) {
    const want = (names || []).map(fold).sort().join('|');
    for (const e of (data && data.events) || []) for (const b of e.bouts) {
      if (b.status !== 'ok') continue;
      const ours = b.fighters.map(f => fold(f.name)).sort().join('|');
      if (e.id === eventId && (want ? want === ours : b.id === boutId)) return { event: e, bout: b };
    }
    return null;
  }

  /* Win, finish and the six (who, how) outcomes for one predicted bout, as whole percentages that add up. */
  function summary(bout) {
    const [a, b] = bout.fighters;
    const keys = ['a-ko', 'a-sub', 'a-dec', 'b-ko', 'b-sub', 'b-dec'];
    const six = wholePercents(keys.map(k => bout.outcomes[k]));
    const win = wholePercents(bout.winProbability), fin = wholePercents([bout.finishProbability, 1 - bout.finishProbability]);
    const cells = Object.fromEntries(keys.map((k, i) => [k, six[i]]));
    const top = keys.reduce((m, k) => bout.outcomes[k] > bout.outcomes[m] ? k : m, keys[0]);
    const topWho = top[0] === 'a' ? a : b, topHow = METHODS.find(m => m[0] === top.slice(2))[1];
    const fav = win[0] >= win[1] ? 0 : 1;
    return { win, finish: fin[0], distance: fin[1], cells, fav, favName: bout.fighters[fav].name, favPct: win[fav],
      top: { name: topWho.name, how: topHow, pct: cells[top] }, pool: bout.pool, low: bout.confidence === 'low', lowFor: bout.lowConfidenceFor || [] };
  }


  /* Confidence: "high" when the favourite is at 70% or more and neither fighter is flagged. The track record backs the cut:
   * favourites at 70%+ have won about three in four (reliability bands in data/ufc-prediction-model.json). */
  const HIGH = 0.70;
  const tier = bout => bout.confidence === 'low' ? 'low' : Math.max(...bout.winProbability) >= HIGH ? 'high' : 'normal';
  const initials = n => String(n || '').trim().split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
  /* Portraits are BEFN's own owner-cleared files (assets/img/ufc/<slug>-<crop>.webp). The image removes itself if it is
   * missing, which leaves the initials underneath. */
  const photo = (f, size) => '<span class="fp-ph fp-ph-' + size + '"><span class="fp-ini" aria-hidden="true">' + esc(initials(f.name)) + '</span>' +
    (f.slug ? '<img src="assets/img/ufc/' + esc(f.slug) + '-' + (size === 'l' ? 'card' : 'thumb') + '.webp" alt="Portrait of ' + esc(f.name) + '" loading="lazy" width="' + (size === 'l' ? 56 : 40) + '" height="' + (size === 'l' ? 56 : 40) + '">' : '') + '</span>';
  const TIER_LABEL = { high: 'High confidence', low: 'Low confidence' };
  /* Why a pick is low confidence, in one line on the pick (panel, 29 Nov 2026: "a 64% pick is low and a 65% one is not").
   * The flag is the build's own rule (scripts/build-ufc-fight-predictions.py): a fighter with fewer than 3 UFC fights or
   * no known birth date. */
  function lowWhy(bout) {
    const why = (bout.lowConfidenceFor || []).map(n => {
      const i = bout.fighters.findIndex(f => f.name === n), d = i >= 0 && bout.details ? bout.details[i] : null;
      if (d && Number.isFinite(d.ufcFights) && d.ufcFights < 3) return surname(n) + ' has ' + d.ufcFights + ' UFC fight' + (d.ufcFights === 1 ? '' : 's');
      if (d && d.age == null) return 'no birth date is known for ' + surname(n);
      return surname(n) + ' has little UFC data';
    });
    return why.length ? 'Low confidence: ' + why.join('; ') + '. Picks are surer with 3 UFC fights and a known age for both.' : '';
  }
  const whyHTML = (bout, t) => t === 'low' && lowWhy(bout) ? '<span class="fp-why">' + esc(lowWhy(bout)) + '</span>' : '';
  const badge = t => TIER_LABEL[t] ? '<span class="fp-tier fp-tier-' + t + '">' + TIER_LABEL[t] + '</span>' : '';
  /* The tug-of-war drivers: each side's bar is its value against the larger of the two. */
  const DRIVERS = [['diffPm', 'Strike differential per min', v => (v > 0 ? '+' : '') + v.toFixed(1)], ['ctrlShare', 'Time in control', v => Math.round(v * 100) + '%'],
    ['td15', 'Takedowns per 15 min', v => v.toFixed(1)], ['sub15', 'Submission attempts per 15 min', v => v.toFixed(1)]];
  function driversHTML(bout) {
    const [da, db] = bout.details.map(d => d.drivers || {}), sn = bout.fighters.map(f => surname(f.name));
    const rows = DRIVERS.filter(([k]) => typeof da[k] === 'number' && typeof db[k] === 'number').map(([k, label, f]) => {
      const m = Math.max(Math.abs(da[k]), Math.abs(db[k]), 1e-6), w = v => Math.round(Math.max(0, v) / m * 100);
      return '<div class="fp-drv-row"><div class="fp-drv-top"><b>' + f(da[k]) + '</b><span>' + label + '</span><b>' + f(db[k]) + '</b></div>' +
        '<div class="fp-drv-bar"><span class="fp-drv-l"><i style="width:' + w(da[k]) + '%"></i></span><span class="fp-drv-r"><i style="width:' + w(db[k]) + '%"></i></span></div></div>'; }).join('');
    return rows ? '<details class="fp-drv"><summary>What decides it</summary><div class="fp-drv-names"><span>' + esc(sn[0]) + '</span><span>' + esc(sn[1]) + '</span></div>' + rows +
      '<p class="fp-note">These show each fighter’s edge on that stat. The winner estimate ' + (MARKET(bout) ? 'combines betting-market prices with the overall rating, which already uses them.' : 'comes from the overall rating, which already uses them.') + '</p></details>' : '';
  }

  /* Compact reference on a fight card. */
  function refHTML(hit) {
    const s = summary(hit.bout), t = tier(hit.bout), sn = hit.bout.fighters.map(f => surname(f.name));
    return '<a class="fp-ref fp-ref-' + t + '" href="#predictions/' + esc(hit.event.id + '--' + hit.bout.id) + '">' +
      '<span class="fp-ref-top"><span class="fp-ref-k">BEFN pick</span>' + badge(t) + '</span>' +
      '<span class="fp-ref-pcts"><b class="' + (s.fav === 0 ? 'is-fav' : '') + '">' + s.win[0] + '%</b><b class="' + (s.fav === 1 ? 'is-fav' : '') + '">' + s.win[1] + '%</b></span>' +
      '<span class="fp-bar" role="img" aria-label="' + esc(sn[0] + ' ' + s.win[0] + ' percent, ' + sn[1] + ' ' + s.win[1] + ' percent') + '"><i style="width:' + s.win[0] + '%"' + (s.fav === 0 ? ' class="is-fav"' : '') + '></i><i style="width:' + s.win[1] + '%"' + (s.fav === 1 ? ' class="is-fav"' : '') + '></i></span>' + whyHTML(hit.bout, t) +
      '<span class="fp-ref-foot"><span class="fp-chip">' + s.finish + '% ends early</span><span class="fp-ref-go">Full breakdown</span></span></a>';
  }

  const MARKET = b => b.basis === 'market+rating';
  const basisText = b => MARKET(b) ? 'Includes betting-market prices.' : 'From the BEFN rating only: no betting-market price for this fight yet.';
  const poolWord = p => p === 'women' ? 'women’s' : 'men’s';
  function boutHTML(event, bout, main) {
    const s = summary(bout), [a, b] = bout.fighters, [da, db] = bout.details, t = tier(bout);
    const sn = [surname(a.name), surname(b.name)], size = main ? 'l' : 's';
    const rank = d => d.rank ? '#' + d.rank + ' of ' + d.rankOf + ' ' + poolWord(bout.pool) : 'Unranked';
    const ends = Object.entries(s.cells).sort((x, y) => y[1] - x[1]).map(([k, v]) => { const who = k[0] === 'a' ? a : b, how = METHODS.find(m => m[0] === k.slice(2))[1];
      return '<div class="fp-end"><span>' + esc(surname(who.name)) + ' ' + esc(how === 'Decision' ? 'decision' : how) + '</span><i style="width:' + Math.max(v * 2.4, 2) + '%" class="' + (k[0] === 'a' ? 'is-a' : 'is-b') + '"></i><b>' + v + '%</b></div>'; }).join('');
    const detail = [['BEFN score', d => d.rating.toFixed(1)], ['Rank', rank], ['Age', d => d.age == null ? 'Not known' : Math.floor(d.age)], ['UFC fights', d => d.ufcFights]]
      .map(([k, f]) => '<tr><td>' + esc(f(da)) + '</td><th scope="row">' + k + '</th><td>' + esc(f(db)) + '</td></tr>').join('');
    return '<details class="fp-bout fp-t-' + t + (main ? ' is-main' : '') + '" id="' + esc(anchor(event.id, bout.id)) + '" aria-label="' + esc(a.name + ' versus ' + b.name) + '">' +
      '<summary class="fp-row"><span class="fp-row-h"><span>' + esc((main ? 'Main event · ' : '') + (bout.division || '') + (bout.title ? ' · Title fight' : '')) + '</span>' + badge(t) + '</span>' +
      '<span class="fp-row-names">' + photo(a, size) + '<span class="fp-row-vs"><b>' + esc(sn[0]) + '</b> <i>vs</i> <b>' + esc(sn[1]) + '</b></span>' + photo(b, size) + '</span>' +
      '<span class="fp-pcts"><b class="' + (s.fav === 0 ? 'is-fav' : '') + '">' + s.win[0] + '%</b><b class="' + (s.fav === 1 ? 'is-fav' : '') + '">' + s.win[1] + '%</b></span>' +
      '<span class="fp-bar" role="img" aria-label="' + esc(sn[0] + ' ' + s.win[0] + ' percent, ' + sn[1] + ' ' + s.win[1] + ' percent') + '"><i style="width:' + s.win[0] + '%"' + (s.fav === 0 ? ' class="is-fav"' : '') + '></i><i style="width:' + s.win[1] + '%"' + (s.fav === 1 ? ' class="is-fav"' : '') + '></i></span>' + whyHTML(bout, t) + '<span class="fp-more"><span class="fp-more-shut">How it could end</span><span class="fp-more-open">Hide detail</span> <span class="fp-more-chev" aria-hidden="true">⌄</span></span></summary>' +
      '<div class="fp-body"><div class="fp-tiles"><div><span>Ends early</span><b>' + s.finish + '%</b></div><div><span>Most likely</span><b>' + esc(surname(s.top.name)) + ' ' + esc(s.top.how === 'Decision' ? 'dec.' : s.top.how) + '</b></div></div>' +
      '<div class="fp-sec-k">How it could end</div><div class="fp-ends">' + ends + '</div>' +
      driversHTML(bout) +
      '<table class="fp-tbl fp-det"><thead><tr><th scope="col">' + esc(sn[0]) + '</th><th></th><th scope="col">' + esc(sn[1]) + '</th></tr></thead><tbody>' + detail + '</tbody></table>' +
      '<p class="fp-note">' + esc(basisText(bout)) + ' ' + (bout.pool === 'women' ? 'Women’s' : 'Men’s') + ' rankings.' + (s.low ? ' Less than three UFC fights or no birth date on file for ' + esc(s.lowFor.join(' and ')) + ', so treat this one with extra care.' : '') + '</p></div></details>';
  }

  const pct = v => (v * 100).toFixed(1).replace(/\.0$/, '') + '%';
  const gainText = (g, iv, unit) => (g >= 0 ? '+' : '−') + Math.abs(g).toFixed(4) + ' ' + unit + ' (95% range ' + (iv[0] >= 0 ? '+' : '−') + Math.abs(iv[0]).toFixed(4) + ' to ' + (iv[1] >= 0 ? '+' : '−') + Math.abs(iv[1]).toFixed(4) + ')';
  /* The public track record: every number is walk-forward, each fight predicted before it was fought. */
  function recordHTML(m) {
    if (!m || !m.winner) return '';
    const pools = ['men', 'women'].filter(p => m.winner[p]);
    const win = pools.map(p => { const w = m.winner[p];
      const bands = w.reliability.map(r => '<tr><td>' + Math.round(r.from * 100) + '–' + Math.round(r.to * 100) + '%</td><td>' + r.n + '</td><td>' + pct(r.predicted) + '</td><td>' + pct(r.actual) + '</td></tr>').join('');
      return '<div class="fp-rec-card"><h3>' + (p === 'women' ? 'Women’s' : 'Men’s') + ' winners</h3><p><b>' + pct(w.accuracy) + '</b> of ' + w.bouts.toLocaleString('en-GB') + ' winners picked · Brier score ' + w.brier.toFixed(4) + ' (a coin flip scores 0.25; lower is better)' + (w.bouts < 300 ? ' · small sample, read it loosely' : '') + '</p>' +
        '<table class="fp-tbl fp-rel"><thead><tr><th scope="col">Favourite’s chance</th><th scope="col">Fights</th><th scope="col">Predicted</th><th scope="col">Won</th></tr></thead><tbody>' + bands + '</tbody></table></div>'; }).join('');
    const f = m.finish, me = m.method;
    const finRows = ['men', 'women'].filter(p => f.byPool && f.byPool[p]).map(p => { const x = f.byPool[p], clear = x.gainInterval[0] > 0;
      return '<li><b>' + (p === 'women' ? 'Women' : 'Men') + ':</b> ' + gainText(x.brierGain, x.gainInterval, 'Brier') + (clear ? ', better than the division finish rate.' : ', not clearly better than the division finish rate.') + '</li>'; }).join('');
    const methRows = ['men', 'women'].filter(p => me.byPool && me.byPool[p]).map(p => { const x = me.byPool[p];
      return '<li><b>' + (p === 'women' ? 'Women' : 'Men') + ':</b> ' + gainText(x.logLossGain, x.gainInterval, 'log loss') + (x.gainInterval[0] > 0 ? ', better than the division method rates.' : ', not clearly better than the division method rates.') + '</li>'; }).join('');
    const mk = m.market && m.market.weights && m.market.walkForward && m.market.walkForward.all, mkOk = mk && mk.blend && mk.rating;
    const mkt = mkOk ? '<div class="fp-rec-card"><h3>With betting-market prices</h3><p>On the ' + mk.bouts.toLocaleString('en-GB') + ' fights since 2024 that had a closing line, the estimate with market prices scored a Brier score of ' +
      mk.blend.brier.toFixed(4) + ' against ' + mk.rating.brier.toFixed(4) + ' for the rating alone: ' + gainText(mk.blend.gain, mk.blend.interval, 'Brier') + '. It picked ' + pct(mk.blend.accuracy) + ' of winners.</p></div>' : '';
    return '<section class="fp-rec" id="fp-record"><h2>Track record</h2><p class="fp-lede">Every fight below was predicted using only what was known before it, from 2024 onward, then compared with what happened. Women and men have separate ratings, so each has its own record.</p>' +
      '<div class="fp-rec-grid">' + win + '</div>' + mkt +
      '<div class="fp-rec-card"><h3>Finish or distance</h3><p>Compared with the finish rate of the division, over ' + f.bouts.toLocaleString('en-GB') + ' fights (higher gain is better):</p><ul>' + finRows + '</ul></div>' +
      '<div class="fp-rec-card"><h3>How the winner wins</h3><p>Compared with the division’s method rates, over ' + me.bouts.toLocaleString('en-GB') + ' fights:</p><ul>' + methRows + '</ul></div>' +
      '<p class="fp-foot">Ratings, fight statistics and the models are rebuilt as results come in. These are estimates from past UFC results and statistics, plus betting-market prices where a fight has one, not betting advice, and a fighter with little UFC history is flagged because the model knows less about them.</p></section>';
  }

  /* The live record: predictions logged before each fight (scripts/update-ufc-prediction-log.py), scored afterwards. */
  const HOW = { ko: 'KO/TKO', sub: 'submission', dec: 'decision' };
  function liveSummary(log) {
    const entries = (log && log.entries) || [];
    const out = { since: log && log.since, pending: entries.filter(e => !e.result).length, pools: {}, scored: [] };
    for (const e of entries) {
      if (!e.result || e.result.winner === null || e.result.winner === undefined) continue;
      const pick = e.winProbability[0] >= e.winProbability[1] ? 0 : 1, right = pick === e.result.winner;
      const finish = e.result.method === 'ko' || e.result.method === 'sub';
      const p = out.pools[e.pool] || (out.pools[e.pool] = { fights: 0, right: 0, finishCalls: 0, finishRight: 0 });
      p.fights++; if (right) p.right++;
      if (e.result.method !== 'other') { p.finishCalls++; if ((e.finishProbability >= .5) === finish) p.finishRight++; }
      out.scored.push({ e, pick, right, pct: Math.round(Math.max(...e.winProbability) * 100) });
    }
    out.scored.sort((a, b) => (b.e.result.date || b.e.date).localeCompare(a.e.result.date || a.e.date));
    return out;
  }
  function liveHTML(log) {
    const L = liveSummary(log);
    if (!L.since) return '';
    const pools = ['men', 'women'].map(p => { const x = L.pools[p] || { fights: 0, right: 0, finishCalls: 0, finishRight: 0 };
      return '<div class="fp-rec-card"><h3>' + (p === 'women' ? 'Women’s' : 'Men’s') + ' fights so far</h3>' + (x.fights ?
        '<p><b>' + x.right + ' of ' + x.fights + '</b> winners picked · finish or distance called right in ' + x.finishRight + ' of ' + x.finishCalls + (x.fights < 30 ? ' · too few fights to judge yet' : '') + '</p>' :
        '<p>No fights scored yet.</p>') + '</div>'; }).join('');
    const rows = L.scored.slice(0, 20).map(r => { const [a, b] = r.e.fighters, w = r.e.fighters[r.e.result.winner];
      return '<tr><td>' + esc(fmt(r.e.result.date || r.e.date)) + '</td><td>' + esc(a + ' vs ' + b) + '</td><td>' + esc(surname(r.e.fighters[r.pick])) + ' ' + r.pct + '%</td><td>' + esc(surname(w)) + (HOW[r.e.result.method] ? ' by ' + HOW[r.e.result.method] : '') + '</td><td>' + (r.right ? 'Right' : 'Wrong') + '</td></tr>'; }).join('');
    return '<section class="fp-rec" id="fp-live"><h2>Live record</h2><p class="fp-lede">Each estimate is saved before the fight and never changed, then scored when the result is in. Started ' + esc(fmt(L.since)) + '. ' + L.pending + ' saved and waiting for their fight.</p>' +
      '<div class="fp-rec-grid">' + pools + '</div>' +
      (rows ? '<div class="fp-rec-card"><h3>Latest results</h3><div class="fa-scroll"><table class="fp-tbl fp-hist"><thead><tr><th scope="col">Date</th><th scope="col">Fight</th><th scope="col">We picked</th><th scope="col">Result</th><th scope="col"></th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' : '') + '</section>';
  }

  /* BEFN pick review on a finished bout (owner, 1 Dec 2026). Only a pick logged before the fight
   * (data/ufc-prediction-log.json, scripts/update-ufc-prediction-log.py) is shown: no logged pick, no line, and never a
   * pick worked out afterwards. The favourite is the side the log gave the larger chance (as liveSummary). Who won and how
   * it ended come from the log's own score when it has one, else from the result row. A draw or no contest gets no verdict.
   * result: { winner: index into names or null, status: 'completed' | 'draw' | 'no_contest', kind: 'ko' | 'sub' | 'dec' | ... } */
  const logKey = (eventId, names) => eventId + '|' + names.map(fold).sort().join('|');
  /* The log's method words (method_kind in scripts/update-ufc-prediction-log.py) from a results row method. */
  function methodKind(method) {
    const m = String(method || '').toLowerCase();
    if (/no contest|draw/.test(m)) return 'other';
    if (m.includes('sub')) return 'sub';
    if (/\bt?ko\b|ko\/tko|stoppage|rtd|retire|doctor/.test(m)) return 'ko';
    if (m.includes('decision')) return 'dec';
    return 'other';
  }
  function pickReview(log, eventId, names, result, hist) {
    if (!eventId || !Array.isArray(names) || names.length !== 2) return null;
    const e = ((log && log.entries) || []).find(x => x && x.key === logKey(eventId, names));
    if (!e || !Array.isArray(e.winProbability) || e.winProbability.length !== 2 || !Array.isArray(e.fighters)) return pastReview(hist, dateOf(eventId), names);
    const pick = e.winProbability[0] >= e.winProbability[1] ? 0 : 1, pct = wholePercents(e.winProbability)[pick];
    let winner = null, kind = '', void_ = false;
    if (e.result) {
      winner = Number.isInteger(e.result.winner) ? e.result.winner : null;
      kind = e.result.method || '';
      void_ = winner === null;
    } else if (result) {
      const st = String(result.status || '').toLowerCase();
      void_ = st === 'draw' || st === 'no_contest' || result.kind === 'draw' || result.kind === 'nc';
      if (!void_ && st === 'completed' && (result.winner === 0 || result.winner === 1)) {
        const i = e.fighters.map(fold).indexOf(fold(names[result.winner]));
        winner = i >= 0 ? i : null;
      }
      kind = result.kind === 'ko' || result.kind === 'sub' || result.kind === 'dec' ? result.kind : '';
    } else return null;
    const early = kind === 'ko' || kind === 'sub' ? true : kind === 'dec' ? false : null;
    const fp = e.finishProbability, callEarly = typeof fp === 'number' ? fp >= .5 : null;
    return {
      name: e.fighters[pick], pct, void: void_, market: e.basis === 'market+rating',
      correct: void_ || winner === null ? null : winner === pick,
      finish: callEarly === null ? null : { early: callEarly, pct: Math.round((callEarly ? fp : 1 - fp) * 100),
        happened: void_ ? null : early, correct: void_ || early === null ? null : early === callEarly }
    };
  }
  /* Past picks (owner, 4 Dec 2026: "show past predictions with betting included in predictions prior to the fight
   * happening"; replaces the 1 Dec rule of logged picks only). data/ufc-prediction-history.json, from
   * scripts/ufc-market-odds-fit.py: one pick per past UFC bout from data known before it (ratings at the start of the
   * fight's quarter, the closing betting line where there was one, weights fitted on earlier fights). Worked out
   * afterwards, so it is labelled as such; a logged pick (data/ufc-prediction-log.json) always wins over it. */
  const dateOf = id => (/(\d{4}-\d{2}-\d{2})$/.exec(String(id || '')) || [])[1] || '';
  const near = (a, b) => { const x = Date.parse(a + 'T12:00:00Z'), y = Date.parse(b + 'T12:00:00Z'); return Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - y) <= 1.5 * DAY; };
  const pairKey = names => names.map(fold).sort().join('|');
  function historyEntry(hist, date, names) {
    if (!date || !Array.isArray(names) || names.length !== 2) return null;
    const want = pairKey(names);
    return ((hist && hist.bouts) || []).find(h => h && Array.isArray(h.fighters) && near(h.date, date) && pairKey(h.fighters.map(f => f.name)) === want) || null;
  }
  function pastReview(hist, date, names) {
    const h = historyEntry(hist, date, names);
    if (!h || !Array.isArray(h.winProbability) || h.winProbability.length !== 2) return null;
    const pick = h.winProbability[0] >= h.winProbability[1] ? 0 : 1;
    return { name: h.fighters[pick].name, pct: wholePercents(h.winProbability)[pick], void: false, correct: h.winner === pick,
      finish: null, past: true, market: h.basis === 'market+rating' };
  }
  /* Every scored pick, newest first: logged picks, then past picks for the bouts the log does not have. */
  function pastRows(log, hist) {
    const rows = [];
    for (const e of (log && log.entries) || []) {
      if (!e || !e.result || !Number.isInteger(e.result.winner) || !Array.isArray(e.winProbability)) continue;
      rows.push({ date: e.result.date || e.date, event: e.event || '', names: e.fighters.slice(0, 2), p: e.winProbability, winner: e.result.winner,
        market: e.basis === 'market+rating', logged: true });
    }
    for (const h of (hist && hist.bouts) || []) {
      if (!h || !Array.isArray(h.fighters) || !Array.isArray(h.winProbability) || !Number.isInteger(h.winner)) continue;
      const names = h.fighters.map(f => f.name), key = pairKey(names);
      if (rows.some(r => r.logged && near(r.date, h.date) && pairKey(r.names) === key)) continue;
      rows.push({ date: h.date, event: h.event || '', names, p: h.winProbability, winner: h.winner, market: h.basis === 'market+rating', logged: false });
    }
    for (const r of rows) { r.pick = r.p[0] >= r.p[1] ? 0 : 1; r.pct = wholePercents(r.p)[r.pick]; r.right = r.pick === r.winner; }
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }
  /* Rows grouped by card (event title, else date), newest card first. */
  function pastCards(rows) {
    const out = [];
    for (const r of rows) {
      const last = out[out.length - 1];
      if (last && (r.event ? last.event === r.event : !last.event && last.date === r.date) && near(last.date, r.date)) last.rows.push(r);
      else out.push({ event: r.event, date: r.date, rows: [r] });
    }
    return out;
  }
  /* Past cards: 2 at first (owner, 7 Dec 2026, mixed layout A + C: less scrolling), then 6 more per tap. */
  const PAST_FIRST = 2, PAST_STEP = 6;
  function pastHTML(log, hist, shown) {
    const rows = pastRows(log, hist);
    if (!rows.length) return '';
    const cards = pastCards(rows), n = Math.min(shown || PAST_FIRST, cards.length);
    const rate = xs => xs.length ? Math.round(xs.filter(r => r.right).length / xs.length * 100) + '%' : '';
    const mk = rows.filter(r => r.market), since = rows[rows.length - 1].date;
    const tile = (big, small) => '<div class="fp-stat"><b>' + big + '</b><span>' + small + '</span></div>';
    const strip = '<div class="fp-strip">' + tile(rate(rows), 'winners right, ' + rows.length.toLocaleString('en-GB') + ' fights since ' + esc(since.slice(0, 4))) +
      (mk.length ? tile(rate(mk), 'with betting prices (' + mk.length.toLocaleString('en-GB') + ' fights)') : '') +
      tile(rate(rows.filter(r => r.pct >= 70)), 'when 70% or more (' + rows.filter(r => r.pct >= 70).length.toLocaleString('en-GB') + ')') + '</div>';
    const name = (r, i) => '<span class="fp-past-n' + (r.winner === i ? ' is-won' : '') + '">' + esc(r.names[i]) + '</span>';
    const body = cards.slice(0, n).map(c => {
      const right = c.rows.filter(r => r.right).length;
      return '<div class="fp-rec-card fp-past-card"><h3>' + esc(c.event ? (root.BEFNEventTitle || (t => t))(c.event) : 'UFC') + '</h3><p class="fp-when">' + esc(fmt(c.date)) + ' · BEFN picked ' + right + ' of ' + c.rows.length + '</p>' +
        '<table class="fp-tbl fp-past-tbl"><thead><tr><th scope="col">Fight</th><th scope="col">BEFN pick</th><th scope="col"><span class="fp-sr">Result</span></th></tr></thead><tbody>' +
        c.rows.map(r => '<tr><td class="fp-past-fight">' + name(r, 0) + ' <i>vs</i> ' + name(r, 1) + '</td><td class="fp-past-pick"><b>' + esc(surname(r.names[r.pick])) + ' ' + r.pct + '%</b>' +
          (r.market ? '<small>with betting prices</small>' : '') + (r.logged ? '<small>saved before the fight</small>' : '') + '</td><td class="fp-past-v">' + verdict(r.right) + '</td></tr>').join('') +
        '</tbody></table></div>';
    }).join('');
    return '<section class="fp-past" id="fp-past"><h2>Past predictions</h2>' + strip + body +
      (n < cards.length ? '<button type="button" class="fp-past-more" data-fp-past-more>Show older cards</button>' : '') +
      '<p class="fp-foot">Each pick uses only what was known before the fight: the BEFN ratings as they stood at the start of that quarter and, where the fight had one, the closing betting price. Picks from 5 Dec 2026 are also saved before the fight and never changed. The winner’s name is in bold. Not betting advice.</p></section>';
  }
  const verdict = ok => ok === null ? '' : '<em class="fp-verdict ' + (ok ? 'is-right' : 'is-wrong') + '">' + (ok ? 'Correct' : 'Missed') + '</em>';
  function reviewHTML(r) {
    if (!r) return '';
    const f = r.finish;
    const finishLine = f ? '<span class="fp-review-row"><span>' + f.pct + '% ' + (f.early ? 'ends early' : 'goes the distance') +
      (f.happened === null ? '' : ' · ' + (f.happened ? 'it ended early' : 'it went the distance')) + '</span>' + verdict(f.correct) + '</span>' : '';
    const note = [r.past ? 'From what was known before the fight' : '', r.market ? 'includes betting prices' : ''].filter(Boolean).join(' · ');
    return '<div class="fp-review" role="group" aria-label="' + (r.past ? 'BEFN pick from before-fight data' : 'BEFN pick, logged before the fight') + '">' +
      '<span class="fp-review-k">BEFN pick</span>' +
      '<span class="fp-review-row"><span><b>' + esc(surname(r.name)) + ' ' + r.pct + '%</b>' + (r.void ? ' · no verdict, no winner' : '') + '</span>' + verdict(r.correct) + '</span>' +
      finishLine + (note ? '<span class="fp-review-note">' + esc(note.charAt(0).toUpperCase() + note.slice(1)) + '</span>' : '') + '</div>';
  }

  /* The evidence strip: overall hit rate, the hit rate at 70%+, and the live record. */
  function stripHTML(model, log) {
    const w = (model && model.winner) || {}, pools = Object.values(w).filter(x => x && x.bouts);
    const n = pools.reduce((a, x) => a + x.bouts, 0), acc = n ? pools.reduce((a, x) => a + x.accuracy * x.bouts, 0) / n : null;
    const hi = pools.flatMap(x => (x.reliability || []).filter(r => r.from >= HIGH)), hn = hi.reduce((a, r) => a + r.n, 0), hacc = hn ? hi.reduce((a, r) => a + r.actual * r.n, 0) / hn : null;
    const L = liveSummary(log), fights = Object.values(L.pools).reduce((a, x) => a + x.fights, 0), right = Object.values(L.pools).reduce((a, x) => a + x.right, 0);
    const tile = (big, small) => '<div class="fp-stat"><b>' + big + '</b><span>' + small + '</span></div>';
    return '<div class="fp-strip">' + (acc == null ? '' : tile(Math.round(acc * 100) + '%', 'winners right since 2024')) +
      (hacc == null ? '' : tile(Math.round(hacc * 100) + '%', 'right when 70%+ (' + hn + ' fights)')) +
      (L.since ? tile(fights ? right + '–' + (fights - right) : L.pending, fights ? 'live record' : 'live picks saved') : '') + '</div>';
  }
  function pageHTML(data, model, now, log, hist, pastShown) {
    const floor = dayKey(now - 2 * DAY);
    /* A card with a scored result in the log has been fought: it leaves the upcoming list (its picks are in the record below),
     * so a finished fight never sits here as an open prediction while the site waits for the next data build (14 Dec 2026). */
    const fought = new Set(((log && log.entries) || []).filter(e => e.result).map(e => e.eventId));
    const events = ((data && data.events) || []).filter(e => e.date >= floor && !fought.has(e.id)).sort((a, b) => a.date.localeCompare(b.date));
    /* Each card shows its first 3 picks, the rest behind "Show all" (assets/jump-row.js); a pinned row jumps to each card. */
    const SHOW = 3, evId = e => 'fp-ev-' + String(e.id || e.date).replace(/[^a-zA-Z0-9_-]/g, '-');
    const body = events.map(e => {
      const ok = e.bouts.filter(b => b.status === 'ok'), skipped = e.bouts.filter(b => b.status !== 'ok');
      const items = ok.map((b, i) => boutHTML(e, b, i === 0)), key = evId(e) + '-more', label = 'Show all ' + items.length + ' fights';
      const list = items.length > SHOW ? items.slice(0, SHOW).join('') + '<div class="befn-fold-more" hidden data-fold="' + key + '">' + items.slice(SHOW).join('') + '</div>' +
        '<button type="button" class="befn-foldbtn" data-fold-btn="' + key + '" data-fold-label="' + label + '" aria-expanded="false">' + label + '</button>' : items.join('');
      return '<section class="fp-event" id="' + evId(e) + '"><h2>' + esc(e.title) + '</h2><p class="fp-when">' + esc(fmt(e.date)) + '</p><div class="fp-list">' + list + '</div>' +
        (skipped.length ? '<p class="fp-skip">No estimate for ' + skipped.map(b => esc(b.fighters.map(f => f.name || 'a fighter').join(' vs '))).join('; ') + ': a fighter is new to the UFC or has no UFC record here yet.</p>' : '') + '</section>';
    }).join('');
    const records = liveHTML(log) + recordHTML(model);
    const short = t => String(t || '').replace(/^.*?:\s*/, '');
    const jumps = events.map(e => ['#' + evId(e), short(e.title)]).concat(pastRows(log, hist).length ? [['#fp-past', 'Past picks']] : [], records ? [['#fp-how', 'How it did']] : []);
    const jump = jumps.length > 1 ? '<nav class="befn-jump" aria-label="Jump to a card"><div class="befn-jumprow">' + jumps.map(j => '<button type="button" data-jump-to="' + esc(j[0]) + '">' + esc(j[1]) + '</button>').join('') + '</div></nav>' : '';
    return '<div class="fp"><h1 class="fa-h1">Fight predictions</h1>' +
      '<p class="fp-lede"><span class="fp-key">' + badge('high') + ' favourite at 70% or more</span> Not betting advice.</p>' + stripHTML(model, log) + jump +
      (body || '<p class="fp-skip">No announced UFC cards to estimate right now.</p>') +
      '<div data-fp-past>' + pastHTML(log, hist, pastShown) + '</div>' +
      (records ? '<details class="fp-more" id="fp-how"><summary>See how it did</summary>' + records + '</details>' : '') + '</div>';
  }

  /* ---------- browser ---------- */
  const st = {};
  let pending = null;
  function load() {
    if (!pending) pending = Promise.all([
      fetch('data/ufc-fight-predictions.json').then(r => r.ok ? r.json() : null).catch(() => null),
      fetch('data/ufc-prediction-model.json').then(r => r.ok ? r.json() : null).catch(() => null),
      fetch('data/ufc-prediction-log.json').then(r => r.ok ? r.json() : null).catch(() => null),
      fetch('data/ufc-prediction-history.json').then(r => r.ok ? r.json() : null).catch(() => null)]).then(([d, m, l, h]) => { st.data = d; st.model = m; st.log = l; st.hist = h; st.done = true; });
    return pending;
  }
  function fill() {
    if (typeof document === 'undefined' || !st.done) return;
    document.querySelectorAll('.fp-ref[data-fp-ev]:not([data-fp-done])').forEach(el => {
      el.dataset.fpDone = '1';
      const hit = lookup(st.data, el.dataset.fpEv, el.dataset.fpBout, (el.dataset.fpNames || '').split('|').filter(Boolean));
      if (hit) { el.outerHTML = refHTML(hit); }
    });
    document.querySelectorAll('[data-befn-predictions]').forEach(m => {
      if (m.dataset.fpDone) return;
      m.dataset.fpDone = '1';
      m.innerHTML = pageHTML(st.data, st.model, Date.now(), st.log, st.hist, st.pastShown);
      const sub = String(root.location.hash || '').split('/')[1];
      const t = sub && root.document.getElementById('fp-' + decodeURIComponent(sub));
      if (t) {
        if (t.tagName === 'DETAILS') t.open = true;
        /* A deep-linked bout folded behind "Show all": open its card's fold first. */
        const fold = t.closest('[data-fold][hidden]');
        if (fold) { fold.hidden = false; const btn = fold.parentNode.querySelector('[data-fold-btn="' + fold.dataset.fold + '"]'); if (btn) { btn.textContent = 'Show fewer'; btn.setAttribute('aria-expanded', 'true'); } }
        /* Photos and the page render land after this, pushing the bout down: aim again once things settle, unless the reader has scrolled. */
        const go = () => t.scrollIntoView({ block: 'start' });
        go(); let y = root.scrollY;
        [120, 600, 1500].forEach(ms => setTimeout(() => { if (Math.abs(root.scrollY - y) < 4 || root.scrollY < 4) { go(); y = root.scrollY; } }, ms));
      }
    });
  }
  /* The pick review for a finished bout once the log is in; '' meanwhile, and onReady runs when it arrives. */
  function reviewFor(eventId, names, result, onReady) {
    if (!st.done) { load().then(() => { if (typeof onReady === 'function') onReady(); }); return ''; }
    return reviewHTML(pickReview(st.log, eventId, names, result, st.hist));
  }
  function scan() {
    if (typeof document === 'undefined') return;
    if (!document.querySelector('.fp-ref[data-fp-ev]:not([data-fp-done]), [data-befn-predictions]:not([data-fp-done])')) return;
    load().then(fill);
  }
  if (typeof document !== 'undefined') document.addEventListener('click', e => {
    const b = e.target && e.target.closest && e.target.closest('[data-fp-past-more]');
    if (!b) return;
    st.pastShown = (st.pastShown || PAST_FIRST) + PAST_STEP;
    const box = b.closest('[data-fp-past]');
    if (box) box.innerHTML = pastHTML(st.log, st.hist, st.pastShown);
  });
  if (typeof document !== 'undefined') document.addEventListener('error', e => { const t = e.target; if (t && t.matches && t.matches('.fp-ph img')) t.remove(); }, true);
  const api = { pastRows, pastCards, pastHTML, pastReview, historyEntry, basisText, tier, logKey, methodKind, pickReview, reviewHTML, reviewFor, stripHTML, driversHTML, fold, wholePercents, lookup, summary, refHTML, boutHTML, recordHTML, liveSummary, liveHTML, pageHTML, anchor };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BEFNPredictions = api;
  if (typeof document !== 'undefined') {
    if (typeof MutationObserver !== 'undefined') new MutationObserver(scan).observe(document.documentElement, { subtree: true, childList: true });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', scan); else scan();
  }
})(typeof window !== 'undefined' ? window : globalThis);
