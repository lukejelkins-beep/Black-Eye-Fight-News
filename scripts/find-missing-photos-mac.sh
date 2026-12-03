#!/usr/bin/env bash
# Find photos for every fighter still missing one, from the owner's own computer.
#
# Easiest: paste the one line from docs/find-missing-photos.md into Terminal. Or, inside a checkout:
#     bash scripts/find-missing-photos-mac.sh            # everything (about 2 hours: UFC.com allows one page per 15 s)
#     bash scripts/find-missing-photos-mac.sh --quick    # skip the long retired-UFC retry; the 3 UFC.com fighters only
#
# Why the Mac: UFC.com answers 403 to the cloud container, and ESPN's search refuses automated cloud machines.
#
# Sources are only the ones the owner has approved, through the existing tools:
#   boxing, active UFC, other MMA  scripts/photo-runner.py fetch --sport all --retry
#                                  (press kits, ESPN headshots, PFL/ONE/KSW/RIZIN/Cage Warriors, Wikimedia)
#   active UFC by ESPN id          scripts/photo-runner.py espn-ids ~/Desktop/BEFN-espn-ids-active.csv (if it exists)
#   retired UFC                    scripts/retired-photo-fallback.py (UFC.com, owner 2026-11-25; Wikipedia,
#                                  owner 2026-12-01), then photo-runner.py drop, split by source
#
# Nothing is registered and nothing goes on the site: every find is only STAGED with a contact sheet. Fighters the
# owner already reviewed out, held or rejected are never looked up again. At the end the script opens the contact
# sheets and offers to push the staged runs to the branch photos/mac-run so Claude can approve what the owner OKs.
set -euo pipefail

QUICK=0
[ "${1:-}" = "--quick" ] && QUICK=1
BRANCH=claude/nifty-darwin-97batj
WORK_BRANCH=photos/mac-run
VENV="$HOME/.befn-photo-venv"
RET=assets/fighter-portraits/retired-fighter-photos
LOG=qa/photo-fallback/photo-fallback-log.csv

command -v python3 >/dev/null || { echo "Python 3 is needed. A window will offer to install Apple's developer tools; accept it, then paste the command again."; xcode-select --install 2>/dev/null; exit 1; }
cd "$(git rev-parse --show-toplevel)"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "This checkout has uncommitted changes. Commit or stash them first, then run this again." >&2
  exit 1
fi

echo "== 1/6 Getting the latest photo tools ($BRANCH)"
git fetch origin "$BRANCH"
git checkout -B "$WORK_BRANCH" "origin/$BRANCH"

echo "== 2/6 Python packages (in $VENV, not system-wide)"
[ -x "$VENV/bin/python" ] || python3 -m venv "$VENV"
"$VENV/bin/python" -m pip install --quiet --upgrade pip
"$VENV/bin/python" -m pip install --quiet -r requirements-test.txt
PY="$VENV/bin/python"

MARK="$(mktemp)"   # everything staged after this moment is this run's
sleep 1
mkdir -p "$RET"
BEFORE="$(mktemp)"
ls "$RET" > "$BEFORE"

echo "== 3/6 Retired UFC fighters (UFC.com, then Wikipedia)"
# Who to retry: rows still missing or in error, never ones the owner reviewed out, held or rejected.
NAMES="$("$PY" - "$LOG" "$QUICK" <<'PY'
import csv, sys
log, quick = sys.argv[1], sys.argv[2] == "1"
out = []
for r in csv.DictReader(open(log, encoding="utf-8")):
    st = r["status"]
    if st.startswith("error"):
        out.append(r["name"])
    elif not quick and st.startswith("missing") and "reviewed out" not in st:
        out.append(r["name"])
print(",".join(out))
PY
)"
if [ -n "$NAMES" ]; then
  echo "   looking for $(echo "$NAMES" | tr ',' '\n' | wc -l | tr -d ' ') retired fighters"
  # First UFC.com, then a free Commons photo; then, for what that pass turned down (small, non-free or
  # unclear licence), any lead image of the fighter's own Wikipedia article under the owner's 1 Dec approval.
  "$PY" scripts/retired-photo-fallback.py --retry-missing --names "$NAMES" || true
  "$PY" scripts/retired-photo-fallback.py --wikipedia-approved --names "$NAMES" || true
fi

