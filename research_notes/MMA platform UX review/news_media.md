# MMA news and editorial sites: UX and content teardown (observed 30 Nov 2026)

**Method and how much to trust it.** On 30 Nov 2026 Playwright/Chromium loaded each homepage at 390x844 (iPhone user agent, isMobile) and 1280x900 (desktop Chrome user agent), with an 8 s settle. The script recorded request and host counts, heading and link lists, fonts, iframe counts and ad-slot selectors. It then loaded one event, live or results page per site where one was reachable. Screenshots are in `research_notes/MMA platform UX review/screenshots/` (`news-<site>-*.png`), and I viewed them myself. Raw link dumps are in my scratchpad (not kept).

What could not be reached:
- **Bloody Elbow** returned HTTP 403 to Playwright and 402 to WebFetch.
- **news.com.au /sport/ufc** returned 403 to Playwright, and WebFetch refused it.
- **MMA Junkie** loaded on the first pass (screenshots and request counts exist). Every later request returned HTTP 402, so its headline list and its schedule and results pages could not be captured.
- **Main Event** (mainevent.com.au) gave no usable page.
- **Fox Sports AU**: the UFC 334 wrap article URL I followed returned 404, possibly because I truncated the URL.

There was no live event during the session (a Saturday US card had just passed), so live blogs were reviewed after the fact.

Labels used below: "Observed" means seen in this session. "Second-hand" means a web source. Page-speed numbers come from one run each on a datacentre connection with no ad blocker, so read them as indicative only.

## Key question 1: Which patterns are best-in-class (event hubs, live blogs, results tables, "what's next" modules, schedules, rankings, filters)?

### Takeaway
No single outlet does everything well. The best ideas worth adopting are:
- ESPN's **Fightcenter**: a structured fight card with an event switcher, per-bout weight class, records, nationality, broadcaster, expandable tale of the tape, and start times converted to the viewer's time zone.
- Sherdog's **round-by-round play-by-play with three named staff scorecards**, its **promotion tabs (All / UFC / PFL)** on the news river, and its **mixed-promotion upcoming-events rail**.
- MMA Fighting's **single schedule page**: every upcoming card as plain text, with broadcaster and card split.

All of the US outlets make readers convert ET into their own time zone themselves. No outlet put one canonical results table in front of the news.

### Cited findings (observed unless marked)

