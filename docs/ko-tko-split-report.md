# BEFN KO vs TKO — Full Run Report (29 Nov 2026)

Research only — no BEFN files changed, no ingest. Proposals only.

## Re-check on 29 Nov 2026 (applied in the KO/TKO split PR)

Wikipedia rate-limited this research, so many rows came from search-index copies. On 29 Nov every one of the 1,604 bouts was re-read from the **current Wikipedia event page directly** (MediaWiki API, batch requests, no excerpts), including the 23 rows that had no URL recorded. 1,595 agree. Seven now follow the event page, as the rulings require: six TKO→KO (85940 Jackson–Simón, 59911 Guskov–Pauga, 61687 Curtis–Hawes, 65770 Nzechukwu–Ulberg, 65768 Kara-France–Bontorin, 61812 Tuivasa–Struve) and one KO→TKO (62449 Giles–Braga Neto). The pages' recent edits were style only (MOS:TIES, copyedits), so the KO wording predates this research. Both unresolved bouts are still submissions on the event page.

**Counts after the re-check: KO 581 / TKO 1,021 / Unresolved 2.** The counts below are the research run's own, before the re-check. Per-row detail: `recheck` in `data/ko-tko-classifications.json`.

## Headline result

**All 1,604 UFC bouts currently lumped as `ko_tko` classified: KO 576 (35.9%) / TKO 1,026 (64.0%) / Unresolved 2 (0.1%).**

- Source worklist: `befn-qa/data/ufcalendar-rich-progress.json`, `bouts[].result.method = ko_tko`, UFC only, 2008-01-23 to 2026-11-14, all completed. (The 55 PFL ko_tko bouts in the same file were out of scope for this run.)
- Primary source: Wikipedia event pages. Rulings applied throughout: the Wikipedia **event page** is the tie-breaker over headlines, prose and fighter pages; a doctor stoppage at 5:00 is still TKO; RTD / corner stoppage / retirement / injury = TKO; KO only if Wikipedia says KO; BEFN `finishDetail` was never used to decide (it is mostly empty and "Punches" appears on TKOs).
- Consolidated data: `ko-tko-classifications.json` (1,604 rows) and `ko-tko-classifications.csv`. Per-batch detail: `batch-reports.md`; per-batch raw files: `batch-02.json` … `batch-16.json` (Batch 1 pilot transcribed from `../pilot-batch-1-report.md`).

## Counts by batch

| Batch | Dates | Bouts | KO | TKO | Unresolved |
|---|---|---|---|---|---|
| 1 (pilot) | 2026-10-17 – 2026-11-14 | 25 | 6 | 19 | 0 |
| 2 | 2026-07-18 – 2026-10-17 | 109 | 37 | 72 | 0 |
| 3 | 2025-12-07 – 2026-07-11 | 108 | 31 | 77 | 0 |
| 4 | 2025-07-13 – 2025-11-22 | 108 | 40 | 68 | 0 |
| 5 | 2024-10-26 – 2025-06-29 | 110 | 42 | 68 | 0 |
| 6 | 2024-03-09 – 2024-10-19 | 109 | 41 | 68 | 0 |
| 7 | 2023-08-05 – 2024-03-02 | 110 | 41 | 69 | 0 |
| 8 | 2022-11-19 – 2023-07-29 | 107 | 41 | 66 | 0 |
| 9 | 2022-04-16 – 2022-11-12 | 110 | 40 | 70 | 0 |
| 10 | 2021-06-26 – 2022-04-09 | 110 | 36 | 74 | 0 |
| 11 | 2020-09-05 – 2021-06-19 | 110 | 46 | 64 | 0 |
| 12 | 2019-06-22 – 2020-08-22 | 110 | 44 | 66 | 0 |
| 13 | 2018-05-19 – 2019-06-08 | 109 | 42 | 67 | 0 |
| 14 | 2016-09-17 – 2018-05-12 | 109 | 42 | 66 | 1 |
| 15 | 2014-01-04 – 2016-09-10 | 110 | 31 | 78 | 1 |
| 16 | 2008-01-23 – 2013-12-28 | 50 | 16 | 34 | 0 |
| **Total** | | **1,604** | **576** | **1,026** | **2** |

