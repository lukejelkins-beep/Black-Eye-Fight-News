/* Photos for Sumo news (owner, 3 Dec 2026: "more visual with photos, similar to the other areas").
 * The translated headlines from Japan carry no publisher photo, so a story that names a current rikishi shows
 * BEFN's own approved JSA picture of him, the Sumo version of the 1 Dec rule for Boxing and MMA ("a held photo
 * of the first fighter named in its headline").
 *
 * Who is named is read from the ORIGINAL Japanese headline, by the ring name in kanji from
 * data/sumo/rikishi-index.json: DeepL romanises names inconsistently ("Yonofuji", "Toyoshoryu"), the kanji do not.
 *  - Longest names first, and a name inside a longer one already found does not count again.
 *  - A name straight after 元 ("former", optionally with a rank: 元大関) is a retired man, not a current rikishi.
 *  - A ring name of two kanji can be an ordinary word or a person's name (白熊 "polar bear", 三田, 明生), so it
 *    counts only after a rank word (横綱, 大関 …) or when its English ring name is also in the translated headline.
 *  - A single kanji (輝) never counts.
 * Pictures: only approved photographs whose cut-out or head crop was made from that exact file (same SHA-256),
 * the check sumo.js uses (cutoutFor, headFor, verifiedDerivative). Pure functions, so tests run them in Node. */
(function (root) {
  'use strict';

  const RANKS = ['横綱', '大関', '関脇', '小結', '前頭', '十両', '幕下', '三役'];
  const CUTOUT = /^assets\/sumo-photos\/cutout\/[a-zA-Z0-9_-]+\.webp$/;
  const ARENA = /^assets\/sumo-photos\/arena-cutout\/[a-z0-9-]+\.webp$/;
  const HEAD = /^assets\/sumo-photos\/head\/[a-zA-Z0-9_-]+\.webp$/;
  const flat = s => String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

  /* "大の里　泰輝" → "大の里"; "伊波(いなみ)" → "伊波". */
  function ringKanji(jp) {
    return String(jp || '').split(/[　 (（]/)[0].trim();
  }

  function verified(map, photos, id, re) {
    const d = map && map[id], p = photos && photos[id];
    return d && p && p.approved === true && d.sourceSha256 === p.sha256 && re.test(String(d.path || '')) ? d.path : '';
  }

  /* A cleared full-body cut-out from a Commons arena photograph (data/sumo/arena-cutouts.json, owner 9 Dec 2026),
     the same checks as arenaCutout in sumo.js. It is preferred to the JSA studio cut-out. */
  function arena(map, id) {
    const a = map && map[id];
    return a && a.approved === true && ARENA.test(String(a.path || '')) && a.credit && a.license &&
      /^https:\/\/commons\.wikimedia\.org\//.test(String(a.sourceUrl || '')) && /^[0-9a-f]{64}$/.test(String(a.originalSha256 || '')) ? a.path : '';
  }

  /* registers: {roster (rikishi-index.json), photos, cutouts, heads (each file's bySourceId), arena (optional)}. */
  function buildIndex(reg) {
    const r = reg || {};
    const list = r.roster && Array.isArray(r.roster.rikishi) ? r.roster.rikishi : [];
    const out = [];
    list.forEach(w => {
      const kanji = ringKanji(w && w.shikonaJp), id = String(w && w.sourceId);
      if (!w || !w.shikonaEn || kanji.length < 2) return;
      const cutout = arena(r.arena, id) || verified(r.cutouts, r.photos, id, CUTOUT), head = verified(r.heads, r.photos, id, HEAD);
      if (!cutout && !head) return;
      out.push({ kanji, name: w.shikonaEn, id: Number(w.sourceId), cutout, head });
    });
    return out.sort((a, b) => b.kanji.length - a.kanji.length);
  }

  /* The rikishi a story names, in headline order, each once. */
  function named(story, index) {
    const jp = String(story && story.originalTitle || ''), en = flat(story && story.title);
    if (!jp || !Array.isArray(index) || !index.length) return [];
    const taken = [], found = [];
    index.forEach(w => {
      let at = jp.indexOf(w.kanji);
      while (at >= 0) {
        const end = at + w.kanji.length;
        const inside = taken.some(([s, e]) => at < e && end > s);
        const before = jp.slice(Math.max(0, at - 4), at).replace(/[・･\s]/g, '');
        const former = /元(?:横綱|大関|関脇|小結|前頭|十両)?$/.test(before);
        const ranked = RANKS.some(k => before.endsWith(k));
        const short = w.kanji.length === 2 && !ranked && !new RegExp('\\b' + flat(w.name) + '\\b').test(en);
        if (!inside && !former && !short) { taken.push([at, end]); found.push({ at, w }); break; }
        at = jp.indexOf(w.kanji, at + 1);
      }
    });
    return found.sort((a, b) => a.at - b.at).map(x => x.w);
  }

  /* Adds `sumoPhoto` to each story that names a rikishi with a picture: the first one's head crop for cards and
     rows, and the cut-outs of up to the first two named for the lead. Returns new objects; the feed is unchanged. */
  function decorate(stories, index) {
    return (stories || []).map(s => {
      const who = named(s, index);
      if (!who.length) return s;
      const head = (who.find(w => w.head) || {}).head || '';
      const cutouts = who.filter(w => w.cutout).slice(0, 2).map(w => ({ url: w.cutout, name: w.name }));
      return Object.assign({}, s, { sumoPhoto: { head, cutouts, names: who.map(w => w.name) } });
    });
  }

  const api = { ringKanji, buildIndex, named, decorate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BEFNSumoNewsPhotos = api;
})(typeof window !== 'undefined' ? window : globalThis);