**ESPN Fightcenter** (`espn.com/mma/fightcenter`; screenshots `news-espn-fightcenter-1280-full.png` and `-390.png`):
- A UFC/PFL tab switch and year and event dropdowns sit above the event header (name, date, arena), with per-segment broadcaster and time ("Main Card Paramount+ • 6:00 PM, Prelims 3:00 PM"). The session ran in UTC and ESPN showed UTC, so the times are converted to the browser's time zone.
- Each bout is a row: weight class label, two fighters with headshots and records (e.g. "Israel Adesanya 24-6-0 vs Shara Magomedov 17-1-0"), flag and country, betting line (-166 / +140), and a chevron that opens a "Tale of the Tape / Fight Odds" panel. The panel shows height, weight, age, reach, stance and strike/takedown averages, with "Full Profile" links.
- A horizontal scoreboard strip at the top lists every bout of the next card.
- A "Latest Videos" rail and an "MMA News" rail sit on the right.
- [ESPN Fightcenter](https://www.espn.com/mma/fightcenter)

**ESPN Schedule/Results** (`espn.com/mma/schedule`):
- A UFC/PFL tab table of date, time and event. Only three rows were upcoming (UFC Fight Night 5 Dec, PFL MENA 12 on 11 Dec, PFL Africa 12 Dec).
- It is clean, but covers only two promotions.
- [ESPN schedule](https://www.espn.com/mma/schedule)

**MMA Fighting Fight Schedule** (`mmafighting.com/schedule`, `news-mmafighting-schedule-*.png`):
- One long page grouped by date. Each event lists venue and "Main Card (Paramount+, 1 p.m. ET), Preliminary Card (Paramount+, 10 a.m. ET)", then MAIN CARD and PRELIMINARY CARD bout lists, with a "TITLE FIGHT" tag on title bouts.
- It runs into January 2027 (UFC 335, UFC Dallas and others).
- Times are ET only and the bout lists have no links.
- [MMA Fighting schedule](https://www.mmafighting.com/schedule)

**Sherdog event page** (`sherdog.com/events/UFC-335-...`, `news-sherdog-event-ufc335-*.png`):
- A dark hero carrying event name, promotion, date and flag-plus-venue, then a side-by-side photo face-off of the headliners with records ("37-11-0 (WIN-LOSS-DRAW)").
- Below that is a fight-card list that links into the Fight Finder database of fighter records.
- On mobile, the cookie banner and an anchored SoFi ad covered about a quarter of the 844 px viewport.
- [Sherdog UFC 335](https://www.sherdog.com/events/UFC-335-Oliveira-vs-Lopes-114294)

**Sherdog play-by-play** (PFL Dubai, Nov 14):
- The page opens with the whole card as a list that includes weigh-in weights ("VADIM NEMKOV (244.6) VS. SERGEY BILOSTENNIY (262)"), plus start time and where to watch.
- Each bout then gets per-round prose and a "Sherdog Scores" block in which three named staff each score the round ("Tyler Treese scores the round: 10-9 Savicheva").
- This was the most rigorous live-results format seen.
- [Sherdog PFL Dubai PBP](https://www.sherdog.com/news/news/PFL-Dubai-Nemkov-vs-Bilostenniy-playbyplay-results-round-scoring-203621)

**MMA Fighting live blog** (RAF 15, `news-mmafighting-liveblog-raf15-1280-full.png`):
- One article per headline bout. It starts with context paragraphs, then "Round 1", "Round 2", "Official Decision" ("Henry Cejudo def. Song Yadong via tech fall, 11-0") and "Post Match" subheads.
- There are no timestamps per entry and no auto-update marker.
- A separate "RAF 15 Results" article exists for each bout, so one event produced at least four URLs on the homepage (two live blogs and two results stories).
- [MMA Fighting RAF 15 live blog](https://www.mmafighting.com/raf-wrestling/523684/raf-15-live-blog-henry-cejudo-vs-song-yadong)

**MMA Mania live page** ("LIVE! RAF 15: 'Cejudo vs. Song' Streaming Results, Highlights"):
- One combined results, discussion and highlights post per event, sitting in a URL section literally named `raf-wrestling-schedule-cards-live-results`.
- [MMA Mania RAF 15](https://www.mmamania.com/raf-wrestling-schedule-cards-live-results/489009/raf-15-live-stream-results-discussion-and-video-highlight)

**"What's next" modules:**
- ESPN publishes "what's next" pieces as articles, not modules ("Kayla Harrison could take on a familiar foe in next fight", "Alexander Volkanovski could face a new challenge after UFC 333").
- Neither ESPN nor any other site showed a structured "next fight" module on the homepage.
- [ESPN MMA](https://www.espn.com/mma/)

**Rankings:**
- ESPN keeps pound-for-pound, divisional and "Champions" as permanent sub-nav items. Its divisional rankings were the lead story ("Navajo Stirling punching his way toward top… UFC, PFL and beyond").
- Sherdog promotes its own cross-promotion rankings as a hero tile ("Rankings update") and a river story ("So Yul Kim cracks Sherdog top 10").
- [ESPN MMA](https://www.espn.com/mma/); [Sherdog](https://www.sherdog.com/)

**Promotion filters:**
- Sherdog's "LATEST NEWS" block has tabs: ALL NEWS / UFC / PFL.
- Its sidebar lists upcoming events by promotion: 5 UFC (to UFC 336 on 30 Jan 2027) and 3 PFL (MENA 12, Africa 4, Lyon).
- [Sherdog](https://www.sherdog.com/)

**Navigation:**
- MMA Junkie's nav: Videos, Blue Corner, Schedule, Results, Rankings, Fighters, Newsletter.
- MMA Fighting's nav: Get the App, The Feed, UFC, MMA News, Betting, Podcasts, Schedule, Rankings, Sections, Newsletters.
- Sources: Playwright nav extraction; [MMA Junkie](https://mmajunkie.usatoday.com/); [MMA Fighting](https://www.mmafighting.com/)

**Fox Sports AU /ufc** (`news-foxsportsau-home-*.png`):
- Promotion chip ("✕ UFC") and tabs for Latest / Live Stream / Video.
- "Top Stories", then a dense row of short video clips ("Whittaker & Salkilld speak ahead of UFC Sydney Fight Night", "EVERY finish from UFC 334") and long-form "Ultimate Guide" previews and "UFC 334 wrap" pieces.
- Times are local AU dates ("26, Nov").
- [Fox Sports AU UFC](https://www.foxsports.com.au/ufc)

**Data quality (inference from observation): cards disagree between outlets for the same event.**
- For UFC Saudi Arabia / UFC Fight Night (5 Dec), ESPN Fightcenter shows a six-bout main card that includes Luke Riley vs Gabriel Santos and Levan Chokheli vs Islam Dulatov, and does not list Serghei Spivac vs Mario Pinto.
- MMA Fighting's schedule puts Spivac vs Pinto on the main card and Riley vs Santos on the prelims.
- Sources: [ESPN Fightcenter](https://www.espn.com/mma/fightcenter); [MMA Fighting schedule](https://www.mmafighting.com/schedule)

### Inferences
- For BEFN, the pattern to adopt is a structured event-hub page in the Fightcenter style: one row per bout with weight class, records and an expandable detail panel, with times converted to AEST/AEDT (or the viewer's time zone). Hang the source-linked news for that event underneath it.
- No outlet presents a canonical results table on a stable URL. Results are scattered across per-bout articles.
- Sherdog's three-judge "media scores" block and weigh-in weights inline are cheap, high-trust additions to a results row.
- Promotion tabs on the news river (Sherdog) answer the "too much UFC" problem without hiding UFC.
- Cards disagree across outlets, so every card BEFN shows should carry its source and a "last checked" time.
- There is a gap in the market for AU-time schedules. Every US site states ET, and Fox Sports AU covers only UFC.

### Gaps
- No live event was running, so live auto-refresh behaviour, push alerts and in-progress results states were not observed.
- MMA Junkie's schedule, results and event pages and Bloody Elbow's pages were blocked (402/403).
- Main Event and Kayo pages were not captured.
- Fighter profile pages were not loaded for any site (ESPN "Full Profile" and Sherdog Fight Finder links were seen but not opened).

## Key question 2: What are the common weaknesses and reader complaints (ad clutter, autoplay video, clickbait, paywalls)?

### Takeaway
I observed heavy ad and tracker load on MMA Junkie, Sherdog and the SB Nation sites (MMA Fighting and MMA Mania): roughly 350 to 1,600 requests across 85 to 330 hosts per homepage. Cookie or terms overlays covered 20 to 30% of the mobile first screen. Large empty ad slots pushed content down. Headlines run from clickbait to vague. Reader-complaint evidence specific to MMA sites was **not found** in search; only generic autoplay and ad complaints turned up.

### Cited findings

**Request load per homepage** (observed, one run, desktop / mobile):

| Site | Requests (1280 / 390) | Third-party hosts | Notes |
|---|---|---|---|
| Sherdog | 1,513–1,596 / 469 | 316–326 / 188 | 66 iframes on desktop |
| MMA Fighting | 1,068–1,308 / 910–934 | 237–272 / 216 | about 4.7–5.4 s to DOMContentLoaded |
| MMA Junkie | 995–1,187 / 715–919 | 237–255 / 190–213 | 25 iframes |
| MMA Mania | 357–363 / 351 | 86 / 84 | about 4.2–4.5 s to DOMContentLoaded |
| Fox Sports AU /ufc | 199 / 190 | 35 / 33 | |
| ESPN MMA | 158–171 / 150–154 | 59–61 / 57–60 | about 0.6–1.0 s to DOMContentLoaded |

Sources: Playwright run; [Sherdog](https://www.sherdog.com/), [MMA Fighting](https://www.mmafighting.com/), [MMA Junkie](https://mmajunkie.usatoday.com/), [MMA Mania](https://www.mmamania.com/), [Fox Sports AU](https://www.foxsports.com.au/ufc), [ESPN](https://www.espn.com/mma/)

**MMA Junkie at 390 px** (`news-mmajunkie-home-390.png`):
- A banner ad sits above the masthead.
- Below it is one story ("Sonnen disagrees with Pereira vs. Pavlovich odds"), then a blank "Advertisement" slot about 230 px tall, then an anchored ad at the bottom.
- Only one headline is visible in the first screen.
- The page is about 15,900 px long at 390 px.
- Six muted `<video>` elements were in the DOM, all paused at capture, so autoplay was not confirmed.
- [MMA Junkie](https://mmajunkie.usatoday.com/)

**Sherdog at 1280 px** (`news-sherdog-home-1280.png`):
- A grey ad slot about 300 px tall occupies the top of the page under the nav.
- A cookie bar covers the bottom.
- At 390 px, a cookie modal plus an anchored Nordstrom ad leave about 60% of the screen for content.
- [Sherdog](https://www.sherdog.com/)

**MMA Fighting and MMA Mania at 390 px:**
- A "Terms of Use/Your Privacy Rights" sheet covers the bottom ~30% of the screen. It reads "This website is now part of PMX Global, LLC, a subsidiary of Penske Media Corporation".
- An "in-5 Trivia" game promo sits above the lead story.
- The live blog had about 250 px of empty ad space between the intro and the body text, and an autoplaying video player in the right rail.
- [MMA Fighting](https://www.mmafighting.com/); [MMA Mania](https://www.mmamania.com/)

**Ownership change (second-hand):**
- Penske Media agreed to buy Vox Media's remaining brands, including SB Nation, and put them in a new subsidiary called PMX (announced 18 Jun 2026).
- This matches the PMX notice now shown on MMA Fighting and MMA Mania.
- [Adweek](https://www.adweek.com/dealroom/penske-media-vox-media-brands-pmx/); [The Desk](https://thedesk.net/2026/06/penske-media-acquires-remaining-vox-media-brands/)

**Betting content (observed):**
- ESPN Fightcenter shows betting odds on every bout, plus a US gambling-help disclaimer and DraftKings terms in the footer area.
- MMA Fighting has "Betting" as a top nav item.
- Sherdog has "FIGHT ODDS" in its nav.
- In Australia, gambling advertising is a sensitive area, so this is an inference for BEFN rather than a finding about these sites.
- [ESPN Fightcenter](https://www.espn.com/mma/fightcenter); [MMA Fighting](https://www.mmafighting.com/); [Sherdog](https://www.sherdog.com/)

**Headline style (observed):**
- **MMA Fighting** uses long quote-driven headlines with censored swearing: "Baisangur Susurkaev out of UFC 335 due to injury, Damian Pinas calls him a 'p*ssy'", "Former City Kickboxing fighter slams team for wanting 'to talk sh*t and lie,' compares coach to pig".
- **MMA Mania** uses short, surname-only headlines with "Video!/Highlights!/LIVE!" prefixes: "Revenge! Cejudo Smokes Song, Calls Out Arman", "Timber! Boxer Falls Like A Chopped Tree".
- **Fox Sports AU** buries the names: "'What a way to finish': Teary UFC favourite signs off with wild trademark act", "UFC villain's shot at the heavyweight crown…", "Big UFC title twist as coach reveals surprising pact that means huge fight CAN'T happen".
- **ESPN** writes plain, factual wire-style headlines: "UFC fighter Fiorot banned for 3 months for violating anti-doping policy".
- **Sherdog** writes factual headlines with names first: "Sergey Bilostenniy outpoints Vadim Nemkov to become PFL heavyweight champion".
- Sources: [MMA Fighting](https://www.mmafighting.com/), [MMA Mania](https://www.mmamania.com/), [Fox Sports AU](https://www.foxsports.com.au/ufc), [ESPN](https://www.espn.com/mma/), [Sherdog](https://www.sherdog.com/)

**Staleness (observed):**
- ESPN MMA's lead story was 6 days old.
- The ESPN river ran back about a month (UFC 333 content marked "1M").
- The newest Fox Sports AU /ufc item was dated 26 Nov, and its big wrap piece 15 Nov.
- [ESPN](https://www.espn.com/mma/); [Fox Sports AU](https://www.foxsports.com.au/ufc)

**Off-topic chrome:**
- Fox Sports AU's UFC page opens with a cricket and ODI score strip, and a "Stream NRL live overseas" anchored ad.
- ESPN's desktop left rail is mostly ESPN account, Fantasy and app promotion.
- [Fox Sports AU](https://www.foxsports.com.au/ufc); [ESPN](https://www.espn.com/mma/)

**Paywalls:**
- None hit on the sites that loaded.
- Bloody Elbow returned 402 Payment Required to WebFetch, but that is most likely bot protection, not a confirmed paywall.
- [Bloody Elbow](https://bloodyelbow.com/)

**Autoplay complaints (second-hand, generic, not MMA-specific):**
- Commenters say autoplay video ads make some news sites unusable.
- Users report floating mini-players that keep playing despite browser autoplay settings.
- [The Autopian comments](https://www.theautopian.com/we-just-turned-off-autoplay-videos-for-paying-members/comment-page-1/); [Mozilla support](https://support.mozilla.org/en-US/questions/1253711)

### Inferences
- BEFN can win on clarity alone. On the ad-funded sites, the first 390 px screen often shows a single headline.
- A static, ad-light page showing 6 to 10 dated, labelled headlines above the fold would be clearly better than any of the US independents seen.
- Write plain, names-first headlines (ESPN or Sherdog style). The quote-bait and name-hiding styles are what readers call clickbait, and they suit aggregation badly because the reader cannot tell what the linked story is.
- Show the date or age on every item. Visible staleness (ESPN, Fox AU) erodes trust.

### Gaps
- No MMA-specific reader-complaint threads (r/MMA and similar) were retrieved. Search returned only generic autoplay complaints, so the complaint claims for these named sites are not sourced.
- No Lighthouse or Core Web Vitals measurement was run. Load numbers are request counts and DOMContentLoaded from a single run.
- Newsletter and push-notification flows were not tested: no sign-up, per the constraints. I did observe that a bell icon (notifications) appears in the MMA Fighting and MMA Mania mobile headers, and a "Newsletter(s)" link in the MMA Junkie and MMA Fighting navs.

## Key question 3: What is the UFC share of homepage and top-story coverage on each site today?

### Takeaway
On 30 Nov 2026, UFC share of the editorial homepage river was about 84% at ESPN, about 51% at MMA Fighting, about 48% at Sherdog and about 36% at MMA Mania (45% leaving out community threads). Fox Sports AU's UFC section is effectively 100% UFC.

The weekend's non-UFC event was RAF 15 (Real American Freestyle wrestling, featuring UFC names). It took a big share of the SB Nation sites (15–21%). PFL Dubai (14 Nov) still made up about 23% of Sherdog. ONE Championship and Bellator were nearly absent everywhere: one ONE item each at ESPN and Sherdog, and Bellator only as a nav label at MMA Fighting.

### Cited findings

Counts come from the homepage link extraction on 30 Nov 2026, scrolled to the bottom; nav and promo links are excluded. Classification is mine. "UFC" includes stories about current UFC fighters outside the cage (for example the Dvalishvili hotel brawl).

**ESPN MMA (44 MMA and combat items in the river):**
- UFC about 37 (~84%)
- PFL 2 ("Where to watch PFL Dubai", "Jena Bishop rallies… PFL women's flyweight crown")
- Boxing 2 (Senate boxing-reform act; Overeem–Manuwa on the Paul–Doumbé card)
- RAF 1 (Tsarukyan–Danis fracas)
- ONE 1 (Joshua Pacio)
- WWE/film 1
- Lead story: cross-promotion divisional rankings. All 7 of the "Top Headlines" were UFC or about UFC fighters.
- [ESPN MMA](https://www.espn.com/mma/)

**MMA Fighting (39 headlines):**
- UFC 20 (~51%)
- RAF 6 (~15%: two live blogs, two results stories, a callout, the RAF 17 booking)
- Boxing 4 (~10%: Fury vs Joshua card, Hearn vs Dana White, Fury cleared, Arlovski story labelled BOXING as the lead)
- Other/general 9 (Missed Fists, Lobov, City Kickboxing, a reality-show incident, Morning Report, Thanksgiving)
- PFL 0, ONE 0
- [MMA Fighting](https://www.mmafighting.com/)

**Sherdog (31 headlines):**
- UFC 15 (~48%)
- PFL 7 (~23%: PFL Dubai fallout hero, Bilostenniy title win, play-by-play, Eblen, Ditcheva, Sergio Pettis, Shem Rock)
- Boxing 3 (Overeem debut, Jake Paul vs Doumbé ×2)
- RAF 1, ONE 1 (Philippine grappling event)
- Other/history 4 (MMA Roots/Helio Gracie, Rei Zulu, Dada 5000 BKB, rankings)
- Upcoming-events rail: 5 UFC, 3 PFL
- [Sherdog](https://www.sherdog.com/)

**MMA Mania (28 items):**
- UFC 10 (~36%)
- RAF 6 (~21%)
- Boxing 4 (Kabayel, Crawford, Fury, "Timber!")
- Kickboxing/other 4 (GLORY champion, Leben–Akiyama, City Kickboxing, Walker)
- Community and general 4 (three daily Open Threads, Mailbag)
- [MMA Mania](https://www.mmamania.com/)

**Fox Sports AU /ufc:**
- All 37 extracted items were UFC, and that is how the section is set up.
- The angle is strongly Australian and New Zealand: Whittaker, Salkilld, Tuivasa, "Kiwi takes out Jiri", Ulberg and Stirling, "Aussie UFC great lands Sydney showdown", and a UFC Sydney Fight Night build-up.
- [Fox Sports AU UFC](https://www.foxsports.com.au/ufc)

**MMA Junkie:**
- Only the lead story was captured ("Sonnen disagrees with Pereira vs. Pavlovich odds", labelled UFC) before the site started returning 402.
- [MMA Junkie](https://mmajunkie.usatoday.com/)

### Inferences
- The UFC dominates the big brand (ESPN) and the AU mainstream (Fox Sports). The specialist sites run about 50% UFC because they cover crossover events (RAF, boxing).
- PFL coverage spikes only around its own events, and ONE is almost invisible in US-centric outlets. That leaves room for BEFN to cover ONE, Eternal MMA, Hex and other AU regional promotions, and to label every story with its promotion.
- Australian interest leans heavily on AU and NZ fighters, as the whole Fox AU angle shows. A "Locals" or AU/NZ filter is likely to be valued.

### Gaps
- Single-day snapshot. Shares depend on the event calendar (RAF 15 had just happened; UFC Saudi Arabia was the following week).
- Bloody Elbow, news.com.au and Main Event could not be counted because they were blocked or not captured.
- The MMA Junkie river could not be counted (402 after the first load).
- Classification is my own judgement for edge cases such as former UFC fighters and fighters crossing over to other sports.

### Visual design and mobile notes (observed; supports all three questions)
- **ESPN:** grey page (rgb 237,238,240), white cards, BentonSans, red accent bar under the active sub-nav tab, big photo lead.
- **ESPN at 390 px:** clean. Lead image and headline, then a "Top Headlines" list that is dense and text-only, and that list is the most useful thing on the page. The sub-nav scrolls horizontally (Home / Schedule/Results / Fightcenter / P4P…).
- **SB Nation (MMA Fighting, MMA Mania):** Druk condensed display type with IBM Plex Sans and IBM Plex Mono metadata ("BOXING | 1:00 AM GMT+11"; times shown in the browser's zone), plus comment counts on every item.
- **Navy and yellow brand (MMA Fighting) vs red (MMA Mania):** each site has its own brand colours, but the overall look (Druk headlines, IBM Plex metadata, white surfaces) is the same template.
- **Sherdog:** dark charcoal header with a chain-link texture, orange and red accents, Fira Sans and Montserrat, all-caps promotion banners ("PROFESSIONAL FIGHTERS LEAGUE"), a light/dark mode toggle in the nav, and a carousel hero with arrows on mobile.
- **Fox Sports AU:** white page, navy header, Oscine type, horizontal promotion chips and tabs, AU date format, and a cricket score strip even on the UFC page.
- **MMA Junkie:** USA Today network template (Unify Sans with Georgia/Times body), a "Today's Headlines" label, and a promotion tag and ET time on each item ("UFC 11:20 a.m. ET Nov. 30").
- Screenshots: `news-espn-home-*.png`, `news-mmafighting-home-*.png`, `news-mmamania-home-*.png`, `news-sherdog-home-*.png`, `news-foxsportsau-home-*.png`, `news-mmajunkie-home-*.png`, plus the event, live and schedule captures listed above.