## Counts by year

| Year | Bouts | KO | TKO | Unresolved |
|---|---|---|---|---|
| 2008 | 2 | 1 | 1 | 0 |
| 2009 | 2 | 0 | 2 | 0 |
| 2010 | 4 | 0 | 4 | 0 |
| 2011 | 7 | 3 | 4 | 0 |
| 2012 | 14 | 7 | 7 | 0 |
| 2013 | 21 | 5 | 16 | 0 |
| 2014 | 36 | 5 | 30 | 1 |
| 2015 | 36 | 13 | 23 | 0 |
| 2016 | 56 | 18 | 38 | 0 |
| 2017 | 62 | 25 | 36 | 1 |
| 2018 | 92 | 39 | 53 | 0 |
| 2019 | 102 | 40 | 62 | 0 |
| 2020 | 102 | 41 | 61 | 0 |
| 2021 | 141 | 50 | 91 | 0 |
| 2022 | 162 | 58 | 104 | 0 |
| 2023 | 168 | 64 | 104 | 0 |
| 2024 | 169 | 66 | 103 | 0 |
| 2025 | 198 | 71 | 127 | 0 |
| 2026 | 230 | 70 | 160 | 0 |

The KO share is roughly stable across eras (~30–40% of stoppages), so the split is not a recent-era artefact. The 2008–2013 years are thin in BEFN's archive (50 bouts in Batch 16) — that is the archive's coverage, not a research gap.

## Unresolved list (2) — needs Luke's ruling

Both are bouts BEFN lumped as `ko_tko` that Wikipedia lists as a **submission**, not a KO/TKO at all:

1. **58870 — Dustin Poirier def. Anthony Pettis, UFC Fight Night: Poirier vs Pettis, 2017-11-11, R3 2:08.** Wikipedia event page: "Submission (body triangle)". Every other results table checked (Tapology, Combat Press, Bleacher Report, MMA Mania, Sportskeeda, MMA Weekly, Lowkickmma, FC Fighter, theScore, Cageside Press) says TKO (injury / rib injury), and Poirier's own Wikipedia prose says TKO after Pettis tapped due to a broken rib from a body triangle. **Ruling needed: classify TKO per consensus, or remove from the ko_tko set as a submission.**
2. **65115 — Ovince Saint Preux def. Ryan Jimmo, UFC 174, 2014-06-14, R2 2:10.** Wikipedia event page: "Submission (kimura)". BEFN finishDetail: "Verbal Submission - Arm Injury". **Ruling needed: exclude from the KO/TKO split or reclassify as a submission.** (Note: if both are reclassified as submissions, the ko_tko set shrinks from 1,604 to 1,602, and the TKO count falls by at most 1 — 58870 is the only one of the two with a serious TKO claim.)

## Second-source disagreements (40 of 366 checks)

366 bouts carry a second source (Sherdog / Tapology / UFC official results — results tables only): **325 agree, 40 disagree, 1 null** (Randy Brown 59853: the UFC page itself only lists lumped "KO/TKO").

Of the 40 disagreements, **35 are genuine KO-vs-TKO prefix splits** (all resolved in favour of the Wikipedia event page per the ruling), **4 are time-only** (prefix agrees), and **1 is a winner-name discrepancy only** (Machado 85938: UFC scorecards say "Tina Black").

Prefix disagreements by bout (Wikipedia classification first, second source second):

