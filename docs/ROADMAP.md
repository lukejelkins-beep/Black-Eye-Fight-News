# BEFN roadmap

The owner's running list of what is waiting, agreed, or still open, so nothing is forgotten.
Every Claude or Codex session should read this before starting work, and update it in the same PR when
an item ships, is agreed or is dropped. Decisions and their reasons still go in `docs/design/DECISIONS.md`;
this file only says where each thing is. Last updated 2026-12-01 (evening).

## 1. Built, waiting for the owner's "Merge N"
| PR | What | Notes |
| --- | --- | --- |
| #670 | Fights as the #1 striker, grappler, wrestler and results (All-time career highs); official-listing test compares up to the frozen roster date | Owner chose "PR, wait for Merge". |
| #628 | Skill top 10s beside the BEFN score; time windows rebuild the skill and Results boards; 12-month window takes 2 fights | Draft. Needs a board-data rebuild after #662. |
| #654 | Weekly UFC bonuses refresh | Bot PR, draft. |
| #640–#644 | GitHub Actions version bumps (Dependabot) | Check CI before merging. |

Merged 1 Dec 2026: #667 career highs and Record book facts with retired fighters (owner: "Merge 667 now"); #666 photos for 1,118 retired fighters (ESPN headshots, owner: "Merge 666 now").

Merged 1 Dec 2026 (owner: "Merge 656", then "Merge all five"): #656 retired fighters' ratings and career highs; #661 this roadmap; #665 rounds-won tile needs 27 judge-rounds; #662 percentage boards need attempts; #664 belt for former champions; #660 "(r. YYYY)" on the all-time boards.

## 2. Agreed, being built
- **Photos for the 49 active UFC fighters without one**: the owner looks up ESPN ids on the Mac (`~/Desktop/BEFN-espn-ids-active.csv`), then `photo-runner.py espn-ids`, contact sheet, owner OK.
- **Fallback photos, next step:** 263 found (220 UFC.com, 43 Wikimedia/Wikipedia) zipped on the Mac at `assets/fighter-portraits/fallback-photos.zip` (SHA-256 29f7385d…5626). The Mac's Claude Code sandbox must allow github.com (owner edits `~/.claude/settings.json` on the Mac: `sandbox.network.allowedDomains`), then it is pushed as branch `photos-fallback`, staged, contact sheet, owner OK. Wikimedia credits on the credits page only.
- **Fallback photos for the 551 retired fighters ESPN had no headshot for** (owner, 1 Dec): UFC.com first, then Wikimedia Commons; `scripts/retired-photo-fallback.py`, logs `photo-fallback-log.csv` (and `-agent2` for the second half). Next (owner chose 1 Dec): a contact sheet of every fallback photo for the owner's OK, then the approved ones and the 1,118 ESPN headshots through the photo runner (`drop --sport ufc`).

## 3. Open questions for the owner
- None open. Answered 1 Dec: interim-only champions get no belt; the retired marker stays "(r. 2022)"; the rounds-won minimum is 27 judge-rounds (three judged fights).

## 4. Old drafts to review or close
Drafts from 14–24 Nov that may be superseded: #95, #106, #109, #133, #196, #200, #207, #247, #410, #442, #495. Worth a pass to close what newer work replaced.
