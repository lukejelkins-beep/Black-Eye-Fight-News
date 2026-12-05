# UFC external credentials pipeline (research only)

Records what each approved UFC fighter has done in wrestling, grappling, judo, kickboxing, boxing, BJJ and sambo, with a source for every claim. It is not wired into any rating, certificate or score. Since 30 Nov 2026 the 783-fighter programme is shown on fighter profiles through reader copies (see Files). Credential bonuses stay off (see `ufc-v4-staged-release-control.md`). Unknown or unresearched is never "none".

## Files
- `scripts/ufc-credentials-schema.mjs` — schema constants, claim and record validator, directory check. Offline.
- `scripts/ufc-credentials-run.mjs` — runner (queue, parallel workers, checkpoints, resume, run log).
- Research folders (owner, 24 Nov 2026: research lives under `research/`, outside the site build): `research/ufc-credentials-pilot/` (the 25-fighter pilot, all disciplines) and `research/ufc-ncaa-credentials/` (NCAA wrestling). Each holds `<slug>.json`, one file per fighter, roster slug as is.
- `<research folder>/_runs/<run id>/` — `checkpoint.jsonl`, `requests.jsonl` (one line per HTTP request with tokens, searches, cost estimate) and `run-log.json` (totals per pass, outcomes, budget used).
- `research/ufc-credentials-pilot/_skip-duplicate-identities.json` — extra slugs to skip (read from the run's output folder). The runner also skips every `-N` slug and its base slug.
- `research/ufc-credentials-pilot/_pilot.json` — the 25-fighter pilot. The `focus` and `ownerCheck` notes are my recollection for the owner to check; they are never sent to a model and are not evidence.
- `data/ufc-credentials/<slug>.json` — the full 783-fighter programme (owner handover, 30 Nov 2026), one file per approved-roster fighter, validated with the research folders. `loneer-kavanagh.json` is filed under a spelling of roster slug `lone-er-kavanagh` (`FILE_SLUG_ALIASES` in the runner).
- `scripts/build-ufc-credentials-display.mjs` — builds the reader copies the site reads, `data/ufc-credentials-display/<profile slug>.json`, with no notes, sources-checked lists or run history; `--check` fails if they are stale. Display only: no rating, score or certificate reads them.
- Rulings: see "Rulings applied in the files" below; for a belt or title conflict, file the current rank and flag `conflict`.
- Tests: `tests/test-ufc-credentials-display.mjs` (reader copies, slugs, profile rendering), `tests/test-ufc-credentials-schema.mjs`, `tests/test-ufc-credentials-run.mjs` (`node --test`, no network).

## Record
Per discipline: `status` (`none_found`, `claimed`, `verified`, `unknown`), `levels` (derived from claims, from the fixed list below), `claims[]`, and `sources_checked[]`.
A claim: `text` (own words, under 300 characters), `source_url`, `source_name`, `tier` (A/B/C), `retrieved` (date), `year` (or null), `level`, optional `level_note`, computed `display` (`claimed` for Tier C, `sourced` otherwise) and, after pass 3, `audit`.
Fighter level: `identity` (`confirmed` or `unclear`), `flags[]` (`conflict`, `thin_sources`, `identity_unclear`, `needs_escalation`), `history[]` (pass, model, effort, request and token counts), `audit`, `rejected_claims[]`, `validation` (what was dropped and why).
Top-level optional `other_titles[]`, placed right after `disciplines`, holds titles with no discipline slot — amateur MMA, pankration, karate, kung fu, Tang Soo Do, hand-to-hand combat, Kudo. Each entry: `title` (own words, under 300 characters, no quoted span of five or more words), optional `body` (the art label), `source_url`, `source_name`, `retrieved` (date), `year` (or null). Every entry needs an http(s) source; titles earn no discipline status. Never write an empty `other_titles` array.

Top-level optional `other_titles[]`, placed right after `disciplines`, holds titles with no discipline slot — amateur MMA, pankration, karate, kung fu, Tang Soo Do, hand-to-hand combat, Kudo. Each entry: `title` (own words, under 300 characters, no quoted span of five or more words), optional `body` (the art label), `source_url`, `source_name`, `retrieved` (date), `year` (or null). Every entry needs an http(s) source; titles earn no discipline status. Never write an empty `other_titles` array. The validator checks them (`validateOtherTitle`); profiles show them as reported, in a card for their sport.

Level list: `youth`, `high_school`, `ncaa_d1`, `ncaa_other`, `national_team`, `national_champion`, `continental_medal`, `world_medal`, `olympic`, `pro`, `belt_white|blue|purple|brown|black|coral|red`, `other` (needs `level_note`). A discipline lists every level its claims show; it does not pick one "highest", because `pro` and belts are not on the same ladder.

## Rulings applied in the files — 30 Nov 2026
The owner's decisions on the three open rulings, applied by the research programme to the 783 files (transfer of 30 Nov 2026):
- Ruling 1 — titles with no discipline slot get the top-level `other_titles` field described in Record above; the title text moves out of the discipline note it lived in.
- Ruling 2 — Sanda and Muay Thai both map into kickboxing, with a retro-fix pass over Batches 3–5 and later notes-only cases.
- Ruling 3 — training-only claims become notes only, not claims. The display build still drops any claim that only says the fighter trained, took up or grew up with a sport (`trainingOnly()`), as a guard.


Where they stand (2 Dec 2026):
- The runner's system prompt carries all three rulings (`RULINGS` in `scripts/ufc-credentials-run.mjs`) and its reply template asks for `other_titles`; pass 1 records and the pass 2 input keep them. The validator also reports a saved file whose `other_titles` is not normalised (for example an empty array).
- The 733 records from the 29 Nov full-roster pass were written before the rulings, so most still hold Muay Thai, Sanda and no-slot titles as notes. Only 16 have `other_titles` and 11 cite Ruling 2.
- `node scripts/ufc-credentials-rulings-worklist.mjs --write` lists what is left in `data/ufc-credentials/_rulings-worklist.json` (each hit with its note or claim) and writes a slug list to `data/ufc-credentials-rulings-retrofix.json` for `--cohort`. On 2 Dec: 135 fighters (Ruling 1: 28, Ruling 2: 75, Ruling 3: 43). The matching is by wording, so read the hits before spending calls: some Ruling 2 hits are a Muay Thai style or gym with no result, and some Ruling 3 hits are real school competition.
- The retro-fix itself is a model run (pass 2 style, one call per fighter) and needs the owner's budget approval before it starts.
- Round 1 (Muse, finished 2 Dec 2026): 127 fighters changed. The records were edited directly rather than imported from `replies/`, so there is no checkpoint log, the history says `claude-sonnet-5-5`, and the audit Muse reported (36/36) has no trace on disk. All 783 records validate.
- The validator, runner and worklist now use the local calendar date. Before this, claims dated in Melbourne in the morning counted as "in the future" in UTC and were dropped.

## Rulings — 2 Dec 2026
- Ruling 4: Taekwondo results, titles and belts count as kickboxing, filed like Ruling 2 (owner chose this over other_titles).
- Professional MMA titles (Invicta, LFA, BAMMA, C3 and similar) are out of scope: no claim and no other_titles entry; a note may mention them.
- Ruling 2 already covers Muay Thai ranks and belts, so they are filed as kickboxing.
- Round 2 for Muse: 39 fighters (Ruling 1: 1, Ruling 2: 17, Ruling 3: 16, Ruling 4: 5) in `data/ufc-credentials/_handover/rulings-retrofix-2/`.

- The one record saved under the wrong slug (`loneer-kavanagh`) now uses the roster slug `lone-er-kavanagh`.

## What the validator enforces
- A claim without an http(s) URL, a tier A/B/C or a real retrieved date (not in the future) is dropped, as is one with no source name, a level outside the list, search-engine URLs, text over 300 characters, or a quoted span of five or more words (copied wording).
- Tier A is kept only for governing-body or database hosts (IJF, JudoInside, UWW, NCAA, FIAS/sambo.sport, IBJJF, BoxRec, ADCC, Olympics/Olympedia, World Boxing, WAKO, IFMA, IMMAF, USA Wrestling, Team USA, USA Judo). Any other host labelled A is held at B. Wikipedia, Wikidata, Reddit, social media, YouTube and similar are held at C.
- Status can only be lowered: `verified` needs a Tier A claim or two Tier B claims on different hosts; otherwise `claimed`. No valid claim means `unknown`. `none_found` needs at least one dated `sources_checked` entry, otherwise `unknown`; if claims contradict it the fighter gets `conflict`. Unclear identity caps every discipline at `claimed`. An `unreachable` pass-3 claim no longer counts toward `verified`; a `refuted` one is removed and kept in `rejected_claims`.
- All seven disciplines are always present; a missing one is `unknown`.
- `npm`-free check of saved files: `node scripts/ufc-credentials-schema.mjs` fails if a file is hand-edited, misnamed, outside the approved roster, or not in normalised form.

## NCAA wrestling and college athletics sites (owner, 24 Nov 2026)
- An NCAA claim (`ncaa_d1` or `ncaa_other`) can carry `ncaa_division` (I, II, III; implied I for `ncaa_d1`) and `ncaa_result`: `participant` (on the team), `all_american`, `finalist`, `champion`. Junior college (NJCAA) and NAIA are not NCAA: level `other` with `level_note` "NJCAA" or "NAIA".
- A college's own athletics site (a reviewed host in `research/ufc-ncaa-credentials/_school-athletics-hosts.json`, e.g. gopsusports.com) is Tier A for `participant` only. All-American, finalist and champion still need ncaa.com / ncaa.org or two independent Tier B outlets. Add a host to that file only after checking it is the school's official athletics site.
- The roster is every certified profile fighter: the frozen 783, the 24 Nov extension cohort and the weekly rolling cohort. Duplicate identities are skipped only where certification has not settled them; the three confirmed alias slugs (`bruno-silva`, `hyunsung-park`, `carlos-hernandez-7`) are researched under their certified slug.
- `--disciplines wrestling` limits a run to wrestling; the other disciplines stay `unknown`. A plan-only run (`--emit-prompts` / `--from-dir`) makes no model call, so the 25-fighter API budget guard does not apply to it.

## Running
A run other than `--pilot` must name its folder with `--out research/<folder>`.
```bash
export PATH=~/.local/opt/node-v22.23.5-darwin-arm64/bin:$PATH
npm install --no-save @anthropic-ai/sdk          # not a repo dependency, on purpose
node scripts/ufc-credentials-run.mjs --pass 1 --pilot --max-calls 80 --workers 4 --dry-run
node scripts/ufc-credentials-run.mjs --pass 1 --pilot --max-calls 80 --workers 4 --run-id pilot-1
node scripts/ufc-credentials-run.mjs --pass 2 --pilot --max-calls 60 --run-id pilot-2
node scripts/ufc-credentials-run.mjs --pass 3 --pilot --max-calls 60 --run-id pilot-3 --sample 0.075 --seed pilot
```
Add `--resume` with the same `--run-id` to continue after an interruption. Credentials come from the Anthropic SDK's usual environment only.

Guards: `--max-calls` is mandatory and counts every HTTP request including `pause_turn` continuations; more than 25 fighters is refused unless `BEFN_CREDENTIALS_APPROVED_CALLS` (the owner's approved budget) is at least `--max-calls`; there is no all-roster mode; slugs must be in the approved 783; duplicate-identity slugs are skipped.

## Running without the API (plan-only)
`--emit-prompts DIR` writes one prompt file per fighter for the chosen pass and makes no call. A person or Claude Code subagents answer each prompt with the JSON object into `DIR2/<slug>.json`, then `--from-dir DIR2` ingests them through the same validator, checkpoints and run log (no tokens or cost are recorded). The 22 Nov pilot ran this way; see `research/ufc-credentials-pilot/RESEARCH-RESULTS.md`.

`none_found` requires a dated `sources_checked` entry with a URL on a governing-body or database host (the Tier A list); a UFC page, Wikipedia or Boxerbook alone gives `unknown`.

## Not verified yet
- The live request shape (`web_search_20260209` and `web_fetch_20260209` tools, `output_config.effort`, server-side fallbacks beta) has not been exercised: no API credentials were available in the session that built this. Tests use a fake model. `--no-fallbacks` drops the fallbacks beta if the API rejects it.
- Prices in `PRICES` are from the cached Anthropic price list; the web-search price per query is an assumption. Costs are estimates until compared with the console.
- Precision on the pilot is unknown until the pilot runs.

## Boxerbook MCP (checked 22 Nov 2026)
Professional boxing only, looked up by name, one fighter at a time, not for bulk copying. Of four names tried: Holly Holm returned a full record (34-4-3), Valentina Shevchenko a 2-0 professional record, Alex Pereira an entry with no record, and Petr Yan nothing. It cannot answer amateur boxing, which is most of what a UFC fighter's "boxing" credential is, and a name match can be the wrong person. Decision: boxing stays in the model prompt; Boxerbook is for cross-checking professional records by hand in the pilot review. The runner cannot call an MCP server.

## Round 2 — 5 Dec 2026
- 39 fighters, researched by Claude Code subagents from `--emit-prompts` files and imported with `--from-dir --model-label claude-code-subagents`; run log in `data/ufc-credentials/_runs/rulings-retrofix-2-claude/` (39 ok, 0 invalid, no API calls).
- Clayton Carpenter corrected by hand after import (grappling world titles kept; Pankration titles in `other_titles`).
- The worklist still lists 15 fighters, all read and left unchanged: team selections, places, ranks and Muay Thai facts already filed (wording matches only).
- The three open owner questions were answered the same day; see "Rulings — 5 Dec 2026".

## Rulings — 5 Dec 2026
- Ruling 5: combat sambo counts as sambo, filed under sambo with "combat sambo" named in the claim text. All 49 combat sambo claims already followed this, so no record changed.
- Ruling 6: amateur MMA titles and medals (IMMAF, GAMMA, a promotion's amateur belt) go in `other_titles`; a bare amateur win-loss record does not. Removed from José Ochoa (nine amateur wins) and Levi Rodrigues Jr. (7-0 record).
- Ruling 7: high-school wrestling is a claim only with a result (state or national placing, state title, state qualification or a stated record). 27 claims with no result were removed from 21 fighters, including Daniel Pineda and Payton Talbott; 14 wrestling sections fell to unknown and two (Hyder Amil, Jean-Paul Lebosnoyani) from verified to claimed.
- All three are in the runner's `RULINGS`, so new research follows them.
