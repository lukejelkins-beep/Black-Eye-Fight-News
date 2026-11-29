# UFC winner model: calibration and market-odds trial, 29 Nov 2026 (research only, nothing on the site)

Owner: "do everything we can to improve the predictions and the Brier score". Free data first.

Method: the same walk-forward as `scripts/ufc-prediction-calibrate.py`, run on `origin/main` (fbeb57bf1). `ufc-rating-variants.py run current` produced quarterly point-in-time ratings. Each quarter is predicted only from parameters fitted on earlier quarters. Scoring starts 2024-01-01. Gains are Brier gains against the production rating, with a 95% paired bootstrap interval. Reproduce: `UFC_VARIANTS_DIR=<dir> python3 scripts/ufc-rating-variants.py run current`, then `python3 scripts/ufc-market-odds-research.py --rows <dir>/current.json --odds <path>/ufc-master.csv`. The odds CSV is never committed.

## 1. Calibration at the top: no gain, do not change

Men's 80%+ band in this run: 75 fights, 83.9% predicted, 78.7% won. Every fix was fitted on earlier quarters only:

| Fix | Men Brier gain (95%) | Women Brier gain (95%) |
|---|---|---|
| Production (logistic, k per pool) | 0.2240 | 0.2107 |
| Cubic flattening of large gaps | -0.0003 (-0.0012 to +0.0005) | -0.0025 (-0.0064 to +0.0007) |
| Shrink by the smaller fighter's UFC fight count | -0.0001 (-0.0008 to +0.0006) | -0.0018 (-0.0093 to +0.0058) |
| Cap the probability (cap chosen on earlier quarters) | -0.0001 (-0.0004 to +0.0003) | -0.0003 (-0.0007 to 0.0000) |
| Isotonic recalibration | -0.0002 (-0.0018 to +0.0013) | -0.0064 (-0.0129 to -0.0004) |

None helps. The 5-point gap in the top band is within what 75 fights can produce by chance, and correcting it costs more elsewhere than it saves there. The fight-count shrink settled near zero, so the top-band misses are not explained by fighters with few UFC fights. **Keep the current calibration.**

## 2. Market odds: a large, clear gain

