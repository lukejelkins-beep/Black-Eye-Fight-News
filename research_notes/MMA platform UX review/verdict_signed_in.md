# Verdict MMA signed in: picks, round scoring, leagues, ratings, notifications, money and moderation (1 Dec 2026)

Companion to `verdict_tapology.md` (signed out). Written for decision 6 ("Picks, round scoring and fan ratings: plan it now").

**Method.** The owner's own Verdict account, already signed in, in the owner's desktop Chrome (about 1320 px wide), in a new tab opened for this session, on 1 Dec 2026 about 6:30–7:15 pm AEDT. Pages: the upcoming UFC Riyadh card (Adesanya vs Magomedov, `/event/ufc-ufn-adesanya-vs-magomedov`, internal id 1998), the completed UFC 334 card (`/event/1970`), one UFC 334 fight page (Gane vs Hokit), its community scorecards, the UFC 334 event leaderboard, the Leagues page, The MMA Hour league, notification settings, account settings, the account's own profile page (structure only), and the FAQ, Help, Terms and Community Guidelines pages.

- **Read only.** No pick was made or changed, no round was scored, nothing was rated, posted, liked, followed or joined, and no setting was changed. Dialogs (add pick, edit pick, score round, rate event, create league) were opened to read them and closed with their X or Cancel button. The UFC 334 rating count was 779 before and after.
- **Privacy.** The account's username, email, picks, XP, rank, followers and settings are not recorded here. Other users' names were blurred in the page before capture (a style added in the tab, not a change on Verdict) and are not quoted. Two leftover areas were blurred afterwards: the account's own main-event pick row in the add-pick capture and the toggle column in the notification settings capture.
- **Not checked:** phone width (390 px) signed in, the iOS app, the live event (no card was running), Premium/Pro screens, and anything a paid Tournament shows.
- **Labels.** "Observed" means seen in this session. "Verdict says" means Verdict's own FAQ, Help or Terms text, which describes the product but was not seen working. "Second-hand" means app store listings or earlier notes.

