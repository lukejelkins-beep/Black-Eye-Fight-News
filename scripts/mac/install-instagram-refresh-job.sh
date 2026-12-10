#!/bin/bash
# Installs the Instagram CSV sender on the owner's Mac (owner, 10 Dec 2026).
# launchd job com.befn.instagram-refresh runs scripts/mac/befn-instagram-refresh.sh whenever Muse saves
# ~/befn-images/instagram/instagram-embeds.csv (and once an hour as a backstop). Log: ~/befn-images/instagram/refresh.log
# Remove with: launchctl bootout gui/$(id -u)/com.befn.instagram-refresh && rm ~/Library/LaunchAgents/com.befn.instagram-refresh.plist
set -euo pipefail
DIR="$HOME/befn-images/instagram"
SRC="$DIR/instagram-embeds.csv"
RUN="$DIR/befn-instagram-refresh.sh"
PLIST="$HOME/Library/LaunchAgents/com.befn.instagram-refresh.plist"
mkdir -p "$DIR" "$HOME/Library/LaunchAgents"
cp "$(cd "$(dirname "$0")" && pwd)/befn-instagram-refresh.sh" "$RUN"
chmod +x "$RUN"
gh auth status >/dev/null 2>&1 || { echo "Sign in first: gh auth login"; exit 1; }
cat > "$PLIST" <<PLISTEOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
 <key>Label</key><string>com.befn.instagram-refresh</string>
 <key>ProgramArguments</key><array><string>/bin/bash</string><string>$RUN</string><string>$SRC</string></array>
 <key>WatchPaths</key><array><string>$SRC</string></array>
 <key>StartInterval</key><integer>3600</integer>
 <key>StandardOutPath</key><string>$DIR/refresh.log</string>
 <key>StandardErrorPath</key><string>$DIR/refresh.log</string>
</dict></plist>
PLISTEOF
launchctl bootout "gui/$(id -u)/com.befn.instagram-refresh" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Installed. Muse should save each refresh to: $SRC"