Data: mdabbert's "Ultimate UFC Dataset" (`ufc-master.csv`, GitHub mirror shortlikeafox/ultimate_ufc_dataset, Apache-2.0; Kaggle copy CC BY 4.0). It has 7,177 UFC fights from 2010-03-21 to 2026-03-28, one American moneyline per fighter, taken from BestFightOdds. The dataset doesn't say which bookmaker or time the line is from, so treat it as roughly closing. The line was de-vigged proportionally. It matched 86% of scored bouts from 2024-01 to 2026-03 (on date ±1 day and both fighters' names).

| 2024-01 to 2026-03 | Bouts | Rating Brier / acc | Market Brier / acc | Market gain vs rating (95%) | Blend gain vs rating (95%) | Blend gain vs market (95%) |
|---|---:|---|---|---|---|---|
| Men | 605 | 0.2122 / 66.9% | 0.2009 / 69.4% | **+0.0113 (+0.0019 to +0.0208)** | +0.0119 (+0.0028 to +0.0206) | +0.0006 (-0.0021 to +0.0029) |
| Women | 67 | 0.1960 / 76.1% | 0.1534 / 80.6% | **+0.0426 (+0.0171 to +0.0669)** | +0.0482 (+0.0188 to +0.0756) | +0.0056 (+0.0009 to +0.0100), small sample |
| All | 719 | 0.2126 / 67.0% | 0.1977 / 70.4% | **+0.0149 (+0.0059 to +0.0236)** | +0.0157 (+0.0075 to +0.0236) | +0.0008 (-0.0011 to +0.0028) |

"Blend" is a logistic on the market logit plus the rating term, fitted on earlier quarters and lightly regularised toward "market only". The fitted rating weight ended at about 0.26 for all fights (market 1.04), so the rating adds a little on top of the market, but not measurably.

What it says:
- The market beats the BEFN rating by about 0.015 Brier and 3.4 points of accuracy. That's ten times the best machine-learning result in the 26 Nov research (+0.0014, interval spanning zero). Both intervals exclude zero, which clears the gate for winners.
- Once the market is used, the rating adds almost nothing measurable to winner probabilities.
- This backtest exaggerates the gap a little. The rating comes from quarterly snapshots, so it can be up to three months old at fight time, while the odds are from fight week. Production uses the latest rating. The direction is not in doubt; the size is approximate.
- Women's numbers rest on 67 fights, and the blend's fit for women was unstable (its weights ended at market 1.47, rating -0.08). Use the joint fit.

## 3. Getting odds for the site: options, free first

| Source | Cost | Coverage | Terms |
|---|---|---|---|
| mdabbert Ultimate UFC Dataset | free | 2010 to Mar 2026, about monthly updates | CC BY 4.0 (attribution). Fine for research. Not a live feed. |
| archangel0x01 (Kaggle) | free | 2021 to Oct 2026, up to 9 books, last pre-fight price | MIT. Not fetched yet (Kaggle download needs a signed-in account). Best cross-check that the mdabbert line behaves like a closing line. |
| UFCalendar `GET /v1/events/{slug}/odds` | free 100 requests a month (already fully allocated in `docs/ufcalendar-budget.md`), Hobby $19 | one call returns a whole card's consensus closing line | No redistribution of substantial raw data. Terms for showing odds-derived probabilities aren't stated: ask them. |
| BestFightOdds | free | the only route to opening lines | robots.txt allows crawling, and its terms have no scraping clause, but the content is © Pacific Tide Media. Research only, never republish. |
| The Odds API | historical needs a paid plan | from Jun 2020 | — |
| OddsPortal | — | — | **Avoid.** Its terms ban scraping and database extraction. |

## 4. Live record

`scripts/update-ufc-prediction-log.py` runs hourly and has 17 frozen predictions on four cards. The first card to be scored is UFC Fight Night: Adesanya vs Magomedov, 5 Dec (6 logged bouts). Nothing needs changing before then. If market odds are adopted, start a second frozen log of market-informed predictions from the next card, so both are scored side by side from the same date.

## 5. Plan: market odds in the winner model (owner: "Yes, plan it", 29 Nov)

The plan keeps to AGENTS.md: one paid UFCalendar collector, a fail-closed budget, and no redistributed raw provider data. Each step is its own short-lived branch from `main` and its own PR, and waits for "Merge N".

**PR A: research record (no site change).** This note, `scripts/ufc-market-odds-research.py`, which reads a local copy of the mdabbert CSV (never committed), and two small additions to the rating backtest rows (fighter slugs and fight counts, plus a `UFC_VARIANTS_DIR` override). Add a DECISIONS.md entry for the owner's choice.

**PR B: collect odds in `ufcalendar-rich-backfill` (owner's choice, 29 Nov).** The account is on the Hobby plan, which this collector already budgets (27,000 a month ceiling). `/v1/events/{id}/odds`, one call per card:
- Upcoming UFC cards in the next 3 weeks, re-read every 12 hours, and every 2 hours in the last 2 days (at most 6 a run). They are written to `data/ufc-market-odds.json`: event, bout, corners, de-vigged probability for corner a, source count and time. No prices, no props. Each card is dropped two days after it is held. No page reads it, so the site build doesn't publish it.
- Closing lines for settled UFC cards from 2023-10-01, newest first, at most 30 a run (about 190 cards in all). These go to `.cache/ufc-odds-history.json`, kept in the workflow's private Actions cache and listed in .gitignore: the repository is public, and UFCalendar's terms forbid a downloadable dataset.
- It fails closed like the rest of the collector: no key, quota guard or HTTP errors mean no calls, and a missing line is kept as null.

**PR C: model and page.**
- `scripts/ufc-prediction-calibrate.py` gets a market part. It fits the blend weights per pool, walk-forward, on the research CSV, and writes them to `data/ufc-prediction-model.json` with their gains and intervals.
- `scripts/build-ufc-fight-predictions.py`: when a bout has odds, `winProbability` = blend(market, rating), with `basis: "market+rating"`. Without odds, the rating as today, with `basis: "rating"`. Finish and method models stay as they are; only the winner probability changes.
- `assets/fight-predictions.js`: a one-line basis note on each bout ("Includes betting-market prices" / "BEFN rating only"), and an updated method paragraph. Whether to show the market's own number is a separate decision (below). Checked at 390 px and 1280 px.
- Tests: the generator falls back cleanly when odds are missing or stale (fetched more than 10 days before the card), probabilities sum to 1, and the basis label is correct.

**PR D: honest live record.** `scripts/update-ufc-prediction-log.py` keeps the existing frozen rating-only predictions and adds frozen `marketBlendProbability` and `marketProbability` fields where odds exist, so all three are scored on the same bouts from the first card after B and C merge. The Predictions page shows the rating and blend records side by side once each has 30 fights.

**Not in scope:** opening lines, line movement, props, BestFightOdds scraping, or any paid plan.

## Owner decisions (29 Nov 2026)
1. Plan market odds into the winner model: yes ("Yes, plan it").
2. Live odds source: UFCalendar's odds endpoint in `ufcalendar-rich-backfill` on the existing Hobby plan, plus a one-off closing-line history for past cards (private cache). This replaces the earlier "4 a month from the 100-request reserve" choice, which was made before the Hobby plan was found.
3. Display: one blended estimate with a note that it includes betting-market prices. The market's own number is not shown.
