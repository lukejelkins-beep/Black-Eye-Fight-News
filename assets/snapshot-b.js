/* Fight snapshot, layout B (Phase 3 redesign): tale of the tape first, then the analysis, then the tabs.
 * Pure functions so tests can run them in Node. Everything here is arithmetic on numbers we already hold:
 *   - tape: height, reach, listed weight, stance and birth date from data/ufc-fighter-tape.json (UFCStats export)
 *   - tiles: last-five-fight numbers from data/ufc-card-snapshots.json
 * No predictions and no win chances. A missing number is left out or shown as a dash, never as zero.
 * The analysis lines only describe gaps in measured numbers, and only gaps above the thresholds below. */
(function (root) {
  'use strict';

  const isNum = v => typeof v === 'number' && Number.isFinite(v);
  // Thresholds for "worth saying". Below these the gap is within noise for a five-fight sample.
  const GAP = { slpm: 1.0, sapm: 1.0, td15: 1.0, kd15: 0.5, ctrlShare: 0.15, finish: 0.3, reachIn: 3, heightIn: 3, ageYears: 5 };
  const MAX_STATS_LINES = 3, MAX_TAPE_LINES = 2;

  const inchesText = n => isNum(n) ? Math.floor(n / 12) + '′' + (n % 12) + '″' : '—';

  // Age in whole years on `today` (a Date). Null when the date is missing or not plausible.
  function ageOn(born, today) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(born || ''));
    if (!m || !(today instanceof Date)) return null;
    const y = +m[1], mo = +m[2], d = +m[3];
    let age = today.getUTCFullYear() - y;
    if (today.getUTCMonth() + 1 < mo || (today.getUTCMonth() + 1 === mo && today.getUTCDate() < d)) age -= 1;
    return age >= 16 && age <= 60 ? age : null;
  }

  // Short name for sentences: the last word, unless both fighters would end up with the same one.
  function shortNames(names) {
    const strip = n => String(n || '').replace(/\s+(jr\.?|sr\.?|ii|iii)$/i, '').trim();
    const last = names.map(n => strip(n).split(/\s+/).pop());
    return last[0].toLowerCase() === last[1].toLowerCase() ? names.map(strip) : last;
  }

  // Rows for the tale of the tape. Each row: label, two display strings, and which side leads when that means something.
  function tapeRows(a, b, today) {
    const ta = (a && a.tape) || {}, tb = (b && b.tape) || {};
    const age = [ageOn(ta.born, today), ageOn(tb.born, today)];
    const lead = (x, y) => isNum(x) && isNum(y) && x !== y ? (x > y ? 0 : 1) : null;
    const rows = [
      { key: 'age', label: 'Age', v: age.map(x => isNum(x) ? String(x) : '—'), lead: null, have: age.some(isNum) },
      { key: 'height', label: 'Height', v: [inchesText(ta.heightIn), inchesText(tb.heightIn)], n: [ta.heightIn, tb.heightIn], lead: lead(ta.heightIn, tb.heightIn), have: isNum(ta.heightIn) || isNum(tb.heightIn) },
      { key: 'reach', label: 'Reach', v: [isNum(ta.reachIn) ? ta.reachIn + '″' : '—', isNum(tb.reachIn) ? tb.reachIn + '″' : '—'], n: [ta.reachIn, tb.reachIn], lead: lead(ta.reachIn, tb.reachIn), have: isNum(ta.reachIn) || isNum(tb.reachIn) },
      { key: 'weight', label: 'Listed weight', v: [isNum(ta.weightLb) ? ta.weightLb + ' lb' : '—', isNum(tb.weightLb) ? tb.weightLb + ' lb' : '—'], lead: null, have: isNum(ta.weightLb) || isNum(tb.weightLb) },
      { key: 'stance', label: 'Stance', v: [ta.stance || '—', tb.stance || '—'], lead: null, have: !!(ta.stance || tb.stance) }
    ];
    return rows.filter(r => r.have);
  }

  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const f1 = v => v.toFixed(1);
  const pct = v => Math.round(v * 100) + '%';

  // Plain-English lines about the gaps in the numbers. Returns [{ side: 0 | 1 | null, text }]; `side` is who the line is about.
  // Stats lines need both fighters to have 3+ stat fights (coverage "full"); tape lines do not.
  function analysisLines(a, b, names, today) {
    const short = shortNames(names), lines = [];
    const full = x => x && x.coverage === 'full' && x.tiles;
    const stats = [], tape = [];
    // who has the bigger value, and by how much; null when either is missing or the gap is under the threshold
    const gap = (va, vb, min) => isNum(va) && isNum(vb) && Math.abs(va - vb) >= min ? { hi: va > vb ? 0 : 1, lo: va > vb ? 1 : 0, vals: [va, vb] } : null;
    if (full(a) && full(b)) {
      const ta = a.tiles, tb = b.tiles;
      let g = gap(ta.slpm, tb.slpm, GAP.slpm);
      if (g) stats.push({ side: g.hi, text: 'lands more: ' + f1(g.vals[g.hi]) + ' to ' + f1(g.vals[g.lo]) + ' significant strikes a minute.' });
      g = gap(ta.sapm, tb.sapm, GAP.sapm);
      if (g) stats.push({ side: g.lo, text: 'takes less: absorbs ' + f1(g.vals[g.lo]) + ' to ' + f1(g.vals[g.hi]) + ' strikes a minute.' });
      g = gap(ta.td15, tb.td15, GAP.td15);
      if (g) stats.push({ side: g.hi, text: 'shoots more: ' + f1(g.vals[g.hi]) + ' to ' + f1(g.vals[g.lo]) + ' takedowns per 15 minutes.' });
      g = gap(ta.kd15, tb.kd15, GAP.kd15);
      if (g) stats.push({ side: g.hi, text: 'has the knockdown edge: ' + f1(g.vals[g.hi]) + ' to ' + f1(g.vals[g.lo]) + ' per 15 minutes.' });
      const winsOk = x => x.record && x.record.W >= 2;
      g = winsOk(a) && winsOk(b) ? gap(ta.finishShareOfWins, tb.finishShareOfWins, GAP.finish) : null;
      if (g) stats.push({ side: g.hi, text: 'finishes more: ' + pct(g.vals[g.hi]) + ' of recent wins, against ' + pct(g.vals[g.lo]) + '.' });
      g = gap(ta.ctrlShare, tb.ctrlShare, GAP.ctrlShare);
      if (g) stats.push({ side: g.hi, text: 'spends more of the fight in control: ' + pct(g.vals[g.hi]) + ' to ' + pct(g.vals[g.lo]) + '.' });
    } else {
      // Say why the stat lines are missing, instead of leaving a silent gap.
      [a, b].forEach((x, i) => {
        if (!full(x)) stats.push({ side: i, text: x && x.coverage === 'limited'
          ? 'has limited fight data (' + plural(x.statFights, 'fight') + '), so strike and grappling comparisons are not shown.'
          : 'has no measured fight data yet, so strike and grappling comparisons are not shown.' });
      });
    }
    const ta = (a && a.tape) || {}, tb = (b && b.tape) || {};
    let g = gap(ta.reachIn, tb.reachIn, GAP.reachIn);
    if (g) tape.push({ side: g.hi, text: 'has the reach: ' + g.vals[g.hi] + '″ to ' + g.vals[g.lo] + '″.' });
    if (ta.stance && tb.stance && ta.stance !== tb.stance) {
      tape.push({ side: null, text: short[0] + ' is ' + ta.stance.toLowerCase() + ' and ' + short[1] + ' is ' + tb.stance.toLowerCase() + '.', plain: true });
    }
    const ages = [ageOn(ta.born, today), ageOn(tb.born, today)];
    g = gap(ages[0], ages[1], GAP.ageYears);
    if (g) tape.push({ side: g.hi, text: 'is ' + plural(g.vals[g.hi] - g.vals[g.lo], 'year') + ' older: ' + g.vals[g.hi] + ' to ' + g.vals[g.lo] + '.' });
    g = gap(ta.heightIn, tb.heightIn, GAP.heightIn);
    if (g) tape.push({ side: g.hi, text: 'is taller: ' + inchesText(g.vals[g.hi]) + ' to ' + inchesText(g.vals[g.lo]) + '.' });
    const take = (list, n) => list.slice(0, n).map(l => ({ side: l.side, text: l.plain ? l.text : short[l.side] + ' ' + l.text }));
    lines.push(...take(stats, MAX_STATS_LINES), ...take(tape, MAX_TAPE_LINES));
    return lines;
  }

  const FORM_CLASS = { W: 'is-win', L: 'is-loss', D: 'is-draw', NC: 'is-nc' };
  function initialsOf(name) { return String(name || '').split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('').toUpperCase(); }

  // One fighter's figure (owner decision 7, 1 Dec 2026): the standard cut-out (fig.cutout, assets/img/cutouts-std/),
  // 96x120 on phones and 192x240 wider, with no disc, flag disc or greyed loser. No standard cut-out: the space is empty.
  function figureHTML(fig, name, esc) {
    const ok = fig && /^assets\/img\/cutouts-std\/[a-z]+\/[a-z0-9-]+\.webp$/.test(String(fig.cutout || ''));
    return '<span class="sb-fig befn-std-face" aria-hidden="true">' + (ok ? '<img class="befn-std sb-cut" src="' + esc(fig.cutout) + '" alt="" width="192" height="240" loading="lazy" decoding="async" onerror="this.remove()">' : '') + '</span>';
  }

  // Bar widths for a row where a bigger number is simply more (height, reach): each value as a share of the larger,
  // drawn from zero so the bars never exaggerate a gap. Null when the row has no bars or a side is missing.
  function barWidths(row) {
    if (!row || !row.n || !isNum(row.n[0]) || !isNum(row.n[1])) return null;
    const max = Math.max(row.n[0], row.n[1]);
    return max > 0 ? row.n.map(v => Math.round(v / max * 100)) : null;
  }

  // History edges (owner, 14 Dec 2026): how often the older fighter, and the one with the longer reach, has won a UFC
  // bout with a gap of this size, from data/ufc-tape-edges.json (scripts/build-ufc-tape-edges.py). Returns
  // { age, reach }, each { side, share: [a, b], won, bouts, caption } or null. side is who has the edge in the number
  // (older, longer), share the two sides' historical win shares in whole percent. Null when a value is missing, the
  // gap is level, or the bucket holds fewer than MIN_EDGE_BOUTS bouts.
  const MIN_EDGE_BOUTS = 100;
  const SHOW_REACH_EDGE = false;
  const DAY_MS = 86400000;
  function bornMs(born) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(born || ''));
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
  }
  function edgeRow(table, gap) {
    return (Array.isArray(table) ? table : []).find(r => r && isNum(r.min) && gap >= r.min && (r.max == null || gap < r.max)) || null;
  }
  function gapText(r, unit, under) {
    if (r.max == null) return r.min + '+' + unit;
    if (r.min === 0) return under + ' ' + r.max + unit;
    return r.max - r.min === 1 ? r.min + unit : r.min + '–' + (r.max - 1) + unit;
  }
  // Similar matchups by age (owner, 14 Dec 2026): bouts where the older fighter was within a year of this older
  // fighter's age and the younger within a year of the younger's. Null under MIN_EDGE_BOUTS.
  function agePairEdge(pairs, older, younger) {
    if (!Array.isArray(pairs) || !isNum(older) || !isNum(younger)) return null;
    let won = 0, bouts = 0;
    for (const p of pairs) {
      if (Array.isArray(p) && Math.abs(p[0] - older) <= 1 && Math.abs(p[1] - younger) <= 1 && isNum(p[2]) && isNum(p[3])) { won += p[2]; bouts += p[3]; }
    }
    return bouts >= MIN_EDGE_BOUTS ? { won, bouts } : null;
  }
  function tapeEdges(a, b, edges, today) {
    const ta = (a && a.tape) || {}, tb = (b && b.tape) || {}, out = { age: null, reach: null };
    if (!edges || edges.schema !== 1) return out;
    const make = (table, row, side, gap, caption) => {
      if (!row || !isNum(row.won) || !isNum(row.bouts) || row.bouts < MIN_EDGE_BOUTS || row.won > row.bouts) return null;
      const p = Math.round(row.won / row.bouts * 100), share = side === 0 ? [p, 100 - p] : [100 - p, p];
      // The chart: every bucket with enough bouts, this fight's marked.
      const chart = table.filter(r => r && isNum(r.won) && isNum(r.bouts) && r.bouts >= MIN_EDGE_BOUTS)
        .map(r => ({ label: r.max == null ? r.min + '+' : String(r.min), pct: Math.round(r.won / r.bouts * 100), on: r === row }));
      return { side, gap, pct: p, share, won: row.won, bouts: row.bouts, chart,
        caption: 'In ' + row.bouts.toLocaleString('en-US') + ' UFC fights ' + caption + ' ' + p + '%' };
    };
    const ba = bornMs(ta.born), bb = bornMs(tb.born);
    if (ba != null && bb != null && ba !== bb) {
      const years = Math.abs(bb - ba) / DAY_MS / 365.25, row = edgeRow(edges.age, years);
      if (row) out.age = make(edges.age, row, ba < bb ? 0 : 1, Math.floor(years), '');
      // Both ages known: the headline number comes from similar matchups when there are enough of them.
      const ages = [ageOn(ta.born, today || new Date()), ageOn(tb.born, today || new Date())];
      const older = ba < bb ? ages[0] : ages[1], younger = ba < bb ? ages[1] : ages[0];
      const pair = out.age && agePairEdge(edges.agePairs, older, younger);
      if (pair) {
        const p = Math.round(pair.won / pair.bouts * 100);
        Object.assign(out.age, { pct: p, won: pair.won, bouts: pair.bouts, ages: [younger, older], share: out.age.side === 0 ? [p, 100 - p] : [100 - p, p] });
      }
      // Told from the younger fighter's side (owner, 14 Dec 2026: "the younger fighter wins x%"): side is the younger
      // fighter, pct and the chart their win share.
      if (out.age) {
        const e = out.age, yp = 100 - e.pct;
        Object.assign(e, { side: 1 - e.side, pct: yp, won: e.bouts - e.won, chart: e.chart.map(c => ({ ...c, pct: 100 - c.pct })),
          caption: 'In ' + e.bouts.toLocaleString('en-US') + ' UFC fights ' + (e.ages ? 'between fighters about ' + e.ages[0] + ' and ' + e.ages[1]
            : 'with an age gap of ' + gapText(row, ' years', 'under').replace(/^1 years$/, '1 year')) + ', the younger fighter won ' + yp + '%' });
      }
    }
    if (isNum(ta.reachIn) && isNum(tb.reachIn) && ta.reachIn !== tb.reachIn) {
      const row = edgeRow(edges.reach, Math.abs(ta.reachIn - tb.reachIn));
      if (row) out.reach = make(edges.reach, row, ta.reachIn > tb.reachIn ? 0 : 1, Math.abs(ta.reachIn - tb.reachIn), 'with a reach gap of ' + gapText(row, '″', 'under') + ', the longer reach won');
    }
    return out;
  }
  // "History says" panel under the tape (recommended option, 14 Dec 2026): per edge, the historical win % big, who has the
  // edge in the numbers, and a small column chart of every gap bucket drawn from zero with this fight's bucket in red.
  const CHART_TOP = 80;   // the chart's ceiling in percent; no bucket comes near it
  function historyHTML(edges, names, esc) {
    esc = esc || String;
    if (!edges || (!edges.age && !edges.reach)) return '';
    const short = shortNames(names || ['', '']);
    const tile = (e, label, lead, unit) => {
      if (!e) return '';
      const bars = e.chart.map(c => '<span class="sb-hist-col' + (c.on ? ' is-on' : '') + '"><i style="height:' + Math.round(Math.min(c.pct, CHART_TOP) / CHART_TOP * 100) + '%"><em>' + c.pct + '</em></i>' +
        '<small>' + esc(c.label) + '</small></span>').join('');
      return '<div class="sb-hist-tile" role="group" aria-label="' + esc(label) + '">' +
        '<span class="sb-hist-lab">' + esc(label) + '</span>' +
        '<strong class="sb-hist-big">' + e.pct + '%</strong>' +
        '<span class="sb-hist-who"><b>' + esc(short[e.side]) + '</b> ' + esc(lead(e.gap)) + '. ' + esc(e.caption) + '.</span>' +
        '<span class="sb-hist-chart" aria-hidden="true">' + bars + '</span>' +
        '<span class="sb-hist-axis" aria-hidden="true">' + esc(unit) + '</span></div>';
    };
    return '<div class="sb-hist" role="note" aria-label="What history says"><p class="sb-hist-title">History says</p><div class="sb-hist-grid">' +
      tile(edges.age, 'Age gap', g => (g < 1 ? 'is a few months younger' : 'is ' + plural(g, 'year') + ' younger') + (edges.age.ages ? ' (' + edges.age.ages.join(' v ') + ')' : ''),
        'How often the younger fighter wins, by age gap') +
      tile(edges.reach, 'Reach gap', g => 'has ' + g + '″ more reach', 'How often the longer reach wins, by inches') +
      '</div></div>';
  }

  // The tale-of-the-tape rows, shared by the upcoming face-off and the finished-bout snapshot (owner, 1 Dec 2026: one
  // look in both places): the label over the two values, bars for height and reach drawn from zero, the leading side's
  // value and bar marked. labels: optional { key: text } overrides (e.g. age: 'Age on fight night'). '' with no rows.
  function tapeRowsHTML(rows, esc, labels) {
    esc = esc || String;
    const bar = (w, i, lead) => w ? '<span class="sb-bar sb-bar-' + (i ? 'b' : 'a') + (lead ? ' is-lead' : '') + '" aria-hidden="true"><i style="width:' + w[i] + '%"></i></span>' : '<span class="sb-bar" aria-hidden="true"></span>';
    const body = (rows || []).map(r => {
      const w = barWidths(r), label = (labels && labels[r.key]) || r.label;
      return '<div class="sb-row' + (w ? ' has-bars' : '') + '" role="group" aria-label="' + esc(label) + '">' +
        '<span class="sb-val' + (r.lead === 0 ? ' is-lead' : '') + '">' + esc(r.v[0]) + '</span>' + bar(w, 0, r.lead === 0) +
        '<span class="sb-lab">' + esc(label) + '</span>' +
        bar(w, 1, r.lead === 1) + '<span class="sb-val' + (r.lead === 1 ? ' is-lead' : '') + '">' + esc(r.v[1]) + '</span></div>';
    }).join('');
    return body ? '<div class="sb-rows">' + body + '</div>' : '';
  }

  // Layout B "face-off" (owner chose option B, 24 Nov 2026): the two figures face each other with a VS badge,
  // billing and weight class said once above them, then names, records and form, then the tape rows.
  // sides: [{ name, record, form: ['W','L',...], fig: { cutout, photo } }]; h.billing e.g. "Main event", h.division.
  function tapeHTML(sides, a, b, h) {
    const esc = h && h.esc ? h.esc : String;
    const today = (h && h.today) || new Date();
    const rows = tapeRows(a, b, today);
    // History edges on upcoming UFC cards only (h.edges is passed there); finished bouts and boxing have none.
    const edges = h && h.edges ? tapeEdges(a, b, h.edges, today) : null;
    // Reach tile off (owner's pick, 14 Dec 2026): a longer reach wins at most 59% of the time, too weak to show.
    if (edges && !SHOW_REACH_EDGE) edges.reach = null;
    const won = h && (h.winner === 0 || h.winner === 1) ? h.winner : null;
    // When either side has a tag (rank, tier, "Won"), both get the tag line, so the records stay level.
    const tagLine = sides.some(s => s && s.tags && s.tags.length);
    // Gym line (UFC upcoming cards only): plain context from data/ufc-fighter-gyms.json, never a score. When either side has
    // one, both get the line so the columns stay level; a missing gym shows a dash.
    const gymLine = sides.some(s => s && s.gym && s.gym.length);
    const info = (s, i) => '<div class="sb-fighter sb-' + (i ? 'b' : 'a') + (won === null ? '' : won === i ? ' is-winner' : ' is-loser') + '">' +
      '<strong class="sb-name">' + esc(s.name) + '</strong>' +
      (tagLine ? '<span class="sb-tags">' + (s.tags || []).map(t => '<em>' + esc(t) + '</em>').join('') + '</span>' : '') +
      '<span class="sb-record">' + esc(s.record || '—') + (s.note ? ' <small>' + esc(s.note) + '</small>' : '') + '</span>' +
      (s.form && s.form.length ? '<span class="sb-form" aria-label="Last ' + s.form.length + ' fights, newest first: ' + esc(s.form.join(', ')) + '">' +
        s.form.map((x, j) => { const RC = root.BEFNResultChip, m = (s.formMethods || [])[j];
          // The chip says how it ended (owner, 4 Dec 2026), the colour the result.
          return '<i class="' + (FORM_CLASS[x] || 'is-draw') + '" title="' + esc(RC ? RC.label(x, m) : x) + '">' + esc(RC ? RC.code(x, m) : x) + '</i>'; }).join('') + '</span>' : '') +
      (gymLine ? '<span class="sb-gym"><small>Trains at</small> ' + esc(s.gym && s.gym.length ? s.gym.slice(0, 2).join(', ') : '—') + '</span>' : '') + '</div>';
    const rowHTML = tapeRowsHTML(rows, esc);
    // A long chip ("Main event · Cruiserweight · 12 rounds") wraps on a phone: keep each part whole, break only at the dots.
    const chip = h ? [h.billing, h.division, h.rounds, h.status].filter(Boolean).map(p => String(p).replace(/ /g, ' ')).join(' · ') : '';
    return '<section class="sb-tape" aria-label="Tale of the tape"><h3 class="sb-title sb-title-hidden">Tale of the tape</h3>' +
      (chip ? '<p class="sb-chip">' + esc(chip) + '</p>' : '') +
      (h && h.result ? '<p class="sb-result"><b>Final</b> ' + esc(h.result) + '</p>' : '') +
      '<div class="sb-stage' + (won === null ? '' : won ? ' sb-won-b' : ' sb-won-a') + '">' + figureHTML(sides[0] && sides[0].fig, sides[0] && sides[0].name, esc) +
      '<span class="sb-vs" aria-hidden="true">VS</span>' + figureHTML(sides[1] && sides[1].fig, sides[1] && sides[1].name, esc) + '</div>' +
      '<div class="sb-head">' + sides.map(info).join('') + '</div>' +
      (rowHTML ? rowHTML +
        (rows.some(r => r.key === 'weight') ? '<p class="sb-note">Listed weight is as shown on UFCStats, not fight-day weight.</p>' : '') +
        (edges && (edges.age || edges.reach) ? historyHTML(edges, sides.map(x => x && x.name), esc) +
          '<p class="sb-note">History: UFC bouts with a winner since ' + esc(String(h.edges.from || '').slice(0, 4) || '1993') +
          ', birth dates from UFCStats. Not a prediction.</p>' : '') : '') +
      '</section>';
  }

  function analysisHTML(lines, h) {
    const esc = h && h.esc ? h.esc : String;
    const items = lines.length ? lines.map(l => '<li class="' + (l.side === 0 ? 'is-a' : l.side === 1 ? 'is-b' : 'is-n') + '">' + esc(l.text) + '</li>').join('')
      : '<li>No large gaps in the numbers we measure.</li>';
    return '<section class="sb-analysis" aria-label="Analysis"><h3 class="sb-title">Analysis</h3><ul>' + items + '</ul>' +
      '<p class="sb-note">From each fighter\'s last five UFC fights and listed measurements. These describe the numbers; they are not predictions.</p></section>';
  }

  // Tabs. `tabs` is [[id, label]]; `active` is one of the ids.
  function tabsHTML(tabs, active, h) {
    const esc = h && h.esc ? h.esc : String;
    return '<div class="sb-tabs" role="tablist" aria-label="More about this fight">' + tabs.map(([id, label]) =>
      '<button type="button" role="tab" data-befn-history-tab="' + esc(id) + '" aria-selected="' + String(active === id) + '" class="' + (active === id ? 'is-active' : '') + '">' + esc(label) + '</button>').join('') + '</div>';
  }

  // Boxing face-off helpers (24 Nov 2026). The boxer's figure: their standard cut-out when data/boxing-cutout-register.json
  // keeps one, else null (an empty space). The register id is read from the row's
  // BEFN-held photo (assets/img/boxing/<id>-thumb.webp) when there is one, so a name written differently on the card
  // still finds its cutout; otherwise the name's slug is used.
  function boxingFigure(slug, register, rowSrc) {
    const src = String(rowSrc || '');
    const held = /^assets\/img\/boxing\/([a-z0-9-]+)-(?:thumb|card|portrait)\.webp$/.exec(src);
    const id = held ? held[1] : String(slug || '');
    // Standard cut-outs only (owner decision 7, 1 Dec 2026): no photo in a disc; null leaves the space empty.
    const Std = (typeof window !== 'undefined' && window.BEFNCutoutStd) || null;
    const url = id && register && register[id] && register[id].ok === true && Std ? Std.url('boxing', id, 'l') : '';
    return url ? { cutout: url, flag: '' } : null;
  }
  // Stance as a BEFN profile's meta line states it ("Stance: Orthodox Promotion: ..."); '' when not stated.
  function stanceOf(meta) {
    const m = /\bStance:\s*(orthodox|southpaw|switch)\b/i.exec(String(meta || ''));
    return m ? m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase() : '';
  }
  // "32-0 (26 KOs)" -> { record: '32-0', kos: '26 KOs' }.
  function splitKOs(text) {
    const s = String(text || '').trim(), m = /\s*\(\s*(\d+\s*KOs?)\s*\)\s*$/i.exec(s);
    return m ? { record: s.slice(0, m.index).trim(), kos: m[1].replace(/\s+/g, ' ') } : { record: s, kos: '' };
  }
  // Older boxing rows prefix the opponent with their initials ("DS DeAndre Savage"); drop the prefix only when it matches.
  function dropInitials(name) {
    const s = String(name || '').trim(), m = /^([A-Z]{2,3})\s+(.+)$/.exec(s);
    if (!m) return s;
    const ini = m[2].split(/\s+/).map(w => w.normalize('NFKD').replace(/[^A-Za-z]/g, '').charAt(0).toUpperCase()).join('');
    // "DS DeAndre Savage" (first letters) or "GM German Garcia Montes" (first and last name only).
    return ini.startsWith(m[1]) || (m[1].length === 2 && ini.length > 2 && m[1] === ini[0] + ini[ini.length - 1]) ? m[2] : s;
  }

  const api = { GAP, inchesText, ageOn, shortNames, tapeRows, tapeEdges, historyHTML, barWidths, tapeRowsHTML, analysisLines, figureHTML, tapeHTML, analysisHTML, tabsHTML, initialsOf,
    boxingFigure, stanceOf, splitKOs, dropInitials };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.BEFNSnapshotB = api;
})(typeof window !== 'undefined' ? window : globalThis);
