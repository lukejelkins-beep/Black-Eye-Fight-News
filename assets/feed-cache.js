/* One download per live feed per page (speed, 28 Nov 2026).
 *
 * The live feeds (news, results, upcoming cards, grappling) are read from two places, the repository's raw copy on
 * GitHub (updated the moment a data bot pushes) and the site's own copy (updated when Render redeploys), and the
 * newer one wins. Several scripts did this on their own, so the front page downloaded results.json, news-live.json
 * and upcoming-cards.json up to four times each. Now the first script to ask starts the two downloads and every
 * other script in the same minute shares them. Each caller still applies its own check and picks the newest copy,
 * exactly as before.
 *
 * BEFNFeed.both(path, {bucketMs, timeoutMs, fresh}) -> Promise<[githubCopy|null, siteCopy|null]>
 * BEFNFeed.newest(path, validate, opts)       -> Promise<the newest copy that passes validate, or null>; opts.stamp(d)
 *                                                 sets the caller's own "newest" rule
 * BEFNFeed.local(path, {bucketMs})            -> Promise<the site's copy or null> (files with no GitHub copy)
 */
(function (root) {
  'use strict';
  const RAW = 'https://raw.githubusercontent.com/lukejelkins-beep/Black-Eye-Fight-News/main/';
  const cache = new Map();
  // Default "newest" rule, the news desk's: lastSuccessfulAt, else reviewedAt. A caller with its own rule passes o.stamp.
  const stamp = d => Date.parse(d && (d.lastSuccessfulAt || d.reviewedAt)) || 0;

  // Speed (owner, 20 Dec 2026: "Yes, re-opens first"). Each copy used to be fetched as <path>?t=<minute> with no-store,
  // so every open of the app downloaded the whole feed again from both places (about 450 KB) even when nothing had
  // changed. A feed is now fetched at its plain address with cache 'no-cache': the browser asks the server every time,
  // and the server answers "not modified" (a few hundred bytes) when the copy on the phone is current. Both servers
  // keep a copy for up to 5 minutes (GitHub max-age=300, Render s-maxage=300), so a new copy can reach readers up to
  // 5 minutes later than before. A caller that needs every minute (live results) passes { fresh: true } for the old way.
  function get(url, timeoutMs, fresh) {
    const opts = { cache: fresh ? 'no-store' : 'no-cache' };
    if (typeof AbortSignal !== 'undefined' && AbortSignal.timeout) opts.signal = AbortSignal.timeout(timeoutMs || 15000);
    return fetch(url, opts).then(r => (r.ok ? r.json() : null)).catch(() => null);
  }
  function remember(key, bucketMs, make) {
    const now = Date.now(), hit = cache.get(key);
    if (hit && now - hit.at < bucketMs) return hit.promise;
    const promise = make(Math.floor(now / bucketMs));
    cache.set(key, { at: now, promise });
    return promise;
  }
  function both(path, o) {
    const bucketMs = (o && o.bucketMs) || 60000, t = o && o.timeoutMs, fresh = !!(o && o.fresh);
    const q = b => (fresh ? '?t=' + b : '');
    return remember('both:' + path, bucketMs, b => Promise.all([get(RAW + path + q(b), t, fresh), get(path + q(b), t, fresh)]));
  }
  function newest(path, validate, o) {
    const by = (o && o.stamp) || stamp;   // ties keep the GitHub copy first, as before
    return both(path, o).then(list => list.filter(d => d && (!validate || validate(d)))
      .sort((a, b) => by(b) - by(a))[0] || null);
  }
  function local(path, o) {
    const bucketMs = (o && o.bucketMs) || 3600000;
    const fresh = !!(o && o.fresh);
    return remember('local:' + path, bucketMs, b => get(path + (fresh ? '?t=' + b : ''), o && o.timeoutMs, fresh));
  }
  const api = { both, newest, local, _stamp: stamp, _cache: cache };
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BEFNFeed = api;
})(typeof window !== 'undefined' ? window : globalThis);
