# Leaderboards spec: Country boards + GOAT boards (BEFN MMA Analysis)

- **Status:** spec for build, 4 Dec 2026. Author: Muse.
- **For:** Claude Code in `befn-qa` (or whoever builds it).
- **Rule:** nothing merges until Luke says "Merge N". PR flow as usual: open the PR, wait, merge only on his explicit instruction.
- **Scope:** two new leaderboard groups on the MMA Analysis page (`?sport=mma#analysis`). No changes to Boxing or Sumo. No changes to the existing 36 boards.

## 1. What already exists (checked on the live site, 4 Dec 2026)

- MMA Analysis has 36 top-10 boards in 7 groups (Ratings 6, Totals 9, Losing records 5, Striking 4, Grappling 4, Defence 5, Finishing and pace 3), plus Champions lists (most days as champion, most title defences, longest single reign, most title reigns) and a Record book (9 entries, including longest win streaks and most UFC fights).
- Every board shows the top 10 with columns: rank, fighter name (champion badge where applicable), UFC record, division, ranked value. Each board has an "All N ›" link to a full list.
- The only page-level filter is the Men / Women toggle (724 rated men, 126 rated women). No board filters by division, era, active/retired or country — division appears only as a column.
- The Fighters hub (`?sport=mma#fighters`) has Hottest right now, Rank vs form, On fire, Rising stars, Breakout (fewer than 10 fights), Slipping, and Division pulse (the 8 men's divisions ranked by top-5 average form).
- Fighter profiles show a division rank (e.g. Volkanovski "#1 of 92 featherweights"), percentile bars vs rated UFC men, and a BEFN score history graph. Retired fighters show their career-peak rating and no Form.
- There is no country feature anywhere on the site: no countries page, no country filter, no fighters-by-country board. Country appears only per fighter (MMA profile bio line + flag backdrop; Sumo profile badge; Boxing profiles show no country).
- ~~There is no career-peak rating board anywhere.~~ **Corrected 5 Dec 2026:** there is one. The All-time view's Career highs group (#667, merged 1 Dec) ranks "Peak BEFN score" from `data/ufc-career-highs.json`, with All men / All women and a division menu. The current-roster Ratings boards rank current ratings.

**Reuse the existing board pattern exactly:** top 10, same columns, "All N ›" full-list link, Men / Women toggle applies, dark photo-led styling, Unbounded + DM Sans. Do not invent a new board layout.

## 2. Country boards — new group "Countries"

Scope for every board in this group: every UFC fighter since 2000 (the site's coverage rule). Men / Women toggle splits all counts.

### C1 — Fighters by country

One row per country. Columns: rank, country (flag + name), fighters, share of all UFC fighters (%), champions, best fighter (name linked to profile, with their career-peak BEFN rating). Sorted by fighters descending.

Clicking a country opens that country's fighters ranked by BEFN rating — reuse the Fighters hub list with a country filter if that is cheaper, otherwise a full-list page. Builder's choice; note which in the PR.

### C2 — Champions by country

One row per country with at least one champion. Columns: rank, country, champions, title reigns, title defences, current champions. Sorted by champions descending, tie-break by title defences, then reigns.

Champion = a fighter who has held an undisputed UFC title (decision 1 in section 5: interim titleholders do not count).

### C3 — Champion conversion rate

Champions as a percentage of that country's fighters. Columns: rank, country, fighters, champions, conversion %. Sorted by conversion % descending, tie-break by champions, then fighters.

Minimum 5 fighters to qualify (recommendation — stops a 1-fighter-1-champion country reading 100%).

### C4 — Best average rating by country

Average career-peak BEFN rating per country. Columns: rank, country, fighters, average peak rating. Minimum 5 fighters to qualify. Active fighters count at their career peak so far, not their rating today (see G1).

### Headline stat (not a board)

Above the Countries group, one line: "X UFC champions from Y fighters since 2000 — Z% of fighters ever become champion." Computed from the same data as C1–C3.

### Country rules

- Country = the country already shown on the fighter's profile (single value). Dual nationals and fighters who changed nationality take the profile value. No double-counting a fighter under two countries.
- Flags: reuse the flag assets already used on fighter profiles.

## 3. GOAT boards — new group "All-time greats"

> **Dropped 5 Dec 2026 (Luke: "Yes, remove them").** G1 and G2 repeat the All-time view's existing "Peak BEFN score" board (see §1), with the same values once active fighters are taken at their career peak. Not built; the section is kept for the record. G3 (best peak by decade) was optional and is not built either.

### G1 — All-time peak BEFN rating

Top 10, full list via "All N ›". Columns: rank, fighter, peak BEFN rating, division(s), peak date (the night of the peak), UFC record. Sorted by peak rating descending.

- Source: `data/ufc-career-highs.json` (`score`: the peak value and the night it was reached) for active and departed fighters alike; departed fighters' `careerHighs` / `atPeak` agree with it. An active fighter's rating today is **not** their peak so far: Jon Jones reads 82.1 today against a 95.8 peak, Alexander Volkanovski 84.2 against 91.4, Israel Adesanya 53.7 against 90.6 (corrected 5 Dec 2026, owner, after the first build ranked active fighters at today's rating).
- Retired fighters show "(r. year)" per the site convention. Active fighters are marked as active — their peak can still rise.
- Fighters with no career peak (never rated) do not appear on the board. Count them in the build log, not on the page.
- Minimum 5 UFC fights to qualify (recommendation — stops a 1–0 debutant topping an all-time board).
- Tie-break: higher rating, then more UFC wins, then earlier peak date.

### G2 — Peak rating by division

One board per division (8 men's, 4 women's, under the Men / Women toggle), top 10 each. Same columns as G1.

A fighter appears on the board of every division they fought in, ranked by their career-peak rating. The peak shown is their career peak, not a division-specific peak — say so in the board's caption so nobody reads it as "best in this division at the time". (Computing a peak per division from score histories is the better version; do it that way only if it falls out of the existing data cheaply — flag in the PR if attempted.)

### G3 — Best peak by decade (optional, not core)

2000s / 2010s / 2020s: highest peak rating achieved in each decade. Build only if cheap; otherwise leave for a later pass and say so in the PR.

## 4. Shared behaviour

- Placement: MMA Analysis page, after the existing groups. Group headings "Countries" and "All-time greats".
- Men / Women toggle applies to every new board. No new filters in v1 (division is inherent to G2).
- Mobile and desktop, existing dark photo-led styling and fonts.
- Build-time computation in the stats build (`scripts/build-ufc-stats.py` or a new script alongside it), written into the same data the Analysis page already reads. No live computation on page load. Update the tests for the new boards.
- No dependency on the KO/TKO split work — these boards do not use it.

## 5. Decisions — ruled by Luke, 4 Dec 2026

Luke chose to build with the spec's recommendations. All seven are decided; do not re-ask them.

1. **Interim champions:** undisputed only. Interim titleholders do not count as champions in C2/C3.
2. **Minimum fighters for C3/C4:** 5.
3. **Minimum UFC fights for GOAT boards:** 5. *(Moot: GOAT boards dropped 5 Dec.)*
4. **C4 average:** career-peak average.
5. *(Moot: GOAT boards dropped 5 Dec.)* **G2 peak:** career peak (shown with the caption noting it is the career peak, not a division-specific peak).
6. **Women's GOAT boards:** yes, same pattern under the Women toggle. *(Moot: GOAT boards dropped 5 Dec.)*
7. **Dual nationals:** profile value, no double-counting.

## 6. Acceptance checks (run before opening the PR)

- Country fighter counts sum to the total UFC fighters since 2000 in the fighter files (reconcile against the files, not the 724/126 rated counts).
- Champion counts in C2 match the existing Champions lists on Analysis.
- *(GOAT boards dropped 5 Dec; kept for the record.)* G1 top 10 matches the career-high `score` in `data/ufc-career-highs.json`; spot-check 3 fighters by hand, at least one still active (profile peak = board peak, including the peak date).
- Every board's "All N ›" full list loads and its top 10 match the board.
- *(GOAT boards dropped 5 Dec.)* No fighter without a career peak appears on a GOAT board, and no active fighter is ranked at a value below their career peak.
- Spot-check one country by hand (e.g. Australia: fighter count, champion count, conversion %).
- Men / Women toggle changes every new board's numbers; no board shows the same list under both toggles.
