# Picks, round scoring and fan ratings: options for BEFN (decision 6 plan)

Written 1 Dec 2026 for the owner's decision 6 ("plan it now"), using the signed-in Verdict notes (`verdict_signed_in.md`). **Nothing here is decided.** Prices are list prices found on 1 Dec 2026 and must be checked again before approval. No paid service, and no new account on any service, is used without the owner's say-so (AGENTS.md). This is not legal advice.

## The short answer
**Start with fan ratings only, without reader accounts, as a one-event trial on a free hosted database. Keep picks for a second step with passwordless sign-in, winner only, no prizes and no odds. Leave round scoring out unless the owner reverses decision 4.**

- Ratings are the cheapest piece (one 1–10 number, an average and a count), carry the least abuse risk, and are what Verdict shows every signed-out visitor.
- Round scoring is Verdict's signature, but decision 4 ("Live event page: automated only… no BEFN round scoring") rules it out today. It is also the piece most exposed to brigading and live load.

## What BEFN has today
- A static site on Render, built from `main`, with no server, no database and no reader accounts. The privacy policy says so: "BEFN does not currently offer public account registration".
- One precedent for a server: the Threads review demo, a free Render Node service in Singapore that keeps sessions in memory (`threads-review/`). Its README notes that cold starts and redeploys drop logins.
- OneSignal web push is prepared for event alerts (decision 5) but sends nothing yet (`docs/mobile-app.md`).
- **The 29 Nov odds rule:** predictions may blend betting-market prices, but "the market's own number is never shown" (`docs/ufc-fight-predictions.md`).

## What Verdict does, in one paragraph
Verdict asks for an account for picks, scoring, ratings and leagues. A pick is winner plus method plus round, priced in XP before you commit and weighted by likelihood, with a per-card XP boost; picks lock per segment (the UFC Riyadh main card locks at 5:00 am AEDT on 6 Dec). Fans score rounds 10-10 to 10-7 and get a bonus for scoring within 10 minutes; the public "Verdict Scorecard" is the mean per round (46,257 cards on one title fight), and every fan's card is public. Ratings are a 1–10 mean with a count and histogram, visible to all. Leagues are free and member-run, and prizes are whatever the owner writes. Alongside the free game, Verdict runs paid "Tournaments" gated by age (21+ for paid contests) and region, with deposit limits and identity-checked withdrawals, and shows betting lines on fight pages.

## Options

| | A. Nothing new | B. Anonymous ratings | C. Passwordless accounts | D. Hosted widget |
|---|---|---|---|---|
| **What readers get** | Ratings and picks stay on other sites | Rate an event or fight 1–10; see the mean, count and histogram | B, plus winner-only picks with a personal record; round scoring only if decision 4 changes | Generic polls inside BEFN pages |
| **Reader accounts** | None | None (one anonymous device token) | Email magic link; no passwords | The widget vendor's |
| **Server** | None | None of our own: the static page calls a hosted database with row-level rules | Same as B; no BEFN server | Vendor's |
| **Database** | None | Hosted Postgres (Supabase, Sydney region) | Same project as B | Vendor's |
| **Abuse controls** | n/a | Cloudflare Turnstile (free, no puzzle for most people), one vote per device per item, per-IP rate limit in a database function, numbers hidden until 20 votes | B, plus one account per email, picks locked at segment start, display names reviewed or not shown | Vendor's, usually weak |
| **Moderation** | None | None needed: numbers only, no text | Only if display names or league names are shown; recommended: no free text | Vendor's |
| **Privacy and data-deletion pages** | No change | Update: an anonymous device token and a salted IP hash kept for rate limiting (30 days), no names | Rewrite section 1 (accounts now exist), add email, retention, account deletion from the site plus the existing request route, and a minimum age (16+ suggested) | Disclose the vendor, its cookies and tracking |
| **Monthly cost (check before approval)** | $0 | $0 on Supabase Free; the free project pauses after a week with no activity, and Pro is US$25 a month | $0 on Free at BEFN's scale (50,000 monthly active users); email needs a sender (Resend's free tier, or similar); US$25 on Supabase Pro once it matters | Free with vendor branding and ads; paid plans vary |
| **Effort** | None | About 3 PRs: database and rules; rating control on fight and event pages; privacy update and QA | About 6–8 PRs on top of B: sign-in, picks UI and lock times, results scoring job, "your record", deletion, QA | 1 PR, but it does not match DIRECTION.md and sends reader data to a third party |
| **Main risk** | Readers go to Verdict for this | Vote stuffing by a determined person; the free project pausing between cards | Personal data now held; email deliverability; support load | Look, privacy and ads not under BEFN's control |

