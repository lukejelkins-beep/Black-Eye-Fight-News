# UFC history from UFCStats: agreement with the saved archive

Written by `scripts/build-ufc-history-fights.py --report` on 30 Nov 2026 (the daily weight-class job writes the same report to its run summary). It compares the free UFCStats export with the saved round archive and its official results on every fight both hold, before the export is trusted for the fights the archive lacks. Head, body and leg agree less often than the totals because the archive's own breakdowns needed repair (3,375 rounds are repaired in the statistics build); the totals the boards use (significant strikes, knockdowns, takedowns, control) agree in 99.9% or more of rounds.

Export bouts from 2000-11-17 (UFC 28): 8,760. Kept for the build (the archive does not measure them in full): 4,759, of which 4,759 with every round measured. Names shared by two UFCStats fighters: 9.

## Round statistics on the fights both sources measure

Fights compared: 4,001; identical in every compared field and round: 3,419 (85.45%).

| Field | Same | Within 1 | Compared |
|---|---|---|---|
| sigLanded | 99.94% | 99.95% | 19,592 |
| sigAttempted | 99.94% | 99.96% | 19,592 |
| totalLanded | 99.94% | 99.94% | 19,592 |
| knockdowns | 100.00% | 100.00% | 19,592 |
| takedowns | 100.00% | 100.00% | 19,592 |
| takedownAttempts | 100.00% | 100.00% | 19,592 |
| subAttempts | 100.00% | 100.00% | 19,592 |
| controlSec | 99.96% | 99.97% | 19,592 |
| headLanded | 88.12% | 90.65% | 19,582 |
| bodyLanded | 90.18% | 94.27% | 19,582 |
| legLanded | 93.04% | 96.85% | 19,582 |

## Results

Winner: 100.00% the same of 3,959 compared. Finishing round: 100.00% the same of 3,998.

## Examples of differences

- 2026-10-31|luciaszabova|tainaralisboa: round 1 sigLanded archive 17, export 25
- 2026-10-31|luciaszabova|tainaralisboa: round 1 sigLanded archive 3, export 7
- 2026-10-31|luciaszabova|tainaralisboa: round 2 sigLanded archive 36, export 14
- 2026-10-31|luciaszabova|tainaralisboa: round 2 sigLanded archive 6, export 5
- 2026-10-31|luciaszabova|tainaralisboa: round 3 sigLanded archive 38, export 31
- 2026-10-31|luciaszabova|tainaralisboa: round 3 sigLanded archive 3, export 2
- 2026-10-31|pierarodriguez|talitaalencar: round 1 sigLanded archive 12, export 10
- 2026-10-31|pierarodriguez|talitaalencar: round 1 sigLanded archive 19, export 14

## Kept bouts by year

2000: 14 · 2001: 40 · 2002: 53 · 2003: 41 · 2004: 39 · 2005: 80 · 2006: 158 · 2007: 170 · 2008: 195 · 2009: 204 · 2010: 236 · 2011: 283 · 2012: 293 · 2013: 324 · 2014: 396 · 2015: 351 · 2016: 329 · 2017: 285 · 2018: 251 · 2019: 238 · 2020: 233 · 2021: 144 · 2022: 98 · 2023: 64 · 2024: 32 · 2025: 191 · 2026: 17
