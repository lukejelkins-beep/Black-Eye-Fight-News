# MMA stats, data and rankings sites: UI, content and mobile teardown (as of 30 Nov 2026)

Method: pages were loaded with headless Chromium (Playwright) at 390x844 and 1280x900, deviceScaleFactor 1, on 30 Nov 2026. "Observed" means seen in those loads or in page text extracted from them. "Second-hand" means taken from search results or other write-ups. Screenshots are in `screenshots/` as `stats-<site>-<page>-<width>.png`; the 390 px shots are captured full-page down to 2,600 px, and the 1280 px shots down to 1,800 px.

Sites visited: UFCStats (fighter, event, fight detail and fighter list pages), Fight Matrix (rankings index, P4P, heavyweight and fighter profile), Sherdog Fight Finder (fighter and event pages), BestFightOdds (home, event and fighter pages), UFC.com athlete page, and MMA.SOCIAL stats hub (a newer stats product).
**I did not open MMA Decisions in a browser.** Its robots.txt allows only named search engines and ends with `User-agent: * / Disallow: /`. Plain HTTP requests also returned 403 to the headless browser. I respected that, so everything about MMA Decisions below is second-hand, from search results.

---

## 1. What data do hardcore fans go to these sites for that mainstream sites lack?

### Takeaway
Hardcore fans come for data that mainstream news sites do not keep:
- **per-fight and per-round strike and takedown splits** (UFCStats),
- **full multi-promotion records with referee, method detail and opponent quality** (Sherdog, Fight Matrix),
- **algorithmic rankings with "rank at the time of the fight"** (Fight Matrix),
- **odds movement from open to close** (BestFightOdds),
- **judge-by-judge scorecards with media and fan scores beside them** (MMA Decisions).
Each site owns one niche. None combines them, and none presents them well on a phone.

