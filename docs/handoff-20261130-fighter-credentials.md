# Handoff: BEFN fighter credentials — research complete, please wire them into fighter profiles

Paste this into a new Claude Code chat in befn-qa to continue. Repo: `lukejelkins-beep/Black-Eye-Fight-News`, local checkout `~/Documents/ChatGPT/fight website/befn-qa`.

## Rules that apply to every change
- Read `AGENTS.md`, `CLAUDE.md` and `docs/design/README.md` (+ DIRECTION.md, WORKING-AGREEMENT.md, DECISIONS.md) first.
- **Nothing merges to `main` until the owner says "Merge N".** Open a PR, say how it was verified and what was not, then wait.
- Visual changes: check in a real browser at **390 px and 1280 px**, put screenshots in the PR, record the decision in `docs/design/DECISIONS.md`.
- Take colours, fonts, radius and spacing only from the DIRECTION.md tokens, through the CSS variables. Never hard-code a new value, and never copy colours from an older page that predates the current palette.
- **No new paid provider workers.** Use saved data or free sources.

## What Muse has completed (research only — no BEFN code or data files were changed by Muse)
- Sporting credentials for **all 783 fighters** on the approved roster, researched one by one in 32 batches (25 per batch, final batch 8) and filed as one JSON per fighter in `data/ufc-credentials/` (783 files). Every file was validated against the schema before filing; every claim carries a source URL, a tier, a retrieval date and a level.
- Schema and validator: `scripts/ufc-credentials-schema.mjs`. Pipeline doc (research runner, tiers, levels, flags): `docs/ufc-credentials-pipeline.md`.
- Seven disciplines per fighter: wrestling, grappling, judo, kickboxing, boxing, bjj, sambo. Nothing else is in the files — see "Open rulings" below for what was deliberately left out.
- The files are marked `"nonproduction": true` (research data, not yet wired into any page, rating or score). Do not flip that flag without the owner.
- Programme-wide verified/claimed/unknown totals were not tallied by Muse — compute them from the files in the PR (one script over `data/ufc-credentials/*.json`) and report them.

## Data semantics — read this before rendering anything
Each file: `slug`, `name`, `identity: {status, note}`, `researched`, `flags: []`, `disciplines: {<7 keys>}`. Each discipline: `status`, `levels`, `claims: []`, `sources_checked: []`, `note`. Each claim: `text`, `source_url`, `source_name`, `tier`, `retrieved`, `year` (null when the source shows none), `level`, optional `level_note`, `display`.

- **Status.** `verified` = a Tier A claim, or two Tier B claims on different hosts. `claimed` = at least one claim, weaker evidence (usually one Tier B claim, e.g. a UFC Q&A line). `unknown` = no claim found — render **nothing**, never "no credential" or an empty tile.
- **Tiers.** A = governing-body database (IBJJF, UWW, NCAA.com, IJF, JudoInside, FIAS/sam­bo.sport, BoxRec, ADCombat, WAKO, Olympics/Olympedia, etc.). B = editorial or UFC (UFC athlete pages, Sherdog, Cageside Press, MMAmania, FloGrappling, ONE FC, Dynes Pressbox, etc.). C = Wikipedia, social, self-published/gym pages.
- **Levels.** `belt_white|blue|purple|brown|black|coral|red`, `national_champion`, `continental_medal`, `world_medal`, `olympic`, `pro`, `ncaa_d1`, `ncaa_other`, `national_team`, `high_school`, `youth`, `other` (always with a `level_note` explaining it). Never `world_champion` / `regional_champion` — those levels do not exist in the data.
- **Flags (file level).** `conflict` = sources disagree (e.g. two belt ranks). Show the disagreement — do not pick one side silently. `thin_sources` = single-source discipline(s); show with care, keep the source visible. `identity_unclear` = identity not fully pinned down; do not present the file's contents as certain. `needs_escalation` = an unresolved item; do not present it as settled.
- **Claims are the source of truth.** Do not re-research credentials. If a file looks wrong, flag it in the PR; do not silently re-research or invent a rank, a year, or a body the source does not show. Years are null unless the source page's visible text shows one.
- **Slug matching.** Files are keyed by approved-roster slug. Watch the variants: `loneer-kavanagh.json` covers roster fighter `lone-er-kavanagh`; `carlos-hernandez-7` and `waldo-cortes-acosta-2` are roster slugs. The profile JS normalises names (`norm()`); match slugs carefully and report any fighter whose credentials file does not resolve to a profile.

## What needs doing on the website
1. **Wire the credentials into fighter profiles.** Profiles render from `assets/fighter-stats-profile.js` (the fighter dialog, nine stat tiles). Add a credentials section per fighter, driven by `data/ufc-credentials/<slug>.json`. The nine stat tiles stay as they are — add credentials as a distinct section; do not cram them into the stat tiles unless the design direction says so.
2. **Make the design consistent.** The owner can still see old tile designs for BJJ belts etc. on the site. Audit the site for any legacy belt/credential tiles and replace them with the single new design, built on the DIRECTION.md tokens and the current profile stylesheets (`assets/fighter-profile-v3-layout-preview.css`, `assets/fighter-profile-pro.css`). One design for every discipline and every belt — no legacy variants left visible.
3. **Render the statuses honestly.** Verified shows confidently with its source; claimed shows as claimed with its source; unknown shows nothing; conflict surfaces both sides; thin_sources stays visibly single-sourced. A fighter with all seven disciplines unknown must not look like a fighter with no background — show nothing misleading.
4. **Credentials are display-only.** They are not wired into any rating, score or leaderboard, and this PR must not change any rating. If a rating use is ever wanted, that is a separate owner decision.
5. **Tests.** Add coverage for the loader/mapping (slug resolution, status rendering, conflict/thin_sources handling, all-unknown fighters); keep CI green. Rebuild/serve the site and check the profiles in a real browser at 390 px and 1280 px.
6. Open a PR, say how it was verified and what was not, then wait for "Merge N".

## Open rulings — do not decide these
The owner has not ruled on the following; the data files contain only the seven disciplines above. Do not add new disciplines, re-map anything, or present these items as credentials:
- Sanda / Muay Thai — not mapped into kickboxing (many fighters have Sanda or Muay Thai titles that are not filed).
- Amateur-MMA titles — no slot.
- Pankration, karate, kung fu, Tang Soo Do, taekwondo, hand-to-hand combat, Kudo, capoeira, Japanese Jiu Jitsu, Limalama, sumo, Ssireum, Unifighting, savate, Kempo, professional wrestling — no slot.
- Training-only claims — kept as claimed in the files where filed, pending the owner's ruling; a stated preference ("favourite technique") was never filed.
- Belt/title conflicts and superseded ranks — filed as noted per file (only the current rank filed, conflict flagged). Do not "resolve" a conflict by picking a side.

## Verification expected in the PR
- Programme-wide totals computed from the files (verified/claimed/unknown across 783 × 7 discipline slots), plus a count of files carrying each flag.
- Spot-checks: Tuco Tokkos (verified BJJ black belt), Yousri Belgaroui (conflict — kickboxing, UFC world-title line vs three failed Glory title challenges), Yizha (all seven disciplines unknown), Yuneisy Duben (thin_sources; luta livre filed under grappling), Zach Reese (verified BJJ brown belt, UFC + Dynes Pressbox).
- Screenshots of a profile with credentials at 390 px and 1280 px, and confirmation no legacy belt tile remains visible anywhere on the site.
- Say what was and was not verified, what remains unresolved, and what the owner still needs to rule on.
