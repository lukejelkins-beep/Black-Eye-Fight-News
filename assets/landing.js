/* Cut-out registers for the Boxing and MMA Overviews. This file held the old landing page (design D); the
 * all-sports front page was retired on 2 Dec 2026 (owner), and only this shared helper is left.
 * Pure so tests run in Node. */
(function (root) {
  'use strict';

  /* Cut-outs come from one register per sport. Each entry is tagged with its sport's set
     ('ufc', 'boxing', 'mma'), which BEFNCutoutStd.remap turns into the standard folder. A slug
     held in both sports is dropped, the same rule the local image map uses: a name alone
     cannot pick the right face. */
  function mergeCutouts(registers) {
    const out = {}, from = {};
    for (const pair of (Array.isArray(registers) ? registers : [])) {
      const dir = pair && pair[0], rows = pair && pair[1] && pair[1].cutouts;
      if (!dir || !rows) continue;
      for (const key of Object.keys(rows)) {
        if (!rows[key]) continue;
        if (from[key] && from[key] !== dir) { out[key] = { ok: false, reason: 'name held in two sports' }; continue; }
        from[key] = dir;
        out[key] = Object.assign({}, rows[key], { dir: dir });
      }
    }
    return Object.keys(out).length ? out : null;
  }

  const api = { mergeCutouts };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BEFNLanding = api;
})(typeof window !== 'undefined' ? window : globalThis);
