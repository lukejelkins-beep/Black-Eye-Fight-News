# BEFN roadmap

The owner's running list of what is waiting, agreed, or still open, so nothing is forgotten.
Every Claude or Codex session should read this before starting work, and update it in the same PR when
an item ships, is agreed or is dropped. Decisions and their reasons still go in `docs/design/DECISIONS.md`;
this file only says where each thing is. Last updated 2026-12-05.

## 1. Built, waiting for the owner's "Merge N"
| PR | What | Notes |
| --- | --- | --- |
| Oddities action shots | UFC.com action photos for the 6 Oddities #1s that had none (McKinney, Jim Miller, Gutierrez, Lookboonmee, Matt Hughes, Jorge Rivera); also on their profiles | Owner asked 10 Dec and approved the photos (decision card). Checked by eye and at 390 and 1280 px. |
| News layout (BoxingScene ideas) | News for Boxing and MMA: photo-bleed cards (photo fades into the card), the rest as a fast text list with red times, Next fight nights strip (phone) / right rail (desktop); Sumo News gets the cards and list, no strip | Owner picked A + B + C on 10 Dec. Checked at 390 and 1280 px in headless Chrome; publisher photos blocked in the test container, held photos only. |
| Boxer profiles pilot | Boxer profiles like the UFC ones: full pro record (every bout), Honours (world titles by division), career numbers, CompuBox round by round on Stats. Pilot: Inoue, Canelo, Usyk, Stevenson, Benavidez (185 bouts) | Certified = Wikipedia + an official result per bout (owner, 10 Dec). #836 merged 10 Dec. Official results reader (#837): WBA master scores and IBF results certify 51 bouts (Inoue 17/33, Canelo 21/69, Usyk 9/25, Benavidez 3/33, Stevenson 1/25); match rule = winner, finish and round (owner, 10 Dec). WBC/WBO have no archive; NSAC PDFs start 2024; JBC keeps about a year. BoxRec is a primary source with one count (owner, 10 Dec): all 185 pilot bouts certified (Usyk–Mendoza date from BoxRec, owner ruling). Next: the full roster. |
| Instagram on profiles | Profile Instagram tab: the fighter's latest post and reel through Instagram's own embed, from the owner's Muse CSV (130 followed fighters, snapshot 9 Dec) | Build turns data/instagram/instagram-embeds.csv into the profile data; also on Fight Talk; Muse refreshes reach main automatically (owner's standing exception, CSV only) once the Mac job is installed. |
| #758 | UFC cards: Spivac vs Pinto off UFC Riyadh (5 Dec); Christopher Ewert replaces the injured Baisangur Susurkaev against Damian Pinas at UFC 335 (12 Dec) | Time-sensitive: Riyadh is 5 Dec. |
| #759 | "Time controlled by opponents" shown once, under Losing records (owner: "Keep Losing records only") | Values unchanged; Totals keeps 8 boards. |
| #760 | This roadmap update | Docs only. |
| #773 | Fight film: Classic knockouts strip (4 of the 100 KO clips a day); a BEFN KO clip leads on its result row | Checked at 390 and 1280 px. |
| Hub clips | Fighters hub "Their finishes" rail: latest finish clip of each featured fighter | Checked at 390 and 1280 px in headless Chrome. |
| #824 | "Who wins?" clips: only the two fighters picked (own finish, else the opponent being finished that way, else none); #817 and #823 merged 9 Dec | Checked at 390 and 1280 px. |
| KO clips 2 | 157 more UFC finish clips (2023–2025 yearly reels, Top Finishes 2023, Finishes You Forgot 2023, 100 Apex knockouts) on Watch, profiles, results and Hall of Fame | Checked at 390 and 1280 px in headless Chrome; clips spot-checked frame by frame on the Mac. |
| Action photo automation | Weekly list of roster and Fighters hub fighters missing an action or full-body photo; owner's Mac fetches from UFC.com on Tuesdays and pushes an intake branch; GitHub checks faces against headshots, records sources, opens a draft PR. Pilot: 8 full-body and 2 action photos | Pilot run end to end on 8 Dec; data-only, existing photo slots |
| #809 | Phone bottom menu: tabs spread evenly (bar was still laid out for 6), dark plate behind the active icon, less empty space under the labels (owner: "uneven and sort of odd") | Checked at 390 px (34 px safe area emulated) and 1280 px in headless Chrome. |
| MMA photo header | MMA pages open on a full-width action photo with the page name and tabs on it; tabs stay pinned while the photo scrolls away; lower jump rows light (owner picked option B) | Checked at 390 and 1280 px in headless Chrome. Boxing and Sumo unchanged. |
| #807 | Watch tab jump row; classic knockouts and submissions by technique moved from Analysis to Watch; Stats drops the Predictions teaser and UFC title fights coming up (repeats) | Checked at 390 and 1280 px in headless Chrome. |
| #806 | Fighters hub uplift: Hottest, Rising and Breakout as photo tiles (action photo, else full-body, else cut-out); action photos fill rails without a full-body cut-out and the Division pulse tiles; each fighter shown once | Checked at 390 and 1280 px in headless Chrome. |
| #805 | Menu B: five tabs Fights · Watch · Fighters · Stats · News; no Overview (site opens on Fights); Fight film is Watch; Predictions beside Upcoming/Results; sub-tab strips for Fighters, Stats, News | Checked at 390 and 1280 px in headless Chrome. |
| #802 | UFC Hall of Fame tab: inductees as photo tiles like BEFN Greats (owner: "very headshotty") | Checked at 390 and 1280 px in headless Chrome. |
| #800 | MMA Hall of Fame and Fight predictions: jump row, folded lists (builds on #799) | Checked at 390 and 1280 px in headless Chrome. |
| #799 | MMA Overview and Analysis: pinned jump row, folded lists, full-body champions rail, tabbed UFC title records | Checked at 390 and 1280 px in headless Chrome. |
| #835 | CompuBox round-by-round punch stats (total, jabs, power) for all 15 reports on CompuBox's site (28 Nov and 5 Dec cards, 30 boxers), checked against CompuBox fight totals and BEFN winners; weekly job saves new reports as a draft PR; data only, for the boxer profile Stats tab | Owner holds CompuBox permission. Career archive needs CompuBox's feed or ProBox permission for BoxingScene. docs/compubox-source.md |
| Batch 1 | CompuBox round-by-round stats for the five profile boxers from BoxingScene's archive: 37 more bouts (Canelo 16, Usyk 10, Benavidez 7, Inoue 5, Stevenson 4 in total), each passing the CompuBox sum checks; read by eye where OCR failed | Owner holds CompuBox and BoxingScene permission. ~830 non-profile reports wait for the next batches. docs/compubox-source.md |
| Batch 2 | CompuBox round-by-round stats for 43 more bouts (the newest BoxingScene reports, mostly 2025), each passing the sum checks; 7 left out with reasons in research/compubox-archive/needs-manual.tsv | Stacked on batch 1. docs/compubox-source.md |
| Batch 3 | CompuBox round-by-round stats for 50 more bouts (BoxingScene reports, Feb-Jul 2025), all passing the sum checks | Stacked on batch 2. docs/compubox-source.md |
| Batch 4 | CompuBox round-by-round stats for 41 more bouts (BoxingScene reports, mostly 2024), each passing the sum checks; 8 left out with reasons in research/compubox-archive/needs-manual.tsv | Stacked on batch 3. docs/compubox-source.md |
| Batch 5 | CompuBox round-by-round stats for 37 more bouts (BoxingScene reports, mid-2024 to mid-2025), each passing the sum checks; 12 left out with reasons in research/compubox-archive/needs-manual.tsv | Stacked on batch 4. docs/compubox-source.md |
| Batch 6 | CompuBox round-by-round stats for 45 more bouts (BoxingScene reports, Dec 2023 to Aug 2024), each passing the sum checks; 4 left out (logo images) with reasons in research/compubox-archive/needs-manual.tsv | Stacked on batch 5. docs/compubox-source.md |
| Batch 7 | CompuBox round-by-round stats for 36 more bouts (BoxingScene reports, Dec 2022 to Dec 2023), each passing the sum checks; 13 left out with reasons in research/compubox-archive/needs-manual.tsv | Stacked on batch 6. docs/compubox-source.md |
| Batch 8 | CompuBox round-by-round stats for 48 more bouts (BoxingScene reports, Nov 2021 to Dec 2022), each passing the sum checks; 1 left out (photo, no report) in research/compubox-archive/needs-manual.tsv | Stacked on batch 7. docs/compubox-source.md |
| Batch 9 | CompuBox round-by-round stats for 44 more bouts (BoxingScene reports, Aug 2020 to Aug 2021), each passing the sum checks; 5 left out (exhibitions, photos, one unconfirmed method) in research/compubox-archive/needs-manual.tsv | Stacked on batch 8. docs/compubox-source.md |
| Batch 10 | CompuBox round-by-round stats for 40 more bouts (BoxingScene reports, Dec 2018 to Aug 2020, plus Hagler-Hearns 1985), each passing the sum checks; 9 left out (photos, tables, unconfirmed results) in research/compubox-archive/needs-manual.tsv | Stacked on batch 9. docs/compubox-source.md |
| Batch 11 | CompuBox round-by-round stats for 37 more bouts (BoxingScene reports, Jan to Dec 2018), each passing the sum checks; 12 left out (photos, previews, tables, unconfirmed results) in research/compubox-archive/needs-manual.tsv | Stacked on batch 10. docs/compubox-source.md |
| Batch 12 | CompuBox round-by-round stats for 37 more bouts (BoxingScene reports, 2014 to 2017), each passing the sum checks; 12 left out (photos, tables) in research/compubox-archive/needs-manual.tsv | Stacked on batch 11. docs/compubox-source.md |
| Batch 13 | CompuBox round-by-round stats for 25 more bouts (BoxingScene reports, 2015 to 2016, plus Pryor-Arguello I), each passing the sum checks; 24 left out (logo-only images, tables, a photo, a duplicate, an amateur bout) in research/compubox-archive/needs-manual.tsv | Stacked on batch 12. docs/compubox-source.md |
| Batch 14 | No new bouts: the 49 BoxingScene articles from Apr 2014 to Jan 2015 carry only the site logo or a photo instead of a report; logged in research/compubox-archive/needs-manual.tsv so they are not fetched again | Stacked on batch 13. docs/compubox-source.md |
| Batch 15 | No new bouts: a sample of 44 articles from 2005 to 2014 are all logo images. The BoxingScene image run stops here; ~620 older articles left unfetched | Stacked on batch 14. docs/compubox-source.md |
| #777 | Sumo Overview: brief tiles all 3:4 so heads stay in; Rising stars, Insights and Fact of the basho as dark cut-out tiles like the photo tiles | Checked at 390 and 1280 px in headless Chrome. January watch and Explore unchanged. |