### Cited Findings
**UFCStats (observed)**
- The fighter page shows a bio block: height, weight, reach, stance and date of birth.
- It shows eight career rates with a glossary printed inline: SLpM, Str. Acc., SApM, Str. Def, TD Avg (per 15 min), TD Acc., TD Def., Sub. Avg (per 15 min).
- The fight history is a table. Each row has W/L, both fighters stacked, KD/STR/TD/SUB for each fighter, the event and date, method plus detail, round and time.
- Bonus badges appear inline in the method cell: PERF, FIGHT, SUB, KO.
- Overturned results are marked NC.
- Sources: [UFCStats Jon Jones](https://www.ufcstats.com/fighter-details/07f72a2a7591b409); screenshot `stats-ufcstats-fighter-390.png`.

**UFCStats fight detail (observed)**
- Header: method, round, time, **time format "5 Rnd (5-5-5-5-5)"**, referee, and a finish detail line ("Punch to Head At Distance").
- A Totals table: KD, sig. str. "x of y", sig. str. %, total strikes, TD, TD %, sub att, reversals and **control time**.
- A Significant Strikes table split by head/body/leg and by distance/clinch/ground.
- A two-colour graphic for "landed by target" and "landed by position".
- Per-round landed/attempted bars.
- The "Per round" tables collapse behind toggles.
- Sources: [UFCStats Prochazka vs Stirling](https://www.ufcstats.com/fight-details/7de3df8199eafe71); `stats-ufcstats-fight-1280.png`.

**UFCStats event page (observed)**
- Every bout appears as one row with both fighters' KD/STR/TD/SUB, the weight class and the method.
- Bonuses are flagged.
- Source: [UFCStats event](https://www.ufcstats.com/event-details/cbf69fa846c7e3ee).

**Fight Matrix fighter profile (observed)**
It shows metrics no mainstream site carries:
- Last 5 (as coloured W/L chips)
- 'Big League' record, last-3-years record
- Win Finish %, "Combat Age", Quality Perf. %, Last Quality Perf.
- "540 Metric", Rating Points
- highest quarterly ranking, **all-time rank** (absolute and per division)
- last opponent with their rank at the time and the **opponent's last 5**
- last loss with the opponent's rank
- UFC record, **Octagon Time (3:43:16)**, title bouts record, longest win streak with dates
- links out to Sherdog, Tapology and StatsFight profiles

In the fight history, each opponent carries "#4 Welterweight" etc., which is the opponent's ranking *at the time of the fight*.
- Source: [Fight Matrix Makhachev](https://www.fightmatrix.com/fighter-profile/Islam%20Makhachev/78816/); `stats-fightmatrix-fighter-390.png`.

**Fight Matrix methodology and filters (observed)**
- Rankings are "software generated… proprietary engine (CIRRS)… based only on official results… no human intervention".
- They are updated weekly and include "over 8000 active fighters".
- A fighter must have had a pro fight in the prior 450 days to be ranked.
- Each list carries an issue number ("Issue Date: 11/29/2026 (Official Release: #1052)").
- Division pages offer a **rating-formula switcher**: Standard ELO, K-170 ELO, Modified Glicko-1, WHR.
- They also offer a **"Last Fought In" promotion filter**. Options include "Outside of UFC", "Outside of UFC & PFL" and "Outside of Top Five (UFC, ACA, PFL, Rizin, ONE)", followed by dozens of named promotions (UFC, PFL, ONE, Oktagon, Rizin, KSW, Cage Warriors, LFA, Black Combat, UAE Warriors and others).
- Sources: [Fight Matrix rankings index](https://www.fightmatrix.com/mma-ranks/); [Fight Matrix heavyweight](https://www.fightmatrix.com/mma-ranks/heavyweight-265-lbs/); [Fight Matrix P4P](https://www.fightmatrix.com/mma-ranks/pound-for-pound/).

**Sherdog (observed)**
- The fighter page has a Wins/Losses method breakdown: KO/TKO, Submissions, Decisions, Others, with counts, percentages and mini bar meters. N/C is shown separately.
- Fight history covers all promotions. Each row has the result, opponent, event and date, the full method ("TKO (Spinning Back Kick and Punches)"), **the referee**, round and time, plus a "View play-by-play" link.
- The page carries both pro and amateur history sections.
- The event page shows bout order (match number) and a main event hero block ("Main event / Title fight / Heavyweight") with both records. Every bout lists the method and **referee**.
- Sources: [Sherdog Jon Jones](https://www.sherdog.com/fighter/Jon-Jones-27944); [Sherdog UFC 309](https://www.sherdog.com/events/UFC-309-Jones-vs-Miocic-103896).

**BestFightOdds (observed)**
- Each event shows a matrix of fighters against sportsbooks and prediction markets: Polymarket, Kalshi, FanDuel, Caesars, BetRivers, BetWay, Unibet, BetMGM, DraftKings.
- Up/down arrows mark moves and the best line is highlighted. Each bout has a props count and a "Last change: 3 hr 34 min ago" timestamp.
- The event page adds a "Line movement" bar chart (Since opening / Last 24 hours / Last hour) and an "Expected outcome" decision/finish/draw split.
- Fighter pages show **open, closing range and % movement for every past fight**, with summary counters ("6 fights tracked, 6 with odds, +28.1% biggest move").
- Coverage includes UFC, ONE and UFC Sydney (6 Feb 2027, Saint-Denis vs Salkilld, Guskov vs Whittaker).
- Sources: [BFO home](https://www.bestfightodds.com/); [BFO UFC Sydney](https://www.bestfightodds.com/events/ufc-sydney-4436); [BFO fighter](https://www.bestfightodds.com/fighters/ryuya-okuwaki-19747).

**UFC.com athlete page (observed)**
It has polished, UFC-only "Stats & Records" cards:
- striking accuracy with landed/attempted (1564/2655), takedown accuracy (36/98)
- per-minute rates, knockdown average 0.25, **average fight time 14:52**
- sig. strikes by position (standing/clinch/ground) and by target (head/body/leg)
- win-by-method percentages
- **leg reach (45.00)**, which UFCStats does not show
- Source: [UFC.com Jon Jones](https://www.ufc.com/athlete/jon-jones).

**MMA.SOCIAL (observed)**
- Calls itself "70+ Stat Leaderboards", UFC only.
- Leaderboards include records and streaks, "Never finished", "Most robbed", split-decision wins, 10-8 rounds, "Comeback kings", "Iron man", and youngest or oldest winners.
- Each board has a featured leader card.
- Source: [MMA.SOCIAL stats](https://mma.social/stats/).

**MMA Decisions (second-hand)**
- Event pages list each judge's card per bout (e.g. Bell, Cleary, D'Amato all 30-27).
- The site has "Minority Report" pages per year listing dissenting split-decision judges.
- It publishes "Busiest UFC Judges" (Sal D'Amato led 2025 with 101 decisions).
- It publishes "Most Disputed Decisions" lists. To qualify, at least two-thirds of media scores and fan scorecards must go against the official winner, with at least 6 media scores and 15 fan cards. Only Bellator, Cage Warriors, KSW, PFL and UFC decisions are considered.
- The site itself warns that its media scorecards are "predominantly submitted by US-based media members".
- Sources: [MMA Decisions blog](https://mmadecisions.com/blog/); [Most Disputed 2024](https://mmadecisions.com/blog/131/The-10-Most-Disputed-Decisions-of-2024); [Busiest Judges 2025](https://mmadecisions.com/blog/135/The-Busiest-UFC-Judges-of-2025); [UFC 326 event](https://mmadecisions.com/event/1602/UFC-326-Holloway-vs-Oliveira-2); [Minority Report](https://mmadecisions.com/minority-report).

**The same fighter, different numbers across sites (observed, Jon Jones)**

| Field | Site A | Site B |
|---|---|---|
| Weight | UFCStats: 248 lbs | Sherdog: 238 lbs; UFC.com: 240 lbs |
| Age | UFC.com: 38 | Sherdog: 39 |
| TD accuracy | UFCStats: 45% | UFC.com: 37% (36 of 98) |
| Gym | Sherdog: Jackson-Wink MMA | UFC.com: "Team Jones" |

Sources: [UFCStats](https://www.ufcstats.com/fighter-details/07f72a2a7591b409); [Sherdog](https://www.sherdog.com/fighter/Jon-Jones-27944); [UFC.com](https://www.ufc.com/athlete/jon-jones).

**Coverage: UFC only or all promotions?**

| Site | Coverage | How users filter |
|---|---|---|
| UFCStats | UFC only (Zuffa-era) | Event list, A–Z fighter list, Stat Leaders |
| UFC.com | UFC only | none noted |
| MMA.SOCIAL | UFC only | leaderboard search |
| Sherdog | All promotions | Fight Finder search |
| Fight Matrix | All promotions | Promotion filter and formula switcher |
| BestFightOdds | Any card with lines (UFC, ONE, PFL etc.), plus boxing | Event pages and archive |
| MMA Decisions | Mostly UFC in practice: thin media and fan data outside the UFC | n/a (second-hand) |

Sources: pages above; for MMA Decisions, [Most Disputed 2024](https://mmadecisions.com/blog/131/The-10-Most-Disputed-Decisions-of-2024).

### Inferences
- The most valued hardcore data falls into five groups:
  1. control time and strike location/position splits;
  2. the referee on every fight;
  3. opponent rank at the time of the fight, and opponent form;
  4. judge-by-judge scorecards with dissent;
  5. opening vs closing odds.
  A BEFN fighter profile could show at least items 1–4 with clear source attribution, where data rights allow (see Q3).
- Numbers disagree between sources. BEFN should label the source next to each stat ("UFC Stats", "official scorecards") and show "as of" dates, not blend sources silently.
- For an Australian audience, multi-promotion coverage matters: Eternal MMA, Hex, ONE, PFL and Oktagon fighters are absent from UFCStats, UFC.com and MMA.SOCIAL. Sherdog and Fight Matrix are the only full-record references, and both look dated.

### Gaps
- I did not check MMA Decisions' fighter-level pages (decision record per fighter, media score tables) directly because of its robots.txt. Their exact layout is unverified.
- I found no fan survey that quantifies which data points hardcore fans value most. The ranking above is inferred from what each site specialises in.
- I did not test the Sherdog Fight Finder search page: `/fightfinder` returned 404, and I did not hunt for the new URL.

---

## 2. Which tale-of-the-tape, fight-history and scorecard layouts work best, and how could they be adapted for a mobile card? (Includes the mobile 390 px audit.)

### Takeaway
The best layouts are UFCStats' two-colour mirrored comparison (target/position bars plus per-round bars), Sherdog's mobile fight-history cards, and the BFO and UFC.com stat cards. The worst are the wide desktop tables (UFCStats, Fight Matrix), which break or scroll sideways at 390 px. The winning mobile pattern is:
- a **mirrored two-column card** (fighter A | metric | fighter B) with paired bars;
- a **fight-history row that stacks** result chip, opponent, method and R/T, with the referee and event shown smaller;
- a **scorecard grid** of judges by rounds that fits 3 x 5 cells.

### Cited Findings
**UFCStats (observed)**
- It has **no viewport meta tag**. At 390 px the page lays out at 745 px wide (scrollWidth 745), so the phone shows a zoomed-out desktop page or scrolls sideways. This happens on the fighter, event and fight pages alike.
- Text is tiny and the table needs pinch-zoom.
- At 1280 px the fight page reads well: a centred 745 px column, clear red-vs-blue colour coding and "x of y" values.
- Sources: [UFCStats fight](https://www.ufcstats.com/fight-details/7de3df8199eafe71); `stats-ufcstats-fighter-390.png`, `stats-ufcstats-fight-1280.png`.

**Fight Matrix (observed)**
- It has a viewport meta and no horizontal page scroll at 390 px, but the profile is a very long page: 11,816 px tall at 390 px, against 5,444 px at 1280 px.
- The data sits in pastel-tinted serif blocks (yellow, lavender and grey) with red rank text.
- The fight history table's Outcome column is clipped at the right edge at 390 px ("Submission (Arm-Triangle Choke)" is cut off).
- Opponent rank in italics under each name is an effective compact pattern.
- The header is a black band with a pixel-font logo and a hamburger menu.
- Source: `stats-fightmatrix-fighter-390.png`; [Fight Matrix Makhachev](https://www.fightmatrix.com/fighter-profile/Islam%20Makhachev/78816/).

**Sherdog (observed)**
- The responsive mobile layout works. The hero is a dark band with the name in large condensed caps, the nickname in yellow, a flag and a portrait photo.
- Below it, the Wins/Losses meters sit side by side.
- At 390 px the fight history becomes stacked cards. Each card has a green WIN chip, the opponent in red, the event and date, round/time labels, method in bold, the referee in small text and a "View play-by-play" pill.
- Problems at 390 px: a cookie banner covers the top of the page, and the page is very long (12,240 px).
- Sources: [Sherdog Jon Jones](https://www.sherdog.com/fighter/Jon-Jones-27944); `stats-sherdog-fighter-390.png`, `stats-sherdog-event-390.png`.

**UFC.com (observed)**
- The dark hero carries the record "28-1-0 (W-L-D)" with big "11 wins by knockout / 7 wins by submission" numerals.
- The Stats & Records carousel shows one card per slide at 390 px, with neighbouring slides bleeding in at the edges. That makes the data hard to scan and compare.
- The fight record is a list of cards with both fighters' photos, a WIN chip, Round/Time/Method, and "Watch replay" and "Fight card" links.
- A cookie modal covers mid-screen at 390 px.
- Sources: [UFC.com Jon Jones](https://www.ufc.com/athlete/jon-jones); `stats-ufccom-athlete-390.png`.

**BestFightOdds (observed)**
- This is the most mobile-ready of the dedicated data sites: a modern sans-serif face, a search field at the top ("MMA Event / Fighter"), and tabs for Odds, Archive, Alerts and Prediction Markets.
- Inside each event card the fighter-name column stays fixed while the sportsbook columns scroll sideways. Only about 2.5 books are visible at 390 px.
- Long event titles truncate ("ONE CHA…") and long fighter names truncate ("Mahammadali Os…").
- The best price is shown in a pink pill with red text. Movement shows as small red and green triangles.
- Event-page charts (line movement, expected outcome) render at 390 px, but the "Expected outcome" chart rendered nearly empty in our load.
- A "Desktop site" link sits in the footer.
- Sources: [BFO home](https://www.bestfightodds.com/); [BFO UFC Sydney](https://www.bestfightodds.com/events/ufc-sydney-4436); `stats-bfo-home-390.png`, `stats-bfo-event-390.png`.

**MMA.SOCIAL (observed)**
- Responsive, with no horizontal scroll at 390 px.
- Uses leaderboard tiles: stat name, leader and a big number.
- Source: [MMA.SOCIAL stats](https://mma.social/stats/); `stats-mmasocial-stats-390.png`.

**Scorecards (second-hand)**
- MMA Decisions presents a card per judge for each decision, then compares them with media and fan scores.
- Source: [MMA Decisions UFC 326](https://mmadecisions.com/event/1602/UFC-326-Holloway-vs-Oliveira-2).

### Inferences: mobile patterns for BEFN

These should still be built from DIRECTION.md patterns and tokens: result row, athlete profile, dark bands, single accent.

**Tale of the tape**
- Use a mirrored three-column row per metric: value A, label, value B.
- Put a thin bar under each value, filled in proportion. Show the "x of y" figure in small text.
- Reserve the accent colour for the higher value, or for the winner after the fight. Do not use red-vs-blue corner colours unless the tokens allow it.
- Group the metrics as Physical (age, height, reach, leg reach, stance), Record (W-L-D, finish %, last 5 chips), Striking (SLpM, acc, SApM, def), Grappling (TD/15, acc, def, sub/15, control time per fight).
- On a 390 px screen, about 12 rows fit without scrolling sideways, which UFCStats cannot manage.

**Fight history**
- Use a Sherdog-style stacked card on mobile:
  - line 1: result chip, opponent name, opponent rank at the time (from BEFN's own data);
  - line 2: method and detail, with R and time aligned right;
  - line 3, small: event, date, referee.
- Expand a row to show the UFCStats-style per-fight totals.
- On desktop, switch to a real table with sortable columns.

**Method breakdown**
- Use Sherdog/UFC.com style big numerals for KO/SUB/DEC, as one horizontal stacked bar for wins and one for losses.
- This follows CLAUDE.md's "big jumps in size and weight" rule.

**Scorecards**
- Use a 3-row (judges) by N-column (rounds) grid with a total column.
- Highlight the dissenting judge in a split decision.
- Show 10-8 rounds in bold.
- This fits 390 px for 5 rounds: 3 judges x 6 cells at about 44 px each.
- Optionally add a single "media scored it" line only when that data is licensed.

**Odds**
- Avoid BFO's book matrix on mobile.
- Show one consensus or best line per fighter with an open-to-now movement chip ("opened -150, now -138 ▲"), and link out for the full matrix.
- Australian gambling advertising rules and BEFN's own policy apply. Check AGENTS.md before showing any odds.

**Things not to copy**
- tiny fixed-width tables (UFCStats)
- swipe carousels for comparison data (UFC.com)
- pastel boxes and serif data blocks (Fight Matrix)
- cookie overlays covering hero data
- 10,000+ px profiles without in-page jump links

### Gaps
- I did not check Tapology's tale-of-the-tape and community picks layouts. Its robots.txt shows several `Disallow: /` lines (agent-specific rules not fully parsed), and it is likely covered by a parallel researcher.
- I did not inspect app-only stats products (ESPN, the UFC app, Tapology app) because they need native apps or logins.
- I could not observe the MMA Decisions scorecard visual layout first-hand.

---

## 3. What licensing and terms issues exist for reusing data?

### Takeaway
Displaying facts (results, methods, rounds, times) is generally low-risk. Copying any of these sites' compiled datasets, derived metrics or rankings in bulk is restricted or legally unclear:
- UFC's terms (which also govern UFCStats) explicitly forbid scraping and building databases;
- MMA Decisions blocks all non-search bots;
- Fight Matrix rankings and BFO odds are their own compiled products with no reuse licence.
BEFN should use official results plus its own editorial data entry, link out for deep stats, and seek permission or a licensed feed for anything systematic.

### Cited Findings
**UFCStats and UFC.com**
- UFCStats' footer "Terms of Use" links to ufc.com/terms (observed). [UFCStats fighters](https://www.ufcstats.com/statistics/fighters)
- UFC terms forbid "any 'deep-link', 'page-scrape', 'robot', 'spider' or other automatic device", and state that files "may not be used to construct any kind of database".
- Use is "for non-commercial, personal, entertainment use".
- "Commercial reproduction, distribution or transmission" needs prior written permission.
- Source: [UFC Terms](https://www.ufc.com/terms).
- UFCStats' robots.txt is `User-agent: * Allow: /` (observed). Robots permission does not override the UFC terms. [ufcstats.com/robots.txt](http://ufcstats.com/robots.txt)
- ufc.com/robots.txt returned 403 to a plain request (observed).

**Sherdog**
- robots.txt allows all agents (observed). [sherdog.com/robots.txt](https://www.sherdog.com/robots.txt)
- Its Terms of Use, last revised 10 Jan 2021 and run by Evolve Media Holdings, forbid automated systems that send "more request messages… than a human can reasonably produce". [Sherdog Terms](https://www.sherdog.com/terms-of-use)

**Fight Matrix**
- robots.txt is an empty Disallow, so all is allowed (observed). [fightmatrix.com/robots.txt](https://www.fightmatrix.com/robots.txt)
- Its Terms and Conditions page contains no clauses on copying or republishing rankings. It covers links, termination and governing law only. [Fight Matrix T&C](https://www.fightmatrix.com/terms-conditions/)
- The CIRRS ranking is described as proprietary. [Fight Matrix rankings](https://www.fightmatrix.com/mma-ranks/)

**BestFightOdds**
- robots.txt allows all except `/cnadm/` (observed).
- Its Terms of service page is only an "as is" warranty disclaimer.
- The site is © 2026 Pacific Tide Media Inc.
- It offers a "Widget" in its main navigation, which may be the sanctioned embed route (not tested).
- Sources: [BFO terms](https://www.bestfightodds.com/terms); [BFO home](https://www.bestfightodds.com/).

**MMA Decisions**
- robots.txt (last updated 2025-03-04) allows a list of named search engines and ends with `User-agent: * Disallow: /` (observed). [mmadecisions.com/robots.txt](https://mmadecisions.com/robots.txt)
- Its media and fan scores are crowd and media contributions the site has compiled. It states they are predominantly from US-based media. [MMA Decisions Most Disputed 2024](https://mmadecisions.com/blog/131/The-10-Most-Disputed-Decisions-of-2024)

**Licensed alternatives (second-hand)**
- Commercial feeds exist. SportsDataIO advertises historical UFC/MMA fighter stats from 1993. [SportsDataIO coverage](https://sportsdata.io/ufc-mma-confirmed-coverage)
- Odds APIs typically forbid redistributing raw data. [the-odds-api terms](https://the-odds-api.com/terms-and-conditions.html); [odds-api.io terms](https://odds-api.io/terms)

### Inferences
- Safe pattern for BEFN:
  - Record results from official sources: commission scorecards, promotion announcements and BEFN's own coverage.
  - Enter judges' scores from officially released cards. Promotions and commissions publish these, and they are facts.
  - Credit and link to UFCStats, Sherdog, Fight Matrix and BFO for deeper data, rather than copying their compiled tables or derived metrics (CIRRS points, "540 Metric", line histories).
- Any systematic ingestion needs written permission or a paid feed. This includes UFCStats per-fight strike data, Fight Matrix ranks, BFO odds and MMA Decisions media scores. BEFN's AGENTS.md data and certification rules should be checked before any such feed is used.
- This is not legal advice. Australian law on database copyright (after the IceTV and Telstra v Phone Directories cases) is generally weaker for factual compilations than EU database rights, but site terms of use still bind visitors.

### Gaps
- I did not read Fight Matrix's FAQ or "About Us" for any data-usage statement.
- I did not check whether BFO's "Widget" has its own licence terms.
- I found no public data licence for MMA Decisions. Permission would have to be asked directly.
- The Australian legal point above comes from general background knowledge, not from a source fetched for this task. Treat it as unverified.

---

### Other observations (search, navigation)
- **UFCStats search**: an A–Z "Jump" letter index on the fighters list, sortable columns (first, last, nickname, height, weight, reach, stance, W/L/D, belt), and a Stat Leaders section. No live search appeared in the page text I extracted. [UFCStats fighters](https://www.ufcstats.com/statistics/fighters)
- **Fight Matrix**: "Search" in the top nav, plus a "Records & Statistics" section and a "UFC Records" section.
- **BFO**: a prominent search box at the top on mobile, plus Alerts (needs a sign-up, not tested) and Parlay.
- **Sherdog**: a heavy nav covering News, Features, Fight Finder, Podcasts, Videos, Rankings, Forum, Boxing, More, Fight Odds and PFL.
- Sources: pages listed above (observed).