- **Batch 2:** 93271 Frye — Wiki KO vs UFC TKO; 93201 Tanzilovi — Wiki TKO vs UFC KO; 93309 LaGrange — Wiki TKO vs ufcalendar KO; 83774 Soares — Wiki TKO vs ufcalendar KO; 83730 Rosas — Wiki KO vs UFC TKO; 85947 Jauregui — Wiki KO vs UFC TKO.
- **Batch 5:** 60275 Sadykhov — Wiki TKO vs Sherdog KO (Sherdog + Sadykhov's record table both KO; genuine Wikipedia-internal contradiction).
- **Batch 7:** 59964 Lopes, 59960 Pereira, 59961 Aspinall — all UFC 295, UFC scorecards opposite to Wikipedia on all three (the scorecards page uses "TKO (strikes)" / "KO (elbows)" loosely).
- **Batch 9:** 83890 Pyfer — Wiki TKO vs UFC official KO.
- **Batch 10:** 61687 Curtis — Wiki TKO vs Sherdog KO (**Wikipedia page never directly opened — sharpest open split**); 59480 Prachnio — Wiki TKO vs Sherdog KO.
- **Batch 11:** 65770 Nzechukwu, 65768 Kara-France, 83996 Pinheiro (Sherdog + fighter page KO vs DWCS table TKO — weakest), 65807 Hernandez — Wiki KO vs Sherdog TKO.
- **Batch 13 (14 — most of any batch):** 62141 Kattar, 62174 Munhoz, 58920 Jones (UFC official TKO vs Wiki KO), 65595 Ankalaev (Wikipedia-internal: event page KO vs fighter tables TKO), 65580 Krause, 62216 Perez, 62218 Vera, 62207 Dillashaw, 65502 Hooker, 65497 Rountree, 65498 Costa, 58733 Song Yadong, 58735 Song Kenan, 58732 Yan.
- **Batch 14:** 58870 Poirier vs Pettis (see Unresolved above).
- **Batch 15:** 62759 Dober, 50962 Taisumov — both Sherdog KO vs Wiki TKO.
- **Batch 16:** 63564 Mendes — Sherdog KO (verified by direct open) vs Wiki TKO.

Time-only disagreements (4): 59839 Edwards (Wiki 4:02 vs BEFN/UFC 4:04), 65772 Lemos (Sherdog 3:29 vs Wiki/BEFN 3:39), 65774 Jones (Sherdog 0:40 vs Wiki/BEFN 0:47), 64320 Stephens (Sherdog 3:32 vs Wiki/BEFN 3:23).

Pattern worth knowing: **UFC's own scorecards pages are a frequent disagree-er** — they use "TKO (strikes)" and "KO" loosely, and on UFC 295 they contradict Wikipedia on all three stoppages. Sherdog is the other main disagree-er, and it splits both ways (sometimes KO where Wikipedia says TKO, sometimes the reverse). Neither source is systematically "right"; the event-page ruling is what makes the dataset consistent, and it should be stated on the site if the split is published.

## Reliability judgement

**The split is usable, with the caveats below.** The classification itself is solid: 1,602 of 1,604 bouts have an explicit KO or TKO on a Wikipedia event page, and the KO/TKO prefix is the one detail Wikipedia's results tables record consistently across eras — including the oldest batch (2008–2013, Batch 16: all 50 resolved from directly opened pages, 0 unresolved), which the pilot had worried about most. The two unresolved bouts are not KO/TKO at all, which is a different problem (a misfiled method in the source data, not a missing method).

**The weak point is provenance, not classification.** Wikipedia rate-limited `browser.open` (429) heavily during the run, so a large share of bouts were classified from search-index copies of the Wikipedia Results tables rather than a fresh direct open. How much varies sharply by batch:

- Fully or mostly direct: Batches 1 (5/5 pages), 6 (35/35), 8 (29/29, after retries), 15 (110/110 pages), 16 (all 50), 10 (87/110 bouts), 12 (mostly direct).
- Heavily excerpt-based: Batch 9 (**none** directly opened), Batch 11 (21/110 direct), Batch 7 (5 pages direct), Batch 13 (2 pages direct), Batch 5 (1 event direct), Batch 4 (67/108 direct — 41 from excerpts), Batch 3 (83/108 direct — 25 provisional), Batch 14 (4 pages 429'd — 12 bouts from excerpts), Batch 2 (9 bouts from excerpts).

Counted in the consolidated file: **30 bouts flagged PROVISIONAL** in their notes (Batches 3 and 13, plus Batch 5's no-method bouts), **50 flagged CAVEAT** (Batch 4), **159 notes mention a 429**, **23 bouts have no Wikipedia URL recorded**, and **4 bouts have no Wikipedia method at all** (82829 Chokheli — TKO from Sherdog + UFC.com; 65829 Zaleski, 65830 Radtke, 65833 Mullins — TKO from UFC.com + Sherdog). The excerpt text is still Wikipedia's table text, and every excerpt-sourced bout was corroborated where the rules required it — but a direct-open re-verification pass over the provisional/caveat/no-URL bouts is the one remaining verification step before this is applied. The batches to prioritise for that pass are 9, 11, 7, 13 and 5, in that order.

**Second-source coverage is strong where it matters:** 366 checks (22.8% of bouts, well above the ~5% audit target), including every doctor/corner/retirement case, every 5:00 stoppage (34 in the run — doctor 34, corner/retirement 14, injury 21 by Wikipedia wording; all classified TKO per the rulings), and a ~5% random audit per batch. The 35 prefix disagreements are the honest uncertainty in the dataset: on those bouts, a reputable results table says the opposite, and the classification rests on the event-page-wins ruling rather than on agreement.

## What else the run turned up (BEFN data quality, not KO/TKO)

- **47 real round/time mismatches vs BEFN** (numeric comparison; the raw string count is higher because BEFN pads times like "04:58"). Only **1 round mismatch** (McGhee 59920: BEFN R2 vs Wiki R3, time matches) and **no winner mismatches**. 35 of the 47 are DWCS bouts off by 1–9 seconds (Batches 2 and 4); the largest are da Lapa 84178 (Wiki 0:19 vs BEFN 0:10, 9 s), Rowston 83999 (Wiki 2:58 vs BEFN 3:06, 8 s), Kavanagh 83992 and Shahbazyan 38994 (both exactly 10 s), Blaydes 65480 (Wiki/Sherdog 1:56 vs BEFN 1:39, 17 s — UFC.com itself is split on this one), Imavov 61688 (Wiki/Sherdog 4:42 vs BEFN 4:52, 10 s), Wood 62669 (Wiki 2:51 vs BEFN 2:44, 7 s). These are BEFN time-field corrections waiting to happen, separate from the KO/TKO split.
- **BEFN date offsets:** many US Saturday-night events are recorded in BEFN one day after the Wikipedia/US event date (timezone convention); Abu Dhabi/Sydney dates vary the other way. Not bout mismatches, but the convention should be pinned down before any date-based join.
- **BEFN event-name errors:** "Vancouver: De Ridder vs Hernandez" is actually de Ridder vs Allen (Batch 4); several UFC on Fox events labelled Fight Nights and TUF finales mislabelled (Batch 15); Nov 2022 "Lewis vs Spivac" is titled "Nzechukwu vs Cuțelaba" on Wikipedia (Batch 8).
- **Name variants** were matched on event + winner + round/time throughout (diacritics, hyphens, name order, married/maiden names, "King/Bobby Green", "Tina Black"/Machado). The Machado case (85938) is the only winner-name conflict with an official source.

## What remains unverified / next steps (proposals only)

1. **Luke's rulings:** the two Unresolved bouts (58870 Poirier vs Pettis — TKO per consensus or remove as submission; 65115 OSP vs Jimmo — exclude or reclassify as submission).
2. **Direct-open re-verification pass** over the provisional/caveat/no-URL bouts — priority Batches 9, 11, 7, 13, 5, then 3, 4, 14, 2 — once the Wikipedia 429 clears. The sharpest single item is Curtis vs Hawes (61687), where Sherdog says KO and the Wikipedia page was never directly opened.
3. **Scope decision for ingest:** the split as built covers UFC only. The 55 PFL ko_tko bouts in the same source file were not researched.
4. **Ingest design (not done here):** how the split flows into `scripts/build-ufc-stats.py` (METHODS `ko_tko -> "ko"`), per-fighter `winsBy`/`lossesBy`, `koWinShare`, the ratings driver, leaderboards and front-end labels — and whether the two submission-misfiles are corrected in the source data at the same time. The 47 BEFN time mismatches and the date/name errors above are separate corrections that could ride along or be left alone.