Merged 6 Dec 2026: #770 Fight film as a live finishes feed, UFC first; feed clips on result rows; film check every 10 minutes (owner: "Merge 770"); #772 Analysis "How fights ended" latest finishes as Fight film tiles (owner: "Merge 772").

Merged 4-5 Dec 2026: #739 spec for the Country and GOAT leaderboards; #740 Country leaderboards on MMA Analysis (the All-time greats boards were dropped as repeats of Career highs); #745 one more losing record, times taken down; #750 live UFC profile check fixed, and an unrated fighter shows a reviewed "Prospect" or "Contender" when "Established" is hidden (Lucas Fernando); #752 Michael McDonald as US in the country registry; #754 fighter profile: fewer repeats, leaderboard placings and all-time records, bigger desktop photo; #755 UFC market-odds blend fitted, so Past predictions has its file; #756 champion tiles count total days over every reign; #757 a fighter who has moved division shows where he fights now (Pereira). #748 (Mac photo run, review only) was closed after #751.

Merged 4 Dec 2026 (owner: "merge 743, 749, 751 and 753"): #743 past UFC predictions with betting prices and KO/TKO/SUB/DEC result chips everywhere (the odds fit then ran: #755); #749 this roadmap update; #751 Amin Bouazza's PFL placeholder rejected and PFL placeholders skipped; #753 Render recovery deploys the validated commit by API when `main` has moved (the `RENDER_API_KEY` Actions secret was added on 4 Dec; Render now shows API deploys of the validated commit).

