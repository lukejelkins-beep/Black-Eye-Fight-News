/* "Who wins?" fight-night card (owner, 8 Dec 2026: option A, "Fight-night card", with option B's upset path).
 *
 * Any two rated UFC fighters, active or past, picked by search. No win percentage (owner: "like video game rankings"):
 * each fighter has an OVR and eight attribute ratings, the call is a label (Too close to call, Slight edge, Clear edge,
 * Big favourite) with the most likely way it ends, four reasons from their UFC statistics, the finish clip, and the
 * underdog's path with its own clip.
 *
 * Numbers, and where they come from:
 *  - OVR: an active fighter's BEFN rating (Overall, data/ufc-stats/leaderboards.json); a past fighter's best BEFN rating
 *    (data/ufc-stats/former-search.json, worked out today's way). The rating is a chance against an average UFC fighter
 *    of the same sex, so an OVR moves on the log-odds scale, the same arithmetic the old % compare used.
 *  - Weight edge: data/ufc-who-wins-weights.json (scripts/build-ufc-who-wins-weights.py), the log-odds a fighter gains per
 *    division heavier, fitted on UFC bouts between fighters from different divisions against the ratings they had going
 *    in. Two divisions apart is flagged as an estimate; three or more apart, and women against men, get no call.
 *  - Attributes 1-99: where a fighter's UFC career rate sits among every rated UFC fighter of the same sex since 2000
 *    (data/ufc-stats/alltime.json), so past and present are on one scale.
 *  - How it ends: the favourite's most common way to win in the UFC (knockout, submission or decision; ties in that order).
 *  - Clip: the fighter's own finish of that kind from data/ufc-ko-clips.json (assets/ko-clips.js plays it), else the
 *    opponent being finished that way, else none (never
 *    other fighters' bouts).
 *
 * Mounted by assets/fighter-insights.js into <section data-who-wins> after the Ratings group of the UFC stats boards:
 * BEFNWhoWins.mount(root, {boardData, division}). */
