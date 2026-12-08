#!/bin/bash
# Installs the weekly action-photo fetcher on the owner's Mac (owner request, 8 Dec 2026).
# - keeps a runner-only clone at ~/befn-images/befn-photo-runner (pushes use the Mac's existing gh login)
# - launchd job com.befn.action-photos: Tuesdays 10:00 local time; logs in ~/befn-images/befn-photo-runner.log
# Remove with: launchctl bootout gui/$(id -u)/com.befn.action-photos && rm ~/Library/LaunchAgents/com.befn.action-photos.plist
set -euo pipefail
CLONE="$HOME/befn-images/befn-photo-runner"
LOG="$HOME/befn-images/befn-photo-runner.log"
PLIST="$HOME/Library/LaunchAgents/com.befn.action-photos.plist"
WRAP="$HOME/befn-images/run-action-photos.sh"
[ -d "$CLONE/.git" ] || git clone --depth 50 https://github.com/lukejelkins-beep/Black-Eye-Fight-News.git "$CLONE"
cat > "$WRAP" <<WRAPEOF
#!/bin/bash
# Weekly BEFN action photos: newest main, then the fetcher from that checkout.
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin"
cd "$CLONE" || exit 1
git fetch -q --depth 50 origin main && git checkout -q -f --detach origin/main || exit 1
echo "=== \$(date) ==="
/usr/bin/python3 scripts/mac/befn-action-photos.py --repo "$CLONE" --limit "\${1:-60}"
WRAPEOF
chmod +x "$WRAP"
mkdir -p "$HOME/Library/LaunchAgents"
cat > "$PLIST" <<PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
 <key>Label</key><string>com.befn.action-photos</string>
 <key>ProgramArguments</key><array><string>/bin/bash</string><string>$WRAP</string></array>
 <key>StartCalendarInterval</key><dict><key>Weekday</key><integer>2</integer><key>Hour</key><integer>10</integer><key>Minute</key><integer>0</integer></dict>
 <key>StandardOutPath</key><string>$LOG</string>
 <key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
PLISTEOF
launchctl bootout "gui/$(id -u)/com.befn.action-photos" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed: Tuesdays 10:00. Run now with: bash $WRAP 10"