Merged 4 Dec 2026: #747 Form needs 3 UFC fights in 36 months; 176 fighters lose Form (owner: "Merge 747 when green").

Merged 4-5 Dec 2026: #737 Menne and Bustamante photo swap; #738 BEFN score counts certified fights with round statistics; #741 every eligible UFC BEFN score since UFC 28; #742 flag SVGs for the new country codes; #744 country registry folded in (734 → 2,701 fighters); #746 Elijah Smith Form test re-baselined, which unblocked the hourly stats job. #696 and the Dependabot bumps #640–#644 were merged on 1 Dec.

Merged 4 Dec 2026: #736 Stats boards on phones: swipe one full-width board at a time, with dots (owner: "Merge 736").

Merged 4 Dec 2026: #734 UFC title reigns: days held and defences in Honours, opponent names link to profiles, four title record tables on MMA Analysis (owner: "Merge 734").

Merged 4 Dec 2026: #735 Losing records on the UFC stats boards: losses, KO/TKO and submission losses, losses in a row, times knocked down (owner: "merge 735").

Merged 3 Dec 2026: #733 UFC Riyadh main event now Adesanya vs Kopylov (Magomedov out); old poster removed (owner: "Merge 733").

Merged 3 Dec 2026: #732 60 more UFC cut-outs (59 retired, Sean Clancy Jr.) from photos already held (owner: "Merge 732").

