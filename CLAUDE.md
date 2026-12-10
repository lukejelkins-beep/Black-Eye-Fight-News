# Claude instructions for BEFN

- Follow `AGENTS.md` first: it holds the data, certification, budget and release rules. They apply to every tool, not only Codex.
- Read `docs/ROADMAP.md` for what is waiting, agreed or open, and update it in the same PR when an item ships, is agreed or is dropped.
- Before visual or front-end work read `docs/design/README.md` and the files it lists.
- Nothing is merged to `main` until the owner says "Merge N". One standing exception (owner, 10 Dec 2026): Muse's Instagram CSV refreshes (`data/instagram/instagram-embeds.csv` only) reach `main` automatically through `.github/workflows/instagram-csv-refresh.yml`; code changes around it still need "Merge N". Sumo is built and deployed through `main` like every other sport: there is no separate Sumo preview branch or site. Open a PR, say how it was verified and what was not, then wait.
- Check visual changes in a real browser at 390 px and 1280 px, not only with tests.
- Record decisions in `docs/design/DECISIONS.md`.

## Front-end look

Left alone, Claude drifts toward a generic template look. On BEFN the current direction in `docs/design/DIRECTION.md` decides the design, not taste or variety. It changes (the palette and fonts last changed on 28 Nov 2026), so read its Tokens section each time rather than relying on memory or older pages.

- Take colours, fonts, radius and spacing only from the DIRECTION.md tokens, through the CSS variables. Never hard-code a new value, and never copy colours from an older page that predates the current palette.
- Avoid the generic AI look DIRECTION.md does not allow: fonts outside its two families, purple or blue-violet gradients, glassmorphism, glows, emoji or icon-only navigation, and warm tones it has ruled out.
- Commit to the hierarchy: one light page surface and dark bands, with the single accent colour used sharply for active states. Use big jumps in size and weight for headlines and stats, not small steps.
- Depth comes from photography and the dark bands, not decoration. A subtle gradient or texture inside a dark band is fine; keep light page surfaces flat.
- Do not invent a new look for a new page. Reuse the DIRECTION.md patterns (page header, result row, athlete profile, event card) before designing anything new.
- Motion: the only approved animation is the overview page-load reveal described in DIRECTION.md. Reuse it rather than adding new effects; any other animation needs the owner's approval first, and every animation respects `prefers-reduced-motion`.
