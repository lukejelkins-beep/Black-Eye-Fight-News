/* Approved by the owner 29 Nov 2026 (DIRECTION.md, Motion): runs the overview reveal in assets/motion-depth.css once
 * per page visit. The overview is re-rendered by live data refreshes, so the reveal is keyed to
 * the route and is not replayed when the same page redraws. No effect with reduced motion. */
(function () {
  if (!window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var seen = {};
  function routeKey() { return location.pathname + location.search + location.hash; }
  function check() {
    var sov = document.querySelector('#main .sov');
    if (!sov || sov.dataset.revealed) return;
    sov.dataset.revealed = '1';
    var key = routeKey();
    if (seen[key]) return;
    seen[key] = true;
    sov.classList.add('is-revealing');
    setTimeout(function () { sov.classList.remove('is-revealing'); }, 900);
  }
  function start() {
    var main = document.getElementById('main');
    if (!main) return;
    new MutationObserver(check).observe(main, { childList: true, subtree: true });
    check();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
