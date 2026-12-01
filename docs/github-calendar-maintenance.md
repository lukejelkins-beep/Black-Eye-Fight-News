# GitHub-hosted editorial calendar maintenance

## Scheduled workflows

- \`.github/workflows/refresh-upcoming-cards.yml\`: every three hours, checks primary sources for existing boxing and MMA event entries, verifies event access and reports changed source pages. Adds new named **boxing** pairings only when the schedule/source and exact existing main-event identity agree. UFC/PFL event/bout archives also update in \`ufcalendar-rich-backfill.yml\`; the public upcoming interface reconciles supported, non-conflicting archive updates. This is *not* an autonomous semantic source researcher for every promotion. Fighter record and source conflicts require editorial QA. GitHub scheduled runs may be delayed.
- `.github/workflows/refresh-grappling-calendar.yml` checks official sources daily. It adds numbered RAF events and machine-dated numbered UFC BJJ events from their official schedules. Date or title conflicts are reported for editorial review. Each due run records its successful source-check time and organizer coverage in the Actions summary and audit artifact, including runs with no new events.
- The site editor checks upcoming IBJJF, ADCC, NCAA, UWW and ONE events weekly and rechecks event details before competition. Add official, dated fixtures through a grappling PR. Include a published end date where available and identify any conditional first day. Confirm timetable, cancellations and viewing availability against the organizer before changing them.
- \`.github/workflows/source-event-posters.yml\` and \`.github/workflows/refresh-results.yml\` continue independently.

## Safe handoff from ChatGPT scheduled tasks

GitHub is responsible for routine automated refresh and source monitoring. Open-ended research—especially newly announced grappling events outside the RAF and UFC BJJ adapters, full MMA promotion cards, late opponent changes, cancellation and historical bracket outcomes—needs an individually verified editorial research pass or additional authorised structured integrations. If those are disabled in ChatGPT, coverage may be narrower; do not claim that source-monitoring alone duplicates the original AI tasks. Revisit the scope when a new organiser parser is added.

Deploy only commits with material data changes. The audit artifacts in GitHub Actions identify unreachable source pages and discrepancies; they are **not** published as verified data. All new discoveries require official source, event date, stable ID, consistent identity, no duplicates and no fabricated pairings. The public site's source-linked existing entries are preserved if no update can be verified.

Do not commit newsletter content, private reports or subscriber data to this repository.

## Reasons for fights taken off a card (editorial, 1 Dec 2026)

An opened UFC or PFL card lists pairings UFCalendar marks as cancelled under "Off this card". A reason shows under a pairing only from a record in `data/removed-bout-reasons.json`, added by hand from a linked, dated news report (owner, 1 Dec 2026). No workflow writes this file.

To add one:

1. Find a report from a named outlet (the promoter, ESPN, MMA Fighting, MMA Junkie, Sherdog or similar) that says why the bout is off. If no report gives a reason, add nothing.
2. Under `events`, use the card's `id` from `data/upcoming-cards.json` (for example `ufc-335-2026-12-12`) and add to its `removedBouts`:
   `{"fighters": ["Maycee Barber", "Carli Judice"], "reason": "…", "sourceName": "Heavy", "sourceUrl": "https://…", "reportedAt": "2026-11-07", "addedBy": "…", "addedAt": "2026-12-01"}`
   - `fighters`: the two names as the box shows them; order does not matter.
   - `reason`: a short, factual paraphrase in your own words, at most 160 characters, no quotation marks. If the report says no reason was given, say that.
   - `sourceUrl` must be the https link to the report; `reportedAt` is the report's date.
3. Run `node scripts/validate-removed-bout-reasons.mjs` (it rejects a record without a source URL, a real date or a source name) and `node tests/test-removed-bout-reasons.cjs`, then open a PR.

The page applies the same checks, so a record that fails them never shows. A record shows only while its pairing is in that card's "Off this card" box. `node scripts/suggest-removed-bout-reasons.mjs` lists the pairings in those boxes with any news-feed headlines naming their fighters, in `qa/removed-bout-reason-suggestions.json` (not published, not committed). It never writes a reason: open the report and add the record by hand.
