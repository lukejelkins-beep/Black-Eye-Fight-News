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
- Batch 1, profile boxers (10 Dec): the OCR reader (`scripts/compubox_boxingscene.py`, run by
  `.github/workflows/compubox-archive.yml`) saved 1 of 55; most older images split cells or print no headline.
  The rest were read by eye from the downloaded images into `research/compubox-archive/hand/<slug>.txt` and added
  with `scripts/compubox_hand.py`, which applies the same checks (every round jabs + power = total, round sums =
  CompuBox totals, winner = BEFN result). 36 passed. 18 had no report (site logo or a photo only, preview averages)
  or no headline for a non-profile bout; they are listed in `research/compubox-archive/needs-manual.tsv`.
- When an image prints no headline, the result, rounds, date and venue come from the certified career file
  (`data/boxing/careers/`), and only when exactly one bout matches both corners, the rounds and the article date.
- Older reports (before about 2019) print no body-punch counts: `bodyLanded` is `null` there. Rounds printed as
  `0/0` after a stoppage are left out. Draws have `winner: null`.
- The images are working copies only and are not kept in the repository.
- Batch 2 (10 Dec, the 50 newest report articles): 43 passed. 5 articles had only a photo; Fundora-Badillo was left
  out because the report covers 6 rounds but the bout ended in round 7; Walker-Taylor has no headline and no second
  source for its date. Where a non-profile image prints no headline, the result, date and venue come from Boxerbook
  (a bout lookup, cited in the hand file as "Boxerbook bout N") and must agree with the article title. Results changed
  after the fight are recorded as they stand now (Rodriguez Jr.-Yafai: NC).
- Batch 3 (10 Dec, the next 50 report articles, Feb-Jul 2025): all 50 passed. Where the printed headline and the
  article title differ on KO/TKO wording, the printed report wins (Youmbi-Jamieson uses Boxerbook bout 153393 because
  its image has no headline). Nicknames are left out of headlines; body counts are copied as printed even when they
  look high (Garcia-Gausha).
- Batch 4 (10 Dec, the next 49 articles, mostly 2024): 41 passed. 7 had only a photo or a logo; Moloney-Guevara was
  left out because its printed final totals disagree with its own rounds (jabs 75 vs 74, power 77 vs 78). Valdez-Wilson and
  Shields-Cornejo print no headline and use Boxerbook bouts 33140 and 31126. Barrios-Ramos is a draw (winner null).
- Batch 5 (10 Dec, the next 49 articles, mid-2024 to mid-2025): 37 passed. 11 had only a photo; Bellotti-Gomez Jr. has
  no headline and no Boxerbook bout. Davis-Roach: the report headline says Roach MD 12, but the official result is a
  majority draw (Boxerbook bout 28204, WBA), so it is recorded as a draw. Whittaker-Cameron is a split technical draw
  after 5. No-headline images use Boxerbook bouts 9861, 19645, 9836 and 65517.
