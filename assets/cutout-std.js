/* Standard cut-outs (owner decision 7, 1 Dec 2026: "photo-led look everywhere").
 * Every fighter cut-out is one crop, one head size and one soft chest fade, made ahead of time by
 * scripts/standardise-cutouts.py into assets/img/cutouts-std/<set>/<slug>.webp (400x500) and <slug>-sm.webp (192x240).
 * Shown at three sizes only: small 96x120, medium 192x240, large 224x280 CSS px. No circle, frame, mirroring or fading
 * of a loser. A fighter without a standard cut-out leaves the space empty (never initials or a placeholder).
 *
 * BEFNCutoutStd.load()                      -> Promise; resolves when data/cutout-standard-index.json is in (or missing)
 * BEFNCutoutStd.ready()                     -> true once loaded
 * BEFNCutoutStd.has(set, slug)              -> set: 'ufc' | 'boxing' | 'mma' | 'champion'
 * BEFNCutoutStd.url(set, slug, size)        -> file URL or '' (size 's' reads the 192x240 file)
 * BEFNCutoutStd.setOf(tag)                  -> the set a register was tagged with ('boxing'); an old folder name (boxing-cutouts)
 *                                              still maps to its set, but the old folders are pipeline sources, never published
 * BEFNCutoutStd.img(set, slug, size, alt)   -> '<img class="befn-std befn-std-<size>" ...>' or ''
 * BEFNCutoutStd.slot(set, slug, size, alt)  -> the image inside a fixed-size empty-able box (the box stays when there is none)
 */
(function (root) {
  'use strict';
  const SETS = ['ufc', 'boxing', 'mma', 'champion'];
  const SIZES = { s: [96, 120], m: [192, 240], l: [224, 280] };
  let index = null, pending = null, dir = 'assets/img/cutouts-std/';
  const held = {}, alias = {};
  const SLUG = /^[a-z0-9][a-z0-9-]*$/;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function take(d) {
    index = d && d.version === 1 ? d : {};
    if (typeof index.dir === 'string' && /^assets\/img\/[a-z0-9-]+\/$/.test(index.dir)) dir = index.dir;
    for (const k of SETS) held[k] = new Set(Array.isArray(index[k]) ? index[k] : []);
    // Same fighter under two spellings (owner, 3 Dec 2026): a profile slug that maps to a held cut-out uses it.
    for (const k of SETS) {
      const m = index.aliases && index.aliases[k];
      alias[k] = new Map(Object.entries(m && typeof m === 'object' ? m : {}).filter(([a, t]) => SLUG.test(a) && held[k].has(t)));
    }
    return index;
  }
  function load() {
    if (index) return Promise.resolve(index);
    if (!pending) {
      pending = (typeof fetch === 'function' ? fetch('data/cutout-standard-index.json') : Promise.reject(new Error('no fetch')))
        .then(r => (r.ok ? r.json() : null)).then(take).catch(() => take(null));
    }
    return pending;
  }
  const real = (set, slug) => (!held[set] || !SLUG.test(String(slug || '')) ? '' : held[set].has(slug) ? slug : (alias[set] && alias[set].get(slug)) || '');
  const has = (set, slug) => !!real(set, slug);
  const url = (set, slug, size) => { const r = real(set, slug); return r ? dir + set + '/' + r + (size === 's' ? '-sm' : '') + '.webp' : ''; };
  const setOf = d => (SETS.includes(d) ? d : /boxing-cutouts/.test(String(d || '')) ? 'boxing' : /mma-cutouts/.test(String(d || '')) ? 'mma' : /ufc-champions/.test(String(d || '')) ? 'champion' : 'ufc');
  function img(set, slug, size, alt, extra) {
    const u = url(set, slug, size), wh = SIZES[size] || SIZES.s;
    if (!u) return '';
    return '<img class="befn-std befn-std-' + (SIZES[size] ? size : 's') + (extra ? ' ' + esc(extra) : '') + '" src="' + esc(u) + '" alt="' + esc(alt || '') +
      '" width="' + wh[0] + '" height="' + wh[1] + '" loading="lazy" decoding="async" onerror="this.remove()">';
  }
  function slot(set, slug, size, alt, extra) {
    return '<span class="befn-std-slot befn-std-slot-' + (SIZES[size] ? size : 's') + (extra ? ' ' + esc(extra) : '') + '" data-portrait-ignore>' + img(set, slug, size, alt) + '</span>';
  }
  /* Pages that merge the cut-out registers (BEFNLanding.mergeCutouts: {slug: {ok, dir}}) narrow the map to the fighters
     with a standard cut-out, each entry pointing at its standard folder, so dir + slug + '.webp' is the 400x500 file and
     a fighter without one is simply absent: {slug: {ok: true, dir: 'assets/img/cutouts-std/<set>/', set}}. */
  function remap(merged) {
    const out = {};
    for (const k of Object.keys(merged || {})) {
      const v = merged[k];
      if (!v || v.ok !== true) continue;
      const set = setOf(v.dir);
      if (has(set, k)) out[k] = { ok: true, dir: dir + set + '/', set };
    }
    /* A current champion with no head-and-shoulders cut-out keeps their standard belt portrait (owner, 1 Dec 2026: a
       champion is never shown blank), as first(['ufc', 'champion']) does: Volkanovski on the Overview's results. */
    for (const k of held.champion || []) if (!out[k]) out[k] = { ok: true, dir: dir + 'champion/', set: 'champion' };
    return out;
  }
  /* The standard file for a fighter in any of the given sets, in order: '' when none holds one. A UFC fighter reads
     ['ufc', 'champion']: a current champion with no head-and-shoulders cut-out has their standard belt portrait
     (owner, 1 Dec 2026: a current champion is never shown blank). */
  function first(sets, slug, size) { for (const s of sets) { const u = url(s, slug, size); if (u) return u; } return ''; }
  /* The fighter's slug as the pages write it (accents folded, l and o for the Polish and Nordic letters). */
  const slugOf = n => String(n || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[łŁ]/g, 'l').replace(/[øØ]/g, 'o').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const api = { load, ready: () => !!index, has, url, setOf, img, slot, remap, first, slugOf, SIZES, _take: take };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BEFNCutoutStd = api;
})(typeof window !== 'undefined' ? window : globalThis);
