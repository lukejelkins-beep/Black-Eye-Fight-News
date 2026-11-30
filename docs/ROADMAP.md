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
| #628 | Skill top 10s beside the BEFN score; time windows rebuild the skill and Results boards; 12-month window takes 2 fights | Draft. Touches the same boards as the items in section 2: merge it first or rebase them. |
| #654 | Weekly UFC bonuses refresh | Bot PR, draft. |
| #640–#644 | GitHub Actions version bumps (Dependabot) | Check CI before merging. |

## 2. Agreed, being built
- **Percentage boards need enough attempts** (owner, 1 Dec). Takedown defence, takedown accuracy, striking accuracy and the other % boards were topped by 100% from 3-fight careers. Each % board will need a minimum number of attempts behind it (e.g. opponents' takedown attempts for takedown defence), not more fights.
- **Former UFC champions get a small belt picture on the stats boards and leaderboards** (owner, 1 Dec, chose the belt picture over a text tag). Needs a reliable champion list (the fight data's title flag also marks TUF finale wins and misses titles before Nov 2000) and a DIRECTION.md change, because the belt picture was kept for current champions on profiles only.
- **Fallback photos for the 551 retired fighters ESPN had no headshot for** (owner, 1 Dec): UFC.com first, then Wikimedia Commons; `scripts/retired-photo-fallback.py`, logs `photo-fallback-log.csv` (and `-agent2` for the second half). Next: look at a contact sheet, then put them through the photo runner (`drop --sport ufc`) like the ESPN set.
- **The 1,118 ESPN headshots of retired fighters** are on GitHub (#659, `archive/retired-fighter-photos/`). Next: the steps in `docs/handoff-20261201-retired-fighter-photos.md` ("After the upload"), which need #656 merged first.

## 3. Open questions for the owner
- Wording of the retired marker: "(r. 2022)" or "(last UFC 2022)" (see #660).
- Interim champions: belt picture too, a different mark, or none?

## 4. Old drafts to review or close
Drafts from 14–24 Nov that may be superseded: #95, #106, #109, #133, #196, #200, #207, #247, #410, #442, #495. Worth a pass to close what newer work replaced.
