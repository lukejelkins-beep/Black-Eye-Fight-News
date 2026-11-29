# Handoff, 29 Nov 2026: MMA panel fixes, BEFN score, rating history, certification audit

This chat covered four pieces of work, in order: an MMA usability panel and the fixes it led to, a simpler BEFN
score with new result tiles, a rating-history chart on every UFC profile, and getting the red certification audit
on `main` green again.

All of it is merged. There are no open PRs, no running jobs, and nothing left half-done. The owner's rules in
`AGENTS.md` and `CLAUDE.md` still apply: nothing merges without "Merge N", and design decisions are recorded in
`docs/design/DECISIONS.md`.

## 1. What shipped (merged to `main`)

| PR | What it did |
|---|---|
| #612 | MMA panel fixes, batch 1. UFC 335 shows one date: the venue's date in the card header, plus "Sun 13 Dec, 02:00" when the local day differs. The fighter pop-up closes on Back or a tab change. Picking a division clears an old search. "Full breakdown" lands on the right bout. Prediction rows end with "How it could end ⌄". The last-five results are labelled newest-first. Silva is spelt "Natalia". |
| #613 | Batch 2. "Champion" shows beside the belt. Hub records say "UFC". Reign lines read "Champion for 76 days · No defences yet". The Analysis page has a "Who wins? Compare two" jump link. News is headed "Newest first · Today". An MMA outlet's boxing story is filed under Boxing (`scripts/refresh-news.py`, with a test). |
| #614 | Batch 3. Gane and Harrison have 1 title defence each, after UFC 334 (sources in `defencesSource` in `assets/app-inline-1.js`). The BJJ belt badge has a text label. Internal-note text is reworded (RIZIN 55, Riyadh venue TBC). The poster credit sits below the poster. **The phone bar has six tabs, including News (owner's decision).** The **profile shows one BEFN score**, e.g. "80.6/100 · #2 of 48 heavyweights", using the division rank from `division_standing` in `scripts/ufc_ratings.py`. **Last-five result tiles**: colour gives the result, the tile shows the method (DEC, KO/TKO, SUB, DQ); draws are grey and no contests are outlined. |
| #615 | **Rating history.** `scripts/build-ufc-rating-timeline.py` rebuilds every fighter's rating after each of the 673 UFC event dates (2000 to 2026) into `data/ufc-stats/rating-timeline.json`. The stats build adds `ratingHistory` to each fighter file. The profile's Overview tab has the chart: line, dots per result, title fights ringed, peak ringed, "Peak x · Now y". **The BEFN score has no "%" on the hub, boards, search and predictions table.** Only a chance between two fighters keeps "%". The hub's view button reads "Score". |
| #618 | Certification audit, part 1. 11 stage-3 tests are pinned to their own cut-off dates (they broke when fighters fought again on 21 Nov). The rolling audit judges a rolled-forward career's base certificate at its own cutoff: `verifiedAtEvidenceCutoff` in `scripts/ufc-36-month-stage3-progress.mjs`, `basesFrom` in `scripts/ufc-rolling-certification-audit.mjs`. Absorbed #617, which was closed. |
| #619 | The certified list keeps rolled-forward fighters in the 783 block at their 14 Nov count (`keepRolledBases`). The roster test accepts weekly newcomers. |
| #620 | The consolidation preflight accepts weekly newcomers. |
| #621 | The weekly certification bot's PR. John Mitchell and Shoaib Yousaf are certified as the first rolling newcomers. |
| #622 | The Stage 3 / v4 reconciliation accepts weekly newcomers. |

The **Audit UFC research pipeline** check went green on `main` at 08:40 UTC (run 1109). It had been red since
about 02:55 UTC that day.

## 2. How things work now (things a new session should know)

**BEFN score.**
- It's the same number as before: the chance to beat an average UFC fighter of the same sex. It's now shown as a score out of 100 with one decimal, with no "%".
- Profiles show the score and the division rank only. The all-UFC rank and the 12-month change are no longer in the profile header.
- "How the rating works" explains the score.

