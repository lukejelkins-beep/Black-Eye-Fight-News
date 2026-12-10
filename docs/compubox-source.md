# CompuBox punch stats (boxing)

**Status: pilot, data only (10 Dec 2026).** Nothing on the site reads these files yet; the boxer
profile Stats tab will.

## Permission and terms
- CompuBox's site terms (https://beta.compuboxdata.com/terms-and-conditions) allow personal,
  non-commercial viewing only and bar redistribution without CompuBox Inc's consent.
- The owner says (10 Dec 2026) he holds CompuBox's permission to use the data on BEFN. Every bout
  records `source.permission` and its report URL. Keep CompuBox credited wherever the numbers show.
- robots.txt sets no rules. Fetch one report at a time, by hand or on the owner's request; no crawling.

## What CompuBox publishes
- The public site lists only the **15 most recent** counted fights (round-by-round PDFs at
  `/round-stats/<id>`). Older ids return the home page, and there is no fighter search or archive.
- Each PDF gives, per round and per boxer, total punches, jabs and power punches landed/thrown, and
  fight totals with body punches landed.
- CompuBox only counts televised fights, so a boxer's early career is mostly not counted at all.
- Career archives (for example Inoue, Canelo, Usyk, Stevenson) need CompuBox's own data feed
  (contact on their site), not the public pages.

## Pipeline
`scripts/compubox_punch_stats.py <tsv>` reads the PDF text (one line per report), refuses any bout
where jabs + power != total in a round or the round sums differ from CompuBox's own fight totals, and
writes `data/boxing/punch-stats/<slug>.json` (one file per boxer, one entry per bout).
Tests: `python -m unittest tests/test_compubox_punch_stats.py`.

## Other sources checked (10 Dec 2026)
| Source | Verdict |
| --- | --- |
| github.com/boxingundefeated/open-boxing-data | README only, no data, no licence. Not usable. |
| github.com/boxing/boxrec | MIT-licensed Node scraper for BoxRec; needs a BoxRec login; README says it is not working (captcha). No punch stats. Not used. |
| github.com/FlorisHoogenboom/BoxRec | Python BoxRec scraper, last change 2018, needs a login, no data. No punch stats. Not used. |
BoxRec itself blocks automated access, so neither scraper is a second independent source for career records.
