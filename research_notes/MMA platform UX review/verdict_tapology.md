# Verdict MMA, Tapology and fan-picks platforms: UX and content teardown (late Nov 2026)

Method note. Pages were loaded in headless Chromium (Playwright) on 30 Nov 2026 at 390 px (iPhone UA) and 1280 px, with visible text, links and screenshots captured. Screenshots are in `research_notes/MMA platform UX review/screenshots/`. "Observed" means seen in that browser session. Second-hand claims come from app store listings and web search and are marked as such.

- **Verdict (verdictmma.com):** loaded fully at both widths with no blocking. Pages captured: home, events, an upcoming event, a past event (UFC 334) on its Event, Fights and Picks tabs, a fighter page, lists, leagues and the fighters directory.
- **Tapology (tapology.com):** behind a Cloudflare "Just a moment..." challenge (HTTP 403). Only the 390 px homepage and the 390 px rankings page loaded. Every 1280 px page, the FightCenter schedule, the fighter pages and the event pages returned 403, and WebFetch of /fightcenter also returned 403. I did not try to get around the bot check. Statements about Tapology event and fighter pages are therefore second-hand, or are left as gaps.
- **Accounts:** none were created and no sign-in was attempted.

## Q1. What exactly does Verdict offer, and what is behind sign-in?

### Takeaway
Verdict is a dark-themed social layer built on a full MMA results database. Its pieces are:
- a Reddit/X-style feed of fan posts on the homepage;
- event pages with Event, Fights and Picks tabs, where Picks is the sign-in-gated game (pick winners, score rounds, event leaderboard);
- fan ratings out of 10 for events and individual fights;
- user-made lists, which work as a form of fan rankings;
- fantasy "Seasons & Leagues", including official leagues run by podcasts and media personalities.

Results, judges' scorecards, event stats, weigh-ins, bonuses and fighter records are all visible without an account. Posting, picking, scoring, rating, liking, list-making and joining leagues need one.

### Cited Findings