**Rating history.**
- Every point uses today's model. **After any change to the rating model, rerun the full timeline** (about 45 minutes with 3 workers). `--since` refuses to run after a model change.
- `python3 scripts/build-ufc-rating-timeline.py --since YYYY-MM-DD` adds new events, for a monthly run. **No scheduled job runs this yet.**
- The chart's line ends at today's score, so "Now" matches the profile.
- A history starts at the fighter's first UFC fight with full round statistics. Jon Jones starts in 2013.

**Certification has three cohorts.** The frozen 783 (cut off 14 Nov), the 24 Nov extension, and the weekly rolling cohort under the owner's standing rule (`data/ufc-standing-certification-approval.json`).
- **Rolled forward.** A 783 fighter who fights again leaves the live certified lane by design. The weekly job rolls them forward once UFCStats and the event's Wikipedia article agree on the new fight.
- **Newcomers.** These are tagged `cohort: "ufc-rolling"` and listed in `data/ufc-rolling-certification.json` `members`. Every "approved fighter" check now accepts them only under the owner-approved standing rule.
- **Weekly job.** `ufc-weekly-certification.yml` runs Mondays at 03:37 UTC and opens a draft PR from `auto/ufc-weekly-certification`.
  - Its PR shows **no checks**: GitHub doesn't start workflows from the bot token's pushes. That's expected, and the job runs the same checks itself.
  - It uses free sources only: the Greco1899 UFCStats CSVs and Wikipedia.
- **Combined list.** Stats, Form and profiles read the union of `certified`, `extension.certified` and `rolling.certified` in `data/ufc-v4-certified-careers.json`. That union is 923 fighters.

**Testing tools used in this chat.**
- These live in the session scratchpad, so they're gone now: a Playwright browser server and `b.cjs` client for persona testers.
- Lesson: a tester's `tap` must be limited to an open dialog and match names exactly. Otherwise it reports false bugs, such as "News closes the profile" or "News goes home".
- Tester results so far: the 50-tester panel was stopped at 32 of 50 for cost. Two small rechecks followed, with 4 and then 2 testers.

## 3. Open items (not started; the owner hasn't decided)

1. **Next-fight box on fighter pages.** Show the next booked fight, or "Not booked yet". This was the testers' most-requested change.
2. **KO vs TKO split.** UFCStats files both as one "KO/TKO". Splitting them means checking about 1,700 stoppages against a second source, such as Wikipedia event pages.
3. **Gane's pro record flickers** between 15–2 and 14–2 depending on which data file loads first.
4. **The front page leads with two events.** The "Next fight night" box above the UFC 335 poster leaves testers unsure which is the main event.
5. **"99 form · score 82.7" on the Fighters hub.** Two numbers side by side still confuse casual fans.
6. **The simple Analysis view mock-up**, parked by the owner to decide later.
7. **Monthly rating-history refresh.** Nothing schedules `build-ufc-rating-timeline.py --since` yet.
8. **Champions aren't always #1 in their division** on the BEFN score. Gane is #2 behind Jon Jones, and Natalia Silva is #2 of 41. That's correct behaviour, but testers ask about it.

## 4. Where to look

- Design decisions: `docs/design/DECISIONS.md`, the entries dated 29 Nov 2026.
- Profile: `assets/fighter-profile-a.js` and `.css` (score block, result tiles, `historyHTML` chart).
- Boards and hub: `assets/fighter-insights.js` (`boardValue`, the `chance` unit), `assets/fighters-hub.js`.
- Ratings: `scripts/ufc_ratings.py` (`division_standing`), `scripts/build-ufc-stats.py` (`rating_timeline`), `scripts/build-ufc-rating-timeline.py`.
- Certification:
  - `scripts/ufc-36-month-stage3-progress.mjs`, `scripts/ufc-rolling-certification-audit.mjs`, `scripts/build-ufc-v4-certified-careers.mjs`;
  - `scripts/ufc-certification-consolidation-preflight.mjs`, `scripts/ufc-reconcile-stage3-v4-certifications.mjs`;
  - `scripts/ufc-weekly-certification.py`.
