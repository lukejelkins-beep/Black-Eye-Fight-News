#!/bin/bash
# Sends Muse's newest Instagram CSV to GitHub (owner, 10 Dec 2026: "Auto-merge CSV-only refreshes").
# Run by launchd whenever the CSV file changes (scripts/mac/install-instagram-refresh-job.sh). Uses the Mac's gh login.
# It pushes the CSV as one commit on a new intake/instagram-csv-<time> branch; .github/workflows/instagram-csv-refresh.yml
# checks it and commits it to main. Nothing is pushed when the file is unchanged or is not the Muse CSV.
set -euo pipefail
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin"
SRC="${1:-$HOME/befn-images/instagram/instagram-embeds.csv}"
REPO="lukejelkins-beep/Black-Eye-Fight-News"
FILE="data/instagram/instagram-embeds.csv"
STATE="$HOME/befn-images/instagram/.last-sent"
echo "=== $(date) ==="
[ -s "$SRC" ] || { echo "No CSV at $SRC"; exit 0; }
head -1 "$SRC" | grep -q '^befn_slug,befn_fighter_name,instagram_username,post_url' || { echo "Not the Muse CSV: $SRC"; exit 1; }
sleep 20   # let Muse finish writing
blob=$(git hash-object "$SRC")
[ "$(cat "$STATE" 2>/dev/null)" = "$blob" ] && { echo "Unchanged since the last send"; exit 0; }
live=$(gh api "repos/$REPO/contents/$FILE?ref=main" --jq .sha)
if [ "$live" = "$blob" ]; then echo "$blob" > "$STATE"; echo "Main already has it"; exit 0; fi
main=$(gh api "repos/$REPO/git/ref/heads/main" --jq .object.sha)
branch="intake/instagram-csv-$(date -u +%Y%m%d-%H%M%S)"
gh api -X POST "repos/$REPO/git/refs" -f ref="refs/heads/$branch" -f sha="$main" >/dev/null
base64 < "$SRC" | tr -d '\n' > "${TMPDIR:-/tmp}/befn-ig.b64"
gh api -X PUT "repos/$REPO/contents/$FILE" -f message="Instagram CSV from Muse, $(date '+%-d %b %H:%M %Z')" \
  -F content=@"${TMPDIR:-/tmp}/befn-ig.b64" -f sha="$live" -f branch="$branch" >/dev/null
echo "$blob" > "$STATE"
echo "Pushed $branch; GitHub checks it and puts it on main."
