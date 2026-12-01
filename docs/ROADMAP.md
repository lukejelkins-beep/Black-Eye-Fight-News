# BEFN roadmap

The owner's running list of what is waiting, agreed, or still open, so nothing is forgotten.
Every Claude or Codex session should read this before starting work, and update it in the same PR when
an item ships, is agreed or is dropped. Decisions and their reasons still go in `docs/design/DECISIONS.md`;
this file only says where each thing is. Last updated 2026-12-01 (late evening).

## 1. Built, waiting for the owner's "Merge N"
| PR | What | Notes |
| --- | --- | --- |
| #696 | Stats boards on desktop: chips and one group at a time, Record book one row of four | Owner: "go 3". |
| #640–#644 | GitHub Actions version bumps (Dependabot) | Check CI before merging. |

Merged 1 Dec 2026: #693 Fighters hub controls and panels in the Sumo shape, page-pill row in sentence case (owner: "Merge 693").

Merged 1 Dec 2026: #691 same navigation icons and header shape on every sport (Sumo Overview house icon, Sumo phone News tab, top-bar grain, 8 px header controls; owner: "Merge 691").

Merged 1 Dec 2026: #692 old tests fixed, R1 gate retired; #687 result chips say KO, TKO, SUB, DEC. #684 stats boards on phones (owner: "Merge 684"). #674 belt for current champions, ties go to more fights, UFC record beside names (owner: "Merge 674"). #670 Fights as the #1 in each skill; listing test fix (owner: "Merge 670 when green"). #668 268 fallback photos for retired UFC fighters and `ufc-photo-credits.html` (owner: "Merge 668"; live at 7f8b1647). #667 career highs and Record book facts with retired fighters.

Merged 1 Dec 2026: #666 photos for 1,118 retired fighters (ESPN headshots, owner: "Merge 666 now").

Merged 1 Dec 2026 (owner: "Merge 656", then "Merge all five"): #656 retired fighters' ratings and career highs; #661 this roadmap; #665 rounds-won tile needs 27 judge-rounds; #662 percentage boards need attempts; #664 belt for former champions; #660 "(r. YYYY)" on the all-time boards.

## 2. Agreed, being built
- **Photos for the 49 active UFC fighters without one**: the owner looks up ESPN ids on the Mac (`~/Desktop/BEFN-espn-ids-active.csv`), then `photo-runner.py espn-ids`, contact sheet, owner OK.
- **Retired-fighter photos** (owner, 1 Dec): the ESPN set and 268 fallback photos (UFC.com, Wikipedia) are on the site. Still open: 278 fighters with no photo found anywhere; 3 held for the owner (Henrique da Silva / Luis Henrique share one UFC image; Bruno Gustavo da Silva may duplicate the active Bruno Silva). Retried 1 Dec (late): UFC.com answers 403 to the cloud container, so Billy Miles, Brandon Melendez and Lance Gibson wait for a run from the Mac. Jonathan Goulet, Kalib Starnes and Mike Whitehead have only Commons photos under 400 px (312, 342, 209 px) and Mike van Arsdale only a non-free en.wikipedia file: owner to say whether the 1 Dec Wikipedia approval should cover them (`retired-photo-fallback.py --wikimedia-only --wikipedia-approved --names ...`), then contact sheet as before.

## 3. Open questions for the owner
- Not going ahead (owner, 1 Dec): picks, round scoring and fan ratings. The plan stays on the branch of research PR #663 (closed); nothing is built until the owner reopens it.
- None open. Answered 1 Dec: interim-only champions get no belt; the retired marker stays "(r. 2022)"; the rounds-won minimum is 27 judge-rounds (three judged fights).

## 4. Old drafts to review or close
None. Closed 1 Dec 2026 with the owner's OK: #95, #106, #109, #133, #196, #200, #207, #247, #410, #442, #495, #628, #654 (each with a note on why).