Merged 3 Dec 2026: #731 Docs: #730 recorded as merged and the full-history rating decision (owner: "Merge 731").

Merged 3 Dec 2026: #730 Certified UFC results reach the losing fighter's profile and retired rating (Ronda Rousey 6–2) (owner: "Ok leave as is merge 730").

Merged 3 Dec 2026: #729 Retired fighters: percentiles and rank from their career peak, not their last fight (merged by the owner).

Merged 3 Dec 2026: #728 21 more current-UFC cut-outs from the owner's retake photos (owner: "Merge 728").

Merged 3 Dec 2026: #727 30 of #725's 59 photos as proper cut-outs from ESPN headshots, credited; replaces #725 (owner: "Merge 727").

Merged 3 Dec 2026: #706, #708, #711 and #715 (owner: "706 711 715 708 - merge all").

Merged 3 Dec 2026: #720 Profile photos for 215 retired UFC fighters; Cam Nelson, Joe Kropschot and Mehemmedeli Osmanli spelling aliases (owner: "Merge all of them").

Merged 3 Dec 2026: #724 Fight cards: 12 px corners on the Fights page; cards dated by the reader's day of the main card (owner: "Merge all of them").

Merged 3 Dec 2026: #723 Audit check no longer fails when only the audit date changes (owner: "Merge all of them").

Merged 3 Dec 2026: #721 Fighters hub: less noise, "How it's calculated", full-width header band, UFC champions moved here from Analysis, division menu (owner: "Merge 721").

Merged 3 Dec 2026: #717 Honours: classic UFC belt for titles won before 19 Jan 2019, and the BMF belt (owner: "Merge 717").

Merged 3 Dec 2026: #716 Sumo News photo-led, rikishi pictures from the Japanese headline, same lead, cards and timeline as Boxing and MMA (owner: "Merge 716"; live at c798e736).

Merged 1 Dec 2026: #693 Fighters hub controls and panels in the Sumo shape, page-pill row in sentence case (owner: "Merge 693").