# Stage only the files this run created, split by source so each gets its own credit and attestation.
UFC_DROP="$(mktemp -d)"; WIKI_DROP="$(mktemp -d)"
"$PY" - "$LOG" "$BEFORE" "$RET" "$UFC_DROP" "$WIKI_DROP" <<'PY'
import csv, os, shutil, sys
log, before, ret, ufc, wiki = sys.argv[1:6]
old = set(open(before, encoding="utf-8").read().split("\n"))
rows = {r["file_name"]: r for r in csv.DictReader(open(log, encoding="utf-8"))}
n = {"ufc": 0, "wiki": 0}
for f in sorted(os.listdir(ret)):
    if f in old or f not in rows or not rows[f]["status"].startswith("found"):
        continue
    src = rows[f]["source"]
    key = "ufc" if src.startswith("UFC.com") else "wiki"
    shutil.copy2(os.path.join(ret, f), ufc if key == "ufc" else wiki)
    n[key] += 1
print(f"   new: {n['ufc']} from UFC.com, {n['wiki']} from Wikipedia/Commons")
PY
[ -n "$(ls -A "$UFC_DROP")" ] && "$PY" scripts/photo-runner.py drop "$UFC_DROP" --sport ufc --credit "UFC" \
  --attest "owner, 2026-11-25: permission to collect from ufc.com" || true
[ -n "$(ls -A "$WIKI_DROP")" ] && "$PY" scripts/photo-runner.py drop "$WIKI_DROP" --sport ufc \
  --credit "Wikimedia Commons / Wikipedia" --attest "owner, 2026-12-01: Wikipedia is approved - i have the rights" || true

echo "== 3b Boxers: Wikipedia lead photos (owner, 2026-12-02: Wikipedia approval extended to boxing)"
BOX_WIKI=assets/fighter-portraits/boxing-wikipedia
if [ "$QUICK" = "0" ]; then
  "$PY" scripts/boxing-wikipedia-photos.py || true
  if [ -d "$BOX_WIKI" ] && [ -n "$(ls -A "$BOX_WIKI")" ]; then
    "$PY" scripts/photo-runner.py drop "$BOX_WIKI" --sport boxing --credit "Wikimedia Commons / Wikipedia" \
      --attest "owner, 2026-12-02: I approve both (Wikipedia approval extended to boxing)" || true
  fi
else
  echo "   skipped with --quick"
fi

echo "== 4/6 Active UFC fighters by the ESPN ids you looked up"
IDS="$HOME/Desktop/BEFN-espn-ids-active.csv"
if [ -s "$IDS" ]; then
  "$PY" scripts/photo-runner.py espn-ids "$IDS" || true
else
  echo "   no $IDS yet, skipped"
fi

echo "== 5/6 Boxing, active UFC and other MMA (every approved source)"
"$PY" scripts/photo-runner.py fetch --sport all --retry || true
"$PY" scripts/photo-runner.py missing || true

echo "== 6/6 Contact sheets to look at"
RUNS="$(find qa/photo-runner/staging -mindepth 1 -maxdepth 1 -type d -newer "$MARK" | sort)"
if [ -z "$RUNS" ]; then
  echo "   nothing new was found."
  exit 0
fi
for d in $RUNS; do
  n="$("$PY" -c "import json,sys;print(len(json.load(open(sys.argv[1])).get('entries',[])))" "$d/manifest.json" 2>/dev/null || echo "?")"
  echo "   $(basename "$d"): $n staged  ->  $d/contact.png"
  [ -f "$d/contact.png" ] && command -v open >/dev/null && open "$d/contact.png"
done

echo
read -r -p "Press Enter to send these to Claude for your review (nothing goes on the site), or type n to keep them here: " yn
if [ "$yn" != "n" ] && [ "$yn" != "N" ]; then
  git add -f $RUNS
  git add qa/photo-fallback qa/photo-boxing-wikipedia qa/photo-runner/state.json qa/photo-runner/missing.json qa/photo-runner/missing.md 2>/dev/null || true
  git commit -q -m "Mac photo run: staged finds for the owner's review (nothing registered)"
  git push -u origin "$WORK_BRANCH"
  echo
  echo "Done. Tell Claude: \"photos pushed\" and which photos to keep from each contact sheet."
else
  echo "Not pushed. The staged runs stay in qa/photo-runner/staging/ on this Mac."
fi
