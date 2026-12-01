# Handover: Verdict signed-in research (for a Claude Code chat with Chrome)

Written 1 Dec 2026. Read this first, then `CLAUDE.md` and `AGENTS.md`.

## Why this exists
The owner chose decision 6 of the MMA site review: **"Picks, round scoring and fan ratings: plan it now"** — a written
plan with options and costs for the owner, before any build (`docs/design/DECISIONS.md`, entry "MMA platform review: the
owner's seven decisions"). The review could not see Verdict's interactive features because they are behind sign-in. The
owner is **signed in to Verdict in Chrome on their Mac** and wants a chat that can use Chrome (Claude in Chrome) to look
at those features. The previous chat could attach the Mac's `befn-qa` folder but its sandbox could not open or capture
Chrome.

## Where things are
- Branch `claude/mma-website-ui-research-fwbgh6`, draft PR #663 (research only; never merged without the owner's "Merge N").
- Full report: `reports/MMA platform UX review.md`. Verdict signed-out teardown: `research_notes/MMA platform UX review/verdict_tapology.md`
  and screenshots `research_notes/MMA platform UX review/screenshots/verdict-*.png`.
- Already known (signed out): Verdict has Event / Fights / Picks tabs; the Picks tab says "Sign in to make your picks…
  climb the event leaderboard"; fan ratings like "Event Rating 7.04/10 (771 ratings)"; media-run leagues (The MMA Hour
  ~12k members); App Store lists Premium (US$1.99/mo, $19.99/yr: dark mode, badge, fewer ads) and Pro ($49.99/yr); older
  release notes mention real-money "Tournaments"; Polymarket branding on event pages.

## What to capture (signed in)
Use the UFC Riyadh card (Adesanya vs Magomedov, `https://verdictmma.com/event/ufc-ufn-adesanya-vs-magomedov`) and a
completed card (UFC 334, `https://verdictmma.com/event/1970`). The event is **Sun 6 Dec 2026: prelims 2:00 AM, main card
5:00 AM AEDT** (official UFC.com times) — live round scoring can only be seen while it runs.
1. **Picks:** how a pick is made (winner only, or method/round too), lock time, scoring rules, whether community pick %
   shows before or after picking, editing a pick.
2. **Round scoring:** the live scoring screen, how a round is scored and submitted, whether it can be changed, how the
   crowd's card is shown against the judges'.
3. **Leaderboards and leagues:** event leaderboard, one public league (e.g. The MMA Hour), what a league owner can set,
   how many people, prizes if any.
4. **Fan ratings:** rating a fight/event, whether ratings are visible without rating, how they aggregate.
5. **Notifications:** what Verdict sends (web and settings page) and when.
6. **Accounts and money:** sign-in methods offered, profile contents, what Premium/Pro unlock, whether real-money
   Tournaments or betting links (Polymarket) appear signed in, and any age/location gating.
7. **Moderation and abuse controls:** reporting, blocking, rate limits, anything visible.

## Rules for this session
- **Read only.** Do not make or change picks, submit scores, rate, post, vote, join or create leagues, follow anyone,
  change settings, buy anything or enter any money feature. If seeing a screen needs one of those actions, describe what
  is visible before it and ask the owner whether to proceed.
- **Privacy.** The owner's account, email, profile details and other users' names or posts are not research data: do not
  copy them into notes or screenshots that go into the repo (crop or blur, or describe instead). Never send the owner's
  details to any other service.
- Follow the Chrome skill (`anthropic-skills:chrome-browser`): work in a new tab, do not touch the owner's other tabs.
- Separate observed facts from second-hand claims, as in the existing notes.

## Output
1. `research_notes/MMA platform UX review/verdict_signed_in.md` — findings per item above, observed vs not observed.
2. Screenshots (owner's details removed) in `research_notes/MMA platform UX review/screenshots/verdict-signedin-*.png`.
3. Then the decision 6 deliverable: `research_notes/MMA platform UX review/picks-and-ratings-plan.md` — options for BEFN
   (e.g. no accounts / anonymous ratings / passwordless accounts / a hosted service), what each needs on a static Render
   site (server, database, auth, moderation, abuse controls, privacy policy and `data-deletion.html` changes), rough
   monthly costs and effort, risks (Australian gambling-advertising rules if any odds or prizes appear; BEFN's 29 Nov rule
   never to show a market's own odds), and a recommendation. AGENTS.md budget rules apply: no paid service without the
   owner's approval.
4. Commit to `claude/mma-website-ui-research-fwbgh6`, push, and tell the owner what was seen and what still needs the
   live event. Record nothing as a decision until the owner decides; then add a line to `docs/design/DECISIONS.md`.

## State of the other work (1 Dec)
Live on `main`: Watch in Australia (PR #672) and the UFC · Australians · Elsewhere switch on the Fights page (PR #673).
In progress in the previous chat as separate draft PRs: UFC first on the MMA Overview, first-screen latest result and next
fight, names-first headlines, richer result rows, event results summary, dark-card time fix, cancelled fights and source
stamps, fight history by year with former-champion belts, standardised cut-outs. Don't duplicate those.
