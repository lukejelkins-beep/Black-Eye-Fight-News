# CompuBox punch stats (boxing)

**Status: all 15 public reports saved, data only (10 Dec 2026).** Nothing on the site reads these files yet; the boxer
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
- Register: `data/boxing/compubox-reports.tsv`, the text of every saved report (one line each).
- `python scripts/compubox_punch_stats.py` rebuilds `data/boxing/punch-stats/<slug>.json` (one file per boxer,
  one entry per bout). It refuses a bout where jabs + power != total in a round, the round sums differ from
  CompuBox's own fight totals, or the winner differs from the BEFN result. Boxers take their BEFN names.
- `--fetch` reads CompuBox's home page and saves only reports not yet in the register.
- `.github/workflows/compubox-weekly.yml` runs `--fetch` every Monday 06:00 UTC and opens a draft PR.
- Tests: `python -m unittest tests/test_compubox_punch_stats.py`.

## BoxingScene's CompuBox archive (checked 10 Dec 2026)
- The owner says (10 Dec 2026) he holds BoxingScene's permission (their terms otherwise forbid collecting content
  without written permission). Entries record both permissions.
- The sitemap lists 1,899 CompuBox articles (2006 to mid-2025): about 880 post-fight "punch stats" reports, 539
  previews/historical reviews (career summaries, not round-by-round) and about 480 older "final stats"/analysis pieces.
- A post-fight article carries the CompuBox report as an image (about 720 px wide). Register ids `bs:<article slug>`
  hold a transcription of that image in the PDF layout, and the same sum checks apply. Where the image is cropped
  (Inoue-Tapales has no headline), the result, date and place come from the article.
- Pilot (10 Dec): Stevenson-Zepeda, Usyk-Fury II, Canelo-Berlanga, Inoue-Tapales; all passed every check.
  Pace: one article and one image at a time, a few seconds apart.

## Other sources checked (10 Dec 2026)
| Source | Verdict |
| --- | --- |
| github.com/boxingundefeated/open-boxing-data | README only, no data, no licence. Not usable. |
| github.com/boxing/boxrec | MIT-licensed Node scraper for BoxRec; needs a BoxRec login; README says it is not working (captcha). No punch stats. Not used. |
| github.com/FlorisHoogenboom/BoxRec | Python BoxRec scraper, last change 2018, needs a login, no data. No punch stats. Not used. |
BoxRec itself blocks automated access, so neither scraper is a second independent source for career records.