Merged 1 Dec 2026: #691 same navigation icons and header shape on every sport (Sumo Overview house icon, Sumo phone News tab, top-bar grain, 8 px header controls; owner: "Merge 691").

Merged 1 Dec 2026: #692 old tests fixed, R1 gate retired; #687 result chips say KO, TKO, SUB, DEC. #684 stats boards on phones (owner: "Merge 684"). #674 belt for current champions, ties go to more fights, UFC record beside names (owner: "Merge 674"). #670 Fights as the #1 in each skill; listing test fix (owner: "Merge 670 when green"). #668 268 fallback photos for retired UFC fighters and `ufc-photo-credits.html` (owner: "Merge 668"; live at 7f8b1647). #667 career highs and Record book facts with retired fighters.

Merged 1 Dec 2026: #666 photos for 1,118 retired fighters (ESPN headshots, owner: "Merge 666 now").

Merged 1 Dec 2026 (owner: "Merge 656", then "Merge all five"): #656 retired fighters' ratings and career highs; #661 this roadmap; #665 rounds-won tile needs 27 judge-rounds; #662 percentage boards need attempts; #664 belt for former champions; #660 "(r. YYYY)" on the all-time boards.

## 2. Agreed, being built
- **UFC Hall of Fame** (owner, 5 Dec): official list plus BEFN Greats; class approved; data and page in #765. Then **Year in Review**, 2025 and 2026 first (DECISIONS, 5 Dec).
- **UFC Hall of Fame, more visual** (owner, 6 Dec): record wall, On course, featured action band and class-card action photos in #768. Still wanted: clean headshots for Severn, Rousey, Randleman, Pulver, Miletich, Maurice Smith, Rutten, Frye, Sakuraba; action shots for Machida, Teixeira, Couture. Then **Year in Review**, 2025 and 2026 first (DECISIONS, 5 Dec).
- **UFC Hall of Fame, Legends wall** (owner, 7 Dec): swipeable top 5, KO moments row, photo wall for 6 to 30 (DECISIONS, 7 Dec).
- **Photos for the 49 active UFC fighters without one**: the owner looks up ESPN ids on the Mac (`~/Desktop/BEFN-espn-ids-active.csv`), then `photo-runner.py espn-ids`, contact sheet, owner OK.
- **Fighter photos** (owner, 1 Dec): Sherdog added (owner holds Sherdog and Tapology rights); #703 adds 306 Sherdog photos. Still without a photo: 266 boxers (not on Sherdog; need more promoter press kits or the Wikipedia approval extended to boxing), 92 retired UFC, 52 other MMA, 26 active UFC (ESPN ids from the Mac or Tapology by hand). Tapology is never fetched automatically: its robots.txt blocks Claude and Anthropic crawlers.

## 3. Open questions for the owner
- Not going ahead (owner, 1 Dec): picks, round scoring and fan ratings. The plan stays on the branch of research PR #663 (closed); nothing is built until the owner reopens it.
- Answered 4 Dec: live site lag is fixed: #753 plus the `RENDER_API_KEY` Actions secret, checked with a live API deploy.
- Answered 3 Dec: Sumo article photos are not used; the Japanese headlines stay on the approved Google News method (Yahoo! News Japan, Nikkan Sports, Sports Hochi and Google News block Claude crawlers; the publishers that allow it carry too few sumo stories to be worth a new collector).
- Answered 1 Dec: interim-only champions get no belt; the retired marker stays "(r. 2022)"; the rounds-won minimum is 27 judge-rounds (three judged fights).

## 4. Old drafts to review or close
None. Audit of 4 Dec: every closed, unmerged PR has a reason; #726's 59 cut-outs went in through #727, #728 and #720's aliases, and the rest were left out on purpose (DECISIONS, 3 Dec). The branches `photos/tapology-alternates-20261204` (settled by #737) and `photos/mac-run` (#748, closed after #751) are done. Closed 1 Dec 2026 with the owner's OK: #95, #106, #109, #133, #196, #200, #207, #247, #410, #442, #495, #628, #654 (each with a note on why).
