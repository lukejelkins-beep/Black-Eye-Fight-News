# BEFN roadmap

The owner's running list of what is waiting, agreed, or still open, so nothing is forgotten.
Every Claude or Codex session should read this before starting work, and update it in the same PR when
an item ships, is agreed or is dropped. Decisions and their reasons still go in `docs/design/DECISIONS.md`;
this file only says where each thing is. Last updated 2026-12-05.

## 1. Built, waiting for the owner's "Merge N"
| PR | What | Notes |
| --- | --- | --- |
| #696 | Stats boards on desktop: chips and one group at a time, Record book one row of four | Owner: "go 3". |
| #640–#644 | GitHub Actions version bumps (Dependabot) | Check CI before merging. |
| #737 | Photo swap: Dave Menne and Murilo Bustamante from the owner's Tapology pilot alternates; `photo-runner.py drop --replace` | Owner request 4 Dec; Tanner, Tank Abbott, Caol Uno keep their Sherdog photos. |
| (this PR) | Past UFC predictions with betting prices and a past-predictions table; result chips say KO/TKO/SUB/DEC everywhere (boxing too) | Owner requests 4 Dec. After merge, run the market-odds fit workflow to produce the past picks. |
| (other open PR) | Live BEFN score counts certified UFC fights that have UFCStats round statistics (José Aldo 2011-2014); score-history charts rebuilt from the start | Owner request 4 Dec ("Count them"). |
| #739 | Spec for the Country and All-time greats (GOAT) leaderboards; all 7 decisions ruled | Docs only; merge with or before #740. |
| #740 | Country and GOAT leaderboards on MMA Analysis | Was red on 4 Dec: the Elijah Smith Form test (fixed by #746) and the profile-integrity "Top 10s view should show a card for every board" check; re-run CI and look at the second before merging. #744 has since added 1,967 country entries. |
| #745 | Two more losing records on the UFC stats boards (time controlled by opponents, times taken down) | |
| #743 | Past UFC predictions with betting prices (section hidden until the fit workflow writes its file), and KO/TKO/SUB/DEC chips on every result | Owner, 4 Dec: keep both features. Main merged in and the duplicate Form test fix dropped; tests and release readiness pass; chips checked at 390 and 1280 px. After merge, run *UFC market odds fit (draft PR)*. Also lists possible card changes (Spivac vs Pinto, Pinas vs Ewert/Susurkaev). |
| #750 | Live UFC profile check fixed: in-site opponent links, the belt and stage after the Honours redesign, and a wait that passed too early (the Elijah Smith "TKO" and Fights-by-year failures were timing) | Passed twice against the live site. Owner question in it: should an unrated fighter show "Prospect" when the "Established" stage is hidden (Lucas Fernando)? |
| #751 | Mac photo run of 4 Dec: Amin Bouazza's staged image was PFL's placeholder silhouette, so it is rejected and the PFL fetcher now skips placeholders; Baatarkhuu was already on main; the three Wikimedia boxers already have Getty photos | Follow-up to review PR #748 (closed). No photo changes on the site. |
| #753 | Render recovery deploys the validated commit through the Render API even when main has moved (the live-site lag) | Does nothing until a `RENDER_API_KEY` Actions secret is added; steps in the PR. |
| #752 | Country registry: Michael McDonald as US | |
| (this PR) | This roadmap brought up to date | |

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
- **Photos for the 49 active UFC fighters without one**: the owner looks up ESPN ids on the Mac (`~/Desktop/BEFN-espn-ids-active.csv`), then `photo-runner.py espn-ids`, contact sheet, owner OK.
- **Fighter photos** (owner, 1 Dec): Sherdog added (owner holds Sherdog and Tapology rights); #703 adds 306 Sherdog photos. Still without a photo: 266 boxers (not on Sherdog; need more promoter press kits or the Wikipedia approval extended to boxing), 92 retired UFC, 52 other MMA, 26 active UFC (ESPN ids from the Mac or Tapology by hand). Tapology is never fetched automatically: its robots.txt blocks Claude and Anthropic crawlers.

## 3. Open questions for the owner
- **Live site lag** (found 4 Dec): fixed in #753 once a `RENDER_API_KEY` Actions secret is added (Render → Account Settings → API Keys; GitHub → Settings → Secrets and variables → Actions).
- Not going ahead (owner, 1 Dec): picks, round scoring and fan ratings. The plan stays on the branch of research PR #663 (closed); nothing is built until the owner reopens it.
- Answered 3 Dec: Sumo article photos are not used; the Japanese headlines stay on the approved Google News method (Yahoo! News Japan, Nikkan Sports, Sports Hochi and Google News block Claude crawlers; the publishers that allow it carry too few sumo stories to be worth a new collector).
- Answered 1 Dec: interim-only champions get no belt; the retired marker stays "(r. 2022)"; the rounds-won minimum is 27 judge-rounds (three judged fights).

## 4. Old drafts to review or close
None. Audit of 4 Dec: every closed, unmerged PR has a reason; #726's 59 cut-outs went in through #727, #728 and #720's aliases, and the rest were left out on purpose (DECISIONS, 3 Dec). The branches `photos/tapology-alternates-20261204` (settled by #737) and `photos/mac-run` (#748, closed after #751) are done. Closed 1 Dec 2026 with the owner's OK: #95, #106, #109, #133, #196, #200, #207, #247, #410, #442, #495, #628, #654 (each with a note on why).