**Navigation (observed)**
- **Desktop top bar:** logo, Home, Events, Lists, Leagues, a central search box ("Search fights, fighters, events...", with a ⌘K shortcut), and a "Sign in" pill in mint/cyan. There is no Fighters or Rankings item in the nav; fighters are reached through search, "Trending fighters" or `/fighters`. — [Verdict home](https://verdictmma.com/) (screenshot `verdict-home-1280.png`)
- **Mobile header:** logo, hamburger and "Sign in" pill. The nav collapses into the hamburger, and there is no bottom tab bar on the web. — [Verdict home](https://verdictmma.com/) (`verdict-home-390.png`)

**Homepage hierarchy (observed)**
- **Desktop layout:** two columns. The left column holds a "Home" heading with a "Hot" sort dropdown, a "What's up?" post composer with a Link button and a Post button, then the fan-post feed. Each post shows avatar, @handle, a "PRO" badge where the user has one, relative time, text or image, upvote and downvote counts, comment count and share.
- **Right sidebar:**
  - UPCOMING EVENTS: three poster cards (UFN Adesanya vs Magomedov, FINALLY Fury vs Joshua, UFC 335 Oliveira vs Lopes).
  - TRENDING LISTS: numbered 1-4, user-made lists such as "Top 15 Prospects In The UFC" and "Top 15 Flyweights In The World", by @Szamurai PRO.
  - TRENDING FIGHTERS: avatar, name, record and division.
- **Mobile layout:** the sidebar content appears only after the entire feed. — [Verdict home](https://verdictmma.com/)
- **Feed content:** almost entirely UFC chatter, for example "MY UFC DISHONORS OF 2026", "Belal vs Malott in the works for 336", and Fight of the Year and Knockout of the Year nominations. — [Verdict home](https://verdictmma.com/)

**Events index (observed)**
- **Header and copy:** "Events 22", with the tagline "Every PPV, Fight Night and prelim card across the major promotions. Score live, lock picks, and rate fights as they happen."
- **Filter chips:** All, UFC, PPV, Fight Nights, PFL, DWCS, RIZIN. There is no ONE chip and no boxing chip.
- **Sections:** "This Week" (1 event), "Upcoming / Scheduled" (11 events) and "Past / Completed" (10 events, then "Load more past events").
- **Event cards:** poster art with a star rating badge (for example ★8.2, which is the hype rating for upcoming events), a PPV tag, the promotion label, venue, short name and date. — [Verdict events](https://verdictmma.com/events) (`verdict-events-1280.png`)

**Upcoming event page (observed, UFN Adesanya vs Magomedov)**
- **Structure:** breadcrumb, then three tabs (Event / Fights / Picks), then "All 13 / Main 6 / Prelims 7" segment chips.
- **Fight card tile:** dark, with a large faint "VS" watermark and country-flag corner tabs. It shows a "MAIN EVENT" / "CO-MAIN" pill, betting odds on each side (for example "-166.00 / 140.00", American odds displayed with decimals, with red/green movement arrows), headshots, name, UFC rank (#11), record, then a footer with weight class, rounds and date.
- **Ad unit:** a Google-style "Discover more" related-search unit ("MMA fight predictions / UFC event tickets / Combat sport apparel") sits above the card on both widths.
- Source: [Verdict event](https://verdictmma.com/event/ufc-ufn-adesanya-vs-magomedov) (`verdict-event-390.png`, `verdict-event-1280.png`)

**Past event, Event tab (observed, UFC 334)**
- **Hero and ratings:** hero image (sponsor-branded "Polymarket UFC 334"), date, "PAST" label, venue and a blurb. Below that:
  - "Event Rating 7.04/10 (771 ratings)" and "Hype Rating 8.35/10 (541 ratings)", each with a 1-10 selector;
  - "Rate, Review, Add to List" with counts: 779 Ratings, 44 Reviews, 65 Lists;
  - a per-fight "Fight Rating" list (for example Gane vs Hokit 9.12/10 from 1.7k ratings).
- **"Results Snapshot":** 3 KOs, 2 SUBs, 7 DECs, 38% finish rate, 13:51 average fight time, fastest finish.
- **Remaining modules:** "Fight Bonuses" (FOTN/POTN with dollar amounts), "Event Totals" (significant strikes, control time, takedowns, knockdowns, fight time, sub attempts), "Weigh-in Results" (missed weight flagged with ⚠ and the weight), "Broadcast Team", "Referees" (fights per referee) and "Canceled Fights" (with the reason).
- Source: [Verdict UFC 334](https://verdictmma.com/event/1970) (`verdict-past-event-ufc334-390.png`)

**Past event, Fights tab, i.e. results (observed)**
- **Tile contents:** method strip (DEC / "SUB • R4 • 1:29 | Rear Naked Choke" / "TKO • R3 • 2:54 | Spinning Wheel Kick"), the judges' three scorecards for decisions ("30-27 29-28 30-27"), a winner check and green ring on the headshot, a "C" champion badge, green ▲ or red ▼ record movement, and the rank.
- **Draws:** shown as "DRAW 28-28 29-27 28-28".
- **Spoilers:** results show by default. I found no spoiler toggle. — [Verdict UFC 334](https://verdictmma.com/event/1970) (`verdict-past-event-results-390.png`)

**Picks tab (observed, signed out)**
- The tab shows only "Sign in to make your picks. Score the card, lock your picks, and climb the event leaderboard." with a Sign in button. **Requires an account:** picks, round scoring, the event leaderboard and probably viewing community pick percentages (not verifiable signed out). — [Verdict UFC 334 Picks](https://verdictmma.com/event/1970)
- The homepage HTML contains a "Sign in to pick" link that goes to /login. — [Verdict home](https://verdictmma.com/)

**Fighter page (observed, Israel Adesanya)**
- **Header card:** breadcrumb (Home › Fighters › Middleweight › name), a centred hero card with a circular headshot, nickname in small caps ("THE LAST STYLEBENDER"), name, flag and hometown, division, a "139 On Lists" count, and a Share button.
- **Tabs:** Record and Stats.
- **"PRO RECORD SUMMARY":** finish rate 67%, wins broken down as KO/TKO, DEC, SUB and DQ with percentages, the same for losses, plus "Opponents' Combined Record 468-123 • 79% Win".
- **Fight history:** filter chips (All / KOs / SUBs / DECs), then rows grouped by year with a year W-L subtotal. Each row shows W/L, record after the fight, opponent and their record, event, method, date, round and time, and bonus tags (POTN, FOTN) plus a "UFC DEBUT" marker.
- **Data error:** the summary says 24–7 but the header and listing say 24-6-0. — [Verdict fighter](https://verdictmma.com/fighter/israel-the-last-stylebender-adesanya) (`verdict-fighter-390.png`)
- On mobile the hero card fills the first screen and the record starts below the fold. — (`verdict-fighter-390.png`)

**Lists (observed)**
- The lists page says: "Hand-built collections of events, fights, and fighters. Edited by Verdict staff and the community — save the ones you love, build your own." List types are FIGHTER LIST and FIGHT LIST, with examples such as "My Hall of Fame (Knockout Wing)", "Fighters I HATE" and "All Verdict Boxing Matches".
- "New list" and "Your lists" are there, but creating a list **requires an account**. — [Verdict lists](https://verdictmma.com/lists)

**Leagues (observed)**
- The page says "Seasons & Leagues — Compete in fantasy leagues and join communities of fans", with a "Create league" button.
- OFFICIAL leagues and their sizes:

| League | Members |
|---|---|
| The MMA Hour Verdict League | 12k |
| Funky Farms League (Ben Askren; prize is a signed book) | 3.8k |
| Super Fan Bowl | 2.8k |
| Full Reptile Fantasy League (Dan Hardy) | 2.2k |
| Verdict OGs | 1.5k |
| Anik & Florian Podcast | 1.3k |
| r/UFC Predictions League (community league) | 555 |

- Joining or creating a league **requires an account**. — [Verdict leagues](https://verdictmma.com/seasons-leagues)

**App and pricing (second-hand)**
- **Listing:** the iOS app is "Verdict MMA Picks & Scoring", rated 4.9★ from 5.3K ratings. It covers "UFC, PFL, Bellator, ONE Championship, and others", with a leaderboard every fight night, free MMA fantasy leagues over a season, Fight Forum, a News tab and challenges between friends. — [App Store](https://apps.apple.com/us/app/id1080144151)
- **In-app purchases:**

| Tier | Price |
|---|---|
| Premium Monthly | $1.99 |
| Premium Yearly | $19.99 |
| Pro (one-off listing) | $4.99 |
| Pro Yearly | $49.99 |

- **What Premium adds:** "Dark Mode, a Profile Badge, and reduced ads". — [App Store](https://apps.apple.com/us/app/id1080144151)
- **Real-money tournaments:** older release notes said "Verdict Tournaments is now live. The first real-money experience crafted for MMA." The current description does not mention it. — [App Store](https://apps.apple.com/us/app/id1080144151)
- **Notifications:** the app store listing does not mention them. — [App Store](https://apps.apple.com/us/app/id1080144151)

### Inferences
- Verdict's signed-out web experience is in effect a well-designed results and stats database with a social veneer. The "game" (picks, scoring, leaderboards) is fully gated.
- Verdict's most transferable ideas for BEFN, none of which need accounts:
  - the Results Snapshot (finish rate, methods, average fight time, fastest finish);
  - judges' scorecards inline on the result row;
  - missed-weight flags;
  - year-grouped fight history with per-year subtotals;
  - "Canceled Fights" with the reason.
- Fan ratings of events and fights ("7.04/10 from 771 ratings") are a strong social signal, but they need accounts or at least anonymous voting and a backend. That conflicts with a static site unless a third-party service is used.

### Gaps
- What community pick percentages, the live scoring UI and leaderboards look like (behind sign-in; not observed).
- Whether Verdict sends push notifications (not stated anywhere I found).
- Current status of real-money Tournaments in 2026: mentioned in older release notes only, and not checked in the current app.

## Q2. How does Tapology structure events, fight cards, fighter profiles, rankings and picks, and how does its density work on mobile?

### Takeaway
Tapology's mobile web leads with the ad stack, then a sponsor, then content. A sticky ad, a bet365 sponsor banner, an "Ad-Free" upsell and a bottom anchor ad all appear before or around the first content. Under that, the information architecture is clear and very broad: an icon nav (Schedule, Rankings, Forum, News, Search, More), a swipeable carousel of headline fights across UFC and regional promotions with an "ENTER PREDICTION" button on each, and algorithmic rankings with movement arrows and deep regional rankings (including "Australia & NZ"). Most of the site could not be observed because Cloudflare blocked it.

### Cited Findings

**Homepage at 390 px (observed)**
- **Top of page:** a top ad slot with a close X, then the TAPOLOGY wordmark, a "devices" icon and "TAP IN" (sign-in). Below that sits a row of six outline icons in red/orange with labels: SCHEDULE, RANKINGS, FORUM, NEWS, SEARCH, MORE. Then a full-width search box with a thick red border.
- **Sponsor:** a "bet365 Official Sports Betting Partner of Tapology" banner with "21+ | Gambling problem? Call or TEXT 1-800-GAMBLER".
- **Lead content:** a fight carousel with ◀ ▶ arrows. Each slide shows the event name, date and time in ET, broadcaster (Paramount+, UFC Fight Pass, Internet PPV), "MAIN EVENT" or title label, two photos and a grey "vs. ENTER PREDICTION" button between them.
- **Carousel order:** CFFC 162 (Fri 12.04.2026), UFC Fight Night (Sat 12.05.2026), OKTAGON 99, which looks chronological across promotions.
- Source: [Tapology](https://www.tapology.com/) (`tapology-home-390.png`)
- **Further down:** an ad, then a large purple "AD-FREE TAPOLOGY — Focus on the fights, not the advertising" upsell ("Plans from $2.99/month": No banner ads, No pop-ups or videos, Supports Tapology). Then a "UFC Rankings" module showing a ranking-change story ("Ikram Aliskerov Up 1 Spot at 185 lbs"), the fight that caused it (photos, a green "WIN" tag, "Decision · Unanimous"), a five-row slice of the Middleweight rankings with the changed row highlighted and ▲1/▼1 arrows, and division shortcuts by weight in pounds (125 · 135 · 145 ... 265; women 115 · 125 · 135).
- **Last on the page:** a "TAPOLOGY MMA FEED" with tabs All / Picks / Rankings / Forum. — [Tapology](https://www.tapology.com/) (crop of the full-page capture)
- **Ad clutter:** at 390 px, several ad slots with close buttons were visible at once (top, inline and a bottom anchor), and the first fight content started about 420 px down the first 844 px screen. — (`tapology-home-390.png`)

**Rankings at 390 px (observed)**
- **Route and categories:** /rankings redirects to /rankings/ufc. "Ranking Categories: UFC • Regional • Fan Voted".
- **Method note:** "These rankings use Tapology's proprietary UFC scoring system. No fan votes or opinions are included."
- **Layout:** the top 6 per division, with champion marker, ▲/▼ movement and a "View Division (53)" link.
- **Regional rankings:** super-regions (Asia Pacific, South America, Eurasia, Europe, Mid E. & Africa, North America), then sub-regions down to US states and Brazilian regions, including "Australia & NZ".
- **Above the fold:** the first screen is ads, the bet365 banner, a breadcrumb, the title and an Ad-Free card. No ranking is visible on the first screen. — [Tapology rankings](https://www.tapology.com/rankings/ufc) (`tapology-rankings-390.png`)

**Picks (second-hand)**
- Tapology's prediction leaderboard "keeps track of the Tapology users with the most accurate picks, aggregated across the most recent 10 events", with per-promotion leaderboards (URL pattern `/promotion-predictions-leaderboards/{id}`). — [Tapology leaderboard](https://Tapology.Com/promotion-predictions-leaderboards/2484)
- Community pick'em groups also run in the Tapology forum, some sponsor-backed with freeplay bonus prizes. — [Tapology forum](https://www.tapology.com/forum/threads/51101)

**Fighter records and spoilers (second-hand)**
- Tapology keeps a "Record Ineligible MMA" category of fights that are left out of the pro record, unlike Sherdog. — [Sherdog forum](https://cdn1-www-forums.sherdog.com/threads/sherdog-vs-tapology-whats-the-correct-fighter-database-to-follow.4262817/post-169613355)
- A third-party "spoiler-free Tapology" userscript hides results on fighter pages, which suggests some users want spoiler protection that Tapology does not offer natively. — [userscript listing](https://awesome.ecosyste.ms/projects/github.com%2Fdeepfriedmind%2Fspoiler-free-tapology-userscript)

**Monetisation (observed and second-hand)**
- Observed: bet365 sponsorship, display ads and an ad-free subscription from $2.99/month. — [Tapology](https://www.tapology.com/)
- Second-hand: the UFC bought a site-wide banner on Tapology, shown even on pages about other promotions. — via search summary of [essentiallysports](https://www.essentiallysports.com/ufc-mma-news-ufc-makes-smart-advertising-move-to-extend-its-lead-under-paramount/) (article not opened; treat with caution)

### Inferences
- Tapology's density works because of strong labelling: event, date and time with timezone, broadcaster and bout label on every card, plus movement arrows and highlighted rows in rankings.
- It fails on mobile because of the advertising and sponsor stack, which pushes content below the fold, and because of US-centric conventions (ET times, weights in pounds, a US gambling helpline). An Australian user has to convert every time.
- The "ranking change explained by the fight that caused it" module is an excellent pattern BEFN could copy for any rankings it shows.

### Gaps
- Tapology FightCenter schedule, event page and fighter page layouts, and all desktop views: blocked by Cloudflare (403). Not observed and not described from first-hand evidence.
- Tapology app store presence: no official Tapology app listing turned up in search.
- Live-event experience on Tapology (live results cadence, tap-to-follow): not verified.

## Q3. How do they prioritise UFC versus other promotions?

### Takeaway
Both platforms are UFC-first, but in different ways. Verdict is close to a UFC product with a thin layer of PFL, RIZIN and big boxing. Tapology is promotion-agnostic in its data but UFC-first in its modules, and it shows regional promotions on the homepage.

### Cited Findings

**Verdict events index (counted, observed)**
- Of 12 upcoming events: 8 UFC (5 UFN, 3 PPV, including UFN Sydney on 6 Feb 2027), 1 PFL, 1 RIZIN, and 2 boxing ("Finally" Fury vs Joshua; MVP Christmas Eve).
- Of 10 past events: 6 UFC, 1 PFL, 1 RIZIN, 2 boxing or other (Bad Blood, Mexico vs The World).
- No ONE Championship or Oktagon events are listed. — [Verdict events](https://verdictmma.com/events)

**Verdict filters and gaps (observed)**
- The filter chips put UFC first and include the UFC sub-brands PPV, Fight Nights and DWCS, but there is no ONE chip. — [Verdict events](https://verdictmma.com/events)
- A power user's list says "ONE Champion Elbek Alyshov Would Be Here But Verdict Does Not Have Him", which shows the gaps in ONE coverage. — [Verdict home](https://verdictmma.com/)

**Verdict app listing (second-hand)**
- The listing claims "UFC, PFL, Bellator, ONE Championship, and others". — [App Store](https://apps.apple.com/us/app/id1080144151)
- This contradicts the web events index I observed, which had no ONE events and no ONE filter. — [Verdict events](https://verdictmma.com/events)

**Tapology (observed)**
- The homepage carousel mixes CFFC (a regional US promotion), UFC and OKTAGON in date order. — [Tapology](https://www.tapology.com/)
- The rankings default to /rankings/ufc, and the homepage rankings module is "UFC Rankings". — [Tapology rankings](https://www.tapology.com/rankings/ufc)

### Inferences
- For an Australian site, Tapology's model fits better: chronological, all promotions, regional rankings including Australia & NZ. BEFN could also borrow Verdict's lightweight promotion chips (All / UFC / PFL / ONE / ...) as a filter on its cards and results lists.

### Gaps
- Tapology FightCenter default filter (for example "Major" versus "All"): not observed because of the block.

## Q4. What do users praise or complain about?

### Takeaway
Verdict's app reviews praise a sleek, easy interface and live round scoring. Complaints are about data errors and the scoring rules. Tapology is praised as cleaner and more current than Sherdog for records. The complaints I could find were generic mobile-ad complaints across MMA databases rather than Tapology-specific threads.

### Cited Findings

**Verdict app reviews (second-hand)**
- "The user interface of this app is incredibly easy to use yet sleek and intelligent." (2018) — [App Store](https://apps.apple.com/us/app/id1080144151)
- "Great app, but needs a few fixes" (2020): the reviewer wants to pick old fights and to edit a round score after entering it. — [App Store](https://apps.apple.com/us/app/id1080144151)
- "There are a lot of bugs sometimes in a fighters record it has 0-0 or has the wrong fighters resume." (2023) — [App Store](https://apps.apple.com/us/app/id1080144151)
- A user asked for credit for a draw pick, since none is given. — search summary of App Store listings ([UK store](https://apps.apple.com/gb/app/verdict-mma/id1080144151))
- I observed a record inconsistency of my own on the Adesanya page: 24-6-0 in the header, 24–7 in the summary. — [Verdict fighter](https://verdictmma.com/fighter/israel-the-last-stylebender-adesanya)

**Tapology versus Sherdog (second-hand)**
- In a fan debate, commenters picked Tapology over Sherdog for a cleaner interface and more up-to-date records. This was a social comment section, not representative. — [EssentiallySports](https://www.essentiallysports.com/ufc-mma-news-ufc-fans-make-clear-choice-as-mma-influencer-sparks-sherdog-vs-tapology-debate)
- A Sherdog forum user said they quit Sherdog because mobile pop-up ads that are hard to close appear "right next to the scrolling finger". This is a comparable complaint about the category, not about Tapology. — [Sherdog forum](https://cdn1-www-forums.sherdog.com/threads/sherdog-vs-tapology-whats-the-correct-fighter-database-to-follow.4262817/post-169614080)

### Inferences
- Data accuracy and ad clutter are the two pain points across the category. A fast, ad-light, accurate static site is a real differentiator for BEFN.

### Gaps
- No r/MMA threads specifically about Verdict or Tapology UX were found with the search tool (Reddit results did not surface).
- No Tapology app reviews were found.
- The FightPicks app (App Store id1457469883) now returns 404, so it may be delisted. I found nothing further on it.
- Other picks apps that turned up in search but were not examined: Fanatics Fantasy MMA ([App Store](https://apps.apple.com/us/app/id1535780931)) and Fight Judge ([App Store](https://apps.apple.com/py/app/fight-judge/id6743016702?l=en-GB)).

## Visual design summary (observed from screenshots)

### Takeaway
Verdict looks like a modern dark sports app. Tapology looks like a white, red-accented, older reference site.

### Cited Findings
- **Verdict:**
  - Near-black background (#0e0f11-ish) with charcoal cards, white geometric sans type (Poppins-like) with heavy bold headlines ("Events 22" at about 48 px), grey secondary text, and a single mint/cyan accent used for the Sign in pill, "See all →" links and the active-nav underline.
  - Imagery: promo posters, circular headshots and country-flag tabs. Red/green is used only for odds and record movement.
  - Density is moderate on mobile, where card tiles have generous padding, and the desktop layout is a two-column grid. — (`verdict-home-1280.png`, `verdict-events-1280.png`, `verdict-event-390.png`)
- **Tapology:**
  - White page, black condensed TAPOLOGY wordmark, red/orange outline icons and red link text, a gold/brown section label ("MAIN EVENT", "MIDDLEWEIGHT RANKINGS"), grey "vs." blocks and photo cards with thin borders.
  - The ad units and the purple Ad-Free card clash with the palette. — (`tapology-home-390.png`, `tapology-rankings-390.png`)

### Inferences
- These are reference points only. Under BEFN's own DIRECTION.md, Verdict's dark full-page theme and Tapology's red-link style should not be copied wholesale. What can be borrowed is the information patterns: method strips, scorecards, movement arrows, year-grouped history and Main/Prelims chips.

### Gaps
- Exact fonts and hex values were not extracted from the CSS; the descriptions above are from screenshots.