- Batch 6 (11 Dec, the next 49 articles, Dec 2023 to Aug 2024): 45 passed. 4 article images were the BoxingScene logo, not a report (listed in needs-manual.tsv). Reports with no printed headline take the result from Boxerbook, cited per file; the 12-round Espinoza-Ramirez report is the first meeting (Dec 2023), not the rematch.
- Batch 7 (11 Dec, the next 49 articles, Dec 2022 to Dec 2023): 36 passed. 9 were pre-fight head-to-head averages and 2 had no report image (photo, book art). Fury-KSI is readable but its method is unconfirmed (Boxerbook says UD; check the official cards), and Ennis-Chukhadzhian I has no Boxerbook bout, so both wait in needs-manual.tsv. Where a stoppage came seconds into a round (Hurd-Resendiz, Davis-Garcia), that round is entered as 0/0 so the round count matches the official result.
- Batch 8 (11 Dec, the next 49 articles, Nov 2021 to Dec 2022): 48 passed. 1 article image was a fight photo with no report (Mayer-Hamadouche), now in needs-manual.tsv. Rematches and trilogies were matched to the right meeting by article date and round count (Haney-Kambosos I, Taylor-Serrano I, Fulton-Figueroa I, Taylor-Catterall I, Paul-Woodley I, Fury-Wilder III). Three misread cells were caught by the sum checks and corrected against the printed percentages (Cameron-McCaskill R7, Davis-Romero R4, Jacobs-Ryder R7).
- Batch 9 (11 Dec, the next 49 articles, Aug 2020 to Aug 2021): 44 passed. 5 left out in needs-manual.tsv: 2 exhibitions (Mayweather-Paul, Tyson-Jones), 2 fight photos with no report, and Barrett-Martinez (method not confirmed by a second source). Misread cells caught by the sum checks and fixed against the printed percentages (Plant-Truax R4). Joyce-Dubois prints Joyce's power final with body landed above landed, so that body count is left null. Hurd-Arias date corrected to 06/06/21.
- Batch 10 (11 Dec, the next 49 articles, Dec 2018 to Aug 2020, plus a 1985 retro count of Hagler-Hearns): 40 passed. 9 left out in needs-manual.tsv: 3 photos and 1 logo with no report, 3 career-average or leaderboard tables (Whitaker look-back, Loma/Crawford/Inoue, top female fighters), Alvarez-Seals (single-source result whose KO time conflicts with the round counts) and Ramirez-Gonzalez (bout not on Boxerbook). Older-format reports (Russell-Nyambayar, Pascal-Jack, Davis-Gamboa, Pacquiao-Broner) have no body counts. Hagler-Hearns prints body landed as 0; it is stored as null because the retro count did not track body shots. KSI-Logan Paul is recorded as a pro bout (KSI = Olajide Olatunji). Rematches were matched by article date and round count (Franco-Moloney I, Helenius-Kownacki I, Fury-Wilder II, Charlo-Harrison I and II, Joshua-Ruiz I and II).
- Batch 11 (11 Dec, the next 49 articles, Jan to Dec 2018): 37 passed. 12 left out in needs-manual.tsv: 4 photos and 1 logo with no report, 4 previews, head-to-head averages or rankings tables (Crawford-Spence, Mayweather-Jones, best at 147, heavyweight final four), 2 single-source results (Soto Karass-Macias, Ito-Diaz) and Saucedo-Zappavigna (not on Boxerbook). Where Boxerbook's round disagrees with CompuBox's round count, the CompuBox count is kept and noted (Warrington-Frampton UD 12, Gassiev-Dorticos TKO 12). A misprinted cell was corrected from jab+power and the printed percentage (Groves R7 total 6/26); Fortuna R5 jab cell is blank and stored as 0/0. Wilder-Fury I and Stevenson-Jack are draws (SDRAW, MDRAW); Broner-Vargas MDRAW.
- Batch 12 (11 Dec, the next 49 articles, Jan 2017 to Dec 2017, plus look-backs at Stevenson-Fonfara I (2014), Ward-Kovalev I (2016) and Golovkin-Wade (2016)): 37 passed. 12 left out in needs-manual.tsv: 8 photos with no report and 4 career-average or ranking tables. None of these reports print body counts. Blank cells where total equals power are stored as 0/0 jabs (McGregor R10, Gonzalez R4 in the rematch). Boxerbook corrected three details from memory: Murray-Rosado was MD 12 in Liverpool, Murata-N'Dam II is TKO 7, and Andrade-Culcay was in Ludwigshafen. The image job's runner was pinned to ubuntu-24.04 after GitHub's ubuntu-latest moved to 26.04, where apt could not find tesseract-ocr.
- Batch 13 (11 Dec, the next 49 articles, Jan 2015 to Dec 2016, plus a look-back at Pryor-Arguello I (1982)): 25 passed. 24 left out in needs-manual.tsv: 18 articles whose only image is the BoxingScene logo, 3 career or comparison tables, 1 photo, 1 duplicate of Ward-Kovalev I and 1 amateur Olympic bout. From 2015 back, most articles carry the logo instead of a report. Boxerbook corrected details from memory: Shafikov-Commey was 12/02/16 in Moscow, Lomachenko-Walters and Braehmer-Cleverly were TKOs (7, 6), Breazeale-Mansour was TKO 5, and Soto Karass-Kamegai I was a split draw. Jack-Bute is recorded as the official DQ 12 (first scored a majority draw, changed after Bute's failed drug test), with a note.
- Batch 14 (11 Dec, the next 49 articles, Apr 2014 to Jan 2015): none had a report. 47 images are the BoxingScene logo (same md5) and 2 are photos; all 49 are logged in needs-manual.tsv so later runs skip them. Spot check of an older text article (Agbeko, 2013): the body gives only fight totals and averages, not round-by-round counts.
- Batch 15 (11 Dec, a sample of 44 articles spread evenly over 2005 to 2014): every image is the BoxingScene logo, so none had a report. Together with batch 14 this shows BoxingScene no longer holds report images for articles before 2015; about 620 older report articles are left unfetched. The run stops here.

## Other sources checked (10 Dec 2026)
| Source | Verdict |
| --- | --- |
| github.com/boxingundefeated/open-boxing-data | README only, no data, no licence. Not usable. |
| github.com/boxing/boxrec | MIT-licensed Node scraper for BoxRec; needs a BoxRec login; README says it is not working (captcha). No punch stats. Not used. |
| github.com/FlorisHoogenboom/BoxRec | Python BoxRec scraper, last change 2018, needs a login, no data. No punch stats. Not used. |
BoxRec itself blocks automated access, so neither scraper is a second independent source for career records.

## Career averages (dev.compuboxdata.com)

The owner shared dev.compuboxdata.com on 11 Dec 2026. It has no fight archive (no round-by-round reports; unknown pages fall back to the home page). It does have CompuBox's career per-round averages: the home page's Categorical Leaders (22 boards, top 10 each: plus/minus, punches, jabs and power thrown and landed per round, connect rates, and the same for opponents) and five "By the numbers" reports (current pound-for-pound, all-time Mexican greats, top heavyweights as of 21 Jul 2025, top women as of 29 Sep 2025, all-time middleweights), 47 fighter rows in all. scripts/compubox_dev_career.py reads them into data/boxing/compubox-career.json, keyed by BEFN boxer slug under bySlug (report rows and leader ranks). The number CompuBox prints after each name is kept as fightsCounted. Names with no BEFN boxer yet keep a slug made from the name and matched false. The weekly CompuBox job refreshes the file. Only parsed numbers are saved, never the pages.

Fixes in the same change: two-digit years above next year are read as 19xx (Pryor-Arguello 1982 and Hagler-Hearns 1985 had come out as 2082 and 2085), and names keep the capital after Mc (Aaron McKenna).