(function (root) {
  'use strict';
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const fold = s => String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const lo = p => Math.log(p / (100 - p));
  const inv = l => 100 / (1 + Math.exp(-l));
  const clampP = p => Math.min(99.9, Math.max(0.1, p));
  // BEFN's own skill ratings, 1-99 (owner, 9 Dec 2026: "just have peak ratings for the befn ones striking, grappling etc").
  // Scores to one decimal (owner, 9 Dec 2026), so fighters who all round to 99 still separate.
  const SKILLS = [['Striking', 'strikingScore'], ['Grappling', 'grapplingScore'], ['Wrestling', 'wrestlingScore'], ['Results', 'resultsScore']];
  const d1 = v => v == null ? null : Math.round(Math.max(1, Math.min(99.9, v)) * 10) / 10;
  const f1 = v => v == null ? '\u2013' : d1(v).toFixed(1);
  const METHODS = { ko: ['by knockout', 'knockouts', 'a knockout'], sub: ['by submission', 'submissions', 'a submission'], dec: ['on points', 'decisions', 'a decision'] };
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const PARTICLES = new Set(['da', 'de', 'do', 'dos', 'das', 'van', 'von', 'la', 'le', 'del', 'di', 'st', 'st.']);

  /* ---------- pure model (tested in tests/test-who-wins.cjs) ---------- */
  function shortName(name) {
    const w = String(name || '').trim().split(/\s+/);
    if (w.length < 2) return w[0] || '';
    const prev = w[w.length - 2];
    return (PARTICLES.has(prev.toLowerCase()) ? prev + ' ' : '') + w[w.length - 1];
  }
  function ladderOf(div, weights) {
    const d = weights && weights.divisions;
    if (!d) return null;
    if (d.men.includes(div)) return d.men;
    if (d.women.includes(div)) return d.women;
    return null;
  }
  /** Divisions from a to b (positive: b is the heavier), or null when they are not on one ladder. */
  function stepsBetween(a, b, weights) {
    const la = ladderOf(a.div, weights), lb = ladderOf(b.div, weights);
    if (!la || la !== lb) return null;
    return lb.indexOf(b.div) - la.indexOf(a.div);
  }
  function edgeLabel(gap) {
    return gap < 0.25 ? 'Too close to call' : gap < 0.6 ? 'Slight edge' : gap < 1.2 ? 'Clear edge' : 'Big favourite';
  }
  /** The way a fighter most often wins in the UFC: ko, sub or dec (ties go in that order). */
  function methodOf(t) {
    if (!t || !t.wins) return 'dec';
    const ko = t.ko || 0, sub = t.sub || 0, dec = Math.max(0, t.wins - ko - sub);
    return ko >= sub && ko >= dec ? 'ko' : sub >= dec ? 'sub' : 'dec';
  }
  /** The call for two fighters: null fields with a reason when BEFN makes none. */
  function call(a, b, weights) {
    if (!a || !b) return { none: 'Pick two fighters.' };
    if (a.slug === b.slug) return { none: 'Pick two different fighters.' };
    if (a.pool !== b.pool) return { none: 'Women and men are rated in separate pools, so BEFN makes no call.' };
    const steps = stepsBetween(a, b, weights);
    if (steps == null) return { none: 'BEFN has no division for one of these fighters, so it makes no call.' };
    if (Math.abs(steps) > 2) {
      const ev = (weights.evidence && weights.evidence[a.pool]) || {};
      const far = Object.keys(ev).filter(k => Number(k) >= 3).reduce((n, k) => n + ev[k][1], 0);
      return { none: 'They are ' + Math.abs(steps) + ' divisions apart. The UFC has had ' + (far ? 'only ' + plural(far, 'fight', 'fights') : 'no fights') + ' three or more divisions apart since 2000, so BEFN makes no call.' };
    }
    const per = Number(weights.edgePerDivision) || 0;
    const edgeA = steps < 0 ? -steps * per : 0, edgeB = steps > 0 ? steps * per : 0;
    const la = lo(clampP(a.ovr)) + edgeA, lb = lo(clampP(b.ovr)) + edgeB;
    const fav = la >= lb ? a : b, dog = fav === a ? b : a, gap = Math.abs(la - lb);
    return {
      steps, heavier: steps > 0 ? b : steps < 0 ? a : null,
      ovrA: inv(la), ovrB: inv(lb), plusA: d1(inv(la)) - d1(a.ovr), plusB: d1(inv(lb)) - d1(b.ovr),
      fav, dog, gap, label: edgeLabel(gap), method: methodOf(fav.totals), dogMethod: methodOf(dog.totals)
    };
  }
  /** Every pickable fighter: active rated fighters at their BEFN rating now, past fighters at their best. */
  function buildPool(d) {
    const out = new Map();
    const at = d.alltime, F = at.fighterFields, rf = at.rowFields, tf = at.totalFields;
    const rows = new Map(at.rows.map(r => [r[0], r])), tots = new Map(at.totals.map(r => [r[0], r]));
    const poolOfDiv = div => /^womens-/.test(div || '') ? 'women' : 'men';
    const small = (d.weights && d.weights.tdDefSmall) || {};
    const stat = (i) => {
      const r = rows.get(i); if (!r) return null;
      const o = {}; rf.forEach((k, j) => { o[k] = r[j]; });
      // Fewer than 20 takedown attempts faced: the boards leave TD defence blank; here it is shown from what they faced, marked.
      const sm = small[at.fighters[i][0]];
      if (o.tdDef == null && sm && sm[1]) { o.tdDef = sm[0] / sm[1]; o.tdDefSmall = sm; }
      return o;
    };
    const total = (i) => { const r = tots.get(i); if (!r) return null; const o = {}; tf.forEach((k, j) => { o[k] = r[j]; }); return { ...o, wins: o.winsTotal, ko: o.koWinsTotal, sub: o.subWinsTotal }; };
    const idx = new Map(at.fighters.map((f, i) => [f[0], i]));
    const peaks = (d.weights && d.weights.peakSkills) || {};
    // The rating today is itself one the fighter reached, so a peak is never below it (the career-high file is
    // rebuilt on its own schedule and its pool can differ slightly from today's).
    const bestOf = (pk, now) => !pk ? now || null : !now ? pk : pk.map((v, i) => v == null ? now[i] : now[i] == null ? v : Math.max(v, now[i]));
    const add = (slug, name, div, ovr, era, year, record, peak, nowSkills) => {
      const i = idx.get(slug); if (i == null || ovr == null) return;
      const stats = stat(i), totals = total(i);
      if (!stats || !totals) return;
      const pool = poolOfDiv(div);
      // Best rating: a past fighter's is their OVR; an active fighter's is their career high (alltime.json totals).
      const best = era === 'peak' ? [ovr, year] : peak && peak[0] != null ? peak : [ovr, null];
      out.set(slug, { slug, name, div, pool, ovr, era, year, record, lastYear: at.fighters[i][F.indexOf('lastYear')], stats, totals, nowSkills: nowSkills || null, peakSkills: bestOf(peaks[slug], nowSkills), nowOvr: era === 'now' ? ovr : null, peakOvr: best[0], peakYear: best[1] });
    };
    const B = d.board;
    if (B) {
      const ov = B.ratingFields.indexOf('overall');
      for (const r of B.ratings) {
        const f = B.fighters[r[0]]; if (!f) continue;
        const i = idx.get(f[0]), t = i == null ? null : tots.get(i), hk = tf.indexOf('scoreHigh'), hy = tf.indexOf('scoreHighYear');
        const skills = SKILLS.map(([, k]) => { const j = B.ratingFields.indexOf(k); return j >= 0 && r[j] != null ? d1(r[j]) : null; });
        add(f[0], f[1], f[2], r[ov], 'now', null, f[7], t && hk >= 0 && t[hk] != null && t[hk] >= r[ov] ? [t[hk], t[hy]] : null, skills);
      }
    }
    const home = (d.weights && d.weights.home) || {};
    const fs = d.former && d.former.fighters;
    if (fs) for (const [slug, v] of Object.entries(fs)) {
      if (out.has(slug)) continue;
      const i = idx.get(slug); if (i == null) continue;
      const f = at.fighters[i];
      add(slug, f[1], home[slug] || f[2], v[0], 'peak', v[1], f[F.indexOf('record')]);
    }
    return out;
  }
  /** A fighter as shown in a mode: "now" is the BEFN rating today for an active fighter; a retired fighter, and
   *  everyone in "peak", is shown at their best rating (owner, 8 Dec 2026). */
  function asMode(f, mode) {
    if (!f) return f;
    const peak = mode === 'peak' || f.era === 'peak';
    const sk = (peak ? f.peakSkills : f.nowSkills) || [];
    return { ...f, ovr: peak ? f.peakOvr : f.nowOvr, shown: peak ? 'peak' : 'now', shownYear: peak ? f.peakYear : null,
      attrs: SKILLS.map(([label], i) => [label, sk[i] == null ? null : sk[i]]) };
  }
  function search(pool, q, limit) {
    const words = fold(q).split(/[^a-z0-9]+/).filter(Boolean);
    if (!words.length) return [];
    const hits = [];
    for (const f of pool.values()) { const n = fold(f.name); if (words.every(w => n.includes(w))) hits.push(f); }
    const first = fold(q).trim();
    hits.sort((x, y) => (fold(y.name).startsWith(first) - fold(x.name).startsWith(first)) || y.ovr - x.ovr);
    return hits.slice(0, limit || 8);
  }

  /* ---------- text ---------- */
  const n1 = v => (Math.round(v * 10) / 10).toFixed(1);
  const pc = v => Math.round(v * 100) + '%';
  function dur(sec) {
    const m = Math.round((sec || 0) / 60);
    if (m < 1) return 'under a minute';
    if (m < 60) return plural(m, 'minute', 'minutes');
    const h = Math.floor(m / 60), r = m % 60;
    return h + ' h ' + (r ? r + ' min' : '');
  }
  const divName = (d, div) => (d.alltime.divisions && d.alltime.divisions[div]) || div;
  function recordText(r) { return r ? r[0] + '-' + r[1] + (r[2] ? '-' + r[2] : '') + (r[3] ? ' (' + r[3] + ' NC)' : '') : ''; }

  /** Four reasons, each led by the fighter the numbers favour. */
  function reasons(c) {
    const { fav, dog } = c, A = shortName(fav.name), out = [];
    const att = (f, label) => (f.attrs.find(x => x[0] === label) || [])[1] || 0;
    const sLead = att(fav, 'Striking') >= att(dog, 'Striking') ? fav : dog, sOther = sLead === fav ? dog : fav;
    out.push(['Striking: ' + shortName(sLead.name), 'Lands ' + n1(sLead.stats.slpm) + ' significant strikes a minute to ' + shortName(sOther.name) + '’s ' + n1(sOther.stats.slpm) +
      ', with ' + plural(sLead.totals.knockdownsTotal || 0, 'knockdown', 'knockdowns') + ' in ' + plural(sLead.stats.statFights, 'UFC fight', 'UFC fights') + '.']);
    const wLead = (wrestle(fav) >= wrestle(dog)) ? fav : dog, wOther = wLead === fav ? dog : fav;
    out.push(['Wrestling: ' + shortName(wLead.name), plural(wLead.totals.takedownsTotal || 0, 'UFC takedown', 'UFC takedowns') + ' at ' + n1(wLead.stats.td15 || 0) + ' per 15 minutes.' +
      (wOther.stats.tdDefSmall ? ' ' + shortName(wOther.name) + ' has stopped ' + wOther.stats.tdDefSmall[0] + ' of the ' + wOther.stats.tdDefSmall[1] + ' takedowns tried on them.' :
        wOther.stats.tdDef != null ? ' ' + shortName(wOther.name) + ' has stopped ' + pc(wOther.stats.tdDef) + ' of takedown attempts.' : '')]);
    const cLead = (fav.stats.ctrlShare || 0) >= (dog.stats.ctrlShare || 0) ? fav : dog, cOther = cLead === fav ? dog : fav;
    out.push(['Control: ' + shortName(cLead.name), 'On top for ' + pc(cLead.stats.ctrlShare || 0) + ' of cage time (' + dur(cLead.totals.controlTotal).trim() + ' in all). ' +
      shortName(cOther.name) + ' has spent ' + dur(cOther.totals.controlledTotal).trim() + ' under control in the UFC.']);
    const m = c.method, t = fav.totals, n = m === 'ko' ? t.ko : m === 'sub' ? t.sub : Math.max(0, t.wins - t.ko - t.sub);
    const lossK = m === 'ko' ? dog.totals.koLossesTotal : m === 'sub' ? dog.totals.subLossesTotal : null;
    const been = m === 'ko' ? 'stopped by strikes' : 'submitted';
    out.push(['How ' + A + ' wins', n + ' of ' + A + '’s ' + t.wins + ' UFC wins are ' + METHODS[m][1] + ', the most common result.' +
      (lossK == null ? '' : ' ' + shortName(dog.name) + (lossK ? ' has been ' + been + ' ' + plural(lossK, 'time', 'times') : ' has never been ' + been) + ' in ' + plural(dog.totals.fights, 'UFC fight', 'UFC fights') + '.')]);
    return out;
  }
  function wrestle(f) { const v = f.attrs.find(x => x[0] === 'Wrestling'); return v && v[1] || 0; }
  /** The underdog's strongest lead, for the upset path. */
  function bestLead(c) {
    let best = null;
    c.dog.attrs.forEach(([label, v], i) => { const o = c.fav.attrs[i][1]; if (v != null && o != null && v - o > 0 && (!best || v - o > best[1] - best[2])) best = [label, v, o]; });
    return best;
  }

  /* ---------- clips ---------- */
  // Only clips of the two fighters picked (owner, 9 Dec 2026: "When penn is selected i get vids of other people"):
  // the winner's own finish of that kind, else the opponent being finished that way, else no clip.
  function clipFor(f, opp, kind) {
    const K = root.BEFNKoClips; if (!K || kind === 'dec') return null;
    const want = c => kind === 'sub' ? K.isSub(c) : !K.isSub(c);
    const own = K.forFighter(f.slug).filter(want);
    if (own.length) return { clip: own[0], own: true };
    const lost = K.all().filter(c => want(c) && c.loserSlug === opp.slug);
    return lost.length ? { clip: lost[0], own: false } : null;
  }
  function clipHTML(f, opp, kind) {
    const x = clipFor(f, opp, kind); if (!x) return '';
    const what = kind === 'sub' ? 'submission' : 'knockout';
    const label = x.own ? esc(shortName(f.name)) + '’s own ' + what
      : esc(shortName(opp.name)) + (kind === 'sub' ? ' submitted' : ' stopped') + ' by ' + esc(shortName(x.clip.winner || ''));
    return '<div class="ww-clip"><p class="ww-cliplabel">' + label + '</p>' + root.BEFNKoClips.html(x.clip) + '</div>';
  }

  /* ---------- pictures ---------- */
  // Where the fighter stands across each Hall of Fame photo (% from the left), set by eye on a contact sheet
  // (9 Dec 2026): the stage slot is tall and narrow, so the photo's own focus, set for wide tiles, can miss them.
  const STAGE_X = { 'jon-jones': 50, 'georges-st-pierre': 45, 'anderson-silva': 25, 'demetrious-johnson': 62, 'matt-hughes': 37,
    'stipe-miocic': 47, 'daniel-cormier': 30, 'bj-penn': 45, 'tj-dillashaw': 72, 'cain-velasquez': 30, 'ronda-rousey': 78,
    'khabib-nurmagomedov': 70, 'frankie-edgar': 78, 'joanna-jedrzejczyk': 52, 'francis-ngannou': 75, 'tyron-woodley': 72,
    'robbie-lawler': 50, 'michael-bisping': 50, 'andrei-arlovski': 47, 'chuck-liddell': 27, 'rich-franklin': 72,
    'benson-henderson': 60, 'dominick-cruz': 25, 'tito-ortiz': 75 };
  function figure(d, f) {
    const fb = d.fullbody && d.fullbody.cutouts && d.fullbody.cutouts[f.slug];
    if (fb && fb.ok === true && fb.sport === 'ufc' && fb.attestation) return '<img class="ww-fb" src="assets/img/fullbody-cutouts/' + esc(f.slug) + '.webp" alt="" decoding="async">';
    // No full-body cut-out (most retired fighters): an action photo, faded into the band with no frame (owner, 9 Dec
    // 2026, on Khabib's head cut-out: "Are we able to get a full body shot or action shot?"). The curated Hall of Fame
    // photo first, then the profile action photo; the standard head cut-out only when neither exists.
    const feats = (d.hof && d.hof.features) || [];
    const hof = feats.find(x => x.slug === f.slug && x.src && x.use !== 'band') || feats.find(x => x.slug === f.slug && x.src);
    const act = d.action && d.action.photos && d.action.photos[f.slug];
    const photo = hof ? { src: hof.src, focus: STAGE_X[f.slug] != null ? STAGE_X[f.slug] + '% 20%' : hof.focus } : act && act.file ? { src: act.file, focus: act.focus } : null;
    if (photo && /^assets\/img\/(hof|action)\/[a-z0-9-]+\.webp$/.test(photo.src)) return '<img class="ww-act" src="' + esc(photo.src) + '" alt="" decoding="async" style="object-position:' + esc(photo.focus || '50% 30%') + '">';
    const Std = root.BEFNCutoutStd, u = Std && Std.ready && Std.ready() ? Std.first(['ufc', 'champion', 'mma'], f.slug, 'l') : '';
    return u ? '<img class="ww-head" src="' + esc(u) + '" alt="" decoding="async">' : '<span class="ww-nofig" aria-hidden="true"></span>';
  }

  /* ---------- state and render ---------- */
  const st = { data: null, pool: null, loading: null, a: null, b: null, picked: false, division: null, open: null, q: '', mode: 'now' };
  function load(board) {
    if (st.loading) return st.loading;
    const get = u => fetch(u).then(r => r.ok ? r.json() : null).catch(() => null);
    st.loading = Promise.all([get('data/ufc-stats/alltime.json'), get('data/ufc-stats/former-search.json'), get('data/ufc-who-wins-weights.json'),
      get('data/fullbody-cutout-register.json'), get('data/ufc-fighter-tape.json'), get('data/ufc-hall-of-fame.json'), get('data/ufc-action-photo-register.json'),
      root.BEFNKoClips ? root.BEFNKoClips.load() : null, root.BEFNCutoutStd ? root.BEFNCutoutStd.load() : null])
      .then(([alltime, former, weights, fullbody, tape, hof, action]) => {
        if (!alltime || !weights) { st.failed = true; return; }
        st.data = { alltime, former, weights, fullbody, tape: tape && tape.fighters, hof, action, board };
        st.pool = buildPool(st.data);
      });
    return st.loading;
  }
  function defaults(division) {
    // A division picked on the boards: its top two. Otherwise the division of the best-rated man.
    const now = [...st.pool.values()].filter(f => f.era === 'now').sort((x, y) => y.ovr - x.ovr);
    const top = now.find(f => f.pool === 'men'), div = division && division !== 'all' ? division : top && top.div;
    const list = now.filter(f => f.div === div);
    if (list.length >= 2) { st.a = list[1].slug; st.b = list[0].slug; }
  }
  // Listed weight (UFCStats), else the division's limit, so every fighter shows one.
  const LIMIT = { flyweight: 125, bantamweight: 135, featherweight: 145, lightweight: 155, welterweight: 170, middleweight: 185, 'light-heavyweight': 205, heavyweight: 265,
    'womens-strawweight': 115, 'womens-flyweight': 125, 'womens-bantamweight': 135, 'womens-featherweight': 145 };
  function lbs(f) { const t = st.data.tape && st.data.tape[f.slug.replace(/-/g, '')]; return (t && t.weightLb) || LIMIT[f.div] || null; }

  function duel(label, a, b) {
    const w = a != null && b != null ? (a - b >= 5 ? 'a' : b - a >= 5 ? 'b' : '') : '';
    const num = (v, me) => '<b' + (w === me ? ' class="is-up"' : '') + '>' + f1(v) + '</b>';
    const bar = (v, me, side) => '<span class="ww-bar ww-bar-' + side + '"><i' + (w === me ? ' class="is-up"' : '') + ' style="width:' + (v || 0) + '%"></i></span>';
    return '<li class="ww-duel">' + num(a, 'a') + bar(a, 'a', 'l') + '<span class="ww-attr">' + esc(label) + '</span>' + bar(b, 'b', 'r') + num(b, 'b') + '</li>';
  }
  function pickHTML(slot, f) {
    return '<label class="ww-pick"><span class="ww-sr">' + (slot === 'a' ? 'Fighter' : 'Opponent') + '</span>' +
      '<input type="search" class="ww-q" data-ww-q="' + slot + '" value="' + esc(f ? shortName(f.name) : '') + '"' + (f ? ' aria-label="' + (slot === 'a' ? 'Fighter: ' : 'Opponent: ') + esc(f.name) + '. Type to change"' : '') + ' placeholder="Search a fighter" autocomplete="off" spellcheck="false" aria-controls="ww-sugg">' +
      '</label>';
  }
  function suggHTML() {
    if (!st.open || !st.q.trim()) return '';
    const hits = search(st.pool, st.q, 8);
    return '<ul class="ww-sugg" id="ww-sugg" role="listbox">' + (hits.length ? hits.map(f => '<li><button type="button" data-ww-pick="' + esc(f.slug) + '"><b>' + esc(f.name) + '</b><span>' +
      esc(divName(st.data, f.div)) + ' · ' + (f.era === 'peak' ? 'peak ' + f.year : 'now') + '</span><i>' + f1(f.ovr) + '</i></button></li>').join('') :
      '<li class="ww-none">No rated UFC fighter matches. A fighter needs three UFC fights with full statistics.</li>') + '</ul>';
  }
  function weightHTML(c, a, b) {
    if (!c.heavier) return '';
    const H = c.heavier, L = H === a ? b : a, steps = Math.abs(c.steps), w = st.data.weights;
    const ha = lbs(H), la = lbs(L), plus = H === a ? c.plusA : c.plusB;
    const big = ha && la && ha > la ? '+' + (ha - la) + ' lb' : '+' + plural(steps, 'division', 'divisions');
    const two = (w.evidence[a.pool] && w.evidence[a.pool]['2'] || [0, 0])[1];
    return '<div class="ww-weight"><b>' + esc(big) + '</b><p>' + esc(shortName(H.name)) + ' is ' + (steps === 1 ? 'one division' : 'two divisions') + ' heavier. ' +
      'Between equally rated fighters, the heavier one wins about ' + Math.round(inv(w.edgePerDivision)) + '% of UFC fights a division apart (' + Number(w.fitBouts).toLocaleString('en-AU') + ' fights since 2000): ' +
      (plus > 0.05 ? '+' + plus.toFixed(1) + ' OVR here.' : 'under 0.1 OVR here.') + (steps === 2 ? ' Only ' + two + ' fights were two divisions apart, so this is an estimate.' : '') + '</p></div>';
  }
  function html() {
    const d = st.data, a = asMode(st.pool.get(st.a), st.mode), b = asMode(st.pool.get(st.b), st.mode);
    const c = call(a, b, d.weights);
    const head = '<div class="ww-head-row"><h3 id="ww-h">Who wins?</h3><span>Any two rated UFC fighters, past or present</span></div>';
    const allPast = a && b && a.era === 'peak' && b.era === 'peak';
    const modeBtn = (m, label) => '<button type="button" data-ww-mode="' + m + '" aria-pressed="' + (allPast ? m === 'peak' : st.mode === m) + '"' + (m === 'now' && allPast ? ' disabled' : '') + '>' + label + '</button>';
    const modes = '<div class="ww-modes" role="group" aria-label="Compare ratings">' + modeBtn('now', 'Now') + modeBtn('peak', 'Peak') +
      '</div>';
    const picks = '<div class="ww-picks">' + pickHTML('a', a) + '<span class="ww-vs" aria-hidden="true">VS</span>' + pickHTML('b', b) + '</div>' + suggHTML() + modes;
    if (c.none) return head + '<div class="ww-band">' + picks + '<p class="ww-none-call">' + esc(c.none) + '</p></div>';
    const ovr = (f, v, plus, side) => '<div class="ww-ovr ww-ovr-' + side + '"><b>' + f1(v) + '</b><span>OVR</span>' + (plus > 0.05 ? '<em>' + f1(f.ovr) + ' +' + plus.toFixed(1) + ' weight</em>' : '') + '</div>';
    const band = '<div class="ww-band">' + picks +
      '<div class="ww-stage">' + ovr(a, c.ovrA, c.plusA, 'l') + ovr(b, c.ovrB, c.plusB, 'r') +
      '<div class="ww-fig">' + figure(d, a) + '</div><div class="ww-fig">' + figure(d, b) + '</div></div>' +
      '<div class="ww-names">' + [a, b].map(f => '<div><h4>' + esc(shortName(f.name)) + '</h4><small>' + esc(recordText(f.record)) + (lbs(f) ? ' · ' + lbs(f) + ' lb' : '') + (f.era === 'peak' && f.lastYear ? ' · r. ' + f.lastYear : '') + '</small></div>').join('') + '</div>' +
      weightHTML(c, a, b) +
      '<ul class="ww-attrs">' + SKILLS.map((x, i) => duel(x[0], a.attrs[i][1], b.attrs[i][1])).join('') + '</ul>' +
      '</div>';
    const lead = bestLead(c), close = c.label === 'Too close to call';
    const verdict = '<div class="ww-verdict"><span class="ww-edge">' + esc(c.label) + '</span><h4>' + (close ? 'Lean: ' : '') + esc(shortName(c.fav.name)) + ' <em>' + METHODS[c.method][0] + '</em></h4>' +
      '<ul class="ww-why">' + reasons(c).map(r => '<li><strong>' + esc(r[0]) + '</strong>' + esc(r[1]) + '</li>').join('') + '</ul>' +
      '</div>' +
      clipHTML(c.fav, c.dog, c.method);
    const dt = c.dog.totals, dm = c.dogMethod, dn = dm === 'ko' ? dt.ko : dm === 'sub' ? dt.sub : Math.max(0, dt.wins - dt.ko - dt.sub);
    const upset = '<div class="ww-upset"><h4>' + (close ? 'The other way it goes: ' : esc(shortName(c.dog.name)) + '’s path: ') + (close ? esc(shortName(c.dog.name)) + ' ' + METHODS[dm][0] : METHODS[dm][2]) + '</h4>' +
      '<p>' + dn + ' of ' + esc(shortName(c.dog.name)) + '’s ' + dt.wins + ' UFC wins are ' + METHODS[dm][1] + '.' + (lead ? ' Leads on ' + esc(lead[0].toLowerCase()) + ', ' + f1(lead[1]) + ' to ' + f1(lead[2]) + '.' : '') + '</p>' +
      clipHTML(c.dog, c.fav, dm) + '</div>';
    return head + '<div class="ww-grid"><div>' + band + '</div><div>' + verdict + upset + '</div></div>';
  }
  function draw(sec, keepFocus) {
    const slot = keepFocus && st.open, pos = slot ? sec.querySelector('[data-ww-q="' + slot + '"]')?.selectionStart : null;
    sec.innerHTML = html();
    if (slot) { const q = sec.querySelector('[data-ww-q="' + slot + '"]'); if (q) { q.value = st.q; q.focus(); if (pos != null) q.setSelectionRange(pos, pos); } }
  }
  function wire(sec) {
    if (sec.dataset.wwWired) return;
    sec.dataset.wwWired = '1';
    sec.addEventListener('focusin', e => { const q = e.target.closest('[data-ww-q]'); if (q && st.open !== q.dataset.wwQ) { st.open = q.dataset.wwQ; st.q = ''; q.select(); } });
    sec.addEventListener('input', e => {
      const q = e.target.closest('[data-ww-q]'); if (!q) return;
      st.open = q.dataset.wwQ; st.q = q.value;
      const old = sec.querySelector('.ww-sugg'), html_ = suggHTML();
      if (old) old.outerHTML = html_ || ''; else if (html_) sec.querySelector('.ww-picks').insertAdjacentHTML('afterend', html_);
    });
    sec.addEventListener('click', e => {
      const m = e.target.closest('[data-ww-mode]');
      if (m) { st.mode = m.dataset.wwMode; draw(sec); sec.querySelector('[data-ww-mode="' + st.mode + '"]')?.focus(); return; }
      const p = e.target.closest('[data-ww-pick]'); if (!p || !st.open) return;
      st[st.open] = p.dataset.wwPick; st.picked = true; st.open = null; st.q = '';
      draw(sec);
    });
    sec.addEventListener('keydown', e => {
      const q = e.target.closest('[data-ww-q]'); if (!q) return;
      if (e.key === 'Escape') { st.open = null; st.q = ''; draw(sec); sec.querySelector('[data-ww-q="' + q.dataset.wwQ + '"]')?.focus(); }
      if (e.key === 'Enter') { e.preventDefault(); const first = sec.querySelector('[data-ww-pick]'); if (first) first.click(); }
    });
    sec.addEventListener('focusout', e => {
      setTimeout(() => {
        if (!st.open || sec.contains(document.activeElement)) return;
        st.open = null; st.q = ''; draw(sec);
      }, 150);
    });
  }
  function mount(scope, ctx) {
    const sec = scope && scope.querySelector('[data-who-wins]');
    if (!sec) return;
    ctx = ctx || {};
    wire(sec);
    if (!st.pool) {
      sec.innerHTML = '<div class="ww-head-row"><h3>Who wins?</h3><span>Any two rated UFC fighters, past or present</span></div><p class="ww-loading">Loading fighters…</p>';
      load(ctx.boardData).then(() => {
        if (st.failed) { sec.innerHTML = '<div class="ww-head-row"><h3>Who wins?</h3></div><p class="ww-loading">The fighter data did not load. Try again later.</p>'; return; }
        if (sec.isConnected) mount(scope, ctx);
      });
      return;
    }
    if (!st.picked && st.division !== (ctx.division || 'all')) { st.division = ctx.division || 'all'; defaults(st.division); }
    if (!st.a || !st.b) defaults('all');
    draw(sec);
  }
  root.BEFNWhoWins = { mount, _model: { asMode, call, methodOf, edgeLabel, stepsBetween, buildPool, search, shortName, clipFor, reasons, lo, inv } };
})(typeof window !== 'undefined' ? window : globalThis);
