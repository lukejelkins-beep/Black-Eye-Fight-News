# BEFN roadmap

The owner's running list of what is waiting, agreed, or still open, so nothing is forgotten.
Every Claude or Codex session should read this before starting work, and update it in the same PR when
an item ships, is agreed or is dropped. Decisions and their reasons still go in `docs/design/DECISIONS.md`;
this file only says where each thing is. Last updated 2026-12-01.

## 1. Built, waiting for the owner's "Merge N"
| PR | What | Notes |
| --- | --- | --- |
| #656 | Retired UFC fighters: BEFN, striking, wrestling, grappling and results ratings as of their last UFC fight; score chart and Career highs on their profiles; photo drop rules | Draft. Owner asked 30 Nov ("ratings for all retired fighters and give them the career highs"). |
| #660 | All-time boards show "(r. YYYY)" after fighters no longer active | "r." means no UFC fight in three years, not a confirmed retirement; wording can change. |
| #662 | Percentage boards need attempts behind them (takedown defence 20 attempts faced, etc.), scaled down for short windows | Owner chose "Minimum attempts" 1 Dec. Overlaps #628: the second to merge needs a data rebuild. |
| #664 | Small belt picture beside former UFC champions on the stats boards | Owner chose the belt picture 1 Dec. 109 fighters from Wikipedia's list of UFC champions. Overlaps #660 (same lines). |
| #628 | Skill top 10s beside the BEFN score; time windows rebuild the skill and Results boards; 12-month window takes 2 fights | Draft. Touches the same boards as the items in section 2: merge it first or rebase them. |
| #654 | Weekly UFC bonuses refresh | Bot PR, draft. |
| #640–#644 | GitHub Actions version bumps (Dependabot) | Check CI before merging. |

## 2. Agreed, being built
- **Fallback photos for the 551 retired fighters ESPN had no headshot for** (owner, 1 Dec): UFC.com first, then Wikimedia Commons; `scripts/retired-photo-fallback.py`, logs `photo-fallback-log.csv` (and `-agent2` for the second half). Next: look at a contact sheet, then put them through the photo runner (`drop --sport ufc`) like the ESPN set.
- **The 1,118 ESPN headshots of retired fighters** are on GitHub (#659, `archive/retired-fighter-photos/`). Next: the steps in `docs/handoff-20261201-retired-fighter-photos.md` ("After the upload"), which need #656 merged first.

## 3. Open questions for the owner
- Wording of the retired marker: "(r. 2022)" or "(last UFC 2022)" (see #660).
- Interim champions: belt picture too, a different mark, or none?

## 4. Old drafts to review or close
Drafts from 14–24 Nov that may be superseded: #95, #106, #109, #133, #196, #200, #207, #247, #410, #442, #495. Worth a pass to close what newer work replaced.
