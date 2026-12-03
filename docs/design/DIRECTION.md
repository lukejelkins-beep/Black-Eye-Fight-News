# Design direction

Status: approved 2026-11-17, updated 2026-11-22 to the owner's most recent choices (landing page design D, Unbounded headings, light surfaces), and **confirmed by the owner on 2026-11-22**: shown design D and #378's charcoal preview side by side at 390 px, the owner answered "Design D". Where an earlier rule and a newer owner decision disagree, the newer decision wins. Changes to this direction need the owner's agreement and a line in DECISIONS.md.

**Implemented on `main` today:** light profiles, Fights, Fighters and stats pages (cream, white cards, Barlow headings). **Not on `main` yet:** Unbounded, the cream landing page (#382) and the site-wide theme (branch `feat/site-style-20261122`). News is still dark on `main`; the owner has asked for the landing page's colour and font site-wide, so it moves to light with that change.

## The feel
Modern, fast and confident, in the spirit of the official UFC site: big photography, one accent colour, almost no decoration. Page surfaces are light (cream with white cards); the top bar, sport row, posters and photo leads stay dark. The owner does not want a very dark scheme. A reader should find the thing they came for in one tap and understand it in one glance.

## Principles
1. **Photography leads.** Every important card has a clear, well-cropped, consistently framed image. No image is better than a bad one.
2. **One idea per screen section.** No stacked banners, no explanatory paragraphs where a label will do.
3. **Same pattern everywhere.** Every page opens with the same header (title, one context line; dark top bar with a red edge above it). Same card shapes, same spacing, same buttons.
4. **Scan, then dig.** Show result, score, record and status first. Detail sits one tap deeper.
5. **Phone first.** Design the 375 px screen first. Tap targets at least 44 px. No horizontal scroll. Nothing under 12 px.
6. **Reader content only.** Research queues, review priorities, verification notes and audit text are staff tools. They never lead a public page.
7. **Fast.** Images sized to their slot and lazy-loaded. No page loads data it does not show.

## Tokens (current)
- **Blood and steel** (owner, 28 Nov 2026; replaces red/gold/cream): Blood red `#b3001b` (accent, active states; darker `#8f0016`) · Steel `#c5ccd3` (secondary highlight, where gold was) · Cool grey `#eef0f2` (page) · Gunmetal `#14181c` (text, dark bands) · Raised dark `#303437` (pills and chips on dark bands). Flags keep their real colours (Japan's red sun stays `#cf1824`). No warm creams, plums, browns or golds anywhere: neutrals are cool grey (hue 210).
- Headlines and big numbers: **Oswald** 600–700, sentence case (owner, 28 Nov 2026, "Blood and steel"; was Unbounded). Body and UI: **Inter** (was DM Sans). Two families only. **Barlow Condensed** is being phased out of headings: until the site-wide theme ships, existing pages keep it. Russo One is still imported in `index.html` and is probably unused; remove it once confirmed.
- Fighter names are plain text or a plain link: no photo pop-up and no dotted underline (owner, 28 Nov 2026).
- Sport colours: boxing red (the blood red `#b3001b`), MMA amber `#e0a400`, sumo blue `#2a4a8f`.
- Result colours (owner, 29 Nov 2026): win green `#2e7d32` (W chips on light surfaces; `#3cba71` for the winner tick and ring on dark bands), loss is the blood red `#b3001b`, draw and no contest grey `#8a8490`. Used only to mark a result, never as decoration or accent.
- Medal and belt pictures (owner, 30 Nov 2026, Honours board): the one exception to "no golds". The UFC belt picture marks a current UFC champion and gold, silver and bronze medal pictures mark official places 1–3, in the profile's Honours list and Credentials section (`assets/img/honours/`). Two additions (owner, 1 Dec 2026): in the profile's Honours list the same belt picture, without the light sweep, marks a former UFC champion, with one line per division won; and the same belt picture, 19 × 12 px, beside the name of a former UFC champion (an undisputed title, not champion now) on the stats boards, their top-10 cards and the Record book. Never drawn as a colour, a gradient or decoration anywhere else.
- Radius 8–12 px: controls (tabs, chips, buttons, search, selects) 8 px, cards and panels 12 px, never full pills; photos, flags and discs stay round (owner, 1 Dec 2026; `assets/sumo-ui.css` on Sumo, the Fighters hub and site header too). One shadow level. Spacing in multiples of 4.
- Motion (owner, 29 Nov 2026): one page-load reveal only. On each sport's Overview the sections rise 10 px and fade in one after another (320 ms each, 60 ms apart), once per page visit, never replayed by data refreshes, and not at all with reduced motion (`assets/motion-depth.css`, `assets/motion-reveal.js`). One more, approved 30 Nov 2026: a soft light sweep every 3.2 s on a fighter's strongest header honour (the UFC belt for a champion, otherwise an official gold) and on medal places 1–3 in the Credentials section, cut to the picture's outline, off with reduced motion (`assets/fighter-credentials.css`). No other animation without the owner.
- Dark-band depth (owner, 29 Nov 2026): the hero band carries a faint blood-red glow from the lower left and a fine diagonal grain; the top bar the grain only. Light surfaces stay flat.

## Patterns
- **Fighters hub header (owner, 3 Dec 2026):** the dark hub band sits directly under the site header and runs the full screen width with its red edge; under it, one control row: Men / Women and a division menu (no division chips), then on the overview the UFC champions tiles. Definitions live in one closed "How it's calculated" dropdown at the foot, never as grey lines under headings or card titles.
- **Page header:** dark top bar and sport row with a red edge; below it a light page head with the h1 and one grey context line. (Earlier rule: dark band with a 4 px red left edge and uppercase h1; applies until the site-wide theme ships.)
- **Home:** there is no all-sports front page (owner, 2 Dec 2026, retired). Every visit opens a sport's Overview: the reader's last sport, MMA on a first visit. Each Overview carries one "Also soon" line, in the Latest result strip style, naming a major event in another sport within 10 days (`assets/also-soon.js`).
- **Navigation (sport first, owner 23 Nov 2026; no front page, 2 Dec 2026):** the sport is the area you are in. There is no all-sports page: opening the site (no route, `#home`, or the installed app) shows the reader's last sport's Overview (`befn-last-sport-v1`: boxing, MMA or Sumo; MMA on a first visit), decided in `<head>` before anything is drawn, and the address carries `?sport=`. Desktop: the top bar lists the sports (Boxing, MMA, Sumo; red underline, amber for MMA, on the current one) and the logo opens the current sport's Overview; the row below names the area and holds its five sections (Overview, Fights, Fighters, Analysis, Fight Talk). Phone (option B, owner 24 Nov 2026): one slim 52 px top bar holds "BEFN" (opens the current sport's Overview) and the Boxing / MMA / Sumo tabs; there is no menu icon (owner, 1 Dec 2026). It slides away while scrolling down and comes back on any scroll up. The sections stay in the bottom tab bar, under the thumb, with the active tab marked in the sport's colour (red Boxing, amber MMA, blue Sumo). Alerts and Install are buttons in the page footer, where the page offers them. Choosing a sport opens that sport's Overview. Grappling is left out of the navigation until it is ready (owner: a separate project). Sumo uses the same header with five sections (Overview, News, Fights, Fighters, Analysis; no Fight Talk until a source covers sumo), the same on phone and desktop, its pages in a row under the section they belong to. Sumo News (`index.html#news/sumo`) wears the Sumo header: Sumo current, Sumo's five sections and phone tabs with News current (owner, 3 Dec 2026). Every sport's tab bar draws the same icon for the same section (`assets/nav-icons.js`, owner 1 Dec 2026). Sport choices are labelled text, never icon-only.
- **Result / matchup row:** compact. Two names, two small portraits, result or time, one line of context. Target five or more rows per phone screen.
- **Athlete profile:** dark hero band with photo faded into it, name, record and one plain line (stage, age, gym), then an **Honours** list (owner, 30 Nov 2026, option C): the UFC title with the belt picture or the official rank first, then up to three credentials with a medal picture for an official gold, silver or bronze, a steel tick for other verified lines, and reported lines under "Reported, not verified". No status pills on UFC profiles. Then the BEFN score, three large stat numbers, "latest bout" panel, "full history" button.
- **Event card:** poster or key art as the image, headline bout as the title, date and local start time, venue.
- **Stats:** bars and big numbers, not strings of small text.

## We will not
- Add a third typeface beyond Oswald and Inter, image-based headings, chrome or bevel effects, or emoji/icon-only navigation.
- Show placeholder text to readers (for example "Start time TBC · venue date").
- Put internal research on public pages.
- Use an image without a recorded source and rights status (see IMAGE-GUIDE.md).

## Open questions for the owner
- ~~#378 (charcoal and ivory hero, Unbounded) is a draft from another chat; confirm it is not the direction.~~ **Settled 2026-11-22: it is not.** Design D is the direction; #378 stays a preview and ships nothing. Its dark charcoal palette can be revisited as a separate proposal if the owner wants it.
- Whether Unbounded replaces Barlow everywhere or only on the pages the owner names. This file assumes everywhere. The phone masthead is still Barlow Condensed (it sits in the dark top bar, which the site-wide theme does not restyle).

## Where the new look is tried first
Sumo, formerly the preview pilot for this direction, is live on `main` and is built and deployed there like every other sport (the separate preview site is retired, 23 Nov 2026). Patterns proven on Sumo are ported to the other pages one at a time.
