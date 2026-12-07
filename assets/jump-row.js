/* Pinned jump rows and folded lists for long pages (owner, 7 Dec 2026: mixed layout A + C, after the Fighters hub pilot #798).
 * Markup only, no state:
 *  - <nav class="befn-jump"><div class="befn-jumprow"><button data-jump-to="CSS selector">Label</button>…</div></nav>
 *    A tap scrolls to the first match inside #main; the button of the section in view is marked (aria-current).
 *  - <div class="befn-fold-more" hidden data-fold="KEY">…</div><button class="befn-foldbtn" data-fold-btn="KEY"
 *    data-fold-label="Show all 6">Show all 6</button> opens and closes the extra items.
 * Used by the MMA Overview (assets/sport-overview.js) and MMA Analysis (assets/fight-analysis.js, app-inline-2.js). */
(function () {
  'use strict';
  if (typeof document === 'undefined') return;
  const reduce = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const find = sel => { try { return document.querySelector('#main ' + sel) || document.querySelector(sel); } catch (_) { return null; } };
  document.addEventListener('click', e => {
    const j = e.target.closest && e.target.closest('[data-jump-to]');
    if (j) { const t = find(j.dataset.jumpTo); if (t) t.scrollIntoView({ block: 'start', behavior: reduce() ? 'auto' : 'smooth' }); return; }
    const f = e.target.closest && e.target.closest('[data-fold-btn]');
    if (f) {
      const scope = f.parentNode, box = scope && scope.querySelector('[data-fold="' + f.dataset.foldBtn + '"]');
      if (!box) return;
      box.hidden = !box.hidden;
      f.setAttribute('aria-expanded', String(!box.hidden));
      f.textContent = box.hidden ? f.dataset.foldLabel : 'Show fewer';
    }
  });
  let raf = 0;
  function spy() {
    raf = 0;
    document.querySelectorAll('.befn-jump').forEach(nav => {
      const btns = [...nav.querySelectorAll('[data-jump-to]')];
      if (!btns.length) return;
      const line = nav.getBoundingClientRect().bottom + 80;
      let cur = null, top = -Infinity;
      for (const b of btns) {
        const t = find(b.dataset.jumpTo);
        if (!t) continue;
        const y = t.getBoundingClientRect().top;
        if (y <= line && y > top) { top = y; cur = b; }
      }
      cur = cur || btns[0];
      btns.forEach(b => { if (b === cur) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      const row = nav.querySelector('.befn-jumprow');
      if (row && cur && (cur.offsetLeft < row.scrollLeft || cur.offsetLeft + cur.offsetWidth > row.scrollLeft + row.clientWidth)) row.scrollLeft = cur.offsetLeft - 16;
    });
  }
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(spy); }, { passive: true });
  if (typeof MutationObserver !== 'undefined') new MutationObserver(() => { if (!raf && document.querySelector('.befn-jump')) raf = requestAnimationFrame(spy); })
    .observe(document.documentElement, { subtree: true, childList: true });
  /* Folds a list of HTML strings: the first n, the rest behind one button. Exported for the page builders. */
  function fold(key, items, n, word) {
    if (items.length <= n) return items.join('');
    const label = 'Show all ' + items.length + (word ? ' ' + word : '');
    return items.slice(0, n).join('') + '<div class="befn-fold-more" hidden data-fold="' + key + '">' + items.slice(n).join('') + '</div>' +
      '<button type="button" class="befn-foldbtn" data-fold-btn="' + key + '" data-fold-label="' + label + '" aria-expanded="false">' + label + '</button>';
  }
  window.BEFNJumpRow = { fold };
})();