Screenshots (all 1280-class desktop, owner and other users' details removed) are in `research_notes/MMA platform UX review/screenshots/verdict-signedin-*.png`.

## 1. Picks

### Takeaway
A pick is three choices in one dialog: winner, method (Decision, KO/TKO, Submission) and round. The dialog prices each pick in XP before you submit it, scaled by how unlikely it is, and lets you stake a limited "XP boost" on it. Picks stay editable until the card segment starts; the sidebar countdown for this card ends at the main card's start. No community pick percentage is shown anywhere in the pick flow, before or after picking.

### Observed
- **Where.** Event page, Picks tab: "Your picks", "N of 6 fights picked", Main Card / Prelims switch, a row per fight with "Tap to make your pick" and an "Add pick" button, and a Leaderboard button. A left-hand sidebar on every page carries the next event: a "Picks lock in 4d 09h 48m" countdown, "Main event – who you got?" with the two fighters as buttons, a progress bar ("1 of 6 main-card fights picked, 17%"), "+500 XP still up for grabs", a "Finish your card →" button and "Score live and earn bonus XP for picking early." (`verdict-signedin-add-pick-1280.png`)
- **The add-pick dialog.** "Who wins?" (two fighter tiles with records), "By" (Decision, KO/TKO, Submission), then "In round" (1–5 for a five-round fight) after a finish method is chosen, then the XP preview and "Submit pick". Before a fighter and method are chosen the preview reads "Pick a fighter and method to see your potential XP." (`verdict-signedin-add-pick-1280.png`)
- **Scoring shown before you commit.** The edit dialog of an existing pick showed a breakdown: "Fighter Correct +2430", "Fighter Correct & Fight Term Correct +4548", "Fighter Correct & Round Correct +100", and "Potential XP +7078". The numbers differ by pick, so the payout is weighted (most likely by the betting line; Verdict does not say so on the screen). An "XP boost" slider ("500 / 500 left") lets a player put extra stake on chosen picks from a per-card allowance. The account's own choice is not recorded.
- **Editing.** An existing pick opens as "Edit pick" with an "Update pick" button. On the completed UFC 334 card the same dialog showed "Picks are closed for this fight." and the button was disabled.
- **Lock time.** The countdown on 1 Dec (4d 09h 41m 12s at the moment read) works out to **6 Dec 2026, 5:00 am AEDT** (17:59:59 UTC on 5 Dec), the official main-card start. The 2:00 am prelim start therefore has its own lock; the closed-per-fight message on UFC 334 suggests locks are per fight or per segment, not per card. Not observed live.
- **After the card.** Each past pick row shows three ticks or crosses (winner, method, round) and the XP earned for that fight (zero when the winner is wrong).
- **Community pick %.** Not shown in the add-pick or edit-pick dialog, on the Picks tab, or on a completed card. Not observed anywhere.

### Verdict says
- "Make a pick on every fight before the event starts… completely free to play." XP comes from "making picks, scoring rounds, and engaging with the community"; belts run from white belt upwards. (FAQ)
- The profile shows "Next belt" as XP earned out of an XP target.

## 2. Round scoring

### Takeaway
Fans score each round 10-10 to 10-7 on a single screen, get a 100 XP bonus for scoring within 10 minutes of the round ending, and their scores feed a public "Verdict Scorecard": the average score per round across everyone (46,257 scorecards on Gane vs Hokit). Every individual fan card is public, round by round. The judges' cards sit on the event's Fights tab, not beside the crowd card.

### Observed
- **Fight page.** Hero (fighters, records, rank, title-fight label, date, method and round), a "Rate this fight" button, then Scorecards and Stats tabs. Scorecards holds "My Scorecard" (a blank R1–R5 grid and a "Tap to Score Round 1" button) and "Verdict Scorecard". (`verdict-signedin-fight-scorecards-1280.png`)
- **Verdict Scorecard.** Average per round to two decimals, with a total: Gane 9.46, 9.13, 9.07, 9.89, 9.86 = 47.42; Hokit 9.53, 9.86, 9.92, 9.10, 9.13 = 47.54, from "46,257 scorecards". The crowd had Hokit ahead; the official result was a Gane decision. A "Community Scorecards" link opens the individual cards.
- **Scoring screen** (`/score/event/{event}/fight/{n}/round/{r}`): R1–R5 tabs, both fighters, a column of 10 / 9 / 8 / 7 for each, 10-9 to the first fighter preselected, "Tip: Earn an XP bonus when scoring promptly after the round ends.", Cancel and "Submit R1". An info button explains 10-10, 10-9, 10-8 and 10-7, says "Score the round as you normally would. We'll deduct the points for you." for point deductions, and "You'll earn a bonus of 100xp if you score a round within 10 minutes of it ending." (`verdict-signedin-score-round-1280.png`)
- **Scoring after the fight is allowed.** The scoring screen opened on a fight that finished on 15 Nov. Whether a late score counts toward the Verdict Scorecard was not tested.
- **Community Scorecards page.** A header with both fighters and the crowd totals (47.42 vs 47.54, "PAST", "R5"), Community and Friends tabs, then one card per fan: name, badge, their result ("48-47 Gane", "48-48 Draw", "10-9 Hokit"), and the full R1–R5 grid. **Partial cards are published**: one fan had scored only round 4, another only rounds 1–3. (`verdict-signedin-community-scorecards-1280.png`)
- **Changing a score.** The tabbed screen suggests any round can be reopened, but no score was submitted, so whether a submitted round can be changed was not tested. A 2020 App Store review asked to be able to edit a round score (second-hand), so at that time it could not be.
- **Judges against the crowd.** On the event's Fights tab, decision rows show the three judges' totals inline (for example "DRAW 28-28 29-27 28-28"). The fight page's Scorecards tab shows only the account's card and the crowd's. No screen put judges' rounds and crowd rounds side by side.

### Verdict says
- The Global Scorecard "is the average of all scores submitted by the Verdict community for a fight, shown round-by-round in real time", and it is "cited by athletes and broadcasters". (FAQ)

### Not observed (needs the live event, 6 Dec, prelims 2:00 am and main card 5:00 am AEDT)
- The live scoring screen during a running round: whether it opens automatically when a round ends, how the 10-minute bonus window is shown, and whether the Verdict Scorecard updates in real time.
- The "Round scoring" push ("when a round of a live fight has been scored").

## 3. Leaderboards and leagues

### Takeaway
Every card has a global leaderboard by XP with a "your position" card and a Friends tab. Leagues are free groups with a public or private switch; a league ranks members by League Points per event and over a season, with XP as the tie-breaker. Prizes are whatever the league owner writes in the description (a signed book, a Coogi sweater, a "care package"); Verdict itself offers none in the free game.

### Observed
- **Event leaderboard** (`/leaderboards/event/{id}`): Global and Friends tabs; a "Your position" card ("You rank #… of 23.6k in this leaderboard"); then rank, avatar, name, a PRO badge where held, "Placement in the top 10%!" and XP. UFC 334's top ten ran from 29k to 27.7k XP; "Load more" pages on. Before the card (UFC Riyadh) it reads "Leaderboard is empty. No scores have been submitted for this event yet. Check back after the fights." (`verdict-signedin-leaderboard-ufc334-1280.png`)
- **Leagues page.** "Create league", a league search, and official leagues with member counts: The MMA Hour Verdict League 12k, Funky Farms League 3.8k ("1st place … wins a signed copy of my book"), Super Fan Bowl 2.8k ("Top Prize: Coogi Sweater"), Full Reptile Fantasy League 2.2k, Verdict OGs 1.5k, Anik & Florian Podcast 1.3k, Represent MMA 796 ("Winner receives an exclusive care package"), MMA Island 638, r/UFC Predictions League 555, Let's Fight 509.
- **A league page** (The MMA Hour): logo, OFFICIAL badge, "12k Members", "President · [handle]", a "Public" tag, "Join This League", links to Leaderboard ("Event & season rankings") and Members, and the top five standings in LP. (`verdict-signedin-league-mmahour-1280.png`)
- **League leaderboard** (`/league/{slug}/rankings`, page title "Season 8 — Rankings"): Event and Season views. Season standings were led by 236 LP (47.8k XP). The Event view defaulted to "UFN217 • Jan 15, 2023", where the top ten all had 23 LP and were split by XP. That looks like a stale default rather than the latest card.
- **What a league owner sets** (Create league dialog): name (at least 4 characters), description ("You can include rules or prize information"), link ("To your website, Twitter, Discord, or more"), image URL (a square logo), and a "Public league: searchable and joinable by all Verdict players" switch, on by default. "You can update any of these in League Settings afterwards." No member cap, scoring options or entry fee were offered. (`verdict-signedin-create-league-1280.png`)
- **How many people.** No cap shown; the largest league has 12k members.

### Not observed
- League Settings after creation, how private leagues invite people, and how LP is awarded per event (probably by finishing position inside the league, since the top ten of one event all had 23 LP).

## 4. Fan ratings

### Takeaway
Fans rate events, fights and pre-event "hype" from 1 to 10. Averages, counts and the distribution are public to everyone, signed in or not, and you do not have to rate first to see them.

### Observed
- **Event tab** (UFC 334): a 1–10 histogram beside "Event Rating ★ 7.04/10 (771 ratings)", a second slide for "Hype Rating 8.35/10 (541 ratings)", a "Rate, Review, Add to List" bar, counters (779 Ratings, 44 Reviews, 65 Lists), and a "Fight Rating" grid (Gane vs Hokit 9.12/10 from 1.7k ratings, down to 4.06/10 from 442). (`verdict-signedin-event-rating-1280.png`)
- **The rating dialog**: "Event rating · Rate this event", a large score, ten stars, "Write a Review", "Add to List", and "Done". It opened at 5.0/10. Whether that is a default or a saved earlier rating could not be told without changing it, so it was closed with X. (`verdict-signedin-rate-event-1280.png`)
- **Fight page**: a full-width "Rate this fight" button above the Scorecards and Stats tabs.
- **Aggregation**: an arithmetic mean to two decimals, with the count shown. The event's "779 Ratings" counter and the "771 ratings" behind the 7.04 differ by 8, so a few ratings are left out of the average (perhaps removed or flagged). Not explained on the page.
- **Visibility**: averages and counts were visible signed out in the 30 Nov review and are visible signed in without rating.

## 5. Notifications

### Takeaway
Verdict sends push and email, set per type on one settings page that "saves automatically". About 24 push/email types plus six email-only ones, including retention email ("dark week check-ins", "win-back nudges").

### Observed
- **Bell menu** (web): "Mark all as read", a settings gear, and a list. Visible types: a followed user "shared a new post", "UFN is starting soon", "Final results are in for Bad Blood" and "Final results are in for UFN294 Prelims". The badge read 99+.
- **Notification settings** (`/notifications/settings`; `verdict-signedin-notification-settings-1280.png`), each with Push and Email switches unless noted:
  - **Your activity:** pick results (final placement), pick changes ("fighter removed, reschedule"), picks reminders ("when picks aren't filled before an event locks").
  - **Social:** new followers; posts from people you follow.
  - **Messages:** direct messages.
  - **Fight forum:** replies, likes and comment likes (likes "aggregated over an hour"), replies to comments.
  - **Reviews:** likes and comments on reviews and "event takes".
  - **Lists:** comments, replies, likes, milestones.
  - **Events:** "Round scoring: push when a round of a live fight has been scored", events starting soon ("an event you're watching"), event final results.
  - **News:** breaking news "from our newsroom".
  - **Email only:** picks reminders before a card, card recaps ("your results and standing the day after"), dark-week check-ins ("at most twice a month"), monthly rank reveal ("P4P Rankings, and the badge you earned"), win-back nudges ("at most three, then we stop"), marketing.

### Not observed
- When each push actually fires during an event (needs the live card).

## 6. Accounts and money

### Takeaway
On the web, the account is a username, an email, a bio and a country flag. No Premium or Pro offer, betting link or Polymarket branding appeared anywhere signed in. Paid "Verdict Tournaments" are still part of Verdict, gated by age and region taken from the account, with deposit limits and identity-checked withdrawals. They are not offered on the web pages seen, which suggests they live in the app.

### Observed
- **Account menu:** View Profile, Settings, Sign out.
- **Settings:** Account (Username, Email, "Update Profile: tap to update your bio and country flag", Notification Settings); Support (Send Suggestion, How to Score, Walkthrough, Help, FAQ, Terms of Service, Privacy Policy); Sign out. No password, linked sign-in, subscription, date of birth, region or delete-account item on the web settings page.
- **Profile** (structure only): avatar, belt progress ("Next Belt", XP of target), followers and following, Edit Profile, Share profile; tabs Picks, Posts, Scorecards, Lists, Ratings; Trophies (with editable featured trophies); a Career block (career accuracy %, picks made, perfect picks); and "Events entered", where each card segment (main card and prelims separately) shows a percentile placement ("Top N%" or "Bottom N%") and picks correct out of picks made.
- **Premium and Pro:** not offered on the web. `/pro`, `/premium`, `/upgrade` and `/subscribe` return 404. A "PRO" badge shows next to some users' names (leaderboards, lists, comments).
- **Betting and Polymarket:** none on the signed-in upcoming event page (no "Polymarket", "Tournament", sportsbook name, "21+" or gambling text, and no external links). The fight page carries a "Betting Line Movement" box with American odds (Gane −225, Hokit +185), and event fight tiles show odds with movement arrows, as signed out. The Polymarket branding seen on 30 Nov was inside UFC 334's hero image, not a link.
- **Sign-in methods:** not seen. The account was already signed in, and signing out to look was out of scope.
- **Ads:** display ads showed while signed in: a "Continue to download" browser-extension ad above the fight list and a tabloid-style native ad ("A Young Woman Burst into Tears…").

### Verdict says
- "Tournaments are paid pick'em contests for an event… compete against other entrants for the prize pool. You must be of legal age in your region to participate." They are "skill-based pick'em contests offered only where permitted"; eligibility "is checked from the region and date of birth on your account". Tournaments can cover a full card, the main card only, or main and co-main. A Tournament that does not fill is "discontinued" and entry fees are returned. (FAQ)
- "Responsible Gaming tools" set deposit, entry-fee, entry and timeout limits ("SafePlay page"); withdrawals are "subject to identity verification". (FAQ)
- The Help form's reasons include "Tournaments – Issue with withdrawal". (Help)
- The supported regions are not listed: "available in the regions where we are licensed to operate skill-based contests". (FAQ)
- Terms: on creating an account "you guarantee that you are above the age of 18". The terms page footer: "Must be 21+ to participate in paid contests." (Terms)

### Second-hand (30 Nov notes)
- App Store: Premium US$1.99/month or $19.99/year (dark mode, profile badge, fewer ads); Pro $49.99/year. Not confirmed on the web.

## 7. Moderation and abuse controls

### Takeaway
Visible controls are light: a "More options" menu on each forum comment, a written community guideline, and a help form. No report or block screen was seen, and no rate limit, captcha or posting limit was visible in normal use.

### Observed
- **Fight forum post page:** like/dislike counts, Share, an "Add a comment" box, Top / Newest sort, and on each comment Reply plus a "More options" (⋮) button. Clicking it three times opened nothing visible, so its contents (report, block, mute) were not seen. Not retried further.
- **Feed cards** on the homepage have Like, Dislike, Comment and Share only; no menu.
- **Leaderboards and community scorecards** show every username and every individual card publicly, including partial cards.

### Verdict says
- Community Guidelines: "Be passionate but don't be ill-intended"; no tolerance of cyberbullying, hate speech or prohibited content. (Community Guidelines, FAQ)
- "Use the report option on the post, or reach out via the Help page if you need to escalate." (FAQ)
- Wrong fighter data is reported through the Help form ("Fighter – Data Incorrect"). (FAQ)

### Not observed
- The report and block dialogs, any rate limits, and how the 8 excluded event ratings (779 counted, 771 averaged) were removed.

## What this means for BEFN (inferences, not decisions)
- **The crowd scorecard is the feature with a public face.** "46,257 scorecards, crowd had Hokit" is the number Verdict says broadcasters quote. It needs a server, a write per round per fan, and an aggregate, but no picks economy.
- **Verdict's pick game is an XP economy** (odds-weighted payouts, boosts, belts, streak and win-back emails). Copying it means building and tuning that economy and answering for it if prizes ever join.
- **Ratings are the simplest piece.** One 1–10 number per event or fight, an average and a count, visible to all.
- **Verdict shows odds next to picks and has paid contests with age and region checks.** Under BEFN's 29 Nov rule (never show a market's own number) and Australian gambling-advertising rules, none of that transfers.

## What still needs the live event (Sun 6 Dec 2026, prelims 2:00 am, main card 5:00 am AEDT)
1. The scoring screen while a round is running and just after it ends, and how the 10-minute bonus is shown.
2. Whether the Verdict Scorecard updates live, and how fast.
3. Whether picks lock at 2:00 am for prelims and 5:00 am for the main card, or per fight at walk-out.
4. Which pushes arrive and when (round scored, event starting, results).
5. Whether a submitted round can be changed (needs scoring a round, which needs the owner's go-ahead).
6. The 390 px phone layout of all of the above.