### Why not a Render server and database?
Render's free web service sleeps after 15 minutes idle and takes about a minute to wake, and its free Postgres expires after 30 days. An always-on setup would be a paid Starter web service (about US$7 a month) plus a paid Postgres, and BEFN would then own patching, sessions, rate limits and backups itself. A hosted database with row-level rules gives the static site the same result with nothing for BEFN to run. The Threads demo shows the Render route works, and also shows its weak spot: sessions held in memory are lost on every restart.

### Why Supabase in the table, and what else would do
It offers Postgres with row-level security, built-in email magic-link sign-in, a Sydney region, and a free tier covering 50,000 monthly active users, all reachable straight from a static page with a public key. Alternatives of the same shape: Cloudflare D1 behind a Worker (free tier, but BEFN would write the Worker), or Firebase (Google's terms and data location). Picking one is the owner's call; any of them means a new account the owner must create, and AGENTS.md's "no paid service without approval" covers the step from Free to Pro.

## How each piece would work on BEFN

### Fan ratings (option B)
- **Where:** a "Rate this fight" row on each finished fight in the result rows, and "Rate this event" on the event results summary (quick win 4). It opens after the result is posted, not before, so no one rates an unseen fight.
- **Shown:** the mean to one decimal, the count, and a 10-bar histogram, using DIRECTION.md's existing tokens. Hidden until at least 20 ratings, so two votes never read as "BEFN readers say 10/10".
- **Stored:** item id, score, device token, time, and a salted IP hash (dropped after 30 days). No names or emails.
- **Abuse:** Turnstile on the first rating per session; one rating per device per item (a later rating replaces the earlier one); at most 30 ratings per IP hash per hour; a nightly job flags bursts (many ratings from one IP hash in a minute) and leaves them out of the average. As Verdict does (779 ratings counted, 771 averaged), the page shows the count actually used.
- **Trial:** one numbered UFC card, owner watching. Kill switch: a flag in `data/` hides the control without a deploy of new code.

### Picks (option C, second step)
- **Winner only.** No method or round, no XP pricing, no boosts. That keeps scoring simple ("8 of 13") and avoids looking like a betting slip.
- **Lock** at the official start of each card segment, Australian time (from the same card data as quick win 2), shown as "Picks close 5:00 am Sun 6 Dec AEDT".
- **Crowd split shown only after you pick, or after the lock**, never beside odds. The BEFN model estimate may appear on the same page only as the existing blended estimate; the market's own number is never shown (29 Nov rule).
- **Your record:** picks correct per card and over the year. No public leaderboard of names to start with; if one is added later, display names are chosen from a fixed list or reviewed, because free-text names need moderation.
- **No prizes and no paid entry, ever, without a separate legal check** (see Risks).

### Round scoring (not recommended now)
It would contradict decision 4. If the owner reopens it: a 10-10 to 10-7 screen per round, open from the round's end until the fight ends, shown only as a crowd mean with the count, beside the official judges' cards once they are published (quick win 1 already plans to show the judges' totals). The live write load is small for a site BEFN's size (1,000 fans × 5 rounds × 13 fights is 65,000 writes a card), but it needs a live "round ended" signal BEFN's feeds do not give today. Without one, scoring windows would be guesses.

## Risks
- **Gambling advertising and odds.** The Interactive Gambling Act 2001 bans advertising prohibited interactive gambling services, and ACMA had Polymarket blocked in Australia in August 2025. BEFN must not link to, embed or brand Polymarket, offshore books or paid contests next to picks or ratings. Showing a market's own odds is already ruled out by the 29 Nov rule; keep it that way on any picks page, so the picks game never reads as a betting product. State laws also restrict gambling inducements.
- **Prizes.** A free-to-enter, skill-based tipping competition with prizes is normally a trade promotion rather than gambling. Rules differ by state, and any chance element (a draw to break ties) can need permits in some states. Paid entry with a prize pool is wagering and needs a licence. Recommendation: no prizes. If the owner later wants them, get advice first.
- **Personal data.** Option C holds emails, so BEFN would carry duties under the Privacy Act and the app stores' account-deletion rules (the Capacitor app), whether or not the small-business exemption applies. That means self-serve deletion, a clear retention period, and keeping data in the Sydney region.
- **Moderation load.** Every free-text field (names, league names, comments) needs someone to review it. The recommended options have none.
- **Credibility.** A crowd number from a few hundred anonymous votes can be gamed. Show the count, hide small samples, and label it "BEFN readers" rather than "fans".
- **Vendor lock-in and pausing.** A free project pauses after a week without activity, so a quiet fortnight could leave the rating control broken. Either a weekly keep-alive (a read from an existing GitHub Actions job) or Pro at US$25 a month.

## Changes to BEFN pages and docs, if B goes ahead
- `privacy.html` §1, §4, §6, §7: add the device token, the salted IP hash with 30-day retention, the hosting vendor and region, and Turnstile.
- `data-deletion.html`: add "clear my ratings" (delete by device token from the site) beside the existing request route.
- `terms.html`: a short "ratings and picks" clause (no prizes; BEFN may remove ratings that look automated).
- `docs/design/DECISIONS.md`: a line for whatever the owner decides.
- For C, also a sign-in page, an account page with "delete my account", and the minimum-age statement.

## What the owner would need to approve, in order
1. Which option, if any (A, B, B then C, D).
2. For B or C: creating a free account on the chosen database service (the owner creates it; keys go into Render and GitHub secrets, never into the repo), and the Cloudflare Turnstile site key.
3. The privacy, data-deletion and terms wording before anything goes live.
4. Later: Free to Pro (US$25 a month) only if a trial shows it is needed.

## Still to see on 6 Dec (UFC Riyadh, prelims 2:00 am, main card 5:00 am AEDT)
Verdict's live scoring screen, whether its crowd card updates during a round, its pick locks per segment, and which pushes fire when. None of these changes the recommendation above, but the live scoring screen would shape any round-scoring design if decision 4 changes.

## Sources
- `research_notes/MMA platform UX review/verdict_signed_in.md` and `verdict_tapology.md` (Verdict, observed 30 Nov and 1 Dec 2026).
- Render free tier: [render.com/docs/free](https://render.com/docs/free); pricing [render.com/pricing](https://render.com/pricing) (Starter figure from a third-party calculator, [makerkit.dev](https://makerkit.dev/pricing-calculator/render); confirm on Render).
- Supabase plans: [supabase.com/pricing](https://supabase.com/pricing), [billing docs](https://supabase.com/docs/guides/platform/billing-on-supabase.md).
- ACMA, Polymarket blocked (Aug 2025): [acma.gov.au](https://www.acma.gov.au/articles/2025-08/latest-illegal-online-gambling-websites-blocked).
- BEFN: `docs/design/DECISIONS.md` (seven decisions, 1 Dec; market odds, 29 Nov), `docs/ufc-fight-predictions.md`, `privacy.html`, `data-deletion.html`, `threads-review/README.md`, `docs/mobile-app.md`.
